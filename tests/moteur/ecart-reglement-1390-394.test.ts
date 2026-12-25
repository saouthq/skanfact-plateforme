// L'écart de règlement (1.390.394, M52 ; docs/facture-details.md) : 85 DT tapés font une facture de 86,001 avec le timbre, le
// client donne 86, et il « devait 0,001 DT » pour toujours. Le millime se solde par un règlement sans argent, tenu au paiement :
// la facture est payée, la caisse ne bouge que de 86, et le comptable voit une petite perte (63) ou un petit gain (73).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Record<string, (...a: any[]) => any> & { LIMITE_ECART: number; ECART: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
const societe: Obj = { name: 'Garage Mongi', matricule: '1234567A/A/M/000', currency: 'DT', stampFee: 1, taxRegime: 'reel' };
const facture = (plus: Obj = {}): Obj => ({ id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-12-01', dueDate: '2026-12-10', clientId: 'c1', currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1,
  withholdingRate: 0, discountRate: 0, calcul: 2, lines: [{ label: 'Vidange', description: '', qty: 1, unit: '', unitPrice: 71.429, vatRate: 19 }], payments: [], ...plus });
const especes = (amount: number, plus: Obj = {}): Obj => ({ id: 'p1', date: '2026-12-05', amount, method: 'especes', accountId: 'caisse', reference: '', note: '', ...plus });
const dossier = (...documents: Obj[]): Obj => ({ company: societe, clients: [{ id: 'c1', name: 'Lotfi' }], documents, purchases: [], accounts: [{ id: 'caisse', kind: 'caisse', name: 'Caisse', opening: 0 }], movements: [], payslips: [], assets: [], stockAdjustments: [] });
const ANNEE = { from: '2026-01-01', to: '2026-12-31' };
const solde = (e: Obj[], prefixe: string) => C.round3?.(e.filter((l) => String(l.account).startsWith(prefixe)).reduce((s, l) => s + l.debit - l.credit, 0));

describe('1.390.394 : le millime d\'arrondi qui reste après un paiement', () => {
  it('se solde jusqu\'à dix millimes par facture, en dinars, sur une facture seulement', () => {
    const f = facture();
    expect(C.computeTotals?.(f, societe).netToPay).toBe(86.001);
    expect([0.001, 0.01, -0.001, -0.01].map((r) => C.ecartASolder?.(f, r, societe))).toEqual([0.001, 0.01, -0.001, -0.01]);
    // La somme de deux flottants (86,001 − 86) retombe sur le millime.
    expect(C.ecartASolder?.(f, 86.001 - 86, societe)).toBe(0.001);
    for (const r of [0, 0.011, -0.011, 0.5, 86.001]) expect(C.ecartASolder?.(f, r, societe), String(r)).toBe(0);
    for (const autre of [{ type: 'avoir' }, { type: 'devis' }, { currency: 'EUR' }, { ticket: true }]) expect(C.ecartASolder?.(facture(autre), 0.001, societe), JSON.stringify(autre)).toBe(0);
    // Ceux déjà notés comptent dans la limite : dix fois un petit écart ne devient pas une remise.
    const deja = facture({ payments: [especes(80), C.reglementEcart?.(especes(80), 0.008, '2026-12-05')] });
    expect([C.ecartASolder?.(deja, 0.002, societe), C.ecartASolder?.(deja, 0.003, societe)]).toEqual([0.002, 0]);
  });

  it('la facture est payée, l\'argent reçu reste celui que le client a donné', () => {
    const p = especes(86), e = C.reglementEcart?.(p, 0.001, p.date) as Obj;
    expect(e).toMatchObject({ amount: 0.001, method: 'ecart', accountId: C.ECART, ecartDe: 'p1', date: '2026-12-05' });
    const f = facture({ payments: [p, e] }), d = dossier(f);
    expect(C.effectiveStatus?.(facture({ payments: [p] }), dossier(facture({ payments: [p] })), societe, '2026-12-05')).toBe('partielle');
    expect(C.effectiveStatus?.(f, d, societe, '2026-12-20')).toBe('payée');
    expect(C.invoiceBalance?.(f, d, societe).remaining).toBe(0);
    expect(C.overdueInvoices?.(d, societe, '2027-01-20')).toEqual([]);
    // Ni la caisse, ni l'encaissé, ni ce que la fiche du client dit avoir reçu ne comptent un millime que personne n'a donné.
    expect(C.cashMovements?.(d, societe, ANNEE).map((m: Obj) => m.amount)).toEqual([86]);
    expect(C.accountBalance?.(d, societe, 'caisse', '2026-12-31').balance).toBe(86);
    expect(C.encaisseSur?.(d, societe, ANNEE.from, ANNEE.to)).toEqual({ montant: 86, reglements: 1 });
    expect(C.clientSummary?.(d, societe, 'c1')).toMatchObject({ paid: 86, due: 0, net: 0 });
    // Soldé trois semaines après : le client a payé le jour où il a payé.
    const tard = facture({ payments: [p, C.reglementEcart?.(p, 0.001, '2026-12-28')] });
    expect(C.dateDernierReglement?.(tard)).toBe('2026-12-05');
  });

  it('les écritures : le client soldé, la caisse à 86, une charge ou un produit d\'un millime ; le résultat le compte', () => {
    for (const [recu, ecart, compte] of [[86, 0.001, '63'], [86.002, -0.001, '73']] as const) {
      const p = especes(recu), d = dossier(facture({ payments: [p, C.reglementEcart?.(p, ecart, p.date)] }));
      const e = C.journalEntries?.(d, societe, ANNEE) as Obj[];
      expect([solde(e, '411'), solde(e, '54'), solde(e, compte)], compte).toEqual([0, recu, ecart]);
      // (Décembre fini, l'écriture de sa déclaration de TVA s'y ajoute : elle n'est pas l'affaire de l'écart.)
      expect(e.filter((l) => l.journal === 'OD' && !/Déclaration mensuelle/.test(String(l.label))).map((l) => [l.account, l.debit, l.credit, l.label])).toEqual(ecart > 0
        ? [['63', 0.001, 0, 'Écart de règlement FAC-2026-001 — Lotfi'], ['411', 0, 0.001, 'Écart de règlement FAC-2026-001 — Lotfi']]
        : [['73', 0, 0.001, 'Écart de règlement FAC-2026-001 — Lotfi'], ['411', 0.001, 0, 'Écart de règlement FAC-2026-001 — Lotfi']]);
      // Deux chemins, un chiffre : le résultat simplifié est celui des écritures.
      const gestion = C.round3?.(e.filter((l) => /^[67]/.test(String(l.account))).reduce((s, l) => s + l.credit - l.debit, 0));
      expect(C.simpleResult?.(d, societe, ANNEE, '2026-12-31').resultat).toBe(gestion);
    }
  });

  it('un prix TTC tapé qu\'aucun hors taxe ne redonne se dit, avec les deux prix voisins qui, eux, se tiennent', () => {
    const doc = { type: 'facture', currency: 'DT', calcul: 2 };
    const ligne = (puTtc: number, vatRate = 19, plus: Obj = {}): Obj => ({ label: 'Pose', qty: 1, vatRate, puTtc, unitPrice: C.htDeTtc?.(puTtc, vatRate), ...plus });
    // Les prix de Mongi : ce que la facture fait, à côté de ce qu'on a tapé.
    expect([650, 40, 99.9, 70, 85, 120, 60].map((p) => C.ttcNonTenu?.(ligne(p), doc, societe)?.fait ?? p)).toEqual([649.999, 39.999, 99.901, 70.001, 85.001, 120, 60]);
    expect(C.ttcNonTenu?.(ligne(650), doc, societe)).toEqual({ voulu: 650, fait: 649.999, bas: 649.999, haut: 650.001 });
    // Deux à 650 font bien 1 300 ; une remise n'a pas de « prix voisin » à proposer.
    expect(C.ttcNonTenu?.(ligne(650, 19, { qty: 2 }), doc, societe)).toBeNull();
    expect(C.ttcNonTenu?.(ligne(650, 19, { discount: 10 }), doc, societe)).toEqual({ voulu: 585, fait: 584.999 });
    // Retapé hors taxe, la TVA changée par ailleurs, une FODEC, l'exportation : rien à dire.
    for (const [l, d] of [[ligne(650, 19, { unitPrice: 546.218 }), doc], [{ ...ligne(650), vatRate: 7 }, doc], [ligne(650, 19, { fodec: true }), doc], [ligne(650), { ...doc, export: true }], [{ ...ligne(650), puTtc: undefined }, doc]] as Obj[][]) {
      expect(C.ttcNonTenu?.(l, d, societe), JSON.stringify([l, d])).toBeNull();
    }
    let non = 0;
    for (let dt = 1; dt <= 3000; dt++) for (const taux of [7, 13, 19]) {
      const x = C.ttcNonTenu?.(ligne(dt, taux), doc, societe);
      if (!x) continue;
      non++;
      expect([x.bas < dt && x.haut > dt, C.ttcNonTenu?.(ligne(x.bas, taux), doc, societe), C.ttcNonTenu?.(ligne(x.haut, taux), doc, societe)], `${dt} à ${taux} %`).toEqual([true, null, null]);
    }
    expect(non).toBeGreaterThan(900);
  });

  it('la retenue que le client garde reste entière quand le paiement est court d\'un écart', () => {
    // À 25 %, les dix millimes qui manquent portent 0,003 DT de retenue : elle suit l'écart, elle ne se perd pas.
    const f0 = facture({ withholdingRate: 25, lines: [{ label: 'Étude', description: '', qty: 1, unit: '', unitPrice: 1.111, vatRate: 19 }] });
    const t = C.computeTotals?.(f0, societe), p = especes(C.round3?.(t.netToPay - 0.01));
    const d = dossier({ ...f0, payments: [p, C.reglementEcart?.(p, 0.01, p.date)] });
    expect(t.withholding).toBeGreaterThan(0.3);
    expect(C.retenuesDeLaPeriode?.(d, societe, ANNEE, 'ventes').total).toBe(t.withholding);
    const e = C.journalEntries?.(d, societe, ANNEE) as Obj[];
    expect([solde(e, '411'), solde(e, '4358')]).toEqual([0, t.withholding]);
  });
});
