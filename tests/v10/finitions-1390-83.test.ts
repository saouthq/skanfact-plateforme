// 1.390.83 — Trois finitions de la revue indépendante du 30/11/2026 : la nature « Un produit que je fabrique » coche la
// FODEC de l'article (CALCV-3), la retenue à la source dit sa base comme la TVA et la FODEC (CALCV-5), et un cours de
// change s'écrit en entier, sans espace de milliers dans ses décimales (CALCV-6).
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  money: (n: number, cur?: string | null, dec?: number, lang?: string) => string;
  computeTotals: (doc: unknown, company: unknown) => { withholding: number; withholdingBase: number; totalTTC: number; stamp: number };
  documentHtml: (doc: unknown, client: unknown, company: unknown, opts?: unknown) => string;
};
const societe = { currency: 'DT', stampFee: 1, name: 'Acier Sud', regimeTva: 'reel' };
const texte = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
// 2 425 HT à 19 %, retenue 1,5 % : TTC hors timbre 2 885,750 ; retenue 43,286 ; TTC 2 886,750 (timbre compris).
const facture = { type: 'facture', status: 'envoyée', number: 'FAC-2026-010', date: '2026-10-10', withholdingRate: 1.5, applyStamp: true,
  lines: [{ label: 'Poutrelle', qty: 1, unitPrice: 2425, vatRate: 19 }] };

describe('1.390.83 — trois finitions de la revue', () => {
  it('un cours de change s\'écrit en entier, les milliers groupés dans la seule partie entière', () => {
    expect(C.money(3.41275, null, 5)).toBe('3,41275');
    expect(C.money(2.9876, null, 4)).toBe('2,9876');
    expect(C.money(1234567.891, 'DT')).toBe('1 234 567,891 DT');
    expect(C.money(1234.5, 'EUR', 2, 'en')).toBe('1,234.50 EUR');
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    expect(app).not.toMatch(/au taux \$\{Number\(C\.rateOf\(d, company\(\)\)\)\.toFixed\(3\)/);
    expect(app).not.toContain('C.money(doc.exchangeRate, null, 3)');
  });

  it('la retenue dit sa base (le TTC hors timbre), sur la pièce imprimée', () => {
    const t = C.computeTotals(facture, societe);
    expect(t.withholdingBase).toBeCloseTo(2885.75, 3);
    expect(t.withholding).toBeCloseTo(43.286, 3);
    expect(t.withholdingBase).toBeCloseTo(t.totalTTC - t.stamp, 3);
    expect(texte(C.documentHtml(facture, { name: 'Client' }, societe))).toMatch(/Retenue à la source 1,5 ?% sur 2 885,750/);
    expect(C.computeTotals({ ...facture, withholdingRate: 0 }, societe).withholdingBase).toBe(0);
  });

  it('« Un produit que je fabrique » coche la FODEC de l\'article, une autre nature la décoche', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    const debut = app.indexOf('choixNature.onchange = () => {');
    const corps = app.slice(debut, app.indexOf('\n        };', debut));
    expect(debut).toBeGreaterThan(0);
    expect(corps.length).toBeLessThan(600);
    expect(corps).toContain("const fabrique = choixNature.value === 'produits';");
    expect(corps).toMatch(/caseFodec\.checked = fabrique; caseFodec\.dispatchEvent\(new Event\('change'/);
  });
});
