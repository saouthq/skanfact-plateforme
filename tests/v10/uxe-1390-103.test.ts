// 1.390.103 — Cinq retours d'ergonomie de la revue indépendante du 30/11/2026 (#37, UXE-1, 2, 6, 7, 9, 10).
// UXE-6 : « Pour novembre, tu verses … avant le … » — la TVA, les timbres, les retenues et la paie dans UNE phrase, par
// les fonctions qui déclarent. UXE-9 : « Tu dois » comptait les fournisseurs et oubliait les salaires établis à payer.
// UXE-10 : une entreprise qui arrive en novembre se faisait réclamer sa paie d'octobre comme « un oubli ».
// Les montants sont refaits à la main.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  versementDuMois: (data: unknown, company: unknown, y: number, m: number) => { tva: number; timbres: number; total: number; date: string };
  salairesDus: (data: unknown) => { n: number; total: number };
  missingPayslips: (data: unknown, y: number, m: number, o?: unknown) => { id: string }[];
  todoList: (data: unknown, company: unknown, t?: string) => { id: string; detail?: string }[];
};
const societe = { currency: 'DT', stampFee: 1, regimeTva: 'reel' };
const salarie = (x: Record<string, unknown> = {}) => ({ id: 'e1', name: 'Sami', hireDate: '2023-03-01', endDate: '', grossSalary: 1200, ...x });
const bulletin = (y: number, m: number, net: number, paidDate = '') => ({ id: `b${y}${m}`, employeeId: 'e1', year: y, month: m, paidDate, computed: { net, gross: 1200 } });

describe('1.390.103 — les retours d\'ergonomie de la revue (UXE)', () => {
  it('UXE-10 : la paie n\'est pas réclamée avant le premier mois fait dans SkanFact', () => {
    // Saisi le 2 novembre, embauché en 2023 : octobre a été payé ailleurs.
    const arrive = { company: societe, employees: [salarie({ saisiLe: '2026-11-02' })], payslips: [] };
    const R = { reclamer: true };
    expect(C.missingPayslips(arrive, 2026, 10, R)).toEqual([]);
    expect(C.missingPayslips(arrive, 2026, 11, R).map((e) => e.id)).toEqual(['e1']);
    expect(C.todoList(arrive, societe, '2026-11-30').find((l) => l.id === 'bulletins')).toBeUndefined();
    // (1.390.108) Ce qui ÉTABLIT n'est pas borné : saisi le 2 novembre, son bulletin d'octobre se fait encore.
    expect(C.missingPayslips(arrive, 2026, 10).map((e) => e.id)).toEqual(['e1']);
    // Le premier bulletin établi ici borne aussi : septembre (fait ailleurs) n'est pas réclamé, un trou après l'est.
    const suivi = { company: societe, employees: [salarie()], payslips: [bulletin(2026, 9, 1000), bulletin(2026, 11, 1000)] };
    expect(C.missingPayslips(suivi, 2026, 8, R)).toEqual([]);
    expect(C.missingPayslips(suivi, 2026, 10, R).map((e) => e.id)).toEqual(['e1']);
    // Le mois dit par l'entreprise passe avant tout.
    const dit = { company: { ...societe, paieDepuis: '2026-12' }, employees: [salarie()], payslips: [bulletin(2026, 9, 1000)] };
    expect(C.missingPayslips(dit, 2026, 11, R)).toEqual([]);
    // Une fiche d'avant (ni date de saisie, ni bulletin) : rien ne change.
    expect(C.missingPayslips({ company: societe, employees: [salarie()], payslips: [] }, 2025, 1, R).map((e) => e.id)).toEqual(['e1']);
  });

  it('UXE-10 : la ligne « À faire » ne parle plus d\'oubli, et la fiche neuve porte sa date de saisie', () => {
    const data = { company: societe, employees: [salarie()], payslips: [bulletin(2026, 9, 1000)] };
    const l = C.todoList(data, societe, '2026-11-30').find((x) => x.id === 'bulletins');
    expect(l?.detail).not.toMatch(/oubli/);
    const paie = readFileSync('modules/personnel/ecrans/entreprise/paie.js', 'utf8');
    expect(paie).toMatch(/if \(!employee\) \{ if \(!e\.saisiLe\) e\.saisiLe = C\.today\(\); data\.employees\.push\(e\); \}/);
  });

  it('UXE-9 : « Tu dois » compte les salaires établis et pas encore payés', () => {
    const data = { company: societe, employees: [salarie()], payslips: [bulletin(2026, 10, 980.5, '2026-11-05'), bulletin(2026, 11, 1012.25)] };
    // (1.390.233) Le compte dit aussi ses mois, pour le geste qui mène à chacun.
    expect(C.salairesDus(data)).toEqual({ n: 1, total: 1012.25, mois: [{ ym: '2026-11', year: 2026, month: 11, n: 1, total: 1012.25 }] });
    expect(C.salairesDus({ payslips: [] })).toMatchObject({ n: 0, total: 0 });
    const app = lireEcran('v10/app.js');
    expect(app).toContain('const salDus = C.salairesDus(data);');
    expect(app).toContain('id="dois-salaires"');
  });

  it('UXE-6 : ce qu\'on verse pour le mois, dans une phrase, par la fonction qui déclare', () => {
    // Novembre : 1 000 HT à 19 % → 190 de TVA, 1 timbre ; à verser avant le 28 décembre.
    const data = { clients: [{ id: 'c1', name: 'Client' }], documents: [{ id: 'f1', type: 'facture', status: 'envoyée', number: 'FAC-2026-001', date: '2026-11-10', clientId: 'c1',
      lines: [{ label: 'Prestation', qty: 1, unitPrice: 1000, vatRate: 19 }] }] };
    const v = C.versementDuMois(data, societe, 2026, 11);
    expect(v.tva).toBeCloseTo(190, 3);
    expect(v.timbres).toBeCloseTo(1, 3);
    expect(v.total).toBeCloseTo(191, 3);
    expect(v.date).toBe('2026-12-28');
    expect(lireEcran('v10/app.js')).toContain('id="vat-a-verser"');
  });

  it('UXE-1, 2, 7 : la caisse se crée depuis le paiement, la marge dit qu\'elle est surestimée, le métier choisi reste à l\'écran', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain('const phraseSansCompte = (rend, mode) =>');
    expect(app).toMatch(/accountForm\(null, rattache, CAISSE_NEUVE\(\)\)/);
    expect(app).toContain("['first-caisse', '+ Créer ma caisse (les espèces)'");
    expect(app).toContain("$('#first-caisse').onclick = () => accountForm(null, () => render(), CAISSE_NEUVE());");
    expect(app).toContain('id="s-c-marge-sur"');
    // (1.390.221) Au premier « Continuer », pas au choix du métier : la page ne défile plus sous la souris.
    const asst = readFileSync('web/public/plateforme/assistant.js', 'utf8');
    expect(asst).toContain("if (!montre && $('#as-remplir') && !enVue(bloc)) {");
    expect(asst).toContain("bloc.scrollIntoView({ block: 'nearest', behavior: 'smooth' });");
    expect(asst.slice(asst.indexOf('r.onchange = () => {'), asst.indexOf("$('#as-suite').onclick"))).not.toContain('scrollIntoView');
  });
});
