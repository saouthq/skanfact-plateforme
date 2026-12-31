// (1.390.507 ; docs/paie.md) Qui n'a aucun jour payé dans le mois n'attend pas de bulletin : le serveur et la base refusent un bulletin à zéro, et un seul faisait
// refuser ceux de toute l'équipe. Sans écran ni serveur :
//   - une absence sans solde qui couvre tous ses jours de travail, notée en congé ou pointée, le mois entier ou depuis son entrée ;
//   - un congé payé, un jour travaillé, une prime à verser font un bulletin ;
//   - payé à la journée, un mois pointé sans un jour ; pas encore pointé, on ne sait pas : son bulletin s'attend toujours.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Json = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as unknown as {
  DEFAULT_COMPANY: Json; missingPayslips(d: Json, y: number, m: number, o?: Json): { id: string }[]; paieDuMois(d: Json, y: number, m: number): { etapes: { titre: string; dit: string }[] };
  payslipInputFor(d: Json, e: Json, y: number, m: number): { bonuses: { label: string; amount: number }[] };
};
const fiche = (id: string, plus: Json = {}): Json => ({ id, name: id, grossSalary: 1187.35, contract: 'cdi', hireDate: '2024-03-10', active: true, ...plus });
const conge = (employeeId: string, from: string, to: string, plus: Json = {}): Json => ({ id: `c-${employeeId}-${from}`, employeeId, kind: 'sans-solde', from, to, statut: 'accepte', ...plus });
const dossier = (employees: Json[], plus: Json = {}): Json => ({ company: C.DEFAULT_COMPANY, employees, payslips: [], leaves: [], timesheets: [], advances: [], payrollSettings: {}, ...plus });
const attendus = (d: Json, y: number, m: number) => C.missingPayslips(d, y, m).map((e) => e.id);
const sansPaie = (d: Json, y: number, m: number) => C.missingPayslips(d, y, m, { sansPaie: true }).map((e) => e.id);
const tousLesJours = (n: number, code: string) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), code]));

describe('(1.390.507) qui n\'a aucun jour payé n\'attend pas de bulletin', () => {
  it('absent sans solde tout le mois, qu\'il compte 27 jours de travail ou 24 : pas de bulletin, et les autres attendent toujours le leur', () => {
    const d = dossier([fiche('ana'), fiche('bel'), fiche('cha')], { leaves: [conge('bel', '2026-12-01', '2027-02-28')] });
    expect([12, 1, 2].map((m) => [attendus(d, m === 12 ? 2026 : 2027, m), sansPaie(d, m === 12 ? 2026 : 2027, m)])).toEqual([[['ana', 'cha'], ['bel']], [['ana', 'cha'], ['bel']], [['ana', 'cha'], ['bel']]]);
    expect(C.paieDuMois(d, 2026, 12).etapes.find((e) => e.titre === 'Bulletins')?.dit).toBe('0 sur 2 établis');
    // Le mois d'après son retour, il l'attend comme tout le monde.
    expect([attendus(d, 2027, 3), sansPaie(d, 2027, 3)]).toEqual([['ana', 'bel', 'cha'], []]);
  });

  it('un seul jour travaillé, un congé payé, une demande pas acceptée ou une prime à verser : son bulletin s\'attend', () => {
    const d = dossier([fiche('jour'), fiche('paye'), fiche('demande'), fiche('prime', { primes: [{ label: 'Prime de rendement', amount: 90 }] }), fiche('gagne')], { leaves: [
      conge('jour', '2026-12-01', '2026-12-30'), conge('paye', '2026-12-01', '2026-12-31', { kind: 'conges' }), conge('demande', '2026-12-01', '2026-12-31', { statut: 'demande' }),
      conge('prime', '2026-12-01', '2026-12-31'), conge('gagne', '2026-12-01', '2026-12-31', { paid: true })] });
    expect([attendus(d, 2026, 12), sansPaie(d, 2026, 12)]).toEqual([['jour', 'paye', 'demande', 'prime', 'gagne'], []]);
  });

  it('entré en cours de mois et absent depuis : aucun jour payé ; sorti, ses congés non pris lui font un bulletin', () => {
    const d = dossier([fiche('entre', { hireDate: '2026-12-21' }), fiche('sort', { endDate: '2026-12-05' }), fiche('un', { hireDate: '2026-12-31' })], { leaves: [
      conge('entre', '2026-12-21', '2026-12-31'), conge('sort', '2026-11-20', '2026-12-05'), conge('un', '2026-12-31', '2026-12-31')] });
    expect([attendus(d, 2026, 12), sansPaie(d, 2026, 12)]).toEqual([['sort'], ['entre', 'un']]);
    expect(C.payslipInputFor(d, (d.employees as Json[])[1] ?? {}, 2026, 12).bonuses.map((b) => b.label)).toEqual([expect.stringMatching(/[Cc]ongés/)]);
  });

  it('pointé absent chaque jour, même sans congé saisi : aucun jour payé ; une demi-journée faite, et son bulletin s\'attend', () => {
    const feuille = (id: string, jours: Json): Json => ({ id: `t-${id}`, employeeId: id, year: 2026, month: 12, jours, hs: {}, retards: {} });
    const d = dossier([fiche('absent'), fiche('demi')], { timesheets: [feuille('absent', tousLesJours(31, 'A')), feuille('demi', { ...tousLesJours(31, 'A'), 31: 'D' })] });
    expect([attendus(d, 2026, 12), sansPaie(d, 2026, 12)]).toEqual([['demi'], ['absent']]);
  });

  it('payé à la journée : pointé sans un jour, ou en congé sans solde tout le mois, il n\'attend rien ; pas encore pointé, son bulletin s\'attend', () => {
    const jour = { payeAu: 'jour', taux: 38.5, grossSalary: 0 };
    const d = dossier([fiche('pointe', jour), fiche('oublie', jour), fiche('venu', jour), fiche('parti', jour)], { leaves: [conge('parti', '2026-11-28', '2027-01-04')], timesheets: [
      { id: 't1', employeeId: 'pointe', year: 2026, month: 12, jours: tousLesJours(31, 'A'), hs: {}, retards: {} }, { id: 't2', employeeId: 'venu', year: 2026, month: 12, jours: { ...tousLesJours(31, 'A'), 9: 'P' }, hs: {}, retards: {} }] });
    expect([attendus(d, 2026, 12), sansPaie(d, 2026, 12)]).toEqual([['oublie', 'venu'], ['pointe', 'parti']]);
  });
});
