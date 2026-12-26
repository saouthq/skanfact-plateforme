// L'application installée (1.390.440 ; docs/telephone.md, « Installer SkanFact ») : proposer de mettre SkanFact sur l'écran
// d'accueil, avec le geste du navigateur quand il existe et le mode d'emploi quand il n'existe pas (iPhone) ; et donner un
// fichier à l'appareil : au doigt, « Envoyer… » ouvre le partage du téléphone (WhatsApp, e-mail, Fichiers).
// Chargé par les deux applications, avant barre.js, qui montre « Installer SkanFact ».
(() => {
  'use strict';
  const w = /** @type {any} */ (window);
  const doigt = matchMedia('(pointer: coarse)').matches;
  const pomme = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installee = () => matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true;
  // Sur le poste de quelqu'un d'autre (la session vit dans l'onglet), rien ne s'installe ; la lecture du support non plus.
  const chezSoi = () => { try { return !!localStorage.getItem('skanfact.jeton'); } catch { return false; } };
  /** @type {any} */ let invite = null;

  // Ce que cet appareil sait faire : « direct » (le navigateur installe), « pomme » ou « menu » (un mode d'emploi), ou rien.
  const etat = () => {
    if (installee() || !chezSoi()) return '';
    if (invite) return 'direct';
    if (pomme) return 'pomme';
    return doigt && /Android/.test(navigator.userAgent) ? 'menu' : '';
  };
  // Les boutons posés par les pages (`data-installer`) ne se montrent que là où ils font quelque chose.
  const poser = () => document.querySelectorAll('[data-installer]').forEach((e) => { /** @type {HTMLElement} */ (e).hidden = !etat(); });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; poser(); });
  window.addEventListener('appinstalled', () => { invite = null; poser(); });

  const IC = {
    partager: '<path d="M12 15V3.5M8 7l4-3.5L16 7"/><path d="M7 10.5H6a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6.5a2 2 0 0 0-2-2h-1"/>',
    ajouter: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
    trois: '<path d="M12 5.5h.01M12 12h.01M12 18.5h.01" stroke-width="3"/>',
  };
  const ic = (/** @type {keyof typeof IC} */ n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const MODE = {
    pomme: `<ol class="sb-etapes"><li>Touche <b>Partager</b> ${ic('partager')} dans ton navigateur. S'il ne se voit pas, touche d'abord les trois points.</li>`
      + `<li>Choisis <b>Sur l'écran d'accueil</b> ${ic('ajouter')}.</li><li>Touche <b>Ajouter</b>.</li></ol>`
      + '<p>Ouvre ensuite SkanFact par son icône. La première fois, elle peut te demander de te connecter.</p>',
    menu: `<ol class="sb-etapes"><li>Touche le menu de ton navigateur ${ic('trois')}.</li><li>Choisis <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b> ${ic('ajouter')}.</li></ol>`
      + '<p>Si SkanFact est déjà installée, ouvre-la par son icône.</p>',
  };
  async function installer() {
    const e = etat();
    if (e === 'direct') {
      const i = invite;
      await i.prompt();
      // Le navigateur ne laisse servir sa demande qu'une fois : refusée, il en redonne une à la prochaine page.
      const r = await i.userChoice.catch(() => null);
      if (r) invite = null;
      poser();
      return;
    }
    if (e) w.SkanBarre?.fenetre('Mettre SkanFact sur ton écran d\'accueil', MODE[/** @type {'pomme' | 'menu'} */ (e)] + '<div class="sb-fen-pied"><button type="button" class="btn btn-primary" data-fermer>Compris</button></div>');
  }

  // ── Un fichier fait par SkanFact, au doigt ──
  // Téléchargé, il fallait le chercher pour l'envoyer. Le message « … enregistré » porte « Envoyer… », qui ouvre le partage de
  // l'appareil. Sur l'iPhone, une application installée ne sait pas toujours télécharger (elle peut rester sur une page sans
  // retour) : là, rien ne se télécharge, le fichier se donne par le partage, où l'on peut aussi le garder dans Fichiers.
  /** @type {Map<string, Blob>} */ const faits = new Map();
  /** @type {{ fichier: File, le: number } | null} */ let dernier = null;
  /** @type {{ nom: string, le: number } | null} */ let donne = null;
  const partageable = (/** @type {File} */ f) => { try { return !!navigator.canShare && navigator.canShare({ files: [f] }); } catch { return false; } };
  const TYPES = /** @type {Record<string, string>} */ ({ pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain', xml: 'text/xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' });
  async function envoyer(/** @type {File} */ f) {
    try { await navigator.share({ files: [f], title: f.name }); } catch (x) {
      if (/** @type {Error} */ (x)?.name !== 'AbortError') w.SkanBarre?.fenetre('L\'envoi ne s\'ouvre pas', '<p>Ton téléphone n\'a pas ouvert le partage. Réessaie, ou envoie la pièce par WhatsApp ou par e-mail depuis sa page.</p><div class="sb-fen-pied"><button type="button" class="btn btn-primary" data-fermer>Compris</button></div>');
    }
  }
  /** Le bouton « Envoyer… » dans le message de réussite, tant qu'il parle du fichier qu'on vient de faire. */
  function proposerEnvoi() {
    const t = /** @type {any} */ (document.getElementById('toast'));
    // « PDF enregistré : … » serait faux là où rien n'est enregistré : la fenêtre a déjà nommé le fichier.
    if (t && donne && Date.now() - donne.le < 5000 && t.classList.contains('show') && t.textContent.includes(donne.nom)) { donne = null; clearTimeout(t._timer); t.className = ''; t.textContent = ''; return; }
    if (!t || !dernier || Date.now() - dernier.le > 5000 || !t.classList.contains('show') || t.classList.contains('error') || t.classList.contains('avec-bouton')) return;
    const f = dernier.fichier;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-undo'; b.id = 'toast-envoyer'; b.textContent = 'Envoyer…';
    const temps = /** @type {HTMLElement | null} */ (t.querySelector('.temps'));
    t.insertBefore(b, temps);
    t.classList.add('avec-bouton');
    // Le temps de lire le nom du fichier et de choisir : dix secondes, sa barre de temps suit.
    if (temps) temps.style.setProperty('--toast-duree', '10000ms');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.className = ''; t.textContent = ''; }, 10_000);
    b.onclick = () => { dernier = null; clearTimeout(t._timer); t.className = ''; t.textContent = ''; void envoyer(f); };
  }
  /** Un export sans message : le nom du fichier en tient lieu. Un message déjà là (« Préparation… ») attend la réussite qui le remplace. */
  function direLeFichier() {
    const t = document.getElementById('toast');
    if (!t || !dernier) return;
    if (!t.classList.contains('show')) {
      const nom = document.createElement('span'), temps = document.createElement('span');
      nom.className = 'toast-txt'; nom.textContent = dernier.fichier.name; temps.className = 'temps';
      t.replaceChildren(nom, temps);
      t.className = 'show';
    }
    proposerEnvoi();
  }
  if (doigt && typeof navigator.share === 'function') {
    // La politique de la page ne laisse pas relire une adresse `blob:` : le fichier se retient à sa création, les trois derniers.
    const creer = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (o) => {
      const adresse = creer(o);
      if (o instanceof Blob) { faits.set(adresse, o); if (faits.size > 3) faits.delete(/** @type {string} */ (faits.keys().next().value)); }
      return adresse;
    };
    document.addEventListener('click', (e) => {
      const a = /** @type {HTMLAnchorElement | null} */ (/** @type {Element} */ (e.target).closest?.('a[download]'));
      const blob = a && faits.get(a.href);
      if (!a || !blob) return;
      const nom = a.download || 'SkanFact', suite = (nom.split('.').pop() || '').toLowerCase();
      const f = new File([blob], nom, { type: TYPES[suite] || blob.type || 'application/octet-stream' });
      if (!partageable(f)) return;
      if (pomme && installee()) {
        // Le clic s'arrête là : en continuant, il fermerait la fenêtre qu'il ouvre (barre.js ferme ce qu'on ne touche pas).
        e.preventDefault(); e.stopImmediatePropagation();
        donne = { nom, le: Date.now() };
        const v = w.SkanBarre?.fenetre('Ton fichier est prêt', `<p class="sb-fen-nom"></p><p>Envoie-le à quelqu'un, ou garde-le dans Fichiers.</p><div class="sb-fen-pied"><button type="button" class="btn" data-fermer>Fermer</button><button type="button" class="btn btn-primary" data-fermer data-envoyer>Envoyer ou garder…</button></div>`);
        if (v) { v.querySelector('.sb-fen-nom').textContent = nom; v.querySelector('[data-envoyer]').addEventListener('click', () => { void envoyer(f); }); }
        return;
      }
      dernier = { fichier: f, le: Date.now() };
      setTimeout(direLeFichier, 700);
    }, true);
    document.addEventListener('DOMContentLoaded', () => {
      const t = document.getElementById('toast');
      if (t) new MutationObserver(proposerEnvoi).observe(t, { childList: true, attributes: true, attributeFilter: ['class'] });
    });
  }

  // La couleur du haut de l'écran (l'heure, la batterie) suit la page, claire ou sombre : elle restait sarcelle au-dessus d'une
  // page claire.
  const couleur = () => {
    const m = document.querySelector('meta[name="theme-color"]');
    const c = m && document.body && getComputedStyle(document.body).backgroundColor;
    if (m && c && !/, 0\)$/.test(c) && m.getAttribute('content') !== c) m.setAttribute('content', c);
  };
  document.addEventListener('DOMContentLoaded', () => { couleur(); poser(); new MutationObserver(() => requestAnimationFrame(couleur)).observe(document.body, { attributes: true, attributeFilter: ['class'] }); });

  w.SkanInstaller = { etat, installer, poser, installee, peutEnvoyer: () => doigt && typeof navigator.share === 'function', envoyerLien: (/** @type {string} */ titre, /** @type {string} */ url) => navigator.share({ title: titre, url }).catch(() => { /* fermé sans envoyer */ }) };
})();
