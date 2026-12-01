// 1.390.132 — La revue indépendante du 30/11/2026 (CP-27, CP-28) : le dossier d'exemple n'est pas un client « tenu au
// cabinet », et l'aide des raccourcis ne parle plus d'une caisse qui n'est pas encore là.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.132 — les finitions du Cabinet', () => {
  it('la pastille « Tenus au cabinet » ne compte pas l\'exemple, comme la phrase du portefeuille (CP-27)', () => {
    expect(cab).toMatch(/v === 'tenus' \? x\.d\.manual && !x\.d\.demo : false;/);
  });

  it('Messages ne compte pas l\'exemple parmi les clients tenus (CP-27)', () => {
    const i = cab.indexOf('function neufMsg()');
    expect(i).toBeGreaterThan(-1);
    expect(cab.slice(i, i + 400)).toMatch(/const tenus = \(S\.dossiers \|\| \[\]\)\.filter\(d => d\.manual && !d\.archived && !d\.demo\);/);
  });

  it('Échap ferme ce qui est ouvert, sans promettre de caisse (CP-28)', () => {
    const barre = readFileSync('web/public/plateforme/barre.js', 'utf8');
    expect(barre).toMatch(/<dt><kbd>Échap<\/kbd><\/dt><dd>Fermer ce qui est ouvert<\/dd>/);
    expect(barre).not.toMatch(/en caisse, revenir à la barre/);
  });
});
