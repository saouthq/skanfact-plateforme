// Un classeur (.xlsx) fait dans le navigateur (1.390.477), pur : des feuilles nommées, des titres en gras qui restent en vue, des montants qui sont des nombres
// (« 0,000 »), des jours qui sont des dates. Un .xlsx est une archive ZIP de XML ; rien n'y est compressé, rien ne part ailleurs, aucune bibliothèque.
export type Cellule = string | number | null | { jour: string } | { montant: string };
export type Feuille = { nom: string; colonnes: { titre: string; large: number }[]; lignes: Cellule[][] };

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const sain = (t: string) => [...t].filter((c) => c === '\t' || c === '\n' || c.charCodeAt(0) >= 32).join('').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colonne = (n: number): string => (n < 26 ? String.fromCharCode(65 + n) : colonne(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));
// Un jour de calendrier, tel qu'un tableur le compte : depuis le 30/12/1899.
const rangDuJour = (j: string) => Math.round((Date.UTC(Number(j.slice(0, 4)), Number(j.slice(5, 7)) - 1, Number(j.slice(8, 10))) - Date.UTC(1899, 11, 30)) / 86_400_000);
// 1 : un titre ; 2 : un montant à trois décimales ; 3 : une date, jour/mois/année quel que soit le pays du tableur ; 4 : le titre d'une colonne de nombres, à droite.
function cellule(v: Cellule, ref: string, titre: 0 | 1 | 4 = 0): string {
  if (v === null || v === '') return '';
  if (typeof v === 'string') return `<c r="${ref}" t="inlineStr"${titre ? ` s="${titre}"` : ''}><is><t xml:space="preserve">${sain(v)}</t></is></c>`;
  if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
  return 'jour' in v ? `<c r="${ref}" s="3"><v>${rangDuJour(v.jour)}</v></c>` : `<c r="${ref}" s="2"><v>${v.montant}</v></c>`;
}
// Le nom d'une feuille : trente et un caractères, sans ce qu'un tableur refuse.
const nomDeFeuille = (t: string) => sain(t.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31));

// Une colonne de montants ou de nombres : son titre se range à droite, au-dessus d'eux. Un jour, lui, se range à gauche, comme un mot.
const aDroite = (f: Feuille, n: number) => f.lignes.some((l) => { const v = l[n] ?? null; return typeof v === 'number' || (v !== null && typeof v === 'object' && 'montant' in v); });
export function fichiersDuClasseur(feuilles: readonly Feuille[]): { chemin: string; texte: string }[] {
  const P = 'http://schemas.openxmlformats.org/package/2006', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const type = (s: string) => `application/vnd.openxmlformats-officedocument.spreadsheetml.${s}+xml`;
  return [
    { chemin: '[Content_Types].xml', texte: `${XML}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type('sheet.main')}"/><Override PartName="/xl/styles.xml" ContentType="${type('styles')}"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type('worksheet')}"/>`).join('')}</Types>` },
    { chemin: '_rels/.rels', texte: `${XML}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { chemin: 'xl/workbook.xml', texte: `${XML}<workbook xmlns="${M}" xmlns:r="${O}"><sheets>${feuilles.map((f, i) => `<sheet name="${nomDeFeuille(f.nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { chemin: 'xl/_rels/workbook.xml.rels', texte: `${XML}<Relationships xmlns="${P}/relationships">${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${O}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${feuilles.length + 1}" Type="${O}/styles" Target="styles.xml"/></Relationships>` },
    { chemin: 'xl/styles.xml', texte: `${XML}<styleSheet xmlns="${M}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.000"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf><xf xfId="0" fontId="1" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...feuilles.map((f, i) => ({ chemin: `xl/worksheets/sheet${i + 1}.xml`, texte: `${XML}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${f.colonnes.map((c, n) => `<col min="${n + 1}" max="${n + 1}" width="${c.large}" customWidth="1"/>`).join('')}</cols><sheetData>${[f.colonnes.map((c): Cellule => c.titre), ...f.lignes].map((l, r) => `<row r="${r + 1}">${l.map((v, n) => cellule(v, `${colonne(n)}${r + 1}`, r ? 0 : aDroite(f, n) ? 4 : 1)).join('')}</row>`).join('')}</sheetData><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>` })),
  ];
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (o: Uint8Array) => { let c = 0xffffffff; for (const b of o) c = (TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// Une archive sans compression : chaque fichier tel quel, puis le répertoire.
export function archive(fichiers: readonly { chemin: string; texte: string }[]): Uint8Array {
  const enc = new TextEncoder(), morceaux: Uint8Array[] = [], repertoire: Uint8Array[] = [];
  let ici = 0;
  const entete = (n: number, champs: [number, 2 | 4, number][]) => { const v = new DataView(new ArrayBuffer(n)); for (const [o, t, x] of champs) if (t === 2) v.setUint16(o, x, true); else v.setUint32(o, x, true); return new Uint8Array(v.buffer); };
  for (const f of fichiers) {
    const nom = enc.encode(f.chemin), corps = enc.encode(f.texte), crc = crc32(corps), t = corps.length;
    // 0x0800 : les noms sont en UTF-8. La date (1980) ne dit rien d'ici : le même contenu fait le même fichier.
    morceaux.push(entete(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x0800], [12, 2, 33], [14, 4, crc], [18, 4, t], [22, 4, t], [26, 2, nom.length]]), nom, corps);
    repertoire.push(entete(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [14, 2, 33], [16, 4, crc], [20, 4, t], [24, 4, t], [28, 2, nom.length], [42, 4, ici]]), nom);
    ici += 30 + nom.length + t;
  }
  const taille = repertoire.reduce((s, x) => s + x.length, 0);
  const tout = [...morceaux, ...repertoire, entete(22, [[0, 4, 0x06054b50], [8, 2, fichiers.length], [10, 2, fichiers.length], [12, 4, taille], [16, 4, ici]])];
  const rendu = new Uint8Array(tout.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of tout) { rendu.set(x, o); o += x.length; }
  return rendu;
}
export const classeur = (feuilles: readonly Feuille[]): Uint8Array => archive(fichiersDuClasseur(feuilles));
