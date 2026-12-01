// 1.390.120 — La revue indépendante du 30/11/2026 (COLLAB-17) : « À faire » ne garde que ce que le rôle peut ouvrir.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.120 — l\'accueil d\'un collaborateur', () => {
  it('une ligne dont la page est cachée au rôle sort de « À faire » (COLLAB-17)', () => {
    const app = lireEcran('v10/app.js');
    const i = app.indexOf('function chosesAFaire()');
    const corps = app.slice(i, app.indexOf('\n  }\n', i));
    expect(corps).toMatch(/const page = String\(x\.route\)\.replace\(\/\^#\\\/\/, ''\)\.split\('\/'\)\[0\];\s*return !\(page in PARTIES_DES_PAGES\) \|\| !pageCachee\(page\);/);
    // Le filtre passe AVANT que les lignes du cabinet (« Ton cabinet attend… ») ne s'ajoutent.
    expect(corps.indexOf('page in PARTIES_DES_PAGES')).toBeLessThan(corps.indexOf("id: 'cabinet-attend'"));
  });
});
