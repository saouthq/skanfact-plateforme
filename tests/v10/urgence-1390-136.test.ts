// 1.390.136 — La revue indépendante du 30/11/2026 (CP-30) : « Par urgence » met d'abord le retard le plus ANCIEN.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.136 — le portefeuille par urgence', () => {
  it('le dossier en retard depuis juillet passe devant celui qui n\'a que septembre, quel que soit le nom', () => {
    const i = cab.indexOf('? l.sort((a, b) => (b.mo.tard ? 1 : 0)');
    expect(i).toBeGreaterThan(-1);
    const fin = cab.indexOf("a.d.name.localeCompare(b.d.name, 'fr'))", i);
    const cmp = cab.slice(cab.indexOf('(a, b) =>', i), fin + "a.d.name.localeCompare(b.d.name, 'fr')".length);
    const tri = vm.runInNewContext(`(${cmp})`) as (a: object, b: object) => number;
    const l = [
      { d: { name: 'Atelier Trimestre' }, mo: { tard: true, plusVieux: '2026-09', nTard: 1 } },
      { d: { name: 'Zitouna' }, mo: { tard: true, plusVieux: '2026-07', nTard: 3 } },
      { d: { name: 'Boulangerie' }, mo: { tard: true, plusVieux: '2026-07', nTard: 2 } },
      { d: { name: 'Ahmed à jour' }, mo: { manque: true } },
    ].sort(tri);
    expect(l.map((x) => x.d.name)).toEqual(['Zitouna', 'Boulangerie', 'Atelier Trimestre', 'Ahmed à jour']);
  });

  it('le plus ancien mois en retard et leur nombre viennent du même calcul que la pastille', () => {
    expect(cab).toMatch(/tard: true, plusVieux: \[\.\.\.tard\]\.sort\(\)\[0\], nTard: tard\.length,/);
  });
});
