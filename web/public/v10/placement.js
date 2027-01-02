// La hauteur d'une fenêtre — PARTAGÉE par les deux applications.
//
// Skander, en regardant la question « Revoir l'assistant ? » : « le toast de confirmation est trop
// haut, il devrait être au milieu non ? ». Oui, pour une question COURTE : ancrée à 10 % du haut,
// une confirmation de 160 px laissait six cents pixels de vide sous elle, et paraissait pendre au
// bord de l'écran. Mais une fenêtre LONGUE (la fiche d'un client, un paiement) doit rester ancrée
// en haut : centrée, elle se RECENTRE en grandissant, et le bouton qu'on visait remonte sous le
// curseur au moment du clic — le défaut que la 10.12.0 avait corrigé en ancrant tout en haut.
//
// La règle tient les deux : à l'ouverture, la fenêtre se pose à son CENTRE OPTIQUE — quatre dixièmes
// de l'espace libre au-dessus, six en dessous, parce que l'œil situe le milieu d'un écran un peu
// au-dessus du milieu géométrique. Ensuite elle ne bouge plus : elle grandit vers le bas, et ne
// remonte que si elle allait sortir de l'écran, jamais pour se recentrer. Une fenêtre haute tombe
// naturellement sur la hauteur minimale (`--haut-fenetre`) ; une question tombe au milieu du regard.
// Une seule règle, pour toutes les fenêtres des deux applications.
//
// La palette (Ctrl K) et l'assistant n'y passent PAS : la palette grandit avec ses résultats et doit
// garder son champ de recherche immobile (c'est la convention de toute palette de commandes), et
// l'assistant change de hauteur à chaque étape — centré, son en-tête sauterait d'un écran à l'autre.
(function (global) {
  'use strict';

  // Ce qui est placé : la fenêtre dans son fond.
  const CIBLES = '.modal-bg > .modal';
  const PART_AU_DESSUS = 0.4;

  // PUR, et c'est lui que les tests jouent : le haut d'une fenêtre de hauteur `h` dans un écran de
  // hauteur `H`, entre une marge haute `min` (jamais plus haut) et une marge basse `bas`.
  function hautOptique(h, H, min, bas) {
    const optique = Math.round((H - h) * PART_AU_DESSUS);
    const tientDessous = Math.round(H - bas - h);
    return Math.max(min, Math.min(optique, tientDessous));
  }
  // Après l'ouverture : on ne redescend jamais, on remonte seulement ce qu'il faut pour rester dans
  // l'écran. Une fenêtre qui gagne une ligne pendant qu'on la remplit ne se déplace donc pas.
  function hautApresCroissance(courant, h, H, min, bas) {
    return Math.max(min, Math.min(courant, Math.round(H - bas - h)));
  }

  function marges(el) {
    const c = getComputedStyle(el.parentElement);
    const H = window.innerHeight;
    return { H, min: parseFloat(c.paddingTop) || 0, bas: Math.max(parseFloat(c.paddingBottom) || 0, Math.round(H * 0.03)) };
  }
  function poser(el, haut, m) { el.style.marginTop = Math.max(0, haut - m.min) + 'px'; el._hautPlace = haut; }

  function placer(el) {
    if (!el || !el.isConnected) return;
    const h = el.getBoundingClientRect().height;
    if (!h) return;                           // pas encore visible : l'observateur rappellera
    const m = marges(el);
    if (el._hautPlace === undefined) poser(el, hautOptique(h, m.H, m.min, m.bas), m);
    else poser(el, hautApresCroissance(el._hautPlace, h, m.H, m.min, m.bas), m);
  }
  const suivies = new Set();
  let observateur = null;
  // (1.390.493, constat 138) « Ajouter un client » s'arrêtait net sur son pied, dix cases dessous, et rien ne le montrait. Tant
  // qu'il reste une suite plus bas, la fenêtre porte `a-suite` (style.css : un trait, une ombre, « La suite est plus bas »).
  const SUITE = 24;                           // un fond de marge n'est pas une suite
  const suite = el => getComputedStyle(el).overflowY !== 'visible' && el.scrollHeight - el.scrollTop - el.clientHeight > SUITE;
  let prevu = 0;
  function direLaSuite() {
    if (!prevu && suivies.size) prevu = requestAnimationFrame(() => { prevu = 0; suivies.forEach(el => el.classList.toggle('a-suite', suite(el))); });
  }
  function suivre(el) {
    if (suivies.has(el)) return;
    suivies.add(el);
    placer(el);
    direLaSuite();
    if (observateur) observateur.observe(el);
  }
  // Un bouton pressé reste pressé (1.390.493). Appuyer sur « Enregistrer » fait quitter la case qu'on remplissait : ce qu'elle a à
  // dire paraît à cet instant (« Daté avant le solde de départ… »), la fenêtre grandit, et le bouton glisse sous la souris entre
  // l'appui et le relâché. Le navigateur donnait alors le clic à la fenêtre entière : rien ne se passait. Il va au bouton sur lequel
  // on a appuyé, quand c'est lui qui a bougé, et pas la main.
  // (02/01/2027) Dans toute la page, et même redessiné : le Cabinet relit les pièces reçues toutes les trente secondes, et le bouton sur lequel on
  // appuyait n'existait plus au relâché : « Enregistrer et valider » n'écrivait rien, sans un mot. Le clic va à son jumeau : le même bouton, de la même
  // ligne, sous le même titre de fenêtre. Au moindre doute (deux pareils, un autre texte, une fenêtre par-dessus), rien ne part.
  let appui = null;
  const PRESSABLE = 'button, a[href], summary, label, input[type=checkbox], input[type=radio]', LIGNE = 'tr, li, [data-id]';
  const CHAMP = 'input:not([type=checkbox], [type=radio]), select, textarea';
  const ETATS = /^(?:class|style|disabled|data-occupe|aria-(?:busy|expanded|pressed|selected))$/;
  const dit = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const rangee = l => (l ? [dit(l), ...[...l.querySelectorAll('input, select, textarea')].map(c => c.value)].join('·') : '');
  const portrait = b => {
    const f = b.closest(CIBLES), voisins = b.matches('tr, li') ? '' : dit(b.parentElement);
    return [...[...b.attributes].filter(x => !ETATS.test(x.name)).map(x => x.name + '=' + x.value).sort(), dit(b), rangee(b.closest(LIGNE)), voisins.length < 400 ? voisins : '', dit(f && f.querySelector('h1, h2, h3'))].join('\n');
  };
  const enVue = b => { const r = b.getBoundingClientRect(); return r.width > 0 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); };
  function appuyer(e) {
    const t = e.isTrusted && e.button === 0 && e.target.closest && !e.target.closest(CHAMP) ? e.target : null;
    const b = t && (t.closest(PRESSABLE) || t.closest('tr, li'));
    const r = b && typeof b.onmousedown !== 'function' ? b.getBoundingClientRect() : null;
    appui = r ? { b, x: e.clientX, y: e.clientY, gauche: r.left, haut: r.top, portrait: portrait(b) } : null;
  }
  function presse(a, sous) {
    if (a.b.isConnected) {
      const r = a.b.getBoundingClientRect();
      return a.b.disabled || !r.width || (r.left === a.gauche && r.top === a.haut) ? null : a.b;   // il n'a pas bougé : quelque chose est venu par-dessus
    }
    const l = [...document.querySelectorAll(a.b.tagName)].filter(x => portrait(x) === a.portrait);
    return l.length === 1 && (l[0].contains(sous) || enVue(l[0])) ? l[0] : null;
  }
  function relacher(e) {
    const a = appui; appui = null;
    if (!a || a.b.contains(e.target) || Math.abs(e.clientX - a.x) > 4 || Math.abs(e.clientY - a.y) > 4) return;
    const b = presse(a, e.target);
    if (!b) return;
    const avaler = c => { if (c.isTrusted) { c.preventDefault(); c.stopImmediatePropagation(); } };
    window.addEventListener('click', avaler, true);
    setTimeout(() => { window.removeEventListener('click', avaler, true); b.click(); }, 0);
  }
  function installer() {
    if (typeof ResizeObserver !== 'undefined') observateur = new ResizeObserver(es => { es.forEach(e => placer(e.target)); direLaSuite(); });
    const scanner = racine => {
      if (!racine || !racine.querySelectorAll) return;
      if (racine.matches && racine.matches(CIBLES)) suivre(racine);
      racine.querySelectorAll(CIBLES).forEach(suivre);
    };
    scanner(document);
    new MutationObserver(ms => ms.forEach(m => {
      m.addedNodes.forEach(n => { if (n.nodeType === 1) scanner(n); });
      m.removedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        for (const el of [...suivies]) if (!el.isConnected) { suivies.delete(el); if (observateur) observateur.unobserve(el); }
      });
      direLaSuite();
    })).observe(document.documentElement, { childList: true, subtree: true });
    // Défiler, ou un choix qui montre une case de plus, change ce qui reste dessous.
    for (const t of ['scroll', 'input', 'change', 'click']) document.addEventListener(t, direLaSuite, { capture: true, passive: true });
    document.addEventListener('mousedown', appuyer, true);
    document.addEventListener('mouseup', relacher, true);
    // L'écran change de taille : on repart de la règle d'ouverture, sur la nouvelle hauteur.
    window.addEventListener('resize', () => suivies.forEach(el => { el._hautPlace = undefined; placer(el); }));
  }

  const api = { hautOptique, hautApresCroissance, CIBLES, PART_AU_DESSUS, installer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Placement = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installer);
    else installer();
  }
})(typeof window !== 'undefined' ? window : globalThis);
