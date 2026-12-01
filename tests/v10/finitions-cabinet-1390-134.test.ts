// 1.390.134 — La revue indépendante du 30/11/2026 (N2, N3, N4) : des fichiers choisis ne se jettent plus sans question,
// une déclaration trimestrielle se pointe depuis la ligne d'un dossier, et « la fiche de Essai… » s'élide.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.134 — les finitions du Cabinet', () => {
  it('« Déposer des pièces » demande avant de jeter les fichiers choisis, et dit ce qui se perd (N2)', () => {
    expect(cab).toMatch(/\}, null, \{ garde: \(\) => fichiers\.length > 0, perte: 'Les fichiers choisis ne seront pas déposés\.' \}\);/);
    expect(cab).toMatch(/`<p>\$\{esc\(\(opts && opts\.perte\) \|\| 'Ce que tu viens de taper ne sera pas enregistré\.'\)\}<\/p>`/);
  });

  it('la ligne d\'une déclaration trimestrielle propose de la marquer déposée en entier (N3)', () => {
    expect(cab).toMatch(/x\.t\.sorte !== 'mens' && !x\.pointee && !EC_FAIT\(l\.st\) \? \['pointer-toute', `Marquer toute la \$\{minuscule\(x\.t\.court\)\} déposée…`/);
    expect(cab).toMatch(/'pointer-toute': \(\) => \{ if \(st\.basculerPointage\) st\.basculerPointage\(\); \},/);
  });

  it('un nom qui commence par une voyelle s\'élide (N4)', () => {
    expect(cab).toMatch(/toast\(`Relance notée sur la fiche \$\{deFr\(D\.name\)\}\.`\)/);
    expect(cab).toMatch(/toast\(`Relance notée sur la fiche \$\{deFr\(d\.name\)\} : par WhatsApp\.`\)/);
    expect(cab).not.toMatch(/fiche de \$\{D\.name\}|dossier de \$\{D\.name\}|pièces de \$\{esc\(D\.name\)\}|livres de \$\{esc\(D\.name\)\}/);
  });
});
