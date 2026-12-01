// 1.390.170 — La revue indépendante (ENTSOCLE-12) : dans les volets du menu, les phrases se coupaient sur une ligne
// (« Ce que tu vends, avec son prix : po… »), et une page déjà « Au quotidien » n'avait plus que ces mots : le volet
// « Personnel » disait « Paie — Dans « Au quotidien » », rien de ce que la page fait.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const css = fs.readFileSync('web/public/plateforme/barre.css', 'utf8');

describe('1.390.170 — les phrases des volets du menu se lisent', () => {
  it('la phrase d\'une page tient sur deux lignes, sans couper la première au milieu', () => {
    const r = css.match(/\.sb-panneau \.pl-t span\.d \{([^}]*)\}/);
    expect(r).not.toBeNull();
    const regle = r ? r[1] : '';
    // (1.390.200, GEST-24) Trois lignes dans un volet de 400 px : deux ne suffisaient pas (mesuré : 20 phrases sur 26 coupées).
    expect(regle).toMatch(/-webkit-line-clamp:\s*[23]/);
    expect(regle).not.toMatch(/white-space:\s*nowrap/);
  });

  it('une page déjà « Au quotidien » garde sa phrase, et porte une pastille', () => {
    const i = app.indexOf('const ligneDuVolet = p => {');
    expect(i).toBeGreaterThan(-1);
    const t = app.slice(i, i + 2600);
    expect(t).not.toContain("'Dans « Au quotidien »'");
    expect(t).toContain('<span class="d" title="${h(phrase(p))}">${h(phrase(p))}</span>');
    expect(t).toContain('class="quotidien"');
    expect(css).toMatch(/\.sb-panneau \.pl-t \.quotidien \{/);
  });
});
