// (1.390.513) Les photos d'un classeur d'usine, rangée par rangée (docs/catalogue.md, « Les photos du fichier de l'usine »).
// `tests/donnees/classeurs/photos*` : la même liste inventée, écrite par de vrais logiciels (LibreOffice en .xlsx et en .xls, openpyxl, et XlsxWriter pour
// l'image mise dans la cellule par Excel 365). Ses images sont des carrés d'une couleur : la couleur du centre dit laquelle est tombée sur quelle rangée.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { classeurAvecPhotos, classeurDe, png, zip, type PhotoDUsine } from '../classeur.ts';
import { ecranDeLaPlateforme } from './v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
type Photo = { type: string; nom: string; octets: () => Promise<Uint8Array> };
type Lecteur = { tropLourd: (f: { name: string; size: number }, quoi: string) => string; lire: (o: Uint8Array, nom: string, feuille?: number) => Promise<{ ok: boolean; texte?: string }>; photos: (o: Uint8Array, feuille?: number) => Promise<Map<number, Photo>> };
let T: Lecteur;
beforeAll(() => {
  const w = { SkanCompta: ecranDeLaPlateforme('compta.js') } as { SkanCompta: unknown; SkanTableur?: Lecteur };
  (new Function('window', fs.readFileSync(path.join(RACINE, 'web/public/plateforme/tableur.js'), 'utf8')) as (x: unknown) => void)(w);
  T = w.SkanTableur as Lecteur;
});
const donnee = (nom: string) => new Uint8Array(fs.readFileSync(path.join(RACINE, 'tests/donnees/classeurs', nom)));

const ROUGE = [200, 60, 50] as [number, number, number], VERT = [40, 150, 110] as [number, number, number], BLEU = [50, 90, 190] as [number, number, number], JAUNE = [230, 180, 40] as [number, number, number];
const NOMS: Record<string, string> = { '200,60,50': 'rouge', '40,150,110': 'vert', '50,90,190': 'bleu', '230,180,40': 'jaune', '30,30,30': 'logo' };
const couleur = (o: Uint8Array) => {
  const b = Buffer.from(o), l = b.readUInt32BE(16), h = b.readUInt32BE(20), d: Buffer[] = [];
  for (let p = 8; p < b.length; p += 12 + b.readUInt32BE(p)) if (b.toString('latin1', p + 4, p + 8) === 'IDAT') d.push(b.subarray(p + 8, p + 8 + b.readUInt32BE(p)));
  const z = zlib.inflateSync(Buffer.concat(d)), i = (1 + l * 3) * (h >> 1) + 1 + (l >> 1) * 3;
  return NOMS[[...z.subarray(i, i + 3)].join(',')] ?? [...z.subarray(i, i + 3)].join(',');
};
const lues = async (o: Uint8Array | Buffer, feuille = 0) => Object.fromEntries(await Promise.all([...await T.photos(new Uint8Array(o), feuille)].map(async ([r, x]) => [r, couleur(await x.octets())] as const)));

const LISTE: (string | number | null)[][] = [['Item No', null, 'Description', 'Qty', 'Price'], ['LN-1', null, 'Lanterne', 300, 9.5], ['PT-4', null, 'Pot en terre', 500, 2.2], ['MR-7', null, 'Miroir', 100, 12], ['PL-2', null, 'Plateau cuivre', 60, 7], ['TP-9', null, 'Tapis', 20, 31]];
const classeur = (photos: PhotoDUsine[], o?: Parameters<typeof classeurAvecPhotos>[2]) => classeurAvecPhotos(LISTE, photos, o);

describe('Les photos d\'un classeur d\'usine (1.390.513)', () => {
  it('Excel, LibreOffice, un ancien .xls : les mêmes photos sur les mêmes rangées', async () => {
    const attendu = { 1: 'logo', 3: 'rouge', 4: 'vert', 5: 'bleu', 6: 'jaune', 7: 'jaune' };
    expect({ xlsx: await lues(donnee('photos.xlsx')), xls: await lues(donnee('photos.xls')), openpyxl: await lues(donnee('photos-openpyxl.xlsx')) }).toEqual({ xlsx: attendu, xls: attendu, openpyxl: attendu });
    // La rangée d'une photo est celle que porte la ligne lue dans le texte.
    const texte = (await T.lire(donnee('photos.xls'), 'pi.xls')).texte ?? '';
    expect(texte.split('\n').map((l) => l.split(';')[0]).slice(2, 7)).toEqual(['LN-1', 'PT-4', 'MR-7', 'PL-2', 'PL-3']);
  });

  it('une image mise dans la cellule se lit, et ce que le logiciel y écrit à sa place n\'est pas un texte', async () => {
    expect(await lues(donnee('photos-365.xlsx'))).toEqual({ 3: 'rouge', 4: 'vert', 5: 'rouge' });
    const wps = classeur([{ r: 2, image: png(ROUGE), sorte: 'wps' }, { r: 3, image: png(VERT), sorte: 'wps' }, { r: 5, image: png(BLEU) }]);
    expect(await lues(wps)).toEqual({ 2: 'rouge', 3: 'vert', 5: 'bleu' });
    const textes = [(await T.lire(donnee('photos-365.xlsx'), 'a.xlsx')).texte ?? '', (await T.lire(new Uint8Array(wps), 'b.xlsx')).texte ?? ''];
    expect(textes.map((t) => [/VALUE|DISPIMG/.test(t), t.includes('Lanterne')])).toEqual([[false, true], [false, true]]);
  });

  it('une photo est celle de la rangée qu\'elle couvre le plus, de quelque façon qu\'elle soit posée', async () => {
    // Où elle commence dans la rangée 3, et combien de rangées elle couvre ; la rangée où on l'attend (à égalité, la première).
    const cas: [number, number, number][] = [[0.05, 0.9, 3], [0.05, 1.4, 3], [0.4, 0.9, 3], [0.55, 0.9, 3], [0.65, 0.9, 4], [0.9, 1, 4], [0, 3, 3], [0.7, 2, 4]];
    const rates: string[] = [];
    for (const sorte of ['deux', 'une', 'absolue'] as const) for (const [de, haut, ou] of cas) {
      const la = Object.keys(await lues(classeur([{ r: 3, de, haut, sorte, image: png(ROUGE) }])));
      if (la.join() !== String(ou)) rates.push(`${sorte} ${de} ${haut} : ${la.join() || 'nulle part'} au lieu de ${ou}`);
    }
    expect(rates).toEqual([]);
    // Une rangée cachée entre deux ne prend pas la photo de celle du dessus.
    expect(await lues(classeur([{ r: 3, de: 0.3, haut: 2, image: png(VERT) }], { cachees: [4] }))).toEqual({ 3: 'vert' });
  });

  it('des cellules fusionnées donnent leur photo à toutes leurs rangées, sauf à celle qui a la sienne', async () => {
    expect(await lues(classeur([{ r: 2, haut: 3, image: png(ROUGE) }, { r: 4, c: 6, image: png(VERT) }], { fusions: ['B2:B5'] }))).toEqual({ 2: 'rouge', 3: 'rouge', 4: 'vert', 5: 'rouge' });
    // Une photo au milieu d'une fusion compte pour toute la fusion ; une fusion d'une autre colonne ne compte pas.
    expect(await lues(classeur([{ r: 3, image: png(BLEU) }], { fusions: ['B2:B4', 'D5:D6'] }))).toEqual({ 2: 'bleu', 3: 'bleu', 4: 'bleu' });
  });

  it('deux photos sur une rangée : la plus à gauche ; et chaque feuille a les siennes', async () => {
    expect(await lues(classeur([{ r: 2, c: 6, image: png(VERT) }, { r: 2, c: 1, image: png(JAUNE) }]))).toEqual({ 2: 'jaune' });
    const deux = classeur([{ r: 2, image: png(BLEU) }], { devant: ['Colisage', [['Cartons', 12]]] });
    expect([await lues(deux, 0), await lues(deux, 1)]).toEqual([{}, { 2: 'bleu' }]);
  });

  it('ce qui ne se lit pas ne donne aucune photo, et jamais une erreur', async () => {
    const vide = new Uint8Array(classeurDe([['PI', LISTE]])), texte = new TextEncoder().encode('Item;Price\nLN-1;9,5\n');
    // Un dessin vectoriel (.emf) ne s'affiche pas dans un navigateur : sa rangée reste sans photo, sa voisine garde la sienne.
    const emf = await T.photos(new Uint8Array(classeur([{ r: 2, ext: 'emf', image: Buffer.from('vecteur') }, { r: 3, image: png(ROUGE) }])));
    expect([(await T.photos(vide)).size, (await T.photos(texte)).size, [...emf.keys()], (await T.photos(new Uint8Array(zip({ 'a.txt': 'rien' })))).size]).toEqual([0, 0, [3], 0]);
    // Une image abîmée ne se découvre qu'en l'ouvrant : les autres sont là.
    const bon = classeur([{ r: 2, image: png(ROUGE) }, { r: 3, image: png(VERT) }]), ou = bon.indexOf('xl/media/image1.png') + 'xl/media/image1.png'.length;
    bon.fill(0xff, ou, ou + 30);
    const lu = await T.photos(new Uint8Array(bon));
    expect([[...lu.keys()], await lu.get(2)?.octets().then(() => 'ouverte', () => 'refusée'), couleur(await lu.get(3)?.octets() ?? new Uint8Array())]).toEqual([[2, 3], 'refusée', 'vert']);
  });

  it('un classeur pèse ses photos, une liste sans image non', () => {
    const mo = (name: string, n: number) => T.tropLourd({ name, size: n * 1048576 }, 'une liste de clients ou de prix');
    expect([mo('PI.xlsx', 28), mo('PI.XLS', 59), mo('liste.csv', 4)]).toEqual(['', '', '']);
    expect(mo('PI.xlsx', 72)).toMatch(/^« PI.xlsx » fait 72 Mo : ses photos sont trop lourdes .* Compresser les images ; enregistre le fichier, et choisis-le de nouveau\.$/);
    expect(mo('liste.csv', 9)).toBe('« liste.csv » fait 9 Mo : une liste de clients ou de prix en fait rarement plus d\'un. Ce n\'est probablement pas le bon fichier.');
  });

  it('un ancien .xls abîmé au hasard se lit ou s\'abandonne, toujours en un instant', async () => {
    const vrai = donnee('photos.xls');
    let graine = 513, plusLong = 0, sansErreur = 0;
    const hasard = (n: number) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; };
    for (let i = 0; i < 400; i++) {
      const o = vrai.slice();
      for (let k = 0; k < 1 + hasard(12); k++) o[4 + hasard(o.length - 4)] = [0, 1, 0x7f, 0xff, hasard(256)][hasard(5)] ?? 0;
      const debut = performance.now();
      await T.photos(o); sansErreur++;
      plusLong = Math.max(plusLong, performance.now() - debut);
    }
    expect([sansErreur, plusLong < 2000]).toEqual([400, true]);
  }, 60_000);
});
