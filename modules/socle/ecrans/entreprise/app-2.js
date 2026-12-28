  // Les articles à commander, en lignes du bon `o` : au dernier prix payé, dans la devise de CE bon, et au taux de son fournisseur
  // (0 % à l'étranger). (1.390.401) Un bon à Shenzhen partait en dinars, transit compris, à 19 % ; et compléter son brouillon en
  // dollars y ajoutait des dinars. Un prix qui demande un taux de change attend, la case vide.
  const lignesDuBon = (rows, o) => rows.map(r => {
    const it = data.catalog.find(c => c.id === r.itemId) || {}, prix = C.prixAchatPropose(data, it, o, company());
    return { label: it.label || r.label, description: '', qty: r.aCommander, unit: it.unit || '',
      unitPrice: prix === null ? '' : prix || 0, vatRate: C.tauxAchatPropose(company(), it, vendeurDe(o)), itemId: r.itemId };
  });
  const bonDesArticles = (rows, supplierId) => {
    const o = { id: C.uid(), type: 'commandeFournisseur', number: '', status: 'brouillon', date: C.today(), dueDate: '',
      supplierId: supplierId || '', reference: '', currency: deviseFournisseur(supplierById(supplierId)), exchangeRate: '', discountRate: 0, notes: '', createdAt: Date.now() };
    return { ...o, lines: lignesDuBon(rows, o) };
  };
  const ouvrirBon = o => { cfReprise = { hash: '#/commandef/new', o }; navigate('#/commandef/new'); };
  // Un article : son bon, chez le fournisseur de son dernier achat (s'il existe encore), pour ce qui manque.
  const ouvrirBonArticle = itemId => {
    const r = [...C.stockAlerts(data), ...C.vontManquer(data)].find(x => x.itemId === itemId && !estNegatif(x) && x.aCommander > 0);
    if (!r) return;
    const f = C.fournisseurDeLArticle(data, itemId);
    ouvrirBon(bonDesArticles([r], f && supplierById(f.supplierId) ? f.supplierId : ''));
  };

  // ---------- Stock (4.0.0) ----------
  // Une alerte de stock négatif : le total (« negatif ») ou un seul dépôt (« negatifDepot », essai « stock » du 14/12/2026).
  // Ni l'une ni l'autre ne se commande : on saisit l'entrée oubliée, ou on transfère depuis le dépôt qui en a.
  const estNegatif = r => !!r && (r.kind === 'negatif' || r.kind === 'negatifDepot');
  const direNegatifDepots = (r, unite) => r.negatifDepots.map(d => `${pct(d.qty)}${unite ? ' ' + h(C.uniteAccordee(d.qty, unite)) : ''} dans <b>${h(d.nom)}</b>`).join(', ');
  // Retirer un mouvement saisi à la main (casse, ajustement, inventaire, transfert), depuis la fiche de l'article ou la page
  // Stock (1.387.60, issue 13, ENTACHATS-9 : il ne se retirait que depuis la fiche). Un transfert (brique 94) : ses deux
  // mouvements partent ensemble, sinon un dépôt garderait ce que l'autre a rendu.
  async function retirerMouvementManuel(id, libelle) {
    const cible = (data.stockAdjustments || []).find(x => x.id === id);
    if (!cible) return;
    if (cible.bonId) return annulerLeBon(cible.bonId, true);
    const paire = cible.transfertId ? (data.stockAdjustments || []).filter(x => x.transfertId === cible.transfertId) : [];
    if (!await confirmDialog(paire.length > 1 ? 'Supprimer ce transfert ? Ses deux mouvements (la sortie et l\'entrée) partent ensemble.' : 'Supprimer ce mouvement saisi à la main ?')) return;
    if (closedBlock(cible.date, 'Ce mouvement de stock')) return;
    const ids = paire.length > 1 ? paire.map(x => x.id) : [id];
    ids.forEach(x => forget('stockAdjustments', x, libelle));
    data.stockAdjustments = data.stockAdjustments.filter(x => !ids.includes(x.id));
    save(true); render();
  }
  // (1.390.363, essai C) Le bon du transfert, à faire voyager avec la marchandise et à faire signer à l'arrivée : après le
  // transfert, ou plus tard depuis ses mouvements. Tout ce qui est parti ensemble tient sur le même bon.
  async function bonDuTransfert(transfertId) {
    let bon = C.bonDeTransfert(data, transfertId);
    if (!bon) return toast('Ce transfert n\'existe plus : il n\'y a pas de bon à imprimer.', true);
    // (1.390.403) Un bon de sortie ne s'imprime sous son numéro qu'une fois au serveur : d'ici là, un autre poste peut le prendre
    // et celui-ci en changer. Sans réseau, le camion part quand même : le papier dit que le numéro viendra.
    if (bon.sortie && !await bonEnregistre(bon.id)) bon = { ...bon, number: '' };
    else if (bon.sortie) bon = C.bonDeTransfert(data, transfertId) || bon;
    const nom = bon.sortie ? `bon-de-sortie-${bon.number || bon.date}.pdf` : `bon-de-transfert-${bon.date}.pdf`;
    try { const f = await bridge.exportPdf(C.bonTransfertHtml(bon, company()), nom); if (f) toast(`${bon.sortie ? 'Bon de sortie' : 'Bon de transfert'} enregistré : ` + f.split(/[\\/]/).pop()); }
    catch (e) { toast(plainError(e), true); }
  }
  const bonEnregistre = async id => {
    const auServeur = () => !!window.Socle.porte('pont').dossier.vu('bonsSortie\u0000' + id);
    if (navigator.onLine === false) await toutEstParti(1);
    // (1.390.420) Le réseau revenu, un premier envoi qui rate laissait le bon trente secondes sur le poste, et son papier sans
    // numéro : imprimer renvoie ce qui attend, quelques secondes, puis imprime.
    for (const fin = Date.now() + 5_000; !auServeur() && navigator.onLine !== false && Date.now() < fin;) {
      save(true);
      await toutEstParti(16);
      if (!auServeur()) await new Promise(r => setTimeout(r, 400));
    }
    return auServeur();
  };
  // Le numéro du bon d'où vient un mouvement, à la place de la référence qu'un transfert n'a pas.
  const refMouvement = m => m.ref || (id => (id && ((data.bonsSortie || []).find(b => b.id === id) || {}).number) || '')((m.source === 'transfert' && (data.stockAdjustments || []).find(a => a.id === m.id) || {}).bonId);
  // Annuler un bon (1.390.403) : la marchandise revient d'où elle était partie, le numéro reste. `parLigne` : demandé en voulant
  // retirer un de ses mouvements, qui ne part pas seul.
  async function annulerLeBon(id, parLigne) {
    const x = C.annulationDuBon(data, id), titre = x.bon && `Annuler le bon ${x.bon.number}`;
    if (!x.bon) return toast(x.erreur, true);
    if (x.erreur) {
      if (!x.decharger) return confirmDialog(x.erreur, 'J\'ai compris', false, { titre, annuler: 'Fermer' });
      if (await confirmDialog(x.erreur, 'Décharger…', false, { titre, annuler: 'Fermer' })) transfertForm(x.decharger.itemId, () => render(true), { de: x.bon.vers, vers: x.bon.de, qty: x.decharger.qty });
      return;
    }
    if (closedBlock(x.bon.date, 'Ce bon de sortie')) return;
    if (!await confirmDialog(`${parLigne ? `Ce mouvement vient du bon ${x.bon.number} : il ne se retire pas seul. ` : ''}Toute la marchandise du bon revient dans « ${C.nomDepot(data, x.bon.de)} ». Le numéro reste, marqué « annulé ».`, 'Annuler le bon', true, { titre: `${titre} ?`, annuler: 'Garder le bon' })) return;
    const y = C.annulationDuBon(data, id); // la question a pu rester ouverte pendant qu'un autre poste vendait
    if (y.erreur) return toast(y.erreur, true);
    y.retirer.forEach(m => forget('stockAdjustments', m, `Bon de sortie ${y.bon.number}`));
    data.stockAdjustments = data.stockAdjustments.filter(a => !y.retirer.includes(a.id));
    data.bonsSortie = data.bonsSortie.map(b => (b.id === id ? { ...b, status: 'annulé', annuleLe: C.today() } : b));
    save(true); render(true); toast(`Bon ${y.bon.number} annulé : la marchandise est revenue dans « ${C.nomDepot(data, y.bon.de)} ».`);
  }
  const stockState = { tab: 'etat', q: '', only: '', counts: {}, countDate: C.today(), year: C.today().slice(0, 4), moves: { page: 1 }, bons: { page: 1 }, etat: { page: 1 }, inv: { page: 1 }, alertes: { page: 1 },
    ser: { q: '', status: '', page: 1 } };
  let demandeEtatStock = null;
  const STOCK_TABS = [['etat', 'État du stock'], ['mouvements', 'Mouvements'], ['series', 'Numéros de série'], ['inventaire', 'Inventaire'], ['alertes', 'Alertes']];

  // Transférer d'un dépôt à l'autre (brique 94) : deux mouvements, sans coût ; ce que le dépôt n'a pas se refuse.
  // (1.388.29, ENTACHATS-9) La fiche de l'article ET la tête de Stock ouvrent la MÊME fenêtre ; depuis Stock, l'article se
  // choisit en tête. Deux fenêtres recopiées divergeraient au premier ajustement.
  function transfertForm(itemId, done, pre) {
    const deps = C.depotsDe(data);
    if (deps.length < 2) return toast('Un transfert demande deux dépôts : ajoute le second par « Dépôts… ».', true);
    const items = C.trackedItems(data);
    const fixe = itemId ? (data.catalog || []).find(c => c.id === itemId) || null : null;
    if (!fixe && !items.length) return toast('Aucun article n\'est suivi en stock : il n\'y a rien à transférer.', true);
    const opts = sel => deps.map(d => `<option value="${h(d.id)}" ${d.id === sel ? 'selected' : ''}>${h(d.nom)}</option>`).join('');
    // (1.390.356, essai C) Depuis Stock, un transfert porte PLUSIEURS articles (le réassort d'un magasin) : une ligne par
    // article, chacune avec ce que le dépôt de départ en a. Depuis la fiche d'un article ou une alerte, il reste sur lui.
    const choix = articlesDuStock(items);
    const ligneHtml = i => `<div class="tr-ligne" data-ligne="${i}"><div class="field obligatoire">${i ? '' : lbl('Article', 'stk.adjustItem')}${combo({ name: `item${i}`, value: '', items: choix, placeholder: '— Choisir un article —', search: 'Rechercher un article…' })}</div>
        <label class="field">${i ? '' : 'Quantité'}<input type="text" inputmode="decimal" data-montant autocomplete="off" name="qty${i}" class="num" aria-label="Quantité, ligne ${i + 1}"></label>
        <small class="muted trf-dispo" data-dispo="${i}"></small>${i ? `<button type="button" class="btn btn-sm btn-ghost" data-retirer="${i}" aria-label="Retirer la ligne ${i + 1}" title="Retirer cette ligne">×</button>` : ''}</div>`;
    let nLignes = 1;
    modal(`<h2>${fixe ? `Transférer « ${h(fixe.label)} »` : 'Transférer de la marchandise'}</h2>
      <form id="tr-form" class="grid-2" onsubmit="return false">
        <label class="field">De<select name="de">${opts((pre && pre.de) || deps[0].id)}</select></label>
        <label class="field">Vers<select name="vers">${opts((pre && pre.vers) || deps[1].id)}</select></label>
        ${fixe ? `<label class="field">Quantité${fixe.unit ? ` (${h(C.uniteDite(fixe.unit))})` : ''}<input type="text" inputmode="decimal" data-montant autocomplete="off" name="qty" class="num" value="${pre && pre.qty ? h(frChiffre(pre.qty)) : ''}"></label>` : ''}
        ${dateFieldHtml('Date', 'date', C.today())}
        ${fixe ? '<p class="span-2 small muted" id="tr-dispo" style="margin:0"></p>' : `<div class="span-2" id="tr-lignes">${ligneHtml(0)}</div>
        <div class="span-2 inline"><button type="button" class="btn btn-sm" id="tr-plus">+ Un autre article</button>${boutonScanner('tr-scanner', 'btn-sm doigt-seul')}</div>`}
        <label class="field span-2">Note (optionnel)<input type="text" name="note" placeholder="Réassort du magasin"></label>
        <div class="span-2 grid-2" id="tr-camion" hidden>
          <label class="field obligatoire">${lbl('Plaque du véhicule', 'dep.bon')}<input type="text" name="plaque" autocomplete="off" placeholder="123 TU 4567"></label>
          <label class="field">Chauffeur (facultatif)<input type="text" name="chauffeur" autocomplete="off"></label>
        </div>
      </form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="tr-ok">Transférer</button></div>`,
    (root, fermer) => {
      const listes = new Map(), lier = i => listes.set(i, bindCombo($(`[data-combo=item${i}]`, root), { items: choix, placeholder: '— Choisir un article —' }));
      if (!fixe) lier(0);
      // Ce que le dépôt de départ a, lu avant de taper (essai « stock », 14/12/2026) : on ne découvrait le manque qu'au refus.
      const qteDe = (art, v) => (C.stockParDepot(data, art.id, v.date || C.today()).find(x => x.depotId === v.de) || { qty: 0 }).qty;
      const dit = (art, v) => { const q = qteDe(art, v); return `${h(C.nomDepot(data, v.de))} en a <b>${pct(q)}${art.unit ? ' ' + h(C.uniteAccordee(q, art.unit)) : ''}</b> le ${C.fmtDate(v.date || C.today())}.`; };
      const presentes = () => $$('[data-ligne]', root).map(el => Number(el.dataset.ligne));
      const dispo = () => {
        const v = formValues($('#tr-form', root));
        if (fixe) { const el = $('#tr-dispo', root); if (el) el.innerHTML = dit(fixe, v); return; }
        for (const i of presentes()) {
          const el = $(`[data-dispo="${i}"]`, root), art = (data.catalog || []).find(c => c.id === v[`item${i}`]);
          if (el) el.innerHTML = art ? dit(art, v) : i ? '' : 'Choisis l\'article : son stock dans le dépôt de départ s\'affiche ici.';
        }
      };
      $('#tr-form', root).addEventListener('change', dispo);
      $('#tr-form', root).addEventListener('input', dispo);
      // (1.390.403) Vers un véhicule, le transfert fait un bon de sortie : sa plaque, et qui conduit, proposés d'après son dépôt.
      const camion = () => {
        const versId = $('[name=vers]', root).value, dep = deps.find(d => d.id === versId) || {}, oui = C.estVehicule(data, versId);
        $('#tr-camion', root).hidden = !oui;
        $('[name=plaque]', root).value = oui ? dep.plaque || '' : '';
        $('[name=chauffeur]', root).value = oui ? dep.chauffeur || '' : '';
      };
      $('[name=vers]', root).addEventListener('change', camion);
      camion();
      // Une ligne ajoutée par erreur se retire (la première reste) ; les lignes se lisent d'après ce qui est à l'écran.
      $('#tr-form', root).addEventListener('click', e => {
        const b = e.target && e.target.closest && e.target.closest('[data-retirer]');
        if (b) { const l = b.closest('[data-ligne]'); if (l) l.remove(); }
      });
      if ($('#tr-plus', root)) $('#tr-plus', root).onclick = () => {
        $('#tr-lignes', root).insertAdjacentHTML('beforeend', ligneHtml(nLignes));
        lier(nLignes);
        nLignes++;
        const champ = $(`[data-combo=item${nLignes - 1}] input`, root);
        if (champ) champ.focus();
      };
      dispo();
      // (1.390.400 ; docs/scannette.md) Scanner choisit l'article ; le rescanner en ajoute un sur sa ligne.
      const pourLui = code => {
        const lu = scanDuStock(code);
        if (!lu || !fixe || lu.article.id === fixe.id) return lu;
        return toast(`Ce transfert est celui de « ${fixe.label} » : « ${lu.article.label} » se transfère depuis Stock.`, true);
      };
      const de = n => $(`[name=item${n}]`, root).value;
      const ligneSansArticle = () => { const i = presentes().find(n => !de(n)); if (i !== undefined) return i; $('#tr-plus', root).onclick(); return nLignes - 1; };
      const parScan = code => {
        const lu = pourLui(code);
        if (!lu) return;
        let i = fixe ? '' : presentes().find(n => de(n) === lu.article.id), tapee = false;
        if (i === undefined) {
          i = ligneSansArticle();
          tapee = !!$(`[name=qty${i}]`, root).value.trim(); // la quantité tapée avant de scanner est la bonne
          listes.get(i).setValue(lu.article.id, true);
        }
        if (!tapee) unDePlus($(`[name=qty${i}]`, root), lu.qty);
        dispo();
      };
      ecouterLaDouchette($('#tr-form', root), parScan, null, true);
      if ($('#tr-scanner', root)) $('#tr-scanner', root).onclick = () => scannerUnCode('Transfert', '', 'L\'article s\'ajoute au transfert, avec une unité.',
        { focus: () => (fixe ? $('[name=qty]', root).focus() : $(`[data-combo=item${ligneSansArticle()}] .combo-btn`, root).click()) }, parScan, pourLui);
      $('#tr-ok', root).onclick = () => {
        const v = formValues($('#tr-form', root));
        const lignes = fixe ? [{ i: 0, itemId: fixe.id, qty: v.qty }]
          : presentes().map(i => ({ i, itemId: v[`item${i}`], qty: v[`qty${i}`] })).filter(l => l.itemId || String(l.qty || '').trim());
        if (!lignes.length || !lignes[0].itemId) return refus($(`[name=${fixe ? 'qty' : 'item0'}]`, root), 'Choisis l\'article à transférer.');
        const sansArticle = lignes.find(l => !l.itemId);
        if (sansArticle) return refus($(`[name=item${sansArticle.i}]`, root), `Ligne ${sansArticle.i + 1} : choisis l'article, ou vide sa quantité.`);
        const vus = new Set();
        const double = lignes.find(l => vus.has(l.itemId) || !vus.add(l.itemId));
        if (double) return refus($(`[name=item${double.i}]`, root), `« ${((data.catalog || []).find(c => c.id === double.itemId) || {}).label || 'Cet article'} » est déjà sur une autre ligne : additionne les quantités sur une seule.`);
        // Tout se vérifie AVANT d'écrire : une ligne refusée n'en laisse passer aucune (pas de transfert à moitié fait).
        const note = String(v.note || '').trim(), date = v.date || C.today(), createdAt = Date.now();
        if (closedBlock(date, 'Ce transfert', { changerDate: () => { const x = $('#tr-form .d-txt', root); if (x) { x.focus(); x.select(); } } })) return;
        const enCamion = C.estVehicule(data, v.vers), plaque = String(v.plaque || '').trim();
        const faits = [];
        for (const l of lignes) {
          const r = C.transfertStock(data, { id: C.uid(), itemId: l.itemId, de: v.de, vers: v.vers, qty: l.qty, date, note, createdAt });
          const art = (data.catalog || []).find(c => c.id === l.itemId) || {};
          if (r.erreur) return refus($(`[name=${fixe ? 'qty' : 'qty' + l.i}]`, root), lignes.length > 1 ? `${art.label || `Ligne ${l.i + 1}`} : ${r.erreur}` : r.erreur);
          faits.push({ r, art });
        }
        if (enCamion && !plaque) return refus($('[name=plaque]', root), 'Écris la plaque du véhicule : elle s\'imprime sur le bon de sortie.');
        data.stockAdjustments = data.stockAdjustments || [];
        faits.forEach(f => f.r.ajustements.forEach(a => data.stockAdjustments.push(a)));
        let bon = null;
        if (enCamion) {
          bon = C.bonDeSortie(data, { id: C.uid(), date, de: v.de, vers: v.vers, plaque, chauffeur: v.chauffeur, note, createdAt, ajustements: faits.flatMap(f => f.r.ajustements) });
          data.bonsSortie = [...(data.bonsSortie || []), bon];
          // Le véhicule se souvient de son dernier chauffeur, et de sa plaque si sa fiche n'en avait pas.
          data.depots = data.depots.map(d => (d.id === v.vers ? { ...d, plaque: d.plaque || bon.plaque, chauffeur: bon.chauffeur } : d));
        }
        // (essai « stock ») Le message nomme l'article et l'unité, et élide (« d'Entrepôt », pas « de Entrepôt »).
        const quoi = faits.length > 1 ? `${faits.length} articles` : (({ r, art }) => { const qte = r.ajustements[1].qty; return `${art.label || 'l\'article'}, ${pct(qte)}${art.unit ? ' ' + C.uniteAccordee(qte, art.unit) : ''}`; })(faits[0]);
        save(true); fermer(); toastUndo(`${bon ? `Bon de sortie ${bon.number} enregistré` : 'Transfert enregistré'} : ${quoi}, ${deNom(C.nomDepot(data, v.de))} vers ${C.nomDepot(data, v.vers)}.`, () => bonDuTransfert(faits[0].r.ajustements[0].transfertId), 'Bon à imprimer');
        if (done) done();
      };
    });
  }
  function adjustForm(itemId, done) {
    const items = C.trackedItems(data);
    if (!items.length) return toast('Aucun article n\'est suivi en stock. Coche « Suivi en stock » sur un article du catalogue.', true);
    const a = { id: C.uid(), date: C.today(), itemId: itemId || items[0].id, qty: 0, unitCost: '', source: 'casse', reference: '', note: '', createdAt: Date.now() };
    // (1.390.184) Sans le droit de valider les inventaires, on enregistre ce qui SORT sans pièce (la casse, la matière
    // utilisée) ; une entrée ou une correction passe par un inventaire, que valide qui en a le droit (le serveur le tient aussi).
    const valideInv = bridge.droitsDossier().validerInventaire !== false;
    const naturesPermises = valideInv ? ['casse', 'consommation', 'inventaire', 'ajustement'] : ['casse', 'consommation'];
    const cur = company().currency;
    modal(`<h2>Mouvement de stock</h2>
      <p class="small muted">Ce qui n'a ni facture ni achat : la matière utilisée sur un chantier, la casse, la perte, un cadeau, une correction d'inventaire. Les entrées d'achat et les sorties de vente remontent toutes seules — ne les saisis pas ici.</p>
      ${valideInv ? '' : '<p class="small" id="adj-role">Ton rôle enregistre la casse et la matière utilisée. Une entrée ou une correction du stock passe par un inventaire (Stock › Inventaire), que valide le propriétaire, un administrateur ou la comptabilité interne.</p>'}
      <form id="adf" class="grid-2">
        ${dateFieldHtml(lbl('Date', 'stk.adjustDate'), 'date', a.date, { obligatoire: true })}
        <div class="field obligatoire">${lbl('Article', 'stk.adjustItem')}
          <span class="champ-scan">${combo({ name: 'itemId', value: a.itemId, items: articlesDuStock(items), placeholder: '— Choisir un article —', search: 'Rechercher un article…' })}${boutonScanCase('adj-scan')}</span>
        </div>
        <label class="field">${lbl('Nature', 'stk.moveKind')}<select name="source">${C.MOVE_SOURCES.filter(([k]) => naturesPermises.includes(k)).map(([v, l]) => `<option value="${v}" ${a.source === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${field(`<span class="fl"><span id="adj-qlbl">Quantité sortie</span> ${info('stk.adjustQty')}</span>`, 'qty', '', 'number', 'step="0.01" class="num" placeholder="ex. 10"')}
        ${voitCouts() ? field(lbl(`Coût unitaire (${h(C.normCurrency(company().currency))}, optionnel)`, 'stk.adjustCost'), 'unitCost', '', 'number', 'step="0.001" min="0" class="num" placeholder="laisse vide : coût moyen"') : '<input type="hidden" name="unitCost" value="">'}
        ${field(lbl('Référence', 'stk.adjustRef'), 'reference', '', 'text', '')}
        ${/* (1.263.0) La matière utilisée sur un chantier compte dans sa marge : on dit pour quelle affaire. */''}
        <label class="field span-2" id="adj-aff">${lbl('Pour l\'affaire (matière utilisée)', 'stk.adjustProject')}<small class="mu" id="adj-aff-dit"></small><select name="projectId"><option value="">Aucune affaire</option>${(data.projects || []).filter(x => x.status === 'en cours').map(x => `<option value="${h(x.id)}">${h(x.name)}</option>`).join('')}</select></label>
        <label class="field span-2">${lbl('Note', 'stk.adjustNote')}<input type="text" name="note" placeholder="Ce qui s'est passé, en une phrase"></label>
        <div class="span-2 annonce-stable" id="adj-hint"></div>
      </form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        const choisi = bindCombo($('[data-combo=itemId]', root), { items: articlesDuStock(items), placeholder: '— Choisir un article —' });
        // Le libellé et l'invite suivent la nature : une casse ou de la matière utilisée se saisit en
        // quantité SORTIE, positive, et `C.qteMouvement` la signe ; seuls l'inventaire et l'ajustement
        // restent signés. Le libellé change EN PLACE (même ligne, même largeur) : rien ne descend.
        const avecUnite = (n, u) => pct(n) + (u ? ' ' + h(C.uniteAccordee(n, u)) : '');
        const hint = () => {
          const v = formValues($('#adf', root));
          const sortie = C.SOURCES_SORTIE.includes(v.source);
          $('#adj-qlbl', root).textContent = sortie ? 'Quantité sortie' : 'Quantité (+ entre, − sort)';
          $('[name=projectId]', root).disabled = v.source !== 'consommation';
          $('#adj-aff-dit', root).textContent = v.source === 'consommation' ? 'Sa valeur, au coût moyen, compte dans la marge de l\'affaire.' : 'Seule la « Matière utilisée » va à une affaire : une casse ou un inventaire ne se consomme pas sur un chantier.';
          $('[name=qty]', root).placeholder = sortie ? 'ex. 10' : 'ex. -2 ou 3';
          const s = C.stockOf(data, v.itemId);
          const q = C.qteMouvement(v.source, v.qty);
          const after = C.round3(s.qty + q);
          $('#adj-hint', root).innerHTML = `<span class="small ${after < 0 ? 'warn-text' : 'muted'}">`
            + `Stock actuel : <b>${avecUnite(s.qty, s.unit)}</b> au coût moyen de ${C.money(s.cmp, cur)}. `
            + (q ? `${q < 0 ? (Math.abs(q) < 2 ? 'Sort' : 'Sortent') : (Math.abs(q) < 2 ? 'Entre' : 'Entrent')} ${avecUnite(Math.abs(q), s.unit)} : il en restera <b>${avecUnite(after, s.unit)}</b>.`
              : (sortie ? 'Tape la quantité qui quitte le stock : elle sera retirée.' : 'Une quantité négative sort de la marchandise, une positive en fait rentrer.'))
            + (after < 0 ? ' Un stock négatif veut dire qu\'une entrée manque quelque part.' : '') + '</span>';
        };
        $('#adf', root).oninput = $('#adf', root).onchange = hint; hint();
        // (1.390.400 ; docs/scannette.md) Scanner choisit l'article ; le rescanner en compte un de plus. Une quantité tapée avant de scanner reste :
        // seule celle que les scans ont écrite repart de un quand l'article change.
        let ecrite = '';
        const parScan = code => {
          const lu = scanDuStock(code), champ = $('[name=qty]', root);
          if (!lu) return;
          const autre = $('[name=itemId]', root).value !== lu.article.id, tapee = autre && !!champ.value.trim() && champ.value !== ecrite;
          if (autre) { choisi.setValue(lu.article.id, true); if (!tapee) champ.value = ''; }
          if (!tapee) { unDePlus(champ, lu.qty); ecrite = champ.value; }
          hint();
        };
        ecouterLaDouchette($('#adf', root), parScan, null, true);
        $('#adj-scan', root).onclick = () => scannerUnCode('Mouvement de stock', '', 'L\'article se choisit, avec une unité.', { focus: () => $('.combo-btn', root).click() }, parScan, scanDuStock);
        $('#ok', root).onclick = async () => {
          if (enLecture('stockAdjustments')) return refus($('[name=itemId]', root), refusLecture('stockAdjustments'));
          const v = formValues($('#adf', root));
          if (!v.itemId) return refus($('[name=itemId]', root), 'Choisis un article.');
          if (!naturesPermises.includes(v.source)) return refus($('[name=source]', root), 'Ton rôle enregistre la casse et la matière utilisée : une entrée ou une correction passe par un inventaire, validé par qui en a le droit.');
          const qte = C.qteMouvement(v.source, v.qty);
          if (!qte) { refus($('[name=qty]', root), 'La quantité ne peut pas être zéro.'); return; }
          if (!v.date) return refus($('[name=date]', root), 'Date invalide.');
          // (1.379.2, issue 13, ENTACHATS-8) Une sortie plus grosse que le stock se demande d'abord (une casse de 100 pour 30
          // en stock passait d'un clic, puis la fiche accusait « un achat oublié ») ; et un ajustement dit pourquoi.
          if (v.source === 'ajustement' && !String(v.note || '').trim()) return refus($('[name=note]', root), 'Un ajustement change la valeur du stock sans pièce : écris en une phrase ce qui s\'est passé.');
          const avantMv = C.stockOf(data, v.itemId);
          if (qte < 0 && avantMv.qty >= 0 && C.round3(avantMv.qty + qte) < 0
            && !await confirmDialog(`Tu n'en as que ${avecUnite(avantMv.qty, avantMv.unit)} en stock, et tu en sors ${avecUnite(Math.abs(qte), avantMv.unit)} : le stock passerait à ${avecUnite(C.round3(avantMv.qty + qte), avantMv.unit)}. Vérifie la quantité. Si elle est juste, c'est qu'une entrée (un achat) n'a pas été saisie.`,
              'Enregistrer quand même', false, { titre: 'Plus que ce qu\'il y a en stock' })) return;
          if (closedBlock(v.date, 'Ce mouvement de stock')) return;
          if (licenceBlock('Créer un mouvement de stock', 'stock')) return;
          const mv = { ...a, ...v, qty: qte, unitCost: v.unitCost === '' ? '' : Number(v.unitCost) };
          // Seule la matière utilisée va à une affaire : une casse ou un inventaire ne se consomme pas sur un chantier.
          if (v.source !== 'consommation' || !v.projectId) delete mv.projectId;
          data.stockAdjustments.push(mv);
          save(true); close(); if (done) done();
        };
      });
  }

  // ---------- la caisse (son écran : modules/caisse/ecrans/entreprise/caisse.js, chargé à sa première ouverture) ----------
  // Ce qui reste ici : l'onglet et le ticket en cours (la palette choisit un onglet avant que l'écran soit là).
  const caisseState = { tab: 'vendre', panier: [], mode: 'especes', recu: '', verses: [], clientId: '', q: '', jour: '', dernierId: null };
  const CAISSE_TABS = [['vendre', 'Vendre'], ['tickets', 'Tickets et bilan du jour'], ['chiffres', 'Chiffres du comptoir']];
  // (plateforme) 1.94.0 — les questions du cabinet, relues par le point de contact : elles entrent dans les données, et
  // l'Accueil (« À faire ») et la Comptabilité se redessinent ; jamais pendant une saisie (une fenêtre, une case active).
  window.addEventListener('skanfact-questions', e => {
    data.questionsCabinet = Array.isArray(e.detail) ? e.detail : [];
    if (!uneCaseAttend() && /^(#\/(dashboard|compta)([?].*)?)?$/.test(location.hash)) render();
  });
  const uneCaseAttend = () => !!$('#modal-root .modal') || !!(document.activeElement && document.activeElement.matches('input, textarea, select'));
  // (1.390.399) Un mouvement changé après le comptage de son tiroir : ce que le serveur en a repris est entré dans les données.
  window.addEventListener('skanfact-mouvements-suivis', () => {
    toast('Ce tiroir avait déjà été compté : ce qu\'on y a compté reste, et l\'écart de ce comptage est corrigé d\'autant.');
    if (!uneCaseAttend() && /^(#\/(dashboard|tresorerie)([/?].*)?)?$/.test(location.hash)) render(true);
  });
  // (audit #30, ROB-3) Ce qu'un autre poste a fait depuis l'ouverture (le point de contact le relit avec les questions) : la page
  // ne le montrait pas, et les listes et les totaux restaient faux jusqu'au rechargement. On le dit, avec le geste qui met à jour.
  // (1.390.110, revue du 30/11, ROB-3) Le bandeau RESTE tant que la page n'est pas remise à jour : il se repose après chaque
  // changement de page (il disparaissait au premier clic), et un client fait ailleurs se compte aussi (on le recréait).
  let ailleursVu = null;
  const poserAilleurs = () => { if (ailleursVu) window.dispatchEvent(new CustomEvent('skanfact-ailleurs', { detail: ailleursVu })); };
  window.addEventListener('hashchange', () => { if (ailleursVu) setTimeout(poserAilleurs, 60); });
  window.addEventListener('skanfact-ailleurs', e => {
    const d = e.detail || {}, v = $('#view');
    if (d.n > 0) ailleursVu = d;
    if (!v || !(d.n > 0)) return;
    const morceaux = [d.documents > 0 ? `${pl(d.documents, 'pièce')} faite${sPl(d.documents)} ou changée${sPl(d.documents)}` : '', d.clients > 0 ? `${pl(d.clients, 'fiche client', 'fiches clients')}` : '',
      d.articles > 0 ? `${pl(d.articles, 'article')} du catalogue` : ''].filter(Boolean);
    const quoi = morceaux.length ? `${morceaux.length > 2 ? `${morceaux[0]}, ${morceaux[1]}` : morceaux[0]}${morceaux.length > 1 ? ` et ${morceaux[morceaux.length - 1]}` : ''} sur un autre poste` : `${d.n > 1 ? 'Des changements faits' : 'Un changement fait'} sur un autre poste`;
    const phrase = `<b>${h(quoi)} depuis ton ouverture.</b> Cette page ne ${d.n > 1 ? 'les' : 'le'} montre pas encore : ses listes et ses totaux datent de ton ouverture.`;
    // (Revue du 23/12/2026, UE10) Posé, il se refait à chaque relecture : il gardait la phrase du premier changement (« 1 pièce »)
    // pendant que l'autre poste en faisait dix.
    if ($('#maj-ailleurs')) { const s = $('#maj-ailleurs > span'), neuf = document.createElement('span'); neuf.innerHTML = phrase; if (s.innerHTML !== neuf.innerHTML) s.innerHTML = phrase; return; }
    v.insertAdjacentHTML('afterbegin', `<div class="banner info" id="maj-ailleurs" role="status"><span>${phrase}</span><button type="button" class="btn" id="maj-ailleurs-ok">Mettre à jour</button></div>`);
    $('#maj-ailleurs-ok').onclick = () => window.SkanEcrans.recharger();
  });
  // (1.390.388, Y18) Un rôle retiré pendant que la page est ouverte (modules/socle/pont/entreprise.js) : elle se vide tout de
  // suite de ce qu'elle montrait, dit pourquoi, et se relit avec les droits du jour. Le refus seul laissait la page d'avant,
  // ses listes et ses PDF, jusqu'au rechargement ; et la case refusée gardait un chiffre que personne n'avait enregistré.
  // (1.390.391) Mais une saisie que les droits du jour permettent encore ne se jette pas : la page la laisse finir et
  // enregistrer, le dit, et se relit dès que rien n'est en cours. Une écriture refusée, elle, n'attend pas.
  const DROITS_CHANGES = 'skanfact.droits_changes';
  const travailPermis = d => {
    const page = routeOf(currentHash), parties = PARTIES_DES_PAGES[page] || [], p = PARTIE_DU_TRAVAIL[page] || parties[0];
    if (page === 'caisse' && d.caisse) return true;
    return !parties.some(x => (d.cachees || []).includes(x)) && (!p || d.tout !== false || (d.ecrivables || []).includes(p));
  };
  const relireSelonLesDroits = (perdue, sorti) => {
    bridge.setDirty(false);
    $('#modal-root').innerHTML = ''; $('#nav').hidden = true;
    $('#view').innerHTML = `<div class="banner" role="alert"><span><b>${sorti ? 'Tu n\'as plus accès à cette entreprise.' : 'Tes droits dans cette entreprise ont changé.'}</b> La page se met à jour.</span></div>`;
    try { if (!sorti) sessionStorage.setItem(DROITS_CHANGES, perdue ? 'perdue' : 'rien'); } catch (_) { /* la page se relit sans le redire */ }
    if (sorti) location.replace('/'); else location.reload();
  };
  window.addEventListener('skanfact-droits', e => {
    const { sorti, droits, refusee } = e.detail || {};
    const enCours = !!(guard && guard.dirty()) || [...fenetresGardees.values()].some(g => g());
    if (sorti || refusee || !enCours || !droits || !travailPermis(droits)) {
      reportDirty(); // une pièce neuve gardée sur cet appareil se retrouvera : elle n'est pas perdue
      relireSelonLesDroits(!!refusee || dirtyReported === true, !!sorti);
      return;
    }
    e.preventDefault();
    if ($('#droits-a-jour')) return;
    $('#view').insertAdjacentHTML('afterbegin', '<div class="banner info" id="droits-a-jour" role="status"><span><b>Tes droits dans cette entreprise ont changé.</b> Enregistre ce que tu as commencé, puis mets la page à jour : elle montrera ce que ton rôle permet.</span><button type="button" class="btn">Mettre à jour</button></div>');
    // Le pont rappelle cette même question, l'envoi fini.
    $('#droits-a-jour button').onclick = async () => { if (await leaveOk()) window.dispatchEvent(new CustomEvent('skanfact-droits-revoir')); };
  });
  const direDroitsChanges = () => {
    let vu = null;
    try { vu = sessionStorage.getItem(DROITS_CHANGES); sessionStorage.removeItem(DROITS_CHANGES); } catch (_) { /* rien à redire */ }
    if (!vu) return;
    $('#view').insertAdjacentHTML('afterbegin', `<div class="banner info" id="droits-changes" role="status"><span><b>Tes droits dans cette entreprise ont changé.</b> La page montre maintenant ce que ton rôle permet${vu === 'perdue' ? ' ; une saisie pas encore enregistrée n\'a pas été gardée' : ''}.</span><button type="button" class="btn">Compris</button></div>`);
    $('#droits-changes button').onclick = () => $('#droits-changes').remove();
  };
  // (1.390.392 ; docs/caisse.md, « La facture d'un ticket ») La fenêtre qui fait la facture d'un ticket, et celle qui la montre : la même
  // au comptoir, au bureau et au téléphone, chargée au premier geste avec sa feuille. `geste` : « ouvrir » (un ticket), « montrer »,
  // « imprimer » ou « enPdf » (sa facture).
  let fenetreFactureTicket = null;
  async function factureDeTicket(geste, piece, opts) {
    const [script, feuille] = await Promise.all([window.SkanFactureTicket ? true : chargerScript('facture-ticket.js'), chargerFeuille('../plateforme/facture-ticket.css', '../plateforme/telephone.css')]);
    if (!script || !window.SkanFactureTicket || !feuille) { direPasCharge('Le réseau manque, et cette fenêtre n\'est pas encore sur ce poste : réessaie dès qu\'il revient.'); return null; }
    fenetreFactureTicket = fenetreFactureTicket || window.SkanFactureTicket({ C, company, bridge, toast, plainError, modal, h, $, $$, refus, info, navigate, combo, bindCombo, clientItems, donnees: () => data, rafraichir: () => render(true) });
    return fenetreFactureTicket[geste](piece, opts);
  }
  // (1.390.400, Skander ; docs/scannette.md) La fiche compacte de la scannette : ce que porte un code scanné hors d'une pièce, d'un comptage et de la
  // caisse. Chargée au premier scan, avec sa feuille ; les gestes qu'elle propose sont ceux des pages.
  let scannette = null, scannerDuTelephone = null;
  async function laScannette() {
    const [script, feuille] = await Promise.all([window.SkanScannette ? true : chargerScript('scannette.js'), chargerFeuille('../plateforme/scannette.css', '../plateforme/telephone.css')]);
    if (!script || !window.SkanScannette || !feuille) { direPasCharge('Le réseau manque, et la fiche de la scannette n\'est pas encore sur ce poste : réessaie dès qu\'il revient.'); return null; }
    const redire = it => { render(true); if (it) scannette.article(it); };
    // La page demandée est déjà celle qu'on voit : le scanner du téléphone se ferme, sinon toucher le bouton ne faisait rien.
    const aller = (cible, redessiner) => { if (location.hash !== cible) return navigate(cible); if (scannerDuTelephone) scannerDuTelephone.fermer(); if (redessiner) render(true); };
    scannette = scannette || window.SkanScannette({
      C, company, bridge, toast, modal, lbl, h, $, $$, refus, paginate, pagerBar, bindPager, navigate: aller, combo, bindCombo, pct, uniteHtml, pl, lfIc, pastilleClient, peutEcrireDossier, peutChoisirSeries, motsCatalogue, etatGarantie, donnees: () => data,
      lisible: pageLisible, stockDit, basDit, livreEn,
      telephone: () => (scannerDuTelephone && scannerDuTelephone.surLaFiche() ? scannerDuTelephone : null),
      fiche: it => catalogForm(it, () => render(true)),
      creer: neuf => catalogForm(null, redire, { code: neuf, titre: motsCatalogue().nouveau }),
      donner: (it, neuf) => { it.code = neuf; save(true); render(true); toastUndo(`« ${it.label} » porte maintenant le code ${neuf}.`, () => { it.code = ''; save(true); render(true); }); },
      remettre: it => { desarchiverArticle(it); scannette.article(it); },
      mouvement: id => adjustForm(id, () => render(true)),
      numero: serie => serialForm(serie, () => render(true)),
      commander: (it, combien) => { const f = C.fournisseurDeLArticle(data, it.id); ouvrirBon(bonDesArticles([{ itemId: it.id, label: it.label, aCommander: combien || 1 }], f && supplierById(f.supplierId) ? f.supplierId : '')); },
      // Un caissier ne lit pas les pièces : son ticket s'ouvre au jour où il s'est fait, sur sa caisse.
      ticket: t => { if (!pageCachee('doc')) return aller(`#/doc/${t.id}`); Object.assign(caisseState, { tab: 'tickets', jour: t.date }); aller('#/caisse', true); },
    });
    return scannette;
  }
  const montrerLeCode = code => laScannette().then(s => { if (s) s.lire(code); });
  // (1.390.409) Les étiquettes d'un arrivage : depuis sa réception ou son achat ; sans pièce, depuis Stock, l'arrivage se choisit.
  const etiqueterLArrivage = docId => laScannette().then(s => { if (s) { if (docId) s.etiquettesDe(docId); else s.choisirUnArrivage(); } });
  // (1.390.400, dessin validé par Skander le 24/12/2026 ; docs/scannette.md, « Au téléphone ») L'appareil photo à la place de la douchette. Sans `mode` :
  // la fiche de ce qu'on montre. Avec : ce que la page ouverte fait d'un code (une pièce, une réception, un inventaire). L'écran arrive au premier geste.
  // `preparer` : le programme de lecture arrive aussi. Venu à moitié, il s'en va, et le geste suivant le redemande.
  const leLecteur = () => (window.SkanCodes ? Promise.resolve(true) : chargerScript('../plateforme/lire-codes.js')).then(ok => (ok && window.SkanCodes ? window.SkanCodes.preparer().then(() => true) : false));
  async function scannerPhoto(mode) {
    if (scannerDuTelephone && scannerDuTelephone.ouvert()) return;
    const ici = location.hash;
    const [s, script, feuille] = await Promise.all([laScannette(), window.SkanScannerPhoto ? true : chargerScript('scanner-photo.js'), chargerFeuille('../plateforme/scanner-photo.css')]);
    if (!s) return;
    if (!script || !window.SkanScannerPhoto || !feuille) return direPasCharge(`Le réseau manque, et le scanner n'est pas encore sur ${cetAppareil()} : réessaie dès qu'il revient.`);
    if (location.hash !== ici) return; // la page a changé pendant qu'il arrivait
    scannerDuTelephone = scannerDuTelephone || window.SkanScannerPhoto({
      C, h, $, $$, pct, pl, uniteHtml, frChiffre, lireChiffre, lfIc, donnees: () => data, argent: v => C.money(Number(v) || 0, company().currency),
      lecteur: leLecteur, dire: s.dire, direArticle: s.direArticle, detourner: f => { duScanner = f; }, cetAppareil, misAJour: () => !!window.SkanEcrans.pourquoi(''), mettreAJour: () => window.SkanEcrans.recharger(),
      // Un code inconnu : le catalogue a peut-être changé sur un autre poste. On le demande une fois, deux secondes au plus.
      demanderAilleurs: async () => {
        if (typeof window.__relireQuestions !== 'function' || navigator.onLine === false) return false;
        const dit = new Promise(ok => { window.addEventListener('skanfact-ailleurs', () => ok(), { once: true }); setTimeout(ok, 2000); });
        window.__relireQuestions().catch(() => {});
        await dit;
        return !!(ailleursVu && ailleursVu.articles > 0);
      },
    });
    scannerDuTelephone.ouvrir(mode || { titre: 'Scanner', sous: 'Montre un code-barres', fiche: true });
  }
  // Au téléphone, la page où l'on scanne fait venir l'écran d'avance, sans rien dire : le premier geste ouvre l'appareil photo tout de suite. Le programme
  // de lecture (322 Ko) attend ce geste ; le service des écrans le garde ensuite.
  const auTelephone = () => !!(window.matchMedia && window.matchMedia('(max-width: 760px)').matches);
  // (1.390.435) L'écran qu'on touche : un téléphone, ou une tablette. L'appareil photo y est dans la main : « Scanner » s'y propose, à toutes les largeurs.
  const auDoigt = () => !!(window.matchMedia && window.matchMedia('(max-width: 760px), (pointer: coarse)').matches);
  // Un téléphone couché dépasse 760 points : c'est sa hauteur qui le dit.
  const cetAppareil = () => (window.matchMedia('(max-width: 760px), (max-height: 480px) and (pointer: coarse)').matches ? 'ce téléphone' : auDoigt() ? 'cette tablette' : 'cet ordinateur');
  const preparerLeScanner = () => { if (auDoigt() && navigator.onLine !== false) void Promise.all([chargerScript('scannette.js', true), chargerScript('scanner-photo.js', true), chargerScript('../plateforme/lire-codes.js', true),
    chargerFeuille('../plateforme/scannette.css', '../plateforme/telephone.css'), chargerFeuille('../plateforme/scanner-photo.css')]); };
  const boutonScanner = (id, classe = '') => `<button type="button" class="btn b-scanner${classe ? ` ${classe}` : ''}" id="${id}">${lfIc('scanner', 19)}Scanner</button>`;
  // Dans une fenêtre (le code d'un article, un mouvement de stock) : une lecture, l'appareil photo se coupe, et la fenêtre prend le code. `champ` : la case
  // où il se tape, sinon.
  const scannerUnCode = (titre, sous, attend, champ, prendre, vaut) => scannerPhoto({ titre, sous, attend, champ, unSeul: prendre, vaut });
  const boutonScanCase = id => `<button type="button" class="btn ico doigt-seul b-scan-case" id="${id}" aria-label="Scanner avec l'appareil photo">${lfIc('scanner', 20)}</button>`;
  // Au téléphone, les gestes qu'on fait moins souvent se rangent sous « ⋯ ». Chacun appuie sur le bouton de l'ordinateur, que la feuille du téléphone cache.
  const menuDuTelephone = (id, nom, gestes) => `<span class="more menu-tel tel-seul"><button type="button" class="btn ico" id="${id}" aria-label="${nom}">${lfIc('plus', 18)}</button><span class="more-list" hidden>${gestes.filter(Boolean).map(([de, texte]) => `<button type="button" data-geste-de="${de}">${texte}</button>`).join('')}</span></span>`;
  function brancherMenuDuTelephone(id) {
    const b = $('#' + id); if (!b) return;
    const l = b.nextElementSibling;
    b.onclick = e => { e.stopPropagation(); const oui = l.hidden; closeMenus(); $$('[data-geste-de]', l).forEach(x => { x.disabled = $('#' + x.dataset.gesteDe).disabled; }); l.hidden = !oui; };
    $$('[data-geste-de]', l).forEach(x => { x.onclick = () => { l.hidden = true; $('#' + x.dataset.gesteDe).click(); }; });
  }
  // L'icône de la barre du haut et celle de la recherche (au téléphone) : pour qui lit le catalogue ou le stock. La page qui a son bouton « Scanner » cache
  // celle du haut (barre.css).
  const scanneAuTelephone = () => !(pageCachee('catalogue') && pageCachee('stock'));
  const scannerDuHaut = () => { const b = $('#b-scanner'); if (b) b.hidden = !scanneAuTelephone(); };
  if ($('#b-scanner')) $('#b-scanner').onclick = () => scannerPhoto();
  // La recherche générale (Ctrl K) : un code entier, de quatre signes au moins. Un ticket s'y trouve déjà par son numéro.
  function trouveParCode(saisi) {
    const lu = C.normCode(saisi).length >= 4 ? C.lireUnCode(data, saisi) : null, it = lu && (lu.article || data.catalog.find(c => c.id === (lu.serie || {}).itemId));
    if (!it) return null;
    const run = () => montrerLeCode(saisi);
    if (lu.serie) return { kind: 'Numéro de série', main: `N° ${lu.serie.serial}`, sub: `${it.label} · ${C.serialStatusLabel(lu.serie.status).toLowerCase()}`, run };
    return { kind: 'Prestation', main: it.label, sub: `Ce code est le sien · ${C.money(it.unitPrice, company().currency)} HT${it.archived ? ' · archivé' : ''}`, run };
  }
  // (1.357.9, L11 ; 1.390.369, L20 ; docs/leger.md) Ni la feuille de la caisse tactile (`plateforme/caisse.css`, toute sous
  // `body.mode-caisse`, `.ct-*` et `.cs-*`), ni son écran (`caisse.js`, 126 Ko) ne partent avec la première ouverture : la
  // caisse les attend (« Un instant… », puis la caisse), une fois. Sans réseau et jamais chargés, la caisse le dit et
  // s'ouvre seule au retour du réseau ; une fois chargés, le service des écrans les garde pour le hors-ligne.
  const SANS_RESEAU_CAISSE = 'La caisse n\'est pas encore sur ce poste, et le réseau manque : elle s\'ouvre dès qu\'il revient.';
  let ecranCaisse = null;
  const etatDeLaCaisse = () => (ecranCaisse ? ecranCaisse.etat() : null);
  const chargerCaisse = () => Promise.all([window.SkanCaisse ? true : chargerScript('caisse.js'), chargerFeuille(FEUILLE_CAISSE, '../plateforme/telephone.css')])
    .then(([script, feuille]) => {
      if (script && window.SkanCaisse && !ecranCaisse) ecranCaisse = window.SkanCaisse({
        C, company, clientName, bridge, toast, plainError, peutComptes, modal, lbl, field, h,
        refusComptes, $, formValues, refus, save, vers, pct, $$, closedBlock, licenceBlock, motifDuRole,
        info, render, pl, sPl, etatVide, catalogForm, peutEcrireDossier, articleNeuf, toastUndo,
        clientItems, accountForm, modeleCompte, quiCreeLesComptes, confirmDialog, dateFieldHtml,
        bindDateFields, nomClientPiece, caisseState, CAISSE_TABS, importerTableau,
        factureDeTicket, inviter: () => appelGuide('caisse', false, true), taireLInvitation: fermerAppelGuide,
        donnees: () => data, licence: () => licence });
      return !!(ecranCaisse && feuille);
    });
  routes.caisse = attendreAvant(() => !!ecranCaisse && feuillePrete(FEUILLE_CAISSE), chargerCaisse, 'Caisse', SANS_RESEAU_CAISSE, () => ecranCaisse.dessiner());

  // (1.390.453) « Coût de revient de l'arrivage » (arrivage.js et sa feuille) : un écran d'importateur, demandé à sa première ouverture.
  const FEUILLE_ARRIVAGE = '../plateforme/arrivage.css';
  let ecranArrivage = null;
  const chargerArrivage = () => Promise.all([window.SkanArrivage ? true : chargerScript('arrivage.js'), chargerFeuille(FEUILLE_ARRIVAGE, '../plateforme/telephone.css')])
    .then(([script, feuille]) => {
      if (script && window.SkanArrivage && !ecranArrivage) ecranArrivage = window.SkanArrivage.ecran({
        $, $$, h, lbl, info, pl, pct, toast, refus, company, render, save, forget, combo, bindCombo, supplierForm, supplierById, supplierName, fournisseursEnService,
        newPurchase, delaiAchat, dateFieldHtml, bindDateFields, dateIllisibleDans, DATE_ILLISIBLE, frMontant, frChiffre, lireMontant, symboleDevise, argentLu, lfIc,
        enLecture, refusLecture, setGuard, clearGuard, reportDirty, navigate, licenceBlock, closedBlock, confirmDialog, choiceDialog, toastUndo,
        dateDansLaPeriodeValidee, direAuComptableApres, fodec: () => Number(bridge.tauxFodec()) || 0, donnees: () => data,
        retenirValidee: p => signaturesValidees.set(p.id, signatureAchat(p)),
        ecritureDe: async p => (bridge.messagerie && bridge.messagerie.ecritureAchat && String(p.number || '').trim() ? bridge.messagerie.ecritureAchat(p.id, String(p.number).trim()) : null) });
      return !!(ecranArrivage && feuille);
    });
  routes.arrivage = attendreAvant(() => !!ecranArrivage && feuillePrete(FEUILLE_ARRIVAGE), chargerArrivage, 'Coût de revient de l\'arrivage',
    'Le calcul de l\'arrivage n\'est pas encore sur ce poste, et le réseau manque : il s\'ouvre dès qu\'il revient.', parts => ecranArrivage.dessiner(parts));

  routes.stock = () => {
    const cur = company().currency;
    const s = stockState;
    const items = C.trackedItems(data);
    // Les alertes se RECALCULENT à chaque dessin. Capturées une fois à l'entrée de la page, elles
    // restaient celles d'avant : enregistrer un inventaire ou un mouvement redessine le corps de la
    // page sans recharger la route, donc l'onglet continuait d'annoncer « 3 » et le panneau
    // continuait de lister trois articles qu'on venait de réapprovisionner. Un compteur qui ment
    // sur un écran qu'on vient d'utiliser fait douter de tous les autres.
    let alerts = C.stockAlerts(data);
    const relireAlertes = () => {
      alerts = C.stockAlerts(data);
      const onglet = $('#st-tabs button[data-tab="alertes"]');
      if (!onglet) return;
      const pastille = onglet.querySelector('.nav-count');
      if (alerts.length && pastille) pastille.textContent = alerts.length;
      else if (alerts.length) onglet.insertAdjacentHTML('beforeend', ` <span class="nav-count">${alerts.length}</span>`);
      else if (pastille) pastille.remove();
    };

    // Même défaut que sur Paie : le bouton vert de l'en-tête ne suivait pas l'onglet. Sur
    // « Numéros de série », il disait « + Mouvement » pendant que « + Entrée de numéros », le vrai
    // geste, était un bouton vert plus petit dans le panneau.
    // Et sur « Mouvements », le journal même des mouvements, le bouton qui en ajoute un disparaissait :
    // l'onglet où on le cherche était le seul, avec « État du stock », à ne pas pouvoir l'avoir oublié
    // (10.14.0, vu à la souris).
    const ST_ACTION = { etat: ['st-adj', '+ Mouvement'], mouvements: ['st-adj', '+ Mouvement'], series: ['se-add', '+ Entrée de numéros'] };
    // Le bouton d'export DIT ce qu'il exporte : jusqu'ici il s'appelait « Exporter en CSV » sur les
    // cinq onglets et renvoyait l'état du stock sur les cinq.
    const ST_LABELS = { etat: 'l\'état du stock', mouvements: 'les mouvements', series: 'les numéros de série',
      inventaire: 'l\'inventaire', alertes: 'ce qu\'il faut recommander' };
    // 10.12.0 (H-E27, vu au test humain) — sans article suivi, le seul bouton vert de la page était
    // « + Mouvement » : un mouvement de rien, puisqu'aucun article n'est compté ; et l'état vide
    // expliquait le geste en prose (« ouvre le Catalogue, modifie la prestation et coche… »), la
    // notice de montage que la 7.0.0 avait retirée partout ailleurs. Le geste qui manque est EN
    // BAS, dans l'état vide, et il se fait d'un clic ; l'en-tête ne propose rien qu'on ne puisse
    // pas encore faire — ni mouvement, ni export d'un stock qui n'existe pas.
    // (1.387.86, COLLAB-2) Marquer un article « Suivi en stock » écrit le catalogue : qui ne l'écrit pas (le magasinier, le
    // commercial, le caissier) ne reçoit pas un bouton refusé après la saisie, et « + Mouvement » suit le droit du mouvement.
    const marqueStock = peutEcrireDossier('catalog');
    const stHead = () => {
      const a = items.length && peutEcrireDossier(s.tab === 'series' ? 'serials' : 'stockAdjustments') ? ST_ACTION[s.tab] : null;
      return `<div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Stock</span></div><h1>Stock</h1><p class="sous">Ce que tu as en rayon, ce qui entre et sort, ce qu'il faut recommander</p></div>
        <div class="actions">
          ${items.length ? `<button class="btn" id="st-csv" data-csv="${h(s.tab)}">Exporter ${h(ST_LABELS[s.tab] || ST_LABELS.etat)}</button>` : ''}
          <button class="btn" id="st-war">Garanties</button>
          <button class="btn" id="st-depots">Dépôts…</button>
          ${items.length && C.depotsDe(data).length > 1 && peutEcrireDossier('stockAdjustments') ? '<button class="btn" id="st-transfert">Transférer…</button>' : ''}
          ${a ? `<button class="btn btn-primary" id="${a[0]}">${a[1]}</button>` : ''}
          ${/* L'inventaire a le sien, qui compte : deux boutons du même nom feraient deux choses. */''}${items.length && s.tab !== 'inventaire' ? boutonScanner('st-scanner', 'doigt-seul') : ''}
          ${menuDuTelephone('st-plus', 'D\'autres gestes du stock', [items.length && ['st-csv', `Exporter ${h(ST_LABELS[s.tab] || ST_LABELS.etat)}`], ['st-war', 'Garanties'], ['st-depots', 'Dépôts…'], items.length && C.depotsDe(data).length > 1 && peutEcrireDossier('stockAdjustments') && ['st-transfert', 'Transférer…']])}
        </div>`;
    };
    $('#view').innerHTML = `
      <div class="page-head lf-tete" id="st-head">${stHead()}</div>
      ${items.length ? '' : etatVide('Ce que tu as en rayon', [
        'Le stock ne se saisit pas : il se déduit de tes achats et de tes ventes. Un article compté est un article du Catalogue marqué <b>« Suivi en stock »</b> : indique ce que tu as en rayon aujourd\'hui, et SkanFact suit le reste tout seul.',
        'Les prestations (du temps, du conseil) n\'ont pas de stock : on ne suit que de la marchandise.', ...(marqueStock ? [] : [`Marquer un article à suivre se fait sur sa fiche, par le propriétaire ou un administrateur : demande-le à ${h(company().managerName || 'la direction')}.`])],
        marqueStock ? [['st-new', '+ Nouvel article suivi', true], ...(data.catalog.length ? [['st-pick', 'Choisir dans le Catalogue']] : [])] : [],
        marqueStock ? {} : { etapes: [['Le propriétaire marque l\'article « Suivi en stock »', 'sur sa fiche, dans le Catalogue'], ['Il dit ce qu\'il y a aujourd\'hui', 'sa quantité et son coût'], enLecture('stockAdjustments') ? ['Le stock se suit tout seul', 'chaque achat l\'augmente, chaque vente le baisse'] : ['Tu tiens le stock', 'mouvements, transferts, inventaires']] })}
      <div class="lf mg st" ${items.length ? '' : 'hidden'}>
        <div class="cf-carte mg-resume" id="st-resume"></div>
        <div class="mg-barre"><div class="pa-seg" id="st-tabs" role="tablist" aria-label="Le stock">${STOCK_TABS.map(([id, label]) =>
          `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === s.tab}" class="${id === s.tab ? 'active' : ''}">${label}${id === 'alertes' && alerts.length ? ` <span class="nav-count">${alerts.length}</span>` : ''}</button>`).join('')}</div></div>
        <div class="cf-carte"><div class="cf-onglet" id="st-body"></div></div>
      </div>`;

    // (1.277.0, la nouvelle DA, comme la Trésorerie) Les quatre chiffres du stock, au-dessus des onglets : redessinés à
    // chaque dessin (un inventaire, un mouvement les changent). Ceux qui annoncent un problème ouvrent les alertes.
    const chiffreS = (lbl2, val, sous, ton, bulle, stat) => `<div class="mg-chiffre"${stat ? ` data-stat="${stat}" role="button" tabindex="0"` : ''}><span class="mu">${lbl2}${bulle ? ' ' + info(bulle) : ''}</span><b class="${ton || ''}">${val}</b><small>${sous}</small></div>`;
    function drawResume() {
      const el = $('#st-resume'); if (!el) return;
      const t = C.stockTotals(data);
      // Un article sans prix de vente (une planche qu'on transforme, pas qu'on revend) ne vaut pas « 0 » vendu : il n'a pas
      // de prix (10.12.0, une menuiserie).
      const prix = t.rows.filter(r => Number(r.unitPrice) > 0), sans = t.rows.length - prix.length;
      const vente = C.round3(prix.reduce((a, r) => a + Math.max(0, r.qty) * r.unitPrice, 0));
      const bientot = t.low ? 0 : C.vontManquer(data).length;
      el.innerHTML = (voitCouts() ? chiffreS('Valeur du stock', montantU(t.value, cur), `${pl(t.count, 'article')} suivi${sPl(t.count)}, au coût moyen`, '', 'stk.value') : '')
        + chiffreS('À recommander', String(t.low), t.low ? `${t.depotsBas ? (t.depotsBas < t.low ? `dont ${pl(t.depotsBas, 'article')} dans un seul dépôt` : 'dans un seul dépôt') : 'sous le seuil ou épuisé'} — voir lesquels` : bientot ? `${bientot} ${bientot > 1 ? 'vont' : 'va'} manquer avant la prochaine livraison — voir lesquels` : 'rien à recommander', t.low ? 'rouge' : bientot ? 'ambre' : 'vert', 'stk.min', t.low || bientot ? 'low' : '')
        + chiffreS('Stocks négatifs', String(t.negative), t.negative ? 'une entrée manque quelque part — voir lesquels' : 'rien d\'impossible', t.negative ? 'rouge' : '', 'stk.negative', t.negative ? 'neg' : '')
        + chiffreS('Prix de vente du stock', prix.length ? montantU(vente, cur) : '—', !prix.length ? 'aucun prix de vente fixé' : sans ? `ce qu'il rapporterait vendu — ${pl(sans, 'article')} sans prix, non compté${sPl(sans)}` : 'ce qu\'il rapporterait vendu', '');
      // Un compteur rouge qui nomme un ensemble doit l'ouvrir (7.15.0).
      $$('#st-resume [data-stat]').forEach(x => {
        const go = e2 => { if (e2.target.closest('.i[data-info]')) return; s.tab = 'alertes'; marquerOnglet(); draw(); };
        x.onclick = go;
        x.onkeydown = e2 => { if (e2.key === 'Enter' || e2.key === ' ') { e2.preventDefault(); go(e2); } };
      });
    }
    const marquerOnglet = () => $$('#st-tabs button').forEach(x => { x.classList.toggle('active', x.dataset.tab === s.tab); x.setAttribute('aria-selected', String(x.dataset.tab === s.tab)); });

    const qtyCell = (st) => `<span class="${st.negative ? 'warn-text' : st.low ? 'warn-text' : ''}"><strong>${pct(st.qty)}</strong>${uniteHtml(st.qty, st.unit)}</span>`;

    // (1.390.407) Ce qu'il reste à vendre et ce qui arrive : deux colonnes, seulement quand elles ont quelque chose à dire.
    const caseDispo = (x, unite) => `<strong class="${x.disponible > 0 ? '' : 'warn-text'}">${pct(x.disponible)}</strong>${uniteHtml(x.disponible, unite)}${x.moins ? `<div class="small ${x.manque ? 'warn-text' : 'muted'}">${x.moins}${x.manque ? `, il en manque ${pct(x.manque)}` : ''}</div>` : ''}`;
    const caseArrive = (x, unite) => {
      if (!(x.attendu > 0)) return '<span class="muted">—</span>';
      const { n, quand } = arriveeDite(x);
      return `${pct(x.attendu)}${uniteHtml(x.attendu, unite)}<div class="small muted">${quand ? `${n < x.attendu ? `dont ${pct(n)} ` : ''}${quand}` : 'sans date'}</div>`;
    };
    // Les mêmes colonnes à l'écran et dans l'export : la réserve d'un dépôt se lit dans ce dépôt.
    const disponibles = (rows, dep) => {
      const de = new Map(rows.map(r => [r.itemId, stockDit(r.itemId, dep ? { depotId: dep } : undefined)])), x = [...de.values()];
      return { de, reserve: x.some(d => d.promis > 0 || d.perimes > 0), arrive: x.some(d => d.attendu > 0) };
    };
    function drawState() { C.enLot(dessinerEtat); }
    function dessinerEtat() {
      const t = C.stockTotals(data);
      const q = s.q.trim().toLowerCase();
      // (1.388.29, ENTACHATS-9) Avec deux dépôts ou plus, l'état se lit dépôt par dépôt : la quantité du dépôt choisi (celle
      // de « Par dépôt » sur la fiche) s'ajoute en colonne, et « En stock seulement » la regarde.
      const deps = C.depotsDe(data);
      const dep = deps.length > 1 && deps.some(d => d.id === s.depot) ? s.depot : '';
      const qDep = new Map(dep ? t.rows.map(r => [r.itemId, (C.stockParDepot(data, r.itemId).find(x => x.depotId === dep) || { qty: 0 }).qty]) : []);
      // (essai « stock », 14/12/2026) Filtrée sur un dépôt, la valeur est celle du dépôt (sa quantité au coût moyen de
      // l'article), pas celle du total : l'Entrepôt affichait 888,801 DT, la valeur de tous les dépôts.
      const valeur = r => dep ? Math.max(0, C.round3((qDep.get(r.itemId) || 0) * r.cmp)) : Math.max(0, r.value);
      const codes = q ? codesEtFamilles() : null;
      const dispo = disponibles(t.rows, dep), dDe = r => dispo.de.get(r.itemId);
      const rows = t.rows.filter(r => (!q || C.correspondRecherche(`${r.label || ''} ${r.location || ''} ${codes.get(r.itemId)}`, q))
        && (!s.only || (s.only === 'alerte' ? (r.low || r.depotsBas.length || r.negative || r.negatifDepots.length) : (dep ? qDep.get(r.itemId) : r.qty) > 0)));
      // Paginé comme toute liste (2.2.0) : cent vingt articles faisaient six mille pixels. Le total,
      // lui, porte la sélection entière, jamais la page (2.2.0, 7.16.0).
      // (1.387.70, ENTACHATS-9) L'état du stock se trie comme la liste des achats : chaque en-tête porte son « ⇅ ».
      const colsEtat = [
        { key: 'label', label: 'Article', asc: true, val: r => r.label || '' }, { key: 'location', label: 'Emplacement', asc: true, val: r => r.location || '' },
        ...(dep ? [{ key: 'dep', label: C.nomDepot(data, dep), r: true, val: r => qDep.get(r.itemId) || 0 }] : []), { key: 'qty', label: dep ? 'Tous dépôts' : 'En stock', r: true, val: r => r.qty },
        ...(dispo.reserve ? [{ key: 'dispo', label: 'Disponible', r: true, info: 'stk.dispo', val: r => dDe(r).disponible }] : []),
        ...(dispo.arrive ? [{ key: 'arrive', label: 'Arrive', r: true, asc: true, val: r => (dDe(r).attendu > 0 ? (dDe(r).arrive.find(a => a.date) || {}).date || '9998' : '9999') }] : []), { key: 'min', label: 'Seuil', r: true, val: r => Number(r.minStock) || 0 },
        ...(voitCouts() ? [{ key: 'cmp', label: 'Coût moyen', r: true, info: 'stk.cmp', val: r => r.cmp }, { key: 'value', label: dep ? 'Valeur du dépôt' : 'Valeur', r: true, val: valeur }] : []),
        { key: 'price', label: 'Prix de vente', r: true, val: r => Number(r.unitPrice) || 0 }];
      const pageEtat = paginate(applySort(rows, colsEtat, s.etat.sort), s.etat);
      $('#st-body').innerHTML = `
        <div class="panel"><h2>État du stock ${info('stk.state')}</h2>
          <div class="filters">
            <input type="search" id="st-q" placeholder="Rechercher un article…" value="${h(s.q)}">
            <select id="st-only"><option value="">Tous les articles</option><option value="positif" ${s.only === 'positif' ? 'selected' : ''}>En stock seulement</option><option value="alerte" ${s.only === 'alerte' ? 'selected' : ''}>À surveiller</option></select>
            ${deps.length > 1 ? `<select id="st-depot" aria-label="Dépôt"><option value="">Tous les dépôts</option>${deps.map(d => `<option value="${h(d.id)}" ${d.id === dep ? 'selected' : ''}>${h(d.nom)}</option>`).join('')}</select>` : ''}
            <span class="small muted">${rows.length} sur ${t.count}</span>
          </div>
          ${rows.length ? `<div class="scroll-x"><table class="list compact"><thead>${sortHead(colsEtat, s.etat.sort)}</thead><tbody>
            ${pageEtat.rows.map(r => `<tr class="clickable ${r.negative || r.negatifDepots.length ? 'row-warn' : ''}" data-iid="${h(r.itemId)}" title="Ouvrir la fiche de l'article">
              <td><strong>${h(r.label)}</strong>${r.negative ? '<div class="small warn-text">stock négatif : une entrée manque</div>'
                : r.negatifDepots.length ? `<div class="small warn-text">négatif dans ${r.negatifDepots.map(d => h(d.nom)).join(', ')}</div>`
                : r.low ? `<div class="small warn-text">${basDit(r)}</div>` : r.depotsBas.length ? `<div class="small warn-text">${depotBasDit(r.depotsBas[0])}${r.depotsBas.length > 1 ? `, et ${pl(r.depotsBas.length - 1, 'autre dépôt', 'autres dépôts')}` : ''}</div>` : ''}</td>
              <td>${h(r.location) || '<span class="muted">—</span>'}</td>
              ${dep ? `<td class="r nw"><strong class="${(qDep.get(r.itemId) || 0) < 0 ? 'warn-text' : ''}">${pct(qDep.get(r.itemId) || 0)}</strong>${uniteHtml(qDep.get(r.itemId), r.unit)}${r.depotsBas.filter(x => x.depotId === dep).map(x => `<div class="small warn-text">minimum ${pct(x.min)}</div>`).join('')}</td>` : ''}
              <td class="r nw">${qtyCell(r)}</td>
              ${dispo.reserve ? `<td class="r nw" data-dispo>${caseDispo(dDe(r), r.unit)}</td>` : ''}${dispo.arrive ? `<td class="r nw" data-arrive>${caseArrive(dDe(r), r.unit)}</td>` : ''}
              <td class="r nw">${r.minStock ? pct(r.minStock) : '<span class="muted">—</span>'}</td>
              ${voitCouts() ? `<td class="r nw">${C.money(r.cmp, cur)}</td>
              <td class="r nw"><strong>${C.money(valeur(r), cur)}</strong></td>` : ''}
              <td class="r nw">${Number(r.unitPrice) > 0 ? C.money(r.unitPrice, cur) : '<span class="muted" title="Pas de prix de vente fixé">—</span>'}</td></tr>`).join('')}
            ${voitCouts() ? `<tr class="total-row"><td colspan="${(dep ? 6 : 5) + (dispo.reserve ? 1 : 0) + (dispo.arrive ? 1 : 0)}"><strong>Total</strong></td>
              <td class="r"><strong>${C.money(C.round3(rows.reduce((a, r) => a + valeur(r), 0)), cur)}</strong></td><td></td></tr>` : ''}
          </tbody></table></div>${pagerBar(pageEtat.pg, { noun: 'article' })}
          ${voitCouts() ? '<p class="small muted mt">Valorisation au <b>coût moyen pondéré</b> : à chaque entrée, le coût unitaire moyen est recalculé sur tout le stock. <em>À VÉRIFIER\u2060 avec ton comptable : la méthode retenue pour tes comptes annuels.</em></p>' : ''}`
            : '<div class="empty">Aucun article ne correspond.</div>'}
        </div>`;
      $('#st-q').oninput = e => { s.q = e.target.value; s.etat.page = 1; sansPerdreLaFrappe(e.target, drawState); };
      $('#st-only').onchange = e => { s.only = e.target.value; s.etat.page = 1; drawState(); };
      if ($('#st-depot')) $('#st-depot').onchange = e => { s.depot = e.target.value; s.etat.page = 1; drawState(); };
      bindPager($('#st-body'), s.etat, () => drawState(), '#st-body');
      bindSort($('#st-body'), key => { s.etat.sort = toggleSort(s.etat.sort, key, colsEtat); s.etat.page = 1; drawState(); });
      $$('#st-body tr[data-iid]').forEach(tr => tr.onclick = () => navigate('#/article/' + tr.dataset.iid));
    }

    function drawMoves() {
      // Même défaut que sur la Trésorerie : l'année était écrite dans le code. Un inventaire se
      // justifie sur l'exercice écoulé, et la page n'offrait aucun moyen d'y retourner.
      const tout = C.stockJournal(data, { from: '', to: '9999-12-31' });
      const annees = Array.from(new Set(tout.concat(data.bonsSortie || []).map(m => (m.date || '').slice(0, 4)).filter(Boolean)
        .concat([C.today().slice(0, 4)]))).sort().reverse();
      if (!annees.includes(s.year)) s.year = annees[0];
      const year = s.year;
      const dansLAnnee = C.stockJournal(data, { from: `${year}-01-01`, to: `${year}-12-31` });
      // (1.387.60, issue 13, ENTACHATS-9) Chercher un mouvement (article, référence, note) et filtrer par nature, comme dans la
      // liste des achats ; un mouvement saisi à la main se retire d'ici, et sa ligne ouvre la fiche de l'article.
      const natures = [...new Set(dansLAnnee.map(m => m.source))];
      if (s.mvNature && !natures.includes(s.mvNature)) s.mvNature = '';
      const all = dansLAnnee.filter(m => (!s.mvNature || m.source === s.mvNature)
        && C.correspondRecherche(`${m.label} ${refMouvement(m)} ${m.note || ''} ${C.moveSourceLabel(m.source, m)}`, s.mvq || ''));
      const paged = paginate(all, s.moves);
      $('#st-body').innerHTML = `
        <div class="panel" id="st-mvts"><div class="section-head"><h2>Mouvements de ${h(year)} ${info('stk.moves')}</h2>${C.arrivagesDuStock(data).length ? `<span class="inline">${info('stk.etiquettes')}<button type="button" class="btn btn-sm" id="st-etiqueter">Étiqueter un arrivage…</button></span>` : ''}</div>
          <div class="filters"><select id="st-year" aria-label="Année">${annees.map(y => `<option ${y === s.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
            <input type="search" id="st-mvq" placeholder="Article, référence, note…" value="${h(s.mvq || '')}" aria-label="Chercher un mouvement">
            <select id="st-mvnat" aria-label="Nature du mouvement"><option value="">Toutes les natures</option>${natures.map(n => `<option value="${h(n)}" ${n === s.mvNature ? 'selected' : ''}>${h(C.moveSourceLabel(n))}</option>`).join('')}</select>
            <span class="small muted">${all.length === dansLAnnee.length ? pl(all.length, 'mouvement') : `${all.length} sur ${pl(dansLAnnee.length, 'mouvement')}`}</span></div>
          ${all.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Date</th><th>Article</th><th>Origine</th><th>Référence</th><th class="r">Quantité</th>${voitCouts() ? '<th class="r">Coût unitaire</th>' : ''}<th class="r">Stock après</th><th></th></tr></thead><tbody>
            ${paged.rows.map(m => `<tr class="clickable" data-go="${m.docId ? h(pageDuMouvement(m)) : `#/article/${h(m.itemId)}`}">
              <td class="nw">${C.fmtDate(m.date)}</td><td>${h(m.label)}</td>
              <td>${h(C.moveSourceLabel(m.source, m))}${m.note ? `<div class="small muted">${h(m.note)}</div>` : ''}</td>
              <td class="nw">${m.docId ? `<a href="${h(pageDuMouvement(m))}">${h(m.ref) || 'voir'}</a>` : h(refMouvement(m)) || '<span class="muted">—</span>'}</td>
              <td class="r nw ${m.qty < 0 ? 'warn-text' : 'ok-text'}"><strong>${qteSignee(m.qty)}</strong></td>
              ${voitCouts() ? `<td class="r nw">${C.money(m.unitApplied, cur)}</td>` : ''}
              <td class="r nw ${m.qtyAfter < 0 ? 'warn-text' : ''}">${pct(m.qtyAfter)}</td>
              <td class="r nw">${m.source === 'transfert' ? `<button class="btn btn-sm" data-mv-bon="${h(m.id)}">Bon</button> ` : ''}${m.manual ? `<button class="btn btn-sm" data-mv-rm="${h(m.id)}" data-mv-label="${h(m.label)}">Retirer…</button>` : ''}</td></tr>`).join('')}
          </tbody></table></div>
          ${paged.pg ? pagerBar(paged.pg, { noun: 'mouvement' }) : ''}
          <p class="small muted mt">Tout vient des pièces déjà saisies : une ligne d'achat en destination « stock » fait une entrée, une facture ou un bon de livraison fait une sortie. Seuls la matière utilisée, la casse, l'inventaire et l'ajustement se saisissent à la main.</p>`
            : `<div class="empty">${dansLAnnee.length ? 'Aucun mouvement ne correspond à cette recherche.' : `Aucun mouvement en ${h(year)}.`}</div>`}
        </div><div id="st-bons"></div>`;
      dessinerLesBons(year);
      if ($('#st-etiqueter')) $('#st-etiqueter').onclick = () => etiqueterLArrivage();
      $('#st-year').onchange = e => { s.year = e.target.value; s.moves.page = 1; s.bons.page = 1; drawMoves(); };
      $('#st-mvnat').onchange = e => { s.mvNature = e.target.value; s.moves.page = 1; drawMoves(); };
      $('#st-mvq').oninput = e => { s.mvq = e.target.value; s.moves.page = 1; sansPerdreLaFrappe(e.target, () => drawMoves()); };
      $$('#st-body tr[data-go]').forEach(tr => tr.onclick = e => { if (e.target.closest('button, a')) return; navigate(tr.dataset.go); });
      $$('#st-body [data-mv-bon]').forEach(b => b.onclick = () => bonDuTransfert(((data.stockAdjustments || []).find(a => a.id === b.dataset.mvBon) || {}).transfertId));
      $$('#st-body [data-mv-rm]').forEach(b => b.onclick = () => retirerMouvementManuel(b.dataset.mvRm, b.dataset.mvLabel));
      bindPager($('#st-mvts'), s.moves, () => drawMoves(), '#st-body');
    }
    // (1.390.403) Les bons de sortie des véhicules, sous les mouvements, dès le premier : réimprimer, annuler.
    function dessinerLesBons(year) {
      const zone = $('#st-bons');
      if (!(data.bonsSortie || []).length) return;
      const bons = data.bonsSortie.filter(b => (b.date || '').startsWith(year)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.number).localeCompare(String(a.number)));
      const page = paginate(bons, s.bons), peut = peutEcrireDossier('bonsSortie');
      const quoi = b => { const l = (b.lines || [])[0] || {}, n = (b.lines || []).length; return `${h(l.label)} · ${pct(l.qty)}${uniteHtml(l.qty, l.unit)}${n > 1 ? `<div class="small muted">et ${pl(n - 1, 'autre article', 'autres articles')}</div>` : ''}`; };
      zone.innerHTML = `<div class="panel"><h2>Bons de sortie de ${h(year)} ${info('dep.bon')}</h2>
        ${bons.length ? `<div class="scroll-x"><table class="list compact"><thead><tr><th>Numéro</th><th>Date</th><th>Véhicule</th><th>Articles</th><th>État</th><th></th></tr></thead><tbody>
          ${page.rows.map(b => `<tr data-bon="${h(b.id)}"><td class="nw"><strong>${h(b.number)}</strong></td><td class="nw">${C.fmtDate(b.date)}</td>
            <td>${h(b.versNom)}<div class="small muted">${h([b.plaque, b.chauffeur].filter(Boolean).join(' · '))}</div></td><td>${quoi(b)}</td>
            <td>${b.status === 'annulé' ? `<span class="badge annulée">Annulé</span>` : '<span class="badge b-paid">Validé</span>'}</td>
            <td class="nw bon-gestes"><button class="btn btn-sm" data-bon-pdf="${h((b.transferts || [])[0])}">Imprimer</button>${peut && b.status !== 'annulé' ? ` <button class="btn btn-sm" data-bon-annuler="${h(b.id)}">Annuler le bon…</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>${pagerBar(page.pg, { noun: 'bon', grandTotal: bons.length })}` : `<div class="empty">Aucun bon de sortie en ${h(year)}.</div>`}</div>`;
      $$('[data-bon-pdf]', zone).forEach(b => b.onclick = () => bonDuTransfert(b.dataset.bonPdf));
      $$('[data-bon-annuler]', zone).forEach(b => b.onclick = () => annulerLeBon(b.dataset.bonAnnuler));
      bindPager(zone, s.bons, () => dessinerLesBons(year), '#st-bons');
    }

    // Le comptage se TAPE, ligne après ligne : le tableau ne se redessine jamais pendant la frappe
    // (règle 7.17.0). Il se redessinait à chaque chiffre, et un champ de nombre recréé rend son curseur
    // au DÉBUT : « 28 » tapé devenait 82 — un écart de +52 planches prêt à être enregistré. On met à
    // jour la ligne, le compte et le bouton ; le champ, lui, reste celui dans lequel on écrit.
    // (1.387.64, ENTACHATS-4) Avec deux dépôts ou plus, on compte UN lieu : le dépôt choisi en tête de la feuille.
    const invDepot = () => (C.depotsDe(data).length > 1 ? (C.depotsDe(data).some(d => d.id === s.invDepot) ? s.invDepot : C.DEPOT_PRINCIPAL) : '');
    const etatInventaire = () => {
      const rows = C.inventoryDiff(data, s.counts, s.countDate, invDepot());
      const counted = rows.filter(r => r.counted != null);
      const gaps = counted.filter(r => r.gap !== 0);
      return { rows, counted, gaps, value: C.round3(gaps.reduce((a, r) => a + r.value, 0)) };
    };
    function majInventaire() {
      const { rows, counted, gaps, value } = etatInventaire();
      const lignes = {}; $$('#st-body tr[data-ligne]').forEach(tr => { lignes[tr.dataset.ligne] = tr; });
      rows.forEach(r => {
        const tr = lignes[r.itemId]; if (!tr) return;
        tr.classList.toggle('row-warn', r.gap != null && r.gap !== 0);
        const ec = $('[data-ecart]', tr);
        ec.className = `r nw ${r.gap ? (r.gap < 0 ? 'warn-text' : 'ok-text') : ''}`;
        ec.innerHTML = r.gap == null ? '<span class="muted">—</span>' : `<strong>${qteSignee(r.gap)}</strong>`;
        if ($('[data-valeur]', tr)) $('[data-valeur]', tr).innerHTML = r.gap == null || r.gap === 0 ? '<span class="muted">—</span>' : C.money(r.value, cur);
      });
      garderLeComptage();
      $('#inv-compte').textContent = `${pl(counted.length, 'article')} compté${sPl(counted.length)} sur ${rows.length}`;
      // (1.390.400) Tout compté, rien ne diffère : l'inventaire se termine aussi, sinon son comptage gardé revenait des semaines après.
      $('#inv-apply').disabled = !counted.length;
      $('#inv-apply').textContent = gaps.length ? `Enregistrer ${pl(gaps.length, 'écart')}` : counted.length ? 'Terminer : aucun écart' : 'Enregistrer les écarts';
      $('#inv-clear').disabled = !counted.length;
      const imp = $('#inv-impact');
      imp.className = `small ${value < 0 ? 'warn-text' : 'muted'}`;
      imp.toggleAttribute('data-rien', !counted.length); // au téléphone, la barre du bas n'a rien à dire avant le premier compte
      imp.textContent = gaps.length && !voitCouts() ? `${pl(gaps.length, 'écart')} à enregistrer.` : gaps.length ? `Impact sur la valeur du stock : ${C.money(value, cur)}` : counted.length ? 'Aucun écart : ce que tu as compté est ce que dit l\'application.' : 'Aucun écart pour l\'instant.';
    }

    // (1.319.0) L'état du stock pour le comptable : à la fin de l'exercice, son cabinet passe la valeur du stock dans le bilan.
    // L'entreprise lui envoie l'état à une date (chaque article qui a du stock, sa quantité, son coût moyen, sa valeur, au
    // millime de la page Stock) ; son cabinet le reprend comme inventaire, sans rien recopier. Par défaut : le 31 décembre
    // passé, s'il y avait du stock ; sinon aujourd'hui. La date se change : c'est l'entreprise qui choisit ce qu'elle envoie.
    function dateEtatParDefaut() {
      const finAn = `${Number(C.today().slice(0, 4)) - 1}-12-31`;
      return C.etatDuStock(data, finAn).lignes.length ? finAn : C.today();
    }
    // (1.346.0) La demande du cabinet qui a ouvert cette carte : l'envoi de l'état à sa date y répond (elle passe « reçue »).
    function etatEnvoye(date) { return (data.etatsStock || []).find(x => x.date === date) || null; }
    function carteEtatPourLeComptable() {
      if (!s.etatDate) s.etatDate = dateEtatParDefaut();
      const e = C.etatDuStock(data, s.etatDate), deja = etatEnvoye(s.etatDate), cur = company().currency, sf = e.sansFacture;
      // (1.320.0) Ce qui est reçu sans facture à cette date part avec l'état : un état envoyé sans lui n'est plus celui d'aujourd'hui.
      const sfDeja = (deja && deja.sansFacture) || { total: 0, receptions: [] };
      const stockPareil = deja && Math.abs((Number(deja.total) || 0) - e.total) < 0.0005 && (deja.lignes || []).length === e.lignes.length;
      const pareil = stockPareil && Math.abs((Number(sfDeja.total) || 0) - sf.total) < 0.0005 && (sfDeja.receptions || []).length === sf.receptions.length;
      const rien = !e.lignes.length && !sf.receptions.length;
      // (1.346.0) Une date qui n'est pas encore passée : le stock de ce jour-là peut encore bouger, l'envoyer maintenant donnerait
      // à ton comptable un état faux. On l'attend.
      const avenir = s.etatDate > C.today();
      const resume = e.lignes.length ? `${pl(e.lignes.length, 'article')} en stock, ${C.money(e.total, cur)} au coût moyen` : 'aucun article en stock à cette date';
      const quelles = sf.receptions.slice(0, 3).map(r => `${r.numero || 'réception'}${r.fournisseur ? ` de ${r.fournisseur}` : ''}`).join(', ') + (sf.receptions.length > 3 ? '…' : '');
      const sansFacture = !sf.receptions.length ? '' : `<p class="small" id="etat-sans-facture">Reçu sans facture à cette date : ${pl(sf.receptions.length, 'réception')}, <b class="nw">${C.money(sf.total, cur)}</b> HT (${h(quelles)}). La marchandise est dans ton stock, sa facture n'est pas encore arrivée : ton comptable la passe en facture non parvenue. Elle part avec l'état.</p>`;
      const envoi = !deja ? '' : pareil ? `<p class="small ligne-ok" id="etat-deja"><span aria-hidden="true">✓</span> Envoyé le ${C.fmtDate(C.jourDeLInstant(deja.envoyeLe))} : c'est l'état d'aujourd'hui.</p>`
        : stockPareil ? `<p class="small warn-text" id="etat-deja">Envoyé le ${C.fmtDate(C.jourDeLInstant(deja.envoyeLe))} avec ${C.money(Number(sfDeja.total) || 0, cur)} HT reçus sans facture : ce qui est reçu sans facture à cette date a changé depuis. Renvoie-le pour que ton comptable ait le bon.</p>`
          : `<p class="small warn-text" id="etat-deja">Envoyé le ${C.fmtDate(C.jourDeLInstant(deja.envoyeLe))} avec ${C.money(Number(deja.total) || 0, cur)} : le stock de cette date a changé depuis. Renvoie-le pour que ton comptable ait le bon.</p>`;
      return `<div class="cf-carte mb" id="etat-comptable"><h2>L'état du stock pour ton comptable ${info('stk.etatComptable')}</h2>
        <p class="small muted">À la clôture, ton comptable passe la valeur de ton stock dans ton bilan. Envoie-lui l'état à cette date : il le reprend tel quel, au coût moyen, sans rien recopier.</p>
        <div class="filters">
          <label class="small">${lbl('Au', 'stk.etatDate')} ${dateFieldHtml('', 'etatDate', s.etatDate, {})}</label>
          <span class="small" id="etat-resume">${resume}</span>
        </div>
        ${sansFacture}
        ${envoi}
        ${demandeEtatStock ? `<p class="small" id="etat-demande">${demandeEtatStock.date && demandeEtatStock.date !== s.etatDate ? `Ton comptable te demande l'état du ${C.fmtDate(demandeEtatStock.date)}.` : 'Ton comptable te demande cet état : l\'envoyer répond à sa demande.'}</p>` : ''}
        ${avenir ? `<p class="small warn-text" id="etat-avenir">Le ${C.fmtDate(s.etatDate)} n'est pas encore passé : ton stock peut encore bouger d'ici là. Envoie l'état de cette date à partir du lendemain.</p>` : ''}
        <div class="inline"><button class="btn btn-sm${demandeEtatStock && demandeEtatStock.date === s.etatDate && !avenir && !rien && !pareil ? ' btn-primary' : ''}" id="etat-envoyer" ${!rien && !pareil && !avenir ? '' : 'disabled'}
          title="${avenir ? 'Cette date n\'est pas encore passée.' : !rien ? (pareil ? 'Ton comptable a déjà cet état.' : '') : 'Rien en stock à cette date : il n\'y a rien à envoyer.'}">${deja && !pareil ? 'Renvoyer' : 'Envoyer'} l'état du ${C.fmtDate(s.etatDate)}</button></div></div>`;
    }
    function envoyerEtatDuStock(date) {
      const e = C.etatDuStock(data, date);
      if (!e.lignes.length && !e.sansFacture.receptions.length) return null;
      data.etatsStock = (data.etatsStock || []).filter(x => x.date !== e.date)
        .concat([{ id: 'es-' + e.date, date: e.date, total: e.total, envoyeLe: new Date().toISOString(),
          lignes: e.lignes.map(l => ({ itemId: l.itemId, ref: l.ref, libelle: l.libelle, unite: l.unite, quantite: l.quantite, cout: l.cout, valeur: l.valeur })),
          sansFacture: { total: e.sansFacture.total, receptions: e.sansFacture.receptions.map(r => ({ numero: r.numero, date: r.date, fournisseur: r.fournisseur, commande: r.commande, ht: r.ht })) } }]);
      save(true);
      return e;
    }
    const avecSansFacture = e => (e.sansFacture.receptions.length ? `, et ${pl(e.sansFacture.receptions.length, 'réception')} sans facture (${C.money(e.sansFacture.total, company().currency)} HT)` : '');
    const texteEtatDuStock = e => `l'état du stock au ${C.fmtDate(e.date)} est envoyé : ${pl(e.lignes.length, 'article')}, ${C.money(e.total, company().currency)} au coût moyen${avecSansFacture(e)}, à reprendre dans l'inventaire.`;
    function brancherEtatPourLeComptable() {
      const champ = $('#st-body input[name=etatDate]');
      if (champ) champ.onchange = () => { s.etatDate = champ.value || C.today(); drawInventory(); };
      const b = $('#etat-envoyer');
      if (b) b.onclick = () => {
        if (licenceBlock('Envoyer l\'état du stock', 'stock')) return;
        const e = envoyerEtatDuStock(s.etatDate);
        if (!e) return;
        drawInventory();
        const dm = demandeEtatStock && (!demandeEtatStock.date || demandeEtatStock.date === e.date) ? demandeEtatStock : null;
        if (dm) {
          demandeEtatStock = null;
          dm.repondre(`Bonjour, ${texteEtatDuStock(e)}`).then(
            () => toast(`L'état du stock au ${C.fmtDate(e.date)} est chez ton comptable : ${pl(e.lignes.length, 'article')}, ${C.money(e.total, company().currency)}${avecSansFacture(e)}. Sa demande est marquée reçue.`),
            err => toast(`L'état du stock est envoyé ; la réponse à sa demande n'est pas partie : ${plainError(err)}`, 'error'));
          return;
        }
        // (1.390.255) Envoyé d'ici, sans passer par la demande : si le cabinet attend cet état, l'envoi répond à sa demande.
        const dit = `L'état du stock au ${C.fmtDate(e.date)} est chez ton comptable : ${pl(e.lignes.length, 'article')}, ${C.money(e.total, company().currency)}${avecSansFacture(e)}.`;
        const sansDemande = () => toastUndo(`${dit} Il le reprend dans son inventaire.`, () => ecrireAuComptable(`Bonjour, ${texteEtatDuStock(e)}`), 'Le dire à mon comptable');
        if (!(messagerieVue && messagerieVue.cabinet) || !bridge.repondreDemandeEtatDuStock) { sansDemande(); return; }
        bridge.repondreDemandeEtatDuStock(e.date, `Bonjour, ${texteEtatDuStock(e)}`).then(repondu => { if (repondu) toast(`${dit} Sa demande est marquée reçue.`); else sansDemande(); }, sansDemande);
      };
    }

    // (1.388.29, ENTACHATS-14) Un article suivi PAR LOT : l'écart d'inventaire va au lot choisi (le conseillé par défaut,
    // celui qui périme le plus tôt) ; sans lui, il tombait « sans lot » et la fiche montrait un lot négatif.
    s.lotsInv = s.lotsInv || {};
    const lotsDeLArticle = itemId => { const c = (data.catalog || []).find(x => x.id === itemId); return c && c.tracked && c.parLot ? C.stockParLot(data, itemId, s.countDate).filter(x => x.lot) : null; };
    const lotInv = itemId => {
      const lots = lotsDeLArticle(itemId); if (!lots) return '';
      const choisi = s.lotsInv[itemId];
      if (choisi != null && (choisi === '' || lots.some(x => x.lot === choisi))) return choisi;
      const c = C.lotConseille(data, itemId, s.countDate); return c ? c.lot : (lots[0] ? lots[0].lot : '');
    };
    const lotsInvHtml = itemId => {
      const lots = lotsDeLArticle(itemId); if (!lots || !lots.length) return '';
      const v = lotInv(itemId);
      return `<div class="small"><label>Lot de l'écart <select class="inv-lot" data-iid="${h(itemId)}" aria-label="Lot de l'écart">${lots.map(x => `<option value="${h(x.lot)}" ${x.lot === v ? 'selected' : ''}>${h(x.lot)} — ${pct(x.qty)}${x.peremption ? `, périme le ${C.fmtDate(x.peremption)}` : ''}</option>`).join('')}<option value="" ${v === '' ? 'selected' : ''}>Sans lot</option></select></label></div>`;
    };
    // (1.388.29, ENTACHATS-15) Les inventaires passés se relisent et s'annulent. Depuis cette version ils portent un
    // identifiant commun ; ceux d'avant se regroupent par date et dépôt, et leur effet en dinars n'est pas connu (« — »).
    // (1.388.95, 03 § 2.1) « Celui qui compte n'est pas celui qui valide » : en ligne, le magasinier enregistre son comptage
    // EN ATTENTE (`aValider`, sans effet sur le stock) ; le propriétaire, un administrateur ou la comptabilité interne le
    // valide ou le refuse (un geste du serveur). Hors ligne, sur l'ordinateur, rien ne change.
    const peutValiderInv = () => bridge.droitsDossier().validerInventaire !== false;
    // (1.390.222) La valeur annoncée d'un écart : celle du comptage ; compté par qui ne voit pas les coûts, il n'en porte pas,
    // et il vaut sa quantité au coût moyen du jour.
    const valeurAnnoncee = a => (a.valeurInventaire != null && a.valeurInventaire !== '' ? Number(a.valeurInventaire) || 0
      : C.round3((Number(a.qty) || 0) * (Number(C.stockOf(data, a.itemId).cmp) || 0)));
    const inventairesPasses = () => {
      const g = new Map();
      // (1.390.116, NEW-2) Un écart validé dit l'effet qu'il a VRAIMENT sur le stock, relu sur le déroulé ; un écart qui attend
      // sa validation n'en a encore aucun : il garde l'annonce faite au comptage.
      const effets = C.effetsDesAjustements(data);
      (data.stockAdjustments || []).filter(a => a.source === 'inventaire').forEach(a => {
        // (1.390.222) Un écart compté par qui ne voit pas les coûts arrive sans valeur : il vaut sa quantité au coût moyen.
        const k = a.inventaireId || `ancien|${a.date}|${a.depotId || ''}`;
        if (!g.has(k)) g.set(k, { cle: k, date: a.date, depotId: a.depotId || '', ids: [], valeur: 0, ancien: !a.inventaireId, attend: false });
        const x = g.get(k); x.ids.push(a.id); x.valeur = C.round3(x.valeur + (!a.aValider && effets.has(a.id) ? effets.get(a.id) : valeurAnnoncee(a)));
        if (!a.aValider && effets.has(a.id)) x.relu = true;
        if (a.aValider) x.attend = true;
      });
      return [...g.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    };
    const inventairesPassesHtml = () => {
      const tous = inventairesPasses(); if (!tous.length) return '';
      s.invPasses = s.invPasses || { page: 1 };
      const pg = paginate(tous, s.invPasses), cur = company().currency, plusieurs = C.depotsDe(data).length > 1;
      return `<div class="panel" id="inv-passes"><h2>Inventaires passés</h2>
        <div class="scroll-x"><table class="list compact"><thead><tr><th>Date</th>${plusieurs ? '<th>Dépôt</th>' : ''}<th class="r">Écarts</th>${voitCouts() ? '<th class="r">Effet sur la valeur</th>' : ''}<th>État ${info('stk.invEtat')}</th><th></th></tr></thead><tbody>
        ${pg.rows.map(x => `<tr${x.attend ? ' data-inv-attend' : ''}><td class="nw">${C.fmtDate(x.date)}</td>${plusieurs ? `<td>${h(C.nomDepot(data, x.depotId))}</td>` : ''}
          <td class="r nw">${pl(x.ids.length, 'écart')}</td>
          ${!voitCouts() ? '' : `<td class="r nw">${x.ancien && !x.relu ? '<span class="muted" title="Enregistré avant que SkanFact retienne la valeur de chaque écart">—</span>' : moneySigne(x.valeur, cur)}</td>`}
          <td class="nw">${x.attend ? '<span class="badge b-due">À valider</span>' : '<span class="muted">Dans le stock</span>'}</td>
          <td class="r nw">${x.attend && peutValiderInv() ? `<button type="button" class="btn btn-sm btn-primary" data-inv-decider="${h(x.cle)}">Valider ou refuser…</button>`
            : x.attend || peutValiderInv() ? `<button type="button" class="btn btn-sm" data-inv-annuler="${h(x.cle)}">Annuler cet inventaire</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>${pagerBar(pg.pg, { noun: 'inventaire' })}</div>`;
    };
    // (1.390.399, S43) Chaque article scanné en rayon ajoute un à son compte, et sa ligne se montre, sur sa page. La douchette trouvait
    // l'article sans le compter : il fallait taper sa quantité, puis vider la recherche, à chaque article.
    let invEcoute = false;
    const estCompte = v => v !== '' && v != null;
    function compterAuRayon(code) {
      const lu = articleScanne(code);
      // Un code que rien ne porte : l'article se crée d'ici, avec ce code, et se compte.
      if (!lu && !C.lireUnCode(data, code) && peutEcrireDossier('catalog')) return toastUndo(`Aucun article ne porte le code « ${code} ».`, () => catalogForm(null, it => { if (it && $('#inv-scan')) { drawInventory(); compterAuRayon(code); } }, { code, titre: motsCatalogue().nouveau }), `Créer ${motsCatalogue().le}`);
      if (!lu) return codeSansCompte(code);
      const id = lu.article.id;
      if (!etatInventaire().rows.some(r => r.itemId === id)) return toast(`« ${lu.article.label} » n'est pas suivi en stock : il ne se compte pas ici.`, true);
      s.counts[id] = C.round3((estCompte(s.counts[id]) ? Number(s.counts[id]) || 0 : 0) + lu.qty);
      montrerLeCompte(lu.article);
      return { cle: id, plus: lu.qty };
    }
    // La ligne d'un article qu'on vient de compter, sur sa page.
    function montrerLeCompte(it) {
      const laCase = () => $(`.inv-in[data-iid="${CSS.escape(it.id)}"]`), n = s.counts[it.id];
      if (!laCase()) {
        const { rows } = etatInventaire();
        s.invQ = ''; s.inv.page = Math.floor(rows.findIndex(r => r.itemId === it.id) / (rowsPerPage() || rows.length)) + 1;
        drawInventory();
      }
      const champ = laCase();
      if (champ) { champ.value = frChiffre(n); champ.closest('tr').scrollIntoView({ block: 'nearest' }); }
      majInventaire();
      $('#inv-scan').innerHTML = `<b>${h(it.label)}</b> : ${pct(n)} ${n > 1 ? 'comptés' : 'compté'}.`;
    }
    // (1.390.400 ; docs/scannette.md, « Au téléphone ») L'appareil photo à la place de la douchette. Une période clôturée se dit avant : le comptage ne
    // s'enregistrerait pas. On ne montre pas ce que l'application croit avoir : compter, c'est regarder le rayon.
    function scannerLeRayon() {
      if (closedBlock(s.countDate, 'Cet inventaire')) return;
      let choisi = '';
      const suivis = () => C.trackedItems(data).filter(it => !it.archived);
      scannerPhoto({
        titre: 'Inventaire', sous: `au ${C.fmtDate(s.countDate)}${invDepot() ? ` · ${C.nomDepot(data, invDepot())}` : ''}`, mots: { lu: 'Compté', rien: 'Rien n\'est compté' },
        regle: () => '<p><b>Une lecture ajoute un.</b></p><p>Compte tout ce qu\'il y a en rayon. Un article sans code-barres : touche « Taper le code », et cherche son nom.</p><p class="gris">Rien ne change avant « Enregistrer les écarts ».</p>',
        candidats: suivis, sansStock: true, lire: compterAuRayon, prendre: it => { choisi = it.id; return { cle: it.id, plus: 0 }; },
        lignes: () => (data.catalog || []).filter(it => estCompte(s.counts[it.id]) || it.id === choisi).map(it => ({ cle: it.id, nom: it.label, q: Number(s.counts[it.id]) || 0, unite: it.unit, toujours: estCompte(s.counts[it.id]) })),
        compte: () => Object.values(s.counts).filter(estCompte).length,
        poser: (id, q) => { const it = data.catalog.find(c => c.id === id); if (!it) return; s.counts[id] = q; montrerLeCompte(it); },
        photo: () => { const avant = { ...s.counts }; return () => { s.counts = avant; drawInventory(); }; },
        garde: () => compteInv.garde(),
      });
    }
    // Le comptage se garde sur ce poste, un par dépôt : une demi-heure debout, et un appel, une batterie ou une page fermée perdaient tout.
    const compteInv = compteGarde('inventaire'), etatGarde = s.invGarde = s.invGarde || { relus: new Set(), debuts: {}, ecrit: {} };
    const cleInv = () => invDepot() || 'tout';
    function garderLeComptage() {
      const cle = cleInv(), n = Object.values(s.counts).filter(estCompte).length;
      if (etatGarde.relus.has(cle)) {
        const contenu = n ? JSON.stringify([s.countDate, s.counts, s.lotsInv]) : '';
        if (contenu !== (etatGarde.ecrit[cle] || '')) {
          etatGarde.ecrit[cle] = contenu;
          if (n) { etatGarde.debuts[cle] = etatGarde.debuts[cle] || Date.now(); compteInv.garder(cle, { debut: etatGarde.debuts[cle], date: s.countDate, comptes: { ...s.counts }, lots: { ...s.lotsInv } }); }
          else { delete etatGarde.debuts[cle]; compteInv.oublier(cle); }
        }
      }
      const p = $('#inv-garde'); if (!p) return;
      p.hidden = !(n && etatGarde.debuts[cle] && compteInv.garde());
      if (!p.hidden) p.textContent = phraseDuCompte(etatGarde.debuts[cle]);
    }
    async function relireLeComptage() {
      const cle = cleInv();
      if (etatGarde.relus.has(cle)) return;
      const g = await compteInv.relire(cle);
      if (etatGarde.relus.has(cle)) return;
      etatGarde.relus.add(cle);
      const suivis = new Set(C.trackedItems(data).map(it => it.id)), lus = Object.entries((g && g.comptes) || {}).filter(([id, v]) => suivis.has(id) && estCompte(v));
      const autreChose = () => cleInv() !== cle || Object.values(s.counts).some(estCompte);
      // Commencé un autre jour : on demande, une lecture s'ajouterait à un comptage oublié. Il ne s'efface que par son bouton.
      const zero = lus.length && !autreChose() && $('#inv-scan') && C.jourDeLInstant(new Date(g.debut).toISOString()) !== C.today()
        && await choiceDialog('Reprendre ton comptage ?', `${phraseDuCompte(g.debut)} ${pl(lus.length, 'article compté', 'articles comptés')}, rien d'enregistré. Repartir de zéro l'efface.`, 'Le reprendre', 'Repartir de zéro', false) === 'b';
      if (zero && !autreChose()) return compteInv.oublier(cle);
      if (!lus.length || autreChose()) { if ($('#inv-scan') && cleInv() === cle) garderLeComptage(); return; }
      s.counts = Object.fromEntries(lus); Object.assign(s.lotsInv, g.lots || {}); etatGarde.debuts[cle] = g.debut;
      if (g.date) s.countDate = g.date;
      if ($('#inv-scan')) drawInventory();
      toast('Ton comptage est repris là où tu l\'avais laissé.');
    }
    function drawInventory() {
      const { rows } = etatInventaire();
      // Paginé : le comptage d'un article d'une autre page reste dans `s.counts`, et les écarts se
      // calculent sur TOUS les articles (`etatInventaire`), pas sur la page affichée.
      const qInv = String(s.invQ || '').trim();
      const codes = qInv ? codesEtFamilles() : null;
      const invPage = paginate(qInv ? rows.filter(r => C.correspondRecherche(`${r.label || ''} ${codes.get(r.itemId)}`, qInv)) : rows, s.inv);
      $('#st-body').innerHTML = `
        ${s.dernierInventaire ? `<div class="cf-carte" id="inv-fait"><p><b>Inventaire du ${C.fmtDate(s.dernierInventaire.date)} enregistré</b> : ${pl(s.dernierInventaire.comptes, 'article compté', 'articles comptés')}, ${pl(s.dernierInventaire.ecarts, 'écart')}${voitCouts() ? ` pour ${C.money(s.dernierInventaire.valeur, company().currency)} au coût moyen` : ''}.
          ${s.dernierInventaire.attend ? 'Il attend la validation du propriétaire, d\'un administrateur ou de la comptabilité interne : le stock ne bouge pas avant.' : peutEcrireAuCabinet() ? 'La valeur du stock a changé : c\'est ce que ton cabinet passe en variation de stock à la clôture.' : ''}</p>
          <div class="inline">${peutEcrireAuCabinet() ? '<button class="btn btn-primary btn-sm" id="inv-prevenir">Prévenir mon comptable</button>' : ''}<button class="btn btn-sm btn-ghost" id="inv-fait-ok">Fermer</button></div></div>` : ''}
        ${peutEcrireAuCabinet() ? carteEtatPourLeComptable() : ''}
        <div class="panel"><h2>Inventaire physique ${info('stk.inventory')}${menuDuTelephone('inv-plus', 'Effacer ou importer un comptage', [['inv-clear', 'Effacer le comptage'], ['inv-import', 'Importer un comptage…']])}</h2>
          <p class="small muted mb" id="inv-intro">Une fois par an au minimum, on compte ce qu'il y a vraiment en rayon et on le compare à ce que dit l'application. Un écart n'est pas une faute : c'est de la casse non déclarée, une sortie oubliée, une erreur de saisie — ou la matière utilisée sans être notée, quand on compte chaque mois ce qui reste. L'important est de le voir.</p>
          <div class="filters" style="align-items:flex-end">
            <label class="small">${lbl('Date du comptage', 'stk.countDate')} ${dateFieldHtml('', 'countDate', s.countDate, {})}</label>
            ${invDepot() ? `<label class="small">${lbl('Dépôt compté', 'dep.depots')} <select id="inv-depot">${C.depotsDe(data).map(d => `<option value="${h(d.id)}" ${d.id === invDepot() ? 'selected' : ''}>${h(d.nom)}</option>`).join('')}</select></label>` : ''}
            <input type="search" id="inv-q" placeholder="Rechercher un article…" value="${h(s.invQ || '')}" aria-label="Rechercher un article à compter">
            <span class="small muted" id="inv-compte" style="margin-bottom:9px"></span>
          </div>
          <p class="small muted" id="inv-scan" role="status">${auDoigt() ? 'Scanne chaque article : une lecture ajoute un.' : 'À la douchette : scanne chaque article, où que soit le curseur. SkanFact les compte.'}</p>
          <p class="small muted" id="inv-garde" hidden></p>
          <div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Article</th><th class="r">Stock théorique</th><th class="r">Compté</th><th class="r">Écart</th>${voitCouts() ? '<th class="r">Valeur de l\'écart</th>' : ''}</tr></thead><tbody>
            ${invPage.rows.map(r => `<tr data-ligne="${h(r.itemId)}">
              <td><strong>${h(r.label)}</strong>${r.unit ? ` <span class="muted">(${h(C.uniteDite(r.unit))})</span>` : ''}${lotsInvHtml(r.itemId)}</td>
              <td class="r nw">${pct(r.book)}<span class="rec-u">${uniteHtml(r.book, r.unit)}</span></td>
              <td class="r"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num inv-in" data-iid="${h(r.itemId)}" value="${r.counted == null ? '' : h(frChiffre(r.counted))}" placeholder="—" style="width:90px" aria-label="Compté : ${h(r.label)}"></td>
              <td class="r nw" data-ecart></td>${voitCouts() ? '<td class="r nw" data-valeur></td>' : ''}</tr>`).join('')}
          </tbody></table></div>${pagerBar(invPage.pg, { noun: 'article' })}
          <div class="inline mt inv-barre">
            ${boutonScanner('inv-scanner', 'doigt-seul')}
            <button class="btn btn-primary" id="inv-apply" disabled></button>
            <button class="btn" id="inv-clear" disabled>Effacer le comptage</button>
            <button class="btn" id="inv-import">Importer un comptage…</button>
            <span class="small" id="inv-impact"></span>
          </div>
          <p class="small muted mt" id="inv-rien">Rien n'est modifié tant que tu ne cliques pas : le comptage reste à l'écran, et c'est toi qui décides de le passer en mouvements d'inventaire.</p>
        </div>`;
      $('#st-body').insertAdjacentHTML('beforeend', inventairesPassesHtml());
      bindDateFields($('#st-body'));
      brancherEtatPourLeComptable();
      const hid = $('#st-body input[name=countDate]');
      if (hid) hid.onchange = () => { s.countDate = hid.value || C.today(); drawInventory(); };
      // Changer de dépôt garde le comptage de chacun : on compte la réserve après le magasin, sans rien perdre.
      if ($('#inv-depot')) $('#inv-depot').onchange = e => {
        s.comptesParDepot = s.comptesParDepot || {};
        s.comptesParDepot[invDepot()] = s.counts; s.invDepot = e.target.value; s.counts = s.comptesParDepot[s.invDepot] || {};
        drawInventory();
      };
      majInventaire();
      $$('#st-body .inv-in').forEach(el => el.oninput = () => { s.counts[el.dataset.iid] = chiffreLisible(el) ? lireMontant(el.value) : ''; majInventaire(); if (compteInv.garde()) el.defaultValue = el.value; });
      $$('#st-body .inv-lot').forEach(el => { el.onchange = () => { s.lotsInv[el.dataset.iid] = el.value; garderLeComptage(); }; });
      if ($('#inv-q')) $('#inv-q').oninput = e => { s.invQ = e.target.value; s.inv.page = 1; sansPerdreLaFrappe(e.target, drawInventory); };
      if (!invEcoute) { invEcoute = true; ecouterLaDouchette($('#st-body'), compterAuRayon, () => !!$('#inv-scan')); preparerLeScanner(); }
      $('#inv-scanner').onclick = scannerLeRayon;
      brancherMenuDuTelephone('inv-plus');
      relireLeComptage();
      // (1.387.64, ENTACHATS-15) Effacer un comptage d'une centaine de lignes se faisait d'un toucher, sans retour : il laisse
      // désormais « Annuler » sous la main (ce qui se répare laisse un Annuler, 7.12.0) et dit combien de lignes il efface.
      // (1.390.358, essai C : « 53 pages à saisir à la main ») Le fichier de comptage rempli en rayon (ou la feuille
      // exportée ici, complétée) remplit la colonne « Compté ». Rien n'est enregistré : on relit, puis « Enregistrer les écarts ».
      $('#inv-import').onclick = async () => {
        let r;
        try { r = await bridge.openText({ title: 'Importer un comptage' }); } catch (e) { return toast(plainError(e), true); }
        if (!r || r.canceled) return;
        if (!r.ok) return infoDialog('Fichier illisible', r.motif);
        const c = C.comptageDepuisTableau(data, r.texte);
        const lignesDe = (l, dire) => l.slice(0, 8).map(x => `- ligne ${x.ligne} : ${dire(x)}`).join('\n') + (l.length > 8 ? `\n- … et ${pl(l.length - 8, 'autre ligne', 'autres lignes')}` : '');
        const inconnus = c.nonReconnus.length ? `\n\n${pl(c.nonReconnus.length, 'ligne ne nomme', 'lignes ne nomment')} aucun article suivi en stock (ni sa référence, ni son nom) ; ${c.nonReconnus.length > 1 ? 'elles restent' : 'elle reste'} de côté :\n${lignesDe(c.nonReconnus, x => `« ${x.texte} »`)}` : '';
        const illisibles = c.refus.length ? `\n\n${pl(c.refus.length, 'ligne', 'lignes')} sans quantité lisible :\n${lignesDe(c.refus, x => `${x.texte}, ${x.motif}`)}` : '';
        if (!c.articles) return infoDialog('Aucun article reconnu', `« ${r.nom} » ne donne le comptage d'aucun article suivi en stock. Il faut une colonne avec la référence ou le nom de l'article, et une avec la quantité comptée (« Compté », « Quantité »…).${inconnus}${illisibles}`);
        const dejaSaisis = Object.keys(c.comptes).filter(id => s.counts[id] !== '' && s.counts[id] != null && Number(s.counts[id]) !== c.comptes[id]).length;
        const msg = `« ${r.nom} » donne le comptage de ${pl(c.articles, 'article')}${invDepot() ? ` pour ${C.nomDepot(data, invDepot())}` : ''}, au ${C.fmtDate(s.countDate)}. ${c.articles > 1 ? 'Ils remplissent' : 'Il remplit'} la colonne « Compté » : rien n'est enregistré avant « Enregistrer les écarts ».`
          + (c.additionnes.length ? `\n\nSur plusieurs lignes, additionné : ${C.liste(c.additionnes)}.` : '')
          + (dejaSaisis ? `\n\n${pl(dejaSaisis, 'article déjà compté', 'articles déjà comptés')} à l'écran ${dejaSaisis > 1 ? 'prennent' : 'prend'} la quantité du fichier.` : '')
          + inconnus + illisibles;
        if (!await confirmDialog(msg, `Remplir ${pl(c.articles, 'article')}`, false, { titre: 'Importer ce comptage ?' })) return;
        const avant = { ...s.counts };
        Object.assign(s.counts, c.comptes);
        s.inv.page = 1;
        drawInventory();
        toastUndo(`Comptage importé : ${pl(c.articles, 'article')}.`, () => { s.counts = avant; drawInventory(); });
      };
      $('#inv-clear').onclick = () => {
        const avant = { ...s.counts }, n = Object.values(avant).filter(v => v !== '' && v != null).length;
        s.counts = {}; drawInventory();
        toastUndo(`Comptage effacé : ${pl(n, 'article compté', 'articles comptés')}.`, () => { s.counts = avant; drawInventory(); });
      };
      if ($('#inv-fait-ok')) $('#inv-fait-ok').onclick = () => { s.dernierInventaire = null; drawInventory(); };
      if ($('#inv-prevenir')) $('#inv-prevenir').onclick = () => {
        const x = s.dernierInventaire;
        const effet = x.valeur ? `soit ${C.money(Math.abs(x.valeur), company().currency)} ${x.valeur < 0 ? 'en moins' : 'en plus'} au coût moyen` : 'sans changement de la valeur du stock';
        // (1.319.0) L'état du stock compté part avec le message : le comptable le reprend comme inventaire.
        const e = envoyerEtatDuStock(x.date);
        // (1.357.5, bout en bout joué à la souris) Le message NOMME les écarts, un par ligne (dix au plus) : « 1 écart » ne
        // disait ni quel article ni combien, et le comptable n'a pas l'écran de l'inventaire pour le lire.
        const lignes = (x.lignes || []).slice(0, 10).map(r => `\n- ${r.label} : ${pct(r.book)} → ${pct(r.counted)}${r.unit ? ` ${C.uniteAccordee(Math.max(r.book, r.counted), r.unit)}` : ''} (${qteSignee(r.gap)}), ${moneySigne(r.value, company().currency)}`).join('')
          + ((x.lignes || []).length > 10 ? `\n… et ${pl(x.lignes.length - 10, 'autre écart', 'autres écarts')}.` : '');
        ecrireAuComptable(`Bonjour, j'ai fait l'inventaire du stock au ${C.fmtDate(x.date)} : ${pl(x.comptes, 'article compté', 'articles comptés')}, ${pl(x.ecarts, 'écart')}, ${effet}.${lignes}${lignes ? '\n' : ' '}Les mouvements d'inventaire sont enregistrés dans SkanFact${e ? `, et ${texteEtatDuStock(e)}` : '.'}`);
      };
      bindPager($('#st-body'), s.inv, () => drawInventory(), '#st-body');
      if ($('#inv-passes')) bindPager($('#inv-passes'), s.invPasses, () => drawInventory(), '#inv-passes');
      $$('#st-body [data-inv-decider]').forEach(b => b.onclick = async () => {
        const x = inventairesPasses().find(y => y.cle === b.dataset.invDecider); if (!x) return;
        const lignes = data.stockAdjustments.filter(a => x.ids.includes(a.id)).slice(0, 6)
          .map(a => `${((data.catalog || []).find(c => c.id === a.itemId) || {}).label || 'Article'} : ${qteSignee(Number(a.qty) || 0)}, ${moneySigne(valeurAnnoncee(a), company().currency)}`);
        // Une fenêtre de question est UN paragraphe : les écarts s'y lisent en une phrase, séparés, jamais collés.
        const reste = x.ids.length > 6 ? ` ; et ${pl(x.ids.length - 6, 'autre écart', 'autres écarts')}` : '';
        const r = await choiceDialog(`Valider l'inventaire du ${C.fmtDate(x.date)} ?`,
          `Écarts comptés : ${lignes.join(' ; ')}${reste}. Valider : ces écarts entrent dans le stock, et leur valeur dans ce que t'a coûté le mois. Refuser : ils s'effacent, le stock reste tel qu'il était — le comptage peut être refait.`,
          'Valider', 'Refuser', 'Plus tard');
        if (!r) return;
        if (r === 'a' && closedBlock(x.date, 'Cet inventaire')) return;
        try {
          const objets = await bridge.deciderInventaire(x.cle, r === 'a' ? 'valider' : 'refuser');
          objets.forEach(o => { const i = data.stockAdjustments.findIndex(a => a.id === o.cle);
            if (o.contenu === null) { if (i >= 0) data.stockAdjustments.splice(i, 1); } else if (i >= 0) data.stockAdjustments[i] = o.contenu; });
          toast(r === 'a' ? `Inventaire du ${C.fmtDate(x.date)} validé : ${pl(objets.length, 'écart')} dans le stock.` : `Inventaire du ${C.fmtDate(x.date)} refusé : ${pl(objets.length, 'écart')} effacé${sPl(objets.length)}, le stock n'a pas bougé.`);
          draw();
        } catch (e) { toast(plainError(e), true); }
      });
      $$('#st-body [data-inv-annuler]').forEach(b => b.onclick = async () => {
        const x = inventairesPasses().find(y => y.cle === b.dataset.invAnnuler); if (!x) return;
        if (closedBlock(x.date, 'Cet inventaire')) return;
        const dep = x.depotId && C.depotsDe(data).length > 1 ? ` (${C.nomDepot(data, x.depotId)})` : '';
        if (!await confirmDialog(`Annuler l'inventaire du ${C.fmtDate(x.date)}${dep} ? ${x.ids.length > 1 ? `Ses ${pl(x.ids.length, 'écart')} sont retirés` : 'Son écart est retiré'} : le stock revient à ce qu'il était avant le comptage.`, 'Annuler l\'inventaire', false, { titre: 'Annuler cet inventaire ?' })) return;
        const retires = data.stockAdjustments.filter(a => x.ids.includes(a.id));
        x.ids.forEach(id => forget('stockAdjustments', id, `Inventaire du ${C.fmtDate(x.date)}`));
        data.stockAdjustments = data.stockAdjustments.filter(a => !x.ids.includes(a.id));
        s.dernierInventaire = null; save(true); draw();
        toastUndo(`Inventaire du ${C.fmtDate(x.date)} annulé : ${pl(retires.length, 'écart')} retiré${sPl(retires.length)}.`, () => {
          // De nouveaux identifiants : les anciens sont marqués supprimés (trackDeletion) et ne reviendraient pas d'un autre poste.
          retires.forEach(a => data.stockAdjustments.push({ ...a, id: C.uid() }));
          save(true); draw();
        });
      });
      $('#inv-apply').onclick = async () => {
        // Le résumé se lit AVANT les mouvements : après eux, le stock compté et le stock théorique sont les mêmes.
        const { gaps, counted, value } = etatInventaire();
        if (!gaps.length) {
          if (!counted.length) return;
          const avant = { ...s.counts }, dep = invDepot();
          s.counts = {}; if (s.comptesParDepot) delete s.comptesParDepot[dep];
          drawInventory();
          return toastUndo(`${pl(counted.length, 'article compté', 'articles comptés')}, aucun écart : le stock est juste, rien n'avait à changer.`, () => { s.counts = avant; drawInventory(); });
        }
        // (1.390.399, S38) Un code-barres dans la case du compte : montré ici, ou sur la page où il est.
        const faux = gaps.find(r => C.quantiteImpossible(r.counted));
        if (faux && !$(`.inv-in[data-iid="${CSS.escape(faux.itemId)}"]`)) { s.invQ = ''; s.inv.page = Math.floor(etatInventaire().rows.findIndex(r => r.itemId === faux.itemId) / (rowsPerPage() || 1e9)) + 1; drawInventory(); }
        if (refuserQuantiteImpossible($$('#st-body .inv-in'))) return;
        if (licenceBlock('Créer les mouvements de cet inventaire', 'stock')) return;
        // (1.357.5, bout en bout joué à la souris : la farine comptée en fin de mois) La question dit CE QUI change et COMBIEN,
        // article par article (le dernier écran avant le geste récapitule), et ce que ça fait : ce qui manque a été utilisé
        // ou perdu, et sa valeur compte dans le coût du mois. Son bouton n'est pas rouge : le geste se corrige, il ne détruit rien.
        const lignesInv = gaps.slice(0, 6).map(r => `${r.label}${lotInv(r.itemId) ? ` (lot ${lotInv(r.itemId)})` : ''} : ${pct(r.book)} → ${pct(r.counted)}${r.unit ? ` ${C.uniteAccordee(Math.max(r.book, r.counted), r.unit)}` : ''} (${qteSignee(r.gap)})${voitCouts() ? `, ${moneySigne(r.value, company().currency)} ${r.coutEntree != null ? 'au coût de revient de sa fiche' : 'au coût moyen'}` : ''}`);
        const resteInv = gaps.length > 6 ? `\n… et ${pl(gaps.length - 6, 'autre article', 'autres articles')}.` : '';
        const effetInv = [gaps.some(r => r.gap < 0) ? 'ce qui manque compte comme utilisé ou perdu : sa valeur entre dans ce que t\'a coûté le mois' : '',
          gaps.some(r => r.gap > 0) ? 'ce qui est en plus revient dans le stock' : ''].filter(Boolean).join(' ; ');
        const depInv = invDepot();
        if (!await confirmDialog(`${depInv ? `Dépôt compté : ${C.nomDepot(data, depInv)}. Les autres dépôts ne bougent pas.\n\n` : ''}${lignesInv.join('\n')}${resteInv}\n\n${peutValiderInv() ? `Le stock de l'application devient ce que tu as compté ; ${effetInv}. Un mouvement d'inventaire se corrige comme n'importe quel ajustement.` : 'Tes écarts attendront la validation du propriétaire, d\'un administrateur ou de la comptabilité interne : le stock ne bouge qu\'à ce moment-là.'}`, 'Enregistrer',
          false, { titre: `Enregistrer l'inventaire du ${C.fmtDate(s.countDate)}${depInv ? ` (${C.nomDepot(data, depInv)})` : ''} ?` })) return;
        if (closedBlock(s.countDate, 'Cet inventaire')) return;
        const invId = C.uid(); // (1.388.29, ENTACHATS-15) un inventaire = un geste : il se relit et s'annule d'un coup
        const attend = !peutValiderInv();
        gaps.forEach(r => data.stockAdjustments.push({ id: C.uid(), createdAt: Date.now(), date: s.countDate, itemId: r.itemId, qty: r.gap,
          unitCost: r.coutEntree != null ? r.coutEntree : '', source: 'inventaire', inventaireId: invId, ...(attend ? { aValider: true } : {}), valeurInventaire: r.value, reference: '', ...(depInv ? { depotId: depInv } : {}), ...(lotInv(r.itemId) ? { lot: lotInv(r.itemId) } : {}), note: `Inventaire du ${C.fmtDate(s.countDate)}${depInv ? ` · ${C.nomDepot(data, depInv)}` : ''}` }));
        // (1.284.0, revue du Stock S6) Le résumé reste à l'écran : c'est lui que « Prévenir mon comptable » envoie.
        s.dernierInventaire = { date: s.countDate, comptes: counted.length, ecarts: gaps.length, valeur: value, attend,
          // (1.357.5) Les écarts eux-mêmes : le message au comptable les nomme (il n'a pas cet écran).
          lignes: gaps.map(r => ({ label: r.label, unit: r.unit, book: r.book, counted: r.counted, gap: r.gap, value: r.value })) };
        s.counts = {}; if (s.comptesParDepot) delete s.comptesParDepot[depInv]; save(true);
        toast(attend ? `${pl(gaps.length, 'écart')} enregistré${sPl(gaps.length)}, en attente de validation : le stock ne bouge qu'une fois validé.` : `${pl(gaps.length, 'écart')} enregistré${sPl(gaps.length)}`); draw();
      };
    }

    // (1.284.0, revue du Stock S1-S3) Le geste d'un article sous son seuil est de le COMMANDER, pas de saisir sa facture
    // d'achat (on payait avant d'avoir commandé) : un bon de commande fournisseur, au fournisseur de son dernier achat, à
    // son dernier prix, pour la quantité qui ramène au « stock à atteindre ». Un stock négatif garde l'achat oublié.
    const aCommanderParFournisseur = () => {
      const groupes = new Map();
      alerts.filter(r => r.kind !== 'negatif' && r.aCommander > 0).forEach(r => {
        const f = C.fournisseurDeLArticle(data, r.itemId);
        const cle = f && supplierById(f.supplierId) ? f.supplierId : '';
        if (!groupes.has(cle)) groupes.set(cle, []);
        groupes.get(cle).push(r);
      });
      return groupes;
    };
    // Le brouillon déjà ouvert chez ce fournisseur (pas encore parti), et ce qui le complète : un article déjà sur le bon voit
    // sa quantité grandir — deux lignes « Sable lavé » sur le même bon se liraient comme deux commandes.
    const brouillonChez = cle => cle ? commandesF().find(x => x.supplierId === cle && x.status === 'brouillon' && C.statutCommandeFournisseur(data, x) === 'brouillon') : null;
    const completer = (ouvert, rows) => {
      ouvert.lines = ouvert.lines || [];
      lignesDuBon(rows, ouvert).forEach(l => { const deja = ouvert.lines.find(x => x.itemId && x.itemId === l.itemId); if (deja) deja.qty = C.round3((Number(deja.qty) || 0) + l.qty); else ouvert.lines.push(l); });
    };
    const commanderTout = () => {
      const groupes = aCommanderParFournisseur();
      if (!groupes.size) return;
      // Un seul fournisseur : son brouillon ouvert se complète et s'ouvre (1.284.2, joué à la souris : le bouton ouvrait un
      // bon neuf à côté du brouillon du même fournisseur) ; sans brouillon, le bon se prépare à l'écran.
      if (groupes.size === 1) {
        const [[cle, rows]] = [...groupes];
        const ouvert = brouillonChez(cle);
        if (!ouvert) return ouvrirBon(bonDesArticles(rows, cle));
        if (licenceBlock('Préparer les bons de commande', 'stock')) return;
        completer(ouvert, rows); save(true);
        toast(`Brouillon ${ouvert.number} complété (${pl(rows.length, 'article')}) : relis-le, puis envoie-le.`);
        return navigate('#/commandef/' + ouvert.id);
      }
      if (licenceBlock('Préparer les bons de commande', 'stock')) return;
      // Un bon par fournisseur, en brouillon et numéroté : il se relit, puis part. Les articles sans fournisseur connu font
      // un bon à part, ouvert à l'écran : le fournisseur se choisit avant de l'enregistrer.
      // Un fournisseur qui a déjà un bon en brouillon (pas encore parti) le complète : un seul bon par fournisseur (1.284.2,
      // joué à la main : le gravier commandé d'un clic, puis « tout ce qui manque », faisaient deux bons chez le même).
      let n = 0, completes = 0;
      const sansTaux = [];
      [...groupes].filter(([cle]) => cle).forEach(([cle, rows]) => {
        const ouvert = brouillonChez(cle);
        if (ouvert) { completer(ouvert, rows); completes++; return; }
        const nouveau = bonDesArticles(rows, cle);
        nouveau.number = C.numeroSuivant(data, commandesF(), 'BCF', nouveau.date);
        commandesF().push(nouveau); n++;
        if (C.missingRate(nouveau, company())) sansTaux.push(supplierName(cle));
      });
      save(true);
      const sans = groupes.get('');
      const fait = [n ? `${pl(n, 'bon de commande', 'bons de commande')} préparé${sPl(n)} en brouillon` : '', completes ? `${pl(completes, 'brouillon')} déjà ouvert${sPl(completes)} complété${sPl(completes)}` : ''].filter(Boolean).join(', ');
      toast(`${fait.replace(/^./, c => c.toUpperCase())}, un bon par fournisseur : relis-les, puis envoie-les.${sansTaux.length ? ` Le taux de change reste à saisir chez ${C.liste(sansTaux)}.` : ''}${sans ? ` Reste ${pl(sans.length, 'article')} sans fournisseur connu : choisis-le sur ce bon.` : ''}`);
      if (sans) ouvrirBon(bonDesArticles(sans, '')); else { etatCF.onglet = 'commandes'; navigate('#/commandesf'); }
    };

    // (1.390.407) Pourquoi l'article est là : son seuil, ou ce qui est promis à des clients.
    const pourquoiBas = r => {
      const min = Number(r.minStock) || 0;
      if (r.kind === 'rupture') return `<span class="warn-text">Rupture : il n'en reste plus${r.promis ? `, et ${pct(r.promis)} ${r.promis > 1 ? 'sont promis' : 'est promis'} à des clients` : ''}.</span>`;
      if (r.promis > r.qty) return `<span class="warn-text">${promisDit(r.qty, r.promis)} à des clients : il en manque ${pct(C.round3(r.promis - r.qty))} pour les livrer.</span>`;
      if (r.promis > 0 && r.qty > min) return `${promisDit(r.qty, r.promis)} à des clients : ${r.promis === r.qty ? 'il n\'en reste plus à vendre' : `il en reste ${pct(C.round3(r.qty - r.promis))} à vendre, ${C.round3(r.qty - r.promis) === min ? 'pile à ton seuil' : 'sous ton seuil'}`}.`;
      return `${r.qty === min ? 'Pile au seuil d\'alerte' : 'Sous le seuil d\'alerte'}${r.promis > 0 ? `, et ${pct(r.promis)} ${r.promis > 1 ? 'sont promis' : 'est promis'} à des clients` : ''}.`;
    };
    // Ce qui est déjà commandé, avec sa date ; le lien et le numéro seulement pour qui lit les commandes fournisseurs.
    const enCommandeDit = r => {
      const l = r.enCommande || [];
      if (!l.length) return '';
      const lien = pageLisible('commandesf'), dit = l.map(x => { const quand = x.date && !x.brouillon ? `attendu${sPl(x.reste)} ${quandAttendu(x.date)}` : '';
        return lien ? `${pct(x.reste)} — <a href="#/commandef/${h(x.id)}">${h(x.number || 'brouillon')}</a>${quand && `, ${quand}`}` : `${pct(x.reste)} ${quand || 'sans date'}`; }).join(', ');
      return `<div class="small muted" data-en-commande>Déjà en commande : ${dit}</div>`;
    };
    const boutonTransferer = (r, t) => `<button class="btn btn-sm" data-transferer="${h(r.itemId)}" data-de="${h(t.de)}" data-vers="${h(t.vers)}" data-qte="${t.qty}">Transférer…</button>`;
    const quantiteDite = r => `<strong>${pct(r.aCommander)}</strong>${r.temps && r.temps.pourLaLivraison && r.aCommander === r.temps.aCommander ? `<div class="small muted">ce qui part en ${pl(r.temps.delai.jours, 'jour')}</div>` : ''}`;
    const boutonAlerte = r => {
      const t = r.kind === 'depotBas' && peutEcrireDossier('stockAdjustments') ? transfertVers(r) : null;
      if (t) return boutonTransferer(r, t);
      if (r.aCommander > 0 && peutEcrireDossier('supplierOrders')) return `<button class="btn btn-sm" data-commander="${h(r.itemId)}">Commander…</button>`;
      return (r.enCommande || []).length && pageLisible('commandesf') ? `<button class="btn btn-sm" data-voir-commande="${h(r.enCommande[0].id)}">Voir la commande</button>` : '<span class="muted">—</span>';
    };
    const tempsDeLaLigne = r => (tempsDit(r.temps) ? `<div class="small muted" data-temps>${tempsDit(r.temps)}</div>` : '');
    function drawAlerts() { C.enLot(dessinerAlertes); }
    function dessinerAlertes() {
      // (1.387.58, issue 13, ENTACHATS-14) Les lots qui périment se lisent ici aussi (l'onglet disait « Rien à signaler » à neuf
      // jours de la péremption d'un lot de yaourts) ; « À faire » les annonçait déjà.
      const perimes = C.lotsAPerimer(data, C.today(), 30);
      s.perimes = s.perimes || { page: 1 };
      const pePage = paginate(perimes, s.perimes);
      // (1.390.408) Ceux qu'aucun seuil n'annonce, et qui manqueront avant qu'une livraison n'arrive : à part, comme les lots.
      const bientot = C.vontManquer(data);
      s.bientot = s.bientot || { page: 1 };
      const biPage = paginate(bientot, s.bientot);
      const alPage = paginate(alerts, s.alertes);
      const groupes = aCommanderParFournisseur();
      const nbArt = [...groupes.values()].reduce((a, x) => a + x.length, 0);
      $('#st-body').innerHTML = `
        <div class="panel"><div class="st-alertes-tete" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2>Ce qui demande ton attention ${info('stk.alerts')}</h2>
          ${nbArt > 1 && peutEcrireDossier('supplierOrders') ? `<button class="btn btn-primary btn-sm" id="st-cmd-tout">Commander tout ce qui manque (${pl(nbArt, 'article')}${groupes.size > 1 ? `, ${groupes.size} bons` : ''})</button>` : ''}</div>
          ${alerts.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Article</th><th>Problème</th><th class="r">En stock</th><th class="r">Seuil</th><th class="r">À commander</th><th></th></tr></thead><tbody>
            ${alPage.rows.map(r => `<tr class="clickable ${estNegatif(r) ? 'row-warn' : ''}" data-see="${h(r.itemId)}">
              <td><strong>${h(r.label)}</strong>${r.location ? `<div class="small muted">${h(r.location)}</div>` : ''}</td>
              <td data-tel-phrase>${r.kind === 'negatif' ? '<span class="warn-text">Stock négatif — tu as vendu plus que tu n\'as acheté. Un achat manque, ou une quantité a été saisie de travers.</span>'
                : r.kind === 'negatifDepot' ? `<span class="warn-text" data-negatif-depot>Négatif dans un dépôt : ${direNegatifDepots(r, r.unit)}. Ce dépôt a sorti ce qu'il n'avait pas${r.depotsPourvus.length ? ` ; ${pct(r.depotsPourvus[0].qty)} sont dans ${h(r.depotsPourvus[0].nom)}` : ''}. Un transfert ou une entrée manque, ou une pièce a pris le mauvais dépôt.</span>`
                : r.kind === 'depotBas' ? pourquoiDepot(r)
                : `${pourquoiBas(r)}${tempsDeLaLigne(r)}${r.depotsBas.length ? `<div class="small muted">${r.depotsBas.map(depotBasDit).join(' · ')}</div>` : ''}`}${enCommandeDit(r)}</td>
              <td class="r nw">${qtyCell(r)}</td>
              <td class="r nw">${r.minStock ? pct(r.minStock) : '<span class="muted">—</span>'}</td>
              <td class="r nw">${estNegatif(r) || (r.kind === 'depotBas' && !r.aCommander) ? '<span class="muted">—</span>' : quantiteDite(r)}</td>
              <td class="r">${/* Un seul bouton par ligne (règle 7.29.0) ; un stock négatif ne s'ajuste jamais (règle 4.0.0) : c'est
                   un achat oublié. Sous le seuil, le geste est le bon de commande (1.284.0). La ligne ouvre la fiche. */''}${r.kind === 'negatif'
                ? `<button class="btn btn-sm" data-achat="${h(r.itemId)}" data-qte="${C.round3(Math.abs(r.qty))}">Saisir l'achat oublié…</button>`
                : r.kind === 'negatifDepot' ? (r.depotsPourvus.length && peutEcrireDossier('stockAdjustments')
                  ? `<button class="btn btn-sm" data-transferer="${h(r.itemId)}" data-de="${h(r.depotsPourvus[0].depotId)}" data-vers="${h(r.negatifDepots[0].depotId)}" data-qte="${C.round3(Math.min(r.depotsPourvus[0].qty, Math.abs(r.negatifDepots[0].qty)))}">Transférer…</button>` : '<span class="muted">—</span>')
                /* (1.390.407) Pile au seuil, sans commande en cours, il n'y a rien à commander ni à voir : le bouton cherchait une commande
                   qui n'existe pas, et tout l'onglet restait vide. */
                : boutonAlerte(r)}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(alPage.pg, { noun: 'article' })}`
            : `<div class="empty">${perimes.length || bientot.length ? 'Aucun stock négatif, aucun article sous son seuil.' : 'Rien à signaler : aucun stock négatif, aucun article sous son seuil, aucun lot qui périme dans les 30 jours.'}</div>`}
        </div>
        ${bientot.length ? `<div class="panel" id="st-bientot"><h2>Vont manquer avant la prochaine livraison ${info('stk.temps')}</h2>
          <div class="scroll-x"><table class="list compact"><thead><tr><th>Article</th><th>Ce qu'il en reste</th><th class="r">En stock</th><th class="r">À commander</th><th></th></tr></thead><tbody>
          ${biPage.rows.map(r => `<tr class="clickable" data-see="${h(r.itemId)}"><td><strong>${h(r.label)}</strong>${r.location ? `<div class="small muted">${h(r.location)}</div>` : ''}</td>
            <td data-tel-phrase>${tempsDit(r.temps)}${enCommandeDit(r)}</td><td class="r nw">${qtyCell(r)}</td><td class="r nw">${quantiteDite(r)}</td><td class="r">${boutonAlerte(r)}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(biPage.pg, { noun: 'article' })}</div>` : ''}
        ${perimes.length ? `<div class="panel" id="st-peremption"><h2>Lots qui périment dans les 30 jours</h2>
          <div class="scroll-x"><table class="list compact"><thead><tr><th>Article</th><th>Lot</th><th>Périme le</th><th class="r">En stock</th></tr></thead><tbody>
          ${pePage.rows.map(x => `<tr class="clickable ${x.perime ? 'row-warn' : ''}" data-see="${h(x.itemId)}"><td><strong>${h(x.label)}</strong></td><td>${h(x.lot)}</td>
            <td class="nw">${x.perime ? `<span class="warn-text">périmé depuis le ${C.fmtDate(x.peremption)}</span>` : `${C.fmtDate(x.peremption)} · dans ${pl(Math.max(0, C.daysBetween(C.today(), x.peremption)), 'jour')}`}</td>
            <td class="r nw">${pct(x.qty)}${uniteHtml(x.qty, x.unit)}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(pePage.pg, { noun: 'lot' })}</div>` : ''}`;
      bindPager($('#st-body'), s.alertes, () => drawAlerts(), '#st-body');
      // Le second pager (les lots) se rebranche sur son panneau, après : ses boutons appartiennent à sa liste.
      if ($('#st-bientot')) bindPager($('#st-bientot'), s.bientot, () => drawAlerts(), '#st-bientot');
      if ($('#st-peremption')) bindPager($('#st-peremption'), s.perimes, () => drawAlerts(), '#st-peremption');
      // L'achat oublié d'un stock négatif : au moins ce qui manque pour revenir à zéro (1.284.2, joué à la main : 1 seau
      // proposé pour -3, le stock restait négatif après l'achat).
      $$('#st-body [data-achat]').forEach(b => b.onclick = e => { e.stopPropagation(); navigate(`#/achat/new/-/facture/-/article/${b.dataset.achat}${Number(b.dataset.qte) > 0 ? '/' + b.dataset.qte : ''}`); });
      $$('#st-body [data-transferer]').forEach(b => b.onclick = e => { e.stopPropagation(); transfertForm(b.dataset.transferer, () => draw(), { de: b.dataset.de, vers: b.dataset.vers, qty: Number(b.dataset.qte) || '' }); });
      $$('#st-body [data-commander]').forEach(b => b.onclick = e => {
        e.stopPropagation();
        ouvrirBonArticle(b.dataset.commander);
      });
      if ($('#st-cmd-tout')) $('#st-cmd-tout').onclick = commanderTout;
      $$('#st-body [data-voir-commande]').forEach(b => b.onclick = e => { e.stopPropagation(); navigate('#/commandef/' + b.dataset.voirCommande); });
      $$('#st-body [data-en-commande] a').forEach(a2 => a2.onclick = e => e.stopPropagation());
      $$('#st-body tr[data-see]').forEach(tr => tr.onclick = () => navigate('#/article/' + tr.dataset.see));
    }

    function drawSerials() {
      const serialized = C.serializedItems(data);
      const q = s.ser.q.trim().toLowerCase();
      const all = C.serialList(data, { status: s.ser.status })
        .filter(x => !q || C.correspondRecherche(`${x.serial || ''} ${x.itemLabel || ''} ${x.clientName || ''}`, q));
      const paged = paginate(all, s.ser);
      const gaps = C.serialGaps(data), pris = C.numerosReserves(data);
      $('#st-body').innerHTML = `
        ${gaps.length ? `<div class="warn-box mb"><b>Les deux comptes ne disent pas la même chose</b> ${info('ser.gap')}
          <p class="small">${gaps.map(g => `<b>${h(g.label)}</b> : ${h(C.phraseEcartSeries(g))}`).join(' · ')}. Un numéro n'a pas été saisi à l'entrée, ou pas attribué à la sortie.</p></div>` : ''}
        <div class="panel"><h2>Numéros de série ${info('ser.list')}</h2>
          ${serialized.length ? `<div class="filters">
            <input type="search" id="se-q" placeholder="Rechercher : numéro, article, client…" value="${h(s.ser.q)}">
            <select id="se-st"><option value="">Tous les états</option>${C.SERIAL_STATUSES.map(([v, l]) => `<option value="${v}" ${s.ser.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <span class="small muted">${pl(all.length, 'numéro')}</span>
          </div>
          ${all.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Numéro</th><th>Article</th><th>État</th><th>Entré le</th><th>Client</th><th>Livré le</th><th>Garantie</th><th></th></tr></thead><tbody>
            ${paged.rows.map(x => `<tr>
              <td><strong>${h(x.serial)}</strong></td><td>${h(x.itemLabel)}</td>
              <td>${pris.has(x.id) ? 'Réservé, sur un brouillon' : h(C.serialStatusLabel(x.status))}</td>
              <td class="nw">${C.fmtDate(x.inDate)}</td>
              <td>${x.clientId ? `<a href="#/client/${h(x.clientId)}">${h(x.clientName)}</a>` : '<span class="muted">—</span>'}</td>
              <td class="nw">${x.outDate ? C.fmtDate(x.outDate) : '<span class="muted">—</span>'}</td>
              <td class="nw">${!x.warrantyEndDate ? '<span class="muted">—</span>'
                : x.expired ? `<span class="muted">expirée le ${C.fmtDate(x.warrantyEndDate)}</span>`
                : `<span class="${x.warrantyEndingSoon ? 'warn-text' : 'ok-text'}">jusqu'au ${C.fmtDate(x.warrantyEndDate)}</span>`}</td>
              <td class="r"><button class="btn btn-sm" data-ser="${h(x.id)}">Modifier</button></td></tr>`).join('')}
          </tbody></table></div>
          ${paged.pg ? pagerBar(paged.pg, { noun: 'numéro' }) : ''}`
            : '<div class="empty">Aucun numéro ne correspond.</div>'}`
            : `<div class="empty">
                <p><b>Aucun article n'est suivi par numéro de série.</b> C'est utile pour du matériel garanti :
                tu sauras qui a quoi, depuis quand, et jusqu'à quand c'est couvert.</p>
                ${peutEcrireDossier('catalog') ? `<div class="inline" style="justify-content:center;margin-top:10px">
                  ${data.catalog.length ? '<button class="btn btn-primary" id="ser-pick">Choisir un article à suivre…</button>' : ''}
                  <button class="btn${data.catalog.length ? ' btn-ghost' : ' btn-primary'}" id="ser-new">+ Nouvel article suivi</button>
                </div>` : '<p>Le suivi par numéro se coche sur la fiche de l\'article, par le propriétaire ou un administrateur.</p>'}</div>`}
        </div>`;
      if ($('#se-q')) $('#se-q').oninput = e => { s.ser.q = e.target.value; s.ser.page = 1; sansPerdreLaFrappe(e.target, drawSerials); };
      if ($('#se-st')) $('#se-st').onchange = e => { s.ser.status = e.target.value; s.ser.page = 1; drawSerials(); };
      // L'état vide expliquait le geste en prose et laissait retraverser l'application de mémoire.
      if ($('#ser-pick')) $('#ser-pick').onclick = () => choisirArticleASuivre(() => render());
      // « + Nouvelle prestation suivie » ouvrait une fiche VIERGE, cases décochées : le bouton promettait
      // un suivi que le formulaire ne posait pas (10.12.0, H-E27). La fiche arrive suivie, par numéro.
      if ($('#ser-new')) $('#ser-new').onclick = () => catalogForm(articleNeuf({ tracked: true, serialized: true }), it => { if (it) render(); }, { creation: true, titre: 'Nouvel article suivi par numéro' });
      $$('#st-body [data-ser]').forEach(b => b.onclick = () => { const x = data.serials.find(y => y.id === b.dataset.ser); if (x) serialForm(x, () => draw()); });
      bindPager($('#st-body'), s.ser, () => drawSerials(), '#st-body');
    }

    const bindStHead = () => {
      if ($('#st-adj')) $('#st-adj').onclick = () => adjustForm(null, () => draw());
      if ($('#se-add')) $('#se-add').onclick = () => serialIntakeForm(null, () => draw());
      $('#st-war').onclick = () => navigate('#/garanties');
      // Les dépôts (brique 94) : le principal se renomme ; les autres s'ajoutent. Un dépôt qui a du stock ne se retire pas.
      if ($('#st-transfert')) $('#st-transfert').onclick = () => transfertForm(null, () => draw());
      if ($('#st-depots')) $('#st-depots').onclick = () => {
        const lignes = C.depotsDe(data).map(d => ({ ...d }));
        modal(`<h2>Dépôts ${info('dep.depots')}</h2>
          <p class="small muted">Là où ta marchandise est rangée. Tant qu'il n'y en a qu'un, SkanFact n'en parle pas.</p>
          <div id="dep-lignes"></div>
          <button type="button" class="btn btn-sm mt" id="dep-add">+ Dépôt</button>
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="dep-ok">Enregistrer</button></div>`,
        (root, fermer) => {
          const dessiner = () => {
            // (1.390.403) Un dépôt qui roule : cocher « véhicule » montre sa plaque ; ce qu'on y charge part avec un bon de sortie.
            $('#dep-lignes', root).innerHTML = lignes.map((d, i) => `<label class="field">${i === 0 ? 'Dépôt principal' : 'Dépôt'}<input type="text" data-dep="${i}" value="${h(d.nom)}" placeholder="Magasin de Sfax"></label>${i === 0 ? '' : `
              <label class="check"><input type="checkbox" data-dep-veh="${i}" ${d.vehicule ? 'checked' : ''}> C'est un véhicule (camion, fourgon) ${info('dep.bon')}</label>
              <div class="grid-2" data-dep-camion="${i}" ${d.vehicule ? '' : 'hidden'}><label class="field">Plaque d'immatriculation<input type="text" data-dep-plaque="${i}" value="${h(d.plaque || '')}" autocomplete="off" placeholder="123 TU 4567"></label>
                <label class="field">Chauffeur (facultatif)<input type="text" data-dep-chauffeur="${i}" value="${h(d.chauffeur || '')}" autocomplete="off"></label></div>`}`).join('');
            $$('[data-dep]', root).forEach(el => { el.oninput = () => { lignes[Number(el.dataset.dep)].nom = el.value; }; });
            $$('[data-dep-plaque]', root).forEach(el => { el.oninput = () => { lignes[Number(el.dataset.depPlaque)].plaque = el.value; }; });
            $$('[data-dep-chauffeur]', root).forEach(el => { el.oninput = () => { lignes[Number(el.dataset.depChauffeur)].chauffeur = el.value; }; });
            $$('[data-dep-veh]', root).forEach(el => { el.onchange = () => { const i = Number(el.dataset.depVeh); lignes[i].vehicule = el.checked; $(`[data-dep-camion="${i}"]`, root).hidden = !el.checked; if (el.checked) $(`[data-dep-plaque="${i}"]`, root).focus(); }; });
          };
          dessiner();
          $('#dep-add', root).onclick = () => { lignes.push({ id: C.uid(), nom: '' }); dessiner(); $$('[data-dep]', root).pop().focus(); };
          $('#dep-ok', root).onclick = () => {
            const noms = lignes.map(d => String(d.nom || '').trim());
            if (noms.slice(1).some(n => !n)) return toast('Donne un nom à chaque dépôt (ou n\'ajoute pas celui qui reste vide).', true);
            if (new Set(noms.map(n => n.toLowerCase())).size !== noms.length) return toast('Deux dépôts portent le même nom : un nom désigne un seul dépôt.', true);
            data.depotPrincipalNom = noms[0] === 'Dépôt principal' ? '' : noms[0];
            // (1.390.402) Renommer un dépôt ne touche que son nom : le reste de sa fiche le suit (il se perdait à chaque « Enregistrer »).
            data.depots = lignes.slice(1).map(({ vehicule, plaque, chauffeur, ...d }, i) => ({ ...d, nom: noms[i + 1],
              ...(vehicule ? { vehicule: true, plaque: String(plaque || '').trim(), chauffeur: String(chauffeur || '').trim() } : {}) }));
            save(true); fermer(); toast('Dépôts enregistrés'); render(true);
          };
        });
      };
      if ($('#st-csv')) $('#st-csv').onclick = exportStock;
      if ($('#st-scanner')) { $('#st-scanner').onclick = () => scannerPhoto(); preparerLeScanner(); }
      brancherMenuDuTelephone('st-plus');
      if ($('#st-new')) $('#st-new').onclick = () => catalogForm(articleNeuf({ tracked: true }), it => { if (it) render(); }, { creation: true, titre: 'Nouvel article suivi' });
      if ($('#st-pick')) $('#st-pick').onclick = () => choisirArticleAStocker(it => { if (it) render(); });
    };
    const draw = dansUnLot(() => {
      $('#st-head').innerHTML = stHead(); bindStHead(); poserGuideMoi();
      if (!items.length) { $('#st-body').innerHTML = ''; return; }
      drawResume();
      if (s.tab === 'series') return drawSerials();
      if (s.tab === 'mouvements') return drawMoves();
      relireAlertes();
      if (s.tab === 'inventaire') return drawInventory();
      if (s.tab === 'alertes') return drawAlerts();
      drawState();
    });
    $$('#st-tabs button').forEach(b => b.onclick = () => {
      s.tab = b.dataset.tab;
      marquerOnglet();
      draw();
    });
    // Le bouton exportait l'état du stock quel que soit l'onglet ouvert : depuis « Mouvements », on
    // demandait le journal et on recevait l'inventaire, sans un mot. Un export suit ce qu'on regarde.
    const colsDispo = (dispo, de) => [
      ...(dispo.reserve ? [{ label: 'Promis', type: 'qte', get: r => de(r).promis }, { label: 'Disponible', type: 'qte', get: r => de(r).disponible }] : []),
      ...(dispo.arrive ? [{ label: 'Arrive', type: 'qte', get: r => de(r).attendu }, { label: 'Attendu le', type: 'date', get: r => (de(r).arrive.find(a => a.date) || {}).date || '' }] : [])];
    const ST_EXPORTS = {
      // (1.390.356, essai C) L'export suit l'écran : avec deux dépôts ou plus, une colonne par dépôt ; filtré sur un dépôt,
      // sa quantité et sa valeur (celles de l'écran), le total de tous les dépôts à côté. Il n'en disait que le total.
      etat: () => {
        const deps = C.depotsDe(data);
        const dep = deps.length > 1 && deps.some(d => d.id === s.depot) ? s.depot : '';
        const qteDe = (r, id) => (C.stockParDepot(data, r.itemId).find(x => x.depotId === id) || { qty: 0 }).qty;
        const parDepot = !dep && deps.length > 1 ? deps.map(d => ({ label: d.nom, type: 'qte', get: r => qteDe(r, d.id) })) : [];
        const lignes = C.stockTotals(data).rows, dispo = C.enLot(() => disponibles(lignes, dep));
        return {
          nom: `stock-${dep ? C.nomDepot(data, dep).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' : ''}${C.today()}.csv`,
          rows: lignes, cols: [
            { key: 'label', label: 'Article' }, { key: 'location', label: 'Emplacement' },
            ...(dep ? [{ label: C.nomDepot(data, dep), type: 'qte', get: r => qteDe(r, dep) }] : parDepot),
            { key: 'qty', label: dep || parDepot.length ? 'Tous dépôts' : 'En stock', type: 'qte' }, ...colsDispo(dispo, r => dispo.de.get(r.itemId)), { key: 'unit', label: 'Unité' },
            { key: 'minStock', label: 'Seuil', type: 'qte' }, ...(voitCouts() ? [{ key: 'cmp', label: 'Coût moyen', type: 'money' },
              { label: dep ? 'Valeur du dépôt' : 'Valeur', type: 'money', get: r => dep ? Math.max(0, C.round3(qteDe(r, dep) * r.cmp)) : Math.max(0, r.value) }] : []),
            { key: 'unitPrice', label: 'Prix de vente', type: 'money' }]
        };
      },
      mouvements: () => ({
        nom: `mouvements-stock-${s.year}.csv`,
        rows: C.stockJournal(data, { from: `${s.year}-01-01`, to: `${s.year}-12-31` }), cols: [
          { key: 'date', label: 'Date', type: 'date' }, { key: 'label', label: 'Article' },
          { label: 'Origine', get: m => C.moveSourceLabel(m.source, m) }, { label: 'Référence', get: refMouvement },
          { key: 'note', label: 'Note' }, { key: 'qty', label: 'Quantité', type: 'qte' },
          ...(voitCouts() ? [{ key: 'unitApplied', label: 'Coût unitaire', type: 'money' }] : []), { key: 'qtyAfter', label: 'Stock après', type: 'qte' }]
      }),
      series: () => ({
        nom: `numeros-serie-${C.today()}.csv`, rows: C.serialList(data, { status: s.ser.status }), cols: [
          { key: 'serial', label: 'Numéro' }, { key: 'itemLabel', label: 'Article' },
          { label: 'Statut', get: x => C.serialStatusLabel(x.status) }, { key: 'clientName', label: 'Client' },
          { key: 'inDate', label: 'Entrée', type: 'date' }, { key: 'outDate', label: 'Sortie', type: 'date' },
          { key: 'warrantyEndDate', label: 'Fin de garantie', type: 'date' }]
      }),
      // (1.390.358, essai C) La feuille de comptage : la référence et l'emplacement, rangée par emplacement (on la remplit en
      // parcourant les allées) ; complétée, elle se réimporte par « Importer un comptage… » (la colonne « Compté »).
      inventaire: () => ({
        nom: `inventaire-${s.countDate}.csv`, rows: (() => {
          const fiche = new Map((data.catalog || []).map(c => [c.id, c]));
          return C.inventoryDiff(data, s.counts, s.countDate, invDepot()).map(r => ({ ...r, code: (fiche.get(r.itemId) || {}).code || '', location: (fiche.get(r.itemId) || {}).location || '' }))
            .sort((a, b) => (a.location || '\uffff').localeCompare(b.location || '\uffff', 'fr') || (a.label || '').localeCompare(b.label || '', 'fr'));
        })(), cols: [
          { key: 'code', label: 'Référence' }, { key: 'label', label: 'Article' }, { key: 'location', label: 'Emplacement' }, { key: 'unit', label: 'Unité' },
          { key: 'book', label: 'Selon SkanFact', type: 'qte' }, { key: 'counted', label: 'Compté', type: 'qte' },
          { key: 'gap', label: 'Écart', type: 'qte' }, { key: 'value', label: 'Valeur de l\'écart', type: 'money' }]
      }),
      alertes: () => { const lignes = [...C.stockAlerts(data), ...C.vontManquer(data)], dispo = C.enLot(() => disponibles(lignes)); return {
        nom: `a-recommander-${C.today()}.csv`, rows: lignes, cols: [
          { key: 'label', label: 'Article' }, { key: 'location', label: 'Emplacement' },
          { label: 'Problème', get: r => ({ negatif: 'Stock négatif', negatifDepot: 'Négatif dans un dépôt', rupture: 'Rupture', bas: 'Sous le seuil', bientot: 'Va manquer avant la prochaine livraison' })[r.kind]
            || r.depotsBas.map(x => `${x.nom} : ${pct(x.qty)} pour un minimum de ${pct(x.min)}`).join(', ') },
          { key: 'qty', label: 'En stock' }, ...colsDispo(dispo, r => dispo.de.get(r.itemId)),
          { key: 'minStock', label: 'Seuil' },
          ...(lignes.some(r => r.temps) ? [{ label: 'Jours de stock', get: r => (r.temps ? r.temps.jours : '') }] : []),
          { label: 'À commander', get: r => estNegatif(r) ? '' : r.aCommander }]
      }; }
    };
    async function exportStock() {
      const e = (ST_EXPORTS[s.tab] || ST_EXPORTS.etat)();
      if (!e.rows.length) return toast('Rien à exporter dans cet onglet.', true);
      const f = await bridge.saveText(e.nom, C.toCsv(e.rows, e.cols));
      if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
    };
    draw();
  };

  // (1.284.0, revue du Stock S4-S5) La fiche d'un article dans la nouvelle DA : chemin, titre, phrase, quatre chiffres, et ce
  // qui décide d'une commande — d'où il vient (le dernier achat : fournisseur, prix, date) et combien il se vend (12 mois).
  // L'historique des mouvements se pagine (règle des listes) ; un seul bouton principal : l'étape suivante.
  const ficheArticle = { id: '', page: 1 };
  // La pièce d'où vient un mouvement, la même porte pour la fiche et pour Stock › Mouvements (une réception y ouvrait une page vide).
  const pageDuMouvement = m => `${m.source === 'achat' ? '#/achat/' : m.source === 'reception' ? '#/reception/' : '#/doc/'}${m.docId}`;
  routes.article = (parts) => {
    const item = data.catalog.find(c => c.id === parts[0]);
    if (!item) return navigate('#/stock');
    if (ficheArticle.id !== item.id) Object.assign(ficheArticle, { id: item.id, page: 1, promis: { page: 1 } });
    const cur = company().currency;
    const st = C.stockOf(data, item.id);
    const moves = st.moves.slice().reverse();
    // Le négatif d'un seul dépôt a son bandeau à lui (plus bas) : l'alerte de la fiche reste celle du total ou du seuil.
    const alerte = item.tracked ? C.stockAlerts(data).find(r => r.itemId === item.id && r.kind !== 'negatifDepot') : null;
    const dernier = C.fournisseurDeLArticle(data, item.id);
    const fourn = dernier ? supplierById(dernier.supplierId) : null;
    const t = C.today();
    const ilYaUnAn = new Date(Date.parse(t) - 365 * 86_400_000).toISOString().slice(0, 10);
    const vendu = C.ventesDeLArticle(data, company(), item.id, ilYaUnAn, t);
    const unite = q => uniteHtml(q, st.unit);
    // (1.390.408) Un dépôt sous son minimum se remplit d'abord par un autre ; et ce qui manquera avant la prochaine livraison se commande maintenant.
    const temps = item.tracked && !item.archived ? C.commandeATemps(data, item.id) : null, bientot = aCommanderMaintenant(temps) && peutEcrireDossier('supplierOrders');
    const versDepot = alerte && alerte.kind === 'depotBas' && peutEcrireDossier('stockAdjustments') ? transfertVers(alerte) : null;
    const principal = alerte && alerte.kind === 'negatif' ? ['art-achat', 'Saisir l\'achat oublié…'] : versDepot ? ['transfert', 'Transférer…']
      : (alerte && alerte.aCommander > 0) || bientot ? ['art-commander', 'Commander…'] : ['adj-item', '+ Mouvement'];
    // Un seul dépôt trop bas a son bandeau : le chiffre du total, lui, va bien.
    const duTotal = alerte && alerte.kind !== 'depotBas' ? alerte : null, delai = fourn ? C.delaiFournisseur(data, fourn.id) : null;
    const enCmd = alerte && alerte.enCommande ? alerte.enCommande.reduce((a, x) => a + x.reste, 0) : 0;
    // (1.390.407) Ce qu'il en reste à vendre, à qui le reste est promis, et ce qui arrive : la carte n'est là que si elle a quelque chose à dire.
    const dispo = item.tracked ? stockDit(item.id) : null, lesPromesses = dispo ? dispo.promesses : [];
    const lesCommandes = !pageCachee('doc'), lesBonsF = pageLisible('commandesf');
    const bouton = (id, txt) => `<button class="btn ${principal[0] === id ? 'btn-primary' : ''}" id="${id}">${txt}</button>`;
    const chiffreA = (lbl2, val, sous, ton, aide) => `<div class="mg-chiffre"><span class="mu">${lbl2}${aide ? ' ' + info(aide) : ''}</span><b class="${ton || ''}">${val}</b><small>${sous}</small></div>`;
    const marge = C.round3(st.unitPrice - st.cmp);
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<a href="#/stock">Stock</a>${ICONE_CHEVRON}<span>${h(item.label)}</span></div>
        <h1>${h(item.label)}</h1>
        <p class="sous">${[item.code ? 'réf. ' + h(item.code) : '', item.location ? h(item.location) : '', item.unit === 'u' ? 'compté à l\'unité' : item.unit ? 'unité : ' + h(item.unit) : '', item.tracked ? 'suivi en stock' : 'non suivi en stock'].filter(Boolean).join(' · ')}</p></div>
        <div class="actions">${backButton('#/stock')}<button class="btn" id="edit-item">Modifier l'article</button>
          ${C.depotsDe(data).length > 1 ? bouton('transfert', 'Transférer…') : ''}
          ${principal[0] !== 'adj-item' && principal[0] !== 'transfert' ? bouton(principal[0], principal[1]) : ''}${bouton('adj-item', '+ Mouvement')}</div></div>
      <div class="lf mg ca art">
      ${C.depotsDe(data).length > 1 ? `<p class="small mb" id="art-depots">Par dépôt ${info('dep.depots')} : ${C.stockParDepot(data, item.id).map(x => `<b>${h(x.nom)}</b> ${pct(x.qty)}${unite(x.qty)}${(b => (b ? ` <span class="warn-text">(minimum ${pct(b.min)})</span>` : ''))(st.depotsBas.find(d => d.depotId === x.depotId))}`).join(' · ')}</p>` : ''}
      ${item.parLot ? `<p class="small mb" id="art-lots">Par lot ${info('lot.parLot')} : ${C.stockParLot(data, item.id).map(x => `<b>${h(x.lot || 'sans lot')}</b> ${pct(x.qty)}${unite(x.qty)}${x.peremption ? ` <span class="${x.peremption < C.today() ? 'warn-text' : 'muted'}">(${x.peremption < C.today() ? 'périmé le' : 'périme le'} ${C.fmtDate(x.peremption)})</span>` : ''}`).join(' · ') || 'rien en stock'}</p>` : ''}
      ${/* (1.390.41, issue 5 ENTACHATS-24) Le bandeau d'alerte commun, comme le retard d'un client : un panneau posé à la main ne disait pas « alerte ». */''}
      ${st.negative ? `<div class="banner danger" id="art-negatif"><span><b>Stock négatif</b> — d'après les pièces saisies, il en reste <b>${pct(st.qty)}</b>, ce qui est impossible. Il manque une entrée : un achat non saisi, une quantité mal recopiée, ou un stock de départ oublié. Corrige la pièce en cause plutôt que d'ajuster, sinon l'erreur restera dans les chiffres.</span></div>` : ''}
      ${st.negatifDepots.length ? `<div class="banner danger" id="art-negatif-depot"><span><b>Négatif dans un dépôt</b> — ${direNegatifDepots(st, st.unit)}, ce qui est impossible, même si le total tient${st.depotsPourvus.length ? ` (${pct(st.depotsPourvus[0].qty)}${unite(st.depotsPourvus[0].qty)} dans ${h(st.depotsPourvus[0].nom)})` : ''}. Un transfert ou une entrée manque, ou une pièce a pris le mauvais dépôt : « Transférer… » ramène la marchandise.</span></div>` : ''}
      ${alerte && alerte.kind === 'depotBas' ? `<div class="banner warn" id="art-depot-bas"><span>${pourquoiDepot(alerte)}</span></div>` : ''}
      ${aCommanderMaintenant(temps) ? `<div class="banner warn" id="art-temps"><span>${tempsDit(temps)} ${info('stk.temps')}</span></div>` : ''}
      <div class="cf-carte mg-resume" id="art-resume">${chiffreA('En stock', `${pct(st.qty)}${unite(st.qty)}`,
          duTotal && duTotal.kind !== 'negatif' ? [`${st.minStock ? `seuil ${pct(st.minStock)}` : basDit(st)}`, [alerte.aCommander > 0 ? `${pct(alerte.aCommander)} à commander` : '', enCmd ? `${pct(enCmd)} en commande` : ''].filter(Boolean).join(' · ')].filter(Boolean).join(' — ') : st.minStock ? `seuil d'alerte : ${pct(st.minStock)}` : 'aucun seuil défini',
          st.negative || (duTotal && duTotal.kind === 'rupture') ? 'rouge' : duTotal ? 'ambre' : '', 'stk.min')
        + (voitCouts() ? chiffreA('Coût moyen pondéré', montantU(st.cmp, cur), 'recalculé à chaque entrée', '', 'stk.cmp')
        + chiffreA('Valeur du stock', montantU(Math.max(0, st.value), cur), 'au coût moyen')
        + chiffreA('Marge unitaire', montantU(marge, cur), `vendu ${C.money(st.unitPrice, cur)} HT`, marge < 0 ? 'rouge' : 'vert') : '')}</div>
      ${dispo && (dispo.promis || dispo.perimes || dispo.attendu) ? `<div class="cf-carte" id="art-dispo" style="padding:14px 18px"><div class="grid-2">
        <div id="art-libre"><div class="mu small">Disponible à la vente ${info('stk.dispo')}</div>
          <p><b class="${dispo.ok ? '' : 'warn-text'}">${pct(dispo.disponible)}${unite(dispo.disponible)}</b>${dispo.moins ? ` · ${pct(dispo.stock)} en stock, moins ${dispo.moins.replace(', ', ' et ').replace(' promis', lesCommandes ? ' promis' : ` promis sur ${pl(lesPromesses.length, 'commande')}`)}` : ''}${dispo.manque ? `<br><span class="warn-text">Il en manque ${pct(dispo.manque)}${unite(dispo.manque)} pour livrer tout ce qui est promis.</span>` : ''}</p></div>
        <div id="art-arrive"><div class="mu small">Ce qui arrive</div>
          ${dispo.attendu ? dispo.arrive.slice(0, 5).map(x => `<p><b>${pct(x.reste)}${unite(x.reste)}</b> ${x.date ? `attendu${sPl(x.reste)} ${quandAttendu(x.date)}` : 'en commande, sans date'}${lesBonsF ? ` · <a href="#/commandef/${h(x.id)}">${h(x.number || 'voir la commande')}</a>` : ''}</p>`).join('')
            + (dispo.arrive.length > 5 ? `<p class="muted">et ${pl(dispo.arrive.length - 5, 'autre commande', 'autres commandes')}, ${pct(dispo.attendu)}${unite(dispo.attendu)} en tout</p>` : '')
            : '<p class="muted">Rien en commande chez un fournisseur.</p>'}</div>
        </div><div id="art-promis"></div></div>` : ''}
      <div class="cf-carte" id="art-decide" style="padding:14px 18px"><div class="grid-2">
        <div id="art-dernier-achat"><div class="mu small">Dernier achat ${info('stk.dernierAchat')}</div>
          ${dernier ? `<p><b>${fourn ? `<a href="#/fournisseur/${h(fourn.id)}">${h(fourn.name)}</a>` : 'Fournisseur supprimé'}</b> · ${dernier.prix > 0 ? `${C.money(dernier.prix, dernier.devise)} HT l'unité` : 'sans prix'} · le ${C.fmtDate(dernier.date)}
            · <a href="${dernier.source === 'achat' ? '#/achat/' : '#/reception/'}${h(dernier.docId)}">${h(dernier.ref) || 'voir la pièce'}</a></p>`
            : `<p class="muted">Aucun achat ni réception de cet article : le premier bon de commande demandera le fournisseur.</p>`}
          ${delai && !aCommanderMaintenant(temps) ? `<p class="muted" id="art-delai">Ce fournisseur ${livreEn(delai)}. ${info('stk.temps')}</p>` : ''}</div>
        <div id="art-vendu"><div class="mu small">Vendu sur 12 mois ${info('stk.vendu12')}</div>
          ${vendu.pieces || vendu.avoirs ? `<p><b>${pct(vendu.qty)}${unite(vendu.qty)}</b> · ${C.money(vendu.ht, cur)} HT · sur ${[vendu.pieces ? pl(vendu.pieces, 'facture') : '', vendu.avoirs ? pl(vendu.avoirs, 'avoir') : ''].filter(Boolean).join(' et ')}</p>`
            : '<p class="muted">Aucune vente facturée depuis un an.</p>'}
          ${temps && temps.disponible > 0 && !temps.maintenant ? `<p class="muted" id="art-jours">${tempsDit({ ...temps, delai: null })} ${info('stk.temps')}</p>` : ''}</div>
      </div></div>
      <div class="cf-carte" style="padding:14px 18px"><h2>Historique des mouvements</h2><div id="art-hist"></div></div>
      </div>`;
    const drawHist = () => {
      const pg = paginate(moves, ficheArticle);
      $('#art-hist').innerHTML = moves.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
          <th>Date</th><th>Origine</th><th>Référence</th><th class="r">Quantité</th>${voitCouts() ? '<th class="r">Coût unitaire</th>' : ''}<th class="r">Stock après</th>${voitCouts() ? '<th class="r">Coût moyen après</th>' : ''}<th></th></tr></thead><tbody>
          ${pg.rows.map(m => `<tr>
            <td class="nw">${C.fmtDate(m.date)}</td>
            <td>${h(C.moveSourceLabel(m.source, m))}${m.note ? `<div class="small muted">${h(m.note)}</div>` : ''}</td>
            <td class="nw">${m.docId ? `<a href="${h(pageDuMouvement(m))}">${h(m.ref) || 'voir'}</a>` : (h(refMouvement(m)) || '<span class="muted">—</span>')}${C.depotsDe(data).length > 1 ? `<div class="small muted" data-depot>${h(C.nomDepot(data, m.depotId))}</div>` : ''}</td>
            <td class="r nw ${m.qty < 0 ? 'warn-text' : 'ok-text'}"><strong>${qteSignee(m.qty)}</strong></td>
            ${voitCouts() ? `<td class="r nw">${C.money(m.unitApplied, cur)}</td>` : ''}
            <td class="r nw ${m.qtyAfter < 0 ? 'warn-text' : ''}">${pct(m.qtyAfter)}</td>
            ${voitCouts() ? `<td class="r nw">${C.money(m.cmpAfter, cur)}</td>` : ''}
            <td class="r">${m.manual ? `<button class="btn btn-sm btn-ghost" data-rm="${h(m.id)}" title="Supprimer ce mouvement">✕</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>${pagerBar(pg.pg, { noun: 'mouvement' })}`
        : '<div class="empty">Aucun mouvement. Le stock bougera dès qu\'un achat en destination « stock » ou une vente portera cet article.</div>';
      bindPager($('#art-hist'), ficheArticle, drawHist, '#art-hist');
      bindRm();
    };
    // À qui il est promis : la commande (ou le devis accepté), le client, le jour promis. Qui ne lit pas les ventes lit combien, pas à qui.
    const drawPromis = () => {
      const z = $('#art-promis'); if (!z || !lesPromesses.length || !lesCommandes) return;
      const pg = paginate(lesPromesses, ficheArticle.promis);
      z.innerHTML = `<div class="mu small">Promis à des clients</div><div class="scroll-x"><table class="list compact"><thead><tr><th>Client</th><th>Pièce</th><th>Promis pour</th><th class="r">Quantité</th></tr></thead><tbody>
          ${pg.rows.map(x => `<tr><td><strong>${h((clientById(x.client) || {}).name || 'Sans client')}</strong></td>
            <td class="nw"><a href="#/doc/${h(x.piece.id)}">${h(x.piece.number || 'voir la pièce')}</a>${x.piece.type === 'devis' ? '<div class="small muted">devis accepté</div>' : ''}</td>
            <td class="nw">${x.piece.type === 'commande' && x.piece.dueDate ? `<span class="${x.piece.dueDate < C.today() ? 'warn-text' : ''}">${C.fmtDate(x.piece.dueDate)}</span>` : '<span class="muted">—</span>'}</td>
            <td class="r nw"><strong>${pct(x.qty)}</strong>${unite(x.qty)}${x.prepare ? `<div class="small muted">dont ${pct(x.prepare)} déjà sur un bon</div>` : ''}</td></tr>`).join('')}
        </tbody></table></div>${pagerBar(pg.pg, { noun: 'commande' })}`;
      bindPager(z, ficheArticle.promis, drawPromis, '#art-promis');
    };
    bindBack('#/stock');
    $('#edit-item').onclick = () => catalogForm(item, () => render());
    $('#adj-item').onclick = () => adjustForm(item.id, () => render());
    if ($('#transfert')) $('#transfert').onclick = () => transfertForm(item.id, () => render(true), versDepot || undefined);
    function bindRm() { $$('#art-hist [data-rm]').forEach(b => b.onclick = () => retirerMouvementManuel(b.dataset.rm, item.label)); }
    drawHist(); drawPromis();
    if ($('#art-commander')) $('#art-commander').onclick = () => ouvrirBonArticle(item.id);
    if ($('#art-achat')) $('#art-achat').onclick = () => navigate(`#/achat/new/-/facture/-/article/${item.id}/${C.round3(Math.abs(st.qty))}`);
  };

  // ---------- Numéros de série et garanties (4.1.0) ----------
  const serialById = id => data.serials.find(x => x.id === id);
  // Une unité part avec une pièce : à sa date, à son client, sous la garantie de son article.
  function sortirLUnite(x, doc) {
    x.status = 'vendu'; x.outDate = doc.date; x.outDocId = doc.id; x.clientId = doc.clientId || '';
    const item = data.catalog.find(c => c.id === x.itemId);
    if (item && !x.warrantyMonths) x.warrantyMonths = Number(item.warrantyMonths) || 0;
  }
  // (1.390.400 ; docs/scannette.md) Les unités scannées sur une pièce qu'on écrit, par pièce : elles sortent avec elle, quand elle s'enregistre
  // (`suivreLesSeries`). Le serveur n'accepte la sortie d'une unité que par une pièce qui existe.
  const unitesScannees = new Map();
  const uniteScannee = (docId, x) => x.status === 'stock' && unitesScannees.has(docId) && unitesScannees.get(docId).has(x.id);
  // Pourquoi une unité ne part pas : « est réservé sur un brouillon (Lycée Ibn Rachiq) », « est déjà parti avec 2026-0012 ».
  function ouEstLUnite(x) {
    const doc = x.outDocId ? C.pieceParId(data, x.outDocId) : null, client = (clientById(x.clientId) || {}).name;
    if (x.status !== 'vendu') return x.status === 'hs' ? 'est hors service' : 'a été retourné, il n\'est pas en stock';
    if (doc && doc.status === 'brouillon') return `est réservé sur un brouillon${client ? ` (${client})` : ''}`;
    return doc && doc.number ? `est déjà parti avec ${doc.number}` : 'est déjà chez un client';
  }

  // Entrée : on colle une liste de numéros, un par ligne. Coller vaut mieux que saisir vingt fois.
  function serialIntakeForm(itemId, done) {
    const items = C.serializedItems(data);
    // Un refus qui nomme un geste sans le proposer oblige à traverser l'application de mémoire.
    if (!items.length) {
      return modal(`<h2>Aucun article suivi par numéro</h2>
        <p>Pour saisir des numéros de série, il faut d'abord dire quel article se suit unité par unité.</p>
        <p class="small muted">Une case à cocher sur la fiche de l'article, dans le Catalogue. Elle active aussi le suivi en stock, dont elle dépend.</p>
        <div class="modal-actions"><button class="btn" data-close>Plus tard</button>
          <button class="btn btn-primary" id="ser-go">${data.catalog.length ? 'Choisir un article…' : 'Créer un article suivi'}</button></div>`,
        (root, close) => {
          $('#ser-go', root).onclick = () => {
            close();
            if (data.catalog.length) navigate('#/catalogue');
            else catalogForm(null, () => render());
          };
        });
    }
    const first = itemId && items.some(c => c.id === itemId) ? itemId : items[0].id;
    // La facture d'achat se choisit par son nom (10.14.1, LET-01) : sans numéro du fournisseur, ce qu'elle est et son jour, puis
    // ce qui a été acheté et son montant, qui départagent deux tickets du même jour (1.390.451 : « SN-AAAAMMJJ » n'est écrit nulle
    // part chez la personne ; la recherche le trouve encore).
    const achatsChoix = C.enLot(() => data.purchases.map(p => ({ v: p.id, date: p.date, label: nomAchat(p),
      sub: [p.number ? C.fmtDate(p.date) : '', supplierName(p.supplierId), ...(p.number ? [] : [contenuAchat(p), C.money(C.purchaseTotals(p, company()).netToPay, p.currency || company().currency)])].filter(Boolean).join(' · '),
      text: `${C.referenceAchat(p, data)} ${supplierName(p.supplierId)}` })));
    modal(`<h2>Entrée de numéros de série</h2>
      <p class="small muted">Un numéro par ligne. Tu peux les coller depuis un bon de livraison fournisseur ou un fichier : SkanFact ignore les lignes vides et refuse les doublons.</p>
      <form id="sif" class="grid-2">
        <div class="field obligatoire">${lbl('Article', 'ser.item')}
          ${combo({ name: 'itemId', value: first, items: articlesDuStock(items), placeholder: '— Choisir un article —', search: 'Rechercher un article…' })}
        </div>
        ${dateFieldHtml(lbl('Date d\'entrée', 'ser.inDate'), 'inDate', C.today(), {})}
        <div class="field span-2">${lbl('Facture d\'achat (optionnel)', 'ser.purchase')}
          ${combo({ name: 'inPurchaseId', value: '', items: achatsChoix.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 200), placeholder: '— Aucune —', search: 'Rechercher une facture d\'achat…' })}
        </div>
        <label class="field span-2">${lbl('Numéros de série', 'ser.intake')}<textarea name="list" rows="8" placeholder="SN-2026-0001&#10;SN-2026-0002&#10;SN-2026-0003"></textarea></label>
        <div class="span-2 doigt-seul">${boutonScanner('sif-scanner')}</div>
        <div class="span-2 annonce-stable" id="sif-hint"></div>
      </form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        bindCombo($('[data-combo=itemId]', root), { items: articlesDuStock(items), placeholder: '— Choisir un article —' });
        bindCombo($('[data-combo=inPurchaseId]', root), { items: achatsChoix, placeholder: '— Aucune —' });
        const parse = () => (formValues($('#sif', root)).list || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
        const hint = () => {
          const v = formValues($('#sif', root));
          const nums = parse();
          const known = new Set(data.serials.filter(x => x.itemId === v.itemId).map(x => (x.serial || '').toLowerCase()));
          const dbl = nums.filter(x => known.has(x.toLowerCase()));
          const item = data.catalog.find(c => c.id === v.itemId) || {};
          $('#sif-hint', root).innerHTML = `<span class="small ${dbl.length ? 'warn-text' : 'muted'}">`
            + (nums.length ? `${pl(nums.length, 'numéro')} à enregistrer${item.warrantyMonths ? `, garantie de ${item.warrantyMonths} mois` : ', sans garantie'}.` : 'Colle ou saisis au moins un numéro.')
            + (dbl.length ? ` ${pl(dbl.length, 'numéro')} déjà connu${sPl(dbl.length)} et ignoré${sPl(dbl.length)} : ${dbl.slice(0, 5).join(', ')}.` : '') + '</span>';
        };
        $('#sif', root).oninput = $('#sif', root).onchange = hint; hint();
        // (1.390.400 ; docs/scannette.md, « Au téléphone ») Chaque étiquette montrée ajoute son numéro à la liste.
        $('#sif-scanner', root).onclick = () => {
          const champ = $('[name=list]', root), ecrire = l => { champ.value = l.join('\n'); hint(); };
          scannerPhoto({
            titre: 'Numéros de série', sous: (data.catalog.find(c => c.id === formValues($('#sif', root)).itemId) || {}).label || '',
            mots: { lu: 'Ajouté', rien: 'Rien n\'est ajouté', nom: ['numéro'], taper: 'Le numéro écrit sous les barres' }, candidats: () => [],
            regle: () => '<p><b>Montre l\'étiquette de chaque appareil.</b></p><p>Une lecture ajoute un numéro à la liste.</p><p class="gris">Rien n\'est enregistré avant « Enregistrer ».</p>',
            lire: num => { const l = parse(); if (l.some(x => x.toLowerCase() === num.toLowerCase())) return toast(`${num} est déjà dans la liste.`, true);
              const itemId = formValues($('#sif', root)).itemId;
              if (data.serials.some(x => x.itemId === itemId && (x.serial || '').toLowerCase() === num.toLowerCase())) return toast(`Le numéro ${num} est déjà enregistré pour cet article.`, true);
              ecrire([...l, num]); return { cle: num, plus: 1 }; },
            lignes: () => parse().map(x => ({ cle: x, nom: x, q: 1, fige: true, nu: true })), poser: () => {},
            photo: () => { const avant = parse(); return () => ecrire(avant); },
          });
        };
        $('#ok', root).onclick = () => {
          const v = formValues($('#sif', root));
          const nums = parse();
          if (!v.itemId) return refus($('[name=itemId]', root), 'Choisis un article.');
          if (!nums.length) return refus($('[name=list]', root), 'Saisis au moins un numéro de série.');
          if (licenceBlock('Créer des numéros de série', 'stock')) return;
          const item = data.catalog.find(c => c.id === v.itemId) || {};
          const known = new Set(data.serials.filter(x => x.itemId === v.itemId).map(x => (x.serial || '').toLowerCase()));
          let added = 0;
          nums.forEach(num => {
            if (known.has(num.toLowerCase())) return;
            known.add(num.toLowerCase());
            data.serials.push({ id: C.uid(), itemId: v.itemId, serial: num, status: 'stock',
              inDate: v.inDate || C.today(), inPurchaseId: v.inPurchaseId || '', clientId: '', outDate: '', outDocId: '',
              warrantyMonths: Number(item.warrantyMonths) || 0, notes: '' });
            added++;
          });
          save(true); close();
          toast(added ? `${pl(added, 'numéro')} enregistré${sPl(added)}` : 'Tous ces numéros étaient déjà connus', !added);
          if (done) done();
        };
      });
  }

  // Sortie : attribuer des unités à un client, avec la garantie qui démarre ce jour-là.
  // (1.390.397) Une pièce supprimée rend les numéros qu'elle tenait : ils restaient « chez le client », d'une pièce qui n'existe plus.
  // (1.390.398) Sauf un bon de livraison déjà facturé : l'appareil est chez le client, le numéro passe à la facture (`suite`).
  function rendreLesSeries(docId, suite) {
    const siens = (data.serials || []).filter(x => x.outDocId === docId && x.status === 'vendu');
    if (!siens.length) return;
    if (!peutChoisirSeries()) {
      const noms = siens.map(x => x.serial).slice(0, 3).join(', ');
      setTimeout(() => toast(`${siens.length > 1 ? `Les numéros ${noms} restent réservés` : `Le numéro ${noms} reste réservé`} : demande au propriétaire ou au magasinier de ${siens.length > 1 ? 'les' : 'le'} remettre en stock.`, true), 0);
      return;
    }
    siens.forEach(x => { if (suite) x.outDocId = suite.id; else { x.status = 'stock'; x.outDate = ''; x.outDocId = ''; x.clientId = ''; } });
  }
  // (1.390.398) Le numéro suit sa pièce : son client ou sa date changés après le choix laissaient l'appareil et sa garantie à l'ancien
  // client, à l'ancienne date. (1.390.399) `avant` : la pièce telle qu'elle était. Un appareil livré avant sa facture garde le jour de sa
  // livraison (la garantie court d'elle) ; une ligne retirée rend ses numéros : l'appareil comptait chez le client sans être vendu.
  function suivreLesSeries(doc, avant) {
    if (!peutChoisirSeries()) return;
    const articles = new Set((doc.lines || []).filter(l => !l.noDiscount).map(l => (C.itemOfLine(l, data) || {}).id)), rendus = [];
    // (1.390.400) Les unités scannées sortent avec la pièce ; une autre facture en a pris une entre-temps : on le dit, la ligne la réclame.
    const scannees = [...(unitesScannees.get(doc.id) || [])].map(serialById).filter(x => x && articles.has(x.itemId)), parties = scannees.filter(x => x.status !== 'stock' && x.outDocId !== doc.id);
    unitesScannees.delete(doc.id);
    scannees.filter(x => x.status === 'stock').forEach(x => sortirLUnite(x, doc));
    if (parties.length) setTimeout(() => toast(parties.map(x => `Le numéro ${x.serial} ${ouEstLUnite(x)}.`).join(' '), true), 0);
    (data.serials || []).forEach(x => {
      if (x.outDocId !== doc.id || x.status !== 'vendu') return;
      if (!articles.has(x.itemId)) { x.status = 'stock'; x.outDate = ''; x.outDocId = ''; x.clientId = ''; rendus.push(x.serial); return; }
      if (!avant || x.outDate === avant.date) x.outDate = doc.date;
      x.clientId = doc.clientId || '';
    });
    if (rendus.length) setTimeout(() => toast(`${rendus.length > 1 ? `Les numéros ${rendus.join(', ')} reviennent` : `Le numéro ${rendus[0]} revient`} en stock : ${rendus.length > 1 ? 'leur' : 'son'} article n'est plus sur la pièce.`), 0);
  }
  // Ce que le serveur n'a pas pris (series.ts), avec sa raison : le reste est enregistré, la page a déjà repris le sien.
  window.addEventListener('skanfact-remis', e => { if (e.detail && e.detail.length) toast(`${e.detail.join(' ')} Le reste est enregistré.`, true); });

  // (UE26) « Annuler » une suppression rend à la pièce les numéros qu'elle tenait, y compris ceux passés à sa facture (`suite`), sauf
  // ceux qu'une autre a pris entre-temps.
  function seriesARemettre(docId, suite) {
    const siens = !peutChoisirSeries() ? [] : (data.serials || []).filter(x => x.outDocId === docId && x.status === 'vendu').map(x => ({ id: x.id, status: x.status, outDate: x.outDate, outDocId: x.outDocId, clientId: x.clientId }));
    return () => siens.forEach(s => { const x = (data.serials || []).find(y => y.id === s.id); if (x && (x.status === 'stock' || (suite && x.outDocId === suite.id))) Object.assign(x, s); });
  }

  // `avant` : ce que la page doit enregistrer d'abord ; faux, elle a dit ce qui manque, et rien n'est attribué.
  function serialAssignForm(doc, done, avant) {
    // Un article, une seule fois, toutes ses lignes réunies ; ce que le bon de livraison a déjà pris ne se redemande pas.
    const parArticle = new Map();
    (doc.lines || []).filter(l => !l.noDiscount).forEach(l => {
      const item = C.itemOfLine(l, data);
      if (item && item.serialized) parArticle.set(item.id, { item, qty: C.round3(((parArticle.get(item.id) || {}).qty || 0) + (Number(l.qty) || 0)) });
    });
    const lines = [...parArticle.values()].map(x => ({ ...x, duBon: (data.serials || []).filter(y => y.itemId === x.item.id && y.outDocId !== doc.id && (C.isLocked(doc) || y.status === 'vendu') && C.numeroDeLaVente(doc, y)) }));
    if (!lines.length) return toast('Aucune ligne de ce document ne porte un article suivi par numéro de série.', true);
    const chosen = {};                       // itemId → Set d'identifiants
    // (1.390.399) Une facture émise garde ses numéros pour qui vend sans tenir le stock : il ajoute celui qui manque, sans en retirer.
    // Les numéros du bon de livraison d'une facture émise sont les siens.
    const gardes = enLecture('serials') && (C.isLocked(doc) || data.documents.some(d => C.isLocked(d) && !/^annul/.test(d.status || '') && C.numeroDeLaVente(d, { outDocId: doc.id })));
    const draw = dansUnLot((root) => {
      const body = $('#sa-body', root);
      body.innerHTML = lines.map(({ qty, item, duBon }) => {
        const need = Math.max(0, C.round3(qty - duBon.length));
        const avail = C.availableSerials(data, item.id);
        // Une unité retournée ou hors service garde le nom de sa pièce : elle se montre, et ne se coche ni ne se décoche ici.
        const siennes = data.serials.filter(x => x.outDocId === doc.id && x.itemId === item.id), already = siennes.filter(x => x.status === 'vendu'), parties = siennes.filter(x => x.status !== 'vendu');
        const picked = chosen[item.id] || new Set(already.map(x => x.id));
        chosen[item.id] = picked;
        return `<div class="panel"><h2>${h(item.label)}</h2>
          <p class="small muted mb">${pct(qty)} unité${sPl(qty)} sur ce document.${duBon.length ? ` Déjà choisi${sPl(duBon.length)} sur le bon de livraison : ${h(duBon.map(x => x.serial).join(', '))}.` : ''}</p>
          ${avail.length || siennes.length ? `<div class="scroll-x"><table class="list compact"><thead><tr><th></th><th>Numéro</th><th>Entré le</th><th>État</th></tr></thead><tbody>
            ${already.concat(avail, parties).map(x => `<tr>
              <td><input type="checkbox" data-pick="${h(x.id)}" data-item="${h(item.id)}" ${picked.has(x.id) ? 'checked' : ''}${(gardes && x.outDocId === doc.id) || parties.includes(x) ? ' disabled' : ''}></td>
              <td><strong>${h(x.serial)}</strong></td><td class="nw">${C.fmtDate(x.inDate)}</td>
              <td>${x.outDocId === doc.id && !parties.includes(x) ? `<span class="ok-text">déjà attribué à ce document</span>${gardes ? '<span class="small muted"> · se retire par le propriétaire ou le magasinier</span>' : ''}` : C.serialStatusLabel(x.status)}</td></tr>`).join('')}
          </tbody></table></div>
          <p class="small ${picked.size === need ? 'muted' : 'warn-text'}">${pl(picked.size, 'sélectionné')} sur ${pct(need)} attendu${sPl(need)}.${item.warrantyMonths ? ` Garantie de ${item.warrantyMonths} mois à compter du ${C.fmtDate(doc.date)}.` : ' Aucune garantie définie sur cet article.'}</p>`
            : '<div class="empty">Aucune unité disponible en stock pour cet article. Saisis d\'abord les numéros entrés, depuis la page Stock.</div>'}
        </div>`;
      }).join('');
      $$('[data-pick]', body).forEach(cb => cb.onchange = () => {
        const set = chosen[cb.dataset.item];
        if (cb.checked) set.add(cb.dataset.pick); else set.delete(cb.dataset.pick);
        draw(root);
      });
    });
    modal(`<h2>Numéros de série de ${h(doc.number || 'ce document')}</h2>
      <p class="small muted">Coche les unités effectivement livrées. Leur garantie démarre à la date du document (${C.fmtDate(doc.date)}), et elles apparaîtront dans le parc ${h(clientName(doc.clientId) ? deNom(clientName(doc.clientId)) : 'de ce client')}.</p>
      <div id="sa-body"></div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Attribuer</button></div>`,
      (root, close) => {
        draw(root);
        $('#ok', root).onclick = () => {
          // Une facture émise ne reçoit que ce qui manque : un numéro de trop ne pourrait plus se retirer.
          const trop = gardes && lines.find(l => chosen[l.item.id].size > Math.max(0, C.round3(l.qty - l.duBon.length)));
          if (trop) return toast(`« ${trop.item.label} » : ${pl(trop.qty, 'unité')} sur cette pièce, ${pl(chosen[trop.item.id].size + trop.duBon.length, 'numéro')} choisis. Retire ce qui est de trop.`, true);
          if (avant && !avant()) { close(); return; }
          const keep = new Set();
          Object.keys(chosen).forEach(k => chosen[k].forEach(id => keep.add(id)));
          // Ce qui était attribué à ce document et ne l'est plus revient en stock.
          data.serials.forEach(x => {
            if (x.outDocId === doc.id && x.status === 'vendu' && !keep.has(x.id)) {
              x.status = 'stock'; x.outDate = ''; x.outDocId = ''; x.clientId = '';
            }
          });
          keep.forEach(id => {
            const x = serialById(id); if (x) sortirLUnite(x, doc);
          });
          save(true); close(); toast(`${pl(keep.size, 'numéro')} attribué${sPl(keep.size)}`);
          if (done) done();
        };
      });
  }

  function serialForm(serial, done) {
    const x = serial;
    // (1.390.399) Sans le droit du stock, la fiche s'enregistrait à l'écran et rien n'arrivait au serveur.
    if (enLecture('serials')) return toast(peutChoisirSeries() ? 'Ton rôle choisit les numéros de série sur les pièces de vente. La fiche d\'une unité se corrige par le propriétaire, un administrateur ou le magasinier.' : refusLecture('serials'), true);
    modal(`<h2>${h(x.serial)}</h2>
      <form id="sef" class="grid-2">
        <label class="field span-2">${lbl('Numéro de série', 'ser.number')}<input type="text" name="serial" value="${h(x.serial)}"></label>
        <label class="field">${lbl('État', 'ser.status')}<select name="status">${C.SERIAL_STATUSES.map(([v, l]) => `<option value="${v}" ${x.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field">${lbl('Garantie', 'ser.warranty')}<select name="warrantyMonths">${C.WARRANTY_CHOICES.map(m => `<option value="${m}" ${Number(x.warrantyMonths) === m ? 'selected' : ''}>${m ? m + ' mois' : 'Aucune'}</option>`).join('')}</select></label>
        ${dateFieldHtml(lbl('Entré le', 'ser.inDate'), 'inDate', x.inDate || '', { clearable: true })}
        ${dateFieldHtml(lbl('Sorti le', 'ser.outDate'), 'outDate', x.outDate || '', { clearable: true })}
        <div class="field span-2">${lbl('Client', 'ser.client')}
          ${combo({ name: 'clientId', value: x.clientId || '', items: clientItems(x.clientId), placeholder: '— Aucun —', search: 'Rechercher un client…' })}
        </div>
        <label class="field span-2">${lbl('Notes', 'ser.notes')}<input type="text" name="notes" value="${h(x.notes || '')}"></label>
        <div class="span-2 annonce-stable" id="sef-hint"></div>
      </form>
      <div class="modal-actions">
        <button class="btn btn-danger" id="del-ser" style="margin-inline-end:auto">Supprimer</button>
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        bindCombo($('[data-combo=clientId]', root), { items: clientItems(x.clientId), placeholder: '— Aucun —' });
        const hint = () => {
          const v = formValues($('#sef', root));
          const end = C.warrantyEnd({ outDate: v.outDate, warrantyMonths: Number(v.warrantyMonths) || 0 });
          $('#sef-hint', root).innerHTML = `<span class="small muted">${end
            ? `Garantie jusqu'au <b>${C.fmtDate(end)}</b>${end < C.today() ? ' — déjà expirée' : ''}.`
            : 'Pas de garantie en cours : il faut une date de sortie et une durée.'}</span>`;
        };
        $('#sef', root).oninput = $('#sef', root).onchange = hint; hint();
        $('#ok', root).onclick = () => {
          const v = formValues($('#sef', root));
          if (!(v.serial || '').trim()) return refus($('[name=serial]', root), 'Le numéro ne peut pas être vide.');
          Object.assign(x, v, { warrantyMonths: Number(v.warrantyMonths) || 0 });
          // (1.390.399) Hors service ou retournée avant de partir : elle quitte aussi le brouillon qui l'avait réservée.
          const p = docById(x.outDocId);
          if (x.status === 'stock' || (x.status !== 'vendu' && p && p.status === 'brouillon')) { x.outDate = ''; x.outDocId = ''; x.clientId = ''; }
          save(true); close(); if (done) done();
        };
        $('#del-ser', root).onclick = async () => {
          if (!await confirmDialog(`Supprimer le numéro ${x.serial} ? Son historique sera perdu.`)) return;
          forget('serials', x.id, x.serial);
          data.serials = data.serials.filter(y => y.id !== x.id);
          save(true); close(); if (done) done();
        };
      });
  }

  // Les demandes d'accord (plateforme, brique 100) : celles qui attendent d'abord, puis les dernières décidées.
  routes.accords = () => {
    const dessiner = () => {
      const l = accordsVus;
      const tete = `<div class="page-head"><h1>Demandes d'accord ${info('doc.encoursAccord')}</h1><div class="actions">${backButton('#/factures')}</div></div>`;
      if (!l) {
        $('#view').innerHTML = `${tete}<div class="panel"><p class="small muted">Lecture des demandes…</p></div>`;
      } else if (!l.accords.length) {
        $('#view').innerHTML = `${tete}${etatVide('Aucune demande d\'accord', [
          'Quand l\'entreprise le demande, une facture qui ferait dépasser l\'encours autorisé d\'un client, ou dont la remise dépasse celle permise, ne s\'émet par un commercial qu\'avec l\'accord du propriétaire ou d\'un administrateur ; de même une commande fournisseur au-delà du montant permis ne part qu\'avec son accord. Les demandes arrivent ici, et sur l\'accueil du responsable.',
          accordRegle() ? 'L\'accord est demandé : rien n\'attend pour l\'instant.' : 'Pour l\'instant, SkanFact avertit seulement : l\'accord se règle dans Réglages → Règles de facturation.',
        ], !accordRegle() && l.peutDecider ? [['ac-regler', 'Régler l\'accord…', true]] : [])}`;
        if ($('#ac-regler')) $('#ac-regler').onclick = () => allerParametres('regles', 'p-facturation');
      } else {
        const lignes = l.accords.map(a => {
          const d = a.geste === 'commande' ? (data.supplierOrders || []).find(x => x.id === a.piece) : docById(a.piece);
          // Une pièce faite sur un autre poste depuis l'ouverture de celui-ci n'y est pas encore : on le dit, et le geste.
          const piece = d ? `<a href="${h(lienAccord(a))}">${h(d.number || 'Brouillon')}</a>`
            : '<span class="muted small">pas encore sur ce poste</span> <button type="button" class="btn btn-sm" data-recharger-accords>Recharger</button>';
          const decision = a.statut === 'en_attente'
            ? (l.peutDecider && !a.mienne ? `<span class="inline">${boutonsDecision(a)}</span>` : '<span class="muted">En attente</span>')
            : `${a.statut === 'accorde' ? 'Accordée' : '<span class="warn-text">Refusée</span>'} par ${h(a.decideur)} le ${h(instantAccord(a.decideLe))}${a.motif ? `<div class="small muted">« ${h(a.motif)} »</div>` : ''}`;
          return `<tr data-accord="${h(a.id)}"><td class="nw">${h(instantAccord(a.demandeLe))}</td><td class="nw">${piece}</td><td>${h((tiersAccord(a) || {}).name || '—')}</td>
            ${a.geste === 'remise'
              ? `<td class="num nw">remise ${tauxAccord(a.taux)}</td><td class="num nw">—</td><td class="num nw">${tauxAccord(a.seuil)} sans accord</td>`
              : a.geste === 'commande'
              ? `<td class="num nw">${montantAccord(a.montant)} HT</td><td class="num nw">—</td><td class="num nw">${montantAccord(a.plafond)} sans accord</td>`
              : `<td class="num nw">${montantAccord(a.montant)}</td><td class="num nw">${montantAccord(a.encours)}</td><td class="num nw">${montantAccord(a.plafond)}</td>`}
            <td>${h(a.demandeur)}</td><td>${decision}</td></tr>`;
        }).join('');
        $('#view').innerHTML = `${tete}<div class="panel">
          <p class="small muted mb">${l.peutDecider ? 'Accorde ou refuse : un accord couvre le montant demandé ; une facture qui grossit ensuite redemande l\'accord. On ne décide jamais sa propre demande.' : 'Le propriétaire ou un administrateur décide. Une facture accordée s\'émet depuis sa page.'}</p>
          <div class="scroll-x"><table class="list compact"><thead><tr><th>Demandée le</th><th>Pièce</th><th>Client ou fournisseur</th><th class="num">Montant</th><th class="num">Déjà dus</th><th class="num">Autorisé</th><th>Demandée par</th><th>Décision</th></tr></thead>
          <tbody>${lignes}</tbody></table></div>
          ${l.accords.length >= 50 ? '<p class="small muted mt">Les 50 demandes les plus récentes.</p>' : ''}</div>`;
        brancherDecisions($('#view'), dessiner);
        $$('[data-recharger-accords]').forEach(b => { b.onclick = () => location.reload(); });
      }
      bindBack('#/factures');
    };
    dessiner();
    lireAccords().then(() => { if (routeOf(location.hash) === 'accords') dessiner(); },
      e => { if (routeOf(location.hash) === 'accords' && !accordsVus) { $('#view .panel').innerHTML = `<p class="small">${h(plainError(e))}</p>`; } });
  };
  // (1.295.0) La fenêtre part sur 60 jours : celle de la ligne « garanties » de l'accueil, qui y mène ; les deux disent le
  // même chiffre (6.8.1). Chaque liste nommée se pagine.
  const garState = { days: 60, q: '', pages: { ap: { page: 1 }, pr: { page: 1 }, ex: { page: 1 }, q: { page: 1 } } };
  // Proposer un contrat de maintenance (ou un devis) pour un ou plusieurs appareils d'un client : la pièce naît avec une
  // ligne par appareil et garde leurs numéros (`garanties`), pour que la page et l'accueil ne la redemandent plus.
  function proposerMaintenance(clientId, serials, type) {
    if (!clientId || !serials.length) return;
    if (licenceBlock('Créer une pièce')) return;
    navigate(`#/doc/new/${type === 'devis' ? 'devis' : 'contrat'}/client/${clientId}/garantie/${serials.map(x => x.id).join(',')}`);
  }
  // Un client qui a plusieurs appareils à proposer : on choisit lesquels, et la pièce (contrat à faire signer, ou devis).
  function proposerPourClient(g) {
    if (g.items.length === 1) return proposerMaintenance(g.clientId, g.items, 'contrat');
    modal(`<h2>Proposer la maintenance à ${h(g.clientName)}</h2>
      <p class="small muted">Une seule pièce pour ses appareils : une ligne par appareil, avec son numéro et le jour où la maintenance prend le relais de la garantie. Les prix se donnent sur la pièce.</p>
      <div class="gar-choix">${g.items.map(x => `<label class="check"><input type="checkbox" data-gar="${h(x.id)}" checked> <span><b>${h(x.itemLabel)}</b> n° ${h(x.serial)} <span class="muted">· garantie jusqu'au ${C.fmtDate(x.warrantyEndDate)}</span></span></label>`).join('')}</div>
      <div class="choix-t" role="radiogroup" aria-label="La pièce"><button type="button" data-gar-type="contrat" class="on" aria-pressed="true">Contrat de maintenance</button><button type="button" data-gar-type="devis" aria-pressed="false">Devis</button></div>
      <p class="small muted" id="gar-type-aide">Un contrat se fait signer, puis se facture chaque mois depuis sa page.</p>
      <p class="small warn-text" id="gar-refus" role="alert"></p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="gar-ok">Préparer la proposition</button></div>`,
    (root, close) => {
      let type = 'contrat';
      $$('[data-gar-type]', root).forEach(b => { b.onclick = () => {
        type = b.dataset.garType;
        $$('[data-gar-type]', root).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        $('#gar-type-aide', root).textContent = type === 'devis' ? 'Un devis se fait accepter ; il se transforme ensuite en contrat ou en facture.' : 'Un contrat se fait signer, puis se facture chaque mois depuis sa page.';
      }; });
      $('#gar-ok', root).onclick = () => {
        const ids = $$('[data-gar]', root).filter(c => c.checked).map(c => c.dataset.gar);
        if (!ids.length) { $('#gar-refus', root).textContent = 'Coche au moins un appareil.'; $('[data-gar]', root).focus(); return; }
        close(); proposerMaintenance(g.clientId, g.items.filter(x => ids.includes(x.id)), type);
      };
    });
  }
  // L'état d'un numéro, dit comme on le dit au téléphone à un client qui appelle avec une panne.
  const etatGarantie = x => x.status !== 'vendu' ? `<span class="badge">${h(C.serialStatusLabel(x.status))}</span>`
    : !x.warrantyEndDate ? '<span class="badge">Sans garantie</span>'
    : x.expired ? `<span class="badge">Hors garantie depuis le ${C.fmtDate(x.warrantyEndDate)}</span>`
    : `<span class="badge ${x.warrantyDays <= 30 ? 'b-due' : 'b-paid'}">Garantie jusqu'au ${C.fmtDate(x.warrantyEndDate)}</span>`;
  const pieceDeProposition = d => d ? `<a href="#/doc/${h(d.id)}">${h(d.number || (d.type === 'devis' ? 'Devis en brouillon' : 'Contrat en brouillon'))}</a> <span class="badge ${['signé', 'accepté'].includes(d.status) ? 'b-paid' : ['refusé', 'terminé'].includes(d.status) ? '' : 'b-due'}">${h(d.status)}</span><small class="mu"> ${d.type === 'devis' ? 'devis' : 'contrat'} du ${C.fmtDate(d.date)}</small>` : '';
  // (1.322.0) Le parc sous garantie pour le comptable : à la clôture, il juge s'il faut une provision pour les réparations que
  // l'entreprise fera gratuitement sur ce qu'elle a déjà vendu. Elle lui envoie l'état à une date (le 31 décembre passé s'il
  // y avait des appareils garantis, sinon aujourd'hui ; la date se change) ; renvoyé pour la même date, il remplace le premier.
  const garComptable = { date: '' };
  const signatureGaranties = e => JSON.stringify([Number(e.nombre) || 0, Number(e.ht) || 0,
    (e.articles || []).map(a => [a.libelle, Number(a.nombre) || 0, Number(a.ht) || 0, a.fin]), Number((e.annee || {}).nombre) || 0, Number((e.annee || {}).ht) || 0]);
  function dateGarantiesParDefaut() {
    const finAn = `${Number(C.today().slice(0, 4)) - 1}-12-31`;
    return C.etatDesGaranties(data, finAn, company()).nombre ? finAn : C.today();
  }
  function carteGarantiesPourLeComptable() {
    if (!garComptable.date) garComptable.date = dateGarantiesParDefaut();
    const e = C.etatDesGaranties(data, garComptable.date, company()), cur = company().currency;
    const deja = (data.etatsGaranties || []).find(x => x.date === e.date) || null;
    const pareil = !!deja && signatureGaranties(deja) === signatureGaranties(e);
    const longue = e.articles.reduce((m, a) => (a.fin > m ? a.fin : m), '');
    const resume = e.nombre ? `${pl(e.nombre, 'appareil')} sous garantie chez ${pl(e.clients, 'client')}, vendus <b class="nw">${C.money(e.ht, cur)}</b> HT ; la plus longue garantie court jusqu'au ${C.fmtDate(longue)}.`
      : 'Aucun appareil livré n\'est sous garantie à cette date : il n\'y a rien à envoyer.';
    const an = e.annee.nombre ? ` Vendus avec une garantie en ${e.date.slice(0, 4)} : ${pl(e.annee.nombre, 'appareil')}, ${C.money(e.annee.ht, cur)} HT.` : '';
    const le = deja ? C.fmtDate(C.jourDeLInstant(deja.envoyeLe)) : '';
    const envoi = !deja ? '' : pareil ? `<p class="small ligne-ok" id="gc-deja"><span aria-hidden="true">✓</span> Envoyé le ${le} : c'est l'état d'aujourd'hui.</p>`
      : `<p class="small warn-text" id="gc-deja">Envoyé le ${le} : depuis, un appareil livré ou rendu, ou une garantie, l'a changé. Renvoie-le pour que ton comptable ait le bon.</p>`;
    return `<div class="cf-carte" id="gc-carte"><h2>Le parc sous garantie pour ton comptable ${info('gar.etatComptable')}</h2>
      <p class="small muted">À la clôture, ton comptable juge s'il faut une provision pour les réparations que tu feras gratuitement sous garantie. Envoie-lui ce qui est encore garanti à cette date : par article, combien d'appareils et ce qu'ils ont été vendus (ni tes clients ni les numéros).</p>
      <div class="filters"><label class="small">${lbl('Au', 'gar.etatDate')} ${dateFieldHtml('', 'garDate', garComptable.date, {})}</label></div>
      <p class="small" id="gc-resume">${resume}${an}</p>
      ${envoi}
      <div class="inline"><button class="btn btn-sm" id="gc-envoyer" ${e.nombre && !pareil ? '' : 'disabled'}
        title="${!e.nombre ? 'Rien sous garantie à cette date.' : pareil ? 'Ton comptable a déjà cet état.' : ''}">${deja && !pareil ? 'Renvoyer' : 'Envoyer'} l'état du ${C.fmtDate(e.date)}</button></div></div>`;
  }
  function envoyerEtatDesGaranties() {
    const e = C.etatDesGaranties(data, garComptable.date, company());
    if (!e.nombre) return null;
    data.etatsGaranties = (data.etatsGaranties || []).filter(x => x.date !== e.date)
      .concat([{ id: 'eg-' + e.date, date: e.date, envoyeLe: new Date().toISOString(), nombre: e.nombre, clients: e.clients, ht: e.ht, articles: e.articles, annee: e.annee }]);
    save(true);
    return e;
  }
  function brancherGarantiesPourLeComptable(redessiner) {
    const champ = $('#gar-comptable input[name=garDate]');
    if (champ) champ.onchange = () => { garComptable.date = champ.value || C.today(); redessiner(); };
    const b = $('#gc-envoyer');
    if (b) b.onclick = () => {
      if (licenceBlock('Envoyer l\'état du parc sous garantie', 'stock')) return;
      const e = envoyerEtatDesGaranties();
      if (!e) return;
      redessiner();
      const cur = company().currency;
      toastUndo(`Le parc sous garantie au ${C.fmtDate(e.date)} est chez ton comptable : ${pl(e.nombre, 'appareil')}, vendus ${C.money(e.ht, cur)} HT. Il juge s'il faut une provision.`,
        () => ecrireAuComptable(`Bonjour, l'état de mon parc sous garantie au ${C.fmtDate(e.date)} est envoyé : ${pl(e.nombre, 'appareil')}, vendus ${C.money(e.ht, cur)} HT. Peux-tu en tenir compte à la clôture ?`), 'Le dire à mon comptable');
    };
  }
  routes.garanties = () => {
    const tete = actions => `<div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<a href="#/stock">Stock</a>${ICONE_CHEVRON}<span>Garanties</span></div><h1>Garanties ${info('ser.ending')}</h1><p class="sous">Ce que tes clients ont chez eux, jusqu'à quand c'est garanti, et le bon moment pour leur proposer un contrat de maintenance</p></div><div class="actions">${actions || ''}</div></div>`;
    // 10.12.0 — une entreprise qui ne suit AUCUN article par numéro de série lisait « aucune
    // garantie ne se termine dans les 90 prochains jours », sous un sélecteur de durée : une
    // phrase rassurante sur un univers vide (7.0.0). La page dit à quoi elle sert et donne le geste
    // qui la remplit — la fiche d'un article, arrivée déjà suivie par numéro.
    if (!C.serializedItems(data).length) {
      $('#view').innerHTML = `${tete()}<div class="lf mg ca gar">
        ${etatVide('Aucun article suivi par numéro de série', [
          'Cette page annonce les garanties qui se terminent chez tes clients : c\'est le moment naturel de proposer un contrat de maintenance. Elle se remplit à partir des numéros de série enregistrés à la vente.',
          'Un article se suit par numéro quand on veut savoir <b>quel appareil</b> est chez <b>quel client</b> : un ordinateur, une machine, un climatiseur. Les fournitures vendues au mètre ou au kilo ne se suivent pas ainsi.'
        ], data.catalog.length
          ? [['g-choisir', 'Choisir un article à suivre…', true], ['g-suivre', '+ Nouvel article suivi']]
          : [['g-suivre', '+ Nouvel article suivi', true]])}</div>`;
      // Les mêmes gestes que « Numéros de série » dans le Stock : une prestation du catalogue qu'on
      // se met à suivre, ou une fiche neuve suivie en stock ET par numéro (un numéro de série suppose
      // une quantité), avec le garde-fou de création du formulaire.
      if ($('#g-choisir')) $('#g-choisir').onclick = () => choisirArticleASuivre(() => render());
      $('#g-suivre').onclick = () => catalogForm(articleNeuf({ tracked: true, serialized: true }), it => { if (it) render(); }, { creation: true, titre: 'Nouvel article suivi par numéro' });
      return;
    }
    const s = garState;
    const peutProposer = !enLecture('documents');
    const draw = () => {
      const ix = C.propositionsDeGarantie(data);
      const tous = C.serialList(data);
      const vendus = tous.filter(x => x.status === 'vendu');
      const aProposer = C.garantiesAProposer(data, s.days, undefined, ix);
      const groupes = C.garantiesParClient(aProposer);
      const proposees = vendus.filter(x => ix.has(x.id)).sort((a, b) => (a.warrantyEndDate || '9').localeCompare(b.warrantyEndDate || '9'));
      const expirees = vendus.filter(x => x.expired && !ix.has(x.id)).sort((a, b) => b.warrantyEndDate.localeCompare(a.warrantyEndDate));
      const sous = vendus.filter(x => x.underWarranty);
      const nClients = new Set(sous.map(x => x.clientId).filter(Boolean)).size;
      // Les pièces, pas les appareils : un contrat pour trois climatiseurs est UNE proposition qui attend sa réponse.
      const pieces = [...new Set(proposees.map(x => ix.get(x.id)))];
      const nSignees = pieces.filter(d => ['signé', 'accepté'].includes(d.status)).length;
      const nRefusees = pieces.filter(d => d.status === 'refusé').length;
      const nAttente = pieces.length - nSignees - nRefusees;
      const prochaine = vendus.filter(x => x.underWarranty && !ix.has(x.id)).sort((a, b) => a.warrantyEndDate.localeCompare(b.warrantyEndDate))[0];
      const chiffre = (l, v, sousT, ton, aller) => `<div class="mg-chiffre"${aller ? ` data-aller="${aller}" role="button" tabindex="0"` : ''}><span class="mu">${l}</span><b class="${ton || ''}">${v}</b><small>${sousT}</small></div>`;
      $('#gar-resume').innerHTML = chiffre('À proposer', String(aProposer.length), aProposer.length ? `finissent d'ici ${s.days} jours, chez ${pl(groupes.length, 'client')}` : `rien d'ici ${s.days} jours`, aProposer.length ? 'ambre' : 'vert', aProposer.length ? 'g-aproposer' : '')
        + chiffre('Déjà proposées', String(proposees.length), proposees.length ? `en ${pl(pieces.length, 'pièce')} : ${[nSignees ? `${nSignees} signée${nSignees > 1 ? 's' : ''}` : '', nAttente ? `${nAttente} en attente de réponse` : '', nRefusees ? `${nRefusees} refusée${nRefusees > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')}` : 'aucune proposition faite', nSignees === pieces.length && pieces.length ? 'vert' : '', proposees.length ? 'g-proposees' : '')
        + chiffre('Sous garantie', String(sous.length), sous.length ? `chez ${pl(nClients, 'client')}` : 'aucun appareil garanti chez un client', '')
        + chiffre('Hors garantie', String(expirees.length), expirees.length ? 'sans contrat proposé — voir lesquels' : 'aucun', '', expirees.length ? 'g-expirees' : '');
      $$('#gar-resume [data-aller]').forEach(x => {
        const aller = () => { const c = $('#' + x.dataset.aller); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
        x.onclick = aller; x.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aller(); } };
      });
      const client = x => x.clientId ? `<a href="#/client/${h(x.clientId)}">${h(x.clientName || 'Client')}</a>` : '<span class="mu">sans client</span>';
      const appareil = x => `<b>${h(x.itemLabel)}</b><div class="small muted">n° ${h(x.serial)}</div>`;
      const q = s.q.trim().toLowerCase();
      let corps;
      if (q) {
        const trouves = tous.filter(x => `${x.serial} ${x.itemLabel} ${x.clientName}`.toLowerCase().includes(q));
        const pg = paginate(trouves, s.pages.q);
        corps = trouves.length ? `<div class="section-head"><h2>Ce que la recherche trouve</h2></div>
          <table class="list gar-t" id="g-trouves"><thead><tr><th>Appareil</th><th>Client</th><th>Livré le</th><th>Garantie</th><th>Proposition</th><th></th></tr></thead><tbody>
          ${pg.rows.map(x => `<tr data-ser-id="${h(x.id)}"><td>${appareil(x)}</td><td>${x.status === 'vendu' ? client(x) : '<span class="mu">—</span>'}</td><td class="nw">${x.outDate ? C.fmtDate(x.outDate) : '<span class="mu">—</span>'}</td><td>${etatGarantie(x)}</td><td>${pieceDeProposition(ix.get(x.id)) || '<span class="mu">—</span>'}</td><td class="actions"><button type="button" class="btn btn-sm" data-ouvrir-ser="${h(x.id)}">Ouvrir le numéro…</button></td></tr>`).join('')}
          </tbody></table>${pagerBar(pg.pg, { noun: 'numéro' })}`
          : `<div class="mg-vide"><b>Aucun numéro ne correspond à « ${h(s.q.trim())} »</b><span>La recherche lit le numéro de série, l'article et le client, sur tous les numéros (en stock, chez un client, retournés).</span></div>`;
      } else {
        const pgA = paginate(groupes, s.pages.ap), pgP = paginate(proposees, s.pages.pr), pgE = paginate(expirees, s.pages.ex);
        // Un seul bouton principal : celui du premier client à qui l'on peut proposer (un numéro sans client n'en a pas).
        const principal = pgA.rows.find(g => g.clientId);
        const ligneGroupe = g => {
          const f = g.items[0];
          return `<tr data-groupe="${h(g.clientId || f.id)}"><td>${g.clientId ? `<a href="#/client/${h(g.clientId)}"><b>${h(g.clientName)}</b></a>` : '<span class="mu">sans client</span>'}</td>
            <td>${g.items.map(x => `<div>${h(x.itemLabel)} <span class="small muted">n° ${h(x.serial)}</span></div>`).join('')}</td>
            <td class="nw"><b>${C.fmtDate(f.warrantyEndDate)}</b><div class="small ${f.warrantyDays <= 30 ? 'ambre' : 'muted'}">dans ${pl(f.warrantyDays, 'jour')}</div></td>
            ${g.clientId ? rowMenuCell('g:' + g.clientId, peutProposer ? `<button type="button" class="btn btn-sm${principal === g ? ' btn-primary' : ''}" data-proposer="${h(g.clientId)}">${g.items.length > 1 ? `Proposer un contrat (${g.items.length})` : 'Proposer un contrat'}</button>` : '')
              : `<td class="actions row-actions"><button type="button" class="btn btn-sm" data-rattacher="${h(f.id)}">Rattacher un client…</button></td>`}</tr>`;
        };
        corps = `<div id="g-aproposer"><div class="section-head"><h2>À proposer ${info('gar.aproposer')}</h2></div>
          ${groupes.length ? `<table class="list gar-t gar-groupes"><thead><tr><th>Client</th><th>Appareils</th><th>Fin de garantie</th><th></th></tr></thead><tbody>${pgA.rows.map(ligneGroupe).join('')}</tbody></table>${pagerBar(pgA.pg, { noun: 'client' })}`
            : `<div class="mg-vide"><b>Rien à proposer d'ici ${s.days} jours</b><span>${prochaine ? `La prochaine garantie qui finit sans proposition : ${h(prochaine.itemLabel)} n° ${h(prochaine.serial)} chez ${h(prochaine.clientName || 'un client')}, le <b>${C.fmtDate(prochaine.warrantyEndDate)}</b>. Elle viendra ici ${s.days} jours avant.` : 'Aucune garantie en cours sans proposition. Les appareils livrés avec une durée de garantie viendront ici avant qu\'elle finisse.'}</span></div>`}</div>
          ${proposees.length ? `<div id="g-proposees"><div class="section-head"><h2>Déjà proposées ${info('gar.proposees')}</h2></div>
            <table class="list gar-t"><thead><tr><th>Appareil</th><th>Client</th><th>Garantie</th><th>Proposition</th></tr></thead><tbody>
            ${pgP.rows.map(x => `<tr><td>${appareil(x)}</td><td>${client(x)}</td><td>${etatGarantie(x)}</td><td>${pieceDeProposition(ix.get(x.id))}</td></tr>`).join('')}
            </tbody></table>${pagerBar(pgP.pg, { noun: 'appareil' })}</div>` : ''}
          ${expirees.length ? `<div id="g-expirees"><div class="section-head"><h2>Hors garantie, sans contrat</h2></div>
            <table class="list gar-t"><thead><tr><th>Appareil</th><th>Client</th><th>Livré le</th><th>Garantie expirée le</th><th></th></tr></thead><tbody>
            ${pgE.rows.map(x => `<tr><td>${appareil(x)}</td><td>${client(x)}</td><td class="nw">${C.fmtDate(x.outDate)}</td><td class="nw">${C.fmtDate(x.warrantyEndDate)}</td>${rowMenuCell('e:' + x.id)}</tr>`).join('')}
            </tbody></table>${pagerBar(pgE.pg, { noun: 'appareil' })}</div>` : ''}`;
      }
      const garC = $('#gar-comptable');
      if (garC) { garC.innerHTML = !q && peutEcrireAuCabinet() ? carteGarantiesPourLeComptable() : ''; bindDateFields(garC); brancherGarantiesPourLeComptable(draw); }
      $('#gar-wrap').innerHTML = `<div class="mg-f"><input type="search" class="cherche" id="g-q" placeholder="Un numéro de série, un article, un client…" value="${h(s.q)}" aria-label="Chercher un appareil">
          <label class="sel nw">Finit d'ici <select id="g-days">${[30, 60, 90, 180, 365].map(d => `<option value="${d}" ${s.days === d ? 'selected' : ''}>${d} jours</option>`).join('')}</select></label></div>${corps}`;
      const qEl = $('#g-q');
      qEl.oninput = e => { s.q = e.target.value; s.pages.q.page = 1; sansPerdreLaFrappe(e.target, draw); };
      $('#g-days').onchange = e => { s.days = Number(e.target.value); s.pages.ap.page = 1; draw(); };
      $$('[data-proposer]').forEach(b => b.onclick = () => { const g = groupes.find(x => x.clientId === b.dataset.proposer); if (g) proposerPourClient(g); });
      $$('[data-rattacher]').forEach(b => b.onclick = () => { const x = serialById(b.dataset.rattacher); if (x) serialForm(x, () => draw()); });
      // (1.322.0) Un client appelle : son appareil trouvé, sa fiche s'ouvre d'ici (rendu, client, livraison, garantie).
      $$('[data-ouvrir-ser]').forEach(b => b.onclick = () => { const x = serialById(b.dataset.ouvrirSer); if (x) serialForm(x, () => draw()); });
      bindRowMenus($('#gar-wrap'), cle => {
        const [genre, id] = [cle.slice(0, 1), cle.slice(2)];
        if (genre === 'g') {
          const g = groupes.find(x => (x.clientId || x.items[0].id) === id); if (!g) return [];
          return [
            ...(g.clientId && peutProposer ? [
              { icon: 'contrat', label: 'Proposer un contrat de maintenance', hint: g.items.length > 1 ? `Une pièce pour ses ${g.items.length} appareils, à faire signer` : 'À faire signer, puis à facturer chaque mois', run: () => proposerPourClient(g) },
              { icon: 'nouveau', label: 'Faire un devis plutôt', hint: 'Une ligne par appareil, à faire accepter', run: () => proposerMaintenance(g.clientId, g.items, 'devis') }] : []),
            ...(g.clientId ? [{ icon: 'client', label: 'Ouvrir la fiche du client', hint: 'Son matériel, ses pièces', run: () => navigate('#/client/' + g.clientId) }] : []),
            ...g.items.map(x => ({ icon: 'modifier', label: `Modifier le numéro ${x.serial}…`, hint: 'Client, date de livraison, durée de garantie', run: () => { const sx = serialById(x.id); if (sx) serialForm(sx, () => draw()); } })),
          ];
        }
        const x = expirees.find(y => y.id === id); if (!x) return [];
        return [
          ...(x.clientId && peutProposer ? [{ icon: 'contrat', label: 'Proposer un contrat de maintenance', hint: 'La garantie est finie : la maintenance la remplace', run: () => proposerMaintenance(x.clientId, [x], 'contrat') }] : []),
          { icon: 'modifier', label: 'Modifier le numéro…', hint: 'Client, date de livraison, durée de garantie', run: () => { const sx = serialById(x.id); if (sx) serialForm(sx, () => draw()); } },
        ];
      });
      $$('#gar-wrap .pager').forEach(el => {
        const sec = el.closest('#g-aproposer') ? s.pages.ap : el.closest('#g-proposees') ? s.pages.pr : el.closest('#g-expirees') ? s.pages.ex : s.pages.q;
        bindPager(el.parentElement, sec, draw);
      });
    };
    const exporter = async () => {
      const ix = C.propositionsDeGarantie(data);
      const rows = C.serialList(data, { status: 'vendu' }).map(x => { const d = ix.get(x.id); return { article: x.itemLabel, numero: x.serial, client: x.clientName, livre: x.outDate || '', fin: x.warrantyEndDate || '',
        etat: !x.warrantyEndDate ? 'sans garantie' : x.expired ? 'hors garantie' : 'sous garantie', proposition: d ? `${d.number || 'brouillon'} (${d.status})` : '' }; });
      const cols = [{ key: 'article', label: 'Article' }, { key: 'numero', label: 'Numéro de série' }, { key: 'client', label: 'Client' }, { key: 'livre', label: 'Livré le', type: 'date' },
        { key: 'fin', label: 'Fin de garantie', type: 'date' }, { key: 'etat', label: 'État' }, { key: 'proposition', label: 'Proposition' }];
      const f = await bridge.saveText(`garanties-${C.today()}.csv`, C.toCsv(rows, cols));
      if (f) toast('Exporté : ' + String(f).split(/[\\/]/).pop());
    };
    $('#view').innerHTML = `${tete('<button type="button" class="btn" id="g-export">Exporter</button>')}
      <div class="lf mg ca gar"><div class="cf-carte mg-resume" id="gar-resume"></div><div id="gar-comptable"></div><div class="cf-carte"><div class="cf-onglet"><div id="gar-wrap"></div></div></div></div>`;
    $('#g-export').onclick = () => exporter().catch(e => toast(plainError(e), true));
    draw();
  };

  // ---------- Immobilisations et amortissements (3.5.0) ----------
  const assetById = id => data.assets.find(a => a.id === id);
  // (1.289.0) La facture de la cession d'un bien : la même recherche pour la fiche et le tableau des sorties (6.8.1).
  const factureDeCession = a => data.documents.find(d => d.assetId === a.id && d.type === 'facture') || null;
  // `supplierItems` vit dans l'éditeur d'achat : ici on refait la liste, sans la sortir de son contexte.
  const supItems = garder => fournisseursEnService(garder)
    .map(x => ({ v: x.id, label: x.name, sub: x.contact || '', text: `${x.name} ${x.contact || ''}` }));

  function assetForm(asset, done, preset) {
    if (!asset && licenceBlock('Créer la fiche du bien', 'immos')) return;
    // 10.12.0 — la famille partait sur « Matériel informatique » (et 3 ans) avec « Ordinateur
    // portable du bureau » en invite : le métier de l'auteur, proposé à une menuiserie qui
    // enregistrait sa scie à format — et une durée de trois ans que personne n'avait décidée. La
    // famille se CHOISIT ; c'est elle qui propose la durée (la durée est une décision, 3.5.0).
    const a = asset || Object.assign({ id: C.uid(), label: '', category: '', date: C.today(), amount: 0,
      residual: 0, years: '', supplierId: '', purchaseId: '', lineIndex: null, notes: '' }, preset || {});
    modal(`<h2>${asset ? 'Modifier l\'immobilisation' : 'Nouvelle immobilisation'}</h2>
      <p class="small muted">Un bien qui reste dans l'entreprise ne se déduit pas d'un coup : il se déduit un peu chaque année, pendant sa durée d'usage. <em>À VÉRIFIER\u2060 avec ton comptable : la durée dépend de la nature du bien.</em></p>
      <form id="imf" class="grid-2">
        <label class="field span-2 obligatoire">${lbl('Désignation', 'immo.label')}<input type="text" name="label" value="${h(a.label)}" placeholder="Le bien, tel que tu l'appelles"></label>
        <label class="field obligatoire">${lbl('Famille', 'immo.class')}<select name="category"><option value="" ${a.category ? '' : 'selected'}>— Choisis la famille —</option>${C.DEFAULT_ASSET_CLASSES.map(([v, l]) => `<option value="${v}" ${a.category === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${dateFieldHtml(lbl('Mise en service', 'immo.date'), 'date', a.date, { obligatoire: true })}
        ${field(lbl(`Valeur d'acquisition HT (${h(C.normCurrency(company().currency))})`, 'immo.amount'), 'amount', a.amount || 0, 'number', 'step="0.001" min="0" class="num"').replace('class="field"', 'class="field obligatoire"')}
        ${field(lbl('Durée (années)', 'immo.years'), 'years', a.years || '', 'number', 'step="1" min="1" max="50" class="num"').replace('class="field"', 'class="field obligatoire"')}
        ${field(lbl(`Valeur résiduelle (${h(C.normCurrency(company().currency))})`, 'immo.residual'), 'residual', a.residual || 0, 'number', 'step="0.001" min="0" class="num"')}
        <div class="field">${lbl('Fournisseur', 'immo.supplier')}
          ${combo({ name: 'supplierId', value: a.supplierId || '', items: supItems(a.supplierId), placeholder: '— Aucun —', search: 'Rechercher un fournisseur…' })}
        </div>
        <label class="field span-2" id="imf-entree" hidden>${lbl('Dans tes comptes SkanFact depuis', 'immo.entree')}<select name="entreeLe"></select></label>
        <div class="span-2 annonce-stable" id="amort-hint"></div>
        <label class="field span-2">${lbl('Notes', 'immo.notes')}<input type="text" name="notes" value="${h(a.notes || '')}"></label>
      </form>
      <div class="modal-actions">
        ${asset ? '<button class="btn btn-danger" id="del-imm" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        bindCombo($('[data-combo=supplierId]', root), { items: supItems(a.supplierId), placeholder: '— Aucun —' });
        // La famille propose sa durée usuelle, mais ne l'impose pas : si l'utilisateur a déjà touché
        // le champ, on ne l'écrase pas derrière son dos.
        let yearsTouched = !!asset;
        $('input[name=years]', root).oninput = () => { yearsTouched = true; };
        // (1.390.352, essai comptable T4) Un bien d'avant SkanFact (saisi à la main, en service avant l'exercice en cours) :
        // depuis quand SkanFact tient ses comptes. Ses amortissements d'avant entrent avec lui ce jour-là (28 contre report à
        // nouveau) ; sans ce choix, ils devenaient des charges d'années que personne ne tient ici. Un bien déjà enregistré
        // garde ce qu'il avait (rien ne change derrière le dos) ; un nouveau part du premier exercice que SkanFact tient.
        const selEntree = $('select[name=entreeLe]', root);
        let entreeTouchee = false;
        // « input » part avant le « change » et remonte au formulaire, qui redessine : le choix se note dès « input ».
        selEntree.oninput = selEntree.onchange = () => { entreeTouchee = true; };
        const choixEntree = (date) => {
          const ans = Number(C.today().slice(0, 4));
          const y0 = Number(String(date || '').slice(0, 4));
          const montrer = !a.purchaseId && y0 > 0 && y0 < ans;
          $('#imf-entree', root).hidden = !montrer;
          if (!montrer) { selEntree.innerHTML = '<option value=""></option>'; return; }
          const garde = entreeTouchee ? selEntree.value : asset ? (a.entreeLe || '') : (() => { const d = C.debutDansSkanFact(data, C.today()); return d > date ? d : ''; })();
          const jours = [];
          for (let y = y0 + 1; y <= ans + 1; y++) jours.push(`${y}-01-01`);
          if (garde && garde > date && !jours.includes(garde)) jours.push(garde);
          jours.sort();
          selEntree.innerHTML = `<option value="">Dès sa mise en service (SkanFact tient aussi les années d'avant)</option>${jours.map(j => `<option value="${j}">${h(C.fmtDate(j))}</option>`).join('')}`;
          selEntree.value = garde && garde > date && jours.includes(garde) ? garde : '';
        };
        const hint = () => {
          const v = formValues($('#imf', root));
          choixEntree(v.date);
          const draft = { ...a, ...v, amount: Number(v.amount) || 0, residual: Number(v.residual) || 0, years: Number(v.years) || 0, entreeLe: $('#imf-entree', root).hidden ? '' : selEntree.value };
          const rows = C.assetSchedule(draft);
          const el = $('#amort-hint', root);
          if (!rows.length) { el.innerHTML = `<span class="small muted">${v.category ? 'Renseigne une valeur, une durée et une date de mise en service pour voir le plan d\'amortissement.' : 'Choisis la famille du bien : elle propose sa durée d\'amortissement usuelle, que tu pourras changer.'}</span>`; return; }
          const cur = company().currency;
          const ant = draft.entreeLe ? C.amortissementsAnterieurs(draft) : { montant: 0 };
          const avant = ant.montant ? `<span class="small" id="amort-avant">Déjà amorti avant SkanFact : <b>${C.money(ant.montant, cur)}</b> (${ant.de === ant.a ? ant.de : `${ant.de} à ${ant.a}`}). Ce cumul entre avec le bien le ${h(C.fmtDate(draft.entreeLe))}, contre le report à nouveau : il ne redevient pas une charge. Valeur nette ce jour-là : <b>${C.money(C.round3(draft.amount - ant.montant), cur)}</b>.</span><br>` : '';
          el.innerHTML = `${avant}<span class="small muted">Plan sur ${pl(rows.length, 'exercice')} — ${rows.slice(0, 4).map(r => `<b>${r.year}</b> : ${C.money(r.annuity, cur)}`).join(' · ')}${rows.length > 4 ? ' · …' : ''}</span>`;
        };
        $('select[name=category]', root).onchange = e => {
          if (!yearsTouched && e.target.value) $('input[name=years]', root).value = C.assetClassYears(e.target.value);
          hint();
        };
        // (1.314.0) Une date se valide en quittant son champ (« change » sur le champ caché) : l'aperçu la suit, sinon il
        // montrait le plan de l'ancienne date (vitrine posée le 15/03, plan calculé au 10/03).
        $('#imf', root).oninput = hint; $('#imf', root).onchange = hint; hint();
        $('#ok', root).onclick = async () => {
          const v = formValues($('#imf', root));
          // Un refus MONTRE le champ (7.20.0) : sept champs, et un bandeau de 2,6 secondes.
          const champ = n => $(`[name=${n}]`, root);
          if (!v.label.trim()) return refus(champ('label'), 'Donne un nom à ce bien.');
          if (!v.category) return refus(champ('category'), 'Choisis la famille du bien : elle propose sa durée d\'amortissement.');
          if (!(Number(v.amount) > 0)) return refus(champ('amount'), 'La valeur d\'acquisition doit être supérieure à zéro.');
          if (!(Number(v.years) > 0)) return refus(champ('years'), 'La durée d\'amortissement doit être d\'au moins un an.');
          if (Number(v.residual) >= Number(v.amount)) return refus(champ('residual'), 'La valeur résiduelle doit rester inférieure à la valeur d\'acquisition.');
          if (!v.date) return refus(champ('date'), 'Date de mise en service invalide.');
          // (1.364.0, bout en bout 31) Un bien en service depuis un mois clôturé s'enregistre : sa mise en service est un
          // fait, pas une date qu'on refait « à aujourd'hui » (le plan serait faux). Seule son entrée dans les livres se
          // date au premier jour ouvert, et c'est dit avant d'enregistrer. Ce qui est déjà entré dans un mois clôturé,
          // lui, ne bouge plus.
          if (asset && closedBlock(C.entreeDuBien(a), 'Ce bien')) return;
          if (!asset && licenceBlock('Créer la fiche du bien', 'immos')) return;
          // (1.390.352, T4) Le jour où SkanFact commence à tenir ce bien, quand il est choisi.
          let entreeLe = !a.purchaseId && !$('#imf-entree', root).hidden && v.entreeLe > v.date ? v.entreeLe : '';
          delete v.entreeLe;
          // Un jour choisi dans une période clôturée cède la place au premier jour ouvert (rien ne bouge dans un mois clôturé).
          const choisi = !!entreeLe && !C.isClosedDate(data, entreeLe);
          if (!choisi) entreeLe = '';
          if (C.isClosedDate(data, v.date)) {
            if (!choisi) entreeLe = asset && a.entreeLe && !C.isClosedDate(data, a.entreeLe) ? a.entreeLe : C.addDays(C.closedUntil(data), 1);
            if (!choisi && !(asset && a.entreeLe === entreeLe && a.date === v.date) && !await confirmDialog(
              `Ce bien est en service depuis le ${C.fmtDate(v.date)}, dans une période clôturée jusqu'au ${C.fmtDate(C.closedUntil(data))}.\n\nSon amortissement part bien du ${C.fmtDate(v.date)}. Son entrée dans tes livres, elle, se date au ${C.fmtDate(entreeLe)}, le premier jour ouvert : rien de ce que ton comptable a déjà reçu ne change.`,
              'Enregistrer le bien', false, { titre: 'Un bien d\'avant la clôture' })) return;
          }
          Object.assign(a, v, { amount: Number(v.amount), residual: Number(v.residual) || 0, years: Number(v.years) });
          if (entreeLe) a.entreeLe = entreeLe; else delete a.entreeLe;
          if (!asset) data.assets.push(a);
          save(true); close(); if (done) done(a);
        };
        if ($('#del-imm', root)) $('#del-imm', root).onclick = async () => {
          if (!await confirmDialog(`Supprimer « ${a.label} » ?${a.purchaseId ? ' La ligne d\'achat correspondante repassera dans « À immobiliser ».' : ''} L\'achat lui-même n\'est pas touché.`)) return;
          if (closedBlock([C.entreeDuBien(a), a.disposal && a.disposal.date], 'Ce bien')) return;
          forget('assets', a.id, a.label);
          data.assets = data.assets.filter(x => x.id !== a.id);
          save(true); close(); navigate('#/immos');
        };
      });
  }

  // Céder un bien moins de cinq ans après son acquisition peut obliger à reverser une part de la TVA
  // récupérée à l'achat. SkanFact ne calcule rien : il rappelle la question au bon moment.
  // 10.12.0 — la phrase parlait toujours au futur d'une VENTE : « n'aura été détenu… avant de
  // conclure la vente », y compris sur la fiche d'un bien déjà sorti, et d'un bien mis au rebut qui
  // n'a été vendu à personne. Elle dit maintenant ce qui est : au passé une fois la sortie enregistrée,
  // et « la vente » seulement quand un prix a été donné.
  const vatWarning = (asset, dateIso, { vente = true, passe = false } = {}) => {
    if (!asset.date || !dateIso || dateIso < asset.date) return '';
    if (C.days360(asset.date, dateIso) >= 5 * 360) return '';
    return `Ce bien ${passe ? 'n\'a été détenu' : 'n\'aura été détenu'} que ${dureeDetenue(C.days360(asset.date, dateIso))}. Une sortie avant cinq ans peut imposer de reverser une partie de la TVA récupérée à l'achat — <em>À VÉRIFIER\u2060 avec ton comptable${vente && !passe ? ' avant de conclure la vente' : ''}.</em>`;
  };
  // 10.12.0 — « détenu que 1 mois » pour une sortie le jour même de la mise en service : le
  // `Math.max(1, …)` arrondissait le néant à un mois, et « 40 mois » se relit mal quand on pense en
  // années. La durée se dit comme on la dit.
  function dureeDetenue(jours) {
    const mois = Math.floor(Math.max(0, jours) / 30);
    if (mois < 1) return 'moins d\'un mois';
    if (mois < 12) return `${mois} mois`;
    const ans = Math.floor(mois / 12), reste = mois % 12;
    return pl(ans, 'an') + (reste ? ` et ${reste} mois` : '');
  }

  // 10.12.0 — la fenêtre de sortie s'ouvrait sur « moins-value de 18 489,722 DT » en orange, avec le
  // prix à son zéro par défaut : une alarme sur un chiffre que personne n'avait encore donné. Tant
  // qu'aucun prix n'est donné (vide ou zéro), on dit la valeur nette et ce qu'elle deviendrait sans
  // prix, en gris — la même phrase que la fiche d'un bien sorti sans prix ; la couleur n'arrive
  // qu'avec un prix, c'est lui qui fait une plus- ou une moins-value.
  function annonceSortie(r, avecPrix, cur) {
    const vnc = `Valeur nette comptable au ${C.fmtDate(r.date)} : <b>${C.money(r.nbv, cur)}</b>`;
    if (!avecPrix) return `<span class="small muted">${vnc}. Sans prix (mis au rebut, volé), la sortie est une moins-value de ce montant ; si tu le vends, indique le prix obtenu.</span>`;
    return `<span class="small">${vnc} — `
      + (r.result >= 0
        ? `<span class="ok-text">plus-value de ${C.money(r.result, cur)}</span>`
        : `<span class="warn-text">moins-value de ${C.money(-r.result, cur)}</span>`)
      // E-11 : la seconde moitié de la phrase suit la première — « cette plus-value » écrit
      // sous une moins-value se lisait comme une faute sur un chiffre qu'on vient d'annoncer.
      + `. <em>À VÉRIFIER\u2060 avec ton comptable : le traitement fiscal de cette ${r.result >= 0 ? 'plus-value' : 'moins-value'}.</em></span>`;
  }

  function disposalForm(asset, done) {
    const d = { ...(asset.disposal || { date: C.today(), amount: 0, reason: '' }) };
    const cur = company().currency;
    modal(`<h2>Sortie de « ${h(asset.label)} »</h2>
      <p class="small muted">Vendu, mis au rebut ou volé : le bien quitte l'actif. On amortit jusqu'au jour de la sortie, puis on compare le prix obtenu à ce qu'il valait encore dans les comptes.</p>
      <form id="dsf" class="grid-2">
        ${dateFieldHtml(lbl('Date de sortie', 'immo.disposal'), 'date', d.date, { obligatoire: true })}
        ${field(lbl(`Prix de cession HT (${h(C.normCurrency(company().currency))})`, 'immo.disposalPrice'), 'amount', asset.disposal ? (d.amount || 0) : '', 'number', 'step="0.001" min="0" class="num" placeholder="0 si mis au rebut ou volé"')}
        <label class="field span-2">${lbl('Motif', 'immo.disposalReason')}<input type="text" name="reason" value="${h(d.reason || '')}" placeholder="Revendu, mis au rebut, volé…"></label>
        <div class="span-2 annonce-stable" id="dsf-hint"></div>
      </form>
      <div class="modal-actions">
        ${/* 10.12.0 — remettre un bien à l'actif se refait d'un clic (« Sortir du patrimoine ») : ce
             n'est pas un geste destructeur, donc pas de rouge — ni ici, ni dans la question. */''}
        ${asset.disposal ? '<button class="btn" id="undo-dis" style="margin-inline-end:auto">Annuler la sortie</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer la sortie</button></div>`,
      (root, close) => {
        const hint = () => {
          const v = formValues($('#dsf', root));
          const r = C.disposalResult({ ...asset, disposal: { date: v.date, amount: Number(v.amount) || 0 } });
          const el = $('#dsf-hint', root);
          if (!r) { el.innerHTML = ''; return; }
          const tva = vatWarning(asset, v.date, { vente: Number(v.amount) > 0 });
          el.innerHTML = annonceSortie(r, Number(v.amount) > 0, cur)
            + (tva ? `<div class="small warn-text mt">${tva}</div>` : '');
        };
        $('#dsf', root).oninput = hint; $('#dsf', root).onchange = hint; hint();
        $('#ok', root).onclick = async () => {
          const v = formValues($('#dsf', root));
          const champ = n => $(`#dsf [name=${n}]`, root);
          if (!v.date) return refus(champ('date'), 'Indique la date de sortie.');
          if (v.date < asset.date) return refus(champ('date'), `La sortie ne peut pas précéder la mise en service (${C.fmtDate(asset.date)}).`);
          if (v.date > C.today() && !await confirmDialog(`La date (${C.fmtDate(v.date)}) est dans le futur. Enregistrer quand même ?`, 'Enregistrer', undefined, { titre: 'Une sortie datée dans le futur' })) return;
          if (closedBlock([asset.disposal && asset.disposal.date, v.date], 'Cette sortie')) return;
          // Un prix laissé VIDE n'est pas un prix décidé : on demande une fois si le bien sort vraiment
          // sans être vendu. Un « 0 » tapé, lui, est une réponse.
          if (String(v.amount).trim() === '') {
            const r = C.disposalResult({ ...asset, disposal: { date: v.date, amount: 0 } });
            if (!await confirmDialog(`Aucun prix de cession : « ${asset.label} » sort sans être vendu (mis au rebut, volé)${r && r.nbv > 0 ? `, avec une moins-value de ${C.money(r.nbv, cur)}` : ''}. C'est bien ça ?`, 'Oui, sans prix', false, { titre: 'Une sortie sans prix de vente' })) { champ('amount').focus(); return; }
          }
          asset.disposal = { date: v.date, amount: Number(v.amount) || 0, reason: v.reason || '' };
          save(true); close(); if (done) done(asset);
        };
        if ($('#undo-dis', root)) $('#undo-dis', root).onclick = async () => {
          if (!await confirmDialog('Remettre ce bien à l\'actif ? L\'amortissement reprendra comme s\'il n\'était jamais sorti.', 'Remettre à l\'actif', false)) return;
          if (closedBlock(asset.disposal && asset.disposal.date, 'Cette sortie')) return;
          delete asset.disposal; save(true); close(); if (done) done(asset);
        };
      });
  }

  const immoState = { tab: 'tableau', year: C.today().slice(0, 4) };
  const IMMO_TABS = [['tableau', 'Tableau des amortissements'], ['attente', 'À immobiliser'], ['sorties', 'Sorties et cessions']];

  routes.immos = () => {
    const cur = company().currency;
    const s = immoState;
    // (1.390.421) Chaque année depuis le premier bien, pas les seules années d'achat : un bien s'amortit tous les ans. En janvier,
    // l'année à clôturer n'avait plus ni son tableau d'amortissement ni ses sorties si rien n'y avait été acheté.
    const cetteAnnee = Number(C.today().slice(0, 4));
    const anneesBiens = data.assets.map(a => Number((/^(?:19|20)\d\d/.exec(a.date || '') || [])[0])).filter(Boolean);
    const derniere = Math.max(cetteAnnee, ...anneesBiens);
    const years = Array.from({ length: derniere - Math.min(cetteAnnee, ...anneesBiens) + 1 }, (_, k) => String(derniere - k));
    if (!years.includes(s.year)) s.year = years[0];
    const waiting = C.assetsToCreate(data);

    // (1.390.460) Un onglet de la Comptabilité pour qui la lit : ses vues sont alors un segment, sous les onglets ; sa propre page sinon.
    const parCompta = C.vuesDePage(data, 'immos').some(p => p.id === 'compta') && !pageCachee('compta'), nomPage = parCompta ? 'Comptabilité' : 'Immobilisations', ditActif = parCompta ? 'aria-pressed' : 'aria-selected';
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>${nomPage}</span></div><h1>${nomPage}</h1><p class="sous">Ce que tu gardes plusieurs années, ce qu'il coûte chaque année, ce qu'il vaut encore</p></div>
        <div class="actions">
          <select id="im-year" ${s.tab === 'attente' ? 'hidden' : ''}>${years.map(y => `<option ${y === s.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
          <button class="btn" id="im-csv">Exporter en CSV</button>
          <button class="btn btn-primary" id="new-imm">+ Nouveau bien</button>
        </div></div>
      <div class="lf mg ca im">
        ${parCompta ? `<div class="mg-barre" id="c-barre">${ongletsCompta('immos')}</div>` : ''}
        <div class="mg-barre"><div class="pa-seg" id="im-tabs" role="${parCompta ? 'group' : 'tablist'}" aria-label="Les immobilisations">${IMMO_TABS.map(([id, label]) =>
          `<button type="button"${parCompta ? '' : ' role="tab"'} data-tab="${id}" ${ditActif}="${id === s.tab}" class="${id === s.tab ? 'active' : ''}">${label}${id === 'attente' && waiting.length ? ` <span class="nav-count">${waiting.length}</span>` : ''}</button>`).join('')}</div></div>
        <div class="cf-carte"><div class="cf-onglet" id="im-body"></div></div>
      </div>`;

    // 10.12.0 — « 1 bien à l'actif » sous une carte dont le seul bien était sorti de l'actif : le
    // compte portait sur les lignes du tableau de l'exercice, qui gardent un bien sorti en cours
    // d'année (sa dotation court jusqu'au jour de la sortie). La phrase dit les deux.
    function biensAuBilan(t, annee) {
      const sortis = t.rows.filter(r => r.out).length, restent = t.rows.length - sortis;
      return (restent ? `${pl(restent, 'bien')} à l'actif au 31/12/${annee}` : `aucun bien à l'actif au 31/12/${annee}`)
        + (sortis ? ` · ${pl(sortis, 'sorti', 'sortis')} en ${annee}` : '');
    }

    // 10.14.1 — ce que le bilan du 31/12 porte au compte 22 sans que ce tableau le montre, et
    // l'inverse (`C.immosHorsTableau`). Regardée un 1er janvier, la page disait 52 500 DT
    // d'immobilisations et le bilan 53 950, sans un mot : l'imprimante de décembre n'avait pas de
    // fiche. On le dit AU-DESSUS du tableau, avec le geste qui le règle.
    function horsTableauHtml(hors, annee) {
      const ferme = (licence.reserves || []).includes('immos');
      const liste = rows => rows.map(r => `« ${h(r.label || 'sans désignation')} » (${C.money(r.amount, cur)})`).join(', ');
      const out = [];
      if (hors.sansFiche.length) {
        const n = hors.sansFiche.length, un = n === 1;
        out.push(`<div class="warn-box mb" id="im-sans-fiche"><b>${un ? `« ${h(hors.sansFiche[0].label || 'Une ligne d\'achat')} » n'a pas de fiche` : `${n} lignes d'achat marquées « immobilisation » n'ont pas de fiche`}</b> :
          ${C.money(C.round3(hors.sansFiche.reduce((t, w) => t + w.amount, 0)), cur)} ${un ? 'est' : 'sont'} ${`${annee}-12-31` < C.today() ? `au bilan du 31/12/${h(annee)} (compte 22)` : `au bilan (compte 22) depuis ${un ? 'son' : 'leur'} achat`}, et ${un ? 'son' : 'leur'} amortissement n'est compté nulle part.
          ${ferme ? `Ton comptable ${un ? 'la' : 'les'} voit dans tes écritures et établit le plan : tu n'as rien à faire.`
            : `<div class="mt"><button class="btn btn-sm btn-primary" id="im-creer-fiche">${un ? 'Créer la fiche du bien…' : `Voir les ${n} lignes à immobiliser`}</button></div>`}</div>`);
      }
      if (hors.pasEnService.length) {
        const un = hors.pasEnService.length === 1;
        out.push(`<p class="small muted mb" id="im-pas-en-service">Au bilan du 31/12/${h(annee)} sans être dans ce tableau : ${liste(hors.pasEnService)}, acheté${un ? '' : 's'} en ${h(annee)} et mis en service plus tard. L'amortissement commence à la mise en service.</p>`);
      }
      if (hors.avantFacture.length) {
        const un = hors.avantFacture.length === 1;
        out.push(`<p class="small muted mb" id="im-avant-facture">Dans ce tableau sans être encore au bilan du 31/12/${h(annee)} : ${liste(hors.avantFacture)}, mis en service avant ${un ? 'sa facture' : 'leur facture'}. Le compte 22 ${un ? 'le' : 'les'} reçoit avec la facture d'achat.</p>`);
      }
      return out.join('');
    }
    function brancherHorsTableau(hors) {
      const b = $('#im-creer-fiche');
      if (!b) return;
      b.onclick = () => {
        if (hors.sansFiche.length > 1) return $('#im-tabs button[data-tab=attente]').click();
        const cible = hors.sansFiche[0];
        // La fiche se propose au montant d'AUJOURD'HUI (un avoir postérieur au 31/12 l'a peut-être
        // diminué) : c'est celui de la liste « à immobiliser ».
        const w = waiting.find(x => x.purchaseId === cible.purchaseId && x.lineIndex === cible.lineIndex) || cible;
        assetForm(null, () => render(), { label: w.label, amount: w.amount, date: w.date, supplierId: w.supplierId, purchaseId: w.purchaseId, lineIndex: w.lineIndex });
      };
    }

    // 1.352.0 — les trois tableaux se feuillettent (demande de Skander : « la pagination dans toutes les listes ») : cent
    // cinquante biens faisaient six écrans. La ligne de totaux reste celle de TOUS les biens de l'exercice (2.2.0).
    const pgI = s.pgI || (s.pgI = { t: { page: 1 }, w: { page: 1 }, d: { page: 1 } });
    function drawTable() {
      const y = Number(s.year);
      const t = C.assetTotals(data, y);
      const hors = C.immosHorsTableau(data, y);
      // (1.390.390) L'année en cours, le résultat ne compte la dotation que jusqu'à aujourd'hui (1.390.388) : la phrase le dit, avec
      // le montant. « Déjà comptée » sous 1 046,111 DT, quand le résultat n'en retirait que 19,444, était faux.
      const jour = C.today(), compteeAuResultat = jour >= `${y}-12-31` ? 'elle est déjà comptée dans le résultat simplifié et dans le seuil de rentabilité'
        : `le résultat simplifié et le seuil de rentabilité en comptent la part courue jusqu'à aujourd'hui (${C.money(jour < `${y}-01-01` ? 0 : C.depreciationFor(data, { from: `${y}-01-01`, to: jour }), cur)}), et l'année entière une fois l'exercice terminé`;
      // 10.12.0 — une entreprise sans AUCUN bien voyait quatre cartes à « 0,000 DT », un export sur
      // rien et une phrase sans bouton (7.0.0 : une liste vide dit à quoi elle sert et donne le geste
      // qui la remplit — ni filtres ni chiffres au-dessus du vide). Si des lignes d'achat attendent
      // leur fiche, c'est ce geste-là, l'étape suivante (U-11).
      if (!data.assets.length) {
        $('#im-body').innerHTML = etatVide('Ce que tu gardes plusieurs années',
          ['Un ordinateur, un véhicule, une machine, du mobilier : un bien qui sert plus d\'un an ne se passe pas en charge d\'un coup, il s\'<b>amortit</b> — une part de sa valeur chaque année, sur sa durée d\'utilisation.',
           waiting.length ? `${pl(waiting.length, 'ligne d\'achat attend', 'lignes d\'achat attendent')} ${waiting.length > 1 ? 'leur fiche : tant qu\'elles n\'existent pas, leur amortissement n\'est' : 'sa fiche : tant qu\'elle n\'existe pas, son amortissement n\'est'} déduit nulle part.`
             : 'Enregistre-le ici avec sa valeur et sa date de mise en service, ou saisis sa facture d\'achat avec la destination «\u00a0immobilisation\u00a0»\u00a0: SkanFact te proposera d\'en créer la fiche.'],
          waiting.length ? [['immo-vers-attente', `Voir ${pl(waiting.length, 'ligne')} à immobiliser`, true], ['immo-premier', '+ Enregistrer un autre bien']]
            : [['immo-premier', '+ Enregistrer mon premier bien', true]]);
        $('#immo-premier').onclick = () => assetForm(null, () => render());
        if ($('#immo-vers-attente')) $('#immo-vers-attente').onclick = () => $('#im-tabs button[data-tab=attente]').click();
        return;
      }
      $('#im-body').innerHTML = `${horsTableauHtml(hors, s.year)}
        <div class="mg-resume im-chiffres">
          <div class="mg-chiffre"><span class="mu">Valeur d'acquisition ${info('immo.gross')}</span><b>${montantU(t.grossActif, cur)}</b><small>${biensAuBilan(t, s.year)}</small></div>
          <div class="mg-chiffre"><span class="mu">Dotation ${s.year} ${info('immo.annuity')}</span><b>${montantU(t.annuity, cur)}</b><small>la charge de l'exercice</small></div>
          <div class="mg-chiffre"><span class="mu">Amortissement cumulé</span><b>${montantU(t.cumulActif, cur)}</b><small>au 31/12/${s.year}, depuis l'origine</small></div>
          <div class="mg-chiffre"><span class="mu">Valeur nette comptable ${info('immo.nbv')}</span><b>${montantU(t.nbv, cur)}</b><small>au 31/12/${s.year} : ce qu'il reste à amortir</small></div>
        </div>
        <div class="panel"><h2>Tableau des amortissements — ${s.year} ${info('immo.table')}</h2>
          ${t.rows.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Bien</th><th>Famille</th><th class="r">Mise en service</th><th class="r">Durée</th>
            <th class="r">Valeur HT</th><th class="r">Cumul au 01/01</th><th class="r">Dotation ${s.year} ${info('immo.annuity')}</th><th class="r">Cumul au 31/12</th><th class="r">VNC ${info('immo.nbv')}</th></tr></thead><tbody>
            ${paginate(t.rows, pgI.t).rows.map(a => `<tr class="clickable" data-aid="${h(a.id)}">
              <td><strong>${h(a.label)}</strong>${a.out ? `<div class="small warn-text">sorti le ${C.fmtDate(a.disposalResult.date)}</div>` : ''}</td>
              <td>${h(C.assetClassLabel(a.category))}</td>
              <td class="r nw">${C.fmtDate(a.date)}</td>
              <td class="r nw">${a.years} an${a.years > 1 ? 's' : ''}</td>
              ${/* Un total sous une colonne est lu comme sa somme (9.8.8) : ce qui n'y entre pas le DIT. */''}
              <td class="r nw">${a.out ? `<span class="muted">${C.money(a.amount, cur)}</span><div class="small muted">hors total</div>` : C.money(a.amount, cur)}</td>
              <td class="r nw">${C.money(a.opening, cur)}</td>
              <td class="r nw"><strong>${C.money(a.annuity, cur)}</strong></td>
              <td class="r nw">${a.out ? `<span class="muted">${C.money(a.cumulated, cur)}</span><div class="small muted">hors total</div>` : C.money(a.cumulated, cur)}</td>
              <td class="r nw">${a.out ? '<span class="muted">—</span>' : C.money(a.nbv, cur)}</td></tr>`).join('')}
            <tr class="total-row"><td colspan="4"><strong>Total</strong></td>
              <td class="r"><strong>${C.money(t.grossActif, cur)}</strong></td>
              <td class="r"><strong>${C.money(t.opening, cur)}</strong></td>
              <td class="r"><strong>${C.money(t.annuity, cur)}</strong></td>
              <td class="r"><strong>${C.money(t.cumulActif, cur)}</strong></td>
              <td class="r"><strong>${C.money(t.nbv, cur)}</strong></td></tr>
          </tbody></table></div>${pagerBar(paginate(t.rows, pgI.t).pg, { noun: 'bien' })}
          ${t.rows.some(r => r.out) ? `<p class="small muted mt">${t.rows.filter(r => r.out).length > 1 ? 'Les biens sortis' : 'Le bien sorti'} en ${s.year} ${t.rows.filter(r => r.out).length > 1 ? 'comptent' : 'compte'} dans la dotation de l'année, jusqu'au jour de la sortie ; au 31/12, ${t.rows.filter(r => r.out).length > 1 ? 'ils ne sont' : 'il n\'est'} plus à l'actif : ${t.rows.filter(r => r.out).length > 1 ? 'ni leur valeur ni leur cumul n\'entrent' : 'ni sa valeur ni son cumul n\'entrent'} dans le total.</p>` : ''}
          <p class="small muted mt">Amortissement linéaire, au prorata du nombre de jours d'utilisation la première année (base 360). La dotation de l'exercice est une <b>charge</b> : ${compteeAuResultat}. <em>À VÉRIFIER\u2060 avec ton comptable : les durées retenues et la règle de prorata.</em></p>`
            : '<div class="empty">Aucune immobilisation pour cet exercice. Un bien qui reste dans l\'entreprise — ordinateur, véhicule, mobilier — se saisit ici, ou se crée depuis l\'onglet « À immobiliser » à partir d\'une ligne d\'achat.</div>'}
        </div>`;
      $$('#im-body tr[data-aid]').forEach(tr => tr.onclick = () => navigate('#/immo/' + tr.dataset.aid));
      brancherHorsTableau(hors);
      bindPager($('#im-body'), pgI.t, () => drawTable(), '#im-body');
    }

    function drawWaiting() {
      $('#im-body').innerHTML = `
        <div class="panel"><h2>Lignes d'achat à immobiliser ${info('immo.waiting')}</h2>
          <p class="small muted mb">Ces lignes ont été saisies avec la destination « immobilisation ». SkanFact ne crée pas leur fiche tout seul : la durée d'amortissement est une décision, pas une donnée.</p>
          ${waiting.length ? `<div class="scroll-x"><table class="list compact"><thead><tr><th>Date</th><th>Fournisseur</th><th>Désignation</th><th class="r">Valeur HT</th><th></th></tr></thead><tbody>
            ${/* 10.12.0 — deux boutons par ligne, dont un VERT sur chaque ligne : autant de boutons
                 principaux que de lignes (U-11), et une rangée de boutons que la 7.29.0 avait
                 retirée partout ailleurs. La ligne garde UN bouton, celui pour lequel la page
                 existe ; la pièce d'origine s'ouvre en cliquant la ligne, comme dans toute liste.
                 Le vert est l'étape suivante : la ligne la plus récente, et elle seule. */''}
            ${paginate(waiting, pgI.w).rows.map((w, i) => `<tr class="clickable" data-open="${h(w.purchaseId)}" title="Ouvrir la facture d'achat (elle s'ouvre en modification)"><td class="nw">${C.fmtDate(w.date)}</td>
              <td>${h(supplierName(w.supplierId))}${w.number ? `<div class="small muted">${h(w.number)}</div>` : ''}</td>
              <td>${h(w.label)}</td><td class="r nw">${C.money(w.amount, cur)}</td>
              <td class="r"><button class="btn btn-sm${waiting.indexOf(w) === 0 ? ' btn-primary' : ''}" data-mk="${waiting.indexOf(w)}" title="Nom, famille, durée d'amortissement, date de mise en service">Créer la fiche du bien…</button></td></tr>`).join('')}
          </tbody></table></div>${pagerBar(paginate(waiting, pgI.w).pg, { noun: 'ligne' })}`
            : (data.purchases || []).length
              ? '<div class="empty">Rien en attente. Toutes les lignes d\'achat marquées « immobilisation » ont leur fiche.</div>'
              : etatVide('Rien à immobiliser pour l\'instant',
                  ['Une ligne apparaît ici dès que tu saisis un achat dont la destination est <b>« immobilisation »</b> : un ordinateur, un véhicule, du mobilier — tout ce que tu gardes plus d\'un an.',
                   'Tant qu\'une ligne reste en attente, son amortissement n\'est déduit nulle part.'],
                  // Secondaire : le bouton principal de la page est « + Nouveau bien », dans l'en-tête —
                  // deux verts pour deux gestes différents, c'est ne plus dire lequel vient (U-11).
                  [['immo-vers-achats', '+ Saisir une facture d\'achat']])}
        </div>`;
      if ($('#immo-vers-achats')) $('#immo-vers-achats').onclick = () => navigate('#/achat/new');
      $$('#im-body [data-mk]').forEach(b => b.onclick = e => {
        e.stopPropagation();
        const w = waiting[Number(b.dataset.mk)];
        // La dernière fiche créée, l'onglet n'a plus rien à montrer : on arrive au tableau, là où le
        // bien vient d'entrer — pas sur « Rien en attente » (chaque écran finit par le geste suivant).
        assetForm(null, () => { if (!C.assetsToCreate(data).length) s.tab = 'tableau'; render(); }, { label: w.label, amount: w.amount, date: w.date, supplierId: w.supplierId, purchaseId: w.purchaseId, lineIndex: w.lineIndex });
      });
      $$('#im-body [data-open]').forEach(b => b.onclick = () => navigate('#/achat/' + b.dataset.open));
      bindPager($('#im-body'), pgI.w, () => drawWaiting(), '#im-body');
    }

    function drawDisposals() {
      const y = Number(s.year);
      const rows = data.assets.map(a => ({ a, d: C.disposalResult(a) }))
        .filter(x => x.d && Number(x.d.date.slice(0, 4)) === y)
        .sort((x, z) => z.d.date.localeCompare(x.d.date));
      const gain = C.round3(rows.reduce((t, x) => t + Math.max(0, x.d.result), 0));
      const loss = C.round3(rows.reduce((t, x) => t + Math.min(0, x.d.result), 0));
      $('#im-body').innerHTML = `
        <div class="panel"><h2>Sorties de ${s.year} ${info('immo.disposal')}</h2>
          ${rows.length ? `<div class="scroll-x"><table class="list compact"><thead><tr><th>Date</th><th>Bien</th><th>Motif</th><th class="r">Valeur HT</th><th class="r">VNC à la sortie</th><th class="r">Prix obtenu</th><th class="r">Résultat</th><th>Facture</th></tr></thead><tbody>
            ${paginate(rows, pgI.d).rows.map(({ a, d }) => `<tr class="clickable" data-aid="${h(a.id)}">
              <td class="nw">${C.fmtDate(d.date)}</td><td><strong>${h(a.label)}</strong></td><td>${h(d.reason) || '<span class="muted">—</span>'}</td>
              <td class="r nw">${C.money(a.amount, cur)}</td><td class="r nw">${C.money(d.nbv, cur)}</td><td class="r nw">${d.price > 0 ? C.money(d.price, cur) : '<span class="muted">sans prix</span>'}</td>
              <td class="r nw ${d.result < 0 ? 'warn-text' : 'ok-text'}"><strong>${C.money(d.result, cur)}</strong></td>
              <td class="nw">${(() => { if (!(d.price > 0)) return '<span class="muted">—</span>'; const f = factureDeCession(a); return f ? (f.status === 'brouillon' ? '<span class="muted">brouillon</span>' : `<a href="#/doc/${h(f.id)}">${h(f.number)}</a>`) : '<span class="warn-text">à facturer</span>'; })()}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(paginate(rows, pgI.d).pg, { noun: 'sortie' })}
          ${/* 10.12.0 — « Plus-values : 0,000 DT » en VERT quand il n'y en a aucune : un zéro dans la
               couleur d'une bonne nouvelle. Un total nul se dit « aucune », en gris. */''}
          <p class="small mt">Plus-values : ${gain ? `<b class="ok-text">${C.money(gain, cur)}</b>` : '<span class="muted">aucune</span>'} · Moins-values : ${loss ? `<b class="warn-text">${C.money(loss, cur)}</b>` : '<span class="muted">aucune</span>'}.
          <em>À VÉRIFIER\u2060 avec ton comptable : une plus-value de cession est en principe imposable, une moins-value déductible.</em></p>`
            : '<div class="empty">Aucune sortie sur cet exercice. Un bien vendu, mis au rebut ou volé se sort depuis sa fiche.</div>'}
        </div>`;
      $$('#im-body tr[data-aid]').forEach(tr => tr.onclick = e => { if (!e.target.closest('a')) navigate('#/immo/' + tr.dataset.aid); });
      bindPager($('#im-body'), pgI.d, () => drawDisposals(), '#im-body');
    }

    const draw = dansUnLot(() => {
      // Une liste d'une seule année ne choisit rien ; l'export est celui du TABLEAU (7.17.0 : un
      // export suit ce qu'on regarde) ; et sans aucun bien, le vert est celui de l'état vide (U-11).
      $('#im-year').hidden = s.tab === 'attente' || years.length < 2;
      $('#im-csv').hidden = s.tab !== 'tableau' || !data.assets.length;
      // Une ligne sans fiche dans l'exercice regardé : « Créer la fiche du bien… » est l'étape
      // suivante, au-dessus du tableau — un seul vert (U-11).
      const sansFicheAn = s.tab === 'tableau' && !(licence.reserves || []).includes('immos')
        && C.immosEnAttente(data, `${s.year}-12-31`).length;
      $('#new-imm').classList.toggle('btn-primary', !!data.assets.length && !(s.tab === 'attente' && waiting.length) && !sansFicheAn);
      if (s.tab === 'attente') return drawWaiting();
      if (s.tab === 'sorties') return drawDisposals();
      drawTable();
    });
    if (parCompta) brancherOngletsCompta(() => navigate('#/compta'));
    $$('#im-tabs button').forEach(b => b.onclick = () => {
      s.tab = b.dataset.tab;
      $$('#im-tabs button').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute(ditActif, String(x === b)); });
      draw();
    });
    $('#im-year').onchange = e => { s.year = e.target.value; Object.values(pgI).forEach(x => { x.page = 1; }); draw(); };
    $('#new-imm').onclick = () => assetForm(null, () => render());
    $('#im-csv').onclick = async () => {
      const t = C.assetTotals(data, Number(s.year));
      if (!t.rows.length) return toast('Rien à exporter sur cet exercice.', true);
      const cols = [
        { key: 'label', label: 'Bien' },
        { label: 'Famille', get: a => C.assetClassLabel(a.category) },
        { key: 'date', label: 'Mise en service', type: 'date' },
        { key: 'years', label: 'Durée (ans)' },
        { key: 'amount', label: 'Valeur HT', type: 'money' },
        { key: 'opening', label: 'Cumul au 01/01', type: 'money' },
        { key: 'annuity', label: 'Dotation', type: 'money' },
        { key: 'cumulated', label: 'Cumul au 31/12', type: 'money' },
        { label: 'VNC', type: 'money', get: a => a.out ? 0 : a.nbv },
        { label: 'Sortie', get: a => a.out ? C.fmtDate(a.disposalResult.date) : '' }
      ];
      const f = await bridge.saveText(`immobilisations-${s.year}.csv`, C.toCsv(t.rows, cols));
      if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
    };
    draw();
  };

  routes.immo = (parts) => {
    const a = assetById(parts[0]);
    if (!a) return navigate('#/immos');
    const cur = company().currency;
    const rows = C.assetSchedule(a);
    const dis = C.disposalResult(a);
    const thisYear = Number(C.today().slice(0, 4));
    const buy = a.purchaseId ? purchaseById(a.purchaseId) : null;
    // (1.289.0, Skander : « respecter la DA de ce qu'on a déjà fait avec facture et devis ») La fiche d'un bien prend le
    // squelette des pièces : ‹ vers la liste, chemin, titre et pastille ; frise mise en service → amortissement → fin ; à
    // gauche le plan, l'achat d'origine et les notes ; à droite ce que le bien vaut et ses gestes. Un bien en service n'a
    // pas d'étape suivante (son plan court seul) : la colonne le dit, sans bouton vert (10.12.0).
    const amorti = C.assetCumulated(a, dis ? dis.date : C.today());
    const partAmortie = a.amount ? Math.min(100, Math.round(amorti / a.amount * 1000) / 10) : 0;
    const fin = rows.length ? rows[rows.length - 1].to : '';
    const fini = !dis && !!fin && fin <= C.today();
    const etatImmo = dis ? 'sorti' : fini ? 'amorti' : 'en service';
    const ligneAn = rows.find(r => r.year === thisYear);
    const friseImmo = `<div class="panel ed-frise trois" id="im-frise"><ol>
        <li class="fait"><span class="rond" aria-hidden="true">${lfIc('coche', 13, 3)}</span><span class="ed-fr-txt"><b>Mis en service</b><span>${h(C.fmtDate(a.date))}${C.entreeDuBien(a) > a.date ? ` · entré dans tes livres le ${h(C.fmtDate(a.entreeLe))}` : ''}${buy ? ` · <a href="#/achat/${h(buy.id)}">${h(C.nomAchat(buy))}</a>` : ''}</span></span><span class="vh"> : fait</span></li>
        <li class="${dis || fini ? 'fait' : 'partiel'}"><span class="rond" aria-hidden="true">${dis || fini ? lfIc('coche', 13, 3) : 2}</span><span class="ed-fr-txt"><b>Amortissement</b><span>${pct(partAmortie)} % de sa valeur${dis ? ' à la sortie' : ''}</span></span><span class="vh">${dis || fini ? ' : fait' : ' : en cours'}</span></li>
        <li class="${dis || fini ? 'fait' : ''}"><span class="rond" aria-hidden="true">${dis || fini ? lfIc('coche', 13, 3) : 3}</span><span class="ed-fr-txt"><b>${dis ? 'Sorti' : 'Fin du plan'}</b><span>${dis ? h(C.fmtDate(dis.date)) + (dis.reason ? ' · ' + h(dis.reason) : '') : fin ? (fini ? 'amorti le ' : 'le ') + h(C.fmtDate(fin)) : '—'}</span></span><span class="vh">${dis || fini ? ' : fait' : ' : pas encore'}</span></li>
      </ol></div>`;
    const resumeImmo = `<div class="totals-box" id="im-resume"><table class="ed-tot">
        <tr><td>Valeur d'acquisition</td><td>${h(C.money(a.amount, cur))}</td></tr>
        ${Number(a.residual) ? `<tr class="sous"><td>Valeur résiduelle</td><td>${h(C.money(a.residual, cur))}</td></tr>` : ''}
        <tr><td>Durée</td><td>${a.years} an${a.years > 1 ? 's' : ''}</td></tr>
        <tr><td>Amorti ${dis ? 'à la sortie' : 'à ce jour'}</td><td>${h(C.money(amorti, cur))}</td></tr>
        <tr class="trait"><td>Valeur nette comptable ${info('immo.nbv')}</td><td>${dis ? h(C.money(0, cur)) : h(C.money(C.assetNBV(a, C.today()), cur))}</td></tr>
      </table></div>`;
    const phraseImmo = dis ? (dis.price > 0 ? `Vendu ${h(C.money(dis.price, cur))} : ${dis.result >= 0 ? `plus-value de ${h(C.money(dis.result, cur))}` : `moins-value de ${h(C.money(-dis.result, cur))}`}.` : `Sorti sans prix : moins-value de ${h(C.money(dis.nbv, cur))}.`)
      : fini ? 'Entièrement amorti : il ne coûte plus rien chaque année, et reste au bilan tant que tu le gardes.'
      : `En service : ${ligneAn ? `${h(C.money(ligneAn.annuity, cur))} de dotation en ${thisYear}` : 'pas de dotation cette année'}, jusqu'au ${h(C.fmtDate(fin))}. Rien à faire : le plan court seul.`;
    // (1.289.0) Un bien vendu se facture à l'acheteur : la fiche l'offre tant qu'aucune facture de la cession n'existe,
    // puis montre celle qui existe. Le bouton reste secondaire : la vente a pu être facturée ailleurs.
    const factCession = dis && dis.price > 0 ? factureDeCession(a) : null;
    // Vendu et pas encore facturé : c'est l'étape suivante, le seul bouton vert de la page (rien ne l'impose : la vente a pu
    // être facturée ailleurs, la fiche reste libre).
    const aFacturer = !!(dis && dis.price > 0 && !factCession);
    // Préparée mais pas émise : l'étape suivante est de l'émettre, le bouton vert y mène.
    const brouillonCession = factCession && factCession.status === 'brouillon' ? factCession : null;
    const gesteCession = factCession && !brouillonCession ? `<p class="small" id="im-cession">Facturée : <a href="#/doc/${h(factCession.id)}">${h(factCession.number || 'brouillon de facture')}</a>${factCession.clientId ? ' · ' + h(clientName(factCession.clientId)) : ''}</p>` : '';
    $('#view').innerHTML = `
      <div class="page-head ed-tete">
        ${retourListe('#/immos', 'immobilisations')}<div class="ed-titre">
          <div class="chemin ed-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><a href="#/immos" class="ed-retour">Immobilisations</a><span class="sep" aria-hidden="true">›</span><span aria-current="page">${h(a.label)}</span></div>
          <div class="ed-h1"><h1>${h(a.label)}</h1><span class="badge ${dis ? '' : fini ? 'facturé' : 'payée'}" id="im-etat">${etatImmo}</span></div>
          <div class="small muted" id="im-sous">${[C.assetClassLabel(a.category), 'mis en service le ' + C.fmtDate(a.date), a.supplierId ? supplierName(a.supplierId) : ''].filter(Boolean).map(h).join(' · ')}</div>
        </div>
        <div class="actions"></div></div>
      <div class="buy-editor editor charte">
        <div class="ed-gauche">
      ${friseImmo}
      ${/* 10.12.0 — un bien sorti n'est pas une erreur : liseré neutre ; la phrase suit le prix. */''}
      ${dis ? `<div class="panel" id="im-sortie">
        <h2>Sorti le ${C.fmtDate(dis.date)}${dis.reason ? ' — ' + h(dis.reason) : ''}</h2>
        <p class="small">${dis.price > 0
          ? `Vendu ${C.money(dis.price, cur)} alors qu'il valait encore ${C.money(dis.nbv, cur)} dans les comptes : ${dis.result >= 0 ? `<b class="ok-text">plus-value de ${C.money(dis.result, cur)}</b>` : `<b class="warn-text">moins-value de ${C.money(-dis.result, cur)}</b>`}.`
          : `Sorti sans prix (mis au rebut, volé) alors qu'il valait encore ${C.money(dis.nbv, cur)} dans les comptes : <b>moins-value de ${C.money(dis.nbv, cur)}</b>.`}
        <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>
        ${vatWarning(a, dis.date, { passe: true }) ? `<p class="small warn-text">${vatWarning(a, dis.date, { passe: true })}</p>` : ''}</div>` : ''}
      <div class="panel"><h2>Plan d'amortissement ${info('immo.plan')}</h2>
        ${rows.length ? `<div class="scroll-x"><table class="list compact" id="im-plan"><thead><tr><th>Exercice</th><th>Période</th><th class="r">Jours</th><th class="r">Dotation</th><th class="r">Cumul</th><th class="r">VNC au 31/12</th></tr></thead><tbody>
          ${rows.map(r => `<tr class="${r.year === thisYear ? 'row-now' : ''}">
            <td><strong>${r.year}</strong>${r.year === thisYear ? ' <span class="small muted">(exercice en cours)</span>' : ''}</td>
            <td class="nw">${C.fmtDate(r.from)} → ${C.fmtDate(r.to)}</td>
            <td class="r nw">${r.days}</td><td class="r nw"><strong>${C.money(r.annuity, cur)}</strong></td>
            <td class="r nw">${C.money(r.cumulated, cur)}</td><td class="r nw">${C.money(r.nbv, cur)}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">Plan indisponible : vérifie la valeur, la durée et la date de mise en service.</div>'}
        ${dis ? `<p class="small muted mt">Ce tableau est le plan <b>d'origine</b>, celui qui aurait couru si le bien était resté. Il est sorti le ${C.fmtDate(dis.date)} : l'exercice ${dis.date.slice(0, 4)} n'a été amorti que jusqu'à ce jour-là (${C.money(C.round3(C.assetCumulated(a, dis.date) - C.assetCumulated(a, `${Number(dis.date.slice(0, 4)) - 1}-12-31`)), cur)}), et les suivants n'ont plus aucune dotation. C'est ce que montre le tableau des amortissements de l'exercice.</p>` : ''}
      </div>
      ${buy ? `<div class="panel"><h2>Achat d'origine</h2>
        <p class="small">Ce bien vient de cet achat : <a href="#/achat/${h(buy.id)}">${h(nomAchat(buy))}</a>${buy.number ? ` du ${C.fmtDate(buy.date)}` : ''}${buy.supplierId ? ', ' + h(supplierName(buy.supplierId)) : ''}. Modifier l'achat ne change pas cette fiche : la valeur immobilisée est recopiée à la création.</p></div>` : ''}
      ${a.notes ? `<div class="panel"><h2>Notes</h2><p class="small">${C.nl2br(a.notes)}</p></div>` : ''}
        </div>
        <aside class="ed-droite">
          <div class="panel ed-totaux">${resumeImmo}</div>
          ${aFacturer ? `<div class="panel ed-geste" id="ed-geste"><button class="btn btn-primary btn-grand" id="im-facturer">Facturer la cession</button>
            <p class="ed-phrase">${phraseImmo} Il reste à facturer l'acheteur : la facture s'ouvre avec le bien et son prix.</p>`
          : brouillonCession ? `<div class="panel ed-geste" id="ed-geste"><button class="btn btn-primary btn-grand" id="im-cession-ouvrir">Émettre la facture de la cession</button>
            <p class="ed-phrase">${phraseImmo} Sa facture est préparée${brouillonCession.clientId ? ' pour ' + h(clientName(brouillonCession.clientId)) : ''}, pas encore émise.</p>` : `<div class="panel ed-geste ed-geste-calme" id="ed-geste"><p class="ed-phrase ed-etat">${lfIc('coche', 16, 2.4)}<span>${phraseImmo}</span></p>`}
            <div class="ed-deux"><button class="btn" id="edit-imm">Modifier</button><button class="btn" id="dispose">${dis ? 'Modifier la sortie' : 'Sortir du patrimoine'}</button></div>${gesteCession}</div>
        </aside>
      </div>`;
    $('#edit-imm').onclick = () => assetForm(a, () => render());
    $('#dispose').onclick = () => disposalForm(a, () => render());
    if ($('#im-facturer')) $('#im-facturer').onclick = () => navigate(`#/doc/new/facture/cession/${a.id}`);
    if ($('#im-cession-ouvrir')) $('#im-cession-ouvrir').onclick = () => navigate(`#/doc/${brouillonCession.id}`);
  };

  // ---------- Trésorerie ----------
  const tresoState = { tab: 'position', account: '', days: 90, year: C.today().slice(0, 4), showPointed: false, mode: 'echeance', q: '', sens: '', decalages: {},
    moves: { sort: null, page: 1 }, effets: { page: 1 }, echus: { page: 1 },
    // Le détail de la prévision et les deux listes du rapprochement sont paginés (10.14.0) : avec
    // huit mille pièces, « Pas encore pointés » faisait neuf mille lignes — quatre cent cinquante
    // mille pixels, et chaque case cochée redessinait le tout.
    prevision: { page: 1 }, pending: { page: 1 }, pointes: { page: 1 }, remises: { page: 1 }, ordres: { page: 1 } };
  const TRESO_TABS = [['position', 'Où j\'en suis'], ['prevision', 'Ce qui arrive'], ['mouvements', 'Mouvements'], ['rapprochement', 'Rapprochement']];

  // Le compte que la fiche société porte déjà, s'il n'existe pas encore (`C.compteDepuisFiche`).
  const modeleCompte = () => C.compteDepuisFiche(company(), data.accounts);
  // (1.390.103, UXE-1) La caisse d'une boutique : le tiroir des espèces, nommée, sans banque ni RIB.
  const CAISSE_NEUVE = () => ({ kind: 'caisse', name: 'Caisse', bank: '', rib: '' });
  // Le bouton NOMME la banque quand la fiche la porte : « Créer le compte « BIAT » » dit ce qui va
  // naître, « Créer un compte » laisse deviner qu'il faudra tout retaper.
  const libelleCompteDepuisFiche = (avecBanque, sans) => { const m = modeleCompte(); return m && m.bank ? `${avecBanque} « ${h(m.bank)} »` : sans; };

  // (1.390.224, essai C ; 1.390.410 ; docs/tresorerie.md) La remise de chèques et de traites à la banque, et son bordereau : `ouvrir` (ce qui est coché),
  // `corriger` et `reprendre` (un règlement), `bordereau` et `defaire` (une remise). Chargée au premier geste.
  let ecranRemise = null;
  async function remiseEnBanque(geste, ...args) {
    if (!(window.SkanRemise || await chargerScript('remise.js')) || !window.SkanRemise) { direPasCharge('Le réseau manque, et la remise à la banque n\'est pas encore sur ce poste : réessaie dès qu\'il revient.'); return; }
    ecranRemise = ecranRemise || window.SkanRemise({
      C, company, h, $, $$, modal, refus, toast, toastUndo, lbl, pl, formValues, dateFieldHtml, methodLabel, enLecture, refusLecture, peutComptes, accountForm,
      modeleCompte, save, avertValideHtml, majAvertValide, dateDansLaPeriodeValidee, direAuComptableApres, apercuDocument, donnees: () => data });
    ecranRemise[geste](...args);
  }

  // (1.390.424 ; docs/tresorerie.md) Du relevé de banque à la facture : `devant` (les lignes reçues devant les factures ouvertes). Chargé à l'import ;
  // sans réseau, le relevé s'ouvre comme avant : rien n'attend cet écran pour se pointer.
  let ecranReleve = null;
  async function releveDevantFactures() {
    if (!(window.SkanReleve || await chargerScript('releve.js')) || !window.SkanReleve) return null;
    ecranReleve = ecranReleve || window.SkanReleve({
      C, company, h, $, $$, pl, info, enLecture, avertValideHtml, majAvertValide, dateDansLaPeriodeValidee, dejaDansSkanFact, facturesAEncaisser, encaisserEnsemble,
      paymentForm, docById, donnees: () => data });
    return ecranReleve;
  }

  // (1.390.411 ; docs/tresorerie.md) « Payer par virement » : `ouvrir` (les pièces choisies), `ordre` et `defaire` (un ordre déjà fait). Même porte.
  let ecranVirement = null;
  async function payerParVirement(geste, ...args) {
    if (!(window.SkanVirement || await chargerScript('virement.js')) || !window.SkanVirement) { direPasCharge('Le réseau manque, et « Payer par virement » n\'est pas encore sur ce poste : réessaie dès qu\'il revient.'); return; }
    ecranVirement = ecranVirement || window.SkanVirement({
      C, company, h, $, $$, modal, refus, toast, toastUndo, confirmDialog, lbl, pl, formValues, lireMontant, dateFieldHtml, enLecture, refusLecture, peutComptes,
      accountForm, modeleCompte, supplierById, supplierForm, purchaseById, allerParametres, save, closedBlock, avertValideHtml, majAvertValide, periodeValideeLue, dateDansLaPeriodeValidee,
      phraseAnnulationValidee, direAuComptableApres, brancherAvantDepart, apercuDocument, bridge, donnees: () => data });
    ecranVirement[geste](...args);
  }

  // (plateforme) 1.223.0 — (1.390.410 : venu de la paie, le bordereau de remise s'en sert aussi) l'aperçu d'un document : la feuille elle-même, telle que le PDF la sortira (la maquette de la
  // paie, « l'aperçu est le document lui-même »). `poserApercu` met la page A4 à la largeur du cadre.
  // (1.249.0) `o.zoom` : « page » montre la page A4 entière dans le cadre (largeur ET hauteur), « largeur » la pose à la
  // largeur du cadre (on défile pour lire le bas).
  function poserApercu(cadre, html, o = {}) {
    if (!cadre) return;
    let f = $('iframe', cadre);
    if (!f) { f = document.createElement('iframe'); f.title = 'Aperçu du document'; f.setAttribute('tabindex', '-1'); cadre.appendChild(f); }
    // (1.258.0) Un document en paysage (le journal de paie : `@page { size: A4 landscape }`) se pose en paysage : posé en
    // portrait, son tableau débordait de la page.
    const paysage = /size:\s*A4\s+landscape/i.test(String(html).slice(0, 4000));
    const W = paysage ? 1123 : 794, H = paysage ? 794 : 1123;
    f.style.width = `${W}px`; f.style.height = `${H}px`;
    const kL = (cadre.clientWidth - 24) / W, kH = (cadre.clientHeight - 24) / H;
    const k = Math.min(1, Math.max(0.3, o.zoom === 'page' && kH > 0.2 ? Math.min(kL, kH) : kL));
    cadre.classList.toggle('pa-apercu-page', o.zoom === 'page');
    f.style.transform = `scale(${k})`;
    f.style.marginBottom = `${-Math.round(H * (1 - k))}px`;
    f.style.marginRight = `${-Math.round(W * (1 - k))}px`;
    f.srcdoc = html;
  }
  // (1.249.0) La vue d'un document : à gauche ce qu'il faut savoir et les gestes (`o.gestes` : [{ id, label, run }]), à droite la
  // page A4 entière (ou à sa largeur).
  // (1.258.0, la maquette O18/O19) À gauche aussi, quand on les donne : « Pour » (`o.pour` : { liste: [{ id, name }], id,
  // choisir }), les autres documents du même endroit (`o.docs` : [{ label, sous, actif, run }]), « Prêt » (`o.pret`, du
  // HTML) ; au pied, « Imprimer » (la fenêtre d'impression du navigateur) et les gestes du pied (`o.pied` : [{ id, label, run }]).
  function apercuDocument(o) {
    const pour = o.pour && o.pour.liste.length > 1 ? `<div class="hf-pour" role="group" aria-label="Pour quel salarié"><span class="small muted">Pour</span>${o.pour.liste.map(x => `<button type="button" class="pa-av hf-pour-b" data-ad-pour="${h(x.id)}" aria-pressed="${x.id === o.pour.id}" title="${h(x.name)}" style="--c:${h(C.couleurDe(x.name || ''))}">${h(C.initialesDe(x.name || ''))}</button>`).join('')}</div>` : '';
    const docs = (o.docs || []).length ? `<div class="ad-docs" aria-label="Les documents">${o.docs.map((d, i) => `<button type="button" class="ad-doc${d.actif ? ' on' : ''}" data-ad-doc="${i}"${d.actif ? ' aria-current="true"' : ''}><b>${h(d.label)}</b>${d.sous ? `<small>${h(d.sous)}</small>` : ''}</button>`).join('')}</div>` : '';
    modal(`<h2>${h(o.titre)}</h2><p class="small muted pa-doc-sous">l'aperçu est le document lui-même, au format A4 : ce que tu vois est ce qui sortira en PDF</p>
      <div class="pa-doc-c hf-c"><div class="pa-doc-g">${pour}${docs}${o.pret ? `<div class="hf-pret" id="ad-pret">${o.pret}</div>` : ''}${o.cote || ''}${(o.gestes || []).length ? `<div class="ad-gestes">${o.gestes.map(g => `<button type="button" class="btn" id="${g.id}">${g.label}</button>`).join('')}</div>` : ''}</div>
      <div class="hf-droite"><div class="hf-zoom" role="group" aria-label="Taille de l'aperçu"><span class="small muted">Aperçu A4</span><button type="button" class="btn btn-sm" data-ad-zoom="page" aria-pressed="true">Page entière</button><button type="button" class="btn btn-sm" data-ad-zoom="largeur" aria-pressed="false">Pleine largeur</button></div>
      <div class="pa-apercu hf-apercu" id="ad-apercu"></div></div></div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Fermer</button>${(o.pied || []).map(g => `<button type="button" class="btn" id="${g.id}">${g.label}</button>`).join('')}${o.imprimer ? `<button type="button" class="btn" id="ad-imprimer">${lfIc('pages', 15)} Imprimer</button>` : ''}<button type="button" class="btn btn-primary" id="ad-pdf">${lfIc('exporter', 15)} Exporter en PDF</button></div>`, (root, close) => {
      let zoom = 'page';
      const poser = () => poserApercu($('#ad-apercu', root), o.html, { zoom });
      requestAnimationFrame(poser);
      $$('[data-ad-zoom]', root).forEach(b => b.onclick = () => { zoom = b.dataset.adZoom; $$('[data-ad-zoom]', root).forEach(x => x.setAttribute('aria-pressed', String(x === b))); poser(); });
      (o.gestes || []).concat(o.pied || []).forEach(g => { $(`#${g.id}`, root).onclick = () => { close(); g.run(); }; });
      $$('[data-ad-pour]', root).forEach(b => b.onclick = () => { if (b.dataset.adPour === o.pour.id) return; close(); o.pour.choisir(b.dataset.adPour); });
      $$('[data-ad-doc]', root).forEach(b => b.onclick = () => { const d = o.docs[Number(b.dataset.adDoc)]; if (!d || d.actif) return; close(); d.run(); });
      if ($('#ad-imprimer', root)) $('#ad-imprimer', root).onclick = () => {
        const w = window.open('', '_blank');
        if (!w) { toast('Ton navigateur a bloqué la fenêtre d\'impression : autorise les fenêtres de ce site, puis recommence.', true); return; }
        w.document.write(o.html); w.document.close(); w.focus(); w.print();
      };
      $('#ad-pdf', root).onclick = async () => {
        try {
          const f = await bridge.exportPdf(o.html, o.fichier);
          if (f) toast('PDF enregistré : ' + f.split(/[\\/]/).pop());
        } catch (e) { toast(e.message || 'Export impossible', true); }
      };
    }, null, { classe: 'pa-doc' });
  }

  function accountForm(acc, done, modele, opts) {
    // (COLLAB-3) Avant tout : la création ET la modification (le solde de départ aussi) sont refusées à qui ne les tient pas.
    if (!peutComptes()) { toast(refusComptes(!!acc), true); return; }
    // (plateforme) 1.134.0 — le refus arrive à l'ouverture, avant la saisie.
    if (!acc && licenceBlock('Créer un compte de trésorerie', 'pilotage')) return;
    const a = acc || { id: C.uid(), name: '', kind: 'banque', bank: '', rib: '', opening: 0, openingDate: C.today(), isDefault: !data.accounts.length, statementBalance: '', notes: '', ...(modele || {}) };
    // Un compte né de la fiche société n'attend plus qu'UNE chose : son solde. Le curseur y va, la
    // valeur proposée (0) sélectionnée — la première frappe la remplace (9.4.5).
    const depuisFiche = !acc && !!(modele && (modele.bank || modele.rib));
    modal(`<h2>${acc ? 'Modifier le compte' : 'Nouveau compte'}</h2>
      <p class="small muted" id="af-intro">${depuisFiche
        ? '<b>Banque et RIB viennent de ta fiche société</b> : il ne te reste que le <b>solde de départ</b> — celui de ton relevé au jour où tu commences à suivre ce compte dans SkanFact. Tout ce qui est saisi après s\'y ajoute.'
        : 'Le <b>solde de départ</b> est celui de ton relevé au jour où tu commences à suivre ce compte dans SkanFact. Tout ce qui est saisi après s\'y ajoute.'}</p>
      <form id="af" class="grid-2">
        <label class="field span-2 obligatoire">${lbl('Nom du compte', 'tre.name')}<input type="text" name="name" value="${h(a.name)}" placeholder="ex. Attijari — compte courant" required></label>
        <label class="field">${lbl('Type', 'tre.kind')}<select name="kind">${C.ACCOUNT_KINDS.map(([v, l]) => `<option value="${v}" ${a.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${field(lbl('Banque', 'tre.bank'), 'bank', a.bank || '')}
        ${ribField('RIB', a.rib)}
        ${field(lbl(`Solde de départ (${h(C.normCurrency(company().currency))})`, 'tre.opening'), 'opening', a.opening || 0, 'number', 'step="0.001" class="num"')}
        ${dateFieldHtml(lbl('À la date du', 'tre.openingDate'), 'openingDate', a.openingDate || C.today(), {})}
        <label class="check span-2"><input type="checkbox" name="isDefault" ${a.isDefault ? 'checked' : ''}> Compte par défaut ${info('tre.default')}</label>
        <label class="field span-2">${lbl('Notes', 'tre.notes')}<input type="text" name="notes" value="${h(a.notes || '')}"></label>
      </form>
      ${acc ? avertValideHtml('af-depart') : ''}
      <div class="modal-actions">
        ${acc ? '<button class="btn btn-danger" id="del-acc" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        if (depuisFiche) { const o = $('[name=opening]', root); o.focus(); o.select(); }
        // (1.390.399, Skander) Un tiroir n'a ni banque ni RIB : ces cases s'en vont, et la phrase parle de ce qu'on compte dedans.
        const kind = $('[name=kind]', root), intro = $('#af-intro', root).innerHTML;
        const selonLeType = () => {
          const tiroir = C.seCompte({ kind: kind.value });
          ['bank', 'rib'].forEach(n => { $(`[name=${n}]`, root).closest('.field').hidden = tiroir; });
          $('[name=name]', root).placeholder = tiroir ? 'ex. Caisse du magasin' : 'ex. Attijari — compte courant';
          $('#af-intro', root).innerHTML = tiroir ? 'Le <b>solde de départ</b> est ce qu\'il y a dans ce tiroir au jour où tu commences à le suivre dans SkanFact : compte-le. Tout ce qui est saisi après s\'y ajoute.' : intro;
        };
        kind.addEventListener('change', selonLeType); selonLeType();
        // (plateforme) 1.74.0 — ouverte pour UNE case (le RIB que l'ordre de virement réclame), elle y met le curseur.
        // La valeur de la case visée se sélectionne : la première frappe la remplace (9.4.5), comme depuis la fiche société.
        if (opts && opts.focus) { const c = $(`[name=${opts.focus}]`, root); if (c) { c.focus(); try { c.select(); } catch (_) { /* une case sans sélection */ } } }
        // (1.357.7, bout en bout 16) Ce que la date du solde de départ englobe, et ce que la changer fait au solde : le prêt du
        // 02/11 passait de « déjà compris » à « en plus » en déplaçant la date du 11/11 au 01/11, et la BIAT de 25 853 DT à
        // 43 853 DT, sans un mot. La phrase le dit pendant la saisie, avant d'enregistrer (9.4.2).
        if (acc) {
          const flux = C.cashMovements(data, company(), { from: '', to: '9999-12-31' }, a.id);
          const majDepart = () => {
            const v = formValues($('#af', root));
            const jour = v.openingDate || '';
            const avant = jour ? flux.filter(m => m.date && String(m.date) < jour) : [];
            const somme = C.round3(avant.reduce((x, m) => x + m.amount, 0));
            const phrases = [];
            if (avant.length) phrases.push(`Avant le ${C.fmtDate(jour)} : ${pl(avant.length, 'mouvement')} (${moneySigne(somme, company().currency)}), déjà compris dans ce solde de départ — ni la Trésorerie ni tes comptes ne ${avant.length > 1 ? 'les' : 'le'} comptent une seconde fois.`);
            if (jour && (Number(v.opening) !== Number(acc.opening) || jour !== acc.openingDate)) {
              const auj = C.today();
              const avantChg = C.accountBalance(data, company(), a.id, auj).balance;
              const apres = jour > auj ? 0 : C.round3((Number(v.opening) || 0) + flux.filter(m => m.date && String(m.date) >= jour && String(m.date) <= auj).reduce((x, m) => x + m.amount, 0));
              if (Math.abs(apres - avantChg) > 0.0005) phrases.push(`Le solde d'aujourd'hui passera de ${C.money(avantChg, company().currency)} à ${C.money(apres, company().currency)}.`);
            }
            majAvantDepart($('#af-depart', root), phrases.join(' '));
          };
          $('#af', root).addEventListener('input', majDepart);
          $('#af', root).addEventListener('change', majDepart);
          majDepart();
        }
        $('#ok', root).onclick = () => {
          const v = formValues($('#af', root));
          if (!v.name.trim()) return refus($('[name=name]', root), 'Donne un nom à ce compte.');
          if (!acc && licenceBlock('Créer un compte de trésorerie', 'pilotage')) return;
          // Le solde de départ et sa date sont le point zéro de toute la trésorerie : les changer
          // après coup déplace tous les soldes, y compris ceux des mois déjà clôturés.
          if (acc && (Number(v.opening) !== Number(acc.opening) || v.openingDate !== acc.openingDate)
              && closedBlock([acc.openingDate, v.openingDate], 'Ce solde de départ')) return;
          // (1.390.394, M51) Créer un compte ne prend jamais la place « par défaut » d'un autre : la première banque la prenait à
          // la caisse, et les espèces déjà encaissées partaient avec elle. Un virement n'arrive pas dans le tiroir pour autant
          // (`compteAEcrire`). Coché à la main, le changement vaut pour la suite : ce qui est passé reste où il est tombé.
          const parDefaut = v.isDefault || !data.accounts.some(x => x.isDefault && x.id !== a.id);   // il en faut toujours un
          if (C.seCompte(v)) v.bank = v.rib = '';
          Object.assign(a, v, { opening: Number(v.opening) || 0, isDefault: !!(acc && acc.isDefault) });
          if (!acc) data.accounts.push(a);
          if (parDefaut) C.poserCompteParDefaut(data.accounts, a.id);
          save(true); close(); if (done) done(a);
        };
        if ($('#del-acc', root)) $('#del-acc', root).onclick = async () => {
          // Ce que la suppression fait, dit comme le moteur le fera (10.14.1) : un mouvement bascule
          // sur le compte par défaut, mais un VIREMENT avec un autre compte reste sur cet autre compte
          // — c'est ce que son relevé dit —, sa contrepartie passant au compte d'attente.
          const lignes = C.cashMovements(data, company(), {}, a.id);
          const vir = lignes.filter(x => x.virement).length, n = lignes.length - vir;
          // (1.390.394) Où ils vont, lu dans la même règle : les espèces à la caisse, le reste à la banque, pas toujours au même.
          const reste = C.retirerCompte(deepCopy(data.accounts), a.id), ids = new Set(lignes.filter(x => !x.virement).map(x => x.id));
          const ou = n ? [...new Set(C.cashMovements({ ...data, accounts: reste }, company(), {}, null).filter(x => ids.has(x.id)).map(x => (reste.find(y => y.id === x.accountId) || {}).name).filter(Boolean))] : [];
          const phraseMv = n ? ` ${pl(n, 'mouvement')} y ${n > 1 ? 'sont rattachés : ils basculeront' : 'est rattaché : il basculera'} sur ${ou.length ? ou.map(x => `« ${x} »`).join(' et ') : 'aucun compte'}.` : '';
          const phraseVir = vir ? ` ${vir > 1 ? `${vir} virements avec tes autres comptes resteront sur ces comptes` : 'Un virement avec un autre de tes comptes restera sur cet autre compte'} : ${vir > 1 ? 'leur' : 'sa'} contrepartie passera au compte d'attente (471), où ton comptable la verra.` : '';
          if (!await confirmDialog(`Supprimer « ${a.name} » ?${phraseMv}${phraseVir}`)) return;
          forget('accounts', a.id, a.name);
          data.accounts = C.retirerCompte(data.accounts, a.id);
          save(true); close(); render();
        };
      });
  }

  // (1.390.394, M51) Les espèces comptées à la banque : chacune, les deux soldes avant et après, et les deux réponses possibles.
  // Chaque réponse ÉCRIT le compte sur le règlement : la question ne revient plus, et « Annuler » défait tout.
  async function rangerLesEspeces(x, done) {
    const cur = company().currency, n = x.lignes.length;
    await periodeValideeLue();
    const validee = dateDansLaPeriodeValidee(x.lignes.map(m => m.date));
    modal(`<h2>Où sont ces espèces ?</h2>
      <p class="small">${n > 1 ? `${n} mouvements en espèces ont été notés` : 'Un mouvement en espèces a été noté'} sans dire le compte. SkanFact ${n > 1 ? 'les' : 'le'} compte sur « ${h(x.banque.name)} », alors que « ${h(x.caisse.name)} » existait déjà.</p>
      <table class="list compact" id="esp-soldes"><thead><tr><th>Compte</th><th class="r">Aujourd'hui</th><th class="r">Remis dans la caisse</th></tr></thead><tbody>
        <tr><td>${h(x.caisse.name)}</td><td class="r nw">${C.money(x.avant.caisse, cur)}</td><td class="r nw"><strong>${C.money(x.apres.caisse, cur)}</strong></td></tr>
        <tr><td>${h(x.banque.name)}</td><td class="r nw">${C.money(x.avant.banque, cur)}</td><td class="r nw"><strong>${C.money(x.apres.banque, cur)}</strong></td></tr></tbody></table>
      <p class="small muted mt">Compte ton tiroir et regarde ton relevé : ils te disent quelle colonne est la bonne.</p>
      <div class="scroll-x esp-liste"><table class="list compact" id="esp-lignes"><tbody>${x.lignes.slice(0, 200).map(m => `<tr><td class="nw">${C.fmtDate(m.date)}</td><td>${h(m.label)}${m.party ? `<div class="small muted">${h(m.party)}</div>` : ''}</td><td class="r nw">${moneySigne(m.amount, cur)}</td></tr>`).join('')}</tbody></table></div>
      ${n > 200 ? `<p class="small muted">… et ${n - 200} autres, comptés dans les soldes.</p>` : ''}
      ${x.figes ? `<p class="small muted" id="esp-figes">${pl(x.figes, 'autre')} ${x.figes > 1 ? 'sont' : 'est'} dans un mois clôturé : ${x.figes > 1 ? 'ils ne bougent' : 'il ne bouge'} pas.</p>` : ''}
      ${validee ? `<p class="cab-valide" id="esp-valide">${lfIc('aide', 15)}<span>Une partie tombe dans la période que ton cabinet a validée (jusqu'au ${h(C.fmtDate(valideCabinet.jusqua))}) : chez lui, la correction s'écrira au ${h(C.fmtDate(premierJourOuvert()))}, le premier jour encore ouvert.</span></p>` : ''}
      <div class="modal-actions"><button class="btn" data-close style="margin-inline-end:auto">Plus tard</button><button class="btn" id="esp-banque">${n > 1 ? 'Elles sont' : 'Il est'} bien à la banque</button><button class="btn btn-primary" id="esp-caisse">${n > 1 ? 'Les remettre' : 'Le remettre'} dans la caisse</button></div>`,
    (root, close) => {
      const ranger = (compte, dit) => {
        const poser = compteDe => { const par = C.porteursDesMouvements(data); x.lignes.forEach(m => { const p = par.get(m.id); if (p) p.accountId = compteDe(m.id); }); save(true); done(); };
        const par0 = C.porteursDesMouvements(data), avant = new Map(x.lignes.map(m => [m.id, (par0.get(m.id) || {}).accountId || '']));
        close(); poser(() => compte.id);
        toastUndo(dit, () => poser(id => avant.get(id)));
      };
      $('#esp-caisse', root).onclick = () => ranger(x.caisse, `${pl(n, 'mouvement')} remis dans « ${x.caisse.name} »`);
      $('#esp-banque', root).onclick = () => ranger(x.banque, `${pl(n, 'mouvement')} ${n > 1 ? 'gardés' : 'gardé'} sur « ${x.banque.name} »`);
    });
  }

  // (1.390.394, Y33) Avant de créer un mouvement (ou, 1.390.424, de noter un paiement : `paiement`) depuis une ligne du relevé :
  // ces mouvements-ci font déjà cette somme (`C.sommesPourLigne`). Une seule réponse se pointe d'un clic ; à plusieurs, la personne dit laquelle ; déjà pointés, la
  // ligne a peut-être été lue avec un relevé d'avant, et il n'y a alors rien à faire.
  function dejaDansSkanFact(ligne, q, creer, pointer, paiement) {
    const cur = company().currency, un = q.choix.length === 1, n = un ? q.choix[0].mouvements.length : 0;
    const groupe = x => `${x.quoi ? `<b class="tr-imp-quoi">${h(x.quoi)}</b>` : ''}${x.mouvements.map(m => `<div class="tr-imp-m"><span class="nw">${C.fmtDate(m.date)}</span> <span class="small muted">${h(m.label)}${m.party ? ' — ' + h(m.party) : ''}</span> <span class="nw m">${moneySigne(m.amount, cur)}</span></div>`).join('')}`;
    modal(`<h2>${q.deja ? 'Cette ligne a peut-être déjà été pointée' : 'Cet argent est peut-être déjà dans SkanFact'}</h2>
      <p class="small">${h(ligne.libelle || 'La ligne du relevé')}, ${C.fmtDate(ligne.date)} : <b class="nw">${moneySigne(ligne.montant, cur)}</b>. ${un ? (n > 1 ? `Ces ${n} mouvements font exactement cette somme` : 'Ce mouvement est du même montant')
        : 'Plusieurs réponses tombent juste'}${q.deja ? `, et ${un && n === 1 ? 'il est déjà pointé' : 'ils sont déjà pointés'}` : ''}.</p>
      <div class="esp-liste" id="deja-liste">${q.choix.map((x, i) => (un || q.deja ? `<div class="tr-imp-choix">${groupe(x)}</div>` : `<label class="tr-imp-choix"><input type="radio" name="deja" value="${i}"><span>${groupe(x)}</span></label>`)).join('')}</div>
      <p class="small muted mt">${paiement ? 'Un paiement noté' : 'Un mouvement créé'} en plus compterait cet argent deux fois.${q.autres ? ' D\'autres sommes tombent juste aussi : tu peux les pointer à la main.' : ''}</p>
      <div class="modal-actions"><button class="btn" data-close style="margin-inline-end:auto">${q.deja ? 'Fermer' : 'Annuler'}</button><button class="btn" id="deja-creer">${paiement ? (q.deja ? 'Noter quand même' : 'Non, noter le paiement') : q.deja ? 'Créer quand même' : 'Non, créer le mouvement'}</button>${q.deja ? '' : `<button class="btn btn-primary" id="deja-pointer"${un ? '' : ' disabled'}>${un ? (n > 1 ? `Pointer les ${n}` : 'Le pointer') : 'Les pointer'}</button>`}</div>`,
    (root, close) => {
      const p = $('#deja-pointer', root), choisi = () => (un ? 0 : Number(($('[name=deja]:checked', root) || {}).value));
      $$('[name=deja]', root).forEach(c => c.onchange = () => { p.disabled = false; });
      $('#deja-creer', root).onclick = () => { close(); creer(); };
      if (p) p.onclick = () => { const x = q.choix[choisi()]; if (!x) return; close(); pointer(x); };
    });
  }

  // (1.266.0) `preset` : un mouvement neuf qui naît déjà sur un compte (le menu ⋯ d'un compte de la Trésorerie).
  function movementForm(mv, done, preset) {
    // (plateforme) 1.134.0 — le refus arrive à l'ouverture, avant la saisie.
    if (!mv && licenceBlock('Créer un mouvement de trésorerie', 'pilotage')) return;
    const m = mv || { id: C.uid(), date: C.today(), kind: 'autre-sortie', amount: 0, accountId: C.compteAEcrire(data, '', 'virement') || (data.accounts[0] || {}).id || '', label: '', reference: '', method: 'virement', ...(preset || {}) };
    // Les justificatifs d'un mouvement libre (10.14.1, S-04) : la quittance d'un loyer payé sans
    // facture, l'avis d'imposition, le relevé qui prouve des frais bancaires. Un mouvement sans facture
    // n'a QUE ce fichier pour se justifier — et il part dans le paquet du comptable. Sur un mouvement
    // neuf, les copies partent avec l'enregistrement, et une fenêtre abandonnée les retire ; sur un
    // mouvement rangé, le fichier s'enregistre tout de suite (comme dans l'éditeur d'un achat).
    const ajoutes = [];
    let enregistre = false;
    let champs = null;
    const opts = {
      garde: () => (champs ? champs() : false) || ajoutes.length > 0,
      perte: 'Ce que tu viens de saisir dans cette fenêtre ne sera pas enregistré.'
    };
    const paieIci = (data.payslips || []).length > 0;
    // (1.390.394) Le compte où ce mouvement est tombé : un ancien, sans compte écrit, s'ouvrait sur le premier de la liste.
    const compteDuMv = x => (x.kind === 'virement' ? (C.virementCotes(data, x) || {}).depart : C.compteTombe(data, x)) || '';
    modal(`<h2>${mv ? 'Modifier le mouvement' : 'Nouveau mouvement'}</h2>
      <p class="small muted">Ce qui n'a ni facture ni achat : salaires, impôts, frais bancaires, apport, retrait${data.accounts.length > 1 ? ', virement entre tes comptes' : ''}. Les encaissements clients et les règlements fournisseurs n'ont <b>pas</b> à être saisis ici — ils remontent tout seuls.</p>
      <form id="mf2" class="grid-2">
        ${dateFieldHtml(lbl('Date', 'tre.moveDate'), 'date', m.date, { obligatoire: true })}
        <label class="field">${lbl('Nature', 'tre.moveKind')}<select name="kind">${C.MOVE_KINDS
          // Un virement entre deux comptes ne se propose qu'avec deux comptes (10.14.0) : on ne propose
          // pas un geste qui sera refusé. Un virement déjà saisi garde sa nature, quoi qu'il arrive.
          .filter(([v]) => v !== 'virement' || data.accounts.length > 1 || m.kind === 'virement')
          // (1.387.38, issue 16, constat 16) Quand la paie est tenue ici, « Salaires et charges » ne passe plus en tête : la
          // Paie fait déjà sortir les salaires de la banque, et un mouvement « Salaires » en plus compterait deux fois.
          .sort((x, y) => paieIci ? (x[0] === 'salaire' && y[0] !== 'virement') - (y[0] === 'salaire' && x[0] !== 'virement') : 0)
          .map(([v, l, s]) => `<option value="${v}" ${m.kind === v ? 'selected' : ''}>${v === 'virement' ? '⇄' : s > 0 ? '↑' : '↓'} ${l}</option>`).join('')}</select></label>
        ${obligatoire(field(lbl(`Montant (${h(C.normCurrency(company().currency))})`, 'tre.moveAmount'), 'amount', Math.abs(m.amount) || 0, 'number', 'step="0.001" min="0" class="num"'))}
        <label class="field">${lbl('<span class="mf-compte-t">Compte</span>', 'tre.moveAccount')}<select name="accountId">${data.accounts.map(a => `<option value="${a.id}" ${compteDuMv(m) === a.id ? 'selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
        ${/* (1.357.7, bout en bout 16) Une échéance d'emprunt porte ses intérêts : une charge, le reste diminue la dette. La
           rangée n'existe que pour cette nature, juste sous le montant qu'elle partage. */''}
        ${field(lbl(`Dont intérêts (${h(C.normCurrency(company().currency))})`, 'tre.moveInterets'), 'interets', Number(m.interets) > 0 ? Number(m.interets) : '', 'number', 'step="0.001" min="0" class="num" placeholder="0,000"').replace('<label class="field"', `<label class="field" id="mf-int" ${m.kind === 'emprunt' ? '' : 'hidden'}`)}
        <p class="small muted" id="mf-int-cap" ${m.kind === 'emprunt' ? '' : 'hidden'}></p>
        <label class="field span-2">${lbl('Libellé', 'tre.moveLabel')}<input type="text" name="label" value="${h(m.label || '')}" placeholder="${m.kind === 'salaire' ? 'Salaires de septembre' : 'Assurance du local'}"></label>
        ${field(lbl('Référence', 'tre.moveRef'), 'reference', m.reference || '', 'text', 'placeholder="N° de chèque, référence du virement…"')}
        <label class="field">${lbl('Mode', 'tre.moveMethod')}<select name="method">${C.PAYMENT_METHODS.map(([v, l]) => `<option value="${v}" ${m.method === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${/* (1.357.6, bout en bout joué à la souris : les espèces versées à la banque) « Vers le compte » prend la place de
           « Se répète » (un virement ne se répète pas ici) : il vivait sous un trou d'une rangée, en bas de la fenêtre. */''}
        <label class="field obligatoire" id="mf-vers" ${m.kind === 'virement' ? '' : 'hidden'}>${lbl('Vers le compte', 'tre.moveVers')}<select name="versAccountId"><option value="">— Choisir le compte qui reçoit —</option>${data.accounts.map(a => `<option value="${a.id}" ${m.versAccountId === a.id ? 'selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
        <label class="field mf-rep">${lbl('Se répète', 'tre.repete')}<select name="repete">${[['', 'Non, une seule fois'], ['mois', 'Chaque mois'], ['trimestre', 'Chaque trimestre'], ['annee', 'Chaque année']].map(([v, l]) => `<option value="${v}" ${(m.repete || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="mf-rep mf-jusqu">${dateFieldHtml(lbl('Jusqu\'au (facultatif)', 'tre.repeteJusqu'), 'repeteJusqu', m.repeteJusqu || '', {})}</div>
        <details class="span-2 plus-details" id="mf-cp" ${m.kind === 'virement' ? 'hidden' : ''}${m.compte ? ' open' : ''}><summary>Choisir le compte comptable moi-même <span class="muted small">— sinon la nature du mouvement le décide</span></summary><label class="field mt">${lbl('Contrepartie comptable', 'tre.compte')}<select name="compte">${C.COMPTES_CONTREPARTIE.map(([v, l]) => `<option value="${v}" ${String(m.compte || '') === v ? 'selected' : ''}>${v ? v + ' — ' : ''}${l}</option>`).join('')}${m.compte && !C.COMPTES_CONTREPARTIE.some(([v]) => v === String(m.compte)) ? `<option value="${h(m.compte)}" selected>${h(m.compte)} — ${h(C.accountLabel(data, m.compte))}</option>` : ''}</select></label>
          <label class="field mt" id="mf-tiers" hidden><span class="mf-tiers-t">Quel client</span><select name="tiersId"></select></label></details>
      </form>
      ${avertValideHtml('mf-valide')}
      ${avertValideHtml('mf-avant')}
      <p class="small warn-text" id="mf-sal-paie" ${paieIci && m.kind === 'salaire' ? '' : 'hidden'}>Les salaires payés depuis la Paie sortent déjà de la banque : ne note ici qu'un salaire que la Paie ne connaît pas, sinon il compterait deux fois.</p>
      <div class="mv-pj"><div class="field">${lbl('Justificatifs', 'tre.moveJustif')}</div><div id="mv-pj"></div></div>
      <div class="modal-actions">
        ${mv ? '<button class="btn btn-danger" id="del-mv" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        // Un virement n'a pas de contrepartie à choisir, c'est le compte d'arrivée : « Vers le compte » prend la place de
        // « Se répète », dans la même rangée (règle H-E1 : ce qui apparaît selon une valeur ne pousse rien au-dessus de lui ;
        // la contrepartie, dernière rangée, se retire sans rien déplacer d'autre que le bas de la fenêtre).
        const kindSel = $('[name=kind]', root), versSel = $('[name=versAccountId]', root);
        // Pour un virement, le compte choisi est celui d'où l'argent PART, et le libellé laissé vide
        // s'écrira « Virement vers … » : l'invite le montre avant qu'on l'enregistre.
        // (1.357.6) La partie qui change vit dans son propre élément : la règle qui colle la bulle « i » à son dernier mot
        // (`collerBulles`) déplace le texte de l'étiquette, et réécrire son premier nœud de texte donnait « Depuis le compte Compte ».
        const texteCompte = $('.mf-compte-t', root);
        // (1.390.345, essai comptable T16/T35) Une contrepartie « client » (411) ou « fournisseur » (401) : le tiers se choisit,
        // et le mouvement solde ce qu'il devait (ou ce qu'on lui devait) au démarrage. La case n'apparaît qu'alors, sous le
        // compte, en dernière rangée : elle ne pousse rien sous le curseur.
        const tiersSel = $('[name=tiersId]', root);
        let sorteTiers = '';
        const montrerTiers = () => {
          const cpt = kindSel.value === 'virement' ? '' : $('[name=compte]', root).value;
          const sorte = cpt === '411' ? 'client' : cpt === '401' ? 'fournisseur' : '';
          $('#mf-tiers', root).hidden = !sorte;
          if (sorte === sorteTiers) return;
          sorteTiers = sorte;
          if (!sorte) { tiersSel.innerHTML = ''; return; }
          const liste = (sorte === 'client' ? data.clients : data.suppliers || []).filter(x => !x.archived || x.id === m.tiersId)
            .slice().sort((x, y) => String(x.name || '').localeCompare(String(y.name || ''), 'fr'));
          $('.mf-tiers-t', root).textContent = sorte === 'client' ? 'Quel client' : 'Quel fournisseur';
          tiersSel.innerHTML = `<option value="">— Choisir le ${sorte} —</option>${liste.map(x => `<option value="${h(x.id)}" ${m.tiersId === x.id ? 'selected' : ''}>${h(x.name || '')}</option>`).join('')}`;
        };
        $('[name=compte]', root).addEventListener('change', montrerTiers);
        const libelle = $('[name=label]', root);
        const accorder = () => {
          const vir = kindSel.value === 'virement';
          const ech = kindSel.value === 'emprunt';
          $('#mf-int', root).hidden = !ech; $('#mf-int-cap', root).hidden = !ech;
          const total = C.round3(lireChiffre($('[name=amount]', root))), int = C.interetsDeLEcheance({ kind: 'emprunt', amount: total, interets: lireChiffre($('[name=interets]', root)) });
          $('#mf-int-cap', root).textContent = ech && total > 0
            ? `Capital remboursé : ${C.money(C.round3(total - int), company().currency)} · les intérêts sont une charge.`
            : 'Le montant de l\'échéance d\'abord : le capital remboursé se calcule.';
          $('#mf-cp', root).hidden = vir; $('#mf-vers', root).hidden = !vir;
          montrerTiers();
          $('#mf-sal-paie', root).hidden = !(paieIci && kindSel.value === 'salaire');
          texteCompte.textContent = vir ? 'Depuis le compte' : 'Compte';
          // Le compte d'où l'argent part ne se propose pas comme compte d'arrivée : l'enregistrement le
          // refuserait (10.14.1 — on ne propose pas un choix qui sera refusé).
          const depuis = $('[name=accountId]', root).value;
          [...versSel.options].forEach(o => { o.hidden = !!o.value && o.value === depuis; });
          if (versSel.value && versSel.value === depuis) versSel.value = '';
          const cible = data.accounts.find(a => a.id === versSel.value);
          libelle.placeholder = vir ? (cible ? `Virement vers ${cible.name}` : 'Virement vers le compte choisi')
            : ({ emprunt: 'Échéance mensuelle du prêt', pret: 'Prêt de la banque pour le matériel', impot: 'TVA du mois', banque: 'Frais de tenue de compte', apport: 'Apport de l\'associé', retrait: 'Retrait de l\'associé', salaire: 'Salaires de septembre', avances: 'Remboursement de mon compte courant' })[kindSel.value] || 'Assurance du local';
          // (1.266.0) Un virement entre tes comptes ne se répète pas ici ; « jusqu'au » n'a de sens que pour ce qui revient.
          // Les deux gardent leur place (visibilité seule) : rien ne bouge sous le curseur.
          // (1.357.6) « Se répète » cède sa place à « Vers le compte » (même rangée) ; « jusqu'au » garde la sienne.
          $('.mf-rep.field', root).hidden = vir;
          $('.mf-jusqu', root).style.visibility = vir || !$('[name=repete]', root).value ? 'hidden' : '';
        };
        // (1.357.6) Le mode suit le compte d'où part l'argent tant qu'on ne l'a pas choisi : une caisse paie en espèces (un
        // versement au guichet est un versement d'espèces), une banque par virement. Il proposait « Virement » partout.
        const modeSel = $('[name=method]', root);
        let modeTouche = !!mv || !!(preset && preset.method);
        modeSel.addEventListener('change', () => { modeTouche = true; });
        const modeDuCompte = () => {
          if (modeTouche) return;
          const a = data.accounts.find(x => x.id === $('[name=accountId]', root).value);
          modeSel.value = a && a.kind === 'caisse' ? 'especes' : 'virement';
        };
        $('[name=accountId]', root).addEventListener('change', modeDuCompte);
        modeDuCompte();
        $('[name=repete]', root).addEventListener('change', accorder);
        $('[name=amount]', root).addEventListener('input', accorder);
        $('[name=interets]', root).addEventListener('input', accorder);
        kindSel.addEventListener('change', accorder);
        versSel.addEventListener('change', accorder);
        $('[name=accountId]', root).addEventListener('change', accorder);
        accorder();
        // (1.304.0) Daté dans la période que le cabinet a validée : la phrase pendant la saisie, comme le paiement d'une facture.
        // Rouvert sans rien changer de ce qui s'écrit chez lui (date, nature, montant, compte, contrepartie, compte qui reçoit),
        // rien : un libellé ou une référence ne change pas ses livres.
        const empreinteMv = x => JSON.stringify([x.date, x.kind, Math.abs(Number(x.amount)) || 0, compteDuMv(x), x.kind === 'virement' ? '' : String(x.compte || '').trim(), x.kind === 'virement' ? x.versAccountId || '' : '', x.kind === 'virement' ? '' : x.tiersId || '']);
        const valideDuMouvement = (v, quandLu) => (!mv || empreinteMv(v) !== empreinteMv(mv) ? dateDansLaPeriodeValidee([v.date, mv && mv.date], quandLu) : '');
        const majValideM = () => { const v = formValues($('#mf2', root)); majAvertValide($('#mf-valide', root), valideDuMouvement(v, majValideM), v.date, { sujet: 'Ce mouvement', fem: false, neuve: !mv, geste: 'En l\'enregistrant' }); };
        $('#mf2', root).addEventListener('input', majValideM);
        $('#mf2', root).addEventListener('change', majValideM);
        majValideM();
        // (1.357.7, bout en bout 16) Le prêt du four noté au 02/11 sur une BIAT dont le solde de départ (48 250 DT) date du 11/11 :
        // il y est déjà compris. La phrase le dit pendant la saisie, et le nom de chaque compte concerné.
        const majAvantM = () => {
          const v = formValues($('#mf2', root));
          const vir = v.kind === 'virement';
          const depart = C.compteAvantDepart(data, v.accountId, v.method, v.date);
          const vers = vir && v.versAccountId ? C.compteAvantDepart(data, v.versAccountId, v.method, v.date) : null;
          majAvantDepart($('#mf-avant', root), phraseAvantDepart([depart, vers], vir ? 'ce virement' : 'ce mouvement'));
        };
        $('#mf2', root).addEventListener('input', majAvantM);
        $('#mf2', root).addEventListener('change', majAvantM);
        majAvantM();
        // L'instantané des champs APRÈS le montage et les montants complétés (modal() le fait juste
        // après ce rappel) : le garde-fou additionne les champs et les fichiers joints.
        queueMicrotask(() => { champs = suivreSaisie(root); });
        // (1.163.0, Skander le 27/10/2026) Le panneau des justificatifs de toute pièce : les fichiers par leur nom, l'aperçu de
        // celui qu'on regarde, « Joindre un autre fichier » (clic ou glissé).
        const etatPj = {};
        const drawPj = () => {
          const el = $('#mv-pj', root); if (!el) return;
          panneauJustificatifs(el, {
            ownerId: m.id, list: m.attachments || [], etat: etatPj,
            vide: `<button type="button" class="ac-vide-j" id="add-att">${lfIc('photo', 26, 1.6)}<b>Joindre un justificatif</b><span>Un mouvement sans facture — un loyer, un impôt, des frais bancaires — n'a que ce fichier pour se prouver : c'est lui que ton comptable demandera. Clique, ou glisse-le ici.</span></button>`,
            joindre: async f => {
              try {
                const nouveaux = (await bridge.addAttachments(m.id, f)).filter(Boolean);
                if (!nouveaux.length) return;
                m.attachments = (m.attachments || []).concat(nouveaux);
                if (mv) save(true); else ajoutes.push(...nouveaux);
                justificatifsJoints(etatPj, nouveaux);
                drawPj();
                toast(nouveaux.length > 1 ? `${nouveaux.length} justificatifs joints` : `Justificatif joint : ${nouveaux[0].name || 'le fichier'}`);
              } catch (e) { toast(plainError(e), true); }
            },
            retirer: async a => {
              if (!await retirerJustificatif(m.id, a)) return;
              m.attachments = (m.attachments || []).filter(x => x.file !== a.file);
              const i = ajoutes.findIndex(x => x.file === a.file); if (i >= 0) ajoutes.splice(i, 1);
              if (mv) save(true);
              drawPj();
            },
          });
        };
        drawPj();
        $('#ok', root).onclick = async () => {
          const v = formValues($('#mf2', root));
          // (plateforme) 1.75.0 — le refus dit ce qui est attendu, comme le paiement d'une facture.
          if (!(Number(v.amount) > 0)) return refus($('[name=amount]', root), 'Écris le montant en chiffres, plus grand que zéro : par exemple 250,500.');
          if (!v.date) return refus($('[name=date]', root), 'Date invalide.');
          if (v.kind === 'virement' && !v.versAccountId) return refus($('[name=versAccountId]', root), 'Choisis le compte qui reçoit l\'argent.');
          if (v.kind === 'virement' && v.versAccountId === v.accountId) return refus($('[name=versAccountId]', root), 'Un virement va d\'un compte à un AUTRE : choisis le compte qui reçoit l\'argent.');
          const cptTiers = v.kind !== 'virement' && (v.compte === '411' || v.compte === '401') ? v.compte : '';
          if (cptTiers && !v.tiersId) return refus(tiersSel, cptTiers === '411' ? 'Choisis le client dont ce mouvement solde la créance : son compte la suit.' : 'Choisis le fournisseur que ce mouvement paie : son compte la suit.');
          // (1.357.7) Les intérêts d'une échéance tiennent dans l'échéance : au-delà, la part du capital serait négative.
          if (v.kind === 'emprunt' && Number(v.interets) > Number(v.amount) + 0.0005) return refus($('[name=interets]', root), `Les intérêts ne peuvent pas dépasser l'échéance (${C.money(Number(v.amount), company().currency)}) : écris la part d'intérêts de cette échéance, par exemple 135,000.`);
          if (!mv && licenceBlock('Créer un mouvement de trésorerie', 'pilotage')) return;
          if (v.date > C.today() && !await confirmDialog(`La date (${C.fmtDate(v.date)}) est dans le futur. Un mouvement de trésorerie se saisit quand il a eu lieu. Enregistrer quand même ?`, 'Enregistrer', undefined, { titre: 'Un mouvement daté dans le futur' })) return;
          if (closedBlock([mv && mv.date, v.date], 'Ce mouvement')) return;
          // Lu AVANT de ranger : `m` est le mouvement rangé lui-même quand on le modifie.
          const dvM = valideDuMouvement(v);
          const vir = v.kind === 'virement';
          // (1.390.386, S2) L'ouverture d'une caisse a peut-être déjà sorti (ou fait entrer) cette même somme, à préciser : la compter
          // deux fois mettait le tiroir à −543 DT. Le même argent : ce mouvement la dit, celui de l'ouverture s'en va.
          const fond = mv ? null : C.fondDejaSorti(data, v);
          let memeArgent = null;
          if (fond) {
            const caisse = (data.accounts.find(x => x.id === fond.accountId) || {}).name || 'la caisse', somme = C.money(Math.abs(Number(fond.amount)), company().currency), sort = fond.kind === 'autre-sortie';
            if (await confirmDialog(`À son ouverture du ${C.fmtDate(fond.date)}, « ${caisse} » avait ${somme} de ${sort ? 'moins' : 'plus'} que prévu : ils ${sort ? 'en sont déjà sortis' : 'y sont déjà entrés'} dans la Trésorerie, sans qu'on sache ${sort ? 'où ils sont allés' : 'd\'où ils viennent'}. Est-ce le même argent ?`, 'Oui, le même argent', false, { titre: `Ces ${somme} sont déjà notés`, annuler: 'Non, une autre somme' })) {
              // (1.390.391) Ce qui est clôturé ne bouge plus : le mouvement de l'ouverture quitterait son mois sans un mot.
              if (closedBlock(fond.date, 'Le mouvement de cette ouverture')) return;
              // (1.390.391) D'une caisse à l'autre : l'autre tiroir a pu voir partir cet argent, à son ouverture ou à son Z, et ce virement
              // le sortirait deux fois. Le serveur le sait : c'est le geste de « Dire d'où ils viennent », un seul chemin pour les deux.
              const autre = !vir ? '' : v.accountId === fond.accountId ? v.versAccountId : v.accountId;
              if ((data.accounts.find(x => x.id === autre) || {}).kind === 'caisse') {
                if (!bridge.droitsDossier().responsable) { await infoDialog('Le propriétaire le dit depuis la Caisse', `Cet argent est passé d'une caisse à l'autre, et chaque tiroir a pu le compter à son ouverture ou à son Z. ${h(company().managerName || 'Le propriétaire')} répond sur la page Caisse, d'un geste, et les deux tiroirs tombent juste. Rien n'est enregistré ici.`); return; }
                try { await bridge.direLeFond(String(fond.id).replace(/^fond-/, ''), `compte:${autre}`); } catch (e) { toast(plainError(e), true); return; }
                close(); toast(`Noté à la date de l'ouverture, ${C.fmtDate(fond.date)} : les deux tiroirs tombent juste.`); if (done) done(null); return;
              }
              memeArgent = fond;
            }
          }
          // (1.387.24, issue 16, constat 3) Un virement plus gros que ce que le compte de départ porte à sa date : on demande,
          // on ne refuse pas (un découvert autorisé existe). 100 000 partaient d'un compte à 50 000 sans un mot.
          if (vir) {
            const dep = data.accounts.find(x => x.id === v.accountId);
            const deja = memeArgent ? Math.abs(Number(memeArgent.amount)) || 0 : mv && mv.kind === 'virement' && mv.accountId === v.accountId && String(mv.date) <= String(v.date) ? Math.abs(Number(mv.amount)) || 0 : 0;
            const porte = C.round3(C.accountBalance(data, company(), v.accountId, v.date).balance + deja);
            const apres = C.round3(porte - Math.abs(Number(v.amount)));
            if (dep && apres < -0.0005 && !await confirmDialog(`Le compte « ${dep.name || 'de départ'} » porte ${C.money(porte, company().currency)} au ${C.fmtDate(v.date)} : après ce virement, il serait à ${C.money(apres, company().currency)}. Enregistrer quand même ?`, 'Enregistrer le virement', undefined, { titre: 'Le compte passe dans le rouge' })) return;
          }
          if (memeArgent) {
            Object.assign(m, { ouverture: true, ouvertureDe: memeArgent.accountId });
            forget('movements', memeArgent.id, memeArgent.label || '');
            data.movements = data.movements.filter(x => x.id !== memeArgent.id);
          }
          Object.assign(m, v, { amount: Math.abs(Number(v.amount)), compte: vir ? '' : String(v.compte || '').trim() });
          if (cptTiers) m.tiers = ((cptTiers === '411' ? data.clients : data.suppliers || []).find(x => x.id === v.tiersId) || {}).name || '';
          else { delete m.tiersId; delete m.tiers; }
          if (!vir) { delete m.versAccountId; delete m.reconciledVers; }
          if (v.kind === 'emprunt' && Number(v.interets) > 0) m.interets = C.round3(Number(v.interets)); else delete m.interets;
          if (vir || !m.repete) { delete m.repete; delete m.repeteJusqu; } else if (!m.repeteJusqu) delete m.repeteJusqu;
          if (!mv) data.movements.push(m);
          enregistre = true;
          save(true); close();
          if (dvM) direAuComptableApres(mv ? 'Mouvement modifié' : 'Mouvement enregistré', { fait: mv ? 'de modifier' : 'd\'enregistrer', fem: false, quoi: `un mouvement daté du ${C.fmtDate(dvM)} (${mouvementPourLeComptable(m)}, ${C.money(m.amount, company().currency)})` });
          if (done) done(m);
        };
        if ($('#del-mv', root)) $('#del-mv', root).onclick = async () => {
          const pj = (m.attachments || []).length;
          // (1.304.0) La date RANGÉE (celle que le cabinet a lue), pas celle qu'on aurait tapée sans enregistrer.
          await periodeValideeLue();
          const dvSup = dateDansLaPeriodeValidee([m.date]);
          if (!await confirmDialog(`Supprimer ce mouvement ?${pj ? ` ${pj > 1 ? `Ses ${pj} justificatifs partent` : 'Son justificatif part'} avec lui.` : ''}${dvSup ? ` ${phraseAnnulationValidee(dvSup, { sujet: 'Il', fem: false })}` : ''}`, 'Supprimer')) return;
          if (closedBlock(m.date, 'Ce mouvement')) return;
          forget('movements', m.id, m.label || '');
          (m.attachments || []).forEach(a => { try { bridge.removeAttachment(m.id, a.file); } catch (_) { /* une copie déjà partie */ } });
          data.movements = data.movements.filter(x => x.id !== m.id); enregistre = true; save(true); close(); render();
          if (dvSup) direAuComptableApres('Mouvement supprimé', { fait: 'de supprimer', fem: false, annule: true, quoi: `un mouvement daté du ${C.fmtDate(dvSup)} (${mouvementPourLeComptable(m)}, ${C.money(m.amount, company().currency)})` });
        };
      },
      // Une fenêtre abandonnée ne laisse pas de copie derrière elle (le jumeau de `discard` des
      // éditeurs, 8.5.1) : le fichier d'origine ne bouge pas, seule la copie rangée part.
      () => { if (!enregistre && !mv) ajoutes.forEach(a => { try { bridge.removeAttachment(m.id, a.file); } catch (_) { /* rien à retirer */ } }); },
      opts);
  }

  routes.tresorerie = () => {
    const cur = company().currency;
    const s = tresoState;
    if (!data.accounts.length) {
      // 10.14.0 — la fiche société porte déjà la banque et le RIB : l'état vide le DIT, et le compte
      // naît avec. Il ouvrait un formulaire vide, où il fallait retaper ce qu'on venait de donner.
      const m = modeleCompte();
      const bq = banqueDuCabinet(redessinerTreso);
      const quoi = m ? [m.bank ? `ta banque (<b>${h(m.bank)}</b>)` : '', m.rib ? 'ton RIB' : ''].filter(Boolean).join(' et ') : '';
      $('#view').innerHTML = `<div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Trésorerie</span></div><h1>Trésorerie</h1><p class="sous">Ce que tu as, ce qui va rentrer et sortir, et ton relevé pointé</p></div></div>
        ${etatVide('Est-ce que j\'aurai de quoi payer le mois prochain ?', [
          // (1.390.103, revue du 30/11, UXE-1) Une boutique vit d'espèces : la caisse (le tiroir) se crée d'ici aussi.
          'Pour y répondre, SkanFact a besoin de savoir ce que tu as aujourd\'hui. Crée ton compte bancaire — et ta caisse, si tu encaisses en espèces — avec son solde actuel : ils reprendront ensuite tout seuls tes encaissements et tes règlements.',
          ...(bq ? [`<span id="tre-cabinet">Ton cabinet suit déjà ta banque : <b>${h(C.money(bq.soldeFin, cur))}</b> à la fin du ${h(C.fmtDate(bq.au))}, d'après le relevé ${h(bq.banque)} qu'il a importé. Ton compte peut partir de ce solde : ce que tu enregistres après s'y ajoute.</span>`]
            : m ? [`<span id="tre-depuis-fiche">Ta fiche société porte déjà ${quoi} : le compte naît avec. Il ne te reste que son solde d'aujourd'hui.</span>`] : []),
          'Rien à ressaisir : les paiements clients et les règlements fournisseurs déjà enregistrés remontent automatiquement.'],
          [['first-acc', '+ ' + (bq ? 'Créer mon compte avec ce solde' : m && m.bank ? `Créer le compte « ${m.bank} »` : 'Créer mon premier compte'), true], ['first-caisse', '+ Créer ma caisse (les espèces)', false]])}`;
      // Le solde du relevé est celui de la FIN de son dernier jour : le compte part du lendemain (un flux du jour même y est déjà).
      $('#first-acc').onclick = () => accountForm(null, () => render(), bq
        ? { ...(m || {}), name: (m && m.name) || `${bq.banque} — compte courant`, opening: bq.soldeFin, openingDate: C.addDays(bq.au, 1) } : modeleCompte());
      $('#first-caisse').onclick = () => accountForm(null, () => render(), CAISSE_NEUVE());
      return;
    }
    // (1.266.0, Skander 03/11 : « go la trésorerie », dans la nouvelle DA, comme les marges) L'en-tête des listes (chemin,
    // phrase), quatre chiffres au lieu de quatre tuiles, les onglets segmentés de la Paie avec leur nombre, et sous eux
    // une seule carte. Le trou de trésorerie se dit en bandeau, sur toutes les vues : c'est la seule chose qui presse.
    const t0 = C.today();
    const pos0 = C.cashPosition(data, company(), t0);
    const f30 = C.cashForecast(data, company(), 30, t0, optsTreso());
    const p30 = C.cashForecast(data, company(), 30, t0, optsTreso({ prudent: true }));
    // (1.266.0) Le seuil que l'entreprise se fixe (zéro par défaut) : les phrases le nomment quand il n'est pas zéro.
    const seuilT = f30.seuil;
    const sousSeuil = seuilT ? `sous ton seuil (${C.money(seuilT, cur)})` : 'sous zéro';
    const retards30 = C.round3(f30.late.clients.reduce((x, e) => x + e.amount, 0));
    // (1.388.60, issue 23, CHIFFRE-7) Le bouton compte ce qu'il ouvre : la page Relances, sans les factures reportées (le
    // menu compte de même, `C.aRelancer`). Le montant, lui, garde tout le retard : c'est de l'argent qui manque.
    const nbRetards30 = C.overdueInvoices(data, company()).filter(C.aRelancer).length;
    // (1.357.6) Une caisse se compte, elle ne se pointe pas (`C.seCompte`) : ses mouvements ne sont jamais « à pointer ».
    const recos = data.accounts.filter(a => !C.seCompte(a)).map(a => ({ a, r: C.reconciliation(data, company(), a.id, t0) }));
    const aPointer = recos.reduce((n, x) => n + x.r.moves.filter(m => !m.reconciled).length, 0);
    const nbMouvAn = C.cashMovements(data, company(), { from: `${s.year}-01-01`, to: `${s.year}-12-31` }, null).length;
    const compteTr = { mouvements: nbMouvAn, rapprochement: aPointer };
    const chiffreT = (lbl2, val, sous, ton, bulle) => `<div class="mg-chiffre"><span class="mu">${lbl2}${bulle ? ' ' + info(bulle) : ''}</span><b class="${ton || ''}">${val}</b><small>${sous}</small></div>`;
    const trou = f30.shortfall;
    const dejaSous = !!trou && f30.start < f30.seuil - 0.0005;   // sous le seuil dès aujourd'hui : aucune échéance n'en est la cause
    const trouP = !trou && p30.shortfall && retards30 > 0 ? p30.shortfall : null;
    const bandeauT = trou
      ? `<div class="bandeau rouge tr-trou" role="status">${lfIc('alerte', 18, 2)}<span class="txt"><b>${dejaSous ? `Ton solde est déjà ${sousSeuil}` : `Ton solde passe ${sousSeuil} le ${C.fmtDate(trou.date)}`}</b><span>${dejaSous ? '' : `Si tout se passe comme prévu, après « ${h(trou.label)} ». `}Au plus bas : ${C.money(trou.lowest.balance, cur)} le ${C.fmtDate(trou.lowest.date)}. Un trou anticipé se négocie avec la banque ; un trou constaté se subit.</span></span></div>`
      : trouP
        ? `<div class="bandeau ambre tr-trou" role="status">${lfIc('alerte', 18, 2)}<span class="txt"><b>Sans les factures en retard, ton solde passe ${sousSeuil} le ${C.fmtDate(trouP.date)}</b><span>${C.money(retards30, cur)} sont déjà échus chez tes clients et la prévision compte dessus. S'ils ne rentrent pas, il descend jusqu'à ${C.money(trouP.lowest.balance, cur)}.</span></span></div>`
        : '';
    // (1.390.238, essai A du 13/09/2028) Des espèces sans caisse sortent du compte par défaut (`compteSansNom`) : la page le
    // dit, et offre la caisse (les espèces suivantes y entreront ; celles déjà notées restent où elles sont).
    const sansCaisse = especesSansCaisse();
    const nbEspBq = sansCaisse ? C.cashMovements(data, company(), { from: `${s.year}-01-01`, to: `${s.year}-12-31` }, null).filter(x => /^esp[eè]ces$/i.test(String(x.method || ''))).length : 0;
    const bandeauEsp = nbEspBq ? `<div class="bandeau ambre" id="tr-sans-caisse" role="status">${lfIc('alerte', 18, 2)}<span class="txt"><b>${h(pl(nbEspBq, 'mouvement'))} en espèces ${nbEspBq > 1 ? 'sont comptés' : 'est compté'} sur « ${h(sansCaisse)} »</b><span>Tu n'as pas de caisse : ce que tu paies ou encaisses en espèces sort de ce compte ou y entre. Crée ta caisse : les espèces suivantes y entreront.</span></span><button class="btn btn-sm" id="tr-creer-caisse">Créer ma caisse</button></div>` : '';
    // (1.390.394, M51) Des espèces sans compte écrit, comptées à la banque alors qu'une caisse existait (`C.especesALaBanque`) :
    // la page le dit et montre les deux soldes, avant et après ; la personne décide, rien ne se range tout seul.
    const espBq = peutComptes() && !enLecture('documents') ? C.especesALaBanque(data, company(), t0) : null;
    const bandeauRanger = espBq ? `<div class="bandeau ambre" id="tr-especes-banque" role="status">${lfIc('alerte', 18, 2)}<span class="txt"><b>${h(pl(espBq.lignes.length, 'mouvement'))} en espèces ${espBq.lignes.length > 1 ? 'sont comptés' : 'est compté'} sur « ${h(espBq.banque.name)} », pas dans « ${h(espBq.caisse.name)} »</b><span>${espBq.lignes.length > 1 ? 'Leur compte n\'était pas écrit' : 'Son compte n\'était pas écrit'}. Remis dans la caisse, elle passerait de ${h(C.money(espBq.avant.caisse, cur))} à ${h(C.money(espBq.apres.caisse, cur))} ; ton disponible en tout ne change pas.</span></span><button class="btn btn-sm" id="tr-especes-voir">Voir et décider…</button></div>` : '';
    // (1.266.0) UN bouton principal : l'étape suivante, calculée. Voir le trou s'il y en a un ; sinon relancer ce qui est
    // déjà dû ; sinon pointer le relevé ; quand tout est en ordre, noter un mouvement.
    const premierAPointer = (recos.find(x => x.r.moves.some(m => !m.reconciled)) || {}).a;
    const principalT = trou && !(dejaSous && s.tab === 'prevision') ? { id: 'tr-voir-trou', ic: 'echeance', l: s.tab === 'prevision' ? 'Voir l\'échéance en cause' : 'Voir ce qui arrive' }
      : retards30 > 0 && nbRetards30 > 0 ? { id: 'tr-relancer', ic: 'cloche', l: nbRetards30 > 1 ? `Relancer ${nbRetards30} factures` : 'Relancer la facture en retard' }
        : aPointer > 0 ? { id: 'tr-pointer', ic: 'coche', l: 'Pointer le relevé' } : null;
    // (1.389.8) « Sans les salaires » se dit d'UNE décision, dans les deux phrases de « À décaisser » (estimée ou non).
    const sansPaie30 = paieCachee() ? 'sans les salaires' : '';
    const sous30 = [trou ? `${sousSeuil} le ${C.fmtDate(trou.date)}` : '', retards30 > 0 ? `sans les retards : ${h(C.money(p30.end, cur))}` : ''].filter(Boolean).join(' · ') || 'aucun trou prévu';
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Trésorerie</span></div><h1>Trésorerie</h1><p class="sous">Ce que tu as, ce qui va rentrer et sortir, et ton relevé pointé</p></div>
        <div class="actions"><button class="btn" id="new-acc">${lfIc('croix', 15, 2.4)} Compte</button><button class="btn${principalT ? '' : ' btn-primary'}" id="new-move">${lfIc('croix', 15, 2.4)} Mouvement</button>${principalT ? `<button class="btn btn-primary" id="${principalT.id}">${lfIc(principalT.ic, 15, 2.2)} ${h(principalT.l)}</button>` : ''}</div></div>
      ${bandeauT}${bandeauEsp}${bandeauRanger}${bandeauSansPaie('ces soldes et cette prévision', true)}
      <div class="lf mg tr">
        <div class="cf-carte mg-resume" id="tr-resume">
          ${chiffreT('Disponible aujourd\'hui', montantU(pos0.total, cur), pl(pos0.accounts.length, 'compte'), pos0.total < seuilT ? 'rouge' : '', 'tre.total')}
          ${chiffreT('À encaisser sous 30 jours', montantU(f30.inflow, cur), retards30 > 0 ? `dont ${h(C.money(retards30, cur))} déjà échus` : 'rien d\'échu', '', 'dash.open')}
          ${chiffreT('À décaisser sous 30 jours', montantU(-f30.outflow, cur), f30.estimes < -0.0005 ? `dont ${h(C.money(-f30.estimes, cur))} estimés${sansPaie30 ? `, ${sansPaie30}` : ''}` : sansPaie30 ? `achats et saisies, ${sansPaie30}` : 'achats, salaires, saisies', '', 'tre.decaisser')}
          ${chiffreT('Dans 30 jours', montantU(f30.end, cur), sous30, trou || f30.end < seuilT ? 'rouge' : 'vert', 'tre.projected')}
        </div>
        <div class="mg-barre"><div class="pa-seg" id="t-tabs" role="tablist" aria-label="La trésorerie">${TRESO_TABS.map(([id, label]) =>
          `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === s.tab}" class="${id === s.tab ? 'active' : ''}">${label}${compteTr[id] ? ` <small>${compteTr[id]}</small>` : ''}</button>`).join('')}</div></div>
        <div class="cf-carte"><div class="cf-onglet" id="t-body"></div></div></div>`;
    // (1.390.399, Skander) « Voir ce qui arrive » alors qu'on y est ne faisait rien : là, le bouton mène à l'échéance qui crée le trou.
    if ($('#tr-voir-trou')) $('#tr-voir-trou').onclick = () => { if (s.tab === 'prevision') return allerAuTrou(); s.tab = 'prevision'; render(true); };
    if ($('#tr-creer-caisse')) $('#tr-creer-caisse').onclick = () => accountForm(null, () => render(), CAISSE_NEUVE());
    if ($('#tr-especes-voir')) $('#tr-especes-voir').onclick = () => rangerLesEspeces(espBq, () => render(true));
    if ($('#tr-relancer')) $('#tr-relancer').onclick = () => navigate('#/relances');
    if ($('#tr-pointer')) $('#tr-pointer').onclick = () => { if (premierAPointer) s.account = premierAPointer.id; s.tab = 'rapprochement'; render(true); };

    const draw = dansUnLot(() => {
      if (s.tab === 'prevision') return drawForecast();
      if (s.tab === 'mouvements') return drawMoves();
      if (s.tab === 'rapprochement') return drawReco();
      drawPosition();
    });

    // (1.298.0) Noter payée une échéance d'une dépense qui revient : le mouvement naît de celui d'origine, daté de son
    // occurrence (aujourd'hui si elle est à venir), et la prévision ne la projette plus (`repeteDe` + `occurrence`).
    const noterRepete = e => {
      const src = e && (data.movements || []).find(x => x.id === e.movementId);
      if (!src) return;
      const quand = e.occurrence || e.date;
      movementForm(null, () => render(true), {
        kind: src.kind, amount: Math.abs(Number(src.amount) || 0), accountId: C.compteTombe(data, src), label: src.label || '', method: src.method || 'virement',
        compte: src.compte || '', ...(Number(src.interets) > 0 ? { interets: src.interets } : {}), date: quand > C.today() ? C.today() : quand, repeteDe: src.id, occurrence: quand });
    };

    // --- Où j'en suis
    // (1.266.0) Chaque compte en carte : son solde, la courbe de ses trente derniers jours, jusqu'où son relevé est pointé
    // et ce qui reste à pointer, son menu ⋯ ; le disponible au pied. Puis ce qui demande un geste (l'argent déjà dû par les
    // clients, ce que l'entreprise doit déjà, la prochaine échéance fiscale) et les effets en portefeuille.
    function drawPosition() {
      const pos = pos0, f = f30;
      const kindDe = a => (C.ACCOUNT_KINDS.find(k => k[0] === a.kind) || [, a.kind])[1];
      // (1.298.0) Ce qui est déjà dû, rangé par ce que c'est : les achats, les salaires, les dépenses qui reviennent.
      const dusClients = f.late.clients, dusFourn = f.late.suppliers, dusSalaires = f.late.salaires || [], dusRepetes = f.late.repetes || [];
      const aGenerer = f.late.contrats || [], brouillonsCtr = aGenerer.filter(e => e.aEmettre), aFaireCtr = aGenerer.length - brouillonsCtr.length, dusFisc = f.late.fiscal || [], sansBul = f.late.sansBulletin || [], totDe = l => C.round3(-l.reduce((x, e) => x + e.amount, 0));
      const totSalaires = C.round3(-dusSalaires.reduce((x, e) => x + e.amount, 0));
      const totDus = C.round3(dusClients.reduce((x, e) => x + e.amount, 0)), totDois = C.round3(-dusFourn.reduce((x, e) => x + e.amount, 0));
      const fisc = (C.upcomingFiscal ? C.upcomingFiscal(data, t0, 45) : []).slice(0, 1)[0];
      // (1.358.0, bout en bout 18) Ce que le gérant a avancé de sa poche (`C.POCHE`) : l'entreprise le lui doit, et rien ne le
      // disait — la banque n'a pas bougé, donc aucune ligne de la trésorerie ne le portait.
      const avancesG = C.avancesDuGerant(data, company());
      const fiscEst = fisc ? C.cashForecast(data, company(), 45, t0, optsTreso()).events.find(e => e.kind === 'fiscal' && (e.id === fisc.filingId || (fisc.socialId && e.id === fisc.socialId))) : null;
      // (issue 16, GEST-3) Un compte déjà dans le rouge passe en tête de « À surveiller » : un découvert se paie dès aujourd'hui,
      // une échéance attend sa date. Une caisse négative n'est pas un découvert : il lui manque une entrée d'espèces.
      const aDecouvert = pos.accounts.filter(a => a.balance < -0.0005);
      const renfortDe = a => pos.accounts.filter(x => x.id !== a.id && !C.seCompte(x) && x.balance > 0.0005).sort((x, y) => y.balance - x.balance)[0] || null;
      // (1.390.224, essai C ; 1.390.410) Ce qui se dépose maintenant : les échéances des cinq jours qui viennent et, chez qui note ses remises, les chèques
      // reçus. Le compte, le total et ce que la fenêtre coche viennent de la même liste.
      const enMain = C.chequesARemettre(data, company(), t0), aRemettre = enMain.presses, echARemettre = aRemettre.filter(c => c.echeance).length;
      const surveiller = [
        aRemettre.length ? `<li class="tr-s" id="tr-s-remettre-l"><span>${lfIc('echeance', 16)}</span><span class="txt"><b>${C.direLesCheques(aRemettre)} à remettre à la banque : ${h(C.money(enMain.total, cur))}</b><small>${echARemettre === aRemettre.length
          ? `l'échéance tombe d'ici le ${C.fmtDate(C.addDays(t0, 5))}, encore en main`
          : `${aRemettre.length > 1 ? 'reçus, pas encore notés' : 'reçu, pas encore noté'} à la banque${echARemettre ? ` ; ${echARemettre > 1 ? `${echARemettre} échéances` : 'une échéance'} d'ici le ${C.fmtDate(C.addDays(t0, 5))}` : ''}`}</small></span><button type="button" class="btn btn-sm" id="tr-s-remettre">${aRemettre.length > 1 ? 'Les' : aRemettre[0].type === 'traite' ? 'La' : 'Le'} remettre…</button></li>` : '',
        ...aDecouvert.map(a => C.seCompte(a)
          ? `<li class="tr-s tr-s-decouvert"><span>${lfIc('alerte', 16)}</span><span class="txt"><b>${h(a.name)} est à ${h(C.money(a.balance, cur))}</b><small>un tiroir ne contient jamais moins que rien : une entrée d'espèces n'est pas notée</small></span><button type="button" class="btn btn-sm" data-decouvert-voir="${h(a.id)}">Voir ses mouvements</button></li>`
          : `<li class="tr-s tr-s-decouvert"><span>${lfIc('alerte', 16)}</span><span class="txt"><b>${h(a.name)} est à découvert de ${h(C.money(-a.balance, cur))}</b><small>${renfortDe(a) ? `${h(renfortDe(a).name)} porte ${h(C.money(renfortDe(a).balance, cur))} : un virement entre tes comptes le remet à flot` : 'tant qu\'il reste dans le rouge, ta banque peut te compter des agios'}</small></span>${renfortDe(a) ? `<button type="button" class="btn btn-sm" data-decouvert-vir="${h(a.id)}">Virer depuis ${h(renfortDe(a).name)}…</button>` : `<button type="button" class="btn btn-sm" data-decouvert-voir="${h(a.id)}">Voir ses mouvements</button>`}</li>`),
        dusClients.length ? `<li class="tr-s"><span>${lfIc('cloche', 16)}</span><span class="txt"><b>${h(C.money(totDus, cur))} déjà échus chez tes clients</b><small>${pl(dusClients.length, 'facture')} en retard : la prévision ${dusClients.length > 1 ? 'les ' : 'l\''}attend aujourd'hui</small></span><button type="button" class="btn btn-sm" id="tr-s-rel">Relancer</button></li>` : '',
        aGenerer.length ? `<li class="tr-s" id="tr-s-ctr-l"><span>${lfIc('echeance', 16)}</span><span class="txt"><b>${h(C.money(C.round3(aGenerer.reduce((x, e) => x + e.amount, 0)), cur))} de contrats à facturer</b><small>${[aFaireCtr ? `${pl(aFaireCtr, 'facture')} à générer` : '', brouillonsCtr.length ? `${pl(brouillonsCtr.length, 'brouillon')} à émettre` : ''].filter(Boolean).join(' et ')} : la prévision ${aGenerer.length > 1 ? (aFaireCtr ? 'les compte comme si elles partaient' : 'les compte comme s\'ils partaient') : aFaireCtr ? 'la compte comme si elle partait' : 'le compte comme s\'il partait'} aujourd'hui</small></span><button type="button" class="btn btn-sm" id="tr-s-ctr">${aFaireCtr ? 'Voir les contrats' : brouillonsCtr.length > 1 ? 'Voir les factures' : 'Ouvrir le brouillon'}</button></li>` : '',
        dusFourn.length ? `<li class="tr-s"><span>${lfIc('alerte', 16)}</span><span class="txt"><b>${h(C.money(totDois, cur))} déjà dus à tes fournisseurs</b><small>${pl(dusFourn.length, 'achat')} échu${sPl(dusFourn.length)}, pas encore réglé${sPl(dusFourn.length)}</small></span><button type="button" class="btn btn-sm" id="tr-s-ach">Voir ce que je dois</button></li>` : '',
        // (1.298.0) Une dépense qui revient, passée sans être notée : la prévision la compte aujourd'hui ; un geste la note.
        ...dusRepetes.slice(0, 3).map((e, i) => `<li class="tr-s tr-s-rep"><span>${lfIc('echeance', 16)}</span><span class="txt"><b>${h(e.label)} du ${C.fmtDate(e.occurrence)} : ${h(C.money(-e.amount, cur))}, pas encore noté</b><small>la prévision le compte comme à payer aujourd'hui ; payé, note-le, et il en sort</small></span><button type="button" class="btn btn-sm" data-noter-rep="${i}">Noter comme payé</button></li>`),
        dusRepetes.length > 3 ? `<li class="tr-s"><span>${lfIc('echeance', 16)}</span><span class="txt"><b>${pl(dusRepetes.length - 3, 'autre dépense', 'autres dépenses')} qui revien${dusRepetes.length - 3 > 1 ? 'nent' : 't'}, pas encore notée${sPl(dusRepetes.length - 3)}</b><small>dans « Ce qui arrive », marquées « déjà échue »</small></span><button type="button" class="btn btn-sm" id="tr-s-rep">Voir ce qui arrive</button></li>` : '',
        avancesG.reste > 0.0005 ? `<li class="tr-s tr-s-rep" id="tr-s-avances-l"><span>${lfIc('personne', 16)}</span><span class="txt"><b>${h(C.money(avancesG.reste, cur))} avancés de ta poche</b><small>${avancesG.avances.length > 1 ? `${avancesG.avances.length} achats payés` : 'un achat payé'} avec ton argent${avancesG.rembourse > 0.0005
          ? `, ${h(C.money(avancesG.avance, cur))} : ${h(C.money(avancesG.rembourse, cur))} déjà rendus, l'entreprise te doit le reste`
          : ` : l'entreprise te le${avancesG.avances.length > 1 ? 's' : ''} doit`}</small></span><button type="button" class="btn btn-sm" id="tr-s-avances">Te rembourser…</button></li>` : '',
        dusSalaires.length && !paieCachee() ? `<li class="tr-s"><span>${lfIc('alerte', 16)}</span><span class="txt"><b>${h(C.money(totSalaires, cur))} de salaires pas encore payés</b><small>${pl(dusSalaires.length, 'bulletin')} du mois passé</small></span><button type="button" class="btn btn-sm" id="tr-s-paie">Voir la paie</button></li>` : '',
        // (1.390.392, Y27) Le mois fini sans ses bulletins, puis ce qui est dû à l'État et n'est pas marqué déposé : dans la prévision d'aujourd'hui.
        sansBul.length && !paieCachee() ? `<li class="tr-s" id="tr-s-bul-l"><span>${lfIc('alerte', 16)}</span><span class="txt"><b>${h(C.money(totDe(sansBul), cur))} de salaires du mois passé, sans bulletin</b><small>${pl(sansBul.length, 'salarié')}, estimés d'après ${sansBul.length > 1 ? 'leurs fiches' : 'sa fiche'} : la prévision les compte à payer aujourd'hui</small></span><button type="button" class="btn btn-sm" id="tr-s-bul">Préparer les bulletins</button></li>` : '',
        dusFisc.length ? `<li class="tr-s" id="tr-s-fisc-l"><span>${lfIc('alerte', 16)}</span><span class="txt"><b>${h(C.money(totDe(dusFisc), cur))} de déclarations en retard</b><small>${h(dusFisc.slice(0, 3).map(e => e.label.replace(/ \(en retard\)$/, '')).join(' · '))}${dusFisc.length > 3 ? '…' : ''} : ${dusFisc.length > 1 ? 'comptées à payer aujourd\'hui, jusqu\'à ce qu\'elles soient marquées déposées' : 'comptée à payer aujourd\'hui, jusqu\'à ce qu\'elle soit marquée déposée'}</small></span><button type="button" class="btn btn-sm" id="tr-s-fisc-du">Voir le calendrier</button></li>` : '',
        fisc ? `<li class="tr-s"><span>${lfIc('echeance', 16)}</span><span class="txt"><b>${h(fisc.label)} le ${C.fmtDate(fisc.date)}</b><small>${fiscEst ? `estimée à ${h(C.money(-fiscEst.amount, cur))} sur ce qui est saisi à ce jour : elle est dans la prévision` : 'son montant n\'est pas dans la prévision : SkanFact connaît la date, pas la somme'}</small></span><button type="button" class="btn btn-sm" id="tr-s-fisc">Voir le calendrier</button></li>` : ''].filter(Boolean);
      const recoDe = id => (recos.find(x => x.a.id === id) || {}).r;
      // La courbe des trente derniers jours d'un compte : son solde au soir de chaque jour (depuis sa date d'ouverture
      // si elle est plus récente) ; lue sur les mêmes mouvements que son solde.
      const sparkCompte = a => {
        const d0 = C.addDays(t0, -30);
        const debut = a.openingDate && a.openingDate > d0 ? a.openingDate : d0;
        let b = C.accountBalance(data, company(), a.id, debut).balance;
        const mv = C.cashMovements(data, company(), { from: C.addDays(debut, 1), to: t0 }, a.id).slice().sort((x, y) => (x.date || '').localeCompare(y.date || ''));
        const vals = [];
        let i = 0;
        for (let d = debut; d <= t0; d = C.addDays(d, 1)) {
          while (i < mv.length && mv[i].date <= d) b = C.round3(b + mv[i++].amount);
          vals.push(b);
        }
        if (vals.length < 2) return '';
        const W = 120, H = 34, mx = Math.max(...vals), mn = Math.min(...vals), sp = Math.max(1, mx - mn), dx = 30 - (vals.length - 1);
        const pts = vals.map((v, k) => `${((k + dx) * W / 30).toFixed(1)},${(mx === mn ? H / 2 : H - 3 - (H - 6) * (v - mn) / sp).toFixed(1)}`).join(' ');
        return `<svg class="tr-spark${vals[vals.length - 1] < vals[0] ? ' baisse' : ''}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}"/></svg>`;
      };
      // (1.357.6, bout en bout 15) Le pied d'une caisse : le dernier comptage du tiroir, et le geste qui le refait. Un relevé
      // « jamais pointé » et « 4 mouvements à pointer » n'avaient pas de sens pour un tiroir : il n'y a rien « en cours de
      // traitement à la banque », il y a ce que le tiroir contient.
      const piedDeCaisse = a => {
        const compte = a.statementBalance !== '' && a.statementBalance != null && isFinite(Number(a.statementBalance)) && a.statementDate;
        return `<span>${compte ? `Comptée le ${C.fmtDate(a.statementDate)} : ${C.money(Number(a.statementBalance), cur)}` : 'Pas encore comptée'}</span><button type="button" class="btn-lien tr-c-compter" data-compter="${h(a.id)}">Compter le tiroir</button>`;
      };
      const carte = a => {
        const r = recoDe(a.id), moves = r ? r.moves : [];
        const nAP = moves.filter(m => !m.reconciled).length;
        const dernier = moves.filter(m => m.reconciled).reduce((d, m) => (m.date > d ? m.date : d), '');
        return `<article class="tr-compte" data-acc="${h(a.id)}">
          <div class="tr-c-tete"><span class="tr-c-ic">${lfIc(a.kind === 'caisse' ? 'depot' : 'carte', 18, 1.8)}</span>
            <span class="tr-c-nom"><b title="${h(a.name)}">${h(a.name)}</b><small class="tr-c-sous">${h([a.bank, kindDe(a)].filter(Boolean).join(' · '))}${a.isDefault ? ' · <span class="tr-c-def">par défaut</span>' : ''}</small></span>
            ${RowMenu.bouton(a.id, 'Actions', 'tr-c-menu')}</div>
          <div class="tr-c-solde"><b class="${a.balance < 0 ? 'rouge' : ''}">${C.money(a.balance, cur)}</b>${sparkCompte(a)}</div>
          <div class="tr-c-pied">${C.seCompte(a) ? piedDeCaisse(a) : `<span>${dernier ? `Relevé pointé jusqu'au ${C.fmtDate(dernier)}` : moves.length ? 'Relevé jamais pointé' : 'Aucun mouvement'}</span>${nAP ? `<span class="tr-c-ap">${pl(nAP, 'mouvement')} à pointer</span>` : moves.length ? `<span class="tr-c-ok">${lfIc('coche', 13, 2.6)} tout pointé</span>` : ''}`}</div>
        </article>`;
      };
      const eff = C.portefeuilleEffets(data, company(), t0);
      const effPage = paginate(eff.effets, s.effets);
      // (1.390.224, essai C) Le suivi d'un effet reçu : en main, remis à la banque, puis encaissé à l'échéance ou revenu
      // impayé. « À remettre » quand l'échéance tombe dans les cinq jours et qu'il est encore en main.
      s.echus = s.echus || { page: 1 };
      const echPage = paginate(eff.echus, s.echus);
      const remises = C.remisesDeBanque(data, company()), remPage = paginate(remises, s.remises), dansLaMain = enMain.cheques;
      const ordres = C.ordresDeVirement(data), ordPage = paginate(ordres, s.ordres);
      const nomCompte = id => ((data.accounts || []).find(a => a.id === id) || {}).name || '';
      const etatEffet = x => x.sens === 'payer' ? '<span class="muted">Chez le fournisseur</span>'
        : x.remisLe ? `<span class="badge b-paid">Remis à la banque</span><div class="small muted">le ${C.fmtDate(x.remisLe)}${nomCompte(x.compte) ? `, ${h(nomCompte(x.compte))}` : ''}</div>`
        : x.echeance <= C.addDays(t0, 5) ? '<span class="badge b-due">À remettre</span><div class="small muted">encore en main</div>'
        : '<span class="muted">En main</span>';
      const jours = d => Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(+t0.slice(0, 4), +t0.slice(5, 7) - 1, +t0.slice(8, 10))) / 864e5);
      const nonPointe = C.round3(pos.accounts.filter(a => !C.seCompte(a)).reduce((x, a) => x + (a.pending || 0), 0));
      $('#t-body').innerHTML = `
        <div class="tr-cartes" id="tr-comptes">${pos.accounts.map(carte).join('')}</div>
        ${/* (1.390.286, essai B n° 103) Le cabinet tient la comptabilité : dix-sept Z posés par lui, et la caisse disait 0,000 sans dire pourquoi. */''}${comptaTenueParCabinet() ? `<p class="small muted mb" id="tr-note-cabinet">Ces soldes comptent ce que tu fais dans SkanFact : tes encaissements, tes règlements, tes comptages du tiroir. Ce que ton cabinet saisit pour toi (tickets Z, relevés de banque) est dans sa comptabilité, que tu lis dans <button type="button" class="btn-lien" id="tr-vers-ecritures">Comptabilité › Livres › Écritures</button>.</p>` : ''}
        ${/* (1.353.0) L'argent reçu ou payé sans compte (un virement noté avant d'avoir un compte bancaire) : compté, nommé, avec le geste. */''}${pos.sansCompte && pos.sansCompte.nombre ? `<div class="bandeau info mb" id="tr-sans-compte"><div class="txt"><b>${C.money(pos.sansCompte.montant, cur)} sans compte</b>
          <span class="small">${pl(pos.sansCompte.nombre, 'règlement')} par virement, chèque ou carte ${pos.sansCompte.nombre > 1 ? 'n\'ont' : 'n\'a'} pas de compte bancaire où se ranger : ${pos.sansCompte.nombre > 1 ? 'ils sont comptés' : 'il est compté'} dans « Disponible », et ${pos.sansCompte.nombre > 1 ? 'iront' : 'ira'} dans ton compte dès qu'il existe.</span></div>
          <button type="button" class="btn btn-sm" id="tr-creer-banque">Créer le compte bancaire…</button></div>` : ''}
        <div class="tr-dispo"><span><b>Disponible</b> <small class="muted">${pl(pos.accounts.length, 'compte')}${Math.abs(nonPointe) > 0.0005 ? ` · dont ${h(moneySigne(nonPointe, cur))} pas encore pointés ${info('tre.pending')}` : ''}</small></span><b class="${pos.total < 0 ? 'rouge' : ''}">${C.money(pos.total, cur)}</b></div>
        ${surveiller.length ? `<div class="tr-surv"><h3>À surveiller</h3><ul>${surveiller.join('')}</ul></div>` : `<p class="tr-calme">${lfIc('coche', 16, 2.4)} Rien d'échu ni chez tes clients ni chez tes fournisseurs.</p>`}
        ${/* (1.390.410 ; docs/tresorerie.md) Ce qui est en main, et ce qui a été déposé ensemble : une ligne par bordereau. */''}${remises.length || dansLaMain.length || enMain.anciens.length ? `<section class="tr-sec tr-effets tr-remises"><h3 class="tr-h">Remises à la banque ${info('tre.remises')}</h3>
          <div class="inline tr-eff-geste">${enLecture('documents') || !(dansLaMain.length || enMain.anciens.length) ? '' : '<button type="button" class="btn btn-sm" id="tr-remettre">Remettre à la banque…</button>'}<span class="small muted" id="tr-en-main">${dansLaMain.length ? `${C.direLesCheques(dansLaMain)} en main : ${h(C.money(C.round3(dansLaMain.reduce((x, c) => x + c.montant, 0)), cur))}` : enMain.anciens.length ? `${pl(enMain.anciens.length, 'chèque')} de plus de deux mois, pas noté${sPl(enMain.anciens.length)} à la banque` : 'Aucun chèque ni aucune traite en main.'}</span></div>
          ${remises.length ? `<div id="tr-rem"><div class="scroll-x"><table class="list compact" id="tr-remises"><thead><tr><th>Remise du</th><th>Sur</th><th>Déposé</th><th class="r">Total</th><th class="col-act"></th></tr></thead><tbody>
            ${remPage.rows.map(r => `<tr class="clickable" data-remise="${h(r.id)}"><td class="nw">${C.fmtDate(r.le)}</td><td>${h(nomCompte(r.compte) || '—')}</td>
              <td>${C.direLesCheques(r.cheques)}${r.impayes ? `<div class="small warn-text">${r.impayes} revenu${sPl(r.impayes)} impayé${sPl(r.impayes)}</div>` : ''}</td>
              <td class="r nw m">${C.money(r.total, cur)}</td><td class="col-act">${RowMenu.bouton(r.id, 'Actions', '')}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(remPage.pg, { noun: 'remise' })}</div>` : ''}</section>` : ''}
        ${/* (1.390.411 ; docs/tresorerie.md) Les fournisseurs payés d'un coup : une ligne par feuille remise à la banque. */''}${ordres.length ? `<section class="tr-sec tr-effets"><h3 class="tr-h">Ordres de virement ${info('tre.ordres')}</h3>
          <div id="tr-ord"><div class="scroll-x"><table class="list compact" id="tr-ordres"><thead><tr><th>Ordre du</th><th>Depuis</th><th>Payé à</th><th class="r">Total</th><th class="col-act"></th></tr></thead><tbody>
            ${ordPage.rows.map(r => `<tr class="clickable" data-ordre="${h(r.id)}"><td class="nw">${C.fmtDate(r.le)}${r.reference ? `<div class="small muted">${h(r.reference)}</div>` : ''}</td><td>${h(nomCompte(r.compte) || '—')}</td>
              <td>${h(r.lignes.slice(0, 2).map(l => l.name).join(', '))}${r.lignes.length > 2 ? ` et ${pl(r.lignes.length - 2, 'autre')}` : ''}${r.change ? '<div class="small warn-text">un règlement a changé depuis</div>' : ''}</td>
              <td class="r nw m">${C.money(r.montant, cur)}</td><td class="col-act">${RowMenu.bouton(r.id, 'Actions', '')}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(ordPage.pg, { noun: 'ordre' })}</div></section>` : ''}
        ${eff.effets.length ? `<section class="tr-sec tr-effets"><h3 class="tr-h">Effets en portefeuille ${info('tre.effets')}</h3>
          <div class="tr-eff-tot">${eff.aRecevoir ? `<span>À encaisser <b class="ok-text">${C.money(eff.aRecevoir, cur)}</b></span>` : ''}${eff.aPayer ? `<span>À payer <b>${C.money(eff.aPayer, cur)}</b></span>` : ''}</div>
          <div id="tr-eff"><div class="scroll-x"><table class="list compact" id="tr-effets"><thead><tr><th>Échéance</th><th>Effet</th><th>Tiers</th><th>Pièce</th><th>Où il en est</th><th class="r">Montant</th><th class="col-act"></th></tr></thead><tbody>
            ${effPage.rows.map(x => `<tr class="clickable" data-go="${h(x.docId ? '#/doc/' + x.docId : '#/achat/' + x.purchaseId)}" data-effet-id="${h(x.id)}"><td class="nw">${C.fmtDate(x.echeance)}<div class="small muted">dans ${pl(jours(x.echeance), 'jour')}</div></td>
              <td>${h(methodLabel(x.type))}${x.numero ? ` <span class="muted">n° ${h(x.numero)}</span>` : ''}${x.recuLe ? `<div class="small muted">${x.sens === 'recevoir' ? 'reçu' : 'remis'} le ${C.fmtDate(x.recuLe)}</div>` : ''}</td>
              <td>${h(x.tiers)}</td><td class="nw">${h(x.piece || '—')}</td>
              <td>${etatEffet(x)}</td>
              <td class="r nw m ${x.sens === 'recevoir' ? 'ok-text' : ''}">${moneySigne(x.sens === 'recevoir' ? x.montant : -x.montant, cur)}</td>
              <td class="col-act">${RowMenu.bouton(x.id, 'Actions', '')}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(effPage.pg, { noun: 'effet' })}</div></section>` : ''}
        ${eff.echus.length ? `<section class="tr-sec tr-effets tr-echus"><h3 class="tr-h">Effets échus ces trente derniers jours ${info('tre.echus')}</h3>
          <p class="small muted">Comptés sur ton compte à leur échéance. Un chèque ou une traite que la banque te rend impayé se dit ici : la facture redevient due.</p>
          <div id="tr-ech"><div class="scroll-x"><table class="list compact" id="tr-echus"><thead><tr><th>Échéance</th><th>Effet</th><th>Client</th><th>Facture</th><th>Où il en est</th><th class="r">Montant</th><th class="col-act"></th></tr></thead><tbody>
            ${echPage.rows.map(x => `<tr class="clickable" data-go="${h('#/doc/' + x.docId)}" data-effet-id="${h(x.id)}"><td class="nw">${C.fmtDate(x.echeance)}</td>
              <td>${h(methodLabel(x.type))}${x.numero ? ` <span class="muted">n° ${h(x.numero)}</span>` : ''}</td>
              <td>${h(x.tiers)}</td><td class="nw">${h(x.piece || '—')}</td>
              <td><span class="badge b-paid">Encaissé</span>${nomCompte(x.compte) ? `<div class="small muted">sur ${h(nomCompte(x.compte))}</div>` : ''}</td>
              <td class="r nw m ok-text">${moneySigne(x.montant, cur)}</td>
              <td class="col-act">${RowMenu.bouton(x.id, 'Actions', '')}</td></tr>`).join('')}
          </tbody></table></div>${pagerBar(echPage.pg, { noun: 'effet' })}</div></section>` : ''}`;
      $$('#tr-comptes [data-compter]').forEach(b => b.onclick = () => { s.account = b.dataset.compter; s.tab = 'rapprochement'; render(true); });
      $$('#tr-comptes [data-acc]').forEach(c => c.onclick = e => { if (e.target.closest('button, a')) return; s.account = c.dataset.acc; s.tab = 'mouvements'; s.moves.page = 1; render(true); });
      if ($('#tr-creer-banque')) $('#tr-creer-banque').onclick = () => accountForm(null, () => render(), modeleCompte());
      if ($('#tr-vers-ecritures')) $('#tr-vers-ecritures').onclick = () => { comptaState.tab = 'ecritures'; navigate('#/compta'); };
      // La banque où l'on verse les espèces d'une caisse : le compte bancaire par défaut, sinon le premier compte bancaire.
      const banqueDeVersement = c => { const b = data.accounts.filter(x => x.id !== c.id && x.kind !== 'caisse'); return b.find(x => x.isDefault) || b[0] || null; };
      bindRowMenus($('#tr-comptes'), id => {
        const a = data.accounts.find(x => x.id === id); if (!a) return [];
        return [
          { icon: 'modifier', label: 'Modifier le compte', run: () => accountForm(a, () => render(true)) },
          { icon: 'loupe', label: 'Voir ses mouvements', run: () => { s.account = a.id; s.tab = 'mouvements'; s.moves.page = 1; render(true); } },
          { icon: 'oui', label: C.seCompte(a) ? 'Compter le tiroir' : 'Le rapprocher de son relevé', run: () => { s.account = a.id; s.tab = 'rapprochement'; render(true); } },
          { sep: true },
          // (1.357.6) Le geste quotidien d'une caisse : verser ses espèces à la banque. Il fallait le trouver dans « Noter un
          // mouvement », choisir la nature, le compte qui reçoit et le mode.
          ...(a.kind === 'caisse' && banqueDeVersement(a) ? [{ icon: 'nouveau', label: 'Verser des espèces à la banque…',
            run: () => movementForm(null, () => render(true), { kind: 'virement', accountId: a.id, versAccountId: banqueDeVersement(a).id, method: 'especes' }) }] : []),
          { icon: 'nouveau', label: 'Noter un mouvement sur ce compte', run: () => movementForm(null, () => render(true), { accountId: a.id }) }];
      }, id => ((data.accounts.find(x => x.id === id)) || {}).name || '');
      if ($('#tr-eff')) {
        bindPager($('#tr-eff'), s.effets, () => draw(), '#tr-eff');
        $$('#tr-effets tr[data-go]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) navigate(tr.dataset.go); });
        bindRowMenus($('#tr-eff'), id => {
          const x = eff.effets.find(y => y.id === id); if (!x) return [];
          const ouvrir = { icon: 'loupe', label: x.sens === 'recevoir' ? 'Ouvrir la facture' : 'Ouvrir l\'achat', run: () => navigate(x.docId ? '#/doc/' + x.docId : '#/achat/' + x.purchaseId) };
          if (x.sens !== 'recevoir') return [ouvrir];
          return [
            { icon: 'oui', label: x.remisLe ? 'Modifier la remise…' : 'Remis à la banque…', hint: x.remisLe ? 'Le jour, le compte, ce qui est déposé avec' : 'Le jour et le compte où tu l\'as déposé', run: () => remiseEnBanque(x.remisLe ? 'corriger' : 'ouvrir', x.remisLe ? x.id : [x.id], () => render(true)) },
            ...(x.remisLe ? [{ icon: 'non', label: 'Il est encore en main', hint: 'Il sort de sa remise ; il reste dû à son échéance', run: () => remiseEnBanque('reprendre', x.id, () => render(true)) }] : []),
            { sep: true }, ouvrir];
        }, id => ((eff.effets.find(y => y.id === id)) || {}).piece || '');
      }
      ['#tr-s-remettre', '#tr-remettre'].forEach(sel => { if ($(sel)) $(sel).onclick = () => remiseEnBanque('ouvrir', aRemettre.map(c => c.id), () => render(true)); });
      if ($('#tr-rem')) {
        bindPager($('#tr-rem'), s.remises, () => draw(), '#tr-rem');
        $$('#tr-remises tr[data-remise]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) remiseEnBanque('bordereau', tr.dataset.remise, () => render(true)); });
        bindRowMenus($('#tr-rem'), id => [
          { icon: 'pdf', label: 'Voir le bordereau', hint: 'À imprimer pour la banque, ou en PDF', run: () => remiseEnBanque('bordereau', id, () => render(true)) },
          ...(enLecture('documents') ? [] : [
            { icon: 'modifier', label: 'Modifier la remise…', hint: 'Le jour, le compte, les chèques', run: () => remiseEnBanque('ouvrir', [], () => render(true), id) },
            { sep: true },
            { icon: 'annuler', label: 'Défaire la remise', hint: 'Ses chèques sont de nouveau en main', run: () => remiseEnBanque('defaire', id, () => render(true)) }]),
        ], id => { const r = remises.find(x => x.id === id); return r ? `remise du ${C.fmtDate(r.le)}` : ''; });
      }
      if ($('#tr-ord')) {
        const redessine = () => render(true);
        bindPager($('#tr-ord'), s.ordres, () => draw(), '#tr-ord');
        $$('#tr-ordres tr[data-ordre]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) payerParVirement('ordre', tr.dataset.ordre, redessine); });
        bindRowMenus($('#tr-ord'), id => [
          { icon: 'pdf', label: 'Voir l\'ordre', hint: 'À imprimer pour la banque, en PDF ou en fichier', run: () => payerParVirement('ordre', id, redessine) },
          ...(enLecture('purchases') ? [] : [{ sep: true }, { icon: 'annuler', label: 'Défaire l\'ordre', hint: 'Ses pièces sont de nouveau à payer', run: () => payerParVirement('defaire', id, redessine) }]),
        ], id => { const r = ordres.find(x => x.id === id); return r ? `ordre du ${C.fmtDate(r.le)}` : ''; });
      }
      if ($('#tr-ech')) {
        bindPager($('#tr-ech'), s.echus, () => draw(), '#tr-ech');
        $$('#tr-echus tr[data-go]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) navigate(tr.dataset.go); });
        bindRowMenus($('#tr-ech'), id => {
          const x = eff.echus.find(y => y.id === id); if (!x) return [];
          const doc = data.documents.find(d => d.id === x.docId), pay = doc && (doc.payments || []).find(p => p.id === x.id);
          return [
            ...(doc && pay ? [{ icon: 'non', label: x.type === 'traite' ? 'L\'effet est revenu impayé…' : 'Le chèque est revenu impayé…', hint: 'La facture redevient due ; le paiement reste dans l\'historique', run: () => rejetForm(doc, pay, () => render(true)) }] : []),
            { sep: true },
            { icon: 'loupe', label: 'Ouvrir la facture', run: () => navigate('#/doc/' + x.docId) }];
        }, id => ((eff.echus.find(y => y.id === id)) || {}).piece || '');
      }
      if ($('#tr-s-rel')) $('#tr-s-rel').onclick = () => navigate('#/relances');
      $$('#t-body [data-decouvert-voir]').forEach(b => b.onclick = () => { s.account = b.dataset.decouvertVoir; s.tab = 'mouvements'; s.moves.page = 1; render(true); });
      $$('#t-body [data-decouvert-vir]').forEach(b => b.onclick = () => {
        const a = pos.accounts.find(x => x.id === b.dataset.decouvertVir), r = a && renfortDe(a);
        if (!a || !r) return;
        movementForm(null, () => render(true), { kind: 'virement', accountId: r.id, versAccountId: a.id, amount: C.round3(Math.min(-a.balance, r.balance)), label: `Virement vers ${a.name}`, method: 'virement' });
      });
      if ($('#tr-s-ach')) $('#tr-s-ach').onclick = () => navigate('#/achats');
      if ($('#tr-s-rep')) $('#tr-s-rep').onclick = () => { s.tab = 'prevision'; render(true); };
      // (1.358.0) Te rembourser : un mouvement « Remboursement de mes avances », prérempli du reste dû ; il part de la banque
      // (modifiable) contre ton compte courant d'associé, et la ligne disparaît quand tout est rendu.
      if ($('#tr-s-avances')) $('#tr-s-avances').onclick = () => movementForm(null, m => {
        toast(`Remboursement noté : ${C.money(m.amount, cur)} rendus le ${C.fmtDate(m.date)}.`);
        render(true);
      }, { kind: 'avances', amount: avancesG.reste, label: 'Remboursement de mes avances', method: 'virement' });
      if ($('#tr-s-paie')) $('#tr-s-paie').onclick = () => navigate('#/paie');
      $$('#t-body [data-noter-rep]').forEach(b => b.onclick = () => noterRepete(dusRepetes[Number(b.dataset.noterRep)]));
      if ($('#tr-s-bul')) $('#tr-s-bul').onclick = () => navigate('#/paie');
      if ($('#tr-s-ctr')) $('#tr-s-ctr').onclick = () => { const l = f.late.contrats || [], b = l.filter(e => e.aEmettre); navigate(b.length < l.length ? '#/contrats' : b.length > 1 ? '#/factures' : `#/doc/${b[0].id}`); };
      $$('#tr-s-fisc, #tr-s-fisc-du').forEach(b => { b.onclick = vers('#/compta', () => { comptaState.tab = 'calendrier'; }); });
    }

    // --- Ce qui arrive
    // L'origine d'une échéance, en mots : une saisie datée d'après aujourd'hui se nomme par ce
    // qu'elle est (10.14.0), sinon « Contrat récurrent » l'aurait rangée parmi les factures à venir.
    const ORIGINE_PREVISION = {
      client: 'Facture client', fournisseur: 'Achat', salaire: 'Bulletin à payer', contrat: 'Contrat récurrent',
      'salaire-prevu': 'Salaire du mois', fiscal: 'Impôt', repete: 'Dépense qui revient',
      'saisi-vente': 'Paiement client saisi', 'saisi-achat': 'Règlement saisi', 'saisi-paie': 'Bulletin payé',
      'saisi-avance': 'Avance sur salaire', 'saisi-libre': 'Mouvement saisi'
    };
    // (1.266.0) Trois façons d'attendre l'argent des clients : à l'échéance que la facture dit ; au délai réel de chaque
    // client (mesuré sur ses factures soldées) ; sans les factures déjà en retard.
    const MODES_TRESO = [['echeance', 'À l\'échéance'], ['habitude', 'Comme ils paient d\'habitude'], ['prudent', 'Sans les retards']];
    // Plusieurs semaines vides de suite se lisent en une ligne : « rien de prévu » répété huit fois ne dit rien de plus.
    const semainesFusionnees = l => l.reduce((out, w) => {
      const p = out[out.length - 1];
      if (!w.n && p && !p.n) { p.au = w.au; p.solde = w.solde; p.fusion = (p.fusion || 1) + 1; } else out.push({ ...w });
      return out;
    }, []);
    const cleDecalage = e => `${e.kind}:${e.id}`;
    // L'échéance après laquelle le solde passe sous le seuil, dans la prévision affichée (son horizon, sa façon d'attendre, son
    // essai) : le détail s'ouvre à sa page, et la ligne porte son geste.
    let allerAuTrou = () => {};
    // Ouvrir ce d'où vient une échéance : sa pièce, son bulletin, son mouvement, la paie, le calendrier fiscal.
    const ouvrirEcheance = e => {
      const src = e.source || '';
      // (17 § 3.3, lot P1b) Une sortie prévue d'un module du bas (un salaire, une avance) : il dit lui-même comment l'ouvrir.
      const sortie = Socle.lire('sorties-prevues').find(s => s.ouvre(e));
      if (sortie) return sortie.ouvrir(e, () => draw());
      if (e.kind === 'fiscal') return vers('#/compta', () => { comptaState.tab = 'calendrier'; })();
      if (e.kind === 'repete') { const m = (data.movements || []).find(x => x.id === e.movementId); if (m) movementForm(m, () => render(true)); return; }
      if (src === 'libre') { const m = (data.movements || []).find(x => x.id === e.id); if (m) movementForm(m, () => render(true)); return; }
      navigate(e.kind === 'client' || src === 'vente' || e.aEmettre ? '#/doc/' + e.id : e.kind === 'fournisseur' || src === 'achat' ? '#/achat/' + e.id : '#/contrat/' + e.id);
    };
    // L'essai « et si je décale ce paiement ? » : une autre date pour une échéance, sans rien enregistrer.
    const decalerEcheance = e => modal(`<h2>Et si je décale cette échéance ?</h2>
      <p class="small muted">${h(e.label)} · ${moneySigne(e.amount, cur)} · prévue le ${C.fmtDate(e.date)}</p>
      <p class="small">C'est un <b>essai</b> : rien n'est enregistré, ni sur la pièce ni chez ${e.amount > 0 ? 'le client' : 'le fournisseur'}. La courbe montre ce que deviendrait ton solde ; « Annuler l'essai » remet tout comme avant. Une date au-delà de l'horizon sort l'échéance de la prévision.</p>
      <form id="dcf" class="grid-2">${dateFieldHtml(lbl('Nouvelle date', 'tre.essai'), 'date', C.addDays(e.date, 15), { obligatoire: true })}</form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Essayer cette date</button></div>`,
    (root, close) => {
      $('#ok', root).onclick = () => {
        const v = formValues($('#dcf', root));
        if (!v.date) return refus($('[name=date]', root), 'Choisis la date à essayer.');
        s.decalages = { ...(s.decalages || {}), [cleDecalage(e)]: v.date };
        s.prevision.page = 1; close(); draw();
        // (1.390.399, Skander) L'essai se lance depuis le bas de la page : on remonte à ce qu'il change, le bandeau et la courbe.
        const b = $('#t-body .tr-essai'); if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' });
      };
    });
    // Le seuil sous lequel la trésorerie alerte : zéro, un minimum de sécurité, ou un découvert autorisé (en négatif).
    const reglerSeuil = () => modal(`<h2>Le seuil d'alerte de ta trésorerie</h2>
      <p class="small muted">SkanFact t'alerte quand la prévision passe sous ce montant : le bandeau rouge, le point d'exclamation dans la barre, l'alerte de l'accueil. Zéro par défaut. Mets ton minimum de sécurité (par exemple 5 000), ou ton découvert autorisé en négatif (par exemple −10 000).</p>
      <form id="sf" class="grid-2">${field(lbl(`Seuil (${h(C.normCurrency(company().currency))})`, 'tre.seuil'), 'seuil', Number(company().tresoSeuil) || 0, 'number', 'step="0.001" class="num"')}</form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
    (root, close) => {
      $('#ok', root).onclick = () => {
        const brut = String(formValues($('#sf', root)).seuil || '0').replace(',', '.');
        const n = Number(brut);
        if (!Number.isFinite(n)) return refus($('[name=seuil]', root), 'Écris un montant en chiffres : 0, 5000 ou -10000.');
        const avant = company().tresoSeuil;
        company().tresoSeuil = C.round3(n);
        save(true); close(); render(true);
        toastUndo(`Seuil d'alerte : ${C.money(n, cur)}`, () => { company().tresoSeuil = avant; save(true); render(true); });
      };
    });
    // (1.266.0) L'horizon et la façon d'attendre les clients en barres segmentées, le seuil réglable ; la courbe suit le
    // CALENDRIER (avec le seuil, les échéances fiscales et un curseur qui lit chaque jour) ; puis les semaines et le détail,
    // chaque échéance avec son menu : l'ouvrir, la décaler pour essayer, noter payée une dépense qui revient.
    function drawForecast() {
      const dec = s.decalages || {};
      const nbDec = Object.keys(dec).length;
      const f = C.cashForecast(data, company(), s.days, t0, optsTreso({ encaissement: s.mode, decalages: dec }));
      const sansEssai = nbDec ? C.cashForecast(data, company(), s.days, t0, optsTreso({ encaissement: s.mode })) : null;
      // (1.390.399, Skander) Ce que l'essai change, dit en une phrase : le trou a disparu, il reste, ou l'essai le crée.
      const verdict = !sansEssai ? '' : f.shortfall ? `<b>Avec cet essai, ton solde passe ${sansEssai.shortfall ? 'encore ' : ''}${sousSeuil} le ${C.fmtDate(f.shortfall.date)}.</b> `
        : sansEssai.shortfall ? `<b>Avec cet essai, ton solde ne passe plus ${sousSeuil}.</b> ` : '';
      const brutes = C.semainesTreso(f);
      const sem = semainesFusionnees(brutes);
      const iTrou = f.shortfall ? f.points.findIndex(p => p.balance < f.seuil - 0.0005) - 1 : -1;   // −1 : aucune, ou déjà sous le seuil aujourd'hui
      const prevPage = paginate(f.events.map((_, i) => i), s.prevision);
      const nbHabitude = f.events.filter(e => e.habitude && !e.late).length;
      const nbRetards = f.late.clients.length;
      const nbEstimes = f.events.filter(e => e.estime).length;
      const noteMode = s.mode === 'prudent' ? ' <b>Sans les retards</b> : les factures clients déjà échues n\'y comptent pas.'
        : s.mode === 'habitude' ? (nbHabitude ? ` <b>Comme ils paient d'habitude</b> : ${pl(nbHabitude, 'facture')} ${nbHabitude > 1 ? 'sont attendues' : 'est attendue'} au délai réel de ${nbHabitude > 1 ? 'leur' : 'son'} client, mesuré sur ses factures payées.` : ' <b>Comme ils paient d\'habitude</b> : aucun client n\'a encore assez de factures payées (deux au moins) pour mesurer son délai ; tout est attendu à l\'échéance.')
          : nbRetards ? ` ${pl(nbRetards, 'facture')} déjà échue${sPl(nbRetards)} y ${nbRetards > 1 ? 'sont attendues' : 'est attendue'} aujourd'hui.` : '';
      $('#t-body').innerHTML = `
        ${nbDec ? `<div class="bandeau ambre tr-essai" role="status">${lfIc('horloge', 18, 2)}<span class="txt"><b>Essai : ${pl(nbDec, 'échéance décalée', 'échéances décalées')}, rien n'est enregistré</b><span>${verdict}Sans l'essai, ton solde descend au plus bas à ${C.money(sansEssai.lowest.balance, cur)} ; avec, à ${C.money(f.lowest.balance, cur)}. Pour le faire vraiment, change la date sur la pièce ou demande-le au tiers.</span></span><button type="button" class="btn btn-sm" id="t-essai-fin">Annuler l'essai</button></div>` : ''}
        <div class="tr-barre">
          <div class="pa-seg filtre" id="t-days" role="tablist" aria-label="Horizon">${[30, 60, 90, 180].map(d => `<button type="button" role="tab" data-days="${d}" aria-selected="${Number(s.days) === d}" class="${Number(s.days) === d ? 'active' : ''}">${d} jours</button>`).join('')}</div>
          <div class="pa-seg filtre" id="t-mode" role="tablist" aria-label="Comment attendre les clients">${MODES_TRESO.map(([k, l]) => `<button type="button" role="tab" data-mode="${k}" aria-selected="${s.mode === k}" class="${s.mode === k ? 'active' : ''}">${l}${k === 'prudent' && nbRetards && s.mode !== 'prudent' ? ` <small>${nbRetards}</small>` : ''}</button>`).join('')}</div>
          ${info('tre.prudent')}
          <button type="button" class="btn btn-sm tr-seuil" id="t-seuil">Seuil : ${h(C.money(f.seuil, cur))}</button>
          <button type="button" class="btn btn-sm" id="exp-prev">${lfIc('exporter', 15)} Exporter</button>
        </div>
        <div class="tr-graphe-t"><span>Aujourd'hui <b>${C.money(f.start, cur)}</b></span><span>Au plus bas <b class="${f.lowest.balance < f.seuil ? 'rouge' : ''}">${C.money(f.lowest.balance, cur)}</b> <small class="muted">le ${C.fmtDate(f.lowest.date)}</small></span><span>Le ${C.fmtDate(f.horizon)} <b class="${f.end < f.seuil ? 'rouge' : ''}">${C.money(f.end, cur)}</b></span>${f.shortfall ? `<span class="rouge-t">${lfIc('alerte', 14, 2.2)} ${f.seuil ? 'sous ton seuil' : 'sous zéro'} le ${C.fmtDate(f.shortfall.date)}</span>` : ''}</div>
        <div class="tr-graphe-w" id="t-courbe">${forecastChart(f)}</div>
        <p class="small muted tr-note">Ce qui a une échéance connue : factures ouvertes, achats à régler, bulletins dus, contrats récurrents, dépenses qui reviennent, et ce qui est déjà saisi pour plus tard.${nbEstimes ? ` <b>Estimé</b> : les salaires des mois sans bulletin et les impôts du mois, calculés sur ce qui est saisi à ce jour.` : ''}${noteMode}</p>
        <h3 class="tr-h">Semaine par semaine</h3>
        <div class="scroll-x"><table class="list compact" id="t-sem"><thead><tr><th>Semaine</th><th class="r">Entre</th><th class="r">Sort</th><th class="r">Solde en fin de semaine</th></tr></thead><tbody>
          ${sem.map(w => `<tr class="${w.solde < f.seuil ? 'row-warn' : ''}${w.n ? '' : ' tr-vide'}"><td class="nw">${C.fmtDate(w.du)}${w.au !== w.du ? ` → ${C.fmtDate(w.au)}` : ''}${w.n ? '' : ` <small class="muted">${w.fusion > 1 ? `${w.fusion} semaines sans rien de prévu` : 'rien de prévu'}</small>`}</td>
            <td class="r nw m">${w.entrees ? `<span class="ok-text">${moneySigne(w.entrees, cur)}</span>` : '<span class="muted">—</span>'}</td>
            <td class="r nw m">${w.sorties ? moneySigne(w.sorties, cur) : '<span class="muted">—</span>'}</td>
            <td class="r nw m"><b class="${w.solde < f.seuil ? 'rouge' : ''}">${C.money(w.solde, cur)}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td><b>${pl(brutes.length, 'semaine')}</b></td><td class="r nw m">${moneySigne(f.inflow, cur)}</td><td class="r nw m">${moneySigne(f.outflow, cur)}</td><td class="r nw m"><b>${C.money(f.end, cur)}</b></td></tr></tfoot></table></div>
        ${f.fiscal.length ? `<h3 class="tr-h">Échéances fiscales sur la période ${info('compta.fiscal')}</h3>
          <ul class="tr-fisc">${f.fiscal.map(x => {
            const e = f.events.find(ev => ev.kind === 'fiscal' && (ev.id === x.filingId || (x.socialId && ev.id === x.socialId)));
            return `<li><b>${C.fmtDate(x.date)}</b><span>${h(x.label)}</span>${e ? `<span class="m">${moneySigne(e.amount, cur)} <small class="mg-pas ambre">estimé</small></span>` : `<span class="muted">${x.rienAVerser ? 'rien à verser, d\'après ce qui est saisi' : 'montant inconnu'}</span>`}</li>`; }).join('')}</ul>
          <p class="small muted tr-note">La déclaration du mois (TVA, retenues sur les achats et sur les salaires) et la CNSS du trimestre sont estimées sur ce qui est saisi à ce jour et comptées dans la courbe ; marquée déposée, une déclaration en sort.${f.depuisUnDepot ? ' La TVA part de la dernière déclaration déposée par ton cabinet : une pièce arrivée depuis sur un mois déjà déclaré n\'y est pas encore comptée.' : ''} Les autres n'ont que leur date : pense à les provisionner. Les montants : À VÉRIFIER\u2060 avec ton comptable.</p>` : ''}
        <h3 class="tr-h">Le détail, dans l'ordre ${info('tre.events')}</h3>
        ${f.events.length ? `<div id="t-prev"><div class="scroll-x"><table class="list compact"><thead><tr><th>Date</th><th>Origine</th><th>Pièce</th><th class="r">Mouvement</th><th class="r">Solde après</th><th class="row-actions-h"></th></tr></thead><tbody>
          ${prevPage.rows.map(i => { const p = f.points[i + 1], e = f.events[i]; return `<tr class="clickable ${p.balance < f.seuil ? 'row-warn' : ''}${i === iTrou ? ' tr-cause' : ''}" data-ev="${i}">
            <td class="nw">${C.fmtDate(p.date)}${e.late ? `<div class="small warn-text">déjà échue${e.occurrence ? ` (le ${C.fmtDate(e.occurrence)})` : ''}</div>` : ''}${e.decale ? '<div class="small"><small class="mg-pas ambre">décalée (essai)</small></div>' : ''}</td>
            <td class="small">${ORIGINE_PREVISION[e.kind === 'saisi' ? 'saisi-' + e.source : e.kind] || 'Contrat récurrent'}${e.estime ? ' <small class="mg-pas ambre">estimé</small>' : ''}${e.habitude && !e.late ? `<div class="small muted">+${pl(e.habitude, 'jour')}, son habitude</div>` : ''}</td>
            <td>${h(e.label)}${i === iTrou ? `<div class="small tr-cause-l"><span class="warn-text">après elle, ton solde passe ${sousSeuil}</span> <button type="button" class="btn btn-sm" data-decaler>Décaler (essai)…</button></div>` : ''}</td>
            <td class="r nw m ${p.delta > 0 ? 'ok-text' : ''}">${moneySigne(p.delta, cur)}</td>
            <td class="r nw m ${p.balance < f.seuil ? 'warn-text' : ''}"><b>${C.money(p.balance, cur)}</b></td>${rowMenuCell(String(i))}</tr>`; }).join('')}
        </tbody></table></div>${pagerBar(prevPage.pg, { noun: 'échéance' })}</div>` : `<div class="mg-vide">${lfIc('echeance', 24, 1.6)}<b>Rien d'attendu sur ${s.days} jours</b><span>Aucune facture ouverte, aucun achat à régler, aucun salaire dû.</span></div>`}`;
      if ($('#tr-voir-trou')) $('#tr-voir-trou').hidden = iTrou < 0;
      allerAuTrou = () => {
        s.prevision.page = prevPage.pg.size ? Math.floor(iTrou / prevPage.pg.size) + 1 : 1; draw();
        const tr = $('#t-prev tr.tr-cause'); if (!tr) return;
        const b = $('[data-decaler]', tr); if (b) b.focus({ preventScroll: true });
        // Au téléphone, les tableaux deviennent des cartes juste après le dessin : on descend une fois la page à sa hauteur.
        requestAnimationFrame(() => requestAnimationFrame(() => tr.scrollIntoView({ block: 'center', behavior: 'smooth' })));
      };
      $$('#t-days [data-days]').forEach(b => b.onclick = () => { s.days = Number(b.dataset.days); s.prevision.page = 1; draw(); });
      $$('#t-mode [data-mode]').forEach(b => b.onclick = () => { s.mode = b.dataset.mode; s.prevision.page = 1; draw(); });
      $('#t-seuil').onclick = reglerSeuil;
      // (1.298.0) La prévision s'exporte telle qu'elle est lue (horizon, façon d'attendre les clients, essai compris) : c'est
      // le tableau qu'on montre à son banquier pour négocier un trou avant qu'il arrive.
      $('#exp-prev').onclick = async () => {
        if (!f.events.length) return toast('Rien d\'attendu sur la période : rien à exporter.', true);
        const lignes = f.events.map((e, i) => ({ date: f.points[i + 1].date, origine: ORIGINE_PREVISION[e.kind === 'saisi' ? 'saisi-' + e.source : e.kind] || 'Contrat récurrent',
          piece: e.label, montant: f.points[i + 1].delta, solde: f.points[i + 1].balance,
          note: [e.late ? `déjà échue${e.occurrence ? ` le ${C.fmtDate(e.occurrence)}` : ''}` : '', e.estime ? 'estimé' : '', e.decale ? 'décalée (essai)' : ''].filter(Boolean).join(', ') }));
        const nom = `prevision-${C.today()}-${s.days}j.csv`;
        const f2 = await bridge.saveText(nom, C.toCsv(lignes, [{ key: 'date', label: 'Date', type: 'date' }, { key: 'origine', label: 'Origine' }, { key: 'piece', label: 'Pièce' },
          { key: 'montant', label: 'Mouvement', type: 'money' }, { key: 'solde', label: 'Solde après', type: 'money' }, { key: 'note', label: 'Note' }]));
        if (f2) toast('Exporté : ' + f2.split(/[\\/]/).pop());
      };
      if ($('#t-essai-fin')) $('#t-essai-fin').onclick = () => { s.decalages = {}; s.prevision.page = 1; draw(); };
      brancherCourbe($('#t-courbe'), f);
      if ($('#t-prev')) {
        bindPager($('#t-prev'), s.prevision, () => draw(), '#t-prev');
        $$('#t-prev tr[data-ev]').forEach(tr => tr.onclick = ev => { if (ev.target.closest('button, a')) return; ouvrirEcheance(f.events[Number(tr.dataset.ev)]); });
        if ($('#t-prev [data-decaler]')) $('#t-prev [data-decaler]').onclick = () => decalerEcheance(f.events[iTrou]);
        bindRowMenus($('#t-prev'), id => {
          const e = f.events[Number(id)]; if (!e) return [];
          const ouvrir = e.kind === 'salaire-prevu' ? 'Voir la paie' : e.kind === 'fiscal' ? 'Voir le calendrier fiscal' : e.kind === 'repete' ? 'Ouvrir le mouvement d\'origine' : e.kind === 'salaire' || e.source === 'paie' ? 'Ouvrir le bulletin' : e.aEmettre ? 'Ouvrir le brouillon' : e.kind === 'contrat' ? 'Ouvrir le contrat' : 'Ouvrir la pièce';
          const src = e.kind === 'repete' ? (data.movements || []).find(x => x.id === e.movementId) : null;
          return [
            { icon: 'loupe', label: ouvrir, run: () => ouvrirEcheance(e) },
            src ? { icon: 'argent', label: 'Noter comme payé', run: () => noterRepete(e) } : null,
            { sep: true },
            { icon: 'modifier', label: 'Décaler (essai)…', run: () => decalerEcheance(e) },
            e.decale ? { icon: 'restaurer', label: 'Remettre à sa date', run: () => { const d = { ...(s.decalages || {}) }; delete d[cleDecalage(e)]; s.decalages = d; draw(); } } : null];
        }, id => ((f.events[Number(id)]) || {}).label || '');
      }
    }

    // --- Mouvements
    // (1.266.0) La barre des listes : une recherche (libellé, tiers, référence), le compte, l'année, et « Entrées »,
    // « Sorties » en pastilles comptées ; les trois tuiles deviennent le pied du tableau, sur ce qui est affiché. Sur UN
    // compte, dans l'ordre des dates et sans filtre, chaque ligne dit le solde après elle ; les mois se séparent.
    function drawMoves() {
      const accSolde = s.account ? data.accounts.find(a => a.id === s.account) : data.accounts.length === 1 ? data.accounts[0] : null;
      const soldeOk = !!accSolde && !s.q && !s.sens && !s.sansPj && (!s.moves.sort || s.moves.sort.key === 'date');
      // Le solde après chaque mouvement, lu sur les mêmes mouvements que le solde du compte : le départ à sa date, puis
      // chaque mouvement dans l'ordre (`accountBalance` fait la même somme).
      const soldeApres = new Map();
      if (soldeOk) {
        let b = Number(accSolde.opening) || 0;
        C.cashMovements(data, company(), { from: accSolde.openingDate || '', to: '9999-12-31' }, accSolde.id).forEach(m => { b = C.round3(b + m.amount); soldeApres.set(m.id, b); });
      }
      // (1.357.7, bout en bout 16) Un mouvement daté avant le solde de départ de son compte y est déjà compris : le solde ne le
      // compte pas, le pied non plus (il annonçait + 18 000 DT de variation pour un prêt que le solde de la BIAT portait déjà),
      // et la ligne le dit.
      const avantDepart = m => C.compteAvantDepart(data, m.accountId, m.method, m.date);
      const cols = [
        { key: 'date', label: 'Date', cls: 'nw', asc: true, val: m => m.date || '', get: m => C.fmtDate(m.date) },
        // Le 📎 d'une ligne DÉDUITE est celui de la pièce d'où elle vient (10.14.1, S-04) : le règlement
        // d'un achat montre le justificatif de l'achat, un mouvement libre le sien.
        { key: 'label', label: 'Libellé', asc: true, val: m => (m.label || '').toLowerCase(), get: m => { const av = avantDepart(m); const src = m.source === 'libre' ? (data.movements || []).find(x => x.id === m.movementId) : null; const int = C.interetsDeLEcheance(src); return `<span class="tr-lib">${h(m.label)}</span>${marqueJustif(C.justificatifsDe(data, m))}${m.party ? `<div class="small muted">${h(m.party)}</div>` : ''}${int ? `<div class="small muted">dont ${h(C.money(int, cur))} d'intérêts</div>` : ''}${av ? `<div class="small muted" title="Daté avant le solde de départ de ce compte (${h(C.fmtDate(av.openingDate))}) : ce solde le comprend déjà. Ni le solde ni le pied du tableau ne le comptent une seconde fois.">Déjà dans le solde de départ du ${h(C.fmtDate(av.openingDate))}</div>` : ''}`; } },
        { key: 'account', label: 'Compte', asc: true, val: m => m.accountId, get: m => h(((data.accounts.find(a => a.id === m.accountId)) || {}).name || '—') },
        { key: 'method', label: 'Mode', asc: true, val: m => m.method || '', get: m => h(methodLabel(m.method)) },
        { key: 'reference', label: 'Référence', asc: true, val: m => (m.reference || '').toLowerCase(), get: m => h(m.reference || '') || '<span class="muted">—</span>' },
        { key: 'amount', label: 'Montant', r: true, val: m => m.amount, get: m => `<span class="${avantDepart(m) ? 'muted' : m.amount > 0 ? 'ok-text' : ''}">${moneySigne(m.amount, cur)}</span>` },
        ...(soldeOk ? [{ key: 'solde', label: 'Solde après', r: true, get: m => (soldeApres.has(m.id) ? `<span class="${soldeApres.get(m.id) < 0 ? 'rouge' : ''}">${C.money(soldeApres.get(m.id), cur)}</span>` : '<span class="muted">—</span>') }] : [])
      ].filter(c => !(c.key === 'account' && s.account));   // un compte choisi : la colonne « Compte » répéterait son nom
      // L'année se choisit. Elle était figée sur l'année en cours, sans le moindre moyen de
      // remonter : le 3 janvier, la page de trésorerie devenait vide et l'année écoulée
      // inatteignable — alors que c'est exactement le moment où on la regarde.
      const annees = Array.from(new Set(C.cashMovements(data, company(), { from: '', to: '9999-12-31' }, null)
        .map(m => (m.date || '').slice(0, 4)).filter(Boolean).concat([C.today().slice(0, 4)]))).sort().reverse();
      if (!annees.includes(s.year)) s.year = annees[0];
      const period = { from: `${s.year}-01-01`, to: `${s.year}-12-31` };
      const duCompte = C.cashMovements(data, company(), period, s.account || null);
      const cherche = duCompte.filter(m => !s.q || C.correspondRecherche([m.label, m.party, m.reference, methodLabel(m.method)].join(' '), s.q));
      // Tous comptes confondus, un virement entre deux comptes de l'entreprise n'est ni une entrée ni
      // une sortie : l'argent change de poche (10.14.0). Il ne compte que sur UN compte choisi.
      const interne = m => !s.account && m.virement;
      const nbE = cherche.filter(m => m.amount > 0 && !interne(m)).length, nbS = cherche.filter(m => m.amount < 0 && !interne(m)).length;
      // (1.298.0) Un mouvement libre (un loyer, un impôt, des frais) n'a que son fichier pour se prouver : c'est lui que le
      // comptable demande à la fin du mois. Ceux qui n'en ont pas se retrouvent d'un geste.
      // (1.387.44, issue 16, constat 16) Un virement entre tes comptes n'a pas de justificatif à fournir : l'argent change de poche.
      const sansPj = m => m.source === 'libre' && !m.virement && !C.justificatifsDe(data, m).length;
      const nbSansPj = cherche.filter(sansPj).length;
      if (!nbSansPj) s.sansPj = false;
      // (1.387.44, issue 16, constat 24) « Tout 98 » pour « Entrées 25 » et « Sorties 71 » : les deux lignes d'un virement entre
      // tes comptes ne sont ni l'un ni l'autre. Elles ont leur filtre, et les comptes tombent juste.
      const nbV = cherche.filter(interne).length;
      if (s.sens === 'virements' && !nbV) s.sens = '';
      const all = cherche.filter(m => (!s.sens || (s.sens === 'virements' ? interne(m) : (s.sens === 'entrees' ? m.amount > 0 : m.amount < 0) && !interne(m))) && (!s.sansPj || sansPj(m)));
      const rows = applySort(all.slice().reverse(), cols, s.moves.sort);
      const pg = paginate(rows, s.moves);
      const compte = m => !interne(m) && !avantDepart(m);
      const entrees = C.round3(all.filter(m => m.amount > 0 && compte(m)).reduce((x, m) => x + m.amount, 0));
      const sorties = C.round3(all.filter(m => m.amount < 0 && compte(m)).reduce((x, m) => x + m.amount, 0));
      const nbAvant = all.filter(m => !interne(m) && avantDepart(m)).length;
      const nbInternes = s.account ? 0 : all.filter(m => m.virement && !m.arrivee).length;
      const filtre = !!(s.q || s.sens || s.sansPj);
      const parDate = !s.moves.sort || s.moves.sort.key === 'date';
      $('#t-body').innerHTML = `
        <div class="tr-barre">
          <label class="cherche tr-q">${lfIc('recherche', 16)}<input type="search" id="t-q" autocomplete="off" placeholder="Rechercher : libellé, tiers, référence…" value="${h(s.q)}" aria-label="Rechercher un mouvement"></label>
          <label class="sel"><select id="t-acc" aria-label="Compte"><option value="">Tous les comptes</option>${data.accounts.map(a => `<option value="${a.id}" ${s.account === a.id ? 'selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
          <label class="sel"><select id="t-year" aria-label="Année">${annees.map(y => `<option ${y === s.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
          <div class="pa-seg filtre tr-sens" role="tablist" aria-label="Sens">${[['', 'Tout', cherche.length], ['entrees', 'Entrées', nbE], ['sorties', 'Sorties', nbS], ...(nbV ? [['virements', 'Entre mes comptes', nbV]] : [])].map(([k, l, n]) => `<button type="button" role="tab" data-sens="${k}" aria-selected="${s.sens === k}" class="${s.sens === k ? 'active' : ''}">${l} <small>${n}</small></button>`).join('')}</div>
          ${nbSansPj ? `<div class="pa-seg filtre" role="group" aria-label="Justificatifs"><button type="button" class="${s.sansPj ? 'active' : ''}" id="t-sans-pj" aria-pressed="${!!s.sansPj}" title="Les mouvements saisis ici (loyer, impôts, frais) qui n'ont pas encore leur justificatif">Sans justificatif <small>${nbSansPj}</small></button></div>` : ''}
          <button class="btn btn-sm" id="exp-moves">${lfIc('exporter', 15)} Exporter</button>
        </div>
        ${rows.length ? `<div id="m-wrap"><div class="scroll-x"><table class="list sortable" id="t-moves"><thead>${sortHead(cols, s.moves.sort)}</thead><tbody>
          ${pg.rows.map((m, k) => { const cible = m.source === 'libre' ? '' : m.docId ? '#/doc/' + m.docId : m.purchaseId ? '#/achat/' + m.purchaseId : m.venteAvantId ? '#/client/' + m.clientId : m.payslipId || m.advanceId || m.socialId ? '#/paie' : m.saisieId ? `#/salarie/${encodeURIComponent(m.employeeId)}` : '';
            const mois = (m.date || '').slice(0, 7), avant = k ? (pg.rows[k - 1].date || '').slice(0, 7) : '';
            const sep = parDate && mois && mois !== avant ? `<tr class="tr-mois"><td colspan="${cols.length}">${h(enTete(C.MONTHS_FR[Number(mois.slice(5, 7)) - 1] || ''))} ${h(mois.slice(0, 4))}</td></tr>` : '';
            return `${sep}<tr class="${m.source === 'libre' || cible ? 'clickable' : ''}" data-mv="${m.source === 'libre' ? h(m.movementId) : ''}" data-go="${h(cible)}">
            ${cols.map(c => `<td class="${c.r ? 'r nw m' : ''}${c.cls ? ' ' + c.cls : ''}">${c.get(m)}</td>`).join('')}</tr>`; }).join('')}
        </tbody><tfoot><tr><td colspan="3"><b>${pl(all.length, 'mouvement')}</b> <small class="muted">en ${h(s.year)}${nbInternes ? ` · hors ${pl(nbInternes, 'virement')} entre tes comptes` : ''}${nbAvant ? ` · hors ${pl(nbAvant, 'mouvement')} déjà compris dans ${nbAvant > 1 ? 'les soldes' : 'le solde'} de départ` : ''}</small></td>
          <td colspan="${cols.length - 3}" class="r nw m"><span class="tr-pied"><span>Entrées <b class="ok-text">${moneySigne(entrees, cur)}</b></span><span>Sorties <b>${moneySigne(sorties, cur)}</b></span><span>Variation <b class="${entrees + sorties < 0 ? 'rouge' : ''}">${moneySigne(C.round3(entrees + sorties), cur)}</b></span></span></td></tr></tfoot></table></div>${pagerBar(pg.pg, { noun: 'mouvement' })}</div>`
          : `<div class="mg-vide">${lfIc(filtre ? 'recherche' : 'carte', 24, 1.6)}<b>${filtre ? 'Aucun mouvement ne correspond' : `Aucun mouvement en ${h(s.year)}`}</b><span>${filtre ? (s.q ? `Rien pour « ${h(s.q)} »` : 'Rien dans ce sens') + ` en ${h(s.year)}.` : 'Les paiements des factures, les règlements des achats et les mouvements saisis arrivent ici tout seuls.'}</span>${filtre ? '<button type="button" class="btn" id="t-tout">Tout revoir</button>' : ''}</div>`}
        <p class="small muted tr-note">Une ligne s'ouvre sur la pièce d'où elle vient : le compte et le mode de règlement se corrigent là-bas. Les mouvements libres (impôts, apports, frais bancaires) se modifient ici même, et leur justificatif s'y joint.</p>`;
      $('#t-q').oninput = e => { s.q = e.target.value; s.moves.page = 1; sansPerdreLaFrappe(e.target, () => draw()); };
      $('#t-acc').onchange = e => { s.account = e.target.value; s.moves.page = 1; draw(); };
      $('#t-year').onchange = e => { s.year = e.target.value; s.moves.page = 1; draw(); };
      $$('#t-body [data-sens]').forEach(b => b.onclick = () => { s.sens = b.dataset.sens; s.moves.page = 1; draw(); });
      if ($('#t-tout')) $('#t-tout').onclick = () => { s.q = ''; s.sens = ''; s.sansPj = false; s.moves.page = 1; draw(); };
      if ($('#t-sans-pj')) $('#t-sans-pj').onclick = () => { s.sansPj = !s.sansPj; s.moves.page = 1; draw(); };
      // Un mouvement déduit d'un paiement ne se modifie pas ici — mais il DOIT mener à sa pièce :
      // la phrase juste en dessous disait d'aller la corriger, sans offrir d'y aller.
      $$('#t-body tr[data-mv], #t-body tr[data-go]').forEach(tr => {
        if (tr.dataset.mv) tr.onclick = () => movementForm(data.movements.find(m => m.id === tr.dataset.mv), () => render(true));
        else if (tr.dataset.go) tr.onclick = () => navigate(tr.dataset.go);
      });
      const wrap = $('#m-wrap');
      // `bindSort` passe la colonne cliquée à son rappel : `() => draw()` la jetait, et les six
      // en-têtes affichaient leur « ⇅ » sans jamais rien trier. Un tri qui ne trie pas ne se voit
      // pas — on croit que la liste était déjà dans cet ordre.
      if (wrap) {
        bindSort(wrap, key => { s.moves.sort = toggleSort(s.moves.sort, key, cols); s.moves.page = 1; draw(); });
        bindPager(wrap, s.moves, () => draw(), '#m-wrap');
      }
      $('#exp-moves').onclick = async () => {
        if (!all.length) return toast('Rien à exporter.', true);
        const cs = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'label', label: 'Libellé' }, { key: 'party', label: 'Tiers' },
          { label: 'Compte', get: m => ((data.accounts.find(a => a.id === m.accountId)) || {}).name || '' },
          { key: 'method', label: 'Mode' }, { key: 'reference', label: 'Référence' }, { key: 'amount', label: 'Montant', type: 'money' }];
        const f2 = await bridge.saveText(`mouvements-${s.year}.csv`, C.toCsv(all, cs));
        if (f2) toast('Exporté : ' + f2.split(/[\\/]/).pop());
      };
    }

    // --- Rapprochement
    // Ce que le solde recopié dit face à SkanFact : UNE phrase, pour le premier dessin et pour la frappe.
    const verdictReleve = gap => gap == null ? '<span class="small muted">Saisis le solde de ton relevé pour voir l\'écart.</span>'
      : Math.abs(gap) < 0.0005 ? '<span class="ok-text"><strong>Ça tombe juste.</strong> Ton relevé et SkanFact disent la même chose.</span>'
      : `<span class="warn-text"><strong>Écart de ${C.money(Math.abs(gap), cur)}.</strong> ${gap > 0 ? 'SkanFact compte plus que ta banque' : 'ta banque compte plus que SkanFact'} : il manque une pièce quelque part.</span>`;

    // (1.357.6) La liste des comptes : une banque dit ce qui reste à pointer, une caisse est un tiroir qui se compte.
    const optionsComptes = (accId, nIci) => data.accounts.map(a => {
      const fin = C.seCompte(a) ? ' · tiroir à compter' : (() => { const n = a.id === accId && nIci != null ? nIci : C.reconciliation(data, company(), a.id, C.today()).moves.filter(m => !m.reconciled).length; return n ? ` · ${n} à pointer` : ' · tout pointé'; })();
      return `<option value="${a.id}" ${accId === a.id ? 'selected' : ''}>${h(a.name)}${fin}</option>`;
    }).join('');
    // (1.357.6, bout en bout 15) Une CAISSE se compte : ce que le tiroir contient face à ce que SkanFact garde pour elle. Elle
    // n'a pas de relevé, et rien n'y est « en cours de traitement à la banque » : la page lui demandait de recopier « le solde
    // réel de ton relevé » et de cocher des tickets. UNE phrase pour le premier dessin et pour la frappe (`verdictTiroir`).
    const verdictTiroir = ecart => ecart == null ? '<span class="small muted">Compte les billets et les pièces, et tape le total : SkanFact dit tout de suite s\'il manque quelque chose.</span>'
      : Math.abs(ecart) < 0.0005 ? '<span class="ok-text"><strong>Ça tombe juste.</strong> Le tiroir et SkanFact disent la même chose.</span>'
      : `<span class="warn-text"><strong>${ecart < 0 ? `Il manque ${C.money(-ecart, cur)} dans le tiroir.` : `Il y a ${C.money(ecart, cur)} de trop dans le tiroir.`}</strong> Un paiement noté ailleurs ? Sinon, note l'écart.</span>`;
    function drawComptage(acc) {
      const accId = acc.id;
      const b = C.accountBalance(data, company(), accId, C.today());
      const compte = acc.statementBalance !== '' && acc.statementBalance != null && isFinite(Number(acc.statementBalance)) ? C.round3(Number(acc.statementBalance)) : null;
      const duJour = compte != null && acc.statementDate === C.today();
      const ecart = duJour ? C.round3(compte - b.balance) : null;
      $('#t-body').innerHTML = `
        <div class="tr-barre">
          <label class="sel"><select id="t-acc2" aria-label="Compte à rapprocher ou à compter">${optionsComptes(accId)}</select></label>
        </div>
        <section class="tr-sec"><h3 class="tr-h">Ton tiroir face à SkanFact ${info('tre.tiroir')}</h3>
          <div class="tr-reco" id="t-reco">
            <div><span>Au départ</span><b>${C.money(b.opening, cur)}</b><small>au ${C.fmtDate(acc.openingDate || '')} · <button type="button" class="btn-lien" id="t-depart">corriger</button></small></div>
            <span class="tr-op" aria-hidden="true">+</span>
            <div><span>Entrées et sorties</span><b>${moneySigne(b.movements, cur)}</b><small>${pl(b.count, 'mouvement')}</small></div>
            <span class="tr-op" aria-hidden="true">=</span>
            <div class="fort"><span>Devrait être dans le tiroir</span><b>${C.money(b.balance, cur)}</b><small>aujourd'hui, tout compris</small></div>
          </div>
          <div class="tr-stmt">
            <label class="field">${lbl(`Ce que tu as compté (${h(C.normCurrency(company().currency))})`, 'tre.comptage')}<input type="text" inputmode="decimal" data-montant autocomplete="off" id="t-compte" value="${duJour ? h(frChiffre(compte)) : ''}" class="num montant" placeholder="Total compté"></label>
            <span id="t-compte-verdict">${verdictTiroir(ecart)}</span>
          </div>
          <div class="inline mt" id="tiroir-ecart"${ecart != null && Math.abs(ecart) >= 0.0005 ? '' : ' hidden'}><button class="btn" id="t-noter-ecart">Noter l'écart dans la caisse</button></div>
          <p class="small muted mt">${compte != null && !duJour && acc.statementDate ? `Dernier comptage le ${C.fmtDate(acc.statementDate)} : ${h(C.money(compte, cur))}. ` : ''}${!pageCachee('caisse') && C.moduleOn(data, 'caisse') && C.comptesDeCaisse(data).especes === accId ? 'La caisse du comptoir se compte aussi à chaque fermeture : le Z dit l\'écart et le note tout seul.' : 'Les espèces versées à la banque se notent par « Verser des espèces à la banque… », dans le menu de la caisse.'}</p>
        </section>`;
      $('#t-acc2').onchange = e => { s.account = e.target.value; s.pending.page = 1; s.pointes.page = 1; draw(); };
      $('#t-depart').onclick = () => accountForm(acc, () => render(true), null, { focus: 'opening' });
      const ecartTape = el => { const v = el.value.trim(); return v === '' || !chiffreLisible(el) ? null : C.round3(lireMontant(v) - b.balance); };
      $('#t-compte').oninput = e => { const x = ecartTape(e.target); $('#t-compte-verdict').innerHTML = verdictTiroir(x); $('#tiroir-ecart').hidden = x == null || Math.abs(x) < 0.0005; };
      $('#t-compte').onchange = e => {
        const v = e.target.value.trim() === '' || !chiffreLisible(e.target) ? '' : lireMontant(e.target.value);
        acc.statementBalance = v; if (v === '') delete acc.statementDate; else acc.statementDate = C.today();
        // Enregistré SANS redessiner : quitter la case pour cliquer « Noter l'écart » la redessinait, et le clic tombait dans
        // le vide (vu à la souris). Le verdict suit déjà la frappe ; la carte de la caisse suit au prochain dessin.
        save(true);
      };
      // L'écart noté est un mouvement du jour, de la caisse : un manque contre le 658, un excédent contre le 758 — le même que
      // celui du Z (serveur/caisse/routes.ts), À VÉRIFIER avec un comptable. Il se répare : « Annuler » le retire.
      $('#t-noter-ecart').onclick = () => {
        const x = ecartTape($('#t-compte'));
        if (x == null || Math.abs(x) < 0.0005) return;
        if (closedBlock(C.today(), 'Cet écart')) return;
        const manque = x < 0;
        const m = { id: C.uid(), date: C.today(), kind: manque ? 'autre-sortie' : 'autre-entree', amount: Math.abs(x), accountId: accId, compte: manque ? '658' : '758', method: 'especes', reference: 'Comptage', label: manque ? 'Écart de caisse au comptage : manque dans le tiroir' : 'Écart de caisse au comptage : excédent dans le tiroir' };
        data.movements = data.movements || [];
        data.movements.push(m);
        acc.statementBalance = lireMontant($('#t-compte').value); acc.statementDate = C.today();
        save(true); render(true);
        toastUndo(`${manque ? 'Manque' : 'Excédent'} de ${C.money(Math.abs(x), cur)} noté dans la caisse`, () => { data.movements = data.movements.filter(y => y.id !== m.id); save(true); render(true); });
      };
    }

    function drawReco() {
      const accId = s.account || C.compteAEcrire(data, '', 'virement') || data.accounts[0].id;
      // (1.357.6) Une caisse se compte : son écran est celui du tiroir.
      { const accC = data.accounts.find(a => a.id === accId); if (C.seCompte(accC)) return drawComptage(accC); }
      const r = C.reconciliation(data, company(), accId, C.today());
      const pending = r.moves.filter(m => !m.reconciled).slice().reverse();
      // Ce qui est déjà pointé se relit et se dépointe. Avant la 7.17.0, cocher faisait disparaître
      // la ligne à l'instant même : un clic à côté était définitif, et rien nulle part ne montrait
      // ce qui avait été pointé. Or pointer par erreur fausse l'écart avec le relevé — c'est-à-dire
      // exactement le chiffre pour lequel on est venu sur cette page.
      const pointes = r.moves.filter(m => m.reconciled).slice().reverse();
      const pendPage = paginate(pending, s.pending), pointPage = paginate(pointes, s.pointes);
      const ligne = m => `<tr><td><input type="checkbox" data-rec="${h(m.id)}" data-src="${h(m.source)}" ${m.reconciled ? 'checked' : ''}></td>
              <td class="nw">${C.fmtDate(m.date)}</td><td>${h(m.label)}<div class="small muted">${h(m.party || '')}</div></td>
              <td class="small">${h(m.reference || '')}</td>
              <td class="r nw ${m.amount > 0 ? 'ok-text' : ''}">${moneySigne(m.amount, cur)}</td></tr>`;
      $('#t-body').innerHTML = `
        <div class="tr-barre">
          <label class="sel"><select id="t-acc2" aria-label="Compte à rapprocher ou à compter">${optionsComptes(accId, pending.length)}</select></label>
          ${info('tre.reco')}
          <button type="button" class="btn btn-sm tr-import" id="t-import">${lfIc('depot', 15)} Importer le relevé</button>
        </div>
        ${(bqC => bqC ? `<p class="small cpt-cab" id="tr-rappro-cabinet">${lfIc('coche', 15, 2.4)}<span>Ton cabinet rapproche aussi ta banque : relevés jusqu'au ${h(C.fmtDate(bqC.au))}, ${h(pl(bqC.rapprochees, 'ligne'))} rapprochée${bqC.rapprochees > 1 ? 's' : ''} sur ${h(String(bqC.lignes))}. Ce pointage-ci est le tien, à part du sien : tu n'as pas à le refaire pour lui.</span></p>` : '')(banqueDuCabinet(redessinerTreso))}
        <section class="tr-sec"><h3 class="tr-h">Ton relevé face à SkanFact ${info('tre.gap')}</h3>
          <div class="tr-reco" id="t-reco">
            <div><span>Solde de départ</span><b>${C.money(r.opening, cur)}</b><small>au ${C.fmtDate(r.openingDate || (data.accounts.find(a => a.id === accId) || {}).openingDate || '')} · <button type="button" class="btn-lien" id="t-depart">corriger</button></small></div>
            <span class="tr-op" aria-hidden="true">+</span>
            <div><span>Mouvements pointés</span><b>${moneySigne(C.round3(r.pointed - r.opening), cur)}</b><small>${pl(pointes.length, 'mouvement')}</small></div>
            <span class="tr-op" aria-hidden="true">=</span>
            <div class="fort"><span>Devrait figurer sur ton relevé</span><b>${C.money(r.pointed, cur)}</b><small>si tout est pointé jusqu'à sa date</small></div>
          </div>
          <div class="tr-stmt">
            <label class="field">${lbl(`Solde réel de ton relevé (${h(C.normCurrency(company().currency))})`, 'tre.stmt')}<input type="text" inputmode="decimal" data-montant autocomplete="off" data-signe id="stmt" value="${r.statement == null ? '' : h(frChiffre(r.statement))}" class="num montant" placeholder="Recopie-le ici"></label>
            <span id="stmt-verdict">${verdictReleve(r.gap)}</span>
          </div>
        </section>
        <section class="tr-sec"><h3 class="tr-h">État de rapprochement ${info('tre.etat')}</h3>
          ${(() => { const et = C.etatRapprochement(data, company(), accId, C.today()); return et.statement == null
            ? '<p class="small muted">Saisis le solde de ton relevé ci-dessus : l\'état de rapprochement se remplit tout seul.</p>'
            : `<div class="scroll-x"><table class="list compact" id="t-etat"><tbody>
                <tr><td>Solde du relevé bancaire</td><td class="r nw">${C.money(et.statement, cur)}</td></tr>
                <tr><td>+ Encaissements enregistrés, pas encore crédités par la banque (${pl(et.entrees.length, 'mouvement')})</td><td class="r nw">${C.money(et.totalEntrees, cur)}</td></tr>
                <tr><td>− Paiements enregistrés, pas encore débités par la banque (${pl(et.sorties.length, 'mouvement')})</td><td class="r nw">${C.money(et.totalSorties, cur)}</td></tr>
                <tr class="total-row"><td>= Solde que SkanFact devrait porter</td><td class="r nw"><strong>${C.money(et.theorique, cur)}</strong></td></tr>
                <tr><td>Solde de SkanFact</td><td class="r nw">${C.money(et.balance, cur)}</td></tr>
                <tr class="${Math.abs(et.ecart) < 0.0005 ? 'ok' : 'due'}"><td><strong>Écart</strong></td><td class="r nw"><strong id="t-ecart">${C.money(et.ecart, cur)}</strong></td></tr>
              </tbody></table></div>
              <p class="small muted mt">${Math.abs(et.ecart) < 0.0005 ? 'Aucun écart : chaque mouvement de la banque est dans SkanFact, et réciproquement. C\'est l\'état que ton comptable joint au dossier.' : 'Un écart est une pièce qui manque d\'un côté : un prélèvement non saisi, un chèque compté deux fois, un montant mal recopié. Pointe les mouvements ci-dessous jusqu\'à ce qu\'il tombe à zéro.'}</p>
              <div class="inline mt"><button class="btn" id="t-etat-csv">Exporter l'état</button>${peutEcrireAuCabinet() ? `<button class="btn" id="t-etat-compta">${lfIc('message', 15)} ${Math.abs(et.ecart) < 0.0005 ? 'Envoyer l\'état à mon comptable' : 'Demander à mon comptable'}</button>` : ''}</div>`; })()}
        </section>
        <section class="tr-sec"><h3 class="tr-h">Pas encore pointés — ${pl(pending.length, 'mouvement')} ${info('tre.pending')}</h3>
          <p class="small muted mb">Coche ce que tu retrouves sur ton relevé. Ce qui reste décoché est soit en cours de traitement à la banque, soit une erreur de saisie.</p>
          ${pending.length ? `<div id="t-pend"><table class="list compact"><thead><tr><th style="width:46px"></th><th>Date</th><th>Libellé</th><th>Référence</th><th class="r">Montant</th></tr></thead><tbody>
            ${pendPage.rows.map(ligne).join('')}
          </tbody><tfoot><tr><td colspan="4"><strong>Total non pointé</strong></td><td class="r"><strong>${C.money(r.pendingAmount, cur)}</strong></td></tr></tfoot></table>${pagerBar(pendPage.pg, { noun: 'mouvement' })}</div>`
            : '<div class="empty">Tout est pointé. Ton relevé et SkanFact sont alignés.</div>'}
        </section>
        ${pointes.length ? `<section class="tr-sec"><h3 class="tr-h"><button class="btn btn-ghost btn-sm" id="t-vus">${s.showPointed ? '▾' : '▸'}</button> Déjà pointés — ${pl(pointes.length, 'mouvement')}</h3>
          <p class="small muted mb">Décoche si tu t'es trompé : le mouvement revient dans la liste du dessus et le solde pointé se recalcule.</p>
          ${s.showPointed ? `<div id="t-vus-l"><table class="list compact"><thead><tr><th style="width:46px"></th><th>Date</th><th>Libellé</th><th>Référence</th><th class="r">Montant</th></tr></thead><tbody>
            ${pointPage.rows.map(ligne).join('')}
          </tbody></table>${pagerBar(pointPage.pg, { noun: 'mouvement' })}</div>` : ''}
        </section>` : ''}`;
      if ($('#t-vus')) $('#t-vus').onclick = () => { s.showPointed = !s.showPointed; draw(); };
      $('#t-acc2').onchange = e => { s.account = e.target.value; s.pending.page = 1; s.pointes.page = 1; draw(); };
      // (1.357.4, bout en bout joué à la souris) Le solde de départ se lit ici, face au relevé : c'est ici qu'on le corrige
      // quand le relevé dit autre chose. Il fallait repartir dans « Où j'en suis › Actions › Modifier le compte ».
      // La page ENTIÈRE se redessine : le disponible, la prévision et le bandeau « sous zéro » en dépendent aussi.
      $('#t-depart').onclick = () => accountForm(data.accounts.find(a => a.id === accId), () => render(true), null, { focus: 'opening' });
      if ($('#t-pend')) bindPager($('#t-pend'), s.pending, () => draw(), '#t-pend');
      if ($('#t-vus-l')) bindPager($('#t-vus-l'), s.pointes, () => draw(), '#t-vus-l');
      // (1.390.394) L'état, tel qu'un comptable le reçoit (le message et le fichier) : sans mandat de paie, les salaires d'un mois
      // y tiennent en une ligne (`mouvementsPourLeComptable`) ; les totaux et l'écart sont ceux de l'écran.
      const etatPourLeComptable = () => {
        const et = C.etatRapprochement(data, company(), accId, C.today());
        return { ...et, entrees: mouvementsPourLeComptable(et.entrees), sorties: mouvementsPourLeComptable(et.sorties) };
      };
      const joursDe = m => (m.au && m.au !== m.date ? `du ${C.fmtDate(m.date)} au ${C.fmtDate(m.au)}` : C.fmtDate(m.date));
      // (1.298.0, revue de la Trésorerie) Le rapprochement fini est ce que le comptable joint au dossier ; un écart qu'on ne
      // trouve pas, c'est à lui qu'on le demande. La conversation s'ouvre avec le résumé prêt (`ecrireAuComptable`).
      if ($('#t-etat-compta')) $('#t-etat-compta').onclick = () => {
        const et = etatPourLeComptable();
        const acc = data.accounts.find(a => a.id === accId) || {};
        // (1.357.4, bout en bout joué à la souris) Le message PORTE l'état : il disait « L'état de rapprochement est dans
        // SkanFact (Trésorerie, Rapprochement) », un écran que le comptable n'a pas — sa Banque travaille sur les relevés
        // importés. Les mouvements pas encore passés à la banque, un par ligne (dix au plus), puis le solde de SkanFact et
        // son calcul : le comptable le refait de tête.
        const enCours = et.entrees.concat(et.sorties).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        const ligneEnCours = m => `- ${joursDe(m)} · ${[m.label, m.party, m.reference].filter(Boolean).join(' · ')} : ${moneySigne(m.amount, cur)}`;
        const detail = enCours.length
          ? `\n${enCours.length > 1 ? 'Pas encore passés à la banque' : 'Pas encore passé à la banque'} :\n${enCours.slice(0, 10).map(ligneEnCours).join('\n')}${enCours.length > 10 ? `\n… et ${pl(enCours.length - 10, 'autre mouvement', 'autres mouvements')}.` : ''}`
            + `\nSolde dans SkanFact : ${C.money(et.balance, cur)} (= ${C.money(et.statement, cur)}${et.totalEntrees ? ` + ${C.money(et.totalEntrees, cur)}` : ''}${et.totalSorties ? ` − ${C.money(et.totalSorties, cur)}` : ''}${Math.abs(et.ecart) < 0.0005 ? '' : ` + écart ${moneySigne(et.ecart, cur)}`}).`
          : `\nSolde dans SkanFact : ${C.money(et.balance, cur)}.`;
        ecrireAuComptable(Math.abs(et.ecart) < 0.0005
          ? `Bonjour, j'ai rapproché le compte « ${acc.name} » de son relevé au ${C.fmtDate(C.today())} : solde du relevé ${C.money(et.statement, cur)}, aucun écart.${detail}`
          : `Bonjour, je rapproche le compte « ${acc.name} » de son relevé au ${C.fmtDate(C.today())} et il reste un écart de ${C.money(Math.abs(et.ecart), cur)} (${et.ecart > 0 ? 'SkanFact compte plus que la banque' : 'la banque compte plus que SkanFact'}).${detail}\nPeux-tu m'aider à le trouver ?`);
      };
      if ($('#t-etat-csv')) $('#t-etat-csv').onclick = async () => {
        const et = etatPourLeComptable(), quoi = m => `${joursDe(m)} ${m.label}${m.party ? ` (${m.party})` : ''}`;
        const rows = [{ poste: 'Solde du relevé bancaire', montant: et.statement }]
          .concat(et.entrees.map(m => ({ poste: `+ ${quoi(m)} — non crédité`, montant: m.amount })))
          .concat(et.sorties.map(m => ({ poste: `− ${quoi(m)} — non débité`, montant: -m.amount })))
          .concat([{ poste: 'Solde que SkanFact devrait porter', montant: et.theorique }, { poste: 'Solde de SkanFact', montant: et.balance }, { poste: 'Écart', montant: et.ecart }]);
        const f = await bridge.saveText(`rapprochement-${C.today()}.csv`, C.toCsv(rows, [{ key: 'poste', label: 'Poste' }, { key: 'montant', label: 'Montant', type: 'money' }]));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      // Le verdict se lit PENDANT la frappe : on recopie un solde et on attend qu'il réponde. Il ne
      // répondait qu'en quittant la case — « Saisis le solde… » restait affiché sous un solde saisi.
      // Seul le verdict se met à jour ; l'état de rapprochement suit à la sortie de la case.
      $('#stmt').oninput = e => {
        const v = e.target.value.trim();
        $('#stmt-verdict').innerHTML = verdictReleve(v === '' || !chiffreLisible(e.target) ? null : C.round3(r.pointed - lireMontant(v)));
      };
      $('#stmt').onchange = e => {
        const acc = data.accounts.find(a => a.id === accId);
        acc.statementBalance = e.target.value.trim() === '' || !chiffreLisible(e.target) ? '' : lireMontant(e.target.value);
        save(true); draw();
      };
      // Pointer un mouvement : le drapeau vit sur le paiement d'origine, pas sur une copie.
      // La ligne quitte l'écran à l'instant du clic : au moment où on comprend qu'on s'est trompé,
      // il n'y a plus rien sous le doigt. D'où « Annuler » (7.12.0), en plus du panneau du dessous.
      const porteur = id => C.porteursDesMouvements(data).get(id) || null;
      $$('[data-rec]').forEach(cb => cb.onchange = () => {
        const id = cb.dataset.rec;
        const hit = porteur(id);
        if (!hit) return;
        const avant = !!hit.reconciled;
        hit.reconciled = cb.checked; save(true); draw();
        toastUndo(cb.checked ? 'Mouvement pointé' : 'Mouvement dépointé', () => {
          const h2 = porteur(id);
          if (h2) { h2.reconciled = avant; save(true); draw(); }
        });
      });
      // (1.266.0) Le relevé de la banque, importé (CSV ou tableur exporté en CSV) : le lecteur de relevé du Cabinet
      // (`SkanCompta.releveDepuisCsv`) le lit, chaque ligne retrouve le mouvement de même montant à cinq jours près
      // (`C.apparierReleve`). On relit avant de pointer : les paires cochées, les lignes absentes de SkanFact à créer d'un
      // clic, le solde final du relevé recopié. Rien n'est pointé sans le bouton, et « Annuler » remet tout.
      $('#t-import').onclick = async () => {
        let lu;
        try { lu = await bridge.openText({ title: 'Choisir le relevé de ta banque (CSV)' }); } catch (e) { return toast(plainError(e), true); }
        if (!lu || lu.canceled) return;
        if (!lu.ok) return toast(lu.motif || 'Ce fichier ne se lit pas.', true);
        const K = window.SkanCompta;
        const rel = K.releveDepuisCsv(K.rangeesDeTexte(lu.texte), null);
        if (rel.motif) return toast(rel.lignes && rel.lignes.length === 0 && /vide/.test(rel.motif) ? rel.motif : 'Ce fichier n\'a pas les colonnes d\'un relevé : il faut une date, un libellé et un montant (ou un débit et un crédit). Exporte-le de ta banque en CSV.', true);
        if (!rel.lignes.length) return toast('Ce relevé ne porte aucune ligne lisible.', true);
        const [ecran, auLivre] = await Promise.all([releveDevantFactures(), bridge.reglementsAuLivre ? bridge.reglementsAuLivre().catch(() => ({})) : {}]);
        revueReleve(rel, lu.nom || 'le relevé', ecran, auLivre);
      };
      // `ecran` : la section des factures ouvertes (releve.js), null quand le réseau l'a refusée ; `auLivre` : ce que le cabinet a déjà écrit d'elles.
      function revueReleve(rel, nom, ecran, auLivre) {
        const acc = data.accounts.find(a => a.id === accId);
        const ap = C.apparierReleve(rel.lignes, r.moves, 5);
        const fac = ecran && ecran.devant(ap.absentes, ap.restants, accId, auLivre), inconnues = ap.absentes.map((l, i) => ({ l, i })).filter(x => !(fac && fac.a(x.i)));
        // (1.390.394, Y33) Les lignes qu'on peut créer en mouvement : les absentes, puis celles qui ont plusieurs réponses.
        // `retenus` : à la question « cet argent est-il déjà là ? », les mouvements que la personne a choisi de pointer.
        const aCreer = ap.absentes.concat(ap.aChoisir.map(x => x.ligne)), crees = new Set(), retenus = new Map();
        const unMv = m => `<div class="tr-imp-m"><span class="nw">${C.fmtDate(m.date)}</span> <span class="small muted">${h(m.label)}${m.party ? ' — ' + h(m.party) : ''}</span> <span class="nw m">${moneySigne(m.amount, cur)}</span></div>`;
        // Le mot du groupe (« 5 salaires payés le … »), puis ses mouvements ; au-delà de six, ils se déplient.
        const groupeHtml = x => `${x.quoi && !/^\d+ (mouvements|chèques)$/.test(x.quoi) ? `<b class="tr-imp-quoi">${h(x.quoi)}</b>` : ''}${x.mouvements.length > 6 ? `<details><summary class="small">Voir les ${x.mouvements.length}</summary>${x.mouvements.map(unMv).join('')}</details>` : x.mouvements.map(unMv).join('')}`;
        const boutonCreer = k => `<button type="button" class="btn btn-sm" data-absente="${k}">Créer le mouvement</button><div class="small muted" data-retenu="${k}"></div>`;
        modal(`<h2>Le relevé de « ${h(acc.name)} »</h2>
          <p class="small muted">${h(nom)} · ${pl(rel.lignes.length, 'ligne lue', 'lignes lues')}${rel.ignorees.length ? ` · ${pl(rel.ignorees.length, 'ligne ignorée', 'lignes ignorées')} (date ou montant illisible)` : ''}</p>
          <div class="tr-imp-res"><span><b>${ap.paires.length + ap.remises.length + (ap.remisesCarte || []).length}</b> retrouvée${sPl(ap.paires.length + ap.remises.length + (ap.remisesCarte || []).length)} dans SkanFact</span>${ap.remises.length ? `<span>dont <b>${ap.remises.length}</b> en plusieurs mouvements</span>` : ''}${(ap.remisesCarte || []).length ? `<span>dont <b>${ap.remisesCarte.length}</b> remise${sPl(ap.remisesCarte.length)} de cartes</span>` : ''}${ap.dejaPointees.length ? `<span><b>${ap.dejaPointees.length}</b> déjà pointée${sPl(ap.dejaPointees.length)}</span>` : ''}${ap.aChoisir.length ? `<span><b>${ap.aChoisir.length}</b> à choisir</span>` : ''}${fac ? `<span><b>${fac.nb}</b> à noter sur ${fac.nb > 1 ? 'leurs factures' : 'sa facture'}</span>` : ''}<span><b>${inconnues.length}</b> absente${sPl(inconnues.length)} de SkanFact</span><span><b>${ap.restants.length}</b> mouvement${sPl(ap.restants.length)} de SkanFact pas sur ce relevé</span></div>
          ${ap.paires.length ? `<h3 class="tr-h">Retrouvées : même montant, à cinq jours près ${info('tre.import')}</h3>
            <div class="scroll-x"><table class="list compact" id="imp-paires"><thead><tr><th style="width:40px"></th><th>Sur le relevé</th><th>Dans SkanFact</th><th class="r">Montant</th></tr></thead><tbody>
            ${ap.paires.map((x, i) => `<tr><td><input type="checkbox" data-paire="${i}" checked aria-label="Pointer ce mouvement"></td>
              <td><span class="nw">${C.fmtDate(x.ligne.date)}</span><div class="small muted">${h(x.ligne.libelle)}</div></td>
              <td><span class="nw">${C.fmtDate(x.mouvement.date)}</span>${x.jours ? ` <small class="muted">(${x.jours} j d'écart)</small>` : ''}<div class="small muted">${h(x.mouvement.label)}${x.mouvement.party ? ' — ' + h(x.mouvement.party) : ''}</div></td>
              <td class="r nw m ${x.ligne.montant > 0 ? 'ok-text' : ''}">${moneySigne(x.ligne.montant, cur)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${ap.remises.length ? `<h3 class="tr-h">Une ligne du relevé, plusieurs mouvements ${info('tre.somme')}</h3>
            <div class="scroll-x"><table class="list compact" id="imp-remises"><thead><tr><th style="width:40px"></th><th>Sur le relevé</th><th>Dans SkanFact</th><th class="r">Montant</th></tr></thead><tbody>
            ${ap.remises.map((x, i) => `<tr><td><input type="checkbox" data-remise="${i}" checked aria-label="Pointer les ${x.mouvements.length}"></td>
              <td><span class="nw">${C.fmtDate(x.ligne.date)}</span><div class="small muted">${h(x.ligne.libelle)}</div></td>
              <td>${groupeHtml(x)}</td>
              <td class="r nw m ${x.ligne.montant > 0 ? 'ok-text' : ''}">${moneySigne(x.ligne.montant, cur)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${ap.aChoisir.length ? `<h3 class="tr-h">Plusieurs réponses tombent juste : à toi de choisir ${info('tre.somme')}</h3>
            <p class="small muted">SkanFact ne pointe rien ici tant que tu n'as pas choisi.</p>
            <div class="scroll-x"><table class="list compact" id="imp-choix"><thead><tr><th>Sur le relevé</th><th>Dans SkanFact</th><th class="r">Montant</th></tr></thead><tbody>
            ${ap.aChoisir.map((x, i) => `<tr><td><span class="nw">${C.fmtDate(x.ligne.date)}</span><div class="small muted">${h(x.ligne.libelle)}</div></td>
              <td>${x.choix.map((c, j) => `<label class="tr-imp-choix"><input type="radio" name="imp-choix-${i}" data-choix="${i}" value="${j}"><span>${groupeHtml(c)}</span></label>`).join('')}
                <label class="tr-imp-choix"><input type="radio" name="imp-choix-${i}" data-choix="${i}" value="" checked><span>Aucun de ceux-là${x.autres ? ' <span class="small muted">(d\'autres sommes tombent juste aussi : pointe-les à la main)</span>' : ''}</span></label></td>
              <td class="r"><span class="nw m ${x.ligne.montant > 0 ? 'ok-text' : ''}">${moneySigne(x.ligne.montant, cur)}</span><div class="mt">${boutonCreer(ap.absentes.length + i)}</div></td></tr>`).join('')}</tbody></table></div>` : ''}
          ${(ap.remisesCarte || []).length ? `<h3 class="tr-h">Une ligne du relevé, les ventes par carte moins la commission ${info('tre.remiseCarte')}</h3>
            <div class="scroll-x"><table class="list compact" id="imp-cartes"><thead><tr><th style="width:40px"></th><th>Sur le relevé</th><th>Dans SkanFact</th><th class="r">Commission</th><th class="r">Montant</th></tr></thead><tbody>
            ${ap.remisesCarte.map((x, i) => `<tr><td><input type="checkbox" data-carte="${i}" checked aria-label="Pointer ces ${x.mouvements.length} ventes par carte"></td>
              <td><span class="nw">${C.fmtDate(x.ligne.date)}</span><div class="small muted">${h(x.ligne.libelle)}</div></td>
              <td>${x.mouvements.map(unMv).join('')}
                <div class="small muted">${pl(x.mouvements.length, 'vente par carte', 'ventes par carte')} : ${C.money(x.ventes, cur)}</div></td>
              <td class="r nw m">${x.commission ? moneySigne(-x.commission, cur) : '—'}</td>
              <td class="r nw m ok-text">${moneySigne(x.ligne.montant, cur)}</td></tr>`).join('')}</tbody></table></div>
            <p class="small muted" id="imp-cartes-dit">${ap.remisesCarte.some(x => x.commission) ? 'La commission de la banque s\'enregistre en frais bancaires, déjà pointée : la ligne tombe juste, et l\'argent des ventes n\'est compté qu\'une fois.' : 'La banque a versé les ventes entières : sa commission arrivera sur une autre ligne.'}</p>` : ''}
          ${fac ? fac.html(boutonCreer) : ''}
          ${inconnues.length ? `<h3 class="tr-h">Sur le relevé, pas dans SkanFact</h3>
            <p class="small muted">Des frais, un prélèvement, un virement reçu sans facture : crée le mouvement, il naît pointé. Un paiement de client se note plutôt sur sa facture.${paieCachee() ? ' <b id="imp-sans-paie">Un salaire, une avance ou une déclaration sociale payés n\'apparaissent pas pour ton rôle : ne les crée pas ici, la paie les porte déjà.</b>' : ''}</p>
            <div class="scroll-x"><table class="list compact" id="imp-absentes"><tbody>
            ${inconnues.map(({ l, i }) => `<tr><td class="nw">${C.fmtDate(l.date)}</td><td>${h(l.libelle)}</td><td class="r nw m ${l.montant > 0 ? 'ok-text' : ''}">${moneySigne(l.montant, cur)}</td><td class="r">${boutonCreer(i)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${fac ? fac.avertHtml() : ''}
          ${rel.soldes.fin != null ? `<p class="small">Solde final du relevé : <b>${C.money(rel.soldes.fin, cur)}</b>${rel.soldes.finLe ? `, celui de sa dernière opération (le ${C.fmtDate(rel.soldes.finLe)})` : ''}. Il sera recopié comme solde de ton relevé.</p>` : ''}
          <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn btn-primary" id="ok"></button></div>`,
        (root, close) => {
          const ok = $('#ok', root);
          // Ce qui se pointe : le mouvement de chaque paire cochée, et TOUS ceux d'une remise cochée (1.298.0).
          // (1.363.0) Les remises de cartes cochées : leurs ventes se pointent avec le reste, et la commission de chacune devient
          // un mouvement de frais bancaires qui naît pointé.
          const cartes = () => $$('[data-carte]', root).filter(c => c.checked).map(c => ap.remisesCarte[Number(c.dataset.carte)]);
          const horsCartes = () => [...$$('[data-paire]', root).filter(c => c.checked).map(c => ap.paires[Number(c.dataset.paire)].mouvement),
            ...$$('[data-remise]', root).filter(c => c.checked).flatMap(c => ap.remises[Number(c.dataset.remise)].mouvements),
            ...$$('[data-choix]', root).filter(c => c.checked).flatMap(offre), ...[...retenus.values()].flat()];
          const coches = () => horsCartes().concat(cartes().flatMap(x => x.mouvements));
          const commissions = () => cartes().filter(x => x.commission > 0);
          // (1.390.394, Y33) Ce que chaque case ou chaque choix pointerait. Un mouvement ne se pointe qu'une fois : ce qu'une ligne
          // a pris ne se choisit plus sur une autre, tant qu'elle le tient ; et une ligne créée ou retenue n'a plus de choix à faire.
          const offre = c => c.dataset.paire != null ? [ap.paires[Number(c.dataset.paire)].mouvement] : c.dataset.remise != null ? ap.remises[Number(c.dataset.remise)].mouvements
            : c.dataset.carte != null ? ap.remisesCarte[Number(c.dataset.carte)].mouvements : c.value === '' ? [] : ap.aChoisir[Number(c.dataset.choix)].choix[Number(c.value)].mouvements;
          const unSeulPointage = () => {
            const cases = $$('[data-paire], [data-remise], [data-carte], [data-choix]', root), tient = new Map(), qui = c => c.name || c;
            cases.filter(c => c.checked).forEach(c => offre(c).forEach(m => tient.set(m.id, qui(c))));
            retenus.forEach(l => l.forEach(m => tient.set(m.id, retenus)));
            cases.forEach(c => {
              const k = c.dataset.choix != null ? String(ap.absentes.length + Number(c.dataset.choix)) : '';
              c.disabled = !c.checked && (crees.has(k) || retenus.has(k) || offre(c).some(m => tient.has(m.id) && tient.get(m.id) !== qui(c)));
            });
          };
          // (1.390.424) `facs` : les lignes qui paient une facture ouverte (releve.js) ; `payees` : celles qui sont cochées.
          let facs = null;
          const payees = () => (facs ? facs.cochees() : []);
          const dire = () => {
            unSeulPointage(); if (facs) facs.poser(new Set([...crees, ...retenus.keys()]));
            const n = coches().length, f = commissions().length, p = payees().length, noter = [f ? (f > 1 ? 'les commissions' : 'la commission') : '', p ? pl(p, 'paiement') : ''].filter(Boolean).join(' et ');
            ok.textContent = n ? `Pointer ${pl(n, 'mouvement')}${noter ? ` et noter ${noter}` : ''}` : p ? `Noter ${noter}` : rel.soldes.fin != null ? 'Recopier le solde' : 'Rien à pointer';
            ok.disabled = !n && !p && rel.soldes.fin == null;
          };
          const boutonDe = k => $(`[data-absente="${k}"]`, root);
          // Des mouvements déjà dans SkanFact, pointés à la place de la ligne qu'on allait créer ou noter.
          const retenir = (k, x) => {
            retenus.set(String(k), x.mouvements);
            boutonDe(k).textContent = 'Ne plus les pointer';
            $(`[data-retenu="${k}"]`, root).textContent = `${x.mouvements.length > 1 ? x.quoi || pl(x.mouvements.length, 'mouvement') : x.mouvements[0].label} : ${x.mouvements.length > 1 ? 'pointés' : 'pointé'} avec le reste`;
            dire();
          };
          const regler = (k, mot) => { crees.add(String(k)); boutonDe(k).disabled = true; boutonDe(k).textContent = mot; dire(); };
          if (fac) facs = fac.brancher(root, { dire, retenir, regler });
          $$('[data-paire], [data-remise], [data-carte], [data-choix]', root).forEach(c => c.onchange = dire); dire();
          $$('[data-absente]', root).forEach(b => b.onclick = () => {
            const k = b.dataset.absente, l = aCreer[Number(k)], dit = $(`[data-retenu="${k}"]`, root);
            const choix = $$(`[data-choix="${Number(k) - ap.absentes.length}"]`, root), aucun = choix.find(c => c.value === '');
            if (retenus.delete(k)) { b.textContent = 'Créer le mouvement'; dit.textContent = ''; return dire(); }
            if (aucun) { aucun.checked = true; dire(); }
            const creer = () => movementForm(null, () => regler(k, 'Créé, pointé'), {
              date: l.date, amount: Math.abs(l.montant), kind: C.natureDuReleve(l.libelle, l.montant), accountId: accId,
              label: l.libelle || '', reference: l.reference || '', reconciled: true });
            // (1.390.394, Y33) L'argent est peut-être déjà là : un ordre de virement plus ancien, le même montant à une autre date.
            // Ce que ce relevé a déjà rapproché d'une autre de ses lignes ne compte pas.
            const tenus = new Set(coches().concat(ap.dejaPointees.flatMap(x => x.mouvements || [x.mouvement])).map(m => m.id));
            const q = C.sommesPourLigne(l, r.moves.filter(m => !tenus.has(m.id)));
            if (!q.choix.length) return creer();
            dejaDansSkanFact(l, q, creer, x => retenir(k, x));
          });
          ok.onclick = () => {
            const l = coches();
            const frais = commissions(), recus = payees();
            // La commission est un mouvement neuf : les mêmes portes qu'un mouvement saisi à la main, AVANT de pointer quoi que ce soit.
            if (frais.length && licenceBlock('Créer un mouvement de trésorerie', 'pilotage')) return;
            if (frais.length && closedBlock(frais.map(x => x.ligne.date), 'La commission de la banque')) return;
            const par = C.porteursDesMouvements(data);
            const avant = l.map(m => { const hit = par.get(m.id); return hit ? { id: m.id, v: !!hit.reconciled } : null; }).filter(Boolean);
            const soldeAvant = acc.statementBalance;
            avant.forEach(x => { par.get(x.id).reconciled = true; });
            const nes = frais.map(x => ({ id: C.uid(), date: x.ligne.date, kind: 'banque', amount: C.round3(x.commission), accountId: accId,
              label: `Commission carte — ${x.ligne.libelle || C.fmtDate(x.ligne.date)}`.slice(0, 200), reference: x.ligne.reference || '', method: 'autre', reconciled: true }));
            data.movements.push(...nes);
            if (rel.soldes.fin != null) acc.statementBalance = rel.soldes.fin;
            const w = fac ? fac.noter(recus) : { dit: '', defaire: () => {}, valides: 0 };
            save(true); crees.clear(); close(); render(true);   // les compteurs de l'en-tête (« à pointer ») bougent aussi
            const dit = [avant.length ? `${pl(avant.length, 'mouvement pointé', 'mouvements pointés')} depuis le relevé` : '', nes.length ? `${pl(nes.length, 'commission enregistrée', 'commissions enregistrées')} en frais bancaires` : '', w.dit].filter(Boolean).join(', ') || 'Solde du relevé recopié';
            // Un paiement tombé dans la période que le cabinet a validée : le message offre de le lui dire, comme depuis la facture.
            if (w.valides) return direAuComptableApres(dit, { fait: 'de noter', fem: false, plur: w.valides > 1, quoi: w.quoi });
            toastUndo(dit, () => {
              w.defaire();
              const la = C.porteursDesMouvements(data);
              avant.forEach(x => { const hit = la.get(x.id); if (hit) hit.reconciled = x.v; });
              const ids = new Set(nes.map(m => m.id));
              data.movements = data.movements.filter(m => !ids.has(m.id));
              acc.statementBalance = soldeAvant; save(true); render(true);
            });
          };
        }, () => { if (crees.size) render(true); });   // fermée sans pointer : ce qu'on y a créé se voit derrière
      }
    }

    $$('#t-tabs [data-tab]').forEach(b => b.onclick = () => {
      s.tab = b.dataset.tab;
      // Avec un trou prévu, le bouton du haut dépend de l'onglet : la page se redessine, l'onglet garde le curseur du clavier.
      if (trou) { render(true); const o = $('#t-tabs [data-tab].active'); if (o) o.focus({ preventScroll: true }); return; }
      $$('#t-tabs [data-tab]').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', String(x === b)); });
      draw();
    });
    // Le compte de la fiche, s'il n'existe pas encore (une caisse créée d'abord, la banque ensuite).
    $('#new-acc').onclick = () => accountForm(null, () => render(), modeleCompte());
    // (1.379.1, issue 16, GEST-2) Un mouvement enregistré relit TOUTE la page : `draw()` seul redessinait l'onglet avec les
    // soldes calculés à l'ouverture — « Où j'en suis » et les compteurs des onglets restaient ceux d'avant le mouvement.
    $('#new-move').onclick = () => movementForm(null, () => render(true));
    draw();
  };

  // Courbe du solde prévu (1.266.0) : sur le calendrier, en marches — le solde ne bouge qu'aux dates où il se passe
  // quelque chose, et reste plat entre deux. Un point par JOUR (ce qui tombe le même jour, les retards attendus
  // aujourd'hui compris, se lit en un seul point) ; le seuil et le zéro tracés ; un fanion par échéance fiscale (plein
  // quand son montant estimé est dans la courbe) ; un curseur qui lit le jour survolé (`brancherCourbe`).
  function forecastChart(f) {
    const W = 1080, H = 230, left = 60, right = 14, bottom = 26, top = 18;
    const pts = f.points;
    if (pts.length < 2) return `<div class="mg-vide">${lfIc('echeance', 24, 1.6)}<b>Rien à projeter</b><span>Aucune échéance connue sur la période.</span></div>`;
    const cur = company().currency;
    const jour = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
    const j0 = jour(f.today), jN = Math.max(j0 + 1, jour(f.horizon));
    const seuil = Number(f.seuil) || 0;
    // L'échelle part de zéro quand le solde s'en approche (c'est le passage sous zéro qui compte) ; loin de zéro, elle
    // serre les valeurs, sinon quelques milliers de dinars d'écart sur soixante mille dessinent une ligne plate.
    const vals = pts.map(p => p.balance).concat(seuil ? [seuil] : []);
    const vMax = Math.max(...vals), vMin = Math.min(...vals);
    const prochesDeZero = vMin <= 0 || vMin < vMax * 0.25;
    const marge = Math.max(1, (vMax - vMin) * 0.25);
    const hi = prochesDeZero ? Math.max(0, vMax) : vMax + marge, lo = prochesDeZero ? Math.min(0, vMin) : vMin - marge;
    const span = Math.max(1, hi - lo);
    const x = d => left + (W - left - right) * ((jour(d) - j0) / (jN - j0));
    const y = v => top + (H - bottom - top) * (1 - (v - lo) / span);
    const zero = y(Math.max(lo, 0));
    let line = `M${x(pts[0].date).toFixed(1)},${y(pts[0].balance).toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) line += ` H${x(pts[i].date).toFixed(1)} V${y(pts[i].balance).toFixed(1)}`;
    line += ` H${x(f.horizon).toFixed(1)}`;
    const area = `${line} V${zero.toFixed(1)} H${x(f.today).toFixed(1)} Z`;
    const grid = [hi, lo + span / 2, lo].map(v => `<line class="grille" x1="${left}" x2="${W - right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${left - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${short(v)}</text>`).join('');
    // Un repère par semaine (le lundi), libellé une semaine sur deux au-delà de deux mois.
    const pas = jN - j0 > 70 ? 14 : 7;
    let reperes = '';
    for (let k = 1; k * 7 < jN - j0; k++) {
      const d = C.addDays(f.today, k * 7);
      const xx = x(d).toFixed(1), loin = xx - left > 60 && W - right - xx > 96;
      reperes += `<line class="grille fine" x1="${xx}" x2="${xx}" y1="${top}" y2="${H - bottom}"/>${(k * 7) % pas === 0 && loin ? `<text x="${xx}" y="${H - 8}" text-anchor="middle">${h(C.fmtDate(d).slice(0, 5))}</text>` : ''}`;
    }
    // Un point par jour : le solde au soir, et ce qui l'a fait bouger.
    const jours = [];
    pts.forEach((p, i) => {
      const e = i ? f.events[i - 1] : null;
      let g = jours[jours.length - 1];
      if (!g || g.date !== p.date) { g = { date: p.date, balance: p.balance, items: [] }; jours.push(g); }
      g.balance = p.balance;
      if (e) g.items.push(e);
    });
    const bas = f.lowest;
    const dots = jours.filter(g => g.items.length).map(g => `<circle cx="${x(g.date).toFixed(1)}" cy="${y(g.balance).toFixed(1)}" r="${g.items.length > 1 ? 4 : g.balance < seuil ? 3.5 : 2.6}" class="${g.balance < seuil ? 'pt-n' : 'pt'}${g.items.length > 1 ? ' grp' : ''}"/>`).join('');
    const fiscEst = new Set(f.events.filter(e => e.kind === 'fiscal').map(e => e.date));
    const fanions = (f.fiscal || []).filter(fi => fi.date >= f.today && fi.date <= f.horizon).map(fi => {
      const xx = x(fi.date).toFixed(1);
      return `<g class="tr-fanion${fiscEst.has(fi.date) ? ' plein' : ''}"><line x1="${xx}" x2="${xx}" y1="${top - 12}" y2="${H - bottom}"/><path d="M${xx},${top - 12} l9,3.5 -9,3.5 Z"/><title>${h(`${fi.label} — ${C.fmtDate(fi.date)}${fiscEst.has(fi.date) ? ' (montant estimé dans la courbe)' : fi.rienAVerser ? ' (rien à verser, d\'après ce qui est saisi)' : ' (montant inconnu)'}`)}</title></g>`;
    }).join('');
    const ySeuil = y(seuil).toFixed(1);
    const svg = `<svg class="mg-graphe tr-graphe" viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(`Solde prévu jusqu'au ${C.fmtDate(f.horizon)} : au plus bas ${C.money(bas.balance, cur)} le ${C.fmtDate(bas.date)}`)}">
      ${grid}${reperes}
      <path d="${area}" class="tr-aire"/>
      ${lo <= 0 ? `<line class="zero" x1="${left}" x2="${W - right}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"/>` : ''}
      ${seuil ? `<line class="tr-seuil-l" x1="${left}" x2="${W - right}" y1="${ySeuil}" y2="${ySeuil}"/><text class="tr-seuil-t" x="${W - right - 4}" y="${(y(seuil) - 5).toFixed(1)}" text-anchor="end">seuil ${h(short(seuil))}</text>` : ''}
      ${fanions}
      <path d="${line}" class="courbe"/>
      ${dots}
      <circle cx="${x(bas.date).toFixed(1)}" cy="${y(bas.balance).toFixed(1)}" r="5" class="${bas.balance < seuil ? 'bas-n' : 'bas'}"/>
      <g class="tr-curseur" hidden><line y1="${top}" y2="${H - bottom}"/><circle r="5"/></g>
      <text x="${left}" y="${H - 8}">${h(C.fmtDate(f.today))}</text>
      <text x="${W - right}" y="${H - 8}" text-anchor="end">${h(C.fmtDate(f.horizon))}</text>
    </svg><div class="tr-bulle" hidden></div>`;
    forecastChart.derniere = { W, jours: jours.map(g => ({ ...g, x: x(g.date), y: y(g.balance) })), cur, seuil };
    return svg;
  }
  // Le curseur de la courbe : il suit la souris (ou le doigt), s'arrête sur le jour le plus proche qui a quelque chose,
  // et dit ce jour-là — la date, le solde au soir, et ce qui l'a fait bouger (quatre lignes au plus, puis « et N autres »).
  function brancherCourbe(boite, f) {
    const g = forecastChart.derniere;
    const svg = boite && $('svg.tr-graphe', boite);
    if (!svg || !g || !g.jours.length) return;
    const curseur = $('.tr-curseur', svg), ligne = $('line', curseur), rond = $('circle', curseur), bulle = $('.tr-bulle', boite);
    const montrer = ev => {
      const rc = svg.getBoundingClientRect();
      if (!rc.width) return;
      const vx = (ev.clientX - rc.left) * g.W / rc.width;
      let best = g.jours[0];
      g.jours.forEach(j => { if (Math.abs(j.x - vx) < Math.abs(best.x - vx)) best = j; });
      // Un élément SVG n'a pas la propriété `hidden` des éléments HTML : c'est l'attribut qui se pose et se retire.
      curseur.removeAttribute('hidden');
      ligne.setAttribute('x1', best.x.toFixed(1)); ligne.setAttribute('x2', best.x.toFixed(1));
      rond.setAttribute('cx', best.x.toFixed(1)); rond.setAttribute('cy', best.y.toFixed(1));
      rond.setAttribute('class', best.balance < g.seuil ? 'n' : '');
      const it = best.items;
      bulle.innerHTML = `<b>${h(C.fmtDate(best.date))}${best.date === f.today ? ' · aujourd\'hui' : ''}</b><span class="tr-b-solde">Solde au soir : <b class="${best.balance < g.seuil ? 'rouge' : ''}">${C.money(best.balance, g.cur)}</b></span>
        ${it.slice(0, 4).map(e => `<span class="tr-b-l"><span>${h(e.label)}${e.estime ? ' <i>estimé</i>' : ''}${e.late ? ' <i>en retard</i>' : ''}</span><b class="${e.amount > 0 ? 'ok-text' : ''}">${moneySigne(e.amount, g.cur)}</b></span>`).join('')}
        ${it.length > 4 ? `<span class="muted">et ${it.length - 4} autre${it.length - 4 > 1 ? 's' : ''}</span>` : ''}${!it.length ? '<span class="muted">rien ce jour-là</span>' : ''}`;
      bulle.hidden = false;
      const px = best.x * rc.width / g.W, bw = bulle.offsetWidth || 220;
      bulle.style.left = `${Math.max(4, Math.min(rc.width - bw - 4, px + 12 > rc.width - bw ? px - bw - 12 : px + 12))}px`;
      bulle.style.top = `${Math.max(4, best.y * rc.height / (svg.viewBox.baseVal.height || 230) - 30)}px`;
    };
    const cacher = () => { curseur.setAttribute('hidden', ''); bulle.hidden = true; };
    svg.addEventListener('pointermove', montrer);
    svg.addEventListener('pointerdown', montrer);
    svg.addEventListener('pointerleave', cacher);
  }

  // ---------- Statistiques ----------
  // Une page de pilotage : la même période comparée à l'an dernier, et les quatre questions
  // que se pose un dirigeant — est-ce que je vends, est-ce qu'on me paie, qu'est-ce qui se vend,
  // et qui sont mes clients.
  const statsState = { kind: 'annee', year: C.today().slice(0, 4), n: String(Number(C.today().slice(5, 7))), tab: 'ventes' };

  // (plateforme, lot messagerie) « Mon comptable » : le fil avec le cabinet (plateforme/messagerie.js ; maquette validée
  // par Skander le 09/10/2026). La page fournit ce que le fil ne sait pas : les pièces du dossier (« Parler d'une pièce »),
  // les ouvrir, répondre à une question de la révision (le chemin de `repondreA`), ranger une photo dans les achats.
  let conversationOuverte = null;
  let ceMoisLu = null;
  // (plateforme 1.173.0) Les achats dont le cabinet a joint la pièce dans son classeur (Skander, 29/10/2026 : « oui, tout ») :
  // justifiés ici aussi. Un drapeau non énumérable, posé à la lecture : il ne s'écrit jamais dans le dossier.
  function marquerJustifsCabinet(l) {
    let change = false;
    const par = new Map((l || []).filter(x => x.achat).map(x => [x.achat, x]));
    for (const p of data.purchases || []) {
      const x = par.get(p.id);
      const v = x ? { nom: x.titre, cabinet: x.cabinet, le: C.jourDeLInstant(x.jointeLe || x.deposeLe || ''), piece: x } : undefined;
      if (!!p.justifCabinet !== !!v) change = true;
      Object.defineProperty(p, 'justifCabinet', { value: v, enumerable: false, configurable: true, writable: true });
    }
    if (change) updateNavCounts();
    return change;
  }
  routes.comptable = () => {
    if (conversationOuverte) { conversationOuverte.arreter(); conversationOuverte = null; }
    ceMoisLu = null; // une visite neuve relit ce que le cabinet a fait ; les redessins de la même visite gardent leur lecture
    const view = $('#view');
    if (!bridge.messagerie) {
      view.innerHTML = '<div class="page-head"><h1>Mon comptable</h1></div><div class="panel"><p class="small muted">La messagerie avec ton cabinet se tient en ligne, au serveur.</p></div>';
      return;
    }
    view.innerHTML = '<div id="msg-racine"></div>';
    const doc = d => {
      const t = C.computeTotals(d, company());
      return `${d.number || 'Brouillon'} · ${nomClientPiece(d)} · ${C.money(d.type === 'devis' ? t.totalTTC : t.netToPay, docCur(d))}`;
    };
    const achat = p => `${p.number || p.subject || nomAchat(p)} · ${p.supplierId ? supplierName(p.supplierId) : 'Sans fournisseur'} · ${C.money(C.purchaseTotals(p, company()).netToPay, p.currency || company().currency)}`;
    const ouvrirPiece = (genre, id) => {
      if (genre === 'achat') { if (!purchaseById(id)) return false; navigate('#/achat/' + id); return true; }
      if (!C.pieceParId(data, id)) return false;
      navigate('#/doc/' + id);
      return true;
    };
    const pieceDepart = pieceDuMessage; pieceDuMessage = null;
    const texteDepart = texteDuMessage; texteDuMessage = null;
    const questionDepart = questionDuMessage; questionDuMessage = null;
    conversationOuverte = bridge.messagerie.dessiner($('#msg-racine'), {
      toast,
      pieceDepart,
      prepare: texteDepart ? { texte: texteDepart } : null,
      questionDepart,
      pieces: () => [
        ...data.documents.filter(d => ['facture', 'avoir', 'devis'].includes(d.type) && (d.number || d.status !== 'brouillon'))
          .map(d => ({ genre: d.type, id: d.id, libelle: doc(d), date: d.date })),
        ...data.purchases.map(p => ({ genre: 'achat', id: p.id, libelle: achat(p), date: p.date })),
      ],
      ouvrirPiece,
      // (1.221.0, l'épreuve d'un mois) La date d'un achat que le cabinet demande : la cliente la corrige depuis la demande,
      // l'achat garde tout le reste ; son écriture au cabinet suit l'achat.
      achatDuNumero: numero => {
        const p = data.purchases.find(x => x.number === numero);
        return p ? { id: p.id, date: p.date, libelle: achat(p) } : null;
      },
      // (1.346.0) Le cabinet demande l'état du stock à une date : la carte qui l'envoie s'ouvre à cette date, et l'envoi répond.
      // Sans article suivi, il n'y a pas d'état à envoyer d'ici : la demande se répond comme une pièce (sa liste comptée, une photo).
      etatDuStock: !C.trackedItems(data).length ? undefined : (d, repondre) => {
        const j = /(\d{2})\/(\d{2})\/(\d{4})/.exec(d.texte);
        demandeEtatStock = { id: d.id, date: j ? `${j[3]}-${j[2]}-${j[1]}` : '', repondre };
        stockState.tab = 'inventaire';
        if (demandeEtatStock.date) stockState.etatDate = demandeEtatStock.date;
        pageFocus = 'etat-comptable';
        navigate('#/stock');
      },
      corrigerDateAchat: async (numero, date) => {
        const p = data.purchases.find(x => x.number === numero);
        if (!p) throw new Error(`L'achat ${numero} n'est plus dans ton dossier.`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Cette date ne se lit pas.');
        p.date = date;
        await save(true);
        updateNavCounts();
        return { genre: 'achat', id: p.id, libelle: achat(p) };
      },
      // Une question de la révision nomme sa pièce par son numéro.
      pieceDuNumero: numero => {
        const d = data.documents.find(x => x.number === numero);
        if (d) return { genre: d.type === 'avoir' ? 'avoir' : d.type === 'devis' ? 'devis' : 'facture', id: d.id };
        const p = data.purchases.find(x => x.number === numero);
        return p ? { genre: 'achat', id: p.id } : null;
      },
      // (#26, PONT-1) Une question arrivée pendant que la page est ouverte se lit dans le fil (relu toutes les 30 s) avant
      // d'entrer dans les données (relues toutes les deux minutes) : on la relit d'abord, au lieu de dire « n'existe plus ».
      questionConnue: async id => {
        const ici = () => (data.questionsCabinet || []).some(q => q.id === id);
        if (!ici() && typeof window.__relireQuestions === 'function') await window.__relireQuestions().catch(() => {});
        return ici();
      },
      // (1.388.86) La réponse est déjà partie au serveur (la messagerie l'envoie d'un geste, fichier compris) : on la range
      // ici pour l'écran, sans l'enregistrement d'une pièce — une réponse refusée ne bloque plus rien d'autre (CE2-03).
      // (1.390.459) Une réponse déjà donnée se corrige depuis la conversation, tant que le cabinet n'a pas fermé sa question : le tableau de
      // Comptabilité › Cabinet, qui portait ce bouton, est parti.
      corrigerReponse: id => repondreA(id),
      repondre: async (id, texte, jointe) => {
        if (!(data.questionsCabinet || []).some(q => q.id === id) && typeof window.__relireQuestions === 'function') await window.__relireQuestions().catch(() => {});
        rangerReponse(id, texte, jointe);
        // (1.390.459) Elle n'attend plus : le menu et l'onglet « Cabinet » le savent tout de suite, même si l'on change de page aussitôt.
        if (messagerieVue && messagerieVue.questions) majMessagerie({ ...messagerieVue, questions: messagerieVue.questions - 1 });
        updateNavCounts();
      },
      rangerAchat: m => { rangementDuMessage = { message: m.id, fichier: m, lu: false }; navigate('#/achat/new'); },
      achatsConfies: () => !!(messagerieVue && messagerieVue.achatsConfies),
      // (1.123.0) La demande cite le numéro d'un achat déjà saisi (un seul) : la photo s'y joint, et le fil dit où elle
      // est rangée (« Ranger dans mes achats » ouvrait un achat neuf, un doublon : revue du mois d'un client, 23/10/2026).
      achatCite: texte => {
        const net = x => String(x || '').toLowerCase().replace(/\s+/g, '');
        const t = net(texte);
        const vus = data.purchases.filter(p => net(p.number).length >= 3 && t.includes(net(p.number)));
        if (vus.length) return vus.length === 1 ? { id: vus[0].id, libelle: achat(vus[0]) } : null;
        // (1.390.389) Un ticket n'a pas de numéro : « Ticket de la dépense de 50,000 du 06/04 » désigne la dépense par son
        // montant ET son jour. Une seule, encore sans justificatif : la photo s'y joint. Le fil annonçait au contraire qu'elle
        // « arriverait dans tes achats », où la dépense était déjà : comptée deux fois.
        const JOUR = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/g, dit = String(texte || '').replace(/[\u202f\u00a0]/g, ' ');
        const jours = [...dit.matchAll(JOUR)].map(m => [m[3] || '', m[2].padStart(2, '0'), m[1].padStart(2, '0')]);
        const montants = [...dit.replace(JOUR, ' ').matchAll(/\d+(?: \d{3})*(?:[.,]\d{1,3})?/g)].map(m => lireMontant(m[0]));
        const duJour = d => jours.some(([a, m, j]) => String(d || '').endsWith(`-${m}-${j}`) && (!a || String(d).startsWith(a)));
        const sans = !jours.length ? [] : data.purchases.filter(p => C.sansJustificatif(p) && duJour(p.date) && montants.some(x => Math.abs(x - C.purchaseTotals(p, company()).totalTTC) < 0.0005));
        return sans.length === 1 ? { id: sans[0].id, libelle: achat(sans[0]) } : null;
      },
      joindreAchat: async (m, id) => {
        const p = purchaseById(id);
        if (!p) throw new Error('Cet achat n\'est plus dans ton dossier : range la photo comme un autre achat.');
        const fiche = await bridge.attachPath(p.id, bridge.ocrDepuisFichier(m).path);
        p.attachments = (p.attachments || []).concat([fiche]);
        await save(true);
        await bridge.messagerie.rangerAchat(m.id, p.id, achat(p));
        return achat(p);
      },
      // (1.124.0) « Ce mois-ci » : les ventes et les achats du mois (les mêmes règles que l'accueil et le contrôle de
      // clôture : facture ou avoir émis, achat sans pièce jointe), et ce que le cabinet en a fait dans les livres, relu à
      // chaque visite de la page (revue du mois d'un client, 23/10/2026, point 4).
      // (1.326.0) Le mois en cours encore vide (le 9 novembre, rien n'est saisi), la carte montre le DERNIER MOIS REMPLI :
      // c'est celui que le cabinet travaille (U-12, « un écran de travail s'ouvre sur le dernier mois qui a des données ») ;
      // « Ce mois-ci · novembre : aucune vente ni aucun achat » ne disait rien de septembre, saisi et à demi validé.
      ceMois: () => {
        const courant = C.today().slice(0, 7);
        const pl = (n, un, plur) => `${n} ${n > 1 ? plur || un + 's' : un}`;
        const emise = d => (d.type === 'facture' || d.type === 'avoir') && d.status !== 'brouillon' && d.status !== 'annulée';
        const remplis = [...data.documents.filter(emise).map(d => (d.date || '').slice(0, 7)), ...(data.purchases || []).map(p => (p.date || '').slice(0, 7))]
          .filter(m => /^\d{4}-\d{2}$/.test(m) && m <= courant).sort();
        const mois = remplis.includes(courant) || !remplis.length ? courant : remplis[remplis.length - 1];
        const du = mois + '-01', au = mois === courant ? C.today() : C.packPeriod(mois.slice(0, 4), mois.slice(5, 7)).to;
        const ventes = data.documents.filter(d => emise(d) && (d.date || '').startsWith(mois)).length;
        const achats = (data.purchases || []).filter(p => (p.date || '').startsWith(mois));
        const sansPiece = achats.filter(p => C.sansJustificatif(p)).length;
        // (1.390.106, revue du 30/11, UXC-8) Les achats que le cabinet saisit vivent dans ses livres, pas dans tes achats :
        // « aucun achat enregistré » à côté de « ton achat FA-1120 » se contredisait. La ligne dit ce qui est saisi DE TON CÔTÉ.
        const pieces = !ventes && !achats.length ? 'Rien de saisi de ton côté ce mois-ci.'
          : `${ventes ? pl(ventes, 'vente') : 'Aucune vente'} · ${achats.length ? pl(achats.length, 'achat') : 'aucun achat'}${sansPiece ? `, dont ${sansPiece} sans justificatif` : ''}.`;
        if (!ceMoisLu || ceMoisLu.du !== du) {
          ceMoisLu = { du, r: bridge.messagerie.resume ? bridge.messagerie.resume(du, au) : Promise.resolve(null) };
        }
        const cabinet = ceMoisLu.r.then(r => {
          if (!r) return null;
          const le = r.valideeLe ? ` (dernière validation le ${C.fmtDate(r.valideeLe)})` : '';
          if (!r.validees && !r.brouillard) return 'Rien encore dans tes livres pour ce mois.';
          if (!r.validees) return `Ton cabinet n'a encore rien validé : ${pl(r.brouillard, 'écriture attend', 'écritures attendent')} au brouillard.`;
          // (UXC-8) « Validé tout le mois » se lisait « le mois est bouclé » sur un mois pas fini : le mot n'y va plus.
          if (!r.brouillard) return mois === courant ? `Ton cabinet a enregistré et validé ${pl(r.validees, 'écriture')}${le} ; le mois n'est pas encore fini.` : `Ton cabinet a validé tout le mois : ${pl(r.validees, 'écriture')}${le}.`;
          return `Ton cabinet a validé ${pl(r.validees, 'écriture')}${le} ; ${pl(r.brouillard, 'autre attend', 'autres attendent')} au brouillard.`;
        });
        const nom = new Date(du + 'T00:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
        return {
          titre: mois === courant ? `Ce mois-ci · ${nom}` : `Ton dernier mois rempli · ${nom}`, lignes: [pieces], cabinet,
          action: sansPiece ? { libelle: sansPiece > 1 ? 'Voir les achats sans justificatif' : 'Voir l\'achat sans justificatif', faire: () => CHECK_ACTIONS.justificatifs.run({ du, au }) } : null,
        };
      },
      // (1.173.0) Ce que le cabinet a rangé dans le classeur : la liste, et chaque pièce s'ouvre en grand.
      range: bridge.messagerie.range ? async () => { const l = await bridge.messagerie.range(); marquerJustifsCabinet(l); return l; } : null,
      ouvrirRange: async x => {
        try { const lu = await bridge.messagerie.contenuRange(x); justificatifEnGrand(null, { name: lu.nom }, lu, lu.telecharger); } catch (e) { toast(plainError(e), true); }
      },
      voirMandat: () => { comptaState.tab = 'cabinet'; navigate('#/compta'); },
      inviter: () => { comptaState.tab = 'cabinet'; navigate('#/compta'); },
      sansCabinet: el => {
        const focus = !!comptaState.versInvitation; comptaState.versInvitation = false;
        bridge.dessinerSansCabinet(el, { peutInviter: !!bridge.droitsDossier().proprietaire, focus, toast });
      },
      surAttente: a => majMessagerie({ ...(messagerieVue || {}), ...a }),
    });
  };
  // (plateforme, Support S1) « Écrire au support » : la demande part à l'équipe SkanFact, la réponse revient ICI (« Tes
  // demandes au support »), et un e-mail sans contenu prévient la personne. Ce qui part avec, compté et décidé : le
  // sujet, le texte, la version de l'application et le NOM de la page où elle était — celle d'avant l'Aide, c'est là
  // qu'elle travaillait ; jamais un identifiant, ni rien de son dossier.
  let supportOuvert = null;
  // Ce qui attend au support, relu par le démarrage (la pastille de l'Aide, le bandeau) ; après un envoi, tout de suite.
  let relireSupport = () => {};
  // (1.390.151, ENTSOCLE) Les Paramètres ne sont plus « une page d'avant » : on y écrit au support depuis Données et
  // sécurité, et c'est d'eux qu'on parle. Ils partaient sous le nom de la page vue avant (« Catalogue »).
  const PAGES_DU_SUPPORT = ['aide', 'support', 'guide'];
  const pageDuSupport = () => {
    const ici = routeOf(location.hash);
    if (!PAGES_DU_SUPPORT.includes(ici)) return ici;
    for (let i = navStack.length - 1; i >= 0; i--) { const r = routeOf(navStack[i]); if (!PAGES_DU_SUPPORT.includes(r)) return r; }
    return ici;
  };
  // (plateforme, « Signaler un problème ») Le journal de cet écran (pont.js) : lu ici, et joint à la demande si on le coche,
  // sous le texte de la personne, dans les 4 000 signes d'un message (les plus anciennes lignes partent d'abord).
  const ligneDuJournal = e => `${new Date(e.le).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', hourCycle: 'h23' })} ${e.message}${e.ou ? ` (${e.ou})` : ''}`;
  function avecJournal(texte, journal) {
    const lignes = journal.map(ligneDuJournal);
    let joint = '';
    while (lignes.length) {
      joint = `\n\n--- journal de cet écran (${pl(lignes.length, 'erreur')}) ---\n${lignes.join('\n')}`;
      if (texte.length + joint.length <= 4000) return texte + joint;
      lignes.shift();
    }
    return texte;
  }
  function voirJournal(journal) {
    modal(`<h2>Le journal de cet écran</h2>
      <p class="small muted">Les erreurs que l'écran a notées depuis son ouverture : l'heure, le message, et l'endroit du code de SkanFact. Il ne part au support que si tu le coches en écrivant ta demande.</p>
      ${journal.length ? `<ul class="small" id="journal-ecran">${journal.map(e => `<li>${h(ligneDuJournal(e))}</li>`).join('')}</ul>`
        : '<p id="journal-ecran">Aucune erreur notée depuis l\'ouverture de cet écran.</p>'}
      <div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`);
  }
  // (1.331.0) `pre` : le sujet et le texte déjà là (la question tapée dans l'Aide, qui n'a rien trouvé). Posés au montage,
  // ils ne comptent pas comme une saisie : refermer sans rien changer ne demande rien.
  async function ecrireAuSupport(genre, pre) {
    const idee = genre === 'idee';
    let v = null;
    try { v = await bridge.updateVersion(); } catch (_) { /* sans version, la demande part sans elle */ }
    const version = v && v.version && v.version !== 'dev' ? `${v.version}${v.envoi ? '+' + v.envoi : ''}` : null;
    const page = pageDuSupport();
    const nomPage = PAGE_LABELS[page] || '';
    const dAvant = page !== routeOf(location.hash);
    const joint = [version ? `la version de SkanFact (v${h(v.version)})` : 'la version de SkanFact', nomPage ? `${dAvant ? 'la page d\'où tu viens' : 'la page où tu es'} (${h(nomPage)})` : ''].filter(Boolean).join(' et ');
    const journalEcran = !idee ? bridge.journalDeLEcran() : [];
    modal(`<h2>${idee ? 'Proposer une amélioration' : 'Écrire au support'}</h2>
      <p class="small">${idee
        ? 'Dis ce qui te manque — même si ça te paraît petit : c\'est souvent le petit geste répété tous les lundis qui fait gagner le plus. L\'équipe SkanFact lit chaque idée et te répond ici.'
        : 'Une question, ou quelque chose qui ne marche pas comme prévu : l\'équipe SkanFact te répond ici, dans SkanFact, en général dans la journée. Un e-mail te prévient que la réponse t\'attend.'}</p>
      <form id="sup-form" novalidate>
        ${idee ? `<label class="field obligatoire">${lbl('Ce que tu aimerais faire', 'support.ideeQuoi')}
          <textarea id="sup-quoi" rows="3" maxlength="1800" placeholder="Ex. : envoyer la même relance à plusieurs clients d'un coup."></textarea></label>
        <label class="field">${lbl('Comment tu fais aujourd\'hui', 'support.ideeAujourdhui')}
          <textarea id="sup-auj" rows="3" maxlength="1800" placeholder="Ex. : je les ouvre un par un, ça me prend une demi-heure chaque lundi."></textarea></label>
        <p class="small muted">Cette seconde question est celle qui sert le plus : elle dit le vrai problème, et pas seulement la solution imaginée.</p>`
        : `<label class="field obligatoire">${lbl('Le sujet', 'support.sujet')}
          <input id="sup-sujet" maxlength="140" autocomplete="off" placeholder="Ex. : l'émission d'une facture ne répond plus" value="${h(String((pre && pre.sujet) || '').slice(0, 140))}"></label>
        <label class="field obligatoire">${lbl('Ce qui se passe', 'support.texte')}
          <textarea id="sup-texte-demande" rows="5" maxlength="4000" placeholder="Ce que tu faisais, ce que tu attendais, ce qui s'est passé à la place. Une question ? Pose-la telle quelle.">${h(String((pre && pre.texte) || '').slice(0, 4000))}</textarea></label>`}
      </form>
      <div class="notes-md mt"><strong>Joint automatiquement</strong>
        <p class="small">${joint} : c'est ce qui aide l'équipe à voir ce que tu vois.</p>
        ${journalEcran.length ? `<label class="check small"><input type="checkbox" id="sup-journal" checked> Et le journal de cet écran : ${pl(journalEcran.length, 'erreur')} depuis son ouverture (l'heure, le message, l'endroit du code).</label>
        <p class="small"><a href="#" id="sup-voir-journal">Lire ce journal avant de l'envoyer</a></p>` : ''}
        <p class="small muted">Rien d'autre : ni client, ni montant, ni document de ton entreprise.</p>
      </div>
      <div class="modal-actions">
        <button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="sup-send">Envoyer au support</button></div>`,
      (root, close) => {
        const bouton = $('#sup-send', root);
        // (1.331.0) Une question venue de l'Aide : le curseur au bout du texte, pour la compléter sans chercher où cliquer.
        const tx = $('#sup-texte-demande', root);
        if (pre && pre.texte && tx) requestAnimationFrame(() => { tx.focus(); tx.setSelectionRange(tx.value.length, tx.value.length); });
        if ($('#sup-voir-journal', root)) $('#sup-voir-journal', root).onclick = e => { e.preventDefault(); voirJournal(journalEcran); };
        const envoyer = async () => {
          if (bouton.disabled) return;
          let sujet, texte;
          if (idee) {
            const quoi = $('#sup-quoi', root).value.trim();
            if (quoi.length < 3) return refus($('#sup-quoi', root), 'Dis en une phrase ce que tu aimerais faire.');
            const auj = $('#sup-auj', root).value.trim();
            // Le sujet de l'idée : sa première ligne, sans balise, tenue dans les 140 signes d'un sujet.
            const ligne = quoi.split('\n')[0].replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
            sujet = `Une idée : ${ligne}`;
            if (sujet.length > 140) sujet = sujet.slice(0, 139).trimEnd() + '…';
            texte = `Ce que j'aimerais faire :\n${quoi}\n\nComment je fais aujourd'hui :\n${auj || '(non précisé)'}`;
          } else {
            sujet = $('#sup-sujet', root).value.trim();
            texte = $('#sup-texte-demande', root).value.trim();
            if (sujet.length < 3) return refus($('#sup-sujet', root), 'Donne un sujet à ta demande, en quelques mots : c\'est lui que l\'équipe lit en premier.');
            if (/[<>]/.test(sujet)) return refus($('#sup-sujet', root), 'Le sujet s\'écrit sans les signes < et >.');
            if (texte.length < 3) return refus($('#sup-texte-demande', root), 'Dis ce qui se passe : ce que tu faisais, ce que tu attendais. C\'est ce qui permet de t\'aider.');
          }
          if ($('#sup-journal', root) && $('#sup-journal', root).checked) texte = avecJournal(texte, journalEcran);
          bouton.disabled = true;
          try {
            const r = await bridge.support.ecrire({ sujet, texte, version, page: /^[a-z][a-z0-9_-]{0,39}$/.test(page) ? page : null });
            close();
            toast('Envoyé : l\'équipe SkanFact te répond ici, dans « Tes demandes au support ».');
            void relireSupport();
            navigate('#/support/' + encodeURIComponent(r.id));
          } catch (e) { toast(plainError(e), true); bouton.disabled = false; }
        };
        bouton.onclick = envoyer;
        $('#sup-form', root).onsubmit = e => { e.preventDefault(); void envoyer(); };
      });
  }
  routes.support = (parts) => {
    if (supportOuvert) { supportOuvert.arreter(); supportOuvert = null; }
    const view = $('#view');
    if (!bridge.support) {
      view.innerHTML = '<div class="page-head"><h1>Tes demandes au support</h1></div><div class="panel"><p class="small muted">Le support de SkanFact se joint en ligne, depuis l\'application.</p></div>';
      return;
    }
    view.innerHTML = '<div id="sup-racine"></div>';
    supportOuvert = bridge.support.dessiner($('#sup-racine'), {
      ecrire: () => ecrireAuSupport('question'),
      choisie: parts && parts[0] ? decodeURIComponent(parts[0]) : null,
      toast: (t, erreur) => toast(t, erreur),
      ouvrirArticle: id => navigate('#/aide/' + id),
    });
  };
  // (plateforme, brique 113) Le groupe : les sociétés de la personne, leurs chiffres lus dans leurs livres au serveur.
  // (1.324.0, revue des modules : « Le groupe ») Jouée par une huilerie de Sfax qui vend son huile à sa société sœur de
  // distribution : additionner les livres comptait deux fois l'huile, et la dette de l'une envers l'autre à la fois « à
  // encaisser » et « à payer ». La page dans la DA des listes : l'en-tête (chemin, phrase), quatre chiffres du groupe sans
  // compter deux fois, les sociétés et ce que chacune a avec ses sœurs (puis le total des livres, ce qui reste entre elles,
  // le groupe), et « Entre tes sociétés » : ce qu'elles se sont vendu, ce qu'elles se doivent selon chacune, l'écart et
  // les pièces qui l'expliquent (la même phrase qu'au Cabinet, KC.phraseEntreSocietes).
  routes.groupe = async () => {
    const tete = `<div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Le groupe</span></div>
      <h1>Le groupe ${info('groupe.page')}</h1><p class="sous">Tes sociétés côte à côte, sans compter deux fois ce qu'elles se vendent entre elles</p></div></div>`;
    const carte = corps => `${tete}<div class="lf mg gr"><div class="cf-carte gr-carte">${corps}</div></div>`;
    $('#view').innerHTML = carte('<p class="small muted">Lecture des chiffres de tes sociétés…</p>');
    let r;
    try { r = await bridge.groupe(); } catch (e) {
      $('#view').innerHTML = carte(`<p>${h(plainError(e))}</p><button class="btn" id="gr-reessayer">Réessayer</button>`);
      $('#gr-reessayer').onclick = () => render(true);
      return;
    }
    const KC = window.SkanCompta;
    const unite = devise => (devise === 'TND' ? 'DT' : devise);
    const argent = (v, devise) => C.money(Number(v), unite(devise));
    const nul = v => Math.abs(Number(v) || 0) < 0.0005;
    const COLONNES = [['caMois', 'CA du mois (HT)'], ['caExercice', 'CA de l\'exercice (HT)'], ['aEncaisser', 'À encaisser'], ['aPayer', 'À payer'], ['tresorerie', 'Trésorerie']];
    const nomDe = id => (r.societes.find(s => s.id === id) || {}).raisonSociale || '—';
    const ouvrir = (id, texte) => `<button type="button" class="link-add" data-groupe-ouvrir="${h(id)}" title="Ouvrir ${h(nomDe(id))}">${h(texte)}</button>`;
    const plusieurs = r.totaux.length > 1;
    const lignes = r.societes.map(s => {
      if (!s.chiffres) return `<tr data-societe="${h(s.id)}"><td>${ouvrir(s.id, s.raisonSociale)}</td><td colspan="${COLONNES.length}" class="small muted">${h(s.motif || '')}</td></tr>`;
      const ligne = `<tr data-societe="${h(s.id)}"><td>${ouvrir(s.id, s.raisonSociale)}</td>${COLONNES.map(([k]) => `<td class="r nw">${h(argent(s.chiffres[k], s.devise))}</td>`).join('')}</tr>`;
      // Ce que la société a avec ses sœurs, sous sa ligne : une partie de ses chiffres, pas une autre société.
      const dont = s.entreSocietes && COLONNES.some(([k]) => !nul(s.entreSocietes[k]))
        ? `<tr class="gr-dont" data-dont="${h(s.id)}"><td>dont avec tes sociétés</td>${COLONNES.map(([k]) => `<td class="r nw">${k === 'tresorerie' || nul(s.entreSocietes[k]) ? '—' : h(argent(s.entreSocietes[k], s.devise))}</td>`).join('')}</tr>` : '';
      return ligne + dont;
    }).join('');
    const pied = r.totaux.map(t => {
      const de = plusieurs ? ` (${h(unite(t.devise))})` : '';
      const interne = COLONNES.some(([k]) => !nul(t.entreSocietes[k]));
      const total = (libelle, cle) => `<tr class="total-row gr-total"><td><strong>${libelle}${de}</strong></td>${COLONNES.map(([k]) => `<td class="r nw"><strong>${h(argent(t[cle][k], t.devise))}</strong></td>`).join('')}</tr>`;
      // Rien entre les sociétés : le total des livres est le groupe, une seule ligne le dit.
      if (!interne) return total('Total du groupe', 'chiffres');
      return `<tr class="gr-livres"><td>Total des livres${de}</td>${COLONNES.map(([k]) => `<td class="r nw">${h(argent(t.chiffres[k], t.devise))}</td>`).join('')}</tr>`
        + `<tr class="gr-moins"><td>Moins ce qui reste entre tes sociétés</td>${COLONNES.map(([k]) => `<td class="r nw">${nul(t.entreSocietes[k]) ? '—' : `− ${h(argent(t.entreSocietes[k], t.devise))}`}</td>`).join('')}</tr>`
        + total('Le groupe, sans compter deux fois', 'groupe');
    }).join('');
    // Les quatre chiffres du groupe, par devise (on n'additionne jamais deux devises).
    const avecChiffres = r.societes.filter(s => s.chiffres).length;
    const chiffre = (l, v, sous, aide) => `<div class="mg-chiffre"><span class="mu">${l}${aide ? ' ' + info(aide) : ''}</span><b>${v}</b><small>${sous}</small></div>`;
    const resume = r.totaux.map(t => `<div class="cf-carte mg-resume gr-resume" data-devise="${h(t.devise)}">`
      + chiffre(`Vendu par le groupe${plusieurs ? ` (${h(unite(t.devise))})` : ''}`, h(argent(t.groupe.caExercice, t.devise)),
        nul(t.entreSocietes.caExercice) ? 'hors taxes, sur l\'exercice de chaque société' : `hors taxes, sur l'exercice, sans les ${h(argent(t.entreSocietes.caExercice, t.devise))} vendus entre tes sociétés`, 'groupe.entre')
      + chiffre('Ce que les clients doivent', h(argent(t.groupe.aEncaisser, t.devise)),
        nul(t.entreSocietes.aEncaisser) ? 'encore à encaisser' : `sans les ${h(argent(t.entreSocietes.aEncaisser, t.devise))} que tes sociétés se doivent`)
      + chiffre('Ce que le groupe doit', h(argent(t.groupe.aPayer, t.devise)),
        nul(t.entreSocietes.aPayer) ? 'encore à payer aux fournisseurs' : 'aux fournisseurs du dehors, sans ce que tes sociétés se doivent')
      + chiffre('Trésorerie', h(argent(t.groupe.tresorerie, t.devise)), `la banque et la caisse de ${h(pl(avecChiffres, 'société'))}`)
      + '</div>').join('');
    // Entre tes sociétés : ce qu'elles se sont vendu, ce qu'elles se doivent selon chacune, l'écart et ses pièces.
    const devises = new Map(r.societes.map(s => [s.id, s.devise]));
    const ventes = (r.ventes || []).length ? `<div class="gr-ventes"><h3>Ce qu'elles se sont vendu sur l'exercice (HT)</h3><ul>${r.ventes.map(v =>
      `<li data-vente="${h(v.de)}:${h(v.vers)}">${h(v.deNom)} → ${h(v.versNom)} : <b class="nw">${h(argent(v.caExercice, devises.get(v.de) || 'TND'))}</b></li>`).join('')}</ul></div>` : '';
    const paire = p => {
      const dev = p.devise, a = x => argent(x, dev);
      const pieces = p.pieces.map(x => `<li>${h(KC.phraseEntreSocietes(x, nomDe, a))}</li>`).join('');
      const etat = nul(p.ecart)
        ? '<p class="small ligne-ok"><span aria-hidden="true">✓</span> Les deux livres disent le même montant.</p>'
        : `<p class="small warn-text gr-ecart">Écart de <b class="nw">${h(a(Math.abs(Number(p.ecart))))}</b>${pieces ? ' :' : '.'}</p>${pieces ? `<ul class="small gr-pieces">${pieces}</ul>` : ''}${
          Number(p.autres) ? `<p class="small muted">… et ${h(pl(Number(p.autres), 'autre pièce'))}.</p>` : ''}${nul(p.reste) ? '' : `<p class="small muted gr-reste">Le reste de l'écart (${h(a(Math.abs(Number(p.reste))))}) ne vient d'aucune pièce : un règlement noté d'un seul côté, ou une écriture passée sans la fiche de la société.</p>`}`;
      return `<div class="gr-paire" data-paire="${h(p.creancier)}:${h(p.debiteur)}"><h3>Ce que ${h(p.debiteurNom)} doit à ${h(p.creancierNom)}</h3>
        <div class="gr-deux"><span>Selon ${h(p.creancierNom)} <b class="nw">${h(a(p.selonCreancier))}</b></span><span>Selon ${h(p.debiteurNom)} <b class="nw">${h(a(p.selonDebiteur))}</b></span></div>
        ${etat}${nul(p.ecart) ? '' : `<div class="inline">${ouvrir(p.creancier, `Ouvrir ${p.creancierNom}`)}${ouvrir(p.debiteur, `Ouvrir ${p.debiteurNom}`)}</div>`}</div>`;
    };
    const entre = (r.ventes || []).length || (r.paires || []).length
      ? `${ventes}${(r.paires || []).map(paire).join('')}`
      : '<p class="small">Aucune de tes sociétés n\'est cliente ou fournisseur d\'une autre : il n\'y a rien à retirer du total.</p>';
    $('#view').innerHTML = `${tete}
      <div class="lf mg gr">
        ${resume}
        <div class="cf-carte gr-carte" id="groupe-tableau"><h2>Tes sociétés, au ${h(C.fmtDate(r.jour))}</h2>
          <div class="scroll-x"><table class="list"><thead><tr><th>Société</th>${COLONNES.map(([, l]) => `<th class="r">${h(l)}</th>`).join('')}</tr></thead>
            <tbody>${lignes}</tbody><tfoot>${pied}</tfoot></table></div>
          <p class="small muted">Les chiffres viennent des livres de chaque société : le chiffre d'affaires hors taxes (comptes 70), ce que les clients doivent encore (411), ce qui reste à payer aux fournisseurs (401), la banque et la caisse (classe 5). Deux devises ne s'additionnent pas : chacune a son total.</p>
        </div>
        <div class="cf-carte gr-carte" id="gr-entre"><h2>Entre tes sociétés ${info('groupe.entre')}</h2>${entre}
          <p class="small muted">Une société se reconnaît parmi les clients et les fournisseurs d'une autre à son matricule fiscal (ou, sans matricule sur la fiche, à son nom exact). Ton comptable lit la même chose dans le dossier de chacune.</p></div>
      </div>`;
    $$('[data-groupe-ouvrir]').forEach(b => b.onclick = async () => {
      if (!await leaveOk()) return;
      toast('Ouverture de la société…');
      try { await bridge.switchDossier(b.dataset.groupeOuvrir); } catch (e) { toast(plainError(e), true); }
    });
  };
  // (1.296.0, revue des modules : « Les statistiques ») La page dans la DA des listes, jouée comme une quincaillerie qui
  // facture les chantiers et vend au comptoir : l'en-tête (chemin, phrase, Exporter), quatre chiffres de la période dans une
  // carte — ce qui est vendu, ce qui est entré, ce qui est gagné, ce qui est acheté, chacun comparé à la même période de
  // l'an dernier —, puis quatre onglets : Ventes, Devis, Clients, Achats. Le taux d'acceptation et l'entonnoir des devis
  // vivent ici (Skander, 03/11/2026), la répartition des achats aussi (Skander, 30/10/2026). La période se choisit à
  // droite des onglets, comme l'année des Marges.
  const STATS_TABS = [['ventes', 'Ventes'], ['devis', 'Devis'], ['clients', 'Clients'], ['achats', 'Achats']];
  routes.stats = () => {
    const cur = company().currency;
    const s = statsState;
    // (COLLAB-25) Un rôle qui ne lit pas les achats (le commercial) n'a ni leur onglet, ni leur tuile, ni la marge, qui en
    // dépend : « 0,000 DT » et « Aucun achat » diraient faux.
    const sansAchats = pageCachee('achats'), sansMarge = pageCachee('marges');
    const onglets = STATS_TABS.filter(t => t[0] !== 'achats' || !sansAchats);
    if (!onglets.some(t => t[0] === s.tab)) s.tab = 'ventes';
    s.pagesF = s.pagesF || {}; s.pagesC = s.pagesC || {};
    // Les années d'un commerce qui n'a encore que des achats comptent aussi : l'onglet Achats a des chiffres.
    const years = Array.from(new Set(data.documents.map(d => (d.date || '').slice(0, 4))
      .concat((data.purchases || []).map(p => (p.date || '').slice(0, 4))).filter(Boolean)
      .concat([C.today().slice(0, 4)]))).sort().reverse();
    if (!years.includes(s.year)) s.year = years[0];
    const QUARTERS = [['1', '1ᵉʳ trimestre · janv.–mars'], ['2', '2ᵉ trimestre · avr.–juin'], ['3', '3ᵉ trimestre · juil.–sept.'], ['4', '4ᵉ trimestre · oct.–déc.']];
    const choix = (id, label, opts, val) => `<label class="sel"${id === 's-n' && s.kind === 'annee' ? ' hidden' : ''} id="${id}-l"><select id="${id}" aria-label="${h(label)}">${opts.map(([v, l]) => `<option value="${h(v)}" ${v === val ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>${lfIc('bas', 14)}</label>`;

    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Statistiques</span></div><h1>Statistiques</h1><p class="sous">Ce que tu vends, ce qui rentre, ce que tu gagnes et ce que tu achètes</p></div>
        <div class="actions mg-act"><button class="btn" id="s-export">Exporter</button></div></div>
      <div class="lf mg sx">
        <div class="cf-carte mg-resume" id="s-resume"></div>
        <div class="mg-barre"><div class="pa-seg" id="s-tabs" role="tablist" aria-label="Les statistiques">${onglets.map(([id, label]) =>
          `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === s.tab}" class="${id === s.tab ? 'active' : ''}">${label}</button>`).join('')}</div>
          <div class="sx-periode">${choix('s-kind', 'Période analysée', [['annee', 'Année entière'], ['trimestre', 'Trimestre'], ['mois', 'Mois']], s.kind)}
            ${choix('s-year', 'Année', years.map(y => [y, y]), s.year)}
            ${choix('s-n', 'Mois ou trimestre', [], s.n)}</div></div>
        <div class="cf-carte"><div class="cf-onglet" id="s-body"></div></div>
      </div>`;

    const fillN = () => {
      const sel = $('#s-n');
      $('#s-n-l').hidden = s.kind === 'annee';
      if (s.kind === 'annee') return;
      const opts = s.kind === 'trimestre' ? QUARTERS : MONTHS.map((m, i) => [String(i + 1), m]);
      if (!opts.some(o => o[0] === s.n)) s.n = opts[0][0];
      sel.innerHTML = opts.map(([v, l]) => `<option value="${v}" ${v === s.n ? 'selected' : ''}>${h(l)}</option>`).join('');
    };

    // La comparaison d'un chiffre à la même période de l'an dernier : « ▲ 12 % sur 2025 ». Rien l'an dernier, rien à
    // comparer — et on le dit, plutôt qu'un « + 100 % » qui ne veut rien dire. Un achat qui monte n'est ni bien ni mal :
    // sa flèche reste grise.
    const compare = (now, before, an, neutre) => {
      if (!before) return `rien à comparer en ${an}`;
      const d = Math.round((now - before) / Math.abs(before) * 100);
      return `<span class="delta ${neutre ? '' : d > 0 ? 'up' : d < 0 ? 'down' : ''}" title="${h(`Même période en ${an} : ${C.money(before, cur)}`)}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)} %</span> sur la même période de ${an}`;
    };
    const chiffre = (id, lbl2, val, sous, ton, bulle, aller) => `<div class="mg-chiffre" id="${id}"${aller ? ` data-aller="${aller}" role="button" tabindex="0"` : ''}><span class="mu">${lbl2}${bulle ? ' ' + info(bulle) : ''}</span><b class="${ton || ''}">${val}</b><small>${sous}</small></div>`;
    const section = (id, titre, bulle, corps, tete) => `<section class="sx-s" id="${id}"><div class="section-head"><h2>${titre}${bulle ? ' ' + info(bulle) : ''}</h2>${tete || ''}</div>${corps}</section>`;
    const vide = (titre, phrase) => `<div class="mg-vide">${lfIc('recherche', 24, 1.6)}<b>${titre}</b><span>${phrase}</span></div>`;

    const draw = dansUnLot(() => {
      const now = C.today();
      const p = C.periodBounds(s.kind, s.year, s.n, now);
      const an = p.year - 1;
      const cur1 = C.salesTotals(data, company(), p.from, p.to);
      const prev = C.salesTotals(data, company(), p.prev.from, p.prev.to);
      const canaux = C.ventesParCanal(data, company(), p.from, p.to);
      const enc = C.encaisseSur(data, company(), p.from, p.to);
      const encPrev = C.encaisseSur(data, company(), p.prev.from, p.prev.to);
      // La marge de la page Marges, sur la même période : le même calcul (`marginBy`), le même chiffre.
      const lignesMarge = C.marginBy(data, company(), p.from, p.to, 'client', 0);
      const vendu = C.round3(lignesMarge.reduce((a, r) => a + r.revenue, 0));
      const marge = C.round3(lignesMarge.reduce((a, r) => a + r.margin, 0));
      const margeIncomplete = lignesMarge.some(r => !r.complete);
      const ach = C.achatsRepartis(data, company(), p.from, p.to);
      const achPrev = C.achatsRepartis(data, company(), p.prev.from, p.prev.to);
      const aging = C.agedReceivables(data, company(), now);

      $('#s-resume').innerHTML =
        // (1.323.0) Le chiffre d'affaires du comptable (ses comptes 70) : la revente d'un bien n'y est pas, la carte le dit.
        chiffre('s-c-ventes', 'Vendu HT', montantU(cur1.ht, cur), `${compare(cur1.ht, prev.ht, an)}${cur1.cession.biens.length ? `<span class="mu" id="s-c-hors">hors revente d'un bien : ${h(C.money(cur1.cession.ht, cur))}</span>` : ''}`, '', 'stat.ca', 'ventes')
        // Ce qui est entré ne se compare pas seulement à l'an dernier : ce qui reste dû aujourd'hui se lit à côté (l'onglet
        // Clients le range par retard).
        + chiffre('s-c-encaisse', 'Encaissé', montantU(enc.montant, cur), aging.total > 0.0005 ? `${pl(enc.reglements, 'règlement')} · <span class="ambre">${h(C.money(aging.total, cur))} encore dus</span>` : compare(enc.montant, encPrev.montant, an), '', 'stat.encaisse', 'clients')
        + chiffre('s-c-marge', 'Marge estimée', lignesMarge.length ? `${montantU(marge, cur)}${margeIncomplete ? ' <span class="u" title="Des articles n\'ont pas de coût connu : la marge est surestimée">≈</span>' : ''}` : '—',
          // (1.390.103, revue du 30/11, UXE-2) La réserve se LIT, pas seulement au survol (qui n'existe pas au téléphone).
          lignesMarge.length ? `${vendu ? `${pct(Math.round(marge / vendu * 1000) / 10)} % de ce qui est vendu` : ''}${margeIncomplete ? ' · <span class="ambre" id="s-c-marge-sur">surestimée : des articles n\'ont pas de coût</span>' : ''} · voir les marges` : 'aucune vente sur la période', marge < 0 ? 'rouge' : '', 'stat.marge', 'marges')
        + chiffre('s-c-achats', 'Acheté HT', montantU(ach.ht, cur), compare(ach.ht, achPrev.ht, an, true), '', 'stat.achats', 'achats');
      if (sansMarge && $('#s-c-marge')) $('#s-c-marge').remove();
      if (sansAchats && $('#s-c-achats')) $('#s-c-achats').remove();
      $$('#s-resume [data-aller]').forEach(el => {
        const aller = () => { if (el.dataset.aller === 'marges') { navigate('#/marges'); return; } s.tab = el.dataset.aller; draw(); };
        el.onclick = aller;
        el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aller(); } };
      });
      $$('#s-tabs [data-tab]').forEach(b => { const on = b.dataset.tab === s.tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });

      const body = $('#s-body');
      if (s.tab === 'ventes') body.innerHTML = ongletVentes(p, cur1, canaux, now);
      else if (s.tab === 'devis') body.innerHTML = ongletDevis(p, now);
      else if (s.tab === 'clients') body.innerHTML = ongletClients(p, aging, now);
      else body.innerHTML = ongletAchats(p, ach, achPrev, an);
      $$('tr.clickable[data-client]', body).forEach(tr => tr.onclick = () => navigate('#/client/' + tr.dataset.client));
      $$('tr.clickable[data-fournisseur]', body).forEach(tr => tr.onclick = () => navigate('#/fournisseur/' + tr.dataset.fournisseur));
      if ($('#s-goal')) $('#s-goal').onclick = () => askGoal(draw);
      if ($('#s-sx-f')) bindPager($('#s-sx-f'), s.pagesF, () => draw(), '#s-sx-f');
      if ($('#s-sx-c')) bindPager($('#s-sx-c'), s.pagesC, () => draw(), '#s-sx-c');
      $('#s-export').onclick = async () => {
        const funnel = C.quoteFunnel(data, company(), p.from, p.to, now);
        const rows = statsCsvRows(p, cur1, prev, funnel, aging, C.topItems(data, company(), p.from, p.to, 8), C.topClients(data, company(), p.from, p.to, 8),
          C.clientMovement(data, company(), p.from, p.to, company().dormantDays || 180, now), C.payerRanking(data, company(), 5),
          C.objectiveProgress(company().revenueTarget, C.salesTotals(data, company(), `${p.year}-01-01`, `${p.year}-12-31`).ht, now, p.year),
          { canaux, enc, marge: sansMarge ? null : marge, vendu, margeIncomplete, ach: sansAchats ? null : ach, refus: C.motifsDeRefus(data, company(), p.from, p.to) });
        const cols = [{ key: 'section', label: 'Rubrique' }, { key: 'label', label: 'Libellé' }, { key: 'value', label: 'Valeur' }];
        const name = `statistiques-${p.kind === 'annee' ? p.year : `${p.year}-${p.kind}${p.n}`}.csv`;
        const f = await bridge.saveText(name, C.toCsv(rows, cols));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
    });

    // (1.323.0) La revente d'un bien de la période, dite sous les ventes : chaque bien, ses pièces, son HT. Ce n'est pas une
    // vente du métier : le comptable la passe aux produits des cessions (775), et aucun chiffre de la page ne la compte, sauf
    // la TVA collectée. Le bien s'ouvre sur sa fiche, où se lit ce que la revente a laissé.
    function ligneCession(cs) {
      if (!cs.biens.length) return '';
      const bien = b => `${b.assetId && (data.assets || []).some(a => a.id === b.assetId) ? `<a href="#/immo/${h(b.assetId)}">${h(b.label)}</a>` : `<b>${h(b.label)}</b>`} (${h(b.pieces.map(x => x.number || C.fmtDate(x.date)).join(', '))}), ${h(C.money(b.ht, cur))} HT`;
      return `<p class="small sx-note" id="s-cession">${cs.biens.length > 1 ? 'Ces reventes ne sont pas des ventes' : 'Cette revente n\'est pas une vente'} de ton métier : ${cs.biens.map(bien).join(' ; ')}. Ton comptable ${cs.biens.length > 1 ? 'les' : 'la'} passe à part, aux produits des cessions (775) : ${cs.biens.length > 1 ? 'elles ne sont' : 'elle n\'est'} dans aucun chiffre de cette page, sauf la TVA collectée. ${info('stat.cession')}</p>`;
    }

    function ongletVentes(p, cur1, canaux, now) {
      const series = C.revenueByMonth(data, company(), `${p.year}-01-01`, `${p.year}-12-31`);
      const seriesPrev = C.revenueByMonth(data, company(), `${p.year - 1}-01-01`, `${p.year - 1}-12-31`);
      const anPrecedentVide = !seriesPrev.some(x => Number(x.ht));
      series.forEach(x => { x.off = x.month < p.from.slice(0, 7) || x.month > p.to.slice(0, 7); });
      const items = C.topItems(data, company(), p.from, p.to, 8);
      const clients = C.topClients(data, company(), p.from, p.to, 8);
      const yearHT = C.salesTotals(data, company(), `${p.year}-01-01`, `${p.year}-12-31`).ht;
      const obj = C.objectiveProgress(company().revenueTarget, yearHT, now, p.year);
      const itemMax = items.length ? Math.max(...items.map(x => x.ht), 1) : 1;
      const clientMax = clients.length ? Math.max(...clients.map(x => x.ht), 1) : 1;
      const objectif = obj ? `<div class="sx-obj"><div class="gauge"><div class="g-bar"><i style="width:${Math.min(100, Math.max(0, obj.pct))}%"></i><span class="g-mark" style="inset-inline-start:${Math.min(100, obj.expectedPct)}%" title="Où tu devrais en être aujourd'hui"></span></div>
          <div class="g-legend"><span><strong>${C.money(obj.ht, cur)}</strong> réalisés en ${p.year} · ${frChiffre(obj.pct)}\u00a0% de l'objectif</span><span class="muted">objectif ${C.money(obj.goal, cur)}</span></div></div>
          <p class="small ${obj.ahead >= 0 ? 'ok-text' : 'warn-text'}">${obj.ahead >= 0 ? `En avance de ${C.money(obj.ahead, cur)} sur le rythme de l'année.` : `En retard de ${C.money(-obj.ahead, cur)} sur le rythme de l'année.`}
            ${obj.remaining > 0 ? ` Il reste ${C.money(obj.remaining, cur)} à facturer, soit ${C.money(obj.perMonth, cur)} par mois sur les ${obj.monthsLeft} mois restants.` : ' Objectif atteint.'}</p></div>`
        : '';
      const ligneCanal = (nom, c) => `<tr><td><b>${nom}</b></td><td class="r">${c.pieces}${c.avoirs ? `<small class="mu sx-avoirs">et ${pl(c.avoirs, 'avoir')}</small>` : ''}</td><td class="r">${lfMontant(c.ht, cur)}</td><td class="r">${c.pieces ? lfMontant(c.panier, cur) : '<span class="mu">—</span>'}</td></tr>`;
      const comptoir = canaux.comptoir.pieces || canaux.comptoir.avoirs;
      return section('s-mois', `Mois par mois — ${p.year}`, 'stat.chart', `${compareChart(series, anPrecedentVide ? [] : seriesPrev)}
          <div class="legend"><span><i style="background:var(--primary)"></i>${h(p.label)}</span>${p.kind === 'annee' ? '' : `<span><i style="background:var(--primary);opacity:.28"></i>reste de ${p.year}</span>`}${anPrecedentVide ? '' : `<span><i style="background:#9aa7b4;opacity:.6"></i>${p.year - 1}</span>`}</div>
          ${objectif}`,
          `<button class="btn btn-sm" id="s-goal">${obj ? 'Changer l\'objectif…' : 'Se fixer un objectif…'}</button>`)
        + section('s-canaux', comptoir ? 'Factures et comptoir' : 'Les factures', 'stat.canaux', `<div class="lf-tab scroll-x"><table class="list lf-table" data-sans-cartes><thead><tr><th>Vendu par</th><th class="r">Pièces</th><th class="r">HT</th><th class="r">Panier moyen HT</th></tr></thead><tbody>
            ${ligneCanal('Factures', canaux.factures)}${comptoir ? ligneCanal('Tickets de caisse', canaux.comptoir) : ''}</tbody>
            <tfoot><tr><td><span class="pied-t"><b>${h(p.label.charAt(0).toUpperCase() + p.label.slice(1))}</b></span></td><td class="r m">${cur1.invoices}</td><td class="r m">${lfMontant(cur1.ht, cur)}</td><td></td></tr></tfoot></table></div>
          <p class="small mu sx-note" id="s-tva">TVA collectée sur la période : <b>${h(C.money(cur1.tvaCollectee, cur))}</b>, avoirs déduits${Math.abs(cur1.cession.tva) > 0.0005 ? `, dont ${h(C.money(cur1.cession.tva, cur))} sur la revente d'un bien` : ''}. Ce que tu reverses vraiment (moins la TVA de tes achats et ton crédit) se lit dans Comptabilité › Le mois. ${info('stat.vat')}</p>
          ${ligneCession(cur1.cession)}`)
        + `<div class="sx-deux">${section('s-items', 'Ce qui se vend le mieux', 'stat.items', items.length ? `<ul class="rank">${items.map(x => `<li><span class="name">${h(x.label)}</span><span class="bar"><i style="width:${largeurRang(x.ht, itemMax)}%"></i></span><span class="amt">${C.money(x.ht, cur)}</span></li>`).join('')}</ul>
            <p class="small mu sx-note">Regroupées par libellé, remises comprises.${items.some(x => x.acomptes) ? ' Un acompte facturé a sa ligne, le mois où il est facturé ; le mois du solde, sa déduction vient en moins de cette ligne.' : ''}</p>` : vide('Aucune vente sur cette période', 'Le classement se remplit dès la première facture émise.'))}
          ${section('s-clients', 'Meilleurs clients (HT)', 'stat.clients', clients.length ? `<ul class="rank">${clients.map(x => `<li><a class="name" href="${lienDuRang(x)}">${h(x.name)}</a><span class="bar"><i style="width:${largeurRang(x.ht, clientMax)}%"></i></span><span class="amt">${C.money(x.ht, cur)}</span></li>`).join('')}</ul>
            ${clients.length > 1 ? `<p class="small ${clients[0].ht / Math.max(1, cur1.ht) > 0.5 ? 'warn-text' : 'mu'} sx-note">${h(clients[0].name)} pèse ${Math.round(clients[0].ht / Math.max(1, cur1.ht) * 100)} % du chiffre d'affaires.${clients[0].ht / Math.max(1, cur1.ht) > 0.5 ? ' C\'est beaucoup : perdre ce client ferait très mal.' : ''}</p>` : ''}`
            : vide('Aucun client facturé sur cette période', 'Le classement se remplit dès la première facture émise.'))}</div>`;
    }

    function ongletDevis(p, now) {
      const funnel = C.quoteFunnel(data, company(), p.from, p.to, now);
      const refus = C.motifsDeRefus(data, company(), p.from, p.to);
      if (!funnel.total) return vide('Aucun devis émis sur cette période', 'Le taux d\'acceptation se lit dès qu\'un devis envoyé a reçu sa réponse.');
      const funMax = Math.max(1, funnel.accepted, funnel.refused, funnel.expired, funnel.pending);
      const nbRefus = refus.reduce((a, x) => a + x.count, 0);
      const premier = refus.find(x => !x.sans);
      return section('s-entonnoir', `Ce que sont devenus les ${pl(funnel.total, 'devis', 'devis')} de la période`, 'stat.funnel', `<div class="lf-tab scroll-x"><table class="list lf-table" data-sans-cartes><thead><tr><th>Issue</th><th class="r">Devis</th><th class="r">Montant TTC</th><th class="mg-barre-h"><span class="vh">Part</span></th></tr></thead><tbody>
            ${[['Acceptés', funnel.accepted, funnel.acceptedAmount, 'ok'], ['Refusés', funnel.refused, funnel.refusedAmount, 'bad'],
               ['Expirés sans réponse', funnel.expired, funnel.expiredAmount, 'warn'], ['Encore en attente', funnel.pending, funnel.pendingAmount, 'neutral']]
              .map(([l, n2, amt, cls]) => `<tr><td><b>${l}</b></td><td class="r">${n2}</td><td class="r">${lfMontant(amt, cur)}</td><td class="mg-barre"><span class="bar"><i class="f-${cls}" style="width:${Math.round(n2 / funMax * 100)}%"></i></span></td></tr>`).join('')}
          </tbody></table></div>
          <p class="small mu sx-note" id="s-taux">Taux d'acceptation : <strong>${funnel.rate == null ? '—' : funnel.rate + ' %'}</strong> (sur les devis tranchés : ceux qui attendent ne le font pas baisser).
            ${funnel.replyDelay == null ? '' : `Délai moyen entre le devis et sa première facture : <strong>${pl(funnel.replyDelay, 'jour')}</strong>.`}${funnel.expired ? ` <a href="#/devis">${pl(funnel.expired, 'devis', 'devis')} sans réponse : une relance suffit souvent.</a>` : ''}</p>`)
        + (nbRefus ? section('s-refus', 'Pourquoi les clients refusent', 'stat.refus', `<div class="lf-tab scroll-x"><table class="list lf-table" data-sans-cartes><thead><tr><th>Motif noté</th><th class="r">Devis</th><th class="r">Montant TTC</th></tr></thead><tbody>
            ${refus.map(x => `<tr><td>${x.sans ? '<span class="mu">Sans motif noté</span>' : `<b>${h(x.label)}</b>`}</td><td class="r">${x.count}</td><td class="r">${lfMontant(x.ttc, cur)}</td></tr>`).join('')}</tbody></table></div>
          ${premier && premier.count * 2 >= nbRefus && nbRefus > 1 ? `<p class="small sx-note">« ${h(premier.label)} » revient dans ${premier.count} refus sur ${nbRefus}.</p>` : ''}`) : '');
    }

    function ongletClients(p, aging, now) {
      const mvt = C.clientMovement(data, company(), p.from, p.to, company().dormantDays || 180, now);
      const payers = C.payerRanking(data, company(), 5);
      const factures = data.documents.some(d => d.type === 'facture' && d.number);
      const dus = aging.total ? `<div class="lf-tab scroll-x"><table class="list lf-table" data-sans-cartes><thead><tr><th>Retard</th><th class="r">Factures</th><th class="r">Montant</th></tr></thead><tbody>
            ${aging.buckets.map(b => `<tr class="${b.min >= 61 && b.amount ? 'warn-text' : ''}"><td>${h(b.label)}</td><td class="r">${b.count || '—'}</td><td class="r">${b.amount ? lfMontant(b.amount, cur) : '—'}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td><span class="pied-t"><b>Total dû aujourd'hui</b><span>toutes périodes confondues</span></span></td><td></td><td class="r m">${lfMontant(aging.total, cur)}</td></tr></tfoot></table></div>
          <p class="small mu sx-note">Au-delà de 90 jours, une créance devient difficile à recouvrer : c'est le moment d'une relance écrite. <a href="#/relances" id="s-relances">Voir les relances</a></p>`
        // Une phrase rassurante se vérifie sur un univers non vide (10.12.0) : « tout est encaissé » félicitait quelqu'un
        // qui n'avait jamais émis une facture.
        : factures ? vide('Rien en attente de paiement', 'Tout est encaissé.') : vide('Aucune facture émise pour l\'instant', 'Il n\'y a rien à encaisser.');
      const nouveaux = mvt.nouveaux.length ? `<table class="list lf-table" data-sans-cartes><thead><tr><th>Client</th><th class="sx-date">Première facture</th><th class="r">HT sur la période</th></tr></thead><tbody>
            ${mvt.nouveaux.slice(0, 8).map(x => `<tr class="clickable" data-client="${h(x.clientId)}"><td class="cl"><span class="cl-i">${pastilleClient(x.clientId, x.name)}<span><b>${h(x.name)}</b></span></span></td><td class="sx-date">${C.fmtDate(x.since)}</td><td class="r">${lfMontant(x.ht, cur)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="small mu sx-note">Aucun nouveau client sur cette période.</p>';
      const dormants = mvt.dormants.length ? `<table class="list lf-table" data-sans-cartes><thead><tr><th>Client</th><th>Dernière pièce</th><th class="r">Silence</th></tr></thead><tbody>
            ${mvt.dormants.slice(0, 8).map(x => `<tr class="clickable" data-client="${h(x.clientId)}"><td class="cl"><span class="cl-i">${pastilleClient(x.clientId, x.name)}<span><b>${h(x.name)}</b></span></span></td><td>${C.fmtDate(x.last)}</td><td class="r">${x.days} j</td></tr>`).join('')}</tbody></table>
          <p class="small mu sx-note">Un appel suffit parfois : ce sont des clients qui te connaissent déjà.</p>`
        : '<p class="small mu sx-note">Aucun client endormi. Tu les fais tous travailler.</p>';
      const delai = C.delaiJours(company().paymentTermsDays, 30);
      const payeurs = payers.tous.length === 1 ? `<p class="sx-note">Un seul client a soldé une facture : <a href="#/client/${h(payers.tous[0].clientId)}">${h(payers.tous[0].name)}</a>, en ${pl(payers.tous[0].delay, 'jour')} en moyenne. Le classement viendra avec le deuxième.</p>`
        : payers.tous.length ? `<div class="sx-deux sx-payeurs">
            <div><h3 class="sub-h">Les plus rapides</h3><ul class="rank plain">${payers.rapides.map(x => `<li><a class="name" href="#/client/${h(x.clientId)}">${h(x.name)}</a><span class="amt">${x.delay} j</span></li>`).join('')}</ul></div>
            <div><h3 class="sub-h">Les plus lents</h3><ul class="rank plain">${payers.lents.map(x => `<li><a class="name" href="#/client/${h(x.clientId)}">${h(x.name)}</a><span class="amt">${delai && x.delay > delai ? `<span class="warn-text" title="Plus que ton délai annoncé">${x.delay} j</span>` : `${x.delay} j`}</span></li>`).join('')}</ul></div></div>
          <p class="small mu sx-note">Délai moyen entre la date de facture et le dernier paiement, sur les factures soldées. ${delai ? `Ton délai annoncé est de ${pl(delai, 'jour')}.` : 'Tes factures sont payables à réception.'}</p>`
        : vide('Aucune facture soldée pour l\'instant', 'Le classement apparaîtra au premier paiement.');
      return section('s-dus', 'Ce qu\'on te doit', 'stat.aging', dus)
        + section('s-mouvement', 'Nouveaux et endormis', 'stat.mouvement', `<div class="sx-deux"><div><h3 class="sub-h">Nouveaux sur la période (${mvt.nouveaux.length})</h3>${nouveaux}</div>
            <div><h3 class="sub-h">Endormis depuis plus de ${pl(company().dormantDays || 180, 'jour')} (${mvt.dormants.length})</h3>${dormants}</div></div>`)
        + section('s-payeurs', 'Qui paie vite, qui paie tard', 'stat.payeurs', payeurs);
    }

    function ongletAchats(p, ach, achPrev, an) {
      if (!ach.pieces) return vide(`Aucun achat ${p.kind === 'annee' ? 'en ' + p.year : 'sur cette période'}`, (data.purchases || []).length ? 'Choisis une autre période, ou ouvre la liste des achats.' : 'La répartition se remplit dès la première facture d\'achat ou dépense enregistrée.');
      const max = Math.max(1, ...ach.fournisseurs.map(x => Math.abs(x.ht)), ...ach.categories.map(x => Math.abs(x.ht)));
      const ligne = (x, attr) => `<tr${attr}><td class="cl">${attr ? `<span class="cl-i">${pastilleClient(x.supplierId, x.label)}<span><b>${h(x.label)}</b></span></span>` : `<b>${h(x.label)}</b>`}</td><td class="r">${x.pieces}</td><td class="r m${x.ht < 0 ? ' rouge' : ''}">${lfMontant(x.ht, cur)}</td><td class="r sx-part">${ach.ht ? `${pct(Math.round(x.ht / ach.ht * 1000) / 10)} %` : ''}</td><td class="mg-barre"><span class="bar"><i class="f-neutral" style="width:${Math.max(3, Math.round(Math.abs(x.ht) / max * 100))}%"></i></span></td></tr>`;
      const tableau = (id, titre, liste, etat, noun, attr) => {
        const vue = paginate(liste, etat);
        return `<div id="${id}"><div class="lf-tab scroll-x"><table class="list lf-table" data-sans-cartes><thead><tr><th>${titre}</th><th class="r">Pièces</th><th class="r">HT</th><th class="r sx-part">Part</th><th class="mg-barre-h"><span class="vh">Part des achats</span></th></tr></thead><tbody>
            ${vue.rows.map(x => ligne(x, attr(x))).join('')}</tbody>
            <tfoot><tr><td><span class="pied-t"><b>Total</b><span>${pl(liste.length, noun)}</span></span></td><td class="r m">${ach.pieces}</td><td class="r m">${lfMontant(ach.ht, cur)}</td><td class="sx-part"></td><td></td></tr></tfoot></table>
          ${pagerBar(vue.pg, { noun })}</div></div>`;
      };
      return section('s-fournisseurs', 'Par fournisseur', 'stat.achats', tableau('s-sx-f', 'Fournisseur', ach.fournisseurs, s.pagesF, 'fournisseur', x => x.supplierId ? ` class="clickable" data-fournisseur="${h(x.supplierId)}"` : ''),
          `<a class="btn btn-sm" href="#/achats">Voir les achats</a>`)
        + section('s-categories', 'Par catégorie', 'stat.achats-cat', tableau('s-sx-c', 'Catégorie', ach.categories, s.pagesC, 'catégorie', () => ''))
        + `<p class="small mu sx-note">Hors taxes, en ${h(C.normCurrency(cur))}, factures d'achat et dépenses de la période ; un avoir fournisseur vient en moins, un acompte versé n'y est pas (sa facture le reprend). ${achPrev.ht ? `${C.money(achPrev.ht, cur)} sur la même période de ${an}.` : ''}</p>`
        // (1.323.0) Le matériel acheté pour rester (une ligne « immobilisation ») est un achat, mais pas une charge de l'année :
        // le comptable le met au bilan et l'amortit. Les deux chiffres se lisent, l'écart se comprend.
        + (Math.abs(ach.immo) > 0.0005 ? `<p class="small sx-note" id="s-immo">Dont <b>${h(C.money(ach.immo, cur))}</b> de matériel gardé dans l'entreprise : ton comptable le met au bilan et le déduit un peu chaque année (l'amortissement), ce n'est pas une charge de ${p.year}. <a href="#/immos">Voir les immobilisations</a></p>` : '');
    }

    fillN();
    // Une autre période remet les tableaux paginés à leur première page.
    const autrePeriode = () => { s.pagesF.page = 1; s.pagesC.page = 1; draw(); };
    $('#s-kind').onchange = e => { s.kind = e.target.value; fillN(); autrePeriode(); };
    $('#s-year').onchange = e => { s.year = e.target.value; autrePeriode(); };
    $('#s-n').onchange = e => { s.n = e.target.value; autrePeriode(); };
    $$('#s-tabs [data-tab]').forEach(b => b.onclick = () => { s.tab = b.dataset.tab; draw(); });
    draw();
  };

  // Histogramme comparatif : la période en cours devant, la même période l'an dernier derrière.
  function compareChart(series, prev) {
    const W = 640, H = 220, left = 48, bottom = 26, top = 10;
    const vals = series.map(x => x.ht).concat(prev.map(x => x.ht));
    const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
    const span = Math.max(1, hi - lo);
    const slot = (W - left) / Math.max(1, series.length);
    const y = v => top + (H - bottom - top) * (1 - (v - lo) / span);
    const zero = y(0);
    const grid = [0, 0.5, 1].map(f => { const v = lo + span * f; return `<line class="grid" x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="lbl" x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${hi || lo ? short(v) : (f ? '' : '0')}</text>`; }).join('');
    // Sur un mois seul, deux barres à 34 % d'un créneau large de 600 px seraient deux pavés :
    // on plafonne la largeur et on centre la paire dans son créneau.
    const bw = Math.min(slot * 0.34, 52), gap = Math.min(slot * 0.04, 8);
    const bar = (v, x0, cls, title) => `<rect class="${cls}" x="${x0}" width="${bw}" y="${Math.min(y(v), zero)}" height="${Math.max(1, Math.abs(zero - y(v)))}" rx="2"><title>${h(title)}</title></rect>`;
    const bars = series.map((x, i) => {
      const mid = left + i * slot + slot / 2, p = prev[i];
      const cy = company().currency;
      return (p ? bar(p.ht, mid - bw - gap / 2, 'bar-prev', `${p.label} ${p.month.slice(0, 4)} — ${C.money(p.ht, cy)}`) : '')
        + bar(x.ht, p ? mid + gap / 2 : mid - bw / 2, x.off ? 'bar-inv bar-off' : 'bar-inv', `${x.label} ${x.month.slice(0, 4)} — ${C.money(x.ht, cy)}`)
        + `<text class="lbl" x="${mid}" y="${H - 8}" text-anchor="middle">${h(x.label)}</text>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}<line class="axis" x1="${left}" x2="${W}" y1="${zero}" y2="${zero}"/>${bars}</svg>`;
  }

  // Objectif annuel : demandé depuis la page Statistiques, enregistré dans la société.
  // (maquette des Réglages, 14/12/2026) Les objectifs ne règlent aucun document : ils vivent ici, avec la page qu'ils servent.
  // L'objectif de chiffre d'affaires et le délai d'un client « endormi » se règlent dans la même fenêtre.
  function askGoal(after) {
    modal(`<h2>Objectifs et statistiques</h2>
      <p class="small muted">Ces deux réglages ne servent qu'à cette page : ils ne s'impriment nulle part et ne changent aucun calcul de facture.</p>
      <form id="gf"><div class="grid-2">
        ${/* 10.12.0 — « 0 » dans la case se lisait « un objectif de zéro » : vide, il dit « aucun ». */''}
        <label class="field">${lbl(`Objectif annuel HT (${C.normCurrency(company().currency)})`, 'stat.target')}<input type="number" name="target" min="0" step="1" class="num montant" value="${Number(company().revenueTarget) || ''}" placeholder="aucun objectif"></label>
        <label class="field">${lbl('Un client est « endormi » après (jours)', 'stat.dormant')}<input type="number" name="dormantDays" min="1" step="1" class="num" value="${h(company().dormantDays || 180)}"></label>
      </div></form>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => { $('#ok', root).onclick = () => {
        if (!peutEcrireDossier('company')) { toast('Ton rôle ne permet pas de modifier les réglages de l\'entreprise : ils se règlent par le propriétaire ou un administrateur. Rien n\'a été enregistré.', true); return; }
        const v = formValues($('#gf', root));
        const tEl = $('#gf [name="target"]', root), dEl = $('#gf [name="dormantDays"]', root);
        if ((tEl.validity && tEl.validity.badInput) || Number(v.target) < 0) { refus(tEl, 'Un objectif se compte en positif : tape le chiffre d\'affaires HT que tu vises sur l\'année, ou vide la case pour n\'avoir aucun objectif.'); return; }
        if ((dEl.validity && dEl.validity.badInput) || (v.dormantDays !== '' && Number(v.dormantDays) < 1)) { refus(dEl, 'Un client s\'endort après au moins un jour sans achat : tape un nombre de jours, ou vide la case pour revenir à 180.'); return; }
        data.company.revenueTarget = Math.max(0, Number(v.target) || 0);
        data.company.dormantDays = Math.max(1, Number(v.dormantDays) || 180);
        save(true); close(); if (after) after();
        toast(data.company.revenueTarget ? 'Objectifs enregistrés' : 'Objectifs enregistrés, sans objectif de chiffre d\'affaires');
      }; });
  }

  // Export CSV de la page : une ligne par chiffre, pour reprise dans un tableur.
  // (1.296.0) `plus` : ce que la page montre de plus depuis sa revue — le comptoir, l'encaissé, la marge, les achats répartis,
  // les motifs de refus. L'export dit ce que la page dit.
  function statsCsvRows(p, cur1, prev, funnel, aging, items, clients, mvt, payers, obj, plus) {
    const cur = company().currency;
    const m = n => C.money(n, cur);
    const rows = [
      { section: 'Période', label: 'Analysée', value: p.label },
      { section: 'Période', label: 'Du', value: p.from }, { section: 'Période', label: 'Au', value: p.to },
      { section: 'Ventes', label: 'Chiffre d\'affaires HT', value: m(cur1.ht) },
      { section: 'Ventes', label: 'Chiffre d\'affaires HT — même période l\'an dernier', value: m(prev.ht) },
      { section: 'Ventes', label: 'TVA collectée', value: m(cur1.tvaCollectee) },
      ...(cur1.cession.biens.length ? [{ section: 'Ventes', label: 'Dont TVA sur la revente d\'un bien', value: m(cur1.cession.tva) }] : []),
      { section: 'Ventes', label: 'Total TTC', value: m(cur1.ttc) },
      { section: 'Ventes', label: 'Factures émises', value: cur1.invoices },
      { section: 'Ventes', label: 'Panier moyen HT', value: m(cur1.avgTicket) },
      ...(plus ? [
        { section: 'Ventes', label: 'Dont factures', value: `${m(plus.canaux.factures.ht)} (${pl(plus.canaux.factures.pieces, 'facture')})` },
        { section: 'Ventes', label: 'Dont tickets de caisse', value: `${m(plus.canaux.comptoir.ht)} (${pl(plus.canaux.comptoir.pieces, 'ticket')})` },
        { section: 'Encaissements', label: 'Encaissé sur la période', value: `${m(plus.enc.montant)} (${pl(plus.enc.reglements, 'règlement')})` },
        ...(plus.marge == null ? [] : [{ section: 'Marge', label: 'Marge estimée', value: `${m(plus.marge)}${plus.margeIncomplete ? ' (surestimée : des coûts manquent)' : ''}` }]),
        ...cur1.cession.biens.map(b => ({ section: 'Revente d\'un bien (hors chiffre d\'affaires, 775)', label: b.label, value: `${m(b.ht)} HT (${b.pieces.map(x => x.number).join(', ')})` })),
        ...(plus.ach ? [{ section: 'Achats', label: 'Achats HT de la période', value: `${m(plus.ach.ht)} (${pl(plus.ach.pieces, 'pièce')})` }] : []),
        ...(plus.ach && Math.abs(plus.ach.immo) > 0.0005 ? [{ section: 'Achats', label: 'Dont matériel immobilisé (au bilan)', value: m(plus.ach.immo) }] : []),
        ...(plus.ach ? plus.ach.fournisseurs : []).map(x => ({ section: 'Achats par fournisseur', label: x.label, value: `${m(x.ht)} (${pl(x.pieces, 'pièce')})` })),
        ...(plus.ach ? plus.ach.categories : []).map(x => ({ section: 'Achats par catégorie', label: x.label, value: `${m(x.ht)} (${pl(x.pieces, 'pièce')})` }))
      ] : []),
      { section: 'Devis', label: 'Émis', value: funnel.total },
      { section: 'Devis', label: 'Acceptés', value: `${funnel.accepted} (${m(funnel.acceptedAmount)})` },
      { section: 'Devis', label: 'Refusés', value: `${funnel.refused} (${m(funnel.refusedAmount)})` },
      { section: 'Devis', label: 'Expirés sans réponse', value: `${funnel.expired} (${m(funnel.expiredAmount)})` },
      { section: 'Devis', label: 'En attente', value: `${funnel.pending} (${m(funnel.pendingAmount)})` },
      { section: 'Devis', label: 'Taux d\'acceptation', value: funnel.rate == null ? '' : funnel.rate + ' %' },
      { section: 'Devis', label: 'Délai moyen de réponse (jours)', value: funnel.replyDelay == null ? '' : funnel.replyDelay },
      ...(plus ? plus.refus.map(x => ({ section: 'Devis refusés', label: x.label, value: `${x.count} (${m(x.ttc)})` })) : [])
    ];
    aging.buckets.forEach(b => rows.push({ section: 'Impayés', label: b.label, value: `${b.count} — ${m(b.amount)}` }));
    rows.push({ section: 'Impayés', label: 'Total dû', value: m(aging.total) });
    items.forEach((x, i) => rows.push({ section: 'Prestations', label: `${i + 1}. ${x.label}`, value: m(x.ht) }));
    clients.forEach((x, i) => rows.push({ section: 'Clients', label: `${i + 1}. ${x.name}`, value: m(x.ht) }));
    mvt.nouveaux.forEach(x => rows.push({ section: 'Nouveaux clients', label: x.name, value: `${C.fmtDate(x.since)} — ${m(x.ht)}` }));
    mvt.dormants.forEach(x => rows.push({ section: 'Clients endormis', label: x.name, value: `${C.fmtDate(x.last)} — ${pl(x.days, 'jour')}` }));
    payers.tous.forEach(x => rows.push({ section: 'Délai de paiement', label: x.name, value: `${pl(x.delay, 'jour')} sur ${pl(x.count, 'facture')}` }));
    if (obj) {
      rows.push({ section: 'Objectif', label: 'Objectif annuel HT', value: m(obj.goal) });
      rows.push({ section: 'Objectif', label: 'Réalisé', value: `${m(obj.ht)} (${obj.pct} %)` });
      rows.push({ section: 'Objectif', label: 'Reste à facturer', value: m(obj.remaining) });
    }
    return rows;
  }

  // (1.301.0) Les livres du cabinet lus au serveur (`bridge.livresDuCabinet`) : ses déclarations de l'année, sa période validée.
  let livresCabinetLus = null;
  // (1.390.285, essai B n° 112) Les écritures qui attendent au brouillard du cabinet sur le mois à clôturer, lues au serveur.
  let brouillardCabLu = null;
  const depotsParAnnee = new Map();   // (1.390.253) les dépôts du cabinet, une lecture par année
  // (1.355.6) La Paie lit les MÊMES livres du cabinet que la Comptabilité : la déclaration d'un mois que le cabinet a déposée
  // (la part paie y est, avec la TVA) ne se pointe pas « déposée » une seconde fois chez l'entreprise — elle disait « Tu la
  // déposes » sous une déclaration déposée la veille par le cabinet. Lu au plus toutes les 30 secondes ; `quandLu` redessine
  // l'écran qui demande (le socle ne nomme pas l'écran d'un module). Rien de lu : `null`, et l'écran garde sa phrase d'avant.
  // (1.355.7) La relecture garde ce qu'on savait (`garde`) : la frise et la pastille du mois lisent le dépôt sur toutes les vues
  // de la Paie, et une relecture qui vidait les livres faisait passer « à verser » à « à déclarer » le temps de la réponse. La
  // page ne se redessine que si un dépôt a changé (sinon chaque relecture redessinait sous le curseur).
  const signatureDepots = l => l && !l.illisible && (!l.enCours || l.garde)
    ? JSON.stringify((l.declarations || []).filter(x => x && x.type === 'mensuelle').map(x => [String(x.periode), (x.deposee && x.deposee.le) || ''])) : '';
  function depotDuCabinet(periode, quandLu) {
    if (!(messagerieVue && messagerieVue.cabinet) || !bridge.livresDuCabinet) return null;
    const annee = Number(String(periode).slice(0, 4));
    // (1.390.253, essai A de janvier 2029) Une lecture PAR ANNÉE. Une seule était gardée : en janvier, l'écran demande la
    // déclaration de décembre (l'an passé) et celle de janvier ; chaque demande effaçait la lecture de l'autre année, et la
    // déclaration de décembre, déposée et payée par le cabinet, restait « à marquer déposée et payée » chez la gérante.
    const l = depotsParAnnee.get(annee) || null;
    const frais = l && (l.enCours || Date.now() - l.lu < 30000);
    if (!frais) {
      const avant = l && !l.enCours && !l.illisible ? l : null, sigAvant = signatureDepots(avant);
      depotsParAnnee.set(annee, avant ? { ...avant, lu: Date.now(), enCours: true, garde: true } : { annee, declarations: [], valideJusqua: '', lu: Date.now(), enCours: true });
      void bridge.livresDuCabinet(annee).then(r => {
        const neuf = r ? { ...r, lu: Date.now() } : { annee, declarations: [], valideJusqua: '', lu: Date.now(), illisible: true };
        depotsParAnnee.set(annee, neuf);
        if (quandLu && signatureDepots(neuf) !== sigAvant) quandLu();
      });
      if (!avant) return null;
    }
    const lu = depotsParAnnee.get(annee);
    if ((lu.enCours && !lu.garde) || lu.illisible) return null;
    const d = (lu.declarations || []).find(x => x && x.type === 'mensuelle' && String(x.periode) === String(periode));
    // (1.390.235, essai A du 12/07/2028) Et le jour où il l'a payée, s'il l'a fait : « Marquer déposée et payée… » restait
    // offert à la gérante sur une déclaration que le cabinet avait déposée et payée le 03/07.
    return d && d.deposee && d.deposee.le ? { le: String(d.deposee.le).slice(0, 10), reference: d.deposee.reference || '', payeeLe: d.payee && d.payee.le ? String(d.payee.le).slice(0, 10) : '' } : null;
  }
  // (1.390.239, essai A du 12 et 14/09/2028) La banque que le cabinet suit, lue dans ses relevés (le pont, `banqueDuCabinet`) :
  // le dernier relevé (sa banque, sa fin, son solde) et ce qu'il a rapproché. `null` sans cabinet, sans relevé, ou tant que
  // rien n'est lu ; lu, l'écran qui demande se redessine si la réponse a changé (une lecture par minute au plus).
  let banqueCabinetLue = null;
  function banqueDuCabinet(quandLu) {
    if (!(messagerieVue && messagerieVue.cabinet) || !bridge.banqueDuCabinet) return null;
    const l = banqueCabinetLue;
    if (!l || (!l.enCours && Date.now() - l.lu > 60000)) {
      const avant = JSON.stringify((l && l.r) || null);
      banqueCabinetLue = { r: l ? l.r : null, lu: Date.now(), enCours: true };
      void bridge.banqueDuCabinet(Number(C.today().slice(0, 4))).then(r => {
        banqueCabinetLue = { r, lu: Date.now() };
        if (quandLu && JSON.stringify(r || null) !== avant) quandLu();
      });
    }
    const r = banqueCabinetLue && banqueCabinetLue.r;
    if (!r || !(r.releves || []).length) return null;
    const dernier = r.releves.reduce((a, x) => (String(x.au) > String(a.au) ? x : a));
    return { banque: dernier.banque || dernier.compte || 'ta banque', au: dernier.au, soldeFin: dernier.soldeFin,
      lignes: r.releves.reduce((n, x) => n + (x.lignes || 0), 0), rapprochees: r.releves.reduce((n, x) => n + (x.rapprochees || 0), 0) };
  }
  const redessinerTreso = () => { if (/^#\/tresorerie/.test(location.hash) && !document.querySelector('#modal-root .modal')) render(true); };
  // « d'octobre », « d'août », « de septembre » : l'élision devant une voyelle.
  const deMois = m => (/^[aeiouyéèêâh]/i.test(String(m)) ? `d'${m}` : `de ${m}`);
  // (1.390.460) Les onglets de la Comptabilité, la même rangée sur les Immobilisations (leur page garde son adresse) : on change d'onglet, pas
  // d'endroit. Le nombre d'« Échéances » est celui des déclarations en retard, compté par la fonction qui les liste.
  const ongletCompta = () => (COMPTA_LIVRES.includes(comptaState.tab) ? 'livres' : comptaState.tab);
  const echeancesCompta = jours => C.calendrierFiscal(data, C.today(), jours, { company: company(), tvaEchue: !tvaChezCabinet() });
  function ongletsCompta(actif) {
    const immos = C.vuesDePage(data, 'compta').find(p => p.id === 'immos' && !pageCachee('immos')), tard = echeancesCompta(1).filter(x => x.retard).length;
    return `<div class="pa-seg" id="c-tabs" role="tablist" aria-label="La comptabilité">${[['mois', 'Le mois'], ['calendrier', 'Échéances'], ['livres', 'Livres'], ...(immos ? [['immos', 'Immobilisations']] : []), ['cabinet', 'Cabinet']].map(([id, label]) =>
      `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === actif}" class="${id === actif ? 'active' : ''}"${id === 'immos' && pageReservee(immos) ? ' title="Dans l\'offre Complet : ici, tu peux lire, pas créer."' : ''}>${label}${id === 'calendrier' && tard ? `<span class="tab-n" title="${pl(tard, 'déclaration')} en retard">${tard}</span>` : ''}${id === 'immos' && pageReservee(immos) ? CADENAS : ''}</button>`).join('')}</div>`;
  }
  function brancherOngletsCompta(aller) {
    $$('#c-tabs [data-tab]').forEach(b => b.onclick = () => {
      const id = b.dataset.tab;
      if (id === 'immos') return void (routeOf(location.hash) === 'immos' || navigate('#/immos'));
      comptaState.tab = id === 'livres' ? comptaState.livre : id;
      aller();
    });
  }
  const FEUILLE_MOIS = '../plateforme/compta-mois.css';
  routes.compta = () => {
    const cur = company().currency;
    // (1.390.335, essai comptable T14) Les années de TOUTES les pièces, pas des seules ventes : une entreprise reprise au
    // 31/12/2026 par une opération diverse (bilan d'ouverture, achats, banque) perdait 2026 dès janvier 2027.
    // (1.390.421) Les bulletins aussi : une entreprise qui n'a encore que ses salaires perdait de même l'année finie.
    const vues = C.datesDesPieces(data).concat((data.payslips || []).map(b => String(b.year))).map(d => Number(String(d).slice(0, 4))).filter(y => y > 1900 && y < 2200).concat([Number(C.today().slice(0, 4))]), derniere = Math.max(...vues);
    // (1.390.460) Sans trou : une année sans pièce entre deux autres se regarde aussi.
    const years = Array.from({ length: derniere - Math.min(...vues) + 1 }, (_, k) => String(derniere - k));
    if (!years.includes(comptaState.year)) comptaState.year = years[0];
    // Un mois finit à son VRAI dernier jour (10.14.0) : « -31 » pour tous faisait arrêter les états
    // « au 31/09/2025 », et février comptait deux jours d'amortissement de trop (le 31 février vaut
    // le 30 en base 360, et mars recomptait les 29 et 30).
    const period = () => comptaState.month
      ? (({ from, to }) => ({ from, to }))(C.packPeriod(comptaState.year, comptaState.month))
      : { from: `${comptaState.year}-01-01`, to: `${comptaState.year}-12-31` };
    const periodLabel = () => comptaState.month ? `${MONTHS[Number(comptaState.month) - 1]} ${comptaState.year}` : `année ${comptaState.year}`;

    // (1.301.0) La DA des listes, comme les Statistiques et les Marges : le chemin, la phrase, les onglets dans leur barre et la
    // période à droite, chaque onglet dans sa carte. Les identifiants restent (`#c-tabs`, `#c-year`, `#c-month`, `#c-body`).
    const choixPeriode = (id, label, opts) => `<label class="sel"><select id="${id}" aria-label="${h(label)}">${opts}</select>${lfIc('bas', 14)}</label>`;
    const avecCabinet = !!(messagerieVue && messagerieVue.cabinet);
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Comptabilité</span></div><h1>Comptabilité</h1>
        <p class="sous" id="c-phrase"></p></div><div class="actions mg-act" id="c-actions"></div></div>
      ${bandeauSansPaie('cette comptabilité')}
      <div class="lf mg cpt">
        <div class="mg-barre" id="c-barre">${ongletsCompta(ongletCompta())}</div>
        <div class="mg-barre" id="c-livres"><div class="pa-seg" id="c-sous" role="group" aria-label="Les livres">${COMPTA_TABS.filter(([id]) => COMPTA_LIVRES.includes(id) && (!ONGLETS_OPTION.includes(id) || C.sousModuleOn(data, 'compta.livres'))).map(([id, label]) =>
          `<button type="button" data-tab="${id}" aria-pressed="${id === comptaState.tab}" class="${id === comptaState.tab ? 'active' : ''}${ONGLETS_OPTION.includes(id) ? ' opt' : ''}">${label}${ONGLETS_OPTION.includes(id) && !(licence.options || []).includes('compta') ? ' 🔒' : ''}</button>`).join('')}</div>
          <div class="sx-periode" id="c-period" ${comptaState.tab === 'clotures' ? 'hidden' : ''}>
            ${choixPeriode('c-year', 'Année', years.map(y => `<option ${y === comptaState.year ? 'selected' : ''}>${y}</option>`).join(''))}
            ${choixPeriode('c-month', 'Mois', `<option value="">Toute l'année</option>${MONTHS.map((m, i) => { const v = String(i + 1).padStart(2, '0'); return `<option value="${v}" ${v === comptaState.month ? 'selected' : ''}>${m}</option>`; }).join('')}`)}</div></div>
        <div class="cf-carte"><div class="cf-onglet" id="c-body"></div></div>
      </div>`;
    // (1.301.0) Ce que le cabinet a fait des livres (ses déclarations, sa période validée), lu au serveur pour les onglets qui le
    // disent ; relu au plus toutes les 30 secondes, et l'onglet se redessine quand la réponse arrive — jamais sous une fenêtre
    // ni pendant une saisie.
    const lireLivresDuCabinet = () => {
      if (!(messagerieVue && messagerieVue.cabinet) || !bridge.livresDuCabinet || !['tva', 'calendrier', 'clotures'].includes(comptaState.tab)) return;
      const annee = Number(comptaState.tab === 'tva' ? comptaState.year : C.today().slice(0, 4));
      if (livresCabinetLus && livresCabinetLus.annee === annee && Date.now() - livresCabinetLus.lu < 30000) return;
      livresCabinetLus = { annee, declarations: [], valideJusqua: '', lu: Date.now(), enCours: true };
      void bridge.livresDuCabinet(annee).then(l => {
        livresCabinetLus = l ? { ...l, lu: Date.now() } : { annee, declarations: [], valideJusqua: '', lu: Date.now(), illisible: true };
        if (routeOf(location.hash) === 'compta' && ['tva', 'calendrier', 'clotures'].includes(comptaState.tab) && !$('#modal-root .modal')
          && !(document.activeElement && document.activeElement.matches('input, textarea, select'))) draw();
      });
    };
      // (1.390.71) Le dossier du mois pour le comptable qui saisit TOUT lui-même (Skander, 30/11/2026 : « il faut bloquer
      // personne ») : les pièces seules — factures et avoirs en PDF, justificatifs des achats, et la liste des pièces à
      // cocher —, aucune écriture. Toute la période, quelle que soit la recherche : c'est le mois qu'on remet, pas un extrait.
      const dossierPiecesSeules = async () => {
        const p = period(), tag = tagOf();
        if (!window.SkanDossierDuMois && !await chargerScript('../plateforme/dossier-du-mois.js')) return direPasCharge('Le dossier du mois ne s\'est pas chargé : vérifie la connexion et réessaie.');
        const dm = window.SkanDossierDuMois(C, data, company(), p, { label: periodLabel() });
        if (!dm.ventes.length && !dm.achats.length) return toast('Aucune facture ni aucun achat sur cette période : il n\'y a pas de pièce à remettre.', true);
        const joints = dossier => dm.fichiers.filter(f => f.piece && f.name.startsWith(dossier + '/')).length;
        const nbJoints = joints('achats'), nbJointsV = joints('ventes');
        modal(`<h2>Le dossier du mois pour ton comptable</h2>
          <p class="small muted">${h(periodLabel())} · pour un comptable qui saisit tout lui-même : les pièces seules, sans aucune écriture ni journal.</p>
          <ul class="small">
            <li>${pl(dm.ventes.length, 'pièce de vente', 'pièces de vente')} (factures et avoirs émis), en PDF${nbJointsV ? `, et ${pl(nbJointsV, 'fichier joint', 'fichiers joints')} à ces pièces` : ''}, dans le dossier « ventes »</li>
            <li>${dm.achats.length ? `${nbJoints ? pl(nbJoints, 'justificatif') : 'aucun justificatif'} pour ${pl(dm.achats.length, 'achat')} de la période, dans le dossier « achats »` : 'aucun achat sur la période'}</li>
            <li>la liste des pièces à imprimer et cocher (« liste-des-pieces.pdf »)</li>
          </ul>
          ${dm.sansJustif.length ? `<p class="warn-box small"><b>${pl(dm.sansJustif.length, 'achat')} sans justificatif</b> : ${h(dm.sansJustif.map(x => `${x.number} (${x.tiers})`).join(', '))}. La liste le dit ; joins la photo sur l'achat si tu l'as.</p>` : ''}
          ${dm.resteSurOrdinateur.length ? `<p class="warn-box small">${pl(dm.resteSurOrdinateur.length, 'fichier')} joint dans l'application de bureau ne part pas : il est resté sur son ordinateur. La liste le nomme.</p>` : ''}
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="dm-ok">Télécharger le dossier (.zip)</button></div>`,
          (root, close) => { $('#dm-ok', root).onclick = async () => {
            const b = $('#dm-ok', root); b.disabled = true; b.textContent = 'Préparation…';
            const files = dm.fichiers.map(f => { if (!f.docId) return f; const d = C.pieceParId(data, f.docId); return { name: f.name, html: C.documentHtml(d, clientById(d.clientId), company(), { stampText: stampFor(d) }) }; });
            try { const dir = await bridge.exportPdfMany(files, `SkanFact-pieces-${tag}`); close(); if (dir) { toast(`Dossier du mois prêt : ${pl(files.length, 'fichier')} dans ${dir.split(/[\\/]/).pop()}`); } }
            catch (e) { b.disabled = false; b.textContent = 'Télécharger le dossier (.zip)'; toast(plainError(e), true); }
          }; });
      };
    // L'en-tête suit l'onglet : sa phrase, et ses gestes. « Guide-moi » y reste (poserGuideMoi l'y met).
    const tete = (phrase, gestes) => {
      const a = $('#c-actions');
      $('#c-phrase').textContent = phrase;
      $$(':scope > :not(.guide-moi)', a).forEach(e => e.remove());
      a.insertAdjacentHTML('beforeend', gestes || '');
      return a;
    };
    const PHRASES = { calendrier: 'Ce qui est à déposer, et ce qui l\'est déjà', livres: 'Tes ventes, tes achats, ta TVA et tes écritures, pièce par pièce',
      cabinet: avecCabinet ? 'Ce que ton cabinet a fait, et ce qu\'il attend de toi' : 'Ton comptable, dans les mêmes données que toi' };
    // (1.390.460) « Le mois » : son écran se charge à la première ouverture (compta-mois.js), avec les gestes d'ici.
    const refaireMois = () => { if (routeOf(location.hash) !== 'compta' || comptaState.tab !== 'mois' || !$('#c-body')) return; if ($('#modal-root .modal')) setTimeout(refaireMois, 400); else draw(); };
    const pointPaie = () => Socle.lire('declarations-sociales').find(d => d.partDuMois && d.ouvrirMois) || null;
    const allerOnglet = (tab, panneau) => { comptaState.tab = tab; resetPages(); draw(); const e = panneau && document.getElementById(panneau); if (e) e.scrollIntoView({ block: 'start' }); else (($('#view') || {}).scrollTop = 0, window.scrollTo(0, 0)); };
    function drawMois() {
      const pret = window.SkanComptaMois && feuillePrete(FEUILLE_MOIS);
      if (pret) return window.SkanComptaMois({ $, $$, C, h, pl, lbl, info, lfIc, toast, toastUndo, modal, refus, company, dateFieldHtml, formValues, montantCompta, MONTHS, deMois, RowMenu, navigate, etat: comptaState, CHEVRON: ICONE_CHEVRON,
        donnees: () => data, save, redessiner: draw, tete, annees: () => years, enLecture, refusLecture, closedBlock, quiFait, avertValideHtml, majAvertValide, dateDansLaPeriodeValidee, ecrireAuComptable, actionDeControle, dossierPieces: dossierPiecesSeules, ajouterComptaComplete,
        reserves: () => licence.reserves || [], sansPiecesJointes: bridge.piecesJointes === false, sansLivresComplets: () => !C.sousModuleOn(data, 'compta.livres'), peutEnvoyer: exportVisible(),
        peutPayer: () => (data.accounts || []).some(a => !a.archived) && !enLecture('movements') && !licence.locked && !(licence.reserves || []).includes('pilotage'),
        cabinet: () => !!(messagerieVue && messagerieVue.cabinet), cabinetTva: tvaChezCabinet, peutEcrireAuCabinet, creditDepose: () => creditsDuCabinet(refaireMois),
        // Ses dépôts de l'année, lus dans ses livres ; et le jour où il a pris le dossier (tant qu'on ne le sait pas, aucun mois n'est dit en retard).
        depots: annee => {
          depotDuCabinet(`${annee}-12`, refaireMois);
          const l = depotsParAnnee.get(annee) || null, lus = l && !l.illisible && !(l.enCours && !l.garde);
          return new Map((lus ? C.declarationsDuCabinet(data, company(), String(annee), l.declarations, C.today()) : []).map(x => [x.periode, x]));
        },
        // Jusqu'où il a validé tes livres, quand c'est lui qui les tient ; '' sinon, et tant qu'on ne l'a pas lu.
        valide: annee => {
          const m = avecCabinet && bridge.mandat ? lireLeMandat(refaireMois).m : null, l = m && m.statut === 'actif' && (m.perimetre || []).includes('comptabilite') ? (depotDuCabinet(`${annee}-12`, refaireMois), depotsParAnnee.get(annee)) : null;
          return (l && !l.illisible && l.valideJusqua) || '';
        },
        debutDuMandat: () => { const l = bridge.mandat ? lireLeMandat(refaireMois) : { m: null }; return l.m === undefined ? '9999-12-31' : l.m && l.m.statut === 'actif' ? String(l.m.debut || '').slice(0, 10) : ''; },
        partPaie: ym => { const d = pointPaie(); return d ? d.partDuMois(ym) : null; }, payerPartPaie: (ym, v) => pointPaie().noterPaiement(ym, v), peutPayerLaPaie: () => !!pointPaie() && !enLecture('socialFilings'),
        echeances: () => echeancesCompta(120), allerLivre: allerOnglet, allerEcheances: () => allerOnglet('calendrier'), allerFactures: vers('#/factures', filtre('facture', '')),
        envoyerLeMois: (ym, nom) => modal(`<h2>Envoyer ${h(nom)} à ton comptable</h2><p class="small muted">Un lien qu'il ouvre sans compte : tes journaux, tes écritures et tes factures en PDF.</p><div id="cm-envoi" data-mois="${h(ym)}"><p class="muted" role="status">Un instant…</p></div><div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`,
          root => { void dessinerLiensDuMois($('#cm-envoi', root)); }),
        apresCloture: (dit, jusqua) => { updateNavCounts(); if (avecCabinet) toastUndo(dit, () => ecrireAuComptable(`Bonjour, j'ai clôturé jusqu'au ${C.fmtDate(jusqua)} : mes pièces jusqu'à cette date ne bougeront plus.`), 'Le dire à mon comptable'); else toast(dit); },
      }).dessiner($('#c-body'));
      tete('', '');
      $('#c-body').innerHTML = '<p class="muted" role="status">Un instant…</p>';
      Promise.all([window.SkanComptaMois ? true : chargerScript('compta-mois.js'), chargerFeuille(FEUILLE_MOIS, '../plateforme/liste.css')]).then(([script, feuille]) => {
        if (comptaState.tab !== 'mois' || !$('#c-body')) return;
        if (script && feuille && window.SkanComptaMois) return draw();
        $('#c-body').innerHTML = `<div class="empty" id="cm-pas-la">${h(pasCharge('« Le mois » n\'est pas encore sur ce poste, et le réseau manque.'))}<br><button type="button" class="btn" id="cm-reessayer">Réessayer</button></div>`;
        $('#cm-reessayer').onclick = drawMois;
      });
    }
    const draw = dansUnLot(() => {
      // Un onglet masqué ne peut pas rester l'onglet courant : la page s'ouvrirait sur du vide,
      // sans onglet allumé, et on croirait s'être trompé de page.
      if (ONGLETS_OPTION.includes(comptaState.tab) && !C.sousModuleOn(data, 'compta.livres')) comptaState.tab = 'ventes';
      const grand = ongletCompta();
      if (grand === 'livres') comptaState.livre = comptaState.tab;
      $('#c-livres').hidden = grand !== 'livres';
      $('#c-period').hidden = comptaState.tab === 'clotures';
      $('#view .cpt').classList.toggle('cpt-nu', ['mois', 'cabinet'].includes(comptaState.tab));   // ces deux onglets ont leurs cartes à eux
      // Un retard marqué déposé quitte aussitôt le nombre d'« Échéances » : la rangée se redessine.
      $('#c-barre').innerHTML = ongletsCompta(grand);
      brancherOngletsCompta(() => { resetPages(); draw(); });
      $$('#c-sous [data-tab]').forEach(b => { const on = b.dataset.tab === comptaState.tab; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
      if ($('#c-year')) { $('#c-year').value = comptaState.year; $('#c-month').value = comptaState.month; }
      lireLivresDuCabinet();
      if (comptaState.tab === 'mois') return drawMois();
      tete(PHRASES[grand], grand === 'livres' && !C.sousModuleOn(data, 'compta.livres') ? '<button class="btn" id="c-plus" title="Grand livre, balance, états financiers">+ Comptabilité complète</button>' : '');
      if ($('#c-plus')) $('#c-plus').onclick = () => ajouterComptaComplete();
      if (comptaState.tab === 'achats') return drawBuyJournal(period(), periodLabel());
      if (comptaState.tab === 'tva') return drawVat();
      if (comptaState.tab === 'ecritures') return drawEntries();
      if (comptaState.tab === 'grandlivre') return drawGrandLivre();
      if (comptaState.tab === 'balance') return drawBalance();
      if (comptaState.tab === 'etats') return drawEtats();
      if (comptaState.tab === 'calendrier') return drawFiscal();
      if (comptaState.tab === 'clotures') return drawClosures();
      if (comptaState.tab === 'cabinet') return drawCabinet();
      const p = period();
      // Recherche : la Comptabilité était l'autre page de liste sans champ de recherche (audit).
      const q = comptaState.q.trim().toLowerCase();
      const hit = (...parts) => !q || C.correspondRecherche(parts.filter(Boolean).join(' '), q);
      const allRows = C.salesJournal(data, company(), p);
      // Le nom d'un justificatif se cherche ici aussi (10.14.1, S-04) : « bon de commande Hôtel »
      // retrouve la facture qui le porte.
      const rows = allRows.filter(r => hit(r.number, r.client, r.subject, r.creditOfNumber, C.nomsJustificatifs({ attachments: C.justificatifsDe(data, { source: 'vente', docId: r.id }) })));
      const sum = C.vatSummary(rows);
      const allPays = C.paymentsJournal(data, company(), p);
      const pays = allPays.filter(r => hit(r.number, r.client, r.reference, r.method));
      const paidTotal = pays.reduce((s, r) => s + r.amount, 0);
      const open = data.documents.filter(d => d.type === 'facture' && ['envoyée', 'partielle', 'retard'].includes(effStatus(d)));
      // Converti, comme sa jumelle de l'accueil : une facture en euros ne s'additionne pas
      // à une facture en dinars (7.16.0).
      const openAmount = open.reduce((s, d) => s + C.toBase(d, balance(d).remaining, company()), 0);
      // (1.388.60, issue 23, CHIFFRE-5) Le reste dû est le net ; le 411 porte aussi la retenue que les clients garderont.
      // (1.390.388) Et il se diminue de ce qu'on leur doit : la phrase se recompte avec la balance (C.compteClients).
      const c411 = C.compteClients(data, company());
      // Un millime de conversion seul (une facture en euros payée en partie) n'est ni une retenue ni un dû : rien ne se dit.
      const dit411 = Math.abs(c411.ecart) < 0.0005 || !(c411.retenue > 0.0005 || c411.enLeurFaveur > 0.0005) ? '' : ` · pour ces pièces, le compte 411 porte ${C.money(Math.abs(c411.ecart), cur)} de ${c411.ecart > 0 ? 'plus' : 'moins'} : ${[
        c411.retenue > 0.0005 ? `${c411.enLeurFaveur > 0.0005 ? `${C.money(c411.retenue, cur)} de` : 'la'} retenue que tes clients garderont en payant` : '',
        c411.enLeurFaveur > 0.0005 ? `${c411.retenue > 0.0005 ? `moins ${C.money(c411.enLeurFaveur, cur)}` : 'ce qui est'} en leur faveur (trop-perçus, avoirs)` : ''].filter(Boolean).join(', ')}`;
      // Les attestations à recevoir : ce que les clients ont DÉJÀ retenu en payant (10.14.0), en
      // dinars. La liste comptait les factures impayées, et additionnait les retenues en devise sans
      // les convertir — la faute de la 7.16.0, un panneau plus bas.
      const rsAttendues = C.attestationsARecevoir(data, company());
      const rsPendingAmount = C.round3(rsAttendues.reduce((s, x) => s + x.amount, 0));
      // Ce que les clients ont retenu sur les encaissements de la période : c'est ce chiffre-là qui se
      // déclare, pas la retenue que les factures de la période portent.
      // Un avoir posé après un encaissement régularise dans son mois : il compte ici, sauf sous un
      // filtre de recherche (qui ne porte que sur des lignes d'encaissement).
      const rsSubies = C.round3(pays.reduce((s, r) => s + (r.rs || 0), 0) + (q ? 0 : C.retenuesDeLaPeriode(data, company(), p, 'ventes').regularisations));
      const avecRsSubie = pays.some(r => Math.abs(r.rs || 0) > 0.0005);
      const journalCols = [
        { key: 'date', label: 'Date', serre: true, asc: true, val: r => r.date || '', get: r => C.fmtDate(r.date) },
        { key: 'number', label: 'Numéro', cls: 'nw', deb: r => C.fmtDate(r.date), asc: true, val: r => r.number || '', get: r => `<strong>${h(r.number)}</strong>${marqueJustif(C.justificatifsDe(data, { source: 'vente', docId: r.id }))}${r.type === 'avoir' ? `<div class="small muted">avoir · ${h(r.creditOfNumber)}</div>` : ''}` },
        { key: 'client', label: 'Client', deb: r => C.statusLabel(r.status, r.type) || '', asc: true, val: r => (r.client || '').toLowerCase(), get: r => `${h(r.client)}<div class="small muted">${h(r.subject)}</div>` },
        { key: 'ht', label: 'HT', r: true, val: r => r.ht, get: r => montantCompta(r.ht) },
        { key: 'tva', label: 'TVA', r: true, val: r => r.tva, get: r => montantCompta(r.tva) },
        ...(allRows.some(r => r.fodec) ? [{ key: 'fodec', label: 'FODEC', r: true, val: r => r.fodec || 0, get: r => r.fodec ? montantCompta(r.fodec) : '—' }] : []),
        { key: 'ttc', label: 'TTC', r: true, val: r => r.ttc, get: r => montantCompta(r.ttc) },
        { key: 'rs', label: 'Retenue', r: true, val: r => r.rs, get: r => r.rs ? montantCompta(r.rs) : '—' },
        { key: 'net', label: 'Net', r: true, val: r => r.net, get: r => montantCompta(r.net) },
        { key: 'status', label: 'Statut', serre: true, asc: true, val: r => r.status || '', get: r => badge(r.status) }
      ];
      const payCols = [
        { key: 'date', label: 'Date', asc: true, val: r => r.date || '', get: r => C.fmtDate(r.date) },
        { key: 'number', label: 'Facture', asc: true, val: r => r.number || '', get: r => `<strong>${h(r.number)}</strong>` },
        { key: 'client', label: 'Client', asc: true, val: r => (r.client || '').toLowerCase(), get: r => h(r.client) },
        { key: 'method', label: 'Mode', asc: true, val: r => r.method || '', get: r => h(r.method) },
        { key: 'reference', label: 'Référence', asc: true, val: r => (r.reference || '').toLowerCase(), get: r => h(r.reference) },
        { key: 'amount', label: 'Montant', r: true, val: r => r.amount, get: r => C.money(r.amount, cur) },
        // La colonne n'existe que si un encaissement de la sélection porte une retenue (9.4.8).
        ...(avecRsSubie ? [{ key: 'rs', label: 'Retenue subie', r: true, val: r => r.rs || 0, get: r => r.rs ? C.money(r.rs, cur) : '<span class="muted">—</span>' }] : [])
      ];
      const jPage = paginate(applySort(rows, journalCols, comptaState.journal.sort), comptaState.journal);
      const pPage = paginate(applySort(pays, payCols, comptaState.pays.sort), comptaState.pays);
      // Les attestations en attente couvrent TOUTES les années : onze cents lignes d'un bloc sous deux
      // tableaux paginés (10.14.0). La plus ancienne d'abord, c'est celle qu'on réclame en premier.
      const rsPage = paginate(rsAttendues, comptaState.rs);
      $('#c-body').innerHTML = `
        <div class="filters">
          <input type="search" id="cpt-q" placeholder="Rechercher : n°, client, objet, référence…" value="${h(comptaState.q)}">
          ${q ? `<span class="small muted">${rows.length} sur ${pl(allRows.length, 'document')} · ${pays.length} sur ${pl(allPays.length, 'paiement')}</span>
            ${filterReset(true)}
            <span class="small warn-text">Les totaux ci-dessous ne portent que sur la sélection.</span>` : ''}
        </div>
        <div class="stats">
          <div class="stat"><div class="lbl">Chiffre d'affaires HT — ${h(periodLabel())} ${info('dash.caMonth')}</div><div class="val">${C.money(sum.ht, cur)}</div><div class="sub">${pl(sum.count, 'document')}, avoirs déduits</div></div>
          <div class="stat"><div class="lbl">TVA collectée ${info('compta.vat')}</div><div class="val">${C.money(sum.tva, cur)}</div><div class="sub">+ timbres ${C.money(sum.timbre, cur)}${sum.fodec ? ` · FODEC ${C.money(sum.fodec, cur)}` : ''}</div></div>
          <div class="stat"><div class="lbl">Encaissé sur la période ${info('compta.payments')}</div><div class="val">${C.money(paidTotal, cur)}</div><div class="sub">${pl(pays.length, 'paiement')}</div></div>
          <div class="stat" data-cstat="encaisser" role="button" tabindex="0" title="Voir les factures qui restent à encaisser"><div class="lbl">Reste à encaisser (total) ${info('dash.open')}</div><div class="val">${C.money(openAmount, cur)}</div><div class="sub">${pl(open.length, 'facture ouverte', 'factures ouvertes')}${dit411}</div></div>
        </div>
        <div class="panel"><h2>TVA par taux — ${h(periodLabel())} ${info('compta.vat')}</h2>
          ${/* (1.388.42, FISC-2) La FODEC entre dans la base de la TVA de son taux : le tableau la dit, et la base imposable la compte. */''}
          <table class="list compact"><thead><tr><th>Taux</th><th class="r">Base HT</th>${sum.fodec ? '<th class="r">FODEC</th><th class="r">Base imposable</th>' : ''}<th class="r">TVA</th></tr></thead><tbody>
            ${C.VAT_RATES.map(r => `<tr><td>TVA ${r} %</td><td class="r">${C.money(sum.byRate[r].base, cur)}</td>${sum.fodec ? `<td class="r">${C.money(sum.byRate[r].fodec, cur)}</td><td class="r">${C.money(C.round3(sum.byRate[r].base + sum.byRate[r].fodec), cur)}</td>` : ''}<td class="r">${C.money(sum.byRate[r].vat, cur)}</td></tr>`).join('')}
            <tr class="total-row"><td><strong>Total</strong></td><td class="r"><strong>${C.money(sum.ht, cur)}</strong></td>${sum.fodec ? `<td class="r"><strong>${C.money(sum.fodec, cur)}</strong></td><td class="r"><strong>${C.money(C.round3(sum.ht + sum.fodec), cur)}</strong></td>` : ''}<td class="r"><strong>${C.money(sum.tva, cur)}</strong></td></tr>
          </tbody></table>
          <p class="small muted mt">Timbres fiscaux : ${C.money(sum.timbre, cur)}${sum.fodec ? ` · FODEC collectée : ${C.money(sum.fodec, cur)} (dans la base de la TVA)` : ''} · TTC facturé : ${C.money(sum.ttc, cur)} · Retenues à la source subies sur les encaissements de la période : ${C.money(rsSubies, cur)}${Math.abs(sum.rs - rsSubies) > 0.0005 ? ` (les factures de la période en portent ${C.money(sum.rs, cur)} : un client la retient en payant)` : ''}. <em>À VÉRIFIER\u2060 avec le comptable</em> avant déclaration.</p>
        </div>
        <div class="panel"><h2>Journal des ventes — ${h(periodLabel())} ${info('compta.journal')}</h2>
          <div class="inline mb"><button class="btn" id="exp-journal">Exporter en CSV</button><button class="btn" id="exp-pdfs">Exporter tous les PDF de la période</button><button class="btn" id="exp-dossier">Le dossier du mois (pièces seules)…</button><button class="btn${messagerieVue && messagerieVue.cabinet ? '' : ' btn-primary'}" id="exp-comptable">${messagerieVue && messagerieVue.cabinet ? 'Envoyer par e-mail…' : 'Envoyer au comptable…'}</button>${info('compta.comptable')}</div>
          ${messagerieVue && messagerieVue.cabinet ? '<p class="small muted mb" id="exp-cabinet-lit">Ton cabinet lit ces ventes en direct : il n\'y a rien à lui envoyer. Ce bouton sert à les envoyer à quelqu\'un d\'autre, par e-mail.</p>' : ''}
          ${rows.length ? `<div class="scroll-x" id="j-wrap"><table class="list compact sortable"><thead>${sortHead(journalCols, comptaState.journal.sort)}</thead><tbody>
            ${jPage.rows.map(r => `<tr class="clickable" data-id="${r.id}">${journalCols.map(c => caseListe(c, r)).join('')}</tr>`).join('')}
          </tbody></table></div>${pagerBar(jPage.pg, { noun: 'document' })}` : '<div class="empty">Aucune facture émise sur cette période.</div>'}
        </div>
        <div class="panel"><h2>Encaissements — ${h(periodLabel())}</h2>
          <div class="inline mb"><button class="btn" id="exp-pays">Exporter en CSV</button></div>
          ${pays.length ? `<div id="p-wrap"><table class="list compact sortable"><thead>${sortHead(payCols, comptaState.pays.sort)}</thead><tbody>
            ${pPage.rows.map(r => `<tr class="clickable" ${r.avant ? `data-client="${h(r.clientId)}"` : `data-id="${r.docId}"`}>${payCols.map(c => `<td class="${c.r ? 'r nw' : ''}">${c.get(r)}</td>`).join('')}</tr>`).join('')}
          </tbody></table></div>${pagerBar(pPage.pg, { noun: 'paiement' })}` : '<div class="empty">Aucun encaissement sur cette période.</div>'}
        </div>
        <div class="panel" id="p-rs-clients"><h2>Retenues à la source — attestations à recevoir ${info('compta.rs')}</h2>
          ${rsAttendues.length ? `<p class="small muted">${C.money(rsPendingAmount, cur)} retenus par tes clients en te payant, sans attestation reçue. Coche quand l'attestation arrive (elle justifie la retenue auprès du fisc). Une facture pas encore payée n'y figure pas : rien n'a encore été retenu.</p>
          <div id="rs-wrap"><table class="list compact"><thead><tr><th>Facture</th><th>Client</th><th>Date</th><th class="r">Retenue</th><th></th></tr></thead><tbody>
            ${rsPage.rows.map(x => { const d = x.doc, t = C.computeTotals(d, company()); return `<tr class="clickable" data-id="${d.id}"><td><strong>${h(d.number)}</strong></td><td>${h(nomClientPiece(d))}</td><td>${C.fmtDate(d.date)}</td><td class="r">${C.money(x.amount, cur)} <span class="muted small">(${pct(t.withholdingRate)} %${x.complete ? '' : ', payée en partie'})</span></td><td class="actions"><button class="btn btn-sm" data-cert="${d.id}">Marquer reçue</button></td></tr>`; }).join('')}
          </tbody></table></div>${pagerBar(rsPage.pg, { noun: 'attestation' })}` : '<p class="small muted">Aucune attestation en attente.</p>'}
        </div>`;
      // `if (e.target.closest('button')) return` comme les sept autres liaisons de ligne : sans lui,
      // un bouton posé DANS la ligne agit ET fait quitter la page. « Attestation reçue » cochait la
      // case puis emmenait sur la facture — on ne voyait jamais que c'était noté.
      $$('tr.clickable[data-id]').forEach(tr => tr.onclick = e => { if (e.target.closest('button')) return; navigate('#/doc/' + tr.dataset.id); });
      $$('tr.clickable[data-client]').forEach(tr => tr.onclick = e => { if (e.target.closest('button')) return; navigate('#/client/' + tr.dataset.client); });
      // Chaque tableau a son propre tri et sa propre pagination : on limite la liaison à son panneau.
      const jPanel = $('#j-wrap') && $('#j-wrap').closest('.panel');
      const pPanel = $('#p-wrap') && $('#p-wrap').closest('.panel');
      if (jPanel) {
        bindSort(jPanel, key => { comptaState.journal.sort = toggleSort(comptaState.journal.sort, key, journalCols); comptaState.journal.page = 1; draw(); });
        bindPager(jPanel, comptaState.journal, () => draw(), '#j-wrap');
      }
      if (pPanel) {
        bindSort(pPanel, key => { comptaState.pays.sort = toggleSort(comptaState.pays.sort, key, payCols); comptaState.pays.page = 1; draw(); });
        bindPager(pPanel, comptaState.pays, () => draw(), '#p-wrap');
      }
      if ($('#rs-wrap')) bindPager($('#p-rs-clients'), comptaState.rs, () => draw(), '#p-rs-clients');
      // Même règle que « Marquer déposée » : la ligne quitte la liste des attestations manquantes,
      // et le seul endroit où l'on peut décocher est la fiche de la facture. Le retour vient à nous.
      $$('[data-cert]').forEach(b => b.onclick = () => {
        const d = docById(b.dataset.cert);
        d.withholdingCertificate = true; save(true); draw();
        toastUndo('Attestation notée reçue pour ' + d.number, () => { d.withholdingCertificate = false; save(true); draw(); });
      });
      const tag = tagOf();
      // Envoi au comptable : journal de la période en pièce jointe, message prérempli
      $('#exp-comptable').onclick = async () => {
        if (await demoBlock('Envoyer la comptabilité au comptable')) return;
        if (!rows.length) return toast('Rien à envoyer sur cette période.', true);
        const tpl = { ...C.DEFAULT_EMAIL_TEMPLATES.comptable, ...((company().emailTemplates || {}).comptable || {}) };
        const vars = { objet: periodLabel(), numero: rows.length, montant: C.money(sum.ht, cur), societe: company().name, client: company().accountantName || '' };
        modal(`<h2>${messagerieVue && messagerieVue.cabinet ? 'Envoyer la comptabilité par e-mail' : 'Envoyer la comptabilité au comptable'}</h2>
          <p class="small muted">${pl(rows.length, 'document')} · ${C.money(sum.ht, cur)} HT · TVA ${C.money(sum.tva, cur)} — ${h(periodLabel())}</p>
          <form id="cpf" class="grid-2">
            ${field(lbl(messagerieVue && messagerieVue.cabinet ? 'Son adresse e-mail' : 'E-mail du comptable', 'compta.comptableEmail'), 'to', company().accountantEmail || '', 'email', 'placeholder="comptable@cabinet.tn"')}
            <label class="check" style="align-self:end"><input type="checkbox" name="remember" checked> Retenir cette adresse</label>
            <label class="field span-2">${lbl('Objet', 'mail.objet')}<input type="text" name="subject" value="${h(C.fillTemplate(tpl.subject, vars))}"></label>
            <label class="field span-2">${lbl('Message', 'mail.message')}<textarea name="body" rows="8">${h(C.fillTemplate(tpl.body, vars).replace(/(^|\D)1 documents\b/, (m, avant) => `${avant}1 document`))}</textarea></label>
          </form>
          <p class="small muted">Le journal des ventes se télécharge en CSV : joins-le au message (un navigateur ne joint pas de fichier lui-même). Les encaissements et les PDF s'exportent séparément si ton comptable les demande.</p>
          <p class="small muted">Ton comptable saisit tout lui-même ? <button type="button" class="btn btn-sm" id="cpf-dossier">Le dossier du mois (pièces seules)…</button></p>
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Ouvrir dans la messagerie</button></div>`,
          (root, close) => { $('#cpf-dossier', root).onclick = () => { close(); dossierPiecesSeules(); }; $('#ok', root).onclick = async () => {
            const v = formValues($('#cpf', root));
            if (!v.to || !emailsBienFormes(v.to)) return refus($('[name=to]', root), REFUS_EMAIL);
            const b = $('#ok', root); b.disabled = true; b.textContent = 'Préparation…';
            try {
              await bridge.saveTextSilent(`journal-ventes-${tag}.csv`, C.toCsv(rows, journalColumns()));
              await bridge.composeMail({ to: v.to, subject: v.subject, body: v.body });
              if (v.remember) { data.company.accountantEmail = v.to; save(true); }
              close();
              toast(messageOuvert('le journal'));
            } catch (e) { b.disabled = false; b.textContent = 'Ouvrir dans la messagerie'; toast(plainError(e), true); }
          }; });
      };
      // La carte « Reste à encaisser » affichait le même chiffre que sa jumelle de l'accueil et,
      // contrairement à elle, n'ouvrait rien : la 7.15.0 n'avait armé que le tableau de bord.
      $$('#c-body .stat[data-cstat]').forEach(el => {
        const go = e => { if (e.target.closest('.i[data-info]')) return; filtre('facture', 'à encaisser')(); navigate('#/factures'); };
        el.onclick = go;
        el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } };
      });
      $('#cpt-q').oninput = e => { comptaState.q = e.target.value; comptaState.journal.page = 1; comptaState.pays.page = 1; sansPerdreLaFrappe(e.target, draw); };
      if ($('#reset-f')) $('#reset-f').onclick = () => { comptaState.q = ''; draw(); };
      $('#exp-journal').onclick = async () => {
        const p2 = await bridge.saveText(`journal-ventes-${tag}.csv`, C.toCsv(rows, journalColumns())); if (p2) toast('Exporté : ' + p2.split(/[\\/]/).pop());
      };
      $('#exp-pays').onclick = async () => {
        const p2 = await bridge.saveText(`encaissements-${tag}.csv`, C.toCsv(pays, payColumns())); if (p2) toast('Exporté : ' + p2.split(/[\\/]/).pop());
      };
      $('#exp-pdfs').onclick = async () => {
        if (!rows.length) return toast('Rien à exporter sur cette période.', true);
        const files = rows.map(r => { const d = C.pieceParId(data, r.id); return { name: `${d.number}_${(r.client || '').replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_')}.pdf`, html: C.documentHtml(d, clientById(d.clientId), company(), { stampText: stampFor(d) }) }; });
        toast(`Génération de ${files.length} PDF…`);
        try { const dir = await bridge.exportPdfMany(files, `SkanFact-${tag}`); if (dir) { toast(`${files.length} PDF exportés dans ${dir.split(/[\\/]/).pop()}`); } }
        catch (e) { toast(plainError(e), true); }
      };
      $('#exp-dossier').onclick = dossierPiecesSeules;
    });
    // ---------- onglet Achats : le journal symétrique de celui des ventes ----------
    function drawBuyJournal(p, label) {
      const q = comptaState.q.trim().toLowerCase();
      const allRows = C.purchaseJournal(data, company(), p);
      const rows = allRows.filter(r => !q || C.correspondRecherche(`${r.piece || ''} ${r.supplier || ''} ${r.subject || ''} ${r.category || ''} ${C.nomsJustificatifs({ attachments: C.justificatifsDe(data, { purchaseId: r.id }) })}`, q));
      const sum = C.purchaseSummary(rows), avecAvance = rows.some(r => r.avanceImpot);
      const cols = [
        { key: 'date', label: 'Date', asc: true, cls: 'nw', val: r => r.date || '', get: r => C.fmtDate(r.date) },
        { key: 'number', label: 'N° fournisseur', asc: true, cls: 'nw', val: r => (r.number || r.piece || '').toLowerCase(), get: r => celluleNumeroAchat(r.number, r.piece, marqueJustif(C.justificatifsDe(data, { purchaseId: r.id }))) },
        { key: 'supplier', label: 'Fournisseur', asc: true, val: r => r.supplier.toLowerCase(), get: r => `${h(r.supplier)}${r.subject ? `<div class="small muted">${h(r.subject)}</div>` : ''}` },
        { key: 'category', label: 'Catégorie', asc: true, val: r => (r.category || '').toLowerCase(), get: r => `${h(r.category || '—')}${r.kind === 'Dépense' ? '<div class="small muted">dépense</div>' : ''}` },
        { key: 'ht', label: 'HT', r: true, val: r => r.ht, get: r => montantCompta(r.ht) },
        { key: 'tva', label: 'TVA', r: true, val: r => r.tva, get: r => montantCompta(r.tva) },
        { key: 'deductible', label: 'dont déductible', r: true, val: r => r.deductible, get: r => r.deductible === r.tva ? montantCompta(r.deductible) : r.deductibleAcompte ? `<strong title="${h(`Déjà déduite avec l'acompte : ${montantCompta(r.deductibleAcompte)}`)}">${montantCompta(r.deductible)}</strong><span class="muted small"> acompte déduit</span>` : `<strong>${montantCompta(r.deductible)}</strong>` },
        // (1.390.453) Sans elle, le net d'une pièce de la douane ne se retrouvait pas : la colonne n'existe que si une pièce en porte une.
        ...(avecAvance ? [{ key: 'avanceImpot', label: 'Avance d\'impôt', r: true, val: r => r.avanceImpot || 0, get: r => r.avanceImpot ? montantCompta(r.avanceImpot) : '<span class="muted">—</span>' }] : []),
        // « Net à payer » : une pièce pas encore réglée figure aussi dans ce journal — « payé » disait
        // le contraire de son statut, affiché une colonne plus loin (10.14.0).
        { key: 'net', label: 'Net à payer', r: true, val: r => r.net, get: r => montantCompta(r.net) },
        { key: 'status', label: 'Statut', val: r => r.status, get: r => buyBadge(r.status) }
      ];
      // 10.0.1 — Les règlements fournisseurs partaient dans le paquet du comptable
      // (`journaux/reglements-fournisseurs.csv`, depuis la 6.1.0) et n'avaient AUCUN écran ici : le
      // seul des cinq journaux que ton comptable recevait sans que tu puisses l'ouvrir. `decColumns`
      // existait, lue par personne — la signature d'un mécanisme écrit et jamais branché (7.3.0).
      // Le panneau est le jumeau exact des « Encaissements » de l'onglet Ventes : même place, même
      // export, même ligne cliquable — l'argent qui sort se lit comme l'argent qui entre.
      const allDecs = C.supplierPayments(data, company(), p);
      const decs = allDecs.filter(r => !q || C.correspondRecherche(`${r.number || ''} ${r.supplier || ''} ${r.reference || ''} ${r.method || ''}`, q));
      const decTotal = decs.reduce((s, r) => s + r.amount, 0);
      // La retenue à la source s'opère au RÈGLEMENT (10.14.0) : c'est ici, sur l'argent parti, qu'elle
      // se lit — celle d'une facture pas encore payée n'est ni retenue, ni à reverser.
      const rsOp = C.round3(decs.reduce((s, r) => s + (r.rs || 0), 0));
      // Un avoir posé après le règlement régularise la retenue dans SON mois (10.14.0) : la carte dit
      // ce qui se reverse, régularisation comprise ; le tableau, lui, ne liste que les règlements.
      const rsReg = q ? 0 : C.retenuesDeLaPeriode(data, company(), p, 'achats').regularisations;
      const avecRs = decs.some(r => Math.abs(r.rs || 0) > 0.0005);
      const decCols = [
        { key: 'date', label: 'Date', asc: true, cls: 'nw', val: r => r.date || '', get: r => C.fmtDate(r.date) },
        { key: 'number', label: 'Pièce', asc: true, cls: 'nw', val: r => (r.number || r.piece || '').toLowerCase(), get: r => celluleNumeroAchat(r.number, r.piece) },
        { key: 'supplier', label: 'Fournisseur', asc: true, val: r => (r.supplier || '').toLowerCase(), get: r => h(r.supplier) },
        { key: 'method', label: 'Mode', asc: true, val: r => r.method || '', get: r => h(r.method) },
        { key: 'reference', label: 'Référence', asc: true, val: r => (r.reference || '').toLowerCase(), get: r => h(r.reference) },
        { key: 'amount', label: 'Montant', r: true, val: r => r.amount, get: r => C.money(r.amount, cur) },
        // La colonne n'existe que si un règlement de la sélection a retenu quelque chose : une colonne
        // de zéros coûte de la largeur à toutes les autres (9.4.8).
        ...(avecRs ? [{ key: 'rs', label: 'Retenue opérée', r: true, val: r => r.rs || 0, get: r => r.rs ? C.money(r.rs, cur) : '<span class="muted">—</span>' }] : [])
      ];
      const decPage = paginate(applySort(decs, decCols, comptaState.decs.sort), comptaState.decs);
      const pg = paginate(applySort(rows, cols, comptaState.buys.sort), comptaState.buys);
      $('#c-body').innerHTML = `
        <div class="filters">
          <input type="search" id="cpt-q" placeholder="Rechercher : n°, fournisseur, objet…" value="${h(comptaState.q)}">
          ${q ? `<span class="small muted">${rows.length} sur ${allRows.length}</span>${filterReset(true)}
            <span class="small warn-text">Les totaux ne portent que sur la sélection.</span>` : ''}
        </div>
        <div class="stats">
          <div class="stat"><div class="lbl">Achats HT — ${h(label)} ${info('compta.buyJournal')}</div><div class="val">${C.money(sum.ht, cur)}</div><div class="sub">${pl(sum.count, 'pièce')}</div></div>
          <div class="stat"><div class="lbl">TVA déductible ${info('compta.deductible')}</div><div class="val">${C.money(sum.deductible, cur)}</div><div class="sub">${sum.deductible === sum.tva ? 'toute la TVA de tes achats' : `sur ${C.money(sum.tva, cur)} de TVA facturée`}</div></div>
          <div class="stat"><div class="lbl">Retenues opérées ${info('buy.withholding')}</div><div class="val">${C.money(C.round3(rsOp + rsReg), cur)}</div><div class="sub">${Math.abs(sum.rs - rsOp - rsReg) > 0.0005 ? `sur tes règlements, à reverser — les achats de la période en portent ${C.money(sum.rs, cur)}` : 'sur tes règlements, à reverser au fisc'}${Math.abs(rsReg) > 0.0005 ? `, dont ${C.money(rsReg, cur)} de régularisation par un avoir` : ''}</div></div>
          <div class="stat"><div class="lbl">Total réglé ou dû ${info('compta.buyNet')}</div><div class="val">${C.money(sum.net, cur)}</div><div class="sub">net à payer, toutes pièces</div></div>
        </div>
        ${sum.byCategory.length ? `<div class="panel"><h2>Où part ton argent — ${h(label)} ${info('compta.byCategory')}</h2>
          <ul class="rank">${sum.byCategory.slice(0, 10).map(x => `<li><span class="name">${h(x.label)}</span><span class="bar"><i style="width:${largeurRang(x.ht, sum.byCategory[0].ht)}%"></i></span><span class="amt">${C.money(x.ht, cur)}</span></li>`).join('')}</ul>
        </div>` : ''}
        <div class="panel"><h2>Journal des achats — ${h(label)} ${info('compta.buyJournal')}</h2>
          <div class="inline mb"><button class="btn" id="exp-buys">Exporter en CSV</button></div>
          ${rows.length ? `<div class="scroll-x" id="b-wrap"><table class="list compact sortable"><thead>${sortHead(cols, comptaState.buys.sort)}</thead><tbody>
            ${pg.rows.map(r => `<tr class="clickable" data-bid="${r.id}">${cols.map(c => `<td class="${c.r ? 'r nw' : ''}${c.cls ? ' ' + c.cls : ''}">${c.get(r)}</td>`).join('')}</tr>`).join('')}
          </tbody><tfoot><tr><td colspan="4"><strong>Total</strong></td><td class="r"><strong>${montantCompta(sum.ht)}</strong></td><td class="r"><strong>${montantCompta(sum.tva)}</strong></td>
            <td class="r"><strong>${montantCompta(sum.deductible)}</strong></td>${avecAvance ? `<td class="r"><strong>${montantCompta(sum.avanceImpot)}</strong></td>` : ''}<td class="r"><strong>${montantCompta(sum.net)}</strong></td><td></td></tr></tfoot></table></div>${pagerBar(pg.pg, { noun: 'pièce' })}`
            : '<div class="empty">Aucun achat sur cette période.</div>'}
        </div>
        <div class="panel"><h2>Règlements fournisseurs — ${h(label)} ${info('compta.decaissements')}</h2>
          <div class="inline mb"><button class="btn" id="exp-decs">Exporter en CSV</button></div>
          ${decs.length ? `<div id="d-wrap"><table class="list compact sortable"><thead>${sortHead(decCols, comptaState.decs.sort)}</thead><tbody>
            ${decPage.rows.map(r => `<tr class="clickable" data-bid="${r.purchaseId}">${decCols.map(c => `<td class="${c.r ? 'r nw' : ''}${c.cls ? ' ' + c.cls : ''}">${c.get(r)}</td>`).join('')}</tr>`).join('')}
          </tbody><tfoot><tr><td colspan="5"><strong>Total réglé</strong></td><td class="r"><strong>${C.money(decTotal, cur)}</strong></td>${avecRs ? `<td class="r"><strong>${C.money(rsOp, cur)}</strong></td>` : ''}</tr></tfoot></table></div>${pagerBar(decPage.pg, { noun: 'règlement' })}`
            : '<div class="empty">Aucun règlement fournisseur sur cette période.</div>'}
        </div>`;
      $$('#c-body tr[data-bid]').forEach(tr => tr.onclick = () => navigate('#/achat/' + tr.dataset.bid));
      $('#cpt-q').oninput = e => { comptaState.q = e.target.value; comptaState.buys.page = 1; comptaState.decs.page = 1; sansPerdreLaFrappe(e.target, draw); };
      if ($('#reset-f')) $('#reset-f').onclick = () => { comptaState.q = ''; draw(); };
      const panel = $('#b-wrap') && $('#b-wrap').closest('.panel');
      if (panel) {
        bindSort(panel, key => { comptaState.buys.sort = toggleSort(comptaState.buys.sort, key, cols); comptaState.buys.page = 1; draw(); });
        bindPager(panel, comptaState.buys, () => draw(), '#b-wrap');
      }
      $('#exp-buys').onclick = async () => {
        if (!rows.length) return toast('Rien à exporter sur cette période.', true);
        const f = await bridge.saveText(`journal-achats-${tagOf()}.csv`, C.toCsv(rows, buyJournalColumns(rows)));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      // Le panneau des règlements a son tri, sa pagination et son export — comme les autres listes
      // depuis la 2.2.0, et l'export porte sur la SÉLECTION entière, jamais sur la page affichée.
      const dPanel = $('#d-wrap') && $('#d-wrap').closest('.panel');
      if (dPanel) {
        bindSort(dPanel, key => { comptaState.decs.sort = toggleSort(comptaState.decs.sort, key, decCols); comptaState.decs.page = 1; draw(); });
        bindPager(dPanel, comptaState.decs, () => draw(), '#d-wrap');
      }
      $('#exp-decs').onclick = async () => {
        if (!decs.length) return toast('Rien à exporter sur cette période.', true);
        // `decColumns()` est la MÊME liste que celle du paquet envoyé au comptable (6.1.0) : deux
        // exports du même mois ne peuvent pas dire deux choses différentes.
        const f = await bridge.saveText(`reglements-fournisseurs-${tagOf()}.csv`, C.toCsv(decs, decColumns()));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
    }

    // ---------- onglet TVA : la soustraction qui manquait ----------
    function drawVat() {
      const year = comptaState.year;
      // (1.390.397) Un mois déposé par le cabinet reporte SON crédit : lu, l'onglet se redessine.
      const creditDepose = creditsDuCabinet(() => { if (routeOf(location.hash) === 'compta' && comptaState.tab === 'tva' && !$('#modal-root .modal')) draw(); });
      const chain = C.vatChain(data, company(), year, 12, creditDepose);
      // Le montant de la déclaration d'un mois, comme l'écriture le porte au 4365 et comme la prévision le paie (CHIFFRE-1).
      // (1.390.399) Un mois déposé dit ce que le cabinet a déclaré, à payer comme en crédit : jamais une somme de chaque.
      const selon = m => C.aDeclarerDuMois(m), aDeclarer = m => selon(m).total;
      // (1.357.9, bout en bout 17 ; règle U-12) La TVA d'un mois se déclare et se paie le mois SUIVANT : tant qu'on n'a pas choisi
      // de mois, l'onglet s'ouvrait sur le mois en cours, vide le 13 novembre (« Rien à déclarer »), pendant que la TVA d'octobre
      // — déposée par le cabinet, à verser avant le 28 — attendait trois écrans plus bas. Le mois en cours n'est pas terminé :
      // l'onglet s'ouvre sur le mois d'avant quand celui-ci a des chiffres. Un mois choisi à la main ne bouge jamais.
      const moisCourant = C.today().slice(5, 7);
      if (!comptaState.moisChoisi && year === C.today().slice(0, 4) && comptaState.month === moisCourant && Number(moisCourant) > 1) {
        const prec = chain[Number(moisCourant) - 2];
        if (prec && (prec.collected || prec.deductible || prec.carryIn)) {
          comptaState.month = String(Number(moisCourant) - 1).padStart(2, '0');
          if ($('#c-month')) $('#c-month').value = comptaState.month;
          // (1.387.30, issue 16, constat 19) Le saut se DIT, et il tient : la période ne change plus en silence d'un onglet à
          // l'autre (« Ventes » restait sur le mois en cours, « TVA à payer » passait au mois d'avant sans un mot).
          comptaState.moisChoisi = true; comptaState.sautTva = comptaState.month;
        }
      }
      // La TVA se déclare par mois : le bloc du haut porte toujours sur UN mois. Sans mois choisi,
      // on prend le mois en cours si l'année affichée est l'année en cours, sinon décembre — et on le dit.
      const auto = !comptaState.month;
      const upTo = comptaState.month ? Number(comptaState.month)
        : (year === C.today().slice(0, 4) ? Number(C.today().slice(5, 7)) : 12);
      const cur1 = chain[upTo - 1] || null;
      const autrement = !!(cur1 && cur1.depose) && (Math.abs(selon(cur1).tva - cur1.toPay) > 0.0005 || Math.abs(selon(cur1).credit - cur1.carryOut) > 0.0005);
      const res = C.simpleResult(data, company(), period());
      // Le crédit avec lequel l'année commence (10.14.0) : CALCULÉ dès que SkanFact connaît l'année
      // d'avant — c'est le crédit que décembre reporte —, saisi à la main pour la première seulement.
      // Le bouton « Reporter un crédit… » s'offrait sur toutes les années, et le chiffre calculé,
      // lui, n'existait pas : le crédit de décembre se perdait chaque 1er janvier.
      const rep = C.reportTvaDebut(data, company(), year, creditDepose);
      const carryIn = rep.saisi;
      const ligneReport = rep.source !== 'saisi'
        ? `<p class="small mt">${rep.montant
            ? `Crédit de TVA venu de décembre ${h(rep.depuis)} : <b class="nw">${C.money(rep.montant, cur)}</b> — ${rep.source === 'depose' ? 'celui de la déclaration déposée par ton cabinet' : `calculé sur tes pièces de ${h(rep.depuis)}`}, il vient en déduction de janvier.`
            // Un crédit nul ne « vient en déduction » de rien : on dit qu'il n'y en a pas.
            : `Aucun crédit de TVA venu de décembre ${h(rep.depuis)} : sa déclaration ne reporte rien sur janvier.`} ${info('compta.carryIn')}</p>
           <div class="inline"><button class="btn btn-sm" id="carry-voir">Voir la déclaration de décembre ${h(rep.depuis)}</button>${carryIn && carryIn !== rep.montant ? `<button class="btn btn-sm" id="carry-oublier">Oublier le ${C.money(carryIn, cur)} saisi à la main</button>` : ''}</div>
           ${carryIn && carryIn !== rep.montant ? `<p class="small muted">Un crédit de ${C.money(carryIn, cur)} avait été saisi à la main pour ${h(year)} : il n'est plus repris, ${rep.source === 'depose' ? 'la déclaration déposée par ton cabinet dit le sien' : `SkanFact connaît ${h(rep.depuis)} et en calcule le report`}.</p>` : ''}`
        : `<div class="inline mt"><button class="btn btn-sm" id="set-carry">${carryIn ? `Crédit de TVA venu de ${Number(year) - 1} : ${C.money(carryIn, cur)} — corriger…` : `Reporter un crédit de TVA de ${Number(year) - 1}…`}</button>${info('compta.carryIn')}</div>`;
      // (1.301.0) La déclaration du mois chez le cabinet : déposée le…, et ce que les pièces du mois disent depuis. Un achat de
      // septembre saisi après le dépôt changeait la TVA de septembre ici sans un mot, alors que le cabinet en avait déclaré une
      // autre : deux écrans, deux chiffres (le Cabinet disait « déposée »). Rien tant que ses livres ne sont pas lus.
      const livresLus = messagerieVue && messagerieVue.cabinet && livresCabinetLus && !livresCabinetLus.enCours && !livresCabinetLus.illisible && livresCabinetLus.annee === Number(year);
      const lignesCabinet = livresLus ? C.declarationsDuCabinet(data, company(), year, livresCabinetLus.declarations, C.today()) : [];
      const parCabinet = lignesCabinet.find(x => x.periode === `${year}-${String(upTo).padStart(2, '0')}`) || null;
      const moisNom = `${MONTHS[upTo - 1]} ${year}`;
      const signe = n => `${n > 0 ? '+' : '−'} ${C.money(Math.abs(n), cur)}`;
      // (1.357.9, bout en bout 17) Ce que la déclaration déposée fait VERSER au Trésor, et le geste qui le note. Octobre disait
      // « Déposée par ton cabinet le 25/11 » et rien d'autre : ni le montant à payer, ni la date limite, ni où noter le
      // virement — Sarra payait à la recette des finances, et sa banque, dans SkanFact, ne le voyait jamais. Le versement noté
      // est un mouvement « Impôts et taxes » contre le 4365 (la TVA à décaisser que l'écriture du mois a créditée), qui part au
      // cabinet comme tout mouvement ; la part paie, elle, se paie depuis la Paie (la ligne d'en dessous).
      const ligneVersementTva = x => {
        if (!x.aDecaisser) return '';
        const v = x.verse, dernier = v.mouvements[v.mouvements.length - 1];
        const compteDe = m => ((data.accounts || []).find(a => a.id === m.accountId) || {}).name || '';
        const nomPart = { tva: 'de TVA', timbres: 'de timbres', retenues: 'de retenues à la source' };
        const quoi = `<span class="small muted">(${x.composition
          ? x.composition.map(c => `<span class="nw">${h(C.money(c.montant, cur))}</span> ${nomPart[c.quoi]}`).join(' + ')
          : 'TVA nette, timbres et retenues'})</span>`;
        const echeance = x.limite < C.today() ? `la date limite était le ${h(C.fmtDate(x.limite))}` : `avant le ${h(C.fmtDate(x.limite))}`;
        const noter = (lib, principal) => `<button type="button" class="btn btn-sm${principal && !x.ecarts.length ? ' btn-primary' : ''}" id="vat-verser">${lib}</button>`;
        if (v.montant && x.resteAVerser <= 0.0005) {
          const cpt = compteDe(dernier);
          return `<p class="small cpt-cab" id="vat-verse">${lfIc('coche', 15, 2.4)}<span>Versée au Trésor le ${h(C.fmtDate(v.date))} : <b class="nw">${h(C.money(v.montant, cur))}</b>${cpt ? `, depuis ${h(cpt)}` : ''}. ${info('compta.tvaVersee')}</span> <button type="button" class="btn-lien" id="vat-verse-voir">Voir le mouvement</button></p>`;
        }
        if (x.payeeCabinet && !v.montant) {
          return `<p class="small cpt-cab" id="vat-verse">${lfIc('coche', 15, 2.4)}<span>Payée le ${h(C.fmtDate(x.payeeCabinet))}, d'après ton cabinet : <b class="nw">${h(C.money(x.aDecaisser, cur))}</b>. Ta trésorerie ne montre pas encore ce paiement : note-le pour que ton solde de banque soit juste. ${info('compta.tvaVersee')}</span></p>
            <div class="inline mt">${noter('Noter le paiement…', false)}</div>`;
        }
        if (v.montant) {
          return `<p class="small cpt-cab warn-text" id="vat-verse"><span>Versé le ${h(C.fmtDate(v.date))} : <b class="nw">${h(C.money(v.montant, cur))}</b> sur <span class="nw">${h(C.money(x.aDecaisser, cur))}</span> ${quoi} ; il reste <b class="nw">${h(C.money(x.resteAVerser, cur))}</b> à verser, ${echeance}. ${info('compta.tvaVersee')}</span></p>
            <div class="inline mt">${noter('Noter le reste…', true)}<button type="button" class="btn-lien" id="vat-verse-voir">Voir le dernier versement</button></div>`;
        }
        return `<p class="small cpt-cab cpt-a-verser${x.limite < C.today() ? ' warn-text' : ''}" id="vat-verse"><span>À verser au Trésor : <b class="nw">${h(C.money(x.aDecaisser, cur))}</b> ${quoi}, ${echeance}. ${info('compta.tvaVersee')}</span></p>
          <div class="inline mt">${noter('Noter le paiement…', true)}</div>`;
      };
      const blocCabinet = !parCabinet ? '' : parCabinet.deposee
        ? `<p class="small cpt-cab" id="vat-cabinet">${lfIc('coche', 15, 2.4)}<span>Déposée par ton cabinet le ${h(C.fmtDate(parCabinet.deposee.le))}${parCabinet.deposee.reference ? ` (réf. ${h(parCabinet.deposee.reference)})` : ''}. ${info('compta.cabinetDecl')}</span></p>
          ${parCabinet.ecarts.length ? `<div class="warn-box cpt-ecart" id="vat-ecart"><p>${parCabinet.ecarts.map(e => `Tes pièces ${h(deMois(moisNom))} disent aujourd'hui une TVA ${e.nom} de <b class="nw">${h(C.money(e.maintenant, cur))}</b> ; ton cabinet en a déclaré <span class="nw">${h(C.money(e.declare, cur))}</span> (<span class="nw">${h(signe(e.ecart))}</span>).`).join(' ')}
            Une pièce arrivée après le dépôt se reprend sur une déclaration suivante : dis-le à ton cabinet. <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>
            <div class="inline"><button class="btn btn-sm btn-primary" id="vat-ecart-dire">Le dire à mon comptable</button></div></div>` : ''}
          ${ligneVersementTva(parCabinet)}`
        : messagerieVue.declarationsConfiees
          ? `<p class="small cpt-cab${parCabinet.retard ? ' warn-text' : ''}" id="vat-cabinet"><span>${parCabinet.retard ? `Ton cabinet ne l'a pas encore déposée : la date limite était le ${h(C.fmtDate(parCabinet.limite))}.` : `Ton cabinet ne l'a pas encore déposée : il a jusqu'au ${h(C.fmtDate(parCabinet.limite))}.`}</span> <button type="button" class="btn-lien" id="vat-cabinet-ecrire">Lui écrire</button></p>` : '';
      // (1.355.9) La même déclaration porte la part paie du mois (retenues et taxes sur les salaires) : octobre disait « Déposée
      // par ton cabinet » sous un crédit de TVA, et rien ne rappelait les 93,496 DT que la déclaration faisait verser. Le
      // montant et son paiement vivent dans la Paie : c'est elle qui les dit (`partDuMois`, par le point « déclarations
      // sociales ») et qui ouvre CE mois (`ouvrirMois`) — le socle ne lit pas les bulletins.
      const ymTva = `${year}-${String(upTo).padStart(2, '0')}`;
      const pointMensuel = Socle.lire('declarations-sociales').find(d => d.partDuMois && d.ouvrirMois);
      const pp = pointMensuel ? pointMensuel.partDuMois(ymTva) : null;
      const partPaie = pp
        ? `<p class="small" id="vat-paie"><span>La même déclaration porte la part paie ${h(deMois(moisNom))} (retenues et taxes sur les salaires) : ${h(C.money(pp.montant, cur))}, ${pp.payeeLe
          ? `payée le ${h(C.fmtDate(pp.payeeLe))}.` : pp.limite < C.today() ? `à verser — la date limite était le ${h(C.fmtDate(pp.limite))}.` : `à verser avant le ${h(C.fmtDate(pp.limite))}.`}</span> <button type="button" class="btn-lien" id="vat-paie-voir">Voir la part paie</button></p>` : '';
      const deposeesParMois = new Map(lignesCabinet.filter(x => x.deposee).map(x => [x.periode, x]));
      // (1.302.0) Les mois sans rien (ni vente, ni achat, ni crédit, ni déclaration déposée) : au téléphone, ils ne font plus
      // leur carte (douze cartes, dont huit de zéros, faisaient une page de 4 500 px), et la phrase les nomme.
      const moisRien = chain.map((m, i) => (!m.collected && !m.deductible && !m.carryIn && !m.toPay && !m.carryOut && !deposeesParMois.has(m.month) ? i : -1)).filter(i => i >= 0);
      const plages = [];
      for (let k = 0; k < moisRien.length; k++) {
        let f = k;
        while (f + 1 < moisRien.length && moisRien[f + 1] === moisRien[f] + 1) f++;
        plages.push(f === k ? MONTHS[moisRien[k]] : f === k + 1 ? `${MONTHS[moisRien[k]]}, ${MONTHS[moisRien[f]]}` : `${MONTHS[moisRien[k]]} à ${MONTHS[moisRien[f]]}`);
        k = f;
      }
      const moisRienDits = plages.length > 1 ? `${plages.slice(0, -1).join(', ')} et ${plages[plages.length - 1]}` : plages[0] || '';
      $('#c-body').innerHTML = `
        <div class="panel"><h2>Déclaration de TVA — ${h(MONTHS[upTo - 1])} ${year} ${info('compta.vatReturn')}</h2>
          ${comptaState.sautTva === comptaState.month ? `<p class="small muted mb" id="tva-saut">Ouvert sur ${h(MONTHS[upTo - 1])} : la TVA d'un mois se déclare et se paie le mois suivant, et ${h(MONTHS[Number(C.today().slice(5, 7)) - 1])} n'est pas fini. Les autres onglets restent sur ce mois ; choisis-en un autre en haut à droite.</p>` : ''}
          ${auto ? `<p class="small muted mb">La TVA se déclare mois par mois : voici ${h(MONTHS[upTo - 1])}. Choisis un autre mois en haut à droite, ou lis le tableau ci-dessous pour toute l'année.</p>` : ''}
          ${cur1 && !cur1.collected && !cur1.deductible && !cur1.carryIn
            // Sur une base vide, `toPay` vaut 0, donc la ligne verte annonçait « Crédit de TVA
            // reportable sur la période suivante » à quelqu'un qui n'a jamais facturé. Et la
            // branche « Rien à déclarer » était du CODE MORT : `vatChain` renvoie toujours douze
            // mois, donc `cur1` n'est jamais null — elle faisait croire que le cas était traité.
            ? `<p>Rien à déclarer pour ${h(MONTHS[upTo - 1])} ${year} : aucune vente, aucun achat sur ce mois.</p>
               <p class="small muted">Cette page calculera <b>TVA collectée sur tes ventes − TVA déductible sur tes achats</b>. Si le résultat est négatif, le crédit se reporte sur le mois suivant tout seul. <em>À VÉRIFIER\u2060 avec ton comptable : ta périodicité de dépôt et les taux qui s'appliquent à ton activité.</em></p>`
            : cur1 ? `${(() => {
              // (1.390.103, revue du 30/11, UXE-6) Combien et pour quand, en une phrase en tête : la TVA, les timbres, les
              // retenues et la part paie font ce qu'on verse ; la date vient du calendrier fiscal (réglable).
              const vv = C.versementDuMois(data, company(), year, upTo, creditDepose);
              if (!(vv.total > 0.0005)) return '';
              const parts = [['TVA', vv.tva], ['timbres', vv.timbres], ['retenues opérées', vv.retenues], ['FODEC', vv.fodec], ['part paie', vv.paie]].filter(([, x]) => x > 0.0005);
              return `<p class="vat-tete" id="vat-a-verser">Pour ${h(MONTHS[upTo - 1])}, tu verses <b>${C.money(vv.total, cur)}</b>${parts.length > 1 && Math.abs(parts.reduce((t, [, x]) => t + x, 0) - vv.total) < 0.0005 ?` (${parts.map(([l, x]) => `${l} ${C.money(x, cur)}`).join(' + ')})` : ''}${vv.date ? `, avant le <b>${C.fmtDate(vv.date)}</b>` : ''}. <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>`;
            })()}<div class="vat-box">
            <div class="vat-line"><span>TVA collectée sur tes ventes</span><span class="num">${C.money(cur1.collected, cur)}</span></div>
            <div class="vat-line minus"><span>− TVA déductible sur tes achats${cur1.payeeALaDouane ? ` <small class="muted" id="vat-douane">dont ${h(C.money(cur1.payeeALaDouane, cur))} payés à la douane</small>` : ''}</span><span class="num">${C.money(cur1.deductible, cur)}</span></div>
            ${cur1.carryIn ? `<div class="vat-line minus"><span>− Crédit de TVA reporté ${info('compta.carry')}${cur1.creditDuDepot ? ' <small class="muted">celui de la déclaration déposée par ton cabinet</small>' : ''}</span><span class="num">${C.money(cur1.carryIn, cur)}</span></div>` : ''}
            <div class="vat-line total ${selon(cur1).tva ? 'due' : 'ok'}">
              <span>${selon(cur1).tva ? 'TVA à reverser' : 'Crédit de TVA reportable sur la période suivante'}${autrement ? ' <small class="muted">d\'après la déclaration déposée par ton cabinet</small>' : ''}</span>
              <span class="num">${C.money(selon(cur1).tva || selon(cur1).credit, cur)}</span></div>
          </div>
          ${autrement ? `<p class="small muted mt" id="vat-selon">Tes pièces seules donnent ${C.money(cur1.toPay || cur1.carryOut, cur)} ${cur1.toPay ? 'à reverser' : 'de crédit'} : ton cabinet déclare d'après ses livres, qui peuvent porter un crédit ou des achats que tu n'as pas ici.</p>` : ''}
          ${cur1.creditDuDepot && !(cur1.depose && cur1.depose.credit !== null) ? '<p class="small muted mt" id="vat-depot">Ce calcul part de la dernière déclaration déposée par ton cabinet. Une pièce arrivée depuis sur un mois déjà déclaré n\'y est pas : ton cabinet la reprend dans la prochaine, et la somme à verser changera d\'autant.</p>' : ''}
          ${(() => {
            // (1.390.396) La page comptait cette TVA sans un mot, quand la fiche de l'achat la disait à prouver.
            const sp = bridge.piecesJointes === false ? null : C.tvaSansPiece(data, company(), C.packPeriod(year, upTo));
            return sp && sp.nb ? `<p class="small mt" id="vat-sans-piece">Dans la TVA déductible, <b>${C.money(sp.tva, cur)}</b> viennent de ${pl(sp.nb, 'achat')} sans pièce jointe : il te faut une facture à ton nom, un simple ticket ne suffit pas. <em>À VÉRIFIER\u2060 avec ton comptable.</em> <button type="button" class="btn btn-sm" id="vat-sans-piece-voir">${sp.nb > 1 ? 'Voir les achats sans justificatif' : 'Voir cet achat'}</button></p>` : '';
          })()}
          ${cur1.avanceImpot ? `<p class="small muted mt" id="vat-avance">L'avance d'impôt payée à la douane ce mois-ci (${C.money(cur1.avanceImpot, cur)}) n'est pas de la TVA : elle vient en moins de l'impôt de l'année. <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>` : ''}
          <p class="small muted mt" id="vat-autres">${/* (1.388.42, FISC-2 et FISC-10) La FODEC collectée se dit ; le timbre est celui des factures de la période ; la retenue subie n'est pas à verser. */''}Se déclarent aussi : timbres des factures de la période ${C.money(cur1.stamps, cur)}${cur1.fodec ? ` · <b>FODEC collectée ${C.money(cur1.fodec, cur)}</b>` : ''} · retenues que tu as opérées ${C.money(cur1.withheldOnBuys, cur)}, à reverser. Les retenues subies (${C.money(cur1.withheldBySale, cur)}) ne se versent pas : elles s'imputent sur ton impôt, avec leurs attestations. <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>` : ''}
          ${blocCabinet}
          ${partPaie}
          ${cur1 && (cur1.collected || cur1.deductible) ? `<div class="inline mt">
            <button class="btn btn-sm" id="vat-ventes">Voir les ventes ${h(deMois(MONTHS[upTo - 1]))}</button>
            <button class="btn btn-sm" id="vat-achats">Voir les achats ${h(deMois(MONTHS[upTo - 1]))}</button>
          </div>` : ''}
          ${ligneReport}
        </div>
        ${chain.some(m => m.collected || m.deductible || m.carryIn || m.stamps || m.withheldOnBuys) ? `
        <div class="panel"><h2>Mois par mois — ${year} ${info('compta.vatMonths')}</h2>
          <table class="list compact"><thead><tr><th>Mois</th><th class="r">Collectée</th><th class="r">Déductible</th><th class="r">Crédit repris</th><th class="r">TVA à payer</th><th class="r" title="La TVA à payer, plus les timbres des factures du mois et les retenues que tu as opérées : ce que porte l'écriture du mois, et ce que la Trésorerie prévoit de payer">À déclarer</th><th class="r">Crédit reporté</th></tr></thead><tbody>
            ${chain.map((m, i) => `<tr class="clickable ${selon(m).tva ? '' : 'row-ok'}${moisRien.includes(i) ? ' cpt-rien' : ''}" data-vm="${String(i + 1).padStart(2, '0')}" title="Voir la déclaration ${h(deMois(m.label))}"><td>${h(m.label)}${deposeesParMois.has(m.month) ? ' <small class="ok-text cpt-dep">déposée</small>' : ''}</td><td class="r nw">${montantCompta(m.collected)}</td><td class="r nw">${montantCompta(m.deductible)}</td>
              <td class="r nw">${m.carryIn ? montantCompta(m.carryIn) : '<span class="muted">—</span>'}</td>
              <td class="r nw">${selon(m).tva ? `<strong>${montantCompta(selon(m).tva)}</strong>` : '<span class="muted">—</span>'}</td>
              ${/* (1.388.60, issue 23, CHIFFRE-1) Un seul montant de la déclaration : TVA, timbres, retenues opérées. */''}<td class="r nw" data-vm-declarer>${aDeclarer(m) ? montantCompta(aDeclarer(m)) : '<span class="muted">—</span>'}</td>
              <td class="r nw">${selon(m).credit ? montantCompta(selon(m).credit) : '<span class="muted">—</span>'}</td></tr>`).join('')}
            <tr class="total-row"><td><strong>Total à reverser</strong></td><td class="r">${montantCompta(chain.reduce((s, m) => s + m.collected, 0))}</td>
              <td class="r">${montantCompta(chain.reduce((s, m) => s + m.deductible, 0))}</td><td></td>
              <td class="r"><strong>${montantCompta(chain.reduce((s, m) => s + selon(m).tva, 0))}</strong></td><td class="r"><strong>${montantCompta(chain.reduce((s, m) => s + aDeclarer(m), 0))}</strong></td><td></td></tr>
          </tbody></table>
          ${moisRien.length ? `<p class="small muted mt cpt-tel-seul" id="vat-mois-vides">Au téléphone, les mois sans rien ne s'affichent pas : ${h(moisRienDits)}.</p>` : ''}
          <p class="small muted mt">Le crédit d'un mois vient en déduction du suivant : c'est pour ça que le total ne se lit pas ligne par ligne. <em>Ces chiffres sont l'arithmétique exacte de tes données, pas une déclaration officielle : à faire valider par ton comptable avant tout dépôt.</em></p>
        </div>
        ` : ''}
        <div class="panel" id="p-resultat"><h2>Résultat simplifié — ${h(periodLabel())} ${info('compta.result')}</h2>
          <div class="stats compact-stats">
            <div class="stat"><div class="lbl">Produits (ventes HT)</div><div class="val">${C.money(res.produits, cur)}</div><div class="sub">${pl(res.salesCount, 'pièce')}</div></div>
            <div class="stat"><div class="lbl">Charges ${info('compta.charges')}</div><div class="val">${C.money(res.charges, cur)}</div><div class="sub">${pl(res.buysCount, 'pièce')} d'achat, TVA non récupérable comprise</div></div>
            <div class="stat"><div class="lbl">Coût des sorties de stock ${info('stk.cogs')}</div><div class="val">${C.money(res.cogs, cur)}</div><div class="sub">${res.cogs ? 'ventes, matière utilisée et casse, au coût moyen' : 'aucune sortie de stock'}</div></div>
            <div class="stat"><div class="lbl">Coût de la paie ${info('pay.employerCost')}</div><div class="val">${C.money(res.payroll, cur)}</div><div class="sub">${res.payroll ? 'brut + charges patronales' : 'aucun bulletin sur la période'}</div></div>
            <div class="stat"><div class="lbl">Dotation aux amortissements ${info('immo.annuity')}</div><div class="val">${C.money(res.depreciation, cur)}</div><div class="sub">${res.depreciation ? 'une charge qui ne sort pas d\'argent' : 'aucun bien amorti sur la période'}</div></div>
            ${res.horsSuivi ? `<div class="stat"><div class="lbl">Marchandises sans article suivi ${info('compta.horsSuivi')}</div><div class="val">${C.money(res.horsSuivi, cur)}</div><div class="sub">achetées pour le stock, jamais entrées dans un stock suivi</div></div>` : ''}
            ${/* (1.390.401) Ces frais comptent dans « Charges » ; passés dans le coût des articles, ils comptent à la vente. */''}${res.fraisAuStock ? `<div class="stat"><div class="lbl">Frais d'approche passés au stock ${info('buy.approche')}</div><div class="val">${C.money(-res.fraisAuStock, cur)}</div><div class="sub">retirés des charges : ils comptent quand les articles se vendent</div></div>` : ''}
            ${res.autres ? `<div class="stat"><div class="lbl">${res.autres > 0 ? 'Autres charges' : 'Autres produits'} ${info('compta.autres')}</div><div class="val">${C.money(Math.abs(res.autres), cur)}</div><div class="sub">frais bancaires, écritures diverses, cessions</div></div>` : ''}
            ${res.change ? `<div class="stat"><div class="lbl">${res.change < 0 ? 'Perte de change' : 'Gain de change'} ${info('compta.change')}</div><div class="val">${C.money(Math.abs(res.change), cur)}</div><div class="sub">règlement, avoir ou acompte à un autre taux que sa pièce</div></div>` : ''}
            <div class="stat"><div class="lbl">Résultat avant impôt</div><div class="val ${res.resultat >= 0 ? 'ok' : 'due'}">${C.money(res.resultat, cur)}</div><div class="sub">${res.marge == null ? '' : `${pct(res.marge).replace('-', '−')} % du chiffre d'affaires`}</div></div>
            <div class="stat"><div class="lbl">Non comptés en charges</div><div class="val">${C.money(C.round3(res.stock - res.horsSuivi + res.fraisAuStock + res.immo), cur)}</div><div class="sub">${C.money(C.round3(res.stock - res.horsSuivi + res.fraisAuStock), cur)} en stock · ${C.money(res.immo, cur)} en immobilisations</div></div>
          </div>
          <p class="small muted mt">Sur un exercice terminé, ce résultat est celui des écritures, au millime. En cours d'année, les amortissements y sont comptés jour par jour, jusqu'à aujourd'hui (<a href="#/immos">Immobilisations</a>) et le stock par ses sorties (<a href="#/stock">Stock</a>), alors que les écritures ne les passent qu'au 31 décembre. Il n'y manque que les provisions et l'impôt. <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>
        </div>`;
      // Cinq chiffres sur lesquels tout repose, et aucun ne menait à la pièce qui le fabrique : il
      // fallait retenir le mois, changer d'onglet, refaire le filtre. Les douze lignes du tableau
      // ouvrent maintenant leur propre mois, et deux boutons mènent au journal correspondant.
      const versOnglet = (tab, mois) => { comptaState.month = mois; comptaState.tab = tab; draw(); };
      $$('#c-body tr[data-vm]').forEach(tr => tr.onclick = () => { comptaState.month = tr.dataset.vm; comptaState.moisChoisi = true; if ($('#c-month')) $('#c-month').value = tr.dataset.vm; draw(); });
      if ($('#vat-ventes')) $('#vat-ventes').onclick = () => versOnglet('ventes', String(upTo).padStart(2, '0'));
      if ($('#vat-paie-voir')) $('#vat-paie-voir').onclick = () => pointMensuel.ouvrirMois(ymTva);
      if ($('#vat-sans-piece-voir')) $('#vat-sans-piece-voir').onclick = () => { const m = C.packPeriod(year, upTo), { ids } = C.tvaSansPiece(data, company(), m); if (ids.length === 1) navigate('#/achat/' + ids[0]); else CHECK_ACTIONS.justificatifs.run({ du: m.from, au: m.to }); };
      if ($('#vat-achats')) $('#vat-achats').onclick = () => versOnglet('achats', String(upTo).padStart(2, '0'));
      if ($('#vat-ecart-dire')) $('#vat-ecart-dire').onclick = () => ecrireAuComptable(`Bonjour, ma TVA ${deMois(moisNom)} : ${parCabinet.ecarts.map(e => `tu as déclaré une TVA ${e.nom} de ${C.money(e.declare, cur)}, mes pièces disent aujourd'hui ${C.money(e.maintenant, cur)} (${signe(e.ecart)})`).join(' ; ')}. Une pièce est sans doute arrivée après le dépôt : peux-tu la reprendre sur la prochaine déclaration ?`);
      if ($('#vat-cabinet-ecrire')) $('#vat-cabinet-ecrire').onclick = () => ecrireAuComptable(`Bonjour, où en est ma déclaration de TVA ${deMois(moisNom)} ? ${parCabinet.retard ? `La date limite était le ${C.fmtDate(parCabinet.limite)}.` : `Elle est à déposer d'ici le ${C.fmtDate(parCabinet.limite)}.`}`);
      // (1.357.9) « Noter le paiement… » : le mouvement de trésorerie déjà rempli — Impôts et taxes, contre le 4365, le montant qui
      // reste à verser, le libellé et la référence du mois —, qui reste modifiable (le jour, le compte, la quittance).
      if ($('#vat-verser')) $('#vat-verser').onclick = () => movementForm(null, m => {
        toast(`Paiement noté : ${C.money(m.amount, cur)} versés le ${C.fmtDate(m.date)}.`);
        draw();
      }, {
        kind: 'impot', compte: '4365', amount: parCabinet.resteAVerser || parCabinet.aDecaisser, tvaPeriode: parCabinet.periode,
        label: `TVA ${deMois(moisNom)}`, reference: `TVA-${parCabinet.periode}`,
      });
      if ($('#vat-verse-voir')) $('#vat-verse-voir').onclick = () => {
        const mv = parCabinet.verse.mouvements[parCabinet.verse.mouvements.length - 1];
        if (mv) movementForm(mv, () => draw());
      };
      if ($('#carry-voir')) $('#carry-voir').onclick = vers('#/compta', () => { comptaState.year = rep.depuis; comptaState.month = '12'; resetPages(); });
      if ($('#carry-oublier')) $('#carry-oublier').onclick = () => {
        const avant = { ...(data.vatCarryIn || {}) };
        const reste = { ...avant }; delete reste[year];
        data.vatCarryIn = reste; save(true); draw();
        toastUndo('Chiffre saisi oublié', () => { data.vatCarryIn = avant; save(true); draw(); });
      };
      if ($('#set-carry')) $('#set-carry').onclick = () => promptDialog('Crédit de TVA reporté',
        `Crédit de TVA restant à la fin de ${Number(year) - 1}, tel qu'il figure sur ta dernière déclaration. Il viendra en déduction du premier mois de ${year}.`,
        String(carryIn || ''), v => {
          data.vatCarryIn = { ...(data.vatCarryIn || {}), [year]: Math.max(0, Number(String(v).replace(',', '.')) || 0) };
          save(true); draw(); toast('Crédit de TVA enregistré');
        }, 'number', { champ: `Crédit de TVA de ${Number(year) - 1}`, unite: cur, ok: 'Enregistrer le crédit', montant: true });
    }

    // ---------- onglet Calendrier fiscal ----------
    // Clôturer un mois, c'est promettre que ce mois ne bougera plus. C'est ce qui permet d'envoyer
    // un dossier au comptable sans qu'il change dans son dos. Rouvrir reste possible — mais tracé.
    // ---------- Écritures comptables (Cabinet 1.1.0) ----------
    // Ce que le comptable retape aujourd'hui pièce par pièce. Ici, c'est un fichier.
    function drawEntries() {
      figerAuxiliaires();
      const cur = company().currency;
      const p = period();
      // 8.9.0 : le livre-journal — chaque pièce porte un numéro continu dans l'exercice.
      const entries = C.livreJournal(data, company(), p, {});
      const bal = C.entriesBalance(entries);
      const byAcc = C.entriesByAccount(entries);
      const exo = p.from.slice(0, 4);
      const central = C.journalCentralisateur(data, company(), exo, {});
      const ods = (data.ecrituresOD || []).filter(o => C.inPeriod(o.date, p.from, p.to)).sort((x, y) => (y.date || '').localeCompare(x.date || ''));
      const clos = C.closedUntil(data);
      const cols = [
        { key: 'numero', label: 'N°', r: true, info: 'ecr.numero', val: e => e.numero },
        { key: 'date', label: 'Date', val: e => e.date },
        { key: 'journal', label: 'Journal', val: e => e.journal },
        { key: 'piece', label: 'Pièce', val: e => e.piece },
        { key: 'account', label: 'Compte', val: e => e.account },
        { key: 'label', label: 'Libellé', val: e => e.label },
        { key: 'debit', label: 'Débit', r: true, info: 'ecr.quoi', val: e => e.debit },
        { key: 'credit', label: 'Crédit', r: true, info: 'ecr.quoi', val: e => e.credit },
        { key: 'lettre', label: 'Lettrage', info: 'bal.lettrage', val: e => e.lettre || '' }
      ];
      const sorted = applySort(entries, cols, ecrState.sort);
      const { rows, pg } = paginate(sorted, ecrState);

      $('#c-body').innerHTML = `
        <div class="panel"><h2>Livre-journal — ${h(periodLabel())} ${info('ecr.quoi')}</h2>
          <p class="small">Les pièces de la période transformées en écritures comptables, en partie double, ${messagerieVue && messagerieVue.cabinet ? 'celles que ton cabinet lit dans ses livres.' : 'prêtes à importer dans le logiciel de ton comptable. Il n\'a plus rien à retaper.'} Chaque pièce porte son numéro dans l'exercice ${h(exo)} ${info('ecr.numero')}${clos ? ` — les mois clôturés (jusqu'au ${C.fmtDate(clos)}) ne bougent plus, leurs numéros non plus` : ' — clôture les mois envoyés pour que leurs numéros ne bougent plus'}.</p>
          <div class="pay-grid">
            <div><div class="k-label">Lignes</div><div class="v">${bal.lines}</div></div>
            <div><div class="k-label">Pièces</div><div class="v">${bal.pieces}</div></div>
            <div><div class="k-label">Total débit</div><div class="v">${C.money(bal.debit, cur)}</div></div>
            <div><div class="k-label">Total crédit</div><div class="v ${bal.balanced ? 'ok' : 'due'}">${C.money(bal.credit, cur)}</div></div>
          </div>
          ${!bal.lines
            ? '<div class="banner info"><span>Aucune pièce sur cette période : il n\'y a rien à exporter. Choisis un autre mois en haut à droite.</span></div>'
            : bal.balanced
            ? '<div class="todo-ok">Débit = crédit sur chaque pièce : le fichier passera à l\'import.</div>'
            : `<div class="banner"><span>${bal.off.length} pièce${bal.off.length > 1 ? 's' : ''} ne tombe${bal.off.length > 1 ? 'nt' : ''} pas juste — signale-le avant d'envoyer.</span></div>`}
          <p class="small muted"><em>À VÉRIFIER\u2060 avec ton comptable :</em> les numéros de compte ci-dessous sont ceux du plan comptable tunisien tel qu'il est couramment utilisé, mais chaque cabinet a ses habitudes. Ils se modifient dans « Plan de comptes », et l'export suit.</p>
          <div class="inline mt">
            ${comptaTenueParCabinet() ? '<button class="btn btn-primary" id="ecr-od-demander">Demander une opération diverse à mon cabinet…</button>' : '<button class="btn btn-primary" id="ecr-od">Saisir une opération diverse…</button>'}
            <button class="btn" id="ecr-csv" ${bal.lines ? '' : 'disabled'}>Exporter en CSV</button>
            <button class="btn" id="ecr-fec" ${bal.lines ? '' : 'disabled'}>Fichier FEC…</button>${info('ecr.fec')}
            <button class="btn" id="ecr-mail" ${bal.lines ? '' : 'disabled'}>${messagerieVue && messagerieVue.cabinet ? 'Envoyer par e-mail…' : 'Envoyer au comptable'}</button>
            <button class="btn btn-ghost" id="ecr-plan">Plan de comptes…</button>
          </div>
          ${phrasePaieEnTotaux(entries)}
          ${comptaTenueParCabinet() ? `<p class="small muted mt" id="ecr-od-cabinet">Ton cabinet tient ta comptabilité : c'est lui qui passe les opérations diverses et clôture l'exercice. Tu lis tes livres ici ; une opération (un loyer sans facture, une avance du gérant) se demande à lui.</p>` : ''}
          ${/* (1.388.60, issue 23, CHIFFRE-4 ; 1.390.162 : le troisième point, les biens) La balance du cabinet n'est pas tout à fait celle-ci : on le dit. */''}${messagerieVue && messagerieVue.cabinet ? '<p class="small muted mt" id="ecr-cabinet-lit">Ton cabinet lit tes pièces en direct : il n\'y a rien à lui envoyer. Ce bouton sert à les envoyer à quelqu\'un d\'autre, par e-mail. Sa balance peut différer de celle-ci sur trois points : la déclaration du mois n\'y est que lorsqu\'il l\'a passée ; ce que cette page range en soldes de départ (compte 12), il le range lui-même, souvent au compte d\'attente 471 ; et la dotation ou la cession d\'un bien (comptes 28, 681, 675) n\'y est qu\'une fois qu\'il a repris la fiche du bien.</p>' : ''}
        </div>

        <div class="panel" id="ecr-ods"><h2>Opérations diverses saisies à la main ${info('ecr.od')}</h2>
          ${ods.length ? `<div class="scroll-x"><table class="list compact"><thead><tr><th>Date</th><th>Pièce</th><th>Libellé</th><th class="r">Montant</th><th>Comptes</th><th></th></tr></thead><tbody>
            ${ods.map(o => { const v = C.odValide(o, company()); return `<tr data-od="${h(o.id)}">
              <td class="nw">${C.fmtDate(o.date)}</td><td class="nw"><strong>${h(o.piece)}</strong></td><td>${h(o.label)}</td>
              <td class="r nw">${montantCompta(v.debit)}</td>
              <td class="small muted">${h((o.lignes || []).map(l => l.compte).join(', '))}</td>
              ${rowMenuCell(o.id)}</tr>`; }).join('')}
          </tbody></table></div>`
            : `<div class="empty mini">Aucune opération diverse sur cette période. Ce qui n'a ni facture, ni achat, ni règlement — un loyer sans facture, une régularisation, une charge avancée par le gérant — se saisit ici, en partie double.</div>`}
        </div>

        <div class="panel"><h2>Journal centralisateur — exercice ${h(exo)} ${info('ecr.central')}</h2>
          ${/* (1.387.42, issue 16, constat 19) Un tableau de journaux (VT, AC, BQ… débit et crédit) est l'outil du comptable : pour le
               gérant il se replie, et le bouton d'export reste à la vue. */''}
          ${central.pieces ? `<details id="ecr-central-d"><summary class="small">Voir le tableau par journal et par mois (l'outil de ton comptable)</summary><div class="scroll-x"><table class="list compact" id="ecr-central"><thead><tr><th>Mois</th>${central.journaux.map(j => `<th class="r" colspan="2" title="${h(j.label)}">${h(j.code)} <span class="muted small">D / C</span></th>`).join('')}<th class="r">Débit</th><th class="r">Crédit</th><th class="r">Pièces</th></tr></thead><tbody>
            ${central.mois.map(m => `<tr class="${m.pieces ? '' : 'muted'}"><td class="nw">${h(m.label)}</td>${central.journaux.map(j => `<td class="r nw">${m.par[j.code].debit ? montantCompta(m.par[j.code].debit) : '—'}</td><td class="r nw">${m.par[j.code].credit ? montantCompta(m.par[j.code].credit) : '—'}</td>`).join('')}<td class="r nw">${m.debit ? montantCompta(m.debit) : '—'}</td><td class="r nw">${m.credit ? montantCompta(m.credit) : '—'}</td><td class="r">${m.pieces || '—'}</td></tr>`).join('')}
          </tbody><tfoot><tr class="total-row"><td>Total</td>${central.journaux.map(j => `<td class="r nw"><strong>${montantCompta(central.totaux[j.code].debit)}</strong></td><td class="r nw"><strong>${montantCompta(central.totaux[j.code].credit)}</strong></td>`).join('')}<td class="r nw"><strong>${montantCompta(central.debit)}</strong></td><td class="r nw"><strong>${montantCompta(central.credit)}</strong></td><td class="r"><strong>${central.pieces}</strong></td></tr></tfoot></table></div>
          </details>
          <div class="inline mt"><button class="btn" id="ecr-central-csv">Exporter le centralisateur</button></div>` : '<div class="empty">Aucune écriture sur cet exercice.</div>'}
        </div>

        <div class="panel"><h2>Par compte</h2>
          ${byAcc.length ? `<div class="scroll-x"><table class="list compact"><thead><tr><th>Compte</th><th>Intitulé</th><th class="r">Débit</th><th class="r">Crédit</th><th class="r">Solde</th></tr></thead><tbody>
            ${byAcc.map(a => `<tr>
              <td class="nw"><strong>${h(a.account)}</strong></td>
              <td class="muted">${h(C.accountLabel(data, a.account, (entries.find(e => e.account === a.account && e.role) || {}).tiers))}</td>
              <td class="r nw">${montantCompta(a.debit)}</td><td class="r nw">${montantCompta(a.credit)}</td>
              <td class="r nw">${montantCompta(a.solde)}</td></tr>`).join('')}
          </tbody></table></div>` : '<div class="empty">—</div>'}
          <!-- « Retenue à la source opérée » et « subie » s'affichent l'une SOUS l'autre, avec des
               numéros de compte voisins, et rien dans toute l'application ne les distinguait : deux
               mots de la même famille pour deux choses opposées, au seul endroit où on les voit
               côte à côte. -->
          <p class="small muted mt"><b>Retenue à la source opérée</b> : ce que <b>tu</b> as retenu en payant un fournisseur, et que tu dois reverser au Trésor à sa place — tu lui en remets l'attestation.
          <b>Subie</b> : ce que <b>tes clients</b> t'ont retenu sur tes factures, et que tu récupéreras sur ton impôt, avec l'attestation qu'ils te doivent. ${info('ecr.rs')}</p>
          <p class="small muted mt">Un compte inattendu ou un solde qui surprend se corrige dans le plan de comptes : les écritures se recalculent aussitôt.</p>
        </div>

        <div class="panel"><h2>Le détail</h2>
          ${entries.length ? `<div class="scroll-x"><table class="list compact" id="ecr-t">
            <thead>${sortHead(cols, ecrState.sort)}</thead>
            <tbody>${rows.map(e => `<tr>
              <td class="r nw muted">${e.numero}</td>
              <td class="nw">${C.fmtDate(e.date)}</td><td>${h(e.journal)}</td><td class="nw">${h(e.piece)}${marqueJustif(C.justificatifsDe(data, e))}</td>
              <td class="nw"><strong>${h(e.account)}</strong></td><td>${h(e.label)}</td>
              <td class="r nw">${e.debit ? montantCompta(e.debit) : '<span class="muted">—</span>'}</td>
              <td class="r nw">${e.credit ? montantCompta(e.credit) : '<span class="muted">—</span>'}</td>
              <td class="nw small muted">${h(e.lettre || '')}</td></tr>`).join('')}</tbody>
            <tfoot><tr class="total-row"><td colspan="6">Total de la sélection</td>
              <td class="r nw"><strong>${montantCompta(bal.debit)}</strong></td><td class="r nw"><strong>${montantCompta(bal.credit)}</strong></td><td></td></tr></tfoot>
          </table></div>${pagerBar(pg, { noun: 'écriture' })}`
            : '<div class="empty">Aucune pièce sur cette période.</div>'}
        </div>`;

      bindSort($('#c-body'), key => { ecrState.sort = toggleSort(ecrState.sort, key, cols); ecrState.page = 1; drawEntries(); });
      bindPager($('#c-body'), ecrState, drawEntries);
      const tag = comptaState.month ? `${comptaState.year}-${comptaState.month}` : comptaState.year;
      // (1.390.394) Ce que le fichier porte suit le mandat (`pourLeComptable`) ; l'écran, lui, garde les noms. Le tri de l'écran suit.
      const pourFichier = opts => applySort(C.livreJournal(data, company(), p, opts), cols, ecrState.sort);
      $('#ecr-csv').onclick = async () => {
        const f = await bridge.saveText(`ecritures-${tag}.csv`, C.toCsv(pourFichier(pourLeComptable()), C.entryCsvColumns()));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      // H3 — le fichier des écritures (FEC) : la période ENTIÈRE, jamais la page ni le tri de l'écran
      // (un fichier normé suit l'ordre de ses numéros). Un refus se dit avant d'enregistrer, pièce
      // par pièce ; un mois non clôturé se dit après, parce que ses numéros peuvent encore bouger.
      $('#ecr-fec').onclick = async () => {
        // (16 § 10.1, point 4) Un FEC se lit comme les livres complets : sans la paie, il ne s'écrit pas (choix par défaut, À VÉRIFIER).
        if (paieCachee()) return infoDialog('Le fichier FEC ne s\'écrit pas sans la paie', `Il n'aurait ni les salaires ni les charges sociales, et un FEC se lit comme les livres complets. Demande-le à ${company().managerName || 'la direction'} ou au cabinet.`);
        const r = C.fecEntreprise(data, company(), p, pourLeComptable());
        if (!r.ok) {
          infoDialog(r.vide ? 'Rien à exporter' : 'Le fichier FEC ne peut pas s\'écrire',
            r.vide ? 'Aucune écriture sur cette période.'
              : `${pl(r.refus.length, 'pièce')} ne passerai${r.refus.length > 1 ? 'ent' : 't'} pas l'import d'un logiciel comptable :\n\n${r.refus.slice(0, 8).map(x => `• ${x.piece} : ${x.motif}`).join('\n')}${r.refus.length > 8 ? `\n… et ${r.refus.length - 8} autres.` : ''}`);
          return;
        }
        const f = await bridge.saveText(r.nom, r.texte);
        if (!f) return;
        toast(`Fichier FEC enregistré : ${pl(r.pieces, 'pièce')}, ${pl(r.lignes, 'ligne')}.${r.provisoire ? ' Des mois de la période ne sont pas clôturés : leurs numéros peuvent encore bouger.' : ''}`);
      };
      if ($('#ecr-central-csv')) $('#ecr-central-csv').onclick = async () => {
        const f = await bridge.saveText(`centralisateur-${exo}.csv`, C.toCsv(C.centralisateurRows(central), C.centralisateurCsvColumns(central.journaux)));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      $('#ecr-mail').onclick = async () => {
        if (await demoBlock('Envoyer les écritures au comptable')) return;
        // L'e-mail va à quelqu'un qui n'est pas le cabinet relié : aucun mandat ne lui confie la paie.
        const lignes = pourFichier({ paieEnTotaux: true }), b = C.entriesBalance(lignes);
        const att = await bridge.saveTextSilent(`ecritures-${tag}.csv`, C.toCsv(lignes, C.entryCsvColumns()));
        await bridge.composeMail({
          to: messagerieVue && messagerieVue.cabinet ? '' : company().accountantEmail || '', subject: `Écritures ${periodLabel()} — ${company().name || ''}`,
          body: `Bonjour,\n\nVoici les écritures comptables de ${periodLabel()} : ${b.lines} lignes, ${b.pieces} pièces, débit = crédit = ${C.money(b.debit, cur)}.${lignesDePaie(lignes) ? ' La paie y est en totaux, sans le détail par salarié.' : ''}\n\nLes numéros de compte sont ceux réglés dans SkanFact ; dis-moi s'ils ne correspondent pas aux tiens, je les change.\n\nBien à toi,\n${company().name || ''}`
        });
        toast(messageOuvert(att ? 'le fichier des écritures' : null));
      };
      $('#ecr-plan').onclick = () => chartForm(drawEntries);
      // (1.390.244, Skander le 13/12/2026) La comptabilité confiée au cabinet : il écrit et clôture, l'entreprise lit. Une
      // opération diverse se lui demande (le serveur refuse aussi celle qu'on enverrait) ; celles d'avant restent lisibles.
      const odB = $('#ecr-od'); if (odB) odB.onclick = () => odForm(null, drawEntries);
      const odD = $('#ecr-od-demander'); if (odD) odD.onclick = () => { location.hash = '#/comptable'; };
      bindRowMenus($('#ecr-ods'), id => {
        const o = (data.ecrituresOD || []).find(x => x.id === id); if (!o || comptaTenueParCabinet()) return [];
        return [
          { icon: 'modifier', label: 'Modifier l\'opération', hint: 'Date, libellé, lignes', run: () => odForm(o, drawEntries) },
          { sep: true },
          { icon: 'supprimer', label: 'Supprimer l\'opération', hint: 'Elle disparaît des écritures', danger: true, run: async () => {
            if (closedBlock(o.date, 'Cette opération diverse')) return;
            await periodeValideeLue();
            const dvSup = dateDansLaPeriodeValidee([o.date]);
            if (!await confirmDialog(`Supprimer l'opération ${o.piece} — ${o.label} ?${dvSup ? ` ${phraseAnnulationValidee(dvSup, { sujet: 'Elle', fem: true })}` : ''}`, 'Supprimer', true)) return;
            const totalSup = C.odValide(o, company()).debit || 0;
            forget('ecrituresOD', o.id, o.label || '');
            data.ecrituresOD = data.ecrituresOD.filter(x => x.id !== o.id); save(true); drawEntries();
            if (dvSup) direAuComptableApres(`${o.piece} supprimée`, { fait: 'de supprimer', fem: true, annule: true, quoi: `l'opération diverse ${o.piece} « ${o.label} » datée du ${C.fmtDate(dvSup)} (${C.money(totalSup, company().currency)})` });
          } }
        ];
      });
    }

    // L'opération diverse (8.9.0) : la seule écriture que l'utilisateur ÉCRIT lui-même. Elle
    // n'entre qu'équilibrée — la fenêtre montre l'écart pendant la saisie et refuse tant qu'il
    // reste. Le numéro de pièce est pris à l'enregistrement, jamais avant (règle 6.0.0).
    function odForm(od, done) {
      const o = od ? deepCopy(od) : { id: C.uid(), date: C.today(), piece: '', journal: 'OD', label: '', lignes: [{ compte: '', label: '', debit: 0, credit: 0 }, { compte: '', label: '', debit: 0, credit: 0 }] };
      if (!Array.isArray(o.lignes) || !o.lignes.length) o.lignes = [{ compte: '', label: '', debit: 0, credit: 0 }, { compte: '', label: '', debit: 0, credit: 0 }];
      const proposes = C.comptesProposes(data, company());
      // (1.390.342, essai comptable T3) Une ligne au compte des clients (411) ou des fournisseurs (401, 404) dit LEQUEL : la
      // reprise d'une créance ou d'une dette se range alors sous ce tiers (balance auxiliaire, lettrage), et non sur le
      // compte collectif seul. L'essai reprenait 12 874,650 de créances que personne ne savait à qui réclamer.
      const sorteTiers = compte => /^411/.test(String(compte || '')) ? 'client' : /^40[14]/.test(String(compte || '')) ? 'fournisseur' : '';
      const optionsTiers = (sorte, choisi) => !sorte ? '' : `<option value="">— ${sorte === 'client' ? 'quel client ?' : 'quel fournisseur ?'}</option>`
        + (sorte === 'client' ? data.clients || [] : data.suppliers || []).slice().sort((x, y) => String(x.name || '').localeCompare(String(y.name || ''), 'fr'))
          .map(x => `<option value="${h(x.id)}" ${x.id === choisi ? 'selected' : ''}>${h(x.name || '—')}</option>`).join('');
      const ligneHtml = (l, i) => `<tr data-i="${i}">
        <td style="width:120px"><input type="text" class="od-compte mono" list="od-comptes" value="${h(l.compte || '')}" placeholder="616" inputmode="numeric"></td>
        <td class="small muted"><span class="od-lib">${h(C.accountLabel(data, l.compte || ''))}</span>
          <select class="od-tiers" data-sorte="${sorteTiers(l.compte)}" aria-label="Le client ou le fournisseur de cette ligne"${sorteTiers(l.compte) ? '' : ' hidden'}>${optionsTiers(sorteTiers(l.compte), l.tiersId || '')}</select></td>
        <td><input type="text" class="od-label" value="${h(l.label || '')}" placeholder="Libellé de la ligne (facultatif)"></td>
        <td style="width:110px"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="od-debit num montant" value="${l.debit ? h(frChiffre(l.debit)) : ''}"></td>
        <td style="width:110px"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="od-credit num montant" value="${l.credit ? h(frChiffre(l.credit)) : ''}"></td>
        <td><button type="button" class="btn btn-ghost od-del" title="Retirer la ligne" aria-label="Retirer la ligne">✕</button></td></tr>`;
      modal(`<h2>${od ? 'Modifier l\'opération diverse' : 'Opération diverse'} ${info('ecr.od')}</h2>
        <p class="small muted">Ce qui n'a ni facture, ni achat, ni règlement : un loyer sans facture, une charge avancée par le gérant, une régularisation. Autant au débit qu'au crédit, sinon rien ne s'enregistre. <em>À VÉRIFIER\u2060 avec ton comptable</em> pour le choix des comptes.</p>
        <form id="odf" class="grid-2">
          ${dateFieldHtml(lbl('Date', 'ecr.odDate'), 'date', o.date, {})}
          <label class="field">${lbl('Pièce', 'ecr.odPiece')}<input type="text" name="piece" value="${h(o.piece || '')}" placeholder="${od ? '' : 'attribuée à l\'enregistrement'}" ${od ? '' : 'disabled'}></label>
          <label class="field span-2 obligatoire">${lbl('Libellé', 'ecr.odLibelle')}<input type="text" name="label" value="${h(o.label || '')}" placeholder="Assurance annuelle du local, avancée par le gérant"></label>
        </form>
        <datalist id="od-comptes">${proposes.map(c => `<option value="${h(c.compte)}">${h(c.compte)} — ${h(c.label)}</option>`).join('')}</datalist>
        <div class="scroll-x mt"><table class="list compact" id="od-lignes" style="table-layout:fixed"><thead><tr><th style="width:120px">Compte</th><th style="width:170px">Intitulé</th><th>Libellé</th><th class="r" style="width:120px">Débit</th><th class="r" style="width:120px">Crédit</th><th style="width:56px"></th></tr></thead>
          <tbody>${o.lignes.map(ligneHtml).join('')}</tbody>
          <tfoot><tr class="total-row"><td colspan="3"><button type="button" class="btn btn-ghost" id="od-add">+ Ajouter une ligne</button></td><td class="r nw" id="od-td">—</td><td class="r nw" id="od-tc">—</td><td></td></tr></tfoot></table></div>
        <div id="od-ecart" class="small mt"></div>
        ${avertValideHtml('od-valide')}
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="od-ok">Enregistrer</button></div>`,
        (layer, close) => {
          // (1.303.0) Une opération datée dans la période que le cabinet a validée (la neuve, ou celle qu'on change, à sa nouvelle
          // date comme à l'ancienne) : dit sous l'écriture avant d'enregistrer. Rouverte sans rien changer, elle ne dit rien.
          const empreinteOd = x => JSON.stringify([x.date, x.label, (x.lignes || []).map(l => [l.compte, l.label || '', Number(l.debit) || 0, Number(l.credit) || 0])]);
          const valideDeLOd = (n, quandLu) => (!od || empreinteOd(n) !== empreinteOd(od) ? dateDansLaPeriodeValidee([n.date, od && od.date], quandLu) : '');
          const majValideOd = () => { const n = lire(); majAvertValide($('#od-valide', layer), valideDeLOd(n, majValideOd), n.date, { sujet: 'Cette opération', fem: true, neuve: !od, geste: 'En l\'enregistrant' }); };
          const lire = () => {
            const v = formValues($('#odf', layer));
            const lignes = $$('#od-lignes tbody tr', layer).map(tr => {
              const sel = $('.od-tiers', tr), sorte = sorteTiers($('.od-compte', tr).value.trim());
              const tiers = sorte && sel && sel.value ? (sorte === 'client' ? data.clients || [] : data.suppliers || []).find(x => x.id === sel.value) : null;
              return {
                compte: $('.od-compte', tr).value.trim(), label: $('.od-label', tr).value.trim(),
                debit: lireChiffre($('.od-debit', tr)), credit: lireChiffre($('.od-credit', tr)),
                ...(tiers ? { tiers: tiers.name || '', tiersId: tiers.id } : {})
              };
            });
            return { ...o, date: v.date, label: v.label, piece: od ? String(v.piece || '').trim() || o.piece : o.piece, lignes };
          };
          const recalc = () => {
            const v = C.odValide(lire(), company());
            $('#od-td', layer).textContent = montantCompta(v.debit); $('#od-tc', layer).textContent = montantCompta(v.credit);
            const ecart = C.round3(v.debit - v.credit);
            $('#od-ecart', layer).innerHTML = ecart ? `<span class="due">Écart de ${C.money(Math.abs(ecart), company().currency)} : l'écriture ne tombe pas juste.</span>` : (v.debit ? '<span class="ok">Débit = crédit : l\'écriture tombe juste.</span>' : '');
            $$('#od-lignes tbody tr', layer).forEach(tr => {
              const compte = $('.od-compte', tr).value.trim(), sel = $('.od-tiers', tr), sorte = sorteTiers(compte);
              $('.od-lib', tr).textContent = C.accountLabel(data, compte);
              // Le choix du tiers apparaît dès que le compte le demande ; il garde la ligne de sa place (le champ est réservé).
              if (sel && sel.dataset.sorte !== sorte) { const avant = sel.value; sel.dataset.sorte = sorte; sel.innerHTML = optionsTiers(sorte, avant); sel.hidden = !sorte; }
            });
            majValideOd();
          };
          $('#odf', layer).addEventListener('input', majValideOd);
          $('#odf', layer).addEventListener('change', majValideOd);
          const brancher = () => {
            $$('#od-lignes tbody tr', layer).forEach(tr => {
              $$('input', tr).forEach(inp => { inp.oninput = recalc; });
              $('.od-del', tr).onclick = () => { if ($$('#od-lignes tbody tr', layer).length <= 2) return toast('Une écriture garde au moins deux lignes.', true); tr.remove(); recalc(); };
            });
          };
          brancher(); recalc();
          $('#od-add', layer).onclick = () => {
            const tb = $('#od-lignes tbody', layer);
            tb.insertAdjacentHTML('beforeend', ligneHtml({ compte: '', label: '', debit: 0, credit: 0 }, tb.children.length));
            brancher(); $('#od-lignes tbody tr:last-child .od-compte', layer).focus();
          };
          $('#od-ok', layer).onclick = () => {
            const n = lire();
            const v = C.odValide(n, company());
            if (!v.ok) { if (!n.label.trim()) return refus('#odf input[name=label]', v.erreurs[0]); return toast(v.erreurs[0], true); }
            if (!od && licenceBlock('Créer une opération diverse')) return;
            if (closedBlock([od && od.date, n.date], 'Cette opération diverse')) return;
            const dvOd = valideDeLOd(n);
            if (!od) n.piece = C.odPiece(data, n.date);
            n.lignes = v.lignes;
            if (od) Object.assign(od, n); else data.ecrituresOD.push(n);
            save(true); close();
            if (dvOd) direAuComptableApres(`${n.piece} enregistrée`, { fait: od ? 'de modifier' : 'd\'enregistrer', fem: true, quoi: `l'opération diverse ${n.piece} « ${n.label} » datée du ${C.fmtDate(dvOd)} (${C.money(v.debit, company().currency)})` });
            else toast(`${n.piece} enregistrée`);
            if (done) done(n);
          };
        });
    }

    // Les six colonnes d'une balance, partagées par la générale et les auxiliaires : ouverture,
    // mouvements, soldes — chaque montant dans SA colonne, débit ou crédit, jamais un signe.
    const BAL_HEAD = `<th class="r">Ouverture D</th><th class="r">Ouverture C</th><th class="r">Débit</th><th class="r">Crédit</th><th class="r">Solde D</th><th class="r">Solde C</th>`;
    const balCells = r => ['ouvertureD', 'ouvertureC', 'debit', 'credit', 'soldeD', 'soldeC']
      .map(k => `<td class="r nw">${r[k] ? montantCompta(r[k]) : '<span class="muted">—</span>'}</td>`).join('');
    const balFoot = t => `<tr class="total-row"><td colspan="2">Totaux</td>${['ouvertureD', 'ouvertureC', 'debit', 'credit', 'soldeD', 'soldeC'].map(k => `<td class="r nw"><strong>${montantCompta(t[k])}</strong></td>`).join('')}</tr>`;

    // Les comptes auxiliaires s'écrivent sur les fiches (compteAux) la première fois qu'on en a
    // besoin : un code figé ne change plus, quoi qu'il arrive à la liste.
    function figerAuxiliaires() {
      if (!C.auxiliairesActifs(data)) return;
      if (C.numeroterAuxiliaires(data)) save();
    }

    // Le grand livre (8.8.0) : « mouvement de compte », le premier terme du comptable. Un compte,
    // ses lignes une à une, le solde qui avance — et le solde d'ouverture en tête, déduit de tout
    // ce qui précède la période.
    function drawGrandLivre() {
      figerAuxiliaires();
      const cur = company().currency;
      const p = period();
      const tout = C.grandLivre(data, company(), p, {});
      const choix = tout.comptes.map(c => ({ v: c.account, label: `${c.account} — ${c.label}` }));
      if (glState.compte && !tout.comptes.some(c => c.account.startsWith(glState.compte))) glState.compte = '';
      const gl = glState.compte ? C.grandLivre(data, company(), p, { compte: glState.compte }) : tout;
      const lignes = gl.lignes;
      $('#c-body').innerHTML = `
        <div class="panel"><h2>Grand livre — ${h(periodLabel())} ${info('gl.quoi')}</h2>
          <p class="small">Chaque compte, mouvement par mouvement, avec le solde qui avance. Le solde d'ouverture reprend tout ce qui précède la période ; les charges et les produits repartent de zéro au 1er janvier. ${info('gl.solde')}</p>
          <div class="inline mt" style="align-items:center;gap:10px;flex-wrap:wrap">
            <label class="field" style="min-width:320px;margin:0">${lbl('Compte', 'gl.compte')}
              ${combo({ name: 'glCompte', value: glState.compte, items: [{ v: '', label: 'Tous les comptes' }, ...choix], placeholder: 'Un compte, ou un début de numéro…' })}</label>
            <button class="btn" id="gl-csv" ${lignes ? '' : 'disabled'}>Exporter en CSV</button>
            <button class="btn btn-ghost" id="gl-plan">Plan de comptes…</button>
          </div>
          ${phrasePaieEnTotaux(gl.comptes.flatMap(c => c.lignes))}
          <div class="pay-grid mt">
            <div><div class="k-label">Comptes</div><div class="v">${gl.comptes.length}</div></div>
            <div><div class="k-label">Lignes</div><div class="v">${lignes}</div></div>
            <div><div class="k-label">Total débit</div><div class="v">${C.money(gl.debit, cur)}</div></div>
            <div><div class="k-label">Total crédit</div><div class="v">${C.money(gl.credit, cur)}</div></div>
          </div>
        </div>
        ${!tout.comptes.length
          ? '<div class="panel"><div class="empty">Aucune écriture sur cette période, et aucun solde reporté. Choisis un autre mois en haut à droite.</div></div>'
          : gl.comptes.map(c => `
        <div class="panel gl-compte" data-compte="${h(c.account)}"><h2><span class="mono">${h(c.account)}</span> ${h(c.label)}</h2>
          <div class="scroll-x"><table class="list compact gl-t">
            <thead><tr><th>Date</th><th>Journal</th><th>Pièce</th><th>Libellé</th>${c.lignes.some(e => e.role) ? '<th>Lettrage</th>' : ''}<th class="r">Débit</th><th class="r">Crédit</th><th class="r">Solde ${info('gl.solde')}</th></tr></thead>
            <tbody>
              <tr class="gl-ouv"><td class="nw muted">—</td><td></td><td></td><td class="muted">Solde d'ouverture</td>${c.lignes.some(e => e.role) ? '<td></td>' : ''}<td></td><td></td><td class="r nw">${montantCompta(c.ouverture)}</td></tr>
              ${c.lignes.map(e => `<tr>
                <td class="nw">${C.fmtDate(e.date)}</td><td>${h(e.journal)}</td><td class="nw">${h(e.piece)}${marqueJustif(C.justificatifsDe(data, e))}</td><td>${h(e.label)}</td>
                ${c.lignes.some(x => x.role) ? `<td class="nw small muted">${h(e.lettre || '')}</td>` : ''}
                <td class="r nw">${e.debit ? montantCompta(e.debit) : '<span class="muted">—</span>'}</td>
                <td class="r nw">${e.credit ? montantCompta(e.credit) : '<span class="muted">—</span>'}</td>
                <td class="r nw gl-solde">${montantCompta(e.solde)}</td></tr>`).join('')}
            </tbody>
            <tfoot><tr class="total-row"><td colspan="${c.lignes.some(e => e.role) ? 5 : 4}">Total du compte</td>
              <td class="r nw"><strong>${montantCompta(c.debit)}</strong></td><td class="r nw"><strong>${montantCompta(c.credit)}</strong></td>
              <td class="r nw"><strong>${montantCompta(c.solde)}</strong></td></tr></tfoot>
          </table></div>
        </div>`).join('')}`;
      bindCombo($('[data-combo=glCompte]'), { items: [{ v: '', label: 'Tous les comptes' }, ...choix], onPick: v => { glState.compte = v || ''; drawGrandLivre(); } });
      const tag = comptaState.month ? `${comptaState.year}-${comptaState.month}` : comptaState.year;
      $('#gl-csv').onclick = async () => {
        // (1.390.394) Le fichier suit le mandat, comme celui des écritures.
        const pourLui = C.grandLivre(data, company(), p, { compte: glState.compte, ...pourLeComptable() });
        const f = await bridge.saveText(`grand-livre-${tag}${glState.compte ? '-' + glState.compte : ''}.csv`, C.toCsv(C.grandLivreRows(pourLui), C.grandLivreCsvColumns()));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      $('#gl-plan').onclick = () => chartForm(drawGrandLivre);
    }

    // La balance (8.8.0) : tous les comptes sur une page, et des totaux qui doivent tomber juste.
    // C'est le premier document qu'un cabinet tire pour contrôler un dossier. Les auxiliaires
    // (clients, fournisseurs) disent qui doit quoi, tiers par tiers.
    function drawBalance() {
      figerAuxiliaires();
      const cur = company().currency;
      const p = period();
      const vue = balState.vue;
      const tag = comptaState.month ? `${comptaState.year}-${comptaState.month}` : comptaState.year;
      const VUES = [['generale', 'Générale'], ['clients', 'Auxiliaire clients'], ['fournisseurs', 'Auxiliaire fournisseurs'], ['lettrage', 'Lettrage']];
      // (1.302.0) Les vues de la balance en boutons segmentés, comme les onglets de la page (la DA des listes).
      const sel = `<div class="pa-seg mt" id="bal-vues" role="tablist" aria-label="Les vues de la balance">${VUES.map(([id, label]) => `<button type="button" role="tab" data-vue="${id}" aria-selected="${id === vue}" class="${id === vue ? 'active' : ''}">${label}</button>`).join('')}</div>`;
      let corps, csvRows = [], csvCols = [], nomCsv = '';
      if (vue === 'generale') {
        const b = C.balanceGenerale(data, company(), p, {});
        csvRows = b.rows; csvCols = C.balanceCsvColumns(); nomCsv = `balance-${tag}.csv`;
        corps = `
          <div class="pay-grid">
            <div><div class="k-label">Comptes</div><div class="v">${b.rows.length}</div></div>
            <div><div class="k-label">Mouvements débit</div><div class="v">${C.money(b.totals.debit, cur)}</div></div>
            <div><div class="k-label">Mouvements crédit</div><div class="v">${C.money(b.totals.credit, cur)}</div></div>
            <div><div class="k-label">Soldes débiteurs = créditeurs</div><div class="v ${b.equilibree ? 'ok' : 'due'}">${C.money(b.totals.soldeD, cur)}</div></div>
          </div>
          ${!b.rows.length ? '<div class="banner info"><span>Aucun compte mouvementé sur cette période, et aucun solde reporté.</span></div>'
            : b.equilibree ? '<div class="todo-ok" id="bal-ok">La balance tombe juste : ouverture, mouvements et soldes ont chacun le même total au débit et au crédit.</div>'
            : '<div class="banner" id="bal-ko"><span>La balance ne tombe pas juste — signale-le avant d\'envoyer quoi que ce soit.</span></div>'}
          ${b.rows.length ? `<div class="scroll-x mt"><table class="list compact" id="bal-t">
            <thead><tr><th>Compte</th><th>Intitulé</th>${BAL_HEAD}</tr></thead>
            <tbody>${b.rows.map(r => `<tr class="bal-c${h(r.classe)}"><td class="nw"><strong>${h(r.account)}</strong></td><td>${h(r.label)}</td>${balCells(r)}</tr>`).join('')}</tbody>
            <tfoot>${balFoot(b.totals)}</tfoot></table></div>` : ''}`;
      } else if (vue === 'lettrage') {
        // 8.9.0 : le lettrage est une LECTURE, pas une saisie — les règlements sont déjà rattachés à
        // leurs pièces. Ce qui est soldé porte sa lettre ; ce qui reste ouvert est listé, tiers par tiers.
        const lc = C.lettrage(data, company(), 'clients', C.today());
        const lf = C.lettrage(data, company(), 'fournisseurs', C.today());
        const bloc = (l, qui) => `
          <h3 class="mt">${qui === 'clients' ? 'Clients' : 'Fournisseurs'} — ${pl(l.lettrees, 'pièce')} lettrée${l.lettrees > 1 ? 's' : ''}, ${pl(l.ouverts, 'pièce')} ouverte${l.ouverts > 1 ? 's' : ''}, reste ${C.money(l.reste, cur)}</h3>
          ${l.ouverts ? `<div class="scroll-x"><table class="list compact" id="let-${qui}"><thead><tr><th>Compte</th><th>${qui === 'clients' ? 'Client' : 'Fournisseur'}</th><th>Pièce</th><th>Date</th><th>Échéance</th><th class="r">Montant</th><th class="r">${qui === 'clients' ? 'Avoirs' : 'Avoirs et acomptes'}</th><th class="r">Réglé</th><th class="r">Reste</th></tr></thead><tbody>
            ${l.rows.flatMap(r => r.ouverts.map(o => `<tr class="${o.retard ? 'b-late' : ''}" data-go="${h(qui === 'clients' ? '#/doc/' + o.id : '#/achat/' + o.id)}" style="cursor:pointer">
              <td class="nw"><strong>${h(r.account)}</strong></td><td>${h(r.tiers)}</td><td class="nw">${h(o.piece)}</td><td class="nw">${C.fmtDate(o.date)}</td>
              <td class="nw ${o.retard ? 'due' : ''}">${o.echeance ? C.fmtDate(o.echeance) : '—'}</td>
              <td class="r nw">${montantCompta(o.montant)}</td><td class="r nw">${o.avoirs ? montantCompta(o.avoirs) : '—'}</td><td class="r nw">${o.regle ? montantCompta(o.regle) : '—'}</td><td class="r nw"><strong>${montantCompta(o.reste)}</strong></td></tr>`)).join('')}
          </tbody><tfoot><tr class="total-row"><td colspan="8">Reste à lettrer</td><td class="r nw"><strong>${montantCompta(l.reste)}</strong></td></tr></tfoot></table></div>`
            : `<div class="todo-ok">Tout est lettré : aucune pièce ${qui === 'clients' ? 'client' : 'fournisseur'} ouverte.</div>`}`;
        csvRows = lc.rows.flatMap(r => r.ouverts.map(o => ({ role: 'client', account: r.account, tiers: r.tiers, ...o }))).concat(lf.rows.flatMap(r => r.ouverts.map(o => ({ role: 'fournisseur', account: r.account, tiers: r.tiers, ...o }))));
        csvCols = [{ key: 'role', label: 'Rôle' }, { key: 'account', label: 'Compte' }, { key: 'tiers', label: 'Tiers' }, { key: 'piece', label: 'Pièce' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'echeance', label: 'Échéance' }, { key: 'montant', label: 'Montant', type: 'money' }, { key: 'avoirs', label: 'Avoirs et acomptes', type: 'money' }, { key: 'regle', label: 'Réglé', type: 'money' }, { key: 'reste', label: 'Reste', type: 'money' }];
        nomCsv = `lettrage-${C.today()}.csv`;
        corps = `<p class="small">Une facture soldée et ses règlements portent la même lettre — son numéro — dans le livre-journal et le grand livre. Ici, ce qui reste <b>ouvert</b> à ce jour, tiers par tiers : c'est la liste que ton comptable te demande avant de clôturer. ${info('bal.lettrage')}</p>${bloc(lc, 'clients')}${bloc(lf, 'fournisseurs')}`;
      } else {
        const b = C.balanceAuxiliaire(data, company(), p, vue, {});
        csvRows = b.rows; csvCols = C.balanceAuxCsvColumns(); nomCsv = `balance-${vue}-${tag}.csv`;
        const qui = vue === 'clients' ? 'client' : 'fournisseur';
        corps = `
          <p class="small">Un ${qui} par ligne : ce qu'il ${vue === 'clients' ? 'devait' : 'était dû'} à l'ouverture, ce qui a été ${vue === 'clients' ? 'facturé et encaissé' : 'acheté et réglé'} sur la période, et ce qui reste. ${info('bal.aux')}
            ${C.auxiliairesActifs(data) ? '' : '<br><span class="muted">Les tiers partagent encore le compte collectif ; « Plan de comptes… » active un sous-compte par tiers (411001, 401001…), comme les cabinets les tiennent.</span>'}</p>
          ${!b.rows.length ? `<div class="empty">Aucun ${qui} mouvementé sur cette période.</div>`
            : `<div class="scroll-x"><table class="list compact" id="bal-aux">
            <thead><tr><th>Compte</th><th>${vue === 'clients' ? 'Client' : 'Fournisseur'}</th>${BAL_HEAD}</tr></thead>
            <tbody>${b.rows.map(r => `<tr><td class="nw"><strong>${h(r.account)}</strong></td><td>${h(r.tiers)}</td>${balCells(r)}</tr>`).join('')}</tbody>
            <tfoot>${balFoot(b.totals)}</tfoot></table></div>`}`;
      }
      $('#c-body').innerHTML = `
        <div class="panel"><h2>Balance — ${h(periodLabel())} ${info('bal.quoi')}</h2>
          <p class="small">Tous les comptes sur une page : le solde à l'ouverture de la période, les mouvements, le solde à la fin. <em>À VÉRIFIER\u2060 avec ton comptable :</em> les numéros de compte sont ceux du plan réglé dans SkanFact.</p>
          ${sel}
          <div class="inline mt">
            <button class="btn" id="bal-csv">Exporter en CSV</button>
            <button class="btn btn-ghost" id="bal-plan">Plan de comptes…</button>
          </div>
        </div>
        <div class="panel">${corps}</div>`;
      $$('#bal-vues button').forEach(b => b.onclick = () => { balState.vue = b.dataset.vue; drawBalance(); });
      $$('#c-body tr[data-go]').forEach(tr => { tr.onclick = () => navigate(tr.dataset.go); });
      $('#bal-csv').onclick = async () => {
        const f = await bridge.saveText(nomCsv, C.toCsv(csvRows, csvCols));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      $('#bal-plan').onclick = () => chartForm(drawBalance);
    }

    // Les états financiers (9.0.0) : le bilan et l'état de résultat déduits de la balance de
    // l'exercice. Une présentation d'ensemble, pas la liasse — c'est le cabinet qui l'établit, et
    // c'est écrit. Ce qui est garanti : actif = passif, et le résultat des deux états est le même.
    function drawEtats() {
      figerAuxiliaires();
      const cur = company().currency;
      const p = period();
      const y = p.from.slice(0, 4);
      const t = C.today();
      // Sur l'année en cours, l'arrêté est à aujourd'hui ; sur un mois choisi, à la fin du mois.
      const to = comptaState.month ? (p.to > t ? t : p.to) : (y === t.slice(0, 4) ? t : `${y}-12-31`);
      const e = C.etatsFinanciers(data, company(), y, to, {});
      // En cours d'exercice, deux écritures d'inventaire attendent le 31 décembre : la dotation et
      // la variation du stock. La phrase les nomme toutes les deux et refait le calcul qui mène au
      // résultat simplifié — seulement s'il tombe juste : une égalité affichée se vérifie (10.14.0).
      const enAttente = (() => {
        const dot = e.dotationEnAttente || 0, vs = e.variationStockEnAttente || 0;
        if (!dot && !vs) return '';
        const sr = C.simpleResult(data, company(), { from: `${y}-01-01`, to }).resultat;
        const tombe = Math.abs(C.round3(e.resultat - dot + vs) - sr) < 0.002;
        const stocks = (e.actif.find(g => g.titre === 'Stocks') || { total: 0 }).total;
        const quoi = [
          dot ? `la dotation aux amortissements (${C.money(dot, cur)} au ${C.fmtDate(to)})` : '',
          vs ? `la variation du stock depuis le dernier inventaire (${moneySigne(vs, cur)} : ${C.money(C.round3(stocks + vs), cur)} sur l'étagère, ${C.money(stocks, cur)} au bilan)` : ''
        ].filter(Boolean);
        return `<p class="small muted mt" id="et-attente">${quoi.length > 1 ? 'Deux écritures d\'inventaire ne s\'écrivent' : 'Une écriture d\'inventaire ne s\'écrit'} qu'au 31 décembre, et le résultat ci-dessus ne ${quoi.length > 1 ? 'les' : 'la'} compte pas encore : ${quoi.join(' et ')}. Le <a href="#/compta" data-onglet="tva">résultat simplifié</a> ${quoi.length > 1 ? 'les' : 'la'} compte déjà${tombe ? ` : ${C.money(e.resultat, cur)}${dot ? ` − ${C.money(dot, cur)}` : ''}${vs ? ` ${vs > 0 ? '+' : '−'} ${C.money(Math.abs(vs), cur)}` : ''} = ${C.money(sr, cur)}` : ''}.</p>`;
      })();
      const tab = (g) => g.lignes.length ? `<table class="list compact"><tbody>${g.lignes.map(l => `<tr><td class="nw"><strong>${h(l.account)}</strong></td><td>${h(l.label)}</td><td class="r nw">${montantCompta(l.montant)}</td></tr>`).join('')}
        <tr class="total-row"><td colspan="2">${h(g.titre)}</td><td class="r nw"><strong>${montantCompta(g.total)}</strong></td></tr></tbody></table>` : `<p class="small muted">${h(g.titre)} : —</p>`;
      $('#c-body').innerHTML = `
        <div class="panel"><h2>États financiers — exercice ${h(y)}, arrêtés au ${C.fmtDate(to)} ${info('etats.quoi')}</h2>
          <p class="small">Le bilan et l'état de résultat, déduits de la balance de l'exercice. Une présentation d'ensemble pour savoir où tu en es : <em>ce n'est pas la liasse fiscale, c'est ton comptable qui l'établit, à partir de ces chiffres.</em> <em>À VÉRIFIER\u2060 avec lui.</em></p>
          <div class="pay-grid">
            <div><div class="k-label">Total actif</div><div class="v">${C.money(e.totalActif, cur)}</div></div>
            <div><div class="k-label">Total passif</div><div class="v ${e.equilibre ? 'ok' : 'due'}">${C.money(e.totalPassif, cur)}</div></div>
            <div><div class="k-label">Résultat de l'exercice</div><div class="v ${e.resultat >= 0 ? 'ok' : 'due'}" id="et-resultat">${C.money(e.resultat, cur)}</div></div>
            <div><div class="k-label">Produits − charges</div>${/* (1.390.43, issue 8 DIR-27) « 45 132,000 DT − » puis « 49 508,692 DT » : le signe restait seul en bout de ligne. Il part avec le montant qu'il retranche. */''}<div class="v"><span class="nw">${C.money(e.produits.total, cur)}</span> <span class="nw">−\u00a0${C.money(e.charges.total, cur)}</span></div></div>
          </div>
          ${e.equilibre ? '<div class="todo-ok" id="et-ok">Actif = passif : le bilan tient debout.</div>' : '<div class="banner" id="et-ko"><span>Le bilan ne tombe pas juste — signale-le avant d\'envoyer quoi que ce soit.</span></div>'}
          ${enAttente}
          <div class="inline mt"><button class="btn" id="et-csv">Exporter en CSV</button><button class="btn btn-ghost" id="et-plan">Plan de comptes…</button></div>
        </div>
        <div class="split">
          <div class="panel"><h2>Bilan — actif ${info('etats.bilan')}</h2>${e.actif.map(tab).join('')}
            <p class="mt"><strong>Total actif : ${C.money(e.totalActif, cur)}</strong></p></div>
          <div class="panel"><h2>Bilan — passif</h2>${e.passif.map(tab).join('')}
            <table class="list compact"><tbody><tr class="total-row"><td colspan="2">Résultat de l'exercice</td><td class="r nw"><strong>${montantCompta(e.resultat)}</strong></td></tr></tbody></table>
            <p class="mt"><strong>Total passif : ${C.money(e.totalPassif, cur)}</strong></p></div>
        </div>
        <div class="split">
          <div class="panel"><h2>État de résultat — produits ${info('etats.resultat')}</h2>${tab(e.produits)}</div>
          <div class="panel"><h2>État de résultat — charges</h2>${tab(e.charges)}
            <p class="mt"><strong>Résultat de l'exercice : ${C.money(e.resultat, cur)}</strong> ${e.resultat >= 0 ? '(bénéfice)' : '(perte)'}</p></div>
        </div>`;
      $('#et-csv').onclick = async () => {
        const f = await bridge.saveText(`etats-financiers-${y}.csv`, C.toCsv(C.etatsCsvRows(e), C.etatsCsvColumns()));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      $('#et-plan').onclick = () => chartForm(drawEtats);
      const lien = $('#c-body a[data-onglet]');
      if (lien) lien.onclick = ev => { ev.preventDefault(); comptaState.tab = lien.dataset.onglet; draw(); $$('#c-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === lien.dataset.onglet)); };
    }

    // Le plan de comptes. Aucun numéro n'est certain : le comptable a le dernier mot, donc tout
    // se modifie, et « Revenir aux comptes proposés » ramène la proposition de départ.
    function chartForm(done) {
      const acc = C.chartAccounts(data);
      const keys = Object.keys(C.DEFAULT_ACCOUNTS);
      modal(`<h2>Plan de comptes</h2>
        <p class="small muted">Demande ces numéros à ton comptable : ce sont les siens qui comptent, pas les nôtres. Les écritures exportées les reprendront tels quels. <em>À VÉRIFIER\u2060.</em></p>
        <form id="chf"><table class="list compact"><tbody>
          ${keys.map(k => `<tr><td>${h(C.ACCOUNT_LABELS[k] || k)}</td>
            <td style="width:140px"><input type="text" name="${h(k)}" value="${h(acc[k])}" placeholder="${h(C.DEFAULT_ACCOUNTS[k])}"></td></tr>`).join('')}
        </tbody></table>
        <label class="check mt"><input type="checkbox" name="auxiliaires" ${C.auxiliairesActifs(data) ? 'checked' : ''}> Un sous-compte par client et par fournisseur (411001, 401001…) ${info('plan.aux')}</label>
        ${/* (1.390.348, essai comptable T22) Loyer, téléphone, publicité : tout allait au compte des charges. Chaque catégorie de
          dépense a sa case ; vide, elle suit le compte des charges. La proposition ne remplit que les cases vides. */''}
        <details class="mt" id="ch-cat" ${Object.keys(data.comptesCharges || {}).length ? '' : 'open'}>
          <summary><strong>Les charges, par catégorie</strong> ${info('plan.categories')}</summary>
          <p class="small muted">Chaque dépense va au compte de sa catégorie, pour que l'état de résultat sépare le loyer, le téléphone ou la publicité. Une case vide suit le compte des charges (${h(acc.charges)}). <em>À VÉRIFIER\u2060.</em></p>
          <table class="list compact"><tbody>
            ${C.expenseCategories(data).map(cat => `<tr><td>${h(cat)}</td>
              <td style="width:140px"><input type="text" data-cat="${h(cat)}" aria-label="Compte de « ${h(cat)} »" value="${h((data.comptesCharges || {})[cat] || '')}" placeholder="${h(acc.charges)}"></td></tr>`).join('')}
          </tbody></table>
          <button type="button" class="btn mt" id="ch-cat-prop">Proposer un compte par catégorie</button>
        </details>
        </form>
        <details class="mt"><summary class="small">Le plan comptable tunisien, pour nommer les comptes (${C.PLAN_COMPTABLE.length} intitulés)</summary>
          <div style="max-height:260px;overflow:auto"><table class="list compact"><tbody>
            ${C.PLAN_COMPTABLE.map(([n, l]) => `<tr><td class="nw ${n.length === 1 ? '' : 'muted'}" style="padding-inline-start:${4 + (n.length - 1) * 10}px"><strong>${h(n)}</strong></td><td>${h(l)}</td></tr>`).join('')}
          </tbody></table></div>
          <p class="small muted">Nomenclature du Système comptable des entreprises (1996). Elle sert à écrire l'intitulé d'un compte à l'écran et dans les exports ; elle n'impose rien. <em>À VÉRIFIER\u2060.</em></p>
        </details>
        <div class="modal-actions"><button class="btn btn-ghost" id="ch-reset">Revenir aux comptes proposés</button>
          <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ch-ok">Enregistrer</button></div>`,
        (layer, close) => {
          // Ce bouton jette des numéros de compte que le cabinet a dictés un par un. Il ne s'exécute
          // pas sur un clic : une fois la fenêtre fermée, plus rien ne les retrouve.
          $('#ch-reset', layer).onclick = async () => {
            const perso = Object.keys(data.chartAccounts || {}).length;
            if (perso && !await confirmDialog(
              `Remettre les ${perso} compte${perso > 1 ? 's' : ''} que tu as modifié${perso > 1 ? 's' : ''} à la proposition de départ ?\n\n`
              + 'Les numéros que ton comptable t\'a donnés seront perdus : il n\'y a pas de retour en arrière une fois la fenêtre fermée.',
              'Remettre la proposition', true)) return;
            delete data.chartAccounts; save(); close(); toast('Comptes remis à la proposition de départ'); if (done) done();
          };
          // La proposition remplit les cases vides : un numéro que le comptable a dicté ne se remplace pas.
          $('#ch-cat-prop', layer).onclick = () => {
            let n = 0;
            $$('input[data-cat]', layer).forEach(i => {
              const p = C.DEFAULT_COMPTES_CHARGES[i.dataset.cat];
              if (p && !i.value.trim()) { i.value = p; n++; }
            });
            toast(n ? `${n} compte${n > 1 ? 's' : ''} proposé${n > 1 ? 's' : ''} : vérifie-les avec ton comptable, puis « Enregistrer ».` : 'Chaque catégorie de la proposition a déjà son compte.');
          };
          $('#ch-ok', layer).onclick = () => {
            const v = formValues($('#chf', layer));
            const out = {};
            keys.forEach(k => { const val = String(v[k] || '').trim(); if (val && val !== C.DEFAULT_ACCOUNTS[k]) out[k] = val; });
            if (Object.keys(out).length) data.chartAccounts = out; else delete data.chartAccounts;
            const parCat = {};
            $$('input[data-cat]', layer).forEach(i => { const val = i.value.trim(); if (val) parCat[i.dataset.cat] = val; });
            if (Object.keys(parCat).length) data.comptesCharges = parCat; else delete data.comptesCharges;
            // Les sous-comptes par tiers : on fige les codes dès qu'on les active, pour que le
            // 411004 d'aujourd'hui soit encore le même client dans six mois.
            data.auxiliaires = !!$('input[name=auxiliaires]', layer).checked;
            if (data.auxiliaires) C.numeroterAuxiliaires(data);
            save(); close(); toast('Plan de comptes enregistré'); if (done) done();
          };
        });
    }

    // Pourquoi le panneau n'a rien à clôturer, dit à partir de `C.rienACloturer` (E-06) : une
    // entreprise qui vient de commencer a des pièces, toutes dans le mois en cours, et « aucune pièce
    // datée » la faisait douter de ce qu'elle venait de saisir. Chaque phrase donne le jour où le
    // premier mois deviendra clôturable — c'est la seule chose qu'on peut faire de cette information.
    function phraseRienACloturer(r) {
      const des = `à partir du 1er ${C.monthLabel(r.des)}`;
      if (r.cas === 'aucune') return 'Aucune pièce datée pour l\'instant : il n\'y a encore rien à clôturer.';
      if (r.cas === 'a-jour') return `Tout est clôturé jusqu'au mois en cours : ${h(r.mois)} se clôturera une fois terminé, ${des}.`;
      const qui = r.n === 1 ? 'Ta seule pièce est datée' : `Tes ${r.n} pièces sont toutes datées`;
      const quand = r.enCours ? `${h(r.mois)}, le mois en cours` : r.n === 1 ? h(r.mois) : `${h(r.mois)} ou après`;
      return `${qui} de ${quand} : un mois se clôture une fois terminé, donc ${des}.`;
    }

    function drawClosures() {
      const closed = C.closedUntil(data);
      const months = C.closableMonths(data, C.today());
      const next = months[0] || null;
      const checks = next ? C.closureChecks(data, company(), next.from, next.to, { reserves: licence.reserves || [], sansPiecesJointes: bridge.piecesJointes === false }) : [];
      const log = C.closureLog(data);
      const blocking = checks.filter(c => c.level === 'danger');
      // (1.301.0) Le cabinet valide ses livres de son côté : jusqu'où, lu au serveur. L'onglet disait « Aucune période n'est
      // clôturée » à un client dont le cabinet avait validé septembre — et un achat de septembre saisi ensuite lui arrivait
      // comme une correction, sans que personne ne l'ait dit.
      const avecCab = !!(messagerieVue && messagerieVue.cabinet);
      const valideCab = avecCab && livresCabinetLus && !livresCabinetLus.enCours && !livresCabinetLus.illisible ? livresCabinetLus.valideJusqua || '' : '';
      // (1.390.285, essai B n° 112) Le contrôle disait « rien à signaler » d'un janvier dont une contre-passation de 48 215,640
      // dormait au brouillard du cabinet : il ne regardait que les pièces de la gérante. Il lit aussi ce qui attend chez lui.
      const cleBrl = avecCab && next && bridge.messagerie && bridge.messagerie.resume ? `${next.from}|${next.to}` : '';
      if (cleBrl && (!brouillardCabLu || brouillardCabLu.cle !== cleBrl || Date.now() - brouillardCabLu.lu > 60_000)) {
        const lu = brouillardCabLu = { cle: cleBrl, n: brouillardCabLu && brouillardCabLu.cle === cleBrl ? brouillardCabLu.n : 0, lu: Date.now() };
        Promise.resolve(bridge.messagerie.resume(next.from, next.to)).then(r => {
          const n = Number(r && r.brouillard) || 0;
          if (brouillardCabLu !== lu || lu.n === n) return;
          lu.n = n;
          if (comptaState.tab === 'clotures' && $('#c-body')) drawClosures();
        }).catch(() => {});
      }
      const nBrl = cleBrl && brouillardCabLu && brouillardCabLu.cle === cleBrl ? brouillardCabLu.n : 0;
      if (nBrl) checks.push({ id: 'brouillard-cabinet', level: 'info', label: `${nBrl > 1 ? `${nBrl} écritures attendent` : '1 écriture attend'} la validation de ton cabinet`,
        detail: `Datée${nBrl > 1 ? 's' : ''} de ${next.label}, ${nBrl > 1 ? 'elles sont' : 'elle est'} encore au brouillard de ses livres : ta clôture ne ${nBrl > 1 ? 'les' : 'la'} fige pas. Demande-lui où il en est.`, count: nBrl });
      // Un seul bouton pour un geste : quand le mois validé est le prochain à clôturer, c'est « Clôturer septembre », plus bas.
      const clotPossible = valideCab && valideCab > (closed || '') && months.some(m => m.to === valideCab);
      const aligner = clotPossible && !(next && next.to === valideCab) ? valideCab : '';
      const ligneCabinet = !valideCab ? '' : `<div class="cpt-cab-clot" id="clot-cabinet"><p>${lfIc('coche', 15, 2.4)}<span>Ton cabinet a validé tes livres jusqu'au <strong>${h(C.fmtDate(valideCab))}</strong> : ses écritures de cette période ne bougent plus chez lui. ${info('clot.cabinet2')}</span></p>
          ${valideCab > (closed || '') ? `<p class="small">Chez toi, des pièces de cette période peuvent encore changer : chez lui, un changement s'écrirait comme une correction au ${h(C.fmtDate(C.addDays(valideCab, 1)))}, le premier jour encore ouvert.${clotPossible ? ' Clôture-les aussi, pour qu\'elles restent comme il les a validées.' : ''}</p>
          ${aligner ? `<div class="inline"><button class="btn btn-sm" id="clot-aligner">Clôturer jusqu'au ${h(C.fmtDate(aligner))}</button></div>` : ''}` : ''}</div>`;
      // Le texte prêt pour la conversation : ce qui vient d'être clôturé ou rouvert.
      const texteClotureAuCabinet = e => (e.action === 'reouverture'
        ? `Bonjour, j'ai rouvert ${e.until ? `mes mois à partir du ${C.fmtDate(C.addDays(e.until, 1))}` : 'toutes mes périodes clôturées'}${e.reason ? `, motif : ${e.reason}` : ''}. Des pièces de ces mois peuvent changer : je te dirai lesquelles.`
        : `Bonjour, j'ai clôturé jusqu'au ${C.fmtDate(e.until)} : mes pièces jusqu'à cette date ne bougeront plus.`);
      const direAuCabinet = (msg, e) => { if (avecCab) toastUndo(msg, () => ecrireAuComptable(texteClotureAuCabinet(e)), 'Le dire à mon comptable'); else toast(msg); };

      $('#c-body').innerHTML = `
        <div class="panel"><h2>État ${info('clot.etat')}</h2>
          ${closed
            ? `<p>Tout ce qui est daté jusqu'au <strong>${C.fmtDate(closed)}</strong> est clôturé : plus aucune pièce de cette période ne peut être créée, modifiée ou supprimée.</p>`
            : `<p>Aucune période n'est clôturée${avecCab ? ' chez toi' : ''}. Tes pièces passées peuvent encore être modifiées — y compris celles que ton comptable a déjà reçues.</p>`}
          ${ligneCabinet}
          <p class="small muted">Clôturer un mois est la promesse que ce mois ne bougera plus. C'est ce qui permet à ton comptable de travailler sur un dossier stable. Une réouverture reste possible, avec un motif, et elle est inscrite dans le journal ci-dessous.</p>
        </div>

        <div class="panel"><h2>Clôturer ${info('clot.cloturer')}</h2>
          ${!next
            ? `<div class="empty" id="clot-rien">${phraseRienACloturer(C.rienACloturer(data, C.today()))}</div>`
            : `<p>Prochain mois à clôturer : <strong>${h(next.label)}</strong> <span class="muted small">(du ${C.fmtDate(next.from)} au ${C.fmtDate(next.to)})</span></p>
               ${checks.length
                 ? `<div class="panel sub" style="margin:12px 0">
                      <h3 style="margin-top:0">À regarder avant de clôturer</h3>
                      <table class="list compact"><tbody>
                        ${checks.map(c => `<tr class="${c.level === 'danger' ? 'row-warn' : ''}"><td><strong>${h(c.label)}</strong><div class="small muted">${h(c.detail)}</div></td>
                          <td class="r nw">${c.count == null ? '' : c.count}</td>
                          <td class="r nw">${actionDeControle(c.id) ? `<button class="btn btn-sm" data-check="${h(c.id)}">${h(actionDeControle(c.id).label)}</button>` : ''}</td></tr>`).join('')}
                      </tbody></table>
                      <p class="small muted">Tu peux clôturer quand même : ces points sont là pour que tu les voies, pas pour t'empêcher d'avancer.</p>
                    </div>`
                 : '<p class="small" style="color:var(--primary)">Rien à signaler sur ce mois.</p>'}
               <div class="inline mt">
                 <button class="btn btn-primary" id="do-close">Clôturer ${h(next.label)}</button>
                 ${months.length > 1 ? `<button class="btn" id="close-to">Clôturer jusqu'à un mois plus récent…</button>` : ''}
               </div>`}
        </div>

        ${/* 10.12.0 — « Rien n'est clôturé, donc rien à rouvrir » dans un cadre de 110 px, sous un État
             qui venait de le dire : un panneau qui n'a rien à proposer ne s'affiche pas. */''}
        ${closed ? `<div class="panel"><h2>Rouvrir ${info('clot.rouvrir')}</h2>
          <p class="small">Rouvrir sert quand une pièce a été oubliée dans une période déjà clôturée. <strong>Préviens ton comptable</strong> : les chiffres qu'il a reçus vont changer. ${avecCab ? 'Le motif que tu écris ici reste dans le journal des clôtures, avec la date ; « Le dire à mon comptable » l\'ouvre ensuite dans votre conversation, déjà écrit.' : 'Le motif que tu écris ici reste dans le journal des clôtures, avec la date — il ne part pas tout seul chez lui.'}</p>
          <button class="btn btn-danger" id="do-reopen">Rouvrir une période…</button>
        </div>` : ''}

        <div class="panel"><h2>Journal des clôtures ${info('clot.journal')}</h2>
          ${log.length
            ? `<div class="scroll-x"><table class="list compact"><thead><tr><th>Action</th><th>Jusqu'au</th><th>Le</th><th>Par</th><th>Motif</th>${avecCab ? '<th></th>' : ''}</tr></thead><tbody>
                ${log.map((e, i) => `<tr><td><span class="badge ${e.action === 'reouverture' ? 'b-late' : 'b-paid'}">${h(C.CLOSURE_ACTIONS[e.action] || e.action)}</span></td>
                  <td class="nw">${e.until ? C.fmtDate(e.until) : '<span class="muted">tout rouvert</span>'}</td>
                  ${/* (1.331.0) Le jour du geste et qui l'a fait : la ligne qu'on relit le jour où un chiffre a bougé. */''}
                  <td class="nw">${e.at ? h(C.fmtDate(new Date(e.at).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }))) : '<span class="muted">—</span>'}</td>
                  <td>${e.by ? h(e.by) : '<span class="muted">—</span>'}</td>
                  <td class="small">${h(e.reason || '')}${e.previous ? `<div class="muted">auparavant : ${C.fmtDate(e.previous)}</div>` : ''}</td>
                  ${avecCab ? `<td class="r">${i === 0 ? '<button class="btn btn-sm" id="clot-dire">Le dire à mon comptable</button>' : ''}</td>` : ''}</tr>`).join('')}
              </tbody></table></div>`
            : '<div class="empty mini">Aucune clôture pour l\'instant : chaque clôture et chaque réouverture s\'inscriront ici, avec leur motif.</div>'}
        </div>`;

      // Les contrôles avant clôture étaient du TEXTE : « 3 achats sans justificatif » sans rien pour
      // les ouvrir, alors que la même liste porte ses boutons à un onglet de distance (Cabinet).
      // Même table, même branchement — un manque qu'on ne peut pas ouvrir n'est pas un manque,
      // c'est un reproche.
      $$('[data-check]').forEach(b => b.onclick = () => actionDeControle(b.dataset.check).run(checks.find(c => c.id === b.dataset.check)));

      if ($('#do-close')) $('#do-close').onclick = async () => {
        const warn = blocking.length
          ? `\n\n${pl(blocking.length, 'point')} à régler d'abord : ${blocking.map(c => c.label).join(', ')}.`
          : '';
        if (!await confirmDialog(`Clôturer ${next.label} ?\n\nAprès ça, aucune pièce datée du ${C.fmtDate(next.from)} au ${C.fmtDate(next.to)} ne pourra plus être créée, modifiée ou supprimée. Tu pourras rouvrir si besoin, avec un motif.${warn}`, 'Clôturer', false)) return;
        const r = C.closePeriod(data, next.to, { at: Date.now(), by: quiFait() });
        if (r.error) return toast(r.error, true);
        save(true); draw(); updateNavCounts(); direAuCabinet(`${next.label} clôturé`, { action: 'cloture', until: next.to });
      };

      // `vise` : le dernier mois demandé par un autre écran (le paquet d'août propose « Clôturer
      // jusqu'à août 2026… » quand juin et juillet ne le sont pas encore — 10.14.0).
      const ouvrirJusqua = vise => {
        // (1.362.5) Parti pointer un mouvement depuis cette fenêtre, on la rouvre sur le mois qu'on avait choisi.
        vise = vise || comptaState.clotChoisi || '';
        modal(`<h2>Clôturer jusqu'à…</h2>
          <p class="small">Tous les mois jusqu'à celui que tu choisis seront clôturés d'un coup.</p>
          <form id="ct" class="grid-2"><label class="field span-2">${lbl('Dernier mois à clôturer', 'clot.jusqua')}
            <select name="m">${months.map(m => `<option value="${m.to}"${m.to === vise ? ' selected' : ''}>${h(m.label)}</option>`).join('')}</select></label></form>
          <div id="ct-points" class="small annonce-stable encadre"></div>
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Clôturer</button></div>`,
          (root, close) => {
            // 10.14.0 — les points à régler se lisent AVANT le geste, sur TOUTE la période choisie (9.4.2) :
            // « Clôturer » d'un coup sautait les contrôles que le bouton du mois suivant montre.
            // TOUS les points, pas seulement les bloquants : « Rien à signaler du 01/06 au 31/08 »
            // s'affichait sur une période qui portait cinq achats sans justificatif et douze mouvements
            // non pointés — ceux que le paquet du même mois liste (10.14.0). L'encadré orange est gardé
            // pour ce qui bloque vraiment ; le reste se dit en clair, sans alarme.
            // 1.390.231 (essai C) — `montre` : la période dont les points sont affichés. Le bouton dit jusqu'où il clôture,
            // et ne clôture jamais une autre période que celle qu'on lit : un mois changé sans que la liste suive (au clavier,
            // par un outil) clôturait d'avril à novembre sous les seuls points d'avril — six mois de paie sans bulletin.
            let montre = '';
            const points = () => {
              const to = $('select[name=m]', root).value;
              montre = to;
              $('#ok', root).textContent = `Clôturer jusqu'au ${C.fmtDate(to)}`;
              const tous = C.closureChecks(data, company(), next.from, to, { reserves: licence.reserves || [], sansPiecesJointes: bridge.piecesJointes === false });
              const dangers = tous.filter(c => c.level === 'danger');
              // (1.362.5) Chaque point porte le geste qui l'ouvre, comme la liste du mois suivant (7.15.0 : ce
              // qu'un écran nomme, il l'ouvre) : « 2 mouvements non pointés » se lisait sans aucun moyen d'aller
              // les pointer — il fallait fermer, chercher la Trésorerie, puis revenir rouvrir cette fenêtre.
              $('#ct-points', root).innerHTML = tous.length
                ? `<div class="${dangers.length ? 'warn-box' : ''}"><p>${pl(tous.length, 'point')} à regarder du ${C.fmtDate(next.from)} au ${C.fmtDate(to)}. Tu peux clôturer quand même.</p>
                    <ul class="ct-liste">${tous.map(c => {
                      const a = actionDeControle(c.id);
                      return `<li>${h(c.label)}${a ? ` <button type="button" class="lien-fl" data-ct-check="${h(c.id)}">${h(a.label)}</button>` : ''}</li>`;
                    }).join('')}</ul></div>`
                : `<p class="muted">Rien à signaler du ${C.fmtDate(next.from)} au ${C.fmtDate(to)}.</p>`;
              $$('[data-ct-check]', root).forEach(b => b.onclick = () => {
                const c = tous.find(x => x.id === b.dataset.ctCheck);
                comptaState.clotChoisi = to;
                close();
                actionDeControle(c.id).run(c);
              });
            };
            $('select[name=m]', root).onchange = $('select[name=m]', root).oninput = points;
            points();
            $('#ok', root).onclick = () => {
              const to = $('select[name=m]', root).value;
              if (to !== montre) { points(); return; }
              const r = C.closePeriod(data, to, { at: Date.now(), by: quiFait() });
              close();
              if (r.error) return toast(r.error, true);
              save(true); draw(); updateNavCounts(); direAuCabinet('Clôturé jusqu\'au ' + C.fmtDate(to), { action: 'cloture', until: to });
            };
          });
      };
      if ($('#close-to')) $('#close-to').onclick = () => ouvrirJusqua('');
      // (1.301.0) Clôturer comme le cabinet a validé ; redire au cabinet la dernière clôture ou réouverture.
      if ($('#clot-aligner')) $('#clot-aligner').onclick = () => ouvrirJusqua(aligner);
      if ($('#clot-dire')) $('#clot-dire').onclick = () => ecrireAuComptable(texteClotureAuCabinet(log[0]));
      if (comptaState.clotJusqua) {
        const vise = comptaState.clotJusqua;
        comptaState.clotJusqua = '';
        if (months.some(m => m.to === vise) && vise !== (next && next.to)) ouvrirJusqua(vise);
      }

      if ($('#do-reopen')) $('#do-reopen').onclick = () => {
        const opts = C.closureLog(data).filter(e => e.action === 'cloture').map(e => e.previous).filter((v, i, a) => a.indexOf(v) === i);
        modal(`<h2>Rouvrir une période</h2>
          <p class="small">Les chiffres déjà envoyés à ton comptable vont changer. <strong>Préviens-le toi-même</strong> : ce motif reste dans le journal des clôtures, avec la date, mais il ne part pas chez lui.</p>
          <form id="rf" class="grid-2">
            ${dateFieldHtml(lbl('Rouvrir jusqu\'au (exclu)', 'clot.rouvrir'), 'until', opts[0] || '', { span: true })}
            <label class="field span-2">${lbl('Motif', 'clot.motif')}<input type="text" name="reason" placeholder="Facture d'achat retrouvée, erreur de montant…"></label>
            <label class="check span-2"><input type="checkbox" name="all"> Tout rouvrir (plus aucune période clôturée)</label>
          </form>
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-danger" id="ok">Rouvrir</button></div>`,
          (root, close) => {
            $('#ok', root).onclick = () => {
              const v = formValues($('#rf', root));
              const r = C.reopenPeriod(data, v.all ? '' : v.until, { at: Date.now(), by: quiFait(), reason: (v.reason || '').trim() });
              if (r.error) return toast(r.error, true);
              close(); save(true); draw(); updateNavCounts();
              direAuCabinet('Période rouverte', { action: 'reouverture', until: v.all ? '' : v.until, reason: (v.reason || '').trim() });
            };
          });
      };
    }

    // La plateforme (brique 44 bis, 1.388.86) : plus de paquet — les livres sont au serveur, le cabinet les lit en direct. L'onglet dit qui
    // tient le dossier et où il en est (1.390.459, compta-cabinet.js) ; ses questions se répondent dans la conversation.
    function drawCabinet() {
      dessinerCabinet($('#c-body'), { redessiner: draw, voirTva: periode => FISCAL_VERS.tva(C.limiteDeLaDeclaration(data, periode)) });
      // (plateforme) 1.94.0 — venu du premier pas « Inviter mon comptable » : le curseur sur son adresse, et la page la montre.
      // L'adresse se dessine après la réponse du serveur (l'invitation en cours) : on l'attend trois secondes au plus.
      if (comptaState.versInvitation) {
        comptaState.versInvitation = false;
        const poser = n => {
          const champ = $('#mandat-email');
          if (champ) { champ.scrollIntoView({ block: 'center' }); champ.focus(); } else if (n > 0) setTimeout(() => poser(n - 1), 100);
        };
        poser(30);
      }
    }

    // Là où se PRÉPARE chaque échéance. Une règle sans écran ne porte pas de bouton : mieux vaut
    // rien qu'un bouton qui mène au hasard.
    const FISCAL_VERS = {
      tva: echeance => {
        // (plateforme, lot débutant) L'échéance du 28/10 déclare septembre ; « Préparer » ouvrait octobre.
        if (echeance) {
          const y = Number(echeance.slice(0, 4)), m = Number(echeance.slice(5, 7));
          comptaState.year = String(m === 1 ? y - 1 : y); comptaState.month = String(m === 1 ? 12 : m - 1).padStart(2, '0');
          if ($('#c-year')) $('#c-year').value = comptaState.year;
          if ($('#c-month')) $('#c-month').value = comptaState.month;
        }
        comptaState.tab = 'tva'; draw();
      },
      // (17 § 3.3, lot P1b) La CNSS et la déclaration d'employeur : le Personnel dit où elles se préparent.
      ...Object.fromEntries(Socle.lire('declarations-sociales').filter(d => d.preparer).map(d => [d.id, d.preparer]))
    };
    function drawFiscal() {
      const rules = C.fiscalDeadlines(data);
      // En retard d'abord, puis ce qui arrive : une déclaration sociale jamais déposée ne sortait plus
      // du calendrier une fois sa date passée (10.14.0).
      const up = C.calendrierFiscal(data, C.today(), 120, { company: company(), tvaEchue: !tvaChezCabinet() });
      const periodeDeLEcheance = iso => { const [y, m] = String(iso).split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
      // (Revue du 23/12/2026, UE16) Quatre lignes portaient le même nom et la même note, et rien ne disait de quel mois : la
      // déclaration du mois se nomme par son mois. Son montant compte aussi le timbre, les retenues et les impôts sur salaires :
      // « à payer », pas « TVA ».
      const nomEcheance = x => (x.id !== 'tva' ? x.label : `Déclaration ${C.deLibelle(C.monthLabel(x.mois || periodeDeLEcheance(x.date)).toLowerCase())}`);
      // Une échéance marquée déposée quitte « Ce qui arrive » sur-le-champ. Le « Annuler » du
      // bandeau dure huit secondes ; passé ce délai, l'occurrence pointée par erreur n'était plus
      // NULLE PART, et le seul recours restant était de désactiver la règle — donc de perdre aussi
      // l'échéance suivante. C'est la règle de la 7.17.0 (« un verdict qui vit deux secondes n'est
      // pas un verdict »), jamais portée ici : le panneau qui suit rend le geste relisible.
      // L'identifiant est `règle@date` : on le redécoupe pour nommer la ligne.
      const deposees = (data.fiscalFilings || []).slice().sort((a2, b2) => (b2.at || 0) - (a2.at || 0)).map(f => {
        const [ruleId, date] = String(f.id).split('@');
        const r = rules.find(x => x.id === ruleId);
        return { id: f.id, at: f.at, date, label: r ? nomEcheance({ ...r, date }) : ruleId, sociale: false };
      }).concat((data.socialFilings || []).slice().sort((a2, b2) => String(b2.filedAt || '').localeCompare(String(a2.filedAt || ''))).map(f => ({
        // La CNSS et la déclaration d'employeur se pointent dans la Paie OU ici : c'est la même
        // mention (10.12.0), donc elle se relit et se retire des deux endroits.
        // Son échéance se connaît : elle suit la même règle que la Paie (10.14.0 — « — » avant).
        id: f.id, at: f.filedAt ? Date.parse(f.filedAt + 'T12:00:00Z') : 0, date: C.dateLimiteDeclarationSociale(data, f.id), label: f.label || f.id, sociale: true
      })));
      const attente = x => `${x.label} porte sur une période qui se termine le ${C.fmtDate(x.fin)} : on la marque déposée une fois la période terminée, sinon il manquerait ses derniers bulletins.`;
      // (1.301.0) Le cabinet tient les déclarations : ce qu'il a déposé (le, la référence), ce qui attend, ce qui est en retard,
      // lu dans ses livres. Le calendrier ne savait rien de son dépôt : la TVA de septembre, déposée par le cabinet le 27/10,
      // n'y était nulle part, et « Marquer déposée » attendait un geste que le client n'avait pas à faire.
      const anneeCab = C.today().slice(0, 4);
      const cabDecl = !!(messagerieVue && messagerieVue.cabinet && messagerieVue.declarationsConfiees);
      const livresOk = cabDecl && livresCabinetLus && !livresCabinetLus.enCours && livresCabinetLus.annee === Number(anneeCab);
      const lignesCab = livresOk && !livresCabinetLus.illisible ? C.declarationsDuCabinet(data, company(), anneeCab, livresCabinetLus.declarations, C.today()) : [];
      // (1.390.253, essai A de janvier 2029) L'échéance de janvier est la déclaration de DÉCEMBRE, qui vit dans le livre de l'an
      // passé : le calendrier ne lisait que l'année en cours, et annonçait « à déposer » une déclaration déposée et payée.
      const anAvant = Number(anneeCab) - 1;
      if (cabDecl) depotDuCabinet(`${anAvant}-12`, () => { if (routeOf(location.hash) === 'compta' && comptaState.tab === 'calendrier' && !$('#modal-root .modal')) draw(); });
      const luAvant = cabDecl ? depotsParAnnee.get(anAvant) : null;
      const lignesAvant = luAvant && !luAvant.illisible && !(luAvant.enCours && !luAvant.garde) ? C.declarationsDuCabinet(data, company(), String(anAvant), luAvant.declarations, C.today()) : [];
      const parPeriodeCab = new Map([...lignesAvant, ...lignesCab].map(x => [x.periode, x]));
      // (1.390.421) En janvier, le tableau du cabinet lisait « Aucun mois terminé à déclarer en 2027 » quand décembre était à déposer.
      // De l'an passé restent les mois où il y a encore quelque chose à faire, et décembre, dont la date limite tombe cette année.
      const lignesVues = [...lignesCab, ...lignesAvant.filter(x => x.limite >= `${anneeCab}-01-01` || !x.deposee || x.ecarts.length || x.resteAVerser > 0.0005)];
      // (1.357.9, bout en bout 17) Ce que le dépôt fait verser, et s'il est versé : la ligne mène à la TVA du mois, où il se note.
      const versementCab = x => (!x.deposee || !x.aDecaisser ? ''
        : x.resteAVerser <= 0.0005 ? `<div class="small muted">${x.verse.montant ? `versée le ${h(C.fmtDate(x.verse.date))}` : `payée le ${h(C.fmtDate(x.payeeCabinet))}, d'après ton cabinet`}</div>`
        : `<div class="small${x.limite < C.today() ? ' warn-text' : ''}">${h(C.money(x.resteAVerser, company().currency))} à verser${x.verse.montant ? ' (le reste)' : ''}</div>`);
      const etatCab = x => (x.deposee ? `<span class="ok-text">Déposée le ${h(C.fmtDate(x.deposee.le))}</span>${x.deposee.reference ? ` <span class="small muted">réf. ${h(x.deposee.reference)}</span>` : ''}${x.ecarts.length ? '<div class="small warn-text">tes pièces du mois ont changé depuis</div>' : ''}${versementCab(x)}`
        : x.retard ? `<span class="badge retard">en retard</span> <span class="small">${x.preparee ? 'préparée, pas encore déposée' : 'pas encore préparée'}</span>`
        : `<span class="small">${x.preparee ? 'préparée, pas encore déposée' : 'à préparer'}</span>`);
      const panneauCabinet = !cabDecl ? '' : `<div class="panel" id="p-decl-cabinet"><h2>Tes déclarations de TVA, chez ton cabinet ${info('compta.cabinetDecl')}</h2>
          ${!livresOk ? '<p class="small muted">Lecture des livres de ton cabinet…</p>'
            : livresCabinetLus.illisible ? '<p class="small muted">Les déclarations de ton cabinet ne se lisent pas d\'ici pour l\'instant (pas de réseau, ou pas le droit de lire les livres) : le calendrier ci-dessous reste le tien.</p>'
            : !lignesVues.length ? `<p class="small muted">Aucun mois terminé à déclarer en ${h(anneeCab)} pour l'instant.</p>`
            : `<div class="scroll-x"><table class="list compact" id="decl-cabinet"><thead><tr><th>Mois</th><th>Date limite</th><th>Chez ton cabinet</th><th></th></tr></thead><tbody>
              ${lignesVues.map(x => `<tr data-periode="${h(x.periode)}" class="${x.retard ? 'row-warn' : ''}"><td><strong>${h(x.label)}</strong></td><td class="nw">${h(C.fmtDate(x.limite))}</td><td>${etatCab(x)}</td>
                <td class="actions">${x.ecarts.length || x.resteAVerser > 0.0005 ? `<button class="btn btn-sm" data-decl-voir="${h(x.periode)}">Voir la TVA</button>` : !x.deposee ? `<button class="btn btn-sm" data-decl-ecrire="${h(x.periode)}">Lui écrire</button>` : ''}</td></tr>`).join('')}
            </tbody></table></div><p class="small muted mt">Ton cabinet dépose ces déclarations : son dépôt s'affiche ici de lui-même, tu n'as rien à pointer. <em>À VÉRIFIER\u2060 avec ton comptable</em> pour les dates limites.</p>`}
        </div>`;
      // La ligne « tva » de « Ce qui arrive » quand le cabinet dépose : son dépôt s'il est fait, sinon « Ton cabinet la dépose » ;
      // le client garde la main (« Je l'ai déposée moi-même »).
      const actionEcheance = x => {
        const cab = cabDecl && x.id === 'tva' ? parPeriodeCab.get(periodeDeLEcheance(x.date)) || null : null;
        if (cab && cab.deposee) return `<span class="ok-text small">Déposée par ton cabinet le ${h(C.fmtDate(cab.deposee.le))}</span>`;
        const prep = FISCAL_VERS[x.id] ? `<button class="btn btn-sm btn-ghost" data-fvers="${h(x.id)}" data-fdate="${h(x.date)}">Préparer</button>` : '';
        if (cabDecl && x.id === 'tva') return `<span class="small muted">Ton cabinet la dépose</span> <button class="btn btn-sm btn-ghost" data-fdone="${h(x.filingId)}" data-fsoc="" data-flab="${h(nomEcheance(x))}"${x.enCours ? ` disabled title="${h(attente(x))}"` : ''}>Je l'ai déposée moi-même</button>`;
        return `${prep}<button class="btn btn-sm" data-fdone="${h(x.filingId)}" data-fsoc="${h(x.socialId || '')}" data-flab="${h(nomEcheance(x))}"${x.enCours ? ` disabled title="${h(attente(x))}"` : ''}>Marquer déposée</button>`;
      };
      // Une note que plusieurs lignes partagent se lit une fois, sous le tableau (UE17) : « À VÉRIFIER » s'y répétait à chaque mois.
      const communes = [...new Set(up.map(x => x.note).filter((n, i, l) => n && l.indexOf(n) !== i))];
      const retardDit = x => (!x.retard ? '' : `<div class="small">${x.id === 'cnss' ? 'Cotisations du trimestre' : x.id === 'tva' ? 'À payer' : 'Retenues de l\'année'} : <b>${C.money(x.amount, company().currency)}</b>. Pas encore marquée déposée : si tu l'as déjà fait, marque-la ; sinon, dépose-la au plus vite.</div>`);
      $('#c-body').innerHTML = `
        ${panneauCabinet}
        <div class="panel"><h2>Ce qui arrive ${info('compta.fiscal')}</h2>
          ${up.length ? `<table class="list compact"><thead><tr><th>Échéance</th><th>Date</th><th class="r">Dans</th><th></th></tr></thead><tbody>
            ${up.map(x => `<tr class="${x.retard || (x.days <= 7 && !x.enCours) ? 'row-warn' : ''}"><td><strong>${h(nomEcheance(x))}</strong>${x.id === 'tva' ? `<div class="small muted">${h(x.label)}</div>` : ''}${x.note && !communes.includes(x.note) ? `<div class="small muted">${h(x.note)}</div>` : ''}${x.enCours ? `<div class="small muted">Déposable après le ${C.fmtDate(x.fin)}, une fois la période terminée.</div>` : ''}${retardDit(x)}</td>
              <td class="nw">${C.fmtDate(x.date)}</td><td class="r nw">${x.retard ? `<span class="badge retard">en retard de ${pl(-x.days, 'jour')}</span>` : x.days === 0 ? "aujourd'hui" : x.days + ' j'}</td>
              <td class="actions">${actionEcheance(x)}</td></tr>`).join('')}
          </tbody></table>${communes.map(n => `<p class="small muted mt" data-note-commune>${h(n)}</p>`).join('')}` : '<div class="empty">Aucune échéance activée. Active celles qui te concernent ci-dessous.</div>'}
          <p class="small muted mt"><em>À VÉRIFIER\u2060 avec ton comptable :</em> les dates limites, la périodicité et les déclarations qui te concernent dépendent de ta forme juridique, de ton régime fiscal et de la présence de salariés. Ce calendrier est un pense-bête que tu règles toi-même, pas une source officielle.</p>
        </div>
        ${deposees.length ? `<div class="panel"><h2>Déjà déposées</h2>
          <p class="small muted mb">Ce que tu as marqué comme déposé. Le « Annuler » du bandeau ne dure que quelques
          secondes : c'est ici qu'on revient sur une échéance pointée par erreur, un mois plus tard.</p>
          <table class="list compact"><thead><tr><th>Déclaration</th><th>Échéance</th><th>Marquée le</th><th></th></tr></thead><tbody>
            ${deposees.map(f => `<tr><td><strong>${h(f.label)}</strong></td><td class="nw">${h(f.date ? C.fmtDate(f.date) : '—')}</td>
              <td class="nw small muted">${f.at ? h(new Date(f.at).toLocaleDateString('fr-FR')) : '—'}</td>
              <td class="r"><button class="btn btn-sm" data-fundo="${h(f.id)}" data-fsoc="${f.sociale ? '1' : ''}" data-flab="${h(f.label)}">Retirer « déposée »</button></td></tr>`).join('')}
          </tbody></table></div>` : ''}
        <div class="panel"><h2>Les échéances et leur réglage</h2>
          <table class="list compact"><thead><tr><th>Déclaration</th><th>Périodicité</th><th class="r" style="width:110px">Jour limite</th><th style="width:90px">Active</th></tr></thead><tbody>
            ${rules.map(r => `<tr><td><strong>${h(r.label)}</strong>${r.note ? `<div class="small muted">${h(r.note)}</div>` : ''}</td>
              <td class="small">${r.every === 'month' ? 'chaque mois' : r.every === 'year' ? `une fois par an, en <select data-mois="${h(r.id)}" aria-label="Mois de l'échéance : ${h(r.label)}">${MONTHS.map((m, i) => `<option value="${i + 1}"${i + 1 === (Number(r.month) || 1) ? ' selected' : ''}>${h(m)}</option>`).join('')}</select>` : `${(r.months || []).map(m => MONTHS[m - 1]).join(', ')}`}</td>
              <td class="r"><input type="number" class="num" data-day="${h(r.id)}" value="${Number(r.day) || 28}" min="1" max="31"></td>
              <td><label class="check"><input type="checkbox" data-active="${h(r.id)}" ${r.active !== false ? 'checked' : ''}></label></td></tr>`).join('')}
          </tbody></table>
          <p class="small muted mt">Un dernier jour qui tombe un dimanche ou un jour férié : l'administration accepte la déclaration le lendemain, sans pénalité.</p>
        </div>`;
      const setRule = (id, patch) => {
        const list = Array.isArray(data.fiscalDeadlines) ? data.fiscalDeadlines.slice() : [];
        const i = list.findIndex(x => x.id === id);
        if (i >= 0) list[i] = { ...list[i], ...patch }; else list.push({ id, ...patch });
        data.fiscalDeadlines = list; save(true);
      };
      // Une échéance restait rouge après le dépôt : le calendrier ne savait pas ce qu'on avait fait,
      // et le seul recours était de désactiver la règle — donc de perdre l'échéance suivante.
      // « Marquer déposée » pointe une OCCURRENCE, et laisse un « Annuler » (règle de la 7.12.0).
      // La CNSS et la déclaration d'employeur se pointent sur la déclaration de la Paie (une seule
      // mention pour les deux écrans, 10.12.0) ; les autres échéances, sur leur occurrence.
      $$('[data-fdone]').forEach(b => b.onclick = () => {
        const id = b.dataset.fdone, soc = b.dataset.fsoc;
        if (soc) data.socialFilings = (data.socialFilings || []).concat([{ id: soc, filedAt: C.today(), label: b.dataset.flab }]);
        else data.fiscalFilings = (data.fiscalFilings || []).concat([{ id, at: Date.now() }]);
        save(true); draw();
        toastUndo(`${b.dataset.flab} marquée déposée`, () => {
          if (soc) data.socialFilings = (data.socialFilings || []).filter(f => f.id !== soc);
          else data.fiscalFilings = (data.fiscalFilings || []).filter(f => f.id !== id);
          save(true); draw();
        });
      });
      // (plateforme, 16 § 10.1-6 ; 17 lot P1b) Une déclaration sociale passe par le Personnel, qui remplit le point
      // « declarations-sociales » : payée, la question dit que le paiement part.
      const retirerSociale = (id, label, apres) => { const d = Socle.lire('declarations-sociales').find(x => x.retirer); return d && d.retirer(id, label, apres); };
      $$('[data-fundo]').forEach(b => b.onclick = () => {
        const id = b.dataset.fundo;
        if (b.dataset.fsoc) return retirerSociale(id, b.dataset.flab, draw);
        data.fiscalFilings = (data.fiscalFilings || []).filter(f => f.id !== id);
        save(true); draw();
        toast(`${b.dataset.flab} n'est plus marquée déposée`);
      });
      // Et chaque échéance mène à l'écran où on la prépare : la TVA du mois, les déclarations de paie.
      $$('[data-fvers]').forEach(b => b.onclick = () => FISCAL_VERS[b.dataset.fvers](b.dataset.fdate));
      // (1.301.0) Les déclarations du cabinet : la TVA d'un mois dont les pièces ont changé depuis le dépôt ; un mot au cabinet.
      $$('[data-decl-voir]').forEach(b => b.onclick = () => {
        const per = b.dataset.declVoir;
        comptaState.tab = 'tva'; comptaState.year = per.slice(0, 4); comptaState.month = per.slice(5, 7);
        if ($('#c-year')) $('#c-year').value = comptaState.year;
        if ($('#c-month')) $('#c-month').value = comptaState.month;
        draw();
      });
      $$('[data-decl-ecrire]').forEach(b => b.onclick = () => {
        const x = parPeriodeCab.get(b.dataset.declEcrire);
        if (x) ecrireAuComptable(`Bonjour, où en est ma déclaration de TVA ${deMois(x.label)} ? ${x.retard ? `La date limite était le ${C.fmtDate(x.limite)}.` : `Elle est à déposer d'ici le ${C.fmtDate(x.limite)}.`}`);
      });
      $$('[data-active]').forEach(c => c.onchange = () => { setRule(c.dataset.active, { active: c.checked }); draw(); });
      $$('[data-mois]').forEach(s => s.onchange = () => { setRule(s.dataset.mois, { month: Number(s.value) || 1 }); draw(); });
      $$('[data-day]').forEach(i => i.onchange = () => { setRule(i.dataset.day, { day: Math.min(31, Math.max(1, Number(i.value) || 28)) }); draw(); });
    }

    const tagOf = () => comptaState.month ? `${comptaState.year}-${comptaState.month}` : comptaState.year;
    const resetPages = () => { comptaState.journal.page = 1; comptaState.pays.page = 1; comptaState.buys.page = 1; comptaState.decs.page = 1; };
    // (1.390.341, essai comptable T44) Une autre année se lit en entier : le mois choisi restait, et on lisait « arrêtés au
    // 31/01/2027 » ou la TVA de décembre de l'autre année sans s'en apercevoir. Seule la TVA, qui se déclare mois par mois,
    // garde son mois.
    $('#c-year').onchange = e => {
      comptaState.year = e.target.value;
      // (1.390.460) L'année choisie ici reste celle du « Mois ».
      comptaState.periodeChoisie = true;
      if (comptaState.tab !== 'tva') { comptaState.month = ''; comptaState.moisChoisi = false; if ($('#c-month')) $('#c-month').value = ''; }
      resetPages(); draw();
    };
    $('#c-month').onchange = e => { comptaState.month = e.target.value; comptaState.moisChoisi = comptaState.periodeChoisie = true; comptaState.sautTva = ''; resetPages(); draw(); };
    // La porte mène à LA CASE, pas à la page qui mène à la page qui la contient. Les Paramètres
    // n'en portent qu'un bouton (« Choisir les modules affichés… ») : y envoyer ferait deux clics
    // de plus pour trouver une ligne au milieu de dix-neuf. `pageFocus` amène la ligne à l'écran et
    // la marque une seconde et demie — c'est la règle « un raccourci vise un PANNEAU » (7.18.0).
    $$('#c-sous button[data-tab]').forEach(b => b.onclick = () => {
      // LA porte de l'option, ici et nulle part ailleurs (SPEC-UI-ENT-002). Le cadenas se voit
      // AVANT le clic : un onglet qui refuse sans le dire d'abord, on croit s'être trompé.
      if (ONGLETS_OPTION.includes(b.dataset.tab) && optionBlock('compta', ONGLET_QUOI[b.dataset.tab] || 'Cet écran')) return;
      comptaState.tab = b.dataset.tab;
      resetPages(); draw();
    });
    draw();
  };

  // ---------- Paramètres ----------
  //
  // Refonte 7.30.0. Ce qui n'allait pas, mesuré par `npm run e2e:parametres` :
  //
  //   — huit onglets d'un déséquilibre de 1 à 12. « Licence » et « Cabinet comptable » pesaient un
  //     cinquième d'écran chacun (une phrase, parfois une phrase disant qu'il n'y a rien à faire),
  //     pendant que « Sécurité et données » en faisait deux, avec huit panneaux et dix-huit boutons.
  //     Un onglet permanent pour une phrase apprend à ne plus lire les onglets ;
  //   — « Sécurité et données » était devenu le fourre-tout : il portait aussi « Choisir les modules
  //     affichés » et « Revoir l'assistant de démarrage », qui ne sont ni de la sécurité ni des
  //     données ;
  //   — la lecture de photo de facture vivait sous « Mises à jour », par accident d'histoire ;
  //   — soixante réglages, et aucun moyen d'en chercher un.
  //
  // Cinq onglets, et une recherche. La recherche est ce qui rend le rangement pardonnable : quand on
  // ne sait pas dans quelle famille un réglage a été classé, on tape son nom.

  // La mécanique (index, recherche, sommaire, la porte unique vers un panneau) vit dans
  // `src/renderer/reglages.js`, chargé par LES DEUX applications : le cabinet a exactement la même
  // page à ranger, et recopier aurait garanti la divergence (règle du menu d'actions, 7.29.0).
  // Ce qui reste ici est ce que le module ne peut pas savoir : les noms d'onglets et quoi faire
  // quand la recherche ne trouve rien.

  // Ce que le régime fait aux pièces, dit sous le choix du régime (10.14.0). La phrase se DÉDUIT du
  // régime choisi : écrite au dessin seulement, elle disait « Tu es assujetti » sous un « Forfaitaire »
  // qu'on venait de choisir — et même après l'avoir enregistré, jusqu'à la page suivante.
  // Les achats encore ouverts qui suivent l'ancien régime (10.14.0) : la règle figée protège ce qui est
  // déclaré, mais une erreur de régime doit pouvoir se réparer — dans les mois non clôturés, jamais
  // au-delà. Le panneau lit le régime ENREGISTRÉ : proposer d'appliquer un régime qu'on n'a pas encore
  // enregistré ferait deux vérités.
  function dessinerAchatsHorsRegime() {
    const zone = $('#regime-achats'); if (!zone) return;
    // (maquette des Réglages, 14/12/2026) Le régime se choisit par des tuiles : le bouton radio coché dit le choix.
    const sel = $('#pf input[name=taxRegime]:checked');
    const r = C.achatsHorsRegime(data, company());
    if (!r.pieces.length || (sel && sel.value !== C.regimeOf(company()).id)) { zone.innerHTML = ''; return; }
    zone.innerHTML = `<div class="banner info mt"><span>${h(pl(r.pieces.length, 'achat'))} des mois non clôturés ${r.pieces.length > 1 ? 'suivent' : 'suit'} encore l'ancien régime : ${r.cible ? `${r.pieces.length > 1 ? 'leur' : 'sa'} TVA n'est pas récupérée` : `${r.pieces.length > 1 ? 'ils déduisent' : 'il déduit'} encore ${h(C.money(r.tva, company().currency))} de TVA`}. Si ce régime était une erreur, applique celui d'aujourd'hui.</span><button type="button" class="btn btn-sm" id="regime-achats-ok">Appliquer à ${h(pl(r.pieces.length, 'achat'))}…</button></div>`;
    $('#regime-achats-ok').onclick = async () => {
      const r2 = C.achatsHorsRegime(data, company());
      if (!r2.pieces.length) return dessinerAchatsHorsRegime();
      const ok = await confirmDialog(`${pl(r2.pieces.length, 'achat')} des mois non clôturés ${r2.cible ? 'récupéreront leur TVA' : 'ne récupéreront plus leur TVA'} : ${C.money(r2.tva, company().currency)} de TVA déductible ${r2.cible ? 'en plus' : 'en moins'} sur ${r2.pieces.length > 1 ? 'leurs mois' : 'son mois'}, ${r2.cible ? 'retirée' : 'ajoutée'} au coût de ces achats.\n\nLes mois clôturés ne bougent pas. Si la TVA d'un de ces mois est déjà déclarée, la déclaration changerait : vois-le avec ton comptable avant.`, 'Appliquer mon régime', false, { titre: 'Appliquer ton régime à ces achats ?' });
      if (!ok) return;
      const ids = new Set(r2.pieces.map(x => x.id));
      data.purchases.forEach(x => { if (ids.has(x.id)) x.tvaRecuperable = r2.cible; });
      save(true);
      toast(`${pl(r2.pieces.length, 'achat')} ${r2.pieces.length > 1 ? 'suivent' : 'suit'} maintenant ton régime`);
      dessinerAchatsHorsRegime();
    };
  }
  // Le régime et le taux tels qu'ils sont CHOISIS à l'écran, avant d'enregistrer (9.4.2). Un taux
  // grisé n'est pas un choix : c'est celui des réglages qui compte.
  function regimeChoisi() {
    const sel = $('#pf input[name=taxRegime]:checked'), tv = $('#pf input[name=defaultVatRate]:checked');
    const co = { ...company(), taxRegime: sel ? sel.value : company().taxRegime };
    if (tv && !tv.disabled) co.defaultVatRate = tv.value;
    return co;
  }
  // Les articles du catalogue à 0 % quand l'entreprise facture la TVA (10.14.0) : nés au forfait, ils
  // faisaient naître des lignes sans TVA après le passage au réel. Un article peut aussi être vraiment
  // exonéré : la phrase le dit, et le geste ne se fait qu'à la demande, avec son « Annuler ». Elle lit
  // le régime et le taux CHOISIS : c'est au moment où l'on passe au réel qu'il faut le voir.
  function dessinerCatalogueSansTva() {
    const zone = $('#regime-catalogue'); if (!zone) return;
    const co = regimeChoisi();
    const liste = C.articlesSansTva(data, co);
    if (!liste.length) { zone.innerHTML = ''; return; }
    const n = liste.length, taux = C.defaultVat(co), plus = n > 1;
    zone.innerHTML = `<div class="regime-cat small mt"><span>${h(pl(n, 'article'))} de ton catalogue ${plus ? 'sont' : 'est'} à 0\u00a0% de TVA : une ligne tirée ${plus ? 'de l\'un d\'eux' : 'de lui'} n'en porte pas. C'est juste s'${plus ? 'ils sont exonérés' : 'il est exonéré'} ; s'${plus ? 'ils sont nés' : 'il est né'} quand ton entreprise ne facturait pas de TVA, passe-${plus ? 'les' : 'le'} au taux de tes nouvelles lignes.</span><button type="button" class="btn btn-sm" id="regime-cat-ok">Passer à ${taux}\u00a0%…</button></div>`;
    $('#regime-cat-ok').onclick = async () => {
      const co2 = regimeChoisi();
      const l2 = C.articlesSansTva(data, co2);
      if (!l2.length) return dessinerCatalogueSansTva();
      const t2 = C.defaultVat(co2);
      const noms = l2.slice(0, 8).map(x => '• ' + (x.label || 'Sans nom')).join('\n') + (l2.length > 8 ? `\n… et ${pl(l2.length - 8, 'autre')}` : '');
      const ok = await confirmDialog(`${pl(l2.length, 'article')} de ton catalogue ${l2.length > 1 ? 'passeront' : 'passera'} de 0\u00a0% à ${t2}\u00a0% de TVA :\n\n${noms}\n\nLes lignes déjà posées sur tes devis et factures ne changent pas : seules les prochaines lignes tirées du catalogue porteront ce taux.`, `Passer à ${t2} %`, false, { titre: `Passer ${l2.length > 1 ? 'ces articles' : 'cet article'} à ${t2}\u00a0% de TVA ?` });
      if (!ok) return;
      const avant = new Map(l2.map(x => [x.id, x.vatRate]));
      l2.forEach(x => { x.vatRate = t2; });
      save(true);
      toastUndo(`${pl(l2.length, 'article')} à ${t2}\u00a0% de TVA`, () => {
        data.catalog.forEach(x => { if (avant.has(x.id)) x.vatRate = avant.get(x.id); });
        save(true); dessinerCatalogueSansTva();
      });
      dessinerCatalogueSansTva();
    };
  }
  // 10.14.1 (MR-02) — le jumeau de `dessinerCatalogueSansTva` pour ce qui FABRIQUE des factures : un
  // contrat récurrent ou un modèle né au forfait gardait ses lignes à 0 %, et chaque facture qu'il
  // engendrait après le passage au réel sortait sans la TVA due. Même règle que le catalogue : on le
  // SIGNALE avec le geste, on ne le change pas d'office (une prestation peut être vraiment exonérée).
  function dessinerSourcesSansTva() {
    const zone = $('#regime-sources'); if (!zone) return;
    const co = regimeChoisi();
    const src = C.sourcesSansTva(data, co);
    const n = src.contrats.length + src.modeles.length;
    if (!n) { zone.innerHTML = ''; return; }
    const taux = C.defaultVat(co), plus = n > 1;
    const quoi = [src.contrats.length ? pl(src.contrats.length, 'contrat récurrent', 'contrats récurrents') : '', src.modeles.length ? pl(src.modeles.length, 'modèle') : ''].filter(Boolean).join(' et ');
    zone.innerHTML = `<div class="regime-cat small mt"><span>${h(quoi)} ${plus ? 'portent' : 'porte'} des lignes à 0\u00a0% de TVA : elles sortiront sans TVA sur chaque facture ${plus ? 'qu\'ils fabriquent' : 'qu\'il fabrique'}. C'est juste si elles sont exonérées ; ${plus ? 's\'ils sont nés' : 's\'il est né'} quand ton entreprise ne facturait pas de TVA, passe ces lignes au taux de tes nouvelles lignes.</span><button type="button" class="btn btn-sm" id="regime-src-ok">Passer à ${taux}\u00a0%…</button></div>`;
    $('#regime-src-ok').onclick = async () => {
      const co2 = regimeChoisi();
      const s2 = C.sourcesSansTva(data, co2);
      const tous = [...s2.contrats.map(r => ({ x: r, nom: `Contrat « ${r.subject || 'sans objet'} » — ${clientName(r.clientId)}` })), ...s2.modeles.map(t => ({ x: t, nom: `Modèle « ${t.name || 'sans nom'} »` }))];
      if (!tous.length) return dessinerSourcesSansTva();
      const t2 = C.defaultVat(co2);
      const noms = tous.slice(0, 8).map(y => '• ' + y.nom).join('\n') + (tous.length > 8 ? `\n… et ${pl(tous.length - 8, 'autre')}` : '');
      const ok = await confirmDialog(`Les lignes à 0\u00a0% de ${tous.length > 1 ? 'ces contrats et modèles' : 'ce contrat ou modèle'} passeront à ${t2}\u00a0% de TVA :\n\n${noms}\n\nLes factures déjà émises ne changent pas : seules les prochaines factures qu'ils fabriqueront porteront ce taux. Le montant hors taxe ne bouge pas ; le client paiera la TVA en plus.`, `Passer à ${t2} %`, false, { titre: `Passer ces lignes à ${t2}\u00a0% de TVA ?` });
      if (!ok) return;
      const avant = [];
      tous.forEach(y => (y.x.lines || []).forEach(l => { if (C.ligneFactureeSansTva(l)) { avant.push([l, l.vatRate]); l.vatRate = t2; } }));
      save(true);
      toastUndo(`${pl(avant.length, 'ligne')} à ${t2}\u00a0% de TVA`, () => {
        avant.forEach(([l, v]) => { l.vatRate = v; });
        save(true); dessinerSourcesSansTva();
      });
      dessinerSourcesSansTva();
    };
  }
  function noteRegime(c) {
    return C.assujettiTVA(c)
      ? '<p class="small muted mt">Tu es assujetti : tes documents portent une colonne TVA et un total de TVA, tu récupères la TVA de tes achats, et la page Comptabilité calcule ce que tu dois déclarer.</p>'
        + (C.defaultVat(c) === 0 ? '<p class="small mt"><strong>Tes nouvelles lignes naissent à 0\u00a0% de TVA.</strong> C\'est juste si tu vends surtout sans TVA ; sinon, choisis ton taux dans « TVA des nouvelles lignes » — un taux resté à 0\u00a0% d\'un ancien régime ferait des factures sans la TVA que tu dois collecter.</p>' : '')
      : `<p class="small mt"><strong>Tu n'es pas assujetti à la TVA.</strong> Tes documents ne portent donc ni colonne TVA ni total de TVA : la mention « ${h(C.mentionTVA(c))} » s'imprime à la place. Le taux des nouvelles lignes est forcé à 0 % — c'est pour ça qu'il est grisé. La TVA que tu paies à tes fournisseurs ne se récupère pas : elle entre dans le coût de tes achats.</p>`;
  }
  // (1.327.0) Le pont : un cabinet tient le dossier et fait les déclarations, et l'entreprise change de régime fiscal.
  // Rien ne le lui disait — sa fiche gardait « TVA mensuelle » pour une boulangerie passée au forfait (vu en jouant les
  // Paramètres). Le régime choisi le dit AVANT d'enregistrer (9.4.2) ; l'enregistrement propose de le lui écrire.
  function noteRegimeCabinet(co) {
    if (!peutEcrireAuCabinet() || C.regimeOf(co).id === C.regimeOf(data.company).id) return '';
    return '<p class="small mt"><strong>Ton cabinet fait tes déclarations :</strong> ce régime change ce qu\'il dépose pour toi. Décide-le avec lui — à l\'enregistrement, SkanFact te propose de le lui écrire.</p>';
  }

  // ---------- Aide ----------
  // ---------- Tous les modules (7.0.0) ----------
  // La contrepartie de la barre latérale filtrée. Elle n'a de sens que si cette page existe : sans
  // elle, masquer un module reviendrait à le supprimer pour quelqu'un qui ne connaît pas la palette.
  // Trois règles s'y voient à l'œil nu :
  //   — le cœur du métier ne se décoche pas (il n'a même pas de case) ;
  //   — tout le reste se décoche ET se recoche, toujours : une case qui se change en cadenas sous le
  //     doigt (ce qu'elle faisait jusqu'à la 7.12.0 dès que le module contenait une ligne) laissait
  //     le module dans le menu sans plus aucun moyen de revenir en arrière ;
  //   — décocher ne supprime rien : la phrase le dit avant, pas après, et masquer un module qui
  //     contient quelque chose se confirme, en nommant ce qui reste atteignable.
  // (DIR-13, issue 8) Poser ou retirer un sous-module : UNE fonction pour la case de Réglages › Modules et pour le bouton de la
  // Comptabilité. `null` (aucun choix enregistré) devient la liste de tous les modules plus le sous-module (7.0.0).
  function poserSousModule(id, on) {
    const liste = Array.isArray(company().modules) ? company().modules.slice() : C.MODULES.map(m => m.id);
    const i = liste.indexOf(id);
    if (on && i < 0) liste.push(id);
    if (!on && i >= 0) liste.splice(i, 1);
    company().modules = liste;
    save();
  }
  // (DIR-13, issue 8) « + Comptabilité complète » ajoute les trois onglets là où on les demande : il menait à la page des
  // modules, la case tout en bas, et on quittait la Comptabilité. La question dit AVANT si l'option est dans l'offre.
  async function ajouterComptaComplete() {
    const offre = (licence.options || []).includes('compta') ? '' : ` Ils ne sont pas dans ton offre ${licence.offreLabel || 'Essentiel'} : les trois onglets s'afficheront avec un cadenas et diront quoi faire.`;
    if (!await confirmDialog(`Ajouter le grand livre, la balance et les états financiers à cette page ? Rien n'est supprimé si tu les retires plus tard, dans Réglages › Modules.${offre}`, 'Les ajouter', false, { titre: 'Comptabilité complète' })) return;
    poserSousModule('compta.livres', true);
    render();
    toast('Grand livre, balance et états financiers ajoutés à cette page');
  }

  // L'aide comptait trente-deux articles présentés en une liste plate de trente-deux titres, sans
  // recherche : quelqu'un qui bute sur « assiette » ne pouvait pas taper « assiette ». Il devait
  // deviner dans lequel des trente-deux ça se trouve — et le glossaire était l'avant-dernier.
  // La recherche lit aussi le CORPS des articles : c'est ce qui permet de trouver un mot qui
  // n'apparaît dans aucun titre.
  let aideQ = '';
  const sansBalises = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // (1.332.0) La recherche est celle des deux applications (`AideRecherche`, modules/socle/aide/recherche.js) : on tape
  // une QUESTION (les petits mots ne cherchent rien, un mot se cherche par sa racine, un article qui n'a qu'une partie des
  // mots se propose après ceux qui les ont tous ; 1.331.0). L'entreprise lui dit seulement où lire un article.
  const R = window.AideRecherche;
  const champsAide = a => ({ titre: a.title, sous: a.sub || '', corps: a.body || '' });
  const aideMots = q => R.mots(q);
  // La recherche CLASSE ses résultats (7.27.0) : le titre d'abord, le sous-titre ensuite, le corps en dernier.
  const aideFiltre = (arts, q) => R.filtre(arts, q, champsAide);
  // Combien de mots cherchés un article porte : la liste dit ceux qui les ont tous, et ceux qui n'en ont qu'une partie.
  const aideTousLesMots = (a, q) => R.tous(a, q, champsAide);
  // Surligner sans jamais laisser passer de HTML : chaque morceau s'échappe, les <mark> se posent entre eux.
  const aideSurligne = (texte, mots) => R.surligne(String(texte || ''), mots, h);
  // L'extrait : le bout de phrase où le mot cherché se trouve vraiment, sinon le résultat ne dit pas pourquoi il est là.
  const aideExtrait = (a, q) => R.extrait(a.body || '', q, h);

  // ---------- l'Aide (refonte 7.23.0, mise en page revue en 7.27.0) ----------
  //
  // 7.23.0 avait remplacé la liste plate par sept cartes : on choisit un TERRITOIRE avant de
  // choisir un titre. La capture a montré ce que la relecture ne montrait pas :
  //
  //   — les sept cartes étaient identiques, grises, et n'annonçaient que leur NOMBRE d'articles.
  //     Rien ne distinguait « Ton équipe » d'« Encaisser », et 400 px de vide restaient dessous ;
  //   — ouvrir un thème redessinait la liste ENTIÈRE des sept thèmes juste en dessous, le thème
  //     ouvert compris, sans état actif ni moyen de refermer ;
  //   — le fil d'Ariane s'empilait verticalement au milieu de l'écran (voir plus bas) ;
  //   — « article suivant » se posait à l'extrémité droite de la PAGE, 250 px à côté de la colonne
  //     de l'article qu'il prolonge.
  //
  // Maintenant : une pastille colorée par thème qui mène à sa section, et les trente-deux articles
  // visibles d'un coup, rangés et colorés. Un plan montre le territoire ; il ne le cache pas
  // derrière un clic qui ne promet qu'un nombre.
  const aideIcone = t => `<svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg>`;

  // (1.390.156, IFACE-10) Les articles d'une page « à venir » (la caisse) sortent aussi du plan : la pastille et la section
  // annonçaient un article que la liste, elle, ne montrait plus (`pageAide` le filtrait depuis la 1.379.3).
  const aideArts = t => t.articles.filter(id => !aVenir(id));
  const aideChip = t => `<button class="help-chip th-${h(t.id)}" data-theme="${h(t.id)}">${aideIcone(t)}${h(t.label)} <span class="hc-n">${aideArts(t).length}</span></button>`;

  const aideSection = t => `<section class="help-sec th-${h(t.id)}" id="sec-${h(t.id)}" data-sec="${h(t.id)}">
      <header>
        <span class="hs-ico">${aideIcone(t)}</span>
        <div class="hs-t"><h2>${h(t.label)}</h2><p class="hs-s">${h(t.sub)}</p></div>
        <span class="hs-n">${pl(aideArts(t).length, 'article')}</span>
      </header>
      <div class="help-arts">${aideArts(t).map(id => {
        const a = G.ARTICLES.find(x => x.id === id);
        return a ? `<button class="help-art" data-art="${h(a.id)}"><span class="ht">${h(a.title)}</span><span class="hs">${h(a.sub)}</span></button>` : '';
      }).join('')}</div>
    </section>`;

  // (1.331.0) Le bas de l'accueil : ce qui n'est pas une question (une idée), sorti de l'en-tête.
  const aideAccueil = () => `<div class="help-rail">${G.THEMES.map(aideChip).join('')}</div>
    <div class="help-secs">${G.THEMES.map(aideSection).join('')}</div>
    <div class="help-bas">
      <div><b>Une idée pour SkanFact ?</b><span>Dis ce qui te manque, et comment tu fais aujourd'hui : l'équipe te répond ici.</span><button class="btn btn-sm" id="aide-idee">Proposer une amélioration</button></div>
    </div>`;

  // Le sommaire d'un article long. Onze intertitres dans « Ta comptabilité mois par mois », sept
  // dans le glossaire et ses cinquante-neuf entrées : sans sommaire on fait défiler à l'aveugle, et
  // on ne sait même pas ce que l'article contient avant de l'avoir lu en entier. En dessous de
  // quatre intertitres il n'y a rien à résumer — un sommaire de deux lignes est du bruit.
  const AIDE_SOMMAIRE_MIN = 4;
  function aideCorps(a) {
    const titres = [...a.body.matchAll(/<h3>([\s\S]*?)<\/h3>/g)].map(m => sansBalises(m[1]).trim());
    let i = 0;
    const corps = clavierLocal(a.body).replace(/<h3>/g, () => `<h3 id="art-h-${i++}">`);
    const sommaire = titres.length >= AIDE_SOMMAIRE_MIN
      ? `<aside class="help-toc"><div class="tt">Dans cet article</div><ol>${titres
        .map((t, k) => `<li><button data-h="art-h-${k}">${h(t)}</button></li>`).join('')}</ol></aside>`
      : '';
    return { corps, sommaire };
  }

  // ---------- La visite guidée (10.14.0) ----------
  // Skander : « quelqu'un qui découvre l'application n'a pas envie de lire la page Aide ; il faut
  // pouvoir toujours le guider pour chaque étape afin de faire quelque chose, et couvrir toute
  // l'app ». Le moteur vit dans `visite.js` (sans métier), le contenu dans `visites.js` ; ici, ce
  // qui les relie à l'application : la navigation, la progression, et la page « Me guider ».
  //
  // La progression décrit la PERSONNE, pas l'entreprise : elle vit sur ce poste (`prefs`), comme la
  // taille des pages, et ne part ni dans les données ni dans les sauvegardes — changer d'entreprise
  // ne fait pas redécouvrir SkanFact.
  const VISITES_PREF = 'visites';
  const visitesEtat = () => Object.assign({ faites: {}, reprise: null, vues: {}, proposer: true }, prefs.get(VISITES_PREF, {}) || {});
  const visitesPoser = modif => { const e = visitesEtat(); modif(e); prefs.set(VISITES_PREF, e); };
  let VISITES = null;
  // (1.273.0, L9 ; docs/leger.md) Les visites ne partent plus avec la page : `visite.js` (le moteur) et `visites.js` (le
  // contenu) se chargent au premier geste qui les demande (`chargerVisites`). Avant, aucune visite n'existe : la liste
  // est vide, et ce qui les montre les charge d'abord.
  const visitesChargees = () => typeof SkanVisites !== 'undefined' && typeof Visite !== 'undefined';
  const visiteEnCours = () => typeof Visite !== 'undefined' && Visite.enCours();
  let visitesInstallees = false;
  async function chargerVisites(silencieux) {
    // `true` : l'invitation d'une page, la palette (personne n'attend) ; `'page'` : la page « Me guider », qui le dit elle-même.
    const fond = silencieux === true;
    const ok = (typeof Visite !== 'undefined' || await chargerScript('visite.js', fond))
      && (typeof SkanVisites !== 'undefined' || await chargerScript('visites.js', fond))
      && await chargerTextes(fond);
    if (!ok) {
      if (!silencieux) direPasCharge(SANS_RESEAU_VISITES);
      return false;
    }
    if (!visitesInstallees) { visitesInstallees = true; installerVisites(); }
    return true;
  }
  // Ce que l'accueil et la porte du premier jour disent de la découverte et des premiers pas AVANT que les visites soient
  // chargées : leur durée et leurs chapitres. Un test le confronte aux visites (tests/v10/visites-en-ligne.test.ts) :
  // un résumé qui ne dirait plus la même chose qu'elles fait tomber le test, jamais l'accueil.
  const RESUME_VISITES = { decouvrir: { duree: '12 min', chapitres: 12 }, 'premiers-pas': { duree: '3 min', chapitres: 1 } };
  function resumeVisite(id) {
    const v = visiteParId(id);
    if (v) return { duree: v.duree, chapitres: Visite.chapitres(v.etapes || []).length };
    return RESUME_VISITES[id] || null;
  }
  const visites = () => VISITES || (!visitesChargees() ? [] : VISITES = SkanVisites.parcours({
    data: () => data, premier: premierObjet, estDemo: () => C.estDemo(data), Visite, G
  }));
  const visiteParId = id => visites().find(v => v.id === id) || null;
  // Les visites qui concernent CE poste : celle des licences n'existe que chez l'éditeur.
  const visitesVisibles = () => visites().filter(v => typeof v.visible !== 'function' || v.visible());
  const visitePage = route => visiteParId('page-' + route);
  // La découverte laissée en route, et l'étape où elle reprend — ou null.
  const decouverteEnPause = () => { const r = visitesEtat().reprise; return r && r.id === 'decouvrir' ? r : null; };

  // Le premier objet d'une sorte, pour qu'une visite s'ouvre sur quelque chose de VRAI — la fiche
  // d'un client qui a des pièces, une facture qui attend son paiement — plutôt que sur une page
  // vide. Choisi dans les données du moment : l'exemple a tout, une entreprise neuve n'a rien, et la
  // visite dit alors ce qui manque (`manque`) au lieu de s'ouvrir sur le néant.
  function premierObjet(cle) {
    if (!data) return null;
    const docs = data.documents || [];
    const co = company();
    const recent = liste => liste.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
    const lien = (prefixe, x) => (x ? prefixe + x.id : null);
    const devis = docs.filter(d => d.type === 'devis' && (d.lines || []).length);
    const factures = docs.filter(d => d.type === 'facture');
    const st = d => C.effectiveStatus(d, data, co);
    // Le plus rempli : UN compte par candidat (10.14.0). Le tri appelait `compte` à chaque
    // comparaison, et chaque compte relisait toutes les pièces — six secondes sur « Me guider » avec
    // mille cinq cents clients. À égalité, le premier de la liste, comme le tri stable d'avant.
    const plusRempli = (liste, compte) => {
      let meilleur, max = -Infinity;
      liste.forEach(x => { const n = compte(x); if (n > max) { max = n; meilleur = x; } });
      return meilleur;
    };
    const parCle = (liste, cle) => { const m = new Map(); liste.forEach(x => m.set(x[cle], (m.get(x[cle]) || 0) + 1)); return m; };
    // La pièce OUVERTE à l'écran passe avant toutes les autres quand elle convient (10.14.1, S-03) :
    // « Enregistrer un paiement », lancé depuis « Guide-moi » sur une facture, guide sur CETTE facture —
    // pas sur la plus récente de la liste, trois écrans plus loin. Une seule règle pour le choix de la
    // cible et pour « ce geste se fait-il ici ? » (`ici` dans les visites).
    const ouverte = prefixe => { const m = new RegExp('^#/' + prefixe + '/([^/]+)$').exec(location.hash); return m && m[1] !== 'new' ? m[1] : null; };
    const docIci = (() => { const id = ouverte('doc'); return id ? docById(id) : null; })();
    const achatIci = (() => { const id = ouverte('achat'); return id ? (data.purchases || []).find(p => p.id === id) || null : null; })();
    const pref = (x, ok) => (x && ok(x) ? x : null);
    const aFacturer = d => d.type === 'devis' && (d.lines || []).length && !piecesDuDevis(d.id).totales.length;
    const ouverteSt = d => d.type === 'facture' && ['retard', 'partielle', 'envoyée'].includes(st(d));
    const emiseSt = d => d.type === 'facture' && d.status !== 'brouillon' && st(d) !== 'annulée';
    const du = p => { try { return C.purchaseBalance(p, co, data).remaining > 0.0005; } catch (_) { return false; } };
    switch (cle) {
      case 'doc':
      case 'devis': {
        // Celui qui montre le plus : un devis accepté pas encore facturé porte « Facturer ce devis ».
        const acceptes = devis.filter(d => d.status === 'accepté' && !piecesDuDevis(d.id).totales.length);
        return lien('#/doc/', pref(docIci, d => d.type === 'devis' && (d.lines || []).length) || recent(acceptes) || recent(devis.filter(d => d.status === 'envoyé')) || recent(devis));
      }
      // Ce qu'on envoie depuis la pièce ouverte : un devis, une facture ou un avoir émis ; sinon un devis.
      case 'pieceAEnvoyer': return lien('#/doc/', pref(docIci, d => (d.lines || []).length && (d.type === 'devis' || (['facture', 'avoir'].includes(d.type) && d.status !== 'brouillon')))
        || recent(devis.filter(d => d.status === 'brouillon')) || recent(devis));
      // Le devis ouvert, s'il n'est pas encore facturé ; sinon le plus parlant (accepté d'abord).
      case 'devisAFacturer': return lien('#/doc/', pref(docIci, aFacturer) || recent(devis.filter(d => d.status === 'accepté' && aFacturer(d))) || recent(devis));
      case 'devisBrouillon': return lien('#/doc/', pref(docIci, d => d.type === 'devis' && d.status === 'brouillon' && (d.lines || []).length) || recent(devis.filter(d => d.status === 'brouillon')));
      case 'devisAccepte': return lien('#/doc/', pref(docIci, d => d.type === 'devis' && d.status === 'accepté' && aFacturer(d)) || recent(devis.filter(d => d.status === 'accepté' && !piecesDuDevis(d.id).totales.length)));
      case 'factureBrouillon': return lien('#/doc/', pref(docIci, d => d.type === 'facture' && d.status === 'brouillon') || recent(factures.filter(d => d.status === 'brouillon')));
      case 'factureOuverte': return lien('#/doc/', pref(docIci, ouverteSt) || recent(factures.filter(ouverteSt)));
      case 'factureEmise': return lien('#/doc/', pref(docIci, emiseSt) || recent(factures.filter(emiseSt)));
      // Ce qu'une visite « faire » doit trouver pour avoir un sens (10.14.1) : une facture en retard à
      // relancer, un achat qui attend son règlement, un mois terminé à clôturer. Sans eux, la visite
      // dit POURQUOI elle ne peut pas se lancer, au lieu de finir sur un geste impossible.
      case 'factureRetard': return lien('#/doc/', pref(docIci, d => d.type === 'facture' && st(d) === 'retard') || recent(factures.filter(d => st(d) === 'retard')));
      case 'achatDu': return lien('#/achat/', pref(achatIci, du) || recent((data.purchases || []).filter(du)));
      case 'moisACloturer': return C.closableMonths(data, C.today()).length ? '#/compta' : null;
      // (1.390.460) Le mois que la page ouvre attend sa déclaration, et c'est toi qui la déposes.
      case 'moisADeclarer': { const p = C.moisAOuvrir(data, C.today()), m = tvaChezCabinet() || enLecture('fiscalFilings') ? null : C.moisDeLAnnee(data, co, Number(p.slice(0, 4)), { today: C.today() })[Number(p.slice(5)) - 1]; return m && ['a-declarer', 'retard'].includes(m.etat) ? '#/compta' : null; }
      case 'client': { const n = parCle(docs, 'clientId'); return lien('#/client/', plusRempli(data.clients || [], c => n.get(c.id) || 0)); }
      case 'contrat': return lien('#/contrat/', (data.recurring || []).find(r => r.active !== false) || (data.recurring || [])[0]);
      case 'fournisseur': { const n = parCle(data.purchases || [], 'supplierId'); return lien('#/fournisseur/', plusRempli(data.suppliers || [], s => n.get(s.id) || 0)); }
      // (1.390.453) Une marchandise qui entre en stock : d'abord celle qui a déjà des frais ou vient de l'étranger, sinon la plus récente.
      case 'arrivage': {
        const de = (data.purchases || []).filter(p => (p.kind || 'facture') === 'facture' && !p.approchePour && (p.lines || []).some(l => l.destination === 'stock' && l.itemId));
        return lien('#/arrivage/', recent(de.filter(p => p.arrivage || (p.currency && p.currency !== co.currency))) || recent(de));
      }
      case 'achat': return lien('#/achat/', achatIci || recent((data.purchases || []).filter(p => (p.lines || []).length > 1)) || recent(data.purchases || []));
      case 'affaire': { const n = parCle(docs, 'projectId'); return lien('#/affaire/', plusRempli(data.projects || [], p => n.get(p.id) || 0)); }
      case 'salarie': return lien('#/salarie/', C.activeEmployees(data)[0] || (data.employees || [])[0]);
      case 'article': return lien('#/article/', (data.catalog || []).find(c => c.tracked));
      case 'immo': return lien('#/immo/', (data.assets || []).find(a => !a.disposal) || (data.assets || [])[0]);
      // La pièce que vise la première question du comptable encore sans réponse : c'est là que la
      // question s'affiche aussi, et qu'on y répond sans chercher.
      case 'pieceQuestion': {
        const q = (data.questionsCabinet || []).find(x => x.piece && !(x.reponse && String(x.reponse.texte || '').trim()));
        if (!q) return null;
        const doc = docs.find(d => d.number === q.piece);
        if (doc) return '#/doc/' + doc.id;
        const achat = (data.purchases || []).find(p => p.number === q.piece);
        return achat ? '#/achat/' + achat.id : null;
      }
      // Un achat à qui il manque son justificatif — celui que le comptable réclame d'abord, sinon le
      // plus récent. Sans achat du tout, rien : la visite dit alors ce qui manque.
      case 'achatSansJustif': {
        const sans = (data.purchases || []).filter(p => p.kind !== 'acompte' && C.sansJustificatif(p));
        const reclame = (data.questionsCabinet || []).find(x => x.attendu === 'piece' && !(x.reponse && String(x.reponse.texte || '').trim()));
        const vise = reclame && sans.find(p => p.number === reclame.piece);
        // L'achat ouvert passe avant : joindre un second fichier à une pièce qui en a déjà un reste un geste juste.
        return lien('#/achat/', pref(achatIci, p => p.kind !== 'acompte') || vise || recent(sans) || recent(data.purchases || []));
      }
      default: return null;
    }
  }

  // `p` : la visite, ou son identifiant (1.273.0, L9 : les visites se chargent alors d'abord).
  async function lancerVisite(p, depart) {
    if (typeof p === 'string') p = await chargerVisites() ? visiteParId(p) : null;
    if (!p) return;
    // Rien ne reste ouvert par-dessus l'écran qu'on va montrer : la palette, une bulle « i », une
    // liste déroulante, le sélecteur d'entreprise, un menu.
    closePalette(); closeInfoPop(); if (closeOverlay) closeOverlay(); fermerDossiers(); closeMenus();
    // Une visite qui a besoin de ce que les données n'ont pas (une facture à encaisser, un devis à
    // envoyer) le DIT, et propose celle qui le fabrique : un bouton qui accepte le clic et ne fait
    // rien est pire qu'un bouton absent (7.0.0). La page « Me guider » éteint déjà ces boutons ;
    // ce chemin-ci sert à la palette, aux suites et aux bandeaux.
    const manque = visiteManque(p);
    if (manque) { expliquerManque(p, manque); return; }
    // La découverte se fait sur l'EXEMPLE : elle le charge d'abord (avec sa question et sa
    // sauvegarde), et « Démarrer dans ma vraie entreprise » en sort d'abord. Une visite qui dirait
    // « tu es dans l'exemple » sur de vraies données, ou l'inverse, mentirait dès sa première bulle.
    if (p.exemple && !C.estDemo(data) && !await loadDemo(p.id)) return;
    if (p.reel && C.estDemo(data) && !await demoSortie(p.id)) return;
    // La proposition « Première fois sur cette page ? » n'a plus d'objet pendant une visite.
    fermerAppelGuide();
    Visite.lancer(p, depart || 0);
    // Le bouton « Visite guidée » du bandeau de l'exemple disparaît pendant la visite.
    const bv = $('#demo-visite'); if (bv) bv.remove();
  }
  // Ce qui manque à une visite pour pouvoir se dérouler, ou null. UNE fonction pour le bouton éteint
  // de « Me guider » et pour le refus de `lancerVisite` : les deux ne peuvent pas diverger (9.4.5).
  function visiteManque(p) {
    if (!p || typeof p.si !== 'function') return null;
    let ok = true;
    try { ok = !!p.si(); } catch (_) { ok = false; }
    return ok ? null : (p.manque || { texte: 'Il faut d\'abord quelque chose à montrer ici.' });
  }
  // La première visite qu'on peut FAIRE en remontant ce qui manque : le paiement attend une facture
  // émise, qui attend un brouillon, qui attend un devis — on propose le devis, pas un bouton éteint
  // qui renvoie à un autre bouton éteint. Bornée : une chaîne qui boucle ne gèle rien.
  function visitePossibleAvant(p) {
    let x = p;
    for (let n = 0; n < 8; n++) {
      const m = visiteManque(x);
      if (!m) return x === p ? null : x;
      const avant = m.visite && visiteParId(m.visite);
      if (!avant || avant === x) return null;
      x = avant;
    }
    return null;
  }
  function expliquerManque(p, m) {
    const avant = visitePossibleAvant(p);
    modal(`<h2>${h(p.titre)}</h2><p>${h(m.texte)}</p>
      ${avant ? `<p class="small muted">La visite « ${h(avant.titre)} » t'y amène pas à pas.</p>` : ''}
      <div class="modal-actions"><button class="btn" data-close>Fermer</button>
        ${avant ? `<button class="btn btn-primary" id="vm-go">${h(avant.titre)}</button>` : ''}</div>`,
    (root, close) => { const b = $('#vm-go', root); if (b) b.onclick = () => { close(); lancerVisite(avant); }; }, null, { garde: false });
  }
  // Les gestes de la dernière bulle d'une visite : « Passer à ma vraie entreprise » à la fin de la
  // découverte — le moment où l'on a vu, et où l'on veut faire pour de vrai.
  async function actionDeVisite(id) {
    if (id === 'passer-au-reel') {
      if (await demoSortie('premiers-pas')) lancerVisite('premiers-pas');
    } else if (id === 'rester') {
      toast('Bonne exploration ! « Quitter l\'exemple », en haut de chaque page, te rend tes données.');
    }
  }
  // L'habillage que le moteur demande (10.14.0, « wow, beau, attirant ») : la couleur d'une visite
  // (son domaine), son dessin, où en est la personne, la suite à lui proposer, et si la fin se fête.
  const iconeDomaine = id => { const t = G.THEMES.find(x => x.id === id); return t ? aideIcone(t) : ''; };
  // Le dessin d'une visite : celui de sa famille quand elle en a un à elle, sinon celui de son domaine.
  const iconeVisite = (coul, p) => { const propre = p && SkanVisites.iconeDe(p); return propre ? aideIcone({ icon: propre }) : iconeDomaine(coul); };
  // Le premier pas qui manque, et la visite qui le fait — dans la VRAIE entreprise seulement :
  // l'exemple a déjà tout, et y proposer « ton premier client » mentirait.
  function pasSuivant() {
    if (!data || C.estDemo(data)) return null;
    const pp = lesPas();
    if (!pp.demarrage) return null;
    // L'étape SUIVANTE du moteur — jamais une facultative : la fin d'une visite ne propose pas
    // « découvrir l'exemple » à quelqu'un qui est en train de faire son premier devis.
    const e = pp.suivante;
    const v = e && PAS_VISITES[e.action] && visiteParId(PAS_VISITES[e.action]);
    return v && !visiteManque(v) ? { etape: e, visite: v } : null;
  }
  const minuscule = t => String(t || '').charAt(0).toLowerCase() + String(t || '').slice(1);
  const VISITES_DES_PAS = new Set(['premiers-pas', ...Object.values(PAS_VISITES)]);
  // Le moteur reçoit ses gestes une fois chargé (1.273.0, L9 : `chargerVisites`).
  const installerVisites = () => Visite.installer({
    aller: hash => vers(hash)(),
    hash: () => location.hash || '#/dashboard',
    parcours: visiteParId,
    lancerSuite: p => lancerVisite(p),
    expliquer: el => SkanVisites.expliquer(el, { G }),
    zone: el => SkanVisites.zone(el),
    action: id => actionDeVisite(id),
    // Une liste vidée par une recherche ou un filtre pendant la visite d'une page : ce bouton la
    // réaffiche, et la bulle le propose au lieu de « M'y ramener » (on est déjà sur la page).
    remettre: '#reset-f',
    couleur: p => SkanVisites.couleurDe(p),
    icone: iconeVisite,
    // « Tes premiers pas » se lisent sur les DONNÉES, comme sur l'accueil : une étape faite sans la
    // visite compte aussi, et celle qu'on vient de finir compte déjà (ce qu'elle a créé est là). Ils ne
    // se montrent qu'à la fin d'une visite des premiers pas, et jamais sur l'exemple.
    progres: p => {
      if (!data || C.estDemo(data) || !VISITES_DES_PAS.has(p.id)) return null;
      const pp = lesPas();
      const suivante = pp.suivante;
      return { titre: 'Tes premiers pas', fait: pp.faits, total: pp.total,
        texte: suivante ? 'Prochaine étape : ' + minuscule(suivante.titre) + '.' : 'Tout est en place : tu sais faire l\'essentiel.' };
    },
    // La suite proposée : d'abord le premier pas qui manque (dans la vraie entreprise), puis celles que
    // la visite propose — sans celles déjà faites, tant qu'il en reste d'autres.
    suites: p => {
      const et = visitesEtat();
      const s = pasSuivant();
      const ids = [s ? s.visite.id : null, ...(p.suite || [])].filter((id, i, a) => id && id !== p.id && a.indexOf(id) === i && !visiteManque(visiteParId(id) || {}));
      const neuves = ids.filter(id => !et.faites[id]);
      return (neuves.length ? neuves : ids).slice(0, 3);
    },
    // La fête : la PREMIÈRE fois qu'on réussit un geste (ou la découverte). La visite d'une page n'en
    // est pas un — des confettis toutes les deux minutes ne veulent plus rien dire.
    fete: p => p.type !== 'page' && !visitesEtat().faites[p.id],
    // L'étape où l'on en est, et le compte quand on le connaît (`Visite.pointDeReprise`).
    etape: (p, i, compte) => visitesPoser(e => { e.reprise = Object.assign({ id: p.id, i }, compte || {}); }),
    fini: p => {
      visitesPoser(e => { e.faites[p.id] = C.today(); if (e.reprise && e.reprise.id === p.id) e.reprise = null; });
      if (location.hash === '#/guide') render(true);
    },
    interrompu: (p, i, compte) => {
      visitesPoser(e => { e.reprise = Object.assign({ id: p.id, i: Math.max(0, i) }, compte || {}); });
      // Où la reprendre : « Guide-moi » de cette page quand il la propose (la visite de la page, un geste
      // qui se fait ici), sinon « Me guider » — la découverte n'est que là (S-03).
      const g = Visite.guideDeLaPage(visitesVisibles(), cleDePage(location.hash), { cleDe: cleDePage });
      toast($('#guide-moi') && Visite.dansLeGuide(g, p.id)
        ? 'Visite mise en pause. Tu la reprends depuis « Guide-moi », en haut de cette page, ou depuis « Me guider », en bas du menu.'
        : 'Visite mise en pause. Tu la reprends quand tu veux depuis « Me guider », en bas du menu.');
      if (location.hash === '#/guide') render(true);
    }
  });

  // La première fois qu'on ouvre une page, une invitation propose sa visite — trois fois au plus,
  // puis elle se tait : un débutant la voit, quelqu'un qui connaît la page n'en est pas encombré.
  //
  // 10.14.1 (S-03) : elle ne pousse plus l'écran de travail. C'était une bande SOUS l'en-tête, avec la
  // page : sur un portable, la grille de saisie commençait 90 px plus bas pendant les trois premières
  // visites. Elle s'ACCROCHE désormais au bouton « Guide-moi », par-dessus la page, et se referme au
  // premier geste ailleurs : elle apprend en passant où la visite se retrouvera — dans « Guide-moi »,
  // avec tout ce qu'on peut faire ici. Pas de vert : le bouton principal de la page reste le seul
  // (U-11). Elle porte la couleur du domaine de la page, comme la visite qu'elle propose.
  const VISITE_PROPOSEE_MAX = 3;
  let appelEnAttente = '';
  // (plateforme) 1.129.0 — une seule proposition par ouverture de l'application : trois en cinq minutes, c'était du bruit
  // (revue du mois d'un client, point 16). Les pages suivantes se taisent jusqu'à la prochaine ouverture.
  let visiteProposeeIci = false;
  function fermerAppelGuide() {
    const a = document.getElementById('guide-appel');
    if (a) { if (typeof a._fermer === 'function') a._fermer(); else a.remove(); }
  }
  function appelGuide(route, reprise, auComptoir) {
    // Sur « Me guider » et sur l'Aide, la page EST déjà l'invitation : la proposer encore serait du bruit.
    if (!data || visiteEnCours() || route === 'guide' || route === 'aide') return;
    // (plateforme, Support S2) En lecture pour le support, la page n'est pas celle de qui la lit : aucune invitation (vue le
    // 14/10/2026 par-dessus la fenêtre qui ferme la lecture).
    if (bridge.lecture) return;
    // (DIR-16, issue 8) Au téléphone, l'invitation couvrait le tiers de l'écran à chaque page neuve : la visite reste à un toucher,
    // dans « Guide-moi ». Elle ne compte pas non plus comme vue.
    if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) return;
    // (1.390.386, S16) La caisse la demande elle-même, sur l'écran de vente et le ticket vide : la visite lit ce qui est à l'écran, et
    // caisse fermée elle n'aurait montré que la carte d'ouverture. Sur une tablette, « Guide-moi » suffit.
    if (route === 'caisse' && (!auComptoir || window.innerWidth < 1100)) return;
    const et = visitesEtat();
    // (1.273.0, L9) Ce qui la tait sans lire les visites passe d'abord : elles ne se chargent que pour une invitation
    // qui peut encore se montrer, puis l'invitation reprend, si l'on est toujours sur la page.
    if (!et.proposer || et.faites['page-' + route] || (!reprise && (et.vues[route] || 0) >= VISITE_PROPOSEE_MAX)) return;
    if (visiteProposeeIci && !reprise) return;
    // Deux invitations l'une sous l'autre se contredisent (7.18.0) : quand l'accueil propose déjà
    // « Nouveau sur SkanFact ? », la visite de la page se tait — et ne compte pas cette ouverture.
    // (plateforme, lot onboarding) Les premiers pas sont l'invitation de l'accueil : la bulle de la visite de la page s'y
    // posait par-dessus, et couvrait le tiers de l'écran d'un téléphone (vu sur app.skanfact.tn le 09/10/2026).
    if ($('#view .pp-accueil, #view .premiers-pas')) return;
    if (!visitesChargees()) {
      chargerVisites(true).then(ok => { if (ok && cleDePage(location.hash) === route) appelGuide(route, reprise, auComptoir); });
      return;
    }
    const p = visitePage(route);
    if (!p) return;
    const bouton = $('#guide-moi');
    // Une page asynchrone n'a pas encore son en-tête : l'invitation attend le bouton (`poserGuideMoi`).
    if (!bouton) { appelEnAttente = route; return; }
    fermerAppelGuide();
    if (!reprise) visitesPoser(e => { e.vues[route] = (e.vues[route] || 0) + 1; });
    visiteProposeeIci = true;
    const coul = SkanVisites.couleurDe(p);
    const el = document.createElement('div');
    el.className = 'guide-appel' + (coul ? ' th-' + coul : '');
    el.id = 'guide-appel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'ga-t');
    el.innerHTML = `<span class="ga-fleche" aria-hidden="true"></span>
      <div class="ga-tete"><span class="ga-ico" aria-hidden="true">${iconeDomaine(coul) || ICONE_GUIDE}</span>
        <b id="ga-t">Première fois sur cette page ?</b></div>
      <p class="ga-txt">${h(p.resume || '')} Je te montre à quoi elle sert et ce que fait chaque bouton, en ${h(p.duree || 'une minute')}.</p>
      <div class="ga-actions"><button type="button" class="btn btn-sm ga-go" id="ga-go">${ICONE_LECTURE}Faire la visite</button>
        <button type="button" class="btn btn-ghost btn-sm" id="ga-non" title="Ne plus me proposer la visite de cette page">Plus tard</button></div>
      <p class="ga-note">Tu la retrouves dans « Guide-moi », avec tout ce qu'on peut faire ici.
        <button type="button" class="ga-jamais" id="ga-jamais">Ne plus me proposer de visites</button></p>`;
    document.body.appendChild(el);
    const scroller = $('#view');
    const depart = scroller ? scroller.scrollTop : 0;
    // (plateforme, 1.87.3) Au téléphone, c'est la page entière qui défile, pas `#view` : l'invitation restait posée sur le
    // bas de l'écran (230 points d'un éditeur de facture) pendant tout le défilement. Le défilement de la fenêtre la ferme.
    const departFenetre = window.scrollY;
    // Sous le bouton, calée sur son bord droit, la flèche sur son milieu ; jamais hors de l'écran.
    const placer = () => {
      const r = bouton.getBoundingClientRect();
      if (!r.width || !document.body.contains(bouton)) { fermer(); return; }
      // (plateforme, lot achats du 05/10/2026) Dans le coin bas droit de l'écran, plus sous le bouton : posée sous
      // « Guide-moi », elle couvrait le premier champ de la page (le fournisseur d'un achat, le texte d'une page vide), et le
      // clic donné pour écrire tombait sur elle. Le bouton s'allume tant qu'elle est là : elle dit toujours où se trouve la
      // visite. (1.390.386, S16) À la caisse, à gauche, sur le bas des tuiles : sous le bouton, elle couvrait le client et la
      // première ligne du ticket ; à droite, elle couvrirait « Encaisser ».
      el.classList.add(auComptoir ? 'ga-gauche' : 'ga-coin'); bouton.classList.add('guide-moi-signale');
    };
    // Le premier geste ailleurs la referme : on s'est mis au travail. Un clic sur « Guide-moi » ouvre
    // le menu (qui la referme aussi) ; un défilement de la page aussi — elle flotterait loin du bouton.
    const dehors = e => { if (!el.contains(e.target)) fermer(); };
    // Au comptoir, la douchette tape comme un clavier : l'article scanné est ce geste-là, et elle restait sur son ticket.
    const clavier = e => { if (e.key === 'Escape' && el.contains(document.activeElement)) { e.stopPropagation(); fermer(); bouton.focus(); } else if (auComptoir && !el.contains(e.target)) fermer(); };
    const defile = () => { if (!scroller || Math.abs(scroller.scrollTop - depart) > 4 || Math.abs(window.scrollY - departFenetre) > 4) fermer(); };
    function fermer() {
      el.remove();
      bouton.classList.remove('guide-moi-signale');
      document.removeEventListener('mousedown', dehors, true);
      document.removeEventListener('keydown', clavier, true);
      window.removeEventListener('resize', placer);
      if (scroller) scroller.removeEventListener('scroll', defile);
      window.removeEventListener('scroll', defile);
    }
    el._fermer = fermer;
    placer();
    document.addEventListener('mousedown', dehors, true);
    document.addEventListener('keydown', clavier, true);
    window.addEventListener('resize', placer);
    if (scroller) scroller.addEventListener('scroll', defile);
    window.addEventListener('scroll', defile, { passive: true });
    $('#ga-go', el).onclick = () => { fermer(); lancerVisite(p); };
    $('#ga-non', el).onclick = () => { visitesPoser(e => { e.vues[route] = VISITE_PROPOSEE_MAX; }); fermer(); };
    $('#ga-jamais', el).onclick = () => {
      visitesPoser(e => { e.proposer = false; });
      fermer();
      toast('Plus de proposition de visite. Les visites restent dans « Guide-moi » ; la case de « Me guider » les rallume.');
    };
  }
  const ICONE_GUIDE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>';
  const ICONE_LECTURE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10.2 8.6l5 3.4-5 3.4z"/></svg>';
  const ICONE_DECOUVRIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/></svg>';
  const ICONE_DEMARRER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>';
  // L'illustration de l'accueil : une facture, un graphique, une coche. Ses couleurs viennent des
  // jetons de la feuille de style — elle se retourne toute seule en sombre.
  const ILLUS_ACCUEIL = `<svg class="pp-acc-deco" viewBox="0 0 250 176" aria-hidden="true" focusable="false">
    <g transform="translate(128 14) rotate(7 56 42)"><rect class="d-carte" width="112" height="84" rx="13"/>
      <path class="d-barre" d="M22 64v-12M40 64v-22M58 64v-16M76 64v-30M94 64v-24"/><path class="d-ligne" d="M20 30l20-9 18 6 18-12 18 5"/></g>
    <g transform="translate(34 28) rotate(-5 62 72)"><rect class="d-carte" width="124" height="144" rx="15"/>
      <rect class="d-titre" x="16" y="18" width="48" height="9" rx="4.5"/><rect class="d-pale" x="84" y="18" width="24" height="9" rx="4.5"/>
      <rect class="d-txt" x="16" y="42" width="92" height="6" rx="3"/><rect class="d-txt" x="16" y="56" width="74" height="6" rx="3"/>
      <rect class="d-txt" x="16" y="70" width="84" height="6" rx="3"/><rect class="d-txt" x="16" y="84" width="58" height="6" rx="3"/>
      <rect class="d-total" x="16" y="106" width="92" height="22" rx="7"/><rect class="d-titre" x="62" y="114" width="38" height="6" rx="3"/></g>
    <g transform="translate(150 104)"><circle class="d-ok" cx="24" cy="24" r="23"/><path class="d-coche" d="M13 25l7.5 7.5L35 17"/></g>
    <path class="d-eclat" d="M24 22l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path class="d-eclat petit" d="M226 118l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z"/>
  </svg>`;

  // La page « Me guider » : un centre d'apprentissage, pas une liste de liens. En tête, OÙ J'EN SUIS
  // (un anneau) et LE prochain geste (un seul vert, U-11) ; puis ce que j'ai déjà réussi, ce que mon
  // essai a déjà construit, les grands départs, et chaque domaine avec ses visites et sa progression.
  let guideQ = '';
  const ICONE_COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const ICONE_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>';
  const ICONE_CADENAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  // Ce que l'essai a déjà construit — des FAITS tirés des données, jamais une estimation (« 7 pièces
  // vérifiées, intactes » est la seule affirmation que ce projet s'autorise). Et la promesse qui fait
  // acheter sans peur, parce qu'elle est tenue par un test depuis la 6.4.0 : licence ou pas, tes
  // données restent à toi. Aucun compte à rebours criard (8.0.1) : le ton suit la pastille.
  function carteEssai() {
    if (!data || C.estDemo(data) || !licence || (licence.state !== 'essai' && licence.state !== 'finessai')) return '';
    const docs = data.documents || [];
    const co = company();
    const emises = docs.filter(d => (d.type === 'facture' || d.type === 'avoir') && d.number && d.status !== 'brouillon' && effStatus(d) !== 'annulée');
    const ca = emises.reduce((s, d) => s + (d.type === 'avoir' ? -1 : 1) * C.toBase(d, C.computeTotals(d, co).netHT, co), 0);
    const faits = [
      [(data.clients || []).length, 'client', 'clients'],
      [docs.filter(d => d.number).length, 'pièce numérotée', 'pièces numérotées'],
      [docs.reduce((n, d) => n + (d.payments || []).length, 0), 'paiement noté', 'paiements notés'],
      [(data.purchases || []).length, 'achat saisi', 'achats saisis']
    ].filter(x => x[0] > 0).map(x => pl(x[0], x[1], x[2]));
    if (ca > 0.0005) faits.push(`${C.money(ca, co.currency)} facturés HT`);
    const fin = licence.state === 'finessai';
    const j = Number(licence.daysLeft);
    const ton = bridge.pastilleAbonnement().ton;
    const titre = fin ? 'Ton essai est terminé' : j <= 0 ? 'C\'est le dernier jour de ton essai' : `Ton essai : encore ${pl(j, 'jour')}`;
    return `<section class="panel g-essai${fin || ton === 'attire' || ton === 'alerte' ? ' proche' : ''}" aria-labelledby="g-essai-t">
      <span class="g-essai-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/></svg></span>
      <div class="g-essai-txt"><h2 id="g-essai-t">${h(titre)}</h2>
        ${faits.length ? `<p class="g-essai-sur">Déjà dans ton SkanFact :</p><ul class="g-essai-faits">${faits.map(f => `<li>${h(f)}</li>`).join('')}</ul>`
          : `<p class="g-essai-sur">Tout fonctionne pendant l'essai, et ce que tu y crées reste quand tu t'abonnes : rien à ressaisir.</p>`}
        ${fin && licence.detail ? `<p class="small"><b>${h(licence.detail)}</b></p>` : ''}
        <p class="small">${fin ? 'Tes données sont intactes : tu gardes' : `Abonnement ou pas, tes données restent à toi : tu gardes toujours`} la lecture, l'impression, l'export et l'envoi à ton comptable. Seule la création de nouvelles pièces attend ton abonnement.</p></div>
      <button type="button" class="btn" id="g-licence">${(fin ? 'Choisir mon offre' : 'Voir l\'abonnement')}</button>
    </section>`;
  }
  // Ce que fait vraiment un bouton de visite, dit sur le bouton : la découverte CHARGE l'exemple, une
  // visite qui fait écrire tes données (`reel`) en SORT — et le changement de données passe AVANT le
  // verbe (10.14.0) : une visite mise en pause sur l'exemple disait « Recommencer » ou « Reprendre »,
  // et le clic quittait l'exemple sans que rien l'annonce. UNE fonction pour la carte et le héros.
  function libelleVisite(v, verbe) {
    const ex = C.estDemo(data);
    if (v.exemple && !ex) return 'Charger l\'exemple et ' + verbe;
    if (v.reel && ex) return 'Quitter l\'exemple et ' + verbe;
    return verbe.charAt(0).toUpperCase() + verbe.slice(1);
  }
  // (1.273.0, L9) Une page qui lit les visites ou le texte de l'aide les attend : son titre et « Un instant… », puis la
  // page entière, redessinée si l'on y est toujours. Sans réseau et jamais chargés : la page le dit, et se redessine
  // seule au retour du réseau.
  function attendreAvant(pret, charger, titre, sansReseau, dessiner) {
    return parts => {
      if (pret()) return dessiner(parts);
      const hash = location.hash;
      $('#view').innerHTML = `<div class="page-head"><h1>${h(titre)}</h1></div><p class="muted" data-attente-page>Un instant…</p>`;
      return charger('page').then(ok => {
        if (location.hash !== hash) return;
        if (ok) { render(true); return; }
        const p = $('[data-attente-page]');
        if (p) p.textContent = pasCharge(sansReseau);
        window.addEventListener('online', () => { if (location.hash === hash) render(true); }, { once: true });
      });
    };
  }
  const SANS_RESEAU_VISITES = 'Les visites guidées ne sont pas encore sur ce poste, et le réseau manque : elles se chargent dès qu\'il revient.';
  const pageGuide = () => {
    const et = visitesEtat();
    const toutes = visitesVisibles();
    const gestes = toutes.filter(v => v.type !== 'page');
    const pages = toutes.filter(v => v.type === 'page');
    const nbFaites = toutes.filter(v => et.faites[v.id]).length;
    const pagesFaites = pages.filter(v => et.faites[v.id]).length;
    const gestesFaits = gestes.filter(v => et.faites[v.id]).length;
    const reprise = et.reprise && visiteParId(et.reprise.id);
    // Où la visite reprendra, et ce qu'on en sait : « Étape 6 sur 14 », ou « Étape 6 » d'une page
    // qui se relira — jamais « Étape 2 sur 2 » d'une page arrêtée au premier de ses blocs (10.14.1).
    const rep = reprise ? Visite.pointDeReprise(reprise, et.reprise) : null;
    const repriseI = rep ? rep.i : 0;
    const exemple = C.estDemo(data);
    const pp = lesPas();
    const pas = pasSuivant();
    const dec = visiteParId('decouvrir');
    // LE prochain geste, et UN seul vert (U-11) : reprendre ce qui est commencé ; sinon la
    // découverte si l'exemple est chargé ou si rien d'autre n'attend ; sinon le premier pas qui
    // manque ; sinon rien — tout se vaut, c'est la personne qui choisit.
    // 26/09 — la découverte est FACULTATIVE : elle ne passe jamais devant un premier pas du métier.
    // Elle mène quand l'exemple est chargé, ou quand aucun premier pas n'attend.
    const decouvrirDabord = !!(dec && !et.faites.decouvrir && (exemple || !pas));
    const prochain = reprise
      ? { etiq: 'En pause', label: libelleVisite(reprise, 'reprendre'), titre: reprise.titre, sous: rep.note ? `${rep.texte} — ${rep.note}` : rep.texte, run: () => lancerVisite(reprise, repriseI) }
      : decouvrirDabord
        ? { etiq: 'Pour commencer', label: exemple ? 'Commencer la découverte' : 'Charger l\'exemple et découvrir', titre: dec.titre, sous: `${dec.duree} · ${pl(Visite.chapitres(dec.etapes).length, 'chapitre')}`, run: () => lancerVisite(dec) }
        : pas
          // Le sous-titre dit OÙ l'on en est — le titre dit déjà quoi : « Compléter ma fiche société »
          // suivi de « compléter ta fiche société » ne s'écrit qu'une fois.
          ? { etiq: 'Prochaine étape', label: 'Me guider', titre: pas.visite.titre, sous: `Premier pas ${pp.etapes.findIndex(x => x.action === pas.etape.action) + 1} sur ${pp.total} · ${pas.visite.duree}`, run: () => lancerVisite(pas.visite) }
          : null;
    const titreHero = reprise ? 'Reprends ta visite là où tu l\'as laissée' : decouvrirDabord ? 'Apprends SkanFact en le faisant'
      : pas ? 'Continue tes premiers pas' : 'Tu as les bases — explore à ton rythme';
    // L'anneau : tes premiers pas tant qu'ils ne sont pas faits (dans ta vraie entreprise), sinon les
    // visites faites. Ce qu'il compte est écrit dessous.
    const anneauPas = !exemple && pp.demarrage;
    // Une découverte en pause se mesure en ÉTAPES : « 10 sur 42 » dit où l'on en est, « 0 visite
    // faite sur 58 » décourage quelqu'un qui a fait le quart du tour.
    const anneauDec = !anneauPas && reprise && reprise.id === 'decouvrir';
    const aFait = anneauPas ? pp.faits : anneauDec ? repriseI : nbFaites;
    const aTotal = anneauPas ? pp.total : anneauDec ? reprise.etapes.length : toutes.length;
    const aQuoi = anneauPas ? 'premiers pas' : anneauDec ? 'étapes parcourues' : 'visites faites';
    const pct = aTotal ? aFait / aTotal : 0;
    const R = 52, CIRC = 2 * Math.PI * R;
    const anneau = `<div class="g-anneau" role="img" aria-label="${h(`${aFait} sur ${aTotal} : ${aQuoi}`)}">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="g-an-fond" cx="60" cy="60" r="${R}"/><circle class="g-an-plein" cx="60" cy="60" r="${R}" style="--circ:${CIRC.toFixed(1)};--off:${(CIRC * (1 - pct)).toFixed(1)}"/></svg>
        <span class="g-an-t"><b>${aFait}<small> / ${aTotal}</small></b><span>${aQuoi}</span></span></div>`;
    const statut = v => et.faites[v.id] ? '<span class="g-etat fait">Fait</span>'
      : reprise && reprise.id === v.id ? `<span class="g-etat encours">En pause · ${rep.sur ? `${rep.num}/${rep.sur}` : `étape ${rep.num}`}</span>` : '';
    // Une visite qui n'a encore rien à montrer (aucune facture à encaisser) garde sa ligne, bouton
    // éteint, et DIT pourquoi — par la même fonction que celle qui refuserait au lancement (9.4.5).
    // La visite qui fabrique ce qui manque est proposée à côté.
    const libelle = v => et.faites[v.id] ? 'Refaire' : reprise && reprise.id === v.id ? 'Recommencer' : 'Commencer';
    const bouton = v => {
      const m = visiteManque(v);
      if (!m) return `<button type="button" class="btn btn-sm" data-visite="${h(v.id)}">${libelle(v)}</button>`;
      const avant = visitePossibleAvant(v);
      return avant
        ? `<button type="button" class="btn btn-sm" data-visite="${h(avant.id)}" title="${h(m.texte)}">D'abord : ${h(minuscule(avant.titre))}</button>`
        : `<button type="button" class="btn btn-sm" disabled title="${h(m.texte)}">Pas encore</button>`;
    };
    const cherche = v => h(C.plier([v.titre, v.resume, (v.mots || []).join(' ')].join(' ')));
    // « Pas encore : il te faut… » — après deux-points, la phrase reprend en minuscule.
    const manqueDe = v => { const m = visiteManque(v); return m ? `<span class="small g-manque">Pas encore : ${h(minuscule(m.texte))}</span>` : ''; };
    const ligne = v => `<li class="g-ligne${et.faites[v.id] ? ' faite' : ''}" data-cherche="${cherche(v)}">
        <span class="g-l-ico" aria-hidden="true">${et.faites[v.id] ? ICONE_COCHE : reprise && reprise.id === v.id ? ICONE_PAUSE : ICONE_LECTURE}</span>
        <span class="g-txt"><b>${h(v.titre)}</b><span class="small muted">${h(v.resume || '')}</span>${manqueDe(v)}</span>
        <span class="g-duree">${h(v.duree || '')}</span>${statut(v)}${bouton(v)}</li>`;
    const themes = SkanVisites.THEMES.filter(t => t.id !== 'pages' && t.id !== 'demarrer').map(t => {
      const liste = gestes.filter(v => v.theme === t.id);
      if (!liste.length) return '';
      const faites = liste.filter(v => et.faites[v.id]).length;
      return `<section class="g-theme th-${h(t.couleur)}" id="g-${h(t.id)}" data-g-theme>
        <header class="g-th-tete"><span class="g-th-ico">${t.icone ? aideIcone({ icon: t.icone }) : iconeDomaine(t.couleur)}</span>
          <span class="g-th-t"><h2>${h(t.titre)}</h2><span>${h(t.sous)}</span></span>
          <span class="g-th-n" title="${h(`${faites} visite${faites > 1 ? 's' : ''} faite${faites > 1 ? 's' : ''} sur ${liste.length}`)}">${faites}<small> / ${liste.length}</small></span></header>
        <span class="g-th-barre" aria-hidden="true"><i style="width:${Math.round(faites / liste.length * 100)}%"></i></span>
        <ul class="g-liste">${liste.map(ligne).join('')}</ul></section>`;
    }).join('');
    // Tes réussites : jamais sur l'exemple — celles d'une entreprise inventée ne sont pas les tiennes.
    const rr = exemple ? null : C.reussites(data, company(), { comptable: !!($('#foot-comptable') && !$('#foot-comptable').hidden) });
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<span>Me guider</span></div><h1>Me guider</h1></div>
        <div class="actions"><button type="button" class="btn" id="g-aide">Ouvrir l'Aide</button></div></div>
      <section class="g-hero">
        <div class="g-hero-txt"><span class="g-sur">Ton guide</span>
          <h2>${h(titreHero)}</h2>
          <p>Chaque visite te montre où cliquer, sur ton vrai écran, et attend que tu l'aies fait. Pendant une visite, tu peux cliquer partout, faire une pause avec la croix, et reprendre ici.</p>
          ${prochain ? `<div class="g-prochain"><span class="g-pr-t"><span class="g-pr-etiq">${h(prochain.etiq)}</span><b>${h(prochain.titre)}</b><span class="small muted">${h(prochain.sous)}</span></span>
            ${reprise ? `<button type="button" class="btn btn-primary" id="g-reprendre">${ICONE_LECTURE}${h(prochain.label)}</button>`
              : `<button type="button" class="btn btn-primary" id="g-prochain">${ICONE_LECTURE}${h(prochain.label)}</button>`}</div>` : ''}</div>
        <div class="g-hero-mesure">${anneau}
          <ul class="g-chiffres">
            <li><b>${gestesFaits}<small> / ${gestes.length}</small></b><span>${gestesFaits > 1 ? 'gestes guidés réussis' : 'geste guidé réussi'}</span></li>
            <li><b>${pagesFaites}<small> / ${pages.length}</small></b><span>${pagesFaites > 1 ? 'pages découvertes' : 'page découverte'}</span></li>
            <li><b>${et.faites.decouvrir ? 'Faite' : 'À faire'}</b><span>la découverte de l'exemple</span></li>
          </ul></div>
      </section>
      ${carteEssai()}
      ${rr ? `<section class="panel g-reussites" aria-labelledby="g-reu-t">
        <div class="g-reu-tete"><h2 id="g-reu-t">Tes réussites</h2><span class="g-reu-n">${rr.faites} sur ${rr.total}</span></div>
        <ul class="g-reu-liste">${rr.liste.map(r => `<li class="g-reu${r.fait ? ' obtenue' : ''}"><span class="g-reu-ico" aria-hidden="true">${r.fait ? ICONE_COCHE : ICONE_CADENAS}</span>
          <span class="g-reu-t"><b>${h(r.titre)}</b><span>${h(r.quoi)}</span></span></li>`).join('')}</ul></section>` : ''}
      <div class="g-cartes" id="g-demarrer" data-g-theme>
        ${gestes.filter(v => v.theme === 'demarrer').map(v => {
          const lib = libelleVisite(v, et.faites[v.id] ? 'refaire' : reprise && reprise.id === v.id ? 'recommencer' : 'commencer');
          const coul = SkanVisites.couleurDe(v);
          return `
          <div class="g-carte${coul ? ' th-' + coul : ''}${et.faites[v.id] ? ' faite' : ''}" data-cherche="${cherche(v)}">
            <div class="g-carte-t"><span class="g-carte-ico">${v.exemple ? ICONE_DECOUVRIR : v.reel ? ICONE_DEMARRER : iconeDomaine(coul)}</span>
              <span class="g-duree">${h(v.duree)}</span></div>
            <b class="g-carte-titre">${h(v.titre)}</b>
            <p class="small">${h(v.resume)}</p>${statut(v)}
            <button type="button" class="btn btn-sm" data-visite="${h(v.id)}">${lib}</button></div>`;
        }).join('')}
      </div>
      <div class="help-search g-cherche"><span class="hs-champ"><svg class="hs-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.2-4.2"/></svg>
        <input type="search" id="guide-q" placeholder="Je veux… (faire une facture, relancer un client, déclarer ma TVA)" autocomplete="off" spellcheck="false" value="${h(guideQ)}"></span>
        <div class="help-count small muted" id="guide-n" hidden></div></div>
      <div class="g-themes">${themes}</div>
      <section class="panel g-pages-sec" id="g-pages" data-g-theme>
        <div class="g-reu-tete"><h2>Chaque page, en une minute</h2><span class="g-reu-n">${pagesFaites} sur ${pages.length}</span></div>
        <p class="small muted">À quoi elle sert, et ce que fait chacun de ses boutons.</p>
        <ul class="g-pages">${pages.map(v => { const m = visiteManque(v); const c = SkanVisites.couleurDe(v); return `<li data-cherche="${cherche(v)}">
          <button type="button" class="g-page${c ? ' th-' + c : ''}${et.faites[v.id] ? ' fait' : ''}" data-visite="${h(v.id)}"${m ? ` disabled title="${h(m.texte)}"` : ` title="${h(v.resume || '')}"`}>${et.faites[v.id] ? ICONE_COCHE : ''}${h(v.titre)}</button></li>`; }).join('')}</ul>
      </section>
      <label class="check g-proposer"><input type="checkbox" id="guide-proposer" ${et.proposer ? 'checked' : ''}>
        <span>Me proposer la visite d'une page quand je l'ouvre pour la première fois</span></label>`;
    // Le vert du héros porte LE prochain geste ; les cartes et les lignes n'en portent aucun (U-11).
    if (prochain) ($('#g-reprendre') || $('#g-prochain')).onclick = prochain.run;
    $$('[data-visite]').forEach(b => b.onclick = () => lancerVisite(visiteParId(b.dataset.visite)));
    $('#g-aide').onclick = () => navigate('#/aide');
    if ($('#g-licence')) $('#g-licence').onclick = () => allerAbonnement();
    $('#guide-proposer').onchange = e => visitesPoser(x => { x.proposer = e.target.checked; if (e.target.checked) x.vues = {}; });
    // Chercher ne redessine rien : on montre ou on cache des lignes déjà là. Le champ garde donc
    // sa frappe et son curseur (10.12.0 : un champ qui redessine son écran perd ce qu'on tape).
    const q = $('#guide-q'), n = $('#guide-n');
    const filtrer = () => {
      guideQ = q.value;
      const mots = C.plier(q.value.trim()).split(/\s+/).filter(Boolean);
      let vus = 0;
      $$('[data-cherche]').forEach(li => { const ok = mots.every(m => li.dataset.cherche.includes(m)); li.hidden = !ok; if (ok) vus++; });
      $$('[data-g-theme]').forEach(sec => { sec.hidden = mots.length > 0 && !$$('[data-cherche]', sec).some(li => !li.hidden); });
      n.hidden = !mots.length;
      // Une recherche qui ne trouve rien ne laisse pas la personne devant le vide : l'Aide, qui lit
      // le corps de ses trente-deux articles, en parle peut-être.
      n.innerHTML = vus ? h(`${pl(vus, 'visite')} pour « ${q.value.trim()} »`)
        : `Aucune visite pour « ${h(q.value.trim())} ». <a href="#/aide" id="guide-aide">Chercher dans l'Aide →</a>`;
      const a = $('#guide-aide');
      if (a) a.onclick = ev => { ev.preventDefault(); aideQ = q.value.trim(); navigate('#/aide'); };
    };
    q.oninput = filtrer;
    if (guideQ) filtrer();
  };

  routes.guide = attendreAvant(visitesChargees, chargerVisites, 'Me guider', SANS_RESEAU_VISITES, pageGuide);
  const pageAide = (parts) => {
    // (#27, IFACE-10) L'article d'une page « à venir » (la caisse) décrivait un écran fermé : il revient le jour où elle ouvre.
    const arts = G.ARTICLES.filter(x => !aVenir(x.id));
    const vise = parts && parts[0] ? parts[0] : '';
    // `#/aide` seul ouvre l'ACCUEIL. Avant, il ouvrait d'office le premier article : on ne voyait
    // jamais la carte du domaine, et on ne savait pas qu'il y en avait trente et un autres.
    aideArticle = arts.some(x => x.id === vise) ? vise : '';
    // Demander un article PRÉCIS efface la recherche en cours. Sans ça, arriver ici par l'article
    // d'une page (« Guide-moi ») alors qu'une recherche traînait en mémoire relançait le filtrage au
    // dessin : `#aide-vue` — qui CONTIENT l'article — repartait caché, et la page s'ouvrait blanche.
    // Trouvé par `npm run e2e:aide`, invisible à la lecture.
    if (aideArticle) aideQ = '';
    const a = aideArticle ? arts.find(x => x.id === aideArticle) : null;
    const theme = a ? G.themeOf(a.id) : null;
    const geste = a ? G.GESTES[a.id] : null;
    // L'article suivant DANS SON THÈME : on lit un domaine, on ne saute pas de la paie au stock.
    const voisins = theme ? theme.articles : [];
    const iCourant = a ? voisins.indexOf(a.id) : -1;
    const suivant = iCourant >= 0 && iCourant < voisins.length - 1 ? arts.find(x => x.id === voisins[iCourant + 1]) : null;
    const precedent = iCourant > 0 ? arts.find(x => x.id === voisins[iCourant - 1]) : null;

    // (1.331.0, revue de l'Aide) L'en-tête des autres pages : le chemin (Accueil › Aide › le domaine › l'article), le titre et
    // sa phrase. Six boutons s'y alignaient (« ← Accueil » quand le chemin y mène déjà, quatre gestes du support) : il garde
    // ceux du support ; « Proposer une amélioration » et « Nouveautés » vivent au bas de l'accueil de l'Aide. Le retour ne
    // reste que s'il mène ailleurs qu'à l'accueil (une page qui a ouvert son article).
    const retourAide = backTarget('#/dashboard', 'aide');
    const cheminAide = a
      ? `<a href="#/aide" data-home="1">Aide</a>${ICONE_CHEVRON}${theme ? `<a href="#/aide" data-theme="${h(theme.id)}">${h(theme.label)}</a>${ICONE_CHEVRON}` : ''}<span>${h(a.title)}</span>`
      : '<span>Aide</span>';
    $('#view').innerHTML = `
      <div class="page-head lf-tete aide-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}${cheminAide}</div>
        <h1>Aide</h1><p class="sous">Comment marche SkanFact, et comment tenir ta gestion sans rien oublier</p></div>
        <div class="actions">${routeOf(retourAide) !== 'dashboard' ? backButton('#/dashboard', 'aide') : ''}${bridge.support && routeOf(retourAide) !== 'support' ? '<button class="btn" id="aide-demandes">Tes demandes au support</button>' : ''}<button class="btn" id="aide-support">${bridge.support ? 'Écrire au support' : 'Signaler un problème'}</button></div></div>
      ${/* 10.12.0 — la phrase promettait « le ? en haut de chaque page » : aucune page n'en porte. Le
           bouton s'appelle « Guide-moi » depuis la 10.14.1 (poserGuideMoi) ; une phrase affichée que
           rien ne tient est un bug (7.3.0). */''}
      ${a ? '' : `<p class="lead">Cherche un mot ou pose ta question, ou choisis un domaine. Partout ailleurs dans l'application, les petits <span class="i-demo">i</span> expliquent le champ juste à côté, et «&nbsp;Guide-moi&nbsp;» en haut de chaque page liste tout ce qu'on peut y faire — sa visite, chaque geste pas à pas — et ouvre l'article de cette page.</p>
      <div class="guide-band aide-guide"><span class="gb-ico" aria-hidden="true">${ICONE_GUIDE}</span>
        <span class="gb-txt"><b>Tu préfères qu'on te montre ?</b> La visite guidée te fait faire chaque geste sur ton vrai écran, et explique chaque bouton de chaque page.</span>
        <button type="button" class="btn btn-sm" id="aide-guide">Me guider</button></div>`}
      <div class="help-search">
        ${/* 10.12.0 (U-30, trouvé dans l'app du comptable) — la loupe vit AVEC le champ : centrée
              sur le bloc entier, elle descendait sous la ligne du texte dès que le compte des
              résultats s'affichait. */''}
        <span class="hs-champ"><svg class="hs-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.2-4.2"/></svg>
        <input type="search" id="aide-q" placeholder="Rechercher : un mot, une question… (« assiette », « relance », « timbre »)" autocomplete="off" spellcheck="false" value="${h(aideQ)}"></span>
        <div class="help-count small muted" id="aide-n" hidden></div>
      </div>
      <div id="aide-res" hidden></div>
      <div id="aide-vue">${a ? '' : aideAccueil()}</div>`;

    const vue = $('#aide-vue');
    if (a) {
      const { corps, sommaire } = aideCorps(a);
      // (1.331.0) Le fil d'Ariane de l'article (« Aide › le domaine › l'article ») est passé dans le chemin de l'en-tête :
      // les deux se suivaient, « Aide » écrit deux fois l'un sous l'autre.
      vue.innerHTML = `
        <div class="help-layout${sommaire ? '' : ' seul'}${theme ? ' th-' + h(theme.id) : ''}">
          <div class="help-col">
            <article class="panel help-body">
              ${theme ? `<div class="help-kicker">${aideIcone(theme)}${h(theme.label)}</div>` : ''}
              <h2 class="help-h">${h(a.title)}</h2>
              <p class="help-sub">${h(a.sub)}</p>
              ${corps}
              ${geste ? `<div class="help-geste"><button class="btn btn-primary" data-geste="${h(geste.hash)}"${geste.reglage ? ` data-reglage="${h(geste.reglage)}"` : ''}${geste.compta ? ` data-compta="${h(geste.compta)}"` : ''}>${h(geste.label)}</button>
                <span class="small muted">On lit une explication pour faire quelque chose.</span></div>` : ''}
              <p class="small muted help-foot">Une question de fiscalité ou de comptabilité que cette aide ne tranche pas ? Elle est pour ton comptable : lui seul connaît ta situation et la réglementation en vigueur.</p>
            </article>
            <div class="help-suite">
              ${precedent ? `<button class="btn btn-ghost" data-art="${h(precedent.id)}">← ${h(precedent.title)}</button>` : '<span></span>'}
              ${suivant ? `<button class="btn" data-art="${h(suivant.id)}">${h(suivant.title)} →</button>` : '<span></span>'}
            </div>
          </div>
          ${sommaire}
        </div>`;
    }

    // Un seul endroit pour brancher ce qui mène quelque part : la vue se redessine souvent (accueil,
    // article, résultats de recherche) et un branchement oublié fait un bouton mort.
    const brancher = () => {
      $$('[data-art]').forEach(b => b.onclick = () => { aideQ = ''; navigate('#/aide/' + b.dataset.art); });
      // Un thème n'ouvre plus un panneau par-dessus la liste : il EMMÈNE à sa section. `vers`
      // redessine même quand le hash ne change pas (on peut déjà être sur `#/aide`), sans quoi le
      // clic serait avalé en silence — le piège de la 7.15.0.
      // (1.331.0) Dans le chemin, ce sont des liens (`href` pour le clic du milieu) : le clic ordinaire passe par `vers`.
      $$('[data-theme]').forEach(b => { const f = vers('#/aide', () => { aideQ = ''; pageFocus = 'sec-' + b.dataset.theme; }); b.onclick = e => { e.preventDefault(); f(); }; });
      $$('[data-home]').forEach(b => { const f = vers('#/aide', () => { aideQ = ''; pageFocus = ''; }); b.onclick = e => { e.preventDefault(); f(); }; });
      // (1.331.0) Le geste mène à l'endroit qu'il nomme : un panneau des Paramètres, ou un onglet de la Comptabilité.
      $$('[data-geste]').forEach(b => b.onclick = () => {
        const d = b.dataset;
        if (d.reglage) { const [onglet, pan] = d.reglage.split(':'); allerParametres(onglet, pan); return; }
        if (d.compta) { comptaState.tab = d.compta; vers('#/compta')(); return; }
        navigate(d.geste);
      });
      // Le sommaire, lui, ne redessine rien : la page est déjà là, on descend dedans.
      $$('[data-h]').forEach(b => b.onclick = () => {
        const el = document.getElementById(b.dataset.h);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    brancher();

    // Descendre à la section demandée : c'est `pageFocus` (7.18.0) qui le fait, et pas ce code-ci.
    // Raison, apprise ici : `render()` remet `#view.scrollTop` à zéro APRÈS avoir appelé la route.
    // Un défilement posé pendant le dessin est donc effacé une ligne plus loin — la pastille
    // s'allumait, la section se marquait, et la page ne bougeait pas d'un pixel, c'est-à-dire le
    // défaut de la 7.0.0 : un bouton qui accepte le clic et n'en fait rien. `pageFocus` s'exécute
    // après la remise à zéro, et il apporte le repère coloré avec lui.
    // Trouvé par `npm run e2e:aide`, qui MESURE la position de la section après le clic.

    const q = $('#aide-q');
    const chercher = () => {
      aideQ = q.value;
      const mots = aideQ.trim();
      const res = $('#aide-res'), n = $('#aide-n');
      res.hidden = !mots; n.hidden = !mots;
      $('#aide-vue').hidden = !!mots;
      if (!mots) { brancher(); return; }
      const trouves = aideFiltre(arts, aideQ);
      const surligne = aideMots(aideQ);
      // (1.331.0) Ce que la liste contient se dit : les articles qui portent tous les mots, puis ceux qui n'en ont qu'une
      // partie — sans quoi une réponse approchée se lirait comme LA réponse.
      const complets = trouves.filter(x => aideTousLesMots(x, aideQ)).length;
      const autres = trouves.length - complets;
      n.textContent = !trouves.length ? `Aucun article sur ${arts.length}`
        : !autres ? `${pl(trouves.length, 'article')} sur ${arts.length}, le plus proche en premier`
          : complets ? `${pl(complets, 'article')} avec tous tes mots, puis ${pl(autres, 'autre')} qui en ${autres > 1 ? 'ont' : 'a'} une partie`
            : `Aucun article n'a tous tes mots : ${trouves.length > 1 ? `les ${trouves.length} plus proches, celui qui en a le plus en premier` : 'le plus proche'}`;
      // (1.331.0) Quand l'Aide ne répond pas, la question part au support telle qu'elle a été tapée : c'était « Essaie
      // les mots un par un », et la personne repartait sans réponse.
      const versSupport = `<div class="help-support"><span>Pas la réponse que tu cherches ? L'équipe SkanFact répond ici, en général dans la journée.</span>
          <button class="btn btn-sm" id="aide-q-support">Poser ma question au support</button></div>`;
      const carte = x => {
        const t = G.themeOf(x.id);
        const ex = aideExtrait(x, aideQ);
        return `<button class="help-art${t ? ' th-' + h(t.id) : ''}" data-art="${h(x.id)}">
              ${t ? `<span class="hth">${h(t.label)}</span>` : ''}
              <span class="ht">${aideSurligne(x.title, surligne)}</span>
              <span class="hs">${ex || aideSurligne(x.sub, surligne)}</span></button>`;
      };
      // Ceux qui ont tous les mots, puis, sous leur titre, ceux qui n'en ont qu'une partie (`aideFiltre` les range déjà ainsi).
      const grille = xs => `<div class="help-arts help-res">${xs.map(carte).join('')}</div>`;
      res.innerHTML = trouves.length
        ? (complets && autres
          ? `${grille(trouves.slice(0, complets))}<p class="help-res-part small muted" id="aide-partie">Avec une partie de tes mots</p>${grille(trouves.slice(complets))}`
          : grille(trouves)) + versSupport
        : `<div class="empty"><p>Aucun article ne parle de « ${h(mots)} ». Pose ta question au support : l'équipe SkanFact te répond ici, en général dans la journée. Ou ouvre le glossaire, qui définit les mots employés dans l'application.</p>
            <div class="inline"><button class="btn btn-primary" id="aide-q-support">Poser ma question au support</button><button class="btn" data-art="vocabulaire">Ouvrir « Le vocabulaire »</button></div></div>`;
      const poser = $('#aide-q-support');
      if (poser) poser.onclick = () => (bridge.support ? ecrireAuSupport('question', { sujet: mots, texte: mots }) : toast(SANS_SUPPORT_ICI));
      brancher();
    };
    q.oninput = chercher;
    // Échap vide la recherche plutôt que de fermer quoi que ce soit : c'est le geste attendu dans un
    // champ de recherche, et il n'y a rien d'autre à fermer sur cette page.
    q.onkeydown = e => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; chercher(); } };
    if (aideQ) chercher();
    bindBack('#/dashboard', 'aide');
    if ($('#aide-guide')) $('#aide-guide').onclick = () => navigate('#/guide');
    $('#aide-support').onclick = supportForm;
    if ($('#aide-idee')) $('#aide-idee').onclick = ideeForm;
    if ($('#aide-demandes')) $('#aide-demandes').onclick = () => navigate('#/support');
  };
  routes.aide = attendreAvant(textesPrets, chargerTextes, 'Aide', SANS_RESEAU_AIDE, pageAide);

  // ---------- signaler un problème, proposer une amélioration ----------
  // (plateforme, Support S1) La demande part au support de SkanFact et la réponse revient dans l'application (« Tes
  // demandes au support »). (1.390.189) Le formulaire de l'application de bureau (journal de l'ordinateur, message
  // préparé dans la messagerie) est retiré : en ligne il n'existait plus. Ouverte par le support en lecture, l'application
  // n'écrit rien : la demande ne part pas d'ici.
  const SANS_SUPPORT_ICI = 'En lecture pour le support : aucune demande ne part d\'ici.';
  function supportForm() {
    if (bridge.support) return ecrireAuSupport('probleme');
    toast(SANS_SUPPORT_ICI);
  }
  // Le pendant de « Signaler un problème » : ce qui manque. On demande ce que la personne aimerait faire, puis comment
  // elle s'en sort aujourd'hui — c'est la seconde question qui apprend quelque chose.
  function ideeForm() {
    if (bridge.support) return ecrireAuSupport('idee');
    toast(SANS_SUPPORT_ICI);
  }

  // ---------- lecture de factures : la clé et le consentement (4.2.0) ----------
  // Sans clé, aucune requête ne part de l'ordinateur. Le panneau le dit avant de proposer quoi que ce soit.
  async function drawOcrPanel() {
    if (!$('#ocr-panel')) return;
    // (27/10/2026, Skander) Sur la plateforme, seule l'IA de Claude (hors de Tunisie) lit les pièces : celle de nos serveurs se
    // trompait trop. Elle se demande à chaque pièce si le serveur a sa clé ; l'entreprise la coupe ici (company.lectureIA), et
    // les pièces se joignent alors et se saisissent à la main.
    let st = null;
    try { st = await bridge.ocrStatus(); } catch (_) {}
    const el = $('#ocr-panel'); if (!el) return;
    const coupee = company().lectureIA === false, avecIA = !!(st && st.iaServeur);
    // (27/10/2026, maquette « Lecture des achats », docs/maquettes/complements.html) Les deux voies côte à côte : celle qui
    // lit maintenant est marquée ; ce qui part chez Anthropic, et ce qui ne part jamais ; le geste au pied.
    el.innerHTML = `<p class="small" style="margin:0">Une photo ou un PDF de facture d'achat, même écrite à la main, se lit par l'IA, puis SkanFact te montre ce qu'il a compris : tu vérifies chaque case avant que la pièce se remplisse.</p>
      <div class="ocr-voies">
        <div class="ocr-voie${avecIA && !coupee ? ' on' : ''}${!avecIA || coupee ? ' eteinte' : ''}"><span class="vt">${lfIc('eclat', 16, 2)}Lire avec l'IA de Claude<span class="badge ${avecIA && !coupee ? 'partielle' : 'brouillon'}">${!avecIA ? 'pas sur ce serveur' : coupee ? 'coupée' : 'hors de Tunisie'}</span></span>
          <p>${!avecIA ? 'Ce serveur n\'a pas l\'IA : les pièces se joignent et se saisissent à la main.' : 'Demandée à chaque pièce : rien ne part sans ton « Lire avec l\'IA ».'}</p></div>
        <div class="ocr-voie${!avecIA || coupee ? ' on' : ''}"><span class="vt">${lfIc('ecriture', 16, 2)}Saisir à la main<span class="badge payée">toujours là</span></span><p>La pièce se joint à l'achat, tu remplis les cases. Rien ne sort de Tunisie.</p></div>
      </div>
      ${avecIA ? `<div class="ocr-part"><b>Ce qui part chez Anthropic, quand tu dis oui</b>
        ${/* (1.390.393, essai de l'agence, Y44) « Ni tes chiffres, ni le nom de ton entreprise » : une facture d'achat porte les
           deux. Ce qui part est l'image ENTIÈRE ; ce qui ne part pas est le reste de SkanFact. */''}<div class="ocr-gl ok">${lfIc('coche', 15, 2.4)}<span>L'image de la pièce, avec tout ce qui y est écrit : le fournisseur, les montants, et souvent le nom et le matricule de ton entreprise</span></div>
        <div class="ocr-gl non">${lfIc('croix', 15, 2.4)}<span>Rien d'autre de SkanFact : ni ta liste de clients, ni tes comptes, ni tes autres pièces</span></div>
        <div class="ocr-gl">${lfIc('cadenas', 15, 2)}<span>Anthropic dit effacer ce qu'elle reçoit sous 30 jours (plus longtemps en cas d'abus ou si la loi l'exige) et ne pas s'en servir pour entraîner son IA</span></div></div>
      <div class="ocr-pied"><span class="small muted">${coupee ? 'Coupée pour toute l\'entreprise : les pièces se joignent et se saisissent à la main.' : 'Le réglage vaut pour toute l\'entreprise.'}</span><button class="btn${coupee ? ' btn-primary' : ''}" id="ocr-ia">${coupee ? 'Proposer l\'IA de nouveau' : 'Couper l\'IA'}</button></div>` : ''}`;
    // (27/10/2026, revue des toasts) Un réglage qui se défait d'un clic offre « Annuler » sous la main.
    const poser = v => { data.company.lectureIA = v; save(true); drawOcrPanel(); };
    if ($('#ocr-ia', el)) $('#ocr-ia', el).onclick = () => {
      poser(coupee);
      toastUndo(coupee ? 'L\'IA se proposera à chaque pièce : elle ne lit que si tu dis oui.' : 'L\'IA est coupée : tes pièces se joindront et se saisiront à la main.', () => poser(!coupee));
    };
  }

  // La pastille du pied de la barre. Ce qu'elle dit et le ton qu'elle prend viennent du serveur
  // (`bridge.pastilleAbonnement`) : le renderer ne fait que la poser. Elle est là pendant TOUT l'essai —
  // un essai invisible est une surprise au dernier jour — mais discrète tant qu'il reste du temps.
  function licenceBanner() {
    const el = $('#lic-banner');
    if (!el) return;
    const p = bridge.pastilleAbonnement();
    // (maquette « Barre v3 ») L'abonnement parle quand il faut : rien quand tout est payé ; calme pendant l'essai, ambre
    // à l'approche, rouge le dernier jour ou en retard. C'est l'affaire de qui le règle : les autres ne voient que la
    // lecture seule, qui les touche.
    const responsable = !!bridge.droitsDossier().responsable;
    const lecture = /^Lecture seule$/.test(p.texte || '');
    const montre = p.show && (responsable || lecture);
    el.hidden = !montre;
    el.classList.toggle('warn', p.ton === 'alerte' || p.ton === 'attire');
    el.classList.toggle('alerte', p.ton === 'alerte');
    el.classList.toggle('attire', p.ton === 'attire');
    el.classList.toggle('calme', p.ton === 'calme');
    if (!montre) return;
    const t = p.texte || '';
    const sous = lecture ? (p.raison === 'suspendu' ? 'Suspendue par SkanFact' : responsable ? 'Règle ta facture pour créer' : 'La propriétaire règle la facture')
      : /^Lecture seule le/.test(t) ? 'Facture non réglée' : /^Ta facture/.test(t) ? 'Tout marche en attendant' : /^Échéance/.test(t) ? 'Ta facture t\'attend' : /^S'arrête/.test(t) ? 'Tu peux encore continuer'
        : /dernier jour/.test(t) ? 'Choisis ton offre aujourd\'hui' : p.ton === 'attire' ? 'Choisis ton offre' : 'Tout est ouvert, sans carte';
    const dessin = /Lecture seule/.test(t) ? '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
      : /^(Échéance|S'arrête)/.test(t) ? '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19"/>' : '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
    el.innerHTML = `<span class="ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dessin}</svg></span>`
      + `<span class="lib"><span class="abo-t">${h(t)}</span><small>${h(sous)}</small></span><span class="chev"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span>`;
    el.dataset.tip = t;
    if (window.SkanBarre) window.SkanBarre.apresCompte();
  }

  // ---------- l'abonnement ----------

  // L'état de licence du poste, relu avec le matricule de la société ouverte. Rejoué au chargement
  // du dossier et quand la fiche société change : un état lu une fois au démarrage se périme (7.1.x).
  async function rafraichirLicence() {
    try {
      const mf = data ? (company().matricule || '') : '';
      const st = await bridge.licenceStatus(mf);
      if (st) { licence = st; licenceMatriculeVu = mf; }
    } catch (_) {}
    licenceBanner();
  }
  // Redessiner la barre sans changer de page : `drawNav` réécrit les liens, donc le marquage de la
  // page ouverte se refait ici.
  function redessinerBarre() {
    if (!data) return;
    const actif = $('nav a.active, .sidebar-foot a.active');
    const route = actif ? actif.dataset.route : '';
    drawNav();
    $$('nav a, .sidebar-foot a').forEach(a => a.classList.toggle('active', a.dataset.route === route));
    updateNavCounts();
    montrerEntreeActive();
  }

  // (essai « stock », 14/12/2026) Un navigateur qui refuse le presse-papiers (une page sans permission, un navigateur
  // ancien) ne laisse plus la personne sans rien : « Impossible d'accéder au presse-papiers » perdait le lien. Le texte
  // s'affiche, déjà sélectionné, à copier à la main.
  async function copierTexte(txt, msg) {
    try { await navigator.clipboard.writeText(txt); toast(msg || 'Copié'); return; } catch (_) { /* à la main, plus bas */ }
    const court = !/\n/.test(String(txt)) && String(txt).length < 300;
    modal(`<h2>Copie-le toi-même</h2>
      <p class="small muted">Ton navigateur ne laisse pas SkanFact écrire dans le presse-papiers. Le texte est sélectionné : <b>Ctrl+C</b> (ou <b>⌘+C</b> sur Mac, un appui long sur téléphone) le copie.</p>
      ${court ? `<input type="text" id="copie-main" readonly value="${h(txt)}" style="width:100%">` : `<textarea id="copie-main" readonly rows="8" style="width:100%">${h(txt)}</textarea>`}
      <div class="modal-actions"><button class="btn btn-primary" data-close>Fermer</button></div>`,
    root => { const c = $('#copie-main', root); if (c) { c.focus(); c.select(); } });
  }








  // ---------- les raccourcis clavier ----------
  // Le pont (plateforme/pont.js) ne pose que ceux qu'un navigateur laisse à la page : Ctrl+S, Ctrl+P sur une pièce,
  // Ctrl+[, Ctrl+, et Ctrl+?. Les autres noms du menu de l'application de bureau ne peuvent plus arriver.
  bridge.onMenuAction(name => {
    const click = sel => { const b = $(sel); if (b) b.click(); else toast('Ouvre d\'abord un devis ou une facture.', true); };
    if (name === 'save') click('#save');
    else if (name === 'pdf') click('#pdf');
    else if (name === 'settings') navigate('#/parametres');
    else if (name === 'back') go(() => goBack());
    else if (name.startsWith('go:')) navigate('#/' + name.slice(3));
  });

  // ---------- assistant de première utilisation ----------
  const OB = window.SkanOnboarding;
  // `rejoue` : l'assistant se relance depuis les Paramètres, prérempli avec ce qui est déjà réglé.
  // Jusqu'à la 7.1.1 il ne s'affichait qu'une fois — `needsSetup` exige qu'il n'y ait NI société, NI
  // document, NI client — et « Passer » le condamnait pour de bon. Quelqu'un qui l'avait sauté par
  // réflexe le premier jour ne pouvait plus jamais le revoir.
  // (1.388.33, L15) L'assistant de démarrage (assistant.js, 11 Ko, et sa feuille) ne part plus avec la première ouverture :
  // il se charge ici, la première fois qu'il s'ouvre, comme « Ton compte » (L14). Sans réseau, l'ancien assistant prend
  // le relais (le chargement raté ne bloque rien), et le prochain appel réessaie.
  let assistantDemande = null;
  function chargerAssistant() {
    if (window.SkanAssistant) return Promise.resolve(true);
    if (!assistantDemande) {
      assistantDemande = Promise.all([chargerScript('../plateforme/assistant.js'), chargerFeuille('../plateforme/assistant.css', '../plateforme/acces.css')])
        .then(() => !!window.SkanAssistant, () => false)
        .then(ok => { assistantDemande = null; return ok; });
    }
    return assistantDemande;
  }
  function runSetup(rejoue) {
    if (!window.SkanAssistant) return chargerAssistant().then(() => runSetupCharge(rejoue));
    return runSetupCharge(rejoue);
  }
  function runSetupCharge(rejoue) {
    // (plateforme, lot onboarding) L'assistant au nouveau style (plateforme/assistant.js) : « Où te joindre ? », puis
    // l'activité, la TVA et le menu. Il écrit par `OB.applySetup`, et montre la vraie facture et le vrai menu.
    if (window.SkanAssistant) {
      return window.SkanAssistant.ouvrir({
        rejoue: !!rejoue, C, OB,
        donnees: () => data,
        enregistrer: () => save(true),
        apercu: (co, lignes) => { const ex = factureDApercu(co); if (lignes) ex.doc.lines = lignes; return C.documentHtml(ex.doc, ex.client, co, {}); },
        menu: modules => C.navPages({ ...data, company: { ...data.company, modules } }).filter(p => !pageCachee(p.id)),
        quotidien: (activite, ids) => (window.__quotidienDuMetier ? window.__quotidienDuMetier(activite, ids) : []),
        deconnecter: () => { bridge.deconnecter(); },
        courriel: () => bridge.courrielDuCompte()
      }).then(fait => { drawNav(); return fait; });
    }
    return new Promise(resolve => {
      const steps = OB.STEPS;
      const co = (data && data.company) || {};
      const defauts = { currency: 'DT', stampFee: 1, quoteValidityDays: 30, paymentTermsDays: 30, defaultWithholdingRate: 0, activity: '', fillCatalog: true };
      // Reprise : l'assistant écrit à chaque étape depuis la 7.2.0, on repart donc là où il s'est
      // arrêté, avec ce qui avait déjà été tapé. Avant, fermer la fenêtre au cinquième écran
      // effaçait les cinq — alors que « Passer », geste plus radical, les conservait.
      const reprise = !rejoue && !!co.setupStarted;
      const a = rejoue ? { ...co, activity: co.activity || '', fillCatalog: false }
        : reprise ? { ...defauts, ...co, activity: co.activity || '', fillCatalog: !(data.catalog || []).length }
        : { ...defauts };
      if (!Array.isArray(a.modules)) delete a.modules;      // rejeu : null ne doit pas passer pour un choix
      a.modulesTouche = Array.isArray(a.modules);           // un choix déjà enregistré ne se fait pas écraser
      // Le régime, exactement pareil — et il ne l'était pas. `regimeTouche` n'est jamais enregistré
      // (`applySetup` ne recopie que les champs de la société), donc il repartait à `undefined` au
      // rejeu : rejouer l'assistant pour corriger son MÉTIER — le seul endroit où l'on puisse le
      // faire — écrasait en silence le régime fiscal réglé à la main. Or un seul métier sur quinze
      // en propose un ; pour les quatorze autres, `regimeSuggere` rend `''`, c'est-à-dire « réel ».
      // Un forfaitaire qui re-cliquait son propre métier repartait donc au réel et se remettait à
      // facturer 19 % de TVA — exactement la faute que la 7.22.0 avait été écrite pour empêcher.
      a.regimeTouche = !!String(co.taxRegime || '').trim();
      // La PORTE (10.14.0) : découvrir sur l'exemple, ou commencer tout de suite. Elle ne s'ouvre
      // qu'une fois par personne sur ce poste (`accueilVu`, comme la progression des visites) : une
      // seconde entreprise créée demain n'a pas à reproposer la découverte à quelqu'un qui connaît
      // SkanFact. Jamais au rejeu (on vient corriger une réponse), jamais depuis l'exemple.
      const et = visitesEtat();
      const porte = !rejoue && !et.faites.decouvrir && !et.accueilVu && !C.estDemo(data);
      const premier = porte ? 0 : 1;                        // la porte est l'écran 0, jamais une question
      const questions = steps.filter(s => !s.porte);
      let i = reprise ? Math.min(Math.max(Number(co.setupStep) || 0, 0), steps.length - 1) : 0;
      if (i < premier) i = premier;
      const root = document.createElement('div'); root.id = 'setup';
      document.body.appendChild(root);

      const LETTRES = ['Aucune', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six'];
      const bodyFor = s => {
        // Deux battants, le recommandé en avant — et UN seul vert (U-11). Le compte des questions et
        // ce qu'elles demandent se lisent sur `OB.STEPS` ; la durée et les chapitres de la découverte,
        // sur la visite elle-même : un compte recopié à la main mentirait au premier écran ajouté.
        if (s.porte) {
          const dec = resumeVisite('decouvrir');
          const nChap = dec ? dec.chapitres : 0;
          const quoi = C.liste(questions.map(x => x.quoi));
          return `<div class="setup-porte">
            <p class="sp-lead">Deux façons de commencer — et tu peux faire l'une puis l'autre.</p>
            <div class="sp-choix">
              <article class="pp-choix reco"><span class="pp-choix-badge">Recommandé</span>
                <span class="pp-choix-ico">${ICONE_DECOUVRIR}</span>
                <h3>Découvrir avec un exemple</h3>
                <p>Une entreprise de cinq ans, toute remplie : je te fais faire le tour, sans rien risquer. Tu prépares la tienne ensuite, en sachant à quoi sert chaque case.</p>
                <ul class="pp-choix-meta">${dec ? `<li>${h(dec.duree)}</li>` : ''}${nChap ? `<li>${pl(nChap, 'chapitre')}</li>` : ''}</ul>
                <button type="button" class="btn btn-primary" id="sf-decouvrir">Commencer la découverte</button></article>
              <article class="pp-choix"><span class="pp-choix-ico">${ICONE_DEMARRER}</span>
                <h3>Commencer avec mon entreprise</h3>
                <p>${h(quoi.charAt(0).toUpperCase() + quoi.slice(1))} — puis je te guide pour chaque premier geste, un clic après l'autre.</p>
                <ul class="pp-choix-meta"><li>${LETTRES[questions.length] || questions.length} ${questions.length > 1 ? 'questions' : 'question'}</li></ul>
                <button type="button" class="btn" id="sf-next">Commencer avec mon entreprise</button></article>
            </div>
            <div class="sp-note">${s.intro}</div>
          </div>`;
        }
        if (s.id === 'entreprise') return `<form id="sf-form" class="grid-2">
          <label class="field span-2 obligatoire">${lbl('Raison sociale', 'co.name')}<input type="text" name="name" value="${h(a.name || '')}" placeholder="Nom exact de l'entreprise, forme juridique comprise" autofocus></label>
          ${field(lbl('Matricule fiscal', 'co.matricule'), 'matricule', a.matricule || '', 'text', 'placeholder="1234567X/A/M/000"')}
          ${field(lbl('Registre de commerce (RC)', 'co.rc'), 'rc', a.rc || '', 'text', 'placeholder="facultatif, ex. B123456789"')}
          <label class="field span-2">${lbl('Adresse', 'co.address')}<textarea name="address" placeholder="Rue et numéro&#10;Code postal et ville">${h(a.address || '')}</textarea></label>
          ${field(lbl('Téléphone', 'co.phone'), 'phone', a.phone || '', 'tel')}
          ${field(lbl('E-mail', 'co.email'), 'email', a.email || '', 'email')}
          ${field(lbl('Capital social', 'co.capital'), 'capital', a.capital || '', 'text', 'placeholder="facultatif, ex. 1 000 DT"')}
        </form>
        ${a.nomDuDossier ? '<p class="small muted">C\'est le nom du dossier que tu viens de créer. Corrige-le ici pour qu\'il s\'imprime exactement comme sur tes papiers, forme juridique comprise.</p>' : ''}
        <p class="small muted">Le matricule fiscal est obligatoire sur une facture en Tunisie. Si tu ne l'as pas encore, laisse vide et complète-le avant ta première facture.</p>`;
        if (s.id === 'activite') {
          // Le métier ne porte plus de taux de TVA (7.22.0) : il annonçait « TVA 19 % » pour tout le
          // monde et « TVA 0 % » pour la santé, deux affirmations fausses la moitié du temps. Ce qui
          // décide, c'est le régime, et il se demande juste en dessous.
          const reg = C.regimeOf({ taxRegime: a.taxRegime });
          return `<div class="act-grid">
          ${C.ACTIVITIES.map(x => `<button type="button" class="act ${a.activity === x.id ? 'sel' : ''}" data-act="${x.id}">
            <span class="act-l">${h(x.label)}</span>
            <span class="act-s">${x.catalog.length ? pl(x.catalog.length, 'prestation proposée', 'prestations proposées') : 'catalogue vide'}${x.honoraires ? ' · note d\'honoraires' : ''}</span></button>`).join('')}
        </div>
        <label class="check mt"><input type="checkbox" id="sf-cat" ${a.fillCatalog ? 'checked' : ''}> Préremplir mon catalogue avec ces prestations (prix à ajuster ensuite)</label>
        <p class="small muted mt">Le catalogue sert à insérer une prestation dans un devis en un clic, sans retaper le libellé ni le prix.</p>
        <label class="field mt span-2">${lbl('Régime fiscal', 'co.taxRegime')}
          <select id="sf-regime">${C.REGIMES.map(r => `<option value="${r.id}" ${reg.id === r.id ? 'selected' : ''}>${h(r.label)}</option>`).join('')}</select></label>
        <p class="small muted" id="sf-regime-aide">${h(reg.aide)}</p>
        <p class="small muted"><em>À VÉRIFIER\u2060 avec ton comptable :</em> le régime dépend de ton chiffre d'affaires et de ta forme juridique. Dans le doute, garde « Réel » — c'est le cas le plus courant, et ça se change ensuite dans Réglages → Entreprise.</p>`;
        }
        // Tant que personne ne posait la question, `company.modules` restait à `null` et le menu
        // affichait ses dix-sept entrées dès le premier jour : Stock, Paie, Immobilisations et
        // Marges à quelqu'un qui n'a pas encore un seul client. Le tri existait, personne ne
        // l'armait. Les cases arrivent cochées d'après le métier déclaré à l'écran précédent.
        if (s.id === 'modules') {
          // (1.381.0) Un module à venir (la caisse) ne se propose pas coché : il s'annonce, sans case.
          const PA = window.__pastilles || { moduleAVenir: () => false, enBeta: () => false, beta: '' };
          const pret = id => !PA.moduleAVenir(C.moduleById(id));
          if (!a.modulesTouche) a.modules = C.modulesSuggeres(a.activity);
          a.modules = (a.modules || []).filter(pret);
          const suggere = C.modulesSuggeres(a.activity).filter(pret);
          const coeur = C.MODULES.filter(m => m.toujours);
          const choix = C.MODULES.filter(m => !m.toujours);
          // Le cœur du métier tient en UNE ligne. La première version lui donnait trois lignes
          // verrouillées en tête de liste : elles ne se cochent pas, elles ne se décochent pas, et
          // elles poussaient les vraies questions — et la phrase qui rassure — sous la coupe. Une
          // capture l'a montré tout de suite ; la relecture du code, non.
          return `<p class="small muted">Les cases sont posées d'après ton métier. ${C.liste(coeur.map(m => m.label))} sont toujours là.</p>
          <div id="sf-mods" class="mods-serre">${choix.map(m => {
            const on = a.modules.includes(m.id);
            if (!pret(m.id)) return `<div class="mod-row a-venir" data-a-venir="${h(m.id)}">
              <label class="mod-check"><span class="mod-lock" aria-hidden="true">…</span></label>
              <div class="mod-txt">
                <div class="mod-t">${h(m.label)} <span class="pastille-avenir">À venir</span></div>
                <div class="small muted">${h(m.quoi)} Pas encore ouvert : il arrivera de lui-même.</div>
              </div>
            </div>`;
            return `<div class="mod-row${on ? ' on' : ''}">
              <label class="mod-check"><input type="checkbox" data-sfmod="${h(m.id)}" ${on ? 'checked' : ''}></label>
              <div class="mod-txt">
                <div class="mod-t">${h(m.label)}${(m.pages || []).some(PA.enBeta) ? ' ' + PA.beta : ''}${suggere.includes(m.id) ? ' <span class="small muted">— proposé pour ton métier</span>' : ''}</div>
                <div class="small muted">${h(m.quoi)}</div>
              </div>
            </div>`;
          }).join('')}</div>
          <p class="small muted"><b>Rien n'est supprimé ni désactivé.</b> Une page retirée du menu reste atteignable par la recherche
          (${MOD}+K), et un module qui contient quelque chose revient tout seul.</p>`;
        }
        return '';
      };

      const draw = dansUnLot(() => {
        const s = steps[i];
        // Le compteur et la barre comptent les QUESTIONS : la porte n'en est pas une, elle n'en porte
        // aucun — « 1 / 4 » sur un écran de bienvenue ferait croire à un formulaire de quatre pages.
        root.innerHTML = `<div class="setup-card${s.porte ? ' porte' : ''}">
          <div class="setup-head">
            <div class="brand-mark">SF</div>
            <div><div class="setup-t">${h(s.title)}</div><div class="setup-s">${h(s.sub)}</div></div>
            ${/* « Question 2 sur 3 », comme le Cabinet (A4) : « 2 / 3 » se lit comme une date ou une fraction. */''}
            ${s.porte ? '' : `<div class="setup-step">Question ${i} sur ${questions.length}</div>`}
          </div>
          ${s.porte ? '' : `<div class="setup-bar"><i style="width:${Math.round(i / questions.length * 100)}%"></i></div>`}
          <div class="setup-body">${bodyFor(s)}</div>
          <div class="setup-foot">
            <button class="btn btn-ghost" id="sf-skip">Passer et tout régler plus tard</button>
            ${i > premier ? '<button class="btn" id="sf-prev">Retour</button>' : ''}
            ${s.porte ? '' : `<button class="btn btn-primary" id="sf-next">${i === steps.length - 1 ? 'Terminer' : 'Continuer'}</button>`}
          </div>
        </div>`;
        // L'étoile d'un champ obligatoire et sa légende, comme dans toute fenêtre (7.20.0) : l'assistant
        // écrivait « OBLIGATOIRE » en orange, seul écran de l'application à le dire autrement (A3). La
        // légende se DÉDUIT de l'étoile, elle ne se recopie pas écran par écran — et elle vit dans le
        // PIED, à côté des boutons, comme dans une fenêtre : posée sous le formulaire, elle ajoutait
        // une ligne au corps, qui défilait alors pour 7 pixels à 1440×900 (vu à la souris).
        if ($('.field.obligatoire', root) && !$('.oblig-note', root)) {
          const note = document.createElement('span');
          note.className = 'oblig-note';
          note.innerHTML = '<b>*</b> obligatoire';
          const pied = $('.setup-foot', root);
          pied.insertBefore(note, $('#sf-prev', pied) || $('#sf-next', pied));
        }
        const form = $('#sf-form', root);
        if (form) { const f = $('input, textarea', form); if (f) f.focus(); }
        // Sur la porte, le curseur est sur le chemin recommandé : Entrée le prend, Tab passe à l'autre.
        if (s.porte && $('#sf-decouvrir', root)) $('#sf-decouvrir', root).focus();
        // Choisir un métier redessine l'écran : on relit d'abord TOUT ce que l'écran porte, sinon le
        // régime et la case « préremplir » repartent à leur valeur d'avant le clic — on ne jette
        // jamais ce que quelqu'un vient de saisir (règle 7.1.x, « Passer » ne jette rien).
        const lireActivite = () => {
          const cat = $('#sf-cat', root); if (cat) a.fillCatalog = cat.checked;
          const reg = $('#sf-regime', root); if (reg) a.taxRegime = reg.value;
        };
        $$('[data-act]', root).forEach(b => b.onclick = () => {
          lireActivite();
          a.activity = b.dataset.act;
          // Le métier PROPOSE son régime tant que personne n'a touché à la liste (règle 3.5.0 : la
          // famille d'un bien propose sa durée sans l'imposer). Sans ça, un kinésithérapeute qui
          // vient de cliquer « Santé et paramédical » repart avec 19 % de TVA sur ses honoraires.
          if (!a.regimeTouche) a.taxRegime = C.regimeSuggere(a.activity);
          draw();
        });
        const selRegime = $('#sf-regime', root);
        if (selRegime) selRegime.onchange = () => {
          a.taxRegime = selRegime.value;
          a.regimeTouche = true;             // un choix fait à la main ne se fait plus écraser
          // On ne redessine pas tout l'écran pour trois lignes de texte : le métier choisi garderait
          // son focus, mais la liste sauterait sous le doigt. Seule l'explication change.
          const aide = $('#sf-regime-aide', root);
          if (aide) aide.textContent = C.regimeOf({ taxRegime: a.taxRegime }).aide;
        };
        if ($('#sf-cat', root)) $('#sf-cat', root).onchange = e => { a.fillCatalog = e.target.checked; };
        $$('[data-sfmod]', root).forEach(cb => cb.onchange = () => {
          const liste = Array.isArray(a.modules) ? a.modules.slice() : C.modulesSuggeres(a.activity);
          const k = liste.indexOf(cb.dataset.sfmod);
          if (cb.checked && k < 0) liste.push(cb.dataset.sfmod);
          if (!cb.checked && k >= 0) liste.splice(k, 1);
          a.modules = liste;
          a.modulesTouche = true;            // un choix fait à la main ne se fait plus écraser
          cb.closest('.mod-row').classList.toggle('on', cb.checked);
        });
        if ($('#sf-decouvrir', root)) $('#sf-decouvrir', root).onclick = () => {
          porteVue();
          // L'assistant reste EN ATTENTE à « Ton entreprise » : la sauvegarde que prend l'exemple
          // le garde, et sortir de l'exemple le rouvre là — trois questions, posées à quelqu'un qui
          // sait maintenant à quoi elles servent.
          etape(i + 1);
          root.remove();
          resolve('decouvrir');
        };
        if ($('#sf-prev', root)) $('#sf-prev', root).onclick = () => { collect(); etape(i - 1); i--; draw(); };
        $('#sf-next', root).onclick = () => {
          collect();
          // Le régime et la case « préremplir » ne vivent pas dans `#sf-form` : `collect()` ne les
          // voit pas. On les relit ici, sinon un choix fait au clavier juste avant « Continuer »
          // serait perdu — l'assistant doit écrire à chaque étape (règle 7.3.0).
          lireActivite();
          porteVue();
          if (steps[i].id === 'entreprise' && !String(a.name || '').trim()) return refus($('#sf-form [name=name]', root), 'La raison sociale est nécessaire : c\'est le nom qui apparaît sur tes documents.');
          // L'écran « Ton activité » se traversait sans rien cliquer, et la case « Préremplir mon
          // catalogue » était cochée d'office : on promettait un catalogue qui n'arrivait jamais,
          // et `defaultVatRate` restait vide alors qu'une bulle affirme ailleurs que l'assistant
          // l'a réglé d'après le métier. « Autre activité » existe précisément pour ce cas.
          if (steps[i].id === 'activite' && !a.activity) return refus($('.act-grid', root), 'Choisis une activité — « Autre activité » convient si aucune ne correspond.');
          if (i === steps.length - 1) return finish();
          etape(i + 1);
          i++; draw();
        };
        // Entrée continue depuis un CHAMP ; sur un bouton, elle fait ce que fait ce bouton. Elle
        // cliquait « Continuer » quel que soit l'élément sous le curseur : sur la porte, Entrée sur
        // « Commencer la découverte » aurait ouvert le formulaire à la place.
        root.onkeydown = e => {
          if (e.key !== 'Enter' || ['TEXTAREA', 'BUTTON', 'A', 'SELECT'].includes(e.target.tagName) || steps[i].porte) return;
          const suite = $('#sf-next', root);
          if (suite) { e.preventDefault(); suite.click(); }
        };
        $('#sf-skip', root).onclick = async () => {
          // On ramasse d'abord : « Passer » jetait tout ce qui venait d'être tapé, même au dernier
          // écran, sans le dire. Quelqu'un qui avait rempli quatre écrans et cliquait « Passer » au
          // cinquième repartait avec une fiche société vide.
          collect();
          const saisi = ['name', 'matricule', 'rc', 'address', 'phone', 'email', 'bank', 'rib', 'capital']
            .filter(k => String(a[k] || '').trim()).length;
          // L'avertissement ne nomme que ce qui MANQUE : il reprochait l'absence de raison sociale à
          // quelqu'un qui venait de la taper (une nouvelle entreprise arrive avec son nom).
          const manque = [!String(a.name || '').trim() && 'raison sociale', !String(a.matricule || '').trim() && 'matricule fiscal'].filter(Boolean);
          const surLaPorte = !!steps[i].porte;
          if (!await confirmDialog(
            (saisi ? `Ce que tu as déjà rempli (${saisi} champ${saisi > 1 ? 's' : ''}) est conservé. ` : '')
            + (surLaPorte ? 'Passer l\'assistant et découvrir SkanFact seul ?' : 'Passer la suite de l\'assistant ?')
            + ' Tu pourras tout régler dans Réglages'
            + (manque.length ? `, mais une facture sans ${manque.join(' ni ')} n'est pas conforme.` : '.'),
            'Passer', false)) return;
          porteVue();
          OB.applySetup(data, a);            // on garde ce qui a été saisi, on n'invente rien
          save(true); drawNav(); root.remove(); resolve(false);
          // Refuser la porte n'est pas refuser d'être aidé : on dit où la retrouver (règle 7.18.0 —
          // la même phrase que « Non merci » de l'accueil).
          if (surLaPorte) toast('D\'accord. La découverte et chaque visite guidée restent dans « Me guider », en bas du menu.');
        };
      });
      const collect = () => { const f = $('#sf-form', root); if (f) Object.assign(a, formValues(f)); };
      // La porte a été vue, quel que soit le battant choisi : elle ne se rouvre plus, ni ici ni sur
      // l'accueil (où elle vivait avant la 10.14.0, et vit encore pour qui ne l'a jamais vue).
      const porteVue = () => { if (steps[i].porte) visitesPoser(e => { e.accueilVu = true; }); };
      // Écrire à chaque changement d'étape, sans déclarer l'assistant terminé. Rien ne vivait sur
      // le disque avant `finish()` : une veille, un Cmd+Q ou un rechargement du chien de garde au
      // cinquième écran, et les cinq écrans étaient à retaper. En rejeu on ne touche à rien tant
      // que l'utilisateur n'a pas fini : ses données existent déjà, elles ne sont pas un brouillon.
      const etape = n => {
        if (rejoue) return;
        try { OB.applySetup(data, a, { done: false, step: n }); save(true); } catch (_) {}
      };
      const finish = () => {
        OB.applySetup(data, a);
        save(true);
        drawNav();                           // le choix des modules change le menu tout de suite
        root.remove();
        resolve(true);
      };
      // « + Nouveau dossier sur cet ordinateur » demande déjà le nom de l'entreprise ; l'assistant
      // le redemandait aussitôt sous un autre libellé, champ vide, et on se demandait si les deux
      // désignaient la même chose. On ne reprend PAS le dossier d'origine, dont le nom d'usine est
      // « Mon entreprise » : ce serait remplacer la page blanche par une fausse réponse.
      (async () => {
        if (!rejoue && !reprise && !String(a.name || '').trim()) {
          try {
            const r = await bridge.listDossiers();
            const d = ((r || {}).dossiers || []).find(x => x.id === r.current);
            if (d && d.id !== 'principal' && String(d.name || '').trim()) { a.name = d.name; a.nomDuDossier = true; }
          } catch (_) { /* pas de dossiers : on démarre sur la page blanche, comme avant */ }
        }
        draw();
      })();
    });
  }

  // Le battant « Découvrir avec un exemple » de la porte (10.14.0) : l'exemple se charge — avec sa
  // sauvegarde, prise juste avant — et la découverte démarre sur lui. S'il n'a pas pu se charger,
  // l'assistant reprend là où la porte l'a laissé : personne ne reste devant un accueil vide sans
  // savoir par quoi commencer.
  async function decouvrirDepuisLaPorte() {
    if (await loadDemo('decouvrir')) { lancerVisite('decouvrir'); return; }
    if (await reprendreAssistant()) render();
  }
  // L'assistant que la porte a laissé EN ATTENTE, repris là où il s'était arrêté (« Ton entreprise ») :
  // au retour de l'exemple, ou quand l'exemple n'a pas pu se charger. Rend `true` quand l'assistant
  // s'est montré (terminé ou passé), `false` s'il n'y avait rien à reprendre.
  async function reprendreAssistant() {
    if (!OB.needsSetup(data)) return false;
    const fait = await runSetup();
    applyTheme();
    $('#brand-company').textContent = data.company.name || 'Ton entreprise';
    if (fait === true) toast('C\'est prêt.');
    return true;
  }

  // L'assistant, rejouable (7.1.1). Il ne réécrit que ce qu'on lui redonne : les champs arrivent
  // préremplis avec les réglages actuels, et le catalogue n'est pas re-proposé (on en a déjà un).
  // Hors de `routes.parametres` depuis la 7.2.0 : le bouton était rangé dans un panneau qui parle
  // de la barre latérale, cinquième de sept, dans le sixième des huit onglets, et absent de la
  // palette. Quelqu'un qui veut revoir les questions ne le trouvait pas, et concluait qu'on ne
  // peut pas revoir l'assistant — alors qu'il a été écrit pour ça.
  async function rejouerAssistant() {
    // (1.390.124, COLLAB-22) L'assistant règle l'entreprise : un rôle qui ne la règle pas le parcourait pour rien.
    if (!peutEcrireDossier('company')) return toast('Ton rôle ne règle pas l\'entreprise : l\'assistant de démarrage se revoit par le propriétaire ou un administrateur.', true);
    if (!await confirmDialog('Revoir l\'assistant de démarrage ? Tes réponses actuelles y sont déjà inscrites : tu peux les corriger ou simplement le parcourir. Aucune de tes pièces n\'est touchée.', 'Revoir l\'assistant', false)) return;
    // Ce qui vient d'être réglé part AVEC l'assistant, pas à la poubelle : un thème choisi puis
    // « Revoir l'assistant » revenait à Clair sans un mot (10.13.0, vu à la souris — règle 7.30.0).
    // Depuis une autre page (la palette), c'est la question de toute sortie qui se pose : une pièce
    // en cours ne s'enregistre pas dans le dos de celui qui la tape.
    if (/^#\/parametres/.test(location.hash)) enregistrerEnCours();
    else if (!await leaveOk()) return;
    clearGuard();
    await runSetup(true);
    applyTheme();
    $('#brand-company').textContent = data.company.name || 'Ton entreprise';
    render();
  }

  // Les erreurs de l'écran se notent dans le journal de l'écran : c'est le pont qui les écoute (plateforme/pont.js).
  // ---------- démarrage ----------
  (async () => {
    // (1.155.0, maquette « chargement ») Une pièce ouverte par son adresse se dessine en squelette tant que le dossier
    // arrive : rien ne saute ensuite, et au-delà de 3 secondes la page dit pourquoi elle attend.
    const vue0 = $('#view');
    let lent = null;
    if (vue0 && !vue0.children.length && /^#\/doc\//.test(location.hash)) {
      const bloc = (h2) => `<div class="panel sq-bloc"><span class="sq sq-titre"></span><span class="sq" style="height:${h2}px"></span></div>`;
      vue0.innerHTML = `<div class="sq-page" aria-busy="true" aria-label="La pièce arrive"><div class="sq-tete"><span class="sq" style="width:160px;height:12px"></span><span class="sq" style="width:220px;height:26px"></span></div>
        <div class="sq-corps"><div class="sq-gauche">${bloc(120)}${bloc(260)}${bloc(160)}</div><div class="sq-droite">${bloc(220)}${bloc(48)}</div></div>
        <p class="sq-lent" id="sq-lent" hidden>La connexion est lente : la pièce arrive.</p></div>`;
      lent = setTimeout(() => { const l = $('#sq-lent'); if (l) l.hidden = false; }, 3000);
    }
    const loaded = await bridge.loadData();
    if (lent) clearTimeout(lent);
    let raw = loaded && loaded.data;
    data = migrate(raw);
    // (1.379.6, docs/leger.md L13) Le dessin des codes QR ne se charge que si une pièce porte un QR de la TTN.
    if (window.SkanQr && window.SkanQr.charger && (data.documents || []).some(d => d && d.ttn && d.ttn.reference)) window.SkanQr.charger();
    if (raw && (raw.version || 1) < 3) save(true); // données migrées vers le nouveau format : on enregistre tout de suite
    // (plateforme 1.173.0) Les achats que le cabinet a justifiés dans son classeur le sont ici aussi, dès l'ouverture.
    if (bridge.messagerie && bridge.messagerie.range) bridge.messagerie.range().then(l => { if (marquerJustifsCabinet(l) && /^#\/(achat|purchases|dashboard)/.test(location.hash)) render(true); }, () => null);
    applyTheme();
    // Toute première ouverture : la porte, puis l'assistant qui remplit l'entreprise avant d'entrer
    // dans l'application — ou la découverte d'abord, si c'est le battant choisi (10.14.0).
    let decouvrirDabord = false;
    // Retenu AVANT l'assistant : une fois la société remplie, rien ne distingue plus une installation
    // neuve d'une mise à jour, et la carte « Ce qui change pour toi » s'ouvrait sur le tout premier
    // écran de quelqu'un pour qui rien n'a changé (vu à la souris, parcours d'un débutant).
    // (plateforme, lot onboarding) L'entreprise que la porte vient de créer ouvre l'assistant : posé dans le dossier dès
    // l'ouverture, il se reprend là où il s'est arrêté, sur ce poste ou un autre. Il est au propriétaire et aux
    // administrateurs (ceux qui mettent l'entreprise en place) : un membre de l'équipe ne le voit jamais. La porte a été
    // vue (celle de l'entrée, qui a fait choisir entre l'essai et l'entreprise) : l'accueil ne la repropose pas, comme la
    // v10 après la sienne (`porteVue`).
    if (bridge.assistantDemande(!!(data.company.setupDone || data.company.setupStarted))) {
      visitesPoser(e => { e.accueilVu = true; });
      // (1.390.309) Gardé aussi dans l'entreprise : sur un autre navigateur, la carte revenait (revue des captures, 16/12/2026).
      const aGarder = !data.company.accueilVu && !C.estDemo(data);
      if (aGarder) data.company.accueilVu = true;
      if (!data.company.setupDone && !data.company.setupStarted) {
        data.company.setupStarted = true;
        data.company.setupStep = 0;
        save(true);
      } else if (aGarder) save(true);
    }
    const premierLancement = OB.needsSetup(data);
    if (premierLancement && estResponsable()) {
      const done = await runSetup();
      applyTheme();
      // Le premier message de l'application était un toast de deux secondes et demie, qui nommait
      // un onglet de Paramètres — une entrée de menu que l'utilisateur ne voyait même pas dans sa
      // barre latérale. Ce qu'il faut dire au premier lancement est maintenant dans le panneau
      // « Tes premiers pas », qui reste à l'écran et dont chaque ligne est cliquable.
      if (done === true) toast('C\'est prêt.');
      decouvrirDabord = done === 'decouvrir';
    }
    // La licence se lit AVANT le premier dessin — hors ligne, instantané, jamais renvoyé nulle part —
    // et avec le matricule de la société, parce qu'une clé est émise pour UNE entreprise. Elle dit
    // aussi si ce poste est celui de l'éditeur : la barre en dépend.
    await rafraichirLicence();
    // …et se relit toutes les heures et au retour au premier plan : SkanFact reste ouvert des jours
    // entiers, et un état lu une fois au démarrage se périme (7.1.x) — sans ça, un essai ne se
    // terminait jamais tant que l'application n'était pas relancée.
    // 10.14.0 — une commande passée depuis l'application se redemande au même moment : on revient de
    // la page de paiement du navigateur, c'est le retour au premier plan, et la clé est là.
    const relireLicence = () => rafraichirLicence().then(() => {
      redessinerBarre();
    });
    setInterval(relireLicence, 60 * 60 * 1000);
    window.addEventListener('focus', relireLicence);
    // (plateforme, lot messagerie) Ce qui attend dans le fil du cabinet, relu toutes les 30 secondes tant que la page est
    // visible : la pastille de « Mon comptable », et l'entrée elle-même (elle paraît avec le mandat). Un rôle qui n'écrit
    // pas au cabinet ne la voit jamais, et on ne redemande plus.
    if (bridge.messagerie) {
      let sansMessagerie = false;
      const suivreMessagerie = async () => {
        if (sansMessagerie || document.visibilityState !== 'visible') return;
        try { majMessagerie(await bridge.messagerie.attente()); } catch (e) { if (e && e.statut === 403) { sansMessagerie = true; majMessagerie(null); } }
      };
      void suivreMessagerie();
      setInterval(suivreMessagerie, 30 * 1000);
      document.addEventListener('visibilitychange', () => { void suivreMessagerie(); });
    }
    // (plateforme, Support S1) Ce qui attend au support (une réponse de l'équipe à lire), relu toutes les minutes tant que
    // la page est visible, et tout de suite après un envoi. Une personne sans rôle dans l'entreprise n'a pas de support
    // ici : on ne redemande plus.
    if (bridge.support) {
      let sansSupport = false;
      relireSupport = async () => {
        if (sansSupport || document.visibilityState !== 'visible') return;
        try { bridge.support.noter(await bridge.support.attente()); } catch (e) { if (e && e.statut === 403) { sansSupport = true; bridge.support.noter(null); } }
      };
      void relireSupport();
      setInterval(() => { void relireSupport(); }, 60 * 1000);
      document.addEventListener('visibilitychange', () => { void relireSupport(); });
    }
    $('#brand-company').textContent = data.company.name || 'Ton entreprise';
    // La recherche générale, enfin visible et cliquable. La touche est écrite sur le bouton : c'est
    // ainsi qu'on apprend un raccourci — en le lisant là où on cliquerait de toute façon.
    if ($('#nav-search')) {
      $('#nav-search-k').textContent = SUR_MAC ? '⌘K' : 'Ctrl K';
      $('#nav-search').onclick = () => openPalette();
    }
    bridge.updateVersion().then(v => {
      versionApp = v.version || ''; const el = $('#app-version'); if (el) el.textContent = 'v' + v.version;
      // (plateforme) L'envoi qui tourne, au survol du numéro (serveur/ecrans.ts).
      if (el && v.envoi) el.title = 'Envoi ' + v.envoi;
      // Le repère se pose sur la VERSION INSTALLÉE, jamais sur le canal choisi : ce qui compte,
      // c'est ce qui tourne. Quelqu'un qui vient de décocher la case tourne encore sur une bêta.
      const tag = $('#beta-tag'); if (tag) tag.hidden = !C.estBeta(v.version);
    });
    $('#lic-banner').onclick = () => allerAbonnement();
    if (!location.hash) location.hash = '#/dashboard';
    render(); direDroitsChanges(); relirePalette();
    // (1.390.388) Le seuil de la retenue et le taux de la FODEC arrivent parfois après ce premier dessin, ou au retour du
    // réseau : les pages qui additionnent des brouillons et des contrats se redessinent alors, si l'une de ces pièces en dépend.
    let reglesDessinees = '';
    const reglesDuDessin = () => `${bridge.seuilRetenue()}|${bridge.tauxFodec()}`;
    const reprendreLesRegles = () => bridge.reglesLues().then(() => {
      if (reglesDuDessin() === reglesDessinees) return;
      const enDepend = x => Number(x.withholdingRate) > 0 || (x.lines || []).some(l => l && l.fodec === true);
      if ($('#modal-root .modal') || !/^#\/(dashboard|factures|contrats?|autres|tresorerie|client)(\/|$)/.test(location.hash)) return;
      reglesDessinees = reglesDuDessin();
      if (data.documents.some(d => ((d.type === 'facture' && !d.number) || d.type === 'proforma') && enDepend(d)) || (data.recurring || []).some(enDepend)) render(true);
    }, () => null);
    reglesDessinees = reglesDuDessin();
    void reprendreLesRegles(); window.addEventListener('online', () => { void reprendreLesRegles(); });
    if (decouvrirDabord) decouvrirDepuisLaPorte();
    // (plateforme) La visite demandée avant d'arriver ici — la porte « Découvrir », « Voir un exemple » d'une autre
    // entreprise, « Quitter l'exemple » — démarre une fois le dossier chargé : la découverte verse d'abord l'exemple s'il
    // manque (`lancerVisite`, puis `loadDemo`). « exemple » : l'exemple seul, sans visite.
    const demandee = bridge.visiteDemandee();
    if (demandee === 'exemple') { if (!C.estDemo(data)) loadDemo(); }
    else if (demandee) lancerVisite(demandee);
    if (bridge.ouvertureDemandee() === 'abonnement') allerAbonnement();
  })();
})();
