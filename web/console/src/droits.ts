// Ce que chaque rôle ouvre, rangé comme le menu (1.390.518 ; docs/console.md), pur : cinquante gestes à la suite ne se lisaient pas ; neuf familles, avec ce que
// chaque rôle en ouvre, si. La liste des gestes vient du serveur (serveur/console/gestes.ts) : ici, seulement leur famille, lue dans leur nom.
import type { Role } from './contexte.ts';

export type Droit = { code: string; roles: Role[] };
// Les rubriques du menu, dans son ordre (adresses.ts) : chaque famille porte leur nom.
export const FAMILLES_DE_DROITS = ['aujourdhui', 'clients', 'support', 'argent', 'service', 'versions_modules', 'croissance', 'equipe_journal', 'reglages'] as const;
export type FamilleDeDroits = typeof FAMILLES_DE_DROITS[number];
const PAR_NOM: readonly [RegExp, FamilleDeDroits][] = [
  [/^console\.(accueil|taches)\./, 'aujourdhui'],
  [/^console\.(clients|donnees)\./, 'clients'],
  [/^console\.support\./, 'support'],
  [/^console\.(abonnement\.|paiements\.|factures\.|contestations$)/, 'argent'],
  [/^console\.service\./, 'service'],
  [/^console\.(modules|lecture_seule|version_minimale|reglages_distants)\./, 'versions_modules'],
  [/^console\.mesure\./, 'croissance'],
  [/^console\.(equipe|journal)\./, 'equipe_journal'],
  [/^console\.(reglages|adresses)\./, 'reglages'],
];
export const familleDuDroit = (code: string): FamilleDeDroits | null => PAR_NOM.find(([r]) => r.test(code))?.[1] ?? null;

// Chaque famille et ses gestes, dans l'ordre du serveur. Un geste sans famille ne disparaît pas : il se range avec les réglages.
export function parFamille(droits: readonly Droit[]): { famille: FamilleDeDroits; droits: Droit[] }[] {
  return FAMILLES_DE_DROITS.map((famille) => ({ famille, droits: droits.filter((d) => (familleDuDroit(d.code) ?? 'reglages') === famille) })).filter((f) => f.droits.length > 0);
}
// Ce qu'un rôle ouvre d'une famille : tout, rien, ou combien sur combien.
export function part(droits: readonly Droit[], role: Role): { ouverts: number; sur: number; etat: 'tout' | 'rien' | 'part' } {
  const ouverts = droits.filter((d) => d.roles.includes(role)).length;
  return { ouverts, sur: droits.length, etat: ouverts === 0 ? 'rien' : ouverts === droits.length ? 'tout' : 'part' };
}
// Ce qu'un rôle ouvre seulement en partie : la nuance se dit à la place du « oui ».
export const NUANCES: Record<string, Partial<Record<Role, string>>> = {
  'console.accueil.voir': { support: 'console.ecran.equipe.droit.console.accueil.voir.support', technique: 'console.ecran.equipe.droit.console.accueil.voir.technique' },
  'console.abonnement.prolonger': { support: 'console.ecran.equipe.droit.console.abonnement.prolonger.support' },
  'console.abonnement.offrir_mois': { support: 'console.ecran.equipe.droit.console.abonnement.offrir_mois.support' },
  'console.journal.voir': { support: 'console.ecran.equipe.droit.console.journal.voir.support' },
};
