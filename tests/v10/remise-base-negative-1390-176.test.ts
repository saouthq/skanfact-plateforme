// 1.390.176 — La revue indépendante (contre-vérification de l'issue 8, « toujours là ») : sur un brouillon de facture
// au total négatif (une ligne de retour −5 × 100,000) avec 5 % de remise, le panneau disait « Net HT − 475,000 » et
// « TVA 19 % sur − 500,000 : − 95,000 » — la remise retirée du HT, pas de la base de la TVA. Une base négative se remise
// aussi, à l'écran comme au serveur ; seule une base nulle ne se répartit pas. Montants refaits à la main :
// −500 × 95 % = −475 ; −475 × 19 % = −90,250.
import { describe, expect, it } from 'vitest';
import { TND } from '../../moteur/argent.ts';
import { calculerPiece } from '../../moteur/piece.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Totaux = { totalHT: number; discount: number; netHT: number; totalVAT: number; vatByRate: Record<string, { base: number; vat: number }> };
const C = ecranDeLaPlateforme('core.js') as { computeTotals: (doc: object, company: object) => Totaux };

describe('1.390.176 — une base négative se remise aussi', () => {
  for (const calcul of [undefined, 2]) {
    it(`à l'écran (règle ${calcul ?? 'v10'}) : la TVA porte sur la base remisée`, () => {
      const doc = { type: 'facture', currency: 'DT', discountRate: 5, applyStamp: false, calcul, lines: [{ label: 'Retour', qty: -5, unitPrice: 100, vatRate: 19 }] };
      const t = C.computeTotals(doc, { currency: 'DT', stampFee: 1 });
      expect(t.netHT).toBe(-475);
      expect(t.vatByRate['19']?.base).toBe(-475);
      expect(t.totalVAT).toBe(-90.25);
    });
  }

  // Un titre LITTÉRAL : la preuve (tests/preuves.sh) retrouve le fichier par le titre du test qui doit tomber.
  it('au serveur, la même base et la même TVA, dans les deux règles de calcul', () => {
    for (const calcul of [undefined, 2] as const) {
      const t = calculerPiece({ type: 'facture', devise: TND, lignes: [{ quantite: -5000n, prixUnitaire: 100_000_000n, tauxTva: 190_000n }],
        tauxRemise: 50_000n, timbre: 0n, appliquerTimbre: false, ...(calcul ? { calcul } : {}) });
      expect(t.netHT).toBe(-475_000n);
      expect(t.tvaParTaux.get(190_000n)?.base).toBe(-475_000n);
      expect(t.totalTVA).toBe(-90_250n);
    }
  });

  it('une base positive ne change pas (le cas de toutes les factures émises)', () => {
    const doc = { type: 'facture', currency: 'DT', discountRate: 5, applyStamp: false, lines: [{ label: 'x', qty: 5, unitPrice: 100, vatRate: 19 }] };
    const t = C.computeTotals(doc, { currency: 'DT', stampFee: 1 });
    expect([t.netHT, t.totalVAT]).toEqual([475, 90.25]);
  });
});
