// (1.390.400) Le lecteur de codes-barres, dans un travailleur à part : ZXing-C++ en WebAssembly (tiers/zxing-wasm) lit une image de
// l'appareil photo, et rend le code. La page (plateforme/lire-codes.js) lui donne les images ; rien ne sort du téléphone.
//
// Une image se lit d'une seule façon, sa « passe » : telle quelle, tournée de 30° d'un côté ou de l'autre (le lecteur accepte
// une quinzaine de degrés : avec les trois, tous les angles y sont), ou sa lumière rattrapée. L'appareil en donne plusieurs par
// seconde : changer de passe à chaque image coûte moins que tout essayer sur une seule. Mesures : docs/lire-codes.md.
'use strict';
// Le travailleur n'a ni `document` ni `window` : ses outils (importScripts, la bibliothèque, postMessage) se prennent sur `self`.
/** @type {any} */ const ici = self;
ici.importScripts('../tiers/zxing-wasm/zxing-wasm.js');
// Sans cette adresse, la bibliothèque irait chercher son programme sur un serveur extérieur.
ici.ZXingWASM.setZXingModuleOverrides({ locateFile: (/** @type {string} */ f) => new URL(`../tiers/zxing-wasm/${f.replace(/^.*\//, '')}`, ici.location.href).href });
// Deux lignes de l'image doivent dire le même code (`minLineCount`) : à une seule, des vues floues rendaient des codes faux.
// L'UPC-E n'y est pas : huit chiffres et une clé faible, presque jamais vu en Tunisie, et c'est lui qui se lisait à tort.
const OPTIONS = { formats: ['EAN13', 'EAN8', 'UPCA', 'Code128', 'Code39'], maxNumberOfSymbols: 1, minLineCount: 2, tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true };
const PENCHE = 30 * Math.PI / 180;

/** Une ombre MULTIPLIE la lumière : chaque point divisé par la moyenne de ses voisins (33 × 9) l'efface.
 * @param {any} g @param {number} l @param {number} h @returns {any} */
function sansOmbre(g, l, h) {
  const X = 16, Y = 4, r = new Uint8Array(g.length);
  /** @type {any} */ const colonnes = new Uint32Array(l);
  for (let y = -Y; y < h; y++) {
    const entre = y + Y, sort = y - Y - 1;
    if (entre < h) for (let x = 0; x < l; x++) colonnes[x] += g[entre * l + x];
    if (sort >= 0) for (let x = 0; x < l; x++) colonnes[x] -= g[sort * l + x];
    if (y < 0) continue;
    const lignes = Math.min(h - 1, entre) - Math.max(0, y - Y) + 1;
    let somme = 0;
    for (let x = 0; x < Math.min(X, l); x++) somme += colonnes[x];
    for (let x = 0; x < l; x++) {
      if (x + X < l) somme += colonnes[x + X];
      if (x - X - 1 >= 0) somme -= colonnes[x - X - 1];
      const n = (Math.min(l - 1, x + X) - Math.max(0, x - X) + 1) * lignes;
      r[y * l + x] = Math.min(255, (g[y * l + x] * n * 128) / (somme + 4 * n));
    }
  }
  return r;
}
/** La même image tournée autour de son milieu ; les coins sortent, le code est au milieu. @param {any} g @param {number} l @param {number} h @param {number} a @returns {any} */
function tournee(g, l, h, a) {
  const c = Math.cos(a), s = Math.sin(a), mx = l / 2, my = h / 2, r = new Uint8Array(g.length).fill(128);
  for (let y = 0; y < h; y++) {
    let u = -mx * c + (y - my) * s + mx, v = mx * s + (y - my) * c + my;
    for (let x = 0; x < l; x++, u += c, v -= s) {
      const i = Math.floor(u), j = Math.floor(v);
      if (i < 0 || j < 0 || i >= l - 1 || j >= h - 1) continue;
      const fx = u - i, fy = v - j, k = j * l + i;
      r[y * l + x] = (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fy) + (g[k + l] * (1 - fx) + g[k + l + 1] * fx) * fy;
    }
  }
  return r;
}
/** @type {Record<string, (g: any, l: number, h: number) => any>} */
const PASSES = { droite: (g, l, h) => tournee(g, l, h, -PENCHE), gauche: (g, l, h) => tournee(g, l, h, PENCHE), ombre: sansOmbre };

ici.onmessage = async (/** @type {MessageEvent} */ e) => {
  const { id, pixels, largeur, hauteur, passe } = e.data;
  try {
    // Sans image : le lecteur se prépare (la bibliothèque et son programme arrivent), et le dit.
    if (!pixels) { await ici.ZXingWASM.getZXingModule(); ici.postMessage({ id, pret: true }); return; }
    /** @type {any} */ const rgba = new Uint8ClampedArray(pixels);
    const preparer = PASSES[passe];
    if (preparer) {
      const gris = new Uint8Array(largeur * hauteur);
      for (let i = 0, k = 0; i < gris.length; i++, k += 4) gris[i] = (rgba[k] * 306 + rgba[k + 1] * 601 + rgba[k + 2] * 117) >> 10;
      const prete = preparer(gris, largeur, hauteur);
      for (let i = 0, k = 0; i < prete.length; i++, k += 4) { rgba[k] = prete[i]; rgba[k + 1] = prete[i]; rgba[k + 2] = prete[i]; }
    }
    const [lu] = await ici.ZXingWASM.readBarcodes(new ImageData(rgba, largeur, hauteur), OPTIONS);
    ici.postMessage({ id, code: lu ? String(lu.text) : '', sorte: lu ? String(lu.format) : '' });
  } catch (err) {
    ici.postMessage({ id, erreur: err instanceof Error ? err.message : String(err) });
  }
};
