// Une pièce en anglais, lue par un client de Berlin (1.390.388, Y8) : « 1 forfait », « 2 jours », « 1 EUR = 3.385 DT » et
// l'avoir qui « Cancels / corrects Facture FAC-… » restaient en français. Ses unités, son slogan et son pied se disent en
// anglais, et le dinar s'écrit « TND ». La même pièce en français ne change pas d'un mot.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  documentHtml: (d: Obj, c: Obj, s: Obj, o: Obj) => string; uniteAnglaise: (n: number, u: string) => string; uniteAccordee: (n: number, u: string) => string;
  LINE_UNITS: [string, string][]; money: (n: number, d: string, dec: null, l?: string) => string; docLabel: (t: string, s: Obj, l?: string) => string;
  releveClient: (d: Obj, id: string, s: Obj, o?: Obj) => Obj; releveHtml: (r: Obj, s: Obj, o?: Obj) => string;
};
const lisible = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/[\s\u00a0]+/g, ' ');
const societe = { name: 'Studio Kairos SUARL', matricule: '1234567A/A/M/000', address: '12 rue du Lac', currency: 'DT', stampFee: 1, capital: '10000', tagline: 'Sites et identités', footer: 'Merci de votre confiance' };
const client = { id: 'c1', name: 'Nordwind Studio GmbH', city: 'Berlin', country: 'Germany', currency: 'EUR' };
const ligne = (label: string, qty: number, unit: string) => ({ label, description: '', qty, unit, unitPrice: 100, vatRate: 0 });
const facture = { id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', lang: 'en', date: '2026-12-01', dueDate: '2026-12-31', clientId: 'c1', currency: 'EUR', exchangeRate: 3.385, regimeTva: 'reel', applyStamp: false, withholdingRate: 0, discountRate: 0,
  lines: [ligne('Landing page', 1, 'forfait'), ligne('Design', 2, 'j'), ligne('Workshop', 0.5, 'demi-journée'), ligne('Prints', 3, 'boîte'), ligne('Cable', 12, 'ml'), ligne('Glue', 4, 'kg'), ligne('Stands', 2, 'stand')] };

describe('1.390.388 : une pièce en anglais parle anglais', () => {
  it('ses unités, son cours, son pied et son slogan', () => {
    const lu = lisible(C.documentHtml(facture, client, { ...societe, taglineEn: 'Websites and identities', footerEn: 'Thank you for your trust' }, {}));
    for (const x of ['1 flat fee', '2 days', '0.5 half days', '3 boxes', '12 linear m', '4 kg', '2 stand ', '1 EUR = 3.385 TND', 'Websites and identities', 'Thank you for your trust', 'Share capital 10,000 TND']) expect(lu).toContain(x);
    expect(lu).not.toMatch(/forfait|jour|\bDT\b|Merci|Sites et/);
    // Sans version anglaise, celle des pièces en français : une ligne de plus vaut mieux qu'un trou.
    const sans = lisible(C.documentHtml(facture, client, { ...societe, taglineEn: '  ' }, {}));
    expect(sans).toContain('Sites et identités');
    expect(sans).toContain('Merci de votre confiance');
  });

  it('la même pièce en français garde ses mots, et le dinar « DT »', () => {
    const lu = lisible(C.documentHtml({ ...facture, lang: 'fr' }, client, { ...societe, taglineEn: 'Websites', footerEn: 'Thank you' }, {}));
    for (const x of ['1 forfait', '2 j', '3 boîtes', '1 EUR = 3,385 DT', 'Sites et identités', 'Merci de votre confiance']) expect(lu).toContain(x);
    expect(lu).not.toMatch(/Websites|Thank you|TND/);
    expect(C.money(1200, 'DT', null)).toBe('1\u00a0200,000\u00a0DT');
    expect(C.money(1200, 'DT', null, 'en')).toBe('1,200.000\u00a0TND');
  });

  it('le total en dinars, l\'avoir et le relevé aussi', () => {
    const dinars = { ...facture, currency: 'DT', exchangeRate: '' };
    expect(C.documentHtml(dinars, client, societe, {})).toMatch(/<span class="gl">Amount due<\/span><span class="gv num">[\d,.]+<small>TND<\/small>/);
    const avoir = lisible(C.documentHtml({ ...dinars, type: 'avoir', number: 'AVO-2026-001', creditOfNumber: 'FAC-2026-001' }, client, societe, {}));
    expect(avoir).toContain('Invoice FAC-2026-001');
    expect(avoir).not.toContain('Facture');
    const data = { company: societe, clients: [{ ...client, currency: 'DT', lang: 'en' }], documents: [dinars], purchases: [], payments: [] };
    const releve = lisible(C.releveHtml(C.releveClient(data, 'c1', societe, { natif: true }), societe));
    expect(releve).toMatch(/[\d,.]+ TND/);
    expect(releve).not.toMatch(/\bDT\b/);
  });

  it('chaque unité de la liste a son mot anglais, ou se lit pareil', () => {
    const pareil = ['h', 'm²', 'm³', 'kg', 'L', 'km'], memeMot = ['licence', 'lot', 'carton', 'page'];
    for (const [code] of C.LINE_UNITS) expect([code, C.uniteAnglaise(1, code) === code]).toEqual([code, pareil.includes(code) || memeMot.includes(code)]);
    expect(pareil.map((x) => C.uniteAnglaise(5, x))).toEqual(pareil);
    // Un mot tapé à la main, au pluriel ou avec une majuscule, se reconnaît ; un autre s'imprime tel qu'écrit.
    expect(['Forfait', 'jours', 'personnes', 'kit'].map((x) => C.uniteAnglaise(3, x))).toEqual(['flat fees', 'days', 'people', 'kit']);
    expect(C.uniteAccordee(3, 'forfait')).toBe('forfaits');
  });
});
