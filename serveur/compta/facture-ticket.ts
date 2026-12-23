// (1.390.392 ; docs/caisse.md, « La facture d'un ticket ») Les écritures d'une facture tirée d'un ticket. La vente est écrite par son
// ticket, au mois du ticket : ni produit ni TVA ici. Son timbre seul est neuf, dû à la date de la facture : le client au débit, le
// timbre au crédit, puis l'encaissement. Un client exonéré, ou un ticket qui portait déjà ce timbre : rien à écrire. Les comptes, le
// journal et les libellés sont ceux d'une facture (ventes.ts) : l'écran de l'entreprise écrit les mêmes (`journalEntries`).

import { createHash } from 'node:crypto';
import { requetes, type Transaction } from '../base.ts';
import { lirePieceBrute } from '../ventes/pieces.ts';
import { aVraimentChange, estJour, estObjet, exact, type ChangementLu, type Json } from '../v10/lecture.ts';
import { ecrireFamille, libelle, type EcritureAEcrire } from './ecrire.ts';
import { compteClient, journalDeCompte, lirePlan, type PlanDuDossier } from './plan.ts';

function identifiant(...parties: string[]): string {
  const h = createHash('sha256').update(parties.join('\u0000')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
const texte = (v: unknown) => (typeof v === 'string' ? v : '');

async function ecrireLaFactureDuTicket(tx: Transaction, entreprise: string, cle: string, contenu: Json, plan: PlanDuDossier): Promise<void> {
  const id = (await requetes(tx).selectFrom('ventes.piece').select('id').where('entreprise', '=', entreprise).where('ref_v10', '=', cle)
    .where('type', '=', 'facture_ticket').where('statut', '=', 'emise').executeTakeFirst())?.id;
  if (!id) return;
  const f = await lirePieceBrute(tx, entreprise, id);
  const numero = f.numero_texte ?? '';
  const nom = texte((f.copie as { client?: { raisonSociale?: string } } | null)?.client?.raisonSociale);
  const client = compteClient(plan, f.tiers);
  const ecritures: EcritureAEcrire[] = [];
  const paiements = (Array.isArray(contenu.payments) ? contenu.payments : []).filter(estObjet) as Json[];
  // Le timbre à écrire est celui que la facture encaisse : repris du ticket, il est déjà dans l'écriture du ticket.
  const timbre = paiements.length ? f.totaux?.timbre_base ?? 0n : 0n;
  if (timbre > 0n) {
    const entree = libelle('compta.libelle.facture', { numero, client: nom });
    ecritures.push({ journal: 'VT', date: f.date_piece, origineType: 'vente', origine: f.id, piece: numero, tiers: f.tiers, libelle: entree, lignes: [
      { compte: client, libelle: entree, debit: timbre, credit: 0n, tauxTva: null },
      { compte: plan.plan.timbre, libelle: libelle('compta.libelle.timbre', { numero }), debit: 0n, credit: timbre, tauxTva: null }] });
  }
  for (const p of paiements) {
    const montant = exact(p.amount ?? 0, 3);
    if (!estJour(p.date) || montant === null || montant <= 0n) continue;
    const j = journalDeCompte(plan, texte(p.accountId) || null, texte(p.method), p.date as string);
    const entree = libelle('compta.libelle.reglement', { numero, client: nom });
    ecritures.push({ journal: j.journal, date: p.date as string, origineType: 'encaissement', origine: identifiant(f.id, texte(p.id)), piece: numero, tiers: f.tiers, libelle: entree, lignes: [
      { compte: j.compte, libelle: entree, debit: montant, credit: 0n, tauxTva: null }, { compte: client, libelle: entree, debit: 0n, credit: montant, tauxTva: null }] });
  }
  await ecrireFamille(tx, entreprise, f.id, ecritures);
}

export async function suivreFacturesDeTickets(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  const touchees = changements.filter((c) => c.collection === 'facturesDeTickets' && aVraimentChange(c));
  if (!touchees.length) return;
  const plan = await lirePlan(tx, entreprise);
  for (const c of touchees) if (estObjet(c.apres)) await ecrireLaFactureDuTicket(tx, entreprise, c.cle, c.apres, plan);
}

// Toutes (le plan a changé).
export async function reecrireLesFacturesDeTickets(tx: Transaction, entreprise: string): Promise<number> {
  const toutes = await requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu']).where('entreprise', '=', entreprise).where('collection', '=', 'facturesDeTickets').execute();
  if (!toutes.length) return 0;
  const plan = await lirePlan(tx, entreprise);
  for (const o of toutes) if (estObjet(o.contenu)) await ecrireLaFactureDuTicket(tx, entreprise, o.cle, o.contenu, plan);
  return toutes.length;
}
