// Les pages des commandes fournisseurs et des réceptions (1.390.512 ; docs/commandes-fournisseurs.md) : la liste, une commande ou une demande de prix, une réception. Elles vivaient
// dans l'application, que tout le monde télécharge ; elles se demandent à leur première ouverture (docs/leger.md). Leur code n'a pas changé : ce qui bouge pendant qu'une page est ouverte
// (les données, la garde d'une page modifiée, une commande à reprendre) se lit par une fonction, jamais par une copie.
window.SkanCommandes = function (o) {
  const { C, $, $$, h, clavierLocal, bridge, save, closedBlock, refus, allerAuTaux, plainError, forget, company, deepCopy, pct, sansPerdreLaFrappe, direPasCharge, info, lbl, messageOuvert,
    poserDevise, toast, toastUndo, modal, confirmDialog, choiceDialog, field, lireMontant, frChiffre, lireChiffre, formValues, combo, choixArticles, bindCombo, suggererCatalogue,
    prixApresTaux, prixSuiventDevise, prixConnu, phraseSansTaux, deviseFournisseur, vendeurDe, tauxSuiventFournisseur, dateFieldHtml, UNIT_OTHER, uniteHtml, unitOptions,
    bindUnitSelect, enregistrerDevientPrincipal, setGuard, clearGuard, reportDirty, navigate, remplacerPage, retourListe, pageCachee, ICONE_CHEVRON, dansUnLot, render, toggleSort,
    applySort, sortHead, bindSort, paginate, pagerBar, bindPager, etatVide, nomAchat, pl, montantU, lfIc, lfJm, lfJmA, quandCommence, bandeauReprise, tauxLu, enLecture, auteurAutre,
    refusAuteur, telechargerLeModele, lienModele, articleNeuf, nomOuCode, catalogForm, estResponsable, lireAccords, montantAccord, instantAccord, accordDe, chiffresAccord,
    brancherDecisions, boutonsDecision, supplierById, supplierName, NOM_DIVERS, supplierForm, fournisseursEnService, purchaseById, commandesF, receptionsF, commandeFById, MOTS_CF,
    badgeCF, etatAfficheCF, etatCF, facturerReceptions, facturerCommande, lignesAchat, photosDuClasseur, aEtiqueter, quoiArrive, soldesDeLAchat, soldeClos, noterArrivee, attendueDite,
    ecouterLaDouchette, articleScanne, scanSurUnePiece, scannerUnePiece, codeSansCompte, compteGarde, phraseDuCompte, ligneDeLArticle, refuserQuantiteImpossible, etiqueterLArrivage,
    scannerPhoto, auDoigt, preparerLeScanner, boutonScanner, chargerArrivage, guard, accordsVus, arrivage, reprise, poserReprise } = o;
  const data = () => o.donnees();

  // ---------- l'accord d'un responsable, au-delà du montant permis (brique 114 ; 03 D11) ----------
  // La même règle que le serveur (`controlerCommandes`) : le propriétaire et l'administrateur commandent sans accord ;
  // une commande déjà partie qui ne grossit pas passe ; sinon, au-delà du seuil, il faut un accord pour au moins ce
  // montant. Ses chiffres (dans la devise de l'entreprise), ou null.
  function commandeSansAccord(o, avant) {
    if (estResponsable() || !o || o.status !== 'envoyée') return null;
    const seuil = Number(company().commandeAccordAuDela) || 0;
    const montant = C.montantCommandeFournisseur(o, company());
    if (!(seuil > 0) || !(montant > seuil)) return null;
    if (avant && avant.status === 'envoyée' && montant <= C.montantCommandeFournisseur(avant, company())) return null;
    const a = accordDe(o.id, 'commande');
    const entier = Math.round(montant * Math.pow(10, C.decimalsFor(company().currency)));
    if (a && a.statut === 'accorde' && Number(a.montant) >= entier) return null;
    return { montant, seuil };
  }
  // La commande ne part pas encore : on propose de demander l'accord (elle reste enregistrée telle qu'elle était).
  async function proposerAccordCommande(o, besoin, apres) {
    const dev = company().currency;
    const c = await choiceDialog('Demander l\'accord d\'un responsable ?', `La commande ${o.number || ''} fait ${C.money(besoin.montant, dev)} hors taxes, au-delà des ${C.money(besoin.seuil, dev)} permis sans accord : elle ne part pas encore. Le propriétaire ou un administrateur voit ta demande sur son accueil ; tu l'envoies dès qu'il l'accorde.`,
      'Demander l\'accord', null, 'Pas maintenant', { id: 'accord-question' });
    if (c !== 'a') return;
    try {
      const r = await bridge.demanderAccordCommande(deepCopy(o));
      toast(`Accord demandé${r.responsables && r.responsables.length ? ' à ' + r.responsables.join(', ') : ''} : la commande partira dès qu'il sera donné.`);
    } catch (x) { toast(plainError(x), true); return; }
    try { await lireAccords(); } catch { /* le bandeau se relira à la prochaine ouverture */ }
    apres();
  }
  // Sur une commande : où en est sa demande (et, pour le responsable, les deux gestes).
  function contenuBandeauCommande(id) {
    const a = accordDe(id, 'commande');
    if (!a) return '';
    const chiffres = chiffresAccord(a);
    const o = (data().supplierOrders || []).find(x => x.id === id) || {};
    if (a.statut === 'en_attente' && !a.mienne && accordsVus().peutDecider) {
      return `<div class="banner info lock-banner"><span><b>${h(a.demandeur)} demande ton accord</b> pour envoyer cette commande : ${chiffres}. ${info('doc.commandeAccord')}</span>
        <span class="lock-go">${boutonsDecision(a)}</span></div>`;
    }
    if (a.statut === 'en_attente') {
      return `<div class="banner info lock-banner"><span><b>Accord demandé</b> le ${h(instantAccord(a.demandeLe))}${a.mienne ? '' : ` par ${h(a.demandeur)}`} (${chiffres}) : en attente du propriétaire ou d'un administrateur. La commande partira une fois l'accord donné. ${info('doc.commandeAccord')}</span></div>`;
    }
    if (a.statut === 'accorde') {
      return `<div class="banner info lock-banner"><span><b>Accordée par ${h(a.decideur)}</b> le ${h(instantAccord(a.decideLe))}, pour ${montantAccord(a.montant)} hors taxes : ${o.status === 'envoyée' ? 'la commande est partie.' : 'la commande peut partir.'} Si elle grossit, l'accord est à redemander. ${info('doc.commandeAccord')}</span>
        ${o.status === 'envoyée' ? '' : '<span class="lock-go"><button class="btn btn-sm" id="cf-envoyer">Marquer envoyée</button></span>'}</div>`;
    }
    return `<div class="banner info lock-banner"><span><b>Refusée par ${h(a.decideur)}</b> le ${h(instantAccord(a.decideLe))}${a.motif ? ` : « ${h(a.motif)} »` : ''}. La commande ne part pas : réduis-la, ou redemande l'accord plus tard. ${info('doc.commandeAccord')}</span></div>`;
  }
  // `envoyer` : le geste de la page, quand l'accord est donné (le statut « Envoyée », puis Enregistrer) ; `relu` : la
  // page redit ce qui dépend des demandes (l'avertissement sous les totaux) une fois qu'elles sont lues.
  function bandeauAccordCommande(o, envoyer, relu) {
    setTimeout(() => {
      const poser = () => {
        const el = $('#accord-banner');
        if (!el || el.dataset.piece !== o.id) return;
        el.innerHTML = contenuBandeauCommande(o.id);
        brancherDecisions(el, poser);
        if ($('#cf-envoyer', el)) $('#cf-envoyer', el).onclick = envoyer;
        relu();
      };
      poser();
      lireAccords().then(poser, () => { /* sans réseau : ce qu'on avait lu reste */ });
    }, 0);
    return `<div id="accord-banner" data-piece="${h(o.id)}">${contenuBandeauCommande(o.id)}</div>`;
  }
  // Avant le geste : la commande dépasse le montant permis sans accord (sans accord qui la couvre).
  function avisAccordCommande(o, avant) {
    if (!o || o.status === 'demande') return '';
    const b = commandeSansAccord({ ...o, status: 'envoyée' }, avant);
    return b ? `<p class="small warn-text mt" id="cf-accord-avis">Cette commande fait ${h(C.money(b.montant, company().currency))} hors taxes, au-delà des ${h(C.money(b.seuil, company().currency))} permis sans accord : elle ne part (« Envoyée ») qu'avec l'accord du propriétaire ou d'un administrateur. En l'enregistrant, tu pourras le demander. ${info('doc.commandeAccord')}</p>` : '';
  }
  const receptionById = id => receptionsF().find(r => r.id === id);
  // (1.390.422, constat 108) Une demande de prix a sa propre suite (DP-…) ; retenue, elle devient une commande et prend son
  // numéro de bon de commande (BCF-…), en gardant celui de la demande. Une demande numérotée BCF-… avant la 1.390.422 le garde.
  const numeroterCF = o => {
    const prefixe = C.estDemandePrix(o) ? 'DP' : 'BCF';
    if (o.number && !(prefixe === 'BCF' && /^DP-/.test(o.number))) return;
    if (o.number) o.demandeNumero = o.number;
    o.number = C.numeroSuivant(data(), commandesF(), prefixe, o.date);
  };
  // On ne commande pas à « Dépenses diverses » (constat 103) : ce fournisseur porte les dépenses sans fournisseur.
  const pourCommander = garder => fournisseursEnService(garder).filter(x => x.id === garder || !(x.divers || x.name === NOM_DIVERS));
  const parDateCF = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.number || '').localeCompare(a.number || '', undefined, { numeric: true }) || (b.createdAt || 0) - (a.createdAt || 0);
  // (1.311.0) Les fournisseurs en service, et celui que la commande porte déjà (`fournisseursEnService`).
  const fournisseursCF = garder => pourCommander(garder).map(x => ({
    v: x.id, label: x.name, sub: [x.contact, x.matricule ? 'MF ' + x.matricule : ''].filter(Boolean).join(' · '), text: `${x.name} ${x.contact || ''} ${x.matricule || ''}` }));
  const commandesf = (parts) => {
    if (parts[0] === 'receptions' || parts[0] === 'commandes') etatCF.onglet = parts[0];
    const onglet = etatCF.onglet;
    const cmds = commandesF().slice().sort(parDateCF), recs = receptionsF().slice().sort(parDateCF);
    // Ce que « À faire » annonce, marqué dans la liste qu'il ouvre (brique 90) : les mêmes fonctions.
    const enRetard = new Set(C.commandesFournisseurEnRetard(data()).map(x => x.id));
    const aFacturerR = new Set(C.receptionsAFacturer(data()).map(x => x.id));
    const aFacturerC = new Set(C.receptionsAFacturer(data()).map(x => x.orderId));
    // (1.390.508) Ce qui est facturé et encore en route se reçoit aussi : l'onglet Réceptions le montre d'abord, le plus proche en tête.
    const enMer = C.achatsEnRoute(data()), etatMer = etatCF.enRoute || (etatCF.enRoute = { page: 1 });
    const vide = !cmds.length && !recs.length && !enMer.length;
    // (1.279.0) L'en-tête du modèle (chemin, titre, phrase) et quatre chiffres au-dessus des onglets, comme le Stock et le
    // Catalogue : ce qui est en cours (et ce qu'il engage, en dinars), ce qui est en retard, ce qui est reçu sans être
    // facturé, les brouillons. Les deux chiffres qui demandent un geste ouvrent l'onglet où il se fait.
    const enCours = cmds.filter(x => ['envoyée', 'partielle'].includes(C.statutCommandeFournisseur(data(), x)));
    const engage = C.round3(enCours.reduce((a, x) => a + (Number(C.montantResteCommandeFournisseur(data(), x, company())) || 0), 0));
    const brouillons = cmds.filter(x => C.statutCommandeFournisseur(data(), x) === 'brouillon').length;
    const chiffreCF = (lbl2, val, sous, ton, aller) => `<div class="mg-chiffre"${aller ? ` data-aller="${aller}" role="button" tabindex="0"` : ''}><span class="mu">${lbl2}</span><b class="${ton || ''}">${val}</b><small>${sous}</small></div>`;
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Commandes fournisseurs</span></div><h1>Commandes fournisseurs ${info('cf.page')}</h1><p class="sous">Ce que tu commandes, ce qui est livré, ce qui reste à recevoir et à facturer</p></div>
        <div class="actions"><button class="btn" id="cf-new-demande">+ Demande de prix</button><button class="btn ${vide ? '' : 'btn-primary'}" id="cf-new">+ Nouvelle commande</button></div></div>
      ${vide ? etatVide('Ce que tu commandes à tes fournisseurs', ['La commande part chez le fournisseur en PDF ; chaque livraison se reçoit, et ce qui manque reste à recevoir, ligne par ligne. La marchandise reçue entre en stock.'],
        [['cf-vide-new', '+ Nouvelle commande', true]]) : `
      <div class="lf mg ca cf">
        <div class="cf-carte mg-resume" id="cf-resume">${chiffreCF('En cours', String(enCours.length), !enCours.length ? 'rien qui attende une livraison' : engage ? `${montantU(engage, company().currency)} HT engagés` : 'tout est facturé, en route')
          + chiffreCF('En retard', String(enRetard.size), enRetard.size ? 'livraison souhaitée dépassée — voir lesquelles' : 'rien en retard', enRetard.size ? 'rouge' : 'vert', enRetard.size ? 'commandes' : '')
          + chiffreCF('Reçu, à facturer', String(aFacturerR.size), aFacturerR.size ? 'la facture du fournisseur manque — voir lesquelles' : 'tout ce qui est reçu est facturé', aFacturerR.size ? 'ambre' : '', aFacturerR.size ? 'receptions' : '')
          + chiffreCF('Brouillons', String(brouillons), brouillons ? 'pas encore envoyées au fournisseur' : 'aucune commande en attente d\'envoi')}</div>
        <div class="mg-barre"><div class="pa-seg" id="cf-tabs" role="tablist" aria-label="Commandes et réceptions">
          <button type="button" role="tab" data-tab="commandes" aria-selected="${onglet === 'commandes'}" class="${onglet === 'commandes' ? 'active' : ''}">Commandes <span class="tab-n">${cmds.length}</span></button>
          <button type="button" role="tab" data-tab="receptions" aria-selected="${onglet === 'receptions'}" class="${onglet === 'receptions' ? 'active' : ''}">Réceptions <span class="tab-n">${recs.length}</span></button>
        </div></div>
        ${onglet === 'receptions' && enMer.length ? '<div class="cf-carte"><div class="cf-onglet"><h2 class="cf-mer-t">En route</h2><div id="cf-mer"></div></div></div>' : ''}
        <div class="cf-carte"><div class="cf-onglet"><div id="cf-list"></div></div></div>
      </div>`}`;
    const nouvelle = () => navigate('#/commandef/new');
    $('#cf-new-demande').onclick = () => navigate('#/commandef/new/demande');
    $('#cf-new').onclick = nouvelle;
    if ($('#cf-vide-new')) $('#cf-vide-new').onclick = nouvelle;
    if (vide) return;
    $$('#cf-tabs button').forEach(b => { b.onclick = () => navigate('#/commandesf/' + b.dataset.tab); });
    $$('#cf-resume [data-aller]').forEach(x => {
      const aller = () => navigate('#/commandesf/' + x.dataset.aller);
      x.onclick = aller; x.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aller(); } };
    });
    // (1.389.11, ENTACHATS-23) La page promet « ce qui reste à recevoir et à facturer » : la liste des commandes le dit en
    // colonne (le reste HT, par la fonction du moteur), se cherche (numéro, fournisseur, article, commande d'une réception)
    // et se trie par ses en-têtes, comme les autres listes.
    // Seule une commande partie chez le fournisseur attend une livraison : un brouillon n'est pas commandé, une commande
    // annulée ou reçue n'attend plus rien — même règle que la carte « En cours » au-dessus.
    // (1.390.509) Dans la devise de la commande, comme son total : le reste se comptait en dinars et s'écrivait en dollars. Ce qui est facturé et en route reste à recevoir.
    const resteCF = x => ['envoyée', 'partielle'].includes(C.statutCommandeFournisseur(data(), x)) ? Number(C.resteARecevoirHT(data(), x, company(), true)) || 0 : 0;
    const colsCF = onglet === 'commandes' ? [
      { key: 'num', label: 'Numéro', asc: true, val: x => x.number || '' },
      { key: 'four', label: 'Fournisseur', asc: true, val: x => supplierName(x.supplierId).toLowerCase() },
      { key: 'date', label: 'Date', val: x => x.date || '' },
      { key: 'due', label: 'Livraison souhaitée', val: x => x.dueDate || '' },
      { key: 'st', label: 'Statut', asc: true, val: x => etatAfficheCF(x, aFacturerC) },
      { key: 'ht', label: 'Total HT', r: true, val: x => C.toBase(x, C.computeTotals(x, company()).netHT, company()) },
      { key: 'reste', label: 'Reste à recevoir HT', r: true, val: x => C.toBase(x, resteCF(x), company()) },
    ] : [
      { key: 'num', label: 'Numéro', asc: true, val: x => x.number || '' },
      { key: 'four', label: 'Fournisseur', asc: true, val: x => supplierName(x.supplierId).toLowerCase() },
      { key: 'cmd', label: 'Commande ou facture', asc: true, val: x => x.orderNumber || (C.factureDeLArrivee(data(), x) || {}).number || '' },
      { key: 'date', label: 'Date', val: x => x.date || '' },
      { key: 'st', label: 'Statut', asc: true, val: x => x.status || '' },
      { key: 'lignes', label: 'Lignes', r: true, val: x => (x.lines || []).length },
    ];
    const dessinerMer = () => {
      const zone = $('#cf-mer'); if (!zone) return;
      const { rows, pg } = paginate(enMer, etatMer), auj = C.today();
      zone.innerHTML = `<div class="scroll-x"><table class="list"><thead><tr><th>Facture</th><th>Fournisseur</th><th>Attendue le</th><th>Ce qui est en route</th><th></th></tr></thead><tbody>${rows.map(e => `<tr>
          <td class="nw"><a href="#/achat/${h(e.achat.id)}"><b>${h(nomAchat(e.achat))}</b></a></td><td>${h(supplierName(e.achat.supplierId))}</td><td class="nw">${e.attendueLe ? `${C.fmtDate(e.attendueLe)}${e.attendueLe < auj ? ' <span class="warn-text small nw">jour passé</span>' : ''}` : '<span class="muted">sans date</span>'}</td>
          <td>${quoiArrive(e.lignes)}</td><td class="r">${enLecture('receptions') ? '' : `<button type="button" class="btn btn-sm" data-arrivee="${h(e.achat.id)}">${e.recu ? 'Le reste est arrivé…' : 'Elle est arrivée…'}</button>`}</td></tr>`).join('')}</tbody></table></div>${pagerBar(pg, { noun: 'facture', grandTotal: enMer.length })}`;
      bindPager(zone, etatMer, dessinerMer);
      $$('[data-arrivee]', zone).forEach(b => { b.onclick = () => noterArrivee([b.dataset.arrivee], () => render(true)); });
    };
    dessinerMer();
    const texteCF = x => [x.number, supplierName(x.supplierId), x.orderNumber, C.factureDeLArrivee(data(), x) ? nomAchat(C.factureDeLArrivee(data(), x)) : '', (x.lines || []).map(l => l.label).join(' ')].join(' ');
    const dessiner = dansUnLot(() => {
      const toutes = onglet === 'commandes' ? cmds : recs;
      const st = etatCF[onglet];
      const q = (st.q || '').trim();
      const gardees = q ? toutes.filter(x => C.correspondRecherche(texteCF(x), q)) : toutes;
      const liste = st.sort ? applySort(gardees, colsCF, st.sort) : gardees;
      const { rows, pg } = paginate(liste, st);
      const nomL = onglet === 'commandes' ? 'commande' : 'réception';
      const barre = `<div class="filtres cf-filtres"><label class="cherche">${lfIc('recherche', 16)}<input id="cf-q" type="search" value="${h(st.q || '')}" placeholder="${onglet === 'commandes' ? 'Numéro, fournisseur, article…' : 'Numéro, fournisseur, commande, article…'}" aria-label="Chercher une ${nomL}"></label>
        <span class="f-note">${q ? `<b>${gardees.length}</b> sur ${pl(toutes.length, nomL)}` : `<b>${toutes.length}</b> ${toutes.length > 1 ? nomL + 's' : nomL}`}</span></div>`;
      $('#cf-list').innerHTML = !toutes.length
        ? `<div class="empty mini">${onglet === 'commandes' ? 'Aucune commande pour l\'instant.' : 'Aucune réception pour l\'instant : une réception se fait depuis sa commande, « Recevoir », ou depuis une facture en route, « Elle est arrivée ».'}</div>`
        : `${barre}${!gardees.length ? `<div class="empty mini">Aucune ${nomL} ne correspond à « ${h(q)} ».</div>` : `<div class="scroll-x"><table class="list"><thead>${sortHead(colsCF, st.sort)}</thead><tbody>
          ${rows.map(x => onglet === 'commandes'
            ? `<tr><td class="nw"><a href="#/commandef/${h(x.id)}"><b>${h(x.number || '(brouillon)')}</b></a></td><td>${h(supplierName(x.supplierId))}</td>
                <td class="nw">${h(C.fmtDate(x.date))}</td><td class="nw">${x.dueDate ? h(C.fmtDate(x.dueDate)) : '—'}</td><td>${badgeCF(etatAfficheCF(x, aFacturerC))}${enRetard.has(x.id) ? ' <span class="warn-text small nw">en retard</span>' : ''}</td>
                <td class="r num nw">${h(C.money(C.computeTotals(x, company()).netHT, x.currency || company().currency))}</td>
                <td class="r num nw">${resteCF(x) > 0.0005 ? h(C.money(resteCF(x), x.currency || company().currency)) : '<span class="muted">—</span>'}</td></tr>`
            : `<tr><td class="nw"><a href="#/reception/${h(x.id)}"><b>${h(x.number || '(brouillon)')}</b></a></td><td>${h(supplierName(x.supplierId))}</td>
                <td class="nw">${x.orderId ? `<a href="#/commandef/${h(x.orderId)}">${h(x.orderNumber || '—')}</a>` : C.factureDeLArrivee(data(), x) ? `<a href="#/achat/${h(x.achat)}">${h(nomAchat(C.factureDeLArrivee(data(), x)))}</a>` : '—'}</td><td class="nw">${h(C.fmtDate(x.date))}</td><td>${badgeCF(x.status)}${aFacturerR.has(x.id) ? ' <span class="small muted nw">à facturer</span>' : ''}</td>
                <td class="r num">${(x.lines || []).length}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(pg, { noun: nomL, grandTotal: toutes.length })}`}`;
      bindPager($('#cf-list'), st, dessiner);
      bindSort($('#cf-list'), key => { if (typeof key === 'string') { st.sort = toggleSort(st.sort, key, colsCF); st.page = 1; } dessiner(); });
      const champ = $('#cf-q');
      if (champ) champ.oninput = () => { st.q = champ.value; st.page = 1; sansPerdreLaFrappe(champ, dessiner); };
    });
    dessiner();
  };
  // Une commande qui a une réception (même en préparation), ou une facture, ne change plus : elle ne se « renvoie » pas non plus.
  const figeeAvant = cmd => { const s = C.suiviCommandeFournisseur(data(), cmd); return s.receptions.length + s.factures.length > 0; };
  // Le courriel prêt d'un bon de commande : le numéro, la date, la livraison souhaitée, ce qu'on attend en retour.
  const mailCommandeFournisseur = cmd => {
    const nom = company().name || '';
    // (1.390.422, constat 104) La demande de prix part comme la commande, avec ce qu'on attend en retour : ses prix et son délai.
    if (C.estDemandePrix(cmd)) {
      return { subject: `Demande de prix ${cmd.number}${nom ? ' — ' + nom : ''}`,
        body: `Bonjour,\n\nVeuillez trouver ci-joint notre demande de prix ${cmd.number} du ${C.fmtDate(cmd.date)}${cmd.dueDate ? `, pour une livraison souhaitée le ${C.fmtDate(cmd.dueDate)}` : ''}.\n\n`
          + 'Merci de nous indiquer vos prix unitaires hors taxes et votre délai de livraison pour ces articles.\n\nCordialement,\n' + nom };
    }
    return { subject: `Bon de commande ${cmd.number}${nom ? ' — ' + nom : ''}`,
      body: `Bonjour,\n\nVeuillez trouver ci-joint notre bon de commande ${cmd.number} du ${C.fmtDate(cmd.date)}${cmd.dueDate ? `, à livrer le ${C.fmtDate(cmd.dueDate)}` : ''}.\n\n`
        + 'Merci de nous confirmer la disponibilité et le délai de livraison.\n\nCordialement,\n' + nom };
  };
  const commandef = (parts) => {
    const isNew = parts[0] === 'new';
    const stored = isNew ? null : commandeFById(parts[0]);
    if (!isNew && !stored) return navigate('#/commandesf');
    const reprisCf = !!(isNew && reprise() && reprise().hash === location.hash);
    const o = reprisCf ? reprise().o : stored ? deepCopy(stored) : { id: C.uid(), type: 'commandeFournisseur', number: '', status: parts[1] === 'demande' ? 'demande' : 'brouillon', date: C.today(), dueDate: '',
      // (1.390.401) Dans la devise des factures de ce fournisseur, comme la facture d'achat : le bon partait en dinars à Shenzhen.
      supplierId: parts[1] && supplierById(parts[1]) ? parts[1] : '', reference: '', currency: deviseFournisseur(supplierById(parts[1])), exchangeRate: '', discountRate: 0,
      lines: [{ label: '', description: '', qty: 1, unit: '', unitPrice: 0, vatRate: C.tauxAchatPropose(company(), null, parts[1] ? supplierById(parts[1]) : null) }], notes: '', createdAt: Date.now() };
    o.type = 'commandeFournisseur';
    const suivi = stored ? C.suiviCommandeFournisseur(data(), stored) : null;
    const statut = stored ? C.statutCommandeFournisseur(data(), stored) : 'brouillon';
    const etatAffiche = stored ? etatAfficheCF(stored) : 'brouillon';
    const close = stored ? (stored.status === 'soldée' || /^annul/.test(stored.status || '')) : false;
    // Une demande de prix (brique 89) ne reçoit rien : elle se compare, puis se commande.
    const demande = !!(stored && stored.status === 'demande');
    // (1.390.422, constat 108) Non retenue ou annulée, elle garde son titre : ni frise, ni « commande ».
    const demandeClose = !!stored && !demande && C.estDemandePrix(stored);
    // (plateforme, lot achats) Une demande de prix sans aucun prix répondu : l'étape suivante est de l'envoyer ;
    // « Commander » le devient quand les prix du fournisseur sont saisis.
    const demandeSansPrix = demande && !(stored.lines || []).some(l => Number(l.unitPrice) > 0);
    const groupe = demande ? C.comparerDemandes(data(), stored) : null;
    const aRecevoir = !!(stored && stored.number && suivi.aProposer && !close && !demande);
    // Le même mot dans la frise et dans la colonne de droite : « Recevoir le reste » dès qu'une réception existe.
    const recevoirLibelle = suivi && (suivi.receptions.length || suivi.factures.length) ? 'Recevoir le reste' : 'Recevoir';
    // (1.285.0, F2 du Stock joué à la souris) Un bon en brouillon n'est pas encore parti : son étape suivante est de
    // l'envoyer au fournisseur (le PDF joint, puis « envoyée »), pas de le recevoir — on recevait une marchandise jamais
    // commandée. « Recevoir » reste à côté : une commande passée par téléphone se reçoit sans être envoyée.
    const aEnvoyer = !!(stored && stored.number && stored.status === 'brouillon' && !close && !demande && !figeeAvant(stored));
    const aFacturer = stored ? C.receptionsAFacturer(data()).filter(r => r.orderId === stored.id) : [];
    // Les factures du fournisseur qui couvrent ses réceptions (brique 88 : avec leurs écarts).
    // (1.390.509) Et celles saisies avant la marchandise ; `enMer` : ce qu'on en attend encore, le plus proche d'abord.
    const factures = suivi ? (data().purchases || []).filter(x => (x.receptions || []).some(y => suivi.receptions.some(r => r.id === y.id))).concat(suivi.factures) : [];
    const enMer = suivi && suivi.factures.length ? C.achatsEnRoute(data()).filter(e => suivi.factures.includes(e.achat)) : [];
    const recue = !!(suivi && (suivi.receptions.some(r => r.status === 'validée') || suivi.factures.length));
    // Sa facture peut se saisir avant que rien n'arrive : c'est l'étape suivante chez un fournisseur à l'étranger, un geste à côté chez un autre.
    const facturable = aRecevoir && !enLecture('purchases') && C.moduleOn(data(), 'stock') && !pageCachee('stock') && C.lignesAchatDeCommande(data(), stored).some(l => l.destination === 'stock');
    const factureDAbord = !!suivi && !suivi.receptions.length && (suivi.factures.length > 0 || (facturable && C.fournisseurEtranger(vendeurDe(stored), company())));
    // (1.357.2) La case Statut ne contredit pas le titre : une commande qui a reçu garde son statut choisi (« envoyée »,
    // c'est lui qu'elle enregistre), mais l'option se lit comme ce que disent ses réceptions — « Reçue et facturée ».
    // Seuls « Soldée » et « Annulée » restent des choix à la main ; sur une commande soldée, l'option qui la rouvre se lit
    // comme l'état qu'elle lui rendrait (« Reçue en partie »), pas « Envoyée ».
    const etatSiOuverte = suivi && suivi.recue ? (aFacturer.length ? 'reçue' : 'facturée') : suivi && suivi.partielle ? 'partielle' : etatAffiche === 'enroute' ? etatAffiche : 'envoyée';
    const motStatutCF = s => recue && s === 'envoyée' ? etatSiOuverte : s === 'annulée' && stored && stored.nonRetenue ? 'nonretenue' : s;
    // Une commande qui a une réception, même en préparation, ne change plus ses lignes : ses réceptions s'y
    // rattachent ligne par ligne, par leur rang (retirer une ligne les décalerait toutes).
    const figee = !!stored && figeeAvant(stored);
    const ro = figee ? 'disabled' : '';
    let cur = o.currency || company().currency;
    // Une demande de prix se nomme comme telle, jusque dans ses titres (brique 89).
    const quoi = o.status === 'demande' || demandeClose ? 'demande' : 'commande';
    // (1.285.0, revue des commandes fournisseurs) L'en-tête du modèle (chemin, titre, phrase) et, pour une commande
    // enregistrée, la frise de la pièce comme sur la facture : préparée, envoyée, reçue, facturée — où elle en est, et le
    // geste de l'étape qui attend, à sa place.
    const titreCF = stored ? `${demande || demandeClose ? 'Demande de prix' : 'Commande'} ${o.number || '(brouillon)'}` : o.status === 'demande' ? 'Nouvelle demande de prix' : 'Nouvelle commande fournisseur';
    const enRetardCF = !!(stored && C.commandesFournisseurEnRetard(data()).some(x => x.id === stored.id));
    const lignesSuivies = suivi ? suivi.lignes.filter(x => x.commandee > 0) : [];
    const qCmd = C.round3(lignesSuivies.reduce((a2, x) => a2 + x.commandee, 0)), qRecu = C.round3(lignesSuivies.reduce((a2, x) => a2 + Math.min(x.recue, x.commandee), 0));
    // (1.287.0, joué à la souris) Des sacs et des mètres cubes ne s'additionnent pas : « 0 sur 43 » mêlait 40 sacs de
    // ciment et 3 m³ de sable. Une seule unité se compte en quantités ; plusieurs, en lignes reçues en entier.
    const unitesCF = new Set(lignesSuivies.map(x => x.unit || ''));
    const lignesFinies = lignesSuivies.filter(x => x.recue + 0.0005 >= x.commandee).length;
    const avanceeCF = unitesCF.size <= 1
      ? `${pct(qRecu)} sur ${pct(qCmd)}${[...unitesCF][0] ? ' ' + h(C.uniteAccordee(qCmd, [...unitesCF][0])) : ''}`
      : `${lignesFinies} sur ${lignesSuivies.length} lignes en entier`;
    const sousCF = stored ? [h(supplierName(o.supplierId)), badgeCF(etatAffiche), o.dueDate ? `livraison souhaitée le ${h(C.fmtDate(o.dueDate))}${enRetardCF ? ' <span class="warn-text">— en retard</span>' : ''}` : '']
      : [o.status === 'demande' ? 'les prix se saisissent quand le fournisseur répond' : 'elle prend son numéro quand tu l\'enregistres'];
    const friseCF = () => {
      if (!stored || demande || demandeClose) return '';
      const annulee = /^annul/.test(stored.status || '');
      const partie = !['brouillon'].includes(stored.status || 'brouillon') && !annulee;
      const toutRecu = !enMer.length && (statut === 'reçue' || stored.status === 'soldée');
      const facturee = factures.length > 0, manque = aFacturer.length > 0 || (factureDAbord && suivi.lignes.some(x => x.reste > 0));
      const etapes = [
        { t: 'Préparée', fait: true, d: h(C.fmtDate(stored.date)) },
        { t: annulee ? 'Annulée' : 'Envoyée', fait: partie, alerte: annulee, d: partie ? 'au fournisseur' : annulee ? 'plus rien n\'est attendu' : `à ${h(supplierName(stored.supplierId))}`,
          g: aEnvoyer ? '<button type="button" class="btn btn-sm" data-frise="cf-envoyer">Envoyer</button>' : '' },
        { t: toutRecu ? 'Reçue' : qRecu > 0 ? 'Reçue en partie' : 'Reçue', fait: toutRecu, partiel: !toutRecu && qRecu > 0, alerte: enRetardCF,
          d: enMer.length && !qRecu ? `en route${enMer[0].attendueLe ? `, ${attendueDite(enMer[0])}` : ''}` : qCmd ? `${avanceeCF}${enRetardCF ? ' — en retard' : ''}` : '—',
          g: enMer.length ? `<button type="button" class="btn btn-sm" data-frise="cf-arrivee">${motArrivee}</button>` : aRecevoir && !aEnvoyer && !factureDAbord ? `<button type="button" class="btn btn-sm" data-frise="cf-recevoir">${recevoirLibelle}</button>` : '' },
        { t: 'Facturée', fait: facturee && !manque, partiel: facturee && manque,
          d: facturee ? factures.slice(0, 3).map(f => h(nomAchat(f))).join(', ') + (factures.length > 3 ? ` et ${factures.length - 3} de plus` : '') : aFacturer.length ? 'reçue, la facture manque' : factureDAbord ? 'avant l\'arrivée' : 'à la réception',
          g: aFacturer.length ? '<button type="button" class="btn btn-sm" data-frise="cf-facturer">Saisir la facture</button>' : factureDAbord && facturable && !aEnvoyer && !facturee ? '<button type="button" class="btn btn-sm" data-frise="cf-facture-avant">Saisir sa facture</button>' : '' },
      ];
      if (factureDAbord) etapes.push(etapes.splice(2, 1)[0]);
      return `<div class="panel ed-frise quatre" id="cf-frise"><ol>${etapes.map((x, i) => `<li class="${x.fait ? 'fait' : ''}${x.alerte ? ' alerte' : ''}${x.partiel ? ' partiel' : ''}">
          <span class="rond" aria-hidden="true">${x.fait ? lfIc('coche', 13, 3) : i + 1}</span>
          <span class="ed-fr-txt"><b>${x.t}</b><span>${x.d}</span></span>${x.g ? `<span class="ed-fr-geste">${x.g}</span>` : ''}
          <span class="vh">${x.fait ? ' : fait' : ' : pas encore'}</span></li>`).join('')}</ol></div>`;
    };
    // (1.285.0, Skander : « respecter la DA de ce qu'on a déjà fait avec facture et devis ») Le squelette de l'achat et de la
    // facture : en-tête de pièce (‹, chemin, titre et sa pastille), frise, à gauche la pièce, à droite les totaux et UN
    // grand bouton — l'étape suivante, calculée ; les autres gestes restent à côté, en secondaires.
    const possible = aRecevoir && !enLecture('purchases') ? C.facturesPossibles(data(), stored)[0] || null : null;
    const motArrivee = enMer.some(e => e.recu) ? 'Le reste est arrivé…' : 'Elle est arrivée…';
    const boutonAvant = facturable ? `<button class="btn" id="cf-facture-avant">${factures.length ? 'Saisir une autre facture…' : 'Saisir sa facture avant l\'arrivée…'}</button>` : '';
    const moinsCherCF = groupe && groupe.demandes.length > 1 && groupe.moinsCher ? groupe.totaux.find(t => t.id === groupe.moinsCher) || null : null;
    const gesteCF = () => {
      const t = !o.lines.some(l => Number(l.unitPrice) > 0) ? null : C.computeTotals(o, company());
      const net = t ? `<div class="ed-net-tel"><span>${quoi === 'demande' ? 'Total de la demande HT' : 'Total de la commande TTC'}</span><b id="ed-net-tel">${C.money(quoi === 'demande' ? t.netHT : t.totalTTC, cur)}</b></div>` : '';
      const sauver = stored ? '<button class="btn" id="save" hidden>Enregistrer les modifications</button>'
        : `<button class="btn btn-primary btn-grand" id="save">${o.status === 'demande' ? 'Enregistrer la demande' : 'Enregistrer la commande'}</button>`;
      const recevoirTxt = recevoirLibelle;
      const sec = [];
      let prim = '', phrase = '';
      if (!stored) phrase = o.status === 'demande' ? 'Elle prend son numéro à l\'enregistrement ; tu l\'envoies ensuite au fournisseur, puis à d\'autres si tu veux comparer.' : 'Elle prend son numéro à l\'enregistrement ; tu l\'envoies ensuite au fournisseur.';
      else if (demande) {
        prim = demandeSansPrix ? `<button class="btn btn-primary btn-grand" id="cf-envoyer">${lfIc('envoi', 17)}Envoyer la demande…</button>`
          : groupe.demandes.length < 2 ? `<button class="btn btn-primary btn-grand" id="cf-commander">${lfIc('coche', 17, 2.4)}Commander</button>`
          // (1.288.0, joué à la souris) Plusieurs réponses : l'étape suivante est de commander chez le moins cher ; la
          // colonne disait « Rien n'attend » avec une coche, et le seul bouton vert était au fond du tableau.
          : moinsCherCF ? `<button class="btn btn-primary btn-grand" data-commander="${h(moinsCherCF.id)}">${lfIc('coche', 17, 2.4)}Commander chez ${h(supplierName(moinsCherCF.supplierId))}</button>` : '';
        if (demandeSansPrix && groupe.demandes.length < 2) sec.push('<button class="btn" id="cf-commander">Commander</button>');
        phrase = demandeSansPrix ? 'Le PDF se télécharge et le message s\'ouvre dans ta messagerie : joins-y le fichier.'
          : groupe.demandes.length > 1 ? (moinsCherCF ? `Le moins cher pour l'ensemble : ${h(C.money(moinsCherCF.totalHT, company().currency))} HT. Compare ligne par ligne ci-dessous ; commander chez l'un écarte les autres demandes.` : 'Saisis les prix que chaque fournisseur a répondus : la comparaison se fait dès qu\'une réponse est complète.')
          : 'Les prix répondus sont saisis : la demande devient une commande.';
      } else if (aEnvoyer) {
        prim = `<button class="btn btn-primary btn-grand" id="cf-envoyer">${lfIc('envoi', 17)}Envoyer au fournisseur…</button>`;
        if (aRecevoir) sec.push(`<button class="btn" id="cf-recevoir">${recevoirTxt}</button>`, boutonAvant);
        phrase = 'Le bon se télécharge en PDF et le message s\'ouvre dans ta messagerie : joins-y le fichier. Une commande passée par téléphone se reçoit sans l\'envoyer.';
      } else if (enMer.length) {
        // (1.390.509) Facturée, en route : ce qui l'attend, c'est son arrivée. Ce que l'usine n'a pas encore facturé se facture, ou se reçoit, à côté.
        prim = `<button class="btn btn-primary btn-grand" id="cf-arrivee">${lfIc('camion', 17)}${motArrivee}</button>`;
        if (aFacturer.length) sec.push('<button class="btn" id="cf-facturer">Saisir la facture du fournisseur</button>');
        sec.push(boutonAvant); if (aRecevoir) sec.push(`<button class="btn" id="cf-recevoir">${recevoirTxt}</button>`);
        phrase = `En route : ${quoiArrive(enMer.flatMap(e => e.lignes))}${enMer[0].attendueLe ? `, ${enMer.length > 1 ? 'la première facture ' : ''}${attendueDite(enMer[0])}` : ''}. Ton stock ne bouge qu'à l'arrivée.`;
      } else if (aRecevoir && factureDAbord && !factures.length) {
        prim = `<button class="btn btn-primary btn-grand" id="cf-facture-avant">${lfIc('carte', 17)}Saisir sa facture…</button>`;
        sec.push(`<button class="btn" id="cf-recevoir">${recevoirTxt}</button>`);
        phrase = 'Sa facture arrive avant la marchandise ? Elle se remplit depuis la commande, et ton stock ne bouge qu\'à l\'arrivée. Si tout est déjà là, sans facture : « Recevoir ».';
      } else if (aRecevoir) {
        prim = `<button class="btn btn-primary btn-grand" id="cf-recevoir">${lfIc('depot', 17)}${recevoirTxt}</button>`;
        if (aFacturer.length) sec.push('<button class="btn" id="cf-facturer">Saisir la facture du fournisseur</button>');
        sec.push(boutonAvant);
        phrase = `${qRecu ? `Reçu : ${avanceeCF}` : 'Rien n\'est encore arrivé'}${o.dueDate ? ` · livraison souhaitée le ${lfJm(o.dueDate)}` : ''}. Ce qui arrive entre en stock à la réception.`;
      } else if (aFacturer.length) {
        prim = `<button class="btn btn-primary btn-grand" id="cf-facturer">${lfIc('carte', 17)}Saisir la facture du fournisseur</button>`;
        // (1.357.2, joué à la souris) « Tout est reçu » se disait d'une commande soldée à 12 sacs sur 20 : la phrase dit ce
        // qui est reçu, et pourquoi le reste n'est plus proposé.
        const pourquoi = stored.status === 'soldée' ? ', le reste n\'est plus attendu' : /^annul/.test(stored.status || '') ? ', la commande est annulée' : ', le reste est dans une réception en préparation';
        phrase = suivi.recue ? 'Tout est reçu : la facture se pré-remplit depuis les réceptions.' : `Reçu : ${avanceeCF}${pourquoi}. La facture se pré-remplit depuis les réceptions.`;
      }
      if (prim || !stored || (demande && phrase)) return `<div class="panel ed-geste" id="ed-geste">${net}${stored ? prim : sauver}${phrase ? `<p class="ed-phrase">${phrase}</p>` : ''}${stored ? sauver : ''}${sec.join('') ? `<div class="ed-deux">${sec.join('')}</div>` : ''}</div>`;
      const choisie = stored.nonRetenue ? commandesF().find(x => x.id !== stored.id && (x.groupe || x.id) === (stored.groupe || stored.id) && !C.estDemandePrix(x)) : null;
      const etat = close ? (stored.status === 'soldée' ? 'Soldée : le reste n\'est plus attendu.'
        : stored.nonRetenue ? `Non retenue${choisie ? ` : tu as commandé chez ${h(supplierName(choisie.supplierId))}, <a href="#/commandef/${h(choisie.id)}">${h(choisie.number || 'sa commande')}</a>.` : '.'}` : 'Annulée.') : suivi.perdue ? 'Facturée, jamais arrivée : plus rien n\'est attendu.' : factures.length ? 'Reçue et facturée : plus rien n\'attend.' : 'Rien n\'attend.';
      return `<div class="panel ed-geste ed-geste-calme" id="ed-geste">${net}<p class="ed-phrase ed-etat">${lfIc('coche', 16, 2.4)}<span>${etat}</span></p>${sauver}</div>`;
    };
    $('#view').innerHTML = `
      <div class="page-head ed-tete">
        ${retourListe('#/commandesf', 'commandes fournisseurs')}<div class="ed-titre">
          <div class="chemin ed-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><a href="#/commandesf" class="ed-retour">Commandes fournisseurs</a><span class="sep" aria-hidden="true">›</span><span aria-current="page">${h(stored ? (o.number || '(brouillon)') : titreCF)}</span></div>
          <div class="ed-h1"><h1>${h(titreCF)}</h1>${stored ? badgeCF(etatAffiche) : ''}<span class="dirty-dot" id="dirty-dot" hidden>Modifications non enregistrées</span></div>
          <div class="small muted" id="cf-sous">${sousCF.filter((x, k) => x && !(stored && k === 1)).join(' · ')}</div>
        </div>
        <div class="actions">
          ${stored ? `<button class="btn" id="cf-pdf">${lfIc('oeil', 16)}PDF</button>` : ''}
          ${demande ? '<button class="btn" id="cf-aussi">Demander aussi à…</button>' : ''}
          ${stored ? `<div class="more"><button class="btn ico" id="more-btn" aria-label="Tous les gestes de la pièce" title="Tous les gestes de la pièce">${lfIc('plus', 18)}</button><div class="more-list" id="more-list" hidden>
            <button id="cf-del" class="danger">Supprimer</button></div></div>` : ''}
        </div></div>
      ${stored ? bandeauAccordCommande(stored, () => { $('[name=status]', $('#cf-head')).value = 'envoyée'; $('#save').click(); }, () => totaux()) : ''}
      <div class="buy-editor editor charte" data-devise="${h(cur)}">
        <div class="ed-gauche">
      ${possible ? `<div class="bandeau info" id="cf-possible" role="status">${lfIc('info', 18)}<span class="txt"><b>${h(nomAchat(possible.achat))}, du ${lfJmA(possible.achat.date)}, porte ${possible.rangs.size > 1 ? `${possible.rangs.size} lignes` : 'une ligne'} de cette commande</b><span>Si c'est sa facture, dis-le : la commande n'attendra plus cette marchandise.</span></span><button type="button" class="btn btn-sm" id="cf-lier">C'est sa facture</button></div>` : ''}
      ${friseCF()}
      <div class="panel"><h2>La ${quoi} ${info('cf.head')}</h2>
        <form id="cf-head" class="grid-3">
          <div class="field">${lbl('Fournisseur', 'cf.fournisseur')}
            ${combo({ name: 'supplierId', value: o.supplierId, items: fournisseursCF(o.supplierId), placeholder: '— Choisir un fournisseur —', search: 'Rechercher : nom, contact, MF…', add: figee ? null : '+ Nouveau fournisseur', ro: figee })}</div>
          ${dateFieldHtml(lbl(`Date de la ${quoi}`, 'cf.date'), 'date', o.date)}
          ${dateFieldHtml(lbl('Livraison souhaitée le', 'cf.livraison'), 'dueDate', o.dueDate || '', { quick: true })}
          ${field(lbl('Référence (optionnel)', 'cf.reference'), 'reference', o.reference || '', 'text')}
          <label class="field">${lbl('Statut', 'cf.statut')}<select name="status">${C.STATUTS_COMMANDE_FOURNISSEUR.filter(s => !recue || s === o.status || !['demande', 'brouillon', 'annulée'].includes(s)).map(s => { const mot = recue && s === 'soldée' && o.status !== 'soldée' && suivi.lignes.some(x => x.reste > 0) ? 'soldée — ne plus attendre le reste' : MOTS_CF[motStatutCF(s)]; return `<option value="${h(s)}" ${s === o.status ? 'selected' : ''}>${h(mot.charAt(0).toUpperCase() + mot.slice(1))}</option>`; }).join('')}</select></label>
          <label class="field">${lbl('Devise', '')}<select name="currency" ${ro}>${C.CURRENCIES.map(c => `<option value="${c}" ${c === cur ? 'selected' : ''}>${h(C.libelleDevise(c))}</option>`).join('')}</select></label>
          <label class="field obligatoire" id="cf-rate" ${cur === company().currency ? 'hidden' : ''}>${/* (1.390.401) Sur une ligne : elle s'ouvre d'office chez un fournisseur en dollars, et « 1 / USD * / = ? DT » en faisait trois. */''}<span>1 <span id="cf-rate-dev">${h(cur)}</span> = ? ${h(company().currency)}</span><input type="text" inputmode="decimal" data-montant autocomplete="off" name="exchangeRate" value="${h(frChiffre(o.exchangeRate || ''))}" class="num" ${ro}></label>
        </form>
      </div>
      <div class="panel"><h2>Lignes ${info('cf.lignes')}</h2>
        ${figee ? `<p class="small muted mb" id="cf-figee">${suivi.factures.length ? 'Cette commande a déjà sa facture : ses lignes ne changent plus (la facture s\'y rattache ligne par ligne).' : recue ? 'Cette commande a déjà reçu de la marchandise : ses lignes ne changent plus (ses réceptions s\'y rattachent ligne par ligne).'
          : 'Cette commande a une réception en préparation : ses lignes ne changent plus tant qu\'elle existe (elle s\'y rattache ligne par ligne). Pour les modifier, supprime d\'abord cette réception.'}</p>` : `<div class="catalog-pick"><div id="cf-cat">${combo({ items: [], placeholder: 'Ajouter depuis le catalogue…', search: 'Rechercher un article…', add: '+ Nouvel article' })}</div>
          <button class="btn btn-sm" id="cf-add">+ Ligne libre</button>${boutonScanner('cf-scanner', 'doigt-seul')}<button type="button" class="btn btn-sm" id="cf-importer">Importer des lignes…</button></div>`}
        <div class="lignes-cadre"><table class="lines-edit buy-lines"><thead><tr><th>Désignation</th><th class="r" style="width:70px">Qté</th><th style="width:96px">Unité</th><th class="r" style="width:104px">${quoi === 'demande' ? 'Prix répondu HT' : 'P.U. HT'}</th><th style="width:68px">TVA</th><th class="r" style="width:108px">Total HT</th><th style="width:36px"></th></tr></thead>
          <tbody id="cf-lines"></tbody></table></div>
        <div id="cf-accord"></div>
      </div>
      <div class="panel" id="cf-estimer" hidden></div>
      ${figee ? `<div class="panel" id="receptions-panel"><h2>${suivi.factures.length ? 'Factures et arrivées' : 'Réceptions'} ${info('cf.receptions')}</h2>
        <div class="scroll-x"><table class="list compact"><thead><tr><th>Désignation</th><th class="r">Commandé</th>${suivi.factures.length ? '<th class="r">En route</th>' : ''}<th class="r">Reçu</th><th class="r">Reste</th></tr></thead><tbody>
          ${suivi.lignes.filter(x => x.commandee > 0 || x.recue > 0).map(x => `<tr><td>${h(x.label || '—')}${x.unit ? ` <span class="small muted">(${h(C.uniteDite(x.unit))})</span>` : ''}</td>
            <td class="r num">${pct(x.commandee)}</td>${suivi.factures.length ? `<td class="r num">${pct(x.enRoute)}</td>` : ''}<td class="r num">${pct(x.recue)}${x.enPreparation ? `<div class="small muted">+ ${pct(x.enPreparation)} en préparation</div>` : ''}</td>
            <td class="r num">${x.enPlus ? `<span class="warn-text">${pct(x.enPlus)} de plus</span>` : pct(x.reste)}</td></tr>`).join('')}
        </tbody></table></div>
        ${suivi.receptions.length ? `<p class="small mt">${suivi.receptions.length > 1 ? 'Réceptions' : 'Réception'} : ${suivi.receptions.map(r => `<a href="#/reception/${h(r.id)}">${h(r.number || 'réception en brouillon')}</a> <span class="small muted">(${h(MOTS_CF[r.status] || r.status)}${r.date ? ', ' + h(C.fmtDate(r.date)) : ''})</span>`).join(', ')}</p>` : ''}
        ${factures.length ? `<p class="small${suivi.receptions.length ? '' : ' mt'}" id="cf-factures">${factures.length > 1 ? 'Factures' : 'Facture'} : ${factures.map(f => {
          const directe = suivi.factures.includes(f), n = (directe ? C.ecartsAvecLaCommande(data(), f) : C.ecartsAchatReceptions(data(), f)).length, e = enMer.find(x => x.achat === f);
          return `<a href="#/achat/${h(f.id)}">${h(nomAchat(f))}</a>${directe ? ` <span class="small muted">(${e ? ['en route', attendueDite(e)].filter(Boolean).join(', ') : 'arrivée'})</span>` : ''}${n ? ` <span class="warn-text">(${n > 1 ? n + ' écarts' : 'un écart'} avec ${directe ? 'la commande' : 'les réceptions'})</span>` : ''}`; }).join(', ')}</p>` : ''}
        ${stored.status === 'soldée' && suivi.lignes.some(x => x.reste > 0) ? '<p class="small muted">Soldée à la main : le reste n\'est plus attendu.</p>' : ''}
      </div>` : ''}
      ${groupe && groupe.demandes.length > 1 ? `<div class="panel" id="cf-comparer"><h2>Les réponses des fournisseurs ${info('cf.comparer')}</h2>
        <div class="scroll-x"><table class="list compact"><thead><tr><th>Désignation</th><th class="r">Qté</th>${groupe.demandes.map(d => `<th class="r">${d.id === o.id ? h(supplierName(d.supplierId)) : `<a href="#/commandef/${h(d.id)}">${h(supplierName(d.supplierId))}</a>`}</th>`).join('')}</tr></thead><tbody>
          ${groupe.lignes.map(l => `<tr><td>${h(l.label || '—')}</td><td class="r num">${pct(l.qty)}${uniteHtml(l.qty, l.unit)}</td>${l.prix.map((v, j) => `<td class="r num nw">${v === null ? '<span class="muted">sans réponse</span>' : j === l.meilleur ? `<b>${h(C.money(v, company().currency))}</b>` : h(C.money(v, company().currency))}</td>`).join('')}</tr>`).join('')}
          <tr><td colspan="2"><b>Total HT</b></td>${groupe.totaux.map(t => `<td class="r num nw">${!t.complete ? '<span class="muted">incomplète</span>' : t.id === groupe.moinsCher ? `<b>${h(C.money(t.totalHT, company().currency))}</b>` : h(C.money(t.totalHT, company().currency))}</td>`).join('')}</tr>
          <tr><td colspan="2"></td>${groupe.totaux.map(t => `<td class="r"><button class="btn btn-sm" data-commander="${h(t.id)}">Commander chez ${h(supplierName(t.supplierId))}</button></td>`).join('')}</tr>
        </tbody></table></div>
        <p class="small muted mt">Prix hors taxes enregistrés, ramenés en ${h(company().currency)} ; le moins cher de chaque ligne est en gras. Commander chez l'un écarte les autres demandes.</p></div>` : ''}
      <div class="panel"><h2>Notes (imprimées sur la ${quoi})</h2><textarea id="cf-notes" placeholder="Conditions, adresse de livraison, contact sur place…">${h(o.notes || '')}</textarea></div>
        </div>
        <aside class="ed-droite">
          <div class="panel ed-totaux"><div class="totals-box" id="cf-totals"></div></div>
          ${isNew ? '<div class="panel ed-avant" id="cf-avant"></div>' : ''}
          ${gesteCF()}
        </aside>
      </div>`;

    let dirty = false;
    // (1.164.0, comme la facture et l'achat) Neuve, la commande se garde sur cet appareil (« mon ordinateur ») 1,5 s après la
    // dernière frappe, dès qu'elle a un fournisseur ou une ligne ; « Nouvelle commande » propose de la reprendre.
    if (reprisCf) poserReprise(null);
    const brouillonCf = isNew && bridge.brouillon('commandeF').garde() ? bridge.brouillon('commandeF') : null;
    const cfADuContenu = () => !!o.supplierId || (o.lines || []).some(l => String(l.label || '').trim() || Number(l.unitPrice));
    let cfTimer = null, cfEtatGarde = '';
    const garderCfMaintenant = async () => {
      if (!brouillonCf || !cfADuContenu() || commandesF().some(x => x.id === o.id)) return;
      clearTimeout(cfTimer);
      const etat = JSON.stringify(o);
      await brouillonCf.garder({ o: deepCopy(o), le: Date.now() });
      cfEtatGarde = etat; reportDirty();
    };
    const touch = () => {
      if (brouillonCf) { clearTimeout(cfTimer); cfTimer = setTimeout(() => { if ($('#cf-lines')) garderCfMaintenant(); }, 1500); }
      if (dirty) return; dirty = true; $('#dirty-dot').hidden = false; enregistrerDevientPrincipal();
    };
    // (1.390.180, DIR-20) « Avant d'enregistrer », comme l'achat : ce qui manque à la commande se lit avant le clic, et chaque
    // point se coche pendant la saisie.
    const avantCF = () => {
      const avant = $('#cf-avant'); if (!avant) return;
      const lignes = (o.lines || []).filter(l => String(l.label || '').trim());
      const sansPrix = lignes.filter(l => !(Number(l.unitPrice) > 0)).length;
      const sansQte = lignes.filter(l => !(Number(l.qty) > 0)).length;
      const pts = [
        [!!o.supplierId, o.supplierId ? `Fournisseur : ${h(supplierName(o.supplierId))}` : 'Le fournisseur est à choisir'],
        [lignes.length > 0, lignes.length ? `${pl(lignes.length, 'ligne')} à commander` : 'Aucune ligne : écris ce que tu commandes'],
        ...(o.status === 'demande' ? [[true, 'La demande part sans prix : le fournisseur les donnera']]
          : lignes.length ? [[!sansPrix, sansPrix ? `${pl(sansPrix, 'ligne')} sans prix` : 'Chaque ligne a son prix']] : []),
        ...(sansQte ? [[false, `${pl(sansQte, 'ligne')} sans quantité`]] : []),
        // (1.390.401) Une commande prend la devise du fournisseur : son taux reste à saisir, et se dit ici comme sur l'achat.
        ...(cur !== company().currency ? [[!C.missingRate(o, company()), C.missingRate(o, company()) ? `Le taux de change manque : 1 ${h(cur)} = ? ${h(company().currency)}` : `Le taux de change est saisi : 1 ${h(cur)} = ${tauxLu(o.exchangeRate)} ${h(company().currency)}`, C.missingRate(o, company()) ? '<button type="button" class="lien" data-avant="taux">Le saisir</button>' : '']] : []),
      ];
      avant.innerHTML = `<h3>Avant d'enregistrer</h3><ul>${pts.map(([ok, txt, g]) => `<li class="${ok ? 'ok' : 'alerte'}">${lfIc(ok ? 'coche' : 'alerte', 15, 2.4)}<span>${txt}</span>${g || ''}</li>`).join('')}</ul>`;
      const tx = $('[data-avant=taux]', avant); if (tx) tx.onclick = () => allerAuTaux($('#cf-head'));
    };
    // (1.390.510, manque n° 7 des vidéos) Avant de commander à l'usine : ce que chaque article reviendra, frais compris, et à quel prix le vendre (arrivage.js, chargé quand on le demande).
    let estimation = null, veutEstimer = !!o.estimation;
    const majEstimation = () => {
      const z = $('#cf-estimer'); if (!z) return;
      z.hidden = close || factures.length > 0 || cur === company().currency || !o.lines.some(l => Number(l.qty) > 0 && Number(l.unitPrice) > 0);
      if (z.hidden) return;
      if (estimation && estimation.dev === cur) return void estimation.maj();
      if (veutEstimer) return void ouvrirEstimation(z);
      z.innerHTML = `<h2>Ce que ça te reviendra</h2><p class="small muted">Avant de commander : le transport, la douane et le transitaire comptés, ce que chaque article te reviendra chez toi, et à quel prix le vendre.</p><button type="button" class="btn btn-sm" id="cf-estimer-b">Estimer…</button>`;
      $('#cf-estimer-b').onclick = () => ouvrirEstimation(z, true);
    };
    const ouvrirEstimation = (z, demande_) => chargerArrivage().then(ok => {
      if (!z.isConnected || (estimation && estimation.dev === cur)) return;
      veutEstimer = ok;
      if (ok) { estimation = arrivage().estimation(z, () => o, touch, () => allerAuTaux($('#cf-head'))); if (demande_) { const c = $('[name=frais]', z); if (c) c.focus(); } return; }
      if (demande_) direPasCharge('Le réseau manque, et cette estimation n\'est pas encore sur ce poste : réessaie dès qu\'il revient.'); else majEstimation();
    });
    const totaux = () => {
      majEstimation();
      // (plateforme, lot achats) Une demande de prix sans prix ne montre pas un « Total TTC 0,000 » : elle part sans prix, et
      // les prix se saisissent à la réponse du fournisseur.
      avantCF();
      // (1.390.180, DIR-20) Une commande neuve, sans aucun prix encore, ne montre pas non plus « 0,000 DT » : le total
      // paraît avec le premier prix.
      if (!o.lines.some(l => Number(l.unitPrice) > 0)) {
        $('#cf-totals').innerHTML = o.status === 'demande' ? '<p class="small muted" id="cf-sans-prix">Les prix se saisissent quand le fournisseur répond : la demande part sans prix (PDF).</p>'
          : '<p class="small muted" id="cf-sans-prix">Le total se calcule dès qu\'une ligne a son prix.</p>';
        $$('#cf-lines [data-ht]').forEach(c => { c.textContent = ''; });
        $('#cf-accord').innerHTML = '';
        return;
      }
      const t = C.computeTotals(o, company());
      $('#cf-totals').innerHTML = `<table class="ed-tot">
        <tr><td>Total HT</td><td>${h(C.money(t.netHT, cur))}</td></tr>
        <tr><td>TVA</td><td>${h(C.money(t.totalVAT, cur))}</td></tr>
        <tr class="trait"><td>Total TTC</td><td>${h(C.money(t.totalTTC, cur))}</td></tr></table>`;
      $$('#cf-lines tr').forEach((tr, i) => { const l = o.lines[i]; const c = tr.querySelector('[data-ht]'); if (l && c) c.textContent = C.money(C.round3((Number(l.qty) || 0) * (Number(l.unitPrice) || 0)), cur); });
      // Au-delà du montant permis sans accord, la page le dit avant le geste (brique 114).
      $('#cf-accord').innerHTML = avisAccordCommande(o, stored);
    };
    // (plateforme, lot achats) Les unités déjà employées (catalogue, pièces de vente, commandes fournisseurs) restent
    // proposées ; « Autre… » n'en est pas une.
    const unitesCommande = () => C.usedUnits(data(), commandesF().concat([o]).flatMap(c => (c.lines || []).map(l => l.unit))).filter(u => u !== UNIT_OTHER);
    // (1.357.2) Une ligne d'article : son coût d'achat, sa TVA d'achat, et le lien qui fera entrer la marchandise en stock à la
    // réception. Le catalogue, la désignation et l'article créé sur place passent par elle.
    // (1.387.55, ENTACHATS-19) Un article suivi en stock déjà acheté se commande au prix HT de son dernier achat, pas au
    // coût écrit sur sa fiche à sa création. (1.390.388, Y12) Une commande en euros convertit un coût en dinars au taux de la pièce,
    // et le laisse vide sans taux — 60 DT partaient commandés 60 €. (1.390.401) Payé dans la même devise, il se reprend tel quel.
    const prixCommandeIci = it => { const v = C.prixAchatPropose(data(), it, o, company()); return v === '' ? 0 : v; };
    const prixPose = it => { const v = prixCommandeIci(it); if (v === null) toast(phraseSansTaux(it, 'de la commande'), true); return v === null ? '' : v; };
    // (1.390.422) Sur une demande, la colonne est « Prix répondu » : le prix du catalogue s'y posait, la comparaison le comptait
    // comme une réponse du fournisseur et la page proposait « Commander » avant d'avoir rien demandé.
    const ligneArticle = (it, qty) => ({ label: it.label, description: '', qty: Number(qty) || 1, unit: it.unit || '', unitPrice: o.status === 'demande' ? 0 : prixPose(it), vatRate: C.tauxAchatPropose(company(), it, vendeurDe(o)), itemId: it.id });
    const poserArticleCF = (i, it) => {
      if (!o.lines[i]) return;
      o.lines[i] = ligneArticle(it, o.lines[i].qty);
      touch(); dessinerLignes();
      const q = $(`#cf-lines input[data-k=qty][data-i="${i}"]`); if (q) { q.focus(); q.select(); }
    };
    // (1.357.2) Créer l'article d'une commande sur place : il naît suivi en stock (une commande fournisseur fait entrer de la
    // marchandise), et la ligne le prend. « Farine » tapée répondait « Aucun résultat », sans rien proposer.
    const creerArticleCF = (q, i) => catalogForm(articleNeuf({ ...nomOuCode(q), tracked: true }), it => {
      if (!it) return;
      if (cfCat) cfCat.setItems(choixCF());
      if (i != null && o.lines[i]) { poserArticleCF(i, it); return; }
      ajouterArticleCF(it);
      if (cfCat && !nomOuCode(q).label && q) cfCat.rouvrir();
    }, { creation: true, titre: 'Nouvel article' });
    // (1.390.386, S5) Le même code relu à la suite ajoute 1 à sa ligne, comme sur une facture de vente.
    // (1.390.400) Sa ligne, où qu'elle soit ; `combien` : le poids d'une étiquette de balance.
    const ajouterArticleCF = (it, parCode, combien = 1) => {
      const d = parCode && ligneDeLArticle(o.lines, it), seule = o.lines.length === 1 && !o.lines[0].label && !Number(o.lines[0].unitPrice);
      if (d) d.qty = C.round3(Number(d.qty) + combien);
      else if (seule) o.lines[0] = ligneArticle(it, combien);
      else o.lines.push(ligneArticle(it, combien));
      touch(); dessinerLignes();
    };
    const choixCF = () => choixArticles(data().catalog, { sous: c => (c.tracked ? 'suivi en stock' : c.description || '') });
    let cfCat = null;
    const dessinerLignes = () => {
      $('#cf-lines').innerHTML = o.lines.map((l, i) => `<tr>
        <td><input type="text" data-k="label" data-i="${i}" value="${h(l.label || '')}" placeholder="Désignation" ${ro}></td>
        <td><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-k="qty" data-i="${i}" value="${h(frChiffre(l.qty))}" ${ro}></td>
        <td><select data-k="unit" data-i="${i}" ${ro}>${unitOptions(l.unit, unitesCommande())}</select></td>
        <td><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-k="unitPrice" data-i="${i}" value="${h(frChiffre(l.unitPrice))}" ${ro}></td>
        <td><select data-k="vatRate" data-i="${i}" ${ro}>${C.VAT_RATES.map(v => `<option value="${v}" ${Number(l.vatRate) === v ? 'selected' : ''}>${v} %</option>`).join('')}</select></td>
        <td class="r num nw" data-ht></td>
        <td>${figee ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-del="${i}" aria-label="Retirer la ligne ${i + 1}">✕</button>`}</td></tr>`).join('');
      $$('#cf-lines [data-k]').forEach(el => {
        el[el.tagName === 'SELECT' ? 'onchange' : 'oninput'] = () => {
          const l = o.lines[Number(el.dataset.i)];
          l[el.dataset.k] = el.dataset.montant !== undefined ? lireChiffre(el) : ['qty', 'unitPrice', 'vatRate'].includes(el.dataset.k) ? (Number(el.value) || 0) : el.value;
          touch(); totaux();
        };
      });
      $$('#cf-lines [data-del]').forEach(b => { b.onclick = () => { o.lines.splice(Number(b.dataset.del), 1); touch(); dessinerLignes(); }; });
      // (1.357.2) La désignation cherche dans le catalogue pendant la frappe, comme sur une facture d'achat (9.2.1) : choisir
      // l'article le rattache (la réception le fera entrer en stock), et un nom inconnu propose de le créer.
      if (!figee) $$('#cf-lines input[data-k=label]').forEach(el => suggererCatalogue(el, {
        items: () => data().catalog,
        // Le prix montré est celui que la ligne prendra (le dernier prix payé, dans la devise de la commande).
        right: c => { if (o.status === 'demande') return ''; const v = prixCommandeIci(c); return `${v === null ? prixConnu(c) : C.money(v, cur)} HT`; },
        onPick: c => poserArticleCF(Number(el.dataset.i), c),
        onCreate: q => creerArticleCF(q, Number(el.dataset.i)),
      }));
      // (plateforme, lot achats du 05/10/2026) « Autre… » ouvre la saisie libre, comme sur une facture : rien ne s'ouvrait, et
      // la ligne gardait « __autre__ », imprimé tel quel sur le bon de commande (« 40 __autre__ »). L'unité tapée rejoint
      // la liste des autres lignes.
      $$('#cf-lines select[data-k=unit]').forEach(sel => bindUnitSelect(sel, () => (o.lines[Number(sel.dataset.i)] || {}).unit, u => {
        const l = o.lines[Number(sel.dataset.i)];
        if (!l || l.unit === u) return;
        const neuve = !!u && !C.LINE_UNITS.some(x => x[0] === u) && !unitesCommande().includes(u);
        l.unit = u; touch();
        if (neuve) dessinerLignes();
      }));
      totaux();
    };
    dessinerLignes();
    // La devise de la commande change (choisie, ou celle du fournisseur) : son taux est à saisir, et les prix posés la suivent.
    const prendreDevise = d => {
      const avant = { currency: cur, exchangeRate: o.exchangeRate };
      cur = o.currency = d;
      if (C.normCurrency(avant.currency) !== C.normCurrency(d)) { o.exchangeRate = ''; $('#cf-head [name=exchangeRate]').value = ''; if (o.estimation) delete o.estimation.coef; }
      $('#cf-head [name=currency]').value = d;
      $('#cf-rate').hidden = cur === company().currency; $('#cf-rate-dev').textContent = cur;
      poserDevise($('#cf-head'), cur);
      prixSuiventDevise(o.lines, avant, o);
      tauxSuiventFournisseur(o.lines, vendeurDe({ ...o, ...avant }), vendeurDe(o));
      dessinerLignes();
    };
    // (1.390.401) Le fournisseur choisi, la commande prend la devise de sa fiche et 0 % de TVA s'il est à l'étranger, comme la facture
    // d'achat. Une devise choisie à la main reste : seule celle de l'ancien fournisseur (ou la nôtre) suit.
    const prendreFournisseur = v => {
      const avant = supplierById(o.supplierId), sup = supplierById(v), vendaitAvant = vendeurDe(o);
      o.supplierId = v; touch();
      if (figee || !sup) return avantCF();
      tauxSuiventFournisseur(o.lines, vendaitAvant, vendeurDe(o));
      const d = deviseFournisseur(sup), suivait = [deviseFournisseur(avant), company().currency].some(x => C.normCurrency(x) === C.normCurrency(cur));
      if (suivait && C.normCurrency(d) !== C.normCurrency(cur)) prendreDevise(d); else dessinerLignes();
    };
    const cfFournisseur = bindCombo($('[data-combo=supplierId]'), { items: fournisseursCF(o.supplierId), placeholder: '— Choisir un fournisseur —', onPick: prendreFournisseur,
      // (plateforme) 1.80.0 — la fiche naît nommée de ce qu'on a tapé, et la commande la prend.
      onAdd: saisi => supplierForm(null, sup => { cfFournisseur.setItems(fournisseursCF(), sup.id); prendreFournisseur(sup.id); }, { name: saisi }) });
    // (1.390.400 ; docs/scannette.md) Où que soit le curseur sur la commande.
    const scanSurCF = code => scanSurUnePiece(code, (it, combien) => ajouterArticleCF(it, true, combien));
    if ($('#cf-cat')) { ecouterLaDouchette($('#cf-cat'), scanSurCF, null, true); preparerLeScanner(); }
    if ($('#cf-scanner')) $('#cf-scanner').onclick = () => scannerUnePiece({ titre: titreCF, sous: (supplierById(o.supplierId) || {}).name || '', cur, lignes: () => o.lines, lire: scanSurCF, prendre: it => ajouterArticleCF(it, true),
      change: () => { touch(); dessinerLignes(); }, redessiner: () => { touch(); dessinerLignes(); } });
    if ($('#cf-cat')) cfCat = bindCombo($('.combo', $('#cf-cat')), {
      reset: true, douchette: true, placeholder: 'Ajouter depuis le catalogue…',
      items: choixCF(),
      onPick: (id, _x, parCode) => { const it = data().catalog.find(c => c.id === id); if (it) ajouterArticleCF(it, parCode); },
      remis: it => { cfCat.setItems(choixCF()); ajouterArticleCF(it, true); cfCat.rouvrir(); },
      onAdd: saisi => creerArticleCF(saisi, null),
    });
    // (1.390.510) La liste de prix de l'usine, en Excel : ses lignes deviennent celles de la commande, comme sur une facture (lignes-achat.js), et ses articles neufs vont au catalogue.
    if ($('#cf-importer')) $('#cf-importer').onclick = async () => {
      const L = await lignesAchat(); if (!L) return;
      const reelle = l => String(l.label || '').trim() || Number(l.unitPrice) || l.itemId, la = o.lines.filter(reelle);
      L.fenetre({ h, $, $$, modal, lbl, info, pl, pct, toast, plainError, clavierLocal, lireMontant, company, donnees: () => data(), fichier: null, lienModele, telechargerLeModele, papier: quoi,
        piece: { ...o, lines: la }, objet: String(($('#cf-head [name=reference]') || {}).value || '').trim(), fournisseur: supplierById(o.supplierId), dejaLa: la.length, dejaArticles: la.map(l => l.itemId).filter(Boolean),
        dejaTotal: la.some(l => l.itemId) ? 0 : C.round3(la.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0)), stock: C.moduleOn(data(), 'stock') && !pageCachee('stock'),
        catalogueFerme: enLecture('catalog') ? 'Ton rôle ne te laisse pas compléter le catalogue : ces lignes entrent sans article. Le propriétaire ou un administrateur peut les y ajouter.' : '',
        photosDuClasseur, poser: ({ articles, lignes, suivis, photos, remplacer, devise, taux, reference }) => {
          // Le numéro que l'usine a donné à sa liste devient la référence de la commande, si elle n'en a pas.
          const ref = $('#cf-head [name=reference]'), nomme = !!reference && !ref.value.trim(); if (nomme) ref.value = reference;
          const avant = { lines: deepCopy(o.lines), dev: cur, taux: o.exchangeRate }, aSuivre = data().catalog.filter(c => suivis.includes(c.id) && C.peutSeSuivre(c)), ids = new Set(articles.map(x => x.id));
          const poserTaux = (d, t, rendre) => { if (C.normCurrency(d) !== C.normCurrency(cur)) prendreDevise(d); if (cur !== company().currency && (rendre || Number(t) > 0)) { o.exchangeRate = Number(t) || ''; $('#cf-head [name=exchangeRate]').value = frChiffre(t); } };
          for (const c of aSuivre) c.tracked = true;
          data().catalog.push(...articles);
          const rendre = photos && photos.poser(data().catalog);
          if (articles.length || aSuivre.length || rendre) save(true);
          o.lines = remplacer ? [] : la;
          poserTaux(devise, taux);
          o.lines = o.lines.concat(lignes.map(l => ({ label: l.label, description: '', qty: l.qty, unit: l.unit || '', unitPrice: l.unitPrice, vatRate: l.vatRate, ...(l.itemId ? { itemId: l.itemId } : {}) })));
          if (cfCat) cfCat.setItems(choixCF());
          touch(); dessinerLignes();
          toastUndo(`${pl(lignes.length, 'ligne ajoutée', 'lignes ajoutées')}${articles.length ? ` · ${pl(articles.length, 'article créé', 'articles créés')}` : ''}${photos ? ` · ${photos.dit()}` : ''}`, () => {
            for (const c of aSuivre) c.tracked = false;
            if (rendre) rendre(data().catalog);
            data().catalog = data().catalog.filter(c => !ids.has(c.id)); ids.forEach(id => forget('catalog', id, ''));
            if (articles.length || aSuivre.length || rendre) save(true);
            if (nomme && ref.value === reference) ref.value = '';
            o.lines = []; poserTaux(avant.dev, avant.taux, true); o.lines = avant.lines;
            if (cfCat) cfCat.setItems(choixCF());
            touch(); dessinerLignes(); toast('Import annulé : la page est revenue comme avant.');
          });
          return true;
        } });
    };
    if ($('#cf-add')) $('#cf-add').onclick = () => { o.lines.push({ label: '', description: '', qty: 1, unit: '', unitPrice: 0, vatRate: C.tauxAchatPropose(company(), null, vendeurDe(o)) }); touch(); dessinerLignes(); };
    const tete = $('#cf-head');
    tete.addEventListener('input', touch);
    tete.addEventListener('change', e => {
      touch();
      if (e.target.name === 'currency') prendreDevise(e.target.value);
      // (1.387.56, issue 13, ENTACHATS-11) Une commande reçue en partie ne s'« annule » plus (l'option disparaît : ce qui est
      // reçu et facturé reste) ; la solder abandonne le reste, et la page le demande en le nommant.
      if (e.target.name === 'status' && e.target.value === 'soldée' && o.status !== 'soldée' && suivi && suivi.lignes.some(x => x.reste > 0)) {
        const avant = o.status, sel = e.target;
        // (1.390.204, ENTACHATS-22) « 8 paquet Café moulu 250 g » : l'unité s'accorde, et la désignation se cite.
        const restes = suivi.lignes.filter(x => x.reste > 0).map(x => `${frChiffre(x.reste)} ${x.unit ? C.uniteAccordee(x.reste, x.unit) : ''} ${x.label ? `« ${x.label} »` : ''}`.replace(/\s+/g, ' ').trim());
        confirmDialog(`Ne plus attendre le reste de cette commande : ${restes.join(', ')} ? Ce qui est déjà reçu et facturé ne change pas.`, 'Ne plus attendre le reste', false, { titre: 'Solder la commande ?' })
          .then(ok => { if (ok) { o.status = 'soldée'; totaux(); } else { sel.value = avant; o.status = avant; } });
        return;
      }
      if (e.target.name === 'status') { o.status = e.target.value; totaux(); }
      if (e.target.name === 'exchangeRate') {
        o.exchangeRate = lireChiffre(e.target) || '';
        prixApresTaux(o.lines, prixCommandeIci).forEach(i => { const champ = $(`#cf-lines input[data-k=unitPrice][data-i="${i}"]`); if (champ) champ.value = frChiffre(o.lines[i].unitPrice); });
        totaux();
      }
    });
    $('#cf-notes').oninput = touch;
    const lire = () => {
      const v = formValues(tete);
      Object.assign(o, { supplierId: v.supplierId || '', date: v.date || o.date, dueDate: v.dueDate || '', reference: String(v.reference || '').trim(), status: v.status || 'brouillon',
        currency: v.currency || cur, exchangeRate: v.currency && v.currency !== company().currency ? (Number(v.exchangeRate) || '') : '', notes: $('#cf-notes').value });
    };
    // Enregistrer : le fournisseur et au moins une ligne ; le numéro naît au premier enregistrement.
    const enregistrer = () => {
      lire();
      // (1.285.0, F1 du Stock joué à la souris) Le refus MONTRE le champ (`refus`) : le message seul laissait chercher où.
      if (!o.supplierId) return refus($('[data-combo=supplierId] .combo-btn'), 'Choisis le fournisseur de la commande : c\'est à lui qu\'elle part.');
      if (!figee) o.lines = o.lines.filter(l => String(l.label || '').trim() || Number(l.unitPrice));
      if (!o.lines.some(l => Number(l.qty) > 0)) { if (!o.lines.length) o.lines.push({ label: '', description: '', qty: 1, unit: '', unitPrice: 0, vatRate: C.tauxAchatPropose(company(), null, vendeurDe(o)) }); dessinerLignes(); return refus(figee ? null : $('#cf-lines input[data-k=qty]'), 'Ajoute au moins une ligne à commander, avec sa quantité.'); }
      if (o.currency !== company().currency && !(Number(o.exchangeRate) > 0)) return refus($('[name=exchangeRate]', tete), `Saisis le taux de change : 1 ${o.currency} = combien de ${company().currency} ?`);
      if (!/^annul/.test(o.status || '')) delete o.nonRetenue;
      numeroterCF(o);
      // Au-delà du montant permis sans accord, elle ne part pas : elle s'enregistre telle qu'elle était, et la page
      // propose de demander l'accord (brique 114 ; le serveur refuserait de l'envoyer).
      const besoin = commandeSansAccord(o, stored);
      if (besoin) o.status = stored && stored.status !== 'envoyée' ? stored.status : 'brouillon';
      const i = commandesF().findIndex(x => x.id === o.id);
      if (i >= 0) commandesF()[i] = deepCopy(o); else commandesF().push(deepCopy(o));
      save(true);
      if (brouillonCf) { clearTimeout(cfTimer); brouillonCf.effacer(); cfEtatGarde = ''; }
      if (besoin) setTimeout(() => proposerAccordCommande({ ...commandeFById(o.id), status: 'envoyée' }, besoin, () => render(true)), 0);
      dirty = false;
      clearGuard(garde);
      return true;
    };
    const garde = { dirty: () => dirty, save: enregistrer, what: 'cette commande',
      peutGarder: () => !!brouillonCf && cfADuContenu() && !commandesF().some(x => x.id === o.id),
      estGarde: () => !!brouillonCf && cfEtatGarde === JSON.stringify(o),
      avantSortie: () => garderCfMaintenant(),
      garderEnCachant: () => { void garderCfMaintenant(); },
      gardeTexte: () => `${o.status === 'demande' ? 'Demande de prix gardée' : 'Commande gardée'} sur cet appareil : la page neuve te proposera de la reprendre`,
      rouvrir: () => { const cible = o.status === 'demande' ? '#/commandef/new/demande' : '#/commandef/new'; poserReprise({ hash: cible, o: deepCopy(o) }); navigate(cible); },
      posteSansGarde: () => isNew && !brouillonCf && cfADuContenu() };
    setGuard(garde);
    if (reprisCf) touch();
    // (1.164.0) La page neuve propose la commande commencée sur cet appareil et jamais enregistrée.
    if (brouillonCf && !reprisCf) brouillonCf.relire().then(b => {
      const d = b && b.contenu && b.contenu.o;
      const t0 = $('#view .page-head');
      if (!d || !t0 || dirty || !$('#cf-lines') || $('#cf-reprendre')) return;
      if (Date.now() - (b.contenu.le || 0) > 7 * 86400000 || commandesF().some(x => x.id === d.id)) { brouillonCf.effacer(); return; }
      const sup = supplierById(d.supplierId), dem = d.status === 'demande';
      const nl = (d.lines || []).filter(l => String(l.label || '').trim()).length;
      t0.after(bandeauReprise({ id: 'cf-reprendre', titre: `${dem ? 'Demande de prix' : 'Commande'}${sup ? ` à ${sup.name}` : ''} commencée ${quandCommence(b.contenu.le)}, pas encore enregistrée`,
        texte: `${nl ? pl(nl, 'ligne') + '. ' : ''}Gardée sur cet appareil seulement : elle prend son numéro quand tu l'enregistres.`,
        ok: 'Reprendre', non: 'Le jeter',
        surOk: () => { poserReprise({ hash: location.hash, o: d }); render(true); },
        surNon: el => { brouillonCf.effacer(); el.remove(); toast('Brouillon jeté : rien n\'avait été enregistré'); } }));
    });
    $('#save').onclick = () => {
      const neuf = !stored;
      if (!enregistrer()) return;
      toast(`${o.status === 'demande' ? 'Demande de prix' : 'Commande'} ${o.number} enregistrée`);
      if (neuf) remplacerPage('#/commandef/' + o.id); else render(true);
    };
    // Envoyer : le message s'ouvre, le bon se télécharge ; la commande passe « envoyée » quand on dit qu'elle est partie, par le même chemin que le statut
    // choisi à la main (l'accord, au-delà du montant permis, se demande avant).
    // (1.390.401) Un bon en devise préparé depuis les alertes n'a pas encore son taux : ni l'envoyer, ni le recevoir (la marchandise
    // entrerait à 10 DT pour 10 dollars) avant de l'avoir saisi. « Enregistrer » le refuse, et montre la case.
    const aEnregistrer = () => dirty || C.missingRate(o, company());
    // (1.390.422, constat 104) « Envoyer » veut dire la même chose sur une demande et sur une commande : le PDF se télécharge et
    // la messagerie s'ouvre. La demande n'a pas d'état « envoyée » à noter : elle attend ses prix.
    const envoyerDemande = async () => {
      if (dirty && !enregistrer()) return;
      const cmd = commandeFById(o.id), sup = supplierById(cmd.supplierId) || {};
      if (!String(sup.email || '').trim()) {
        const r = await choiceDialog('Envoyer la demande de prix', `${sup.name || 'Ce fournisseur'} n'a pas d'adresse e-mail dans sa fiche : SkanFact ne peut pas lui écrire. Ajoute son adresse, ou télécharge la demande pour la lui remettre autrement (WhatsApp, sur papier).`,
          'Ajouter son e-mail…', 'Télécharger la demande', 'Annuler');
        if (r === 'a') supplierForm(sup, () => render(true));
        else if (r === 'b') await $('#cf-pdf').onclick();
        return;
      }
      const b = $('#cf-envoyer'), mot = b.innerHTML; b.disabled = true; b.textContent = 'Préparation…';
      try {
        await bridge.exportPdf(C.documentHtml({ ...cmd, type: 'commandeFournisseur' }, sup, company()), nomPdfCF(cmd));
        await bridge.composeMail({ to: sup.email, ...mailCommandeFournisseur(cmd) });
        toast(messageOuvert('la demande de prix'));
      } catch (e) { toast(plainError(e), true); }
      b.disabled = false; b.innerHTML = mot;
    };
    const nomPdfCF = cmd => `${cmd.number}_${String(supplierName(cmd.supplierId)).replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_')}.pdf`;
    if ($('#cf-envoyer')) $('#cf-envoyer').onclick = async () => {
      if (demande) return envoyerDemande();
      if (aEnregistrer() && !enregistrer()) return;
      // (1.387.59, issue 13, ENTACHATS-10) Un fournisseur sans adresse e-mail : le message partait vers personne et la commande
      // passait « envoyée » d'un clic. On le dit d'abord, et on propose ce qui se fait vraiment : compléter sa fiche, ou noter
      // qu'elle est partie autrement (téléphone, WhatsApp, papier) — le bon se télécharge pour être joint ou imprimé.
      const supE = supplierById(commandeFById(o.id).supplierId) || {};
      if (!String(supE.email || '').trim()) {
        const r = await choiceDialog('Envoyer la commande', `${supE.name || 'Ce fournisseur'} n'a pas d'adresse e-mail dans sa fiche : SkanFact ne peut pas lui écrire. Ajoute son adresse, ou note que la commande est partie autrement (téléphone, WhatsApp, sur papier) : le bon de commande se télécharge pour que tu le joignes ou l'imprimes.`,
          'Ajouter son e-mail…', 'Partie autrement', 'Annuler');
        if (r === 'a') { supplierForm(supE, () => render(true)); return; }
        if (r !== 'b') return;
        if ($('#cf-pdf')) await $('#cf-pdf').onclick();
        $('[name=status]', tete).value = 'envoyée'; touch();
        if (!enregistrer()) return;
        toast(`Bon de commande téléchargé${commandeFById(o.id).status === 'envoyée' ? ' ; la commande passe « envoyée ».' : '.'}`);
        render(true); return;
      }
      const cmd = commandeFById(o.id), sup = supplierById(cmd.supplierId) || {};
      const b = $('#cf-envoyer'); b.disabled = true; b.textContent = 'Préparation…';
      try {
        const html = C.documentHtml({ ...cmd, type: 'commandeFournisseur' }, sup, company());
        await bridge.exportPdf(html, nomPdfCF(cmd));
        await bridge.composeMail({ to: sup.email || '', ...mailCommandeFournisseur(cmd) });
        // (1.388.29, ENTACHATS-10) Un lien d'e-mail OUVRE la messagerie ; il ne prouve pas que la commande est partie (et le
        // bon, téléchargé, est à joindre à la main). On le demande avant de la dire « envoyée ».
        const partie = await choiceDialog('La commande est-elle partie ?',
          `${messageOuvert('le bon de commande')}. Une fois le message envoyé à ${sup.name || 'ton fournisseur'}, dis-le : la commande passera « envoyée ».`,
          'Oui, elle est partie', null, 'Pas encore');
        if (partie !== 'a') { b.disabled = false; b.textContent = 'Envoyer au fournisseur…'; toast('La commande reste à envoyer : clique « Envoyer au fournisseur… » quand le message sera parti.'); return; }
        // Un seul message (« enregistrée » écrasait celui qui dit où trouver le PDF à joindre).
        $('[name=status]', tete).value = 'envoyée'; touch();
        if (!enregistrer()) return;
        toast(messageOuvert('le bon de commande') + (commandeFById(o.id).status === 'envoyée' ? ' ; la commande passe « envoyée ».' : '.'));
        render(true);
      } catch (e) { b.disabled = false; b.textContent = 'Envoyer au fournisseur…'; toast(plainError(e), true); }
    };
    // Les gestes de la frise appuient sur le bouton de l'en-tête : un seul geste, deux places.
    $$('#cf-frise [data-frise]').forEach(b => { b.onclick = () => { const x = $('#' + b.dataset.frise); if (x) x.click(); }; });
    if ($('#cf-pdf')) $('#cf-pdf').onclick = async () => {
      if (dirty && !enregistrer()) return;
      const cmd = commandeFById(o.id);
      const html = C.documentHtml({ ...cmd, type: 'commandeFournisseur' }, supplierById(cmd.supplierId) || {}, company());
      try { await bridge.exportPdf(html, nomPdfCF(cmd)); }
      catch (e) { toast('Export PDF impossible : ' + plainError(e), true); }
    };
    if ($('#cf-recevoir')) $('#cf-recevoir').onclick = () => {
      if (aEnregistrer() && !enregistrer()) return;
      const cmdR = commandeFById(o.id);
      const r = C.receptionDeCommande(data(), cmdR, C.today());
      if (!r) return toast(`Rien ne reste à recevoir sur ${o.number} : tout est reçu, ou dans une réception en préparation.`);
      if (!partie(cmdR)) return;
      receptionsF().push(r); save(true);
      navigate('#/reception/' + r.id);
    };
    // (1.390.509) Sa facture avant la marchandise ; puis l'arrivée de ce qu'elle dit en route, par la même fenêtre que depuis la facture.
    if ($('#cf-facture-avant')) $('#cf-facture-avant').onclick = () => {
      if (aEnregistrer() && !enregistrer()) return;
      const cmdF = commandeFById(o.id), envoyee = cmdF.status !== 'brouillon';
      if (!partie(cmdF)) return;
      if (!envoyee) save(true);
      facturerCommande(cmdF);
    };
    if ($('#cf-lier')) $('#cf-lier').onclick = () => {
      if (dirty && !enregistrer()) return;
      const p = purchaseById(possible.achat.id); if (!p) return render(true);
      C.rattacherACetAchat(p, possible); save(true); render(true);
      toastUndo(`${nomAchat(p)} est la facture de ${o.number} : ce qu'elle facture ne s'attend plus ici`, () => { const x = purchaseById(p.id); if (x) { C.detacherDeSaCommande(x); save(true); render(true); } });
    };
    if ($('#cf-arrivee')) $('#cf-arrivee').onclick = () => { if (!(dirty && !enregistrer())) noterArrivee(enMer.map(e => e.achat.id), () => render(true)); };
    function partie(cmdR) {
      // (plateforme, lot achats du 05/10/2026) Une commande qui reçoit est partie : en brouillon, elle passe « envoyée » au
      // même geste, avec l'accord qu'il lui faut au-delà du montant permis (brique 114 ; le serveur refuse une réception
      // validée sur une commande qui n'est pas partie). Le statut restait « Brouillon » sous la pastille « reçue en partie »,
      // et une commande au-delà du seuil se recevait sans accord.
      if (cmdR.status === 'brouillon') {
        const besoin = commandeSansAccord({ ...cmdR, status: 'envoyée' }, cmdR);
        if (besoin) { proposerAccordCommande({ ...cmdR, status: 'envoyée' }, besoin, () => render(true)); return false; }
        cmdR.status = 'envoyée';
      }
      return true;
    }
    if ($('#cf-facturer')) $('#cf-facturer').onclick = () => { if (dirty && !enregistrer()) return; facturerReceptions(aFacturer); };
    // Commander une demande de prix (brique 89) : elle devient la commande, avec les prix du fournisseur ; les
    // autres demandes du groupe sont écartées. Une ligne sans prix refuse : une commande part avec ses prix.
    const commanderDemande = (id) => {
      if (dirty && !enregistrer()) return;
      const d = commandeFById(id); if (!d) return;
      const sansPrix = (d.lines || []).filter(l => Number(l.qty) > 0 && !(Number(l.unitPrice) > 0));
      if (sansPrix.length) return toast(`Saisis d'abord le prix ${C.queNom(supplierName(d.supplierId))} t'a répondu pour ${sansPrix.map(l => l.label || 'une ligne').join(', ')} : une commande part avec ses prix.`, true);
      // Au-delà du montant permis sans accord, la demande ne devient pas encore la commande (brique 114).
      const besoin = commandeSansAccord({ ...d, status: 'envoyée' }, d);
      if (besoin) return proposerAccordCommande({ ...d, status: 'envoyée' }, besoin, () => render(true));
      const autres = C.demandesDuGroupe(data(), d).filter(x => x.id !== d.id);
      // (1.288.0, joué à la souris) Elle devient la commande en brouillon : « envoyée » se disait avant que rien ne parte,
      // sous un toast qui demandait de l'envoyer, et la page proposait déjà « Recevoir ». L'étape suivante est l'envoi.
      // (1.390.422, constat 108) Elle prend un numéro de commande, à la date du jour ; le numéro et le jour de la demande restent.
      const numDemande = d.number;
      Object.assign(d, { status: 'brouillon', demandeLe: d.date, date: C.today() });
      numeroterCF(d);
      autres.forEach(x => { x.status = 'annulée'; x.nonRetenue = true; });
      save(true); dirty = false; clearGuard(garde);
      toast(`${d.number === numDemande ? `${d.number} devient la commande` : `La demande ${numDemande} devient la commande ${d.number}`} chez ${supplierName(d.supplierId)}${autres.length ? ` ; ${autres.length > 1 ? autres.length + ' autres demandes sont écartées' : 'l\'autre demande est écartée'}` : ''}. Envoie-la-lui : « Envoyer au fournisseur… ».`);
      if (d.id === o.id) render(true); else navigate('#/commandef/' + d.id);
    };
    if ($('#cf-commander')) $('#cf-commander').onclick = () => commanderDemande(o.id);
    $$('[data-commander]').forEach(b => { b.onclick = () => commanderDemande(b.dataset.commander); });
    // La même demande chez un autre fournisseur : les mêmes lignes, sans prix ; elles partagent un groupe.
    if ($('#cf-aussi')) $('#cf-aussi').onclick = () => {
      if (dirty && !enregistrer()) return;
      const src = commandeFById(o.id);
      const pris = new Set(C.demandesDuGroupe(data(), src).map(x => x.supplierId));
      const choix = () => fournisseursCF().filter(x => !pris.has(x.v));
      modal(`<h2>Demander aussi à…</h2>
        <p class="small muted">La même demande (les mêmes lignes, sans prix) se crée pour un autre fournisseur ; les réponses se comparent sur chaque demande.</p>
        <div class="field">${lbl('Fournisseur', 'cf.fournisseur')}${combo({ name: 'aussi', items: choix(), placeholder: '— Choisir un fournisseur —', search: 'Rechercher : nom, contact, MF…', add: '+ Nouveau fournisseur' })}</div>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="aussi-ok">Créer la demande</button></div>`,
      (root, fermer) => {
        // (1.390.422, constat 103) Le premier de la liste était déjà choisi : la demande partait chez lui sans qu'on l'ait voulu.
        const aussi = bindCombo($('[data-combo=aussi]', root), { items: choix(), placeholder: '— Choisir un fournisseur —',
          onAdd: saisi => supplierForm(null, sup => { aussi.setItems(choix(), sup.id); }, { name: saisi }) });
        $('#aussi-ok', root).onclick = () => {
          const f = $('input[name=aussi]', root).value;
          if (!f) return refus($('[data-combo=aussi] .combo-btn', root), 'Choisis le fournisseur à qui demander aussi ses prix.');
          src.groupe = src.groupe || src.id;
          const copie = { ...deepCopy(src), id: C.uid(), supplierId: f, number: '', demandeNumero: '', date: C.today(), reference: '', estimation: undefined,
            createdAt: Date.now(), groupe: src.groupe, lines: (src.lines || []).map(l => ({ ...deepCopy(l), unitPrice: 0 })) };
          // (1.390.401) Il répondra dans SA devise, et sans TVA tunisienne s'il est à l'étranger.
          const devF = deviseFournisseur(supplierById(f));
          if (C.normCurrency(devF) !== C.normCurrency(copie.currency || company().currency)) Object.assign(copie, { currency: devF, exchangeRate: '' });
          tauxSuiventFournisseur(copie.lines, supplierById(src.supplierId), supplierById(f));
          numeroterCF(copie);
          commandesF().push(copie); save(true); fermer();
          navigate('#/commandef/' + copie.id);
        };
      });
    };
    if ($('#more-btn')) $('#more-btn').onclick = () => { $('#more-list').hidden = !$('#more-list').hidden; };
    if ($('#cf-del')) $('#cf-del').onclick = async () => {
      $('#more-list').hidden = true;
      if (receptionsDeCommandeUI(o.id).length) return toast(`La commande ${o.number} a des réceptions : annule-la plutôt (le statut « Annulée ») ; ses réceptions restent.`, true);
      if (factures.length) return toast(`La commande ${o.number} a sa facture (${factures.slice(0, 3).map(nomAchat).join(', ')}) : garde-la, elle dit d'où vient cette marchandise.`, true);
      // (brique 117) Une commande faite par un autre : son auteur, le propriétaire ou un administrateur la supprime.
      if (auteurAutre('supplierOrders', o.id) !== null) return toast(refusAuteur(auteurAutre('supplierOrders', o.id), `La ${quoi === 'demande' ? 'demande de prix' : 'commande'} ${o.number || ''}`.trim()), true);
      if (!await confirmDialog(`Supprimer la ${quoi === 'demande' ? 'demande de prix' : 'commande'} ${o.number || ''} ?`, 'Supprimer', true)) return;
      data().supplierOrders = commandesF().filter(x => x.id !== o.id); save(true);
      dirty = false; clearGuard(garde);
      navigate('#/commandesf');
    };
  };
  function phraseStockReception(r) {
    const entres = C.stockMovements(data()).filter(m => m.source === 'reception' && m.docId === r.id).length;
    const lignes = (r.lines || []).filter(l => Number(l.qty) > 0).length;
    if (!entres) return 'aucune de ses lignes n\'est un article suivi en stock, donc le stock ne bouge pas. Pour suivre un article, coche « Suivi en stock » sur sa fiche, dans le Catalogue.';
    if (entres >= lignes) return entres > 1 ? `ses ${entres} lignes sont entrées en stock.` : 'sa ligne est entrée en stock.';
    return `${entres} de ses ${lignes} lignes ${entres > 1 ? 'sont entrées' : 'est entrée'} en stock ; les autres ne sont pas des articles suivis.`;
  }
  const receptionsDeCommandeUI = id => receptionsF().filter(r => r.orderId === id && !/^annul/.test(r.status || ''));
  const reception = (parts) => {
    const stored = receptionById(parts[0]);
    if (!stored) return navigate('#/commandesf/receptions');
    const r = deepCopy(stored);
    const cmd = commandeFById(r.orderId);
    const valide = r.status === 'validée', annulee = /^annul/.test(r.status || '');
    const ro = valide || annulee ? 'disabled' : '';
    // Ce que la commande attend encore de chaque ligne, sans compter cette réception-ci.
    // (1.390.508) L'arrivée d'une facture en route : c'est la facture qui dit ce qui est attendu. La même page, les mêmes gestes.
    const achatR = C.factureDeLArrivee(data(), r), sansElle = { ...data(), receptions: receptionsF().filter(x => x.id !== r.id) }, routeR = achatR ? C.arriveeDeLAchat(sansElle, achatR) : null;
    const autres = cmd ? C.suiviCommandeFournisseur(sansElle, cmd) : null, laPiece = achatR ? 'la facture' : 'la commande';
    // Ce qu'on attend d'une ligne : combien en tout, combien ailleurs déjà ; null quand rien ne le dit.
    const attendu = l => {
      if (routeR) { const x = routeR.lignes.find(y => y.i === l.ligneAchat); return x ? { commandee: x.qty, recue: x.recu, reste: x.manque } : null; }
      return autres && Number.isInteger(l.ligneCommande) ? autres.lignes[l.ligneCommande] : null;
    };
    const facturee = valide && !C.receptionsAFacturer(data()).some(x => x.id === r.id);
    const facture = achatR || (facturee ? (data().purchases || []).find(p => (p.receptions || []).some(x => x.id === r.id)) : null);
    // (1.287.0, Skander : « respecter la DA de ce qu'on a déjà fait avec facture et devis ») La réception prend le squelette
    // des pièces : en-tête (‹, chemin, titre et pastille), frise Commandée → Arrivée → En stock → Facturée, à gauche ce qui
    // est arrivé, à droite son résumé et UN grand bouton, l'étape suivante (valider, puis saisir la facture).
    const depotsR = C.depotsDe(data());
    const curR = r.currency || (cmd && cmd.currency) || company().currency;
    const titreR = r.number ? `Réception ${r.number}` : 'Réception (brouillon)';
    const friseR = () => {
      const etapes = [
        achatR ? { t: 'Facturée', fait: true, d: `<a href="#/achat/${h(achatR.id)}">${h(nomAchat(achatR))}</a>` } : { t: 'Commandée', fait: !!cmd, d: cmd ? `<a href="#/commandef/${h(cmd.id)}">${h(cmd.number || 'commande')}</a>` : 'sans commande' },
        { t: 'Arrivée', fait: true, d: `${h(C.fmtDate(r.date))}${depotsR.length > 1 ? ' · ' + h(C.nomDepot(data(), r.depotId || C.DEPOT_PRINCIPAL)) : ''}` },
        { t: annulee ? 'Annulée' : 'En stock', fait: valide, alerte: annulee, d: valide ? 'entrée à la validation' : annulee ? 'ressortie du stock' : 'à la validation',
          g: !ro ? '<button type="button" class="btn btn-sm" data-frise="rec-valider">Valider</button>' : valide && aEtiqueter(r.id) ? '<button type="button" class="btn btn-sm" data-frise="rec-etiquettes">Étiquettes</button>' : '' },
        ...(achatR ? [] : [{ t: 'Facturée', fait: facturee, d: facture ? `<a href="#/achat/${h(facture.id)}">${h(nomAchat(facture))}</a>` : valide ? 'la facture manque' : 'après la validation',
          g: valide && !facturee ? '<button type="button" class="btn btn-sm" data-frise="rec-facturer">Saisir la facture</button>' : '' }]),
      ];
      return `<div class="panel ed-frise ${achatR ? 'trois' : 'quatre'}" id="rec-frise"><ol>${etapes.map((x, i) => `<li class="${x.fait ? 'fait' : ''}${x.alerte ? ' alerte' : ''}">
          <span class="rond" aria-hidden="true">${x.fait ? lfIc('coche', 13, 3) : i + 1}</span>
          <span class="ed-fr-txt"><b>${x.t}</b><span>${x.d}</span></span>${x.g ? `<span class="ed-fr-geste">${x.g}</span>` : ''}
          <span class="vh">${x.fait ? ' : fait' : ' : pas encore'}</span></li>`).join('')}</ol></div>`;
    };
    // Le résumé suit la saisie (joué à la souris : 30 sacs au lieu de 40 laissaient la valeur de 40).
    const resumeR = () => {
    // (1.390.399, S38) Un code-barres tombé dans la case n'est pas de la marchandise : ni reçu, ni compté dans la valeur.
    const recu = l => (!ro && C.quantiteImpossible(l.qty) ? 0 : Number(l.qty) || 0);
    const lignesRecues = r.lines.filter(l => recu(l) > 0).length;
    const valeurR = C.round3(r.lines.reduce((a, l) => a + recu(l) * (Number(l.unitPrice) || 0), 0));
    return `<div class="totals-box" id="rec-resume"><table class="ed-tot">
        <tr><td>Lignes reçues</td><td>${lignesRecues} sur ${r.lines.length}</td></tr>
        ${depotsR.length > 1 ? `<tr><td>Dépôt</td><td>${h(C.nomDepot(data(), r.depotId || C.DEPOT_PRINCIPAL))}</td></tr>` : ''}
        ${valeurR > 0 ? `<tr class="trait"><td>Valeur reçue HT</td><td>${h(C.money(valeurR, curR))}</td></tr>` : ''}
      </table></div>`;
    };
    const gesteR = () => {
      const sauver = !ro ? '<button class="btn" id="save" hidden>Enregistrer le brouillon</button>' : '';
      if (!ro) return `<div class="panel ed-geste" id="ed-geste">${boutonScanner('rec-scanner', 'doigt-seul')}<button class="btn btn-primary btn-grand" id="rec-valider">${lfIc('depot', 17)}Valider la réception</button>
        <p class="ed-phrase">Ce qui est reçu entre en stock à la validation${depotsR.length > 1 ? ', dans le dépôt choisi' : ''} ; elle prend alors son numéro.</p>${sauver}</div>`;
      if (valide && !facturee) return `<div class="panel ed-geste" id="ed-geste"><button class="btn btn-primary btn-grand" id="rec-facturer">${lfIc('carte', 17)}Saisir la facture du fournisseur</button>
        <p class="ed-phrase">La facture se pré-remplit depuis ${cmd && C.receptionsAFacturer(data()).filter(x => x.orderId === r.orderId).length > 1 ? 'les réceptions de la commande' : 'cette réception'}.</p></div>`;
      const ici = achatR && C.arriveeDeLAchat(data(), achatR), etat = annulee ? 'Annulée : sa marchandise est ressortie du stock.' : ici && ici.reste ? `En stock. Encore en route : ${quoiArrive(ici.lignes)}.` : 'Reçue et facturée : plus rien n\'attend.';
      return `<div class="panel ed-geste ed-geste-calme" id="ed-geste"><p class="ed-phrase ed-etat">${lfIc('coche', 16, 2.4)}<span>${etat}</span></p>
        ${facture ? `<div class="ed-deux"><a class="btn" href="#/achat/${h(facture.id)}">Voir la facture ${h(facture.number || '')}</a></div>` : ''}</div>`;
    };
    const texteScan = () => (auDoigt() ? (r.auScan ? 'Tu comptes en scannant : chaque lecture ajoute un.' : `Scanne chaque article : une lecture ajoute un. Au premier code lu, les quantités de ${laPiece} repartent de zéro ; celles que tu as tapées restent.`)
      : r.auScan ? 'Tu comptes à la douchette : chaque article scanné ajoute un.' : 'À la douchette : scanne chaque article, où que soit le curseur. SkanFact les compte.');
    $('#view').innerHTML = `
      <div class="page-head ed-tete">
        ${retourListe('#/commandesf/receptions', 'réceptions')}<div class="ed-titre">
          <div class="chemin ed-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span>${achatR ? `<a href="#/achats" class="ed-retour">Achats et dépenses</a><span class="sep" aria-hidden="true">›</span><a href="#/achat/${h(achatR.id)}">${h(nomAchat(achatR))}</a>` : '<a href="#/commandesf" class="ed-retour">Commandes fournisseurs</a>'}<span class="sep" aria-hidden="true">›</span>${cmd ? `<a href="#/commandef/${h(cmd.id)}">${h(cmd.number || 'commande')}</a><span class="sep" aria-hidden="true">›</span>` : ''}<span aria-current="page">${h(r.number || 'Réception')}</span></div>
          <div class="ed-h1"><h1>${h(titreR)}</h1>${badgeCF(r.status)}<span class="dirty-dot" id="dirty-dot" hidden>Modifications non enregistrées</span></div>
          <div class="small muted" id="rec-sous">${h(supplierName(r.supplierId))}${cmd ? ` · commande <a href="#/commandef/${h(cmd.id)}">${h(cmd.number)}</a>` : achatR ? ` · facture <a href="#/achat/${h(achatR.id)}">${h(nomAchat(achatR))}</a>` : ''}</div>
        </div>
        <div class="actions">
          ${annulee ? '' : `<div class="more"><button class="btn ico" id="more-btn" aria-label="Tous les gestes de la pièce" title="Tous les gestes de la pièce">${lfIc('plus', 18)}</button><div class="more-list" id="more-list" hidden>
            ${valide ? `${aEtiqueter(r.id) ? '<button id="rec-etiquettes">Imprimer les étiquettes…</button>' : ''}<button id="rec-annuler" class="danger">Annuler la réception…</button>` : '<button id="rec-brouillon" class="tel-seul">Enregistrer le brouillon</button><button id="rec-del" class="danger">Supprimer</button>'}</div></div>`}
        </div></div>
      <div class="buy-editor editor charte" data-devise="${h(curR)}">
        <div class="ed-gauche">
      ${friseR()}
      <div class="panel"><h2>Ce qui est arrivé ${info('rec.lignes')}</h2>
        <form id="rec-head" class="grid-3">${dateFieldHtml(lbl('Date de réception', ''), 'date', r.date, { ro: !!ro })}
          ${C.depotsDe(data()).length > 1 ? `<label class="field">${lbl('Dépôt', 'dep.reception')}<select name="depotId" ${ro}>${C.depotsDe(data()).map(d => `<option value="${h(d.id)}" ${d.id === (r.depotId || C.DEPOT_PRINCIPAL) ? 'selected' : ''}>${h(d.nom)}</option>`).join('')}</select></label>` : ''}</form>
        <div class="scroll-x mt"><table class="list compact rec-lines"><thead><tr><th>Désignation</th><th class="r">${achatR ? 'Facturé' : 'Commandé'}</th><th class="r">Déjà reçu</th><th class="r">Reçu ici</th><th>Unité</th></tr></thead>
          <tbody>${r.lines.map((l, i) => { const x = attendu(l); return `<tr>
            <td>${h(l.label || '—')}</td><td class="r num">${x ? `${pct(x.commandee)}<span class="rec-u">${uniteHtml(x.commandee, l.unit)}</span>` : '—'}</td><td class="r num">${x ? `${pct(x.recue)}<span class="rec-u">${uniteHtml(x.recue, l.unit)}</span>` : '—'}</td>
            <td class="r"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-rq="${i}" value="${h(frChiffre(l.qty))}" style="max-width:110px" ${ro} aria-label="Quantité reçue : ${h(l.label || 'ligne ' + (i + 1))}"></td>
            <td>${h(C.uniteDite(l.unit))}</td></tr>`; }).join('')}</tbody></table></div>
        ${ro ? '' : `<p class="small muted mt" id="rec-scan" role="status">${texteScan()}</p><p class="small muted" id="rec-garde" hidden></p>`}
        <div id="rec-avis" class="mt"></div>
        <label class="field mt">Notes<textarea id="rec-notes" placeholder="État de la marchandise, numéro du bon de livraison du fournisseur…" ${ro}>${h(r.notes || '')}</textarea></label>
      </div>
        </div>
        <aside class="ed-droite">
          <div class="panel ed-totaux" id="rec-totaux">${resumeR()}</div>
          ${gesteR()}
        </aside>
      </div>`;
    let dirty = false;
    // (1.357.2, bout en bout joué à la souris) « Valider la réception » enregistre aussi (H-E19 : un bouton qui enregistre
    // reste vert) : une quantité corrigée faisait passer « Enregistrer le brouillon » en vert à sa place, et l'étape
    // suivante devenait un brouillon de plus. Le brouillon se montre, en secondaire.
    // (1.390.400) Compter une livraison prend une demi-heure debout, un appel arrive : ce qui est compté se garde sur ce poste, et se retrouve en rouvrant
    // la réception. Enregistrée, validée, supprimée ou quittée sans enregistrer, il s'efface.
    const compte = compteGarde('reception');
    let debutCompte = 0;
    const direCompte = () => { const p = $('#rec-garde'); if (!p) return; p.hidden = !(debutCompte && compte.garde()); if (!p.hidden) p.textContent = phraseDuCompte(debutCompte); };
    const cleLigne = l => String(l.itemId || l.label || '');
    const enregistree = JSON.stringify(stored.lines.map(l => [cleLigne(l), Number(l.qty) || 0, !!l.aLaMain])); // ce dont le comptage est parti
    const garderCompte = () => {
      if (ro) return;
      if (!r.auScan && !r.lines.some(l => l.aLaMain)) { debutCompte = 0; compte.oublier(r.id); direCompte(); return; }
      debutCompte = debutCompte || Date.now();
      compte.garder(r.id, { debut: debutCompte, base: enregistree, auScan: !!r.auScan, notes: r.notes || '', lignes: r.lines.map(l => [cleLigne(l), l.qty, !!l.aLaMain]) });
      direCompte();
    };
    const touch = () => {
      garderCompte();
      if (dirty) return; dirty = true; $('#dirty-dot').hidden = false;
      if ($('#rec-valider')) { const sv = $('#save'); if (sv) sv.hidden = false; } else enregistrerDevientPrincipal();
    };
    // Ce qui arrive en plus de la commande se dit AVANT de valider (un avertissement se lit avant le geste).
    // (DIR-6) Ce qui est reçu en plus de la commande, lu par la même fonction pour l'avertissement et pour la question.
    const tropRecu = () => autres || routeR ? r.lines.map(l => {
      const x = attendu(l);
      const permis = x ? x.reste : null;
      return x && (ro || !C.quantiteImpossible(l.qty)) && (Number(l.qty) || 0) > permis + 0.0005 ? `${l.label} : ${pct(C.round3((Number(l.qty) || 0) - permis))} de plus que ce qui reste à recevoir (${pct(C.round3(permis))})` : '';
    }).filter(Boolean) : [];
    const avis = () => {
      const trop = tropRecu(), codes = ro ? [] : r.lines.filter(l => C.quantiteImpossible(l.qty));
      // Validée, la réception dit ce qui s'est passé et le geste qui corrige ; en brouillon, l'avertissement d'avant.
      $('#rec-avis').innerHTML = codes.length ? `<div class="warn-box">${codes.map(l => h(l.label || 'Une ligne')).join(', ')} : c'est un code-barres, pas une quantité. Tape combien il y en a.</div>` : !trop.length ? '' : ro
        ? `<div class="warn-box">Reçu en plus de ${laPiece} — ${trop.map(h).join('<br>')}. C'est entré en stock ; si c'est une erreur, corrige-le par un mouvement de stock.</div>`
        : `<div class="warn-box">${trop.map(h).join('<br>')}. Vérifie avant de valider : ce qui est reçu en plus entre quand même en stock.</div>`;
    };
    // `aLaMain` : quelqu'un a compté cette ligne (vidée, elle ne l'est plus). La marque suit le brouillon, comme `auScan`. Un code tapé là par la
    // scannette, puis rendu (`rendreLaCase`, un évènement sans frappe), n'est pas un compte : la case reprend la marque qu'elle avait en y entrant.
    let entree = { valeur: '', marque: false };
    $$('[data-rq]').forEach(el => {
      const l = r.lines[Number(el.dataset.rq)];
      el.onfocus = () => { entree = { valeur: el.value, marque: !!l.aLaMain }; };
      el.oninput = e => {
        l.qty = lireChiffre(el);
        if (el.value.trim() && (e.inputType || el.value !== entree.valeur || entree.marque)) l.aLaMain = true; else delete l.aLaMain;
        touch(); avis(); $('#rec-totaux').innerHTML = resumeR();
      };
    });
    // (1.390.399, S38) Chaque article scanné ajoute un à sa ligne. Les quantités arrivent préremplies avec ce que la commande attend : au
    // premier scan, celles des articles à code que personne n'a comptées repartent de zéro (sinon on validerait une livraison sans l'avoir
    // déballée), et se remettent. Une quantité tapée est un compte : elle reste, même tapée hier dans le brouillon.
    const resteACompter = l => { const x = attendu(l); return !!C.normCode((C.itemOfLine(l, data()) || {}).code) && !l.aLaMain && (!x || Math.abs((Number(l.qty) || 0) - x.reste) < 0.0005); };
    const redireLignes = () => { $$('[data-rq]').forEach(el => { el.value = frChiffre(r.lines[Number(el.dataset.rq)].qty); if (el === document.activeElement) el.onfocus(); }); avis(); $('#rec-totaux').innerHTML = resumeR(); };
    const lignesDe = it => r.lines.map((l, i) => i).filter(i => (C.itemOfLine(r.lines[i], data()) || {}).id === it.id);
    // Un article sur deux lignes de la commande : la première qui attend encore quelque chose.
    const attend = i => { const x = attendu(r.lines[i]); return !x || (Number(r.lines[i].qty) || 0) < x.reste; };
    const laLigne = siennes => (siennes.find(attend) != null ? siennes.find(attend) : siennes[siennes.length - 1]);
    const compterScan = code => {
      const lu = articleScanne(code);
      if (!lu) return codeSansCompte(code);
      const siennes = lignesDe(lu.article);
      if (!siennes.length) return toast(`« ${lu.article.label} » n'est pas sur cette réception : rien n'est compté.`, true);
      if (!r.auScan) {
        const avant = r.lines.map(l => l.qty), aCode = l => !!C.normCode((C.itemOfLine(l, data()) || {}).code), sans = r.lines.filter(l => !aCode(l) && !l.aLaMain).length;
        const zero = r.lines.filter(resteACompter), gardees = r.lines.filter(l => aCode(l) && !zero.includes(l)).length;
        r.auScan = true; zero.forEach(l => { l.qty = 0; });
        toastUndo(`Tu comptes à la douchette : ${zero.length ? `les quantités de ${laPiece} repartent de zéro` : 'chaque article scanné ajoute un'}.${gardees ? ` ${pl(gardees, 'ligne')} déjà ${gardees > 1 ? 'comptées' : 'comptée'} à la main ${gardees > 1 ? 'gardent leur' : 'garde sa'} quantité.` : ''}${sans ? ` ${pl(sans, 'ligne')} sans code-barres : compte-${sans > 1 ? 'les' : 'la'} à la main.` : ''}`, () => { if (!$('#rec-scan')) return; r.auScan = false; r.lines.forEach((l, i) => { l.qty = avant[i]; }); redireLignes(); });
      }
      const i = laLigne(siennes), l = r.lines[i];
      l.qty = C.round3((Number(l.qty) || 0) + lu.qty);
      touch(); redireLignes();
      const el = $(`[data-rq="${i}"]`); if (el) el.closest('tr').scrollIntoView({ block: 'nearest' });
      $('#rec-scan').innerHTML = `<b>${h(lu.article.label)}</b> : ${pct(l.qty)} ${(Number(l.qty) || 0) > 1 ? 'reçus' : 'reçu'} ici.`;
      return { cle: i, plus: lu.qty };
    };
    if (!ro) ecouterLaDouchette($('#rec-scan'), compterScan);
    // (1.390.400 ; docs/scannette.md, « Au téléphone ») La même réception, l'appareil photo à la place de la douchette.
    if ($('#rec-scanner')) $('#rec-scanner').onclick = () => {
      const reste = l => { const x = attendu(l); return x ? x.reste : null; };
      const sansCode = r.lines.filter(l => !C.normCode((C.itemOfLine(l, data()) || {}).code) && !l.aLaMain).length;
      scannerPhoto({
        titre: 'Réception', sous: [achatR ? nomAchat(achatR) : cmd && cmd.number, supplierName(r.supplierId)].filter(Boolean).join(' · '), mots: { lu: 'Compté', rien: 'Rien n\'est compté' },
        regle: () => `<p><b>Une lecture ajoute un.</b></p>${r.auScan ? '' : `<p>Au premier code lu, les quantités de ${laPiece} repartent de zéro. Celles que tu as tapées restent.</p>`}${sansCode ? `<p>${pl(sansCode, 'ligne')} sans code-barres : touche « Taper le code » et cherche ${sansCode > 1 ? 'leur' : 'son'} nom.</p>` : ''}<p class="gris">Rien n'entre en stock avant « Valider la réception ».</p>`,
        candidats: () => [...new Map(r.lines.map(l => C.itemOfLine(l, data())).filter(Boolean).map(it => [it.id, it])).values()],
        lire: compterScan, prendre: it => { const s = lignesDe(it); return s.length ? { cle: laLigne(s), plus: 0 } : null; },
        lignes: () => r.lines.map((l, i) => {
          const q = Number(l.qty) || 0, m = reste(l), x = attendu(l);
          return { cle: i, nom: l.label || `Ligne ${i + 1}`, q, unite: l.unit, toujours: true, sous: m === null ? '' : `sur ${pct(m)}<br>à recevoir`, resume: m === null ? '' : `${pct(q)} sur ${pct(m)}`, fini: m !== null && q > 0 && q >= m,
            trop: m !== null && q > m + 0.0005 ? `${pct(q)} sur ${pct(m)} : ${pct(C.round3(q - m))} de plus que ${x.reste < x.commandee ? 'ce qui restait à recevoir' : achatR ? 'facturé' : 'commandé'}` : '' };
        }),
        // Avant le premier code, les quantités sont celles de la commande : personne ne les a comptées.
        compte: () => r.lines.filter(l => (Number(l.qty) || 0) > 0 && (l.aLaMain || (r.auScan && C.normCode((C.itemOfLine(l, data()) || {}).code)))).length,
        poser: (i, q) => { r.lines[i].qty = q; r.lines[i].aLaMain = true; touch(); redireLignes(); },
        photo: () => { const lignes = r.lines.map(l => [l.qty, !!l.aLaMain]), auScan = r.auScan; return () => { r.lines.forEach((l, i) => { l.qty = lignes[i][0]; if (lignes[i][1]) l.aLaMain = true; else delete l.aLaMain; }); r.auScan = auScan; touch(); redireLignes(); }; },
        garde: () => compte.garde(),
      });
    };
    if ($('#rec-brouillon')) $('#rec-brouillon').onclick = () => { $('#more-list').hidden = true; $('#save').click(); };
    if (!ro) preparerLeScanner();
    $('#rec-notes').oninput = e => { r.notes = e.target.value; touch(); };
    $('#rec-head').addEventListener('change', touch);
    avis();
    const enregistrer = (valider) => {
      if (refuserQuantiteImpossible($$('[data-rq]'))) return false;
      const v = formValues($('#rec-head'));
      r.date = v.date || r.date;
      // Le dépôt où la marchandise entre (brique 94).
      if (v.depotId) r.depotId = v.depotId;
      if (valider) {
        if (!r.lines.some(l => Number(l.qty) > 0)) { toast('Rien n\'est reçu : saisis au moins une quantité reçue, ou supprime cette réception.', true); return false; }
        r.lines = r.lines.filter(l => Number(l.qty) > 0); delete r.auScan; r.lines.forEach(l => { delete l.aLaMain; });
        r.status = 'validée';
        r.number = r.number || C.numeroSuivant(data(), receptionsF(), 'BR', r.date);
        r.validatedTs = Date.now();
      }
      const i = receptionsF().findIndex(x => x.id === r.id);
      if (i >= 0) receptionsF()[i] = deepCopy(r); else receptionsF().push(deepCopy(r));
      save(true);
      dirty = false; clearGuard(garde); compte.oublier(r.id); debutCompte = 0;
      return true;
    };
    const garde = { dirty: () => dirty, save: () => enregistrer(false), what: 'cette réception', discard: () => compte.oublier(r.id) };
    setGuard(garde);
    if (ro) compte.oublier(r.id);
    else compte.relire(r.id).then(g => {
      // La page a changé, on a déjà touché à la réception, ou ses lignes ne sont plus les mêmes : ce qu'on voit reste.
      if (!g || dirty || !$('#rec-garde') || guard() !== garde || !Array.isArray(g.lignes) || g.lignes.map(x => x[0]).join('\n') !== r.lines.map(cleLigne).join('\n')) return;
      const reprendre = () => {
        debutCompte = g.debut; r.auScan = !!g.auScan;
        g.lignes.forEach(([, qty, main], i) => { r.lines[i].qty = qty; if (main) r.lines[i].aLaMain = true; else delete r.lines[i].aLaMain; });
        if (g.notes && !r.notes) { r.notes = g.notes; $('#rec-notes').value = g.notes; }
        touch(); redireLignes(); $('#rec-scan').textContent = texteScan();
        toast('Ton comptage est repris là où tu l\'avais laissé.');
      };
      if (g.base === enregistree) return reprendre();
      // Enregistrée depuis, d'un autre poste : ses quantités restent, et ce comptage-ci se reprend d'un geste. Il s'efface à la première modification.
      const p = $('#rec-garde');
      p.innerHTML = 'Cette réception a été enregistrée depuis ton comptage : ce sont ses quantités que tu vois. <button type="button" class="btn btn-sm" id="rec-reprendre">Reprendre mon comptage</button>';
      p.hidden = false; $('#rec-reprendre').onclick = reprendre;
    });
    if ($('#save')) $('#save').onclick = () => { if (enregistrer(false)) { toast('Réception enregistrée (brouillon) : rien n\'est reçu tant qu\'elle n\'est pas validée.'); render(true); } };
    if ($('#rec-valider')) $('#rec-valider').onclick = async () => {
      // (DIR-6) Plus que ce qui reste commandé : on demande avant de valider (la réception validée entre en stock, et ne se
      // modifie plus). On ne refuse pas : un fournisseur livre parfois plus. Un code-barres dans la case, si (1.390.399).
      if (refuserQuantiteImpossible($$('[data-rq]'))) return;
      // (1.390.422) La marchandise entre au stock à la date de la réception : pas dans un mois déjà clôturé.
      if (closedBlock(formValues($('#rec-head')).date || r.date, 'Cette réception', { changerDate: () => { const c = $('#rec-head .d-txt'); if (c) { c.focus(); c.select(); } } })) return;
      const t = tropRecu();
      if (t.length && !await confirmDialog(`${t.join(' ; ')}. Le surplus entre en stock avec la réception. C'est bien ce que tu as reçu ?`, 'Valider quand même', undefined, { titre: `Plus que ce qui reste ${achatR ? 'facturé' : 'commandé'}` })) return;
      // (1.390.508) Il en manque : on le demande tant qu'on a la marchandise sous les yeux. Attendu plus tard, le manque reste annoncé ; sinon ce qui est là porte tous les frais.
      delete r.soldeLe;
      const manque = routeR ? r.lines.reduce((m, l) => { const x = attendu(l), n = x ? C.round3(x.commandee - x.recue - (Number(l.qty) || 0)) : 0; return n > 0 ? m.concat([{ itemId: l.itemId, label: l.label, unit: l.unit, reste: n, sur: C.round3(x.commandee - x.recue) }]) : m; }, routeR.lignes.filter(x => x.reste > 0 && !r.lines.some(l => l.ligneAchat === x.i)).map(x => ({ ...x, sur: x.reste }))) : [];
      if (manque.length) {
        const dits = manque.slice(0, 3).map(x => `${x.label} : ${pct(C.round3(x.sur - x.reste))} sur ${pct(x.sur)}`).join(' ; ');
        const rep = await choiceDialog(`Il manque ${quoiArrive(manque, 'reste', true)}`, `${dits}${manque.length > 3 ? ` ; et ${pl(manque.length - 3, 'autre')}` : ''}. Le reste arrive plus tard, ou il ne viendra pas (cassé, perdu, oublié) ?`, 'Le reste arrive plus tard', 'Il ne viendra pas', 'Annuler');
        if (!rep) return;
        if (rep === 'b') r.soldeLe = formValues($('#rec-head')).date || r.date;
      }
      if (!enregistrer(true)) return;
      const dit = `Réception ${r.number} validée : ${phraseStockReception(r)}`;
      if (aEtiqueter(r.id)) toastUndo(dit, () => etiqueterLArrivage(r.id), 'Imprimer les étiquettes'); else toast(dit);
      render(true);
    };
    $$('#rec-frise [data-frise]').forEach(b => { b.onclick = () => { const x = $('#' + b.dataset.frise); if (x) x.click(); }; });
    if ($('#rec-etiquettes')) $('#rec-etiquettes').onclick = () => { $('#more-list').hidden = true; etiqueterLArrivage(r.id); };
    if ($('#rec-facturer')) $('#rec-facturer').onclick = () => facturerReceptions(C.receptionsAFacturer(data()).filter(x => x.orderId === r.orderId || x.id === r.id));
    if ($('#more-btn')) $('#more-btn').onclick = () => { $('#more-list').hidden = !$('#more-list').hidden; };
    if ($('#rec-del')) $('#rec-del').onclick = async () => {
      $('#more-list').hidden = true;
      if (auteurAutre('receptions', r.id) !== null) return toast(refusAuteur(auteurAutre('receptions', r.id), 'Cette réception'), true);
      if (!await confirmDialog('Supprimer cette réception en brouillon ?', 'Supprimer', true)) return;
      data().receptions = receptionsF().filter(x => x.id !== r.id); save(true);
      dirty = false; clearGuard(garde); compte.oublier(r.id);
      navigate(cmd ? '#/commandef/' + cmd.id : achatR ? '#/achat/' + achatR.id : '#/commandesf/receptions');
    };
    if ($('#rec-annuler')) $('#rec-annuler').onclick = async () => {
      $('#more-list').hidden = true;
      if (facturee && !achatR) return toast(`La réception ${r.number} est facturée (${(facture && facture.number) || 'facture du fournisseur'}) : supprime ou corrige d'abord la facture.`, true);
      if (closedBlock(r.date, 'Cette réception', { autrement: 'sors la marchandise par un mouvement de stock daté d\'aujourd\'hui (Stock, « + Mouvement »).' })) return;
      if (achatR && soldeClos(achatR)) return;
      if (!await confirmDialog(`Annuler la réception ${r.number} ? Sa marchandise ressort du stock, et ${achatR ? 'elle est de nouveau en route' : 'la commande attend de nouveau ce qu\'elle avait reçu'}.`, 'Annuler la réception', true)) return;
      // (1.390.508) « Il ne viendra pas » se disait de ce qui manquait à cette arrivée : sans elle, toute la facture est de nouveau attendue.
      if (achatR) soldesDeLAchat(achatR).forEach(x => { delete x.soldeLe; });
      r.status = 'annulée'; delete r.soldeLe;
      const i = receptionsF().findIndex(x => x.id === r.id);
      receptionsF()[i] = deepCopy(r); save(true);
      render(true);
    };
  };

  return { commandesf, commandef, reception };
};
