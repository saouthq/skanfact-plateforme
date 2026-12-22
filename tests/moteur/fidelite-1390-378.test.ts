// La fidélité, dans le moteur (1.390.378 ; docs/caisse.md, « La fidélité ») : la récompense est une remise qui baisse le total de
// ce qu'elle vaut, la TVA suit, et le ticket la nomme à part de la remise du caissier.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Totaux = { netToPay: number; totalVAT: number };
const C = ecranDeLaPlateforme('core.js') as {
  remiseAvecFidelite(l: unknown, co: unknown, r: unknown, v: number): number; recompensesPossibles(l: unknown, co: unknown, r: unknown, p: unknown): number;
  totauxDuPanier(l: unknown, co: unknown, o: unknown): Totaux; ticketDeCaisse(d: unknown, co: unknown, l: unknown, o: unknown): { discountRate: number; caisse: Record<string, unknown> };
  remisesDuTicket(d: unknown, co: unknown): [string, number][]; ticketHtml(d: unknown, co: unknown): string;
};
const co = { currency: 'DT' };
const ligne = (ht: number, tva = 19, qty = 1) => [{ itemId: 'x', label: 'Chemise', qty, unitPrice: ht, vatRate: tva }];
const P = { actif: true, seuil: 100, valeur: 5, solde: 250 };

describe('la fidélité, dans le moteur', () => {
  it('la récompense baisse le total de 5 DT, à un millime près, avec ou sans la remise du caissier ; la TVA suit', () => {
    for (const [l, r0] of [[ligne(31.303), ''], [ligne(31.303), 10], [ligne(847.5, 7, 3), 2.5], [[...ligne(12.34), ...ligne(3.21, 7, 4)], '']] as const) {
      const avant = C.totauxDuPanier(l, co, { remise: r0 }), apres = C.totauxDuPanier(l, co, { remise: C.remiseAvecFidelite(l, co, r0, 5) });
      expect(Math.abs(avant.netToPay - apres.netToPay - 5)).toBeLessThanOrEqual(0.0021);
      expect(apres.totalVAT).toBeLessThan(avant.totalVAT);
    }
    expect(C.remiseAvecFidelite(ligne(20), co, 10, 0)).toBe(10);
  });

  it('autant de récompenses que les points et le total le permettent ; jamais une vente gratuite', () => {
    expect(C.recompensesPossibles(ligne(100, 0), co, '', P)).toBe(2);
    expect(C.recompensesPossibles(ligne(10, 0), co, '', P)).toBe(1);
    expect(C.recompensesPossibles(ligne(5, 0), co, '', P)).toBe(0);
    expect(C.recompensesPossibles(ligne(100, 0), co, '', { ...P, solde: 99 })).toBe(0);
    expect(C.recompensesPossibles(ligne(100, 0), co, '', { ...P, actif: false })).toBe(0);
    expect(C.remiseAvecFidelite(ligne(5, 0), co, '', 5)).toBe(0);
  });

  it('le ticket garde la remise du caissier à part, et nomme les deux', () => {
    const data = { counters: {}, clients: [], documents: [], accounts: [{ id: 'k', kind: 'caisse', name: 'Caisse' }] }, l = ligne(50, 0);
    const t = C.ticketDeCaisse(data, co, l, { mode: 'especes', recu: null, remise: C.remiseAvecFidelite(l, co, 10, 5), fidelite: { points: 100, valeur: 5, remise: 10 } });
    expect(t.caisse.fidelite).toEqual({ points: 100, valeur: 5, remise: 10 });
    expect(C.remisesDuTicket(t, co)).toEqual([['Remise 10 %', 5], ['Fidélité (100 points)', 5]]);
    const imprime = C.ticketHtml({ ...t, caisse: { ...t.caisse, fidelite: { points: 100, valeur: 5, remise: 10, gagnes: 40, utilises: 100, solde: 90 } } }, co).replace(/<[^>]+>/g, ' ').replace(/[\s\u202f\u00a0]+/g, ' ');
    expect(imprime).toContain('Fidélité : +40 points, 90 points au total');
  });
});
