// L'écran de la caisse, dans son module (1.390.369 ; docs/cadrage/17-rangement.md ; docs/leger.md, L20). Il vivait dans app-2.js
// et partait avec la première ouverture de tout le monde ; il se charge à la première ouverture de la Caisse, avec sa
// feuille (plateforme/caisse.css), et le service des écrans le garde pour le hors-ligne. L'application lui passe ses outils
// (`o`) ; `data` se relit à chaque dessin, et quand une fusion la remplace (`relire`).
window.SkanCaisse = function (o) {
  'use strict';
  // (1.390.396) Cet écran est plus neuf que la page restée ouverte pendant une mise en ligne : ses gestes appelleraient un moteur qui
  // ne les connaît pas, et rien ne bougerait. La page se recharge une fois, là où l'on allait ; déjà fait, elle le dit. (1.390.397) On regarde
  // la dernière fonction du moteur que cet écran appelle.
  if (typeof o.C.grosEcart !== 'function') {
    // Une saisie en cours (`onbeforeunload`, posé par le pont) ne se recharge pas dans le dos de la personne : la phrase, et on continue.
    let deja = !!window.onbeforeunload;
    try { deja = deja || sessionStorage.getItem('skanfact.version_caisse') === '1.390.397'; if (!deja) sessionStorage.setItem('skanfact.version_caisse', '1.390.397'); } catch (_) { deja = true; }
    if (!deja) { location.reload(); return new Proxy({}, { get: () => () => undefined }); }
    o.toast('Une version neuve de SkanFact est en ligne : recharge la page avant de continuer.', true);
  }
  const {
    C, company, clientName, bridge, toast, plainError, peutComptes, modal, lbl, field, h, refusComptes, $,
    formValues, refus, save, vers, pct, $$, closedBlock, licenceBlock, motifDuRole, info, render, pl, sPl,
    etatVide, catalogForm, peutEcrireDossier, articleNeuf, toastUndo, clientItems, accountForm, modeleCompte,
    quiCreeLesComptes, confirmDialog, dateFieldHtml, bindDateFields, nomClientPiece, caisseState, CAISSE_TABS, importerTableau
  } = o;
  let data = o.donnees();

  // (1.390.371) Un caissier ne lit pas les fiches des clients : « Le client » de sa caisse n'en montrait aucun. Le serveur lui
  // donne de quoi en choisir un et lui vendre à son prix ; qui lit les fiches garde les siennes.
  let clientsLus = null;
  const clientsCaches = () => (bridge.droitsDossier().cachees || []).includes('clients');
  function lireClients(encore) {
    if ((clientsLus && !encore) || !clientsCaches() || !bridge.clientsDeCaisse) return Promise.resolve();
    return bridge.clientsDeCaisse().then(r => { clientsLus = r; }, () => { /* sans réseau : la vente au comptoir reste */ });
  }
  // (1.390.386, S3 et S20 ; docs/caisse.md, « Une caisse ouverte suit le catalogue ») La caisse vendait sur la copie lue à
  // l'ouverture de la page : la ceinture passée à 27 DT se vendait encore 29,900, l'article créé au bureau était inconnu, la carte
  // restait bloquée après la création du compte bancaire. Elle relit ce qui a changé toutes les vingt secondes, à chaque nouvelle
  // vente et devant un code inconnu, et l'adopte sans se recharger. Une ligne déjà posée garde le prix que le client a vu
  // (`gele`, `C.figerLArticle` : ce qui a fait ce prix ; un autre client choisi reprend ses prix à lui), dans la vente en cours comme dans
  // celles qui attendent. Une fenêtre ouverte (une fiche en cours) attend sa fin.
  let caisseRafraichir = null, etatPerdu = false;
  async function suivreLeCatalogue(neuve) {
    if (!bridge.nouveautesDeCaisse) return null;
    const r = await bridge.nouveautesDeCaisse(neuve);
    // (1.390.386, S37) Le serveur répond de nouveau : « Sans réseau » s'en va seul. Quand c'est lui qui manquait, et pas le réseau du
    // poste, le navigateur ne signale rien, et l'écran attendait qu'on touche un bouton.
    if (etatPerdu) dessinerSession();
    if ($('#modal-root') && $('#modal-root').children.length) return r;
    let n = r.adopter();
    // Le ticket précédent s'enregistre encore : devant un code scanné, on l'attend (trois secondes au plus).
    for (let i = 0; neuve && n < 0 && i < 10; i++) { await new Promise(ok => { setTimeout(ok, 300); }); n = r.adopter(); }
    if (r.clients && clientsLus) await lireClients(true);
    // (1.390.423) Le propriétaire a changé, d'ailleurs, le magasin de cette caisse : ses tuiles disent le stock du nouveau.
    const k = r.magasin === undefined ? null : laCaisse(), autreMagasin = !!k && (k.depot || null) !== r.magasin;
    if (autreMagasin) k.depot = r.magasin;
    if (!(n > 0) && !r.clients && !autreMagasin) return r;
    if (caisseRafraichir) caisseRafraichir();
    return r;
  }
  const caisseAffichee = () => location.hash.startsWith('#/caisse') && !document.hidden && navigator.onLine;
  const suivre = () => { if (caisseAffichee()) suivreLeCatalogue().catch(() => { /* sans réseau, ou refusé : la caisse vend sur ce qu'elle a */ }); };
  setInterval(suivre, 20_000);
  document.addEventListener('visibilitychange', suivre);
  const avecClients = () => (clientsLus ? Object.assign({}, data, { clients: clientsLus.clients }) : data);
  const clientsIci = () => (clientsLus ? clientsLus.clients.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr')).map(c => ({ v: c.id, label: c.name, sub: c.phone || '', text: `${c.name} ${c.phone || ''}` })) : clientItems());
  // (1.390.378) Un téléphone se tape sans espaces, au comptoir : « 22333444 » trouve « 22 333 444 » et « +216 22 333 444 ».
  const clientCorrespond = (c, q) => { const t = c.text || c.label, n = q.replace(/[\s.()+-]/g, ''); return C.correspondRecherche(t, q) || (/^\d{4,}$/.test(n) && t.replace(/[\s.()+-]/g, '').includes(n.slice(-8))); };
  const nomDuClient = id => (clientsLus ? (clientsLus.clients.find(c => c.id === id) || {}).name || '—' : clientName(id));
  // (1.390.386, S23) Un ticket encaissé par quelqu'un d'autre, retrouvé par son numéro : il se lit et se rend comme les siens, mais il
  // n'entre ni dans ses tickets du jour ni dans ses totaux. Ses retours déjà faits viennent avec lui.
  const ailleurs = new Map();
  const dataDe = doc => { const a = ailleurs.get(doc.id); return a ? Object.assign({}, data, { documents: (data.documents || []).filter(d => !a.docs.some(x => x.id === d.id)).concat(a.docs) }) : data; };
  const nomDeLaPiece = d => (clientsLus && d.clientId ? nomDuClient(d.clientId) : nomClientPiece(d));

  // ---------- la caisse (10.15.0, H5 de l'étude Hesabi) ----------
  //
  // Vendre au comptoir en trois gestes : l'article (scanné par une douchette, cherché ou cliqué), le
  // paiement, le ticket. La douchette USB se comporte comme un clavier — elle tape le code puis
  // Entrée —, donc le champ du haut garde le curseur après chaque article : on scanne à la suite
  // sans toucher la souris. Le panier survit à un changement de page (on va vérifier un prix, on
  // revient), et il ne vit qu'en mémoire : un ticket n'existe qu'une fois encaissé.
  // (1.390.368) Le ticket en cours et les ventes en attente survivent à un rechargement de la page : gardés dans CET onglet
  // du navigateur, pour cette entreprise et ce jour, jamais au serveur ; l'onglet fermé, ils disparaissent.
  const cleVente = () => `skanfact.vente.${new URLSearchParams(location.search).get('e') || ''}`;
  function garderLaVente() {
    const s = caisseState;
    try {
      if (!s.panier.length && !s.echange && !(s.attente || []).length) sessionStorage.removeItem(cleVente());
      else sessionStorage.setItem(cleVente(), JSON.stringify({ jour: C.today(), panier: s.panier, remise: s.remise || '', clientId: s.clientId, verses: s.verses, echange: s.echange || null, recompenses: s.recompenses || 0, attente: s.attente || [] }));
    } catch (_) { /* sans mémoire d'onglet, la vente ne vit que dans la page */ }
  }
  // Ce qui fait UNE vente en cours : mise en attente, annulée ou reprise, elle bouge d'un bloc.
  const laVente = () => { const s = caisseState; return { panier: s.panier, remise: s.remise, clientId: s.clientId, verses: s.verses, echange: s.echange || null, recompenses: s.recompenses || 0 }; };
  // (1.390.390) Tout ce qui change de vente passe ici : une vente reprise, annulée ou neuve n'hérite jamais de l'accord d'une autre.
  const poserLaVente = v => { accordRemise = null; return Object.assign(caisseState, { panier: v.panier || [], remise: v.remise || '', clientId: v.clientId || '', verses: v.verses || [], echange: v.echange || null, recompenses: v.recompenses || 0 }); };
  const viderLaVente = () => poserLaVente({});
  // ── La fidélité (1.390.378) ── Les points du client de la vente, lus au serveur ; et la remise de la vente, récompenses
  // comprises : c'est ELLE que tous les calculs du ticket prennent.
  function lireFidelite(apres) {
    const s = caisseState, id = s.clientId;
    if (!id || !company().fideliteActive || !bridge.fideliteClient) { s.fid = null; return; }
    if (s.fid && s.fid.client === id) return;
    s.fid = { client: id };
    bridge.fideliteClient(id).then(r => { if (s.clientId === id) { s.fid = Object.assign({ client: id }, r); apres(); } }, () => { /* sans réseau : les points se gagnent quand même, ils ne se dépensent pas */ });
  }
  // Ce que la vente en cours prend vraiment : un article retiré, un autre client, et une récompense de trop s'en va.
  function recompense() {
    const s = caisseState, f = s.fid;
    if (!f || f.client !== s.clientId || !f.actif) return null;
    const n = Math.min(s.recompenses || 0, C.recompensesPossibles(s.panier, company(), s.remise, f));
    return n > 0 ? { points: n * f.seuil, valeur: C.round3(n * f.valeur), remise: s.remise } : null;
  }
  const remiseIci = () => { const r = recompense(); return r ? C.remiseAvecFidelite(caisseState.panier, company(), caisseState.remise, r.valeur) : caisseState.remise; };
  function reprendreLaVente() {
    const s = caisseState;
    if (s.relue) return;
    s.relue = true;
    try {
      const v = JSON.parse(sessionStorage.getItem(cleVente()) || 'null');
      if (!v || v.jour !== C.today() || s.panier.length) return;
      poserLaVente(v); s.attente = v.attente || [];
    } catch (_) { /* illisible : on repart d'un ticket vide */ }
  }
  // (1.390.392 ; docs/caisse.md, « La facture d'un ticket ») La facture faite sur ce ticket, d'ici ou d'un autre poste ; le ticket revu ou
  // réimprimé la nomme, sans rien changer à ce qu'il disait.
  const factureDe = doc => C.factureDuTicket(data, doc.id) || (ailleurs.get(doc.id) || {}).facture || null;
  const ticketEnHtml = doc => C.ticketHtml(doc, company(), { clientName: doc.clientId ? nomDuClient(doc.clientId) : '', exemple: C.estDemo(data), facture: factureDe(doc) });
  function facturer(doc) {
    const f = factureDe(doc);
    if (f) return o.factureDeTicket('montrer', f);
    return lireClients().then(() => o.factureDeTicket('ouvrir', doc, {
      dessinerResponsable, clients: clientsIci, voirLeTicket: () => ticketApercu(doc),
      ouvrirLaCaisse: () => { Object.assign(caisseState, { tab: 'vendre', ecran: 'vente' }); vers('#/caisse')(); },
      relire: d => data.documents.find(x => x.id === d.id) || d,
      tiroir: () => ouvrirLeTiroir({ siReglee: true }),
      // La page derrière montre la facture à la place du bouton ; l'argent du timbre, lui, est au serveur : la session se relit.
      apres: fa => { const a = ailleurs.get(doc.id); if (a) a.facture = fa; if (clientsLus) void lireClients(true); if ($('#cs-facture')) $('#cs-facture').textContent = 'Voir la facture'; void dessinerSession(); }
    }));
  }
  function imprimerTicketDe(doc) {
    const html = ticketEnHtml(doc);
    return Promise.resolve(bridge.imprimerTicket(html, company().caisseLargeur)).then(r => {
      if (r && !r.ok && !r.annule && r.raison) toast('L\'impression n\'a pas pu partir : ' + r.raison, true);
    }).catch(e => toast(plainError(e), true));
  }
  function ticketEnPdf(doc) {
    const html = ticketEnHtml(doc);
    return Promise.resolve(bridge.exportPdf(html, `${doc.number}.pdf`))
      .then(p => { if (p) toast('Ticket enregistré : ' + p); }).catch(e => toast(plainError(e), true));
  }
  // La caisse, créée d'ici : la page qui en a besoin est celle où on la crée (7.14.0). Le fond de
  // caisse est l'argent déjà dans le tiroir au premier jour — c'est de lui que partira le compte.
  function creerCaisse(done) {
    if (!peutComptes()) { toast(refusComptes(false), true); return; }
    // (1.390.386, S21) La carte et le chèque vont à la banque : sans compte bancaire, la première cliente qui sort sa carte est
    // refusée devant tout le monde. La caisse le demande en naissant ; laissé vide, il se crée plus tard.
    const sansBanque = !C.comptesDeCaisse(data).banque;
    modal(`<h2>Créer la caisse</h2>
      <p class="small">Les espèces encaissées au comptoir vont dans ce compte, pas à la banque : c'est ce qui permet à SkanFact de dire, le soir, combien le tiroir doit contenir.</p>
      <form id="ccf" class="grid-2">
        <label class="field span-2 obligatoire">${lbl('Nom', 'cs.nomCaisse')}<input type="text" name="name" value="Caisse"></label>
        ${field(lbl(`Fond de caisse au départ (${h(C.normCurrency(company().currency))})`, 'cs.fond'), 'opening', 0, 'number', 'step="0.001" min="0" class="num"')}
        ${sansBanque ? `<label class="field">${lbl('Ta banque (carte, chèques)', 'cs.banqueCaisse')}<input type="text" name="banque" value="${h((modeleCompte() || {}).bank || '')}" placeholder="BIAT, Attijari…" autocomplete="off"></label>` : ''}
      </form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Créer la caisse</button></div>`,
    (root, close) => {
      $('#ok', root).onclick = () => {
        const v = formValues($('#ccf', root));
        if (!String(v.name || '').trim()) return refus($('[name=name]', root), 'Donne un nom à ce compte.');
        const banque = String(v.banque || '').trim();
        const a = { id: C.uid(), name: v.name.trim(), kind: 'caisse', bank: '', rib: '', opening: Number(v.opening) || 0, openingDate: C.today(),
          isDefault: !data.accounts.length && !banque, statementBalance: '', notes: '' };
        data.accounts.push(a);
        if (banque) {
          const m = modeleCompte() || {};
          data.accounts.push(Object.assign({}, m, { id: C.uid(), name: banque, kind: 'banque', bank: banque, rib: m.bank === banque ? m.rib || '' : '', opening: 0, openingDate: C.today(), isDefault: !data.accounts.some(x => x.isDefault), statementBalance: '', notes: '' }));
        }
        save(true); close();
        toast(banque ? `Caisse et compte « ${banque} » créés. Le solde de ta banque se complète dans la Trésorerie.` : 'Caisse créée : les espèces y arrivent désormais.');
        if (done) done(a);
      };
    });
  }
  function ticketApercu(doc) {
    const reste = C.resteARendre(dataDe(doc), doc);
    const peutRendre = reste.some(r => r.reste > 0), facture = factureDe(doc);
    modal(`<h2>Ticket ${h(doc.number)}</h2>
      <iframe class="cs-apercu" title="Aperçu du ticket ${h(doc.number)}" sandbox></iframe>
      <div class="cs-tk-gestes">${facture || peutRendre ? `<button class="btn" id="tk-facture">${facture ? `Voir la facture ${h(facture.number)}` : 'Faire la facture…'}</button>` : ''}${peutRendre ? '<button class="btn" id="tk-rendre">Rendre un article…</button>' : ''}</div>
      <div class="modal-actions">
        <button class="btn" data-close>Fermer</button>
        <button class="btn" id="tk-pdf">Enregistrer en PDF</button>
        <button class="btn btn-primary" id="tk-print">Imprimer le ticket</button></div>`,
    (root, close) => {
      $('iframe', root).srcdoc = ticketEnHtml(doc);
      if ($('#tk-facture', root)) $('#tk-facture', root).onclick = () => { close(); void facturer(doc); };
      $('#tk-print', root).onclick = () => imprimerTicketDe(doc);
      $('#tk-pdf', root).onclick = () => ticketEnPdf(doc);
      if ($('#tk-rendre', root)) $('#tk-rendre', root).onclick = () => { close(); rendreForm(doc); };
    }, null, { garde: false });
  }
  // Rendre un article : on choisit quoi (jamais plus que ce qui reste à rendre), comment on rend
  // l'argent, et le montant se lit AVANT de valider (9.4.2).
  // (plateforme, brique 124) Qui approuve le retour : les responsables qui ont posé leur code de responsable.
  // `quoi` nomme le geste dans la phrase qui dit qu'aucun responsable n'a de code ; rend le nombre de responsables.
  // Un seul responsable : il est déjà choisi, on tape son code.
  async function dessinerResponsable(el, quoi = 'Un retour') {
    let liste;
    // (1.390.386, S27) Sans réseau, un code ne se vérifie pas : « Pas de réseau pour lire cette page » ne disait ni quoi ni que faire.
    try { liste = await bridge.responsables(); } catch (e) { el.innerHTML = `<p class="small warn-text" id="rd-sans-reseau" style="grid-column:1/-1">${e && e.horsLigne ? `Sans réseau, le code d'un responsable ne se vérifie pas : ${h(quoi.charAt(0).toLowerCase() + quoi.slice(1))} attend le retour du réseau.` : h(plainError(e))}</p>`; return 0; }
    el.innerHTML = liste.length
      ? `<label class="field">${lbl('Responsable présent', 'cs.responsable')}<select id="rd-resp">${liste.length > 1 ? '<option value="">Choisis…</option>' : ''}${liste.map(x => `<option value="${h(x.id)}">${h(x.nom)}</option>`).join('')}</select></label>
        <label class="field">Son code de responsable<input type="password" inputmode="numeric" maxlength="4" autocomplete="off" class="num" id="rd-code"></label>`
      : `<p class="small warn-text" id="rd-sans-responsable" style="grid-column:1/-1">${h(quoi)} se fait avec le code d'un responsable présent, et aucun n'a encore posé le sien : le propriétaire ou un administrateur le pose depuis la page Caisse, avec « Mon code de responsable… ».</p>`;
    return liste.length;
  }
  // (plateforme, brique 125) Demander le code d'un responsable présent avant un geste ; `ok` reçoit { utilisateur, code, nom }.
  // (1.390.386, S25) Le serveur vérifie le code ici : faux, la fenêtre reste et le dit (elle se fermait, et il fallait revalider).
  // L'accord d'une remise se garde le temps d'UNE vente (`poserLaVente`), en mémoire seulement, jamais dans une vente en attente ; le
  // ticket l'envoie, et le serveur le revérifie.
  let accordRemise = null;
  function demanderResponsable(titre, texte, ok) {
    modal(`<h2>${h(titre)}</h2><p>${h(texte)}</p><div class="grid-2 mt" id="rd-responsable"></div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="rs-ok" disabled>Approuver</button></div>`,
      (root, close) => {
        // « Approuver » attend la liste ; sans responsable qui a posé son code, il reste gris et la phrase dit pourquoi.
        // Sinon le curseur attend dans la case du code : le responsable n'a qu'à taper.
        void dessinerResponsable($('#rd-responsable', root), 'Une remise au-delà de celle permise sans code').then(n => {
          $('#rs-ok', root).disabled = !n;
          if (n) $('#rd-code', root).focus();
        });
        $('[data-close]', root).onclick = close;
        root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'rd-code') { e.preventDefault(); $('#rs-ok', root).click(); } });
        $('#rs-ok', root).onclick = async () => {
          const qui = $('#rd-resp', root), code = $('#rd-code', root), b = $('#rs-ok', root);
          if (!qui.value) return refus(qui, 'Choisis le responsable présent : c\'est lui qui tape son code.');
          if (!/^[0-9]{4}$/.test(code.value)) return refus(code, 'Le code de responsable a 4 chiffres.');
          b.disabled = true;
          try { await bridge.accordDeCaisse({ utilisateur: qui.value, code: code.value }); } catch (e) { b.disabled = false; code.value = ''; refus(code, plainError(e)); return; }
          const nom = qui.selectedOptions[0] ? qui.selectedOptions[0].textContent : '';
          close();
          ok({ utilisateur: qui.value, code: code.value, nom });
        };
      });
  }
  // ── Le bon d'achat (1.390.375) ──
  // Son code-barres (EAN-8) : la douchette le lit au paiement ; sous les barres, les chiffres, pour le taper.
  function barresEan8(code) {
    const G = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const chiffres = [...String(code)].map(Number), inverse = x => x.replace(/./g, c => (c === '0' ? '1' : '0'));
    const bits = '101' + chiffres.slice(0, 4).map(n => G[n]).join('') + '01010' + chiffres.slice(4).map(n => inverse(G[n])).join('') + '101';
    return `<svg viewBox="0 0 ${bits.length + 14} 30" width="100%" height="60" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Code-barres ${h(code)}">${[...bits].map((b, i) => (b === '1' ? `<rect x="${i + 7}" y="0" width="1" height="30"/>` : '')).join('')}</svg>`;
  }
  const codeLisible = c => `${String(c).slice(0, 4)} ${String(c).slice(4)}`;
  function bonHtml(b) {
    const co = company(), largeur = Number(co.caisseLargeur) === 58 ? 58 : 80, m = v => C.money(Number(v), co.currency);
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bon d'achat ${h(b.code)}</title><style>
      @page { size: ${largeur}mm auto; margin: 0; } html, body { margin: 0; background: #fff; color: #000; }
      body { width: ${largeur}mm; padding: 4mm 3.5mm 6mm; font: 12px/1.45 "Helvetica Neue", Arial, sans-serif; box-sizing: border-box; text-align: center; }
      .co { font-weight: 700; font-size: 14px; } hr { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; } .m { font-size: 24px; font-weight: 800; } .n { font-size: 16px; font-weight: 700; letter-spacing: 2px; }
    </style></head><body>${C.estDemo(data) ? '<div><b>EXEMPLE — pas un vrai bon</b></div>' : ''}<div class="co">${h(co.name || '')}</div>${co.phone ? `<div>Tél. ${h(co.phone)}</div>` : ''}<hr>
      <div class="n">BON D'ACHAT</div><div class="m">${m(b.reste)}</div><div>Avoir ${h(b.avoir)}, du ${h(new Date(b.le).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' }))}</div><hr>
      ${barresEan8(b.code)}<div class="n">${h(codeLisible(b.code))}</div><hr><div>À présenter à la caisse, en une ou plusieurs fois. À garder comme de l'argent : perdu, il ne se remplace pas tout seul.</div></body></html>`;
  }
  function montrerLeBon(b, neuf) {
    const cur = company().currency;
    modal(`<h2>${neuf ? 'Le bon d\'achat du client' : 'Bon d\'achat'}</h2><div class="ct-bon" id="cs-bon-donne"><b>${C.money(Number(b.reste), cur)}</b><div class="ct-bon-barres">${barresEan8(b.code)}</div><span>${h(codeLisible(b.code))}</span></div>
      <p class="small">${neuf ? 'Imprime-le et donne-le au client' : 'Le client l\'a perdu ? Imprime-le de nouveau : c\'est le même bon, il ne sert pas deux fois'}. À sa prochaine visite, touche « Bon d'achat » au paiement et scanne-le, ou tape ses huit chiffres.</p>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn btn-primary" id="bn-imprimer">Imprimer le bon</button></div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        $('#bn-imprimer', root).onclick = () => Promise.resolve(bridge.imprimerTicket(bonHtml(b), company().caisseLargeur)).then(r => {
          if (r && !r.ok && !r.annule && r.raison) toast('L\'impression n\'a pas pu partir : ' + r.raison, true);
        }).catch(e => toast(plainError(e), true));
      }, null, { garde: false });
  }
  // Ce que l'entreprise doit encore en marchandise : les bons à dépenser, et en réimprimer un que le client a perdu.
  async function lesBons() {
    let r;
    try { r = await bridge.bonsDeCaisse(); } catch (e) { toast(plainError(e), true); return; }
    const cur = company().currency;
    modal(`<h2>Les bons d'achat</h2>${r.nombre ? `<p class="small" id="cs-bons-total">${h(pl(r.nombre, 'bon'))} à dépenser : <b>${C.money(Number(r.total), cur)}</b> de marchandise due aux clients.</p>
      <div class="scroll-x"><table class="list compact" id="cs-bons"><thead><tr><th>Numéro</th><th>Donné le</th><th>Avoir</th><th class="r">Valeur</th><th class="r">Reste</th><th></th></tr></thead><tbody>
      ${r.bons.map((b, i) => `<tr><td class="nw">${h(codeLisible(b.code))}</td><td class="nw">${h(new Date(b.le).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' }))}</td><td class="nw">${h(b.avoir)}</td><td class="r nw">${C.money(Number(b.montant), cur)}</td><td class="r nw"><b>${C.money(Number(b.reste), cur)}</b></td><td class="r"><button type="button" class="btn btn-sm" data-bon="${i}">Voir</button></td></tr>`).join('')}
      </tbody></table></div>${r.nombre > r.bons.length ? `<p class="small muted">Les ${r.bons.length} plus récents.</p>` : ''}` : '<p class="small muted">Aucun bon à dépenser. Un bon se donne depuis « Rendre un article » : dans « Rendu en », choisis « Bon d\'achat ».</p>'}
      <div class="modal-actions"><button class="btn btn-primary" data-close>Fermer</button></div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        $$('[data-bon]', root).forEach(b => { b.onclick = () => { close(); montrerLeBon(r.bons[Number(b.dataset.bon)], false); }; });
      }, null, { garde: false });
  }
  // (1.390.423) D'où une caisse sort sa marchandise : un des dépôts de la page Stock, un camion compris.
  const choixDuMagasin = depot => `<label class="field">${lbl('Elle vend le stock de', 'cs.magasin')}<select name="depot">${C.depotsDe(data).map(d => `<option value="${h(d.id)}" ${d.id === (depot || C.DEPOT_PRINCIPAL) ? 'selected' : ''}>${h(d.nom)}</option>`).join('')}</select></label>`;
  // Son nom, et son magasin quand il y en a plusieurs.
  function modifierLaCaisse(k, apres) {
    const magasins = plusieursMagasins(), avant = k.depot || C.DEPOT_PRINCIPAL;
    modal(`<h2>${magasins ? 'Modifier' : 'Renommer'} « ${h(k.nom)} »</h2><label class="field">Son nom<input type="text" id="cs-nouveau-nom" maxlength="60" value="${h(k.nom)}"></label>
      ${magasins ? `${choixDuMagasin(k.depot)}<p class="small muted" id="cs-magasin-suite" aria-live="polite"></p>` : ''}<p class="small warn-text" role="alert" id="cs-nom-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="cs-nom-ok">${magasins ? 'Enregistrer' : 'Renommer'}</button></div>`, (r2, fermer) => {
      const choix = $('[name=depot]', r2);
      $('[data-close]', r2).onclick = fermer;
      if (choix) choix.onchange = () => { $('#cs-magasin-suite', r2).textContent = choix.value === avant ? '' : `À partir du prochain ticket. Ce qu'elle a déjà vendu reste sorti de « ${C.nomDepot(data, avant)} » : compte une fois les deux magasins (Stock, Inventaire) pour repartir juste.`; };
      $('#cs-nom-ok', r2).onclick = async () => {
        const nom = $('#cs-nouveau-nom', r2).value.trim(), change = { ...(nom !== k.nom ? { nom } : {}), ...(choix && choix.value !== avant ? { depot: choix.value } : {}) };
        if (!Object.keys(change).length) { fermer(); return; }
        try {
          await bridge.changerCaisse(k.id, change);
          fermer(); if (change.depot) toast(`« ${nom} » vend le stock de « ${C.nomDepot(data, choix.value)} ».`); await apres();
        } catch (e) { $('#cs-nom-refus', r2).textContent = plainError(e); }
      };
    });
  }
  // Les caisses de l'entreprise, pour le propriétaire et l'administrateur : ce que fait chacune, en ajouter, renommer, retirer.
  async function gererLesCaisses() {
    let r;
    try { r = await bridge.lesCaisses(); } catch (e) { toast(plainError(e), true); return; }
    const etat = k => { const x = lesCaisses().find(y => y.id === k.id) || {}; return x.session ? `Ouverte sur « ${h(x.session.appareil)} » par ${h(x.session.qui)}` : x.dernierZ ? `Fermée, ${h(argentCaisse(x.dernierZ.compte))} comptés au dernier Z` : 'Fermée'; };
    const n = r.caisses.length, comprises = r.offre ? r.offre.comprises : null, enPlus = comprises != null && n >= comprises;
    const prix = r.prixParAn ? `${C.money(Number(r.prixParAn), 'DT').replace(/,000(?=\D|$)/, '')} hors taxes par an` : '';
    const offre = r.offre ? { essentiel: 'Essentiel', complet: 'Complet' }[r.offre.nom] || r.offre.nom : '';
    const magasins = plusieursMagasins();
    modal(`<h2>Les caisses</h2><p class="small">Une par comptoir. Chacune a son tiroir, sa série de tickets et ses Z ; un seul appareil la tient à la fois.</p>
      <div class="ct-attentes" id="cs-les-caisses">${r.caisses.map((k, i) => `<div class="ct-attente"><span><b>${h(k.nom)}</b><br><small>${etat(k)} · tickets ${h(k.prefixe)}-…${magasins ? ` · vend le stock de « ${h(C.nomDepot(data, k.depot))} »` : ''}</small></span>
        <button type="button" class="btn" data-renommer="${i}">${magasins ? 'Modifier' : 'Renommer'}</button>${n > 1 && !(lesCaisses().find(y => y.id === k.id) || {}).session ? `<button type="button" class="btn" data-retirer="${i}">Retirer</button>` : ''}</div>`).join('')}</div>
      <form id="cs-ajout" class="mt"><label class="field">${lbl('Ajouter une caisse', 'cs.caisses')}<input type="text" name="nom" maxlength="60" placeholder="Comptoir 2, Terrasse, Étage…" autocomplete="off"></label>${magasins ? choixDuMagasin('') : ''}</form>
      <p class="small ${enPlus ? 'warn-text' : 'muted'}" id="cs-caisse-prix">${comprises == null ? 'L\'offre Essentiel comprend une caisse, Complet en comprend deux ; chacune au-delà s\'ajoute à l\'abonnement' + (prix ? `, ${prix}.` : '.')
        : enPlus ? `Ton offre ${h(offre)} comprend ${h(pl(comprises, 'caisse'))} : la suivante s'ajoute à ton abonnement${prix ? `, ${prix}` : ''}, sur ta prochaine facture.`
          : `Ton offre ${h(offre)} comprend ${h(pl(comprises, 'caisse'))} ; la suivante ne coûte rien de plus.`}</p>
      <p class="small warn-text" role="alert" id="cs-caisse-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn btn-primary" id="cs-ajouter">Ajouter la caisse</button></div>`,
      (root, close) => {
        const refuse = e => { $('#cs-caisse-refus', root).textContent = typeof e === 'string' ? e : plainError(e); };
        const relire = async () => { close(); vers('#/caisse')(); await gererLesCaisses(); };
        $('[data-close]', root).onclick = close;
        const ajouterUne = async () => {
          const nom = $('[name=nom]', root).value.trim(), b = $('#cs-ajouter', root);
          if (!nom) { refuse('Donne un nom à la caisse : c\'est lui que le caissier choisira en ouvrant.'); $('[name=nom]', root).focus(); return; }
          b.disabled = true;
          try { await bridge.ajouterCaisse(nom, magasins ? $('[name=depot]', root).value : undefined); toast(`Caisse « ${nom} » ajoutée : ouvre-la depuis l'appareil de son comptoir.`); await relire(); } catch (e) { b.disabled = false; refuse(e); }
        };
        $('#cs-ajouter', root).onclick = ajouterUne;
        $('#cs-ajout', root).onsubmit = e => { e.preventDefault(); void ajouterUne(); };
        $$('[data-renommer]', root).forEach(b => { b.onclick = () => modifierLaCaisse(r.caisses[Number(b.dataset.renommer)], relire); });
        $$('[data-retirer]', root).forEach(b => { b.onclick = async () => {
          const k = r.caisses[Number(b.dataset.retirer)];
          if (!await confirmDialog(`« ${k.nom} » ne s'ouvrira plus. Ses tickets, ses Z et son compte dans la Trésorerie restent ; s'il lui reste de l'argent, verse-le dans une autre caisse ou à la banque.`, 'Retirer la caisse', true, { titre: `Retirer « ${k.nom} » ?` })) return;
          try { await bridge.changerCaisse(k.id, { retirer: true }); toast(`Caisse « ${k.nom} » retirée.`); await relire(); } catch (e) { refuse(e); }
        }; });
      }, null, { garde: false });
  }
  async function rendreParLeServeur(doc, r, root, close, echanger) {
    const b = $('#ok', root), be = $('#rd-echanger', root);
    let responsable;
    if ($('#rd-responsable', root)) {
      const qui = $('#rd-resp', root), code = $('#rd-code', root);
      if (!qui) return refus($('[data-rd]', root), 'Un retour se fait avec le code d\'un responsable présent : aucun n\'a encore posé le sien.');
      if (!qui.value) return refus(qui, 'Choisis le responsable présent : c\'est lui qui tape son code.');
      if (!/^[0-9]{4}$/.test(code.value)) return refus(code, 'Le code de responsable a 4 chiffres.');
      responsable = { utilisateur: qui.value, code: code.value };
    }
    b.disabled = true; if (be) be.disabled = true;
    try {
      const x = await bridge.rendreTicket(doc, Object.assign({}, r.avoir, { number: '' }), r.paiement, r.montant, responsable, r.argent > 0 && !r.paiement);
      data.documents.push(x.avoir);
      const i = data.documents.findIndex(d => d.id === doc.id), autre = ailleurs.get(doc.id);
      if (autre) autre.docs[0] = x.ticket; else if (i >= 0) data.documents[i] = x.ticket;
      close();
      // (1.390.392) Le ticket a sa facture : l'avoir la cite, et le client repart avec, imprimé et signé.
      const facturee = factureDe(doc);
      const donnerLAvoir = suite => { if (facturee) void o.factureDeTicket('montrer', x.avoir, `${r.argent && !x.bon && !echanger ? `${C.money(r.argent, company().currency)} à rendre au client. ` : ''}Cet avoir cite la facture ${facturee.number} : donne-le au client${suite || '.'}`); };
      if (echanger) {
        const s = caisseState;
        // La vente en cours laisse sa place : elle attend, comme avec « pause ».
        if (s.panier.length || s.echange) s.attente = (s.attente || []).concat([Object.assign(laVente(), { le: Date.now() })]);
        viderLaVente();
        Object.assign(s, { tab: 'vendre', ecran: 'vente', famille: 'tout', q: '', clientId: doc.clientId || '', echange: { avoir: x.numero, montant: r.argent } });
        garderLaVente();
        toast(`Avoir ${x.numero} : l'article est repris. Choisis ce que le client prend à la place.`);
        vers('#/caisse')(); donnerLAvoir(', puis choisis ce qu\'il prend à la place.');
        return;
      }
      if (x.bon) { vers('#/caisse')(); donnerLAvoir(' avec son bon.'); montrerLeBon({ code: x.bon.code, reste: x.bon.montant, montant: x.bon.montant, avoir: x.numero, le: Date.now() }, true); return; }
      // Des espèces à rendre : le tiroir électrique s'ouvre, comme à une vente.
      if (r.paiement && r.paiement.method === 'especes') ouvrirLeTiroir({ siReglee: true });
      toast(r.argent ? `Avoir ${x.numero} : ${C.money(r.argent, company().currency)} rendus.` : `Avoir ${x.numero} : ${C.money(r.montant, company().currency)} de moins sur son compte.`);
      vers('#/caisse')(); donnerLAvoir();
    } catch (e) {
      b.disabled = false; if (be) be.disabled = false;
      if ($('#rd-code', root)) $('#rd-code', root).value = '';
      refus($('#rd-code', root) || $('[data-rd]', root), plainError(e));
    }
  }
  function rendreForm(doc) {
    const reste = C.resteARendre(dataDe(doc), doc).filter(r => r.reste > 0);
    const cur = company().currency;
    // Un ticket payé en plusieurs fois se rend d'abord en espèces s'il en a eu, sinon par son premier paiement.
    const modeOrig = C.enEspeces(doc) ? 'especes' : C.paiementsDuTicket(doc)[0].mode === 'bon' ? 'bon' : C.MODES_CAISSE.some(m => m[0] === C.paiementsDuTicket(doc)[0].mode) ? C.paiementsDuTicket(doc)[0].mode : 'especes';
    // (1.390.374) L'échange finit au comptoir, par une vente : il faut la caisse ouverte sur cet appareil, et son tiroir.
    let tape = () => false;
    const echangePossible = !!(caisseEtat && caisseEtat.session && caisseEtat.session.ici && C.comptesDeCaisse(data).especes);
    modal(`<h2>Rendre sur le ticket ${h(doc.number)}</h2>
      <p class="small muted">Un avoir est établi sur le ticket, l'article revient au stock, et l'argent rendu sort du compte du mode choisi.</p>
      ${factureDe(doc) ? `<p class="small" id="rd-facture">Ce ticket a sa facture ${h(factureDe(doc).number)} : l'avoir la citera. Donne-le au client avec son argent.</p>` : ''}
      <table class="list compact" id="rd-t"><thead><tr><th>Article</th><th class="r">Vendu</th><th class="r">Déjà rendu</th><th class="r" style="width:110px">À rendre</th></tr></thead><tbody>
        ${reste.map(r => `<tr><td>${h(r.label)}</td><td class="r">${pct(r.vendu)}</td><td class="r">${pct(r.rendu)}</td>
          <td class="r"><input type="number" class="num" data-rd="${r.i}" min="0" max="${r.reste}" step="1" value="0" aria-label="Quantité rendue : ${h(r.label)}"></td></tr>`).join('')}
      </tbody></table>
      <form id="rdf" class="grid-2 mt">
        <label class="field">${lbl('Rendu en', 'cs.modeRendu')}<select name="mode">${C.MODES_CAISSE.concat(bridge.bonDeCaisse ? [['bon', 'Bon d\'achat']] : []).map(([k, l]) => `<option value="${k}" ${k === modeOrig ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field">${lbl('Motif', 'cs.motif')}<input type="text" name="motif" placeholder="Article défectueux, échange…"></label>
      </form>
      ${!bridge.droitsDossier().responsable ? '<div class="grid-2 mt" id="rd-responsable"></div>' : ''}
      <p class="annonce-stable" id="rd-annonce"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>${echangePossible ? `<button class="btn" id="rd-echanger" disabled aria-describedby="rd-annonce">Échanger contre autre chose</button>` : ''}<button class="btn btn-primary" id="ok" disabled style="min-width:14em;justify-content:center">Rembourser</button></div>`,
    (root, close) => {
      const qtes = () => { const o = {}; $$('[data-rd]', root).forEach(i => { o[i.dataset.rd] = Math.min(Number(i.max) || 0, Math.max(0, Number(i.value) || 0)); }); return o; };
      const annonce = () => {
        const q = qtes();
        const lignes = reste.filter(r => q[r.i] > 0).map(r => ({ ...doc.lines[r.i], qty: q[r.i] }));
        // (1.390.371) Un ticket encore dû : l'avoir diminue d'abord sa dette, seul le reste se rend. Le calcul est celui de l'avoir.
        const { net, argent } = C.montantDuRetour(dataDe(doc), company(), doc, lignes), enBon = $('[name=mode]', root).value === 'bon';
        $('#rd-annonce', root).innerHTML = lignes.length
          ? `${net - argent > 0.0005 ? `Son compte diminue de <b>${C.money(C.round3(net - argent), cur)}</b>. ` : ''}${argent && enBon ? `Le client repart avec un bon d'achat de <b>${C.money(argent, cur)}</b> : rien ne sort du tiroir.` : argent || net - argent < 0.0005 ? `À rendre au client : <b>${C.money(argent, cur)}</b>.` : 'Rien à rendre : il ne l\'avait pas encore payé.'}`
          : '<span class="muted">Indique la quantité rendue sur la ligne de l\'article.</span>';
        // Rien de choisi : le bouton s'éteint (9.4.5) et l'annonce dit pourquoi ; sa largeur est
        // réservée, sinon le montant qui s'y écrit pousse « Annuler » sous le curseur (H-E1).
        $('#ok', root).textContent = !lignes.length ? 'Rembourser' : argent ? (enBon ? `Donner un bon de ${C.money(argent, cur)}` : `Rembourser ${C.money(argent, cur)}`) : 'Reprendre l\'article';
        $('#ok', root).disabled = !lignes.length;
        if ($('#rd-echanger', root)) $('#rd-echanger', root).disabled = !argent;
      };
      root.addEventListener('input', annonce); annonce();
      if ($('#rd-responsable', root)) dessinerResponsable($('#rd-responsable', root));
      const rendre = echanger => {
        const v = formValues($('#rdf', root));
        // L'échange passe par les espèces : l'argent de l'avoir revient aussitôt au ticket suivant, le tiroir ne bouge pas.
        if (echanger) { v.mode = 'especes'; v.motif = v.motif || 'Échange'; }
        if (closedBlock(C.today(), 'Ce remboursement')) return;
        if (licenceBlock('Émettre un avoir sur un ticket', 'caisse')) return;
        // (1.357.7) Quand le serveur numérote l'avoir, le numéro que le moteur prend sur ce poste se REND, comme pour un ticket
        // (`encaisser`) : gardé, le compteur d'avoirs bougé partait au prochain enregistrement — le comptage du tiroir avant le Z
        // (1.357.6) — et le serveur le refusait (« SkanFact a déjà donné AVO-2026-001 »), le Z restait sous la question.
        const compteurs = JSON.stringify(data.counters || {});
        const r = C.remboursementDeTicket(dataDe(doc), company(), doc, qtes(), { mode: v.mode, motif: v.motif });
        data.counters = JSON.parse(compteurs);
        // Le refus montre la case qui le règle : le mode quand c'est le compte qui manque, sinon la quantité.
        if (!r.ok) return refus(C.compteDuMode(data, v.mode) ? $('[data-rd]', root) : $('[name=mode]', root), motifDuRole(r.motif));
        // (plateforme, brique 124) Le serveur numérote l'avoir et rend l'argent : le numéro pris sur ce poste ne sert pas.
        void rendreParLeServeur(doc, r, root, close, echanger);
      };
      $('#ok', root).onclick = () => rendre(false);
      if ($('#rd-echanger', root)) $('#rd-echanger', root).onclick = () => rendre(true);
      // (1.390.386) Les cases du responsable arrivent après l'ouverture : la fenêtre les prenait pour une saisie, et « Annuler »
      // demandait s'il fallait perdre ce qu'on n'avait pas tapé.
      tape = () => $$('[data-rd]', root).some(i => Number(i.value) > 0) || $$('[name=motif], #rd-code', root).some(i => i.value.trim() !== '');
    }, null, { garde: () => tape() });
  }

  // (plateforme, brique 116) La session de caisse, telle que le serveur l'a dite la dernière fois.
  let caisseEtat = null;
  // (05/10/2026) La caisse tactile : l'écran de vente, redessiné quand la session lue au serveur change ce qu'il montre.
  let caisseRedessiner = null;
  // L'écran tourné vers le client (plateforme/ecran-client.html) : une seconde fenêtre du poste, sur l'écran du client,
  // qui montre le ticket en cours, ce qu'il paie et sa monnaie. Elle ne lit rien au serveur : la caisse lui dit ce qu'elle
  // montre par un canal du navigateur, sur ce poste seulement.
  let canalClient = null, pourLeClient = null;
  function ecranClient(etat, extra) {
    if (typeof BroadcastChannel === 'undefined') return;
    const s = caisseState, cur = company().currency;
    const t = C.totauxDuPanier(s.panier, company(), { recu: '', remise: remiseIci() });
    pourLeClient = Object.assign({ etat, societe: company().name || '', pied: company().caissePied || '',
      lignes: s.panier.map((l, i) => ({ nom: l.label, qte: pct(l.qty), total: C.money((t.lines[i] || {}).ttc || 0, cur) })),
      remise: t.discount ? `− ${C.money(t.remiseTtc, cur)}` : '', total: C.money(t.netToPay, cur) }, extra || {});
    try {
      if (!canalClient) {
        canalClient = new BroadcastChannel(`skanfact-ecran-client:${new URLSearchParams(location.search).get('e') || ''}`);
        // L'écran du client qui s'ouvre demande ce que la caisse montre.
        canalClient.onmessage = m => { if (m.data && m.data.demande && pourLeClient) canalClient.postMessage(pourLeClient); };
      }
      canalClient.postMessage(pourLeClient);
    } catch (_) { /* sans canal, pas d'écran du client */ }
  }
  function ouvrirEcranClient() {
    const w = window.open(`../plateforme/ecran-client.html?e=${encodeURIComponent(new URLSearchParams(location.search).get('e') || '')}`, 'skanfact-ecran-client', 'popup,width=1024,height=600');
    if (!w) toast('Le navigateur a bloqué la fenêtre de l\'écran du client : autorise les fenêtres de SkanFact, puis réessaie.', true);
    else toast('L\'écran du client est ouvert : glisse sa fenêtre sur l\'écran tourné vers le client, et mets-la en plein écran (F11).');
  }
  // La douchette tape comme un clavier : à la caisse, une frappe qui n'arrive dans aucun champ (le doigt vient de toucher
  // une tuile, ou l'écran montre encore la monnaie de la vente d'avant) va au champ du haut — on scanne sans viser.
  document.addEventListener('keydown', e => {
    if (!document.body.classList.contains('mode-caisse') || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], .modal-bg')) return;
    if ($('#modal-root') && $('#modal-root').children.length) return;
    if ($('#cs-rendu-ecran') && $('#cs-nouvelle')) $('#cs-nouvelle').click();
    if ($('#cs-scan')) $('#cs-scan').focus();
    // (1.390.386, S28) Au paiement, un chiffre va au montant reçu : après un bouton touché, « 10 » ne s'écrivait nulle part, et la
    // vente passait sans dire la monnaie à rendre.
    else if ($('#cs-recu') && /[\d.,]/.test(e.key)) {
      $('#cs-recu').focus();
      // (1.390.391) Un billet touché, puis un montant tapé : la frappe le remplace, comme sur le pavé (90, puis 100, donnait 90100).
      if (caisseState.recuNeuf) $('#cs-recu').select();
    }
  }, true);
  // (1.390.391) Au paiement, une douchette tape dans le montant reçu : le code entier s'y écrivait, et son Entrée encaissait, avec
  // « reçu 6 194 100 900 032 DT ». Ses touches arrivent plus vite que d'une main : la dernière rafale se garde, lettres comprises.
  const rafale = { a: 0, texte: '' };
  document.addEventListener('keydown', e => {
    if (!$('#cs-recu') || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    rafale.texte = e.timeStamp - rafale.a < 50 ? rafale.texte + e.key : e.key;
    rafale.a = e.timeStamp;
  }, true);
  // Le code que le champ vient de recevoir ; vide, c'est un montant. Huit chiffres sans virgule n'en sont jamais un au comptoir.
  const codeAuPaiement = (tape, a) => {
    const r = a - rafale.a < 200 ? rafale.texte.trim() : '', champ = String(tape || '').replace(/\s/g, '');
    if (r.length >= 4 && /\d/.test(r) && /[^\d.,\s]/.test(r)) return r;
    return /^\d{8,}$/.test(champ) ? (/^\d{8,14}$/.test(r) ? r : champ) : '';
  };
  // (1.390.386, S27) Un bon d'achat se vérifie au serveur : sans réseau, son bouton s'éteint au lieu de refuser après les huit chiffres.
  const accorderLeBon = () => {
    const b = $('#cs-bon'), sans = !navigator.onLine;
    if (!b || b.disabled === sans) return;
    b.disabled = sans; b.textContent = sans ? 'Bon d\'achat (réseau)' : 'Bon d\'achat…';
    b.title = sans ? 'Sans réseau, un bon d\'achat ne se vérifie pas : il se prend au retour du réseau.' : '';
  };
  ['online', 'offline'].forEach(x => window.addEventListener(x, accorderLeBon));
  const argentCaisse = v => C.money(Number(v), caisseEtat && caisseEtat.devise !== 'TND' ? caisseEtat.devise : 'DT');
  const heureCaisse = x => new Date(x).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  // Ce qui empêche d'encaisser du côté de la session (la même règle que le serveur) ; vide si rien.
  function motifSession() {
    if (!caisseEtat) return '';
    if (!caisseEtat.session) return 'La caisse est fermée : ouvre-la avec ton fond de caisse.';
    if (!caisseEtat.session.ici) return `La caisse est ouverte sur un autre appareil (« ${caisseEtat.session.appareil} ») : une caisse n'est tenue que par un appareil à la fois.`;
    return '';
  }
  // (1.390.376) Les caisses de l'entreprise. Avec une seule, rien ne se nomme ; avec plusieurs, ce poste travaille sur celle
  // qu'il tient, sinon celle qu'il a choisie, sinon la sienne d'hier, sinon la première libre.
  const lesCaisses = () => (caisseEtat && caisseEtat.caisses) || [];
  const plusieurs = () => lesCaisses().length > 1;
  const laCaisse = () => {
    const l = lesCaisses(), ss = caisseEtat && caisseEtat.session;
    return (ss && l.find(k => k.id === ss.caisse)) || l.find(k => k.id === caisseState.caisseChoisie && !k.session) || l.find(k => k.mienne && !k.session) || l.find(k => !k.session) || l[0];
  };
  // (1.390.423 ; docs/caisse.md, « La caisse vend depuis son magasin ») Le dépôt de la caisse de ce poste : ses tickets en sortent la
  // marchandise, ses tuiles en disent le stock. Sans réseau, celui que le poste a gardé.
  const magasinIci = () => (caisseEtat ? (laCaisse() || {}).depot : (bridge.caisseSansReseau && bridge.caisseSansReseau() || {}).depot) || C.DEPOT_PRINCIPAL;
  const plusieursMagasins = () => C.depotsDe(data).length > 1;
  const stockIci = a => C.stockAuComptoir(data, a, magasinIci());
  const ailleursEnMots = st => st.ailleurs.map(x => `${x.nom} : ${pct(x.qty)}`).join(' · ');
  function choisirLaCaisse() {
    const k = laCaisse();
    C.tenirLaCaisse(k ? k.compte : '');
    if (plusieurs() && k) caisseEtat.dernierZ = k.dernierZ;
  }
  async function dessinerSession() {
    try {
      const lu = await bridge.caisse();
      // (1.390.391) Ce que SkanFact garde pour les tiroirs fermés ne se demande que pour la carte d'ouverture : il additionne toute
      // l'histoire de l'entreprise, et la page relit son état à chaque geste.
      if (!(lu.session && lu.session.ici) && bridge.droitsDossier().caisse && (!(lu.caisses || []).length || lu.caisses.some(k => !k.session))) {
        const g = await bridge.gardeDesTiroirs();
        lu.garde = g.garde;
        lu.caisses.forEach(k => { k.garde = (g.caisses.find(x => x.id === k.id) || {}).garde; });
      }
      caisseEtat = lu; etatPerdu = false;
    } catch (e) {
      etatPerdu = !!(e && e.horsLigne);
      // (brique 120) Sans réseau, le poste qui tient la caisse encaisse quand même : il le dit, avec le prochain numéro.
      const hl = e && e.horsLigne ? bridge.caisseSansReseau() : null;
      if ($('#cs-session')) $('#cs-session').innerHTML = hl
        ? `<div class="banner info lock-banner" id="cs-hors-ligne"><span><b>Sans réseau.</b> Cette caisse encaisse quand même : ses tickets se numérotent sur ce poste (le prochain : ${h(hl.prochain)}), se gardent chiffrés, et partiront au serveur, dans l'ordre, au retour du réseau. ${info('cs.horsLigne')}</span></div>`
        : `<div class="banner warn"><span>${h(plainError(e))}</span></div>`;
      if ($('#cs-etat')) $('#cs-etat').innerHTML = hl ? '<span class="ct-puce hors-ligne">Sans réseau : la caisse encaisse sur ce poste</span>' : '';
      return;
    }
    choisirLaCaisse();
    const el = $('#cs-session');
    if (!el) return;
    const ss = caisseEtat.session;
    // (05/10/2026) L'état de la caisse se lit dans la barre du haut ; fermée ou tenue ailleurs, l'écran de vente le dit en
    // grand, et l'ouvre.
    $('#cs-etat').innerHTML = !ss ? `<span class="ct-puce fermee" id="cs-puce">${plusieurs() ? 'Aucune caisse ouverte ici' : 'Caisse fermée'}</span>`
      : !ss.ici ? `<span class="ct-puce ailleurs" id="cs-puce">Ouverte sur « ${h(ss.appareil)} »</span>`
      : `<span class="ct-puce ouverte" id="cs-ouverte" title="Ouverte par ${h(ss.qui)} le ${h(heureCaisse(ss.ouverteLe))}. Fond de caisse : les espèces du tiroir à l'ouverture"><span class="ct-puce-texte"><span class="ct-puce-nom">${plusieurs() ? `${h((laCaisse() || {}).nom)}, ouverte` : 'Ouverte'}</span><span class="ct-puce-qui"> par ${h(ss.qui)} le ${h(heureCaisse(ss.ouverteLe))}</span><span class="ct-puce-fond"> · fond ${h(argentCaisse(ss.fond))}</span></span></span>`;
    el.innerHTML = '';
    // (brique 123) Qui est au poste, et les gestes de la session (fermer, son code…).
    gestesCaisse();
    // (brique 120) Les alertes de caisse, pour le propriétaire et l'administrateur : ce que le serveur a constaté sur les
    // tickets d'un poste, sans rien corriger.
    if ((caisseEtat.alertes || []).length) el.insertAdjacentHTML('beforeend', alertesCaisse(caisseEtat.alertes));
    if ((caisseEtat.fonds || []).length) { el.insertAdjacentHTML('beforeend', avisDesFonds(caisseEtat.fonds)); $$('[data-fond]', el).forEach(b => { b.onclick = () => direLeFond(caisseEtat.fonds[Number(b.dataset.fond)]); }); }
    // (brique 122) Le bilan dessiné avant la réponse redit le tiroir selon la session lue.
    if ($('#cs-tiroir') && dernierBilan) $('#cs-tiroir').innerHTML = sousTiroir(dernierBilan.b, dernierBilan.cur);
    // L'écran de vente suit l'état lu (la page a pu se dessiner avant la réponse).
    if (caisseRedessiner) caisseRedessiner();
  }
  // (brique 122) Le tiroir se compte sans voir ce qu'il devrait contenir (le Z, brique 116) : tant que la session du jour
  // est ouverte, ni la page ni le bilan imprimé ne le disent ; après le Z du jour, la page redit ses chiffres (ceux du
  // serveur : le fond plus les espèces de la session). Un autre jour, ou sans point de contact : comme la v10.
  const caisseDuJour = jour => !!(jour === C.today() && (caisseEtat || (bridge.caisseSansReseau())));
  const jourTunis = x => new Date(x).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
  let dernierBilan = null, zLus = { jour: '', z: null }, zARelire = false;
  // Un Z d'avant la deuxième caisse ne nomme pas la sienne : c'est la première.
  const nomDuZ = z => z.caisse || (plusieurs() ? (lesCaisses()[0] || {}).nom : '') || '';
  function sousTiroir(b, cur) {
    dernierBilan = { b, cur };
    if (caisseDuJour(b.jour)) {
      // (1.390.386, S18) Plusieurs caisses : chacune son tiroir, nommé ; celles qui sont ouvertes se comptent encore. Un caissier
      // n'a l'attendu que des Z qu'il lit (le serveur ne le donne pas) : il ne se devine pas, il manque.
      if (caisseEtat && plusieurs()) {
        return lesCaisses().map(k => (k.session ? `« ${h(k.nom)} » est ouverte : son tiroir se compte à la fermeture (Z).`
          : k.dernierZ && k.dernierZ.attendu != null && jourTunis(k.dernierZ.fermeeLe) === b.jour ? `Au Z de « ${h(k.nom)} », le tiroir devait contenir <b>${h(argentCaisse(k.dernierZ.attendu))}</b> ; compté : ${h(argentCaisse(k.dernierZ.compte))}.` : '')).filter(Boolean).join('<br>') || 'Aucun Z aujourd\'hui sur tes caisses.';
      }
      // Sans réseau, le poste qui tient la caisse : sa session est ouverte.
      if (!caisseEtat || caisseEtat.session) return 'Le tiroir se compte à la fermeture (Z), sans voir ce qu\'il devrait contenir.';
      const z = caisseEtat.dernierZ;
      if (z && jourTunis(z.fermeeLe) === b.jour) return z.attendu == null ? `Au Z, le tiroir comptait <b>${h(argentCaisse(z.compte))}</b>.` : `Au Z, le tiroir devait contenir <b>${h(argentCaisse(z.attendu))}</b> ; compté : ${h(argentCaisse(z.compte))}.`;
    }
    // (1.390.399, S18) Un autre jour : ce que SES Z disent, un par un. La page lisait le compte de la première caisse, au compté, sous « doit
    // contenir », et oubliait les autres.
    if (b.jour !== C.today() && bridge.zDuJour) {
      // (1.390.399) Relus à chaque entrée dans l'onglet (une caisse restée ouverte la nuit se ferme ce matin, à la date d'hier) ; la réponse d'avant
      // reste à l'écran pendant la lecture.
      if (zLus.jour !== b.jour || zARelire) {
        zARelire = false;
        const lus = zLus = { jour: b.jour, z: zLus.jour === b.jour ? zLus.z : null };
        bridge.zDuJour(b.jour).then(z => { lus.z = z; lus.lu = true; }, e => { lus.refus = e || {}; }).then(() => { if (zLus === lus && $('#cs-tiroir') && dernierBilan) $('#cs-tiroir').innerHTML = sousTiroir(dernierBilan.b, dernierBilan.cur); });
      }
      if (!zLus.z || (zLus.refus && !zLus.z.length)) return !zLus.refus ? 'Lecture des Z de ce jour…' : zLus.refus.horsLigne ? 'Les Z de ce jour se lisent au serveur : ils reviennent avec le réseau.' : 'Les Z de ce jour n\'ont pas pu être lus : rouvre cet onglet pour les relire.';
      const encore = z => zLus.z.filter(x => nomDuZ(x) === nomDuZ(z)).length > 1 ? `, ${h(heureCaisse(z.fermeeLe))}` : '';
      if (zLus.z.length) return zLus.z.map(z => `Au Z${nomDuZ(z) ? ` de « ${h(nomDuZ(z))} »` : ''}${encore(z)}, le tiroir devait contenir <b>${h(argentCaisse(z.attendu))}</b> ; compté : ${h(argentCaisse(z.compte))}.`).join('<br>');
      // Le serveur ne donne les Z des autres qu'à un responsable : on ne dit pas « aucun » à qui n'en lit que les siens. Qui ne tient pas de
      // caisse (la comptable de l'entreprise) garde le solde de ce soir-là.
      const d = bridge.droitsDossier();
      if (d.caisse && !d.responsable) return 'Tu n\'as fermé aucune caisse ce jour-là.';
      return b.tiroir != null ? `${d.responsable ? 'Aucun Z ce jour-là. ' : ''}Le soir, la Trésorerie comptait <b>${C.money(b.tiroir, cur)}</b> dans la caisse, fond compris.` : 'aucun compte de caisse';
    }
    // (1.390.40, issue 7 COLLAB-29) « Le tiroir doit contenir 0,000 DT ce soir, fond de caisse compris » : il doit être vide.
    if (b.tiroir != null && Math.abs(Number(b.tiroir) || 0) < 0.0005) return 'Le tiroir doit être vide ce soir';
    return b.tiroir != null ? `Le tiroir doit contenir <b>${C.money(b.tiroir, cur)}</b> ce soir, fond de caisse compris` : 'aucun compte de caisse';
  }
  // (1.390.386, S6 ; docs/caisse.md, S3) Le caissier compte son tiroir sans voir ce qu'il devrait contenir. La phrase se taisait, mais
  // « Espèces du jour », le bilan imprimé et le relevé donnaient les chiffres qui la font : pendant SA session, aucun total du jour.
  // Tant que l'état n'est pas lu, ou sans réseau, on les tait aussi. Qui lit la caisse sans la tenir (le comptable, l'associé) garde tout.
  const aLAveugle = jour => { const d = bridge.droitsDossier(); return jour === C.today() && !!d.caisse && !d.responsable && !(caisseEtat && !caisseEtat.session); };
  // (1.390.399, S18) Un jour passé s'imprime comme il se lit : ses Z ; sans aucun Z, le solde de ce soir-là ; pas encore lus, rien du tiroir.
  const bilanAImprimer = b => {
    if (b.jour === C.today() || !bridge.zDuJour) return caisseDuJour(b.jour) ? Object.assign({}, b, { tiroir: null }) : b;
    const z = (zLus.jour === b.jour && zLus.lu && zLus.z) || null, d = bridge.droitsDossier();
    if (z && !z.length && (d.responsable || !d.caisse)) return b;
    return Object.assign({}, b, { tiroir: null }, z && z.length ? { z: z.map(x => Object.assign({}, x, { caisse: nomDuZ(x) })) } : {});
  };
  window.addEventListener('online', () => { if (zLus.refus) { zLus = { jour: '', z: null }; if ($('#cs-tiroir') && dernierBilan) $('#cs-tiroir').innerHTML = sousTiroir(dernierBilan.b, dernierBilan.cur); } });
  // (brique 120) Les tickets gardés sans réseau sont partis : la page Caisse redit l'état de sa session.
  window.addEventListener('skanfact-tickets-remis', () => { if ($('#cs-session')) dessinerSession(); });
  const PHRASES_ALERTE = {
    numero: a => `Le ticket imprimé ${h(a.numeroPoste)} est enregistré sous le numéro ${h(a.numeroSerie)} : les deux numéros diffèrent.`,
    chaine: a => `Le ticket ${h(a.numeroSerie)} ne suit pas le ticket précédent de cette caisse : la chaîne des tickets est cassée (un ticket manque ou a été remplacé).`,
    empreinte: a => `Le ticket ${h(a.numeroSerie)} ne correspond pas à ce que le poste avait scellé : il a pu être modifié entre la vente et son envoi.`,
    apres_fermeture: a => `Le ticket ${h(a.numeroSerie)} est arrivé après le Z de sa session : ce Z ne le compte pas.`,
    remise: a => `Le ticket ${h(a.numeroSerie)} a été remisé de ${h((a.detail || {}).taux || '?')} % sans réseau, au-delà du plafond de la caisse (${h((a.detail || {}).plafond || '0')} %), sans le code d'un responsable.`,
  };
  function alertesCaisse(alertes) {
    return `<div class="banner warn" id="cs-alertes"><span><b>${alertes.length > 1 ? `${alertes.length} alertes de caisse` : 'Une alerte de caisse'}.</b> SkanFact n'a rien corrigé : chaque ticket est enregistré tel qu'il est arrivé. ${info('cs.alertes')}
      <ul class="cs-alertes">${alertes.map(a => `<li>${(PHRASES_ALERTE[a.nature] || (() => h(a.nature)))(a)} <span class="muted">(${h(heureCaisse(a.le))})</span></li>`).join('')}</ul></span></div>`;
  }
  // (1.390.386, S2 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie ») D'où peut venir l'argent qui entre dans
  // ce tiroir à l'ouverture, ou aller celui qui n'y est plus : le gérant, un autre compte, une autre caisse, un manque.
  function originesDuFond(entree, tiroir) {
    const comptes = (data.accounts || []).filter(a => a.id !== tiroir && !a.archived), caisses = comptes.filter(a => a.kind === 'caisse'), banques = comptes.filter(a => a.kind !== 'caisse');
    return entree
      ? [['apport', 'apportés par le gérant'], ...banques.map(a => [`compte:${a.id}`, `retirés de « ${a.name} »`]), ...caisses.map(a => [`compte:${a.id}`, `pris à la caisse « ${a.name} »`])]
      : [...banques.map(a => [`compte:${a.id}`, `versés à « ${a.name} »`]), ...caisses.map(a => [`compte:${a.id}`, `passés à la caisse « ${a.name} »`]), ['retrait', 'pris par le gérant'], ['manque', 'un manque : sortis sans être notés']];
  }
  // Les ouvertures dont personne n'a encore dit l'argent : au responsable, avec le geste. L'avis part quand le mouvement est dit.
  function avisDesFonds(fonds) {
    const phrase = f => `${f.qui === caisseEtat.moi ? 'Tu as' : `${h(f.qui)} a`} ouvert ${plusieurs() ? `« ${h(f.caisse)} »` : 'la caisse'} avec <b>${h(argentCaisse(f.montant))} de ${f.entree ? 'plus' : 'moins'}</b> que ce que SkanFact gardait (${h(heureCaisse(f.le))}).`;
    return `<div class="banner info" id="cs-fonds"><ul class="cs-fonds">${fonds.map((f, i) => `<li>${phrase(f)} <button type="button" class="btn btn-sm" data-fond="${i}">${f.entree ? 'Dire d\'où ils viennent' : 'Dire où ils sont allés'}</button></li>`).join('')}</ul></div>`;
  }
  function direLeFond(f) {
    // (1.390.391) La réponse change le mouvement du jour de l'ouverture : dans une période clôturée, la Trésorerie le refuse, ici aussi.
    if (closedBlock(f.date, 'Ce mouvement')) return;
    const nom = id => ((data.accounts || []).find(a => a.id === id) || {}).name || '';
    // Déjà noté dans la Trésorerie (la recette portée à la banque hier soir, tapée ce matin) : ce mouvement-là, pas un second.
    const deja = f.deja.map(d => [`deja:${d.cle}`, `déjà notés le ${C.fmtDate(d.date)} : ${d.nature === 'virement' ? `${f.entree ? 'virement depuis' : 'versement à'} « ${nom(d.autre)} »` : d.nature === 'apport' ? 'apport du gérant' : 'retrait du gérant'}`]);
    // (1.390.397, essai S40) 1 210 tapés pour 1 120 : la réponse qui manquait. Le Z a trouvé l'inverse : elle vient en premier.
    const malTape = f.malTape ? [['mal-tape', `mal tapés à l\'ouverture : le tiroir ${Number(f.garde) ? `contenait ${argentCaisse(f.garde)}` : 'était vide'}`]] : [], origines = originesDuFond(f.entree, f.compte);
    const rapproche = f.ecartZ ? C.fondSansDouteMalTape({ fondEcart: f.entree ? f.montant : -Number(f.montant), ecart: f.ecartZ }) : null;
    modal(`<h2>${f.entree ? 'D\'où viennent' : 'Où sont allés'} ces ${h(argentCaisse(f.montant))} ?</h2>
      <p class="small">${f.qui === caisseEtat.moi ? 'Tu as' : `${h(f.qui)} a`} ouvert ${plusieurs() ? `« ${h(f.caisse)} »` : 'la caisse'} le ${h(heureCaisse(f.le))} avec ${h(argentCaisse(f.montant))} de ${f.entree ? 'plus' : 'moins'} que ce que SkanFact gardait. Ils sont dans la Trésorerie, sans contrepartie : ta réponse complète ce même mouvement. ${info('cs.fondOuverture')}</p>
      ${f.ecartZ ? `<p class="small" id="cs-fond-au-z"><b>Le Z a trouvé ${h(argentCaisse(Math.abs(Number(f.ecartZ))))} de ${Number(f.ecartZ) < 0 ? 'moins' : 'plus'} que prévu dans le tiroir${rapproche ? '</b> : le fond a sans doute été mal tapé.' : '.</b>'}</p>` : ''}
      <label class="field">Ces ${h(argentCaisse(f.montant))} ont été<select id="cs-fond-dit"><option value="">Choisis…</option>${[...(f.ecartZ ? malTape : []), ...deja, ...origines, ...(f.ecartZ ? [] : malTape)].map(([k, l]) => `<option value="${h(k)}">${h(l)}</option>`).join('')}</select></label>
      <p class="cs-motif" role="alert" id="cs-fond-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Plus tard</button><button class="btn btn-primary" id="cs-fond-ok">Enregistrer</button></div>`,
    (root, close) => {
      $('[data-close]', root).onclick = close;
      $('#cs-fond-dit', root).onchange = () => { $('#cs-fond-refus', root).textContent = ''; };
      $('#cs-fond-ok', root).onclick = async () => {
        const v = $('#cs-fond-dit', root).value, b = $('#cs-fond-ok', root);
        if (!v) { $('#cs-fond-refus', root).textContent = f.entree ? 'Choisis d\'où vient cet argent.' : 'Choisis où cet argent est allé.'; $('#cs-fond-dit', root).focus(); return; }
        b.disabled = true;
        try { await bridge.direLeFond(f.session, v); } catch (e) { b.disabled = false; $('#cs-fond-refus', root).textContent = plainError(e); return; }
        close(); toast(v !== 'mal-tape' ? 'Noté dans la Trésorerie.' : f.ecartZ ? 'Noté : la Trésorerie et la comptabilité ne comptent plus cet écart. Le Z garde ses chiffres.' : `Fond corrigé : ${argentCaisse(f.garde)}. Le Z le dira.`); dessinerSession();
      };
    });
  }
  // (brique 123) Changer de caissier : sur l'appareil de la caisse, le suivant choisit son nom et tape son code de caisse ;
  // la caisse reste ouverte sur ce poste, et les tickets suivants portent son nom. Chaque caissier pose son code lui-même.
  // (05/10/2026) Qui est au poste se lit dans la barre du haut (sur le poste de la caisse, toucher son nom passe la main) ;
  // les gestes plus rares — fermer la caisse, son code, l'écran du client, quitter la caisse — sont dans le menu « ⋯ ».
  const initialeDe = nom => (String(nom || '').trim()[0] || '?').toUpperCase();
  function gestesCaisse() {
    if (!$('#cs-menu')) return;
    const d = bridge.droitsDossier();
    const e = caisseEtat || {};
    const ss = e.session;
    $('#cs-gestes').innerHTML = e.posteDeCaisse
      ? `<button type="button" class="ct-bouton ct-caissier" id="cs-relais" aria-label="${h(e.moi || 'Le caissier')} est au poste : changer de caissier"><span class="ct-avatar" aria-hidden="true">${h(initialeDe(e.moi))}</span><span id="cs-moi">${h(e.moi || 'Changer de caissier')}</span><span aria-hidden="true" class="ct-chevron">⌄</span></button>`
      : e.moi ? `<span class="ct-caissier"><span class="ct-avatar" aria-hidden="true">${h(initialeDe(e.moi))}</span><span id="cs-moi">${h(e.moi)}</span></span>` : '';
    $('#cs-menu').innerHTML = [
      ss && (ss.ici || fermerDIci()) ? `<button type="button" role="menuitem" id="cs-fermer">${ss.ici ? 'Fermer la caisse (Z)…' : 'Fermer d\'ici la caisse de cet appareil (Z)…'}</button>` : '',
      ss && ss.ici ? '<button type="button" role="menuitem" id="cs-tiroir-argent">Argent mis ou pris dans le tiroir…</button>' : '',
      ss && ss.ici ? '<button type="button" role="menuitem" id="cs-fond-corriger">Corriger le fond de caisse…</button>' : '',
      // Sans l'application de bureau, aucun bouton n'ouvre un tiroir : il s'ouvre à la clé, et rien ne se propose.
      ss && ss.ici && bridge.ouvrirTiroir ? '<button type="button" role="menuitem" id="cs-tiroir-ouvrir">Ouvrir le tiroir sans vente…</button>' : '',
      ss && ss.ici && bridge.compteClient ? '<button type="button" role="menuitem" id="cs-dette">Encaisser ce qu\'un client doit…</button>' : '',
      bridge.bonsDeCaisse && d.responsable ? '<button type="button" role="menuitem" id="cs-bons-menu">Les bons d\'achat…</button>' : '',
      bridge.lesCaisses && d.responsable ? '<button type="button" role="menuitem" id="cs-caisses-menu">Les caisses…</button>' : '',
      ss ? '<button type="button" role="menuitem" id="cs-x">Relevé en cours de journée (X)</button>' : '',
      e.posteDeCaisse ? '<button type="button" role="menuitem" id="cs-relais-menu">Changer de caissier…</button>' : '',
      d.caisse && !d.responsable ? '<button type="button" role="menuitem" id="cs-mon-code">Mon code de caisse…</button>' : '',
      d.responsable ? '<button type="button" role="menuitem" id="cs-code-responsable">Mon code de responsable…</button>' : '',
      typeof BroadcastChannel !== 'undefined' ? '<button type="button" role="menuitem" id="cs-ecran-client">Ouvrir l\'écran du client</button>' : '',
      '<hr>', '<button type="button" role="menuitem" id="cs-quitter">Quitter la caisse</button>'].filter(Boolean).join('');
    if ($('#cs-fermer')) $('#cs-fermer').onclick = fermerCaisse;
    if ($('#cs-tiroir-argent')) $('#cs-tiroir-argent').onclick = () => argentDuTiroir();
    if ($('#cs-fond-corriger')) $('#cs-fond-corriger').onclick = corrigerLeFond;
    if ($('#cs-tiroir-ouvrir')) $('#cs-tiroir-ouvrir').onclick = ouvrirSansVente;
    if ($('#cs-dette')) $('#cs-dette').onclick = encaisserUneDette;
    if ($('#cs-bons-menu')) $('#cs-bons-menu').onclick = lesBons;
    if ($('#cs-caisses-menu')) $('#cs-caisses-menu').onclick = gererLesCaisses;
    if ($('#cs-x')) $('#cs-x').onclick = async () => { try { montrerZ(await bridge.releveX()); } catch (e2) { toast(plainError(e2), true); } };
    if ($('#cs-relais')) $('#cs-relais').onclick = changerDeCaissier;
    if ($('#cs-relais-menu')) $('#cs-relais-menu').onclick = changerDeCaissier;
    // (Sans l'événement du clic, que la fenêtre lirait comme « responsable ».)
    if ($('#cs-mon-code')) $('#cs-mon-code').onclick = () => monCodeDeCaisse(false);
    if ($('#cs-code-responsable')) $('#cs-code-responsable').onclick = () => monCodeDeCaisse(true);
    if ($('#cs-ecran-client')) $('#cs-ecran-client').onclick = ouvrirEcranClient;
    $('#cs-quitter').onclick = () => { location.hash = '#/dashboard'; };
  }
  function fermerMenuCaisse() {
    const m = $('#cs-menu');
    if (!m || m.hidden) return;
    m.hidden = true;
    if ($('#cs-menu-bouton')) $('#cs-menu-bouton').setAttribute('aria-expanded', 'false');
  }
  // Un clic ailleurs referme le menu de la caisse.
  document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('.ct-menu')) fermerMenuCaisse(); });
  // (1.390.369 ; docs/caisse.md, « Le tiroir ») Ce qui entre et sort du tiroir hors d'une vente, noté au comptoir : le Z le
  // compte et dit qui l'a fait. Ce qui sort se fait avec le code d'un responsable présent, sauf pour un responsable lui-même.
  const GESTES_DU_TIROIR = [
    ['depense', 'Une dépense payée du tiroir', 'Le café, un taxi, des sacs'],
    ['banque', 'Des espèces versées à la banque', 'Le compte bancaire les reçoit'],
    ['retrait', 'Le patron prend des espèces', 'Pour lui, hors de l\'entreprise'],
    ['monnaie', 'De la monnaie apportée de la banque', 'Des pièces et petits billets'],
    ['apport', 'Le patron met des espèces', 'De sa poche, dans la caisse'],
  ];
  // (1.390.399, S39) Avec plusieurs caisses : le billet de 50 et la monnaie passent d'un tiroir à l'autre dans la journée. Noté d'un seul côté.
  const GESTES_ENTRE_CAISSES = [
    ['vers_caisse', 'Des espèces passées à une autre caisse', 'Son Z les compte aussi'],
    ['de_caisse', 'Des espèces reçues d\'une autre caisse', 'Elles sortent de son tiroir'],
  ];
  const entreCaisses = nature => ['vers_caisse', 'de_caisse'].includes(nature);
  const sortDuTiroir = nature => !['monnaie', 'apport', 'de_caisse'].includes(nature);
  // De l'argent sort d'un tiroir, celui-ci ou celui d'un collègue : un responsable présent l'accorde.
  const accordDuTiroir = nature => sortDuTiroir(nature) || nature === 'de_caisse';
  // Le code du responsable, s'il en faut un : l'accord lu, `false` si un champ manque (le refus est montré).
  function accordTape(root) {
    const el = $('#rd-responsable', root);
    if (!el || el.style.visibility === 'hidden') return undefined;
    const qui = $('#rd-resp', root), code = $('#rd-code', root);
    if (!qui) { refus(el, 'Aucun responsable n\'a encore posé son code : le propriétaire ou un administrateur le pose depuis la page Caisse.'); return false; }
    if (!qui.value) { refus(qui, 'Choisis le responsable présent : c\'est lui qui tape son code.'); return false; }
    if (!/^[0-9]{4}$/.test(code.value)) { refus(code, 'Le code de responsable a 4 chiffres.'); return false; }
    return { utilisateur: qui.value, code: code.value };
  }
  // (1.390.399) Huit chiffres et plus, sans virgule : une scannette a tapé dans la case (la règle du paiement, `codeAuPaiement`).
  const estUnCodeBarres = v => /^\d{8,}$/.test(String(v || '').replace(/\s/g, ''));
  const PAS_UN_MONTANT = 'C\'est un code-barres, pas un montant : tape la somme, comme 150 ou 150,500.';
  // (1.390.397, essai S40) Le fond tapé de travers à l'ouverture, corrigé la caisse ouverte. Le serveur dit s'il y faut un code : s'éloigner
  // de ce que SkanFact gardait ferait passer un manque du jour pour un manque d'hier.
  function corrigerLeFond() {
    const ss = caisseEtat.session;
    modal(`<h2>Corriger le fond de caisse</h2>
      <p>${ss.qui === caisseEtat.moi ? 'Tu as' : `${h(ss.qui)} a`} ouvert ${plusieurs() ? `« ${h((laCaisse() || {}).nom)} »` : 'la caisse'} avec <b>${h(argentCaisse(ss.fond))}</b>. Tape ce que le tiroir contenait vraiment à ce moment-là, sans les ventes ni l'argent mis ou pris depuis.</p>
      <label class="field">${lbl(`Fond à l'ouverture (${h(C.normCurrency(company().currency))})`, 'cs.fondCorriger')}<input type="text" inputmode="decimal" class="num" id="fc-fond" autocomplete="off"></label>
      <div class="grid-2 mt" id="rd-responsable"></div>
      <p class="small muted">Le Z gardera l'ancien montant, le nouveau, l'heure et ton nom.</p>
      <p class="small warn-text" role="alert" id="fc-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="fc-ok">Corriger le fond</button></div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        const corriger = async () => {
          const champ = $('#fc-fond', root), b = $('#fc-ok', root), dire = t => { $('#fc-refus', root).textContent = t; };
          if (!champ.value.trim()) return refus(champ, 'Tape ce que le tiroir contenait à l\'ouverture.');
          if (estUnCodeBarres(champ.value)) return refus(champ, PAS_UN_MONTANT);
          const responsable = $('#rd-responsable', root).children.length ? accordTape(root) : undefined;
          if (responsable === false) return;
          b.disabled = true; dire('');
          try {
            const r = await bridge.corrigerLeFond(champ.value.trim(), responsable);
            close(); toast(Number(r.fond) === Number(ss.fond) ? 'C\'est déjà le fond enregistré : rien n\'a changé.' : `Fond corrigé : ${argentCaisse(r.fond)}. Le Z le dira.`); dessinerSession();
          } catch (e) {
            b.disabled = false; dire(plainError(e));
            if (String((e && e.bouton) || '') === 'caisse.responsable') await dessinerResponsable($('#rd-responsable', root), 'Cette correction');
            if ($('#rd-code', root)) { $('#rd-code', root).value = ''; $('#rd-code', root).focus(); }
          }
        };
        $('#fc-ok', root).onclick = corriger;
        $('#fc-fond', root).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); void corriger(); } };
        $('#fc-fond', root).focus();
      });
  }
  function argentDuTiroir() {
    const seul = fermerDIci();
    const banques = (data.accounts || []).filter(a => a.kind !== 'caisse' && !a.archived);
    const id = crypto.randomUUID();
    const autres = lesCaisses().filter(k => k.id !== (laCaisse() || {}).id);
    modal(`<h2>Argent mis ou pris dans le tiroir</h2>
      <div class="ct-tiroir" role="radiogroup" aria-label="Ce qui s'est passé">
        ${[[true, 'Ça sort'], [false, 'Ça entre']].map(([sort, titre]) => `<div><span class="ct-sur">${titre}</span>${[...GESTES_DU_TIROIR, ...(autres.length ? GESTES_ENTRE_CAISSES : [])].filter(([n]) => sortDuTiroir(n) === sort).map(([n, l, aide]) =>
          `<label class="ct-tiroir-choix"><input type="radio" name="tr-nature" value="${n}"${n === 'depense' ? ' checked' : ''}><span><b>${l}</b><small>${aide}</small></span></label>`).join('')}</div>`).join('')}
      </div>
      <div class="grid-2 mt">
        <label class="field">${lbl(`Montant (${h(C.normCurrency(company().currency))})`, 'cs.tiroir')}<input type="text" inputmode="decimal" class="num" id="tr-montant" autocomplete="off"></label>
        <label class="field"><span id="tr-motif-nom">Ce qui a été payé</span><input type="text" id="tr-motif" maxlength="200" autocomplete="off" placeholder="Café et sucre"></label>
      </div>
      ${banques.length > 1 || autres.length ? `<div class="ct-tiroir-ou mt">
        ${banques.length > 1 ? `<label class="field" id="tr-banque-champ">Le compte bancaire<select id="tr-banque">${banques.map(a => `<option value="${h(a.id)}"${a.isDefault ? ' selected' : ''}>${h(a.name || 'Banque')}</option>`).join('')}</select></label>` : ''}
        ${autres.length ? `<label class="field" id="tr-caisse-champ">L'autre caisse<select id="tr-caisse">${autres.length > 1 ? '<option value="">— Choisir —</option>' : ''}${autres.map(k => `<option value="${h(k.id)}">${h(k.nom)}</option>`).join('')}</select></label>` : ''}</div>` : ''}
      ${seul ? '' : '<div class="grid-2 mt" id="rd-responsable"></div>'}
      <p class="small muted" id="tr-suite"></p>
      <p class="small warn-text" role="alert" id="tr-refus"></p>
      <div class="ct-tiroir-deja"><button class="btn btn-sm" id="tr-meme" hidden>C'est le même argent</button><button class="btn btn-sm" id="tr-encore" hidden>C'est un second passage : le noter</button></div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="tr-ok">Noter</button></div>`,
      (root, close) => {
        const nature = () => $('input[name="tr-nature"]:checked', root).value;
        // Le même argent (un des deux tiroirs l'a déjà compté), ou un second passage : selon le bouton que le serveur nomme.
        const proposer = bouton => { $('#tr-meme', root).hidden = bouton !== 'caisse.tiroir.meme'; $('#tr-encore', root).hidden = !/^caisse\.tiroir\.(meme|encore)$/.test(bouton); if (bouton) $('.ct-tiroir-deja', root).scrollIntoView({ block: 'nearest' }); };
        const accorder = () => {
          const n = nature();
          $('#tr-motif-nom', root).textContent = n === 'depense' ? 'Ce qui a été payé' : 'Un mot (facultatif)';
          $('#tr-motif', root).placeholder = n === 'depense' ? 'Café et sucre' : '';
          // La place reste : ce qui disparaît ne remonte rien sous le curseur.
          if ($('#tr-banque-champ', root)) $('#tr-banque-champ', root).style.visibility = n === 'banque' || n === 'monnaie' ? '' : 'hidden';
          if ($('#tr-caisse-champ', root)) $('#tr-caisse-champ', root).style.visibility = entreCaisses(n) ? '' : 'hidden';
          if ($('#rd-responsable', root)) $('#rd-responsable', root).style.visibility = accordDuTiroir(n) ? '' : 'hidden';
          const autre = entreCaisses(n) && autres.find(k => k.id === $('#tr-caisse', root).value);
          $('#tr-suite', root).textContent = n === 'depense' ? 'Garde le reçu : il se joint au mouvement, dans la Trésorerie.' : n === 'banque' || n === 'monnaie' ? 'La Trésorerie bouge des deux côtés : la caisse et la banque.'
            : entreCaisses(n) ? `Noté une seule fois, pour les deux caisses : ${autre ? `« ${autre.nom} »` : 'l\'autre'} n'a rien à taper.` : 'La Trésorerie le note au nom des associés.';
          proposer(''); $('#tr-refus', root).textContent = '';
        };
        $$('input[name="tr-nature"]', root).forEach(x => { x.onchange = accorder; });
        if ($('#tr-caisse', root)) $('#tr-caisse', root).onchange = accorder;
        $('[data-close]', root).onclick = close;
        if (!seul) void dessinerResponsable($('#rd-responsable', root), 'L\'argent qui sort du tiroir');
        // `encore` : l'autre caisse a déjà noté la même somme, et c'en est bien une seconde ; `meme` : l'argent qu'un comptage a déjà vu.
        const noter = async ({ encore, meme } = {}) => {
          const n = nature(), champ = $('#tr-montant', root), motif = $('#tr-motif', root);
          const montant = champ.value.trim();
          if (estUnCodeBarres(montant)) return refus(champ, PAS_UN_MONTANT);
          if (!(Number(montant.replace(/\s/g, '').replace(',', '.')) > 0)) return refus(champ, 'Écris le montant en chiffres, plus grand que zéro : par exemple 12,500.');
          if (n === 'depense' && !motif.value.trim()) return refus(motif, 'Dis ce que cette dépense a payé : le café, un taxi, des sacs.');
          if (entreCaisses(n) && !$('#tr-caisse', root).value) return refus($('#tr-caisse', root), n === 'vers_caisse' ? 'Choisis la caisse qui a reçu les espèces.' : 'Choisis la caisse d\'où viennent les espèces.');
          const responsable = accordDuTiroir(n) ? accordTape(root) : undefined;
          if (responsable === false) return;
          const b = $('#tr-ok', root); b.disabled = true; $('#tr-refus', root).textContent = ''; proposer('');
          try {
            await bridge.mouvementTiroir({ id, nature: n, montant, motif: motif.value.trim(), ...(entreCaisses(n) ? { caisse: $('#tr-caisse', root).value, ...(encore ? { encore } : {}), ...(meme ? { meme } : {}) } : {}), ...($('#tr-banque', root) && (n === 'banque' || n === 'monnaie') ? { banque: $('#tr-banque', root).value } : {}), ...(responsable ? { responsable } : {}) });
            close();
            // Rien ne bouge à cet instant : l'avis de l'ouverture qui attendait sa réponse s'en va.
            if (meme) { toast('C\'est noté : le même argent, compté une seule fois.'); dessinerSession(); return; }
            toast(`${sortDuTiroir(n) ? 'Sortie' : 'Entrée'} de ${C.money(Number(montant.replace(/\s/g, '').replace(',', '.')), company().currency)} notée : le Z la comptera.`);
            ouvrirLeTiroir({ siReglee: true });
          } catch (e) {
            const bouton = String((e && e.bouton) || ''), deja = /^caisse\.tiroir\./.test(bouton);
            b.disabled = false;
            if ($('#rd-code', root) && !deja) $('#rd-code', root).value = '';
            $('#tr-refus', root).textContent = plainError(e); proposer(bouton);
          }
        };
        $('#tr-ok', root).onclick = () => noter();
        $('#tr-encore', root).onclick = () => noter({ encore: true });
        $('#tr-meme', root).onclick = () => noter({ meme: true });
        $('#tr-montant', root).oninput = () => { proposer(''); };
        accorder();
        $('#tr-montant', root).focus();
      });
  }
  // (1.390.371 ; docs/caisse.md, « Sur le compte du client ») Le client revient payer ce qu'il doit : on le cherche, son compte
  // s'affiche, on encaisse tout ou une partie. Le serveur solde les pièces les plus anciennes d'abord.
  function encaisserUneDette() {
    const cur = company().currency;
    const id = crypto.randomUUID();
    let client = '', compte = null, mode = 'especes';
    modal(`<h2>Encaisser ce qu'un client doit</h2>
      <input type="search" id="dt-q" placeholder="Rechercher un client…" autocomplete="off" aria-label="Rechercher un client">
      <div id="dt-corps"></div>
      <p class="small warn-text" role="alert" id="dt-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="dt-ok" disabled>Encaisser</button></div>`,
      (root, close) => {
        const lu = () => Number(String(($('#dt-montant', root) || {}).value || '').replace(/\s/g, '').replace(',', '.'));
        const maj = () => {
          const n = lu(), trop = compte && n > Number(compte.du) + 0.0005;
          $('#dt-ok', root).disabled = !(n > 0) || trop;
          $('#dt-ok', root).textContent = n > 0 && !trop ? `Encaisser ${C.money(n, cur)}` : 'Encaisser';
          $('#dt-refus', root).textContent = trop ? `Son compte n'est que de ${C.money(Number(compte.du), cur)}.` : '';
        };
        const dessiner = () => {
          const corps = $('#dt-corps', root), q = $('#dt-q', root).value.trim();
          if (!client) {
            const vus = clientsIci().filter(c => c.v && (!q || clientCorrespond(c, q))).slice(0, 40);
            corps.innerHTML = `<div class="ct-clients" id="dt-liste" role="listbox" aria-label="Les clients">${vus.map(c => `<button type="button" role="option" aria-selected="false" data-client="${h(c.v)}"><b>${h(c.label)}</b>${c.sub ? `<small>${h(c.sub)}</small>` : ''}</button>`).join('') || '<p class="small muted">Aucun client ne correspond.</p>'}</div>`;
            $$('[data-client]', corps).forEach(b => { b.onclick = async () => {
              client = b.dataset.client;
              corps.innerHTML = '<p class="small muted">Lecture de son compte…</p>';
              try { compte = await bridge.compteClient(client); } catch (e) { client = ''; dessiner(); $('#dt-refus', root).textContent = plainError(e); return; }
              $('#dt-q', root).hidden = true; dessiner();
            }; });
            return;
          }
          const du = Number(compte.du);
          corps.innerHTML = `<p id="dt-compte"><b>${h(compte.nom)}</b> ${du ? `doit <b>${C.money(du, cur)}</b>` : 'ne doit rien'}. <button type="button" class="btn btn-sm btn-ghost" id="dt-autre">Un autre client</button></p>
            ${du ? `<div class="scroll-x"><table class="list compact"><tbody>${compte.pieces.slice(0, 8).map(p => `<tr><td>${h(p.numero)}</td><td class="nw">${h(C.fmtDate(p.date))}</td><td class="r nw">${C.money(Number(p.reste), cur)}</td></tr>`).join('')}</tbody></table></div>
              ${compte.pieces.length > 8 ? `<p class="small muted">Et ${pl(compte.pieces.length - 8, 'autre pièce')}. Les plus anciennes se paient d'abord.</p>` : ''}
              <div class="grid-2 mt"><label class="field">Reçu (${h(C.normCurrency(cur))})<input type="text" inputmode="decimal" class="num" id="dt-montant" autocomplete="off" value="${h(du.toFixed(C.decimalsFor(cur)).replace('.', ','))}"></label>
              <label class="field">Payé<select id="dt-mode">${C.MODES_CAISSE.map(([k, l]) => `<option value="${k}"${k === mode ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>` : ''}`;
          $('#dt-autre', root).onclick = () => { client = ''; compte = null; $('#dt-q', root).hidden = false; dessiner(); maj(); };
          if (du) { $('#dt-montant', root).oninput = maj; $('#dt-mode', root).onchange = e => { mode = e.target.value; }; $('#dt-montant', root).select(); }
          maj();
        };
        $('#dt-q', root).oninput = dessiner;
        $('[data-close]', root).onclick = close;
        $('#dt-ok', root).onclick = async () => {
          const b = $('#dt-ok', root), n = lu(); b.disabled = true;
          try {
            const r = await bridge.reglerCompte(client, { id, montant: n.toFixed(C.decimalsFor(cur)), mode });
            close();
            toast(`${C.money(n, cur)} reçus de ${compte.nom}${Number(r.du) ? ` : reste ${C.money(Number(r.du), cur)} à payer` : ' : son compte est soldé'}.`);
            if (mode === 'especes') ouvrirLeTiroir({ siReglee: true });
            recuDuCompte({ nom: compte.nom, lang: ((avecClients().clients || []).find(c => c.id === client) || {}).lang, date: C.today(), montant: n, mode, pieces: r.pieces, reste: r.du });
          } catch (e) { b.disabled = false; $('#dt-refus', root).textContent = plainError(e); }
        };
        dessiner(); $('#dt-q', root).focus();
        void lireClients().then(() => { if (!client) dessiner(); });
      });
  }
  function recuDuCompte(r) {
    modal(`<h2>Reçu de ${h(r.nom)}</h2><p>${C.money(r.montant, company().currency)} ${r.mode === 'especes' ? 'en espèces' : r.mode === 'carte' ? 'par carte' : 'par chèque'}. ${Number(r.reste) ? `Reste à payer : <b>${C.money(Number(r.reste), company().currency)}</b>.` : 'Son compte est soldé.'}</p>
      <div class="modal-actions"><button class="btn" id="rc-imprimer">Imprimer le reçu</button><button class="btn btn-primary" data-close>Terminé</button></div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        $('#rc-imprimer', root).onclick = () => Promise.resolve(bridge.imprimerTicket(C.recuDeCompteHtml(r, company()), company().caisseLargeur)).catch(e => toast(plainError(e), true));
      });
  }
  // Le tiroir électrique, s'il y en a un (l'application de bureau) : le geste est noté d'abord, le tiroir s'ouvre ensuite.
  function ouvrirLeTiroir(options) {
    if (bridge.ouvrirTiroir) Promise.resolve(bridge.ouvrirTiroir(options)).catch(e => toast(plainError(e), true));
  }
  function ouvrirSansVente() {
    const seul = fermerDIci();
    const id = crypto.randomUUID();
    modal(`<h2>Ouvrir le tiroir sans vente</h2>
      <p>Le tiroir s'ouvre, et le Z garde la trace : l'heure, ton nom et la raison.</p>
      <label class="field">Pourquoi<input type="text" id="tr-motif" maxlength="200" autocomplete="off" placeholder="Changer un billet de 50"></label>
      ${seul ? '' : '<div class="grid-2 mt" id="rd-responsable"></div>'}
      <p class="small warn-text" role="alert" id="tr-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="tr-ok">Ouvrir le tiroir</button></div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        if (!seul) void dessinerResponsable($('#rd-responsable', root), 'Le tiroir ouvert sans vente');
        $('#tr-ok', root).onclick = async () => {
          const motif = $('#tr-motif', root);
          if (!motif.value.trim()) return refus(motif, 'Dis pourquoi le tiroir s\'ouvre : changer un billet, vérifier la monnaie.');
          const responsable = accordTape(root);
          if (responsable === false) return;
          const b = $('#tr-ok', root); b.disabled = true; $('#tr-refus', root).textContent = '';
          try { await bridge.mouvementTiroir({ id, nature: 'ouverture', motif: motif.value.trim(), ...(responsable ? { responsable } : {}) }); close(); ouvrirLeTiroir(); }
          catch (e) { b.disabled = false; if ($('#rd-code', root)) $('#rd-code', root).value = ''; $('#tr-refus', root).textContent = plainError(e); }
        };
        $('#tr-motif', root).focus();
      });
  }
  async function changerDeCaissier() {
    let liste, sansCode;
    // (1.390.386, S24) Un caissier sans code de caisse cède la main et ne peut plus la reprendre : le dire avant, et poser le code d'ici.
    try { const tous = await bridge.caissiers(), d = bridge.droitsDossier(); liste = tous.filter(c => !c.moi); sansCode = d.caisse && !d.responsable && !tous.some(c => c.moi); } catch (e) { toast(plainError(e), true); return; }
    modal(`<h2>Changer de caissier</h2>
      <p>La caisse reste ouverte sur ce poste, avec son tiroir : les tickets suivants porteront le nom de qui prend la main. Choisis ton nom, puis tape ton code de caisse.</p>
      ${sansCode ? `<div class="banner warn" id="cs-sans-code"><span><b>${h((caisseEtat || {}).moi || 'Attention')}, tu n'as pas de code de caisse :</b> sans lui, tu ne pourras pas reprendre la main ici. <button type="button" class="btn btn-sm" id="cs-poser-code">Choisir mon code</button></span></div>` : ''}
      ${liste.length ? `<div class="field" id="cs-caissiers" role="radiogroup" aria-label="Qui prend la caisse">${liste.map((c, i) => `<label class="check"><input type="radio" name="cs-caissier" value="${h(c.id)}"${i === 0 && liste.length === 1 ? ' checked' : ''}> <span>${h(c.nom)}</span></label>`).join('')}</div>
        <label class="field">Ton code de caisse (4 chiffres)<input type="password" inputmode="numeric" maxlength="4" autocomplete="off" class="num" id="cs-code"></label>`
        // (1.390.397, revue UE23) Le propriétaire lisait comment poser un code qu'il n'a pas à poser : il lui faut quelqu'un à qui passer la main.
        : fermerDIci() ? '<p class="small warn-text" id="cs-aucun">Personne ne peut encore prendre la main sur ce poste. Invite un caissier dans ton équipe. S\'il y est déjà, demande-lui de choisir son code : connecté avec son mot de passe, page Caisse, menu « ⋯ », « Mon code de caisse… ».</p>'
        : '<p class="small warn-text" id="cs-aucun">Aucun autre caissier n\'a encore posé son code de caisse : chacun le pose depuis la page Caisse, avec « Mon code de caisse… », connecté avec son mot de passe. Pour reprendre la main sans code : quitte la caisse, déconnecte-toi, puis connecte-toi avec ton mot de passe ; la caisse reste ouverte sur ce poste.</p>'}
      <p class="small warn-text" role="alert" id="cs-relais-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>${liste.length ? '<button class="btn btn-primary" id="cs-prendre">Prendre la caisse</button>' : fermerDIci() ? '<button class="btn btn-primary" id="cs-vers-equipe">Ouvrir l\'équipe</button>' : ''}</div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        if ($('#cs-vers-equipe', root)) $('#cs-vers-equipe', root).onclick = () => { close(); vers('#/parametres/equipe')(); };
        if ($('#cs-poser-code', root)) $('#cs-poser-code', root).onclick = () => { close(); monCodeDeCaisse(false, changerDeCaissier); };
        if (!liste.length) return;
        const refus = t => { $('#cs-relais-refus', root).textContent = t; };
        $('#cs-prendre', root).onclick = async () => {
          const choisi = $('input[name="cs-caissier"]:checked', root);
          const code = $('#cs-code', root);
          if (!choisi) { refus('Choisis d\'abord ton nom dans la liste.'); return; }
          if (!/^[0-9]{4}$/.test(code.value)) { refus('Le code de caisse a 4 chiffres.'); code.focus(); return; }
          const b = $('#cs-prendre', root); b.disabled = true;
          try {
            await bridge.relayerCaisse(choisi.value, code.value);
            // Le poste est maintenant à la personne qui a pris la main : tout se relit avec ses droits.
            location.reload();
          } catch (e) { b.disabled = false; code.value = ''; refus(plainError(e)); code.focus(); }
        };
        const code = $('#cs-code', root);
        code.onkeydown = ev => { if (ev.key === 'Enter') $('#cs-prendre', root).click(); };
        ($('input[name="cs-caissier"]:checked', root) ? code : $('input[name="cs-caissier"]', root)).focus();
      });
  }
  function monCodeDeCaisse(responsable, ensuite) {
    modal(`<h2>${responsable ? 'Mon code de responsable' : 'Mon code de caisse'}</h2>
      <p>${responsable ? 'Quatre chiffres, à toi seul. À la caisse, un retour, ou une remise au-delà de celle permise sans code, se fait avec le code d\'un responsable présent : tu le tapes sur le poste de la caisse, et l\'avoir ou le ticket porte ton nom. Il n\'ouvre rien d\'autre. Ne le donne à personne.'
        : 'Quatre chiffres, à toi seul. Sur le poste de la caisse, « Changer de caissier… », ton nom, ton code : la caisse est à toi, sans mot de passe. Ne le donne à personne : les tickets que tu encaisses portent ton nom.'}</p>
      <label class="field">Nouveau code (4 chiffres)<input type="password" inputmode="numeric" maxlength="4" autocomplete="off" class="num" id="cs-nouveau"></label>
      <label class="field">Le même, encore une fois<input type="password" inputmode="numeric" maxlength="4" autocomplete="off" class="num" id="cs-nouveau-bis"></label>
      <p class="small warn-text" role="alert" id="cs-code-refus"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="cs-code-ok">Enregistrer mon code</button></div>`,
      (root, close) => {
        $('[data-close]', root).onclick = close;
        const refus = (t, champ) => { $('#cs-code-refus', root).textContent = t; champ.focus(); };
        $('#cs-code-ok', root).onclick = async () => {
          const a = $('#cs-nouveau', root), b = $('#cs-nouveau-bis', root);
          if (!/^[0-9]{4}$/.test(a.value)) { refus('Le code de caisse a 4 chiffres, ni plus ni moins.', a); return; }
          if (a.value !== b.value) { refus('Les deux codes ne sont pas les mêmes : retape-le.', b); return; }
          try { await (responsable ? bridge.poserCodeResponsable(a.value) : bridge.poserCodeCaisse(a.value)); close(); toast(responsable ? 'Ton code de responsable est enregistré.' : 'Ton code de caisse est enregistré.'); if (ensuite) ensuite(); }
          catch (e) { a.value = ''; b.value = ''; refus(plainError(e), a); }
        };
        $('#cs-nouveau', root).focus();
      });
  }
  // Fermer : compter le tiroir sans voir ce qu'il devrait contenir ; le serveur dit l'attendu et l'écart, et fige le Z.
  // (05/10/2026) Le comptage se fait sur l'écran de la caisse, billet par billet et pièce par pièce, ou le total tapé.
  // (plateforme, 1.87.14) Le propriétaire et l'administrateur ferment la caisse d'un autre appareil (perdu, éteint, loin) :
  // c'est la règle du serveur (caisse.fermer_ailleurs). L'écran la taisait, et le commerçant au téléphone perdu restait
  // sans caisse (recette du 21/10/2026).
  function fermerDIci() { return Boolean(bridge.droitsDossier().responsable); }
  function fermerCaisse() {
    const e = caisseState.echange || ((caisseState.attente || []).find(a => a.echange) || {}).echange;
    if (e) { toast(`Un échange n'est pas fini : le client a encore ${C.money(e.montant, company().currency)} de l'avoir ${e.avoir}. Finis la vente, ou annule le ticket et rends-lui l'argent, puis ferme la caisse.`, true); return; }
    caisseState.tab = 'vendre'; caisseState.ecran = 'fermeture';
    vers('#/caisse')();
  }
  // (1.390.397) Les ventes gardées sur ce poste que le serveur n'a pas prises : combien, et leurs espèces, qui sont dans le tiroir compté.
  const ventesGardees = v => `${v.nombre > 1 ? `${v.nombre} ventes attendent` : 'une vente attend'} sur ce poste, ${v.especes ? `${argentCaisse(v.especes)} en espèces` : 'sans espèces'}`;
  function fermerSansElles(v) {
    const n = v.nombre > 1, q = confirmDialog(`Le serveur n'a pas pris le ticket ${v.numero}${v.refus ? ` : ${v.refus}` : ''}.${n ? ' Les suivants attendent après lui.' : ''} ${n ? 'Ces ventes restent gardées' : 'Cette vente reste gardée'} ici et ${n ? 'partiront' : 'partira'} dès que possible. Si tu fermes maintenant, le Z ne ${n ? 'les' : 'la'} compte pas${v.especes ? ` : ${n ? 'leurs' : 'ses'} ${argentCaisse(v.especes)}, déjà dans le tiroir, se liront en écart` : ''}.`,
      'Fermer sans attendre', true, { titre: enPhrase(ventesGardees(v)), annuler: 'Ne pas fermer', prudent: true });
    entreeNeDitPasOui();
    return q;
  }
  const enPhrase = t => t.charAt(0).toUpperCase() + t.slice(1);
  // Une question dont le « oui » ferme la caisse : le clic et Espace y répondent, jamais Entrée.
  function entreeNeDitPasOui() {
    const oui = $$('#modal-root #ok').pop();
    if (oui) oui.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  }
  // (1.390.397, revue UE2) Un gros écart : « Tu recomptes ? », sans dire ni combien ni dans quel sens. Rend vrai s'il faut recompter. Échap
  // recompte, et Entrée ne ferme pas la caisse (UE1) : seuls le clic et Espace le font.
  function demanderDeRecompter() {
    return new Promise(repondre => {
      modal(`<h2>Ton compte ne tombe pas juste. Tu recomptes ?</h2>
        <p>Une coupure oubliée, ou comptée deux fois, cela arrive. SkanFact ne dit ni de combien, ni dans quel sens : compte comme si c'était la première fois. ${info('cs.recompter')}</p>
        <p class="small muted">La question ne se pose qu'une fois. Ton premier compte est gardé : ${fermerDIci() ? 'tu le liras sur le Z' : `${h(company().managerName || 'la direction')} le lira sur le Z`}.</p>
        <div class="modal-actions"><button class="btn" id="rz-fermer">Fermer quand même</button><button class="btn btn-primary" id="rz-recompter">Recompter</button></div>`,
      (root, close) => {
        const dire = v => { repondre(v); close(); };
        $('#rz-recompter', root).onclick = () => dire(true);
        $('#rz-fermer', root).onclick = () => dire(false);
        $('#rz-fermer', root).onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
        $('#rz-recompter', root).focus();
      }, () => repondre(true));
    });
  }
  // (plateforme, brique 126) Les Z passés, les plus récents d'abord, 20 par page (« Plus de Z… » lit la suivante).
  async function dessinerLesZ(el, avant, deja) {
    let r;
    try { r = await bridge.listeZ(avant); } catch (e) { el.innerHTML = `<h2>Les Z</h2><p class="small warn-text">${h(plainError(e))}</p>`; return; }
    const tous = (deja || []).concat(r.z), d = bridge.droitsDossier();
    // (1.390.399) « Aucun » ne se dit qu'à qui les lit tous.
    const aucun = d.responsable ? 'Aucun Z pour l\'instant : le premier s\'écrit à la fermeture de la caisse.' : d.caisse ? 'Tu n\'as encore fermé aucune caisse : ton premier Z s\'écrira à la fermeture.' : 'Le propriétaire et les administrateurs lisent les Z. Ton rôle voit les tickets et ce que la Trésorerie compte.';
    el.innerHTML = `<h2>Les Z</h2>${tous.length ? `<div class="scroll-x"><table class="list compact" id="cs-z-liste"><thead><tr><th>Fermée le</th><th>Ouverte par</th><th>Fermée par</th><th class="r">Tickets</th><th class="r">Ventes TTC</th><th class="r">Écart</th></tr></thead><tbody>
      ${tous.map((z, i) => `<tr class="clickable" data-z="${i}"><td class="nw">${h(heureCaisse(z.fermeeLe))}${z.caisse ? `<div class="small muted">${h(z.caisse)}</div>` : ''}</td><td>${h(z.ouvertePar)}</td><td>${h(z.fermePar)}</td>
        <td class="r">${z.nombre}</td><td class="r nw">${h(argentCaisse(z.total))}</td><td class="r nw${Number(z.ecart) && !ecartDArrondi(z.ecart) && !C.phraseDuFond(z, company()) ? ' warn-text' : ''}">${h(argentCaisse(z.ecart))}</td></tr>`).join('')}
      </tbody></table></div>` : `<p class="small muted">${aucun}</p>`}
      ${r.suite ? '<button type="button" class="btn btn-sm mt" id="cs-z-plus">Plus de Z…</button>' : ''}`;
    $$('[data-z]', el).forEach(tr => { tr.onclick = () => montrerZ(tous[Number(tr.dataset.z)]); });
    if ($('#cs-z-plus', el)) $('#cs-z-plus', el).onclick = () => dessinerLesZ(el, r.suite, tous);
  }
  const MODES_Z = { especes: 'Espèces', carte: 'Carte', cheque: 'Chèque', bon: 'Bons d\'achat' };
  // (1.294.0) Un écart plus petit que la plus petite pièce en usage (10 millimes) ne dit pas qu'il « manque de l'argent » :
  // 4,629 DT ne se rendent pas en pièces, la monnaie s'arrondit au comptoir. Il reste écrit, en clair, sans alarme.
  // À VÉRIFIER : la pièce de 5 millimes, encore émise mais rare ; et comment le comptable veut voir ces arrondis.
  const ecartDArrondi = e => Math.abs(Number(e) || 0) > 0.0005 && Math.abs(Number(e)) < 0.0095;
  function montrerZ(z) {
    const ligne = (l, v, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${l}</td><td class="r num nw">${v}</td></tr>`;
    const ecart = Number(z.ecart);
    // (1.390.369) Le relevé en cours de journée (X) : les mêmes lignes, sans comptage ni écart, la caisse reste ouverte.
    const x = Boolean(z.enCours);
    const tiroir = C.gestesDuTiroir(z);
    const petit = t => `<span class="small muted">${t}</span>`;
    // (1.390.397, essai S40) Un fond mal tapé se reconnaît, ou il a déjà été dit : personne n'est accusé d'un manque qui n'en est pas un.
    const fondDit = x ? '' : C.phraseDuFond(z, company()), aDire = !!fondDit && !z.fondMalTape && !!z.session && fermerDIci();
    // Fermée sans des ventes que le serveur n'a pas (`sansElles`) : leurs espèces font tout l'écart, le compte est juste.
    const juste = !!z.sansElles && ecart > 0 && Math.abs(ecart - z.sansElles.especes) < 0.0095;
    const alarme = ecart && !ecartDArrondi(ecart) && !fondDit && !juste;
    const suiteDuFond = !fondDit || z.fondMalTape || fermerDIci() ? '' : ` Dis-le à ${h(company().managerName || 'la direction')} : « le fond était mal tapé » remet les comptes justes.`;
    // (1.390.397, revue UE2) L'écart est resté après le second compte : qui a fermé dit ce qu'il en sait. Le Z ne change pas, le mot se lit à côté.
    const aExpliquer = !!z.motifAttendu && !!z.session && !z.motifEcart;
    let relire = !!z.fermee;
    modal(`<h2>${x ? 'Relevé en cours de journée (X)' : 'Z de caisse'}${z.caisse ? ` · ${h(z.caisse)}` : ''}</h2>
      <p class="small muted" id="cs-z-qui">Ouverte par ${h(z.ouvertePar)} le ${h(heureCaisse(z.ouverteLe))} sur « ${h(z.appareil)} »${z.fermePar ? `, fermée par ${h(z.fermePar)} le ${h(heureCaisse(z.fermeeLe))}` : ''} ; ${z.nombre ? `${z.nombre} ticket${z.nombre > 1 ? 's' : ''}, du ${h(z.premier)} au ${h(z.dernier)}` : 'aucun ticket'}.</p>
      <table class="list compact" id="cs-z-table"><tbody>
        ${z.total == null ? '' : ligne('Ventes TTC', h(argentCaisse(z.total))) + ligne('dont TVA', h(argentCaisse(z.tva)))}
        ${(z.avoirs || []).length ? ligne(`Retours : ${z.avoirs.map(a => `${h(a.numero)} (ticket ${h(a.ticket)})`).join(', ')}`, `− ${h(argentCaisse(z.retoursTtc))}`)
          + ligne('<b>Net des ventes</b>', `<b>${h(argentCaisse(z.net))}</b>`)
          + (z.tvaNette == null || !(Number(z.tva) || Number(z.tvaNette)) ? '' : ligne('TVA des retours', `− ${h(argentCaisse(C.round3(z.tva - z.tvaNette)))}`) + ligne('TVA nette, retours déduits', h(argentCaisse(z.tvaNette)))) : ''}
        ${Object.entries(z.parMode || {}).map(([k, v]) => ligne(h(MODES_Z[k] || k), h(argentCaisse(v)))).join('')}
        ${Number(z.surCompte) ? ligne('Sur le compte des clients (non payé)', h(argentCaisse(z.surCompte))) : ''}
        ${tiroir.reglements.map(g => ligne(petit(`${h(g.texte)} (${h(g.qui)})`), petit(h(argentCaisse(g.montant))))).join('')}
        ${z.bons ? ligne(`Rendu en bons d'achat (${z.bons.nombre}), rien n'est sorti du tiroir`, h(argentCaisse(z.bons.montant))) : ''}
        ${Object.entries(z.rendu || {}).map(([k, v]) => ligne(`Rendu (${h((MODES_Z[k] || k).toLowerCase())})`, `− ${h(argentCaisse(v))}`)).join('')}
        ${Number(z.sorties) ? ligne('Payé du tiroir pour la paie (salaires, avances)', `− ${h(argentCaisse(z.sorties))}`) : ''}
        ${/* (1.357.6, 0209) Ce que la Trésorerie, les achats et les factures ont fait entrer ou sortir du tiroir pendant la journée. */''}${Number(z.autresSorties) ? ligne('Sorti du tiroir hors ventes (versements à la banque, achats, mouvements)', `− ${h(argentCaisse(z.autresSorties))}`) : ''}
        ${Number(z.autresEntrees) ? ligne('Entré dans le tiroir hors ventes (factures payées en espèces, apports)', `+ ${h(argentCaisse(z.autresEntrees))}`) : ''}
        ${tiroir.argent.map(g => ligne(petit(`${h(g.texte)} (${h(g.qui)})`), petit(`${g.entre ? '+' : '−'} ${h(argentCaisse(g.montant))}`))).join('')}
        ${ligne('Fond de caisse', h(argentCaisse(z.fond)))}${(z.fondCorrige || []).map(c => ligne(petit(`corrigé le ${h(heureCaisse(c.le))} par ${h(c.qui)}${c.approuvePar ? `, avec l'accord de ${h(c.approuvePar)}` : ''} ; avant`), petit(h(argentCaisse(c.avant))))).join('')}${z.attendu == null ? '' : ligne(`<b>Le tiroir ${x ? 'doit' : 'devait'} contenir</b>`, `<b>${h(argentCaisse(z.attendu))}</b>`)}
        ${x ? '' : ligne('Espèces comptées', h(argentCaisse(z.compte)))}
        ${(z.comptage || []).map(x => ligne(`<span class="small muted">${x.nombre} × ${Number(x.valeur) >= 1 ? `${Number(x.valeur)} DT` : `${Math.round(Number(x.valeur) * 1000)} millimes`}</span>`, `<span class="small muted">${h(argentCaisse(x.total))}</span>`)).join('')}
        ${z.premierCompte ? ligne(petit(`premier compte, le ${h(heureCaisse(z.premierCompte.le))} par ${h(z.premierCompte.par)} : SkanFact a demandé de recompter`), petit(h(argentCaisse(z.premierCompte.compte)))) : ''}
        ${x ? '' : ligne('<b>Écart</b>', `<b>${h(argentCaisse(z.ecart))}</b>`, alarme ? 'warn-text' : '')}
      </tbody></table>
      ${tiroir.ouvertures.length ? `<p class="small" id="cs-z-ouvertures"><b>Tiroir ouvert sans vente : ${tiroir.ouvertures.length} fois.</b> ${tiroir.ouvertures.map(g => `${h(g.texte)} (${h(g.qui)})`).join(' · ')}</p>` : ''}
      ${x ? `<p class="small muted" id="cs-x-suite">La caisse reste ouverte : ces chiffres bougent jusqu'au Z.${z.total == null ? ' Les totaux se lisent au Z, une fois le tiroir compté : on le compte sans les voir.' : z.attendu == null ? ' Ce que le tiroir doit contenir ne se dit qu\'à un responsable.' : ''}</p>` : `<p class="small ${alarme ? 'warn-text' : 'muted'}" id="cs-z-ecart">${juste ? 'Ton compte est juste : cet écart, ce sont les espèces de ce qui attend sur ce poste.' : fondDit ? h(fondDit) + suiteDuFond :ecartDArrondi(ecart) ? `Écart de ${h(argentCaisse(Math.abs(ecart)))}, moins que la plus petite pièce (10 millimes) : l'arrondi de la monnaie rendue suffit à l'expliquer.` : ecart < 0 ? 'Il manque de l\'argent dans le tiroir.' : ecart > 0 ? 'Il y a plus d\'argent que prévu dans le tiroir.' : 'Le tiroir tombe juste.'} Le Z est figé : il garde ces chiffres.</p>`}
      ${z.sansElles ? `<p class="small" id="cs-z-sans-elles"><b>${h(enPhrase(ventesGardees(z.sansElles)))}.</b> Ce Z ne ${z.sansElles.nombre > 1 ? 'les' : 'la'} compte pas.</p>` : ''}
      ${z.motifEcart ? `<p class="small" id="cs-z-mot-dit"><b>${h(z.motifEcart.par)} :</b> « ${h(z.motifEcart.motif)} »</p>` : ''}
      ${aExpliquer ? `<label class="field mt">Un mot sur cet écart${fermerDIci() ? '' : `, pour ${h(company().managerName || 'la direction')}`}<input type="text" id="cs-z-mot" maxlength="300" autocomplete="off" placeholder="Une erreur de monnaie, je ne sais pas…"></label>
      <p class="small warn-text" role="alert" id="cs-z-mot-refus"></p>` : ''}
      <div class="modal-actions">${aDire ? '<button class="btn" id="cs-z-mal-tape" style="margin-inline-end:auto">Le fond était mal tapé</button>' : ''}<button class="btn" id="cs-z-imprimer">Imprimer le ${x ? 'relevé' : 'Z'}</button><button class="btn btn-primary" id="cs-z-ok">Terminé</button></div>`,
      (root, close) => {
        if (aDire) $('#cs-z-mal-tape', root).onclick = async () => {
          const b = $('#cs-z-mal-tape', root); b.disabled = true;
          try { await bridge.direLeFond(z.session, 'mal-tape'); } catch (e) { b.disabled = false; toast(plainError(e), true); return; }
          relire = true; close(); toast('Noté : la Trésorerie et la comptabilité ne comptent plus cet écart. Le Z garde ses chiffres.');
        };
        let sansMot = false;
        const terminer = async () => {
          const champ = $('#cs-z-mot', root), b = $('#cs-z-ok', root), dire = t => { $('#cs-z-mot-refus', root).textContent = t; };
          const mot = champ && !sansMot ? champ.value.trim() : '';
          // Relu plus tard, le mot s'écrit encore, sans qu'on le réclame.
          if (champ && !sansMot && !mot && z.fermee) { dire('Écris ce que tu sais de cet écart, ou « je ne sais pas ».'); champ.focus(); return; }
          if (mot) {
            b.disabled = true;
            try { await bridge.motifEcart(z.session, mot); }
            catch (e) { b.disabled = false; sansMot = true; dire(`${plainError(e)} Le Z est fait : « Terminé » ferme sans ce mot.`); return; }
          }
          relire = !x; close();
        };
        $('#cs-z-ok', root).onclick = () => void terminer();
        if ($('#cs-z-mot', root)) $('#cs-z-mot', root).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); void terminer(); } };
        $('#cs-z-imprimer', root).onclick = () => Promise.resolve(bridge.imprimerTicket(C.zHtml(z, company()), company().caisseLargeur)).catch(e => toast(plainError(e), true));
      },
      // Échap, ou un toucher à côté : la caisse vient de se fermer, l'écran le dit. Il restait sur un comptage mort, la caisse dite « ouverte ».
      () => { if (relire && location.hash.startsWith('#/caisse')) vers('#/caisse')(); },
      aExpliquer ? { garde: () => $('#cs-z-mot') !== null && $('#cs-z-mot').value.trim() !== '', perte: 'L\'écart restera sans explication.' } : undefined);
  }
  const pageCaisse = () => {
    const s = caisseState;
    const cur = company().currency;
    if (!s.jour) s.jour = C.today();
    if (caisseEtat) choisirLaCaisse();
    let comptes = C.comptesDeCaisse(data);
    // (1.318.0) Un article archivé ne se vend plus : sa tuile part (la douchette le trouve encore, s'il en reste un en rayon).
    const lireArticles = () => (data.catalog || []).filter(c => !c.archived).sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'fr'));
    let articles = lireArticles(); // relu quand la caisse adopte ce qui a changé ailleurs
    // (05/10/2026) La caisse tactile prend tout l'écran (`body.mode-caisse`, posé par le routeur) : une barre du haut — la
    // sortie, la caisse, son état, ses deux onglets, qui est au poste, le menu des gestes plus rares — puis l'écran du
    // moment. L'en-tête reste celui de la page : « Guide-moi » et les bandeaux s'y posent comme ailleurs.
    const ONGLETS_CAISSE = { vendre: 'Vendre', tickets: 'Tickets du jour', chiffres: 'Chiffres' };
    // (1.390.373) Les chiffres du comptoir : au propriétaire et à l'administrateur (`caisse.chiffres_responsable`).
    const onglets = CAISSE_TABS.filter(([id]) => id !== 'chiffres' || (fermerDIci() && bridge.auteursDesTickets));
    if (!onglets.some(([id]) => id === s.tab)) s.tab = 'vendre';
    // Revenir à la caisse depuis une autre page : la monnaie de la dernière vente a été rendue, la vente reprend.
    if (s.ecran === 'rendu' && !$('#cs-body')) s.ecran = 'vente';
    $('#view').innerHTML = `
      <header class="page-head ct-tete">
        <a class="ct-sortie" href="#/dashboard" aria-label="Quitter la caisse : revenir à SkanFact" title="Quitter la caisse"><span aria-hidden="true">‹</span><span class="ct-marque" aria-hidden="true">SF</span></a>
        <span class="ct-nom"><h1>Caisse</h1><small>${h(company().name || '')}</small></span>
        <span class="ct-etat" id="cs-etat"></span>
        <div class="ct-onglets" id="cs-tabs" role="tablist" aria-label="La caisse">${onglets.map(([id, label]) =>
          `<button type="button" role="tab" aria-selected="${id === s.tab}" data-tab="${id}" class="${id === s.tab ? 'active' : ''}">${id === 'tickets' ? 'Tickets<span class="ct-long"> du jour</span>' : h(ONGLETS_CAISSE[id] || label)}</button>`).join('')}</div>
        <span class="ct-espace"></span>
        <div class="actions ct-gestes" id="cs-actions"></div>
        <div class="ct-gestes" id="cs-gestes"></div>
        <div class="ct-menu"><button type="button" class="ct-bouton" id="cs-menu-bouton" aria-haspopup="menu" aria-expanded="false" aria-controls="cs-menu" aria-label="Plus de gestes : fermer la caisse, ton code, l'écran client, quitter">⋯</button>
          <div class="ct-menu-liste" id="cs-menu" role="menu" hidden></div></div>
      </header>
      <div id="cs-session"></div>
      <div class="ct-corps${s.tab !== 'vendre' ? ' ct-defile' : ''}" id="cs-body"></div>`;
    $('#cs-menu-bouton').onclick = e => {
      e.stopPropagation();
      const m = $('#cs-menu');
      m.hidden = !m.hidden;
      $('#cs-menu-bouton').setAttribute('aria-expanded', String(!m.hidden));
      if (!m.hidden && $('button', m)) $('button', m).focus();
    };
    $('#cs-menu').addEventListener('click', e => { if (e.target.closest('button')) fermerMenuCaisse(); });
    $('#cs-menu').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); fermerMenuCaisse(); $('#cs-menu-bouton').focus(); } });
    void lireClients();
    gestesCaisse();
    $$('#cs-tabs [data-tab]').forEach(b => { b.onclick = () => { s.tab = b.dataset.tab; vers('#/caisse')(); }; });
    dessinerSession(); suivre();

    // ---- Vendre : la caisse tactile (05/10/2026 ; maquette validée par Skander ; docs/caisse.md, « La caisse tactile ») ----
    // L'écran du comptoir, au doigt : les articles à gauche (la douchette toujours prête, les familles, les tuiles), le
    // ticket à droite, « Encaisser » toujours visible ; puis le paiement (le mode, ce que le client donne, la monnaie
    // calculée pendant la frappe) ; puis la monnaie à rendre, en grand ; le soir, le comptage du tiroir. Le panier survit
    // à un changement de page, et il ne vit qu'en mémoire : un ticket n'existe qu'une fois encaissé. Caisse fermée (ou
    // tenue ailleurs) : on l'ouvre d'abord.
    const ICONES = {
      scan: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5v14M6 5v14M10 5v14M13 5v14M17 5v14M21 5v14"/></svg>',
      client: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
      pause: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>',
      horloge: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
      ok: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
      imprimante: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>',
    };
    const PAVE = ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '⌫'];
    const touche = k => `<button type="button" data-touche="${k}" aria-label="${k === '⌫' ? 'Effacer le dernier chiffre' : k === ',' ? 'Virgule' : k === 'suivant' ? 'Coupure suivante' : k}">${k === 'suivant' ? 'Suivant' : k}</button>`;
    // La couleur d'une tuile suit sa famille (ou son nom) : la même à chaque fois, sans réglage.
    const teinte = t => { let x = 0; for (const c of String(t || '')) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };
    const initiales = l => String(l || '').replace(/\(.*?\)/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '•';
    const nbArticles = () => C.nombreDArticles(s.panier);
    // Un pavé de chiffres dans une fenêtre (une quantité, une remise) : `ok` reçoit le texte tapé (virgule décimale).
    // `o.entier` : un nombre de pièces, sans virgule (sa place reste vide, le pavé garde sa forme) ; `o.code` : le code d'un bon, que la scannette tape.
    const pave = (titre, valeur, o, ok) => {
      modal(`<h2>${h(titre)}</h2>${o.aide ? `<p class="small">${h(o.aide)}</p>` : ''}
        <div class="ct-fenetre-pave"><input type="text" inputmode="none" class="num ct-affiche" id="pv-valeur"${o.code ? ' data-attend-code' : ''} value="${h(String(valeur || '').replace('.', ','))}" autocomplete="off" aria-label="${h(titre)}">
        <div class="ct-pave">${PAVE.map(k => (o.entier && k === ',' ? '<span aria-hidden="true"></span>' : touche(k))).join('')}</div></div>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="pv-ok">${h(o.bouton || 'Valider')}</button></div>`,
      (root, close) => {
        const champ = $('#pv-valeur', root);
        // Le premier chiffre touché remplace la valeur proposée ; les suivants s'y ajoutent.
        let neuf = true;
        $$('[data-touche]', root).forEach(b => { b.onclick = () => {
          const k = b.dataset.touche;
          let v = neuf ? '' : champ.value;
          if (k === '⌫') v = champ.value.slice(0, -1);
          else if (k === ',') { if (!v.includes(',')) v = (v || '0') + ','; }
          else v += k;
          neuf = false; champ.value = v;
        }; });
        champ.oninput = () => { neuf = false; };
        $('[data-close]', root).onclick = close;
        $('#pv-ok', root).onclick = () => { close(); ok(champ.value.trim()); };
        champ.select();
      }, null, { garde: false });
    };
    // Ce que l'écran de vente montre selon la session lue au serveur : fermée, tenue ailleurs, ou la vente.
    const vueDeSession = () => (caisseEtat && !caisseEtat.session ? 'fermee' : caisseEtat && !caisseEtat.session.ici ? 'ailleurs' : 'vente');
    // (1.390.386, S7) Fermée, la carte montre aussi les caisses : ajoutée, renommée ou prise par quelqu'un, elle se redessine (elle
    // gardait toujours un geste de retard).
    const signatureDeVue = () => { const v = vueDeSession(); return v === 'vente' ? v : v + JSON.stringify([caisseEtat.garde, lesCaisses().map(k => [k.id, k.nom, k.garde, k.session && [k.session.qui, k.session.appareil]])]); };
    // (1.390.378) Un client créé au comptoir : son nom, son téléphone. Le téléphone déjà connu rend le client qui l'a.
    const nouveauClient = (q, choisi) => {
      const tel = /^[\d\s+().-]{6,}$/.test(q);
      modal(`<h2>Nouveau client</h2><form id="cs-nc" class="grid-2"><label class="field obligatoire">Son nom<input type="text" name="nom" maxlength="120" value="${h(tel ? '' : q)}" autocomplete="off"></label>
        <label class="field">Son téléphone<input type="tel" name="telephone" maxlength="30" value="${h(tel ? q : '')}" placeholder="98 765 432" autocomplete="off"></label></form>
        <p class="small muted">Le téléphone le retrouve à sa prochaine visite, sans carte à garder.</p><p class="small warn-text" role="alert" id="cs-nc-refus"></p>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="cs-nc-ok">Créer et choisir</button></div>`,
      (root, close) => {
        const id = crypto.randomUUID();
        $('[data-close]', root).onclick = close;
        const creer = async () => {
          const v = formValues($('#cs-nc', root)), b = $('#cs-nc-ok', root), dire = t => { $('#cs-nc-refus', root).textContent = t; };
          if (!v.nom.trim()) { dire('Donne au moins son nom.'); $('[name=nom]', root).focus(); return; }
          b.disabled = true;
          try {
            const r = await bridge.creerClientCaisse({ id, nom: v.nom.trim(), ...(v.telephone.trim() ? { telephone: v.telephone.trim() } : {}) });
            if (clientsLus) { clientsLus = null; await lireClients(); }
            close(); choisi(r.id);
            toast(r.existe ? `Ce téléphone est déjà celui de ${r.nom} : c'est ce client qui est choisi.` : `${r.nom} est dans tes clients.`);
          } catch (e) { b.disabled = false; dire(plainError(e)); }
        };
        $('#cs-nc-ok', root).onclick = creer;
        $('#cs-nc', root).onsubmit = e => { e.preventDefault(); void creer(); };
        $(tel ? '[name=nom]' : '[name=telephone]', root).focus();
      });
    };
    // Le client du ticket, choisi depuis la vente ou, pour une vente sur son compte, depuis le paiement (1.390.371).
    const fenetreClient = apres => {
      modal(`<h2>Le client</h2><p class="small">${s.ecran === 'paiement' ? 'C\'est lui qui doit la vente : elle s\'ajoute à son compte.' : 'Facultatif : le ticket porte son nom. Sans client, c\'est une vente au comptoir.'} ${info('cs.client')}</p>
        <input type="search" id="cs-cl-q" placeholder="Rechercher un client…" autocomplete="off" aria-label="Rechercher un client">
        <div class="ct-clients" id="cs-cl-liste" role="listbox" aria-label="Les clients"></div>
        <div class="modal-actions">${bridge.creerClientCaisse ? '<button class="btn" id="cs-cl-neuf" style="margin-inline-end:auto">+ Nouveau client</button>' : ''}<button class="btn" data-close>Fermer</button></div>`,
      (root, close) => {
        let tous = [];
        const dessiner = () => {
          const q = $('#cs-cl-q', root).value.trim();
          const vus = tous.filter(c => !q || (c.v && clientCorrespond(c, q))).slice(0, 40);
          $('#cs-cl-liste', root).innerHTML = vus.length ? vus.map(c => `<button type="button" role="option" aria-selected="${c.v === (s.clientId || '')}" data-client="${h(c.v)}"><b>${h(c.label)}</b>${c.sub ? `<small>${h(c.sub)}</small>` : ''}</button>`).join('')
            : `<p class="small muted">Aucun client ne correspond à « ${h(q)} ».</p>`;
          $$('[data-client]', root).forEach(b => { b.onclick = () => { s.clientId = b.dataset.client; s.compte = null; close(); apres(); }; });
        };
        $('#cs-cl-q', root).oninput = dessiner;
        if ($('#cs-cl-neuf', root)) $('#cs-cl-neuf', root).onclick = () => { const q = $('#cs-cl-q', root).value.trim(); close(); nouveauClient(q, id => { s.clientId = id; s.compte = null; apres(); }); };
        const tout = () => { tous = [{ v: '', label: 'Vente au comptoir', text: '' }].concat(clientsIci()); dessiner(); };
        tout();
        void lireClients().then(tout);
        $('[data-close]', root).onclick = close;
      }, null, { garde: false });
    };
    let rafraichirLaVente = null;
    const drawVendre = () => {
      rafraichirLaVente = null; o.taireLInvitation();
      reprendreLaVente();
      if (!s.ecran) s.ecran = 'vente';
      // Un nouvel écran (paiement, monnaie, comptage) se montre par le haut : sur téléphone, la page défile.
      if (s.ecran !== s.ecranVu) { s.ecranVu = s.ecran; window.scrollTo(0, 0); }
      $('#cs-actions').innerHTML = '';
      $('#cs-body').className = 'ct-corps';
      s.vueDessinee = signatureDeVue();
      // Sans article, rien ne se vend : le premier se crée ici, la caisse ouverte ou non. (1.390.386, S10) Ou tous d'un coup, depuis
      // un tableur ; et qui n'écrit pas le catalogue apprend qui le remplit, au lieu d'un bouton que l'enregistrement refuse.
      if (!articles.length) {
        const ecrit = peutEcrireDossier('catalog');
        $('#cs-body').className = 'ct-corps ct-defile';
        $('#cs-body').innerHTML = etatVide('Ce que tu vends au comptoir', [
          'La caisse vend les articles de ton <b>Catalogue</b> : chacun avec son prix et, pour la douchette, son <b>code-barres</b>.',
          ecrit ? 'Crée ton premier article, ou reprends la liste de ton tableur : ils arrivent tout de suite dans la caisse.' : `Le Catalogue est encore vide, et ton rôle ne le remplit pas : ${h(company().managerName || 'le propriétaire')} le fait. Les articles arrivent ici tout seuls.`],
        ecrit ? [['cs-new-art', '+ Nouvel article', true], ['cs-imp-art', 'Importer depuis un tableur']] : []);
        if ($('#cs-new-art')) $('#cs-new-art').onclick = () => catalogForm(null, () => vers('#/caisse')(), { titre: 'Nouvel article', comptoir: true });
        if ($('#cs-imp-art')) $('#cs-imp-art').onclick = () => importerTableau('catalogue', () => vers('#/caisse')());
        ecranClient('repos');
        return;
      }
      const ss = caisseEtat ? caisseEtat.session : undefined;
      // Fermée, ou tenue sur un autre appareil : rien ne se vend ici ; l'écran le dit, et l'ouvre.
      // (plateforme, 1.87.14) Tenue sur un autre appareil, le propriétaire ou un administrateur la ferme d'ici, par le même
      // comptage du tiroir (le serveur ne l'accepte que d'eux).
      if (caisseEtat && (!ss || (!ss.ici && !(s.ecran === 'fermeture' && fermerDIci())))) {
        // On renonce à fermer la caisse d'un autre poste : retour au choix, s'il en reste une libre.
        if (ss && plusieurs() && lesCaisses().some(k => !k.session)) { caisseEtat.session = null; choisirLaCaisse(); }
        s.ecran = 'vente'; return drawFermee();
      }
      if (s.ecran === 'fermeture') return drawFermeture();
      if (s.ecran === 'paiement' && s.panier.length) return drawPaiement();
      if (s.ecran === 'rendu') return drawRendu();
      s.ecran = 'vente';
      $('#cs-body').innerHTML = `<div class="ct-vente">
        <section class="ct-articles" aria-label="Les articles">
          <div class="ct-cherche">
            <label class="ct-scan">${ICONES.scan}<input type="text" id="cs-scan" autocomplete="off" spellcheck="false" placeholder="${window.matchMedia('(max-width: 1100px)').matches ? 'Scanne ou cherche' : 'Scanne un code-barres, ou cherche un article'}" value="${h(s.q)}" aria-label="Scanne un code-barres, ou cherche un article"><span class="ct-pret">Douchette prête</span></label>
            <button type="button" class="ct-bouton" id="cs-libre">+ <span>Article libre</span></button>
          </div>
          <div class="ct-familles" id="cs-familles" role="tablist" aria-label="Familles d'articles"></div>
          <div class="cs-articles ct-tuiles" id="cs-articles" role="list"></div>
        </section>
        <section class="ct-ticket" id="cs-ticket" aria-label="Le ticket en cours"></section>
      </div>`;
      // Les familles : celles que le Catalogue donne à ses articles ; « Favoris », les plus vendus en caisse ces 60 derniers
      // jours (15 au plus) ; « Tout ». Sans famille ni vente, pas d'onglets : la caisse montre tout.
      const depuis = C.addDays(C.today(), -60);
      const vendus = {};
      data.documents.forEach(d => { if (C.estTicket(d) && d.date >= depuis) (d.lines || []).forEach(l => { if (l.itemId) vendus[l.itemId] = (vendus[l.itemId] || 0) + (Number(l.qty) || 0); }); });
      let favoris = [], onglets = [];
      const rangerLesArticles = () => {
        favoris = articles.filter(a => vendus[a.id] > 0).sort((a, b) => vendus[b.id] - vendus[a.id]).slice(0, 15);
        const familles = [...new Set(articles.map(a => String(a.famille || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
        onglets = [...(favoris.length ? [['fav', 'Favoris']] : []), ['tout', 'Tout'], ...familles.map(f => [`f:${f}`, f])];
        // (1.390.386, S9) La caisse s'ouvre sur « Favoris » quand il y en a assez pour travailler : après une seule vente, elle ne
        // montrait plus qu'un article. En dessous de dix (ou de tout le catalogue), « Tout » ; l'onglet reste proposé.
        if (!onglets.some(o => o[0] === s.famille)) s.famille = favoris.length >= Math.min(10, articles.length) ? onglets[0][0] : 'tout';
      };
      rangerLesArticles();
      const drawFamilles = () => {
        $('#cs-familles').innerHTML = onglets.length && articles.length ? onglets.map(([k, l]) => `<button type="button" role="tab" data-famille="${h(k)}" aria-selected="${s.famille === k && !s.q.trim()}">${h(l)}</button>`).join('') : '';
        $$('#cs-familles [data-famille]').forEach(b => { b.onclick = () => { s.famille = b.dataset.famille; s.q = ''; $('#cs-scan').value = ''; drawFamilles(); drawArticles(); }; });
      };
      const drawArticles = () => {
        const q = C.lireMultiple(s.q).reste;
        const liste = q ? articles.filter(a => C.correspondRecherche(`${a.label} ${a.code || ''} ${a.description || ''} ${a.famille || ''}`, q))
          : s.famille === 'fav' ? favoris : s.famille.startsWith('f:') ? articles.filter(a => String(a.famille || '').trim() === s.famille.slice(2)) : articles;
        const vus = liste.slice(0, 60);
        const dansPanier = {};
        s.panier.forEach(l => { if (l.itemId) dansPanier[l.itemId] = C.round3((dansPanier[l.itemId] || 0) + (Number(l.qty) || 0)); });
        $('#cs-articles').innerHTML = vus.length
          ? C.enLot(() => vus.map(a => {
            const st = a.tracked ? stockIci(a) : null;
            const n = dansPanier[a.id] || 0;
            // (1.317.0) La tuile dit le prix du client choisi (sa liste de prix), comme la ligne qu'elle posera.
            const p = C.prixAuComptoir(avecClients(), a, company(), s.clientId, C.today());
            const prix = Number(a.unitPrice) > 0 ? C.money(p.ttc, cur) : '', barre = p.avant != null ? C.money(p.avant, cur) : '';
            // Le stock d'une tuile : « Rupture », « Reste 2 » sous le seuil d'alerte de l'article (3 sans seuil), sinon le stock.
            const bas = st && st.qty > 0 && st.qty <= st.seuil;
            // (1.390.423) Avec plusieurs magasins, c'est le stock de CELUI-CI ; plus rien ici, la tuile dit qui en a.
            const chezLesAutres = st && st.qty <= 0 && st.ailleurs.length ? ailleursEnMots(st) : '';
            const stock = !st ? '' : st.qty <= 0 ? `<span class="cs-art-stock rupture">${chezLesAutres ? 'Rupture ici' : 'Rupture'}</span>` : `<span class="cs-art-stock${bas ? ' bas' : ''}">${bas ? 'Reste' : 'Stock'} ${pct(st.qty)}</span>`;
            return `<button type="button" class="cs-art${n ? ' dans' : ''}" data-art="${h(a.id)}" role="listitem" aria-label="${h(a.label)}, ${prix ? h(prix) : 'prix à fixer'}${n ? `, ${pct(n)} dans le ticket` : ''}">
              <span class="cs-art-tete"><span class="ct-pastille${a.photo ? ' photo' : ''}"${a.photo ? ` data-photo="${h(a.photo)}"` : ''} style="--teinte:${teinte(a.famille || a.label)}" aria-hidden="true">${h(initiales(a.label))}</span><span class="cs-art-nom">${h(a.label)}</span></span>
              <span class="cs-art-pied">${prix ? `<span class="cs-art-prix${barre ? ' promo' : ''}">${prix}</span>${barre ? `<s class="cs-art-avant">${barre}</s>` : ''}` : '<span class="cs-art-prix warn-text">prix à fixer</span>'}${stock}</span>${chezLesAutres ? `<span class="cs-art-ailleurs" title="${h(chezLesAutres)}">${h(chezLesAutres)}</span>` : ''}
              ${n ? `<span class="ct-badge" aria-hidden="true">${pct(n)}</span>` : ''}
            </button>`;
          }).join('')) + (liste.length > vus.length ? `<p class="small muted cs-plus">${liste.length - vus.length > 1 ? `${liste.length - vus.length} autres articles` : '1 autre article'} : précise la recherche.</p>` : '')
          : `<p class="small muted">Aucun article ne correspond à « ${h(q)} ».${peutEcrireDossier('catalog') ? ' <button type="button" class="btn btn-sm" id="cs-creer-art">+ Créer cet article</button>' : ' Le catalogue se complète par le propriétaire ou un administrateur.'}</p>`;
        // (1.390.370) Les photos arrivent après la tuile : ses initiales tiennent leur place, et restent si la photo ne vient pas.
        const photographies = vus.filter(a => a.photo);
        if (photographies.length && bridge.photosArticles) void bridge.photosArticles(photographies).then(lues => {
          $$('#cs-articles [data-photo]').forEach(p => { const u = lues[p.dataset.photo]; if (u && !p.firstElementChild) { const i = new Image(); i.alt = ''; i.src = u; p.replaceChildren(i); } });
        });
        // À la souris, le curseur revient au champ du haut après chaque tuile (la douchette reste prête) ; au doigt, non :
        // le clavier de l'écran s'ouvrirait. Une frappe de la douchette y arrive quand même (voir `caisseClavier`).
        $$('#cs-articles [data-art]').forEach(b => { b.onclick = () => { ajouter(articles.find(a => a.id === b.dataset.art)); if (window.matchMedia('(pointer: fine)').matches) scan(); }; });
        if ($('#cs-creer-art')) $('#cs-creer-art').onclick = () => {
          const code = C.normCode(q) && /\d{4,}/.test(q) ? q : '';
          // (1.356.0) Une CRÉATION : la fiche s'ouvrait « Modifier la prestation », avec « Supprimer », et l'article
          // enregistré n'entrait pas au catalogue (le croissant vendu, jamais rangé, à recréer le lendemain).
          catalogForm(articleNeuf(code ? { code } : { label: q }), it => { if (it) { s.q = ''; ajouter(it); vers('#/caisse')(); } }, { creation: true, titre: 'Nouvel article', comptoir: true });
        };
      };
      const ajouter = (it, n) => {
        if (!it) return;
        const qte = n || s.multiple || 1;
        s.multiple = 0; direMultiple();
        // Un article sans prix ne part pas gratuitement : sa fiche s'ouvre pour qu'on le fixe, et il
        // entre dans le ticket une fois le prix enregistré (la même règle que `motifEncaissement`).
        if (!(Number(it.unitPrice) > 0)) {
          toast(`« ${it.label} » n'a pas encore de prix : fixe-le, il entrera dans le ticket.`);
          catalogForm(it, maj => { if (maj && Number(maj.unitPrice) > 0) ajouter(maj, qte); vers('#/caisse')(); }, { focus: 'unitPrice' });
          return;
        }
        const deja = s.panier.find(l => l.itemId === it.id);
        if (deja) deja.qty = C.round3((Number(deja.qty) || 0) + qte);
        else s.panier.push({ ...C.ligneDePanier(it, company()), qty: qte });
        s.vise = deja ? s.panier.indexOf(deja) : s.panier.length - 1;
        drawTicket();
        drawArticles();
      };
      // « 3 * » tapé avant de scanner : la pastille du champ le dit, jusqu'à l'article suivant.
      const direMultiple = () => { const e = $('.ct-pret'); if (e) { e.textContent = s.multiple ? `× ${pct(s.multiple)} au prochain` : 'Douchette prête'; e.classList.toggle('multiple', !!s.multiple); } };
      const changerQte = (i, q) => {
        if (!s.panier[i]) return;
        if (!(q > 0)) s.panier.splice(i, 1); else { s.panier[i].qty = C.round3(q); s.vise = i; }
        // (1.390.390) Le dernier article retiré, cette vente est finie : l'accord part avec elle, et la remise qu'il portait.
        if (!s.panier.length && accordRemise) { accordRemise = null; s.remise = ''; }
        drawTicket(); drawArticles();
      };
      // Ce qui empêche d'aller au paiement : la session, puis le panier. Sans compte de caisse, la carte et le chèque
      // restent possibles : le paiement le dit pour les espèces.
      const motifDuPanier = () => {
        const { verses } = partsIci(), o = mode => ({ mode, recu: '', remise: remiseIci(), verses });
        const m = motifSession() || C.motifEncaissement(data, company(), s.panier, o('especes'));
        return m && !C.comptesDeCaisse(data).especes && !motifSession() && !C.motifEncaissement(data, company(), s.panier, o('carte')) ? '' : m;
      };
      // (1.390.386, S25) Une remise au-delà de celle permise demande l'accord d'un responsable quand on la fait, avant que le prix ne
      // s'affiche : le code n'était demandé qu'à « Valider », le prix annoncé et l'argent déjà reçu. Sans accord, rien ne change.
      const poserLaRemise = (poser, remettre) => {
        poser();
        const taux = C.remiseLaPlusForte(s.panier, s.remise), plafond = Number(company().remiseCaisseAuDela) || 0, dit = x => `${String(x).replace('.', ',')} %`;
        // (Au-delà de 100 %, la phrase sous le ticket le refuse déjà : rien à approuver.)
        if (!(taux > plafond) || taux > 100 || bridge.droitsDossier().responsable || (accordRemise && taux <= accordRemise.taux)) { drawTicket(); return; }
        remettre(); drawTicket();
        demanderResponsable(`Remise de ${dit(taux)}`, `Au-delà de ${dit(plafond)}, une remise se fait avec l'accord d'un responsable présent. Il tape son code sur ce poste, et le ticket portera son nom.`, a => {
          accordRemise = Object.assign(a, { taux });
          poser(); drawTicket(); scan();
          toast(`Remise de ${dit(taux)} accordée par ${a.nom}.`);
        });
      };
      const drawTicket = () => {
        // (1.317.0) Chaque ligne prend le prix d'une facture au même client : sa liste de prix, le palier de sa quantité.
        C.prixDuPanier(avecClients(), s.panier, s.clientId, C.today());
        // (1.390.390) Chaque ligne se souvient, dès qu'elle est posée, de ce qui a fait son prix : quel que soit le chemin par lequel un
        // prix neuf arrive (la relecture, un enregistrement fusionné, la page rouverte), le client garde celui qu'il a vu.
        s.panier.forEach(l => { if (l.itemId && !l.gele) l.gele = C.figerLArticle(avecClients(), l.itemId, s.clientId); });
        const p = partsIci();
        const t = C.totauxDuPanier(s.panier, company(), { recu: '', remise: remiseIci(), verses: p.verses });
        const motif = motifDuPanier();
        // Le panier est bon, la caisse ouverte : seul le compte manque (la carte, elle, bute sur la banque absente).
        const sansCompte = !motifSession() && !C.comptesDeCaisse(data).especes
          && C.motifEncaissement(data, company(), s.panier, { mode: 'carte', recu: '', remise: remiseIci() }) === C.MOTIF_SANS_BANQUE;
        lireFidelite(drawTicket);
        const rec = recompense(), fid = s.fid && s.fid.client === s.clientId && s.fid.actif ? s.fid : null;
        const tSans = rec ? C.totauxDuPanier(s.panier, company(), { recu: '', remise: s.remise }) : t;
        const encore = fid ? C.recompensesPossibles(s.panier, company(), s.remise, fid) > (s.recompenses || 0) : false;
        const attente = s.attente || [];
        // Ce que la ligne dirait au prix d'aujourd'hui : différent, elle garde le sien, et le dit.
        const prixGarde = l => !!l.gele && C.prixDuPanier(avecClients(), [{ ...l, gele: null }], s.clientId, C.today())[0].unitPrice !== l.unitPrice;
        // (1.390.423) Plusieurs magasins : la ligne qui prend plus que ce qui est ici dit ce qui reste, et qui en a.
        const manqueIci = l => {
          const a = l.itemId && plusieursMagasins() && data.catalog.find(x => x.id === l.itemId);
          if (!a || !a.tracked) return '';
          const st = stockIci(a), reste = Math.max(0, st.qty);
          return s.panier.reduce((n, x) => n + (x.itemId === l.itemId ? Number(x.qty) || 0 : 0), 0) <= reste ? ''
            : `<span class="ct-manque">${reste ? `Il en reste ${h(pct(reste))} ici` : 'Plus rien ici'}${st.ailleurs.length ? ` · ${h(ailleursEnMots(st))}` : ''}</span>`;
        };
        const client = s.clientId ? nomDuClient(s.clientId) : '';
        // Au téléphone (caisse.css), le ticket se tient replié en bas de l'écran, sous les tuiles ; « Tout voir » le déplie.
        $('#cs-ticket').classList.toggle('ouvert', !!s.ticketOuvert);
        $('#cs-ticket').innerHTML = `<button type="button" class="ct-tirer" id="cs-ticket-tirer" aria-expanded="${!!s.ticketOuvert}"><b>Ticket · ${h(pl(nbArticles(), 'article'))}</b><span>${s.ticketOuvert ? 'Replier' : 'Tout voir'}</span></button>
          <div class="ct-ticket-tete">
            <button type="button" class="ct-client" id="cs-client-bouton">${ICONES.client}<span><small>Client</small><b>${h(client || 'Vente au comptoir')}</b></span><span aria-hidden="true" class="ct-chevron">›</span></button>
            <button type="button" class="ct-bouton carre" id="cs-attente" aria-label="Mettre la vente en attente" ${s.panier.length || s.echange ? '' : 'disabled'}>${ICONES.pause}</button>
            ${/* L'horloge garde sa place, vide ou non : en apparaissant, elle aurait poussé « pause » sous le doigt. */''}
            <button type="button" class="ct-bouton carre ct-horloge" id="cs-reprendre" ${attente.length ? `aria-label="${h(pl(attente.length, 'vente'))} en attente : en reprendre une"` : 'style="visibility:hidden" aria-hidden="true" tabindex="-1"'}>${ICONES.horloge}<span class="ct-nb" aria-hidden="true">${attente.length || 0}</span></button>
          </div>
          <div class="cs-zone ct-lignes" id="cs-zone">${s.panier.length ? s.panier.map((l, i) => {
            const tl = t.lines[i] || { ttc: 0 };
            const unite = C.prixUnitaireTtc(l, tl.ttc), mesure = ['kg', 'g'].includes(l.unit) ? `le ${l.unit}` : 'l\'unité';
            return `<div class="ct-ligne" data-ligne="${i}">
              <button type="button" class="ct-ligne-nom" data-nom="${i}" aria-label="${h(l.label)} : remise sur cette ligne"><b><span class="ct-q">${pct(l.qty)} × </span>${h(l.label)}</b><small>${C.money(unite, cur)} ${mesure}${Number(l.discount) ? ` · <em>remise ${pct(l.discount)} %</em>` : ''}${l.prixSource === 'promo' ? ` · <em>${h(l.prixListe || 'promotion')}</em>, au lieu de ${C.money(C.prixUnitaireTtc(l, C.computeTotals({ type: 'facture', applyStamp: false, prixTtc: true, lines: [{ ...l, unitPrice: l.prixAvant }] }, company()).lines[0].ttc), cur)}` : l.prixSource === 'liste' ? ` · prix « ${h(l.prixListe || 'du client')} »` : l.prixSource === 'palier' ? ' · prix par quantité' : ''}${prixGarde(l) ? ' · prix gardé, il vient de changer' : ''}</small>${manqueIci(l)}</button>
              <div class="ct-pas"><button type="button" data-moins="${i}" aria-label="Un ${h(l.label)} de moins">−</button><button type="button" class="ct-qte${pct(l.qty).length > 3 ? ' long' : ''}" data-qte="${i}" aria-label="Quantité de ${h(l.label)} : ${pct(l.qty)}, à toucher pour la taper">${pct(l.qty)}</button><button type="button" data-plus="${i}" aria-label="Un ${h(l.label)} de plus">+</button></div>
              <b class="ct-ligne-total">${C.money(tl.ttc, cur)}</b></div>`;
          }).join('') : `<div class="ct-vide">${ICONES.scan}${s.echange ? `<b>Que prend-il à la place ? ${info('cs.echange')}</b><span>L'article repris lui donne ${C.money(s.echange.montant, cur)} : scanne ou touche ce qu'il choisit.</span>` : '<b>Le ticket est vide</b><span>Scanne ou touche un article : il s\'ajoute ici.</span>'}</div>`}${(s.cherchees || []).filter(x => x.ticket === s.panier).map(x => `<p class="ct-cherchee" role="status">Je cherche « ${h(x.q)} »…</p>`).join('')}</div>
          <div class="ct-ticket-pied">
            <div class="ct-gestes-ticket">
              <button type="button" class="ct-bouton" id="cs-remise-bouton" ${s.panier.length ? '' : 'disabled'}>${s.remise ? `Remise ${h(String(s.remise).replace('.', ','))} %` : '% Remise'}</button>
              <button type="button" class="ct-bouton danger" id="cs-vider" ${s.panier.length || s.echange ? '' : 'disabled'}>Annuler ${s.echange ? "l'échange" : 'le ticket'}</button>
            </div>
            <div class="ct-sous" id="cs-ligne-remise"${tSans.discount ? '' : ' style="visibility:hidden" aria-hidden="true"'}><span>Remise ${h(String(s.remise || '0').replace('.', ','))} %</span><span>− ${C.money(tSans.remiseTtc, cur)}</span></div>
            ${fid ? `<div class="ct-sous ct-fidelite" id="cs-fidelite"><span>Fidélité ${info('cs.fidelite')} : ${h(pl(Math.max(0, fid.solde - (rec ? rec.points : 0)), 'point'))}${rec ? `, ${rec.points} utilisés` : ''}</span>${rec ? `<b>− ${C.money(C.round3(tSans.netToPay - t.netToPay), cur)}</b><button type="button" id="cs-fid-retirer" aria-label="Retirer la récompense">×</button>` : ''}${encore ? `<button type="button" class="ct-fid-prendre" id="cs-fid-prendre">− ${C.money(fid.valeur, cur)} pour ${fid.seuil} points</button>` : ''}</div>` : ''}
            <div class="ct-sous"><span>${h(pl(nbArticles(), 'article'))}</span><span>dont TVA ${C.money(t.totalVAT, cur)}${t.stamp ? ` · timbre ${C.money(t.stamp, cur)}` : ''}</span></div>
            <div class="ct-total"><span>Total ${info('cs.ticket')}</span><b id="cs-total" style="--n:${C.money(t.netToPay, cur).length}">${C.money(t.netToPay, cur)}</b></div>
            ${s.echange ? `<div class="ct-sous ct-echange" id="cs-echange"><span>Article repris, avoir ${h(s.echange.avoir)}</span><b>− ${C.money(s.echange.montant, cur)}</b></div>` : ''}
            <p class="cs-motif" id="cs-motif">${s.panier.length && motif ? h(motifDuRole(motif)) : ''}${s.panier.length && motif && sansCompte && peutComptes() ? ' <button type="button" class="btn btn-sm" id="cs-creer-caisse">Créer la caisse</button>' : ''}</p>
            <button type="button" class="ct-principal cs-encaisser" id="cs-encaisser" ${motif ? 'disabled' : ''}>${p.couvre && s.panier.length ? (p.aRendre ? `Échanger · rendre ${C.money(p.aRendre, cur)}` : 'Échanger, rien à payer') : `Encaisser${p.verses.length ? ' le reste' : ''}${s.panier.length ? `<span class="ct-combien"> ${p.verses.length ? '· ' : ''}${C.money(Math.max(0, t.reste), cur)}</span>` : ''}`}</button>
          </div>`;
        $('#cs-ticket-tirer').onclick = () => { s.ticketOuvert = !s.ticketOuvert; drawTicket(); };
        $('#cs-client-bouton').onclick = choisirClient;
        if ($('#cs-fid-prendre')) $('#cs-fid-prendre').onclick = () => { s.recompenses = (rec ? rec.points / fid.seuil : 0) + 1; drawTicket(); };
        if ($('#cs-fid-retirer')) $('#cs-fid-retirer').onclick = () => { s.recompenses = 0; drawTicket(); };
        $('#cs-attente').onclick = mettreEnAttente;
        if (attente.length) $('#cs-reprendre').onclick = reprendreAttente;
        $$('[data-moins]', $('#cs-ticket')).forEach(b => { b.onclick = () => { const i = Number(b.dataset.moins); changerQte(i, C.round3((Number(s.panier[i].qty) || 0) - 1)); }; });
        $$('[data-plus]', $('#cs-ticket')).forEach(b => { b.onclick = () => { const i = Number(b.dataset.plus); changerQte(i, C.round3((Number(s.panier[i].qty) || 0) + 1)); }; });
        $$('[data-qte]', $('#cs-ticket')).forEach(b => { b.onclick = () => {
          const i = Number(b.dataset.qte), l = s.panier[i];
          pave(`Quantité : ${l.label}`, l.qty, { aide: '0 retire la ligne du ticket.' }, v => {
            const q = Number(String(v || '0').replace(/\s/g, '').replace(',', '.'));
            if (!isFinite(q) || q < 0) { toast('Une quantité s\'écrit comme 3 ou 2,5.', true); return; }
            changerQte(i, q);
          });
        }; });
        // Toucher le nom d'un article : la remise de CETTE ligne (le pain de la veille à moitié prix), en plus de celle du ticket.
        $$('[data-nom]', $('#cs-ticket')).forEach(b => { b.onclick = () => {
          const l = s.panier[Number(b.dataset.nom)];
          pave(`Remise sur ${l.label} (%)`, l.discount || '', { aide: 'Un pourcentage sur cette ligne seulement : 50, ou 7,5. Vide ou 0 : aucune remise.' }, v => {
            const r = Number(String(v || '0').replace(/\s/g, '').replace(',', '.'));
            if (!(r >= 0 && r <= 100)) { toast('La remise d\'une ligne est un pourcentage entre 0 et 100.', true); return; }
            const avant = l.discount, poser = x => { if (x) l.discount = x; else delete l.discount; };
            poserLaRemise(() => poser(r), () => poser(avant));
          });
        }; });
        $('#cs-remise-bouton').onclick = () => pave('Remise sur le ticket (%)', s.remise, { aide: 'Un pourcentage du ticket entier : 10, ou 7,5. Vide ou 0 : aucune remise.' }, v => {
          const avant = s.remise;
          poserLaRemise(() => { s.remise = v === '0' ? '' : v; }, () => { s.remise = avant; });
        });
        // Annuler le ticket se répare : « Annuler » sur le bandeau remet le panier tel qu'il était.
        $('#cs-vider').onclick = () => {
          const avant = Object.assign(laVente(), { panier: s.panier.slice() });
          // L'avoir est fait : renoncer à l'échange, c'est rendre l'argent. Cela se dit avant, et se confirme.
          if (s.echange) {
            void renoncerALEchange(avant).then(oui => {
              if (!oui) return;
              viderLaVente(); drawTicket(); drawArticles(); scan();
            });
            return;
          }
          viderLaVente();
          drawTicket(); drawArticles(); scan();
          // Un client qui avait déjà donné une part la reprend : on le dit, avec ce qu'il faut rendre et comment.
          toastUndo(avant.verses.length ? `Ticket annulé : rends au client ${aRendreEnClair(avant.verses)}.` : 'Ticket annulé.', () => { poserLaVente(avant); drawTicket(); drawArticles(); }, 'Reprendre le ticket');
        };
        $('#cs-encaisser').onclick = versPaiement;
        if ($('#cs-creer-caisse')) $('#cs-creer-caisse').onclick = () => creerCaisse(() => drawTicket());
        // La ligne qu'on vient de scanner reste sous les yeux, même au-delà de ce que la zone montre.
        const z = $('#cs-zone'), tr = s.vise != null && z ? $$('.ct-ligne', z)[s.vise] : null;
        if (tr) { const bas = tr.offsetTop + tr.offsetHeight; if (bas > z.scrollTop + z.clientHeight) z.scrollTop = bas - z.clientHeight; }
        else if (z && !s.ticketOuvert && window.matchMedia('(max-width: 760px)').matches) z.scrollTop = z.scrollHeight;   // (1.390.429) replié, une ligne se lit (trois sur un écran haut) : les dernières
        s.vise = null;
        garderLaVente();
        ecranClient(s.panier.length ? 'vente' : 'repos');
      };
      // Le client : une liste à toucher, avec sa recherche ; « Vente au comptoir » en tête.
      const choisirClient = () => fenetreClient(() => { drawTicket(); drawArticles(); });
      // Une vente mise en attente (le client est allé chercher un article) : elle reste en mémoire sur ce poste, comme le
      // panier, jamais au serveur — un panier n'est pas une pièce.
      const mettreEnAttente = () => {
        if (!s.panier.length && !s.echange) return;
        s.attente = (s.attente || []).concat([Object.assign(laVente(), { le: Date.now() })]);
        viderLaVente();
        drawTicket(); drawArticles(); scan();
        toast('Vente mise en attente : le bouton de l\'horloge la reprend.');
      };
      // L'argent d'un échange qui ne se fait pas : l'avoir existe, les espèces se rendent au client.
      const renoncerALEchange = async v => {
        const autres = (v.verses || []).filter(x => x.mode !== 'especes');
        const especes = C.round3(v.echange.montant + (v.verses || []).filter(x => x.mode === 'especes').reduce((x, y) => x + y.montant, 0));
        const oui = await confirmDialog(`L'article est déjà repris (avoir ${v.echange.avoir}) : rends au client ${C.money(especes, cur)} en espèces${autres.length ? `, et ${aRendreEnClair(autres)}` : ''}.`, 'Argent rendu', false, { titre: 'Annuler l\'échange ?', annuler: 'Continuer l\'échange' });
        if (oui) { ouvrirLeTiroir({ siReglee: true }); toast('Échange annulé : l\'argent est rendu au client.'); }
        return oui;
      };
      const reprendreAttente = () => {
        const liste = s.attente || [];
        modal(`<h2>Les ventes en attente</h2>
          <div class="ct-attentes">${liste.map((a, i) => {
            const t = C.totauxDuPanier(a.panier || [], company(), { recu: '', remise: a.remise });
            const n = C.nombreDArticles(a.panier);
            const noms = (a.panier || []).map(l => l.label);
            return `<div class="ct-attente"><span><b>${a.echange ? `Échange (avoir ${h(a.echange.avoir)}, ${C.money(a.echange.montant, cur)})${noms.length ? ' : ' : ''}` : ''}${h(noms.slice(0, 2).join(', '))}${noms.length > 2 ? ` et ${noms.length - 2} autre${noms.length > 3 ? 's' : ''}` : ''}</b><br><small>${h(new Date(a.le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))} · ${h(pl(n, 'article'))} · ${C.money(t.netToPay, cur)}${(a.verses || []).length ? ` · déjà donné : ${h(versesEnClair(a.verses))}` : ''}${a.clientId ? ` · ${h(nomDuClient(a.clientId))}` : ''}</small></span>
              <button type="button" class="btn" data-oublier="${i}">Abandonner</button><button type="button" class="btn btn-primary" data-reprendre="${i}">Reprendre</button></div>`;
          }).join('')}</div>
          ${s.panier.length || s.echange ? '<p class="small muted">Le ticket en cours passe en attente à sa place.</p>' : ''}
          <div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`,
        (root, close) => {
          $('[data-close]', root).onclick = close;
          $$('[data-reprendre]', root).forEach(b => { b.onclick = () => {
            const l = (s.attente || []).slice(); const [a] = l.splice(Number(b.dataset.reprendre), 1);
            if (s.panier.length || s.echange) l.push(Object.assign(laVente(), { le: Date.now() }));
            s.attente = l;
            poserLaVente(a);
            close(); drawTicket(); drawArticles();
          }; });
          $$('[data-oublier]', root).forEach(b => { b.onclick = () => {
            const avant = (s.attente || []).slice();
            const l = avant.slice(); const [a] = l.splice(Number(b.dataset.oublier), 1);
            if (a.echange) { close(); void renoncerALEchange(a).then(oui => { if (oui) { s.attente = l; drawTicket(); } }); return; }
            s.attente = l;
            close(); drawTicket();
            toastUndo('Vente en attente abandonnée.', () => { s.attente = avant; drawTicket(); });
          }; });
        }, null, { garde: false });
      };
      // Un article hors du Catalogue (une réparation, un article sans fiche) : son nom, son prix TTC, sa TVA. Il part sur
      // le ticket comme une ligne libre ; il ne crée rien au Catalogue et ne sort rien du stock.
      const articleLibre = () => {
        const assujetti = C.assujettiTVA(company());
        // (1.390.386, S29) La broche ancienne partait en « prestations de services », sans un mot : une ligne sans fiche ne dit pas ce
        // qu'elle est. La caisse le demande, et propose ce que la fiche d'un article créé ici propose (1.356.0). À VÉRIFIER.
        const nature = C.natureProposee(company(), true);
        modal(`<h2>Article libre</h2>
          <form id="al" class="grid-2">
            <label class="field span-2">${lbl('Désignation', 'cs.libre')}<input type="text" name="label" placeholder="Article divers" autocomplete="off"></label>
            <label class="field obligatoire"><span>Prix TTC (${h(C.normCurrency(cur))})</span><input type="text" inputmode="decimal" class="num" name="ttc" autocomplete="off"></label>
            <label class="field"${assujetti ? '' : ' hidden'}>TVA<select name="tva">${C.VAT_RATES.map(r => `<option value="${r}" ${r === 19 ? 'selected' : ''}>${r}%</option>`).join('')}</select></label>
            <label class="field span-2">${lbl('C\'est', 'cat.nature')}<select name="nature">${[['marchandises', 'Une marchandise'], ['produits', 'Un produit que tu fabriques'], ['services', 'Un service (une retouche, une réparation)']].map(([k, l]) => `<option value="${k}" ${k === nature ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          </form>
          <p class="small warn-text" role="alert" id="al-refus"></p>
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="al-ok">Ajouter au ticket</button></div>`,
        (root, close) => {
          $('#al-ok', root).onclick = () => {
            const v = formValues($('#al', root));
            const taux = C.ligneDePanier({ vatRate: Number(v.tva) || 0 }, company()).vatRate;
            // Le prix TTC tapé est celui que le client paie (1.390.386) : la ligne en porte le HT à six décimales.
            const r = C.calculPrix({ mode: 'ttc', valeur: v.ttc, tva: taux, decimales: C.decimalsFor(cur) });
            if (!r.ok) { $('#al-refus', root).textContent = 'Tape le prix TTC, comme 12 ou 12,500.'; $('[name=ttc]', root).focus(); return; }
            s.panier.push({ itemId: '', label: String(v.label || '').trim() || 'Article divers', unit: '', qty: 1, unitPrice: C.htDeTtc(r.cible, taux), vatRate: taux, ...(v.nature === 'services' ? {} : { nature: v.nature }) });
            s.vise = s.panier.length - 1;
            close(); drawTicket(); drawArticles();
          };
        });
      };
      const versPaiement = () => {
        const motif = motifDuPanier();
        if (motif) { toast(motifDuRole(motif), true); return; }
        // Chaque vente commence en espèces : la précédente payée par carte ne décide pas de celle-ci (vu sur le serveur
        // d'essai le 05/10/2026 : la vente suivante restait sur « Carte », et le tiroir ne serait pas tombé juste).
        s.mode = 'especes'; s.recu = ''; s.ecran = 'paiement';
        drawVendre();
      };
      $('#cs-libre').onclick = articleLibre;
      const scanIn = $('#cs-scan');
      scanIn.oninput = () => { s.q = scanIn.value; drawFamilles(); drawArticles(); };
      scanIn.onkeydown = e => {
        if (e.key === 'Escape' && scanIn.value) { e.preventDefault(); e.stopPropagation(); scanIn.value = ''; s.q = ''; drawFamilles(); drawArticles(); return; }
        if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        lireLeChamp();
      };
      const lireLeChamp = () => {
        const m = C.lireMultiple(scanIn.value), q = m.reste;
        if (!q && m.sans) return;
        if (!q) { s.multiple = m.qty; scanIn.value = ''; s.q = ''; drawArticles(); direMultiple(); return; }
        // L'étiquette d'une balance porte l'article et son poids.
        const pese = C.articleParCode(data, q) ? null : C.etiquetteDeBalance(data, q);
        if (pese) { scanIn.value = ''; s.q = ''; ajouter(pese.article, pese.qty); drawFamilles(); drawArticles(); return; }
        // Un code connu désigne UN article ; sinon un seul résultat de recherche fait l'affaire. Plusieurs
        // résultats : la liste reste filtrée, on choisit d'un clic.
        const parCode = C.articleParCode(data, q);
        const liste = parCode ? [parCode] : articles.filter(a => C.correspondRecherche(`${a.label} ${a.code || ''}`, q));
        if (liste.length === 1) { scanIn.value = ''; s.q = ''; ajouter(liste[0], m.sans ? 0 : m.qty); drawFamilles(); drawArticles(); }
        else if (!liste.length) void redemander(q, m.sans ? s.multiple || 0 : m.qty);
      };
      // (1.390.386, S3) Un code inconnu ici l'est peut-être depuis cinq minutes seulement : la caisse redemande au serveur avant de
      // dire non. Le champ se vide aussitôt (la douchette tape déjà l'article suivant, qui s'ajoutait au bout du code) ; le code
      // revient, sélectionné, si personne ne le porte : « + Créer cet article » reste sous la main. Un nom cherché reste écrit.
      // (1.390.399, S42) La recherche appartient au ticket où elle a commencé : il le dit, et l'article n'entre qu'en lui. Ticket annulé,
      // encaissé ou mis en attente entre-temps : l'article tombait dans la vente du client suivant.
      const redemander = async (q, qte) => {
        s.multiple = 0; direMultiple();
        if (/^\S*\d\S*$/.test(q)) { scanIn.value = ''; s.q = ''; drawFamilles(); drawArticles(); }
        const cherche = { q, ticket: s.panier }, redire = () => { if ($('#cs-zone')) drawTicket(); };
        s.cherchees = [...(s.cherchees || []), cherche]; redire();
        const r = await suivreLeCatalogue(true).catch(() => null);
        s.cherchees = s.cherchees.filter(x => x !== cherche); redire();
        const lu = C.articleParCode(data, q), pese = lu ? null : C.etiquetteDeBalance(data, q);
        const memeTicket = s.panier === cherche.ticket;
        if ((lu || pese) && !memeTicket) { toast(`« ${(lu || pese.article).label} » vient d'arriver au catalogue, après le ticket où tu l'as scanné : il n'est dans aucun. Scanne-le de nouveau si ce client le prend.`); return; }
        if ((lu || pese) && $('#cs-articles')) { ajouter(lu || pese.article, pese ? pese.qty : qte); return; }
        if (lu || pese) { toast(`« ${(lu || pese.article).label} » vient d'arriver au catalogue : scanne-le de nouveau.`); return; }
        toast(r || !bridge.nouveautesDeCaisse ? `Aucun article ne porte le code « ${q} ».` : `Aucun article ne porte le code « ${q} » sur ce poste, et le réseau manque : s'il vient d'être créé, il arrive au retour du réseau.`, true);
        const champ = $('#cs-scan');
        if (!champ || champ.value || !memeTicket) return;
        champ.value = q; s.q = q; drawFamilles(); drawArticles();
        if (document.activeElement === champ) champ.select();
      };
      // Ce que la caisse vient d'adopter : les tuiles et le ticket se redessinent, le champ de la douchette ne bouge pas.
      rafraichirLaVente = () => { articles = lireArticles(); rangerLesArticles(); drawFamilles(); drawArticles(); drawTicket(); };
      drawFamilles(); drawArticles(); drawTicket(); direMultiple();
      // (1.390.391) Le code scanné au paiement entre ici, par le même chemin qu'au champ de la douchette.
      if (s.codeAuTicket) { scanIn.value = s.codeAuTicket; s.codeAuTicket = ''; lireLeChamp(); }
      if (window.matchMedia('(pointer: fine)').matches) scan();
      proposerLaVisite();
    };
    // (1.390.386, S16) La visite de la caisse se propose sur l'écran de vente, le ticket vide, avant la première vente : jamais sur
    // un ticket en cours, ni sur la carte d'ouverture, dont elle ne dirait rien.
    const proposerLaVisite = () => { if (caisseEtat && vueDeSession() === 'vente' && $('#cs-articles') && !s.panier.length && !s.echange && !s.dernierId) o.inviter(); };
    // ---- Encaisser : le mode, ce que le client donne, la monnaie ----
    // (1.390.367) En plusieurs fois : une part en espèces, le reste par carte… Chaque part donnée se lit et se retire ;
    // « À payer » devient ce qui reste. Rien n'est encaissé avant « Valider » : le ticket part entier, avec ses paiements.
    const NOMS_MODES = { especes: 'espèces', carte: 'carte', cheque: 'chèque' };
    // (1.390.371) Le compte du client choisi, lu au serveur : ce qu'il doit déjà, et jusqu'où on lui fait crédit.
    const lireCompte = () => {
      const id = s.clientId;
      if (!id || (s.compte && s.compte.id === id)) return;
      s.compte = { id };
      bridge.compteClient(id).then(c => { if (s.clientId === id) s.compte = Object.assign({ id }, c); }, e => { if (s.clientId === id) s.compte = { id, refus: plainError(e) }; })
        .then(() => { if (s.ecran === 'paiement' && s.mode === 'compte' && $('#cs-paiement')) drawPaiement(); });
    };
    // Ce que dit l'écran d'une vente sur le compte ; `accord` : un responsable présent l'approuve.
    const creditDe = montant => {
      const c = s.compte || {};
      if (c.du == null) return { accord: false };
      const plafond = c.plafond == null ? null : Number(c.plafond);
      return { du: Number(c.du), encours: Number(c.encours), plafond, apres: C.round3(Number(c.encours) + montant), accord: !bridge.droitsDossier().responsable && (plafond == null || C.round3(Number(c.encours) + montant) > plafond + 0.0005) };
    };
    const versesEnClair = l => C.liste(l.map(v => (v.echange ? `${C.money(v.montant, cur)} de l'article repris` : v.mode === 'bon' ? `${C.money(v.montant, cur)} par bon d'achat` : v.mode === 'compte' ? `${C.money(v.montant, cur)} sur son compte` : `${C.money(v.montant, cur)} ${v.mode === 'especes' ? 'en' : 'par'} ${NOMS_MODES[v.mode]}`)));
    // Un bon posé sur un ticket qui ne se fait pas n'a rien perdu : c'est le papier qu'on rend.
    const aRendreEnClair = l => C.liste([...(l.some(v => v.mode !== 'bon') ? [versesEnClair(l.filter(v => v.mode !== 'bon'))] : []), ...(l.some(v => v.mode === 'bon') ? ['son bon d\'achat'] : [])]);
    // (1.390.374) Ce que le client a déjà donné : l'article repris d'un échange d'abord, puis ses paiements.
    const partsIci = () => C.paiementDEchange(s.panier, company(), { remise: remiseIci(), verses: s.verses, echange: s.echange });
    const optionsPaiement = () => {
      const p = partsIci(), commun = { depotId: magasinIci(), remise: remiseIci(), verses: p.verses, clientId: s.clientId, echange: s.echange, fidelite: recompense() };
      return p.couvre ? { ...commun, mode: 'especes', recu: p.recu } : { ...commun, mode: s.mode, recu: s.mode === 'compte' ? '' : s.recu };
    };
    const drawPaiement = () => {
      const p = partsIci();
      const t = C.totauxDuPanier(s.panier, company(), { recu: '', remise: remiseIci(), verses: p.verses });
      if (p.couvre) s.mode = 'especes';
      const especes = s.mode === 'especes', compte = s.mode === 'compte', fini = p.couvre || (p.verses.length > 0 && !t.reste);
      if (compte) lireCompte();
      const cr = compte && s.clientId ? creditDe(t.reste) : null;
      const dec = C.decimalsFor(cur);
      const rec = recompense(), tSans = rec ? C.totauxDuPanier(s.panier, company(), { recu: '', remise: s.remise }) : t;
      const remiseDuRecap = tSans.discount ? C.money(tSans.remiseTtc, cur) : '';
      $('#cs-body').innerHTML = `<div class="ct-paiement" id="cs-paiement">
        <section class="ct-recap" aria-label="Le ticket à encaisser">
          <div class="ct-recap-tete"><b>Le ticket</b><small>${h(pl(nbArticles(), 'article'))}</small></div>
          <div class="ct-recap-lignes">${s.panier.map((l, i) => `<div class="ct-recap-ligne"><span><b>${pct(l.qty)} ×</b> ${h(l.label)}</span><b>${C.money((t.lines[i] || {}).ttc || 0, cur)}</b></div>`).join('')}</div>
          <div class="ct-recap-pied">
            ${remiseDuRecap ? `<small><span>Remise ${h(String(s.remise).replace('.', ','))} %</span><span>− ${remiseDuRecap}</span></small>` : ''}
            ${rec ? `<small><span>Fidélité, ${rec.points} points</span><span>− ${C.money(C.round3(tSans.netToPay - t.netToPay), cur)}</span></small>` : ''}
            <small><span>Total HT ${C.money(t.netHT, cur)}</span><span>TVA ${C.money(t.totalVAT, cur)}</span></small>
            <button type="button" class="ct-bouton" id="cs-revenir">‹ Revenir au ticket</button>
          </div>
        </section>
        <section class="ct-payer" aria-label="Encaisser">
          <div class="ct-payer-defile">
          <div class="ct-apayer"><span>${p.couvre ? `À rendre au client <small>la vente fait ${C.money(t.netToPay, cur)}</small>` : p.verses.length ? `Reste à payer <small>sur ${C.money(t.netToPay, cur)}</small>` : 'À payer'}</span><b id="cs-a-payer">${C.money(p.couvre ? p.aRendre : Math.max(0, t.reste), cur)}</b></div>
          ${s.echange || s.verses.length ? `<ul class="ct-verses" id="cs-verses" aria-label="Déjà donné">${s.echange ? `<li class="repris"><span>Article repris</span><b>${C.money(s.echange.montant, cur)}</b></li>` : ''}${s.verses.map((v, i) => `<li><span>${v.mode === 'bon' ? `Bon ${h(codeLisible(v.bon))}` : h(C.MODES_CAISSE.find(m => m[0] === v.mode)[1])}</span><b>${C.money(v.montant, cur)}</b><button type="button" data-verse="${i}" aria-label="Retirer ${h(versesEnClair([v]))}">×</button></li>`).join('')}</ul>` : ''}
          ${p.couvre ? '' : `<div class="ct-modes cs-modes" role="radiogroup" aria-label="Mode de paiement">${C.MODES_CAISSE.concat(bridge.compteClient ? [['compte', 'Sur son compte']] : []).map(([k, l]) =>
            `<button type="button" role="radio" aria-checked="${s.mode === k}" class="cs-mode ct-mode${s.mode === k ? ' on' : ''}" data-mode="${k}">${l}</button>`).join('')}${bridge.bonDeCaisse ? '<button type="button" class="cs-mode ct-mode ct-mode-bon" id="cs-bon">Bon d\'achat…</button>' : ''}</div>`}
          ${p.couvre ? `<div class="ct-autre"><div><b>L'article repris paie tout</b><p>${p.aRendre ? `Il vaut ${C.money(p.recu, cur)}, la vente fait ${C.money(t.netToPay, cur)} : rends ${C.money(p.aRendre, cur)} au client en espèces.` : 'Il vaut exactement le prix de cette vente : rien à payer, rien à rendre.'}</p></div></div>`
            : fini ? '<div class="ct-autre"><div><b>Tout est donné</b><p>Le client a payé le ticket en entier : valide pour l\'encaisser.</p></div></div>' : compte ? `<div class="ct-autre" id="cs-compte-client"><div>
            <b>${s.clientId ? `Sur le compte de ${h(nomDuClient(s.clientId))}` : 'Qui doit cette vente ?'}</b>
            <p>${!s.clientId ? 'Choisis le client : la vente part à son nom, et il la paiera plus tard.'
              : (s.compte || {}).refus ? h(s.compte.refus)
                : cr.du == null ? 'Lecture de son compte…'
                  : `${/* (1.390.404) Ses chèques à venir, ses bons et ses commandes comptent aussi : le total d'abord, ce qu'il peut payer ici ensuite. */''}${cr.encours > cr.du + 0.0005 ? `Il en est à <b>${C.money(cr.encours, cur)}</b>, ${cr.du ? `dont ${C.money(cr.du, cur)} de factures et de tickets à payer` : 'sans facture ni ticket à payer'}` : cr.du ? `Déjà <b>${C.money(cr.du, cur)}</b> sur son compte` : 'Rien sur son compte'}${cr.plafond == null ? ', et sa fiche ne dit pas jusqu\'où lui faire crédit' : `, pour un encours autorisé de ${C.money(cr.plafond, cur)}`}. Avec cette vente : ${C.money(cr.apres, cur)}.${cr.accord ? ' Un responsable présent l\'approuve avec son code.' : ''}`}</p>
            <button type="button" class="ct-bouton" id="cs-choisir-client">${s.clientId ? 'Changer de client' : 'Choisir le client'}</button></div></div>` : `<div class="ct-especes">
            <div class="ct-especes-gauche">
              <div class="ct-montants">
                <label class="ct-recu"><span>${especes ? 'Reçu du client' : s.mode === 'carte' ? 'Montant par carte' : 'Montant du chèque'}</span><input type="text" inputmode="none" class="num" id="cs-recu" value="${h(s.recu)}" placeholder="${especes ? 'facultatif' : h(C.money(t.reste, cur))}" autocomplete="off" aria-label="${especes ? 'Reçu du client' : s.mode === 'carte' ? 'Montant par carte' : 'Montant du chèque'} (${h(C.normCurrency(cur))})"></label>
                <div class="ct-rendre rien" id="cs-rendre-boite" aria-live="polite"><span id="cs-rendre-libelle">À rendre</span><b id="cs-rendu">—</b></div>
              </div>
              ${especes ? '<div class="ct-billets" id="cs-billets"></div>' : ''}
              <p class="ct-aide">${especes ? `Touche la somme que le client donne, ou tape-la.${bridge.ticketEncaisse ? ' Le tiroir s\'ouvre à la validation.' : ''}`
                : s.mode === 'carte' ? 'Passe la carte sur le terminal de paiement, puis valide ici quand il a accepté. Une partie seulement ? Tape son montant.'
                  : 'Le chèque se remet ensuite en banque : il ne va pas dans le tiroir. Une partie seulement ? Tape son montant.'} ${info('cs.recu')}</p>
            </div>
            <div class="ct-pave" id="cs-pave">${PAVE.map(touche).join('')}</div>
          </div>`}
          <p class="cs-motif" id="cs-motif"></p>
          </div>
          <div class="ct-valider-ligne">
            <button type="button" class="ct-bouton" id="cs-partie" disabled>Payer en plusieurs fois</button>
            <div class="ct-pied-colle"><button type="button" class="ct-principal" id="cs-valider">Valider</button></div>
          </div>
        </section>
      </div>`;
      // Les billets proposés : le montant exact, puis les sommes rondes au-dessus du total (par 5, 10, 20, 50, 100, 200).
      if ($('#cs-billets')) {
        const net = t.reste;
        const ronds = [...new Set([5, 10, 20, 50, 100, 200].map(p => Math.ceil((net + 1e-9) / p) * p))].filter(v => v > net).slice(0, 4);
        $('#cs-billets').innerHTML = [`<button type="button" data-billet="${net.toFixed(dec)}">Montant exact</button>`]
          .concat(ronds.map(v => `<button type="button" data-billet="${v}">${v} ${h(C.normCurrency(cur))}</button>`)).join('');
        // Après un billet touché, le pavé tape un nouveau montant (il ne s'ajoute pas au billet).
        $$('#cs-billets [data-billet]').forEach(b => { b.onclick = () => { s.recu = String(b.dataset.billet).replace('.', ','); s.recuNeuf = true; $('#cs-recu').value = s.recu; majPaiement(); }; });
      }
      // Le client change les prix (sa liste) : la vente se redessine avec lui, puis on revient au paiement.
      if ($('#cs-choisir-client')) $('#cs-choisir-client').onclick = () => fenetreClient(() => { s.ecran = 'vente'; drawVendre(); s.ecran = 'paiement'; drawPaiement(); });
      if ($('#cs-recu')) {
        $$('#cs-pave [data-touche]').forEach(b => { b.onclick = () => {
          const k = b.dataset.touche;
          let v = s.recuNeuf ? '' : s.recu || '';
          s.recuNeuf = false;
          if (k === '⌫') v = v.slice(0, -1);
          else if (k === ',') { if (!v.includes(',')) v = (v || '0') + ','; }
          else if (!v.includes(',') || v.length - v.indexOf(',') <= dec) v += k;
          s.recu = v; $('#cs-recu').value = v; majPaiement();
        }; });
        // Le montant reçu se tape aussi au clavier : seules la monnaie et le bouton suivent la frappe (7.17.0).
        $('#cs-recu').oninput = () => { s.recu = $('#cs-recu').value; s.recuNeuf = false; majPaiement(); };
        $('#cs-recu').onkeydown = e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const code = codeAuPaiement($('#cs-recu').value, e.timeStamp);
          rafale.texte = '';
          if (code) scanAuPaiement(code); else encaisser();
        };
      }
      if ($('#cs-bon')) $('#cs-bon').onclick = prendreUnBon;
      accorderLeBon();
      $$('#cs-paiement [data-mode]').forEach(b => { b.onclick = () => { if (s.mode !== b.dataset.mode) s.recu = ''; s.mode = b.dataset.mode; drawPaiement(); }; });
      $$('#cs-verses [data-verse]').forEach(b => { b.onclick = () => { s.verses = s.verses.filter((_, i) => i !== Number(b.dataset.verse)); s.recu = ''; garderLaVente(); drawPaiement(); }; });
      // La part tapée se note, et l'écran repasse sur l'autre moyen pour le reste.
      $('#cs-partie').onclick = () => {
        const m = C.totauxDuPanier(s.panier, company(), optionsPaiement());
        if (!(m.recu > 0 && m.recu < m.reste)) return;
        s.verses = s.verses.concat([{ mode: s.mode, montant: C.round3(m.recu) }]); garderLaVente();
        s.mode = s.mode === 'especes' ? 'carte' : 'especes'; s.recu = '';
        drawPaiement();
      };
      $('#cs-revenir').onclick = () => { s.ecran = 'vente'; drawVendre(); scan(); };
      $('#cs-valider').onclick = encaisser;
      majPaiement();
      if ($('#cs-recu') && window.matchMedia('(pointer: fine)').matches) $('#cs-recu').focus();
    };
    // (1.390.391) Un code scanné au paiement ne vend rien : un article revient au ticket et s'y ajoute, un bon d'achat se prend, le
    // reste se dit et se vide.
    const scanAuPaiement = code => {
      s.recu = ''; s.recuNeuf = false; $('#cs-recu').value = '';
      const article = C.articleParCode(data, code) || (C.etiquetteDeBalance(data, code) || {}).article;
      if (article) { s.codeAuTicket = code; s.ecran = 'vente'; drawVendre(); s.codeAuTicket = ''; if (Number(article.unitPrice) > 0) toast(`« ${article.label} » est ajouté au ticket : rien n'est encaissé, touche « Encaisser » quand il est complet.`); return; }
      majPaiement();
      if (/^\d{8}$/.test(code) && bridge.bonDeCaisse) { void prendreLeBon(code); return; }
      toast(`« ${code} » n'est ni un montant, ni un article, ni un bon d'achat : rien n'est encaissé.`, true);
    };
    // Le bon scanné (ou tapé) paie ce qu'il peut du ticket ; ce qui dépasse reste dessus, pour une autre fois.
    const prendreUnBon = () => pave('Le bon d\'achat du client', '', { entier: true, code: true, bouton: 'Prendre le bon', aide: 'Scanne son code-barres, ou tape les huit chiffres imprimés dessous.' }, v => prendreLeBon(v));
    const prendreLeBon = async v => {
      const code = String(v || '').replace(/\s/g, '');
      // (1.390.386, S28) Un bon refusé rend la main au montant reçu : les chiffres tapés ensuite se perdaient.
      const refuse = t => { toast(t, true); if ($('#cs-recu')) $('#cs-recu').focus(); };
      if (!/^\d{8}$/.test(code)) { refuse('Le numéro d\'un bon d\'achat a huit chiffres : scanne-le, ou relis-les sous le code-barres.'); return; }
      if (s.verses.some(x => x.bon === code)) { refuse('Ce bon est déjà sur le ticket.'); return; }
      let b;
      try { b = await bridge.bonDeCaisse(code); } catch (e) { refuse(plainError(e)); return; }
      if (s.ecran !== 'paiement') return;
      const reste = C.totauxDuPanier(s.panier, company(), { recu: '', remise: remiseIci(), verses: partsIci().verses }).reste;
      const pris = C.round3(Math.min(Number(b.reste), reste));
      if (!(pris > 0)) return;
      s.verses = s.verses.concat([{ mode: 'bon', bon: code, montant: pris }]); s.recu = ''; garderLaVente();
      drawPaiement();
      const garde = C.round3(Number(b.reste) - pris);
      toast(garde > 0 ? `Bon pris : ${C.money(pris, cur)}. Il restera ${C.money(garde, cur)} dessus : rends-le au client.` : `Bon pris : ${C.money(pris, cur)}. Il est dépensé en entier, garde-le.`);
    };
    const majPaiement = () => {
      const especes = s.mode === 'especes';
      const p = partsIci(), t = C.totauxDuPanier(s.panier, company(), optionsPaiement());
      const motif = motifSession() || C.motifEncaissement(data, company(), s.panier, optionsPaiement());
      if ($('#cs-rendu')) {
        const lu = t.recu != null && isFinite(t.recu);
        const manque = lu && t.rendu < 0;
        $('#cs-rendre-boite').className = `ct-rendre${!lu ? ' rien' : manque ? ' manque' : ''}`;
        $('#cs-rendre-libelle').textContent = manque ? (especes ? 'Il manque' : 'Il restera') : especes ? 'À rendre' : 'Il restera';
        $('#cs-rendu').textContent = lu ? C.money(especes ? Math.abs(t.rendu) : Math.max(0, -t.rendu), cur) : especes ? '—' : C.money(0, cur);
      }
      // Moins que le reste : la part se prend, et le reste se paie autrement. Le bouton a sa place, éteint sinon.
      const partie = t.recu > 0 && t.manque > 0 && !motifSession() && (especes ? C.comptesDeCaisse(data).especes : C.comptesDeCaisse(data).banque);
      $('#cs-partie').disabled = !partie || s.mode === 'compte';
      $('#cs-partie').textContent = partie ? `Prendre ${C.money(t.recu, cur)}, puis le reste` : 'Payer en plusieurs fois';
      // Le refus d'un compte qui manque porte le geste qui le règle (7.0.0) : le compte se crée par-dessus la caisse, et
      // le paiement attend.
      const sansCaisse = motif && s.mode === 'especes' && !C.comptesDeCaisse(data).especes;
      $('#cs-motif').innerHTML = motif ? `${h(motifDuRole(motif))}${motif === C.MOTIF_SANS_BANQUE && peutComptes() ? ' <button type="button" class="btn btn-sm" id="cs-creer-banque">Créer mon compte bancaire</button>'
        : sansCaisse && peutComptes() ? ' <button type="button" class="btn btn-sm" id="cs-creer-caisse">Créer la caisse</button>' : ''}` : '';
      if ($('#cs-creer-banque')) $('#cs-creer-banque').onclick = () => accountForm(null, () => drawPaiement(), modeleCompte());
      if ($('#cs-creer-caisse')) $('#cs-creer-caisse').onclick = () => creerCaisse(() => drawPaiement());
      const b = $('#cs-valider');
      b.disabled = !!motif;
      b.textContent = motif ? (t.manque > 0 ? `Il manque ${C.money(t.manque, cur)}` : 'Valider')
        : s.mode === 'compte' && t.reste ? `Mettre ${C.money(t.reste, cur)} sur son compte` : t.rendu > 0 ? `Valider · rendre ${C.money(t.rendu, cur)}` : !p.couvre && p.verses.length && t.reste ? `Valider · ${versesEnClair([{ mode: s.mode, montant: t.reste }])}` : `Valider ${C.money(t.netToPay, cur)}`;
      ecranClient('paiement', { recu: especes && t.recu != null && isFinite(t.recu) ? C.money(t.recu, cur) : '', rendu: especes && t.rendu > 0 ? C.money(t.rendu, cur) : '',
        donne: p.verses.length ? versesEnClair(p.verses) : '', reste: p.verses.length ? C.money(Math.max(0, t.reste), cur) : '' });
    };
    // ---- La monnaie à rendre, en grand ----
    const drawRendu = () => {
      const d = s.dernierId ? data.documents.find(x => x.id === s.dernierId) : null;
      if (!d) { s.ecran = 'vente'; drawVendre(); return; }
      const ca = d.caisse || {};
      const tt = C.computeTotals(d, company());
      const parts = C.paiementsDuTicket(d).map((p, i) => (ca.echange && !i ? { ...p, echange: true } : p)), plusieurs = parts.length > 1;
      const especes = ca.mode === 'especes' || (plusieurs && ca.recu != null);
      const rendu = especes && Number(ca.rendu) > 0 ? Number(ca.rendu) : 0;
      const modeNom = C.nomDuPaiement(d);
      // En espèces avec le montant reçu : la monnaie à rendre (0 si le compte est juste). Sinon (le montant reçu non tapé,
      // la carte, le chèque) : ce qui a été payé — un « 0,000 » en grand ne dirait rien.
      const monnaie = especes && ca.recu != null;
      const credit = Number(ca.surCompte) || 0;
      $('#cs-body').innerHTML = `<div class="ct-rendu" id="cs-rendu-ecran"><div class="ct-rendu-contenu">
        <span class="ct-ok">${ICONES.ok}</span>
        <p class="ct-rendu-titre">${credit ? `Sur le compte de ${h(nomDuClient(d.clientId))}` : rendu ? 'Rendre au client' : monnaie ? 'Le compte est juste : rien à rendre' : especes ? 'Encaissé en espèces' : ca.echange ? 'Échange fait : rien à rendre' : plusieurs ? 'Payé en plusieurs fois : rien à rendre' : `Payé par ${h(modeNom.toLowerCase())} : rien à rendre`}</p>
        ${/* (1.390.429) La taille du montant suit sa longueur : la monnaie à rendre se lit en entier, sur le plus petit écran aussi. */(([id, montant]) => `<b class="ct-rendu-montant" id="${id}" style="--n:${montant.length}">${montant}</b>`)(credit ? ['cs-credit', C.money(credit, cur)] : monnaie ? ['cs-a-rendre', C.money(rendu, cur)] : ['cs-paye', C.money(tt.netToPay, cur)])}
        <p class="ct-rendu-detail">Ticket ${h(d.number)}${d.caisseHorsLigne ? ' (sans réseau : il partira au serveur au retour du réseau)' : ''} · ${plusieurs ? h(versesEnClair(parts)) : especes && ca.recu != null ? `${C.money(ca.recu, cur)} ${ca.echange ? 'de l\'article repris' : 'reçus en espèces'} sur ${C.money(tt.netToPay, cur)}` : `${h(modeNom)} · ${C.money(tt.netToPay, cur)}`}</p>
        ${ca.fidelite && ca.fidelite.solde != null ? `<p class="ct-rendu-detail" id="cs-points">${ca.fidelite.gagnes ? `+${h(pl(ca.fidelite.gagnes, 'point'))} : ` : ''}${h(d.clientId ? nomDuClient(d.clientId) : '')} a maintenant <b>${h(pl(ca.fidelite.solde, 'point'))}</b></p>` : ''}
        <div class="ct-rendu-gestes">
          <button type="button" class="ct-bouton" id="cs-print-last">${ICONES.imprimante} ${bridge.ticketEncaisse ? 'Réimprimer le ticket' : 'Imprimer le ticket'}</button>
          <button type="button" class="ct-bouton" id="cs-voir-ticket">Voir le ticket</button>
          <button type="button" class="ct-bouton" id="cs-facture">${factureDe(d) ? 'Voir la facture' : 'Faire la facture'}</button>
        </div>
        <div class="ct-pied-colle"><button type="button" class="ct-principal" id="cs-nouvelle">Nouvelle vente</button></div>
        <p class="ct-aide">Scanner l'article suivant commence aussi la vente suivante.</p>
      </div></div>`;
      $('#cs-print-last').onclick = () => imprimerTicketDe(d);
      $('#cs-voir-ticket').onclick = () => ticketApercu(d);
      $('#cs-facture').onclick = () => void facturer(d);
      $('#cs-nouvelle').onclick = () => { s.ecran = 'vente'; drawVendre(); scan(); suivre(); };
      $('#cs-nouvelle').focus({ preventScroll: true });   // (1.390.429) au téléphone, le bouton visé faisait glisser la monnaie à rendre hors de l'écran
      ecranClient('merci', { total: C.money(tt.netToPay, cur), recu: especes && ca.recu != null ? C.money(ca.recu, cur) : '', rendu: rendu ? C.money(rendu, cur) : '', numero: d.number, mode: modeNom });
    };
    const scan = () => { const i = $('#cs-scan'); if (i) i.focus(); };
    const encaisser = () => {
      const b = $('#cs-valider');
      if (!b || b.disabled || b.dataset.busy) return;
      const motif = motifSession() || C.motifEncaissement(data, company(), s.panier, optionsPaiement());
      if (motif) { toast(motifDuRole(motif), true); return; }
      // Avant le numéro : un refus après `nextNumber` trouerait la série des tickets (6.0.0).
      if (closedBlock(C.today(), 'Ce ticket')) return;
      if (licenceBlock('Émettre un ticket de caisse', 'caisse')) return;
      // (brique 125) Une remise au-delà du plafond de la caisse : le code d'un responsable présent, demandé avant.
      const remise = C.remiseLaPlusForte(s.panier, s.remise);
      const plafond = Number(company().remiseCaisseAuDela) || 0;
      const responsable = bridge.droitsDossier().responsable;
      // (1.390.371) Le crédit au-delà de l'encours autorisé demande le même accord : un seul code pour les deux.
      const aCrediter = s.mode === 'compte' ? C.totauxDuPanier(s.panier, company(), optionsPaiement()).reste : 0;
      if (aCrediter && !(s.compte && s.compte.du != null)) { toast((s.compte || {}).refus || 'Le compte du client se lit encore : réessaie dans un instant.', true); s.compte = null; lireCompte(); return; }
      const cr = aCrediter ? creditDe(aCrediter) : {};
      const accordee = accordRemise && remise <= accordRemise.taux ? accordRemise : null;
      if (((remise > plafond && !accordee) || cr.accord) && !responsable && !b.dataset.code) {
        const raisons = [remise > plafond ? `Au-delà de ${String(plafond).replace('.', ',')} %, une remise se fait avec l'accord d'un responsable présent.` : '',
          cr.accord ? `${nomDuClient(s.clientId)} en sera à ${C.money(cr.apres, cur)}${cr.plafond == null ? ', sans encours autorisé sur sa fiche' : ', au-delà de son encours autorisé'}.` : ''].filter(Boolean).join(' ');
        demanderResponsable(cr.accord ? 'Laisser sur son compte' : `Remise de ${String(remise).replace('.', ',')} %`, `${raisons} Le responsable tape son code sur ce poste. Le ticket portera son nom.`,
          code => { b.dataset.code = JSON.stringify(code); encaisser(); });
        return;
      }
      const accord = b.dataset.code ? JSON.parse(b.dataset.code) : remise > plafond && !responsable ? accordee : null;
      const code = accord ? { utilisateur: accord.utilisateur, code: accord.code } : null;
      delete b.dataset.code;
      b.dataset.busy = '1'; b.disabled = true;
      // Le numéro vient du serveur : celui que le moteur vient de prendre sur ce poste se rend.
      const compteurs = JSON.stringify(data.counters || {});
      const t = C.ticketDeCaisse(avecClients(), company(), s.panier, Object.assign(optionsPaiement(), s.recu === '' && !partsIci().couvre ? { recu: null } : {}));
      if (aCrediter) s.compte = null;
      data.counters = JSON.parse(compteurs); t.number = '';
      bridge.encaisser(t, C.computeTotals(t, company()).netToPay, code ? { responsable: code } : undefined).then(e => {
        data.documents.push(e);
        // (plateforme, brique 138) L'application de bureau imprime le ticket encaissé, et ouvre le tiroir pour des espèces.
        if (bridge.ticketEncaisse) {
          Promise.resolve(bridge.ticketEncaisse(C.ticketHtml(e, company(), { clientName: e.clientId ? nomDuClient(e.clientId) : '', exemple: C.estDemo(data), vendu: { par: (caisseEtat || {}).moi, caisse: plusieurs() ? (laCaisse() || {}).nom : '' } }),
            company().caisseLargeur, C.tiroirALaVente(e))).then(r => { if (r && !r.ok && r.raison) toast(r.raison, true); }, x => toast(plainError(x), true));
        }
        viderLaVente(); s.fid = null; s.recu = ''; s.dernierId = e.id; garderLaVente();
        // La monnaie s'affiche en grand ; la vente suivante recommence en espèces.
        s.ecran = 'rendu'; s.mode = 'especes';
        const rendu = e.caisse && e.caisse.rendu ? ` — à rendre ${C.money(e.caisse.rendu, cur)}` : '';
        toast(e.caisse && e.caisse.surCompte ? `Ticket ${e.number} : ${C.money(e.caisse.surCompte, cur)} sur le compte de ${nomDuClient(e.clientId)}` : `Ticket ${e.number} encaissé${e.caisseHorsLigne ? ' sans réseau (il partira au serveur au retour du réseau)' : ''}${rendu}`);
      }, x => { accordRemise = null; toast(plainError(x), true); }).finally(() => { delete b.dataset.busy; drawVendre(); });
    };
    // La caisse fermée (ou tenue sur un autre appareil) : on l'ouvre ici, avec le fond de caisse.
    const drawFermee = () => {
      const ss = caisseEtat.session;
      ecranClient('repos');
      if (ss && !ss.ici) {
        $('#cs-body').innerHTML = `<div class="ct-fermee"><div class="ct-fermee-carte" id="cs-ailleurs"><h2>La caisse est ouverte sur un autre appareil.</h2>
          <p>« ${h(ss.appareil)} », par ${h(ss.qui)}, depuis le ${h(heureCaisse(ss.ouverteLe))} : une caisse n'est tenue que par un appareil à la fois. ${fermerDIci() ? 'Ferme-la là-bas ; perdu, éteint ou loin, ferme-la d\'ici : le Z dira l\'écart du tiroir, et un ticket encaissé là-bas sans réseau arrivera quand même.' : 'Ferme-la là-bas pour l\'ouvrir ici, ou demande au propriétaire ou à un administrateur de la fermer d\'ici.'} ${info('cs.session')}</p>
          ${fermerDIci() ? '<button type="button" class="ct-principal" id="cs-fermer-ici">Fermer la caisse d\'ici</button>' : ''}</div></div>`;
        if ($('#cs-fermer-ici')) $('#cs-fermer-ici').onclick = fermerCaisse;
        return;
      }
      if (!comptes.especes) {
        $('#cs-body').innerHTML = `<div class="ct-fermee"><div class="ct-fermee-carte" id="cs-sans-caisse"><h2>D'abord, la caisse.</h2>
          <p>Les espèces encaissées au comptoir vont dans le compte de caisse, pas à la banque : c'est ce qui permet à SkanFact de dire, le soir, combien le tiroir doit contenir.</p>
          ${peutComptes() ? '<button type="button" class="ct-principal" id="cs-creer">Créer la caisse</button>' : `<p>Ton rôle ne crée pas de compte : ${h(quiCreeLesComptes())} crée la caisse depuis la Trésorerie ; elle s'ouvre ensuite ici.</p>`}</div></div>`;
        if ($('#cs-creer')) $('#cs-creer').onclick = () => creerCaisse(() => vers('#/caisse')());
        return;
      }
      // Ce que le tiroir contient déjà, proposé (vu sur le serveur d'essai le 05/10/2026 : la caisse créée avec 50 DT
      // s'ouvrait à 0, et le Z du soir aurait annoncé 50 DT de trop) : le solde du compte de caisse aujourd'hui, par la
      // même fonction que la Trésorerie et le bilan du jour. Se recompte et se corrige si le tiroir dit autre chose.
      // (1.390.386, S2) Le serveur le dit pour ce tiroir (`garde`), à tous les rôles : un caissier ne lit pas les mouvements, et son
      // solde à lui n'est pas le tiroir (9,866 DT pour 59,000 comptés au Z, 1.387.82) ; un autre poste a pu en noter depuis.
      const idCaisse = C.comptesDeCaisse(data).especes;
      const moi = laCaisse();
      const garde = moi ? moi.garde : caisseEtat.garde;
      const repere = garde != null && isFinite(Number(garde)) ? C.round3(Number(garde)) : idCaisse ? C.accountBalance(data, company(), idCaisse, C.today()).balance : 0;
      const dd = bridge.droitsDossier();
      const livresVus = !(dd.cachees || []).includes('movements');
      const zDernier = caisseEtat.dernierZ;
      const zCompte = zDernier && zDernier.compte != null && isFinite(Number(zDernier.compte)) ? C.round3(Number(zDernier.compte)) : null;
      // (1.390.390) Le dernier comptage et ce que SkanFact garde ne disent pas la même chose : pour qui ne lit pas la Trésorerie, aucun
      // des deux n'est sûr (un versement tapé depuis, ou un livre faux). Rien n'est proposé : le tiroir se compte. Accepté sans regarder,
      // un solde faux de cent dinars en faisait cent de « trop » au Z du soir.
      const aCompter = !livresVus && zCompte != null && Math.abs(zCompte - repere) >= 0.0005;
      const fondPropose = repere > 0 && !aCompter ? repere.toFixed(caisseEtat.decimales ?? 3).replace('.', ',') : '';
      const leTiroir = plusieurs() && moi ? `« ${moi.nom} »` : 'la caisse';
      const choixCaisse = !plusieurs() ? '' : `<div class="ct-choix-caisses" role="radiogroup" aria-label="Quelle caisse ?">${lesCaisses().map(k => `<div class="ct-choix-caisse"><button type="button" role="radio" aria-checked="${k === moi}" data-caisse="${h(k.id)}" ${k.session ? 'disabled' : ''}><b>${h(k.nom)}</b><small>${k.session ? `Ouverte sur « ${h(k.session.appareil)} », par ${h(k.session.qui)}` : k.dernierZ ? `${h(argentCaisse(k.dernierZ.compte))} au dernier Z` : 'Jamais ouverte'}</small></button>${k.session && fermerDIci() ? `<button type="button" class="ct-bouton" data-fermer-caisse="${h(k.id)}">Fermer d'ici</button>` : ''}</div>`).join('')}</div>`;
      $('#cs-body').innerHTML = `<div class="ct-fermee"><div class="ct-fermee-carte" id="cs-fermee"><h2>${plusieurs() ? 'Quelle caisse ouvrir ici ?' : 'La caisse est fermée.'}</h2>${choixCaisse}
        <p>Ouvre-la sur cet appareil avec le fond de caisse (les espèces déjà dans le tiroir) : elle encaisse ensuite ici, et seulement ici, jusqu'à sa fermeture. ${info('cs.session')}</p>
        ${plusieursMagasins() ? `<div class="ct-magasin" id="cs-magasin"><span>Elle vend le stock de <b>${h(C.nomDepot(data, magasinIci()))}</b>. ${info('cs.magasin')}</span>${dd.responsable && bridge.changerCaisse ? '<button type="button" class="btn btn-sm" id="cs-magasin-changer">Changer</button>' : ''}</div>` : ''}
        ${o.licence().locked ? `<p class="ct-abo" id="cs-abo"><b>${h(o.licence().label)} :</b> la caisse ne s'ouvre plus tant que l'abonnement n'est pas réglé. ${h(o.licence().detail)} Les tickets déjà faits se lisent toujours.</p>` : ''}
        <label class="field">Fond de caisse (${h(caisseEtat.devise === 'TND' ? 'DT' : caisseEtat.devise)})<input type="text" inputmode="decimal" class="num" id="cs-fond" placeholder="${aCompter ? '' : '0'}" value="${h(fondPropose)}"></label>
        ${zCompte != null ? `<p class="muted" id="cs-fond-z">Compté au dernier Z (${h(heureCaisse(zDernier.fermeeLe))}) : ${h(argentCaisse(zCompte))}.${Math.abs(zCompte - repere) < 0.0005 ? '' : ` SkanFact y garde aujourd'hui ${h(argentCaisse(repere))}.`}</p>` : ''}
        <div class="ct-fond-ecart" id="cs-fond-ecart" aria-live="polite"></div>
        ${comptes.banque ? '' : `<p class="small muted" id="cs-sans-banque">Aucun compte bancaire : cette caisse n'encaissera qu'en espèces, la carte et le chèque vont à la banque. ${peutComptes() ? '<button type="button" class="btn btn-sm" id="cs-banque-avant">Créer mon compte bancaire</button>' : `${h(quiCreeLesComptes())} le crée dans la Trésorerie.`}</p>`}
        <button type="button" class="ct-principal" id="cs-ouvrir">Ouvrir la caisse</button></div></div>`;
      if ($('#cs-magasin-changer')) $('#cs-magasin-changer').onclick = async () => {
        // Une caisse jamais ouverte n'est pas encore dans l'état lu : le serveur la nomme déjà.
        let k = moi;
        if (!k) { try { const l = (await bridge.lesCaisses()).caisses; k = l.length === 1 ? l[0] : null; } catch (e) { toast(plainError(e), true); return; } }
        if (k) modifierLaCaisse(k, async () => { await dessinerSession(); if (caisseRafraichir) caisseRafraichir(); }); else void gererLesCaisses();
      };
      if ($('#cs-banque-avant')) $('#cs-banque-avant').onclick = () => accountForm(null, () => { if (caisseRafraichir) caisseRafraichir(); }, modeleCompte());
      // (COLLAB-15) Qui lit la caisse sans la tenir (la comptabilité interne, la lecture) ne se voit pas proposer de l'ouvrir.
      if (dd && !dd.caisse) { $('#cs-fermee').innerHTML = '<h2>La caisse est fermée.</h2><p>Ton rôle lit la caisse, ses tickets et ses Z ; l\'ouvrir est le geste d\'un caissier, du propriétaire ou d\'un administrateur.</p>'; return; }
      // (1.313.0) Un fond qui n'est pas ce que la Trésorerie garde pour la caisse : la différence est de l'argent qui entre
      // dans le tiroir, ou en sort, à l'ouverture. Rien ne la notait : le Z du soir comptait un tiroir de 66 DT quand la
      // Trésorerie, le livre et le comptable gardaient 16 DT pour la caisse (les 50 DT du fond n'étaient entrés nulle part).
      // L'écran le dit sous le champ, avant le geste ; il propose d'où vient l'argent (une banque, un apport du gérant) ou
      // où il est allé (versé à une banque, un manque), et l'ouverture le note dans la Trésorerie. (1.390.386, S2) Le SERVEUR
      // l'écrit, pour tous les rôles : une caissière n'écrit pas dans la Trésorerie, et les 100 DT de monnaie de la deuxième
      // caisse n'y entraient jamais. Elle ne dit pas d'où ils viennent : le responsable le dira.
      const fondTape = () => { const v = Number(String($('#cs-fond').value || '0').replace(/\s/g, '').replace(',', '.')); return isFinite(v) ? C.round3(v) : NaN; };
      const pasCompte = () => aCompter && !$('#cs-fond').value.trim();
      const ecartFond = () => { const v = fondTape(); return isFinite(v) && idCaisse && !pasCompte() ? C.round3(v - repere) : 0; };
      const auZ = zCompte != null && Math.abs(zCompte - repere) < 0.0005;
      const quiLeDira = company().managerName || 'la direction';
      const dessinerEcart = () => {
        const d = ecartFond(), boite = $('#cs-fond-ecart');
        if (pasCompte()) { boite.innerHTML = '<p>Ces deux chiffres ne sont pas les mêmes : compte le tiroir, et tape ce qu\'il contient.</p>'; return; }
        if (Math.abs(d) < 0.0005) { boite.innerHTML = ''; return; }
        if (!livresVus) {
          boite.innerHTML = `<p>C'est ${argentCaisse(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'} ${auZ ? 'qu\'au dernier Z' : `que ce que SkanFact garde pour ${h(leTiroir)} (${argentCaisse(repere)})`}. L'ouverture les note, et ${h(quiLeDira)} dira ${d > 0 ? 'd\'où ils viennent' : 'où ils sont allés'}.</p>`;
          return;
        }
        const avant = $('#cs-fond-origine') ? $('#cs-fond-origine').value : '';
        // Avec plusieurs caisses, rien n'est choisi d'avance : la monnaie de l'une vient aussi souvent de l'autre.
        const choix = originesDuFond(d > 0, idCaisse), plusTard = ['a_preciser', plusieurs() ? 'Choisis, ou dis-le plus tard…' : 'je le dirai plus tard'];
        boite.innerHTML = `<p>${plusieurs() && moi ? h(leTiroir) : 'Ta caisse'}, dans la Trésorerie, a ${argentCaisse(repere)} : ${d > 0 ? `les ${argentCaisse(d)} de plus y entrent` : `les ${argentCaisse(-d)} qui manquent en sortent`} à l'ouverture.</p>
          <label class="field">${d > 0 ? 'D\'où viennent-ils ?' : 'Où sont-ils allés ?'}<select id="cs-fond-origine">${(plusieurs() ? [plusTard, ...choix] : [...choix, plusTard]).map(([k, l]) => `<option value="${h(k)}"${k === avant ? ' selected' : ''}>${h(l)}</option>`).join('')}</select></label>`;
      };
      $$('[data-caisse]', $('#cs-body')).forEach(b => { b.onclick = () => { s.caisseChoisie = b.dataset.caisse; choisirLaCaisse(); drawVendre(); }; });
      // Un appareil perdu ou éteint : le propriétaire ferme sa caisse d'ici, même quand une autre est libre.
      $$('[data-fermer-caisse]', $('#cs-body')).forEach(b => { b.onclick = () => {
        const k = lesCaisses().find(x => x.id === b.dataset.fermerCaisse);
        caisseEtat.session = Object.assign({ caisse: k.id }, k.session); choisirLaCaisse();
        s.ecran = 'fermeture'; drawVendre();
      }; });
      dessinerEcart();
      $('#cs-fond').addEventListener('input', dessinerEcart);
      $('#cs-ouvrir').onclick = async () => {
        if (licenceBlock('Ouvrir la caisse', 'caisse')) return;
        if (pasCompte()) { refus($('#cs-fond'), 'Compte le tiroir, puis tape ce qu\'il contient.'); return; }
        const b = $('#cs-ouvrir'); b.disabled = true;
        const d = ecartFond();
        // Une caisse jamais fermée reçoit son premier fond : rien à confirmer, la phrase sous le champ le dit.
        if (!livresVus && zCompte != null && Math.abs(d) >= 0.0005 && !await confirmDialog(`${auZ ? `Au dernier Z (${heureCaisse(zDernier.fermeeLe)}), le tiroir comptait ${argentCaisse(zCompte)}` : `SkanFact garde ${argentCaisse(repere)} pour ${leTiroir}`}. Tu ouvres avec ${argentCaisse(fondTape())} : ${argentCaisse(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'}. C'est bien ce que contient le tiroir ?`, `Ouvrir avec ${argentCaisse(fondTape())}`, false, { titre: `${d > 0 ? 'Plus d’argent' : 'Moins d’argent'} ${auZ ? 'qu’au dernier Z' : 'que prévu'}` })) { b.disabled = false; $('#cs-fond').focus(); return; }
        try {
          const origine = livresVus && $('#cs-fond-origine') ? $('#cs-fond-origine').value : 'a_preciser';
          const r = await bridge.ouvrirCaisse($('#cs-fond').value.trim() || '0', plusieurs() && moi ? moi.id : undefined, origine);
          const m = r.mouvement && !r.aPreciser ? (data.movements || []).find(x => x.id === r.mouvement.cle) : null;
          toast(`${plusieurs() && moi ? `« ${moi.nom} » ouverte` : 'Caisse ouverte'}, fond de caisse ${argentCaisse(r.fond)}${m ? ` ; ${m.label.charAt(0).toLowerCase()}${m.label.slice(1)} : ${argentCaisse(m.amount)}, noté dans la Trésorerie`
            : r.aPreciser ? ` ; ${argentCaisse(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'}, notés : ${livresVus ? `dis ${d > 0 ? 'd\'où ils viennent' : 'où ils sont allés'} quand tu le sais` : `${quiLeDira} dira ${d > 0 ? 'd\'où ils viennent' : 'où ils sont allés'}`}` : ''}`);
          vers('#/caisse')();
        } catch (e) { b.disabled = false; toast(plainError(e), true); $('#cs-fond').focus(); }
      };
      $('#cs-fond').onkeydown = e => { if (e.key === 'Enter') $('#cs-ouvrir').click(); };
    };
    // ---- Le soir : compter le tiroir (le comptage à l'aveugle, brique 122 ; maquette « Fermeture », 05/10/2026) ----
    // Billet par billet, pièce par pièce : toucher une coupure, taper combien il y en a ; le total se fait tout seul, en
    // millimes entiers. Ou taper le total compté. Ce que le tiroir devait contenir ne se voit qu'au Z, après le geste : le
    // Z le dit, avec l'écart, et garde le détail du comptage. Les coupures du dinar qui ont cours : À VÉRIFIER (Banque
    // centrale de Tunisie). Une autre devise que le dinar : le total tapé seulement.
    const COUPURES = [[50000, 'billet'], [20000, 'billet'], [10000, 'billet'], [5000, 'piece'], [2000, 'piece'], [1000, 'piece'],
      [500, 'piece'], [200, 'piece'], [100, 'piece'], [50, 'piece'], [20, 'piece'], [10, 'piece']];
    const drawFermeture = () => {
      ecranClient('repos');
      const dinars = C.normCurrency(cur) === 'DT';
      const coupures = dinars ? COUPURES : [];
      if (!s.comptage) s.comptage = { actif: 0, frais: true, nombres: {}, tape: '' };
      const c = s.comptage;
      const nom = v => (v >= 1000 ? String(v / 1000) : String(v));
      const unite = v => (v > 1000 ? 'dinars' : v === 1000 ? 'dinar' : 'millimes');
      const totalCoupures = () => coupures.reduce((x, [v], i) => x + v * (Number(c.nombres[i]) || 0), 0);
      const libelle = i => `${coupures[i][1] === 'billet' ? 'Billets' : 'Pièces'} de ${nom(coupures[i][0])} ${unite(coupures[i][0])}`;
      const rangee = ([v, sorte], i) => {
        const n = Number(c.nombres[i]) || 0;
        return `<button type="button" class="ct-coupure" data-coupure="${i}" aria-pressed="${c.actif === i}" aria-label="${libelle(i)} : ${n}">
          <span class="ct-forme ${sorte}"><b>${nom(v)}</b><small>${unite(v)}</small></span>
          <span class="ct-coupure-sorte">${sorte === 'billet' ? 'billets' : 'pièces'}</span>
          <span class="ct-coupure-nombre" data-nombre="${i}">${n}</span>
          <span class="ct-coupure-total" data-sous-total="${i}">${C.money(v * n / 1000, '', 3)}</span></button>`;
      };
      $('#cs-body').innerHTML = `<div class="ct-fermeture" id="cs-fermeture">
        <section class="ct-coupures" aria-label="Compter le tiroir">
          <div class="ct-titre"><h2>Compte le tiroir</h2><span>${dinars ? 'Touche une coupure, puis tape combien il y en a.' : 'Compte les espèces du tiroir, fond de caisse compris.'}</span></div>
          ${dinars ? `<div class="ct-coupures-grille">
            <div><span class="ct-sur">Billets et pièces en dinars</span>${coupures.slice(0, 6).map((x, i) => rangee(x, i)).join('')}</div>
            <div><span class="ct-sur">Pièces en millimes</span>${coupures.slice(6).map((x, i) => rangee(x, i + 6)).join('')}</div>
          </div>` : ''}
        </section>
        <section class="ct-compte" aria-label="Le compte du tiroir">
          <div class="ct-compte-defile">
          <div class="ct-compte-total"><span>Total compté</span><b id="cs-compte-total"></b><small id="cs-compte-detail"></small></div>
          ${dinars ? `<div class="ct-active" id="cs-active"><span id="cs-active-nom"></span><b id="cs-active-nombre"></b></div>
          <div class="ct-pave" id="cs-pave-compte">${['7', '8', '9', '4', '5', '6', '1', '2', '3', '⌫', '0', 'suivant'].map(touche).join('')}</div>` : ''}
          <details class="ct-tape" id="cs-tape"${dinars ? '' : ' open'}><summary>${dinars ? 'Taper le total compté à la place' : 'Le total compté'}</summary>
            <label class="field">Espèces comptées (${h(C.normCurrency(cur))})<input type="text" inputmode="decimal" class="num" id="cs-compte" value="${h(c.tape)}" autocomplete="off"></label></details>
          <p class="ct-aide">Ce que le tiroir devait contenir reste caché pendant que tu comptes : le Z le dit, avec l'écart. ${info('cs.comptage')}</p>
          <p class="cs-motif" role="alert" id="cs-compte-refus"></p>
          </div>
          <button type="button" class="ct-principal" id="cs-z">Fermer la caisse et faire le Z</button>
        </section></div>`;
      $('#cs-actions').innerHTML = '<button type="button" class="ct-bouton" id="cs-revenir-vente" aria-label="Revenir à la vente">‹ <span class="ct-long">Revenir à la vente</span><span class="ct-court">Vente</span></button>';
      const champ = $('#cs-compte');
      // Le total : celui tapé s'il y en a un, sinon celui des coupures.
      const maj = () => {
        const tape = champ.value.trim();
        const tot = totalCoupures();
        const billets = coupures.reduce((x, [v, sorte], i) => x + (sorte === 'billet' ? v * (Number(c.nombres[i]) || 0) : 0), 0);
        const lu = tape ? Number(tape.replace(/\s/g, '').replace(',', '.')) : null;
        $('#cs-compte-total').textContent = tape ? (isFinite(lu) ? C.money(lu, cur) : '—') : C.money(tot / 1000, cur);
        $('#cs-compte-detail').textContent = tape ? 'Le total tapé compte : les coupures ne comptent pas.'
          : dinars ? `Billets ${C.money(billets / 1000, cur)} · pièces ${C.money((tot - billets) / 1000, cur)}` : '';
        $$('[data-coupure]').forEach(b => {
          const i = Number(b.dataset.coupure), n = Number(c.nombres[i]) || 0;
          b.setAttribute('aria-pressed', String(c.actif === i));
          b.setAttribute('aria-label', `${libelle(i)} : ${n}`);
          $(`[data-nombre="${i}"]`).textContent = String(n);
          $(`[data-sous-total="${i}"]`).textContent = C.money(coupures[i][0] * n / 1000, '', 3);
        });
        if ($('#cs-active')) {
          $('#cs-active-nom').textContent = libelle(c.actif);
          $('#cs-active-nombre').textContent = String(Number(c.nombres[c.actif]) || 0);
        }
      };
      // Une coupure touchée : le premier chiffre tapé remplace son nombre, les suivants s'y ajoutent.
      const choisir = i => { c.actif = i; c.frais = true; maj(); };
      const taper = k => {
        if (k === 'suivant') {
          choisir((c.actif + 1) % coupures.length);
          $(`[data-coupure="${c.actif}"]`).scrollIntoView({ block: 'nearest' });   // (1.390.434) couché, la liste des coupures défile
          return;
        }
        // Compter au détail efface le total tapé.
        if (champ.value) { champ.value = ''; c.tape = ''; }
        const n = Number(c.nombres[c.actif]) || 0;
        if (k === '⌫') c.nombres[c.actif] = Math.floor(n / 10);
        else c.nombres[c.actif] = c.frais ? Number(k) : Math.min(99999, n * 10 + Number(k));
        c.frais = false;
        maj();
      };
      $$('[data-coupure]').forEach(b => { b.onclick = () => {
        const i = Number(b.dataset.coupure);
        choisir(i);
        // Sur un écran étroit (tablette debout, téléphone), le pavé du comptage serait loin sous la liste : la coupure
        // touchée demande son nombre dans une fenêtre (caisse.css cache alors le pavé de la colonne). Un téléphone couché garde le pavé.
        if ($('#cs-pave-compte').offsetHeight) return;
        pave(libelle(i), String(Number(c.nombres[i]) || ''), { entier: true, aide: 'Combien y en a-t-il dans le tiroir ?', bouton: 'Compter' }, t => {
          if (champ.value) { champ.value = ''; c.tape = ''; }
          c.nombres[i] = Math.min(99999, Math.floor(Number(t.replace(/\s/g, '').replace(',', '.')) || 0));
          maj();
        });
      }; });
      $$('#cs-pave-compte [data-touche]').forEach(b => { b.onclick = () => taper(b.dataset.touche); });
      champ.oninput = () => { c.tape = champ.value; maj(); };
      // (1.390.396, revue UE1) Le Z ne se défait pas : Entrée ne ferme jamais la caisse, seuls le clic et Espace le font. Après « Annuler »
      // ou un refus, le curseur restait sur le bouton du Z, et « 5, Entrée » le sortait avec cinq billets : il revient au comptage.
      const dire = t => { $('#cs-compte-refus').textContent = t; };
      const auComptage = () => {
        if (!dinars || champ.value.trim()) { $('#cs-tape').open = true; champ.focus(); return; }
        const x = $(`#cs-fermeture [data-coupure="${c.actif}"]`);
        if (x) x.focus({ preventScroll: true });
      };
      // Au clavier aussi : les chiffres comptent la coupure choisie, Entrée passe à la suivante.
      $('#cs-fermeture').onkeydown = e => {
        const surLeZ = !!e.target.closest('#cs-z');
        if (e.key === 'Enter' && surLeZ) { e.preventDefault(); dire('Entrée ne ferme pas la caisse : clique sur le bouton, ou appuie sur Espace.'); return; }
        if (!dinars || e.target === champ || e.ctrlKey || e.metaKey || e.altKey) return;
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); taper(e.key); if (surLeZ) { dire(''); auComptage(); } }
        else if (e.key === 'Backspace') { e.preventDefault(); taper('⌫'); }
        else if (e.key === 'Enter' && e.target.closest('[data-coupure], #cs-pave-compte')) { e.preventDefault(); taper('suivant'); }
      };
      $('#cs-revenir-vente').onclick = () => { s.ecran = 'vente'; drawVendre(); };
      $('#cs-z').onclick = async () => {
        const b = $('#cs-z');
        if (b.disabled) return;
        const tape = champ.value.trim();
        const tot = totalCoupures();
        if (!tape && !dinars) { dire('Tape le total des espèces comptées (0 si le tiroir est vide).'); champ.focus(); return; }
        // Rien de compté : un tiroir vide se dit, il ne se suppose pas. Le curseur sur « Annuler », et Entrée n'y répond pas « oui ».
        if (!tape && !tot) {
          const vide = confirmDialog('Le tiroir est vide ?\nRien n\'est compté : la caisse se fermera avec 0 compté, et le Z dira l\'écart avec ce qu\'il devait contenir.', 'Fermer avec un tiroir vide', true, { prudent: true });
          entreeNeDitPasOui();
          if (!await vide) { auComptage(); return; }
        }
        const compte = tape || (tot / 1000).toFixed(3);
        const comptage = tape ? [] : coupures.map(([v], i) => ({ valeur: (v / 1000).toFixed(3), nombre: Number(c.nombres[i]) || 0 })).filter(x => x.nombre > 0);
        // (1.390.397, revue UE2) Le serveur peut demander de recompter, une fois par session. Ensuite, la caisse se ferme avec le compte envoyé.
        const session = caisseEtat && caisseEtat.session ? caisseEtat.session.id : undefined;
        // Des ventes que le serveur n'a pas : on ferme sans elles si on le confirme, et l'écart qu'elles font n'accuse personne. Jamais bloqué.
        let sansElles = null;
        const envoyer = async () => {
          const r = await bridge.fermerCaisse(compte, comptage, session, sansElles || (c.recompte && c.recompte.session === session) ? 'fait' : 'demander', !!sansElles);
          if (r && r.enAttente) {
            if (!await fermerSansElles(r.enAttente)) return { attendre: r.enAttente };
            sansElles = r.enAttente;
            return envoyer();
          }
          if (!r || !r.aRecompter) return r;
          c.recompte = { session };
          return await demanderDeRecompter() ? null : envoyer();
        };
        b.disabled = true; dire('');
        try {
          const r = await envoyer();
          if (!r) { b.disabled = false; c.frais = true; dire('Recompte les espèces, puis ferme : cette fois, la caisse se ferme avec le compte que tu donnes.'); auComptage(); return; }
          if (r.attendre) { b.disabled = false; dire(`La caisse reste ouverte : ${ventesGardees(r.attendre)}.`); return; }
          // (1.357.6) Le Z est un COMPTAGE du tiroir : la caisse de la Trésorerie le retient (« Comptée le … »), sinon elle se
          // disait « pas encore comptée » le soir même d'un Z tombé juste.
          const idT = C.comptesDeCaisse(data).especes, accT = idT && data.accounts.find(a => a.id === idT);
          if (accT && r && r.z && r.z.compte != null && isFinite(Number(r.z.compte))) { accT.statementBalance = C.round3(Number(r.z.compte)); accT.statementDate = C.today(); save(true); }
          s.comptage = null; s.ecran = 'vente';
          montrerZ({ ...r.z, session, fermee: true, ...(sansElles ? { sansElles } : { motifAttendu: r.motifAttendu }) });
        } catch (e) { b.disabled = false; dire(plainError(e)); auComptage(); }
      };
      maj();
      // 1.294.0 : le comptage s'ouvre depuis le menu, le focus n'est nulle part dans l'écran ; le premier chiffre tapé se
      // perdait. La coupure choisie reçoit le focus (sur grand écran : sur un téléphone, le clavier s'ouvrirait pour rien).
      const choisie = $(`#cs-fermeture [data-coupure="${c.actif}"]`) || $('#cs-fermeture [data-coupure]');
      if (dinars && choisie && $('#cs-pave-compte').offsetHeight) choisie.focus({ preventScroll: true });
    };
    // L'écran de vente suit la session lue au serveur (la page a pu se dessiner avant sa réponse) : il se redessine si elle
    // change ce qu'il montre (fermée, tenue ailleurs, la vente) ; sinon seul « Encaisser » suit.
    caisseRedessiner = () => {
      if (s.tab === 'tickets' && $('#cs-resume') && ticketsAveugles !== aLAveugle(s.jour)) { drawTickets(); return; }
      if (s.tab !== 'vendre' || !location.hash.startsWith('#/caisse') || !$('#cs-body')) return;
      if (signatureDeVue() !== s.vueDessinee) {
        // Le fond déjà tapé, et d'où il vient, restent : la carte se redessine sous le doigt.
        const fond = $('#cs-fond'), tape = fond && fond.value !== fond.defaultValue ? { v: fond.value, o: ($('#cs-fond-origine') || {}).value, ici: document.activeElement === fond } : null;
        drawVendre();
        if (tape && $('#cs-fond')) {
          $('#cs-fond').value = tape.v; $('#cs-fond').dispatchEvent(new Event('input'));
          if (tape.o && $('#cs-fond-origine')) $('#cs-fond-origine').value = tape.o;
          if (tape.ici) $('#cs-fond').focus();
        }
        return;
      }
      proposerLaVisite();
      const mm = motifSession();
      if (mm && $('#cs-motif') && $('#cs-encaisser')) { $('#cs-motif').textContent = motifDuRole(mm); $('#cs-encaisser').disabled = true; }
    };

    // (1.390.386) Ce qui vient d'être adopté (`suivreLeCatalogue`) : la vente suit ; au paiement, seuls le motif et les boutons
    // (le compte bancaire qui manquait) ; les écrans qui attendaient un article ou une caisse se redessinent.
    caisseRafraichir = () => {
      if (s.tab !== 'vendre' || !location.hash.startsWith('#/caisse') || !$('#cs-body')) return;
      const vide = !articles.length;
      comptes = C.comptesDeCaisse(data); articles = lireArticles();
      if ($('#cs-articles') && rafraichirLaVente) rafraichirLaVente();
      else if ($('#cs-paiement')) majPaiement();
      else if ($('#cs-sans-caisse') || vide) drawVendre();
      else if ($('#cs-sans-banque') && comptes.banque) $('#cs-sans-banque').remove();
    };

    // ---- Tickets et bilan du jour ----
    let ticketsAveugles = null, chercheAilleurs = 0;
    const drawTickets = () => {
      const b = C.bilanCaisse(data, company(), s.jour), aveugle = aLAveugle(s.jour);
      ticketsAveugles = aveugle; zARelire = true;
      $('#cs-actions').innerHTML = !aveugle && (b.nombre || b.rembourse) ? '<button class="btn" id="cs-bilan-print">Imprimer le bilan du jour</button>' : '';
      // (1.294.0) Les tickets du jour dans la DA des listes (relances, catalogue) : quatre chiffres dans une carte, la
      // liste et les Z chacun dans la sienne.
      const chiffreT = (id, l, v, sous) => `<div class="mg-chiffre"${id ? ` id="${id}"` : ''}><span class="mu lbl">${l}</span><b class="val">${v}</b><small class="sub">${sous}</small></div>`;
      $('#cs-body').innerHTML = `<div class="lf mg ca cs-tk">
        ${aveugle ? `<div class="cf-carte mg-resume" id="cs-resume">${chiffreT('cs-ventes', `Tickets du jour ${info('cs.bilan')}`, String(b.nombre), 'Les totaux se lisent au Z, une fois ton tiroir compté : on le compte sans les voir.')}</div>` : `<div class="cf-carte mg-resume" id="cs-resume">
          ${chiffreT('cs-ventes', `${b.retours ? 'Ventes du jour, retours déduits' : 'Ventes TTC'} ${info('cs.bilan')}`, C.money(b.retours ? b.net : b.total, cur), b.retours
            ? `${C.money(b.total, cur)} vendus en ${pl(b.nombre, 'ticket')} − ${C.money(b.retoursTtc, cur)} en ${pl(b.retours, 'retour')} (${h(b.avoirs.join(', '))}) · TVA nette ${C.money(b.tvaNette, cur)}`
            : `${pl(b.nombre, 'ticket')}${b.nombre ? ' · dont TVA ' + C.money(b.tva, cur) : ''}${b.bons ? ' · payés par bon d\'achat : ' + C.money(b.bons, cur) : ''}${b.surCompte ? ' · sur le compte des clients : ' + C.money(b.surCompte, cur) : ''}${b.rembourse ? ' · rendu aux clients : ' + C.money(b.rembourse, cur) : ''}`)}
          ${/* (1.390.386, S30) Trois chiffres d'espèces pour le même jour, justes tous les trois : chacun dit ce qu'il compte. */''}${chiffreT('', `Espèces du jour${b.renduEspeces ? ', rendu déduit' : ''} ${info('cs.especesDuJour')}`, C.money(b.parMode.especes, cur), `<span id="cs-tiroir">${sousTiroir(b, cur)}</span>`)}
          ${chiffreT('', 'Carte', C.money(b.parMode.carte, cur), b.parMode.carte < 0 ? 'rendu aux clients par carte' : 'versé par ta banque, moins sa commission')}
          ${chiffreT('', 'Chèques', C.money(b.parMode.cheque, cur), b.parMode.cheque < 0 ? 'rendu aux clients par chèque' : 'à remettre en banque')}
        </div>`}
        <div class="cf-carte"><div class="cf-onglet">
          <div class="cs-tk-tete"><h2 id="cs-tk-titre">Les tickets du ${h(C.fmtDate(s.jour))}</h2>${dateFieldHtml(lbl('Jour', 'cs.jour'), 'csJour', s.jour, {})}</div>
          <label class="field cs-chercher">${lbl('Retrouver un ticket', 'cs.cherche')}<input type="search" id="cs-cherche" value="${h(s.cherche || '')}" autocomplete="off" placeholder="Son numéro, un article, un client ou le montant payé"></label>
          <div id="cs-trouves" hidden></div>
          <div id="cs-du-jour">${b.tickets.length ? `<div class="scroll-x"><table class="list compact" id="cs-liste"><thead><tr><th>Ticket</th><th>Heure</th><th>Articles</th><th>Paiement</th><th class="r">Total TTC</th></tr></thead><tbody>
            ${b.tickets.slice().sort((x, y) => (y.issuedTs || 0) - (x.issuedTs || 0)).map(d => {
              const tt = C.computeTotals(d, company());
              const mode = C.nomDuPaiement(d) || '—';
              const rendus = C.resteARendre(data, d).some(r => r.rendu > 0);
              return `<tr class="clickable" data-tk="${h(d.id)}"><td><strong>${h(d.number)}</strong>${rendus ? '<div class="small muted">article rendu</div>' : ''}</td>
                <td class="nw">${h(C.heureDuTicket(d) || '—')}</td>
                <td class="tronq">${h((d.lines || []).map(l => (l.qty !== 1 ? pct(l.qty) + ' × ' : '') + l.label).join(', '))}</td>
                <td>${h(mode)}${d.clientId ? `<div class="small muted">${h(nomDeLaPiece(d))}</div>` : ''}</td>
                <td class="r nw">${C.money(tt.netToPay, cur)}</td></tr>`;
            }).join('')}
          </tbody></table></div>` : `<div class="mg-vide"><b>Aucun ticket ce jour-là</b>${s.jour === C.today() ? '<span>Les ventes encaissées aujourd\'hui s\'écrivent ici.</span><button type="button" class="btn btn-primary" id="cs-aller-vendre">Ouvrir la caisse</button>' : '<span>Choisis un autre jour.</span>'}</div>`}</div>
        </div></div>
        <div class="cf-carte"><div class="cf-onglet" id="cs-les-z"><h2>Les Z</h2><p class="small muted">Lecture des Z…</p></div></div>
      </div>`;
      if ($('#cs-les-z')) void dessinerLesZ($('#cs-les-z'));
      bindDateFields($('#cs-body'));
      const j = $('#cs-body [name=csJour]');
      if (j) j.addEventListener('change', () => { if (j.value) { s.jour = j.value; drawTickets(); } });
      $$('#cs-liste [data-tk]').forEach(tr => { tr.onclick = () => { const d = data.documents.find(x => x.id === tr.dataset.tk); if (d) ticketApercu(d); }; });
      // (1.390.369) La recherche remplace la liste du jour, à sa place : les tickets de tous les jours, 20 par 20.
      const drawTrouves = (combien = 20) => {
        const texte = $('#cs-cherche').value.trim();
        s.cherche = texte;
        $('#cs-du-jour').hidden = Boolean(texte);
        $('#cs-tk-titre').textContent = texte ? 'Les tickets trouvés' : `Les tickets du ${C.fmtDate(s.jour)}`;
        const el = $('#cs-trouves');
        el.hidden = !texte;
        if (!texte) { el.innerHTML = ''; return; }
        const tous = C.chercherTickets(avecClients(), company(), texte);
        const liste = l => `<div class="scroll-x"><table class="list compact"><thead><tr><th>Ticket</th><th>Le</th><th>Articles</th><th>Paiement</th><th class="r">Total TTC</th></tr></thead><tbody>${l.map(d => `<tr class="clickable" data-trouve="${h(d.id)}">
            <td><strong>${h(d.number)}</strong></td><td class="nw">${h(C.fmtDate(d.date))}${C.heureDuTicket(d) ? ` ${h(C.heureDuTicket(d))}` : ''}</td>
            <td class="tronq">${h((d.lines || []).map(l => (l.qty !== 1 ? pct(l.qty) + ' × ' : '') + l.label).join(', '))}</td>
            <td>${h(C.nomDuPaiement(d) || '—')}${d.clientId ? `<div class="small muted">${h(nomDeLaPiece(d))}</div>` : ''}</td>
            <td class="r nw">${C.money(C.computeTotals(d, company()).netToPay, cur)}</td></tr>`).join('')}</tbody></table></div>`;
        const siens = (bridge.droitsDossier().cachees || []).includes('documents');
        const rien = `<div class="mg-vide"><b>Aucun ticket ne correspond à « ${h(texte)} »</b><span>${siens ? 'On cherche ici dans les tickets que tu as encaissés. Celui d\'une autre caisse ou d\'un collègue se retrouve par son numéro entier, imprimé en haut du ticket.' : 'Essaie la fin de son numéro, un seul mot de l\'article, ou le montant payé.'}</span></div>`;
        clearTimeout(chercheAilleurs);
        const numeroEntier = !tous.length && bridge.ticketParNumero && /^[a-z0-9]+[-/]\S*\d$/i.test(texte);
        el.innerHTML = tous.length ? `<p class="small muted">${pl(tous.length, 'ticket trouvé', 'tickets trouvés')}, le plus récent d'abord. Touche un ticket pour le revoir, le réimprimer ou rendre un article.</p>
          ${liste(tous.slice(0, combien))}
          ${tous.length > combien ? '<button type="button" class="btn btn-sm mt" id="cs-trouves-plus">Plus de tickets…</button>' : ''}`
          : numeroEntier ? `<p class="small muted" id="cs-cherche-ailleurs">Recherche du ticket « ${h(texte)} » dans toutes les caisses…</p>` : rien;
        // (1.390.386, S23) Un numéro entier, tapé du ticket du client : la caisse le demande au serveur, s'il est à quelqu'un d'autre.
        if (numeroEntier) chercheAilleurs = setTimeout(async () => {
          const encore = () => $('#cs-trouves') === el && $('#cs-cherche') && $('#cs-cherche').value.trim() === texte;
          try {
            const r = await bridge.ticketParNumero(texte);
            if (!encore()) return;
            const d = r.docs[0];
            if (!r.siennes) ailleurs.set(d.id, r);
            el.innerHTML = `<p class="small muted" id="cs-ticket-ailleurs">Encaissé par ${h(r.qui || 'quelqu\'un d\'autre')}${r.caisse ? `, à la caisse « ${h(r.caisse)} »` : ''}. Touche-le pour le revoir, le réimprimer ou rendre un article ici.</p>${liste([d])}`;
            $('[data-trouve]', el).onclick = () => ticketApercu(ailleurs.has(d.id) ? ailleurs.get(d.id).docs[0] : d);
          } catch (e) { if (encore()) el.innerHTML = e && e.horsLigne ? `<div class="mg-vide"><b>Ce ticket n'est pas sur ce poste</b><span>Sans réseau, un ticket d'une autre caisse ne se cherche pas : réessaie au retour du réseau.</span></div>` : rien; }
        }, 400);
        $$('[data-trouve]', el).forEach(tr => { tr.onclick = () => { const d = data.documents.find(x => x.id === tr.dataset.trouve); if (d) ticketApercu(d); }; });
        if ($('#cs-trouves-plus')) $('#cs-trouves-plus').onclick = () => drawTrouves(combien + 20);
      };
      $('#cs-cherche').oninput = () => drawTrouves();
      if (s.cherche) drawTrouves();
      if ($('#cs-aller-vendre')) $('#cs-aller-vendre').onclick = () => { s.tab = 'vendre'; vers('#/caisse')(); };
      if ($('#cs-bilan-print')) $('#cs-bilan-print').onclick = () => {
        Promise.resolve(bridge.imprimerTicket(C.bilanCaisseHtml(bilanAImprimer(C.bilanCaisse(data, company(), s.jour)), company()), company().caisseLargeur))
          .catch(e => toast(plainError(e), true));
      };
    };
    // ---- Les chiffres du comptoir (1.390.373 ; docs/caisse.md) ----
    const PERIODES = () => {
      const j = C.today(), mois = j.slice(0, 7) + '-01', fin = C.addDays(mois, -1);
      return [['jour', 'Aujourd\'hui', j, j], ['hier', 'Hier', C.addDays(j, -1), C.addDays(j, -1)], ['semaine', '7 derniers jours', C.addDays(j, -6), j], ['mois', 'Ce mois', mois, j], ['avant', 'Mois dernier', fin.slice(0, 7) + '-01', fin]];
    };
    const drawChiffres = () => {
      const periodes = PERIODES(), per = periodes.find(p => p[0] === s.periode) || periodes[2], [, nom, du, au] = per;
      const cle = `${du}/${au}`;
      if (!s.auteurs || s.auteurs.cle !== cle) {
        s.auteurs = { cle, qui: {} };
        bridge.auteursDesTickets(du, au).then(qui => { s.auteurs = { cle, qui, lu: true }; }, e => { s.auteurs = { cle, qui: {}, lu: true, refus: plainError(e) }; }).then(() => { if (s.tab === 'chiffres' && $('#cs-chiffres')) drawChiffres(); });
      }
      const x = C.chiffresDuComptoir(data, company(), du, au, s.auteurs.qui);
      const m = v => C.money(v, cur), chiffre = (l, v, sous) => `<div class="mg-chiffre"><span class="mu lbl">${l}</span><b class="val">${v}</b><small class="sub">${sous}</small></div>`;
      const actives = x.heures.filter(y => y.nombre), de = actives.length ? Math.min(actives[0].h, 8) : 8, a = actives.length ? Math.max(actives[actives.length - 1].h, 19) : 19;
      const haut = Math.max(...x.heures.map(y => y.total), 0.001), pointe = actives.slice().sort((p, q) => q.total - p.total)[0];
      const barre = (part, total) => `<span class="cs-barre" aria-hidden="true"><i style="width:${total > 0 ? Math.max(1, Math.round(part / total * 100)) : 0}%"></i></span>`;
      const combien = s.combienArticles || 10;
      $('#cs-actions').innerHTML = '';
      $('#cs-body').innerHTML = `<div class="lf mg ca cs-tk" id="cs-chiffres">
        <div class="ct-familles" role="tablist" aria-label="La période">${periodes.map(([id, l]) => `<button type="button" role="tab" aria-selected="${id === per[0]}" data-periode="${id}">${l}</button>`).join('')}</div>
        <div class="cf-carte mg-resume">
          ${chiffre(`${x.retours ? 'Ventes, retours déduits' : 'Ventes TTC'} ${info('cs.chiffres')}`, m(x.net), x.retours ? `${m(x.total)} vendus − ${m(x.retoursTtc)} en ${pl(x.retours, 'retour')}` : `dont TVA ${m(x.tva)}`)}
          ${chiffre('Tickets', String(x.nombre), nom.toLowerCase())}${chiffre('Panier moyen', m(x.panier), x.nombre ? `${pct(x.articlesParTicket)} article${x.articlesParTicket >= 2 ? 's' : ''} par ticket` : 'aucun ticket')}
          ${chiffre('L\'heure la plus forte', pointe ? `${pointe.h} h – ${pointe.h + 1} h` : '—', pointe ? `${m(pointe.total)} en ${pl(pointe.nombre, 'ticket')}` : 'aucun ticket')}</div>
        ${!x.nombre && !x.retours ? `<div class="cf-carte"><div class="cf-onglet"><div class="mg-vide"><b>Aucune vente au comptoir</b><span>${nom} : choisis une autre période.</span></div></div></div>` : `
        <div class="cf-carte"><div class="cf-onglet"><h2>Par heure</h2><div class="cs-heures ${a - de > 12 ? 'longue' : ''}" role="list">${x.heures.slice(de, a + 1).map(y => `<div role="listitem" title="${y.h} h : ${h(m(y.total))} en ${h(pl(y.nombre, 'ticket'))}" aria-label="${y.h} heures : ${h(m(y.total))}, ${h(pl(y.nombre, 'ticket'))}">
          <b>${y.nombre || ''}</b><i style="height:${y.total ? Math.max(3, Math.round(y.total / haut * 120)) : 0}px"></i><span>${y.h}<em> h</em></span></div>`).join('')}</div><p class="small muted">La hauteur dit les ventes, le chiffre le nombre de tickets.</p></div></div>
        <div class="cf-carte"><div class="cf-onglet"><h2>Par caissier</h2>${s.auteurs.refus ? `<p class="small warn-text">${h(s.auteurs.refus)}</p>` : !s.auteurs.lu ? '<p class="small muted">Lecture…</p>' : `<div class="scroll-x"><table class="list compact" id="cs-par-caissier"><thead><tr><th>Caissier</th><th class="r">Tickets</th><th class="r">Ventes</th><th class="r">Panier moyen</th><th class="r">Remises</th><th class="r">Retours</th></tr></thead><tbody>
          ${x.caissiers.map(c => `<tr><td><strong>${h(c.nom)}</strong></td><td class="r">${c.tickets}</td><td class="r nw">${m(c.total)}</td><td class="r nw">${c.tickets ? m(C.round3(c.total / c.tickets)) : '—'}</td><td class="r nw">${c.remises ? m(c.remises) : '—'}</td><td class="r nw">${c.retours ? `${c.retours} · ${m(c.rendu)}` : '—'}</td></tr>`).join('')}</tbody></table></div>`}</div></div>
        <div class="cf-carte"><div class="cf-onglet"><h2>Par article</h2><div class="scroll-x"><table class="list compact" id="cs-par-article"><thead><tr><th>Article</th><th class="r">Quantité</th><th class="r">Ventes</th><th class="cs-part">Part</th></tr></thead><tbody>
          ${x.articles.slice(0, combien).map(y => `<tr><td>${h(y.label)}</td><td class="r nw">${pct(y.qte)}${y.unit && y.unit !== 'u' ? ' ' + h(y.unit) : ''}</td><td class="r nw">${m(y.total)}</td><td class="cs-part">${barre(y.total, x.net)}</td></tr>`).join('')}</tbody></table></div>
          ${x.articles.length > combien ? `<button type="button" class="btn btn-sm mt" id="cs-plus-articles">Les ${Math.min(20, x.articles.length - combien)} suivants…</button>` : ''}</div></div>
        <div class="cf-carte"><div class="cf-onglet"><h2>Comment on t'a payé ${info('cs.especesDuJour')}</h2><p class="small muted" id="cs-modes-dit">Au moment de la vente${x.retours ? `, sans retirer les retours (${m(x.retoursTtc)})` : ''}.</p><table class="list compact"><tbody>${x.modes.map(y => `<tr><td>${h(y.nom)}</td><td class="r nw">${m(y.total)}</td><td class="cs-part">${barre(y.total, x.total)}</td></tr>`).join('')}</tbody></table></div></div>`}
      </div>`;
      $$('[data-periode]').forEach(b => { b.onclick = () => { s.periode = b.dataset.periode; s.combienArticles = 10; drawChiffres(); }; });
      if ($('#cs-plus-articles')) $('#cs-plus-articles').onclick = () => { s.combienArticles = combien + 20; drawChiffres(); };
    };
    if (s.tab === 'tickets') drawTickets(); else if (s.tab === 'chiffres') drawChiffres(); else drawVendre();
  };

  return {
    dessiner: () => { data = o.donnees(); return pageCaisse(); },
    relire: () => { data = o.donnees(); },
    etat: () => caisseEtat,
    changerDeCaissier,
  };
};
