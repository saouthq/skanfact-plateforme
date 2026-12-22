// (1.390.368 ; docs/caisse.md, « Plus vite au comptoir ») La remise d'une ligne, « 3* » avant de scanner, l'étiquette d'une
// balance (l'article et son poids), et la plus forte remise que le plafond regarde.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Doc = Record<string, unknown> & { id: string; lines: { discount?: number; qty: number }[]; payments: { amount: number }[] };
const C = ecranDeLaPlateforme('core.js') as {
  etiquetteDeBalance: (d: unknown, code: string) => { article: { id: string }; qty: number } | null; lireMultiple: (t: string) => { qty: number; reste: string; sans?: boolean };
  remiseLaPlusForte: (l: unknown, r: unknown) => number; ticketDeCaisse: (d: unknown, co: unknown, l: unknown, o: unknown) => Doc;
  remboursementDeTicket: (d: unknown, co: unknown, t: unknown, q: unknown, o: unknown) => { ok: boolean; montant: number; avoir: Doc };
  ticketHtml: (t: unknown, co: unknown) => string; motifEncaissement: (d: unknown, co: unknown, l: unknown, o: unknown) => string;
};
const co = { name: 'Épicerie', currency: 'DT', regime: 'reel' };
const data = { accounts: [{ id: 'k', kind: 'caisse', opening: 0 }], documents: [] as unknown[], counters: {}, clients: [], company: co, catalog: [
  { id: 'gruyere', label: 'Gruyère', code: '00123', unit: 'kg', unitPrice: 30, vatRate: 19 }, { id: 'safran', label: 'Safran', code: '77', unit: 'g', unitPrice: 9, vatRate: 19 },
  { id: 'lait', label: 'Lait', code: '456', unit: 'u', unitPrice: 2, vatRate: 19 }] };
const cle = (k: string) => k + String((10 - [...k].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10);

describe('(1.390.368) plus vite au comptoir', () => {
  it('l\'étiquette d\'une balance donne l\'article et son poids ; une clé fausse, un article à la pièce ou un code inconnu, non', () => {
    const lu = (k: string) => { const r = C.etiquetteDeBalance(data, k); return r && [r.article.id, r.qty]; };
    expect(lu(cle('210012300345'))).toEqual(['gruyere', 0.345]);
    expect(lu(cle('200007700012'))).toEqual(['safran', 12]);
    const bon = cle('210012300345');
    expect(lu(bon.slice(0, 12) + String((Number(bon[12]) + 1) % 10))).toBeNull();
    expect(lu(cle('210045600345'))).toBeNull(); // le lait se vend à la pièce
    expect(lu(cle('210099900345'))).toBeNull();
    expect(lu(cle('210012300000'))).toBeNull(); // un poids nul
    expect(lu('6191234567890')).toBeNull();
  });

  it('« 3* » et « 0,5 * lait » se lisent ; un nom avec un chiffre reste un nom', () => {
    expect(C.lireMultiple('3*')).toEqual({ qty: 3, reste: '' });
    expect(C.lireMultiple(' 0,5 × lait')).toEqual({ qty: 0.5, reste: 'lait' });
    expect(C.lireMultiple('0*')).toMatchObject({ qty: 1, sans: true });
    expect(C.lireMultiple('7 UP 33 cl')).toEqual({ qty: 1, reste: '7 UP 33 cl', sans: true });
  });

  it('la remise d\'une ligne tient du panier au ticket imprimé et au retour, et se cumule avec celle du ticket pour le plafond', () => {
    const panier = [{ itemId: 'gruyere', label: 'Gruyère', qty: 1, unitPrice: 30, vatRate: 19, discount: 50 }, { itemId: 'lait', label: 'Lait', qty: 1, unitPrice: 2, vatRate: 19 }];
    const t = C.ticketDeCaisse(data, co, panier, { mode: 'especes', date: '2026-12-22' });
    expect(t.payments[0]?.amount).toBe(20.23); // 35,700 à moitié prix = 17,850, et 2,380
    expect(t.lines.map((l) => l.discount)).toEqual([50, undefined]);
    expect(C.ticketHtml(t, co).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('1 × 17,850 DT (remise 50 %)');
    const r = C.remboursementDeTicket(data, co, { ...t, number: 'TIC-1' }, { 0: 1 }, { mode: 'especes', date: '2026-12-22' });
    expect(r.montant).toBe(17.85); // jamais le prix plein
    expect(C.remiseLaPlusForte(panier, '10')).toBe(55);
    expect(C.remiseLaPlusForte([], '7,5')).toBe(7.5);
    expect(C.motifEncaissement(data, co, [{ ...panier[1], discount: 120 }], { mode: 'especes' })).toBe('La remise d\'une ligne est un pourcentage entre 0 et 100.');
  });
});
