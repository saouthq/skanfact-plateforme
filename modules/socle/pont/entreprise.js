// @ts-check
// Le pont du socle, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'on demande de neuf au pont s'écrit ici, assemblé
// à sa suite). (1.390.388, Y18) Les droits de la personne suivent le serveur PENDANT que la page est ouverte.
//
// Le serveur juge chaque demande avec les rôles du jour ; la page, elle, gardait ceux de son ouverture : le menu, les listes et
// les gestes d'un rôle retiré restaient jusqu'au rechargement. Deux moments suffisent à le savoir :
//   - un refus du serveur (`skanfact-refus` : interdit, ou introuvable pour qui n'est plus de l'entreprise) : on lui demande tout
//     de suite quels rôles il connaît ;
//   - la relecture que la page fait déjà toutes les deux minutes et au retour sur l'onglet (`skanfact-relu`).
// Un droit en moins : la page se vide, dit pourquoi, et se relit (`skanfact-droits`, app-2.js). Un droit EN PLUS ne coupe
// personne : il se voit à la prochaine ouverture.
// (1.390.391) On compare ce que les rôles OUVRENT, pas leurs noms : un rôle retiré qui n'ouvrait rien de plus ne change rien.
// Et l'écran garde la main (`preventDefault`) tant qu'une saisie encore permise est ouverte : on le lui redemande à la page
// suivante et à la relecture suivante, jamais pendant un envoi.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle) return;
  const pont = w.Socle.porte('pont');
  let enCours = false, fini = false, luLe = Date.now();
  /** @type {any} */ let tenu = null; // ce que l'écran a fait attendre
  /** @param {any} detail */
  const fermer = (detail) => {
    if (fini) return;
    fini = window.dispatchEvent(new CustomEvent('skanfact-droits', { detail, cancelable: true }));
    tenu = fini ? null : { droits: detail.droits };
  };
  // Ce que la personne pouvait à l'ouverture et ne peut plus : une partie qui ne se lit plus, ou ne s'écrit plus ; un pouvoir.
  /** @param {any} d */
  const perdu = (d) => {
    const a = w.skanfact.droitsDossier(), liste = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
    return liste(d.cachees).some((/** @type {string} */ x) => !a.cachees.includes(x))
      || (d.tout === false && (!a.ecrivables || a.ecrivables.some((/** @type {string} */ x) => !liste(d.ecrivables).includes(x))))
      || ['responsable', 'messagerie', 'proprietaire', 'caisse', 'validerInventaire', 'choisirSeries', 'couts'].some((x) => a[x] === true && d[x] === false)
      || (!a.paieCachee && d.paieCachee === true);
  };
  /** @param {any} droits @param {boolean} [refusee] une écriture vient d'être refusée */
  const comparer = (droits, refusee) => {
    luLe = Date.now();
    if (!pont.rolesLus() || !droits || !Array.isArray(droits.roles)) return;
    if (perdu(droits)) fermer({ droits, refusee: !!refusee }); else tenu = null;
  };
  window.addEventListener('skanfact-relu', (e) => comparer(/** @type {CustomEvent} */ (e).detail));
  window.addEventListener('skanfact-refus', async (e) => {
    // Un refus pendant l'ouverture, ou pendant cette question-ci, ne relance rien. Des lectures refusées sont ordinaires (ce que
    // le rôle n'a jamais lu : la messagerie, les livres) : elles ne redemandent pas ce qui vient d'être lu.
    const lecture = /** @type {CustomEvent} */ (e).detail === 'GET';
    if (enCours || fini || !pont.rolesLus() || (lecture && Date.now() - luLe < 20_000)) return;
    enCours = true;
    try {
      comparer((await pont.appel('GET', pont.lectureDepuis())).droits, !lecture);
    } catch (x) {
      // Le dossier lui-même se refuse : la personne n'est plus de l'entreprise. Une coupure ou une panne ne décide de rien.
      if ([403, 404].includes(/** @type {any} */ (x).statut)) fermer({ sorti: true });
    } finally { enCours = false; }
  });
  const revoir = () => {
    if (!tenu || fini) return;
    if (pont.dossier.etat().occupe) setTimeout(revoir, 1000); else fermer(tenu);
  };
  window.addEventListener('hashchange', () => { if (tenu) setTimeout(revoir, 60); });
  window.addEventListener('skanfact-droits-revoir', revoir);

  // (01/01/2027 ; docs/hors-ligne.md, H19) Ce qu'un autre poste a enregistré entre dans la page sans la recharger, objet par objet. Ce que CE poste a changé et
  // pas encore envoyé reste le sien : il revient dans `reste`, et l'enregistrement réunira les deux (H16). Un objet déjà connu garde sa place en mémoire, et
  // chaque liste l'ordre du serveur : sinon l'enregistrement suivant lui renverrait des rangs. Rend `{ pris, reste }`, ou null si un envoi est en route.
  /** @param {any} r une réponse du serveur : les objets changés (`objets`) et retirés (`retires`) depuis une lecture @param {boolean} [seuls] ce que la page n'a jamais eu, seulement */
  const prendreDuServeur = (r, seuls) => {
    const data = w.__data, d = pont.dossier, C = w.SkanCore;
    if (!data || d.etat().occupe) return null;
    // Au format d'aujourd'hui, comme à l'ouverture : l'autre poste peut avoir un écran plus ancien ; et ce que l'ouverture a complété ici (un réglage neuf, sa
    // valeur de départ) n'est pas un changement. `seul` : un réglage, un objet qui n'est dans aucune liste ; sans contenu, sa valeur de départ.
    const auFormat = (/** @type {string} */ nom, /** @type {boolean} */ seul, /** @type {any} */ contenu) => {
      const m = C.migrateData(contenu === undefined ? { company: data.company } : { company: data.company, [nom]: seul ? d.decoder(contenu) : [d.decoder(contenu)] })[nom];
      return seul ? m : (m || [])[0];
    };
    /** @type {any[]} */ const pris = [], /** @type {any[]} */ reste = [], /** @type {Map<string, Map<string, any>>} */ listes = new Map();
    for (const o of [...(r.retires || []), ...r.objets]) {
      const cle = `${o.collection}\u0000${o.cle}`, v = d.vu(cle), parti = o.contenu === undefined;
      if (parti ? seuls || !v : v && (seuls || v.revision >= o.revision)) continue;
      const seul = o.collection === '_racine', nom = seul ? o.cle : o.collection;
      if (!seul && !listes.has(nom)) listes.set(nom, new Map((data[nom] = data[nom] || []).map((/** @type {any} */ x) => [x && x.id, x])));
      const avant = seul ? data[nom] : listes.get(nom)?.get(o.cle), neuf = auFormat(nom, seul, o.contenu);
      if (JSON.stringify(avant) !== JSON.stringify(auFormat(nom, seul, v ? JSON.parse(v.json) : undefined))) { reste.push(o); continue; }
      if (seul) data[nom] = C.garderLesObjets({ x: avant }, { x: neuf }).x;
      else if (parti) data[nom].splice(data[nom].indexOf(avant), 1);
      else if (avant) C.garderLesObjets(avant, neuf);
      else data[nom].push(neuf);
      pris.push(o);
      if (parti) d.oublier(cle); else d.tenir(o.collection, o);
    }
    const rang = (/** @type {string} */ c, /** @type {any} */ x) => { const v = d.vu(`${c}\u0000${x.id}`); return v && v.rang != null ? v.rang : Infinity; };
    for (const c of listes.keys()) data[c].sort((/** @type {any} */ a, /** @type {any} */ b) => (rang(c, a) === rang(c, b) ? 0 : rang(c, a) - rang(c, b)));
    if (pris.length) d.garder();
    return { pris, reste };
  };
  w.skanfact.prendreDuServeur = prendreDuServeur;
  // Ce que la relecture de toutes les deux minutes a trouvé (`skanfact-ailleurs`). La suivante part de là, sauf s'il reste à prendre (`seuls`).
  w.skanfact.prendreDAilleurs = (/** @type {any} */ lu, /** @type {boolean} */ seuls) => { const p = prendreDuServeur(lu, seuls); if (p && !seuls) pont.dossier.avancer(lu); return p; };

  // (1.390.370 ; docs/catalogue.md, « L'image ») La photo d'un article : réduite ICI à un carré de 240 points (quelques Ko, au lieu des 4 Mo
  // d'un téléphone), puis déposée. Le catalogue et la caisse les demandent par lots ; une photo lue se garde le temps de la page, et sur « mon
  // ordinateur » dans la réserve du navigateur : elle revient sans réseau. (1.390.482) Elle était avec la caisse, et ne se posait que là.
  const COTE = 240;
  /** @type {Map<string, string>} */ const photosLues = new Map();
  const RESERVE = 'skanfact-photos';
  const reserve = async () => (w.SkanPoste?.garde?.() && 'caches' in window ? caches.open(RESERVE).catch(() => null) : null);
  /** @param {string} photo */
  const cleDePhoto = (photo) => new URL(`/photo-article/${photo}`, location.origin).href;
  // (1.390.482) Lue comme une image de la page : une photo de téléphone prise debout reste debout sur tous les navigateurs. Recadrée en carré ; `entiere`
  // (1.390.513) : une photo d'usine y tient d'un bord à l'autre, sinon un article tout en longueur perdrait ses deux bouts.
  /** @param {Blob} f @param {string} illisible @param {boolean} [entiere] @returns {Promise<{ vue: string, deposer: () => Promise<string> }>} */
  const reduire = async (f, illisible, entiere) => {
    const img = new Image(), lien = URL.createObjectURL(f);
    img.src = lien;
    await img.decode().catch(() => { throw new Error(illisible); }).finally(() => URL.revokeObjectURL(lien));
    const c = document.createElement('canvas'); c.width = COTE; c.height = COTE;
    const l = img.naturalWidth, ht = img.naturalHeight, cote = entiere ? Math.max(l, ht) : Math.min(l, ht), dessin = c.getContext('2d');
    if (!dessin) throw new Error('Ce navigateur ne sait pas réduire la photo.');
    // Un fond blanc : un détourage transparent deviendrait noir en JPEG.
    dessin.fillStyle = '#fff'; dessin.fillRect(0, 0, COTE, COTE);
    dessin.drawImage(img, (l - cote) / 2, (ht - cote) / 2, cote, cote, 0, 0, COTE, COTE);
    const vue = c.toDataURL('image/jpeg', 0.82), blob = await new Promise((fait) => c.toBlob(fait, 'image/jpeg', 0.82));
    return { vue, deposer: async () => {
      const [fiche] = await w.skanfact.addAttachments('', [new File([/** @type {Blob} */ (blob)], 'photo-article.jpg', { type: 'image/jpeg' })]);
      photosLues.set(fiche.file, vue);
      return fiche.file;
    } };
  };
  w.skanfact.photoDuFichier = (/** @type {Blob} */ f) => reduire(f, 'Cette image ne se lit pas.', true);
  w.skanfact.choisirPhotoArticle = () => new Promise((ok, ko) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp'; i.hidden = true;
    i.oncancel = () => { i.remove(); ok(null); };
    i.onchange = async () => {
      const f = i.files?.[0]; i.remove();
      if (!f) { ok(null); return; }
      try { ok(await (await reduire(f, `« ${f.name} » ne se lit pas comme une photo : choisis une image JPEG, PNG ou WebP.`)).deposer()); } catch (e) { ko(e); }
    };
    document.body.append(i);
    i.click();
  });
  // Les photos de ces articles, par identifiant de photo ; celles qui ne viennent pas (sans réseau) manquent, sans erreur.
  w.skanfact.photosArticles = async (/** @type {{ id: string, photo?: string }[]} */ articles) => {
    const avec = articles.filter((a) => a.photo);
    let manquent = avec.filter((a) => !photosLues.has(String(a.photo)));
    const r = manquent.length ? await reserve() : null;
    if (r) {
      await Promise.all(manquent.map(async (a) => { const lue = await r.match(cleDePhoto(String(a.photo))).catch(() => null); if (lue) photosLues.set(String(a.photo), await lue.text()); }));
      manquent = manquent.filter((a) => !photosLues.has(String(a.photo)));
    }
    if (manquent.length) {
      const lues = await pont.appel('GET', `/catalogue/photos?articles=${manquent.map((a) => encodeURIComponent(a.id)).join(',')}`).catch(() => ({ photos: [] }));
      for (const l of lues.photos) {
        const adresse = `data:${l.type};base64,${l.contenu}`;
        photosLues.set(l.photo, adresse);
        if (r) void r.put(cleDePhoto(l.photo), new Response(adresse)).catch(() => undefined);
      }
    }
    return Object.fromEntries(avec.filter((a) => photosLues.has(String(a.photo))).map((a) => [a.photo, photosLues.get(String(a.photo))]));
  };
})();
