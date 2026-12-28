// « Garanties » (1.390.472 ; docs/garanties.md) : ce que tes clients ont chez eux, jusqu'à quand c'est garanti, à qui proposer un contrat. Chargé à la demande.
//
// Les règles de l'écran :
//   1. un client appelle : son appareil se trouve par le numéro, l'article ou son nom, et la page dit tout de suite s'il est garanti ;
//   2. une seule liste à la fois : à proposer, déjà proposées, sous garantie, finies, sans garantie ; chaque chiffre a sa liste ;
//   3. une ligne par client, ses appareils dessous ;
//   4. une proposition se lit une fois, avec ce qu'elle attend : l'envoyer, une réponse, rien de plus.
window.SkanGaranties = function (o) {
  const { $, $$, C, h, pl, info, lbl, lfIc, company, toast, toastUndo, plainError, save, etatVide, paginate, pagerBar, bindPager, bindRowMenus, sansPerdreLaFrappe, apresFrappe, dateFieldHtml, bindDateFields, navigate, bridge,
    poserGuideMoi, enLecture, licenceBlock, dansUnLot, poserAdresse, dateCourte, clientById, clientName, pastilleClient, serialForm, serialById, choisirArticleASuivre, nouvelArticleSuivi, etatGarantie, proposerMaintenance, proposerPourClient,
    ecrireAuComptable, peutEcrireAuCabinet, effStatus, chevron, etat: S } = o;
  const data = () => o.donnees(), peut = () => !enLecture('documents'), corrige = () => !enLecture('serials');
  // Qui ne lit pas les ventes (au magasin) ne peut pas savoir ce qui a été proposé : la page lui répond sur les garanties, sans rien lui dire à proposer.
  const voitVentes = () => !((bridge.droitsDossier() || {}).cachees || []).includes('documents'), depuis = () => (voitVentes() ? 'proposer' : 'sous');

  // ---------- ce que la page lit ----------
  const ONGLETS = [['proposer', 'À proposer'], ['proposees', 'Déjà proposées'], ['sous', 'Sous garantie'], ['finies', 'Finies'], ['sans', 'Sans garantie']];
  const LISTES = ['proposer', 'sous', 'finies', 'sans'];
  function lire() {
    const p = C.parcDesGaranties(data(), S.days), g = C.garantiesParClient;
    return { p, nb: { proposer: p.aProposer.length, proposees: p.propositions.reduce((n, x) => n + x.items.length, 0), sous: p.sous.length, finies: p.finies.length, sans: p.sans.length },
      proposer: g(p.aProposer), proposees: p.propositions, sous: g(p.sous),
      // Finies : la dernière finie d'abord, celle dont le client se souvient.
      finies: g(p.finies).map(x => ({ ...x, items: x.items.slice().reverse() })).sort((a, b) => b.items[0].warrantyEndDate.localeCompare(a.items[0].warrantyEndDate)), sans: g(p.sans) };
  }
  const cleDe = g => g.clientId || g.items[0].id;
  const clients = l => l.filter(g => g.clientId).length;
  const combien = (n, nom) => (n ? `<b>${n}</b> ${nom}${n > 1 ? 's' : ''} · ` : '');

  // ---------- ce qu'une ligne dit ----------
  const boutonMenu = (id, nom) => `<button type="button" class="row-menu-btn btn ico" data-rowmenu="${h(id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Actions sur ${h(nom)}">${lfIc('plus', 16)}</button>`;
  // Les gestes d'une ligne (ses appareils ensemble) ou d'un appareil seul. Un seul geste n'est pas un menu : il s'écrit, et se tait quand le bouton de la
  // ligne le fait déjà.
  function gestes(g) {
    const un = g.items.length === 1 ? g.items[0] : null;
    return [
      ...(g.clientId && peut() ? [{ icon: 'contrat', label: 'Proposer un contrat de maintenance', hint: un ? 'À faire signer, puis à facturer chaque mois' : `Une pièce pour ses ${g.items.length} appareils, à faire signer`, run: () => proposerPourClient(g) },
        { icon: 'nouveau', label: 'Faire un devis plutôt', hint: 'Une ligne par appareil, à faire accepter', run: () => proposerMaintenance(g.clientId, g.items, 'devis') }] : []),
      ...(g.clientId ? [{ icon: 'client', label: 'Ouvrir la fiche du client', hint: 'Son matériel, ses pièces', run: () => navigate('#/client/' + g.clientId) }] : []),
      ...(corrige() ? g.items.slice(0, 6).map(x => ({ icon: 'modifier', label: un ? 'Modifier l\'appareil…' : `Modifier le n° ${x.serial}…`, hint: 'Client, jour de livraison, durée de garantie', run: () => fiche(x.id) })) : [])];
  }
  function menuDe(cle, g, nom, dejaModifier) {
    const l = gestes(g), seul = l.length === 1 && l[0].icon;
    if (l.length > 1) return boutonMenu(cle, nom);
    return seul === 'client' ? `<a class="btn btn-sm" href="#/client/${h(g.clientId)}">Sa fiche</a>` : seul && !dejaModifier ? `<button type="button" class="btn btn-sm" data-fiche="${h(g.items[0].id)}">Modifier</button>` : '';
  }
  const duree = n => (n > 92 ? `${Math.round(n / 30.4)} mois` : pl(n, 'jour'));
  function celluleClient(g) {
    if (!g.clientId) return `<td class="cl gt-qui"><span class="cl-i"><span class="gt-inconnu">${lfIc('personne', 15)}</span><span><b class="mu">Client non indiqué</b></span></span></td>`;
    const c = clientById(g.clientId) || {}, nom = c.name || g.clientName || 'Client', tel = c.phone || c.mobile || '';
    return `<td class="cl gt-qui"><span class="cl-i">${pastilleClient(g.clientId, nom)}<span><b>${h(nom)}</b>${tel ? `<small>${h(tel)}</small>` : ''}</span></span></td>`;
  }
  // Ses appareils se déplient d'un clic sur la ligne ; au clavier, par ce bouton.
  function celluleAppareils(g, ouvert) {
    const noms = [...new Set(g.items.map(x => x.itemLabel || 'Article'))], x = g.items[0], fleche = lfIc('bas', 13, 2.2);
    return `<td class="gt-quoi"><button type="button" class="gt-plus" data-plier aria-expanded="${ouvert}">${g.items.length > 1 ? `<b>${pl(g.items.length, 'appareil')}</b>${fleche}<small>${h(noms.slice(0, 2).join(', '))}${noms.length > 2 ? '…' : ''}</small>`
      : `<b>${h(x.itemLabel || 'Article')}</b>${fleche}<small>n° ${h(x.serial)}</small>`}</button></td>`;
  }
  function celluleFin(x) {
    if (!x.warrantyEndDate) return `<td class="gt-fin">${Number(x.warrantyMonths) ? '<b class="ambre">jour de livraison ?</b><small>sans lui, la garantie ne court pas</small>' : `<b class="mu">vendu sans garantie</b>${x.outDate ? `<small>livré le ${C.fmtDate(x.outDate)}</small>` : ''}`}</td>`;
    const n = x.warrantyDays, dit = x.expired ? `finie depuis ${duree(-n)}` : n === 0 ? 'finit aujourd\'hui' : n === 1 ? 'finit demain' : `finit dans ${duree(n)}`;
    return `<td class="gt-fin"><b class="${x.expired ? 'mu' : n <= 30 ? 'ambre' : ''}">${dit}</b><small>le ${C.fmtDate(x.warrantyEndDate)}</small></td>`;
  }
  const piece = d => `<a href="#/doc/${h(d.id)}">${h(d.number || (d.type === 'devis' ? 'Devis en brouillon' : 'Contrat en brouillon'))}</a>`;
  function livraison(x) {
    const d = x.outDocId && data().documents.find(y => y.id === x.outDocId);
    return `${x.outDate ? `livré le ${C.fmtDate(x.outDate)}` : 'jour de livraison non indiqué'}${d && voitVentes() ? ` <small><a href="#/doc/${h(d.id)}">${h(d.number || 'pièce en brouillon')}</a></small>` : ''}`;
  }
  const detail = (items, colonnes, ix) => `<tr class="gt-detail"><td colspan="${colonnes}"><div class="gt-d">${items.map(x => `<div class="gt-f" data-appareil="${h(x.id)}"><span><b>${h(x.itemLabel || 'Article')}</b><small>n° ${h(x.serial)}</small></span>
      <span>${livraison(x)}</span><span>${etatGarantie(x)}${ix.get(x.id) ? `<small>proposé : ${piece(ix.get(x.id))}</small>` : ''}</span><span class="gt-fg">${menuDe(`x:${x.id}`, { clientId: x.clientId, items: [x] }, x.serial)}</span></div>`).join('')}</div></td></tr>`;
  const corps = (cle, ligne, sous) => { const ouvert = S.ouverts.has(cle); return `<tbody><tr class="clickable${ouvert ? ' ouvert' : ''}" data-groupe="${h(cle)}">${ligne(ouvert)}</tr>${ouvert ? sous : ''}</tbody>`; };

  // ---------- les listes ----------
  const tableau = (classe, titres, corpsHtml, pg, nom, plus) => `<div class="panel lf-tab"><table class="list lf-table gt-table ${classe}" data-sans-cartes><thead><tr>${titres.map(([t, k]) => `<th class="${k}">${t}</th>`).join('')}</tr></thead>${corpsHtml}</table>${pagerBar(pg, { noun: nom, ...plus })}</div>`;
  const GESTES = ['<span class="vh">Actions</span>', 'gt-gestes'];
  function gesteDe(id, g, vert) {
    if (id === 'sans') return !corrige() ? '' : g.items.length > 1 ? '<button type="button" class="btn btn-sm" data-plier>Voir ses appareils</button>' : `<button type="button" class="btn btn-sm" data-fiche="${h(g.items[0].id)}">Indiquer sa garantie</button>`;
    if (!g.clientId) return corrige() ? `<button type="button" class="btn btn-sm gt-manque" data-fiche="${h(g.items[0].id)}">${lfIc('ajout', 13, 2.4)} Son client</button>` : '';
    return (id === 'proposer' || id === 'finies') && peut() ? `<button type="button" class="btn btn-sm${vert ? ' btn-primary' : ''}" data-proposer="${h(g.clientId)}">Proposer un contrat</button>` : '';
  }
  function listeClients(id, l, ix) {
    // Un seul bouton vert : le premier client à qui l'on peut proposer.
    const v = paginate(l, S.pages[id]), premier = id === 'proposer' && peut() ? v.rows.find(g => g.clientId) : null;
    return tableau(`gt-${id}`, [['Client', ''], ['Ses appareils', 'gt-quoi'], ['Garantie', 'gt-fin'], GESTES], v.rows.map(g => corps(`${id}:${cleDe(g)}`,
      ouvert => `${celluleClient(g)}${celluleAppareils(g, ouvert)}${celluleFin(g.items[0])}<td class="gt-gestes"><span class="gt-g">${gesteDe(id, g, g === premier)}${menuDe(`g:${cleDe(g)}`, g, g.clientName || 'cet appareil', true)}</span></td>`, detail(g.items, 4, ix))).join(''), v.pg, 'client');
  }
  // Une proposition est une pièce : un contrat pour trois climatiseurs est UNE ligne, pas trois.
  function ouEnEst(d) {
    const st = effStatus(d), nom = d.type === 'devis' ? 'devis' : 'contrat', age = Math.max(0, C.daysBetween(d.date || C.today(), C.today())), il = age === 0 ? 'aujourd\'hui' : `il y a ${duree(age)}`;
    if (st === 'brouillon') return ['ambre', 'Pas encore envoyé', `${nom} commencé ${il}`];
    if (st === 'signé' || st === 'accepté') return ['vert', st === 'signé' ? 'Signé' : 'Accepté', `le ${dateCourte(d.signedDate || d.date)}`];
    if (st === 'refusé' || st === 'terminé') return ['mu', st === 'refusé' ? 'Refusé' : 'Terminé', `${nom} du ${dateCourte(d.date)}`];
    if (st === 'expiré') return ['ambre', 'Sans réponse', 'la validité du devis est passée'];
    return ['', 'Attend sa réponse', `${nom} fait ${il}`];
  }
  function listePropositions(l, ix) {
    const v = paginate(l, S.pages.proposees);
    return tableau('gt-proposees', [['Client', ''], ['Ses appareils', 'gt-quoi'], ['Où on en est', 'gt-ou'], ['Garantie', 'gt-fin'], GESTES], v.rows.map(({ doc, items }) => {
      const g = { clientId: doc.clientId, clientName: clientName(doc.clientId), items }, [ton, dit, sous] = ouEnEst(doc), nom = doc.type === 'devis' ? 'devis' : 'contrat';
      return corps(`proposees:${doc.id}`, ouvert => `${celluleClient(g)}${celluleAppareils(g, ouvert)}<td class="gt-ou"><b class="${ton}">${dit}</b><small>${sous}</small></td>${celluleFin(items[0])}<td class="gt-gestes"><span class="gt-g"><button type="button" class="btn btn-sm" data-piece="${h(doc.id)}">${effStatus(doc) === 'brouillon' && peut() ? `Finir le ${nom}` : `Ouvrir le ${nom}`}</button></span></td>`, detail(items, 5, ix));
    }).join(''), v.pg, 'proposition');
  }
  // Un client appelle : la recherche lit tous les numéros, en stock, vendus ou revenus.
  function trouves(q, l, ix) {
    const tout = C.serialList(data()).filter(x => C.correspondRecherche(`${x.serial} ${x.itemLabel} ${x.clientName}`, q)), v = paginate(tout, S.pages.q), chez = new Set(l.p.livres.map(x => x.id));
    if (!tout.length) return `<div class="panel vide-f">${lfIc('recherche', 26, 1.6)}<b>Aucun appareil ne correspond à « ${h(S.q.trim())} »</b><span>La recherche lit le numéro de série, l'article et le client.</span><button type="button" class="btn" id="gt-efface">Effacer la recherche</button></div>`;
    const rien = '<span class="mu">—</span>';
    return tableau('gt-trouves', [['Appareil', ''], ['Client', 'gt-chez'], ['Livraison', 'gt-livre'], ['Garantie', 'gt-etat'], ['<span class="vh">Actions</span>', 'gt-point']], v.rows.map(x => { const vendu = chez.has(x.id), reserve = x.status === 'vendu' && !vendu;
      return `<tbody><tr${corrige() ? ' class="clickable"' : ''} data-ser-id="${h(x.id)}"><td class="gt-qui"><b>${h(x.itemLabel || 'Article')}</b><small>n° ${h(x.serial)}</small></td>
        <td class="gt-chez">${vendu ? (x.clientId ? `<a href="#/client/${h(x.clientId)}">${h(x.clientName || 'Client')}</a>` : '<span class="mu">client non indiqué</span>') : rien}</td><td class="gt-livre">${vendu ? livraison(x) : rien}</td>
        <td class="gt-etat">${reserve ? '<span class="badge">En stock, réservé sur un brouillon</span>' : etatGarantie(x)}${ix.get(x.id) ? `<small>proposé : ${piece(ix.get(x.id))}</small>` : ''}</td><td class="gt-point">${menuDe(`x:${x.id}`, { clientId: vendu ? x.clientId : '', items: [x] }, x.serial)}</td></tr></tbody>`; }).join(''), v.pg, 'appareil');
  }

  // ---------- la page ----------
  function phrase(l) {
    const n = clients(l.proposer), proche = l.sous[0];
    if (l.nb.proposer && voitVentes()) return `<b>${pl(l.nb.proposer, 'garantie finit', 'garanties finissent')}</b> d'ici ${S.days} jours${n ? `, chez ${pl(n, 'client')}` : ''} : c'est le moment de proposer un contrat de maintenance`;
    if (proche) return `<b>${pl(l.nb.sous, 'appareil')}</b> sous garantie${clients(l.sous) ? ` chez ${pl(clients(l.sous), 'client')}` : ''} ; la prochaine garantie finit le ${C.fmtDate(proche.items[0].warrantyEndDate)}`;
    return 'Ce que tes clients ont chez eux, et jusqu\'à quand c\'est garanti';
  }
  const DIRE = { proposees: 'La pièce garde les numéros qu\'elle couvre : ces appareils ne sont plus à proposer.', finies: 'La garantie est finie, et aucun contrat n\'a été proposé.', sans: 'Vendus sans durée de garantie. Si c\'est un oubli, elle s\'ajoute sur la fiche de l\'appareil.' };
  const RIEN = { proposees: 'Aucune proposition pour l\'instant', sous: 'Aucun appareil sous garantie chez un client', finies: 'Aucune garantie finie sans contrat', sans: 'Chaque appareil vendu a sa garantie' };
  function rien(id, l, ix) {
    const proche = id === 'proposer' && l.p.sous.find(x => !ix.has(x.id));
    return `<div class="panel vide-f">${lfIc('coche', 26, 1.6)}<b>${id === 'proposer' ? `Rien à proposer d'ici ${S.days} jours` : RIEN[id]}</b><span>${proche ? `La prochaine garantie à finir : ${h(proche.itemLabel)} n° ${h(proche.serial)}${proche.clientName ? ` chez ${h(proche.clientName)}` : ''}, le <b class="nw">${C.fmtDate(proche.warrantyEndDate)}</b>.` : 'Un appareil vendu avec son numéro de série arrive ici de lui-même.'}</span></div>`;
  }
  const tete = (dit, actions) => `<div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${chevron}<a href="#/stock">Stock</a>${chevron}<span>Garanties</span></div><h1>Garanties ${info('ser.ending')}</h1><p class="sous" id="gt-dit">${dit}</p></div><div class="actions">${actions}</div></div>`;
  const depart = () => { Object.values(S.pages).forEach(p => { p.page = 1; }); S.cur = -1; };
  function ouvrirOnglet(id) { S.onglet = id; S.q = ''; depart(); poserAdresse(id === depuis() ? '#/garanties' : `#/garanties/${id}`); liste(); }
  const liste = dansUnLot(() => {
    const w = $('#gt-corps'); if (!w) return;
    const l = lire(), q = S.q.trim().toLowerCase(), ix = C.propositionsDeGarantie(data()), id = S.onglet, ici = l[id];
    $('#gt-dit').innerHTML = phrase(l);
    // « À proposer » et « Sous garantie » restent, même vides : c'est ce que la page tient. Les autres viennent quand ils ont quelque chose à dire.
    $('#gt-onglets').innerHTML = ONGLETS.filter(([x]) => (/^propos/.test(x) ? voitVentes() && (x === 'proposer' || l.nb[x] || id === x) : x === 'sous' || l.nb[x] || id === x)).map(([x, nom]) => { const actif = !q && id === x; return `<button type="button" role="tab" data-onglet="${x}" class="${actif ? 'active' : ''}" aria-selected="${actif}">${nom}${l.nb[x] ? ` <small>${l.nb[x]}</small>` : ''}</button>`; }).join('');
    w.innerHTML = `<div class="filtres"><label class="cherche gt-cherche">${lfIc('recherche', 16)}<input type="search" id="g-q" class="q" value="${h(S.q)}" placeholder="Un client appelle ? N° de série, nom…" autocomplete="off" aria-label="Chercher un appareil"><kbd>/</kbd></label>
        ${q ? '' : id === 'proposer' ? `<label class="gt-horizon">Finit d'ici <select id="g-days">${[30, 60, 90, 180, 365].map(d => `<option value="${d}"${S.days === d ? ' selected' : ''}>${d} jours</option>`).join('')}</select> ${info('gar.aproposer')}</label>` : DIRE[id] && (id !== 'finies' || voitVentes()) ? `<span class="gt-dire">${DIRE[id]}${id === 'proposees' ? ' ' + info('gar.proposees') : ''}</span>` : ''}
        ${q || !ici.length ? '' : `<span class="f-note"><span>${combien(id === 'proposees' ? ici.length : clients(ici), id === 'proposees' ? 'proposition' : 'client')}${pl(l.nb[id], 'appareil')}</span></span>`}</div>
      <div id="${q ? 'g-trouves' : `g-${id}`}" class="gt-pane">${q ? trouves(q, l, ix) : !ici.length ? rien(id, l, ix) : id === 'proposees' ? listePropositions(ici, ix) : listeClients(id, ici, ix)}</div>
      <div id="gar-comptable">${!q && peutEcrireAuCabinet() ? carteDuComptable() : ''}</div>`;
    brancher(w, l);
  });
  function dessiner([voulu] = []) {
    if (!C.serializedItems(data()).length) return sansAppareil();
    S.onglet = ONGLETS.some(([id]) => id === voulu) && (voitVentes() || !/^propos/.test(voulu)) ? voulu : depuis(); S.cur = -1;
    $('#view').innerHTML = `${tete('', `<button type="button" class="btn" id="g-export">${lfIc('exporter', 15)} Exporter</button>`)}
      <div class="lf mg gt" id="gt"><div class="mg-barre"><div class="pa-seg" id="gt-onglets" role="tablist" aria-label="Les garanties"></div></div><div id="gt-corps" class="gt-tout"></div>
        <p class="raccourcis">${lfIc('clavier', 14)} <kbd>/</kbd> chercher · <kbd>↑</kbd> <kbd>↓</kbd> d'une ligne à l'autre · <kbd>Entrée</kbd> ouvrir</p></div>`;
    $('#g-export').onclick = () => exporter().catch(e => toast(plainError(e), true));
    poserGuideMoi();
    liste();
  }
  // 10.12.0 — une entreprise qui ne suit aucun article par numéro lisait « aucune garantie ne se termine » : une phrase rassurante sur un univers vide.
  // La page dit à quoi elle sert et donne le geste qui la remplit.
  function sansAppareil() {
    $('#view').innerHTML = `${tete('Ce que tes clients ont chez eux, et jusqu\'à quand c\'est garanti', '')}<div class="lf mg gt" id="gt">
      ${etatVide('Aucun article suivi par numéro de série', [
    'Cette page annonce les garanties qui se terminent chez tes clients : c\'est le moment naturel de proposer un contrat de maintenance. Elle se remplit à partir des numéros de série enregistrés à la vente.',
    'Un article se suit par numéro quand on veut savoir <b>quel appareil</b> est chez <b>quel client</b> : un ordinateur, une machine, un climatiseur. Les fournitures vendues au mètre ou au kilo ne se suivent pas ainsi.'
  ], data().catalog.length ? [['g-choisir', 'Choisir un article à suivre…', true], ['g-suivre', '+ Nouvel article suivi']] : [['g-suivre', '+ Nouvel article suivi', true]])}</div>`;
    if ($('#g-choisir')) $('#g-choisir').onclick = choisirArticleASuivre;
    $('#g-suivre').onclick = nouvelArticleSuivi;
    poserGuideMoi();
  }

  // ---------- les gestes ----------
  const fiche = id => { const x = serialById(id); if (x) serialForm(x, liste); };
  function brancher(w, l) {
    const groupe = cle => (S.onglet === 'proposees' ? null : l[S.onglet].find(g => cleDe(g) === cle)) || LISTES.flatMap(id => l[id]).find(g => cleDe(g) === cle);
    $$('#gt-onglets [data-onglet]').forEach(b => { b.onclick = () => ouvrirOnglet(b.dataset.onglet); });
    const q = $('#g-q', w);
    q.oninput = () => { S.q = q.value; S.pages.q.page = 1; S.cur = -1; apresFrappe(() => sansPerdreLaFrappe(q, liste)); };
    if ($('#gt-efface', w)) $('#gt-efface', w).onclick = () => { S.q = ''; liste(); };
    if ($('#g-days', w)) $('#g-days', w).onchange = e => { S.days = Number(e.target.value); S.pages.proposer.page = 1; liste(); };
    $$('tr[data-groupe]', w).forEach(tr => { tr.onclick = e => {
      const b = e.target.closest('button, a'); if (b && b.dataset.plier === undefined) return;
      const k = tr.dataset.groupe; if (S.ouverts.has(k)) S.ouverts.delete(k); else S.ouverts.add(k);
      liste();
    }; });
    $$('tr.clickable[data-ser-id]', w).forEach(tr => { tr.onclick = e => { if (!e.target.closest('button, a')) fiche(tr.dataset.serId); }; });
    $$('[data-fiche]', w).forEach(b => { b.onclick = () => fiche(b.dataset.fiche); });
    $$('[data-proposer]', w).forEach(b => { b.onclick = () => { const g = groupe(b.dataset.proposer); if (g) proposerPourClient(g); }; });
    $$('[data-piece]', w).forEach(b => { b.onclick = () => navigate('#/doc/' + b.dataset.piece); });
    const vise = cle => { const id = cle.slice(2), x = cle.startsWith('x:') && C.serialList(data()).find(y => y.id === id); return x ? { clientId: l.p.livres.some(y => y.id === id) ? x.clientId : '', items: [x] } : groupe(id); };
    bindRowMenus(w, cle => { const g = vise(cle); return g ? gestes(g) : []; }, cle => { const g = vise(cle); return g ? (cle.startsWith('x:') ? g.items[0].serial : g.clientName || g.items[0].serial) : ''; });
    const pane = $('.gt-pane', w), voisin = S.q.trim() ? S.pages.q : S.pages[S.onglet]; bindPager(pane, voisin, liste, `#${pane.id}`);
    const c = $('#gar-comptable', w); if (c.firstElementChild) { bindDateFields(c); brancherLeComptable(); }
  }
  // Le clavier des listes : « / » cherche, ↑ ↓ passent d'une ligne à l'autre, Entrée ouvre.
  document.addEventListener('keydown', e => {
    if (!$('#gt') || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, select, textarea, [contenteditable], .modal, .row-menu')) { if (e.key === 'Escape' && t.id === 'g-q') t.blur(); return; }
    if (document.querySelector('#modal-root .modal')) return;
    const l = $$('#gt-corps tr.clickable');
    if (e.key === '/' && $('#g-q')) { e.preventDefault(); $('#g-q').focus(); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) {
      e.preventDefault();
      const pas = e.key === 'ArrowDown' ? 1 : -1, i = Math.max(0, Math.min(l.length - 1, (S.cur < 0 ? (pas > 0 ? -1 : l.length) : S.cur) + pas));
      l.forEach(x => x.classList.remove('kb')); S.cur = i; l[i].classList.add('kb'); l[i].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && S.cur >= 0 && l[S.cur] && (!t || t === document.body || !t.closest('button, a'))) { e.preventDefault(); l[S.cur].click(); }
  });
  async function exporter() {
    const ix = C.propositionsDeGarantie(data());
    const rows = C.parcDesGaranties(data(), S.days).livres.map(x => { const d = ix.get(x.id); return { article: x.itemLabel, numero: x.serial, client: x.clientName, livre: x.outDate || '', fin: x.warrantyEndDate || '',
      etat: !x.warrantyEndDate ? 'sans garantie' : x.expired ? 'hors garantie' : 'sous garantie', proposition: d ? `${d.number || 'brouillon'} (${d.status})` : '' }; });
    const cols = [{ key: 'article', label: 'Article' }, { key: 'numero', label: 'Numéro de série' }, { key: 'client', label: 'Client' }, { key: 'livre', label: 'Livré le', type: 'date' },
      { key: 'fin', label: 'Fin de garantie', type: 'date' }, { key: 'etat', label: 'État' }, { key: 'proposition', label: 'Proposition' }];
    const f = await bridge.saveText(`garanties-${C.today()}.csv`, C.toCsv(rows, cols));
    if (f) toast('Exporté : ' + String(f).split(/[\\/]/).pop());
  }

  // ---------- pour le comptable ----------
  // (1.322.0) À la clôture, il juge s'il faut une provision pour les réparations que l'entreprise fera gratuitement sur ce qu'elle a déjà vendu. Elle lui
  // envoie l'état à une date (le 31 décembre passé s'il y avait des appareils garantis, sinon aujourd'hui) ; renvoyé pour la même date, il remplace le premier.
  const signature = e => JSON.stringify([Number(e.nombre) || 0, Number(e.ht) || 0, (e.articles || []).map(a => [a.libelle, Number(a.nombre) || 0, Number(a.ht) || 0, a.fin]), Number((e.annee || {}).nombre) || 0, Number((e.annee || {}).ht) || 0]);
  function dateParDefaut() {
    const finAn = `${Number(C.today().slice(0, 4)) - 1}-12-31`;
    return C.etatDesGaranties(data(), finAn, company()).nombre ? finAn : C.today();
  }
  function carteDuComptable() {
    if (!S.dateComptable) S.dateComptable = dateParDefaut();
    const e = C.etatDesGaranties(data(), S.dateComptable, company()), cur = company().currency;
    const deja = (data().etatsGaranties || []).find(x => x.date === e.date) || null, pareil = !!deja && signature(deja) === signature(e);
    const longue = e.articles.reduce((m, a) => (a.fin > m ? a.fin : m), '');
    const resume = e.nombre ? `${pl(e.nombre, 'appareil')} sous garantie chez ${pl(e.clients, 'client')}, vendus <b class="nw">${C.money(e.ht, cur)}</b> HT ; la plus longue garantie court jusqu'au ${C.fmtDate(longue)}.` : 'Aucun appareil livré n\'est sous garantie à cette date : il n\'y a rien à envoyer.';
    const an = e.annee.nombre ? ` Vendus avec une garantie en ${e.date.slice(0, 4)} : ${pl(e.annee.nombre, 'appareil')}, ${C.money(e.annee.ht, cur)} HT.` : '';
    const le = deja ? C.fmtDate(C.jourDeLInstant(deja.envoyeLe)) : '';
    return `<div class="panel gt-compta" id="gc-carte"><div><h2>Le parc sous garantie, pour ton comptable ${info('gar.etatComptable')}</h2>
        <p class="small muted">À la clôture, il juge s'il faut une provision pour les réparations que tu feras gratuitement. Il reçoit, par article, combien d'appareils et ce qu'ils ont été vendus : ni tes clients, ni les numéros.</p>
        <p class="small" id="gc-resume">${resume}${an}</p>
        ${!deja ? '' : pareil ? `<p class="small ligne-ok" id="gc-deja"><span aria-hidden="true">✓</span> Envoyé le ${le} : c'est l'état d'aujourd'hui.</p>` : `<p class="small warn-text" id="gc-deja">Envoyé le ${le} : depuis, un appareil livré ou rendu, ou une garantie, l'a changé. Renvoie-le pour que ton comptable ait le bon.</p>`}</div>
      <div class="gt-envoi"><label class="small">${lbl('Au', 'gar.etatDate')} ${dateFieldHtml('', 'garDate', S.dateComptable, {})}</label>
        <button class="btn" id="gc-envoyer" ${e.nombre && !pareil ? '' : 'disabled'} title="${!e.nombre ? 'Rien sous garantie à cette date.' : pareil ? 'Ton comptable a déjà cet état.' : ''}">${deja && !pareil ? 'Renvoyer' : 'Envoyer'} l'état du ${C.fmtDate(e.date)}</button></div></div>`;
  }
  function brancherLeComptable() {
    const champ = $('#gar-comptable input[name=garDate]'), b = $('#gc-envoyer');
    champ.onchange = () => { S.dateComptable = champ.value || C.today(); liste(); };
    b.onclick = () => {
      if (licenceBlock('Envoyer l\'état du parc sous garantie', 'stock')) return;
      const e = C.etatDesGaranties(data(), S.dateComptable, company()), cur = company().currency;
      if (!e.nombre) return;
      data().etatsGaranties = (data().etatsGaranties || []).filter(x => x.date !== e.date)
        .concat([{ id: 'eg-' + e.date, date: e.date, envoyeLe: new Date().toISOString(), nombre: e.nombre, clients: e.clients, ht: e.ht, articles: e.articles, annee: e.annee }]);
      save(true); liste();
      toastUndo(`Le parc sous garantie au ${C.fmtDate(e.date)} est chez ton comptable : ${pl(e.nombre, 'appareil')}, vendus ${C.money(e.ht, cur)} HT. Il juge s'il faut une provision.`,
        () => ecrireAuComptable(`Bonjour, l'état de mon parc sous garantie au ${C.fmtDate(e.date)} est envoyé : ${pl(e.nombre, 'appareil')}, vendus ${C.money(e.ht, cur)} HT. Peux-tu en tenir compte à la clôture ?`), 'Le dire à mon comptable');
    };
  }
  return { dessiner };
};
