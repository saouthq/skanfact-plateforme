// Payé à l'heure ou à la journée (1.390.426 ; docs/paie.md) : un salarié dont la paie suit le pointage.
//   - le brut du mois est le taux de la fiche fois ce que le pointage compte, au millime, multiplié en entiers ;
//   - une demi-journée compte pour la moitié, une absence pour rien, un congé payé et un férié payé pour une journée ;
//   - un férié marqué « non payé » et un jour de maladie ne se paient pas, sauf réglage ;
//   - à l'heure, les heures tapées sur le jour passent avant celles de l'horaire ;
//   - un mois qui n'est pas pointé le dit : le nombre se demande avant d'établir ;
//   - un salarié au mois se calcule comme avant, et le mois d'un passage de l'un à l'autre garde sa façon d'être payé.
// Les montants discriminent : 24,5 journées à 45,123 font 1 105,513 5, qui s'arrondissent à 1 105,514.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Prime10 = { label: string; amount: number; taxable?: boolean; parJour?: boolean; hs?: number; retard?: boolean };
type Temps = { unite: string; taux: number; nombre: number; jours: number; heuresParJour: number; detail?: Record<string, number>; main?: boolean; aConfirmer?: boolean };
type Saisie = { gross: number; workedDays: number; absentDays: number; bonuses: Prime10[]; deductions: unknown[]; prorata: unknown; temps?: Temps };
type Fiche = { id: string; name: string; grossSalary: number; payeAu?: string | undefined; taux?: number | undefined; [k: string]: unknown };
type Pointe = { employeeId: string; jours: Record<string, string>; hs: Record<string, number>; heures?: Record<string, number>; hsJours?: Record<string, { heures: number; majoration: number }> };
type Dossier = { joursValides?: { iso: string; rouvertLe?: string }[]; pointageVersions?: { ym: string }[]; pointageOuverts?: string[]; employees: Fiche[]; leaves: unknown[]; advances: unknown[]; payslips: Record<string, unknown>[]; timesheets?: Pointe[]; payrollSettings: Record<string, unknown> };

const compta = ecranDeLaPlateforme('compta.js') as {
  DEFAULT_PAYROLL: Record<string, unknown>;
  computePayslip: (e: Fiche, i: unknown, s: unknown) => Record<string, number>;
  saisieDuMois: (d: Dossier, e: Fiche, a: number, m: number) => Saisie;
  saisieAuTemps: (d: Dossier, e: Fiche, a: number, m: number, nombre?: number | string) => Saisie;
  employeAuMois: (e: Fiche, a: number, m: number) => Fiche;
  equivalentMensuel: (s: unknown, e: Fiche) => number;
  saisiePaieValide: (i: unknown, s: unknown, b: unknown) => { ok: boolean; motif: string };
  ecartDeRappel: (e: Fiche, slip: unknown, s: unknown) => number;
  ecartDePointage: (e: Fiche, slip: unknown, reprise: unknown, s: unknown) => number;
  salarieValide: (e: unknown) => { ok: boolean; motif: string };
  normaliserSalarie: (e: unknown, id: string) => Record<string, unknown>;
  livreVide: (id: string, annee: number) => Record<string, unknown>;
  ajouterBulletin: (l: unknown, b: unknown, baremes: unknown, qui: string, quand: number) => { ok: boolean; motif?: string; bulletin: Record<string, unknown> };
};
const core = ecranDeLaPlateforme('core.js') as {
  poserPointage: (d: Dossier, e: Fiche, a: number, m: number, jour: number, code: string) => boolean;
  poserHeuresSup: (d: Dossier, e: Fiche, a: number, m: number, majoration: number, heures: number) => boolean;
  poserHeures: (d: Dossier, e: Fiche, a: number, m: number, jour: number, heures: number | string) => boolean;
  payslipInputFor: (d: Dossier, e: Fiche, a: number, m: number) => Saisie;
  pointageSurBulletin: (d: Dossier, slip: unknown) => (Saisie & { change: boolean; avant: number; compte: boolean; heures: boolean }) | null;
  payslipHtml: (slip: unknown, d: Dossier, c: unknown) => string;
  direLeTemps: (t: unknown) => string;
  direLeDetail: (t: unknown) => string;
  prixDUneJournee: (s: unknown, e: Fiche) => number;
  leavesOf: (d: Dossier, id: string, a: number) => { paid: boolean }[];
  prixDesHeures: (s: unknown, e: Fiche, heures: number, pct: number) => number;
  poserSalaire: (e: Fiche, des: string, neuf: { grossSalary: number; payeAu?: string | undefined; taux?: number | undefined }, plus?: unknown) => Fiche;
  hrDocumentHtml: (kind: string, e: Fiche, d: Dossier, c: unknown, opts?: unknown) => string;
  gagneAuJour: (d: Dossier, date: string) => { gagne: number; jours: number; sur: number; net: number }[];
  controlesDuMois: (d: Dossier, a: number, m: number) => { id: string; ok: boolean; dit: string }[];
  mergeData: (a: unknown, b: unknown, anc: unknown) => { data: Dossier };
};

// Septembre 2026 : trente jours, les dimanches 6, 13, 20 et 27 ; vingt-six jours de travail.
function dossier(fiche: Partial<Fiche>, reglages: Record<string, unknown> = {}): { d: Dossier; e: Fiche } {
  const e: Fiche = { id: 'sal-1', name: 'Salarié 1', grossSalary: 0, weeklyHours: 48, hireDate: '2026-01-05', contract: 'cdi', headOfFamily: false, children: 0, ...fiche };
  const d: Dossier = { employees: [e], leaves: [], advances: [], payslips: [], payrollSettings: { ...compta.DEFAULT_PAYROLL, offDays: [0], workedDays: 26, ...reglages } };
  return { d, e };
}
const JOUR = { payeAu: 'jour', taux: 45.123, grossSalary: 1173.198 }, HEURE = { payeAu: 'heure', taux: 2.667, grossSalary: 554.736 };
const etablir = (d: Dossier, e: Fiche, i: Saisie, id = 'b1') => {
  const slip = { id, employeeId: e.id, year: 2026, month: 9, ...i, computed: compta.computePayslip(e, { year: 2026, month: 9, ...i }, d.payrollSettings) };
  d.payslips.push(slip);
  return slip;
};

describe('payé à la journée', () => {
  it('le brut est le taux fois les jours pointés, une demi-journée pour la moitié, une absence pour rien', () => {
    const { d, e } = dossier({ ...JOUR, primes: [{ label: 'Prime de présence', amount: 80, taxable: true, parJour: true }] });
    core.poserPointage(d, e, 2026, 9, 14, 'A');
    core.poserPointage(d, e, 2026, 9, 15, 'D');
    const i = core.payslipInputFor(d, e, 2026, 9);
    expect(i.temps).toMatchObject({ unite: 'jour', taux: 45.123, nombre: 24.5, jours: 24.5, heuresParJour: 8 });
    expect(i.temps?.aConfirmer).toBeUndefined();
    expect([i.gross, i.workedDays, i.absentDays, i.prorata]).toEqual([1105.514, 24.5, 0, null]);
    // La prime au jour suit les mêmes jours : 80 × 24,5 / 26.
    expect(i.bonuses.map((b) => b.amount)).toEqual([75.385]);
    // Le Cabinet et l'entreprise calculent la même saisie.
    expect(compta.saisieDuMois(d, e, 2026, 9)).toEqual(i);
    expect(compta.computePayslip(e, { year: 2026, month: 9, ...i }, d.payrollSettings).gross).toBe(1180.899);
  });

  it('un congé payé et un férié se paient ; un férié marqué non payé et un jour de maladie, non, sauf réglage', () => {
    const { d, e } = dossier(JOUR, { feries: [{ date: '2026-09-01', nom: 'Férié payé' }, { date: '2026-09-02', nom: 'Férié non payé', paye: false }] });
    d.leaves.push({ id: 'l1', employeeId: e.id, kind: 'conges', from: '2026-09-07', to: '2026-09-08' }, { id: 'l2', employeeId: e.id, kind: 'maladie', from: '2026-09-21', to: '2026-09-21' });
    const i = core.payslipInputFor(d, e, 2026, 9);
    // 26 jours, moins le férié non payé et le jour de maladie.
    expect(i.temps?.nombre).toBe(24);
    expect(i.temps?.detail).toMatchObject({ travailles: 21, conges: 2, feries: 1, feriesNonPayes: 1, maladie: 0, maladieNonPayee: 1 });
    expect(core.direLeDetail(i.temps)).toBe('21 journées travaillées, 2 de congé payé, 1 férié payé ; pas payé : 1 jour de maladie, 1 férié');
    d.payrollSettings.maladieAuTemps = true;
    expect(core.payslipInputFor(d, e, 2026, 9).temps?.nombre).toBe(25);
    // Ce congé de maladie-là, l'entreprise l'a dit payé : il l'est sans le réglage.
    d.payrollSettings.maladieAuTemps = false;
    (d.leaves[1] as { paid?: boolean }).paid = true;
    expect(core.payslipInputFor(d, e, 2026, 9).temps?.detail).toMatchObject({ maladie: 1, maladieNonPayee: 0 });
  });

  it('un dimanche travaillé compte pour une journée, sauf si ses heures sont déjà notées en heures supplémentaires', () => {
    const { d, e } = dossier(JOUR, { hsMaj1: 75 });
    core.poserPointage(d, e, 2026, 9, 6, 'P');
    expect(core.payslipInputFor(d, e, 2026, 9).temps?.nombre).toBe(27);
    const t = d.timesheets?.[0] as Pointe;
    t.hsJours = { 6: { heures: 3, majoration: 75 } }; t.hs = { 75: 3 };
    const i = core.payslipInputFor(d, e, 2026, 9);
    expect(i.temps?.nombre).toBe(26);
    // Trois heures à 175 % du taux d'une heure : 45,123 ÷ 8 × 3 × 1,75 = 29,612.
    expect(i.bonuses).toEqual([{ label: 'Heures supplémentaires : 3 h à +75 %', amount: 29.612, taxable: true, hs: 75, heures: 3 }]);
  });
});

describe('payé à l\'heure', () => {
  it('les heures de l\'horaire, celles tapées sur un jour, une demi-journée : 198,25 heures à 2,667', () => {
    const { d, e } = dossier(HEURE);
    core.poserPointage(d, e, 2026, 9, 14, 'A');
    core.poserPointage(d, e, 2026, 9, 15, 'D');
    expect(core.poserHeures(d, e, 2026, 9, 3, 10.25)).toBe(true);
    const i = core.payslipInputFor(d, e, 2026, 9);
    expect(i.temps).toMatchObject({ unite: 'heure', nombre: 198.25, jours: 24.5 });
    expect([i.gross, i.workedDays]).toEqual([528.733, 24.5]);
    // Effacer les heures d'un jour : la journée reprend celles de son horaire.
    core.poserHeures(d, e, 2026, 9, 3, '');
    expect(core.payslipInputFor(d, e, 2026, 9).temps?.nombre).toBe(196);
    // Un jour hors contrat n'en reçoit pas, et un nombre d'heures ne dépasse pas la journée.
    core.poserHeures(d, e, 2026, 9, 4, 40);
    expect(d.timesheets?.[0]?.heures?.['4']).toBe(24);
    // Marqué absent, le jour perd les heures tapées : redevenu présent, il vaut celles de son horaire.
    core.poserPointage(d, e, 2026, 9, 4, 'A');
    core.poserPointage(d, e, 2026, 9, 4, 'P');
    expect(core.payslipInputFor(d, e, 2026, 9).temps?.nombre).toBe(196);
  });

  it('un retard ne se paie pas ; une heure supplémentaire se paie au taux majoré', () => {
    const { d, e } = dossier(HEURE, { hsMaj1: 75 });
    core.poserPointage(d, e, 2026, 9, 14, 'P');
    (d.timesheets?.[0] as Pointe & { retards?: Record<string, number> }).retards = { 9: 30 };
    core.poserHeuresSup(d, e, 2026, 9, 75, 3);
    const i = core.payslipInputFor(d, e, 2026, 9);
    expect(i.temps?.nombre).toBe(207.5);
    expect(i.bonuses.map((b) => [b.hs, b.amount])).toEqual([[75, 14.002]]);
  });

  it('deux postes qui tapent les heures de deux jours différents gardent les deux', () => {
    const { d, e } = dossier(HEURE);
    core.poserHeures(d, e, 2026, 9, 1, 7);
    const copie = (h: Record<string, number>, quand: number) => ({ ...d, syncWrittenAt: quand, timesheets: d.timesheets?.map((t) => ({ ...t, heures: { ...t.heures, ...h } })) });
    const m = core.mergeData(copie({ 2: 5.5 }, 1), copie({ 3: 9.25 }, 2), { ...d, syncWrittenAt: 0 });
    expect(m.data.timesheets?.[0]?.heures).toEqual({ 1: 7, 2: 5.5, 3: 9.25 });
  });

  it('un mois complet fait l\'équivalent mensuel de la fiche', () => {
    const { d, e } = dossier(HEURE);
    expect(core.payslipInputFor(d, e, 2026, 9).gross).toBe(554.736);
    expect(compta.equivalentMensuel(d.payrollSettings, e)).toBe(554.736);
    expect(compta.equivalentMensuel(d.payrollSettings, { ...e, ...JOUR })).toBe(1173.198);
  });
});

describe('le bulletin payé au temps', () => {
  it('un mois sans pointage le dit ; un nombre tapé à la main fait foi', () => {
    const { d, e } = dossier(JOUR);
    expect(core.payslipInputFor(d, e, 2026, 9).temps?.aConfirmer).toBe(true);
    const i = compta.saisieAuTemps(d, e, 2026, 9, 19);
    expect(i.temps).toMatchObject({ nombre: 19, jours: 19, main: true });
    expect(i.temps?.aConfirmer).toBeUndefined();
    expect([i.gross, i.workedDays]).toEqual([857.337, 19]);
    // Tapé pareil que le calendrier : le nombre est dit, plus rien à confirmer. Pointé, il n'est « à la main » que s'il diffère.
    expect(compta.saisieAuTemps(d, e, 2026, 9, 26).temps).toEqual({ unite: 'jour', taux: 45.123, nombre: 26, jours: 26, heuresParJour: 8, main: true });
    core.poserPointage(d, e, 2026, 9, 14, 'A');
    expect(compta.saisieAuTemps(d, e, 2026, 9, 25).temps?.main).toBeUndefined();
    expect(compta.saisieAuTemps(d, e, 2026, 9, 25).temps?.detail).toMatchObject({ travailles: 25, absences: 1 });
  });

  it('un mois où tout le monde était là est pointé : une journée validée, ou le mois validé, le dit sans rien poser', () => {
    const { d, e } = dossier(JOUR);
    const demande = () => core.payslipInputFor(d, e, 2026, 9).temps?.aConfirmer === true;
    expect(demande()).toBe(true);
    d.joursValides = [{ iso: '2026-08-31' }];
    expect(demande()).toBe(true);
    d.joursValides = [{ iso: '2026-09-01' }];
    expect(demande()).toBe(false);
    expect(core.payslipInputFor(d, e, 2026, 9).temps).toMatchObject({ nombre: 26, detail: { travailles: 26 } });
    // Une journée rouverte ne dit plus rien ; un mois validé, si, jusqu'à ce qu'il soit rouvert.
    d.joursValides = [{ iso: '2026-09-01', rouvertLe: '2026-09-02T08:00:00Z' }];
    expect(demande()).toBe(true);
    d.pointageVersions = [{ ym: '2026-09' }];
    expect(demande()).toBe(false);
    d.pointageOuverts = ['2026-09'];
    expect(demande()).toBe(true);
    // Il pointe par badge : une journée validée à la main ne dit pas qu'il était là.
    d.joursValides = [{ iso: '2026-09-01' }]; e.equipeId = 'q1';
    d.payrollSettings.equipes = [{ id: 'q1', nom: 'Atelier', jours: [1, 2, 3, 4, 5, 6], pointe: 'pointeuse' }];
    expect(demande()).toBe(true);
  });

  it('les contrôles du mois voient un nombre qui ne suit plus le pointage, et ne crient pas « au mois plein »', () => {
    const { d, e } = dossier({ ...JOUR, hireDate: '2026-09-14', endDate: '2026-09-28' });
    core.poserPointage(d, e, 2026, 9, 15, 'A');
    // Trente-cinq dinars de plus par jour qu'à la fiche d'un mois complet : son brut dépasse l'équivalent d'un petit mois.
    e.grossSalary = 400;
    etablir(d, e, core.payslipInputFor(d, e, 2026, 9));
    const controle = (cle: string) => core.controlesDuMois(d, 2026, 9).find((x) => x.id === cle)?.ok;
    expect(['prorata', 'prorata-sortie', 'pointage'].map(controle)).toEqual([true, true, true]);
    core.poserPointage(d, e, 2026, 9, 16, 'A');
    expect(controle('pointage')).toBe(false);
    // Le mois d'après, l'écart se dit en jours : quatorze journées, contre douze.
    const oct = core.payslipInputFor(d, { ...e, endDate: '' }, 2026, 10);
    d.payslips.push({ id: 'b2', employeeId: e.id, year: 2026, month: 10, ...oct, computed: compta.computePayslip(e, { year: 2026, month: 10, ...oct }, d.payrollSettings) });
    expect(core.controlesDuMois(d, 2026, 10).find((x) => x.id === 'ecarts')?.dit).toMatch(/ : 27 j au lieu de 12$/);
  });

  it('ce qu\'il a gagné à une date suit ses jours payés, un férié non payé ne compte pas', () => {
    const { d, e } = dossier(JOUR, { feries: [{ date: '2026-09-01', nom: 'Férié non payé', paye: false }] });
    core.poserPointage(d, e, 2026, 9, 2, 'A');
    const [l] = core.gagneAuJour(d, '2026-09-12');
    // Du 3 au 12 : neuf jours sur les vingt-quatre du mois.
    expect([l?.jours, l?.sur]).toEqual([9, 24]);
    expect(l?.gagne).toBe(Math.floor((l?.net ?? 0) * 9 / 24 + 0.0005));
  });

  it('le brut qui n\'est pas le nombre au taux se refuse, avec le mot juste ; sans jour, pas de bulletin', () => {
    const { d, e } = dossier(JOUR);
    const i = compta.saisieAuTemps(d, e, 2026, 9, 19);
    const v = (x: unknown) => compta.saisiePaieValide(x, e, d.payrollSettings);
    expect(v(i).ok).toBe(true);
    expect(v({ ...i, gross: 857.336 }).motif).toMatch(/n'est pas 19 jours à 45,123/);
    expect(v({ ...i, temps: { ...i.temps, nombre: 0 } }).motif).toBe('Combien de jours ce mois-ci ? Sans jour, il n\'y a pas de bulletin.');
    expect(v({ ...i, temps: { ...i.temps, nombre: 32 } }).motif).toBe('Un mois ne compte pas 32 jours.');
    // Une seule demi-journée dans le mois : un bulletin, à la journée seulement.
    expect(v(compta.saisieAuTemps(d, e, 2026, 9, 0.5)).ok).toBe(true);
    expect(v({ gross: 20, workedDays: 0.5, absentDays: 0 }).ok).toBe(false);
  });

  it('un pointage corrigé après coup se voit sur le bulletin, qui se refait sans perdre ce qu\'on y a tapé', () => {
    const { d, e } = dossier(JOUR, { hsMaj1: 75 });
    core.poserPointage(d, e, 2026, 9, 14, 'A');
    const i = core.payslipInputFor(d, e, 2026, 9);
    const slip = etablir(d, e, { ...i, bonuses: [...i.bonuses, { label: 'Prime de l\'Aïd', amount: 50, taxable: true }] });
    expect(core.pointageSurBulletin(d, slip)?.change).toBe(false);
    core.poserPointage(d, e, 2026, 9, 15, 'A');
    core.poserHeuresSup(d, e, 2026, 9, 75, 2);
    const r = core.pointageSurBulletin(d, slip);
    expect(r).toMatchObject({ change: true, compte: true, heures: true, avant: 25, gross: 1082.952, workedDays: 24 });
    expect(r?.bonuses.map((b) => b.label)).toEqual(['Prime de l\'Aïd', 'Heures supplémentaires : 2 h à +75 %']);
    // Le bulletin remis ne bouge pas : l'écart d'un mois suivant est une journée de moins et deux heures de plus.
    expect(compta.ecartDePointage(e, slip, r, d.payrollSettings)).toBe(Math.round((-45.123 + 19.741) * 1000) / 1000);
  });

  it('une augmentation d\'après se rappelle au nombre du bulletin ; passé d\'une façon d\'être payé à l\'autre, rien', () => {
    const { d, e } = dossier(JOUR);
    const slip = etablir(d, e, compta.saisieAuTemps(d, e, 2026, 9, 24.5));
    expect(compta.ecartDeRappel({ ...e, taux: 47 }, slip, d.payrollSettings)).toBe(45.986);
    expect(compta.ecartDeRappel({ ...e, payeAu: 'heure', taux: 6 }, slip, d.payrollSettings)).toBe(0);
    expect(compta.ecartDeRappel({ ...e, payeAu: undefined, taux: undefined, grossSalary: 1500 }, slip, d.payrollSettings)).toBe(0);
  });

  it('la pièce imprimée dit le nombre et le taux, et plus « Jours ouvrables »', () => {
    const { d, e } = dossier(JOUR);
    const page = core.payslipHtml(etablir(d, e, compta.saisieAuTemps(d, e, 2026, 9, 24.5)), d, { name: 'Atelier', currency: 'DT' });
    expect(page).toContain('Salaire : 24,5 journées à 45,123');
    expect(page).toContain('Payé à la journée');
    expect(page).not.toContain('Jours ouvrables');
    expect(core.direLeTemps({ unite: 'heure', nombre: 1.5, taux: 2.667 })).toMatch(/^1,5 heure à 2,667/);
  });
});

describe('la fiche', () => {
  it('le prix d\'une journée et d\'une heure : au taux de la fiche, ou le brut sur un mois complet', () => {
    const { d, e } = dossier(JOUR), h = { ...e, ...HEURE }, mois = { ...e, payeAu: undefined, taux: undefined, grossSalary: 1300 };
    expect([e, h, mois].map((x) => core.prixDUneJournee(d.payrollSettings, x as Fiche))).toEqual([45.123, 21.336, 50]);
    // Quatre heures à 150 % : 45,123 ÷ 8 × 4 × 1,5 ; 2,667 × 4 × 1,5 ; 1 300 ÷ 208 × 4 × 1,5.
    expect([e, h, mois].map((x) => core.prixDesHeures(d.payrollSettings, x as Fiche, 4, 150))).toEqual([33.842, 16.002, 37.5]);
  });

  it('un changement daté garde ce qui valait avant, d\'une façon d\'être payé à l\'autre, et la fiche suit le dernier', () => {
    const { e } = dossier({ grossSalary: 900 });
    core.poserSalaire(e, '2026-09', JOUR, { le: '2026-09-10' });
    expect(e.salaires).toEqual([{ des: '2026-09', brut: 1173.198, avant: 900, payeAu: 'jour', taux: 45.123, le: '2026-09-10' }]);
    expect([e.payeAu, e.taux, e.grossSalary]).toEqual(['jour', 45.123, 1173.198]);
    // Refait pour le même mois, il se remplace, et « avant » reste le salaire au mois.
    core.poserSalaire(e, '2026-09', { ...JOUR, taux: 47, grossSalary: 1222 });
    expect(e.salaires).toEqual([{ des: '2026-09', brut: 1222, avant: 900, payeAu: 'jour', taux: 47 }]);
    core.poserSalaire(e, '2026-11', { grossSalary: 1300 });
    expect((e.salaires as unknown[])[1]).toEqual({ des: '2026-11', brut: 1300, avant: 1222, payeAuAvant: 'jour', tauxAvant: 47 });
    expect(['payeAu' in e, 'taux' in e, e.grossSalary]).toEqual([false, false, 1300]);
    // Un salarié au mois garde exactement l'entrée d'avant.
    const m = dossier({ grossSalary: 900 }).e;
    core.poserSalaire(m, '2026-09', { grossSalary: 950 }, { le: '2026-09-10' });
    expect(m.salaires).toEqual([{ des: '2026-09', brut: 950, avant: 900, le: '2026-09-10' }]);
  });

  it('l\'attestation, le contrat et l\'avenant disent le prix d\'une journée ou d\'une heure, pas un salaire de mois', () => {
    const { d, e } = dossier(JOUR), co = { name: 'Atelier', currency: 'DT' };
    const texte = (k: string, x: Fiche) => core.hrDocumentHtml(k, x, d, co, { withSalary: true, date: '2026-09-10' }).replace(/<[^>]*>/g, '').replace(/[\s\u202f\u00a0]+/g, ' ');
    expect(texte('attestation', e)).toContain('Son salaire brut s\'élève à 45,123 DT par journée travaillée.');
    expect(texte('contrat', { ...e, ...HEURE })).toContain('Un salaire brut de 2,667 DT par heure travaillée, payé par virement.');
    expect(texte('avenant', e)).toContain('pour un salaire brut de 45,123 DT par journée travaillée.');
    expect(texte('attestation', { ...e, payeAu: undefined, taux: undefined, grossSalary: 900 })).toContain('Son salaire brut mensuel s\'élève à 900,000 DT.');
  });

  it('chaque mois garde la façon d\'être payé qui était la sienne', () => {
    const { e } = dossier({ ...JOUR, salaires: [{ des: '2026-09', brut: 1173.198, avant: 900, payeAu: 'jour', taux: 45.123 }] });
    expect(compta.employeAuMois(e, 2026, 8)).toMatchObject({ grossSalary: 900 });
    expect(compta.employeAuMois(e, 2026, 8).payeAu).toBeUndefined();
    expect(compta.employeAuMois(e, 2026, 9)).toMatchObject({ payeAu: 'jour', taux: 45.123 });
    const retour = { ...e, payeAu: undefined, taux: undefined, grossSalary: 1200, salaires: [...(e.salaires as unknown[]), { des: '2026-11', brut: 1200, avant: 1173.198, payeAuAvant: 'jour', tauxAvant: 45.123 }] } as Fiche;
    expect([8, 10, 11].map((m) => compta.employeAuMois(retour, 2026, m).payeAu)).toEqual([undefined, 'jour', undefined]);
  });

  it('après une augmentation, le bulletin d\'un mois d\'avant suit encore son pointage (ses heures sup au prix d\'alors)', () => {
    const { d, e } = dossier({ grossSalary: 1300 }, { hsMaj1: 25 });
    core.poserPointage(d, e, 2026, 9, 3, 'P'); core.poserHeuresSup(d, e, 2026, 9, 25, 7);
    const b = etablir(d, e, core.payslipInputFor(d, e, 2026, 9));
    expect(core.pointageSurBulletin(d, b)?.change).toBe(false);
    core.poserSalaire(e, '2026-10', { grossSalary: 1451.5 });
    const r = core.pointageSurBulletin(d, b);
    expect([r?.change, r?.heures]).toEqual([false, false]);
    // Un vrai changement, lui, se voit toujours : l'heure d'alors, pas celle d'aujourd'hui.
    core.poserHeuresSup(d, e, 2026, 9, 25, 8);
    expect(core.pointageSurBulletin(d, b)?.heures).toBe(true);
  });
  it('un arrêt maladie se dit payé comme le bulletin le paie : au mois oui, au temps selon le réglage ou le choix', () => {
    const arret = { id: 'c1', employeeId: 'sal-1', kind: 'maladie', from: '2026-09-07', to: '2026-09-09', paid: null as boolean | null };
    const dit = (fiche: Partial<Fiche>, reglages: Record<string, unknown> = {}, paid: boolean | null = null) => {
      const { d } = dossier(fiche, reglages); d.leaves.push({ ...arret, paid });
      return core.leavesOf(d, 'sal-1', 2026).map(l => l.paid);
    };
    expect(dit({ grossSalary: 1300 })).toEqual([true]);
    expect(dit(JOUR)).toEqual([false]);
    expect(dit(JOUR, { maladieAuTemps: true })).toEqual([true]);
    expect(dit(JOUR, {}, true)).toEqual([true]);
    // Un congé payé et une absence sans solde ne changent pas de sens.
    const { d } = dossier(JOUR); d.leaves.push({ ...arret, id: 'c2', kind: 'conges' }, { ...arret, id: 'c3', kind: 'sans-solde' });
    expect(core.leavesOf(d, 'sal-1', 2026).map(l => l.paid)).toEqual([true, false]);
  });
  it('un salarié au mois se calcule comme avant, et ses bulletins ne portent rien de plus', () => {
    const { d, e } = dossier({ grossSalary: 1234.567 });
    core.poserPointage(d, e, 2026, 9, 14, 'A');
    const i = core.payslipInputFor(d, e, 2026, 9);
    expect([i.gross, i.workedDays, i.absentDays]).toEqual([1234.567, 26, 1]);
    expect('temps' in i).toBe(false);
    // Un taux laissé à zéro n'est pas un salarié payé au temps.
    expect('temps' in core.payslipInputFor(d, { ...e, payeAu: 'jour', taux: 0 }, 2026, 9)).toBe(false);
  });

  it('au Cabinet : la fiche garde son taux, et le bulletin sa façon d\'être payé', () => {
    const fiche = { nom: 'Salarié 1', embauche: '2026-01-05', brut: 1173.198, contrat: 'cdi', ...{ payeAu: 'jour', taux: 45.123 } };
    expect(compta.salarieValide(fiche).ok).toBe(true);
    expect(compta.salarieValide({ ...fiche, taux: 0 }).motif).toBe('Le salaire brut d\'une journée doit être supérieur à zéro.');
    expect(compta.normaliserSalarie(fiche, 's1')).toMatchObject({ payeAu: 'jour', taux: 45.123 });
    expect('payeAu' in compta.normaliserSalarie({ ...fiche, payeAu: undefined, taux: undefined }, 's1')).toBe(false);
    const livre = { ...compta.livreVide('cafe', 2026), salaries: [compta.normaliserSalarie(fiche, 's1')], bulletins: [] };
    const temps = { unite: 'jour', taux: 45.123, nombre: 24.5, jours: 24.5, heuresParJour: 8 };
    const r = compta.ajouterBulletin(livre, { id: 'b1', salarieId: 's1', annee: 2026, mois: 9, brut: 1105.514, joursTravailles: 24.5, joursAbsence: 0, primes: [], retenues: [], temps }, {}, 'cabinet', 1);
    expect(r.motif).toBeUndefined();
    expect(r.bulletin).toMatchObject({ temps, brut: 1105.514, joursTravailles: 24.5 });
    expect(compta.ajouterBulletin(livre, { id: 'b2', salarieId: 's1', annee: 2026, mois: 10, brut: 1105.5, joursTravailles: 24.5, joursAbsence: 0, primes: [], retenues: [], temps }, {}, 'cabinet', 1).ok).toBe(false);
  });
});
