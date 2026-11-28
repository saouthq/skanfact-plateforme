// (1.390.31, issue 6 CAB-23) Un collaborateur sans le rôle de paie ouvrait la comptabilité d'un client : le livre
// redemandait la paie à chaque ouverture (la déclaration, la saisie), et le serveur répondait 403 chaque fois, sans rien
// à l'écran. Le refus reçu une fois se garde : le livre ne la redemande plus.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';

const source = lireEcran('plateforme/pont-cabinet.js');
const debut = source.indexOf('    livre: async (/** @type {string} */ id, /** @type {string} */ annee) => {');
const fin = source.indexOf('\n    },\n', debut) + 7;
const tranche = source.slice(debut, fin);

describe('un refus de la paie ne se redemande pas à chaque ouverture du livre (1.390.31)', () => {
  it('la tranche est celle du livre, et elle seule', () => {
    expect(debut).toBeGreaterThan(0);
    expect(tranche.length).toBeGreaterThan(600);
    expect(tranche.length).toBeLessThan(3000);
    expect(tranche).not.toContain('exerciceOuvert:');
  });
  it('trois ouvertures du livre, un seul appel refusé ; un dossier dont la paie répond la relit', async () => {
    const appels: string[] = [];
    const ctx: Record<string, unknown> = {
      dossiers: new Map([['A', { id: 'A', perimetre: null, manual: false }], ['B', { id: 'B', perimetre: null, manual: false }]]),
      paieLue: new Map(), paieRefus: new Map(),
      paieDe: async (id: string) => {
        appels.push(id);
        if (id === 'A') throw Object.assign(new Error('Ton rôle ne t\'ouvre pas la paie.'), { statut: 403 });
        return [];
      },
      ecrituresDe: async () => [{ id: 'e' }], exercicesDe: async () => [], exerciceDe: () => null,
      livreDe: async () => ({ ok: true }),
    };
    vm.runInNewContext(`this.o = {\n${tranche}\n};`, ctx);
    const o = ctx.o as { livre: (id: string, a: string) => Promise<{ livre: unknown }> };
    for (let i = 0; i < 3; i++) expect((await o.livre('A', '2026')).livre).toEqual({ ok: true });
    for (let i = 0; i < 2; i++) await o.livre('B', '2026');
    expect(appels.filter(x => x === 'A')).toHaveLength(1);
    expect(appels.filter(x => x === 'B')).toHaveLength(2);
    expect((ctx.paieRefus as Map<string, string>).get('A')).toContain('rôle');
  });
});
