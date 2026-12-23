// Le tiroir, au comptoir (1.390.369 ; docs/caisse.md, « Le tiroir »). Une vraie caisse sait dire ce qui entre et sort du
// tiroir hors d'une vente : le café payé du tiroir, les espèces versées à la banque ou prises par le patron, la monnaie
// apportée. Avant, il fallait passer par la Trésorerie, qu'un caissier ne voit pas : le Z du soir disait un manque.
//
//   - L'argent s'écrit une fois, là où il s'écrivait déjà : un mouvement du dossier, que `suivreLeTiroir` note dans la
//     session et que le Z compte. Cette route garde en plus qui l'a fait, avec l'accord de qui, et à quelle heure.
//   - Ce qui SORT, et le tiroir ouvert sans vente, se font avec le code d'un responsable présent (03 § 2.1) ; un responsable
//     lui-même n'en a pas besoin. Ce qui entre n'en demande pas.
//   - Une sortie plus grande que ce que le tiroir contient n'existe pas : elle se refuse (une virgule oubliée).

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { enNombreV10, nombreEnTexte } from '../v10/lecture.ts';
import { rendre, t } from '../../textes/index.ts';
import { codeDuResponsable } from './retour.ts';
import { dejaCompte, marqueDe, type DejaCompte, type MouvementEcrit } from './comptages.ts';
import { soldesDesTiroirs } from './fond.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

export const NATURES_DU_TIROIR = ['ouverture', 'depense', 'banque', 'retrait', 'monnaie', 'apport', 'vers_caisse', 'de_caisse'] as const;
export type NatureDuTiroir = typeof NATURES_DU_TIROIR[number];
// Ce qui sort de l'argent, et l'ouverture sans vente : un responsable présent l'approuve. (1.390.399, S39) D'une caisse à l'autre, l'argent
// sort toujours d'un tiroir, le sien ou celui d'un collègue : dans les deux sens.
const AVEC_ACCORD: readonly NatureDuTiroir[] = ['ouverture', 'depense', 'banque', 'retrait', 'vers_caisse', 'de_caisse'];

type Session = { id: string; caisse: string; appareil: string; appareil_nom: string; qui: string; fond: string; compte: string | null };
type Outils = {
  sessionOuverte: (tx: Transaction, entreprise: string, appareil: string | null) => Promise<Session | undefined>;
  deviseDe: (tx: Transaction, entreprise: string) => Promise<{ devise: string; decimales: number }>;
  lireMontant: (valeur: string, decimales: number) => bigint;
  contenuDuTiroir: (tx: Transaction, session: string, fond: bigint) => Promise<bigint>;
};

// Les gestes du tiroir d'une session, pour le relevé et le Z. Un mouvement supprimé ou changé ensuite dans la Trésorerie se
// lit à son montant d'aujourd'hui (celui que le Z compte), ou ne se lit plus : la liste dit toujours le total du Z.
export async function gestesDuTiroir(tx: Transaction, session: string) {
  return (await tx.query(`select g.nature, coalesce(abs(s.montant), g.montant)::text montant, g.motif, g.mode, k.nom caisse, f.nom qui, a.nom approuve, g.cree_le le
      from caisse.tiroir g join socle.utilisateur f on f.id = g.fait_par left join socle.utilisateur a on a.id = g.approuve_par left join caisse.caisse k on k.id = g.autre
      left join caisse.sortie s on s.session = g.session and left(s.origine, length('movements/tiroir-' || coalesce(g.lie_a, g.id) || '#')) = 'movements/tiroir-' || coalesce(g.lie_a, g.id) || '#'
     where g.session = $1 and (g.nature in ('ouverture', 'reglement', 'timbre') or s.id is not null) order by g.cree_le, g.id`, [session])).rows as
    { nature: NatureDuTiroir | 'reglement' | 'timbre'; montant: string | null; motif: string; mode: string | null; caisse: string | null; qui: string; approuve: string | null; le: Date }[];
}

// (1.390.399, S39) L'autre caisse d'un passage : son tiroir, et sa session si elle est ouverte. Les deux sessions se verrouillent dans le même
// ordre des deux côtés : deux caisses qui se passent de l'argent au même instant ne s'attendent pas l'une l'autre. La caisse aussi : elle ne s'ouvre
// pas pendant ce temps, avec un fond compté sans cet argent.
type Autre = { id: string; nom: string; tiroir: string; session: { id: string; fond: bigint } | null };
async function lAutreCaisse(tx: Transaction, ent: string, caisse: string | undefined, sienne: Session): Promise<Autre> {
  const k = caisse && caisse !== sienne.caisse ? (await tx.query('select id, nom, compte_v10 compte from caisse.caisse where entreprise = $1 and id = $2 and active for share', [ent, caisse])).rows[0] as { id: string; nom: string; compte: string | null } | undefined : undefined;
  const sien = k ? await compteDuTiroir(tx, ent, k.compte) : undefined;
  if (!k || !sien || sien === await compteDuTiroir(tx, ent, sienne.compte)) throw new Refus('caisse.tiroir_autre_caisse');
  const s = ((await tx.query('select id, caisse, fond::text fond from caisse.session where entreprise = $1 and caisse = any($2) and fermee_le is null order by id for update', [ent, [k.id, sienne.caisse]])).rows as { id: string; caisse: string; fond: string }[]).find((x) => x.caisse === k.id);
  return { id: k.id, nom: k.nom, tiroir: sien, session: s ? { id: s.id, fond: BigInt(s.fond) } : null };
}
// La même somme, déjà notée par l'autre caisse depuis le dernier Z de celle-ci : le caissier qui la reçoit la noterait une seconde fois,
// son tiroir ouvert à ce moment-là ou pas encore. Retirée depuis de la Trésorerie, elle n'est plus notée.
const dejaNote = async (tx: Transaction, ent: string, sienne: string, autre: string, sens: NatureDuTiroir, montant: bigint) => (await tx.query(`select u.nom qui, to_char(g.cree_le at time zone 'Africa/Tunis', 'HH24:MI') heure
  from caisse.tiroir g join caisse.session x on x.id = g.session join socle.utilisateur u on u.id = g.fait_par
  where g.entreprise = $1 and x.caisse = $3 and g.autre = $2 and g.nature = $4 and g.montant = $5 and g.lie_a is null
    and g.cree_le > coalesce((select max(fermee_le) from caisse.session where caisse = $2), '-infinity')
    and exists (select 1 from socle.dossier_v10 d where d.entreprise = $1 and d.collection = 'movements' and d.cle = 'tiroir-' || g.id)
  order by g.cree_le desc limit 1`, [ent, sienne, autre, sens, montant.toString()])).rows[0] as { qui: string; heure: string } | undefined;

// Le même argent, dit à l'ouverture d'un des deux tiroirs (« pris à la caisse Rez-de-chaussée ») depuis le plus ancien de leurs derniers Z.
const dejaDit = async (tx: Transaction, ent: string, depart: Cote, arrivee: Cote, montant: bigint, decimales: number) => ((await tx.query(`select k.nom, d.contenu->'amount' montant from caisse.session x join caisse.caisse k on k.id = x.caisse
  join socle.dossier_v10 d on d.entreprise = $1 and d.collection = 'movements' and (d.cle = 'fond-' || x.id or d.contenu->>'ouvertureSession' = x.id::text)
  where x.entreprise = $1 and x.caisse = any($2::uuid[]) and d.contenu->>'kind' = 'virement' and d.contenu->>'accountId' = $3 and d.contenu->>'versAccountId' = $4
    and x.ouverte_le > (select min(z) from (select coalesce(max(fermee_le), '-infinity') z from unnest($2::uuid[]) c left join caisse.session f on f.caisse = c group by c) y)
  order by x.ouverte_le desc`, [ent, [depart.caisse, arrivee.caisse], depart.tiroir, arrivee.tiroir])).rows as { nom: string; montant: unknown }[]).find((d) => depuisTexte(nombreEnTexte(d.montant), decimales) === montant);
// Un côté du passage : la caisse, son tiroir, et ce que l'argent y fait.
type Cote = { caisse: string; tiroir: string; nom: string };

export function routeTiroir({ sessionOuverte, deviseDe, lireMontant, contenuDuTiroir }: Outils): Route<never> {
  const route: Route<{ id: string; nature: NatureDuTiroir; montant?: string | undefined; motif?: string | undefined; banque?: string | undefined; caisse?: string | undefined; encore?: boolean | undefined; meme?: boolean | undefined; responsable?: { utilisateur: string; code: string } | undefined }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/tiroir', geste: 'caisse.tiroir',
    corps: z.object({
      // L'identité du geste, choisie par l'écran : renvoyé après une réponse perdue, il ne compte pas deux fois.
      id: z.uuid(), nature: z.enum(NATURES_DU_TIROIR), montant: z.string().trim().min(1).max(30).optional(),
      motif: z.string().trim().max(200).optional(), banque: z.string().max(200).optional(),
      // (1.390.399, S39) L'autre caisse d'un passage ; `encore` : la même somme, passée une seconde fois pour de vrai ; `meme` : l'argent qu'un des deux
      // tiroirs a déjà compté sans savoir d'où il venait.
      caisse: z.uuid().optional(), encore: z.boolean().optional(), meme: z.boolean().optional(),
      responsable: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }).optional(),
    }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const s = await sessionOuverte(tx, ent, qui.appareil);
      if (!s) throw new Refus('caisse.tiroir_fermee', { bouton: 'caisse.session.ouvrir' });
      if (s.appareil !== qui.appareil) throw new Refus('caisse.tiroir_ailleurs', { valeurs: { appareil: s.appareil_nom, qui: s.qui } });
      const passage = corps.nature === 'vers_caisse' || corps.nature === 'de_caisse';
      const autre = passage ? await lAutreCaisse(tx, ent, corps.caisse, s) : null;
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
      const dit = (n: bigint) => versTexte(n, decimales).replace('.', ',');
      // Avant de regarder ce que l'autre tiroir contient : l'argent déjà passé n'y est plus, et la phrase accuserait le montant.
      if (autre && montant !== null && !corps.encore) {
        const deja = await dejaNote(tx, ent, s.caisse, autre.id, corps.nature === 'vers_caisse' ? 'de_caisse' : 'vers_caisse', montant);
        if (deja) throw new Refus('caisse.tiroir_deja_note', { valeurs: { montant: dit(montant), nom: autre.nom, qui: deja.qui, heure: deja.heure }, bouton: 'caisse.tiroir.encore' });
      }
      // (1.390.399) Noté en retard : un des deux tiroirs a peut-être déjà été compté avec cet argent, à une ouverture ou à un Z.
      const ici: Cote = { caisse: s.caisse, tiroir: autre ? await compteDuTiroir(tx, ent, s.compte) ?? '' : '', nom: '' }, labas: Cote = { caisse: autre?.id ?? '', tiroir: autre?.tiroir ?? '', nom: autre?.nom ?? '' };
      const [depart, arrivee] = corps.nature === 'vers_caisse' ? [ici, labas] : [labas, ici];
      const vus = new Map<string, DejaCompte & { nom: string }>();
      if (autre && montant !== null && !corps.encore) {
        const dite = await dejaDit(tx, ent, depart, arrivee, montant, decimales);
        if (dite) throw new Refus('caisse.tiroir_deja_dit', { valeurs: { montant: dit(montant), nom: dite.nom }, bouton: 'caisse.tiroir.encore' });
        for (const [cote, sens] of [[labas, labas === arrivee ? 1n : -1n], [ici, ici === arrivee ? 1n : -1n]] as const) {
          const v = await dejaCompte(tx, ent, cote.caisse, cote.tiroir, sens * montant, decimales);
          if (v) vus.set(cote.tiroir, { ...v, nom: cote.nom });
        }
      }
      // D'où l'argent sort : de ce tiroir-ci, ou de l'autre caisse (fermée, ce que SkanFact garde pour elle). Déjà compté sans lui, il ne le
      // contient plus : on ne l'y cherche pas.
      if (vus.has(depart.tiroir)) { /* sorti avant ce comptage */ }
      else if (autre && corps.nature === 'de_caisse') {
        const la = autre.session ? await contenuDuTiroir(tx, autre.session.id, autre.session.fond) : (await soldesDesTiroirs(tx, ent, [autre.tiroir], decimales)).get(autre.tiroir) ?? 0n;
        if (montant !== null && montant > la) throw new Refus('caisse.tiroir_trop_ailleurs', { valeurs: { montant: dit(montant), nom: autre.nom } });
      } else if (montant !== null && sort && montant > await contenuDuTiroir(tx, s.id, BigInt(s.fond))) {
        throw new Refus('caisse.tiroir_trop', { valeurs: { montant: dit(montant) } });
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
      // Une question, jamais une devinette : le même argent, ou un second passage. Avec le responsable seulement : un caissier ne lit ni l'écart d'un
      // Z ni celui d'une ouverture.
      const [vu] = vus.values();
      if (vu && montant !== null && !corps.meme) {
        const quand = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const enPlus = vus.has(arrivee.tiroir) && vus.get(arrivee.tiroir) === vu;
        throw new Refus(`caisse.tiroir_deja_compte_${vu.genre}_${enPlus ? 'plus' : 'moins'}${vu.nom ? '' : '_ici'}`, { valeurs: { montant: dit(montant), ecart: dit(vu.ecart < 0n ? -vu.ecart : vu.ecart), quand: quand(vu.le), ...(vu.nom ? { nom: vu.nom } : {}) }, bouton: 'caisse.tiroir.meme' });
      }

      const garder = (id: string, session: string, nature: NatureDuTiroir, caisse: string | null, lie: string | null) => tx.query(`insert into caisse.tiroir (id, entreprise, session, nature, montant, motif, fait_par, approuve_par, autre, lie_a) values ($1, $2, $3, $4, $5, $6, socle.moi(), $7, $8, $9)`,
        [id, ent, session, nature, montant?.toString() ?? null, motif, approuve?.id ?? null, caisse, lie]);
      await garder(corps.id, s.id, corps.nature, autre?.id ?? null, null);
      // Le reflet, dans la session d'en face : son Z nomme cette caisse, et qui a fait passer l'argent. Déjà compté là-bas, son Z ne le compte pas.
      if (autre?.session && !vus.has(autre.tiroir)) await garder(randomUUID(), autre.session.id, corps.nature === 'vers_caisse' ? 'de_caisse' : 'vers_caisse', s.caisse, corps.id);
      await tracer(tx, ent, 'caisse.tiroir', { type: 'session_caisse', id: s.id }, null,
        { nature: corps.nature, ...(autre ? { caisse: autre.nom } : {}), ...(montant === null ? {} : { montant: versTexte(montant, decimales) }), motif, ...(approuve ? { approuvePar: approuve.nom } : {}) });
      if (montant === null) return { corps: { ok: true } };

      // Le mouvement de la Trésorerie : un virement avec la banque, sinon une sortie ou un apport. Une dépense attend sa
      // contrepartie (« Autre sortie »), que la gérante ou le comptable range : le caissier ne choisit pas un compte.
      const cle = `tiroir-${corps.id}`;
      const rang = Number((await tx.query(`select count(*) n from socle.dossier_v10 where entreprise = $1 and collection = 'movements'`, [ent])).rows[0].n);
      const nom = rendre(t(`caisse.tiroir.${corps.nature}`, autre ? { nom: autre.nom } : undefined), 'fr');
      const contenu: Record<string, unknown> = {
        id: cle, date: aujourdhuiATunis(), amount: enNombreV10(versTexte(montant, decimales)), method: 'especes', reference: '', label: motif ? `${nom} : ${motif}` : nom,
        ...(corps.nature === 'banque' ? { kind: 'virement', accountId: tiroir, versAccountId: banque }
          : autre ? { kind: 'virement', accountId: corps.nature === 'vers_caisse' ? tiroir : autre.tiroir, versAccountId: corps.nature === 'vers_caisse' ? autre.tiroir : tiroir }
          : corps.nature === 'monnaie' ? { kind: 'virement', accountId: banque, versAccountId: tiroir }
            : { kind: corps.nature === 'depense' ? 'autre-sortie' : corps.nature, accountId: tiroir, compte: '' }),
        // Le comptage qui l'a déjà vu, tiroir par tiroir : son écart se reprend, et le tiroir ne bouge pas (comptages.ts).
        ...(vus.size ? { vuPar: Object.fromEntries([...vus].map(([k, v]) => [k, marqueDe(v)])) } : {}),
      };
      const suite: MouvementEcrit[] = [];
      const [ecrit] = await appliquer(tx, ent, qui.utilisateur, [{ collection: 'movements', cle, rang, revision: null, contenu }], { serveur: true, suite });
      return { corps: { ok: true, mouvement: { cle, rang, revision: ecrit?.revision ?? 1, contenu }, ...(suite.length && responsable ? { suite } : {}) } };
    },
  };
  return route as unknown as Route<never>;
}
