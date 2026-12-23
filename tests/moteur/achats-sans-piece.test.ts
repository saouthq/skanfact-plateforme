// 1.390.396 (Skander, le 23/12/2026) : la part de la TVA déductible qui vient d'achats sans pièce jointe. Elle est comptée, et la page
// « TVA à payer » le dit, avec combien d'achats ; la somme de la page et celle-ci viennent du même journal.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, name: 'Studio', currency: 'DT', regime: 'reel' };
const achat = (id: string, date: string, ht: number, plus: Obj = {}): Obj => ({ id, kind: 'depense', date, supplierId: 's', number: '', currency: 'DT', payments: [], attachments: [], lines: [{ label: 'x', qty: 1, unitPrice: ht, vatRate: 19, deductible: true }], ...plus });
const PIECE = { attachments: [{ id: 'p', name: 'facture.pdf', file: 'f' }] }, OCT = { from: '2026-10-01', to: '2026-10-31' };

describe('la TVA des achats sans pièce jointe', () => {
  it('ceux de la période, sans pièce ni justificatif du cabinet ; jamais un avoir, une ligne non déductible ou un autre mois', () => {
    const d = { company: co, documents: [], suppliers: [], purchases: [
      achat('a', '2026-10-03', 20), achat('b', '2026-10-31', 31.5, { kind: 'facture', number: 'F-1' }), achat('c', '2026-10-09', 77, PIECE),
      achat('d', '2026-10-10', 60, { justifCabinet: { nom: 'photo', cabinet: 'Ben Salah' } }), achat('e', '2026-10-11', 5, { kind: 'avoir' }), achat('f', '2026-11-01', 200),
      achat('g', '2026-10-12', 40, { lines: [{ label: 'x', qty: 1, unitPrice: 40, vatRate: 19, deductible: false }] }),
    ] };
    expect(C.tvaSansPiece(d, co, OCT)).toEqual({ nb: 2, tva: 9.785 });
    expect(C.tvaSansPiece({ ...d, purchases: d.purchases.slice(2) }, co, OCT)).toEqual({ nb: 0, tva: 0 });
    // Le tout de la page contient cette part : déductible = sans pièce + le reste, avoir déduit.
    expect(C.vatReturn(d, co, OCT, 0).deductible).toBe(C.round3(9.785 + 77 * 0.19 + 60 * 0.19 - 5 * 0.19));
  });
});
