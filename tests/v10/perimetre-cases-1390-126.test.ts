// 1.390.126 — La revue indépendante du 30/11/2026 (ROLE-2) : « Les déclarations » sans « La comptabilité » se refusait
// après le clic, par le nom du champ technique ; les cases tiennent la règle elles-mêmes, et le disent.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

function jouer() {
  const i = app.indexOf("document.addEventListener('change', e => {\n    const c = e.target;\n    if (!(c instanceof HTMLInputElement) || !c.matches('[data-perimetre]')) return;");
  expect(i).toBeGreaterThan(-1);
  const debut = app.indexOf('e => {', i);
  const fin = app.indexOf('\n  });', debut);
  const corps = app.slice(debut, fin + 4);
  class HTMLInputElement { checked = false; matches() { return true; } closest() { return boite; } dispatchEvent() { handler({ target: this }); return true; } }
  const cases = { comptabilite: new HTMLInputElement(), declarations: new HTMLInputElement() };
  const boite = { querySelector: (sel: string) => (sel.includes('comptabilite') ? cases.comptabilite : sel.includes('declarations') ? cases.declarations : null) };
  const dits: string[] = [];
  class Event { type: string; constructor(type: string) { this.type = type; } }
  const handler = vm.runInNewContext(`(${corps})`, { HTMLInputElement, Event, document: boite, toast: (t: string) => dits.push(t) }) as (e: { target: unknown }) => void;
  return { cases, dits, cocher: (k: 'comptabilite' | 'declarations', v: boolean) => { cases[k].checked = v; handler({ target: cases[k] }); } };
}

describe('1.390.126 — les déclarations suivent la comptabilité', () => {
  it('cocher les déclarations coche la comptabilité, et le dit', () => {
    const j = jouer();
    j.cocher('declarations', true);
    expect(j.cases.comptabilite.checked).toBe(true);
    expect(j.dits.join(' ')).toMatch(/« La comptabilité » est cochée aussi/);
  });
  it('décocher la comptabilité décoche les déclarations, et le dit', () => {
    const j = jouer();
    j.cocher('declarations', true);
    j.dits.length = 0;
    j.cocher('comptabilite', false);
    expect(j.cases.declarations.checked).toBe(false);
    expect(j.dits.join(' ')).toMatch(/« Les déclarations » est décochée aussi/);
  });
  it('la comptabilité seule ne touche à rien', () => {
    const j = jouer();
    j.cocher('comptabilite', true);
    expect(j.cases.declarations.checked).toBe(false);
    expect(j.dits).toEqual([]);
  });
});
