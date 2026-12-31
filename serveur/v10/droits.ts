// Qui lit et qui écrit chaque partie du dossier v10 (brique 99 ; 03 § 2.1 ; docs/droits-dossier.md).
//
// Le dossier de la v10 se découpe en parties : une liste (les pièces, les clients, les salariés…) ou un champ de
// la racine (la fiche société, les compteurs…). Chaque partie a un geste pour la lire et un pour l'écrire, pris
// dans les gestes déclarés des modules ; la porte les juge sur les rôles de la personne. Une partie sans règle
// n'est lue et écrite que par ceux qui voient toute l'entreprise (le propriétaire, l'administrateur) : la valeur
// par défaut qui ne donne rien de plus.

import { createHash } from 'node:crypto';

import { t } from '../../textes/index.ts';
import { Refus } from '../erreurs.ts';
import type { Transaction } from '../base.ts';
import { declarerGestes, GESTES, type Acces, type Geste } from '../porte/gestes.ts';
import { declarerGestesAchats } from '../achats/gestes.ts';
import { declarerGestesCaisse } from '../caisse/gestes.ts';
import { declarerGestesCompta } from '../compta/gestes.ts';
import { declarerGestesPaie } from '../paie/gestes.ts';
import { archiveSansIdentite } from '../paie/identite.ts';
import { declarerGestesVentes } from '../ventes/gestes.ts';
import './textes.ts';


const P: Acces = 'oui';
const V: Acces = 'voir';
// Les gestes des parties du dossier qui n'ont pas encore de module à eux (03 § 2.1).
export const GESTES_DU_DOSSIER: Geste[] = [
  { code: 'ventes.prix.voir', module: 'ventes', horsCle: true, ecrit: false,
    roles: { proprietaire: 'oui', administrateur: 'oui', commercial: 'oui', caissier: 'voir', comptabilite_interne: 'voir', lecture: 'voir', supervision: 'voir', revision: 'voir', saisie: 'voir' } },
  { code: 'ventes.prix.modifier', module: 'ventes', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, commercial: V, caissier: V, magasinier: V, comptabilite_interne: V, lecture: V } },
  { code: 'stock.voir', module: 'stock', horsCle: true, ecrit: false,
    roles: { proprietaire: P, administrateur: P, commercial: V, caissier: V, magasinier: P, comptabilite_interne: V, lecture: V } },
  { code: 'stock.modifier', module: 'stock', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, magasinier: P } },
  // (1.390.399, Skander, 23/12/2026) Choisir les numéros de série des unités qu'une pièce de vente fait sortir : le commercial
  // aussi. L'unité elle-même (la créer, la renommer, la dire hors service, la supprimer) reste au stock (`verifierSeries`).
  { code: 'stock.series.vendre', module: 'stock', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, magasinier: P, commercial: P } },
  // (1.390.222, essai du grossiste) Ce que coûte la marchandise : le coût d'achat d'un article, le coût d'un mouvement, la
  // valeur du stock. Le magasinier compte et range ; il ne lit ni les prix d'achat ni les marges de son patron. Il reçoit
  // le catalogue et ses mouvements sans leurs coûts, et l'état du stock envoyé au comptable (qui porte la valeur) ne
  // s'écrit que par qui la voit.
  { code: 'stock.couts.voir', module: 'stock', horsCle: true, ecrit: false,
    roles: { proprietaire: P, administrateur: P, commercial: V, caissier: V, comptabilite_interne: P, lecture: V } },
  { code: 'stock.etat.envoyer', module: 'stock', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, comptabilite_interne: P } },
  // (1.388.95, 03 § 2.1) « Celui qui compte n'est pas celui qui valide l'écart » : un écart d'inventaire n'entre dans le
  // stock que validé par le propriétaire, l'administrateur ou la comptabilité interne. Le magasinier compte ; son écart
  // attend (`aValider`) et ne bouge aucun stock.
  { code: 'stock.inventaire.valider', module: 'stock', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, comptabilite_interne: P } },
  { code: 'achats.pieces.modifier', module: 'achats', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, comptabilite_interne: P } },
  { code: 'tresorerie.voir', module: 'tresorerie', horsCle: true, ecrit: false,
    roles: { proprietaire: P, administrateur: P, comptabilite_interne: P, lecture: V } },
  // La liste des comptes (brique 121) : le caissier la lit, pour que les espèces aillent au compte de caisse et la carte
  // à la banque ; il ne lit ni les mouvements ni la page Trésorerie.
  { code: 'tresorerie.comptes.voir', module: 'tresorerie', horsCle: true, ecrit: false,
    roles: { proprietaire: P, administrateur: P, comptabilite_interne: P, lecture: V, caissier: V } },
  { code: 'tresorerie.modifier', module: 'tresorerie', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P, comptabilite_interne: P } },
  { code: 'tresorerie.comptes.modifier', module: 'tresorerie', horsCle: true, ecrit: true,
    roles: { proprietaire: P, administrateur: P } },
];
declarerGestes(GESTES_DU_DOSSIER);
// Les règles s'appuient sur les gestes des modules : ils sont déclarés ici aussi (une seule fois chacun).
declarerGestesVentes(); declarerGestesCaisse(); declarerGestesAchats(); declarerGestesPaie(); declarerGestesCompta();

type Regle = { voir: string; ecrire: string };
const R = (voir: string, ecrire: string): Regle => ({ voir, ecrire });
const VENTES = R('ventes.pieces.voir', 'ventes.brouillon.modifier');
const ACHATS = R('achats.pieces.voir', 'achats.pieces.modifier');
const PAIE = R('paie.dossier.voir', 'paie.dossier.modifier');
const COMPTA = R('compta.livres.voir', 'compta.ecritures.saisir');
const STOCK = R('stock.voir', 'stock.modifier');
// Ce que l'écran tient pour lui-même en travaillant (les compteurs de ses numéros, les pièces supprimées, les
// versions écartées) : lu et écrit par quiconque écrit dans le dossier.
const TECHNIQUE = R('socle.dossier.voir', 'socle.dossier.modifier');
const TOUT = R('socle.dossier.tout', 'socle.dossier.tout');

export const LISTES: Record<string, Regle> = {
  documents: VENTES, etatsImpayes: VENTES, recurring: VENTES, templates: VENTES, snippets: VENTES, projects: VENTES,
  // Les heures notées sur une affaire (1.263.0) sont à l'affaire, pas à la paie (16 § 4 : les Projets appellent le coût de
  // l'heure du Personnel) : qui lit les affaires les lit, qui les écrit les note (l'écran le refuse déjà aux autres).
  projectTime: VENTES,
  // (1.390.298) Les factures de vente d'avant SkanFact : une partie des ventes, lue et écrite comme elles.
  ventesAvant: VENTES,
  // (1.390.392) Les factures tirées d'un ticket : une liste à part, que ce qui additionne les ventes ne lit pas.
  facturesDeTickets: VENTES,
  clients: R('ventes.pieces.voir', 'ventes.client.modifier'),
  catalog: R('stock.voir', 'ventes.prix.modifier'),
  // (1.390.372) Le caissier lit les listes de prix : sans elles, sa caisse vendait au prix du catalogue pendant une promotion.
  priceLists: R('ventes.prix.voir', 'ventes.prix.modifier'),
  suppliers: ACHATS, purchases: ACHATS, supplierOrders: ACHATS, receptions: ACHATS,
  // (1.390.498) Ce qu'on devait à ses fournisseurs avant SkanFact : une partie des achats, lue et réglée comme eux.
  achatsAvant: ACHATS,
  // (1.390.304) La pile « À vérifier » : les factures d'achat lues d'avance par l'IA, pas encore des achats.
  aVerifier: ACHATS,
  accounts: R('tresorerie.comptes.voir', 'tresorerie.comptes.modifier'), movements: R('tresorerie.voir', 'tresorerie.modifier'),
  stockAdjustments: STOCK, serials: STOCK, depots: STOCK, bonsSortie: STOCK, etatsGaranties: STOCK,
  etatsStock: R('stock.couts.voir', 'stock.etat.envoyer'),
  employees: PAIE, payslips: PAIE, leaves: PAIE, advances: PAIE, socialFilings: PAIE, timesheets: PAIE,
  // Le pointage validé (1.257.0, 1.259.0 ; 16 § 10.1, point 8) : sans règle, la paie ne voyait aucun mois verrouillé et
  // ne validait rien. Les versions du mois et les imports de la pointeuse ; la journée validée et le mois rouvert sont à la racine.
  pointageVersions: PAIE, badgeImports: PAIE,
  assets: COMPTA, ecrituresOD: COMPTA, fiscalFilings: COMPTA, clotures: COMPTA, fiscalDeadlines: COMPTA,
  deleted: TECHNIQUE, conflictArchive: TECHNIQUE,
};
export const RACINE: Record<string, Regle> = {
  company: R('socle.accueil.voir', 'socle.fiche_societe.modifier'),
  version: TECHNIQUE, counters: TECHNIQUE, deleted: TECHNIQUE, conflictArchive: TECHNIQUE,
  // La marque de l'exemple : lue par tous (l'écran en dépend), écrite seulement par ceux qui voient toute l'entreprise.
  demo: R('socle.dossier.voir', 'socle.dossier.tout'), exemple: R('socle.dossier.voir', 'socle.dossier.tout'),
  expenseCategories: ACHATS, fixedCategories: ACHATS, depotPrincipalNom: STOCK,
  payrollSettings: PAIE, vatCarryIn: COMPTA,
  joursValides: PAIE, pointageOuverts: PAIE,
  // Tout le monde doit savoir jusqu'où c'est clôturé (l'écran refuse de modifier avant) ; seuls ceux qui clôturent l'écrivent.
  closedUntil: R('socle.accueil.voir', 'compta.exercice.cloturer'), closureLog: R('socle.accueil.voir', 'compta.exercice.cloturer'),
  auxiliaires: R('socle.accueil.voir', 'socle.reglages_fiscaux.modifier'),
};
// L'empreinte de ces règles, dans le profil de la relecture par différence (routes.ts, brique 119) : une copie du poste lue
// sous d'autres règles repart en entier. Sans elle, une partie ouverte à un rôle ne lui arrivait qu'au prochain changement
// de chaque objet (16 § 10.1, point 8 : la paie ne voyait toujours pas les mois validés avant).
// (1.273.0, G02) Le numéro qui suit l'empreinte change quand une règle change hors de ces tables (les versions écartées lues
// avec les droits de ce qu'elles copient) : une copie du poste lue avant repart en entier, sans ce qu'elle n'a plus à garder.
export const EMPREINTE_REGLES = createHash('sha256').update(JSON.stringify([LISTES, RACINE, 'archives-par-droit-1', 'couts-par-role-1', 'stock-par-role-4', 'promotions-au-rayon-1'])).digest('hex').slice(0, 12);
// Une liste vide, l'écran l'écrit comme un champ de la racine (`_racine/recurring` = []) : c'est la même partie.
export function regleDe(collection: string, cle: string): Regle {
  return (collection === '_racine' ? RACINE[cle] ?? LISTES[cle] : LISTES[collection]) ?? TOUT;
}
// Le nom d'une partie, pour un refus (« les bulletins de paie ») : celui de la liste, ou du champ de la racine.
const NOMMEES = new Set([...Object.keys(LISTES), ...Object.keys(RACINE)]);
const partie = (collection: string, cle: string) => { const n = collection === '_racine' ? cle : collection; return t(`v10.partie.${NOMMEES.has(n) ? n : 'autre'}`); };

// Les rôles de la personne dans l'entreprise (l'union, 03 D7).
export async function mesRoles(tx: Transaction, entreprise: string): Promise<string[]> {
  return ((await tx.query('select socle.mes_roles($1) r', [entreprise])).rows[0]?.r ?? []) as string[];
}
export function permet(roles: string[], geste: string, ecrire: boolean): boolean {
  const g = GESTES.get(geste);
  if (!g) return false;
  return roles.some((r) => { const a = (g.roles as Record<string, string | undefined>)[r]; return a === 'oui' || (!ecrire && a === 'voir'); });
}

// (1.273.0, audit du 04/11/2026, G02) Une version écartée (`conflictArchive`, que la fusion de la v10 écrit) est une COPIE
// d'un objet d'une autre partie, nommée par `kind` : elle se lit avec les droits de cette partie. La partie technique
// était lisible de tous : un commercial y lisait le salaire et les saisies d'un salarié. Sans `kind` lisible : la
// partie la plus fermée (TOUT).
export function archiveVisible(roles: string[], e: unknown): boolean {
  const kind = e && typeof e === 'object' && !Array.isArray(e) && typeof (e as { kind?: unknown }).kind === 'string' ? (e as { kind: string }).kind : '';
  return permet(roles, (kind ? regleDe('_racine', kind) : TOUT).voir, false);
}
// (1.390.188) Une marque de suppression (`deleted`) dit « cette pièce de telle liste a été supprimée » : la fusion d'un autre
// poste s'en sert pour retirer la pièce. Elle s'écrit donc avec les droits de la liste qu'elle vise (`kind`) ; sans liste
// nommée, avec ceux de toute l'entreprise.
export function marqueEcrivable(roles: string[], e: unknown): boolean {
  const kind = e && typeof e === 'object' && !Array.isArray(e) && typeof (e as { kind?: unknown }).kind === 'string' ? (e as { kind: string }).kind : '';
  return permet(roles, (kind ? regleDe('_racine', kind) : TOUT).ecrire, true);
}
function archivesVisibles(roles: string[], collection: string, cle: string, contenu: unknown): { garder: boolean; contenu: unknown } {
  if (collection === 'conflictArchive') return { garder: archiveVisible(roles, contenu), contenu };
  if (collection === '_racine' && cle === 'conflictArchive' && Array.isArray(contenu)) return { garder: true, contenu: contenu.filter((e) => archiveVisible(roles, e)) };
  return { garder: true, contenu };
}

// (1.390.222) Les champs de coût, par liste : ce que reçoit, et ne renvoie pas, qui ne voit pas les coûts (`stock.couts.voir`).
const CHAMPS_DE_COUT: Record<string, readonly string[]> = {
  catalog: ['unitCost', 'initialCost'],
  stockAdjustments: ['unitCost', 'valeurInventaire'],
};
const listeDe = (collection: string, cle: string) => (collection === '_racine' ? cle : collection);
const sansChamps = (e: unknown, champs: readonly string[]): unknown => {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return e;
  return Object.fromEntries(Object.entries(e as Record<string, unknown>).filter(([k]) => !champs.includes(k)));
};
export const voitLesCouts = (roles: string[]) => permet(roles, 'stock.couts.voir', false);
type Obj = Record<string, unknown>;
const estObj = (e: unknown): e is Obj => !!e && typeof e === 'object' && !Array.isArray(e);
// Une version écartée (`conflictArchive`) copie un objet d'une autre liste (`kind`) dans `record` : ses coûts suivent la
// même règle que ceux de l'objet qu'elle copie.
const champsDArchive = (e: unknown) => (estObj(e) && typeof e.kind === 'string' && estObj(e.record) ? CHAMPS_DE_COUT[e.kind] : undefined);
const archiveSansCouts = (e: unknown) => { const c = champsDArchive(e); return c ? { ...(e as Obj), record: sansChamps((e as Obj).record, c) } : e; };
// À la lecture : l'objet (ou la liste écrite à la racine) sans ses champs de coût.
export function sansCouts(collection: string, cle: string, contenu: unknown): unknown {
  const liste = listeDe(collection, cle);
  if (liste === 'conflictArchive') return collection === '_racine' && Array.isArray(contenu) ? contenu.map(archiveSansCouts) : archiveSansCouts(contenu);
  const champs = CHAMPS_DE_COUT[liste];
  if (!champs) return contenu;
  return collection === '_racine' && Array.isArray(contenu) ? contenu.map((e) => sansChamps(e, champs)) : sansChamps(contenu, champs);
}
// Recopie dans `n` (sans ses coûts) ceux que portait `a`, la version du serveur.
const garder = (a: unknown, n: unknown, champs: readonly string[]) => {
  const x = sansChamps(n, champs);
  if (!estObj(x) || !estObj(a)) return x;
  for (const k of champs) if (k in a) x[k] = a[k];
  return x;
};
const archiveGardee = (a: unknown, n: unknown) => {
  const c = champsDArchive(n);
  return c ? { ...(n as Obj), record: garder(estObj(a) ? a.record : undefined, (n as Obj).record, c) } : n;
};
// À l'écriture : ce qu'il n'a pas lu, il ne l'écrit pas. Un objet qui existait garde les coûts du serveur ; un objet neuf
// part sans coût (le moteur prend alors le coût moyen, ce qu'un mouvement sans coût saisi veut dire).
export function coutsGardes(collection: string, cle: string, avant: unknown, apres: unknown): unknown {
  if (apres === null) return apres;
  const liste = listeDe(collection, cle), racine = collection === '_racine' && Array.isArray(apres);
  const parCle = (cleDe: (e: unknown) => string) => new Map((Array.isArray(avant) ? avant : []).map((e) => [cleDe(e), e]));
  if (liste === 'conflictArchive') {
    if (!racine) return archiveGardee(avant, apres);
    const cleDe = (e: unknown) => (estObj(e) ? `${String(e.kind)}/${String(e.id)}/${String(e.at)}` : '');
    const avants = parCle(cleDe);
    return (apres as unknown[]).map((e) => archiveGardee(avants.get(cleDe(e)), e));
  }
  const champs = CHAMPS_DE_COUT[liste];
  if (!champs) return apres;
  if (!racine) return garder(avant, apres, champs);
  const cleDe = (e: unknown) => (estObj(e) ? String(e.id) : '');
  const avants = parCle(cleDe);
  return (apres as unknown[]).map((e) => garder(avants.get(cleDe(e)), e, champs));
}

// (1.390.241, essai A du 26/10/2028) Le stock se calcule à l'écran depuis les ventes, les achats et les réceptions. Qui
// voit le stock sans lire ces pièces (le magasinier, le caissier ; le commercial pour les achats) lisait un stock qui ne
// retranchait pas les ventes : Chauffe-eau 5 chez le magasinier, 1 chez la gérante, et son inventaire « physique »
// devenait un faux écart à valider. Il reçoit de ces pièces ce que le stock en lit, et rien d'autre : la date, l'état,
// le dépôt, et par ligne l'article et sa quantité ; pas même le numéro (un caissier ne lit pas le ticket d'un collègue). Ni client, ni fournisseur, ni prix de vente, ni
// total, ni règlement ; le prix d'achat (le coût) seulement à qui voit les coûts. (1.390.401) Avec ce qui en fait le vrai coût : les
// frais d'une facture de douane ou de transit, l'achat qu'ils concernent, et la réception que chaque facture couvre. Sans eux, le
// commercial lisait un coût moyen sans la douane, et la facture qu'il émettait le gardait. La partie reste « cachée » : l'écran
// ne la montre pas et ne la renvoie jamais.
// (1.390.407) Et ce qui dit ce qui est PROMIS et ce qui ARRIVE : d'où vient chaque pièce (des identifiants, jamais un numéro), le
// jour promis, et les commandes aux fournisseurs réduites à leurs quantités et à leur date. Sans eux, le magasinier lisait 40 sacs
// disponibles quand la gérante en lisait 5.
const SOURCES_DU_STOCK: Record<string, { piece: readonly string[]; ligne: readonly string[]; pieceCout: readonly string[]; ligneCout: readonly string[] }> = {
  documents: { piece: ['id', 'type', 'status', 'date', 'issuedTs', 'createdAt', 'depotId', 'fromDocType', 'fromDocId', 'fromQuoteId', 'creditOf', 'dueDate', 'bonsLivraison', 'deposit'],
    ligne: ['itemId', 'label', 'qty', 'noDiscount', 'sansRetour', 'fromBon', 'lot', 'peremption', 'kind', 'ligneCommande'], pieceCout: [], ligneCout: [] },
  // (1.390.508) Et la marchandise en route : qu'elle l'est, le jour attendu, et de quel achat vient chaque arrivée. Sans eux, le magasinier la comptait en stock dès la facture.
  purchases: { piece: ['id', 'kind', 'date', 'createdAt', 'depotId', 'enRoute', 'attendueLe', 'soldeLe'],
    // (1.390.509) `origine`, la ligne de commande que cette ligne facture : sans elle, il attendait la marchandise deux fois, sur la commande et sur la facture.
    ligne: ['itemId', 'label', 'qty', 'destination', 'recue', 'origine', 'lot', 'peremption', 'sansRetour'],
    pieceCout: ['currency', 'exchangeRate', 'tvaRecuperable', 'fees', 'approchePour', 'approcheDepuis', 'arrivageDe', 'receptions', 'achatLie'], ligneCout: ['unitPrice', 'vatRate', 'deductible', 'douane', 'tvaDouane', 'approche', 'repartir', 'poids', 'volume', 'tauxDouane'] },
  receptions: { piece: ['id', 'status', 'date', 'validatedTs', 'createdAt', 'depotId', 'orderId', 'achat', 'soldeLe'],
    ligne: ['itemId', 'label', 'qty', 'lot', 'peremption', 'ligneCommande'], pieceCout: ['currency', 'exchangeRate'], ligneCout: ['unitPrice'] },
  supplierOrders: { piece: ['id', 'status', 'dueDate'], ligne: ['itemId', 'label', 'qty'], pieceCout: [], ligneCout: [] },
};
const garderSeulement = (e: unknown, champs: readonly string[]): Obj => (estObj(e) ? Object.fromEntries(Object.entries(e).filter(([k]) => champs.includes(k))) : {});
function pieceDuStock(e: unknown, def: (typeof SOURCES_DU_STOCK)[string], couts: boolean): unknown {
  if (!estObj(e)) return e;
  const piece = garderSeulement(e, couts ? [...def.piece, ...def.pieceCout] : def.piece);
  // D'une réception couverte, l'écran n'a besoin que de savoir laquelle : ni son numéro, ni sa date.
  if (Array.isArray(piece.receptions)) piece.receptions = piece.receptions.map((r) => garderSeulement(r, ['id']));
  // D'un bon facturé, que son identifiant ; d'un acompte, que son devis : ni montant, ni pourcentage.
  if (Array.isArray(piece.bonsLivraison)) piece.bonsLivraison = piece.bonsLivraison.map((b) => garderSeulement(b, ['id']));
  if (piece.deposit) piece.deposit = garderSeulement(piece.deposit, ['quoteId']);
  if (Array.isArray(e.lines)) piece.lines = e.lines.map((l) => garderSeulement(l, couts ? [...def.ligne, ...def.ligneCout] : def.ligne));
  return piece;
}
// (1.390.409) Une étiquette dit le prix de la caisse. Le magasinier qui l'imprime ne lit pas les listes de prix : il collait le prix plein pendant une
// promotion. Il reçoit celles qui valent pour tout le monde, réduites à leurs dates et à leurs prix : ce que l'étiquette du rayon affiche. D'une liste
// négociée, rien : ni son prix, ni le nom d'un client. Une liste retirée, elle, se retire de sa copie.
const promotion = (e: unknown): Obj | null => (estObj(e) && e.pourTous === true
  ? { ...garderSeulement(e, ['id', 'pourTous', 'depuis', 'jusquau']), lignes: (Array.isArray(e.lignes) ? e.lignes : []).map((l) => garderSeulement(l, ['itemId', 'prix', 'prixEtiquette'])) } : null);
function pourLEtiquette<O extends { collection: string; cle: string }>(o: O): O | null {
  if (listeDe(o.collection, o.cle) !== 'priceLists') return null;
  if (!('contenu' in o)) return o;
  const c = (o as { contenu: unknown }).contenu;
  if (o.collection === '_racine') return { ...o, contenu: (Array.isArray(c) ? c : []).map(promotion).filter(Boolean) } as O;
  const p = promotion(c);
  return p && ({ ...o, contenu: p } as O);
}
// Une promotion devenue la liste d'un client ne le concerne plus : sa copie la retire.
export const promotionsFinies = <O extends { collection: string; cle: string; contenu: unknown }>(roles: string[], objets: O[]) => (
  permet(roles, LISTES.priceLists?.voir ?? '', false) || !permet(roles, 'stock.voir', false) ? []
    : objets.filter((o) => o.collection === 'priceLists' && !promotion(o.contenu)).map(({ collection, cle }) => ({ collection, cle })));
export function pourLeStock<O extends { collection: string; cle: string }>(o: O, couts: boolean): O | null {
  const def = SOURCES_DU_STOCK[listeDe(o.collection, o.cle)];
  if (!def) return null;
  if (!('contenu' in o)) return o;
  const c = (o as { contenu: unknown }).contenu;
  return { ...o, contenu: o.collection === '_racine' && Array.isArray(c) ? c.map((e) => pieceDuStock(e, def, couts)) : pieceDuStock(c, def, couts) } as O;
}

// Ce qu'une personne lit : les objets dont la partie lui est visible ; et, pour l'écran, les parties qu'il ne
// doit ni montrer ni renvoyer (`cachees`), et celles qu'il lit sans pouvoir les écrire (`lectureSeule`).
export function filtrer<O extends { collection: string; cle: string }>(roles: string[], objets: O[]) {
  // (1.266.7 ; 16 § 10.1, point 13) Une version écartée d'une fiche de salarié ne rend ni CIN ni RIB, même écrite avant ;
  // (1.273.0, G02) et elle ne se lit qu'avec le droit de lire ce qu'elle copie.
  const couts = voitLesCouts(roles);
  const stock = permet(roles, 'stock.voir', false);
  const visibles = objets
    .flatMap((o) => {
      if (!permet(roles, regleDe(o.collection, o.cle).voir, false)) { const p = stock ? pourLeStock(o, couts) ?? pourLEtiquette(o) : null; return p ? [p] : []; }
      if (!('contenu' in o)) return [o];
      const a = archivesVisibles(roles, o.collection, o.cle, (o as { contenu: unknown }).contenu);
      const contenu = archiveSansIdentite(o.collection, o.cle, a.contenu);
      return a.garder ? [{ ...o, contenu: couts ? contenu : sansCouts(o.collection, o.cle, contenu) } as O] : [];
    });
  const parties = [...Object.keys(LISTES).map((c) => ['', c] as const), ...Object.keys(RACINE).map((k) => ['_racine', k] as const)];
  const cachees = new Set<string>(), lectureSeule = new Set<string>(), ecrivables = new Set<string>();
  for (const [col, nom] of parties) {
    const r = col ? RACINE[nom] as Regle : LISTES[nom] as Regle;
    if (!permet(roles, r.voir, false)) cachees.add(nom);
    else if (!permet(roles, r.ecrire, true)) lectureSeule.add(nom);
    else ecrivables.add(nom);
  }
  // `ecrivables` : la liste blanche de ce que l'écran peut renvoyer ; `tout` : il peut tout renvoyer ; `responsable` : il
  // règle les seuils et décide des accords (brique 100 : l'écran grise ce que la base refuserait).
  return { objets: visibles, droits: { cachees: [...cachees].sort(), lectureSeule: [...lectureSeule].sort(), ecrivables: [...ecrivables].sort(),
    tout: permet(roles, TOUT.ecrire, true), responsable: permet(roles, 'ventes.accord.donner', true),
    // Il tient une caisse (brique 121) : la page Caisse s'ouvre, même sans lire les pièces de vente.
    caisse: permet(roles, 'caisse.ticket.encaisser', true),
    // (1.390.397) Il fait la facture d'un ticket : un commercial en a le droit sans tenir de caisse.
    facturerTicket: permet(roles, 'caisse.ticket.facturer', true),
    // (1.388.95) Il valide les écarts d'inventaire : l'écran enregistre les siens validés et lui propose ceux qui attendent.
    validerInventaire: permet(roles, 'stock.inventaire.valider', true),
    // (1.390.399) Il choisit les numéros de série de ses pièces de vente, même sans tenir le stock.
    choisirSeries: permet(roles, 'stock.series.vendre', true),
    // (1.390.222) Il voit ce que coûte la marchandise : sinon l'écran ne montre ni coût, ni marge, ni valeur du stock.
    couts,
    // (COLLAB-16) Le miroir de messagerie.cote_entreprise (0078) et de socle.cabinet.choisir : l'écran ne propose ni
    // « Mon comptable » ni l'invitation du cabinet à qui le serveur les refuserait.
    messagerie: roles.some((r) => r === 'proprietaire' || r === 'administrateur' || r === 'comptabilite_interne'),
    proprietaire: roles.includes('proprietaire') } };
}

// (1.388.97) Un fichier joint se lit avec les droits de la pièce qui le porte : un fichier rangé sur la fiche d'un salarié
// ne s'ouvre pas pour qui ne lit pas la paie. Les copies techniques (pièces supprimées) n'ouvrent rien ; une version
// écartée ouvre ce qu'elle copie, avec les droits de ce qu'elle copie.
// (1.390.186) Il suit TOUTES les pièces qui le portent : recopier son identifiant dans une fiche qu'on écrit ne l'ouvre
// pas, tant qu'une autre pièce qui le porte reste fermée à ce rôle. Les copies techniques ne comptent ni pour ni contre.
export function fichierVisible(roles: string[], refs: { collection: string; cle: string; contenu: unknown }[]): boolean {
  const porteuses = refs.filter((r) => r.collection !== 'deleted' && !(r.collection === '_racine' && (r.cle === 'deleted' || r.cle === 'conflictArchive')));
  return porteuses.length > 0 && porteuses.every((r) => r.collection === 'conflictArchive'
    ? archiveVisible(roles, r.contenu)
    : permet(roles, regleDe(r.collection, r.cle).voir, false));
}

// Avant d'écrire : chaque changement doit être permis ; sinon rien n'est écrit, et le refus nomme la partie.
export function verifierEcriture(roles: string[], changements: { collection: string; cle: string }[]) {
  for (const c of changements) {
    if (c.collection === 'serials' && permet(roles, 'stock.series.vendre', true)) continue; // jugé unité par unité (dossier.ts, `verifierSeries`)
    if (!permet(roles, regleDe(c.collection, c.cle).ecrire, true)) {
      throw new Refus('v10.partie_interdite', { valeurs: { partie: partie(c.collection, c.cle) } });
    }
  }
}

// Le caissier (brique 121 ; 03 § 2.1, « voir les sessions : la sienne ») : il ne lit pas les pièces de vente, mais ses
// propres tickets, ceux qu'il a encaissés. Pour qui lit les pièces de vente, rien ne change.
export async function avecSesTickets<O extends { collection: string; cle: string; contenu: unknown }>(tx: Transaction, entreprise: string,
  utilisateur: string, roles: string[], tous: O[], visibles: O[]): Promise<O[]> {
  if (permet(roles, 'ventes.pieces.voir', false) || !permet(roles, 'caisse.ticket.encaisser', true)) return visibles;
  // Ses tickets, et les retours faits sur eux à la caisse (brique 124) : sans eux, la page lui proposerait de rendre
  // ce qui l'a déjà été.
  const siens = new Set((await tx.query(`with tickets as (select cle from socle.dossier_v10 where entreprise = $1 and collection = 'documents'
      and cree_par = $2 and contenu ->> 'ticket' = 'true')
    select cle from tickets
    union select cle from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and contenu ? 'retourCaisse'
      and contenu ->> 'creditOf' in (select cle from tickets)`, [entreprise, utilisateur])).rows.map((r) => String(r.cle)));
  // (1.390.241) Ses tickets en entier remplacent leur copie « pour le stock » (pourLeStock), jamais en double.
  // (1.390.392) Les factures de ses tickets, et celles qu'il a faites : elles se relisent et se réimpriment à sa caisse.
  const factures = new Set((await tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'facturesDeTickets'
      and (cree_par = $2 or contenu -> 'duTicket' ->> 'id' = any($3))`, [entreprise, utilisateur, [...siens]])).rows.map((r) => String(r.cle)));
  const lisible = (o: O) => (o.collection === 'documents' && siens.has(o.cle)) || (o.collection === 'facturesDeTickets' && factures.has(o.cle));
  return [...visibles.filter((o) => !lisible(o)), ...tous.filter(lisible)];
}

// (1.390.375) Des pièces que la caisse vient de changer, dans sa réponse : leur contenu ne va qu'à qui les lit (un caissier
// règle le compte d'un client sur le ticket d'un collègue, ou prend un bon donné par un autre, sans lire ces pièces). Les
// autres n'en gardent que la clé et le numéro.
export async function sansCeQuIlNeLitPas<D extends { cle: string; contenu: unknown }>(tx: Transaction, entreprise: string, utilisateur: string, docs: D[]): Promise<(D | Omit<D, 'contenu'>)[]> {
  const roles = await mesRoles(tx, entreprise);
  if (!docs.length || permet(roles, 'ventes.pieces.voir', false)) return docs;
  const siens = new Set((await avecSesTickets(tx, entreprise, utilisateur, roles, docs.map((d) => ({ collection: 'documents', cle: d.cle, contenu: null })), [])).map((d) => d.cle));
  return docs.map((d) => {
    if (siens.has(d.cle)) return d;
    const reste: Omit<D, 'contenu'> & { contenu?: unknown } = { ...d };
    delete reste.contenu;
    return reste;
  });
}
