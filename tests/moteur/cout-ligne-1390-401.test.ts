// (1.390.401) La marge d'une vente part du coût MOYEN de l'article, douane et transit compris, pas de la copie du coût de sa fiche.
// L'exemple accepté le 23/12/2026 : coût moyen 37, fiche 20, dix lampes à 60 : 66,7 % affichés, 38,3 % vrais.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as unknown as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const moteur = (nom: string, ...a: unknown[]): any => { const f = C[nom]; if (!f) throw new Error(`core.js n'a pas ${nom}`); return f(...a); }; // eslint-disable-line @typescript-eslint/no-explicit-any
const societe = { currency: 'DT', taxRegime: 'reel', stampFee: 1 };
// 100 lampes à 31 DT et 600 DT de transit : 37 l'unité ; la fiche, elle, dit 20.
const dossier = (qty = 100): Obj => ({ company: societe, clients: [], suppliers: [], documents: [], receptions: [], stockAdjustments: [],
  catalog: [{ id: 'l', label: 'Lampe', tracked: true, unitCost: 20, unitPrice: 60, vatRate: 19 }, { id: 'pose', label: 'Pose', tracked: false, unitCost: 15, unitPrice: 40, vatRate: 19 }],
  purchases: qty ? [{ id: 'p1', kind: 'facture', date: '2026-10-01', supplierId: 'cn', currency: 'DT', exchangeRate: 1, fees: 0, createdAt: 1, payments: [], lines: [{ label: 'Lampe', itemId: 'l', qty, unitPrice: 31, vatRate: 0, destination: 'stock', deductible: true }] },
    { id: 't1', kind: 'facture', date: '2026-10-20', supplierId: 'tr', currency: 'DT', exchangeRate: 1, fees: 0, createdAt: 2, payments: [], approchePour: 'p1', lines: [{ label: 'Transit', qty: 1, unitPrice: 6 * qty, vatRate: 19, destination: 'charge', deductible: true }] }] : [] });
const piece = (type: string, status: string, ligne: Obj, plus: Obj = {}): Obj => ({ id: 'd', type, status, date: '2026-11-02', clientId: 'c', currency: 'DT', exchangeRate: 1, lines: [{ label: 'Lampe', itemId: 'l', qty: 10, unitPrice: 60, vatRate: 19, ...ligne }], ...plus });
const marge = (d: Obj, doc: Obj) => { const m = moteur('documentMargin', doc, d, societe); return [m.cost, m.rate]; };

describe('1.390.401 : le coût d\'une ligne de vente', () => {
  it('l\'article qui a du stock ne reçoit plus la copie de sa fiche : la ligne lit le coût moyen', () => {
    const d = dossier(), [lampe, pose] = d.catalog;
    expect([moteur('coutPourLigne', d, lampe), moteur('coutPourLigne', d, pose), moteur('coutPourLigne', dossier(0), lampe)]).toEqual(['', 15, 20]);
    expect(marge(d, piece('facture', 'brouillon', { unitCost: '' }))).toEqual([370, 38.3]);
    // Sans stock, le coût de la fiche, comme avant.
    expect(marge(dossier(0), piece('facture', 'brouillon', { unitCost: 20 }))).toEqual([200, 66.7]);
  });

  it('un devis ou un brouillon déjà fait se lit au coût moyen ; une facture émise ne bouge pas, ni un coût tapé', () => {
    const d = dossier();
    ['devis', 'proforma', 'livraison'].forEach((type) => expect(marge(d, piece(type, 'envoyé', { unitCost: 20 }))).toEqual([370, 38.3]));
    expect(marge(d, piece('facture', 'brouillon', { unitCost: 20 }))).toEqual([370, 38.3]);
    expect(marge(d, piece('facture', 'envoyée', { unitCost: 20 }))).toEqual([200, 66.7]);
    expect(marge(d, piece('facture', 'brouillon', { unitCost: 25 }))).toEqual([250, 58.3]);
    // Un avoir garde le coût de sa facture.
    expect(marge(d, piece('avoir', 'brouillon', { unitCost: 20 }))[0]).toBe(-200);
  });

  it('à l\'émission, la ligne fige le coût moyen du jour, pas la copie de la fiche ; dans une autre devise aussi', () => {
    const d = dossier(), doc = piece('facture', 'brouillon', { unitCost: 20 });
    moteur('figerCouts', doc, d, societe);
    expect(doc.lines[0].unitCost).toBe(37);
    const eur = piece('facture', 'brouillon', { unitPrice: 18, unitCost: 5.88, coutBase: 20 }, { currency: 'EUR', exchangeRate: 3.4 });
    expect(moteur('documentMargin', eur, d, societe).costBase).toBe(370);
    moteur('figerCouts', eur, d, societe);
    expect([eur.lines[0].coutBase, eur.lines[0].unitCost]).toEqual([37, 10.88]);
    // Un coût tapé se garde.
    const tape = piece('facture', 'brouillon', { unitCost: 25 });
    moteur('figerCouts', tape, d, societe);
    expect(tape.lines[0].unitCost).toBe(25);
  });
});
