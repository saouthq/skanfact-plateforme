// 1.390.116 — La revue indépendante du 30/11/2026 (NEW-3) : ce qu'une pièce sort d'un article se compte sur TOUTES ses
// lignes, au dépôt de la pièce.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Ligne = { label: string; qty: number; unitPrice: number; vatRate: number; itemId?: string };
type Manque = { label: string; have: number; need: number; after: number };
const C = ecranDeLaPlateforme('core.js') as {
  stockImpact: (d: unknown, data: unknown) => Manque[];
  stockDeLaPiece: (d: unknown, data: unknown) => Map<string, Manque>;
};
const data = { catalog: [{ id: 'cafe', label: 'Café moulu', tracked: true, initialQty: 31, initialCost: 8 }, { id: 'huile', label: 'Huile', tracked: true, initialQty: 0 }], documents: [], purchases: [], stockAdjustments: [] };
const facture = (lines: Ligne[]) => ({ type: 'facture', date: '2026-11-30', lines });

describe('1.390.116 — le stock d\'une pièce entière', () => {
  it('deux lignes du même article se réunissent face au stock (NEW-3)', () => {
    const cafe = (q: number): Ligne => ({ label: 'Café moulu', qty: q, unitPrice: 12, vatRate: 19, itemId: 'cafe' });
    expect(C.stockImpact(facture([cafe(20)]), data)).toEqual([]);
    const m = C.stockImpact(facture([cafe(20), { label: 'Farine', qty: 1, unitPrice: 2, vatRate: 7 }, cafe(20)]), data);
    expect(m.map(x => [x.label, x.have, x.need, x.after])).toEqual([['Café moulu', 31, 40, -9]]);
    const huile = { label: 'Huile', qty: 1, unitPrice: 5, vatRate: 19, itemId: 'huile' };
    expect(C.stockImpact(facture([huile, huile]), data)[0]?.after).toBe(-2);
    expect(C.stockDeLaPiece(facture([cafe(20), cafe(5)]), data).get('cafe')?.need).toBe(25);
  });

  it('le bandeau et la ligne lisent la pièce entière, comme la fenêtre d\'émission', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toMatch(/const manque = C\.stockImpact\(doc, data\)/);
    expect(app).toMatch(/const ep = C\.stockDeLaPiece\(doc, data\)\.get\(it\.id\);/);
  });
});

describe('1.390.116 — l\'effet réel d\'un inventaire (NEW-2)', () => {
  const E = ecranDeLaPlateforme('core.js') as { effetsDesAjustements: (d: unknown) => Map<string, number> };
  it('un achat daté avant l\'inventaire change son effet : l\'écran relit le déroulé du stock', () => {
    const d = { catalog: [{ id: 'cafe', label: 'Café', tracked: true, initialQty: 20, initialCost: 8 }], documents: [], purchases: [],
      stockAdjustments: [
        { id: 'inv1', itemId: 'cafe', date: '2026-11-30', qty: -2, unitCost: '', source: 'inventaire', inventaireId: 'I1', valeurInventaire: -16 },
        { id: 'ent1', itemId: 'cafe', date: '2026-11-29', qty: 9, unitCost: 9, source: 'ajustement' },
      ] };
    const eff = E.effetsDesAjustements(d);
    // 20 × 8 + 9 × 9 = 241 pour 29 : coût moyen 8,310 ; l'inventaire du 30 sort 2 × 8,310 = 16,620, pas les 16 annoncés.
    expect(eff.get('inv1')).toBe(-16.62);
    expect(eff.get('ent1')).toBe(81);
    const app = lireEcran('v10/app.js');
    expect(app).toMatch(/!a\.aValider && effets\.has\(a\.id\) \? effets\.get\(a\.id\) : Number\(a\.valeurInventaire\) \|\| 0/);
  });
});
