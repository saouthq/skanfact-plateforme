// 1.390.164 — La revue indépendante (DIR-18) : hors d'une fenêtre, le signe moins retiré d'une case de montant (« -4 »
// compté devenait 4) ne se disait que par un message passager. La case reste marquée en rouge, l'explication au survol,
// jusqu'à ce qu'on y revienne.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.164 — le signe moins retiré se voit sur la case', () => {
  it('hors d\'une fenêtre, la case dont on a retiré un signe ou une lettre reste marquée', () => {
    const i = app.indexOf("document.addEventListener('input', e => {\n    const x = e.target;\n    if (!(x instanceof HTMLInputElement) || !x.hasAttribute('data-montant')) return;");
    expect(i).toBeGreaterThan(-1);
    const bloc = app.slice(i, app.indexOf('\n  });', i));
    expect(bloc).toMatch(/if \(propre !== x\.value && !garderSigne\) \{\n\s+x\.classList\.add\('champ-faute'\); x\.setAttribute\('aria-invalid', 'true'\);/);
    expect(bloc).toMatch(/x\.dataset\.retire = '1'; x\.dataset\.retireRevu = '';/);
    // La marque ne s'en va qu'une fois la case revue (un nouveau passage du curseur) ou vidée.
    expect(bloc).toMatch(/else if \(x\.dataset\.retire && \(x\.dataset\.retireRevu === '1' \|\| propre\.trim\(\) === ''\)\)/);
    expect(app).toMatch(/if \(x instanceof HTMLInputElement && x\.dataset\.retire\) x\.dataset\.retireRevu = '1';/);
    });

  it('dans l\'éditeur de pièce, un prix négatif se dit sous la ligne', () => {
    expect(app).toMatch(/if \(\(isInv \|\| isQ\) && !l\.noDiscount && \(Number\(l\.unitPrice\) \|\| 0\) < 0\) r\.push\('<span class="alerte">prix négatif : /);
  });
});
