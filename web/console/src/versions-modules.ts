// « Versions et modules », le calcul (docs/console.md § 1.390.494 ; le dessin du 25/12/2026), pur : comment va la version en ligne, ce qu'attend la
// prochaine, la courbe des pannes coupée à la mise en ligne, et à qui une part de plus ouvrirait un module. Testé :
// tests/console/versions-modules-1390-494.test.ts. Rien n'est inventé : trop peu de requêtes ne juge rien, et un module dont rien ne se mesure n'a pas de ligne.

// ── La version en ligne ─────────────────────────────────────────────────────────────────
export type Pire = 'pannes' | 'lenteur' | 'incidents' | 'demandes';
export type EffetLu = { version: string; requetes: number; part: number | null; pire: readonly Pire[] };
// Assez de requêtes pour dire que tout va bien : une version en ligne depuis deux minutes n'a encore rien montré.
export const REQUETES_POUR_JUGER = 100;
export type Sante = { etat: 'bien' | 'regarder' | 'tot'; pire: readonly Pire[]; pannes: 'aucune' | 'moins' | 'autant' | 'plus' | null };
// `effets` : la version en ligne d'abord, puis celle d'avant. « À regarder » est le jugement du serveur (serveur/console/impact.ts) : l'écran ne le refait pas.
export function sante(effets: readonly EffetLu[], enLigne: string | null): Sante {
  const e = effets[0], avant = effets[1];
  if (!e || e.version !== enLigne) return { etat: 'tot', pire: [], pannes: null };
  const assez = e.requetes >= REQUETES_POUR_JUGER && e.part !== null;
  const pannes = !assez || e.part === null ? null : e.part === 0 ? 'aucune' : !avant || avant.part === null ? null
    : e.part <= avant.part * 0.8 ? 'moins' : e.part >= avant.part * 1.25 ? 'plus' : 'autant';
  return { etat: e.pire.length ? 'regarder' : assez ? 'bien' : 'tot', pire: e.pire, pannes };
}

// ── La prochaine : les contrôles qu'elle attend avant de partir ─────────────────────────────────────────────────
export type Verdict = 'vert' | 'rouge' | 'en_cours';
export function controles(p: { verification: Verdict | null; preuves: Verdict | null }, exiges: 'aucune' | 'github' | 'toutes' | null): { passes: number; sur: number; rouge: boolean } {
  const v = exiges === 'aucune' ? [] : exiges === 'github' ? [p.verification] : [p.verification, p.preuves];
  return { passes: v.filter((x) => x === 'vert').length, sur: v.length, rouge: v.includes('rouge') };
}

// ── La courbe des pannes, avant et après la mise en ligne ────────────────────────────────────────────────────
export type PointDePannes = { debut: string; n: number; pannes: number };
// Sous vingt requêtes en trois heures (la nuit), une seule panne ferait une montagne : le point ne se trace pas, il se dit.
export const REQUETES_POUR_UN_POINT = 20;
export type Pannes = { avant: (number | null)[]; apres: (number | null)[]; peu: boolean[]; ligne: number | null; mesures: number };
export function pannesAutour(points: readonly PointDePannes[], pas: number, misEnLigneLe: string | null): Pannes {
  const t = misEnLigneLe ? Date.parse(misEnLigneLe) : NaN;
  // Le pas où elle est arrivée ; avant la fenêtre, tout est à elle ; elle n'a pas de date, rien ne se coupe.
  const i = Number.isFinite(t) ? points.findIndex((p) => t >= Date.parse(p.debut) && t < Date.parse(p.debut) + pas) : -1;
  const ligne = i >= 0 ? i : null;
  const parts = points.map((p) => (p.n >= REQUETES_POUR_UN_POINT ? (p.pannes / p.n) * 100 : null));
  const premier = Date.parse(points[0]?.debut ?? '');
  const tousAvant = Number.isFinite(t) && Number.isFinite(premier) && t > premier && ligne === null;
  return {
    // Le pas de la mise en ligne est aux deux : la courbe change de couleur sans se couper.
    avant: parts.map((v, k) => (ligne !== null ? (k <= ligne ? v : null) : tousAvant ? v : null)),
    apres: parts.map((v, k) => (ligne !== null ? (k >= ligne ? v : null) : tousAvant ? null : v)),
    peu: points.map((p) => p.n > 0 && p.n < REQUETES_POUR_UN_POINT), ligne, mesures: parts.filter((v) => v !== null).length,
  };
}

// ── À qui un module est ouvert ───────────────────────────────────────────────────────────────
export type EtatDeModule = 'ouvert' | 'beta' | 'volontaires' | 'progressif' | 'a_venir' | 'ferme';
// Les parts proposées (les mêmes que serveur/modules-pilotes.ts, PARTS_MODULE : un essai les confronte), entre personne et tous.
export const PARTS = [10, 25, 50, 75] as const;
export const CRANS: readonly number[] = [0, ...PARTS, 100];
// Le cran où il en est ; null : les volontaires seuls, ou une part qui n'est pas proposée.
export function cranDe(etat: EtatDeModule, part?: number | null): number | null {
  if (etat === 'ouvert' || etat === 'beta') return 100;
  if (etat === 'a_venir' || etat === 'ferme') return 0;
  return etat === 'progressif' && part && CRANS.includes(part) ? part : null;
}
// L'état qu'un cran pose. « Tous » garde la pastille « Bêta » d'un module qui l'a ; un module fermé reste fermé quand on ne l'ouvre à personne.
export function etatDuCran(cran: number, etat: EtatDeModule): { etat: EtatDeModule; part: number | null } {
  if (cran >= 100) return { etat: etat === 'beta' ? 'beta' : 'ouvert', part: null };
  if (cran <= 0) return { etat: etat === 'ferme' ? 'ferme' : 'a_venir', part: null };
  return { etat: 'progressif', part: cran };
}

export type Nommee = { id: string; nom: string; volontaire: boolean };
export type Tranche = { a: number; n: number; noms: Nommee[] };
export type Ouverture = { total: number; volontaires: number; tranches: Tranche[] };
// Combien l'ont à un cran : les tranches entières, jusqu'à lui.
const jusqua = (o: Ouverture, cran: number) => o.tranches.filter((t) => t.a <= cran);
const somme = (l: readonly Tranche[]) => l.reduce((s, t) => s + t.n, 0);
export type Part = { n: number; noms: Nommee[] };
export type Bouge = { avant: number; apres: number; gardent: Part; changent: Part; sens: 'plus' | 'moins' | 'pareil' };
// De l'état d'aujourd'hui à un cran : qui le garde, qui le gagne (ou le perd). `de` : le cran où il en est, ou 'volontaires'.
export function bouge(o: Ouverture, de: number | 'volontaires', vers: number): Bouge {
  const tous = (l: readonly Tranche[]) => ({ n: somme(l), noms: l.flatMap((t) => t.noms) });
  if (de === 'volontaires') {
    const v = { n: o.volontaires, noms: o.tranches.flatMap((t) => t.noms).filter((x) => x.volontaire) };
    const a = tous(jusqua(o, vers));
    // Une ouverture progressive a toujours les volontaires : monter les garde ; à personne, ils le perdent aussi.
    if (vers === 0) return { avant: v.n, apres: 0, gardent: { n: 0, noms: [] }, changent: v, sens: v.n ? 'moins' : 'pareil' };
    return { avant: v.n, apres: a.n, gardent: v, changent: { n: a.n - v.n, noms: a.noms.filter((x) => !x.volontaire) }, sens: a.n > v.n ? 'plus' : 'pareil' };
  }
  const [petit, grand] = de <= vers ? [de, vers] : [vers, de];
  const gardent = tous(jusqua(o, petit)), changent = tous(o.tranches.filter((t) => t.a > petit && t.a <= grand));
  const avant = somme(jusqua(o, de)), apres = somme(jusqua(o, vers));
  return { avant, apres, gardent, changent, sens: apres > avant ? 'plus' : apres < avant ? 'moins' : 'pareil' };
}

// La barre « Ouvert à » d'une ligne du tableau, de 0 à 100 ; les volontaires y prennent leur part vraie.
export function barreDe(etat: EtatDeModule, part: number | null | undefined, volontaires: number, total: number): number {
  if (etat === 'volontaires') return total ? Math.round((volontaires / total) * 100) : 0;
  return etat === 'progressif' ? part ?? 0 : etat === 'ouvert' || etat === 'beta' ? 100 : 0;
}
