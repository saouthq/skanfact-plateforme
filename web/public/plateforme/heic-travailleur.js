// (1.390.329) Le lecteur des photos d'iPhone (HEIC, HEIF), dans un travailleur à part : libheif (tiers/libheif, LGPL) lit
// la photo et rend ses points (RGBA), que plateforme/convertir.js dessine en JPEG. Rien ne part : tout se fait ici.
'use strict';
// Le travailleur n'a ni `document` ni `window` : ses outils (importScripts, la bibliothèque, postMessage) se prennent sur `self`.
/** @type {any} */ const ici = self;
ici.importScripts('../tiers/libheif/libheif-bundle.js');
/** @type {any} */ let lib = null;
ici.onmessage = (/** @type {MessageEvent} */ e) => {
  const { id, octets } = e.data;
  /** @type {any[]} */ let images = [];
  const libere = () => { for (const x of images) { try { x.free(); } catch { /* déjà libérée */ } } };
  try {
    lib ??= ici.libheif();
    images = new lib.HeifDecoder().decode(new Uint8Array(octets));
    if (!images || !images.length) throw new Error('la photo ne contient aucune image');
    const im = images[0], largeur = im.get_width(), hauteur = im.get_height();
    im.display({ data: new Uint8ClampedArray(largeur * hauteur * 4), width: largeur, height: hauteur }, (/** @type {any} */ r) => {
      libere();
      if (!r) { ici.postMessage({ id, erreur: 'la photo d\'iPhone ne se lit pas (abîmée ?)' }); return; }
      ici.postMessage({ id, largeur, hauteur, data: r.data }, [r.data.buffer]);
    });
  } catch (err) {
    libere();
    ici.postMessage({ id, erreur: err instanceof Error ? err.message : String(err) });
  }
};
