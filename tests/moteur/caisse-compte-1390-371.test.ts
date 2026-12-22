// Le ticket mis sur le compte du client, dans le moteur (1.390.371 ; docs/caisse.md) : ce qu'il garde, son échéance, et ce que
// dit sa réimpression quand le client a payé depuis.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ticket = Record<string, unknown> & { payments: { method: string; amount: number }[]; caisse: Record<string, unknown> };
const C = ecranDeLaPlateforme('core.js') as {
  ticketDeCaisse(d: unknown, co: unknown, l: unknown[], o: unknown): Ticket; motifEncaissement(d: unknown, co: unknown, l: unknown[], o: unknown): string;
  nomDuPaiement(d: unknown): string; ticketHtml(d: unknown, co: unknown, o: unknown): string; bilanCaisse(d: unknown, co: unknown, j: string): { surCompte: number; total: number };
};
const co = { currency: 'DT', paymentTermsDays: 30 };
const data = { counters: {}, documents: [] as unknown[], accounts: [{ id: 'k', kind: 'caisse' }], clients: [{ id: 'hedi', name: 'Hédi', paymentTermsDays: 10 }] };
const huile = [{ label: 'Huile', qty: 2, unitPrice: 10, vatRate: 0 }];

describe('le ticket sur le compte du client', () => {
  it('garde ce qui reste dû, prend le délai du client, et sa réimpression ne montre pas un règlement venu plus tard', () => {
    expect(C.motifEncaissement(data, co, huile, { mode: 'compte' })).toContain('Choisis d\'abord le client');
    expect(C.motifEncaissement(data, co, huile, { mode: 'compte', clientId: 'hedi' })).toBe('');
    const t = C.ticketDeCaisse(data, co, huile, { mode: 'compte', verses: [{ mode: 'especes', montant: 5 }], clientId: 'hedi', date: '2026-12-22' });
    expect(t).toMatchObject({ dueDate: '2027-01-01', caisse: { surCompte: 15, comptant: 5, mode: 'mixte' } });
    expect(t.payments).toMatchObject([{ method: 'especes', amount: 5 }]);
    const entier = C.ticketDeCaisse(data, co, huile, { mode: 'compte', clientId: 'hedi', date: '2026-12-22' });
    expect([entier.payments, entier.caisse.mode, C.nomDuPaiement(entier)]).toEqual([[], 'compte', 'Sur son compte']);
    t.payments.push({ method: 'carte', amount: 15 });
    expect(C.nomDuPaiement(t)).toBe('Espèces + Sur son compte');
    expect(C.ticketHtml(t, co, {}).replace(/<[^>]+>/g, ' ')).not.toContain('Carte');
    expect(C.bilanCaisse({ ...data, documents: [t, entier] }, co, '2026-12-22')).toMatchObject({ total: 40, surCompte: 35 });
  });
});
