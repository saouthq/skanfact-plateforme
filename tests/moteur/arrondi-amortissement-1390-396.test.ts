// 1.390.396 (N48, essai du Cabinet) — Un millime d'arrondi ne reste pas « à voir » pour toujours.
//
// Un bien de 9 870,250 DT sur trois ans, repris au bout de deux : l'autre logiciel dit 6 580,167 (9 870,250 × 2/3), le tableau,
// année par année, 6 580,166. Le contrôle de clôture l'écrivait « à voir », et aucun geste ne pouvait le lever.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Livre = { ecritures: unknown[]; plan: { compte: string }[]; immobilisations: unknown[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  controlesCloture: (livre: Livre, opts: { aujourdhui: string }) => { id: string; ok: boolean; detail: string; attendu?: number; ecart?: number }[];
};
const controle = (repris: number) => {
  const l = KC.livreVide('d', 2029);
  l.plan = ['101000', '224000', '282400', '532000'].map((compte) => ({ compte }));
  l.immobilisations = [{ id: 'b1', libelle: 'Fauteuil', valeur: 9870.25, dateMiseEnService: '2027-01-01', duree: 3, methode: 'lineaire', compte: '224000', compteAmort: '282400', compteDotation: '681000' }];
  l.ecritures = [{ id: 'an', date: '2029-01-01', journal: 'AN', statut: 'validee', lignes: [{ compte: '224000', debit: 9870.25, credit: 0 }, { compte: '282400', debit: 0, credit: repris }, { compte: '101000', debit: 0, credit: Math.round((9870.25 - repris) * 1000) / 1000 }] }];
  const c = KC.controlesCloture(l, { aujourdhui: '2029-05-02' }).find((x) => x.id === 'amortissements');
  return [c?.attendu, c?.ecart, c?.ok, (c?.detail ?? '').replace(/\s/g, ' ')];
};

describe('1.390.396 — le tableau d\'amortissement et le compte 28', () => {
  it('un arrondi se dit et ne se réclame pas ; un vrai écart, même d\'un dixième, reste à voir', () => {
    expect(controle(6580.166)).toEqual([6580.166, 0, true, '']);
    expect(controle(6580.167)).toEqual([6580.166, 0.001, true, 'Écart de 0,001 DT : l\'arrondi au millime des amortissements repris. Rien à corriger.']);
    // Deux exercices passés, un bien : deux millimes au plus.
    expect(controle(6580.169).slice(0, 3)).toEqual([6580.166, 0.003, false]);
    expect(controle(6580.266).slice(0, 3)).toEqual([6580.166, 0.1, false]);
    expect(controle(0).slice(0, 3)).toEqual([6580.166, -6580.166, false]);
  });
});
