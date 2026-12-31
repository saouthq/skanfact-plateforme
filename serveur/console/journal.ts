// Le journal de la console, exploitable (docs/console.md C37 ; l'audit F33 ; la maquette Journal ; 0114,
// plateforme.console_journal). Pur (testé : tests/console/journal.test.ts) : la route lit la base ; ces fonctions disent
// ce qu'un geste du journal est, et ce que les filtres demandent.
//   - un geste du journal est permis par un geste de la console (`gesteDeLaConsole`) ; il est RÉSERVÉ À LA DIRECTION quand
//     ce geste-là n'est ouvert qu'à elle — lu dans la liste des gestes (serveur/console/gestes.ts), jamais recopié ;
//   - la période : aujourd'hui, sept jours, trente jours (par défaut, comme les chiffres), ou tout ;
//   - la sorte : celle que la base donne à chaque ligne (plateforme.sorte_du_geste), une seule règle ;
//   - ce que chacun a fait (1.390.518 ; 0339) : le compte des gestes par personne et par geste, rangé pour les deux pages qui le lisent.

import { GESTES_CONSOLE } from './gestes.ts';

// Le geste de la console qui permet chaque geste du journal, par son nom. Le premier qui convient l'emporte.
const PERMIS: readonly [RegExp, string][] = [
  [/^abonnement\.prolonger$/, 'console.abonnement.prolonger'],
  [/^abonnement\.offrir[-_]mois$/, 'console.abonnement.offrir_mois'],
  [/^(abonnement|groupes)\./, 'console.abonnement.gerer'],
  [/^clients\.appel$/, 'console.clients.appeler'],
  [/^clients\.(note$|epingle|rappel)/, 'console.clients.noter'],
  [/^clients\.ecrit$/, 'console.clients.ecrire'],
  [/^clients\.exporte$/, 'console.clients.exporter'],
  // Un même geste sur plusieurs clients (0325).
  [/^lot\./, 'console.clients.lot'],
  [/^clients\.reprise/, 'console.clients.reprise'],
  [/^clients\.sortie/, 'console.clients.sortie'],
  [/^clients\.(test|compte)_/, 'console.clients.test'],
  [/^modules\./, 'console.modules.poser'],
  [/^clients\.arrivee_/, 'console.clients.arrivee'],
  [/^journal\.exporte$/, 'console.journal.exporter'],
  [/^tache\./, 'console.taches.gerer'],
  // Les adresses de la console (1.388.79, 0234) : le titulaire seul ajoute et retire ; la commande du serveur rouvre.
  [/^console\.(adresse_ajoutee|adresse_retiree|adresses_ouvertes)$/, 'console.adresses.poser'],
  // Les demandes d'effacement (0144) : le support et la direction notent ; la direction seule décide et efface.
  [/^donnees\.effacement_note$/, 'console.donnees.noter'],
  [/^donnees\./, 'console.donnees.decider'],
  // Fermer une session, oublier un appareil : chacun le fait pour lui-même (la direction, aussi pour les autres).
  [/^equipe\.(session_fermee|appareil_oublie)$/, 'console.session'],
  [/^equipe\./, 'console.equipe.gerer'],
  [/^factures\./, 'console.factures.preparer'],
  [/^paiements\.(contester|regulariser)$/, 'console.contestations'],
  [/^paiements\.exporte$/, 'console.paiements.exporter'],
  [/^paiements\./, 'console.paiements.couts'],
  [/^reglages\./, 'console.reglages.gerer'],
  [/^service\.remise$/, 'console.service.remise'],
  [/^(service|versions)\./, 'console.service.gerer'],
  [/^support\.acces/, 'console.support.acces'],
  [/^support\.doc_(validee|retiree)$/, 'console.support.valider'],
  [/^support\.evolution_decidee$/, 'console.support.evolutions'],
  [/^support\./, 'console.support.repondre'],
];
export const gesteDeLaConsole = (geste: string): string | null => PERMIS.find(([r]) => r.test(geste))?.[1] ?? null;
export function reserveALaDirection(geste: string): boolean {
  const c = gesteDeLaConsole(geste);
  const g = c ? GESTES_CONSOLE.get(c) : undefined;
  return !!g && g.roles.length === 1 && g.roles[0] === 'direction';
}

export const PLAGES = ['1j', '7j', '30j', 'tout'] as const;
export type Plage = typeof PLAGES[number];
export const plageDe = (v: unknown): Plage => (PLAGES.includes(v as Plage) ? v as Plage : '30j');
// Le premier instant de la période, au jour de Tunis : « aujourd'hui » commence à minuit à Tunis (UTC+1, sans heure d'été).
export function depuisLa(plage: Plage, aujourdhui: string): Date | null {
  if (plage === 'tout') return null;
  const jours = plage === '1j' ? 0 : plage === '7j' ? 6 : 29;
  const t = Date.parse(`${aujourdhui}T00:00:00+01:00`) - jours * 86_400_000;
  return new Date(t);
}

export const SORTES = ['abonnements', 'clients', 'paiements', 'factures', 'support', 'acces', 'donnees', 'service', 'reglages', 'equipe', 'journal', 'systeme'] as const;
export type Sorte = typeof SORTES[number];
export const sorteDe = (v: unknown): Sorte | null => (SORTES.includes(v as Sorte) ? v as Sorte : null);

// Un geste précis, demandé par l'adresse (« ses réponses au support », depuis la page de l'équipe) : un ou plusieurs, séparés d'une virgule ; un nom mal formé
// se tait, il ne casse pas la page.
const FORME_DU_GESTE = /^[a-z_]+\.[a-z_-]+$/;
export const GESTES_DEMANDES_MAX = 6;
export function gestesDe(v: unknown): string[] | null {
  const g = typeof v === 'string' ? [...new Set(v.split(',').map((x) => x.trim()).filter((x) => FORME_DU_GESTE.test(x)))].slice(0, GESTES_DEMANDES_MAX) : [];
  return g.length ? g : null;
}

// ── Ce que chacun a fait ───────────────────────────────────────────────────────────────────────────────────────────────
export type CompteDeGestes = { qui: string | null; geste: string; sorte: Sorte; n: number };
export function lireComptesDeGestes(brut: unknown): CompteDeGestes[] {
  return (Array.isArray(brut) ? brut : []).flatMap((x: Record<string, unknown>): CompteDeGestes[] => {
    const sorte = sorteDe(x.sorte), n = Number(x.n);
    return typeof x.geste === 'string' && sorte && Number.isInteger(n) && n > 0 ? [{ qui: typeof x.qui === 'string' ? x.qui : null, geste: x.geste, sorte, n }] : [];
  });
}
// Les trois gestes tournés vers un client, et le total : l'écran de l'équipe les montre côte à côte, et chacun ouvre le journal sur ces gestes-là, par ces noms.
export const FAITS = { reponses: ['support.repondre'], appels: ['clients.appel'], messages: ['clients.ecrit', 'lot.ecrire'] } as const;
export type Faits = Record<keyof typeof FAITS, number> & { gestes: number };
export function faitsDeChacun(comptes: readonly CompteDeGestes[]): Map<string, Faits> {
  const m = new Map<string, Faits>();
  for (const c of comptes) {
    if (!c.qui) continue;
    const f = m.get(c.qui) ?? { reponses: 0, appels: 0, messages: 0, gestes: 0 };
    f.gestes += c.n;
    for (const k of Object.keys(FAITS) as (keyof typeof FAITS)[]) if ((FAITS[k] as readonly string[]).includes(c.geste)) f[k] += c.n;
    m.set(c.qui, f);
  }
  return m;
}
