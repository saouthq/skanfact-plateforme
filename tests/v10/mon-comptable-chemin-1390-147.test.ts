// 1.390.147 — La revue indépendante (ENTSOCLE-18) : « Mon comptable » était le seul écran du menu sans le chemin
// « Accueil › … » ni « Guide-moi ». Les deux en-têtes de la page (avec un cabinet, et la page d'invitation) les portent.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const ICI = path.dirname(new URL(import.meta.url).pathname);
const CHEMIN = '<span class="chemin msg-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><span>Mon comptable</span></span>';

describe('1.390.147 — « Mon comptable » comme les autres pages du menu', () => {
  it('les deux en-têtes portent le chemin « Accueil › Mon comptable »', () => {
    // (1.390.197, GEST-21) Le chemin vit dans une constante, que les en-têtes d'erreur portent aussi.
    expect(lireEcran('plateforme/messagerie.js')).toContain(`const CHEMIN_COMPTABLE = '${CHEMIN}';`);
    expect(lireEcran('plateforme/messagerie.js')).toContain('${entreprise ? CHEMIN_COMPTABLE');
    expect(lireEcran('plateforme/pont.js')).toContain(`<header class="cpt-tete">${CHEMIN}<h1>Mon comptable</h1>`);
  });

  it('« Guide-moi » se pose dans ces deux en-têtes, avant « Chercher »', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain(`view.querySelector('.page-head') || view.querySelector('.msg-page > .msg-tete:not(.msg-tete-integre), .cpt-page > .cpt-tete')`);
    expect(app).toMatch(/else if \(chercher\) head\.insertBefore\(b, chercher\);/);
  });

  it('le lien du chemin se lit comme celui des listes, et l\'emporte sur le vert des liens d\'une phrase', () => {
    const css = fs.readFileSync(path.join(ICI, '../../web/public/plateforme/messagerie.css'), 'utf8');
    expect(css).toMatch(/#view \.chemin\.msg-chemin a\[href\] \{ color: inherit; text-decoration: none;/);
    expect(css).toMatch(/\.cpt-tete > \.guide-moi \{ grid-column: 2; grid-row: 2; \}/);
  });
});
