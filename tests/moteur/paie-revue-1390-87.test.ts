// 1.390.87 — La revue indépendante de la paie (30/11/2026) : l'indemnité de congés du bulletin de sortie ne revient pas
// dans le solde de tout compte du Cabinet (CALCP-1), « Un bulletin » ne refait pas un mois déjà établi (CALCP-2), et le
// bulletin préparé au Cabinet pour un client relié reprend ses primes du mois et ses saisies sur salaire (CALCP-9).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = Record<string, unknown>;
const compta = ecranDeLaPlateforme('compta.js') as {
  livreVide: (dossier: string, annee: number) => Record<string, unknown> & { salaries: Ligne[]; bulletins: { primes: Ligne[] }[] };
  ajouterBulletin: (livre: unknown, b: unknown, baremes: Ligne, qui: string, quand: number) => { ok: boolean; motif?: string; bulletin: { primes: Ligne[] } };
  saisieDuMois: (data: unknown, e: unknown, y: number, m: number) => { bonuses: Ligne[]; deductions: Ligne[] };
  indemniteLicenciement: (data: unknown, id: string, d: string) => { montant: number; annees: number } | null;
};

describe('1.390.87 — la revue de la paie', () => {
  it('l\'indemnité de congés posée sur le bulletin de sortie garde sa marque au rangement du Cabinet', () => {
    const l = compta.livreVide('atelier', 2026);
    l.salaries = [{ id: 's1', nom: 'Hedi Sortie', brut: 1300, chefDeFamille: false, enfants: 0, contrat: 'cdi', embauche: '2023-04-10', sortie: '2026-12-12', actif: true }];
    const conges = { label: 'Indemnité de congés non pris (16,5 jours)', amount: 825, taxable: true, conges: true };
    const r = compta.ajouterBulletin(l, { id: 'b1', salarieId: 's1', annee: 2026, mois: 12, brut: 500, joursTravailles: 26, joursAbsence: 0, primes: [conges], retenues: [] }, {}, 'cabinet', 1);
    expect(r.ok, r.motif).toBe(true);
    expect(r.bulletin.primes[0]).toMatchObject({ conges: true, amount: 825 });
  });

  it('le moteur reprend le 13e mois posé par le client et sa saisie sur salaire, quand l\'employé les porte', () => {
    const e = { id: 'm1', name: 'Mounir Primes', grossSalary: 2000, hireDate: '2024-01-01',
      variables: [{ id: 'v1', mois: '2026-12', label: '13e mois', amount: 2000, taxable: true }],
      saisies: [{ id: 'x1', creancier: 'Tribunal', total: 900, monthly: 150, debut: '2026-12' }] };
    const i = compta.saisieDuMois({ employees: [e], payslips: [], leaves: [], timesheets: [] }, e, 2026, 12);
    expect(i.bonuses.find((b) => b['label'] === '13e mois')?.['amount']).toBe(2000);
    expect(i.deductions.find((d) => d['saisieId'] === 'x1')?.['amount']).toBe(150);
  });

  it('le Cabinet passe au moteur les primes du mois et les saisies d\'un client relié', () => {
    const cab = fs.readFileSync(new URL('../../modules/personnel/ecrans/cabinet/paie.js', import.meta.url), 'utf8');
    const debut = cab.indexOf('const donneesDuPointage = (dossier, L) => {');
    const corps = cab.slice(debut, cab.indexOf('\n  };', debut));
    expect(debut).toBeGreaterThan(0);
    expect(corps).toContain('api.paieDuDossierV10(dossier.id)');
    expect(corps).toMatch(/variables: x\.variables \|\| autres\(x\.id\)\.variables \|\| \[\], saisies: x\.saisies \|\| autres\(x\.id\)\.saisies \|\| \[\]/);
  });

  it('« Un bulletin » saute les mois qui ont déjà le leur, et un refus « recharge la page » propose de recharger', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    expect(app).toContain('while (aSonBulletin(ym) && ym < fin) ym = C.addMonths(ym + \'-01\', 1, 1).slice(0, 7);');
    expect(app).toMatch(/const recharger = [^;\n]*\/Recharge la page\/\.test\(plainError\(e\)\);/);
  });

  it('l\'indemnité de licenciement compte l\'ancienneté en fraction exacte (3 ans et 8 mois), arrondie une fois', () => {
    // 1 300 DT par mois, 26 jours : 50 DT par jour ; 2 jours par année ; embauché le 10/04/2023, sorti le 12/12/2026.
    const data = { payrollSettings: { indemniteJoursParAn: 2 }, leaves: [], payslips: [],
      employees: [{ id: 'h1', name: 'Hedi Sortie', grossSalary: 1300, hireDate: '2023-04-10', endDate: '2026-12-12', sortieMotif: 'licenciement' }] };
    const il = compta.indemniteLicenciement(data, 'h1', '2026-12-12');
    expect(il?.montant).toBeCloseTo(366.667, 3);
    expect(il?.annees).toBeCloseTo(3.67, 2);
  });

  it('le bulletin à l\'écran : l\'absence a sa ligne, et la CNSS dit sa base cotisable ; le Cabinet sert les salariés du mois ; les mois payés se disent', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    expect(app).toContain("l(`Absence (${nbJours(Number(c.absentDays) || 0)} sans solde)`, `− ${f(Math.abs(Number(c.absenceCut)))}`)");
    expect(app).not.toContain("moins ${nbJours(Number(c.absentDays) || 0)} sans solde");
    expect((app.match(/% de \$\{f\(c\.cnssBase\)\}, le brut cotisable/g) || []).length).toBe(2);
    expect(app).toContain("defaut = premierMoisNonPaye(e0), payes = moisPayesDe(e0);");
    expect(app).toContain("debut: premierMoisNonPaye(emp)");
    const cab = fs.readFileSync(new URL('../../modules/personnel/ecrans/cabinet/paie.js', import.meta.url), 'utf8');
    expect(cab).toContain('const aServir = actifs.filter(x => !dejaServis.has(x.id) && duMoisIds.has(x.id));');
  });

  it('dans une fenêtre, « -500 » reste écrit dans une case de montant, et le bouton principal refuse sur la case', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    expect(app).toContain("const garderSigne = x.hasAttribute('data-signe') || !!x.closest('.modal');");
    expect(app).toMatch(/if \(montantFaux\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); refus\(montantFaux,/);
  });
});
