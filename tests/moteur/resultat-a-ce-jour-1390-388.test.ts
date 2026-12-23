// Un seul résultat à ce jour (1.390.388, Y20). Une agence met en service un ordinateur à 4 200 DT le 2 avril 2029, sur trois
// ans, et lit ses marges le 6 avril : en haut de la page, l'année retirait l'amortissement jusqu'au 31 décembre (1 046,111) ;
// le cumul du mois, plus bas, s'arrêtait à avril. L'écart, 933,333, est huit mois d'amortissement qui n'ont pas eu lieu.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 };
const vente = (n: number, date: string, prix: number) => ({ id: `f${n}`, type: 'facture', number: `FAC-2029-00${n}`, status: 'envoyée', date, clientId: 'c1', currency: 'DT', payments: [], lines: [{ label: 'Site', qty: 1, unitPrice: prix, vatRate: 19 }] });
const dossier = (): Obj => ({ company: co, clients: [{ id: 'c1', name: 'Pâtisserie' }], documents: [vente(1, '2029-02-10', 9000), vente(2, '2029-04-03', 3000)], purchases: [], catalog: [], employees: [], payslips: [],
  assets: [{ id: 'a1', label: 'Ordinateur', amount: 4200, date: '2029-04-02', years: 3, method: 'lineaire' }] });
const annee = { from: '2029-01-01', to: '2029-12-31' };

describe('(1.390.388, Y20) le résultat de l\'année en cours s\'arrête à aujourd\'hui', () => {
  it('le haut de la page, le cumul des mois et la Comptabilité disent le même résultat', () => {
    const d = dossier(), jour = '2029-04-06';
    // Cinq jours d'amortissement, du 2 au 6 avril : 4 200 / 1 080 jours × 5 = 19,444.
    const r = C.simpleResult(d, co, annee, jour), m = C.margeMoisParMois(d, co, 2029, jour);
    expect([r.depreciation, r.resultat]).toEqual([19.444, 11980.556]);
    expect(C.breakEven(d, co, annee, jour).result).toBe(r.resultat);
    expect([m.annee.result, m.dernierCumul, m.ecart]).toEqual([r.resultat, r.resultat, 0]);
    // Le mois d'avril seul, et un mois qui n'a pas commencé.
    expect(C.simpleResult(d, co, { from: '2029-04-01', to: '2029-04-30' }, jour).depreciation).toBe(19.444);
    expect(C.simpleResult(d, co, { from: '2029-06-01', to: '2029-06-30' }, jour).depreciation).toBe(0);
  });
  it('un exercice terminé garde sa dotation entière, celle du tableau des amortissements', () => {
    const d = dossier();
    // Du 2 avril au 31 décembre, 269 jours sur 360 : 4 200 / 1 080 × 269 = 1 046,111.
    expect(C.simpleResult(d, co, annee, '2030-01-15').depreciation).toBe(1046.111);
    expect(C.simpleResult(d, co, annee, '2030-01-15').depreciation).toBe(C.assetTotals(d, 2029).annuity);
  });
});
