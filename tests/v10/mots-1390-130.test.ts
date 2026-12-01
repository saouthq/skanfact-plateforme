// 1.390.130 — La revue indépendante du 30/11/2026 (CP-28, C9) : la recherche des Réglages lit des mots séparés et le libellé
// d'un champ sans ses « le … de chaque mois » ; les rôles du cabinet se nomment d'un seul vocabulaire.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const reg = fs.readFileSync('web/public/v10/reglages.js', 'utf8');
const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.130 — les mots', () => {
  it('la recherche des Réglages ne colle plus les morceaux voisins, et ignore le « le … de chaque mois » (CP-28)', () => {
    const i = reg.indexOf('function texteUtile(el) {');
    const corps = reg.slice(i, reg.indexOf('\n  }\n', i));
    expect(corps).toMatch(/querySelectorAll\('button\.i, textarea, \.suffixe-av, \.suffixe-ap'\)/);
    expect(corps).toMatch(/createTreeWalker\(c, NodeFilter\.SHOW_TEXT\)/);
    expect(corps).toMatch(/morceaux\.join\(' '\)/);
    expect(corps).not.toMatch(/return \(c\.textContent/);
  });
  it('les rôles du cabinet se disent par leurs noms : supervision, saisie, validation (C9)', () => {
    expect(cab).not.toMatch(/Un associé voit tous les dossiers|un collaborateur, ceux qu/);
    expect(cab).toMatch(/La supervision voit tous les dossiers ; la saisie et la validation, ceux qu'on leur confie/);
    expect(cab).toMatch(/La supervision\s+voit tous les dossiers ; la saisie et la validation, ceux que la supervision leur confie/);
  });
});
