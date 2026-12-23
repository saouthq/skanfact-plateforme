// Le fond d'une ouverture, dans la Trésorerie (1.390.386 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie »).
// Le Z compte le tiroir à partir de son fond ; la Trésorerie, à partir de ses mouvements. Une caissière ouvrait une deuxième
// caisse avec 100 DT de monnaie : le Z tombait juste, et la Trésorerie gardait 100 DT de moins pour toujours.
//
//   - Après l'ouverture, ce que SkanFact garde pour le tiroir EST son fond, quel que soit le rôle de qui ouvre. L'écart
//     s'écrit une fois, ici, dans un mouvement qui porte la session (`fond-<session>`).
//   - Qui ouvre dit d'où vient l'argent, s'il le sait (`origine`) ; sinon le mouvement reste à préciser : une entrée ou une
//     sortie sans contrepartie, en attente chez le comptable, jamais un produit ni une perte inventés.
//   - « À préciser » n'est pas une alerte qu'on éteint : il se déduit du mouvement. Le responsable le précise, et c'est CE
//     mouvement qui change (jamais un second) ; s'il avait déjà noté l'argent, le sien reste et celui de l'ouverture s'en va.
//   - Sans `origine` (un écran d'avant, un appel direct), rien ne s'écrit : cet écran notait son mouvement lui-même.

import { z } from 'zod';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { enNombreV10, nombreEnTexte } from '../v10/lecture.ts';
import { codeDeLEcran, commeLaV10 } from '../v10/teif.ts';
import { rendre, t } from '../../textes/index.ts';
import './textes.ts';

type Json = Record<string, unknown>;
type Core = { accountBalance: (data: Json, company: Json, compte: string, jour: string) => { balance: number } };
const texte = (v: unknown) => (typeof v === 'string' ? v : '');
const enEntier = (v: unknown, decimales: number) => { const n = Math.abs(Number(nombreEnTexte(v))); return Number.isFinite(n) ? depuisTexte(n.toFixed(decimales), decimales) : 0n; };

// Ce que SkanFact garde aujourd'hui pour ces comptes : le calcul de l'écran (`accountBalance`), sur tout ce qui passe par un
// compte. Les pièces sans paiement et leurs lignes n'y sont pour rien : elles ne se lisent pas.
const PARTIES = ['accounts', 'documents', 'ventesAvant', 'purchases', 'payslips', 'advances', 'socialFilings', 'employees', 'movements'];
export async function soldesDesTiroirs(tx: Transaction, ent: string, comptes: string[], decimales: number): Promise<Map<string, bigint>> {
  if (!comptes.length) return new Map();
  const lignes = (await tx.query(`select collection, case when collection in ('documents', 'purchases') then contenu - 'lines' - 'attachments' - 'notes' else contenu end contenu
      from socle.dossier_v10 where entreprise = $1 and ((collection = '_racine' and cle = 'company')
        or (collection = any($2) and (collection not in ('documents', 'purchases', 'ventesAvant') or coalesce(contenu->'payments', '[]'::jsonb) <> '[]'::jsonb)
          and (collection <> 'payslips' or coalesce(contenu->>'paidDate', '') <> '')))
      order by collection collate "C", rang, cle collate "C"`, [ent, PARTIES])).rows as { collection: string; contenu: Json }[];
  const data: Json = Object.fromEntries(PARTIES.map((p) => [p, lignes.filter((l) => l.collection === p).map((l) => commeLaV10(l.contenu))]));
  const societe = commeLaV10(lignes.find((l) => l.collection === '_racine')?.contenu ?? {}) as Json;
  const jour = aujourdhuiATunis();
  return new Map(comptes.map((c) => [c, BigInt(Math.round(codeDeLEcran<Core>('core.js').accountBalance(data, societe, c, jour).balance * 10 ** decimales))]));
}

// Le mouvement d'une ouverture encore à préciser : une entrée ou une sortie de ce tiroir, sans contrepartie.
const aDire = (m: Json) => m.ouverture === true && (m.kind === 'autre-entree' || m.kind === 'autre-sortie') && !texte(m.compte);

// D'où vient l'argent (ou où il est allé) : le gérant, un autre compte de l'entreprise (une banque, une autre caisse), un manque.
// Une origine qui ne va pas avec le sens de l'écart, ou un compte disparu : à préciser, jamais devinée.
async function selonOrigine(tx: Transaction, ent: string, tiroir: string, entree: boolean, origine: string): Promise<Json> {
  const dit = (code: string, valeurs?: Record<string, string>) => rendre(t(code, valeurs), 'fr');
  if (origine.startsWith('compte:')) {
    const autre = origine.slice('compte:'.length);
    const a = (await tx.query(`select contenu->>'kind' genre, contenu->>'name' nom from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2 and cle <> $3`, [ent, autre, tiroir])).rows[0] as { genre: string | null; nom: string | null } | undefined;
    if (a) {
      const label = a.genre === 'caisse' ? dit(entree ? 'caisse.fond.pris_a_une_caisse' : 'caisse.fond.passe_a_une_caisse', { nom: a.nom ?? '' }) : dit(entree ? 'caisse.fond.pris_a_la_banque' : 'caisse.fond.verse_a_la_banque');
      return { kind: 'virement', accountId: entree ? autre : tiroir, versAccountId: entree ? tiroir : autre, label };
    }
  }
  if (origine === 'apport' && entree) return { kind: 'apport', accountId: tiroir, label: dit('caisse.fond.apport') };
  if (origine === 'retrait' && !entree) return { kind: 'retrait', accountId: tiroir, label: dit('caisse.fond.retrait') };
  if (origine === 'manque' && !entree) return { kind: 'autre-sortie', accountId: tiroir, compte: '658', label: dit('caisse.fond.manque') };
  return { kind: entree ? 'autre-entree' : 'autre-sortie', accountId: tiroir, compte: '', label: dit(entree ? 'caisse.fond.entree_a_preciser' : 'caisse.fond.sortie_a_preciser') };
}

const rangSuivant = async (tx: Transaction, ent: string) => Number((await tx.query(`select coalesce(max(rang), -1) + 1 n from socle.dossier_v10 where entreprise = $1 and collection = 'movements'`, [ent])).rows[0].n);

// À l'ouverture : l'écart entre ce que le tiroir contient et ce que SkanFact gardait pour lui, noté du jour. Aucun écart, rien.
export async function noterLeFond(tx: Transaction, ent: string, utilisateur: string, o: { session: string; tiroir: string; fond: bigint; origine: string; decimales: number }) {
  const garde = (await soldesDesTiroirs(tx, ent, [o.tiroir], o.decimales)).get(o.tiroir) ?? 0n;
  const ecart = o.fond - garde;
  if (ecart === 0n) return null;
  const entree = ecart > 0n;
  const cle = `fond-${o.session}`;
  const contenu: Json = { id: cle, date: aujourdhuiATunis(), amount: enNombreV10(versTexte(entree ? ecart : -ecart, o.decimales)), method: 'especes', reference: rendre(t('caisse.fond.reference'), 'fr'),
    ouverture: true, ouvertureDe: o.tiroir, ...await selonOrigine(tx, ent, o.tiroir, entree, o.origine) };
  // (1.390.390) Ce qui était déjà noté à l'ouverture est dans ce que SkanFact gardait : cela n'explique pas l'écart. Le mouvement à
  // préciser s'en souvient (`compris`), sans comparer d'heures : l'essai a son horloge, et une ligne retouchée change de date.
  if (aDire(contenu)) {
    const compris = (await memesSommes(tx, ent, contenu, o.decimales)).filter((l) => texte(l.contenu.date) <= aujourdhuiATunis()).map((l) => l.cle);
    if (compris.length) contenu.compris = compris;
  }
  const rang = await rangSuivant(tx, ent);
  const [ecrit] = await appliquer(tx, ent, utilisateur, [{ collection: 'movements', cle, rang, revision: null, contenu }], { serveur: true });
  return { cle, rang, revision: ecrit?.revision ?? 1, contenu, aPreciser: aDire(contenu) };
}

type LigneDuDossier = { cle: string; rang: number | null; revision: string; contenu: Json };
// Le responsable a peut-être déjà noté cet argent dans la Trésorerie (la recette portée à la banque hier soir, tapée ce matin) :
// même tiroir, même sens, même somme, à une semaine près. Ce que le Z d'une session fermée a déjà compté n'en est pas, ni ce qui
// était noté avant cette ouverture (`compris`) : le choisir remettrait l'écart dans la Trésorerie.
async function dejaNotes(tx: Transaction, ent: string, fond: Json, decimales: number): Promise<LigneDuDossier[]> {
  const compris = new Set(Array.isArray(fond.compris) ? fond.compris : []);
  return (await memesSommes(tx, ent, fond, decimales)).filter((l) => !compris.has(l.cle)).slice(0, 3);
}
async function memesSommes(tx: Transaction, ent: string, fond: Json, decimales: number): Promise<LigneDuDossier[]> {
  const tiroir = texte(fond.accountId), entree = fond.kind === 'autre-entree', montant = enEntier(fond.amount, decimales);
  const lignes = (await tx.query(`select d.cle, d.rang, d.revision, d.contenu from socle.dossier_v10 d
     where d.entreprise = $1 and d.collection = 'movements' and d.contenu->>'date' between ($2::date - 7)::text and ($2::date + 7)::text
       and coalesce(d.contenu->>'ouverture', '') <> 'true'
       and (case when $4 then (d.contenu->>'kind' = 'virement' and d.contenu->>'versAccountId' = $3) or (d.contenu->>'kind' = 'apport' and d.contenu->>'accountId' = $3)
                 else d.contenu->>'kind' in ('virement', 'retrait') and d.contenu->>'accountId' = $3 end)
       and not exists (select 1 from caisse.sortie x join caisse.session s on s.id = x.session where x.entreprise = $1 and s.fermee_le is not null
         and left(x.origine, length('movements/' || d.cle || '#')) = 'movements/' || d.cle || '#')
     order by d.contenu->>'date' desc, d.rang desc limit 50`, [ent, texte(fond.date), tiroir, entree])).rows as LigneDuDossier[];
  return lignes.filter((l) => enEntier(l.contenu.amount, decimales) === montant);
}

// Ce que le responsable a encore à dire : les ouvertures dont l'argent n'a pas de contrepartie, la plus récente d'abord.
export async function fondsAPreciser(tx: Transaction, ent: string, decimales: number) {
  const l = (await tx.query(`select s.id session, k.nom caisse, u.nom qui, s.ouverte_le le, d.contenu from caisse.session s
      join socle.dossier_v10 d on d.entreprise = s.entreprise and d.collection = 'movements' and d.cle = 'fond-' || s.id
      join caisse.caisse k on k.id = s.caisse join socle.utilisateur u on u.id = s.ouverte_par
     where s.entreprise = $1 and d.contenu->>'kind' in ('autre-entree', 'autre-sortie') and coalesce(d.contenu->>'compte', '') = ''
     order by s.ouverte_le desc limit 20`, [ent])).rows as { session: string; caisse: string; qui: string; le: Date; contenu: Json }[];
  const fonds = [];
  for (const f of l) {
    if (!aDire(f.contenu)) continue;
    fonds.push({ session: f.session, caisse: f.caisse, qui: f.qui, le: f.le, entree: f.contenu.kind === 'autre-entree', montant: versTexte(enEntier(f.contenu.amount, decimales), decimales), compte: texte(f.contenu.accountId),
      deja: (await dejaNotes(tx, ent, f.contenu, decimales)).map((d) => ({ cle: d.cle, date: texte(d.contenu.date), nature: texte(d.contenu.kind), libelle: texte(d.contenu.label), autre: texte(d.contenu.accountId) === texte(f.contenu.accountId) ? texte(d.contenu.versAccountId) : texte(d.contenu.accountId) })) });
  }
  return fonds;
}

type Outils = { deviseDe: (tx: Transaction, entreprise: string) => Promise<{ devise: string; decimales: number }> };
export function routeFond({ deviseDe }: Outils): Route<never> {
  const route: Route<{ origine: string }> = {
    methode: 'PUT', chemin: '/entreprises/:entreprise/caisse/fond/:session', geste: 'caisse.fond.preciser',
    corps: z.object({ origine: z.string().trim().min(1).max(250) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const lire = async (cle: string) => (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'movements' and cle = $2 for update`, [ent, cle])).rows[0] as LigneDuDossier | undefined;
      const fond = await lire(`fond-${params.session ?? ''}`);
      if (!fond || !aDire(fond.contenu)) throw new Refus('caisse.fond_deja_dit');
      const { decimales } = await deviseDe(tx, ent);
      const entree = fond.contenu.kind === 'autre-entree', tiroir = texte(fond.contenu.accountId);
      const changer = (l: LigneDuDossier, contenu: Json | null) => ({ collection: 'movements', cle: l.cle, rang: l.rang, revision: Number(l.revision), contenu });
      const changements = [];
      if (corps.origine.startsWith('deja:')) {
        // L'argent était déjà noté : ce mouvement-là reste, celui de l'ouverture s'en va. Il est parti AVANT que le tiroir se
        // compte : le Z de la session ouverte ne le retire pas une seconde fois.
        const cle = corps.origine.slice('deja:'.length);
        const autre = (await dejaNotes(tx, ent, fond.contenu, decimales)).some((d) => d.cle === cle) ? await lire(cle) : undefined;
        if (!autre) throw new Refus('caisse.fond_origine');
        changements.push(changer(autre, { ...autre.contenu, ouverture: true, ouvertureDe: tiroir }), changer(fond, null));
      } else {
        const neuf = await selonOrigine(tx, ent, tiroir, entree, corps.origine);
        if (aDire({ ...neuf, ouverture: true })) throw new Refus('caisse.fond_origine');
        const reste = Object.fromEntries(Object.entries(fond.contenu).filter(([k]) => !['kind', 'accountId', 'versAccountId', 'compte', 'label', 'compris'].includes(k)));
        // Passé d'une caisse à l'autre : l'autre ouverture a pu noter la même somme, dans l'autre sens. Un seul virement les dit, et
        // le Z d'aucune des deux ne le recompte (`ouvertureAutre`, sortie.ts) : chacune a compté son fond après.
        const jumeau = neuf.kind === 'virement' ? (await tx.query(`select d.cle, d.rang, d.revision, d.contenu from socle.dossier_v10 d where d.entreprise = $1 and d.collection = 'movements' and left(d.cle, 5) = 'fond-'
            and d.contenu->>'accountId' = $2 and d.contenu->>'kind' = $3 and coalesce(d.contenu->>'compte', '') = '' and d.contenu->>'date' between ($4::date - 1)::text and ($4::date + 1)::text for update`,
          [ent, corps.origine.slice('compte:'.length), entree ? 'autre-sortie' : 'autre-entree', texte(fond.contenu.date)])).rows as LigneDuDossier[] : [];
        const meme = jumeau.find((j) => aDire(j.contenu) && enEntier(j.contenu.amount, decimales) === enEntier(fond.contenu.amount, decimales));
        changements.push(changer(fond, { ...reste, ...neuf, ...(meme ? { ouvertureAutre: corps.origine.slice('compte:'.length) } : {}) }));
        if (meme) changements.push(changer(meme, null));
      }
      const ecrits = await appliquer(tx, ent, qui.utilisateur, changements, { serveur: true });
      await tracer(tx, ent, 'caisse.fond.preciser', { type: 'session_caisse', id: params.session ?? '' }, { nature: texte(fond.contenu.kind) }, { origine: corps.origine });
      return { corps: { mouvements: changements.map((c, i) => ({ cle: c.cle, rang: c.rang, revision: ecrits[i]?.revision ?? null, contenu: c.contenu })) } };
    },
  };
  return route as unknown as Route<never>;
}
