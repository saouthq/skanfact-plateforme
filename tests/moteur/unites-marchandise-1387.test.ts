// (1.387.69, issue 13, ENTACHATS-20) Les unités de la marchandise. Les unités proposées étaient de service (heure, jour,
// licence, poste…) : ni pièce, ni carton, ni bouteille, et « pièce » importé d'un tableur devenait « u ».
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  LINE_UNITS: [string, string][];
  UNITES_MARCHANDISE: string[];
  uniteImport: (v: unknown) => string;
  uniteAccordee: (n: number, u: string) => string;
};

describe('les unités de la marchandise (issue 13, ENTACHATS-20)', () => {
  it('pièce, carton, paquet, sac, boîte et bouteille sont proposées ; « pièce » importé reste « pièce » ; elles s\'accordent', () => {
    const codes = C.LINE_UNITS.map(([c]) => c);
    for (const u of ['pièce', 'carton', 'paquet', 'sac', 'boîte', 'bouteille']) expect(codes).toContain(u);
    for (const u of C.UNITES_MARCHANDISE) expect(codes).toContain(u);
    expect(new Set(codes).size).toBe(codes.length);
    expect(C.uniteImport('pièce')).toBe('pièce');
    expect(C.uniteImport('Piece')).toBe('pièce');
    expect(C.uniteImport('Carton')).toBe('carton');
    expect(C.uniteImport('pce')).toBe('u');
    expect(C.uniteImport('kilos')).toBe('kg');
    expect(C.uniteAccordee(3, 'pièce')).toBe('pièces');
    expect(C.uniteAccordee(1, 'pièce')).toBe('pièce');
    expect(C.uniteAccordee(12, 'boîte')).toBe('boîtes');
    expect(C.uniteAccordee(5, 'kg')).toBe('kg');
  });
});

// (1.390.400, Skander : « 24 u, j'aime pas ») Le mot entier à l'écran ; « u » reste dans le dossier et sur une pièce imprimée.
describe('1.390.400 : « u » s\'écrit en toutes lettres à l\'écran', () => {
  const K = ecranDeLaPlateforme('core.js') as Record<string, (...a: unknown[]) => unknown>;
  it('24 unités, 1 unité ; les autres unités ne changent pas', () => {
    expect([0, 1, 1.5, 2, 24, -3].map((n) => C.uniteAccordee(n, 'u'))).toEqual(['unité', 'unité', 'unité', 'unités', 'unités', 'unités']);
    expect(['u', ' u ', 'kg', 'pièce', '', null].map((u) => K.uniteDite?.(u))).toEqual(['unité', 'unité', 'kg', 'pièce', '', '']);
    expect([C.uniteAccordee(14, 'paire'), C.uniteAccordee(3, 'h')]).toEqual(['paires', 'h']);
  });
  it('une facture déjà émise se réimprime telle quelle : « 3 u » reste « 3 u »', () => {
    const piece = { id: 'f', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-12-01', currency: 'DT', lines: [{ label: 'Biscuit', qty: 3, unit: 'u', unitPrice: 1, vatRate: 19 }, { label: 'Sac', qty: 2, unit: 'sac', unitPrice: 1, vatRate: 19 }], payments: [] };
    const lu = String(K.documentHtml?.(piece, null, { name: 'Épicerie', currency: 'DT' }, {})).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
    expect(lu).toContain('Biscuit 3 u ');
    expect(lu).toContain('Sac 2 sacs ');
  });
});
