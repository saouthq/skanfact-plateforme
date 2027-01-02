// « Relances » (1.390.469 ; docs/relances.md) : qui relancer aujourd'hui, sur quel ton, par où. Chargé à la demande.
//
// Les règles de l'écran :
//   1. une ligne par client, le plus gros montant d'abord : ce qu'il doit, depuis quand, ce qu'on lui a déjà dit, le message à lui envoyer ;
//   2. une seule liste à la fois : aujourd'hui, ce qui attend (une réponse, une date), ce que le client conteste, ce qui arrive à échéance, les devis ;
//   3. un numéro ou une adresse qui manque se dit à sa place, et se complète de là ;
//   4. « Relancer les N clients » enchaîne les messages, un clic par client, sans revenir à la liste ;
//   5. une date promise se note : le client revient de lui-même le lendemain s'il n'a pas payé.
window.SkanRelances = function (o) {
  const { $, $$, C, h, pl, sPl, info, lbl, lfIc, company, modal, toast, toastUndo, refus, save, etatVide, paginate, pagerBar, bindPager, sortHead, applySort, bindSort, toggleSort, bindRowMenus,
    sansPerdreLaFrappe, apresFrappe, montantCompta, dateFieldHtml, formValues, copierTexte, navigate, bridge, poserGuideMoi, enLecture, peutEcrireDossier, clientById, clientName, nomClientPiece, pastilleClient,
    docCur, docById, effStatus, balance, licenceBlock, demoBlock, updateNavCounts, dansUnLot, poserAdresse, dateCourte, relanceClientForm, bandeDeSuite, paymentForm, encaisserEnsemble, encaisserAvant, ouvrirAvant, releveForm,
    sendByEmail, sendByWhatsApp, ecrireAuComptable, peutEcrireAuCabinet, auLivre, poserAuLivre, chevron, etat: S } = o;
  const data = () => o.donnees(), cur = () => company().currency;
  const argent = (n, dev) => C.money(n, dev || cur()), enBase = x => C.toBase(x.doc, x.remaining, company());
  const peut = () => !enLecture('documents');

  // ---------- ce que la page lit ----------
  // « En retard » se partage en trois : à relancer aujourd'hui (le chiffre du menu, `C.aRelancer`), ce qui attend une réponse ou une date, ce que
  // le client conteste. Les factures d'avant SkanFact y sont avec les autres : un client reçoit un message pour tout ce qu'il doit.
  const ONGLETS = [['jour', 'Aujourd\'hui'], ['attente', 'En attente'], ['litiges', 'Contestées'], ['bientot', 'Bientôt échues'], ['devis', 'Devis sans réponse']];
  function lire(choix) {
    const t = C.today(), q = choix ? '' : S.q.trim().toLowerCase();
    const va = d => (choix ? choix.has(d.id) : !q || C.correspondRecherche(`${d.number || ''} ${nomClientPiece(d)} ${d.subject || ''}`, q));
    const tout = C.retardsClients(data(), company(), t), bientot = C.bientotEchues(data(), company(), t), devis = C.devisSansReponse(data(), company(), t);
    const ranger = f => { const l = tout.filter(x => f(x.doc)); return { jour: l.filter(C.aRelancer), attente: l.filter(x => !x.litige && (x.attente || x.snoozed)), litiges: l.filter(x => x.litige), bientot: bientot.filter(f), devis: devis.filter(f) }; };
    // `entier` : ce que dit le haut de la page. La recherche réduit la liste, pas la journée (1.283.0).
    return { ...ranger(va), tout, entier: ranger(d => !choix || choix.has(d.id)) };
  }
  const nomDe = g => (g.clientId ? clientName(g.clientId) : nomClientPiece(g.factures[0].doc));
  const cleDe = g => g.clientId || `passage:${nomDe(g).trim().toLowerCase()}`;
  const grouper = l => C.relancesParClient(l, company());
  // Un client relancé d'un message pour trois factures les attend ensemble : une ligne. Deux dates de retour, deux lignes.
  function grouperAttente(l) {
    const m = new Map();
    l.forEach(x => { const le = x.snoozed ? x.remindAfter : x.remontre, k = `${x.doc.clientId || nomClientPiece(x.doc)}|${le}`; m.set(k, [...(m.get(k) || []), x]); });
    return [...m].map(([, f]) => ({ ...grouper(f)[0], revient: f[0].snoozed ? f[0].remindAfter : f[0].remontre })).sort((a, b) => a.revient.localeCompare(b.revient) || b.reste - a.reste);
  }
  // Une facture que le livre du cabinet dit déjà réglée (le virement rapproché) ne se relance pas : on propose de la noter payée.
  const regleeAuLivre = x => { const a = !x.avant && auLivre()[x.doc.number]; return a && a.montant > 0.0005 && docCur(x.doc) === cur() ? a : null; };
  const aEnvoyer = g => g.factures.filter(x => !regleeAuLivre(x));

  // ---------- par où le joindre ----------
  // Un numéro fixe n'a en général pas WhatsApp : on l'appelle, on ne lui écrit pas là.
  function joindre(g) {
    const c = g.clientId && clientById(g.clientId); if (!c) return null;
    const d = C.destinatairesPour(c, 'relance' + g.level), portable = t => { const n = C.numeroWhatsApp(t.valeur); return n.ok && !n.fixe; };
    return { mail: d.mails.length > 0, portable: d.tels.some(portable), tel: d.tels.find(t => t.valeur === d.tel) || d.tels[0] || null, tels: d.tels };
  }
  // Le canal proposé : celui de la dernière fois s'il marche encore, sinon WhatsApp, puis l'e-mail, puis l'appel.
  function canalPour(g) {
    const j = joindre(g) || {}, der = (g.derniere || {}).channel;
    if (der === 'email' && j.mail) return 'email';
    return j.portable ? 'whatsapp' : j.mail ? 'email' : j.tel ? 'appel' : 'whatsapp';
  }
  // « à appeler » : le numéro, prêt à toucher depuis un téléphone.
  const lienTel = v => 'tel:' + String(v || '').replace(/[^\d+]/g, '');

  // ---------- ce qu'une ligne dit ----------
  const parOu = r => (r.channel === 'tel' ? 'au téléphone' : r.channel === 'whatsapp' ? 'par WhatsApp' : 'par e-mail');
  const cite = t => (String(t || '').trim() ? `«\u00a0${h(String(t).trim())}\u00a0»` : '');
  const quand = n => (n > 45 ? 'rouge' : n > 15 ? 'ambre' : '');
  const pourquoi = g => { const n = Math.max(0, ...g.factures.map(x => x.reminders.length)); return n ? `Déjà relancé ${n} fois : le ton monte d'un cran à chaque message, sans dépasser ce que dit le retard` : 'Jamais relancé : on commence par un rappel courtois'; };
  // La plus récente promesse de ses factures : tenue ou non, c'est elle qu'on rappelle au téléphone.
  const promesse = g => g.factures.map(x => x.promesse).filter(Boolean).sort((a, b) => a.le.localeCompare(b.le)).pop() || null;
  function dejaFait(g) {
    const n = Math.max(0, ...g.factures.map(x => x.reminders.length)), d = g.derniere, p = promesse(g);
    if (!d) return '<span class="mu">jamais relancé</span>';
    return `<span>${n > 1 ? `Relancé ${n} fois` : 'Relancé une fois'}</span><small>le ${dateCourte(d.date)}, ${parOu(d)}</small>${p && p.manquee ? `<small class="manque" data-promesse>devait payer le ${dateCourte(p.le)}</small>` : ''}${d.note ? `<small class="rl-note">${cite(d.note)}</small>` : ''}`;
  }
  const sesFactures = g => { const x = g.factures[0]; return g.factures.length > 1 ? `${g.factures.length} factures` : `${h(x.doc.number)}${x.doc.subject ? ` · ${h(x.doc.subject)}` : x.avant ? ' · d\'avant SkanFact' : ''}`; };
  const reglees = g => g.factures.filter(regleeAuLivre).map(x => `<small class="ok-text" data-au-livre>${g.factures.length > 1 ? `${h(x.doc.number)} : ` : ''}${argent(regleeAuLivre(x).montant)} déjà réglés au livre de ton cabinet le ${C.fmtDate(regleeAuLivre(x).le)}${g.factures.length > 1 ? ` <button type="button" class="btn-lien" data-noter-payee="${h(x.doc.id)}">La noter payée</button>` : ''}</small>`).join('');
  const celluleClient = (g, sous) => `<td class="cl rl-qui"><span class="cl-i">${pastilleClient(g.clientId || nomDe(g), nomDe(g))}<span><b>${h(nomDe(g))}</b><small>${sous}</small>${reglees(g)}</span></span></td>`;
  // Ses factures se déplient d'un clic sur la ligne ; au clavier, par ce bouton.
  const plier = (g, ouvert) => `<button type="button" class="rl-plus" data-plier aria-expanded="${ouvert}">${sesFactures(g)}${lfIc('bas', 13, 2.2)}</button>`;
  // « 52 jours » est juste au-dessus : l'année ne se dit que si elle se perdrait (1.390.480 : en janvier, elle coupait chaque ligne en deux).
  const echueLe = (d, retard) => (retard < 300 ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : dateCourte(d));
  const celluleRetard = g => `<td class="rl-ret"><b class="${quand(g.retard)}">${pl(g.retard, 'jour')}</b><small>depuis le ${echueLe(g.factures[0].doc.dueDate, g.retard)}</small></td>`;
  function celluleDu(g) {
    const dev = g.devises.filter(d => d !== cur());
    return `<td class="r rl-du"><b>${montantCompta(g.reste)}</b>${dev.length ? `<small>${g.devises.length === 1 ? argent(g.factures.reduce((s, x) => s + x.remaining, 0), dev[0]) : `dont ${dev.join(', ')}`}</small>` : ''}</td>`;
  }
  const boutonMenu = (id, nom) => `<button type="button" class="row-menu-btn btn ico" data-rowmenu="${h(id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Actions sur ${h(nom)}">${lfIc('plus', 16)}</button>`;
  const CANAUX = { whatsapp: ['whatsapp', 'WhatsApp'], email: ['message', 'E-mail'], appel: ['appel', 'Appeler'] };
  function gestes(g, vert) {
    const j = joindre(g), id = cleDe(g), menu = boutonMenu(`g:${id}`, nomDe(g));
    if (!peut()) return menu;
    if (!aEnvoyer(g).length) return `${g.factures.length === 1 ? `<button type="button" class="btn btn-sm rl-large" data-noter-payee="${h(g.factures[0].doc.id)}" title="Le virement est déjà au livre de ton cabinet : la noter payée n'écrit pas un second encaissement">La noter payée</button>` : ''}${menu}`;
    if (!j) return `<span class="mu rl-sans rl-large">client de passage : ni téléphone ni e-mail</span>${menu}`;
    const conseil = vert && canalPour(g), dit = `${g.factures.length > 1 ? `Un seul message pour ses ${g.factures.length} factures, a` : 'A'}u ton « ${C.REMINDER_LABELS[g.level]} »`;
    const envoi = par => (par === 'appel' && o.auDoigt() ? `<a class="btn btn-sm rl-appel${conseil === par ? ' btn-primary' : ''}" href="${h(lienTel(j.tel.valeur))}" data-rel-client="${h(id)}" data-par="appel">${lfIc('appel', 15)} Appeler</a>`
      : `<button type="button" class="btn btn-sm rl-${par}${conseil === par ? ' btn-primary' : ''}" data-rel-client="${h(id)}" data-par="${par}" title="${h(par === 'appel' ? `${j.tel.valeur}${j.tel.nom ? ` · ${j.tel.nom}` : ''}` : dit)}">${lfIc(CANAUX[par][0], 15)} ${CANAUX[par][1]}</button>`);
    const manque = (champ, mot, dire) => (peutEcrireDossier('clients') ? `<button type="button" class="btn btn-sm rl-manque rl-${champ === 'phone' ? 'whatsapp' : 'email'}" data-completer="${h(id)}" data-champ="${champ}" title="${h(dire)}">${lfIc('ajout', 13, 2.4)} ${mot}</button>` : '');
    return `${j.portable ? envoi('whatsapp') : manque('phone', j.tel ? 'Portable' : 'Numéro', j.tel ? 'Sa fiche n\'a qu\'un numéro fixe : ajoute un portable pour lui écrire par WhatsApp' : 'Sa fiche n\'a pas de téléphone : ajoute-le')}${j.mail ? envoi('email') : manque('email', 'E-mail', 'Sa fiche n\'a pas d\'e-mail : ajoute-le')}${j.tel ? envoi('appel') : ''}${menu}`;
  }

  // ---------- le détail d'un client, sous sa ligne ----------
  function histoire(x) {
    const l = x.reminders.slice().reverse();
    if (!l.length) return '<span class="mu">jamais relancée</span>';
    return l.slice(0, 3).map(r => `<span class="rl-h">${dateCourte(r.date)} <span class="mu">${parOu(r)}, ${h(String(C.REMINDER_LABELS[r.level] || 'Relance').toLowerCase())}${r.promis ? ` · paiement promis pour le ${dateCourte(r.promis)}` : ''}</span>${r.note ? ` ${cite(r.note)}` : ''}</span>`).join('') + (l.length > 3 ? `<span class="mu">et ${pl(l.length - 3, 'fois')} avant</span>` : '');
  }
  function detail(g, colonnes) {
    return `<tr class="rl-detail"><td colspan="${colonnes}"><div class="rl-d">${g.factures.map(x => {
      const d = x.doc, entier = x.avant ? Number(x.avant.ttc) || 0 : C.computeTotals(d, company()).netToPay, partie = x.remaining < entier - 0.0005;
      return `<div class="rl-f" data-facture="${h(d.id)}"><span class="rl-fn">${x.avant ? `<b>${h(d.number)}</b>` : `<a href="#/doc/${h(d.id)}"><b>${h(d.number)}</b></a>`}<small>${h(d.subject || (x.avant ? 'd\'avant SkanFact' : ''))}</small></span>
        <span class="rl-fe">échue le ${C.fmtDate(d.dueDate)}<small>${pl(x.daysLate, 'jour')} de retard</small></span>
        <span class="rl-fh">${histoire(x)}</span>
        <span class="rl-fm"><b>${argent(x.remaining, docCur(d))}</b>${partie ? `<small>sur ${argent(entier, docCur(d))}</small>` : ''}</span>
        <span class="rl-fg">${boutonMenu(`f:${d.id}`, d.number)}</span></div>`; }).join('')}</div></td></tr>`;
  }

  // ---------- les listes ----------
  const COLS = [
    { key: 'client', label: 'Client', asc: true, val: g => nomDe(g).toLowerCase() },
    { key: 'late', label: 'En retard', w: '112px', val: g => g.retard },
    { key: 'rest', label: 'À payer', r: true, w: '122px', val: g => g.reste },
    { key: 'last', label: 'Déjà fait', w: '176px', val: g => (g.derniere || {}).date || '' }
  ];
  const piedDe = (g, factures, n) => `<tfoot><tr><td class="rl-qui"><span class="pied-t"><b>${pl(g.length, 'client')}</b><span>${pl(factures, 'facture')}</span></span></td><td class="rl-ret"></td><td class="r rl-du"><b>${montantCompta(C.round3(g.reduce((s, x) => s + x.reste, 0)))}</b></td><td colspan="${n}"></td></tr></tfoot>`;
  function listeJour(l, vert) {
    const g = applySort(grouper(l), COLS, S.sort), v = paginate(g, S.pages.jour);
    return `<div class="panel lf-tab"><table class="list sortable lf-table rl-table rl-etage rl-jour" data-sans-cartes><thead>${sortHead(COLS, S.sort, `<th class="rl-gestes rl-envoyer">${peut() ? 'Message à envoyer' : '<span class="vh">Actions</span>'}</th>`)}</thead>
      ${v.rows.map((x, i) => { const k = cleDe(x), ouvert = S.ouverts.has(k);
    return `<tbody><tr class="clickable${ouvert ? ' ouvert' : ''}" data-groupe="${h(k)}">${celluleClient(x, plier(x, ouvert))}${celluleRetard(x)}${celluleDu(x)}<td class="rl-fait">${dejaFait(x)}</td>
          <td class="rl-gestes"><span class="rl-g rl-canaux">${peut() && aEnvoyer(x).length ? `<span class="rl-ton"><span class="level l${x.level}" title="${h(pourquoi(x))}">${h(C.REMINDER_LABELS[x.level])}</span></span>` : ''}${gestes(x, vert && i === 0)}</span></td></tr>${ouvert ? detail(x, 5) : ''}</tbody>`; }).join('')}
      ${g.length > 1 ? piedDe(g, l.length, 2) : ''}</table>${pagerBar(v.pg, { noun: 'client' })}</div>`;
  }
  function listeAttente(l) {
    const g = grouperAttente(l), v = paginate(g, S.pages.attente);
    const ou = x => { const p = promesse(x), d = x.derniere, dit = d ? `${d.channel === 'tel' ? 'appelé' : 'relancé'} le ${dateCourte(d.date)}${d.channel === 'tel' ? '' : `, ${parOu(d)}`}` : '';
      const reporte = x.factures.some(f => f.snoozed);
      return `<span>${p && !p.manquee ? `Paiement promis pour le ${dateCourte(p.le)}` : reporte ? 'Mis de côté' : 'On attend sa réponse'}</span>${dit ? `<small>${dit}</small>` : ''}${d && d.note ? `<small class="rl-note">${cite(d.note)}</small>` : ''}`; };
    return `<div class="panel lf-tab"><table class="list lf-table rl-table rl-etage rl-att" data-sans-cartes><thead><tr><th>Client</th><th style="width:118px">En retard</th><th class="r" style="width:132px">À payer</th><th style="width:27%">Où on en est</th><th class="rl-rev" style="width:112px">Revient le</th><th class="rl-gestes" style="width:190px"><span class="vh">Actions</span></th></tr></thead>
      ${v.rows.map(x => { const k = `${cleDe(x)}|${x.revient}`, ouvert = S.ouverts.has(k);
    return `<tbody><tr class="clickable${ouvert ? ' ouvert' : ''}" data-groupe="${h(k)}">${celluleClient(x, plier(x, ouvert))}${celluleRetard(x)}${celluleDu(x)}<td class="rl-fait">${ou(x)}</td><td class="rl-rev" data-revient><b>${dateCourte(x.revient)}</b></td>
          <td class="rl-gestes"><span class="rl-g">${peut() ? `<button type="button" class="btn btn-sm" data-paye="${h(k)}">Paiement reçu…</button>` : ''}${boutonMenu(`a:${k}`, nomDe(x))}</span></td></tr>${ouvert ? detail(x, 6) : ''}</tbody>`; }).join('')}</table>${pagerBar(v.pg, { noun: 'client' })}</div>`;
  }
  function listeLitiges(l) {
    const v = paginate(l, S.pages.litiges);
    return `<div class="panel lf-tab"><table class="list lf-table rl-table rl-etage" id="litiges-t" data-sans-cartes><thead><tr><th>Client</th><th style="width:118px">En retard</th><th class="r" style="width:132px">À payer</th><th style="width:30%">Ce que dit le client</th><th class="rl-gestes" style="width:206px"><span class="vh">Actions</span></th></tr></thead><tbody>
      ${v.rows.map(x => { const g = grouper([x])[0];
    return `<tr class="${x.avant ? '' : 'clickable'}" data-litige="${h(x.doc.id)}" data-ouvrir="${x.avant ? '' : h(x.doc.id)}">${celluleClient(g, sesFactures(g))}${celluleRetard(g)}${celluleDu(g)}<td class="rl-fait"><span>${h(x.litige.note)}</span><small>depuis le ${C.fmtDate(x.litige.depuis)}</small></td>
          <td class="rl-gestes"><span class="rl-g">${peut() ? `<button type="button" class="btn btn-sm" data-litige-regle="${h(x.doc.id)}">Le litige est réglé</button>` : ''}${boutonMenu(`f:${x.doc.id}`, x.doc.number)}</span></td></tr>`; }).join('')}</tbody></table>${pagerBar(v.pg, { noun: 'facture' })}</div>`;
  }
  const dansJours = n => (n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : `dans ${n} jours`);
  function listeBientot(l) {
    const L = l.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate)), v = paginate(L, S.pages.bientot);
    return `<div class="panel lf-tab"><table class="list lf-table rl-table" data-sans-cartes><thead><tr><th>Client</th><th style="width:160px">Échéance</th><th class="r" style="width:150px">À payer</th><th class="rl-gestes" style="width:190px"><span class="vh">Actions</span></th></tr></thead><tbody>
      ${v.rows.map(d => `<tr class="clickable" ${d.avant ? `data-fiche="${h(d.clientId)}"` : `data-ouvrir="${h(d.id)}"`}><td class="cl rl-qui"><span class="cl-i">${pastilleClient(d.clientId || nomClientPiece(d), nomClientPiece(d))}<span><b>${h(nomClientPiece(d))}</b><small>${h(d.number)}${d.subject ? ` · ${h(d.subject)}` : d.avant ? ' · d\'avant SkanFact' : ''}</small></span></span></td>
        <td class="rl-ret"><b>${dansJours(C.daysBetween(C.today(), d.dueDate))}</b><small>${C.fmtDate(d.dueDate)}</small></td><td class="r rl-du"><b>${argent(d.avant ? Number(d.avant.reste) || 0 : balance(d).remaining, docCur(d))}</b></td>
        <td class="rl-gestes"><span class="rl-g">${peut() ? `<button type="button" class="btn btn-sm" data-paye-doc="${h(d.id)}">Paiement reçu…</button>` : ''}</span></td></tr>`).join('')}</tbody></table>${pagerBar(v.pg, { noun: 'facture' })}</div>`;
  }
  function listeDevis(l) {
    const v = paginate(l, S.pages.devis);
    return `<div class="panel lf-tab"><table class="list lf-table rl-table rl-etage" data-sans-cartes><thead><tr><th>Client</th><th style="width:196px">Envoyé</th><th class="r" style="width:150px">Montant</th><th style="width:170px">Déjà fait</th><th class="rl-gestes" style="width:250px"><span class="vh">Relancer</span></th></tr></thead><tbody>
      ${v.rows.map(d => { const f = (d.emails || []).filter(x => x.kind === 'relanceDevis'), der = f[f.length - 1], j = joindre({ clientId: d.clientId, level: 1 });
    return `<tr class="clickable" data-ouvrir="${h(d.id)}"><td class="cl rl-qui"><span class="cl-i">${pastilleClient(d.clientId || nomClientPiece(d), nomClientPiece(d))}<span><b>${h(nomClientPiece(d))}</b><small>${h(d.number)}${d.subject ? ` · ${h(d.subject)}` : ''}</small></span></span></td>
        <td class="rl-ret"><b>il y a ${pl(C.daysBetween(d.date, C.today()), 'jour')}</b><small>${effStatus(d) === 'expiré' ? `<span class="manque">a expiré${d.dueDate ? ` le ${dateCourte(d.dueDate)}` : ''}</span>` : d.dueDate ? `valable jusqu'au ${dateCourte(d.dueDate)}` : ''}</small></td>
        <td class="r rl-du"><b>${argent(C.computeTotals(d, company()).totalTTC, docCur(d))}</b></td><td class="rl-fait">${der ? `<span>Relancé ${f.length > 1 ? `${f.length} fois` : 'une fois'}</span><small>le ${dateCourte(der.date)}${der.canal === 'whatsapp' ? ', par WhatsApp' : ', par e-mail'}</small>` : '<span class="mu">jamais relancé</span>'}</td>
        <td class="rl-gestes"><span class="rl-g">${!peut() ? '' : `${j && j.portable ? `<button type="button" class="btn btn-sm" data-qwa="${h(d.id)}">${lfIc('whatsapp', 15)} WhatsApp</button>` : ''}<button type="button" class="btn btn-sm" data-qrem="${h(d.id)}">${lfIc('message', 15)} E-mail</button>`}</span></td></tr>`; }).join('')}</tbody></table>${pagerBar(v.pg, { noun: 'devis', pluriel: 'devis' })}</div>`;
  }
  const LISTES = { jour: listeJour, attente: listeAttente, litiges: listeLitiges, bientot: listeBientot, devis: listeDevis };
  const DIRE = { jour: '', attente: 'Ils reviennent d\'eux-mêmes dans « Aujourd\'hui » le jour dit, s\'ils n\'ont pas payé.', litiges: 'On ne réclame pas ce qu\'on discute : ces factures restent dues, et ne se relancent plus.',
    bientot: 'Elles tombent dans les sept jours. Sans paiement, elles passent dans « Aujourd\'hui » le lendemain.', devis: 'Envoyés il y a plus de dix jours, sans réponse.' };

  // ---------- la page ----------
  // La phrase du haut dit la journée : qui doit, combien, et ce qui traîne depuis longtemps.
  function phrase(l) {
    const g = grouper(l.jour), du = C.round3(g.reduce((s, x) => s + x.reste, 0)), vieux = C.round3(l.jour.filter(x => x.daysLate > 45).reduce((s, x) => s + enBase(x), 0));
    if (g.length) return `${pl(g.length, 'client')} à relancer : <b>${argent(du)}</b> à récupérer${vieux > 0.0005 ? vieux > du - 0.0005 ? ' depuis plus de 45 jours' : `, dont <b>${argent(vieux)}</b> depuis plus de 45 jours` : ''}`;
    const att = grouperAttente(l.attente)[0];
    return att ? `Personne à relancer aujourd'hui : ${pl(l.attente.length, 'facture attend', 'factures attendent')}, la prochaine revient le ${dateCourte(att.revient)}` : l.litiges.length ? `Personne à relancer aujourd'hui : ${pl(l.litiges.length, 'facture est contestée', 'factures sont contestées')}` : 'Aucune facture en retard aujourd\'hui';
  }
  const aEnchainer = l => applySort(grouper(l.entier.jour), COLS, S.sort).filter(g => g.clientId && clientById(g.clientId) && aEnvoyer(g).length);
  function tete(l, choix, vide) {
    const n = vide || !peut() ? 0 : aEnchainer(l).length, ici = choix || S.onglet === 'jour';
    $('#rl-tete').innerHTML = `<div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${chevron}<span>Relances</span></div><h1>Relances ${info('rel.levels')}</h1><p class="sous" id="rl-dit">${vide ? 'Les factures en retard, et le message prêt pour chacune' : phrase(l.entier)}</p></div>
      <div class="actions">${n > 1 && ici ? `<button type="button" class="btn btn-primary" id="rl-tous">${lfIc('cloche', 15)} Relancer les ${n} clients</button>` : ''}</div>`;
    if ($('#rl-tous')) $('#rl-tous').onclick = () => void enchainer(aEnchainer(lire(choix)));
    poserGuideMoi();
  }
  function phraseDuChoix(l, choix) {
    const sans = choix.size - l.jour.length - l.attente.length - l.litiges.length;
    const bouts = [l.jour.length ? `<b>${l.jour.length} à relancer</b>` : '', l.attente.length ? pl(l.attente.length, 'en attente', 'en attente') : '', l.litiges.length ? `${pl(l.litiges.length, 'contestée')} par le client, à régler avec lui` : '', sans > 0 ? `${sans} sans retard` : ''].filter(Boolean);
    return `<div class="banner info" id="rel-choix"><span>${pl(choix.size, 'facture choisie', 'factures choisies')} : ${bouts.join(' · ')}</span><button type="button" class="btn btn-sm" id="rel-tout">Tout montrer</button></div>`;
  }
  const rien = l => { const ailleurs = ONGLETS.filter(([id]) => id !== S.onglet && l[id].length);
    return `<div class="panel vide-f">${lfIc(S.q ? 'recherche' : 'coche', 26, 1.6)}<b>${S.q ? `Rien ne correspond à « ${h(S.q)} » ici` : S.onglet === 'jour' ? 'Personne à relancer aujourd\'hui' : 'Rien ici pour l\'instant'}</b><span>${S.q ? 'La recherche lit le client, le numéro et l\'objet.' : 'Une facture arrive ici toute seule, dès le lendemain de son échéance.'}</span>
      ${ailleurs.length && S.q ? `<span class="inline">${ailleurs.map(([id, n]) => `<button type="button" class="btn btn-sm" data-vers-onglet="${id}">${l[id].length} dans « ${n} »</button>`).join('')}</span>` : ''}${S.q ? '<button type="button" class="btn" id="reset-f">Effacer la recherche</button>' : ''}</div>`; };
  let choixIci = null;
  const dessinerListe = dansUnLot(() => {
    const w = $('#r-wrap'); if (!w) return;
    // Le chiffre du menu suit la page à chaque dessin : un appel noté, un report, une relance le changent (1.293.0).
    updateNavCounts();
    const choix = choixIci, l = lire(choix), vide = !choix && ONGLETS.every(([id]) => !l.entier[id].length);
    tete(l, choix, vide);
    const onglets = ONGLETS.filter(([id]) => id === 'jour' || l.entier[id].length || S.onglet === id);
    $('#rl-barre').hidden = vide || !!choix || onglets.length < 2;
    $('#rl-onglets').innerHTML = onglets.map(([id, nom]) => `<button type="button" role="tab" data-onglet="${id}" class="${S.onglet === id ? 'active' : ''}" aria-selected="${S.onglet === id}">${nom}${l[id].length ? ` <small>${l[id].length}</small>` : ''}</button>`).join('');
    if (vide) { w.innerHTML = pageVide(); brancherVide(w); return; }
    if (choix) {
      w.innerHTML = phraseDuChoix(l, choix) + ONGLETS.slice(0, 3).filter(([id]) => l[id].length).map(([id, nom]) => `<div id="r-${id}" class="rl-pane">${id === 'jour' ? '' : `<h2 class="rl-t2">${nom} ${info(id === 'attente' ? 'rel.attente' : 'rel.litige')}</h2>`}${LISTES[id](l[id], id === 'jour' && !$('#rl-tous'))}</div>`).join('');
      return brancher(w, l);
    }
    const ici = l[S.onglet], g = S.onglet === 'jour' ? grouper(ici).length : 0;
    w.innerHTML = `<div class="filtres"><label class="cherche">${lfIc('recherche', 16)}<input type="search" id="rel-q" class="q" value="${h(S.q)}" placeholder="Client, numéro, objet…" autocomplete="off" aria-label="Chercher dans les relances"><kbd>/</kbd></label>
        ${DIRE[S.onglet] ? `<span class="rl-dire">${DIRE[S.onglet]} ${info({ attente: 'rel.attente', litiges: 'rel.litige', bientot: 'rel.soon', devis: 'rel.quotes' }[S.onglet])}</span>` : ''}
        <span class="f-note" id="f-note">${S.onglet === 'jour' ? `<b>${g}</b> client${sPl(g)} · ${pl(ici.length, 'facture')}` : `<b>${ici.length}</b> ${S.onglet === 'devis' ? 'devis' : `facture${sPl(ici.length)}`}`}</span></div>
      <div id="r-${S.onglet}" class="rl-pane">${ici.length ? LISTES[S.onglet](ici, S.onglet === 'jour' && !$('#rl-tous')) : rien(l)}</div>
      ${!S.q && l.tout.length && peutEcrireAuCabinet() ? carteDuComptable() : ''}
      ${S.onglet === 'jour' && ici.length ? '<p class="rl-pied">Le ton monte d\'un cran à chaque message : un rappel, puis une relance après 15 jours de retard, puis la dernière relance après 45. Les textes se changent dans Réglages, « E-mails ».</p>' : ''}`;
    brancher(w, l);
  });

  // Rien du tout : la page dit qu'elle se remplit toute seule, et quelle facture y viendrait la première (10.12.0).
  function pageVide() {
    const venir = C.facturesAVenir(data(), company()), p = venir[0], faites = data().documents.some(d => d.type === 'facture' && d.number);
    return etatVide('Relancer tes impayés', [
      ...(p ? [`<b>Aucune facture n'est en retard aujourd'hui.</b> La prochaine échéance est celle de <a href="${p.avant ? `#/client/${h(p.doc.clientId)}` : `#/doc/${h(p.doc.id)}`}">${h(p.doc.number)}</a> (${h(clientName(p.doc.clientId))}, ${argent(p.remaining, docCur(p.doc))}) le <b>${C.fmtDate(p.dueDate)}</b>${venir.length > 1 ? `, puis ${pl(venir.length - 1, 'autre facture', 'autres factures')} non échue${sPl(venir.length - 1)}` : ''} : si elle n'est pas réglée ce jour-là, elle apparaîtra ici.`] : []),
      'Dès qu\'une facture dépasse son échéance, elle apparaît ici toute seule : le nombre de jours de retard, ce qui reste à récupérer, et un message prêt à partir. <b>Tu n\'as rien à saisir sur cette page.</b>',
      'Le ton monte d\'un cran à chaque message : un rappel amical, puis une relance, puis la dernière relance, jamais plus vite que le retard (15 jours, puis 45). Les textes se modifient dans Réglages → E-mails.'],
    faites ? [['rel-vers-fac', 'Voir mes factures', true]] : [['rel-vers-new', '+ Créer ma première facture', true]]);
  }
  function brancherVide(w) {
    if ($('#rel-vers-fac', w)) $('#rel-vers-fac', w).onclick = () => navigate('#/factures');
    if ($('#rel-vers-new', w)) $('#rel-vers-new', w).onclick = () => navigate('#/doc/new/facture');
  }

  // ---------- les gestes ----------
  const depart = () => { Object.values(S.pages).forEach(p => { p.page = 1; }); S.cur = -1; };
  function ouvrirOnglet(id) { S.onglet = id; depart(); poserAdresse(id === 'jour' ? '#/relances' : `#/relances/${id}`); dessinerListe(); }
  function brancher(w, l) {
    const jour = grouper(l.jour), attente = grouperAttente(l.attente), toutes = l.jour.concat(l.attente, l.litiges);
    const groupe = k => jour.find(g => cleDe(g) === k), enAttente = k => attente.find(g => `${cleDe(g)}|${g.revient}` === k), item = id => toutes.find(x => x.doc.id === id);
    $$('[data-onglet]').forEach(b => { b.onclick = () => ouvrirOnglet(b.dataset.onglet); });
    $$('[data-vers-onglet]', w).forEach(b => { b.onclick = () => ouvrirOnglet(b.dataset.versOnglet); });
    if ($('#rel-tout', w)) $('#rel-tout', w).onclick = () => navigate('#/relances');
    if ($('#reset-f', w)) $('#reset-f', w).onclick = () => { S.q = ''; depart(); dessinerListe(); };
    if ($('#rel-q', w)) $('#rel-q', w).oninput = e => { S.q = e.target.value; depart(); const c = e.target; apresFrappe(() => sansPerdreLaFrappe(c, dessinerListe)); };
    bindSort(w, k => { S.sort = toggleSort(S.sort, k, COLS); depart(); dessinerListe(); });
    // Chaque pager est lié à SA liste : lié à la page entière, « Suivant » de l'une ferait tourner l'autre.
    Object.keys(S.pages).forEach(id => { if ($(`#r-${id}`, w)) bindPager($(`#r-${id}`, w), S.pages[id], dessinerListe, `#r-${id}`); });
    $$('tr[data-groupe]', w).forEach(tr => { tr.onclick = e => {
      const b = e.target.closest('button, a, input, label'); if (b && b.dataset.plier === undefined) return;
      const k = tr.dataset.groupe; if (S.ouverts.has(k)) S.ouverts.delete(k); else S.ouverts.add(k);
      dessinerListe();
    }; });
    $$('tr[data-ouvrir]', w).forEach(tr => { tr.onclick = e => { if (!e.target.closest('button, a') && tr.dataset.ouvrir) navigate('#/doc/' + tr.dataset.ouvrir); }; });
    $$('[data-rel-client]', w).forEach(b => { b.onclick = () => { const g = groupe(b.dataset.relClient); if (g) relancer(g, b.dataset.par); }; });
    $$('[data-completer]', w).forEach(b => { b.onclick = () => { const g = groupe(b.dataset.completer); if (g) coordonneesForm(g.clientId, b.dataset.champ); }; });
    $$('[data-noter-payee]', w).forEach(b => { b.onclick = () => { const x = item(b.dataset.noterPayee); if (x) paymentForm(x.doc, dessinerListe); }; });
    $$('[data-paye]', w).forEach(b => { b.onclick = () => { const g = enAttente(b.dataset.paye); if (g) paiement(g); }; });
    $$('tr[data-fiche]', w).forEach(tr => { tr.onclick = e => { if (!e.target.closest('button, a')) ouvrirAvant(tr.dataset.fiche); }; });
    $$('[data-paye-doc]', w).forEach(b => { b.onclick = () => { const d = docById(b.dataset.payeDoc); if (d) paymentForm(d, dessinerListe); else encaisserAvant(b.dataset.payeDoc, dessinerListe); }; });
    $$('[data-qrem]', w).forEach(b => { b.onclick = () => sendByEmail(docById(b.dataset.qrem), 'relanceDevis', null, () => {}); });
    $$('[data-qwa]', w).forEach(b => { b.onclick = () => sendByWhatsApp(docById(b.dataset.qwa), 'relanceDevis', null, () => {}); });
    $$('[data-litige-regle]', w).forEach(b => { b.onclick = () => litigeRegle(item(b.dataset.litigeRegle)); });
    if ($('#ei-envoyer', w)) $('#ei-envoyer', w).onclick = () => void envoyerAuComptable();
    bindRowMenus(w, id => (id.startsWith('f:') ? menuFacture(item(id.slice(2))) : menuClient(id.startsWith('a:') ? enAttente(id.slice(2)) : groupe(id.slice(2)), id.startsWith('a:'))),
      id => { const g = id.startsWith('f:') ? null : id.startsWith('a:') ? enAttente(id.slice(2)) : groupe(id.slice(2)); return g ? nomDe(g) : (item(id.slice(2)) || { doc: {} }).doc.number || ''; });
  }
  const relancer = (g, par) => (par === 'appel' ? appelForm(g, dessinerListe) : relanceClientForm({ ...g, factures: g.factures, reglees: g.factures.filter(regleeAuLivre).map(x => x.doc.id) }, dessinerListe, par));
  const payer = x => (x.avant ? encaisserAvant(x.doc.id, dessinerListe) : paymentForm(x.doc, dessinerListe));
  // Un paiement pour plusieurs factures se note d'un coup quand elles sont d'ici et dans notre monnaie. Sinon on demande laquelle est payée : la
  // fenêtre groupée ne connaît ni celles d'avant SkanFact, ni celles en devise, ni le règlement que le cabinet a déjà au livre.
  function paiement(g) {
    if (g.factures.length === 1) return payer(g.factures[0]);
    const ici = g.clientId && !g.factures.some(regleeAuLivre) ? g.factures.filter(x => !x.avant && docCur(x.doc) === cur()) : [];
    if (ici.length === g.factures.length) return encaisserEnsemble(g.clientId, {}, dessinerListe);
    modal(`<h2>Quelle facture est payée ?</h2>
      <p class="small muted">${h(nomDe(g))}</p>
      <ul class="rl-bilan rl-laquelle">${g.factures.map(x => `<li><button type="button" data-payer="${h(x.doc.id)}"><span><b>${h(x.doc.number)}</b><small${regleeAuLivre(x) ? ' class="ok-text"' : ''}>${regleeAuLivre(x) ? 'déjà réglée au livre de ton cabinet' : `échue le ${C.fmtDate(x.doc.dueDate)}`}</small></span><span>${argent(x.remaining, docCur(x.doc))}</span></button></li>`).join('')}</ul>
      <div class="modal-actions">${ici.length > 1 ? `<button type="button" class="btn" id="rl-ensemble">Plusieurs d'un coup…</button>` : ''}<button class="btn" data-close>Annuler</button></div>`,
    (root, close) => {
      $$('[data-payer]', root).forEach(b => { b.onclick = () => { const x = g.factures.find(y => y.doc.id === b.dataset.payer); close(); payer(x); }; });
      if ($('#rl-ensemble', root)) $('#rl-ensemble', root).onclick = () => { close(); encaisserEnsemble(g.clientId, {}, dessinerListe); };
    });
  }
  function menuClient(g, attend) {
    if (!g) return [];
    const une = g.factures.length === 1 ? g.factures[0] : null, j = joindre(g), n = g.factures.length;
    return [
      { icon: 'client', label: 'Ouvrir sa fiche', hint: 'Ses coordonnées, ses pièces, ses paiements', run: () => navigate('#/client/' + g.clientId), si: !!g.clientId },
      { icon: 'ouvrir', label: 'Ouvrir la facture', hint: 'Ses lignes, ses paiements, ses relances', run: () => navigate('#/doc/' + une.doc.id), si: !!une && !une.avant },
      { sep: true, si: peut() },
      { icon: 'message', cle: 'relancer-whatsapp', label: attend ? 'Relancer quand même par WhatsApp' : 'Relancer par WhatsApp', hint: n > 1 ? `Un seul message pour ses ${n} factures` : `Au ton « ${C.REMINDER_LABELS[g.level]} »`, run: () => relancer(g, 'whatsapp'), si: peut() && !!j && aEnvoyer(g).length > 0 },
      { icon: 'cloche', cle: 'relancer-mail', label: attend ? 'Relancer quand même par e-mail' : 'Relancer par e-mail', hint: n > 1 ? `Un seul message pour ses ${n} factures` : `Au ton « ${C.REMINDER_LABELS[g.level]} »`, run: () => relancer(g, 'email'), si: peut() && !!j && aEnvoyer(g).length > 0 },
      { icon: 'telephone', cle: 'relancer-appel', label: 'Noter un appel', hint: 'Ce qu\'il a répondu, la date qu\'il promet', run: () => appelForm(g, dessinerListe), si: peut() },
      { sep: true, si: peut() },
      { icon: 'argent', label: 'Paiement reçu…', hint: n > 1 ? 'Un paiement pour plusieurs factures' : `Reste ${argent(g.factures[0].remaining, docCur(g.factures[0].doc))}`, run: () => paiement(g), si: peut() },
      { icon: 'horloge', label: attend && g.factures.some(x => x.snoozed) ? 'Changer la date…' : 'Ne pas relancer avant…', hint: 'Il revient ici ce jour-là', run: () => reporterForm(g.factures, dessinerListe), si: peut() },
      { icon: 'message', label: 'Le client conteste…', hint: 'Elle ne se relance plus ; ton comptable le saura à la clôture', run: () => litigeForm(une, dessinerListe), si: peut() && !!une },
      { sep: true, si: !!g.clientId },
      { icon: 'pdf', label: 'Relevé de compte du client…', hint: 'Toutes ses pièces ouvertes, et le total', run: () => releveForm(g.clientId), si: !!g.clientId }
    ].filter(x => x.si !== false);
  }
  const menuFacture = x => (!x ? [] : [
    { icon: 'ouvrir', label: 'Ouvrir la facture', hint: 'Ses lignes, ses paiements, ses relances', run: () => navigate('#/doc/' + x.doc.id), si: !x.avant },
    { icon: 'argent', label: 'Paiement reçu…', hint: `Reste ${argent(x.remaining, docCur(x.doc))}`, run: () => payer(x), si: peut() },
    { icon: 'horloge', label: x.snoozed ? 'Changer la date…' : 'Ne pas relancer avant…', hint: 'La facture sort de la liste jusqu\'à cette date', run: () => reporterForm([x], dessinerListe), si: peut() && !x.litige },
    { icon: 'message', label: x.litige ? 'Changer ce que dit le client…' : 'Le client conteste…', hint: x.litige ? '' : 'Elle ne se relance plus ; ton comptable le saura à la clôture', run: () => litigeForm(x, dessinerListe), si: peut() }
  ].filter(y => y.si !== false));

  // La facture, ou celle d'avant, telle que le dossier la garde aujourd'hui.
  const gardee = x => (x.avant ? (data().ventesAvant || []).find(v => v.id === x.doc.id) : docById(x.doc.id));

  // ---------- relancer tout le monde ----------
  // Un message après l'autre, dans l'ordre de la liste : envoyer passe au suivant, « Passer » aussi, « Arrêter là » rend la main. SkanFact n'écrit
  // à personne tout seul : chaque message s'ouvre dans WhatsApp ou dans la messagerie, prêt à partir.
  async function enchainer(l) {
    if (!l.length || await demoBlock('Envoyer des relances')) return;
    const faits = [], passes = [];
    let i = 0;
    const fin = () => (faits.length ? bilan(faits, passes) : toast('Personne n\'a été relancé.', 'info'));
    const suivant = () => {
      const g = l[i]; if (!g) return fin();
      const par = canalPour(g), suite = { rang: i + 1, total: l.length, exemple: true,
        passer: () => { passes.push(g); i++; suivant(); },
        arreter: () => { if (faits.length) toast(`${pl(faits.length, 'client')} relancé${sPl(faits.length)} sur ${l.length} : les autres t'attendent dans la liste.`); },
        annuler: () => { const k = faits.findIndex(x => x.g === g); if (k >= 0) faits.splice(k, 1); } };
      const fait = canal => { faits.push({ g, canal }); i++; dessinerListe(); suivant(); };
      if (par === 'appel') appelForm(g, () => fait('appel'), suite);
      else void relanceClientForm({ ...g, reglees: g.factures.filter(regleeAuLivre).map(x => x.doc.id) }, fait, par, suite);
    };
    suivant();
  }
  function bilan(faits, passes) {
    const dit = { whatsapp: 'WhatsApp', email: 'e-mail', appel: 'appel' };
    modal(`<h2>${pl(faits.length, 'client')} relancé${sPl(faits.length)}</h2>
      <ul class="rl-bilan">${faits.map(({ g, canal }) => `<li>${lfIc('coche', 15, 2.4)}<b>${h(nomDe(g))}</b><span class="mu">${dit[canal] || ''}</span><span>${argent(g.reste)}</span></li>`).join('')}${passes.map(g => `<li class="passe">${lfIc('droite', 15, 2)}<b>${h(nomDe(g))}</b><span class="mu">passé</span><span>${argent(g.reste)}</span></li>`).join('')}</ul>
      <p class="small muted">Sans paiement, ils reviennent d'eux-mêmes dans « Aujourd'hui » dans 7 jours, ou le lendemain de la date promise.</p>
      <div class="modal-actions"><button class="btn btn-primary" data-close>Terminé</button></div>`);
  }

  // ---------- appeler ----------
  // Le numéro, ce qu'il doit, et sa réponse : chaque réponse dit ce qui se passe ensuite. Un appel compte comme un message : le ton de la
  // prochaine relance monte d'un cran.
  const REPONSES = [['promet', 'Il promet de payer le', 'sans paiement, il revient ici le lendemain'], ['rappeler', 'Il faut le rappeler le', 'il revient ici ce jour-là'],
    ['conteste', 'Il conteste la facture', 'on ne la relance plus tant que ce n\'est pas réglé'], ['rien', 'Rien de précis', 'il revient ici dans 7 jours']];
  function appelForm(g, done, suite) {
    const j = joindre(g) || { tels: [] }, une = g.factures.length === 1, c = g.clientId && clientById(g.clientId);
    let issue = '';
    modal(`${bandeDeSuite(suite)}<h2>Appeler ${h(nomDe(g))}</h2>
      ${j.tel ? `<div class="rl-tels">${j.tels.map(t => `<span><a href="${h(lienTel(t.valeur))}">${lfIc('appel', 16)} ${h(t.valeur)}</a>${[t.nom, t.role].filter(Boolean).length ? `<small>${[t.nom, t.role].filter(Boolean).map(h).join(' · ')}</small>` : ''}<button type="button" class="btn btn-sm" data-copier-tel="${h(t.valeur)}">Copier</button></span>`).join('')}</div>` : ''}
      <form id="tf" class="env-charte">
        ${j.tel || !c || !peutEcrireDossier('clients') ? '' : `<label class="field"><span>Son numéro</span><input type="tel" name="tel" placeholder="98 123 456"></label>`}
        <div class="field"><span>${une ? 'La facture' : 'Les factures dont vous avez parlé'}</span><div class="rg-factures">${g.factures.map(x => (une ? `<span><b>${h(x.doc.number)}</b> <small class="muted">· ${argent(x.remaining, docCur(x.doc))} · échue le ${C.fmtDate(x.doc.dueDate)}, ${pl(x.daysLate, 'jour')} de retard</small></span>`
    : `<label class="pop-case"><input type="checkbox" data-fac="${h(x.doc.id)}" checked> <b>${h(x.doc.number)}</b> <small class="muted">· ${argent(x.remaining, docCur(x.doc))} · échue le ${C.fmtDate(x.doc.dueDate)}, ${pl(x.daysLate, 'jour')} de retard</small></label>`)).join('')}</div></div>
        <fieldset class="rl-rep"><legend>Sa réponse</legend>${REPONSES.map(([k, mot, suiteDit]) => `<div class="rl-r"><label><input type="radio" name="reponse" value="${k}"${k === 'rien' ? ' checked' : ''}> <b>${mot}</b></label>${k === 'promet' ? dateFieldHtml('<span class="vh">Le jour promis</span>', 'promis', '', { quick: true }) : k === 'rappeler' ? dateFieldHtml('<span class="vh">Le jour où le rappeler</span>', 'rappel', C.addDays(C.today(), 1), { quick: true }) : ''}<small>${suiteDit}</small></div>`).join('')}</fieldset>
        <label class="field">${lbl('Ce qui a été dit', 'rel.noteTel')}<input type="text" name="note" maxlength="500" placeholder="Ex. : le comptable revient lundi, il fait le virement"></label>
        ${dateFieldHtml(lbl('Date de l\'appel', 'rel.dateTel'), 'date', C.today(), { obligatoire: true })}
      </form>
      <div class="modal-actions"><button class="btn" data-close>${suite ? 'Arrêter là' : 'Annuler'}</button>${suite ? '<button type="button" class="btn" id="rl-passer">Passer</button>' : ''}<button class="btn btn-primary" id="ok">Noter l'appel</button></div>`,
    (root, close) => {
      $$('[data-copier-tel]', root).forEach(b => { b.onclick = () => copierTexte(b.dataset.copierTel, 'Numéro copié'); });
      // Toucher ou écrire une date, c'est choisir sa réponse. Y passer au clavier (Tab) ne change rien.
      [['promis', 'promet'], ['rappel', 'rappeler']].forEach(([champ, k]) => { const boite = $(`[name=${champ}]`, root).closest('.datefield'); ['pointerdown', 'input', 'change'].forEach(ev => boite.addEventListener(ev, () => { $(`[name=reponse][value=${k}]`, root).checked = true; })); });
      if ($('#rl-passer', root)) $('#rl-passer', root).onclick = () => { issue = 'passe'; close(); suite.passer(); };
      $('#ok', root).onclick = () => {
        const v = formValues($('#tf', root)), choisies = une ? g.factures : g.factures.filter(x => $(`[data-fac="${x.doc.id}"]`, root).checked), jour = v.date;
        if (!choisies.length) return refus($('[data-fac]', root), 'Coche au moins une facture.');
        if (!jour) return refus($('[name=date]', root), 'Date obligatoire.');
        if (v.reponse === 'promet' && (!v.promis || v.promis < C.today())) return refus($('[name=promis]', root), v.promis ? 'Choisis une date à venir.' : 'Quel jour a-t-il promis ?');
        if (v.reponse === 'rappeler' && (!v.rappel || v.rappel <= C.today())) return refus($('[name=rappel]', root), 'Choisis un jour à venir.');
        const note = String(v.note || '').trim();
        if (v.reponse === 'conteste' && !note) return refus($('[name=note]', root), 'Écris ce qu\'il conteste : c\'est ce que ton comptable lira.');
        const avant = choisies.map(x => { const s = gardee(x); return s && { x, reminders: (s.reminders || []).slice(), remindAfter: s.remindAfter, litige: s.litige }; }).filter(Boolean);
        const poser = f => { avant.forEach(a => { const s = gardee(a.x); if (s) f(s, a); }); save(true); };
        poser(s => {
          s.reminders = [...(s.reminders || []), { date: jour, level: g.level, channel: 'tel', note, ...(v.reponse === 'promet' ? { promis: v.promis } : {}), ...(choisies.length > 1 ? { groupe: true } : {}) }];
          if (v.reponse === 'promet') s.remindAfter = C.addDays(v.promis, 1); else if (v.reponse === 'rappeler') s.remindAfter = v.rappel;
          if (v.reponse === 'conteste') s.litige = { depuis: jour, note };
        });
        if (v.tel && c && !j.tel) { c.phone = String(v.tel).trim(); save(true); }
        issue = 'fait'; close();
        const dit = { promet: `paiement promis pour le ${C.fmtDate(v.promis)}`, rappeler: `à rappeler le ${C.fmtDate(v.rappel)}`, conteste: `${pl(choisies.length, 'facture contestée', 'factures contestées')}`, rien: 'l\'appel est noté' }[v.reponse];
        toastUndo(`${nomDe(g)} : ${dit}.`, () => { poser((s, a) => { s.reminders = a.reminders; ['remindAfter', 'litige'].forEach(k => { if (a[k]) s[k] = a[k]; else delete s[k]; }); }); if (suite) suite.annuler(); dessinerListe(); });
        if (done) done();
      };
    }, () => { if (suite && !issue) suite.arreter(); });
  }

  // ---------- mettre de côté, contester ----------
  function reporterForm(items, done) {
    const une = items.length === 1 ? items[0].doc : null, deja = items.map(x => (gardee(x) || {}).remindAfter).find(Boolean);
    modal(`<h2>Ne pas relancer avant</h2>
      <p class="small muted">${une ? `${h(une.number)} reste` : `Ses ${items.length} factures restent`} en retard et ${une ? 'compte' : 'comptent'} toujours dans ton « reste à encaisser ». ${une ? 'Elle passe' : 'Elles passent'} dans « En attente » jusqu'à ce jour-là.</p>
      <form id="sf2" class="grid-2">${dateFieldHtml(lbl('Ne pas relancer avant le', 'rel.snooze'), 'remindAfter', deja && deja > C.today() ? deja : C.addDays(C.today(), 15), { quick: true, clearable: true, obligatoire: true })}</form>
      <div class="modal-actions">${deja ? '<button class="btn" id="clear" style="margin-inline-end:auto">Retirer la date</button>' : ''}<button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Mettre de côté</button></div>`,
    (root, close) => {
      const poser = le => { items.forEach(x => { const s = gardee(x); if (!s) return; if (le) s.remindAfter = le; else delete s.remindAfter; }); save(true); close(); if (done) done(); };
      $('#ok', root).onclick = () => {
        const le = formValues($('#sf2', root)).remindAfter; if (!le) return refus($('[name=remindAfter]', root), 'Choisis une date.');
        // (1.379.9, issue 15 V-15) Une date passée était acceptée, puis changée en silence (« on te la remontre le… »).
        if (le <= C.today()) return refus($('[name=remindAfter]', root), 'Choisis une date à venir : aujourd\'hui ou avant, la facture reviendrait tout de suite dans la liste.');
        poser(le); toast(`De côté jusqu'au ${C.fmtDate(le)}.`);
      };
      if ($('#clear', root)) $('#clear', root).onclick = () => { poser(''); toast('Date retirée : la relance est à faire.'); };
    });
  }
  // (1.321.0) Le client CONTESTE une facture : ce qu'il dit, en une phrase (obligatoire : c'est ce que le comptable lira).
  function litigeForm(x, done) {
    const d = x.doc, avant = (gardee(x) || {}).litige || null;
    modal(`<h2>Le client conteste — ${h(d.number)}</h2>
      <p class="small muted">La facture reste due et en retard, mais elle ne se relance plus : on ne réclame pas ce qu'on discute. Elle se range dans « Contestées », et ton comptable le saura à la clôture.</p>
      <form id="lt" class="grid-1"><label class="field obligatoire">${lbl('Ce que dit le client', 'rel.litigeNote')}
        <textarea name="note" rows="3" maxlength="500" placeholder="Ex. : il dit n'avoir reçu que 8 cabines sur 10">${h((avant && avant.note) || '')}</textarea></label></form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Noter le litige</button></div>`,
    (root, close) => {
      $('#ok', root).onclick = () => {
        const note = String(($('[name=note]', root) || {}).value || '').trim(), s = gardee(x);
        if (!note) return refus($('[name=note]', root), 'Écris ce que dit le client : c\'est ce que ton comptable lira.');
        s.litige = { depuis: (avant && avant.depuis) || C.today(), note };
        save(true); close();
        toastUndo(`${d.number} : facture contestée. Elle ne se relance plus.`, () => { const y = gardee(x); if (avant) y.litige = avant; else delete y.litige; save(true); if (done) done(); });
        if (done) done();
      };
    });
  }
  function litigeRegle(x) {
    const s = x && gardee(x); if (!s || !s.litige) return;
    const avant = s.litige;
    delete s.litige; save(); dessinerListe();
    toastUndo(`${x.doc.number} : le litige est réglé, la facture revient dans les relances.`, () => { const y = gardee(x); if (y) y.litige = avant; save(); dessinerListe(); });
  }

  // ---------- ses coordonnées ----------
  // Ce qui manque pour lui écrire, tapé une fois : c'est sa fiche qui le garde. Un second numéro s'ajoute au premier.
  function coordonneesForm(id, champ) {
    const c = clientById(id); if (!c) return;
    const tel = champ === 'phone';
    modal(`<h2>${tel ? 'Le portable' : 'L\'e-mail'} ${h(C.deNom(c.name))}</h2>
      <form id="cof" class="env-charte"><label class="field obligatoire"><span>${tel ? 'Téléphone portable' : 'E-mail'}</span><input type="${tel ? 'tel' : 'email'}" name="valeur" placeholder="${tel ? '98 123 456' : 'email@client.tn'}" autocomplete="off"></label></form>
      <p class="small muted">Gardé sur sa fiche${tel && c.phone ? `, à côté du ${h(c.phone)}` : ''} : tu ne le retapes plus.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
    (root, close) => {
      $('#ok', root).onclick = () => {
        const v = String($('[name=valeur]', root).value || '').trim(), n = tel ? C.numeroWhatsApp(v) : null;
        if (!v) return refus($('[name=valeur]', root), tel ? 'Écris son numéro.' : 'Écris son adresse.');
        if (tel && !n.ok) return refus($('[name=valeur]', root), n.motif.charAt(0).toUpperCase() + n.motif.slice(1) + '.');
        if (!tel && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return refus($('[name=valeur]', root), 'Cette adresse n\'est pas complète : nom@exemple.tn.');
        const f = clientById(id);
        if (tel) f.phone = [String(f.phone || '').trim(), v].filter(Boolean).join(' / '); else f.email = v;
        save(true); close(); toast(`Gardé sur la fiche ${C.deNom(c.name)}.`); dessinerListe();
      };
    });
  }

  // ---------- l'état des impayés, pour le comptable ----------
  // (1.321.0) Un seul état, celui d'aujourd'hui (le renvoyer le remplace). (1.390.245, essai A) Sans ce que son livre dit déjà réglé.
  const dernierEtat = () => (data().etatsImpayes || [])[0] || null;
  const signature = lignes => JSON.stringify((lignes || []).map(l => [l.numero, Number(l.resteTTC) || 0, l.litige || '', Number(l.relances) || 0]));
  const etatDuJour = () => C.etatDesImpayes(data(), company(), undefined, auLivre());
  function carteDuComptable() {
    const e = etatDuJour(), deja = dernierEtat(), pareil = !!deja && signature(deja.lignes) === signature(e.lignes);
    const envoi = !deja ? '' : pareil ? `<p class="small ligne-ok" id="ei-deja"><span aria-hidden="true">✓</span> Envoyé le ${C.fmtDate(C.jourDeLInstant(deja.envoyeLe))} : c'est l'état d'aujourd'hui.</p>`
      : `<p class="small warn-text" id="ei-deja">Envoyé le ${C.fmtDate(C.jourDeLInstant(deja.envoyeLe))} : depuis, un paiement, une relance ou un litige l'a changé. Renvoie-le pour que ton comptable ait le bon.</p>`;
    return `<div class="cf-carte rl-compta" id="ei-comptable"><div><h2>L'état des impayés pour ton comptable ${info('rel.etatComptable')}</h2>
      <p class="small" id="ei-resume">${pl(e.lignes.length, 'facture')} en retard, <b class="nw">${argent(e.total)}</b>${e.contestees ? `, dont ${pl(e.contestees, 'contestée')} par le client` : ''}. À la clôture, ton comptable juge s'il faut une provision pour ce qui risque de ne pas être payé : envoie-lui où tu en es (relances, litiges).</p>${envoi}</div>
      <button class="btn btn-sm" id="ei-envoyer" ${pareil ? 'disabled title="Ton comptable a déjà cet état."' : ''}>${deja && !pareil ? 'Renvoyer' : 'Envoyer'} l'état des impayés</button></div>`;
  }
  async function envoyerAuComptable() {
    if (licenceBlock('Envoyer l\'état des impayés', 'ventes')) return;
    if (bridge.reglementsAuLivre) poserAuLivre(await bridge.reglementsAuLivre().catch(() => auLivre()) || auLivre());
    const e = etatDuJour(), dit = `${pl(e.lignes.length, 'facture')} en retard, ${argent(e.total)}`;
    data().etatsImpayes = [{ id: 'ei', date: C.today(), envoyeLe: new Date().toISOString(), total: e.total, contestees: e.contestees, lignes: e.lignes }];
    save(true); dessinerListe();
    toastUndo(`L'état des impayés est chez ton comptable : ${dit}${e.contestees ? `, dont ${pl(e.contestees, 'contestée')}` : ''}. Il en tient compte à la clôture.`,
      () => ecrireAuComptable(`Bonjour, l'état de mes impayés est envoyé : ${dit}${e.contestees ? `, dont ${pl(e.contestees, 'contestée')} par le client` : ''}. Peux-tu en tenir compte à la clôture ?`), 'Le dire à mon comptable');
  }

  // `quoi` : l'onglet demandé par l'adresse, ou « choix » : quelques factures choisies ailleurs (1.390.422, constat 111), toutes ensemble.
  function dessiner([quoi] = []) {
    choixIci = quoi === 'choix' && S.choix && S.choix.length ? new Set(S.choix) : null;
    S.onglet = ONGLETS.some(x => x[0] === quoi) ? quoi : 'jour';
    S.cur = -1;
    $('#view').innerHTML = `<div class="page-head lf-tete" id="rl-tete"></div>
      <div class="lf mg rl" id="rl"><div class="mg-barre" id="rl-barre" hidden><div class="pa-seg" id="rl-onglets" role="tablist" aria-label="Les relances"></div></div>
        <div id="r-wrap" class="rl-tout"></div>
        <p class="raccourcis">${lfIc('clavier', 14)} <kbd>/</kbd> chercher · <kbd>↑</kbd> <kbd>↓</kbd> d'un client à l'autre · <kbd>Entrée</kbd> ouvrir</p></div>`;
    dessinerListe();
    // 1.390.232 (essai A) — les factures que le cabinet a déjà réglées au livre : lues à l'ouverture, la page se redessine s'il y en a.
    if (bridge.reglementsAuLivre) bridge.reglementsAuLivre(true).then(m => { if (m && Object.keys(m).length) { poserAuLivre(m); if ($('#rl')) dessinerListe(); } }, () => {});
  }
  // Le clavier des listes : « / » cherche, ↑ ↓ passent d'un client à l'autre, Entrée ouvre ses factures.
  document.addEventListener('keydown', e => {
    if (!$('#rl') || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, select, textarea, [contenteditable], .modal, .row-menu')) { if (e.key === 'Escape' && t.id === 'rel-q') t.blur(); return; }
    if (document.querySelector('#modal-root .modal')) return;
    const l = $$('#r-wrap tr.clickable');
    if (e.key === '/' && $('#rel-q')) { e.preventDefault(); $('#rel-q').focus(); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) {
      e.preventDefault();
      const pas = e.key === 'ArrowDown' ? 1 : -1, i = Math.max(0, Math.min(l.length - 1, (S.cur < 0 ? (pas > 0 ? -1 : l.length) : S.cur) + pas));
      l.forEach(x => x.classList.remove('kb')); S.cur = i; l[i].classList.add('kb'); l[i].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && S.cur >= 0 && l[S.cur] && (!t || t === document.body || !t.closest('button, a'))) { e.preventDefault(); l[S.cur].click(); }
  });
  return { dessiner };
};
