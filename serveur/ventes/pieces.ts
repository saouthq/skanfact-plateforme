// Les pièces de vente : le brouillon (créer, modifier, supprimer), la lecture avec ses totaux, et
// l'ÉMISSION d'une facture ou d'un avoir (01 § 6, § 7, R6, R7, R9, R11) :
//   1. tous les contrôles d'abord (brouillon, lignes, client, série, règles connues à la date) ;
//   2. puis, dans la même transaction : le numéro, les totaux en entiers (moteur/piece.ts), la copie
//      figée de ce qui a servi au calcul, et le maillon dans la chaîne de la série.
// Un refus à l'étape 1 ne prend aucun numéro ; une erreur à l'étape 2 annule tout, numéro compris.

import { sql, type Selectable } from 'kysely';
import type { BaseDeDonnees } from '../../base/types.ts';
import { depuisTexte, versTexte, type Devise } from '../../moteur/argent.ts';
import { calculerPiece, NATURES_VENTE, TAUX_RETENUE_MAX, TAUX_TVA_ADMIS, timbreApplique, type NatureVente, type Piece, type RemiseMontant, type TotauxPiece, type TypePiece } from '../../moteur/piece.ts';
import { requetes, type Transaction } from '../base.ts';
import { Introuvable, Perimee, Refus } from '../erreurs.ts';
import { annoncerReglements, resteAvant } from './annonces.ts';
import { emettreAvis } from '../avis.ts';
import { sceller } from '../journal.ts';
import { prendreNumero } from '../numeros.ts';
import { regle, type RegleLue } from '../regles.ts';
import { tracer } from '../trace.ts';
import { motif } from '../../textes/index.ts';
import { etatDeFacture } from './reglements.ts';
import { ecrireFamilleDeVente } from '../compta/ventes.ts';
import './textes.ts';

// ── Ce qu'on saisit (les nombres arrivent en TEXTE, jamais en nombre à virgule) ─────────────────
export type LigneSaisie = {
  designation: string; description?: string | undefined;
  quantite: string; prixUnitaire: string; tauxTva: string; sansRemise?: boolean | undefined;
  // (1.155.0) La remise de la ligne, en pourcentage (« 10 »), comme `tauxRemise` de la pièce.
  tauxRemise?: string | undefined;
  // (1.155.0) La ligne porte la FODEC (un produit que l'entreprise fabrique) ; le taux est la règle `fodec.taux`.
  fodec?: boolean | undefined;
  // (1.318.0) Ce que la ligne vend (moteur/piece.ts, `nature`) : absente, une prestation de services.
  nature?: NatureVente | undefined;
};
export type BrouillonSaisi = {
  type: TypePiece; tiers: string; datePiece: string; echeance?: string | undefined;
  devise?: string | undefined; cours?: string | undefined; tauxRemise?: string | undefined; tauxRetenue?: string | undefined;
  // (1.390.397, M58) La remise en montant d'un « Total voulu », à la place du taux : le montant, et la base qui l'a donné.
  remiseMontant?: { montant: string; sur: string } | undefined;
  appliquerTimbre?: boolean | undefined; objet?: string | undefined; notes?: string | undefined;
  // La facture qu'un avoir corrige (0012) : seul un avoir en a une.
  corrige?: string | undefined;
  // (1.390.392) Le ticket que redit la facture d'un ticket : elle seule en a un.
  reprend?: string | undefined;
  // Une pièce « prix TTC » (le ticket de caisse et l'avoir de son retour, lot caisse 3) : le prix d'étiquette fait foi.
  prixTtc?: boolean | undefined;
  // (1.275.0, G04) La règle de calcul (0191) : 2 pour une pièce neuve ; 1, celle de la v10, pour la pièce d'avant qu'on refait.
  calcul?: 1 | 2 | undefined;
  lignes: LigneSaisie[];
};
// Les décimales de chaque nombre saisi (01 R3).
export const DECIMALES = { quantite: 3, prix: 6, taux: 4, cours: 6 } as const;

// ── Ce qu'on lit dans la base ───────────────────────────────────────────────────────────────────
export type LignePieceLue = Pick<Selectable<BaseDeDonnees['ventes.ligne']>,
  'rang' | 'designation' | 'description' | 'quantite' | 'prix_unitaire' | 'taux_tva' | 'sans_remise' | 'taux_remise' | 'fodec' | 'nature' | 'ht' | 'tva' | 'ttc'>;
export type PieceLue = {
  id: string; entreprise: string; type: TypePiece; statut: string; tiers: string; date_piece: string; echeance: string | null;
  corrige: string | null; reprend: string | null; prix_ttc: boolean; calcul: number;
  devise: string; cours: bigint | null; taux_remise: bigint; remise: RemiseMontant | null; taux_retenue: bigint; appliquer_timbre: boolean | null;
  objet: string | null; notes: string | null; serie: string | null; numero_texte: string | null; revision: number;
  totaux: Record<string, bigint> | null; tva_par_taux: Record<string, { base: string; tva: string; fodec?: string; marchandises?: string; produits?: string }> | null;
  copie: unknown; empreinte: string | null;
};

const MONTANTS = ['total_ht', 'remise', 'net_ht', 'total_tva', 'timbre', 'timbre_base', 'total_ttc', 'retenue', 'net_a_payer'] as const;

async function lireLignes(tx: Transaction, piece: string): Promise<LignePieceLue[]> {
  return requetes(tx).selectFrom('ventes.ligne')
    .select(['rang', 'designation', 'description', 'quantite', 'prix_unitaire', 'taux_tva', 'sans_remise', 'taux_remise', 'fodec', 'nature', 'ht', 'tva', 'ttc'])
    .where('piece', '=', piece).orderBy('rang').execute();
}

export async function lirePieceBrute(tx: Transaction, entreprise: string, id: string, verrou = false): Promise<PieceLue> {
  const r = await requetes(tx).selectFrom('ventes.piece').selectAll()
    .where('id', '=', id).where('entreprise', '=', entreprise)
    .$if(verrou, (q) => q.forUpdate()).executeTakeFirst();
  if (!r) throw new Introuvable();
  return pieceDeLaLigne(r);
}

// Une ligne de ventes.piece, telle que la base la rend, en pièce lue. La relecture des chaînes (serveur/service/contenus.ts)
// passe par ici aussi : la pièce qu'elle recompare à son empreinte se lit comme celle qu'on a scellée.
export function pieceDeLaLigne(r: Selectable<BaseDeDonnees['ventes.piece']>): PieceLue {
  const id = r.id;
  let totaux: Record<string, bigint> | null = null;
  if (r.statut === 'emise') {
    totaux = {};
    for (const m of MONTANTS) {
      const v = r[m];
      if (v === null) throw new Error(`facture émise sans ${m} : ${id}`);
      totaux[m] = v;
    }
    // La FODEC (1.155.0), seulement quand la pièce en porte : les pièces d'avant se relisent comme on les a scellées.
    if (r.fodec) totaux.fodec = r.fodec;
  }
  return {
    id: r.id, entreprise: r.entreprise, type: r.type as TypePiece, statut: r.statut, tiers: r.tiers, date_piece: r.date_piece, echeance: r.echeance,
    corrige: r.corrige, reprend: r.reprend, prix_ttc: r.prix_ttc, calcul: Number(r.calcul),
    devise: r.devise, cours: r.cours, taux_remise: r.taux_remise, taux_retenue: r.taux_retenue,
    remise: r.remise_montant !== null && r.remise_sur !== null ? { montant: r.remise_montant, sur: r.remise_sur } : null,
    appliquer_timbre: r.appliquer_timbre, objet: r.objet, notes: r.notes, serie: r.serie, numero_texte: r.numero_texte,
    revision: Number(r.revision), totaux,
    tva_par_taux: r.tva_par_taux as PieceLue['tva_par_taux'], copie: r.copie, empreinte: r.empreinte,
  };
}

async function deviseDe(tx: Transaction, code: string): Promise<Devise> {
  const r = await requetes(tx).selectFrom('socle.devise').select(['code', 'decimales']).where('code', '=', code).executeTakeFirst();
  if (!r) throw new Refus('ventes.devise_inconnue', { valeurs: { devise: code } });
  return r;
}

// ── Le brouillon ────────────────────────────────────────────────────────────────────────────────
// La remise en montant se lit aux décimales de la devise de la pièce, comme ses totaux (0297).
async function valeurs(tx: Transaction, b: BrouillonSaisi) {
  const decimales = b.remiseMontant ? (await deviseDe(tx, b.devise ?? 'TND')).decimales : 0;
  return {
    remise_montant: b.remiseMontant ? depuisTexte(b.remiseMontant.montant, decimales) : null,
    remise_sur: b.remiseMontant ? depuisTexte(b.remiseMontant.sur, decimales) : null,
    type: b.type, tiers: b.tiers, date_piece: b.datePiece, echeance: b.echeance ?? null, devise: b.devise ?? 'TND',
    cours: b.cours === undefined ? null : depuisTexte(b.cours, DECIMALES.cours),
    taux_remise: b.tauxRemise === undefined ? 0n : depuisTexte(b.tauxRemise, DECIMALES.taux),
    taux_retenue: b.tauxRetenue === undefined ? 0n : depuisTexte(b.tauxRetenue, DECIMALES.taux),
    appliquer_timbre: b.appliquerTimbre ?? null, objet: b.objet ?? null, notes: b.notes ?? null,
    corrige: b.corrige ?? null, reprend: b.reprend ?? null, prix_ttc: b.prixTtc === true, calcul: b.calcul ?? 2,
  };
}

async function ecrireLignes(tx: Transaction, entreprise: string, piece: string, lignes: LigneSaisie[]) {
  await requetes(tx).insertInto('ventes.ligne').values(lignes.map((l, i) => ({
    piece, entreprise, rang: i + 1, designation: l.designation, description: l.description ?? null,
    quantite: depuisTexte(l.quantite, DECIMALES.quantite), prix_unitaire: depuisTexte(l.prixUnitaire, DECIMALES.prix),
    taux_tva: depuisTexte(l.tauxTva, DECIMALES.taux), sans_remise: l.sansRemise ?? false,
    taux_remise: l.tauxRemise === undefined ? 0n : depuisTexte(l.tauxRemise, DECIMALES.taux),
    fodec: l.fodec === true,
    nature: estNature(l.nature) ? l.nature : null,
  }))).execute();
}

export async function creerBrouillon(tx: Transaction, utilisateur: string, entreprise: string, b: BrouillonSaisi): Promise<string> {
  const { id } = await requetes(tx).insertInto('ventes.piece')
    .values({ entreprise, ...await valeurs(tx, b), cree_par: utilisateur }).returning('id').executeTakeFirstOrThrow();
  await ecrireLignes(tx, entreprise, id, b.lignes);
  await tracer(tx, entreprise, 'ventes.brouillon.creer', { type: 'piece_vente', id }, null, { type: b.type, tiers: b.tiers });
  return id;
}

export async function modifierBrouillon(tx: Transaction, entreprise: string, id: string, revisionVue: number, b: BrouillonSaisi): Promise<number> {
  const p = await lirePieceBrute(tx, entreprise, id, true);
  if (p.statut !== 'brouillon') throw new Refus('ventes.emise_ne_se_modifie_plus');
  if (p.revision !== revisionVue) throw new Perimee();
  const db = requetes(tx), saisi = await valeurs(tx, b);
  await db.updateTable('ventes.piece')
    .set((eb) => ({ ...saisi, revision: eb('revision', '+', 1n), modifie_le: sql<Date>`now()` }))
    .where('id', '=', id).where('entreprise', '=', entreprise).execute();
  await db.deleteFrom('ventes.ligne').where('piece', '=', id).execute();
  await ecrireLignes(tx, entreprise, id, b.lignes);
  await tracer(tx, entreprise, 'ventes.brouillon.modifier', { type: 'piece_vente', id }, { revision: p.revision }, { revision: p.revision + 1 });
  return p.revision + 1;
}

// Seul un brouillon se supprime, et la suppression laisse sa trace (01 R6).
export async function supprimerBrouillon(tx: Transaction, entreprise: string, id: string): Promise<void> {
  const p = await lirePieceBrute(tx, entreprise, id, true);
  if (p.statut !== 'brouillon') throw new Refus('ventes.emise_ne_s_efface_pas');
  await requetes(tx).deleteFrom('ventes.piece').where('id', '=', id).execute();
  await tracer(tx, entreprise, 'ventes.brouillon.supprimer', { type: 'piece_vente', id }, { type: p.type, tiers: p.tiers, date: p.date_piece }, null);
}

// ── Le calcul ───────────────────────────────────────────────────────────────────────────────────
// `timbreManquant` : le timbre s'applique à cette pièce mais aucune règle ne le dit à sa date.
type Calcul = { devise: Devise; totaux: TotauxPiece; timbre: RegleLue | null; timbreManquant: boolean; fodec: RegleLue | null };

// Le calcul d'un brouillon, avec les règles valables à SA date (01 R11). Le timbre inconnu à cette
// date se dit « non renseigné » : il n'est jamais inventé (R12).
// (1.390.392) `ticket` : un ticket de caisse a son propre tarif (`timbre.ticket`), et seulement si l'entreprise l'a allumé ; inconnu,
// il vaut zéro et la vente se fait.
async function calculer(tx: Transaction, p: PieceLue, lignes: LignePieceLue[], ticket = false, imprime?: RegleLue): Promise<Calcul> {
  const devise = await deviseDe(tx, p.devise);
  const piece: Piece = {
    type: p.type, devise, cours: p.cours ?? undefined, tauxRemise: p.taux_remise, tauxRetenue: p.taux_retenue,
    ...(p.appliquer_timbre === null ? {} : { appliquerTimbre: p.appliquer_timbre }),
    ...(p.prix_ttc ? { prixTtc: true } : {}),
    ...(p.remise ? { remiseMontant: p.remise } : {}),
    ...(p.calcul === 2 ? { calcul: 2 as const } : {}),
    timbre: 0n,
    lignes: lignes.map((l) => ({ quantite: l.quantite, prixUnitaire: l.prix_unitaire, tauxTva: l.taux_tva, ...(l.sans_remise ? { sansRemise: true } : {}),
      ...(l.taux_remise ? { tauxRemise: l.taux_remise } : {}), ...(l.fodec ? { fodec: true } : {}),
      ...(estNature(l.nature) ? { nature: l.nature } : {}) })),
  };
  const applique = timbreApplique(piece);
  const timbre = !applique ? null : imprime ? imprime : ticket ? await regle(tx, p.entreprise, 'timbre.ticket', p.date_piece)
    : (p.reprend ? await timbreDeFactureSurLeTicket(tx, p.entreprise, p.reprend) : null) ?? await regle(tx, p.entreprise, 'timbre.facture', p.date_piece);
  if (timbre) piece.timbre = BigInt(timbre.valeur as string | number);
  // (1.155.0) Le seuil de la retenue, à la date de la pièce ; inconnu, il n'y a pas de seuil (la règle qui ne fait rien).
  // (1.356.6) Un avoir suit la retenue de la facture qu'il corrige : si elle en porte une, le seuil ne s'applique pas à lui
  // (un avoir partiel « sous le seuil » ne reprenait rien de la retenue de sa facture). Elle n'en porte pas : le seuil, comme
  // pour elle — un avoir plus petit que sa facture reste dessous.
  if (piece.tauxRetenue) {
    const corrigee = p.type === 'avoir' && p.corrige ? await lirePieceBrute(tx, p.entreprise, p.corrige) : null;
    const suitSaFacture = !!(corrigee && corrigee.totaux && (corrigee.totaux.retenue ?? 0n) > 0n);
    const seuil = suitSaFacture ? null : await regle(tx, p.entreprise, 'retenue.seuil', p.date_piece);
    if (seuil) piece.seuilRetenue = BigInt(seuil.valeur as string | number);
  }
  // (1.155.0) Le taux de la FODEC, à la date de la pièce, quand une ligne la porte ; inconnu, la FODEC vaut zéro (la règle
  // qui ne fait rien : jamais un taux inventé). Une pièce « prix TTC » n'en porte pas (moteur/piece.ts).
  const fodec = !p.prix_ttc && lignes.some((l) => l.fodec) ? await regle(tx, p.entreprise, 'fodec.taux', p.date_piece) : null;
  if (fodec) piece.tauxFodec = BigInt(fodec.valeur as string | number);
  return { devise, totaux: calculerPiece(piece), timbre, timbreManquant: applique && !timbre && !ticket, fodec };
}

// (1.390.392) Avant la règle `timbre.ticket`, le réglage de la caisse posait sur le ticket le tarif d'une FACTURE. Le client l'a déjà
// payé : la facture de ce ticket-là le reprend, et rien de plus ne s'encaisse. On lit la règle qui a servi, jamais « timbre > 0 »
// (celui d'un ticket ne remplace pas celui de la facture : les deux se cumulent, note commune 15/2022).
export async function timbreDeFactureSurLeTicket(tx: Transaction, entreprise: string, ticket: string): Promise<RegleLue | null> {
  const p = await lirePieceBrute(tx, entreprise, ticket);
  const r = (p.copie as { regles?: { timbre?: (Omit<RegleLue, 'source'> & { code?: string }) | null } } | null)?.regles?.timbre;
  return r && !r.code && (p.totaux?.timbre_base ?? 0n) > 0n ? { valeur: r.valeur, origine: r.origine, regle: r.regle, source: '' } : null;
}

// La part de FODEC d'un taux (1.155.0), et celles des marchandises et des produits fabriqués (1.318.0), seulement quand il
// en porte : le JSON des pièces d'avant ne change pas.
const tvaParTauxJson = (t: TotauxPiece) => Object.fromEntries([...t.tvaParTaux.entries()].map(([taux, v]) => [taux.toString(),
  { base: v.base.toString(), tva: v.tva.toString(), ...(v.fodec ? { fodec: v.fodec.toString() } : {}),
    ...(v.marchandises ? { marchandises: v.marchandises.toString() } : {}), ...(v.produits ? { produits: v.produits.toString() } : {}) }]));
const estNature = (n: unknown): n is NatureVente => typeof n === 'string' && (NATURES_VENTE as readonly string[]).includes(n);

// Ce que la chaîne scelle : la pièce telle qu'émise, avec ses lignes et sa copie figée. La MÊME
// fonction sert à l'émission et au contrôle (relire), pour que les deux chemins donnent un chiffre.
export function contenuScelle(p: PieceLue, lignes: LignePieceLue[]) {
  return {
    id: p.id, entreprise: p.entreprise, type: p.type, numero: p.numero_texte, serie: p.serie,
    date: p.date_piece, echeance: p.echeance, tiers: p.tiers, devise: p.devise, cours: p.cours,
    tauxRemise: p.taux_remise, tauxRetenue: p.taux_retenue, appliquerTimbre: p.appliquer_timbre,
    lignes: lignes.map((l) => ({
      rang: l.rang, designation: l.designation, description: l.description, quantite: l.quantite, prixUnitaire: l.prix_unitaire,
      tauxTva: l.taux_tva, sansRemise: l.sans_remise, ht: l.ht, tva: l.tva, ttc: l.ttc,
      // La remise de la ligne (1.155.0), quand elle existe : l'empreinte des lignes d'avant ne change pas.
      ...(l.taux_remise ? { tauxRemise: l.taux_remise } : {}),
      ...(l.fodec ? { fodec: true } : {}),
      // (1.318.0) Sa nature, quand la ligne en a une : l'empreinte des lignes d'avant ne change pas.
      ...(l.nature ? { nature: l.nature } : {}),
    })),
    totaux: p.totaux, tvaParTaux: p.tva_par_taux, copie: p.copie,
    // La facture qu'un avoir corrige, scellée avec lui. Pour un avoir seulement : l'empreinte des
    // factures déjà émises ne change pas.
    ...(p.type === 'avoir' ? { corrige: p.corrige } : {}),
    // (1.390.392) Le ticket que redit la facture d'un ticket.
    ...(p.reprend ? { reprend: p.reprend } : {}),
    // Sa façon de se calculer (lot caisse 3), pour une pièce « prix TTC » seulement : l'empreinte des autres ne change pas.
    ...(p.prix_ttc ? { prixTtc: true } : {}),
    // (1.275.0, G04) La règle de calcul, pour une pièce en règle 2 seulement : l'empreinte des pièces d'avant ne change pas.
    ...(p.calcul === 2 ? { calcul: 2 } : {}),
    // (1.390.397, M58) La remise en montant, quand il y en a une : l'empreinte des pièces d'avant ne change pas.
    ...(p.remise ? { remiseMontant: p.remise } : {}),
  };
}

// Pour le contrôle de la chaîne (serveur/journal.ts, `controler`) : la pièce relue telle qu'elle est.
export async function relirePourChaine(tx: Transaction, entreprise: string, id: string) {
  try {
    const p = await lirePieceBrute(tx, entreprise, id);
    return contenuScelle(p, await lireLignes(tx, id));
  } catch (e) {
    if (e instanceof Introuvable) return null;
    throw e;
  }
}

// ── L'émission ──────────────────────────────────────────────────────────────────────────────────
// `serieVoulue` : la série où numéroter (celle de la v10, « FAC ») ; sans elle, la première série légale.
// (1.390.392) `options` : un ticket de caisse prend son timbre à lui (`timbreDuTicket`) ; la facture d'un ticket au nom d'un particulier
// sans fiche scelle le nom et l'adresse tapés (`client`) ; `copie`, ce que la pièce scelle en plus (le ticket, sa facture).
// (1.390.397) `timbreImprime` : la règle du timbre qu'un ticket déjà imprimé porte, quand celle du jour n'est plus la sienne.
type OptionsEmission = { timbreDuTicket?: boolean; timbreImprime?: RegleLue | undefined; client?: { raisonSociale: string; identifiant: string | null; typeIdentifiant: string | null; adresse: string | null; pays: string }; copie?: Record<string, unknown> };
export async function emettre(tx: Transaction, utilisateur: string, entreprise: string, id: string, serieVoulue?: string, options: OptionsEmission = {}) {
  const db = requetes(tx);
  // 1. Les contrôles, tous, avant de prendre quoi que ce soit.
  const p = await lirePieceBrute(tx, entreprise, id, true);
  if (p.statut !== 'brouillon') throw new Refus('ventes.deja_emise');
  if (p.type !== 'facture' && p.type !== 'avoir' && p.type !== 'facture_ticket') throw new Refus('ventes.seule_facture');
  // Un avoir corrige une facture émise de son client, dans sa devise (01 § 7).
  if (p.type === 'avoir') {
    if (!p.corrige) throw new Refus('ventes.avoir_sans_facture');
    const f = await lirePieceBrute(tx, entreprise, p.corrige);
    if (f.statut !== 'emise') throw new Refus('ventes.avoir_facture_non_emise');
    if (f.tiers !== p.tiers) throw new Refus('ventes.avoir_autre_client');
    if (f.devise !== p.devise) throw new Refus('ventes.avoir_autre_devise', { valeurs: { devise: f.devise } });
  }
  const lignes = await lireLignes(tx, id);
  if (!lignes.length) throw new Refus('ventes.sans_ligne');
  // (1.390.90, revue du 30/11, BACK-1) Un taux qui n'existe pas ne se scelle pas : contrôlé avant le numéro.
  const enPourcent = (x: bigint) => `${versTexte(x, DECIMALES.taux).replace(/\.?0+$/, '').replace('.', ',')} %`;
  const inconnue = lignes.find((l) => !TAUX_TVA_ADMIS.includes(l.taux_tva));
  if (inconnue) {
    throw new Refus('ventes.taux_tva_inconnu', { valeurs: { taux: enPourcent(inconnue.taux_tva), ligne: inconnue.designation, admis: TAUX_TVA_ADMIS.map(enPourcent).join(', ') } });
  }
  if (p.taux_retenue > TAUX_RETENUE_MAX) throw new Refus('ventes.taux_retenue_inconnu', { valeurs: { taux: enPourcent(p.taux_retenue), max: enPourcent(TAUX_RETENUE_MAX) } });
  const calcul = await calculer(tx, p, lignes, options.timbreDuTicket === true, options.timbreImprime);
  const t = calcul.totaux;
  // Un montant négatif ne se scelle pas (1.80.0, recette du 20/10/2026) : un avoir de « −16,660 DT » — la ligne de l'acompte
  // déduit plus que la ligne corrigée — AUGMENTAIT la dette du client sous le nom d'un avoir ; une facture négative est un
  // avoir mal nommé. Un avoir nul ne corrige rien. Hors timbre : le dinar du timbre masquait une petite facture négative.
  // Contrôlé avant le numéro : rien n'est pris.
  const horsTimbre = t.netHT + t.fodec + t.totalTVA;
  // Un montant s'écrit dans un refus comme à l'écran : « −119,000 », pas « -119.000 » (revue du 30/11, BACK-4).
  const enFr = (x: bigint) => versTexte(x, calcul.devise.decimales).replace('-', '−').replace('.', ',');
  if (horsTimbre < 0n) {
    throw new Refus(p.type === 'avoir' ? 'ventes.avoir_negatif' : 'ventes.facture_negative', { valeurs: { montant: enFr(horsTimbre) } });
  }
  // (1.390.95, revue du 30/11, BACK-7) Une pièce sans montant ne s'émet pas : une facture « à zéro » s'émettait pour son seul
  // timbre (net 1,000), et sans timbre le refus parlait d'« écriture à deux lignes ».
  if (horsTimbre === 0n) throw new Refus(p.type === 'avoir' ? 'ventes.avoir_negatif' : 'ventes.facture_nulle', { valeurs: { montant: enFr(horsTimbre) } });
  // (1.390.95, revue du 30/11, BACK-5) Un avoir ne rend pas plus que la facture n'a vendu, moins ce que ses avoirs déjà
  // émis ont rendu (hors timbre, des deux côtés) : un avoir de 35,700 sur une facture de 12,900 s'émettait, et la facture
  // passait « annulée » avec un reste de −22,800. Rendre un trop-perçu est un remboursement, pas un avoir.
  if (p.type === 'avoir' && p.corrige) {
    const f = await lirePieceBrute(tx, entreprise, p.corrige);
    const vendu = (f.totaux?.total_ttc ?? 0n) - (f.totaux?.timbre ?? 0n);
    const deja = await db.selectFrom('ventes.piece').select(['total_ttc', 'timbre']).where('entreprise', '=', entreprise)
      .where('corrige', '=', p.corrige).where('type', '=', 'avoir').where('statut', '=', 'emise').execute();
    const rendu = deja.reduce((s, x) => s + (x.total_ttc ?? 0n) - (x.timbre ?? 0n), 0n);
    if (horsTimbre > vendu - rendu) {
      throw new Refus('ventes.avoir_trop_grand', { valeurs: { montant: enFr(horsTimbre), facture: f.numero_texte ?? '', reste: enFr(vendu - rendu) } });
    }
  }
  if (calcul.timbreManquant) {
    // Le jour comme on l'écrit (« 05/10/2026 »), pas comme la base le range.
    throw new Refus('ventes.timbre_manquant', { valeurs: { date: p.date_piece.split('-').reverse().join('/') } });
  }
  // Chaque pièce se numérote dans une série de SON type : un avoir ne prend jamais un numéro de facture. Sans série
  // voulue, jamais celle des tickets (brique 115) : une facture ne prend pas un numéro de ticket. La facture d'un ticket est une
  // facture : elle prend son numéro à leur suite.
  const serie = (await db.selectFrom('socle.serie').select('id')
    .where('entreprise', '=', entreprise).where('type', '=', p.type === 'facture_ticket' ? 'facture' : p.type).where('legale', '=', true).where('active', '=', true)
    .$if(serieVoulue !== undefined, (q) => q.where('id', '=', serieVoulue ?? ''))
    .$if(serieVoulue === undefined, (q) => q.where('prefixe', '!~', '^TIC'))
    .orderBy('cree_le').limit(1).executeTakeFirst())?.id;
  if (!serie) throw new Refus('ventes.sans_serie', { bouton: 'socle.reglages_fiscaux.modifier' });
  const societe = await db.selectFrom('socle.entreprise').select(['raison_sociale', 'matricule_fiscal']).where('id', '=', entreprise).executeTakeFirstOrThrow();
  const client = await db.selectFrom('socle.tiers').select(['raison_sociale', 'identifiant', 'type_identifiant', 'adresse', 'pays'])
    .where('id', '=', p.tiers).executeTakeFirstOrThrow();

  // Ce que doit la facture qu'un avoir corrige, avant lui : s'il la solde, c'est annoncé (brique 128).
  const avantAvoir = p.type === 'avoir' && p.corrige ? await resteAvant(tx, entreprise, p.corrige) : null;
  // 2. Le numéro, les montants, la copie figée, le maillon.
  const numero = await prendreNumero(tx, serie, p.date_piece);
  const copie = {
    societe: { raisonSociale: societe.raison_sociale, matriculeFiscal: societe.matricule_fiscal },
    client: options.client ?? { raisonSociale: client.raison_sociale, identifiant: client.identifiant, typeIdentifiant: client.type_identifiant, adresse: client.adresse, pays: client.pays },
    ...options.copie,
    regles: { timbre: calcul.timbre ? { regle: calcul.timbre.regle, valeur: calcul.timbre.valeur, origine: calcul.timbre.origine, ...(options.timbreDuTicket ? { code: 'timbre.ticket' } : {}) } : null,
      // La règle de la FODEC qui a servi (1.155.0), seulement quand la pièce en porte.
      ...(t.fodec && calcul.fodec ? { fodec: { regle: calcul.fodec.regle, valeur: calcul.fodec.valeur, origine: calcul.fodec.origine } } : {}) },
  };
  for (const [i, l] of t.lignes.entries()) {
    await db.updateTable('ventes.ligne').set({ ht: l.ht, tva: l.tva, ttc: l.ttc }).where('piece', '=', id).where('rang', '=', i + 1).execute();
  }
  const emise: PieceLue = {
    ...p, statut: 'emise', serie, numero_texte: numero.texte,
    totaux: {
      total_ht: t.totalHT, remise: t.remise, net_ht: t.netHT, total_tva: t.totalTVA, timbre: t.timbre, timbre_base: t.timbreBase,
      total_ttc: t.totalTTC, retenue: t.retenue, net_a_payer: t.netAPayer,
      ...(t.fodec ? { fodec: t.fodec } : {}),
    },
    tva_par_taux: tvaParTauxJson(t), copie,
  };
  const lignesEmises = lignes.map((l, i) => ({ ...l, ht: t.lignes[i]?.ht ?? null, tva: t.lignes[i]?.tva ?? null, ttc: t.lignes[i]?.ttc ?? null }));
  const maillon = await sceller(tx, entreprise, `serie:${serie}`, { type: 'piece_vente', id }, contenuScelle(emise, lignesEmises));
  await db.updateTable('ventes.piece').set({
    statut: 'emise', serie, numero: BigInt(numero.numero), numero_texte: numero.texte,
    total_ht: t.totalHT, remise: t.remise, net_ht: t.netHT, total_tva: t.totalTVA, timbre: t.timbre, timbre_base: t.timbreBase,
    total_ttc: t.totalTTC, retenue: t.retenue, net_a_payer: t.netAPayer, fodec: t.fodec ? t.fodec : null,
    tva_par_taux: JSON.stringify(emise.tva_par_taux), copie: JSON.stringify(copie), chaine_rang: BigInt(maillon.rang), empreinte: maillon.empreinte,
    emise_le: sql<Date>`now()`, emise_par: utilisateur, modifie_le: sql<Date>`now()`,
  }).where('id', '=', id).where('entreprise', '=', entreprise).execute();
  await tracer(tx, entreprise, `ventes.${p.type === 'facture_ticket' ? 'facture' : p.type}.emettre`, { type: 'piece_vente', id }, null, { numero: numero.texte, netAPayer: t.netAPayer });
  // L'avis aux adresses abonnées naît dans la MÊME transaction : une émission qui échoue n'annonce
  // rien, une facture émise est toujours annoncée (14 § 2.5). L'argent en texte décimal, jamais en
  // nombre à virgule. L'avoir n'a pas encore son événement (docs/avoirs-reglements.md, D5).
  const d = calcul.devise.decimales;
  if (p.type === 'facture') {
    await emettreAvis(tx, entreprise, 'facture.emise', {
      id, numero: numero.texte, datePiece: p.date_piece, client: { id: p.tiers, raisonSociale: client.raison_sociale },
      devise: calcul.devise.code, totalHT: versTexte(t.netHT, d), totalTVA: versTexte(t.totalTVA, d), totalTTC: versTexte(t.totalTTC, d),
      retenue: versTexte(t.retenue, d), netAPayer: versTexte(t.netAPayer, d),
    });
  }
  if (avantAvoir !== null && p.corrige) await annoncerReglements(tx, entreprise, p.corrige, avantAvoir, [], { par: 'avoir', date: p.date_piece });
  // Ses écritures (brique 32) : la famille de la facture se réécrit, dans la même transaction. (1.390.392) La facture d'un ticket n'a
  // que son timbre à écrire, avec son encaissement (serveur/compta/facture-ticket.ts) : ni avis, ni écriture de vente ici.
  if (p.type !== 'facture_ticket') await ecrireFamilleDeVente(tx, entreprise, p.type === 'avoir' ? (p.corrige ?? id) : id);
  return { numero: numero.texte, totaux: t, devise: calcul.devise, empreinte: maillon.empreinte };
}

// ── La lecture (pour l'API) ─────────────────────────────────────────────────────────────────────
// Une pièce émise se lit telle qu'elle a été émise (R7) : jamais recalculée. Un brouillon se calcule
// à la volée, avec les règles de sa date.
export async function lirePiece(tx: Transaction, entreprise: string, id: string) {
  const p = await lirePieceBrute(tx, entreprise, id);
  const lignes = await lireLignes(tx, id);
  const devise = await deviseDe(tx, p.devise);
  const m = (v: bigint | null) => (v === null ? null : versTexte(v, devise.decimales));
  let totaux: Record<string, string | null>;
  let tvaParTaux: { taux: string; base: string | null; tva: string | null }[];
  let lignesSortie = lignes;
  let timbreNonRenseigne = false;
  if (p.totaux && p.tva_par_taux) {
    totaux = Object.fromEntries(Object.entries(p.totaux).map(([k, v]) => [k, k === 'timbre_base' ? versTexte(v, 3) : m(v)]));
    tvaParTaux = Object.entries(p.tva_par_taux).map(([taux, v]) => ({ taux: versTexte(BigInt(taux), DECIMALES.taux), base: m(BigInt(v.base)), tva: m(BigInt(v.tva)) }));
  } else {
    const c = await calculer(tx, p, lignes);
    const t = c.totaux;
    timbreNonRenseigne = c.timbreManquant;
    totaux = {
      total_ht: m(t.totalHT), remise: m(t.remise), net_ht: m(t.netHT), total_tva: m(t.totalTVA), timbre: m(t.timbre),
      timbre_base: versTexte(t.timbreBase, 3), total_ttc: m(t.totalTTC), retenue: m(t.retenue), net_a_payer: m(t.netAPayer),
      ...(t.fodec ? { fodec: m(t.fodec) } : {}),
    };
    tvaParTaux = [...t.tvaParTaux.entries()].map(([taux, v]) => ({ taux: versTexte(taux, DECIMALES.taux), base: m(v.base), tva: m(v.tva) }));
    lignesSortie = lignes.map((l, i) => ({ ...l, ht: t.lignes[i]?.ht ?? null, tva: t.lignes[i]?.tva ?? null, ttc: t.lignes[i]?.ttc ?? null }));
  }
  // Pour l'affichage : le symbole de la devise, et le nom du client (celui de la copie figée pour
  // une pièce émise, R7 ; celui de sa fiche pour un brouillon).
  const db = requetes(tx);
  const fiche = await db.selectFrom('socle.tiers').select('raison_sociale').where('id', '=', p.tiers).executeTakeFirstOrThrow();
  const { symbole } = await db.selectFrom('socle.devise').select('symbole').where('code', '=', p.devise).executeTakeFirstOrThrow();
  const figee = (p.copie as { client?: { raisonSociale?: string } } | null)?.client?.raisonSociale;
  return {
    id: p.id, type: p.type, statut: p.statut, numero: p.numero_texte, tiers: p.tiers, datePiece: p.date_piece, echeance: p.echeance,
    client: figee ?? fiche.raison_sociale,
    devise: p.devise, deviseSymbole: symbole, cours: p.cours === null ? null : versTexte(p.cours, DECIMALES.cours),
    tauxRemise: versTexte(p.taux_remise, DECIMALES.taux), tauxRetenue: versTexte(p.taux_retenue, DECIMALES.taux),
    appliquerTimbre: p.appliquer_timbre, objet: p.objet, notes: p.notes, revision: p.revision, empreinte: p.empreinte,
    // Ce qui a servi à la calculer, figé à l'émission (R7) ; rien pour un brouillon.
    copie: p.copie ?? null,
    lignes: lignesSortie.map((l) => ({
      rang: l.rang, designation: l.designation, description: l.description,
      quantite: versTexte(l.quantite, DECIMALES.quantite), prixUnitaire: versTexte(l.prix_unitaire, DECIMALES.prix),
      tauxTva: versTexte(l.taux_tva, DECIMALES.taux), sansRemise: l.sans_remise, ht: m(l.ht), tva: m(l.tva), ttc: m(l.ttc),
      ...(l.fodec ? { fodec: true } : {}),
    })),
    totaux, tvaParTaux,
    ...(timbreNonRenseigne ? { avertissement: motif('ventes.avertissement_timbre') } : {}),
    // Un avoir : la facture qu'il corrige. Une facture émise : ce qu'elle doit encore, son statut, ses
    // règlements et la retenue née de chacun, ses avoirs (déduits à chaque lecture, R8).
    ...(p.corrige ? { corrige: p.corrige } : {}),
    ...(p.type === 'facture' && p.statut === 'emise' ? { suivi: await etatDeFacture(tx, entreprise, p, devise.decimales) } : {}),
  };
}
