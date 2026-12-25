// @ts-check
// Le téléphone, pour l'interface v10 (voir telephone.css). Ce fichier AJOUTE ; il ne touche à rien de ce que fait la v10.
//
// 1. (Retiré en 1.152.0.) Le bouton « Menu » et, en 7, le raccourci des messages : la barre de la maquette « Barre v3 »
//    (plateforme/barre.js) porte la navigation du téléphone à l'entreprise et au Cabinet (ses onglets du bas, « Plus »).
// 2. Les listes en cartes (lot téléphone, 06/10/2026). Une liste de la v10 est un tableau de six à huit colonnes : au
//    téléphone, le statut, le montant et le reste dû étaient coupés à droite, et il fallait deviner qu'on fait glisser
//    le tableau (vu sur le serveur d'essai, dans la liste des factures). Chaque ligne y devient une carte
//    (telephone.css), où chaque case porte le titre de sa colonne. Ce fichier n'écrit que des attributs : `data-cartes`
//    sur un tableau d'au moins quatre colonnes, `data-label` (le titre de la colonne) sur chaque case, `data-tel`
//    « titre » sur la première case qui nomme la ligne et « vide » sur une case sans rien. Les mêmes cases, dans le même
//    ordre, avec les mêmes gestes : une ligne se touche, « Actions » s'ouvre, un titre de colonne trie.
// 3. Les chiffres des cartes (13/10/2026). Au téléphone, deux cartes par rangée : un montant de huit chiffres
//    (« 12 500,000 DT », le prix de vente d'un stock) dépassait de sa carte, qui le coupait. Un montant se lit d'un
//    bloc, il ne passe pas à la ligne : trop long pour sa carte, il se resserre d'un cran, puis d'un second
//    (`data-tel-serre`, telephone.css). Ce qui tient garde la taille de la v10.
// 4. « Aperçu » d'une pièce (1.87.12). Au téléphone, l'aperçu est déjà là, tout en bas sous le formulaire ; le bouton le
//    MASQUAIT, sans que rien ne bouge à l'écran, puis disait « Afficher l'aperçu » (vu en recette le 21/10/2026). Au
//    téléphone, il ouvre l'aperçu en grand, comme « Agrandir » : c'est ce qu'on attend en le touchant.
// 5. Le nom des cases d'une ligne (1.87.19), à toutes les largeurs. La quantité, le prix, la TVA d'une ligne de pièce
//    n'avaient d'autre nom que le titre de leur colonne, que rien ne relie à la case : au clavier, un lecteur d'écran
//    disait « zone d'édition » (vu en recette le 21/10/2026). Chaque case d'un tableau de lignes qui n'a pas de nom
//    reçoit « le titre de sa colonne, ligne N » (`aria-label`, marqué `data-nom-ligne` pour suivre l'ordre des lignes).
//    Les listes de filtre d'une page (l'année, le mois, le statut…) n'avaient pas de nom non plus : chacune garde le
//    même identifiant d'une page à l'autre, qui dit ce qu'elle choisit. Et un titre de champ posé À CÔTÉ de sa case
//    (`<span class="fl">`, l'unité d'une prestation) ne nommait pas la case qui le suit : elle prend son texte, sans la
//    bulle.
// 6. Les bulles des titres de colonne d'une ligne (1.93.0). Au téléphone, l'en-tête d'un tableau de lignes se cache, et
//    chaque case porte son titre juste au-dessus d'elle (1.87.17, 1.87.21) : les bulles « i » de l'en-tête (l'unité, la
//    TVA, la destination, la TVA déductible) partaient avec lui (vu en recette le 21/10/2026). Elles se rangent au-dessus
//    des lignes, une seule fois et non sur chaque ligne, chacune avec ce qu'elle explique : les mêmes bulles, qui
//    s'ouvrent au doigt (`.aide-colonnes`, telephone.css). À l'ordinateur, l'en-tête les porte : rien ne s'ajoute.
// 7. (1.390.143, ENTACHATS-15) Les rangées d'onglets qui débordent. Elles défilent sans barre : au téléphone, les onglets
//    du Stock s'arrêtaient à « Numéros de série », et rien ne disait qu'« Inventaire » existait. Une rangée qui déborde
//    porte `deborde-fin` (ou `deborde-debut`) : un fondu au bord où il reste des onglets (charte.css) ; l'onglet touché
//    vient au milieu, et l'onglet ouvert est amené à l'écran quand la rangée paraît. Les deux applications.
// 8. (1.390.433) Le clavier ouvert. Il couvre le bas de l'écran SANS rétrécir la page (iPhone, et Android depuis 2022) : une
//    fenêtre gardait sa hauteur, « Enregistrer » passait dessous, et il fallait fermer le clavier pour enregistrer. Tant qu'il
//    est là, ce qui se pose par-dessus la page (une fenêtre, la feuille d'une ligne, la recherche) prend la place qui reste
//    (`clavier-dessus`, `--vue-haut`, `--vue` ; telephone.css), et la case qu'on remplit revient à l'écran. Là où le clavier
//    rétrécit la page de lui-même (une application installée), il n'y a rien à reprendre : `clavier` seul le dit.
// 9. (1.390.435) Un petit tableau trop large. À trois colonnes ou moins, il restait un tableau, et son dernier bouton était coupé
//    à droite, sans rien qui le dise (« Avant de clôturer » du Cabinet : « Préparer la déclaration »). S'il dépasse de son
//    cadre, il prend les mêmes cartes ; sans en-tête, chaque ligne s'empile (`data-tel-empile`), son bouton entier dessous.
// 10. (1.390.435) Un message sous le titre. Au doigt, il se posait en haut, sur le titre de la fenêtre ouverte et sur l'en-tête de
//    la caisse : on ne savait plus où l'on était. Il se pose dessous, à côté de la case qu'on remplit et jamais dessus ; un
//    long message à bouton prend toute la largeur, le bouton dessous (sept lignes à l'étroit, trois ainsi).
(function () {
  'use strict';
  // ── Les listes en cartes ──
  const TELEPHONE = window.matchMedia('(max-width: 760px)');
  /** @param {Element} el @param {string} nom @param {string} valeur */
  function poser(el, nom, valeur) {
    if (!valeur) { if (el.hasAttribute(nom)) el.removeAttribute(nom); } else if (el.getAttribute(nom) !== valeur) el.setAttribute(nom, valeur);
  }
  // Le titre d'une colonne : son texte, sans la bulle « i », la flèche du tri ni une case à cocher.
  /** @param {Element} th */
  function titreDe(th) {
    const c = /** @type {Element} */ (th.cloneNode(true));
    c.querySelectorAll('button, input, .sort-ar').forEach((x) => x.remove());
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }
  // Une case qui ne porte qu'une case à cocher (choisir la ligne) ne nomme pas la ligne.
  /** @param {HTMLTableCellElement} td */
  const choix = (td) => !(td.textContent || '').trim() && td.querySelectorAll('input[type=checkbox]').length === 1 && td.querySelectorAll('input, select, button, a').length === 1;
  // (1.143.0) Une date seule ne nomme pas la ligne non plus : la carte d'un achat se titrait « 23/10/2026 », la pièce et
  // le fournisseur venaient dessous (UX 3). La ligne prend le nom de la case suivante, la date reste une case.
  /** @param {HTMLTableCellElement} td */
  const dateSeule = (td) => /^\d{2}\/\d{2}\/\d{4}$/.test((td.textContent || '').trim()) && !td.querySelector('input, select, button, a');
  // (`data-tel-empiler` : un tableau dont la dernière case est une phrase tiendrait, sur vingt lignes d'un mot ; il s'empile toujours.)
  // Le tableau dépasse-t-il de son cadre ? Mesuré tel qu'il est dessiné, une fois par largeur d'écran : en cartes ou empilé, il tient
  // toujours, et le mesurer là le rendrait à ses colonnes à chaque passage.
  /** @param {HTMLTableElement} table */
  function tropLarge(table) {
    const ecran = String(window.innerWidth);
    if (table.dataset.telLarge === ecran || table.dataset.telEmpiler !== undefined) return true;
    if (table.dataset.telLarge) { delete table.dataset.telLarge; poser(table, 'data-cartes', ''); poser(table, 'data-tel-empile', ''); }
    const cadre = table.parentElement;
    if (!cadre || !table.offsetWidth) return false;
    const c = getComputedStyle(cadre), dedans = cadre.clientWidth - Number(c.paddingLeft.replace('px', '')) - Number(c.paddingRight.replace('px', ''));
    if (Math.max(table.offsetWidth, table.scrollWidth) <= dedans + 1) return false;
    table.dataset.telLarge = ecran;
    return true;
  }
  /** @param {HTMLTableElement} table */
  function enCartes(table) {
    const tete = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
    if (!tete || tete.cells.length < 4) {
      const large = tropLarge(table);
      poser(table, 'data-tel-empile', large && !tete ? 'oui' : '');
      poser(table, 'data-cartes', large && tete ? 'oui' : '');
      if (!large || !tete) return;
    }
    poser(table, 'data-cartes', 'oui');
    /** @type {string[]} */ const titres = [];
    for (const th of tete.cells) { titres.push(titreDe(th)); for (let k = 1; k < th.colSpan; k++) titres.push(''); }
    for (const groupe of [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])]) {
      for (const tr of groupe.rows) {
        let col = 0;
        let nommee = false;
        for (const td of tr.cells) {
          const titre = td.colSpan === 1 ? titres[col] || '' : '';
          col += td.colSpan;
          const vide = !(td.textContent || '').trim() && !td.querySelector('input, select, button, a, img, svg, canvas');
          // (1.387.16, issue 10, CABPAIE-35) Une case peut dire qu'elle ne titre pas la carte (`data-tel-nomme="non"`) : une
          // référence courte (« FAR ») passait avant la désignation, qui finissait en dernier.
          const nomme = !vide && !nommee && !choix(td) && !dateSeule(td) && !td.classList.contains('row-actions') && td.dataset.telNomme !== 'non';
          if (nomme) nommee = true;
          poser(td, 'data-tel', vide ? 'vide' : nomme ? 'titre' : '');
          poser(td, 'data-label', nomme ? '' : titre);
          // (1.143.0) Le client ou le fournisseur se lit juste sous les montants : « Type : Facture » passait avant lui (UX 3).
          poser(td, 'data-tel-tiers', !nomme && !vide && /^(client|fournisseur|tiers)( et objet)?$/i.test(titre) ? 'oui' : '');
        }
        // (1.390.67) Le titre de la carte laisse la place des boutons d'en haut : 118 points ne couvraient qu'un bouton, et
        // une relance en porte deux (« Relancer », « Actions ») — l'objet de la facture passait dessous, coupé en plein mot.
        // La place se MESURE (la largeur des boutons change avec leurs mots) ; le titre la reprend par `--tel-actions`.
        const act = tr.querySelector(':scope > td.row-actions');
        const place = act ? Math.ceil(act.getBoundingClientRect().width) : 0;
        const valeur = place ? `${place + 18}px` : '';
        if (tr.style.getPropertyValue('--tel-actions') !== valeur) { if (valeur) tr.style.setProperty('--tel-actions', valeur); else tr.style.removeProperty('--tel-actions'); }
      }
    }
  }
  // ── Les chiffres des cartes ──
  // Le plus petit cran qui fait tenir le chiffre dans sa carte : rien, puis 1, puis 2 (au-delà, le dernier). C'est la
  // CARTE qui se mesure : le chiffre, case de sa grille, s'élargit avec lui et ne déborde jamais de lui-même. Chaque
  // essai se mesure avant l'affichage : on ne voit jamais le chiffre changer de taille.
  /** @param {Element} carte */
  function serrer(carte) {
    const val = carte.querySelector(':scope > .val');
    if (!val) return;
    for (const cran of ['', '1', '2']) {
      poser(val, 'data-tel-serre', cran);
      if (carte.scrollWidth <= carte.clientWidth + 1) return;
    }
  }

  let prevu = 0;
  function passer() {
    prevu = 0;
    if (!TELEPHONE.matches) return;
    // (1.206.0) Une table qui a déjà ses cartes à elle (la Banque du Cabinet) ou qui tient à l'étroit le dit :
    // `data-sans-cartes`. La Banque montrait au téléphone son tableau du bureau tassé en cartes, à côté des siennes.
    for (const t of document.querySelectorAll('table.list:not([data-sans-cartes])')) enCartes(/** @type {HTMLTableElement} */ (t));
    for (const c of document.querySelectorAll('.stats:not(.rangee) > .stat')) serrer(c);
  }
  // Une liste se redessine souvent (un filtre, une page, une ligne réglée) : on repasse avant le prochain affichage,
  // une fois par image, et seulement au téléphone.
  function suivre() {
    new MutationObserver(() => { if (!prevu && TELEPHONE.matches) prevu = requestAnimationFrame(passer); }).observe(document.body, { childList: true, subtree: true });
    TELEPHONE.addEventListener('change', passer);
    passer();
  }

  function apercuEnGrand() {
    document.addEventListener('click', (e) => {
      const t = /** @type {Element | null} */ (e.target);
      if (!TELEPHONE.matches || !t || !t.closest('#pv-toggle')) return;
      const grand = /** @type {HTMLButtonElement | null} */ (document.getElementById('pv-big'));
      if (!grand) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      grand.click();
    }, true);
  }

  // ── Le nom des cases d'une ligne ──
  /** @param {HTMLTableElement} table */
  function nommerLignes(table) {
    const tete = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
    if (!tete) return;
    /** @type {string[]} */ const titres = [];
    for (const th of tete.cells) { titres.push(titreDe(th)); for (let k = 1; k < th.colSpan; k++) titres.push(''); }
    for (const corps of table.tBodies) {
      [...corps.rows].forEach((tr, n) => {
        let col = 0;
        for (const td of tr.cells) {
          const titre = td.colSpan === 1 ? titres[col] || '' : '';
          col += td.colSpan;
          for (const champ of td.querySelectorAll('input:not([type=hidden]), select, textarea')) {
            // Une case qui a déjà un nom (le sien, ou une étiquette) le garde ; seul ce que ce fichier a posé se refait.
            if (champ.hasAttribute('aria-label') && !champ.hasAttribute('data-nom-ligne')) continue;
            if (/** @type {HTMLInputElement} */ (champ).labels?.length) continue;
            const nom = titre ? `${titre}, ligne ${n + 1}` : '';
            poser(champ, 'aria-label', nom);
            poser(champ, 'data-nom-ligne', nom ? 'oui' : '');
          }
        }
      });
    }
  }
  /** @type {Record<string, string>} */
  const FILTRES = { f: 'Filtrer la liste', kind: 'Type de pièce', st: 'Statut', 'c-year': 'Année', 'c-month': 'Mois', 'p-year': 'Année', 's-year': 'Année' };
  function nommerFiltres() {
    for (const [id, nom] of Object.entries(FILTRES)) {
      const el = document.getElementById(id);
      if (el && el.tagName === 'SELECT' && !el.hasAttribute('aria-label') && !/** @type {HTMLSelectElement} */ (el).labels?.length) el.setAttribute('aria-label', nom);
    }
  }
  function lierVoisins() {
    for (const titre of document.querySelectorAll('.field > span.fl')) {
      const champ = titre.nextElementSibling;
      if (!champ || !champ.matches('select, textarea, input:not([type=hidden])')) continue;
      if (champ.hasAttribute('aria-label') && !champ.hasAttribute('data-nom-titre')) continue;
      if (/** @type {HTMLInputElement} */ (champ).labels?.length) continue;
      poser(champ, 'aria-label', titreDe(titre));
      poser(champ, 'data-nom-titre', 'oui');
    }
  }
  // ── Les bulles des titres de colonne d'une ligne ──
  // Les tableaux de lignes dont l'en-tête se cache au téléphone (telephone.css) : ceux d'une pièce et d'une photo relue (les
  // lignes d'un achat s'y touchent : la bulle de chaque case est dans leur feuille).
  /** @param {HTMLTableElement} t */
  const sansEnTete = (t) => t.classList.contains('lignes-doc') || (t.classList.contains('buy-lines') && !!t.querySelector(':scope > #orf-lines'));
  function bullesDesColonnes() {
    for (const t of document.querySelectorAll('table.lines-edit')) {
      const table = /** @type {HTMLTableElement} */ (t);
      const tete = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
      const bulles = tete && TELEPHONE.matches && sansEnTete(table) ? [...tete.querySelectorAll('th .i[data-info]')] : [];
      const avant = table.previousElementSibling;
      let aide = avant && avant.classList.contains('aide-colonnes') ? /** @type {HTMLElement} */ (avant) : null;
      if (!bulles.length) { if (aide) aide.remove(); continue; }
      const cles = bulles.map((x) => /** @type {HTMLElement} */ (x).dataset.info).join(' ');
      if (aide && aide.dataset.cles === cles) continue;
      if (!aide) { aide = document.createElement('p'); aide.className = 'aide-colonnes small muted'; table.before(aide); }
      aide.dataset.cles = cles;
      // Ce qu'explique la bulle : le titre qu'elle porte (« Explication : TVA déductible »), plus clair que l'en-tête
      // abrégé du bureau (« Déduct. »).
      aide.replaceChildren('Les colonnes :', ...bulles.map((x) => {
        const s = document.createElement('span');
        s.append(`${(x.getAttribute('aria-label') || '').replace(/^Explication : /, '') || titreDe(/** @type {Element} */ (x.closest('th')))} `, x.cloneNode(true));
        return s;
      }));
    }
  }
  // ── Les rangées d'onglets qui débordent (7) ──
  const RANGEES = '#view :is([role="tablist"], .pa-seg, .pa-so, #cg-cal .scroll-x, #set-tabs, #c-groupes, .onglets-cab, .cf-onglets, .onglets-f)';
  /** @param {HTMLElement} r */
  function bords(r) {
    const plus = r.scrollWidth > r.clientWidth + 1;
    r.classList.toggle('deborde-debut', plus && r.scrollLeft > 1);
    r.classList.toggle('deborde-fin', plus && r.scrollLeft + r.clientWidth < r.scrollWidth - 1);
  }
  function rangees() {
    for (const x of document.querySelectorAll(RANGEES)) {
      const r = /** @type {HTMLElement} */ (x);
      if (!r.dataset.rangee && r.scrollWidth > r.clientWidth + 1) {
        r.dataset.rangee = '1';
        const ouvert = r.querySelector(':scope > [aria-selected="true"], :scope > .active');
        if (ouvert) r.scrollLeft = Math.max(0, /** @type {HTMLElement} */ (ouvert).offsetLeft - (r.clientWidth - /** @type {HTMLElement} */ (ouvert).offsetWidth) / 2);
      }
      bords(r);
    }
  }
  document.addEventListener('scroll', (e) => { const r = /** @type {HTMLElement} */ (e.target); if (r && r.matches && r.matches(RANGEES)) bords(r); }, true);
  document.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (e.target instanceof Element ? e.target.closest(':is(button, a)') : null);
    const r = b && /** @type {HTMLElement | null} */ (b.parentElement);
    if (!b || !r || !r.matches(RANGEES) || r.scrollWidth <= r.clientWidth + 1) return;
    r.scrollTo({ left: Math.max(0, b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2), behavior: 'smooth' });
  }, true);
  window.addEventListener('resize', rangees);
  // (1.390.400) Sur Android, « retour » ferme le clavier SANS quitter le champ : ce qui s'efface pendant qu'on tape (le pied d'une pièce,
  // « Scanner » et « Enregistrer » de l'inventaire) ne revenait pas. Le clavier refermé, on quitte le champ, comme un iPhone le fait de lui-même.
  const vue = window.visualViewport, racine = document.documentElement;
  let large = 0, plein = 0, ouvert = false;
  // Ce que le clavier laisse voir (8). Une page agrandie à deux doigts se regarde : on n'y touche pas.
  function placeQuiReste() {
    if (!vue) return;
    const couvre = ouvert && Math.abs(vue.scale - 1) < 0.02 && Math.max(racine.clientHeight, window.innerHeight) - vue.height > 100;
    racine.classList.toggle('clavier', ouvert);
    racine.classList.toggle('clavier-dessus', couvre);
    if (!couvre) { racine.style.removeProperty('--vue-haut'); racine.style.removeProperty('--vue'); return; }
    racine.style.setProperty('--vue-haut', `${Math.round(vue.offsetTop)}px`);
    racine.style.setProperty('--vue', `${Math.floor(vue.height)}px`);
  }
  // La case qu'on touche se voit, et une recherche amène ses résultats avec elle : posée tout en bas, « Chercher un client » ne
  // montrait qu'elle, sa liste restait sous le clavier.
  /** @param {Element | null} champ */
  function montrerLaCase(champ) {
    const cherche = champ && champ.closest('.combo-pop, .ed-pq-champ');
    if (cherche) {
      const combo = cherche.closest('.combo');
      if (combo) combo.classList.remove('up');
      cherche.scrollIntoView({ block: 'start' });
    } else if (champ && champ.closest('.modal, .t-feuille, #setup')) champ.scrollIntoView({ block: 'nearest' });
  }
  if (vue && window.matchMedia('(pointer: coarse)').matches) {
    vue.addEventListener('resize', () => {
      const haut = vue.height * vue.scale;
      if (window.innerWidth !== large) { large = window.innerWidth; plein = 0; ouvert = false; }
      plein = Math.max(plein, haut, window.innerHeight);
      const petit = haut < plein * 0.75, champ = document.activeElement;
      if (ouvert && !petit && champ instanceof HTMLElement && champ.matches('input, textarea')) champ.blur();
      ouvert = petit;
      placeQuiReste();
      if (petit) montrerLaCase(champ);
    });
    vue.addEventListener('scroll', () => { if (ouvert) placeQuiReste(); });
    document.addEventListener('focusin', (e) => { if (ouvert && e.target instanceof Element && e.target.closest('.combo-pop, .ed-pq-champ')) montrerLaCase(e.target); });
  }
  // ── Un message sous le titre (10) ──
  const AU_DOIGT = window.matchMedia('(max-width: 760px), (pointer: coarse)');
  function placerLeMessage() {
    const t = document.getElementById('toast');
    if (!t || !t.classList.contains('show')) return;
    t.style.removeProperty('top');
    delete t.dataset.long;
    if (!AU_DOIGT.matches || document.body.classList.contains('scanner-ouvert')) return;
    const texte = /** @type {HTMLElement | null} */ (t.querySelector('.toast-txt'));
    if (t.classList.contains('avec-bouton') && texte && texte.offsetHeight > 62) t.dataset.long = 'oui';
    const fenetres = document.querySelectorAll('#modal-root > * > .modal'), fenetre = fenetres[fenetres.length - 1];
    const titre = fenetre ? fenetre.querySelector('h1, h2, h3') : document.body.classList.contains('mode-caisse') ? document.querySelector('.ct-tete') : null;
    const libre = vue ? vue.offsetTop + vue.height : window.innerHeight, haut = Math.max(t.offsetTop, vue ? vue.offsetTop + 10 : 0);
    let ou = haut;
    /** @param {Element | null} x */
    const dessous = (x) => {
      const r = x && x.getBoundingClientRect();
      if (r && r.height && r.top < ou + t.offsetHeight && r.bottom > ou - 8 && r.bottom + 8 + t.offsetHeight < libre) ou = r.bottom + 8;
    };
    dessous(titre);
    const champ = document.activeElement;
    if (champ && champ.matches('input, select, textarea, .combo-btn')) dessous(champ);
    if (ou !== t.offsetTop) t.style.top = `${Math.round(ou)}px`;
  }
  function suivreLeMessage() {
    // Un refus amène sa case à l'écran en glissant : le titre arrive sous le message après lui. On le replace une fois la page posée,
    // et seulement pendant la première seconde et demie (ensuite, c'est la personne qui fait défiler : le message ne sautille pas).
    let montre = 0, pose = 0;
    const suivi = new MutationObserver(() => { montre = performance.now(); placerLeMessage(); }), t = document.getElementById('toast'), f = document.getElementById('modal-root');
    if (t) suivi.observe(t, { childList: true, attributes: true, attributeFilter: ['class'] });
    if (f) suivi.observe(f, { childList: true });
    document.addEventListener('scroll', () => {
      if (!t || !t.classList.contains('show') || performance.now() - montre > 1500) return;
      window.clearTimeout(pose); pose = window.setTimeout(placerLeMessage, 120);
    }, { capture: true, passive: true });
  }
  let nomsPrevus = 0;
  function nommer() { nomsPrevus = 0; rangees(); for (const t of document.querySelectorAll('table.lines-edit')) nommerLignes(/** @type {HTMLTableElement} */ (t)); nommerFiltres(); lierVoisins(); bullesDesColonnes(); }
  function suivreLesLignes() {
    new MutationObserver(() => { if (!nomsPrevus) nomsPrevus = requestAnimationFrame(nommer); }).observe(document.body, { childList: true, subtree: true });
    TELEPHONE.addEventListener('change', bullesDesColonnes);
    nommer();
  }

  function demarrer() { suivre(); apercuEnGrand(); suivreLesLignes(); suivreLeMessage(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
