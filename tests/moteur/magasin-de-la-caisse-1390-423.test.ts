// (1.390.423 ; docs/caisse.md, « La caisse vend depuis son magasin ») Ce que le comptoir lit du stock : celui de SON magasin, et ce qu'en
// ont les autres. Un article vendu à Sfax baisse Sfax, jamais Tunis.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ailleurs = { depotId: string; nom: string; qty: number };
type Comptoir = { qty: number; seuil: number; plusieurs: boolean; ailleurs: Ailleurs[] };
type Ticket = { id: string; depotId?: string; lines: { itemId: string; qty: number }[]; netAPayer?: number } & Record<string, unknown>;
type Dossier = { depots: Record<string, unknown>[]; catalog: Record<string, unknown>[]; documents: Ticket[] } & Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  stockAuComptoir: (d: Dossier, a: unknown, depotId?: string) => Comptoir;
  stockParDepot: (d: Dossier, id: string) => { depotId: string; qty: number }[];
  stockOf: (d: Dossier, id: string) => { qty: number };
  ticketDeCaisse: (d: Dossier, co: unknown, lignes: unknown[], o: Record<string, unknown>) => Ticket;
  transfertStock: (d: Dossier, t: unknown) => { erreur?: string; ajustements: Record<string, unknown>[] };
};
const jour = '2026-12-24';
// Dix sandales au départ, à Tunis (le dépôt principal) ; quatre partent à Sfax, une dans le camion.
function boutique(): Dossier {
  const d: Dossier = {
    depotPrincipalNom: 'Magasin Tunis', depots: [{ id: 'sfax', nom: 'Magasin Sfax' }, { id: 'sousse', nom: 'Magasin Sousse' }, { id: 'cam', nom: 'Camion 1', vehicule: true }],
    accounts: [{ id: 'k-caisse', name: 'Caisse', kind: 'caisse' }],
    catalog: [{ id: 'sandale', label: 'Sandale', unit: 'paire', tracked: true, initialQty: 10, initialCost: 20, unitPrice: 45, vatRate: 19, minStock: 6, seuilsDepots: { sfax: 5 } }],
    purchases: [], documents: [], receptions: [], stockAdjustments: [], clients: [], counters: {},
  };
  for (const [vers, qty] of [['sfax', 4], ['cam', 1]] as const) {
    const t = C.transfertStock(d, { id: `tr-${vers}`, itemId: 'sandale', de: 'principal', vers, qty, date: jour, note: '' });
    expect(t.erreur).toBeUndefined();
    (d.stockAdjustments as unknown[]).push(...t.ajustements);
  }
  return d;
}
const sandale = (d: Dossier) => d.catalog[0];
const parDepot = (d: Dossier) => Object.fromEntries(C.stockParDepot(d, 'sandale').map((x) => [x.depotId, x.qty]));
const vendre = (d: Dossier, qty: number, depotId?: string) => {
  const ticket = C.ticketDeCaisse(d, { currency: 'DT' }, [{ itemId: 'sandale', label: 'Sandale', unit: 'paire', qty, unitPrice: 45, vatRate: 19 }], { date: jour, mode: 'especes', ...(depotId === undefined ? {} : { depotId }) });
  d.documents.push(ticket);
  return ticket;
};

describe('le stock que voit une caisse', () => {
  it('MC1 · chaque magasin compte le sien : la vente de Sfax baisse Sfax, et Tunis n\'en sait rien', () => {
    const d = boutique();
    expect(parDepot(d)).toMatchObject({ principal: 5, sfax: 4, cam: 1 });
    expect(vendre(d, 3, 'sfax').depotId).toBe('sfax');
    expect(parDepot(d)).toMatchObject({ principal: 5, sfax: 1, cam: 1 });
    // La caisse du dépôt principal n'écrit rien de plus : un ticket d'avant et un ticket d'aujourd'hui se ressemblent.
    for (const depot of ['principal', undefined, '']) expect(vendre(d, 1, depot)).not.toHaveProperty('depotId');
    expect(parDepot(d)).toMatchObject({ principal: 2, sfax: 1, cam: 1 });
    expect(C.stockOf(d, 'sandale').qty).toBe(4);
  });

  it('MC2 · plus rien ici : les autres magasins qui en ont, le mieux fourni d\'abord ; jamais le camion', () => {
    const d = boutique();
    expect(C.stockAuComptoir(d, sandale(d), 'sousse')).toEqual({ qty: 0, seuil: 3, plusieurs: true, ailleurs: [
      expect.objectContaining({ depotId: 'principal', nom: 'Magasin Tunis', qty: 5 }), expect.objectContaining({ depotId: 'sfax', nom: 'Magasin Sfax', qty: 4 }),
    ] });
    vendre(d, 3, 'principal');
    expect(C.stockAuComptoir(d, sandale(d), 'sousse').ailleurs.map((x) => [x.nom, x.qty])).toEqual([['Magasin Sfax', 4], ['Magasin Tunis', 2]]);
    // La caisse du camion, elle, dit bien ce que porte le camion.
    expect(C.stockAuComptoir(d, sandale(d), 'cam')).toMatchObject({ qty: 1 });
  });

  it('MC3 · le seuil d\'alerte est celui du magasin ; un magasin retiré rend la caisse au dépôt principal', () => {
    const d = boutique();
    expect(C.stockAuComptoir(d, sandale(d), 'sfax')).toMatchObject({ qty: 4, seuil: 5 });
    expect(C.stockAuComptoir(d, sandale(d), 'principal')).toMatchObject({ qty: 5, seuil: 3 });
    expect(C.stockAuComptoir(d, sandale(d), 'magasin-parti')).toMatchObject({ qty: 5 });
    expect(C.stockAuComptoir(d, sandale(d), undefined)).toMatchObject({ qty: 5 });
  });

  it('MC4 · avec un seul dépôt, rien n\'a changé : le stock de l\'article, son seuil, et personne d\'autre', () => {
    const d = { ...boutique(), depots: [], stockAdjustments: [] } as Dossier;
    expect(C.stockAuComptoir(d, sandale(d), 'principal')).toEqual({ qty: 10, seuil: 6, plusieurs: false, ailleurs: [] });
  });
});
