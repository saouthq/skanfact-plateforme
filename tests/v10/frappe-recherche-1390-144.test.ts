// 1.390.144 — La revue indépendante du 30/11/2026 (ENTSOCLE-3) : un mot tapé d'un doigt hors d'un champ ouvrait l'Accueil
// (« ga » de « garage ») ; sur une liste, il va dans la recherche, et rien ne s'ouvre. Le parcours réel :
// tests/web/barre.test.ts (« garage ben » tapé à une lettre par demi-seconde sur les Clients).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const barre = fs.readFileSync('web/public/plateforme/barre.js', 'utf8');

describe('1.390.144 — ce qu\'on tape hors d\'un champ', () => {
  it('« G A » attend 700 ms : une lettre par demi-seconde ne l\'ouvre plus', () => {
    expect(barre).toMatch(/gEnAttente = setTimeout\(\(\) => \{ gEnAttente = 0; avale = ''; aller\(cibleG\); \}, 700\);/);
    expect(barre).not.toMatch(/aller\(cibleG\); \}, 350\)/);
  });

  it('le mot va dans la recherche de la liste, lettres retenues comprises, et la touche ne s\'écrit pas deux fois', () => {
    expect(barre).toMatch(/if \(gEnAttente && k\.length === 1\) \{[^\n]*if \(versRecherche\(avale \+ k\)\) e\.preventDefault\(\);/);
    expect(barre).toMatch(/if \(k\.length === 1 && Date\.now\(\) - frappe < 1000\) \{[^\n]*if \(versRecherche\(k\)\) e\.preventDefault\(\);/);
    expect(barre).toMatch(/if \(k\.length === 1 && \/\^\[\\p\{L\}\\p\{N\}\]\$\/u\.test\(k\)\) \{ frappe = Date\.now\(\); if \(versRecherche\('g' \+ k\)\) e\.preventDefault\(\); return; \}/);
  });

  it('la recherche visée est celle d\'une barre de filtres, jamais un champ caché ou sous une fenêtre', () => {
    const f = barre.slice(barre.indexOf('function versRecherche(t)'), barre.indexOf('function versRecherche(t)') + 600);
    expect(f).toMatch(/document\.querySelector\('#view :is\(\.filtres, \.filters\) input\[type="search"\]'\)/);
    expect(f).toMatch(/if \(!c \|\| c\.disabled \|\| c\.readOnly \|\| !c\.offsetParent \|\| fenetreOuverte\(\)\) return false;/);
    expect(f).toMatch(/c\.dispatchEvent\(new Event\('input', \{ bubbles: true \}\)\);/);
  });
});
