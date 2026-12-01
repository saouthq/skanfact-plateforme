// 1.390.138 — La revue indépendante du 30/11/2026 (CP-31) : le lien d'invitation et « Copier le lien » tiennent sur une
// rangée, au lieu d'un bouton en barre de toute la largeur sous un lien coupé.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.138 — le lien d\'invitation se copie à côté de lui', () => {
  it('le champ et son bouton vivent dans la même rangée, le champ prend la place qui reste', () => {
    const pont = lireEcran('plateforme/pont-cabinet.js');
    expect(pont).toMatch(/<span class="inline" style="flex-wrap:nowrap"><input type="text" id="rejoindre-lien" readonly value="\$\{esc\(secours\)\}" style="flex:1 1 auto;min-width:0">/);
    expect(pont).toMatch(/<button type="button" class="btn btn-sm" id="rejoindre-copier" style="flex:none">Copier le lien<\/button><\/span><\/label>/);
  });
});
