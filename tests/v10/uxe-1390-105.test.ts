// 1.390.105 — Quatre retours de la revue indépendante du 30/11/2026 (#37, UXE-11, UXE-12, UXE-14, UXE-16).
// UXE-14 (bloquant, À VÉRIFIER par un expert) : le calendrier donnait le 28 à toute entreprise ; une personne physique
// déclare le 15. La forme juridique se demande, et décide du jour.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Regle = { id: string; day: number; note: string; forme?: string };
const C = ecranDeLaPlateforme('core.js') as {
  formeJuridique: (company: unknown) => string;
  fiscalDeadlines: (data: unknown) => Regle[];
  daysInMonth: (y: number, m: number) => number;
};
const tva = (company: Record<string, unknown>) => C.fiscalDeadlines({ company }).find((r) => r.id === 'tva') as Regle;

describe('1.390.105 — pointage, abonnement, forme juridique, export (UXE)', () => {
  it('UXE-14 : le jour limite de la déclaration mensuelle suit la forme juridique', () => {
    expect(tva({ formeJuridique: 'physique', name: 'Mounira Ben Salah' }).day).toBe(15);
    expect(tva({ formeJuridique: 'morale', name: 'Electro Sud' }).day).toBe(28);
    // Sans réponse, la raison sociale d'une société suffit ; sinon le jour d'avant, et la note demande la forme.
    expect(C.formeJuridique({ name: 'Gharbi Informatique SARL' })).toBe('morale');
    expect(C.formeJuridique({ name: 'Atlas S.U.A.R.L.' })).toBe('morale');
    expect(C.formeJuridique({ name: 'Mercerie Salah' })).toBe('');
    const inconnue = tva({ name: 'Mercerie Salah' });
    expect(inconnue.day).toBe(28);
    expect(inconnue.note).toMatch(/le 15 en nom propre \(personne physique\), le 28 pour une société/);
    // Un jour réglé à la main passe avant la forme.
    expect(C.fiscalDeadlines({ company: { formeJuridique: 'physique' }, fiscalDeadlines: [{ id: 'tva', day: 20 }] }).find((r) => r.id === 'tva')?.day).toBe(20);
  });

  it('UXE-14 : la forme se demande dans l\'assistant et se règle dans la fiche', () => {
    const as = readFileSync('web/public/plateforme/assistant.js', 'utf8');
    expect(as).toContain('<input type="radio" name="formeJuridique" value="physique"');
    expect(as).toContain("const forme = f.querySelector('input[name=\"formeJuridique\"]:checked');");
    expect(readFileSync('web/public/v10/onboarding.js', 'utf8')).toContain("'activity', 'taxRegime', 'formeJuridique'].forEach(k => {");
    const app = lireEcran('v10/app.js');
    // (maquette des Réglages, 14/12/2026) Dans la fiche, deux tuiles ; aucune cochée tant que la forme n'est pas précisée.
    expect(app).toContain("rgTuiles('formeJuridique', [{ v: 'physique', t: 'En nom propre'");
    expect(app).toContain("{ v: 'morale', t: 'Société', s: 'SARL, SUARL, SA…' }], c.formeJuridique || '')");
  });

  it('UXE-11 : sans pointage réglé ni rien de pointé, les bulletins ne l\'attendent pas', () => {
    const paie = readFileSync('modules/personnel/ecrans/entreprise/paie.js', 'utf8');
    const i = paie.indexOf('function bloquantsDe(y, m) {');
    const corps = paie.slice(i, paie.indexOf('\n    }\n', i));
    expect(corps).toMatch(/if \(!C\.payrollSettings\(data\)\.pointageRegle && rienPointe\) return \[\];/);
    expect(corps).toMatch(/const rienPointe = !\(data\.timesheets \|\| \[\]\)\.some\(/);
  });

  it('UXE-12 : la fenêtre du choix dit qu\'il ne se change plus une fois la facture faite', () => {
    // (1.390.361) La page « Ton abonnement » vit dans abonnement-page.js, chargée à son ouverture.
    const ab = readFileSync('web/public/plateforme/abonnement.js', 'utf8') + readFileSync('web/public/plateforme/abonnement-page.js', 'utf8');
    expect(ab).toContain("<li><b>Une fois ta facture faite, ce choix ne se change plus d'ici</b>");
  });

  it('UXE-16 : la liste des factures exporte un trimestre, et Ctrl K y mène', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("if ($('#lf-exporter')) $('#lf-exporter').onclick = () => exporterFactures();");
    expect(app).toContain("['Exporter mes factures (trimestre, année, du… au…)', () => exporterFactures()],");
    expect(app).toContain('C.salesJournal(data, company(), { from: p.from, to: p.to })');
    // Les trimestres proposés, refaits à la main au 30/11/2026 : le 4e d'abord, puis en remontant, et les années.
    const i = app.indexOf('function periodesExport(t) {');
    const src = app.slice(i, app.indexOf('\n  }\n', i) + 4);
    const ctx: Record<string, unknown> = { C: { daysInMonth: C.daysInMonth } };
    vm.runInNewContext(`${src}; out = periodesExport('2026-11-30');`, ctx);
    const P = ctx.out as { id: string; from: string; to: string }[];
    expect(P.slice(0, 3).map((p) => [p.id, p.from, p.to])).toEqual([['2026-T4', '2026-10-01', '2026-12-31'], ['2026-T3', '2026-07-01', '2026-09-30'], ['2026-T2', '2026-04-01', '2026-06-30']]);
    expect(P[7]?.id).toBe('2025-T1');
    expect(P.slice(8).map((p) => p.id)).toEqual(['2026', '2025']);
  });
});
