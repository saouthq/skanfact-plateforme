// (1.390.30, issue 6 CAB-21) La même application écrivait l'heure de deux façons : « 15 h 39 » dans les Pièces reçues,
// « 15:39 » dans les Messages. La messagerie l'écrit comme le reste.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';

const source = lireEcran('plateforme/messagerie.js');
const debut = source.indexOf('  const heure = (iso) => ');
const ligne = source.slice(debut, source.indexOf(';\n', debut) + 1);

describe('l\'heure d\'un message s\'écrit comme partout (1.390.30)', () => {
  it('15 h 39, à l\'heure de Tunis, et 9 h 05 sans zéro devant', () => {
    expect(ligne.length).toBeGreaterThan(40);
    expect(ligne.length).toBeLessThan(260);
    const ctx: { TZ: string; f?: (iso: string) => string } = { TZ: 'Africa/Tunis' };
    vm.runInNewContext(`${ligne} this.f = heure;`, ctx);
    const f = ctx.f as (iso: string) => string;
    expect(f('2026-11-28T14:39:00Z')).toBe('15 h 39');
    expect(f('2026-11-28T08:05:00Z')).toBe('9 h 05');
  });
});
