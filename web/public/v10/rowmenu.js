// Le menu d'actions d'une ligne de liste — PARTAGÉ par les deux applications.
//
// Il est né dans l'app entreprise en 7.28.0 : une ligne finissait par cinq boutons qui se
// disputaient la place et tombaient dans des pictogrammes muets (« ⧉ », « ⏱ ») dès qu'ils étaient
// trop nombreux, jusqu'à sortir de l'écran à 1280 px. Un menu, lui, occupe la largeur d'un bouton
// quoi qu'il contienne, et chaque action y porte une phrase plus une explication.
//
// Il vit ici, dans un fichier à part, parce que l'app du cabinet avait EXACTEMENT le même défaut —
// cinq boutons fantômes par ligne d'historique, dont un « ✕ » muet qui supprime un paquet reçu —
// et qu'une règle apprise d'un côté se vérifie de l'autre (règle 7.3.0). Le recopier aurait garanti
// la divergence : la table d'icônes du cabinet aurait un jour un dessin que l'autre n'a pas.
//
// Les deux applications chargent déjà `style.css` en commun ; elles chargent maintenant ce fichier
// de la même façon. Il ne connaît RIEN du métier : ni données, ni sauvegarde, ni navigation. Il
// reçoit des actions toutes faites et les affiche.
(function (global) {
  'use strict';

  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  // Sa propre échappement : l'app entreprise l'appelle `h`, celle du cabinet `esc`. Dépendre de
  // l'une des deux ferait planter l'autre au premier rendu — et un `h is not defined` dans un
  // gabarit ne laisse aucune trace ailleurs que dans une fenêtre qui ne s'ouvre pas (6.8.0).
  const ECH = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ECH[c]);

  // Même trait que les icônes de la barre latérale — 24×24, contour, pas de remplissage : une icône
  // dessinée autrement se lit comme un corps étranger. Elles ACCOMPAGNENT le libellé, elles ne le
  // remplacent jamais : c'est le pictogramme SEUL qui avait rendu les anciennes rangées illisibles.
  const ICO = {
    etoile: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    ouvrir: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h4"/>',
    pdf: '<path d="M12 3v11"/><path d="M8 10l4 4 4-4"/><path d="M4 19h16"/>',
    email: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    argent: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M5.5 12h.6M17.9 12h.6"/>',
    facture: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    oui: '<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.6 2.6L16 9.6"/>',
    non: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    client: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    equipe: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.3 3.2-5 6.5-5s5.9 1.7 6.5 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .5 3.2 2.2 3.5 5"/>',
    modifier: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14.5 5.5l4 4"/>',
    nouveau: '<path d="M12 5v14M5 12h14"/>',
    cloche: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    message: '<path d="M21 12a8.5 8.5 0 0 1-12.4 7.6L3 21l1.5-5.2A8.5 8.5 0 1 1 21 12z"/>',
    telephone: '<path d="M4 4h4l2 5-2.5 1.5a12 12 0 0 0 6 6L15 14l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 2 6a2 2 0 0 1 2-2z"/>',
    horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 1.9"/>',
    panier: '<path d="M6 6h15l-1.5 9h-12z"/><path d="M6 6L5 3H2"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>',
    fournisseur: '<path d="M3 9l2-5h14l2 5"/><path d="M4 9h16v11H4z"/><path d="M9 20v-6h6v6"/>',
    copier: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
    stock: '<path d="M3 8l9-4 9 4v8l-9 4-9-4z"/><path d="M3 8l9 4 9-4"/><path d="M12 12v8"/>',
    contrat: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
    pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
    reprendre: '<circle cx="12" cy="12" r="9"/><path d="M10.4 8.4l5.4 3.6-5.4 3.6z"/>',
    texte: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
    dossier: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    extraire: '<path d="M12 15V4"/><path d="M8 8l4-4 4 4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    loupe: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    restaurer: '<path d="M3 12a9 9 0 1 0 2.6-6.4"/><path d="M3 3v6h6"/>',
    haut: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    deplier: '<path d="m10 7 5 5-5 5"/>',
    catalogue: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    article: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m21 15.5-4.5-4.5L6 20"/>',
    annuler: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-2"/>',
    supprimer: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13h10l1-13"/>',
    // (1.390.490, constat 33) Demandées par des menus, elles manquaient ici : « Un devis », « Un achat », « Détacher de l'affaire » s'écrivaient à côté d'un
    // blanc. Un nom que cette table ne connaît pas ne passe plus (tests/commun/icones-1390-490.test.ts).
    piece: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    lien: '<path d="M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 6.6"/><path d="M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.3-1.4"/>',
    liste: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    exporter: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/>'
  };
  ICO.achats = ICO.panier; ICO.ecriture = ICO.modifier;
  // Une action sans icône garde quand même sa colonne : sans le vide, les libellés du menu ne
  // s'alignent plus les uns sous les autres et la liste paraît bancale.
  const ico = nom => ICO[nom] ? `<svg class="rm-i" viewBox="0 0 24 24" aria-hidden="true">${ICO[nom]}</svg>` : '<span class="rm-i"></span>';

  // « ⋮ » ne dit pas ce qu'il fait : trois points ne se lisent que si on connaît déjà la convention,
  // et c'était devenu la SEULE porte de la ligne. Le bouton porte donc le mot « Actions », et le
  // chevron annonce qu'il ouvre sur un choix.
  const CHEVRON = '<svg class="rm-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';

  // Les surfaces qu'on a le droit de cliquer SANS que l'overlay ouvert se referme. Le bouton du
  // menu en fait partie, et c'est ce qui en fait un INTERRUPTEUR : sans lui, le garde-fou global
  // fermait le menu au `mousedown` et le `click` le rouvrait dans la foulée.
  // `.sugg-host` : la cellule dont la désignation propose le catalogue (app entreprise, 9.2.1) —
  // le champ ET sa liste, sinon replacer le curseur dans le champ fermerait la liste.
  // `.lm-pop` : la liste déroulante de SkanFact posée sur un `<select>` (listes.js, 10.13.0).
  // `.guide-moi` : le bouton « Guide-moi » de l'en-tête de chaque page (10.14.1, S-03) ouvre ce même
  // menu — c'est un interrupteur comme `.row-menu-btn`. `.guide-appel` : l'invitation « Première fois
  // sur cette page ? » accrochée à ce bouton ; cliquer dedans ne doit pas la refermer.
  // `.ed-pop` et `[data-pop]` (1.155.0) : une bulle de la pièce (étiquettes, barre d'ajout, « Modèle ») et son bouton.
  const SURFACES = '.combo, .datefield, .row-menu, .row-menu-btn, .sugg-host, .lm-pop, .guide-moi, .guide-appel, .ed-pop, [data-pop]';

  // L'application hôte prête son registre d'overlay : c'est lui qui garantit qu'un calendrier, une
  // liste déroulante et un menu ne restent jamais ouverts en même temps. L'app du cabinet n'a pas
  // d'autre overlay — son registre par défaut suffit.
  let registre = (() => { let f = null; return { lire: () => f, poser: x => { f = x; } }; })();
  function brancher(r) { registre = r; }

  // `avant` : le SEUL bouton qu'une ligne a le droit de garder toujours visible, quand une page
  // existe pour un geste précis (la page Relances existe pour écrire des relances). Tout le reste
  // passe par le menu. Un au maximum : c'est la règle qui a mis fin aux rangées de cinq.
  // Le bouton seul, sans sa cellule. Il sert dans une barre d'actions (l'en-tête d'une fiche du
  // Cabinet, 9.4.8), là où il n'y a pas de tableau autour. `cellule` l'appelle, donc les deux ne
  // peuvent pas diverger — une seconde version recopiée aurait perdu le `aria-expanded` ou le
  // `data-rowmenu` au premier ajustement (règle 7.29.0).
  const bouton = (id, libelle, classe) => `<button type="button" class="row-menu-btn${classe ? ' ' + classe : ''}" data-rowmenu="${h(id)}" aria-haspopup="menu" aria-expanded="false" title="Ce qu'on peut faire ici">${h(libelle || 'Actions')}${CHEVRON}</button>`;
  const cellule = (id, avant) => `<td class="actions row-actions">${avant || ''}${bouton(id, 'Actions', 'rm-mot')}</td>`; // `rm-mot` : à la tablette, « ⋯ » (tablette.css, 1.390.432)

  // `actionsDe(id)` rend les actions de CETTE ligne : { icon, label, hint, danger, run } ou { sep: true }.
  //
  // Une racine ne juge que SES lignes (10.12.0, trouvé en testant comme un humain). La fiche d'un
  // client pose sa table sur toute la vue, qui CONTIENT le livre-journal — lequel a sa propre table.
  // La fiche ne connaît pas les pièces : elle leur rendait « aucune action », et la règle qui suit
  // (une ligne sans action perd son bouton) retirait le menu de chaque pièce. Selon l'ordre des deux
  // dessins, le journal s'ouvrait avec ou sans ses actions — sans une erreur nulle part. Une racine
  // qui a posé sa table le dit (`data-menus`) ; celle du dessus passe son chemin sur ses boutons.
  // C'est la troisième fois que deux tables se mangent (9.4.8, 10.2.0) : la règle vit ici, une fois.
  // `titreDe(id)` (facultatif, 1.153.0) : le titre du menu de cette ligne (voir `ouvrir`).
  // `classe` : une famille de menus qui a son gabarit (les gestes d'une ligne de pièce, 1.155.1).
  function brancherMenus(racine, actionsDe, titreDe, classe) {
    const r = racine || document;
    if (r.setAttribute) r.setAttribute('data-menus', '');
    $$('[data-rowmenu]', r).forEach(b => {
      const proprio = b.parentElement ? b.parentElement.closest('[data-menus]') : null;
      if (proprio && proprio !== r) return;
      const actions = (actionsDe(b.dataset.rowmenu) || []).filter(Boolean);
      const reelles = actions.filter(a => !a.sep);
      // Une ligne sans action perd son bouton : un menu vide est pire qu'un menu absent — c'est
      // encore un bouton qui accepte le clic et n'en fait rien (règle 7.0.0).
      if (!reelles.length) { b.remove(); return; }
      // Une SEULE action : un vrai bouton qui la nomme, pas un menu. Ouvrir une liste pour un choix
      // unique, c'est un clic et une lecture de plus pour rien — et le libellé, lui, se lit sans
      // avoir à ouvrir quoi que ce soit.
      // `court` (10.12.0, vu au test humain) : dans un tableau DENSE, l'action seule prend la largeur
      // de sa phrase. Une pièce contre-passée ne gardait que « Joindre un justificatif… » : 203 px,
      // et la colonne d'actions collante recouvrait le Crédit du livre-journal. Le bouton porte alors
      // le mot court ; la phrase entière reste dans l'infobulle et dans ce que lit un lecteur d'écran.
      if (reelles.length === 1) {
        const a = reelles[0];
        b.classList.add('row-menu-solo');
        b.removeAttribute('aria-haspopup'); b.removeAttribute('aria-expanded');
        // (1.390.483) Un bouton « ⋯ » d'une liste (`ico`) n'a que la place d'une icône : le mot y débordait de la ligne (« Ouvrir la p… »
        // chez qui ne fait que lire). La feuille des listes ne montre que l'icône ; le survol et le lecteur d'écran disent l'action.
        const dense = !!a.court || b.classList.contains('ico');
        b.title = dense ? [a.label, a.hint].filter(Boolean).join(' — ') : (a.hint || a.label);
        if (dense) b.setAttribute('aria-label', a.label);
        b.innerHTML = `${ico(a.icon)}<span>${h(a.court || a.label)}</span>`;
        b.onclick = e => { e.stopPropagation(); a.run(); };
        return;
      }
      b.onclick = e => { e.stopPropagation(); ouvrir(b, actions, titreDe || classe ? { titre: titreDe ? titreDe(b.dataset.rowmenu) || '' : '', classe } : undefined); };
    });
  }

  let ouvertSur = null;   // le bouton dont le menu est ouvert : sans ça, un reclic le rouvre

  // Une entrée du menu. En plus d'une action de ligne, le menu « Guide-moi » (10.14.1, S-03) range ses
  // entrées sous des TITRES (`{ titre }`, qu'on ne clique pas), dit la durée d'une visite (`note`),
  // coche ce qui est déjà fait (`fait`) et grise ce qui ne peut pas encore se faire (`off`) — sans
  // l'éteindre : le clic explique ce qui manque et propose ce qui le fabrique (un bouton éteint qui ne
  // dit rien ne sert à rien, 9.4.5).
  const entree = (a, i) => {
    if (a.sep) return '<hr>';
    if (a.titre) return `<div class="rm-titre" role="presentation">${h(a.titre)}</div>`;
    const classes = [a.danger ? 'danger' : '', a.off ? 'off' : '', a.fait ? 'fait' : ''].filter(Boolean).join(' ');
    const fin = a.fait || a.note ? `<span class="rm-fin">${a.fait ? '<span class="rm-fait">Fait</span>' : ''}${a.note ? `<span class="rm-note">${h(a.note)}</span>` : ''}</span>` : '';
    return `<button type="button" role="menuitem" data-i="${i}"${a.cle ? ` data-act="${h(a.cle)}"` : ''}${classes ? ` class="${classes}"` : ''}>
          ${ico(a.icon)}<span class="rm-t"><span class="rm-l">${h(a.label)}</span>${a.hint ? `<span class="rm-h">${h(a.hint)}</span>` : ''}</span>${fin}</button>`;
  };

  // Où poser un menu de `haut` × `large` ouvert par un bouton de rectangle `r`, dans un écran de
  // `vw` × `vh` (PUR : les tests la jouent). Sous le bouton quand il y tient, sinon au-dessus — une
  // ligne du bas de l'écran le voit s'ouvrir vers le haut plutôt que hors de la fenêtre. Et VERS la
  // page : calé sur le bord droit d'un bouton de la moitié droite (le bout d'une ligne), sur le bord
  // gauche d'un bouton de la moitié gauche — « Guide-moi » sur la fiche d'un dossier du Cabinet
  // s'ouvrait vers la gauche, par-dessus la barre latérale (10.14.1). Jamais à moins de 8 px du bord.
  function placerMenu(r, haut, large, vw, vh) {
    const top = r.bottom + 6 + haut <= vh - 8 ? r.bottom + 6 : Math.max(8, r.top - 6 - haut);
    const versLaGauche = r.left + r.width / 2 >= vw / 2;
    const left = Math.max(8, Math.min(vw - large - 8, versLaGauche ? r.right - large : r.left));
    return { top, left };
  }

  // `opts.classe` : une classe de plus sur le menu (`guide-menu` : plus large, et il défile quand la
  // liste dépasse l'écran). `opts.label` : ce que lit un lecteur d'écran en entrant dans le menu.
  // `opts.titre` (1.153.0, la charte) : la ligne grise du haut qui nomme ce qu'on touche (« FAC-2026-028 · Clinique
  // Les Jasmins ») ; elle sert aussi de nom au menu quand `label` manque.
  function ouvrir(bouton, actions, opts) {
    const o = opts || {};
    // Un second clic sur le MÊME bouton REFERME. Sans ce test, le garde-fou `mousedown` global
    // fermait le menu puis le `click` le rouvrait aussitôt : on appuyait pour fermer, ça clignotait,
    // et le menu restait ouvert. Un bouton qui ne fait pas le contraire de ce qu'il vient de faire
    // n'est pas un interrupteur.
    const dejaOuvert = registre.lire();
    if (ouvertSur === bouton) { if (dejaOuvert) dejaOuvert(); return; }
    if (dejaOuvert) dejaOuvert();
    const m = document.createElement('div');
    m.className = 'row-menu' + (o.classe ? ' ' + o.classe : '');
    m.setAttribute('role', 'menu');
    if (o.label || o.titre) m.setAttribute('aria-label', o.label || o.titre);
    // `cle` (facultatif) nomme l'action pour qui doit la DÉSIGNER sans lire son libellé — une visite
    // guidée qui dit « Clique sur « Relancer par email » » éclaire CETTE entrée, pas la troisième du menu.
    m.innerHTML = (o.titre ? `<div class="rm-tete" role="presentation">${h(o.titre)}</div>` : '') + actions.map(entree).join('');
    document.body.appendChild(m);
    // Un menu ouvert DANS une fenêtre passe au-dessus d'elle (10.14.1, S-04) : à sa couche 70, il
    // naissait SOUS la fenêtre (400 et plus) — ouvert, invisible, et le clic suivant tombait dessus.
    // Juste au-dessus de SA fenêtre : une question que l'action ouvrira se pose encore par-dessus.
    const couche = bouton.closest('.modal-bg');
    if (couche) m.style.zIndex = String((Number(getComputedStyle(couche).zIndex) || 400) + 1);
    // On mesure APRÈS avoir posé le menu : sa hauteur dépend de ce qu'il contient, et une ligne du
    // bas de l'écran doit le voir s'ouvrir vers le haut plutôt que hors de la fenêtre.
    const rb = bouton.getBoundingClientRect(), vh = window.innerHeight;
    const pos = placerMenu(rb, m.offsetHeight, m.offsetWidth, window.innerWidth, vh);
    // Un menu plus haut que la place qu'il trouve (les gestes d'un devis, sur un écran bas) se pose du côté qui a le plus
    // de place et y DÉFILE : rien ne passe sous le bord de la fenêtre, hors de portée, et il ne recouvre jamais le bouton
    // qui l'a ouvert (Skander, 26/10/2026).
    if (pos.top + m.offsetHeight > vh - 8 || (pos.top < rb.top && pos.top + m.offsetHeight > rb.top - 6)) {
      const dessous = vh - 8 - (rb.bottom + 6), dessus = rb.top - 6 - 8;
      m.style.overflowY = 'auto';
      m.style.maxHeight = Math.max(160, Math.max(dessous, dessus)) + 'px';
      pos.top = dessous >= dessus ? rb.bottom + 6 : Math.max(8, rb.top - 6 - m.offsetHeight);
      // (1.390.434) Un téléphone couché n'a guère de place ni dessus ni dessous : le menu se pose à CÔTÉ du bouton, sur toute la hauteur.
      const cote = rb.left - 14 >= m.offsetWidth ? rb.left - 6 - m.offsetWidth : window.innerWidth - rb.right - 14 >= m.offsetWidth ? rb.right + 6 : -1;
      if (cote >= 0 && Math.max(dessous, dessus) < 260) {
        m.style.maxHeight = (vh - 16) + 'px';
        pos.left = cote;
        pos.top = Math.max(8, Math.min(rb.top, vh - 8 - m.offsetHeight));
      }
    }
    m.style.top = pos.top + 'px';
    m.style.left = pos.left + 'px';
    // À 90 % (`html.echelle`, charte.css), le menu rétrécit vers le bouton qui l'a ouvert.
    m.style.transformOrigin = `${pos.left + m.offsetWidth / 2 < rb.left + rb.width / 2 ? 'right' : 'left'} ${pos.top < rb.top ? 'bottom' : 'top'}`;
    bouton.setAttribute('aria-expanded', 'true');
    const scroller = bouton.closest('main');
    // La position de départ du défilement. Un menu ancré sur une ligne se ferme quand la page
    // défile — c'est voulu, sinon il flotterait loin de sa ligne. Mais un événement `scroll` en
    // RETARD (celui qui a amené le bouton à l'écran juste avant le clic, livré à la frame suivante)
    // arrivait après l'ouverture et refermait le menu dans la milliseconde : il s'ouvrait et
    // disparaissait, sans que rien ne le signale. On ne ferme donc que si la page a VRAIMENT bougé
    // depuis l'ouverture.
    const depart = scroller ? scroller.scrollTop : 0;
    const siDefile = () => { if (!scroller || Math.abs(scroller.scrollTop - depart) > 4) close(); };
    ouvertSur = bouton;
    const close = () => {
      m.remove(); bouton.setAttribute('aria-expanded', 'false');
      document.removeEventListener('mousedown', dehors, true);
      document.removeEventListener('keydown', clavier, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('hashchange', close);
      if (scroller) scroller.removeEventListener('scroll', siDefile);
      if (registre.lire() === close) registre.poser(null);
      // Sous condition : `close` peut être rappelé (redimensionnement puis clic) alors qu'un AUTRE
      // menu est déjà ouvert, et l'effacer sans regarder rendrait ce dernier impossible à refermer.
      if (ouvertSur === bouton) ouvertSur = null;
    };
    const dehors = e => { if (!m.contains(e.target) && !bouton.contains(e.target)) close(); };
    // Un `role="menu"` se parcourt aux flèches : sans elles, le clavier oblige à tabuler à travers
    // toute la page pour atteindre la deuxième entrée.
    const clavier = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); bouton.focus(); return; }
      // (CABSAISIE-21) Une entrée qui porte sa lettre (« E », « P », « A »… au bout de la ligne) se joue à la touche, menu
      // ouvert : les lettres étaient annoncées et ne faisaient rien. La lettre vise l'entrée DE CE MENU — jamais la ligne
      // sélectionnée de la page, que le bouton du menu ne sélectionne pas. Une entrée grisée se joue aussi : son clic dit
      // ce qui manque.
      if (e.key.length === 1 && /^[a-z]$/i.test(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey && !(e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]'))) {
        const lettre = $$('button[data-i]', m).find(x => ((x.querySelector('.rm-note') || {}).textContent || '').trim() === e.key.toUpperCase());
        if (lettre) { e.preventDefault(); e.stopPropagation(); lettre.click(); }
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      const items = $$('button[data-i]', m);
      if (!items.length) return;
      e.preventDefault(); e.stopPropagation();
      const ici = items.indexOf(document.activeElement);
      const suivant = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
        : e.key === 'ArrowDown' ? (ici + 1) % items.length
        : (ici <= 0 ? items.length : ici) - 1;
      items[suivant].focus();
    };
    document.addEventListener('mousedown', dehors, true);
    document.addEventListener('keydown', clavier, true);
    window.addEventListener('resize', close);
    // (1.369.0) « Précédent » du navigateur change d'écran sans un clic : le menu restait ouvert, posé sur l'écran suivant.
    window.addEventListener('hashchange', close);
    if (scroller) scroller.addEventListener('scroll', siDefile);
    registre.poser(close);
    // On ferme AVANT d'exécuter : une action qui ouvre une fenêtre laisserait sinon le menu dessous,
    // et une action qui redessine la page détacherait le menu sans jamais le retirer du document.
    $$('button[data-i]', m).forEach(b => b.onclick = () => { const a = actions[Number(b.dataset.i)]; close(); a.run(); });
    const premier = m.querySelector('button'); if (premier) premier.focus();
  }

  global.RowMenu = { ICO, ico, SURFACES, brancher, cellule, bouton, brancherMenus, ouvrir, placerMenu };
})(typeof window !== 'undefined' ? window : globalThis);
