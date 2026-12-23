// Le coût d'une prestation vendue en euros reste en dinars (1.390.388, Y21). Une agence compte une journée à 380 DT et une
// demi-journée à 160 DT. Vendues à Berlin sur un devis à 3,385 puis une facture à 3,392, elles coûtaient 1 903,930 DT au lieu
// de 1 900,000 : le coût passait en euros, au centime, puis revenait en dinars à un autre taux. Montants comptés à la main.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 };
// Comme l'éditeur pose l'article : son prix et son coût au taux du DEVIS, et son coût en dinars.
const ligne = (plus: Obj) => ({ label: 'Journée de développement', itemId: 'j', qty: 5, unitPrice: 484, vatRate: 0, unitCost: C.round3(Math.round(380 / 3.385 * 100) / 100), ...plus });
const facture = (lines: Obj[], plus: Obj = {}) => ({ id: 'f1', type: 'facture', number: 'FAC-2029-021', status: 'envoyée', date: '2029-04-03', clientId: 'b', currency: 'EUR', exchangeRate: 3.392, export: true, payments: [], lines, ...plus });
const dossier = (documents: Obj[], catalog: Obj[] = []) => ({ company: co, clients: [{ id: 'b', name: 'Brandt & Lindner' }], documents, purchases: [], catalog, projects: [], recurring: [], employees: [], payslips: [] });
const cout = (d: Obj) => C.marginBy(d, co, '2029-01-01', '2029-12-31', 'client', 0)[0].cost;

describe('(1.390.388, Y21) le coût d\'une ligne vendue dans une autre devise', () => {
  it('la marge par client compte le coût en dinars, quel que soit le taux de la facture', () => {
    expect(cout(dossier([facture([ligne({ coutBase: 380 })])]))).toBe(1900);
    // Une pièce d'avant n'a que son coût en euros : il se convertit, comme avant (112,26 € × 5 × 3,392 = 1 903,930).
    expect(cout(dossier([facture([ligne({})])]))).toBe(1903.93);
    // Sur la pièce elle-même, la marge se lit dans sa devise, au taux du jour : 380 / 3,392 = 112,03 €.
    const f = facture([ligne({ coutBase: 380 })]), m = C.documentMargin(f, dossier([f]), co);
    expect([m.cost, m.costBase, m.costed]).toEqual([560.15, 1900, 1]);
  });
  it('sans coût sur la ligne, celui de l\'article ne passe pas par l\'euro ; l\'émission le fige en dinars', () => {
    const catalogue = [{ id: 'j', label: 'Journée de développement', unitCost: 380 }];
    const f = facture([ligne({ unitCost: '' })]), d = dossier([f], catalogue);
    expect(cout(d)).toBe(1900);
    C.figerCouts(f, d, co);
    expect(f.lines[0]).toMatchObject({ unitCost: 112.03, coutBase: 380 });
    // L'article change de coût après coup : la facture émise garde le sien.
    (catalogue[0] as Obj).unitCost = 410;
    expect(cout(d)).toBe(1900);
  });
  it('une vente en dinars ne change pas', () => {
    const f = facture([ligne({ unitCost: 380 })], { currency: 'DT', exchangeRate: '', export: undefined });
    expect(cout(dossier([f]))).toBe(1900);
    C.figerCouts(f, dossier([f]), co);
    expect(f.lines[0]).not.toHaveProperty('coutBase');
  });
});
