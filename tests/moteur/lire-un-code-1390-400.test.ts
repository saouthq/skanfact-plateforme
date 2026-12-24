// Ce que porte un code scanné, et le code-barres d'une étiquette (1.390.400 ; docs/scannette.md). L'ordre : un article en vente, l'étiquette d'une
// balance, un numéro de série, un ticket, un article archivé, rien. Le code-barres se relit ici comme une douchette le lit : barre à barre.

import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as { lireUnCode(d: Obj, code: string): (Obj & { genre: string }) | null; normCode(c: string): string };

describe('ce que porte un code', () => {
  const data = {
    catalog: [
      { id: 'vieux', label: 'Foulard d\'avant', code: '619 4100 001001', archived: '2026-01-01' }, { id: 'foulard', label: 'Foulard', code: '6194100001001' },
      { id: 'olives', label: 'Olives', code: '00123', unit: 'kg', unitPrice: 20 }, { id: 'pot', label: 'Pot', code: 'POT-12', archived: '2026-02-02' }, { id: 'ecran', label: 'Écran', code: 'TIC-2026-001', serialized: true },
      { id: 'fromage', label: 'Fromage', code: '00777', unit: 'kg', archived: '2026-02-02' },
    ],
    serials: [{ id: 's1', itemId: 'ecran', serial: 'SN 1', status: 'vendu' }, { id: 's2', itemId: 'pot', serial: 'sn1', status: 'stock' }, { id: 's3', itemId: 'ecran', serial: 'POT-12', status: 'stock' }],
    documents: [{ id: 't1', type: 'facture', ticket: true, number: 'TIC-2026-001' }, { id: 't2', type: 'facture', ticket: true, number: 'TIC-2026-002' }, { id: 'f1', type: 'facture', number: 'FAC-2026-001' }],
  };
  // L'étiquette de la balance : 2, un chiffre libre, le code sur cinq, le poids sur cinq, la clé.
  const etiquette = (code: string, grammes: number) => { const s = `20${code}${String(grammes).padStart(5, '0')}`; return s + String((10 - ([...s].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10)) % 10); };

  it('dans l\'ordre : l\'article en vente, la balance, le numéro de série, le ticket, l\'article archivé, rien', () => {
    expect(C.lireUnCode(data, ' 6194100001001 ')).toMatchObject({ genre: 'article', article: { id: 'foulard' }, qty: 1 });
    expect(C.lireUnCode(data, etiquette('00123', 345))).toMatchObject({ genre: 'article', article: { id: 'olives' }, qty: 0.345, pese: true });
    expect(C.lireUnCode(data, etiquette('00777', 345))).toBe(null);
    // Deux unités du même numéro : celle qui est en stock, et l'autre se dit.
    expect(C.lireUnCode(data, 'SN1')).toMatchObject({ genre: 'serie', serie: { id: 's2' }, autres: 1 });
    // Un code d'article en vente passe avant le ticket du même nom ; un numéro de série, avant l'article archivé.
    expect(C.lireUnCode(data, 'tic-2026-001')).toMatchObject({ genre: 'article', article: { id: 'ecran' } });
    expect(C.lireUnCode(data, 'tic-2026-002')).toMatchObject({ genre: 'ticket', ticket: { id: 't2' } });
    expect(C.lireUnCode(data, 'POT-12')).toMatchObject({ genre: 'serie', serie: { id: 's3' } });
    expect(C.lireUnCode({ ...data, serials: [] }, 'pot-12')).toMatchObject({ genre: 'archive', article: { id: 'pot' } });
    // Une facture n'est pas un ticket, et rien n'est rien.
    expect([C.lireUnCode(data, 'FAC-2026-001'), C.lireUnCode(data, ''), C.lireUnCode({}, '6194100001001')]).toEqual([null, null, null]);
  });
});

describe('le code-barres d\'une étiquette', () => {
  type Fiche = { barresDe(code: string): { bits: string; texte: string } | null; etiquettesHtml(lignes: { article: Obj; combien: number }[], format: string, debut?: number): string };
  const fenetre: { SkanScannette?: (o: Obj) => Fiche } = {};
  new Function('window', lireEcran('v10/scannette.js'))(fenetre);
  const h = (t: unknown) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const fiche = (fenetre.SkanScannette as (o: Obj) => Fiche)({ C: { ...C, money: (v: number) => `${v.toFixed(3)} DT`, prixAuComptoir: () => ({ ttc: 59.5 }), today: () => '2026-12-23' }, company: () => ({ currency: 'DT' }), donnees: () => ({}), h });

  // Une douchette : les largeurs des barres et des espaces, deux chiffres par sept modules.
  const L: Record<string, string> = Object.fromEntries(['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'].map((x, i) => [x, String(i)]));
  const inverse = (x: string) => [...x].map((c) => (c === '0' ? '1' : '0')).join(''), retourne = (x: string) => [...x].reverse().join('');
  const PREMIER = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const lireEan = (bits: string) => {
    const n = (bits.length - 11) / 14, groupes = (debut: number) => Array.from({ length: n }, (_, i) => bits.slice(debut + i * 7, debut + i * 7 + 7));
    expect([bits.slice(0, 3), bits.slice(3 + n * 7, 8 + n * 7), bits.slice(-3)]).toEqual(['101', '01010', '101']);
    const gauche = groupes(3).map((g) => (L[g] !== undefined ? ['L', L[g]] : ['G', L[inverse(retourne(g))]])), droite = groupes(8 + n * 7).map((g) => L[inverse(g)]).join('');
    return (n === 6 ? String(PREMIER.indexOf(gauche.map((g) => g[0]).join(''))) : '') + gauche.map((g) => g[1]).join('') + droite;
  };
  const avecCle = (s: string) => s + String((10 - ([...s].reverse().reduce((n, c, i) => n + Number(c) * (i % 2 ? 1 : 3), 0) % 10)) % 10);

  it('un EAN-13, un EAN-8 : relus tels quels, tout premier chiffre compris', () => {
    expect(fiche.barresDe('5901234123457')?.bits).toBe('10100010110100111011001100100110111101001110101010110011011011001000010101110010011101000100101');
    let g = 7;
    const chiffres = (n: number) => Array.from({ length: n }, () => { g = (g * 1_103_515_245 + 12_345) % 2_147_483_648; return String(Math.floor((g / 2_147_483_648) * 10)); }).join('');
    for (let i = 0; i < 40; i++) for (const code of [avecCle(`${i % 10}${chiffres(11)}`), avecCle(chiffres(7))]) expect(lireEan(fiche.barresDe(code)?.bits ?? '')).toBe(code);
  });

  it('une clé fausse, une référence maison : en Code 128, et sa clé tombe juste', () => {
    const largeurs = (bits: string) => (bits.match(/1+|0+/g) as string[]).map((x) => x.length);
    // Les valeurs d'un Code 128 se relisent par la table des largeurs que le symbole lui-même donne : départ B, « POT-12 », clé, arrêt.
    for (const [code, valeurs] of [['POT-12', [104, 48, 47, 52, 13, 17, 18]], ['12345678', [105, 12, 34, 56, 78]]] as const) {
      const l = largeurs(fiche.barresDe(code)?.bits ?? ''), cle = valeurs.reduce((n, v, i) => n + v * (i || 1), 0) % 103;
      expect(l.length).toBe((valeurs.length + 1) * 6 + 7);
      expect(l.slice(-7)).toEqual([2, 3, 3, 1, 1, 1, 2]);
      for (let i = 0; i <= valeurs.length; i++) expect(l.slice(i * 6, i * 6 + 6).reduce((a, b) => a + b, 0)).toBe(11);
      // La clé, imprimée, est celle d'un autre symbole de même valeur.
      const temoin = largeurs(fiche.barresDe(String.fromCharCode(cle % 95 + 32))?.bits ?? '').slice(6, 12);
      if (cle < 95) expect(l.slice(valeurs.length * 6, valeurs.length * 6 + 6)).toEqual(temoin);
    }
    expect(fiche.barresDe('Café')).toBe(null);
  });

  it('la planche : une étiquette par page de rouleau, vingt-quatre par feuille', () => {
    const it0 = { id: 'b', label: 'Babouche <Nour>', code: '5901234123457', unitPrice: 50 };
    const compte = (html: string, mot: RegExp) => (html.match(mot) ?? []).length;
    const rouleau = fiche.etiquettesHtml([{ article: it0, combien: 3 }], 'rouleau'), a4 = fiche.etiquettesHtml([{ article: it0, combien: 30 }], 'a4');
    expect([compte(rouleau, /class="page"/g), compte(rouleau, /class="e"/g), compte(a4, /class="page"/g), compte(a4, /class="e"/g)]).toEqual([3, 3, 2, 30]);
    expect(rouleau).toContain('@page { size: 50mm 30mm; margin: 0; }');
    expect(rouleau).toContain('Babouche &lt;Nour></b><b class="p">59.500 DT</b>');
  });
});
