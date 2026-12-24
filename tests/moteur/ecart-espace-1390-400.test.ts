// L'écart d'arrondi vu par le serveur et par l'espace du client (1.390.400 ; docs/facture-details.md). L'écran sait depuis la
// 1.390.399 qu'on ne rend que l'argent reçu ; le serveur relisait les règlements tels quels et disait 86,001. Deux moteurs, un chiffre.

import { describe, expect, it } from 'vitest';
import { soldeFacture } from '../../moteur/reglements.ts';
import { vueDePiece, type PieceLue } from '../../serveur/ventes/espace.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const societe = { name: 'Garage Mongi', currency: 'DT', stampFee: 1, taxRegime: 'reel' };
const m = (x: number) => BigInt(Math.round(x * 1000));

// Une facture sans TVA ni timbre : son total est son prix, au millime.
const piece = (id: string, prix: number, plus: Obj = {}): Obj => ({ id, type: 'facture', number: `N-${id}`, status: 'envoyée', clientId: 'c1', currency: 'DT', applyStamp: false, calcul: 2, discountRate: 0, withholdingRate: 0,
  date: '2026-12-01', lines: [{ label: 'Vidange', qty: 1, unitPrice: prix, vatRate: 0 }], payments: [], ...plus });
function deux(net: number, avoirs: number[], argent: number[], ecarts: number[]) {
  const payments = [...argent.map((amount, i) => ({ id: `p${i}`, date: '2026-12-05', amount, method: 'especes', accountId: 'caisse' })),
    ...ecarts.map((amount, i) => ({ id: `e${i}`, date: '2026-12-05', amount, method: 'ecart', accountId: '@ecart', ecartDe: `p${i}` }))];
  const f = piece('f', net, { payments }), documents = [f, ...avoirs.map((x, i) => piece(`a${i}`, x, { type: 'avoir', creditOf: 'f' }))];
  const ecran = C.invoiceBalance?.(f, { clients: [], documents, purchases: [], accounts: [], movements: [] }, societe) as Obj;
  return { ecran: m(ecran.remaining), serveur: soldeFacture(m(net), avoirs.map(m), [...argent, ...ecarts].map(m), false, ecarts.map(m)).reste };
}

describe('1.390.400 : l\'écart d\'arrondi au serveur et dans l\'espace du client', () => {
  it('payée 86 pour 86,001 puis annulée : 86,000 à rendre, au serveur comme à l\'écran', () => {
    expect(deux(86.001, [86.001], [86], [0.001])).toEqual({ ecran: -86000n, serveur: -86000n });
    expect(deux(86.001, [], [86], [0.001])).toEqual({ ecran: 0n, serveur: 0n });
    expect(deux(86.001, [10], [86], [0.001])).toEqual({ ecran: -10000n, serveur: -10000n });
    expect(deux(85.999, [85.999], [86], [-0.001])).toEqual({ ecran: -86000n, serveur: -86000n });
  });

  it('sur quatre mille tirages, les deux moteurs disent le même reste', () => {
    let graine = 20261223;
    const alea = (n: number) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; };
    let rendus = 0;
    for (let i = 0; i < 4000; i++) {
      const net = (1000 + alea(200000)) / 1000, ecart = (alea(19) - 9) / 1000;
      const recu = [Math.round((net - ecart) * 1000) / 1000], ecarts = alea(5) ? [ecart].filter(Boolean) : [];
      if (!alea(6)) recu.push(-(alea(20) * 1000) / 1000);
      const avoirs = [[], [net], [Math.round(net * 500) / 1000], [10], [Math.max(0.001, Math.round((net - 1) * 1000) / 1000)]][alea(5)] ?? [];
      const d = deux(net, avoirs, recu, ecarts);
      if (d.ecran < 0n) rendus++;
      expect(d.serveur, JSON.stringify({ net, avoirs, recu, ecarts })).toBe(d.ecran);
    }
    expect(rendus).toBeGreaterThan(1000);
  });

  it('l\'espace dit au client son argent : payé 86,000, 86,000 à lui rendre', () => {
    const lue: PieceLue = { id: 'x', type: 'facture', numero: 'FAC-2026-001', date: '2026-12-01', echeance: '2026-12-31', devise: 'TND', decimales: 3, net: '86001', avoirs: ['86001'], reglements: ['86000', '1'], ecarts: ['1'], document: {} };
    expect(vueDePiece(lue, true, '2026-12-10')).toMatchObject({ net: '86.001', paye: '86.000', credite: '86.001', reste: '-86.000', statut: 'annulee', payable: false });
    // Une base d'avant la 0303 ne donne pas les écarts : rien ne casse, l'ancien chiffre.
    const avant: PieceLue = { ...lue };
    delete avant.ecarts;
    expect(vueDePiece(avant, true, '2026-12-10')).toMatchObject({ paye: '86.001', reste: '-86.001' });
  });
});
