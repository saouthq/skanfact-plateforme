// (1.390.464) Les absences notées au pointage, rangées en périodes. « Congés et absences de 2026 » disait « aucun congé ni absence » sous un
// solde qui en comptait trois : la liste ne lisait que les congés saisis. Elle lit maintenant les mêmes jours que le solde, une fois chacun.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

interface Absence { employeeId: string; code: string; kind: string; kindLabel: string; from: string; to: string; days: number; paid: boolean }
interface Solde { pointes: { conges: number; maladie: number; sansSolde: number } }
const K = ecranDeLaPlateforme('compta.js') as { absencesNotees: (d: unknown, y: number) => Absence[]; leaveBalance: (d: unknown, id: string, y: number, jour: string) => Solde };
const C = ecranDeLaPlateforme('core.js') as { absencesNotees: (d: unknown, y: number) => Absence[] };

const GENS = [{ id: 'e1', name: 'Karim Belhaj', hireDate: '2023-03-10', grossSalary: 1050 }, { id: 'e2', name: 'Rim Bouazizi', hireDate: '2023-03-10', grossSalary: 1300 }];
type Feuilles = [string, number, Record<number, string>][];
const dossier = (feuilles: Feuilles, plus: Record<string, unknown> = {}) => ({ employees: GENS, payrollSettings: {}, leaves: [], ...plus,
  timesheets: feuilles.map(([employeeId, month, jours], i) => ({ id: `t${i}`, employeeId, year: 2026, month, jours })) });
const lignes = (d: unknown, y = 2026) => K.absencesNotees(d, y).map((x) => [x.employeeId, x.code, x.from.slice(5), x.to.slice(5), x.days]);

describe('les absences notées au pointage, en périodes', () => {
  // Décembre 2026 : le 3 est un jeudi, le 6 un dimanche (le repos de l'entreprise), le 7 un lundi.
  it('des jours qui se suivent font une période : un jour de repos ne la coupe pas, un jour travaillé si', () => {
    expect(lignes(dossier([['e1', 12, { 3: 'A', 4: 'A', 5: 'A', 7: 'A', 9: 'A' }]]))).toEqual([['e1', 'A', '12-03', '12-07', 4], ['e1', 'A', '12-09', '12-09', 1]]);
    // Deux jours de suite pour deux raisons : deux lignes. Une demi-journée compte une moitié.
    expect(lignes(dossier([['e1', 12, { 8: 'M', 9: 'A', 10: 'D', 11: 'D' }]]))).toEqual([['e1', 'M', '12-08', '12-08', 1], ['e1', 'A', '12-09', '12-09', 1], ['e1', 'D', '12-10', '12-11', 1]]);
  });
  it('une période passe d\'un mois au suivant, et un mois où rien n\'est noté la coupe', () => {
    // Le 31/10 est un samedi, le 1er novembre un dimanche.
    expect(lignes(dossier([['e2', 11, { 2: 'M', 3: 'M' }], ['e2', 10, { 30: 'M', 31: 'M' }]]))).toEqual([['e2', 'M', '10-30', '11-03', 4]]);
    // Du 30/09 au 01/11 : octobre n'a pas de feuille, il a été travaillé.
    expect(lignes(dossier([['e2', 9, { 30: 'C' }], ['e2', 11, { 2: 'C' }]]))).toEqual([['e2', 'C', '09-30', '09-30', 1], ['e2', 'C', '11-02', '11-02', 1]]);
  });
  it('un jour que couvre un congé saisi ne se dit pas deux fois ; une demande sans réponse ne couvre rien', () => {
    const conge = (statut: string) => [{ id: 'l1', employeeId: 'e1', kind: 'conges', from: '2026-12-07', to: '2026-12-09', statut }];
    expect(lignes(dossier([['e1', 12, { 8: 'C', 10: 'C' }]], { leaves: conge('accepte') }))).toEqual([['e1', 'C', '12-10', '12-10', 1]]);
    expect(lignes(dossier([['e1', 12, { 8: 'C', 9: 'C' }]], { leaves: conge('demande') }))).toEqual([['e1', 'C', '12-08', '12-09', 2]]);
    expect(lignes(dossier([['e1', 12, { 8: 'C' }]]), 2025)).toEqual([]);
  });
  it('chaque ligne dit sa nature et si elle se paie ; un malade payé à la journée ne l\'est pas', () => {
    const d = dossier([['e1', 12, { 3: 'C', 8: 'M', 10: 'A', 14: 'D' }], ['e2', 12, { 8: 'M' }]]);
    d.employees = [GENS[0], { ...GENS[1], payeAu: 'jour', taux: 45 }] as typeof GENS;
    expect(K.absencesNotees(d, 2026).map((x) => [x.kindLabel, x.kind, x.paid])).toEqual([['Congé payé', 'conges', true], ['Arrêt maladie', 'maladie', true], ['Absence sans solde', 'sans-solde', false],
      ['Demi-journée sans solde', 'sans-solde', false], ['Arrêt maladie', 'maladie', false]]);
    // Les écrans de l'entreprise lisent la même liste que le Cabinet.
    expect(C.absencesNotees(d, 2026)).toEqual(K.absencesNotees(d, 2026));
  });
  it('le solde des congés et la liste comptent les mêmes jours, sur une année au hasard', () => {
    let g = 464; const hasard = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
    const jours = () => Object.fromEntries(Array.from({ length: 28 }, (_, i) => [i + 1, 'PPPCMAD'[Math.floor(hasard() * 7)] ?? 'P']).filter(([, c]) => c !== 'P')) as Record<number, string>;
    const d = dossier([1, 2, 3, 5, 6, 9, 10, 12].map((m) => ['e1', m, jours()] as [string, number, Record<number, string>]), { leaves: [{ id: 'l', employeeId: 'e1', kind: 'conges', from: '2026-05-04', to: '2026-05-16' }] });
    const s = K.leaveBalance(d, 'e1', 2026, '2026-12-31').pointes, L = K.absencesNotees(d, 2026), total = (k: string) => L.filter((x) => x.kind === k).reduce((t, x) => t + x.days, 0);
    expect(L.length).toBeGreaterThan(40);
    expect([total('conges'), total('maladie'), total('sans-solde')]).toEqual([s.conges, s.maladie, s.sansSolde]);
    expect(Math.min(s.conges, s.maladie, s.sansSolde)).toBeGreaterThan(10);
  });
});
