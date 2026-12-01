// 1.390.166 — La revue indépendante (DIR-16) : au téléphone, le bandeau de l'exemple faisait 194 px de haut sur 844 à
// l'accueil (la phrase entière et deux boutons), et trois rangs ailleurs. Il tient en deux rangées : son nom, puis ses deux
// gestes côte à côte ; la phrase entière se lit dans la bulle du titre.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const css = readFileSync('web/public/v10/style.css', 'utf8');

describe('1.390.166 — le bandeau de l\'exemple au téléphone', () => {
  it('à l\'accueil aussi, la suite de la phrase est à part et la bulle porte la phrase entière', () => {
    expect(app).toMatch(/<b>Tu explores une entreprise d'exemple<\/b><span class="db-suite"> — cinq ans/);
    expect(app).toMatch(/<span class="db-txt" title="Tu explores une entreprise d'exemple : cinq ans d'activité inventée\./);
  });

  it('au téléphone, la suite se cache sur toutes les pages et les gestes vont côte à côte', () => {
    const i = css.indexOf('@media (max-width: 760px) {\n  .banner.demo-banner .db-suite { display: none; }');
    expect(i).toBeGreaterThan(-1);
    const bloc = css.slice(i, css.indexOf('\n}', i));
    expect(bloc).toContain('.banner.demo-banner .db-actions { flex: 1 1 100%; flex-wrap: nowrap; }');
    expect(bloc).not.toContain('.court');
  });
});
