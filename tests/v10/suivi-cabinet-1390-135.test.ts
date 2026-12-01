// 1.390.135 — La revue indépendante du 30/11/2026 (N1) : la supervision n'est pas « suit 0 dossier », et un dossier que
// personne n'a en charge ne se dit plus « personne ne le suit » quand la supervision le voit.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.135 — qui suit quoi', () => {
  it('« Confier à… » dit qu\'une supervision voit tous les dossiers quand elle n\'en suit aucun', () => {
    expect(cab).toMatch(/\$\{c\.role === 'supervision' && !charge\(c\) \? 'voit tous les dossiers, n\\'en suit aucun' : `suit \$\{pl\(charge\(c\), 'dossier'\)\}`\}/);
  });

  it('la fiche d\'un dossier sans responsable dit que la supervision le voit, et le geste qui le confie', () => {
    expect(cab).toMatch(/Personne n\\'en a encore la charge : la supervision le voit, « Confier à… » le donne à quelqu\\'un\./);
    expect(cab).not.toMatch(/Personne ne suit encore ce dossier/);
  });
});
