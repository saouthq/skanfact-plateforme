// @ts-check
// (1.390.329) Skander, le 17/12/2026 : « on doit pouvoir lire tous les formats, et dans ce cas on convertit nous-mêmes le
// fichier, surtout pour la taille ». Tout se fait ICI, dans le navigateur, avant qu'un octet parte :
//   - une photo d'iPhone (HEIC, HEIF), un scan TIFF, un BMP, un GIF, un AVIF… devient un JPEG de 2 400 points au plus ;
//   - une photo trop lourde (plus de 10 Mo) aussi ;
//   - un PDF de plus de 10 Mo (un scan en haute définition) est refait page par page en images JPEG allégées ;
//   - une archive ZIP s'ouvre (ses fichiers rejoignent le dossier).
// Chargé par plateforme/pont.js au premier fichier qui en a besoin, jamais avec la première ouverture (docs/leger.md).
// Les décodeurs vivent dans tiers/ (libheif, LGPL ; UTIF, MIT ; pdf.js, Apache) et ne se chargent qu'à leur tour.
(function () {
  'use strict';
  const ICI = /** @type {HTMLScriptElement | null} */ (document.currentScript)?.src || document.baseURI;
  const TIERS = new URL('../tiers/', ICI);
  const COTE = 2400, QUALITE = 0.86;
  const extension = (/** @type {string} */ n) => (/\.([a-z0-9]+)$/i.exec(String(n || '')) || ['', ''])[1].toLowerCase();
  const sansExtension = (/** @type {string} */ n) => String(n || 'fichier').replace(/\.[^./]+$/, '');
  const mo = (/** @type {number} */ o) => `${(o / 1048576).toFixed(1).replace('.', ',')} Mo`;
  const TYPES = /** @type {Record<string, string>} */ ({
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp',
    tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', pdf: 'application/pdf',
    csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
    ods: 'application/vnd.oasis.opendocument.spreadsheet', zip: 'application/zip' });

  // ── Les images ─────────────────────────────────────────────────────────────────────────────────
  // Une image décodée (ImageBitmap, ImageData, toile) devient un JPEG sur fond blanc, réduit à COTE points au plus long côté.
  /** @param {CanvasImageSource | ImageData} source @param {number} largeur @param {number} hauteur @param {number} [qualite] @returns {Promise<Blob>} */
  async function enJpeg(source, largeur, hauteur, qualite = QUALITE) {
    const echelle = Math.min(1, COTE / Math.max(largeur, hauteur));
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.round(largeur * echelle)); toile.height = Math.max(1, Math.round(hauteur * echelle));
    const ctx = toile.getContext('2d');
    if (!ctx) throw new Error('ce navigateur ne sait pas dessiner l\'image');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, toile.width, toile.height);
    let image = source;
    if (source instanceof ImageData) image = await createImageBitmap(source);
    ctx.drawImage(/** @type {CanvasImageSource} */ (image), 0, 0, toile.width, toile.height);
    if (image !== source && 'close' in image) /** @type {ImageBitmap} */ (image).close();
    const jpeg = /** @type {Blob | null} */ (await new Promise((ok) => toile.toBlob(ok, 'image/jpeg', qualite)));
    if (!jpeg) throw new Error('la conversion en JPEG a échoué');
    return jpeg;
  }
  // (27/10/2026, venu de plateforme/pont.js en 1.390.329) La copie que lit l'IA : l'API d'Anthropic refuse une image de plus
  // de 5 Mo (ou de plus de 8 000 points de côté), et la photo d'un téléphone l'est souvent. Elle se réduit à 2 400 points au
  // plus long côté, en JPEG de bonne qualité (une facture écrite à la main y reste lisible) ; une image déjà légère part telle quelle.
  const IA_OCTETS = 3.5 * 1048576;
  /** @param {Blob} f @returns {Promise<Blob>} */
  async function alleger(f) {
    if (typeof createImageBitmap !== 'function') return f;
    let image;
    try { image = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { return f; }
    try {
      if (f.size <= IA_OCTETS && Math.max(image.width, image.height) <= COTE) return f;
      const reduite = await enJpeg(image, image.width, image.height, 0.9);
      return reduite.size < f.size ? reduite : f;
    } catch { return f; } finally { image.close(); }
  }
  /** Ce que le navigateur sait lire lui-même (Safari lit le HEIC et le TIFF ; tous lisent BMP, GIF, AVIF). @param {Blob} f */
  async function parLeNavigateur(f) {
    const image = await createImageBitmap(f, { imageOrientation: 'from-image' });
    try { return await enJpeg(image, image.width, image.height); } finally { image.close(); }
  }

  // Le HEIC : libheif, dans un travailleur à part (une photo de 12 à 48 mégapixels ne fige pas la page pendant qu'elle se lit).
  /** @type {Worker | null} */ let travailleur = null;
  /** @type {Map<number, { ok: (r: any) => void, ko: (e: Error) => void }>} */ const attentes = new Map();
  let numero = 0;
  /** @param {Blob} f @returns {Promise<Blob>} */
  async function heic(f) {
    if (!travailleur) {
      travailleur = new Worker(new URL('heic-travailleur.js', ICI));
      travailleur.onmessage = (e) => {
        const a = attentes.get(e.data.id);
        if (!a) return;
        attentes.delete(e.data.id);
        if (e.data.erreur) a.ko(new Error(e.data.erreur)); else a.ok(e.data);
      };
      travailleur.onerror = () => { for (const a of attentes.values()) a.ko(new Error('le lecteur de photos d\'iPhone n\'a pas pu se charger')); attentes.clear(); travailleur = null; };
    }
    const octets = await f.arrayBuffer();
    const id = ++numero;
    /** @type {{ largeur: number, hauteur: number, data: Uint8ClampedArray<ArrayBuffer> }} */
    const r = await new Promise((ok, ko) => { attentes.set(id, { ok, ko }); /** @type {Worker} */ (travailleur).postMessage({ id, octets }, { transfer: [octets] }); });
    return enJpeg(new ImageData(r.data, r.largeur, r.hauteur), r.largeur, r.hauteur);
  }

  // Le TIFF : UTIF (la première page ; un scan de plusieurs pages en TIFF est rare, et chaque page se scanne à part).
  /** @type {Promise<any> | null} */ let utif = null;
  /** @param {Blob} f @returns {Promise<Blob>} */
  async function tiff(f) {
    utif ??= new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = new URL('utif/UTIF.js', TIERS).href;
      s.onload = () => ok(/** @type {any} */ (window).UTIF);
      s.onerror = () => { utif = null; s.remove(); ko(new Error('le lecteur de TIFF n\'a pas pu se charger')); };
      document.head.appendChild(s);
    });
    const U = await utif;
    const octets = await f.arrayBuffer();
    const pages = U.decode(octets);
    if (!pages.length) throw new Error('ce TIFF ne contient aucune image');
    U.decodeImage(octets, pages[0]);
    const rgba = new Uint8ClampedArray(U.toRGBA8(pages[0]));
    const { width: l, height: h } = pages[0];
    if (!l || !h || rgba.length < l * h * 4) throw new Error('ce TIFF est compressé d\'une façon que SkanFact ne lit pas');
    return enJpeg(new ImageData(rgba, l, h), l, h);
  }

  /** @param {File} f @returns {Promise<Blob>} */
  async function image(f) {
    const ext = extension(f.name);
    const estHeic = /^(heic|heif)$/.test(ext) || /hei[cf]/.test(f.type);
    const estTiff = /^tiff?$/.test(ext) || f.type === 'image/tiff';
    try { return await parLeNavigateur(f); } catch (e) { if (!estHeic && !estTiff) throw e; }
    return estHeic ? heic(f) : tiff(f);
  }

  // ── Le PDF trop lourd : refait page par page ──────────────────────────────────────────────────
  /** @type {Promise<any> | null} */ let pdfjs = null;
  // Un PDF minimal : chaque page porte son image JPEG (DCTDecode), à la taille de la page d'origine (il s'imprime pareil).
  /** @param {{ jpeg: Uint8Array, l: number, h: number, pl: number, ph: number }[]} pages @returns {Blob} */
  function pdfDesImages(pages) {
    const enc = new TextEncoder();
    /** @type {Uint8Array[]} */ const morceaux = [];
    /** @type {number[]} */ const positions = [];
    let taille = 0;
    const ecrire = (/** @type {string | Uint8Array} */ x) => { const u = typeof x === 'string' ? enc.encode(x) : x; morceaux.push(u); taille += u.length; };
    const objet = (/** @type {number} */ n) => { positions[n] = taille; ecrire(`${n} 0 obj\n`); };
    ecrire('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    const n = pages.length;
    objet(1); ecrire('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objet(2); ecrire(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>\nendobj\n`);
    pages.forEach((p, i) => {
      const page = 3 + i * 3, img = page + 1, contenu = page + 2;
      const dessin = `q ${p.pl.toFixed(2)} 0 0 ${p.ph.toFixed(2)} 0 0 cm /Im0 Do Q`;
      objet(page); ecrire(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.pl.toFixed(2)} ${p.ph.toFixed(2)}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${contenu} 0 R >>\nendobj\n`);
      objet(img); ecrire(`<< /Type /XObject /Subtype /Image /Width ${p.l} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      ecrire(p.jpeg); ecrire('\nendstream\nendobj\n');
      objet(contenu); ecrire(`<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream\nendobj\n`);
    });
    const xref = taille, total = 3 + n * 3;
    ecrire(`xref\n0 ${total}\n0000000000 65535 f \n${positions.slice(1, total).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
    ecrire(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(/** @type {BlobPart[]} */ (morceaux), { type: 'application/pdf' });
  }
  /** @param {File} f @param {number} max @returns {Promise<Blob>} */
  async function pdf(f, max) {
    pdfjs ??= import(new URL('pdfjs/pdf.min.mjs', TIERS).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.mjs', TIERS).href; return m; });
    pdfjs.catch(() => { pdfjs = null; });
    const lib = await pdfjs;
    const chargement = lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, useSystemFonts: true });
    try {
      const doc = await chargement.promise;
      if (doc.numPages > 100) throw new Error(`il a ${doc.numPages} pages : une facture en a rarement plus de 100 ; coupe-le en plusieurs fichiers`);
      // D'abord à 150 points par pouce (une facture y reste lisible), puis plus petit si le PDF refait dépasse encore.
      for (const { ppp, qualite } of [{ ppp: 150, qualite: 0.72 }, { ppp: 110, qualite: 0.6 }, { ppp: 80, qualite: 0.5 }]) {
        /** @type {{ jpeg: Uint8Array, l: number, h: number, pl: number, ph: number }[]} */ const pages = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          const un = page.getViewport({ scale: 1 });
          const vue = page.getViewport({ scale: ppp / 72 });
          const toile = document.createElement('canvas');
          toile.width = Math.ceil(vue.width); toile.height = Math.ceil(vue.height);
          const ctx = toile.getContext('2d');
          if (!ctx) throw new Error('ce navigateur ne sait pas dessiner la page');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, toile.width, toile.height);
          await page.render({ canvasContext: ctx, canvas: toile, viewport: vue }).promise;
          const jpeg = /** @type {Blob | null} */ (await new Promise((ok) => toile.toBlob(ok, 'image/jpeg', qualite)));
          if (!jpeg) throw new Error('une page ne se convertit pas');
          pages.push({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), l: toile.width, h: toile.height, pl: un.width, ph: un.height });
          page.cleanup();
          toile.width = toile.height = 0;
        }
        const refait = pdfDesImages(pages);
        if (refait.size <= max) return refait;
      }
      throw new Error(`même allégé, il dépasse ${mo(max)}`);
    } finally { chargement.destroy(); }
  }

  /**
   * Le fichier prêt à partir : un JPEG, un PNG, un WebP ou un PDF d'au plus `max` octets. Un fichier déjà prêt revient tel
   * quel ; un fichier qui ne se convertit pas lève une erreur qui dit pourquoi, et quoi faire.
   * @param {File} f @param {number} max @returns {Promise<File>}
   */
  async function convertir(f, max) {
    const ext = extension(f.name), type = f.type || TYPES[ext] || '';
    const pret = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(type) && f.size <= max;
    if (pret) return f;
    try {
      if (type === 'application/pdf') return new File([await pdf(f, max)], f.name, { type: 'application/pdf', lastModified: f.lastModified });
      if (/^image\//.test(type) || TYPES[ext]?.startsWith('image/')) {
        const jpeg = await image(f);
        if (jpeg.size > max) throw new Error(`même réduite, elle dépasse ${mo(max)}`);
        return new File([jpeg], `${sansExtension(f.name)}.jpg`, { type: 'image/jpeg', lastModified: f.lastModified });
      }
    } catch (e) {
      throw new Error(`« ${f.name} » n'a pas pu être converti : ${e instanceof Error ? e.message : String(e)}.`, { cause: e });
    }
    // Ni une photo ni un PDF (un tableur, une facture électronique en XML) : il part tel quel, le serveur sait le lire.
    return f;
  }

  // ── L'archive ZIP : ouverte ici ────────────────────────────────────────────────────────────────
  const ARCHIVE_MAX = 1024 * 1048576, ENTREES_MAX = 5000;
  /** @param {Uint8Array} corps @param {number} attendu @returns {Promise<Blob>} */
  async function inflater(corps, attendu) {
    const flux = new Blob([/** @type {BlobPart} */ (corps)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const blob = await new Response(flux).blob();
    if (attendu && blob.size !== attendu) throw new Error('archive abîmée');
    return blob;
  }
  /**
   * Les fichiers d'une archive ZIP, avec leur chemin dans l'archive (`rel`, précédé de celui de l'archive). Une archive
   * protégée par un mot de passe, en ZIP64 ou abîmée lève une erreur : elle reste alors de côté, avec sa raison.
   * @param {File} f @param {string} rel le chemin de l'archive dans le dossier
   * @returns {Promise<{ fichier: File, rel: string }[]>}
   */
  async function ouvrirArchive(f, rel) {
    if (f.size > ARCHIVE_MAX) throw new Error(`l'archive fait ${mo(f.size)} : ouvre-la sur ton ordinateur, puis choisis son dossier`);
    const u8 = new Uint8Array(await f.arrayBuffer());
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let fin = -1;
    for (let i = u8.length - 22; i >= 0 && i >= u8.length - 22 - 65535; i--) if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error('ce n\'est pas une archive ZIP lisible');
    const n = dv.getUint16(fin + 10, true);
    if (n === 0xffff || n > ENTREES_MAX) throw new Error('l\'archive contient trop de fichiers : ouvre-la sur ton ordinateur');
    let p = dv.getUint32(fin + 16, true);
    const dans = rel.replace(/\/?$/, '/');
    /** @type {{ fichier: File, rel: string }[]} */ const sortie = [];
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('archive abîmée');
      const drapeaux = dv.getUint16(p + 8, true), methode = dv.getUint16(p + 10, true);
      const compresse = dv.getUint32(p + 20, true), taille = dv.getUint32(p + 24, true);
      const lnom = dv.getUint16(p + 28, true), lextra = dv.getUint16(p + 30, true), lcom = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const nomBrut = u8.subarray(p + 46, p + 46 + lnom);
      // Le drapeau 11 dit l'UTF-8 ; le Mac l'écrit souvent sans le dire, les vieux outils de Windows écrivent un autre codage
      // (ses accents s'y lisent mal, sans gravité : le nom ne sert qu'à ranger).
      let nom;
      try { nom = new TextDecoder('utf-8', { fatal: !(drapeaux & 0x800) }).decode(nomBrut); } catch { nom = new TextDecoder('windows-1252').decode(nomBrut); }
      p += 46 + lnom + lextra + lcom;
      if (nom.endsWith('/') || nom.startsWith('__MACOSX/')) continue;
      if (drapeaux & 1) throw new Error('l\'archive est protégée par un mot de passe : ouvre-la sur ton ordinateur');
      if (compresse === 0xffffffff || local === 0xffffffff) throw new Error('l\'archive est trop grande pour s\'ouvrir ici : ouvre-la sur ton ordinateur');
      const debut = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const corps = u8.subarray(debut, debut + compresse);
      if (methode !== 0 && methode !== 8) throw new Error('l\'archive est compressée d\'une façon que SkanFact ne lit pas : ouvre-la sur ton ordinateur');
      const contenu = methode === 8 ? await inflater(corps, taille) : new Blob([corps.slice()]);
      const court = nom.split('/').pop() || nom;
      sortie.push({ fichier: new File([contenu], court, { type: TYPES[extension(court)] || '' }), rel: dans + nom });
    }
    return sortie;
  }

  /**
   * Les archives ZIP d'un dossier, ouvertes : leurs fichiers le rejoignent ; une archive qui ne s'ouvre pas reste, avec sa
   * raison (`motif`), que le plan du dossier montre dans « Laissés de côté ».
   * @param {{ fichier: File, rel: string, motif?: string }[]} liste
   */
  async function avecArchives(liste) {
    /** @type {{ fichier: File, rel: string, motif?: string }[]} */ const tous = [];
    for (const x of liste) {
      if (!/\.zip$/i.test(x.fichier.name)) { tous.push(x); continue; }
      try { tous.push(...await ouvrirArchive(x.fichier, x.rel)); } catch (e) { tous.push({ ...x, motif: `archive qui ne s'ouvre pas : ${e instanceof Error ? e.message : String(e)}` }); }
    }
    return tous;
  }

  // ── Le dossier (1.390.310, venu de plateforme/pont.js en 1.390.329 : hors de la première ouverture) ──────────────────
  // Le sélecteur des dossiers du navigateur, ou ce qu'on y glisse (sous-dossiers compris).
  /** @returns {Promise<{ fichier: File, rel: string }[]>} */
  function choisirDossier() {
    return new Promise((resolve) => {
      const i = document.createElement('input');
      i.type = 'file'; i.multiple = true; i.hidden = true; i.setAttribute('webkitdirectory', '');
      i.addEventListener('change', () => { resolve(i.files ? [...i.files].map((f) => ({ fichier: f, rel: f.webkitRelativePath || f.name })) : []); i.remove(); });
      i.addEventListener('cancel', () => { resolve([]); i.remove(); });
      document.body.appendChild(i);
      i.click();
    });
  }
  /** Les entrées glissées (lues pendant le glisser), parcourues ; sans elles, les fichiers glissés. @param {any[]} entrees @param {File[]} fichiers */
  async function fichiersDuDepot(entrees, fichiers) {
    /** @type {{ fichier: File, rel: string }[]} */ const tous = [];
    /** @param {any} entree @param {string} dans */
    const parcourir = async (entree, dans) => {
      if (!entree) return;
      if (entree.isFile) {
        const f = await new Promise((ok, ko) => entree.file(ok, ko)).catch(() => null);
        if (f) tous.push({ fichier: /** @type {File} */ (f), rel: dans + entree.name });
        return;
      }
      if (!entree.isDirectory) return;
      const lecteur = entree.createReader();
      for (;;) {
        const lot = /** @type {any[]} */ (await new Promise((ok, ko) => lecteur.readEntries(ok, ko)).catch(() => []));
        if (!lot.length) break;
        for (const e of lot) await parcourir(e, `${dans}${entree.name}/`);
      }
    };
    if (entrees.some(Boolean)) { for (const e of entrees) await parcourir(e, ''); return tous; }
    return fichiers.map((f) => ({ fichier: f, rel: f.name }));
  }
  /** Le dossier choisi (sans argument) ou glissé, ses archives ZIP ouvertes. @param {any[]} [entrees] @param {File[]} [fichiers] */
  async function dossier(entrees, fichiers) {
    return avecArchives(entrees ? await fichiersDuDepot(entrees, fichiers || []) : await choisirDossier());
  }

  /** @type {any} */ (window).SkanConvertir = { convertir, alleger, ouvrirArchive, avecArchives, dossier };
})();
