// Le bon d'achat, dans le moteur (1.390.375 ; docs/caisse.md) : rien ne sort au retour, le ticket payé par un bon le dit, et le
// bilan du jour ne prend pas un bon pour des espèces.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Doc = { id: string; payments: Record<string, unknown>[]; caisse: Record<string, unknown> };
const C = ecranDeLaPlateforme('core.js') as {
  ticketDeCaisse(d: unknown, co: unknown, l: unknown, o: unknown): Doc; nomDuPaiement(d: unknown): string; tiroirALaVente(d: unknown): boolean;
  remboursementDeTicket(d: unknown, co: unknown, t: unknown, q: unknown, o: unknown): { ok: boolean; paiement: unknown; argent: number };
  cashMovements(d: unknown, co: unknown, p: unknown, compte: string): { label: string; amount: number; method: string }[];
  bilanCaisse(d: unknown, co: unknown, j: string): { bons: number; rembourse: number; parMode: Record<string, number>; tiroir: number };
};
const co = { currency: 'DT' }, jour = '2026-12-22';
const ligne = (prix: number) => [{ itemId: 'x', label: 'Chemise', qty: 1, unitPrice: prix, vatRate: 0 }];

describe('le bon d\'achat, dans le moteur', () => {
  it('rien ne sort au retour ; payé par un bon, le ticket le nomme, et les espèces du jour ne bougent pas', () => {
    const data = { counters: {}, clients: [], documents: [] as unknown[], accounts: [{ id: 'k', kind: 'caisse', name: 'Caisse', opening: 0, openingDate: '2026-01-01' }, { id: 'b', kind: 'banque', name: 'Banque', isDefault: true }] };
    const t1 = C.ticketDeCaisse(data, co, ligne(25), { mode: 'especes', recu: null, date: jour });
    data.documents.push(t1);
    expect(C.remboursementDeTicket(data, co, t1, { 0: 1 }, { mode: 'bon', date: jour })).toMatchObject({ ok: true, paiement: null, argent: 25 });
    const t2 = C.ticketDeCaisse(data, co, ligne(40), { mode: 'especes', date: jour, verses: [{ mode: 'bon', bon: '20000004', montant: 25 }] });
    expect(t2.payments[0]).toMatchObject({ method: 'bon', bon: '20000004', amount: 25, accountId: 'k' });
    expect(C.nomDuPaiement(t2)).toBe('Bon d\'achat + Espèces');
    t1.payments.push({ id: 'z', date: jour, amount: -25, method: 'bon', accountId: 'k', reference: 'AVO-2026-001' });
    data.documents.push(t2);
    // (1.390.386, S35) En trésorerie, un bon se dépense : rien n'est « remboursé », et les deux lignes s'annulent.
    const bons = C.cashMovements(data, co, {}, '').filter((m) => m.method === 'bon');
    expect(bons.map((m) => [m.label.replace(/TIC-\d{4}-\d+/, 'TIC'), m.amount]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([['Bon d\'achat AVO-2026-001 dépensé', -25], ['Bon d\'achat reçu pour TIC', 25]]);
    // 25 et 15 en espèces dans le tiroir ; le bon à part, et rien de « remboursé ».
    expect(C.bilanCaisse(data, co, jour)).toMatchObject({ bons: 25, rembourse: 0, parMode: { especes: 40 }, tiroir: 40 });
    expect(C.tiroirALaVente(C.ticketDeCaisse(data, co, ligne(25), { date: jour, verses: [{ mode: 'bon', bon: '20000004', montant: 25 }] }))).toBe(false);
  });
});
