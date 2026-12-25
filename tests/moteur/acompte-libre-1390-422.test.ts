// (1.390.422, constat 105 de Skander) Un acompte versé à un fournisseur et déduit d'aucune facture : la facture demanderait le montant
// entier. `C.acomptesLibres` dit lesquels, `C.partImputee` ce que chaque pièce rattachée ôte, et le reste dû lit la même règle.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as unknown as {
  acomptesLibres(d: { purchases: Obj[] }, facture: Obj, soc: Obj): { piece: Obj; montant: number; verse: number }[];
  partImputee(piece: Obj, facture: Obj, soc: Obj): number;
  purchaseBalance(piece: Obj, soc: Obj, d: { purchases: Obj[] }): { liees: Obj[]; impute: number; remaining: number };
};
const SOC = { currency: 'DT', tvaRegime: 'reel' };
const piece = (id: string, kind: string, ht: number, plus: Obj = {}): Obj => ({ id, kind, number: id.toUpperCase(), date: '2026-12-10', supplierId: 's-cuir',
  lines: [{ label: 'Peaux tannées', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' }], payments: [], achatLie: '', ...plus });
const verse = (amount: number) => ({ payments: [{ id: 'r1', date: '2026-12-10', amount, method: 'virement' }] });
const libres = (facture: Obj, autres: Obj[]) => C.acomptesLibres({ purchases: [facture, ...autres] }, facture, SOC)
  .map((a) => [a.piece.id, a.montant, a.verse]);

describe('1.390.422 : l\'acompte déjà versé et déduit d\'aucune facture', () => {
  const facture = piece('ff', 'facture', 895);

  it('le même fournisseur, la même devise, pas encore rattaché : le plus ancien d\'abord, avec ce qui est déjà parti', () => {
    expect(libres(facture, [
      piece('ac-2', 'acompte', 100, { date: '2026-12-12' }), piece('ac-1', 'acompte', 268.5, verse(319.515)),
      piece('ac-ailleurs', 'acompte', 50, { supplierId: 's-autre' }), piece('ac-euros', 'acompte', 50, { currency: 'EUR', exchangeRate: 3.4 }),
      piece('ac-pris', 'acompte', 50, { achatLie: 'f-autre' }), piece('av', 'avoir', 40), piece('f2', 'facture', 60),
    ])).toEqual([['ac-1', 319.515, 319.515], ['ac-2', 119, 0]]);
  });

  it('une dépense, un avoir, un acompte ou une facture sans fournisseur ne le proposent pas', () => {
    const a = [piece('ac-1', 'acompte', 268.5, verse(319.515))];
    for (const kind of ['depense', 'avoir', 'acompte']) expect(libres(piece('x', kind, 895), a), kind).toEqual([]);
    expect(libres(piece('x', 'facture', 895, { supplierId: '' }), [piece('ac-1', 'acompte', 268.5, { supplierId: '' })])).toEqual([]);
  });

  it('les parts déduites et le reste dû lisent la même règle ; un avoir remboursé en partie ne déduit que le reste', () => {
    const purchases = [facture, piece('ac-1', 'acompte', 268.5, { achatLie: 'ff', ...verse(319.515) }), piece('av-1', 'avoir', 47.5, { achatLie: 'ff', ...verse(16.525) })];
    const b = C.purchaseBalance(facture, SOC, { purchases });
    expect(b.liees.map((x) => C.partImputee(x, facture, SOC))).toEqual([319.515, 40]);
    expect([b.impute, b.remaining]).toEqual([359.515, 705.535]);
    // Rattaché, il n'est plus proposé.
    expect(libres(facture, purchases.slice(1))).toEqual([]);
  });
});
