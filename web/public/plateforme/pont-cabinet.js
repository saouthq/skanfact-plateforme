// @ts-check
// Le point de contact des écrans du Cabinet v10 avec le serveur de la plateforme (brique 37 ;
// docs/cabinet.md). Chargé AVANT le code du Cabinet (adaptation de cabinet/index.html), il pose
// `window.cabinet`, que le Cabinet lit comme son pont avec l'ordinateur. Ici :
//   - la session de la plateforme ouvre le cabinet (plus de mot de passe du cabinet) ;
//   - les dossiers sont le portefeuille du serveur (les mandats acceptés, les dossiers tenus) ;
//   - le livre d'un dossier est celui que le serveur tient pour l'entreprise : UNE comptabilité, que
//     le client et son cabinet lisent pareil (C2) ; il n'y a plus de paquets (C4) ;
//   - tout le reste répond honnêtement « pas encore dans la version en ligne : rien n'a été fait ».
(function () {
  'use strict';
  /** @type {string | null} */
  let jeton = null;
  // La session de l'onglet, ou celle gardée sur « mon ordinateur » (brique 72, docs/hors-ligne.md).
  try { jeton = sessionStorage.getItem('skanfact.jeton') || localStorage.getItem('skanfact.jeton'); } catch { /* stockage refusé : pas de session */ }
  const cabinetId = new URLSearchParams(location.search).get('c');
  if (!jeton || !cabinetId || !/^[0-9a-f-]{36}$/.test(cabinetId)) { location.replace('/'); return; }

  // L'écran écrit « v » devant : le numéro que le serveur a écrit dans la page (« 1.76.0 · 879fcb2 » : serveur/ecrans.ts),
  // comme l'entreprise le lit (pont.js, `updateVersion`) ; sans rien, « dev ». (1.76.0 — « v10 · en ligne » ne disait
  // rien de ce qui tourne, et l'entreprise d'à côté disait « v1.75.0 ».)
  // (1.77.0) Lue seulement là où une page existe : chargé hors d'une page (un bac à sable d'essai), « dev ».
  const VERSION = ((typeof document !== 'undefined' && typeof document.querySelector === 'function'
    && document.querySelector('meta[name="skanfact-code"]')?.getAttribute('content')) || 'dev').split(' · ')[0] || 'dev';
  const PAS_EN_LIGNE = 'Pas encore dans la version en ligne de SkanFact Cabinet : rien n\'a été fait.';
  // Une réponse qui ne vient pas du serveur (vu le 05/10/2026, côté entreprise : un relais qui coupe une demande trop
  // longue ; ou la page d'erreur du frontal pendant une installation) : jamais son texte brut à l'écran, la phrase de
  // plateforme/pont.js. Un 502, 503 ou 504 vide aussi : le serveur n'a pas répondu.
  const COUPE = 'Le serveur n\'a pas répondu à temps : réessaie dans un instant.';
  /** @param {Response} r @param {string} texte @returns {any} */
  function lire(r, texte) {
    try { if (!texte) throw new SyntaxError('vide'); return JSON.parse(texte); } catch {
      if (!texte && ![502, 503, 504].includes(r.status)) return {};
      throw new Error(COUPE);
    }
  }

  // La forme lisible d'un matricule fiscal, celle que le serveur garde (serveur/matricule.ts ; E4) : sept chiffres, la
  // lettre-clé (jamais I, O ni U), le code TVA, la catégorie et l'établissement, quelle que soit l'écriture. « » s'il est
  // vide, null s'il n'en est pas un. Le matricule part tel qu'il est écrit : le serveur le garde sous cette forme, ou le
  // refuse en disant pourquoi ; une liste collée se contrôle ici d'abord, rien n'étant écrit avant.
  /** @param {unknown} v @returns {string | null} */
  function mfLisible(v) {
    const c = String(v == null ? '' : v).toUpperCase().replace(/[\s/.\-_]/g, '');
    if (!c) return '';
    return /^[0-9]{7}[A-HJ-NP-TV-Z][A-Z]{2}[0-9]{3}$/.test(c) ? `${c.slice(0, 8)}/${c[8]}/${c[9]}/${c.slice(10)}` : null;
  }

  // (1.104.0) Le poste (plateforme/poste.js ; docs/hors-ligne.md, H14) : sur « mon ordinateur », chaque lecture faite en
  // ligne se garde, chiffrée ; sans réseau, le Cabinet se consulte sur elle, et le bandeau le dit. (1.105.0, H15) Sans
  // réseau, seule la saisie au brouillard s'enregistre (gardée chiffrée, elle part au retour) ; tout autre geste le dit.
  /** @type {any} */ const poste = /** @type {any} */ (window).SkanPoste || null;
  if (poste) poste.pourLeCabinet();
  // Le dernier appel a manqué le réseau : « Enregistrer et valider » le dit avant d'écrire quoi que ce soit.
  let sansReseau = false;
  // Le jour de Tunis d'un instant (maintenant par défaut), jamais le jour UTC (entre minuit et une heure, l'UTC dit la veille).
  const jourDeTunis = (/** @type {string | number | Date} */ quand = Date.now()) => new Date(quand).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
  // La plus ancienne lecture relue sur le poste depuis l'ouverture : le bandeau dit de quand date ce qu'on voit.
  /** @type {number | null} */ let copieLe = null;
  /** @param {string} methode @param {string} chemin @param {unknown} [corps] */
  async function appel(methode, chemin, corps) {
    /** @type {Record<string, string>} */
    const entetes = { authorization: `Bearer ${jeton}`, 'x-skanfact-code': (document.querySelector('meta[name="skanfact-code"]')?.getAttribute('content') || '').split(' ')[0]?.replace(/[^\w.-]/g, '') || '' }; // (1.388.76) la version de cet écran (base 0231)
    if (corps !== undefined) entetes['content-type'] = 'application/json';
    let r; const demander = async () => { const x = await fetch(`/v1${chemin}`, { method: methode, headers: entetes, cache: 'no-store', ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) }); return Object.assign(x, { texte: await (poste ? poste.lireTexte(x) : x.text()) }); }, gardee = async () => (methode === 'GET' && poste ? poste.relireLecture(cabinetId, chemin).catch(() => null) : null);
    try { // (01/01/2027, H20) un réseau qui se tait : la lecture gardée se montre, et une écriture du brouillard se garde (son identifiant est choisi ici : reçue deux fois, elle ne compte qu'une) ; le reste attend
      r = await (poste && (methode === 'GET' || (/\/compta\/ecritures$/.test(chemin) && /** @type {any} */ (corps)?.id)) ? poste.sansSilence(demander(), 8_000, methode === 'GET' ? { sinon: gardee } : {}) : demander());
    } catch (e) {
      sansReseau = true; const c = await gardee();
      if (c) {
        if (copieLe === null || c.le < copieLe) copieLe = c.le;
        poste.horsLigne({ copieLe });
        // Un refus lu en ligne (la paie hors du mandat) se refait à l'identique : l'écran le traite comme en ligne.
        if (c.contenu && c.contenu['~refus']) throw Object.assign(new Error(String(c.contenu.motif || '')), { statut: c.contenu['~refus'], champ: null, indisponible: false });
        return c.contenu;
      }
      if (poste) poste.horsLigne();
      throw Object.assign(new Error(methode !== 'GET' ? 'Hors ligne : rien n\'a été fait. Ce geste demande le réseau ; sans lui, le Cabinet se consulte, et seule la saisie au brouillard se garde sur ce poste.'
        : poste && poste.garde() ? 'Hors ligne, et ce poste n\'a pas encore lu cette page : ouvre-la une fois avec le réseau pour la consulter ensuite sans lui.'
          // (1.134.0) Sans réseau du tout, les mots du bandeau « Hors ligne » : « le serveur ne répond pas » faisait chercher
          // une panne chez SkanFact (UX 2, la Production hors ligne).
          : typeof navigator !== 'undefined' && navigator.onLine === false ? 'Pas de réseau pour lire cette page : réessaie quand la connexion revient.'
          : 'Le serveur ne répond pas : vérifie ta connexion, puis réessaie.', { cause: e }), { horsLigne: true, jamaisLue: methode === 'GET' && !!poste && poste.garde() });
    }
    sansReseau = false;
    if (poste) poste.enLigne();
    if (r.status === 401) { try { sessionStorage.setItem('skanfact.sortie', '1'); } catch { /* sans stockage */ } location.replace('/'); throw new Error('Ta session est terminée : reconnecte-toi.'); }
    /** @type {any} */
    const lu = lire(r, r.texte);
    if (r.status === 403 && lu.bouton === 'compte.code.configurer') { location.replace('/'); throw new Error(lu.motif); }
    // Un refus qui tient à un champ le nomme (E5) : l'écran marque sa case (le matricule déjà pris d'un dossier).
    // `indisponible` : ce serveur n'a pas l'outil (le PDF, docs/pdf.md) ; l'écran prend un autre chemin.
    // (1.104.0) Une lecture refusée (403 : la paie hors du mandat) se garde aussi : sans réseau, le même refus revient,
    // au lieu d'un « pas encore lu » qui fermait le livre entier.
    if (r.status === 403 && methode === 'GET' && poste) poste.garderLecture(cabinetId, chemin, { '~refus': 403, motif: typeof lu.motif === 'string' ? lu.motif : '' }).catch(() => { /* la prochaine lecture */ });
    if (!r.ok) throw Object.assign(new Error(typeof lu.motif === 'string' ? lu.motif : 'Le serveur a rencontré une erreur : réessaie dans un instant.'), { champ: typeof lu.champ === 'string' ? lu.champ : null, statut: r.status, indisponible: lu.indisponible === true });
    if (methode !== 'GET') gestesFaits++;
    else if (poste) poste.garderLecture(cabinetId, chemin, lu).catch(() => { /* sans copie, le hors-ligne attendra la prochaine lecture */ });
    return lu;
  }
  /** @type {any} */ (window).Socle?.declarer('pont', { appel }); // (1.332.0) le serveur des morceaux modules/<m>/pont/ (17 § 3.3)
  // (1.104.0) Les dossiers emportés (04 § 2 : par défaut, ses dossiers confiés, l'exercice en cours) : sur « mon
  // ordinateur », le livre de l'année de chacun se lit en arrière-plan, un dossier après l'autre, et se garde avec le reste.
  // Relu au plus toutes les six heures ; le réseau qui tombe en route l'arrête, l'ouverture suivante reprend.
  const EMPORTES = `skanfact.emportes.${cabinetId}`;
  let emportEnCours = false;
  async function emporter() {
    if (!poste || !poste.garde() || emportEnCours || !navigator.onLine) return;
    let le = 0;
    try { le = Number(localStorage.getItem(EMPORTES)) || 0; } catch { /* sans mémoire : on emporte */ }
    if (Date.now() - le < 6 * 3600 * 1000) return;
    emportEnCours = true;
    try {
      const annee = String(new Date().getFullYear());
      for (const id of [...dossiers.keys()]) {
        await pont.livres(id);
        await pont.livre(id, annee);
        await new Promise((ok) => setTimeout(ok, 150));
      }
      try { localStorage.setItem(EMPORTES, String(Date.now())); } catch { /* relu à la prochaine ouverture */ }
    } catch { /* le réseau est tombé, ou un dossier s'est refermé : l'ouverture suivante reprendra */ } finally { emportEnCours = false; }
  }
  // ── (1.105.0) La saisie au brouillard sans réseau (docs/hors-ligne.md, H15 ; cadrage 04 § 2 et § 4) ─────────────────
  // Sur « mon ordinateur », si le navigateur promet de garder et depuis moins de 72 heures (H11, H12) : l'écriture se garde
  // chiffrée sur le poste, avec un identifiant qu'il choisit, et se montre au brouillard, marquée. Au retour du réseau,
  // elle part, une après l'autre ; une réponse perdue en route la fait renvoyer, et le serveur ne la prend qu'une fois
  // (0163). Refusée (la période validée entre-temps, le mandat arrêté), elle reste au brouillard de ce poste avec sa
  // raison : on la reprend dans la grille, ou on la supprime. Valider demande le réseau : le numéro naît au serveur.
  const ATTENTE = `c:${cabinetId}`;
  /** @type {{ id: string, dossier: string, ecriture: any, le: number, refus?: string }[] | null} */
  let attentes = null;
  async function lesAttentes() {
    if (attentes === null) {
      const lu = poste ? await poste.lireAttente(ATTENTE).catch(() => null) : null;
      attentes = lu && Array.isArray(lu.contenu) ? lu.contenu : [];
    }
    return attentes || (attentes = []);
  }
  async function garderAttentes() {
    if (!poste || !attentes) return;
    if (attentes.length) await poste.ecrireAttente(ATTENTE, attentes); else await poste.effacerAttente(ATTENTE);
    poste.attente(attentes.filter((x) => !x.refus).length);
  }
  // Un identifiant choisi par le poste : un uuid v7 (l'heure en tête, comme ceux du serveur).
  function idDuPoste() {
    const o = crypto.getRandomValues(new Uint8Array(16));
    let t = Date.now();
    for (let i = 5; i >= 0; i--) { o[i] = t % 256; t = Math.floor(t / 256); }
    o[6] = ((o[6] ?? 0) & 0x0f) | 0x70; o[8] = ((o[8] ?? 0) & 0x3f) | 0x80;
    const h = [...o].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  // Une écriture gardée, dans la forme d'une écriture lue au serveur : le livre la montre au brouillard, marquée.
  /** @param {{ id: string, ecriture: any, refus?: string }} x */
  const commeLue = (x) => ({
    id: x.id, journal: x.ecriture.journal, date: x.ecriture.date, piece: x.ecriture.piece || null, libelle: x.ecriture.libelle || '', statut: 'brouillard', numero: null,
    chaine: null, origine: { type: 'saisie', id: x.id }, tiers: null, tiersNom: null, revision: 1, valideeLe: null, contrepassee: false, extournee: false,
    lignes: (x.ecriture.lignes || []).map((/** @type {any} */ l, /** @type {number} */ i) => ({ id: `${x.id}-${i}`, compte: l.compte, libelle: l.libelle || x.ecriture.libelle || '',
      debit: l.debit || '0', credit: l.credit || '0', tauxTva: null, tiers: l.tiers || null, lettre: null })),
    attente: true, refus: x.refus || '',
  });
  // Sans réseau : la garder, si le poste le peut ; sinon, la raison (rien n'est enregistré).
  /** @param {string} dossier @param {string} id @param {any} ecriture */
  async function garderSansReseau(dossier, id, ecriture) {
    const raison = !poste || !poste.garde() ? 'Sur l\'ordinateur d\'un autre, rien ne se garde sur le poste : la saisie demande le réseau.' : poste.limite();
    if (raison) throw Object.assign(new Error(`Hors ligne : rien n'a été enregistré. ${raison}`), { horsLigne: true });
    (await lesAttentes()).push({ id, dossier, ecriture, le: Date.now() });
    await garderAttentes();
  }
  // L'envoi d'une écriture gardée : partie (true), le réseau manque encore (false), ou refusée (sa raison, levée).
  /** @param {{ id: string, dossier: string, ecriture: any, refus?: string }} x */
  async function envoyerUne(x) {
    try {
      await appel('POST', `/entreprises/${x.dossier}/compta/ecritures`, { ...x.ecriture, id: x.id });
    } catch (e) {
      const statut = Number(/** @type {any} */ (e).statut) || 0;
      // Le réseau, ou un serveur en panne (5xx) : elle attend encore. Un refus (4xx) se garde avec sa raison.
      if (/** @type {any} */ (e).horsLigne || statut < 400 || statut >= 500) return false;
      x.refus = e instanceof Error ? e.message : String(e);
      await garderAttentes();
      throw e;
    }
    attentes = (attentes || []).filter((y) => y.id !== x.id);
    await garderAttentes();
    return true;
  }
  let envoiEnCours = false;
  async function envoyer() {
    if (!poste || envoiEnCours) return;
    envoiEnCours = true;
    let parties = 0, refusees = 0, coupe = false;
    try {
      const a = await lesAttentes();
      poste.attente(a.filter((y) => !y.refus).length);
      for (const x of a.filter((y) => !y.refus)) {
        try { if (await envoyerUne(x)) parties++; else { coupe = true; break; } } catch { refusees++; }
      }
    } finally { envoiEnCours = false; }
    if (!coupe && (parties || refusees)) poste.envoyeEcritures(parties, refusees);
  }
  if (poste) poste.auRetour(() => { void envoyer(); });
  // Le serveur peut revenir sans que le navigateur le dise (seul le serveur était tombé, pas le réseau du poste : vu à
  // l'écran le 22/10/2026) : tant qu'une écriture attend, le poste réessaie toutes les 30 secondes, comme l'entreprise.
  setInterval(() => { if (navigator.onLine && attentes && attentes.some((x) => !x.refus)) void envoyer(); }, 30_000);

  // L'ouverture : le cabinet, ou, sans réseau ni copie, la raison (et « Réessayer »).
  // (1.136.0) Tant que le serveur n'a pas répondu, la page dit qu'elle s'ouvre (l'écran restait blanc) ; un refus du serveur
  // le dit, avec « Réessayer » (poste.js, « L'ouverture »), au lieu d'une page blanche pour toujours.
  async function ouvrirLeCabinet() {
    if (poste) poste.ouverture('ton cabinet');
    try {
      const etat = await construireEtat();
      if (poste) poste.finOuverture();
      setTimeout(() => { void emporter(); }, 4000);
      void envoyer();
      return etat;
    } catch (e) {
      if (!poste) throw e;
      if (!(e && /** @type {any} */ (e).horsLigne)) {
        poste.echecOuverture('ton cabinet', e);
        return await new Promise(() => { /* rien ne s'ouvre : « Réessayer » recharge */ });
      }
      poste.sansCopie(poste.garde()
        ? 'Hors ligne, et ce poste n\'a pas encore de copie de ce cabinet : ouvre-le une fois avec le réseau pour pouvoir le consulter ensuite sans lui.'
        : 'Hors ligne : sur l\'ordinateur d\'un autre, rien n\'est gardé sur le poste. Reviens quand le réseau sera là.');
      return await new Promise(() => { /* rien ne s'ouvre sans données */ });
    }
  }
  // Le PDF fait par le serveur (docs/pdf.md), comme dans l'entreprise : la page dessinée par l'écran part au serveur, qui
  // l'imprime ; le PDF se télécharge sous son nom, qui revient. Sans l'outil sur ce serveur, ou sans réseau, la fenêtre
  // d'impression du navigateur revient, comme avant (null).
  /** @param {string} html @param {string} nom @returns {Promise<string | null>} */
  async function exportPdf(html, nom) {
    /** @type {any} */
    let lu;
    try { lu = await appel('POST', '/pdf', { html, nom }); } catch (e) {
      const x = /** @type {any} */ (e);
      if (!(x && (x.indisponible || x.horsLigne))) throw e;
      const w = window.open('', '_blank');
      if (!w) throw new Error('Le navigateur a bloqué la fenêtre du document : autorise les fenêtres de SkanFact, puis réessaie.', { cause: e });
      w.document.write(html);
      w.document.close();
      w.print();
      return null;
    }
    const octets = Uint8Array.from(atob(String(lu.pdf)), (c) => c.charCodeAt(0));
    const adresse = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = adresse;
    a.download = /** @type {any} */ (window).SkanCompta.nomDeFichier(lu.nom);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
    return a.download;
  }

  // Les gestes enregistrés depuis l'ouverture : la piste d'audit du livre en porte autant (brique 45).
  // Les écrans du Cabinet se relisent quand elle s'allonge (la déclaration, la révision, la liasse,
  // l'exercice : `revDuLivre`) ; vide, ils gardaient leurs contrôles d'avant une validation.
  let gestesFaits = 0;

  // ── L'état du cabinet : le cabinet, son portefeuille, la personne qui travaille ────────────
  /** @type {Map<string, { id: string, name: string, matricule: string, manual: boolean, mandat: string, perimetre?: string[] }>} */
  const dossiers = new Map();
  // Les réglages du cabinet (0023) : les banques et les mots retenus, et leur révision.
  /** @type {{ contenu: Record<string, any>, revision: number | null }} */
  let reglages = { contenu: {}, revision: null };
  // Les réglages de la v10 que le serveur garde (serveur/cabinet/routes.ts, REGLAGES ; briques 41 et 47).
  const REGLAGES_V10 = ['formatCopie', 'relanceDay', 'seuilPieces', 'deadlines', 'saisie', 'theme', 'depots', 'regimes'];
  // La fiche de chaque dossier au cabinet (0020) : son contenu et sa révision.
  /** @type {Map<string, { contenu: Record<string, unknown>, revision: number | null }>} */
  const fiches = new Map(); /** @type {Promise<void>} */ let fileJournal = Promise.resolve();
  // Les champs de la fiche : ceux que le serveur garde (serveur/cabinet/routes.ts, FICHE).
  // (1.72.0) Et l'adresse et le gérant du client, que ses documents impriment.
  const TEXTES_FICHE = ['email', 'phone', 'contact', 'note', 'regime', 'tvaPeriod', 'from', 'declareAvant', 'cnssEmployeur', 'cnssCode', 'adresse', 'gerant', 'forme', 'ville', 'fonction', 'activite', 'paieDecl'];
  // Les taux de la paie propres à l'entreprise (1.66.0) : l'accident du travail, la TFP, le FOPROLOS ; et (1.69.0) les
  // heures supplémentaires du pointage : les heures d'un mois complet, trois majorations. Gardés en texte décimal, comme
  // les taux par contrat, et lus tels quels : le moteur de la v10 les compte en nombres (computePayslip, heuresSupDuMois).
  // (1.70.0) Et le droit annuel aux congés payés (leaveBalance).
  const TAUX_DU_DOSSIER = ['accidentRate', 'tfpRate', 'foprolosRate', 'heuresMois', 'hsMaj1', 'hsMaj2', 'hsMaj3', 'leaveDaysPerYear', 'preavisJours', 'indemniteJoursParAn'];
  /** @param {Record<string, unknown>} c */
  const depuisFiche = (c) => ({ ...c, fees: Number(c.fees || 0) / 1000,
    // Les abonnements (brique 51) : leur montant, gardé en texte décimal, redevient un nombre pour la v10.
    ...(Array.isArray(c.abonnements) ? { abonnements: c.abonnements.map((/** @type {any} */ a) => ({ ...a, montant: Number(a.montant) || 0 })) } : {}) });
  // Les mois des cinq dernières années (le plafond du Cabinet v10, MAX_MOIS_ATTENDUS).
  const debutDesMois = () => `${new Date().getUTCFullYear() - 5}-${String(new Date().getUTCMonth() + 1).padStart(2, '0')}-01`;
  async function construireEtat() {
    /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
    const depuis = debutDesMois();
    const [moi, mes, porte, lues, mois, regles, eq] = await Promise.all([appel('GET', '/moi'), appel('GET', '/cabinets'), appel('GET', `/cabinets/${cabinetId}/portefeuille`),
      appel('GET', `/cabinets/${cabinetId}/fiches`), appel('GET', `/cabinets/${cabinetId}/mois?depuis=${depuis}`), appel('GET', `/cabinets/${cabinetId}/reglages`),
      appel('GET', `/cabinets/${cabinetId}/equipe`)]);
    equipeLue = { membres: eq.membres || [], anciens: eq.anciens || [], invitations: eq.invitations || [], affectations: eq.affectations || [] }; /** @type {any} */ (window).__beta = (moi && moi.compte && moi.compte.beta) || [];
    mandats.clear();
    for (const d of porte.dossiers || []) mandats.set(d.entreprise, d.mandat);
    reglages = { contenu: regles.contenu || {}, revision: regles.revision ?? null };
    fiches.clear();
    for (const f of lues.fiches || []) fiches.set(f.entreprise, { contenu: f.contenu, revision: f.revision });
    const cab = (mes.cabinets || []).find((/** @type {any} */ c) => c.id === cabinetId);
    if (!cab) { location.replace('/'); throw new Error('Ce cabinet n\'est pas le tien.'); }
    // L'entrée rouvrira ce cabinet la prochaine fois (la même clé que pour une entreprise).
    try { localStorage.setItem('skanfact.entreprise', String(cabinetId)); } catch { /* sans stockage : l'entrée choisit */ }
    code = String(cab.code || '');
    proposes = (porte.dossiers || []).filter((/** @type {any} */ d) => d.statut === 'propose');
    // Lu en ligne, le portefeuille fait foi : ce que ce poste gardait d'un dossier qui n'y est plus s'efface.
    if (poste && !sansReseau) poste.oublierAutresDossiers(cabinetId, (porte.dossiers || []).map((/** @type {any} */ d) => String(d.entreprise))).catch(() => { /* la prochaine lecture */ });
    dossiers.clear();
    const liste = (porte.dossiers || []).filter((/** @type {any} */ d) => d.statut === 'actif').map((/** @type {any} */ d) => {
      dossiers.set(d.entreprise, { id: d.entreprise, name: d.raisonSociale, matricule: d.matriculeFiscal || '', manual: !!d.tenu, mandat: d.mandat, perimetre: d.perimetre });
      // Un dossier tenu est le « dossier créé à la main » de la v10 : un client hors SkanFact.
      const fiche = fiches.get(d.entreprise);
      /** @type {any} */ const lue = fiche ? depuisFiche(fiche.contenu) : {};
      // (1.76.0) Un client sur SkanFact : son e-mail et son téléphone sont ceux de sa fiche société, quand celle du cabinet
      // n'en dit rien (le serveur les donne sous le mandat actif) ; ce que le cabinet a écrit l'emporte.
      const c = d.coordonnees || {};
      if (!String(lue.email || '').trim() && c.email) lue.email = c.email;
      if (!String(lue.phone || '').trim() && c.telephone) lue.phone = c.telephone; if (!String(lue.contact || '').trim() && c.contact) lue.contact = c.contact; // (1.390.493) qui a confié le dossier
      // (1.168.0) Ce que le client a confié au cabinet : les Pièces reçues ne proposent pas de saisir un achat qu'il saisit lui-même.
      return Object.assign(K.migrateDossier({ ...lue, id: d.entreprise, name: d.raisonSociale, matricule: d.matriculeFiscal || '', manual: !!d.tenu, demo: !!d.exemple,
        packs: moisVersPaquets(K, (mois.mois || []).filter((/** @type {any} */ x) => x.entreprise === d.entreprise), d.tenu ? undefined : d.clotureClient) }), { perimetre: d.tenu ? null : (d.perimetre || null), relieDepuis: d.tenu ? '' : String(d.debut || '').slice(0, 7) });
    });
    // L'équipe (brique 46) : chaque membre du cabinet est un collaborateur de la v10 (son rôle, son
    // adresse à la place du poste) ; les dossiers confiés sont les droits posés sur chaque dossier.
    const utilisateurDuMembre = new Map(equipeLue.membres.map((/** @type {any} */ m) => [m.membre, m.utilisateur]));
    for (const d of liste) {
      d.droits = Object.fromEntries(equipeLue.affectations.filter((/** @type {any} */ a) => a.entreprise === d.id && utilisateurDuMembre.has(a.membre))
        .map((/** @type {any} */ a) => [utilisateurDuMembre.get(a.membre), VERS_V10[a.role] || 'saisie']));
    }
    // La fiche et les réglages du cabinet (brique 47) : ceux que le serveur garde, remis à la v10 qui
    // les complète de ses valeurs par défaut (`migrate`).
    const c = reglages.contenu;
    /** @type {Record<string, unknown>} */ const settings = {};
    for (const k of REGLAGES_V10) if (c[k] !== undefined && c[k] !== null) settings[k] = c[k];
    const etat = K.migrate({ cabinet: { name: cab.nom, email: String(c.email || ''), phone: String(c.phone || '') }, dossiers: liste, settings });
    etat.collaborateurs = equipeLue.membres.map((/** @type {any} */ m) => ({ id: m.utilisateur, nom: m.nom, role: VERS_V10[m.roles[0]] || 'saisie', paie: m.paie === true, actif: true, poste: m.email, creeLe: null }));
    etat.anciens = (equipeLue.anciens || []).map((/** @type {any} */ m) => ({ id: m.utilisateur, nom: m.nom }));
    // Ce que la banque apprend pour tous les clients du cabinet (0023) : la v10 le gardait dans son état.
    etat.banques = reglages.contenu.banques || {};
    etat.libelles = reglages.contenu.libelles || [];
    etat.tauxRetenue = reglages.contenu.tauxRetenue || [];
    // Le modèle de liasse du cabinet (brique 41 ter) ; vide : celui que la v10 propose.
    etat.liasse = reglages.contenu.liasse || [];
    // Les guides d'écritures du cabinet (brique 50) : un montant ou un taux gardé en texte décimal
    // redevient un nombre pour la v10.
    etat.guides = (reglages.contenu.guides || []).map((/** @type {any} */ g) => ({ ...g, lignes: g.lignes.map((/** @type {any} */ l) => ({
      ...l, montant: l.montant === '' ? '' : Number(l.montant), taux: l.taux === '' ? '' : Number(l.taux) })) }));
    // La méthode de révision du cabinet (brique 44) : son questionnaire et ses cycles ; vides, ceux de la v10.
    etat.questionnaire = reglages.contenu.questionnaire || [];
    etat.cycles = reglages.contenu.cycles || [];
    nomDuCabinet = String(cab.nom || '');
    moiNom = String(moi.nom || '');
    etat.moi = moi.id; etat.codeExigeCabinet = !!cab.codeExige; etat.codeAVenir = !!cab.codeExige && !moi.code_methode && !(moi.compte && moi.compte.courriel); etat.codeExigeLe = etat.codeAVenir && moi.compte ? moi.compte.codeExigeLe || null : null;
    moiId = String(moi.id || '');
    etat.moiNom = moi.nom;
    return etat;
  }

  // Les mois des livres d'un dossier, dans la forme des « paquets » que le tableau du portefeuille
  // compte (cabcore.js, packSummary) : un mois qui a des écritures est « reçu » ; il est DÉFINITIF
  // quand aucune n'est plus au brouillard ; son chiffre d'affaires est celui des comptes 70, et son
  // jour celui du dernier mouvement. Rien n'est inventé : un mois sans écriture n'a pas de paquet, sauf (1.362.5) celui que le
  // client a clôturé chez lui : modules/socle/pont/cabinet.js le pose, vide (`SkanMoisClos`).
  /** @param {any} K @param {any[]} mois @param {any} [cloture] */ function moisVersPaquets(K, mois, cloture) {
    return (/** @type {(K: any, p: any[], c: any) => any[]} */ (/** @type {any} */ (window).SkanMoisClos?.completer || ((_K, p) => p)))(K, mois.map((m) => ({
      month: m.mois, label: K.monthLabel(m.mois), definitive: m.brouillards === 0,
      receivedAt: Date.parse(m.dernier) || null, figures: { ca: Number(m.ca), devise: 'DT' },
    })), cloture).sort((a, b) => (a.month < b.month ? 1 : -1));
  }

  // L'index des livres de chaque dossier (brique 48 ; docs/cabinet.md, C38), dans la forme que la v10
  // rangeait à côté de chaque livre (cabstore.js, productionDuLivre) : ce que le serveur compte pour
  // tout le portefeuille, en une fois. Un mois qui a une écriture, une déclaration ou une révision
  // existe ; « révisé » et « déclaré » y valent non tant que rien ne les pose. Chaque année a son
  // exercice — ouvert au serveur, sinon celui du calendrier — : c'est lui qui donne ses mois à un
  // dossier tenu au cabinet.
  async function indexDesLivres() {
    const p = await appel('GET', `/cabinets/${cabinetId}/production?depuis=${debutDesMois()}`);
    /** @type {Map<string, Record<string, any>>} */ const parDossier = new Map();
    /** @param {string} ent @param {string} m */
    const mois = (ent, m) => {
      if (!parDossier.has(ent)) parDossier.set(ent, {});
      const x = /** @type {Record<string, any>} */ (parDossier.get(ent));
      return (x[m] = x[m] || { ecritures: 0, validees: 0, brouillards: 0, revise: false, declare: false, qui: '', depuis: null });
    };
    for (const m of p.mois || []) Object.assign(mois(m.entreprise, m.mois), { ecritures: m.ecritures, validees: m.validees, brouillards: m.brouillards, qui: m.qui, depuis: Date.parse(m.depuis) || null });
    for (const d of p.declarations || []) Object.assign(mois(d.entreprise, d.periode), { declare: !!d.deposee, declaration: d });
    for (const r of p.revisions || []) mois(r.entreprise, r.periode).revise = !!r.faite;
    /** @type {Map<string, Map<number, any>>} */ const exercices = new Map();
    /** @param {string} ent @param {number} a */
    const exercice = (ent, a) => {
      if (!exercices.has(ent)) exercices.set(ent, new Map());
      const x = /** @type {Map<number, any>} */ (exercices.get(ent));
      if (!x.has(a)) x.set(a, { annee: a, du: `${a}-01-01`, au: `${a}-12-31`, clos: false, production: {} });
      return x.get(a);
    };
    for (const x of p.exercices || []) Object.assign(exercice(x.entreprise, Number(x.annee)), { du: x.du, au: x.au, clos: !!x.clos });
    for (const [ent, prod] of parDossier) for (const [m, x] of Object.entries(prod)) exercice(ent, Number(m.slice(0, 4))).production[m] = x;
    /** @type {Record<string, { exercices: any[], employeur: Record<string, boolean> }>} */ const index = {};
    for (const [ent, x] of exercices) index[ent] = { exercices: [...x.values()].sort((a, b) => a.annee - b.annee), employeur: {} };
    // Ce que les livres disent des salariés, mois par mois (brique 54) : la CNSS ne vise que les employeurs.
    for (const e of p.employeurs || []) (index[e.entreprise] = index[e.entreprise] || { exercices: [], employeur: {} }).employeur[e.mois] = !!e.employeur;
    return index;
  }

  // Générer ce que les abonnements d'un dossier doivent à ce jour (brique 51, C41) ; une pièce déjà au
  // livre sous le même numéro et à la même date ne se réécrit pas (un autre poste l'a écrite).
  /** @type {Promise<unknown>} */
  let generation = Promise.resolve();
  /** @param {any} o */
  async function genererAbonnements(o) {
    /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    const etat = await construireEtat();
    const d = etat.dossiers.find((/** @type {any} */ x) => x.id === o.dossierId);
    if (!d) throw new Error('Dossier introuvable.');
    const livre = await livreDe(o.dossierId, o.annee);
    const guides = K.guidesDuDossier(etat, d);
    const bilan = /** @type {{ crees: number, sansGuide: string[], horsExercice: number, details: any[], validees: string[] }} */ ({ crees: 0, sansGuide: [], horsExercice: 0, details: [], validees: [] });
    const valideJusqua = String((livre.exercice || {}).valideJusqua || ''); // (1.385.7, CABSAISIE-12) une occurrence en période validée se passe et se nomme, le reste s'écrit
    const abonnements = (d.abonnements || []).map((/** @type {any} */ a) => ({ ...a, faites: [...(a.faites || [])] }));
    let notes = 0;
    try {
      for (const a of abonnements) {
        const g = guides.find((/** @type {any} */ x) => x.id === a.guideId);
        if (!g) { if (a.actif) bilan.sansGuide.push(a.nom || a.id); continue; }
        for (const date of KC.occurrencesAGenerer(a, o.jusquA || K.today())) {
          if (date < livre.exercice.du || date > livre.exercice.au) { bilan.horsExercice++; continue; }
          if (valideJusqua && date <= valideJusqua) { bilan.validees.push(date); continue; }
          const ecr = KC.ecritureDepuisGuide(g, { date, journal: g.journal, montant: a.montant, piece: a.piece ? `${a.piece}-${date.slice(0, 7)}` : '', libelle: a.libelle || a.nom });
          a.faites.push(date.slice(0, 7));
          notes++;
          if (ecr.piece && (livre.ecritures || []).some((/** @type {any} */ e) => e.piece === ecr.piece && e.date === date)) continue;
          const r = await appel('POST', `/entreprises/${o.dossierId}/compta/ecritures`, versLeServeur(ecr));
          bilan.crees++;
          bilan.details.push({ id: r.id, date, nom: a.nom || g.nom });
        }
      }
    } finally {
      // Les mois écrits se notent même si une pièce plus loin est refusée : rejouer ne les double pas.
      if (notes) {
        const f = fiches.get(o.dossierId);
        await poserFiche(o.dossierId, { ...(f ? depuisFiche(f.contenu) : {}), abonnements }, f ? f.revision : null);
      }
    }
    return { ...bilan, livre: await livreDe(o.dossierId, o.annee) };
  }

  // ── Le livre d'un dossier : les écritures que le serveur tient pour l'entreprise ────────────
  /** @param {string} ent @param {string} du @param {string} au */
  async function ecrituresDe(ent, du, au) {
    /** @type {any[]} */ const toutes = [];
    let suite = null;
    do {
      const q = new URLSearchParams({ limite: '2000' }); // (1.390.396, N12) l'année d'un dossier en une page, le plus souvent
      if (du) q.set('du', du);
      if (au) q.set('au', au);
      if (suite) q.set('apres', suite);
      const page = await appel('GET', `/entreprises/${ent}/compta/ecritures?${q}`);
      toutes.push(...(page.ecritures || []));
      suite = page.suite;
    } while (suite);
    // (1.105.0) Ce que ce poste garde pour ce dossier et qui n'est pas encore parti : au brouillard, à sa date, marqué.
    const gardees = (await lesAttentes()).filter((x) => x.dossier === ent && (!du || x.ecriture.date >= du) && (!au || x.ecriture.date <= au)
      && !toutes.some((e) => e.id === x.id));
    if (!gardees.length) return toutes;
    return [...toutes, ...gardees.map(commeLue)].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  // Les exercices OUVERTS sur le serveur (brique 39) : leur année, leurs bornes, leur balance
  // d'ouverture. Gardés par dossier, pour l'écran qui demande sans attendre si un exercice est ouvert.
  /** @type {Map<string, { annee: number, du: string, au: string, ouverture: string | null, closLe: string | null, closPar: string | null, rouvert?: boolean, reouvertures: any[] }[]>} */
  const exercicesConnus = new Map(), /** @type {Map<string, string>} */ valideJusquaConnu = new Map();
  /** @param {string} ent */
  async function exercicesDe(ent) {
    const r = await appel('GET', `/entreprises/${ent}/compta/exercices`);
    exercicesConnus.set(ent, r.exercices || []); valideJusquaConnu.set(ent, String(r.valideJusqua || '')); // (1.345.0) le dernier jour validé du dossier
    return exercicesConnus.get(ent) || [];
  }
  /** @param {string} ent @param {string|number} annee */
  const exerciceDe = (ent, annee) => (exercicesConnus.get(ent) || []).find((x) => String(x.annee) === String(annee)) || null;
  // Les mois où le dossier a des écritures, et ses exercices : les années qui ont des écritures, et
  // celles qui sont ouvertes sur le serveur (un exercice ouvert sans balance n'a encore rien d'écrit).
  /** @param {string} ent */
  async function moisEtExercices(ent) {
    const [toutes, ouverts] = await Promise.all([ecrituresDe(ent, '', ''), exercicesDe(ent)]);
    const presents = [...new Set([...toutes.map((e) => String(e.date).slice(0, 7)), ...ouverts.map((x) => String(x.du).slice(0, 7))])].sort();
    // Plus de paquets, donc plus de mois « manquants » : les livres du client sont à jour en direct.
    // Tous les mois, de janvier de la première année jusqu'au mois en cours (ou au dernier mois écrit).
    const courant = jourDeTunis().slice(0, 7);
    const plusTard = presents.at(-1) ?? courant;
    const dernier = plusTard > courant ? plusTard : courant;
    /** @type {string[]} */ const mois = [];
    for (let m = `${(presents[0] ?? courant).slice(0, 4)}-01`; m <= dernier; ) {
      mois.push(m);
      const a = Number(m.slice(0, 4)), n = Number(m.slice(5, 7));
      m = n === 12 ? `${a + 1}-01` : `${a}-${String(n + 1).padStart(2, '0')}`;
    }
    const annees = [...new Set(mois.map((m) => m.slice(0, 4)))].sort();
    return {
      mois,
      exercices: annees.map((a) => ({ annee: a, du: String((ouverts.find((x) => String(x.annee) === a) || {}).du || ''), clos: !!(ouverts.find((x) => String(x.annee) === a) || {}).closLe, ecritures: toutes.filter((e) => String(e.date).startsWith(a)).length })),
    };
  }
  const nombre = (/** @type {string} */ v) => Number(v) || 0;
  // La révision de chaque brouillard lu : on la renvoie pour le modifier ou le supprimer, et un
  // brouillard changé ailleurs entre-temps n'est jamais écrasé (01 R15).
  /** @type {Map<string, number>} */
  const revisions = new Map();
  // Une écriture du serveur, dans la forme du livre de la v10 (compta.js, `ajouterEcriture`) : son
  // numéro est son rang dans la chaîne des livres (validée), comme le numéro unique du livre v10.
  // Sa source : « saisie » quand le comptable l'a saisie (elle se modifie, se contre-passe,
  // s'extourne) ; « skanfact » quand elle est née d'une pièce de l'entreprise (elle suit sa pièce) ;
  // « an » pour des à-nouveaux.
  /** @param {string} ent @param {number} annee @param {any[]} ecritures */
  function versLeLivre(ent, annee, ecritures) {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    const livre = KC.livreVide(ent, annee);
    const parId = new Map(ecritures.map((e) => [e.id, e]));
    // (1.358.2) Le tiers connu par son seul nom : un nom que porte un seul tiers de ce livre le désigne (compta.js).
    const parSonNom = KC.tiersParNomUnique(ecritures.flatMap((e) => [[e.tiersNom, e.tiers], ...(e.lignes || []).map((/** @type {any} */ l) => [l.tiers || e.tiersNom, l.tiersId || e.tiers])]));
    /** @param {any} e @returns {string} */
    const source = (e) => {
      if (e.journal === 'AN') return 'an';
      if (e.origine.type === 'saisie' || e.origine.type === 'extourne') return 'saisie';
      if (e.origine.type === 'contre_passation' && parId.has(e.origine.id)) return source(parId.get(e.origine.id));
      return 'skanfact';
    };
    /** @type {Map<string, { lettre: string, compte: string, ecritures: string[], le: string, par: string }>} */
    const lettrages = new Map();
    for (const e of ecritures) {
      revisions.set(e.id, e.revision);
      livre.ecritures.push({
        id: e.id, numero: e.chaine ?? null, date: e.date, journal: e.journal, piece: e.piece || '', libelle: e.libelle,
        source: source(e), origineType: e.origine.type, mois: String(e.date).slice(0, 7), docId: e.origine.id, pieceJointe: null, echeance: typeof e.echeance === 'string' ? e.echeance : '', // la balance âgée (0195, 0196)
        // (1.125.0) L'achat du client porte-t-il un justificatif ? oui, non, ou null (inconnu : pas un achat).
        justifClient: typeof e.justificatif === 'boolean' ? e.justificatif : null, ...(e.attente ? { attente: true, refus: e.refus } : {}),
        statut: e.statut === 'validee' ? (e.contrepassee ? 'contrepassee' : 'validee') : 'brouillard',
        auteur: e.saisiePar || '', validePar: e.valideePar || '', creeLe: 0, valideeLe: e.valideeLe ? Date.parse(e.valideeLe) : null,
        contrepasseDe: e.origine.type === 'contre_passation' ? e.origine.id : null,
        extourneDe: e.origine.type === 'extourne' ? e.origine.id : null, extourne: false, extourneeLe: null,
        lignes: e.lignes.map((/** @type {any} */ l) => ({
          // Le tiers d'une ligne : le sien (saisie), sinon celui de son écriture, comme la v10 (1.82.0).
          ligneId: l.id, compte: l.compte, tiersId: l.tiersId || e.tiers || (l.tiers ? parSonNom(l.tiers) : null), tiers: l.tiers || e.tiersNom || '', libelle: l.libelle, debit: nombre(l.debit), credit: nombre(l.credit), lettre: l.lettre || '', lettreLe: l.lettreLe || '',
        })),
      });
      KC.comptesDeLEcriture(livre, e, e.piece === 'OUVERTURE' && !e.contrepassee && e.origine.type !== 'contre_passation'); // (1.369.0) une balance reprise nomme ses sous-comptes
      for (const l of e.lignes) {
        if (!l.lettre) continue;
        const g = lettrages.get(l.lettre) || { lettre: String(l.lettre), compte: String(l.compte), ecritures: /** @type {string[]} */ ([]), le: String(l.lettreLe || ''), par: '' };
        if (!g.ecritures.includes(e.id)) g.ecritures.push(e.id);
        lettrages.set(l.lettre, g);
      }
    }
    livre.lettrages = [...lettrages.values()];
    const fc = (fiches.get(ent) || {}).contenu || {}; return KC.poserPlanCabinet(livre, fc.planCabinet, fc.rolesCabinet); // (1.390.281) le plan du cabinet nomme ses comptes
  }
  // Le livre d'une année ; ses bornes sont celles de l'exercice ouvert sur le serveur, s'il l'est (un
  // premier exercice commence en cours d'année).
  /** @param {string} ent @param {string|number} annee @param {any[]} [lues] */
  const livreDe = async (ent, annee, lues) => {
    const [ecritures, releves, declarations, biens, inventaire, revisionsLues, questions] = await Promise.all([lues || ecrituresDe(ent, `${annee}-01-01`, `${annee}-12-31`), relevesDe(ent, annee),
      declarationsDe(ent, annee), immobilisationsDe(ent), inventaireDe(ent, annee), revisionsDe(ent, annee), questionsDe(ent, annee)]);
    const livre = versLeLivre(ent, Number(annee), ecritures);
    const ex = exerciceDe(ent, annee); livre.exercice.valideJusqua = ex && ex.rouvert ? '' : valideJusquaConnu.get(ent) || ''; // la grille le dit avant le geste (1.345.0)
    if (ex) {
      livre.exercice.du = ex.du; livre.exercice.au = ex.au;
      // La clôture (brique 45) : qui, quand, et chaque réouverture avec son motif.
      livre.exercice.clos = !!ex.closLe; livre.exercice.closLe = ex.closLe ? Date.parse(ex.closLe) : null; livre.exercice.closPar = ex.closPar || '';
      livre.exercice.reouvertures = (ex.reouvertures || []).map((/** @type {any} */ x) => ({ le: Date.parse(x.le) || 0, par: x.par || '', motif: x.motif, closLe: Date.parse(x.closLe) || 0 }));
    }
    livre.releves = releves; livre.biensClient = biensClient.get(ent) || [];
    await lierLesExercices(ent, livre, Number(annee), declarations);
    // Un bien mis en service avant l'exercice y est « reporté » (la v10 le notait à « Ouvrir N+1 ») : sa valeur arrive par les à-nouveaux, qui ne sont pas une
    // acquisition à créer (C-10 de la v10). Sur la plateforme, la fiche vaut pour toute la vie de l'entreprise : c'est sa date qui le dit (brique 67).
    livre.immobilisations = biens.map((/** @type {any} */ b) => (String(b.dateMiseEnService || b.dateAcquisition || '') < livre.exercice.du ? { ...b, reporteDe: Number(annee) - 1 } : b));
    livre.inventaires = inventaire ? [inventaire] : [];
    livre.revisions = revisionsLues;
    livre.questions = questions;
    livre.audit = new Array(gestesFaits);
    // 1.63.0 — la paie du dossier telle qu'on l'a lue (à l'ouverture du livre, à chaque geste de la paie) : sans elle,
    // l'onglet Paie d'un dossier disait « Aucun salarié déclaré » à côté de l'écriture de paie de ses bulletins, et le
    // livre qu'un autre geste renvoyait (valider une écriture, lettrer…) la faisait disparaître de l'écran.
    const paie = paieLue.get(ent);
    return paie ? poserLaPaie(livre, [...paie.values()], annee, ent) : livre;
  };
  // Les révisions d'une année (brique 44), celles du cabinet : l'exercice et ses mois, dans la forme de
  // la v10 (compta.js, revisionVide), et la révision de chacune pour la réécrire sans rien écraser.
  /** @type {Map<string, number>} */
  const revisionsRevision = new Map();
  /** @param {string} ent @param {string|number} annee */
  async function revisionsDe(ent, annee) {
    const r = await appel('GET', `/cabinets/${cabinetId}/revisions/${ent}?annee=${Number(annee)}`);
    return (r.revisions || []).map((/** @type {any} */ x) => {
      revisionsRevision.set(`${ent}/${x.periode}`, x.revision);
      return { periode: x.periode, ...x.contenu };
    });
  }
  // Les questions au client d'une année (brique 44), dans la forme de la v10 (compta.js, ajouterQuestion) : les statuts
  // sont les siens ; (1.388.86) le jour de l'envoi, la date « pour le », les relances ; la réponse, celle du client.
  /** @param {string} ent @param {string|number} annee */
  async function questionsDe(ent, annee) {
    const r = await appel('GET', `/entreprises/${ent}/compta/questions?annee=${Number(annee)}`);
    return (r.questions || []).map((/** @type {any} */ q) => ({
      id: q.id, creeLe: Date.parse(q.poseeLe) || 0, creePar: '', periode: q.periode, cycle: q.cycle, compte: q.compte,
      ecritureId: q.ecriture || '', piece: q.piece, numero: null, montant: nombre(q.montant), objet: q.objet, texte: q.texte, attendu: q.attendu,
      statut: q.statut, envoyeeLe: Date.parse(q.envoyeeLe) || 0, pourLe: q.pourLe || '', relances: Number(q.relances) || 0, relanceLe: Date.parse(q.relanceLe) || 0,
      reponse: q.reponse ? { texte: q.reponse, le: Date.parse(q.reponduLe) || 0, piece: null, message: q.reponseMessage || null } : null,
      closeLe: q.closeLe ? Date.parse(q.closeLe) || 0 : null, closePar: '',
    }));
  }
  // Les cycles du cabinet ; aucun : les sept de la v10 (jamais un mélange des deux).
  const cyclesDuCabinet = () => {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    return (reglages.contenu.cycles || []).length ? reglages.contenu.cycles : KC.CYCLES_REVISION;
  };
  // Un geste de révision : la fonction de la v10 sur le livre du serveur (ses refus, mot pour mot),
  // puis la révision de la période, entière, au serveur.
  /** @param {any} o @param {(KC: any, livre: any, periode: string) => any} faire */
  async function reviser(o, faire) {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    const livre = await livreDe(o.dossierId, o.annee);
    const periode = String(o.periode || o.annee);
    const r = faire(KC, livre, periode);
    if (!r.ok) throw new Error(r.motif || (r.motifs || []).join(' '));
    const x = KC.revisionDe(livre, periode);
    const contenu = {
      faite: !!x.faite, faiteLe: x.faiteLe || null, faitePar: String(x.faitePar || ''),
      comptes: x.comptes.map((/** @type {any} */ c) => ({ compte: String(c.compte), revuLe: Number(c.revuLe) || 0, revuPar: String(c.revuPar || ''), note: String(c.note || '') })),
      notes: x.notes.map((/** @type {any} */ n) => ({ id: String(n.id), texte: String(n.texte), cycle: String(n.cycle || ''), compte: String(n.compte || ''), par: String(n.par || ''),
        le: Number(n.le) || 0, levee: !!n.levee, leveeLe: n.leveeLe || null, leveePar: String(n.leveePar || '') })),
      questionnaire: x.questionnaire.map((/** @type {any} */ q) => ({ id: String(q.id), question: String(q.question), reponse: String(q.reponse || ''), par: String(q.par || ''), le: q.le || null,
        ...(q.demande ? { demande: String(q.demande) } : {}) })),
    };
    const cle = `${o.dossierId}/${periode}`;
    await appel('PUT', `/cabinets/${cabinetId}/revisions/${o.dossierId}/${periode}`, { contenu, revision: revisionsRevision.get(cle) ?? null });
    return { ...r, livre: await livreDe(o.dossierId, o.annee) };
  }
  // Le livre de l'année d'après, s'il existe (des écritures, ou un exercice ouvert) ; sinon rien.
  /** @param {string} ent @param {number} annee */
  async function livreSiIlExiste(ent, annee) {
    const [ecritures] = await Promise.all([ecrituresDe(ent, `${annee}-01-01`, `${annee}-12-31`), exercicesDe(ent)]);
    return ecritures.length || exerciceDe(ent, annee) ? livreDe(ent, annee, ecritures) : null;
  }
  // L'inventaire d'une année (brique 42 bis), dans la forme de la v10 : son total est celui que le
  // serveur a calculé ; l'écriture de variation, tant qu'elle vaut encore.
  // (1.319.0) Et les états du stock envoyés par le client pour l'année (`duClient`), lus, jamais écrits ; une ligne qui dit sa valeur la garde.
  /** @type {Map<string, any[]>} */ const etatsStockClient = new Map(); /** @type {Map<string, any>} */ const lusDuClient = new Map();
  /** @param {string} ent @param {string|number} annee */
  async function inventaireDe(ent, annee) {
    const r = await appel('GET', `/entreprises/${ent}/compta/inventaires/${Number(annee)}`);
    etatsStockClient.set(`${ent}:${Number(annee)}`, (r.duClient || []).map((/** @type {any} */ e) => ({ ...e, total: nombre(e.total),
      lignes: (e.lignes || []).map((/** @type {any} */ l) => ({ ...l, quantite: nombre(l.quantite), cout: nombre(l.cout), valeur: nombre(l.valeur) })),
      sansFacture: { total: nombre((e.sansFacture || {}).total), receptions: ((e.sansFacture || {}).receptions || []).map((/** @type {any} */ r) => ({ ...r, ht: nombre(r.ht) })) } })));
    lusDuClient.set(`${ent}:${Number(annee)}`, { impayes: r.impayes || null, garanties: r.garanties || null, groupe: r.groupe || null }); // (1.321, 1.322, 1.324) impayés, parc garanti, groupe
    const x = r.inventaire;
    if (!x) return null;
    return {
      id: `inv_${x.annee}`, date: x.date, compte: x.compte, total: nombre(x.total), saisiLe: 0, par: '', ecritureId: x.ecriture || '',
      lignes: x.lignes.map((/** @type {any} */ l) => {
        const quantite = nombre(l.quantite), cout = nombre(l.cout), dite = l.valeur != null;
        return { ref: l.ref, libelle: l.libelle, quantite, cout, valeur: dite ? nombre(l.valeur) : Math.round(quantite * cout * 1000) / 1000, ...(dite ? { valeurDite: true } : {}) };
      }),
    };
  }
  // Les biens de l'entreprise (brique 42), dans la forme de la v10 : une fiche par bien pour toute la vie de l'entreprise, son plan
  // recalculé par la v10, chaque année écrite retenant l'écriture de sa dotation ou de sa sortie (le serveur rend celles qui valent).
  // (1.314.0) Et ceux que le client tient dans son SkanFact (`duClient`), lus, jamais écrits : un registre pour une entreprise.
  /** @type {Map<string, number>} */ const revisionsImmo = new Map(); /** @type {Map<string, any[]>} */ const biensClient = new Map();
  /** @param {string} ent */
  async function immobilisationsDe(ent) {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    const r = await appel('GET', `/entreprises/${ent}/compta/immobilisations`); biensClient.set(ent, (r.duClient || []).map((/** @type {any} */ b) => ({ ...b, valeur: nombre(b.valeur), residuelle: nombre(b.residuelle), duree: nombre(b.duree), sortie: b.sortie ? { ...b.sortie, prix: nombre(b.sortie.prix) } : null })));
    return (r.immobilisations || []).map((/** @type {any} */ x) => {
      revisionsImmo.set(x.id, x.revision);
      const f = x.fiche;
      const fiche = {
        id: x.id, libelle: f.libelle, compte: f.compte, compteAmort: f.compteAmort, compteDotation: f.compteDotation,
        dateAcquisition: f.dateAcquisition, dateMiseEnService: f.dateMiseEnService,
        valeur: nombre(f.valeur), residuelle: nombre(f.residuelle), tva: nombre(f.tva), methode: f.methode, duree: nombre(f.duree),
        tauxDegressif: f.tauxDegressif === null ? null : nombre(f.tauxDegressif), bascule: !!f.bascule, prorata: 'jours360',
        subvention: f.subvention ? { ...f.subvention, montant: nombre(f.subvention.montant) } : null,
        cession: f.cession ? { ...f.cession, prix: nombre(f.cession.prix) } : null,
        origine: f.origine, creeLe: 0, par: '',
        plan: (x.ecritures || []).map((/** @type {any} */ l) => ({ annee: l.annee, ecritureId: l.ecriture })),
      };
      fiche.plan = KC.planDuBien(fiche);
      return fiche;
    });
  }
  // Une fiche de la v10, pour le serveur : les champs de la liste (serveur/compta/immobilisations.ts),
  // les montants en texte exact.
  /** @param {any} f */
  const ficheVersLeServeur = (f) => ({
    libelle: String(f.libelle || ''), compte: String(f.compte || ''), compteAmort: String(f.compteAmort || ''), compteDotation: String(f.compteDotation || ''),
    dateAcquisition: String(f.dateAcquisition || f.dateMiseEnService || ''), dateMiseEnService: String(f.dateMiseEnService || f.dateAcquisition || ''),
    valeur: signe(f.valeur), residuelle: signe(f.residuelle), tva: signe(f.tva), methode: String(f.methode || 'lineaire'), duree: String(Number(f.duree) || 0),
    tauxDegressif: f.tauxDegressif == null || f.tauxDegressif === '' ? null : String(Number(f.tauxDegressif)), bascule: !!f.bascule,
    subvention: f.subvention && Number(f.subvention.montant)
      ? { montant: signe(f.subvention.montant), compte: String(f.subvention.compte || ''), compteReprise: String(f.subvention.compteReprise || '') } : null,
    cession: f.cession && f.cession.date ? { date: String(f.cession.date), prix: signe(f.cession.prix), motif: f.cession.motif === 'rebut' ? 'rebut' : 'cession' } : null,
    origine: { source: String((f.origine || {}).source || 'saisie').slice(0, 20), docId: String((f.origine || {}).docId || '').slice(0, 100), mois: String((f.origine || {}).mois || '').slice(0, 7) },
  });
  // Les déclarations préparées d'une année (brique 41), dans la forme de la v10 : chaque case porte son montant (ou null : elle
  // ne se savait pas) ; l'écriture liée, tant qu'elle existe et n'est pas contre-passée.
  /** @param {string} ent @param {string|number} annee */
  async function declarationsDe(ent, annee) {
    const r = await appel('GET', `/entreprises/${ent}/compta/declarations?annee=${Number(annee)}&voisins=1`), lues = (/** @type {any[]} */ l) => (l || []).map((d) => ({
      id: d.id, type: d.type, periode: d.periode, prepareeLe: Date.parse(d.prepareeLe) || 0, par: d.par || '',
      cases: Object.fromEntries(Object.entries(d.cases || {}).map(([k, v]) => [k, { montant: v === null ? null : nombre(/** @type {string} */ (v)) }])),
      controles: [], deposee: d.deposee, payee: d.payee, ecritureId: d.ecriture || '',
    }));
    return { ici: lues(r.declarations), avant: lues(r.avant), apres: lues(r.apres), tardives: !!r.tardives };
  }
  // (1.390.399) Les déclarations d'une année et ce qui passe d'un exercice à l'autre (modules/socle/pont/cabinet.js, SkanExercices).
  const lierLesExercices = (/** @type {string} */ ent, /** @type {any} */ livre, /** @type {number} */ annee, /** @type {any} */ d) => { const w = /** @type {any} */ (window); return w.SkanExercices.lier(w.SkanCompta, { cle: ent, livre, annee, d,
    suivantOuvert: !!exerciceDe(ent, annee + 1), comptesChoisis: Object.keys(((fiches.get(ent) || {}).contenu || {}).rolesCabinet || {}).length > 0, gestes: () => gestesFaits, lire: async (/** @type {number} */ a) => {
      const [ecritures, x] = await Promise.all([ecrituresDe(ent, `${a}-01-01`, `${a}-12-31`), declarationsDe(ent, a)]), l = versLeLivre(ent, a, ecritures), ex = exerciceDe(ent, a), paie = paieLue.get(ent); if (ex) Object.assign(l.exercice, { du: ex.du, au: ex.au }); return { livre: paie ? poserLaPaie(l, [...paie.values()], a, ent) : l, d: x }; } }); };
  // Les retraitements et le taux d'impôt d'une année (brique 41 ter), dans la forme de la v10 : les
  // montants en dinars, le taux en pourcentage (null : pas saisi).
  /** @param {string} ent @param {string|number} annee */
  async function annuelDe(ent, annee) {
    const r = await appel('GET', `/entreprises/${ent}/compta/annuel/${Number(annee)}`);
    return {
      retraitements: (r.retraitements || []).map((/** @type {any} */ x) => ({ id: x.id, nature: x.nature, libelle: x.libelle, montant: nombre(x.montant) })),
      tauxImpot: r.tauxImpot == null ? null : Number(r.tauxImpot), revision: r.revision ?? null,
    };
  }
  // ── La paie d'un client (brique 43) : ses salariés et ses bulletins sont ceux de SON dossier ───────
  // (`employees`, `payslips`), les mêmes que son SkanFact écrit ; le serveur recalcule chaque bulletin
  // et tient l'écriture de paie du mois. Un nombre non entier part en texte exact, comme le point de
  // contact de l'entreprise l'écrit (pont.js).
  /** @param {unknown} v @returns {unknown} */
  function encoder(v) {
    if (typeof v === 'number') return Number.isInteger(v) ? v : (Number.isFinite(v) ? { '~n': String(v) } : null);
    if (Array.isArray(v)) return v.map(encoder);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && typeof x !== 'function').map(([k, x]) => [k, encoder(x)]));
    return v;
  }
  /** @param {unknown} v @returns {unknown} */
  function decoder(v) {
    if (Array.isArray(v)) return v.map(decoder);
    if (v && typeof v === 'object') {
      const cles = Object.keys(v);
      if (cles.length === 1 && cles[0] === '~n') return Number(/** @type {any} */ (v)['~n']);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decoder(x)]));
    }
    return v;
  }
  // Les objets de paie lus, par dossier : leur révision et leur rang, pour les réécrire sans rien écraser.
  /** @type {Map<string, Map<string, { collection: string, cle: string, rang: number | null, revision: number, contenu: any }>>} */
  const paieLue = new Map(); let lecturesPaie = 0; /** @type {Map<string, number>} */ const paieGardee = new Map();
  /** @type {Map<string, any>} */
  const modesPaie = new Map(); /** @type {Map<string, string>} */ const paieRefus = new Map(); // (#26, PONT-14) le refus du rôle, dit à l'ouverture de la Paie
  /** @param {string} ent */
  async function paieDe(ent) {
    const n = ++lecturesPaie, r = await appel('GET', `/entreprises/${ent}/paie/dossier`); if ((paieGardee.get(ent) || 0) > n) return [...(paieLue.get(ent) || new Map()).values()]; paieGardee.set(ent, n); // (01/01/2027) partie avant une lecture déjà reçue, elle dit l'état d'avant (et ses révisions, refusées au geste suivant)
    // 1.235.0 — qui fait la paie (le choix écrit du client, 0186) : le Cabinet attend son accord, ou ne fait que vérifier.
    modesPaie.set(ent, r.modePaie || null); paieRefus.delete(ent);
    const objets = (r.objets || []).map((/** @type {any} */ o) => ({ ...o, contenu: decoder(o.contenu) }));
    paieLue.set(ent, new Map(objets.map((/** @type {any} */ o) => [`${o.collection}/${o.cle}`, o])));
    return objets;
  }
  // Un salarié du dossier (la forme de l'entreprise) → celui du Cabinet v10, et retour.
  /** @param {any} e */
  const salarieDe = (e) => ({
    // 1.72.0 — l'identité CNSS : l'entreprise l'écrit `cnssName` (son fichier du trimestre la lit là) ; le Cabinet lisait et
    // écrivait `identiteCnss`, que l'entreprise ignore. Celle d'un client sur SkanFact n'arrivait pas au fichier du Cabinet
    // (qui reprenait le nom), et celle saisie au Cabinet n'arrivait pas au sien. Lue sous les deux noms (un dossier tenu
    // l'a sous le second), écrite sous le premier.
    id: e.id, nom: e.name || '', cin: e.cin || '', cnss: e.cnss || '', identiteCnss: e.cnssName || e.identiteCnss || '', poste: e.position || '', categorie: e.categorie || '',
    // 1.72.0 — sa civilité (l'accord des documents du personnel).
    genre: e.gender === 'f' || e.gender === 'm' ? e.gender : '',
    contrat: e.contract || 'cdi', embauche: e.hireDate || '', sortie: e.endDate || '', sortieMotif: e.endDate ? e.sortieMotif || '' : '', brut: Number(e.grossSalary) || 0, ...(e.payeAu && Number(e.taux) > 0 ? { payeAu: e.payeAu, taux: Number(e.taux) } : {}),
    chefDeFamille: !!e.headOfFamily, enfants: Number(e.children) || 0, actif: e.active !== false, note: e.notes || '',
    // 1.237.0 — son RIB, que l'écran ne montre que masqué (« ··· 0918 »), et le mode de paiement de sa fiche.
    rib: e.iban || '', methode: e.method || '',
    // 1.68.0 — ses primes de chaque mois (celles de l'entreprise, 1.59.0) : un bulletin nouveau les reprend.
    primes: Array.isArray(e.primes) ? e.primes : [], regularisations: Array.isArray(e.regularisations) ? e.regularisations : [],
  });
  /** @param {any} s @param {any} avant */
  const employeDe = (s, avant) => {
    // 1.72.0 — l'identité CNSS sous le nom de l'entreprise (`cnssName`) : l'ancien nom du Cabinet ne se garde pas.
    /** @type {Record<string, unknown>} */ const garde = { ...(avant || {}) };
    delete garde.identiteCnss; if (!s.payeAu) { delete garde.payeAu; delete garde.taux; } if (garde.salaires) garde.salaires = /** @type {any} */ (window).SkanCompta.salairesCorriges(avant, { grossSalary: s.brut, payeAu: s.payeAu, taux: s.taux }); // (1.390.426) repassé au mois : son taux d'une journée ou d'une heure s'en va ; et le dernier changement de salaire daté suit le nouveau prix
    return {
      method: 'virement', iban: '', ...garde, id: s.id, name: s.nom, cin: s.cin, cnss: s.cnss, cnssName: s.identiteCnss, position: s.poste, categorie: s.categorie || '',
      // 1.72.0 — sa civilité.
      gender: s.genre || '',
      contract: s.contrat, hireDate: s.embauche, endDate: s.sortie, grossSalary: s.brut, ...(s.payeAu ? { payeAu: s.payeAu, taux: s.taux } : {}), headOfFamily: s.chefDeFamille, children: s.enfants,
      // 1.390.97 (CALCP-6) — le motif de sa sortie, la même clé que l'entreprise ; une sortie annulée n'en garde aucun.
      sortieMotif: s.sortie ? s.sortieMotif || garde.sortieMotif || '' : '',
      active: s.actif !== false, notes: s.note,
      // 1.68.0 — ses primes de chaque mois, dans la forme de l'entreprise.
      primes: Array.isArray(s.primes) ? s.primes : ((avant && avant.primes) || []), ...(Array.isArray(s.regularisations) ? { regularisations: s.regularisations } : {}),
    };
  };
  /** @param {any} p @param {string | null} ecritureId */
  const bulletinDe = (p, ecritureId) => {
    const c = p.computed || {};
    return {
      id: p.id, salarieId: p.employeeId, annee: Number(p.year), mois: Number(p.month),
      brut: Number(p.gross ?? c.baseGross) || 0, joursTravailles: Number(p.workedDays ?? c.workedDays) || 26, joursAbsence: Number(p.absentDays ?? c.absentDays) || 0,
      primes: p.bonuses || c.bonuses || [], retenues: p.deductions || c.deductions || [], calcul: c, payeLe: p.paidDate || '',
      // 1.63.0 — le prorata d'une entrée ou d'une sortie (1.62.0) : le Cabinet calcule avec lui, comme l'entreprise.
      prorata: p.prorata || null, ...(p.temps ? { temps: p.temps } : {}),
      ecritureId, creeLe: 0, auteur: '',
      // 1.235.0 — le parcours du bulletin entre les deux applications (docs/revue-paie-cabinet.md) : envoyé au client pour
      // son accord, son bon à payer, la correction proposée et sa réponse, vérifié et validé au cabinet, remis.
      pourAccordLe: p.pourAccordLe || '', bonAPayerLe: p.bonAPayerLe || '', correction: p.correction || null,
      verifieLe: p.verifieLe || '', valideLe: p.valideLe || '', remisLe: p.remisLe || '',
    };
  };
  // 1.235.0 — un bulletin dont le net change au Cabinet perd l'accord du client et la vérification du cabinet : ils
  // portaient sur l'autre (la règle de l'entreprise, 1.227.0 : « un bulletin changé après l'accord se réapprouve »).
  /** @param {any} b @param {any} avant */
  const sansAccordSiChange = (b, avant) => {
    if (!avant) return {};
    const net = Number((b.calcul || {}).net), netAvant = Number((avant.computed || {}).net);
    if (Math.abs(net - netAvant) < 0.0005) return avant;
    const { bonAPayerLe, verifieLe, pourAccordLe, ...reste } = avant; void bonAPayerLe; void verifieLe; void pourAccordLe;
    return reste;
  };
  /** @param {any} b @param {any} avant */
  const fichePayeDe = (b, avant) => ({
    accountId: '', method: 'virement', reference: '', ...sansAccordSiChange(b, avant), id: b.id, employeeId: b.salarieId, year: b.annee, month: b.mois,
    gross: b.brut, workedDays: b.joursTravailles, absentDays: b.joursAbsence, bonuses: b.primes, deductions: b.retenues, computed: b.calcul,
    // 1.63.0 — le prorata avec lequel le bulletin a été calculé : un brut retouché au Cabinet n'en a plus (le moteur l'a dit).
    prorata: b.prorata || null, temps: b.temps || null,
    paidDate: b.payeLe || '', issuedAt: (b.valideLe && jourDeTunis(b.valideLe)) || (avant && avant.issuedAt) || jourDeTunis(), // (1.387.21) validé = établi ce jour-là
  });
  // Les congés et absences du dossier, dans la forme de l'entreprise.
  /** @param {any[]} objets */
  const congesDe = (objets) => objets.filter((/** @type {any} */ o) => o.collection === 'leaves').map((/** @type {any} */ o) => o.contenu);
  // 1.71.0 — les avances sur salaire du dossier (la forme de l'entreprise), et les retenues de TOUS ses bulletins qui les
  // remboursent (une avance d'une année se retient souvent sur la suivante) : le moteur commun en tire ce qui reste.
  /** @param {any[]} objets */
  const avancesDe = (objets) => ({
    avances: objets.filter((/** @type {any} */ o) => o.collection === 'advances').map((/** @type {any} */ o) => o.contenu),
    remboursements: objets.filter((/** @type {any} */ o) => o.collection === 'payslips').map((/** @type {any} */ o) => {
      const p = o.contenu || {};
      const retenues = p.deductions || (p.computed || {}).deductions || [];
      return { id: p.id, employeeId: p.employeeId, year: Number(p.year), month: Number(p.month),
        deductions: retenues.filter((/** @type {any} */ d) => d && d.advanceId) };
    }),
  });
  // La paie du dossier posée dans le livre d'une année : les salariés, les bulletins de l'année, et pour chacun
  // l'écriture de paie de son mois, que le serveur tient (journal PAIE, au dernier jour du mois).
  /** @param {any} livre @param {any[]} objets @param {string|number} annee @param {string} ent */
  function poserLaPaie(livre, objets, annee, ent) {
    /** @param {string} mois */
    const ecritureDuMois = (mois) => ((livre.ecritures || []).find((/** @type {any} */ e) => e.journal === 'PAIE' && String(e.date).slice(0, 7) === mois && e.statut !== 'contrepassee') || {}).id || null;
    livre.salaries = objets.filter((/** @type {any} */ o) => o.collection === 'employees').map((/** @type {any} */ o) => salarieDe(o.contenu));
    livre.bulletins = objets.filter((/** @type {any} */ o) => o.collection === 'payslips' && Number(o.contenu.year) === Number(annee))
      .map((/** @type {any} */ o) => bulletinDe(o.contenu, ecritureDuMois(`${o.contenu.year}-${String(o.contenu.month).padStart(2, '0')}`)));
    // 1.390.237 — décembre de l'année d'avant, lu seulement : janvier se compare à lui (« nouveau ce mois » pour tous, sinon).
    livre.bulletinsDecembreAvant = objets.filter((/** @type {any} */ o) => o.collection === 'payslips' && Number(o.contenu.year) === Number(annee) - 1 && Number(o.contenu.month) === 12)
      .map((/** @type {any} */ o) => bulletinDe(o.contenu, null));
    // 1.390.237 — le matricule CNSS employeur de la fiche du client : celui du dossier vide, c'est lui qui sert.
    livre.cnssDuClient = String((modesPaie.get(ent) || {}).cnss || '').trim(); livre.moisPayes = /** @type {any} */ (window).SkanCompta.moisPayesDe(objets); // (1.390.385, compta-paie.js)
    // 1.67.0 — les réglages de paie du client qui tient sa paie dans SkanFact : l'écran calcule ses bulletins avec eux.
    livre.reglagesPaie = reglagesDuClient(ent);
    livre.modePaie = modesPaie.get(ent) || null;
    // 1.69.0 — son pointage et ses congés (ceux d'un client sur SkanFact se lisent sans s'écrire, 0149 ; d'un dossier tenu,
    // le Cabinet les tient, 0150) ; 1.330.0 — ses mois validés et rouverts (0205), lus seulement : chacun présent n'a pas de grille.
    livre.pointages = objets.filter((/** @type {any} */ o) => o.collection === 'timesheets').map((/** @type {any} */ o) => o.contenu); livre.lecturePaie = paieGardee.get(ent) || 0;
    livre.pointagesValides = { versions: objets.filter((/** @type {any} */ o) => o.collection === 'pointageVersions').map((/** @type {any} */ o) => o.contenu), rouverts: ((objets.find((/** @type {any} */ o) => o.collection === '_racine' && o.cle === 'pointageOuverts') || {}).contenu) || [] };
    livre.conges = congesDe(objets);
    // 1.71.0 — ses avances, et ce qui les rembourse : le panneau des avances, et l'échéance d'un bulletin nouveau.
    Object.assign(livre, avancesDe(objets));
    return livre;
  }
  // Le livre d'une année et sa paie, relue (les gestes de la paie).
  /** @param {string} ent @param {string|number} annee */
  async function livreEtPaie(ent, annee) {
    const [livre] = await Promise.all([livreDe(ent, annee), paieDe(ent)]);
    return poserLaPaie(livre, [...(paieLue.get(ent) || new Map()).values()], annee, ent); // la dernière lue : les écritures arrivent souvent après
  }
  // Écrire un objet de paie dans le dossier du client, dans la révision qu'on a lue.
  /** @param {string} ent @param {string} collection @param {string} cle @param {any} contenu */
  async function ecrirePaieDuDossier(ent, collection, cle, contenu) {
    const avant = (paieLue.get(ent) || new Map()).get(`${collection}/${cle}`);
    await appel('POST', `/entreprises/${ent}/paie/dossier`, { changements: [{
      collection, cle, rang: avant ? avant.rang : null, revision: avant ? avant.revision : null, contenu: contenu === null ? null : encoder(contenu),
    }] });
  }
  // L'objet de paie tel que le dossier le garde (pour ne rien perdre de ce que l'entreprise y met).
  /** @param {string} ent @param {string} collection @param {string} cle */
  const paieAvant = (ent, collection, cle) => ((paieLue.get(ent) || new Map()).get(`${collection}/${cle}`) || {}).contenu || null;
  // 1.67.0 — les réglages de paie du client qui tient sa paie dans SkanFact : `payrollSettings`, à la racine de son
  // dossier, lus avec la paie sous le mandat de paie (migration 0148) ; ses taux, ses taux par contrat, son barème. Le
  // Cabinet les lit sans les écrire. Un dossier tenu n'en a pas (null) : ses réglages sont ceux de sa fiche au Cabinet.
  /** @param {string} ent */
  const reglagesDuClient = (ent) => (/** @type {any} */ (dossiers.get(ent) || {}).manual ? null : (paieAvant(ent, '_racine', 'payrollSettings') || {}));
  // Les réglages de paie du dossier : ceux du client sur SkanFact (1.67.0), sinon ceux de sa fiche au Cabinet (brique 55 et
  // 1.66.0 : ses taux par contrat et ses taux propres, en texte décimal, que le moteur de la v10 lit tels quels) ; le
  // bulletin les fige avec son calcul, et le serveur le recalcule avec ce barème figé.
  /** @param {string} ent */
  const paieDuDossier = (ent) => { const f = fiches.get(ent); return reglagesDuClient(ent) || (f && /** @type {any} */ (depuisFiche(f.contenu)).paie) || {}; };
  // (1.390.396, N12) Ce qu'il faut relire pour établir un bulletin ou un salarié : la paie, pas les écritures de l'année (elles se relisaient avant
  // ET après chaque geste). Sans elles, aucun bulletin n'est « déjà écrit » : sur la plateforme, l'écriture de paie SUIT ses bulletins, le serveur la réécrit.
  /** @param {string} ent @param {string|number} annee */
  const paieSeule = async (ent, annee) => poserLaPaie(versLeLivre(ent, Number(annee), []), await paieDe(ent), annee, ent);
  // Les cases d'une déclaration que le serveur garde (compta.cases_declaration, 0024).
  const CASES_DECLARATION = ['tvaCollectee', 'tvaDeductible', 'creditReporte', 'netAPayer', 'creditAReporter', 'timbre', 'retenuesOperees', 'fodec', 'retenuesSubies', 'irpp', 'aDecaisser', 'tfp', 'foprolos', 'tcl', 'acomptes',
    'tvaCollecteeRetard', 'tvaDeductibleRetard', 'timbreRetard', 'fodecRetard', 'retenuesOpereesRetard', 'irppRetard', 'tfpRetard', 'foprolosRetard']; // (1.390.394) la part des mois déjà déposés
  // La déclaration d'un mois, DÉDUITE du livre du serveur par le moteur de la v10 (compta.js), comme le
  // processus principal de la v10 la déduisait : jamais un chiffre saisi à côté du livre.
  /** @param {string} ent @param {string|number} annee @param {string} periode */
  async function declarationDuLivre(ent, annee, periode) {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    const livre = await livreDe(ent, annee);
    const d = KC.declarationMensuelle(livre, periode);
    if (!d.ok) throw new Error(d.motif);
    return { KC, livre, d };
  }
  // Les relevés bancaires rangés dans le livre d'une année (brique 40), dans la forme de la v10 : ce qui
  // répond à une ligne est une écriture et le RANG de sa ligne ; un jugement de l'automatique qui n'a
  // pas tranché se garde sur la ligne (« probable », « à confirmer »).
  /** @param {string} ent @param {string|number} annee */
  async function relevesDe(ent, annee) {
    const r = await appel('GET', `/entreprises/${ent}/compta/releves?annee=${Number(annee)}`);
    return (r.releves || []).map((/** @type {any} */ x) => ({
      id: x.id, compte: x.compte, banque: x.banque, du: x.du, au: x.au, soldeDebut: nombre(x.soldeDebut), soldeFin: nombre(x.soldeFin),
      fichier: x.fichier, empreinte: x.empreinte, importeLe: x.importeLe, par: '',
      lignes: x.lignes.map((/** @type {any} */ l) => ({
        id: l.id, date: l.date, libelle: l.libelle, reference: l.reference, montant: nombre(l.montant), ecritureId: '',
        // (1.299.0) Une remise de chèques : les `autres` écritures qui font la ligne avec la première.
        rapprochement: l.rapprochement
          ? { niveau: l.rapprochement.niveau, ecritureId: l.rapprochement.ecriture, ligne: l.rapprochement.rang - 1, le: l.rapprochement.le || '', par: l.rapprochement.auto ? 'auto' : '',
            ...(Array.isArray(l.rapprochement.autres) && l.rapprochement.autres.length
              ? { autres: l.rapprochement.autres.map((/** @type {any} */ a) => ({ ecritureId: a.ecriture, ligne: Number(a.rang) - 1 })) } : {}) }
          : { niveau: l.niveau, ecritureId: '', ligne: -1, le: '', par: l.niveau === 'aucun' ? '' : 'auto' },
      })),
    }));
  }
  // La ligne d'écriture (son identifiant au serveur) que désignent une écriture et le rang d'une de ses lignes.
  /** @param {any} livre @param {string} ecritureId @param {number} i */
  const ligneDuLivre = (livre, ecritureId, i) => {
    const e = (livre.ecritures || []).find((/** @type {any} */ x) => x.id === ecritureId);
    const l = e && e.lignes[Number(i)];
    if (!l || !l.ligneId) throw new Error('Cette écriture n\'existe pas.');
    return String(l.ligneId);
  };
  // (1.299.0) Les autres lignes d'écriture d'une remise ({ ecritureId, ligne } du livre), en identifiants du serveur ; rien
  // quand il n'y en a pas (un rapprochement d'une seule écriture part tel qu'avant).
  /** @param {any} livre @param {any} autres */
  const autresDuLivre = (livre, autres) => (Array.isArray(autres) && autres.length
    ? { autres: autres.map((/** @type {any} */ a) => ligneDuLivre(livre, a.ecritureId, a.ligne)) } : {});
  // Un montant signé en texte exact (les soldes et les mouvements d'un relevé, au sens de la banque).
  /** @param {unknown} n */
  const signe = (n) => (Math.round((Number(n) || 0) * 1000) / 1000).toFixed(3);
  // Les fichiers de relevé lus, gardés le temps de la fenêtre (« Relire avec cette association »).
  /** @type {Map<string, { texte: string, empreinte: string }>} */
  const lecturesReleve = new Map();

  // Une écriture de la grille de saisie, pour le serveur : ses lignes remplies (la grille en garde
  // une vide au bout), ses montants en texte exact.
  /** @param {unknown} n */
  // Un montant au millime près ; plus de décimales se refuse (la règle du serveur), jamais un arrondi en silence.
  const montant = (n) => { const x = Number(n); if (!x) return ''; if (Math.abs(Math.round(x * 1000) - x * 1000) > 1e-6) throw new Error(`Un montant s'écrit au millime près (trois décimales) : ${String(n).replace('.', ',')} en a plus.`); return (Math.round(x * 1000) / 1000).toFixed(3); };
  /** @param {any} ec */
  function versLeServeur(ec) {
    return {
      date: String(ec.date || ''), journal: String(ec.journal || ''), piece: String(ec.piece || ''), libelle: String(ec.libelle || ''),
      lignes: (ec.lignes || []).filter((/** @type {any} */ l) => l && (String(l.compte || '').trim() || Number(l.debit) || Number(l.credit)))
        .map((/** @type {any} */ l) => ({ compte: String(l.compte || '').trim(), libelle: String(l.libelle || ''), tiers: String(l.tiers || ''), // (1.358.2) et son identifiant (0210)
          ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(l.tiersId || '')) ? { tiersId: String(l.tiersId) } : {}), debit: montant(l.debit), credit: montant(l.credit) })),
    };
  }

  // La fiche : les champs de la liste, rien d'autre ; les honoraires en millimes.
  /** @param {Record<string, unknown>} f */
  function contenuDeFiche(f) {
    /** @type {Record<string, unknown>} */ const contenu = {};
    for (const k of TEXTES_FICHE) if (f[k] != null) contenu[k] = String(f[k]);
    if (f.archived != null) contenu.archived = !!f.archived;
    if (f.fees != null) contenu.fees = Math.round((Number(f.fees) || 0) * 1000);
    if (Array.isArray(f.relances)) contenu.relances = f.relances;
    const bq = /** @type {any} */ (f.banque);
    if (bq && typeof bq === 'object') {
      contenu.banque = { ...(bq.compte ? { compte: String(bq.compte) } : {}), ...(bq.banque ? { banque: String(bq.banque) } : {}),
        ...(bq.jours != null && bq.jours !== '' ? { jours: Number(bq.jours) } : {}) };
    }
    if (f.dernierJournal != null) contenu.dernierJournal = String(f.dernierJournal).toUpperCase().slice(0, 5); if (f.codesTiers && typeof f.codesTiers === 'object') contenu.codesTiers = Object.fromEntries(Object.entries(/** @type {Record<string, unknown>} */ (f.codesTiers)).map(([n, c]) => [String(n).trim().slice(0, 200), String(c).replace(/\s+/g, '')]).filter(([n, c]) => n && /^[0-9A-Za-z._-]{1,40}$/.test(String(c))).slice(0, 5000)); if (f.planCabinet && typeof f.planCabinet === 'object') contenu.planCabinet = Object.fromEntries(Object.entries(/** @type {Record<string, unknown>} */ (f.planCabinet)).map(([n, l]) => [String(n).replace(/\s+/g, ''), String(l).replace(/\s+/g, ' ').trim().slice(0, 120)]).filter(([n, l]) => l && /^[0-9][0-9A-Za-z]{0,19}$/.test(String(n))).slice(0, 5000)); if (f.rolesCabinet && typeof f.rolesCabinet === 'object') contenu.rolesCabinet = Object.fromEntries(Object.entries(/** @type {Record<string, unknown>} */ (f.rolesCabinet)).map(([r, c]) => [r, String(c).trim()]).filter(([r, c]) => /^[a-zA-Z]{2,30}$/.test(String(r)) && /^[0-9][0-9A-Za-z]{0,19}$/.test(String(c))).slice(0, 40));
    // (1.210.0) Les fournisseurs que le cabinet ne vérifie plus pièce par pièce, pour ce dossier (la Saisie).
    if (Array.isArray(f.sansVerifier)) contenu.sansVerifier = f.sansVerifier.map((/** @type {unknown} */ n) => String(n).trim().slice(0, 200)).filter(Boolean).slice(0, 200);
    if (Array.isArray(f.abonnements)) {
      contenu.abonnements = f.abonnements.map((/** @type {any} */ a) => ({
        id: String(a.id || ''), nom: String(a.nom || ''), guideId: String(a.guideId || ''), actif: !!a.actif,
        depuis: String(a.depuis || ''), jusqua: String(a.jusqua || ''), tousLesMois: Math.min(12, Math.max(1, Math.round(Number(a.tousLesMois) || 1))),
        montant: (Math.round((Number(a.montant) || 0) * 1000) / 1000).toFixed(3), piece: String(a.piece || ''), libelle: String(a.libelle || ''),
        faites: Array.isArray(a.faites) ? a.faites.map(String) : [],
      }));
    }
    const pa = /** @type {any} */ (f.paie);
    if (pa && typeof pa === 'object') {
      /** @type {Record<string, Record<string, string | boolean>>} */ const regimes = {};
      for (const [k, r] of Object.entries(pa.regimesContrat || {})) {
        regimes[k] = Object.fromEntries(Object.entries(/** @type {any} */ (r)).map(([t, v]) => [t, t === 'sansIrpp' ? true : String(Number(v))]));
      }
      contenu.paie = { regimesContrat: regimes };
      // (1.66.0) Les taux propres à l'entreprise : une case vide suit le barème, et ne se garde pas.
      for (const k of TAUX_DU_DOSSIER) if (pa[k] != null && pa[k] !== '') /** @type {any} */ (contenu.paie)[k] = String(Number(pa[k]));
      // (1.246.0) Qui l'a réglé et quand : le serveur l'écrit ; on renvoie celui qu'on a lu, et « copié de » un dossier.
      if (pa.regle && typeof pa.regle === 'object') /** @type {any} */ (contenu.paie).regle = pa.regle;
      if (pa.copieDe) /** @type {any} */ (contenu.paie).copieDe = String(pa.copieDe);
    }
    return contenu;
  }
  /** @param {string} ent @param {Record<string, unknown>} f @param {number | null} revision */
  async function poserFiche(ent, f, revision) {
    const contenu = contenuDeFiche(f);
    const r = await appel('PUT', `/cabinets/${cabinetId}/fiches/${ent}`, { contenu, revision });
    if (contenu.paie) {
      delete /** @type {any} */ (contenu.paie).copieDe;
      if (r.paieRegle) /** @type {any} */ (contenu.paie).regle = r.paieRegle;
    }
    // La fiche lue reste celle du serveur : un geste suivant écrit sur la bonne révision.
    fiches.set(ent, { contenu, revision: r.revision });
  }

  // Un fichier choisi sur l'ordinateur (le navigateur ouvre sa fenêtre), ou null si on l'a fermée.
  /** @param {string} accepte @returns {Promise<File | null>} */
  const choisirFichier = (accepte) => new Promise((resoudre) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accepte;
    i.style.display = 'none';
    i.addEventListener('change', () => { resoudre((i.files && i.files[0]) || null); i.remove(); });
    i.addEventListener('cancel', () => { resoudre(null); i.remove(); });
    document.body.appendChild(i);
    i.click();
  });
  // Le texte d'un tableur (Excel ou CSV), lu par la v10 au travers du lecteur partagé avec l'entreprise
  // (plateforme/tableur.js : le classeur décompressé dans le navigateur, une bombe refusée) ; son refus,
  // avec le geste qui marche.
  /** @param {File} f */
  async function lireTableur(f) {
    const r = await /** @type {any} */ (window).SkanTableur.lire(new Uint8Array(await f.arrayBuffer()), f.name);
    if (!r.ok) throw new Error(r.motif);
    return String(r.texte);
  }

  // Un fichier que le navigateur télécharge : la v10 l'enregistrait par sa fenêtre « Enregistrer ».
  /** @param {string} nom @param {string | Blob | Uint8Array} contenu */
  function telecharger(nom, contenu) {
    const propre = /** @type {any} */ (window).SkanCompta.nomDeFichier(nom || 'export.txt');
    const url = URL.createObjectURL(new Blob([/** @type {BlobPart} */ (contenu)], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url; a.download = propre; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { path: propre };
  }
  // Le nom d'un fichier, comme la v10 (cabstore.js, slug) ; 100 signes (1.390.269) : un export y dit ses filtres.
  /** @param {unknown} s */
  const slug = (s) => String(s || '').normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'sans-nom';

  // ── Les écritures par tableur (brique 39 bis, C18) ─────────────────────────────────────────
  // Le texte d'un fichier lu, gardé le temps de la fenêtre : l'import le relit contre le livre du
  // serveur tel qu'il est au clic, comme la v10 relisait le fichier au second geste.
  /** @type {Map<string, string>} */
  const lectures = new Map();
  let lectureSuivante = 0;
  /** @param {number} n */
  const chiffre = (n) => Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  // L'analyse de la v10 (compta.js, analyserImportEcritures), dite pour la plateforme : un brouillard
  // tombe juste sur le serveur (brique 38), donc une pièce qui ne tombe pas juste se refuse, nommée,
  // AVANT le clic (la v10 la faisait entrer au brouillard). Les comptes qui « entreront au plan » (le
  // plan du livre : les comptes que ses écritures portent) se recomptent sans elle : une pièce refusée
  // n'ajoute rien.
  /** @param {any} livre @param {string} texte */
  function analyser(livre, texte) {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    const a = KC.analyserImportEcritures(livre, texte);
    if (!a.ok) throw new Error(a.motif);
    const compteur = /** @type {Record<string, string>} */ ({ nouvelle: 'nouvelles', brouillard: 'brouillards', validee: 'validees' });
    for (const p of a.pieces) {
      const cle = compteur[p.action];
      if (!cle || KC.round3(p.ecart) === 0) continue;
      a.compte[cle]--;
      a.compte.refusees++;
      p.action = 'refusee';
      p.motif = `débit ${chiffre(p.debit)} ≠ crédit ${chiffre(p.credit)} : elle ne tombe pas juste — corrige-la dans ton tableur, puis réimporte-le`;
    }
    a.compte.desequilibrees = 0;
    const planAvant = new Set((livre.plan || []).map((/** @type {any} */ c) => String(c.compte)));
    a.comptesNouveaux = [...new Set(a.pieces.filter((/** @type {any} */ p) => ['nouvelle', 'brouillard', 'validee'].includes(p.action))
      .flatMap((/** @type {any} */ p) => p.lignes.map((/** @type {any} */ l) => String(l.compte))).filter((/** @type {string} */ c) => !planAvant.has(c)))].sort();
    return a;
  }
  // Une pièce du tableur, pour le serveur (ses montants en texte exact).
  /** @param {any} p */
  const pieceVersLeServeur = (p) => ({
    date: String(p.date), journal: String(p.journal), piece: String(p.piece || ''), libelle: String(p.libelle || ''),
    lignes: p.lignes.map((/** @type {any} */ l) => ({ compte: String(l.compte), libelle: String(l.libelle || ''), tiers: String(l.tiers || ''), debit: montant(l.debit), credit: montant(l.credit) })),
  });
  /** @param {any} p */
  const nomDePiece = (p) => `${p.journal || '?'} ${p.piece || '(sans pièce)'} du ${String(p.date || '').split('-').reverse().join('/')}`;

  // Ouvrir un lien que le navigateur confie à un autre logiciel (la messagerie, le téléphone) : un
  // lien cliqué, jamais une navigation qui quitterait l'écran.
  /** @param {string} url */
  const ouvrirLien = (url) => {
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  // Les moyens d'une relance, ceux que le serveur garde (serveur/cabinet/routes.ts, RELANCE).
  const MOYENS = ['email', 'tel', 'whatsapp', 'conversation', 'autre'];


  // ── Comment un client arrive : le code du cabinet, et les dossiers qu'on lui confie ────────
  // Un client sur SkanFact propose le mandat en tapant ce code ; l'associé l'accepte ou le refuse.
  let code = '';
  /** @type {any[]} */
  let proposes = [];
  let nomDuCabinet = '';
  // L'équipe du cabinet lue au serveur (brique 46), et le mandat de chaque dossier.
  /** @type {{ membres: any[], anciens: any[], invitations: any[], affectations: any[] }} */
  let equipeLue = { membres: [], anciens: [], invitations: [], affectations: [] };
  /** @type {Map<string, string>} */
  const mandats = new Map();
  // Les rôles de la v10 et ceux du serveur : « Saisie et validation » est le collaborateur (03 § 3).
  /** @type {Record<string, string>} */
  const VERS_V10 = { supervision: 'supervision', revision: 'validation', saisie: 'saisie', paie: 'saisie' };
  /** @type {Record<string, string>} */
  const VERS_SERVEUR = { supervision: 'supervision', validation: 'revision', saisie: 'saisie' };
  // (1.333.0) Le nom d'un rôle, partout celui de la liste de l'équipe (le pied de la barre disait « Direction »).
  const libelleRole = (/** @type {unknown} */ r) => /** @type {any} */ (window).CabCore.LIBELLE_ROLE[VERS_V10[String(r)] || 'saisie'] || String(r);
  /** @param {string} utilisateur */
  const membreDe = (utilisateur) => (equipeLue.membres.find((m) => m.utilisateur === utilisateur) || {}).membre;
  // Le nom de qui travaille : la v10 signe les comptes, les notes et le questionnaire de ce nom.
  let moiNom = '';
  /** L'identifiant de la personne connectée. */ let moiId = '';
  /** @param {unknown} x */
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // Un geste sur l'équipe, dit en une phrase (brique 61) : qui a fait quoi, à qui.
  /** @param {any} x */
  function phraseDeLEquipe(x) {
    const role = libelleRole;
    const av = x.avant || {}, ap = x.apres || {};
    const membre = x.membre || 'une personne', deNom = /** @type {any} */ (window).SkanCompta.deNom;
    switch (x.geste) {
      case 'cabinet.equipe.inviter': return `${x.qui} a invité ${ap.email} (${role(ap.role)}).`;
      case 'cabinet.equipe.annuler': return `${x.qui} a annulé l'invitation ${deNom(ap.email)}.`;
      case 'cabinet.equipe.accepter': return `${x.qui} a rejoint le cabinet (${role((ap.roles || [])[0])}).`;
      case 'cabinet.equipe.changer_role': return `${x.qui} a changé le rôle ${deNom(membre)} : ${role((av.roles || [])[0])} → ${role((ap.roles || [])[0])}.`;
      case 'cabinet.equipe.retirer': return `${x.qui} a retiré ${membre} du cabinet.`; case 'cabinet.equipe.paie': return ap.paie ? `${x.qui} a donné la paie à ${ap.email || membre}, en plus de son rôle.` : `${x.qui} a retiré la paie à ${ap.email || membre}.`;
      case 'cabinet.renommer': return `${x.qui} a renommé le cabinet : « ${av.nom} » → « ${ap.nom} ».`; case 'cabinet.equipe.code_exige': return ap.exige ? `${x.qui} a demandé un code de connexion à chaque comptable du cabinet.` : `${x.qui} ne demande plus de code de connexion aux comptables du cabinet.`;
      default: return `${x.qui} : ${x.geste}.`;
    }
  }
  const PERIMETRES = /** @type {Record<string, string>} */ ({ comptabilite: 'la comptabilité', declarations: 'les déclarations', saisie_achats: 'la saisie des achats', paie: 'la paie' });
  /** @param {boolean} [reglages] */
  function commentUnClientArrive(reglages) {
    // (1.77.0) Ou il t'invite par e-mail, avant même que tu aies SkanFact : son lien te fait créer ton cabinet.
    // (1.128.0) Le chemin qu'il prend vraiment : « Comptabilité › Cabinet » (le premier pas « Inviter mon comptable » y
    // mène) ; Paramètres › Envois en est l'autre entrée (revue du mois d'un client, point 11).
    const corps = `<p class="small">Un client sur SkanFact te confie son dossier lui-même : dans son menu, <strong>Inviter mon comptable</strong> (Comptabilité › Cabinet),
      il tape le code de ton cabinet, ou il t'invite par e-mail. Tu l'acceptes en tête de ton Tableau de bord ; ses livres sont alors ceux du serveur, à jour en direct.
      Un client qui n'est pas sur SkanFact : « Ajouter un client… », et tu tiens ses livres toi-même.</p>
      <div class="mt"><div class="muted small">Le code de ton cabinet</div>
        <div class="empreinte-ligne"><span class="fingerprint" id="code-cabinet">${esc(code)}</span>
        <button type="button" class="btn btn-sm" data-copier-code>Copier</button></div></div>`;
    return reglages ? corps : `<div class="panel"><h2>Comment un client arrive jusqu'ici</h2>${corps}</div>`;
  }
  function bandeauMandats() {
    // (1.169.0) Comme la maquette des Dossiers : sa pastille, ce qu'il confie et depuis quand ; le geste en premier.
    const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const initiales = (/** @type {string} */ n) => n.split(/\s+/).filter((m) => m && !/^(les?|la|l'|de|des|du|et)$/i.test(m)).slice(0, 2).map((m) => m[0]).join('').toUpperCase() || '?';
    return proposes.map((d) => {
      const p = (d.perimetre || []).map((/** @type {string} */ x) => PERIMETRES[x] || x);
      const debut = /^\d{4}-\d{2}/.test(String(d.debut || '')) ? `, à partir ${/^[aeiou]/.test(MOIS[Number(String(d.debut).slice(5, 7)) - 1] || '') ? 'd\'' : 'de '}${MOIS[Number(String(d.debut).slice(5, 7)) - 1]} ${String(d.debut).slice(0, 4)}` : '';
      return `<div class="cd-prop" role="region" aria-label="${esc(d.raisonSociale)} te confie son dossier"><span class="cd-prop-m" aria-hidden="true">${esc(initiales(String(d.raisonSociale || '')))}</span>
        <span class="cd-prop-t"><b>${esc(d.raisonSociale)} te confie son dossier</b><span>Proposé depuis SkanFact · ${esc(p.join(', ').replace(/, ([^,]*)$/, ' et $1'))}${esc(debut)}</span></span>
        <span class="cd-prop-a"><button type="button" class="btn btn-sm" data-mandat-refuser="${esc(d.mandat)}">Refuser</button>
        <button type="button" class="btn btn-sm btn-primary" data-mandat-accepter="${esc(d.mandat)}">Accepter le dossier</button></span></div>`;
    }).join('');
  }
  // Les boutons de ces panneaux, par délégation : l'écran les redessine à chaque rendu.
  document.addEventListener('click', async (e) => {
    const b = /** @type {HTMLElement | null} */ (e.target instanceof Element ? e.target.closest('[data-copier-code], [data-mandat-accepter], [data-mandat-refuser], [data-mandat-refus-ok], [data-refus-annuler]') : null);
    if (!b) return;
    if (b.hasAttribute('data-refus-annuler')) { b.closest('.cd-prop-refus')?.remove(); return; } // (1.390.123, PONT-4) refuser se confirme, avec un mot pour le client
    const region = b.hasAttribute('data-mandat-refuser') ? b.closest('.cd-prop') : null, nom = String((proposes.find((/** @type {any} */ x) => x.mandat === b.getAttribute('data-mandat-refuser')) || {}).raisonSociale || 'Ce client');
    if (region) { if (!region.querySelector('.cd-prop-refus')) { region.insertAdjacentHTML('beforeend', `<div class="cd-prop-refus"><label class="small">Un mot pour ${esc(nom)} (facultatif)<input type="text" maxlength="300" data-refus-motif placeholder="Par exemple : nous ne prenons plus de nouveaux dossiers cette année"></label> <p class="small muted">Il lira que tu n'as pas accepté son dossier, avec ce mot. Tu n'auras rien vu de ses livres.</p> <span class="cd-prop-a"><button type="button" class="btn btn-sm" data-refus-annuler>Annuler</button><button type="button" class="btn btn-sm btn-danger" data-mandat-refus-ok="${esc(String(b.getAttribute('data-mandat-refuser')))}">Refuser le dossier</button></span></div>`); /** @type {HTMLInputElement | null} */ (region.querySelector('[data-refus-motif]'))?.focus(); } return; }
    if (b.hasAttribute('data-copier-code')) { try { await navigator.clipboard.writeText(code); b.textContent = 'Copié'; } catch { /* le code reste lisible à l'écran */ } return; }
    const accepter = b.getAttribute('data-mandat-accepter');
    const mandat = accepter || b.getAttribute('data-mandat-refus-ok'), motif = accepter ? '' : String(/** @type {HTMLInputElement | null} */ (b.closest('.cd-prop-refus')?.querySelector('[data-refus-motif]'))?.value || '').trim();
    b.setAttribute('disabled', '');
    try {
      await appel('POST', `/cabinets/${cabinetId}/mandats/${mandat}/${accepter ? 'accepter' : 'arreter'}`, accepter ? undefined : (motif ? { motif } : {}));
      // (1.185.0) Accepté : la page revenue demande d'abord à partir de quand le cabinet tient ce dossier.
      const accepte = accepter ? proposes.find((/** @type {any} */ x) => x.mandat === mandat) : null;
      if (accepte) { try { sessionStorage.setItem('skanfact.debutMission', String(accepte.entreprise)); } catch { /* « à préciser » le redemandera */ } }
      const relire = /** @type {any} */ (window).__relireLeCabinet; if (relire) await relire().catch(() => location.reload()); else location.reload(); // (1.390.493) sur place
    } catch (x) {
      b.removeAttribute('disabled');
      const ligne = b.closest('.banner, .cd-prop');
      const retire = /n'attend pas/.test(String(x instanceof Error ? x.message : x)); if (ligne) { ligne.querySelectorAll('[role=alert]').forEach((/** @type {Element} */ e) => e.remove()); if (retire) ligne.querySelectorAll('[data-mandat-accepter], [data-mandat-refuser]').forEach((/** @type {Element} */ e) => e.remove()); ligne.insertAdjacentHTML('beforeend', `<span class="small" role="alert">${esc(retire ? 'Ce client a retiré sa proposition, ou quelqu\'un du cabinet y a déjà répondu : il n\'y a plus rien à accepter ici.' : x instanceof Error ? x.message : x)}</span>`); } // (#26, PONT-6) une phrase, pas une pile
    }
  });

  // ── Le client tenu rejoint son dossier (1.78.0 ; 03 § 3.5) ────────────────────────────────────────────────────────
  // L'associé écrit l'adresse de son client ; SkanFact lui envoie un lien. Le client crée son compte avec cette adresse et
  // devient le propriétaire de son dossier : ses livres, tes écritures, le même périmètre. Le lien se montre une fois ici,
  // en secours (le relais refuse, ou ce serveur n'en a pas).
  /** @type {Record<string, string | null>} */
  const lienDuDossier = {};
  /** @type {Record<string, string>} */
  const ETAT_EMAIL = {
    parti: 'L\'e-mail est parti.',
    a_envoyer: 'L\'e-mail est en route.',
    en_attente: 'L\'e-mail est en route : le relais n\'a pas encore répondu.',
    refuse: 'Le relais a refusé l\'e-mail : envoie-lui le lien ci-dessous toi-même.',
    sans_relais: 'Ce serveur n\'envoie pas d\'e-mails : envoie-lui le lien ci-dessous toi-même.',
    sans_reponse: 'On ne sait pas si l\'e-mail est parti : invite-le de nouveau, un nouveau lien remplace l\'ancien.',
  };
  /** @param {string} iso */
  const jourTunis = (iso) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric' });
  /** @param {HTMLElement} zone @param {any} d */
  async function dessinerRejoindre(zone, d) {
    const chemin = `/cabinets/${cabinetId}/dossiers/${d.id}/invitation`;
    /** @type {any} */ let inv = null;
    try { inv = (await appel('GET', chemin)).invitation; } catch { /* sans réponse : le formulaire seul */ }
    const secours = lienDuDossier[d.id];
    lienDuDossier[d.id] = null;
    /** @param {unknown} x */
    const refus = (x) => { const a = zone.querySelector('[role=alert]'); if (a) a.textContent = x instanceof Error ? x.message : String(x); };
    /** @param {() => Promise<unknown>} geste @param {HTMLElement} b */
    const agir = async (geste, b) => { b.setAttribute('disabled', ''); try { await geste(); await dessinerRejoindre(zone, d); } catch (x) { b.removeAttribute('disabled'); refus(x); } };
    /** @param {string} email */
    const inviter = async (email) => {
      const r = await appel('POST', chemin, { email });
      const lien = String(r.lien || '');
      lienDuDossier[d.id] = r.courrielEtat === 'parti' || !lien ? null : lien.startsWith('/') ? `${location.origin}${lien}` : lien;
    };
    const tete = `<h2>Ton client sur SkanFact</h2>
      <p class="small muted">Invite-le à rejoindre son dossier : il en devient le propriétaire, voit ses livres à jour et peut y faire ses factures. Tu continues de tenir sa comptabilité, avec le même périmètre.</p>`;
    if (inv) {
      zone.innerHTML = `${tete}
        <p>Tu as invité <strong>${esc(inv.email)}</strong> : son lien vaut jusqu'au ${esc(jourTunis(inv.expire))}. ${esc(ETAT_EMAIL[inv.courriel] || '')}</p>
        ${secours ? `<label class="field mt">Le lien, à lui envoyer si l'e-mail n'arrive pas<span class="inline" style="flex-wrap:nowrap"><input type="text" id="rejoindre-lien" readonly value="${esc(secours)}" style="flex:1 1 auto;min-width:0">
          <button type="button" class="btn btn-sm" id="rejoindre-copier" style="flex:none">Copier le lien</button></span></label>` : ''}
        <p class="small" role="alert"></p>
        <div class="inline mt"><button type="button" class="btn" id="rejoindre-renvoyer">Envoyer un nouveau lien</button>
          <button type="button" class="btn btn-ghost" id="rejoindre-annuler">Annuler l'invitation</button></div>`;
      const copier = /** @type {HTMLElement | null} */ (zone.querySelector('#rejoindre-copier'));
      if (copier) copier.onclick = async () => {
        const champ = /** @type {HTMLInputElement} */ (zone.querySelector('#rejoindre-lien'));
        champ.select();
        try { await navigator.clipboard.writeText(champ.value); copier.textContent = 'Lien copié'; } catch { copier.textContent = 'Sélectionné : Ctrl+C pour le copier'; }
      };
      const re = /** @type {HTMLElement} */ (zone.querySelector('#rejoindre-renvoyer'));
      re.onclick = () => agir(() => inviter(inv.email), re);
      const an = /** @type {HTMLElement} */ (zone.querySelector('#rejoindre-annuler'));
      an.onclick = () => agir(() => appel('DELETE', chemin), an);
      return;
    }
    zone.innerHTML = `${tete}
      <label class="field">Son adresse e-mail<input type="email" id="rejoindre-email" maxlength="200" autocomplete="off" spellcheck="false" style="max-width:320px" value="${esc(d.email || '')}"></label>
      <p class="small" role="alert"></p>
      <button type="button" class="btn" id="rejoindre-inviter">Inviter mon client</button>`;
    const b = /** @type {HTMLElement} */ (zone.querySelector('#rejoindre-inviter'));
    b.onclick = () => agir(async () => {
      const champ = /** @type {HTMLInputElement} */ (zone.querySelector('#rejoindre-email'));
      const email = String(champ.value).trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { champ.focus(); throw new Error('Écris l\'adresse e-mail de ton client, par exemple gerant@entreprise.tn : rien n\'a été envoyé.'); }
      await inviter(email);
    }, b);
  }

  // La conversation du cabinet avec un client (plateforme/messagerie.js) : ses chemins passent par l'entreprise.
  // (1.117.0) Les modèles de messages du cabinet (0169) : lus et posés par toute son équipe.
  const modelesDuCabinet = {
    lire: async () => (await appel('GET', `/cabinets/${cabinetId}/messages/modeles`)).modeles,
    poser: (/** @type {string | null} */ id, /** @type {string} */ titre, /** @type {string} */ texte) => (id
      ? appel('PUT', `/cabinets/${cabinetId}/messages/modeles/${encodeURIComponent(id)}`, { titre, texte })
      : appel('POST', `/cabinets/${cabinetId}/messages/modeles`, { titre, texte })),
    retirer: (/** @type {string} */ id) => appel('DELETE', `/cabinets/${cabinetId}/messages/modeles/${encodeURIComponent(id)}`),
  };
  /** @param {HTMLElement} el @param {string} entreprise @param {any} o */
  const conversationAvec = (el, entreprise, o) => /** @type {any} */ (window).SkanMessagerie.conversation(el, {
    ...o, cote: 'cabinet', modeles: modelesDuCabinet, cle: entreprise, nomCabinet: nomDuCabinet, exportPdf,
    appel: (/** @type {string} */ m, /** @type {string} */ c, /** @type {unknown} */ b) => appel(m, `/entreprises/${encodeURIComponent(entreprise)}${c}`, b),
    // (1.177.0, 1.178.0) Le suivi de la conversation au cabinet (0182, 0183) : les notes pour l'équipe (le client ne les lit
    // jamais), la promesse du client, mon rappel, les déclarations déposées.
    suivi: {
      lire: () => appel('GET', `/cabinets/${cabinetId}/suivi/${encodeURIComponent(entreprise)}`),
      noter: (/** @type {string} */ texte) => appel('POST', `/cabinets/${cabinetId}/notes/${encodeURIComponent(entreprise)}`, { texte }),
      promettre: (/** @type {string} */ pour, /** @type {string} */ quoi) => appel('PUT', `/cabinets/${cabinetId}/promesses/${encodeURIComponent(entreprise)}`, { pour, quoi }),
      retirerPromesse: () => appel('DELETE', `/cabinets/${cabinetId}/promesses/${encodeURIComponent(entreprise)}`),
      remontrer: (/** @type {string} */ le) => appel('PUT', `/cabinets/${cabinetId}/rappels/${encodeURIComponent(entreprise)}`, { le }),
      retirerRappel: () => appel('DELETE', `/cabinets/${cabinetId}/rappels/${encodeURIComponent(entreprise)}`),
    },
  });
  /** @type {Map<string, Promise<{ blob: Blob, type: string, nom: string, adresse: string }>>} */ const fichiersLus = new Map();
  // (1.174.8) Les pièces de « Pièces reçues » que le cabinet a déposées lui-même : des documents du classeur d'un dossier.
  /** @type {Set<string>} */ const deposees = new Set();
  // Le contenu d'une pièce déposée, gardé le temps de la page (la même clé que `classeur.contenu`).
  const docDuClasseur = (/** @type {string} */ dossier, /** @type {string} */ document) => {
    const cle = `doc:${document}`;
    const deja = fichiersLus.get(cle);
    if (deja) return deja;
    const p = appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents/${encodeURIComponent(document)}`).then((/** @type {any} */ f) => {
      const blob = new Blob([Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0))], { type: f.type });
      return { blob, type: String(f.type), nom: String(f.nom), adresse: URL.createObjectURL(blob) };
    });
    p.catch(() => fichiersLus.delete(cle));
    fichiersLus.set(cle, p);
    return p;
  };
  const exempleCabinet = async () => { const w = /** @type {any} */ (window); if (w.SkanExempleCabinet || await w.SkanEcrans.charger('../../plateforme/exemple-cabinet.js')) return w.SkanExempleCabinet; throw new Error(w.SkanEcrans.pourquoi('L\'exemple ne s\'est pas chargé : vérifie ta connexion, puis réessaie.')); };
  /** @type {Record<string, any>} */ const pont = {
    commentUnClientArrive,
    dessinerRejoindre,
    bandeauMandats,
    // (1.370.0) L'exemple : le serveur le crée et le marque, exemple-cabinet.js le remplit.
    demo: async (/** @type {boolean} */ on, /** @type {any} */ suivi) => { if (on) await (await exempleCabinet()).charger({ api: pont, appel, cabinet: cabinetId, suivi }); else await appel('DELETE', `/cabinets/${cabinetId}/exemple`); return construireEtat(); },
    // Le PDF fait par le serveur (docs/pdf.md) : les documents de la paie d'un dossier.
    exportPdf,
    // Ton compte (lot onboarding, 0076 ; compte.js, le même que dans l'entreprise) et tes appareils (brique 74).
    dessinerCompte: (/** @type {HTMLElement} */ el, /** @type {any} */ v10) => /** @type {any} */ (window).SkanCompte.dessiner(el, { appel, modal: v10.modal, toast: v10.toast }),
    dessinerAppareils: (/** @type {HTMLElement} */ el) => /** @type {any} */ (window).SkanCompte.appareils(el, { appel }), entrees: () => /** @type {any} */ (window).SkanCompte.entrees({ appel }),
    // Les messages des clients (lot messagerie ; plateforme/messagerie.js) : la boîte de tous les clients, la
    // conversation d'un client, et le compte de ceux « À traiter » (la pastille du menu).
    // (1.115.0) La boîte ouvre la conversation du client choisi à droite de sa liste : la même, fabriquée ici.
    messagerie: {
      boite: (/** @type {HTMLElement} */ el, /** @type {any} */ o) => /** @type {any} */ (window).SkanMessagerie.boite(el, {
        ...o, appel, cabinet: cabinetId, nomCabinet: nomDuCabinet, conversation: conversationAvec, modeles: modelesDuCabinet,
      }),
      conversation: conversationAvec,
      compteurs: async () => (await appel('GET', `/cabinets/${cabinetId}/messages`)).compteurs,
      // (1.117.0) La boîte entière : la pastille du menu, et celle de chaque ligne de la liste des dossiers.
      lireBoite: () => appel('GET', `/cabinets/${cabinetId}/messages`),
      // (1.238.0) « Me le rappeler » depuis la paie : MON rappel sur le dossier (celui de sa conversation, que le client ne lit
      // pas) et une note pour l'équipe. Un rappel déjà posé, à venir et plus tôt, reste : on ne recule jamais un rappel.
      meRappeler: async (/** @type {string} */ entreprise, /** @type {string} */ le, /** @type {string} */ texte) => {
        const e = encodeURIComponent(entreprise);
        const suivi = /** @type {any} */ (await appel('GET', `/cabinets/${cabinetId}/suivi/${e}`)) || {};
        const deja = suivi.rappel ? String(suivi.rappel).slice(0, 10) : '';
        const auj = jourDeTunis();
        const garde = deja && deja > auj && deja <= le ? deja : '';
        if (!garde) await appel('PUT', `/cabinets/${cabinetId}/rappels/${e}`, { le });
        await appel('POST', `/cabinets/${cabinetId}/notes/${e}`, { texte: `Rappel du ${le.slice(8, 10)}/${le.slice(5, 7)} : ${texte}` });
        return { garde };
      },
    },
    // (1.152.0) « Pièces reçues » (0175) : les fichiers que les clients ont envoyés, tous dossiers confondus ; les classer,
    // défaire, et ouvrir le fichier (celui du fil, tel qu'il est arrivé).
    pieces: {
      // (1.174.8) La liste porte aussi les pièces que le cabinet a déposées lui-même (`depot`) : leurs gestes vont au classeur
      // du dossier, la page n'a pas à le savoir.
      lire: (/** @type {boolean} */ classees, /** @type {string | undefined} */ entreprise) =>
        appel('GET', `/cabinets/${cabinetId}/pieces${classees ? `?classees=1${entreprise ? `&entreprise=${encodeURIComponent(entreprise)}` : ''}` : ''}`)
          .then((/** @type {any} */ r) => { for (const p of (r && r.pieces) || []) if (p.depot) deposees.add(String(p.id)); return r; }),
      // (1.167.0, 0179) La raison du classement (saisie, vérifiée, rien, double, illisible, banque) et, pour une pièce
      // illisible, ce qu'on a redemandé au client.
      classer: (/** @type {string} */ entreprise, /** @type {string} */ message, /** @type {boolean} */ classee, /** @type {string | undefined} */ raison, /** @type {string | undefined} */ note) => deposees.has(message)
        ? appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(entreprise)}/documents/${encodeURIComponent(message)}/classement`,
          { classee, ...(classee && raison ? { raison: raison === 'client' ? 'rien' : raison } : {}) })
        : appel('POST', `/entreprises/${encodeURIComponent(entreprise)}/messages/${encodeURIComponent(message)}/classee`,
          { classee, ...(classee && raison ? { raison } : {}), ...(classee && note ? { note } : {}) }),
      // (1.167.0) Le fichier lui-même, pour l'aperçu de la page (la photo telle quelle, la page d'un PDF dessinée ici par
      // plateforme/apercu-pdf.js) : rien ne part ailleurs. Gardé le temps de la page, une fois par fichier.
      contenu: (/** @type {string} */ entreprise, /** @type {string} */ fichier) => {
        if (deposees.has(fichier)) return docDuClasseur(entreprise, fichier);
        const deja = fichiersLus.get(fichier);
        if (deja) return deja;
        const p = appel('GET', `/entreprises/${encodeURIComponent(entreprise)}/messages/fichiers/${encodeURIComponent(fichier)}`).then((/** @type {any} */ f) => {
          const blob = new Blob([Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0))], { type: f.type });
          return { blob, type: String(f.type), nom: String(f.nom), adresse: URL.createObjectURL(blob) };
        });
        p.catch(() => fichiersLus.delete(fichier));
        fichiersLus.set(fichier, p);
        return p;
      },
      apercuPdf: (/** @type {Blob} */ blob, /** @type {number} */ largeur, /** @type {number} */ numero) => /** @type {any} */ (window).SkanApercuPdf.pageEnImage(blob, largeur, numero),
      enregistrer: (/** @type {string} */ entreprise, /** @type {string} */ fichier) => deposees.has(fichier) ? docDuClasseur(entreprise, fichier).then((/** @type {any} */ f) => {
        const a = document.createElement('a'); a.href = f.adresse; a.download = f.nom; document.body.appendChild(a); a.click(); a.remove();
      }) : /** @type {any} */ (window).SkanMessagerie.ouvrirFichier(
        (/** @type {string} */ m, /** @type {string} */ c, /** @type {unknown} */ b) => appel(m, `/entreprises/${encodeURIComponent(entreprise)}${c}`, b), fichier, true),
      // Redemander une pièce illisible : un message du cabinet, avec la demande, dans la conversation du client.
      redemander: (/** @type {string} */ entreprise, /** @type {string} */ texte, /** @type {string} */ demande) =>
        appel('POST', `/entreprises/${encodeURIComponent(entreprise)}/messages`, { cote: 'cabinet', texte, demande }),
      ouvrir: (/** @type {string} */ entreprise, /** @type {string} */ fichier) => /** @type {any} */ (window).SkanMessagerie.ouvrirFichier(
        (/** @type {string} */ m, /** @type {string} */ c, /** @type {unknown} */ b) => appel(m, `/entreprises/${encodeURIComponent(entreprise)}${c}`, b), fichier),
      // (1.172.0, 0180) Joindre une pièce reçue à une écriture de ses livres (l'achat saisi sans justificatif) ; la détacher,
      // c'est la remettre à classer (`classer(…, false)`).
      joindre: (/** @type {string} */ entreprise, /** @type {string} */ message, /** @type {string} */ ecriture) => deposees.has(message)
        ? appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(entreprise)}/documents/${encodeURIComponent(message)}/classement`, { classee: true, raison: 'jointe', ecriture })
        : appel('POST', `/entreprises/${encodeURIComponent(entreprise)}/messages/${encodeURIComponent(message)}/jointe`, { ecriture }),
    },
    // (1.172.0, 0180) Le classeur d'un client : les documents que le cabinet y range (le dossier permanent, les courriers,
    // l'accusé d'une déclaration, les pièces déposées), une demande datée au client, et l'export.
    classeur: {
      documents: (/** @type {string} */ dossier) => appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents`),
      // Le contenu d'un document, gardé le temps de la page (comme une pièce reçue).
      contenu: (/** @type {string} */ dossier, /** @type {string} */ document) => {
        const cle = `doc:${document}`;
        const deja = fichiersLus.get(cle);
        if (deja) return deja;
        const p = appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents/${encodeURIComponent(document)}`).then((/** @type {any} */ f) => {
          const blob = new Blob([Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0))], { type: f.type });
          return { blob, type: String(f.type), nom: String(f.nom), adresse: URL.createObjectURL(blob) };
        });
        p.catch(() => fichiersLus.delete(cle));
        fichiersLus.set(cle, p);
        return p;
      },
      // Ranger un fichier (un File du navigateur) : il part en base 64, le serveur le reconnaît à ses premiers octets.
      deposer: async (/** @type {string} */ dossier, /** @type {any} */ o, /** @type {File} */ fichier) => {
        const octets = new Uint8Array(await fichier.arrayBuffer());
        let binaire = '';
        for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
        return appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents`, {
          rubrique: o.rubrique, categorie: o.categorie || null, periode: o.periode || null, titre: String(o.titre || fichier.name).slice(0, 200),
          detail: o.detail ? String(o.detail).slice(0, 300) : null, echeance: o.echeance || null, provenance: o.provenance ? String(o.provenance).slice(0, 100) : null,
          nom: String(fichier.name || 'piece').slice(0, 200), contenu: btoa(binaire), remplace: o.remplace || null,
        });
      },
      // (1.209.0) Ranger une page que le serveur imprime (l'état de rapprochement) : le PDF ne passe pas par le poste, il
      // va de l'imprimeur du serveur au classeur. `raison` le classe du même geste (« rapprochée » : rien à saisir).
      deposerPdf: async (/** @type {string} */ dossier, /** @type {string} */ html, /** @type {string} */ nom, /** @type {any} */ o) => {
        const lu = /** @type {any} */ (await appel('POST', '/pdf', { html, nom }));
        const doc = /** @type {any} */ (await appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents`, {
          rubrique: o.rubrique, categorie: o.categorie || null, periode: o.periode || null, titre: String(o.titre).slice(0, 200),
          detail: o.detail ? String(o.detail).slice(0, 300) : null, echeance: null, provenance: o.provenance ? String(o.provenance).slice(0, 100) : null,
          nom: String(lu.nom || nom).slice(0, 200), contenu: String(lu.pdf), remplace: o.remplace || null, paie: !!o.paie,
        }));
        if (o.raison) {
          await appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents/${encodeURIComponent(doc.id)}/classement`, { classee: true, raison: o.raison });
        }
        return doc;
      },
      classer: (/** @type {string} */ dossier, /** @type {string} */ document, /** @type {boolean} */ classee, /** @type {string | undefined} */ raison, /** @type {string | undefined} */ ecriture) =>
        appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents/${encodeURIComponent(document)}/classement`,
          { classee, ...(classee && raison ? { raison } : {}), ...(classee && ecriture ? { ecriture } : {}) }),
      // Une demande au client, datée ou non, dans sa conversation (la messagerie, comme « Demander » partout).
      demander: (/** @type {string} */ entreprise, /** @type {string} */ texte, /** @type {string} */ demande, /** @type {string | null} */ pour) =>
        appel('POST', `/entreprises/${encodeURIComponent(entreprise)}/messages`, { cote: 'cabinet', texte, demande, ...(pour ? { pour } : {}) }),
      // Plusieurs demandes d'un coup (le dossier permanent d'un client qui arrive) : un seul message, qu'il coche à mesure.
      demanderGroupe: (/** @type {string} */ entreprise, /** @type {string} */ texte, /** @type {string[]} */ demandes) =>
        appel('POST', `/entreprises/${encodeURIComponent(entreprise)}/messages`, { cote: 'cabinet', texte, demandes }),
      // Le PDF d'une page HTML fait par le serveur (l'index de l'export), en octets ; null sans l'outil ou sans réseau.
      pdf: async (/** @type {string} */ html, /** @type {string} */ nom) => {
        try {
          const lu = await appel('POST', '/pdf', { html, nom });
          return Uint8Array.from(atob(String(lu.pdf)), (c) => c.charCodeAt(0));
        } catch (e) { const x = /** @type {any} */ (e); if (x && (x.indisponible || x.horsLigne)) return null; throw e; }
      },
      // Le fichier d'un fil, en octets (l'export range les pièces reçues).
      octetsPiece: async (/** @type {string} */ entreprise, /** @type {string} */ fichier) => {
        const f = await appel('GET', `/entreprises/${encodeURIComponent(entreprise)}/messages/fichiers/${encodeURIComponent(fichier)}`);
        return Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0));
      },
      enregistrer: async (/** @type {string} */ nom, /** @type {Uint8Array | Blob | string} */ contenu) => telecharger(nom, contenu),
      // (1.173.0, 0181) Classer en double EN NOMMANT la jumelle (une pièce reçue, ou un document), pour une pièce reçue
      // (`message`) ou un document du cabinet (`document`).
      doubler: (/** @type {string} */ dossier, /** @type {'message' | 'document'} */ quoi, /** @type {string} */ id, /** @type {'message' | 'document'} */ sorte, /** @type {string} */ jumelle) =>
        quoi === 'message'
          ? appel('POST', `/entreprises/${encodeURIComponent(dossier)}/messages/${encodeURIComponent(id)}/double`, { sorte, jumelle })
          : appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents/${encodeURIComponent(id)}/double`, { sorte, jumelle }),
      // Ranger une pièce dans un autre mois (null : celui de son arrivée, pour une pièce reçue).
      mois: (/** @type {string} */ dossier, /** @type {'message' | 'document'} */ quoi, /** @type {string} */ id, /** @type {string | null} */ mois) =>
        quoi === 'message'
          ? appel('POST', `/entreprises/${encodeURIComponent(dossier)}/messages/${encodeURIComponent(id)}/mois`, { mois })
          : appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/documents/${encodeURIComponent(id)}/mois`, { mois }),
      // Les lectures déjà faites (le fournisseur, la date, le total d'une pièce), et si l'IA se propose ici.
      lectures: (/** @type {string} */ dossier) => appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/lectures`),
      // Lire une pièce par l'IA (`ia`, confirmé pour CE fichier ; le serveur vérifie l'accord), ou son fichier El Fatoora sans elle (1.325.0).
      lire: (/** @type {string} */ dossier, /** @type {'message' | 'document'} */ quoi, /** @type {string} */ id, ia = true) =>
        appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/lectures`, { [quoi]: id, ia }),
      // L'export gardé sept jours sur le serveur : on l'y dépose, on en liste les liens, on en rouvre un.
      deposerExport: async (/** @type {string} */ dossier, /** @type {string} */ nom, /** @type {string} */ quoi, /** @type {Uint8Array} */ octets) => {
        let binaire = '';
        for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
        return appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/exports`, { nom, quoi, contenu: btoa(binaire) });
      },
      exports: (/** @type {string} */ dossier) => appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/exports`),
      ouvrirExport: async (/** @type {string} */ dossier, /** @type {string} */ id) => {
        const f = await appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/exports/${encodeURIComponent(id)}`);
        return telecharger(String(f.nom), Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0)));
      },
      // Le lien d'un export, à copier : il ouvre le classeur sur cet export (une personne du cabinet, connectée).
      lienExport: (/** @type {string} */ dossier, /** @type {string} */ id) =>
        `${location.origin}${location.pathname}#/dossier/${encodeURIComponent(dossier)}/classeur/export/${encodeURIComponent(id)}`,
      // La demande, aussi par e-mail à l'adresse de la fiche du dossier (Skander, 29/10/2026).
      courriel: (/** @type {string} */ dossier, /** @type {string} */ message) =>
        appel('POST', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(dossier)}/demandes/${encodeURIComponent(message)}/courriel`),
    },
    // (1.172.0) Qui regarde aussi une pièce du classeur (serveur/v10/presence.ts) : l'identifiant de la pièce, et rien
    // d'autre ; null sans réseau ou sans droit (la ligne se tait).
    presence: async (/** @type {string} */ entreprise, /** @type {string} */ piece, /** @type {boolean} */ quitte) => {
      // (1.173.0) Par la route du cabinet : celle des pièces de l'entreprise refuse un cabinet.
      try { return (await appel('GET', `/cabinets/${cabinetId}/classeur/${encodeURIComponent(entreprise)}/presence?piece=${encodeURIComponent(piece)}${quitte ? '&quitte=1' : ''}`)).autres || []; } catch { return null; }
    },
    // (1.152.0) Les modèles du cabinet, depuis la barre ; (1.387.92, CABPORTEFEUILLE-21) depuis « Écrire à… », le modèle choisi se pose dans le message (`utiliser`), rempli pour ce client.
    modeles: (/** @type {any} */ o) => /** @type {any} */ (window).SkanMessagerie.fenetreModeles({ modeles: modelesDuCabinet, ...(o && o.utiliser ? { utiliser: o.utiliser, client: o.client || null, mois: o.mois || null } : {}) }),
    // (1.152.0) Le code du cabinet, que le menu de la barre copie (le même que Réglages › Le code de ton cabinet).
    codeCabinet: () => code,
    // (1.152.0) La personne connectée, pour le pied de la barre : son nom, son adresse, son rôle au cabinet.
    profil: async () => {
      const m = await appel('GET', '/moi');
      // La barre le demande dès son dessin (l'équipe n'est peut-être pas encore lue) ; un rôle se dit une fois (libelleRole).
      const membres = equipeLue.membres.length ? equipeLue.membres : ((await appel('GET', `/cabinets/${cabinetId}/equipe`)).membres || []);
      const membre = membres.find((/** @type {any} */ x) => x.utilisateur === m.id);
      return { nom: m.nom, email: m.email, roleTexte: membre ? [...new Set((membre.roles || []).map(libelleRole))].join(', ') : '' };
    },
    unlock: async () => ({ state: await ouvrirLeCabinet(), created: false, reorganized: null, exemple: null }),
    state: construireEtat,
    // Verrouiller ferme la session : on rouvre avec son mot de passe, comme la v10 le promet.
    lock: async () => {
      try { await fetch('/v1/deconnexion', { method: 'POST', headers: { authorization: `Bearer ${jeton}` } }); } catch { /* la session se ferme de toute façon ici */ }
      try { sessionStorage.removeItem('skanfact.jeton'); localStorage.removeItem('skanfact.jeton'); localStorage.removeItem('skanfact.hors_ligne'); localStorage.removeItem('skanfact.poste_de'); localStorage.removeItem(EMPORTES); } catch { /* rien à retirer */ }
      // Ce que le poste gardait pour le hors-ligne (les copies chiffrées et leur clé) s'efface aussi. (1.104.0) Par le
      // poste : une lecture gardée en route (les dossiers emportés) ne recrée plus la base qu'on vient d'effacer.
      if (poste) await poste.effacer();
      else try { indexedDB.deleteDatabase('skanfact-poste'); } catch { /* rien de gardé */ }
      location.replace('/');
      return true;
    },

    // Le livre d'un dossier.
    livreIndex: async (/** @type {string} */ id) => ({ format: 1, exercices: (await moisEtExercices(id)).exercices }),
    // (1.127.0) « Ce mois-ci » dans le Suivi d'un dossier : les pièces du mois arrivées dans ses livres, ce qui attend au
    // brouillard, la dernière validation (le résumé que lit aussi le client). Sans le droit : null, la carte se tait.
    ceMois: async (/** @type {string} */ id, /** @type {string} */ du, /** @type {string} */ au) => {
      try { return await appel('GET', `/entreprises/${id}/compta/resume?du=${encodeURIComponent(du)}&au=${encodeURIComponent(au)}`); } catch (e) { if (/** @type {any} */ (e).statut === 403) return null; throw e; }
    },
    // (1.135.0) Les justificatifs que le client a joints à la pièce d'une écriture (son achat ou sa vente) : la liste, un fichier
    // ouvert dans un onglet (point 13 ; 0174 ; l'onglet s'ouvre avant l'appel, après le navigateur le bloquerait) et, depuis
    // la 1.325.1, la lecture d'un fichier El Fatoora (en-tête, lignes, TVA taux par taux), que l'écran montre en feuille.
    justificatifsEcriture: async (/** @type {string} */ id, /** @type {string} */ ecriture) =>
      /** @type {{ fichier: string, nom: string, type: string, taille: number }[]} */ ((await appel('GET', `/entreprises/${id}/compta/ecritures/${encodeURIComponent(ecriture)}/justificatifs`)).justificatifs || []),
    lireJustificatif: (/** @type {string} */ id, /** @type {string} */ ecriture, /** @type {string} */ fichier) => appel('GET', `/entreprises/${id}/compta/ecritures/${encodeURIComponent(ecriture)}/justificatifs/${encodeURIComponent(fichier)}/efacture`),
    ouvrirJustificatif: async (/** @type {string} */ id, /** @type {string} */ ecriture, /** @type {string} */ fichier) => {
      const onglet = window.open('', '_blank');
      try {
        const f = await appel('GET', `/entreprises/${id}/compta/ecritures/${encodeURIComponent(ecriture)}/justificatifs/${encodeURIComponent(fichier)}`);
        const adresse = URL.createObjectURL(new Blob([Uint8Array.from(atob(String(f.contenu)), (c) => c.charCodeAt(0))], { type: f.type }));
        if (onglet) /** @type {any} */ (window).SkanMessagerie.montrerFichier(onglet, adresse, f.nom, f.type);
        setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
      } catch (e) { if (onglet) onglet.close(); throw e; }
    },
    livres: async (/** @type {string} */ id) => {
      const d = dossiers.get(id);
      const m = await moisEtExercices(id);
      return { dossier: d, tousLesMois: m.mois, exercices: m.exercices };
    },
    // Une année sans écriture et sans exercice ouvert n'a pas encore de livre : l'écran propose de le
    // commencer (son exercice, sa balance d'ouverture).
    livre: async (/** @type {string} */ id, /** @type {string} */ annee) => {
      const d = dossiers.get(id) || { id, name: '', matricule: '', manual: false, mandat: '' };
      // 1.63.0 — avec la paie du dossier (ses salariés, ses bulletins) ; un mandat qui ne comprend pas la paie ne ferme
      // pas le livre : l'onglet Paie reste vide, et le serveur dit pourquoi au premier geste.
      // (1.124.0) Ce mandat-là, on le sait d'avance : la paie n'est pas demandée (un refus du serveur à chaque ouverture du
      // dossier, revue du mois d'un client, point 12). Un dossier tenu, ou un mandat dont on ne connaît pas l'étendue, la lit.
      // (1.390.31, issue 6 CAB-23) Un refus déjà reçu pour cette personne (son rôle ne lui ouvre pas la paie) ne se
      // redemande pas à chaque ouverture du livre — la déclaration, la saisie : rien ne changeait à l'écran, mais le serveur
      // répondait 403 à chaque fois. Un geste de paie, lui, la redemande (et dit le refus) ; recharger la page aussi.
      const sansPaie = (!!d.perimetre && !d.manual && Array.isArray(d.perimetre) && !d.perimetre.includes('paie')) || paieRefus.has(id);
      const paie = sansPaie ? Promise.resolve(paieLue.delete(id))
        : paieDe(id).catch((/** @type {any} */ e) => { if (e && e.statut === 403) { paieLue.delete(id); paieRefus.set(id, String(e.message || '')); return []; } throw e; });
      const [ecritures] = await Promise.all([ecrituresDe(id, `${annee}-01-01`, `${annee}-12-31`), exercicesDe(id), paie]);
      if (!ecritures.length && !exerciceDe(id, annee)) return { dossier: d, livre: null };
      return { dossier: d, livre: await livreDe(id, annee, ecritures) };
    },
    // L'exercice est-il ouvert sur le serveur ? (L'écran propose sinon d'en reprendre les soldes.)
    exerciceOuvert: (/** @type {string} */ id, /** @type {string} */ annee) => !!exerciceDe(id, annee), paieRefusee: (/** @type {string} */ id) => paieRefus.get(id) || '',

    // ── La reprise (brique 39) : l'exercice s'ouvre sur le serveur, avec sa balance d'ouverture ──
    reprendre: async (/** @type {any} */ o) => {
      // Le tiers d'une ligne (son nom) vient d'un FEC : les à-nouveaux d'un client ou d'un fournisseur (C61).
      const ouverture = (o.ouverture || []).map((/** @type {any} */ l) => {
        const tiers = String(l.tiers || '').trim().slice(0, 200);
        return { compte: String(l.compte || '').trim(), libelle: String(l.libelle || ''), ...(tiers ? { tiers } : {}), debit: montant(l.debit), credit: montant(l.credit) };
      });
      await appel('POST', `/entreprises/${o.dossierId}/compta/exercices`, { annee: Number(o.annee), ...(o.du ? { du: String(o.du) } : {}), ouverture });
      await exercicesDe(o.dossierId);
      return { livre: await livreDe(o.dossierId, o.annee) };
    },
    // Une balance d'ouverture lue dans un classeur Excel ou un CSV, choisi sur l'ordinateur (lecture : compta.js) ; rien
    // ne part au serveur avant que la fenêtre l'envoie (« Créer le livre », « Ouvrir l'exercice »), et seulement ses lignes.
    // Un FEC (C61) : ses soldes au premier jour du livre (`o.du`), par la règle de la clôture, recomptés sur
    // le fichier (plateforme/fec.js) ; et son rapport, que la fenêtre montre avant de changer la balance.
    importerBalance: async (/** @type {any} */ o = {}) => {
      const f = await choisirFichier('.xlsx,.xlsm,.xls,.ods,.csv,.txt');
      if (!f) return { annule: true };
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      /** @type {any} */ const FEC = /** @type {any} */ (window).SkanFec;
      const texte = await lireTableur(f);
      // (1.390.220) `o.tiers` : la balance des tiers d'un ancien logiciel détaille `o.lignes` client par client (compta.js, detailParTiers).
      if (o.tiers) { const r = KC.detailParTiers(KC.rangeesDeTexte(texte), o.lignes || [], f.name); if (r.motif) throw new Error(r.motif); return { lignes: r.lignes, ignorees: r.ignorees, rapport: r.rapport, codes: r.codes || {}, fichier: f.name }; } if (o.plan) { const r = KC.planDepuisRangees(KC.rangeesDeTexte(texte)); if (r.motif) throw new Error(r.motif); return { comptes: r.comptes, ignorees: r.ignorees, fichier: f.name }; } if (o.brute) { const r = KC.balanceDepuisCsv(KC.rangeesDeTexte(texte)); if (r.motif) throw new Error(r.motif); return { lignes: r.lignes, ignorees: r.ignorees, fichier: f.name }; } // (1.390.281) le plan du cabinet ; (1.390.283) le cumul, classes 6 et 7 gardées
      if (FEC.estFec(texte)) {
        const lu = FEC.lire(texte);
        if (!lu.ok) throw new Error(lu.motif);
        const du = /^\d{4}-\d{2}-\d{2}$/.test(String(o.du || '')) ? String(o.du) : `${Number(o.annee) || new Date().getFullYear()}-01-01`;
        const r = FEC.ouverture(lu, du, KC);
        if (!r.ok) throw new Error(r.motif);
        return { lignes: r.lignes, ignorees: [], fichier: f.name, rapport: FEC.rapport(r, f.name) };
      }
      const r = KC.repriseDepuisBalance(KC.rangeesDeTexte(texte), f.name); // (1.369.0) les soldes, le résultat des classes 6 et 7 au compte 13, le nom des tiers : au moteur
      if (r.motif) throw new Error(r.motif);
      return { lignes: r.lignes, ignorees: r.ignorees, fichier: f.name, balance: r.balance };
    },

    // ── Les fichiers du livre (brique 39 bis) : le tableau CSV (le BOM que la v10 posait, pour Excel
    // en français) et le fichier des écritures (FEC), téléchargés par le navigateur ; rien ne part au
    // serveur.
    // Les écritures de TOUS les clients d'une période, en un fichier (brique 41 bis) : le plan de la v10
    // (cabcore.js, ecrituresPlan : les mois où chaque client a des écritures), les livres lus au
    // serveur, les colonnes du livre-journal de SkanFact, et le regroupement de la v10 (mergeEcritures :
    // Client, Matricule, Mois devant chaque ligne). Rien ne part au serveur.
    exportEcritures: async (/** @type {any} */ o = {}) => {
      /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
      const plan = K.ecrituresPlan(await construireEtat(), o);
      if (!plan.packs.length && !(plan.sans || []).length) throw new Error('Aucune écriture sur cette période.');
      const du = `${o.from || plan.mois[0]}-01`, fin = String(o.to || plan.mois.at(-1));
      const au = new Date(Date.UTC(Number(fin.slice(0, 4)), Number(fin.slice(5, 7)), 0)).toISOString().slice(0, 10);
      /** @type {Map<string, any[]>} */ const livres = new Map();
      /** @type {Map<string, string>} */ const interdits = new Map(); for (const p of [...plan.packs, ...(plan.sans || [])]) { if (livres.has(p.id) || interdits.has(p.id)) continue; if (await /** @type {any} */ (window).cabinet.exportPermis(p.id)) interdits.set(p.id, p.name); else livres.set(p.id, await ecrituresDe(p.id, du, au)); } if (!livres.size) throw new Error('Ton rôle ne valide aucun de ces dossiers : leur comptabilité s\'exporte par qui les valide.'); plan.packs = plan.packs.filter((/** @type {any} */ p) => livres.has(p.id)); plan.sans = (plan.sans || []).filter((/** @type {any} */ p) => livres.has(p.id)); // (1.390.391) le serveur dit, dossier par dossier, qui exporte
      const tete = ['N°', 'Date', 'Journal', 'Pièce', 'Compte', 'Tiers', 'Libellé', 'Débit', 'Crédit', 'Lettrage', 'État'];
      const etatDe = (/** @type {any} */ e) => (e.statut !== 'validee' ? 'brouillard' : e.contrepassee ? 'contre-passée' : 'validée');
      const sources = K.packsAvecOuvertures(plan, livres).map((/** @type {any} */ p) => {
        const lignes = (livres.get(p.id) || []).filter((e) => String(e.date).startsWith(p.month)).flatMap((e) => e.lignes.map((/** @type {any} */ l) => K.toCsvLine([
          e.chaine ?? '', K.csvDate(e.date), e.journal, e.piece || '', l.compte, l.tiers || '', l.libelle || e.libelle,
          K.csvMontant(nombre(l.debit)), K.csvMontant(nombre(l.credit)), l.lettre || '', etatDe(e)])));
        return { name: p.name, matricule: p.matricule, month: p.month, csv: [K.toCsvLine(tete), ...lignes].join('\r\n') };
      });
      const out = K.mergeEcritures(sources);
      const periode = du.slice(0, 7) === fin ? fin : `${du.slice(0, 7)}_${fin}`;
      const f = telecharger(`ecritures-${slug(nomDuCabinet || 'cabinet')}-${periode}.csv`, out.csv);
      return { path: f.path, lignes: out.lignes, dossiers: out.dossiers, vides: out.vides, interdits: [...interdits.values()], illisibles: [], mois: [...new Set(sources.map((/** @type {any} */ x) => x.month))] };
    },
    exportPermis: (/** @type {string} */ id) => appel('GET', `/entreprises/${id}/compta/export`).then(() => '', (/** @type {any} */ x) => { if (x.statut === 403) return String(x.message); if (x.horsLigne) return ''; throw x; }), exportCsv: async (/** @type {string} */ texte, /** @type {string} */ nom) => telecharger(`${slug(nom || 'dossiers')}.csv`, `\uFEFF${String(texte || '')}`), exportXlsx: async (/** @type {{ chemin: string, octets: string }[]} */ fichiers, /** @type {string} */ nom) => telecharger(`${slug(nom || 'export')}.xlsx`, /** @type {any} */ (window).SkanZip.creer(fichiers)),
    exportFec: async (/** @type {string} */ texte, /** @type {string} */ nom) => telecharger(String(nom || 'FEC.txt').split(/[\\/]/).pop() || 'FEC.txt', String(texte || '')),
    // Réimporter depuis un tableur : le fichier choisi est lu dans le navigateur et comparé au livre
    // du serveur (l'analyse de la v10) ; la fenêtre dit ce que l'import fera avant d'écrire quoi que ce soit.
    // Un FEC (C62) : ses écritures de l'exercice, ses journaux devenus ceux de SkanFact (plateforme/fec.js), puis la même
    // analyse ; la fenêtre dit d'abord ce que le fichier devient.
    lireEcrituresTableur: async (/** @type {string} */ id, /** @type {string} */ annee) => {
      const f = await choisirFichier('.xlsx,.xlsm,.xls,.ods,.csv,.txt');
      if (!f) return { annule: true };
      let texte = await lireTableur(f);
      const livre = await livreDe(id, annee);
      /** @type {any} */ const FEC = /** @type {any} */ (window).SkanFec;
      /** @type {{ html: string } | null} */ let fec = null;
      if (FEC.estFec(texte)) {
        const lu = FEC.lire(texte);
        if (!lu.ok) throw new Error(lu.motif);
        const ex = livre.exercice || {};
        const conv = FEC.versLeLivre(lu, ex);
        const jour = (/** @type {string} */ d) => String(d).split('-').reverse().join('/');
        if (!conv.lignes) throw new Error(`Ce FEC n'a aucune écriture du ${jour(ex.du)} au ${jour(ex.au)} : il va du ${jour(lu.du)} au ${jour(lu.au)}. Ouvre le livre de son année pour la reprendre.`);
        texte = conv.texte;
        fec = { html: FEC.rapportLivre(conv, ex) };
      }
      const analyse = analyser(livre, texte);
      const cle = String(++lectureSuivante);
      lectures.set(cle, texte);
      return { fichier: cle, nom: f.name, analyse, ...(fec ? { fec } : {}) };
    },
    // Puis l'import : les pièces nouvelles et les brouillards corrigés partent en lots (chacune entre,
    // ou est nommée avec sa raison) ; une validée que le fichier change se corrige à part, si on l'a
    // demandé : sa contre-passation et sa version corrigée, d'un geste. Ce que le serveur refuse se dit.
    importerEcrituresTableur: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {string} */ cle, /** @type {boolean} */ corriger) => {
      const texte = lectures.get(String(cle));
      if (texte === undefined) throw new Error('Ce fichier n\'est plus ouvert : choisis-le de nouveau.');
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
      const livre = await livreDe(id, annee);
      const a = analyser(livre, texte);
      /** @type {{ ajoutees: number, remplacees: number, corrigees: number, identiques: number, refusees: any[], validees: any[], desequilibrees: any[], comptesNouveaux: string[] }} */
      const out = { ajoutees: 0, remplacees: 0, corrigees: 0, identiques: 0, refusees: [], validees: [], desequilibrees: [], comptesNouveaux: [] };
      /** @type {{ p: any, piece: any }[]} */ const envois = [];
      for (const p of a.pieces) {
        if (p.action === 'identique') out.identiques++;
        else if (p.action === 'refusee') out.refusees.push({ nom: nomDePiece(p), lignes: p.lignes_csv, motif: p.motif });
        else if (p.action === 'nouvelle') envois.push({ p, piece: { ecriture: pieceVersLeServeur(p) } });
        else if (p.action === 'brouillard') envois.push({ p, piece: { ecriture: pieceVersLeServeur(p), remplace: { id: p.cibleId, revision: revisions.get(p.cibleId) ?? 1 } } });
        else if (p.action === 'validee' && !corriger) out.validees.push({ nom: nomDePiece(p), numero: p.cibleNumero, lignes: p.lignes_csv });
      }
      for (let i = 0; i < envois.length; i += 500) {
        const tranche = envois.slice(i, i + 500);
        const r = await appel('POST', `/entreprises/${id}/compta/ecritures/lot`, { pieces: tranche.map((x) => x.piece) });
        (r.resultats || []).forEach((/** @type {any} */ x, /** @type {number} */ k) => {
          const p = tranche[k]?.p;
          if (x.statut === 'ajoutee') out.ajoutees++;
          else if (x.statut === 'remplacee') out.remplacees++;
          else out.refusees.push({ nom: nomDePiece(p), lignes: p?.lignes_csv, motif: x.motif });
        });
      }
      if (corriger) {
        for (const p of a.pieces.filter((/** @type {any} */ x) => x.action === 'validee')) {
          const cible = (livre.ecritures || []).find((/** @type {any} */ e) => e.id === p.cibleId) || {};
          try {
            await appel('POST', `/entreprises/${id}/compta/ecritures/${p.cibleId}/corriger`, { date: KC.dateDuMiroir(livre, cible, K.today()), ecriture: pieceVersLeServeur(p) });
            out.corrigees++;
          } catch (e) { out.refusees.push({ nom: nomDePiece(p), lignes: p.lignes_csv, motif: e instanceof Error ? e.message : String(e) }); }
        }
      }
      lectures.delete(String(cle));
      return { ...out, livre: await livreDe(id, annee) };
    },

    // ── La banque (brique 40, C19 à C21) : le relevé se lit dans le navigateur (le lecteur de la v10),
    // son empreinte est celle de ses octets ; l'import, les rapprochements et les réglages vont au
    // serveur, qui refait chaque contrôle. L'automatique juge comme la v10, puis pose au serveur.
    lireReleve: async (/** @type {any} */ o = {}) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      let cle = String((o && o.chemin) || '');
      let lu = lecturesReleve.get(cle);
      if (!lu) {
        const f = await choisirFichier('.xlsx,.xlsm,.xls,.ods,.csv,.txt');
        if (!f) return { annule: true };
        const octets = new Uint8Array(await f.arrayBuffer());
        const empreinte = [...new Uint8Array(await crypto.subtle.digest('SHA-256', octets))].map((b) => b.toString(16).padStart(2, '0')).join('');
        lu = { texte: await lireTableur(f), empreinte };
        cle = `${++lectureSuivante}/${f.name}`;
        lecturesReleve.set(cle, lu);
      }
      const rangees = KC.rangeesDeTexte(lu.texte);
      // (1.216.0) Les premières rangées brutes : l'écran montre le fichier sous le choix de ses colonnes (la maquette).
      return { ...KC.releveDepuisCsv(rangees, (o && o.assoc) || null), fichier: cle, empreinte: lu.empreinte, rangees: rangees.slice(0, 40), nRangees: rangees.length };
    },
    ajouterReleve: async (/** @type {any} */ o) => {
      const r = o.releve || {};
      const cree = await appel('POST', `/entreprises/${o.dossierId}/compta/releves`, {
        annee: Number(o.annee), compte: String(r.compte || '').trim(), banque: String(r.banque || '').slice(0, 60),
        fichier: String(r.fichier || '').split('/').pop()?.slice(0, 200) || '', empreinte: String(r.empreinte || ''),
        soldeDebut: signe(r.soldeDebut), soldeFin: signe(r.soldeFin),
        lignes: (r.lignes || []).map((/** @type {any} */ l) => ({ date: String(l.date), libelle: String(l.libelle || '').slice(0, 500), reference: String(l.reference || '').slice(0, 100), montant: signe(l.montant) })),
      });
      const livre = await livreDe(o.dossierId, o.annee);
      return { ok: true, releve: (livre.releves || []).find((/** @type {any} */ x) => x.id === cree.id), livre };
    },
    supprimerReleve: async (/** @type {any} */ o) => {
      await appel('DELETE', `/entreprises/${o.dossierId}/compta/releves/${o.id}`);
      return { ok: true, ecrituresGardees: 0, livre: await livreDe(o.dossierId, o.annee) };
    },
    rapprocher: async (/** @type {any} */ o) => {
      const c = o.choix || {};
      const livre0 = c.ecritureId ? await livreDe(o.dossierId, o.annee) : null;
      const pose = c.ecritureId
        ? { ligne: o.ligneId, ecritureLigne: ligneDuLivre(livre0, c.ecritureId, c.ligne), niveau: c.niveau || 'certain', auto: false, ...autresDuLivre(livre0, c.autres) }
        : { ligne: o.ligneId, ecritureLigne: null, niveau: 'aucun', auto: false };
      await appel('POST', `/entreprises/${o.dossierId}/compta/releves/${o.releveId}/rapprochements`, { poses: [pose] });
      return { ok: true, niveau: pose.niveau, livre: await livreDe(o.dossierId, o.annee) };
    },
    // (1.206.0) Plusieurs lignes d'un geste (« Valider les 3 » de la Banque, et son « Annuler ») : UN appel, qui pose
    // tout ou rien ; une ligne sans écriture se défait.
    rapprocherPlusieurs: async (/** @type {any} */ o) => {
      const livre = await livreDe(o.dossierId, o.annee);
      const poses = (o.choix || []).map((/** @type {any} */ c) => (c.ecritureId
        ? { ligne: c.ligneId, ecritureLigne: ligneDuLivre(livre, c.ecritureId, c.ligne), niveau: 'certain', auto: c.auto === true, ...autresDuLivre(livre, c.autres) }
        : { ligne: c.ligneId, ecritureLigne: null, niveau: 'aucun', auto: false }));
      if (poses.length) await appel('POST', `/entreprises/${o.dossierId}/compta/releves/${o.releveId}/rapprochements`, { poses });
      return { ok: true, livre: await livreDe(o.dossierId, o.annee) };
    },
    // (1.390.240, essai B point 88) Les règlements de factures de « Valider les N » : chaque écriture part au serveur,
    // puis UN rapprochement pour toutes, et le livre se relit deux fois (et non deux fois par ligne : seize lignes d'un
    // dossier de trois ans prenaient 25 s, et l'écran changeait en cours de route). Une écriture gardée sur le poste
    // (pas de réseau) ne se rapproche pas encore : elle est rendue à part.
    reglerPlusieurs: async (/** @type {any} */ o) => {
      /** @type {{ ligneId: string, id: string }[]} */ const ecrites = [];
      /** @type {{ ligneId: string, id: string }[]} */ const gardees = [];
      for (const r of (o.reglements || [])) {
        const ecriture = versLeServeur(r.ec);
        const choisi = idDuPoste();
        try {
          const x = await appel('POST', `/entreprises/${o.dossierId}/compta/ecritures`, { ...ecriture, id: choisi });
          ecrites.push({ ligneId: r.ligneId, id: x.id });
        } catch (e) {
          if (!(/** @type {any} */ (e).horsLigne)) throw Object.assign(/** @type {any} */ (e), { ecrites });
          await garderSansReseau(o.dossierId, choisi, ecriture);
          gardees.push({ ligneId: r.ligneId, id: choisi });
        }
      }
      const livre = await livreDe(o.dossierId, o.annee);
      const poses = ecrites.map((x) => ({ ligne: x.ligneId, ecritureLigne: ligneDuLivre(livre, x.id, 0), niveau: 'certain', auto: false }));
      if (poses.length) await appel('POST', `/entreprises/${o.dossierId}/compta/releves/${o.releveId}/rapprochements`, { poses });
      return { ok: true, ecrites, gardees, livre: poses.length ? await livreDe(o.dossierId, o.annee) : livre };
    },
    rapprocherAuto: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
      const livre = await livreDe(o.dossierId, o.annee);
      const R = (livre.releves || []).find((/** @type {any} */ x) => x.id === o.releveId);
      const poses0 = new Set(R ? R.lignes.filter((/** @type {any} */ l) => l.rapprochement.ecritureId).map((/** @type {any} */ l) => l.id) : []);
      const r = KC.rapprocherAuto(livre, o.releveId, { jours: o.jours, date: K.today() });
      if (!r.ok) throw new Error(r.motif);
      // Ce que l'automatique a jugé des lignes qu'il pouvait juger : posé (certain), ou gardé (le reste).
      const poses = R.lignes.filter((/** @type {any} */ l) => !poses0.has(l.id)).map((/** @type {any} */ l) => (l.rapprochement.ecritureId
        ? { ligne: l.id, ecritureLigne: ligneDuLivre(livre, l.rapprochement.ecritureId, l.rapprochement.ligne), niveau: 'certain', auto: true }
        : { ligne: l.id, ecritureLigne: null, niveau: l.rapprochement.niveau, auto: true }));
      for (let i = 0; i < poses.length; i += 5000) {
        await appel('POST', `/entreprises/${o.dossierId}/compta/releves/${o.releveId}/rapprochements`, { poses: poses.slice(i, i + 5000) });
      }
      return { ...r, livre: await livreDe(o.dossierId, o.annee) };
    },
    derapprocher: async (/** @type {any} */ o) => {
      const r = await appel('POST', `/entreprises/${o.dossierId}/compta/releves/${o.releveId}/derapprocher`, {});
      return { ok: true, defaits: r.defaits, livre: await livreDe(o.dossierId, o.annee) };
    },
    // Les banques (l'association des colonnes) et les mots retenus : les réglages du cabinet ; le compte
    // bancaire d'un dossier : sa fiche.
    saveBanque: async (/** @type {any} */ o = {}) => {
      if ((o.banques && typeof o.banques === 'object') || Array.isArray(o.libelles) || Array.isArray(o.tauxRetenue)) {
        const contenu = { ...reglages.contenu };
        if (o.banques && typeof o.banques === 'object') contenu.banques = o.banques;
        if (Array.isArray(o.libelles)) contenu.libelles = o.libelles;
        if (Array.isArray(o.tauxRetenue)) contenu.tauxRetenue = o.tauxRetenue.map(String);
        const r = await appel('PUT', `/cabinets/${cabinetId}/reglages`, { contenu, revision: reglages.revision });
        reglages = { contenu, revision: r.revision };
      }
      if (o.dossierId && dossiers.has(o.dossierId)) {
        const f = fiches.get(o.dossierId);
        await poserFiche(o.dossierId, { ...(f ? depuisFiche(f.contenu) : {}), banque: o.banque || {} }, f ? f.revision : null);
      }
      return construireEtat();
    },

    // La fiche du cabinet (brique 47) : son nom (un associé le change), son adresse et son téléphone, et
    // les réglages de la v10 (la forme d'un montant copié, le jour des relances, les échéances, la
    // saisie, le thème, les régimes, les échéances pointées), gardés dans les réglages du cabinet.
    // Les règles de fusion sont celles du processus principal de la v10 (cab:saveCabinet) : l'identité
    // ne change que FOURNIE ; un jour de relance hors bornes garde l'ancien ; les échéances, la saisie
    // (touche par touche), le thème et la forme d'un montant se fusionnent ; les régimes et les
    // échéances pointées se REMPLACENT (retirer, dépointer sont des gestes) ; puis `migrate` normalise.
    saveCabinet: async (/** @type {any} */ c = {}) => {
      const nom = c.name === undefined ? nomDuCabinet : String(c.name || '').trim();
      // Vérifié avant d'écrire quoi que ce soit : rien ne part si le nom est vide.
      if (!nom) throw new Error('Donne un nom à ton cabinet : il signe tes relances.');
      const p = c.settings || {};
      if (Object.keys(p).some((k) => !REGLAGES_V10.includes(k))) throw new Error(PAS_EN_LIGNE);
      /** @type {Record<string, any>} */ const s = {};
      for (const k of REGLAGES_V10) if (reglages.contenu[k] !== undefined && reglages.contenu[k] !== null) s[k] = reglages.contenu[k];
      if (c.settings) {
        const jour = Number(p.relanceDay);
        if (jour >= 1 && jour <= 28) s.relanceDay = Math.round(jour);
        const seuil = Number(p.seuilPieces);
        if (seuil >= 1 && seuil <= 31) s.seuilPieces = Math.round(seuil);
        if (p.deadlines) s.deadlines = { ...(s.deadlines || {}), ...p.deadlines };
        if (Array.isArray(p.regimes)) s.regimes = p.regimes;
        if (p.saisie) s.saisie = { ...(s.saisie || {}), ...p.saisie, touches: { ...((s.saisie || {}).touches || {}), ...(p.saisie.touches || {}) } };
        // (1.333.0) Une touche ne fait qu'un geste : la règle de l'écran (cabcore), avant d'écrire quoi que ce soit.
        const double = p.saisie ? /** @type {any} */ (window).CabCore.toucheEnDouble((s.saisie || {}).touches) : null; if (double) throw new Error(`La touche ${double.touche} sert à deux gestes de la grille : une touche ne fait qu'un geste. Change l'une des deux.`);
        if (p.theme) s.theme = String(p.theme);
        if (p.formatCopie) s.formatCopie = String(p.formatCopie);
        if (Array.isArray(p.depots)) s.depots = p.depots;
      }
      const normal = /** @type {any} */ (window).CabCore.migrate({ cabinet: {}, dossiers: [], settings: s }).settings;
      /** @type {Record<string, unknown>} */ const contenu = { ...reglages.contenu };
      if (c.email !== undefined) contenu.email = String(c.email || '').trim();
      if (c.phone !== undefined) contenu.phone = String(c.phone || '').trim();
      for (const k of Object.keys(s)) contenu[k] = normal[k];
      if (JSON.stringify(contenu) !== JSON.stringify(reglages.contenu)) {
        const r = await appel('PUT', `/cabinets/${cabinetId}/reglages`, { contenu, revision: reglages.revision });
        reglages = { contenu, revision: r.revision };
      }
      // Le nom en dernier : seul un associé le change, le reste est à toute l'équipe.
      if (nom !== nomDuCabinet) await appel('PUT', `/cabinets/${cabinetId}/nom`, { nom });
      return construireEtat();
    },

    // ── Les guides d'écritures (brique 50 ; docs/cabinet.md, C40) : un réglage du cabinet, contrôlé par la
    // v10 (compta.js) avant de partir, puis par le serveur ──
    saveGuides: async (/** @type {any[]} */ guides) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const liste = Array.isArray(guides) ? guides : [];
      const mauvais = liste.map((g, i) => ({ i, v: KC.guideValide(g) })).find((x) => !x.v.ok);
      if (mauvais) throw new Error(`Guide « ${liste[mauvais.i].nom || mauvais.i + 1} » : ${mauvais.v.motif}`);
      /** @param {unknown} v @param {number} dec */
      const decimal = (v, dec) => {
        if (v === '' || v == null) return '';
        const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'));
        return Number.isFinite(n) && n >= 0 ? String(Math.round(n * 10 ** dec) / 10 ** dec) : '';
      };
      const aEcrire = liste.map((g) => ({
        id: String(g.id), nom: String(g.nom).trim(), journal: String(g.journal).trim().toUpperCase(),
        lignes: (g.lignes || []).filter((/** @type {any} */ l) => l && String(l.compte || '').trim()).map((/** @type {any} */ l) => ({
          compte: String(l.compte).trim(), libelle: String(l.libelle || '').trim(), sens: l.sens,
          montant: decimal(l.montant, 3), taux: decimal(l.taux, 6), base: !!l.base, solde: !!l.solde, ...(l.base2 ? { base2: true } : {}),
        })),
      }));
      const contenu = { ...reglages.contenu, guides: aEcrire };
      const r = await appel('PUT', `/cabinets/${cabinetId}/reglages`, { contenu, revision: reglages.revision });
      reglages = { contenu, revision: r.revision };
      return construireEtat();
    },
    // ── Les abonnements d'un dossier (brique 51 ; docs/cabinet.md, C41) : gardés dans sa fiche ; « Générer
    // ce qui manque » joue le moteur de la v10 (occurrencesAGenerer, ecritureDepuisGuide) et écrit chaque
    // pièce AU BROUILLARD par le serveur, puis note les mois faits (rejouer ne double rien) ──
    saveAbonnements: async (/** @type {string} */ id, /** @type {any[]} */ liste) => {
      if (!dossiers.has(id)) throw new Error('Dossier introuvable.');
      const f = fiches.get(id);
      await poserFiche(id, { ...(f ? depuisFiche(f.contenu) : {}), abonnements: Array.isArray(liste) ? liste : [] }, f ? f.revision : null);
      return construireEtat();
    },
    // ── Les taux par contrat de la paie d'un dossier (brique 55 ; docs/cabinet.md, C45) : gardés dans sa
    // fiche, normalisés par le moteur de la v10 (un régime qui ne change rien ne se garde pas). Un taux
    // se garde à quatre décimales au plus (celles du barème qu'un bulletin fige) : l'écran le refuse sur
    // sa case, le serveur aussi. (1.66.0) Et les taux propres à l'entreprise (`taux` : accident du travail,
    // TFP, FOPROLOS), de la même fenêtre, à leur place : un taux absent suit le barème ──
    // (1.246.0) `o.copieDe` : le dossier du portefeuille dont on copie le paramétrage (le serveur l'écrit sous son nom).
    savePaie: async (/** @type {string} */ id, /** @type {any} */ regimesContrat, /** @type {any} */ taux, /** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      if (!dossiers.has(id)) throw new Error('Dossier introuvable.');
      const regimes = KC.normaliserRegimes(regimesContrat || {});
      const f = fiches.get(id);
      const avant = f ? /** @type {any} */ (f.contenu).paie : null;
      await poserFiche(id, { ...(f ? depuisFiche(f.contenu) : {}), paie: { ...(taux || {}), regimesContrat: regimes, ...(avant && avant.regle ? { regle: avant.regle } : {}), ...(o && o.copieDe ? { copieDe: o.copieDe } : {}) } }, f ? f.revision : null);
      return construireEtat();
    },
    // ── Retirer un dossier du portefeuille (brique 56 ; docs/cabinet.md, C46) : arrêter son mandat. Rien
    // ne s'efface : le client sur SkanFact garde ses livres ; un dossier tenu qui a des écritures ne se
    // retire pas (le serveur le refuse, et dit d'archiver) ──
    deleteDossier: async (/** @type {string} */ id) => {
      const d = dossiers.get(id);
      if (!d) throw new Error('Dossier introuvable.');
      await appel('POST', `/cabinets/${cabinetId}/mandats/${d.mandat}/arreter`);
      return construireEtat();
    },
    // Une génération à la fois : un second clic attend la première, puis relit la fiche (les mois faits)
    // et ne double rien — la v10, dans son processus principal, les jouait déjà l'une après l'autre.
    genererAbonnements: (/** @type {any} */ o) => (generation = generation.then(() => genererAbonnements(o), () => genererAbonnements(o))),

    // (1.210.0) « Ne plus me faire vérifier » un fournisseur : la liste de la fiche du dossier.
    sansVerifier: async (/** @type {string} */ id, /** @type {string[]} */ liste) => {
      const f = fiches.get(id);
      if (!dossiers.has(id)) throw new Error('Ce dossier n\'est pas suivi par ton cabinet.');
      await poserFiche(id, { ...(f ? depuisFiche(f.contenu) : {}), sansVerifier: Array.isArray(liste) ? liste : [] }, f ? f.revision : null);
    },
    // Le journal que la grille de saisie reprend pour ce dossier : sa fiche. (1.350.0) Deux choix de suite (les flèches du
    // clavier sur la liste) s'écrivent l'un APRÈS l'autre : le second partait sur la révision d'avant, refusé, perdu.
    dernierJournal: (/** @type {string} */ id, /** @type {string} */ journal) => (fileJournal = fileJournal.catch(() => {}).then(async () => {
      const j = String(journal || '').toUpperCase().slice(0, 5), f = fiches.get(id);
      if (!dossiers.has(id) || String((f && f.contenu.dernierJournal) || '') === j) return;
      await poserFiche(id, { ...(f ? depuisFiche(f.contenu) : {}), dernierJournal: j }, f ? f.revision : null);
    })),

    // ── La déclaration du mois (brique 41) : calculée par la v10 sur le livre du serveur ; préparée,
    // pointée et écrite au serveur, qui refait ses contrôles (0024) ──
    declaration: async (/** @type {any} */ o) => {
      const { KC, livre, d } = await declarationDuLivre(o.dossierId, o.annee, o.periode);
      const posee = (livre.declarations || []).find((/** @type {any} */ x) => x.periode === d.periode) || null;
      return { ...d, posee, formulaire: KC.formulaireMensuel(livre, d), uneFoisValide: KC.formulaireUneFoisValide(livre, d) };
    },
    poserDeclaration: async (/** @type {any} */ o) => {
      const { KC, livre, d } = await declarationDuLivre(o.dossierId, o.annee, o.periode);
      // Le refus de la v10 d'abord (une déclaration déposée ne se refait pas), mot pour mot ; le serveur le refait.
      const essai = KC.poserDeclaration(livre, d, '', Date.now());
      if (!essai.ok) throw new Error(essai.motif);
      /** @type {Record<string, string | null>} */ const cases = {};
      for (const k of CASES_DECLARATION) {
        const c = d.cases[k];
        if (c) cases[k] = c.montant == null ? null : signe(c.montant);
      }
      { const f = KC.formulaireMensuel(livre, d); if (f && f.total != null && Number.isFinite(Number(f.total))) cases.total = signe(f.total); } /* (1.390.257) le total du formulaire, que les Échéances disent « à payer » */ await appel('PUT', `/entreprises/${o.dossierId}/compta/declarations/${d.periode}`, { cases });
      const apres = await livreDe(o.dossierId, o.annee);
      return { ok: true, declaration: apres.declarations.find((/** @type {any} */ x) => x.periode === d.periode), livre: apres };
    },
    // (1.168.0) Les Échéances : relancer un dossier (un message et ses demandes datées, dans sa conversation) ; une
    // déclaration déposée sans rien de prêt dans SkanFact (néant, ou des pièces reçues ailleurs), son montant tapé.
    relancerDossier: (/** @type {string} */ id, /** @type {string} */ texte, /** @type {string[]} */ demandes, /** @type {string | null} */ pour) =>
      appel('POST', `/entreprises/${encodeURIComponent(id)}/messages`, { cote: 'cabinet', texte, ...(demandes.length ? { demandes } : {}), ...(pour && demandes.length ? { pour } : {}) }),
    declarerHorsLivre: async (/** @type {any} */ o) => {
      const montant = String(o.montant || '0').replace(/\s/g, '').replace('.', ',');
      if (!/^\d+(,\d{1,3})?$/.test(montant)) throw new Error('Le montant s\'écrit en dinars, comme 412,500.');
      await appel('PUT', `/entreprises/${encodeURIComponent(o.dossierId)}/compta/declarations/${o.periode}`, { cases: o.neant ? Object.fromEntries(/** @type {any} */ (window).SkanCompta.CASES_NEANT.map((/** @type {string} */ k) => [k, '0'])) : { aDecaisser: montant } }); // (1.390.399) « Néant » dit zéro partout
      await appel('POST', `/entreprises/${encodeURIComponent(o.dossierId)}/compta/declarations/${o.periode}/pointer`, { quoi: 'deposee', le: o.le });
    },
    pointerDeclaration: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      // Les refus de la v10, dont l'écart : on ne pointe pas un dépôt sur des chiffres qui ont changé.
      const essai = KC.pointerDeclaration(livre, o.periode, o.quoi, o.valeur, '', Date.now());
      if (!essai.ok) throw new Error(essai.motif);
      const v = o.valeur || null;
      const r = await appel('POST', `/entreprises/${o.dossierId}/compta/declarations/${o.periode}/pointer`,
        { quoi: o.quoi, le: v ? String(v.le || '') : null, ...(v && v.reference ? { reference: String(v.reference) } : {}) });
      const apres = await livreDe(o.dossierId, o.annee);
      return { ok: true, declaration: apres.declarations.find((/** @type {any} */ x) => x.periode === o.periode), aussiPayee: !!r.aussiPayee, livre: apres };
    },
    // L'écriture du mois entre au BROUILLARD ; déjà passée, seul ce qui lui MANQUE se pose (le
    // complément de la v10), jamais une seconde écriture entière.
    ecrireDeclaration: async (/** @type {any} */ o) => {
      const { KC, livre, d } = await declarationDuLivre(o.dossierId, o.annee, o.periode);
      if (!(livre.declarations || []).some((/** @type {any} */ x) => x.periode === d.periode)) throw new Error('Prépare la déclaration avant d\'en écrire l\'écriture.');
      const url = `/entreprises/${o.dossierId}/compta/declarations/${d.periode}/ecriture`;
      if (d.ecritureExistante) {
        const complement = KC.ecritureComplementDeclaration(livre, d);
        if (!complement) throw new Error('L\'écriture de cette déclaration existe déjà dans le livre : la repasser compterait la TVA du mois deux fois.');
        const r = await appel('POST', url, { ecriture: versLeServeur(complement), complement: true });
        return { ok: true, id: r.id, complement: true, validee: r.validee === true, livre: await livreDe(o.dossierId, o.annee) };
      }
      if (d.rienAEcrire) throw new Error(KC.MOTIF_RIEN_A_ECRIRE);
      const r = await appel('POST', url, { ecriture: versLeServeur(KC.ecritureDeclaration(livre, d)) });
      return { ok: true, id: r.id, validee: r.validee === true, livre: await livreDe(o.dossierId, o.annee) };
    },

    // ── La liasse et l'annuel (brique 41 ter) : déduits par la v10 du livre du serveur ; les
    // retraitements et le taux d'impôt de l'année au serveur (0025) ; le modèle de liasse, un réglage
    // du cabinet ──
    liasse: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const [livre, annuel] = await Promise.all([livreDe(o.dossierId, o.annee), annuelDe(o.dossierId, o.annee)]);
      const lignes = KC.lignesDuLivre(livre, { du: livre.exercice.du, au: livre.exercice.au });
      const libelle = (/** @type {string} */ c) => ((livre.plan || []).find((/** @type {any} */ p) => p.compte === c) || {}).libelle || KC.libelleDuPlan(c) || '';
      const modele = (reglages.contenu.liasse || []).length ? KC.migrerModeleLiasse(reglages.contenu.liasse) : KC.MODELE_LIASSE;
      const liasse = KC.liasseDepuisLignes(lignes, KC.soldesDepuisOuverture(livre), { libelle, modele });
      return {
        ok: true, liasse,
        fiscal: KC.resultatFiscal(liasse.resultat, annuel.retraitements, { taux: annuel.tauxImpot }),
        employeur: KC.employeurAnnuel(livre, {}),
        retraitements: annuel.retraitements, tauxImpot: annuel.tauxImpot,
        natures: KC.RETRAITEMENTS, modele, etats: KC.LIASSE_ETATS, clos: !!(livre.exercice && livre.exercice.clos),
      };
    },
    fiscalAnnuel: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const annuel = await annuelDe(o.dossierId, o.annee);
      /** @type {Record<string, unknown>} */ const corps = { revision: annuel.revision };
      if (Array.isArray(o.retraitements)) {
        // Les refus de la v10, mot pour mot, avant d'écrire ; le serveur les refait.
        const mauvais = o.retraitements.map((/** @type {any} */ r) => KC.retraitementValide(r)).filter((/** @type {any} */ v) => !v.ok);
        if (mauvais.length) throw new Error(mauvais[0].motifs.join(' '));
        corps.retraitements = o.retraitements.map((/** @type {any} */ r) => ({
          id: String(r.id || ''), nature: String(r.nature || ''), libelle: String(r.libelle || '').slice(0, 200), montant: signe(r.montant),
        }));
      }
      if (o.tauxImpot !== undefined) {
        const t = String(o.tauxImpot == null ? '' : o.tauxImpot).trim();
        const n = Number(t.replace(',', '.'));
        if (t && (!isFinite(n) || n < 0 || n > 100)) throw new Error('Le taux d\'impôt se donne en pourcentage, entre 0 et 100.');
        corps.tauxImpot = t || null;
      }
      await appel('PUT', `/entreprises/${o.dossierId}/compta/annuel/${Number(o.annee)}`, corps);
      return { ok: true, livre: await livreDe(o.dossierId, o.annee) };
    },
    // Le modèle de liasse vit au niveau du cabinet (on l'ajuste une fois pour tous ses clients) : les
    // rubriques que la v10 garde, rien d'autre.
    saveLiasse: async (/** @type {any} */ o = {}) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      if (Array.isArray(o.modele)) {
        const liasse = o.modele.map((/** @type {any} */ r) => ({
          id: String(r.id || '').trim(), etat: String(r.etat || '').trim(), label: String(r.label || '').trim(),
          comptes: (Array.isArray(r.comptes) ? r.comptes : []).map((/** @type {unknown} */ c) => String(c).trim()).filter(Boolean),
          signe: Number(r.signe) === -1 ? -1 : 1, deduit: !!r.deduit, charge: !!r.charge, resultat: !!r.resultat, deuxSens: !!r.deuxSens,
        })).filter((/** @type {any} */ r) => r.id && r.label && KC.LIASSE_ETATS.some((/** @type {any} */ e) => e.id === r.etat));
        const contenu = { ...reglages.contenu, liasse };
        const r = await appel('PUT', `/cabinets/${cabinetId}/reglages`, { contenu, revision: reglages.revision });
        reglages = { contenu, revision: r.revision };
      }
      return construireEtat();
    },

    // ── Les immobilisations (brique 42) : le plan de la v10, les fiches et les dotations au serveur (0026) ──
    immobilisations: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const biens = biensClient.get(o.dossierId) || [];
      return { etat: KC.etatImmobilisations(livre, o.annee), aCreer: KC.immobilisationsACreer(livre, o.annee), aEcrire: KC.ecrituresImmobilisations(livre, o.annee), fiches: livre.immobilisations, biens, duClient: KC.biensDuClient(livre, biens, o.annee), entrees: KC.entreesManquantes(livre, o.annee, biens) };
    },
    saveImmobilisation: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const existe = !!(o.fiche && o.fiche.id && livre.immobilisations.some((/** @type {any} */ x) => x.id === o.fiche.id));
      // Les refus de la v10 d'abord, mot pour mot (une dotation écrite que le changement rendrait fausse) ; le serveur les refait.
      const r = existe ? KC.modifierImmobilisation(livre, o.fiche.id, o.fiche, '', Date.now()) : KC.ajouterImmobilisation(livre, { ...o.fiche, id: '' }, '', Date.now());
      if (!r.ok) throw new Error(r.motif);
      const corps = { fiche: ficheVersLeServeur(r.fiche) };
      const dit = existe
        ? await appel('PUT', `/entreprises/${o.dossierId}/compta/immobilisations/${r.fiche.id}`, { ...corps, revision: revisionsImmo.get(r.fiche.id) })
        : await appel('POST', `/entreprises/${o.dossierId}/compta/immobilisations`, corps);
      const apres = await livreDe(o.dossierId, o.annee);
      return { ok: true, fiche: apres.immobilisations.find((/** @type {any} */ x) => x.id === dit.id), livre: apres };
    },
    supprimerImmobilisation: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const r = KC.supprimerImmobilisation(livre, o.id, '', Date.now());
      if (!r.ok) throw new Error(r.motif);
      await appel('DELETE', `/entreprises/${o.dossierId}/compta/immobilisations/${o.id}?revision=${revisionsImmo.get(o.id)}`);
      return { ok: true, livre: await livreDe(o.dossierId, o.annee) };
    },
    // Les dotations, reprises de subvention et sorties de l'année, au BROUILLARD, chacune liée à son bien.
    ecrireDotations: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const props = KC.ecrituresImmobilisations(livre, o.annee);
      if (!props.length) throw new Error('Rien à passer : aucune dotation ni sortie en attente sur cet exercice.');
      const r = await appel('POST', `/entreprises/${o.dossierId}/compta/immobilisations/ecrire`, {
        annee: Number(o.annee), pieces: props.map((/** @type {any} */ p) => ({ immobilisation: p.immoId, genre: p.genre, ecriture: versLeServeur(p) })),
      });
      return { ok: true, ids: r.ids, livre: await livreDe(o.dossierId, o.annee) };
    },

    // ── L'inventaire de stock (brique 42 bis) : la variation de la v10, l'inventaire au serveur (0027) ──
    inventaire: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      return { inventaire: livre.inventaires[0] || null, variation: KC.variationDeStock(livre, o.annee),
        duClient: etatsStockClient.get(`${o.dossierId}:${Number(o.annee)}`) || [], ...(lusDuClient.get(`${o.dossierId}:${Number(o.annee)}`) || { impayes: null, garanties: null, groupe: null }) };
    },
    saveInventaire: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      // Les refus de la v10 d'abord, mot pour mot (un inventaire dont la variation est passée) ; le serveur les refait.
      const r = KC.poserInventaire(livre, o.inventaire, '', Date.now());
      if (!r.ok) throw new Error(r.motif);
      /** @param {unknown} n */
      const quantite = (n) => (Math.round((Number(n) || 0) * 1000) / 1000).toFixed(3);
      await appel('PUT', `/entreprises/${o.dossierId}/compta/inventaires/${Number(o.annee)}`, {
        date: r.inventaire.date, compte: r.inventaire.compte,
        lignes: r.inventaire.lignes.map((/** @type {any} */ l) => ({ ref: String(l.ref || '').slice(0, 60), libelle: String(l.libelle || ''), quantite: quantite(l.quantite), cout: signe(l.cout),
          ...(l.valeurDite ? { valeur: signe(l.valeur) } : {}) })),
      });
      const apres = await livreDe(o.dossierId, o.annee);
      return { ok: true, inventaire: apres.inventaires[0] || null, livre: apres };
    },
    // La variation de stock de l'année, au BROUILLARD, liée à l'inventaire.
    ecrireVariationStock: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const v = KC.variationDeStock(livre, o.annee);
      if (!v.ok) throw new Error(v.motif);
      if (!v.ecriture) throw new Error(v.motif || 'Le stock compté est celui des comptes : aucune écriture à passer.');
      const inv = livre.inventaires[0];
      if (inv && inv.ecritureId) throw new Error('La variation de stock de cet exercice est déjà passée : la repasser compterait le stock deux fois.');
      const r = await appel('POST', `/entreprises/${o.dossierId}/compta/inventaires/${Number(o.annee)}/variation`, { ecriture: versLeServeur(v.ecriture) });
      return { ok: true, id: r.id, livre: await livreDe(o.dossierId, o.annee) };
    },

    // ── La paie (brique 43) : les salariés et les bulletins du dossier du client ──
    saveSalarie: async (/** @type {any} */ o) => {
      const r = /** @type {any} */ (window).SkanCompta.ajouterSalarie(await paieSeule(o.dossierId, o.annee), o.salarie, '', Date.now()); if (!r.ok) throw new Error(r.motif);
      await ecrirePaieDuDossier(o.dossierId, 'employees', r.salarie.id, employeDe(r.salarie, paieAvant(o.dossierId, 'employees', r.salarie.id)));
      return { ok: true, salarie: r.salarie, livre: await livreEtPaie(o.dossierId, o.annee) };
    }, // (1.390.385, N12) Un tableau collé part en UN envoi : six salariés faisaient 102 demandes. Refusé en bloc, il repart un par un, pour nommer le fautif.
    saveSalaries: async (/** @type {any} */ o) => { const r = /** @type {any} */ (window).SkanCompta.ajouterSalaries(await paieSeule(o.dossierId, o.annee), o.salaries, Date.now()), envoyer = (/** @type {any[]} */ l) => appel('POST', `/entreprises/${o.dossierId}/paie/dossier`, { changements: l.map((s) => ({ collection: 'employees', cle: s.id, rang: null, revision: null, contenu: encoder(employeDe(s, null)) })) });
      if (r.faits.length) await envoyer(r.faits).catch(async (/** @type {any} */ e) => { if (!(e && e.statut >= 400 && e.statut < 500)) throw e; for (const s of r.faits.splice(0)) await envoyer([s]).then(() => r.faits.push(s), (/** @type {any} */ x) => r.refuses.push({ nom: s.nom, motif: String((x && x.message) || x) })); });
      return { ok: true, faits: r.faits.length, refuses: r.refuses, livre: await livreEtPaie(o.dossierId, o.annee) }; },
    // 1.69.0 — le pointage d'un salarié pour un mois (`timesheets`, la forme de l'entreprise : ses jours pointés, ses
    // heures supplémentaires). Seul cet objet s'écrit, dans la révision lue ; la paie relue tient les révisions à jour
    // pour le geste suivant (une case pointée juste après l'autre). Le livre ne se relit pas : l'écran l'a déjà.
    savePointage: async (/** @type {any} */ o) => {
      const t = o && o.pointage;
      if (!t || typeof t.id !== 'string' || !t.id || typeof t.employeeId !== 'string' || !Number(t.year) || !Number(t.month)) throw new Error('Ce pointage ne se lit pas : recharge la page, puis réessaie.');
      const garde = { id: t.id, employeeId: t.employeeId, year: Number(t.year), month: Number(t.month), jours: { ...(t.jours || {}) }, hs: { ...(t.hs || {}) }, ...(t.heures ? { heures: { ...t.heures } } : {}) };
      await ecrirePaieDuDossier(o.dossierId, 'timesheets', t.id, { ...(paieAvant(o.dossierId, 'timesheets', t.id) || {}), ...garde });
      await paieDe(o.dossierId);
      return { ok: true, lecture: paieGardee.get(o.dossierId) };
    },
    // 1.70.0 — un congé ou une absence d'un salarié d'un dossier tenu (`leaves`, la forme de l'entreprise : la nature, du …
    // au …, payée ou non selon la nature, le motif). Seul cet objet s'écrit, dans la révision lue ; les congés relus
    // reviennent à l'écran, qui en refait la grille du pointage et les soldes. Ceux d'un client sur SkanFact, le serveur
    // refuse de les écrire : il les saisit dans son SkanFact.
    saveConge: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const c = o && o.conge;
      const jour = (/** @type {unknown} */ v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (!c || typeof c.id !== 'string' || !c.id || typeof c.employeeId !== 'string' || !c.employeeId) throw new Error('Ce congé ne se lit pas : recharge la page, puis réessaie.');
      if (!KC.LEAVE_KINDS.some((/** @type {any} */ k) => k[0] === c.kind)) throw new Error('Cette nature d\'absence n\'existe pas : choisis-en une dans la liste.');
      if (!jour(c.from) || !jour(c.to) || c.to < c.from) throw new Error('Les dates de ce congé ne se lisent pas : le premier et le dernier jour, la fin après le début.');
      const garde = { id: c.id, employeeId: c.employeeId, kind: c.kind, from: c.from, to: c.to,
        paid: c.paid === true || c.paid === false ? c.paid : null, note: String(c.note || '').slice(0, 200), ...(Array.isArray(c.apresValidation) ? { apresValidation: c.apresValidation.filter((/** @type {any} */ x) => x && typeof x.bulletin === 'string' && Number.isFinite(Number(x.absences))).slice(0, 24).map((/** @type {any} */ x) => ({ bulletin: x.bulletin, absences: Number(x.absences) })) } : {}) };
      await ecrirePaieDuDossier(o.dossierId, 'leaves', c.id, { ...(paieAvant(o.dossierId, 'leaves', c.id) || {}), ...garde });
      return { ok: true, conges: congesDe(await paieDe(o.dossierId)) };
    },
    supprimerConge: async (/** @type {any} */ o) => {
      if (!o || typeof o.id !== 'string' || !paieAvant(o.dossierId, 'leaves', o.id)) throw new Error('Ce congé n\'est plus dans le dossier : recharge la page.');
      await ecrirePaieDuDossier(o.dossierId, 'leaves', o.id, null);
      return { ok: true, conges: congesDe(await paieDe(o.dossierId)) };
    },
    // 1.71.0 — une avance sur salaire d'un dossier tenu (`advances`, la forme de l'entreprise : le salarié, le jour du
    // versement, le montant, la retenue de chaque mois, le mode, la note). Seul cet objet s'écrit, dans la révision lue, par
    // dessus ce que le dossier en garde ; le serveur en écrit le versement (journal de banque ou de caisse). Celles d'un
    // client sur SkanFact, le serveur refuse de les écrire : il les saisit dans son SkanFact. Le livre de l'année revient
    // relu, comme après un bulletin : sans lui, le brouillard ne comptait pas le versement écrit ou retiré (vu au test humain).
    saveAvance: async (/** @type {any} */ o) => {
      const a = o && o.avance;
      const jour = (/** @type {unknown} */ v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
      const montant = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e9 && Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6;
      if (!a || typeof a.id !== 'string' || !a.id || typeof a.employeeId !== 'string' || !a.employeeId) throw new Error('Cette avance ne se lit pas : recharge la page, puis réessaie.');
      if (!jour(a.date)) throw new Error('Le jour du versement ne se lit pas : écris-le JJ/MM/AAAA.');
      if (!montant(a.amount) || !montant(a.monthly)) throw new Error('Le montant avancé et la retenue mensuelle se donnent en dinars, au millime au plus.');
      if (typeof a.method !== 'string' || !/^[a-z_]{1,20}$/.test(a.method)) throw new Error('Ce mode de versement n\'existe pas : choisis-en un dans la liste.');
      const garde = { id: a.id, employeeId: a.employeeId, date: a.date, amount: a.amount, monthly: a.monthly, method: a.method, note: String(a.note || '').slice(0, 200) };
      await ecrirePaieDuDossier(o.dossierId, 'advances', a.id, { ...(paieAvant(o.dossierId, 'advances', a.id) || {}), ...garde });
      return { ok: true, livre: await livreEtPaie(o.dossierId, o.annee) };
    },
    supprimerAvance: async (/** @type {any} */ o) => {
      if (!o || typeof o.id !== 'string' || !paieAvant(o.dossierId, 'advances', o.id)) throw new Error('Cette avance n\'est plus dans le dossier : recharge la page.');
      await ecrirePaieDuDossier(o.dossierId, 'advances', o.id, null);
      return { ok: true, livre: await livreEtPaie(o.dossierId, o.annee) };
    },
    // 1.65.0 — la paie du dossier telle que l'entreprise la tient (la forme de la v10), lue avec le livre : les documents de
    // la paie (le bulletin, le journal du mois, l'état CNSS du trimestre) sont ceux de l'entreprise (core.js), sur elle.
    paieDuDossierV10: (/** @type {string} */ ent) => {
      const objets = [...(paieLue.get(ent) || new Map()).values()];
      return {
        employees: objets.filter((o) => o.collection === 'employees').map((o) => o.contenu),
        // 1.390.23 — un bulletin validé est établi le jour de sa validation : un bulletin validé avant que la validation
        // n'écrive cette date (« Établi le » au jour de l'enregistrement) se lit au bon jour.
        payslips: objets.filter((o) => o.collection === 'payslips').map((o) => (o.contenu && o.contenu.valideLe
          ? { ...o.contenu, issuedAt: jourDeTunis(o.contenu.valideLe) } : o.contenu)),
        // 1.72.0 — ses congés et ses avances : le solde de tout compte en compte les congés non pris (et dit ce qui reste dû
        // sur les avances).
        leaves: objets.filter((o) => o.collection === 'leaves').map((o) => o.contenu),
        advances: objets.filter((o) => o.collection === 'advances').map((o) => o.contenu),
      };
    },
    saveBulletin: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await paieSeule(o.dossierId, o.annee);
      // 1.235.0 — un bulletin validé ne bouge plus, ni ici ni chez le client : il se régularise sur un mois suivant.
      if (o.bulletin && o.bulletin.id && (paieAvant(o.dossierId, 'payslips', o.bulletin.id) || {}).valideLe) throw new Error('Ce bulletin est validé : il ne change plus. Une correction passe par une régularisation sur un mois suivant.');
      // (1.66.0) La case « Prendre les taux de la paie d'aujourd'hui » d'un bulletin modifié : ceux du dossier, que ce soient
      // ceux de sa fiche (un dossier tenu) ou, depuis la 1.67.0, ceux du SkanFact du client.
      const r = KC.ajouterBulletin(livre, o.bulletin, paieDuDossier(o.dossierId), '', Date.now(), { tauxDuJour: !!o.tauxDuJour });
      if (!r.ok) throw new Error(r.motif);
      await ecrirePaieDuDossier(o.dossierId, 'payslips', r.bulletin.id, fichePayeDe(r.bulletin, paieAvant(o.dossierId, 'payslips', r.bulletin.id)));
      return { ok: true, bulletin: r.bulletin, livre: await livreEtPaie(o.dossierId, o.annee) };
    },
    // 1.390.231 (essai A) — les bulletins NOUVEAUX d'un mois, d'un seul envoi : le livre lu une fois, chacun établi par la même
    // fonction que `saveBulletin` (sur le même livre, qui grandit : chacun son numéro), puis écrits ensemble, tout ou rien. Un
    // par un, chaque bulletin relisait deux fois le livre et la paie (2 s chacun) : qui quittait l'écran après le deuxième
    // perdait le troisième, sans un mot. Ce que le moteur refuse revient nommé ; le reste s'écrit.
    saveBulletins: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await paieSeule(o.dossierId, o.annee);
      const quand = Date.now(), reglages = paieDuDossier(o.dossierId);
      /** @type {string[]} */ const faits = []; /** @type {{ salarieId: string, motif: string }[]} */ const refuses = []; /** @type {any[]} */ const changements = [];
      for (const v of Array.isArray(o.bulletins) ? o.bulletins : []) {
        if (!v || v.id) { refuses.push({ salarieId: String((v && v.salarieId) || ''), motif: 'seul un bulletin nouveau se prépare ici.' }); continue; }
        const r = KC.ajouterBulletin(livre, v, reglages, '', quand, {});
        if (!r.ok) { refuses.push({ salarieId: String(v.salarieId), motif: r.motif }); continue; }
        faits.push(String(v.salarieId));
        changements.push({ collection: 'payslips', cle: r.bulletin.id, rang: null, revision: null, contenu: encoder(fichePayeDe(r.bulletin, null)) });
      }
      if (changements.length) await appel('POST', `/entreprises/${o.dossierId}/paie/dossier`, { changements });
      return { ok: true, faits, refuses, livre: await livreEtPaie(o.dossierId, o.annee) };
    },
    supprimerBulletin: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await paieSeule(o.dossierId, o.annee);
      if ((paieAvant(o.dossierId, 'payslips', o.id) || {}).valideLe) throw new Error('Ce bulletin est validé : il ne se supprime plus.');
      const r = KC.supprimerBulletin(livre, o.id, '', Date.now());
      if (!r.ok) throw new Error(r.motif);
      await ecrirePaieDuDossier(o.dossierId, 'payslips', o.id, null);
      return { ok: true, livre: await livreEtPaie(o.dossierId, o.annee) };
    },
    // 1.235.0 — marquer des bulletins du dossier (docs/revue-paie-cabinet.md) : envoyés pour accord, vérifiés, validés,
    // remis, une correction proposée (ou retirée : `null`). Les montants ne bougent pas : seules ces marques s'écrivent, en
    // un seul envoi, dans la révision lue. Un bulletin validé ne se marque plus que pour être remis.
    // 1.244.0 — la paie d'un mois de tous les dossiers dont la personne fait la paie (une lecture du serveur, en lot).
    paieDeTousMesDossiers: (/** @type {string} */ mois) => appel('GET', `/cabinets/${cabinetId}/paie?mois=${encodeURIComponent(mois)}`), chercherEcritures: (/** @type {string} */ q, /** @type {number | null} */ millimes, /** @type {boolean} */ entier) => appel('GET', `/cabinets/${cabinetId}/recherche?q=${encodeURIComponent(q)}${millimes ? `&montant=${millimes}${entier ? '&entier=1' : ''}` : ''}`),
    marquerBulletins: async (/** @type {any} */ o) => {
      const PERMIS = ['pourAccordLe', 'verifieLe', 'valideLe', 'remisLe', 'paidDate', 'correction'];
      const lus = paieLue.get(o.dossierId) || new Map();
      const changements = (o.ids || []).map((/** @type {string} */ id) => {
        const avant = lus.get(`payslips/${id}`);
        if (!avant) throw new Error('Ce bulletin n\'est plus dans le dossier : recharge la page.');
        const champs = Object.fromEntries(Object.entries(o.champs || {}).filter(([k]) => PERMIS.includes(k)));
        // 1.242.0 — la seule exception : « Annuler » du toast, juste après la validation (la maquette « paieapres ») ; elle
        // n'efface que la validation du jour, d'un bulletin ni remis ni payé. Après, un bulletin validé ne change plus.
        const annuler = o.annulerValidation === true && Object.keys(champs).length === 1 && champs.valideLe === null
          && avant.contenu.valideLe === o.valideLe && !avant.contenu.remisLe && !avant.contenu.paidDate;
        if (avant.contenu.valideLe && !annuler && Object.keys(champs).some((k) => k !== 'remisLe' && k !== 'paidDate')) throw new Error('Ce bulletin est validé : il ne change plus.'); if ('paidDate' in champs && !avant.contenu.valideLe) throw new Error('Un salaire se note payé une fois son bulletin validé.');
        // null ou '' efface la marque : elle ne part pas avec le contenu.
        const contenu = Object.fromEntries(Object.entries({ ...avant.contenu, ...champs }).filter(([k, v]) => !(k in champs && (v === null || v === ''))));
        // 1.390.23 — validé = établi ce jour-là (1.387.21) : la validation écrit la date que le bulletin imprimera, ici
        // comme chez le client qui le reçoit.
        if (champs.valideLe) contenu.issuedAt = jourDeTunis(champs.valideLe);
        return { collection: 'payslips', cle: id, rang: avant.rang, revision: avant.revision, contenu: encoder(contenu) };
      });
      if (changements.length) await appel('POST', `/entreprises/${o.dossierId}/paie/dossier`, { changements });
      return { ok: true, livre: await livreEtPaie(o.dossierId, o.annee) };
    },
    // 1.235.0 — proposer une correction d'un bulletin fait par le client (« le cabinet n'écrit jamais chez un client sans
    // son accord ») : rien du bulletin ne change ; la proposition s'écrit à côté (`correction` : qui, quand, pourquoi, les
    // lignes avant/après, le net qu'il aurait, et les champs dans les termes de l'entreprise), et l'entreprise l'applique
    // d'un geste si elle l'accepte (1.227.0). Le net projeté vient du même moteur, sur une copie du livre.
    proposerCorrection: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await paieSeule(o.dossierId, o.annee);
      const b = livre.bulletins.find((/** @type {any} */ x) => x.id === o.id);
      if (!b) throw new Error('Ce bulletin n\'est plus dans le dossier : recharge la page.');
      if (b.valideLe) throw new Error('Ce bulletin est validé : il ne change plus.');
      const copie = JSON.parse(JSON.stringify(livre));
      const nouveau = { ...b, ...(o.bulletin || {}), id: b.id };
      const r = KC.ajouterBulletin(copie, nouveau, paieDuDossier(o.dossierId), '', Date.now());
      if (!r.ok) throw new Error(r.motif);
      const c = r.bulletin.calcul || {};
      /** @type {Record<string, unknown>} */ const champs = {};
      if (o.bulletin && 'joursAbsence' in o.bulletin) champs.absentDays = r.bulletin.joursAbsence; if (o.bulletin && o.bulletin.temps) Object.assign(champs, { gross: r.bulletin.brut, workedDays: r.bulletin.joursTravailles, temps: r.bulletin.temps }); // (1.390.426) payé au temps : un autre nombre
      if (o.bulletin && 'primes' in o.bulletin) champs.bonuses = r.bulletin.primes;
      if (o.bulletin && 'retenues' in o.bulletin) champs.deductions = r.bulletin.retenues;
      if (Math.abs(Number(c.net) - Number((b.calcul || {}).net)) < 0.0005 && !Object.keys(champs).length) throw new Error('Cette correction ne change rien au bulletin.');
      const correction = { par: String(o.par || moiNom || ''), le: new Date().toISOString(), titre: String(o.titre || '').slice(0, 120), motif: String(o.motif || '').slice(0, 500),
        lignes: (o.lignes || []).map((/** @type {any} */ l) => ({ libelle: String(l.libelle || ''), avant: l.avant, apres: l.apres })), net: KC.round3(Number(c.net) || 0), champs };
      return pont.marquerBulletins({ dossierId: o.dossierId, annee: o.annee, ids: [o.id], champs: { correction } });
    },
    // L'écriture de paie du mois : le serveur la tient au fil des bulletins (en totaux du mois).
    ecrirePaie: async (/** @type {any} */ o) => {
      const livre = await livreEtPaie(o.dossierId, o.annee);
      const mois = `${o.annee}-${String(o.mois).padStart(2, '0')}`;
      const b = livre.bulletins.find((/** @type {any} */ x) => `${x.annee}-${String(x.mois).padStart(2, '0')}` === mois && x.ecritureId);
      if (!b) throw new Error('Ce mois n\'a pas de bulletin : il n\'y a pas d\'écriture de paie à passer.');
      return { ok: true, id: b.ecritureId, livre };
    },
    // Le fichier de télédéclaration des salaires du trimestre (brique 49 ; docs/cabinet.md, C39) : le
    // moteur de la v10 (compta.js, fichierCnssDuLivre) sur le livre et la paie du dossier, avec le
    // matricule employeur et le code d'exploitation de sa fiche ; refusé, il dit chaque case à corriger.
    // Il se télécharge sous le nom que le format exige ; rien ne part au serveur.
    fichierCnss: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreEtPaie(o.dossierId, o.annee);
      const fiche = /** @type {Record<string, any>} */ ((fiches.get(o.dossierId) || { contenu: {} }).contenu);
      const f = KC.fichierCnssDuLivre(livre, { matricule: String(fiche.cnssEmployeur || '').trim() || livre.cnssDuClient, code: fiche.cnssCode }, Number(o.annee), Number(o.trimestre));
      if (!f.ok) return { ok: false, refus: f.refus };
      telecharger(f.nom, f.contenu);
      return { ok: true, path: f.nom, nom: f.nom, lignes: f.lignes, total: f.total, avertissements: f.avertissements, renomme: false };
    },

    // ── La révision et les questions au client (brique 44) : le dossier de travail de la v10, gardé
    // par le cabinet au serveur (0028) ; les questions, dans les livres du client, qu'il voit à l'envoi ──
    revision: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const opts = { periode: String(o.periode || o.annee), cycles: cyclesDuCabinet() };
      return {
        ok: true, dossier: KC.dossierDeRevision(livre, opts), controles: KC.controlesRevision(livre, opts.periode, opts),
        questions: livre.questions, modeles: (reglages.contenu.questionnaire || []).slice(), cycles: opts.cycles,
      };
    },
    signerCompte: async (/** @type {any} */ o) => reviser(o, (KC, livre, p) => KC.signerCompte(livre, p, o.compte, moiNom, Date.now(), { revu: o.revu, note: o.note })),
    noteRevue: async (/** @type {any} */ o) => reviser(o, (KC, livre, p) => (o.id
      ? KC.leverNoteRevue(livre, p, o.id, moiNom, Date.now(), o.levee) : KC.ajouterNoteRevue(livre, p, o.note, moiNom, Date.now()))),
    questionnaire: async (/** @type {any} */ o) => {
      // (1.190.0) `lier` : les questions du questionnaire parties chez le client (leur question dans la conversation).
      if (Array.isArray(o.lier)) {
        return reviser(o, (KC, livre, p) => {
          const rv = KC.revisionDe(livre, p);
          const parId = new Map(((rv && rv.questionnaire) || []).map((/** @type {any} */ q) => [q.id, q]));
          if (!o.lier.every((/** @type {any} */ l) => parId.has(l.id))) return { ok: false, motif: 'Cette question n\'existe plus.' };
          o.lier.forEach((/** @type {any} */ l) => { parId.get(l.id).demande = String(l.demande); });
          return { ok: true };
        });
      }
      const r = await reviser(o, (KC, livre, p) => (o.poser
        ? KC.poserQuestionnaire(livre, p, reglages.contenu.questionnaire || [], moiNom, Date.now())
        : KC.repondreQuestionnaire(livre, p, o.id, o.reponse, moiNom, Date.now())));
      return { ...r, poses: r.poses || 0 };
    },
    arreterRevision: async (/** @type {any} */ o) => reviser(o, (KC, livre, p) => KC.arreterRevision(livre, p, moiNom, Date.now(), { faite: o.faite, cycles: cyclesDuCabinet() })),
    question: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const url = `/entreprises/${o.dossierId}/compta/questions`;
      /** @param {any} r */
      const refuse = (r) => { if (!r.ok) throw new Error((r.motifs || []).join(' ')); };
      /** @type {any} */ let cree = null; // les refus de la v10 d'abord, mot pour mot ; le serveur les refait
      if (o.geste === 'modifier') {
        refuse(KC.modifierQuestion(livre, o.id, o.champs, moiNom, Date.now()));
        /** @type {Record<string, string|null>} */ const champs = {};
        for (const k of ['objet', 'texte', 'attendu', 'cycle', 'compte']) if (o.champs && o.champs[k] != null) champs[k] = String(o.champs[k]).trim();
        if (o.champs && o.champs.pour !== undefined) champs.pour = o.champs.pour ? String(o.champs.pour) : null; // (1.388.86)
        await appel('PUT', `${url}/${o.id}`, champs);
      } else if (o.geste === 'supprimer') {
        refuse(KC.supprimerQuestion(livre, o.id, moiNom, Date.now())); await appel('DELETE', `${url}/${o.id}`);
      } else if (o.geste === 'relancer') { cree = await appel('POST', `${url}/${o.id}/relancer`, {}); // (1.388.86) le client reçoit l'alerte ; la base compte la relance
      } else if (o.geste === 'fermer' || o.geste === 'rouvrir') {
        refuse(KC.fermerQuestion(livre, o.id, moiNom, Date.now(), o.geste === 'rouvrir'));
        await appel('POST', `${url}/${o.id}/fermer`, { rouvrir: o.geste === 'rouvrir' });
      } else {
        const r = KC.ajouterQuestion(livre, { ...(o.question || {}), cycles: cyclesDuCabinet() }, moiNom, Date.now());
        refuse(r); const q = r.question;
        cree = await appel('POST', url, {
          periode: String(q.periode || o.annee), cycle: String(q.cycle || ''), compte: String(q.compte || ''), ecriture: q.ecritureId || null,
          piece: String(q.piece || ''), montant: signe(q.montant), objet: String(q.objet || ''), texte: String(q.texte), attendu: String(q.attendu || 'explication'),
          pour: o.question && o.question.pour ? String(o.question.pour) : null, garder: !!(o.question && o.question.garder), // (1.388.86) part en la posant, sauf « Garder »
        });
      }
      // (1.187.0) L'identifiant de la question posée : « Envoyer maintenant » la nomme ; (1.388.86) son statut dit si elle est partie.
      return { ok: true, livre: await livreDe(o.dossierId, o.annee), id: cree && cree.id ? cree.id : undefined, statut: cree && cree.statut ? cree.statut : undefined };
    },
    // Envoyer les questions gardées : le client les voit dans son SkanFact.
    ecrireQuestions: async (/** @type {any} */ o) => {
      // (1.187.0) Celles qu'on nomme (« Envoyer maintenant », les questions prêtes), ou toutes celles de l'année.
      const r = await appel('POST', `/entreprises/${o.dossierId}/compta/questions/envoyer`, Array.isArray(o.ids) ? { ids: o.ids } : { annee: Number(o.annee) });
      return { ok: true, envoyees: r.envoyees, livre: await livreDe(o.dossierId, o.annee) };
    },
    // La méthode du cabinet : son questionnaire et ses cycles, un réglage du cabinet, comme la v10 les normalisait.
    saveQuestionnaire: async (/** @type {any} */ o = {}) => {
      const contenu = { ...reglages.contenu };
      if (Array.isArray(o.modeles)) {
        contenu.questionnaire = o.modeles.map((/** @type {any} */ m) => String(m && m.question != null ? m.question : m).trim())
          .filter(Boolean).slice(0, 60).map((/** @type {string} */ question) => ({ question }));
      }
      if (Array.isArray(o.cycles)) {
        contenu.cycles = o.cycles.map((/** @type {any} */ c) => ({
          id: String(c.id || '').trim(), label: String(c.label || '').trim(),
          prefixes: (Array.isArray(c.prefixes) ? c.prefixes : []).map((/** @type {unknown} */ x) => String(x).trim()).filter(Boolean),
        })).filter((/** @type {any} */ c) => c.id && c.label);
      }
      const r = await appel('PUT', `/cabinets/${cabinetId}/reglages`, { contenu, revision: reglages.revision });
      reglages = { contenu, revision: r.revision };
      return construireEtat();
    },
    // Ce que le cabinet attend de ses clients, dossier par dossier (« À faire ») : les questions.
    // ── La production (brique 48) : le tableau de la v10 (cabcore.js, production) sur l'index des livres
    // que le serveur compte pour tout le portefeuille (indexDesLivres) ──
    production: async (/** @type {any} */ o = {}) => {
      /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
      const [etat, index] = await Promise.all([construireEtat(), indexDesLivres()]);
      return { lignes: K.production(etat, index, o), collaborateurs: K.collaborateurs(etat) };
    },

    // (1.196.0) Le Tableau de bord, onglets Révision et Bilans : ce que la révision lit dans chaque livre (serveur, /revue).
    revue: async (/** @type {number} */ annee) => appel('GET', `/cabinets/${cabinetId}/revue?annee=${encodeURIComponent(String(annee))}`),

    // Le résumé des index de la v10 (cab:questionsEnAttente) : les questions de chaque dossier ; pour un
    // dossier tenu au cabinet, ses exercices et leur production (c'est ce qui le fait entrer dans le
    // calendrier des Échéances) ; les mois dont la déclaration est déposée (brique 48) ; ce que le livre
    // sait des salariés, mois par mois (brique 54) : la CNSS ne se réclame qu'aux employeurs.
    questionsEnAttente: async () => {
      // (1.390.240) Et les accusés CNSS rangés au classeur : le trimestre est déposé (une lecture refusée n'en dit rien).
      const [r, index, acc] = await Promise.all([appel('GET', `/cabinets/${cabinetId}/questions`), indexDesLivres(),
        appel('GET', `/cabinets/${cabinetId}/accuses-cnss`).catch(() => ({ accuses: [] }))]);
      const questions = new Map((r.dossiers || []).map((/** @type {any} */ x) => [x.entreprise, x]));
      /** @type {Map<string, Record<string, { par: string, le: string }>>} */ const accusesCnss = new Map();
      for (const a of (acc && acc.accuses) || []) accusesCnss.set(a.dossier, { ...accusesCnss.get(a.dossier), [String(a.periode)]: { par: String(a.par || ''), le: String(a.le || '') } });
      return [...dossiers.values()].map((d) => {
        const q = questions.get(d.id) || { ouvertes: 0, enRetard: 0, repondues: 0, attendDepuis: null };
        /** @type {any[]} */ const exercices = (index[d.id] || { exercices: [] }).exercices;
        const employeur = (index[d.id] || { employeur: {} }).employeur;
        const declares = exercices.flatMap((e) => Object.keys(e.production).filter((m) => e.production[m].declare)).sort();
        // (1.168.0) Ses mois, pour les Échéances : les écritures, celles au brouillard, la déclaration posée.
        /** @type {Record<string, any>} */ const parMois = {};
        for (const e of exercices) for (const [m, x] of Object.entries(e.production)) parMois[m] = { ecritures: x.ecritures, brouillards: x.brouillards, declaration: x.declaration || null };
        return { dossierId: d.id, name: d.name, accusesCnss: Object.keys(accusesCnss.get(d.id) || {}), cnssDits: accusesCnss.get(d.id) || {}, ouvertes: q.ouvertes, enRetard: q.enRetard, attendDepuis: q.attendDepuis ? Date.parse(q.attendDepuis) || null : null, repondues: q.repondues, employeur, tenu: d.manual ? { exercices } : null, declares, mois: parMois };
      }).filter((x) => x.ouvertes || x.repondues || Object.keys(x.employeur).length || (x.tenu && x.tenu.exercices.length) || x.declares.length || x.accusesCnss.length || Object.keys(x.mois).length);
    },

    // ── L'exercice (brique 45) : ses contrôles, ses états et ses à-nouveaux calculés par la v10 sur le
    // livre du serveur ; la clôture et la réouverture au serveur (0029), qui valide la période jusqu'au
    // dernier jour ; l'année d'après reçoit les à-nouveaux que la v10 pose, en brouillard ──
    cloture: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const [livre, suivant] = await Promise.all([livreDe(o.dossierId, o.annee), livreSiIlExiste(o.dossierId, Number(o.annee) + 1)]);
      const lignes = KC.lignesDuLivre(livre, { du: livre.exercice.du, au: livre.exercice.au });
      const ouv = KC.soldesDepuisOuverture(livre);
      const libelle = (/** @type {string} */ c) => ((livre.plan || []).find((/** @type {any} */ p) => p.compte === c) || {}).libelle || KC.libelleDuPlan(c) || '';
      return {
        exercice: livre.exercice, controles: KC.controlesCloture(livre, { aujourdhui: /** @type {any} */ (window).CabCore.today() }), etats: KC.etatsDepuisLignes(lignes, ouv, { libelle }),
        sig: KC.sigDepuisLignes(lignes, ouv, { libelle }), anouveaux: KC.anouveauxDe(livre), extournes: KC.extournesDe(livre, Number(o.annee) + 1),
        guides: KC.GUIDES_INVENTAIRE, suivant: KC.etatExerciceSuivant(livre, suivant),
      };
    },
    cloturer: async (/** @type {any} */ o) => {
      await appel('POST', `/entreprises/${o.dossierId}/compta/exercices/${Number(o.annee)}/cloturer`, {});
      await exercicesDe(o.dossierId);
      return { ok: true, brouillards: 0, livre: await livreDe(o.dossierId, o.annee) };
    },
    rouvrir: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      // Le refus de la v10 d'abord (le motif), mot pour mot ; le serveur le refait.
      const essai = KC.rouvrirExercice(JSON.parse(JSON.stringify(await livreDe(o.dossierId, o.annee))), o.motif, moiNom, Date.now());
      if (!essai.ok) throw new Error(essai.motif);
      const r = await appel('POST', `/entreprises/${o.dossierId}/compta/exercices/${Number(o.annee)}/rouvrir`, { motif: String(o.motif || '').trim() });
      await exercicesDe(o.dossierId);
      return { ok: true, periodeGardee: r.periodeGardee === true, livre: await livreDe(o.dossierId, o.annee) };
    },
    // Les à-nouveaux de l'année d'après : le geste de la v10 (compta.js, ouvrirExerciceSuivant) joué sur le
    // livre de l'année d'après, puis ce qu'il y change écrit au serveur — ses pièces en brouillard, celles
    // qu'il remplace retirées ; l'exercice d'après s'ouvre s'il ne l'est pas.
    ouvrirSuivant: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const annee = Number(o.annee) + 1;
      const [livre, cible] = await Promise.all([livreDe(o.dossierId, o.annee), livreSiIlExiste(o.dossierId, annee)]);
      const essai = cible ? JSON.parse(JSON.stringify(cible)) : KC.livreSuivantVide(livre, o.dossierId);
      const r = KC.ouvrirExerciceSuivant(livre, essai, moiNom, Date.now());
      if (!r.ok) throw new Error(r.motif);
      const avant = new Map(((cible && cible.ecritures) || []).map((/** @type {any} */ e) => [e.id, e]));
      const apres = new Set(essai.ecritures.map((/** @type {any} */ e) => e.id));
      if (!exerciceDe(o.dossierId, annee)) await appel('POST', `/entreprises/${o.dossierId}/compta/exercices`, { annee, ouverture: [] });
      for (const [id, e] of avant) {
        if (!apres.has(id)) await appel('DELETE', `/entreprises/${o.dossierId}/compta/ecritures/${id}?revision=${revisions.get(e.id) ?? 1}`);
      }
      let id = null;
      for (const e of essai.ecritures) if (!avant.has(e.id)) id = (await appel('POST', `/entreprises/${o.dossierId}/compta/ecritures`, versLeServeur(e))).id;
      await exercicesDe(o.dossierId);
      return {
        ok: true, id, annee, refaits: r.refaits, anDejaValides: r.anDejaValides, biens: r.biens.total, salaries: r.salaries.total, extournes: r.extournes,
        registreBouge: r.biens.repris + r.biens.retires + r.salaries.repris + r.salaries.retires,
        complement: r.complement || 0, complementRetire: r.complementRetire || 0, piece: r.ecriture ? r.ecriture.piece : '',
      };
    },

    // ── L'équipe du cabinet (brique 46) : membres, invitations, rôles, dossiers confiés, et le code demandé (1.390.1) ──
    collaborateurs: async () => {
      const etat = await construireEtat();
      const associes = equipeLue.membres.filter((m) => (m.roles || []).includes('supervision'));
      const suis = associes.some((m) => m.utilisateur === etat.moi);
      // Ce qui a changé dans l'équipe (brique 61) : un associé le lit, en phrases.
      /** @type {any[]} */ const trace = suis ? ((await appel('GET', `/cabinets/${cabinetId}/equipe/trace`)).trace || []) : [];
      return {
        trace: trace.map((x) => ({ instant: x.instant, phrase: phraseDeLEquipe(x) })), codeExige: etat.codeExigeCabinet,
        liste: etat.collaborateurs, moi: etat.moi, invitations: equipeLue.invitations.map((i) => ({ ...i, role: VERS_V10[i.role] || 'saisie' })),
        gestion: suis ? { ok: true } : { ok: false, motif: 'Seule la supervision du cabinet invite, change un rôle, retire quelqu\'un ou demande un code aux comptables.',
          geste: `${associes.map((m) => m.nom).join(', ')} ${associes.length > 1 ? 'peuvent' : 'peut'} le faire.` },
      };
    },
    // Inviter : le lien, à transmettre à la personne ; elle l'ouvre et se connecte avec cette adresse.
    inviterCollaborateur: async (/** @type {any} */ o) => {
      const r = await appel('POST', `/cabinets/${cabinetId}/invitations`, { email: String(o.email || '').trim(), role: VERS_SERVEUR[o.role] || 'saisie', ...(o.paie ? { paie: true } : {}) });
      return { lien: `${location.origin}/?invitation=${encodeURIComponent(r.jeton)}`, expire: r.expire, courriel: r.courriel === true };
    },
    exigerCode: async (/** @type {boolean} */ exige) => (await appel('PUT', `/cabinets/${cabinetId}/code-exige`, { exige: !!exige })).exige === true,
    annulerInvitation: async (/** @type {string} */ id) => { await appel('DELETE', `/cabinets/${cabinetId}/invitations/${id}`); return true; },
    // Changer le rôle d'un membre, ou la paie en plus (0281) : seul ce qui change part. Son nom est celui de son compte.
    saveCollaborateur: async (/** @type {any} */ o = {}) => {
      const membre = membreDe(String(o.id || ''));
      if (!membre) throw new Error('Une personne rejoint le cabinet par une invitation : « Inviter un collaborateur… ».');
      await appel('PUT', `/cabinets/${cabinetId}/membres/${membre}`, { ...(o.role ? { role: VERS_SERVEUR[o.role] || 'saisie' } : {}), ...(typeof o.paie === 'boolean' ? { paie: o.paie } : {}) });
      return construireEtat();
    },
    retirerCollaborateur: async (/** @type {string} */ id) => {
      const membre = membreDe(String(id || ''));
      if (!membre) throw new Error('Cette personne ne fait plus partie du cabinet.');
      await appel('DELETE', `/cabinets/${cabinetId}/membres/${membre}`);
      return construireEtat();
    },
    // Les dossiers confiés : un rôle posé sur un dossier le confie à la personne ; vide, il ne l'est plus.
    saveDroits: async (/** @type {string} */ dossierId, /** @type {Record<string, string>} */ droits) => {
      const mandat = mandats.get(dossierId);
      if (!mandat) throw new Error('Dossier introuvable.');
      for (const m of equipeLue.membres) {
        const choisi = droits ? droits[m.utilisateur] : undefined;
        const voulu = choisi ? VERS_SERVEUR[choisi] || '' : '';
        const pose = (equipeLue.affectations.find((a) => a.entreprise === dossierId && a.membre === m.membre) || {}).role || '';
        if (voulu && voulu !== (pose === 'paie' ? 'saisie' : pose)) await appel('PUT', `/cabinets/${cabinetId}/mandats/${mandat}/affectations/${m.membre}`, { role: voulu });
        else if (!voulu && pose) await appel('DELETE', `/cabinets/${cabinetId}/mandats/${mandat}/affectations/${m.membre}`);
      }
      return construireEtat();
    },

    // Qui crée un dossier (1.87.5) : un associé (0019, `socle.suis_associe`). Le formulaire le demande à l'ouverture : une
    // comptable remplissait toute la fiche, et le refus n'arrivait qu'à « Créer le dossier », dans un message qui passe.
    creationDossier: async () => {
      const etat = await construireEtat();
      const associes = equipeLue.membres.filter((/** @type {any} */ m) => (m.roles || []).includes('supervision'));
      if (associes.some((/** @type {any} */ m) => m.utilisateur === etat.moi)) {
        // (lot 3 de l'abonnement) Le dossier qui dépasse les gratuits le dit avant la saisie : ce qu'il coûtera ; et quand la
        // facture attend son paiement au-delà de la grâce, la création se refuse ici, avec le chemin pour la rouvrir.
        /** @type {any} */ const A = /** @type {any} */ (window).SkanAbonnementCabinet;
        /** @type {any} */ let a;
        try { a = A ? await appel('GET', `/cabinets/${cabinetId}/abonnement`) : null; } catch { a = null; }
        if (a && a.etat && a.etat.etat === 'lecture_seule') {
          return { ok: false, motif: 'La facture de l\'abonnement du cabinet attend son paiement : un dossier tenu de plus attend qu\'elle soit réglée.',
            geste: 'Règle-la dans Réglages, « Ton abonnement » : tout se rouvre aussitôt. Tes dossiers se lisent et s\'exportent toujours.',
            vers: 'pan-licence', bouton: 'Ouvrir mon abonnement' };
        }
        return { ok: true, avertissement: a && A ? A.avertissement(a.prochainDossier, a.regles) : '', gratuit: a && A && A.gratuit ? A.gratuit(a.prochainDossier, a.regles) : '', plusieurs: (/** @type {number} */ n) => (a && A && A.plusieurs ? A.plusieurs(n, a.prochainDossier, a.regles) : '') };
      }
      return { ok: false, motif: 'Seule la supervision du cabinet crée un dossier.',
        geste: `${associes.map((/** @type {any} */ m) => m.nom).join(', ')} ${associes.length > 1 ? 'peuvent' : 'peut'} ajouter ce client.` };
    },
    // L'abonnement du cabinet (lot 3, 0172 ; docs/abonnement.md C22) : la pastille du haut (`#lic-banner`), le panneau
    // « Ton abonnement » des Réglages, et le retour d'un paiement en ligne. Seul un associé le lit (la base refuse aux
    // autres) : pour eux, la pastille se tait, et le panneau dit qui s'en occupe.
    licenceStatus: async () => {
      /** @type {any} */ const A = /** @type {any} */ (window).SkanAbonnementCabinet;
      if (!A) return { pastille: { show: false } };
      // (1.168.0) Qui n'est pas associé ne demande même pas : la base le refuserait (un 403 dans la console à chaque page).
      if (moiId && equipeLue.membres.length && !equipeLue.membres.some((/** @type {any} */ m) => m.utilisateur === moiId && (m.roles || []).includes('supervision'))) return { pastille: { show: false } };
      // (1.198.0) L'état aussi : le Tableau de bord dit depuis quand les dossiers payants sont en lecture seule.
      try { const r = await appel('GET', `/cabinets/${cabinetId}/abonnement`); return { pastille: A.pastille(r.etat), etat: r.etat }; } catch { return { pastille: { show: false } }; }
    },
    dessinerAbonnementCabinet: async (/** @type {HTMLElement} */ el) => {
      /** @type {any} */ const A = /** @type {any} */ (window).SkanAbonnementCabinet;
      if (A) await A.dessiner(el, { appel, cabinet: cabinetId });
    },
    ouvertureAbonnement: () => {
      try {
        const v = sessionStorage.getItem('skanfact.abonnement.retour');
        if (v !== `c:${cabinetId}`) return false;
        sessionStorage.removeItem('skanfact.abonnement.retour');
        return true;
      } catch { return false; }
    },
    // Un dossier créé à la main est un dossier TENU (0019) ; ses notes vont dans sa fiche (0020).
    newDossier: async (/** @type {Record<string, unknown>} */ f) => {
      const nom = String(f.name || '').trim();
      if (!nom) throw new Error('Donne au moins un nom à ce client.');
      const matricule = String(f.matricule || '').trim();
      // Le dossier et sa fiche dans la même transaction : une fiche refusée ne laisse pas un dossier qu'un second essai doublerait.
      const cree = await appel('POST', `/cabinets/${cabinetId}/dossiers`, { raisonSociale: nom, ...(matricule ? { matriculeFiscal: matricule } : {}), fiche: contenuDeFiche(f) });
      return { state: await construireEtat(), id: cree.entreprise };
    },
    // Une liste de clients collée (brique 52 ; docs/cabinet.md, C42) : lue par la v10 (parseDossierLines,
    // les doublons écartés et nommés), chaque ligne contrôlée AVANT d'écrire (un matricule que le serveur
    // refuserait arrête tout, rien n'est ajouté), puis chaque client créé comme par « Nouveau client ».
    matriculeLisible: (/** @type {unknown} */ v) => mfLisible(v) !== null, // (1.368.1) l'aperçu de la liste collée le demande avant de valider
    importDossiers: async (/** @type {string} */ texte) => {
      /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
      const etat = await construireEtat();
      const r = K.parseDossierLines(texte, etat.dossiers);
      // Le matricule se contrôle avec la règle du serveur (E4) : une ligne qu'il refuserait arrête tout ici.
      const lus = r.dossiers.map((/** @type {any} */ d) => ({ d, matricule: String(d.matricule || '').trim() }));
      const faux = lus.find((/** @type {any} */ x) => mfLisible(x.matricule) === null);
      if (faux) throw new Error(`« ${faux.d.name} » : le matricule fiscal « ${faux.matricule} » est incomplet ou ne se lit pas : sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et établissement, en entier, comme « 1234567A/A/M/000 ». Corrige cette ligne : rien n'a été ajouté.`);
      let added = 0;
      for (const { d, matricule } of /** @type {any[]} */ (lus)) {
        try {
          await appel('POST', `/cabinets/${cabinetId}/dossiers`, { raisonSociale: String(d.name).trim(), ...(matricule ? { matriculeFiscal: matricule } : {}), fiche: contenuDeFiche(d) });
        } catch (e) {
          // Une ligne que le serveur refuse (son matricule déjà celui d'une entreprise sur SkanFact : E5) arrête la liste :
          // le refus nomme la ligne, et dit ce qui est déjà entré (la liste s'arrêtait au milieu, sans un mot de plus).
          const x = /** @type {any} */ (e);
          const raison = String(x.message).replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
          const entres = added ? (added === 1 ? 'Le client d\'avant est ajouté' : `Les ${added} clients d'avant sont ajoutés`) : 'Aucun client n\'a été ajouté';
          throw new Error(`« ${d.name} » : ${raison} ${entres} ; ${x.champ ? 'retire ou corrige cette ligne, puis ajoute' : 'ajoute'} la liste de nouveau : les clients déjà dans ton portefeuille seront ignorés.`, { cause: e });
        }
        added++;
      }
      return { added, ignorés: r.ignorés, state: await construireEtat() };
    },
    saveDossier: async (/** @type {string} */ id, /** @type {Record<string, unknown>} */ patch) => {
      const d = dossiers.get(id);
      if (!d) throw new Error('Dossier introuvable.');
      // Le nom et le matricule sont ceux de l'entreprise (brique 57, C47) : ceux d'un dossier tenu se
      // corrigent par le serveur, avant la fiche ; ceux d'un client sur SkanFact sont les siens (l'écran
      // ne les laisse pas écrire, et le serveur le refuse).
      const nom = patch.name != null ? String(patch.name).trim() : d.name;
      const matricule = patch.matricule != null ? String(patch.matricule).trim() : d.matricule;
      if (nom !== d.name || matricule !== d.matricule) {
        await appel('PUT', `/cabinets/${cabinetId}/dossiers/${id}`, { raisonSociale: nom, matriculeFiscal: matricule });
      }
      const f = fiches.get(id);
      await poserFiche(id, { ...(f ? depuisFiche(f.contenu) : {}), ...patch }, f ? f.revision : null);
      return { state: await construireEtat(), id };
    },

    // ── Les relances (brique 38 bis) : le message s'ouvre dans la messagerie (ou WhatsApp), et la
    // relance se note dans la fiche du dossier, sur le serveur (C15) ─────────────────────────────
    mail: async (/** @type {any} */ m) => {
      /** @type {any} */ const K = /** @type {any} */ (window).CabCore;
      const u = K.mailtoUrl({ to: m.to, bcc: Array.isArray(m.bcc) ? m.bcc : [], subject: m.subject, body: m.body });
      ouvrirLien(u.url);
      return { state: 'mailto', bccInclus: u.bccInclus, montre: false };
    },
    tel: async (/** @type {any} */ o) => {
      const n = String((o && o.number) || '').replace(/[^\d+]/g, '');
      if (!n) throw new Error('Ce dossier n\'a pas de numéro de téléphone.');
      if (o.whatsapp) window.open(`https://wa.me/${n.replace(/^\+/, '')}${o.text ? `?text=${encodeURIComponent(o.text)}` : ''}`, '_blank', 'noopener');
      else ouvrirLien(`tel:${n}`);
      return true;
    },
    noteRelance: async (/** @type {string} */ id, /** @type {string[]} */ months, /** @type {string} */ via, /** @type {string} */ note) => {
      if (!dossiers.has(id)) throw new Error('Dossier introuvable.');
      const f = fiches.get(id);
      /** @type {Record<string, unknown>} */ const avant = f ? depuisFiche(f.contenu) : {};
      const deja = Array.isArray(avant.relances) ? avant.relances : [];
      const relance = {
        at: Date.now(), via: MOYENS.includes(via) ? via : 'autre', note: String(note || '').slice(0, 500),
        months: (months || []).filter((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m))).slice(0, 120),
      };
      await poserFiche(id, { ...avant, relances: [...deja, relance].slice(-50) }, f ? f.revision : null);
      return construireEtat();
    },

    // (1.180.0) Imputer depuis la réponse d'une question : la base pose l'écriture au brouillard (le montant et son sens
    // lus dans le livre) et la relie à la question. Ce qui part : la contrepartie, le jour, le journal, le libellé.
    imputerQuestion: (/** @type {string} */ id, /** @type {string} */ question, /** @type {{ contrepartie: string, date: string, journal: string, libelle: string }} */ corps) =>
      appel('POST', `/entreprises/${encodeURIComponent(id)}/compta/questions/${encodeURIComponent(question)}/imputer`, corps),

    // ── La saisie (brique 38) : chaque geste va au serveur, puis le livre se relit ─────────────
    // (1.105.0) Chaque écriture part avec l'identifiant choisi ici : sans réseau, elle se garde sur le poste (H15).
    saisir: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {any} */ ec) => {
      const ecriture = versLeServeur(ec);
      const choisi = idDuPoste();
      try {
        const r = await appel('POST', `/entreprises/${id}/compta/ecritures`, { ...ecriture, id: choisi });
        return { ok: true, id: r.id, livre: await livreDe(id, annee) };
      } catch (e) {
        if (!(/** @type {any} */ (e).horsLigne)) throw e;
        await garderSansReseau(id, choisi, ecriture);
        return { ok: true, id: choisi, attente: true, livre: await livreDe(id, annee) };
      }
    },
    modifierEcriture: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {string} */ ecriture, /** @type {any} */ patch) => {
      // Une écriture gardée sur le poste se change sur le poste, et part (en ligne, tout de suite ; sa raison, si refusée).
      const gardee = (await lesAttentes()).find((x) => x.id === ecriture);
      if (gardee) {
        gardee.ecriture = versLeServeur(patch);
        delete gardee.refus;
        await garderAttentes();
        const partie = await envoyerUne(gardee);
        return { ok: true, id: ecriture, ...(partie ? {} : { attente: true }), livre: await livreDe(id, annee) };
      }
      await appel('PUT', `/entreprises/${id}/compta/ecritures/${ecriture}`, { ...versLeServeur(patch), revision: revisions.get(ecriture) ?? 1 });
      return { ok: true, id: ecriture, livre: await livreDe(id, annee) };
    },
    supprimerEcriture: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {string} */ ecriture) => {
      if ((await lesAttentes()).some((x) => x.id === ecriture)) {
        attentes = (attentes || []).filter((x) => x.id !== ecriture);
        await garderAttentes();
        return { ok: true, livre: await livreDe(id, annee) };
      }
      await appel('DELETE', `/entreprises/${id}/compta/ecritures/${ecriture}?revision=${revisions.get(ecriture) ?? 1}`);
      return { ok: true, livre: await livreDe(id, annee) };
    },
    valider: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {string} */ ecriture) => {
      if ((await lesAttentes()).some((x) => x.id === ecriture)) throw new Error('Cette écriture attend le réseau : gardée sur ce poste, elle part au serveur à son retour, puis se valide comme les autres.');
      const r = await appel('POST', `/entreprises/${id}/compta/ecritures/valider`, { ids: [ecriture] });
      if (!r.validees.length) throw new Error((r.refusees[0] && r.refusees[0].motif) || 'Cette écriture n\'a pas été validée.');
      return { ok: true, numero: r.validees[0].chaine, livre: await livreDe(id, annee) };
    },
    // Un lot : les brouillards du journal, du mois ou de la sélection, lus dans le livre du serveur ;
    // chacun validé ou nommé avec la raison de son refus (compta.js, validerLot).
    validerLot: async (/** @type {any} */ o) => {
      const avant = await livreDe(o.dossierId, o.annee);
      const ids = o.ids ? new Set(o.ids) : null;
      const cibles = avant.ecritures.filter((/** @type {any} */ e) => e.statut === 'brouillard' && !e.attente && (!o.journal || e.journal === o.journal)
        && (!o.mois || String(e.date).slice(0, 7) === o.mois) && (!ids || ids.has(e.id)));
      /** @type {any[]} */ const validees = [];
      /** @type {any[]} */ const refusees = [];
      for (let i = 0; i < cibles.length; i += 500) {
        const r = await appel('POST', `/entreprises/${o.dossierId}/compta/ecritures/valider`, { ids: cibles.slice(i, i + 500).map((/** @type {any} */ e) => e.id) });
        validees.push(...r.validees);
        refusees.push(...r.refusees);
      }
      const de = (/** @type {string} */ x) => cibles.find((/** @type {any} */ e) => e.id === x) || {};
      return {
        ok: true, candidates: cibles.length, livre: await livreDe(o.dossierId, o.annee),
        validees: validees.map((v) => ({ id: v.id, numero: v.chaine, piece: de(v.id).piece, journal: de(v.id).journal, date: de(v.id).date })),
        refusees: refusees.map((v) => ({ id: v.id, piece: de(v.id).piece, journal: de(v.id).journal, date: de(v.id).date, motif: v.motif, motifs: [v.motif] })),
      };
    },
    // Le jour du miroir : celui que l'écran a annoncé (compta.js, dateDuMiroir : jamais hors de
    // l'exercice affiché ni avant l'écriture) ; le serveur le repousse au premier jour ouvert si la
    // période est close, et le dit.
    contrepasser: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {string} */ ecriture, /** @type {string} */ date) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(id, annee);
      const e = livre.ecritures.find((/** @type {any} */ x) => x.id === ecriture);
      const voulu = e ? KC.dateDuMiroir(livre, e, date) : date, jour = voulu > jourDeTunis() ? jourDeTunis() : voulu; // un premier jour ouvert encore à venir : le serveur refuse une date d'avenir, et le pose lui-même
      const r = await appel('POST', `/entreprises/${id}/compta/ecritures/${ecriture}/contrepasser`, jour ? { date: jour } : {});
      return { ok: true, numero: r.chaine, date: r.date, livre: await livreDe(id, annee) };
    },
    extourner: async (/** @type {string} */ id, /** @type {string} */ annee, /** @type {string} */ ecriture) => {
      const r = await appel('POST', `/entreprises/${id}/compta/ecritures/${ecriture}/extourner`, {});
      return { ok: true, numero: r.chaine, date: r.date, livre: await livreDe(id, annee) };
    },
    // Le lettrage automatique : la règle de la v10 (compta.js, lettrageAuto : une paire qui se solde
    // sans ambiguïté, entre écritures validées), calculée sur le livre du serveur ; chaque paire est
    // posée par le serveur, qui refait le contrôle et choisit la lettre.
    lettrageAuto: async (/** @type {any} */ o) => {
      /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
      const livre = await livreDe(o.dossierId, o.annee);
      const r = KC.lettrageAuto(livre, o.compte, { jours: o.jours, par: 'auto', date: jourDeTunis() });
      /** @type {any[]} */ const poses = [];
      for (const p of r.poses) {
        const l = await appel('POST', `/entreprises/${o.dossierId}/compta/lettrages`, { compte: String(o.compte), ecritures: p.ecritures, ...KC.lignesDuTiers(livre, o.compte, p.ecritures, p.tiers) });
        poses.push({ ...p, lettre: l.lettre });
      }
      return { ok: true, poses, restent: r.restent, auBrouillard: r.auBrouillard, livre: await livreDe(o.dossierId, o.annee) };
    },
    lettrer: async (/** @type {any} */ o) => {
      if (o.delettrer) {
        await appel('DELETE', `/entreprises/${o.dossierId}/compta/lettrages/${encodeURIComponent(String(o.lettre || ''))}`);
        return { ok: true, livre: await livreDe(o.dossierId, o.annee) };
      }
      const l = await appel('POST', `/entreprises/${o.dossierId}/compta/lettrages`, { compte: String(o.compte), ecritures: o.ids || [], ...(o.lettre ? { lettre: String(o.lettre) } : {}), ...(o.tiers ? /** @type {any} */ (window).SkanCompta.lignesDuTiers(await livreDe(o.dossierId, o.annee), o.compte, o.ids || [], o.tiers) : {}) });
      return { ok: true, lettre: l.lettre, livre: await livreDe(o.dossierId, o.annee) };
    },

    // (1.105.0) Le réseau manque (le dernier appel l'a vu, ou le navigateur le dit) ; ce qui attend le réseau sur ce poste.
    horsLigne: () => sansReseau || !navigator.onLine,
    ecrituresEnAttente: async () => (await lesAttentes()).length,

    // Ce qui n'a pas d'objet en ligne, et que l'ouverture demande : sans réponse, sans erreur.
    updVersion: async () => ({ version: VERSION }),
    // Ce que le Cabinet envoie sans attendre de réponse (« une saisie est en cours ») : ne doit jamais échouer.
    // (1.164.0, décision du 27/10/2026) Une écriture commencée et pas enregistrée : gardée sur « mon ordinateur », fermer
    // l'onglet ne demande rien (la saisie la propose au retour, « Reprendre ») ; ailleurs, rien ne se garde, et le
    // navigateur demande avant de fermer (il fermait sans un mot : la pièce était perdue).
    saisieEnCours: async (/** @type {string[]} */ noms, /** @type {boolean} */ gardees) => {
      window.onbeforeunload = Array.isArray(noms) && noms.length && !gardees ? (e) => { e.preventDefault(); return ''; } : null;
    },
    // Le brouillon d'une écriture, un par dossier, chiffré sur le poste (plateforme/poste.js).
    brouillonEcriture: {
      garde: () => !!(poste && poste.garde()),
      garder: (/** @type {string} */ dossier, /** @type {unknown} */ contenu) => (poste ? poste.garderBrouillon(`${cabinetId}.${dossier}`, contenu, 'ecriture') : Promise.resolve()),
      relire: (/** @type {string} */ dossier) => (poste ? poste.relireBrouillon(`${cabinetId}.${dossier}`, 'ecriture') : Promise.resolve(null)),
      effacer: (/** @type {string} */ dossier) => (poste ? poste.effacerBrouillon(`${cabinetId}.${dossier}`, 'ecriture') : Promise.resolve()),
    },
  };

  // Tout le reste : les écouteurs ne font rien ; chaque geste se refuse avec sa phrase.
  /** @type {any} */ (window).cabinet = new Proxy(pont, {
    get(cible, nom) {
      if (typeof nom !== 'string') return undefined;
      if (nom in cible) return cible[nom];
      if (/^on[A-Z]/.test(nom)) return () => {};
      return async () => { throw new Error(PAS_EN_LIGNE); };
    },
  });
})();
