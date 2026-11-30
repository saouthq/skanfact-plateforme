// 1.390.85 — La TVA d'une ligne compte sa FODEC (revue indépendante du 30/11/2026, CALCV-7). L'API donnait, pour
// FAC-2026-023 (1 000 HT fabriqués, FODEC 1 %, TVA 19 %), une ligne à 190,000 de TVA quand la pièce en porte 191,900 :
// un logiciel qui additionne les lignes ne retrouvait pas la TVA de la facture.
import { describe, expect, it } from 'vitest';
import { depuisTexte, TND } from '../../moteur/argent.ts';
import { calculerPiece, type LignePiece } from '../../moteur/piece.ts';

const taux = (t: string) => depuisTexte(t, 4);
const ligne = (qte: string, prix: string, fodec: boolean): LignePiece =>
  ({ quantite: depuisTexte(qte, 3), prixUnitaire: depuisTexte(prix, 6), tauxTva: taux('19'), ...(fodec ? { fodec: true } : {}) });

describe('1.390.85 — la TVA d\'une ligne compte sa FODEC', () => {
  it('1 000 HT fabriqués : la ligne porte 191,900 de TVA et 1 201,900 de TTC, comme la pièce', () => {
    const r = calculerPiece({ type: 'facture', devise: TND, timbre: 1_000n, tauxFodec: taux('1'), lignes: [ligne('4', '250', true)] });
    expect(r.lignes[0]?.tva).toBe(191_900n);
    expect(r.lignes[0]?.ttc).toBe(1_201_900n);
    expect(r.totalTVA).toBe(191_900n);
  });

  it('une ligne sans FODEC ne change pas, et les lignes additionnées refont la TVA de la pièce', () => {
    const r = calculerPiece({ type: 'facture', devise: TND, timbre: 1_000n, tauxFodec: taux('1'), lignes: [ligne('1', '500', false), ligne('2', '123.456', true)] });
    expect(r.lignes[0]?.tva).toBe(95_000n);
    expect(r.lignes.reduce((t, l) => t + l.tva, 0n)).toBe(r.totalTVA);
  });
});
