// L'IBAN et le SWIFT d'une pièce pour l'étranger, dans le moteur (1.390.380 ; docs/reglages.md, « L'IBAN et le SWIFT ») :
// l'IBAN se calcule sur le RIB, un RIB faux n'en donne pas ; la pièce qui part à l'étranger l'imprime à la place du RIB, avec
// le SWIFT ; une pièce tunisienne ne change pas.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  ibanDe(r: unknown): string; verifRib(r: unknown): { ok: boolean; iban?: boolean }; bicBienForme(v: unknown): boolean;
  documentHtml(d: unknown, c: unknown, s: unknown, o?: unknown): string; releveHtml(r: unknown, s: unknown, o?: unknown): string;
};
const RIB = '07040005810111129653', IBAN = 'TN59 0704 0005 8101 1112 9653';
const societe = { name: 'Boulangerie du Lac', matricule: '1234567A/A/M/000', currency: 'DT', bank: 'BIAT', rib: RIB, bic: 'biat tn tt' };
const piece = (plus: Record<string, unknown> = {}) => ({ type: 'facture', number: 'FAC-2026-001', date: '2026-12-22', dueDate: '2027-01-22', currency: 'DT', lang: 'fr',
  lines: [{ label: 'Pain', qty: 1, unitPrice: 100, vatRate: 19 }], ...plus });
const compte = (html: string) => [...html.matchAll(/<div class="row"><span>([^<]*)<\/span><span class="(?:mono|num)" style="white-space:nowrap">([^<]*)<\/span><\/div>/g)].map((m) => [m[1], m[2]]);
const imprime = (d: Record<string, unknown> = {}, client: Record<string, unknown> = {}, s: Record<string, unknown> = {}) => compte(C.documentHtml(piece(d), { name: 'Client', ...client }, { ...societe, ...s }));

describe('l\'IBAN et le SWIFT, dans le moteur', () => {
  it('l\'IBAN se calcule sur un RIB juste, avec ou sans espaces ; un RIB faux ou absent n\'en donne pas', () => {
    expect(C.ibanDe(RIB)).toBe(IBAN);
    expect(C.ibanDe('07 040 0058101111296 53')).toBe(IBAN);
    // La règle ISO 13616 dit la même chose, par un autre chemin.
    expect(C.verifRib(C.ibanDe(RIB))).toEqual({ ok: true, iban: true });
    for (const faux of ['', '07040005810111129654', '0704', undefined]) expect(C.ibanDe(faux)).toBe('');
    expect(C.ibanDe('FR7630006000011234567890189')).toBe('FR76 3000 6000 0112 3456 7890 189');
  });

  it('à l\'étranger : l\'IBAN et le SWIFT ; en Tunisie : le RIB, comme avant', () => {
    const etranger = [['IBAN', IBAN], ['SWIFT/BIC', 'BIATTNTT']];
    expect(imprime()).toEqual([['RIB', RIB]]);
    expect(imprime({}, { matricule: '7654321B/A/M/000' })).toEqual([['RIB', RIB]]);
    expect(imprime({ currency: 'EUR', exchangeRate: 3.4 })).toEqual(etranger);
    expect(imprime({ export: true })).toEqual(etranger);
    expect(imprime({ lang: 'en' })).toEqual(etranger);
    expect(imprime({}, { matricule: 'FR40303265045' })).toEqual(etranger);
    expect(imprime({ type: 'proforma', currency: 'EUR', exchangeRate: 3.4 })).toEqual(etranger);
  });

  it('sans SWIFT, l\'IBAN seul ; un RIB faux s\'imprime tel quel ; un IBAN saisi à la place du RIB porte son nom', () => {
    expect(imprime({ export: true }, {}, { bic: '' })).toEqual([['IBAN', IBAN]]);
    expect(imprime({ export: true }, {}, { rib: '123', bic: '' })).toEqual([['RIB', '123']]);
    expect(imprime({}, {}, { rib: 'TN5907040005810111129653' })).toEqual([['IBAN', IBAN]]);
    expect(imprime({}, {}, { rib: '' })).toEqual([]);
  });

  it('un code SWIFT : huit caractères, ou onze', () => {
    for (const bon of ['BIATTNTT', 'biattntt', 'BIAT TN TT', 'BNPAFRPPXXX']) expect(C.bicBienForme(bon), bon).toBe(true);
    for (const faux of ['BIATTN', 'BIATTNTT1', '12345678', '']) expect(C.bicBienForme(faux), faux).toBe(false);
  });
});
