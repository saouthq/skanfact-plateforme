// (1.390.213) Le rouge de la vérification du 07/12/2026 (09e371cf) : la lecture des pièces classées, lancée depuis « Pièces
// reçues », finissait après le passage aux pièces d'un dossier et repeignait l'écran de tout le cabinet par-dessus.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');

describe('(1.390.213) le rouge du 07/12, la suite', () => {
  it('un redessin qui suit une réponse des pièces se fait sur l\'écran du moment', () => {
    const c = lire('modules/socle/ecrans/cabinet/app-1.js');
    expect(c).toContain("const redessiner = () => drawPieces(view, location.hash.startsWith('#/pieces') ? location.hash.split('/')[2] : idDossier);");
    expect(c).not.toContain('const redessiner = () => drawPieces(view, idDossier);');
  });

  it('un redessin de la même page ne ferme pas la palette Ctrl K où l\'on tape', () => {
    const c = lire('modules/socle/ecrans/entreprise/app-1.js');
    expect(c).toContain('const autrePage = currentHash !== location.hash;');
    expect(c).toContain("if (autrePage && !(palette && palette.dataset.sur === location.hash)) closePalette();");
  });
});
