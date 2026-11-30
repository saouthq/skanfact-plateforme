// 1.390.114 — La revue indépendante du 30/11/2026 : la marge d'une facture émise ne suit plus le coût du jour
// (ENTACHATS-5), et une ligne hors d'échelle le dit sous la ligne (DIR-12).
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Doc = { type: string; currency?: string; lines: { label: string; qty: number; unitPrice: number; vatRate: number; unitCost?: number }[] };
const C = ecranDeLaPlateforme('core.js') as {
  figerCouts: (d: Doc, data: unknown, c: unknown) => Doc;
  documentMargin: (d: Doc, data: unknown, c: unknown) => { cost: number; margin: number };
};

describe('1.390.114 — la marge figée et le montant hors d\'échelle', () => {
  it('le coût se fige à l\'émission : un coût plus cher après coup ne change plus la marge (ENTACHATS-5)', () => {
    const company = { currency: 'DT' };
    const data = { catalog: [{ id: 'a', label: 'Farine', unitCost: 8.082 }], documents: [], purchases: [] };
    const doc: Doc = { type: 'facture', currency: 'DT', lines: [{ label: 'Farine', qty: 10, unitPrice: 11, vatRate: 0 }, { label: 'Inconnue', qty: 1, unitPrice: 5, vatRate: 0 }] };
    C.figerCouts(doc, data, company);
    expect(doc.lines[0]?.unitCost).toBe(8.082);
    expect(doc.lines[1]?.unitCost).toBeUndefined();
    const avant = C.documentMargin(doc, data, company).cost;
    const article = data.catalog[0]; if (article) article.unitCost = 9.5;
    expect(C.documentMargin(doc, data, company).cost).toBe(avant);
    expect(avant).toBe(80.82);
    const app = lireEcran('v10/app.js');
    expect(app).toMatch(/doc\.type === 'facture' \|\| doc\.type === 'avoir'\) C\.figerCouts\(doc, data, company\(\)\)/);
  });

  it('une ligne au-delà d\'un milliard le dit sous la ligne (DIR-12)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toMatch(/Math\.abs\(\(Number\(l\.qty\) \|\| 0\) \* \(Number\(l\.unitPrice\) \|\| 0\)\) > 1e9\) r\.push\('<span class="alerte">montant de ligne au-delà/);
  });
});
