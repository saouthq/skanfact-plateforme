// Le tiroir, au comptoir (1.390.369 ; docs/caisse.md, « Le tiroir »). Une vraie caisse sait dire ce qui entre et sort du
// tiroir hors d'une vente : le café payé du tiroir, les espèces versées à la banque ou prises par le patron, la monnaie
// apportée. Avant, il fallait passer par la Trésorerie, qu'un caissier ne voit pas : le Z du soir disait un manque.
//
//   - L'argent s'écrit une fois, là où il s'écrivait déjà : un mouvement du dossier, que `suivreLeTiroir` note dans la
//     session et que le Z compte. Cette route garde en plus qui l'a fait, avec l'accord de qui, et à quelle heure.
//   - Ce qui SORT, et le tiroir ouvert sans vente, se font avec le code d'un responsable présent (03 § 2.1) ; un responsable
//     lui-même n'en a pas besoin. Ce qui entre n'en demande pas.
//   - Une sortie plus grande que ce que le tiroir contient n'existe pas : elle se refuse (une virgule oubliée).

import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { enNombreV10 } from '../v10/lecture.ts';
import { rendre, t } from '../../textes/index.ts';
import { codeDuResponsable } from './retour.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

export const NATURES_DU_TIROIR = ['ouverture', 'depense', 'banque', 'retrait', 'monnaie', 'apport'] as const;
export type NatureDuTiroir = typeof NATURES_DU_TIROIR[number];
// Ce qui sort de l'argent, et l'ouverture sans vente : un responsable présent l'approuve.
const AVEC_ACCORD: readonly NatureDuTiroir[] = ['ouverture', 'depense', 'banque', 'retrait'];

type Session = { id: string; appareil: string; appareil_nom: string; qui: string; fond: string; compte: string | null };
type Outils = {
  sessionOuverte: (tx: Transaction, entreprise: string, appareil: string | null) => Promise<Session | undefined>;
  deviseDe: (tx: Transaction, entreprise: string) => Promise<{ devise: string; decimales: number }>;
  lireMontant: (valeur: string, decimales: number) => bigint;
  contenuDuTiroir: (tx: Transaction, session: string, fond: bigint) => Promise<bigint>;
};

// Les gestes du tiroir d'une session, pour le relevé et le Z. Un mouvement supprimé ou changé ensuite dans la Trésorerie se
// lit à son montant d'aujourd'hui (celui que le Z compte), ou ne se lit plus : la liste dit toujours le total du Z.
export async function gestesDuTiroir(tx: Transaction, session: string) {
  return (await tx.query(`select g.nature, coalesce(abs(s.montant), g.montant)::text montant, g.motif, g.mode, f.nom qui, a.nom approuve, g.cree_le le
      from caisse.tiroir g join socle.utilisateur f on f.id = g.fait_par left join socle.utilisateur a on a.id = g.approuve_par
      left join caisse.sortie s on s.session = g.session and left(s.origine, length('movements/tiroir-' || g.id || '#')) = 'movements/tiroir-' || g.id || '#'
     where g.session = $1 and (g.nature in ('ouverture', 'reglement', 'timbre') or s.id is not null) order by g.cree_le, g.id`, [session])).rows as
    { nature: NatureDuTiroir | 'reglement' | 'timbre'; montant: string | null; motif: string; mode: string | null; qui: string; approuve: string | null; le: Date }[];
}

export function routeTiroir({ sessionOuverte, deviseDe, lireMontant, contenuDuTiroir }: Outils): Route<never> {
  const route: Route<{ id: string; nature: NatureDuTiroir; montant?: string | undefined; motif?: string | undefined; banque?: string | undefined; responsable?: { utilisateur: string; code: string } | undefined }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/tiroir', geste: 'caisse.tiroir',
    corps: z.object({
      // L'identité du geste, choisie par l'écran : renvoyé après une réponse perdue, il ne compte pas deux fois.
      id: z.uuid(), nature: z.enum(NATURES_DU_TIROIR), montant: z.string().trim().min(1).max(30).optional(),
      motif: z.string().trim().max(200).optional(), banque: z.string().max(200).optional(),
      responsable: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }).optional(),
    }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const s = await sessionOuverte(tx, ent, qui.appareil);
      if (!s) throw new Refus('caisse.tiroir_fermee', { bouton: 'caisse.session.ouvrir' });
      if (s.appareil !== qui.appareil) throw new Refus('caisse.tiroir_ailleurs', { valeurs: { appareil: s.appareil_nom, qui: s.qui } });
      // La session verrouillée : une fermeture en même temps attend, ou elle est déjà faite et rien ne s'écrit.
      if (!(await tx.query('select 1 from caisse.session where id = $1 and fermee_le is null for update', [s.id])).rowCount) throw new Refus('caisse.tiroir_fermee', { bouton: 'caisse.session.ouvrir' });
      if ((await tx.query('select 1 from caisse.tiroir where id = $1 and entreprise = $2', [corps.id, ent])).rowCount) return { corps: { ok: true } };

      const { decimales } = await deviseDe(tx, ent);
      const ouverture = corps.nature === 'ouverture';
      const motif = corps.motif ?? '';
      if ((corps.nature === 'depense' || ouverture) && !motif) throw new Refus(ouverture ? 'caisse.tiroir_pourquoi' : 'caisse.tiroir_quoi');
      const montant = ouverture ? null : lireMontant(corps.montant ?? '', decimales);
      if (montant !== null && montant <= 0n) throw new Refus('caisse.tiroir_zero');
      const sort = AVEC_ACCORD.includes(corps.nature);
      if (montant !== null && sort && montant > await contenuDuTiroir(tx, s.id, BigInt(s.fond))) {
        throw new Refus('caisse.tiroir_trop', { valeurs: { montant: versTexte(montant, decimales).replace('.', ',') } });
      }

      // Le compte du tiroir et, pour un versement ou de la monnaie, la banque : celle choisie, sinon la première du dossier.
      let tiroir: string | undefined;
      let banque: string | undefined;
      if (!ouverture) {
        tiroir = await compteDuTiroir(tx, ent, s.compte);
        if (!tiroir) throw new Refus('caisse.tiroir_sans_compte');
        if (corps.nature === 'banque' || corps.nature === 'monnaie') {
          banque = (await tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and coalesce(contenu->>'kind', 'banque') <> 'caisse'
              and coalesce(contenu->>'archived', '') <> 'true' and ($2 = '' or cle = $2)
              order by (contenu->>'isDefault' = 'true') desc nulls last, rang, cle limit 1`, [ent, corps.banque ?? ''])).rows[0]?.cle as string | undefined;
          if (!banque) throw new Refus('caisse.tiroir_sans_banque');
        }
      }

      const responsable = Boolean((await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [ent])).rows[0]?.r);
      let approuve: { id: string; nom: string } | null = null;
      if (sort && !responsable) {
        const v = await codeDuResponsable(tx, ent, corps.responsable, qui.appareil,
          { sans: 'caisse.tiroir_sans_responsable', inconnu: 'caisse.tiroir_responsable_inconnu', faux: 'caisse.tiroir_code_faux' });
        if ('reponse' in v) return v.reponse;
        approuve = v.approuvePar;
      }

      await tx.query(`insert into caisse.tiroir (id, entreprise, session, nature, montant, motif, fait_par, approuve_par) values ($1, $2, $3, $4, $5, $6, socle.moi(), $7)`,
        [corps.id, ent, s.id, corps.nature, montant?.toString() ?? null, motif, approuve?.id ?? null]);
      await tracer(tx, ent, 'caisse.tiroir', { type: 'session_caisse', id: s.id }, null,
        { nature: corps.nature, ...(montant === null ? {} : { montant: versTexte(montant, decimales) }), motif, ...(approuve ? { approuvePar: approuve.nom } : {}) });
      if (montant === null) return { corps: { ok: true } };

      // Le mouvement de la Trésorerie : un virement avec la banque, sinon une sortie ou un apport. Une dépense attend sa
      // contrepartie (« Autre sortie »), que la gérante ou le comptable range : le caissier ne choisit pas un compte.
      const cle = `tiroir-${corps.id}`;
      const rang = Number((await tx.query(`select count(*) n from socle.dossier_v10 where entreprise = $1 and collection = 'movements'`, [ent])).rows[0].n);
      const nom = rendre(t(`caisse.tiroir.${corps.nature}`), 'fr');
      const contenu: Record<string, unknown> = {
        id: cle, date: aujourdhuiATunis(), amount: enNombreV10(versTexte(montant, decimales)), method: 'especes', reference: '', label: motif ? `${nom} : ${motif}` : nom,
        ...(corps.nature === 'banque' ? { kind: 'virement', accountId: tiroir, versAccountId: banque }
          : corps.nature === 'monnaie' ? { kind: 'virement', accountId: banque, versAccountId: tiroir }
            : { kind: corps.nature === 'depense' ? 'autre-sortie' : corps.nature, accountId: tiroir, compte: '' }),
      };
      const [ecrit] = await appliquer(tx, ent, qui.utilisateur, [{ collection: 'movements', cle, rang, revision: null, contenu }], { serveur: true });
      return { corps: { ok: true, mouvement: { cle, rang, revision: ecrit?.revision ?? 1, contenu } } };
    },
  };
  return route as unknown as Route<never>;
}
