// « Croissance » (1.390.517 ; base 0338 ; docs/console.md), pur : est-ce que SkanFact grandit, mois par mois, et pourquoi on le quitte.
//
// L'état d'un mois passé se RELIT, il ne se garde nulle part : l'histoire d'un abonnement ne s'efface jamais (plateforme.evenement_abonnement), une facture émise ne
// change plus. À la fin de chaque mois, l'état de chaque abonné est donc déduit de ce qui s'était passé ce jour-là, par la fonction de partout
// (`etatAbonnement`) : un mois fini redonne demain le même chiffre. Le mois en cours s'arrête à aujourd'hui.
//
//   abonné      une période payée qui court, ou la grâce qui la suit : il est encore là, il n'a pas fini de payer. Une résiliation compte jusqu'à son
//               dernier jour payé : c'est ce jour-là qu'il part.
//   par an      ce que paie chacun de ces abonnés, à la facture de sa période, ramené à douze mois, hors taxes, remise déduite, sans le rattrapage
//               d'un module (il ne se paie qu'une fois). « Ce qui revient chaque année » (Argent) est une autre question : ce qu'ils paieront à leur PROCHAINE facture.
//   arrivé      abonné à la fin de ce mois, pas à la fin du mois d'avant. Parti : l'inverse. Les abonnés d'un mois sont donc ceux du mois d'avant, plus les arrivés,
//               moins les partis, toujours.
//   s'en sert   une vente émise ou un achat enregistré dans le mois.
//
// Une entreprise tenue par un cabinet n'est pas un client de plus (c'est le cabinet qui paie) ; les organisations de test ne sont dans aucune liste.

import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import { etatAbonnement, lireFaits, plusJours, plusMois, type Etat, type Faits, type Offre } from '../abonnement/etat.ts';
import { netHt } from '../abonnement/factures.ts';
import { laSemaine } from './mesure.ts';
import type { Entreprise } from './decider.ts';
import type { MoisLu } from './encaisser.ts';
import { CAUSES_SORTIE, type CauseSortie } from './sortie.ts';

export const MOIS_DE_CROISSANCE = 12;
// Une liste de noms se lit d'un coup d'œil : au-delà, elle dit combien ils sont de plus.
export const NOMS_MONTRES = 40;

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const objets = (v: unknown) => (Array.isArray(v) ? v.map(objet) : []);
const texte = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
const jourDe = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const entier = (v: unknown) => (typeof v === 'string' && /^\d+$/.test(v) ? BigInt(v) : null);

// ── Ce que la base rend, lu prudemment ─────────────────────────────────────────────────────────────────────────────────
type Fait = { entreprise: string; le: string; nature: string; apres: Record<string, unknown>; ht: bigint | null };
type PeriodeDeCabinet = { cabinet: string; nom: string; payeLe: string; debut: string; jusquAu: string; ht: bigint };
type SortieLue = { cause: CauseSortie; dit: string; le: string };
export type Lu = { faits: Map<string, Fait[]>; cabinets: PeriodeDeCabinet[]; servent: Map<string, Set<string>>; sorties: Map<string, SortieLue[]> };

// Le hors taxes d'une période, sans ce qui ne se paie qu'une fois : la règle de la facture (netHt), sur ce qui reste une fois le rattrapage ôté.
function sansRattrapage(x: Record<string, unknown>): bigint | null {
  const net = entier(x.ht), rattrapage = entier(x.rattrapageHt) ?? 0n;
  if (net === null) return entier(x.grilleHt);
  if (rattrapage === 0n) return net;
  const taux = typeof x.remiseTaux === 'number' ? x.remiseTaux : 0;
  return netHt(net + (entier(x.remiseHt) ?? 0n) - rattrapage, taux > 0 ? { nature: 'groupe', taux, groupe: null, premiere: null, cabinet: null, jusquAu: null, aussi: null } : null);
}

export function lireCroissance(brut: unknown): Lu {
  const b = objet(brut);
  const faits = new Map<string, Fait[]>();
  for (const x of objets(b.evenements)) {
    const entreprise = texte(x.entreprise), le = jourDe(x.le);
    if (!entreprise || !le) continue;
    faits.set(entreprise, [...(faits.get(entreprise) ?? []), { entreprise, le, nature: String(x.nature ?? ''), apres: objet(x.apres), ht: sansRattrapage(x) }]);
  }
  const cabinets = objets(b.cabinets).flatMap((x): PeriodeDeCabinet[] => {
    const cabinet = texte(x.cabinet), nom = texte(x.nom), payeLe = jourDe(x.payeLe), debut = jourDe(x.debut), jusquAu = jourDe(x.jusquAu), ht = entier(x.ht);
    return cabinet && nom && payeLe && debut && jusquAu && ht !== null ? [{ cabinet, nom, payeLe, debut, jusquAu, ht: ht - (entier(x.rattrapageHt) ?? 0n) }] : [];
  });
  const servent = new Map<string, Set<string>>();
  for (const x of objets(b.servent)) {
    const entreprise = texte(x.entreprise), mois = texte(x.mois);
    if (entreprise && mois) servent.set(mois, (servent.get(mois) ?? new Set()).add(entreprise));
  }
  // Les sorties notées de chacun, dans l'ordre où la base les rend : la plus ancienne d'abord.
  const sorties = new Map<string, SortieLue[]>();
  for (const x of objets(b.sorties)) {
    const entreprise = texte(x.entreprise), le = jourDe(x.le), cause = CAUSES_SORTIE.find((c) => c === x.cause);
    if (entreprise && le && cause) sorties.set(entreprise, [...(sorties.get(entreprise) ?? []), { cause, dit: String(x.dit ?? ''), le }]);
  }
  return { faits, cabinets, servent, sorties };
}

// ── L'état d'un abonnement, un jour passé ──────────────────────────────────────────────────────────────────────────────
// Ce que l'histoire disait ce jour-là : la ligne laissée par le dernier geste. Un fait qui ne dit pas tout (la création d'un essai, un paiement d'avant la 0111)
// se lit par-dessus celui d'avant.
export function faitsAu(histoire: readonly Fait[], jour: string, regles: Faits['regles']): Faits | null {
  let ligne: Record<string, unknown> | null = null;
  for (const f of histoire) if (f.le <= jour) ligne = { ...(ligne ?? {}), ...f.apres };
  if (!ligne) return null;
  return { ...lireFaits({ connu: true, essaiJusquAu: ligne.essai_jusqu_au ?? ligne.essaiJusquAu, payeJusquAu: ligne.paye_jusqu_au, offre: ligne.offre, periodicite: ligne.periodicite,
    resilieLe: ligne.resilie_le, suspenduLe: ligne.suspendu_le, offert: ligne.offert, delai: { echeance: ligne.delai_echeance, jusquAu: ligne.delai_jusqu_au } }), regles };
}
export const estAbonne = (e: Etat) => e.etat === 'actif' || (e.etat === 'en_retard' && !e.apresEssai);

// La période payée qui court ce jour-là : la dernière commencée. Payée d'avance, la suivante attend son premier jour (0121).
function periodeAu(histoire: readonly Fait[], jour: string): { offre: Offre | null; parAn: bigint | null } | null {
  const payees = histoire.filter((f) => f.nature === 'paye' && f.le <= jour);
  const commencees = payees.filter((f) => (jourDe(f.apres.debut) ?? f.le) <= jour);
  const p = commencees.at(-1) ?? payees.at(-1);
  if (!p) return null;
  const offre = p.apres.offre === 'essentiel' || p.apres.offre === 'complet' ? p.apres.offre : null;
  return { offre, parAn: p.ht === null ? null : p.apres.periodicite === 'mensuel' ? p.ht * 12n : p.ht };
}

// ── Mois par mois ──────────────────────────────────────────────────────────────────────────────────────────────────────
export type Nomme = { id: string; nom: string; cabinet: boolean };
export type Arrive = Nomme & { offre: Offre | null; parAnHt: string | null; retour: boolean };
export type Raison = 'non_renouvele' | 'resilie' | 'suspendu' | 'offert' | 'autre';
export type Parti = Nomme & { raison: Raison; cause: CauseSortie | null; dit: string | null };
export type Liste<T> = { n: number; noms: T[] };
export type MoisDeCroissance = {
  mois: string; jour: string;
  // `parAnDePlus` : ce que ce mois dit de plus que le mois d'avant (« 312.000 », « -39.000 ») ; `reste` : l'encaissé moins les coûts, quand les deux sont notés.
  abonnes: number; enRetard: number; parAnHt: string; parAnDePlus: string; sansPrix: number;
  arrives: Liste<Arrive>; partis: Liste<Parti>;
  inscrits: Liste<Nomme>; servent: number;
  // Les essais dont le dernier jour est tombé ce mois-là : combien ont pris un abonnement depuis, et les autres.
  essais: { finis: number; abonnes: number; sans: Liste<Nomme> };
  encaisse: string | null; couts: string | null; reste: string | null;
};
export type Croissance = { mois: MoisDeCroissance[]; semaine: { inscrits: number; avant: number }; departs: { cause: CauseSortie | 'sans'; clients: Liste<Parti> }[] };

const listeDe = <T extends { nom: string }>(xs: readonly T[]): Liste<T> => ({ n: xs.length, noms: [...xs].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })).slice(0, NOMS_MONTRES) });
const nomme = (e: Entreprise): Nomme => ({ id: e.id, nom: e.raisonSociale, cabinet: false });
const dernierJour = (mois: string) => plusJours(plusMois(`${mois}-01`, 1), -1);

// Les mois montrés : douze au plus, à partir de la première inscription (avant l'ouverture, il n'y a rien à dire).
export function moisMontres(liste: readonly Entreprise[], jour: string, combien = MOIS_DE_CROISSANCE): string[] {
  const premiere = liste.map((e) => e.creeLe).filter(Boolean).sort()[0]?.slice(0, 7) ?? jour.slice(0, 7);
  return Array.from({ length: combien }, (_, i) => plusMois(`${jour.slice(0, 7)}-01`, i - combien + 1).slice(0, 7)).filter((m) => m >= premiere);
}
// Ce que la base lit : du premier jour du mois d'avant le premier (pour savoir qui arrive) à aujourd'hui.
export const debutDeLecture = (mois: readonly string[], jour: string) => plusMois(`${mois[0] ?? jour.slice(0, 7)}-01`, -1);

type Abonne = Nomme & { offre: Offre | null; parAn: bigint | null; retard: boolean };
// `editeur` : l'entreprise SkanFact elle-même, qui n'est pas son propre client.
export function croissance(liste: readonly Entreprise[], lu: Lu, argent: readonly MoisLu[], jour: string, mois = moisMontres(liste, jour), editeur: string | null = null): Croissance {
  const clients = liste.filter((e) => !e.faits.bacASable && e.id !== editeur);
  const parId = new Map(clients.map((e) => [e.id, e]));
  // Une entreprise tenue par un cabinet n'est pas une inscription, ni une entreprise qui s'en sert : c'est le cabinet qui travaille.
  const comptees = clients.filter((e) => !e.faits.tenuParCabinet);

  // L'état d'un jour passé se déduit de l'histoire ; celui d'aujourd'hui est déjà connu, le même que partout dans la console.
  const etatAu = (e: Entreprise, j: string): Etat | null => {
    if (j === jour) return e.etat;
    const f = faitsAu(lu.faits.get(e.id) ?? [], j, e.faits.regles);
    return f ? etatAbonnement(f, j) : null;
  };
  const abonnesAu = (j: string): Map<string, Abonne> => {
    const m = new Map<string, Abonne>();
    for (const e of clients) {
      const etat = etatAu(e, j);
      if (!etat || !estAbonne(etat)) continue;
      const p = periodeAu(lu.faits.get(e.id) ?? [], j);
      m.set(e.id, { ...nomme(e), offre: p?.offre ?? (etat.etat === 'actif' ? etat.offre : null), parAn: p?.parAn ?? null, retard: etat.etat === 'en_retard' });
    }
    for (const c of lu.cabinets) if (c.payeLe <= j && c.debut <= j && j <= c.jusquAu) m.set(c.cabinet, { id: c.cabinet, nom: c.nom, cabinet: true, offre: null, parAn: c.ht, retard: false });
    return m;
  };
  const enTout = (m: ReadonlyMap<string, Abonne>) => [...m.values()].reduce((s, x) => s + (x.parAn ?? 0n), 0n);
  // Pourquoi il n'est plus abonné, ce jour-là : son état le dit ; sa sortie dit la raison que le client a donnée.
  const raisonDe = (id: string, j: string): Raison => {
    const e = parId.get(id), etat = e ? etatAu(e, j) : null;
    if (etat?.etat === 'hors') return etat.raison === 'offert' ? 'offert' : 'autre';
    if (etat?.etat === 'lecture_seule' && etat.raison !== 'essai_termine') return etat.raison;
    return e ? 'autre' : 'non_renouvele';
  };
  // La fin de chaque mois, l'une après l'autre ; la première est celle du mois d'avant le premier montré.
  const bouts = [plusMois(`${mois[0] ?? jour.slice(0, 7)}-01`, -1).slice(0, 7), ...mois];
  const finDe = (m: string) => (m === jour.slice(0, 7) ? jour : dernierJour(m));
  const photos = bouts.map((m) => abonnesAu(finDe(m)));
  const laPhoto = (k: number): ReadonlyMap<string, Abonne> => photos[k] ?? new Map();
  // La raison d'un départ est celle qu'on a notée pendant CET abonnement-là, ou depuis : qui part, revient puis repart ne traîne pas la raison d'avant.
  const sortieDe = (id: string, k: number): SortieLue | null => {
    let debut = k - 1;
    while (debut > 0 && laPhoto(debut - 1).has(id)) debut -= 1;
    const retour = photos.findIndex((p, i) => i > k && p.has(id));
    const du = debut > 0 ? `${bouts[debut] ?? ''}-01` : '', au = retour > 0 ? dernierJour(bouts[retour - 1] ?? '') : jour;
    return (lu.sorties.get(id) ?? []).filter((s) => s.le >= du && s.le <= au).at(-1) ?? null;
  };
  const partisDe = mois.map((_, i): Parti[] => [...laPhoto(i).values()].filter((a) => !laPhoto(i + 1).has(a.id)).map((a) => {
    const s = sortieDe(a.id, i + 1);
    return { id: a.id, nom: a.nom, cabinet: a.cabinet, raison: raisonDe(a.id, finDe(mois[i] ?? '')), cause: s?.cause ?? null, dit: s ? s.dit : null };
  }));
  const suite = mois.map((m, i): MoisDeCroissance => {
    const j = finDe(m), avantLui = laPhoto(i), ici = laPhoto(i + 1), partis = partisDe[i] ?? [];
    const arrives = [...ici.values()].filter((a) => !avantLui.has(a.id)).map((a): Arrive => ({ id: a.id, nom: a.nom, cabinet: a.cabinet, offre: a.offre, parAnHt: a.parAn === null ? null : versTexte(a.parAn, 3),
      retour: photos.slice(0, i + 1).some((p) => p.has(a.id)) }));
    const finis = comptees.filter((e) => !e.faits.offert && e.faits.essaiJusquAu !== null && e.faits.essaiJusquAu.slice(0, 7) === m && e.faits.essaiJusquAu < jour);
    const paye = (e: Entreprise) => (lu.faits.get(e.id) ?? []).some((f) => f.nature === 'paye');
    const a = argent.find((x) => x.mois === m), parAn = enTout(ici);
    return {
      mois: m, jour: j, abonnes: ici.size, enRetard: [...ici.values()].filter((x) => x.retard).length,
      parAnHt: versTexte(parAn, 3), parAnDePlus: versTexte(parAn - enTout(avantLui), 3), sansPrix: [...ici.values()].filter((x) => x.parAn === null).length,
      arrives: listeDe(arrives), partis: listeDe(partis),
      inscrits: listeDe(comptees.filter((e) => e.creeLe.slice(0, 7) === m).map(nomme)), servent: comptees.filter((e) => lu.servent.get(m)?.has(e.id)).length,
      essais: { finis: finis.length, abonnes: finis.filter(paye).length, sans: listeDe(finis.filter((e) => !paye(e)).map(nomme)) },
      encaisse: a?.encaisse ?? null, couts: a?.couts ?? null, reste: a?.couts ? versTexte(depuisTexte(a.encaisse, 3) - depuisTexte(a.couts, 3), 3) : null,
    };
  });
  // Les causes, de la plus fréquente à la moins fréquente ; un départ sans raison notée se dit, en dernier.
  const tousPartis = partisDe.flat();
  const departs = [...CAUSES_SORTIE, 'sans' as const].map((cause) => ({ cause, clients: listeDe(tousPartis.filter((p) => (p.cause ?? 'sans') === cause)) })).filter((x) => x.clients.n > 0)
    .sort((a, b) => Number(a.cause === 'sans') - Number(b.cause === 'sans') || b.clients.n - a.clients.n);
  const s = laSemaine(jour), dans = (du: string, au: string) => comptees.filter((e) => e.creeLe >= du && e.creeLe <= au).length;
  return { mois: suite, semaine: { inscrits: dans(s.du, s.au), avant: dans(s.avantDu, s.avantAu) }, departs };
}
