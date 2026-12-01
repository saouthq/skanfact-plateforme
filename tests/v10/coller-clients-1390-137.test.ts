// 1.390.137 — La revue indépendante du 30/11/2026 (CP-29) : coller une liste de clients ne jette plus rien en silence.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const ICI = path.dirname(new URL(import.meta.url).pathname);
type R = { dossiers: { name: string; matricule: string; phone: string }[]; ignorés: string[]; enDouble: string[]; nonLues: { nom: string; valeur: string }[] };
const bac: { CabCore?: { parseDossierLines: (t: string, e: object[]) => R } } = {};
vm.createContext(bac);
vm.runInContext(fs.readFileSync(path.join(ICI, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
const K = bac.CabCore as { parseDossierLines: (t: string, e: object[]) => R };

describe('1.390.137 — la liste collée dit tout ce qu\'elle ne prend pas', () => {
  it('une cellule ni matricule, ni e-mail, ni téléphone est nommée, pas jetée', () => {
    const r = K.parseDossierLines('Garage Triki ; pas-un-matricule ; +216 98 765 432', []);
    expect(r.dossiers).toHaveLength(1);
    expect(r.dossiers[0]?.matricule).toBe('');
    expect(r.dossiers[0]?.phone).toBe('+216 98 765 432');
    expect(r.nonLues).toEqual([{ nom: 'Garage Triki', valeur: 'pas-un-matricule' }]);
  });

  it('un nom tapé deux fois dans la liste se dit « en double », pas « déjà là »', () => {
    const r = K.parseDossierLines('Café des Jasmins\nCafé des Jasmins\nPharmacie El Menzah', [{ id: 'x', name: 'Pharmacie El Menzah', matricule: '' }]);
    expect(r.dossiers.map((d) => d.name)).toEqual(['Café des Jasmins']);
    expect(r.enDouble).toEqual(['Café des Jasmins']);
    expect(r.ignorés).toEqual(['Pharmacie El Menzah']);
  });

  it('l\'aperçu nomme les deux, garde le téléphone sur une ligne et ne souligne pas les noms', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toMatch(/pl\(r\.enDouble\.length, 'nom en double dans ta liste, pris une fois'/);
    expect(cab).toMatch(/pl\(r\.nonLues\.length, 'cellule non lue', 'cellules non lues'\)\} \(ni matricule, ni e-mail, ni téléphone\)/);
    expect(cab).toMatch(/\(d\.phone \? `<td class="nw">\$\{esc\(d\.phone\)\}<\/td>`/);
    expect(cab).toMatch(/<textarea id="cl-liste" rows="9" spellcheck="false"/);
  });
});
