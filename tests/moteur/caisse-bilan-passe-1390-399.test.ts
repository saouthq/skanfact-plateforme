// Ce que la bande imprime (1.390.399, essai de Salma ; docs/caisse.md) :
//   - le bilan d'un jour passé (S18) : chaque Z de ce jour-là, nommé, ce qu'il attendait et ce qui a été compté ; jamais « doit contenir »
//     avec le compté d'une seule caisse. Sans Z, rien n'a changé ;
//   - le Z (S39) : l'argent passé d'une caisse à l'autre nomme l'autre, et dit ce qui entre et ce qui sort.
// Et une quantité que la main n'a pas tapée (S38) : un code-barres.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  bilanCaisse(d: unknown, co: unknown, jour: string): Obj; bilanCaisseHtml(b: unknown, co: unknown): string; zHtml(z: unknown, co: unknown): string;
  gestesDuTiroir(z: unknown): { argent: { texte: string; qui: string; entre: boolean }[] }; quantiteImpossible(q: unknown): boolean;
};
const enTexte = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const co = { name: 'Maison Yasmine', currency: 'DT' };

describe('la bande d\'un jour passé et du Z', () => {
  it('le bilan imprimé dit chaque Z de ce jour-là ; sans Z, il n\'a pas changé', () => {
    const b = { ...C.bilanCaisse({ documents: [], accounts: [] }, co, '2026-11-13'), tiroir: 695 };
    const dit = enTexte(C.bilanCaisseHtml({ ...b, tiroir: null, z: [{ caisse: 'Rez-de-chaussée', attendu: '696.900', compte: '695.000' }, { caisse: 'Étage <1>', attendu: '433.430', compte: '433.430' }] }, co));
    expect(dit).toContain('Z de « Rez-de-chaussée » : devait contenir 696,900 DT Compté 695,000 DT');
    expect(dit).toContain('Z de « Étage &lt;1&gt; » : devait contenir 433,430 DT Compté 433,430 DT');
    expect(dit).not.toContain('Le tiroir doit contenir');
    expect(enTexte(C.bilanCaisseHtml({ ...b, tiroir: null, z: [{ attendu: '5.000', compte: '5.000' }] }, co))).toContain(' Z : devait contenir 5,000 DT');
    expect(enTexte(C.bilanCaisseHtml(b, co))).toContain('Le tiroir doit contenir 695,000 DT');
  });

  it('le Z nomme l\'autre caisse, et le sens de l\'argent', () => {
    const z = { nombre: 0, total: '0.000', tva: '0.000', parMode: {}, fond: '50.000', attendu: '32.000', compte: '32.000', ecart: '0.000', ouverteLe: '2026-12-22T07:00:00Z', fermeeLe: '2026-12-22T18:00:00Z', appareil: 'Comptoir',
      tiroir: [{ nature: 'vers_caisse', caisse: 'Étage', montant: '30.000', motif: 'Monnaie', qui: 'Sami', approuvePar: 'Salma', le: '2026-12-22T09:05:00Z' }, { nature: 'de_caisse', caisse: 'Étage', montant: '12.000', motif: '', qui: 'Mouna', le: '2026-12-22T10:00:00Z' }] };
    expect(C.gestesDuTiroir(z).argent.map((g) => [g.texte, g.qui, g.entre])).toEqual([['Passé à « Étage » : Monnaie', '10:05, Sami, accord de Salma', false], ['Reçu de « Étage »', '11:00, Mouna', true]]);
    expect(enTexte(C.zHtml(z, co))).toMatch(/Passé à « Étage » : Monnaie .*30,000 DT.*Reçu de « Étage » .*12,000 DT/);
  });

  it('huit chiffres et plus ne sont pas une quantité', () => {
    expect([10, 9_999_999, 0.375, '', null, 61_941_000, 6_194_100_002_034].map((q) => C.quantiteImpossible(q))).toEqual([false, false, false, false, false, true, true]);
  });
});
