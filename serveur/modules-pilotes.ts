// Les modules pilotés depuis la console (0226 ; Skander, 25/11/2026). Le catalogue vit ici, une fois : la console le
// liste, `/moi` le déplie en identifiants que les écrans connaissent déjà (`aVenir(id)`, `enBeta(id)` : une page, ou une
// fonction comme la facture électronique). Pur : la base ne fait que garder l'état posé.
//
// L'ordre de décision, du plus fort au plus faible : l'état posé pour CETTE entreprise, puis l'état posé pour tout le
// serveur, puis les variables du serveur (SKANFACT_A_VENIR, SKANFACT_BETA, a-venir.ts), puis « ouvert ».

import { createHash } from 'node:crypto';
import { aVenir, enBeta } from './a-venir.ts';
import { t } from '../textes/index.ts';

// (1.388.73, 0228) « volontaires » : bêta chez les entreprises volontaires (Paramètres › L'application), à venir chez les
// autres. Il se résout pour une entreprise par `pourEntreprise` ; il n'arrive jamais tel quel dans les écrans.
// (1.388.74, 0229) « progressif » : bêta chez une part stable des entreprises (et chez les volontaires), à venir ailleurs.
export const ETATS_MODULE = ['ouvert', 'beta', 'volontaires', 'progressif', 'a_venir', 'ferme'] as const;
export type EtatModule = (typeof ETATS_MODULE)[number];
export const pourEntreprise = (e: EtatModule, volontaire: boolean, dedans = false): EtatModule =>
  e === 'volontaires' ? (volontaire ? 'beta' : 'a_venir') : e === 'progressif' ? (volontaire || dedans ? 'beta' : 'a_venir') : e;
// Le rang STABLE d'une entreprise pour un module, de 0 à 99 : le même que plateforme.rang_module (0229). Monter la part
// garde ceux qui l'avaient déjà ; le rang ne dépend que du module et de l'entreprise.
export const rangModule = (module: string, entreprise: string) => parseInt(createHash('md5').update(`${module}:${entreprise}`).digest('hex').slice(0, 8), 16) % 100;

// Les parts qu'on propose pour une ouverture progressive : celles de la console, et les tranches où elle range les entreprises (1.390.494).
export const PARTS_MODULE = [10, 25, 50, 75] as const;

// Ce qu'un module allume dans les écrans : ses pages (la barre latérale) ou sa fonction (un réglage, un bouton).
// Les ventes et les fiches (clients, catalogue) n'y sont pas : sans elles, il n'y a plus d'application.
export const MODULES_PILOTES: readonly { id: string; ids: readonly string[] }[] = [
  { id: 'caisse', ids: ['caisse'] },
  { id: 'efacture', ids: ['efacture'] },
  { id: 'paiement', ids: ['paiement'] },
  { id: 'ia', ids: ['ia'] },
  { id: 'paie', ids: ['paie'] },
  { id: 'achats', ids: ['achats', 'fournisseurs'] },
  { id: 'stock', ids: ['stock', 'garanties'] },
  { id: 'immos', ids: ['immos'] },
  { id: 'pieces', ids: ['autres', 'contrats'] },
  { id: 'pilotage', ids: ['tresorerie', 'marges', 'stats'] },
  { id: 'compta', ids: ['compta'] },
];
// (1.388.70) Les parties du dossier où un module garde des données (socle.dossier_v10, les collections de la v10). Skander,
// 25/11/2026 : « n'oublie pas les gens qui ont du stock : si on désactive, ils ne pourront plus rien voir ». Un module
// fermé ou à venir chez une entreprise qui y a déjà saisi quelque chose ne disparaît pas : il passe EN PAUSE — la page
// reste, tout se lit, s'imprime et s'exporte ; seule la création attend (la même porte que l'offre, licenceBlock).
// Un module sans données à lui (une fonction : la facture électronique, le paiement, la lecture par l'IA) n'en a pas.
export const DONNEES_MODULE: Readonly<Record<string, readonly string[]>> = {
  paie: ['employees', 'payslips', 'leaves', 'advances', 'timesheets'],
  achats: ['purchases', 'achatsAvant', 'suppliers', 'supplierOrders', 'receptions'],
  stock: ['stockAdjustments', 'serials', 'depots', 'bonsSortie'],
  immos: ['assets'],
  pieces: ['recurring'],
  pilotage: ['accounts', 'movements', 'projects'],
  compta: ['ecrituresOD'],
};
// (1.390.494) Où se lisent ses pannes : le début du chemin de ses routes (les mesures du serveur les comptent par modèle de chemin). Un module qui
// ne vit que dans le dossier n'a pas de route à lui : ses pannes ne se séparent pas des autres, et la console ne les invente pas.
export const CHEMIN_MODULE: Readonly<Record<string, string>> = {
  caisse: '/entreprises/:entreprise/caisse', efacture: '/entreprises/:entreprise/efacture', paiement: '/entreprises/:entreprise/paiement-en-ligne',
  paie: '/entreprises/:entreprise/paie', achats: '/entreprises/:entreprise/achats', compta: '/entreprises/:entreprise/compta',
};
export const COLLECTIONS_DES_MODULES = [...new Set(Object.values(DONNEES_MODULE).flat())];
export const modulesAvecDonnees = (collections: readonly string[]) =>
  Object.entries(DONNEES_MODULE).filter(([, cs]) => cs.some((c) => collections.includes(c))).map(([m]) => m);
// Leur nom et ce qu'ils font : au catalogue des textes (serveur/console/textes.ts, la console les lit).
export const nomModule = (id: string) => ({ nom: t(`modules.${id}.nom`), quoi: t(`modules.${id}.quoi`) });
export const moduleConnu = (id: string) => MODULES_PILOTES.some((m) => m.id === id);

export type LigneEtat = { module: string; entreprise: string | null; etat: EtatModule; message?: string | null; part?: number | null };

// L'état d'un module par les variables du serveur (ce qui valait avant la console).
export function etatServeur(module: string, env: Record<string, string | undefined> = process.env): EtatModule {
  if (aVenir(env).includes(module)) return 'a_venir';
  if (enBeta(env).includes(module)) return 'beta';
  return 'ouvert';
}

// L'état qui vaut pour une entreprise (ou pour tout le serveur, entreprise null).
export function etatModule(lignes: readonly LigneEtat[], module: string, entreprise: string | null, env: Record<string, string | undefined> = process.env): EtatModule {
  const propre = entreprise ? lignes.find((l) => l.module === module && l.entreprise === entreprise) : undefined;
  if (propre) return propre.etat;
  const general = lignes.find((l) => l.module === module && l.entreprise === null);
  return general ? general.etat : etatServeur(module, env);
}

// Ce que les écrans reçoivent : des listes d'identifiants (pages ou fonctions). `avecDonnees` : les modules où cette
// entreprise a déjà saisi quelque chose ; fermés ou à venir, ils passent en `pause` (pages et module), jamais cachés.
export function listesModules(lignes: readonly LigneEtat[], entreprise: string | null, env: Record<string, string | undefined> = process.env, avecDonnees: readonly string[] = [], volontaire = false) {
  // `messages` : le message aux clients du module (celui de l'entreprise, sinon le général), sous chacune de ses pages.
  const out = { aVenir: [] as string[], beta: [] as string[], ferme: [] as string[], pause: [] as string[], messages: {} as Record<string, string> };
  for (const m of MODULES_PILOTES) {
    const brut = etatModule(lignes, m.id, entreprise, env);
    const portant = (entreprise ? lignes.find((l) => l.module === m.id && l.entreprise === entreprise) : undefined) ?? lignes.find((l) => l.module === m.id && l.entreprise === null);
    const e = pourEntreprise(brut, volontaire, brut === 'progressif' && !!entreprise && rangModule(m.id, entreprise) < (portant?.part ?? 0));
    const porte = (entreprise ? lignes.find((l) => l.module === m.id && l.entreprise === entreprise) : undefined) ?? lignes.find((l) => l.module === m.id && l.entreprise === null);
    if (porte?.message) for (const id of new Set([m.id, ...m.ids])) out.messages[id] = porte.message;
    if (!moduleUtilisable(e) && avecDonnees.includes(m.id)) out.pause.push(...new Set([m.id, ...m.ids]));
    else if (e === 'a_venir') out.aVenir.push(...m.ids);
    else if (e === 'beta') out.beta.push(...m.ids);
    else if (e === 'ferme') out.ferme.push(...m.ids);
  }
  return out;
}

// Une fonction refusée côté serveur quand elle n'est pas ouverte (à venir ou fermée) : l'écran la cache, mais un appel
// direct ne doit pas la servir non plus.
export const moduleUtilisable = (e: EtatModule) => e === 'ouvert' || e === 'beta';

export function lireLignes(brut: unknown): LigneEtat[] {
  if (!Array.isArray(brut)) return [];
  return (brut as Record<string, unknown>[]).flatMap((x) => {
    const etat = String(x.etat) as EtatModule;
    return typeof x.module === 'string' && (ETATS_MODULE as readonly string[]).includes(etat)
      ? [{ module: x.module, entreprise: typeof x.entreprise === 'string' ? x.entreprise : null, etat, message: typeof x.message === 'string' && x.message ? x.message : null, part: typeof x.part === 'number' ? x.part : null }] : [];
  });
}

// Le geste d'un module qui n'est pas ouvert (à venir, fermé) se refuse aussi côté serveur : l'écran le cache, mais un
// appel direct ne doit pas le servir. `requete` lit l'état posé (socle.etat_module) ; rien de posé : la variable du serveur.
export async function moduleOuvertPour(requete: (sql: string, v: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>, module: string, entreprise: string): Promise<boolean> {
  const pose = (await requete('select socle.etat_module($1, $2) v', [module, entreprise])).rows[0]?.v;
  const etat = typeof pose === 'string' && (ETATS_MODULE as readonly string[]).includes(pose) ? pose as EtatModule : etatServeur(module);
  return moduleUtilisable(etat);
}
