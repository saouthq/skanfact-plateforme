// (1.390.49, issue 8 DIR-24) Trois écrans ne parlaient pas la même langue : la liste des devises d'un achat écrivait
// « Euro, Dollar, Livre sterling » puis « CHF — franc suisse, MAD — dirham marocain » (une liste, deux formes) ; les
// unités d'une pièce en anglais (« session », « package ») se proposaient sur une pièce en français ; et l'exemple du
// champ « Famille » disait « Pain, Boissons, Épicerie… » à une société d'informatique.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  CURRENCIES: string[];
  nomDeDevise: (c: string) => string;
  exempleFamilles: (a: string) => string;
  usedUnits: (data: unknown) => string[];
};
const app = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');

describe('devises, unités et familles parlent la même langue (1.390.49)', () => {
  it('chaque devise a son nom, avec sa majuscule, sans code', () => {
    const noms = C.CURRENCIES.map(C.nomDeDevise);
    // (1.390.504) Le yuan et les autres à la suite des sept d'origine.
    expect(noms.slice(0, 9)).toEqual(['Dinar', 'Euro', 'Dollar américain', 'Livre sterling', 'Franc suisse', 'Dirham marocain', 'Dinar algérien', 'Yuan chinois', 'Livre turque']);
    expect(noms.filter(n => !/^[A-ZÉ][a-zé]+( |$)/.test(n) || /[A-Z]{3}/.test(n))).toEqual([]);
    expect(new Set(noms).size).toBe(C.CURRENCIES.length);
    expect(C.nomDeDevise('TND')).toBe('Dinar');
  });
  it('les deux listes de devises passent par nomDeDevise, plus par une table recopiée', () => {
    expect(app).not.toContain("GBP: 'Livre sterling' })[C.normCurrency(c)]");
    expect((app.match(/C\.nomDeDevise\(c\)/g) || []).length).toBeGreaterThanOrEqual(2);
  });
  it('une pièce en anglais ne propose pas ses unités aux pièces en français', () => {
    const data = { catalog: [], documents: [
      { lang: 'en', lines: [{ unit: 'session' }, { unit: 'package' }] },
      { lang: 'fr', lines: [{ unit: 'palette' }] },
      { lines: [{ unit: 'rouleau' }] }
    ] };
    const u = C.usedUnits(data);
    expect(u).toEqual(['palette', 'rouleau']);
  });
  it("l'exemple de familles suit le métier, et un métier sans exemple n'a pas celui d'une boulangerie", () => {
    expect(C.exempleFamilles('informatique')).not.toMatch(/Pain|Boissons/);
    expect(C.exempleFamilles('boulangerie')).toMatch(/Pain/);
    expect(C.exempleFamilles('juridique')).not.toMatch(/Pain|Boissons|Épicerie/);
    expect(app).toContain('placeholder="${h(C.exempleFamilles(company().activity))}"');
    expect(app).not.toContain('placeholder="Pain, Boissons, Épicerie…"');
  });
});
