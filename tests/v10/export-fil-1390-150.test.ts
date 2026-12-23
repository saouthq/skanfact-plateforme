// 1.390.150 — La revue indépendante (CP-27) : « Export des écritures » était la seule page du cabinet sans le fil
// « Mon cabinet · … » qui dit sur quels dossiers on travaille.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.150 — l\'export des écritures porte le fil du cabinet', () => {
  it('ses trois vues (vide, pleine, et fermée à qui ne valide pas) commencent par le fil, sans le choix « Les miens / Tous »', () => {
    const i = cab.indexOf('function drawEcritures(');
    expect(i).toBeGreaterThan(-1);
    const f = cab.slice(i, cab.indexOf('\n  function ', i + 10));
    const vues = f.split('<div class="page-head"><h1>Export des écritures</h1>');
    expect(vues.length).toBe(4);
    for (const avant of vues.slice(0, 3)) expect(avant.slice(-120)).toMatch(/\$\{ctxCabinet\(\{ sansPortee: true \}\)(?: \/\*[^*]*\*\/)?\}\s*$/);
  });
});
