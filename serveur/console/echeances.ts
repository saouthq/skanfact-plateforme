// Les échéances des abonnements, pour la console (skanfact docs/cadrage/10-console.md § 2.4 ; docs/console.md ; 0084),
// pur. Sur la MÊME liste que les clients et l'accueil (`lireEntreprises`, `categorie`) : chaque carte compte la liste
// qu'elle ouvre, par la même fonction (C3). Ce qui vient (la fin d'un essai, le renouvellement d'une période payée), ce
// qui presse (la grâce, et le jour de sa lecture seule), ce qui est fermé (la lecture seule), et ce qui n'a pas
// d'échéance. Les relances sont celles qui sont parties pour l'échéance d'AUJOURD'HUI, jamais pour une échéance passée.
//
// Les montants sont HORS TAXES, ceux de la prochaine facture (serveur/console/renouvellements.ts, la règle de la
// facture : le prix du premier jour de la période, ce qui s'y ajoute, la remise de la période, qui se dit), en texte
// exact ; un montant qu'on ne sait pas encore dire ne s'invente pas (C2).

import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import { echeanceDe, graceDe, joursDuRang, joursEntre, plusJours, relancesDu, type Etat, type Faits, type Offre, type Periodicite, type Rang } from '../abonnement/etat.ts';
import type { DuMessage } from '../abonnement/message.ts';
import { lireRemise, type NatureRemise, type Remise } from '../abonnement/remise.ts';
import { categorie, CATEGORIES, LECTURE_SEULE_DE_LA_SEMAINE, type Categorie, type Entreprise } from './decider.ts';
import type { Renouvellements } from './renouvellements.ts';
import type { AbonnementDuCabinet } from './cabinets.ts';

// « Les échéances des 30 prochains jours » ; une semaine, pour les sous-titres des cartes (la lecture seule « de la
// semaine » est celle d'« À décider », par la même règle).
export const AVENIR_JOURS = 30;
export const SEMAINE = 7;

// ── Ce que la base ajoute (plateforme.console_echeances, plateforme.prix_du_jour), lu prudemment ─────────────────────
export type Auteur = { nom: string; role: string } | null;
export type Evenement = { le: string; motif: string | null; jours: number | null; qui: Auteur };
// La dernière échéance relancée d'une entreprise, et l'instant de chaque relance partie pour elle.
export type Parties = { echeance: string; rangs: Partial<Record<Rang, string>> };
// L'offre choisie dans l'application, dont la facture n'est pas encore née (0340).
export type Choisie = { offre: Offre; periodicite: Periodicite };
export type Extras = {
  relances: Map<string, Parties>;
  prolongation: Map<string, Evenement>;
  offert: Map<string, Evenement>;
  suspension: Map<string, Evenement>;
  choisies: Map<string, Choisie>;
};
// Un rang lu de la base : « lecture_seule », ou les jours avant l'échéance (« j15 », « j3 » : les règles en posent d'autres).
export const estRang = (r: string): r is Rang => r === 'lecture_seule' || joursDuRang(r) !== null;
const NATURES = { essai_prolonge: 'prolongation', offert: 'offert', suspendu: 'suspension' } as const;

export function lireExtras(brut: unknown): Extras {
  const x = (brut ?? {}) as { relances?: unknown; evenements?: unknown; choisies?: unknown };
  const e: Extras = { relances: new Map(), prolongation: new Map(), offert: new Map(), suspension: new Map(), choisies: new Map() };
  for (const r of Array.isArray(x.relances) ? x.relances as Record<string, unknown>[] : []) {
    if (typeof r.entreprise !== 'string' || typeof r.echeance !== 'string') continue;
    const rangs: Partial<Record<Rang, string>> = {};
    const lus = (r.rangs ?? {}) as Record<string, unknown>;
    for (const [rang, le] of Object.entries(lus)) if (estRang(rang) && typeof le === 'string') rangs[rang] = le;
    e.relances.set(r.entreprise, { echeance: r.echeance, rangs });
  }
  for (const v of Array.isArray(x.evenements) ? x.evenements as Record<string, unknown>[] : []) {
    const sorte = NATURES[v.nature as keyof typeof NATURES];
    if (!sorte || typeof v.entreprise !== 'string' || typeof v.le !== 'string') continue;
    const q = v.qui as Record<string, unknown> | null;
    e[sorte].set(v.entreprise, {
      le: v.le, motif: typeof v.motif === 'string' ? v.motif : null, jours: typeof v.jours === 'number' ? v.jours : null,
      qui: q && typeof q.nom === 'string' ? { nom: q.nom, role: String(q.role ?? '') } : null,
    });
  }
  for (const c of Array.isArray(x.choisies) ? x.choisies as Record<string, unknown>[] : []) {
    if (typeof c.entreprise !== 'string' || (c.offre !== 'essentiel' && c.offre !== 'complet') || (c.periodicite !== 'annuel' && c.periodicite !== 'mensuel')) continue;
    e.choisies.set(c.entreprise, { offre: c.offre, periodicite: c.periodicite });
  }
  return e;
}

// Les prix du jour, hors taxes, en millimes : « essentiel/annuel » → 390000n.
export type Prix = Map<string, bigint>;
export function lirePrix(brut: unknown): Prix {
  const p: Prix = new Map();
  for (const l of Array.isArray(brut) ? brut as Record<string, unknown>[] : []) {
    if (typeof l.offre === 'string' && typeof l.periodicite === 'string' && /^\d+$/.test(String(l.montantHt))) p.set(`${l.offre}/${l.periodicite}`, BigInt(String(l.montantHt)));
  }
  return p;
}

// ── Une ligne par entreprise ─────────────────────────────────────────────────────────────────────────────────────────
// Une relance : le jour où elle part (ou est partie), l'instant de son départ s'il a eu lieu, et ce qu'elle est
// aujourd'hui, par la règle des envois (serveur/abonnement/etat.ts, `relanceDue`, à chaque passage horaire) : partie ;
// prévue (son jour n'est pas venu) ; à partir (son jour est là : elle part au prochain passage) ; sautée (une relance
// plus proche de l'échéance part à sa place : un essai prolongé de sept jours n'envoie pas celle des quinze jours) ;
// manquée (l'échéance est passée sans elle : elle ne partira plus). L'écran le dit, il ne le recalcule pas.
export type EtatRelance = 'partie' | 'prevue' | 'a_partir' | 'sautee' | 'manquee';
export type Relance = { rang: Rang; prevueLe: string; partieLe: string | null; etat: EtatRelance };
export type LigneEcheance = {
  entreprise: { id: string; nom: string }; organisation: Entreprise['organisation']; tenuePar: string | null;
  etat: Etat; faits: Faits; date: string | null; creeLe: string; pieces: number; derniereActivite: string | null;
  montantHt: string | null; remise: { nature: NatureRemise; taux: number } | null; relances: Relance[];
  // Il a dit qu'il s'en allait (0131) : son échéance vient quand même, plus rien ne lui est écrit (0340).
  part: boolean;
  // L'offre que la prochaine facture portera (0113 : celle choisie pour l'échéance, quand elle a changé), et celle qu'un client vient de choisir (0340).
  facture: { offre: Offre; periodicite: Periodicite } | null; choisie: Choisie | null;
  prolongation: Evenement | null; offert: Evenement | null; suspension: Evenement | null;
};

// L'offre d'une ligne : celle qu'elle paie ; sinon celle qu'elle vient de choisir, ou la dernière qu'elle a eue.
export const offreDe = (l: Pick<LigneEcheance, 'etat' | 'choisie' | 'faits'>): Offre | null => (l.etat.etat === 'actif' ? l.etat.offre : l.choisie?.offre ?? l.faits.offre);

// Le jour qui range une ligne : la fin de l'essai ou de la période payée, le jour de la lecture seule, celui depuis
// lequel elle dure ; rien pour ce qui n'a pas d'échéance.
export function dateDe(e: Etat): string | null {
  switch (e.etat) {
    case 'essai': case 'actif': return e.jusquAu;
    case 'en_retard': return e.lectureSeuleLe;
    case 'lecture_seule': return e.depuis;
    default: return null;
  }
}


// Les relances qui concernent la ligne (serveur/abonnement/etat.ts, `relanceDue`) : celles de la règle du jour (0104 ;
// à la mise en place, quinze jours, sept jours et la veille de l'échéance) et celles déjà parties pour cette échéance sous
// une règle d'avant, puis le jour de la lecture seule. Ni pour une résiliation (elle l'a décidé), ni pour une suspension
// (elle se dit par la console), ni pour ce qui n'a pas d'échéance. Une relance n'est « partie » que pour l'échéance
// d'aujourd'hui : celles d'une échéance passée (avant une prolongation, un paiement) ne comptent plus.
export function relancesDe(e: Etat, f: Faits, partie: Parties | undefined, jour: string, active = true): Relance[] {
  const echeance = echeanceDe(f);
  if (echeance === null) return [];
  const rangs = partie && partie.echeance === echeance ? partie.rangs : {};
  // Une entreprise désactivée n'est plus examinée (plateforme.relances_a_examiner) : ce qui n'est pas parti ne partira plus.
  const nonPartie = (etat: EtatRelance): EtatRelance => (active ? etat : 'manquee');
  // Avant l'échéance, de la moins pressante à la plus pressante : `relanceDue` n'envoie que la plus pressante dont le
  // jour est venu, et rien de moins pressant qu'une relance déjà partie.
  const jours = [...new Set([...relancesDu(f, jour), ...Object.keys(rangs).map(joursDuRang).filter((n): n is number => n !== null)])].sort((a, b) => b - a);
  const avant = jours.map((n) => ({ rang: `j${n}` as Rang, prevueLe: plusJours(echeance, -n), partieLe: rangs[`j${n}`] ?? null }));
  const avantEcheance = (): Relance[] => avant.map((r, i) => {
    const plusPressantes = avant.slice(i + 1);
    const etat: EtatRelance = r.partieLe ? 'partie'
      : jour > echeance ? 'manquee'
        : plusPressantes.some((p) => p.partieLe !== null || p.prevueLe <= jour) ? 'sautee'
          : nonPartie(r.prevueLe <= jour ? 'a_partir' : 'prevue');
    return { ...r, etat };
  });
  // Celle de la lecture seule part le jour où la lecture seule tombe, et ce jour-là seulement : le lendemain, l'échéance
  // sort de ce que le serveur examine (la fin de sa grâce, plateforme.relances_a_examiner).
  const lectureSeule = (prevueLe: string): Relance => {
    const partieLe = rangs.lecture_seule ?? null;
    return { rang: 'lecture_seule', prevueLe, partieLe, etat: partieLe ? 'partie' : jour > prevueLe ? 'manquee' : nonPartie(prevueLe === jour ? 'a_partir' : 'prevue') };
  };
  switch (e.etat) {
    case 'essai': return avantEcheance();
    case 'actif': return e.resilie ? [] : avantEcheance();
    case 'en_retard': return [...avantEcheance(), lectureSeule(e.lectureSeuleLe)];
    case 'lecture_seule': return e.raison === 'essai_termine' || e.raison === 'non_renouvele' ? [lectureSeule(e.depuis)] : [];
    default: return [];
  }
}

// Celles d'un client. Qui s'en va garde ce qui lui a été écrit ; rien de plus ne partira (0340).
export function relancesDuClient(e: Entreprise, extras: Extras, jour: string, part: boolean): Relance[] {
  const toutes = relancesDe(e.etat, e.faits, extras.relances.get(e.id), jour, e.active);
  return part ? toutes.filter((r) => r.partieLe !== null) : toutes;
}

// La remise de la prochaine période de chaque entreprise (plateforme.console_remises_echeances), lue prudemment.
export type Remises = Map<string, Remise>;
export function lireRemisesEcheances(brut: unknown): Remises {
  const r: Remises = new Map();
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return r;
  for (const [id, v] of Object.entries(brut as Record<string, unknown>)) {
    const remise = lireRemise(v);
    if (remise) r.set(id, remise);
  }
  return r;
}
// Ce qu'un paiement coûterait : la prochaine facture (le renouvellement d'une période payée, ou ce qui rouvrirait une
// entreprise qui n'a pas renouvelé), par la règle de la facture. Rien pour ce qui ne se renouvelle pas
// (renouvellements.ts, aRenouveler).
export function lignesEcheances(liste: Entreprise[], extras: Extras, renouvellements: Renouvellements, jour: string, partants: ReadonlySet<string> = new Set()): LigneEcheance[] {
  return liste.map((e) => {
    const part = partants.has(e.id);
    const r = renouvellements.get(e.id) ?? null;
    const remise = r?.remise ?? null;
    return {
      entreprise: { id: e.id, nom: e.raisonSociale }, organisation: e.organisation, tenuePar: e.tenuePar,
      etat: e.etat, faits: e.faits, date: dateDe(e.etat), creeLe: e.creeLe, pieces: e.pieces, derniereActivite: e.derniereActivite,
      montantHt: r ? versTexte(r.periodeHt, 3) : null, remise: remise ? { nature: remise.nature, taux: remise.taux } : null, part,
      relances: relancesDuClient(e, extras, jour, part),
      facture: r ? { offre: r.offre, periodicite: r.periodicite } : null, choisie: extras.choisies.get(e.id) ?? null,
      // Une prolongation ne se raconte que pendant l'essai qu'elle prolonge ; un « offert », tant qu'il l'est ; une
      // suspension, tant qu'elle dure.
      prolongation: e.etat.etat === 'essai' ? extras.prolongation.get(e.id) ?? null : null,
      offert: e.faits.offert ? extras.offert.get(e.id) ?? null : null,
      suspension: e.etat.etat === 'lecture_seule' && e.etat.raison === 'suspendu' ? extras.suspension.get(e.id) ?? null : null,
    };
  });
}

// ── Les vues : ce qui vient, puis une par état ───────────────────────────────────────────────────────────────────────
export type Vue = 'avenir' | Categorie;
export const VUES: readonly Vue[] = ['avenir', ...CATEGORIES];

// Ce qui vient dans les trente prochains jours, aujourd'hui compris : la fin d'un essai, la fin d'une période payée.
export const dansLesTrenteJours = (l: LigneEcheance, jour: string) =>
  (l.etat.etat === 'essai' || l.etat.etat === 'actif') && joursEntre(jour, l.etat.jusquAu) <= AVENIR_JOURS;

// Une grâce dont la facture n'est pas encore partie recule chaque matin : son jour ne se promet pas, elle se lit après les autres.
const attendSaFacture = (l: LigneEcheance) => l.etat.etat === 'en_retard' && l.etat.attend === true;
const ORDRE_HORS = ['offert', 'tenu_par_cabinet', 'inconnu', 'bac_a_sable'];
const comparerNoms = (a: LigneEcheance, b: LigneEcheance) => a.entreprise.nom.localeCompare(b.entreprise.nom, 'fr', { sensitivity: 'base' }) || a.entreprise.id.localeCompare(b.entreprise.id);
export function vue<L extends LigneEcheance>(lignes: readonly L[], v: Vue, jour: string): L[] {
  const gardees = v === 'avenir' ? lignes.filter((l) => dansLesTrenteJours(l, jour)) : lignes.filter((l) => categorie(l) === v);
  return gardees.sort((a, b) => {
    if (v === 'hors') {
      const ra = ORDRE_HORS.indexOf(a.etat.etat === 'hors' ? a.etat.raison : ''), rb = ORDRE_HORS.indexOf(b.etat.etat === 'hors' ? b.etat.raison : '');
      return ra - rb || comparerNoms(a, b);
    }
    const promis = Number(attendSaFacture(a)) - Number(attendSaFacture(b));
    if (promis) return promis;
    // La lecture seule la plus récente d'abord : c'est elle qui demande encore un appel. Partout ailleurs, la plus proche.
    const da = a.date ?? '', db = b.date ?? '';
    return (v === 'lecture_seule' ? db.localeCompare(da) : da.localeCompare(db)) || comparerNoms(a, b);
  });
}

// ── La liste rangée par semaine (1.390.519) ──────────────────────────────────────────────────────────────────────────────
// Un calendrier se lit par « cette semaine », « la semaine prochaine », puis les mois. La semaine finit le dimanche. La lecture seule se partage en deux (elle
// demande un appel la première semaine), ce qui n'a pas d'échéance, par sa raison. Les titres se comptent sur la liste entière, pas sur la page.
export type Groupe = { cle: string; n: number; essais: number; renouveler: { n: number; montantHt: string } };
const dimancheDe = (jour: string) => plusJours(jour, (7 - new Date(`${jour}T00:00:00Z`).getUTCDay()) % 7);
export function groupeDe(l: LigneEcheance, v: Vue, jour: string): string {
  if (v === 'hors') return l.etat.etat === 'hors' ? l.etat.raison : 'inconnu';
  if (l.date === null || attendSaFacture(l)) return 'attend';
  if (v === 'lecture_seule') return joursEntre(l.date, jour) < LECTURE_SEULE_DE_LA_SEMAINE ? 'recente' : 'ancienne';
  const dimanche = dimancheDe(jour);
  return l.date <= dimanche ? 'semaine' : l.date <= plusJours(dimanche, 7) ? 'suivante' : l.date.slice(0, 7);
}
// Ce qui se renouvelle, hors taxes : un essai, une résiliation, un client qui part n'en sont pas. « À encaisser » le compte par ici aussi.
export function aRenouveler(lignes: readonly Pick<LigneEcheance, 'etat' | 'part' | 'montantHt'>[]) {
  const gardees = lignes.filter((l) => l.etat.etat === 'actif' && !l.etat.resilie && !l.part && l.montantHt !== null);
  return { n: gardees.length, montantHt: versTexte(gardees.reduce((s, l) => s + depuisTexte(l.montantHt ?? '0', 3), 0n), 3) };
}
export function groupes(rangees: readonly LigneEcheance[], v: Vue, jour: string): Groupe[] {
  const de = new Map<string, LigneEcheance[]>();
  for (const l of rangees) { const cle = groupeDe(l, v, jour); de.set(cle, [...de.get(cle) ?? [], l]); }
  return [...de].map(([cle, l]) => ({ cle, n: l.length, essais: l.filter((x) => x.etat.etat === 'essai').length, renouveler: aRenouveler(l) }));
}

// ── Le message d'une relance, tel qu'un client le reçoit ──────────────────────────────────────────────────────────────
// Celui d'un client : ce qui est parti (ou partira) pour SON échéance, compté depuis le jour de l'envoi. Rien pour un rang qui ne le concerne pas.
export function duMessage(l: LigneEcheance, rang: Rang, jourDe: (instant: string) => string): DuMessage | null {
  const r = l.relances.find((x) => x.rang === rang), echeance = echeanceDe(l.faits);
  if (!r || echeance === null) return null;
  const le = r.partieLe ? jourDe(r.partieLe) : r.prevueLe, grace = graceDe(l.faits, echeance) ?? 0;
  return rang === 'lecture_seule' ? { nature: 'lecture_seule', date: l.date ?? r.prevueLe, jours: 0, grace }
    : { nature: l.faits.payeJusquAu !== null && l.faits.payeJusquAu >= echeance ? 'abonnement' : 'essai', date: echeance, jours: joursEntre(le, echeance), grace };
}
// Celui d'une règle, sans client : l'échéance qu'il faudrait pour qu'il parte aujourd'hui.
export const duMessageType = (rang: Rang, nature: 'essai' | 'abonnement', grace: number, jour: string): DuMessage => {
  const jours = joursDuRang(rang) ?? 0;
  return rang === 'lecture_seule' ? { nature: 'lecture_seule', date: jour, jours: 0, grace } : { nature, date: plusJours(jour, jours), jours, grace };
};

// ── Les cartes : chacune compte la liste qu'elle ouvre (C3), par `vue` elle-même ───────────────────────────────────────
export type Cartes = {
  avenir: { n: number; essais: number };
  essai: { n: number; semaine: number };
  actif: { n: number; essentiel: number; complet: number; resilies: number };
  en_retard: { n: number; du: string | null; au: string | null; attend: number };
  lecture_seule: { n: number; semaine: number };
  hors: { n: number; offert: number; tenu_par_cabinet: number; inconnu: number };
};
export function cartes(lignes: LigneEcheance[], jour: string): Cartes {
  const de = (v: Vue) => vue(lignes, v, jour);
  const avenir = de('avenir'), essai = de('essai'), actif = de('actif'), retard = de('en_retard'), lecture = de('lecture_seule'), hors = de('hors');
  const promises = retard.filter((l) => !attendSaFacture(l));
  const raisons = (r: string) => hors.filter((l) => l.etat.etat === 'hors' && l.etat.raison === r).length;
  return {
    avenir: { n: avenir.length, essais: avenir.filter((l) => l.etat.etat === 'essai').length },
    essai: { n: essai.length, semaine: essai.filter((l) => l.etat.etat === 'essai' && l.etat.jours < SEMAINE).length },
    actif: {
      n: actif.length, essentiel: actif.filter((l) => l.etat.etat === 'actif' && l.etat.offre === 'essentiel').length,
      complet: actif.filter((l) => l.etat.etat === 'actif' && l.etat.offre === 'complet').length,
      resilies: actif.filter((l) => l.etat.etat === 'actif' && l.etat.resilie).length,
    },
    // La grâce de chacune finit à un jour différent : du plus proche au plus lointain. Une facture pas encore partie n'en promet aucun : elle se compte à part.
    en_retard: { n: retard.length, du: promises[0]?.date ?? null, au: promises.at(-1)?.date ?? null, attend: retard.length - promises.length },
    lecture_seule: { n: lecture.length, semaine: lecture.filter((l) => l.date !== null && joursEntre(l.date, jour) < LECTURE_SEULE_DE_LA_SEMAINE).length },
    hors: { n: hors.length, offert: raisons('offert'), tenu_par_cabinet: raisons('tenu_par_cabinet'), inconnu: raisons('inconnu') },
  };
}

// ── Ce qui revient chaque année ──────────────────────────────────────────────────────────────────────────────────────
// Les abonnements actifs qui se renouvellent (une résiliation n'y est pas), hors taxes, par leur renouvellement (la règle
// de la facture, sans le rattrapage qui ne se paie qu'une fois) : un mensuel compte douze mois. Une offre sans prix ne
// s'invente pas : elle se compte à part.
// (1.390.471) Les cabinets qui paient leurs dossiers en sont aussi, par le même montant que leur ligne de la liste des clients.
export type Annuel = { montantHt: string; abonnements: number; mensuels: number; resilies: number; sansPrix: number; cabinets: number };
export function annuel(lignes: LigneEcheance[], renouvellements: Renouvellements, desCabinets: ReadonlyMap<string, AbonnementDuCabinet> = new Map()): Annuel {
  let total = 0n, abonnements = 0, mensuels = 0, resilies = 0, sansPrix = 0, cabinets = 0;
  for (const l of lignes) {
    if (l.etat.etat !== 'actif') continue;
    if (l.etat.resilie) { resilies++; continue; }
    const r = renouvellements.get(l.entreprise.id);
    if (!r) { sansPrix++; continue; }
    total += r.parAnHt;
    abonnements++;
    if (r.periodicite === 'mensuel') mensuels++;
  }
  for (const c of desCabinets.values()) {
    if (c.attendu || !c.parAnHt) continue;
    total += BigInt(c.parAnHt.replace('.', ''));
    abonnements++;
    cabinets++;
  }
  return { montantHt: versTexte(total, 3), abonnements, mensuels, resilies, sansPrix, cabinets };
}

// ── Les relances parties ces dernières vingt-quatre heures (l'accueil) ─────────────────────────────────────────────────
// Celles que le serveur a envoyées tout seul (serveur/abonnement/relances.ts), lues dans la même table que l'écran
// Abonnements : l'entreprise (son nom pour la nommer), le rang, l'instant. La plus récente d'abord.
export type RelancePartie = { entreprise: { id: string; nom: string }; rang: Rang; partieLe: string };
export const RELANCES_RECENTES_HEURES = 24;
export function relancesRecentes(liste: Entreprise[], extras: Extras, maintenant: Date, heures = RELANCES_RECENTES_HEURES): RelancePartie[] {
  const fin = maintenant.getTime(), debut = fin - heures * 3_600_000;
  const noms = new Map(liste.map((e) => [e.id, e.raisonSociale]));
  const parties: RelancePartie[] = [];
  for (const [id, p] of extras.relances) {
    const nom = noms.get(id);
    if (!nom) continue;
    for (const [rang, le] of Object.entries(p.rangs) as [Rang, string | undefined][]) {
      const t = le ? Date.parse(le) : NaN;
      if (le && t >= debut && t <= fin) parties.push({ entreprise: { id, nom }, rang, partieLe: le });
    }
  }
  return parties.sort((a, b) => Date.parse(b.partieLe) - Date.parse(a.partieLe));
}
