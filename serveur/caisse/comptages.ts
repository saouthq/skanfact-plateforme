// Un tiroir compté ne bouge plus (1.390.399 ; docs/caisse.md, « Un tiroir compté ne bouge plus »).
//
// Un tiroir se compte deux fois par session : à son ouverture (le fond) et à son Z. Après un comptage, il contient ce qu'on y a compté, quoi
// qu'on écrive ensuite dans la Trésorerie. Chaque côté d'un mouvement appartient donc à UN comptage : le premier qui l'a vu.
//
// UNE règle : quand ce qu'on savait d'un mouvement change après ce comptage (il se note en retard, se corrige, s'annule), le tiroir ne bouge
// pas ; c'est l'écart que ce comptage avait trouvé qui change, d'autant.
//   - L'écart d'une OUVERTURE est dans son mouvement (`fond-<session>`) : il diminue, s'en va, ou naît, à préciser.
//   - L'écart d'un Z est passé au 658 (il manquait) ou au 758 (il y en avait trop). Le Z ne se réécrit pas : deux mouvements posés à côté de lui
//     (`repris-<session>-658` et `-758`, marqués `ecartDe`) ramènent chaque compte à ce que l'écart est devenu.
// Tant que le comptage reste à faire (la caisse ouverte a noté l'argent dans sa session, ou le tiroir est fermé et personne ne l'a rouvert), il n'y
// a rien à reprendre : le prochain comptage verra le bon chiffre.

import { versTexte } from '../../moteur/argent.ts';
import type { Transaction } from '../base.ts';
import { rendre, t } from '../../textes/index.ts';
import { appliquer } from '../v10/dossier.ts';
import { enNombreV10 } from '../v10/lecture.ts';
import { absolu, aDire, autreCaisse, mouvementDuFond, rangSuivant, resteADire, valeurDuFond } from './fond.ts';
import './textes.ts';

type Json = Record<string, unknown>;
export type Comptage = { genre: 'ouverture' | 'z'; session: string };
// Un mouvement que le serveur a posé, changé ou retiré (`contenu` nul) : l'écran qui a fait le geste l'adopte.
export type MouvementEcrit = { cle: string; rang: number | null; revision: number | null; contenu: Json | null };
const texte = (v: unknown) => (typeof v === 'string' ? v : '');

// Noté en retard, un passage dit lui-même quel comptage l'avait déjà vu, tiroir par tiroir : `vuPar: { "<compte>": "ouverture:<session>" }`.
export const marqueDe = (c: Comptage) => `${c.genre}:${c.session}`;
export function comptageMarque(contenu: unknown, tiroir: string): Comptage | null {
  const v = contenu && typeof contenu === 'object' ? (contenu as { vuPar?: unknown }).vuPar : undefined;
  const [genre, session] = texte(v && typeof v === 'object' ? (v as Json)[tiroir] : '').split(':');
  return (genre === 'ouverture' || genre === 'z') && session ? { genre, session } : null;
}

// Ce qu'un Z garde encore sans explication : son écart, et ce qu'on lui a déjà rendu depuis (un fond mal tapé, un passage repris). `cote` : les
// mouvements de cette règle-ci, qu'elle réécrit.
type Ecart = { fige: bigint; ailleurs: bigint; repris: Map<string, { rang: number | null; revision: number; valeur: bigint; date: string }>; jour: string };
async function ecartDuZ(tx: Transaction, ent: string, session: string, decimales: number): Promise<Ecart> {
  const s = (await tx.query(`select coalesce(ecart, 0)::text ecart, (coalesce(fermee_le, ouverte_le) at time zone 'Africa/Tunis')::date::text jour from caisse.session where entreprise = $1 and id = $2`, [ent, session])).rows[0] as { ecart: string; jour: string };
  const l = (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'movements' and contenu->>'ecartDe' = $2 for update`, [ent, session])).rows as { cle: string; rang: number | null; revision: string; contenu: Json }[];
  const valeur = (m: Json) => valeurDuFond(m, texte(m.accountId), decimales);
  const a = l.filter((x) => !x.cle.startsWith('repris-')), r = l.filter((x) => x.cle.startsWith('repris-'));
  return { fige: BigInt(s.ecart), jour: s.jour, ailleurs: a.reduce((n, x) => n + valeur(x.contenu), 0n),
    repris: new Map(r.map((x) => [x.cle, { rang: x.rang, revision: Number(x.revision), valeur: valeur(x.contenu), date: texte(x.contenu.date) }])) };
}
export async function ecartRestant(tx: Transaction, ent: string, session: string, decimales: number): Promise<bigint> {
  const e = await ecartDuZ(tx, ent, session, decimales);
  return e.fige + e.ailleurs + [...e.repris.values()].reduce((n, x) => n + x.valeur, 0n);
}

const ecrire = async (tx: Transaction, ent: string, utilisateur: string, m: { cle: string; rang: number | null; revision: number | null; contenu: Json | null }): Promise<MouvementEcrit> => {
  const rang = m.rang ?? await rangSuivant(tx, ent);
  const [ecrit] = await appliquer(tx, ent, utilisateur, [{ collection: 'movements', cle: m.cle, rang, revision: m.revision, contenu: m.contenu }], { serveur: true });
  return { cle: m.cle, rang, revision: ecrit?.revision ?? null, contenu: m.contenu };
};

// L'écart d'un comptage grandit de `de` (en plus dans le tiroir, positif). `jour` : celui du mouvement qui a changé ; rien ne s'écrit avant lui,
// donc jamais dans une période que le comptable a déjà reçue.
export async function reprendre(tx: Transaction, ent: string, utilisateur: string, c: Comptage, tiroir: string, de: bigint, jour: string, decimales: number): Promise<MouvementEcrit[]> {
  if (de === 0n) return [];
  if (c.genre === 'ouverture') {
    const m = await mouvementDuFond(tx, ent, c.session, true), avant = m ? valeurDuFond(m.contenu, tiroir, decimales) : 0n, apres = avant + de;
    const clos = texte((await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'closedUntil'`, [ent])).rows[0]?.contenu);
    const date = m ? texte(m.contenu.date) : jour;
    // Une ouverture dite d'une autre caisse, ou rangée ailleurs dans la Trésorerie, ne se retouche pas : l'autre tiroir en dépend. Close, non plus.
    const intouchable = m && ((avant === 0n && !aDire(m.contenu)) || await autreCaisse(tx, ent, m.contenu, tiroir));
    if (!intouchable && !(clos && date <= clos)) {
      // Une réponse donnée (« apportés par le gérant ») tient tant que l'argent va dans le même sens.
      const garde = m && !aDire(m.contenu) && apres !== 0n && apres > 0n === avant > 0n ? m.contenu : null;
      const contenu = apres === 0n ? null : garde ? { ...garde, amount: enNombreV10(versTexte(absolu(apres), decimales)) } : await resteADire(tx, ent, c.session, tiroir, apres, date, decimales);
      return [await ecrire(tx, ent, utilisateur, { cle: `fond-${c.session}`, rang: m ? m.rang : null, revision: m ? Number(m.revision) : null, contenu })];
    }
  }
  const e = await ecartDuZ(tx, ent, c.session, decimales), avant = e.fige + e.ailleurs;
  const apres = avant + [...e.repris.values()].reduce((n, x) => n + x.valeur, 0n) + de;
  const manque = (n: bigint) => (n < 0n ? n : 0n), excedent = (n: bigint) => (n > 0n ? n : 0n);
  const ecrits: MouvementEcrit[] = [];
  for (const [compte, voulu] of [['658', manque(apres) - manque(avant)], ['758', excedent(apres) - excedent(avant)]] as const) {
    const cle = `repris-${c.session}-${compte}`, la = e.repris.get(cle);
    if ((la?.valeur ?? 0n) === voulu) continue;
    const contenu: Json | null = voulu === 0n ? null : { id: cle, date: [jour, e.jour, la?.date ?? ''].sort().at(-1), kind: voulu > 0n ? 'autre-entree' : 'autre-sortie', amount: enNombreV10(versTexte(absolu(voulu), decimales)),
      accountId: tiroir, compte, method: 'especes', reference: 'Z', label: rendre(t('caisse.ecart.repris'), 'fr'), ecartDe: c.session };
    ecrits.push(await ecrire(tx, ent, utilisateur, { cle, rang: la ? la.rang : null, revision: la ? la.revision : null, contenu }));
  }
  return ecrits;
}

// Le comptage qui a vu CE geste du tiroir en premier, quand aucune session ne l'a noté : la première ouverture de ce tiroir après lui, ou le Z de la
// session où il s'est fait (retiré avant ce Z, puis remis). Une ouverture d'un écran d'avant (sans `garde`) n'a rien comparé : elle n'a pas d'écart à reprendre (`muette`).
export async function comptageApres(tx: Transaction, ent: string, geste: string, caisses: string[]): Promise<(Comptage & { muette: boolean }) | null> {
  const s = (await tx.query(`select s.id, s.ouverte_le > g.cree_le ouverture, s.garde is null muette from caisse.session s join caisse.tiroir g on g.entreprise = s.entreprise and g.id::text = $2
    where s.entreprise = $1 and s.caisse = any($3::uuid[]) and (s.ouverte_le > g.cree_le or s.fermee_le > g.cree_le)
    order by case when s.ouverte_le > g.cree_le then s.ouverte_le else s.fermee_le end, s.id limit 1`, [ent, geste, caisses])).rows[0] as { id: string; ouverture: boolean; muette: boolean } | undefined;
  return s ? { genre: s.ouverture ? 'ouverture' : 'z', session: s.id, muette: s.ouverture && s.muette } : null;
}

// ── Le passage qu'on note en retard ──
// Un tiroir a peut-être déjà été compté avec cet argent, sans que personne ne dise d'où il venait : à son ouverture (encore à préciser), ou à un Z.
// Les écarts de ce tiroir que personne n'a expliqués, sur une semaine, comme l'ouverture ; les plus récents d'abord.
export type DejaCompte = Comptage & { le: Date; ecart: bigint };
async function inexpliques(tx: Transaction, ent: string, caisses: string[], tiroir: string, decimales: number): Promise<DejaCompte[]> {
  const sessions = (await tx.query(`select id, ouverte_le, fermee_le, coalesce(ecart, 0) <> 0 ecart from caisse.session where entreprise = $1 and caisse = any($2::uuid[]) and coalesce(fermee_le, now()) > now() - interval '7 days'
    order by ouverte_le desc, id limit 60`, [ent, caisses])).rows as { id: string; ouverte_le: Date; fermee_le: Date | null; ecart: boolean }[];
  const trouves: DejaCompte[] = [];
  for (const s of sessions) {
    const z = s.fermee_le && s.ecart ? await ecartRestant(tx, ent, s.id, decimales) : 0n, m = await mouvementDuFond(tx, ent, s.id);
    if (s.fermee_le && z) trouves.push({ genre: 'z', session: s.id, le: s.fermee_le, ecart: z });
    if (m && aDire(m.contenu) && texte(m.contenu.accountId) === tiroir) trouves.push({ genre: 'ouverture', session: s.id, le: s.ouverte_le, ecart: valeurDuFond(m.contenu, tiroir, decimales) });
  }
  return trouves;
}
// Le comptage qui a trouvé exactement cette somme ; à défaut, le plus récent qui en a trouvé davantage dans le même sens (deux passages pas notés
// se comptent ensemble) ; à défaut, le plus gros, si tous ensemble l'expliquent. `montant` : ce que le passage met dans le tiroir (positif) ou en retire.
export async function dejaCompte(tx: Transaction, ent: string, caisse: string, tiroir: string, montant: bigint, decimales: number): Promise<DejaCompte | null> {
  const l = (await inexpliques(tx, ent, [caisse], tiroir, decimales)).filter((x) => x.ecart > 0n === montant > 0n), cherche = absolu(montant);
  const juste = l.find((x) => x.ecart === montant) ?? l.find((x) => absolu(x.ecart) > cherche);
  return juste ?? (l.reduce((n, x) => n + absolu(x.ecart), 0n) >= cherche ? l.reduce((a, x) => (absolu(x.ecart) > absolu(a.ecart) ? x : a)) : null);
}
// Ce que chaque comptage rend d'un passage noté en retard : d'abord celui qui le dit, jusqu'à zéro ; un autre oubli a pu prendre une part du sien, et
// le reste se retrouve dans les autres. Ce que rien n'explique reste au premier. `de` : comme `reprendre`.
export async function repartir(tx: Transaction, ent: string, caisses: string[], tiroir: string, c: Comptage, de: bigint, decimales: number): Promise<{ comptage: Comptage; de: bigint }[]> {
  const l = (await inexpliques(tx, ent, caisses, tiroir, decimales)).filter((x) => x.ecart > 0n !== de > 0n), sien = (x: Comptage) => marqueDe(x) === marqueDe(c);
  const parts: { comptage: Comptage; de: bigint }[] = [];
  let reste = de;
  for (const x of [...l.filter(sien), ...l.filter((y) => !sien(y))]) {
    const prend = absolu(x.ecart) < absolu(reste) ? -x.ecart : reste;
    if (prend !== 0n) parts.push({ comptage: { genre: x.genre, session: x.session }, de: prend });
    reste -= prend;
  }
  if (reste !== 0n) { const premier = parts.find((p) => sien(p.comptage)); if (premier) premier.de += reste; else parts.push({ comptage: c, de: reste }); }
  return parts;
}
