// @ts-check
// Le point de contact de l'interface v10 avec le serveur de la plateforme (décision de Skander,
// 28/09/2026 : la plateforme reprend le CODE de la v10 et n'adapte que ce branchement, les gestes
// officiels et le téléphone). Chargé AVANT le code de la v10 (adaptation de index.html), il pose
// `window.skanfact`, que la v10 lit comme son pont avec l'ordinateur : ici, le dossier vient du
// serveur et y repart.
//
//   - Le dossier est découpé en objets : chaque élément d'une liste à identifiant (un client, une
//     pièce…) en est un ; toute autre valeur (la fiche société, les compteurs…) aussi, sous « _racine ».
//   - À chaque enregistrement de la v10, seuls les objets qui ont CHANGÉ partent, avec la révision
//     qu'on leur connaissait : le serveur refuse ce qui a changé ailleurs, et vérifie le reste.
//   - Un nombre non entier part en texte exact ({ "~n": "450.5" }) : jamais de nombre à virgule en base.
//   - Une facture s'émet par le serveur (`emettre`) : c'est lui qui la numérote et la scelle.
(function () {
  'use strict';
  /** @type {string | null} */
  let jeton = null;
  // La lecture pour le support (Support S2 ; docs/support.md ; 0096) : ouverte depuis la console, sur la même adresse
  // qu'elle (« ?e=<entreprise>&support=<accès> »), quand l'entreprise l'a accordée. La session est celle de la console
  // (l'onglet de la console l'a passée à celui-ci, jamais l'adresse), jamais celle de l'application ; le dossier se lit
  // par la console, qui vérifie l'accès à CHAQUE lecture et trace la page ; rien ne s'écrit, rien ne se garde sur le poste (poste.js).
  // (1.390.484 ; 0328 ; 03 § 5) « &modifier=1 » : le client a accordé de MODIFIER ; la session est alors celle de l'application, pour cet accès (acces.js).
  const accesLu = new URLSearchParams(location.search).get('support'), intervention = /** @type {any} */ (window).SkanLecture?.intervention();
  const DU_SUPPORT = accesLu !== null, LECTURE = DU_SUPPORT && !intervention; if (intervention && !intervention.jeton) return;
  const EN_LECTURE = 'Lecture pour le support : rien ne s\'enregistre ici, et rien ne part chez le client.';
  // La session de l'onglet, ou celle gardée sur « mon ordinateur » (brique 72) : l'application se rouvre.
  try {
    jeton = intervention ? intervention.jeton : LECTURE ? sessionStorage.getItem('skanfact.console.jeton') : sessionStorage.getItem('skanfact.jeton') || localStorage.getItem('skanfact.jeton');
  } catch { /* stockage refusé : pas de session */ }
  /** @type {any} */ const poste = /** @type {any} */ (window).SkanPoste, SkanRangs = () => /** @type {any} */ (window).SkanRangs;
  // ── Le journal de cet écran (lot Fonctions 3, « Signaler un problème » ; docs/signaler.md) ────────────────────────────
  // La v10 joignait le journal de l'ordinateur ; dans un navigateur, l'écran garde lui-même ses dernières erreurs, en
  // mémoire, le temps de l'onglet : rien ne se garde sur le poste, rien ne part sans que la personne le coche. Ce qui
  // s'en garde, compté et décidé : l'heure, le message de l'erreur (300 signes au plus) et l'endroit du code de
  // SkanFact (fichier:ligne). Les vingt dernières.
  /** @type {{ le: string, message: string, ou: string }[]} */
  const journal = [];
  /** @param {unknown} message @param {string} [fichier] @param {number} [ligne] @param {number} [colonne] */
  const noterErreur = (message, fichier, ligne, colonne) => {
    const nom = (() => { try { const u = new URL(String(fichier || ''), location.href); return u.origin === location.origin ? u.pathname.split('/').pop() || '' : ''; } catch { return ''; } })();
    journal.push({ le: new Date().toISOString(), message: String(message || 'Erreur sans message').replace(/\s+/g, ' ').slice(0, 300), ou: nom ? `${nom}:${ligne || 0}:${colonne || 0}` : '' });
    if (journal.length > 20) journal.shift();
  };
  window.addEventListener('error', (e) => noterErreur(e.message, e.filename, e.lineno, e.colno));
  window.addEventListener('unhandledrejection', (e) => {
    const r = /** @type {any} */ (e.reason);
    const pile = /(\/[\w.-]+\.js):(\d+):(\d+)/.exec(String(r && r.stack || ''));
    noterErreur(r instanceof Error ? r.message : r, pile ? pile[1] : '', pile ? Number(pile[2]) : 0, pile ? Number(pile[3]) : 0);
  });
  const ent = new URLSearchParams(location.search).get('e');
  // La lecture sans session de la console, ou mal adressée : retour à la console, qui la rouvre.
  if (LECTURE && (!jeton || !ent || !/^[0-9a-f-]{36}$/.test(ent) || !/^[0-9a-f-]{36}$/.test(accesLu))) { location.replace('/console/'); return; }
  // Sans session ou sans entreprise, retour à la connexion. Sans session, l'adresse demandée (le lien d'une facture
  // venu d'une console partenaire, brique 127) se garde dans l'onglet : la connexion y ramène.
  if (!jeton || !ent || !/^[0-9a-f-]{36}$/.test(ent)) {
    if (!jeton && ent) try { sessionStorage.setItem('skanfact.destination', location.pathname + location.search + location.hash); } catch { /* sans stockage : l'accueil */ }
    location.replace('/'); return;
  }

  // Une réponse qui ne vient pas du serveur (vu le 05/10/2026 : « Unexpected token 'u', "upstream r"… is not valid
  // JSON ») : un relais qui coupe une demande trop longue, une page d'erreur du frontal pendant une installation. Jamais
  // son texte brut à l'écran : une phrase, et `coupe`, que celui qui appelle peut redemander. Un 502, 503 ou 504 vide
  // aussi : le serveur n'a pas répondu.
  const COUPE = 'Le serveur n\'a pas répondu à temps : réessaie dans un instant.';
  /** @param {Response} r @param {string} texte @returns {any} */
  function lire(r, texte) {
    try { if (!texte) throw new SyntaxError('vide'); return JSON.parse(texte); } catch {
      if (!texte && ![502, 503, 504].includes(r.status)) return {};
      throw Object.assign(new Error(COUPE), { statut: r.status, coupe: true, bouton: null });
    }
  }

  // ── La lecture pour le support : le dossier, et rien d'autre ────────────────────────────────
  // Le dossier se lit par la console ; tout autre appel est refusé ici, avant de partir (l'abonnement, le message aux
  // clients, la quarantaine ont leur réponse « refusée », que l'écran tient déjà pour « rien à montrer »). Une lecture
  // refusée (l'accès retiré, fini, échu) ferme la page sur sa raison.
  /** @type {string | null} */ let lectureFin = null;
  // Le nom de l'entreprise lue, tel que la console le montre (lu avec le dossier ; la fiche société peut être vide).
  /** @type {string | null} */ let lectureNom = null, lectureMoi = '';
  // Le nom de la page ouverte, tel que la base le trace (« factures ») : le premier mot de l'adresse de la v10.
  const pageLue = () => {
    const m = /^#\/([a-z][a-z0-9_-]{0,39})/.exec(location.hash.toLowerCase());
    return m && m[1] ? m[1] : 'accueil';
  };
  /** @param {string} motif */
  function fermerLaLecture(motif) {
    const w = /** @type {any} */ (window);
    if (w.SkanLecture) w.SkanLecture.fermer(motif);
  }
  // (1.134.0) Le réseau manque : sans réseau du tout, les mots du bandeau « Hors ligne » (« le serveur ne répond pas » faisait
  // chercher une panne chez SkanFact) ; un geste dit qu'il n'a rien fait (UX 2).
  /** @param {string} methode */
  const motifReseau = (methode) => (typeof navigator !== 'undefined' && navigator.onLine === false
    ? (methode === 'GET' ? 'Pas de réseau pour lire cette page : réessaie quand la connexion revient.' : 'Pas de réseau : rien n\'a été fait. Refais ce geste quand la connexion revient.')
    : 'Le serveur ne répond pas : vérifie ta connexion, puis réessaie.');
  /** @param {string} methode @param {string} chemin */
  async function appelLecture(methode, chemin) {
    if (methode !== 'GET' || !/^\/dossier-v10(\?|$)/.test(chemin)) throw Object.assign(new Error(EN_LECTURE), { statut: 403, bouton: null, champ: null, lecture: true });
    let r;
    try {
      r = await fetch(`/v1/console/support/acces/${accesLu}/dossier?page=${encodeURIComponent(pageLue())}`, { headers: { authorization: `Bearer ${jeton}` }, cache: 'no-store' });
    } catch (e) {
      throw Object.assign(new Error('Le serveur ne répond pas : vérifie ta connexion, puis réessaie.', { cause: e }), { statut: 0 });
    }
    /** @type {any} */
    const lu = lire(r, await r.text());
    if (r.status === 401) { location.replace('/console/'); throw new Error('Ta session de la console est terminée : reconnecte-toi.'); }
    if (!r.ok) {
      const motif = typeof lu.motif === 'string' ? lu.motif : 'Le serveur a rencontré une erreur : réessaie dans un instant.';
      fermerLaLecture(motif);
      throw Object.assign(new Error(motif), { statut: r.status === 404 ? 403 : r.status });
    }
    lectureFin = typeof lu.fin === 'string' ? lu.fin : null;
    lectureNom = typeof lu.nom === 'string' && lu.nom ? lu.nom : lectureNom; if (typeof lu.moi === 'string' && lu.moi !== lectureMoi) { lectureMoi = lu.moi; void /** @type {any} */ (window).SkanBarre?.lirePersonne(); }
    return lu;
  }
  // Chaque page ouverte se dit à la console, qui la trace (une page relue dans la minute ne se trace pas deux fois) ; un
  // accès qui ne court plus ferme la page.
  async function noterLaPage() {
    if (intervention) { await appel('POST', '/acces-support/page', { page: pageLue() }).catch(() => { /* la requête suivante le dira */ }); return; }
    try {
      const r = await fetch(`/v1/console/support/acces/${accesLu}/page`, { method: 'POST', headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' }, body: JSON.stringify({ page: pageLue() }), cache: 'no-store' });
      if (r.status === 401) { location.replace('/console/'); return; }
      if (!r.ok) { /** @type {any} */ const lu = lire(r, await r.text()); fermerLaLecture(typeof lu.motif === 'string' ? lu.motif : EN_LECTURE); }
    } catch { /* sans réseau : la lecture suivante le dira */ }
  }
  if (DU_SUPPORT) { window.addEventListener('hashchange', () => { void noterLaPage(); }); if (intervention) setTimeout(() => { void noterLaPage(); }); }

  const support = () => ({ acces: accesLu, entreprise: ent, modifie: !!intervention, fin: () => (intervention ? intervention.fin : lectureFin), nom: () => (intervention ? intervention.nom : lectureNom), page: pageLue, noter: noterLaPage,
    rendre: async () => { /* « J'ai fini », une fois ce qui attendait enregistré */ if (nonEnregistre || enCours) throw new Error('Ton dernier changement n\'est pas encore enregistré : attends un instant, puis recommence.'); await appel('POST', '/acces-support/rendre'); }, poser: (/** @type {HTMLElement} */ view) => /** @type {any} */ (window).SkanLecture.poser(view) });
  // (1.239.0, L8 ; 1.362.2) La messagerie se charge à la première conversation ou au premier fichier envoyé au cabinet, par
  // les portes de l'application (SkanChargerMessagerie, app-1.js : messagerie.js et sa feuille du fil).
  const laMessagerie = () => /** @type {any} */ (window).SkanChargerMessagerie();

  // (1.358.1, rouge GitHub de d5b77f0) Un envoi en route survit à la page qu'on ferme ou qu'on recharge. « Enregistré » se dit
  // dès que l'écran a la pièce ; l'envoi au serveur suit. Fermer l'onglet ou recharger dans cette seconde coupait la requête,
  // et la modification se perdait sans un mot (vu en CI : un avoir rattaché, la page rechargée, la fiche le disait encore
  // libre). `keepalive` laisse le navigateur finir la requête. Il est borné à 64 Ko pour toutes les requêtes en route : on
  // compte ce qui part ainsi, et au-delà l'envoi part comme avant. Seul l'enregistrement en arrière-plan (`envoyer`) le
  // demande (`survivre`) : c'est lui que l'écran a déjà dit fait. Les autres envois (une émission, la caisse, une réponse
  // au comptable) attendent leur réponse à l'écran, et le budget de 64 Ko reste à l'enregistrement.
  let octetsGardes = 0;
  const OCTETS_GARDES_MAX = 60_000;
  // 1.390.232 — les factures réglées au livre du cabinet, gardées trente secondes (`reglementsAuLivre`).
  /** @type {{ t: number, v: Record<string, { montant: number, le: string, journal: string }> | null }} */ const auLivreLu = { t: 0, v: null };
  /** @param {string} methode @param {string} chemin @param {unknown} [corps] @param {boolean} [survivre] */
  async function appel(methode, chemin, corps, survivre = false) {
    if (LECTURE) return appelLecture(methode, chemin);
    /** @type {Record<string, string>} */
    const entetes = { authorization: `Bearer ${jeton}`, 'x-skanfact-code': (document.querySelector('meta[name="skanfact-code"]')?.getAttribute('content') || '').split(' ')[0]?.replace(/[^\w.-]/g, '') || '' }; // (1.388.76) la version de cet écran (base 0231)
    if (corps !== undefined) entetes['content-type'] = 'application/json';
    const texte = corps === undefined ? undefined : JSON.stringify(corps);
    const taille = texte === undefined ? 0 : new TextEncoder().encode(texte).length;
    const garder = survivre && methode !== 'GET' && taille > 0 && octetsGardes + taille <= OCTETS_GARDES_MAX;
    if (garder) octetsGardes += taille;
    let r;
    try {
      r = await fetch(`/v1/entreprises/${ent}${chemin}`, { method: methode, headers: entetes, cache: 'no-store', ...(texte === undefined ? {} : { body: texte }), ...(garder ? { keepalive: true } : {}) });
    } catch (e) {
      if (garder) octetsGardes -= taille;
      // Le réseau manque (brique 72) : le bandeau le dit, et la copie du poste prend le relais.
      poste.horsLigne();
      const x = new Error(motifReseau(methode), { cause: e });
      /** @type {any} */ (x).horsLigne = true;
      throw x;
    }
    if (garder) octetsGardes -= taille;
    poste.enLigne();
    /** @type {any} */
    const lu = lire(r, await poste.lireTexte(r)); if ((lu && lu.lectureSeule && !r.ok) || (r.ok && methode !== 'GET')) etatDuSite(!r.ok); // (1.390.98, NCONS-2) le bandeau suit le site
    // La session est finie : retour à la connexion, qui dit pourquoi (un appareil retiré remet d'abord ce
    // qui attendait le réseau, puis efface ce qu'il garde : briques 74 et 74 bis).
    if (r.status === 401) { await finDeSession(lu); throw new Error('Ta session est terminée : reconnecte-toi.'); }
    // Le rôle exige le code du téléphone, pas encore en place : l'entrée le fait poser d'abord.
    if (r.status === 403 && lu.bouton === 'compte.code.configurer') { location.replace('/'); throw new Error(lu.motif); }
    if (!r.ok) {
      const e = new Error(typeof lu.motif === 'string' ? lu.motif : 'Le serveur a rencontré une erreur : réessaie dans un instant.');
      /** @type {any} */ (e).statut = r.status; if (r.status === 403 || r.status === 404) window.dispatchEvent(new CustomEvent('skanfact-refus', { detail: methode })); // (1.390.388) les droits ont-ils changé ? (modules/socle/pont/entreprise.js)
      // Le bouton qui débloque, quand le serveur le nomme (brique 81 : « Désigner le signataire »…).
      /** @type {any} */ (e).bouton = typeof lu.bouton === 'string' ? lu.bouton : null;
      // Le champ qu'un refus désigne (E5 : le matricule de la fiche, déjà celui d'une autre entreprise).
      /** @type {any} */ (e).champ = typeof lu.champ === 'string' ? lu.champ : null; /** @type {any} */ (e).lectureSeule = lu.lectureSeule || null; /** @type {any} */ (e).versionTropAncienne = lu.versionTropAncienne || null; // (1.388.75) jusqu'à quand ; (1.388.76) écran trop ancien
      throw e;
    }
    return lu;
  }
  /** @type {any} */ (window).Socle?.declarer('pont', { appel, appelCompte, rolesLus: () => (droitsLus && ouverte && !LECTURE ? mesRoles : null), lectureDepuis: () => lectureDepuis(), ent, dossier: { etat: () => ({ marque: marqueLue, occupe: !!enCours || nonEnregistre || attenteGardee }), changements: (/** @type {any} */ data) => changementsDe(data), recevoir: (/** @type {any[]} */ lot, /** @type {any} */ r, /** @type {any} */ data) => recevoir(lot, r, data), vu: (/** @type {string} */ k) => vu.get(k), tenir: (/** @type {string} */ c, /** @type {any} */ x) => tenir(c, x), oublier: (/** @type {string} */ k) => { vu.delete(k); base.delete(k); }, decoder: (/** @type {any} */ x) => decoder(x), garder: () => garderLaCopie(), avancer: (/** @type {any} */ r) => { marqueLue = r.marque || marqueLue; profilLu = r.profil || profilLu; autrui = r.autrui || autrui; saisiPar = r.saisiPar || saisiPar; } } }); // (1.390.386) ce que l'écran tient du serveur, pour la caisse ouverte (modules/caisse/pont) ; (1.301.0) le serveur des morceaux modules/<m>/pont/ (17 § 3.3) ; (1.390.320) et le compte (le PDF)
  // ── Les nombres : texte exact à l'aller, nombre au retour ───────────────────────────────────
  /** @param {unknown} v @returns {unknown} */
  function encoder(v) {
    if (typeof v === 'number') return Number.isInteger(v) ? v : (Number.isFinite(v) ? { '~n': String(v) } : null);
    if (Array.isArray(v)) return v.map(encoder);
    if (v && typeof v === 'object') {
      /** @type {Record<string, unknown>} */
      const o = {};
      for (const [k, x] of Object.entries(v)) if (x !== undefined && typeof x !== 'function') o[k] = encoder(x);
      return o;
    }
    return v;
  }
  /** @param {unknown} v @returns {unknown} */
  function decoder(v) {
    if (Array.isArray(v)) return v.map(decoder);
    if (v && typeof v === 'object') {
      const cles = Object.keys(v);
      if (cles.length === 1 && cles[0] === '~n') return Number(/** @type {any} */ (v)['~n']);
      /** @type {Record<string, unknown>} */
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = decoder(x);
      return o;
    }
    return v;
  }

  // ── Le découpage du dossier en objets ───────────────────────────────────────────────────────
  const COLLECTION = /^[A-Za-z_][A-Za-z0-9_]{0,60}$/;
  /** @param {unknown} v */
  const listeAIdentifiants = (v) => Array.isArray(v) && v.length > 0
    && v.every((x) => x && typeof x === 'object' && typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 200)
    && new Set(v.map((x) => x.id)).size === v.length;

  /** @typedef {{ collection: string, cle: string, rang: number | null, json: string }} Morceau */
  // Les parties du dossier que les rôles de la personne ne lui montrent pas, et celles qu'elle lit sans pouvoir les
  // écrire (brique 99). Aucune ne repart au serveur : l'écran les retouche à son ouverture (il complète une fiche
  // d'avant, il range un article), et ce n'est pas la personne qui les change. Quand elle essaie, l'écran le lui
  // refuse avant le geste (`droitsDossier`).
  /** @type {Set<string>} */ let cachees = new Set();
  /** @type {Set<string>} */ let lectureSeule = new Set();
  // La liste blanche de ce qui peut repartir (null : tout, pour qui voit toute l'entreprise).
  /** @type {Set<string> | null} */ let ecrivables = null;
  // Le propriétaire ou un administrateur : il règle les seuils et décide des accords (brique 100).
  let responsable = false, messagerie = false, proprio = false;
  // Il tient une caisse (brique 121) : la page Caisse s'ouvre, même sans lire les pièces de vente.
  let tientCaisse = false, factureTicket = false, choisitSeries = false; // (1.390.397) la facture d'un ticket, (1.390.399) les numéros de série d'une vente : un commercial les fait, sans caisse ni stock
  // (1.266.7 ; 16 § 10.1, point 4) Le rôle ne lit pas la paie d'une entreprise qui en a une : l'écran le dit.
  let paieCachee = false;
  // (1.388.95) Il valide les écarts d'inventaire (le propriétaire, un administrateur, la comptabilité interne).
  let avancerRemises = /** @type {null | (() => void)} */ (null), validerInventaire = true, couts = true, mesRoles = /** @type {string[]} */ ([]), arrivees = /** @type {any[]} */ ([]), mission = /** @type {string[]} */ ([]), droitsLus = false; // (1.390.125, COLLAB-19)
  /** @param {string} champ */
  const repart = (champ) => !cachees.has(champ) && !lectureSeule.has(champ) && (!ecrivables || ecrivables.has(champ)); const refuseSansDemander = () => Promise.reject(Object.assign(new Error('Ton rôle ne le permet pas.'), { statut: 403 })); // (issue 18, ENT2-11) ce que le rôle ne lit pas ne se demande pas
  /** @param {any} d */
  const poserDroits = (d) => {
    cachees = new Set((d && d.cachees) || []);
    lectureSeule = new Set((d && d.lectureSeule) || []);
    ecrivables = !d || d.tout !== false ? null : new Set(d.ecrivables || []);
    responsable = !!(d && d.responsable === true); messagerie = d && typeof d.messagerie === 'boolean' ? d.messagerie : responsable; proprio = d && typeof d.proprietaire === 'boolean' ? d.proprietaire : responsable;
    tientCaisse = !!(d && d.caisse === true); factureTicket = !!(d && d.facturerTicket === true); choisitSeries = !!(d && d.choisirSeries === true);
    paieCachee = !!(d && d.paieCachee === true);
    validerInventaire = !d || d.validerInventaire !== false; couts = !d || d.couts !== false; mesRoles = d && Array.isArray(d.roles) ? d.roles.map(String) : []; arrivees = d && Array.isArray(d.arrivees) ? d.arrivees : []; mission = d && Array.isArray(d.mission) ? d.mission.map(String) : []; droitsLus = !!d;
  };
  /** @param {Record<string, unknown>} data @returns {Map<string, Morceau>} */
  function decouper(data) {
    /** @type {Map<string, Morceau>} */
    const m = new Map();
    for (const [champ, brut] of Object.entries(data)) {
      if (brut === undefined || typeof brut === 'function') continue;
      if (!repart(champ)) { if (champ === 'serials' && choisitSeries && listeAIdentifiants(brut)) for (const x of /** @type {any[]} */ (brut)) { const k = `serials\u0000${x.id}`, avant = vu.get(k), json = avant ? /** @type {any} */ (window).SkanCore.serieVendue(avant.json, JSON.stringify(encoder(x))) : ''; if (avant) m.set(k, { collection: 'serials', cle: x.id, rang: avant.rang, json }); } continue; } // (1.390.399) d'une unité au stock, un vendeur ne renvoie que la pièce qui la fait sortir
      // Les questions du cabinet vivent dans les livres, au serveur (brique 44 bis) : jamais dans le dossier.
      const v = champ === 'questionsCabinet' ? [] : brut;
      if (COLLECTION.test(champ) && listeAIdentifiants(v)) {
        const rangs = SkanRangs().poser(/** @type {any[]} */ (v).map((x) => x.id), (/** @type {string} */ id) => vu.get(`${champ}\u0000${id}`)?.rang); // (UE10) rangs.js
        /** @type {any[]} */ (v).forEach((x, i) => m.set(`${champ}\u0000${x.id}`, { collection: champ, cle: x.id, rang: rangs[i], json: JSON.stringify(encoder(x)) }));
      } else {
        m.set(`_racine\u0000${champ}`, { collection: '_racine', cle: champ, rang: null, json: JSON.stringify(encoder(v)) });
      }
    }
    return m;
  }
  /** @param {{ collection: string, cle: string, contenu: unknown }[]} objets */
  function assembler(objets) {
    /** @type {Record<string, any>} */
    const data = {};
    // La racine d'abord, quel que soit l'ordre reçu : une liste vide restée à la racine (`_racine/accounts` = [],
    // écrite quand la liste était vide) ne recouvre jamais les objets de la liste. Arrivée après eux (une base qui
    // range « _racine » après « accounts »), elle les effaçait de la page, qui les supprimait ensuite en enregistrant.
    for (const o of objets) if (o.collection === '_racine') data[o.cle] = decoder(o.contenu);
    for (const o of objets) {
      if (o.collection === '_racine') continue;
      if (!Array.isArray(data[o.collection])) data[o.collection] = [];
      data[o.collection].push(decoder(o.contenu));
    }
    return data;
  }

  // Ce que le serveur a de chaque objet : son contenu (tel qu'envoyé) et sa révision.
  /** @type {Map<string, { json: string, rang: number | null, revision: number }>} */
  let vu = new Map();
  // La révision de chaque objet telle que la PAGE l'a eue (brique 112). `vu` suit le serveur : après un conflit, le
  // point de contact le relit, avant que la page ait fusionné. Un enregistrement parti entre les deux (ses données
  // d'avant) se comparait à ce `vu` neuf : il supprimait ce qu'un autre poste venait de créer (la page ne l'avait
  // jamais eu), et écrasait ce qu'il venait de changer (avec la révision du serveur, sans conflit). Il part
  // maintenant de ce que la page a eu : un objet qu'elle n'a jamais eu ne se supprime pas, et un objet changé
  // ailleurs fait un conflit (le serveur le refuse), que la page fusionne.
  /** @type {Map<string, number>} */
  let base = new Map();
  // Les pièces qu'un autre a faites (brique 117) : « collection/clé » → le nom de son auteur ('' si inconnu).
  /** @type {Record<string, string>} */
  let autrui = {};
  // (27/10/2026) Le prénom de qui a saisi chaque achat, lu avec le dossier (la frise de la pièce le dit).
  /** @type {Record<string, string>} */ let saisiPar = {};
  // La page reçoit ces données-là (une ouverture, une copie) : elle a désormais chaque objet de `vu`.
  const adopter = () => { base = new Map([...vu].map(([k, v]) => [k, v.revision])); };
  // La copie du poste (`contenuDeLaCopie`) : ses objets, ses questions, ses droits, et la marque de la lecture qu'elle reflète, d'où le serveur la complète (H20).
  const reprendreLaCopie = (/** @type {any} */ c) => {
    vu = new Map(c.objets.map((/** @type {any} */ o) => [`${o.collection}\u0000${o.cle}`, { json: JSON.stringify(o.contenu), rang: o.rang, revision: o.revision }]));
    adopter(); questionsLues = c.questions || []; marqueLue = c.marque || ''; profilLu = c.profil || ''; poserDroits(c.droits);
  };

  /** @type {Set<string>} */ const emissionsIncertaines = new Set(); // (1.390.251) émissions parties sans réponse revenue
  const nosEmissions = (/** @type {any} */ disk) => { const e = [...emissionsIncertaines].filter((id) => (disk.documents || []).some((/** @type {any} */ d) => d && d.id === id && d.number && d.status !== 'brouillon')); emissionsIncertaines.clear(); return e; };
  // ── Enregistrer : un seul envoi à la fois ; le suivant part avec le dernier état du dossier ──
  /** @type {Promise<unknown> | null} */
  let enCours = null;
  /** @type {Record<string, unknown> | null} */
  let enAttente = null;
  // Ce qui a changé dans le dossier par rapport à ce que le serveur a (`vu`) : chaque objet changé,
  // ajouté ou retiré, avec la révision qu'on lui connaissait.
  /** @param {Record<string, unknown>} data */
  function changementsDe(data) {
    const maintenant = decouper(data);
    const changements = [];
    for (const [k, m] of maintenant) {
      // Un ticket encaissé sans réseau part par la file des tickets, jamais avec le dossier (brique 120).
      if (m.collection === 'documents' && m.json.includes('"caisseHorsLigne":true')) continue;
      const avant = vu.get(k);
      // La page a la version du serveur : elle l'a désormais (une fusion la lui a donnée).
      if (avant && avant.json === m.json) base.set(k, avant.revision);
      if (!avant || avant.json !== m.json || avant.rang !== m.rang) {
        changements.push({ collection: m.collection, cle: m.cle, rang: m.rang, revision: base.has(k) ? base.get(k) ?? null : null, contenu: JSON.parse(m.json) });
      }
    }
    for (const [k] of vu) {
      if (!maintenant.has(k)) {
        const [collection = '', cle = ''] = k.split('\u0000');
        // Une partie qui ne repart pas n'est pas supprimée pour autant : on ne l'a simplement pas renvoyée.
        if (!repart(collection === '_racine' ? cle : collection)) continue;
        // Un objet que la page n'a jamais eu (un autre poste vient de le créer) ne se supprime pas : elle ne l'a pas retiré.
        if (!base.has(k)) continue;
        changements.push({ collection, cle, rang: null, revision: base.get(k) ?? null, contenu: null });
      }
    }
    return changements;
  }
  // Le matricule de la fiche société, déjà celui d'une autre entreprise (E5) : le serveur refuse tout l'envoi (0071), et
  // la page le gardait ; chaque enregistrement suivant repartait avec lui et se faisait refuser à son tour — un client,
  // un devis, plus rien ne s'enregistrait, avec la phrase du matricule (vu sur le serveur d'essai, 06/10/2026). Seul ce
  // changement-là est refusé désormais : la fiche reprend le matricule que le serveur a, le reste repart, et l'écran dit
  // ce qui n'a pas changé (ce qui a été tapé, ce que la fiche garde, pourquoi). `false` : le refus vient d'ailleurs, il
  // se dit tel quel.
  /** @type {{ tape: string, garde: string, motif: string, bouton: string | null } | null} */
  let matriculeRefuse = null;
  /** @param {unknown} e @param {{ collection: string, cle: string }[]} lot @param {Record<string, any>} data */
  function garderLeMatricule(e, lot, data) {
    const x = /** @type {any} */ (e);
    if (!x || x.statut !== 403 || x.champ !== 'matriculeFiscal') return false;
    if (!lot.some((c) => c.collection === '_racine' && c.cle === 'company')) return false;
    const fiche = data.company;
    const avant = vu.get('_racine\u0000company');
    const garde = String((avant ? JSON.parse(avant.json).matricule : '') ?? '');
    if (!fiche || typeof fiche !== 'object' || String(fiche.matricule ?? '') === garde) return false;
    matriculeRefuse = { tape: String(fiche.matricule ?? ''), garde, motif: String(x.message), bouton: x.bouton || null }; // (1.390.331) « demander_acces »
    fiche.matricule = garde;
    return true;
  }
  // (1.390.399) Ce que le serveur a écrit ou gardé d'autre que ce qu'on lui envoyait (un numéro de série : serveur/v10/series.ts) : la page le prend, et dit pourquoi. Avant, un seul numéro refusé bloquait tous les enregistrements suivants.
  /** @type {string[]} */ let rendus = []; const rendre = (/** @type {any[]} */ remis, /** @type {any} */ data) => { const C = /** @type {any} */ (window).SkanCore; for (const x of remis) { const k = `${x.collection}\u0000${x.cle}`, l = data[x.collection], i = Array.isArray(l) ? l.findIndex((y) => y && y.id === x.cle) : -1, su = vu.get(k); if (i < 0 || !su) continue; if (C.serieVendue(su.json, JSON.stringify(encoder(l[i]))) === su.json) l[i] = decoder(x.contenu); vu.set(k, { json: JSON.stringify(x.contenu), rang: su.rang, revision: x.revision }); base.set(k, x.revision); } const motifs = remis.map((x) => x.motif).filter(Boolean); rendus.push(...motifs); window.dispatchEvent(new CustomEvent('skanfact-remis', { detail: motifs })); };
  // Envoyer le dossier : `true` quand le serveur a tout ; `{ conflict, disk }` quand un objet a changé
  // ailleurs ; `{ horsLigne }` quand le réseau manque et que ce poste a gardé l'enregistrement (brique 73).
  // `matriculeRepris` : le matricule de la fiche a déjà été repris une fois dans cet envoi (un seul nouvel essai).
  /** @param {Record<string, unknown>} data @param {boolean} [matriculeRepris] */
  async function envoyer(data, matriculeRepris = false) {
    const changements = changementsDe(data);
    if (!changements.length) return true;
    // Par paquets : un premier enregistrement peut porter tout un dossier.
    for (let i = 0; i < changements.length; i += 500) {
      const lot = changements.slice(i, i + 500);
      let r; const minuteur = setTimeout(() => tendreLeFilet(data), 3_000); // (H20) sans réponse après trois secondes, ce poste le garde ; après douze, il fait comme sans réseau
      try {
        r = await poste.sansSilence(appel('POST', '/dossier-v10', { changements: lot }, true), 12_000, { octets: JSON.stringify(lot).length }).finally(() => clearTimeout(minuteur));
      } catch (x) { let e = x;
        // Un objet a changé ailleurs (un autre membre de l'équipe, un autre onglet) : le serveur n'a RIEN écrit de ce lot. On relit le dossier et on
        // le rend à la v10 comme elle l'attend (`conflict`, `disk`) : elle fusionne pièce par pièce (`mergeData`), le dit, puis réenregistre. Comme dans la v10,
        // la version enregistrée gagne (`syncWrittenAt` plus récent) : ce qui se contredit est mis de côté (`conflictArchive`) et dit, jamais écrit par-dessus le serveur.
        // (16 § 10.1, urgence 2) Avec ce que la page avait du serveur (`ancetre`, lu AVANT de relire) : la fusion du pointage y distingue une case effacée d'une case jamais posée. (1.390.384) Et seulement ce que la PAGE avait vraiment (`base`).
        if (/** @type {any} */ (e).statut === 409) try { return { conflict: true, ancetre: assembler(objetsVus().filter((o) => base.get(`${o.collection}\u0000${o.cle}`) === o.revision)), disk: Object.assign(await relire(), { syncWrittenAt: Date.now() }) }; } catch (y) { e = y; } // (H20) le réseau s'est tu entre les deux : le changement se garde, comme sans réponse
        // Le réseau manque : sur « mon ordinateur », l'enregistrement se garde et partira seul.
        if (gardableHorsLigne(e)) return await mettreEnAttente(data);
        // Le matricule de la fiche, seul refusé : la fiche reprend le sien, et le reste repart.
        if (!matriculeRepris && garderLeMatricule(e, lot, data)) return envoyer(data, true);
        throw Object.assign(/** @type {object} */ (refusHorsLigne(e)), i ? { dejaEnregistres: i } : {}); // (1.388.84, CE2-02) les lots d'avant sont sur le serveur : l'écran le dit
      }
      recevoir(lot, r, data);
    }
    garderLaCopie();
    return true;
  }
  const recevoir = (/** @type {any[]} */ lot, /** @type {any} */ r, /** @type {any} */ data) => {
    for (const [j, c] of lot.entries()) {
      const k = `${c.collection}\u0000${c.cle}`;
      const rev = r.revisions[j] && r.revisions[j].revision;
      if (c.contenu === null) { vu.delete(k); base.delete(k); } else { vu.set(k, { json: JSON.stringify(c.contenu), rang: c.rang, revision: rev }); base.set(k, rev); }
    } if (r.suite) /** @type {any} */ (window).skanfact.suiteDesMouvements(r.suite); // (1.390.399) ce que le serveur en a repris (modules/caisse/pont)
    if (Array.isArray(r.remis)) rendre(r.remis, data);
  };
  // (1.87.6) Un enregistrement refusé faute de réseau, sur un poste qui ne garde rien : l'écran l'a encore (« rien n'est
  // perdu tant que l'application reste ouverte »), et il repart seul au retour du réseau, comme ce que garde « mon
  // ordinateur ». Avant, il attendait le prochain geste : fermée la fenêtre, le client créé restait à l'écran sans être
  // sur le serveur, et un rechargement l'effaçait (vu en recette le 21/10/2026).
  let nonEnregistre = false, filet = Promise.resolve(false); // (H20) `filet` : vrai quand ce qui attend une réponse est gardé ici, au cas où la page se fermerait avant elle
  /** @param {Record<string, unknown>} data */
  function enregistrer(data) {
    enAttente = data;
    if (enCours) return enCours;
    enCours = (async () => {
      try {
        /** @type {unknown} */
        let r = true;
        // Après un conflit, la v10 fusionne et renvoie tout : ce qui attendait part avec elle.
        while (enAttente) { const d = enAttente; enAttente = null; r = await envoyer(d); if (r !== true) { enAttente = null; break; } }
        if (r && /** @type {any} */ (r).conflict) /** @type {any} */ (r).emises = nosEmissions(/** @type {any} */ (r).disk);
        // Ce qui attendait le réseau est parti avec cet envoi.
        if (r === true && attenteGardee) await finirAttente(0);
        else if (r === true && nonEnregistre) poste.envoye(0);
        if (r === true) { nonEnregistre = false; await replierLeFilet(); }
        // Le matricule refusé seul (E5) : l'écran le dit. Refusé pendant une reprise à l'ouverture (`rejouer`), il se
        // dit au premier enregistrement qui suit.
        if (matriculeRefuse) {
          const m = matriculeRefuse;
          matriculeRefuse = null;
          return r === true ? { matriculeRefuse: m } : { .../** @type {any} */ (r), matriculeRefuse: m };
        }
        return r;
      } catch (e) {
        // L'envoi refusé quand même : le refus se dit tel quel (« Rien n'a été enregistré »), sans le matricule d'avant.
        matriculeRefuse = null;
        if (e && /** @type {any} */ (e).horsLigne) nonEnregistre = true; else if (attenteGardee) await retenir(e, data); else await replierLeFilet();
        throw e;
      } finally { enCours = null; }
    })();
    return enCours;
  }

  // Le dossier tel que le serveur l'a, et ce qu'on en sait désormais (révisions).
  // Relire par différence (brique 119 ; docs/leger.md, S4) : sur « mon ordinateur », la copie du poste porte la marque de
  // sa dernière lecture ; le serveur ne renvoie que ce qui a changé depuis (et ce qui a été retiré), que la copie reçoit.
  // Sans copie, ou quand le serveur ne peut pas compléter cette copie-là (une autre base, d'autres rôles), tout repart.
  /** @type {string} */ let marqueLue = '';
  /** @type {string} */ let profilLu = '';
  // Les questions du cabinet ne dépendent pas du dossier : elles partent AVEC lui, pas après lui (docs/leger.md, S2). Sur
  // une connexion lente, une demande qui attend la réponse d'une autre coûte un aller-retour de plus.
  async function relire() {
    const copie = poste.garde() ? (await poste.lireCopie(ent).catch(() => null))?.contenu : null; if (avancerRemises && copie && copie.droits && copie.droits.tout === true) { avancerRemises(); avancerRemises = null; } // (1.390.211) les remises partent avec le dossier
    const depuis = copie && copie.marque && copie.profil ? `?depuis=${encodeURIComponent(copie.marque)}&profil=${encodeURIComponent(copie.profil)}` : '';
    const lus = Promise.all([appel('GET', `/dossier-v10${depuis}`), questionsDuCabinet()]), [r, questions] = await (copie ? poste.sansSilence(lus, 8_000, { sinon: async () => copie }) : lus); // (H20) un réseau qui se tait : la copie s'ouvre
    poserDroits(r.droits);
    autrui = r.autrui || {};
    saisiPar = r.saisiPar || {};
    /** @type {any[]} */
    let objets = r.objets;
    if (r.partiel && copie) {
      /** @type {Map<string, any>} */
      const tous = new Map(copie.objets.map((/** @type {any} */ o) => [`${o.collection}\u0000${o.cle}`, o]));
      for (const x of r.retires || []) tous.delete(`${x.collection}\u0000${x.cle}`);
      for (const o of r.objets) tous.set(`${o.collection}\u0000${o.cle}`, o);
      // Dans l'ordre que le serveur rendrait : la racine, puis chaque liste par rang.
      objets = [...tous.values()].sort((a, b) => (a.collection === '_racine' ? 0 : 1) - (b.collection === '_racine' ? 0 : 1)
        || (a.collection < b.collection ? -1 : a.collection > b.collection ? 1 : 0) || (a.rang ?? 0) - (b.rang ?? 0) || (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0));
    }
    marqueLue = r.marque || ''; profilLu = r.profil || '';
    vu = new Map();
    for (const o of objets) vu.set(`${o.collection}\u0000${o.cle}`, { json: JSON.stringify(o.contenu), rang: o.rang, revision: o.revision });
    const data = assembler(objets);
    data.questionsCabinet = questions;
    questionsLues = data.questionsCabinet;
    garderLaCopie();
    return data;
  }

  // ── La copie du poste (brique 72 ; docs/hors-ligne.md, H3) ─────────────────────────────────
  // Sur « mon ordinateur », ce que le serveur a (les objets et leurs révisions, tels que `vu` les
  // connaît) se garde chiffré après chaque lecture et chaque enregistrement ; sans réseau, l'écran
  // s'ouvre dessus.
  /** @type {any[]} */ let questionsLues = []; let ouverte = false; // la page a son dossier : un refus d'avant ne dit rien des droits qu'elle avait
  /** @type {ReturnType<typeof setTimeout> | null} */ let copieAFaire = null;
  const objetsVus = () => [...vu].map(([k, v]) => {
    const [collection = '', cle = ''] = k.split('\u0000');
    return { collection, cle, rang: v.rang, revision: v.revision, contenu: JSON.parse(v.json) };
  }).sort((a, b) => (a.collection < b.collection ? -1 : a.collection > b.collection ? 1 : (a.rang ?? 0) - (b.rang ?? 0)));
  // La copie : les objets et leurs révisions, les questions, les droits, et la marque de la lecture qu'elle reflète.
  const contenuDeLaCopie = () => ({ objets: objetsVus(), questions: questionsLues, marque: marqueLue, profil: profilLu,
    droits: { cachees: [...cachees], lectureSeule: [...lectureSeule], ecrivables: ecrivables ? [...ecrivables] : [], tout: !ecrivables, responsable, messagerie, proprietaire: proprio, caisse: tientCaisse, facturerTicket: factureTicket, choisirSeries: choisitSeries, paieCachee, validerInventaire, couts, roles: [...mesRoles], mission: [...mission] } });
  function garderLaCopie() {
    if (!poste.garde()) return;
    if (copieAFaire) clearTimeout(copieAFaire);
    copieAFaire = setTimeout(() => {
      copieAFaire = null;
      poste.ecrireCopie(ent, contenuDeLaCopie()).catch(() => { /* sans copie, le hors-ligne attendra la prochaine */ });
    }, 300);
  }
  // Un ticket encaissé est un fait : la copie le garde AVANT que l'écran ne le dise (défaut trouvé le 01/10/2026 : une
  // page rouverte sans réseau dans les 300 ms oubliait le dernier ticket en ligne, jusqu'au retour du réseau).
  async function garderLaCopieMaintenant() {
    if (!poste.garde()) return;
    if (copieAFaire) { clearTimeout(copieAFaire); copieAFaire = null; }
    await poste.ecrireCopie(ent, contenuDeLaCopie()).catch(() => { /* sans copie, le hors-ligne attendra la prochaine */ });
  }
  // ── Enregistrer sans réseau (brique 73 ; docs/hors-ligne.md, H5) ─────────────────────────────
  // Sur « mon ordinateur », un enregistrement qui ne trouve pas le serveur se GARDE (chiffré) : l'état
  // du dossier que l'écran a enregistré, qui partira par rapport à la copie (ses révisions disent au
  // serveur ce que le poste avait vu). Il part seul au retour du réseau, par le chemin ordinaire : ce
  // qui a changé ailleurs entre-temps revient en conflit, et la v10 fusionne comme toujours (la version
  // du serveur gardée, l'autre mise de côté et dite). Rien ne se double : un objet enregistré ne
  // diffère plus de ce que le serveur a.
  let attenteGardee = false;
  // Le seuil de la retenue à la source, en dinars (1.155.0 ; lu au chargement, voir `loadData`).
  let seuilRetenue = 0, reglesLues = Promise.resolve();   // reglesLues (1.357.0) : se résout quand le seuil et la FODEC du jour sont lus
  // Le taux de la FODEC, en % (1.155.0 ; règle `fodec.taux`, en millionièmes, lue au chargement comme le seuil).
  let tauxFodec = 0, signaturePrete = /** @type {boolean | null} */ (null);   // (1.353.0) DigiGo branché ET un signataire désigné ; null : pas encore su
  let attenteN = 0;
  // Ce que la personne a fait : les pièces et les fiches (les réglages du dossier ne se comptent pas).
  /** @param {{ collection: string }[]} changements */
  const compter = (changements) => changements.filter((c) => c.collection !== '_racine').length;
  // (27/10/2026) Le brouillon d'une pièce neuve, gardé sur cet appareil quand il le garde (« mon ordinateur », `garde()`).
  const brouillonDe = (/** @type {string} */ sorte) => ({
    garde: () => !!poste.garde(),
    garder: (/** @type {unknown} */ contenu) => poste.garderBrouillon(ent, contenu, sorte).catch(() => {}),
    relire: () => poste.relireBrouillon(ent, sorte).catch(() => null),
    effacer: () => poste.effacerBrouillon(ent, sorte).catch(() => {}),
  });
  /** @param {unknown} e */
  const gardableHorsLigne = (e) => !!(e && /** @type {any} */ (e).horsLigne) && poste.garde() && !poste.limite();
  // Sans réseau, sur un poste qui ne peut pas garder (brique 75 : pas de stockage persistant, ou plus
  // de 72 heures sans le serveur) : le refus dit pourquoi, et reste un refus « hors ligne ».
  /** @param {unknown} e */
  const refusHorsLigne = (e) => {
    const l = e && /** @type {any} */ (e).horsLigne && poste.garde() ? poste.limite() : null;
    return l ? Object.assign(new Error(l), { horsLigne: true }) : e;
  };
  // Jamais à la place de ce qu'un autre onglet garde ; repliée, il ne reste rien à remettre (H20).
  const tendreLeFilet = (/** @type {any} */ data) => { if (!poste.garde() || poste.limite()) return; const copie = contenuDeLaCopie(); filet = filet.then(async (tendu) => { if (!tendu && !attenteGardee && await poste.lireAttente(ent)) return false; await poste.ecrireAttente(ent, { data, copie, filet: !attenteGardee }); return true; }).catch(() => false); };
  const replierLeFilet = () => (filet = filet.then(async (tendu) => { if (tendu && !attenteGardee) await poste.effacerAttente(ent); return false; }).catch(() => false));
  // (H21) Ce qui attend porte avec lui la copie qu'il suit : celle du poste peut avancer sans lui (une réunion relit le serveur), et ce qu'un autre venait de créer se
  // lisait alors comme retiré ici, puis s'effaçait au serveur.
  /** @param {Record<string, unknown>} data */
  async function mettreEnAttente(data) {
    const copie = contenuDeLaCopie();
    await poste.ecrireCopie(ent, copie);
    await poste.ecrireAttente(ent, { data, copie });
    attenteGardee = true;
    attenteN = compter(changementsDe(data));
    annoncerAttente();
    return { horsLigne: true };
  }
  // (H21) La page est ouverte sur ce qui attend, et le serveur ne le prend pas : gardé ici, avec ce qui s'y est ajouté (modules/socle/pont/refuses.js).
  const refuses = () => /** @type {any} */ (window).SkanRefuses, retenir = async (/** @type {any} */ e, /** @type {any} */ data) => { attenteN = compter(changementsDe(data)); annoncerAttente(); await refuses().retenir(e, data, contenuDeLaCopie(), attenteN, relancer); };
  /** @param {number} conflits @param {boolean} [sortie] @param {string[]} [dits] */
  async function finirAttente(conflits, sortie = false, dits = []) {
    const n = attenteN;
    attenteGardee = false; attenteN = 0;
    await poste.effacerAttente(ent);
    poste.envoye(n, conflits, sortie, dits);
  }
  // ── La caisse sans réseau (brique 120 ; docs/caisse.md, H1 à H4) ────────────────────────────────────────────
  // Le poste qui tient la caisse sait, depuis son dernier contact, la forme de la série, le prochain numéro et la fin de
  // sa chaîne (`numerotation`, gardée sur « mon ordinateur » seulement : des numéros et une empreinte, rien d'autre).
  // Sans réseau, il numérote et chaîne lui-même ; ses tickets attendent chiffrés, dans l'ordre (`fileTickets`).
  // La même formule que serveur/caisse/chaine.ts : elles ne divergent pas.
  const CLE_NUMEROTATION = `skanfact.caisse.${ent}`;
  /** @type {any} */ let numerotation = null;
  try { numerotation = poste.garde() ? JSON.parse(localStorage.getItem(CLE_NUMEROTATION) || 'null') : null; } catch { numerotation = null; }
  /** @param {any} n */
  function retenirNumerotation(n) {
    numerotation = n || null;
    try { if (numerotation && poste.garde()) localStorage.setItem(CLE_NUMEROTATION, JSON.stringify(numerotation)); else localStorage.removeItem(CLE_NUMEROTATION); } catch { /* sans mémoire : pas de caisse sans réseau */ }
  }
  /** @param {unknown} v @returns {unknown} */
  const trier = (v) => (Array.isArray(v) ? v.map(trier) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((c) => [c, trier(/** @type {any} */ (v)[c])])) : v);
  /** @param {string} t */
  const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((o) => o.toString(16).padStart(2, '0')).join('');
  // Un objet que le serveur vient d'écrire : l'écran le tient pour vu, à sa révision.
  /** @param {string} collection @param {{ cle: string, contenu: any, rang: number | null, revision: number }} x */
  const tenir = (collection, x) => { const k = `${collection}\u0000${x.cle}`; vu.set(k, { json: JSON.stringify(x.contenu), rang: x.rang, revision: x.revision }); base.set(k, x.revision); };
  // Un mouvement que le serveur pose dans le dossier (l'écart du Z, 1.82.0 ; l'argent du tiroir, 1.390.369) : il rejoint ce que
  // l'écran tient, sinon la Trésorerie gardait l'ancien solde de la caisse jusqu'au rechargement de la page.
  /** @param {any} mouvement @param {string} [ou] */
  async function tenirMouvement(mouvement, ou = 'movements') {
    if (!mouvement) return;
    tenir(ou, mouvement);
    const d = /** @type {any} */ (window).__data;
    if (d && Array.isArray(d[ou]) && !d[ou].some((/** @type {any} */ m) => m && m.id === mouvement.contenu.id)) d[ou].push(decoder(mouvement.contenu));
    await garderLaCopieMaintenant();
  }
  /** @param {any} doc @param {string} net @param {string} numero @param {string} encaisseLe */
  const ticketDuPoste = (doc, net, numero, encaisseLe) => ({ numero, encaisseLe, date: doc.date ?? null, client: doc.clientId || '', lignes: doc.lines ?? [], netAPayer: net,
    paiements: (Array.isArray(doc.payments) ? doc.payments : []).map((/** @type {any} */ p) => ({ mode: p.method ?? null, montant: p.amount ?? null })) });
  /** @param {string} format @param {string} prefixe @param {number} annee @param {number} n */
  const formaterNumero = (format, prefixe, annee, n) => {
    const largeur = Number((/\{N:([1-9])\}/.exec(format) || [])[1] || 1);
    return format.replaceAll('{P}', prefixe).replaceAll('{AAAA}', String(annee)).replace(/\{N(:[1-9])?\}/, String(n).padStart(largeur, '0'));
  };
  // Le ticket que le poste fait : son numéro (une série remise à zéro chaque année repart à 1 au changement d'année), et
  // son maillon : empreinte = sha256(précédente || sha256(ticket)).
  /** @param {any} document @param {string} net */
  async function faireTicket(document, net) {
    const n = numerotation;
    const annee = Number(String(document.date || '').slice(0, 4)) || new Date().getFullYear();
    const numero = n.serie.remise === 'annuelle' && n.prochain.periode !== annee ? 1 : n.prochain.numero;
    const texte = formaterNumero(n.serie.format, n.serie.prefixe, annee, numero);
    const encaisseLe = new Date().toISOString();
    const empreinte = await sha256(n.chaine + await sha256(JSON.stringify(trier(ticketDuPoste(document, net, texte, encaisseLe)))));
    return { poste: { session: n.session, numero: texte, precedente: n.chaine, empreinte, encaisseLe, horsLigne: false },
      etat: { ...n, prochain: { numero: numero + 1, periode: n.serie.remise === 'annuelle' ? annee : n.prochain.periode } } };
  }
  /** @type {any[]} */ let fileTickets = [];
  const CLE_FILE = `${ent}#tickets`;
  const ecrireFileTickets = async () => { if (fileTickets.length) await poste.ecrireAttente(CLE_FILE, { tickets: fileTickets }); else await poste.effacerAttente(CLE_FILE); };
  const lireFileTickets = async () => { const f = await poste.lireAttente(CLE_FILE).catch(() => null); fileTickets = f && Array.isArray(f.contenu.tickets) ? f.contenu.tickets : []; };
  // Ce qui attend le réseau : les changements du dossier et les tickets.
  const annoncerAttente = () => poste.attente(attenteN + fileTickets.length);
  // Les tickets qui attendent se montrent à l'écran (la page s'ouvre sur la copie du serveur, qui ne les a pas encore).
  /** @param {any} data */
  function avecTicketsEnAttente(data) {
    if (!data || !Array.isArray(data.documents) || !fileTickets.length) return data;
    const ids = new Set(data.documents.map((/** @type {any} */ d) => d.id));
    for (const t of fileTickets) if (!ids.has(t.document.id)) data.documents.push(decoder({ ...t.document, number: t.poste.numero, numeroPoste: t.poste.numero, status: 'envoyée', caisseHorsLigne: true }));
    return data;
  }
  // Remettre les tickets, dans l'ordre, un par un ; chacun remplace à l'écran celui que le poste montrait. Un refus du
  // serveur (autre que le réseau) arrête la remise et se dit : le ticket reste gardé, rien n'est perdu.
  /** @type {Promise<number> | null} */ let remise = null; let refusDeRemise = ''; // (1.390.397) ce que le serveur en a dit
  function remettreTickets() {
    if (remise) return remise;
    remise = (async () => {
      let n = 0;
      /** @type {any} */ let dernier = null;
      while (fileTickets.length) {
        const t = fileTickets[0];
        try { dernier = await poste.sansSilence(appel('POST', '/dossier-v10/ticket', t), 12_000); } catch (e) {
          refusDeRemise = /** @type {any} */ (e).horsLigne ? '' : String(/** @type {any} */ (e).message || e);
          if (refusDeRemise) poste.annoncer(`Le ticket ${t.poste.numero}, encaissé sans réseau, n'a pas pu être remis : ${/** @type {any} */ (e).message || e}. Il reste gardé sur ce poste.`, 'Réessayer', () => { void remettreTickets(); });
          break;
        }
        const k = `documents\u0000${t.document.id}`;
        vu.set(k, { json: JSON.stringify(dernier.contenu), rang: t.rang, revision: dernier.revision });
        base.set(k, dernier.revision);
        const L = /** @type {any} */ (window).__data && /** @type {any} */ (window).__data.documents;
        if (Array.isArray(L)) { const i = L.findIndex((/** @type {any} */ d) => d.id === t.document.id); if (i >= 0) L[i] = decoder(dernier.contenu); }
        fileTickets.shift();
        await ecrireFileTickets();
        n++;
      }
      // Tout est remis : l'état du serveur fait foi pour la suite.
      if (!fileTickets.length && dernier) retenirNumerotation(dernier.caisse);
      if (n) {
        garderLaCopie();
        // Tout est parti (et rien d'autre n'attend) : le bandeau le dit ; sinon, il compte ce qui attend encore.
        if (!fileTickets.length && !attenteGardee) poste.envoye(n); else annoncerAttente();
        // La page Caisse redit son état (elle disait « Sans réseau »).
        window.dispatchEvent(new Event('skanfact-tickets-remis'));
      }
      return n;
    })().finally(() => { remise = null; });
    return remise;
  }
  // Au retour du réseau, et toutes les 30 secondes tant que quelque chose attend : les tickets d'abord, dans l'ordre,
  // puis l'écran réenregistre.
  let surLaCopie = false; const relancer = () => { // (H20) puis la page ouverte sur la copie prend ce que les autres ont fait depuis
    const w = /** @type {any} */ (window);
    void (fileTickets.length ? remettreTickets() : Promise.resolve(0)).then(() => {
      if (!fileTickets.length && (attenteGardee || nonEnregistre) && !enCours && !refuses().enPause() && w.__data && typeof w.__enregistrerMaintenant === 'function') return w.__enregistrerMaintenant();
    }).then(() => { if (surLaCopie) void voirAilleurs(); });
  };
  poste.auRetour(relancer);
  setInterval(() => { if (navigator.onLine && !poste.etat()?.hors) relancer(); }, 30_000); // hors ligne, le poste guette le retour lui-même (poste.js)
  // (1.94.0) Les questions du cabinet, relues toutes les deux minutes et au retour sur l'onglet (`skanfact-questions`). (audit #30, ROB-3) Avec elles, ce qu'un
  // AUTRE poste a écrit depuis la lecture (révisions que `vu` ne connaît pas) : l'écran le dit (`skanfact-ailleurs`) ; nos propres envois sont déjà dans `vu`.
  const autreRev = (/** @type {any} */ o) => { const k = `${o.collection}\u0000${o.cle}`, v = vu.get(k); if (!v || v.revision === o.revision || !SkanRangs().memeContenu(v.json, o.contenu)) return !v || v.revision !== o.revision; v.revision = o.revision; if (base.has(k)) base.set(k, o.revision); return false; };
  // (1.390.312) Les factures que le SERVEUR a lues (achats/lecture-fond.ts) entrent dans la pile « À vérifier » tout de suite : la page les
  // reçoit (`__adopterPile`), le pont les compte comme lues (jamais « changé sur un autre poste », ni réécrites comme neuves).
  const pileDuServeur = (/** @type {any} */ r) => { const w = /** @type {any} */ (window), l = r && r.partiel && w.__adopterPile ? (r.objets || []).filter((/** @type {any} */ o) => o.collection === 'aVerifier' && !vu.has(`aVerifier\u0000${o.cle}`)) : []; for (const o of l) vu.set(`aVerifier\u0000${o.cle}`, { json: JSON.stringify(o.contenu), rang: o.rang, revision: o.revision }); if (l.length) w.__adopterPile(l.map((/** @type {any} */ o) => decoder(o.contenu))); };
  const lectureDepuis = () => `/dossier-v10?depuis=${encodeURIComponent(marqueLue)}&profil=${encodeURIComponent(profilLu)}`; async function voirAilleurs() { if (!marqueLue || enCours || nonEnregistre || attenteGardee) return; /** @type {any} */ const r = await appel('GET', lectureDepuis()).catch(() => null); if (r && surLaCopie) { surLaCopie = false; poste.aJour(!!r.partiel); void regarderLEssai(/** @type {any} */ (window).__data, true); } if (r) window.dispatchEvent(new CustomEvent('skanfact-relu', { detail: r.droits })); pileDuServeur(r); if (!r || !r.partiel) return; const suivi = (/** @type {any} */ o) => location.hash.startsWith('#/caisse') && (cachees.has(o.collection) || ['accounts', 'catalog', 'clients', 'priceLists'].includes(o.collection)), neufs = (r.objets || []).filter((/** @type {any} */ o) => autreRev(o) && !suivi(o)), n = neufs.length + (r.retires || []).filter((/** @type {any} */ x) => vu.has(`${x.collection}\u0000${x.cle}`) && !suivi(x)).length; if (n) window.dispatchEvent(new CustomEvent('skanfact-ailleurs', { detail: { lu: r } })); } // (1.390.386) la caisse suit d'elle-même ses articles, ses prix, ses comptes et ses clients ; les tickets d'une autre caisse, qu'un caissier reçoit pour le stock, ne sont pas « des pièces faites ailleurs »
  async function relireLesQuestions() {
    if (!ent || LECTURE || document.hidden || !navigator.onLine) return; void voirAilleurs();
    /** @type {any[] | null} */ const q = await questionsDuCabinet().catch(() => null);
    if (!q || JSON.stringify(q) === JSON.stringify(questionsLues)) return;
    questionsLues = q;
    garderLaCopie();
    window.dispatchEvent(new CustomEvent('skanfact-questions', { detail: q }));
  }
  setInterval(() => { void relireLesQuestions(); }, 120_000); /** @type {any} */ (window).__relireQuestions = relireLesQuestions; // (#26, PONT-1) l'écran la relit avant de dire qu'une question n'existe plus
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void relireLesQuestions(); else if (enCours) tendreLeFilet(/** @type {any} */ (window).__data); });
  // À l'ouverture, avec le réseau : ce qui attendait part d'abord, par rapport à la copie qu'il suit ; ce qui avait changé ailleurs se fusionne comme la v10 le fait
  // (version du serveur gardée, l'autre mise de côté) ; ce que le serveur refuse se met à part (H21, modules/socle/pont/refuses.js) ; puis le dossier se relit.
  /** @param {any} attente ce que le poste gardait : les données, leur copie, et comment elles ont été gardées */
  async function rejouer({ data, copie, sortie = false, filet: duFilet = false }) {
    const c = copie || (await poste.lireCopie(ent))?.contenu;
    if (c) {
      reprendreLaCopie(c); // ce qui attendait a été fait sur elle
      attenteGardee = true; rendus = [];
      attenteN = compter(changementsDe(data));
      const C = /** @type {any} */ (window).SkanCore, passer = (/** @type {any} */ d) => envoyer(d).catch(async (e) => { const l = await refuses().trier(e, d); aPart += l.length; attenteN -= compter(l); return envoyer(d); });
      let conflits = 0, aPart = 0, /** @type {string[]} */ dits = [], /** @type {any} */ m = { data }, /** @type {any} */ r = await passer(data);
      for (let i = 0; i < 3 && r && r.conflict; i++) {
        m = C.mergeData(m.data, r.disk, r.ancetre);
        conflits += m.counts.conflicts || 0; dits.push(...C.phrasesDeFusion(m, m.data.company.currency));
        // Le dossier fusionné contient déjà la version relue : chaque objet repart dans la révision du serveur, comme quand la page
        // est ouverte (`apresFusion`). (1.390.384) Le pointage seul le faisait ; un paiement ajouté à celui d'un autre était refusé.
        adopter();
        r = await passer(m.data);
      }
      if (r !== true) throw Object.assign(new Error('Un autre poste enregistre en même temps que celui-ci.'), { horsLigne: !!r.horsLigne, statut: 409 });
      // (H20) La page s'était fermée avant la réponse, ou (H21) tout ce qui attendait vient d'être mis à part : « enregistré » n'est pas à dire.
      if ((duFilet || (aPart && !attenteN)) && !conflits && !dits.length && !rendus.length) { attenteGardee = false; attenteN = 0; await poste.effacerAttente(ent); }
      else await finirAttente(conflits, sortie, [...dits, ...rendus]);
    } else await poste.effacerAttente(ent);
    return await relire();
  }

  // ── Un appareil retiré (briques 74 et 74 bis ; docs/hors-ligne.md, H9 et H10) ─────────────────
  // La session est finie (401). Si le serveur dit que cet appareil est retiré (`effacer`), ce qui
  // attendait le réseau lui est d'abord REMIS (en quarantaine : le propriétaire décidera), puis le poste
  // oublie tout ; l'entrée le dit. Si la remise ne passe pas (le réseau retombe, le serveur trébuche),
  // rien ne s'efface : la prochaine connexion réessaiera.
  /** @type {Promise<void> | null} */ let finEnCours = null;
  /** @param {any} lu */
  const finDeSession = (lu) => (intervention ? Promise.resolve(/** @type {any} */ (window).SkanLecture.finie(lu)) : finEnCours = finEnCours || (async () => { try { sessionStorage.setItem('skanfact.sortie', '1'); if (location.pathname.startsWith('/v10/')) sessionStorage.setItem('skanfact.destination', location.pathname + location.search + location.hash); } catch { /* sans stockage */ } try { const w = /** @type {any} */ (window); if (vu.size && w.__data && changementsDe(w.__data).length) { if (poste.garde()) { const copie = contenuDeLaCopie(); await poste.ecrireCopie(ent, copie); await poste.ecrireAttente(ent, { data: w.__data, copie, sortie: true }); } else sessionStorage.setItem('skanfact.sortie', 'perdu'); } } catch { /* rien de gardé : la sortie continue (1.387.82, issue 4, ENTREE-2) */ }
    if (lu && lu.effacer) { try { sessionStorage.setItem('skanfact.sortie', 'retire'); } catch { /* sans stockage */ } // (issue 18, ENT2-2) l'entrée dit le vrai motif, une fois
      if ((await remettre()) === null) {
        poste.sansCopie('Cet appareil a été retiré de ton compte. Ce qu\'il avait enregistré sans réseau n\'a pas encore pu être remis au serveur : rien n\'est effacé tant qu\'il ne l\'a pas reçu.');
        return;
      }
      await poste.effacer();
    }
    location.replace('/');
  })());
  // Remettre ce qui attend, par rapport à ce que le poste avait vu (`vu` : la copie, que la page ait
  // gardé l'attente ou l'ait relue à l'ouverture) : le nombre de changements que le serveur a reçus (0
  // s'il n'y avait rien à remettre), ou null quand la remise n'a pas pu passer.
  /** @returns {Promise<number | null>} */
  async function remettre() {
    const attente = await poste.lireAttente(ent).catch(() => null), aPart = await refuses().lire();
    if (!attente && !aPart.length) return 0;
    // La session peut se dire finie avant que la page ait relu la copie (un autre appel, celui du compte, revient le
    // premier) : comparée à rien, chaque objet passait pour ajouté et chaque réglage pour changé (vu le 09/10/2026 :
    // « 42 réglages du dossier », un client renommé hors ligne remis comme « ajouté »). Ce que le poste avait vu, c'est
    // sa copie : elle sert alors de point de départ.
    const sienne = attente && attente.contenu.copie, c = sienne || (vu.size ? null : (await poste.lireCopie(ent).catch(() => null))?.contenu);
    if (c) reprendreLaCopie(c);
    const changements = [...(attente ? changementsDe(attente.contenu.data) : []), ...aPart];
    if (!changements.length) return 0;
    try {
      const r = await fetch('/v1/quarantaine', {
        method: 'POST', headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
        body: JSON.stringify({ entreprise: ent, changements }),
      });
      if (r.status >= 500) return null;
      /** @type {any} */ const lu = await r.json().catch(() => ({}));
      return typeof lu.recus === 'number' ? lu.recus : 0;
    } catch { return null; }
  }
  // Se déconnecter efface aussi ce que le poste garde (la copie chiffrée et sa clé). `destination` : l'adresse à rouvrir
  // une fois l'autre compte connecté (App.tsx, `destination`), gardée dans l'onglet.
  /** @param {string} [destination] */
  async function sortirDuCompte(destination) {
    // Ce qui attend le réseau serait perdu : on le demande d'abord — (issue 18, ENT2-5) aussi ce qui n'est qu'à l'écran.
    const aPart = (await refuses().lire()).length; if ((attenteGardee || nonEnregistre || aPart) && !(await poste.demander(`Des changements faits hors ligne ne sont pas ${attenteGardee || nonEnregistre ? 'encore partis' : 'enregistrés'} : te déconnecter maintenant les efface ${attenteGardee || aPart ? 'de ce poste' : 'de l\'écran'}.`,
      'Me déconnecter quand même', 'Attendre le réseau'))) return;
    if (intervention) { location.replace('/console/'); return; } // (1.390.484) la session de ce navigateur, elle, n'est pas celle du support
    try { await appelCompte('POST', '/deconnexion'); } catch { /* la session se ferme de toute façon ici */ }
    /** @type {any} */ (window).skanfactSortie = true; // la page ne note plus où elle en était (app-1.js, pagehide)
    try { sessionStorage.removeItem('skanfact.jeton'); localStorage.removeItem('skanfact.jeton'); } catch { /* rien à retirer */ }
    if (destination) try { sessionStorage.setItem('skanfact.destination', destination); } catch { /* sans stockage : l'accueil */ }
    await poste.effacer();
    location.replace('/');
  }
  // L'entreprise ne s'ouvre plus à cette personne (retirée de son équipe, brique 76 ; 03 D8) : ce qui
  // l'attendait est remis, puis ce que le poste en gardait s'efface — elle seule —, et le bandeau le dit.
  async function plusOuverte() {
    // Ce poste n'en a rien (ni copie, ni changement en attente) : une adresse venue d'ailleurs, l'entreprise d'un autre
    // compte. Rien à remettre ni à effacer, et rien ne dit qu'on en a été retiré (vu le 09/10/2026 : « tu as été retiré
    // de son équipe », pour une entreprise que ce compte n'avait jamais eue).
    const [copie, attente] = await Promise.all([poste.lireCopie(ent).catch(() => null), poste.lireAttente(ent).catch(() => null)]);
    if (!copie && !attente) {
      // (1.93.0) Le compte connecté se nomme : qui tient deux comptes (le sien, celui de son équipe) voit lequel ouvre
      // cette page (vu au parcours du 21/10/2026, un lien de la console ouvert dans le navigateur d'un autre compte).
      /** @type {any} */ const moi = await lireMoi().catch(() => null);
      const email = moi && typeof moi.email === 'string' ? moi.email : '';
      // (1.100.0) « Continuer » ouvrait l'entreprise de ce compte-là : qui a ouvert le lien avec le mauvais compte (vu au
      // parcours du 21/10/2026 : la facture de la console ouverte dans le navigateur du comptable) n'avait que le menu
      // pour se déconnecter, et perdait la pièce. L'autre compte se connecte ici, et la même adresse se rouvre.
      poste.refuser(`Cette entreprise ne t'est pas ouverte : ton compte${email ? ` (${email})` : ''} ne fait pas partie de son équipe, ou elle n'existe pas.`,
        { libelle: 'Me connecter avec un autre compte', geste: () => { void sortirDuCompte(location.pathname + location.search + location.hash); } });
      return await new Promise(() => { /* rien ne s'ouvre */ });
    }
    const recus = await remettre();
    if (recus === null) {
      poste.sansCopie('Cette entreprise ne t\'est plus ouverte. Ce que tu y avais enregistré sans réseau n\'a pas encore pu être remis au serveur : rien n\'est effacé tant qu\'il ne l\'a pas reçu.');
      return await new Promise(() => { /* rien ne s'ouvre */ });
    }
    await poste.effacerEntreprise(ent);
    const remis = recus > 1 ? `, et tes ${recus} changements faits hors ligne sont remis à son propriétaire, qui décidera`
      : recus === 1 ? ', et ton changement fait hors ligne est remis à son propriétaire, qui décidera' : '';
    poste.conclure(`Cette entreprise ne t'est plus ouverte (tu as été retiré de son équipe, ou elle n'existe plus) : ce que ce poste en gardait est effacé${remis}.`);
    return await new Promise(() => { /* rien ne s'ouvre */ });
  }

  // Sans réseau : la copie du poste, ce qu'on en sait (révisions : celles de la copie que suit ce qui attend, s'il y en a), et le bandeau qui dit de quand elle est.
  /** @param {any} attente @param {boolean} coupe */
  async function lireLaCopie(attente, coupe) {
    const c = await poste.lireCopie(ent);
    if (!c) {
      // Rien à montrer : le bandeau dit pourquoi, et l'écran attend le réseau (« Réessayer »).
      poste.sansCopie(poste.garde()
        ? 'Hors ligne, et ce poste n\'a pas encore de copie de cette entreprise : ouvre-la une fois avec le réseau pour pouvoir la consulter ensuite sans lui.'
        : 'Hors ligne : sur l\'ordinateur d\'un autre, rien n\'est gardé sur le poste. Reviens quand le réseau sera là.');
      return await new Promise(() => { /* rien ne s'ouvre sans données */ });
    }
    reprendreLaCopie((attente && attente.contenu.copie) || c.contenu);
    const data = assembler(c.contenu.objets);
    data.questionsCabinet = questionsLues;
    poserModules(JSON.parse(localStorage.getItem('skanfact.modules') || '{}')[String(ent)]);
    surLaCopie = !!marqueLue; // (H20) au retour, la page part de là
    if (coupe) poste.horsLigne({ copieLe: c.le, suit: surLaCopie });
    return data;
  }

  // ── Les questions du cabinet (brique 44 bis ; docs/cabinet.md, C34) ─────────────────────────
  // Elles sont dans les livres de l'entreprise : celles que le cabinet a envoyées et n'a pas fermées, avec (1.388.86) le
  // jour d'envoi, la date « pour le » et ses relances. Qui ne lit pas les livres ne les voit pas. La réponse part au
  // serveur d'un geste à part (messagerie.repondreQuestion), jamais avec l'enregistrement d'une pièce (CE2-03).
  async function questionsDuCabinet() {
    /** @type {any[]} */ let lues = [];
    try { lues = (await appel('GET', '/compta/questions')).questions || []; } catch (e) { if (/** @type {any} */ (e).statut !== 403) throw e; }
    const qs = lues.filter((q) => q.statut !== 'close').map((q) => ({
      id: q.id, periode: q.periode, piece: q.piece, compte: q.compte, libelleCompte: '', montant: Number(q.montant) || 0,
      objet: q.objet, texte: q.texte, attendu: q.attendu, cabinet: '', exercice: Number(String(q.periode).slice(0, 4)),
      recueLe: Date.parse(q.envoyeeLe) || 0, pourLe: q.pourLe || '', relances: Number(q.relances) || 0,
      reponse: q.reponse ? { texte: q.reponse, le: Date.parse(q.reponduLe) || 0, piece: null, message: q.reponseMessage || null } : null,
    }));
    return qs;
  }

  const style = document.createElement('style');
  style.textContent = '.ttn-etat { display: block; min-height: 1.4em; }';
  document.head.appendChild(style);

  // ── L'entreprise d'essai, vue à l'ouverture (lot onboarding ; docs/entree.md) ───────────────────
  // Remplie de l'exemple, son bandeau dit « Créer ma vraie entreprise » tant que le compte n'en a pas (`aUneVraieEntreprise`).
  // Encore vide (sa préparation coupée, un onglet fermé pendant la minute du versement), elle ne s'ouvre pas sur un
  // accueil vide : l'écran « On prépare l'exemple » (ExemplePrepare.tsx) la remplit d'abord, la visite demandée avec elle.
  // Une entreprise d'essai qui a ses propres pièces (d'avant l'exemple) s'ouvre telle quelle : le serveur n'y verse rien ;
  // celle que cet écran a ouverte « telle quelle » après un refus (`skanfact.essai_tel_quel`) aussi, le temps de l'onglet.
  // Le compte n'est lu que pour une entreprise sans pièces ou pour l'exemple : jamais pour une vraie entreprise au travail.
  const PIECES_A_SOI = ['documents', 'purchases', 'payslips', 'supplierOrders', 'receptions'];
  /** @type {boolean | null} */
  let vraieEntreprise = null;
  /** @param {Record<string, unknown>} data */
  async function regarderLEssai(data, auRetour = false) {
    const demo = data.demo === true;
    if (!demo && PIECES_A_SOI.some((k) => Array.isArray(data[k]) && /** @type {unknown[]} */ (data[k]).length)) return;
    /** @type {any} */ let moi;
    try { moi = await poste.sansSilence(lireMoi(), 8_000); } catch { return; }
    const ici = (moi.entreprises || []).find((/** @type {any} */ e) => e.id === ent);
    if (!ici || !ici.essai) return;
    vraieEntreprise = moi.entreprises.some((/** @type {any} */ e) => !e.essai && !e.parCabinet);
    if (demo || auRetour) return;
    try { if (sessionStorage.getItem('skanfact.essai_tel_quel') === ent) return; } catch { /* sans stockage : la préparation */ }
    let visite = '';
    try { visite = sessionStorage.getItem(VISITE_APRES) || ''; sessionStorage.removeItem(VISITE_APRES); } catch { /* sans stockage : l'exemple seul */ }
    location.replace(`/?exemple=${encodeURIComponent(visite || 'exemple')}`);
    await new Promise(() => { /* la page part */ });
  }

  // ── Ton cabinet comptable (brique 37 ; docs/cabinet.md) ─────────────────────────────────────
  // Plus d'appairage ni de paquets : le propriétaire confie son dossier à son cabinet en tapant le
  // code du cabinet (un MANDAT, que l'associé accepte). Le panneau de la v10 se dessine ici.
  /** @param {unknown} x */
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // Le jour d'un instant, à Tunis (un instant n'est pas un jour : à 0 h 30 à Tunis, il est encore la veille en UTC).
  /** @param {string} iso */
  const jourATunis = (iso) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric' });
  /** @type {[string, string, string][]} */
  const PERIMETRES = [['comptabilite', 'La comptabilité', 'ses écritures, la validation des mois, la balance, et les justificatifs joints à tes achats'], // (1.135.0) le justificatif s'ouvre au Cabinet
    ['declarations', 'Les déclarations', 'TVA, retenues à la source'],
    ['saisie_achats', 'La saisie des achats', 'tes factures d\'achat, s\'il les saisit pour toi'],
    ['paie', 'La paie', 'le salaire de chacun : décochée tant que tu ne la confies pas']];
  /** @param {string[]} p */
  const lesPerimetres = (p) => PERIMETRES.filter(([k]) => p.includes(k)).map(([, l]) => l.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' et $1');
  // Le dossier pas encore confié, ou proposé. Le cabinet relié, l'onglet le dessine lui-même (`actif` ; compta-cabinet.js, 1.390.459) ; il vient de lire le mandat (`lu`).
  /** @param {HTMLElement} el @param {boolean} [attendre] @param {() => void} [actif] @param {{ m: any }} [lu] */
  async function dessinerMandat(el, attendre = false, actif, lu) {
    /** @param {string} html */
    const poser = (html) => { el.innerHTML = html; };
    /** @param {unknown} x */
    const refus = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    /** @param {() => Promise<unknown>} geste @param {HTMLElement} b */
    const agir = async (geste, b) => { b.setAttribute('disabled', ''); try { await geste(); await dessinerMandat(el, false, actif); } catch (x) { b.removeAttribute('disabled'); refus(x); } };
    let m;
    try { m = lu ? lu.m : (await appel('GET', '/mandat')).mandat; } catch (x) { poser(`<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`); return; }
    if (!m && droitsLus && !proprio) return poser('<p class="small muted" id="mandat-pas-proprio">Le cabinet comptable se choisit par le propriétaire de l\'entreprise : ton rôle lit ce panneau sans pouvoir inviter un comptable.</p>'); // (1.390.124, COLLAB-16) le dire AVANT la case
    if (!m) { // (1.77.0) Ce que tu confies d'abord, puis les deux chemins côte à côte : il a SkanFact Cabinet (son code), il ne
      // l'a pas encore (son e-mail). Les cases valent pour les deux (recette du 20/10/2026 : l'invitation se lisait sous
      // le premier bouton, les cases au milieu du premier chemin).
      poser(`<p>Ton cabinet comptable tient tes livres ici même : il lit tes écritures à jour, et valide tes mois. Rien ne lui est envoyé : il n'y a plus de paquet ni de fichier.</p>
        <p class="small muted mt">Ce que tu lui confies :</p>
        <div id="mandat-perimetre">${PERIMETRES.map(([k, l, d]) => `<label class="check"><input type="checkbox" data-perimetre="${k}"${k === 'paie' ? '' : ' checked'}> ${esc(l)} <span class="muted small">— ${esc(d)}</span></label>`).join('')}</div>
        <div class="mandat-chemins mt">
          <div class="mandat-chemin"><h3>Il a SkanFact Cabinet</h3>
            <label class="field">Le code de son cabinet<input type="text" id="mandat-code" maxlength="10" autocomplete="off" spellcheck="false" style="max-width:220px"></label>
            <p class="small muted">Il le lit dans SkanFact Cabinet, Réglages → Mon cabinet : demande-le-lui.</p>
            <p class="small" role="alert"></p>
            <button type="button" class="btn btn-primary" id="mandat-confier">Confier mon dossier</button></div>
          <div class="mandat-chemin" id="mandat-inviter"></div>
        </div>`);
      const b = /** @type {HTMLElement} */ (el.querySelector('#mandat-confier'));
      b.onclick = () => agir(async () => {
        const codeCabinet = String(/** @type {HTMLInputElement} */ (el.querySelector('#mandat-code')).value).replace(/[\s-]/g, ''); // (1.387.26, issue 16, constat 21) dicté « AB12 CD34 »
        if (!codeCabinet) { /** @type {HTMLInputElement} */ (el.querySelector('#mandat-code')).focus(); throw new Error('Tape d\'abord le code du cabinet de ton comptable : rien n\'a été envoyé.'); } if (!/^[A-Za-z0-9]{6,10}$/.test(codeCabinet)) { /** @type {HTMLInputElement} */ (el.querySelector('#mandat-code')).focus(); throw new Error('Le code de ton cabinet compte six à dix lettres ou chiffres : recopie-le tel que ton comptable te l\'a donné. Rien n\'a été envoyé.'); }
        const perimetre = [...el.querySelectorAll('[data-perimetre]')].filter((x) => /** @type {HTMLInputElement} */ (x).checked).map((x) => String(/** @type {HTMLElement} */ (x).dataset.perimetre));
        if (!perimetre.length) throw new Error('Coche au moins ce que tu lui confies : rien n\'a été envoyé.');
        await appel('POST', '/mandat', { codeCabinet, perimetre });
      }, b);
      // (1.94.0) Entrée dans le champ fait le bouton d'à côté (parcours du 21/10/2026 : elle ne faisait rien).
      entreeFait(/** @type {HTMLElement} */ (el.querySelector('#mandat-code')), b);
      // (1.94.0) Redessiné après un geste de l'invitation, le panneau attend qu'elle soit dessinée (le curseur va à la suite).
      const invitation = dessinerInvitationComptable(/** @type {HTMLElement} */ (el.querySelector('#mandat-inviter')), el, () => dessinerMandat(el, true, actif));
      if (attendre) await invitation;
      return;
    }
    if (m.statut === 'actif') { if (actif) actif(); return; }
    poser(`<p>Tu as confié ton dossier à <strong>${esc(m.cabinet.nom)}</strong> : il ne le voit qu'une fois qu'il a accepté.</p><p class="small" role="alert"></p>
      ${droitsLus && !proprio ? '' : '<div class="inline mt"><button type="button" class="btn btn-danger" id="mandat-arreter">Retirer ma proposition</button></div>'}`);
    const b = /** @type {HTMLElement | null} */ (el.querySelector('#mandat-arreter'));
    if (b) b.onclick = () => agir(() => appel('DELETE', '/mandat'), b);
  }
  // (1.390.459) L'onglet « Cabinet » de la Comptabilité : le mandat, changer ce qu'il confie, l'arrêter. Le cabinet en est prévenu dans la conversation
  // (1.390.110) : il ne le savait pas. Un message qui ne part pas n'empêche rien.
  const mandat = {
    lire: async () => (await appel('GET', '/mandat')).mandat,
    changer: async (/** @type {string[]} */ perimetre) => {
      await appel('PUT', '/mandat/perimetre', { perimetre });
      await appel('POST', '/messages', { cote: 'entreprise', texte: `J'ai changé ce que je te confie. Désormais : ${PERIMETRES.filter(([k]) => perimetre.includes(k)).map(([, l]) => l.toLowerCase()).join(', ')}.` }).catch(() => null);
    },
    arreter: async () => {
      await appel('POST', '/messages', { cote: 'entreprise', texte: 'J\'arrête de te confier mon dossier à partir d\'aujourd\'hui. Merci pour ton travail.' }).catch(() => null);
      await appel('DELETE', '/mandat');
    },
  };

  // ── Inviter son comptable par e-mail, quand il n'est pas encore sur SkanFact (1.77.0) ─────────────────────────────
  // SkanFact lui envoie un lien ; il crée son compte puis son cabinet, et le dossier y arrive proposé, avec ce qui est
  // coché plus haut. Le lien se montre aussi une fois ici, en secours (le relais refuse, ou ce serveur n'en a pas).
  /** @type {string | null} */
  let lienDeSecours = null;
  /** @param {HTMLElement} champ @param {HTMLElement} bouton */
  const entreeFait = (champ, bouton) => {
    champ.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); bouton.click(); } });
  };
  /** @type {Record<string, string>} */
  const ETAT_DE_L_EMAIL = {
    parti: 'L\'e-mail est parti.',
    a_envoyer: 'L\'e-mail est en route.',
    en_attente: 'L\'e-mail est en route : le relais n\'a pas encore répondu.',
    refuse: 'Le relais a refusé l\'e-mail : envoie-lui le lien ci-dessous toi-même.',
    sans_relais: 'Ce serveur n\'envoie pas d\'e-mails : envoie-lui le lien ci-dessous toi-même.',
    sans_reponse: 'On ne sait pas si l\'e-mail est parti : invite-le de nouveau, un nouveau lien remplace l\'ancien.',
  };
  /** @param {HTMLElement} zone @param {HTMLElement} panneau @param {() => Promise<void>} redessiner */
  async function dessinerInvitationComptable(zone, panneau, redessiner) {
    /** @type {any} */ let inv = null;
    try { inv = (await appel('GET', '/mandat/invitation')).invitation; } catch { /* sans réponse : le formulaire seul */ }
    const secours = lienDeSecours
      ? `<label class="field mt">Le lien, à lui envoyer si l'e-mail n'arrive pas<input type="text" id="mandat-lien" readonly value="${esc(lienDeSecours)}"></label>
         <button type="button" class="btn btn-sm btn-primary" id="mandat-lien-copier">Copier le lien</button>
         <p class="small" role="status" id="mandat-lien-copie"></p>` : '';
    lienDeSecours = null;
    /** @param {unknown} x */
    const refus = (x) => { const a = zone.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    const perimetre = () => [...panneau.querySelectorAll('[data-perimetre]')].filter((x) => /** @type {HTMLInputElement} */ (x).checked).map((x) => String(/** @type {HTMLElement} */ (x).dataset.perimetre));
    /** @param {string} email */
    const inviter = async (email) => {
      const r = await appel('POST', '/mandat/invitation', { email, perimetre: perimetre() });
      // Le lien d'un serveur sans relais n'a pas d'adresse devant lui : celle de cette page la lui donne.
      const lien = String(r.lien || '');
      lienDeSecours = r.courrielEtat === 'parti' || !lien ? null : lien.startsWith('/') ? `${location.origin}${lien}` : lien;
    };
    /** @param {() => Promise<unknown>} geste @param {HTMLElement} b */
    // (1.94.0) L'invitation faite, le panneau se redessine : le curseur va à ce qui suit (copier le lien de secours, ou la
    // phrase qui dit à qui il est parti), au lieu de tomber au début de la page.
    const agir = async (geste, b) => {
      b.setAttribute('disabled', '');
      try {
        await geste(); await redessiner();
        const suite = ['#mandat-lien-copier', '#mandat-invite', '#mandat-email'].map((q) => /** @type {HTMLElement | null} */ (panneau.querySelector(q))).find(Boolean);
        suite?.focus();
      } catch (x) { b.removeAttribute('disabled'); refus(x); }
    };
    if (inv) {
      // (1.100.0) Les cases disent ce que l'invitation confie : redessinées, elles revenaient à leur état de départ, et « La
      // paie », confiée, se montrait décochée (parcours du 21/10/2026). « Envoyer un nouveau lien » part avec ce qu'elles
      // disent alors.
      const confie = Array.isArray(inv.perimetre) ? inv.perimetre.map(String) : null;
      // (1.123.0) Un seul vert, l'étape suivante : l'invitation partie, « Confier mon dossier » (le chemin du code, pas
      // pris) cède le vert à « Copier le lien » (revue du mois d'un client, 23/10/2026 : les deux étaient verts).
      panneau.querySelector('#mandat-confier')?.classList.remove('btn-primary');
      if (confie) for (const c of panneau.querySelectorAll('[data-perimetre]')) /** @type {HTMLInputElement} */ (c).checked = confie.includes(String(/** @type {HTMLElement} */ (c).dataset.perimetre));
      zone.innerHTML = `<h3>Il n'est pas encore sur SkanFact</h3>
        <p id="mandat-invite" tabindex="-1">Tu as invité <strong>${esc(inv.email)}</strong>${confie && confie.length ? ` pour ${esc(lesPerimetres(confie))}` : ''} : son lien vaut jusqu'au ${esc(jourATunis(inv.expire))}. ${esc(ETAT_DE_L_EMAIL[inv.courriel] || '')}</p>
        <p class="small muted">Dès qu'il a créé son cabinet, ton dossier y arrive : il le voit une fois qu'il l'a accepté.</p>${secours}
        <p class="small" role="alert"></p>
        <div class="inline mt"><button type="button" class="btn" id="mandat-reinviter">Envoyer un nouveau lien</button>
          <button type="button" class="btn btn-ghost" id="mandat-annuler-invitation">Annuler l'invitation</button></div>`;
      const copier = /** @type {HTMLElement | null} */ (zone.querySelector('#mandat-lien-copier'));
      if (copier) copier.onclick = async () => {
        const champ = /** @type {HTMLInputElement} */ (zone.querySelector('#mandat-lien'));
        champ.select();
        // (1.94.0) Le bouton change, et une phrase dit quoi faire du lien (le bouton seul ne se lisait pas).
        const dit = /** @type {HTMLElement} */ (zone.querySelector('#mandat-lien-copie'));
        try { await navigator.clipboard.writeText(champ.value); copier.textContent = 'Lien copié'; dit.textContent = 'Lien copié : colle-le dans ton message à ton comptable.'; } catch { copier.textContent = 'Sélectionné : Ctrl+C pour le copier'; dit.textContent = 'Le lien est sélectionné : copie-le (Ctrl+C), puis colle-le dans ton message.'; }
      };
      const re = /** @type {HTMLElement} */ (zone.querySelector('#mandat-reinviter'));
      re.onclick = () => agir(() => inviter(inv.email), re);
      const an = /** @type {HTMLElement} */ (zone.querySelector('#mandat-annuler-invitation'));
      an.onclick = () => agir(() => appel('DELETE', '/mandat/invitation'), an);
      return;
    }
    zone.innerHTML = `<h3>Il n'est pas encore sur SkanFact</h3>
      <label class="field">Son adresse e-mail<input type="email" id="mandat-email" maxlength="200" autocomplete="off" spellcheck="false" style="max-width:320px"></label>
      <p class="small muted">SkanFact lui envoie un lien : il crée son cabinet, et ton dossier y arrive avec ce que tu as coché ; il ne le voit qu'une fois qu'il l'a accepté.</p>
      <p class="small" role="alert"></p>
      <button type="button" class="btn" id="mandat-inviter-envoyer">Inviter mon comptable</button>`;
    const b = /** @type {HTMLElement} */ (zone.querySelector('#mandat-inviter-envoyer'));
    // (1.128.0) Le vert suit le chemin qu'on prend : le curseur dans l'adresse (venu du premier pas « Inviter mon
    // comptable »), ou une adresse tapée, et c'est « Inviter mon comptable » ; le code, et c'est « Confier mon dossier »
    // (revue du mois d'un client, point 11 : le curseur attendait dans l'e-mail, le vert était sur le code).
    const email = /** @type {HTMLElement} */ (zone.querySelector('#mandat-email')), code = panneau.querySelector('#mandat-code');
    /** @param {boolean} inviterVert */
    const suivre = (inviterVert) => { b.classList.toggle('btn-primary', inviterVert); panneau.querySelector('#mandat-confier')?.classList.toggle('btn-primary', !inviterVert); };
    for (const ev of ['focus', 'input']) { email.addEventListener(ev, () => suivre(true)); code?.addEventListener(ev, () => suivre(false)); }
    if (document.activeElement === email) suivre(true);
    b.onclick = () => agir(async () => {
      const champ = /** @type {HTMLInputElement} */ (zone.querySelector('#mandat-email'));
      const email = String(champ.value).trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { champ.focus(); throw new Error('Écris l\'adresse e-mail de ton comptable, par exemple nom@cabinet.tn : rien n\'a été envoyé.'); }
      if (!perimetre().length) throw new Error('Coche au moins ce que tu lui confies : rien n\'a été envoyé.');
      await inviter(email);
    }, b);
    entreeFait(/** @type {HTMLElement} */ (zone.querySelector('#mandat-email')), b);
  }

  // ── « Mon comptable », sans cabinet (27/10/2026, maquette docs/maquettes/complements.html, planche « Mon comptable ») ──
  // La page que l'on trouve avant tout cabinet : ce que le comptable fait ici, les deux chemins (il n'est pas encore sur
  // SkanFact : son e-mail ; il y est : son code), ce qu'il ne fait jamais. Puis l'invitation qui attend, ou le dossier
  // confié qu'il n'a pas encore accepté. Les mêmes routes que Comptabilité › Cabinet (dessinerMandat), les mêmes champs.
  /** @type {Record<string, string>} */
  const IC_C = {
    piece: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    message: '<path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 12.5h5"/>',
    photo: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    coche: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    croix: '<path d="M6 6l12 12M18 6 6 18"/>',
    cadenas: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    copier: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
    inviter: '<circle cx="9" cy="8" r="4"/><path d="M2 21c.7-3.6 3.4-5.5 7-5.5s6.3 1.9 7 5.5M19 8v6M16 11h6"/>',
  };
  /** @param {string} n @param {number} [t] @param {number} [e] */
  const icC = (n, t = 16, e = 2) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="none" stroke="currentColor" stroke-width="${e}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC_C[n] || ''}</svg>`;
  const gardeFousComptable = () => `<div class="cpt-carte cpt-garde"><h4>Ce que ton comptable peut faire</h4>
      ${['Lire tes pièces, tes achats et leurs justificatifs, dès que tu les enregistres', 'Tenir tes livres et préparer tes déclarations, selon ce que tu lui confies', 'T\'écrire ici, en face de la pièce dont il parle'].map((t) => `<div class="cpt-gl ok">${icC('coche', 15, 2.4)}<span>${t}</span></div>`).join('')}
      <h4>Ce qu'il ne fait jamais</h4>
      ${['Modifier une facture que tu as émise', 'Écrire dans ton dossier sans ton accord'].map((t) => `<div class="cpt-gl non">${icC('croix', 15, 2.4)}<span>${t}</span></div>`).join('')}
      <p class="cpt-note">${icC('info', 14)}<span>Tu retires son accès quand tu veux, dans Comptabilité › Cabinet.</span></p></div>`;
  /** @param {string} sous @param {string} corps */
  const pageComptable = (sous, corps) => `<div class="cpt-page"><header class="cpt-tete"><span class="chemin msg-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><span>Mon comptable</span></span><h1>Mon comptable</h1><span class="cpt-sous">${esc(sous)}</span></header>
      <div class="cpt"><div class="cpt-gauche">${corps}</div><aside class="cpt-droite">${gardeFousComptable()}</aside></div></div>`;
  const heroComptable = () => `<div class="cpt-carte cpt-hero"><h3>Ton comptable travaille dans tes pièces, sans que tu lui envoies rien</h3>
      <div class="cpt-atouts">${[['piece', 'Il voit tes pièces', 'Factures, achats, justificatifs : dès que tu les enregistres, plus de classeur à déposer.'],
    ['message', 'Vous vous écrivez ici', 'En face de la pièce dont vous parlez. Fini les questions perdues dans WhatsApp.'],
    ['photo', 'Tu lui confies une photo', 'Un ticket, une facture d\'achat : il la saisit pour toi et te dit où il l\'a rangée.']].map(([i = '', t, d]) => `<div class="cpt-atout"><span class="cpt-ic">${icC(i, 17, 1.9)}</span><b>${t}</b><span>${d}</span></div>`).join('')}</div></div>`;
  /** @param {[string, string, string][]} etapes */
  const etapesComptable = (etapes) => `<div class="cpt-carte"><ol class="cpt-etapes">${etapes.map(([c, t, d], i) => `<li class="${c}"><span class="pt">${c === 'fait' ? icC('coche', 12, 3) : i + 1}</span><b>${esc(t)}</b><small>${esc(d)}</small></li>`).join('')}</ol></div>`;
  /** @param {HTMLElement} el @param {{ peutInviter: boolean, focus?: boolean, toast?: (t: string) => void }} o */
  async function dessinerSansCabinet(el, o) {
    const redessiner = () => dessinerSansCabinet(el, o);
    /** @param {unknown} x */
    const refus = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    /** @param {() => Promise<unknown>} geste @param {HTMLElement} b @param {string} [suite] */
    const agir = async (geste, b, suite) => {
      b.setAttribute('disabled', '');
      try { await geste(); await redessiner(); if (suite) /** @type {HTMLElement | null} */ (el.querySelector(suite))?.focus(); } catch (x) { b.removeAttribute('disabled'); refus(x); }
    };
    let m = null, inv = null, /** @type {any} */ refusCab;
    try {
      const lu = await appel('GET', '/mandat'); m = lu.mandat; refusCab = lu.refus || null; // (1.390.123, PONT-4) le refus du cabinet se dit
      if (!m) inv = (await appel('GET', '/mandat/invitation').catch(() => ({ invitation: null }))).invitation;
    } catch (x) { el.innerHTML = pageComptable('Ton cabinet, dans les mêmes données que toi', `<p class="cpt-carte cpt-bloc" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`); return; }
    if (m && m.statut === 'propose') {
      el.innerHTML = pageComptable('Ton dossier attend que ton comptable l\'accepte', `
        <div class="bandeau info" id="mandat-propose" tabindex="-1">${icC('message', 18)}<span class="txt"><b>Tu as confié ton dossier à ${esc(m.cabinet.nom)}</b><span>Il le voit une fois qu'il l'a accepté, de son côté : vous vous écrirez alors ici, en face de tes pièces.</span></span></div>
        ${etapesComptable([['fait', 'Dossier confié', lesPerimetres(m.perimetre || []) || 'avec ce que tu as coché'], ['cours', 'Il l\'accepte', 'dans son SkanFact Cabinet'], ['', 'Vous vous écrivez ici', 'la messagerie s\'ouvre']])}
        ${o.peutInviter ? `<div class="cpt-carte cpt-bloc"><p class="cpt-p">Tu t'es trompé de cabinet ? Retire ta proposition : il ne verra rien.</p><p class="small" role="alert"></p>
          <div class="cpt-pied"><span></span><button type="button" class="btn btn-sm btn-danger" id="mandat-arreter">Retirer ma proposition</button></div></div>` : ''}`);
      const b = /** @type {HTMLElement | null} */ (el.querySelector('#mandat-arreter'));
      if (b) b.onclick = () => agir(async () => { await appel('DELETE', '/mandat'); o.toast?.(`Proposition retirée : ${m.cabinet.nom} ne verra rien de ton dossier.`); }, b);
      return;
    }
    if (inv) {
      const confie = Array.isArray(inv.perimetre) ? inv.perimetre.map(String) : [];
      const secours = lienDeSecours;
      lienDeSecours = null;
      el.innerHTML = pageComptable('Invitation envoyée : elle attend ton comptable', `
        <div class="bandeau info" id="mandat-invite" tabindex="-1">${icC('inviter', 18)}<span class="txt"><b>Tu as invité ${esc(inv.email)}</b><span>${esc(ETAT_DE_L_EMAIL[inv.courriel] || '')} Dès qu'il a créé son cabinet et accepté ton dossier, vous vous écrivez ici.</span></span></div>
        ${etapesComptable([['fait', 'Invité', `son lien vaut jusqu'au ${jourATunis(inv.expire)}`], ['cours', 'Il crée son cabinet', 'avec le lien reçu par e-mail'], ['', 'Il accepte ton dossier', 'la messagerie s\'ouvre']])}
        <div class="cpt-carte cpt-bloc"><div class="cpt-bloc-t"><h3>${secours ? 'Son lien, s\'il n\'a pas reçu l\'e-mail' : 'Il n\'a pas reçu l\'e-mail ?'}</h3><small>valable jusqu'au ${esc(jourATunis(inv.expire))}</small></div>
          ${secours ? `<div class="cpt-lien"><input type="text" id="mandat-lien" readonly value="${esc(secours)}" aria-label="Son lien"><button type="button" class="btn btn-primary" id="mandat-lien-copier">${icC('copier', 15)}Copier le lien</button></div><p class="small" role="status" id="mandat-lien-copie"></p>`
    : '<p class="cpt-p">« Envoyer un nouveau lien » le lui renvoie ; ici, s\'il ne part pas par e-mail, tu le copies pour le lui donner toi-même.</p>'}
          ${confie.length ? `<div class="cpt-ch">Ce que tu lui confies<div class="cpt-puces">${PERIMETRES.filter(([k]) => confie.includes(k)).map(([, l]) => `<span class="cpt-puce">${esc(l)}</span>`).join('')}</div></div>` : ''}
          <p class="small" role="alert"></p>
          ${o.peutInviter ? `<div class="cpt-pied"><span class="cpt-aide">Un nouveau lien remplace l'ancien.</span><span class="cpt-rg"><button type="button" class="btn btn-sm${secours ? '' : ' btn-primary'}" id="mandat-reinviter">Envoyer un nouveau lien</button><button type="button" class="btn btn-sm btn-danger" id="mandat-annuler-invitation">Annuler l'invitation</button></span></div>` : ''}</div>`);
      const copier = /** @type {HTMLElement | null} */ (el.querySelector('#mandat-lien-copier'));
      if (copier) copier.onclick = async () => {
        const champ = /** @type {HTMLInputElement} */ (el.querySelector('#mandat-lien'));
        champ.select();
        const dit = /** @type {HTMLElement} */ (el.querySelector('#mandat-lien-copie'));
        try { await navigator.clipboard.writeText(champ.value); copier.textContent = 'Lien copié'; dit.textContent = 'Lien copié : colle-le dans ton message à ton comptable.'; } catch { copier.textContent = 'Sélectionné : Ctrl+C pour le copier'; dit.textContent = 'Le lien est sélectionné : copie-le (Ctrl+C), puis colle-le dans ton message.'; }
      };
      const re = /** @type {HTMLElement | null} */ (el.querySelector('#mandat-reinviter'));
      if (re) re.onclick = () => agir(async () => {
        const r = await appel('POST', '/mandat/invitation', { email: inv.email, perimetre: confie });
        const lien = String(r.lien || '');
        lienDeSecours = r.courrielEtat === 'parti' || !lien ? null : lien.startsWith('/') ? `${location.origin}${lien}` : lien;
      }, re, '#mandat-lien-copier');
      const an = /** @type {HTMLElement | null} */ (el.querySelector('#mandat-annuler-invitation'));
      if (an) an.onclick = () => agir(async () => { await appel('DELETE', '/mandat/invitation'); o.toast?.(`Invitation annulée : le lien envoyé à ${inv.email} ne marche plus.`); }, an, '#mandat-email');
      return;
    }
    if (!o.peutInviter) {
      el.innerHTML = pageComptable('Ton cabinet, dans les mêmes données que toi', `${heroComptable()}
        <div class="bandeau gris">${icC('cadenas', 18)}<span class="txt"><b>Inviter le comptable, c'est le geste du propriétaire de l'entreprise</b><span>Demande-le-lui : il le fait en une minute depuis cette page.</span></span></div>`);
      return;
    }
    const refusTxt = refusCab ? `<div class="bandeau gris" id="mandat-refuse">${icC('message', 18)}<span class="txt"><b>${esc(refusCab.cabinet || 'Le cabinet')} n'a pas accepté ton dossier, le ${esc(jourATunis(refusCab.le))}</b><span>${refusCab.motif ? `Son mot : « ${esc(refusCab.motif)} ». ` : ''}Il n'a rien vu de tes livres. Tu peux confier ton dossier à un autre comptable ci-dessous.</span></span></div>` : ''; el.innerHTML = pageComptable('Ton cabinet, dans les mêmes données que toi', `${heroComptable()}${refusTxt}
      <div class="cpt-deux">
        <div class="cpt-carte cpt-chemin"><h3><span class="num">1</span>Il n'est pas encore sur SkanFact</h3>
          <label class="cpt-ch">Son adresse e-mail<input type="email" id="mandat-email" maxlength="200" autocomplete="off" spellcheck="false" placeholder="nom@cabinet.tn"></label>
          <div class="cpt-ch" id="mandat-perimetre">Ce que tu lui confies${PERIMETRES.map(([k, l, d]) => `<label class="cpt-coche"><input type="checkbox" data-perimetre="${k}"${k === 'paie' ? '' : ' checked'}><span>${esc(l)}<small>${esc(d)}</small></span></label>`).join('')}</div>
          <p class="cpt-p">SkanFact lui envoie un lien : il crée son cabinet, et ton dossier y arrive avec ce que tu as coché. Il ne le voit qu'une fois qu'il l'a accepté.</p>
          <p class="small" role="alert" id="mandat-refus-email"></p>
          <div><button type="button" class="btn btn-primary" id="mandat-inviter-envoyer">${icC('inviter', 15)}Inviter mon comptable</button></div></div>
        <div class="cpt-carte cpt-chemin"><h3><span class="num">2</span>Il est déjà sur SkanFact</h3>
          <p class="cpt-p">Il t'a donné le code de son cabinet (dans son SkanFact Cabinet : Réglages › Mon cabinet). Tape-le ici : ton dossier lui arrive avec ce que tu as coché, et il l'accepte de son côté.</p>
          <label class="cpt-ch">Le code de son cabinet<input type="text" id="mandat-code" maxlength="10" autocomplete="off" spellcheck="false" placeholder="Le code qu'il t'a donné"></label>
          <p class="small" role="alert" id="mandat-refus-code"></p>
          <div><button type="button" class="btn" id="mandat-confier">Confier mon dossier</button></div>
          <div class="cpt-ou">pas de comptable ?</div>
          <p class="cpt-p">SkanFact suffit pour facturer, suivre tes achats et ta trésorerie. Tu l'inviteras le jour où tu voudras.</p></div></div>`);
    const perimetre = () => [...el.querySelectorAll('[data-perimetre]')].filter((x) => /** @type {HTMLInputElement} */ (x).checked).map((x) => String(/** @type {HTMLElement} */ (x).dataset.perimetre));
    const email = /** @type {HTMLInputElement} */ (el.querySelector('#mandat-email')), code = /** @type {HTMLInputElement} */ (el.querySelector('#mandat-code'));
    const bInv = /** @type {HTMLElement} */ (el.querySelector('#mandat-inviter-envoyer')), bCode = /** @type {HTMLElement} */ (el.querySelector('#mandat-confier'));
    // Un seul vert : celui du chemin qu'on prend (le curseur dans l'e-mail, ou dans le code).
    /** @param {boolean} inviterVert */
    const suivre = (inviterVert) => { bInv.classList.toggle('btn-primary', inviterVert); bCode.classList.toggle('btn-primary', !inviterVert); };
    for (const ev of ['focus', 'input']) { email.addEventListener(ev, () => suivre(true)); code.addEventListener(ev, () => suivre(false)); }
    /** @param {string} q @param {unknown} x */
    const dire = (q, x) => { const a = el.querySelector(q); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    /** @param {() => Promise<unknown>} geste @param {HTMLElement} b @param {string} q @param {string} suite */
    const faire = async (geste, b, q, suite) => {
      b.setAttribute('disabled', '');
      // `suite` : les gestes qui suivent, du premier voulu au dernier recours (copier le lien, sinon la phrase) ; elle vient à l'écran avec le curseur (1.390.389).
      try { await geste(); await redessiner(); const fait = /** @type {HTMLElement | undefined} */ (suite.split(',').map((x) => el.querySelector(x.trim())).find(Boolean)); if (fait) { fait.focus({ preventScroll: true }); fait.scrollIntoView({ block: 'center' }); } } catch (x) { b.removeAttribute('disabled'); dire(q, x); }
    };
    bInv.onclick = () => faire(async () => {
      const adresse = String(email.value).trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adresse)) { email.focus(); throw new Error('Écris l\'adresse e-mail de ton comptable, par exemple nom@cabinet.tn : rien n\'a été envoyé.'); }
      if (!perimetre().length) throw new Error('Coche au moins ce que tu lui confies : rien n\'a été envoyé.');
      const r = await appel('POST', '/mandat/invitation', { email: adresse, perimetre: perimetre() });
      const lien = String(r.lien || '');
      lienDeSecours = r.courrielEtat === 'parti' || !lien ? null : lien.startsWith('/') ? `${location.origin}${lien}` : lien;
    }, bInv, '#mandat-refus-email', '#mandat-lien-copier, #mandat-invite');
    bCode.onclick = () => faire(async () => {
      const codeCabinet = String(code.value).replace(/[\s-]/g, '');
      if (!codeCabinet) { code.focus(); throw new Error('Tape d\'abord le code du cabinet de ton comptable : rien n\'a été envoyé.'); } if (!/^[A-Za-z0-9]{6,10}$/.test(codeCabinet)) { code.focus(); throw new Error('Le code de ton cabinet compte six à dix lettres ou chiffres : recopie-le tel que ton comptable te l\'a donné. Rien n\'a été envoyé.'); }
      if (!perimetre().length) throw new Error('Coche au moins ce que tu lui confies : rien n\'a été envoyé.');
      await appel('POST', '/mandat', { codeCabinet, perimetre: perimetre() });
    }, bCode, '#mandat-refus-code', '#mandat-propose');
    entreeFait(email, bInv);
    entreeFait(code, bCode);
    if (o.focus) email.focus();
  }

  /** @type {any} */ (window).skanfact = {
    exportPdf,
    exportPdfMany,
    dessinerMandat, PERIMETRES, mandat,
    dessinerSansCabinet,
    dessinerCompte,
    dessinerAppareils,
    dessinerEquipe,
    dessinerExport,
    dessinerSauvegardes,
    // Le journal de cet écran (« Signaler un problème ») : une copie, la page la lit et la montre.
    journalDeLEcran: () => journal.slice(),
    dessinerAbonnement,
    // La licence de la v10, tirée de l'abonnement : sa pastille, sa carte d'essai, et sa porte de création (licenceBlock).
    licenceStatus: async () => {
      void lireMessageClients(); /** @type {any} */ (window).SkanMessage?.suivre(lireMessageClients); // (NCONS-2) et toutes les cinq minutes
      return /** @type {any} */ (window).SkanAbonnement.licence(await abonnementPourLaV10());
    },
    poserMessage,
    pastilleAbonnement: () => (DU_SUPPORT ? { show: false } : /** @type {any} */ (window).SkanAbonnement.pastille(abonnement)),
    // 1.390.232 (essai A) — les factures que le cabinet a déjà réglées au livre (son écriture de banque les lettre), par
    // numéro : { montant, le, journal }. Relu au plus toutes les trente secondes ; sans réseau ou sans droit, aucune : l'écran
    // fait comme avant. Un paiement noté sur l'une d'elles se marque « déjà au livre » et n'écrit pas un second encaissement.
    reglementsAuLivre: async (/** @type {boolean} */ relire) => {
      if (!relire && auLivreLu.v && Date.now() - auLivreLu.t < 30_000) return auLivreLu.v;
      /** @type {Record<string, { montant: number, le: string, journal: string }>} */ const v = {};
      try {
        const r = await appel('GET', '/reglements-au-livre');
        for (const f of r.factures || []) v[String(f.numero)] = { montant: Number(f.montant) || 0, le: String(f.le || ''), journal: String(f.journal || '') };
      } catch { return auLivreLu.v || {}; }
      auLivreLu.t = Date.now(); auLivreLu.v = v;
      return v;
    },
    // Le bandeau de l'accueil (1.118.0) : ce que l'abonnement attend, et son bouton ; `gere` : la personne le règle.
    bandeauAbonnement: (/** @type {boolean} */ gere) => (DU_SUPPORT ? null : /** @type {any} */ (window).SkanAbonnement.bandeau(abonnement, gere)),
    dessinerQuarantaine,
    dessinerPaiement,
    dessinerServices, dessinerVolontaire: async (/** @type {HTMLElement} */ el) => /** @type {any} */ (window).SkanAbonnement.volontaire(el, { appel, moi: await lireMoi(), ent }),
    // La messagerie avec le cabinet (lot messagerie ; plateforme/messagerie.js) : ce qui attend (la pastille), le fil, et
    // l'achat où la photo d'un message a été rangée.
    messagerie: DU_SUPPORT ? null : {
      attente: () => (messagerie ? appel('GET', '/messages/attente') : refuseSansDemander()),
      // (1.239.0) La conversation se dessine dès que la messagerie est là ; chargée à la première ouverture, la page reçoit
      // tout de suite de quoi l'arrêter (seul geste qu'elle fait sur la conversation), et elle se dessine à l'arrivée.
      dessiner: (/** @type {HTMLElement} */ el, /** @type {any} */ o) => {
        const w = /** @type {any} */ (window);
        if (w.SkanMessagerie) return w.SkanMessagerie.conversation(el, { ...o, appel, cote: 'entreprise' });
        /** @type {any} */ let c = null;
        let arretee = false;
        // Sans réseau, la page dit ce que dit la messagerie elle-même (même titre, mêmes mots), et se rouvre seule au retour
        // du réseau. (1.390.397) Rechargée pour elle, la page se rouvre seule ; ouverte avec une pièce ou un texte prêt, le geste est à refaire.
        const essayer = () => {
          el.innerHTML = `<p class="muted"${o.pieceDepart || o.prepare || o.questionDepart ? '' : ' data-attente-page'}>Ouverture de la conversation…</p>`;
          laMessagerie().then((/** @type {any} */ M) => { if (!arretee) c = M.conversation(el, { ...o, appel, cote: 'entreprise' }); })
            .catch(() => {
              if (arretee) return;
              el.innerHTML = `<div class="msg-page"><header class="msg-tete"><span class="msg-tete-txt"><span class="chemin msg-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><span>Mon comptable</span></span><h1>Mon comptable</h1></span></header><div class="msg-zone"><div class="msg-vide" data-msg-echec>${w.SkanEcrans.pourquoi('') ? `<b>${w.SkanEcrans.pourquoi('')}</b>` :'<b>Pas de réseau : la messagerie attend la connexion.</b><span>Elle s\'ouvre toute seule dès que le réseau revient.</span>'} <button type="button" class="btn" data-msg-relire>Réessayer</button></div></div></div>`;
              const relire = () => { window.removeEventListener('online', relire); if (!arretee) essayer(); };
              window.addEventListener('online', relire);
              const b = /** @type {HTMLElement | null} */ (el.querySelector('[data-msg-relire]'));
              if (b) b.onclick = relire;
            });
        };
        essayer();
        return { arreter: () => { arretee = true; if (c) c.arreter(); } };
      },
      rangerAchat: (/** @type {string} */ message, /** @type {string} */ achat, /** @type {string} */ libelle) => appel('POST', `/messages/${encodeURIComponent(message)}/achat`, { achat, libelle }),
      // (1.173.0, 0181) Ce que le cabinet a rangé dans le dossier (Skander, 29/10/2026 : « oui, tout ») : les documents qu'il
      // a déposés, et les pièces qu'il a jointes aux achats ; qui ne lit pas la messagerie : rien.
      range: async () => {
        if (!messagerie) return []; try { return (await appel('GET', '/cabinet/range')).pieces || []; } catch (e) { if (/** @type {any} */ (e).statut === 403) return []; throw e; }
      },
      // Le contenu d'une de ces pièces : une pièce reçue est la sienne (son fichier, dans sa conversation), un document vient du cabinet.
      contenuRange: async (/** @type {any} */ x) => {
        const f = x.sorte === 'message' && x.fichierId
          ? await appel('GET', `/messages/fichiers/${encodeURIComponent(x.fichierId)}`)
          : await appel('GET', `/cabinet/range/${encodeURIComponent(x.id)}`);
        const blob = new Blob([Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0))], { type: String(f.type) });
        return { nom: String(f.nom), type: String(f.type), blob, adresse: URL.createObjectURL(blob), telecharger: () => telecharger(String(f.nom), blob) };
      },
      // (1.124.0) Ce que le cabinet a fait d'une période dans les livres (carte « Ce mois-ci ») ; qui ne lit pas les livres : null.
      resume: async (/** @type {string} */ du, /** @type {string} */ au) => {
        try { return await appel('GET', `/compta/resume?du=${encodeURIComponent(du)}&au=${encodeURIComponent(au)}`); } catch (e) { if (/** @type {any} */ (e).statut === 403) return null; throw e; }
      },
      // (1.133.0) L'écriture de vente d'une pièce émise (son numéro) : la page de lecture de la facture dit ce qu'en a fait
      // le comptable. Le jour de sa validation se lit à Tunis. Qui ne lit pas les livres, ou une pièce pas encore au journal : null.
      ecriturePiece: async (/** @type {string} */ numero) => {
        /** @type {any} */
        let r;
        try { r = await appel('GET', `/compta/ecritures?journal=VT&piece=${encodeURIComponent(numero)}`); } catch (e) { if (/** @type {any} */ (e).statut === 403) return null; throw e; }
        const tous = (r.ecritures || []).filter((/** @type {any} */ e) => e.origine && e.origine.type === 'vente'), corr = (/** @type {any} */ e) => e.contrepassee || (r.ecritures || []).some((/** @type {any} */ m) => m.origine && m.origine.type === 'contre_passation' && m.origine.id === e.id), x = tous.find((/** @type {any} */ e) => !corr(e)) || tous[0]; // (1.388.84, CE2-01) la vente VIVANTE : une validée contre-passée (famille réécrite) ne dit plus « validée »
        return x ? { statut: x.statut, numero: x.numero, date: x.date, libelle: x.libelle, lignes: (x.lignes || []).map((/** @type {any} */ l) => ({ compte: l.compte, libelle: l.libelle, debit: l.debit, credit: l.credit })), valideeLe: x.valideeLe ? new Date(x.valideeLe).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }) : null } : null;
      },
      // (1.155.12) L'écriture née d'un achat : la frise et le résumé de l'achat disent ce qu'en a fait le cabinet. Son origine est l'id SERVEUR
      // de la pièce, pas celui de l'écran (1.357.8) : sinon la SEULE écriture d'achat du numéro, jamais celle d'un autre. Une lecture ; sans livres : null.
      ecritureAchat: async (/** @type {string} */ id, /** @type {string} */ numero) => {
        /** @type {any} */
        let r;
        try { r = await appel('GET', `/compta/ecritures?journal=AC&piece=${encodeURIComponent(numero)}`); } catch (e) { if (/** @type {any} */ (e).statut === 403) return null; throw e; }
        const tous = (r.ecritures || []).filter((/** @type {any} */ e) => e.origine && e.origine.type === 'achat'), corr = (/** @type {any} */ e) => e.contrepassee || (r.ecritures || []).some((/** @type {any} */ m) => m.origine && m.origine.type === 'contre_passation' && m.origine.id === e.id), vivantes = tous.filter((/** @type {any} */ e) => !corr(e)), ach = vivantes.length ? vivantes : tous, x = ach.find((/** @type {any} */ e) => e.origine.id === id) || (ach.length === 1 ? ach[0] : null), avant = tous.find((/** @type {any} */ e) => corr(e) && e.statut === 'validee' && (e.origine.id === id || tous.length <= 2)), jour = (/** @type {any} */ v) => v ? new Date(v).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }) : null; // (1.388.41, PONT-2) la vivante ; la validée contre-passée (miroir même pièce, même au brouillard) se dit à part.
        return x ? { statut: x.statut, numero: x.numero, date: x.date, libelle: x.libelle, valideeLe: jour(x.valideeLe), lignes: (x.lignes || []).map((/** @type {any} */ l) => ({ compte: l.compte, libelle: l.libelle, debit: l.debit, credit: l.credit })), corrigee: avant && avant !== x ? { numero: avant.numero, valideeLe: jour(avant.valideeLe) } : null } : null;
      },
      // (1.390.234, essai B) Ce que le cabinet a saisi pour l'entreprise dans ses journaux d'achats et de caisse, d'une année :
      // la page des achats le montre quand leur saisie lui est confiée. Une lecture ; sans livres : null.
      saisiesDuCabinet: async (/** @type {string} */ annee) => {
        /** @type {any[]} */
        const out = [];
        for (const j of ['AC', 'CA']) {
          /** @type {any} */
          let r;
          try { r = await appel('GET', `/compta/ecritures?journal=${j}&du=${annee}-01-01&au=${annee}-12-31&limite=500`); } catch (e) { if (/** @type {any} */ (e).statut === 403) return null; throw e; }
          out.push(...(r.ecritures || []).filter((/** @type {any} */ e) => e.origine && e.origine.type === 'saisie' && !e.contrepassee));
        }
        return out;
      },
      // (1.157.1) Le fil de l'entreprise, lu tel que la messagerie le montre (la page « Photo envoyée au cabinet » y suit sa
      // photo : vue, rangée). Une lecture, rien n'est envoyé.
      fil: () => appel('GET', '/messages?cote=entreprise'),
      envoyerFichier: async (/** @type {File} */ f, /** @type {string} */ texte, /** @type {any} */ piece) =>
        (await laMessagerie()).envoyerFichier(appel, 'entreprise', f, texte, piece),
      // (1.388.86) Répondre à une question du cabinet, d'un geste : par écrit, avec un fichier ou une pièce du dossier.
      repondreQuestion: async (/** @type {string} */ id, /** @type {string} */ texte, /** @type {File|null} */ f, /** @type {any} */ piece) =>
        (await laMessagerie()).repondreQuestion(appel, 'entreprise', id, texte, f, piece),
    },
    // Le support de SkanFact (Support S1 ; plateforme/support.js ; serveur/support) : écrire une demande, ce qui attend
    // (la pastille de l'Aide et le bandeau), et la page de ses demandes. Ce qui part avec une demande, compté et décidé :
    // le sujet, le texte, la version de l'application et le NOM de la page où était la personne ; rien de son dossier.
    // La présence sur une pièce (Skander, 26/10/2026) : pendant qu'une pièce est ouverte, l'écran dit son identifiant et
    // si l'on y écrit ; le serveur rend les autres personnes de l'entreprise sur la même pièce (gardé en mémoire 45 s).
    presence: LECTURE ? null : async (/** @type {string} */ piece, /** @type {boolean} */ ecrit, /** @type {boolean} */ quitte) => {
      try { return (/** @type {any} */ (await appel('GET', `/presence?piece=${encodeURIComponent(piece)}${ecrit ? '&ecrit=1' : ''}${quitte ? '&quitte=1' : ''}`))).autres || []; } catch { return null; }
    },
    support: DU_SUPPORT ? null : {
      attente: () => appel('GET', '/support/attente'),
      ecrire: (/** @type {{ sujet: string, texte: string, version: string | null, page: string | null }} */ c) =>
        appel('POST', '/support', { sujet: c.sujet, texte: c.texte, version: c.version, page: c.page }),
      noter: (/** @type {unknown} */ a) => /** @type {any} */ (window).SkanSupport.noter(a),
      poser: (/** @type {HTMLElement} */ view) => /** @type {any} */ (window).SkanSupport.poser(view),
      dessiner: (/** @type {HTMLElement} */ el, /** @type {any} */ o) => /** @type {any} */ (window).SkanSupport.page(el, { ...o, appel }),
    },
    // L'accès du support au dossier (Support S2 ; plateforme/acces.js ; serveur/support) : le propriétaire ou un
    // administrateur voit la demande de l'équipe, l'accorde pour quelques heures, la refuse, retire un accès qui court,
    // et relit chaque page lue. Pour tout autre rôle, la base refuse (403) et l'écran ne montre rien.
    accesSupport: DU_SUPPORT ? null : {
      lire: () => (responsable ? appel('GET', '/acces-support') : refuseSansDemander()),
      repondre: (/** @type {string} */ id, /** @type {boolean} */ accorder, /** @type {number | null} */ heures, /** @type {boolean} */ lecture) =>
        appel('POST', `/acces-support/${encodeURIComponent(id)}/repondre`, { accorder, heures, lecture: !!lecture }),
      retirer: (/** @type {string} */ id) => appel('POST', `/acces-support/${encodeURIComponent(id)}/retirer`),
      poser: (/** @type {HTMLElement} */ view, /** @type {any} */ o) => /** @type {any} */ (window).SkanAcces?.poser(view, o),
      dessiner: (/** @type {HTMLElement} */ el, /** @type {any} */ o) => /** @type {any} */ (window).SkanAcces?.panneau(el, o),
    },
    // L'application de bureau (brique 138) : l'impression par l'agent local, seulement quand il est là.
    lienClient,
    ajouterLien,
    sansPieceJointe,
    lienBascule,
    teifDuServeur,
    dessinerSignataire,
    signerPiece,
    signerPieces,
    dessinerASigner,
    dessinerTtn,
    ttnDansLaFenetre,
    etatsTtnDe,
    // Des remises attendent-elles une décision ? (le panneau ne paraît que dans ce cas)
    quarantaine: () => remises.length,
    seuilRetenue: () => seuilRetenue, reglesLues: () => reglesLues,
    tauxFodec: () => tauxFodec, signaturePrete: () => signaturePrete, sansReseau: () => poste.sansReseau(), repond: () => poste.repond(), // (H20)
    loadData: async () => {
      // Le code QR de la TTN sur la pièce imprimée (brique 83) : le moteur est là, on le branche.
      const qr = /** @type {any} */ (window).SkanQr;
      if (qr) qr.brancher();
      // Ce que la page attend avant son premier dessin sans dépendre du dossier se demande AVANT lui, en même temps
      // (docs/leger.md, S2) : l'état de l'abonnement (la v10 le lit juste avant de dessiner) et les remises des appareils
      // retirés ; les questions du cabinet partent avec le dossier (`relire`). Demandées l'une après l'autre, elles
      // coûtaient trois allers-retours, presque une seconde sur une connexion lente.
      // (1.136.0) Tant que le serveur n'a pas répondu, la page dit qu'elle s'ouvre (poste.js, « L'ouverture »).
      poste.ouverture('ton entreprise');
      avancerAbonnement(); const remisesLues = /** @type {Promise<any[]>} */ (new Promise((ok) => { avancerRemises = () => ok(lireRemises()); })); // (1.390.211) avec le dossier quand sa copie dit qu'on voit tout (S2, `relire`), sinon après lui
      // (1.155.0) Le seuil de la retenue à la source et le taux de la FODEC, lus à la règle du jour (`retenue.seuil`, en millimes ;
      // `fodec.taux`, en millionièmes), comme le serveur les lit à la date de la pièce. Règle inconnue : zéro, celle qui ne fait
      // rien, jamais un taux inventé. Hors ligne, on garde ce qu'on sait, et (1.390.388) on relit au retour du réseau. Non
      // attendues, leur fin se dit (`reglesLues`, 1.357.0) ; le moteur les pose sur ce qui n'est pas émis (`poserReglesDuJour`).
      const lireRegle = (/** @type {string} */ code, /** @type {number} */ diviseur) => appel('GET', `/regles/${code}?date=${new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })}`)
        .then((r) => (r && r.valeur != null && /^\d+$/.test(String(r.valeur)) ? Number(r.valeur) / diviseur : 0));
      const lireLesRegles = () => { reglesLues = Promise.all([lireRegle('retenue.seuil', 1000).then((v) => { seuilRetenue = v; }, () => undefined), lireRegle('fodec.taux', 10000).then((v) => { tauxFodec = v; }, () => undefined), lireRegle('timbre.ticket', 1000).catch(() => numerotation?.timbre)]) // (1.390.392) le timbre d'un ticket : sans réseau, celui du dernier contact de la caisse
        .then(([, , timbreTicket]) => { /** @type {any} */ (window).SkanCore.poserReglesDuJour({ seuilRetenue, tauxFodec, timbreTicket }); }); };
      lireLesRegles(); window.addEventListener('online', lireLesRegles);
      void appel('GET', '/efacture/signataire').then((lu) => { signaturePrete = !!(lu && lu.branche && lu.signataire); }).catch(() => undefined);
      const attente = await poste.lireAttente(ent).catch(() => null);
      await lireFileTickets();
      try {
        // Les tickets encaissés sans réseau partent d'abord, dans l'ordre ; ceux qui attendent encore se montrent.
        if (fileTickets.length) await remettreTickets();
        const data = avecTicketsEnAttente(attente ? await rejouer(attente.contenu) : await relire());
        await regarderLEssai(data);
        if (fileTickets.length) annoncerAttente();
        // La page reçoit ce dossier : elle a chacun de ses objets (brique 112).
        adopter();
        // (1.390.208) Les remises, à qui en décide seulement (les droits du dossier : qui voit toute l'entreprise) ; (1.390.211) sans retenir l'ouverture.
        const avancees = !avancerRemises; avancerRemises = null; void chargerRemises(ecrivables === null ? (avancees ? remisesLues : lireRemises()) : Promise.resolve([]));
        poste.finOuverture(); ouverte = true; void refuses().dire();
        return { data, corruptFile: null };
      } catch (x) { const e = /** @type {any} */ (x);
        if (e.statut === 404) return await plusOuverte();
        // (1.136.0) Un refus du serveur à l'ouverture laissait l'écran blanc pour toujours (l'erreur ne remontait à
        // personne) : la page le dit, avec « Réessayer ». (H21) Si c'est ce qui attendait qui ne passe pas, elle s'ouvre dessus.
        if (!e.horsLigne && (!attenteGardee || finEnCours)) {
          poste.echecOuverture('ton entreprise', e);
          return await new Promise(() => { /* rien ne s'ouvre : « Réessayer » recharge */ });
        }
        const copie = await lireLaCopie(attente, !!e.horsLigne);
        poste.finOuverture(); ouverte = true;
        if (fileTickets.length) annoncerAttente();
        if (!attente) return { data: avecTicketsEnAttente(copie), corruptFile: null };
        // Ce qui a été enregistré sans réseau se montre, et attend toujours.
        attenteGardee = true; attenteN = compter(changementsDe(attente.contenu.data));
        if (e.horsLigne) annoncerAttente(); else await retenir(e, attente.contenu.data);
        return { data: avecTicketsEnAttente(attente.contenu.data), corruptFile: null };
      }
    },
    // (1.155.0) `apresFusion` : la v10 renvoie le dossier qu'elle vient de fusionner avec la version relue au serveur (le
    // second argument de `resolveConflict`). Elle a désormais chaque objet de cette version : sans l'adopter, l'objet
    // fusionné repartait avec la révision d'avant le conflit, et le serveur le refusait encore (vu le 26/10/2026 : deux
    // postes sur le même brouillon, « le dossier partagé bouge en permanence » à chaque fusion).
    // (1.157.2) Les ouvertures du lien d'une pièce (le devis, la facture) : quand, et combien de fois, lues sur ses liens.
    // Une lecture, rien n'est envoyé ; sans lien de la pièce : null.
    vuesPiece: LECTURE ? null : async (/** @type {{ id: string, clientId: string }} */ doc) => {
      const r = await appel('GET', `/espace/liens?client=${encodeURIComponent(doc.clientId)}`);
      // (1.165.0) Un lien donné et jamais ouvert dit « pas encore vue » : seuls les liens vus étaient gardés, et l'écran
      // ne recevait jamais « 0 vue » (la phrase de la maquette n'apparaissait jamais). Sans lien donné, rien à dire.
      const liens = (r.liens || []).filter((/** @type {any} */ l) => l.piece === doc.id);
      if (!liens.length) return null;
      const siens = liens.filter((/** @type {any} */ l) => l.vuLe);
      if (!siens.length) return { vues: 0, vuLe: '' };
      const vues = siens.reduce((/** @type {number} */ a, /** @type {any} */ l) => a + (Number(l.vues) || 0), 0);
      const vuLe = siens.map((/** @type {any} */ l) => String(l.vuLe)).sort().pop();
      return { vues, vuLe };
    },
    saveData: (/** @type {Record<string, unknown>} */ data, /** @type {boolean} */ apresFusion) => (LECTURE ? Promise.reject(Object.assign(new Error(EN_LECTURE), { statut: 403 })) : (apresFusion && adopter(), enregistrer(data))),
    // Le support, dans ce dossier (acces.js) : l'accès, sa fin, le nom de la page ; `lecture` quand il lit, `duSupport` qu'il lise ou qu'il modifie.
    lecture: LECTURE ? support() : null, duSupport: DU_SUPPORT ? support() : null,
    setTitle: (/** @type {string} */ t) => { document.title = t; },
    // Les raccourcis du menu de la v10 de bureau (1.80.0 ; docs/recette.md) : Electron les tenait par son menu, le
    // navigateur ne les donnait plus — Ctrl+S ouvrait « Enregistrer la page », et l'Aide les promettait. Seuls ceux
    // qu'un navigateur laisse à la page (Ctrl+N, Ctrl+1 à 9 restent les siens) ; Ctrl+P n'est pris que sur une pièce.
    onMenuAction: (/** @type {(nom: string) => void} */ agir) => {
      window.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
        const k = e.key.toLowerCase();
        const nom = k === 's' && !e.shiftKey ? 'save'
          : k === 'p' && !e.shiftKey && document.querySelector('#pdf') ? 'pdf'
          : k === '[' ? 'back'
          : k === ',' ? 'settings'
          : k === '?' || (e.shiftKey && e.code === 'Slash') ? 'go:aide' : '';
        if (!nom) return;
        e.preventDefault();
        agir(nom);
      });
    },

    // L'émission d'une facture ou d'un avoir (adaptation de `issue()` dans app.js) : le serveur prend la pièce telle
    // que l'écran la montre, la numérote, la scelle, et vérifie qu'il trouve le même net à payer.
    // Ce que la personne peut écrire dans le dossier (brique 99) : l'écran refuse avant le geste ce qui ne repartirait pas.
    droitsDossier: () => ({ cachees: [...cachees], lectureSeule: [...lectureSeule], ecrivables: ecrivables ? [...ecrivables] : null, responsable, messagerie, proprietaire: proprio, caisse: tientCaisse, facturerTicket: factureTicket, choisirSeries: choisitSeries, paieCachee, validerInventaire, couts, roles: [...mesRoles], arrivees: [...arrivees], mission: [...mission] }),
    // (1.388.95, 03 § 2.1) Valider ou refuser l'inventaire qu'un magasinier a compté : un geste du serveur, que le dossier
    // retient tel qu'il le renvoie (sinon le prochain enregistrement renverrait l'ancienne version).
    deciderInventaire: async (/** @type {string} */ inventaire, /** @type {string} */ decision) => {
      if (enCours) await enCours;
      const r = await appel('POST', `/dossier-v10/inventaires/${encodeURIComponent(inventaire)}/decision`, { decision });
      for (const o of r.objets) {
        const k = `stockAdjustments\u0000${o.cle}`;
        if (o.contenu === null) { vu.delete(k); base.delete(k); } else { vu.set(k, { json: JSON.stringify(o.contenu), rang: o.rang, revision: o.revision }); base.set(k, o.revision); }
      }
      await garderLaCopieMaintenant();
      return /** @type {any[]} */ (r.objets).map((o) => ({ cle: o.cle, contenu: o.contenu === null ? null : decoder(o.contenu) }));
    },

    // L'accord d'un responsable au-delà de l'encours d'un client (brique 100 ; docs/accords.md) : le serveur
    // recalcule le dépassement, garde la demande, et seul un responsable la décide.
    demanderAccord: async (/** @type {any} */ doc) => appel('POST', '/dossier-v10/accord', { document: encoder(doc) }),
    // La commande fournisseur au-delà du montant permis sans accord (brique 114).
    demanderAccordCommande: async (/** @type {any} */ commande) => appel('POST', '/dossier-v10/accord-commande', { commande: encoder(commande) }),
    accords: async () => appel('GET', '/accords'),
    // (1.390.480) Qui a fait chaque geste d'une pièce ou d'un achat : l'historique y lit les noms (serveur/v10/qui.ts).
    quiSurLaPiece: async (/** @type {'documents' | 'purchases'} */ partie, /** @type {string} */ cle) => appel('GET', `/dossier-v10/qui/${partie}/${encodeURIComponent(cle)}`),
    deciderAccord: async (/** @type {string} */ id, /** @type {'accorder' | 'refuser'} */ decision, /** @type {string} */ motif) =>
      appel('POST', `/accords/${encodeURIComponent(id)}/decider`, motif ? { decision, motif } : { decision }),

    emettre: async (/** @type {any} */ doc, /** @type {any} */ client, /** @type {number} */ netAPayer) => {
      if (enCours) await enCours;
      // Une facture ne s'émet jamais sans réseau (04 § 3.3) : son numéro et son sceau viennent du serveur.
      if (attenteGardee || !navigator.onLine || (poste.etat()?.hors && !(await poste.repond()))) {
        throw new Error('Hors ligne : une facture ou un avoir s\'émet par le serveur, qui lui donne son numéro et le scelle. Enregistre-la en brouillon : elle se garde sur ce poste, et tu l\'émettras au retour du réseau.');
      }
      const decimales = /** @type {any} */ (window).SkanCore.decimalsFor(doc.currency);
      const k = `documents\u0000${doc.id}`;
      const avant = vu.get(k);
      const liste = /** @type {any} */ (window).__data && /** @type {any} */ (window).__data.documents;
      // Une pièce neuve prendra la dernière place de la liste, comme la v10 l'y ajoute.
      const rang = Array.isArray(liste) ? SkanRangs().pieceAuBout(liste, vu) : null;
      // Un avoir a sa route (et son geste : le commercial émet une facture, pas un avoir).
      // (1.390.251, production du 13/12/2026) La réponse peut se perdre en route : le serveur a émis, la page ne le sait pas.
      // On retient la pièce : si son brouillon repart avec le dossier, le conflit se dira « bien émise », pas « autre poste ».
      const r = await appel('POST', doc.type === 'avoir' ? '/dossier-v10/emettre-avoir' : '/dossier-v10/emettre', {
        document: encoder(doc), client: client ? encoder(client) : null, revision: avant ? avant.revision : null,
        rang: avant ? avant.rang : rang, netAPayer: Number(netAPayer).toFixed(decimales),
      }).catch((/** @type {any} */ x) => { if (x && (x.horsLigne || x.statut === 0 || x.statut >= 500)) emissionsIncertaines.add(String(doc.id)); throw x; });
      emissionsIncertaines.delete(String(doc.id));
      vu.set(k, { json: JSON.stringify(r.contenu), rang: avant ? avant.rang : rang, revision: r.revision });
      base.set(k, r.revision);
      garderLaCopie();
      return decoder(r.contenu);
    },

    // Le ticket de caisse (brique 115 ; docs/caisse.md) : numéroté dans sa série (TIC) et scellé par le serveur, payé
    // dans le même geste. Sans réseau (brique 120, H1 à H4) : le poste qui tient la caisse le numérote et le chaîne
    // lui-même, le garde chiffré, et le remet dans l'ordre au retour du réseau.
    encaisser: async (/** @type {any} */ doc, /** @type {number} */ netAPayer, /** @type {any} */ options) => {
      // (brique 125) Une remise au-delà du plafond : le code d'un responsable, que seul le serveur vérifie (sans réseau, la
      // liste des responsables ne se lit pas : la page ne l'envoie jamais ; un ticket remisé sans code devient une alerte).
      const responsable = options && options.responsable ? options.responsable : null;
      if (enCours) await enCours;
      const decimales = /** @type {any} */ (window).SkanCore.decimalsFor(doc.currency);
      const net = Number(netAPayer).toFixed(decimales);
      // (1.390.371) Ce qu'un client doit déjà ne se vérifie qu'au serveur : une vente sur son compte ne se garde pas sans réseau.
      const aCredit = !!(doc.caisse && doc.caisse.surCompte) || (doc.payments || []).some((/** @type {any} */ p) => p.method === 'bon'), SANS_RESEAU_CREDIT = 'Sans réseau, une vente ne se met pas sur le compte d\'un client et ne se paie pas par un bon d\'achat : encaisse-la autrement, ou attends le réseau. Rien n\'a été vendu.';
      if (aCredit && !navigator.onLine) throw new Error(SANS_RESEAU_CREDIT);
      const k = `documents\u0000${doc.id}`;
      const liste = /** @type {any} */ (window).__data && /** @type {any} */ (window).__data.documents;
      const rang = Array.isArray(liste) ? SkanRangs().pieceAuBout(liste, vu) : null;
      // Le document tel qu'il part (et tel que le serveur le lira) : c'est lui que la chaîne retient.
      const document = JSON.parse(JSON.stringify(encoder(doc)));
      // Des tickets attendent encore le réseau : celui-ci part après eux, jamais avant.
      if (fileTickets.length) await remettreTickets();
      if (aCredit && fileTickets.length) throw new Error(SANS_RESEAU_CREDIT);
      const fait = numerotation ? await faireTicket(document, net) : null;
      try {
        if (fileTickets.length) throw Object.assign(new Error('hors ligne'), { horsLigne: true });
        const r = await poste.sansSilence(appel('POST', '/dossier-v10/ticket', { document, rang, netAPayer: net, ...(fait ? { poste: fait.poste } : {}), ...(responsable ? { responsable } : {}) }), 12_000); // (H20) le client attend : sans réponse, comme sans réseau ; remis deux fois, le ticket ne compte qu'une fois
        retenirNumerotation(r.caisse); if (r.autres) await /** @type {any} */ (window).skanfact.tenirDocuments(r.autres);
        vu.set(k, { json: JSON.stringify(r.contenu), rang, revision: r.revision });
        base.set(k, r.revision);
        await garderLaCopieMaintenant();
        return decoder(r.contenu);
      } catch (e) {
        if (!(/** @type {any} */ (e).horsLigne)) throw e;
        if (aCredit) throw new Error('La connexion a coupé pendant l\'envoi : au retour du réseau, regarde « Tickets du jour » avant de recommencer cette vente.', { cause: e });
        // Sans réseau : sur « mon ordinateur », sur le poste qui tient la caisse, et 7 jours au plus sans le serveur.
        const refus = !poste.garde() ? 'Sans réseau, la caisse n\'encaisse que sur « mon ordinateur » (la session gardée sur cet appareil) : rien n\'a été vendu. Réessaie au retour du réseau.'
          : !fait ? 'Sans réseau, la caisse n\'encaisse que sur l\'appareil qui la tient, ouverte avant la coupure : rien n\'a été vendu. Réessaie au retour du réseau.'
            : poste.limiteCaisse();
        if (refus || !fait) throw new Error(refus || String(e), { cause: e });
        const p = { ...fait.poste, horsLigne: true };
        fileTickets.push({ document, rang, netAPayer: net, poste: p });
        await ecrireFileTickets();
        retenirNumerotation({ ...fait.etat, chaine: p.empreinte });
        annoncerAttente();
        // L'écran montre le ticket, avec le numéro que le poste a imprimé ; il ne repart pas avec le dossier (il part
        // par la file des tickets).
        return decoder({ ...document, number: p.numero, numeroPoste: p.numero, status: 'envoyée', caisseHorsLigne: true });
      }
    },

    // La session de caisse (brique 116) : son état, l'ouvrir avec le fond de caisse, la fermer en comptant le tiroir.
    // L'auteur d'une pièce faite par un autre (brique 117), sinon null : l'écran refuse de la supprimer avant le geste.
    saisiPar: (/** @type {string} */ id) => saisiPar[id] || '',
    // (27/10/2026) Le brouillon d'un achat neuf, gardé sur cet appareil quand il le garde (« mon ordinateur », `garde()`).
    brouillonAchat: brouillonDe('achat'),
    // (1.164.0) Celui de toute pièce neuve, par sa sorte : devis, facture, avoir, bons, commande au fournisseur.
    brouillon: brouillonDe,
    auteurAutre: (/** @type {string} */ collection, /** @type {string} */ id) => (`${collection}/${id}` in autrui ? autrui[`${collection}/${id}`] ?? '' : null),
    caisse: async () => { const r = await appel('GET', '/caisse'); retenirNumerotation(r.numerotation); return r; },
    // Sans réseau, ce poste tient-il la caisse ? Le prochain numéro qu'il donnera, ou null (brique 120).
    caisseSansReseau: () => {
      if (!numerotation || !poste.garde()) return null;
      const annee = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4));
      const n = numerotation.serie.remise === 'annuelle' && numerotation.prochain.periode !== annee ? 1 : numerotation.prochain.numero;
      return { prochain: formaterNumero(numerotation.serie.format, numerotation.serie.prefixe, annee, n), depot: numerotation.depot || '' };
    },
    ouvrirCaisse: async (/** @type {string} */ fond, /** @type {string | undefined} */ caisse, /** @type {string | undefined} */ origine) => { if (enCours) await enCours; const r = await appel('POST', '/caisse/ouvrir', { fond, ...(caisse ? { caisse } : {}), ...(origine ? { origine } : {}) }); retenirNumerotation(r.numerotation); if (r.mouvement) await tenirMouvement(r.mouvement); return r; }, // (1.390.386) l'enregistrement en cours d'abord : le serveur compare le fond à ce qu'il garde
    // Le détail du comptage (la caisse tactile, 05/10/2026) : combien de chaque coupure, s'il a été compté au détail ; le Z le garde.
    fermerCaisse: async (/** @type {string} */ compte, /** @type {{ valeur: string, nombre: number }[] | undefined} */ comptage, /** @type {string | undefined} */ session, /** @type {'demander' | 'fait' | undefined} */ recompte) => {
      const r = await appel('POST', '/caisse/fermer', { compte, ...(session ? { session } : {}), ...(recompte ? { recompte } : {}), ...(comptage && comptage.length ? { comptage } : {}) });
      await tenirMouvement(r.ouverture); await tenirMouvement(r.mouvement);
      return r;
    },
    remettreLesVentes: async () => { if (fileTickets.length) await remettreTickets(); return { restent: fileTickets.slice(), refus: refusDeRemise }; }, // (1.390.397) les ventes gardées sans réseau partent ; celles qui restent (modules/caisse/pont)
    // (1.390.371) Des pièces que le serveur vient de changer (le compte d'un client réglé à la caisse) : l'écran les tient.
    tenirMouvement,
    tenirDocuments: async (/** @type {any[]} */ liste) => {
      const d = /** @type {any} */ (window).__data;
      for (const x of liste) {
        // Une pièce que la page n'affiche pas, ou que cette personne ne lit pas (sans contenu), ne se tient pas.
        const i = d && Array.isArray(d.documents) ? d.documents.findIndex((/** @type {any} */ y) => y && y.id === x.cle) : -1;
        if (i >= 0 && x.contenu) { tenir('documents', x); d.documents[i] = decoder(x.contenu); }
      }
      await garderLaCopieMaintenant();
    },
    // Le retour à la caisse (brique 124 ; docs/caisse.md, T1 à T5) : le serveur numérote l'avoir, rend l'argent sur le
    // ticket et le compte au Z ; un caissier y joint le code d'un responsable présent. Il faut le réseau.
    rendreTicket: async (/** @type {any} */ ticket, /** @type {any} */ avoir, /** @type {any} */ paiement, /** @type {number} */ montant, /** @type {any} */ responsable, /** @type {boolean | undefined} */ enBon) => {
      if (enCours) await enCours;
      const decimales = /** @type {any} */ (window).SkanCore.decimalsFor(avoir.currency);
      const liste = /** @type {any} */ (window).__data && /** @type {any} */ (window).__data.documents;
      const rang = Array.isArray(liste) ? SkanRangs().pieceAuBout(liste, vu) : null;
      const r = await appel('POST', '/dossier-v10/rendre', { ticket: ticket.id, avoir: encoder(avoir), rang,
        netAPayer: Number(montant).toFixed(decimales), ...(paiement ? { paiement: encoder(paiement) } : {}), ...(enBon ? { bon: true } : {}), ...(responsable ? { responsable } : {}) });
      tenir('documents', { cle: ticket.id, ...r.ticket, rang: vu.get(`documents\u0000${ticket.id}`)?.rang ?? null });
      tenir('documents', { cle: avoir.id, ...r.avoir, rang });
      await garderLaCopieMaintenant();
      return { avoir: decoder(r.avoir.contenu), ticket: decoder(r.ticket.contenu), numero: r.numero, bon: r.bon };
    },
    // Changer de caissier (brique 123 ; docs/caisse.md, R1 à R5) : chacun pose son code à 4 chiffres ; sur le poste de la
    // caisse, le suivant le tape et prend la main. Ce qui attend le réseau part d'abord : sinon, il partirait sous son nom.
    relayerCaisse: async (/** @type {string} */ utilisateur, /** @type {string} */ code) => {
      if (fileTickets.length) await remettreTickets();
      if (fileTickets.length || attenteGardee || enCours) {
        throw new Error('Ce poste a encore des ventes ou des changements à envoyer au serveur : ils partent sous le nom de qui les a faits. Change de caissier quand le bandeau dit qu\'ils sont enregistrés.');
      }
      const r = await appel('POST', '/caisse/relais', { utilisateur, code });
      // Le jeton du suivant remplace celui du poste, là où il était gardé : dans la session (lue en premier), et dans la
      // mémoire du navigateur si le poste l'y gardait (vu à la main le 01/10/2026 : remplacé là seulement, la page relisait
      // l'ancien jeton, fermé par le relais, et retombait sur la connexion). La page se relit ensuite avec lui. La copie du
      // précédent ne lui sert pas : elle porte sa personne (le « profil » de la relecture), et le serveur renvoie tout.
      try {
        sessionStorage.setItem('skanfact.jeton', r.jeton);
        if (localStorage.getItem('skanfact.jeton')) localStorage.setItem('skanfact.jeton', r.jeton);
      } catch { /* stockage refusé : la session ne tiendrait pas au rechargement */ }
      return r;
    },

    // ── Les entreprises (les « dossiers » de la v10) ──────────────────────────────────────────
    // Un dossier de la v10 était un fichier sur l'ordinateur ; ici, c'est une entreprise du compte.
    // Le tableau de bord du groupe (brique 113) : les sociétés de la personne, leurs chiffres lus dans leurs livres.
    groupe: async () => appelCompte('GET', '/moi/groupe'),
    // (1.390.331, 0267) Demander l'accès à l'entreprise qui porte déjà ce matricule (la fiche société le propose).
    demanderAcces: async (/** @type {string} */ m) => appelCompte('POST', '/demandes-acces', { matriculeFiscal: m }),
    listDossiers: async () => {
      // En lecture pour le support : l'entreprise lue, et elle seule.
      if (LECTURE) {
        const nom = lectureNom || String((((/** @type {any} */ (window).__data) || {}).company || {}).name || '');
        return { dossiers: [{ id: ent, name: nom, shared: false, dir: 'Lecture pour le support' }], current: ent, device: { name: '' }, retires: [] };
      }
      let moi;
      try { moi = await lireMoi(); } catch (e) {
        // Une session ouverte par un code de caisse (brique 123) ne sert qu'à cette caisse : l'entreprise ouverte seulement.
        if (/** @type {any} */ (e).bouton === 'session_de_caisse') {
          const nom = String((((/** @type {any} */ (window).__data) || {}).company || {}).name || '');
          return { dossiers: [{ id: ent, name: nom, shared: false, dir: 'Session de caisse' }], current: ent, device: { name: '' }, retires: [] };
        }
        if (!/** @type {any} */ (e).horsLigne) throw e;
        // Sans réseau : l'entreprise ouverte seulement (les autres se listent en ligne), pour les Paramètres.
        const nom = String((((/** @type {any} */ (window).__data) || {}).company || {}).name || '');
        return { dossiers: [{ id: ent, name: nom, shared: false, dir: 'Copie de ce poste' }], current: ent, device: { name: '' }, retires: [] };
      }
      return {
        // Celles que la personne voit par son cabinet s'ouvrent dans le Cabinet, pas ici. `essai` : l'entreprise d'essai
        // (l'exemple), qui ne compte pas dans le groupe.
        dossiers: moi.entreprises.filter((/** @type {any} */ e) => !e.parCabinet)
          .map((/** @type {any} */ e) => ({ id: e.id, name: e.raison_sociale, shared: false, dir: 'Serveur SkanFact', essai: !!e.essai })),
        current: ent, device: { name: '' }, retires: [], cabinets: (moi.cabinets || []).map((/** @type {any} */ c) => ({ id: c.id, name: c.nom })),
      };
    },
    switchDossier: async (/** @type {string} */ id) => { ouvrirEntreprise(id); return { ok: true }; },
    // « Nouvelle entreprise… » (le menu des entreprises) : la page « Une nouvelle entreprise » (EntrepriseNeuve.tsx), la
    // même que « Ton entreprise » de la porte (sa raison sociale, son matricule, le haut de la facture qui se dessine), avec
    // le lien qui revient ici. Créée, elle ouvre l'assistant de démarrage (lot onboarding ; docs/entree.md).
    nouvelleEntreprise: () => { location.assign(`/?entreprise=menu&retour=${encodeURIComponent(ent)}`); },
    deconnecter: () => sortirDuCompte(),
    // (la barre des maquettes, plateforme/barre.js) La personne connectée, au pied de la barre : son nom, son adresse et
    // ses rôles dans l'entreprise ouverte.
    profil: async () => {
      if (DU_SUPPORT) return { nom: (intervention ? intervention.moi : lectureMoi) || 'Support SkanFact', email: '', roleTexte: 'Support SkanFact' };
      /** @type {any} */ const moi = await lireMoi();
      const ici = (moi.entreprises || []).find((/** @type {any} */ e) => e.id === ent);
      return { nom: String(moi.nom || ''), email: String(moi.email || ''), roles: ici ? ici.roles : [] };
    },

    // ── Les fichiers : ce que le navigateur sait faire ────────────────────────────────────────
    // Enregistrer = télécharger : le fichier arrive dans « Téléchargements », sous son nom.
    saveText: async (/** @type {string} */ nom, /** @type {string} */ contenu) => telecharger(nom, contenu),
    // Une saisie pas encore enregistrée : le navigateur demande avant de fermer l'onglet, comme la
    // fenêtre de la v10 demandait avant de se fermer.
    setDirty: (/** @type {boolean} */ sale) => { window.onbeforeunload = sale ? (e) => { e.preventDefault(); return ''; } : null; },
    saveTextSilent: async (/** @type {string} */ nom, /** @type {string} */ contenu) => telecharger(nom, contenu),
    openText: async (/** @type {{ filtre?: string }} */ o) => {
      const xml = !!(o && o.filtre === 'xml');
      const f = await choisirFichier(xml ? '.xml,text/xml,application/xml' : '.csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods,text/csv,text/plain');
      if (!f) return { canceled: true };
      const T = xml ? null : await /** @type {any} */ (window).SkanChargerTableur(), lourd = T ? T.tropLourd(f, 'une liste de clients ou de prix') : f.size > 5 * 1048576 ? `« ${f.name} » fait ${Math.round(f.size / 1048576)} Mo : une facture électronique en fait quelques dizaines de Ko. Ce n'est probablement pas le bon fichier.` : '';
      if (lourd) return { ok: false, nom: f.name, motif: lourd };
      const octets = new Uint8Array(await f.arrayBuffer()), [o0, o1, o2] = octets; // (#28, ROB-12) un fichier vide, une photo ou un PDF se disent
      if (!f.size || (o0 === 0x89 && o1 === 0x50) || (o0 === 0xff && o1 === 0xd8) || (o0 === 0x25 && o1 === 0x50 && o2 === 0x44)) return { ok: false, nom: f.name, motif: !f.size ? `« ${f.name} » est vide : rien à importer. Enregistre de nouveau la liste depuis ton tableur, puis choisis-la.` : `« ${f.name} » est une image ou un PDF, pas ${xml ? 'une facture électronique (un fichier .xml)' : 'une liste (un fichier .csv ou .xlsx exporté de ton tableur)'}.` };
      const lu = T ? await T.lire(octets, f.name) : /** @type {any} */ (window).SkanCompta.lireFichierTexte(octets, f.name, {});
      // (27/10/2026, maquette achat « Justificatif joint : …xml ») La facture électronique lue se garde : elle se joint ensuite
      // à l'achat comme son justificatif (attachPath), telle quelle.
      return Object.assign({ nom: f.name, taille: f.size, chemin: garderALire(f) }, lu);
    },
    // Le logo, le cachet, la signature (1.390.455) : l'image se réduit ici, et l'encre se sépare de son papier (plateforme/convertir.js).
    // `src` : une image déjà dans la fiche, à alléger pareil.
    pickLogo: async (/** @type {{ encre?: boolean, src?: string }} */ o) => {
      const f = (o && o.src) || await choisirFichier('image/*,.svg,.heic,.heif');
      return f ? (await outilsConvertir()).imageDeMarque(typeof f === 'string' ? f : tropGros(f), !!(o && o.encre)) : null;
    },
    // Le message s'ouvre dans la messagerie de l'appareil (« mailto »), sans fichier joint ; une virgule y sépare deux adresses (1.390.413).
    composeMail: async (/** @type {{ to?: string, cc?: string, subject?: string, body?: string }} */ o) => {
      const a = document.createElement('a');
      const adresses = (/** @type {any} */ v) => String(v || '').split(/[,;]/).map((x) => encodeURIComponent(x.trim())).filter(Boolean).join(',');
      a.href = `mailto:${adresses(o && o.to)}?subject=${encodeURIComponent((o && o.subject) || '')}${o && o.cc ? `&cc=${adresses(o.cc)}` : ''}&body=${encodeURIComponent((o && o.body) || '')}`;
      a.hidden = true;
      document.body.appendChild(a); a.click(); a.remove();
      return { state: 'mailto' };
    },
    // WhatsApp s'ouvre dans un nouvel onglet. La fenêtre ouverte pendant le geste (quand le lien de la pièce
    // a d'abord été créé, brique 79) reçoit l'adresse ; sinon elle s'ouvre ici. Jamais « noopener » dans
    // `window.open` : il rend toujours null, et l'on aurait dit « bloquée » d'une fenêtre ouverte.
    ouvrirWhatsApp: async (/** @type {{ numero: string, texte: string }} */ o) => {
      const adresse = `https://wa.me/${encodeURIComponent(o.numero)}?text=${encodeURIComponent(o.texte || '')}`;
      const deja = fenetreWhatsApp;
      fenetreWhatsApp = null;
      const w = deja && !deja.closed ? deja : window.open('', '_blank');
      if (!w) throw new Error('Ton navigateur a bloqué l\'ouverture de WhatsApp : autorise les fenêtres de ce site, puis réessaie.');
      w.opener = null;
      w.location.href = adresse;
      return { ok: true };
    },

    // ── Ce qui n'est pas encore sur le serveur : un refus qui le dit, jamais une panne ─────────
    // ── Les pièces jointes (lot Fonctions 3 ; docs/pieces-jointes.md) : gardées dix ans par le serveur ──────
    // La pièce garde la fiche (name, file, size, date), comme dans la v10 ; `file` est l'identifiant du fichier.
    // (maquette facture) Les fichiers glissés sur la zone arrivent déjà choisis : on ne rouvre pas le sélecteur.
    addAttachments: async (/** @type {unknown} */ _id, /** @type {File[] | undefined} */ glisses) => {
      const choisis = glisses && glisses.length ? glisses.filter(f => /^(image\/|application\/pdf)/.test(f.type) || /\.(hei[cf]|tiff?)$/i.test(f.name)) : await choisirFichiers(ACCEPTE);
      if (glisses && glisses.length && !choisis.length) throw new Error('Une pièce jointe est une photo ou un PDF.');
      /** @type {unknown[]} */ const fiches = [];
      for (const f of choisis) try { fiches.push(await deposerPiece(f)); } catch (e) { throw Object.assign(/** @type {Error} */ (e), { deposees: fiches, aGarder: choisis.slice(choisis.indexOf(f)).map((x) => ({ path: garderALire(x), name: x.name })) }); } // (1.390.389) ce qui reste attend le réseau
      return fiches;
    },
    // Le fichier qu'on vient de lire (une facture d'achat en photo) : joint sans le rechoisir.
    attachPath: async (/** @type {string} */ _id, /** @type {string} */ chemin) => {
      const f = await standard(chemin);
      if (!f) throw new Error('Le fichier lu n\'est plus là : joins-le avec « Joindre un justificatif… ».');
      const r = await deposerPiece(f); fichiersALire.delete(chemin); // (1.390.389) oublié une fois DÉPOSÉ : sans réseau, la photo se joint au second essai
      return r;
    },
    // Ouvrir : la photo ou le PDF dans un nouvel onglet (la fenêtre s'ouvre tout de suite, pendant le clic : un
    // navigateur bloque celle qui s'ouvre après l'attente) ; sans onglet, le fichier se télécharge.
    openAttachment: async (/** @type {string} */ _id, /** @type {string} */ fichier) => {
      const w = window.open('', '_blank');
      try {
        const { adresse, nom, type } = await lirePiece(fichier);
        // (1.94.0) L'onglet porte le nom du fichier, et l'enregistre sous ce nom (plateforme/messagerie.js, `montrerFichier`).
        const montrer = (await laMessagerie().catch(() => null))?.montrerFichier;
        if (w && montrer) { montrer(w, adresse, nom, type); w.opener = null; } else if (w) { w.opener = null; w.location.href = adresse; } else enregistrerSous(adresse, nom);
        return { ouvert: true };
      } catch (e) { w?.close(); throw e; }
    },
    // (1.160.0, maquette « La photo · lue par SkanFact ») L'aperçu d'un justificatif, gardé le temps de la page : l'adresse
    // d'une image (ou d'un PDF), lue une fois par fichier. null si le fichier ne se lit pas ici.
    apercuPiece: async (/** @type {string} */ fichier) => {
      const deja = apercus.get(fichier);
      if (deja) return deja;
      if (!/^[0-9a-f-]{36}$/.test(String(fichier))) return null;
      const lu = appel('GET', `/pieces-jointes/${fichier}`).then((f) => {
        const octets = Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0));
        const blob = new Blob([octets], { type: String(f.type) });
        return { adresse: URL.createObjectURL(blob), type: String(f.type), blob };
      }, () => null);
      apercus.set(fichier, lu);
      return lu;
    },
    apercuPdf: (/** @type {Blob} */ blob, /** @type {number | undefined} */ largeur, /** @type {number | undefined} */ numero) => pdfEnImage(blob, largeur, numero),
    // « Montrer dans le dossier » n'a pas de sens dans un navigateur : le fichier se télécharge.
    revealAttachment: async (/** @type {string} */ _id, /** @type {string} */ fichier) => {
      const { adresse, nom } = await lirePiece(fichier);
      enregistrerSous(adresse, nom);
    },
    // Retirer : effacé s'il a été déposé dans les vingt-quatre heures ; sinon la copie reste jusqu'à sa date (0160).
    removeAttachment: async (/** @type {string} */ _id, /** @type {string} */ fichier) => {
      if (!/^[0-9a-f-]{36}$/.test(String(fichier))) return true;
      const r = await appel('DELETE', `/pieces-jointes/${fichier}`);
      return r && r.efface === false ? { garde: true, conserverJusquAu: r.conserverJusquAu } : true;
    },
    piecesJointes: true,
    // ── La lecture d'une facture d'achat (brique 84 ; docs/achats.md) : par le serveur de SkanFact ──────
    // Le serveur dit s'il sait lire (et si cette personne a le geste) ; le fichier choisi part, une PROPOSITION revient, à relire.
    ocrStatus: async () => {
      if (ecrivables && !ecrivables.has('purchases')) return { hasKey: false, iaServeur: false }; // (1.390.210, ENT2-11) sans écrire d'achats, rien à demander
      etatLecture ??= appel('GET', '/achats/lecture').catch((/** @type {any} */ e) => { if (e.horsLigne) etatLecture = null; return { disponible: false }; });
      const st = await etatLecture;
      // (27/10/2026) `iaServeur` : ce serveur a la clé de l'IA de Claude ; l'écran la propose si l'entreprise ne l'a pas coupée.
      return { hasKey: !!(st && st.disponible), iaServeur: !!(st && st.iaServeur), lectureFond: !!(st && st.lectureFond) }; // (1.390.312) lu aussi par le serveur, ordinateur fermé
    },
    ocrPick: async (/** @type {string | undefined} */ accepte) => { // (1.390.295) `accepte` : un tableur aussi, pour l'import avec l'IA
      const f = await choisirFichier(accepte || ACCEPTE);
      return f ? { path: garderALire(tropGros(f)), name: f.name, size: f.size, type: f.type } : null;
    },
    // `ia` : la personne a dit oui, pour CE fichier, à la lecture par l'IA de Claude (hors de Tunisie).
    ocrRead: async (/** @type {string} */ chemin, /** @type {{ ia?: boolean, importer?: boolean }} */ opts = {}) => {
      const f = await standard(chemin);
      if (!f) throw new Error('Le fichier choisi n\'est plus là : choisis-le de nouveau.');
      // Gardé : une fois la facture lue, il se joint à elle (attachPath), tel quel ; seule la copie lue par l'IA s'allège.
      const envoye = opts.ia ? await allegerPourIA(f) : f;
      const contenu = await new Promise((ok, ko) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
        r.onerror = () => ko(new Error(`« ${f.name} » ne se lit pas sur cet appareil.`));
        r.readAsDataURL(envoye);
      });
      const r = await appel('POST', opts.importer ? '/achats/import-ia' : '/achats/lecture', { nom: f.name, contenu, ...(opts.ia ? { ia: true } : {}) });
      return opts.importer ? r : Object.assign({}, r.lecture, { remarques: r.remarques || [], ou: r.ou || {}, zones: r.zones || {}, doutes: r.doutes || [], moteur: r.moteur });
    },
    // (1.155.12) Un fichier glissé sur « Comment arrive cette pièce ? », lu comme s'il avait été choisi : la photo ou le PDF
    // (le même plafond que le sélecteur) ; la facture électronique, relue comme `openText` la relit.
    // (1.155.13) Le fichier choisi pour la lecture, pour le montrer pendant qu'on vérifie ce qui a été lu.
    fichierALire: (/** @type {string} */ chemin) => fichiersALire.get(chemin) || null,
    ocrGlisse: (/** @type {File} */ f) => ({ path: garderALire(tropGros(f)), name: f.name, size: f.size, type: f.type }),
    texteGlisse: async (/** @type {File} */ f) => {
      if (f.size > 5 * 1024 * 1024) return { ok: false, nom: f.name, motif: `« ${f.name} » fait ${Math.round(f.size / 1048576)} Mo : une facture électronique en fait quelques dizaines de Ko. Ce n'est probablement pas le bon fichier.` };
      return Object.assign({ nom: f.name, taille: f.size, chemin: garderALire(f) }, /** @type {any} */ (window).SkanCompta.lireFichierTexte(new Uint8Array(await f.arrayBuffer()), f.name, {}));
    },
    // (lot messagerie) La photo ou le PDF d'un message, à lire comme un fichier choisi (« Ranger dans mes achats »).
    ocrDepuisFichier: (/** @type {{ nom: string, type: string, contenu: string }} */ f) => {
      const fichier = new File([Uint8Array.from(atob(f.contenu), (c) => c.charCodeAt(0))], f.nom, { type: f.type });
      return { path: garderALire(fichier), name: fichier.name, size: fichier.size, type: fichier.type };
    },
    // (1.390.304) Plusieurs fichiers d'un coup, pour « Importer avec l'IA » (Skander, 16/12/2026 : « joindre toutes les
    // anciennes factures et les faire lire par l'IA ») : chacun gardé à lire comme avec ocrPick ; un fichier trop lourd revient
    // marqué `tropLourd`, pour que l'écran le dise sans arrêter les autres. (1.390.305, « des dossiers de 1 Go et plus ») Une
    // photo se réduit avant de partir (deposerAllege, allegerPourIA) ; (1.390.329) tout fichier passe jusqu'à 300 Mo, converti.
    ocrPickMany: async (/** @type {string | undefined} */ accepte) => {
      const choisis = await choisirFichiers(accepte || ACCEPTE);
      return choisis.map((f) => (f.size > ENTREE_MAX ? { path: '', name: f.name, size: f.size, type: f.type, tropLourd: true } : { path: garderALire(f), name: f.name, size: f.size, type: f.type }));
    },
    // (1.390.310) Un dossier entier (maquette validée par Skander le 16/12/2026 : « Oui construis-le ») : choisi, ou glissé
    // sur la fenêtre. Chaque fichier, avec son chemin dans le dossier, est gardé à lire comme avec ocrPickMany ; RIEN ne part :
    // l'écran fait l'inventaire et le plan d'après les noms, les dossiers et les tailles, sur l'ordinateur.
    ocrPickDossier: async () => garderLeDossier(await (await outilsConvertir()).dossier()),
    // Ce qu'on glisse se lit PENDANT le glisser (ses entrées) ; le reste, une fois les outils chargés.
    ocrDepuisDepot: (/** @type {DataTransfer} */ depot) => {
      const e = [...(depot.items || [])].map((it) => (it.webkitGetAsEntry ? it.webkitGetAsEntry() : null)), f = [...(depot.files || [])];
      return outilsConvertir().then((C) => C.dossier(e, f)).then(garderLeDossier);
    },
    // Chargés d'avance quand s'ouvre « Un dossier entier » : le sélecteur de dossier s'ouvre alors dans le clic.
    ocrConvertir: () => outilsConvertir().catch(() => null),
    // L'empreinte d'un fichier gardé (SHA-256) : deux photos identiques ne se lisent qu'une fois.
    ocrEmpreinte: async (/** @type {string} */ chemin) => {
      const f = fichiersALire.get(chemin);
      if (!f) return '';
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
      return Array.from(h, (o) => o.toString(16).padStart(2, '0')).join('');
    },
    // Un tableur gardé, lu en texte sur l'ordinateur (comme openText) : l'import de sa page le reprend sans rien envoyer.
    ocrTexteTableur: async (/** @type {string} */ chemin) => {
      const f = fichiersALire.get(chemin);
      if (!f) return { ok: false, motif: 'Le fichier n\'est plus là : choisis de nouveau le dossier.' };
      const T = await /** @type {any} */ (window).SkanChargerTableur(), motif = T.tropLourd(f, 'un tableau à importer');
      return motif ? { ok: false, motif } : Object.assign({ nom: f.name }, await T.lire(new Uint8Array(await f.arrayBuffer()), f.name));
    },
    // (1.390.305) Le justificatif d'une facture de la pile, déposé allégé : une photo de téléphone (2 à 4 Mo, 4 000 points)
    // part réduite à 2 400 points en JPEG, comme la copie lue par l'IA ; elle reste lisible et pèse trois à quatre fois moins
    // (Skander : « des dossiers de 1 Go et plus »). Un PDF part tel quel.
    deposerAllege: async (/** @type {string} */ chemin) => {
      const f = await standard(chemin);
      if (!f) throw new Error('Le fichier lu n\'est plus là : choisis-le de nouveau.');
      const r = await allegerPourIA(f);
      // (1.390.315) Oublié seulement une fois déposé : un dépôt refusé (le réseau coupé) se refait avec le même fichier.
      return deposerPiece(r === f ? f : new File([r], /\.jpe?g$/i.test(f.name) ? f.name : `${f.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' })).then((fiche) => { fichiersALire.delete(chemin); return fiche; });
    },
    // (1.390.304) Le justificatif d'une facture lue d'avance (la pile « À vérifier »), redevenu un fichier à lire : il porte
    // `pieceJointe`, la pièce déjà déposée, que l'achat reprend telle quelle au lieu de la déposer une seconde fois.
    ocrDepuisPiece: async (/** @type {{ name: string, file: string, size?: number, date?: string }} */ piece) => {
      if (!piece || !/^[0-9a-f-]{36}$/.test(String(piece.file))) throw new Error('Le justificatif de cette facture n\'est plus là.');
      const f = await appel('GET', `/pieces-jointes/${piece.file}`);
      const fichier = new File([Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0))], piece.name, { type: String(f.type) });
      const chemin = `lecture:${++lecturesChoisies}`;
      fichiersALire.set(chemin, fichier);
      return { path: chemin, name: fichier.name, size: fichier.size, type: fichier.type, pieceJointe: piece };
    },
    // La version au pied du menu : celle que le serveur a écrite dans la page (« 1.1.0 · 879fcb2 » : le numéro que l'envoi
    // déclare, puis le début de son empreinte ; serveur/ecrans.ts), la même que le code qui tourne. Le menu dit le numéro
    // (« v1.1.0 »), l'envoi se lit au survol ; sans rien, « dev » comme la v10 dans un navigateur.
    updateVersion: async () => {
      const [numero, envoi] = (document.querySelector('meta[name="skanfact-code"]')?.getAttribute('content') || 'dev').split(' · ');
      return { version: numero || 'dev', envoi: envoi || null, packaged: false, platform: 'web', macSigned: false };
    },
    // L'exemple rempli de la v10 remplaçait les données du dossier par des pièces inventées. Sur la
    // plateforme, l'exemple est l'entreprise d'essai, à part : jamais une pièce inventée dans une
    // vraie entreprise (adaptation de `loadDemo`). La première fois, le serveur la remplit du jeu de la v10
    // (cinq ans, ses factures émises par lui : serveur/v10/exemple.ts ; retour de Skander, 05/10/2026 : « il me dit
    // tu es déjà dans l'exemple mais il n'y a rien dessus »). `o.visite` : la visite à lancer une fois l'exemple là.
    // Rend { pret } quand l'exemple est l'entreprise ouverte. Sinon, l'écran « On prépare l'exemple » (lot onboarding ;
    // ExemplePrepare.tsx) la crée s'il le faut, la remplit en disant où il en est, puis l'ouvre, la visite avec elle :
    // plus d'accueil vide sous une fenêtre d'attente d'une minute (vu sur le serveur d'essai le 09/10/2026).
    exemple: async (/** @type {any} */ o) => {
      if ((/** @type {any} */ (window).__data || {}).demo === true) return { pret: true };
      const visite = o && typeof o.visite === 'string' && o.visite ? o.visite : 'exemple';
      location.assign(`/?exemple=${encodeURIComponent(visite)}`);
      return {};
    },
    // La visite demandée avant d'arriver ici (la porte, « Voir un exemple » d'une autre entreprise, « Quitter l'exemple »),
    // lue une fois : l'écran la lance une fois le dossier chargé. « exemple » : l'exemple, sans visite.
    visiteDemandee: () => {
      try { const v = sessionStorage.getItem(VISITE_APRES); sessionStorage.removeItem(VISITE_APRES); return v; } catch { return null; }
    },
    // L'assistant de démarrage, demandé par la porte (lot onboarding ; docs/entree.md) : l'entreprise qu'elle vient de créer
    // (« Ton entreprise », 1 sur 2) l'ouvre à sa première ouverture (« Où te joindre ? », 2 sur 2), et pour elle seulement.
    // (1.390.421) `pose` : le dossier relu le porte déjà. La demande ne s'efface qu'alors : rechargée avant, la page la perdait.
    assistantDemande: (/** @type {boolean} */ pose) => {
      try { const v = sessionStorage.getItem(ASSISTANT_APRES); if (pose || v !== ent) sessionStorage.removeItem(ASSISTANT_APRES); return v === ent; } catch { return false; }
    },
    // Revenu d'un paiement en ligne d'une facture de l'abonnement (14b ; docs/abonnement.md B5) : « Ton abonnement »
    // s'ouvre. Posé par plateforme/abonnement.js avant de partir chez le prestataire, pour CETTE entreprise ; lu une fois.
    ouvertureDemandee: () => {
      try { const v = sessionStorage.getItem(ABONNEMENT_APRES); sessionStorage.removeItem(ABONNEMENT_APRES); return v === ent ? 'abonnement' : null; } catch { return null; }
    },
    // L'adresse du compte, que l'assistant propose comme adresse de l'entreprise (« Utiliser … »).
    courrielDuCompte: async () => String((await lireMoi()).email || ''),
    // Ce que les premiers pas lisent sur le serveur (lot onboarding ; plateforme/premiers-pas.js) : l'adresse vérifiée et
    // le code du téléphone (le compte), le mandat confié à un cabinet (l'entreprise ; un rôle qui ne le voit pas lit
    // « aucun »), et si l'entreprise ouverte est l'entreprise d'essai (ses premiers pas n'ont pas d'objet).
    etatDuDemarrage: async () => {
      const [moi, mandat] = await Promise.all([lireMoi(), appel('GET', '/mandat').catch(() => null)]);
      const c = (moi && moi.compte) || {};
      const m = mandat && mandat.mandat;
      const ici = (moi.entreprises || []).find((/** @type {any} */ e) => e.id === ent);
      return { compte: { adresseVerifiee: !!c.adresseVerifiee, courriel: !!c.courriel, codeActif: !!moi.code_methode, codeCourriel: !!c.codeCourriel, sms: !!c.sms }, mandat: m ? String(m.statut || '') : null,
        essai: !!(ici && ici.essai) };
    },
    // Quitter l'exemple : ta vraie entreprise s'ouvre (l'exemple reste dans l'entreprise d'essai, rien ne s'efface), la
    // visite demandée avec elle. Sans vraie entreprise encore, la page « Ta vraie entreprise » (EntrepriseNeuve.tsx) : sa
    // raison sociale et son matricule, le lien qui revient à l'exemple ; la visite part avec l'entreprise créée, jamais
    // avant (vu sur le serveur d'essai le 09/10/2026 : une petite fenêtre à un seul champ, par-dessus l'exemple).
    quitterExemple: async (/** @type {any} */ o) => {
      const visite = o && typeof o.visite === 'string' ? o.visite : '';
      const moi = await lireMoi();
      const vraie = moi.entreprises.find((/** @type {any} */ e) => !e.essai && !e.parCabinet);
      if (!vraie) {
        location.assign(`/?entreprise=exemple&retour=${encodeURIComponent(ent)}${visite ? `&visite=${encodeURIComponent(visite)}` : ''}`);
        return {};
      }
      if (visite) visiteApres(visite);
      ouvrirEntreprise(vraie.id);
      return {};
    },
    // Le compte a-t-il une vraie entreprise ? Lu à l'ouverture de l'exemple (`regarderLEssai`) : le bouton de son bandeau
    // dit alors « Quitter l'exemple », sinon « Créer ma vraie entreprise » ; null tant que ce n'est pas lu.
    aUneVraieEntreprise: () => vraieEntreprise,
  };

  // Le compte et ses entreprises (`GET /moi`), lu une fois pour les gestes d'un même instant : l'ouverture d'une
  // entreprise en demande plusieurs (l'entreprise d'essai, les premiers pas, le menu), et deux lectures à deux secondes
  // près disent la même chose.
  /** @type {{ le: number, lu: Promise<any> } | null} */
  let moiLu = null;
  const poserModules = (/** @type {any} */ l) => { const w = /** @type {any} */ (window); if (l) Object.assign(w, { __aVenir: l.aVenir || [], __beta: l.beta || [], __ferme: l.ferme || [], __pause: l.pause || [], __msgModules: l.messages || {} }); }; // (H20) gardé avec le poste : sans réseau, la caisse « à venir » s'ouvrait
  function lireMoi() {
    if (moiLu && Date.now() - moiLu.le < 2000) return moiLu.lu;
    const lu = appelCompte('GET', '/moi').then((/** @type {any} */ m) => { const ici = m && (m.entreprises || []).find((/** @type {any} */ e) => e.id === ent), l = (ici && ici.modules) || (m && m.compte) || {}; poserModules(l); if (poste.garde()) try { localStorage.setItem('skanfact.modules', JSON.stringify({ [String(ent)]: { aVenir: l.aVenir, beta: l.beta, ferme: l.ferme, pause: l.pause, messages: l.messages } })); } catch { /* sans mémoire */ } return m; });
    moiLu = { le: Date.now(), lu };
    // Un échec ne se garde pas : le geste suivant redemande.
    lu.catch(() => { if (moiLu && moiLu.lu === lu) moiLu = null; });
    return lu;
  }

  // Les appels du compte (hors entreprise) : la liste des entreprises, en créer une, se déconnecter.
  /** @param {string} methode @param {string} chemin @param {unknown} [corps] */
  async function appelCompte(methode, chemin, corps) {
    // En lecture pour le support : rien du compte de celui qui lit ne passe par ici.
    if (LECTURE) throw Object.assign(new Error(EN_LECTURE), { statut: 403, bouton: null, champ: null, lecture: true });
    /** @type {Record<string, string>} */
    const entetes = { authorization: `Bearer ${jeton}`, 'x-skanfact-code': (document.querySelector('meta[name="skanfact-code"]')?.getAttribute('content') || '').split(' ')[0]?.replace(/[^\w.-]/g, '') || '' }; // (1.388.76) la version de cet écran (base 0231)
    if (corps !== undefined) entetes['content-type'] = 'application/json';
    let r;
    try {
      r = await fetch(`/v1${chemin}`, { method: methode, headers: entetes, cache: 'no-store', ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    } catch (e) {
      poste.horsLigne();
      const x = new Error(motifReseau(methode), { cause: e });
      /** @type {any} */ (x).horsLigne = true;
      throw x;
    }
    poste.enLigne();
    /** @type {any} */
    const lu = lire(r, await r.text());
    if (r.status === 401) { await finDeSession(lu); throw new Error('Ta session est terminée : reconnecte-toi.'); }
    if (r.status === 403 && lu.bouton === 'compte.code.configurer') { location.replace('/'); throw new Error(lu.motif); }
    // Le bouton qui débloque voyage avec le refus (brique 123 : « session_de_caisse ») ; la case refusée aussi (Ton
    // compte, 0076).
    // `indisponible` : ce serveur n'a pas l'outil (le PDF, docs/pdf.md) ; l'écran prend un autre chemin.
    if (!r.ok) throw Object.assign(new Error(typeof lu.motif === 'string' ? lu.motif : 'Le serveur a rencontré une erreur : réessaie dans un instant.'), { bouton: typeof lu.bouton === 'string' ? lu.bouton : null, statut: r.status, champ: typeof lu.champ === 'string' ? lu.champ : null, indisponible: lu.indisponible === true });
    return lu;
  }

  // Le PDF fait par le serveur (docs/pdf.md). La v10 ouvrait ici la fenêtre d'impression du navigateur : le fichier
  // dépendait du navigateur, et un téléphone n'en faisait souvent rien. La page dessinée par l'écran part au serveur,
  // qui l'imprime comme l'application de bureau ; le PDF se télécharge sous son nom. Sans l'outil sur ce serveur, en
  // lecture pour le support, ou sans réseau, la fenêtre d'impression revient, comme avant.
  /** @param {string} html @param {string} nom */
  async function exportPdf(html, nom) {
    /** @type {any} */
    let lu;
    try { lu = await appelCompte('POST', '/pdf', { html, nom }); } catch (e) {
      const x = /** @type {any} */ (e);
      if (!(x && (x.indisponible || x.horsLigne || x.lecture))) throw e;
      return fenetreDImpression(html);
    }
    const octets = Uint8Array.from(atob(String(lu.pdf)), (c) => c.charCodeAt(0));
    const adresse = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = adresse;
    a.download = /** @type {any} */ (window).SkanCompta.nomDeFichier(lu.nom);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
    return a.download;
  }
  // « Exporter tous les PDF de la période » (1.93.0) : le bouton annonçait « Génération de N PDF… » et rien ne venait (la
  // v10 les rangeait dans un dossier de l'ordinateur). Chaque PDF est fait par le serveur, deux à la fois (sa file), et
  // tous se réunissent dans UN fichier .zip qui se télécharge : un navigateur demande avant d'enregistrer dix fichiers
  // d'un coup. Sans l'outil sur ce serveur, rien ne part : le refus le dit (pas cinquante fenêtres d'impression).
  /** (1.390.71) `piece` : un justificatif en ligne, lu tel quel. @param {{ name: string, html?: string, piece?: string }[]} fichiers @param {string} nom */
  async function exportPdfMany(fichiers, nom) {
    const liste = Array.isArray(fichiers) ? fichiers : [];
    /** @type {{ nom: string, octets: Uint8Array }[]} */ const faits = [];
    let suivant = 0;
    const ouvrier = async () => {
      while (suivant < liste.length) {
        const i = suivant++;
        const f = liste[i];
        if (!f) continue;
        /** @type {any} */ const lu = f.piece ? await appel('GET', `/pieces-jointes/${f.piece}`) : await appelCompte('POST', '/pdf', { html: f.html, nom: f.name });
        faits[i] = { nom: String(f.piece ? f.name : lu.nom), octets: Uint8Array.from(atob(String(f.piece ? lu.contenu : lu.pdf)), (c) => c.charCodeAt(0)) };
      }
    };
    await Promise.all([ouvrier(), ouvrier()]);
    return telecharger(`${nom}.zip`, zipSansCompression(faits));
  }
  // Un .zip « rangé sans compresser » (méthode 0) : un PDF est déjà compressé. Les noms en UTF-8 (bit 11), pour les
  // accents d'un nom de client ; la date de chaque fichier, l'heure de l'export.
  /** @param {{ nom: string, octets: Uint8Array }[]} fichiers */
  function zipSansCompression(fichiers) {
    const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    /** @param {Uint8Array} u */
    const crc32 = (u) => { let c = 0xffffffff; for (const o of u) c = (crcTable[(c ^ o) & 0xff] ?? 0) ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const d = new Date();
    const heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    // Chaque champ d'un en-tête : [son décalage, sa valeur, sa taille en octets (2 ou 4)], en petit-boutiste.
    /** @param {DataView} vue @param {Array<[number, number, number]>} champs */
    const ecrire = (vue, champs) => { for (const [o, v, t] of champs) { if (t === 4) vue.setUint32(o, v, true); else vue.setUint16(o, v, true); } };
    /** @type {Uint8Array[]} */ const morceaux = [];
    /** @type {Uint8Array[]} */ const annuaire = [];
    let decalage = 0;
    for (const f of fichiers) {
      const nom = new TextEncoder().encode(f.nom);
      const crc = crc32(f.octets);
      const tete = new DataView(new ArrayBuffer(30));
      ecrire(tete, [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, heure, 2], [12, jour, 2], [14, crc, 4], [18, f.octets.length, 4], [22, f.octets.length, 4], [26, nom.length, 2], [28, 0, 2]]);
      const ici = new DataView(new ArrayBuffer(46));
      ecrire(ici, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, heure, 2], [14, jour, 2], [16, crc, 4], [20, f.octets.length, 4], [24, f.octets.length, 4], [28, nom.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, decalage, 4]]);
      morceaux.push(new Uint8Array(tete.buffer), nom, f.octets);
      annuaire.push(new Uint8Array(ici.buffer), nom);
      decalage += 30 + nom.length + f.octets.length;
    }
    const tailleAnnuaire = annuaire.reduce((t, u) => t + u.length, 0);
    const fin = new DataView(new ArrayBuffer(22));
    ecrire(fin, [[0, 0x06054b50, 4], [8, fichiers.length, 2], [10, fichiers.length, 2], [12, tailleAnnuaire, 4], [16, decalage, 4]]);
    return new Blob(/** @type {BlobPart[]} */ ([...morceaux, ...annuaire, new Uint8Array(fin.buffer)]), { type: 'application/zip' });
  }
  // Le chemin de la v10 dans un navigateur (son repli `exportPdf`) : la page dans une fenêtre, et l'impression.
  /** @param {string} html */
  function fenetreDImpression(html) {
    const w = window.open('', '_blank');
    // (1.258.0) Une fenêtre bloquée par le navigateur ne faisait rien, sans un mot : le refus le dit maintenant.
    if (!w) throw new Error('Le PDF ne se fait pas sur ce serveur pour l\'instant, et ton navigateur a bloqué la fenêtre d\'impression : autorise les fenêtres de ce site, puis recommence.');
    w.document.write(html);
    w.document.close();
    w.print();
    return null;
  }
  // ── Ton compte (lot onboarding, 0076 ; compte.js, partagé avec le Cabinet) et tes appareils (brique 74) ──────
  /** @param {HTMLElement} el @param {{ modal: any, toast: (t: string, erreur?: boolean) => void }} v10 */
  async function dessinerCompte(el, v10) { const c = await /** @type {any} */ (window).SkanChargerCompte(el); return c && c.dessiner(el, { appel: appelCompte, modal: v10.modal, toast: v10.toast }); }
  /** @param {HTMLElement} el */
  async function dessinerAppareils(el) { const c = await /** @type {any} */ (window).SkanChargerCompte(el); return c && c.appareils(el, { appel: appelCompte }); }
  // ── L'abonnement (0082 ; abonnement.js, docs/abonnement.md) : son état, que la v10 relit avec sa licence (au
  // chargement, chaque heure, au retour au premier plan) ; sans réponse du serveur, le dernier connu. Rien ne se ferme sur
  // ce qu'on ne sait pas : avant toute réponse, la v10 ne voit qu'une licence « libre ».
  /** @type {any} */ let abonnement = null;
  // Vrai quand le serveur a répondu (l'état, ou le refus de le montrer) ; faux sans réponse : le dernier connu reste.
  async function lireAbonnement() {
    try { abonnement = await appel('GET', '/abonnement/etat'); return true; } catch (e) {
      if (/** @type {any} */ (e).statut !== 403) return false;
      abonnement = null;
      return true;
    }
  }
  // Au chargement, l'état se demande AVEC le dossier (`loadData`, docs/leger.md, S2) : la première lecture de la v10, juste
  // avant son premier dessin, reprend cette réponse au lieu de reposer la question un aller-retour plus tard. Une seule
  // fois, et fraîche (moins de quinze secondes : l'assistant d'une première ouverture peut durer) ; sans réponse, elle
  // redemande. Les lectures suivantes (chaque heure, au retour au premier plan) redemandent toujours.
  /** @type {{ le: number, lu: Promise<boolean> } | null} */ let abonnementAvance = null;
  function avancerAbonnement() { abonnementAvance = { le: Date.now(), lu: lireAbonnement() }; }
  async function abonnementPourLaV10() {
    const a = abonnementAvance;
    abonnementAvance = null;
    const lire = async () => { if (!(a && Date.now() - a.le < 15_000 && await a.lu)) await lireAbonnement(); }; if (!a) await lire(); else if (!poste.etat()?.hors) await poste.sansSilence(lire(), 8_000).catch(() => undefined); // (H20) le premier dessin l'attend : pas sur un réseau qui se tait
    return abonnement;
  }
  /** @param {HTMLElement} el */
  // (1.122.0) `plus.ecrire` : écrire au support dans SkanFact (une entreprise suspendue), que l'écran de la v10 fournit.
  /** @param {HTMLElement} el @param {{ ecrire?: (() => unknown) | null }} [plus] */
  function dessinerAbonnement(el, plus = {}) { return /** @type {any} */ (window).SkanAbonnement.dessiner(el, { appel, ecrire: plus.ecrire || null }); }
  // ── Le message de SkanFact à ses clients (0093 ; message.js, docs/console.md C28) : relu avec la licence de la v10 (au
  // chargement, chaque heure, au retour au premier plan), posé en haut de la page ouverte, puis de chaque page que le
  // routeur dessine. Sans réponse du serveur, le dernier connu reste.
  /** @type {{ id: string, sorte: string, texte: string } | null} */ let messageClients = null; const etatDuSite = (/** @type {boolean} */ x) => /** @type {any} */ (window).SkanMessage?.etat(x, lireMessageClients, messageClients);
  // Sa diffusion (0139, C63) : montré, puis caché, une fois chacun par visite ; le message et l'entreprise seuls (le chemin),
  // jamais la personne ni l'appareil. Le support qui lit en lecture seule ne compte pas : rien ne part.
  /** @type {Set<string>} */ const diffuses = new Set();
  /** @param {string} id @param {boolean} cache */
  function noterDiffusion(id, cache) {
    const cle = `${id}|${cache}`;
    if (diffuses.has(cle)) return;
    diffuses.add(cle);
    appel('POST', `/message/${encodeURIComponent(id)}/diffusion`, { cache }).catch(() => { diffuses.delete(cle); });
  }
  const suiviMessage = DU_SUPPORT ? null : { vu: (/** @type {string} */ id) => noterDiffusion(id, false), cache: (/** @type {string} */ id) => noterDiffusion(id, true) };
  /** @param {HTMLElement | null} view */
  function poserMessage(view) { if (view && /** @type {any} */ (window).SkanMessage) /** @type {any} */ (window).SkanMessage.poser(view, messageClients, suiviMessage); }
  async function lireMessageClients() {
    try { messageClients = (await appel('GET', '/message')).message ?? null; } catch { /* sans réponse : le dernier connu reste */ }
    poserMessage(document.getElementById('view'));
  }
  // ── L'équipe (lot équipe, 0079 ; equipe.js) : qui y travaille, les invitations qui attendent, et les gestes de qui la
  // gère. Les appels portent sur CETTE entreprise ; la base refuse à qui n'est ni propriétaire ni administrateur.
  /** @param {HTMLElement} el @param {{ modal: any, toast: (t: string, erreur?: boolean) => void, confirmDialog: any, nom?: string }} v10 */
  async function dessinerEquipe(el, v10) {
    const w = /** @type {any} */ (window); // (1.390.331, L16) equipe.js se charge à l'ouverture de l'onglet
    return (await w.SkanChargerCompte(el)) && ((await w.SkanChargerEquipe()) || (el.innerHTML = `<p class="small" role="alert">${w.SkanEcrans.pourquoi('« L\'équipe » ne s\'est pas chargée : vérifie la connexion, puis réessaie.')}</p>`, false)) && w.SkanEquipe.dessiner(el, { appel, modal: v10.modal, toast: v10.toast, confirmDialog: v10.confirmDialog, nom: v10.nom || '' });
  }
  // ── Toutes les données de l'entreprise (« Télécharger toutes mes données », 0080 ; docs/export-complet.md) : le
  // fichier complet, que le serveur fabrique au nom de la personne (le propriétaire, un administrateur). Il demande le
  // serveur : hors ligne, le refus le dit (04, « il doit contenir tout, pas ce que le poste a »).
  /** @param {number} octets */
  const poids = (octets) => (octets < 1024 * 1024
    ? `${Math.max(1, Math.round(octets / 1024))} Ko`
    : `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`);
  // La ligne qui dit le résultat a sa place réservée : elle ne pousse pas le panneau du dessous au moment du clic (10.12.0).
  /** @param {HTMLElement} el @param {{ ecrire?: (() => void) | null }} [o] */
  function dessinerExport(el, o) {
    el.innerHTML = `<p class="small muted mb">Un seul fichier qui contient tout ce que ton entreprise a sur SkanFact : ses pièces et leurs règlements, ses clients et fournisseurs, ses achats, sa caisse, sa paie, sa comptabilité, ses messages avec ton cabinet, son équipe et la trace de chaque geste. Aucun mot de passe ni aucune clé d'accès n'y figure.</p>
      <p class="small muted mb">Il est à toi : garde-le où tu veux. C'est un fichier texte ordinaire, que n'importe quel logiciel sait ouvrir. Le remettre en place, ou fermer l'entreprise et effacer ses données, se demande au support : l'équipe le fait pour toi, après avoir vérifié que la demande vient de toi. Chaque téléchargement est noté dans la trace de l'entreprise.</p>
      <div class="inline"><button type="button" class="btn" id="export-telecharger">Télécharger toutes les données</button>${o && o.ecrire ? '<button type="button" class="btn" id="export-support">Écrire au support</button>' : ''}</div>
      <p class="small mt" role="status" id="export-etat" style="min-height: 1.5em"></p>`;
    const bouton = /** @type {HTMLButtonElement} */ (el.querySelector('#export-telecharger'));
    const etat = /** @type {HTMLElement} */ (el.querySelector('#export-etat')), sup = /** @type {HTMLElement | null} */ (el.querySelector('#export-support')); if (sup && o && o.ecrire) sup.onclick = o.ecrire;
    bouton.onclick = async () => {
      bouton.disabled = true;
      bouton.textContent = 'Préparation du fichier…';
      etat.textContent = '';
      etat.removeAttribute('role');
      try {
        const r = /** @type {{ nom: string, contenu: string, octets: number }} */ (await appel('GET', '/export'));
        const url = URL.createObjectURL(new Blob([r.contenu], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = /** @type {any} */ (window).SkanCompta.nomDeFichier(r.nom);
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        etat.setAttribute('role', 'status');
        etat.textContent = `Téléchargé : ${r.nom} (${poids(r.octets)}).`;
      } catch (x) {
        etat.setAttribute('role', 'alert');
        etat.textContent = x instanceof Error ? x.message : String(x);
      } finally {
        bouton.disabled = false;
        bouton.textContent = 'Télécharger toutes les données';
      }
    };
  }
  // ── Les sauvegardes, vues de l'entreprise (lot Fonctions 3, 0161 ; docs/sauvegardes-ecran.md) : ce que la veille a vu
  // des copies, dit tel quel (une copie échouée, une copie hors de la machine pas encore en place, une surveillance
  // muette se disent), les remises faites, et « Demander de revenir en arrière… » : une demande au support, jamais un clic
  // qui efface (06 § 4.4 : l'équipe fait d'abord l'essai, et te dit ce qui disparaîtrait).
  /** @param {HTMLElement} el @param {{ modal: any, toast: (t: string, erreur?: boolean) => void }} v10 */
  async function dessinerSauvegardes(el, v10) {
    /** @type {any} */ let s; /** @type {any} */ let SV;
    try { [s, SV] = await Promise.all([appel('GET', '/sauvegardes'), /** @type {any} */ (window).SkanChargerSauvegardes()]); } catch (x) { el.innerHTML = `<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`; return; }
    // (1.333.0) Ce que la veille a vu se dit par le module partagé avec le Cabinet (plateforme/sauvegardes.js) : les mêmes
    // copies, les mêmes phrases. (1.390.391, L22) Il se charge avec ce panneau, plus avec la page.
    el.innerHTML = `${SV.etat(s)}
      ${s.remises.length ? `<p class="small mt"><b>Retours en arrière faits</b></p><ul class="small" id="sv-remises">${s.remises.map((/** @type {any} */ r) => `<li>Le ${esc(SV.quand(r.le))}${r.minute ? `, revenue au ${esc(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.minute) ? `${SV.date(r.minute.slice(0, 10))} à ${r.minute.slice(11)}` : r.minute)}` : ''} : ${esc(r.motif || '')}</li>`).join('')}</ul>` : ''}
      <div class="inline mt"><button type="button" class="btn" id="sv-revenir">Demander de revenir en arrière…</button></div>`;
    /** @type {HTMLButtonElement} */ (el.querySelector('#sv-revenir')).onclick = () => demanderDeRevenir(v10, s);
  }
  /** @param {{ modal: any, toast: (t: string, erreur?: boolean) => void }} v10 @param {any} s */
  function demanderDeRevenir(v10, s) {
    v10.modal(`<h2>Revenir en arrière</h2>
      <p class="small">Tout ce qui a été fait dans l'entreprise <b>après</b> cette minute disparaîtrait : pièces, règlements, saisies. Les autres entreprises ne bougent pas.</p>
      <p class="small muted">Rien ne change maintenant : ta demande part au support. L'équipe SkanFact fait d'abord un essai, qui ne change rien et nomme les pièces numérotées qui disparaîtraient, puis te le dit avant de faire quoi que ce soit. On revient à une minute des ${esc(s.garde.jours)} derniers jours, à l'heure de Tunis.</p>
      <form class="cpt-form" novalidate>
        <div class="inline"><label class="field">Le jour<input type="date" id="sv-jour" required></label>
        <label class="field">À l'heure (Tunis)<input type="text" id="sv-heure" inputmode="numeric" placeholder="09:15" maxlength="5" autocomplete="off"></label></div>
        <label class="field">Pourquoi<textarea id="sv-motif" rows="3" placeholder="Une importation a écrasé mes prix ce matin…"></textarea></label>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="submit" class="btn btn-primary" id="sv-envoyer">Envoyer la demande</button></div>
        <p class="small cpt-alerte" role="alert"></p>
      </form>`, (/** @type {HTMLElement} */ racine, /** @type {() => void} */ fermer) => {
      const champ = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (racine.querySelector(id));
      const alerte = /** @type {HTMLElement} */ (racine.querySelector('[role=alert]'));
      champ('#sv-jour').focus();
      /** @type {HTMLFormElement} */ (racine.querySelector('form')).onsubmit = async (e) => {
        e.preventDefault();
        alerte.textContent = '';
        // L'heure en 24 heures, tapée « 9:15 », « 9h15 » ou « 0915 » ; le champ du navigateur parlait la langue de
        // l'ordinateur (« --:-- -- », matin et soir).
        const lue = /^(\d{1,2})\s*[:hH.]?\s*(\d{2})$/.exec(champ('#sv-heure').value.trim());
        const heure = lue && Number(lue[1]) < 24 && Number(lue[2]) < 60 ? `${String(lue[1]).padStart(2, '0')}:${lue[2]}` : '';
        const jour = champ('#sv-jour').value, motif = champ('#sv-motif').value.trim();
        const manque = !jour ? '#sv-jour' : !heure ? '#sv-heure' : motif.length < 3 ? '#sv-motif' : '';
        if (manque) { alerte.textContent = manque === '#sv-motif' ? 'Dis pourquoi revenir en arrière : l\'équipe en a besoin pour faire l\'essai.' : manque === '#sv-heure' ? 'L\'heure s\'écrit en 24 heures, comme 09:15 ou 17:40.' : 'Écris le jour où revenir, comme 20/10/2026.'; champ(manque).focus(); return; }
        const bouton = /** @type {HTMLButtonElement} */ (racine.querySelector('#sv-envoyer'));
        bouton.disabled = true;
        try {
          await appel('POST', '/sauvegardes/revenir', { minute: `${jour} ${heure}`, motif });
          fermer();
          v10.toast('Demande envoyée au support : tu la suis dans « Tes demandes au support ». Rien n\'a changé.');
        } catch (x) {
          alerte.textContent = x instanceof Error ? x.message : String(x);
          const c = /** @type {any} */ (x).champ;
          if (c === 'minute') champ('#sv-jour').focus(); else if (c === 'motif') champ('#sv-motif').focus();
        } finally { bouton.disabled = false; }
      };
    });
  }
  // ── Services connectés (brique 134 ; docs/boutique.md, B0) : les services qui agissent pour l'entreprise avec une
  // clé de l'API (une boutique SkanEcom reliée, un outil branché), ce qu'ils peuvent faire, et « Couper l'accès ».
  // Une clé coupée ou expirée ne se montre plus : elle ne peut plus rien.
  /** @param {HTMLElement} el */
  async function dessinerServices(el) {
    /** @type {any[]} */ let cles;
    if (!responsable || DU_SUPPORT) { el.innerHTML = ''; return; } try { cles = (await appel('GET', '/cles-api')).cles; } catch (x) { el.innerHTML = `<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`; return; }
    const actives = cles.filter((k) => !k.revoquee_le && Date.parse(k.expire_le) > Date.now());
    el.innerHTML = `<p class="small muted mb">Les services qui agissent pour ton entreprise : une boutique SkanEcom que tu as reliée, un outil que tu as branché. Couper l'accès l'arrête tout de suite : le service ne peut plus rien faire ici, et ce qu'il a déjà fait reste (factures, paiements).</p>
      ${actives.length ? `<table class="list compact" id="services-liste"><tbody>${actives.map((k) => `<tr><td><strong>${esc(k.nom)}</strong>
        <div class="small">Peut : ${esc(k.peut.join(' ; '))}.</div>
        <div class="small muted">Relié le ${esc(jourATunis(k.cree_le))}, jusqu'au ${esc(jourATunis(k.expire_le))}${k.derniere_utilisation ? ` ; dernière action le ${esc(quand(k.derniere_utilisation))}` : ' ; aucune action encore'}.</div></td>
        <td class="r"><button type="button" class="btn btn-sm" data-couper="${esc(k.id)}">Couper l'accès…</button></td></tr>`).join('')}</tbody></table>`
      : '<p id="services-aucun">Aucun logiciel extérieur (une boutique en ligne, un partenaire) n\'est relié à ton entreprise.</p>'}
      <p class="small" role="alert"></p>`;
    /** @param {unknown} x */
    const dire = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    el.querySelectorAll('[data-couper]').forEach((b) => {
      const bouton = /** @type {HTMLElement} */ (b);
      bouton.onclick = async () => {
        const k = actives.find((x) => x.id === bouton.dataset.couper);
        // Couper se demande d'abord : le service s'arrête tout de suite.
        if (!bouton.dataset.confirme) {
          bouton.dataset.confirme = '1';
          bouton.textContent = 'Oui, couper l\'accès';
          dire(`« ${k ? k.nom : ''} » ne pourra plus rien faire pour ton entreprise. Pour le relier de nouveau, il faudra le reconnecter depuis le service.`);
          return;
        }
        bouton.setAttribute('disabled', '');
        try {
          await appel('DELETE', `/cles-api/${encodeURIComponent(String(bouton.dataset.couper))}`);
          await dessinerServices(el);
          dire(`« ${k ? k.nom : ''} » n'a plus accès à ton entreprise.`);
        } catch (x) { bouton.removeAttribute('disabled'); dire(x); }
      };
    });
  }
  // ── Le paiement en ligne (brique 78 ; docs/paiement-en-ligne.md) ────────────────────────────────
  // Brancher le compte Konnect de l'entreprise : son portefeuille, et la clé de son API (écrite ici,
  // scellée par le serveur, jamais relue : seules ses dernières lettres se montrent). Le dernier refus de
  // Konnect, et les derniers paiements demandés par les clients.
  /** @type {Record<string, string>} */
  const ETATS_PAIEMENT = { initie: 'En attente', encaisse: 'Reçu', echoue: 'Pas enregistré' };
  /** @param {string} texte @param {string} devise */
  const somme = (texte, devise) => /** @type {any} */ (window).SkanCore.money(Number(texte), devise === 'TND' ? 'DT' : devise);
  /** @param {HTMLElement} el */
  async function dessinerPaiement(el) {
    /** @type {any} */ let lu;
    try { lu = await appel('GET', '/paiement-en-ligne'); } catch (x) { el.innerHTML = `<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`; return; }
    const b = lu.branche;
    el.innerHTML = `<p class="small muted mb">Tes clients paient leurs factures en ligne, par carte ou par portefeuille, depuis le lien que tu leur donnes (« Lien pour le client… » sur une facture). L'argent va directement sur ton compte Konnect : SkanFact ne le touche jamais. Chaque paiement confirmé par Konnect s'ajoute tout seul à sa facture, sur le compte « Konnect — paiement en ligne ».</p>
      ${b ? `<p id="pl-etat"><strong>Branché</strong> le ${esc(quand(b.poseLe))}${b.posePar ? ` par ${esc(b.posePar)}` : ''} : portefeuille ${esc(b.portefeuille)}, clé qui finit par « ${esc(b.cleFin)} ».</p>
        ${b.dernierRefus ? `<p class="small" id="pl-refus">Dernier refus de Konnect, le ${esc(quand(b.dernierRefusLe))} : ${esc(b.dernierRefus)}. Vérifie ton portefeuille et ta clé.</p>` : ''}
        <p><button type="button" class="btn btn-sm" id="pl-changer">Changer la clé…</button> <button type="button" class="btn btn-sm" id="pl-arreter">Arrêter le paiement en ligne…</button></p>`
      : '<p id="pl-etat">Pas branché : tes clients ne voient pas « Payer en ligne ».</p>'}
      <div id="pl-form" ${b ? 'hidden' : ''}>
        <label class="field">Identifiant de ton portefeuille Konnect<input data-champ="portefeuille" autocomplete="off" value="${esc(b ? b.portefeuille : '')}"></label>
        <label class="field">Clé de l'API Konnect<input data-champ="cle" type="password" autocomplete="new-password" data-lpignore="true" data-1p-ignore></label>
        <p class="small muted">Tu les trouves dans ton espace Konnect. La clé ne se relit plus ici, jamais : seules ses dernières lettres s'affichent.</p>
        <button type="button" class="btn btn-primary" id="pl-brancher">Brancher</button>
      </div>
      <p class="small" role="alert"></p>
      ${lu.demandes.length ? `<h4 class="small">Derniers paiements demandés</h4><table class="list compact" id="pl-demandes"><tbody>${lu.demandes.map((/** @type {any} */ d) => `<tr>
        <td>${esc(quand(d.demandeLe))}</td><td>${esc(d.numero)}</td><td class="r">${esc(somme(d.montant, d.devise))}</td>
        <td>${esc(ETATS_PAIEMENT[d.statut] || d.statut)}${d.encaisseLe ? ` le ${esc(quand(d.encaisseLe))}` : ''}${d.motif ? `<div class="small muted">${esc(d.motif)}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}`;
    /** @param {unknown} x */
    const dire = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    // (maquette du 14/12/2026) Le panneau vit HORS du formulaire des Paramètres, qui ramasse chaque champ nommé dans la
    // fiche de l'entreprise (le dossier que toute l'équipe lit) : ses frappes ne proposent pas « Enregistrer » les
    // Paramètres, et ses champs n'ont pas de nom. La clé ne part que vers le serveur, qui la scelle.
    const form = /** @type {HTMLElement} */ (el.querySelector('#pl-form'));
    const champ = (/** @type {string} */ nom) => /** @type {HTMLInputElement} */ (form.querySelector(`[data-champ=${nom}]`));
    const bouton = /** @type {HTMLElement} */ (form.querySelector('#pl-brancher'));
    bouton.onclick = async () => {
      const v = { portefeuille: champ('portefeuille').value.trim(), cle: champ('cle').value.trim() };
      // Un refus dit ce qui manque, et montre le champ.
      const vide = !v.portefeuille ? 'portefeuille' : !v.cle ? 'cle' : '';
      if (vide) { dire(vide === 'cle' ? 'Colle la clé de l\'API Konnect.' : 'Donne l\'identifiant de ton portefeuille Konnect.'); champ(vide).focus(); return; }
      bouton.setAttribute('disabled', '');
      try { await appel('PUT', '/paiement-en-ligne', v); await dessinerPaiement(el); dire('Branché : tes clients voient « Payer en ligne » sur les factures qu\'ils doivent encore.'); } catch (x) { bouton.removeAttribute('disabled'); dire(x); }
    };
    const changer = el.querySelector('#pl-changer');
    if (changer) /** @type {HTMLElement} */ (changer).onclick = () => { form.hidden = false; champ('cle').focus(); };
    const arreter = /** @type {HTMLElement | null} */ (el.querySelector('#pl-arreter'));
    if (arreter) arreter.onclick = async () => {
      // Arrêter se demande d'abord : les clients ne pourront plus payer en ligne.
      if (!arreter.dataset.confirme) {
        arreter.dataset.confirme = '1';
        arreter.textContent = 'Oui, arrêter le paiement en ligne';
        dire('Tes clients ne verront plus « Payer en ligne ». Les paiements déjà reçus restent sur leurs factures.');
        return;
      }
      arreter.setAttribute('disabled', '');
      try { await appel('DELETE', '/paiement-en-ligne'); await dessinerPaiement(el); } catch (x) { arreter.removeAttribute('disabled'); dire(x); }
    };
  }

  // ── L'espace client (brique 77 ; docs/espace-client.md) ────────────────────────────────────────
  // « Lien pour le client… » sur une pièce émise ou un devis envoyé : les liens déjà donnés (vus ? « Retirer ») ; en créer un
  // vers cette pièce (ou vers tout son compte), à copier dans un message. Le serveur ne garde que
  // l'empreinte d'un lien : il se montre une fois, à sa création.
  // (1.155.9, Skander : « on va améliorer ça aussi ») La fenêtre dans la charte : le choix entre cette pièce et tout son
  // compte, en deux cartes ; le lien créé dans sa carte, « Copier » qui dit « Copié » ; les liens déjà donnés avec leur
  // état en pastille ; « Retirer » demande une seconde fois (un lien retiré ne s'ouvre plus chez le client).
  /** @param {any} doc @param {any} modal */
  function lienClient(doc, modal) {
    const numero = doc.number ? esc(doc.number) : 'cette pièce';
    const seule = doc.type === 'devis' ? 'ce devis seul' : doc.type === 'avoir' ? 'cet avoir seul' : 'cette facture seule';
    modal(`<div class="lc">
      <h2>Lien pour le client</h2>
      <p class="lc-sous">Ton client l'ouvre sans rien installer ni mot de passe. Il lit, il ne change rien. Qui a le lien voit ce qu'il montre : donne-le à lui seul.</p>
      <div class="lc-choix" role="radiogroup" aria-label="Ce que le lien montre">
        <button type="button" class="lc-carte on" role="radio" aria-checked="true" data-quoi="piece"><b>${numero}</b><span>${seule}${doc.type === 'devis' ? '' : ', et ce qu\'il en doit'}</span></button>
        <button type="button" class="lc-carte" role="radio" aria-checked="false" data-quoi="compte"><b>Tout son compte</b><span>toutes ses pièces, et ce qu'il doit</span></button>
      </div>
      <div id="lc-lien" class="lc-lien"><button type="button" class="btn btn-primary" id="lc-creer">Créer le lien</button><span class="lc-note">Un lien se crée à ta demande, jamais en ouvrant cette fenêtre.</span></div>
      <p class="lc-dire" role="alert" hidden></p>
      <h3 class="lc-titre">Liens déjà donnés</h3><div id="lc-liste" class="lc-liste"></div>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button></div></div>`, (/** @type {HTMLElement} */ root) => {
      const $r = (/** @type {string} */ q) => /** @type {HTMLElement} */ (root.querySelector(q));
      // Une erreur se dit en rouge ; un conseil (« Sélectionné : copie-le ») en gris.
      const dire = (/** @type {unknown} */ x, conseil = false) => { const d = $r('.lc-dire'); d.hidden = false; d.classList.toggle('conseil', conseil); d.textContent = x instanceof Error ? x.message : String(x); };
      let compte = false;
      root.querySelectorAll('[data-quoi]').forEach((b) => {
        /** @type {HTMLElement} */ (b).onclick = () => {
          compte = /** @type {HTMLElement} */ (b).dataset.quoi === 'compte';
          root.querySelectorAll('[data-quoi]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
          // Changer de choix après avoir créé un lien en propose un autre : l'ancien reste dans la liste.
          if (!$r('#lc-creer')) dessinerCreer();
        };
      });
      const dessinerCreer = () => {
        $r('#lc-lien').innerHTML = '<button type="button" class="btn btn-primary" id="lc-creer">Créer le lien</button><span class="lc-note">Un lien se crée à ta demande, jamais en ouvrant cette fenêtre.</span>';
        $r('#lc-creer').onclick = () => { void creer(); };
      };
      const liste = async () => {
        try {
          const r = await appel('GET', `/espace/liens?client=${encodeURIComponent(doc.clientId)}`);
          const miens = r.liens.filter((/** @type {any} */ l) => l.piece === doc.id || l.piece === null);
          $r('#lc-liste').innerHTML = miens.length ? miens.map((/** @type {any} */ l) => {
            const etat = l.retireLe ? `<span class="badge annulée">retiré le ${esc(quand(l.retireLe))}</span>`
              : l.vuLe ? `<span class="badge b-paid">vu le ${esc(quand(l.vuLe))}${l.vues > 1 ? ` · ${l.vues} fois` : ''}</span>`
              : '<span class="badge b-due">pas encore ouvert</span>';
            return `<div class="lc-l${l.retireLe ? ' retire' : ''}"><div class="lc-l-t"><b>${l.piece ? numero : 'Son compte'}</b><small>${CANAUX[l.canal] || 'donné'} le ${esc(quand(l.creeLe))}${l.creePar ? ` par ${esc(l.creePar)}` : ''}</small></div>
              ${etat}${l.retireLe ? '' : `<button type="button" class="btn btn-sm" data-retirer="${esc(l.id)}">Retirer</button>`}</div>`;
          }).join('') : '<p class="lc-vide">Aucun lien donné pour l\'instant.</p>';
          root.querySelectorAll('[data-retirer]').forEach((b) => {
            const bouton = /** @type {HTMLElement} */ (b);
            /** @type {ReturnType<typeof setTimeout> | undefined} */ let attente;
            bouton.onclick = async () => {
              // Le premier clic demande, le second retire : le client qui a ce lien ne pourra plus l'ouvrir.
              if (!bouton.classList.contains('confirmer')) {
                bouton.classList.add('confirmer', 'btn-danger'); bouton.textContent = 'Oui, le retirer';
                attente = setTimeout(() => { bouton.classList.remove('confirmer', 'btn-danger'); bouton.textContent = 'Retirer'; }, 4000);
                return;
              }
              clearTimeout(attente);
              try { await appel('DELETE', `/espace/liens/${encodeURIComponent(String(bouton.dataset.retirer))}`); await liste(); } catch (x) { dire(x); }
            };
          });
        } catch (x) { dire(x); }
      };
      const creer = async () => {
        try {
          const r = await appel('POST', '/espace/liens', compte ? { client: doc.clientId } : { client: doc.clientId, piece: doc.id }), inst = /** @type {any} */ (window).SkanInstaller, envoi = !!inst?.peutEnvoyer();
          const adresse = `${location.origin}${r.adresse}`;
          $r('#lc-lien').innerHTML = `<div class="lc-pret"><label class="lc-l-titre" for="lc-adresse">${compte ? 'Le lien de son compte' : `Le lien de ${numero}`}</label>
            <div class="lc-champ"><input type="text" readonly id="lc-adresse" value="${esc(adresse)}"><button type="button" class="btn${envoi ? '' : ' btn-primary'}" id="lc-copier">Copier</button></div>${envoi ? '<button type="button" class="btn btn-primary lc-envoyer" id="lc-envoyer">Envoyer…</button>' : ''}
            <a class="lc-voir" id="lc-voir" href="${esc(adresse)}" target="_blank" rel="noopener noreferrer">Voir ce que voit le client ↗</a></div>`;
          const champ = /** @type {HTMLInputElement} */ ($r('#lc-adresse'));
          champ.onfocus = () => champ.select(); $r('#lc-envoyer')?.addEventListener('click', () => { void inst.envoyerLien(compte ? 'Ton compte' : doc.number || 'Ta pièce', adresse); });
          $r('#lc-copier').onclick = async () => {
            const b = $r('#lc-copier');
            try { await navigator.clipboard.writeText(adresse); b.textContent = 'Copié ✓'; setTimeout(() => { b.textContent = 'Copier'; }, 2000); } catch { champ.select(); dire('Sélectionné : copie-le (Ctrl+C), puis colle-le dans ton message.', true); }
          };
          await liste();
        } catch (x) { dire(x); }
      };
      $r('#lc-creer').onclick = () => { void creer(); };
      void liste();
    });
  }

  // ── Les envois (brique 79 ; docs/espace-client.md, E7) ─────────────────────────────────────────
  // Un navigateur ne joint pas de fichier à un e-mail ni à un WhatsApp : une facture ou un avoir émis part
  // avec son LIEN, créé à l'envoi (d'un geste : le bouton qui ouvre le message), qui note par où il part.
  // Sa phrase se place avant la formule de politesse, dans la langue du message, et ne propose de régler
  // en ligne que si le serveur dit que cette facture se règle en ligne.
  /** @type {Record<string, string>} */
  const CANAUX = { email: 'envoyé par e-mail', whatsapp: 'envoyé par WhatsApp' };
  /** @type {Window | null} */ let fenetreWhatsApp = null;
  // La lecture d'une facture d'achat (brique 84) : ce que le serveur dit de sa lecture (demandé une fois),
  // et les fichiers choisis, le temps de les envoyer.
  /** @type {Promise<any> | null} */ let etatLecture = null;
  /** @type {Map<string, File>} */ const fichiersALire = new Map();
  let lecturesChoisies = 0;
  const LECTURE_MAX = 10 * 1048576;
  // (1.390.329) Skander : « on doit pouvoir lire tous les formats ; on convertit nous-mêmes, surtout pour la taille ». Un HEIC,
  // un TIFF, un BMP… devient un JPEG, une photo ou un PDF de plus de 10 Mo un fichier allégé, ICI, avant tout envoi ; une
  // archive ZIP s'ouvre (plateforme/convertir.js, chargé au premier fichier qui en a besoin). Au-delà de 300 Mo, rien.
  const ENTREE_MAX = 300 * 1048576, ACCEPTE = 'image/*,application/pdf,.heic,.heif,.tif,.tiff,.pdf';
  const tropGros = (/** @type {File} */ f) => { if (f.size > ENTREE_MAX) throw new Error(`« ${f.name} » fait ${Math.round(f.size / 1048576)} Mo : au-delà de 300 Mo, il ne se lit pas.`); return f; };
  /** @type {Promise<any> | null} */ let convertisseur = null;
  const outilsConvertir = () => /** @type {Promise<any>} */ (convertisseur ??= /** @type {any} */ (window).SkanEcrans.charger('../plateforme/convertir.js').then((/** @type {boolean} */ ok) => {
    if (ok) return /** @type {any} */ (window).SkanConvertir;
    convertisseur = null; throw new Error(/** @type {any} */ (window).SkanEcrans.pourquoi('La conversion du fichier n\'a pas pu se charger : vérifie ta connexion, puis réessaie.')); }));
  /** @param {File} f @returns {Promise<File>} */
  const enStandard = async (f) => (/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type || '') && f.size <= LECTURE_MAX ? f : (await outilsConvertir()).convertir(f, LECTURE_MAX));
  // La copie convertie remplace l'originale pour la suite : l'aperçu pendant qu'on vérifie, la pièce jointe.
  const standard = async (/** @type {string} */ chemin) => { const f = fichiersALire.get(chemin), s = f && await enStandard(f); if (s && s !== f) fichiersALire.set(chemin, s); return s; };
  // (27/10/2026) La copie que lit l'IA, réduite (l'API refuse une image de plus de 5 Mo ou de 8 000 points) : plateforme/convertir.js.
  /** @param {File} f @returns {Promise<Blob>} */
  const allegerPourIA = async (f) => (/^image\/(jpeg|png|webp)$/.test(f.type || '') ? (await outilsConvertir()).alleger(f) : f);
  // « Veuillez trouver ci-joint notre facture » : rien n'est joint. La phrase des modèles devient « Voici ».
  /** @param {string} texte */
  function sansPieceJointe(texte) {
    return String(texte || '').replace(/Veuillez trouver ci-joint /g, 'Voici ').replace(/Vous trouverez ci-joint /g, 'Voici ')
      .replace(/Please find attached /g, 'Here is ');
  }
  // Décocher le lien rend au message sa phrase d'origine (et le recocher la retire), tant qu'il n'a pas
  // été retouché : un texte que la personne a écrit ne se réécrit jamais.
  /** @param {HTMLElement} root @param {string} avec @param {string} sans */
  function lienBascule(root, avec, sans) {
    const c = /** @type {HTMLInputElement | null} */ (root.querySelector('input[name=lien]'));
    const ta = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('textarea[name=body]'));
    if (!c || !ta || avec === sans) return;
    c.addEventListener('change', () => {
      if (!c.checked && ta.value === avec) ta.value = sans;
      else if (c.checked && ta.value === sans) ta.value = avec;
    });
  }
  /** @param {any} doc @param {'email' | 'whatsapp'} canal @param {string} texte @param {boolean} en @param {boolean} liberal */
  async function ajouterLien(doc, canal, texte, en, liberal) {
    // WhatsApp s'ouvre dans un nouvel onglet : il s'ouvre ICI, encore dans le geste (après l'attente du
    // serveur, un navigateur bloquerait la fenêtre), et reçoit son adresse ensuite (`ouvrirWhatsApp`).
    if (canal === 'whatsapp') fenetreWhatsApp = window.open('', '_blank');
    try {
      if (enCours) await enCours;   // (1.390.391) le lien garde l'empreinte du devis : l'enregistrement parti finit d'abord
      const r = await appel('POST', '/espace/liens', { client: doc.clientId, piece: doc.id, canal });
      const adresse = `${location.origin}${r.adresse}`;
      const avoir = doc.type === 'avoir';
      // Un devis aussi part avec son lien (le devis par son lien, 06/10/2026) ; il ne se règle pas en ligne.
      const devis = doc.type === 'devis';
      const piece = en ? (devis ? 'the quote' : avoir ? 'the credit note' : liberal ? 'the fee note' : 'the invoice')
        : (devis ? 'le devis' : avoir ? 'l\'avoir' : liberal ? 'la note d\'honoraires' : 'la facture');
      const phrase = en ? `${r.payable ? `To view and pay ${piece} online` : `To view ${piece} online`}: ${adresse}`
        : `${r.payable ? `Pour voir ${piece} et la régler en ligne` : `Pour voir ${piece} en ligne`} : ${adresse}`;
      // Avant la formule de politesse (le dernier paragraphe : « Cordialement,\n<société> »).
      const t = String(texte || '').replace(/\s+$/, '');
      const i = t.lastIndexOf('\n\n');
      return i > 0 ? `${t.slice(0, i)}\n\n${phrase}${t.slice(i)}` : `${t}\n\n${phrase}`;
    } catch (x) {
      if (fenetreWhatsApp) { fenetreWhatsApp.close(); fenetreWhatsApp = null; }
      throw x;
    }
  }

  // ── La facture électronique (brique 80 ; docs/facture-electronique.md) ──────────────────────────
  // Le fichier TEIF qu'a écrit le serveur à l'émission (celui qui sera signé et envoyé) ; null si la pièce
  // n'en a pas (émise avant, ou d'une entreprise non soumise dont la fiche ne le permettait pas).
  /** @param {any} doc @returns {Promise<{ nom: string, xml: string, signe: boolean, titulaire: string | null, signeLe: string | null } | null>} */
  async function teifDuServeur(doc) {
    try { return await appel('GET', `/dossier-v10/${encodeURIComponent(doc.id)}/teif`); }
    catch (x) { if (/** @type {any} */ (x).statut === 404) return null; throw x; }
  }

  // ── La signature DigiGo (brique 81 ; docs/facture-electronique.md) ────────────────────────────────
  // Qui signe pour l'entreprise : l'identifiant DigiGo (TunTrust) de son signataire, posé par le
  // propriétaire ou un administrateur. Le panneau vit DANS le formulaire des Paramètres : champs sans nom,
  // frappes qui ne remontent pas (comme le paiement en ligne).
  // Venu du refus « Personne n'est désigné » : le curseur attend dans la case de l'identifiant.
  let amenerSignataire = false;
  /** @param {HTMLElement} el */
  async function dessinerSignataire(el) {
    /** @type {any} */ let lu;
    try { lu = await appel('GET', '/efacture/signataire'); } catch (x) { el.innerHTML = `<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`; return; }
    const s = lu.signataire; signaturePrete = !!(lu.branche && s);
    el.innerHTML = `<h4 class="small mt">Qui signe les pièces (DigiGo)</h4>
      <p id="sg-etat">${s ? `Le signataire est <strong>${esc(s.identifiant)}</strong>, désigné le ${esc(quand(s.poseLe))}${s.posePar ? ` par ${esc(s.posePar)}` : ''}.`
        : 'Personne n\'est désigné : les pièces ne peuvent pas encore être signées.'}</p>
      ${lu.branche ? '' : '<p class="small" id="sg-debranche">La signature DigiGo n\'est pas encore branchée sur ce serveur : tu peux déjà désigner le signataire.</p>'}
      <div id="sg-form" ${s ? 'hidden' : ''}>
        <label class="field">Identifiant DigiGo du signataire<input data-champ="identifiant" autocomplete="off" value="${esc(s ? s.identifiant : '')}"></label>
        <p class="small muted">Celui de son compte DigiGo, chez TunTrust. À chaque signature, un code part sur SON téléphone : c'est lui qui le donne, et rien ne se signe sans lui.</p>
        <button type="button" class="btn btn-primary" id="sg-poser">Enregistrer le signataire</button>
      </div>
      ${s ? '<p><button type="button" class="btn btn-sm" id="sg-changer">Changer le signataire…</button></p>' : ''}
      <p class="small" role="alert"></p>`;
    /** @param {unknown} x */
    const dire = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    for (const t of ['input', 'change']) el.addEventListener(t, (ev) => ev.stopPropagation());
    const champ = /** @type {HTMLInputElement} */ (el.querySelector('[data-champ=identifiant]'));
    const poser = /** @type {HTMLElement} */ (el.querySelector('#sg-poser'));
    poser.onclick = async () => {
      const identifiant = champ.value.trim();
      // Un refus dit ce qui manque, et montre le champ.
      if (identifiant.length < 4) { dire('Donne l\'identifiant DigiGo du signataire (celui de son compte chez TunTrust).'); champ.focus(); return; }
      poser.setAttribute('disabled', '');
      try { await appel('PUT', '/efacture/signataire', { identifiant }); await dessinerSignataire(el); dire('Enregistré : les pièces émises se signent avec « Signer (DigiGo)… », dans leur menu « Plus ».'); } catch (x) { poser.removeAttribute('disabled'); dire(x); }
    };
    const changer = /** @type {HTMLElement | null} */ (el.querySelector('#sg-changer'));
    if (changer) changer.onclick = () => { /** @type {HTMLElement} */ (el.querySelector('#sg-form')).hidden = false; champ.focus(); champ.select(); };
    if (amenerSignataire) { amenerSignataire = false; if (!s) champ.focus({ preventScroll: true }); }
  }

  // « Signer (DigiGo)… » sur une pièce émise : le fichier El Fatoora que le serveur a écrit à l'émission part
  // à DigiGo ; un code arrive sur le téléphone du signataire, et ce code tapé signe le fichier. Le code se
  // demande d'un geste (jamais en ouvrant la fenêtre : un SMS partirait à chaque fois).
  /** @param {any} doc @param {any} modal @param {() => void} telecharger */
  function signerPiece(doc, modal, telecharger) { signerPieces([doc], modal, telecharger, () => {}); }
  // Plusieurs pièces d'un coup (brique 140) : un seul code pour toutes.
  /** @param {{ id: string, number: string }[]} docs @param {any} modal @param {(() => void) | null} telecharger @param {() => void} apres */
  function signerPieces(docs, modal, telecharger, apres) {
    // (Jamais vide : une pièce, ou celles qui attendent.)
    const doc = /** @type {{ id: string, number: string }} */ (docs[0]);
    const une = docs.length === 1;
    modal(`<h2>${une ? `Signer ${esc(doc.number)} avec DigiGo` : `Signer ${docs.length} pièces avec DigiGo`}</h2>
      <p class="small">${une ? 'Le fichier El Fatoora de cette pièce, écrit par SkanFact à l\'émission, est signé' : `Les fichiers El Fatoora de ${esc(docs.map((d) => d.number).join(', '))}, écrits par SkanFact à l'émission, sont signés`} par DigiGo (TunTrust) avec le certificat de ton signataire. Un code arrive sur son téléphone : c'est cette personne qui te le donne${une ? '' : ', et ce seul code les signe toutes'}.</p>
      <div id="sg-etape"></div>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`, (/** @type {HTMLElement} */ root, /** @type {() => void} */ close) => {
      const $r = (/** @type {string} */ q) => /** @type {HTMLElement} */ (root.querySelector(q));
      const etape = $r('#sg-etape');
      // Chaque étape a sa ligne de refus, là où il se lit : avant le bouton qui débloque, sous le champ du code.
      /** @param {unknown} x */
      const dire = (x) => { const a = root.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
      /** @param {string} texte */
      // (1.162.0, maquette « Signer par DigiGo ») Les trois temps se lisent dès l'ouverture : le premier en cours, avec son geste.
      const demander = (texte) => {
        etape.innerHTML = `<ol class="sg-etapes">
            <li class="cours"><span class="n" aria-hidden="true">1</span><span><b>Envoyer le code au signataire</b><small>la personne désignée pour signer le reçoit par SMS</small><span class="inline mt"><button type="button" class="btn btn-primary" id="sg-demander">${texte}</button></span></span></li>
            <li><span class="n" aria-hidden="true">2</span><span><b>Tape le code reçu</b><small>il vaut quelques minutes</small></span></li>
            <li><span class="n" aria-hidden="true">3</span><span><b>${une ? 'Elle part' : 'Elles partent'} d'${une ? 'elle' : 'elles'}-même${une ? '' : 's'} à El Fatoora</b><small>la frise dira « en route », puis « acceptée »</small></span></li>
          </ol><p class="small" role="alert"></p>`;
        const b = $r('#sg-demander');
        b.onclick = async () => {
          b.setAttribute('disabled', '');
          dire('');
          try {
            const d = await appel('POST', '/efacture/signatures', { pieces: docs.map((x) => x.id) });
            saisir(d.id, d.titulaire);
          } catch (x) {
            b.removeAttribute('disabled');
            // Personne n'est désigné : renvoyer le code n'y ferait rien ; le bouton principal mène au réglage.
            if (/** @type {any} */ (x).bouton === 'efacture.signataire') {
              etape.innerHTML = '<p class="small" role="alert"></p><div class="inline"><button type="button" class="btn btn-primary" id="sg-regler">Désigner le signataire</button></div>';
              $r('#sg-regler').onclick = () => {
                close();
                amenerSignataire = true;
                const w = /** @type {any} */ (window);
                if (typeof w.__allerParametres === 'function') w.__allerParametres('efacture', 'rg-ef-comptes');
              };
            }
            dire(x);
          }
        };
      };
      /** @param {string} demande @param {string | null} titulaire */
      const saisir = (demande, titulaire) => {
        // (maquette « Signer par DigiGo ») Les trois temps du geste : le code est parti, on le tape, la pièce part seule.
        etape.innerHTML = `<ol class="sg-etapes">
            <li class="fait"><span class="n" aria-hidden="true">✓</span><span><b>Code envoyé à ${titulaire ? esc(titulaire) : 'ton signataire'}</b><small>la personne désignée pour signer · par SMS · il vaut quelques minutes</small></span></li>
            <li class="cours"><span class="n" aria-hidden="true">2</span><span><b>Tape le code reçu</b><input id="sg-code" class="sg-code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" aria-label="Code reçu par le signataire"><small>Un code faux : il reste des essais. Trois faux : rien n'est signé, on en redemande un.</small></span></li>
            <li><span class="n" aria-hidden="true">3</span><span><b>${une ? 'Elle part' : 'Elles partent'} d'${une ? 'elle' : 'elles'}-même${une ? '' : 's'} à El Fatoora</b><small>la frise dira « en route », puis « acceptée »</small></span></li>
          </ol>
          <p class="small" role="alert"></p>
          <div class="inline mt"><button type="button" class="btn btn-primary" id="sg-signer">Signer</button></div>`;
        const champ = /** @type {HTMLInputElement} */ ($r('#sg-code'));
        const b = $r('#sg-signer');
        champ.focus();
        champ.onkeydown = (ev) => { if (ev.key === 'Enter') b.click(); };
        b.onclick = async () => {
          const code = champ.value.replace(/\s+/g, '');
          if (!/^\d{4,8}$/.test(code)) { dire('Tape les chiffres du code reçu par le signataire.'); champ.focus(); return; }
          b.setAttribute('disabled', '');
          dire('');
          try {
            const r = await appel('POST', `/efacture/signatures/${encodeURIComponent(demande)}/code`, { code });
            fini(r);
          } catch (x) {
            b.removeAttribute('disabled');
            // Trois codes faux, ou DigiGo en panne en pleine signature : la demande est perdue, un nouveau
            // code se demande. Sinon, le même code se retape.
            if (/** @type {any} */ (x).bouton === 'efacture.recommencer') demander('Envoyer un nouveau code');
            else { champ.focus(); champ.select(); }
            dire(x);
          }
        };
      };
      /** @param {any} r @param {boolean} [deja] */
      const fini = (r, deja) => {
        for (const x of docs) etatsConnus.delete(x.id);
        const qui = `${r.titulaire ? ` par ${esc(r.titulaire)}` : ''}, le ${esc(quand(r.signeLe))}`;
        if (!telecharger) {
          etape.innerHTML = `<p id="sg-fait">${r.signees.length > 1 ? `Les pièces <strong>${esc(r.signees.join(', '))}</strong> sont signées${qui}. Elles partent d'elles-mêmes à la TTN : la liste dit où chacune en est.`
            : `La pièce <strong>${esc(r.signees.join(', '))}</strong> est signée${qui}. Elle part d'elle-même à la TTN : la liste dit où elle en est.`}</p>`;
          apres();
          return;
        }
        etape.innerHTML = `<p id="sg-fait">La pièce <strong>${esc(r.signees.join(', '))}</strong> est ${deja ? 'déjà ' : ''}signée${qui}. Elle part d'elle-même à la TTN : « Fichier pour El Fatoora » dit où elle en est.</p>
          <div class="inline"><button type="button" class="btn btn-primary" id="sg-telecharger">Télécharger le fichier signé</button></div>`;
        const t = telecharger;
        $r('#sg-telecharger').onclick = () => { close(); t(); };
      };
      // Plusieurs pièces : elles viennent de la liste de celles qui attendent ; le code se demande d'un geste.
      if (!une) { demander(`Envoyer le code au signataire (${docs.length} pièces)`); return; }
      // Déjà signée : la fenêtre le dit d'emblée (aucun code ne partirait pour rien).
      etape.innerHTML = '<p class="small muted">Un instant…</p>';
      teifDuServeur(doc).catch(() => null).then((f) => {
        if (f && f.signe) fini({ signees: [doc.number], titulaire: f.titulaire, signeLe: f.signeLe }, true);
        else demander('Envoyer le code au signataire');
      });
    });
  }

  // « Signer les N pièces en attente… » (brique 140) : il paraît quand des pièces émises attendent leur signature, et
  // seulement pour qui a le droit de signer. (1.154.0, la liste des factures de la maquette) Il vit dans la tuile
  // « À signer pour El Fatoora », avec le nombre et les numéros (la plus ancienne d'abord) : la tuile garde sa place
  // dès le premier dessin, rien d'autre ne bouge quand il paraît. Un refus du serveur (un commercial) le dit sans
  // compter ; sans réseau, la tuile le dit aussi. Rend ce qu'il a lu (la liste s'en sert pour ses menus), ou null.
  /** @param {HTMLElement} el @param {any} modal @param {() => void} redessiner */
  async function dessinerASigner(el, modal, redessiner) {
    /** @type {any} */ let lu;
    const tuile = /** @type {HTMLElement | null} */ (el.closest('.tuile'));
    const titre = tuile && tuile.querySelector('.tu-t-texte');
    try { lu = await appel('GET', '/efacture/a-signer'); } catch (x) {
      if (el.isConnected) el.innerHTML = /** @type {any} */ (x).statut === 403
        ? '<b class="tu-m">—</b><span class="tu-s">la signature revient au propriétaire ou à l\'administrateur</span>'
        : '<b class="tu-m">—</b><span class="tu-s ambre">ce qui attend sa signature se lira avec le réseau</span>';
      return null;
    }
    if (!el.isConnected) return lu;
    if (!lu.total) { el.innerHTML = '<b class="tu-m">0</b><span class="tu-s">rien n\'attend sa signature</span>'; return lu; }
    // Une demande de signature en prend 100 au plus : le bouton dit ce qu'il signera vraiment.
    const n = lu.pieces.length;
    const nums = lu.pieces.map((/** @type {any} */ p) => p.numero);
    if (tuile) tuile.classList.add('attire');
    if (titre) titre.textContent = 'À signer pour El Fatoora';
    el.innerHTML = `<b class="tu-m">${lu.total} <small>${lu.total > 1 ? 'pièces' : 'pièce'}</small></b>
      <span class="tu-s" title="${esc(nums.join(', '))}">${esc(nums.slice(0, 4).join(' · '))}${nums.length > 4 ? ' …' : ''}</span>
      <button type="button" class="btn btn-sm lf-ambre" id="sg-lot">${lu.total > n ? `Signer les ${n} premières pièces en attente (sur ${lu.total})…`
      : lu.total > 1 ? `Signer les ${lu.total} pièces en attente…` : 'Signer la pièce en attente…'}</button>`;
    /** @type {HTMLElement} */ (el.querySelector('#sg-lot')).onclick = () =>
      signerPieces(lu.pieces.map((/** @type {any} */ p) => ({ id: p.cle, number: p.numero })), modal, null, redessiner);
    return lu;
  }

  // ── L'envoi à la TTN (brique 82 ; docs/facture-electronique.md) ──────────────────────────────────
  // Le compte El Fatoora de l'entreprise : son identifiant, et son mot de passe (écrit ici, scellé par le
  // serveur, jamais relu). Chaque pièce signée part d'elle-même ; les derniers envois, et ce que la TTN en a
  // fait. Le panneau vit dans le formulaire des Paramètres : champs sans nom, frappes qui ne remontent pas.
  /** @type {Record<string, string>} */
  const ETATS_TTN = { a_envoyer: 'En route', deposee: 'Déposée, en attente de la TTN', acceptee: 'Acceptée', refusee: 'Refusée' };
  // Une phrase du serveur (un fragment) dite seule : sa majuscule et son point.
  /** @param {string} x */
  const phrase = (x) => `${x.charAt(0).toUpperCase()}${x.slice(1)}.`;
  // Venu de « Brancher le compte El Fatoora » : le curseur attend dans la case de l'identifiant.
  let amenerTtn = false;
  // Le mot de passe El Fatoora (et la clé Konnect) sont « new-password » : Chrome ignore « off » sur un mot
  // de passe et y posait celui de SkanFact, que le débutant aurait envoyé à « Brancher » (06/10/2026).
  /** @param {HTMLElement} el */
  async function dessinerTtn(el) {
    /** @type {any} */ let lu;
    try { lu = await appel('GET', '/efacture/ttn'); } catch (x) { el.innerHTML = `<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p>`; return; }
    const c = lu.compte;
    el.innerHTML = `<h4 class="small mt">L'envoi à la TTN (El Fatoora)</h4>
      ${lu.essai ? '<p class="small">Entreprise d\'essai : ses pièces ne partent jamais à la TTN.</p>' : ''}
      <p id="ttn-etat">${c ? `Branché le ${esc(quand(c.poseLe))}${c.posePar ? ` par ${esc(c.posePar)}` : ''} : compte <strong>${esc(c.identifiant)}</strong>. Chaque pièce signée part d'elle-même à la TTN.`
        : 'Pas branché : les pièces signées attendent de partir à la TTN.'}</p>
      ${c && c.dernierRefus ? `<p class="small" id="ttn-refus">Dernier refus de la TTN, le ${esc(quand(c.dernierRefusLe))} : ${esc(c.dernierRefus)}.</p>` : ''}
      ${lu.branche ? '' : '<p class="small" id="ttn-debranche">L\'envoi à la TTN n\'est pas encore branché sur ce serveur : tu peux déjà poser ton compte, les pièces partiront dès qu\'il le sera.</p>'}
      <div id="ttn-form" ${c && !c.dernierRefus ? 'hidden' : ''}>
        <label class="field">Identifiant de ton compte El Fatoora<input data-champ="identifiant" autocomplete="off" value="${esc(c ? c.identifiant : '')}"></label>
        <label class="field">Mot de passe El Fatoora<input data-champ="motDePasse" type="password" autocomplete="new-password" data-lpignore="true" data-1p-ignore></label>
        <p class="small muted">Ceux que la TTN t'a donnés à l'adhésion à El Fatoora. Le mot de passe est scellé par le serveur : il ne se relit plus ici, jamais.</p>
        <button type="button" class="btn btn-primary" id="ttn-brancher">Brancher</button>
      </div>
      ${c ? '<p><button type="button" class="btn btn-sm" id="ttn-changer">Changer le compte…</button></p>' : ''}
      <p class="small" role="alert"></p>
      ${lu.envois.length ? `<h4 class="small">Derniers envois</h4><table class="list compact" id="ttn-envois"><tbody>${lu.envois.map((/** @type {any} */ x) => `<tr>
        <td>${esc(x.numero)}</td><td>${esc(ETATS_TTN[x.statut] || x.statut)}${x.reference ? `, ${esc(x.reference)}` : ''}${x.motif ? `<div class="small muted">${esc(phrase(x.motif))}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}`;
    /** @param {unknown} x */
    const dire = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    for (const t of ['input', 'change']) el.addEventListener(t, (ev) => ev.stopPropagation());
    const form = /** @type {HTMLElement} */ (el.querySelector('#ttn-form'));
    const champ = (/** @type {string} */ nom) => /** @type {HTMLInputElement} */ (form.querySelector(`[data-champ=${nom}]`));
    const brancher = /** @type {HTMLElement} */ (form.querySelector('#ttn-brancher'));
    brancher.onclick = async () => {
      const v = { identifiant: champ('identifiant').value.trim(), motDePasse: champ('motDePasse').value };
      // Un refus dit ce qui manque, et montre le champ.
      const vide = !v.identifiant ? 'identifiant' : !v.motDePasse ? 'motDePasse' : '';
      if (vide) { dire(vide === 'identifiant' ? 'Donne l\'identifiant de ton compte El Fatoora.' : 'Tape le mot de passe de ton compte El Fatoora.'); champ(vide).focus(); return; }
      brancher.setAttribute('disabled', '');
      try { await appel('PUT', '/efacture/ttn', v); await dessinerTtn(el); dire('Branché : les pièces signées partent maintenant à la TTN, d\'elles-mêmes.'); } catch (x) { brancher.removeAttribute('disabled'); dire(x); }
    };
    const changer = /** @type {HTMLElement | null} */ (el.querySelector('#ttn-changer'));
    if (changer) changer.onclick = () => { form.hidden = false; champ('motDePasse').focus(); };
    if (amenerTtn) { amenerTtn = false; if (!form.hidden) champ(c ? 'motDePasse' : 'identifiant').focus({ preventScroll: true }); }
  }

  // La fenêtre « Le fichier El Fatoora est prêt » d'une pièce signée : où en est son envoi à la TTN, et le
  // bouton qui débloque (brancher le compte, renvoyer une pièce refusée).
  /** @param {HTMLElement} el @param {any} doc @param {any} f @param {() => void} close */
  function ttnDansLaFenetre(el, doc, f, close) {
    const x = f.envoi;
    const vers = () => {
      close();
      amenerTtn = true;
      const w = /** @type {any} */ (window);
      if (typeof w.__allerParametres === 'function') w.__allerParametres('efacture', 'ttn-panel');
    };
    if (f.essai) { el.innerHTML = '<p id="ttn-piece">Entreprise d\'essai : cette pièce ne part jamais à la TTN.</p>'; return; }
    if (!x) { el.innerHTML = '<p id="ttn-piece">Cette pièce n\'est pas en route vers la TTN (signée avant que l\'envoi n\'existe).</p>'; return; }
    if (x.statut === 'acceptee') {
      // Acceptée pendant que la page était ouverte : sa copie ne porte pas encore la référence (brique 83).
      el.innerHTML = `<p id="ttn-piece"><strong>Acceptée par la TTN</strong> le ${esc(quand(x.accepteLe))}, référence <strong>${esc(x.reference)}</strong>. Le fichier que tu viens de télécharger est la facture validée par la TTN : c'est elle qui fait foi, garde-la.</p>
        ${doc.ttn ? '' : '<p class="small" id="ttn-recharger">La pièce imprimée porte désormais sa référence et son code QR : recharge la page pour les voir. <button type="button" class="btn btn-sm" data-recharger>Recharger</button></p>'}`;
      const re = /** @type {HTMLElement | null} */ (el.querySelector('[data-recharger]'));
      if (re) re.onclick = () => location.reload();
      return;
    }
    if (x.statut === 'deposee') {
      el.innerHTML = `<p id="ttn-piece"><strong>Déposée à la TTN</strong> le ${esc(quand(x.deposeLe))} : SkanFact attend sa réponse, et la lira tout seul.</p>`;
      return;
    }
    if (x.statut === 'refusee') {
      el.innerHTML = `<p id="ttn-piece"><strong>Refusée par la TTN.</strong> ${esc(phrase(x.motif || ''))}</p>
        <p class="small muted">Corrige ce qu'elle reproche (ton compte, ta signature…), puis renvoie-la. Ce que devient une facture refusée : À VÉRIFIER\u2060 avec ton comptable.</p>
        <div class="inline"><button type="button" class="btn btn-primary" id="ttn-renvoyer">Renvoyer à la TTN</button></div><p class="small" role="alert"></p>`;
      const b = /** @type {HTMLElement} */ (el.querySelector('#ttn-renvoyer'));
      b.onclick = async () => {
        b.setAttribute('disabled', '');
        try {
          await appel('POST', `/efacture/envois/${encodeURIComponent(doc.id)}/renvoyer`);
          etatsConnus.delete(doc.id);
          el.innerHTML = '<p id="ttn-piece"><strong>Elle repart à la TTN</strong> : SkanFact la dépose tout seul, et te dira ce qu\'elle en fait.</p>';
        } catch (e) {
          b.removeAttribute('disabled');
          const a = el.querySelector('[role=alert]');
          if (a) a.textContent = e instanceof Error ? e.message : String(e);
        }
      };
      return;
    }
    // En route : ce qui la retient, et le bouton qui débloque.
    const compte = ['ttn.sans_compte', 'ttn.compte_refuse', 'ttn.compte_illisible'].includes(x.motifCle);
    el.innerHTML = `<p id="ttn-piece"><strong>Elle part à la TTN</strong> : SkanFact la dépose tout seul.${!f.ttnBranche ? ' L\'envoi à la TTN n\'est pas encore branché sur ce serveur : elle partira dès qu\'il le sera.' : x.motif ? ` Pour l'instant, ${esc(x.motif)}.` : ''}</p>
      ${compte ? '<div class="inline"><button type="button" class="btn btn-primary" id="ttn-vers-compte">Brancher le compte El Fatoora</button></div>' : ''}`;
    const b = /** @type {HTMLElement | null} */ (el.querySelector('#ttn-vers-compte'));
    if (b) b.onclick = vers;
  }

  // ── L'état El Fatoora dans la liste (brique 139 ; docs/facture-electronique.md, L) ───────────────
  // Sous le statut de chaque facture ou avoir émis, la liste garde une place (`.ttn-etat`) ; on la remplit
  // ici, en un appel pour toutes les places de la page (jamais un par ligne). Une liste redessinée à chaque
  // frappe ne redemande rien de ce qu'on sait depuis moins de 20 secondes.
  /** @type {Record<string, [string, boolean]>} */
  const MOTS_TTN = {
    a_signer: ['à signer', false], signee: ['signée, pas envoyée', false], a_envoyer: ['en route', false], retenue: ['retenue', true],
    deposee: ['déposée, en attente', false], acceptee: ['acceptée', false], refusee: ['refusée', true],
  };
  /** @type {Map<string, { e: any, le: number }>} */
  const etatsConnus = new Map();
  // (1.154.0) Dans la colonne « El Fatoora » de la liste des factures (`data-forme="colonne"`), la maquette : une coche
  // discrète quand la TTN a accepté, des mots en pastille sinon, ambre quand un geste est attendu (à signer), rouge quand
  // la pièce est bloquée (retenue, refusée). « El Fatoora : » reste lu par un lecteur d'écran.
  /** @type {Record<string, string>} */
  const TONS_TTN = { a_signer: 'attire', retenue: 'alerte', refusee: 'alerte' };
  /** @param {HTMLElement} el @param {any} e */
  const poserEtat = (el, e) => {
    el.dataset.rempli = '1';
    const m = e && MOTS_TTN[e.etat];
    if (!m) return;
    const titre = e.reference ? `Référence de la TTN : ${e.reference}` : e.motif ? phrase(e.motif) : 'Le détail : « Fichier pour El Fatoora », dans le menu de la pièce.';
    if (el.dataset.forme === 'colonne') {
      el.innerHTML = e.etat === 'acceptee'
        ? `<span class="tt-i ok" title="${esc(titre)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span class="vh">El Fatoora : ${m[0]}</span></span>`
        : `<span class="tt-p ${TONS_TTN[e.etat] || ''}" title="${esc(titre)}"><span class="vh">El Fatoora : </span>${m[0]}</span>`;
      return;
    }
    el.innerHTML = `<span class="small ${m[1] ? 'warn-text' : 'muted'}" title="${esc(titre)}">El Fatoora : ${m[0]}</span>`;
  };
  // Les états de pièces nommées, sans place à remplir (1.154.0) : la tuile « À encaisser » compte ce qu'un refus d'El
  // Fatoora bloque, sur toutes les années. Le même cache que les places de la liste, un appel par lot de 100.
  /** @param {string[]} ids @returns {Promise<Record<string, any>>} */
  async function etatsTtnDe(ids) {
    await demanderEtats(ids);
    /** @type {Record<string, any>} */ const r = {};
    for (const id of ids) { const c = etatsConnus.get(id); if (c) r[id] = c.e; }
    return r;
  }

  let etatsPrevus = false;
  // Les demandes en vol, par pièce (1.154.0) : la liste et la tuile « À encaisser » demandent souvent les mêmes pièces au
  // même instant ; la seconde attend la première au lieu de refaire l'appel.
  /** @type {Map<string, Promise<void>>} */
  const etatsEnVol = new Map();
  /** @param {string[]} ids */
  function demanderEtats(ids) {
    const manquent = [...new Set(ids)].filter((id) => { const c = etatsConnus.get(id); return !(c && Date.now() - c.le < 20_000) && !etatsEnVol.has(id); });
    for (let i = 0; i < manquent.length; i += 100) {
      const lot = manquent.slice(i, i + 100);
      const enVol = (async () => {
        try {
          const r = await appel('GET', `/efacture/etats?cles=${lot.map(encodeURIComponent).join(',')}`);
          for (const id of lot) etatsConnus.set(id, { e: r.etats[id] || null, le: Date.now() });
        } catch { /* sans réseau, la place reste vide : la liste se redessinera */ } finally { lot.forEach((id) => etatsEnVol.delete(id)); }
      })();
      lot.forEach((id) => etatsEnVol.set(id, enVol));
    }
    return Promise.all([...new Set(ids.map((id) => etatsEnVol.get(id)).filter(Boolean))]);
  }
  async function remplirEtats() {
    etatsPrevus = false;
    const places = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('.ttn-etat:not([data-rempli])')]);
    for (const el of places) {
      const c = etatsConnus.get(String(el.dataset.ttn));
      if (c && Date.now() - c.le < 20_000) poserEtat(el, c.e);
    }
    await demanderEtats(places.filter((el) => !el.dataset.rempli).map((el) => String(el.dataset.ttn)));
    for (const el of /** @type {HTMLElement[]} */ ([...document.querySelectorAll('.ttn-etat:not([data-rempli])')])) {
      const c = etatsConnus.get(String(el.dataset.ttn));
      if (c) poserEtat(el, c.e);
    }
  }
  new MutationObserver(() => { if (!etatsPrevus && document.querySelector('.ttn-etat:not([data-rempli])')) { etatsPrevus = true; setTimeout(() => void remplirEtats(), 0); } })
    .observe(document.documentElement, { childList: true, subtree: true });

  // ── Ce qu'un appareil retiré a remis (brique 74 bis ; docs/hors-ligne.md, H10) ────────────────
  // À l'ouverture, en ligne : s'il y a des remises à décider, le bandeau le dit, et « Voir » mène au
  // panneau des Paramètres qui les montre ; le propriétaire (ou un administrateur) accepte ou rejette.
  /** @type {any[]} */ let remises = [];
  // Les remises qui attendent une décision ; un refus ou une panne : aucune.
  /** @returns {Promise<any[]>} */
  async function lireRemises() {
    try { return (await appel('GET', '/quarantaine')).remises || []; } catch { return []; }
  }
  /** @param {Promise<any[]>} lues demandées au chargement, après le dossier et ses droits (`loadData`) */
  async function chargerRemises(lues) {
    remises = await lues;
    if (!remises.length) return;
    const n = remises.reduce((t, q) => t + compter(q.changements), 0);
    const qui = remises.length > 1 ? `Des appareils retirés ont remis ${remises.length} enregistrements` : 'Un appareil retiré a remis un enregistrement'; // (issue 18, ENT2-2) les remises comptées, pas « hors ligne »
    const quoi = n > 1 ? `(${n} changements) : ils attendent` : n === 1 ? '(un changement) : il attend' : (remises.length > 1 ? ': ils attendent' : ': il attend');
    poste.annoncer(`${qui} ${quoi} ta décision.`, 'Voir', () => {
      const w = /** @type {any} */ (window);
      if (typeof w.__allerParametres === 'function') w.__allerParametres('sauvegardes', 'p-quarantaine');
    });
  }
  const decrire = (/** @type {any} */ c) => refuses().decrire(c);
  // À l'heure de Tunis, comme le serveur compte les jours : un navigateur réglé ailleurs dirait la veille, et une action
  // « avant » le jour où le service a été relié (vu à l'écran, 02/10/2026).
  const HEURE_DE_TUNIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  /** @param {string} iso */
  const quand = (iso) => {
    /** @type {Record<string, string>} */ const p = {};
    for (const x of HEURE_DE_TUNIS.formatToParts(new Date(iso))) p[x.type] = x.value;
    return `${p.day}/${p.month}/${p.year} à ${Number(p.hour)} h ${p.minute}`;
  };
  /** @param {HTMLElement} el */
  function dessinerQuarantaine(el) {
    el.innerHTML = `<p class="small muted mb">Un appareil retiré de son compte remet, à sa reconnexion, ce qu'il avait enregistré sans réseau. Rien ne s'applique sans ta décision : accepté, chaque changement s'applique, sauf ce qui a changé depuis ici (la version du serveur est gardée, et on te le dit) ; rejeté, rien ne s'applique. La remise reste gardée au serveur dans les deux cas.</p>
      ${remises.map((q) => {
        const faits = q.changements.filter((/** @type {any} */ c) => c.collection !== '_racine');
        const reglages = q.changements.length - faits.length;
        return `<div class="remise" data-remise="${esc(q.id)}"><p><strong>Remis par ${esc(q.utilisateur || 'un membre')}, depuis « ${esc(q.appareil)} »</strong>, le ${esc(quand(q.recueLe))}.</p>
        <ul class="small">${faits.map((/** @type {any} */ c) => `<li>${esc(decrire(c))}</li>`).join('')}${reglages ? `<li>${reglages > 1 ? `${reglages} réglages du dossier` : 'Un réglage du dossier'}, que l'écran ajuste souvent seul à son ouverture</li>` : ''}</ul>
        <div class="row"><button type="button" class="btn btn-primary btn-sm" data-accepter>Accepter</button> <button type="button" class="btn btn-sm" data-rejeter>Rejeter…</button></div>
        <p class="small" role="alert"></p></div>`;
      }).join('')}`;
    el.querySelectorAll('[data-remise]').forEach((bloc) => {
      const b = /** @type {HTMLElement} */ (bloc);
      const id = String(b.dataset.remise);
      const dire = (/** @type {string} */ x) => { const a = b.querySelector('[role=alert]'); if (a) a.textContent = x; };
      const boutons = /** @type {HTMLElement[]} */ ([...b.querySelectorAll('button')]);
      /** @param {boolean} accepter */
      const decider = async (accepter) => {
        boutons.forEach((x) => x.setAttribute('disabled', ''));
        try {
          const r = await appel('POST', `/quarantaine/${encodeURIComponent(id)}`, { accepter });
          const remise = remises.find((q) => q.id === id);
          remises = remises.filter((q) => q.id !== id);
          /** @param {any} m */
          const ecarte = (m) => {
            const c = remise && remise.changements.find((/** @type {any} */ x) => x.collection === m.collection && x.cle === m.cle);
            return `${c ? decrire(c) : 'Élément'} — ${m.raison}`;
          };
          const appliques = r.appliques > 1 ? `${r.appliques} changements appliqués` : r.appliques === 1 ? 'Un changement appliqué' : 'Rien d\'appliqué';
          b.innerHTML = accepter
            ? `<p><strong>${appliques}.</strong></p>${r.misDeCote.length ? `<p>Mis de côté :</p><ul class="small">${r.misDeCote.map((/** @type {any} */ m) => `<li>${esc(ecarte(m))}</li>`).join('')}</ul>` : ''}
              <p class="small muted">Recharge pour voir ce qui a été appliqué.</p><button type="button" class="btn btn-primary btn-sm" data-recharger>Recharger</button>`
            : '<p><strong>Rejeté : rien ne s\'est appliqué.</strong> La remise reste gardée au serveur.</p>';
          const re = b.querySelector('[data-recharger]');
          if (re) /** @type {HTMLElement} */ (re).onclick = () => location.reload();
        } catch (x) { boutons.forEach((y) => y.removeAttribute('disabled')); dire(x instanceof Error ? x.message : String(x)); }
      };
      const acc = /** @type {HTMLElement} */ (b.querySelector('[data-accepter]'));
      const rej = /** @type {HTMLElement} */ (b.querySelector('[data-rejeter]'));
      acc.onclick = () => { void decider(true); };
      // Rejeter se demande d'abord : rien de la remise ne s'appliquera.
      rej.onclick = () => {
        if (!rej.dataset.confirme) {
          rej.dataset.confirme = '1';
          rej.textContent = 'Oui, rejeter';
          dire('Rien de cette remise ne s\'appliquera. Elle reste gardée au serveur.');
          return;
        }
        void decider(false);
      };
    });
  }
  // La visite à lancer à la prochaine ouverture d'une page de l'entreprise (`visiteDemandee`) : le temps d'un onglet.
  const VISITE_APRES = 'skanfact.visite';
  /** @param {string} id */
  function visiteApres(id) {
    try { sessionStorage.setItem(VISITE_APRES, id); } catch { /* sans stockage : l'exemple s'ouvre, sans sa visite */ }
  }
  // L'entreprise qui ouvre l'assistant à sa prochaine ouverture (`assistantDemande`) : la clé que posent la porte et la
  // page « Ta vraie entreprise » (App.tsx).
  const ASSISTANT_APRES = 'skanfact.assistant';
  // L'entreprise dont l'abonnement s'ouvre à la prochaine ouverture (`ouvertureDemandee`) : la clé que pose « Ton
  // abonnement » avant un paiement en ligne (plateforme/abonnement.js), et que lit la page de retour (espace/retour.js).
  const ABONNEMENT_APRES = 'skanfact.abonnement.retour';
  // Ouvrir une entreprise, et s'en souvenir pour la prochaine fois (la même clé que l'entrée).
  /** @param {string} id */
  function ouvrirEntreprise(id) {
    try { localStorage.setItem('skanfact.entreprise', id); } catch { /* sans stockage : la première la prochaine fois */ }
    location.assign(`/v10/?e=${encodeURIComponent(id)}`);
  }
  // ── Les pièces jointes : déposer, lire, enregistrer ──────────────────────────────────────────
  const PIECE_MAX = 10 * 1048576;
  /** Un fichier choisi, gardé le temps de la page pour se joindre après sa lecture. @param {File} f */
  function garderALire(f) {
    const chemin = `lecture:${++lecturesChoisies}`;
    fichiersALire.set(chemin, f);
    return chemin;
  }
  /** @param {File} f */
  async function deposerPiece(f) {
    f = await enStandard(f);
    if (f.size > PIECE_MAX) throw new Error(`Le fichier « ${f.name} » pèse ${(f.size / 1048576).toFixed(1).replace('.', ',')} Mo : une pièce jointe pèse 10 Mo au plus. Une photo moins lourde, ou un PDF compressé, passera.`);
    const contenu = await new Promise((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => ko(new Error(`« ${f.name} » ne se lit pas sur cet appareil.`));
      r.readAsDataURL(f);
    });
    const r = await appel('POST', '/pieces-jointes', { nom: f.name, contenu });
    return { name: r.name, file: r.file, size: r.size, date: r.date };
  }
  /** @type {Map<string, Promise<{ adresse: string, type: string, blob: Blob } | null>>} */ const apercus = new Map();
  // (1.160.0) La page d'un PDF en image : plateforme/apercu-pdf.js (1.167.0), le même pour l'entreprise et le Cabinet.
  /** @param {Blob} blob @param {number} [largeur] @param {number} [numero] */
  const pdfEnImage = (blob, largeur, numero) => /** @type {any} */ (window).SkanApercuPdf.pageEnImage(blob, largeur, numero);
  /** @param {string} fichier */
  async function lirePiece(fichier) {
    if (!/^[0-9a-f-]{36}$/.test(String(fichier))) throw new Error('Cette pièce jointe vient de l\'application de bureau : son fichier est resté sur l\'ordinateur où elle a été jointe.');
    const f = await appel('GET', `/pieces-jointes/${fichier}`);
    const octets = Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0));
    // (27/10/2026) Le XML d'une facture électronique s'ouvre en texte brut : jamais interprété par le navigateur.
    const type = String(f.type) === 'application/xml' ? 'text/plain;charset=utf-8' : String(f.type);
    const adresse = URL.createObjectURL(new Blob([octets], { type }));
    setTimeout(() => URL.revokeObjectURL(adresse), 120_000);
    return { adresse, nom: String(f.nom), type };
  }
  /** @param {string} adresse @param {string} nom */
  function enregistrerSous(adresse, nom) {
    const a = document.createElement('a');
    a.href = adresse;
    a.download = nom;
    document.body.append(a);
    a.click();
    a.remove();
  }
  /** @param {string} accepte @returns {Promise<File[]>} */
  function choisirFichiers(accepte) {
    return new Promise((resolve) => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = accepte; i.multiple = true; i.hidden = true;
      i.addEventListener('change', () => { resolve(i.files ? [...i.files] : []); i.remove(); });
      i.addEventListener('cancel', () => { resolve([]); i.remove(); });
      document.body.appendChild(i);
      i.click();
    });
  }
  // (1.390.310) Le dossier : le sélecteur des dossiers du navigateur, ou ce qu'on y glisse (sous-dossiers compris) ; (1.390.329)
  // lu par plateforme/convertir.js, qui ouvre aussi ses archives ZIP.
  /** @typedef {{ fichier: File, rel: string, motif?: string }} FichierDuDossier */
  /** @param {FichierDuDossier[]} liste */
  function garderLeDossier(liste) {
    return liste.map(({ fichier: f, rel, motif }) => {
      const lourd = f.size > ENTREE_MAX && !/\.(xlsx|xlsm|xls|ods|csv)$/i.test(f.name);
      return { path: garderALire(f), name: f.name, rel, size: f.size, type: f.type, tropLourd: lourd || undefined, motif };
    });
  }
  /** @param {string} nom @param {string | Blob} contenu */
  function telecharger(nom, contenu) {
    const propre = /** @type {any} */ (window).SkanCompta.nomDeFichier(nom || 'export.txt');
    const url = URL.createObjectURL(new Blob([contenu], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url; a.download = propre; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return `Téléchargements/${propre}`;
  }
  // Le sélecteur de fichier du navigateur ; `null` si la personne l'a fermé sans choisir.
  /** @param {string} accepte @returns {Promise<File | null>} */
  function choisirFichier(accepte) {
    return new Promise((resolve) => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = accepte; i.hidden = true;
      i.addEventListener('change', () => { resolve(i.files && i.files[0] ? i.files[0] : null); i.remove(); });
      i.addEventListener('cancel', () => { resolve(null); i.remove(); });
      document.body.appendChild(i);
      i.click();
    });
  }
})();
