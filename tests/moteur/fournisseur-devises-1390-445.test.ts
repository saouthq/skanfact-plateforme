// (1.390.445) Un fournisseur à l'étranger : ce qu'on lui doit monnaie par monnaie, la devise que sa fiche apprend, son compte en banque.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Piece = { id: string; supplierId: string; kind: string; date: string; currency?: string; exchangeRate?: number; lines: object[]; payments: object[]; fees: number; achatLie?: string };
type Fiche = { id: string; name: string; currency?: string; matricule?: string };
type Moteur = {
  resteParDevise(d: object, co: object, id: string): { devise: string; reste: number; base: number }[]; apprendreDevise(d: object, co: object, p: Piece): string; enLot<T>(f: () => T): T;
  supplierSummary(d: object, co: object, id: string, iso: string): { remaining: number }; verifRib(v: string, etranger?: boolean): { ok: boolean; court?: string; compte?: boolean; iban?: boolean };
};
const C = ecranDeLaPlateforme('core.js') as unknown as Moteur;
const CO = { currency: 'DT', taxRegime: 'reel' };
const piece = (id: string, currency: string, exchangeRate: number, prix: number, plus: Partial<Piece> = {}): Piece => ({ id, supplierId: 'cn', kind: 'facture', date: '2026-12-01', currency, exchangeRate, fees: 0, payments: [], lines: [{ label: 'Pompe', qty: 1, unitPrice: prix, vatRate: 0, destination: 'stock' }], ...plus });
const dossier = (purchases: Piece[], fiche: Partial<Fiche> = {}) => ({ suppliers: [{ id: 'cn', name: 'Ningbo Huaxin', ...fiche }] as Fiche[], purchases, documents: [], catalog: [] });

describe('1.390.445 : un fournisseur à l\'étranger', () => {
  it('ce qu\'on lui doit se dit monnaie par monnaie, la plus lourde d\'abord, et retombe sur le total en dinars', () => {
    const d = dossier([piece('a', 'EUR', 3.4, 15_000), piece('b', 'USD', 3.1, 52_734.5, { payments: [{ id: 'r', date: '2026-12-02', amount: 2_734.5 }] }), piece('c', 'USD', 3.05, 8_000), piece('d', 'GBP', 4, 10, { payments: [{ id: 's', date: '2026-12-02', amount: 10 }] })]);
    const lu = C.resteParDevise(d, CO, 'cn');
    expect(lu).toEqual([{ devise: 'USD', reste: 58_000, base: 179_400 }, { devise: 'EUR', reste: 15_000, base: 51_000 }]);
    expect(C.enLot(() => C.resteParDevise(d, CO, 'cn'))).toEqual(lu);
    expect(C.supplierSummary(d, CO, 'cn', '2026-12-26').remaining).toBe(230_400);
    // Le dinar s'écrit « DT » ou « TND » : une seule monnaie.
    expect(C.resteParDevise(dossier([piece('a', 'TND', 1, 100), piece('b', 'DT', 1, 50)]), CO, 'cn')).toEqual([{ devise: 'DT', reste: 150, base: 150 }]);
  });

  it('sa fiche apprend la devise de ses factures, jamais celle d\'une société d\'ici ni d\'une dépense isolée', () => {
    const apprend = (l: Piece[], fiche: Partial<Fiche> = {}) => { const d = dossier(l, fiche); return [C.apprendreDevise(d, CO, l[l.length - 1] as Piece), d.suppliers[0]?.currency]; };
    expect(apprend([piece('a', 'USD', 3.1, 10)])).toEqual(['USD', 'USD']);
    expect(apprend([piece('a', 'USD', 3.1, 10), piece('b', 'EUR', 3.4, 10)])).toEqual(['EUR', 'EUR']);
    expect(apprend([piece('a', 'USD', 3.1, 10), piece('b', 'EUR', 3.4, 10)], { currency: 'USD' })).toEqual(['', 'USD']);
    expect(apprend([piece('a', 'DT', 1, 10), piece('b', 'EUR', 3.4, 10)])).toEqual(['', undefined]);
    expect(apprend([piece('a', 'DT', 1, 10)])).toEqual(['', undefined]);
    expect(apprend([piece('a', 'EUR', 3.4, 10)], { matricule: '1234567L/A/M/000' })).toEqual(['', undefined]);
    expect(apprend([piece('a', 'EUR', 3.4, 10)], { matricule: 'IT12345678901' })).toEqual(['EUR', 'EUR']);
    expect(apprend([piece('a', 'USD', 3.1, 10, { kind: 'depense' })])).toEqual(['', undefined]);
  });

  it('un compte de là-bas s\'écrit tel quel ; un IBAN garde sa clé, et un RIB d\'ici ses vingt chiffres', () => {
    expect(C.verifRib('4001 2345 6789 01234', true)).toEqual({ ok: true, compte: true });
    expect(C.verifRib('4001 2345 6789 01234').court).toBe('17 chiffres sur 20');
    expect(C.verifRib('FR7630006000011234567890189', true)).toEqual({ ok: true, iban: true });
    expect(C.verifRib('FR7630006000011234567890188', true).court).toBe('IBAN incorrect');
  });
});
