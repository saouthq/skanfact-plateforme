// 1.390.157 — La revue indépendante (ROB-2) : au Cabinet, une écriture commencée et gardée sur le poste ne se disait pas
// quand la Saisie rouvrait « Face à la pièce » (un mois avec une pièce reçue) : le bandeau se posait dans la grille cachée.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const i = cab.indexOf('function proposerReprise(el, root, dossier)');
const corps = cab.slice(i, cab.indexOf('\n  }\n', i));

describe('1.390.157 — l\'écriture gardée se voit dans toutes les vues de la Saisie', () => {
  it('le bandeau ne se pose sur l\'en-tête de la grille que s\'il est visible, sinon au-dessus de la barre des pièces', () => {
    expect(i).toBeGreaterThan(-1);
    expect(corps).toMatch(/const tete = \(t0 && t0\.offsetParent \? t0 : null\) \|\| \$\('\.sx-barre', el\) \|\| el\.firstElementChild;/);
  });

  it('« Reprendre » rouvre la grille au kilomètre', () => {
    const ok = corps.slice(corps.indexOf("$('#sa-reprendre-ok', ban).onclick"));
    expect(ok.slice(0, ok.indexOf('\n'))).toMatch(/sxState\.mode = 'km'; sxState\.grille = true; drawLivres\(root, dossier\);/);
  });
});
