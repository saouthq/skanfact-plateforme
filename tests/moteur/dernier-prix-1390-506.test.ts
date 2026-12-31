// (1.390.506, manque n° 6 des vidéos ; docs/achats.md) Le dernier prix payé pour un article, sans écran ni serveur :
//   - un prix payé est ce qui est écrit sur la ligne d'un achat, dans sa monnaie, que l'article soit suivi en stock ou non ;
//   - un avoir, un acompte, une ligne sans prix n'en sont pas un ;
//   - « la fois d'avant » est avant la pièce qu'on regarde, jamais elle-même ni une plus récente ;
//   - deux prix ne se comparent que dans la même monnaie : sinon, c'est le cours qui aurait bougé.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Json = Record<string, unknown>;
type Paye = { prix: number; qty: number; devise: string; date: string; supplierId: string; docId: string; ref: string };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  DEFAULT_COMPANY: Json; prixPayes(d: Json, id?: string): Map<string, Paye[]>; prixDAvant(l: Paye[] | undefined, piece: Json): Paye | null; ecartDePrix(prix: unknown, avant: Paye | null, devise: string): number | null;
};
const ligne = (itemId: string, prix: number, qty = 40, plus: Json = {}): Json => ({ itemId, label: itemId === 'lan' ? 'Lanterne' : 'Vase', qty, unitPrice: prix, vatRate: 0, destination: 'stock', ...plus });
const achat = (id: string, date: string, lines: Json[], plus: Json = {}): Json => ({ id, kind: 'facture', number: `F-${id}`, date, supplierId: 'lumi', currency: 'USD', exchangeRate: 3.1, lines, createdAt: 1, ...plus });
const dossier = (...purchases: Json[]): Json => ({ company: { ...C.DEFAULT_COMPANY, currency: 'DT' }, purchases,
  catalog: [{ id: 'lan', code: 'LN-1', label: 'Lanterne', tracked: true, unit: 'u' }, { id: 'vas', code: 'VA-2', label: 'Vase', tracked: false, unit: 'u' }] });
const dit = (l: Paye[] | undefined) => (l ?? []).map((x) => `${x.date} ${x.prix} ${x.devise} ${x.ref}`);

describe('(1.390.506) le dernier prix payé pour un article', () => {
  it('chaque achat dit le sien, dans sa monnaie, du plus récent au plus ancien, article suivi en stock ou non', () => {
    const m = C.prixPayes(dossier(
      achat('a', '2026-06-04', [ligne('lan', 8.93), ligne('vas', 7.38)]), achat('c', '2026-09-26', [ligne('lan', 9.5)]),
      achat('b', '2026-08-01', [ligne('vas', 6.4)], { currency: 'EUR', supplierId: 'nap' }), achat('d', '2026-07-12', [ligne('lan', 31.25)], { currency: 'TND' }), achat('e', '2026-07-13', [ligne('lan', 30)], { currency: '' })));
    expect(dit(m.get('lan'))).toEqual(['2026-09-26 9.5 USD F-c', '2026-07-13 30 DT F-e', '2026-07-12 31.25 DT F-d', '2026-06-04 8.93 USD F-a']);
    expect(dit(m.get('vas'))).toEqual(['2026-08-01 6.4 EUR F-b', '2026-06-04 7.38 USD F-a']);
    expect(m.get('vas')?.[0]?.supplierId).toBe('nap');
  });

  it('un avoir, un acompte, une ligne sans prix ou sans quantité ne sont pas un prix payé', () => {
    const m = C.prixPayes(dossier(
      achat('a', '2026-06-04', [ligne('lan', 8.93)]), achat('b', '2026-07-01', [ligne('lan', 2)], { kind: 'avoir' }), achat('c', '2026-07-02', [ligne('lan', 3)], { kind: 'acompte' }),
      achat('d', '2026-07-03', [ligne('lan', 0)]), achat('e', '2026-07-04', [ligne('lan', 4, 0)]), achat('f', '2026-07-05', [{ label: 'Transport', qty: 1, unitPrice: 120 }])));
    expect(dit(m.get('lan'))).toEqual(['2026-06-04 8.93 USD F-a']);
    expect([...m.keys()]).toEqual(['lan']);
  });

  it('un article deux fois sur la même pièce y est une fois, au prix de sa plus grosse ligne', () => {
    const m = C.prixPayes(dossier(achat('a', '2026-06-04', [ligne('lan', 9.9, 10), ligne('lan', 9.4, 300), ligne('lan', 0.5, 2)])));
    expect(m.get('lan')?.map((x) => [x.prix, x.qty])).toEqual([[9.4, 300]]);
  });

  it('une ligne qui n\'est liée à rien se reconnaît à son nom ; demander un seul article ne rend que lui', () => {
    const d = dossier(achat('a', '2026-06-04', [ligne('vas', 7.38), { label: 'Lanterne', qty: 12, unitPrice: 8.1, vatRate: 0 }]));
    expect(dit(C.prixPayes(d).get('lan'))).toEqual(['2026-06-04 8.1 USD F-a']);
    expect([...C.prixPayes(d, 'lan').keys()]).toEqual(['lan']);
  });

  it('la fois d\'avant est avant la pièce qu\'on regarde : jamais elle-même, ni une plus récente ; le même jour, celle saisie avant', () => {
    const pieces = [achat('a', '2026-06-04', [ligne('lan', 8.93)]), achat('b', '2026-09-26', [ligne('lan', 9.5)], { createdAt: 5 }), achat('c', '2026-09-26', [ligne('lan', 9.7)], { createdAt: 9 }), achat('d', '2026-11-02', [ligne('lan', 10.2)]),
      // Une pièce reprise d'ailleurs, sans son heure de saisie : c'est à son numéro intérieur qu'elle se reconnaît elle-même.
      achat('e', '2026-11-20', [ligne('lan', 10.4)], { createdAt: undefined })];
    const l = C.prixPayes(dossier(...pieces)).get('lan'), avant = (p: Json) => C.prixDAvant(l, p)?.docId ?? null;
    expect(pieces.map(avant)).toEqual([null, 'a', 'b', 'c', 'd']);
    // Une pièce neuve, pas encore enregistrée : la plus récente à sa date ; sans date, la plus récente de toutes.
    expect([avant({ id: 'x', date: '2026-10-01' }), avant({ id: 'x', date: '2026-09-26' }), avant({ id: 'x', date: '2026-05-01' }), avant({ id: 'x' })]).toEqual(['c', 'c', null, 'e']);
    expect(C.prixDAvant(undefined, { id: 'x' })).toBe(null);
  });

  it('l\'écart est en pour cent, au plus près, à la décimale sous 1 % ; rien à comparer dans une autre monnaie, ni sans prix', () => {
    const x = (prix: number, devise = 'USD') => ({ prix, qty: 1, devise, date: '', supplierId: '', docId: 'a', ref: '' });
    expect([[10.2, 9.5], [31, 3.1], [7.9, 8.3], [9.5, 9.5], [9.52, 9.5], [14.13, 14.2]].map(([n = 0, a = 0]) => C.ecartDePrix(n, x(a), 'USD'))).toEqual([7, 900, -5, 0, 0.2, -0.5]);
    expect([C.ecartDePrix(10.2, x(9.5, 'EUR'), 'USD'), C.ecartDePrix(0, x(9.5), 'USD'), C.ecartDePrix('', x(9.5), 'USD'), C.ecartDePrix(10.2, null, 'USD')]).toEqual([null, null, null, null]);
    expect(C.ecartDePrix(12, x(10, 'DT'), 'TND')).toBe(20);
  });
});
