// L'espace client (brique 77 ; docs/espace-client.md ; 14 § 2.1) : ce que le client d'une entreprise
// voit par son lien. La base choisit les pièces (0046, `ventes.espace` : ses factures et avoirs émis,
// jamais un brouillon ni le client d'à côté) ; ici, on dit ce qu'il en doit (la même fonction que la
// liste des ventes : un seul chiffre) et on ne laisse partir que ce qu'une pièce imprime.
//
// Ce qui part vers le client, compté et décidé (30/09/2026, par délégation) : des LISTES FERMÉES, tirées
// de ce que lit le gabarit d'impression de la v10 (`documentHtml`) pour une facture ou un avoir. Un champ
// ajouté demain à une pièce, une fiche société ou une fiche client reste dans l'entreprise tant qu'il
// n'est pas ajouté ici. Restent donc dans l'entreprise, entre autres : le prix de revient et l'article
// d'une ligne, les paiements (seul leur total compte, et le serveur le calcule), les e-mails envoyés,
// les relances, les pièces jointes, l'affaire, la caisse ; l'adresse du comptable, l'objectif de chiffre
// d'affaires et les réglages de l'application ; les notes et le plafond de crédit d'un client.

import { versTexte } from '../../moteur/argent.ts';
import { soldeFacture, statutFacture } from '../../moteur/reglements.ts';
import { enTantQue } from '../base.ts';
import type { Contexte } from '../connexion.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { ETATS_MODULE, etatServeur, moduleUtilisable, type EtatModule } from '../modules-pilotes.ts';

export const CHAMPS_SOCIETE = [
  'name', 'matricule', 'rc', 'capital', 'address', 'phone', 'email', 'website', 'rib', 'bic', 'bank', 'logo', 'footer', 'tagline',
  'stampImage', 'signatureImage', 'poseCachet', 'stampFee', 'primaryColor', 'accentColor', 'currency', 'defaultLang', 'paymentTerms', 'paymentTermsEn',
  'activity', 'taxRegime',
  // Les conditions d'un devis (« Pour accepter ce devis… ») : il les imprime (le devis par son lien, 06/10/2026).
  'quoteTerms', 'quoteTermsEn',
  // (1.390.388, Y6-b) L'allure choisie dans « Factures et devis » : le modèle, l'écriture, la place du logo, la colonne des
  // remises. Sans elles, le client lisait la même pièce dans une autre mise en page que celle reçue en PDF.
  'modeleFacture', 'policeFacture', 'logoPosition', 'logoPorteNom', 'masquerColonneRemise',
  // Le slogan et le pied d'une pièce en anglais (Y8).
  'taglineEn', 'footerEn',
  // (1.390.392) La mention du timbre payé sur déclaration : la forme juridique la décide, l'autorisation s'imprime avec elle.
  'formeJuridique', 'autorisationTimbre',
] as const;
// La devise du client ne s'imprime pas : elle choisit le mot devant son numéro (« N° fiscal » d'un client étranger).
export const CHAMPS_CLIENT = ['name', 'matricule', 'address', 'city', 'country', 'email', 'phone', 'contact', 'currency'] as const;
export const CHAMPS_PIECE = [
  'type', 'number', 'date', 'dueDate', 'status', 'lang', 'currency', 'exchangeRate', 'subject', 'reference', 'notes',
  'deposit', 'settles', 'fromQuoteNumber', 'creditOfNumber', 'creditReason', 'regimeTva', 'exonerationRS',
  'discountRate', 'applyStamp', 'stampFee', 'withholdingRate', 'lines', 'ttn',
  // (1.390.388, Y9-c) La règle d'arrondi de la pièce (`calcul`), sans quoi l'espace retrouvait un autre total au millime ; et
  // les bons de livraison qu'elle regroupe (leurs numéros).
  'calcul', 'bonsLivraison',
  // (1.273.0, audit du 04/11/2026, G03) Ce qui sert au calcul depuis le lot facture (1.155.0) : sans eux, l'espace
  // recalculait la pièce sans sa FODEC, ses prix TTC, son export ni son seuil de retenue, et imprimait un autre total.
  // Un champ que `computeTotals` ou le gabarit apprend à lire s'ajoute ici : tests/v10/espace-client.test.ts le vérifie.
  'fodecRate', 'prixTtc', 'export', 'seuilRetenue',
  // (1.390.397, M58) La remise en montant d'un « Total voulu », et la base qui l'a donnée.
  'discountAmount', 'discountOn',
  // (1.390.392, Y28) L'identité figée à l'émission : les mêmes champs que les deux fiches, réduits par les mêmes listes.
  'identite',
  // (1.390.396) L'avoir d'un ticket facturé cite sa facture, et porte son client.
  'factureDuTicket',
  // (1.390.412) L'adresse de livraison choisie sur la pièce ; les autres adresses de sa fiche ne partent pas.
  'livraisonA',
] as const;
// La remise d'une ligne (`discount`), sa FODEC (`fodec`), et les titres de section (`kind`) : au calcul aussi. `ligneTicket` :
// l'avoir d'un ticket (un client en compte le reçoit) dit « ticket », et ne porte pas la mention du timbre. `deduction` (1.390.490) : le titre des
// acomptes déjà facturés d'une facture de solde ; sans lui, son sous-total se lisait zéro chez le client.
export const CHAMPS_LIGNE = ['label', 'description', 'qty', 'unit', 'unitPrice', 'vatRate', 'noDiscount', 'discount', 'fodec', 'kind', 'ligneTicket', 'deduction'] as const;
// Ce qu'une pièce imprime de l'acompte, du solde d'un devis, de l'exonération de retenue figée, et de la
// facture électronique acceptée par la TTN (sa référence et le contenu de son code QR, brique 83).
export const SOUS_CHAMPS = { deposit: ['percent', 'montant', 'quoteNumber'], settles: ['quoteNumber'], exonerationRS: ['numero', 'au'], ttn: ['reference', 'qr'], livraisonA: ['nom', 'adresse', 'ville', 'contact', 'telephone'] } as const;

type Objet = Record<string, unknown>;
const objet = (o: unknown): o is Objet => !!o && typeof o === 'object' && !Array.isArray(o);
const garder = (o: unknown, champs: readonly string[]): Objet => {
  const source = objet(o) ? o : {};
  return Object.fromEntries(champs.filter((k) => k in source).map((k) => [k, source[k]]));
};
export const nettoyerSociete = (societe: unknown) => garder(societe, CHAMPS_SOCIETE);
export const nettoyerClient = (client: unknown) => garder(client, CHAMPS_CLIENT);
// Une pièce, réduite à ce qu'elle imprime. Un sous-objet vide ou absent (une exonération figée à
// « aucune ») garde sa valeur : le gabarit la lit comme telle.
export function nettoyerPiece(document: unknown): Objet {
  const d = garder(document, CHAMPS_PIECE);
  for (const [cle, champs] of Object.entries(SOUS_CHAMPS)) if (objet(d[cle])) d[cle] = garder(d[cle], champs);
  if (objet(d.identite)) {
    const { entiere, societe, client } = d.identite;
    d.identite = { ...(entiere === true ? { entiere } : {}), ...(objet(societe) ? { societe: nettoyerSociete(societe) } : {}), ...(objet(client) ? { client: garder(client, [...CHAMPS_CLIENT, 'adresseFigee']) } : {}) };
  }
  if (objet(d.factureDuTicket)) d.factureDuTicket = { ...garder(d.factureDuTicket, ['number', 'date']), ...(objet(d.factureDuTicket.client) ? { client: nettoyerClient(d.factureDuTicket.client) } : {}) };
  // (1.390.397) Une facture qui vient d'un contrat le dit, sans dire lequel : en anglais, le mois qu'il y écrit se traduit ici
  // comme sur le PDF (« Maintenance — January 2026 »).
  if (objet(document) && document.recurringId) d.contrat = true;
  if (Array.isArray(d.lines)) d.lines = d.lines.map((l) => garder(l, CHAMPS_LIGNE));
  if (Array.isArray(d.bonsLivraison)) d.bonsLivraison = d.bonsLivraison.map((b) => garder(b, ['number']));
  return d;
}

export type PieceLue = {
  id: string; type: 'facture' | 'avoir'; numero: string; date: string; echeance: string | null; devise: string; decimales: number;
  net: string; avoirs: string[]; reglements: string[]; ecarts?: string[]; document: unknown;
};
type DevisLu = { id: string; numero: string | null; document: unknown };
type Lu = { lien: 'piece' | 'compte'; entreprise: unknown; client: unknown; paiement: boolean; pieces: PieceLue[]; devis: DevisLu[] };

// L'état d'un devis tel que le client le lit : la règle de la v10 (`effectiveStatus`) — un devis envoyé dont la
// date de validité est passée sans réponse est expiré.
export function etatDevis(document: unknown, aujourdhui: string): 'en_attente' | 'expire' | 'accepte' | 'refuse' {
  const d = objet(document) ? document : {};
  if (d.status === 'accepté') return 'accepte';
  if (d.status === 'refusé') return 'refuse';
  return typeof d.dueDate === 'string' && d.dueDate !== '' && d.dueDate < aujourdhui ? 'expire' : 'en_attente';
}

// « Payer en ligne » (brique 78) : une facture qui doit encore, en dinars, chez une entreprise qui l'accepte.
// UNE définition : l'espace du client, et la phrase du lien qu'un envoi lui porte (brique 79).
export function payableEnLigne(type: string, devise: string, reste: bigint | null, paiement: boolean): boolean {
  return type === 'facture' && reste !== null && reste > 0n && devise === 'TND' && paiement;
}

// Ce qu'une facture du lien doit encore : la règle des ventes au serveur, ses écarts d'arrondi compris (1.390.400).
const soldeDuLien = (p: PieceLue) => soldeFacture(BigInt(p.net), p.avoirs.map(BigInt), p.reglements.map(BigInt), false, (p.ecarts ?? []).map(BigInt));

// Une pièce telle que son client la lit : ce qu'elle doit encore (ses avoirs et ses règlements retranchés, la même
// fonction que les ventes au serveur ; un avoir ne se paie pas, il se lit), son état, si elle se règle en ligne, et
// la pièce réduite à ce qu'elle imprime. L'espace client et « Ton abonnement » (14b) la lisent ainsi.
export function vueDePiece(p: PieceLue, paiement: boolean, aujourdhui: string) {
  const net = BigInt(p.net);
  const m = (v: bigint) => versTexte(v, p.decimales);
  const solde = p.type === 'facture' ? soldeDuLien(p) : null;
  // Ce qu'il en a payé (son argent : un écart d'arrondi n'en est pas), et ce que ses avoirs en ont retiré.
  return {
    type: p.type, numero: p.numero, date: p.date, echeance: p.echeance, devise: p.devise, net: m(net),
    paye: solde ? m(solde.paye - (p.ecarts ?? []).reduce((a, x) => a + BigInt(x), 0n)) : null, credite: solde ? m(solde.credite) : null,
    reste: solde ? m(solde.reste) : null, statut: solde ? statutFacture(net, solde, p.echeance ?? undefined, aujourdhui) : null,
    payable: payableEnLigne(p.type, p.devise, solde ? solde.reste : null, paiement),
    document: nettoyerPiece(p.document),
  };
}

// Ce que le lien montre, ou null (lien inconnu ou révoqué). Chaque ouverture est notée (« vue le … »).
export async function vueEspace(ctx: Contexte, jetonEmpreinte: string) {
  const maintenant = (ctx.maintenant ?? (() => new Date()))();
  const lu = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select ventes.espace($1, $2) v', [jetonEmpreinte, maintenant])).rows[0].v as Lu | null);
  if (!lu) return null;
  const aujourdhui = aujourdhuiATunis(maintenant);
  // (1.388.69) Le module « paiement » piloté depuis la console : à venir ou fermé, aucune facture ne se propose en ligne.
  const pose = lu.paiement === true ? await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select ventes.etat_paiement_espace($1) v', [jetonEmpreinte])).rows[0]?.v) : null;
  const paiement = lu.paiement === true && moduleUtilisable(typeof pose === 'string' && (ETATS_MODULE as readonly string[]).includes(pose) ? pose as EtatModule : etatServeur('paiement'));
  const pieces = lu.pieces.map((p) => vueDePiece(p, paiement, aujourdhui));
  // Le total dû, par devise, en entiers (jamais additionné en nombre à virgule). (1.390.400) Ce qu'on lui doit se compte à part :
  // retranché en silence, « Vous devez 14 » ne se retrouvait sur aucune de ses factures.
  const dus = new Map<string, { du: bigint; credit: bigint; decimales: number }>();
  for (const p of lu.pieces) {
    if (p.type !== 'facture') continue;
    const reste = soldeDuLien(p).reste;
    const d = dus.get(p.devise) ?? { du: 0n, credit: 0n, decimales: p.decimales };
    dus.set(p.devise, { du: d.du + (reste > 0n ? reste : 0n), credit: d.credit + (reste < 0n ? -reste : 0n), decimales: d.decimales });
  }
  const totaux = [...dus].map(([devise, d]) => ({ devise, du: versTexte(d.du, d.decimales), credit: versTexte(d.credit, d.decimales) }));
  // Les devis (le devis par son lien) : à part des factures, ils ne comptent jamais dans ce que le client doit.
  const devis = (lu.devis ?? []).map((d) => {
    const doc = objet(d.document) ? d.document : {};
    return { numero: d.numero ?? '', date: typeof doc.date === 'string' ? doc.date : null, validite: typeof doc.dueDate === 'string' && doc.dueDate ? doc.dueDate : null,
      statut: etatDevis(doc, aujourdhui), document: nettoyerPiece(d.document) };
  });
  return { lien: lu.lien, entreprise: nettoyerSociete(lu.entreprise), client: nettoyerClient(lu.client), pieces, devis, totaux };
}
