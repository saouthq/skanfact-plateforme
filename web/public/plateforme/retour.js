// @ts-check
// Le bouton « Retour » du téléphone (1.390.431 ; docs/telephone.md, « Le bouton Retour »), à l'entreprise et au Cabinet.
//
// Sur Android, « Retour » est le geste le plus courant : il ferme ce qui est ouvert. Ici, il changeait la page SOUS la
// fenêtre restée ouverte (« Nouveau client » se retrouvait par-dessus l'Accueil), et la saisie en cours semblait perdue.
//
// Le principe : dès qu'une fenêtre, une feuille ou un menu s'ouvre, l'historique du navigateur reçoit UN cran de plus, à
// la même adresse. « Retour » descend de ce cran : la page ne bouge pas, et ce qui est au-dessus se ferme par le geste
// que chaque fenêtre connaît déjà (Échap), avec ses questions (« Abandonner cette saisie ? »). La feuille d'une ligne n'a pas
// de question : « Retour » y fait comme un toucher à côté, ce qui a été tapé est gardé (1.390.449). S'il reste quelque chose
// d'ouvert, le cran se repose. Fermée par son bouton, une fenêtre laisse son cran : la prochaine s'en sert, et un « Retour »
// qui n'a plus rien à fermer le saute, jamais une pression pour rien.
//
// Au doigt (téléphone, tablette), pour tout ce qui s'ouvre. À la souris (1.390.493), pour les vraies fenêtres seulement : la
// flèche du navigateur, Alt + ← et le bouton de la souris changeaient la page SOUS « Ctrl K » ou « Écrire à plusieurs
// clients » restés ouverts. Un menu, une liste, une bulle n'ajoutent rien à l'historique d'un ordinateur.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  const AU_DOIGT = window.matchMedia('(pointer: coarse), (max-width: 760px)');
  const CRAN = 'skCran', SOCLE = 'skSocle', GARDE = 'skanfact.retour.sauter';

  /** @param {string} s @returns {HTMLElement | null} */
  const un = (s) => document.querySelector(s);
  /** @param {string} s */
  const clic = (s) => () => { const b = un(s); if (b) b.click(); };
  // Ce qui s'ouvre par-dessus la page, dans les deux applications. `geste` : quand ce n'est pas Échap. `champ` : une liste
  // que sa case tient, et qui écoute Échap là. `cote` : ce qui se ferme d'un toucher à côté, si Échap n'y a rien fait.
  // `fenetre` : une vraie fenêtre, qui se ferme de « Retour » à la souris aussi.
  /** @type {{ sel: string, geste?: () => void, cote?: boolean, champ?: boolean, fenetre?: boolean }[]} */
  const COUCHES = [
    // Les fenêtres, les feuilles et les aperçus en grand.
    { sel: '#modal-root > *', fenetre: true }, { sel: '.scanner-photo', fenetre: true }, { sel: '.msg-fenetre-fond', fenetre: true }, { sel: '#palette-root', champ: true, fenetre: true }, { sel: '.t-voile', geste: clic('.t-voile') },
    { sel: '#pv-full', fenetre: true }, { sel: '.pc-grand', fenetre: true }, { sel: '.panneau-h' }, { sel: '#tb-fiche', cote: true }, { sel: '.fd-pop', cote: true }, { sel: '.visite-bulle' },
    // La barre : « Créer », « Plus », le tiroir de la tablette, ses menus.
    { sel: '.sb-voile' }, { sel: '.sb-feuille' }, { sel: '.sb-pop' }, { sel: '.sb-panneau' }, { sel: '.sb-plus' }, { sel: '.sb-tiroir-voile' }, { sel: '#dos-menu' },
    // Les menus, les listes et les bulles.
    { sel: '.row-menu', cote: true }, { sel: '.more-list', cote: true }, { sel: '.ed-pop' }, { sel: '#info-pop' },
    { sel: '.combo-pop', champ: true, cote: true }, { sel: '.sugg-pop', champ: true, cote: true }, { sel: '.cal-pop', champ: true, cote: true }, { sel: '.lm-pop', champ: true, cote: true },
    { sel: '.msg-menu', cote: true }, { sel: '.msg-promesse-pop', cote: true }, { sel: '#cs-menu' },
    // La caisse : le ticket déplié, puis ses étapes (le paiement, la monnaie rendue, le comptage du tiroir).
    { sel: '#cs-ticket.ouvert', geste: clic('#cs-ticket-tirer') }, { sel: '#cs-paiement', geste: clic('#cs-revenir') },
    { sel: '#cs-rendu-ecran', geste: clic('#cs-nouvelle') }, { sel: '#cs-revenir-vente', geste: clic('#cs-revenir-vente') },
  ];
  const TOUTES = COUCHES.map((c) => c.sel).join(', ');
  const FENETRES = COUCHES.filter((c) => c.fenetre).map((c) => c.sel).join(', ');

  /** @param {Element} el */
  const visible = (el) => el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  // La hauteur d'une couche : le `z-index` de son ancêtre le plus haut placé (c'est lui qui la range devant ou derrière).
  /** @param {Element} el */
  const hauteur = (el) => {
    let z = 0;
    for (let x = /** @type {Element | null} */ (el); x && x !== document.body; x = x.parentElement) { const v = Number(getComputedStyle(x).zIndex); if (Number.isFinite(v)) z = v; }
    return z;
  };
  // Ce qui est ouvert par-dessus tout le reste : la plus haute ; à hauteur égale, celle qui est DANS l'autre, sinon la dernière posée.
  /** @returns {Element | null} */
  function dessus() {
    let choisie = null, h = -1;
    for (const el of document.querySelectorAll(TOUTES)) {
      if (!visible(el)) continue;
      const z = hauteur(el);
      if (z >= h) { choisie = el; h = z; }   // l'ordre du document : l'enfant et la dernière posée viennent après
    }
    return choisie;
  }

  // ── Le cran de l'historique ──
  /** @returns {Record<string, any>} */
  const etat = () => { const s = history.state; return s && typeof s === 'object' ? s : {}; };
  // L'entrée où l'on est porte-t-elle un cran ? Retenu : au « Retour », `history.state` dit déjà l'entrée d'arrivée.
  let surCran = !!etat()[CRAN];
  // Le rang de l'entrée dans l'historique, quand le navigateur le dit (Chrome).
  const rang = () => { const n = w.navigation && w.navigation.currentEntry; return n ? n.index : -1; };
  let rangCran = surCran ? rang() : -1;
  function verifier() {
    if (etat()[CRAN] || (!AU_DOIGT.matches && !un(FENETRES))) return;
    const quoi = dessus();
    if (!quoi || (!AU_DOIGT.matches && !quoi.matches(FENETRES))) return;
    try {
      const e = etat(), n = e[SOCLE] || Date.now() + Math.random();
      // Le navigateur rend à chaque entrée l'endroit où elle était défilée : descendre du cran ramenait la page là où la
      // PREMIÈRE fenêtre s'était ouverte. La page ne bouge pas, elle n'a rien à retrouver.
      const defile = history.scrollRestoration;
      history.replaceState({ ...e, [SOCLE]: n }, '');
      history.scrollRestoration = 'manual';
      history.pushState({ ...e, [CRAN]: n, [SOCLE]: undefined }, '');
      history.scrollRestoration = defile;
      surCran = true; rangCran = rang();
    } catch { /* un historique qui ne s'écrit pas : « Retour » change de page, comme avant */ }
  }

  // ── Fermer ce qui est au-dessus ──
  /** @param {Element} el */
  function fermer(el) {
    const c = COUCHES.find((x) => el.matches(x.sel));
    if (c && c.geste) { c.geste(); return; }
    // Échap part de la couche : dans une case de recherche remplie, il ne ferait que vider la case.
    const ici = document.activeElement;
    const de = c && c.champ ? (ici && ici !== document.body ? ici : el.querySelector('input') || (el.parentElement && el.parentElement.querySelector('input')) || el) : el;
    de.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    if (!c || !c.cote || !visible(el)) return;
    const cible = un('#tb-fiche-voile') || document.body;
    for (const t of ['mousedown', 'mouseup', 'click']) cible.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }));
  }

  // ── Une page remplacée (« Nouveau devis » devient le devis enregistré) ──
  // L'entrée sous le cran porte encore l'adresse d'avant : « Retour » y rouvrirait une pièce vierge. Elle se saute.
  /** @returns {number[]} */
  const aSauter = () => { try { return JSON.parse(sessionStorage.getItem(GARDE) || '[]'); } catch { return []; } };
  function remplace() {
    const n = etat()[CRAN];
    if (!n) return;
    try { sessionStorage.setItem(GARDE, JSON.stringify([...aSauter(), n].slice(-30))); } catch { /* sans stockage : comme avant */ }
  }
  /** @type {string[]} */
  let taire = [];
  window.addEventListener('hashchange', (e) => {
    const i = taire.indexOf(e.newURL);
    if (i < 0) return;
    taire.splice(i, 1); e.stopImmediatePropagation();
  });

  let rattrape = false;
  window.addEventListener('popstate', (e) => {
    const s = etat(), revient = rattrape, avant = surCran || revient;
    // Deux « Retour » de suite sans toucher l'écran : Chrome saute le socle d'un cran posé sans geste, et la page changeait
    // sous la question « Abandonner cette saisie ? ». On revient sur le socle, et le second « Retour » ferme la question.
    const saute = surCran && !s[CRAN] && !s[SOCLE] && rangCran > 1 && rang() >= 0 && rang() < rangCran - 1 && !!dessus();
    surCran = !!s[CRAN]; rattrape = false;
    if (surCran) { rangCran = rang(); return; }
    if (saute) {
      e.stopImmediatePropagation();
      rattrape = true;
      taire = [location.href];
      history.go(rangCran - 1 - rang());
      return;
    }
    if (!s[SOCLE]) return;
    if (aSauter().includes(s[SOCLE])) {
      e.stopImmediatePropagation();
      const ici = location.href;
      taire = [ici];
      history.back();
      // Rien derrière elle (l'application s'est ouverte là) : la page se dessine, plutôt qu'un écran qui n'est plus à son adresse.
      setTimeout(() => { if (location.href === ici && etat()[SOCLE] === s[SOCLE]) { taire = []; window.dispatchEvent(new HashChangeEvent('hashchange', { newURL: ici, oldURL: ici })); } }, 600);
      return;
    }
    if (!avant) return;                 // on n'arrive pas du cran : une page qu'on rouvre
    e.stopImmediatePropagation();       // la même page, à la même adresse : personne n'a rien à redessiner
    if (revient) taire = [location.href];   // l'adresse a changé deux fois pour revenir au même endroit : rien à dire
    const el = dessus();
    if (!el) { history.back(); return; }
    fermer(el);
    setTimeout(verifier, 0);
  });

  // ── Voir ce qui s'ouvre ── (un dessin d'écran au plus)
  let prevu = 0;
  const regarder = new MutationObserver(() => { if (!prevu) prevu = requestAnimationFrame(() => { prevu = 0; verifier(); }); });
  const suivre = () => regarder.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', suivre); else suivre();

  w.SkanRetour = { remplace, dessus };
})();
