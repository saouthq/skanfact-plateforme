// (1.390.38, issue 7 COLLAB-31) « ← » d'un collaborateur menait à une page que son rôle ne lui ouvre plus (la pile garde
// l'adresse visitée avant que le rôle change, ou ouverte par un lien) : l'écran « interdit ». Le retour la saute.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');
const debut = source.indexOf('  const routeOf = hash => ');
const fin = source.indexOf('    target = target || fallback', debut);
const tranche = `${source.slice(debut, fin)}    return target || fallback; }`;

describe('le retour saute les pages que le rôle n\'ouvre pas (1.390.38)', () => {
  it('la tranche est celle du retour, et elle seule', () => {
    expect(debut).toBeGreaterThan(0);
    expect(tranche.length).toBeLessThan(2200);
    expect(tranche).toContain('function goBack(');
  });
  it('« ← » saute les achats cachés et revient aux factures ; sans page cachée, il revient à la précédente', () => {
    const essai = (cachees: string[]) => {
      const c: Record<string, unknown> = { navStack: ['#/factures', '#/achats', '#/achat/12'], pageCachee: (id: string) => cachees.includes(id) };
      vm.runInNewContext(`${tranche}\nthis.cible = backTarget('#/dashboard'); this.va = goBack('#/dashboard');`, c);
      return [c.cible, c.va];
    };
    expect(essai(['achats', 'achat'])).toEqual(['#/factures', '#/factures']);
    expect(essai([])).toEqual(['#/achat/12', '#/achat/12']);
  });
});
