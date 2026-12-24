// @ts-check
// (1.390.400) Lire un code-barres avec l'appareil photo, sur tous les téléphones (docs/lire-codes.md). `BarcodeDetector` n'existe pas
// sur l'iPhone, et ne lit pas pareil d'un Android à l'autre : un seul lecteur partout, celui que nos essais jouent. Chargé au
// premier scan (`SkanEcrans.charger`), puis gardé pour le hors-ligne par le service des écrans. Aucune image ne quitte la page.
//
// Ce fichier ne dessine rien et ne demande pas l'appareil photo : l'écran lui donne une vidéo déjà ouverte, et reçoit les codes.
//   SkanCodes.preparer()                     le lecteur arrive ; refusé (réseau, navigateur), la promesse le dit.
//   SkanCodes.viser(video, { lu, zone })     lit image après image ; `lu(code, sorte)` à chaque code ; `tenu(code)` quand un code compté reste
//                                            devant l'appareil ; rend `arreter()`, `suspendre(oui)` (la main est ailleurs sur l'écran) et
//                                            `memoire()` : donnée à la visée suivante (`memoire`), une boîte restée devant ne recompte pas.
//   SkanCodes.lireImage(source, l, h)        une seule image, essayée de toutes les façons.
//   SkanCodes.fermer()                       le lecteur s'en va, avec sa mémoire (une vingtaine de Mo).
(function () {
  'use strict';
  const ICI = /** @type {HTMLScriptElement | null} */ (document.currentScript)?.src || document.baseURI;
  // L'ordre des passes (lire-codes-travailleur.js) : la plus fréquente d'abord.
  const PASSES = ['telle quelle', 'droite', 'gauche', 'ombre'];
  // Le plus long côté lu : au-delà, le temps double sans rien lire de plus.
  const COTE = 1280;
  // Un code compte quand DEUX images disent le même, parmi les huit dernières ; il ne recompte qu'après que l'image a montré AUTRE CHOSE
  // pendant une seconde : tenu devant l'appareil, un article s'ajoutait tout seul à chaque lecture. « Autre chose » se voit, il ne se
  // déduit pas de ce que rien ne se lit : une main qui bouge, un reflet ou une ombre empêchent de lire une boîte qui est toujours là.
  const MEMOIRE = 8, ABSENCE = 1000;
  // Tenu plus longtemps que ça après avoir compté, l'écran peut dire comment recompter.
  const TENU = 2500;
  // Ce que montre l'image, en gros : la clarté de 24 × 12 cases. Deux images de la même boîte se ressemblent, nette ou floue.
  const COLONNES = 24, RANGS = 12, NOIR = 28;
  /** @typedef {{ noir: boolean, plat: boolean, v: Float32Array }} Allure */
  /** @param {ArrayBuffer} pixels @param {number} largeur @param {number} hauteur @returns {Allure} */
  function allureDe(pixels, largeur, hauteur) {
    const d = new Uint8ClampedArray(pixels), v = new Float32Array(COLONNES * RANGS), px = Math.max(1, Math.floor(largeur / COLONNES / 6)), py = Math.max(1, Math.floor(hauteur / RANGS / 6));
    let somme = 0;
    for (let r = 0; r < RANGS; r++) for (let c = 0; c < COLONNES; c++) {
      const x1 = Math.floor((c + 1) * largeur / COLONNES), y1 = Math.floor((r + 1) * hauteur / RANGS);
      let t = 0, n = 0;
      for (let y = Math.floor(r * hauteur / RANGS); y < y1; y += py) for (let x = Math.floor(c * largeur / COLONNES); x < x1; x += px) { const i = (y * largeur + x) * 4; t += (d[i] ?? 0) * 0.3 + (d[i + 1] ?? 0) * 0.59 + (d[i + 2] ?? 0) * 0.11; n++; }
      somme += v[r * COLONNES + c] = n ? t / n : 0;
    }
    const moyenne = somme / v.length;
    let carre = 0;
    for (let i = 0; i < v.length; i++) { v[i] = (v[i] ?? 0) - moyenne; carre += (v[i] ?? 0) ** 2; }
    const ecart = Math.sqrt(carre / v.length), plat = ecart < 3;
    if (!plat) for (let i = 0; i < v.length; i++) v[i] = (v[i] ?? 0) / ecart;
    return { noir: moyenne < NOIR, plat, v };
  }
  /** De -1 à 1 ; une image unie ne ressemble à rien. @param {Allure} a @param {Allure} b */
  const ressemblance = (a, b) => (a.plat || b.plat ? 0 : a.v.reduce((s, x, i) => s + x * (b.v[i] ?? 0), 0) / a.v.length);
  // Douze images par seconde au plus : au-delà, le téléphone chauffe pour rien.
  const RYTHME = 80;

  /** @typedef {{ code: string, sorte: string }} Lu */
  /** @typedef {{ x: number, y: number, l: number, h: number }} Zone */
  /** @typedef {{ presents: Map<string, { compte: number, ailleurs: number, allure: Allure, dit: boolean }>, dernier: string }} Memoire */
  /** @type {Worker | null} */ let travailleur = null;
  /** @type {Map<number, { ok: (r: any) => void, ko: (e: Error) => void }>} */ const attentes = new Map();
  let numero = 0;
  /** @param {string} raison */
  function fermer(raison = 'le lecteur de codes est fermé') {
    if (travailleur) travailleur.terminate();
    travailleur = null;
    for (const a of attentes.values()) a.ko(new Error(raison));
    attentes.clear();
  }
  /** @param {{ pixels?: ArrayBuffer, largeur?: number, hauteur?: number, passe?: string }} message @returns {Promise<any>} */
  function demander(message) {
    if (!travailleur) {
      travailleur = new Worker(new URL('lire-codes-travailleur.js', ICI));
      travailleur.onmessage = (e) => {
        const a = attentes.get(e.data.id);
        if (!a) return;
        attentes.delete(e.data.id);
        if (e.data.erreur) a.ko(new Error(e.data.erreur)); else a.ok(e.data);
      };
      travailleur.onerror = () => fermer('le lecteur de codes n\'a pas pu se charger');
    }
    const id = ++numero, t = travailleur;
    return new Promise((ok, ko) => { attentes.set(id, { ok, ko }); t.postMessage({ id, ...message }, { transfer: message.pixels ? [message.pixels] : [] }); });
  }
  // Refusé, le lecteur repart de zéro au prochain geste : un programme venu à moitié ne se relit pas.
  const preparer = async () => { try { await demander({}); } catch (e) { fermer(); throw e; } };

  /** @type {CanvasRenderingContext2D | null} */ let toile = null;
  /** Les points d'une image, ou de sa zone, réduits à COTE. @param {CanvasImageSource} source @param {Zone} z */
  function points(source, z) {
    toile ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!toile) throw new Error('ce navigateur ne sait pas lire l\'image');
    const e = Math.min(1, COTE / Math.max(z.l, z.h)), largeur = Math.max(1, Math.round(z.l * e)), hauteur = Math.max(1, Math.round(z.h * e));
    if (toile.canvas.width !== largeur || toile.canvas.height !== hauteur) { toile.canvas.width = largeur; toile.canvas.height = hauteur; }
    toile.drawImage(source, z.x, z.y, z.l, z.h, 0, 0, largeur, hauteur);
    return { pixels: toile.getImageData(0, 0, largeur, hauteur).data.buffer, largeur, hauteur };
  }
  /** @param {{ pixels: ArrayBuffer, largeur: number, hauteur: number }} p @param {string} passe @returns {Promise<Lu | null>} */
  async function lire(p, passe) {
    const r = await demander({ ...p, passe });
    return r.code ? { code: r.code, sorte: r.sorte } : null;
  }
  /** @param {CanvasImageSource} source @param {number} l @param {number} h @returns {Promise<Lu | null>} */
  async function lireImage(source, l, h) {
    for (const passe of PASSES) { const r = await lire(points(source, { x: 0, y: 0, l, h }), passe); if (r) return r; }
    return null;
  }

  /** @param {HTMLVideoElement} video @param {{ lu: (code: string, sorte: string) => void, tenu?: (code: string) => void, rate?: (e: Error) => void, zone?: () => Zone | null, memoire?: Memoire }} o */
  function viser(video, o) {
    let fini = false, attend = false, image = 0, passe = 0, dernier = o.memoire ? o.memoire.dernier : '';
    /** @type {{ code: string, image: number }[]} */ let vus = [];
    // Un code déjà compté : quand il a compté, depuis quand l'image montre autre chose (0 : il est là), et ce qu'elle montrait avec lui. La seconde se
    // compte entre deux images VUES : sur un téléphone lent, une seule image, venue une seconde après, ne dit pas qu'il est parti.
    /** @type {Memoire['presents']} */ const presents = o.memoire ? o.memoire.presents : new Map();
    // Le temps passé ailleurs n'est pas une absence.
    const revenir = () => { const t = performance.now(); for (const x of presents.values()) { x.ailleurs = 0; x.compte = Math.max(x.compte, t - TENU / 2); } vus = []; };
    revenir();
    const tour = async () => {
      if (fini) return;
      const debut = performance.now();
      // Une page cachée, une vidéo pas encore venue, une main sur l'écran : on attend, sans lire.
      if (!attend && !document.hidden && video.readyState >= 2 && video.videoWidth) {
        try {
          const p = points(video, (o.zone && o.zone()) || { x: 0, y: 0, l: video.videoWidth, h: video.videoHeight }), allure = allureDe(p.pixels, p.largeur, p.hauteur);
          const r = await lire(p, PASSES[passe] ?? '');
          if (fini) return;
          image++;
          const t = performance.now(), deja = r ? presents.get(r.code) : null;
          for (const [c, x] of presents) {
            if (x === deja) { x.ailleurs = 0; x.allure = allure; continue; }
            // Une image noire (un doigt sur l'objectif, l'appareil posé) ne dit ni qu'il est là, ni qu'il est parti. Un code lu avant un autre demande
            // une image presque pareille : deux étiquettes d'un même rayon se ressemblent.
            if (allure.noir || (!r && c === dernier && ressemblance(allure, x.allure) > 0.75) || ressemblance(allure, x.allure) > 0.92) x.ailleurs = 0;
            else if (!x.ailleurs) x.ailleurs = t;
            else if (t - x.ailleurs > ABSENCE) presents.delete(c);
          }
          vus = vus.filter((v) => image - v.image < MEMOIRE);
          if (r) {
            dernier = r.code;
            // La passe qui vient de lire se rejoue : la deuxième image confirme tout de suite.
            if (deja) { if (!deja.dit && t - deja.compte > TENU) { deja.dit = true; if (o.tenu) o.tenu(r.code); } }
            else if (vus.some((v) => v.code === r.code)) { presents.set(r.code, { compte: t, ailleurs: 0, allure, dit: false }); vus = []; o.lu(r.code, r.sorte); } else vus.push({ code: r.code, image });
          } else passe = (passe + 1) % PASSES.length;
        } catch (e) {
          if (fini) return;
          // Le lecteur est tombé : la visée s'arrête, et l'écran le dit. Il s'en va avec elle : gardé, il refusait encore au geste suivant.
          fini = true; fermer();
          if (o.rate) o.rate(e instanceof Error ? e : new Error(String(e)));
          return;
        }
      }
      setTimeout(tour, Math.max(0, RYTHME - (performance.now() - debut)));
    };
    void tour();
    return {
      arreter: () => { fini = true; },
      // La lecture attend, puis repart.
      suspendre: (/** @type {boolean} */ oui) => { if (attend && !oui) revenir(); attend = !!oui; },
      memoire: () => ({ presents, dernier }),
    };
  }

  /** @type {any} */ (window).SkanCodes = { preparer, viser, lireImage, fermer: () => fermer() };
})();
