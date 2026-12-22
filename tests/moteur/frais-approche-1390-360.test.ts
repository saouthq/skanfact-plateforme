// (1.390.360, essai C : « le coût de revient d'un conteneur, douane, FODEC, transit ») Une facture de frais rattachée à
// l'achat de marchandises qu'elle concerne entre dans le coût de revient de ses articles, au prorata de leur valeur.
// Les données discriminent : deux articles de valeurs inégales, une TVA récupérable qui n'est pas un coût, une date.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Mvt = { id: string; itemId: string; qty: number; unitCost: number; approche?: number; source: string };
const C = ecranDeLaPlateforme('core.js') as {
  stockMovements: (d: unknown, id?: string | null, au?: string) => Mvt[];
  stockOf: (d: unknown, id: string, au?: string) => { qty: number; cmp: number; value: number };
  fraisDApproche: (d: unknown, id: string, au?: string) => { total: number; pieces: { id: string; montant: number }[] };
  journalEntries: (d: unknown) => { journal: string; ref: string; lines: { account: string; debit: number; credit: number }[] }[];
};
const company = { currency: 'DT', regimeTva: 'reel', tvaRegime: 'reel', assujettiTva: true };
const ligne = (itemId: string, label: string, qty: number, prix: number) => ({ itemId, label, qty, unitPrice: prix, vatRate: 19, destination: 'stock', deductible: true });
const frais = (id: string, date: string, ht: number, tva: number, extra: Record<string, unknown> = {}) => ({ id, kind: 'facture', number: id.toUpperCase(), date, supplierId: 'tr', currency: 'DT', fees: 0, withholdingRate: 0,
  tvaRecuperable: true, approchePour: 'p1', lines: [{ label: 'Frais', qty: 1, unitPrice: ht, vatRate: tva, destination: 'charge', deductible: true }], payments: [], ...extra });
const base = () => ({
  company, clients: [], suppliers: [{ id: 'f', name: 'Shenzhen Electric' }, { id: 'tr', name: 'Transit Sfax' }], documents: [], stockAdjustments: [], receptions: [],
  catalog: [{ id: 'dj', label: 'Disjoncteur 16 A', tracked: true, unit: 'pièce' }, { id: 'cb', label: 'Câble 2,5 mm²', tracked: true, unit: 'm' }],
  purchases: [{ id: 'p1', kind: 'facture', number: 'FA-7731', date: '2026-11-03', supplierId: 'f', currency: 'DT', fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [],
    lines: [ligne('dj', 'Disjoncteur 16 A', 120, 17.385), ligne('cb', 'Câble 2,5 mm²', 500, 1.25)] }],
});

describe('(1.390.360) les frais d\'approche', () => {
  it('la quittance de douane et le transit montent le coût de revient, au prorata ; la TVA récupérable n\'en est pas', () => {
    const d = base();
    // Valeurs : 2 086,200 et 625,000 (total 2 711,200). Douane 412,600 HT sans TVA ; transit 150,000 HT + 19 % récupérable.
    d.purchases.push(frais('qd88', '2026-11-10', 412.6, 0) as never, frais('ft12', '2026-11-20', 150, 19) as never);
    expect(C.fraisDApproche(d, 'p1')).toEqual({ total: 562.6, pieces: [expect.objectContaining({ id: 'qd88', montant: 412.6 }), expect.objectContaining({ id: 'ft12', montant: 150 })] });
    // Disjoncteur : 562,6 × 2 086,2 / 2 711,2 = 432,906 5 → 432,907 ; câble, le reste : 129,693.
    const m = C.stockMovements(d).filter((x) => x.source === 'achat');
    expect(m.map((x) => [x.itemId, x.approche])).toEqual([['dj', 432.907], ['cb', 129.693]]);
    expect(C.stockOf(d, 'dj').cmp).toBe(20.993);   // 17,385 + 432,907 / 120 = 20,992 6 → 20,993
    expect(C.stockOf(d, 'cb').cmp).toBe(1.509);    // 1,25 + 129,693 / 500 = 1,509 386
    // La valeur du stock porte les frais entiers (au millime de l'arrondi des coûts unitaires).
    expect(Math.abs(C.stockOf(d, 'dj').value + C.stockOf(d, 'cb').value - (2711.2 + 562.6))).toBeLessThan(0.5);
  });

  it('une facture de frais compte à partir de sa date ; sans rattachement, rien ne change', () => {
    const d = base();
    d.purchases.push(frais('qd88', '2026-11-10', 412.6, 0) as never, frais('ft12', '2026-11-20', 150, 19) as never);
    expect(C.fraisDApproche(d, 'p1', '2026-11-15').total).toBe(412.6);
    expect(C.stockMovements(d, 'dj', '2026-11-15').find((x) => x.source === 'achat')?.approche).toBe(317.485);  // 412,6 × 2 086,2 / 2 711,2 = 317,485 3
    const sans = base();
    sans.purchases.push(frais('qd88', '2026-11-10', 412.6, 0, { approchePour: '' }) as never);
    expect(C.stockOf(sans, 'dj').cmp).toBe(17.385);
  });

  it('trois lignes égales et 100,000 de frais : 33,333 + 33,333 + 33,334, aucun millime perdu', () => {
    const d = base();
    d.catalog.push({ id: 'vis', label: 'Vis inox', tracked: true, unit: 'boîte' });
    (d.purchases[0] as { lines: unknown[] }).lines = [ligne('dj', 'Disjoncteur 16 A', 10, 5), ligne('cb', 'Câble 2,5 mm²', 10, 5), ligne('vis', 'Vis inox', 10, 5)];
    d.purchases.push(frais('qd1', '2026-11-10', 100, 0) as never);
    const parts = C.stockMovements(d).filter((x) => x.source === 'achat').map((x) => x.approche);
    expect(parts).toEqual([33.333, 33.333, 33.334]);
  });

  it('l\'avoir du transitaire en retire ; la comptabilité de la facture de frais ne change pas', () => {
    const d = base();
    d.purchases.push(frais('ft12', '2026-11-20', 150, 19) as never, frais('av1', '2026-11-25', 30, 19, { kind: 'avoir' }) as never);
    expect(C.fraisDApproche(d, 'p1').total).toBe(120);
  });
});
