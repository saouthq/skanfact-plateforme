// 1.390.111 — La revue indépendante du 30/11/2026 : quatre chiffres (les enfants d'un salarié qui n'est pas chef de famille,
// le trop d'un paiement groupé, le jour où un chèque a été reçu, l'écart d'un relevé quand on change de fichier).
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { calculerBulletin } from '../../moteur/paie.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const C = ecranDeLaPlateforme('core.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => { situation: { enfantsDeduits: number }; irpp: number }; payrollSettings: (d: unknown) => unknown; irppAnnual: (b: number, t: { upTo: number | null; rate: number }[]) => number };

describe('1.390.111 — quatre chiffres', () => {
  it('les enfants ne se déduisent que chez le chef de famille, à l\'écran comme au serveur (N10-1)', () => {
    const st = C.payrollSettings({});
    const pas = C.computePayslip({ grossSalary: 1200, headOfFamily: false, children: 2 }, { gross: 1200, workedDays: 26 }, st);
    const sans = C.computePayslip({ grossSalary: 1200, headOfFamily: false, children: 0 }, { gross: 1200, workedDays: 26 }, st);
    expect(pas.situation.enfantsDeduits).toBe(0);
    expect(pas.irpp).toBe(sans.irpp);
    const chef = C.computePayslip({ grossSalary: 1200, headOfFamily: true, children: 2 }, { gross: 1200, workedDays: 26 }, st);
    expect(chef.situation.enfantsDeduits).toBe(2);
    const B = { cnssSalarie: 91_800n, cnssEmployeur: 165_700n, accidentTravail: 0n, tfp: 0n, foprolos: 0n, fraisPro: 100_000n, plafondFraisPro: 2_000_000n, chefDeFamille: 300_000n, parEnfant: 100_000n, enfantsMax: 4, tranches: [], solidarite: 0n };
    expect(calculerBulletin({ enfants: 2 }, { brut: 1_200_000n, joursOuvrables: 26_000n }, B).deductionsFamille).toBe(0n);
  });

  it('l\'impôt annuel s\'arrondit juste au demi-millime, à l\'écran comme au serveur (89,370 × 15 % = 13,406)', () => {
    const T = [{ upTo: 5000, rate: 0 }, { upTo: 10000, rate: 15 }, { upTo: null, rate: 25 }];
    expect(C.irppAnnual(5089.37, T)).toBe(13.406);
    expect(C.irppAnnual(12000, T)).toBe(1250);
  });

  it('un paiement groupé plus grand que ce qui est dû éteint son bouton, et dit pourquoi (V-12)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("const trop = montant > tc + 0.0005;\n        $('#ok', root).disabled = trop;");
  });

  it('la fiche client dit le jour où un chèque a été reçu, l\'échéance dessous (V-13)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain('${C.fmtDate((p.effet && p.effet.recuLe) || p.date)}${p.effet && p.effet.recuLe && p.effet.recuLe !== p.date ? `<small>à la banque le ${C.fmtDate(p.date)}</small>` : \'\'}');
  });

  it('l\'écart d\'un relevé se rejuge sur le fichier qu\'on vient de choisir (N1 de #11)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("if (finLue) verdictFin('lu dans le relevé');\n          // (1.390.111");
    expect(cab).toContain("else if (finTouche) verdictFin('');");
  });
});
