// (1.390.468 ; docs/catalogue.md) Dans un lot, un article ne se lit qu'une fois. La page du catalogue demandait le stock d'un article pour sa
// ligne, pour son coût moyen et pour les alertes : à huit mille articles, deux secondes à chaque lettre cherchée. Le chiffre, lui, ne
// change pas : celui d'hors du lot, à la date demandée, et ce qu'un écran fait de sa copie ne se retrouve pas chez le suivant.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Stock = { qty: number; value: number; cmp: number; low: boolean; moves: unknown[] };
const C = ecranDeLaPlateforme('core.js') as {
  stockOf: (data: unknown, id: string, le?: string) => Stock;
  coutDeLArticle: (data: unknown, item: unknown) => { cout: number; source: string };
  stockAlerts: (data: unknown) => { itemId: string }[];
  enLot: <T>(f: () => T) => T;
};
// Le ciment : 40 sacs à 12,000 au départ, 20 à 13,500 en novembre, 45 vendus : il en reste 15, sous un seuil de 20, à 12,500 de moyenne.
let lectures = 0;
const ciment = { id: 'cim', label: 'Ciment gris 50 kg', unit: 'sac', tracked: true, unitPrice: 21, unitCost: 12, initialQty: 40, initialCost: 12, initialDate: '2026-01-01', minStock: 20,
  get location() { lectures++; return 'Dépôt'; } };
const data = { company: { currency: 'DT' }, catalog: [ciment, { id: 'cim', label: 'Un double du même numéro', tracked: true, minStock: 0 }], receptions: [], stockAdjustments: [],
  purchases: [{ id: 'a1', kind: 'facture', number: 'A1', date: '2026-11-05', createdAt: 1, lines: [{ itemId: 'cim', label: ciment.label, qty: 20, unitPrice: 13.5, vatRate: 19, destination: 'stock' }] }],
  documents: [{ id: 'f1', type: 'facture', number: 'FAC-1', status: 'envoyée', date: '2026-12-02', lines: [{ itemId: 'cim', label: ciment.label, qty: 45, unitPrice: 21, vatRate: 19 }] }] };
const court = (s: Stock) => [s.qty, s.value, s.cmp, s.low, s.moves.length];

describe('le stock d\'un article, dans un lot (1.390.468)', () => {
  it('se lit une fois pour sa ligne, son coût et les alertes, et dit le même chiffre qu\'ailleurs', () => {
    const dehors = court(C.stockOf(data, 'cim'));
    expect(dehors).toEqual([15, 187.5, 12.5, true, 3]);
    lectures = 0;
    const vu = C.enLot(() => [court(C.stockOf(data, 'cim')), C.coutDeLArticle(data, ciment).cout, C.stockAlerts(data).map((x) => x.itemId).includes('cim'), court(C.stockOf(data, 'cim'))]);
    expect(vu).toEqual([dehors, 12.5, true, dehors]);
    expect(lectures).toBe(1);
  });

  it('un autre jour se lit à part, et une copie abîmée par un écran ne se retrouve pas chez le suivant', () => {
    C.enLot(() => {
      const x = C.stockOf(data, 'cim');
      x.qty = 0; x.moves.pop();
      expect(court(C.stockOf(data, 'cim'))).toEqual([15, 187.5, 12.5, true, 3]);
      expect(court(C.stockOf(data, 'cim', '2026-11-30'))).toEqual([60, 750, 12.5, false, 2]);
      expect(court(C.stockOf(data, 'cim', '2026-10-31')).slice(0, 3)).toEqual([40, 480, 12]);
    });
  });
});
