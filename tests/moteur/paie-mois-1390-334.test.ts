// (1.390.334, essai comptable T19) La page Paie s'ouvre sur le mois à traiter (`moisDePaie`). Une entreprise qui commence sa
// paie dans SkanFact en janvier (décembre payé ailleurs, aucun bulletin avant) : le 29 et le 31 janvier, et même janvier
// établi, la page s'ouvrait sur décembre et proposait « Établir les 2 bulletins » d'un mois déjà payé. Un trou au milieu de
// bulletins (novembre établi, décembre oublié) retient toujours la page.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Core = {
  moisDePaie: (d: unknown, t: string) => { year: number; month: number };
  payslipInputFor: (d: unknown, e: unknown, y: number, m: number) => Record<string, unknown>;
  computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number; gross: number };
  payrollSettings: (d: unknown) => unknown;
  controlesDuMois: (d: unknown, y: number, m: number) => { id: string; ok: boolean; dit: string }[];
};
const charger = (f: string, req: (n: string) => unknown) => {
  const m = { exports: {} as unknown };
  vm.runInNewContext(lireEcran(f), { module: m, exports: m.exports, require: req, console });
  return m.exports;
};
const compta = charger('v10/compta.js', () => { throw new Error('compta.js ne charge rien'); });
const core = charger('v10/core.js', () => compta) as Core;

const sal = (id: string) => ({ id, name: `Salarié ${id}`, grossSalary: 950.375, hireDate: '2024-06-03', contract: 'cdi',
  headOfFamily: false, children: 0, active: true, method: 'virement', iban: '', cnss: '', position: 'Vendeuse' });
const donnees = () => ({ company: { currency: 'TND', name: 'Papeterie' }, settings: {}, employees: [sal('amel'), sal('youssef')], payslips: [] as Record<string, unknown>[], timesheets: [], leaves: [], advances: [] });
const etablir = (d: ReturnType<typeof donnees>, y: number, m: number, paye: string) => d.employees.forEach((e) => {
  const i = core.payslipInputFor(d, e, y, m);
  d.payslips.push({ id: `${e.id}-${y}-${m}`, employeeId: e.id, year: y, month: m, ...i, computed: core.computePayslip(e, i, core.payrollSettings(d)), paidDate: paye });
});

describe('le mois où la page Paie s\'ouvre, quand la paie commence dans SkanFact', () => {
  it('décembre payé ailleurs : en début de mois, décembre ; dès le 25 janvier, ou janvier établi, janvier', () => {
    const d = donnees();
    expect(core.moisDePaie(d, '2027-01-05')).toEqual({ year: 2026, month: 12 });
    expect(core.moisDePaie(d, '2027-01-29')).toEqual({ year: 2027, month: 1 });
    expect(core.moisDePaie(d, '2027-01-31')).toEqual({ year: 2027, month: 1 });
    etablir(d, 2027, 1, '');
    expect(core.moisDePaie(d, '2027-01-20')).toEqual({ year: 2027, month: 1 });
    // Janvier payé : en février, le mois à traiter est janvier jusqu'au bout, puis février.
    d.payslips.forEach((p) => { p.paidDate = '2027-01-31'; });
    expect(core.moisDePaie(d, '2027-02-27')).toEqual({ year: 2027, month: 2 });
  });
  it('un trou au milieu des bulletins retient la page : novembre établi et payé, décembre oublié', () => {
    const d = donnees();
    etablir(d, 2026, 11, '2026-11-30');
    expect(core.moisDePaie(d, '2027-01-29')).toEqual({ year: 2026, month: 12 });
  });
});

describe('(1.390.335, essai comptable T21) le RIB des contrôles de paie, comme la fenêtre de paiement', () => {
  it('un RIB à la clé fausse n\'est plus « juste » : les contrôles le disent à corriger, avec qui et pourquoi', () => {
    const d = donnees();
    const [amel, youssef] = d.employees as (ReturnType<typeof sal> & { iban: string })[];
    if (!amel || !youssef) throw new Error('deux salariés attendus');
    amel.iban = '08100123456789012359';    // juste
    youssef.iban = '08100123456789012358';    // la clé fausse
    etablir(d, 2027, 1, '');
    const rib = () => core.controlesDuMois(d, 2027, 1).find((c) => c.id === 'rib');
    expect(rib()).toMatchObject({ ok: false, dit: 'Salarié youssef : RIB à corriger (clé incorrecte)' });
    youssef.iban = '08100123456789012359';
    expect(rib()?.ok).toBe(true);
  });
});
