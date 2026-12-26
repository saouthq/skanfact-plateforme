// (1.390.48) Trois écrans changeaient de sens passé une date ou un dimanche, et les tests ne le voyaient que ces jours-là :
// - la pastille d'un mois de paie disait « non déclarée » au-dessus de « déposée le … par ton cabinet », passé le 28 ;
// - au Cabinet, un mois validé en retard proposait « se dépose sur e-jibaya » au lieu de « Préparer la déclaration » ;
// - un congé posé un dimanche affichait « Ce congé − 0 jour », et la fenêtre changeait de hauteur avec la nature.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const lire = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '../..', f), 'utf8');
const paie = lire('modules/personnel/ecrans/entreprise/paie.js');
const cab = lire('modules/socle/ecrans/cabinet/app-1.js');
const ligne = (src: string, motif: string) => { const i = src.indexOf(motif); return i < 0 ? '' : src.slice(src.lastIndexOf('\n', i) + 1, src.indexOf('\n', i)); };

describe('ce qui change de sens après une date (1.390.48)', () => {
  // (1.390.396) La règle vit dans `declarationDuMois`, que lisent la frise, la pastille et « Ce que tu verses ».
  const debut = paie.indexOf('const declarationDuMois = (y, m) => {'), decl = paie.slice(debut, paie.indexOf('\n    };\n', debut) + 7);
  const lu = paie.indexOf('const d = declarationDuMois(y, m);'), rendu = paie.slice(lu, paie.indexOf('\n    };\n', lu));
  const pastille = (depose: boolean | { payeeLe: string }, due: string) => vm.runInNewContext(`(function () { const y = 2026, m = 10, data = {}; ${decl} ${rendu} })()`,
    { depotDeLaDeclaration: () => depose, relireDepotPaie: null, C: { today: () => '2026-11-29', addMonths: () => '2026-11-01', declarationMensuelleSalaires: () => ({ salaries: 2, dueDate: due }) } });

  it('la pastille d\'une déclaration déposée par le cabinet dit « à verser », puis « en retard » — jamais « non déclarée »', () => {
    expect(Math.min(decl.length, rendu.length)).toBeGreaterThan(20);
    expect(pastille(true, '2026-11-30')).toEqual(['ambre', 'à verser']);
    expect(pastille(true, '2026-11-28')).toEqual(['rouge', 'en retard']);
    expect(pastille(false, '2026-11-28')).toEqual(['rouge', 'non déclarée']);
    expect(pastille(false, '2026-11-30')).toEqual(['ambre', 'à déclarer']);
    // (1.390.235) Déposée et payée par le cabinet : le mois est déclaré, échéance passée ou non.
    expect(pastille({ payeeLe: '2026-11-20' }, '2026-11-28')).toEqual(['ok', 'déclarée']);
  });

  it('au Cabinet, un mois validé en retard propose de préparer sa déclaration, avant la ligne générique', () => {
    const prepare = cab.indexOf("else if (cl === 'pret' && (mot === 'révisé' || mot === 'validé')) attend.push(['rev', 'rouge'");
    const generique = cab.indexOf("else if (cl === 'pret') attend.push(['rev', 'rouge'");
    expect(prepare).toBeGreaterThan(0);
    expect(generique).toBeGreaterThan(prepare);
    // (revue du 23/12) Et celle de CE mois : le lien l'emporte avec lui.
    expect(cab.slice(prepare, generique)).toContain("['Préparer la déclaration', versDecl(m)]");
    expect(cab).toContain('const versDecl = m => `#/dossier/${encodeURIComponent(d.id)}/comptabilite/declaration/${m}`;');
  });

  it('sans jour ouvrable, la fenêtre d\'une absence ne montre aucun tableau de solde', () => {
    const l = ligne(paie, "+ (!days ? '' : bal && v.kind === 'conges' ? soldeApresConge(");
    expect(l).toContain("effetAbsence(employeeById(v.employeeId), days, paid, v, bal)");
  });
});
