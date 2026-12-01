// 1.390.172 — La revue indépendante (V-10) : un client à l'étranger sur une fiche en dinars voyait son numéro fiscal
// (« FR40123456789 ») reproché comme un matricule mal écrit, et l'éditeur l'écrivait « MF FR40123456789 ». La FORME du
// numéro suffit : deux lettres de pays puis des chiffres ne sont ni un matricule tunisien ni un CIN.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Objet = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  numeroFiscalEtranger: (v: string) => boolean;
  documentHtml: (doc: Objet, client: Objet, company: Objet) => string;
};
const app = lireEcran('v10/app.js');
const texte = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');

describe('1.390.172 — le numéro fiscal d\'un client à l\'étranger', () => {
  it('se reconnaît à sa forme, et ne se confond ni avec un matricule ni avec un CIN', () => {
    for (const v of ['FR40123456789', 'FR 40 123 456 789', 'DE123456789', 'BE0123.456.789', 'it12345678901']) expect(C.numeroFiscalEtranger(v)).toBe(true);
    for (const v of ['1234567A/A/M/000', '1234567A', '12345678', 'CIN12345678', 'PASS1234567', 'FR', 'ABCDEF', '']) expect(C.numeroFiscalEtranger(v)).toBe(false);
  });

  it('la facture imprime « N° fiscal », même quand la fiche est en dinars', () => {
    const doc = { id: 'f1', type: 'facture', number: 'FAC-2026-004', status: 'envoyée', date: '2026-11-16', clientId: 'c1', currency: 'DT', lines: [{ label: 'x', qty: 1, unitPrice: 100, vatRate: 19 }] };
    const t = texte(C.documentHtml(doc, { name: 'Société Lyon', matricule: 'FR40123456789', currency: 'DT' }, { name: 'Atelier', currency: 'DT', regimeTva: 'reel' }));
    expect(t).toContain('N° fiscal FR40123456789');
    expect(t).not.toContain('MF / CIN FR40123456789');
  });

  it('la fiche client ne le reproche pas, et l\'éditeur ne l\'écrit pas « MF »', () => {
    const i = app.indexOf('const aideMf = () => {');
    expect(app.slice(i, i + 1400)).toMatch(/const ailleurs = \(!!dev && [^\n]*\|\| C\.numeroFiscalEtranger\(v\);\n\s*const mal = !ailleurs/);
    expect(app).toContain('(C.numeroFiscalEtranger(c.matricule) ? `N° fiscal ${h(c.matricule)}` : `MF ${h(c.matricule)}`)');
    expect(app).toContain("const etr = C.numeroFiscalEtranger(v), mal = !etr && v.trim()");
  });
});
