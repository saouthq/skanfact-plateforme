// 1.390.462 — La page « Échéances » : ce qui est en retard, ce qui arrive, ce qui est déposé, UNE ligne par déclaration. Avant, un mois payé depuis
// « Le mois » y était deux fois, un mois d'avant le cabinet passait pour son retard, et le mois en cours n'avait pas de montant.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-27';
const vente = (id: string, date: string, ht: number): Obj => ({ id, type: 'facture', status: 'envoyée', number: `FAC-${id}`, clientId: 'c1', date, dueDate: date, issuedTs: 1, applyStamp: true, stampFee: 1, withholdingRate: 0, payments: [], currency: 'DT', regimeTva: 'reel', discountRate: 0, lines: [{ id: 'l', label: 'Étude', qty: 1, unitPrice: ht, vatRate: 19 }] });
const fiche = (id: string, brut: number, an: number, mois: number): Obj => { const s = { gross: brut, year: an, month: mois }; return { id: `b-${id}-${mois}`, employeeId: id, ...s, computed: C.computePayslip({ grossSalary: brut }, s, C.payrollSettings({})), paidDate: '' }; };
const studio = (plus: Obj = {}): Obj => ({
  company: { ...C.DEFAULT_COMPANY, name: 'Studio', formeJuridique: 'morale', currency: 'DT', stampFee: 1 }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [], purchases: [], movements: [], accounts: [], recurring: [], fiscalFilings: [], socialFilings: [],
  employees: [{ id: 'e1', name: 'Amel', grossSalary: 1450, hireDate: '2026-07-01', active: true }], payslips: [7, 8, 9, 10, 11].map((m) => fiche('e1', 1450, 2026, m)),
  documents: [vente('1', '2026-09-10', 1300.4), vente('2', '2026-10-08', 1500), vente('3', '2026-11-21', 1249.5), vente('4', '2026-12-05', 800)], closedUntil: '2026-08-31', ...plus,
});
const page = (d: Obj, o: Obj = {}) => C.pageDesEcheances(d, { today: JOUR, company: d.company, ...o }) as { retards: Obj[]; avant: Obj[]; aVenir: Obj[]; faites: Obj[]; regles: Obj[] };
const cles = (L: Obj[]) => L.map((x) => x.cle);
const at = (jour: string) => Date.parse(`${jour}T10:00:00+01:00`);

describe('1.390.462 — les échéances, une ligne par déclaration', () => {
  it('en retard : les mêmes déclarations et les mêmes montants que « À faire », la plus ancienne d\'abord', () => {
    const d = studio(), p = page(d), cal = (C.calendrierFiscal(d, JOUR, 120, { company: d.company }) as Obj[]).filter((x) => x.retard);
    expect(cles(p.retards)).toEqual(['tva-2026-08', 'cnss-2026-T3', 'tva-2026-09', 'tva-2026-10']);
    expect(p.retards.map((x) => [x.limite, x.montant])).toEqual([...cal].sort((a, b) => a.date.localeCompare(b.date)).map((x) => [x.date, x.amount]));
    // Août n'a pas de vente, mais un salaire : sa déclaration fait verser l'impôt retenu.
    expect(p.retards[0]?.montant).toBeGreaterThan(0);
    // La déclaration d'employeur récapitule ce qui est déjà versé : en retard, elle ne réclame aucun montant.
    const avant = studio({ payslips: [...studio().payslips, fiche('e1', 1450, 2025, 11), fiche('e1', 1450, 2025, 12)], socialFilings: [{ id: 'cnss-2025-T4', filedAt: '2026-01-10' }] });
    expect(page(avant).retards.filter((x) => x.regle === 'employeur').map((x) => [x.cle, x.montant, x.label])).toEqual([['employeur-2025', null, expect.stringContaining('2025')]]);
  });

  it('à venir : le mois fini et le mois en cours, chacun avec ce qu\'il fait verser, puis les autres ; un trimestre qui se remplit dit son montant du jour', () => {
    const d = studio(), p = page(d), v = (m: number) => C.versementDuMois(d, d.company, 2026, m).total as number;
    expect(p.aVenir.map((x) => [x.cle, x.limite, x.enCours])).toEqual([['tva-2026-11', '2026-12-28', false], ['acompte@2026-12-28', '2026-12-28', false], ['cnss-2026-T4', '2027-01-15', true], ['tva-2026-12', '2027-01-28', true], ['bilan@2027-03-25', '2027-03-25', false]]);
    expect(p.aVenir.map((x) => x.montant)).toEqual([v(11), null, C.cnssDeclaration(d, 2026, 4).total, v(12), null]);
    expect(v(12)).toBe(153);
    // Novembre déposé quitte ce qui arrive ; décembre reste.
    expect(cles(page({ ...d, fiscalFilings: [{ id: 'tva@2026-12-28', at: at('2026-12-26') }] }).aVenir)).toEqual(['acompte@2026-12-28', 'cnss-2026-T4', 'tva-2026-12', 'bilan@2027-03-25']);
    // Une entreprise née en décembre n'a rien à déclarer de novembre.
    const neuve = studio({ documents: [vente('1', '2026-12-05', 800)], payslips: [], employees: [], closedUntil: '' });
    expect(cles(page(neuve).aVenir)).toEqual(['acompte@2026-12-28', 'tva-2026-12', 'bilan@2027-03-25']);
  });

  it('déposé : un mois noté depuis « Le mois », avec sa part de la paie, fait une ligne ; la part de la paie seule garde la sienne', () => {
    const d = studio({ fiscalFilings: [{ id: 'tva@2026-11-28', at: at('2026-11-26') }, { id: 'acompte@2026-09-28', at: at('2026-09-20') }], movements: [{ id: 'm', date: '2026-11-28', kind: 'impot', compte: '4365', amount: 286, tvaPeriode: '2026-10' }],
      socialFilings: [{ id: 'dm-2026-10', filedAt: '2026-11-27', paidDate: '2026-11-27', amount: 100, label: 'Octobre' }, { id: 'dm-2026-09', filedAt: '2026-10-20', label: 'Septembre' }, { id: 'cnss-2026-T3', filedAt: '2026-10-12', paidDate: '2026-10-13', label: 'CNSS' }] });
    const F = page(d).faites;
    expect(F.map((x) => [x.cle, x.limite, x.deposeeLe, x.payeeLe])).toEqual([['tva-2026-10', '2026-11-28', '2026-11-26', '2026-11-28'], ['dm-2026-09', '2026-10-28', '2026-10-20', ''], ['cnss-2026-T3', '2026-10-15', '2026-10-12', '2026-10-13'], ['acompte@2026-09-28', '2026-09-28', '2026-09-20', '']]);
    // Revenir en arrière retire les deux notes du mois, pas une seule.
    expect(F[0]?.ids).toEqual([{ sociale: false, id: 'tva@2026-11-28' }, { sociale: true, id: 'dm-2026-10' }]);
    // Septembre, dont seule la part de la paie est notée, reste en retard.
    expect(cles(page(d).retards)).toEqual(['tva-2026-08', 'tva-2026-09']);
  });

  it('chez le cabinet : ses retards à lui, jamais ceux d\'avant son mandat ; son dépôt est déposé, avec sa référence', () => {
    const d = studio(), ligne = (periode: string, limite: string, plus: Obj = {}): [string, Obj] => [periode, { periode, limite, deposee: null, preparee: false, retard: limite < JOUR, ecarts: [], verse: { montant: 0, date: '' }, ...plus }];
    const cabinet = new Map([ligne('2026-08', '2026-09-28'), ligne('2026-09', '2026-10-28', { deposee: { le: '2026-10-26', reference: 'Q-88' }, retard: false, verse: { montant: 5, date: '2026-10-27' } }), ligne('2026-10', '2026-11-28', { preparee: true }), ligne('2026-11', '2026-12-28')]);
    const p = page(d, { cabinet, debut: '2026-10-05' });
    expect(p.retards.map((x) => [x.cle, x.parCabinet, x.preparee])).toEqual([['cnss-2026-T3', false, undefined], ['tva-2026-10', true, true]]);
    // Août, dû avant qu'il prenne le dossier et que personne n'a noté : à part, avec son montant, jamais perdu ; tant qu'on ne sait pas depuis quand, rien.
    expect(p.avant.map((x) => [x.cle, x.parCabinet, x.montant > 0])).toEqual([['tva-2026-08', false, true]]);
    expect([page(d, { cabinet, debut: '9999-12-31' }).avant, page(d, { cabinet, debut: '' }).avant, page(d).avant, page({ ...d, fiscalFilings: [{ id: 'tva@2026-09-28', at: 1 }] }, { cabinet, debut: '2026-10-05' }).avant]).toEqual([[], [], [], []]);
    expect(p.faites).toEqual([expect.objectContaining({ cle: 'tva-2026-09', deposeeLe: '2026-10-26', payeeLe: '2026-10-27', reference: 'Q-88', parCabinet: true, ids: [] })]);
    expect(p.aVenir.filter((x) => x.regle === 'tva').map((x) => [x.cle, x.parCabinet])).toEqual([['tva-2026-11', true], ['tva-2026-12', true]]);
    // Octobre, noté déposé par l'entreprise elle-même : plus en retard, ni ici, ni dans « Le mois », ni dans l'onglet du cabinet.
    const moi = { ...d, fiscalFilings: [{ id: 'tva@2026-11-28', at: at('2026-12-01') }] }, q = page(moi, { cabinet, debut: '2026-10-05' });
    expect([cles(q.retards), q.faites.map((x) => [x.cle, x.parCabinet])]).toEqual([['cnss-2026-T3'], [['tva-2026-10', false], ['tva-2026-09', true]]]);
    const mois = (x: Obj) => (C.moisDeLAnnee(x, x.company, 2026, { today: JOUR, cabinet, debut: '2026-10-05' }) as Obj[]).slice(8, 10).map((m) => m.etat);
    expect([mois(d), mois(moi)]).toEqual([['declare', 'retard'], ['declare', 'declare']]);
    const suivi = (x: Obj) => (C.suiviDuCabinet(x, x.company, { mois: null, declarations: { 2026: [] }, debut: '2026-10-05' }, JOUR) as Obj[]).find((m) => m.periode === '2026-10')?.tva.etat;
    expect([suivi(d), suivi(moi)]).toEqual(['retard', 'par-toi']);
  });

  it('au forfait, un mois qui ne fait rien verser n\'a pas de déclaration ; il en a une dès qu\'il y a une retenue à reverser', () => {
    const d = studio({ company: { ...C.DEFAULT_COMPANY, name: 'Studio', formeJuridique: 'physique', currency: 'DT', taxRegime: 'forfaitaire', stampFee: 0 }, documents: [], payslips: [], employees: [] });
    expect(cles(page(d).aVenir).filter((c) => c.startsWith('tva-'))).toEqual([]);
    expect(cles(page({ ...d, employees: studio().employees, payslips: [fiche('e1', 1450, 2026, 12)] }).aVenir).filter((c) => c.startsWith('tva-'))).toEqual(['tva-2026-12']);
  });

  it('une règle éteinte ne montre rien d\'elle ; la règle de la TVA éteinte, aucun mois n\'est réclamé', () => {
    const d = studio({ fiscalDeadlines: [{ id: 'tva', active: false }, { id: 'acompte', active: false }] }), p = page(d);
    expect([cles(p.retards), cles(p.aVenir)]).toEqual([['cnss-2026-T3'], ['cnss-2026-T4', 'bilan@2027-03-25']]);
  });
});
