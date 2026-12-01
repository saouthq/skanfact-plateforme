// 1.390.154 — La revue indépendante (CP-5) : la campagne du mois comptait en retard un dossier trimestriel dont la date
// n'était pas passée (13 au 28/11, les Échéances 12). Le retard se compte sur la date de CHAQUE dossier.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.154 — un retard, le même compte partout', () => {
  const i = cab.indexOf('function campagneTb(L, moisC) {');
  const f = cab.slice(i, cab.indexOf('\n  }\n', i));
  it('« en retard » ne compte que les dossiers dont la date est passée, et les autres se disent avec leur date', () => {
    expect(i).toBeGreaterThan(-1);
    expect(f).toMatch(/const tard = restent\.filter\(x => dueTb\(x\.d, moisC\) < auj\), plusTard = restent\.filter\(x => dueTb\(x\.d, moisC\) >= auj\);/);
    expect(f).toMatch(/\$\{pl\(tard\.length, 'dossier'\)\} en retard\$\{plusTard\.length \? ` · \$\{pl\(plusTard\.length, 'autre'\)\} au \$\{jourMois\(prochaine\)\}` : ''\}/);
    expect(f).not.toMatch(/\$\{pl\(restent\.length, 'dossier'\)\} en retard/);
  });

  it('« aujourd\'hui, la date limite de N dossiers » ne compte que ceux dus aujourd\'hui', () => {
    expect(f).toMatch(/Aujourd'hui, la date limite de \$\{pl\(tous\.filter\(x => dueTb\(x\.d, moisC\) === auj\)\.length, 'dossier'\)\}/);
  });
});
