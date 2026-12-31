// « Sauvegardes » en mots (docs/console.md C14 et § 1.390.522 ; ecrans/Sauvegardes.tsx) : l'état en une phrase, ce que chaque copie dit d'elle-même, ce qui tient
// et ce qui ne tient pas si un malheur arrive, et les nuits. Pur : rien ne se dessine ici, et tests/console/sauvegardes-en-mots-1390-522.test.ts le relit.
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { entier, minutes as minutesEnMots } from './nombres.ts';
import type { IdBrique } from './panne.ts';
import { enUnePhrase, manqueEnMots, nuitDu, type Etape, type EtatBrique, type Resultat, type Veille } from './service.ts';
import { heureDe, jourCourt, jourDe, quand } from './temps.ts';

const K = 'console.ecran.service';
const G = `${K}.sg`;

// ── Ce que le serveur rend (serveur/console/sauvegardes.ts) ─────────────────────────────────────────────────────────────
export type EtatPromesse = 'tenue' | 'a_prouver' | 'pas_tenue' | 'pas_encore' | 'inverifiable';
type EtatCopie = 'en_place' | 'en_retard' | 'manque' | 'pas_encore' | 'inverifiable' | 'nonmesure';
export type Nuit = {
  jour: string; hors: 'arrivee' | 'en_attente' | 'sans_objet' | 'pas_reglee'; manque: Etape[];
  sauvegarde: (Resultat & { lignes: number | null; migrations: number | null }) | null; horsMachine: Resultat | null; copieDeBase: Resultat | null;
  restauration: (Resultat & { secondes: number | null; lignes: number | null; migrations: number | null }) | null;
};
export type Exercice = { jour: string; le: string; ok: boolean; secondes: number | null; lignes: number | null; migrations: number | null };
export type Promesse = {
  id: 'programme' | 'base' | 'site' | 'entreprise' | 'rancongiciel'; perte: number; retour: number; etat: EtatPromesse;
  mesure?: { exemplaires?: number; enMarche?: boolean | null; dernier?: string | null; releveLe?: string | null; regle?: boolean | null; retard?: number | null; plusLong24h?: number | null };
  preuve?: {
    le?: string; ok?: boolean; minutes?: number | null; vieux?: boolean;
    n?: number; derniere?: string | null; mesuree?: { le: string; secondes: number; minute: string | null } | null; vieille?: boolean;
  } | null;
};
export type Situation = {
  sauvegarde: { etat: EtatBrique; le?: string; ok?: boolean; vieille?: boolean; lignes?: number | null; migrations?: number | null };
  archivage: { etat: EtatBrique; enMarche: boolean | null; dernier: string | null; releveLe: string | null; perime: boolean };
  hors: { etat: EtatBrique; regle: boolean | null; retard: number | null; attenteDepuis: string | null; releveLe: string | null; perime: boolean };
  exercice: { etat: EtatBrique; exercice: Exercice | null; vieux?: boolean; prochain: string };
};
export type Seuils = { sauvegardeH: number; horsMachineMin: number; horsMachineGraveMin: number; exerciceJ: number; remiseJ: number };
export type PourLesCopies = { aujourdhui: string; situation: Situation; seuils: Seuils; copies: { liste: { id: 'serveur' | 'hors_machine' | 'secours' | 'intouchable'; etat: EtatCopie }[] } };

// Une durée ne se coupe pas en fin de ligne (« 1 h » d'un côté, « 43 » de l'autre).
export const minutes = (n: number) => minutesEnMots(n).replace(/ /g, '\u00a0');
export const enMinutes = (secondes: number) => minutes(Math.ceil(secondes / 60));
// L'heure d'un minuteur, écrite en UTC dans le serveur, se dit à l'heure de Tunis (UTC+1, sans heure d'été).
export const aTunis = (hhmm: string) => heureDe(`2026-01-01T${hhmm}:00Z`);
// Le jour d'un instant, à Tunis : une remise faite à minuit et demie est du jour qui commence, pas de la veille.
const leJour = (instant: string) => jourCourt(jourDe(instant));
// Une durée promise, en minutes : « rien », « 1 min », « 4 h ».
export const promise = (m: number) => (m === 0 ? dire(`${G}.p.rien`) : minutes(m));
// Une phrase entière : une majuscule, un point final (« 1 » et « n » d'un compte n'en prennent pas d'eux-mêmes).
const enPhrase = (x: string) => maj(/[.!?…]$/.test(x) ? x : `${x}.`);

// ── Les copies, une par ligne ─────────────────────────────────────────────────────────────────────────────────────────
// Les quatre que la veille surveille, puis les deux qu'elle ne voit pas : le verrou, réglé chez le fournisseur, et le site de secours, qui n'existe pas
// encore. Ces deux-là ne sont ni vertes ni rouges : elles disent où elles en sont (« ailleurs »).
export type IdCopie = Extract<IdBrique, 'sauvegarde' | 'a-la-minute' | 'hors-machine' | 'restauration'> | 'verrou' | 'secours';
export type LigneDeCopie = { id: IdCopie; etat: EtatBrique | 'ailleurs'; nom: string; dit: string };
export const NOM_DE = (id: IdCopie) => (id === 'verrou' || id === 'secours' ? `${G}.l.${id}.nom` : `${K}.brique.${id}.nom`);

function diteSauvegarde(s: Situation['sauvegarde'], d: PourLesCopies): string {
  if (!s.le) return dire(`${G}.l.sauvegarde.aucune`);
  const q = { quand: quand(s.le, d.aujourdhui) };
  if (!s.ok) return dire(`${G}.l.sauvegarde.ratee`, q);
  if (s.vieille) return dire(`${G}.l.sauvegarde.vieille`, { ...q, heures: d.seuils.sauvegardeH });
  return s.lignes == null ? dire(`${G}.l.sauvegarde.faite`, q) : selon(s.lignes, `${G}.l.sauvegarde.comptee`, { ...q, lignes: entier(s.lignes) });
}
// Un relevé périmé (l'audit C10) : l'heure où la veille a lu pour la dernière fois, jamais l'état d'alors comme celui d'aujourd'hui.
const pasLu = (x: { perime: boolean; releveLe: string | null }, aujourdhui: string) => (x.perime ? dire(`${G}.l.releve_perime`, { quand: quand(x.releveLe, aujourdhui) }) : dire(`${G}.l.non_lu`));
function diteContinue(a: Situation['archivage'], d: PourLesCopies): string {
  if (a.enMarche === null) return pasLu(a, d.aujourdhui);
  if (!a.enMarche) return dire(`${G}.l.continue.arretee`);
  return a.dernier ? dire(`${K}.fait.archive`, { quand: quand(a.dernier, d.aujourdhui) }) : dire(`${G}.l.continue.rien`);
}
function diteHors(h: Situation['hors'], d: PourLesCopies): string {
  if (h.regle === null) return pasLu(h, d.aujourdhui);
  if (!h.regle) return dire(`${G}.l.hors.pas_reglee`);
  return !h.retard ? dire(`${G}.l.hors.a_jour`) : dire(h.etat === 'bon' ? `${G}.l.hors.presque` : `${G}.l.hors.retard`, { minutes: minutes(h.retard) });
}
function ditExercice(e: Situation['exercice'], d: PourLesCopies): string {
  const x = e.exercice, prochain = leJour(e.prochain);
  if (!x) return dire(`${G}.l.exercice.aucun`, { prochain });
  const jour = jourCourt(x.jour);
  if (!x.ok) return dire(`${G}.l.exercice.rate`, { jour, prochain });
  if (e.vieux) return dire(`${G}.l.exercice.vieux`, { jour, j: d.seuils.exerciceJ, prochain });
  return x.secondes == null ? dire(`${G}.l.exercice.reussi`, { jour, prochain }) : dire(`${G}.l.exercice.reussi_en`, { jour, duree: enMinutes(x.secondes), prochain });
}
const RANG: Record<LigneDeCopie['etat'], number> = { grave: 0, attention: 1, nonmesure: 2, bon: 2, ailleurs: 3 };
export function lesCopies(d: PourLesCopies): LigneDeCopie[] {
  const { sauvegarde: s, archivage: a, hors: h, exercice: e } = d.situation;
  const verrou = d.copies.liste.find((c) => c.id === 'intouchable')?.etat === 'pas_encore' ? 'pas_encore' : 'ailleurs';
  const l: Omit<LigneDeCopie, 'nom'>[] = [
    { id: 'sauvegarde', etat: s.etat, dit: diteSauvegarde(s, d) }, { id: 'a-la-minute', etat: a.etat, dit: diteContinue(a, d) },
    { id: 'hors-machine', etat: h.etat, dit: diteHors(h, d) }, { id: 'restauration', etat: e.etat, dit: ditExercice(e, d) },
    { id: 'verrou', etat: 'ailleurs', dit: dire(`${G}.l.verrou.${verrou}`) }, { id: 'secours', etat: 'ailleurs', dit: dire(`${G}.l.secours.pas_encore`) },
  ];
  return l.map((x) => ({ ...x, nom: maj(dire(NOM_DE(x.id))) })).sort((x, y) => RANG[x.etat] - RANG[y.etat]);
}

// ── L'état en une phrase ──────────────────────────────────────────────────────────────────────────────────────────────
// Tout est copié, ou combien de choses à regarder et ce que la plus grave ferait perdre (le fait lui-même est sur sa ligne, juste dessous) ; sans la veille,
// la même phrase que la vue d'ensemble (C2, C3). Ce qui n'est pas mesuré se dit avant « tout est copié » : une copie qu'on n'a pas lue n'est pas une copie qu'on a.
function consequence(id: IdCopie, d: PourLesCopies): string {
  const { sauvegarde: s, hors: h, exercice: e } = d.situation;
  switch (id) {
    case 'hors-machine': return h.regle ? phrase(`${G}.et.c.hors`, { minutes: minutes(h.retard ?? 0) }) : phrase(`${G}.et.c.hors_pas_reglee`);
    case 'a-la-minute': return s.le ? phrase(`${G}.et.c.continue`, { quand: quand(s.le, d.aujourdhui) }) : phrase(`${G}.l.continue.arretee`);
    case 'restauration': return phrase(e.exercice?.ok ? `${G}.et.c.exercice_vieux` : `${G}.et.c.exercice_rate`, { j: d.seuils.exerciceJ });
    default: return phrase(d.situation.archivage.etat === 'bon' ? `${G}.et.c.sauvegarde_continue` : `${G}.et.c.sauvegarde`);
  }
}
export function etatDesCopies(d: PourLesCopies & { veille: Veille }, lignes: readonly LigneDeCopie[]): { ton: 'bon' | 'attend' | 'mal' | 'calme'; dit: string; suite: string } {
  const mal = lignes.filter((x) => x.etat === 'grave' || x.etat === 'attention'), non = lignes.filter((x) => x.etat === 'nonmesure');
  const tons = mal.map((x) => ({ ton: x.etat === 'grave' ? 'mal' as const : 'attend' as const }));
  if (d.veille.etat !== 'ok') return enUnePhrase(d.veille, tons, d.aujourdhui);
  if (mal[0]) return { ton: tons[0]?.ton ?? 'attend', dit: maj(selon(mal.length, `${K}.vs.choses`)), suite: consequence(mal[0].id, d) };
  if (non[0]) return { ton: 'calme', dit: maj(selon(non.length, `${G}.et.non_mesure`)), suite: phrase(`${G}.et.detail`, { nom: non[0].nom, dit: non[0].dit }) };
  return { ton: 'bon', dit: titre(`${G}.et.tout`), suite: phrase(`${G}.et.tout_sous`, { quand: quand(d.situation.sauvegarde.le ?? null, d.aujourdhui) }) };
}

// ── Si un malheur arrive (06 § 4.1) ───────────────────────────────────────────────────────────────────────────────────
// En face de chaque promesse écrite d'avance, une seule raison : ce qui la prouve quand elle est tenue, ce qui l'empêche de l'être sinon.
export function raisonDe(p: Promesse, d: { aujourdhui: string; seuils: Seuils }): string {
  const m = p.mesure ?? {}, x = p.preuve;
  switch (p.id) {
    case 'programme': return enPhrase(selon(m.exemplaires ?? 0, `${G}.p.programme.mesure`));
    case 'base':
      if (m.releveLe) return phrase(`${G}.l.releve_perime`, { quand: quand(m.releveLe, d.aujourdhui) });
      if (m.enMarche == null) return phrase(`${G}.l.non_lu`);
      if (!m.enMarche) return phrase(`${G}.p.base.arrete`);
      if (!x?.le) return phrase(`${G}.p.base.sans_exercice`);
      return phrase(`${G}.p.base.exercice_${!x.ok ? 'rate' : x.vieux ? 'vieux' : x.minutes == null ? 'sans_duree' : x.minutes > p.retour ? 'lent' : 'ok'}`,
        { quand: leJour(x.le), duree: minutes(x.minutes ?? 0), jours: d.seuils.exerciceJ });
    case 'site':
      if (m.regle === false) return phrase(`${G}.l.hors.pas_reglee`);
      if (m.plusLong24h == null) return phrase(`${G}.p.site.non_lu`);
      return p.etat === 'pas_tenue' ? phrase(`${G}.p.site.mesure`, { minutes: minutes(m.plusLong24h) }) : phrase(`${G}.p.site.preuve`);
    case 'entreprise': return raisonRemise(p, d);
    default: return phrase(m.regle === false ? `${G}.l.hors.pas_reglee` : `${G}.p.rancongiciel.preuve`);
  }
}
// Ce qui prouve qu'une entreprise revient en 4 h (l'audit C11) : la dernière remise qui a mesuré sa durée, et pourquoi elle ne suffit pas quand elle ne suffit
// pas (aucune durée, trop vieille, trop lente, sans minute nommée).
function raisonRemise(p: Promesse, d: { aujourdhui: string; seuils: Seuils }): string {
  const x = p.preuve;
  if (!x?.n) return phrase(`${G}.p.entreprise.jamais`);
  const m = x.mesuree;
  if (!m) return enPhrase(selon(x.n, `${G}.p.entreprise.sans_duree`, { quand: quand(x.derniere ?? null, d.aujourdhui) }));
  const v = { quand: leJour(m.le), duree: minutes(x.minutes ?? Math.ceil(m.secondes / 60)), retour: promise(p.retour), jours: d.seuils.remiseJ };
  if (x.vieille) return phrase(`${G}.p.entreprise.vieille`, v);
  if ((x.minutes ?? 0) > p.retour) return phrase(`${G}.p.entreprise.lente`, v);
  return phrase(m.minute ? `${G}.p.entreprise.mesuree` : `${G}.p.entreprise.sans_minute`, v);
}

// ── Nuit par nuit ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Celles où quelque chose a manqué, une ligne chacune (`manque`, compté par le serveur) ; les autres se comptent, avec les mots de la vue d'ensemble (C3).
export type NuitManquee = { jour: string; nom: string; dit: string };
export const nuitsManquees = (nuits: readonly Nuit[]): NuitManquee[] => nuits.filter((n) => n.manque.length)
  .map((n) => ({ jour: n.jour, nom: maj(dire(`${K}.vs.f.nuit`, nuitDu(n.jour))), dit: manqueEnMots(n.manque) }));
// Une remise en une phrase : à quelle minute l'entreprise est revenue, en combien de temps, ce qui a été retiré, et qui l'avait préparée.
export type Remise = { le: string; entreprise: string; nom: string; motif: string; minute: string | null; numerosRetires: number; secondes: number | null; preparee: { par: string; le: string } | null };
export const remiseEnMots = (x: Remise) => [
  x.minute ? dire(`${G}.r.a_la_minute`, { jour: jourCourt(x.minute.slice(0, 10)), heure: x.minute.slice(11) }) : null,
  x.secondes == null ? dire(`${G}.r.sans_duree`) : dire(`${G}.r.en`, { duree: enMinutes(x.secondes) }),
  x.numerosRetires ? selon(x.numerosRetires, `${G}.r.numeros`) : null, x.preparee ? dire(`${G}.r.preparee`, { nom: x.preparee.par }) : null,
].filter((s) => s !== null).map((s) => `${maj(s)}.`).join(' ');
// La base grandit : de combien, en combien de nuits ; et si une nuit en a compté moins que la veille, laquelle — une donnée perdue commence comme ça.
export function lignesEnMots(l: readonly { jour: string; lignes: number }[]): { total: string; dit: string; baisse: string | null } | null {
  const premiere = l[0], derniere = l.at(-1);
  if (!premiere || !derniere || l.length < 2) return null;
  const ecart = derniere.lignes - premiere.lignes;
  const creux = l.map((x, k) => ({ x, avant: l[k - 1] })).filter(({ x, avant }) => avant && x.lignes < avant.lignes).at(-1);
  return {
    total: selon(derniere.lignes, `${G}.b.total`, { lignes: entier(derniere.lignes) }),
    dit: phrase(ecart >= 0 ? `${G}.b.plus` : `${G}.b.moins`, { ecart: entier(Math.abs(ecart)), nuits: l.length }),
    baisse: creux?.avant ? phrase(`${G}.b.creux`, { ...nuitDu(creux.x.jour), n: entier(creux.avant.lignes - creux.x.lignes) }) : null,
  };
}
