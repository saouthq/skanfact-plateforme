// Ce que le compte 411 porte, et pourquoi (1.390.388, Y19). La carte « Reste à encaisser » de la Comptabilité annonçait
// 194,593 DT de plus au 411 ; la balance en portait 191,599 : le trop-perçu d'un client (2,994) manquait. Deux chemins, un
// chiffre : la somme des pièces (`compteClients`) et celle des écritures (`journalEntries`), sur l'exemple de cinq ans et sur
// un petit dossier compté à la main.

import { describe, expect, it } from 'vitest';
import { demo as demoV10, ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const demo = demoV10 as unknown as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 };
const solde411 = (d: Obj, societe: Obj, an: number) => C.round3((C.balanceGenerale(d, societe, { from: `${an}-01-01`, to: `${an}-12-31` }).rows as Obj[])
  .filter((r) => String(r.account).startsWith('411')).reduce((s, r) => s + r.ouverture + r.debit - r.credit, 0));

describe('(1.390.388, Y19) le compte 411 et le reste à encaisser', () => {
  it('la retenue à venir en plus, le trop-perçu et l\'avoir libre en moins', () => {
    const f = (n: number, prix: number, plus: Obj) => ({ id: `f${n}`, type: 'facture', number: `FAC-2029-00${n}`, status: 'envoyée', date: '2029-03-05', dueDate: '2029-04-04', clientId: 'c1', currency: 'DT', payments: [], stampFee: 1,
      lines: [{ label: 'Site', qty: 1, unitPrice: prix, vatRate: 19 }], ...plus });
    const d = { company: co, clients: [{ id: 'c1', name: 'Pâtisserie Nesrine' }], purchases: [], catalog: [], movements: [], accounts: [{ id: 'b', kind: 'banque', isDefault: true, opening: 0, name: 'BIAT' }], employees: [], payslips: [],
      documents: [
        f(1, 2000, { withholdingRate: 3 }),                                                                     // 2 380 + 1 ; retenue 71,400 à venir
        f(2, 100, { status: 'payée', payments: [{ id: 'p', date: '2029-03-20', amount: 122.994, method: 'virement', accountId: 'b' }] }),   // 120,000 dû, 2,994 de trop
        { ...f(3, 10, {}), type: 'avoir', number: 'AVO-2029-001', status: 'émis', applyStamp: false },          // un avoir libre de 11,900
        f(4, 500, { status: 'brouillon', number: '' }),
      ] };
    const c = C.compteClients(d, co);
    expect(c).toEqual({ ouvert: 2309.6, retenue: 71.4, enLeurFaveur: 14.894, ecart: 56.506, solde: 2366.106 });
    expect(solde411(d, co, 2029)).toBe(c.solde);
  });
  // (1.390.390) Les écritures convertissent la facture et chaque règlement à part : le reste converti d'un coup tombait à côté.
  const enEuros = (plus: Obj) => ({ company: co, clients: [{ id: 'c1', name: 'Maison Olivier' }], purchases: [], catalog: [], movements: [], accounts: [], employees: [], payslips: [],
    documents: [{ id: 'f1', type: 'facture', number: 'FAC-2029-001', status: 'partielle', date: '2029-03-05', dueDate: '2029-04-04', clientId: 'c1', currency: 'EUR', exchangeRate: 3.385, stampFee: 1,
      lines: [{ label: 'Site', qty: 1, unitPrice: 1000, vatRate: 19 }], ...plus }] });
  it('en euros, le trop-perçu et la retenue à venir tombent sur la balance, au millime', () => {
    const regle = (amount: number) => [{ id: 'p', date: '2029-03-20', amount, method: 'virement' }];
    // 1 190,30 € × 3,385 = 4 029,166 ; 1 200,00 € = 4 062,000 : 32,834 de trop (9,70 € × 3,385 = 32,835).
    const trop = enEuros({ status: 'payée', payments: regle(1200) });
    expect(C.compteClients(trop, co)).toEqual({ ouvert: 0, retenue: 0, enLeurFaveur: 32.834, ecart: -32.834, solde: -32.834 });
    expect(solde411(trop, co, 2029)).toBe(-32.834);
    // 1 190,00 € à 3 % de retenue, 500 € reçus : 4 028,150 − 1 692,500 − 52,346 = 2 283,304 ; il reste 654,30 €, soit 2 214,806.
    const retenue = enEuros({ applyStamp: false, withholdingRate: 3, payments: regle(500) });
    expect(C.compteClients(retenue, co)).toEqual({ ouvert: 2214.806, retenue: 68.498, enLeurFaveur: 0, ecart: 68.498, solde: 2283.304 });
    expect(solde411(retenue, co, 2029)).toBe(2283.304);
  });
  it('sur l\'exemple de cinq ans, la somme des pièces est le solde des écritures', () => {
    const d = demo.buildDemoData({ ...C.DEFAULT_COMPANY }, '2026-09-28');
    const c = C.compteClients(d, d.company);
    expect(c.ouvert).toBeGreaterThan(1000);
    expect(c.retenue).toBeGreaterThan(0);
    expect(c.solde).toBe(solde411(d, d.company, 2026));
  });
});
