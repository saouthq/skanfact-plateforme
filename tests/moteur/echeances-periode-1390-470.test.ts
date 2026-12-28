// 1.390.470 (constat 159 de Skander, 28/12/2026) : « Ce qui arrive » annonçait, sur 60 jours, la déclaration du 28/12 et la CNSS du 15/01 ; la
// déclaration du 28/01, la plus chère de la période, était comptée dans la courbe et absente de la liste. La liste dit maintenant chaque
// échéance de la période, sous le nom qu'elle a dans Comptabilité › Échéances ; « À faire » garde la prochaine de chaque règle.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const vente = (id: string, date: string, ht: number): Obj => ({ id, type: 'facture', status: 'envoyée', number: `FAC-${id}`, clientId: 'c', date, dueDate: date, issuedTs: 1, stampFee: 1, currency: 'DT', exchangeRate: 1, payments: [], lines: [{ label: 'Site', qty: 1, unitPrice: ht, vatRate: 19 }] });
const studio = (plus: Obj = {}): Obj => ({ company: { ...C.DEFAULT_COMPANY, name: 'Studio', currency: 'DT', stampFee: 1, taxRegime: 'reel' }, clients: [{ id: 'c', name: 'Hôtel' }], suppliers: [], catalog: [], movements: [], recurring: [], payslips: [], purchases: [],
  accounts: [{ id: 'b', name: 'Banque', kind: 'banque', openingDate: '2026-11-01', opening: 5000 }], employees: [{ id: 'e', name: 'Ali', hireDate: '2026-01-01' }], documents: [vente('1', '2026-11-09', 1000), vente('2', '2026-12-09', 5845.4)],
  fiscalFilings: [], socialFilings: [], fiscalDeadlines: (C.DEFAULT_FISCAL_DEADLINES as Obj[]).map((r) => ({ ...r, active: ['tva', 'cnss'].includes(String(r.id)) })), ...plus });
const prevision = (d: Obj, jours: number, t: string) => C.cashForecast(d, d.company, jours, t) as Obj;
const liste = (f: Obj) => (f.fiscal as Obj[]).map((x) => [x.date, x.nom]);

describe('1.390.470 : les échéances fiscales de la période', () => {
  it('toutes celles des soixante jours, sous le nom de la page « Échéances », et chaque montant de la courbe a sa ligne', () => {
    const f = prevision(studio(), 60, '2026-12-24');
    expect(liste(f)).toEqual([['2026-12-28', 'Déclaration de novembre'], ['2027-01-15', 'CNSS du 4e trimestre'], ['2027-01-28', 'Déclaration de décembre']]);
    const fiscaux = (f.events as Obj[]).filter((e) => e.kind === 'fiscal');
    expect(fiscaux.map((e) => [e.date, e.label, e.amount])).toEqual([['2026-12-28', 'Déclaration de novembre', -191], ['2027-01-28', 'Déclaration de décembre', -1111.626]]);
    expect(fiscaux.every((e) => (f.fiscal as Obj[]).some((x) => x.filingId === e.id && x.date === e.date))).toBe(true);
    // Sur six mois : une ligne par mois, et la CNSS de deux trimestres.
    expect(liste(prevision(studio(), 180, '2026-12-24')).map((x) => x[1])).toEqual(['Déclaration de novembre', 'CNSS du 4e trimestre', 'Déclaration de décembre', 'Déclaration de janvier 2027', 'Déclaration de février 2027',
      'CNSS du 1er trimestre 2027', 'Déclaration de mars 2027', 'Déclaration d\'avril 2027']);
  });

  it('une déclaration déposée quitte la liste, la suivante reste ; en janvier, décembre dit son année', () => {
    expect(liste(prevision(studio({ fiscalFilings: [{ id: 'tva@2026-12-28', at: 1 }] }), 60, '2026-12-24'))).toEqual([['2027-01-15', 'CNSS du 4e trimestre'], ['2027-01-28', 'Déclaration de décembre']]);
    const f = prevision(studio(), 30, '2027-01-04');
    expect(liste(f)).toEqual([['2027-01-15', 'CNSS du 4e trimestre 2026'], ['2027-01-28', 'Déclaration de décembre 2026']]);
    expect((f.late.fiscal as Obj[]).map((e) => e.label)).toEqual(['Déclaration de novembre 2026 (en retard)']);
  });

  it('payée par le cabinet, une déclaration quitte la liste comme la courbe ; déposée et pas payée, elle y reste avec ce qu\'il a déclaré', () => {
    const d = studio(), chez = (dit: boolean | number) => C.cashForecast(d, d.company, 60, '2026-12-24', { tvaPayeeAilleurs: (p: string) => (p === '2026-11' ? dit : false) }) as Obj;
    const novembre = (f: Obj) => (f.events as Obj[]).filter((e) => e.kind === 'fiscal' && e.date === '2026-12-28').map((e) => e.amount);
    expect(liste(chez(true))).toEqual([['2027-01-15', 'CNSS du 4e trimestre'], ['2027-01-28', 'Déclaration de décembre']]);
    expect(novembre(chez(true))).toEqual([]);
    expect(liste(chez(605.262))[0]).toEqual(['2026-12-28', 'Déclaration de novembre']);
    expect(novembre(chez(605.262))).toEqual([-605.262]);
  });

  it('« À faire » rappelle la prochaine de chaque règle, sous le même nom que la page « Échéances »', () => {
    const d = studio(), fiscal = (C.todoList(d, d.company, '2026-12-24', {}) as Obj[]).find((x) => x.id === 'fiscal');
    expect(fiscal?.detail).toBe('Déclaration de novembre le 28/12/2026');
    expect((C.upcomingFiscal(d, '2026-12-24', 60) as Obj[]).map((x) => x.date)).toEqual(['2026-12-28', '2027-01-15']);
    const page = C.pageDesEcheances(d, { today: '2026-12-24', jours: 60 }) as Obj, noms = (page.aVenir as Obj[]).map((x) => C.nomDeLaDeclaration(x, '2026-12-24'));
    expect(noms).toEqual(['Déclaration de novembre', 'CNSS du 4e trimestre', 'Déclaration de décembre']);
  });
});
