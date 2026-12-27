// (1.390.443) L'ancien Excel (.xls), LibreOffice (.ods) : ils se lisent, et donnent ce que donne le même classeur en .xlsx. Les usines envoient
// presque toujours leur facture en .xls, et les banques leur relevé ; l'écran demandait de l'enregistrer autrement.
// `tests/donnees/classeurs/facture.*` : une facture inventée, enregistrée trois fois par LibreOffice (un vrai logiciel, pas notre écriture). Ce
// qu'il n'écrit pas (un texte calculé, un graphique, un mot de passe) se fabrique ici, enregistrement par enregistrement.

import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { zip } from '../classeur.ts';
import { ecranDeLaPlateforme } from './v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
type Lu = { ok: boolean; texte?: string; motif?: string; feuilles?: string[] };
type Lecteur = { lire: (octets: Uint8Array, nom: string, feuille?: number) => Promise<Lu> };
const compta = ecranDeLaPlateforme('compta.js') as unknown as { rangeesDeTexte: (t: string) => (string[] & { no: number })[] };
let lire: Lecteur['lire'];
beforeAll(() => {
  const w = { SkanCompta: compta } as { SkanCompta: unknown; SkanTableur?: Lecteur };
  (new Function('window', fs.readFileSync(path.join(RACINE, 'web/public/plateforme/tableur.js'), 'utf8')) as (x: unknown) => void)(w);
  lire = (w.SkanTableur as Lecteur).lire;
});
const donnee = (nom: string) => new Uint8Array(fs.readFileSync(path.join(RACINE, 'tests/donnees/classeurs', nom)));

// ── Un .xls écrit à la main : ses enregistrements, dans le petit disque qui les porte ──
const enr = (type: number, ...corps: (Buffer | number[])[]) => { const c = Buffer.concat(corps.map((x) => Buffer.from(x as number[]))), t = Buffer.alloc(4); t.writeUInt16LE(type, 0); t.writeUInt16LE(c.length, 2); return Buffer.concat([t, c]); };
const u16 = (...n: number[]) => Buffer.concat(n.map((x) => { const b = Buffer.alloc(2); b.writeUInt16LE(x); return b; }));
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const f64 = (n: number) => { const b = Buffer.alloc(8); b.writeDoubleLE(n); return b; };
const court = (s: string) => Buffer.concat([Buffer.from([0]), Buffer.from(s, 'latin1')]);
const large = (s: string) => Buffer.concat([Buffer.from([1]), Buffer.from(s, 'utf16le')]);
const BOF = (sorte: number) => enr(0x809, u16(0x600, sorte, 0, 0), u32(0), u32(6)), EOF = enr(0x0a);
const classeur = (globaux: Buffer[], feuilles: { nom: string; sorte?: number; corps: Buffer[] }[]) => {
  const pages = feuilles.map((f) => Buffer.concat([BOF(0x10), ...f.corps, EOF]));
  const table = (ous: number[]) => feuilles.map((f, i) => enr(0x85, u32(ous[i] ?? 0), [0, f.sorte ?? 0, f.nom.length], court(f.nom)));
  const tete = (ous: number[]) => Buffer.concat([BOF(5), ...globaux, ...table(ous), EOF]);
  let p = tete([]).length;
  const ous = pages.map((x) => { const ici = p; p += x.length; return ici; });
  return Buffer.concat([tete(ous), ...pages]);
};
// Le disque : l'en-tête, la table des secteurs, le répertoire, puis l'entrée (au-delà de 4 096 octets, elle a ses propres secteurs).
const disque = (nom: string, flux: Buffer) => {
  const plein = Buffer.concat([flux, Buffer.alloc(Math.max(4096, Math.ceil(flux.length / 512) * 512) - flux.length)]), n = plein.length / 512;
  const tete = Buffer.alloc(512, 0xff);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(tete); tete.fill(0, 8, 24);
  u16(0x3e, 3, 0xfffe, 9, 6).copy(tete, 24); tete.fill(0, 34, 44);
  u32(1).copy(tete, 44); u32(1).copy(tete, 48); u32(0).copy(tete, 52); u32(4096).copy(tete, 56); u32(0xfffffffe).copy(tete, 60); u32(0).copy(tete, 64); u32(0xfffffffe).copy(tete, 68); u32(0).copy(tete, 72); u32(0).copy(tete, 76);
  const fat = Buffer.alloc(512, 0xff);
  u32(0xfffffffd).copy(fat, 0); u32(0xfffffffe).copy(fat, 4);
  for (let i = 0; i < n; i++) u32(i === n - 1 ? 0xfffffffe : i + 3).copy(fat, (i + 2) * 4);
  const entree = (x: string, type: number, debut: number, long: number) => { const b = Buffer.alloc(128); b.write(x, 0, 'utf16le'); u16((x.length + 1) * 2).copy(b, 64); b[66] = type; b.fill(0xff, 68, 80); u32(debut).copy(b, 116); u32(long).copy(b, 120); return b; };
  return new Uint8Array(Buffer.concat([tete, fat, entree('Root Entry', 5, 0xfffffffe, 0), entree(nom, 2, 2, plein.length), Buffer.alloc(256), plein]));
};
// Les rangées à leur place dans le tableur : une rangée vide y reste vide.
const placees = (texte = '') => { const l: string[][] = []; for (const r of compta.rangeesDeTexte(texte)) { while (l.length < r.no - 1) l.push([]); l.push([...r]); } return l; };
const rangees = async (octets: Uint8Array, nom = 'essai.xls', feuille = 0) => { const r = await lire(octets, nom, feuille); expect(r.motif).toBeUndefined(); return placees(r.texte); };

describe('un classeur d\'un autre format se lit comme un .xlsx', () => {
  it('la même facture, en .xls, en .ods et en .xlsx, donne le même texte, feuille par feuille', async () => {
    for (const feuille of [0, 1]) {
      const [xlsx, xls, ods] = await Promise.all(['xlsx', 'xls', 'ods'].map((e) => lire(donnee(`facture.${e}`), `facture.${e}`, feuille)));
      expect([xls?.ok, xls?.feuilles, ods?.feuilles]).toEqual([true, ['Packing list', 'Facture & prix'], ['Packing list', 'Facture & prix']]);
      expect(xls?.texte).toBe(xlsx?.texte);
      expect(ods?.texte).toBe(xlsx?.texte);
    }
    const l = await rangees(donnee('facture.xls'), 'facture.xls', 1);
    // Une date reste un jour, une rangée vide garde son numéro, un prix ses quatre décimales, un total calculé son résultat.
    expect(l[1]).toEqual(['Invoice No.', 'CI-2026-118', '', 'Date', '30/11/2026']);
    expect(l[7]?.slice(0, 6)).toEqual(['SR-1003', '水泵总成 Water pump assembly n° 3, emballage carton individuel', '19', '0.7525', '14.3', '0.07']);
    expect(l[125]).toEqual(['TOTAL', '', '', '', '407526.95']);
    expect(l[129]?.at(-1)).toBe('-1234567.891');
    expect(l.length).toBe(130);
  });

  it('ce que le vieil Excel range autrement : un texte coupé en deux, des nombres courts, un texte calculé, un graphique, une date de Mac', async () => {
    // « Poulie d'alternateur 水泵 », coupé après « Pou » : la suite redit la taille de ses lettres. Le second porte sa mise en forme (deux coupures) à sauter.
    const table = [enr(0xfc, u32(9), u32(3), u16(24), court('Pou')), enr(0x3c, large('lie d\'alternateur 水泵总')), enr(0x3c, u16(4), [8], u16(2), Buffer.from('gras'), Buffer.alloc(3)), enr(0x3c, Buffer.alloc(5), u16(3), court('fin'))];
    const xf = (id: number) => enr(0xe0, u16(0, id)), cell = (r: number, c: number, x = 0) => u16(r, c, x);
    const feuille = [
      enr(0xfd, cell(0, 0), u32(0)), enr(0xfd, cell(0, 1), u32(1)), enr(0xfd, cell(0, 2), u32(2)),
      enr(0xbd, u16(1, 0), u16(0), u32((1250 << 2) | 2), u16(0), u32((1250 << 2) | 3), u16(0), u32(((-7 << 2) | 2) >>> 0), u16(2)),
      enr(0x27e, cell(1, 3), f64(0.5).subarray(4)),
      // Un graphique posé là : ses propres nombres ne sont pas ceux de la feuille.
      BOF(0x20), enr(0x203, cell(1, 4), f64(999)), EOF,
      enr(6, cell(2, 0), [0, 0, 0, 0, 0, 0, 0xff, 0xff], u16(0), u32(0), u16(0)), enr(0x4bc, Buffer.alloc(10)), enr(0x207, u16(5), court('lot 7')),
      enr(6, cell(2, 1), [1, 0, 1, 0, 0, 0, 0xff, 0xff], u16(0), u32(0), u16(0)), enr(6, cell(2, 2), [2, 0, 7, 0, 0, 0, 0xff, 0xff], u16(0), u32(0), u16(0)), enr(6, cell(2, 3), f64(12.345), u16(0), u32(0), u16(0)),
      enr(0x205, cell(2, 4), [1, 0]), enr(0x205, cell(2, 5), [7, 1]), enr(0x204, cell(2, 6), u16(2), large('é水')),
      enr(0x203, cell(3, 0, 1), f64(0)), enr(0x203, cell(3, 1, 2), f64(365.75)), enr(0x203, cell(3, 28), f64(3)),
    ];
    const octets = disque('Workbook', classeur([enr(0x22, u16(1)), enr(0x41e, u16(170, 10), court('dd/mm/yyyy')), xf(0), xf(14), xf(170), ...table],
      [{ nom: 'Graphique', sorte: 2, corps: [enr(0x203, cell(0, 0), f64(5))] }, { nom: 'Prix', corps: feuille }]));
    const l = await rangees(octets);
    expect(l[0]).toEqual(['Poulie d\'alternateur 水泵总', 'gras', 'fin']);
    expect(l[1]).toEqual(['1250', '12.5', '-7', '0.5']);
    expect(l[2]).toEqual(['lot 7', 'VRAI', '', '12.345', 'VRAI', '', 'é水']);
    expect([l[3]?.slice(0, 2), l[3]?.length, l[3]?.[28]]).toEqual([['01/01/1904', '31/12/1904'], 29, '3']);
    expect((await lire(octets, 'x.xls')).feuilles).toEqual(['Prix']);
  });

  it('LibreOffice : une rangée répétée, des cases répétées, une note, un texte de deux paragraphes', async () => {
    const c = (att: string, corps = '') => `<table:table-cell ${att}>${corps}</table:table-cell>`, p = (t: string) => `<text:p>${t}</text:p>`;
    const page = `<office:document-content><table:table table:name="L&apos;été"><table:table-column/><table:table-header-rows><table:table-row>${c('office:value-type="string"', `<office:annotation>${p('une note')}</office:annotation>${p('Réf<text:s text:c="2"/>&amp; <text:span>nom</text:span>')}`)}</table:table-row></table:table-header-rows>`
      + `<table:table-row table:number-rows-repeated="2">${c('table:number-columns-repeated="2" office:value-type="float" office:value="7.5"', p('7,50'))}<table:table-cell table:number-columns-repeated="3"/>${c('office:value-type="date" office:date-value="2026-12-26T10:00:00"', p('26 déc.'))}</table:table-row><table:table-row>${c('office:value-type="string"', p('deux') + p('lignes'))}</table:table-row>`
      + `<table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="1024"/></table:table-row></table:table></office:document-content>`;
    const r = await lire(new Uint8Array(zip({ 'content.xml': page })), 'clients.ods');
    expect(r.feuilles).toEqual(['L\'été']);
    expect(placees(r.texte)).toEqual([['Réf  & nom'], ['7.5', '7.5', '', '', '', '26/12/2026'], ['7.5', '7.5', '', '', '', '26/12/2026'], ['deux lignes']]);
    // Les deux paragraphes tiennent sur une ligne dans un libellé ; une adresse, une description les garde.
    expect(r.texte).toContain('"deux\nlignes"');
  });

  it('un mot de passe, un Excel d\'avant 1997, un fichier abîmé, un XML : chacun se refuse avec le geste qui marche', async () => {
    const motif = async (octets: Uint8Array, nom: string) => { const r = await lire(octets, nom); expect(r.ok).toBe(false); return r.motif ?? ''; };
    const secret = /^« secret\.xlsx? » est protégé par un mot de passe : ouvre-le dans Excel, retire le mot de passe/;
    expect(await motif(disque('Workbook', classeur([enr(0x2f, u16(1))], [{ nom: 'Prix', corps: [] }])), 'secret.xls')).toMatch(secret);
    expect(await motif(disque('EncryptedPackage', Buffer.alloc(5000, 9)), 'secret.xlsx')).toMatch(secret);
    const ancien = /^« vieux\.xls » est un classeur Excel de l'ancien format \(\.xls\)\. Dans Excel : Fichier → Enregistrer sous…/;
    expect(await motif(disque('Book', Buffer.alloc(5000, 1)), 'vieux.xls')).toMatch(ancien);
    expect(await motif(disque('Workbook', enr(0x809, u16(0x500, 5, 0, 0))), 'vieux.xls')).toMatch(ancien);
    expect(await motif(donnee('facture.xls').slice(0, 9000), 'vieux.xls')).toMatch(ancien);
    // Une table des secteurs qui boucle sur elle-même ne fait pas tourner l'écran sans fin.
    const boucle = donnee('facture.xls'), v = new DataView(boucle.buffer);
    v.setUint32(68, 0, true); v.setUint32(72, 0xffffffff, true);
    for (let i = 0; i < 128; i++) v.setUint32(512 + i * 4, 0, true);
    const t0 = performance.now();
    expect((await lire(boucle, 'vieux.xls')).ok).toBe(false);
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(await motif(new Uint8Array(Buffer.from('<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"/>')), 'export.xls'))
      .toMatch(/^« export\.xls » ne se lit pas tel quel\. Ouvre-le dans Excel, puis Fichier → Enregistrer sous…/);
    // Un CSV se lit comme avant, et un .xls qui n'est qu'un texte aussi.
    expect(await rangees(new Uint8Array(Buffer.from('Nom;Prix\nVis;2,5\n')), 'liste.xls')).toEqual([['Nom', 'Prix'], ['Vis', '2,5']]);
  });

  it('partout où un tableur s\'ouvre, tous les formats lus se choisissent', () => {
    const ou = ['plateforme/pont.js', 'plateforme/pont-cabinet.js', 'v10/app.js', 'v10/lignes-achat.js'];
    const listes = ou.flatMap((f) => [...lireEcran(f).matchAll(/'([^'\n]*\.xlsx[^'\n]*)'/g)].map((m) => (m[1] ?? '').split(',')).filter((l) => l.length > 2 && l.every((x) => /^(\.\w+|\w+\/[\w*+-]+)$/.test(x))));
    expect(listes.length).toBe(7);
    for (const l of listes) expect(['.xlsx', '.xlsm', '.xls', '.ods', '.csv'].filter((x) => !l.includes(x)), l.join(',')).toEqual([]);
  });
});
