// Les dates de la console. Un jour d'abonnement est un jour de CALENDRIER (« 2026-10-13 ») : il s'écrit tel quel, sans
// fuseau ni heure. Un instant (une connexion, un geste) se lit à l'heure de Tunis. Les écarts se comptent en jours de
// calendrier, en UTC pur : jamais une heure d'été ne décale un jour.
import { dire } from './langue.ts';

const FUSEAU = 'Africa/Tunis';
const JOUR = /^(\d{4})-(\d{2})-(\d{2})/, INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/;
// (1.390.526) Un instant donné là où l'on attend un jour se lit au jour de Tunis : coupé à ses dix premiers signes, il donnait la veille entre minuit et une heure.
const leJour = (iso: string | null | undefined) => JOUR.exec(iso && INSTANT.test(iso) ? jourDe(iso) : iso ?? '');

// « 13/10/2026 », depuis un jour de calendrier.
export function jourCourt(iso: string | null | undefined): string {
  const m = leJour(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}

// « 13/10 », pour une colonne de dates proches (le jour entier se lit au survol, et « dans 3 jours » le situe).
export function jourMois(iso: string | null | undefined): string {
  const m = leJour(iso);
  return m ? `${m[3]}/${m[2]}` : '—';
}

const utc = (iso: string) => { const m = leJour(iso); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : Number.NaN; };
export const joursEntre = (de: string, a: string) => Math.round((utc(a) - utc(de)) / 86_400_000);

// « mardi 13 octobre 2026 », depuis un jour de calendrier (une donnée : la langue du navigateur l'écrit).
export function jourLong(iso: string): string {
  const t = utc(iso);
  if (Number.isNaN(t)) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t));
}

// Le jour de Tunis d'un instant (« 2026-10-13 ») et son heure (« 08:12 »).
export const jourDe = (instant: string) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
export const heureDe = (instant: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' }).format(new Date(instant));

// Un jour par rapport à aujourd'hui : « aujourd'hui », « demain », « dans 3 jours », « hier », « il y a 4 jours ».
export function dans(jour: string, aujourdhui: string): string {
  const n = joursEntre(aujourdhui, jour);
  if (n === 0) return dire('console.ecran.temps.aujourdhui');
  if (n === 1) return dire('console.ecran.temps.demain');
  if (n === -1) return dire('console.ecran.temps.hier');
  return n > 0 ? dire('console.ecran.temps.dans', { n }) : dire('console.ecran.temps.il_y_a', { n: -n });
}

// Un jour proche, comme on le dit : « demain », « mardi », « le 4 janvier » ; passé, « hier », « le 22 décembre ». Au-delà de
// six mois, l'année aussi.
export function jourProche(jour: string, aujourdhui: string): string {
  const n = joursEntre(aujourdhui, jour);
  if (Number.isNaN(n)) return '—';
  if (n >= -1 && n <= 1) return dans(jour, aujourdhui);
  if (n > 1 && n < 7) return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long' }).format(new Date(utc(jour)));
  const mots = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(Math.abs(n) > 180 ? { year: 'numeric' as const } : {}) }).format(new Date(utc(jour)));
  return dire('console.ecran.temps.le', { jour: mots.replace(/^1 /, '1er ') });
}
// « lundi 28 décembre », sans l'année : la date du jour, en tête d'une page.
export const jourEtMois = (jour: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(utc(jour))).replace(/ 1 /, ' 1er ');

// « mar. 22 », devant une ligne du mois qu'on lit ; « 22 nov. », sous un mois d'avant.
export const jourDuMois = (jour: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric' }).format(new Date(utc(jour)));
// Un jour ou un mois affiché seul, hors d'une phrase.
export const seul = (quand: string) => dire('console.ecran.temps.seul', { quand });
// « 25 décembre » : un jour écrit à un client, qui ne le lira peut-être que demain.
export const jourEnLettres = (jour: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(utc(jour))).replace(/^1 /, '1er ');
export const jourEtMoisCourt = (jour: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(utc(jour))).replace(/^1 /, '1er ');
// Un jour de calendrier, `n` jours plus tard (ou plus tôt).
export const plusJours = (jour: string, n: number) => new Date(utc(jour) + n * 86_400_000).toISOString().slice(0, 10);

// (1.390.526) Le jour d'un instant, à côté de son heure, s'écrit d'une seule façon dans les quatre phrases qui suivent (quand, à quelle heure, depuis quand, jusqu'à
// quand) : « 29 déc. », et avec l'année au-delà de six mois (« 03/04/2026 »). Répétée à chaque ligne, elle se lisait avant le reste. Le journal garde la date entière.
export const jourEcrit = (jour: string, aujourdhui: string) => (Math.abs(joursEntre(jour, aujourdhui)) > 180 ? jourCourt(jour) : jourEtMoisCourt(jour));
// Un instant par rapport à aujourd'hui : « aujourd'hui, 08:12 », « hier, 19:40 », « le 3 oct., 14:02 ».
export function quand(instant: string | null | undefined, aujourdhui: string): string {
  if (!instant) return dire('console.ecran.temps.jamais');
  const j = jourDe(instant);
  const n = joursEntre(j, aujourdhui);
  const jour = n === 0 ? dire('console.ecran.temps.aujourdhui') : n === 1 ? dire('console.ecran.temps.hier') : dire('console.ecran.temps.le', { jour: jourEcrit(j, aujourdhui) });
  return `${jour}, ${heureDe(instant)}`;
}

// Un jour passé, après « depuis » ou seul : « aujourd'hui », « hier », « le 29 déc. ».
export function leJourDit(jour: string, aujourdhui: string): string {
  const n = joursEntre(jour, aujourdhui);
  return n === 0 || n === 1 ? jourProche(jour, aujourdhui) : dire('console.ecran.temps.le', { jour: jourEcrit(jour, aujourdhui) });
}

// Un instant en deux mots, dans une colonne étroite : « 07:04 » aujourd'hui, « hier », « 12/09 », et l'année au-delà de six mois (le reste au survol).
export function quandCourt(instant: string, aujourdhui: string): string {
  const j = jourDe(instant), n = joursEntre(j, aujourdhui);
  return n <= 0 ? heureDe(instant) : n === 1 ? dire('console.ecran.temps.hier') : n > 180 ? jourCourt(j) : jourMois(j);
}

// À quelle heure, et quel jour quand ce n'est pas aujourd'hui : « à 08:12 », « hier à 19:40 », « le 3 oct. à 14:02 »
// (recette du 22/10/2026 : « lues à 18:10 » se lisait aujourd'hui, pour un tour vieux de neuf jours).
export function aQuelleHeure(instant: string, aujourdhui: string): string {
  const j = jourDe(instant), heure = heureDe(instant);
  const n = joursEntre(j, aujourdhui);
  return n === 0 ? dire('console.ecran.temps.a_heure', { heure }) : n === 1 ? dire('console.ecran.temps.hier_a', { heure })
    : dire('console.ecran.temps.le_a', { jour: jourEcrit(j, aujourdhui), heure });
}

// Depuis quand, après « depuis » : « 10:05 » aujourd'hui, « hier à 19:18 », « le 3 oct. à 14:02 ».
export const depuisQuand = (instant: string, aujourdhui: string) => (jourDe(instant) === aujourdhui ? heureDe(instant) : aQuelleHeure(instant, aujourdhui));

// Jusqu'à quand : « jusqu'à 15:34 » aujourd'hui, « jusqu'au 20 oct. à 15:34 » un autre jour (une pause, une sourdine, une adresse bloquée, un gel).
export const jusqua = (instant: string, aujourdhui: string) => (jourDe(instant) === aujourdhui
  ? dire('console.ecran.temps.jusqua_heure', { heure: heureDe(instant) }) : dire('console.ecran.temps.jusqua_jour', { jour: jourEcrit(jourDe(instant), aujourdhui), heure: heureDe(instant) }));

// Il y a combien de temps, pour ce qui se compte en minutes (le dernier passage de la veille).
export function ilYA(instant: string, maintenant = Date.now()): string {
  const min = Math.floor((maintenant - new Date(instant).getTime()) / 60_000);
  if (min < 1) return dire('console.ecran.temps.a_l_instant');
  return dire('console.ecran.temps.minutes', { n: min });
}

// Un mois (« 2026-10 ») en mots : « octobre 2026 », ou « octobre » ; et précédé de « de », élidé devant une voyelle
// (« d’avril », « d’août », « d’octobre » ; « de septembre »).
export const moisEnMots = (m: string, annee = true) => new Intl.DateTimeFormat('fr-FR', { month: 'long', ...(annee ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  .format(new Date(`${m}-01T00:00:00Z`));
// « déc. », sous une barre ou dans une case étroite.
export const moisCourt = (m: string) => new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
export const deMois = (m: string, annee = true) => { const t = moisEnMots(m, annee); return /^[aeiouâéè]/i.test(t) ? `d\u2019${t}` : `de ${t}`; };
