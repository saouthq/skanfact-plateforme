// Une augmentation qui compte depuis un mois passé (1.390.441 ; docs/paie.md) : ce qui se compte SUR le salaire suit.
//   - les heures supplémentaires, les heures de nuit, la retenue des retards et la prime d'ancienneté d'un bulletin déjà payé se
//     rappellent au nouveau salaire : seul le salaire de base se rappelait ;
//   - un bulletin pas encore payé les refait (`lignesAuSalaire`) ; une ligne dont le montant a été tapé à la main ne bouge pas ;
//   - un bulletin payé ne se dit pas « ne suit plus le pointage » parce que le salaire a changé depuis : ses heures sont les mêmes.
// Les montants discriminent : 1 300 × 8 × 1,25 ÷ 208 = 62,500 ; à 1 417, 68,125 ; un arrondi ou une base faux se voient.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Prime = { label: string; amount: number; taxable?: boolean; hs?: number; heures?: number; nuit?: boolean; retard?: boolean; minutes?: number; anciennete?: { ans: number; taux: number }; mensuel?: number; jours?: number; sur?: number };
type Fiche = { id: string; name: string; grossSalary: number; payeAu?: string; taux?: number; [k: string]: unknown };
type Saisie = { gross: number; workedDays: number; absentDays: number; bonuses: Prime[]; deductions: unknown[]; prorata: unknown; temps?: { unite: string; taux: number; nombre: number } };
type Bulletin = Saisie & { id: string; employeeId: string; year: number; month: number; computed: Record<string, number>; paidDate?: string };
type Dossier = { employees: Fiche[]; leaves: unknown[]; advances: unknown[]; payslips: Bulletin[]; payrollSettings: Record<string, unknown> };

const core = ecranDeLaPlateforme('core.js') as {
  poserHeuresSup: (d: Dossier, e: Fiche, a: number, m: number, majoration: number, heures: number) => boolean;
  poserRetard: (d: Dossier, e: Fiche, a: number, m: number, jour: number, minutes: number) => boolean;
  payslipInputFor: (d: Dossier, e: Fiche, a: number, m: number) => Saisie;
  computePayslip: (e: Fiche, i: unknown, s: unknown) => Record<string, number>;
  payrollSettings: (d: Dossier) => Record<string, unknown>;
  poserSalaire: (e: Fiche, des: string, neuf: { grossSalary: number }, plus?: unknown) => Fiche;
  pointageSurBulletin: (d: Dossier, slip: unknown) => { change: boolean; heures: boolean; bonuses: Prime[] } | null;
  ecartDeRappel: (e: Fiche, slip: unknown, s: unknown) => number;
  lignesAuSalaire: (l: Prime[], avant: Fiche, apres: Fiche, s: unknown) => Prime[];
  salaireDuBulletin: (e: Fiche, slip: unknown) => Fiche;
};

// Septembre 2026, 26 jours, 208 heures : 8 h à +25 % et 30 minutes de retard retenues ; dix ans de maison, 4 %.
function dossier(fiche: Partial<Fiche> = {}): { d: Dossier; e: Fiche; b: Bulletin } {
  const e: Fiche = { id: 's1', name: 'Salarié 1', grossSalary: 1300, hireDate: '2016-03-01', contract: 'cdi', headOfFamily: false, children: 0, ...fiche };
  const d: Dossier = { employees: [e], leaves: [], advances: [], payslips: [], payrollSettings: { offDays: [0], workedDays: 26, heuresMois: 208, hsMaj1: 25, retenirRetards: true, anciennete: [{ ans: 5, taux: 4 }] } };
  core.poserHeuresSup(d, e, 2026, 9, 25, 8);
  core.poserRetard(d, e, 2026, 9, 8, 30);
  const i = core.payslipInputFor(d, e, 2026, 9);
  const b: Bulletin = { id: 'b1', employeeId: e.id, year: 2026, month: 9, ...i, computed: core.computePayslip(e, { year: 2026, month: 9, ...i }, core.payrollSettings(d)) };
  d.payslips.push(b);
  return { d, e, b };
}
const montants = (l: Prime[]) => l.map((x) => x.amount).sort((a, b) => a - b);

describe('une augmentation depuis un mois passé (1.390.441)', () => {
  it('les heures supplémentaires, les retards et l\'ancienneté d\'un bulletin payé se rappellent au nouveau salaire', () => {
    const { d, e, b } = dossier();
    expect(montants(b.bonuses)).toEqual([-3.125, 52, 62.5]);
    b.paidDate = '2026-09-30';
    core.poserSalaire(e, '2026-09', { grossSalary: 1417 });
    // 117 DT de salaire, 5,625 d'heures sup, 4,68 d'ancienneté, 0,281 de plus retenu pour le retard.
    expect(core.ecartDeRappel(e, b, core.payrollSettings(d))).toBe(127.024);
  });

  it('un bulletin pas encore payé refait ces lignes ; un montant tapé à la main ne bouge pas', () => {
    const { d, e, b } = dossier();
    const st = core.payrollSettings(d), avant = core.salaireDuBulletin(e, b), apres = { ...avant, grossSalary: 1417 };
    const refaites = core.lignesAuSalaire(b.bonuses, avant, apres, st);
    expect(montants(refaites)).toEqual([-3.406, 56.68, 68.125]);
    expect(refaites.find((x) => x.anciennete)?.mensuel).toBe(56.68);
    const tapee = b.bonuses.map((x) => (x.hs ? { ...x, amount: 70 } : x)).concat({ label: 'Prime de l\'Aïd', amount: 80, taxable: true });
    expect(montants(core.lignesAuSalaire(tapee, avant, apres, st))).toEqual([-3.406, 56.68, 70, 80]);
  });

  it('un bulletin payé ne dit pas que ses heures ont changé quand seul le salaire a changé depuis ; une heure de plus, si', () => {
    const { d, e, b } = dossier();
    core.poserSalaire(e, '2026-09', { grossSalary: 1417 });
    // Pas payé, il se refait : tant qu'il ne l'est pas, ses heures ne sont plus au bon prix.
    expect(core.pointageSurBulletin(d, b)?.heures).toBe(true);
    b.paidDate = '2026-09-30';
    expect(core.pointageSurBulletin(d, b)).toMatchObject({ change: false, heures: false });
    core.poserHeuresSup(d, e, 2026, 9, 25, 9);
    const r = core.pointageSurBulletin(d, b);
    expect(r).toMatchObject({ change: true, heures: true });
    // La neuvième heure se compte au salaire du bulletin : le reste viendra du rappel.
    expect(r?.bonuses.find((x) => x.hs)?.amount).toBe(70.313);
  });

  it('payé à l\'heure, ses heures supplémentaires suivent le nouveau taux aussi', () => {
    const { d, e, b } = dossier({ payeAu: 'heure', taux: 6.25 });
    expect(b.bonuses.find((x) => x.hs)?.amount).toBe(62.5);
    b.paidDate = '2026-09-30';
    const n = b.temps?.nombre ?? 0, avant = b.computed.gross ?? 0;
    expect(n).toBeGreaterThan(100);
    const neuf = { ...e, taux: 6.9 };
    const hs = 69, ans = Math.round(Math.round(6.9 * n * 1000) / 1000 * 4 * 10) / 1000;
    expect(core.ecartDeRappel(neuf, b, core.payrollSettings(d))).toBeCloseTo(6.9 * n + hs + ans - avant, 2);
  });
});
