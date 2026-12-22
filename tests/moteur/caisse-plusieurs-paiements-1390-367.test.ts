// (1.390.367 ; docs/caisse.md, « Payer en plusieurs fois ») Un ticket payé 20 DT en espèces, le reste par carte : le reste,
// la monnaie et le manque se comptent sur ce qui reste ; le ticket porte un règlement par part, et l'imprimé les dit.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ticket = { caisse: { mode: string; recu: number | null; rendu: number | null }; payments: { amount: number; method: string; accountId: string }[] };
const C = ecranDeLaPlateforme('core.js') as {
  totauxDuPanier: (l: unknown, co: unknown, o: unknown) => { netToPay: number; reste: number; rendu: number | null; manque: number };
  motifEncaissement: (d: unknown, co: unknown, l: unknown, o: unknown) => string;
  ticketDeCaisse: (d: unknown, co: unknown, l: unknown, o: unknown) => Ticket;
  ticketHtml: (t: unknown, co: unknown) => string; nomDuPaiement: (t: unknown) => string; enEspeces: (t: unknown) => boolean;
  bilanCaisse: (d: unknown, co: unknown, j: string) => { parMode: Record<string, number>; total: number };
};
const co = { name: 'Épicerie', currency: 'DT', regime: 'reel' };
const data = () => ({ accounts: [{ id: 'k', kind: 'caisse', opening: 0 }, { id: 'b', kind: 'banque', isDefault: true, opening: 0 }], documents: [] as unknown[], counters: {}, catalog: [], clients: [], company: co });
const panier = [{ itemId: '', label: 'Huile', qty: 2, unitPrice: 12.5, vatRate: 19 }, { itemId: '', label: 'Lait', qty: 1, unitPrice: 2.35, vatRate: 19 }]; // 29,750 + 2,797 = 32,547
const net = (t: string) => t.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('(1.390.367) payer en plusieurs fois', () => {
  it('le reste, la monnaie et le manque se comptent sur ce qui reste à payer', () => {
    const verses = [{ mode: 'carte', montant: 20 }];
    expect(C.totauxDuPanier(panier, co, { recu: '15', verses })).toMatchObject({ netToPay: 32.547, reste: 12.547, rendu: 2.453, manque: 0 });
    expect(C.totauxDuPanier(panier, co, { recu: '10', verses }).manque).toBe(2.547);
    const motif = (o: unknown) => C.motifEncaissement(data(), co, panier, o).replace(/\s+/g, ' ');
    expect(motif({ mode: 'especes', recu: '10', verses })).toBe('Il manque 2,547 DT : le montant reçu est plus petit que le reste à payer.');
    // Une carte ne rend pas de monnaie ; un ticket réduit après coup ne garde pas plus que son total.
    expect(motif({ mode: 'carte', recu: '40' })).toBe('40,000 DT, c\'est plus que ce qui reste à payer (32,547 DT) : une carte ou un chèque ne rend pas de monnaie.');
    expect(motif({ mode: 'especes', recu: '', verses: [{ mode: 'carte', montant: 40 }] })).toBe('Le client a déjà donné 40,000 DT, plus que le total (32,547 DT) : retire un paiement.');
    expect(motif({ mode: 'especes', recu: '', verses: [{ mode: 'carte', montant: 32.547 }] })).toBe('');
  });

  it('un règlement par part, chacun sur son compte ; le ticket imprimé et le bilan du jour les disent', () => {
    const d = data(), jour = '2026-12-22';
    const t = C.ticketDeCaisse(d, co, panier, { date: jour, mode: 'especes', recu: '15', verses: [{ mode: 'carte', montant: 20 }] });
    expect(t.payments.map((p) => [p.method, p.amount, p.accountId])).toEqual([['carte', 20, 'b'], ['especes', 12.547, 'k']]);
    expect(t.caisse).toEqual({ mode: 'mixte', recu: 15, rendu: 2.453 });
    expect([C.nomDuPaiement(t), C.enEspeces(t)]).toEqual(['Carte + Espèces', true]);
    expect(net(C.ticketHtml(t, co))).toMatch(/TOTAL TTC 32,547 DT Carte 20,000 DT Espèces 15,000 DT Rendu 2,453 DT/);
    d.documents.push(t);
    expect(C.bilanCaisse(d, co, jour)).toMatchObject({ total: 32.547, parMode: { especes: 12.547, carte: 20, cheque: 0 } });
  });

  it('en une fois, rien ne change ; une part en espèces puis la carte : ni reçu ni rendu', () => {
    const un = C.ticketDeCaisse(data(), co, panier, { mode: 'especes', recu: '50' });
    expect(un.caisse).toEqual({ mode: 'especes', recu: 50, rendu: 17.453 });
    expect(un.payments.map((p) => p.amount)).toEqual([32.547]);
    expect(net(C.ticketHtml(un, co))).toMatch(/Espèces 50,000 DT Rendu 17,453 DT/);
    const deux = C.ticketDeCaisse(data(), co, panier, { mode: 'carte', recu: null, verses: [{ mode: 'especes', montant: 10 }] });
    expect(deux.caisse).toEqual({ mode: 'mixte', recu: null, rendu: null });
    expect(deux.payments.map((p) => [p.method, p.amount])).toEqual([['especes', 10], ['carte', 22.547]]);
    // Tout donné par parts : pas de règlement à zéro en plus.
    expect(C.ticketDeCaisse(data(), co, panier, { mode: 'especes', verses: [{ mode: 'cheque', montant: 32.547 }] }).payments).toHaveLength(1);
  });
});
