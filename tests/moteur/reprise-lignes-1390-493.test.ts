// (1.390.493, constat 145) Une balance où un compte se répartit entre plusieurs clients porte MOINS de comptes que de lignes : la fenêtre
// de reprise disait « 17 comptes » pour quatorze. Les deux se comptent à part, et ce qui s'ouvre (sans les charges ni les produits) aussi.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const KC = ecranDeLaPlateforme('compta.js') as {
  repriseDepuisBalance: (rows: string[][], fichier: string) => { motif: string; lignes: { compte: string }[]; balance: { comptes: number; lues: number; lignes: number; gestion: number } };
};

describe('1.390.493 — la balance reprise d\'un tableur', () => {
  it('compte ses comptes une fois, ses lignes lues à côté, et n\'ouvre que les classes 1 à 5 et le résultat', () => {
    const r = KC.repriseDepuisBalance([['Compte', 'Intitulé', 'Débit', 'Crédit'], ['411', 'Menuiserie Ennour', '100,500', ''], ['411', 'Garage Lotfi', '200,250', ''], ['411', 'Atelier Zitouna', '50,125', ''],
      ['532', 'Banque', '1 000,250', ''], ['101', 'Capital', '', '950,125'], ['606', 'Achats', '75,500', ''], ['707', 'Ventes', '', '476,500']], 'balance.csv');
    expect(r.motif).toBe('');
    // 411, 532, 101, 606 et 707 : cinq comptes, sept lignes lues.
    expect([r.balance.comptes, r.balance.lues]).toEqual([5, 7]);
    // Trois clients, la banque, le capital, et le résultat des deux comptes de gestion : six lignes s'ouvrent.
    expect([r.lignes.length, r.balance.lignes, r.balance.gestion]).toEqual([6, 6, 2]);
  });
});
