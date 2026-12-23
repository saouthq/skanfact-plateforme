// 1.390.396 — la relecture d'avant la mise en ligne a trouvé six chiffres que la prévision de trésorerie disait mal : une déclaration
// déposée à zéro par le cabinet comptée en retard, un salaire noté par un mouvement sorti deux fois, les retenues et la CNSS sans
// bulletin perdues le lendemain de leur échéance, « 0,000 DT en retard », et le brouillon d'un contrat sorti de la prévision.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const HORIZON = '2029-06-15';
const jours = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const salarie = (id: string, name: string, base: number): Obj => ({ id, name, baseSalary: base, grossSalary: base, salary: base, hireDate: '2028-01-03', active: true, contract: 'CDI', children: 0, saisiLe: '2029-01-02' });

// Janvier à mars ont leurs bulletins, payés ; avril n'en a pas encore. Une vente et un achat par mois, à 19 %.
function agence(): Obj {
  const d: Obj = {
    company: { ...C.DEFAULT_COMPANY, name: 'Studio', currency: 'DT', stampFee: 1, regime: 'reel' }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [{ id: 's1', name: 'Bureau' }],
    accounts: [{ id: 'b1', name: 'BIAT', kind: 'banque', opening: 40000, openingDate: '2029-01-01', isDefault: true }],
    documents: [], purchases: [], movements: [], recurring: [], fiscalFilings: [], socialFilings: [], advances: [], payslips: [],
    employees: [salarie('e1', 'Amel', 1850.5), salarie('e2', 'Karim', 1234.567)],
    fiscalDeadlines: C.DEFAULT_FISCAL_DEADLINES.map((r: Obj) => ({ ...r, active: true })),
  };
  const s = C.payrollSettings(d);
  for (const m of [1, 2, 3]) for (const e of d.employees) {
    const c = C.computePayslip(e, C.saisieDeLaFiche(e, s, { data: d, year: 2029, month: m }), s);
    d.payslips.push({ id: `${e.id}-${m}`, employeeId: e.id, year: 2029, month: m, computed: c, paidDate: `2029-0${m}-28`, paidMethod: 'virement' });
  }
  for (const m of [1, 2, 3, 4]) d.documents.push({ id: `f${m}`, type: 'facture', status: 'payée', number: `FAC-2029-00${m}`, clientId: 'c1', date: `2029-0${m}-12`, dueDate: `2029-0${m}-12`, issuedTs: 1, applyStamp: true, stampFee: 1, lines: [{ label: 'Site', qty: 1, unitPrice: 2345.678 + m, vatRate: 19 }], payments: [] });
  for (const f of d.documents) f.payments = [{ id: `p${f.id}`, date: f.date, amount: C.computeTotals(f, d.company).netToPay, method: 'virement' }];
  // Janvier et février sont déposées et payées ; mars, due le 28/04, ne l'est pas.
  d.fiscalFilings.push({ id: C.fiscalFilingId('tva', '2029-02-28'), at: 1 }, { id: C.fiscalFilingId('tva', '2029-03-28'), at: 1 });
  return d;
}
const prevu = (d: Obj, jour: string, o: Obj = {}) => C.cashForecast(d, d.company, jours(jour, HORIZON), jour, o) as Obj;
const des = (f: Obj, kind: string) => f.events.filter((e: Obj) => e.kind === kind);

describe('1.390.396 — six chiffres de la prévision', () => {
  const TVA_AVRIL = C.fiscalFilingId('tva', '2029-05-28'), TVA_MARS = C.fiscalFilingId('tva', '2029-04-28');
  const net = (d: Obj, e: Obj, m: number) => C.computePayslip(e, C.saisieDeLaFiche(e, C.payrollSettings(d), { data: d, year: 2029, month: m }), C.payrollSettings(d));

  it('déposée par le cabinet : ce que SES livres font verser, jamais notre calcul ; la part des salaires s\'ajoute', () => {
    const d = agence(), nous = prevu(d, '2029-05-02');
    const mars = (o: Obj) => { const e = prevu(d, '2029-05-02', o).events.find((x: Obj) => x.id === TVA_MARS); return e ? -e.amount : 0; };
    const salaires = C.partPaieDuMois ? C.partPaieDuMois(d, 2029, 3) : C.tvaEchue(d, d.company, '2029-05-02')[0].salaires;
    expect(salaires).toBeGreaterThan(50);
    // Déposée à zéro (un crédit de TVA) : il ne reste que les retenues sur les salaires, qui se paient à part.
    expect(mars({ tvaEchue: (m: string) => (m === '2029-03' ? 0 : false) })).toBe(salaires);
    expect(mars({ tvaEchue: (m: string) => (m === '2029-03' ? 20.5 : false) })).toBe(C.round3(20.5 + salaires));
    expect(mars({ tvaEchue: () => true })).toBe(-nous.events.find((x: Obj) => x.id === TVA_MARS).amount);
    d.socialFilings.push({ id: 'dm-2029-03', filedAt: '2029-04-20' });
    expect(mars({ tvaEchue: () => 0 })).toBe(0);
    // La même règle sur la déclaration qui arrive (avril, le 28 mai).
    const avril = (o: Obj) => { const e = prevu(d, '2029-05-02', o).events.find((x: Obj) => x.id === TVA_AVRIL); return e ? -e.amount : 0; };
    const retenues = nous.events.find((x: Obj) => x.id === TVA_AVRIL).detail.salaires;
    expect(avril({ tvaPayeeAilleurs: () => 0 })).toBe(retenues);
    expect(avril({ tvaPayeeAilleurs: () => 33.25 })).toBe(C.round3(33.25 + retenues));
    expect(avril({ tvaPayeeAilleurs: () => true })).toBe(0);
    expect(avril({ tvaPayeeAilleurs: () => false })).toBe(-nous.events.find((x: Obj) => x.id === TVA_AVRIL).amount);
  });

  it('un salaire noté par un mouvement, sans bulletin, ne sort pas deux fois ; en partie, le reste sort', () => {
    const d = agence(), [amel, karim] = d.employees as [Obj, Obj], nA = net(d, amel, 4).net, nK = net(d, karim, 4).net;
    const deja = (dates: [string, number][]) => { d.movements = dates.map(([date, amount], i) => ({ id: `m${i}`, kind: 'salaire', date, amount, accountId: 'b1', label: 'Salaires avril' })); return des(prevu(d, '2029-05-02'), 'salaire-prevu').filter((e: Obj) => String(e.id).endsWith('2029-04')).map((e: Obj) => -e.amount); };
    expect(deja([])).toEqual([nA, nK]);
    expect(deja([['2029-04-30', nA]])).toEqual([nK]);
    expect(deja([['2029-05-01', C.round3(nA + nK)]])).toEqual([]);
    expect(deja([['2029-04-30', C.round3(nA + 100)]])).toEqual([C.round3(nK - 100)]);
    // Le salaire de mars versé le 3 avril ne paie pas avril ; un mouvement d'une autre nature non plus.
    expect(deja([['2029-04-03', 5000]])).toEqual([nA, nK]);
    d.movements = [{ id: 'x', kind: 'impot', date: '2029-04-30', amount: 5000, accountId: 'b1', label: 'Impôt' }];
    expect(des(prevu(d, '2029-05-02'), 'salaire-prevu').filter((e: Obj) => String(e.id).endsWith('2029-04'))).toHaveLength(2);
  });

  it('la CNSS ou l\'impôt notés à la main sous « Salaires et charges » ne paient aucun salaire', () => {
    const d = agence(), [amel, karim] = d.employees as [Obj, Obj], nA = net(d, amel, 4).net, nK = net(d, karim, 4).net;
    const reste = (plus: Obj) => { d.movements = [{ id: 'm', kind: 'salaire', date: '2029-04-16', amount: 2112.785, accountId: 'b1', ...plus }]; return des(prevu(d, '2029-04-20'), 'salaire-prevu').filter((e: Obj) => String(e.id).endsWith('2029-04')).map((e: Obj) => -e.amount); };
    expect(reste({ compte: '4531', label: 'Règlement' })).toEqual([nA, nK]);
    expect(reste({ compte: '4321' })).toEqual([nA, nK]);
    expect(reste({ compte: '6470', label: 'Charges du trimestre' })).toEqual([nA, nK]);
    expect(reste({ compte: '471', label: 'CNSS 1er trimestre' })).toEqual([nA, nK]);
    for (const label of ['CNSS 1er trimestre', 'Impôts sur salaires', 'Retenue à la source mars', 'TFP et FOPROLOS', 'Cotisations T1', 'Charges sociales T1', 'C.N.S.S. T1', 'I.R.P.P. mars', 'CNSS_T1', 'Sécurité sociale T1', 'Part patronale T1', 'RS sur salaires mars', 'Déclaration mensuelle mars', 'Salaires et charges : CNSS']) expect(reste({ label }), label).toEqual([nA, nK]);
    // Un vrai salaire, dit par sa contrepartie ou par rien : il ne sort toujours qu'une fois.
    const verse = C.round3(nK - (2112.785 - nA));
    expect(verse).toBeGreaterThan(0);
    for (const plus of [{ compte: '425', label: 'CNSS' }, { compte: '421' }, { compte: '640' }, { label: 'Salaires avril' }, { label: 'Règlement cassette' }, { label: 'Salaire avril, retenues déduites' }, { label: 'Virement salaires avril hors CNSS' }, { compte: '471', label: 'Extra du 16' }, {}]) expect(reste(plus), JSON.stringify(plus)).toEqual([verse]);
  });

  it('sans bulletin d\'avril : les retenues restent dues le 29 mai comme le 28', () => {
    const d = agence();
    d.fiscalFilings.push({ id: TVA_MARS, at: 1 }); d.socialFilings.push({ id: 'cnss-2029-T1', filedAt: '2029-04-14' });
    const le = (j: string) => { const e = prevu(d, j).events.find((x: Obj) => x.id === TVA_AVRIL); return e ? -e.amount : 0; };
    const retenues = d.employees.reduce((a: number, e: Obj) => { const x = net(d, e, 4); return C.round3(a + (x.irpp || 0) + (x.css || 0) + (x.tfp || 0) + (x.foprolos || 0)); }, 0);
    expect(retenues).toBeGreaterThan(50);
    expect(le('2029-05-29')).toBe(le('2029-05-28'));
    // Aucune vente en avril : la déclaration n'est faite que de ces retenues, et elle reste.
    d.documents = d.documents.filter((x: Obj) => x.id !== 'f4'); d.purchases = [];
    expect([le('2029-05-28'), le('2029-05-29')].map((x) => x > 0)).toEqual([true, true]);
  });

  it('un trimestre de CNSS sans aucun bulletin (entrés en mars) reste dû le lendemain de son échéance ; un trimestre à zéro ne réclame rien', () => {
    const d = agence();
    d.payslips = []; d.employees = [{ ...salarie('e1', 'Amel', 1850.5), hireDate: '2029-03-01', saisiLe: '2029-03-02' }];
    const cnss = (j: string) => { const e = prevu(d, j).events.find((x: Obj) => x.id === 'cnss-2029-T1'); return e ? -e.amount : 0; };
    const x = net(d, d.employees[0], 3), attendu = C.round3((x.cnssEmployee || 0) + (x.cnssEmployer || 0) + (x.accident || 0));
    expect(attendu).toBeGreaterThan(300);
    expect([cnss('2029-04-15'), cnss('2029-04-16')]).toEqual([attendu, attendu]);
    d.socialFilings.push({ id: 'cnss-2029-T1', filedAt: '2029-04-14' });
    expect(cnss('2029-04-16')).toBe(0);
    // Toutes les cotisations à zéro : pas de ligne « 0,000 en retard ».
    const z = agence(); z.payslips.forEach((p: Obj) => { p.computed = { ...p.computed, cnssEmployee: 0, cnssEmployer: 0, accident: 0, total: 0 }; });
    expect(prevu(z, '2029-05-02').events.filter((e: Obj) => e.id === 'cnss-2029-T1')).toEqual([]);
  });

  it('un brouillon tiré d\'un contrat garde son argent dans la prévision, une fois ; un brouillon ordinaire, non', () => {
    const d = agence(), base = prevu(d, '2029-05-02').end;
    const ligne = { label: 'Abonnement', qty: 1, unitPrice: 420.35, vatRate: 19 };
    const contrat = { id: 'r1', clientId: 'c1', subject: 'Abonnement {mois}', every: 'month', day: 1, nextDate: '2029-05-01', active: true, endDate: '2029-05-31', lines: [ligne], currency: 'DT' };
    d.recurring = [contrat];
    const avant = prevu(d, '2029-05-02').end;
    expect(avant).toBeGreaterThan(base);
    const inv = C.buildRecurringInvoice(contrat, '2029-05-02', d.company, d.clients[0], '2029-05-01');
    d.recurring = [{ ...contrat, nextDate: '2029-06-01' }];
    d.documents.push({ ...inv, id: 'b1', type: 'facture', status: 'brouillon', number: '' });
    const apres = prevu(d, '2029-05-02');
    expect(apres.end).toBe(avant);
    expect(apres.events.find((e: Obj) => e.id === 'b1')).toMatchObject({ kind: 'contrat', aEmettre: true });
    d.documents.at(-1).recurringId = '';
    expect(prevu(d, '2029-05-02').end).toBe(base);
  });
});
