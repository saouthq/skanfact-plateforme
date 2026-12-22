// Les chiffres du comptoir (1.390.373 ; docs/caisse.md) : par heure, par caissier, par article, par moyen, retours déduits, et
// les mêmes totaux que le bilan du jour.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Chiffres = { nombre: number; total: number; net: number; tva: number; panier: number; articlesParTicket: number; heures: { h: number; total: number; nombre: number }[]; caissiers: Record<string, unknown>[]; articles: Record<string, unknown>[]; modes: Record<string, unknown>[] };
const C = ecranDeLaPlateforme('core.js') as { chiffresDuComptoir(d: unknown, co: unknown, du: string, au: string, a: unknown): Chiffres; bilanCaisse(d: unknown, co: unknown, j: string): Record<string, number> };
const co = { currency: 'DT' };
const a = (h: number) => new Date(2026, 11, 22, h, 15).getTime();
const ticket = (id: string, h: number, lignes: Record<string, unknown>[], plus: Record<string, unknown> = {}) => ({ id, type: 'facture', ticket: true, prixTtc: true, number: id, date: '2026-12-22', status: 'envoyée', currency: 'DT', applyStamp: false, issuedTs: a(h),
  lines: lignes, payments: [], caisse: {}, ...plus });
const pain = { itemId: 'p', label: 'Pain', unit: 'u', qty: 4, unitPrice: 1, vatRate: 0 }, gruyere = { itemId: 'g', label: 'Gruyère', unit: 'kg', qty: 0.5, unitPrice: 30, vatRate: 0 };
const payer = (method: string, amount: number) => ({ payments: [{ method, amount, date: '2026-12-22' }] });
const data = { accounts: [], documents: [
  ticket('t1', 9, [pain, gruyere], payer('especes', 19)),
  ticket('t2', 9, [{ ...pain, discount: 50 }], payer('carte', 2)),
  ticket('t3', 17, [{ ...gruyere, qty: 1 }], { discountRate: 10, ...payer('especes', 27) }),
  { ...ticket('t0', 9, [pain]), date: '2026-12-21' },
  { id: 'av', type: 'avoir', creditOf: 't1', number: 'AVO-1', date: '2026-12-22', status: 'émis', prixTtc: true, currency: 'DT', lines: [{ ...pain, qty: 1 }] },
  { ...ticket('f', 9, [pain]), ticket: false } ] };

describe('les chiffres du comptoir', () => {
  it('par heure, par caissier (remises et retours), par article retours déduits, et les totaux du bilan', () => {
    const x = C.chiffresDuComptoir(data, co, '2026-12-22', '2026-12-22', { t1: 'Sami', t2: 'Sami', t3: 'Nadia', av: 'Nadia' });
    expect(x).toMatchObject({ nombre: 3, total: 48, net: 47, panier: 16, articlesParTicket: 3.3 });
    expect(x.heures.filter((h) => h.nombre)).toEqual([{ h: 9, total: 21, nombre: 2 }, { h: 17, total: 27, nombre: 1 }]);
    expect(x.caissiers).toEqual([{ nom: 'Nadia', tickets: 1, total: 27, remises: 3, retours: 1, rendu: 1 }, { nom: 'Sami', tickets: 2, total: 21, remises: 2, retours: 0, rendu: 0 }]);
    // Le gruyère : 15 + 27 (la remise du ticket comprise). Le pain : 4 + 2 − 1 rendu.
    expect(x.articles).toEqual([{ label: 'Gruyère', unit: 'kg', qte: 1.5, total: 42 }, { label: 'Pain', unit: 'u', qte: 7, total: 5 }]);
    expect(x.modes.map((m) => [m.nom, m.total])).toEqual([['Espèces', 46], ['Carte', 2]]);
    const b = C.bilanCaisse(data, co, '2026-12-22');
    expect([b.nombre, b.total, b.net]).toEqual([x.nombre, x.total, x.net]);
    expect(C.chiffresDuComptoir(data, co, '2026-12-21', '2026-12-22', {}).nombre).toBe(4);
    expect(C.chiffresDuComptoir(data, co, '2027-01-01', '2027-01-02', {})).toMatchObject({ nombre: 0, panier: 0, articlesParTicket: 0, articles: [] });
  });
});
