// 1.390.167 — La revue indépendante (DIR-14) : la page qui refuse une entreprise (le compte n'est pas de son équipe) était
// une phrase en gras et deux boutons sur un fond vide, et « Revenir à mon entreprise » ne disait pas laquelle. Elle devient
// une carte, le nom de l'application en tête, et le lien dit où il mène : l'entrée, qui ouvre ses propres entreprises.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const poste = readFileSync('web/public/plateforme/poste.js', 'utf8');

describe('1.390.167 — la page de refus', () => {
  it('le refus est une carte, et le lien dit où il mène', () => {
    const i = poste.indexOf('  function refuser(texte, autre) {');
    expect(i).toBeGreaterThan(-1);
    const f = poste.slice(i, poste.indexOf('\n  }\n', i));
    expect(f).toContain('<div class="po-carte"><p class="po-marque">SkanFact</p>');
    expect(f).toContain('<a href="/" id="poste-continuer">Revenir à mes entreprises</a>');
    expect(f).not.toContain('Revenir à mon entreprise');
    expect(poste).toMatch(/#poste-ouverture \.po-carte \{[^}]*background: var\(--card, #fff\); border: 1px solid/);
  });
});
