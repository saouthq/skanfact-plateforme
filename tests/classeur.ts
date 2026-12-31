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

// (1.390.513) Une petite image d'une seule couleur sur fond blanc : sa couleur dit ensuite quel article l'a reçue.
export function png([r, v, b]: [number, number, number], cote = 40): Buffer {
  const lignes = Buffer.concat(Array.from({ length: cote }, (_, y) => Buffer.concat([Buffer.from([0]), ...Array.from({ length: cote }, (_, x) => Buffer.from(Math.min(x, y, cote - 1 - x, cote - 1 - y) < 3 ? [255, 255, 255] : [r, v, b]))])));
  const bloc = (t: string, d: Buffer) => { const n = Buffer.alloc(4), c = Buffer.alloc(4), corps = Buffer.concat([Buffer.from(t, 'latin1'), d]); n.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(corps)); return Buffer.concat([n, corps, c]); };
  const tete = Buffer.alloc(13); tete.writeUInt32BE(cote, 0); tete.writeUInt32BE(cote, 4); tete.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloc('IHDR', tete), bloc('IDAT', zlib.deflateSync(lignes)), bloc('IEND', Buffer.alloc(0))]);
}

// Un classeur d'usine avec ses photos. `r` : la rangée (la première est 1) ; `de` : la part de cette rangée où la photo commence ; `haut` : les rangées
// qu'elle couvre. Posée sur la feuille d'une cellule à l'autre (Excel), d'une cellule avec sa taille (« une »), à une distance du haut (« absolue »), ou
// dans la cellule (« wps » : WPS Office). Chaque rangée fait soixante points de haut. `tests/donnees/classeurs/photos*` : les mêmes, écrits par de vrais logiciels.
export type PhotoDUsine = { r: number; image: Buffer; c?: number; de?: number; haut?: number; ext?: string; sorte?: 'deux' | 'une' | 'absolue' | 'wps' };
export function classeurAvecPhotos(rangees: (string | number | null)[][], photos: PhotoDUsine[], o: { fusions?: string[]; cachees?: number[]; devant?: [string, (string | number | null)[][]] } = {}): Buffer {
  const POINT = 12700, HAUT = 60 * POINT, rang = o.devant ? 2 : 1, page = `xl/worksheets/sheet${rang}.xml`;
  const f: Record<string, string | Buffer> = dezip(classeurDe([...(o.devant ? [o.devant] : []), ['PI', rangees]]));
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', dessinees = photos.filter((p) => p.sorte !== 'wps'), enCellule = photos.filter((p) => p.sorte === 'wps');
  const nomDe = (p: PhotoDUsine) => `image${photos.indexOf(p) + 1}.${p.ext ?? 'png'}`;
  const liensDe = (l: PhotoDUsine[]) => `<?xml version="1.0"?><Relationships>${l.map((p, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/image" Target="${p.sorte === 'wps' ? '' : '../'}media/${nomDe(p)}"/>`).join('')}</Relationships>`;
  for (const p of photos) f[`xl/media/${nomDe(p)}`] = p.image;
  const pic = (i: number, nom: string) => `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="${nom}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"/></xdr:spPr></xdr:pic>`;
  const coin = (n: string, c: number, y: number) => `<xdr:${n}><xdr:col>${c}</xdr:col><xdr:colOff>9525</xdr:colOff><xdr:row>${Math.floor(y + 1e-9)}</xdr:row><xdr:rowOff>${Math.round((y - Math.floor(y + 1e-9)) * HAUT)}</xdr:rowOff></xdr:${n}>`;
  const ancres = dessinees.map((p, i) => {
    const c = p.c ?? 1, y = p.r - 1 + (p.de ?? 0.05), h = p.haut ?? 0.9;
    if (p.sorte === 'une') return `<xdr:oneCellAnchor>${coin('from', c, y)}<xdr:ext cx="700000" cy="${Math.round(h * HAUT)}"/>${pic(i, `Image ${i + 1}`)}<xdr:clientData/></xdr:oneCellAnchor>`;
    if (p.sorte === 'absolue') return `<xdr:absoluteAnchor><xdr:pos x="700000" y="${Math.round(y * HAUT)}"/><xdr:ext cx="700000" cy="${Math.round(h * HAUT)}"/>${pic(i, `Image ${i + 1}`)}<xdr:clientData/></xdr:absoluteAnchor>`;
    return `<xdr:twoCellAnchor editAs="oneCell">${coin('from', c, y)}${coin('to', c, y + h)}${pic(i, `Image ${i + 1}`)}<xdr:clientData/></xdr:twoCellAnchor>`;
  });
  let t = String(f[page]).replace(/<row r="(\d+)">/g, (_, r) => `<row r="${r}" ht="60" customHeight="1"${o.cachees?.includes(Number(r)) ? ' hidden="1"' : ''}>`);
  // WPS range l'image dans une page à part, et la cellule la cite dans une formule.
  enCellule.forEach((p, i) => {
    const ref = `${'ABCDEFGHIJ'[p.c ?? 1]}${p.r}`, nom = `ID_0${i}F4`;
    t = t.replace(new RegExp(`(<row r="${p.r}"[^>]*>)([\\s\\S]*?)(</row>)`), (_, a: string, corps: string, z: string) => { const l = corps.split(/(?=<c r=)/).filter(Boolean), k = l.findIndex((x) => (/r="([A-Z])/.exec(x)?.[1] ?? '') > (ref[0] ?? '')); l.splice(k < 0 ? l.length : k, 0, `<c r="${ref}" t="str"><f>_xlfn.DISPIMG(&quot;${nom}&quot;,1)</f><v>=DISPIMG(&quot;${nom}&quot;,1)</v></c>`); return a + l.join('') + z; });
  });
  if (o.fusions?.length) t = t.replace('</sheetData>', `</sheetData><mergeCells count="${o.fusions.length}">${o.fusions.map((x) => `<mergeCell ref="${x}"/>`).join('')}</mergeCells>`);
  if (enCellule.length) {
    f['xl/cellimages.xml'] = `<?xml version="1.0"?><etc:cellImages xmlns:etc="http://www.wps.cn/officeDocument/2017/etCustomData">${enCellule.map((_, i) => `<etc:cellImage>${pic(i, `ID_0${i}F4`)}</etc:cellImage>`).join('')}</etc:cellImages>`;
    f['xl/_rels/cellimages.xml.rels'] = liensDe(enCellule);
  }
  if (dessinees.length) {
    t = t.replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>');
    f[`xl/worksheets/_rels/sheet${rang}.xml.rels`] = `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`;
    f['xl/drawings/drawing1.xml'] = `<?xml version="1.0"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing">${ancres.join('')}</xdr:wsDr>`;
    f['xl/drawings/_rels/drawing1.xml.rels'] = liensDe(dessinees);
  }
  f[page] = t;
  return zip(f);
}
