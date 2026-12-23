// Un article d'avant, vendu à un millime de son étiquette (1.390.399, essai de Salma, S1 ; docs/caisse.md, « Le prix tapé est le prix payé »).
// La Veste Carthage, importée à 189,000 avant que le TTC ne se garde, passait à 189,001 à la caisse, et rien ne le disait. Le moteur
// reconnaît le prix rond dont le hors taxe est l'arrondi ; il ne le pose jamais, il le propose.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as { etiquetteProbable(item: unknown, co: unknown): number; round3(n: number): number };
const co = { currency: 'DT', taxRegime: 'reel' };
const veste: Obj = { id: 'v', label: 'Veste Carthage', unitPrice: 158.824, vatRate: 19 };

describe('le prix d\'étiquette d\'un article d\'avant', () => {
  it('se retrouve pour tout prix rond que le hors taxe au millime a fait bouger, et pour lui seul', () => {
    expect(C.etiquetteProbable(veste, co)).toBe(189);
    for (const taux of [19, 13, 7]) {
      let n = 0;
      for (let centimes = 100; centimes <= 50_000; centimes += 7) {
        const e = centimes / 100, ht = C.round3(e / (1 + taux / 100)), caisse = C.round3(ht * (1 + taux / 100));
        const propose = C.etiquetteProbable({ unitPrice: ht, vatRate: taux }, co);
        if (propose !== (caisse === e ? 0 : e)) throw new Error(`${e} à ${taux} % : ${propose} proposé, ${caisse} à la caisse`);
        if (propose) n++;
      }
      expect(n, `à ${taux} %`).toBeGreaterThan(300);
    }
  });

  it('un hors taxe choisi n\'y tombe que rarement : une fois sur cinquante, d\'où la question', () => {
    let n = 0;
    for (let k = 1; k <= 20_000; k++) if (C.etiquetteProbable({ unitPrice: C.round3(5 + k * 0.037), vatRate: 19 }, co)) n++;
    expect(n / 20_000).toBeGreaterThan(0.01);
    expect(n / 20_000).toBeLessThan(0.03);
  });

  it('se tait quand il n\'y a rien à demander', () => {
    expect(C.etiquetteProbable({ ...veste, prixEtiquette: 189 }, co)).toBe(0);
    expect(C.etiquetteProbable({ ...veste, sansEtiquette: true }, co)).toBe(0);
    // Sans TVA, la caisse vend au hors taxe ; un produit qui porte la FODEC n'a pas d'étiquette ; ni un article sans prix.
    expect(C.etiquetteProbable(veste, { ...co, taxRegime: 'forfaitaire' })).toBe(0);
    expect(C.etiquetteProbable({ ...veste, fodec: true }, { ...co, fodec: true })).toBe(0);
    for (const x of [{ ...veste, unitPrice: 0 }, { ...veste, unitPrice: 100 }, { ...veste, vatRate: 0 }, null]) expect(C.etiquetteProbable(x, co)).toBe(0);
    expect(C.etiquetteProbable(veste, { ...co, currency: 'EUR' })).toBe(0);
  });
});
