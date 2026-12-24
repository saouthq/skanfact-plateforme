// 1.390.414 — l'avance de quinzaine pour toute l'équipe : en face de chaque nom, ce qu'il a déjà gagné ce mois.
//   - le net du mois (celui de son bulletin, sans retenue) partagé sur ses jours payés, jusqu'à la date comprise ;
//   - une entrée en cours de mois, une absence non payée, une demi-journée : ses jours à lui, pas ceux du calendrier ;
//   - ce que son bulletin retiendra déjà se retire (`reste`), et `plafond` dit la somme qui rendrait ce bulletin négatif ;
//   - la proposition (« la moitié ») se dit à la dizaine du dessous ;
//   - le reçu d'une avance en espèces dit une avance, retenue sur le bulletin, jamais un salaire net.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Ligne = { id: string; name: string; mode: string; jours: number; sur: number; net: number; gagne: number; retenues: number; dejaCeMois: number; avant: number; manque: string; reste: number; plafond: number; bulletin: boolean; paye: boolean };
type Core = {
  gagneAuJour: (d: unknown, date: string) => Ligne[]; partDeLAvance: (l: Partial<Ligne>, pourCent: number) => number;
  payrollSettings: (d: unknown) => unknown; payslipInputFor: (d: unknown, e: unknown, y: number, m: number) => Record<string, unknown>;
  computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number }; recuSalaireEspecesHtml: (co: unknown, o: unknown) => string;
};
const charger = (f: string, req: (n: string) => unknown) => {
  const m = { exports: {} as unknown };
  vm.runInNewContext(lireEcran(f), { module: m, exports: m.exports, require: req, console });
  return m.exports;
};
const C = charger('v10/compta.js', () => { throw new Error('compta.js ne charge rien'); });
const core = charger('v10/core.js', () => C) as Core;

const salarie = (id: string, name: string, x: Record<string, unknown> = {}) =>
  ({ id, name, grossSalary: 1234.5, hireDate: '2024-02-01', contract: 'cdi', headOfFamily: false, children: 0, method: 'virement', iban: '', ...x });
const societe = (x: Record<string, unknown> = {}) => ({
  company: { currency: 'TND' }, settings: {}, employees: [salarie('a', 'Amel Trabelsi')], leaves: [], advances: [], payslips: [], timesheets: [], ...x,
});
// Décembre 2026 : du mardi 1er au jeudi 31, dimanche chômé. 27 jours de travail ; 13 du 1er au 15 compris.
const JOUR = '2026-12-15';
const netDuBulletin = (d: ReturnType<typeof societe>, e: unknown) => core.computePayslip(e, { ...core.payslipInputFor(d, e, 2026, 12), deductions: [], year: 2026, month: 12 }, core.payrollSettings(d)).net;

describe('1.390.414 : ce que chacun a déjà gagné ce mois', () => {
  it('le net du mois se partage sur les jours de travail, jusqu\'à la date comprise', () => {
    const d = societe();
    const [l] = core.gagneAuJour(d, JOUR);
    const net = netDuBulletin(d, d.employees[0]);
    expect(net).toBeGreaterThan(900);
    expect(l).toMatchObject({ id: 'a', jours: 13, sur: 27, net, gagne: Math.floor(net * 13 / 27), retenues: 0, dejaCeMois: 0, bulletin: false, paye: false });
    expect(l?.reste).toBe(l?.gagne);
    expect(l?.plafond).toBe(net);
    // Le dernier jour, il a tout gagné ; le premier, un seul jour.
    expect(core.gagneAuJour(d, '2026-12-31')[0]?.gagne).toBe(Math.floor(net));
    expect(core.gagneAuJour(d, '2026-12-01')[0]?.jours).toBe(1);
  });

  it('entré en cours de mois, absent sans solde : ses jours à lui', () => {
    const d = societe({
      employees: [salarie('a', 'Amel Trabelsi', { hireDate: '2026-12-10' }), salarie('b', 'Bilel Gharbi')],
      // Trois jours d'absence non payée avant la date, deux jours de congé payé, et une absence non payée à venir.
      leaves: [{ id: 'l1', employeeId: 'b', kind: 'sans-solde', paid: false, from: '2026-12-02', to: '2026-12-04' },
        { id: 'l2', employeeId: 'b', kind: 'annuel', paid: true, from: '2026-12-07', to: '2026-12-08' },
        { id: 'l3', employeeId: 'b', kind: 'sans-solde', paid: false, from: '2026-12-21', to: '2026-12-22' }],
    });
    const [amel, bilel] = core.gagneAuJour(d, JOUR);
    // Du 10 au 31 : 19 jours, dont 5 au 15.
    expect(amel).toMatchObject({ jours: 5, sur: 19 });
    expect(amel?.gagne).toBe(Math.floor(netDuBulletin(d, d.employees[0]) * 5 / 19));
    // 27 - 5 absents = 22 jours payés, dont 13 - 3 = 10 ; le congé payé compte.
    expect(bilel).toMatchObject({ jours: 10, sur: 22 });
    expect(bilel?.gagne).toBe(Math.floor(netDuBulletin(d, d.employees[1]) * 10 / 22));
  });

  it('seuls ceux qui sont en poste ce jour-là, par ordre alphabétique', () => {
    const d = societe({ employees: [salarie('z', 'Zied Ayari'), salarie('p', 'Parti Hier', { endDate: '2026-12-14' }), salarie('f', 'Futur Venu', { hireDate: '2026-12-16' }), salarie('e', 'Élyes Baccar')] });
    expect(core.gagneAuJour(d, JOUR).map((l) => l.id)).toEqual(['e', 'z']);
  });

  it('ce que son bulletin retiendra déjà se retire, et le plafond ne laisse jamais un bulletin négatif', () => {
    const d = societe({ advances: [
      { id: 'v1', employeeId: 'a', date: '2026-11-15', amount: 300, monthly: 120, method: 'virement' }, // une vieille avance : 120 en décembre
      { id: 'v2', employeeId: 'a', date: '2026-12-05', amount: 80, monthly: 80, method: 'especes' }, // déjà une avance ce mois
      { id: 'v3', employeeId: 'autre', date: '2026-12-05', amount: 55, monthly: 55, method: 'especes' }] });
    const [l] = core.gagneAuJour(d, JOUR);
    expect(l).toMatchObject({ retenues: 200, dejaCeMois: 80, avant: 120 });
    expect(l?.reste).toBe((l?.gagne ?? 0) - 200);
    expect(l?.plafond).toBeCloseTo((l?.net ?? 0) - 200, 3);
    // Le 2 du mois, il a gagné moins que ce qui sera retenu : zéro, jamais un nombre négatif.
    expect(core.gagneAuJour(d, '2026-12-02')[0]).toMatchObject({ reste: 0 });
  });

  it('un bulletin déjà établi, ou déjà payé, se dit', () => {
    const bulletin = { id: 'p', employeeId: 'a', year: 2026, month: 12, gross: 1234.5, computed: { net: 1000 } };
    // L'avance ne s'y retiendra plus : rien ne lui « reste » à prendre dessus, et le plafond est celui du bulletin suivant.
    const [fait] = core.gagneAuJour(societe({ payslips: [bulletin] }), JOUR);
    expect(fait).toMatchObject({ bulletin: true, paye: false, reste: 0 });
    expect(fait?.gagne).toBeGreaterThan(300);
    expect(fait?.plafond).toBe(fait?.net);
    expect(core.gagneAuJour(societe({ payslips: [{ ...bulletin, paidDate: '2026-12-14' }] }), JOUR)[0]).toMatchObject({ bulletin: true, paye: true });
    expect(core.gagneAuJour(societe({ payslips: [{ ...bulletin, month: 11 }] }), JOUR)[0]).toMatchObject({ bulletin: false });
  });

  it('« la moitié » se propose à la dizaine du dessous, moins ce qu\'il a déjà eu', () => {
    expect(core.partDeLAvance({ gagne: 519, reste: 519 }, 50)).toBe(250);
    expect(core.partDeLAvance({ gagne: 500, reste: 500 }, 50)).toBe(250);
    expect(core.partDeLAvance({ gagne: 519, reste: 95 }, 50)).toBe(90);
    expect(core.partDeLAvance({ gagne: 519, reste: 0 }, 50)).toBe(0);
    expect(core.partDeLAvance({ gagne: 519, reste: 519 }, 100)).toBe(510);
    // Ce qu'il a déjà eu ce mois compte dans la moitié : relancer la proposition ne la donne pas deux fois.
    expect(core.partDeLAvance({ gagne: 519, reste: 439, dejaCeMois: 80 }, 50)).toBe(170);
    expect(core.partDeLAvance({ gagne: 519, reste: 269, dejaCeMois: 250 }, 50)).toBe(0);
    expect(core.partDeLAvance({ gagne: 519, reste: 219, dejaCeMois: 300 }, 50)).toBe(0);
  });

  it('un virement sans RIB, ou à un RIB douteux, se dit ; en espèces, rien ne manque', () => {
    const d = societe({ employees: [salarie('a', 'A'), salarie('b', 'B', { iban: '08100123456789012359' }), salarie('c', 'C', { iban: '08100123456789012358' }), salarie('d', 'D', { method: 'especes' })] });
    expect(core.gagneAuJour(d, JOUR).map((l) => l.manque)).toEqual(['rib', '', 'rib-douteux', '']);
  });

  it('le reçu d\'une avance en espèces dit une avance, retenue sur le bulletin', () => {
    const o = { year: 2026, month: 12, date: JOUR, lignes: [{ name: 'Salma Ayari', cin: '09876543', poste: 'Vendeuse', net: 250 }] };
    const avance = core.recuSalaireEspecesHtml({ name: 'Boulangerie El Amal', currency: 'TND' }, { ...o, avance: true });
    expect(avance).toContain('<h1>Reçu d\'une avance sur salaire en espèces</h1>');
    expect(avance).toContain('à titre d\'avance sur mon salaire de décembre 2026 : elle sera retenue sur mon bulletin');
    expect(avance).not.toContain('salaire net');
    const salaire = core.recuSalaireEspecesHtml({ name: 'Boulangerie El Amal', currency: 'TND' }, o);
    expect(salaire).toContain('au titre de mon salaire net de décembre 2026');
    expect(salaire).not.toContain('avance');
  });
});
