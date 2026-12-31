// L'écran « Scanner » du téléphone (1.390.400, dessin validé par Skander le 24/12/2026 ; docs/scannette.md, « Au téléphone »). L'appareil photo lit
// un code-barres, et la page fait ce qu'elle ferait d'une douchette : elle lui donne sa propre fonction (`mode.lire`), cet écran n'a aucune règle à lui.
//   - deux façons : « la fiche » (hors d'une pièce : ce que porte le code, et ce qu'on peut en faire) et « à la suite » (une pièce, une réception, un
//     inventaire : chaque lecture compte, l'article et son nombre se lisent dessous) ;
//   - le lecteur est `plateforme/lire-codes.js`, le même sur tous les téléphones. Aucune image ne quitte la page, ni ne se garde ;
//   - ce que la page dirait dans un message (`toast`) vient sur la ligne d'état : un refus n'arrête pas le compte, et porte son geste ;
//   - une fenêtre de SkanFact (créer l'article, un mouvement) s'ouvre par-dessus, et la lecture attend. Changer de page coupe l'appareil photo.
//
// Un mode : { titre, sous, fiche }                              la fiche
//      ou : { titre, sous, regle(), lire(code), prendre(article), lignes(), poser(cle, n), photo(), mots: { lu, rien, nom, taper }, candidats(), garde(), compte() }
//      ou : { titre, sous, attend, champ, unSeul(code), vaut(code) }     une lecture pour une fenêtre (le code d'un article) : l'écran se ferme, elle prend le code.
//           (`champ` : la case où il se tape, avec son `focus`). `vaut` (facultatif) dit non, avec la phrase de la page : l'écran la montre et attend le suivant
//   `lignes()` : [{ cle, nom, q, unite, sous, fini, trop, fige }]. `lire` et `prendre` peuvent rendre { cle, plus } ; sinon on compare avant et après.
//   `choisis` : les numéros de série choisis sur la ligne. `sansStock` (sur le mode) : le stock ne se montre pas (un inventaire).
//   `photo()` rend la fonction qui remet tout comme avant la lecture : c'est « Annuler ».
window.SkanScannerPhoto = function (o) {
  'use strict';
  const { C, h, $, $$, pct, pl, uniteHtml, frChiffre, lireChiffre, argent, lfIc } = o;
  // Une minute de plus, et la batterie part pour rien. Un doigt relevé : la lecture repart un instant après, pas sous la main qui s'en va.
  const PAUSE = 120000, REPRISE = 700, SOURD = 500, VU = 'skanfact.scanner';
  const IC = {
    scan: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7', croix: 'M6 6l12 12M18 6L6 18',
    lampe: 'M8 3h8v3l-2 4v10a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V10L8 6zM8 6h8M12 13v2', coche: 'M5 12.5l4.5 4.5L19 7.5', fleche: 'M9 6l6 6-6 6',
    barre: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 3l18 18', clavier: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10', loupe: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4',
  };
  const ic = (n, t = 20, w = 1.8) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n]}"/></svg>`;
  const POINTS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';

  /** Ce qui est ouvert ; rien, sinon. */
  let e = null;
  const q = sel => $(sel, e.vue);
  // Les textes à la française, comme le reste de l'application (`C.typoFr`) : sur les textes seuls, jamais dans une balise.
  function franciser(el) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const u = C.typoFr(w.currentNode.nodeValue); if (u !== w.currentNode.nodeValue) w.currentNode.nodeValue = u; }
  }
  const poser = (el, html) => { el.innerHTML = html; franciser(el); return el; };
  const dire = texte => { q('.sp-dit').textContent = ''; const x = e; setTimeout(() => { if (e === x) q('.sp-dit').textContent = texte; }, 30); };

  // ── Le son et la main ──
  let son = null;
  const allumerLeSon = () => { try { const A = window.AudioContext || window.webkitAudioContext; if (A) { son = son || new A(); if (son.state === 'suspended') son.resume().catch(() => {}); } } catch (_) { son = null; } };
  function note(hauteur, debut, duree) {
    const x = son.createOscillator(), v = son.createGain(), t = son.currentTime + debut;
    x.frequency.value = hauteur; v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.25, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    x.connect(v).connect(son.destination); x.start(t); x.stop(t + duree + 0.02);
  }
  // Un bip aigu : lu. Deux graves : rien n'a changé. On compte sans regarder l'écran.
  function sonner(ok) {
    try { if (son && son.state === 'running') { if (ok) note(1320, 0, 0.09); else { note(300, 0, 0.13); note(300, 0.18, 0.13); } } } catch (_) { /* un téléphone muet compte pareil */ }
    if (navigator.vibrate) navigator.vibrate(ok ? 35 : [60, 60, 60]);
  }

  // ── L'appareil photo ──
  const REFUS = {
    refuse: { titre: 'L\'appareil photo n\'est pas autorisé', phrase: 'SkanFact ne garde et n\'envoie aucune image : il lit seulement le code.', etapes: true },
    occupe: { titre: 'L\'appareil photo est déjà utilisé', phrase: 'Termine ton appel, ou ferme l\'application qui s\'en sert, puis réessaie.' },
    ailleurs: { titre: 'Ici, l\'appareil photo ne s\'ouvre pas', phrase: 'Ouvre SkanFact dans Safari ou dans Chrome.', taper: true },
    absent: { titre: 'Cet appareil n\'a pas d\'appareil photo', phrase: 'Tape le code écrit sous les barres : le résultat est le même.', taper: true },
    lecteur: { get titre() { return `Le lecteur n'est pas encore sur ${o.cetAppareil()}`; }, phrase: 'Il arrive au premier scan, puis reste. Vérifie le réseau, puis touche « Réessayer ».' },
    tombe: { titre: 'La lecture s\'est arrêtée', phrase: 'Touche « Réessayer ».' },
    maj: { titre: 'SkanFact a été mis à jour', phrase: 'Recharge la page, puis rouvre le scanner.', maj: true },
  };
  // Le chemin des réglages dépend du téléphone, et de l'endroit où SkanFact est ouvert (mots exacts à vérifier sur de vrais téléphones).
  function etapesDe() {
    const ua = navigator.userAgent, pomme = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), installee = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (pomme) return installee ? ['Ferme SkanFact : glisse-le vers le haut.', 'Rouvre-le, puis touche « Scanner ».', 'Touche « Autoriser ».']
      : ['Touche l\'icône à gauche de l\'adresse.', '« Réglages du site web », puis « Appareil photo ».', 'Choisis « Autoriser », puis reviens ici.'];
    return installee ? ['Reste appuyé sur l\'icône SkanFact, puis touche « Infos sur l\'appli ».', '« Autorisations », puis « Appareil photo ».', 'Choisis « Autoriser », puis reviens ici.']
      : ['Touche l\'icône à gauche de l\'adresse, en haut.', '« Autorisations », puis « Appareil photo ».', 'Choisis « Autoriser », puis reviens ici.'];
  }
  const dansUneAppli = () => /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Messenger|Line\//.test(navigator.userAgent);
  function raisonDe(err) {
    const n = err && err.name;
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'absent';
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'occupe';
    return dansUneAppli() ? 'ailleurs' : 'refuse';
  }
  function couper() {
    if (!e) return;
    clearTimeout(e.pauseDans);
    // Ce que la visée venait de compter : après une pause, la boîte restée devant ne compte pas une seconde fois.
    if (e.visee) { e.memoire = e.visee.memoire(); e.visee.arreter(); }
    if (e.flux) e.flux.getTracks().forEach(t => { t.onended = null; t.stop(); });
    e.visee = null; e.flux = null; e.piste = null;
    const v = q('video'); if (v) v.srcObject = null;
    q('[data-sp-lampe]').hidden = true;
  }
  async function demarrer() {
    // Deux touchers, ou une pause pendant que le téléphone ouvre : seul le dernier essai compte. Deux appareils allumés comptaient chaque code deux fois.
    const x = e, essai = x.essai = (x.essai || 0) + 1, perime = () => e !== x || x.essai !== essai || x.etat !== 'visee';
    couper(); allumerLeSon();
    etat('visee'); oublierLeCadre();
    motDuCadre('Ouverture de l\'appareil photo…');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return bloquer(dansUneAppli() || !window.isSecureContext ? 'ailleurs' : 'absent');
    // Le lecteur arrive pendant que le téléphone demande : ils s'attendent l'un l'autre, et rien ne s'ouvre pour rien.
    const lecteur = o.lecteur().catch(() => false), sansLecteur = () => { if (!perime()) bloquer(o.misAJour() ? 'maj' : 'lecteur'); };
    if (navigator.onLine === false && !await lecteur) return sansLecteur();
    if (perime()) return;
    let flux = null;
    try { flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch (err) { return perime() ? undefined : bloquer(raisonDe(err)); }
    const partir = () => flux.getTracks().forEach(t => t.stop());
    if (perime()) return partir();
    try { localStorage.setItem(VU, 'oui'); } catch (_) { /* la première fois se redira */ }
    // Rangé tout de suite : l'écran fermé pendant que le lecteur arrive, l'appareil photo s'éteint avec lui.
    x.flux = flux;
    const arrive = setTimeout(() => { if (!perime()) motDuCadre('Le lecteur arrive…'); }, 400), pret = await lecteur;
    clearTimeout(arrive);
    if (perime()) return partir();
    if (!pret) return sansLecteur();
    x.refuse = 0; x.piste = flux.getVideoTracks()[0] || null;
    if (x.piste) {
      // Un appel, une autre application : le téléphone reprend l'appareil photo.
      x.piste.onended = () => { if (e === x) mettreEnPause('ailleurs'); };
      const peut = x.piste.getCapabilities ? x.piste.getCapabilities() : {};
      if ((peut.focusMode || []).includes('continuous')) x.piste.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      q('[data-sp-lampe]').hidden = !peut.torch;
      if (peut.torch && x.lampe) eclairer(true);
    }
    const video = q('video');
    video.srcObject = flux;
    await video.play().catch(() => {});
    if (perime()) return;
    x.visee = window.SkanCodes.viser(video, { zone, memoire: x.memoire, lu: code => { if (e === x) recu(code); }, tenu: () => { if (e === x) motDuCadre('Encore le même ? Éloigne-le, puis remontre-le', 3500); },
      rate: () => { if (e === x) bloquer('tombe'); } });
    suspendre();
    motDuCadre(); veiller();
  }
  async function eclairer(oui) {
    if (!e || !e.piste) return;
    e.lampe = oui;
    const b = q('[data-sp-lampe]');
    try { await e.piste.applyConstraints({ advanced: [{ torch: oui }] }); } catch (_) { if (e) { e.lampe = false; b.hidden = true; } return; }
    b.classList.toggle('allume', oui); b.setAttribute('aria-pressed', String(oui));
  }
  // Ce que le cadre entoure, en points de la vidéo (elle remplit l'écran, et dépasse) ; un peu plus large, la main tremble.
  function zone() {
    const v = q('video'), c = q('.sp-cadre').getBoundingClientRect(), r = v.getBoundingClientRect(), vl = v.videoWidth, vh = v.videoHeight;
    if (!vl || !vh || !c.width || !r.width) return null;
    const k = Math.max(r.width / vl, r.height / vh), dx = (r.width - vl * k) / 2, dy = (r.height - vh * k) / 2, m = 0.08;
    const x = Math.max(0, (c.left - r.left - c.width * m - dx) / k), y = Math.max(0, (c.top - r.top - c.height * m - dy) / k);
    const l = Math.min(vl - x, c.width * (1 + 2 * m) / k), hh = Math.min(vh - y, c.height * (1 + 2 * m) / k);
    return l > 8 && hh > 8 ? { x, y, l, h: hh } : null;
  }
  // Une fenêtre de SkanFact au-dessus de nous ; celle d'où l'on vient (`dessous`) ne compte pas.
  const recouvert = () => { const l = $('#modal-root').lastElementChild; return !!l && l !== e.dessous; };
  // La lecture attend : un doigt sur le panneau, un nombre qu'on tape, une fenêtre par-dessus.
  function suspendre() {
    if (!e || !e.visee) return;
    e.visee.suspendre(!!(e.doigt || e.saisit != null || e.etat !== 'visee' || recouvert()));
  }
  function veiller() {
    if (!e) return;
    clearTimeout(e.pauseDans);
    if (e.etat === 'visee' && e.flux) e.pauseDans = setTimeout(() => mettreEnPause('batterie'), PAUSE);
  }

  // ── Les écrans ──
  function etat(nom) { e.etat = nom; e.vue.dataset.etat = nom; e.vue.classList.toggle('sans-photo', nom !== 'visee'); e.vue.classList.remove('au-clavier'); fermerTaper(true); suspendre(); }
  let motDans = 0;
  // La phrase sous le cadre. Sans texte : ce qu'on fait maintenant.
  function motDuCadre(texte, duree) {
    clearTimeout(motDans);
    poser(q('.sp-mot span'), h(texte || 'Place le code dans le cadre'));
    if (duree) motDans = setTimeout(() => { if (e && e.etat === 'visee') { oublierLeCadre(); motDuCadre(); } }, duree);
  }
  function cadre(ok, texte, gros) {
    e.vue.classList.toggle('lu', ok); e.vue.classList.toggle('non', !ok);
    poser(q('.sp-signe'), ok ? ic('coche', 28, 3) : '!');
    q('.sp-gros').textContent = ok && gros != null ? gros : '';
    motDuCadre(texte, ok ? 1600 : 3000);
  }
  // Le vert et le gros nombre disent la dernière lecture : une correction, une annulation, et ils ne valent plus.
  const oublierLeCadre = () => { e.vue.classList.remove('lu', 'non'); q('.sp-gros').textContent = ''; };
  const bas = (html, classe) => { const b = q('.sp-bas'); b.className = `sp-bas${classe ? ` ${classe}` : ''}`; return poser(b, html); };
  const plein = html => { const p = q('.sp-plein'); p.hidden = !html; if (html) poser(p, html); };
  const rangee = (...boutons) => { const l = boutons.filter(Boolean); return `<div class="sp-rangee n${l.length}">${l.join('')}</div>`; };
  const bouton = (attr, texte, principal) => `<button type="button" class="btn${principal ? ' btn-primary' : ''}" ${attr}>${texte}</button>`;

  function premiere() {
    etat('premiere');
    plein(`<i>${ic('scan', 40)}</i><h3>Montre un <span class="insecable">code-barres</span>,<br>SkanFact le lit</h3><p>${o.cetAppareil() === 'cette tablette' ? 'Ta tablette' : 'Ton téléphone'} va te demander l'accès à l'appareil photo : touche « Autoriser ».</p><p>SkanFact ne garde et n'envoie aucune image : il lit seulement le code.</p>`);
    bas(rangee(bouton('data-sp-taper', 'Taper le code'), bouton('data-sp-ouvrir', 'Ouvrir l\'appareil photo', true)), 'auto large');
    q('[data-sp-ouvrir]').focus();
  }
  function bloquer(pourquoi) {
    const r = REFUS[pourquoi], suite = pourquoi === 'tombe' && e.touche ? ' Ce que tu as scanné est toujours là.' : '';
    garderLeNombre(); couper(); etat('bloque');
    e.raison = pourquoi; e.sourd = 0;
    e.refuse = (e.refuse || 0) + 1;
    plein(`<i>${ic('barre', 38)}</i><h3>${h(r.titre)}</h3><p>${h(e.refuse > 1 && r.etapes ? 'Toujours bloqué : refais les trois étapes, puis réessaie.' : r.phrase + suite)}</p>`);
    bas(`${r.etapes ? `<ol>${etapesDe().map(x => `<li>${h(x)}</li>`).join('')}</ol>` : ''}${rangee(bouton('data-sp-taper', 'Taper le code', !!r.taper), !r.taper && (r.maj ? bouton('data-sp-maj', 'Recharger', true) : bouton('data-sp-ouvrir', 'Réessayer', true)))}`, 'auto');
    dire(`${r.titre}. ${r.phrase}${suite}`);
    q('.sp-bas .btn-primary').focus();
  }
  // `pourquoi` : deux minutes sans lecture, ou le téléphone qui est passé à autre chose.
  function mettreEnPause(pourquoi) {
    // Tapé sans appareil photo : il n'y a rien à couper.
    if (!e || e.etat !== 'visee' || e.vue.classList.contains('au-clavier')) return;
    garderLeNombre(); couper(); etat('pause');
    plein(`<i>${ic('scan', 40)}</i>`);
    const garde = !e.touche ? '' : e.mode.garde && e.mode.garde() ? ` Ton comptage est gardé sur ${o.cetAppareil()}.` : ' Ce que tu as scanné t\'attend ici.';
    bas(`<div class="sp-nom">En pause. Rien n'est perdu.</div><div class="sp-regle"><p class="gris">${pourquoi === 'batterie' ? 'Deux minutes sans lecture : l\'appareil photo s\'est coupé pour garder ta batterie.' : 'Tu étais ailleurs : l\'appareil photo s\'est coupé.'}${garde}</p></div>
      ${rangee(bouton('data-sp-fermer', 'Terminer'), bouton('data-sp-ouvrir', 'Reprendre', true))}`);
    dire('En pause. Rien n\'est perdu.');
  }
  // Ce que le panneau dit quand on vise : la fiche lue, l'article qu'on compte, ou la règle avant le premier code.
  function panneau() {
    if (e.etat !== 'visee') return;
    plein(e.vue.classList.contains('au-clavier') ? sansImage() : '');
    if (e.mode.unSeul) return bas(`${e.ligneEtat ? `<div class="sp-etat non"><span>${h(e.ligneEtat.texte)}</span></div>` : ''}<div class="sp-attend">${ic('scan', 34)}<p>${h(e.mode.attend || '')}</p></div>`);
    if (e.mode.fiche) return e.fiche ? dessinerFiche() : bas(`<div class="sp-attend">${ic('scan', 34)}<p>L'article s'ouvre ici, avec son prix et son stock.</p></div>`);
    dessinerSuite();
  }

  // On tape les codes : l'appareil photo reste à un geste, sauf où il n'y en a pas.
  const sansImage = () => `<i>${ic('clavier', 38)}</i>${e.raison === 'absent' || e.raison === 'ailleurs' ? '' : bouton('data-sp-ouvrir', 'Ouvrir l\'appareil photo')}`;

  // ── Une lecture ──
  function recu(code) {
    if (e.mode.unSeul) return unePourLaFenetre(code);
    veiller();
    if (e.mode.fiche) {
      const d = o.dire(code);
      e.fiche = d; e.code = code; e.sourd = performance.now() + SOURD;
      const connu = d.genre !== 'inconnu';
      sonner(connu); cadre(connu, connu ? 'Lu. Montre le suivant' : 'Rien n\'a changé');
      dessinerFiche();
      if (!connu && o.demanderAilleurs) { const x = e; o.demanderAilleurs().then(oui => { if (oui && e === x && x.fiche === d) { d.ailleurs = true; dessinerFiche(); } }); }
      return;
    }
    appliquer(() => e.mode.lire(code), code);
  }
  // Un code que la fenêtre ne peut pas prendre : l'écran le dit et attend le suivant ; il se ferme sur celui qu'elle prend.
  function unePourLaFenetre(code) {
    const f = e.mode.unSeul;
    e.dits = [];
    let vaut = true;
    try { vaut = !e.mode.vaut || !!e.mode.vaut(code); } finally { e.dit = e.dits.pop() || null; e.dits = null; }
    sonner(vaut);
    if (vaut) { fermer(); return f(code); }
    veiller(); cadre(false, 'Rien n\'a changé');
    e.ligneEtat = { non: true, texte: e.dit ? e.dit.texte : 'Ce code ne va pas ici.' };
    panneau(); dire(e.ligneEtat.texte);
  }
  const parCle = l => new Map(l.map(x => [x.cle, x]));
  const montrerCle = cle => { e.cle = cle; e.recents = [cle, ...e.recents.filter(x => x !== cle)]; };
  // La page fait son geste (celui de la douchette) ; on regarde ce qui a changé. Rien : ce qu'elle a dit est un refus.
  function appliquer(geste, code) {
    const m = e.mode, avant = parCle(m.lignes()), remettre = m.photo(), lu = code ? C.lireUnCode(o.donnees(), code) : null;
    e.dits = [];
    let r = null;
    try { r = geste(); } finally { const d = e.dits; e.dits = null; e.dit = d[d.length - 1] || null; }
    const apres = m.lignes();
    r = r || ecart(avant, apres);
    e.sourd = performance.now() + SOURD;
    if (!r) {
      const d = e.dit;
      sonner(false); cadre(false, m.mots.rien);
      e.ligneEtat = { non: true, texte: d ? sansSuite(d.texte) : m.mots.rien, geste: d && d.geste, libelle: d && d.libelle };
    } else if (!r.plus) {
      // Un article sans code, choisi par son nom : rien n'est compté, on va taper combien.
      montrerCle(r.cle); oublierLeCadre(); motDuCadre();
      e.ligneEtat = { texte: 'Tape combien tu en comptes', attend: true };
    } else {
      const l = apres.find(x => x.cle === r.cle) || null;
      montrerCle(r.cle); e.touche = true;
      sonner(true); cadre(true, `${r.choix ? 'Numéro choisi' : m.mots.lu}. Montre le suivant`, l && !l.fige ? pct(l.q) : null);
      e.ligneEtat = l && l.trop ? { non: true, texte: l.trop, geste: () => defaire(remettre), libelle: 'Annuler' }
        : { texte: l && l.nu ? m.mots.lu : lu && lu.serie && l && l.serie ? `N° ${lu.serie.serial} ${r.choix ? 'choisi' : 'ajouté'}` : `Lu : ${pct(r.plus)}${r.plus % 1 && l ? ` ${C.uniteAccordee(r.plus, l.unite)}` : ''} de plus`, geste: () => defaire(remettre), libelle: 'Annuler' };
    }
    e.lues = parCle(apres);
    dessinerSuite();
    const l = r && apres.find(x => x.cle === r.cle);
    dire(l ? `${l.nom} : ${pct(l.q)}. ${e.ligneEtat.texte}` : e.ligneEtat.texte);
  }
  function ecart(avant, apres) {
    const change = apres.filter(l => !avant.has(l.cle) || avant.get(l.cle).nom !== l.nom || avant.get(l.cle).q !== l.q || avant.get(l.cle).choisis !== l.choisis);
    const l = change.find(x => !avant.has(x.cle) || x.q > avant.get(x.cle).q || avant.get(x.cle).nom !== x.nom) || change[0];
    if (!l) return null;
    const a = avant.get(l.cle), plus = C.round3(l.q - ((a || {}).nom === l.nom ? a.q : 0));
    // Un numéro de série prend la place d'une unité qui attendait le sien : la quantité ne bouge pas, et c'est bien une lecture.
    return !plus && a && l.choisis > a.choisis ? { cle: l.cle, plus: 1, choix: true } : { cle: l.cle, plus };
  }
  // « : rien n'est ajouté » se lit déjà sous le cadre.
  const sansSuite = t => String(t).replace(/ : rien n'est (ajouté|compté)\.$/, '.');
  function defaire(remettre) {
    remettre();
    const l = e.mode.lignes();
    e.lues = parCle(l);
    if (!l.some(x => x.cle === e.cle)) e.cle = null;
    e.ligneEtat = { texte: 'Annulé' }; oublierLeCadre(); motDuCadre();
    dessinerSuite(); dire('Annulé');
  }

  // ── « À la suite » ──
  function dessinerSuite() {
    const m = e.mode, lignes = m.lignes(), l = lignes.find(x => x.cle === e.cle) || null, s = e.ligneEtat;
    const rang = x => { const i = e.recents.indexOf(x.cle); return i < 0 ? 1e6 : i; };
    const autres = lignes.filter(x => x !== l && (x.toujours || x.q > 0)).sort((a, b) => rang(a) - rang(b));
    const n = m.compte ? m.compte() : lignes.filter(x => x.q > 0).length;
    const ligneDEtat = s ? `<div class="sp-etat${s.non ? ' non' : ''}"><span>${s.non || s.attend ? '' : ic('coche', 16, 2.8)}${h(s.texte)}</span>${s.geste ? `<button type="button" class="sp-lien" data-sp-geste>${h(s.libelle || 'Annuler')}</button>` : ''}</div>` : '';
    const liste = autres.length ? `<div class="sp-liste">${autres.map(x => `<button type="button" data-sp-ligne="${h(String(x.cle))}"><span>${h(x.nom)}</span><span class="${x.fini ? 'ok' : ''}">${x.nu ? '' : x.resume || `${pct(x.q)}${uniteHtml(x.q, x.unite)}`}</span></button>`).join('')}</div>` : '';
    const courant = l ? `<div class="sp-nom">${h(l.nom)}</div>${l.nu ? '' : l.fige ? `<div class="sp-compte fige"><b>${pct(l.q)}${uniteHtml(l.q, l.unite)}</b>${l.sous ? `<em>${l.sous}</em>` : ''}</div>`
      : `<div class="sp-compte"><button type="button" data-sp-pas="-1" aria-label="Un de moins">−</button><input type="text" inputmode="decimal" data-montant autocomplete="off" value="${h(frChiffre(l.q))}" aria-label="Quantité : ${h(l.nom)}"><button type="button" data-sp-pas="1" aria-label="Un de plus">+</button><em>${l.sous || h(C.uniteAccordee(l.q, l.unite) || '')}</em></div>`}` : '';
    const milieu = l || (s && autres.length) ? `${ligneDEtat}${courant}${liste}` : `${ligneDEtat}<div class="sp-regle">${m.regle()}</div>`;
    bas(`${milieu}${rangee(bouton('data-sp-fermer', n ? `Terminer · ${pl(n, ...(m.mots.nom || ['article']))}` : 'Terminer', true))}`, l ? 'suite' : '');
    const c = q('.sp-compte input');
    if (c) {
      c.onfocus = () => { e.saisit = c.value; e.tape = false; e.vue.classList.add('saisit'); oublierLeCadre(); motDuCadre('La lecture attend ton nombre'); suspendre(); setTimeout(() => { if (document.activeElement === c) c.select(); }, 0); direGarder(); auDessusDuClavier(); };
      c.oninput = () => { e.tape = true; direGarder(); };
      c.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); e.tape = true; c.blur(); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); c.value = e.saisit; e.tape = false; c.blur(); } };
      c.onblur = garder;
    }
  }
  // Pendant qu'on tape, le bouton dit ce qu'il gardera.
  function direGarder() { const c = q('.sp-compte input'), b = q('.sp-rangee .btn-primary'); if (c && b) { b.textContent = c.value.trim() ? `Garder ${c.value.trim()}` : 'Garder'; b.dataset.spGarder = ''; } }
  function garder() {
    const c = q('.sp-compte input');
    e.saisit = null; e.vue.classList.remove('saisit'); auDessusDuClavier();
    const n = lireChiffre(c);
    // Le nombre déjà affiché, gardé exprès, compte aussi : zéro en rayon est un comptage.
    if (c.value.trim() && e.tape) {
      if (C.quantiteImpossible(n)) e.ligneEtat = { non: true, texte: `« ${c.value} » est un code-barres, pas une quantité.` };
      else changer(n, true);
    }
    // Le bouton qu'on touche reste sous le doigt jusqu'à la fin de son toucher.
    const x = e; setTimeout(() => { if (e === x && x.saisit == null && x.etat === 'visee') { motDuCadre(); dessinerSuite(); suspendre(); veiller(); } }, 60);
  }
  // Le téléphone se verrouille, ou la lecture tombe, un nombre à moitié tapé : il se garde d'abord.
  function garderLeNombre() { const c = e.vue.classList.contains('saisit') && q('.sp-compte input'); if (c) { c.onblur = null; garder(); } }
  function changer(n, expres) {
    const m = e.mode, remettre = m.photo(), l = m.lignes().find(x => x.cle === e.cle);
    if (!l || n < 0 || (n === l.q && !expres)) return;
    e.dits = []; m.poser(e.cle, n); const d = e.dits; e.dits = null; e.touche = true;
    const apres = m.lignes(), ici = apres.find(x => x.cle === e.cle);
    e.lues = parCle(apres);
    e.ligneEtat = d.length ? { non: true, texte: d[d.length - 1].texte } : !ici ? { texte: `« ${l.nom} » retiré`, geste: () => defaire(remettre), libelle: 'Annuler' }
      : ici.trop ? { non: true, texte: ici.trop, geste: () => defaire(remettre), libelle: 'Annuler' } : { texte: `${n === l.q ? 'Gardé' : 'Corrigé'} : ${pct(ici.q)}`, geste: () => defaire(remettre), libelle: 'Annuler' };
    if (!ici) e.cle = null;
  }

  // ── La fiche ──
  const grand = (l, v, sous, ton) => `<span>${l}<b class="${ton || ''}">${v}</b>${sous || '&nbsp;'}</span>`;
  function deuxBoutons(gestes, ordre) {
    // Le vert est l'étape suivante, comme à l'ordinateur ; le blanc, la deuxième ; le reste sous « ⋯ ».
    const l = ordre.map(k => gestes[k]).filter(Boolean), [vert, blanc, ...reste] = l;
    e.gestes = l; e.reste = reste;
    const court = g => ({ 'sf-mouvement': 'Mouvement', 'sf-remettre': 'Le remettre', 'sf-serie': 'Modifier', 'sf-commander': e.fiche.aCommander ? `Commander ${pct(e.fiche.aCommander)}` : '' })[g[0]] || g[1];
    return l.length ? rangee(reste.length ? `<button type="button" class="btn sp-points" data-sp-plus aria-label="D'autres gestes" aria-expanded="false">${POINTS}</button>` : '', blanc ? bouton(`data-sp-g="${blanc[0]}"`, h(court(blanc))) : '', bouton(`data-sp-g="${vert[0]}"`, h(court(vert)), true)) : '';
  }
  function dessinerFiche() {
    const d = e.fiche, g = d.gestes;
    if (d.genre === 'inconnu') {
      const texte = d.ailleurs ? 'Le catalogue a changé sur un autre poste. Mets la page à jour, puis remontre ce code.'
        : d.ecrit ? `Crée ${d.mots.le} avec ce code${g.donner ? `, ou donne-le à ${d.mots.unNom} qui n'en a pas encore` : ''}.` : 'Le catalogue se complète par le propriétaire ou un administrateur : montre-lui ce code.';
      const boutons = d.ailleurs ? rangee(bouton('data-sp-maj', 'Mettre à jour', true)) : g.creer ? rangee(g.donner && bouton('data-sp-g="sf-donner"', 'Donner ce code…'), bouton('data-sp-g="sf-creer"', h(`Créer ${d.mots.le}`), true)) : '';
      e.gestes = [g.creer, g.donner].filter(Boolean);
      bas(`<div class="sp-nom">Aucun article ne porte ce code</div><div class="gris sp-code">${h(d.code)}</div><div class="sp-regle"><p>${h(texte)}</p>${navigator.onLine === false ? `<p class="gris">Sans réseau : ${o.cetAppareil()} connaît le catalogue de ta dernière connexion.</p>` : ''}</div>${boutons}`);
      return dire(`Aucun article ne porte le code ${d.code}`);
    }
    if (d.genre === 'ticket') {
      bas(`<div class="sp-nom">Ticket ${h(d.ticket.number || '')}</div><div class="gris sp-code">${h(C.fmtDate(d.ticket.date))}</div><div class="sp-regle"></div>${deuxBoutons(g, ['ouvrir'])}`);
      return dire(`Ticket ${d.ticket.number || ''}`);
    }
    if (d.genre === 'serie') {
      const x = d.x;
      bas(`<div class="sp-tete"><span class="sp-nom">N° ${h(x.serial)}</span><span class="gris">${h(x.itemLabel || 'article supprimé')}</span><span class="sp-badge ${d.etat[1] === 'b-paid' ? 'bon' : ''}">${h(d.etat[0])}</span></div>
        <div class="sp-cases petit">${d.vendu ? grand(d.reserve ? 'Réservé' : 'Vendu', x.outDate ? h(C.fmtDate(x.outDate)) : '—', d.aLui ? `à ${h(x.clientName)}` : '') : grand('Entré le', x.inDate ? h(C.fmtDate(x.inDate)) : '—')}${grand('Garantie', h(d.garantie || '—'))}</div>
        ${deuxBoutons(g, d.doc && g.piece ? ['piece', 'article', 'numero'] : g.facturer ? ['facturer', 'article', 'numero'] : ['article', 'numero'])}`);
      return dire(`Numéro ${x.serial}, ${x.itemLabel || ''}, ${d.etat[0]}`);
    }
    const { it, s } = d, bas0 = s && !s.kit && s.qty <= 0, sousSeuil = s && s.alerte && s.alerte.kind === 'bas';
    const etiquette = it.archived ? 'Archivé' : bas0 ? 'Rupture' : sousSeuil ? 'Sous le seuil' : '';
    // La flèche tient au dernier mot : elle ne part jamais seule à la ligne.
    const nom = g.ouvrir ? h(it.label).replace(/\S*$/, m => `<span class="insecable">${m} ${ic('fleche', 17, 2.2)}</span>`) : h(it.label);
    const cases = [
      s ? grand(s.kit ? 'On peut en composer' : 'En stock', `${pct(s.qty)}${uniteHtml(s.qty, it.unit)}`, h(d.aCommander && s.temps && s.temps.maintenant && s.temps.disponible > 0 ? `reste pour ${s.temps.jours ? pl(s.temps.jours, 'jour') : 'moins d\'un jour'}, livré en ${s.temps.delai.jours}` : s.sous || ''), s.ton ? 'or' : '') : grand('En stock', '—', 'pas suivi en stock'),
      s && s.attendu ? grand('Attendu', `${pct(d.attendu)}${uniteHtml(d.attendu, it.unit)}`, s.attendu.length ? h(s.attendu.length > 1 ? pl(s.attendu.length, s.attendu.every(x => x.achat) ? 'facture' : 'commande') : s.attendu[0].number || (s.attendu[0].achat ? 'en route' : 'brouillon')) : 'rien en commande') : '',
    ].filter(Boolean);
    bas(`<div class="sp-tete">${g.ouvrir ? `<button type="button" class="sp-nom" data-sp-g="${g.ouvrir[0]}">${nom}</button>` : `<span class="sp-nom">${nom}</span>`}<span class="sp-px">${d.aPrix ? `${h(argent(d.prix.ttc))}<small>TTC${d.prix.avant != null ? `, au lieu de ${h(argent(d.prix.avant))}` : ''}</small>` : '<span class="or">Prix à fixer</span>'}</span>
      <span class="gris">${[it.code ? h(it.code) : 'sans code', it.famille ? h(it.famille) : ''].filter(Boolean).join(' · ')}</span>${etiquette ? `<span class="sp-badge">${etiquette}</span>` : ''}</div>
      ${d.plus ? `<p class="gris sp-plus">${d.plus}</p>` : `<div class="sp-cases${cases.length < 2 ? ' une' : ''}">${cases.join('')}</div>`}
      ${deuxBoutons(g, [g.remettre ? 'remettre' : '', d.aCommander ? 'commander' : 'facturer', d.aCommander ? 'facturer' : 'mouvement', d.aCommander ? 'mouvement' : 'commander', 'etiquette', 'ouvrir'].filter(Boolean))}`);
    dire(`${it.label}. ${s ? `En stock : ${pct(s.qty)}. ` : ''}${d.aPrix ? argent(d.prix.ttc) : ''}`);
  }
  function menuPlus() {
    const deja = q('.sp-menu'), b = q('[data-sp-plus]');
    if (deja) { deja.remove(); b.setAttribute('aria-expanded', 'false'); return; }
    b.setAttribute('aria-expanded', 'true');
    q('.sp-bas').insertAdjacentHTML('beforeend', `<div class="sp-menu">${e.reste.map(g => `<button type="button" data-sp-g="${g[0]}">${lfIc(g[2], 18)}${h(g[1])}</button>`).join('')}</div>`);
    q('.sp-menu button').focus();
  }

  // ── Taper le code : un code abîmé, une référence, un nom ──
  function taper() {
    if (!e || q('.sp-saisie')) return;
    e.saisit = ''; e.vue.classList.add('tape'); suspendre();
    e.vue.insertAdjacentHTML('beforeend', `<div class="sp-saisie"><label class="gris" for="sp-q">${h((e.mode.mots || {}).taper || 'Code-barres, référence ou nom')}</label><div class="sp-champ">${ic('loupe', 19)}<input type="search" id="sp-q" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" data-attend-code></div>
      <div class="sp-trouves"></div>${rangee(bouton('data-sp-annuler', 'Annuler'), bouton('data-sp-chercher', 'Chercher', true))}</div>`);
    const c = q('#sp-q');
    c.oninput = () => trouver(c.value);
    c.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); chercher(); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fermerTaper(); } };
    c.focus(); auDessusDuClavier();
  }
  // Les derniers chiffres d'un code suffisent : ceux qu'on lit encore sous des barres abîmées.
  function candidats(texte) {
    const t = texte.trim(), k = C.normCode(t);
    if (!t) return [];
    const l = (e.mode.candidats ? e.mode.candidats() : (o.donnees().catalog || []).filter(c => !c.archived));
    const rang = c => { const code = C.normCode(c.code || ''); return code && code === k ? 0 : k.length >= 3 && code.endsWith(k) ? 1 : C.correspondRecherche(`${c.label || ''} ${c.code || ''} ${c.famille || ''}`, t) ? 2 : 9; };
    return l.map(c => [rang(c), c]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || String(a[1].label).localeCompare(String(b[1].label), 'fr')).map(x => x[1]);
  }
  function trouver(texte) {
    const l = candidats(texte).slice(0, 12);
    e.trouves = l;
    poser(q('.sp-trouves'), l.map((c, i) => `<button type="button" data-sp-trouve="${i}"><span><b>${h(c.label)}</b><small>${h(c.code || 'sans code')}</small></span><span>${c.tracked && !e.mode.sansStock ? `${pct(C.stockOf(o.donnees(), c.id).qty)}${uniteHtml(C.stockOf(o.donnees(), c.id).qty, c.unit)}` : ''}</span></button>`).join('')
      || (texte.trim().length > 1 ? `<p class="gris">Rien ne correspond à « ${h(texte.trim())} ».</p>` : ''));
  }
  function chercher() {
    const t = q('#sp-q').value.trim();
    if (!t) return q('#sp-q').focus();
    if (C.lireUnCode(o.donnees(), t)) return finir(() => recu(t));
    const l = candidats(t);
    if (l.length === 1) return finir(() => prendre(l[0]));
    if (l.length > 1) { trouver(t); q('.sp-trouves').querySelector('button').focus(); return; }
    finir(() => recu(t));
  }
  // Un article choisi par son nom : son code s'il en a un (la même lecture), sinon l'article lui-même.
  const prendre = it => (it.code && (C.articleParCode(o.donnees(), it.code) || {}).id === it.id ? recu(it.code) : e.mode.fiche ? montrer(o.direArticle(it)) : appliquer(() => e.mode.prendre(it), ''));
  function finir(suite) {
    // Tapé sans appareil photo (refusé, absent) : le panneau s'ouvre, sur ce qu'on vient de donner.
    fermerTaper(true);
    if (e.etat !== 'visee') { e.vue.classList.remove('sans-photo'); e.vue.classList.add('au-clavier'); e.etat = 'visee'; e.vue.dataset.etat = 'visee'; plein(sansImage()); }
    suite(); suspendre();
  }
  function fermerTaper(sansRien) {
    const s = q('.sp-saisie');
    if (!s) return;
    s.remove(); e.saisit = null; e.vue.classList.remove('tape'); auDessusDuClavier();
    if (!sansRien) { suspendre(); veiller(); const b = q('[data-sp-taper]:not([hidden])'); if (b) b.focus(); }
  }
  // Le clavier du téléphone couvre le bas de l'écran : ce qu'on tape, et son bouton, se posent dessus.
  function auDessusDuClavier() {
    if (!e) return;
    const v = window.visualViewport, haut = v && e.saisit != null ? Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)) : 0;
    e.vue.style.setProperty('--clavier', `${haut}px`);
  }

  // ── Ouvrir et fermer ──
  function toucher(ev) {
    const b = ev.target instanceof Element ? ev.target.closest('button') : null;
    if (!b || !e) { if (e && q('.sp-menu')) menuPlus(); return; }
    // L'article vient de changer : ce toucher visait celui d'avant.
    if (b.closest('.sp-bas') && !('spFermer' in b.dataset) && !('spGarder' in b.dataset) && performance.now() < e.sourd) return;
    const d = b.dataset;
    allumerLeSon(); veiller(); // le son demande un toucher, sur iPhone
    if ('spGarder' in d) return;
    if ('spFermer' in d) return fermer();
    // Le bouton part tout de suite : le panneau redit ce qu'on comptait, ou la fiche, et un second toucher ne tombe pas sur « Facturer ».
    if ('spOuvrir' in d) { e.sourd = performance.now() + SOURD; demarrer(); if (e.etat === 'visee') { panneau(); q('.sp-haut [data-sp-fermer]').focus(); } return; }
    if ('spLampe' in d) return eclairer(!e.lampe);
    if ('spTaper' in d) { const c = e.mode.champ; if (!e.mode.unSeul) return taper(); fermer(true); return c && c.focus(); }
    if ('spAnnuler' in d) return fermerTaper();
    if ('spChercher' in d) return chercher();
    if (d.spTrouve) { const it = e.trouves[Number(d.spTrouve)]; return finir(() => prendre(it)); }
    if ('spPlus' in d) return menuPlus();
    if ('spMaj' in d) { fermer(); return o.mettreAJour(); }
    if ('spGeste' in d) {
      const x = e, g = x.ligneEtat && x.ligneEtat.geste;
      if (!g) return;
      const remettre = x.mode.photo ? x.mode.photo() : null;
      g();
      // La page l'a fait sans rien dire (« Le remettre et l'ajouter ») : l'écran le montre, sinon on retouche, et chaque toucher en ajoute un.
      if (e === x && x.mode.lignes && !recouvert() && x.ligneEtat && x.ligneEtat.geste === g) { x.ligneEtat = null; relire(remettre); }
      return;
    }
    if (d.spPas) { const l = e.mode.lignes().find(x => x.cle === e.cle); if (l) { oublierLeCadre(); motDuCadre(); changer(Math.max(0, C.round3(l.q + Number(d.spPas)))); dessinerSuite(); } return; }
    if (d.spLigne != null) { const l = e.mode.lignes().find(x => String(x.cle) === d.spLigne); if (l) { e.cle = l.cle; e.ligneEtat = null; dessinerSuite(); } return; }
    if (d.spG) { const g = e.gestes.find(x => x[0] === d.spG) || (e.fiche && Object.values(e.fiche.gestes).find(x => x && x[0] === d.spG)); if (g) { const m = q('.sp-menu'); if (m) m.remove(); g[3](); } }
  }
  function ouvrir(mode) {
    if (e) fermer();
    const vue = document.createElement('div');
    vue.className = 'scanner-photo'; vue.id = 'scanner-photo';
    vue.setAttribute('role', 'dialog'); vue.setAttribute('aria-modal', 'true'); vue.setAttribute('aria-label', mode.titre);
    vue.innerHTML = `<video playsinline muted aria-hidden="true"></video>
      <div class="sp-haut"><button type="button" data-sp-fermer aria-label="${mode.lignes ? 'Terminer' : 'Fermer'}">${ic('croix', 18, 2.4)}</button><b>${h(mode.titre)}<small>${h(mode.sous || '')}</small></b><button type="button" data-sp-lampe hidden aria-pressed="false" aria-label="Lampe">${ic('lampe', 21)}</button></div>
      <div class="sp-cadre" aria-hidden="true"><span class="sp-signe"></span><span class="sp-gros"></span></div><div class="sp-mot"><span></span></div>
      <button type="button" class="sp-taper" data-sp-taper>${ic('clavier', 19)}Taper le code</button>
      <div class="sp-plein" hidden></div><div class="sp-voile"></div><div class="sp-bas"></div><div class="vh sp-dit" role="status" aria-live="polite"></div>`;
    e = { vue, mode, etat: '', recents: [], cle: null, ligneEtat: null, fiche: null, gestes: [], reste: [], sourd: 0, touche: false, saisit: null, doigt: false, lampe: false, dits: null, dessous: $('#modal-root').lastElementChild, retour: document.activeElement, ici: location.hash };
    const x = e, app = $('#app');
    if (app) app.inert = true;
    if (x.dessous) { x.dessous.inert = true; vue.classList.add('par-dessus'); }
    document.body.classList.add('scanner-ouvert');
    document.body.appendChild(vue);
    o.detourner(mode.fiche ? null : detour);
    vue.addEventListener('click', toucher);
    // Un doigt sur le panneau : on corrige, on fait défiler ; rien ne se compte pendant ce temps.
    const leve = () => { if (!x.doigt) return; clearTimeout(x.doigtDans); x.doigtDans = setTimeout(() => { x.doigt = false; suspendre(); }, REPRISE); };
    // Dès que la liste défile, le navigateur annule le pointeur (`pointercancel`) alors que le doigt est toujours posé : au doigt, c'est la fin du
    // toucher qui compte, à l'endroit touché (il a pu quitter la page entre-temps).
    const annule = ev => { if (ev.pointerType !== 'touch') leve(); };
    vue.addEventListener('pointerdown', ev => {
      if (!(ev.target instanceof Element) || !ev.target.closest('.sp-bas, .sp-saisie')) return;
      if (ev.target.closest('[data-sp-garder]')) x.tape = true;
      x.doigt = true; clearTimeout(x.doigtDans); suspendre();
      if (ev.pointerType === 'touch') for (const fin of ['touchend', 'touchcancel']) ev.target.addEventListener(fin, leve, { once: true });
    });
    const clavier = ev => {
      if (e !== x || recouvert()) return;
      if (ev.key === 'Escape') {
        // La case du nombre et celle du code ont leur propre Échap : il rend l'ancien nombre, ou ferme la feuille.
        if (x.saisit != null && ev.target instanceof HTMLInputElement) return;
        ev.preventDefault(); ev.stopPropagation(); if (q('.sp-menu')) menuPlus(); else fermer(); return;
      }
      if (ev.key !== 'Tab') return;
      const l = $$('button, input', vue).filter(b => !b.disabled && b.offsetParent !== null && (!q('.sp-saisie') || b.closest('.sp-saisie')));
      if (!l.length) return;
      const i = l.indexOf(document.activeElement), j = ev.shiftKey ? (i <= 0 ? l.length - 1 : i - 1) : (i < 0 || i === l.length - 1 ? 0 : i + 1);
      ev.preventDefault(); l[j].focus();
    };
    const cachee = () => { if (document.hidden) mettreEnPause('ailleurs'); };
    const partie = () => { if (location.hash !== x.ici) fermer(true); };
    // Une fenêtre par-dessus (créer l'article, un mouvement) : la lecture attend, puis l'écran relit ce qui a changé (la page fait son geste juste après).
    const fenetres = new MutationObserver(() => { if (e !== x) return; suspendre(); if (recouvert()) return; veiller(); setTimeout(() => { if (e === x && !recouvert()) relire(); }, 60); });
    fenetres.observe($('#modal-root'), { childList: true });
    const vv = window.visualViewport;
    // « Retour » sur Android ferme ce qui est devant, pas la page (`CloseWatcher` ; ailleurs, la page change et l'écran se ferme avec elle).
    const veillerRetour = () => {
      if (!window.CloseWatcher || e !== x) return;
      try { x.garde = new window.CloseWatcher(); } catch (_) { return; }
      x.garde.onclose = () => {
        if (e !== x) return;
        const fenetre = recouvert() && $('#modal-root').lastElementChild.querySelector('[data-close]');
        if (fenetre) fenetre.click(); else if (recouvert()) { /* une fenêtre qui attend une réponse la garde */ } else if (q('.sp-saisie')) fermerTaper(); else if (q('.sp-menu')) menuPlus(); else return fermer();
        veillerRetour();
      };
    };
    veillerRetour();
    window.addEventListener('pointerup', leve, true); window.addEventListener('pointercancel', annule, true);
    document.addEventListener('keydown', clavier, true); document.addEventListener('visibilitychange', cachee); window.addEventListener('hashchange', partie);
    if (vv) { vv.addEventListener('resize', auDessusDuClavier); vv.addEventListener('scroll', auDessusDuClavier); }
    x.detacher = () => {
      fenetres.disconnect(); clearTimeout(x.doigtDans); clearTimeout(motDans);
      if (x.garde) { x.garde.onclose = null; x.garde.destroy(); }
      window.removeEventListener('pointerup', leve, true); window.removeEventListener('pointercancel', annule, true);
      document.removeEventListener('keydown', clavier, true); document.removeEventListener('visibilitychange', cachee); window.removeEventListener('hashchange', partie);
      if (vv) { vv.removeEventListener('resize', auDessusDuClavier); vv.removeEventListener('scroll', auDessusDuClavier); }
    };
    x.lues = parCle(mode.lignes ? mode.lignes() : []);
    franciser(vue);
    let connu = '';
    try { connu = localStorage.getItem(VU) || ''; } catch (_) { /* on redit la première fois */ }
    if (!connu) return premiere();
    q('[data-sp-fermer]').focus();
    demarrer();
    if (e === x && x.etat === 'visee') panneau();
  }
  // Ce que la page dit pendant que l'écran est ouvert. Rend « vrai » quand il l'a pris.
  function detour(texte, geste, libelle, erreur) {
    if (!e || recouvert()) return false;
    const d = { texte, geste, libelle };
    if (e.dits) { e.dits.push(d); return true; }
    if (e.mode.unSeul) return false;
    e.ligneEtat = { non: !!erreur, texte, geste, libelle };
    if (e.etat === 'visee') dessinerSuite();
    return true;
  }
  function relire(remettre) {
    if (e.mode.unSeul) return;
    if (e.mode.fiche) { if (e.fiche && e.etat === 'visee' && e.fiche.genre !== 'ticket') { e.fiche = e.fiche.genre === 'article' ? o.direArticle(e.fiche.it) : o.dire(e.code); dessinerFiche(); } return; }
    const l = e.mode.lignes(), r = ecart(e.lues, l);
    e.lues = parCle(l);
    if (r && e.etat === 'visee') { montrerCle(r.cle); e.touche = true; e.ligneEtat = { texte: e.mode.mots.lu, geste: remettre && (() => defaire(remettre)), libelle: 'Annuler' }; }
    if (e.etat === 'visee') dessinerSuite();
  }
  function montrer(d) { if (!e || !e.mode.fiche) return; if (e.etat !== 'visee') { e.fiche = d; return; } e.fiche = d; e.sourd = performance.now() + SOURD; dessinerFiche(); }
  function fermer(sansRetour) {
    if (!e) return;
    const x = e;
    couper(); x.detacher();
    o.detourner(null);
    x.vue.remove(); e = null;
    document.body.classList.remove('scanner-ouvert');
    const app = $('#app'); if (app) app.inert = false;
    if (x.dessous) x.dessous.inert = false;
    if (x.mode.fini) x.mode.fini(x.touche);
    if (!sansRetour && x.retour && x.retour.isConnected) x.retour.focus();
  }
  return { ouvrir, fermer, montrer, lire: code => { if (e) recu(code); }, ouvert: () => !!e, surLaFiche: () => !!(e && e.mode.fiche) };
};
