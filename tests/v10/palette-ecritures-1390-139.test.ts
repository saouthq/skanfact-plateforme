// 1.390.139 — La revue indépendante du 30/11/2026 (CP-14) : un montant ou une référence tapés dans Ctrl K du Cabinet se
// cherchent dans les écritures du dossier ouvert, au lieu d'articles d'aide sans rapport.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const ligne = (debut: string) => { const i = cab.indexOf(debut); expect(i).toBeGreaterThan(-1); return cab.slice(i, cab.indexOf('\n', i)); };

describe('1.390.139 — la palette et les écritures', () => {
  it('reconnaît un montant ou une référence, pas une question', () => {
    const commePiece = vm.runInNewContext(`(brut) => { ${ligne('const commePiece = ')} return commePiece; }`) as (b: string) => boolean;
    expect(commePiece('1412,945')).toBe(true);
    expect(commePiece('FA-2026')).toBe(true);
    expect(commePiece('FAC-2026-015')).toBe(true);
    expect(commePiece('balance')).toBe(false);
    expect(commePiece('comment lettrer un acompte')).toBe(false);
    expect(commePiece('déclaration 2026')).toBe(false);
  });

  it('propose « Chercher … dans les écritures » du dossier ouvert, juste après les clients, et tait l\'aide', () => {
    expect(cab).toMatch(/kind: 'écritures', main: `Chercher « \$\{brut\} » dans les écritures`, sub: `\$\{dOuvert\.name\} · Consulter › Recherche`/);
    expect(cab).toMatch(/go: \(\) => \{ rechState\.q = brut; location\.hash = adresseCompta\(dOuvert, 'recherche'\); \}/);
    expect(cab).toMatch(/items = ecrans\.concat\(rows, pieces, autresEspaces, acts, qa && !commePiece \? aidesPour\(brut\) : \[\], partout\);\n\s*items\.splice\(ecrans\.length \+ rows\.length, 0, \.\.\.dansEcritures\);/);
  });

  it('la phrase de l\'état vide se lit en entier', () => {
    expect(cab).toMatch(/<div class="res" id="pal-rien"><span class="main muted" style="white-space:normal">\$\{seCherche\(brut\) && trouvees\.q !== brut \? 'Je cherche dans les livres de tes dossiers…'/);
  });
});
