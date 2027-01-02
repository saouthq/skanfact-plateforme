// Le service tel que la console le montre (Console 3 ; docs/console.md C12 ; skanfact docs/cadrage/10-console.md § 2.8,
// 06 § 7, VISION-ARCHITECTURE.md § 6). Ce que la base a reçu du serveur (ses requêtes, serveur/service/collecte.ts) et de
// la veille (ses relevés, ses alertes, ses nuits, exploitation/veiller.ts), lu en une fois et rangé ici, pur
// (tests/console/service.test.ts). Rien n'est vert sans mesure (C2) : une minute sans relevé n'est ni bonne ni mauvaise,
// elle est « non mesurée » ; une période sans requête n'a pas de temps de réponse, et le dit.

import { BRIQUES, briqueDe, CERTIFICAT_ALERTE_J, CERTIFICAT_GRAVE_J, DISQUE_ALERTE, DISQUE_GRAVE, REGLES, type Brique } from '../../exploitation/veille.ts';
import { BUDGETS, fusionner, histogrammeVide, LECTURES_POUR_UN_CENTILE, partSous, quantile, SEUIL_PANNES, type Histogramme } from '../service/mesures.ts';
import type { MaintenanceLue, Passe } from './incidents.ts';

export { LECTURES_POUR_UN_CENTILE };

// Les seuils que l'écran trace, tels qu'ils sont écrits une fois, là où la veille et le serveur les lisent (06 § 7) : la
// console ne les recopie pas, elle les reçoit.
export const SEUILS_DU_SERVICE = {
  pannes: SEUIL_PANNES,
  disque: { alerte: DISQUE_ALERTE, grave: DISQUE_GRAVE },
  certificat: { alerte: CERTIFICAT_ALERTE_J, grave: CERTIFICAT_GRAVE_J },
  lectures: LECTURES_POUR_UN_CENTILE,
} as const;

// ── Les périodes du grand graphique ──────────────────────────────────────────────────────────────────────────────────
// Chacune avec son pas (un point par pas) et la table où elle se lit (les minutes gardées trois jours, les heures 35).
export const PERIODES = {
  '1h': { duree: 3_600_000, pas: 60_000, grain: 'minute' },
  '24h': { duree: 86_400_000, pas: 600_000, grain: 'minute' },
  '7j': { duree: 7 * 86_400_000, pas: 3_600_000, grain: 'heure' },
  '30j': { duree: 30 * 86_400_000, pas: 6 * 3_600_000, grain: 'heure' },
} as const;
export type Periode = keyof typeof PERIODES;
export const estPeriode = (x: unknown): x is Periode => typeof x === 'string' && Object.hasOwn(PERIODES, x);
// (1.390.494) La part des pannes autour d'une mise en ligne : trois jours, un point toutes les trois heures (assez de requêtes pour qu'une part dise quelque chose).
export const TROIS_JOURS = { duree: 3 * 86_400_000, pas: 3 * 3_600_000, grain: 'heure' } as const;
type Pas = { duree: number; pas: number; grain: 'minute' | 'heure' };

// Les bornes d'une période : son dernier point est le pas en cours (commencé, pas fini), et elle remonte de sa durée.
export function bornes(p: Pas, maintenant: Date): { depuis: Date; pas: number; points: number; grain: 'minute' | 'heure' } {
  const fin = Math.floor(maintenant.getTime() / p.pas) * p.pas + p.pas;
  return { depuis: new Date(fin - p.duree), pas: p.pas, points: p.duree / p.pas, grain: p.grain };
}

// La sorte dont le temps de réponse se juge sur le grand graphique : les listes et les fiches (« < 300 ms, 95 % »).
export const SORTE_DU_GRAPHIQUE = 'lecture' as const;
export const BUDGET_DU_GRAPHIQUE = BUDGETS[SORTE_DU_GRAPHIQUE] ?? 300;

export type Point = {
  debut: string;
  // Toutes les requêtes du pas, et celles qui ont fini en panne ; par minute, sur ce que le pas a déjà duré.
  n: number; pannes: number; parMinute: number;
  // Le temps de réponse des listes et des fiches : la borne du seau de la médiane et du 95e centile (« moins de… »),
  // et la part sous le budget ; null quand il y en a eu moins de LECTURES_POUR_UN_CENTILE.
  p50: number | null; p95: number | null; sousBudget: number | null; lectures: number;
};

// Le temps de réponse d'un histogramme, s'il y a assez de lectures pour le dire.
function tempsDe(h: Histogramme) {
  const lectures = h.reduce((s, v) => s + v, 0);
  const assez = lectures >= LECTURES_POUR_UN_CENTILE;
  return {
    lectures, p50: assez ? quantile(h, 0.5) : null, p95: assez ? quantile(h, 0.95) : null,
    sousBudget: assez ? partSous(h, BUDGET_DU_GRAPHIQUE) : null,
  };
}

const nombre = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : Number(x) || 0);
const seaux = (x: unknown): Histogramme => fusionner(histogrammeVide(), Array.isArray(x) ? (x as number[]) : []);

// Une série telle que la base la rend (plateforme.console_service_serie : [instant, n, pannes, seaux]) posée sur tous les
// pas de la période, ceux où rien n'est arrivé compris.
export function serie(brut: unknown, p: Pas, maintenant: Date): Point[] {
  const b = bornes(p, maintenant);
  const parInstant = new Map<number, { n: number; pannes: number; h: Histogramme }>();
  for (const l of Array.isArray(brut) ? brut : []) {
    if (!Array.isArray(l)) continue;
    const t = Date.parse(String(l[0]));
    if (!Number.isFinite(t)) continue;
    const deja = parInstant.get(t);
    const h = seaux(l[3]);
    if (deja) { deja.n += nombre(l[1]); deja.pannes += nombre(l[2]); fusionner(deja.h, h); } else parInstant.set(t, { n: nombre(l[1]), pannes: nombre(l[2]), h });
  }
  const points: Point[] = [];
  for (let i = 0; i < b.points; i++) {
    const t = b.depuis.getTime() + i * b.pas;
    const x = parInstant.get(t) ?? { n: 0, pannes: 0, h: histogrammeVide() };
    const duree = Math.max(1, Math.min(b.pas, maintenant.getTime() - t) / 60_000);
    points.push({
      debut: new Date(t).toISOString(), n: x.n, pannes: x.pannes, parMinute: t > maintenant.getTime() ? 0 : Math.round((x.n / duree) * 10) / 10,
      ...tempsDe(x.h),
    });
  }
  return points;
}

// Le trafic d'en ce moment : les minutes FINIES de la dernière heure (la minute en cours n'est pas encore dans la base), en
// moyenne par minute. Un chiffre glissant, jamais celui de l'heure de l'horloge : à 7 h 01, cette heure-là n'a qu'une
// minute, et son chiffre dirait que le service s'est arrêté.
export function traficRecent(points: readonly Point[], maintenant: Date): { parMinute: number; minutes: number } {
  const enCours = Math.floor(maintenant.getTime() / 60_000) * 60_000;
  const finies = points.filter((p) => Date.parse(p.debut) < enCours);
  const n = finies.reduce((s, p) => s + p.n, 0);
  return { parMinute: finies.length ? Math.round((n / finies.length) * 10) / 10 : 0, minutes: finies.length };
}

// Une série entière en un seul chiffre (les tuiles des dernières 24 heures, le pied du grand graphique) : ses seaux
// fusionnés, jamais la moyenne des centiles de chaque pas — un centile ne se moyenne pas.
export function ensemble(brut: unknown) {
  let n = 0, pannes = 0;
  const h = histogrammeVide();
  for (const l of Array.isArray(brut) ? brut : []) {
    if (!Array.isArray(l) || !Number.isFinite(Date.parse(String(l[0])))) continue;
    n += nombre(l[1]); pannes += nombre(l[2]); fusionner(h, seaux(l[3]));
  }
  return { n, pannes, partPannes: n ? pannes / n : null, ...tempsDe(h) };
}

// Ce qu'une série dit en une ligne : combien, combien en panne, le plus lent, combien de pas au-dessus du budget.
export function resume(points: Point[]) {
  const n = points.reduce((s, p) => s + p.n, 0);
  const pannes = points.reduce((s, p) => s + p.pannes, 0);
  const lents = points.filter((p) => p.p95 !== null && p.p95 > BUDGET_DU_GRAPHIQUE).length;
  const p95s = points.map((p) => p.p95).filter((v): v is number => v !== null);
  return { n, pannes, partPannes: n ? pannes / n : null, lePlusLent: p95s.length ? Math.max(...p95s) : null, auDessusDuBudget: lents };
}

// ── Ce que la veille a vu ────────────────────────────────────────────────────────────────────────────────────────────
export type Alerte = { id: string; cle: string; titre: string; grave: boolean; aEteGrave: boolean; faire: string; debut: string; fin: string | null; brique: Brique | null };
export type Nuit = { jour: string; sauvegarde: Resultat | null; horsMachine: Resultat | null; copieDeBase: Resultat | null; restauration: Resultat | null };
type Resultat = { le: string; ok: boolean };
export type Machine = { minute: string; repond: boolean; charge: number | null; memoire: number | null; processeurs: number | null; disques: { point: string; pourcent: number }[] };
export type VeilleLue = {
  // `requetes` : les minutes de ce jour où la veille a pu juger les requêtes (Console 3c).
  jours: { jour: string; mesurees: number; bas: number; requetes: number }[];
  coupures: { debut: string; fin: string; minutes: number }[];
  machine: Machine[];
  dernier: { minute: string; version: string | null; certificat: string | null; archiveLe: string | null; regles: Record<string, unknown> | null } | null;
  versions: { version: string; debut: string; fin: string }[];
  alertes: Alerte[];
  nuits: Nuit[];
  exercice: { jour: string; restauration: Resultat } | null;
};

const texte = (x: unknown) => (typeof x === 'string' ? x : null);
const resultatLu = (x: unknown): Resultat | null => {
  const r = x as { le?: unknown; ok?: unknown } | null;
  return r && typeof r.le === 'string' && Number.isFinite(Date.parse(r.le)) ? { le: r.le, ok: r.ok === true } : null;
};

// Ce que la base rend (plateforme.console_service_veille), relu prudemment : une ligne illisible ne compte pas.
export function lireVeilleDeLaBase(brut: unknown): VeilleLue {
  const b = (brut ?? {}) as Record<string, unknown>;
  const tableau = (x: unknown) => (Array.isArray(x) ? x : []);
  const d = b.dernier as Record<string, unknown> | null;
  const e = b.exercice as Record<string, unknown> | null;
  return {
    jours: tableau(b.jours).filter(Array.isArray).map((l) => ({ jour: String(l[0]), mesurees: nombre(l[1]), bas: nombre(l[2]), requetes: nombre(l[3]) })),
    coupures: tableau(b.coupures).filter(Array.isArray).map((l) => ({ debut: String(l[0]), fin: String(l[1]), minutes: nombre(l[2]) })),
    machine: tableau(b.machine).filter(Array.isArray).map((l) => ({
      minute: String(l[0]), repond: l[1] === true, charge: l[2] === null ? null : nombre(l[2]), memoire: l[3] === null ? null : nombre(l[3]),
      processeurs: l[4] === null ? null : nombre(l[4]),
      disques: tableau(l[5]).map((x: { point?: unknown; pourcent?: unknown }) => ({ point: String(x?.point ?? ''), pourcent: nombre(x?.pourcent) })),
    })),
    dernier: d ? {
      minute: String(d.minute), version: texte(d.version), certificat: texte(d.certificat), archiveLe: texte(d.archiveLe),
      regles: d.regles && typeof d.regles === 'object' ? d.regles as Record<string, unknown> : null,
    } : null,
    versions: tableau(b.versions).filter(Array.isArray).map((l) => ({ version: String(l[0]), debut: String(l[1]), fin: String(l[2]) })),
    alertes: tableau(b.alertes).map((a: Record<string, unknown>) => ({
      id: String(a.id), cle: String(a.cle), titre: String(a.titre ?? ''), grave: a.grave === true, aEteGrave: a.aEteGrave === true,
      faire: String(a.faire ?? ''), debut: String(a.debut), fin: texte(a.fin), brique: briqueDe(String(a.cle)),
    })),
    nuits: tableau(b.nuits).map((n: Record<string, unknown>) => {
      const s = (n.sauvegarde ?? null) as Record<string, unknown> | null;
      return {
        jour: String(n.jour), sauvegarde: resultatLu(s), horsMachine: resultatLu(s?.horsMachine ?? null),
        copieDeBase: resultatLu(n.copieDeBase), restauration: resultatLu(n.restauration),
      };
    }),
    exercice: e && resultatLu(e.restauration) ? { jour: String(e.jour), restauration: resultatLu(e.restauration) as Resultat } : null,
  };
}

// ── Le pouls (1.390.473) ─────────────────────────────────────────────────────────────────────────────────────────────
// Les vingt-quatre dernières heures, demi-heure par demi-heure, la dernière en cours : la même règle que les jours de la
// page Service (une coupure, sinon une alerte grave, sinon un relevé ; sans relevé, « non mesuré », jamais « bon »).
export const POULS = { duree: 86_400_000, pas: 1_800_000 } as const;
export type DemiHeure = { debut: string; etat: EtatJour };
export function pouls(brut: unknown, maintenant: Date): { demi: DemiHeure[]; version: string | null } {
  const b = (brut ?? {}) as { demi?: unknown; graves?: unknown; version?: unknown };
  const lus = new Map<number, { relevees: number; sansReponse: number }>();
  for (const l of Array.isArray(b.demi) ? b.demi : []) {
    if (Array.isArray(l) && Number.isFinite(Date.parse(String(l[0])))) lus.set(Date.parse(String(l[0])), { relevees: nombre(l[1]), sansReponse: nombre(l[2]) });
  }
  const graves = (Array.isArray(b.graves) ? b.graves : []).filter(Array.isArray)
    .map((l) => ({ debut: Date.parse(String(l[0])), fin: l[1] === null ? maintenant.getTime() : Date.parse(String(l[1])) })).filter((a) => Number.isFinite(a.debut) && Number.isFinite(a.fin));
  const fin = Math.floor(maintenant.getTime() / POULS.pas) * POULS.pas + POULS.pas;
  const demi = Array.from({ length: POULS.duree / POULS.pas }, (_, i): DemiHeure => {
    const debut = fin - POULS.duree + i * POULS.pas, r = lus.get(debut);
    const grave = graves.some((a) => a.debut < debut + POULS.pas && a.fin >= debut);
    return { debut: new Date(debut).toISOString(), etat: r?.sansReponse ? 'coupure' : grave ? 'perturbe' : r?.relevees ? 'bon' : 'nonmesure' };
  });
  return { demi, version: texte(b.version) };
}

// ── Les jours ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Le jour de Tunis d'un instant, et les trente jours qui finissent aujourd'hui.
const jourDeTunis = (t: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
export function trenteJours(aujourdhui: string): string[] {
  const t = Date.parse(`${aujourdhui}T12:00:00Z`);
  return Array.from({ length: 30 }, (_, i) => new Date(t - (29 - i) * 86_400_000).toISOString().slice(0, 10));
}

// Une alerte touche un jour de Tunis si elle était ouverte à un moment de ce jour (une alerte encore ouverte, jusqu'à
// maintenant).
function alertesDuJour(alertes: Alerte[], jour: string, maintenant: Date) {
  return alertes.filter((a) => jourDeTunis(new Date(a.debut)) <= jour && jourDeTunis(a.fin ? new Date(a.fin) : maintenant) >= jour);
}

export type EtatJour = 'bon' | 'perturbe' | 'coupure' | 'nonmesure';
// Le jour du service : une coupure (au moins une minute relevée sans réponse), perturbé (une alerte grave, le service
// répondant), bon (relevé, rien de grave), non mesuré (aucun relevé ce jour-là : la veille n'existait pas, ou se taisait).
// L'alerte « le service ne répond plus » se compte déjà en coupure ; une base qui ne répond plus, elle, perturbe le jour
// (le programme répond, mais toute demande échoue).
export function joursDuService(v: VeilleLue, aujourdhui: string, maintenant: Date) {
  const parJour = new Map(v.jours.map((j) => [j.jour, j]));
  return trenteJours(aujourdhui).map((jour) => {
    const j = parJour.get(jour);
    const graves = alertesDuJour(v.alertes, jour, maintenant).filter((a) => a.aEteGrave && a.cle !== 'service');
    const etat: EtatJour = !j || j.mesurees === 0 ? 'nonmesure' : j.bas > 0 ? 'coupure' : graves.length ? 'perturbe' : 'bon';
    return { jour, etat, mesurees: j?.mesurees ?? 0, bas: j?.bas ?? 0, graves: graves.map((a) => a.titre) };
  });
}

// La disponibilité vue du serveur : les minutes où il répondait, sur celles qui ont été relevées (une minute sans relevé
// ne compte ni pour ni contre) ; null sans aucun relevé.
export function disponibilite(v: VeilleLue) {
  const mesurees = v.jours.reduce((s, j) => s + j.mesurees, 0);
  const bas = v.jours.reduce((s, j) => s + j.bas, 0);
  return { mesurees, bas, taux: mesurees ? (mesurees - bas) / mesurees : null, coupures: v.coupures.length };
}

// ── Les versions ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Chaque version a tourné d'une minute à une autre : une version qui revient après une autre est une seconde mise en
// ligne. La plus ancienne des trente jours tournait déjà au premier relevé : on ne sait pas quand elle est arrivée, ce
// n'est pas une mise en ligne.
const parDebut = (v: VeilleLue) => [...v.versions].sort((a, b) => Date.parse(a.debut) - Date.parse(b.debut));
// Chaque mise en ligne vue arriver, dans l'ordre du temps ; un RETOUR est une version qui avait déjà tourné (on revient
// à la précédente après une mise en ligne qui casse) : il compte comme une mise en ligne, et se dit comme un retour.
export function misesEnLigne(v: VeilleLue) {
  const triees = parDebut(v);
  return triees.slice(1).map((x, k) => ({ version: x.version, le: x.debut, retour: triees.slice(0, k + 1).some((y) => y.version === x.version) }));
}
// La version en ligne au dernier relevé, et depuis quand : la minute où on l'a vue arriver ; sinon la plus ancienne
// minute où on l'a vue tourner (`vueArriver` faux : « au moins depuis »). null : la veille ne l'a jamais lue.
export function enLigne(v: VeilleLue) {
  if (!v.dernier?.version) return null;
  const triees = parDebut(v);
  const derniere = triees.at(-1);
  if (!derniere || derniere.version !== v.dernier.version) return { version: v.dernier.version, depuis: null, vueArriver: false };
  return { version: derniere.version, depuis: derniere.debut, vueArriver: triees.length > 1 };
}

// Les alertes ouvertes, et combien sont graves : le compte de l'onglet « Alertes », sur chaque vue du service, par cette
// fonction seule (C3). Avec elles, la plus urgente — une grave avant une autre, puis la plus ancienne : le bandeau d'une
// ligne que chaque vue pose sous ses onglets (son titre, depuis quand), qui mène à la page des alertes. Et leurs clés :
// la vue d'ensemble ne redit pas une alerte, elle ne montre que ce que la veille voit sans l'avoir encore confirmé.
export function alertesOuvertes(alertes: readonly { cle: string; titre: string; fin: string | null; grave: boolean; debut: string }[]) {
  const o = alertes.filter((a) => a.fin === null);
  const p = [...o].sort((a, b) => Number(b.grave) - Number(a.grave) || Date.parse(a.debut) - Date.parse(b.debut))[0];
  return {
    n: o.length, graves: o.filter((a) => a.grave).length, cles: o.map((a) => a.cle),
    premiere: p ? { titre: p.titre, grave: p.grave, debut: new Date(p.debut).toISOString() } : null,
  };
}

export type EtatBrique = 'bon' | 'attention' | 'grave' | 'nonmesure';
// Au dernier relevé, la veille a-t-elle pu juger les requêtes (une des deux règles calme ou en alerte) ? La nuit, trop
// peu de requêtes : la brique ne se dit pas bonne, elle se dit non mesurée.
export function requetesJugees(v: VeilleLue): boolean {
  const r = v.dernier?.regles as Record<string, { etat?: unknown } | undefined> | null | undefined;
  return ['pannes', 'temps'].some((k) => r?.[k]?.etat === 'calme' || r?.[k]?.etat === 'alerte');
}
// La copie hors de la machine est-elle réglée ? La dernière sauvegarde (d'un jour donné, ou de toutes) dit si la sienne est partie ; rien n'en est écrit tant
// qu'elle ne l'est pas (exploitation/veille.ts, `poser`). null : aucune sauvegarde relevée, on ne sait pas.
export function horsMachineReglee(v: Pick<VeilleLue, 'nuits'>, jour?: string): boolean | null {
  const n = v.nuits.filter((x) => x.sauvegarde && (!jour || x.jour <= jour)).sort((x, y) => y.jour.localeCompare(x.jour))[0];
  return n ? n.horsMachine !== null : null;
}
// Chaque brique, jour par jour : grave ou à regarder si une de ses alertes était ouverte ce jour-là, bonne si la veille a
// relevé ce jour-là sans rien lui reprocher, non mesurée sinon. Son état d'aujourd'hui suit les alertes ouvertes. Les
// requêtes ne sont bonnes que les jours où la veille a pu les juger (avant la Console 3c, jamais : non mesurées).
// (1.390.521) Avec elle, les règles qui la gardent : la page dit ce qui se passerait si chacune parlait.
// (02/01/2027) Une brique que rien n'alimente n'est pas bonne : tant que la copie hors de la machine n'est pas réglée, la veille n'a rien à lui reprocher, et la
// page la disait bonne trente jours de suite, sur un serveur d'où rien n'était jamais parti (« Sauvegardes » disait le contraire). Elle est « à regarder », et
// ses jours sans copie partie, non mesurés.
export function briques(v: VeilleLue, aujourdhui: string, maintenant: Date, veilleEnMarche: boolean) {
  const releves = new Set(v.jours.filter((j) => j.mesurees > 0).map((j) => j.jour));
  const jugees = new Set(v.jours.filter((j) => j.requetes > 0).map((j) => j.jour));
  const reglee = horsMachineReglee(v);
  return BRIQUES.map((b) => {
    const mesure = b.id === 'requetes' ? jugees : b.id === 'hors-machine' ? new Set([...releves].filter((j) => horsMachineReglee(v, j))) : releves;
    const siennes = v.alertes.filter((a) => a.brique === b.id);
    const ouvertes = siennes.filter((a) => a.fin === null);
    const jours = trenteJours(aujourdhui).map((jour) => {
      const ce = alertesDuJour(siennes, jour, maintenant);
      const etat: EtatBrique = ce.some((a) => a.aEteGrave) ? 'grave' : ce.length ? 'attention' : mesure.has(jour) ? 'bon' : 'nonmesure';
      return { jour, etat, alertes: ce.map((a) => a.titre) };
    });
    const etat: EtatBrique = !veilleEnMarche ? 'nonmesure' : ouvertes.some((a) => a.grave) ? 'grave' : ouvertes.length ? 'attention'
      : b.id === 'requetes' && !requetesJugees(v) ? 'nonmesure'
        : b.id === 'hors-machine' && !reglee ? (reglee === null ? 'nonmesure' : 'attention') : 'bon';
    return { id: b.id, etat, jours, ouvertes: ouvertes.map((a) => ({ titre: a.titre, grave: a.grave, faire: a.faire, debut: a.debut })),
      regles: REGLES.filter((r) => r.branchee && r.brique === b.id).map((r) => r.id) };
  });
}

// ── Ce qui s'est passé ──────────────────────────────────────────────────────────────────────────────────────────────
// (1.390.521) Une ligne par FAIT, sur les trente jours, le plus récent d'abord. Un incident clos et une alerte finie se disent une fois, à leur
// début, avec leur durée : ce qui dure encore se lit dans « En ce moment ». Les mises en ligne d'un même jour tiennent en une ligne (la dernière
// version, et combien) ; un retour garde la sienne : quelque chose n'allait pas. Une maintenance faite, l'exercice de restauration du mois ; et une
// nuit seulement si quelque chose y a manqué. Les nuits sans histoire se comptent : vingt-huit lignes pareilles cachaient la seule qui disait quelque chose.
export type Etape = 'copieDeBase' | 'sauvegarde' | 'horsMachine';
export type Evenement =
  | { le: string; type: 'incident'; id: string; ref: string; titre: string; gravite: Passe['gravite']; minutes: number }
  | { le: string; type: 'alerte'; id: string; titre: string; grave: boolean; brique: Brique | null; minutes: number }
  | { le: string; type: 'maintenance'; id: string; titre: string; minutes: number }
  | { le: string; type: 'versions'; version: string; n: number }
  | { le: string; type: 'retour'; version: string }
  | { le: string; type: 'exercice'; ok: boolean }
  | { le: string; type: 'nuit'; jour: string; manque: Etape[] };
// Dans l'ordre où la nuit les fait, et où la page les range.
const ETAPES: readonly Etape[] = ['sauvegarde', 'copieDeBase', 'horsMachine'];
// Ce qui a manqué à une nuit, et combien se sont faites sans rien manquer : une seule règle pour la vue d'ensemble et la page des sauvegardes (C3).
// Une sauvegarde en échec n'a rien envoyé : sa copie hors de la machine est sans objet, et la veille, qui n'y voit rien en attente, la dirait « arrivée ».
// Elle ne manque pas non plus : c'est la sauvegarde qui a manqué.
type NuitAJuger = { [E in Etape]: { ok: boolean } | null };
export function manqueDeLaNuit(n: NuitAJuger): Etape[] {
  const sansObjet = n.sauvegarde?.ok === false;
  return ETAPES.filter((quoi) => n[quoi]?.ok === false && !(quoi === 'horsMachine' && sansObjet));
}
export function compterLesNuits(nuits: readonly NuitAJuger[]): { tenues: number; relevees: number } {
  const relevees = nuits.filter((n) => n.sauvegarde);
  return { tenues: relevees.filter((n) => !manqueDeLaNuit(n).length).length, relevees: relevees.length };
}
const minutesEntre = (de: string, a: string) => Math.max(0, Math.round((Date.parse(a) - Date.parse(de)) / 60_000));
export function journal(v: VeilleLue, incidents: readonly Passe[] = [], maintenances: readonly MaintenanceLue[] = []): { faits: Evenement[]; nuits: { tenues: number; relevees: number } } {
  const e: Evenement[] = incidents.map((i) => ({ le: i.ouvertLe, type: 'incident', id: i.id, ref: i.ref, titre: i.titre, gravite: i.gravite, minutes: i.minutes }));
  for (const a of v.alertes) if (a.fin) e.push({ le: a.debut, type: 'alerte', id: a.id, titre: a.titre, grave: a.aEteGrave, brique: a.brique, minutes: minutesEntre(a.debut, a.fin) });
  for (const m of maintenances) e.push({ le: m.debut, type: 'maintenance', id: m.id, titre: m.titre, minutes: minutesEntre(m.debut, m.fin) });
  // Dans l'ordre du temps : la dernière du jour donne sa version et son heure à la ligne.
  const parJour = new Map<string, Extract<Evenement, { type: 'versions' }>>();
  for (const m of misesEnLigne(v)) {
    if (m.retour) { e.push({ le: m.le, type: 'retour', version: m.version }); continue; }
    const jour = jourDeTunis(new Date(m.le)), deja = parJour.get(jour);
    if (deja) { deja.le = m.le; deja.version = m.version; deja.n++; continue; }
    const neuve: Extract<Evenement, { type: 'versions' }> = { le: m.le, type: 'versions', version: m.version, n: 1 };
    parJour.set(jour, neuve); e.push(neuve);
  }
  for (const n of v.nuits) {
    if (n.restauration) e.push({ le: n.restauration.le, type: 'exercice', ok: n.restauration.ok });
    const manque = manqueDeLaNuit(n);
    if (!manque.length) continue;
    // L'heure de la nuit est celle de sa dernière étape FAITE : la copie hors de la machine porte l'heure où la veille l'a vérifiée (chaque minute),
    // pas celle de son arrivée — elle ne compte que si rien d'autre n'a d'heure.
    const dates = [n.copieDeBase?.le, n.sauvegarde?.le].filter((x) => x !== undefined).sort((x, y) => Date.parse(x) - Date.parse(y));
    e.push({ le: dates.at(-1) ?? n.horsMachine?.le ?? `${n.jour}T00:00:00Z`, type: 'nuit', jour: n.jour, manque });
  }
  return { faits: e.sort((x, y) => Date.parse(y.le) - Date.parse(x.le)), nuits: compterLesNuits(v.nuits) };
}
