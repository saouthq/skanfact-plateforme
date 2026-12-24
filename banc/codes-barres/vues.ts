// Le banc du lecteur de codes-barres (1.390.400 ; docs/lire-codes.md) : des vues d'appareil photo fabriquées,
// toujours les mêmes (chaque vue a sa graine). Une étiquette sur un emballage, vue de loin, floue, penchée, sur une bouteille, dans
// l'ombre… puis des vues sans code, ou à code coupé, où rien ne doit se lire. 1 280 × 720 points, en gris.
// Ce sont des images dessinées : un vrai téléphone reste à essayer. tests/web/lire-codes-1390-400.test.ts les joue.

export const LARGEUR = 1280, HAUTEUR = 720;
type Code = { sorte: 'EAN-13' | 'EAN-8' | 'Code 128' | 'Code 39'; texte: string; largeurs: number[] };

// ── Les codes, en suites de largeurs : barre, blanc, barre… Écrits à part des étiquettes de l'application : deux dessins, un lecteur.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const inverse = (s: string) => [...s].map((c) => (c === '1' ? '0' : '1')).join('');
const R = L.map(inverse), G = R.map((s) => [...s].reverse().join(''));
const PARITES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const cle = (chiffres: string) => String((10 - [...chiffres].reverse().reduce((s, c, i) => s + Number(c) * (i % 2 ? 1 : 3), 0) % 10) % 10);
const largeursDe = (bits: string) => (bits.match(/1+|0+/g) ?? []).map((x) => x.length);
export function ean13(douze: string): Code {
  const t = douze + cle(douze), parite = PARITES[Number(t[0])] ?? '';
  const gauche = [...t.slice(1, 7)].map((c, i) => (parite[i] === 'L' ? L : G)[Number(c)]).join(''), droite = [...t.slice(7)].map((c) => R[Number(c)]).join('');
  return { sorte: 'EAN-13', texte: t, largeurs: largeursDe(`101${gauche}01010${droite}101`) };
}
function ean8(sept: string): Code {
  const t = sept + cle(sept), moitie = (s: string, table: string[]) => [...s].map((c) => table[Number(c)]).join('');
  return { sorte: 'EAN-8', texte: t, largeurs: largeursDe(`101${moitie(t.slice(0, 4), L)}01010${moitie(t.slice(4), R)}101`) };
}
const C128 = ('212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,'
  + '223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,'
  + '132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,'
  + '331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,'
  + '241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,'
  + '131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112').split(',');
function code128(texte: string): Code {
  const v = /^(\d\d)+$/.test(texte) ? [105, ...(texte.match(/\d\d/g) ?? []).map(Number)] : [104, ...[...texte].map((c) => c.charCodeAt(0) - 32)];
  const controle = v.reduce((s, x, i) => s + x * (i || 1), 0) % 103;
  return { sorte: 'Code 128', texte, largeurs: [...v, controle, 106].flatMap((x) => [...(C128[x] ?? '')].map(Number)) };
}
const A39 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. *$/+%';
const E39 = [0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064, 0x109, 0x049, 0x148, 0x019, 0x118, 0x058, 0x00D, 0x10C, 0x04C,
  0x01C, 0x103, 0x043, 0x142, 0x013, 0x112, 0x052, 0x007, 0x106, 0x046, 0x016, 0x181, 0x0C1, 0x1C0, 0x091, 0x190, 0x0D0, 0x085, 0x184, 0x0C4,
  0x094, 0x0A8, 0x0A2, 0x08A, 0x02A];
function code39(texte: string): Code {
  const largeurs = [...`*${texte}*`].flatMap((c) => { const e = E39[A39.indexOf(c)] ?? 0; return [...[8, 7, 6, 5, 4, 3, 2, 1, 0].map((i) => ((e >> i) & 1 ? 2.5 : 1)), 1]; });
  return { sorte: 'Code 39', texte, largeurs: largeurs.slice(0, -1) };
}
const CODES = [ean13('619100200451'), ean13('619412370088'), ean13('376002050103'), ean13('619734599216'), ean8('6191007'), ean8('9638507'), ean8('4015230'), ean8('7351353'),
  code128('REF-00123'), code128('ART2026-45'), code128('Vis 6x40'), code128('12345678901234'), code39('REF-0012'), code39('A12345'), code39('LOT 77-B'), code39('STOCK9')];

// ── Les conditions. `m` : une barre fine, en points de l'image ; `flou` et `bouge` en points ; `angle` en degrés.
type Prise = { m: number; angle?: number; flou?: number; bouge?: number; biais?: number; rond?: number; gain?: number; noir?: number; blanc?: number; ombre?: number; reflet?: number; bruit?: number };
const CONDITIONS: [string, Prise][] = [
  ['net', { m: 3 }], ['loin (2 points par barre)', { m: 2 }], ['très loin (1,5)', { m: 1.5 }], ['minuscule (1,2)', { m: 1.2 }],
  ['flou léger', { m: 3, flou: 1.5 }], ['flou moyen', { m: 3, flou: 2.1 }], ['flou fort', { m: 3, flou: 3 }], ['bougé léger', { m: 3, bouge: 4 }], ['bougé fort', { m: 3, bouge: 7 }],
  ['penché 10°', { m: 3, angle: 10 }], ['penché 30°', { m: 3, angle: 30 }], ['penché 45°', { m: 3, angle: 45 }], ['debout 90°', { m: 3, angle: 90 }], ['à l\'envers 180°', { m: 3, angle: 180 }],
  ['de biais', { m: 3.4, biais: 0.9 }], ['sur une bouteille', { m: 3, rond: 0.8 }], ['sombre', { m: 3, gain: 0.14, bruit: 5 }], ['peu de contraste', { m: 3, noir: 0.42, blanc: 0.58, bruit: 3 }],
  ['ombre en travers', { m: 3, ombre: 1, bruit: 2 }], ['reflet', { m: 3, reflet: 1, bruit: 2 }],
  ['en vrai', { m: 2.4, angle: 7, flou: 1, ombre: 0.4, bruit: 4 }], ['en vrai, difficile', { m: 2, angle: 14, flou: 1.1, gain: 0.35, bruit: 6 }],
];
export type Vue = { n: number; condition: string; sorte: string; texte: string };
const SANS = 60;
/** La liste des vues ; `texte` vide : rien ne doit se lire. */
export const VUES: Vue[] = [
  ...CONDITIONS.flatMap(([condition], i) => CODES.map((c, j) => ({ n: i * CODES.length + j, condition, sorte: c.sorte, texte: c.texte }))),
  ...Array.from({ length: SANS }, (_, k) => ({ n: CONDITIONS.length * CODES.length + k, condition: k < SANS / 2 ? 'sans code' : 'code coupé', sorte: '', texte: '' })),
];

// ── Le dessin.
let graine = 1;
const hasard = () => { graine = (graine + 0x6D2B79F5) | 0; let t = Math.imul(graine ^ (graine >>> 15), 1 | graine); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const normale = () => Math.sqrt(-2 * Math.log(hasard() + 1e-12)) * Math.cos(2 * Math.PI * hasard());
const borne = (v: number, max: number) => Math.min(max, Math.max(0, v));

// L'emballage : des aplats, des traits et de faux textes, jamais de code.
function emballage() {
  const f = new Float32Array(LARGEUR * HAUTEUR).fill(0.35 + 0.4 * hasard());
  const pave = (x: number, y: number, l: number, h: number, v: number) => { for (let j = Math.max(0, y | 0); j < Math.min(HAUTEUR, y + h); j++) for (let i = Math.max(0, x | 0); i < Math.min(LARGEUR, x + l); i++) f[j * LARGEUR + i] = v; };
  for (let k = 0; k < 9; k++) pave(hasard() * LARGEUR, hasard() * HAUTEUR, 80 + hasard() * 400, 40 + hasard() * 250, 0.15 + hasard() * 0.75);
  for (let k = 0; k < 26; k++) {
    let x = hasard() * LARGEUR * 0.8;
    const y = hasard() * HAUTEUR, h = 8 + hasard() * 12, fin = x + 100 + hasard() * 350, v = hasard() < 0.5 ? 0.08 : 0.92;
    while (x < fin) { const l = 2 + hasard() * 5; pave(x, y + (hasard() < 0.3 ? h / 3 : 0), l, h * (hasard() < 0.3 ? 0.5 : 1), v); x += l + 2 + hasard() * (hasard() < 0.15 ? 16 : 5); }
  }
  return f;
}
// Un flou : chaque point, moyenne de ses voisins de la même ligne ou de la même colonne, selon leur poids.
function etaler(a: Float32Array, poids: number[], centre: number, dx: number, dy: number) {
  const b = new Float32Array(a.length), total = poids.reduce((s, x) => s + x, 0);
  for (let y = 0; y < HAUTEUR; y++) for (let x = 0; x < LARGEUR; x++) {
    let v = 0;
    for (let k = 0; k < poids.length; k++) v += (a[borne(y + (k - centre) * dy, HAUTEUR - 1) * LARGEUR + borne(x + (k - centre) * dx, LARGEUR - 1)] ?? 0) * (poids[k] ?? 0);
    b[y * LARGEUR + x] = v / total;
  }
  return b;
}
function flouter(f: Float32Array, s: number) {
  const r = Math.ceil(s * 3), poids = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s)));
  return etaler(etaler(f, poids, r, 1, 0), poids, r, 0, 1);
}
// L'étiquette et son code : marges blanches de dix modules, faux chiffres dessous ; seize mesures par point, pour des bords justes.
function coller(f: Float32Array, code: Code, o: Prise, coupe: number) {
  const { m, angle = 0, biais = 0, rond = 0, noir = 0.07, blanc = 0.93 } = o;
  const total = code.largeurs.reduce((s, x) => s + x, 0), moitie = total / 2 + 10, hautBarres = Math.max(26, total * 0.42) / 2, hautEtiquette = hautBarres + 12;
  const PAS = 0.25, table = new Uint8Array(Math.ceil(total / PAS) + 2);
  let bord = 0;
  code.largeurs.forEach((l, i) => { if (i % 2 === 0) table.fill(1, Math.round(bord / PAS), Math.round((bord + l) / PAS)); bord += l; });
  const a = (angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cx = LARGEUR / 2 + (hasard() - 0.5) * 40, cy = HAUTEUR / 2 + (hasard() - 0.5) * 40, S = 4;
  for (let y = 0; y < HAUTEUR; y++) for (let x = 0; x < LARGEUR; x++) {
    const dx0 = x - cx, dy0 = y - cy;
    if (dx0 * dx0 + dy0 * dy0 > ((moitie + 14) * m * 1.25) ** 2) continue;
    let v = 0, part = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const dx = dx0 + (i + 0.5) / S, dy = dy0 + (j + 0.5) / S;
      let u = (dx * ca + dy * sa) / m, w = (-dx * sa + dy * ca) / m;
      if (biais) { const z = 1 / (1 - (u / moitie) * 0.25 * biais); u *= z; w *= z; } // la perspective : un bord plus loin que l'autre
      if (rond) { const r = moitie / Math.sin(rond), s = u / r; if (Math.abs(s) >= 1) continue; u = (Math.asin(s) * r * Math.sin(rond)) / rond; }
      if (Math.abs(u) > moitie || Math.abs(w) > hautEtiquette) continue;
      part++;
      const c = u + total / 2;
      const encre = Math.abs(w) <= hautBarres ? c >= 0 && c < total && c < (coupe ? total * coupe : Infinity) && table[(c / PAS) | 0] === 1
        : w > hautBarres + 2 && w < hautBarres + 9 && c > 4 && c < total - 4 && ((c * 0.9) | 0) % 7 < 4 && (((c * 2.3) | 0) + ((w * 1.7) | 0)) % 3 === 0;
      v += encre ? noir : blanc;
    }
    const k = y * LARGEUR + x;
    if (part) f[k] = (v + (f[k] ?? 0) * (S * S - part)) / (S * S);
  }
}
function photographier(code: Code | null, o: Prise, coupe = 0) {
  const { flou = 0, bouge = 0, gain = 1, ombre = 0, reflet = 0, bruit = 1.2 } = o;
  let f = emballage();
  if (code) coller(f, code, o, coupe);
  if (flou) f = flouter(f, flou);
  if (bouge) f = etaler(f, Array.from({ length: bouge }, () => 1), bouge >> 1, 1, 0);
  const pente = hasard() * 0.7 - 0.35, bordOmbre = LARGEUR / 2 + (hasard() - 0.5) * 120, xr = LARGEUR / 2 + (hasard() - 0.5) * 60, yr = HAUTEUR / 2 - 25;
  const image = new Uint8Array(LARGEUR * HAUTEUR);
  for (let y = 0; y < HAUTEUR; y++) for (let x = 0; x < LARGEUR; x++) {
    let v = f[y * LARGEUR + x] ?? 0;
    if (ombre) v *= 1 - ombre * 0.72 * (1 / (1 + Math.exp(-(x - bordOmbre + (y - HAUTEUR / 2) * pente) / 14)));
    if (reflet) { const d = ((x - xr) / 210) ** 2 + ((y - yr) / 42) ** 2; v += 1.1 * Math.exp(-d * d); }
    image[y * LARGEUR + x] = borne(Math.round(v * gain * 255 + normale() * bruit), 255);
  }
  return image;
}
/** L'image de la vue `n`, un octet par point. */
export function imageDe(n: number): Uint8Array {
  const avec = CONDITIONS.length * CODES.length;
  if (n < avec) {
    const o = CONDITIONS[Math.floor(n / CODES.length)]?.[1], code = CODES[n % CODES.length];
    if (!o || !code) throw new Error(`pas de vue ${n}`);
    graine = 1000 + n * 7919;
    // Un code long, penché ou debout, sortirait de l'image : on recule juste ce qu'il faut, comme la main le ferait.
    const total = code.largeurs.reduce((s, x) => s + x, 0) + 24, place = o.angle === 90 ? 690 : o.angle === 45 || o.angle === 30 ? 850 : 1200;
    return photographier(code, { ...o, m: Math.min(o.m, place / total) });
  }
  const k = n - avec;
  graine = 900000 + k * 104729;
  const code = k < SANS / 2 ? null : CODES[(k - SANS / 2) % CODES.length] ?? null, flou = hasard() * 1.5;
  return photographier(code, { m: 3, flou, bruit: 3 }, code ? 0.45 + hasard() * 0.4 : 0);
}
