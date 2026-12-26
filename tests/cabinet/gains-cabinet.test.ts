// (revue du 23/12) Les gains rapides de la revue du Cabinet (23/12/2026) : ce qui se vérifie sans navigateur. Le reste se joue à
// la souris et au clavier dans tests/web/barre-cabinet, cabinet-saisie-piece et tableau-de-bord.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const app1 = fs.readFileSync(path.join(RACINE, 'modules/socle/ecrans/cabinet/app-1.js'), 'utf8');
// Une fonction du fichier, jouée seule : de sa première ligne à son accolade fermante (deux espaces de retrait).
function fonction<T>(source: string, nom: string): T {
  const i = source.indexOf(`  function ${nom}(`);
  expect(i, nom).toBeGreaterThan(0);
  const corps = source.slice(i, source.indexOf('\n  }\n', i) + 4);
  expect(corps.length, nom).toBeLessThan(2500);
  const ctx: { f?: T } = {};
  vm.runInNewContext(`${corps}; this.f = ${nom};`, ctx);
  return ctx.f as T;
}

describe('Ctrl + chiffre, au Cabinet', () => {
  it('la rangée du haut se lit à sa place (clavier français), le pavé à son caractère ; AltGr et Maj ne changent pas de dossier', () => {
    const f = fonction<(e: Record<string, unknown>) => number>(app1, 'chiffreDeTouche');
    const ctrl = (key: string, code: string, plus = {}) => f({ ctrlKey: true, altKey: false, metaKey: false, shiftKey: false, key, code, ...plus });
    expect(ctrl('&', 'Digit1')).toBe(1);
    expect(ctrl('ç', 'Digit9')).toBe(9);
    expect(ctrl('3', 'Digit3')).toBe(3);
    expect(f({ altKey: true, key: 'é', code: 'Digit2' })).toBe(2);
    expect(ctrl('4', 'Numpad4')).toBe(4);
    expect(ctrl('ArrowLeft', 'Numpad4')).toBe(0);
    expect(ctrl('à', 'Digit0')).toBe(0);
    expect(ctrl('#', 'Digit3', { altKey: true })).toBe(0);
    expect(ctrl('1', 'Digit1', { shiftKey: true })).toBe(0);
    expect(f({ key: '&', code: 'Digit1' })).toBe(0);
  });
  it('un dossier garde son chiffre quand l\'urgence change : les favoris dans l\'ordre où on les a mis, puis les noms', () => {
    type D = { id: string; name: string };
    const f = fonction<(d: D[], fav: string[]) => D[]>(app1, 'ordreDesTouches');
    const [a, b, c, z] = [{ id: '1', name: 'Atelier' }, { id: '2', name: 'Boulangerie' }, { id: '3', name: 'Café' }, { id: '4', name: 'Zitouna' }];
    const matin = f([z, b, a, c], ['3', '2']).map((d) => d.name);
    expect(matin).toEqual(['Café', 'Boulangerie', 'Atelier', 'Zitouna']);
    expect(f([a, c, z, b], ['3', '2']).map((d) => d.name)).toEqual(matin);
    // Un favori archivé, ou d'un autre collaborateur, ne laisse pas de trou.
    expect(f([b, a], ['3', '2']).map((d) => d.name)).toEqual(['Boulangerie', 'Atelier']);
  });
});
