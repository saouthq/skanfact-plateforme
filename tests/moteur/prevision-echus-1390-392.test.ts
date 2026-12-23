// 1.390.392 — la prévision de trésorerie oubliait ce qui est DÉJÀ échu côté État et salaires (essai de l'agence, Y27, 2 mai 2029) :
// la CNSS du trimestre, la déclaration du mois et les salaires du mois fini s'effaçaient le jour où leur date passait. Une facture en
// retard, elle, restait. L'erreur allait donc toujours dans le sens qui rassure : 11 407,051 DT de trop.
// La règle : tant que rien n'est payé ni marqué déposé, le solde prévu À UNE MÊME DATE ne dépend pas du jour où on le regarde.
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

describe('1.390.392 — ce qui est échu reste dû dans la prévision', () => {
  it('le solde prévu au 15 juin est le même, lu chaque jour du 6 avril au 27 mai, tant que rien n\'est payé', () => {
    const d = agence(), attendu = prevu(d, '2029-04-06').end;
    expect(attendu).toBeLessThan(45_000);
    for (let j = '2029-04-06'; j <= '2029-05-27'; j = C.addDays(j, 1)) expect([j, prevu(d, j).end]).toEqual([j, attendu]);
  });

  it('le 2 mai : la CNSS du trimestre, la déclaration de mars et les salaires d\'avril se comptent aujourd\'hui, en retard', () => {
    const d = agence(), f = prevu(d, '2029-05-02');
    const s = C.payrollSettings(d), fiches = d.employees.map((e: Obj) => C.computePayslip(e, C.saisieDeLaFiche(e, s, { data: d, year: 2029, month: 4 }), s));
    expect(des(f, 'salaire-prevu').filter((e: Obj) => e.late).map((e: Obj) => [e.date, e.id, -e.amount])).toEqual(d.employees.map((e: Obj, i: number) => ['2029-05-02', `${e.id}@2029-04`, fiches[i].net]));
    const cnss = f.events.find((e: Obj) => e.id === 'cnss-2029-T1');
    expect([cnss.date, cnss.late, -cnss.amount]).toEqual(['2029-05-02', true, C.cnssDeclaration(d, 2029, 1).total]);
    const mars = f.events.find((e: Obj) => e.id === C.fiscalFilingId('tva', '2029-04-28'));
    expect([mars.date, mars.late, -mars.amount]).toEqual(['2029-05-02', true, C.tvaEchue(d, d.company, '2029-05-02')[0].amount]);
    expect(f.late.fiscal).toHaveLength(2);
    expect(f.late.sansBulletin).toHaveLength(2);
    // La déclaration d'avril, due le 28/05, garde les retenues des salaires d'avril, sans leurs bulletins.
    const avril = f.events.find((e: Obj) => e.id === C.fiscalFilingId('tva', '2029-05-28'));
    expect(avril.detail.salaires).toBe(C.round3(fiches.reduce((a: number, x: Obj) => a + (x.irpp || 0) + (x.css || 0) + (x.tfp || 0) + (x.foprolos || 0), 0)));
    expect(avril.detail.salaires).toBeGreaterThan(50);
  });

  it('marqué déposé, payé ou établi : la ligne sort, une seule fois', () => {
    const d = agence(), avant = prevu(d, '2029-05-02').end, cnss = C.cnssDeclaration(d, 2029, 1).total;
    d.socialFilings.push({ id: 'cnss-2029-T1', filedAt: '2029-04-14' });
    expect(prevu(d, '2029-05-02').end).toBe(C.round3(avant + cnss));
    const mars = C.tvaEchue(d, d.company, '2029-05-02')[0];
    // Chez un cabinet qui dépose : seuls les mois que ses livres disent dus.
    expect(prevu(d, '2029-05-02', { tvaEchue: () => false }).end).toBe(C.round3(avant + cnss + mars.amount));
    expect(prevu(d, '2029-05-02', { tvaEchue: (m: string) => m === '2029-03' }).end).toBe(C.round3(avant + cnss));
    expect(prevu(d, '2029-05-02', { tvaEchue: false }).end).toBe(C.round3(avant + cnss + mars.amount));
    // Le bulletin d'avril établi remplace l'estimation : le même net, dû aujourd'hui.
    const s = C.payrollSettings(d), e = d.employees[0], c = C.computePayslip(e, C.saisieDeLaFiche(e, s, { data: d, year: 2029, month: 4 }), s), f0 = prevu(d, '2029-05-02').end;
    d.payslips.push({ id: 'e1-4', employeeId: 'e1', year: 2029, month: 4, computed: c });
    expect(prevu(d, '2029-05-02').end).toBe(f0);
    expect(prevu(d, '2029-05-02').late.sansBulletin).toHaveLength(1);
  });

  it('un mois plus ancien, sans bulletin, n\'est ni réclamé ni estimé : la prévision suit ce que l\'accueil réclame', () => {
    const d = agence(), s = C.payrollSettings(d), f = prevu(d, '2029-06-04', {}), long = C.cashForecast(d, d.company, 60, '2029-06-04') as Obj;
    const cotisations = d.employees.reduce((a: number, e: Obj) => { const x = C.computePayslip(e, C.saisieDeLaFiche(e, s, { data: d, year: 2029, month: 5 }), s); return a + (x.cnssEmployee || 0) + (x.cnssEmployer || 0) + (x.accident || 0); }, 0);
    // Le 4 juin : mai manque et se compte ; avril, plus ancien, non. La CNSS du 2e trimestre porte donc mai et juin.
    expect(f.late.sansBulletin.map((e: Obj) => e.id)).toEqual(['e1@2029-05', 'e2@2029-05']);
    expect(-long.events.find((e: Obj) => e.id === 'cnss-2029-T2').amount).toBeCloseTo(2 * cotisations, 2);
  });

  // (1.390.393, essai de l'agence) Les factures de contrat du 1er mai, pas encore générées, n'étaient nulle part : 500,800 de moins.
  it('une facture de contrat due et pas générée se compte comme si elle partait aujourd\'hui, et l\'accueil en dit le même nombre', () => {
    const d = agence(), contrat: Obj = { id: 'r1', clientId: 'c1', active: true, every: 'mois', day: 1, nextDate: '2029-04-01', subject: 'Maintenance {mois}', lines: [{ label: 'Maintenance', qty: 1, unitPrice: 420, vatRate: 19 }], currency: 'DT' };
    d.recurring = [contrat];
    const lignes = (jour: string, plus: Obj = {}) => prevu({ ...d, recurring: [{ ...contrat, ...plus }] }, jour).events.filter((e: Obj) => e.kind === 'contrat').map((e: Obj) => [e.date, e.amount, e.aGenerer, e.label]);
    // Trente jours pour payer. Avant leur date : à leur échéance. 420 à 19 % et le timbre : 500,800 chacune.
    expect(lignes('2029-03-25')).toEqual([['2029-05-01', 500.8, false, 'Maintenance avril 2029'], ['2029-05-31', 500.8, false, 'Maintenance mai 2029']]);
    // Le 2 mai, avril et mai restent à faire : datées du jour, elles échoient le 1er juin, et disent leur mois.
    expect(lignes('2029-05-02')).toEqual([['2029-06-01', 500.8, true, 'Maintenance avril 2029'], ['2029-06-01', 500.8, true, 'Maintenance mai 2029']]);
    // Un contrat qui émet seul date sa facture de sa période ; suspendu, ou fini avant, il ne compte rien.
    expect(lignes('2029-05-02', { emettreSeul: true })).toEqual([['2029-05-02', 500.8, false, 'Maintenance avril 2029'], ['2029-05-31', 500.8, false, 'Maintenance mai 2029']]);
    expect([lignes('2029-05-02', { active: false }), lignes('2029-05-02', { endDate: '2029-03-31' })]).toEqual([[], []]);
    const f = prevu(d, '2029-05-02');
    expect(C.round3(f.end - prevu({ ...d, recurring: [] }, '2029-05-02').end)).toBe(1001.6);
    expect(f.late.contrats).toHaveLength(2);
    expect(C.todoList(d, d.company, '2029-05-02').find((x: Obj) => x.id === 'contrats')).toMatchObject({ label: '2 factures de contrat à générer', count: 2 });
  });

  // (S41, essai de la boutique) Comptabilité → Achats marquait « retard » deux factures qui échoient dans quatre et dix-huit jours.
  it('le journal des achats dit « à payer » avant l\'échéance, « retard » après', () => {
    const d = agence(), jour = C.today(), ligne = [{ label: 'Écran', qty: 1, unitPrice: 340.5, vatRate: 19 }];
    const achat = (id: string, dueDate: string): Obj => ({ id, kind: 'facture', supplierId: 's1', number: id, date: C.addDays(jour, -40), dueDate, currency: 'DT', lines: ligne, fees: 0, payments: [] });
    d.purchases.push(achat('a-venir', C.addDays(jour, 4)), achat('jour-meme', jour), achat('echue', C.addDays(jour, -1)));
    const statuts = C.purchaseJournal(d, d.company, { from: C.addDays(jour, -60), to: jour }).map((r: Obj) => [r.number, r.status]);
    expect(Object.fromEntries(statuts)).toEqual({ 'a-venir': 'à payer', 'jour-meme': 'à payer', echue: 'retard' });
  });

  it('un salarié saisi ce mois-ci, ou sorti avant, ne laisse pas de salaire en retard ; en janvier, décembre se lit', () => {
    const d = agence();
    d.employees[1].endDate = '2029-03-31';
    expect(prevu(d, '2029-05-02').late.sansBulletin.map((e: Obj) => e.id)).toEqual(['e1@2029-04']);
    const neuve: Obj = { ...agence(), payslips: [] };
    neuve.employees = [{ ...salarie('n', 'Nour', 1500), saisiLe: '2029-05-02' }];
    expect(prevu(neuve, '2029-05-02').late.sansBulletin).toEqual([]);
    // Rien ne dit depuis quand la paie se fait ici (une fiche d'avant, aucun bulletin) : aucun salaire n'est inventé en retard.
    neuve.employees = [{ ...salarie('n', 'Nour', 1500), saisiLe: '' }];
    expect(prevu(neuve, '2029-05-02').late.sansBulletin).toEqual([]);
    const an = agence();
    const f = C.cashForecast({ ...an, payslips: an.payslips.map((p: Obj) => ({ ...p, year: 2028, month: p.month + 8 })) }, an.company, 30, '2029-01-04') as Obj;
    expect(f.late.sansBulletin.map((e: Obj) => e.id)).toEqual(['e1@2028-12', 'e2@2028-12']);
  });
});
