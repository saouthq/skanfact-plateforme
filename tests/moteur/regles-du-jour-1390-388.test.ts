// Les règles du jour, dans le calcul de l'écran (1.390.388). Le brouillon qu'un contrat prépare, une facture de bons, une
// commande transformée, une proforma : aucune ne passe par l'éditeur, seul endroit qui posait le seuil de la retenue et le
// taux de la FODEC. La liste, l'accueil, le PDF et la prévision de trésorerie disaient 485,806 pour une facture que la fenêtre
// d'émission et le serveur disaient à 500,800. Les montants attendus sont comptés à la main.

import { afterEach, describe, expect, it } from 'vitest';
import { factureDuContrat } from '../../serveur/v10/contrats.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const societe = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1, paymentTermsDays: 30 };
const client = { id: 'c1', name: 'Carthage Textile', withholdingRate: 3 };
const contrat = (prix: number, plus: Obj = {}) => ({ id: 'r1', clientId: 'c1', subject: 'Maintenance — {mois}', withholdingRate: 3, every: 'month', day: 1,
  lines: [{ label: 'Maintenance Sérénité', qty: 1, unit: 'mois', unitPrice: prix, vatRate: 19 }], ...plus });
const brouillon = (prix: number, plus: Obj = {}) => C.buildRecurringInvoice(contrat(prix, plus), '2029-04-01', societe, client);
const total = (d: Obj) => { const t = C.computeTotals(d, societe); return [t.withholding, t.netToPay]; };

// L'état est celui du module : il se remet à zéro (comme sur le serveur, qui ne le pose jamais).
afterEach(() => C.poserReglesDuJour({}));

describe('(1.390.388, Y9) les règles du jour comptent pour ce qui n\'est pas encore émis', () => {
  it('le brouillon d\'un contrat sous le seuil ne retient rien ; au-dessus, il retient', () => {
    // 420 × 1,19 = 499,800 ; 3 % = 14,994 ; timbre 1,000.
    expect(total(brouillon(420))).toEqual([14.994, 485.806]);          // règle inconnue : rien ne change
    C.poserReglesDuJour({ seuilRetenue: 1000 });
    expect(total(brouillon(420))).toEqual([0, 500.8]);
    expect(C.computeTotals(brouillon(420), societe).seuil).toBe(1000);
    // 900 × 1,19 = 1 071,000 ; 3 % = 32,130 ; net 1 071 + 1 − 32,130.
    expect(total(brouillon(900))).toEqual([32.13, 1039.87]);
  });
  it('une pièce émise garde ce qu\'elle a scellé, un avoir se juge sur sa facture', () => {
    C.poserReglesDuJour({ seuilRetenue: 1000 });
    expect(total({ ...brouillon(420), number: 'FAC-2029-001', status: 'envoyée' })).toEqual([14.994, 485.806]);
    const avoir = { ...brouillon(420), type: 'avoir', applyStamp: false, creditOf: 'f1' };
    expect(total(avoir)).toEqual([14.994, 484.806]);
    // Le seuil posé sur la pièce gagne toujours (0 : l'éditeur l'a retiré).
    expect(total({ ...brouillon(420), seuilRetenue: 0 })).toEqual([14.994, 485.806]);
  });
  it('la proforma et la facture de bons de livraison suivent la même règle', () => {
    C.poserReglesDuJour({ seuilRetenue: 1000 });
    const lignes = [{ label: 'Hébergement', qty: 1, unitPrice: 420, vatRate: 19 }];
    const proforma = { type: 'proforma', number: 'PRO-2029-001', status: 'envoyée', clientId: 'c1', withholdingRate: 3, lines: lignes, currency: 'DT' };
    expect(total(proforma)).toEqual([0, 499.8]);
    const bon = { id: 'b1', type: 'livraison', number: 'BL-2029-001', status: 'livré', clientId: 'c1', date: '2029-04-02', lines: lignes, currency: 'DT' };
    expect(total(C.factureDeBons([bon], societe, '2029-04-03', client))).toEqual([0, 500.8]);
  });
  it('(Y9-b) la FODEC d\'un brouillon de contrat : la même somme que le serveur', () => {
    const fabrique = brouillon(1000, { withholdingRate: 0, lines: [{ label: 'Porte', qty: 1, unitPrice: 1000, vatRate: 19, fodec: true }] });
    expect(total(fabrique)).toEqual([0, 1191]);
    C.poserReglesDuJour({ tauxFodec: 1 });
    // 1 000 + 10 de FODEC = 1 010 ; TVA 191,900 ; timbre 1 : 1 202,900.
    expect(total(fabrique)).toEqual([0, 1202.9]);
    // Le PDF pris dans la liste dit le taux qui a servi, jamais « FODEC 0 % » à côté de 10,000.
    expect(C.documentHtml(fabrique, client, societe).replace(/<[^>]+>/g, ' ')).toMatch(/FODEC 1\s?% /);
    expect(total({ ...fabrique, number: 'FAC-2029-002', status: 'envoyée' })).toEqual([0, 1191]);
  });
  it('(Y9-c) le brouillon de l\'écran et la facture émise seule, au même millime', () => {
    // Trois lignes à 19 % : 60,039 de base. La règle 1 arrondit la TVA à chaque ligne (72,445), la règle 2 une fois (72,446).
    const r = contrat(0, { withholdingRate: 0, lines: [10.013, 20.013, 30.013].map((p, i) => ({ label: `Ligne ${i}`, qty: 1, unitPrice: p, vatRate: 19 })) });
    const ecran = C.buildRecurringInvoice(r, '2029-04-01', societe, client), serveur = factureDuContrat(r, '2029-04-01', societe, client);
    expect([total(ecran)[1], total(serveur)[1]]).toEqual([72.446, 72.446]);
  });
  it('la prévision de trésorerie compte la facture d\'un contrat à sa vraie somme, à son échéance, jusqu\'à sa fin', () => {
    C.poserReglesDuJour({ seuilRetenue: 1000 });
    const data = { documents: [], purchases: [], clients: [{ ...client, paymentTermsDays: 45 }], recurring: [{ ...contrat(420), active: true, nextDate: '2029-04-10', day: 10, endDate: '2029-05-31' }],
      company: societe, accounts: [], cashMovements: [], employees: [], payslips: [], catalog: [] };
    const f = C.cashForecast(data, societe, 120, '2029-04-06');
    const contrats = (f.events as Obj[]).filter((e) => e.kind === 'contrat').map((e) => [e.date, e.amount]);
    // Factures du 10 avril et du 10 mai (la suivante tombe après la fin), à quarante-cinq jours chez ce client.
    expect(contrats).toEqual([['2029-05-25', 500.8], ['2029-06-24', 500.8]]);
  });
});
