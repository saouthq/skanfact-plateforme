// Des classeurs Excel d'essai (briques 39 et 85) : une archive ZIP (entrées compressées, comme Excel les
// écrit) de XML ; une feuille dont les textes sont dans la table partagée, les nombres dans leurs cellules.
// Partagé par les tests du Cabinet (une balance) et de l'entreprise (des clients).

import zlib from 'node:zlib';

export function zip(fichiers: Record<string, string | Buffer>) {
  const locaux: Buffer[] = [];
  const centraux: Buffer[] = [];
  let decalage = 0;
  for (const [nom, texte] of Object.entries(fichiers)) {
    const brut = typeof texte === 'string' ? Buffer.from(texte, 'utf8') : texte;
    const comprime = zlib.deflateRawSync(brut);
    const n = Buffer.from(nom, 'utf8');
    const crc = zlib.crc32(brut);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(comprime.length, 18); l.writeUInt32LE(brut.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comprime.length, 20); c.writeUInt32LE(brut.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(decalage, 42);
    locaux.push(l, n, comprime);
    centraux.push(c, n);
    decalage += 30 + n.length + comprime.length;
  }
  const cd = Buffer.concat(centraux);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(centraux.length / 2, 8); fin.writeUInt16LE(centraux.length / 2, 10);
  fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, cd, fin]);
}
// Une feuille : les textes dans la table partagée (comme Excel), les nombres dans leurs cellules.
export const classeur = (rangees: (string | number | null)[][]) => classeurDe([['Balance', rangees]]);
// Un classeur à plusieurs feuilles, nommées (1.390.442) : la liste de colisage devant la facture.
export function classeurDe(feuilles: [string, (string | number | null)[][]][]) {
  const partages: string[] = [];
  const cellule = (v: string | number | null, ref: string) => {
    if (v === null) return '';
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    partages.push(v);
    return `<c r="${ref}" t="s"><v>${partages.length - 1}</v></c>`;
  };
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pages = feuilles.map(([, rangees]) => `<?xml version="1.0"?><worksheet xmlns="${ns}"><sheetData>${rangees.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cellule(v, `${'ABCDEFGHIJ'[j]}${i + 1}`)).join('')}</row>`).join('')}</sheetData></worksheet>`);
  return zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${feuilles.map(([nom], i) => `<sheet name="${nom}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    'xl/sharedStrings.xml': `<?xml version="1.0"?><sst xmlns="${ns}">${partages.map((t) => `<si><t>${t}</t></si>`).join('')}</sst>`,
    ...Object.fromEntries(pages.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x])),
  });
}
// (1.390.495) Ce que contient une archive : le classeur qu'un écran vient d'écrire se relit, et se remplit comme un tableur le ferait.
export function dezip(o: Buffer): Record<string, string> {
  const fin = o.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const fichiers: Record<string, string> = {};
  for (let i = o.readUInt32LE(fin + 16), n = o.readUInt16LE(fin + 10); n > 0; n--) {
    const taille = o.readUInt32LE(i + 20), nom = o.readUInt16LE(i + 28), ou = o.readUInt32LE(i + 42), methode = o.readUInt16LE(i + 10);
    const debut = ou + 30 + o.readUInt16LE(ou + 26) + o.readUInt16LE(ou + 28), brut = o.subarray(debut, debut + taille);
    fichiers[o.subarray(i + 46, i + 46 + nom).toString('utf8')] = (methode ? zlib.inflateRawSync(brut) : brut).toString('utf8');
    i += 46 + nom + o.readUInt16LE(i + 30) + o.readUInt16LE(i + 32);
  }
  return fichiers;
}
// Un classeur, ses rangées écrites sous la première : une case garde le style de sa colonne, un nombre y est un nombre.
export function remplirClasseur(o: Buffer, rangees: (string | number | null)[][]) {
  const f = dezip(o), page = 'xl/worksheets/sheet1.xml', feuille = f[page] ?? '';
  const styles = [...feuille.matchAll(/<col min="\d+" max="\d+" width="[\d.]+"(?: style="(\d+)")?/g)].map((m) => m[1]);
  const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const lignes = rangees.map((r, k) => `<row r="${k + 2}">${r.map((v, i) => { const s = styles[i] ? ` s="${styles[i]}"` : '', ref = `${String.fromCharCode(65 + i)}${k + 2}`;
    return v === null ? '' : typeof v === 'number' ? `<c r="${ref}"${s}><v>${v}</v></c>` : `<c r="${ref}"${s} t="inlineStr"><is><t>${xml(v)}</t></is></c>`; }).join('')}</row>`).join('');
  return zip({ ...f, [page]: feuille.replace('</sheetData>', `${lignes}</sheetData>`) });
}
