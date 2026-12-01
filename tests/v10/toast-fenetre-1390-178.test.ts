// 1.390.178 — La revue indépendante (issue 8, « toujours là ») : dans une fenêtre, le message rouge d'un refus, posé en
// bas de l'écran, cachait « Annuler » et « Enregistrer » plusieurs secondes. Tant qu'une fenêtre est ouverte, il se pose en
// haut, dans la marge qui la précède ; au téléphone il y était déjà, et la règle ne le sort pas de l'écran.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const style = fs.readFileSync('web/public/v10/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('1.390.178 — le message ne couvre plus les boutons d\'une fenêtre', () => {
  it('une fenêtre ouverte pose le message en haut de l\'écran, sur ordinateur seulement', () => {
    const bloc = style.match(/@media \(min-width: 701px\) \{([\s\S]*?)\n\}/);
    expect(bloc).not.toBeNull();
    const regles = bloc ? bloc[1] : '';
    expect(regles).toMatch(/body:has\(#modal-root \.modal-bg\) #toast \{ bottom: auto; top: 22px;/);
    expect(regles).toMatch(/body:has\(#modal-root \.modal-bg\) #toast\.show \{ transform: translateX\(-50%\) translateY\(0\); \}/);
  });

  it('hors de ce bloc, aucune règle ne déplace le message d\'une fenêtre (le téléphone garde sa pleine largeur)', () => {
    const hors = style.replace(/@media \(min-width: 701px\) \{[\s\S]*?\n\}/, '');
    expect(hors).not.toMatch(/modal-bg\) #toast/);
  });
});
