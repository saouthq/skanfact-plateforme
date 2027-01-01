// @ts-check
// Le poste (briques 72 et 73 ; docs/hors-ligne.md) : ce que l'appareil garde pour qu'on travaille sans
// réseau (04 § 1, § 2 et § 4). Chargé avant le point de contact, il pose `window.SkanPoste` :
//   - le service des écrans (/sw.js) : l'application s'installe, et ses écrans s'ouvrent sans réseau ;
//   - sur « mon ordinateur » (la session gardée sur l'appareil, 03 § 6), une COPIE de chaque
//     entreprise ouverte, chiffrée par une clé que le navigateur ne laisse jamais sortir (AES-GCM, non
//     exportable). Jamais sur l'ordinateur d'un autre ; effacée à la déconnexion, quand une autre
//     personne se connecte, et quand l'appareil est retiré (brique 74, après avoir remis ce qui
//     attendait). Limite honnête (04 § 2) : elle protège un disque volé, pas un poste allumé et ouvert ;
//   - ce qu'on enregistre sans réseau : gardé, chiffré de même, jusqu'à ce qu'il parte — si le
//     navigateur promet de garder (stockage persistant) et depuis moins de 72 heures (brique 75) ;
//   - le bandeau « Hors ligne » : ce qu'on voit, depuis quand, et ce qui attend le réseau.
(function () {
  'use strict';
  const BASE = 'skanfact-poste';
  // L'entreprise dont ce poste a une copie : l'entrée l'ouvre quand le réseau manque.
  const DERNIERE = 'skanfact.hors_ligne';

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* sans lui, rien ne se garde : en ligne, tout marche */ });

  // Le poste a été effacé (un appareil retiré, une déconnexion) : la page s'en va, et plus rien ne s'y lit ni ne s'y
  // écrit. Une lecture ou une écriture partie juste avant (la copie qu'on rafraîchit, ce qui attend le réseau) ROUVRAIT
  // la base juste après sa suppression, et la recréait : l'entrée disait « ce qu'il gardait […] est effacé » d'une base
  // encore là (vu par tests/web/appareils.test.ts : supprimée, puis recréée à la milliseconde suivante).
  let efface = false;
  // La lecture pour le support (Support S2 ; docs/support.md) : la page lit le dossier d'un client par la console. Rien de
  // ce client ne se garde sur ce poste, et rien de ce que ce poste garde (la copie de l'entreprise de celui qui lit, s'il
  // en a une) ne s'efface ni ne se mélange : le poste fait comme s'il n'existait pas.
  const enLecture = /[?&]support=[0-9a-f-]{36}(&|$)/.test(location.search);
  /** @returns {boolean} La session est gardée sur l'appareil : c'est « mon ordinateur ». */
  const garde = () => { if (efface || enLecture) return false; try { return !!localStorage.getItem('skanfact.jeton'); } catch { return false; } };

  /** @returns {Promise<IDBDatabase>} */
  const ouvrir = () => new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 2);
    r.onupgradeneeded = () => {
      for (const m of ['cles', 'copies', 'attentes']) if (!r.result.objectStoreNames.contains(m)) r.result.createObjectStore(m);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  /** @param {string} magasin @param {IDBTransactionMode} mode @param {(s: IDBObjectStore) => IDBRequest} geste @returns {Promise<any>} */
  async function faire(magasin, mode, geste) {
    if (efface) return undefined;
    const db = await ouvrir();
    try {
      return await new Promise((ok, ko) => {
        const t = db.transaction(magasin, mode);
        const r = geste(t.objectStore(magasin));
        t.oncomplete = () => ok(r.result);
        t.onerror = () => ko(t.error);
        t.onabort = () => ko(t.error);
      });
    } finally { db.close(); }
  }
  // La clé de l'appareil : créée une fois, jamais exportable (le navigateur refuse de la donner). (1.104.0) Une seule
  // demande à la fois : le Cabinet garde plusieurs lectures en même temps à son ouverture, et chacune créait sa clé (la
  // dernière écrite gagnait) ; les copies chiffrées par les autres ne se relisaient plus sans réseau.
  /** @type {Promise<CryptoKey> | null} */ let cleEnCours = null;
  /** @returns {Promise<CryptoKey>} */
  function cle() {
    if (!cleEnCours) {
      cleEnCours = (async () => {
        const deja = await faire('cles', 'readonly', (s) => s.get('appareil'));
        if (deja) return deja;
        const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        await faire('cles', 'readwrite', (s) => s.put(k, 'appareil'));
        return k;
      })();
      cleEnCours.catch(() => { cleEnCours = null; });
    }
    return cleEnCours;
  }

  // Chiffrer et garder ; relire et déchiffrer (la copie, ou ce qui attend le réseau).
  /** @param {string} magasin @param {string} id @param {unknown} contenu */
  async function garder(magasin, id, contenu) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const chiffre = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cle(), new TextEncoder().encode(JSON.stringify(contenu)));
    await faire(magasin, 'readwrite', (s) => s.put({ iv, chiffre, le: Date.now() }, id));
  }
  /** @param {string} magasin @param {string} id @returns {Promise<{ contenu: any, le: number } | null>} */
  async function relire(magasin, id) {
    const c = await faire(magasin, 'readonly', (s) => s.get(id));
    if (!c) return null;
    const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: c.iv }, await cle(), c.chiffre);
    return { contenu: JSON.parse(new TextDecoder().decode(clair)), le: c.le };
  }
  /** @param {string} id @param {unknown} contenu */
  async function ecrireCopie(id, contenu) {
    if (!garde()) return;
    await garder('copies', id, contenu);
    // Effacé pendant qu'on écrivait : l'entrée ne doit pas croire qu'il reste une entreprise à rouvrir.
    if (!garde()) return;
    try { localStorage.setItem(DERNIERE, id); } catch { /* sans mémoire : l'entrée ne saura pas quoi ouvrir hors ligne */ }
  }
  /** @param {string} id */
  const lireCopie = async (id) => (garde() ? relire('copies', id) : null);
  // (1.390.391) Une recherche dans les livres de tous les dossiers ne se garde pas : sa réponse mêle des clients, et resterait
  // après le retrait de l'un d'eux. Sans réseau, la palette ne prétend pas avoir cherché dans les livres.
  const RECHERCHE = /^\/cabinets\/[^/]+\/recherche\?/;
  // (1.104.0) Le Cabinet (04 § 2 : les dossiers qu'on emporte) : ce qu'il a lu du serveur, chemin par chemin, gardé
  // chiffré comme la copie d'une entreprise ; sans réseau, il se relit. « c:<cabinet> » est ce que l'entrée rouvre.
  /** @param {string} cabinet @param {string} chemin @param {unknown} contenu */
  async function garderLecture(cabinet, chemin, contenu) {
    if (!garde() || RECHERCHE.test(chemin)) return;
    await garder('copies', `c:${cabinet}:${chemin}`, contenu);
    if (!garde()) return;
    try { localStorage.setItem(DERNIERE, `c:${cabinet}`); } catch { /* sans mémoire : l'entrée ne saura pas quoi ouvrir hors ligne */ }
  }
  /** @param {string} cabinet @param {string} chemin */
  const relireLecture = async (cabinet, chemin) => (garde() ? relire('copies', `c:${cabinet}:${chemin}`) : null);
  // Le portefeuille lu en ligne fait foi : ce que le Cabinet gardait d'un dossier qui n'y est plus (le mandat arrêté, un
  // dossier repris par un autre membre) s'efface ; sans réseau, ce dossier ne se relit donc plus sur ce poste.
  /** @param {string} cabinet @param {string[]} gardes les dossiers du portefeuille */
  async function oublierAutresDossiers(cabinet, gardes) {
    if (enLecture) return;
    const garder = new Set(gardes);
    const prefixe = `c:${cabinet}:`;
    /** @type {IDBValidKey[]} */ const cles = (await faire('copies', 'readonly', (s) => s.getAllKeys())) || [];
    const dossierDe = (/** @type {string} */ chemin) => (/^\/entreprises\/([0-9a-f-]{36})/.exec(chemin) || /^\/cabinets\/[^/]+\/[a-z-]+\/([0-9a-f-]{36})/.exec(chemin) || [])[1];
    const chemins = cles.map(String).filter((k) => k.startsWith(prefixe)), dUn = chemins.filter((k) => { const d = dossierDe(k.slice(prefixe.length)); return !!d && !garder.has(d); });
    // (1.390.391) Les recherches gardées avant cette version ; et, quand un dossier part, les salaires de tous (« /paie?mois »).
    const parties = [...dUn, ...chemins.filter((k) => { const c = k.slice(prefixe.length); return RECHERCHE.test(c) || (dUn.length > 0 && /^\/cabinets\/[^/]+\/paie\?/.test(c)); })];
    if (parties.length) await faire('copies', 'readwrite', (s) => { for (const k of parties) s.delete(k); return s.count(); });
  }
  // (27/10/2026, maquette achat « brouillon gardé à chaque frappe ») Un achat commencé, pas encore enregistré : gardé sur
  // « mon ordinateur », chiffré comme la copie, pour le reprendre si l'onglet se ferme. Un achat enregistré compte (TVA,
  // stock, écritures) : un brouillon ne peut donc pas vivre parmi les achats ; il vit ici, et jamais pendant une lecture
  // pour le support. Effacé avec l'entreprise, à la déconnexion, et quand l'achat s'enregistre ou se jette.
  // (1.164.0, Skander le 27/10/2026 : « on va le mettre dans chaque parcours où on peut sortir ») Toute pièce neuve a le sien,
  // rangé par sa sorte (« achat », « devis », « facture »…) : un devis commencé ne remplace pas l'achat commencé.
  const SORTES = ['achat', 'devis', 'facture', 'avoir', 'proforma', 'commande', 'livraison', 'contrat', 'commandeF', 'ecriture', 'reception', 'inventaire'];
  /** @param {string} sorte */
  const sorteSure = (sorte) => (SORTES.includes(sorte) ? sorte : 'achat');
  /** @param {string} ent @param {unknown} contenu @param {string} [sorte] */
  async function garderBrouillon(ent, contenu, sorte = 'achat') { if (garde() && !enLecture) await garder('copies', `b:${sorteSure(sorte)}:${ent}`, contenu); }
  /** @param {string} ent @param {string} [sorte] */
  const relireBrouillon = async (ent, sorte = 'achat') => (garde() && !enLecture ? relire('copies', `b:${sorteSure(sorte)}:${ent}`) : null);
  /** @param {string} ent @param {string} [sorte] */
  async function effacerBrouillon(ent, sorte = 'achat') { if (!enLecture) await faire('copies', 'readwrite', (s) => s.delete(`b:${sorteSure(sorte)}:${ent}`)); }
  // Ce qui a été enregistré sans réseau (brique 73) : l'état du dossier que l'écran a enregistré, qui
  // part par rapport à la copie (ses révisions disent au serveur ce que le poste avait vu).
  /** @param {string} id @param {unknown} contenu */
  const ecrireAttente = async (id, contenu) => { if (garde()) await garder('attentes', id, contenu); };
  /** @param {string} id */
  const lireAttente = async (id) => (garde() ? relire('attentes', id) : null);
  /** @param {string} id */
  const effacerAttente = async (id) => { await faire('attentes', 'readwrite', (s) => s.delete(id)); };
  // Tout ce que le poste garde : les copies, ce qui attend, la clé, et le souvenir de la dernière entreprise.
  async function effacer() {
    if (enLecture) return;
    efface = true;
    cleEnCours = null;
    try { localStorage.removeItem(DERNIERE); localStorage.removeItem('skanfact.poste_de'); } catch { /* rien à retirer */ }
    // (1.388.99) Et ce qui nomme ou désigne une entreprise : son identifiant, le dernier contact, les pages vues, les
    // compteurs de la caisse et des pièces emportées ; dans l'onglet, l'endroit où l'on était et l'adresse à rouvrir.
    // Restent les réglages d'affichage (le thème, la barre repliée), qui ne disent rien de personne.
    try {
      for (const k of ['skanfact.entreprise', CONTACT, 'skanfact.recents', 'skanfact.modules']) localStorage.removeItem(k);
      for (const k of Object.keys(localStorage)) if (/^skanfact\.(caisse|emportes)\./.test(k)) localStorage.removeItem(k);
      sessionStorage.removeItem('skanfact.ou_j_etais');
    } catch { /* rien à retirer */ }
    // Bloquée, la suppression attend que la lecture en cours se referme (quelques millisecondes) : on l'attend un
    // instant, plutôt que de partir en la laissant derrière soi. Bornée : un autre onglet figé ne retient pas la page.
    await new Promise((ok) => {
      const r = indexedDB.deleteDatabase(BASE);
      r.onsuccess = r.onerror = () => ok(undefined);
      r.onblocked = () => setTimeout(() => ok(undefined), 2000);
    });
    // (1.390.370) Les photos des articles que la caisse gardait pour le hors-ligne (modules/caisse/pont).
    try { await caches.delete('skanfact-photos'); } catch { /* pas de réserve ici */ }
  }
  // Ce que le poste garde d'UNE entreprise (brique 76 : la personne n'en fait plus partie) : sa copie,
  // ce qui l'attendait, et le souvenir de l'avoir ouverte en dernier. Les autres entreprises restent.
  /** @param {string} id */
  async function effacerEntreprise(id) {
    if (enLecture) return;
    await faire('copies', 'readwrite', (s) => s.delete(id));
    for (const sorte of SORTES) await faire('copies', 'readwrite', (s) => s.delete(`b:${sorte}:${id}`));
    for (const k of [id, `${id}#refuses`]) await faire('attentes', 'readwrite', (s) => s.delete(k));
    try { if (localStorage.getItem(DERNIERE) === id) localStorage.removeItem(DERNIERE); } catch { /* rien à retirer */ }
  }

  // ── Les limites du hors-ligne (brique 75 ; docs/hors-ligne.md, H11 et H12) ────────────────────
  // Le stockage persistant (04 § 4) : sans lui, le navigateur peut vider ce que le poste garde
  // (Safari après sept jours sans visite, Chromium quand le disque se remplit). Demandé sur « mon
  // ordinateur ». (1.390.384, essai du 23/12/2026) Refusé, le poste garde quand même : refuser perdait à coup sûr, page
  // fermée, ce que le navigateur aurait gardé presque toujours — le téléphone d'un artisan, la caisse d'une boutique en
  // pleine vente. L'écran dit ce qui peut l'effacer d'ici le retour du réseau.
  /** @type {boolean | null} */ let persistant = null;
  if (garde() && navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => p || navigator.storage.persist()).then((p) => { persistant = p; }, () => { persistant = false; });
  }
  // Les droits gardés hors ligne (04 § 7, 03 D8) : 72 heures depuis le dernier contact avec le
  // serveur. Au-delà, on consulte, et ce qui attend partira ; rien de neuf ne s'enregistre.
  const CONTACT = 'skanfact.dernier_contact';
  const DROITS_MS = 72 * 3600 * 1000;
  const FRAGILE = 'D\'ici là, ne vide pas les données de ce navigateur : elles y sont.';
  const DROITS = 'Plus de 72 heures sans contact avec le serveur : rien de neuf ne s\'enregistre sur ce poste tant qu\'il n\'a pas revu tes droits ; tu consultes.';
  // Ce qui empêche d'enregistrer sans réseau sur « mon ordinateur », ou null (l'ordinateur d'un
  // autre, lui, ne garde jamais rien : c'est dit ailleurs).
  /** @returns {string | null} */
  function limite() {
    if (!garde()) return null;
    let c = 0;
    try { c = Number(localStorage.getItem(CONTACT)) || 0; } catch { /* sans mémoire : pas de limite de durée */ }
    return c && Date.now() - c > DROITS_MS ? DROITS : null;
  }
  // Le poste qui tient la caisse (brique 120 ; 04 § 7) : 7 jours sans le serveur au plus pour encaisser sans réseau
  // (À VÉRIFIER avec le cahier NACEF). Au-delà, la caisse s'arrête d'encaisser, et le dit.
  const CAISSE_MS = 7 * 24 * 3600 * 1000;
  const CAISSE = 'Plus de 7 jours sans contact avec le serveur : la caisse n\'encaisse plus sans réseau. Une connexion, même courte, la débloque. Rien n\'a été vendu.';
  /** @returns {string | null} */
  function limiteCaisse() {
    if (!garde()) return null;
    let c = 0;
    try { c = Number(localStorage.getItem(CONTACT)) || 0; } catch { /* sans mémoire : pas de limite de durée */ }
    return c && Date.now() - c > CAISSE_MS ? CAISSE : null;
  }

  // ── Le bandeau ────────────────────────────────────────────────────────────────────────────
  const style = document.createElement('style');
  style.textContent = `#poste-bandeau { position: fixed; top: 0; left: 0; right: 0; z-index: 9999; display: flex; gap: 12px; align-items: center;
    justify-content: center; flex-wrap: wrap; padding: 6px 16px; font: 13px/1.4 system-ui, sans-serif; background: #fff4e0; color: #5b3a00;
    border-bottom: 1px solid #f0c77a; } #poste-bandeau[hidden] { display: none; }
    #poste-bandeau.discret { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; } #poste-bandeau.revenu { background: #e6f5f3; color: #0b5f57; border-color: #9fd9d1; }
    #poste-bandeau button { font: inherit; padding: 2px 10px; border-radius: 6px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
    body.dark #poste-bandeau { background: #3a2a0c; color: #ffd796; border-color: #6b4d17; } body.dark #poste-bandeau.revenu { background: #0d3532; color: #9fe3d8; border-color: #1f5f58; }`; // (issue 18, ENT2-9) le bandeau suit le thème sombre
  document.head.appendChild(style);
  /** @type {HTMLElement | null} */ let bandeau = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let effacement;
  // Sa hauteur, pour les pages qui tiennent tout l'écran (la caisse tactile, caisse.css) : elles se poussent dessous, et
  // leur barre du haut reste à portée du doigt (vu au test de la caisse sans réseau, 05/10/2026).
  const hauteur = () => document.documentElement.style.setProperty('--poste-bandeau-h', `${bandeau && !bandeau.hidden && !bandeau.classList.contains('discret') ? bandeau.offsetHeight : 0}px`);
  const heure = (/** @type {number} */ t) => { const d = new Date(t); return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`; };
  // (1.390.391) « Hors ligne depuis 1 h 34 » se lisait comme une durée : ici, l'heure s'écrit « 01:34 ».
  const aLHeure = (/** @type {number} */ x) => new Date(x).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const jour = (/** @type {number} */ t) => { const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
  const esc = (/** @type {string} */ x) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  /** @param {string} html @param {boolean} [revenu] */
  // `discret` (1.155.0) : la barre montre l'état ; le bandeau ne se voit plus, il reste lu par un lecteur d'écran.
  function poser(html, revenu = false, discret = false) {
    clearTimeout(effacement);
    if (!bandeau) {
      bandeau = document.createElement('div');
      bandeau.id = 'poste-bandeau';
      bandeau.setAttribute('role', 'status');
      (document.body || document.documentElement).appendChild(bandeau);
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(hauteur).observe(bandeau);
    }
    bandeau.className = `${revenu ? 'revenu' : ''}${discret ? ' discret' : ''}`.trim();
    bandeau.innerHTML = html;
    bandeau.hidden = false;
    hauteur();
  }
  const cacher = () => { clearTimeout(effacement); if (bandeau) { bandeau.hidden = true; hauteur(); } };
  // Un bouton du bandeau qui recharge la page (ce que le serveur a).
  const RECHARGER = '<button type="button" id="poste-recharger">Recharger</button>';
  const recharger = () => { const b = document.getElementById('poste-recharger'); if (b) b.onclick = () => location.reload(); };

  /** @type {number | null} */ let horsLigneDepuis = null;
  /** @type {number | null} */ let copieLue = null;
  // (01/01/2027, H20) Ouverte sur la copie, l'entreprise prend d'elle-même, au retour, ce que les autres ont fait depuis (pont.js, `voirAilleurs`) : rien à recharger.
  let suit = false;
  // La page close par un message qui l'explique (rien à montrer : `sansCopie` ; la fin : `conclure`) : plus rien ne le
  // recouvre. Une lecture partie EN MÊME TEMPS que le dossier (docs/leger.md, S2) échoue parfois après lui, sans réseau :
  // son « Hors ligne depuis… » disait « ce que tu vois reste à l'écran » sur un écran vide, à la place de la raison (vu
  // le 13/10/2026 : « sur l'ordinateur d'un autre, rien n'est gardé » remplacé, tests/web/hors-ligne.test.ts).
  let close = false;
  // Ce qui attend le réseau (brique 73) : s'il y en a, et combien de pièces ou de fiches (les réglages
  // du dossier qui changent avec elles ne se comptent pas : on dit ce que la personne a fait).
  let attend = false;
  let enAttente = 0;
  const EN_ROUTE = 15_000;
  // (1.104.0) Le Cabinet se consulte sans réseau ; (1.105.0) il n'y enregistre que sa saisie au brouillard (H15) : le
  // bandeau dit ce qui se garde, et compte des écritures.
  let cabinet = false;
  const attendent = (/** @type {number} */ n) => (cabinet ? (n > 1 ? `${n} écritures attendent le réseau : gardées sur ce poste, elles partiront seules à son retour.`
    : 'Une écriture attend le réseau : gardée sur ce poste, elle partira seule à son retour.')
    : n > 1 ? `${n} changements attendent le réseau : gardés sur ce poste, ils partiront seuls à son retour.`
      : n === 1 ? 'Un changement attend le réseau : gardé sur ce poste, il partira seul à son retour.'
        : 'Tes changements attendent le réseau : gardés sur ce poste, ils partiront seuls à son retour.');
  // Le réseau manque : on le dit, avec ce qu'on voit (la copie de ce poste, et de quand) et ce qui attend.
  /** @param {{ copieLe?: number, suit?: boolean }} [o] */
  function horsLigne(o = {}) {
    if (close) return;
    if (o.copieLe) { copieLue = o.copieLe; suit = !!o.suit; }
    const neuve = horsLigneDepuis === null;
    if (horsLigneDepuis === null) { horsLigneDepuis = Date.now(); setTimeout(guetterLeRetour, 3_000, horsLigneDepuis); }
    const vu = copieLue ? `Tu consultes la copie de ce poste, du ${jour(copieLue)} à ${heure(copieLue)}.` : 'Ce que tu vois reste à l\'écran.';
    const l = limite(), fragile = persistant === true ? '' : ` ${FRAGILE}`;
    const suite = !garde() ? 'Enregistrer demande le réseau : sur l\'ordinateur d\'un autre, rien n\'est gardé sur le poste.'
      : attend ? `${attendent(enAttente)}${l ? ` ${l}` : fragile}`
      : cabinet ? l || 'Ta saisie au brouillard se garde sur ce poste et partira seule au retour du réseau ; le reste demande le réseau.'
        : l || 'Ce que tu enregistres se garde sur ce poste, et partira seul au retour du réseau.';
    texteHors = `Hors ligne depuis ${aLHeure(horsLigneDepuis)}. ${vu} ${suite}`;
    // (1.155.0, maquettes) Avec la barre, l'état se lit dans sa puce « Hors ligne » (la phrase entière en bulle) et chaque
    // page dit ce qu'il change pour elle (« Pas de réseau : l'émission attend la connexion ») : plus de second bandeau en
    // haut de l'écran. Sans la barre (la caisse, une page à part), le bandeau reste.
    poser(`<span><strong>Hors ligne depuis ${aLHeure(horsLigneDepuis)}.</strong> ${vu} ${suite}</span>`, false, barreVisible());
    signaler();
    // (H20) Le navigateur n'a pas vu cette coupure-là : les pages qui suivent le réseau (un bandeau, un geste éteint) l'apprennent d'ici.
    if (neuve && navigator.onLine !== false) window.dispatchEvent(new Event('offline'));
  }
  const barreVisible = () => !!document.body && document.body.classList.contains('avec-barre') && !document.body.classList.contains('mode-caisse');
  // La barre (plateforme/barre.js) dit l'état du poste dans sa puce « Hors ligne · N en attente » : un événement, et
  // l'état à la demande. Rien d'autre ne change.
  /** @type {string} */ let texteHors = '';
  const etat = () => ({ hors: horsLigneDepuis !== null && !close, attente: attend ? enAttente : 0, texte: horsLigneDepuis !== null && !close ? texteHors : '', garde: garde() });
  const signaler = () => window.dispatchEvent(new CustomEvent('skanposte', { detail: etat() }));
  // Le nombre de changements gardés sur le poste, que le bandeau dit tant que le réseau manque.
  /** @param {number} n */
  function attente(n) { attend = n > 0 || !cabinet; enAttente = n; if (horsLigneDepuis !== null) horsLigne(); else signaler(); }
  // Le réseau est revenu : ce qui attendait part (le point de contact s'en charge, `auRetour`). Si
  // l'écran montre la copie du poste, un bouton recharge ce que le serveur a.
  /** @type {(() => void) | null} */ let quandRevenu = null;
  // `serveur` : le serveur a répondu (le point de contact l'appelle ainsi) ; sinon, le navigateur dit
  // seulement que le réseau revient — un portail d'hôtel, un serveur en panne : ce n'est pas un contact.
  /** @param {boolean} [serveur] */
  function enLigne(serveur = true) {
    // Le serveur a répondu : les droits gardés hors ligne repartent pour 72 heures (04 § 7).
    if (serveur) { signe(); try { localStorage.setItem(CONTACT, String(Date.now())); } catch { /* sans mémoire : pas de limite de durée */ } }
    if (horsLigneDepuis === null || close) return;
    // (1.390.491) Une réponse déjà en route quand le réseau tombe n'est pas son retour : le navigateur dit toujours qu'il n'y
    // en a pas. Elle effaçait « Hors ligne » jusqu'à la requête suivante. Passé quinze secondes, plus rien n'était en route :
    // une réponse prouve alors le réseau, quoi qu'en dise le navigateur.
    if (serveur && navigator.onLine === false && Date.now() - horsLigneDepuis < EN_ROUTE) return;
    revenir(serveur);
  }
  // `dire` : le navigateur n'a pas vu ce retour (il n'avait pas vu la coupure). Ce qui attend son signal l'a donc d'ici : les règles du jour, une photo à joindre,
  // la messagerie (H20).
  /** @param {boolean} dire */
  function revenir(dire) {
    horsLigneDepuis = null;
    signaler();
    if (quandRevenu) quandRevenu();
    if (dire) window.dispatchEvent(new Event('online'));
    if (attend) { poser(`<span>Le réseau est revenu : ${cabinet ? (enAttente === 1 ? 'ton écriture part' : 'tes écritures partent') : enAttente === 1 ? 'ton changement part' : 'tes changements partent'}…</span>`, true); return; }
    if (!copieLue || suit) { cacher(); return; }
    proposerDeRecharger();
  }
  function proposerDeRecharger() {
    poser(`<span>Le réseau est revenu. Recharge pour voir ce que les autres ont fait depuis ta copie.</span>${RECHARGER}`, true);
    recharger();
  }
  // (H20) Ce que les autres ont fait depuis la copie est entré dans la page ; ou le serveur ne sait pas compléter cette copie-là, et la page se recharge.
  /** @param {boolean} pris */
  function aJour(pris) {
    suit = false;
    if (pris) { copieLue = null; return; }
    if (!bandeau || bandeau.hidden) { proposerDeRecharger(); return; }
    clearTimeout(effacement);   // il dit déjà ce qui est parti : le bouton s'y ajoute
    bandeau.insertAdjacentHTML('beforeend', RECHARGER);
    recharger();
  }
  // Ce qui attendait est parti : on le dit (et, si une pièce avait changé ailleurs, ce qui en a été fait).
  // (1.390.384) `dits` : ce que la fusion n'a pas pu garder (un paiement de trop, un numéro de devis changé), en phrases.
  /** @param {number} n @param {number} [conflits] @param {boolean} [sortie] @param {string[]} [dits] */
  function envoye(n, conflits = 0, sortie = false, dits = []) {
    attend = false; enAttente = 0;
    const pieces = conflits > 1 ? `${conflits} pièces avaient changé ailleurs` : 'Une pièce avait changé ailleurs';
    const faits = n > 1 ? `tes ${n} changements faits hors ligne sont enregistrés` : n === 1 ? 'ton changement fait hors ligne est enregistré' : 'tes changements faits hors ligne sont enregistrés';
    poser(`<span>${sortie ? (n > 1 ? `Tes ${n} changements enregistrés quand ta session s'est fermée sont arrivés sur le serveur.` : 'Ce que tu enregistrais quand ta session s\'est fermée est arrivé sur le serveur.') : `Le réseau est revenu : ${faits}.`}${conflits
      ? ` ${pieces} : la version du serveur est gardée, la tienne est mise de côté, rien n'est perdu.` : ''}${dits.length ? ` <strong>${dits.map(esc).join(' ')}</strong>` : ''}</span>${copieLue && !suit ? RECHARGER : ''}`, true);
    recharger();
    // Tout est passé, et il n'y a rien à faire : le bandeau restait en haut de la page jusqu'au rechargement.
    if (!conflits && !dits.length && (!copieLue || suit)) effacement = setTimeout(cacher, 8_000);
  }
  // (H21) Ce qui attendait est arrivé au serveur, et il ne l'a pas pris : ce n'est plus le réseau qui manque. Le bandeau le dit, à la suite de ce qui vient
  // d'être enregistré, et reste jusqu'au geste.
  /** @param {number} n @param {string} suite ce qui va se passer @param {string} bouton @param {() => void} geste */
  function retenus(n, suite, bouton, geste) {
    if (close || horsLigneDepuis !== null) return;
    const passes = bandeau && !bandeau.hidden && !attend && bandeau.classList.contains('revenu') ? (bandeau.querySelector('span') || { outerHTML: '' }).outerHTML : '';
    poser(`${passes}<span><strong>${n > 1 ? `${n} changements faits hors ligne ne sont pas enregistrés` : n === 1 ? 'Un changement fait hors ligne n\'est pas enregistré' : 'Ce que tu as changé hors ligne n\'est pas enregistré'}.</strong> ${
      n > 1 ? 'Ils restent gardés' : n === 1 ? 'Il reste gardé' : 'C\'est gardé'} sur ce poste${suite}.</span><button type="button" id="poste-retenus">${esc(bouton)}</button>`);
    const b = document.getElementById('poste-retenus');
    if (b) b.onclick = () => { cacher(); geste(); };
  }
  // (1.105.0) Les écritures du Cabinet faites hors ligne sont parties (H15) : on le dit, et ce que le serveur a refusé
  // reste au brouillard de ce poste, avec sa raison.
  /** @param {number} n @param {number} refusees */
  function envoyeEcritures(n, refusees) {
    attend = false; enAttente = 0;
    const faites = n > 1 ? `tes ${n} écritures faites hors ligne sont au brouillard` : n === 1 ? 'ton écriture faite hors ligne est au brouillard' : '';
    const refus = refusees > 1 ? `${refusees} écritures ne sont pas entrées : elles restent au brouillard de ce poste, avec la raison du refus ; reprends-les dans la grille, ou supprime-les.`
      : refusees === 1 ? 'Une écriture n\'est pas entrée : elle reste au brouillard de ce poste, avec la raison du refus ; reprends-la dans la grille, ou supprime-la.' : '';
    poser(`<span>Le réseau est revenu${faites ? ` : ${faites}.` : '.'}${refus ? ` ${refus}` : ''}</span><button type="button" id="poste-recharger">Recharger</button>`, true);
    recharger();
  }
  // Une question posée dans le bandeau, avant un geste qui perdrait quelque chose (ce qui détruit demande).
  /** @param {string} question @param {string} oui @param {string} non @returns {Promise<boolean>} */
  function demander(question, oui, non) {
    return new Promise((ok) => {
      poser(`<span><strong>${esc(question)}</strong></span><button type="button" id="poste-non">${esc(non)}</button><button type="button" id="poste-oui">${esc(oui)}</button>`);
      const fin = (/** @type {boolean} */ r) => { if (horsLigneDepuis !== null) horsLigne(); else cacher(); ok(r); };
      const n = document.getElementById('poste-non'); if (n) n.onclick = () => fin(false);
      const o = document.getElementById('poste-oui'); if (o) o.onclick = () => fin(true);
    });
  }
  // ── L'ouverture (1.136.0 ; UX 2, docs/hors-ligne.md) ─────────────────────────────────────────────
  // Tant que le serveur n'a pas rendu ce que la page attend pour son premier dessin, l'écran restait blanc (le Cabinet), ou
  // une barre sans menu (l'entreprise) : rien ne disait que ça venait. Au-delà de 400 ms (une ouverture rapide ne clignote
  // pas), la page le dit ; au-delà de 10 secondes, que c'est plus long que d'habitude. Un refus du serveur à l'ouverture
  // (une erreur de notre côté) laissait l'écran blanc pour toujours : il le dit, avec « Réessayer » et la page d'état.
  style.textContent += ` #poste-ouverture { position: fixed; inset: var(--poste-bandeau-h, 0px) 0 0 0; z-index: 9998; display: grid;
    place-items: center; padding: 16px; background: var(--bg, #f5f7fa); color: var(--text, #1b2430); font: 15px/1.5 var(--sb-police, system-ui, sans-serif); }
    #poste-ouverture > div { max-width: 34em; text-align: center; display: grid; gap: 10px; justify-items: center; }
    #poste-ouverture p { margin: 0; } #poste-ouverture .po-petit { font-size: 13px; color: var(--muted, #7b8794); }
    #poste-ouverture .po-roue { width: 28px; height: 28px; border-radius: 50%; border: 3px solid var(--line, #d6dde5);
      border-top-color: var(--primary, #0f9d8f); animation: po-tourne .9s linear infinite; }
    @keyframes po-tourne { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { #poste-ouverture .po-roue { animation-duration: 3s; } }
    #poste-ouverture .po-gestes { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 4px; }
    #poste-ouverture button, #poste-ouverture a { font: inherit; font-size: 14px; padding: 7px 14px; border-radius: 8px; cursor: pointer;
      border: 1px solid var(--line, #d6dde5); background: transparent; color: inherit; text-decoration: none; }
    #poste-ouverture button { background: var(--primary, #0f9d8f); border-color: var(--primary, #0f9d8f); color: #fff; }
    #poste-ouverture .po-carte { display: grid; gap: 12px; justify-items: center; padding: 28px 24px; border-radius: 14px;
      background: var(--card, #fff); border: 1px solid var(--line, #d6dde5); box-shadow: 0 8px 28px rgba(15, 30, 45, .08); }
    #poste-ouverture .po-marque { font-weight: 700; font-size: 17px; letter-spacing: .01em; color: var(--primary, #0f9d8f); }`;
  /** @type {HTMLElement | null} */ let ouvertureEl = null;
  /** @type {ReturnType<typeof setTimeout>[]} */ let ouvertureMinuteurs = [];
  /** @param {string} html @param {boolean} [alerte] */
  function poserOuverture(html, alerte = false) {
    if (!ouvertureEl) {
      ouvertureEl = document.createElement('div');
      ouvertureEl.id = 'poste-ouverture';
      (document.body || document.documentElement).appendChild(ouvertureEl);
    }
    ouvertureEl.setAttribute('role', alerte ? 'alert' : 'status');
    ouvertureEl.innerHTML = `<div>${html}</div>`;
  }
  function finOuverture() {
    ouvertureMinuteurs.forEach((m) => clearTimeout(m));
    ouvertureMinuteurs = [];
    if (ouvertureEl) { ouvertureEl.remove(); ouvertureEl = null; }
  }
  /** @param {string} quoi « ton entreprise », « ton cabinet » */
  function ouverture(quoi) {
    finOuverture();
    // (1.155.0, maquette « chargement ») Une pièce ouverte par son adresse se dessine déjà en squelette, qui dit lui-même
    // quand la connexion est lente : le voile plein écran le cacherait.
    if (document.querySelector('#view .sq-page')) return;
    const titre = `<div class="po-roue" aria-hidden="true"></div><p><strong>Ouverture de ${esc(quoi)}…</strong></p>`;
    ouvertureMinuteurs = [
      setTimeout(() => poserOuverture(titre), 400),
      setTimeout(() => poserOuverture(`${titre}<p class="po-petit" id="po-lent">C'est plus long que d'habitude : la connexion est peut-être lente. Rien n'est perdu ; la page s'ouvre dès que le serveur répond.</p>`), 10_000),
    ];
  }
  /** @param {string} quoi @param {unknown} e l'erreur du serveur (son message, quand il en a un) */
  function echecOuverture(quoi, e) {
    finOuverture();
    // La page est déjà close par un bandeau qui dit pourquoi (un appareil retiré, une entreprise qui n'est plus
    // ouverte) : son « Réessayer » suffit ; en ajouter un second, plein écran, cachait la raison (vu sur GitHub, 1.136.0).
    if (close) { return; }
    const motif = e instanceof Error && e.message ? e.message : 'Le serveur a rencontré une erreur.';
    poserOuverture(`<p><strong>SkanFact n'a pas pu ouvrir ${esc(quoi)}.</strong></p><p id="po-motif">${esc(motif)}</p>
      <p class="po-petit">Rien n'est perdu : ce qui était enregistré l'est toujours. Si ça dure, la page d'état dit si SkanFact a un souci en ce moment.</p>
      <div class="po-gestes"><button type="button" id="po-reessayer">Réessayer</button><a href="/etat" target="_blank" rel="noopener">Voir la page d'état</a></div>`, true);
    const b = document.getElementById('po-reessayer');
    if (b) b.onclick = () => location.reload();
  }

  // (DIR-14, issue 8) Une page qui ne s'ouvrira jamais se ferme EN ENTIER : le bandeau laissait la coquille dessous (menu,
  // « Créer »), cliquable pour rien. La page pleine dit pourquoi, offre l'autre compte, et ramène à sa propre entreprise.
  /** @param {string} texte @param {{ libelle: string, geste: () => void }} [autre] */
  function refuser(texte, autre) {
    finOuverture();
    close = true;
    // (1.390.167, DIR-14) Une carte, le nom de l'application en tête ; et le lien dit où il mène : l'entrée, qui ouvre ses
    // propres entreprises (il en a peut-être plusieurs — « mon entreprise » ne disait pas laquelle).
    poserOuverture(`<div class="po-carte"><p class="po-marque">SkanFact</p><p><strong>${esc(texte)}</strong></p><div class="po-gestes">${autre ? `<button type="button" id="poste-autre">${esc(autre.libelle)}</button>` : ''}<a href="/" id="poste-continuer">Revenir à mes entreprises</a></div></div>`, true);
    const b = document.getElementById('poste-continuer');
    if (b) b.onclick = (e) => { e.preventDefault(); location.replace('/'); };
    const a = document.getElementById('poste-autre');
    if (a && autre) a.onclick = () => autre.geste();
  }
  // Ce qui clôt la page (brique 76), et le bouton qui continue, vers l'entrée. (1.100.0) `autre` : un second geste, avant
  // « Continuer » (« Me connecter avec un autre compte », quand la page est ouverte dans le navigateur d'un autre compte).
  /** @param {string} texte @param {{ libelle: string, geste: () => void }} [autre] */
  function conclure(texte, autre) {
    finOuverture();
    close = true;
    poser(`<span><strong>${esc(texte)}</strong></span>${autre ? `<button type="button" id="poste-autre">${esc(autre.libelle)}</button>` : ''}<button type="button" id="poste-continuer">Continuer</button>`);
    const b = document.getElementById('poste-continuer');
    if (b) b.onclick = () => location.replace('/');
    const a = document.getElementById('poste-autre');
    if (a && autre) a.onclick = () => autre.geste();
  }
  // Hors ligne, sans rien à montrer : la raison, et le bouton qui réessaie.
  /** @param {string} motif */
  function sansCopie(motif) {
    finOuverture();
    close = true;
    poser(`<span><strong>${motif.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</strong></span><button type="button" id="poste-reessayer">Réessayer</button>`);
    const b = document.getElementById('poste-reessayer');
    if (b) b.onclick = () => location.reload();
  }
  // Une annonce (brique 74 bis) : ce qui attend une décision, et le bouton qui y mène. Elle ne couvre
  // jamais ce que le bandeau dit déjà (le réseau, ce qui attend).
  /** @param {string} texte @param {string} bouton @param {() => void} geste */
  function annoncer(texte, bouton, geste) {
    if (bandeau && !bandeau.hidden) return;
    poser(`<span>${esc(texte)}</span><button type="button" id="poste-annonce">${esc(bouton)}</button>`, true);
    const b = document.getElementById('poste-annonce');
    if (b) b.onclick = () => { cacher(); geste(); };
  }
  // ── Le réseau qui se tait (01/01/2027 ; docs/hors-ligne.md, H20) ───────────────────────────────
  // Le réseau peut être là et ne plus rien donner (une antenne saturée) : le navigateur attend alors une minute et plus, la page avec lui, et ce qu'on vient
  // d'enregistrer n'est gardé nulle part. Passé `patience` millisecondes sans que le serveur ait rien donné, à cette demande ni à une autre, on fait comme sans
  // réseau. La demande continue : sa réponse, même tardive, dit que le réseau repasse. Le silence une fois constaté, quatre secondes suffisent, jusqu'à ce que le
  // serveur réponde ; il l'est déjà quand la page elle-même a tardé (sw.js l'a rendue de sa copie), ou quand l'entrée l'a noté (web/src/api.ts).
  // `octets` : ce qui part, à dix kilo-octets la seconde au moins. `sinon` : ce que l'appareil garde à la place de la réponse ; il se montre plus vite encore,
  // et s'il n'y en a pas, on attend toujours.
  const SILENCE = 'skanfact.silence';
  let dernierSigne = 0, silence = false;
  try {
    const page = /** @type {PerformanceNavigationTiming | undefined} */ (performance.getEntriesByType('navigation')[0]);
    silence = (!!page && page.responseStart > 4_500) || Date.now() - Number(sessionStorage.getItem(SILENCE)) < 60_000;
  } catch { /* sans stockage : le premier silence se constate ici */ }
  function signe() {
    dernierSigne = Date.now();
    if (!silence) return;
    silence = false;
    try { sessionStorage.removeItem(SILENCE); } catch { /* rien de noté */ }
  }
  /** @template T @param {Promise<T>} demande @param {number} patience @param {{ octets?: number, sinon?: () => Promise<unknown> }} [o] @returns {Promise<T>} */
  function sansSilence(demande, patience, { octets = 0, sinon } = {}) {
    const debut = Date.now(), reste = () => (!silence ? patience : sinon ? 2_000 : 4_000) + octets / 10 - (Date.now() - Math.max(debut, dernierSigne));
    return new Promise((ok, non) => {
      let minuteur = setTimeout(async function veiller() {
        if (reste() > 0) { minuteur = setTimeout(veiller, reste()); return; }
        silence = true;
        const remplacee = !sinon || !!(await sinon().catch(() => null));
        if (remplacee || !ouvertureMinuteurs.length) horsLigne();   // une page qui s'ouvre dit déjà qu'elle attend
        if (remplacee) non(Object.assign(new Error('Le réseau ne répond pas : réessaie dans un instant.'), { horsLigne: true }));
      }, reste());
      demande.then(ok, non).finally(() => clearTimeout(minuteur));
    });
  }
  // Le corps d'une réponse, morceau par morceau : chacun est un signe. Un gros dossier sur une connexion lente n'est pas un silence.
  /** @param {Response} r @returns {Promise<string>} */
  async function lireTexte(r) {
    if (!r.body || !r.body.getReader) return r.text();
    const lecteur = r.body.getReader(), d = new TextDecoder();
    for (let texte = ''; ;) {
      const { done, value } = await lecteur.read();
      if (done) return texte + d.decode();
      signe();
      texte += d.decode(value, { stream: true });
    }
  }
  // Le serveur répond-il, là, tout de suite ? L'adresse la plus légère, sans compte. S'il répond, la page n'est plus hors ligne ; s'il se tait, elle l'est.
  /** @returns {Promise<boolean>} */
  async function repond() {
    const fin = new AbortController(), minuteur = setTimeout(() => fin.abort(), 4_000);
    const la = await fetch('/v1/connexion/options', { cache: 'no-store', signal: fin.signal }).then((r) => r.ok, () => false);
    clearTimeout(minuteur);
    if (la) signe();
    if (la && horsLigneDepuis !== null && !close) revenir(true);
    if (!la && horsLigneDepuis === null) horsLigne();
    return la;
  }
  // Hors ligne alors que le navigateur voit un réseau : rien ne dirait qu'il repasse. La page le demande donc, trois secondes après, puis toutes les dix secondes.
  /** @param {number} coupure la coupure qu'on guette : une autre a son propre guet */
  async function guetterLeRetour(coupure) {
    if (horsLigneDepuis !== coupure || close) return;
    if (navigator.onLine !== false && !document.hidden) await repond();
    if (horsLigneDepuis === coupure) setTimeout(guetterLeRetour, 10_000, coupure);
  }
  // Sans réseau : le navigateur le dit, ou le serveur ne répond plus. Les pages suivent cette réponse-là, comme la puce de la barre.
  const sansReseau = () => navigator.onLine === false || etat().hors;
  window.addEventListener('offline', () => horsLigne());
  window.addEventListener('online', () => enLigne(false));

  /** @type {any} */ (window).SkanPoste = {
    garde, ecrireCopie, lireCopie, garderLecture, relireLecture, oublierAutresDossiers, garderBrouillon, relireBrouillon, effacerBrouillon, ecrireAttente, lireAttente, effacerAttente, effacer, effacerEntreprise, conclure, refuser,
    sansSilence, lireTexte, repond, sansReseau, aJour, retenus, horsLigne, enLigne, sansCopie, attente, envoye, envoyeEcritures, demander, annoncer, limite, limiteCaisse, ouverture, finOuverture, echecOuverture,
    /** @param {() => void} f */ auRetour: (f) => { quandRevenu = f; },
    pourLeCabinet: () => { cabinet = true; },
    etat,
  };
})();
