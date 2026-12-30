// (1.390.344, essai comptable T16/T35) L'encaissement d'une facture d'avant SkanFact, dans les livres du serveur : ceux que
// le cabinet lit. La v10 l'écrit (`journalEntries`, partie « encaissements », par `paymentsJournal`) : la banque ou la caisse
// au débit, le client au crédit, au montant reçu (en dinars), plus la retenue qu'il garde pour l'État (1.390.498). La facture, elle, n'entre dans aucun journal :
// elle est dans le solde repris à l'ouverture. Avant, le serveur n'écrivait rien : le cabinet voyait l'argent arriver à la
// banque sans savoir d'où, et le client restait débiteur dans ses livres. Deux chemins, un chiffre : mêmes comptes, même
// journal, même pièce (le numéro d'origine), même libellé. Chaque facture d'avant est une FAMILLE (D2) : une écriture par
// règlement noté ; un règlement annulé quitte le brouillard, une écriture validée se contre-passe.

import { createHash } from 'node:crypto';
import { requetes, type Transaction } from '../base.ts';
import { aVraimentChange, estJour, estObjet, exact, type ChangementLu } from '../v10/lecture.ts';
import { ecrireFamille, libelle, type EcritureAEcrire } from './ecrire.ts';
import { journalDeCompte, lirePlan, type PlanDuDossier } from './plan.ts';
import { ficheDuTiersV10 } from './tiers-v10.ts';

function identifiant(...parties: string[]): string {
  const h = createHash('sha256').update(parties.join('\u0000')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
export const familleDeLaVenteAvant = (entreprise: string, cle: string) => identifiant(entreprise, 'vente_avant', cle);
const texte = (v: unknown) => (typeof v === 'string' ? v : '');

// Les écritures d'une facture d'avant : une par règlement lisible (un jour, un montant positif). `client` : le nom du client
// (le libellé le dit, comme la v10) ; `fiche` : sa fiche du serveur.
export function ecrituresDeLaVenteAvant(famille: string, v: unknown, p: PlanDuDossier, client: { nom: string; fiche: string | null; code: string }): EcritureAEcrire[] {
  if (!estObjet(v) || !Array.isArray(v.payments)) return [];
  const numero = texte(v.number);
  const compteClient = client.code ? p.plan.clients + client.code : p.plan.clients;
  const out: EcritureAEcrire[] = [];
  for (const r of v.payments) {
    if (!estObjet(r) || !estJour(r.date)) continue;
    const montant = exact(r.amount ?? 0, 3);
    if (montant === null || montant <= 0n) continue;
    const j = journalDeCompte(p, texte(r.accountId) || null, texte(r.method), r.date as string);
    const ref = texte(r.reference).trim();
    const entree = `${libelle('compta.libelle.reglement', { numero, client: client.nom })}${ref ? ` (${ref})` : ''}`.slice(0, 500);
    // La retenue naît quand le client paie : il s'en acquitte aussi, et l'État te la doit.
    const gardee = exact(r.rs ?? 0, 3), rs = gardee !== null && gardee > 0n ? gardee : 0n;
    // Une écriture au brouillard par origine (0015) : chaque règlement est la sienne.
    out.push({ journal: j.journal, date: r.date as string, origineType: 'encaissement_avant', origine: identifiant(famille, texte(r.id) || String(out.length)), piece: numero || null, tiers: client.fiche, libelle: entree,
      lignes: [{ compte: j.compte, libelle: entree, debit: montant, credit: 0n, tauxTva: null }, { compte: compteClient, libelle: entree, debit: 0n, credit: montant + rs, tauxTva: null },
        ...(rs ? [{ compte: p.plan.rsSubie, libelle: libelle('compta.libelle.retenue_subie', { numero }), debit: rs, credit: 0n, tauxTva: null }] : [])] });
  }
  return out;
}

async function ecrireLaVenteAvant(tx: Transaction, entreprise: string, cle: string, contenu: unknown, p: PlanDuDossier) {
  const famille = familleDeLaVenteAvant(entreprise, cle);
  if (!estObjet(contenu) || !Array.isArray(contenu.payments) || !contenu.payments.length) { await ecrireFamille(tx, entreprise, famille, []); return; }
  const ref = texte(contenu.clientId);
  const objet = ref ? await requetes(tx).selectFrom('socle.dossier_v10').select('contenu').where('entreprise', '=', entreprise)
    .where('collection', '=', 'clients').where('cle', '=', ref).executeTakeFirst() : undefined;
  const nom = objet && estObjet(objet.contenu) ? texte(objet.contenu.name) : '';
  const fiche = ref ? await ficheDuTiersV10(tx, entreprise, 'client', ref) : null;
  const code = p.auxiliaires && ref ? p.codesClientsV10?.get(ref) ?? '' : '';
  await ecrireFamille(tx, entreprise, famille, ecrituresDeLaVenteAvant(famille, contenu, p, { nom, fiche, code }));
}

// Ce qu'un envoi change : les factures d'avant touchées (un règlement noté, annulé, la facture retirée).
export async function suivreVentesAvant(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  const touchees = changements.filter((c) => c.collection === 'ventesAvant' && aVraimentChange(c));
  if (!touchees.length) return;
  const p = await lirePlan(tx, entreprise);
  for (const c of touchees) await ecrireLaVenteAvant(tx, entreprise, c.cle, c.apres, p);
}

// Toutes (le plan a changé, ou une reprise).
export async function reecrireLesVentesAvant(tx: Transaction, entreprise: string): Promise<number> {
  const toutes = await requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu']).where('entreprise', '=', entreprise).where('collection', '=', 'ventesAvant').execute();
  if (!toutes.length) return 0;
  const p = await lirePlan(tx, entreprise);
  for (const o of toutes) await ecrireLaVenteAvant(tx, entreprise, o.cle, o.contenu, p);
  return toutes.length;
}
