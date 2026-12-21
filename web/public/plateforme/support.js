// @ts-check
// Le support de SkanFact, dans l'application de l'entreprise (Support S1 ; docs/support.md ; serveur/support ; base
// 0095). La page « Tes demandes au support » (#/support) : chaque demande de la personne, la conversation avec l'équipe,
// y répondre, dire que c'est réglé ; et ce qui attend, partout ailleurs : la pastille de l'Aide et le bandeau en haut de
// chaque page. La fenêtre « Écrire au support » est celle de la v10 (web/v10/support.txt) : ce module lit, écrit et
// dessine, la page lui fournit le reste.
//
// La réponse de l'équipe se lit ICI. L'e-mail qui prévient (serveur/support/postier.ts) ne porte ni la réponse, ni son
// auteur, ni l'entreprise : la personne revient dans SkanFact pour la lire. Chacun ne voit que SES demandes : celles d'un
// collègue restent les siennes (la base le tient, 0095).
// (1.390.351, L18) Ce fichier ne garde que ce qui se pose dès l'ouverture (le bandeau, la pastille) ; la page des demandes
// vit dans support-page.js, chargée quand on l'ouvre.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  /** @param {unknown} x */
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // Le numéro qu'on se dit au téléphone, le même que dans la console (« S-0214 »).
  /** @param {number} n */
  const ref = (n) => `S-${String(n).padStart(4, '0')}`;

  // ── Ce qui attend : la pastille de l'Aide et le bandeau ───────────────────────────────────────────────────────────
  // La dernière lecture de `/support/attente` : les demandes dont la réponse n'est pas lue (`aLire`).
  /** @type {{ demandes: number, aLire: { id: string, numero: number, sujet: string }[] } | null} */
  let attente = null;
  const surLaPage = () => /^#\/support(\/|$)/.test(location.hash);

  /** @param {HTMLElement | null} view */
  function poser(view) {
    if (!view) return;
    const deja = /** @type {HTMLElement | null} */ (view.querySelector(':scope > .sup-bandeau'));
    const lire = attente && Array.isArray(attente.aLire) ? attente.aLire : [];
    const premier = lire[0];
    // Sur la page des demandes, c'est la page qui le dit : pas de bandeau au-dessus d'elle.
    if (!premier || surLaPage()) { if (deja) deja.remove(); return; }
    const cle = lire.map((x) => x.id).join(',');
    if (deja && deja.dataset.cle === cle) return;
    if (deja) deja.remove();
    const el = document.createElement('div');
    el.className = 'banner info sup-bandeau';
    el.setAttribute('role', 'status');
    el.dataset.cle = cle;
    el.innerHTML = `<span class="sup-bandeau-texte">${lire.length === 1
      ? `L'équipe SkanFact a répondu à ta demande ${esc(ref(premier.numero))}, « ${esc(premier.sujet)} ».`
      : `L'équipe SkanFact a répondu à ${lire.length} de tes demandes.`}</span>
      <a class="btn btn-sm" href="#/support/${encodeURIComponent(premier.id)}">${lire.length === 1 ? 'Lire la réponse' : 'Lire les réponses'}</a>`;
    view.insertBefore(el, view.firstChild);
  }

  // Ce que le serveur dit qui attend : la pastille de l'Aide (le nombre de réponses à lire) et le bandeau de la page.
  /** @param {any} a */
  function noter(a) {
    attente = a && typeof a === 'object' ? { demandes: Number(a.demandes) || 0, aLire: Array.isArray(a.aLire) ? a.aLire : [] } : null;
    const p = document.getElementById('nav-support');
    const n = attente ? attente.aLire.length : 0;
    if (p) { p.hidden = !n; p.textContent = n ? String(n) : ''; p.title = n ? `${n > 1 ? `${n} réponses` : 'Une réponse'} du support t'attend${n > 1 ? 'ent' : ''}` : ''; }
    poser(document.getElementById('view'));
  }

  // (1.390.351, L18 ; docs/leger.md) La page « Tes demandes au support » (support-page.js) ne part plus avec la première
  // ouverture : elle se charge quand on l'ouvre, à côté de ce fichier (l'entreprise et le Cabinet). Le bandeau et la
  // pastille, eux, restent ici : ils se posent dès l'ouverture. Sans réseau, la page le dit et la suivante réessaie.
  const ICI = document.currentScript instanceof HTMLScriptElement ? document.currentScript.src : location.href;
  /** @type {Promise<boolean> | null} */ let chargement = null;
  // Le script et sa feuille, posée juste après support.css (sa place dans la cascade) : la page attend les deux.
  /** @param {'script' | 'link'} quoi @param {string} nom @returns {Promise<boolean>} */
  const poserFichier = (quoi, nom) => new Promise((ok) => {
    const e = document.createElement(quoi);
    const adresse = new URL(nom, ICI).href;
    if (e instanceof HTMLScriptElement) { e.src = adresse; document.head.appendChild(e); } else if (e instanceof HTMLLinkElement) {
      e.rel = 'stylesheet';
      e.href = adresse;
      const voisine = [...document.querySelectorAll('link[rel="stylesheet"]')].find((x) => x instanceof HTMLLinkElement && /\/plateforme\/support\.css$/.test(new URL(x.href).pathname));
      if (voisine) voisine.after(e); else document.head.appendChild(e);
    }
    e.onload = () => ok(true);
    e.onerror = () => { e.remove(); ok(false); };
  });
  const charger = () => (w.SkanSupportPage ? Promise.resolve(true) : (chargement = chargement
    || Promise.all([poserFichier('script', 'support-page.js'), poserFichier('link', 'support-page.css')]).then(([s, f]) => {
      if (s && f && w.SkanSupportPage) return true;
      chargement = null;
      return false;
    })));
  /** @param {HTMLElement} el @param {any} o @returns {{ arreter: () => void }} */
  function page(el, o) {
    if (w.SkanSupportPage) return w.SkanSupportPage(el, o);
    /** @type {{ arreter: () => void } | null} */ let ouverte = null;
    let arretee = false;
    el.innerHTML = '<div class="sup-page"><p class="small muted" role="status">Ouverture de tes demandes…</p></div>';
    void charger().then((ok) => {
      if (arretee || !el.isConnected) return;
      if (ok) { ouverte = w.SkanSupportPage(el, o); return; }
      el.innerHTML = '<div class="sup-page"><div class="panel sup-vide"><b>Tes demandes ne se sont pas ouvertes.</b>'
        + '<p>Vérifie la connexion, puis rouvre cette page.</p></div></div>';
    });
    return { arreter: () => { arretee = true; if (ouverte) ouverte.arreter(); } };
  }

  w.SkanSupport = { page, noter, poser, ref, attente: () => attente };
})();
