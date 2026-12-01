// 1.390.159 — La revue indépendante (ROB-10) : « Lignes par page : Tout » sur 520 pièces ne prévenait pas, et se gardait
// d'une visite à l'autre. Au-delà de 500 lignes il le dit ; il ne se garde que le temps de la visite ; 25, 50, 100 se gardent.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const ligne = (debut: string) => { const i = app.indexOf(debut); expect(i).toBeGreaterThan(-1); return app.slice(i, app.indexOf('\n', i)); };

describe('1.390.159 — « Tout » prévient, et ne se garde pas', () => {
  it('« Tout » choisi ne s\'écrit pas dans les préférences ; un ancien « Tout » gardé repart à 25', () => {
    const code = ['let toutCetteVisite = false;', ligne('const PAGE_SIZES ='), ligne('const rowsPerPage = () =>')].join('\n');
    const memo: Record<string, unknown> = {};
    const prefs = { get: (k: string, d: unknown) => (k in memo ? memo[k] : d), set: (k: string, v: unknown) => { memo[k] = v; } };
    const ctx = vm.createContext({ prefs });
    vm.runInContext(`${code}; globalThis.r = rowsPerPage; globalThis.mettre = n => { toutCetteVisite = !n; if (n) prefs.set('rowsPerPage', n); };`, ctx);
    const r = ctx.r as () => number, mettre = ctx.mettre as (n: number) => void;
    expect(r()).toBe(25);
    memo.rowsPerPage = 0; // gardé par une version d'avant
    expect(r()).toBe(25);
    mettre(0);
    expect(r()).toBe(0);
    expect(memo.rowsPerPage).toBe(0);
    mettre(100);
    expect(r()).toBe(100);
    expect(memo.rowsPerPage).toBe(100);
  });

  it('le changement de taille passe par cette règle', () => {
    expect(app).toMatch(/el\.onchange = e => \{ const n = Number\(e\.target\.value\); toutCetteVisite = !n; if \(n\) prefs\.set\('rowsPerPage', n\);/);
    expect(app).toMatch(/const lourd = !pg\.size && pg\.total > TOUT_PREVIENT \?/);
  });
});
