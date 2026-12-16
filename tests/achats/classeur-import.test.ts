// Le premier des deux systèmes qui lisent un classeur pour « Importer avec l'IA » (Skander, 15/12/2026 : « faire mieux que
// le transformer en texte » ; serveur/import/classeur.ts). Ce qui est garanti :
//   - tous les onglets se lisent, le masqué compris et dit masqué ; une ligne et une colonne masquées se disent ;
//   - chaque case garde son type : la date d'Excel (un nombre de jours) redevient une date, le nombre enregistré en binaire
//     se rend comme Excel le montre (« 9379.89 », jamais « 9379.8900000000003 » ni « 9379.9 »), au millime près ;
//   - une formule rend son résultat ; une formule sans résultat enregistré le dit, elle ne vaut pas zéro ;
//   - LibreOffice (.ods) et le texte (CSV en Windows-1252, au point-virgule) se lisent aussi ;
//   - l'ancien .xls n'est pas lu de travers : il part au second système (`secours`) ; un ZIP protégé se refuse ;
//   - une bombe (un fichier qui gonfle) s'arrête avant d'avoir rempli la mémoire.

import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ClasseurIllisible, grillePourIA, lireClasseur, nombreLisible } from '../../serveur/import/classeur.ts';
import { ouvrirZip, ZipIllisible } from '../../serveur/import/zip.ts';
import { zip } from '../classeur.ts';

const WB = `<?xml version="1.0"?><workbook xmlns:r="r"><workbookPr date1904="false"/><sheets>
  <sheet name="Achats 2026" sheetId="1" r:id="rId1"/><sheet name="Brouillon" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>`;
const RELS = `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`;
const SS = '<sst><si><t>Date</t></si><si><t>Fournisseur</t></si><si><t>TTC</t></si><si><t>STE GLOBAL QUINCAILLERIE</t></si><si><r><t>LE </t></r><r><t>GLACON</t></r><rPh><t>x</t></rPh></si><si><t>Total</t></si></sst>';
// Le style 1 est une date (format 14), le style 2 un nombre à deux décimales (format 4).
const STYLES = '<styleSheet><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="4"/></cellXfs></styleSheet>';
const FEUILLE1 = `<worksheet><cols><col min="4" max="4" hidden="1"/></cols><sheetData>
  <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
  <row r="3"><c r="A3" s="1"><v>46296</v></c><c r="B3" t="s"><v>3</v></c><c r="C3" s="2"><v>-267.58</v></c></row>
  <row r="4" hidden="1"><c r="A4" s="1"><v>46299</v></c><c r="B4" t="s"><v>4</v></c><c r="C4" s="2"><v>9379.8900000000003</v></c><c r="D4" t="inlineStr"><is><t>note &amp; rappel</t></is></c></row>
  <row r="5"><c r="B5" t="s"><v>5</v></c><c r="C5" s="2"><f>SUM(C3:C4)</f><v>9112.3100000000013</v></c></row>
  <row r="6"><c r="C6"><f>C5*2</f></c></row>
</sheetData><mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells></worksheet>`;
const FEUILLE2 = '<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>essai</v></c><c r="B1" t="b"><v>1</v></c></row></sheetData></worksheet>';
const xlsx = () => zip({ 'xl/workbook.xml': WB, 'xl/_rels/workbook.xml.rels': RELS, 'xl/sharedStrings.xml': SS, 'xl/styles.xml': STYLES,
  'xl/worksheets/sheet1.xml': FEUILLE1, 'xl/worksheets/sheet2.xml': FEUILLE2 });

describe('le classeur lu sur nos serveurs (le premier système)', () => {
  it('Excel : chaque onglet, chaque case avec son type ; dates, nombres au millime, formules, masqués et fusions', () => {
    const c = lireClasseur(xlsx());
    expect(c.format).toBe('xlsx');
    expect(c.onglets.map((o) => [o.nom, !!o.masque])).toEqual([['Achats 2026', false], ['Brouillon', true]]);
    const [a] = c.onglets;
    expect(a?.colonnesMasquees).toEqual(['D']);
    expect(a?.fusions).toEqual(['A1:B1']);
    expect(a?.lignes.map((l) => [l.numero, !!l.masquee])).toEqual([[1, false], [3, false], [4, true], [5, false], [6, false]]);
    const cases = Object.fromEntries((a?.lignes ?? []).flatMap((l) => l.cases.map((k) => [k.ref, k])));
    expect(cases.A3).toEqual({ ref: 'A3', type: 'date', valeur: '2026-10-01' });
    expect(cases.C3).toEqual({ ref: 'C3', type: 'nombre', valeur: '-267.58' });
    expect(cases.C4).toEqual({ ref: 'C4', type: 'nombre', valeur: '9379.89' });
    expect(cases.B4?.valeur).toBe('LE GLACON');
    expect(cases.D4).toEqual({ ref: 'D4', type: 'texte', valeur: 'note & rappel' });
    expect(cases.C5).toEqual({ ref: 'C5', type: 'nombre', valeur: '9112.31', formule: true });
    expect(cases.C6).toEqual({ ref: 'C6', type: 'nombre', valeur: '', formule: true, sansResultat: true });
    expect(c.onglets[1]?.lignes[0]?.cases).toEqual([{ ref: 'A1', type: 'texte', valeur: 'essai' }, { ref: 'B1', type: 'bool', valeur: 'vrai' }]);
    // La grille écrite pour l'IA dit tout cela, sans ambiguïté.
    const g = grillePourIA(c);
    expect(g).toContain('=== Onglet «Achats 2026» : 5 lignes non vides');
    expect(g).toContain('colonnes masquées : D');
    expect(g).toContain('4 (masquée) | A4 date 2026-10-04 | B4 texte «LE GLACON» | C4 nombre 9379.89');
    expect(g).toContain('C6 nombre(formule) (sans résultat)');
    expect(g).toContain('=== Onglet «Brouillon» (masqué)');
  });

  it('un nombre se rend comme Excel le montre, sans le bruit du binaire ni arrondi aux centimes', () => {
    expect(['9379.8900000000003', '0.1', '1234.567', '0.30000000000000004', '1e-7', '45000', '2.5E3'].map(nombreLisible))
      .toEqual(['9379.89', '0.1', '1234.567', '0.3', '0.0000001', '45000', '2500']);
    expect(nombreLisible('abc')).toBeNull();
  });

  it('LibreOffice (.ods) : les types, les lignes répétées, une ligne masquée', () => {
    const contenu = `<office:document-content><office:body><office:spreadsheet><table:table table:name="Fournisseurs">
      <table:table-column table:number-columns-repeated="2"/><table:table-column table:visibility="collapse"/>
      <table:table-row><table:table-cell office:value-type="string"><text:p>Nom</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Depuis</text:p></table:table-cell></table:table-row>
      <table:table-row table:visibility="collapse"><table:table-cell office:value-type="string"><text:p>Ben Ali &amp; fils</text:p></table:table-cell><table:table-cell office:value-type="date" office:date-value="2025-03-04T00:00:00"/><table:table-cell office:value-type="float" office:value="12.5"/></table:table-row>
      <table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="1024"/></table:table-row>
    </table:table></office:spreadsheet></office:body></office:document-content>`;
    const c = lireClasseur(zip({ 'mimetype': 'application/vnd.oasis.opendocument.spreadsheet', 'content.xml': contenu }));
    expect(c.format).toBe('ods');
    const [o] = c.onglets;
    expect(o?.nom).toBe('Fournisseurs');
    expect(o?.colonnesMasquees).toEqual(['C']);
    expect(o?.lignes).toHaveLength(2);
    expect(o?.lignes[1]).toEqual({ numero: 2, masquee: true, cases: [{ ref: 'A2', type: 'texte', valeur: 'Ben Ali & fils' }, { ref: 'B2', type: 'date', valeur: '2025-03-04' }, { ref: 'C2', type: 'nombre', valeur: '12.5' }] });
  });

  it('le texte : un CSV d\'Excel sous Windows (Windows-1252, point-virgule, guillemets) se lit sans « H�tel »', () => {
    const csv = Buffer.from('Fournisseur;Montant\r\n"Hôtel ""Le Port""";1 200,500\r\nSarl Él Amen;45\r\n', 'latin1');
    const c = lireClasseur(csv);
    expect(c.format).toBe('csv');
    expect(c.onglets[0]?.lignes.map((l) => l.cases.map((k) => k.valeur))).toEqual([['Fournisseur', 'Montant'], ['Hôtel "Le Port"', '1 200,500'], ['Sarl Él Amen', '45']]);
  });

  it('l\'ancien .xls part au second système ; un ZIP protégé par un mot de passe se refuse ; une image n\'est pas un texte', () => {
    const essai = (b: Buffer) => { try { lireClasseur(b); return 'lu'; } catch (e) { return e instanceof ClasseurIllisible ? `${e.secours ? 'secours' : 'refus'} : ${e.message}` : 'autre'; } };
    expect(essai(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]))).toBe('secours : c\'est un classeur Excel de l\'ancien format (.xls)');
    const protege = zip({ 'xl/workbook.xml': WB });
    protege.writeUInt16LE(1, protege.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 8);
    expect(essai(protege)).toBe('refus : il est protégé par un mot de passe');
    expect(essai(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]))).toBe('refus : ce n\'est ni un classeur ni un texte');
  });

  it('une bombe (un fichier qui gonfle mille fois) s\'arrête à sa borne, sans remplir la mémoire', () => {
    const bombe = zip({ 'xl/workbook.xml': Buffer.alloc(8 * 1_048_576, 0x41) });
    expect(() => ouvrirZip(bombe, { entrees: 10, parFichier: 1_048_576, total: 2_000_000 })).toThrow(ZipIllisible);
    // Le ZIP qui ment sur sa taille (annonce 10 octets, en contient 8 Mo) s'arrête à la taille annoncée.
    const menteur = Buffer.from(bombe);
    const central = menteur.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    menteur.writeUInt32LE(10, central + 24);
    const [e] = ouvrirZip(menteur, { entrees: 10, parFichier: 1_048_576, total: 2_000_000 });
    expect(() => e?.lire()).toThrow(/plus gros qu'annoncé/);
    expect(zlib.inflateRawSync(zlib.deflateRawSync(Buffer.from('ok'))).toString()).toBe('ok');
  });
});
