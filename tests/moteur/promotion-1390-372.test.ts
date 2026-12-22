// Une promotion : une liste de prix pour tout le monde, le temps de ses dates (1.390.372 ; docs/caisse.md, « Les promotions »).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { prixArticlePour(d: unknown, it: unknown, c: string, j: string, q: number): { prix: number; source: string; liste: string; avant?: number }; prixDuPanier(d: unknown, p: Record<string, unknown>[], c: string, j: string): Record<string, unknown>[] };
const huile = { id: 'h', label: 'Huile', unitPrice: 10, paliers: [{ min: 12, prix: 7 }] };
const liste = (nom: string, prix: number, plus: Record<string, unknown>) => ({ id: nom, nom, lignes: [{ itemId: 'h', prix }], ...plus });
const data = { catalog: [huile], clients: [{ id: 'rev', name: 'Revendeur', categorieTarif: 'Revendeur' }], priceLists: [
  liste('Revendeurs', 8.5, { categorie: 'revendeur' }),
  liste('Soldes', 9, { pourTous: true, depuis: '2026-12-20', jusquau: '2026-12-31' }),
  liste('Flash', 8, { pourTous: true, depuis: '2026-12-24', jusquau: '2026-12-24' })] };
const prix = (client: string, jour: string, q = 1) => { const p = C.prixArticlePour(data, huile, client, jour, q); return [p.prix, p.source, p.avant ?? null]; };

describe('la promotion', () => {
  it('vaut pour tout le monde pendant ses dates, la plus basse gagne, et personne ne paie plus cher à cause d\'elle', () => {
    expect(prix('', '2026-12-19')).toEqual([10, 'article', null]);
    expect(prix('', '2026-12-20')).toEqual([9, 'promo', 10]);
    expect(prix('', '2026-12-31')).toEqual([9, 'promo', 10]);
    expect(prix('', '2027-01-01')).toEqual([10, 'article', null]);
    expect(prix('', '2026-12-24')).toEqual([8, 'promo', 10]);
    // Le revendeur a déjà 8,500 : la promotion à 9 ne le touche pas, celle à 8 si.
    expect(prix('rev', '2026-12-22')).toEqual([8.5, 'liste', null]);
    expect(prix('rev', '2026-12-24')).toEqual([8, 'promo', 8.5]);
    // Douze bouteilles : le prix par quantité est plus bas.
    expect(prix('', '2026-12-24', 12)).toEqual([7, 'palier', null]);
  });
  it('la ligne du ticket garde le prix d\'avant, et l\'oublie quand la promotion ne vaut plus', () => {
    const l = { itemId: 'h', label: 'Huile', qty: 1 } as Record<string, unknown>;
    C.prixDuPanier(data, [l], '', '2026-12-22');
    expect(l).toMatchObject({ unitPrice: 9, prixSource: 'promo', prixListe: 'Soldes', prixAvant: 10 });
    C.prixDuPanier(data, [l], '', '2027-01-02');
    expect(l).toMatchObject({ unitPrice: 10, prixSource: '' });
    expect(l).not.toHaveProperty('prixAvant');
  });
});
