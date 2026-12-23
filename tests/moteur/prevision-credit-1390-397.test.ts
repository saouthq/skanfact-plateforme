// 1.390.397 (relecture) — La prévision de trésorerie lit le crédit de TVA reporté.
//
// Elle calculait la TVA de chaque échéance sur ce mois SEUL : « 19,000 DT à sortir » pour janvier, quand la page TVA disait 0,
// parce que le crédit de décembre les couvre. Elle suit maintenant la même chaîne que la page TVA (`versementDuMois`). Et quand
// le cabinet dépose, la chaîne part du crédit de sa dernière déclaration déposée : ses livres portent un crédit d'avant SkanFact
// (rangé au 436400) que nos pièces n'ont pas.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, KC = ecranDeLaPlateforme('compta.js') as Obj;
const JOURS = 100;

// Une entreprise sans salarié : des ventes et des achats à 19 %, sans timbre, tous réglés le jour même.
const entreprise = (ventes: [string, number][], achats: [string, number][]): Obj => ({
  company: { ...C.DEFAULT_COMPANY, name: 'Studio', currency: 'DT', stampFee: 0, regime: 'reel' }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [{ id: 's1', name: 'Bureau' }],
  accounts: [{ id: 'b1', name: 'BIAT', kind: 'banque', opening: 40000, openingDate: '2028-01-01', isDefault: true }], movements: [], recurring: [], fiscalFilings: [], socialFilings: [], advances: [], payslips: [], employees: [],
  documents: ventes.map(([date, ht], i) => ({ id: `f${i}`, type: 'facture', status: 'payée', number: `FAC-${i}`, clientId: 'c1', date, dueDate: date, issuedTs: 1, applyStamp: false, stampFee: 0, lines: [{ label: 'Site', qty: 1, unitPrice: ht, vatRate: 19 }], payments: [] })),
  purchases: achats.map(([date, ht], i) => ({ id: `a${i}`, kind: 'facture', number: `A-${i}`, date, dueDate: date, supplierId: 's1', currency: 'DT', fees: 0, payments: [], lines: [{ label: 'Papier', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' }] })),
  fiscalDeadlines: C.DEFAULT_FISCAL_DEADLINES.map((r: Obj) => ({ ...r, active: r.id === 'tva' })),
});
// La TVA que la prévision fait sortir, mois par mois déclaré (retard compris).
const prevue = (d: Obj, jour: string, o: Obj = {}) => Object.fromEntries((C.cashForecast(d, d.company, JOURS, jour, o) as Obj).events.filter((e: Obj) => e.kind === 'fiscal').map((e: Obj) => {
  const [, y, m] = /@(\d{4})-(\d{2})/.exec(e.id) as unknown as [string, string, string];
  return [Number(m) === 1 ? `${Number(y) - 1}-12` : `${y}-${String(Number(m) - 1).padStart(2, '0')}`, -e.amount];
}));
const page = (d: Obj, mois: string, creditDepose?: unknown) => C.versementDuMois(d, d.company, Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), creditDepose).total as number;

describe('1.390.397 — la prévision et la page TVA disent la même somme', () => {
  it('le crédit de décembre couvre la TVA de janvier : rien à sortir ; celle de février paie ce qui dépasse', () => {
    // Décembre : 9,500 collectée, 57,000 déductible → 47,500 de crédit. Janvier : 19,000 ; février : 38,000.
    const d = entreprise([['2028-12-05', 50], ['2029-01-10', 100], ['2029-02-08', 200]], [['2028-12-12', 300]]);
    expect([page(d, '2029-01'), page(d, '2029-02')]).toEqual([0, 9.5]);
    expect(prevue(d, '2029-02-10')).toEqual({ '2029-02': 9.5 });
    // La somme des jours de la prévision suit : la banque ne perd que ce qui part vraiment.
    const f = C.cashForecast(d, d.company, JOURS, '2029-02-10', {}) as Obj;
    expect(f.events.filter((e: Obj) => e.kind === 'fiscal').map((e: Obj) => e.detail.tva)).toEqual([9.5]);
  });

  it('un tirage : chaque mois à venir ou en retard, d\'une année à l\'autre, au millime', () => {
    let g = 397, dUneAnneeAlAutre = 0;
    const alea = (n: number) => { g = (g * 1103515245 + 12345) % 2147483648; return Math.floor((g / 2147483648) * n); };
    const mois = ['2028-09', '2028-10', '2028-11', '2028-12', '2029-01', '2029-02', '2029-03', '2029-04'];
    for (let k = 0; k < 60; k += 1) {
      const tirer = (): [string, number][] => mois.flatMap((m) => Array.from({ length: alea(3) }, (): [string, number] => [`${m}-${String(1 + alea(28)).padStart(2, '0')}`, (1 + alea(900000)) / 1000]));
      const d = entreprise(tirer(), tirer()), jour = `${mois[4 + alea(3)]}-${String(1 + alea(28)).padStart(2, '0')}`, p = prevue(d, jour);
      const horizon = new Date(Date.parse(jour) + JOURS * 864e5).toISOString().slice(0, 10), limite = (m: string) => C.versementDuMois(d, d.company, Number(m.slice(0, 4)), Number(m.slice(5, 7))).date as string;
      const vus = mois.filter((m) => p[m] !== undefined || (limite(m) >= jour && limite(m) <= horizon));
      expect(vus.length).toBeGreaterThan(1);
      for (const m of vus) expect([k, jour, m, p[m] ?? 0]).toEqual([k, jour, m, page(d, m)]);
      if ((C.reportTvaDebut(d, d.company, '2029') as Obj).montant > 0 && page(d, '2029-01') === 0) dUneAnneeAlAutre += 1;
    }
    expect(dUneAnneeAlAutre).toBeGreaterThan(10);
  });

  it('le cabinet dépose : le crédit rangé au 436400 dans ses livres est lu, sur la prévision et sur la page', () => {
    // Le client n'a que ses pièces : 19,000 collectés en janvier, 38,000 en février. Son cabinet, lui, a repris un crédit de
    // 500,000 au 436700 et l'a rangé au 436400 le 15 janvier, puis déposé janvier.
    const d = entreprise([['2029-01-10', 100], ['2029-02-08', 200], ['2029-03-06', 3000]], []);
    const ligne = (compte: string, debit: number, credit: number) => ({ compte, debit, credit });
    const livre = KC.poserPlanCabinet(Object.assign(KC.livreVide('d', 2029), { plan: [] }), { 436400: 'Crédit de TVA', 436500: 'TVA à payer', 436600: 'TVA déductible', 436700: 'TVA collectée', 101000: 'Capital', 411000: 'Clients', 706000: 'Prestations' }) as Obj;
    livre.ecritures.push(
      { id: 'an', date: '2029-01-01', journal: 'AN', statut: 'validee', lignes: [ligne('436700', 500, 0), ligne('101000', 0, 500)] },
      { id: 'od', date: '2029-01-15', journal: 'OD', statut: 'validee', lignes: [ligne('436400', 500, 0), ligne('436700', 0, 500)] },
      { id: 'vt', date: '2029-01-10', journal: 'VT', statut: 'validee', lignes: [ligne('411000', 119, 0), ligne('706000', 0, 100), ligne('436700', 0, 19)] });
    const cases = KC.declarationMensuelle(livre, '2029-01').cases as Record<string, { montant: number | null }>;
    expect([cases.netAPayer?.montant, cases.creditAReporter?.montant]).toEqual([0, 481]);
    // Ce que le serveur garde du dépôt, tel que l'entreprise le lit.
    const declarations = [{ type: 'mensuelle', periode: '2029-01', deposee: { le: '2029-02-20' }, cases: Object.fromEntries(Object.entries(cases).map(([k, c]) => [k, c.montant === null ? null : c.montant.toFixed(3)])) }];
    const credit = (m: string) => C.creditDuDepot(declarations, m) as number | null;
    expect([credit('2029-01'), credit('2029-02')]).toEqual([481, null]);
    // Janvier déposé à zéro, février couvert (481 − 38 = 443), mars paie 570 − 443 = 127.
    const o = { creditDepose: credit, tvaPayeeAilleurs: (m: string) => (m === '2029-01' ? 0 : false) };
    expect(prevue(d, '2029-02-22', o)).toEqual({ '2029-03': 127 });
    expect(['2029-02', '2029-03'].map((m) => page(d, m, credit))).toEqual([0, 127]);
    // Sans le dépôt lu, nos pièces seules : la page et la prévision restent d'accord.
    expect(prevue(d, '2029-02-22')).toEqual({ '2029-01': 19, '2029-02': 38, '2029-03': 570 });
    // Pas encore déposé, ou la case laissée vide : rien ne s'invente.
    expect([C.creditDuDepot([{ ...declarations[0], deposee: null }], '2029-01'), C.creditDuDepot([{ ...declarations[0], cases: {} }], '2029-01'), C.creditDuDepot(undefined, '2029-01')]).toEqual([null, null, null]);
  });

  it('le dépôt de décembre ouvre janvier ; décembre pas encore déposé, novembre sert', () => {
    const d = entreprise([['2028-11-10', 100], ['2028-12-08', 100], ['2029-01-06', 1000]], []);
    const depots = (par: Record<string, number>) => (m: string) => par[m] ?? null;
    // Décembre déposé avec 90,000 de crédit : janvier paie 190 − 90.
    expect([page(d, '2029-01', depots({ '2028-12': 90 })), (C.reportTvaDebut(d, d.company, '2029', depots({ '2028-12': 90 })) as Obj).source]).toEqual([100, 'depose']);
    // Novembre déposé avec 60,000 : décembre en prend 19, janvier paie 190 − 41.
    expect([page(d, '2028-12', depots({ '2028-11': 60 })), page(d, '2029-01', depots({ '2028-11': 60 }))]).toEqual([0, 149]);
    // Dans un lot, la chaîne des dépôts ne prend pas la place de la nôtre.
    C.enLot(() => { expect([page(d, '2029-01', depots({ '2028-12': 90 })), page(d, '2029-01'), page(d, '2029-01', depots({ '2028-12': 50 }))]).toEqual([100, 190, 140]); });
  });
});
