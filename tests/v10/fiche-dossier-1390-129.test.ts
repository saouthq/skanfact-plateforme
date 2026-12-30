// 1.390.129 — La revue indépendante du 30/11/2026 (C2, C3) : la fiche d'un dossier sans début de mission ne réclame aucun
// mois, une date limite passée se dit, et « À VÉRIFIER » ne se lit qu'une fois, dans la légende.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const i = cab.indexOf("// L'en-tête.\n    const tenirFd = ");
const tete = cab.slice(i, cab.indexOf('const lien = lienRelie(d);', i));

describe('1.390.129 — la fiche du dossier', () => {
  it('sans début de mission, l\'en-tête ne réclame pas le mois à déposer (C2)', () => {
    expect(i).toBeGreaterThan(-1);
    // (1.390.493) Un client tenu au cabinet dont la question attend non plus.
    expect(tete).toMatch(/const debutAttend = debutAPreciser\(d\) \|\| tenirFd;/);
    expect(tete).toMatch(/!sansTva && !debutAttend && !tard\.includes\(mp\)/);
    expect(tete).toMatch(/: `à déposer, le \$\{jjmm\(limiteDe\(mp, d\)\)\} est passé`/);
  });
  it('« À VÉRIFIER » ne se répète plus sur la même date : seule la légende le porte (C3)', () => {
    expect(tete).not.toMatch(/\(À VÉRIFIER(\\u2060)?\)/);
    expect(cab).toMatch(/<b>La prochaine : \$\{esc\(moisLong\(prochaine\)\)\}, le \$\{jjmm\(limiteDe\(prochaine, d\)\)\}<\/b><\/span>/);
    expect(cab).toMatch(/' \(À VÉRIFIER\\u2060 pour ton cabinet\)<\/span>'/);
  });
});
