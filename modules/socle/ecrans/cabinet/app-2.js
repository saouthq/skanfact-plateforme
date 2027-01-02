  function vueInventaire(dossier) {
    const s = livresState;
    const d = s.inv;
    if (!d) return `<div class="empty mini">Lecture de l'inventaire…</div>`;
    if (d.erreur) return lectureRatee(d.erreur, 'inv');
    const inv = d.inventaire;
    const v = d.variation || {};
    // 10.12.0 (U-11) — un seul vert, l'étape suivante. Sans inventaire, le geste vit dans l'état
    // vide, qui EST le corps de l'écran : deux « Saisir l'inventaire… » verts à quarante pixels
    // l'un de l'autre, c'était le même bouton montré deux fois. Une fois compté, le vert passe à
    // l'écriture de la variation, puis s'éteint : il n'y a plus rien à faire.
    const ecrivable = !!(inv && v.ok && v.ecriture && !inv.ecritureId);
    const suivante = ecrivable ? 'ecrire' : '';
    const cls = pas => 'btn btn-sm' + (pas === suivante ? ' btn-primary' : '');
    // U-23 — la raison d'un bouton éteint se lit à côté de lui : le panneau de la variation vient
    // donc JUSTE sous la barre (le résumé avant le détail), et sa ligne d'état est cette raison.
    // Sous deux cents lignes comptées, elle n'était plus « à côté » de rien.
    const pourquoi = !inv || ecrivable ? '' : inv.ecritureId ? 'L\'écriture de variation est passée : la repasser compterait le stock deux fois.' : (v.motif || '');
    // (1.319.0) L'état du stock que le client a envoyé depuis son SkanFact (le plus récent de l'année) : lu, jamais écrit ;
    // il se reprend comme inventaire d'un geste, au coût moyen et à la valeur de sa page Stock.
    const etat = (d.duClient || [])[0] || null;
    const commeLeClient = !!(inv && etat && inv.date === etat.date && Math.abs((Number(inv.total) || 0) - (Number(etat.total) || 0)) < 0.0005);
    // (1.357.5, bout en bout joué à la souris : la boulangerie compte sa farine chaque mois) Un état daté AVANT la fin de
    // l'exercice n'est pas le stock du bilan : le reprendre « comme inventaire de 2026 » en vert écrivait la variation 37/603
    // sur le stock de mi-novembre. L'écran le dit, le vert part, et la demande de l'état de fin d'exercice reste à portée.
    const finEx = s.livre.exercice.au || `${s.annee}-12-31`;
    const etatAvant = !!(etat && etat.date < finEx);
    const exerciceFini = finEx < K.today();
    // (1.320.0) Ce que le client avait reçu sans facture à cette date : la marchandise est dans le stock compté, sa charge dans
    // aucun livre. Elle se passe en factures non parvenues (607 / 408), au brouillard ; déjà passée, la ligne le dit.
    const sf = (etat && etat.sansFacture) || { total: 0, receptions: [] };
    const fnp = sf.receptions.length ? ecritureFnpDeLAnnee(s.livre, s.annee) : null;
    const blocSansFacture = !sf.receptions.length ? '' : `<div class="mt" id="iv-sans-facture">
        <p class="small"><b>Reçu sans facture</b> au ${esc(fmtJour(etat.date))} : ${esc(pl(sf.receptions.length, 'réception'))}, <b class="nw">${esc(money(sf.total))}</b> HT ${info('iv.sansFacture')}</p>
        <div class="scroll-x"><table class="list compact"><thead><tr><th>Réception</th><th>Fournisseur</th><th class="r nw">Hors taxes</th></tr></thead>
        <tbody>${sf.receptions.map(r => `<tr><td class="nw">${esc(r.numero || '—')} <span class="muted">· ${esc(fmtJour(r.date))}${r.commande ? ` · ${esc(r.commande)}` : ''}</span></td>
          <td class="tronq" title="${esc(r.fournisseur)}">${esc(r.fournisseur || '—')}</td><td class="r nw">${esc(money(r.ht))}</td></tr>`).join('')}</tbody></table></div>
        ${fnp ? `<p class="small ligne-ok" id="iv-fnp-ok"><span aria-hidden="true">✓</span> Passées en factures non parvenues (${esc(fnp.piece || fnp.numero || '')}, ${fnp.statut === 'validee' ? 'validée' : 'au brouillard'}) : au 1er janvier, « Extourner » sur l'écriture la retourne.</p>`
    : `<button class="btn btn-sm" id="iv-fnp">Passer en factures non parvenues…</button>`}
      </div>`;
    // (1.346.0) Un client sur SkanFact tient son stock dans SkanFact : tant que son état n'est pas arrivé, on le lui DEMANDE
    // (le geste existe chez lui, Stock → Inventaire → « L'état du stock pour ton comptable »), au lieu de recompter à sa place.
    const relie = !dossier.manual;
    // Déjà demandé (une demande ouverte de cet état, dans la conversation) : on le dit, au lieu de proposer de redemander.
    const demande = (!etat || etatAvant) && relie ? ((piecesLues.demandes || []).find(x => x.entreprise === dossier.id && !x.recueLe && /état (?:de (?:ton|son|mon) |du )stock/i.test(String(x.texte || ''))) || null) : null;
    const panneauDemander = etat || !relie ? '' : `<div class="panel mt" id="iv-demander"><h2>L'état du stock ${esc(deFr(dossier.name || 'ce client'))} ${info('iv.demander')}</h2>
        <p class="small">${esc(dossier.name || 'Ce client')} tient son stock dans SkanFact : il t'envoie son état au ${esc(fmtJour(s.livre.exercice.au || `${s.annee}-12-31`))} en un geste, au coût moyen de sa page Stock. Il arrive ici, et se reprend comme inventaire sans rien recopier.</p>
        ${demande ? `<p class="small ligne-ok" id="iv-demande"><span aria-hidden="true">✓</span> Demandé le ${esc(fmtJour(KC.jourDeLInstant(demande.demandeeLe)))}${demande.pour ? `, pour le ${esc(fmtJour(demande.pour))}` : ''} : il arrive ici dès qu'il est envoyé.</p>`
    : `<div class="inline"><button class="btn btn-sm${inv ? '' : ' btn-primary'}" id="iv-demander-b">Lui demander son état du stock…</button></div>`}
      </div>`;
    const panneauClient = !etat ? '' : `<div class="panel mt" id="iv-client"><h2>L'état du stock envoyé par ${esc(dossier.name || 'le client')} ${info('iv.client')}</h2>
        <p class="small">Au <b>${esc(fmtJour(etat.date))}</b> : ${esc(pl(etat.lignes.length, 'article'))}, <b class="nw">${esc(money(etat.total))}</b> au coût moyen de son SkanFact${
          etat.envoyeLe ? ` <span class="muted">· envoyé le ${esc(fmtJour(KC.jourDeLInstant(etat.envoyeLe)))}</span>` : ''}.</p>
        ${commeLeClient ? `<p class="small ligne-ok" id="iv-client-ok"><span aria-hidden="true">✓</span> L'inventaire de ${esc(s.annee)} est celui que le client a envoyé.</p>`
    : inv ? `<p class="small warn-text" id="iv-client-ecart">L'inventaire saisi (${esc(money(inv.total))} au ${esc(fmtJour(inv.date))}) n'est pas l'état envoyé par le client.</p>` : ''}
        ${etatAvant && !commeLeClient ? `<p class="small" id="iv-client-avant">C'est l'état du ${esc(fmtJour(etat.date))}, pas celui de la fin de l'exercice (${esc(fmtJour(finEx))}) : le stock bougera d'ici là. L'inventaire de ${esc(s.annee)} se prend sur l'état au ${esc(fmtJour(finEx))}${relie ? (demande ? ` — demandé le ${esc(fmtJour(KC.jourDeLInstant(demande.demandeeLe)))}.` : exerciceFini ? ' : demande-le-lui.' : `, qu'il t'enverra une fois l'année finie.`) : '.'}</p>` : ''}
        <div class="inline">${commeLeClient ? '' : `<button class="btn btn-sm${inv || etatAvant ? '' : ' btn-primary'}" id="iv-reprendre-client">Le reprendre comme inventaire…</button>`}${
          etatAvant && !commeLeClient && relie && !demande ? `<button class="btn btn-sm${!inv && exerciceFini ? ' btn-primary' : ''}" id="iv-demander-b">Lui demander son état au ${esc(fmtJour(finEx))}…</button>` : ''}</div>
        ${blocSansFacture}
      </div>`;
    // (1.321.0) L'état des impayés que le client a envoyé : ce qu'il sait de ses clients (relances, litiges), que les livres ne
    // disent pas. Une facture contestée ou très en retard se provisionne d'ici ; déjà provisionnée, la ligne le dit. Ce que dit
    // le client se lit sous son nom (une colonne à part écrasait le nom et le litige).
    const imp = d.impayes || null;
    const aProvisionner = l => !!l.litige || (Number(l.retard) || 0) > 90;
    const panneauImpayes = !imp || !(imp.lignes || []).length ? '' : `<div class="panel mt" id="iv-impayes"><h2>Les impayés de ${esc(dossier.name || 'du client')} ${info('iv.impayes')}</h2>
        <p class="small">${esc(pl(imp.lignes.length, 'facture'))} en retard, <b class="nw">${esc(money(Number(imp.total) || 0))}</b> toutes taxes${
          Number(imp.contestees) ? `, dont ${esc(pl(Number(imp.contestees), 'contestée'))} par son client` : ''}${imp.envoyeLe ? ` <span class="muted">· envoyé le ${esc(fmtJour(KC.jourDeLInstant(imp.envoyeLe)))}</span>` : ''}.</p>
        <div class="scroll-x"><table class="list compact" id="iv-impayes-t"><thead><tr><th>Facture</th><th>Client</th><th class="r nw">Retard</th><th class="r nw">Reste TTC</th>
          <th class="r nw">Reste HT</th><th class="nw">Relances</th><th></th></tr></thead>
        <tbody>${imp.lignes.map(l => { const prov = ecritureProvisionDe(s.livre, l.numero); return `<tr data-impaye="${esc(l.numero)}"><td class="nw">${esc(l.numero)} <span class="muted small">· échue le ${esc(fmtJour(l.echeance))}${l.avant ? ', d\'avant SkanFact' : ''}</span></td>
          <td>${esc(l.client || '—')}${l.litige ? `<div class="small warn-text"><b>Contestée</b> : ${esc(l.litige)}</div>` : ''}</td><td class="r nw">${esc(pl(Number(l.retard) || 0, 'jour'))}</td>
          <td class="r nw">${esc(money(Number(l.resteTTC) || 0))}</td><td class="r nw">${l.resteHT === '' ? '<span class="muted">inconnu</span>' : esc(money(Number(l.resteHT) || 0))}</td>
          <td class="nw">${Number(l.relances) ? `${esc(String(Number(l.relances)))}${l.derniereRelance ? ` <span class="muted small">· la dernière le ${esc(fmtJour(l.derniereRelance))}</span>` : ''}` : '<span class="muted">aucune</span>'}</td>
          <td class="nw">${prov ? `<span class="small ligne-ok"><span aria-hidden="true">✓</span> provisionnée (${esc(prov.piece)})</span>`
    : aProvisionner(l) ? `<button class="btn btn-sm" data-provision="${esc(l.numero)}">Provisionner…</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>
      </div>`;
    // (1.322.0) Le parc sous garantie que le client a envoyé depuis sa page Garanties : les réparations qu'il fera gratuitement
    // sont une charge à venir que ses livres ne disent pas. Par article, ce qui est encore garanti ; « Provisionner les
    // garanties… » une fois pour l'exercice (déjà passée, la ligne le dit).
    const gar = d.garanties || null;
    const provGar = gar ? ecritureProvisionGarantiesDe(s.livre, s.annee) : null;
    const panneauGaranties = !gar || !(gar.articles || []).length ? '' : `<div class="panel mt" id="iv-garanties"><h2>Les garanties en cours chez les clients de ${esc(dossier.name || 'ce dossier')} ${info('iv.garanties')}</h2>
        <p class="small">${esc(pl(Number(gar.nombre) || 0, 'appareil'))} sous garantie au ${esc(fmtJour(gar.date))}, vendus <b class="nw">${esc(money(Number(gar.ht) || 0))}</b> hors taxes${
          Number((gar.annee || {}).nombre) ? ` · vendus avec une garantie dans l'année : ${esc(pl(Number(gar.annee.nombre), 'appareil'))}, ${esc(money(Number(gar.annee.ht) || 0))} HT` : ''}${gar.envoyeLe ? ` <span class="muted">· envoyé le ${esc(fmtJour(KC.jourDeLInstant(gar.envoyeLe)))}</span>` : ''}.</p>
        <div class="scroll-x"><table class="list compact" id="iv-garanties-t"><thead><tr><th>Article</th><th class="r nw">Appareils</th><th class="r nw">Vendus HT</th><th class="nw">Garantis jusqu'au</th></tr></thead>
        <tbody>${gar.articles.map(a => `<tr><td>${esc(a.libelle)}</td><td class="r nw">${esc(String(Number(a.nombre) || 0))}</td><td class="r nw">${esc(money(Number(a.ht) || 0))}</td><td class="nw">au plus tard le ${esc(fmtJour(a.fin))}</td></tr>`).join('')}</tbody></table></div>
        <div class="inline mt">${provGar ? `<span class="small ligne-ok" id="iv-gar-faite"><span aria-hidden="true">✓</span> Provision passée (${esc(provGar.piece)}) : la repasser compterait la charge deux fois.</span>`
    : `<button class="btn btn-sm" id="iv-gar-provision">Provisionner les garanties…</button>`}</div>
      </div>`;
    // (1.324.0) Les autres dossiers que le cabinet tient et qui sont du même groupe (l'un client ou fournisseur de l'autre) :
    // ce qu'ils se sont vendu sur l'exercice, à retirer d'un ensemble consolidé, et ce que l'un doit à l'autre selon les livres
    // de chacun, l'écart et les pièces qui l'expliquent : la même phrase que la page Groupe de l'entreprise.
    const grp = d.groupe || null;
    const nomGrp = id => id === dossier.id ? (dossier.name || 'ce dossier') : ((grp.societes || []).find(x => x.id === id) || {}).raisonSociale || '—';
    const zero = v => Math.abs(Number(v) || 0) < 0.0005;
    const lienSoeur = id => (id === dossier.id ? '' : `<a class="btn btn-sm" href="#/dossier/${esc(encodeURIComponent(id))}/comptabilite/inventaire/${esc(String(s.annee))}">Ouvrir ${esc(nomGrp(id))}</a>`);
    const paireGrp = p => `<div class="iv-paire" data-paire="${esc(p.creancier)}:${esc(p.debiteur)}"><p class="small"><b>Ce que ${esc(p.debiteurNom)} doit à ${esc(p.creancierNom)}</b> : selon ${esc(p.creancierNom)}, <b class="nw">${esc(money(Number(p.selonCreancier)))}</b> ; selon ${esc(p.debiteurNom)}, <b class="nw">${esc(money(Number(p.selonDebiteur)))}</b>.</p>
        ${zero(p.ecart) ? '<p class="small ligne-ok"><span aria-hidden="true">✓</span> Les deux livres disent le même montant.</p>'
    : `<p class="small warn-text">Écart de <b class="nw">${esc(money(Math.abs(Number(p.ecart))))}</b>${p.pieces.length ? ' :' : '.'}</p>${p.pieces.length ? `<ul class="small iv-pieces">${p.pieces.map(x => `<li>${esc(KC.phraseEntreSocietes(x, nomGrp, v => money(Number(v))))}</li>`).join('')}</ul>` : ''}${
      Number(p.autres) ? `<p class="small muted">… et ${esc(pl(Number(p.autres), 'autre pièce'))}.</p>` : ''}${zero(p.reste) ? '' : `<p class="small muted">Le reste de l'écart (${esc(money(Math.abs(Number(p.reste))))}) ne vient d'aucune pièce : un règlement noté d'un seul côté, ou une écriture passée sans la fiche du tiers.</p>`}
        <div class="inline">${lienSoeur(p.creancier)}${lienSoeur(p.debiteur)}</div>`}</div>`;
    const panneauGroupe = !grp || !((grp.ventes || []).length || (grp.paires || []).length) ? '' : `<div class="panel mt" id="iv-groupe"><h2>Les sociétés du même groupe que ${esc(dossier.name || 'ce dossier')} ${info('iv.groupe')}</h2>
        <p class="small">Au ${esc(fmtJour(grp.jour))}, tu tiens aussi ${esc((grp.societes || []).map(x => x.raisonSociale).join(', '))}.</p>
        ${(grp.ventes || []).length ? `<p class="small"><b>Ventes de l'exercice entre elles</b> (hors taxes, à retirer d'un chiffre d'affaires consolidé) : ${grp.ventes.map(v => `${esc(v.deNom)} → ${esc(v.versNom)} <b class="nw">${esc(money(Number(v.caExercice)))}</b>`).join(' · ')}.</p>` : ''}
        ${(grp.paires || []).map(paireGrp).join('')}
      </div>`;
    return `<div class="filters">
      ${info('iv.etat')}
      <span class="small muted">Exercice ${esc(s.annee)}</span>
      ${inv ? `<button class="${cls('reprendre')}" id="iv-saisir">Reprendre l'inventaire…</button>
      <button class="${cls('ecrire')}" id="iv-ecrire" ${ecrivable ? '' : 'disabled'}
        title="${esc(pourquoi)}">Écrire la variation de stock</button>` : ''}
    </div>
    ${panneauClient}${panneauDemander}
    ${panneauImpayes}
    ${panneauGaranties}
    ${panneauGroupe}
    ${!inv
    ? `<div class="empty">Aucun inventaire saisi pour ${esc(s.annee)}.
        <p class="small muted">Un inventaire, c'est ce qui reste au dernier jour, compté et valorisé.
        La différence avec ce que portent les comptes devient une écriture <span class="nw">(${esc(KC.COMPTES_IMMO.variationStocks)} / ${esc(KC.COMPTES_IMMO.stocks)})</span>.</p>
        <button class="btn${etat || relie ? '' : ' btn-primary'}" id="iv-saisir2">Saisir l'inventaire…</button>
        <div class="small mt">${lienArticle('immobilisations')}</div></div>`
    : `<div class="panel mt" id="iv-variation"><h2>La variation ${info('iv.variation')}</h2>
        ${v.ok
    ? `<table class="list compact"><tbody>
            <tr><td>Stock aux comptes à l'ouverture</td><td class="r nw">${esc(money(v.initial))}</td></tr>
            <tr><td>Stock compté au ${esc(fmtJour(inv.date))}</td><td class="r nw">${esc(money(v.final))}</td></tr>
            <tr class="dc-total"><td><b>Variation</b></td><td class="r nw"><b>${esc(money(v.ecart))}</b></td></tr></tbody></table>
          ${/* U-13 — un état NORMAL se dit sur une ligne grise avec sa coche : « rien à écrire » et
                « déjà passée » ne demandent aucun geste, ils ne méritent pas un encadré vert qui pèse
                autant qu'une alerte. */''}
          ${pourquoi ? `<p class="small ligne-ok mt" id="iv-motifs"><span aria-hidden="true">✓</span> ${esc(pourquoi)}</p>`
    : `<p class="small muted mt">Le stock ${v.ecart > 0 ? 'augmente' : 'diminue'} :
              on ${v.ecart > 0 ? 'débite' : 'crédite'} le stock et on ${v.ecart > 0 ? 'crédite' : 'débite'} la variation.
              L'écriture arrive en <b>brouillard</b>, au ${esc(fmtJour(inv.date))}.</p>`}`
    : `<div class="warn-box">${esc(v.motif || '')}</div>`}
      </div>
      <div class="panel mt"><h2>Ce qui a été compté au ${esc(fmtJour(inv.date))} ${info('iv.lignes')}</h2>
        <div class="scroll-x"><table class="list compact" id="iv-compte"><thead><tr><th class="nw">Réf.</th><th>Désignation</th>
          <th class="r nw">Quantité</th><th class="r nw">Coût unitaire</th><th class="r nw">Valeur</th></tr></thead>
        <tbody>${(pagerBar(inv.lignes.length, s, 'ligne'), paginate(inv.lignes, s)).map(l => `<tr><td class="nw" data-tel-nomme="non">${esc(l.ref)}</td>
          <td class="tronq" title="${esc(l.libelle)}">${esc(l.libelle)}</td>
          <td class="r nw">${esc(String(l.quantite).replace('.', ','))}</td><td class="r nw">${esc(money(l.cout))}</td>
          <td class="r nw">${esc(money(l.valeur))}</td></tr>`).join('')}</tbody>
        <tfoot><tr><th colspan="4">${esc(pl(inv.lignes.length, 'ligne comptée', 'lignes comptées'))}</th>
          <th class="r nw">${esc(money(inv.total))}</th></tr></tfoot></table></div>${pagerBar(inv.lignes.length, s, 'ligne')}</div>`}`;
  }

  function brancherInventaire(el, root, dossier) {
    const s = livresState;
    const rev = revDuLivre(s.livre);
    if (!s.inv || s.invRev !== rev) { s.invRev = rev; chargerInventaire(root, dossier); return; }
    if (s.inv.erreur) return;
    bindPager(el, () => drawLivres(root, dossier), s);
    [$('#iv-saisir', el), $('#iv-saisir2', el)].forEach(b => { if (b) b.onclick = () => inventaireForm(root, dossier); });
    const dm = $('#iv-demander-b', el);
    if (dm) dm.onclick = () => demanderEtatStock(root, dossier);
    const rc = $('#iv-reprendre-client', el);
    if (rc) rc.onclick = () => inventaireForm(root, dossier, (s.inv.duClient || [])[0] || null);
    $$('[data-provision]', el).forEach(b => {
      b.onclick = () => {
        const l = ((s.inv.impayes || {}).lignes || []).find(x => x.numero === b.dataset.provision);
        if (l) provisionForm(root, dossier, l);
      };
    });
    const gb = $('#iv-gar-provision', el);
    if (gb) gb.onclick = () => provisionGarantiesForm(root, dossier, s.inv.garanties);
    const fb = $('#iv-fnp', el);
    if (fb) fb.onclick = () => facturesNonParvenuesForm(root, dossier, (s.inv.duClient || [])[0] || null);
    const ec = $('#iv-ecrire', el);
    if (ec) ec.onclick = async () => {
      ec.disabled = true;
      if (!await comptesPrets(root, dossier, ['stocks', 'variationStocks'])) { ec.disabled = false; return; }
      try {
        const r = await api.ecrireVariationStock({ dossierId: dossier.id, annee: s.annee });
        // (1.357.0) Le message vient APRÈS le rechargement : avant, un clic rapide sur « Saisir l'inventaire… » ouvrait une
        // fenêtre construite sur l'inventaire d'avant, qui ignorait la variation qu'on venait d'écrire.
        s.livre = r.livre;
        await chargerInventaire(root, dossier);
        toast('Variation de stock passée en brouillard.');
      } catch (err) { toast(plainError(err), 'error'); ec.disabled = false; }
    };
  }

  // (1.320.0) L'écriture des factures non parvenues de l'année, si elle est passée et compte encore (ni contre-passée, ni
  // supprimée) : sa pièce est FNP-<année>, celle que pose `facturesNonParvenuesForm`.
  function ecritureFnpDeLAnnee(livre, annee) {
    return ((livre && livre.ecritures) || []).find(e => e.piece === `FNP-${annee}` && !e.contrepassee && e.statut !== 'contrepassee') || null;
  }
  // (1.321.0) La provision d'une facture du client, si elle est passée et compte encore : sa pièce est PROV-<numéro>.
  function ecritureProvisionDe(livre, numero) {
    return ((livre && livre.ecritures) || []).find(e => e.piece === `PROV-${numero}` && !e.contrepassee && e.statut !== 'contrepassee') || null;
  }
  // Le montant se retient ici (hors taxes, au plus ce qui reste dû) ; l'écriture se montre avant, et arrive au brouillard.
  function provisionForm(root, dossier, ligne) {
    const s = livresState;
    const au = (s.livre && s.livre.exercice && s.livre.exercice.au) || `${s.annee}-12-31`;
    modal(`<h2>Provisionner ${esc(ligne.numero)}</h2>
      <p class="small muted">${esc(ligne.client || 'Le client')} doit encore ${esc(money(Number(ligne.resteTTC) || 0))} toutes taxes
      (${ligne.resteHT === '' ? 'hors taxes inconnu : la facture date d\'avant SkanFact, prends-le dessus' : `${esc(money(Number(ligne.resteHT) || 0))} hors taxes`}), en retard de ${esc(pl(Number(ligne.retard) || 0, 'jour'))}${ligne.litige ? `, et la conteste : « ${esc(ligne.litige)} »` : ''}.
      La provision se passe au ${esc(fmtJour(au))}, hors taxes.</p>
      <form id="pv" class="grid-2"><label class="field obligatoire">${lbl('Provision retenue (hors taxes)', 'iv.impayes')}
        <input name="montant" inputmode="decimal" value="${esc(montantChamp(Number(ligne.resteHT) || 0))}"></label></form>
      <div class="scroll-x"><table class="list compact mt" id="pv-lignes"><thead><tr><th>Compte</th><th>Libellé</th><th class="r">Débit</th><th class="r">Crédit</th></tr></thead><tbody></tbody></table></div>
      <div id="pv-motif" class="small annonce-stable"></div>
      <p class="small muted mt">Elle arrive au <b>brouillard</b> (pièce PROV-${esc(ligne.numero)}) : relis-la, puis valide-la. Elle ne s'extourne pas : elle se reprend quand le risque disparaît. Comptes à vérifier avec ton plan.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok">Passer au brouillard</button></div>`,
    (rootModal, close) => {
      const lire = () => KC.ecritureProvisionCreance(ligne, ($('[name=montant]', rootModal) || {}).value, au);
      const maj = () => {
        const r = lire();
        $('#pv-lignes tbody', rootModal).innerHTML = r.ok ? r.ecriture.lignes.map(l => `<tr><td class="nw">${esc(l.compte)}</td><td>${esc(l.libelle)}</td>
          <td class="r nw">${l.debit ? esc(money(l.debit)) : ''}</td><td class="r nw">${l.credit ? esc(money(l.credit)) : ''}</td></tr>`).join('') : '';
        $('#pv-motif', rootModal).innerHTML = r.ok ? '' : `<div class="warn-box">${esc(r.motif)}</div>`;
        const b = $('#ok', rootModal); b.disabled = !r.ok; b.title = r.ok ? '' : r.motif;
      };
      $('[name=montant]', rootModal).oninput = maj;
      maj();
      $('#ok', rootModal).onclick = async () => {
        const r = lire();
        if (!r.ok) return toast(r.motif, 'error');
        const b = $('#ok', rootModal);
        b.disabled = true;
        try {
          if (ecritureProvisionDe(s.livre, ligne.numero)) throw new Error(`${ligne.numero} est déjà provisionnée (PROV-${ligne.numero}) : la reprovisionner compterait la charge deux fois.`);
          const res = await api.saisir(dossier.id, s.annee, r.ecriture);
          s.livre = res.livre; close();
          toast(`Provision de ${ligne.numero} passée au brouillard : ${money(r.montant)} au 491.`);
          await chargerInventaire(root, dossier);
        } catch (err) { toast(plainError(err), 'error'); b.disabled = false; }
      };
    });
  }
  function ecritureProvisionGarantiesDe(livre, annee) {
    return ((livre && livre.ecritures) || []).find(e => e.piece === `PROV-GAR-${annee}` && !e.contrepassee && e.statut !== 'contrepassee') || null;
  }
  // (1.322.0) Le montant, c'est la comptable qui le juge : la case part vide (aucun taux inventé) ; l'écriture se montre avant.
  function provisionGarantiesForm(root, dossier, etat) {
    const s = livresState;
    modal(`<h2>Provisionner les garanties de ${esc(s.annee)}</h2>
      <p class="small muted">${esc(dossier.name || 'Le client')} a ${esc(pl(Number(etat.nombre) || 0, 'appareil'))} sous garantie au ${esc(fmtJour(etat.date))}, vendus ${esc(money(Number(etat.ht) || 0))} hors taxes.
      Les réparations qu'il fera gratuitement sont une charge de cet exercice : le montant, c'est toi qui le juges (ce que coûtent d'habitude ces réparations, pour ce qui reste à courir).</p>
      <form id="pg" class="grid-2"><label class="field obligatoire">${lbl('Provision retenue (hors taxes)', 'iv.garanties')}
        <input name="montant" inputmode="decimal" value="" placeholder="0,000"></label></form>
      <div class="scroll-x"><table class="list compact mt" id="pg-lignes"><thead><tr><th>Compte</th><th>Libellé</th><th class="r">Débit</th><th class="r">Crédit</th></tr></thead><tbody></tbody></table></div>
      <div id="pg-motif" class="small annonce-stable"></div>
      <p class="small muted mt">Elle arrive au <b>brouillard</b> (pièce PROV-GAR-${esc(s.annee)}) : relis-la, puis valide-la. Elle se reprend quand la garantie a couru. Comptes à vérifier avec ton plan.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok">Passer au brouillard</button></div>`,
    (rootModal, close) => {
      const lire = () => KC.ecritureProvisionGaranties(etat, ($('[name=montant]', rootModal) || {}).value, s.annee);
      const maj = () => {
        const r = lire();
        $('#pg-lignes tbody', rootModal).innerHTML = r.ok ? r.ecriture.lignes.map(l => `<tr><td class="nw">${esc(l.compte)}</td><td>${esc(l.libelle)}</td>
          <td class="r nw">${l.debit ? esc(money(l.debit)) : ''}</td><td class="r nw">${l.credit ? esc(money(l.credit)) : ''}</td></tr>`).join('') : '';
        $('#pg-motif', rootModal).innerHTML = r.ok ? '' : `<div class="warn-box">${esc(r.motif)}</div>`;
        const ok = $('#ok', rootModal); ok.disabled = !r.ok; ok.title = r.ok ? '' : r.motif;
      };
      $('[name=montant]', rootModal).oninput = maj;
      maj();
      $('#ok', rootModal).onclick = async () => {
        const r = lire();
        if (!r.ok) return toast(r.motif, 'error');
        const b = $('#ok', rootModal);
        b.disabled = true;
        try {
          if (ecritureProvisionGarantiesDe(s.livre, s.annee)) throw new Error(`Les garanties de ${s.annee} sont déjà provisionnées (PROV-GAR-${s.annee}) : les reprovisionner compterait la charge deux fois.`);
          const res = await api.saisir(dossier.id, s.annee, r.ecriture);
          s.livre = res.livre; close();
          toast(`Provision pour garanties passée au brouillard : ${money(r.montant)} au 1512.`);
          await chargerInventaire(root, dossier);
        } catch (err) { toast(plainError(err), 'error'); b.disabled = false; }
      };
    });
  }
  // Ce qui s'écrit, montré avant : la date, les comptes, les montants ; au brouillard, donc encore modifiable.
  function facturesNonParvenuesForm(root, dossier, etat) {
    const s = livresState;
    const r = KC.ecritureFacturesNonParvenues(etat, s.annee);
    if (!r.ok) return toast(r.motif, 'error');
    const e = r.ecriture;
    modal(`<h2>Les factures non parvenues de ${esc(s.annee)}</h2>
      <p class="small muted">${esc(dossier.name || 'Le client')} a reçu cette marchandise sans sa facture : elle est dans son stock compté, sa
      charge dans aucun livre. Elle devient une charge de ${esc(s.annee)}, au ${esc(fmtJour(e.date))}.</p>
      <div class="scroll-x"><table class="list compact" id="fnp-lignes"><thead><tr><th>Compte</th><th>Libellé</th><th class="r">Débit</th><th class="r">Crédit</th></tr></thead>
      <tbody>${e.lignes.map(l => `<tr><td class="nw">${esc(l.compte)}</td><td>${esc(l.libelle)}</td><td class="r nw">${l.debit ? esc(money(l.debit)) : ''}</td>
        <td class="r nw">${l.credit ? esc(money(l.credit)) : ''}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted mt">Elle arrive au <b>brouillard</b> (pièce ${esc(e.piece)}) : relis-la, change le compte de charge s'il le faut, puis valide-la.
      Au 1er janvier, « Extourner » sur l'écriture la retourne, et la vraie facture prend sa place. La TVA de ces factures n'y est pas.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok">Passer au brouillard</button></div>`,
    (rootModal, close) => {
      $('#ok', rootModal).onclick = async () => {
        const b = $('#ok', rootModal);
        b.disabled = true;
        try {
          if (ecritureFnpDeLAnnee(s.livre, s.annee)) throw new Error(`Les factures non parvenues de ${s.annee} sont déjà passées (FNP-${s.annee}) : les repasser compterait la charge deux fois.`);
          const res = await api.saisir(dossier.id, s.annee, e);
          s.livre = res.livre; close();
          toast(`Factures non parvenues passées au brouillard : ${money(r.total)} au 408.`);
          await chargerInventaire(root, dossier);
        } catch (err) { toast(plainError(err), 'error'); b.disabled = false; }
      };
    });
  }

  async function chargerInventaire(root, dossier) {
    const s = livresState, cle = s.livreCle;
    let lue;
    try { lue = await api.inventaire({ dossierId: dossier.id, annee: s.annee }); }
    catch (e) { lue = { erreur: plainError(e) }; }
    if (s.livreCle !== cle) return;
    s.inv = lue;
    s.invRev = revDuLivre(s.livre);
    drawLivres(root, dossier);
  }

  // (1.346.0) La demande part dans la conversation du client, avec le chemin du geste chez lui. Avant la fin de l'exercice, elle
  // est pour le premier jour ouvré après le 1er janvier (férié) : un état envoyé avant la fin compterait un stock qui bouge encore.
  function demanderEtatStock(root, dossier) {
    const s = livresState;
    const au = s.livre.exercice.au || `${s.annee}-12-31`;
    const prenom = prenomCl(dossier.contact);
    const fini = au < K.today();
    const apres = (() => { const x = new Date(`${au}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 2); while ([0, 6].includes(x.getUTCDay())) x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })();
    fenDemanderCl(dossier, { titre: `Inventaire ${s.annee} · l'état du stock au ${fmtJour(au)}`, piece: `votre état du stock au ${fmtJour(au)}`,
      texte: `Bonjour${prenom ? ` ${prenom}` : ''}, pour votre bilan ${s.annee}, pouvez-vous m'envoyer l'état de votre stock au ${fmtJour(au)}${fini ? '' : ', une fois l\'année finie'}\u00a0? Dans SkanFact : Stock, onglet Inventaire, «\u00a0L'état du stock pour ton comptable\u00a0», puis «\u00a0Envoyer\u00a0» : il m'arrive tout seul, je n'ai rien à recopier. Si vous ne suivez pas votre stock dans SkanFact, envoyez-moi votre liste comptée (une photo suffit). Merci.` },
    { hors: true, pour: fini ? undefined : apres, apres: async () => { await relirePieces(); await chargerInventaire(root, dossier); },
      aide: `La demande arrive dans votre conversation. Quand ${prenom || 'le client'} envoie son état depuis sa page Stock, il arrive ici, dans l'Inventaire de ${s.annee}, prêt à reprendre. Sans stock suivi dans SkanFact, sa liste ou sa photo arrive dans Pièces reçues.` });
  }

  function inventaireForm(root, dossier, depuisLeClient) {
    const s = livresState;
    const dejaLa = (s.inv && s.inv.inventaire) || null;
    // (1.319.0) Repris de l'état envoyé par le client : ses lignes, sa date, et la valeur de chaque ligne (cinquième colonne :
    // le coût moyen exact de son SkanFact, dont le coût unitaire n'est que l'arrondi au millime).
    const source = depuisLeClient ? { date: depuisLeClient.date, compte: dejaLa && dejaLa.compte, lignes: depuisLeClient.lignes.map(l => ({ ...l, valeurDite: true })) } : dejaLa;
    const colonnes = l => [l.ref, l.libelle, String(l.quantite).replace('.', ','), montantChamp(l.cout) || '0'].concat(l.valeurDite ? [montantChamp(l.valeur) || '0'] : []).join('\t');
    // On saisit en COLLANT une liste depuis un tableur : ligne par ligne dans un formulaire,
    // personne ne compterait deux cents références (même règle que les dossiers collés, 6.8.0).
    // Ce qu'on rouvre se relit en français (H-3) : « 7.5 » dans une liste de coûts, c'est sept
    // mille cinq cents pour qui lit « 7.500 ». Le moteur relit les deux formes.
    const depart = source ? source.lignes.map(colonnes).join('\n') : '';
    // (1.346.0) Un inventaire dont la variation est déjà écrite ne se refait pas : le refus du moteur se lit AVANT de saisir
    // (il tombait au clic sur « Enregistrer », la saisie faite), avec le geste qui débloque.
    const bloque = dejaLa && dejaLa.ecritureId
      ? KC.poserInventaire({ ...s.livre, inventaires: [...(s.livre.inventaires || [])], audit: [] }, { date: dejaLa.date, compte: dejaLa.compte, lignes: dejaLa.lignes }, '', 0)
      : null;
    const refusAvant = bloque && !bloque.ok ? bloque.motif : '';
    modal(`<h2>L'inventaire de ${esc(s.annee)}</h2>
      ${/* (1.387.9, issue 10, CABPAIE-35) Le refus nomme une écriture : il l'ouvre. */''}
      ${refusAvant ? `<div class="warn-box" id="iv-bloque"><span>${esc(refusAvant)}</span>${ecritureDuLivre(s.livre, dejaLa.ecritureId) ? ' <button type="button" class="btn btn-sm" id="iv-voir-ecr">Voir l\'écriture</button>' : ''}</div>` : ''}
      <p class="small muted">Une ligne par référence : <b>référence, désignation, quantité, coût unitaire</b> (et, si tu l'as, sa
      <b>valeur</b>), séparées par une tabulation ou un point-virgule. Colle-les depuis ton tableur.</p>
      ${depuisLeClient ? `<p class="small ligne-ok" id="iv-repris"><span aria-hidden="true">✓</span> Repris de l'état envoyé par ${esc(dossier.name || 'le client')} au ${esc(fmtJour(depuisLeClient.date))} : la dernière colonne est la valeur au coût moyen de son SkanFact.</p>` : ''}
      <form id="iv" class="grid-2">
        <label class="field obligatoire">${lbl('Date de l\'inventaire', 'iv.date')}
          <input name="date" placeholder="31/12/${esc(s.annee)}" value="${esc(fmtJour((source && source.date) || (s.livre.exercice.au || '')))}"></label>
        <label class="field">${lbl('Compte de stock', 'iv.compte')}
          <input name="compte" value="${esc((dejaLa && dejaLa.compte) || KC.COMPTES_IMMO.stocks)}"></label>
      </form>
      <label class="field mt">${lbl('Les lignes comptées', 'iv.coller')}
        <textarea id="iv-lignes" rows="10" placeholder="Référence&#9;Désignation&#9;Quantité&#9;Coût unitaire">${esc(depart)}</textarea></label>
      ${/* 10.14.1 — le total ou le refus paraît à la première frappe : sans hauteur réservée,
            « Enregistrer l'inventaire » descendait de 54 px sous le curseur. */''}
      <div id="iv-apercu" class="small muted annonce-stable encadre"></div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok">Enregistrer l'inventaire</button></div>`,
    (rootModal, close) => {
      const apercu = $('#iv-apercu', rootModal);
      const voirE = $('#iv-voir-ecr', rootModal);
      if (voirE) voirE.onclick = () => voirEcriture(ecritureDuLivre(s.livre, dejaLa.ecritureId));
      // (1.346.0) La variation que l'onglet écrira, dite AVANT d'enregistrer, par le moteur qui l'écrira : le stock que les
      // comptes portent à la date (lu une fois par date et par compte), contre le total compté.
      const initiaux = new Map();
      const initialAu = (date, compte) => {
        const k = date + '|' + compte;
        if (!initiaux.has(k)) {
          const v = KC.variationDeStock({ ...s.livre, inventaires: [{ date, compte, lignes: [], total: 0, ecritureId: (dejaLa && dejaLa.ecritureId) || '' }] }, s.annee);
          initiaux.set(k, v.ok ? v.initial : null);
        }
        return initiaux.get(k);
      };
      const phraseVariation = inv => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(inv.date)) return '';
        const ini = initialAu(inv.date, inv.compte || KC.COMPTES_IMMO.stocks);
        if (ini == null) return '';
        const ec = KC.totalInventaire(inv) - ini;
        return Math.abs(ec) < 0.0005 ? ` Les comptes portent déjà ${money(ini)} au ${inv.compte || KC.COMPTES_IMMO.stocks} : aucune variation à écrire.`
          : ` Les comptes portent ${money(ini)} au ${inv.compte || KC.COMPTES_IMMO.stocks} : variation de ${ec > 0 ? '+' : '−'}${money(Math.abs(ec))}, à écrire ensuite depuis l'onglet.`;
      };
      // Les lignes sont lues par le MOTEUR (`lignesInventaireDepuisTexte`) : c'est lui qui refuse
      // une quantité illisible (C-16), et l'écran dit ce qu'il refuse — jamais un zéro en silence.
      // La date se tape comme partout ailleurs, « 31/12/2026 », et se range en ISO.
      const lire = () => {
        const r = KC.lignesInventaireDepuisTexte($('#iv-lignes', rootModal).value || '');
        const dateTape = (($('[name=date]', rootModal) || {}).value || '').trim();
        return {
          date: K.dateTapee(dateTape, s.annee, `${s.annee}-12`) || dateTape,
          compte: (($('[name=compte]', rootModal) || {}).value || '').trim(),
          lignes: r.lignes, refus: r.refus
        };
      };
      const maj = () => {
        const inv = lire();
        const v = KC.inventaireValide(inv);
        // U-13 — le refus attend le premier geste : « un inventaire sans une seule ligne… » en
        // orange sur une fenêtre qu'on vient d'ouvrir, c'était reprocher ce qu'on n'a pas encore eu
        // le temps de faire. Le bouton éteint dit déjà pourquoi, au survol et sous le doigt.
        apercu.innerHTML = v.ok
          ? `<div class="ok-box mt">${esc(pl(inv.lignes.length, 'ligne'))} — total ${esc(money(KC.totalInventaire(inv)))}.${esc(phraseVariation(inv))}</div>`
          : !touche ? ''
            : `<div class="warn-box mt">${v.motifs.slice(0, 5).map(m => `<div>${esc(m)}</div>`).join('')}${v.motifs.length > 5 ? `<div>… et ${v.motifs.length - 5} de plus.</div>` : ''}</div>`;
        const b = $('#ok', rootModal);
        b.disabled = !v.ok || !!refusAvant; b.title = refusAvant || (v.ok ? '' : v.motifs[0]);
      };
      let touche = !!source;
      $$('input,textarea', rootModal).forEach(x => { x.oninput = () => { touche = true; maj(); }; });
      maj();
      $('#ok', rootModal).onclick = async () => {
        try {
          const inv = lire();
          const v = KC.inventaireValide(inv);
          if (!v.ok) return toast(v.motifs[0], 'error');
          // (1.390.203, CABPAIE-23) Un inventaire « au 31/12 » s'enregistrait le 30/11 sans un mot : un compte daté dans le
          // futur n'a pas encore eu lieu. On demande, on ne refuse pas (un comptable peut préparer la fin d'exercice).
          if (/^\d{4}-\d{2}-\d{2}$/.test(inv.date) && inv.date > K.today()
            && !await confirmDialog(`Cet inventaire est daté du ${fmtJour(inv.date)}, un jour qui n'est pas encore passé`,
              `Un inventaire dit ce qu'on a compté sur l'étagère : à cette date, rien n'a encore pu l'être. Tu pourras le reprendre une fois le compte fait. L'enregistrer maintenant ?`,
              'Enregistrer quand même')) return;
          delete inv.refus;
          const r = await api.saveInventaire({ dossierId: dossier.id, annee: s.annee, inventaire: inv });
          s.livre = r.livre; close(); toast('Inventaire enregistré.');
          await chargerInventaire(root, dossier);
        } catch (err) { toast(plainError(err), 'error'); }
      };
    });
  }

  // ---------------------------------------------------------------- la banque (9.5.0)
  //
  // Le rapprochement, et lui seul : le lettrage vit dans l'onglet d'à côté, avec son propre modèle
  // et ses propres tests. Confondre les deux est l'erreur de vocabulaire la plus courante de ce
  // métier, et un écran qui les mélange la rend définitive.
  // (plateforme) 1.206.0 — la Banque refaite comme la maquette (docs/maquettes/cabinet/comptabilite.html, états « Banque… ») :
  // un seul écran, deux colonnes. À gauche le relevé, rangé par ce que chaque ligne DEMANDE (proposées, à traiter, en
  // attente du client, rapprochées repliées), chaque ligne avec sa nature (une icône), sa proposition et pourquoi ; à
  // droite le livre en face de la ligne choisie (les écritures du même montant, la recherche, l'écart, un seul bouton
  // principal). ↑ ↓ changent de ligne, Espace coche, Entrée fait le geste principal, « / » cherche. En bas, l'écart du
  // relevé, toujours expliqué ou nommé. Le jugement reste celui du moteur (`candidatsDeLigne`, `ecritureProposee`,
  // `suspens`) : l'écran ne refait aucun calcul de son côté.
  // `pieces` : les factures cochées en face d'une ligne (1.208.0), une liste par ligne ; `toutes` : la ligne dont on montre
  // toutes les pièces non réglées (« Partager entre plusieurs pièces »).
  const banqueState = { importer: false, etat: '', etatJoint: null, regles: '', nouvelle: null, nouvelleVoir: false, releve: '', filtre: '', sel: '', coches: new Set(), voirFaites: false, cherche: '', choix: {}, pieces: {}, remise: {}, dette: {}, toutes: '', annonce: null, gestesReleve: null, validation: false };

  const svgBq = (d, t = 16) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const BQ_IC = {
    entre: '<path d="M17 7 7 17"/><path d="M15 17H7V9"/>',
    sort: '<path d="M7 17 17 7"/><path d="M9 7h8v8"/>',
    prlv: '<path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/>',
    chq: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h12M6 14h5M15 14h3"/>',
    carte: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h3"/>',
    frais: '<path d="M18 6 6 18"/><circle cx="7.5" cy="7.5" r="2.2"/><circle cx="16.5" cy="16.5" r="2.2"/>',
    paie: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.5M18 14c1.4.7 2.3 2.4 2.6 4.5"/>',
    esp: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>',
    doc: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h4"/>',
    attente: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    regle: '<path d="M4 6h10M4 12h7M4 18h10"/><path d="m16 15 2 2 4-4"/><circle cx="18" cy="7" r="2.5"/>',
    ok: '<path d="m5 12 5 5 9-10"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    loupe: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    stylo: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    lien: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    msg: '<path d="M4 5h16v11H9l-5 4z"/>',
    retour: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    alerte: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
    banque: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
    pdf: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>'
  };
  const NAT_DIT = { entre: 'Virement reçu', sort: 'Virement émis', prlv: 'Prélèvement', chq: 'Chèque', carte: 'Paiement par carte', frais: 'Frais de la banque', paie: 'Salaires', esp: 'Versement d\'espèces' };
  // La nature d'un mouvement se lit dans son libellé, comme le comptable la lit ; le sens (le signe) départage le reste.
  function natureBq(libelle, montant) {
    const L = String(libelle || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    if (/^VIR(EMENT)?\s+SALAIRE|SALAIRES?\b/.test(L) && Number(montant) < 0) return 'paie';
    if (/^(FRAIS|AGIOS|COM(MISSION)?S?\b|INTERETS|TVA\s+SUR)/.test(L)) return 'frais';
    if (/^VERS(EMENT)?\b|ESPECES/.test(L)) return 'esp';
    if (/\bCHQ\b|CHEQUE|REMISE/.test(L)) return 'chq';
    if (/^PRLV|PRELEVEMENT/.test(L)) return 'prlv';
    if (/^CARTE|\bCB\b|\bTPE\b/.test(L)) return 'carte';
    return Number(montant) >= 0 ? 'entre' : 'sort';
  }
  const icNature = (libelle, montant) => {
    const k = natureBq(libelle, montant);
    return `<span class="bqx ${k === 'frais' ? 'frais' : Number(montant) >= 0 ? 'in' : 'out'}" title="${esc(NAT_DIT[k])}" aria-label="${esc(NAT_DIT[k])}">${svgBq(BQ_IC[k])}</span>`;
  };
  // (1.384.5, issue 11, CABSAISIE-24) « de la Attijari » : un sigle prend l'article (« de la BIAT », « de l'UIB »), un
  // nom non (« d'Attijari bank », « de Zitouna »).
  function deBanqueBq(nom) {
    const n = String(nom || '').trim(), premier = n.split(/\s+/)[0] || '';
    const voyelle = /^[aeiouyhàâéèêîôû]/i.test(n);
    if (premier.length > 1 && premier === premier.toUpperCase() && /[A-Z]/.test(premier)) return voyelle ? `de l'${n}` : `de la ${n}`;
    return voyelle ? `d'${n}` : `de ${n}`;
  }
  // Une écriture se nomme par sa pièce, comme la maquette (« FA-0919 ») : le code du journal devant (« BQ BQ-0922 ») se
  // répète sans rien dire. Sans pièce, le journal et la date la nomment.
  const pieceBq = e => (e ? String(e.piece || '').trim() || `${e.journal || ''} du ${fmtJour(e.date || '').slice(0, 5)}`.trim() : '');
  // Qui répond pour le client : le prénom de son contact (« En attente de Sarra »), sinon « du client ».
  const contactBq = dossier => prenomCl((dossier || {}).contact);
  const deClientBq = dossier => (contactBq(dossier) ? K.de(contactBq(dossier)) : 'du client');
  const aClientBq = dossier => (contactBq(dossier) ? `à ${contactBq(dossier)}` : 'au client');
  // D'où vient un relevé, comme on le dit au comptable : « importé ce matin (Excel de la BIAT) ».
  function importeBq(R) {
    const f = String(R.fichier || '').toLowerCase();
    const fmt = /\.xlsx?$/.test(f) ? 'Excel' : /\.csv$/.test(f) ? 'CSV' : /\.ofx$/.test(f) ? 'OFX' : '';
    const de = fmt ? ` (${fmt}${R.banque ? ` ${deBanqueBq(R.banque)}` : ''})` : '';
    if (!R.importeLe) return '';
    const t = new Date(R.importeLe);
    if (Number.isNaN(t.getTime())) return '';
    const jour = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const auj = new Date(), hier = new Date(auj.getTime() - 86400000);
    const h = t.getHours();
    const quand = jour(t) === jour(auj) ? (h < 12 ? 'ce matin' : h < 18 ? 'cet après-midi' : 'ce soir')
      : jour(t) === jour(hier) ? 'hier' : `le ${fmtJour(jour(t))}`;
    return `importé ${quand}${de}`;
  }
  // Un montant signé, comme sur le relevé : + en vert ce qui entre, − ce qui sort. (1.390.197, issue 11 CABSAISIE-24) Le
  // signe colle au chiffre, comme en face et partout ailleurs (« −1 428,000 ») : l'espace le détachait du montant.
  const montantSigne = m => `<span class="bq-mt${Number(m) >= 0 ? ' in' : ''}">${Number(m) >= 0 ? '+' : '−'}${esc(montant(Math.abs(Number(m) || 0)).replace(/[\u202f\u00a0]/g, ' '))}</span>`;

  // Le mois d'un relevé, comme on le nomme : « septembre 2026 », ou « 08/09 → 07/10 » s'il chevauche deux mois.
  const moisDuReleve = R => String(R.du || '').slice(0, 7) === String(R.au || '').slice(0, 7) && R.du
    ? `${moisLong(String(R.du).slice(0, 7))} ${String(R.du).slice(0, 4)}` : `${fmtJour(R.du)} → ${fmtJour(R.au)}`;
  // (1.390.481) « à l'ATB », « à la BIAT », « à Al Baraka ». Et un relevé qui s'arrête au 5 janvier ne rapproche pas janvier : la phrase dit
  // jusqu'où (trois jours de battement : un mois finit souvent, à la banque, sur son dernier jour ouvré).
  const aLaBanque = b => { const n = String(b || '').trim(); return !n ? '' : /^(al|el)\s/i.test(n) ? ` à ${n}` : /^[aeiouyâàéèêîô]/i.test(n) ? ` à l'${n}` : ` à la ${n}`; };
  const releveFinitSonMois = R => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(R.au || '')); return !m || Number(m[3]) >= new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate() - 3; };
  const ditRapproche = R => { const mois = moisDuReleve(R);
    return `${mois.includes('→') ? `Le relevé du ${fmtJour(R.du)} au ${fmtJour(R.au)}` : cap(mois)} est rapproché${mois.includes('→') || releveFinitSonMois(R) ? '' : ` jusqu'au ${fmtJour(R.au).slice(0, 5)}`}${aLaBanque(R.banque)}`; };
  // Un exercice clos ne se rapproche plus : la liste se lit, aucun geste ne s'offre.
  const lectureSeuleLivre = () => !!(livresState.livre && livresState.livre.exercice && livresState.livre.exercice.clos);
  const joursBanque = dossier => ((dossier.banque || {}).jours != null) ? dossier.banque.jours : KC.RELEVE_JOURS;
  // (1.208.0) Les taux de retenue à la source que le cabinet a réglés (« Les règles de la banque ») : aucun par défaut, et
  // alors aucune ligne ne se lit « au net de sa retenue ».
  const tauxRetenueBq = () => (Array.isArray(S.tauxRetenue) ? S.tauxRetenue : []).map(Number).filter(t => t > 0 && t < 100);

  // Ce que chaque ligne du relevé DEMANDE. Une fonction, une table : la liste, les pastilles, le compteur de l'onglet
  // et le geste « Valider les N » la lisent ; écrits chacun de son côté, ils finiraient par ne plus dire le même chiffre.
  //   ok   : rapprochée (une écriture en face) ;
  //   att  : une question au client l'attend (posée depuis cette ligne, même compte, même montant, même mois) ;
  //   prop : une seule écriture du même montant, ou la plus probable : à confirmer d'un geste ;
  //   dec  : à traiter (plusieurs écritures égales, une règle qui propose l'écriture, ou rien en face).
  function lectureBanque(dossier, R) {
    const L = livresState.livre;
    const jours = joursBanque(dossier);
    const table = Array.isArray(S.libelles) ? S.libelles : [];
    const nom = nomDeCompte();
    const qs = (L.questions || []).filter(q => q.statut !== 'close');
    // (1.208.0) Les pièces encore ouvertes, lues une fois pour tout le relevé ; une pièce proposée à une ligne ne se propose
    // plus à une autre (deux virements du même client du même montant ne paient pas deux fois la même facture).
    const ouvertes = { 1: KC.piecesOuvertes(L, 1), [-1]: KC.piecesOuvertes(L, -1) };
    const proposees = new Map();
    // (1.299.0) Les écritures proposées en remise à une ligne ne se proposent plus à une autre (le même chèque ne fait pas
    // deux remises).
    const enRemise = new Set();
    // (1.390.394, N44) Ce que le livre doit (la déclaration, la CNSS, les salaires), lu une fois ; une dette proposée à une ligne
    // ne se propose plus à une autre.
    const dettes = KC.dettesDuLivre(L), dettesPrises = new Set();
    const taux = tauxRetenueBq();
    return R.lignes.map(l => {
      const r = l.rapprochement || {};
      if (r.ecritureId) return { l, g: 'ok', e: ecritureDuLivre(L, r.ecritureId), rang: Number(r.ligne),
        autres: KC.facesDuRapprochement(r).slice(1).map(f => ({ e: ecritureDuLivre(L, f.ecritureId), rang: Number(f.ligne), ecritureId: f.ecritureId })) };
      const q = qs.find(x => String(x.compte || '') === String(R.compte) && String(x.periode || '') === String(l.date).slice(0, 7)
        && KC.round3(Math.abs(Number(x.montant) || 0) - Math.abs(Number(l.montant) || 0)) === 0);
      // (1.390.284, essai A de novembre 2028) « Partager entre plusieurs pièces » sur une ligne dont le client a répondu (« 3 factures
      // de Corail ») : le panneau restait celui de la question, rien ne s'ouvrait. Demandé, il montre les pièces en face.
      // (1.390.397) Les salaires demandés au client sont notés payés : leur versement est au livre. La ligne s'en rapproche, au lieu
      // d'attendre encore, ou de s'écrire « d'après sa réponse » une seconde fois.
      const verses = c => !!c && /^PAIE-\d{4}-\d\d$/.test(String((ecritureDuLivre(L, c.ecritureId) || {}).piece || ''));
      if (q && !verses(KC.candidatsDeLigne(L, R.id, l.id, { jours }).meilleur)) return { l, g: 'att', q, titre: q.statut === 'repondue' ? `${contactBq(dossier) || 'Le client'} a répondu` : `Question ${aClientBq(dossier)}`,
        pq: q.statut === 'repondue' ? 'à écrire d\'après sa réponse' : `posée le ${fmtJour(KC.jourDeLInstant(q.creeLe || 0))}`, ton: 'q',
        ...(banqueState.toutes === l.id ? { jug: KC.candidatsDeLigne(L, R.id, l.id, { jours }), rep: KC.reponsesDeLigne(L, R.id, l.id, { taux, ouvertes }) } : {}) };
      const jug = KC.candidatsDeLigne(L, R.id, l.id, { jours });
      if ((jug.niveau === 'certain' || jug.niveau === 'probable') && jug.meilleur) {
        const c = jug.meilleur, e = ecritureDuLivre(L, c.ecritureId);
        return { l, g: 'prop', jug, c, titre: `${pieceBq(e)}${c.libelle ? `${pieceBq(e) ? ' · ' : ''}${c.libelle}` : ''}`, pq: pourquoiBq(l, c, jug.niveau), ton: 'sur' };
      }
      if (jug.niveau === 'a-confirmer') return { l, g: 'dec', jug, titre: `${jug.candidats.length} écritures au même montant`, pq: 'rien ne les départage : à toi de choisir', ton: 'choix' };
      // (1.299.0) Une remise de chèques : aucune écriture seule, deux à quatre qui font la ligne au millime (le client les a
      // notées une par une). Une seule combinaison se propose ; plusieurs, c'est au comptable de cocher (plus bas).
      const rem = KC.remiseDeLigne(L, R.id, l.id, { jours });
      const cleE = c => c.ecritureId + '#' + c.ligne;
      if (rem.ecritures.length && !rem.ecritures.some(c => enRemise.has(cleE(c)))) {
        rem.ecritures.forEach(c => enRemise.add(cleE(c)));
        const noms = rem.ecritures.map(c => c.piece || pieceBq(ecritureDuLivre(L, c.ecritureId))).filter(Boolean);
        return { l, g: 'prop', jug, remise: rem.ecritures, titre: `Remise de ${rem.ecritures.length} écritures`, pq: `${rem.commission ? 'les ventes par carte, moins la commission de la banque : ' : ''}leur somme fait la ligne au millime${noms.length ? ` · ${noms.join(', ')}` : ''}`, ton: 'sur' };
      }
      // (1.208.0) Rien au compte de banque : la ligne paie peut-être une facture encore ouverte (la même, au net de sa
      // retenue, ou plusieurs qui font une remise de chèques). Une réponse unique se propose, comme une écriture trouvée.
      const rep = KC.reponsesDeLigne(L, R.id, l.id, { taux, ouvertes });
      const cleP = p => p.ecritureId + '#' + p.ligne;
      // (1.390.394, N44) La ligne paie-t-elle ce que SkanFact vient de calculer ? (1.390.397) Une facture du même montant, encore
      // libre, passe avant quand le libellé la nomme (son numéro, son tiers) ; la dette passe avant quand il nomme sa période ;
      // sinon la personne choisit entre les deux. Une dette ne se réserve que sûre : douteuse, elle ne cache rien à la bonne ligne.
      const f0 = rep.proposees.length === 1 && !proposees.has(cleP(rep.proposees[0])) ? rep.proposees[0] : null;
      const f0Nommee = !!f0 && (KC.refDans(l.libelle, f0.piece) || rep.duTiers.some(p => cleP(p) === cleP(f0)));
      const dues = f0Nommee ? [] : KC.dettesDeLigne(L, l, { dettes, prises: dettesPrises }).filter(d => !f0 || d.sur || d.nommee);
      if (dues.length) {
        const facture = f0 && !(dues.length === 1 && dues[0].nommee) ? f0 : null, seule = dues.length === 1 && !facture ? dues[0] : null;
        const dt = seule && detteBq(dossier, R, { l, dettes: dues }), sure = !!seule && dt.mode === 'ecrire' && !dt.doute;
        if (sure || (seule && dt.mode !== 'ecrire')) dettesPrises.add(seule.cle);
        const client = contactBq(dossier) || 'le client';
        return { l, g: sure ? 'prop' : 'dec', jug, rep, dettes: dues, facture, ton: seule && !dt.doute ? 'sur' : 'choix',
          titre: cap([...dues.map(nomDetteBq), ...(facture ? [`${facture.piece || 'une facture'}${facture.tiers ? ` · ${facture.tiers}` : ''}`] : [])].join(' ou ')),
          pq: !seule ? 'au même montant : à toi de choisir' : dt.mode !== 'ecrire' ? { noter: 'à noter payés', valider: dt.d.autreNet ? 'leurs bulletins font un autre net' : 'leurs bulletins sont à valider', demander: `pas notés payés par ${client}`, ferme: 'à noter payés par qui fait la paie' }[dt.mode]
            : `${dt.doute ? DOUTES_BQ[dt.doute](seule) : seule.lignes.length > 1 ? seule.lignes.map(x => montant(x.montant)).join(' + ') : 'ce que le livre doit, au millime'}${dossier.manual ? '' : ` · en double si ${client} ${seule.sorte === 'salaires' ? 'les' : 'la'} note aussi`}` };
      }
      if (rep.proposees.length && !rep.proposees.some(p => proposees.has(cleP(p)))) {
        rep.proposees.forEach(p => proposees.set(cleP(p), l));
        const p0 = rep.proposees[0];
        const titre = rep.proposees.length > 1 ? `${rep.proposees.map(p => p.piece || p.tiers).join(' · ')}` : `${p0.piece || 'Une facture'}${p0.tiers ? ` · ${p0.tiers}` : ''}`;
        return { l, g: 'prop', jug, rep, fact: rep.proposees, titre, pq: rep.pourquoi, ton: 'sur' };
      }
      // (1.390.242 ; essai B, point 101) Deux factures ouvertes portent le montant et rien ne les départage (ni la
      // référence au libellé, ni le tiers) : l'écran le dit et les met en tête, cases à cocher, au lieu de « Rien ».
      const memes = rep.meme.filter(p => !proposees.has(cleP(p)));
      if (memes.length > 1) {
        return { l, g: 'dec', jug, rep, meme: memes, titre: `${memes.length} factures au même montant`, pq: 'rien ne les départage : coche celle que la ligne paie', ton: 'choix' };
      }
      // (1.390.394, N47) Quatre loyers du même bailleur, dont chacun tombe juste une fois sa retenue ôtée : la ligne disait
      // « Rien dans le livre en face » au-dessus de ces quatre factures.
      const nets = rep.net.filter(p => !proposees.has(cleP(p)));
      if (nets.length > 1) {
        const seulTiers = new Set(nets.map(p => p.tiers)).size === 1 && nets[0].tiers;
        return { l, g: 'dec', jug, rep, meme: nets, net: true, titre: `${nets.length} factures${seulTiers ? ` ${K.de(seulTiers)}` : ''} possibles : laquelle ?`, pq: 'chacune fait la ligne, sa retenue ôtée', ton: 'choix' };
      }
      // (1.390.394, N45) Un acompte : le libellé nomme UNE facture ouverte, plus grande que la ligne. Elle se montre cochée, avec
      // ce qui lui resterait ; jamais dans « Valider les proposées », un acompte se décide.
      const nommees = rep.ouvertes.filter(p => !p.avoir && !proposees.has(cleP(p)) && KC.refDans(l.libelle, p.piece) && KC.reglementPartiel([p], l.montant));
      if (nommees.length === 1) {
        const p = nommees[0];
        return { l, g: 'dec', jug, rep, fact: [p], titre: `${p.piece}${p.tiers ? ` · ${p.tiers}` : ''} en partie`, pq: `il lui resterait ${montant(KC.reglementPartiel([p], l.montant).du)}`, ton: 'sur' };
      }
      if (rem.possibles.length) {
        return { l, g: 'dec', jug, rep, remisePossibles: rem.possibles, titre: `${rem.combinaisons > 2 ? 'Plusieurs remises' : 'Deux remises'} possibles`, pq: `${pl(rem.possibles.length, 'écriture')} en jeu : coche celles du bordereau`, ton: 'choix' };
      }
      const prop = KC.ecritureProposee(l, table, { compte: R.compte, journal: 'BQ' });
      if (prop.regle) {
        const c2 = prop.lignes[1].compte;
        return { l, g: 'dec', jug, rep, prop, titre: `${c2}${nom(c2) ? ` · ${nom(c2)}` : ''}`, pq: `sa règle « ${prop.regle} »`, ton: 'regle' };
      }
      // (N47) Le fournisseur que la banque nomme a des factures ouvertes, d'un autre montant : elles se disent, au lieu de « Rien ».
      // (1.390.397) Celle du même montant est déjà proposée à une autre ligne : c'est peut-être un paiement fait deux fois.
      const deja = rep.duTiers.find(p => proposees.has(cleP(p)) && KC.round3(p.reste - Number(l.montant)) === 0);
      if (deja) return { l, g: 'dec', jug, rep, titre: `${deja.piece || 'Sa facture'}${deja.tiers ? ` · ${deja.tiers}` : ''}`, pq: `du même montant, déjà proposée à la ligne du ${fmtJour(proposees.get(cleP(deja)).date)} : payée deux fois ?`, ton: 'choix' };
      const siennes = rep.duTiers.filter(p => !p.avoir && !proposees.has(cleP(p))), leurTiers = new Set(siennes.map(p => p.tiers));
      if (siennes.length && leurTiers.size === 1 && siennes[0].tiers) {
        return { l, g: 'dec', jug, rep, titre: `${pl(siennes.length, 'facture ouverte', 'factures ouvertes')} ${K.de(siennes[0].tiers)}`, pq: siennes.length > 1 ? 'aucune de ce montant : coche celle que la ligne paie' : 'pas du même montant : coche-la si la ligne la paie', ton: 'choix' };
      }
      return { l, g: 'dec', jug, rep, titre: 'Rien dans le livre en face', pq: dossier.manual ? 'l\'écrire, ou la mettre en attente' : `l'écrire, ou demander ${aClientBq(dossier)}`, ton: 'rien' };
    });
  }
  // Pourquoi une écriture est proposée : le montant, l'écart de jours, les mots que la banque et le livre partagent.
  // (1.386.7, issue 11, CABSAISIE-29) Le pourquoi d'une ligne garde ses guillemets et sa ponctuation collés au mot.
  const typoBq = t => typoTexte(t == null ? '' : t);
  function pourquoiBq(l, c, niveau) {
    const j = Math.abs(Math.round((Date.parse(l.date + 'T00:00:00Z') - Date.parse(c.date + 'T00:00:00Z')) / 86400000));
    // Un mot partagé ne dit quelque chose que s'il n'est pas un mot de banque (« virement », « reçu », « chèque »).
    const sansAcc = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const mots = sansAcc(l.libelle).split(/[^a-z0-9]+/).filter(m => m.length >= 4 && !MOTS_BANQUE_BQ.includes(m) && sansAcc(c.libelle).includes(m));
    const ref = c.piece && KC.refDans(l.libelle, c.piece) ? `réf. ${c.piece} au libellé` : '';
    // (1.390.399) Le chèque revenu impayé : l'écriture est contre-passée, et le relevé porte aussi la ligne qui la reprend.
    return [c.annulee ? 'contre-passée, et le relevé porte aussi la ligne inverse' : niveau === 'probable' ? 'même montant, la plus probable' : 'même montant', j ? pl(j, 'jour') + ' d\'écart' : 'même jour', ref || (mots.length ? `« ${mots[0]} »` : '')].filter(Boolean).join(' · ');
  }
  const MOTS_BANQUE_BQ = ['virement', 'recu', 'recue', 'emis', 'emise', 'cheque', 'cheques', 'remise', 'prelevement', 'prlv', 'paiement', 'reglement', 'carte', 'facture', 'compte', 'versement', 'banque', 'agence', 'tunis', 'mois'];
  const GROUPES_BQ = [['prop', 'Proposées · à confirmer'], ['dec', 'À traiter'], ['att', 'En attente du client']];
  // Le titre d'un groupe, avec le prénom du contact quand on le connaît (« En attente de Sarra »).
  const titreGroupeBq = (dossier, g, titre) => (g === 'att' ? `En attente ${deClientBq(dossier)}` : titre);
  // L'écart du relevé, comme la maquette l'écrit : relevé ± ce que le livre n'a pas encore ± ce que la banque n'a pas
  // encore passé = ce que le livre devrait dire. Les lignes du livre d'AVANT le premier relevé importé ne s'expliquent
  // par aucun relevé : elles se nomment à part, dans les pistes.
  // Les lignes sans écriture comptent sur TOUS les relevés du compte jusqu'à celui-ci (le chèque d'août resté sans pièce
  // pèse encore sur le solde de septembre) ; le livre d'avant le premier relevé est porté par le solde de début de ce
  // premier relevé.
  function ecartBanque(R) {
    const L = livresState.livre;
    const sus = KC.suspens(L, R.id);
    const rels = (L.releves || []).filter(x => x.compte === R.compte && String(x.du) <= String(R.au)).sort((a, b) => String(a.du).localeCompare(String(b.du)));
    const premierR = rels[0] || R, premier = premierR.du;
    // Pas encore au livre À LA DATE du relevé : sans écriture en face, ou rapprochée d'une écriture datée après (la banque
    // paie les salaires le 30/08, le livre les écrit le 31/08 : au 30/08, le livre ne les a pas encore). `ecritLe` le dit.
    // Une remise (1.299.0) est au livre quand sa DERNIÈRE écriture l'est.
    const ecritLe = l => KC.facesDuRapprochement(l.rapprochement).map(f => String((ecritureDuLivre(L, f.ecritureId) || {}).date || '')).sort().pop() || '';
    const banqueAll = rels.flatMap(x => x.lignes.map(l => ({ ...l, releve: x, ecritLe: ecritLe(l) }))
      .filter(l => !(l.rapprochement && l.rapprochement.ecritureId) || l.ecritLe > String(R.au)));
    const livreRec = sus.livre.filter(x => x.date >= premier);
    const sB = KC.round3(banqueAll.reduce((a, x) => a + Number(x.montant), 0));
    const sLr = KC.round3(livreRec.reduce((a, x) => a + x.montant, 0));
    const attendu = KC.round3(sus.soldeFin - sB + sLr);
    const nonExplique = KC.round3(attendu - sus.soldeComptable);
    const livreAvantPremier = KC.round3(KC.lignesBancaires(L, R.compte).filter(c => c.date < premier).reduce((a, c) => a + c.montant, 0));
    const ruptures = rels.slice(1).map((x, i) => ({ avant: rels[i], apres: x })).filter(p => KC.round3(Number(p.avant.soldeFin) - Number(p.apres.soldeDebut)));
    return { sus, premierR, premier, banqueAll, livreRec, sB, sLr, attendu, nonExplique, livreAvantPremier, ruptures };
  }

  function vueBanque(dossier) {
    const s = livresState;
    const releves = (s.livre.releves || []).slice().sort((a, b) => (b.du || '').localeCompare(a.du || ''));
    if (banqueState.importer) return '<div class="bq-ecran bqi-page" id="bqi"></div>';
    if (!releves.length) return banqueVide(dossier);
    // (1.217.0) Un mois choisi au ruban montre SON relevé ; sans relevé pour ce mois, l'écran le dit (maquette « bqvide »)
    // au lieu de garder celui d'un autre mois.
    const mBq = moisSx();
    const duMois = mBq ? releves.filter(r => String(r.du || '').slice(0, 7) <= mBq && String(r.au || r.du || '').slice(0, 7) >= mBq) : releves;
    if (mBq && !duMois.length && !banqueState.etat && !banqueState.regles) return banqueVide(dossier, mBq, releves);
    const R = duMois.find(r => r.id === banqueState.releve) || releves.find(r => r.id === banqueState.releve && (banqueState.etat === r.id || banqueState.regles === r.id)) || duMois[0] || releves[0];
    if (banqueState.releve !== R.id) { banqueState.releve = R.id; banqueState.sel = ''; banqueState.coches.clear(); banqueState.choix = {}; banqueState.pieces = {}; banqueState.remise = {}; banqueState.dette = {}; }
    if (banqueState.etat === R.id) return vueEtatBq(dossier, R, ecartBanque(R), lectureSeuleLivre());
    if (banqueState.regles === R.id) return vueReglesBq(dossier, R, lectureSeuleLivre());
    const lus = lectureBanque(dossier, R);
    const n = g => lus.filter(x => x.g === g).length;
    const restent = lus.filter(x => x.g !== 'ok');
    // La ligne choisie : celle qu'on a choisie, sinon la première qui demande quelque chose, dans l'ordre des groupes.
    const ordre = GROUPES_BQ.flatMap(([g]) => lus.filter(x => x.g === g));
    // (1.343.0) Un filtre que le dernier geste a vidé se lève : après avoir écrit la seule ligne « en attente », la liste
    // disait « Aucune ligne dans cet état » au lieu de montrer ce qui reste à faire.
    if (banqueState.filtre && !lus.some(x => banqueState.filtre === 'reste' ? x.g !== 'ok' : x.g === banqueState.filtre)) banqueState.filtre = '';
    const f = banqueState.filtre;
    const voit = g => !f || f === g || (f === 'reste' && g !== 'ok');
    // (1.343.0) La ligne choisie est une ligne qu'on VOIT : filtrer sur « En attente » laissait le panneau de droite (et
    // Entrée) sur une ligne cachée par le filtre — on rapprochait une ligne qu'on ne voyait plus. Une ligne cachée cède sa
    // place à la première ligne montrée ; sans ligne montrée, on garde la sienne.
    // Quand plus rien ne reste à faire (« Revoir septembre »), revoir, c'est voir les lignes rapprochées : elles se déplient.
    const faitesOuvertes = banqueState.voirFaites || f === 'ok' || !restent.length;
    const montree = x => voit(x.g) && (x.g !== 'ok' || faitesOuvertes);
    // (1.352.0) La liste se PAGINE : un relevé de quatre cents lignes faisait 20 000 px d'un seul tenant (mesuré sur données
    // pleines). La suite montrée, dans l'ordre de l'écran : les groupes, puis les rapprochées quand elles sont dépliées.
    // Changer de page pose la ligne choisie sur la première de la page (le panneau d'en face ne montre jamais une ligne
    // qu'on ne voit pas) ; choisir une ligne — au clavier comme à la souris — amène sa page.
    const pgBq = banqueState.pg || (banqueState.pg = { page: 1, size: 50 });
    const suite = [...ordre, ...lus.filter(x => x.g === 'ok')].filter(montree);
    if (banqueState.selDePage) {
      banqueState.selDePage = false;
      pgBq.page = Math.min(Math.max(1, pgBq.page), Math.max(1, Math.ceil(suite.length / pgBq.size)));
      const x0 = suite[(pgBq.page - 1) * pgBq.size];
      if (x0) banqueState.sel = x0.l.id;
      banqueState.pgSel = banqueState.sel;
    }
    const cur = lus.find(x => x.l.id === banqueState.sel);
    if (!cur || !montree(cur)) banqueState.sel = (ordre.find(montree) || cur || ordre[0] || lus[0] || { l: {} }).l.id || '';
    const sel = lus.find(x => x.l.id === banqueState.sel);
    // Un filtre posé ou levé, les rapprochées dépliées : la suite a changé, la page de la ligne choisie se relit.
    const cleSuite = `${f}|${faitesOuvertes}`;
    if (banqueState.pgCle !== cleSuite) { banqueState.pgCle = cleSuite; banqueState.pgSel = null; }
    if (banqueState.pgSel !== banqueState.sel) {
      const i = suite.findIndex(x => x.l.id === banqueState.sel);
      if (i >= 0) pgBq.page = Math.floor(i / pgBq.size) + 1;
      banqueState.pgSel = banqueState.sel;
    }
    const pagerBq = pagerBar(suite.length, pgBq, 'mouvement');
    const dePage = new Set(paginate(suite, pgBq).map(x => x.l.id));
    const derniere = pgBq.page >= Math.max(1, Math.ceil(suite.length / pgBq.size));
    banqueState.suite = suite.map(x => x.l.id);
    const lect = lectureSeuleLivre();
    const EC = ecartBanque(R);
    const regles = (Array.isArray(S.libelles) ? S.libelles : []).filter(x => x && x.motif && x.compte).length;
    const coches = [...banqueState.coches].filter(id => lus.some(x => x.l.id === id && x.g === 'prop'));
    // (1.343.0) Une pastille à zéro ne filtre rien : éteinte, elle ne mène plus à une liste vide.
    const pastille = (c, k, t) => `<button type="button" class="bq-fc ${c}" data-bq-filtre="${c === 'tout' ? '' : c}" aria-pressed="${(c === 'tout' ? '' : c) === f}"${c !== 'tout' && !k ? ' disabled' : ''}><i></i><b>${k}</b> ${t}</button>`;
    const ligneTab = x => {
      const l = x.l, on = l.id === banqueState.sel;
      return `<tr class="bq-l${on ? ' on' : ''}" data-bq-ligne="${esc(l.id)}" data-groupe="${x.g}">
        <td class="bq-c">${x.g === 'prop' ? `<input type="checkbox" data-bq-coche="${esc(l.id)}"${banqueState.coches.has(l.id) ? ' checked' : ''} aria-label="Choisir ${esc(l.libelle)}">` : ''}</td>
        <td class="bq-d">${esc(fmtJour(l.date).slice(0, 5))}</td>
        <td><div class="bq-lb">${icNature(l.libelle, l.montant)}<div><span class="mono">${esc(l.libelle || '—')}</span>${x.g === 'ok'
          ? `<small class="bq-p">${svgBq(BQ_IC.ok, 12)} avec <b>${esc(pieceBq(x.e))}</b>${(x.autres || []).length ? ` et ${pl(x.autres.length, 'autre écriture', 'autres écritures')} (une remise)` : x.e && x.e.libelle ? ` · ${esc(x.e.libelle)}` : ''}${origineBq(x)}</small>`
          : `<small class="bq-p"><i class="bq-pt ${x.ton}"></i><b>${esc(typoBq(x.titre))}</b> · ${esc(typoBq(x.pq))}</small>`}</div></div></td>
        <td class="r">${montantSigne(l.montant)}</td>
        <td class="r bq-mc">${x.g === 'ok' && !lect ? `<button type="button" class="cp-plus bq-defaire1" data-bq-defaire="${esc(l.id)}" title="Défaire ce rapprochement : la ligne revient « À traiter », l'écriture reste">Défaire</button>` : RowMenu.bouton('LIG:' + l.id, '⋯', 'bq-menu btn-ghost')}</td></tr>`;
    };
    const carteTel = x => {
      const l = x.l;
      return `<div class="bq-k1${l.id === banqueState.sel ? ' on' : ''}" data-bq-ligne="${esc(l.id)}" data-groupe="${x.g}" role="button" tabindex="0">
        <div class="bq-k1h"><span class="bq-lb">${icNature(l.libelle, l.montant)}<span class="bq-d">${esc(fmtJour(l.date).slice(0, 5))}</span></span>${montantSigne(l.montant)}</div>
        <span class="mono">${esc(l.libelle || '—')}</span>${x.g === 'ok' ? `<small class="bq-p">${svgBq(BQ_IC.ok, 12)} avec <b>${esc(pieceBq(x.e))}</b>${(x.autres || []).length ? ` + ${x.autres.length}` : ''}</small>`
          : `<small class="bq-p"><i class="bq-pt ${x.ton}"></i><b>${esc(typoBq(x.titre))}</b> · ${esc(typoBq(x.pq))}</small>`}</div>`;
    };
    // (1.390.240) Pendant un « Valider les N », le bouton le dit (un écran redessiné en cours de route ne le rend pas cliquable).
    // (1.390.493, constat 123) Ligne par ligne, « Rapprocher et lettrer » valide l'écriture ; en lot, elle reste au brouillard. Ça ne se
    // lisait que dans l'infobulle : le mot est à côté du bouton, quand une des lignes choisies écrit un règlement.
    const ecrits = lus.filter(x => x.g === 'prop' && (!coches.length || coches.includes(x.l.id)) && !x.c && !x.remise && (x.fact || x.dettes)).length;
    const auBrouillard = ecrits ? `<small class="mu bq-br">${ecrits > 1 ? `${ecrits} règlements à écrire, au brouillard` : 'son règlement s\'écrit au brouillard'}</small>` : '';
    const valider = n('prop') && !lect ? (banqueState.validation ? `<button type="button" class="btn btn-sm" data-bq-valider disabled>Rapprochement en cours…</button>`
      // (1.390.285, essai B n° 109) Le geste RAPPROCHE : les règlements qu'il écrit attendent au brouillard, à valider dans la
      // Saisie. « Valider les 12 » faisait croire à des règlements validés (23 sont restés quinze jours au brouillard).
      : `<button type="button" class="btn btn-sm" data-bq-valider title="Les règlements qu'il écrit entrent au brouillard : tu les valides avec le mois, dans la Saisie">${svgBq(BQ_IC.ok, 14)} Rapprocher ${coches.length ? `les ${coches.length} cochées` : n('prop') > 1 ? `les ${n('prop')}` : 'la proposée'}</button>`) : '';
    const groupesTab = GROUPES_BQ.map(([g, titre]) => {
      const rs = lus.filter(x => x.g === g);
      if (!rs.length || !voit(g)) return '';
      // Le titre d'un groupe ne paraît que sur les pages qui portent de ses lignes ; son compte reste celui du groupe ENTIER.
      const ici = rs.filter(x => dePage.has(x.l.id));
      if (!ici.length) return '';
      return `<tr class="bq-g"><td colspan="5"><b>${esc(titreGroupeBq(dossier, g, titre))}</b> <span class="mu">${rs.length}</span>${g === 'prop' ? auBrouillard + valider : ''}</td></tr>${ici.map(ligneTab).join('')}`;
    }).join('');
    const faites = lus.filter(x => x.g === 'ok');
    const ouvertes = faitesOuvertes;
    const faitesIci = faites.filter(x => dePage.has(x.l.id));
    const faitesTab = faites.length && voit('ok') && (ouvertes ? faitesIci.length : derniere) ? `<tr class="bq-g bq-fait"><td colspan="5"><i class="bq-pt sur"></i><b>Rapprochées</b> <span class="mu">${faites.length}${resumeOrigines(faites)}</span>
      ${restent.length ? `<button type="button" class="cp-plus bq-voir" id="bq-voir-faites" aria-expanded="${ouvertes}">${ouvertes ? 'Replier' : 'Les voir'} ${svgBq(BQ_IC.chev, 13)}</button>` : ''}</td></tr>${ouvertes ? faitesIci.map(ligneTab).join('')
        + (lect || !derniere ? '' : `<tr class="bq-plus"><td colspan="5"><button type="button" class="cp-plus" data-bq-defaire-tous>Défaire tous les rapprochements ${esc(moisDuReleve(R).includes('→') ? 'du relevé' : 'du mois')}</button></td></tr>`) : ''}` : '';
    const cartes = GROUPES_BQ.map(([g, titre]) => {
      const rs = lus.filter(x => x.g === g);
      const ici = rs.filter(x => dePage.has(x.l.id));
      return ici.length && voit(g) ? `<div class="bq-gm"><b>${esc(titreGroupeBq(dossier, g, titre))}</b> <span class="mu">${rs.length}</span>${g === 'prop' ? auBrouillard + valider : ''}</div>${ici.map(carteTel).join('')}` : '';
    }).join('') + (faites.length && voit('ok') ? `<div class="bq-gm"><b>Rapprochées</b> <span class="mu">${faites.length}</span>${restent.length ? `<button type="button" class="cp-plus bq-voir" data-bq-voir>${faitesOuvertes ? 'Replier' : 'Les voir'}</button>` : ''}</div>${faitesOuvertes ? faitesIci.map(carteTel).join('') : ''}` : '');
    // (1.390.236, essai A du 12/07/2028) Le mois n'est rapproché que si TOUS ses relevés le sont : un relevé d'une ligne,
    // importé après celui du 10/07 resté à traiter, affichait « Juillet 2028 est rapproché — 1 mouvement sur 1 », et le
    // relevé d'avant disparaissait derrière la coche verte.
    const autresBq = duMois.filter(r => r.id !== R.id).map(r => ({ r, n: (r.lignes || []).filter(l => !(l.rapprochement && l.rapprochement.ecritureId)).length })).filter(x => x.n > 0);
    const toutFait = !restent.length && !autresBq.length && banqueState.revoir !== R.id;
    if (toutFait) {
      const att = lus.filter(x => x.g === 'att').length;
      const moisCourt = moisDuReleve(R).replace(/ \d{4}$/, '');
      const suivant = /^\d{4}-\d{2}/.test(String(R.au || '')) ? moisLong(moisSuivant(String(R.au).slice(0, 7))) : '';
      return `<div class="bq-ecran"><div class="bq-h"><div><b>Relevé ${esc(R.banque || 'de banque')} · ${esc(moisDuReleve(R))}</b><span class="mu">${pl(R.lignes.length, 'mouvement')}${importeBq(R) ? ` · ${esc(importeBq(R))}` : ''}</span></div></div>
        <div class="bq-fini2" role="status"><span class="bq-fini-ic">${svgBq(BQ_IC.ok, 22)}</span><b>${esc(ditRapproche(R))}</b>
          <p>${pl(R.lignes.length - att, 'mouvement')} sur ${R.lignes.length} ${R.lignes.length - att > 1 ? 'ont leur écriture' : 'a son écriture'}.${att ? ` ${att > 1 ? `${att} attendent` : '1 attend'} la réponse ${esc(deClientBq(dossier))}, au compte d'attente (471) : rien ne bloque, cela se réglera de sa réponse.` : ''}</p>
          <div class="cp-gestes"><button type="button" class="btn btn-primary" data-bq-etat>L'état de rapprochement (PDF)</button>${lect ? '' : `<button type="button" class="btn" id="bq-import">${releveFinitSonMois(R) ? `Importer le relevé${suivant ? ` ${/^[aeiou]/i.test(suivant) ? 'd\'' : 'de '}${esc(suivant)}` : ''}` : `Importer la suite ${/^[aeiou]/i.test(moisCourt) ? 'd\'' : 'de '}${esc(moisCourt)}`}…</button>`}<button type="button" class="btn btn-ghost" id="bq-revoir">Revoir ${esc(moisCourt)}</button></div>
          <span class="mu">Le Tableau de bord le dit : « Banque rapprochée au ${esc(fmtJour(R.au).slice(0, 5))} ».</span></div>
        ${piedBanque(R, EC)}</div>`;
    }
    return `<div class="bq-ecran"><div class="bq-h"><div><b>Relevé ${esc(R.banque || 'de banque')} · ${esc(moisDuReleve(R))}
          <label class="bq-per" title="${releves.length > 1 ? `${releves.length} relevés` : 'Le relevé'}">${esc(R.compte)}${R.banque ? ` ${esc(R.banque)}` : ''} ${svgBq(BQ_IC.chev, 13)}
            <select id="bq-releve" aria-label="Le relevé à rapprocher">${releves.map(r => `<option value="${esc(r.id)}" ${r.id === R.id ? 'selected' : ''}>${esc(r.compte)}${r.banque ? ' ' + esc(r.banque) : ''} · ${esc(moisDuReleve(r))}</option>`).join('')}</select></label></b>
          <span class="mu" title="du ${esc(fmtJour(R.du))} au ${esc(fmtJour(R.au))}${R.fichier ? ` · ${esc(R.fichier)}` : ''}">${importeBq(R) ? `${esc(importeBq(R))} · ` : ''}${pl(R.lignes.length, 'mouvement')}</span></div>
        <button type="button" class="btn btn-sm" id="bq-regles" title="Les mots retenus : une ligne qui contient le mot se voit proposer le compte">Les règles${regles ? ` · ${regles}` : ''}</button>
        ${lect ? '' : '<button type="button" class="btn btn-sm" id="bq-import">Importer un relevé…</button>'}
</div>
      <div class="bq-f" role="group" aria-label="Montrer">${pastille('tout', R.lignes.length, 'Toutes')}${pastille('ok', n('ok'), 'Rapprochées')}${pastille('prop', n('prop'), 'Proposées')}${pastille('dec', n('dec'), 'À traiter')}${pastille('att', n('att'), `En attente ${deClientBq(dossier)}`)}
        ${EC.nonExplique ? `<button type="button" class="bq-fc ko" id="bq-vers-ecart" title="Voir en bas : les pistes">${svgBq(BQ_IC.alerte, 14)} <b>${esc(montant(Math.abs(EC.nonExplique)))}</b> d'écart non expliqué</button>` : ''}
        <span class="bq-j" aria-hidden="true">${[['ok', n('ok')], ['prop', n('prop')], ['dec', n('dec')], ['att', n('att')]].map(([c, k]) => `<i class="${c}" style="flex:${k}"></i>`).join('')}</span></div>
      ${!restent.length && autresBq.length ? `<div class="bq-fini bq-autre" id="bq-autre-releve"><span class="bq-fini-ic">${svgBq(BQ_IC.alerte, 22)}</span><div><b>Ce relevé est rapproché, pas encore ${esc(moisDuReleve(R))}</b>
          <p>${autresBq.map(x => `Le relevé du ${esc(fmtJour(x.r.du))} au ${esc(fmtJour(x.r.au))} a encore ${pl(x.n, 'ligne')} sans écriture.`).join(' ')}</p></div><button type="button" class="btn btn-primary" data-bq-autre="${esc(autresBq[0].r.id)}">Traiter ${autresBq.length > 1 ? 'le premier' : 'ce relevé'}</button></div>`
      : !restent.length ? `<div class="bq-fini"><span class="bq-fini-ic">${svgBq(BQ_IC.ok, 22)}</span><div><b>${esc(ditRapproche(R))}</b>
          <p>${pl(R.lignes.length, 'mouvement')} sur ${R.lignes.length} ${R.lignes.length > 1 ? 'ont leur écriture' : 'a son écriture'}.</p></div><button type="button" class="btn btn-primary" data-bq-etat>L'état de rapprochement (PDF)</button></div>` : ''}
      ${banqueState.annonce && banqueState.annonce.sel === banqueState.sel ? `<div class="bq-toast" role="status" id="bq-annonce">${svgBq(BQ_IC.ok, 15)}<span>${(m => { const i = m.indexOf(' : '); return i > 0 ? `<b>${esc(m.slice(0, i))}</b> : ${esc(m.slice(i + 3))}` : esc(m); })(banqueState.annonce.msg)}</span>${banqueState.annonce.defaire && !lect ? '<button type="button" class="cp-plus" id="bq-annuler">Annuler</button>' : ''}</div>`
        // (1.343.0) Né au-dessus du tableau après le premier « Rapprocher », le message poussait tout de 46 px : le bouton suivant
        // descendait sous la souris. Sa place existe dès qu'une ligne reste à traiter ; au repos, elle porte le rappel des touches (qui vivait sous le tableau).
        : restent.length && !lect ? `<div class="bq-toast repos" id="bq-annonce-place"><p class="bq-aide"><kbd>↑</kbd> <kbd>↓</kbd> une ligne <span>·</span> <kbd>Espace</kbd> cocher <span>·</span> <kbd>Entrée</kbd> valider <span>·</span> <kbd>/</kbd> chercher <span>·</span> <kbd>⋯</kbd> les autres gestes</p></div>` : ''}
      <div class="bq2">
        <div class="bq-liste">
          <table class="list compact bq-t" data-sans-cartes><thead><tr><th></th><th>Date</th><th>La banque</th><th class="r">Montant</th><th></th></tr></thead><tbody>${groupesTab}${faitesTab}</tbody></table>
          <div class="bq-km">${cartes}</div>
          ${!groupesTab && !faitesTab ? '<div class="empty mini">Aucune ligne dans cet état.</div>' : ''}
          ${pagerBq}
        </div>
        ${sel ? livreEnFace(dossier, R, sel, lect) : ''}
      </div>
      ${piedBanque(R, EC)}</div>`;
  }

  // D'où viennent les rapprochées : d'office (l'automatique), à la main, et leurs écritures nées dans SkanFact.
  function resumeOrigines(faites) {
    const auto = faites.filter(x => (x.l.rapprochement || {}).par === 'auto').length;
    const sf = faites.filter(x => x.e && x.e.source === 'skanfact').length;
    // (1.384.7, issue 11, CABSAISIE-17) « 14 à la main, 1 depuis SkanFact » faisait quinze pour quatorze : l'écriture née
    // dans SkanFact est l'une des quatorze, pas une de plus. Elle se dit « dont ».
    // (1.385.6 ; 11-17) Un lot accepté d'après la proposition n'est pas « à la main » : le cabinet l'a accepté ou pointé.
    const parts = [auto ? `${auto} d'office` : '', faites.length - auto ? `${faites.length - auto} ${faites.length - auto > 1 ? 'acceptées ou pointées' : 'acceptée ou pointée'} par le cabinet` : ''].filter(Boolean);
    return parts.length ? ` · ${parts.join(', ')}${sf ? ` — dont ${sf} sur une écriture venue de SkanFact` : ''}` : '';
  }
  // (1.208.0, B6) D'où vient une rapprochée, comme la maquette : ce que son écriture paie ou porte (la paie du mois, le
  // versement de la caisse, l'encaissement ou le paiement de factures, la règle qui a proposé le compte), lu dans
  // l'écriture elle-même ; puis qui l'a posée (d'office, à la main).
  const quoiBq = x => {
    const e = x.e, l = x.l;
    if (!e) return '';
    // (1.299.0) Une remise : ce que portent TOUTES ses écritures (les trois chèques, pas le premier seul).
    const lignes = [e].concat((x.autres || []).map(f => f.e).filter(Boolean)).flatMap(y => y.lignes || []);
    const sur = c => lignes.some(z => String(z.compte || '').startsWith(c));
    const mois = String(e.date || '').slice(0, 7);
    if (e.journal === 'PAIE' || sur('421') || sur('425')) return /^\d{4}-\d{2}$/.test(mois) ? `la paie ${deMois(mois)}` : 'la paie';
    if (sur('54')) return 'versement de la caisse';
    const tiers = lignes.filter(z => /^4[01]1/.test(String(z.compte || '')));
    if (tiers.length) {
      const noms = tiers.map(z => (/(?:^|· )lettre (.+)$/.exec(String(z.libelle || '')) || [])[1] || z.tiers || '').filter(Boolean);
      const quoi = Number(l.montant) >= 0 ? 'encaissement' : 'paiement';
      return noms.length ? `${quoi} de ${noms.length > 3 ? pl(noms.length, 'facture') : noms.join(', ')}` : '';
    }
    const regle = (Array.isArray(S.libelles) ? S.libelles : []).filter(z => z && z.motif && z.compte && String(l.libelle || '').toUpperCase().includes(String(z.motif).toUpperCase()))
      .find(z => sur(String(z.compte)));
    return regle ? `règle « ${regle.motif} »` : '';
  };
  const origineBq = x => {
    const r = x.l.rapprochement || {};
    const chips = [];
    const quoi = quoiBq(x);
    if (quoi) chips.push(`<span class="bq-src quoi">${esc(quoi)}</span>`);
    if (x.e && x.e.source === 'skanfact') chips.push('<span class="bq-src sf">depuis SkanFact</span>');
    chips.push(r.par === 'auto' ? '<span class="bq-src">d\'office</span>' : '<span class="bq-src toi">à la main</span>');
    return chips.join('');
  };

  // Le livre en face de la ligne choisie. Une ligne rapprochée montre son écriture ; une autre, ce qui peut lui répondre.
  function livreEnFace(dossier, R, x, lect) {
    const L = livresState.livre;
    const l = x.l;
    const tete = `<div class="bq-lh"><b>Le livre</b><span>en face de <b class="mono">${esc(String(l.libelle || '').slice(0, 34))}</b> · ${esc(money(l.montant))}</span></div>`;
    if (x.g === 'ok' && (x.autres || []).length) {
      // (1.299.0) Une remise : la ligne répond de plusieurs écritures ; chacune s'ouvre, et la somme se relit.
      const faces = [{ e: x.e, rang: x.rang, ecritureId: x.e ? x.e.id : '' }].concat(x.autres);
      const mt = f => { const z = f.e && (f.e.lignes || [])[f.rang]; return z ? KC.round3((Number(z.debit) || 0) - (Number(z.credit) || 0)) : 0; };
      const total = KC.round3(faces.reduce((t, f) => t + mt(f), 0));
      return `<aside class="bq-livre" aria-label="Le livre en face">${tete}
        <div class="bq-ok">${svgBq(BQ_IC.ok, 15)}<span>Rapprochée avec <b>${faces.length} écritures</b> : une remise${(l.rapprochement || {}).par === 'auto' ? ', d\'office' : ''}</span></div>
        <table class="list compact bq-ec bq-rem" data-sans-cartes><thead><tr><th>Pièce</th><th>Date</th><th class="r">Montant</th><th></th></tr></thead><tbody>${faces.map(f => `<tr><td><div class="bq-lb"><div><b class="mono">${esc(pieceBq(f.e) || '—')}</b><small class="bq-p">${esc(((f.e && (f.e.lignes || [])[f.rang]) || {}).libelle || (f.e && f.e.libelle) || '')}</small></div></div></td><td>${esc(f.e ? fmtJour(f.e.date) : '')}</td><td class="r">${esc(montant(mt(f)))}</td><td class="r">${f.e ? `<button type="button" class="cp-plus" data-bq-voir-ecriture="${esc(f.e.id)}">Ouvrir</button>` : ''}</td></tr>`).join('')}</tbody></table>
        <div class="bq-som ${KC.round3(Number(l.montant) - total) ? 'ko' : 'ok'}"><span>La ligne ${esc(money(l.montant))}</span><span>${faces.length} écritures ${esc(money(total))}</span><b>${KC.round3(Number(l.montant) - total) ? `écart ${esc(money(KC.round3(Number(l.montant) - total)))}` : `${svgBq(BQ_IC.ok, 13)} écart 0`}</b></div>
        <div class="cp-gestes">${lect ? '' : '<button type="button" class="btn btn-ghost" id="bq-defaire">Défaire</button>'}</div></aside>`;
    }
    if (x.g === 'ok') {
      const e = x.e;
      return `<aside class="bq-livre" aria-label="Le livre en face">${tete}
        ${e ? `<div class="bq-ok">${svgBq(BQ_IC.ok, 15)}<span>Rapprochée avec <b>${esc(pieceBq(e))}</b> du ${esc(fmtJour(e.date))}${(l.rapprochement || {}).par === 'auto' ? ', d\'office' : ''}</span></div>
          ${tableEcriture(e.lignes || [], x.rang)}` : '<p class="bq-rien">Cette écriture n\'est plus au livre de cet exercice.</p>'}
        <div class="cp-gestes">${e ? '<button type="button" class="btn" id="bq-voir-ecriture">Voir l\'écriture</button>' : ''}${lect ? '' : '<button type="button" class="btn btn-ghost" id="bq-defaire">Défaire</button>'}</div></aside>`;
    }
    if (x.g === 'att' && banqueState.toutes !== l.id) {
      const q = x.q;
      return `<aside class="bq-livre" aria-label="Le livre en face">${tete}
        <div class="bq-q">${svgBq(BQ_IC.msg, 15)}<div><b>${esc(q.objet || `Question ${aClientBq(dossier)}`)}</b><small>${q.statut === 'repondue' && q.reponse ? `Réponse : «\u00a0${esc((t => t.length > 160 ? t.slice(0, 159).trimEnd() + '…' : t)(String(q.reponse.texte || '').trim())).replace(/(\w)-(?=\d)/g, '$1\u2011')}\u00a0»` : `posée le ${esc(fmtJour(KC.jourDeLInstant(q.creeLe || 0)))}${q.relances > 0 ? ` · relancée ${q.relances > 1 ? `${q.relances} fois` : 'une fois'}` : ''}`}</small></div></div>
        <p class="bq-rien">${q.statut === 'repondue' ? 'Sa réponse est là : écris la ligne d\'après elle, ou mets-la au compte d\'attente (471) si elle ne suffit pas.' : 'Tant qu\'il n\'a pas répondu, la ligne attend : elle ne bloque rien. Tu peux aussi la mettre au compte d\'attente (471) le temps qu\'il réponde.'}</p>
        ${lect ? '' : `<div class="cp-gestes">${q.statut === 'repondue' ? '<button type="button" class="btn btn-primary" id="bq-principal">Écrire d\'après sa réponse <kbd class="bq-k">Entrée</kbd></button>' : '<button type="button" class="btn btn-primary" id="bq-principal">Ouvrir la conversation <kbd class="bq-k">Entrée</kbd></button>'}<button type="button" class="btn" id="bq-attente">Au compte d'attente</button></div>`}</aside>`;
    }
    // Ce qui peut répondre : les écritures du même montant à ± n jours d'abord (le jugement du moteur), puis ce que la
    // recherche trouve dans le reste du compte (un montant, un mot, une pièce).
    const jug = x.jug || { candidats: [], libres: [] };
    const cle = c => c.ecritureId + '#' + c.ligne;
    const q = banqueState.cherche.trim().toLowerCase();
    const enTete = jug.candidats.slice().sort((a, b) => (x.c && cle(b) === cle(x.c)) - (x.c && cle(a) === cle(x.c)));
    const trouves = q ? jug.libres.filter(c => !enTete.some(y => cle(y) === cle(c))).filter(c => {
      const txt = `${c.libelle} ${c.piece} ${montant(Math.abs(c.montant))} ${String(Math.abs(c.montant)).replace('.', ',')}`.toLowerCase();
      return txt.includes(q);
    }).slice(0, 12) : [];
    const liste = enTete.concat(trouves);
    const choisi = banqueState.choix[l.id] != null ? banqueState.choix[l.id] : (x.c ? cle(x.c) : (enTete.length === 1 ? cle(enTete[0]) : ''));
    const cc = liste.find(c => cle(c) === choisi);
    const ecart = cc ? KC.round3(Number(l.montant) - cc.montant) : null;
    const pieces = liste.length ? `<table class="list compact bq-pc"><tbody>${liste.map(c => {
      const e = ecritureDuLivre(L, c.ecritureId);
      const on = cle(c) === choisi;
      return `<tr class="${on ? 'on' : ''}" data-bq-choix="${esc(cle(c))}"><td class="bq-c"><input type="radio" name="bq-choix" value="${esc(cle(c))}"${on ? ' checked' : ''} aria-label="${esc(c.piece || pieceBq(e))}"></td>
        <td><div class="bq-lb"><span class="bqx doc">${svgBq(BQ_IC.doc)}</span><div><span><b class="mono">${esc(c.piece || pieceBq(e) || '—')}</b> <small>du ${esc(fmtJour(c.date))}${e && e.statut === 'brouillard' ? ' · brouillard' : ''}</small></span>
          <small class="bq-p">${esc(c.libelle || '')}${enTete.some(y => cle(y) === cle(c)) ? ` · ${esc(typoBq(pourquoiBq(l, c, x.c && cle(x.c) === cle(c) ? jug.niveau : 'probable').replace(/^même montant, la (seule|plus probable)/, 'même montant')))}` : ''}</small></div></div></td>
        <td class="r">${esc(montant(c.montant))}</td></tr>`;
    }).join('')}</tbody></table>
      ${cc ? `<div class="bq-som ${ecart ? 'ko' : 'ok'}"><span>La ligne ${esc(money(l.montant))}</span><span>cochée ${esc(money(cc.montant))}</span><b>${ecart ? `écart ${esc(money(ecart))}` : `${svgBq(BQ_IC.ok, 13)} écart 0`}</b></div>`
        // L'écriture cochée, ligne à ligne (comme la maquette montre celle qui sera passée) : on rapproche en la voyant.
        + (() => { const e = ecritureDuLivre(L, cc.ecritureId); return e && (e.lignes || []).length ? tableEcriture(e.lignes, -1) : ''; })() : ''}` : '';
    const prop = x.prop;
    const sansRien = !liste.length;
    let corps = '', principal = '';
    // (1.208.0) Les factures encore ouvertes que la ligne peut payer : la proposée, celles du tiers que la banque nomme, ce
    // que la recherche trouve ; des cases à cocher (une remise paie plusieurs factures). Cochées, la somme, la retenue qui
    // explique l'écart, l'écriture qui sera passée et ce qui se lettre se lisent AVANT le geste.
    const rep = x.rep || { ouvertes: [], proposees: [], duTiers: [] };
    const cleP = p => p.ecritureId + '#' + p.ligne;
    const rg = reglementBq(R, x);
    const montrees = [];
    const ajoute = p => { if (p && !montrees.some(y => cleP(y) === cleP(p))) montrees.push(p); };
    (rg ? rg.pieces : []).forEach(ajoute);
    (x.fact || []).forEach(ajoute);
    (x.meme || []).forEach(ajoute);
    ajoute(x.facture);
    // Les autres factures du tiers nommé : trois quand une pièce est déjà cochée (l'écriture qui sera passée reste en vue),
    // six sinon ; « les voir toutes » montre le reste.
    if (sansRien || rg) (rep.duTiers || []).slice(0, rg ? 3 : 6).forEach(ajoute);
    if (q) rep.ouvertes.filter(p => `${p.piece} ${p.tiers} ${p.libelle} ${montant(Math.abs(p.reste))} ${String(Math.abs(p.reste)).replace('.', ',')}`.toLowerCase().includes(q)).forEach(ajoute);
    const toutes = banqueState.toutes === l.id;
    if (toutes) rep.ouvertes.forEach(ajoute);
    const vues = montrees.slice(0, toutes ? 40 : 12);
    const deQui = Number(l.montant) >= 0 ? 'de clients' : 'de fournisseurs';
    const voirToutes = rep.ouvertes.length > vues.length && !toutes ? '<button type="button" class="cp-plus" id="bq-toutes">les voir toutes</button>' : '';
    const ouvertesHtml = vues.length ? `<div class="bq-st"><b>Factures ${deQui} non réglées</b><span class="mu">${vues.length < rep.ouvertes.length ? `${vues.length} sur ${rep.ouvertes.length}` : rep.ouvertes.length}</span>${voirToutes}</div>
      <table class="list compact bq-pc bq-fo"><tbody>${vues.map(p => {
        const on = !!rg && rg.cles.includes(cleP(p));
        const prop1 = (x.fact || []).some(y => cleP(y) === cleP(p));
        return `<tr class="${on ? 'on' : ''}" data-bq-piece="${esc(cleP(p))}"><td class="bq-c"><input type="checkbox"${on ? ' checked' : ''} aria-label="${esc(p.piece || p.tiers || 'la facture')}"></td>
        <td><div class="bq-lb"><span class="bqx doc">${svgBq(BQ_IC.doc)}</span><div><span><b class="mono">${esc(p.piece || '—')}</b> <small>${p.avoir ? 'avoir ' : ''}du ${esc(fmtJour(p.date))}${p.statut === 'brouillard' ? ' · brouillard' : ''}${p.entiere ? '' : ' · déjà payée en partie'}</small></span>
          <small class="bq-p">${esc([p.tiers, p.compte].filter(Boolean).join(' · '))}${prop1 && rep.pourquoi ? ` · ${esc(typoBq(rep.pourquoi))}` : ''}</small></div></div></td>
        <td class="r">${p.avoir ? '−' : ''}${esc(montant(Math.abs(p.reste)))}</td></tr>`;
      }).join('')}</tbody></table>`
      : (sansRien && rep.ouvertes.length ? `<p class="bq-rien">${pl(rep.ouvertes.length, 'facture', 'factures')} ${deQui} non réglée${rep.ouvertes.length > 1 ? 's' : ''} : cherche un tiers, une pièce ou un montant, ou ${voirToutes || 'les voir toutes'}.</p>` : '');
    // (1.299.0) Une remise : plusieurs écritures du livre qui font la ligne ensemble. Proposée (une seule combinaison), à
    // cocher (deux combinaisons possibles), ou choisie à la main (« Plusieurs écritures font cette ligne ? »). Cochées, leur
    // somme et l'écart se lisent AVANT le geste.
    const rm = rg ? null : remiseBq(dossier, R, x), dt = rg || rm ? null : detteBq(dossier, R, x);
    let remiseHtml = '';
    if (rm) {
      const cleE = c => c.ecritureId + '#' + c.ligne;
      const vuesR = [];
      const ajouteR = c => { if (c && !vuesR.some(y => cleE(y) === cleE(c))) vuesR.push(c); };
      rm.faces.forEach(ajouteR); (x.remise || []).forEach(ajouteR); (x.remisePossibles || []).forEach(ajouteR);
      rm.voisines.forEach(ajouteR); trouves.forEach(ajouteR);
      const n = rm.faces.length;
      remiseHtml = `<div class="bq-st"><b>Une remise : plusieurs écritures font la ligne</b><span class="mu">${n ? pl(n, 'cochée', 'cochées') : 'aucune cochée'}</span>${lect ? '' : '<button type="button" class="cp-plus" id="bq-remise-non" title="Revenir au choix d\'une seule écriture, ou écrire la ligne">Une seule écriture</button>'}</div>
        ${x.remisePossibles && !banqueState.remise[l.id] ? `<p class="bq-rien">Plusieurs combinaisons de ces écritures font ${esc(money(l.montant))} : coche celles que la banque a remises ensemble (le bordereau de remise les nomme).</p>` : ''}
        <table class="list compact bq-pc bq-rem" data-sans-cartes><tbody>${vuesR.map(c => {
          const e = ecritureDuLivre(L, c.ecritureId), on = rm.cles.includes(cleE(c));
          return `<tr class="${on ? 'on' : ''}" data-bq-remise="${esc(cleE(c))}"><td class="bq-c"><input type="checkbox"${on ? ' checked' : ''} aria-label="${esc(c.piece || pieceBq(e) || 'l\'écriture')}"></td>
          <td><div class="bq-lb"><span class="bqx doc">${svgBq(BQ_IC.doc)}</span><div><span><b class="mono">${esc(c.piece || pieceBq(e) || '—')}</b> <small>du ${esc(fmtJour(c.date))}${e && e.statut === 'brouillard' ? ' · brouillard' : ''}</small></span>
            <small class="bq-p">${esc(c.libelle || '')}</small></div></div></td>
          <td class="r">${esc(montant(c.montant))}</td></tr>`;
        }).join('')}</tbody></table>
        ${n ? `<div class="bq-som ${rm.ecart ? 'ko' : 'ok'}"><span>La ligne ${esc(money(l.montant))}</span><span>${pl(n, 'cochée', 'cochées')} ${esc(money(rm.somme))}</span><b>${rm.ecart ? `écart ${esc(money(rm.ecart))}` : `${svgBq(BQ_IC.ok, 13)} écart 0`}</b></div>` : ''}
        ${n && rm.ecart ? `<p class="bq-rien bq-refus" id="bq-ecart-refus">${n > 1 ? `Les ${n} écritures cochées font` : 'L\'écriture cochée fait'} ${esc(money(rm.somme))}, la ligne ${esc(money(l.montant))} : coche celles que la banque a remises ensemble, ou cherche celle qui manque.</p>` : ''}`;
    }
    let reglementHtml = '';
    if (rg) {
      const n = rg.pieces.length, m = Number(l.montant);
      const nomP = p => p.piece || p.tiers || 'la facture';
      const comptes = [...new Set(rg.pieces.map(p => p.compte))].join(', ');
      const brouillard = rg.pieces.filter(p => p.statut === 'brouillard').map(nomP);
      const entamees = rg.pieces.filter(p => !p.entiere || !p.seule).map(nomP);
      const phrases = [];
      if (rg.ecart) {
        phrases.push(`<p class="bq-rien bq-refus" id="bq-ecart-refus">${n > 1 ? `Les ${n} pièces cochées font` : 'La pièce cochée fait'} ${esc(money(Math.abs(rg.somme)))}, la ligne ${esc(money(Math.abs(m)))} (écart ${esc(money(rg.ecart))}) : coche ce que la ligne paie, ou « Écrire autre chose ».${!tauxRetenueBq().length && Math.abs(rg.somme) > Math.abs(m) ? ' Une retenue à la source ? Ses taux se règlent dans « Les règles de la banque ».' : ''}</p>`);
      } else {
        if (rg.retenue) {
          const lr = rg.ec.lignes[rg.ec.lignes.length - 1];
          const t = String(rg.retenue.taux).replace('.', ',');
          const qui = rg.pieces[0].tiers;
          phrases.push(m > 0
            ? `<p class="bq-rien">${esc(qui || 'Le client')} a retenu ${esc(money(rg.retenue.montant))} (${esc(t)} %) : la retenue va au <b class="mono">${esc(lr.compte)}</b>, une créance ; son certificat est à lui demander. <b>À VÉRIFIER\u2060</b> : le taux et l'assiette.</p>`
            : `<p class="bq-rien">${esc(contactBq(dossier) || 'Le client')} a retenu ${esc(money(rg.retenue.montant))} (${esc(t)} %)${qui ? ` sur ${esc(qui)}` : ''} : la retenue va au <b class="mono">${esc(lr.compte)}</b>, à déclarer ; son certificat est à remettre. <b>À VÉRIFIER\u2060</b> : le taux et l'assiette.</p>`);
        }
        if (rg.partiel) {
          phrases.push(`<p class="bq-rien" id="bq-partiel">${esc(nomP(rg.partiel.piece))} est payée en partie : il lui reste <b class="nw">${esc(money(rg.partiel.du))}</b>. La prochaine ligne qui la paie la retrouvera.${!tauxRetenueBq().length ? ' Une retenue à la source, plutôt ? Ses taux se règlent dans « Les règles de la banque ».' : ''}</p>`);
        } else if (rg.lettrable) phrases.push(`<p class="bq-rien">${n > 1 ? `Les ${n} pièces se lettrent` : `${esc(nomP(rg.pieces[0]))} se lettre`} au ${esc(comptes)} avec ce règlement : pour cela, l'écriture est validée (une écriture validée ne se modifie plus, elle se contre-passe).</p>`);
        else if (brouillard.length) phrases.push(`<p class="bq-rien">${esc(brouillard.join(', '))} ${brouillard.length > 1 ? 'sont' : 'est'} au brouillard : l'écriture se passe au brouillard et se rapproche ; le lettrage se fera une fois tout validé.</p>`);
        else if (entamees.length) phrases.push(`<p class="bq-rien">${esc(entamees.join(', '))} ${entamees.length > 1 ? 'sont déjà payées' : 'est déjà payée'} en partie : l'écriture se passe et se rapproche ; le lettrage se fera à la main.</p>`);
      }
      reglementHtml = `<div class="bq-som ${rg.ecart ? 'ko' : 'ok'}"><span>La ligne ${esc(money(l.montant))}</span><span>${n > 1 ? `${n} cochées` : 'cochée'} ${esc(money(rg.somme))}</span><b>${rg.ecart ? `écart ${esc(money(rg.ecart))}` : rg.partiel ? `en partie · reste ${esc(montant(rg.partiel.du))}` : rg.retenue ? `${svgBq(BQ_IC.ok, 13)} net de sa retenue ${esc(montant(rg.retenue.montant))}` : `${svgBq(BQ_IC.ok, 13)} écart 0`}</b></div>`
        + (rg.ecart ? '' : `<div class="bq-st"><b>L'écriture qui sera passée</b><span class="mu">journal BQ · ${rg.lettrable ? 'validée' : 'au brouillard'}</span></div>${tableEcriture(rg.ec.lignes, -1)}`)
        + phrases.join('');
    }
    if (rg) {
      corps = (liste.length ? pieces : '') + ouvertesHtml + reglementHtml;
      principal = rg.ecart ? '' : rg.partiel ? 'Régler en partie' : rg.lettrable ? (rg.pieces.length > 1 ? `Rapprocher et lettrer les ${rg.pieces.length}` : 'Rapprocher et lettrer') : 'Écrire et rapprocher';
    } else if (rm) {
      corps = remiseHtml + ouvertesHtml;
      principal = rm.faces.length && !rm.ecart ? (rm.faces.length > 1 ? `Rapprocher les ${rm.faces.length}` : 'Rapprocher') : '';
    } else if (!sansRien) {
      // (1.206.0) Un rapprochement relie deux montants égaux : une écriture d'un autre montant (trouvée par la recherche) ne
      // se rapproche pas ; la phrase dit l'écart et le geste qui débloque.
      corps = pieces + (x.ton === 'choix' && !cc ? '<p class="bq-rien">Plusieurs écritures portent ce montant : coche la bonne. La date et le libellé ne les départagent pas.</p>' : '')
        + (cc && ecart ? `<p class="bq-rien bq-refus" id="bq-ecart-refus">Les deux montants ne sont pas égaux (écart ${esc(money(ecart))}) : une ligne du relevé se rapproche d'une écriture du même montant. Corrige l'écriture, ou « Écris autre chose » pour cette ligne.</p>` : '')
        + ouvertesHtml;
      principal = cc && !ecart ? 'Rapprocher' : '';
    } else if (dt) {
      corps = detteEnFaceBq(dossier, x, dt) + ouvertesHtml;
      principal = !dt.d ? '' : { ecrire: 'Écrire et rapprocher', noter: dt.n > 1 ? `Noter les ${dt.n} salaires payés` : 'Noter le salaire payé', valider: 'Ouvrir la Paie', demander: `Demander ${aClientBq(dossier)}`, ferme: '' }[dt.mode];
    } else if (prop) {
      const aussi = (R.lignes || []).filter(z => z.id !== l.id && !(z.rapprochement && z.rapprochement.ecritureId) && KC.ecritureProposee(z, Array.isArray(S.libelles) ? S.libelles : [], { compte: R.compte, journal: 'BQ' }).regle === prop.regle);
      corps = `<p class="bq-rien">Rien dans le livre pour cette ligne. <b>Sa règle « ${esc(prop.regle)} »</b> propose l'écriture${aussi.length ? ` ; elle sert aussi ${aussi.length > 1 ? `à ${aussi.length} autres lignes` : `à « ${esc(String(aussi[0].libelle || '').slice(0, 30))} »`} du relevé` : ''}.${regleDeTiersBq(prop) ? ` Le ${esc(prop.lignes[1].compte)} demande quel ${prop.lignes[1].compte[1] === '0' ? 'fournisseur' : 'client'} : la fenêtre le propose.` : ''}</p>${tableEcriture([...prop.lignes].sort((u, v) => (v.debit > 0) - (u.debit > 0)), -1)}${ouvertesHtml}`;
      principal = regleDeTiersBq(prop) ? 'Écrire l\'écriture…' : 'Écrire et rapprocher';
    } else if ((x.meme || []).length > 1) {
      corps = `<p class="bq-rien">${x.meme.length} factures non réglées ${x.net ? 'font ce montant une fois leur retenue à la source ôtée, et rien au libellé ne les départage' : 'portent ce montant, et ni la référence ni le tiers du libellé ne les départagent'} : coche celle que la ligne paie.</p>${ouvertesHtml}`;
      principal = '';
    } else {
      corps = `<p class="bq-rien">Rien dans le livre au même montant${q ? ` ni pour « ${esc(banqueState.cherche)} »` : ''}. L'écrire (au brouillard, rapprochée du même geste), ${dossier.manual ? `ou la mettre au compte d'attente (471) le temps de demander ${esc(aClientBq(dossier))} ce que c'est` : `ou demander ${esc(aClientBq(dossier))} ce que c'est`}.${lect ? '' : ' <button type="button" class="cp-plus" id="bq-remise-oui">Plusieurs écritures font cette ligne ?</button>'}</p>${ouvertesHtml}`;
      principal = 'Écrire l\'écriture…';
    }
    // (1.386.1 ; issue 11, CABSAISIE-21) Un dossier tenu hors SkanFact n'a pas de conversation : « ou demander à … »
    // restait sans geste. La phrase et le bouton offrent ce qui se fait ici — le compte d'attente, le temps de demander.
    return `<aside class="bq-livre" aria-label="Le livre en face">${tete}
      <label class="bq-ch">${svgBq(BQ_IC.loupe, 15)}<input type="search" id="bq-cherche" value="${esc(banqueState.cherche)}" placeholder="Chercher un montant, un tiers, une pièce…  ( / )" aria-label="Chercher dans le livre"></label>
      ${corps}
      ${lect ? '' : `<div class="cp-gestes">${principal ? `<button type="button" class="btn btn-primary" id="bq-principal">${esc(principal)} <kbd class="bq-k">Entrée</kbd></button>` : ''}
        ${sansRien && !prop && !rg && !rm && !dt ? (!dossier.manual ? `<button type="button" class="btn" id="bq-demander">Demander ${esc(aClientBq(dossier))}</button>` : '<button type="button" class="btn" id="bq-attente">Mettre en attente (471)</button>') : '<button type="button" class="btn" id="bq-autre">Écrire autre chose</button>'}</div>`}
    </aside>`;
  }
  // (1.208.0) Le règlement que la ligne choisie paierait : les factures cochées (celles qu'on a cochées, sinon la proposée),
  // leur somme, la retenue qui explique l'écart, l'écriture qui sera passée et si elle se lettre. UNE fonction pour l'écran
  // et pour Entrée : ce qu'on lit est ce qui s'écrit.
  function reglementBq(R, x) {
    const l = x.l, rep = x.rep || { ouvertes: [] };
    const cleP = p => p.ecritureId + '#' + p.ligne;
    const cles = banqueState.pieces[l.id] != null ? banqueState.pieces[l.id] : (x.fact || []).map(cleP);
    const pieces = cles.map(k => rep.ouvertes.find(p => cleP(p) === k)).filter(Boolean);
    if (!pieces.length) return null;
    const m = KC.round3(Number(l.montant) || 0);
    const somme = KC.round3(pieces.reduce((t, p) => t + p.reste, 0));
    const retenue = KC.round3(m - somme) ? KC.retenueDeReglement(pieces, m, tauxRetenueBq()) : null;
    // (1.390.394, N45) Un acompte : la ligne paie moins que la facture, et rien d'autre ne l'explique. Elle se règle en partie.
    const partiel = retenue ? null : KC.reglementPartiel(pieces, m);
    const ecart = retenue || partiel ? 0 : KC.round3(m - somme);
    const ec = KC.ecritureDeReglement(l, partiel ? partiel.pieces : pieces, { compte: R.compte, journal: 'BQ', retenue, rsSubie: compteRoleCl(livresState.livre, 'rsSubie'), rsOperee: compteRoleCl(livresState.livre, 'rsOperee') });
    // (1.390.289) Une facture rouverte par l'à-nouveau (une ligne parmi d'autres de la pièce AN) se lettre aussi : le lettrage
    // ne vise que SA ligne (`seules`).
    const lettrable = !ecart && !partiel && pieces.every(p => p.statut !== 'brouillard' && p.entiere && (p.seule || p.journal === 'AN'));
    return { cles: pieces.map(cleP), pieces, somme, retenue, partiel, ecart, ec, lettrable };
  }
  // (1.390.394, N44) La dette que la ligne choisie paierait (celle qu'on a choisie quand il y en a plusieurs), son écriture, et
  // ce que le geste fait. `mode` : écrire le paiement ; ou, pour des salaires, les NOTER payés (dans un dossier tenu, c'est
  // cette marque qui écrit leur versement : l'écrire à la main le compterait deux fois), valider d'abord leurs bulletins, ou le
  // demander au client qui tient sa paie dans SkanFact. (1.390.397) Sans la paie (son rôle, le mandat), les bulletins ne se lisent
  // pas : `ferme`, la personne lit qui peut les noter payés, au lieu d'une page qui ne s'ouvre pas. `declaration` : le mois déposé
  // que ce paiement solde en entier, promis à qui peut le noter payé ; `aNoter` : à qui ne le peut pas. `doute` : pourquoi la
  // dette ne se propose pas sûre (le moteur), ou une ouverture dont on ne voit pas les bulletins.
  function detteBq(dossier, R, x) {
    const l = x.l, liste = x.dettes || [], d = liste.length > 1 || x.facture ? liste.find(z => z.cle === banqueState.dette[l.id]) : liste[0];
    if (!liste.length) return null;
    if (!d) return { liste, d: null };
    const L = livresState.livre, ouverture = d.periode === 'ouverture', bulletins = [...(L.bulletins || []), ...(L.bulletinsDecembreAvant || [])].filter(b => (d.bulletins || []).includes(b.id));
    const paieFermee = d.sorte === 'salaires' && (!!api.paieRefusee(dossier.id) || (!dossier.manual && Array.isArray(dossier.perimetre) && !dossier.perimetre.includes('paie')));
    const tenue = bulletins.length > 0 || (paieFermee && (L.ecritures || []).some(e => (ouverture ? /^PAIE-\d{4}-\d\d$/.test(e.piece) : e.piece === `PAIE-${d.periode}`)));
    const mode = !tenue ? 'ecrire' : !dossier.manual ? 'demander' : !bulletins.length ? 'ferme' : !d.autreNet && bulletins.every(b => b.valideLe) ? 'noter' : 'valider';
    const decl = d.sorte === 'declaration' && !d.partie ? (L.declarations || []).find(z => z.periode === d.periode) : null;
    const deposeeLe = decl && decl.deposee && decl.deposee.le ? decl.deposee.le : '', duePayee = !!deposeeLe && !(decl.payee && decl.payee.le);
    const confiees = dossier.manual || !Array.isArray(dossier.perimetre) || dossier.perimetre.includes('declarations'), peutLaNoter = peutValiderCl(dossier) && confiees;
    return { liste, d, mode, n: bulletins.length, ec: KC.ecritureDeDette(l, d, { compte: R.compte, journal: 'BQ' }), deposeeLe, declaration: duePayee && peutLaNoter ? d.periode : '',
      aNoter: !duePayee || peutLaNoter ? '' : confiees ? `${cap(reviseurCl(dossier))} la notera payée : ton rôle ne le permet pas.` : `${cap(contactBq(dossier) || 'le client')} la notera payée : ses déclarations ne te sont pas confiées.`,
      doute: mode === 'ecrire' && paieFermee && ouverture ? 'ferme' : d.doute === 'bulletins' ? '' : d.doute || '', mois: ouverture ? `${Number(livresState.annee) - 1}-12` : d.periode };
  }
  const nomDetteBq = d => `${d.partie ? 'une partie de ' : ''}${d.nom}`;
  // (1.390.397) Une règle retenue vers un 401 ou un 411 dit le compte, pas le tiers : écrite d'un geste, elle ne soldait la facture
  // de personne. Elle passe par la fenêtre, qui propose le nom lu au libellé et le demande.
  const regleDeTiersBq = prop => /^4[01]1/.test(prop.lignes[1].compte);
  // Pourquoi une dette ne se propose pas sûre : en un mot sur la ligne, en une phrase avant le geste.
  const DOUTES_BQ = { date: () => 'le livre ne le doit qu\'après ce jour', paye: () => 'un autre versement du mois le paie peut-être déjà', avance: () => 'une avance en a déjà été versée',
    partie: d => `il en resterait ${montant(d.reste)}`, mois: () => 'le libellé nomme une autre période', ferme: () => 'à vérifier : sa paie ne t\'est pas ouverte' };
  const DOUTES_LONGS_BQ = { date: 'Le livre ne le doit qu\'après ce jour : la ligne paie-t-elle bien cela ?', paye: 'Un autre versement du même mois le paie peut-être déjà.',
    avance: 'Une avance en a déjà été versée : le montant entier paierait trop.', partie: '', mois: 'Le libellé nomme une autre période : la ligne paie-t-elle bien celle-ci ?',
    ferme: 'La paie de ce dossier ne t\'est pas ouverte : si elle se tient dans SkanFact, ces salaires se notent payés dans la Paie, et les écrire ici les compterait deux fois.' };
  const detteEnFaceBq = (dossier, x, dt) => {
    const l = x.l, client = contactBq(dossier) || 'le client', d = dt.d;
    const doitBq = `Le livre doit ${esc(money(Math.abs(l.montant)))}${dt.liste.length > 1 ? ` pour ${dt.liste.length} raisons` : ''}`;
    const choix = dt.liste.length > 1 || x.facture ? `<p class="bq-rien">${x.facture ? `${doitBq}, et une facture porte aussi ce montant ; le libellé ne dit pas ce que la ligne paie : choisis, ou coche la facture plus bas` : `${doitBq}, et le libellé ne dit pas laquelle : choisis`}.</p>
      <table class="list compact bq-pc"><tbody>${dt.liste.map(z => `<tr class="${d === z ? 'on' : ''}" data-bq-dette="${esc(z.cle)}"><td class="bq-c"><input type="radio" name="bq-dette"${d === z ? ' checked' : ''} aria-label="${esc(nomDetteBq(z))}"></td><td>${esc(cap(nomDetteBq(z)))}</td><td class="r">${esc(montant(Math.abs(l.montant)))}</td></tr>`).join('')}</tbody></table>` : '';
    if (!d) return choix;
    const titre = `<div class="bq-st"><b>${dt.mode === 'ecrire' ? 'L\'écriture qui sera passée' : esc(cap(d.nom))}</b><span class="mu">${dt.mode === 'ecrire' ? 'journal BQ · au brouillard' : dt.n ? pl(dt.n, 'bulletin') : ''}</span></div>`;
    const deLeurMois = d.periode === 'ouverture' ? ` ${deMois(dt.mois)} ${dt.mois.slice(0, 4)}` : '';
    const phrase = dt.mode === 'noter' ? `Ce sont ${esc(d.nom)} : ${dt.n > 1 ? `les ${dt.n} bulletins${esc(deLeurMois)} se notent payés` : `le bulletin${esc(deLeurMois)} se note payé`} le ${esc(fmtJour(l.date))}, ce qui écrit leur versement, et la ligne s'en rapproche.`
      : dt.mode === 'valider' && d.autreNet ? `Le livre doit ${esc(money(Math.abs(l.montant)))} à l'ouverture, et ${dt.n > 1 ? `les ${dt.n} bulletins${esc(deLeurMois)} pas encore notés payés font` : `le bulletin${esc(deLeurMois)} pas encore noté payé fait`} ${esc(money(d.autreNet))}. Note payés dans la Paie ceux que cette ligne paie : leur versement s'écrira. L'écrire ici le compterait deux fois.`
        : dt.mode === 'valider' ? `Ce sont ${esc(d.nom)}. ${dt.n > 1 ? 'Leurs bulletins ne sont pas encore validés : valide-les' : 'Le bulletin n\'est pas encore validé : valide-le'} dans la Paie, puis reviens, la Banque ${dt.n > 1 ? 'les' : 'le'} notera payé${dt.n > 1 ? 's' : ''}.`
          : dt.mode === 'ferme' ? `Ce sont ${esc(d.nom)}, et la paie de ce dossier ne t'est pas ouverte. Demande à qui la fait de les noter payés au ${esc(fmtJour(l.date))} : leur versement s'écrira, et la ligne se rapprochera. L'écrire ici le compterait deux fois.`
            : dt.mode === 'demander' ? `Ce sont ${esc(d.nom)}, ${esc(/^[aeiouéèêâîôû]/i.test(client) ? `qu'${client}` : `que ${client}`)} n'a pas notés payés dans SkanFact. Quand ce sera fait, leur versement arrivera au livre et la ligne se rapprochera : l'écrire ici le compterait deux fois.`
              : `${d.sorte === 'salaires' ? 'Ce sont' : 'C\'est'} ${esc(nomDetteBq(d))}${dt.deposeeLe ? `, déposée le ${esc(fmtJour(dt.deposeeLe))}` : ''}, ce que le livre doit encore${d.partie ? ` ; il en restera ${esc(money(d.reste))}` : ''}.${dt.declaration ? ' Elle sera notée payée du même geste.' : dt.aNoter ? ` ${esc(dt.aNoter)}` : ''}${dossier.manual ? '' : ` Si ${esc(client)} note aussi ce paiement dans SkanFact, il viendra en double : dis-le-lui.`}`;
    const doute = ['ecrire', 'noter'].includes(dt.mode) && dt.doute ? DOUTES_LONGS_BQ[dt.doute] : '';
    return `${choix}${titre}${dt.mode === 'ecrire' ? tableEcriture(dt.ec.lignes, -1) : ''}<p class="bq-rien" id="bq-dette-dit">${phrase}</p>${doute ? `<p class="bq-rien" id="bq-dette-doute"><b>À vérifier.</b> ${esc(doute)}</p>` : ''}`;
  };
  // (1.299.0) La remise que la ligne choisie rapprocherait : les écritures cochées (celles qu'on a cochées, sinon la
  // proposée), leur somme, l'écart. `voisines` : les écritures du même sens des vingt jours d'avant la ligne, à cocher
  // à la main. Hors du mode remise (rien de proposé, rien demandé, ou « Une seule écriture »), rien. UNE fonction pour
  // l'écran et pour Entrée : ce qu'on lit est ce qui se pose.
  function remiseBq(dossier, R, x) {
    const l = x.l, choisies = banqueState.remise[l.id];
    if (x.g === 'ok' || x.g === 'att' || choisies === false || (choisies == null && !x.remise && !x.remisePossibles)) return null;
    const cleE = c => c.ecritureId + '#' + c.ligne;
    const libres = (x.jug || { libres: [] }).libres || [];
    const cles = Array.isArray(choisies) ? choisies : (x.remise || []).map(cleE);
    const faces = cles.map(k => libres.find(c => cleE(c) === k)).filter(Boolean);
    const somme = KC.round3(faces.reduce((t, c) => t + c.montant, 0));
    const t = Date.parse(String(l.date) + 'T00:00:00Z'), jours = joursBanque(dossier);
    const avant = c => (t - Date.parse(String(c.date) + 'T00:00:00Z')) / 86400000;
    const voisines = libres.filter(c => Math.sign(c.montant) === Math.sign(Number(l.montant)) && avant(c) <= 20 && avant(c) >= -jours)
      .sort((a, b) => Math.abs(avant(a)) - Math.abs(avant(b))).slice(0, 12);
    return { cles: faces.map(cleE), faces, somme, ecart: KC.round3(Number(l.montant) - somme), voisines };
  }
  const tableEcriture = (lignes, marque) => `<table class="list compact bq-ec" data-sans-cartes><thead><tr><th>Compte</th><th>Libellé</th><th class="r">Débit</th><th class="r">Crédit</th></tr></thead><tbody>${lignes.map((z, i) =>
    `<tr class="${i === marque ? 'br-ligne' : ''}"><td class="mono">${esc(z.compte || '')}</td><td class="tronq" title="${esc(z.libelle || '')}">${esc(z.libelle || '')}</td><td class="r">${Number(z.debit) ? esc(montant(z.debit)) : ''}</td><td class="r">${Number(z.credit) ? esc(montant(z.credit)) : ''}</td></tr>`).join('')}</tbody></table>`;

  // Le pied : l'équation à gauche, le verdict à droite. Un écart que rien n'explique se dit en rouge, avec les pistes
  // que l'écran a déjà regardées (une écriture du livre au même montant sans ligne au relevé, les écritures d'avant le
  // premier relevé, le relevé qui ne suit pas le précédent).
  function piedBanque(R, EC) {
    // (1.390.385, N21) Le signe d'un terme du milieu est son opérateur ; les deux bouts (le solde du relevé, l'attendu au
    // livre) n'en ont pas devant eux et portent le leur : un découvert de 12 832,680 se lisait « 12 832,680 ».
    const t = (op, lab, v, attr = '') => `<span class="bqp-op" aria-hidden="true">${op}</span><span class="bqp-t"${attr}><small>${lab}</small><b>${esc(montant(op && op !== '=' ? Math.abs(v) : v))}</b></span>`;
    const sgn = v => (v < 0 ? '−' : '+');
    const nB = EC.banqueAll.length, nL = EC.livreRec.length;
    const dAutres = EC.banqueAll.filter(x => x.releve.id !== R.id).length;
    const dApres = EC.banqueAll.filter(x => x.ecritLe).length;
    const dont = [dAutres ? `${dAutres} d'avant` : '', dApres ? `${dApres} écrite${dApres > 1 ? 's' : ''} après le ${fmtJour(R.au).slice(0, 5)}` : ''].filter(Boolean).join(', ');
    const eq = [t('', `Relevé au ${fmtJour(R.au).slice(0, 5)}`, EC.sus.soldeFin),
      nB ? t(sgn(-EC.sB), `${pl(nB, 'ligne')} pas encore au livre${dont ? ` (dont ${dont})` : ''}`, EC.sB, ' role="button" tabindex="0" id="bq-eq-banque" title="Les montrer dans la liste"') : '',
      nL ? t(sgn(EC.sLr), `${pl(nL, 'écriture')} pas encore en banque`, EC.sLr, ' role="button" tabindex="0" id="bq-eq-livre" title="Les voir : chèques émis, virements pas encore passés"') : '',
      t('=', `Attendu au livre ${R.compte}`, EC.attendu)].join('');
    if (!EC.nonExplique) {
      return `<div class="bqp" role="status" aria-label="L'écart du relevé"><div class="bqp-eq">${eq}</div>
        <div class="bqp-v ok"><span class="bqp-i">${svgBq(BQ_IC.ok, 15)}</span><div><b>Écart expliqué au millime</b>${nB
          ? `<button type="button" class="cp-plus bqp-pdf" data-bq-etat>L'état de rapprochement (PDF)</button>` : '<small>plus rien à écrire</small>'}</div></div></div>`;
    }
    const L = livresState.livre;
    const pistes = [];
    const memeMontant = EC.sus.livre.filter(x => KC.round3(Math.abs(x.montant) - Math.abs(EC.nonExplique)) === 0);
    memeMontant.slice(0, 2).forEach(x => {
      const e = ecritureDuLivre(L, x.ecritureId);
      pistes.push(`<div class="bqp-pi"><b>Une écriture du livre fait ${esc(montant(Math.abs(EC.nonExplique)))} sans ligne au relevé</b><span>${esc(x.piece || pieceBq(e))} du ${esc(fmtJour(x.date))} · « ${esc(x.libelle || '')} » : écrite deux fois, ou au mauvais compte ?</span>${e ? `<button type="button" class="btn btn-sm" data-bq-voir-ecriture="${esc(x.ecritureId)}">Ouvrir ${esc(x.piece || pieceBq(e))}</button>` : ''}</div>`);
    });
    const d0 = KC.round3(Number(EC.premierR.soldeDebut) - EC.livreAvantPremier);
    if (d0) {
      pistes.push(`<div class="bqp-pi"><b>Le premier relevé ne part pas du solde du livre</b><span>le relevé du ${esc(fmtJour(EC.premier))} commence à ${esc(money(EC.premierR.soldeDebut))} ; le livre ${esc(R.compte)} disait ${esc(money(EC.livreAvantPremier))} la veille (${esc(money(d0))} d'écart) : le solde d'ouverture du compte, ou des relevés d'avant qui manquent.</span><button type="button" class="btn btn-sm" id="bq-reprendre-soldes" title="Le solde de départ du compte ${esc(R.compte)} se pose dans la balance d'ouverture de l'exercice">Reprendre les soldes d'ouverture…</button></div>`);
    }
    EC.ruptures.forEach(p => {
      pistes.push(`<div class="bqp-pi"><b>Un relevé ne commence pas où le précédent finit</b><span>fin du ${esc(fmtJour(p.avant.au))} : ${esc(money(p.avant.soldeFin))} · début du ${esc(fmtJour(p.apres.du))} : ${esc(money(p.apres.soldeDebut))}. Des mouvements entre les deux ne sont dans aucun relevé.</span></div>`);
    });
    if (!d0 && !EC.ruptures.length) {
      pistes.push(`<div class="bqp-pi ok">${svgBq(BQ_IC.ok, 14)}<span>Les relevés se suivent et se bouclent : chacun commence où le précédent finit, début + mouvements = la fin que la banque imprime.</span></div>`);
    }
    pistes.push(`<div class="bqp-pi"><span>Pas trouvé ? Cherche ${esc(montant(Math.abs(EC.nonExplique)))} dans les écritures du compte : une ligne oubliée, ou saisie avec une faute de frappe.</span><button type="button" class="btn btn-sm btn-ghost" id="bq-chercher-ecart">Chercher ${esc(montant(Math.abs(EC.nonExplique)))}</button></div>`);
    return `<div class="bqp ko" role="status" aria-label="L'écart du relevé" id="bq-pied"><div class="bqp-eq">${eq}</div>
      <div class="bqp-v ko"><b>Écart non expliqué : ${esc(money(Math.abs(EC.nonExplique)))}</b><small>Le livre ${esc(R.compte)} dit ${esc(money(EC.sus.soldeComptable))}, il devrait dire ${esc(money(EC.attendu))}</small></div>
      <div class="bqp-pistes">${pistes.join('')}</div></div>`;
  }

  // Aucun relevé : l'écran montre la page qu'il deviendra (grisée), et le geste qui la remplit (règle des maquettes).
  function banqueVide(dossier, mois, releves) {
    const L = livresState.livre;
    const compte = (dossier.banque || {}).compte || compteRoleCl(livresState.livre, 'banque') || compteAuPlan(livresState.livre, '532');
    const lignesAp = n => Array.from({ length: n }, (_, i) => `<div class="apx-l"><span class="apx-b"></span><span class="t"><span class="apx-b"></span><span class="apx-b"></span></span><span class="apx-b" style="width:${60 + (i * 17) % 30}%;justify-self:end"></span></div>`).join('');
    const nb = KC.lignesBancaires(L, compte).length;
    const nomBq = (dossier.banque || {}).banque || ((releves || [])[0] || {}).banque || '';
    const nomM = mois ? moisLong(mois) : '';
    // Le relevé d'avant ce mois : « août : rapproché le 12/09 », ou « importé, N lignes à traiter ».
    const avant = mois && releves ? releves.filter(r => String(r.au || r.du || '').slice(0, 7) < mois)[0] : null;
    const dit = (() => {
      if (!avant) return `aucun relevé importé${nb ? ` · ${pl(nb, 'écriture')} au livre sur ce compte` : ''}`;
      const reste = (avant.lignes || []).filter(l => !(l.rapprochement && (l.rapprochement.ecritureId || l.rapprochement.ignore))).length;
      const mA = moisLong(String(avant.au || avant.du).slice(0, 7));
      return `${mA} : ${reste ? `${pl(reste, 'ligne')} encore à rapprocher` : 'tout est rapproché'} · le relevé ${deMois(mois)} n'est pas encore là`;
    })();
    // (revue du 23/12) Le client a envoyé son relevé, en PDF ou en photo : « pas encore là » le redemandait. On dit qu'il est arrivé,
    // ce que la Banque sait lire, et on demande ce fichier-là.
    const recu = releveRecuCl(dossier.id), qui = prenomCl(dossier.contact), enPdf = recu && /pdf/.test(recu.fichier.type);
    const titre = recu ? `Le relevé ${qui && !recu.depot ? `${deQui(qui)} ` : ''}est arrivé ${enPdf ? 'en PDF' : 'en photo'}` : `Le relevé ${mois ? `${deMois(mois)} ` : ''}n'est pas encore là`;
    return `<div class="bq-ecran"><div class="bq-h"><div><b>Banque · ${esc(mois ? `${nomM} ${mois.slice(0, 4)}` : livresState.annee)}${mois ? ` <span class="bq-per">${esc(compte)}${nomBq ? ` ${esc(nomBq)}` : ''}</span>` : ''}</b><span class="mu">${mois ? esc(dit) : `compte ${esc(compte)}${nomBq ? ` · ${esc(nomBq)}` : ''} · ${esc(dit)}`}</span></div></div>
      <div class="apx"><div class="apx-f" aria-hidden="true"><div class="apx-pills">${'<span class="apx-b"></span>'.repeat(5)}</div>
        <div class="apx-2"><div class="apx-r">${lignesAp(6)}</div><div class="apx-r apx-cad"><span class="apx-b" style="width:40%"></span><span class="apx-b" style="height:30px"></span>${lignesAp(2)}<span class="apx-b apx-btn"></span></div></div></div>
        <div class="apx-c"><span class="apx-ic">${svgBq(BQ_IC.banque, 22)}</span><b id="bq-vide-t">${esc(titre)}</b>
          <p>${recu ? `La Banque lit l'Excel et le CSV, pas encore ${enPdf ? 'le PDF' : 'la photo'}. ` : ''}Importe le fichier ${esc(nomBq ? deBanqueBq(nomBq) : 'de la banque')} tel qu'elle le donne (Excel ou CSV). Chaque ligne arrive avec sa pièce en face, et pourquoi ; ce qui est sûr se confirme d'un coup.</p>
          <div class="cp-gestes">${lectureSeuleLivre() ? '' : `<button type="button" class="btn btn-primary" id="bq-import">Importer le relevé…</button>`}${!dossier.manual ? `<button type="button" class="btn" id="bq-demander-releve">${recu ? `Demander l'Excel ou le CSV ${esc(aQui(qui || 'le client'))}…` : 'Le demander au client'}</button>` : ''}</div>
          ${recu ? `<a class="apx-mini cp-plus" href="#/pieces/${encodeURIComponent(dossier.id)}">Voir « ${esc(recu.fichier.nom)} » dans Pièces reçues</a>` : ''}</div></div></div>`;
  }

  // Le geste d'une ligne, puis la ligne SUIVANTE (celle d'après dans l'ordre des groupes) : on ne revient jamais chercher
  // sa place dans la liste. `faire` rend le message ; `defaire`, s'il y a lieu, l'« Annuler » du message.
  // (1.221.0, l'épreuve d'un mois) La suivante est la prochaine ligne qui demande du travail : après elle dans l'ordre des
  // groupes, sinon en reprenant au début (une ligne « à traiter » laissée plus haut n'est jamais sautée) ; celles qui
  // attendent le client ne viennent qu'à la fin, quand il ne reste qu'elles.
  function suivanteBq(dossier, R, id) {
    const ordre = GROUPES_BQ.flatMap(([g]) => lectureBanque(dossier, R).filter(x => x.g === g)).map(x => ({ id: x.l.id, g: x.g }));
    const i = ordre.findIndex(x => x.id === id);
    if (i < 0) return banqueState.sel;
    const travail = x => x.id !== id && x.g !== 'att';
    const t = ordre.slice(i + 1).find(travail) || ordre.slice(0, i).find(travail) || ordre.find(x => x.id !== id);
    return t ? t.id : '';
  }
  // (1.390.391) Une ligne ne s'écrit qu'une fois à la fois, par son bouton, sa lettre ou son menu : le verrou du clavier se
  // rendait avant l'écriture de « A », et la même ligne partait deux fois au 471.
  const gesteBanque = (root, dossier, R, id, faire, defaire) => unSeulGeste(`banque:${id}`, () => faireGesteBanque(root, dossier, R, id, faire, defaire));
  async function faireGesteBanque(root, dossier, R, id, faire, defaire) {
    const suivante = suivanteBq(dossier, R, id);
    try {
      const msg = await faire();
      if (msg === null) return;
      banqueState.sel = suivante; banqueState.cherche = ''; delete banqueState.choix[id]; banqueState.coches.delete(id);
      // (1.207.0) Le message vit DANS la carte, au-dessus de la liste (maquette) : on le lit là où l'on travaille, avec son
      // « Annuler » ; il s'efface dès qu'on choisit une autre ligne.
      const l = (R.lignes || []).find(x => x.id === id) || {};
      banqueState.annonce = { sel: suivante, msg: `${l.libelle ? `« ${String(l.libelle).slice(0, 40)} » : ` : ''}${msg.replace(/\.$/, '')}${suivante && suivante !== id ? ' ; la ligne suivante est choisie.' : '.'}`,
        defaire: defaire ? async () => { await defaire(); banqueState.sel = id; } : null };
      drawLivres(root, dossier);
    // (1.390.397) L'écran se relit aussi après un refus : l'écriture entrée avant lui se montre en face, au lieu du même bouton vert.
    } catch (e) { toast(plainError(e), 'error'); drawLivres(root, dossier); }
  }
  // `autres` (1.299.0) : les autres écritures d'une remise ({ ecritureId, ligne }).
  const poserBq = async (dossier, R, ligneId, ecritureId, rang, autres) => {
    const plus = (autres || []).map(c => ({ ecritureId: c.ecritureId, ligne: Number(c.ligne) }));
    const x = await api.rapprocher({ dossierId: dossier.id, annee: livresState.annee, releveId: R.id, ligneId, choix: { ecritureId, ligne: Number(rang), niveau: 'certain', date: K.today(), ...(plus.length ? { autres: plus } : {}) } });
    livresState.livre = x.livre;
  };
  const defaireBq = async (dossier, R, ligneId) => {
    const x = await api.rapprocher({ dossierId: dossier.id, annee: livresState.annee, releveId: R.id, ligneId, choix: {} });
    livresState.livre = x.livre;
  };
  // « Annuler » d'une ligne écrite depuis la Banque : le rapprochement défait, puis l'écriture du brouillard retirée (elle
  // vient de naître et rien d'autre ne la tient).
  const defaireEcriteBq = async (dossier, R, ligneId, ecritureId) => {
    await defaireBq(dossier, R, ligneId);
    if (ecritureId) livresState.livre = (await api.supprimerEcriture(dossier.id, livresState.annee, ecritureId)).livre;
  };
  // (1.390.397) Écrire la ligne, puis la rapprocher : un seul chemin pour une facture, une dette, une règle, le 471. Sans réseau,
  // l'écriture est gardée sur ce poste (`gardee`), et ne se rapproche qu'une fois au serveur. Un rapprochement raté laisse
  // l'écriture au livre et le dit : refaire le geste écrivait le même paiement une seconde fois.
  async function ecrireLigneBq(dossier, R, l, ec) {
    const s = livresState, r = await api.saisir(dossier.id, s.annee, ec);
    s.livre = r.livre;
    if (r.attente) return { id: r.id, gardee: true };
    await poserEcriteBq(dossier, R, l.id, r.id, 0, 'L\'écriture est au brouillard');
    return { id: r.id };
  }
  const poserEcriteBq = async (dossier, R, ligneId, ecritureId, rang, fait) => {
    try { await poserBq(dossier, R, ligneId, ecritureId, rang); } catch (e) { throw new Error(`${fait}, mais la ligne n'est pas rapprochée (${e && e.horsLigne ? 'le réseau a manqué' : plainError(e).replace(/\.$/, '')}). Rapproche-la de cette écriture : rien n'est à écrire de nouveau.`); }
  };
  const GARDEE_BQ = 'gardée sur ce poste ; elle part au serveur au retour du réseau, puis se rapproche.';
  const defaireLigneBq = async (dossier, R, ligneId, faite) => {
    if (!faite) return;
    if (faite.gardee) livresState.livre = (await api.supprimerEcriture(dossier.id, livresState.annee, faite.id)).livre;
    else await defaireEcriteBq(dossier, R, ligneId, faite.id);
  };
  // (1.208.0) Écrire le RÈGLEMENT de factures depuis une ligne : l'écriture (la banque, chaque facture, la retenue), son
  // rapprochement, puis — quand on l'a dit avant le geste — sa validation et le lettrage de chaque compte de tiers. Un
  // lettrage refusé par le serveur ne défait rien : l'écriture reste rapprochée, et le message le dit.
  async function reglerBq(dossier, R, l, rg, lettrer) {
    const s = livresState, r = await ecrireLigneBq(dossier, R, l, rg.ec);
    const noms = rg.pieces.map(p => p.piece || p.tiers).filter(Boolean);
    const dit = noms.length > 2 ? `${noms.length} factures` : noms.join(' et ') || 'la facture';
    if (r.gardee) return { ...r, msg: `Le règlement de ${dit} est gardé sur ce poste : il part au serveur au retour du réseau, puis se rapproche.` };
    const rs = rg.retenue ? `, retenue de ${money(rg.retenue.montant)} au ${rg.ec.lignes[rg.ec.lignes.length - 1].compte}` : '';
    if (rg.partiel) return { id: r.id, msg: `${dit} : ${noms.length > 1 ? 'payées' : 'payée'} en partie, au brouillard, et rapproché ; il reste ${money(rg.partiel.du)}${noms.length > 1 ? ` sur ${rg.partiel.piece.piece || 'la dernière'}` : ''}.` };
    if (!lettrer) return { id: r.id, msg: `Règlement de ${dit} écrit au brouillard${rs}, et rapproché.` };
    try {
      s.livre = (await api.valider(dossier.id, s.annee, r.id)).livre;
      const comptes = [...new Set(rg.pieces.map(p => p.compte))];
      for (const c of comptes) {
        const ids = [...new Set(rg.pieces.filter(p => p.compte === c).map(p => p.ecritureId)), r.id];
        const seules = {};
        rg.pieces.filter(p => p.compte === c && !p.seule).forEach(p => { (seules[p.ecritureId] = seules[p.ecritureId] || []).push(p.ligne); });
        s.livre = (await api.lettrer({ dossierId: dossier.id, annee: s.annee, compte: c, ids, ...(Object.keys(seules).length ? { tiers: { seules } } : {}) })).livre;
      }
      return { id: r.id, msg: `Rapproché : ${dit} ${noms.length > 1 ? 'sont payées, lettrées' : 'est payée, lettrée'} au ${comptes.join(', ')}${rs}.` };
    } catch (e) {
      return { id: r.id, msg: `Règlement de ${dit} écrit et rapproché${rs} ; le lettrage n'a pas pu se faire (${plainError(e)}) : il se fera dans le Lettrage.` };
    }
  }
  // (1.220.0, épreuve d'un mois) Une écriture écrite depuis le relevé a une pièce : la référence de la ligne, sinon
  // « BQ-MMJJ » (le jour du relevé), comme les autres écritures de banque ; jamais « sans n° ». `aussi` : celles d'un lot
  // qui part d'un coup, pas encore au livre.
  function pieceDuReleveBq(l, piece, aussi) {
    if (piece) return piece;
    const base = `BQ-${String(l.date).slice(5, 7)}${String(l.date).slice(8, 10)}`;
    const prises = new Set((livresState.livre.ecritures || []).filter(x => x.journal === 'BQ').map(x => String(x.piece || '')).concat(aussi || []));
    let n = base, i = 2; while (prises.has(n)) n = `${base}-${i++}`;
    return n;
  }
  // (1.390.394, N44) Payer ce que le livre doit : l'écriture (un compte par dette) et son rapprochement ; la déclaration déposée
  // qu'elle solde se note payée à la date de la banque. Des salaires tenus ici se notent payés : le serveur écrit leur
  // versement, et la ligne s'en rapproche. Rend ce qui s'est fait, et de quoi le défaire ; null, la personne a renoncé.
  async function payerDetteBq(dossier, R, l, dt) {
    const s = livresState, nom = cap(nomDetteBq(dt.d));
    if (dt.mode === 'noter') {
      if (!await comptesPrets($('#view'), dossier, KC.ROLES_DU_DOSSIER.filter(r => r[3] === 'paie' || r[0] === 'banque').map(r => r[0]))) return null;
      const noter = async paidDate => { s.livre = (await api.marquerBulletins({ dossierId: dossier.id, annee: s.annee, ids: dt.d.bulletins, champs: { paidDate } })).livre; };
      await noter(l.date);
      const face = KC.candidatsDeLigne(s.livre, R.id, l.id, { jours: 366 }).candidats.find(c => c.piece === `PAIE-${dt.mois}`);
      // Un dossier a UN compte de banque pour sa paie : le relevé d'un autre compte n'a pas l'écriture en face.
      if (!face) { await noter(''); throw new Error(`Le versement des salaires s'écrit sur un autre compte que le ${R.compte} de ce relevé : rien n'a été noté. Écris la ligne, ou choisis le compte de banque du dossier.`); }
      await poserEcriteBq(dossier, R, l.id, face.ecritureId, face.ligne, 'Les salaires sont notés payés, leur versement est au livre');
      return { msg: `${nom} : ${dt.n > 1 ? `${dt.n} bulletins notés payés` : 'bulletin noté payé'} le ${fmtJour(l.date)}, et la ligne est rapprochée de leur versement.`, defaire: async () => { await defaireBq(dossier, R, l.id); await noter(''); } };
    }
    const r = await ecrireLigneBq(dossier, R, l, { ...dt.ec, piece: pieceDuReleveBq(l, dt.ec.piece) });
    if (r.gardee) return { msg: `${nom} : l'écriture est ${GARDEE_BQ}`, defaire: () => defaireLigneBq(dossier, R, l.id, r) };
    const payee = dt.declaration ? await noterDeclarationPayeeBq(dossier, dt.declaration, l.date) : '';
    return { msg: `${nom} : ${dt.d.sorte === 'salaires' ? 'payés au brouillard et rapprochés' : 'payée au brouillard et rapprochée'}${dt.d.partie ? ` ; il en reste ${money(dt.d.reste)}` : ''}${payee || (dt.aNoter ? ` ; ${dt.aNoter.replace(/\.$/, '')}` : '')}.`,
      defaire: async () => { if (payee === NOTEE_PAYEE_BQ) await noterDeclarationPayeeBq(dossier, dt.declaration, ''); await defaireLigneBq(dossier, R, l.id, r); } };
  }
  // Le pense-bête de la déclaration : refusé (elle a été annulée entre-temps), l'écriture reste, et le message le dit.
  const NOTEE_PAYEE_BQ = ' ; la déclaration est notée payée';
  async function noterDeclarationPayeeBq(dossier, periode, le) {
    try { livresState.livre = (await api.pointerDeclaration({ dossierId: dossier.id, annee: livresState.annee, periode, quoi: 'payee', valeur: le ? { le } : null })).livre; return NOTEE_PAYEE_BQ; }
    catch (e) { return ` ; la déclaration n'a pas pu se noter payée (${plainError(e)})`; }
  }
  // Écrire la ligne au brouillard d'après une contrepartie (la règle, le 471), et la rapprocher du même geste.
  async function ecrireEtRapprocher(dossier, R, l, compte, libelle) {
    const b = KC.ecritureProposee(l, Array.isArray(S.libelles) ? S.libelles : [], { compte: R.compte, journal: 'BQ' });
    const lib = libelle || b.libelle;
    const pieceBq = pieceDuReleveBq(l, b.piece);
    // (1.375.0) Une règle avec TVA propose TROIS lignes (la banque, le hors taxe, la TVA) : n'en garder que deux écrivait
    // « Débit 50 ≠ crédit 59,5 » sur une proposition pourtant équilibrée à l'écran (issue 11). Au compte de la règle, la
    // TVA part avec ; à un autre compte (le 471, « écrire autre chose »), tout le montant va à ce compte, sans TVA.
    const banqueL = { ...b.lignes[0], libelle: lib };
    const contre = b.lignes.slice(1);
    const avecTva = contre.length > 1 && contre[0].compte === compte;
    const ec = { ...b, piece: pieceBq, libelle: lib, lignes: avecTva
      ? [banqueL, { ...contre[0], libelle: lib }, ...contre.slice(1)]
      : [banqueL, { compte, libelle: lib, debit: banqueL.credit, credit: banqueL.debit }] };
    delete ec.aChoisir; delete ec.regle;
    return ecrireLigneBq(dossier, R, l, ec);
  }

  function brancherBanque(el, root, dossier) {
    const s = livresState;
    const releves = s.livre.releves || [];
    const R = releves.find(r => r.id === banqueState.releve);
    if (banqueState.importer) { const pg = $('#bqi', el); if (pg) releveFormDans(pg, root, dossier); return; }
    $$('#bq-import', el).forEach(b => { b.onclick = () => releveForm(root, dossier); });
    const dem = $('#bq-demander-releve', el);
    if (dem) dem.onclick = () => fenFichierReleve(dossier, { mois: s.mode === 'mois' ? s.mois : '', apres: async () => drawLivres(root, dossier) });
    banqueState.gestesReleve = null;
    if (!R) return;
    if (banqueState.etat === R.id) { brancherEtatBq(el, root, dossier, R); return; }
    if (banqueState.regles === R.id) { brancherReglesBq(el, root, dossier, R); return; }
    const lus = lectureBanque(dossier, R);
    const parId = new Map(lus.map(x => [x.l.id, x]));
    const sel = parId.get(banqueState.sel);
    const redessiner = () => drawLivres(root, dossier);
    // (1.352.0) La pagination du relevé : changer de page pose la ligne choisie sur la première de la page.
    bindPager(el, () => { banqueState.selDePage = true; redessiner(); }, banqueState.pg || (banqueState.pg = { page: 1, size: 50 }));
    const sur = (sel2, fn) => { const x = $(sel2, el); if (x) x.onclick = fn; };
    // (1.390.243, essai A depuis le 13/07/2028) Le bandeau portait l'id du bouton « Écrire autre chose » (#bq-autre) : tout
    // clic dedans, « Traiter ce relevé » compris, ouvrait aussi l'écriture de la ligne choisie d'un AUTRE relevé.
    $$('[data-bq-autre]', el).forEach(b => { b.onclick = () => { banqueState.releve = b.dataset.bqAutre; redessiner(); }; });
    const choixReleve = $('#bq-releve', el);
    if (choixReleve) choixReleve.onchange = () => {
      banqueState.releve = choixReleve.value;
      // Le ruban suit le relevé choisi : un mois choisi ne le cache pas (1.217.0).
      const r2 = (livresState.livre.releves || []).find(r => r.id === choixReleve.value);
      if (r2 && moisSx() && r2.au) livresState.mois = String(r2.au).slice(0, 7);
      redessiner();
    };
    $$('[data-bq-filtre]', el).forEach(b => { b.onclick = () => { const v = b.dataset.bqFiltre; banqueState.filtre = banqueState.filtre === v ? '' : v; redessiner(); }; });
    sur('#bq-vers-ecart', () => { const p = $('#bq-pied', el); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    $$('#bq-voir-faites, [data-bq-voir]', el).forEach(b => { b.onclick = () => { if (banqueState.filtre === 'ok') banqueState.filtre = ''; else banqueState.voirFaites = !banqueState.voirFaites; redessiner(); }; });
    // Choisir une ligne : le clic sur la ligne (pas sur sa case ni son menu), la carte au téléphone.
    $$('[data-bq-ligne]', el).forEach(tr => {
      tr.addEventListener('click', ev => {
        if (ev.target.closest('input,button,a,.row-menu-btn')) return;
        if (banqueState.sel === tr.dataset.bqLigne) return;
        banqueState.sel = tr.dataset.bqLigne; banqueState.cherche = '';
        redessiner();
        if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) { const p = $('.bq-livre'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      });
      tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' && tr.classList.contains('bq-k1')) { ev.preventDefault(); tr.click(); } });
    });
    $$('[data-bq-coche]', el).forEach(c => { c.onchange = () => { const id = c.dataset.bqCoche; if (c.checked) banqueState.coches.add(id); else banqueState.coches.delete(id); redessiner(); }; });
    $$('[data-bq-choix]', el).forEach(tr => { tr.onclick = () => { if (sel) { banqueState.choix[sel.l.id] = tr.dataset.bqChoix; banqueState.pieces[sel.l.id] = []; redessiner(); } }; });
    // (1.208.0) Cocher une facture en face : elle s'ajoute aux cochées (une remise en paie plusieurs) ; l'écriture du compte
    // de banque qui était choisie ne l'est plus (une ligne se rapproche d'une écriture OU paie des factures).
    $$('[data-bq-piece]', el).forEach(tr => { tr.onclick = () => {
      if (!sel) return;
      const avant = (reglementBq(R, sel) || { cles: [] }).cles;
      const k = tr.dataset.bqPiece;
      banqueState.pieces[sel.l.id] = avant.includes(k) ? avant.filter(x => x !== k) : avant.concat(k);
      banqueState.choix[sel.l.id] = '';
      redessiner();
    }; });
    sur('#bq-toutes', () => { if (sel) { banqueState.toutes = sel.l.id; redessiner(); } });
    // (1.299.0) Cocher une écriture de la remise ; entrer dans le mode remise à la main, ou en sortir.
    $$('[data-bq-remise]', el).forEach(tr => { tr.onclick = () => {
      if (!sel) return;
      const avant = (remiseBq(dossier, R, sel) || { cles: [] }).cles;
      const k = tr.dataset.bqRemise;
      banqueState.remise[sel.l.id] = avant.includes(k) ? avant.filter(x => x !== k) : avant.concat(k);
      redessiner();
    }; });
    $$('[data-bq-dette]', el).forEach(tr => { tr.onclick = () => { if (sel) { banqueState.dette[sel.l.id] = tr.dataset.bqDette; redessiner(); } }; });
    sur('#bq-remise-oui', () => { if (sel) { banqueState.remise[sel.l.id] = []; delete banqueState.choix[sel.l.id]; redessiner(); } });
    sur('#bq-remise-non', () => { if (sel) { banqueState.remise[sel.l.id] = false; redessiner(); } });
    // La recherche relit le livre à chaque frappe, sans perdre le curseur.
    const ch = $('#bq-cherche', el);
    if (ch) {
      let t = null;
      ch.oninput = () => { clearTimeout(t); t = setTimeout(() => {
        // Le choix fait parmi les résultats d'une autre recherche ne vaut plus : l'écran et la touche Entrée parlent du même.
        banqueState.cherche = ch.value; if (sel) delete banqueState.choix[sel.l.id]; const pos = ch.selectionStart; redessiner();
        const n2 = $('#bq-cherche'); if (n2) { n2.focus(); try { n2.setSelectionRange(pos, pos); } catch (_) { /* rien */ } }
      }, 160); };
      // (1.390.385) Échap annule aussi la relecture en attente : partie 160 ms plus tard, elle reprenait le curseur, et la
      // lettre d'un menu ouvert entre-temps s'écrivait dans la recherche.
      ch.onkeydown = ev => { if (ev.key === 'Escape') { clearTimeout(t); ch.blur(); if (banqueState.cherche) { banqueState.cherche = ''; if (sel) delete banqueState.choix[sel.l.id]; redessiner(); } } };
    }

    // Valider les proposées : les cochées, sinon toutes. Un seul appel, et un seul « Annuler » qui les défait toutes.
    const validerProposees = async () => {
      const coches = [...banqueState.coches].filter(id => (parId.get(id) || {}).g === 'prop');
      const choisies = (coches.length ? coches.map(id => parId.get(id)) : lus.filter(x => x.g === 'prop')).filter(Boolean);
      // (1.299.0) Une remise proposée se pose avec ses autres écritures, dans le même appel.
      const lot = choisies.filter(x => x.c || (x.remise && x.remise.length > 1));
      const choixDe = x => (x.c ? { ligneId: x.l.id, ecritureId: x.c.ecritureId, ligne: x.c.ligne }
        : { ligneId: x.l.id, ecritureId: x.remise[0].ecritureId, ligne: x.remise[0].ligne, autres: x.remise.slice(1).map(c => ({ ecritureId: c.ecritureId, ligne: c.ligne })) });
      // (1.208.0) Une proposée qui paie une facture n'a pas encore d'écriture : elle s'écrit au brouillard (jamais validée
      // en lot : le lettrage se fait ligne à ligne, ou une fois le mois validé), puis se rapproche.
      // (1.390.394, N44) Une dette (la déclaration, la CNSS) aussi ; la déclaration qu'elle solde se note payée après.
      const factures = choisies.filter(x => !x.c && !x.remise && (x.fact || x.dettes)), piecesDuLot = [];
      if (!lot.length && !factures.length) return;
      // (1.390.397) Chez un client relié, le paiement d'une déclaration ou de la CNSS vient en double s'il le note aussi : la phrase se
      // lisait en face d'une ligne, jamais avant d'en payer plusieurs d'un coup.
      const aDoubler = dossier.manual ? [] : factures.filter(x => x.dettes);
      if (aDoubler.length) {
        const client = contactBq(dossier) || 'le client';
        const ok = await confirmDialog(`Écrire ${pl(aDoubler.length, 'paiement', 'paiements')} ${deClientBq(dossier)} ?`,
          `<p>${aDoubler.map(x => esc(`${cap(nomDetteBq(x.dettes[0]))} : ${money(Math.abs(x.l.montant))}`)).join('<br>')}</p><p>Si ${esc(client)} ${aDoubler.length > 1 ? 'les note aussi payés dans SkanFact, ils viendront' : 'le note aussi payé dans SkanFact, il viendra'} en double : dis-le-lui.</p>`, 'Rapprocher');
        if (!ok) return;
      }
      // (1.390.240, essai B point 88) Un geste à la fois : le bouton dit qu'il travaille et ne se reclique pas (un second
      // clic pendant le premier écrivait le règlement d'une facture deux fois).
      if (banqueState.validation) return;
      banqueState.validation = true;
      $$('[data-bq-valider]', el).forEach(b => { b.disabled = true; b.textContent = `Rapprochement de ${pl(choisies.length, 'ligne', 'lignes')}…`; });
      let ecrites = [], gardees = [];
      const payees = [], pasNotees = new Set();
      try {
        if (lot.length) {
          const r = await api.rapprocherPlusieurs({ dossierId: dossier.id, annee: s.annee, releveId: R.id, choix: lot.map(choixDe) });
          s.livre = r.livre;
        }
        const reglements = factures.map(x => ({ x, rg: reglementBq(R, { ...x }) || detteBq(dossier, R, x) })).filter(o => o.rg && !o.rg.ecart && !o.rg.partiel)
          .map(o => {
            const piece = o.rg.d ? pieceDuReleveBq(o.x.l, o.rg.ec.piece, piecesDuLot) : o.rg.ec.piece;
            piecesDuLot.push(piece);
            return { ligneId: o.x.l.id, ec: { ...o.rg.ec, piece }, declaration: o.rg.declaration || '', aNoter: o.rg.aNoter || '', le: o.x.l.date };
          });
        if (reglements.length) {
          const r = await api.reglerPlusieurs({ dossierId: dossier.id, annee: s.annee, releveId: R.id, reglements });
          s.livre = r.livre; ecrites = r.ecrites; gardees = r.gardees;
          for (const x of reglements.filter(z => ecrites.some(e => e.ligneId === z.ligneId))) {
            const dit = x.declaration ? await noterDeclarationPayeeBq(dossier, x.declaration, x.le) : '';
            if (dit === NOTEE_PAYEE_BQ) payees.push(x.declaration);
            else if (dit || x.aNoter) pasNotees.add((dit || x.aNoter).replace(/^ ; |\.$/g, ''));
          }
        }
        banqueState.validation = false;
        banqueState.coches.clear();
        redessiner();
        const n = lot.length + ecrites.length;
        // Ce que chaque ligne a reçu, dit tel quel : l'écriture proposée, une remise et ses écritures, un règlement écrit.
        const remises = lot.filter(x => !x.c);
        const parts = [lot.length - remises.length ? `${lot.length - remises.length === n ? 'chacune' : lot.length - remises.length} avec l'écriture proposée` : '',
          remises.length ? (remises.length > 1 ? `${remises.length} remises avec leurs écritures` : `une remise avec ses ${remises[0].remise.length} écritures`) : '',
          ecrites.length ? `${pl(ecrites.length, 'règlement écrit', 'règlements écrits')} au brouillard d'après ${factures.some(x => x.dettes) ? 'ce que le livre doit' : ecrites.length > 1 ? 'leurs factures' : 'sa facture'}, à valider dans la Saisie` : '',
          payees.length ? pl(payees.length, 'déclaration notée payée', 'déclarations notées payées') : ''].filter(Boolean);
        // Ce qui n'a pas pu se rapprocher se dit : un règlement gardé sur ce poste (sans réseau), une ligne dont la somme ne
        // fait pas la facture (elle reste « proposée », à ouvrir).
        const restees = factures.length - ecrites.length - gardees.length;
        const reste = [gardees.length ? `${pl(gardees.length, 'règlement gardé', 'règlements gardés')} sur ce poste : ${gardees.length > 1 ? 'ils partent' : 'il part'} au serveur au retour du réseau, puis se rapproche${gardees.length > 1 ? 'nt' : ''}` : '',
          restees > 0 ? `${pl(restees, 'ligne reste', 'lignes restent')} à ouvrir : la somme ne fait pas la facture` : '', ...[...pasNotees].map(cap)].filter(Boolean);
        toastUndo(`${pl(n, 'ligne rapprochée', 'lignes rapprochées')}${parts.length ? ` : ${parts.join(', ')}` : ''}.${reste.length ? ` ${reste.join(' ; ')}.` : ''}`, async () => {
          try {
            for (const p of payees) await noterDeclarationPayeeBq(dossier, p, '');
            const toutes = [...lot.map(x => x.l.id), ...ecrites.map(e => e.ligneId)];
            if (toutes.length) { const r2 = await api.rapprocherPlusieurs({ dossierId: dossier.id, annee: s.annee, releveId: R.id, choix: toutes.map(ligneId => ({ ligneId })) }); s.livre = r2.livre; }
            for (const e of ecrites) livresState.livre = (await api.supprimerEcriture(dossier.id, livresState.annee, e.id)).livre;
            redessiner();
          } catch (e) { toast(plainError(e), 'error'); }
        });
      } catch (e) {
        banqueState.validation = false;
        // Les règlements déjà écrits avant le refus restent au brouillard ; le livre relu les montre.
        try { s.livre = (await api.livre(dossier.id, s.annee)).livre || s.livre; } catch { /* le livre d'avant */ }
        redessiner(); toast(plainError(e), 'error');
      }
    };
    // Le même bouton, dans le tableau au bureau et dans les cartes au téléphone.
    $$('[data-bq-valider]', el).forEach(b => { b.onclick = validerProposees; });

    // Le geste principal du livre en face : rapprocher l'écriture cochée, écrire d'après la règle, ou ouvrir l'écriture.
    const principal = async () => {
      if (!sel || lectureSeuleLivre()) return;
      const l = sel.l;
      if (sel.g === 'att' && banqueState.toutes !== sel.l.id) {
        if (sel.q.statut === 'repondue') return ecrireDepuisBanque(root, dossier, R, l);
        location.hash = `#/messages/${encodeURIComponent(dossier.id)}`;
        return;
      }
      const rg = reglementBq(R, sel);
      if (rg) {
        if (rg.ecart) { toast(`Les pièces cochées ne font pas la ligne (écart ${money(rg.ecart)}) : coche ce que la ligne paie.`, 'error'); return; }
        // (1.390.396, N43) La retenue de ce règlement va au compte de CE dossier : quand son plan ne le dit pas, on le demande.
        const roleRs = Number(l.montant) > 0 ? 'rsSubie' : 'rsOperee';
        if (rg.retenue) {
          if (!await comptesPrets(root, dossier, [roleRs])) return;
          rg.ec.lignes[rg.ec.lignes.length - 1].compte = compteRoleCl(livresState.livre, roleRs);
        }
        let fait = null;
        return gesteBanque(root, dossier, R, l.id, async () => { fait = await reglerBq(dossier, R, l, rg, rg.lettrable); return fait.msg; },
          rg.lettrable ? null : () => defaireLigneBq(dossier, R, l.id, fait));
      }
      const rm = remiseBq(dossier, R, sel);
      if (rm) {
        if (!rm.faces.length) { toast('Coche les écritures que la banque a remises ensemble.', 'error'); return; }
        if (rm.ecart) { toast(`Les écritures cochées ne font pas la ligne (écart ${money(rm.ecart)}) : coche celles de la remise.`, 'error'); return; }
        const [p0, ...plus] = rm.faces;
        return gesteBanque(root, dossier, R, l.id, async () => {
          await poserBq(dossier, R, l.id, p0.ecritureId, p0.ligne, plus);
          delete banqueState.remise[l.id];
          return plus.length ? `Rapprochée avec ${rm.faces.length} écritures (une remise).` : `Rapprochée avec ${pieceBq(ecritureDuLivre(s.livre, p0.ecritureId)) || 'l\'écriture'}.`;
        }, () => defaireBq(dossier, R, l.id));
      }
      const cle = c => c.ecritureId + '#' + c.ligne;
      const jug = sel.jug || { candidats: [], libres: [] };
      const choisi = banqueState.choix[l.id] != null ? banqueState.choix[l.id] : (sel.c ? cle(sel.c) : (jug.candidats.length === 1 ? cle(jug.candidats[0]) : ''));
      const cc = choisi ? jug.libres.find(c => cle(c) === choisi) : null;
      if (cc && KC.round3(Number(l.montant) - cc.montant) !== 0) { toast('Les deux montants ne sont pas égaux : une ligne du relevé se rapproche d\'une écriture du même montant.', 'error'); return; }
      if (cc) {
        const e = ecritureDuLivre(s.livre, cc.ecritureId);
        return gesteBanque(root, dossier, R, l.id, async () => { await poserBq(dossier, R, l.id, cc.ecritureId, cc.ligne); return `Rapprochée avec ${e ? pieceBq(e) : 'l\'écriture'}.`; },
          () => defaireBq(dossier, R, l.id));
      }
      const dt = detteBq(dossier, R, sel);
      if (dt) {
        if (!dt.d) { toast('Choisis ce que la ligne paie.', 'error'); return; }
        // (1.390.397) La Paie s'ouvre sur LE mois de ces bulletins (celui de décembre, dans son exercice), pas sur le dernier regardé.
        if (dt.mode === 'valider') {
          s.paieMois = Number(dt.mois.slice(5, 7)); s.paieMoisAnnee = dt.mois.slice(0, 4); s.paieMoisDossier = dossier.id; s.paieBul = null; s.paieVue = 'mois';
          if (dt.mois.slice(0, 4) === String(s.annee)) return allerSousOnglet(root, dossier, 'paie');
          location.hash = `#/dossier/${encodeURIComponent(dossier.id)}/comptabilite/paie/${dt.mois.slice(0, 4)}`;
          return;
        }
        if (dt.mode === 'ferme') { toast('La paie de ce dossier ne t\'est pas ouverte : demande à qui la fait de noter ces salaires payés.', 'error'); return; }
        // (1.390.397) Une question de la ligne, comme « Demander » : la ligne attend le client, la suivante est choisie. La demande de
        // pièce parlait d'un trou à combler et d'une photo, et laissait la ligne et son bouton vert où ils étaient.
        if (dt.mode === 'demander') return demanderLigneBq(root, dossier, R, l, { attendu: 'confirmation', texte: `Ta banque montre ${money(Math.abs(l.montant))} sortis le ${fmtJour(l.date)} : ce sont ${dt.d.periode === 'ouverture' ? `les salaires ${deMois(dt.mois)} ${dt.mois.slice(0, 4)}` : dt.d.nom} ? Si oui, note-les payés dans SkanFact (Personnel, Paie) : leur versement arrivera dans tes livres.` });
        let faite = null;
        return gesteBanque(root, dossier, R, l.id, async () => { faite = await payerDetteBq(dossier, R, l, dt); return faite ? faite.msg : null; }, () => faite && faite.defaire && faite.defaire());
      }
      if (sel.prop && !jug.candidats.length) {
        if (regleDeTiersBq(sel.prop)) return ecrireDepuisBanque(root, dossier, R, l);
        const compte = sel.prop.lignes[1].compte;
        let ecrite = null;
        return gesteBanque(root, dossier, R, l.id, async () => { ecrite = await ecrireEtRapprocher(dossier, R, l, compte); return `Écrite au brouillard (${compte}, d'après la règle « ${sel.prop.regle} »)${ecrite.gardee ? `, ${GARDEE_BQ}` : ' et rapprochée.'}`; },
          () => defaireLigneBq(dossier, R, l.id, ecrite));
      }
      return ecrireDepuisBanque(root, dossier, R, l);
    };
    sur('#bq-principal', principal);
    sur('#bq-autre', () => { if (sel) ecrireDepuisBanque(root, dossier, R, sel.l); });
    sur('#bq-demander', () => { if (sel) demanderLigneBq(root, dossier, R, sel.l); });
    sur('#bq-attente', () => { if (sel) mettreEnAttenteBq(root, dossier, R, sel.l); });
    sur('#bq-voir-ecriture', () => { if (sel && sel.e) ecritureDialog(sel.e, sel.rang); });
    sur('#bq-defaire', () => {
      if (!sel || !sel.e) return;
      const e = sel.e, rang = sel.rang, l = sel.l, autres = (sel.autres || []).map(f => ({ ecritureId: f.ecritureId, ligne: f.rang }));
      gesteBanque(root, dossier, R, l.id, async () => { await defaireBq(dossier, R, l.id); return autres.length ? 'Rapprochement défait : la ligne revient à traiter, les écritures de la remise restent au livre.' : 'Rapprochement défait : la ligne revient à traiter, l\'écriture reste au livre.'; },
        () => poserBq(dossier, R, l.id, e.id, rang, autres));
    });
    $$('[data-bq-voir-ecriture]', el).forEach(b => { b.onclick = () => { const e = ecritureDuLivre(s.livre, b.dataset.bqVoirEcriture); if (e) ecritureDialog(e, -1); }; });
    // Les termes de l'équation s'ouvrent : les lignes du relevé sans écriture se montrent dans la liste ; les écritures
    // pas encore passées en banque (chèques émis, virements en route) se listent.
    const eqB = $('#bq-eq-banque', el);
    if (eqB) { eqB.onclick = () => { banqueState.filtre = 'reste'; redessiner(); }; eqB.onkeydown = ev => { if (ev.key === 'Enter') eqB.click(); }; }
    const eqL = $('#bq-eq-livre', el);
    if (eqL) { eqL.onclick = () => suspensLivreDialog(R); eqL.onkeydown = ev => { if (ev.key === 'Enter') eqL.click(); }; }
    $$('[data-bq-etat]', el).forEach(b => { b.onclick = () => ouvrirEtatBq(root, dossier, R); });
    sur('#bq-chercher-ecart', () => {
      const EC = ecartBanque(R);
      banqueState.cherche = montant(Math.abs(EC.nonExplique)).replace(/ /g, ' ');
      redessiner();
      const n2 = $('#bq-cherche'); if (n2) { n2.scrollIntoView({ behavior: 'smooth', block: 'center' }); n2.focus(); }
    });
    sur('#bq-reprendre-soldes', () => repriseForm(root, dossier));
    sur('#bq-regles', () => ouvrirReglesBq(root, dossier, R));
    sur('#bq-revoir', () => { banqueState.revoir = R.id; redessiner(); });
    sur('#bq-annuler', async () => {
      const a = banqueState.annonce; banqueState.annonce = null;
      if (!a || !a.defaire) return redessiner();
      try { await a.defaire(); } catch (e) { toast(plainError(e), 'error'); }
      redessiner();
    });

    // Le clavier : ↑ ↓ une ligne, Espace coche, Entrée le geste principal, « / » la recherche. Un seul écouteur, qui se
    // retire de lui-même quand l'écran Banque n'est plus là.
    if (window.__bqClavier) document.removeEventListener('keydown', window.__bqClavier);
    window.__bqClavier = ev => {
      if (!document.body.contains(el) || !$('.bq2', el)) { document.removeEventListener('keydown', window.__bqClavier); window.__bqClavier = null; return; }
      const m = $('#modal-root');
      if (m && m.children.length) return;
      const t = ev.target;
      const dansChamp = t && (t.tagName === 'INPUT' && t.type !== 'checkbox' && t.type !== 'radio' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (ev.key === '/' && !dansChamp) { ev.preventDefault(); const c = $('#bq-cherche', el); if (c) c.focus(); return; }
      if (dansChamp || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (t && t.closest && t.closest('.row-menu, [role=menu]')) return;
      // (1.352.0) La suite ENTIÈRE, pas la seule page : ↓ sur la dernière ligne d'une page passe à la suivante.
      const visibles = (banqueState.suite && banqueState.suite.length) ? banqueState.suite : $$('.bq-t [data-bq-ligne]', el).map(x => x.dataset.bqLigne);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        if (!visibles.length) return;
        ev.preventDefault();
        const i = visibles.indexOf(banqueState.sel);
        const j = ev.key === 'ArrowDown' ? Math.min(visibles.length - 1, i + 1) : Math.max(0, i - 1);
        if (visibles[j] && visibles[j] !== banqueState.sel) {
          banqueState.sel = visibles[j]; banqueState.cherche = ''; redessiner();
          const tr = $(`.bq-t [data-bq-ligne="${CSS.escape(visibles[j])}"]`);
          if (tr) tr.scrollIntoView({ block: 'nearest' });
        }
      } else if (ev.key === ' ' && sel && sel.g === 'prop' && !(t && t.closest && t.closest('button,a'))) {
        ev.preventDefault();
        if (banqueState.coches.has(sel.l.id)) banqueState.coches.delete(sel.l.id); else banqueState.coches.add(sel.l.id);
        redessiner();
      } else if (ev.key === 'Enter' && !(t && t.closest && t.closest('button,a'))) {
        const b = $('#bq-principal', el);
        if (b) { ev.preventDefault(); b.click(); }
      } else if (/^[epadr]$/i.test(ev.key) && sel && sel.g !== 'ok' && !lectureSeuleLivre()) {
        // Les lettres du menu ⋯ (maquette) : E écrire, P une autre pièce, A au 471, D demander, R une règle.
        const g = gestesLigneBq(sel).find(a => a.note === ev.key.toUpperCase() && !a.off);
        if (g) { ev.preventDefault(); void unSeulGeste('banque', async () => g.run()); }
      }
    };
    document.addEventListener('keydown', window.__bqClavier);

    // Le menu ⋯ d'une ligne, comme la maquette : chaque geste avec ce qu'il fait et sa lettre au clavier ; ce qui ne se fait
    // pas encore, grisé, dit pourquoi au clic (jamais un bouton qui ne répond rien).
    const gestesLigneBq = x => {
      const l = x.l;
      const motif = KC.motifDeLibelle(l.libelle);
      const regle = (Array.isArray(S.libelles) ? S.libelles : []).find(r => r && r.motif && motif && String(r.motif).toUpperCase() === String(motif).toUpperCase());
      const peutDemander = !dossier.manual && x.g !== 'att';
      const n = (x.jug && x.jug.candidats ? x.jug.candidats.length : 0);
      return [
        { icon: 'nouveau', cle: 'ecrire-manquante', label: 'Écrire autre chose…', hint: 'une écriture à la main, au journal BQ, rapprochée du même geste', note: 'E', run: () => ecrireDepuisBanque(root, dossier, R, l) },
        { icon: 'loupe', cle: 'choisir-en-face', label: 'Choisir une autre pièce en face', hint: n > 1 ? `${n} écritures au même montant, et tout le compte` : 'toutes les écritures du compte, la bonne se pointe à la main', note: 'P', run: () => choisirEcritureForm(root, dossier, R, l) },
        { icon: 'copier', label: 'Partager entre plusieurs pièces', hint: 'toutes les factures non réglées en face : coche celles que la ligne paie (une remise de chèques)', run: () => { banqueState.sel = l.id; banqueState.toutes = l.id; banqueState.choix[l.id] = ''; redessiner(); } },
        { sep: true },
        { icon: 'horloge', label: 'Mettre au compte d\'attente (471)', hint: 'le mois se termine, la ligne reste à régler', note: 'A', run: () => mettreEnAttenteBq(root, dossier, R, l) },
        peutDemander ? { icon: 'message', label: `Demander ${aClientBq(dossier)} ce que c'est`, hint: 'dans votre conversation, la ligne du relevé citée', note: 'D', run: () => demanderLigneBq(root, dossier, R, l) } : null,
        { icon: 'texte', label: 'Retenir une règle d\'après cette ligne', hint: regle ? `« ${regle.motif} » en a déjà une (${regle.compte}) : la revoir` : motif ? `le compte se proposera aux lignes qui contiennent « ${motif} »` : 'son libellé est trop courant pour une règle', note: 'R', off: !regle && !motif, run: () => (regle ? ouvrirReglesBq(root, dossier, R) : motif ? ouvrirReglesBq(root, dossier, R, { motif, depuis: l.libelle, sens: Number(l.montant) < 0 ? 'debit' : 'credit' }) : toast('Ce libellé est trop courant pour une règle : elle proposerait le compte à trop de lignes.')) },
        { sep: true },
        { icon: 'annuler', label: 'Défaire le rapprochement', hint: 'rien à défaire : la ligne n\'est pas encore rapprochée', off: true, run: () => toast('Rien à défaire : la ligne n\'est pas encore rapprochée.') }
      ].filter(Boolean);
    };

    // Défaire tous les rapprochements d'un relevé (le pied des rapprochées ouvertes, et le menu ⋯ du relevé).
    const defaireTous = async rel => {
      // « Annuler » repose chaque ligne sur l'écriture qu'elle avait.
      const avant = rel.lignes.filter(l => l.rapprochement && l.rapprochement.ecritureId)
        .map(l => ({ ligneId: l.id, ecritureId: l.rapprochement.ecritureId, ligne: l.rapprochement.ligne, auto: l.rapprochement.par === 'auto',
          ...(Array.isArray(l.rapprochement.autres) && l.rapprochement.autres.length ? { autres: l.rapprochement.autres.map(a => ({ ecritureId: a.ecritureId, ligne: a.ligne })) } : {}) }));
      try {
        const x = await api.derapprocher({ dossierId: dossier.id, annee: s.annee, releveId: rel.id });
        s.livre = x.livre;
        redessiner();
        if (!x.defaits) { toast('Aucun rapprochement à défaire.'); return; }
        toastUndo(`${pl(x.defaits, 'rapprochement défait', 'rapprochements défaits')}.`, async () => {
          try { const r2 = await api.rapprocherPlusieurs({ dossierId: dossier.id, annee: s.annee, releveId: rel.id, choix: avant }); s.livre = r2.livre; redessiner(); }
          catch (e) { toast(plainError(e), 'error'); }
        });
      } catch (e) { toast(plainError(e), 'error'); }
    };
    sur('[data-bq-defaire-tous]', () => defaireTous(R));
    // Les gestes du relevé vivent dans le ⋯ de la page (maquette : deux boutons seulement à côté du relevé). Ce qui se
    // détruit demande, ce qui se répare se propose (règle 7.29.0).
    banqueState.gestesReleve = lectureSeuleLivre() ? null : () => {
      const k = R.lignes.filter(l => l.rapprochement && l.rapprochement.ecritureId).length;
      const nR = (Array.isArray(S.libelles) ? S.libelles : []).filter(x => x && x.motif && x.compte).length;
      return [
        { icon: 'texte', label: 'Les règles de la banque', hint: nR ? `${pl(nR, 'règle')} : un mot du libellé, le compte qu'il propose` : 'aucune encore : elles se retiennent en écrivant une ligne', run: () => ouvrirReglesBq(root, dossier, R) },
        { icon: 'non', label: 'Défaire tous les rapprochements', hint: k ? `Les ${pl(k, 'ligne rapprochée', 'lignes rapprochées')} de ce relevé se défont d'un coup ; les écritures restent au livre` : 'Aucune ligne de ce relevé n\'est rapprochée', run: () => defaireTous(R) },
        { icon: 'supprimer', label: 'Retirer ce relevé', hint: 'Le fichier sort du livre ; les écritures qu\'il a servi à créer restent au livre', run: () => retirerReleve(root, dossier, R) }
      ];
    };
    // « Défaire » au bout d'une rapprochée ouverte : la ligne revient à traiter, « Annuler » la repose.
    $$('[data-bq-defaire]', el).forEach(b => { b.onclick = () => {
      const x = parId.get(b.dataset.bqDefaire);
      if (!x || lectureSeuleLivre()) return;
      const e = x.e, rang = x.rang, autres = (x.autres || []).map(f => ({ ecritureId: f.ecritureId, ligne: f.rang }));
      gesteBanque(root, dossier, R, x.l.id, async () => { await defaireBq(dossier, R, x.l.id); return autres.length ? 'Rapprochement défait : la ligne revient à traiter, les écritures de la remise restent au livre.' : 'Rapprochement défait : la ligne revient à traiter, l\'écriture reste au livre.'; }, e ? () => poserBq(dossier, R, x.l.id, e.id, rang, autres) : null);
    }; });

    // UNE seule table d'actions par racine : `bindRowMenus` écrase la précédente en silence (9.4.8).
    bindRowMenus(el, cle => {
      const x = parId.get(cle.slice(4));
      if (!x) return [];
      const l = x.l;
      const actions = [];
      if (x.g === 'ok') {
        if (x.e) actions.push({ icon: 'loupe', label: 'Voir l\'écriture en face', hint: `${pieceBq(x.e)} — toutes ses lignes`, run: () => ecritureDialog(x.e, x.rang) });
        if (x.e && x.e.statut === 'brouillard' && x.e.source !== 'skanfact' && attenteBl(x.e) && !lectureSeuleLivre()) actions.push({ icon: 'modifier', label: 'Dire ce que c\'est…', hint: 'la ligne est au compte d\'attente (471) : le bon compte, et la banque reste rapprochée', run: () => direCeQueCest(root, dossier, x.e) });
        if (!lectureSeuleLivre()) actions.push({ icon: 'non', label: 'Défaire le rapprochement', hint: 'Même « d\'office » se défait : l\'automatique propose, c\'est toi qui décides', run: () => {
          const e = x.e, rang = x.rang;
          gesteBanque(root, dossier, R, l.id, async () => { await defaireBq(dossier, R, l.id); return 'Rapprochement défait : la ligne revient à traiter.'; }, e ? () => poserBq(dossier, R, l.id, e.id, rang) : null);
        } });
        return actions;
      }
      if (lectureSeuleLivre()) return [];
      return gestesLigneBq(x);
    });
  }

  function demanderLigneBq(root, dossier, R, l, plus) {
    const m = Math.abs(Number(l.montant) || 0);
    const sens = Number(l.montant) < 0 ? 'sorti' : 'entré';
    questionForm(root, dossier, {
      periode: String(l.date).slice(0, 7), montant: m, compte: /^[0-9]{1,12}$/.test(String(R.compte || '')) ? String(R.compte) : '', piece: l.reference || '',
      icone: 'banque', titre: `${l.libelle || 'Ligne du relevé'}`, sous: `relevé${R.banque ? ` ${R.banque}` : ''} · ${fmtJour(l.date)} · ${money(m)} ${sens}`,
      objet: `Relevé du ${fmtJour(l.date)} : ${l.libelle || ''}`.slice(0, 200),
      quoi: `ce mouvement de ${money(m)} ${sens} le ${fmtJour(l.date)} sur votre relevé${l.libelle ? ` (« ${l.libelle} »)` : ''}`,
      attendu: 'explication', ...(plus || {}),
      // (1.221.0, l'épreuve d'un mois) La question partie, la ligne attend le client : on passe à la suivante, comme après
      // tout geste (un Entrée de plus n'ouvre pas la conversation à la place du travail qui reste).
      apres: () => {
        const suivante = suivanteBq(dossier, R, l.id) || l.id;
        banqueState.sel = suivante;
        banqueState.annonce = { sel: suivante, msg: `« ${String(l.libelle || 'Ligne du relevé').slice(0, 40)} » : demandée ${aQui(contactBq(dossier) || 'le client')} ; elle attend sa réponse${suivante !== l.id ? ' ; la ligne suivante est choisie' : ''}.`, defaire: null };
        drawLivres(root, dossier);
      }
    });
  }
  // Au compte d'attente : une écriture au brouillard 532 / 471, rapprochée ; elle se régularisera de la réponse. Ce qui
  // part au 471 se DEMANDE avant (un compte d'attente qu'on remplit sans le dire, personne ne le solde).
  async function mettreEnAttenteBq(root, dossier, R, l) {
    if (!await comptesPrets(root, dossier, ['attente'])) return;
    const c471 = compteRoleCl(livresState.livre, 'attente');
    const ok = await confirmDialog(`Mettre ${money(l.montant)} au compte d'attente ?`,
      `« ${l.libelle || 'Ligne du relevé'} » du ${fmtJour(l.date)} s'écrit au brouillard en ${esc(c471)} (compte d'attente), rapprochée du relevé. Elle reste à régulariser quand on saura ce que c'est : la révision la montrera tant que le ${esc(c471)} n'est pas soldé.`,
      `Mettre au ${c471}`);
    if (!ok) return;
    let ecrite = null;
    return gesteBanque(root, dossier, R, l.id, async () => { ecrite = await ecrireEtRapprocher(dossier, R, l, c471, `${l.libelle || 'Mouvement bancaire'} · en attente`); return `Au compte d'attente (${c471}), au brouillard, ${ecrite.gardee ? GARDEE_BQ : 'et rapprochée.'}`; },
      () => defaireLigneBq(dossier, R, l.id, ecrite));
  }
  // Les écritures du livre pas encore passées en banque : les chèques émis, les virements en route.
  function suspensLivreDialog(R) {
    const EC = ecartBanque(R);
    modal(`<h2>Pas encore passées en banque</h2>
      <p class="small muted">Écrites au ${esc(R.compte)} jusqu'au ${esc(fmtJour(R.au))}, sans ligne sur ce relevé : un chèque émis que le fournisseur n'a pas encore remis, un virement en route. Ce n'est pas une erreur : c'est ce qui explique une part de l'écart.</p>
      <div class="scroll-x" style="max-height:360px"><table class="list compact"><thead><tr><th class="nw">Date</th><th class="nw">Pièce</th><th>Libellé</th><th class="r nw">Montant</th></tr></thead>
      <tbody>${EC.livreRec.map(x => `<tr><td class="nw">${esc(fmtJour(x.date))}</td><td class="nw mono">${esc(`${x.journal || ''} ${x.piece || ''}`.trim())}</td><td class="tronq" title="${esc(x.libelle || '')}">${esc(x.libelle || '')}</td><td class="r nw">${esc(money(x.montant))}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3"><b>Total</b></td><td class="r nw"><b>${esc(money(EC.sLr))}</b></td></tr></tfoot></table></div>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`, layer => { $('.modal', layer).classList.add('cab-moyen'); });
  }
  // Les règles (les mots retenus) dans leur fenêtre : on les relit, on retire celle qui se trompe.
  // (1.209.0, maquette « les règles ») Les règles de la banque sont une page de la Banque : le tableau (le mot du libellé,
  // le sens, le montant au plus, le compte, la TVA, combien de lignes de ce dossier elle prend et la dernière), « Nouvelle
  // règle » avec ce qu'elle prendrait AVANT de l'enregistrer (et la règle qui les prenait déjà), les taux de retenue.
  // Une règle propose ; elle n'écrit jamais sans le comptable. Les règles valent pour tous les dossiers du cabinet.
  const reglesBq = () => (Array.isArray(S.libelles) ? S.libelles : []).filter(x => x && x.motif && x.compte);
  const cleRegleBq = x => `${x.motif}|${x.sens || ''}|${x.auPlusMillimes || ''}`;
  const lignesDuDossierBq = () => (livresState.livre.releves || []).flatMap(r => (r.lignes || []).map(l => ({ l, r })));
  // Les lignes qu'une table de règles donne à chaque règle (la plus précise passe), en une passe.
  const prisesParRegleBq = (table, lignes) => {
    const m = new Map();
    lignes.forEach(x => { const t = KC.compteDuLibelle(table, x.l.libelle, x.l.montant); if (t && t.regle) { const k = cleRegleBq(t.regle); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } });
    return m;
  };
  const sensBq = x => (x.sens === 'debit' ? 'débit' : x.sens === 'credit' ? 'crédit' : 'les deux');
  const auPlusBq = x => (Number(x.auPlusMillimes) > 0 ? `jusqu'à ${montant(Number(x.auPlusMillimes) / 1000)}` : '');
  function ouvrirReglesBq(root, dossier, R, brouillon) {
    banqueState.regles = R.id; banqueState.etat = '';
    banqueState.nouvelle = brouillon || null;
    drawLivres(root, dossier);
  }
  function vueReglesBq(dossier, R, lect) {
    const table = reglesBq();
    const nom = nomDeCompte();
    const lignes = lignesDuDossierBq();
    const prises = prisesParRegleBq(table, lignes);
    const n = banqueState.nouvelle;
    // (1.352.1) Les règles se feuillettent : elles s'accumulent d'un dossier à l'autre, pour tout le cabinet.
    const pgR = banqueState.pgR || (banqueState.pgR = { page: 1, size: 25 });
    const ligneT = (x, i) => {
      const ps = prises.get(cleRegleBq(x)) || [];
      const der = ps.map(y => y.l.date).sort().pop();
      return `<tr><td><div class="bq-lb">${icNature(x.motif, x.sens === 'credit' ? 1 : -1)}<b class="mono" style="align-self:center">${esc(x.motif)}</b></div>${KC.motifDeLibelle(x.motif) ? '' : ' <small class="mu">trop courant : ne propose plus rien</small>'}</td>
        <td>${esc(sensBq(x))}${auPlusBq(x) ? `<small class="bq-p">${esc(auPlusBq(x))}</small>` : ''}</td>
        <td><span class="mono">${esc(x.compte)}</span> <span class="mu">${esc(nom(x.compte))}</span></td>
        <td>${x.tva ? `${esc(String(x.tva.taux).replace('.', ','))} % · <span class="mono">${esc(x.tva.compte)}</span> <small class="bq-p" title="Le taux et le compte de TVA d'une règle sont à vérifier dans les textes en vigueur">à vérifier</small>` : '<span class="mu">—</span>'}</td>
        <td class="r"><b>${ps.length}</b><small class="bq-p">${ps.length ? `ici · la dernière le ${esc(fmtJour(der).slice(0, 5))}` : 'aucune ligne ici'}</small></td>
        ${lect ? '<td></td>' : `<td class="actions row-actions bqr-act"><button type="button" class="cp-plus" data-bqr-modifier="${i}">Modifier</button>${RowMenu.bouton('REG:' + i, '⋯', 'bqr-plus').replace('<button ', `<button aria-label="Plus de gestes pour la règle ${esc(x.motif)}" `)}</td>`}</tr>`;
    };
    const form = n && !lect ? formRegleBq(n, table, lignes, nom) : '';
    return `<div class="bq-ecran bqr-page"><div class="bq-h"><div><b>Les règles de la banque · ${table.length}</b><span class="mu">elles proposent l'écriture des lignes que rien ne rapproche : frais, agios, prélèvements, salaires · pour tous les dossiers du cabinet</span></div>
        <button type="button" class="btn btn-sm btn-ghost" id="bqr-retour">Retour au relevé</button>${lect || n ? '' : '<button type="button" class="btn btn-sm btn-primary" id="bqr-nouvelle">Nouvelle règle</button>'}</div>
      ${form}
      ${table.length ? `<div class="scroll-x"><table class="list compact bqr-t" data-cartes="oui"><thead><tr><th>Quand le libellé contient</th><th>Sens</th><th>Compte</th><th>TVA</th><th class="r">A servi</th><th></th></tr></thead>
        <tbody>${(pagerBar(table.length, pgR, 'règle'), paginate(table.map((x, i) => ({ x, i })), pgR)).map(o => ligneT(o.x, o.i)).join('')}</tbody></table></div>${pagerBar(table.length, pgR, 'règle')}`
        : '<div class="empty mini">Aucune règle encore : « Nouvelle règle », ou en écrivant une ligne du relevé (« Proposer ce compte aux lignes qui contiennent… »).</div>'}
      <p class="bqr-pied">Une règle propose ; elle n'écrit jamais sans toi. Ses lignes arrivent « À traiter » avec la règle dite, et tu valides. Quand deux règles prennent la même ligne, la plus précise passe d'abord (le mot le plus long, puis le sens, puis le montant) et la page le dit avant d'enregistrer. « A servi » compte les lignes des relevés de ce dossier qu'elle prend.</p>
      <h3 class="bq-st2">Les taux de retenue à la source</h3>
      <p class="small muted">Une ligne qui paie une facture moins sa retenue se reconnaît à ces taux, au millime près (« net de sa retenue »). Sans taux, rien ne se reconnaît ainsi : la ligne reste un écart. <b>À VÉRIFIER\u2060</b> dans les textes : les taux en vigueur et leur assiette.</p>
      ${lect ? `<p>${tauxRetenueBq().length ? esc(tauxRetenueBq().map(t => String(t).replace('.', ',') + ' %').join(', ')) : 'aucun taux'}</p>` : `<div class="bq-taux"><label class="field">${lbl('Taux, en %', 'bq.taux')}<input id="bq-taux" autocomplete="off" placeholder="par exemple 1,5 ; 3" value="${esc(tauxRetenueBq().map(t => String(t).replace('.', ',')).join(' ; '))}"></label>
        <button type="button" class="btn btn-sm" id="bq-taux-ok">Retenir ces taux</button></div>`}</div>`;
  }
  // Le brouillon d'une règle, tel qu'il se lit des champs (montants en millimes, entiers).
  const regleDuBrouillonBq = n => {
    const x = { motif: String(n.motif || '').trim(), compte: String(n.compte || '').trim() };
    if (n.sens === 'debit' || n.sens === 'credit') x.sens = n.sens;
    const mx = KC.nombreStrict(String(n.auPlus || '').replace(/\s/g, '').replace(',', '.'));
    if (String(n.auPlus || '').trim() && Number.isFinite(mx) && mx > 0) x.auPlusMillimes = Math.round(mx * 1000);
    const t = String(n.tvaTaux || '').trim().replace(',', '.');
    if (t && String(n.tvaCompte || '').trim()) x.tva = { taux: String(Number(t)), compte: String(n.tvaCompte).trim() };
    return x;
  };
  // Ce que la règle prendrait dans les relevés de ce dossier, et à quelle règle ces lignes allaient : dit avant d'enregistrer.
  function apercuRegleBq(n, table, lignes) {
    const x = regleDuBrouillonBq(n);
    if (!x.motif || !x.compte) return '<span class="mu">Le mot du libellé et le compte disent ce qu\'elle prendrait.</span>';
    const autres = table.filter((y, i) => i !== n.index);
    const avant = new Map(lignes.map(y => [y, KC.compteDuLibelle(autres, y.l.libelle, y.l.montant)]));
    const apres = lignes.map(y => [y, KC.compteDuLibelle([...autres, x], y.l.libelle, y.l.montant)]);
    const prend = apres.filter(([, t]) => t && t.regle === x).map(([y]) => y);
    const vole = prend.filter(y => avant.get(y));
    const restent = apres.filter(([y, t]) => t && t.regle !== x && KC.compteDuLibelle([x], y.l.libelle, y.l.montant)).map(([, t]) => t.motif);
    const somme = KC.round3(prend.reduce((s2, y) => s2 + Math.abs(Number(y.l.montant) || 0), 0));
    const voir = banqueState.nouvelleVoir && prend.length ? `<ul class="bqr-vu">${prend.slice(0, 12).map(y => `<li><span>${esc(fmtJour(y.l.date).slice(0, 5))}</span><span class="mono">${esc(y.l.libelle || '')}</span><b>${montantSigne(y.l.montant)}</b></li>`).join('')}${prend.length > 12 ? `<li class="mu">… et ${pl(prend.length - 12, 'autre')}</li>` : ''}</ul>` : '';
    return `<span>Elle prendrait <b>${pl(prend.length, 'ligne')}</b> des relevés de ce dossier${prend.length ? ` (${esc(money(somme))})` : ''}</span>${prend.length ? `<button type="button" class="cp-plus" id="bqr-voir">${banqueState.nouvelleVoir ? 'Les cacher' : 'Les voir'}</button>` : ''}
      ${vole.length ? `<span class="ambre">${pl(vole.length, 'ligne')} allai${vole.length > 1 ? 'ent' : 't'} à « ${esc([...new Set(vole.map(y => avant.get(y).motif))].join(' », « '))} » : celle-ci, plus précise, passe devant</span>`
        : restent.length ? `<span class="ambre">${pl(restent.length, 'ligne')} qui ${restent.length > 1 ? 'contiennent' : 'contient'} le mot ${restent.length > 1 ? 'restent' : 'reste'} à « ${esc([...new Set(restent)].join(' », « '))} », plus précise</span>`
        : `<span class="ok">${svgBq(BQ_IC.ok, 13)} aucune autre règle ne prend ces lignes</span>`}${voir}`;
  }
  function formRegleBq(n, table, lignes, nom) {
    const ch = (lab, html, aide = '') => `<label class="bqr-ch"><span>${lab}</span>${html}${aide ? `<small>${aide}</small>` : ''}</label>`;
    return `<div class="bqr-n" id="bqr-n"><b>${n.index != null ? `Modifier la règle « ${esc(n.motif)} »` : 'Nouvelle règle'}</b>
      <div class="bqr-g">
        ${ch('Quand le libellé contient', `<input id="bqr-motif" class="mono" maxlength="40" value="${esc(n.motif || '')}" placeholder="VERS ESP">`, n.depuis ? `tapé d'après « ${esc(n.depuis)} »` : 'un mot du libellé, au moins 4 lettres')}
        ${ch('Sens', `<select id="bqr-sens"><option value="">Les deux</option><option value="debit"${n.sens === 'debit' ? ' selected' : ''}>Débit (sort)</option><option value="credit"${n.sens === 'credit' ? ' selected' : ''}>Crédit (entre)</option></select>`)}
        ${ch('Montant au plus', `<input id="bqr-auplus" inputmode="decimal" value="${esc(n.auPlus || '')}" placeholder="tous">`, 'vide : tous les montants')}
        ${ch('Compte', `<input id="bqr-compte" class="mono" inputmode="numeric" maxlength="12" value="${esc(n.compte || '')}" placeholder="6278">`, `<span id="bqr-nom">${esc(n.compte ? nom(n.compte) || 'pas dans le plan' : '')}</span>`)}
        ${ch('TVA', `<span class="bqr-tva"><input id="bqr-tva" inputmode="decimal" value="${esc(n.tvaTaux || '')}" placeholder="aucune" aria-label="Taux de TVA, en %"><input id="bqr-tvac" class="mono" inputmode="numeric" maxlength="12" value="${esc(n.tvaCompte || '')}" placeholder="compte" aria-label="Compte de TVA"></span>`, 'le taux, en %, et son compte · À VÉRIFIER\u2060')}
        ${ch('Journal', '<span class="bqr-in">BQ</span>')}
      </div>
      <div class="bqr-ap" id="bqr-ap">${apercuRegleBq(n, table, lignes)}</div>
      <div class="cp-gestes"><button type="button" class="btn btn-primary" id="bqr-ok">Enregistrer la règle</button><button type="button" class="btn" id="bqr-annuler">Annuler</button></div></div>`;
  }
  function brancherReglesBq(el, root, dossier, R) {
    const redessiner = () => drawLivres(root, dossier);
    const sur = (q, fn) => { const b = $(q, el); if (b) b.onclick = fn; };
    sur('#bqr-retour', () => { banqueState.regles = ''; banqueState.nouvelle = null; redessiner(); });
    bindPager(el, redessiner, banqueState.pgR || (banqueState.pgR = { page: 1, size: 25 }));
    // (1.215.0, la maquette) « Modifier » au bout de chaque règle ; le reste dans son ⋯.
    $$('[data-bqr-modifier]').forEach(bt => { bt.onclick = () => { const i = Number(bt.dataset.bqrModifier), x = reglesBq()[i]; if (!x) return;
      banqueState.nouvelle = { index: i, motif: x.motif, sens: x.sens || '', auPlus: x.auPlusMillimes ? montant(x.auPlusMillimes / 1000) : '', compte: x.compte, tvaTaux: x.tva ? String(x.tva.taux).replace('.', ',') : '', tvaCompte: x.tva ? x.tva.compte : '' };
      redessiner(); const m = $('#bqr-motif'); if (m) m.focus(); }; });
    sur('#bqr-nouvelle', () => { banqueState.nouvelle = {}; banqueState.nouvelleVoir = false; redessiner(); const m = $('#bqr-motif'); if (m) m.focus(); });
    sur('#bqr-annuler', () => { banqueState.nouvelle = null; redessiner(); });
    const n = banqueState.nouvelle;
    const champs = { motif: '#bqr-motif', sens: '#bqr-sens', auPlus: '#bqr-auplus', compte: '#bqr-compte', tvaTaux: '#bqr-tva', tvaCompte: '#bqr-tvac' };
    const lire = () => { Object.entries(champs).forEach(([k, q]) => { const c = $(q, el); if (c) n[k] = c.value; }); };
    // L'aperçu se refait à chaque frappe, sans redessiner la page (le curseur reste où il est).
    const apercu = () => {
      lire();
      const ap = $('#bqr-ap', el); if (ap) ap.innerHTML = apercuRegleBq(n, reglesBq(), lignesDuDossierBq());
      const nm = $('#bqr-nom', el); if (nm) nm.textContent = n.compte ? nomDeCompte()(n.compte.trim()) || 'pas dans le plan' : '';
      const v = $('#bqr-voir', el); if (v) v.onclick = () => { banqueState.nouvelleVoir = !banqueState.nouvelleVoir; apercu(); };
    };
    if (n) { Object.values(champs).forEach(q => { const c = $(q, el); if (c) c.addEventListener(c.tagName === 'SELECT' ? 'change' : 'input', apercu); }); apercu(); }
    sur('#bqr-ok', async () => {
      lire();
      const x = regleDuBrouillonBq(n);
      // Chaque refus dit ce qui est refusé, pourquoi, et montre le champ.
      if (!x.motif || x.motif.length < 3) { refus($('#bqr-motif', el), 'Écris un mot du libellé (au moins 3 lettres) : c\'est lui qui reconnaît les lignes.'); return; }
      if (!KC.motifDeLibelle(x.motif)) { refus($('#bqr-motif', el), `« ${x.motif} » est trop courant dans les relevés (il prendrait n'importe quelle ligne) : choisis un mot plus précis.`); return; }
      if (!/^\d{1,12}$/.test(x.compte)) { refus($('#bqr-compte', el), 'Le compte s\'écrit en chiffres (par exemple 6278).'); return; }
      if (String(n.auPlus || '').trim() && !x.auPlusMillimes) { refus($('#bqr-auplus', el), `« ${n.auPlus} » n'est pas un montant : laisse vide pour tous les montants, ou écris par exemple 50,000.`); return; }
      const tTxt = String(n.tvaTaux || '').trim();
      if (tTxt && (!/^\d{1,2}([.,]\d{1,4})?$/.test(tTxt) || !(Number(tTxt.replace(',', '.')) > 0))) { refus($('#bqr-tva', el), `« ${tTxt} » n'est pas un taux : écris un nombre entre 0 et 100 (par exemple 19), ou laisse vide.`); return; }
      if (tTxt && !/^\d{1,12}$/.test(String(n.tvaCompte || '').trim())) { refus($('#bqr-tvac', el), 'Une TVA va à un compte : écris-le en chiffres, comme dans le plan du dossier.'); return; }
      const avant = reglesBq();
      const autres = avant.filter((y, i) => i !== n.index);
      if (autres.some(y => cleRegleBq(y) === cleRegleBq(x))) { refus($('#bqr-motif', el), `Une règle « ${x.motif} » avec ce sens et ce montant existe déjà : modifie-la dans le tableau.`); return; }
      const apres = n.index != null ? avant.map((y, i) => (i === n.index ? x : y)) : [...avant, x];
      try {
        S = await api.saveBanque({ libelles: apres });
        banqueState.nouvelle = null;
        redessiner();
        toastUndo(n.index != null ? `La règle « ${x.motif} » est modifiée.` : `La règle « ${x.motif} » proposera le ${x.compte} aux lignes qui la contiennent.`, async () => { S = await api.saveBanque({ libelles: avant }); redessiner(); });
      } catch (e) { toast(plainError(e), 'error'); }
    });
    // Les taux, séparés par « ; » (ou des espaces) ; un taux qui n'en est pas un se refuse en montrant le champ.
    const champT = $('#bq-taux', el);
    sur('#bq-taux-ok', async () => {
      const morceaux = String(champT.value || '').split(/[;\s]+/).map(x => x.trim()).filter(Boolean);
      const faux = morceaux.find(x => !/^\d{1,2}([.,]\d{1,4})?$/.test(x) || !(Number(x.replace(',', '.')) > 0));
      if (faux) { refus(champT, `« ${faux} » n'est pas un taux : écris des nombres entre 0 et 100, séparés par « ; » (par exemple 1,5 ; 3).`); return; }
      const taux = [...new Set(morceaux.map(x => String(Number(x.replace(',', '.')))))];
      try {
        S = await api.saveBanque({ tauxRetenue: taux });
        redessiner();
        toast(taux.length ? `${pl(taux.length, 'taux retenu', 'taux retenus')} : ${taux.map(t => t.replace('.', ',') + ' %').join(', ')}.` : 'Plus aucun taux : aucune ligne ne se lira « au net de sa retenue ».');
      } catch (e) { toast(plainError(e), 'error'); }
    });
    bindRowMenus(el, cle => {
      if (!cle.startsWith('REG:')) return [];
      const i = Number(cle.slice(4));
      const x = reglesBq()[i];
      if (!x) return [];
      return [
        { icon: 'modifier', label: 'Modifier cette règle', hint: 'le mot, le sens, le montant, le compte, la TVA', run: () => {
          banqueState.nouvelle = { index: i, motif: x.motif, sens: x.sens || '', auPlus: x.auPlusMillimes ? montant(x.auPlusMillimes / 1000) : '', compte: x.compte, tvaTaux: x.tva ? String(x.tva.taux).replace('.', ',') : '', tvaCompte: x.tva ? x.tva.compte : '' };
          redessiner();
        } },
        { icon: 'supprimer', label: 'Retirer cette règle', hint: 'Les prochains relevés ne proposeront plus ce compte ; les écritures déjà passées ne bougent pas', run: async () => {
          const avant = reglesBq();
          try {
            S = await api.saveBanque({ libelles: avant.filter((y, j) => j !== i) });
            redessiner();
            toastUndo(`« ${x.motif} » ne proposera plus de compte.`, async () => { S = await api.saveBanque({ libelles: avant }); redessiner(); });
          } catch (e) { toast(plainError(e), 'error'); }
        } }
      ];
    });
  }

  // L'état de rapprochement, tel qu'il s'imprime pour le dossier de révision : les deux côtés, chacun rectifié, et leur
  // égalité ; « provisoire » tant qu'il reste des lignes du relevé à écrire. La page part au serveur, qui en fait le PDF.
  const moiNom = () => { const c = ((S && S.collaborateurs) || []).find(x => x.id === S.moi) || {}; return c.nom || c.name || ''; };
  // Les deux soldes rectifiés et leur égalité : la feuille et le sous-titre de sa page lisent le même calcul.
  function soldesEtatBq(EC) {
    const banqueRect = KC.round3(EC.sus.soldeFin + EC.sLr), livreRect = KC.round3(EC.sus.soldeComptable + EC.sB);
    return { banqueRect, livreRect, egaux: KC.round3(banqueRect - livreRect) === 0 };
  }
  function etatRapprochementHtml(dossier, R, EC) {
    // Provisoire tant qu'une ligne du relevé n'a pas d'écriture ; une ligne écrite après la date du relevé est un décalage
    // de dates, pas un manque.
    // (1.390.233, essai A du 11/07/2028) Un écart non expliqué le laisse provisoire, lui aussi : l'état se disait « définitif »
    // au-dessus d'« Écart non expliqué : 18 000,000 DT », sur une feuille qu'on fait signer au client.
    const lignesB = EC.banqueAll, aEcrire = lignesB.filter(x => !x.ecritLe).length;
    const { banqueRect, livreRect, egaux } = soldesEtatBq(EC), provisoire = aEcrire > 0 || !egaux;
    const l = (lab, v, cl = '') => `<tr class="${cl}"><td>${esc(lab)}</td><td class="r">${v == null ? '' : esc(montant(v))}</td></tr>`;
    const nomDossier = dossier.name || '';
    const aujourdhui = K.today();
    return `<div class="bqe${provisoire ? ' prov' : ''}" role="document" aria-label="L'état de rapprochement">
      <div class="bqe-h"><div><b>État de rapprochement bancaire</b><br><span>${esc(nomDossier)} · compte ${esc(R.compte)}${R.banque ? ` ${esc(R.banque)}` : ''} · exercice ${esc(String(livresState.annee))}</span></div>
        <div style="text-align:right"><b>au ${esc(fmtJour(R.au))}</b><br><span>relevé du ${esc(fmtJour(R.du))} · ${pl(R.lignes.length, 'mouvement')}</span></div></div>
      <div class="bqe-c">
        <table><thead><tr><th>Côté banque</th><th></th></tr></thead><tbody>
          ${l(`Solde du relevé au ${fmtJour(R.au)}`, EC.sus.soldeFin)}
          ${EC.livreRec.length ? `<tr class="st"><td colspan="2">Écritures du livre pas encore passées en banque</td></tr>${EC.livreRec.map(x => l(`${fmtJour(x.date).slice(0, 5)} · ${x.piece && !String(x.libelle || '').startsWith(x.piece) ? `${x.piece} ` : ''}${x.libelle || ''}`.trim(), x.montant, 'sous')).join('')}` : ''}
          ${l('Solde rectifié', banqueRect, 'tot')}</tbody></table>
        <table><thead><tr><th>Côté livre (${esc(R.compte)})</th><th></th></tr></thead><tbody>
          ${l(`Solde du livre au ${fmtJour(R.au)}`, EC.sus.soldeComptable)}
          ${lignesB.length ? `<tr class="st"><td colspan="2">Mouvements du relevé pas encore au livre</td></tr>${lignesB.map(x => l(`${fmtJour(x.date).slice(0, 5)} · ${x.libelle || ''}${x.ecritLe ? ` (écrite le ${fmtJour(x.ecritLe).slice(0, 5)})` : ''}`, x.montant, 'sous')).join('')}` : ''}
          ${l('Solde rectifié', livreRect, 'tot')}</tbody></table>
      </div>
      <div class="bqe-eg ${egaux ? '' : 'ko'}">${egaux ? `✓ Les deux soldes rectifiés sont égaux : ${esc(montant(banqueRect))} DT` : `Écart non expliqué : ${esc(montant(KC.round3(banqueRect - livreRect)))} DT`}</div>
      <div class="bqe-p"><span>Préparé le ${esc(fmtJour(aujourdhui))}${moiNom() ? ` par ${esc(moiNom())}` : ''}</span><span>${pl(R.lignes.filter(x => x.rapprochement && x.rapprochement.ecritureId).length, 'mouvement rapproché', 'mouvements rapprochés')} sur ${R.lignes.length}${provisoire ? ` · provisoire : ${aEcrire ? `${pl(aEcrire, 'ligne')} à écrire` : 'un écart reste à expliquer'}` : ''}</span></div>
      <div class="bqe-sig"><span>Le comptable</span><span>Pour ${esc(nomDossier || 'le client')}</span></div></div>`;
  }
  // (1.209.0, maquette « l'état de rapprochement ») L'état est une page de la Banque, plus une fenêtre : la feuille telle
  // qu'elle s'imprime, « Retour au relevé », « Joindre au dossier de révision » (le PDF rangé dans le classeur du client, au
  // mois du relevé, dans « Le travail du cabinet », classé) et « Télécharger le PDF ». Joint une deuxième fois, il remplace
  // le premier (qui reste, marqué remplacé) : le classeur garde un état par relevé, le dernier.
  const titreEtatBq = R => `État de rapprochement du relevé ${R.compte}${R.banque ? ` ${R.banque}` : ''} au ${fmtJour(R.au)}`;
  const nomEtatBq = R => `etat-rapprochement-${R.compte}-${R.au}.pdf`;
  const pageEtatBq = (R, corps) => {
    const css = [...document.styleSheets].map(f => { try { return [...f.cssRules].filter(r => /\.bqe/.test(r.cssText)).map(r => r.cssText).join('\n'); } catch (_) { return ''; } }).join('\n');
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(titreEtatBq(R))}</title><style>body{margin:24px;font:13px Helvetica,Arial,sans-serif}${css}
      /* (1.343.0) Sur la feuille, la feuille de l'écran se pose à plat : ni ombre, ni coins, ni largeur d'écran (le PDF
         sortait avec l'ombre de la carte, collée au bord droit de l'A4), et la règle des petits écrans ne s'y applique pas. */
      .bqe{box-shadow:none;border-radius:0;max-width:none;width:auto;padding:0}</style></head><body>${corps}</body></html>`;
  };
  function vueEtatBq(dossier, R, EC, lect) {
    const k = EC.banqueAll.filter(x => !x.ecritLe).length, so = soldesEtatBq(EC), ecart = KC.round3(so.banqueRect - so.livreRect);
    const j = banqueState.etatJoint && banqueState.etatJoint.releve === R.id ? banqueState.etatJoint : null;
    const joindre = !lect
      ? `<button type="button" class="btn btn-sm" id="bqe-joindre">${j && j.doc ? 'Joindre à nouveau (remplace)' : 'Joindre au dossier de révision'}</button>` : '';
    return `<div class="bq-ecran bqe-page"><div class="bq-h"><div><b>L'état de rapprochement · ${esc(R.compte)}${R.banque ? ` ${esc(R.banque)}` : ''} · au ${esc(fmtJour(R.au))}</b>
        <span class="mu">${k ? `provisoire : ${pl(k, 'ligne')} du relevé ${k > 1 ? 'ne sont' : 'n\'est'} pas encore ${k > 1 ? 'écrites' : 'écrite'} · il deviendra définitif quand ${k > 1 ? 'elles le seront' : 'elle le sera'}` : !so.egaux ? `provisoire : chaque ligne du relevé a son écriture, mais un écart de ${esc(montant(ecart))} DT reste à expliquer · il deviendra définitif quand les deux soldes seront égaux` : 'définitif : chaque ligne du relevé a son écriture'}</span></div>
        <button type="button" class="btn btn-sm btn-ghost" id="bqe-retour">Retour au relevé</button>${joindre}<button type="button" class="btn btn-sm btn-primary" id="bqe-pdf">${svgBq(BQ_IC.pdf, 15)} Télécharger le PDF</button></div>
      <p class="bqe-joint${j && j.ko ? ' ko' : ''}" id="bqe-joint" role="status"${j && j.texte ? '' : ' hidden'}>${j && j.texte ? j.texte : ''}</p>
      <div class="bqe-fond">${etatRapprochementHtml(dossier, R, EC)}</div></div>`;
  }
  // Ce que le classeur a déjà pour ce relevé : le dernier état joint (pas remplacé).
  const etatDejaJointBq = (docs, R) => (docs || []).find(x => x.rubrique === 'piece' && !x.remplacePar && x.titre === titreEtatBq(R)) || null;
  async function ouvrirEtatBq(root, dossier, R) {
    banqueState.etat = R.id; banqueState.etatJoint = null;
    drawLivres(root, dossier);
    try {
      const avant = etatDejaJointBq(((await api.classeur.documents(dossier.id)) || {}).documents, R);
      if (avant && banqueState.etat === R.id) {
        banqueState.etatJoint = { releve: R.id, doc: avant.id, texte: `Déjà au classeur depuis le ${esc(fmtJour(jourTunisCl(avant.deposeLe)))}${avant.deposeNom ? ` (${esc(prenomCl(avant.deposeNom))})` : ''} : le joindre à nouveau le remplace, l'ancien reste marqué remplacé.` };
        drawLivres(root, dossier);
      }
    } catch (_) { /* le classeur ne se lit pas : la page reste, « Joindre » dira pourquoi s'il échoue */ }
  }
  function brancherEtatBq(el, root, dossier, R) {
    const EC = ecartBanque(R);
    const corps = etatRapprochementHtml(dossier, R, EC);
    const html = pageEtatBq(R, corps);
    const retour = $('#bqe-retour', el);
    if (retour) retour.onclick = () => { banqueState.etat = ''; banqueState.etatJoint = null; drawLivres(root, dossier); };
    const pdf = $('#bqe-pdf', el);
    if (pdf) pdf.onclick = async () => {
      try { const f = await api.exportPdf(html, nomEtatBq(R)); if (f) toast(`PDF enregistré : ${f}`); }
      catch (e) { toast(plainError(e), 'error'); }
    };
    const joindre = $('#bqe-joindre', el);
    if (joindre) joindre.onclick = async () => {
      joindre.setAttribute('disabled', ''); joindre.textContent = 'Jointure…';
      const k = EC.banqueAll.filter(x => !x.ecritLe).length;
      const mois = String(R.au).slice(0, 7);
      try {
        const avant = etatDejaJointBq(((await api.classeur.documents(dossier.id)) || {}).documents, R);
        const doc = await api.classeur.deposerPdf(dossier.id, html, nomEtatBq(R), {
          rubrique: 'piece', periode: mois, titre: titreEtatBq(R), provenance: 'la Banque du cabinet', raison: 'banque',
          detail: k ? `provisoire : ${pl(k, 'ligne')} du relevé à écrire` : 'définitif', remplace: avant ? avant.id : null,
        });
        const ou = `${cap(moisLong(mois))} ${mois.slice(0, 4)} › Le travail du cabinet`;
        void chargerDocsCl(dossier, true); // (1.390.481) un classeur déjà lu montre ce qui vient d'y entrer
        banqueState.etatJoint = { releve: R.id, doc: doc.id, texte: `${svgBq(BQ_IC.ok, 14)}<span>Joint au classeur du dossier : <b>${esc(ou)}</b>${avant ? ', à la place de celui d\'avant (gardé, marqué remplacé)' : ''}. <a href="#/dossier/${encodeURIComponent(dossier.id)}/classeur">Le voir dans le classeur</a></span>` };
        drawLivres(root, dossier);
        toast(`L'état de rapprochement est dans le classeur : ${ou}.`);
      } catch (e) {
        banqueState.etatJoint = { releve: R.id, ko: true, texte: `Pas joint : ${esc(plainError(e))} Le PDF peut se télécharger et se déposer à la main dans le classeur.` };
        drawLivres(root, dossier);
      }
    };
  }

  // Une écriture, lue en entier, sans rien pouvoir y changer : c'est ce qu'un contrôle demande.
  // La ligne appariée est marquée, pour qu'on voie d'un coup d'œil laquelle répond au relevé.
  function ecritureDialog(e, ligneMarquee) {
    modal(`<h2>${esc(e.journal || '')} ${esc(e.piece || '(sans pièce)')}${e.numero ? ` <span class="muted small">n° ${esc(String(e.numero))}</span>` : ''}</h2>
      <p class="small muted">${esc(fmtJour(e.date))} · ${esc(e.libelle || '')}${e.statut === 'brouillard' ? ' · <b>brouillard</b>' : ''}</p>
      <div class="scroll-x"><table class="list compact"><thead><tr><th class="nw">Compte</th><th>Libellé</th><th class="r nw">Débit</th><th class="r nw">Crédit</th></tr></thead>
      <tbody>${(e.lignes || []).map((l, i) => `<tr class="${i === ligneMarquee ? 'br-ligne' : ''}"><td class="nw">${esc(l.compte || '')}${i === ligneMarquee ? ' <span class="badge">en face</span>' : ''}</td>
        <td class="tronq" title="${esc(l.libelle || '')}">${esc(l.libelle || '')}</td>
        <td class="r nw">${Number(l.debit) ? esc(money(l.debit)) : ''}</td><td class="r nw">${Number(l.credit) ? esc(money(l.credit)) : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`,
    // Une fenêtre de CONTRÔLE se lit : à 580 px, chaque libellé tombait à « TVA, timbres et
    // retenues de j… » — la ligne qu'on est venu vérifier.
    layer => { $('.modal', layer).classList.add('cab-moyen'); });
  }

  async function retirerReleve(root, dossier, rel) {
    const ok = await confirmDialog(`Retirer le relevé de ${fmtJour(rel.du)} → ${fmtJour(rel.au)} ?`,
      `${rel.lignes.length > 1 ? `Ses ${rel.lignes.length} lignes sortent` : 'Sa ligne sort'} du livre, et ${rel.lignes.length > 1 ? 'les rapprochements avec' : 'son rapprochement avec'}. Les écritures que tu as créées depuis ce relevé, elles, RESTENT : elles ont été décidées par un clic, et effacer un fichier ne défait pas une décision.`,
      'Retirer');
    if (!ok) return;
    try {
      const r = await api.supprimerReleve({ dossierId: dossier.id, annee: livresState.annee, id: rel.id });
      livresState.livre = r.livre; banqueState.releve = '';
      toast(r.ecrituresGardees ? `Relevé retiré. ${pl(r.ecrituresGardees, 'écriture gardée', 'écritures gardées')}.` : 'Relevé retiré.');
      drawLivres(root, dossier);
    } catch (e) { toast(plainError(e), 'error'); }
  }

  // Choisir l'écriture en face, à la main. On montre TOUS les candidats du bon montant d'abord, puis
  // le reste du compte : une ambiguïté se tranche en voyant les deux, pas en cherchant.
  // 10.12.0 (vu au test humain) — et la fenêtre DIT ce que l'automatique a jugé : la ligne portait
  // « Probable » pendant que la fenêtre montrait ses deux écritures à égalité. Le jugement vient du
  // moteur (`candidatsDeLigne`, le même que l'automatique) ; le plus probable passe en tête et son
  // bouton est le seul en couleur — rien n'est posé tant qu'on n'a pas cliqué.
  function choisirEcritureForm(root, dossier, R, ligne) {
    const s = livresState;
    const jours = ((dossier.banque || {}).jours != null) ? dossier.banque.jours : KC.RELEVE_JOURS;
    const jug = KC.candidatsDeLigne(s.livre, R.id, ligne.id, { jours });
    const cle = c => c.ecritureId + '#' + c.ligne;
    const prefere = jug.meilleur ? cle(jug.meilleur) : '';
    const memeMontant = jug.libres.filter(c => KC.round3(c.montant - ligne.montant) === 0)
      .sort((a, b) => (cle(b) === prefere) - (cle(a) === prefere) || a.date.localeCompare(b.date));
    const autres = jug.libres.filter(c => KC.round3(c.montant - ligne.montant) !== 0);
    const jugement = !memeMontant.length ? ''
      : jug.niveau === 'certain' ? `Une seule écriture porte ce montant à ${pl(jours, 'jour')} près : c'est très probablement elle.`
        : jug.niveau === 'probable' ? 'La plus probable est en tête : son libellé partage le plus de mots avec celui de la banque. Rien n\'est posé tant que tu n\'as pas cliqué.'
          : jug.niveau === 'a-confirmer' ? 'Rien ne les départage — ni la date, ni le libellé : c\'est à toi de choisir.'
            : `Aucune à ${pl(jours, 'jour')} près de la banque : vérifie la date avant de rapprocher.`;
    const ligneHtml = c => `<tr><td class="nw">${esc(fmtJour(c.date))}</td><td class="tronq" title="${esc(c.libelle)}">${esc(c.libelle)}</td>
      <td class="nw">${esc(c.piece)}</td><td class="r nw">${esc(money(c.montant))}</td>
      <td class="actions"><button type="button" class="btn btn-sm${cle(c) === prefere ? ' btn-primary' : ''}" data-pick="${esc(c.ecritureId)}|${c.ligne}">Rapprocher</button></td></tr>`;
    modal(`<h2>Rapprocher ${esc(fmtJour(ligne.date))} · ${esc(money(ligne.montant))}</h2>
      <p class="small muted">${esc(ligne.libelle)}</p>
      <h3 class="sub-h">Du même montant · ${pl(memeMontant.length, 'écriture')}</h3>
      ${jugement ? `<p class="small muted" id="ce-jugement">${esc(jugement)}</p>` : ''}
      ${memeMontant.length ? `<div class="scroll-x"><table class="list compact"><tbody>${memeMontant.map(ligneHtml).join('')}</tbody></table></div>`
        : '<div class="empty mini">Aucune écriture du compte ' + esc(R.compte) + ' ne porte ce montant.</div>'}
      ${autres.length ? `<h3 class="sub-h">Les autres écritures du compte · ${pl(autres.length, 'écriture')}</h3>
        <div id="ce-autres"></div>` : ''}
      ${/* La fenêtre finit par le geste SUIVANT (7.27.0) : quand rien dans le livre ne porte le
            montant, ce qu'il reste à faire, c'est l'écrire — et ce bouton-là est alors le principal. */''}
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn ${memeMontant.length ? '' : 'btn-primary'}" id="ce-ecrire">Écrire l'écriture manquante…</button></div>`,
      (rootModal, close) => {
        // Cinq colonnes et un bouton par ligne : dans la fenêtre ordinaire de 580 px, « Rapprocher »
        // vivait derrière un défilement de côté — on voyait « R », pas le geste (vu au test humain).
        $('.modal', rootModal).classList.add('cab-moyen');
        $('#ce-ecrire', rootModal).onclick = () => { close(); ecrireDepuisBanque(root, dossier, R, ligne); };
        const brancherChoix = hote => $$('[data-pick]', hote).forEach(b => { b.onclick = async () => {
          const [ecritureId, i] = b.dataset.pick.split('|');
          try {
            const x = await api.rapprocher({ dossierId: dossier.id, annee: s.annee, releveId: R.id, ligneId: ligne.id, choix: { ecritureId, ligne: Number(i), niveau: 'certain', date: K.today() } });
            s.livre = x.livre; close(); drawLivres(root, dossier);
          } catch (e) { toast(plainError(e), 'error'); }
        }; });
        // (1.352.1) « Les autres écritures du compte » s'arrêtaient à 60 sans le dire, sous un titre qui en annonçait 800 :
        // celle qu'on cherchait pouvait ne jamais paraître. Elles se feuillettent, vingt-cinq à la fois.
        const PAR = 25; let page = 1;
        const dessinerAutres = () => {
          const hote = $('#ce-autres', rootModal);
          if (!hote) return;
          const pages = Math.max(1, Math.ceil(autres.length / PAR));
          page = Math.min(pages, Math.max(1, page));
          const debut = (page - 1) * PAR;
          hote.innerHTML = `<div class="scroll-x" style="max-height:230px"><table class="list compact"><tbody>${autres.slice(debut, debut + PAR).map(ligneHtml).join('')}</tbody></table></div>${
            pages > 1 ? `<div class="pager cl-pager"><button type="button" class="btn btn-sm" data-ce-pg="${page - 1}"${page <= 1 ? ' disabled' : ''}>← Précédent</button><span class="muted small">${debut + 1}–${Math.min(autres.length, debut + PAR)} sur ${autres.length}</span><button type="button" class="btn btn-sm" data-ce-pg="${page + 1}"${page >= pages ? ' disabled' : ''}>Suivant →</button></div>` : ''}`;
          brancherChoix(hote);
          $$('[data-ce-pg]', hote).forEach(b => { b.onclick = () => { page = Number(b.dataset.cePg); dessinerAutres(); }; });
        };
        brancherChoix(rootModal);
        dessinerAutres();
      });
  }

  // L'écriture proposée depuis une ligne non rapprochée. Elle arrive PRÉREMPLIE et jamais
  // enregistrée : la banque ne fait pas foi contre la pièce. Quand aucune règle ne reconnaît le
  // libellé, la contrepartie reste VIDE — verser d'office au 471 rangerait le doute dans un compte
  // que personne ne solde, et la question disparaîtrait sans avoir été posée.
  // (1.343.0) Le tiers qu'une réponse NOMME. Le client écrit comme il parle : « la Minoterie », pas « Minoterie du Cap Bon »
  // — chercher le nom entier ne trouvait rien, et la fenêtre s'ouvrait sur « 101 Capital social ». Dans l'ordre : le nom
  // entier ; le numéro d'une pièce du livre (« FA-0914 ») qui porte un tiers ; un mot du nom qu'aucun autre tiers ne porte
  // (« Sahel » nomme deux fournisseurs : il ne nomme personne). Deux réponses possibles, c'est aucune : on ne devine pas.
  const MOTS_VIDES_BQ = new Set(['societe', 'suarl', 'entreprise', 'etablissements', 'etablissement', 'groupe', 'tunisie', 'compagnie', 'bureau', 'cabinet', 'agence', 'services', 'service', 'commerce', 'general', 'generale', 'facture', 'cheque']);
  function tiersNommeBq(texte, ecritures) {
    const vus = new Map(), pieces = new Map();
    for (const e of ecritures) for (const l of (e.lignes || [])) {
      if (!l.tiers || !/^4[01]/.test(String(l.compte))) continue;
      if (!vus.has(l.tiers)) vus.set(l.tiers, String(l.compte));
      for (const ref of `${e.piece || ''} ${e.libelle || ''} ${l.libelle || ''}`.match(/[A-Za-z]{1,5}-?\d{3,}/g) || []) {
        const k = normSx(ref); if (!pieces.has(k)) pieces.set(k, new Set()); pieces.get(k).add(l.tiers);
      }
    }
    const seul = noms => (noms.length === 1 ? { nom: noms[0], compte: vus.get(noms[0]) } : null);
    const rep = normSx(texte);
    const entier = [...vus.keys()].filter(t => normSx(t).length >= 4 && rep.includes(normSx(t)));
    if (entier.length) return seul(entier);
    const parPiece = new Set();
    for (const ref of String(texte).match(/[A-Za-z]{1,5}-?\d{3,}/g) || []) for (const t of pieces.get(normSx(ref)) || []) parPiece.add(t);
    if (parPiece.size) return seul([...parPiece]);
    const motsDe = t => sansAccentsCl(t).split(/[^a-z0-9]+/).filter(m => m.length >= 5 && !MOTS_VIDES_BQ.has(m));
    const porteurs = new Map();
    for (const t of vus.keys()) for (const m of new Set(motsDe(t))) porteurs.set(m, (porteurs.get(m) || 0) + 1);
    const motsRep = new Set(sansAccentsCl(texte).split(/[^a-z0-9]+/));
    return seul([...vus.keys()].filter(t => motsDe(t).some(m => porteurs.get(m) === 1 && motsRep.has(m))));
  }

  function ecrireDepuisBanque(root, dossier, R, ligne) {
    const s = livresState;
    const table = Array.isArray(S.libelles) ? S.libelles : [];
    const brouillon = KC.ecritureProposee(ligne, table, { compte: R.compte, journal: 'BQ' });
    let contre = brouillon.lignes[1];
    // (1.221.0, l'épreuve d'un mois) La ligne demandée au client et répondue : sa réponse se lit DANS la fenêtre (elle
    // restait derrière), et le fournisseur ou le client qu'elle nomme propose son compte, avec son nom pour le lettrage.
    const qR = ((s.livre && s.livre.questions) || []).find(q => q.statut === 'repondue' && q.reponse && String(q.compte || '') === String(R.compte)
      && String(q.periode || '') === String(ligne.date).slice(0, 7) && KC.round3(Math.abs(Number(q.montant) || 0) - Math.abs(Number(ligne.montant) || 0)) === 0);
    const repTexte = qR ? String(qR.reponse.texte || '') : '';
    let tiersR = null;
    if (repTexte && !brouillon.regle) {
      const t = tiersNommeBq(repTexte, s.livre.ecritures || []);
      if (t) { tiersR = t; contre = { ...contre, compte: tiersR.compte, tiers: tiersR.nom }; }
    }
    // (1.385.8 ; issue 11, CABSAISIE-11) Le mois du relevé est validé : le serveur refusait au clic, en bas de l'écran,
    // hors de la fenêtre. La fenêtre le dit avant, date l'écriture du premier jour ouvert, et refuse sur sa case.
    const dateReleve = brouillon.date, fermee = motifPeriodeValidee(dateReleve);
    if (fermee) brouillon.date = premierJourOuvertSa();
    modal(`<h2>Écrire ${esc(fmtJour(ligne.date))} · ${esc(money(ligne.montant))}</h2>
      <p class="small muted">${esc(ligne.libelle)}</p>
      ${fermee ? `<div class="warn-box mb" id="bf-fermee">La période est validée jusqu'au ${esc(fmtJour(((s.livre || {}).exercice || {}).valideJusqua))} : l'écriture ne peut plus se dater du ${esc(fmtJour(dateReleve))}. Elle est proposée au ${esc(fmtJour(brouillon.date))}, premier jour ouvert ; la ligne du relevé se rapproche quand même.</div>` : ''}
      <div class="warn-box mb" id="bf-decl"${avisMoisDeclare(brouillon.date) ? '' : ' hidden'}>${avisMoisDeclare(brouillon.date)}</div>
      <div class="warn-box mb" id="bf-err" role="alert" hidden></div>
      ${repTexte ? `<div class="ok-box mb" id="bf-reponse"><b>${esc(contactBq(dossier) || 'Le client')} a répondu :</b> «\u00a0${esc(repTexte.trim().slice(0, 300)).replace(/(\w)-(?=\d)/g, '$1\u2011')}\u00a0»${tiersR ? `<br>Le compte ${esc(deFr(tiersR.nom))} (${esc(tiersR.compte)}) est proposé.` : ''}</div>`
      : brouillon.regle
        ? `<div class="ok-box mb">Le libellé contient « ${esc(brouillon.regle)} » : le compte ${esc(contre.compte)} est proposé.</div>`
        : `<div class="info-box mb">Aucune règle ne reconnaît ce libellé : choisis le compte. Pour que le prochain relevé le propose tout seul, coche « Proposer ce compte… ».</div>`}
      <form id="bf" class="grid-2">
        <label class="field">${lbl('Journal', 'bq.eJournal')}<select name="journal">${(() => { const js = ((s.livre && s.livre.journaux && s.livre.journaux.length) ? s.livre.journaux : KC.JOURNAUX_PAR_DEFAUT).filter(j => j.code !== 'AN'); const tous = !brouillon.journal || js.some(j => j.code === brouillon.journal) ? js : [{ code: brouillon.journal, libelle: '' }, ...js]; return tous.map(j => `<option value="${esc(j.code)}"${j.code === brouillon.journal ? ' selected' : ''}>${esc(j.code)}${j.libelle ? ` — ${esc(j.libelle)}` : ''}</option>`).join(''); })()}</select></label>
        <label class="field">${lbl('Date', 'bq.eDate')}<input type="date" name="date" value="${esc(brouillon.date)}"></label>
        <label class="field span-2">${lbl('Libellé', 'bq.eLibelle')}<input name="libelle" value="${esc(tiersR ? `${brouillon.libelle} · ${tiersR.nom}`.slice(0, 120) : brouillon.libelle)}"></label>
        <label class="field">${lbl('Compte ' + esc(R.compte), 'bq.eBanque')}<input value="${esc(money(ligne.montant))}" disabled></label>
        <label class="field obligatoire">${lbl('Contrepartie', 'bq.eContrepartie')}<input name="compte" value="${esc(contre.compte)}" placeholder="${Number(ligne.montant) >= 0 ? '411, ou tape « client »' : '627, ou tape « frais »'}">
          <small class="muted bf-nom" id="bf-nom">${esc(nomDeCompte()(contre.compte) || ' ')}</small></label>
        ${/* (1.390.288, essai A) La TVA comprise dans le montant : la règle « STEG » apprise mettait le TTC entier au 606, et
              chaque facture d'électricité était à reventiler à la main dans la grille. */''}${brouillon.regle ? '' : `<label class="field bf-seule">${lbl('TVA comprise', 'bq.eTva')}<span class="bqr-tva"><input name="tva" inputmode="decimal" placeholder="aucune" aria-label="Taux de TVA compris dans le montant, en %" style="width:7em"> %</span></label>`}
        <label class="field span-2 bf-t" hidden><span class="bf-tq">Quel fournisseur</span><input name="tiers" autocomplete="off" value="${esc(tiersR ? tiersR.nom : '')}" placeholder="Son nom"></label>
        ${['40', '41'].map(c => `<datalist id="bf-tiers-${c}">${tiersDuLivreSa().filter(t => t.compte.startsWith(c)).map(t => `<option value="${esc(t.nom)}">`).join('')}</datalist>`).join('')}
        ${brouillon.regle ? '' : `<div class="span-2 bf-retenir bf-seule"><label class="check">${/* 1.382.0 (issue 11, constat 16) : une règle est une décision, la case arrive décochée. */''}<input type="checkbox" name="retenir"> <span>Proposer ce compte aux lignes qui contiennent</span></label>
          <input name="motif" class="bf-motif" value="${esc(KC.motifDeLibelle(ligne.libelle))}" placeholder="STEG" aria-label="Mot retenu"></div>`}
        ${/* (1.390.394, N44) Une échéance de prêt (le capital et ses intérêts), une déclaration : la ligne se partage entre plusieurs
              comptes ici même. La première contrepartie prend toujours ce qui reste : l'écriture est juste à chaque frappe. */''}<div class="span-2 bf-parts" id="bf-parts"></div>
        <div class="span-2"><button type="button" class="cp-plus" id="bf-repartir">Partager avec un autre compte</button> <small class="muted" id="bf-reste"></small></div>
      </form>
      ${/* 10.14.1 — la TVA d'une facture payée par la banque se ventile APRÈS : la pièce arrive en
            brouillard, « Reprendre dans la grille » l'ouvre, et la ligne de banque reste rapprochée. */''}
      <p class="small muted">${brouillon.regle ? '' : 'Une TVA à récupérer ? Tape son taux dans <b>TVA comprise</b> : le hors taxe va à la contrepartie, la TVA à son compte, et la règle retenue la garde. '}Pour une ventilation plus fine, <b>Reprendre dans la grille</b> (onglet Saisie) : la ligne ${esc(R.compte)} reste rapprochée.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok">Créer le brouillard</button></div>`,
      (rootModal, close) => {
        // Le compte tapé se NOMME pendant la frappe, comme dans la grille : un 6061 qu'on croit
        // être l'électricité se voit avant d'être écrit. Seul l'intitulé se récrit (7.17.0).
        const nomC = nomDeCompte();
        // Un compte est un NUMÉRO (10.14.1, BANK-02) : « elec » tapé à sa place s'annonçait « compte
        // hors plan : il sera ajouté au plan », et l'enregistrement le refusait ensuite. Le mot sert
        // à CHERCHER — la liste propose les comptes par leur nom, plan de référence compris.
        const nomDe = c => !c ? ' ' : !/^\d{1,12}$/.test(c) ? 'un compte est un numéro : choisis-le dans la liste, par son nom ou son numéro'
          : (nomC(c) || KC.libelleDuPlan(c) ? `${nomC(c) || KC.libelleDuPlan(c)}${nomC(c) ? '' : ' — il entrera au plan du dossier'}` : 'ni dans le plan du dossier ni dans le plan de référence : vérifie le numéro');
        const champC = $('[name=compte]', rootModal);
        // Le curseur va dans la SEULE case à remplir (26/09) : le journal, la date et le libellé
        // viennent du relevé ; il se posait dans « Journal », et la frappe partait au mauvais endroit.
        if (!contre.compte) setTimeout(() => { try { champC.focus(); } catch (_) { /* rien */ } }, 0);
        // (1.390.394, N45) Un compte de fournisseurs (401) ou de clients (411) demande LEQUEL : écrit sans nom, le paiement ne
        // soldait la facture de personne, et il fallait repasser par la grille. Le nom que la banque écrit se propose ; un
        // compte tenu pour un seul tiers porte déjà le sien.
        const auLivre = (s.livre.ecritures || []).flatMap(e => e.lignes || []), nommeLu = tiersNommeBq(String(ligne.libelle || ''), s.livre.ecritures || []);
        const nomsSur = compte => [...new Set(auLivre.filter(l => String(l.compte) === compte && String(l.tiers || '').trim()).map(l => String(l.tiers).trim()))];
        const deTiers = compte => (/^4[01]1\d*$/.test(compte) ? (compte[1] === '0' ? 'fournisseur' : 'client') : '');
        const demanderTiers = (zone, compte) => {
          const sorte = deTiers(compte), champ = $('input', zone);
          zone.hidden = !sorte;
          if (!sorte) return;
          $('.bf-tq', zone).textContent = `Quel ${sorte}`;
          champ.setAttribute('list', `bf-tiers-${compte.slice(0, 2)}`);
          const noms = nomsSur(compte);
          // (1.390.397) Le nom posé ici suit le compte tant que la personne ne l'a pas tapé : corrigé de 4011001 en 4011002, le
          // paiement de BETA partait au nom d'ALPHA.
          if (!champ.value || champ.value === champ.dataset.pose) champ.dataset.pose = champ.value = noms.length === 1 && !/^4[01]10*$/.test(compte) ? noms[0] : nommeLu && nommeLu.compte.slice(0, 2) === compte.slice(0, 2) ? nommeLu.nom : '';
        };
        const tiersManque = (zone, compte) => (!deTiers(compte) || $('input', zone).value.trim() || !(/^4[01]10*$/.test(compte) || nomsSur(compte).length > 1) ? ''
          : `Quel ${deTiers(compte)} ? Sans son nom, ce ${sortieBf ? 'paiement' : 'versement'} ne solderait la facture de personne.`);
        const sortieBf = Number(ligne.montant) < 0, zTiers = $('.bf-t', rootModal);
        const direCompte = () => { $('#bf-nom', rootModal).textContent = nomDe(champC.value.trim()); demanderTiers(zTiers, champC.value.trim()); };
        champC.addEventListener('input', direCompte);
        demanderTiers(zTiers, champC.value.trim());
        const champD = $('[name=date]', rootModal), zDecl = $('#bf-decl', rootModal);
        if (champD && zDecl) champD.addEventListener('input', () => { const avis = avisMoisDeclare(champD.value); zDecl.hidden = !avis; zDecl.innerHTML = avis; });
        // (1.390.92, revue du 30/11, UXC-4) Le compte de banque du relevé n'est jamais sa propre contrepartie : « BIAT » dans
        // le libellé proposait le 532 en tête, et la ligne s'écrivait 532 contre 532, « rapprochée », sans bouger le livre.
        const planSansBanque = () => KC.comptesProposables(s.livre.plan || []).filter(c => String(c.compte) !== String(R.compte));
        suggererCompte(champC, planSansBanque, direCompte, () => ligne.libelle);
        // (1.390.394, N44) Les autres contreparties. Un montant négatif passe de l'autre côté : la retenue gardée sur un loyer.
        const zParts = $('#bf-parts', rootModal), total = Math.round(Math.abs(Number(ligne.montant) || 0) * 1000);
        const parts = () => $$('.bf-part', zParts).map(el => ({ el, compte: $('.bf-pc', el).value.trim(), millimes: Math.round(lireMontant($('.bf-pm', el).value) * 1000) }));
        const reste = () => total - parts().reduce((t, p) => t + p.millimes, 0);
        const direReste = () => {
          const n = parts().length;
          $('#bf-reste', rootModal).textContent = n ? `La première contrepartie prend le reste : ${money(reste() / 1000)}.${brouillon.lignes.length > 2 ? ' La TVA de la règle n\'est plus comptée : ajoute-la comme une part si elle se récupère.' : ''}` : '';
          // La TVA comprise et la règle retenue ne valent que pour une contrepartie seule.
          $$('.bf-seule', rootModal).forEach(z => { z.hidden = n > 0; });
        };
        $('#bf-repartir', rootModal).onclick = () => {
          const el = document.createElement('div');
          el.className = 'bf-part';
          el.innerHTML = `<label class="field">Autre contrepartie<input class="bf-pc" placeholder="${Number(ligne.montant) < 0 ? '651, ou tape « intérêts »' : '707, ou tape « ventes »'}"><small class="muted bf-pn">&nbsp;</small></label>
            <label class="field">Son montant<input class="bf-pm num" inputmode="decimal" placeholder="0,000"></label><button type="button" class="btn btn-ghost bf-px" aria-label="Retirer cette contrepartie">Retirer</button>
            <label class="field bf-pt" hidden><span class="bf-tq">Quel fournisseur</span><input autocomplete="off" placeholder="Son nom"></label>`;
          zParts.appendChild(el);
          const c = $('.bf-pc', el), dire = () => { $('.bf-pn', el).textContent = nomDe(c.value.trim()); demanderTiers($('.bf-pt', el), c.value.trim()); };
          c.addEventListener('input', dire);
          suggererCompte(c, planSansBanque, dire, () => ligne.libelle);
          $('.bf-pm', el).addEventListener('input', direReste);
          $('.bf-px', el).onclick = () => { el.remove(); direReste(); };
          direReste(); c.focus();
        };
        $('#ok', rootModal).onclick = async () => {
          const v = n => (($(`[name=${n}]`, rootModal) || {}).value || '').trim();
          const compte = v('compte');
          const mv = motifPeriodeValidee(v('date'));
          if (mv) { const z = $('#bf-err', rootModal); z.textContent = mv; z.hidden = false; const cd = $('[name=date]', rootModal); if (cd) cd.focus(); return; }
          if (!compte) return refus($('[name=compte]', rootModal), 'Choisis le compte de contrepartie : sans lui, l\'écriture ne s\'enregistre pas.');
          if (!/^\d{1,12}$/.test(compte)) return refus($('[name=compte]', rootModal), `« ${compte} » n'est pas un numéro de compte : cherche-le par son nom dans la liste qui s'ouvre sous la case.`);
          if (compte === String(R.compte)) return refus($('[name=compte]', rootModal), `La contrepartie ne peut pas être le compte ${compte} lui-même : l'écriture ne bougerait pas la banque. Choisis ce que la ligne paie ou encaisse — l'emprunt, les frais bancaires, le client, le fournisseur…`);
          const P = parts();
          for (const p of P) {
            const cc = $('.bf-pc', p.el), cm = $('.bf-pm', p.el);
            if (!/^\d{1,12}$/.test(p.compte)) return refus(cc, p.compte ? `« ${p.compte} » n'est pas un numéro de compte : cherche-le par son nom dans la liste qui s'ouvre sous la case.` : 'Choisis le compte de cette part, ou retire-la.');
            if (p.compte === String(R.compte)) return refus(cc, `Le compte ${p.compte} est la banque de ce relevé : choisis ce que cette part paie ou encaisse.`);
            if (!p.millimes) return refus(cm, `Écris le montant de cette part (par exemple 123,456), ou retire-la.`);
            const mt = tiersManque($('.bf-pt', p.el), p.compte);
            if (mt) return refus($('.bf-pt input', p.el), mt);
          }
          const sansTiers = tiersManque(zTiers, compte);
          if (sansTiers) return refus($('input', zTiers), sansTiers);
          // Le nom se pose sur sa ligne, avec la fiche que le livre connaît déjà à ce nom.
          const leTiers = (zone, c) => {
            const nom = deTiers(c) ? $('input', zone).value.trim() : '', connu = nom && tiersDuLivreSa().find(t => t.compte.slice(0, 2) === c.slice(0, 2) && sansAccentsCl(t.nom) === sansAccentsCl(nom));
            return !nom ? {} : { tiers: connu ? connu.nom : nom, ...(connu && connu.tiersId ? { tiersId: connu.tiersId } : {}) };
          };
          if (P.length && !reste()) return refus($('.bf-pm', P[0].el), `Les autres contreparties prennent toute la ligne : il ne reste rien pour le ${compte}. Corrige un montant, ou retire une part.`);
          const cocheR = P.length ? null : $('[name=retenir]', rootModal);
          if (cocheR && cocheR.checked && v('motif') && !KC.motifDeLibelle(v('motif'))) {
            return refus($('[name=motif]', rootModal), `« ${v('motif')} » se trouve sur trop de lignes de relevé pour décider d'un compte : garde un mot propre à ce tiers (STEG, SONEDE, le nom du client…), ou décoche.`);
          }
          const ec = {
            ...brouillon, journal: v('journal') || 'BQ', date: v('date'), libelle: v('libelle'),
            lignes: [{ ...brouillon.lignes[0], libelle: v('libelle') }, (({ tiers, ...c }) => ({ ...c, compte, libelle: v('libelle'), ...(tiers && compte === (tiersR || {}).compte ? { tiers } : {}), ...leTiers(zTiers, compte) }))(contre)]
          };
          // La règle du libellé porte parfois une TVA (une troisième ligne) : elle reste tant que le
          // compte proposé est gardé. Un autre compte choisi à la main reprend le montant entier.
          // (1.390.288) La TVA comprise tapée : hors taxe à la contrepartie, la TVA au compte du rôle (déductible à la sortie,
          // collectée à l'entrée), au millime comme une règle (la TVA est le reste) ; le taux vient de la frappe, rien en dur.
          const tTape = v('tva') && !P.length ? Number(v('tva').replace(',', '.')) : 0;
          if (v('tva') && !P.length && !(tTape > 0 && tTape < 100)) return refus($('[name=tva]', rootModal), `« ${v('tva')} » n'est pas un taux : tape le pourcentage de TVA compris dans le montant (par exemple 19), ou laisse vide.`);
          const sortie = Number(ligne.montant) < 0;
          const cTva = tTape ? compteRoleCl(s.livre, sortie ? 'tvaDeductible' : 'tvaCollectee') : '';
          if (tTape && !cTva) return refus($('[name=tva]', rootModal), `Le plan du dossier n'a pas de compte de TVA ${sortie ? 'déductible' : 'collectée'} : ajoute-le au plan, ou laisse la TVA vide.`);
          const tvaRegle = tTape ? { taux: String(tTape), compte: String(cTva) } : null;
          if (tvaRegle) {
            const aT = Math.abs(KC.round3(Number(ligne.montant) || 0)), tv = KC.round3(aT - KC.round3(aT / (1 + tTape / 100))), ht = KC.round3(aT - tv);
            const sens = x => (sortie ? { debit: x, credit: 0 } : { debit: 0, credit: x });
            ec.lignes = [ec.lignes[0], { ...ec.lignes[1], ...sens(ht) }, { compte: String(cTva), libelle: `TVA ${String(tTape).replace('.', ',')} % · ${v('libelle')}`, ...sens(tv) }];
          }
          const tvaR = tvaRegle ? [] : brouillon.lignes.slice(2);
          if (P.length) {
            // Chaque part de son côté (au débit quand l'argent sort) ; négative, de l'autre.
            const cote = x => (sortie === (x > 0) ? { debit: Math.abs(x) / 1000, credit: 0 } : { debit: 0, credit: Math.abs(x) / 1000 });
            ec.lignes = [ec.lignes[0], { ...ec.lignes[1], ...cote(reste()) }, ...P.map(p => ({ compte: p.compte, libelle: v('libelle'), ...leTiers($('.bf-pt', p.el), p.compte), ...cote(p.millimes) }))];
          } else if (tvaR.length && !tiersR && compte === brouillon.lignes[1].compte) ec.lignes.push(...tvaR);
          else if (tvaR.length) { const bq = ec.lignes[0]; ec.lignes[1] = { ...ec.lignes[1], debit: bq.credit, credit: bq.debit }; }
          delete ec.aChoisir; delete ec.regle;
          let ecrite = false;
          try {
            const suivante = suivanteBq(dossier, R, ligne.id);
            const r = await api.saisir(dossier.id, s.annee, ec);
            s.livre = r.livre; ecrite = true;
            // Le mot RETENU se voit et se corrige dans la fenêtre (10.14.1) : le moteur propose le plus
            // long qui ne soit pas un mot bancaire (`motifDeLibelle`) — « FACTURE » retenu à la place de
            // « STEG » faisait proposer 606 sur le virement d'un client.
            const coche = cocheR;
            if (coche && coche.checked) {
              const mot = v('motif').toUpperCase();
              if (mot) {
                const table2 = (Array.isArray(S.libelles) ? S.libelles : []).filter(x => x.motif !== mot).concat([{ motif: mot, compte, ...(tvaRegle ? { tva: tvaRegle } : {}) }]);
                S = await api.saveBanque({ libelles: table2 });
              }
            }
            // L'écriture créée rapproche la ligne du même geste : la laisser « sans réponse » après
            // l'avoir écrite ferait recommencer le travail au relevé suivant.
            const idx = (r.livre.ecritures || []).find(x => x.id === r.id);
            if (idx) {
              const x = await api.rapprocher({ dossierId: dossier.id, annee: s.annee, releveId: R.id, ligneId: ligne.id, choix: { ecritureId: r.id, ligne: 0, niveau: 'certain', date: K.today() } });
              s.livre = x.livre;
            }
            // (1.343.0) Comme « Rapprocher » : la ligne suivante est choisie, et ce qui s'est fait s'annonce DANS la carte, là
            // où l'on travaille — un message en bas de l'écran laissait le panneau sur la ligne qu'on venait de finir.
            close();
            banqueState.sel = suivante; banqueState.cherche = ''; delete banqueState.choix[ligne.id]; banqueState.coches.delete(ligne.id);
            banqueState.annonce = { sel: suivante, msg: `${ligne.libelle ? `« ${String(ligne.libelle).slice(0, 40)} » : ` : ''}brouillard créé ${P.length ? `aux comptes ${[compte, ...P.map(p => p.compte)].join(', ')}` : `au compte ${compte}`} et rapproché${suivante && suivante !== ligne.id ? ' ; la ligne suivante est choisie.' : '.'}`, defaire: null };
            drawLivres(root, dossier);
          } catch (e) {
            // (1.390.385, N22) L'écriture est entrée, la suite non (le réseau, une ligne prise entre-temps) : refaire le geste
            // l'écrirait une seconde fois. La fenêtre se ferme et dit ce qui reste à faire.
            if (ecrite) { close(); drawLivres(root, dossier); toast(`Le brouillard est créé, mais pas rapproché : ${plainError(e)} Choisis-le en face de la ligne.`, 'error'); return; }
            const z = $('#bf-err', rootModal); if (z) { z.textContent = plainError(e); z.hidden = false; } else toast(plainError(e), 'error'); }
        };
      });
  }

  // (1.209.0, maquette « importer le relevé ») L'import est une page de la Banque, plus une fenêtre : le fichier lu, les
  // colonnes reconnues, « Avant d'importer » (la période, le solde de début contre la fin du relevé d'avant, début +
  // mouvements = fin, aucun doublon), et un mois qui manque se dit AVANT que rien n'entre.
  function releveForm(root, dossier) {
    banqueState.importer = true; banqueState.etat = ''; banqueState.regles = '';
    drawLivres(root, dossier);
  }
  // (1.216.0) Ce que contient une colonne d'un relevé, deviné à son titre (« DATE OPER », « LIBELLE OPERATION », « MONTANT »…).
  const sansAccentBq = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function devinerColonnesBq(entetes) {
    const g = {};
    const regles = [['date', /\bdate\b|\bjour\b/], ['libelle', /libell|designation|operation|intitul|description|motif/], ['debit', /\bdebit\b|sortie/], ['credit', /\bcredit\b|entree/],
      ['montant', /montant|amount|somme/], ['reference', /\bref|piece|numero|\bn[o°]\b/], ['solde', /solde|balance/]];
    entetes.forEach((e, i) => { const t = sansAccentBq(e); const r = regles.find(([k, re]) => g[k] == null && re.test(t)); if (r) g[r[0]] = i; });
    if (g.debit != null || g.credit != null) delete g.montant;
    delete g.solde;
    return g;
  }
  // Le choix des colonnes comme la maquette : un menu au-dessus de chaque colonne du fichier, son titre et ce que SkanFact
  // y a compris dessous, les trois premières lignes, et ce qui a été compris en une phrase.
  const titresBq = ent => (ent || []).map(e => sansAccentBq(String(e == null ? '' : e)).trim());
  function colonnesReleveBq(lu, banque) {
    const ent = lu.entetes || [], assoc = lu.assoc || {};
    const ou = i => Object.keys(assoc).find(k => Number(assoc[k]) === i) || (/solde|balance/.test(sansAccentBq(ent[i])) ? 'solde' : '');
    const CH = [['', 'Ignorée'], ['date', 'Date'], ['libelle', 'Libellé'], ['montant', 'Montant (−/+)'], ['debit', 'Débit'], ['credit', 'Crédit'], ['reference', 'Référence'], ['solde', 'Solde']];
    const sous = { date: 'jj/mm/aaaa', montant: 'virgule, 3 décimales', solde: 'sert au contrôle', debit: 'sorties', credit: 'entrées' };
    const rg = lu.rangees || [];
    const t = rg.findIndex(r => r.map(x => String(x).trim()).join('|') === ent.map(x => String(x).trim()).join('|'));
    const corps = rg.slice(t + 1).filter(r => r.some(x => String(x).trim()));
    const reste = Math.max(0, (lu.nRangees || 0) - (t + 1) - 3);
    const l = lu.lignes || [];
    const compris = l.length && !lu.motif ? `<div class="bqc-ok">${svgBq(BQ_IC.ok, 14)}<span>Compris : ${pl(l.length, 'mouvement')} du ${esc(fmtJour(l[0].date).slice(0, 5))} au ${esc(fmtJour(l[l.length - 1].date).slice(0, 5))}${assoc.montant != null ? ' · <b>une seule colonne de montant</b>, le signe dit le sens' : ' · <b>un débit et un crédit</b>'}</span></div>` : '';
    return `<div class="bqc" id="rv-colonnes"><div class="bqc-et"><span class="on">1</span><b>Dis ce que contient chaque colonne</b><i>·</i><span>2</span><span class="mu">Vérifier avant d'importer</span></div>
      <div class="scroll-x"><table class="bqc-t"><thead><tr>${ent.map((e, i) => { const v = ou(i); return `<th><label class="bqc-sel${v ? '' : ' ig'}">${svgBq(BQ_IC.chev, 12)}<select data-col-i="${i}" aria-label="La colonne « ${esc(e || 'sans titre')} »">${CH.map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label><small class="mono">« ${esc(e || '—')} »</small>${sous[v] ? `<small class="bqc-s">${sous[v]}</small>` : ''}</th>`; }).join('')}</tr></thead>
      <tbody>${corps.slice(0, 3).map(r => `<tr>${ent.map((_, i) => { const v = ou(i); return `<td class="${v === '' ? 'ig' : ''}${['montant', 'debit', 'credit', 'solde'].includes(v) ? ' r' : ''}${v === 'libelle' ? ' mono' : ''}">${esc(String(r[i] == null ? '' : r[i]))}</td>`; }).join('')}</tr>`).join('')}
      ${reste ? `<tr><td colspan="${ent.length}" class="mu">… et ${pl(reste, 'autre ligne', 'autres lignes')}</td></tr>` : ''}</tbody></table></div>
      ${compris}
      <div class="cp-gestes"><button type="button" class="btn btn-primary" id="rv-relire">${banque ? 'Retenir ce modèle et continuer' : 'Lire avec ces colonnes'}</button></div>
      <p class="mu bqc-n">${banque ? `Le modèle se retient pour ${esc(banque)}, dans tous les dossiers du cabinet : le prochain relevé s'importe sans cette étape.` : 'Nomme la banque au-dessus : ses colonnes seront retenues pour le prochain relevé.'}</p></div>`;
  }
  function releveFormDans(page, root, dossier) {
    const s = livresState;
    const banques = (S.banques && typeof S.banques === 'object') ? S.banques : {};
    const comptes = (s.livre.plan || []).map(c => c.compte).filter(c => /^5/.test(c)).sort();
    const defaut = (dossier.banque || {}).compte || comptes[0] || compteRoleCl(livresState.livre, 'banque') || compteAuPlan(livresState.livre, '532');
    let lu = null;
    const fermer = () => { banqueState.importer = false; drawLivres(root, dossier); };
    // (1.215.0, la maquette) Le relevé attendu se nomme (celui du mois qui suit le dernier de ce compte) ; la page a deux
    // colonnes : le fichier et ce qu'il dit à gauche, « Avant d'importer » à droite, qui liste d'avance ce qui sera vérifié.
    const derR = (s.livre.releves || []).filter(r => r.compte === defaut && r.au).sort((x, y) => String(x.au).localeCompare(String(y.au))).pop();
    const attendu = derR ? moisSuivant(String(derR.au).slice(0, 7)) : '';
    const courant = (s.livre.releves || []).find(r => r.id === banqueState.releve);
    const nomBq = (dossier.banque || {}).banque || (derR || {}).banque || '';
    page.innerHTML = `<div class="bq-h"><div><b id="rv-titre">${attendu ? `Importer le relevé ${esc(deMois(attendu))}` : 'Importer un relevé'} · ${esc(defaut)}${nomBq ? ` ${esc(nomBq)}` : ''}</b><span class="mu" id="rv-sous">rien n'entre avant que tu aies vu ce que SkanFact a compris</span></div>
        <button type="button" class="btn btn-sm btn-ghost" data-close>${courant && courant.au ? `Retour à ${esc(moisLong(String(courant.au).slice(0, 7)))}` : 'Retour au relevé'}</button></div>
      <div id="rv-trou-z"></div>
      <div class="bqi-2">
        <div class="bqi-g">
          <div class="bqi-fic"><span class="bqi-fic-ic" aria-hidden="true">${svgBq(BQ_IC.importer || '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>', 20)}</span>
            <div><b>Le fichier du relevé</b><span id="rv-etat" class="small muted">Excel ou CSV, tel que la banque le donne : rien à retoucher.</span></div>
            <button type="button" class="btn btn-sm btn-primary" id="rv-fichier">Choisir le fichier…</button></div>
          <form id="rv" class="grid-2 bqi-f">
            <label class="field obligatoire">${lbl('Compte bancaire', 'bq.rCompte')}
              <input name="compte" value="${esc(defaut)}" list="rv-comptes" placeholder="532">
              <datalist id="rv-comptes">${comptes.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
            <label class="field">${lbl('Banque', 'bq.rBanque')}<input name="banque" value="${esc(nomBq)}" list="rv-banques" placeholder="Le nom, pour retenir ses colonnes">
              <datalist id="rv-banques">${Object.keys(banques).map(b => `<option value="${esc(b)}">`).join('')}</datalist></label>
            <label class="field">${lbl('Solde au début (DT)', 'bq.rDebut')}<input name="debut" class="num montant" inputmode="decimal" value="0,000">
              <span class="small muted" id="rv-debut-hint"></span></label>
            <label class="field">${lbl('Solde à la fin (DT)', 'bq.rFin')}<input name="fin" class="num montant" inputmode="decimal" value="" placeholder="écrit sur le relevé">
              <span class="small muted" id="rv-fin-hint"></span></label>
          </form>
          <div id="rv-apercu"></div>
          <p class="small muted bqi-n">Les lignes au-dessus du tableau et les lignes de solde sont reconnues, et les soldes que le relevé écrit se reportent seuls. Les colonnes se reconnaissent à leur titre (Date, Libellé, Débit, Crédit…) ; une banque nouvelle, tu les nommes une fois, SkanFact s'en souvient.</p>
        </div>
        <div class="bqi-d">
          <div id="rv-avant"><div class="bqi-av bqi-av-vide"><b>Avant d'importer</b><ul>
            <li class="mu"><span>La période du relevé${attendu ? `, ${esc(moisLong(attendu))} attendu` : ''}</span></li>
            <li class="mu"><span>Le solde de début est la fin du relevé d'avant${derR ? ` (${esc(money(derR.soldeFin))} au ${esc(fmtJour(derR.au))})` : ''}</span></li>
            <li class="mu"><span>Début + mouvements = la fin du relevé : aucune ligne ne manque</span></li>
            <li class="mu"><span>Aucune ligne n'est déjà importée</span></li></ul>
            <p class="small muted">Tout se vérifie dès que le fichier est choisi.</p></div></div>
          <div class="cp-gestes"><button class="btn btn-primary" id="ok" disabled>Importer</button><button class="btn" data-close>Annuler</button></div>
          <p class="small muted">Un relevé importé se retire tant qu'aucune de ses lignes n'est rapprochée.</p>
        </div>
      </div>`;
    $$('[data-close]', page).forEach(b => { b.onclick = fermer; });
    ((rootModal, close) => {
        const etat = $('#rv-etat', rootModal), apercu = $('#rv-apercu', rootModal), ok = $('#ok', rootModal);
        const v = n => (($(`[name=${n}]`, rootModal) || {}).value || '').trim();
        // Le solde de DÉPART se propose depuis le livre (T-04) : le solde du compte choisi, la
        // veille de la première ligne du relevé. Un relevé ne commence quasiment jamais à zéro, et
        // « 0 » passait le bouclage tout en rendant l'écart de rapprochement faux. La proposition
        // est NOMMÉE (« d'après le livre ») et cède la place à ce qu'on tape.
        const champDebut = $('[name=debut]', rootModal), hint = $('#rv-debut-hint', rootModal);
        let debutTouche = false, finTouche = false;
        if (champDebut) champDebut.addEventListener('input', () => { debutTouche = true; });
        // (1.384.6, issue 11, CABSAISIE-22) Changer de compte bancaire : le « Solde au début » proposé était celui de
        // l'ancien compte. Il se recalcule, sauf si on l'a tapé soi-même.
        const champCompte = $('[name=compte]', rootModal);
        if (champCompte) champCompte.addEventListener('change', () => {
          if (debutTouche || !champDebut) return;
          champDebut.value = ''; if (hint) hint.textContent = '';
          if (lu && (lu.lignes || []).length) montrer();
        });
        const champFin = $('[name=fin]', rootModal), hintFin = $('#rv-fin-hint', rootModal);
        // Le verdict se lit PENDANT la frappe dès qu'il tombe juste (10.14.1) : la bulle promettait
        // « l'écart s'écrit sous la case », et on ne l'apprenait qu'en cliquant « Importer ». Tant que
        // ça ne tombe pas juste, rien de rouge (un chiffre à moitié tapé n'est pas une faute), et le
        // montant ATTENDU ne s'écrit jamais : on le recopierait, et le contrôle ne prouverait plus rien.
        // UNE fonction pour la frappe et pour des soldes LUS dans le fichier : lus tous les deux, la
        // fenêtre disait « lu dans le relevé » sans dire s'ils tombaient juste — la seule chose que le
        // débutant voulait savoir (vu au guide, 10.14.1). Lus et faux, les lignes du fichier ne font
        // pas le compte de la banque : c'est dit, sans rouge (le refus viendra à l'import, avec l'écart).
        const verdictFin = source => {
          if (!hintFin) return;
          // Le verdict juge le BOUCLAGE : sans compte, `releveValide` refuse avant de compter, et le
          // verdict ne pouvait jamais dire « juste » (vu au guide, 10.14.1). Le compte manquant a son
          // propre refus, à l'import.
          const juste = !!(lu && (lu.lignes || []).length && v('fin') && KC.releveValide({ compte: v('compte') || compteRoleCl(livresState.livre, 'banque') || compteAuPlan(livresState.livre, '532'),
            soldeDebut: KC.nombreDepuisCsv(v('debut')), soldeFin: KC.nombreDepuisCsv(v('fin')), lignes: lu.lignes }).ok);
          // Lu dans le fichier, la phrase tient sur UNE ligne : sur deux, elle poussait « Choisir le
          // fichier… » au moment où le relevé se lisait (H-E1).
          if (juste) { hintFin.className = 'small ok-inline'; hintFin.textContent = source ? source + ' · ✓ ça tombe juste' : '✓ Ça tombe juste : début + mouvements = fin, aucune ligne ne manque.'; }
          else if (source) { hintFin.className = 'small muted'; hintFin.textContent = source + ' — mais début + mouvements ne donne pas cette fin : une ligne manque peut-être au fichier.'; }
          // (1.384.6, issue 11, CABSAISIE-22) Une fin tapée qui ne tombe pas juste : l'écart se chiffre, il ne se devine pas.
          else if (lu && (lu.lignes || []).length && v('fin')) {
            const attendu = KC.round3(KC.nombreDepuisCsv(v('debut')) + lu.lignes.reduce((a, l) => a + l.montant, 0));
            const ecart = KC.round3(KC.nombreDepuisCsv(v('fin')) - attendu);
            hintFin.className = 'small err-inline';
            hintFin.textContent = `début + mouvements donne ${money(attendu)} : ${money(Math.abs(ecart))} d'écart avec cette fin`;
          }
          else { hintFin.className = 'small muted'; hintFin.textContent = 'recopie le solde de fin écrit sur le relevé'; }
        };
        if (champFin) champFin.addEventListener('input', () => { finTouche = true; verdictFin(''); });
        [champDebut, champFin].forEach(c => { if (c) c.addEventListener('input', () => { if (lu && (lu.lignes || []).length) montrer(); }); });
        // Les soldes que le RELEVÉ écrit (10.14.1, IMP-01) passent avant ceux du livre : ce sont les
        // chiffres de la banque, ceux que la fenêtre demandait de recopier du papier. Ce qu'on a
        // tapé soi-même n'est jamais écrasé.
        const soldesLus = () => {
          const so = (lu && lu.soldes) || {};
          let finLue = false, debutLu = false;
          if (champFin && !finTouche) {
            if (so.fin != null) { champFin.value = montantChamp(so.fin) || '0'; finLue = true; }
            else if (hintFin) { hintFin.className = 'small muted'; hintFin.textContent = 'le fichier ne l\'écrit pas : recopie-le depuis le relevé papier ou PDF'; }
          }
          if (champDebut && !debutTouche && so.debut != null) {
            champDebut.value = montantChamp(so.debut) || '0';
            if (hint) hint.textContent = 'lu dans le relevé';
            debutLu = true;
          }
          // Le verdict APRÈS les deux soldes : jugé avant le début, il comparait la fin à un 0.
          if (finLue) verdictFin('lu dans le relevé');
          // (1.390.111, revue du 30/11, N1 de #11) Une fin TAPÉE se rejuge sur le fichier qu'on vient de choisir : l'écart
          // de l'ancien fichier restait écrit en rouge sous la case.
          else if (finTouche) verdictFin('');
          return debutLu;
        };
        const proposerDebut = lignes => {
          if (soldesLus()) return;
          if (!champDebut || debutTouche || !lignes.length) return;
          const compte = v('compte'), premiere = lignes.map(l => l.date).filter(Boolean).sort()[0];
          if (!compte || !premiere) return;
          // (1.209.0) Un relevé de ce compte avant celui-ci : son solde de fin est le début de celui-ci (le chiffre de la
          // banque, pas celui du livre, que les lignes pas encore écrites décalent).
          // (1.390.128, revue du 30/11, CABSAISIE-22) Un relevé qui finit le jour où le suivant commence est bien le précédent
          // (la ligne commune est dite « en double ») : `<` le sautait, et proposait la fin du relevé d'avant lui.
          const prec = (s.livre.releves || []).filter(r => r.compte === compte && r.au && r.au <= premiere).sort((x, y) => String(x.au).localeCompare(String(y.au))).pop();
          if (prec && prec.soldeFin != null) {
            champDebut.value = montantChamp(Number(prec.soldeFin)) || '0';
            if (hint) hint.textContent = `la fin du relevé du ${fmtJour(prec.au)}`;
            return;
          }
          const avant = KC.lignesBancaires(s.livre, compte).filter(c => c.date < premiere);
          const solde = KC.round3(avant.reduce((a, c) => a + c.montant, 0));
          champDebut.value = montantChamp(solde) || '0';
          // Le solde s'arrête AVANT la première ligne : c'est celui du soir de la veille. « au 02/10
          // (veille de la première ligne) » sous une première ligne du 02/10 se contredisait.
          if (hint) hint.textContent = `d'après le livre : ${money(solde)} au soir du ${fmtJour(KC.ajouterJoursIso(premiere, -1))}, veille de la première ligne`;
        };
        let forcer = false;
        // Les contrôles d'avant l'import, recalculés à chaque frappe d'un solde. Rend les mois sans relevé entre le dernier
        // relevé de ce compte et ce fichier (vides : rien ne manque).
        const controlesImport = lignes => {
          const zone = $('#rv-avant', rootModal);
          const dates = lignes.map(l => l.date).filter(Boolean).sort();
          const du = dates[0] || '', au = dates[dates.length - 1] || '';
          const compte = v('compte') || defaut;
          const autres = (s.livre.releves || []).filter(r => r.compte === compte);
          const prec = autres.filter(r => r.au && du && r.au <= du).sort((x, y) => String(x.au).localeCompare(String(y.au))).pop();
          const trou = [];
          if (prec && du) { for (let m = moisSuivant(String(prec.au).slice(0, 7)); m < du.slice(0, 7); m = moisSuivant(m)) trou.push(m); }
          const debut = KC.nombreDepuisCsv(v('debut')), fin = v('fin') ? KC.nombreDepuisCsv(v('fin')) : null;
          const cle = l => `${l.date}|${KC.round3(Number(l.montant) || 0)}|${String(l.libelle || '').trim().toLowerCase()}`;
          const deja = new Set(autres.flatMap(r => (r.lignes || []).map(cle)));
          const doubles = lignes.filter(l => deja.has(cle(l))).length;
          const juste = fin != null && KC.releveValide({ compte, soldeDebut: debut, soldeFin: fin, lignes }).ok;
          const ok = t => `<li class="ok">${svgBq(BQ_IC.ok, 14)}<span>${t}</span></li>`, ko = t => `<li class="ko">${svgBq(BQ_IC.alerte, 14)}<span>${t}</span></li>`;
          const sous = $('#rv-sous', rootModal);
          if (sous) sous.textContent = `${String(lu.fichier || '').split(/[\\/]/).pop()} · ${pl(lignes.length, 'mouvement')}${du ? ` · du ${fmtJour(du)} au ${fmtJour(au)}` : ''}`;
          const contact = contactBq(dossier) || 'le client';
          // La boîte du mois manquant ne se redessine que si elle change : la frappe d'un solde la redessinait, et le clic
          // sur « L'importer quand même » tombait sur une boîte déjà remplacée.
          // (1.218.0, maquette « bqimportko ») Le refus prend la page : rien n'est importé, les trois mois côte à côte
          // (le dernier importé, le trou, ce fichier), ce qui a été vérifié, et ce qui débloque.
          const banqueNom = v('banque');
          const htmlTrou = (trou.length && !forcer ? `<div class="bqk" id="rv-trou"><div class="bqk-t"><span class="bqx">${svgBq(BQ_IC.alerte, 18)}</span><div><b>Ce relevé est celui ${esc(deMois(du.slice(0, 7)))} : ${trou.length > 1 ? `${esc(trou.map(m => moisLong(m)).join(', '))} manquent` : `celui ${esc(deMois(trou[0]))} manque`}</b>
                <p>Rien n'est importé. Le livre de la banque se rapproche mois après mois : ${trou.length > 1 ? 'des mois sautés laisseraient' : 'un mois sauté laisserait'} un trou que personne ne verrait.</p></div></div>
              <div class="bqk-f"><div><small>Dernier relevé importé</small><b>${esc(moisLong(String(prec.au).slice(0, 7)))} · fin ${esc(money(prec.soldeFin))}</b><small>du ${esc(fmtJour(prec.du))} au ${esc(fmtJour(prec.au))}</small></div>
                <div class="trou"><small>${esc(cap(trou.map(m => moisLong(m)).join(', ')))}</small><b>pas encore importé</b></div>
                <div><small>Ce fichier</small><b>${esc(moisLong(du.slice(0, 7)))} · ${esc(pl(lignes.length, 'mouvement'))}</b><small>du ${esc(fmtJour(du))} au ${esc(fmtJour(au))}</small></div></div>
              <ul class="bqk-ok"><li>${svgBq(BQ_IC.ok, 14)}<span>le fichier est bien un relevé${banqueNom ? ` ${esc(deBanqueBq(banqueNom))}` : ''}, ${esc(compte)}</span></li>
                ${doubles ? `<li class="ko">${svgBq(BQ_IC.alerte, 14)}<span>${esc(pl(doubles, 'ligne déjà importée', 'lignes déjà importées'))}</span></li>` : `<li>${svgBq(BQ_IC.ok, 14)}<span>aucun doublon</span></li>`}</ul>
              <div class="cp-gestes"><button type="button" class="btn btn-primary" id="rv-dabord">Importer d'abord celui ${esc(deMois(trou[0]))}…</button>${!dossier.manual ? `<button type="button" class="btn" id="rv-demander">Le demander ${esc(aQui(contact))}</button>` : ''}<button type="button" class="btn btn-ghost" id="rv-forcer">L'importer quand même</button></div></div>` : '');
          rootModal.classList.toggle('bqi-bloque', !!htmlTrou);
          const zoneT = $('#rv-trou-z', rootModal);
          if (zoneT && zoneT.dataset.h !== htmlTrou) { zoneT.innerHTML = htmlTrou; zoneT.dataset.h = htmlTrou; }
          if (zone) zone.innerHTML = `<div class="bqi-av"><b>Avant d'importer</b><ul>
              ${du ? ok(`La période : du ${esc(fmtJour(du))} au ${esc(fmtJour(au))}, ${pl(lignes.length, 'mouvement')}.`) : ''}
              ${prec ? (KC.round3(debut - Number(prec.soldeFin || 0)) === 0 ? ok(`Le solde de début (${esc(money(debut))}) est la fin du relevé du ${esc(fmtJour(prec.au))}.`) : ko(`Le solde de début (${esc(money(debut))}) n'est pas la fin du relevé du ${esc(fmtJour(prec.au))} (${esc(money(prec.soldeFin))}) : écart ${esc(money(KC.round3(debut - Number(prec.soldeFin || 0))))}.`)) : ok('Le premier relevé de ce compte : son solde de début se lit dans le relevé, ou dans le livre.')}
              ${fin == null ? ko('Le solde de fin manque : recopie-le du relevé, c\'est lui qui prouve qu\'aucune ligne ne manque.') : juste ? ok('Début + mouvements = la fin du relevé : aucune ligne ne manque.') : ko('Début + mouvements ne donne pas la fin du relevé : une ligne manque peut-être au fichier.')}
              ${doubles ? ko(`${pl(doubles, 'ligne est', 'lignes sont')} déjà dans un relevé de ce compte (même date, même montant, même libellé) : ${doubles > 1 ? 'elles seraient' : 'elle serait'} en double.`) : ok('Aucune ligne n\'est déjà dans un relevé de ce compte.')}
              <li class="mu"><span>À l'import, ce qui ne fait aucun doute se rapproche d'office ; le reste arrive « à traiter », avec ce que SkanFact propose.</span></li></ul></div>`;
          const sur2 = (q, fn) => { const b = $(q, rootModal); if (b) b.onclick = fn; };
          sur2('#rv-dabord', () => $('#rv-fichier', rootModal).click());
          sur2('#rv-demander', () => fenFichierReleve(dossier, { mois: trou[0], apres: async () => drawLivres(root, dossier) }));
          sur2('#rv-forcer', () => { forcer = true; montrer(); });
          return trou;
        };
        const montrer = () => {
          if (!lu) return;
          // (1.216.0, maquette « une banque nouvelle ») Les colonnes se devinent à leur titre ; le fichier se relit seul avec ce
          // choix, et le choix reste sous les yeux pour être corrigé, puis retenu pour la banque.
          if (lu.motif && lu.entetes && !lu.devine) {
            const g = devinerColonnesBq(lu.entetes);
            lu.devine = true;
            if (g.date != null && g.libelle != null && (g.montant != null || g.debit != null || g.credit != null)) {
              const avant = lu;
              void api.lireReleve({ chemin: lu.fichier, assoc: g }).then(r => { if (lu === avant) { lu = { ...r, assoc: g, devine: true, modele: true }; montrer(); } }, () => {});
            }
          }
          const lignes = lu.lignes || [];
          // (1.385.5, issue 11, CABSAISIE-22) Le titre nomme le mois du FICHIER choisi : il annonçait encore le mois
          // attendu (« de décembre ») au-dessus d'un relevé de novembre.
          const titreRv = $('#rv-titre', rootModal), premierJour = lignes.map(l => l.date).filter(Boolean).sort()[0];
          // (CABSAISIE-22) Le titre dit la banque tapée, pas celle du dernier relevé.
          if (titreRv && premierJour) titreRv.textContent = `Importer le relevé ${deMois(premierJour.slice(0, 7))} · ${v('compte') || defaut}${(v('banque') || nomBq) ? ` ${v('banque') || nomBq}` : ''}`;
          proposerDebut(lignes);
          const somme = KC.round3(lignes.reduce((a, l) => a + l.montant, 0));
          // Le doublon se dit DÈS que le fichier est choisi (T-08) : l'empreinte est connue à la
          // lecture, c'est-à-dire au moment exact où l'app écrivait un bandeau vert. Un vert dans la
          // fenêtre et un refus rouge en bas de l'écran, c'est deux messages contradictoires, et
          // le rassurant est celui où l'œil est posé. Le bandeau devient orange, nomme la date du
          // premier import, et le bouton s'éteint en disant pourquoi (9.4.5).
          const deja = KC.releveDejaImporte(s.livre, lu.empreinte);
          apercu.innerHTML = `${lu.motif ? `<div class="warn-box mb">${esc(lu.motif)}</div>` : ''}
            ${deja ? `<div class="warn-box mb" id="rv-deja"><b>Ce fichier a déjà été importé</b> le ${esc(fmtJour(KC.jourDeLInstant(deja.importeLe)))} (${esc(fmtJour(deja.du))} → ${esc(fmtJour(deja.au))}).
              L'importer une seconde fois doublerait chacun de ses mouvements : les soldes n'ont pas besoin d'être saisis.</div>`
            : lignes.length && !(lu.entetes && lu.modele) ? `<div class="ok-box mb">${pl(lignes.length, 'ligne lue', 'lignes lues')} · mouvements ${esc(money(somme))}${
              lu.ignorees.length ? ` · ${pl(lu.ignorees.length, 'ligne ignorée', 'lignes ignorées')}` : ''}${
              lu.totaux ? ` · ${pl(lu.totaux, 'ligne de total écartée', 'lignes de total écartées')}` : ''}${
              lu.ligneTitres > 1 ? ` · titres trouvés ligne ${lu.ligneTitres}` : ''}</div>` : ''}
            ${lignes.length && lu.parModele && !lu.modele && !deja ? `<div class="cp-gestes mb" id="rv-par-modele"><span class="small muted">Colonnes lues d'après le modèle retenu pour ${esc(lu.parModele)}.</span>
              <button type="button" class="btn btn-sm btn-ghost" id="rv-revoir">Revoir les colonnes</button><button type="button" class="btn btn-sm btn-ghost" id="rv-oublier">Oublier ce modèle</button></div>` : ''}
            ${lu.ignorees && lu.ignorees.length ? `<div class="small muted">${lu.ignorees.slice(0, 5).map(i => `Ligne ${i.ligne} : ${esc(i.motif)}`).join(' · ')}</div>` : ''}
            ${lignes.length && !(lu.entetes && lu.modele) ? `<div class="scroll-x" style="max-height:200px"><table class="list compact"><thead><tr><th class="nw">Date</th><th>Libellé</th><th class="r nw">Montant</th></tr></thead>
              <tbody>${lignes.slice(0, 12).map(l => `<tr><td class="nw">${esc(fmtJour(l.date))}</td><td class="tronq" title="${esc(l.libelle)}">${esc(l.libelle)}</td><td class="r nw">${esc(money(l.montant))}</td></tr>`).join('')}</tbody></table></div>` : ''}
            ${lu.entetes && (lu.motif || lu.modele) ? colonnesReleveBq(lu, v('banque')) : ''}`;
          // (1.209.0) « Avant d'importer » : ce qui est vérifié, ligne à ligne, avant que rien n'entre ; un mois qui manque
          // entre le dernier relevé et celui-ci se refuse en le nommant, avec ce qui débloque.
          const trou = lignes.length && !deja ? controlesImport(lignes) : [];
          const bloqueTrou = trou.length && !forcer;
          ok.disabled = !lignes.length || !!deja || !!bloqueTrou;
          ok.title = deja ? 'Ce fichier est déjà dans le livre.' : bloqueTrou ? `Le relevé ${trou.length > 1 ? 'des mois d\'avant manque' : `${deMois(trou[0])} manque`} : importe-le d'abord, ou « L'importer quand même ».` : '';
          const relire = $('#rv-relire', rootModal);
          if (relire) relire.onclick = async () => {
            const assoc = {};
            $$('[data-col-i]', rootModal).forEach(sel2 => { if (sel2.value && sel2.value !== 'solde') assoc[sel2.value] = Number(sel2.dataset.colI); });
            // (1.209.0, maquette « une banque nouvelle ») Le modèle se retient dès qu'on le valide, pour cette banque.
            // Le modèle se range AVEC les titres du fichier qui l'a fait naître : il ne vaut que pour eux.
            const garde = { ...assoc, titres: titresBq(lu.entetes) };
            // (1.390.61) Le fichier que ces colonnes décrivent : si un autre est choisi pendant l'attente, la réponse en
            // retard ne le relit pas avec les colonnes de l'ancien (les débits passaient en crédits — rouge de GitHub).
            const fichier = lu.fichier;
            if (v('banque')) { try { S = await api.saveBanque({ banques: { ...banques, [v('banque')]: garde } }); banques[v('banque')] = garde; } catch (e) { toast(plainError(e), 'error'); } }
            if (!lu || lu.fichier !== fichier) return;
            const relu = await api.lireReleve({ chemin: fichier, assoc });
            if (!lu || lu.fichier !== fichier) return;
            lu = { ...relu, assoc, devine: true, modele: true };
            montrer();
          };
          // Ce qui a été lu d'après un modèle retenu se DIT, se revoit, et le modèle s'oublie d'un geste.
          const revoir = $('#rv-revoir', rootModal);
          if (revoir) revoir.onclick = () => { lu = { ...lu, modele: true, parModele: '' }; montrer(); };
          const oublier = $('#rv-oublier', rootModal);
          if (oublier) oublier.onclick = async () => {
            const nom = lu.parModele, reste = { ...banques }, fichier = lu.fichier;
            delete reste[nom];
            try { S = await api.saveBanque({ banques: reste }); delete banques[nom]; } catch (e) { return toast(plainError(e), 'error'); }
            if (!lu || lu.fichier !== fichier) return;
            const relu = await api.lireReleve({ chemin: fichier });
            if (!lu || lu.fichier !== fichier) return;
            lu = { ...relu, devine: false };
            lu.assoc = lu.colonnes;
            montrer();
          };
        };
        $('#rv-fichier', rootModal).onclick = async () => {
          try {
            const banque = v('banque');
            // Le fichier se lit d'abord SEUL, à ses titres. Le modèle d'une banque ne s'applique qu'au
            // fichier qui porte les titres du modèle (ou, pour un modèle d'avant, à un fichier que ses
            // titres ne suffisent pas à lire) : appliqué à un autre export, il lisait de faux montants.
            let r = await api.lireReleve({});
            if (r.annule) return;
            const { titres: tm, ...am } = banques[banque] || {};
            const vaut = Object.keys(am).length && (tm ? tm.join('|') === titresBq(r.entetes).join('|') : !!r.motif);
            if (vaut) r = { ...await api.lireReleve({ chemin: r.fichier, assoc: am }), parModele: banque };
            lu = { ...r, assoc: vaut ? am : r.colonnes };
            etat.textContent = String(r.fichier || '').split(/[\\/]/).pop();
            montrer();
          } catch (e) { toast(plainError(e), 'error'); }
        };
        ok.onclick = async () => {
          if (!lu || !lu.lignes.length) return;
          const compte = v('compte');
          if (!compte) return refus($('[name=compte]', rootModal), 'Choisis le compte bancaire : il ne se devine pas depuis le fichier.');
          // Le solde de fin est la PREUVE qu'aucune ligne ne manque (10.14.1, BANK-01) : il ne se
          // propose pas à 0 — un « 0,000 » posé d'office faisait cliquer « Importer » et tomber sur
          // un refus rouge au bas de l'écran, par-dessus les boutons. Vide, il se réclame ; faux, le
          // refus du moteur se MONTRE sur la case (10.12.0), avec l'écart.
          if (!v('fin')) return refus(champFin, 'Recopie le solde de fin écrit sur le relevé (papier ou PDF) : c\'est lui qui prouve qu\'aucune ligne ne manque.');
          const releve = {
            compte, banque: v('banque'), fichier: lu.fichier, empreinte: lu.empreinte,
            soldeDebut: KC.nombreDepuisCsv(v('debut')), soldeFin: KC.nombreDepuisCsv(v('fin')),
            lignes: lu.lignes
          };
          const boucle = KC.releveValide(releve);
          if (!boucle.ok) {
            // Le motif reste écrit SOUS la case : le bandeau s'efface en quelques secondes, et il
            // se pose par-dessus les boutons de la fenêtre — l'écart doit rester lisible pendant
            // qu'on le compare au papier.
            if (hintFin) { hintFin.textContent = boucle.motif; hintFin.className = 'small err-inline'; }
            return refus(champFin, boucle.motif);
          }
          try {
            const r = await api.ajouterReleve({ dossierId: dossier.id, annee: s.annee, releve });
            s.livre = r.livre; banqueState.releve = r.releve.id;
            if (moisSx() && r.releve.au) s.mois = String(r.releve.au).slice(0, 7);
            // Ce que l'association apprend ne sert que si on la garde : sans ça, chaque import
            // d'une même banque redemanderait le même travail.
            if (v('banque') && lu.assoc) {
              S = await api.saveBanque({
                banques: { ...banques, [v('banque')]: lu.assoc },
                dossierId: dossier.id, banque: { compte, banque: v('banque'), jours: (dossier.banque || {}).jours }
              });
            }
            // (1.206.0) Le rapprochement se fait À L'IMPORT (la maquette : « 35 rapprochées à l'import ») : ce qui ne
            // fait aucun doute se pose d'office, le reste arrive rangé — proposé, à traiter. Rien d'ambigu n'est posé.
            let poses = 0;
            try {
              const jours = ((dossier.banque || {}).jours != null) ? dossier.banque.jours : KC.RELEVE_JOURS;
              const a = await api.rapprocherAuto({ dossierId: dossier.id, annee: s.annee, releveId: r.releve.id, jours });
              s.livre = a.livre; poses = (a.compte || {}).certain || 0;
            } catch (_) { /* le relevé est là ; ses lignes sûres arrivent « proposées », à valider d'un geste */ }
            banqueState.sel = ''; banqueState.filtre = '';
            close(); toast(`Relevé importé : ${pl(r.releve.lignes.length, 'ligne')}${poses ? `, dont ${pl(poses, 'rapprochée', 'rapprochées')} d'office` : ''}.`); drawLivres(root, dossier);
          } catch (e) { toast(plainError(e), 'error'); }
        };
    })(page, fermer);
  }

  // Le fil du parcours (3/3) : depuis le livre d'UN client, rien ne menait à l'export qui regroupe
  // TOUS les clients d'un mois — le geste qui suit la relecture d'un livre, et la dernière étape de
  // la boucle. Il fallait connaître la page Écritures et y aller par le menu.
  // `reimport` (10.14.1) : le retour de l'aller-retour, posé À CÔTÉ de l'export qu'il reprend — on
  // exporte, on corrige dans Excel, on réimporte, et les deux gestes se lisent ensemble.
  // H3 (10.15.0) — les exports du livre vivent dans UN menu « Exporter ▾ ». Posé en bouton à côté du
  // CSV, « Fichier FEC… » faisait passer la barre du livre-journal sur deux rangées à 1440 px (mesuré :
  // 1 207 px pour 1 079), et « Exporter les écritures de tous les clients… » tombait seul dessous. Un
  // menu occupe la largeur d'un bouton quoi qu'il contienne (7.28.0) ; sur un écran qui n'a qu'un
  // export, rowmenu.js en fait un bouton nommé (7.29.0), donc rien n'y change.
  const barreLivres = (controles, libelleExport, reimport) => `<div class="filters" data-export="${esc(libelleExport)}"${reimport ? ' data-fec' : ''}>${controles}
    ${RowMenu.bouton('EXP', 'Exporter', 'btn btn-sm btn-ghost')}${reimport ? info('lv.fec') : ''}
    ${reimport ? `<button class="btn btn-sm btn-ghost" id="lv-reimport" title="Le livre-journal exporté et corrigé dans ton tableur, ou le FEC de ton ancien logiciel : ce qu'il change entre en brouillard, rien n'est supprimé">Importer un tableur ou un FEC…</button>` : ''}
    ${reimport && livresState.dossierId && jourAvantMission((S.dossiers || []).find(d => d.id === livresState.dossierId)) && !cumulDejaRepris() ? `<button class="btn btn-sm btn-ghost" id="lv-cumul" title="La balance de ton ancien logiciel arrêtée la veille de ta mission : les mois d'avant entrent en une écriture">Cumul des mois d'avant…</button>` : ''}
    ${/* (1.390.20, issue 9 CABDECLARER-35) « Exporter les écritures de tous les clients… » est passé dans le menu
          « Exporter », en dernier, après un trait : posé dans la barre de chacun des quatre livres d'UN dossier, il se
          lisait comme un geste du dossier. */''}</div>`;

  const fmtJour = iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
  };

  // ---------------------------------------------------------------- la grille de saisie (9.3.0)
  //
  // SPEC-UI-CAB-010. L'écran où un comptable passe ses journées, et la seule règle qui le décide :
  // **la souris n'est jamais obligatoire**. Journal, date, pièce, puis les lignes ; Entrée descend,
  // Tab sur la dernière ligne solde, Ctrl+Entrée enregistre. Les touches sont RÉGLABLES (Réglages →
  // Comptabilité) parce qu'on ne les invente pas : on reprend celles que le comptable a déjà dans
  // les doigts, et tant que personne ne l'a regardé travailler, ce qui est livré n'est qu'une
  // proposition.
  //
  // La pièce en cours vit dans `saisieState.piece` et l'écran ne se redessine PAS à chaque frappe :
  // on met à jour la donnée, puis le seul élément qui en dépend (`#sa-solde`). Redessiner la grille
  // à chaque caractère détruirait le champ sous le curseur — c'est le défaut de la 7.17.0, et il
  // rendait un champ littéralement impossible à remplir.
  const saisieState = { dossierId: '', piece: null, focusApres: null, versGrille: null, versBrouillard: null, enAttente: {} };

  // 10.12.0 (U-09) — une pièce COMMENCÉE et pas enregistrée. Elle vivait en mémoire, sans trace :
  // fermer la fenêtre l'effaçait sans une question, et ouvrir la saisie d'un AUTRE client la
  // remplaçait par une pièce vide. Trois parades : elle est garée par dossier (`enAttente`) au lieu
  // d'être écrasée, un point le dit sur l'onglet, et la fermeture de la fenêtre demande.
  // « Touchée » ET « commencée » : la date et le journal proposés ne comptent pas, un champ tapé
  // puis vidé non plus — on ne demande pas de confirmer la perte d'une pièce vide.
  const pieceCommencee = p => !!p && (lignesReelles(p).length > 0 || !!String(p.libelle || '').trim()
    || !!String(p.piece || '').trim() || !!p.pieceJointe);
  const pieceEnCours = p => !!(p && p.touchee && pieceCommencee(p));
  const saleDe = id => (saisieState.dossierId === id && pieceEnCours(saisieState.piece)) || pieceEnCours(saisieState.enAttente[id]);
  // Le point qui le dit. Un point SEUL ne dit rien (9.4.4) : il porte son titre, et son nom pour
  // qui ne voit pas l'écran.
  const pointSale = id => `<span class="sa-sale" data-sale="${esc(id)}" role="img" aria-label="Une pièce commencée n'est pas enregistrée" title="Une pièce commencée n'est pas enregistrée"${saleDe(id) ? '' : ' hidden'}>●</span>`;
  // Les NOMS des dossiers dont une pièce commencée n'est pas enregistrée — ce que la fermeture et
  // l'installation d'une mise à jour nomment avant de fermer.
  function nomsDesSaisies() {
    const ids = Object.keys(saisieState.enAttente).filter(id => pieceEnCours(saisieState.enAttente[id]));
    if (pieceEnCours(saisieState.piece) && saisieState.dossierId) ids.unshift(saisieState.dossierId);
    if (saisieSxEnCours()) ids.push(sxState.dossier);
    ids.push(...[...jmParDossier].filter(([, L]) => ligneJmTapee(L)).map(([id]) => id)); // (1.390.397) et la ligne laissée chez un autre client
    return [...new Set(ids)].map(id => ((S.dossiers || []).find(d => d.id === id) || {}).name).filter(Boolean);
  }
  // (1.390.393) Une mise à jour ne recharge la page d'elle-même que si rien n'est en cours ici (plateforme/version-ecrans.js).
  window.__rechargeable = async () => !nomsDesSaisies().length && !$('[aria-busy="true"]');
  // (1.390.397) Ni sur ce qu'on a coché, choisi ou commencé sans l'enregistrer : cela ne vit que dans la page, et le bouton « Recharger »
  // demande. Pour une pièce commencée, le poste la garde, ou le navigateur demande (`signalerSaisies`).
  [['relances', () => relState.coches.size > 0 && 'les clients que tu as cochés pour la relance'],
    ['dossiers', () => dosState.choix.size > 0 && 'les dossiers que tu as cochés'],
    ['recues', () => pieceState.choix.size > 0 && 'les pièces que tu as cochées'],
    ['releve', () => !!$('#bqi #rv-apercu > *') && 'le relevé que tu importes'],
    ['banque', () => { const b = banqueState, l = b.sel; return (b.coches.size > 0 || !!(b.pieces[l] || []).length || !!(b.remise[l] || []).length) && 'ce que tu as coché à la banque'; }],
    ['reglages', () => [cyclesBrouillon, questBrouillon, regBrouillon].some(x => x !== null) && 'les réglages que tu as changés']
  ].forEach(([nom, lire]) => window.SkanEcrans.enMemoire(nom, lire));
  window.__avantDeRecharger = async () => {
    const q = window.SkanEcrans.question(nomsDesSaisies().length > 0);
    return !q || confirmDialog('Recharger maintenant ?', `<p>${esc(q)}</p>`, 'Recharger quand même', true, 'Rester ici', { prudent: true });
  };
  // `null` et pas '' : une interface qui (re)démarre DIT qu'elle n'a rien en cours, même si c'est
  // aussi ce qu'elle disait avant. Sinon, après un rechargement, le processus principal garde la
  // liste de l'interface précédente et demande pour une pièce qui n'existe plus (7.28.0 : un
  // drapeau se remet à jour quand l'état DISPARAÎT, pas seulement quand il se pose).
  let dernierSignal = null;
  function signalerSaisies(apresGarde) {
    const noms = nomsDesSaisies();
    const gardees = saisiesGardees();
    const cle = noms.join('|') + (gardees ? '·gardées' : '');
    if (cle !== dernierSignal) { dernierSignal = cle; try { api.saisieEnCours(noms, gardees); } catch (_) { /* pont absent en test */ } }
    if (!apresGarde && brouillonE) { clearTimeout(gardeETimer); gardeETimer = setTimeout(garderSaisies, 1000); }
    // Le point de l'onglet se met à jour SANS redessiner : on est au milieu d'une frappe (7.17.0).
    $$('[data-sale]').forEach(x => { x.hidden = !saleDe(x.dataset.sale); });
  }

  // (1.164.0, décision du 27/10/2026, comme les pièces de l'entreprise) Sur « mon ordinateur », la pièce commencée de
  // chaque dossier se garde aussi sur le poste, chiffrée, une seconde après la dernière frappe : elle vivait en mémoire, et
  // un onglet fermé (ou une panne) la perdait. La saisie du dossier propose ensuite de la reprendre ; enregistrée ou
  // vidée, elle s'efface. Sur l'ordinateur d'un autre, rien ne se garde, et fermer l'onglet demande (pont-cabinet.js).
  const brouillonE = api.brouillonEcriture.garde() ? api.brouillonEcriture : null;
  const gardeesE = new Map(); // dossier → la pièce telle qu'elle est gardée (JSON)
  let gardeETimer = null;
  // (1.390.433) Quitter SkanFact d'un geste (un appel, une autre application) n'attend pas la seconde de garde : l'appareil peut
  // fermer la page derrière. La même règle à l'entreprise (`garderEnCachant`).
  document.addEventListener('visibilitychange', () => { if (document.hidden && brouillonE) { clearTimeout(gardeETimer); void garderSaisies(); } });
  const piecesAGarder = () => {
    const l = Object.entries(saisieState.enAttente).filter(([, x]) => pieceEnCours(x));
    if (saisieState.dossierId && pieceEnCours(saisieState.piece)) l.push([saisieState.dossierId, saisieState.piece]);
    return l;
  };
  // (#28, ROB-1) La ligne « Au kilomètre » et la fiche « Face à la pièce » ne vivent que dans la page : elles ne se gardent pas
  // sur le poste, donc tant qu'on y a tapé, la fermeture et le rechargement DEMANDENT (« quitter la page ? »).
  function saisieSxEnCours() {
    if (!sxState.dossier) return false;
    return ligneJmTapee(sxState.jm) || [...sxState.fiches.values()].some(f => f && f.touchee);
  }
  const ligneJmTapee = L => !!L && !!(String(L.four || '').trim() || String(L.ttc || '').trim());
  const saisiesGardees = () => !!brouillonE && !saisieSxEnCours() && ![...jmParDossier.values()].some(ligneJmTapee) && piecesAGarder().every(([id, x]) => gardeesE.get(id) === JSON.stringify(x));
  async function garderSaisies() {
    if (!brouillonE) return;
    const l = piecesAGarder();
    for (const [id, x] of l) {
      const j = JSON.stringify(x);
      if (gardeesE.get(id) !== j) { repriseLue.delete(id); await brouillonE.garder(id, { p: JSON.parse(j), le: Date.now() }).catch(() => { /* la frappe suivante réessaie */ }); gardeesE.set(id, j); }
    }
    for (const id of [...gardeesE.keys()]) if (!l.some(([x]) => x === id)) { gardeesE.delete(id); repriseLue.delete(id); await brouillonE.effacer(id).catch(() => { /* déjà parti */ }); }
    signalerSaisies(true);
  }
  // Le bandeau commun aux pièces neuves (maquettes facture, devis, achat : « Reprendre » ou « Le jeter »).
  const quandCommence = ts => { const q = new Date(ts); return `le ${q.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'Africa/Tunis' })} à ${q.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Tunis' }).replace(':', ' h ')}`; };
  // (1.386.5, issue 11, CABSAISIE-6) Le brouillon du poste se relit dès que le dossier s'ouvre, une fois : la proposition
  // arrivait après le dessin de la grille (jusqu'à cinq secondes sur un poste lent), par-dessus ce qu'on tapait déjà.
  const repriseLue = new Map(); // dossier → la lecture du brouillon (promesse), oubliée dès qu'il change
  const lireReprise = id => { if (!repriseLue.has(id)) repriseLue.set(id, brouillonE.relire(id).catch(() => null)); return repriseLue.get(id); };
  function preparerReprise(dossier) { if (brouillonE && dossier && dossier.id) lireReprise(dossier.id); }
  function proposerReprise(el, root, dossier) {
    // Ce que ce poste garde de la pièce de CETTE session (enregistrée ou vidée à l'instant) s'efface : rien à proposer.
    if (!brouillonE || pieceEnCours(saisieState.piece) || gardeesE.has(dossier.id)) return;
    lireReprise(dossier.id).then(b => {
      const d = b && b.contenu && b.contenu.p;
      // (1.390.157, ROB-2) Rouverte « Face à la pièce », la grille est cachée (son en-tête aussi) : le bandeau se pose
      // au-dessus de la barre des pièces (sinon en tête), pour se voir dès l'arrivée, quelle que soit la vue.
      const t0 = $('#sa-tete', el);
      const tete = (t0 && t0.offsetParent ? t0 : null) || $('.sx-barre', el) || el.firstElementChild;
      if (!d || !tete || !document.contains(tete) || saisieState.dossierId !== dossier.id || pieceEnCours(saisieState.piece) || gardeesE.has(dossier.id) || $('#sa-reprendre')) return;
      if (Date.now() - (b.contenu.le || 0) > 7 * 86400000) { (repriseLue.delete(dossier.id), brouillonE.effacer(dossier.id).catch(() => {})); return; }
      // (1.379.0, issue 6, CAB-7) Le brouillon gardé d'une pièce reçue qui a été saisie depuis (face à la pièce, validée) ne
      // se repropose pas : « Reprendre » menait à une saisie en double.
      const dc = d.depuisClasseur;
      if (dc && (dc.message || dc.doc)) {
        const P = piecesSx(dossier);
        const x = P.pret && (P.items || []).find(z => (z.p && dc.message === z.p.id) || (z.doc && dc.doc === z.doc.id));
        if (x && x.etat && x.etat[2] !== 'traiter') { (repriseLue.delete(dossier.id), brouillonE.effacer(dossier.id).catch(() => {})); return; }
      }
      const nl = lignesReelles(d).length;
      const ban = document.createElement('div');
      ban.className = 'bandeau info reprise'; ban.id = 'sa-reprendre'; ban.setAttribute('role', 'status');
      ban.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1 0 8z"/></svg>`
        + `<span class="txt"><b>Écriture commencée ${esc(quandCommence(b.contenu.le))}, pas encore enregistrée</b><span>${esc([d.journal, String(d.libelle || '').trim() ? `« ${String(d.libelle).trim()} »` : '', nl ? pl(nl, 'ligne') : ''].filter(Boolean).join(' · '))}. Gardée sur cet ordinateur seulement : elle n'est au brouillard qu'une fois enregistrée.</span></span>`
        + '<span class="rep-g"><button type="button" class="btn btn-sm rep-ok" id="sa-reprendre-ok">Reprendre</button><button type="button" class="btn btn-sm" id="sa-reprendre-non">Le jeter</button></span>';
      tete.before(ban);
      $('#sa-reprendre-ok', ban).onclick = () => { saisieState.piece = d; gardeesE.set(dossier.id, JSON.stringify(d)); sxState.mode = 'km'; sxState.grille = true; drawLivres(root, dossier); };
      $('#sa-reprendre-non', ban).onclick = () => { (repriseLue.delete(dossier.id), brouillonE.effacer(dossier.id).catch(() => {})); ban.remove(); toast('Brouillon jeté : rien n\'avait été enregistré.'); };
    }).catch(() => { /* rien à proposer */ });
  }

  // Un jour du calendrier, jamais un instant : `K.today()` rend le jour LOCAL, et la comparaison se
  // fait sur des chaînes `AAAA-MM-JJ` — aucune arithmétique de date, donc aucune question de fuseau
  // (règle 5.2.3). Hors de l'exercice ouvert, on propose son dernier jour : c'est là qu'on saisit
  // quand on rattrape un exercice passé.
  const dateProposee = annee => {
    const a = String(annee || '').slice(0, 4);
    if (!/^\d{4}$/.test(a)) return '';
    const auj = K.today();
    return auj.slice(0, 4) === a ? auj : `${a}-12-31`;
  };
  // Ce que le champ Date MONTRE : le jour en français quand on écrit la date complète, le seul
  // numéro de jour quand on est en saisie rapide. Ce que la pièce PORTE reste l'ISO, toujours.
  const dateAffichee = (iso, r) => (!iso ? '' : r.dateComplete ? fmtJour(iso) : String(Number(iso.slice(8, 10))));
  const pieceVide = (journal, date) => ({
    id: '', date: date || '', journal: journal || '', piece: '', libelle: '', pieceJointe: null,
    lignes: [ligneVide(), ligneVide()]
  });
  const ligneVide = () => ({ compte: '', libelle: '', debit: '', credit: '' });
  // (CABSAISIE-5) Les tiers que ce livre connaît, chacun sur le compte de tiers (40x, 41x) où il est écrit : la case Compte de la
  // grille les propose par leur NOM. Un même tiers ne vient qu'une fois (son identifiant, sinon son nom).
  const tiersDuLivreSa = () => {
    const vus = new Map();
    for (const e of ((livresState.livre || {}).ecritures || [])) {
      for (const l of (e.lignes || [])) {
        const nom = String(l.tiers || '').trim();
        if (!nom || !/^4[01]/.test(String(l.compte || ''))) continue;
        const cle = l.tiersId || '~' + sansAccentsCl(nom);
        if (!vus.has(cle)) vus.set(cle, { nom, tiersId: l.tiersId || null, compte: String(l.compte) });
      }
    }
    return [...vus.values()];
  };
  // (1.174.5) La saisie ouverte pour une pièce (le classeur, les Pièces reçues) : son journal nommé par sa nature (achats,
  // banque, ventes ; la saisie prend le code de ce livre), une date, son nom en libellé ; enregistrée, la pièce se joint à
  // l'écriture (`depuis`). Une saisie déjà commencée pour ce dossier n'est pas écrasée.
  // (1.388.82, CE-12) Le nom d'un fichier n'est pas un libellé : « IMG_0412 » entrait tel quel au livre-journal. Un nom
  // parlant se lit (« facture-hebergement-T3 » → « Facture hebergement T3 ») ; un nom d'appareil photo ou de scanner, sans
  // mot, laisse le libellé vide — la validation le demande, au lieu d'un journal plein de numéros de photo.
  const libelleDeFichier = nom => {
    const t = String(nom || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t || /^(img|dsc|dscn|pxl|scan|scanned|photo|image|whatsapp image|wa|screenshot|capture)\b/i.test(t) || !/\p{L}{3,}/u.test(t)) return '';
    return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 120);
  };
  function saisirPiece(dossierId, { nature, date, nom, depuis }) {
    if (saisieState.dossierId === dossierId && pieceEnCours(saisieState.piece)) toast('Une saisie est déjà commencée pour ce dossier : elle t\'attend, la pièce ne s\'y joindra pas d\'elle-même.');
    else {
      if (saisieState.dossierId && saisieState.dossierId !== dossierId && pieceEnCours(saisieState.piece)) saisieState.enAttente[saisieState.dossierId] = saisieState.piece;
      saisieState.dossierId = dossierId;
      saisieState.piece = { ...pieceVide('', date), journalDe: nature, libelle: libelleDeFichier(nom), depuisClasseur: depuis };
      // (1.336.0) La pièce montrée à côté de la grille est celle qu'on saisit (« La pièce de l'écriture en cours ») : elle
      // prenait la première pièce à traiter de l'année, une autre facture, sous le titre « Saisie de … » de celle-ci.
      if (depuis && (depuis.message || depuis.doc)) {
        // Le choix vaut pour CE dossier : le premier dessin d'un autre dossier remet la Saisie à zéro (et l'oublierait).
        if (sxState.dossier !== dossierId) { Object.assign(sxState, { ...ligneJmDe(dossierId), dossier: dossierId, mode: '', dessin: '' }); sxState.fiches.clear(); sxState.saisir.clear(); }
        Object.assign(sxState, { sel: depuis.message ? `p:${depuis.message}` : `d:${depuis.doc}`, zoom: 1, rot: 0 });
      }
    }
    navigate(`#/dossier/${encodeURIComponent(dossierId)}/comptabilite/saisie`);
  }

  // Les lignes telles que le moteur les attend : les champs texte redeviennent des nombres ici, et
  // nulle part ailleurs. Une ligne entièrement vide ne compte pas — on en laisse toujours une au
  // bout de la grille pour pouvoir taper la suivante.
  // Les montants passent par `lireMontant` (H-3) : « 1 250,500 » tapé avec l'espace des milliers
  // valait zéro, et la ligne « n'avait aucun montant » sous les yeux de qui venait de le taper.
  const lignesReelles = p => (p.lignes || [])
    .filter(l => String(l.compte || '').trim() || lireMontant(l.debit) || lireMontant(l.credit))
    .map(l => ({
      compte: String(l.compte || '').trim(), libelle: String(l.libelle || ''),
      debit: lireMontant(l.debit),
      credit: lireMontant(l.credit),
      // Présents seulement sur une ligne reprise d'une écriture rangée : une ligne tapée n'a pas de
      // tiers, et `undefined` laisse `modifierEcriture` garder celui du même compte.
      ...(l.tiers !== undefined ? { tiers: l.tiers, tiersId: l.tiersId || null, lettre: l.lettre || '' } : {})
    }));

  // Un montant qu'on ne sait pas lire n'est pas un zéro : « 12a » passait pour une ligne « sans
  // montant ». Le refus NOMME la case et ce qui y est écrit (règle 10.10.0 : une cellule illisible
  // se refuse en nommant la ligne). Et c'est la MÊME fonction qui éteint les boutons pendant la
  // frappe et qui refuse à l'enregistrement (9.4.5) : `verdictSaisie`.
  // UNE définition de « illisible », pour la phrase, pour la case marquée pendant la frappe ET pour
  // la case redessinée : la marque ne posait qu'à la frappe, et une pièce rouverte gardait « 12a »
  // sans rouge pendant que la phrase le nommait.
  const montantIllisible = v => { const brut = String(v == null ? '' : v).trim(); return !!brut && !Number.isFinite(KC.nombreStrict(brut)); };
  // 10.14.1 — Une case que le moteur REFUSE se marque comme une case qu'il ne sait pas lire : « -40 »
  // au débit est refusé (« un montant négatif change de colonne »), la phrase le disait sous la grille
  // et la case restait blanche — on cherchait laquelle des lignes.
  const montantRefuse = v => montantIllisible(v) || lireMontant(v) < 0;
  // 10.14.1 — la case de montant qu'on ne sait pas lire, et sa phrase. UNE définition pour la garde
  // du clic ET pour les aperçus qui se recalculent à la frappe : l'aperçu d'un bien disait « La
  // valeur d'acquisition doit être positive » sous « 85 000 DT », celui d'un bulletin comptait une
  // prime « 150 DT » pour zéro — un chiffre faux affiché, et une raison qui accuse autre chose.
  const montantIllisibleDans = root => $$(SEL_MONTANT, root).find(el => !el.disabled && el.offsetParent !== null && montantIllisible(el.value)) || null;
  const motifIllisible = v => `« ${String(v).trim()} » ne se lit pas comme un montant. Écris-le en chiffres, par exemple 1\u202f250,500.`;
  const montantsIllisibles = p => {
    const out = [];
    (p.lignes || []).forEach((l, i) => ['debit', 'credit'].forEach(k => {
      if (montantIllisible(l[k])) {
        out.push(`Ligne ${i + 1} : « ${String(l[k]).trim()} » n'est pas un montant (${k === 'debit' ? 'débit' : 'crédit'}).`);
      }
    }));
    return out;
  };
  // (1.345.0) La période validée du dossier se dit AVANT le geste, par la MÊME fonction qui éteint les boutons : le serveur
  // refusait au clic (« la période est validée jusqu'au 31/07/2026 ») une pièce du 20/02 que l'écran laissait taper sous un
  // simple avertissement orange, et la fenêtre « Enregistrement impossible » n'offrait que « Fermer ».
  const motifPeriodeValidee = date => {
    const vj = String((((livresState.livre || {}).exercice) || {}).valideJusqua || '');
    if (!vj || !date || String(date) > vj) return '';
    const d = new Date(vj + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
    return `La période est validée jusqu'au ${fmtJour(vj)} : une écriture ne s'y écrit plus. Date-la du ${fmtJour(d.toISOString().slice(0, 10))} ou après.`;
  };
  // (1.390.106, revue du 30/11, UXC-5) Un mois dont la déclaration est déposée : l'écriture le change après coup. La grille le
  // disait avant le geste, la fenêtre « Écrire » de la Banque non. UNE phrase pour les deux, dite avant le bouton.
  const avisMoisDeclare = date => {
    const m = String(date || '').slice(0, 7);
    const dc = /^\d{4}-\d{2}$/.test(m) && !motifPeriodeValidee(date) ? lireLivreFd(livresState.livre).decl[m] : null;
    if (!(dc && dc.deposee)) return '';
    return `<span class="txt"><b>${esc(cap(moisLong(m)))} ${esc(m.slice(0, 4))} est déjà déclaré${dc.deposeeLe ? ` (déposée le ${esc(fmtJourCourt(KC.jourDeLInstant(dc.deposeeLe)).slice(0, 5))})` : ''}.</b><span>Cette écriture change ses livres après la déclaration : ils ne diront plus ce qui a été déposé. Une facture arrivée en retard garde sa date ; sa TVA, à récupérer ou à payer, et sa retenue se déclarent ${esc(KC.moisQuiDeclarera(livresState.livre, m))} (À VÉRIFIER\u2060 : le délai, et une déclaration rectificative à la place pour une vente oubliée).</span></span>`;
  };
  // (CABSAISIE-10) Hors des bornes de l'exercice ouvert, une écriture tomberait dans un livre que l'écran ne montre pas.
  const motifHorsExercice = date => {
    const ex = ((livresState.livre || {}).exercice) || {};
    const d = String(date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !ex.du || !ex.au || (d >= ex.du && d <= ex.au)) return '';
    return `Elle est datée du ${fmtJour(d)}, hors de l'exercice ${ex.annee || livresState.annee} (du ${fmtJour(ex.du)} au ${fmtJour(ex.au)}). Corrige la date, ou choisis son exercice en haut de la page.`;
  };
  const verdictSaisie = (p, plan, opts) => {
    const illisibles = montantsIllisibles(p);
    if (illisibles.length) return { ok: false, motif: illisibles[0], motifs: illisibles };
    const valide = motifPeriodeValidee(p.date);
    if (valide) return { ok: false, motif: valide, motifs: [valide], champ: 'date' };
    // (CABSAISIE-10) La date se juge AVANT le geste, par la fonction qui éteint les boutons : une date hors de l'exercice, ou
    // une date à venir pour « Enregistrer et valider », passait « Équilibrée » et ne se refusait qu'au serveur.
    const horsEx = motifHorsExercice(p.date);
    if (horsEx) return { ok: false, motif: horsEx, motifs: [horsEx], champ: 'date' };
    if (opts && opts.valider && /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || '')) && String(p.date) > K.today()) {
      const m = `Elle est datée du ${fmtJour(p.date)} : une écriture ne se valide pas avant sa date, son numéro suit l'ordre des jours. Enregistre-la au brouillard : elle se validera à partir de ce jour-là.`;
      return { ok: false, motif: m, motifs: [m] };
    }
    // (1.390.493, constat 129) Même au brouillard, une pièce que rien ne nomme ne se garde pas : le bouton restait vif, puis le
    // serveur refusait. Dit en dernier, une fois la pièce juste : on tape souvent ses lignes avant son libellé.
    const v = KC.ecritureValide(ecritureSaisie(p), plan, opts);
    if (v.ok && !String(p.libelle || '').trim() && !v.lignes.some(l => String(l.libelle || '').trim())) {
      const m = 'Le libellé manque : écris-le sur la pièce ou sur une ligne.';
      return { ...v, ok: false, motif: m, motifs: [m], champ: 'libelle' };
    }
    return v;
  };

  // (CABSAISIE-15) « · en attente » est posé par Banque › Mettre en attente (471) : une pièce qui n'a plus de 471 ne le
  // garde pas — sinon son libellé ment au livre-journal, au lettrage et à l'export.
  const SUFFIXE_ATTENTE = / · en attente$/;
  const ecritureSaisie = p => {
    const lignes = lignesReelles(p), reste471 = lignes.some(l => litRoleCl(livresState.livre, 'attente')(l.compte));
    const net = t => (reste471 ? String(t || '') : String(t || '').replace(SUFFIXE_ATTENTE, ''));
    return {
      date: p.date, journal: p.journal, piece: p.piece, libelle: net(p.libelle),
      source: 'saisie', pieceJointe: p.pieceJointe || null, lignes: lignes.map(l => ({ ...l, libelle: net(l.libelle) }))
    };
  };

  // Une touche, sous la forme des réglages : « Enter », « Control+Enter », « F2 ».
  function toucheDe(ev) {
    const mods = [];
    if (ev.ctrlKey || ev.metaKey) mods.push('Control');
    if (ev.altKey) mods.push('Alt');
    if (ev.shiftKey && ev.key !== 'Tab') mods.push('Shift');
    return mods.concat([ev.key]).join('+');
  }
  const touchesSaisie = () => (((S || {}).settings || {}).saisie || K.DEFAULT_SAISIE).touches || K.DEFAULT_SAISIE.touches;
  const reglagesSaisie = () => ({ ...K.DEFAULT_SAISIE, ...(((S || {}).settings || {}).saisie || {}) });

  // Chercher un compte PENDANT la frappe, par numéro ou par nom. Le classement vient de
  // `compta.comptesQuiCorrespondent` : l'écran ne trie rien lui-même, sinon sa façon de classer
  // finirait par différer de celle qu'un test prouve. Les classes `.sugg-*` viennent de la feuille
  // PARTAGÉE (9.2.1) : même composant visuel des deux côtés, et aucune règle en double.
  function suggererCompte(input, planDe, onPick, contexteDe, tiersDe) {
    const host = input.closest('td') || input.parentElement;
    if (!host) return;
    host.classList.add('sugg-host');
    let pop = null, sel = 0, items = [], choisiAuClavier = false;
    const fermer = () => { if (pop) pop.remove(); pop = null; items = []; };
    const dessiner = () => {
      items = KC.comptesQuiCorrespondent(planDe(), input.value, 8, contexteDe ? contexteDe() : '');
      // (CABSAISIE-5) Un tiers se cherche par son NOM, dans la même case : « minot » ne proposait que des comptes, jamais la
      // Minoterie dont le livre porte déjà les factures. Il vient APRÈS les comptes, sur son compte de tiers ; trois au plus.
      const q = sansAccentsCl(input.value).trim();
      const tiers = tiersDe && q.length >= 2 && !/^\d+$/.test(q) ? tiersDe()
        .filter(t => sansAccentsCl(t.nom).includes(q) && !items.some(c => c.compte === t.compte && sansAccentsCl(c.libelle) === sansAccentsCl(t.nom)))
        .slice(0, 3).map(t => ({ compte: t.compte, libelle: t.nom, tiers: t.nom, tiersId: t.tiersId || null, estTiers: true })) : [];
      if (tiers.length) items = items.slice(0, 8 - tiers.length).concat(tiers);
      if (!items.length || document.activeElement !== input) { fermer(); return; }
      // La liste vit sur le BODY, en position fixe calculée sur le champ (T-33) : dans la cellule,
      // elle était rognée par le `.scroll-x` du tableau — une seule entrée visible, coupée en deux.
      // Un conteneur qui défile rogne ce qui dépasse (7.13.0, vu de l'autre côté).
      if (!pop) { pop = document.createElement('div'); pop.className = 'sugg-pop sugg-fixe'; document.body.appendChild(pop); }
      const r = input.getBoundingClientRect();
      pop.style.left = Math.max(8, r.left) + 'px';
      pop.style.top = (r.bottom + 4) + 'px';
      pop.style.minWidth = Math.max(320, r.width) + 'px';
      sel = Math.min(sel, items.length - 1);
      pop.innerHTML = items.map((c, i) => `<div class="sugg-it ${i === sel ? 'sel' : ''}" data-i="${i}">
        <b>${esc(c.compte)}</b> <span class="muted">${esc(c.libelle || '')}</span>${c.horsPlan ? ' <span class="small muted" title="Pas encore dans le plan de ce dossier : il y entrera à l\'enregistrement">· plan de référence</span>' : ''}${c.parLibelle ? ' <span class="small ok-inline" title="Le libellé de la ligne nomme aussi ce compte">· d\'après le libellé</span>' : ''}${c.estTiers ? ' <span class="small muted" title="Un tiers de ce dossier : la ligne le portera, sur ce compte">· tiers</span>' : ''}</div>`).join('');
      $$('.sugg-it', pop).forEach(d => {
        // `mousedown` et pas `click` : le `blur` du champ referme la liste avant qu'un `click`
        // n'arrive, et le choix se perdrait sans que rien ne plante.
        d.onmousedown = ev => { ev.preventDefault(); choisir(items[Number(d.dataset.i)]); };
      });
    };
    const choisir = c => { if (!c) return; input.value = c.compte; fermer(); onPick(c); };
    input.addEventListener('input', () => { sel = 0; choisiAuClavier = false; dessiner(); });
    input.addEventListener('focus', () => { sel = 0; choisiAuClavier = false; dessiner(); });
    input.addEventListener('blur', () => setTimeout(fermer, 120));
    input.addEventListener('keydown', ev => {
      if (!pop || !items.length) return;
      if (ev.key === 'ArrowDown') { ev.preventDefault(); choisiAuClavier = true; sel = (sel + 1) % items.length; dessiner(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); choisiAuClavier = true; sel = (sel - 1 + items.length) % items.length; dessiner(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fermer(); }
      else if (ev.key === 'Enter' || ev.key === 'Tab') {
        // Entrée et Tab CHOISISSENT quand une liste est ouverte : sans ça, il faudrait la souris
        // pour prendre ce qu'on vient de chercher, et la grille cesserait d'être au clavier.
        // Sur un champ VIDE, rien n'a été cherché : Tab ne prend que ce que le libellé nomme ou ce
        // qu'on a désigné aux flèches — sinon « Tab pour passer » posait le premier compte du plan.
        if (items[sel] && (input.value.trim() || items[sel].parLibelle || choisiAuClavier)) { ev.preventDefault(); choisir(items[sel]); }
        else fermer();
      }
    });
  }

  // ===================== (1.210.0) La Saisie face à la pièce (maquette « Saisie… », lots S1 à S6) =====================
  // Les pièces du mois que le client a envoyées et qui attendent le cabinet : une bande en haut (« Pièce 2 sur 6 »), la
  // pièce en grand à gauche, sa fiche à droite. La fiche dépend de ce que la pièce demande : la saisir (chaque champ dit
  // d'où il vient : lu sur la pièce, comme ses pièces d'avant, numéro suivant), la joindre à l'achat déjà au livre, la
  // vérifier (le client l'a saisie lui-même), la déplacer (sa date n'est pas le mois de son écriture), ou la convertir
  // (une facture en devises). « Au kilomètre » garde la grille au clavier, la pièce à côté. Rien ne s'écrit sans un geste.
  const sxState = { sel: '', mode: '', zoom: 1, rot: 0, fiches: new Map(), saisir: new Set(), tente: new Set(), dessin: '' };
  // (1.390.396) La ligne commencée « Au kilomètre » reste chez son client, et l'y attend : elle suivait au dossier suivant, déjà
  // remplie, et Entrée enregistrait l'achat de l'un dans les livres de l'autre.
  const jmParDossier = new Map();
  const ligneJmDe = id => {
    if (sxState.dossier && sxState.jm) jmParDossier.set(sxState.dossier, sxState.jm);
    const jm = jmParDossier.get(id) || null;
    jmParDossier.delete(id); // reprise, elle ne vit plus que dans `sxState` : la copie d'ici resterait « en cours » une fois enregistrée
    return { jm, jmTente: false };
  };
  const SX_IC = {
    clavier: svgBq('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>', 14),
    lien: svgBq('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>', 16),
    cal: svgBq('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>', 16),
    rel: svgBq('<path d="M20 11a8 8 0 0 0-14.9-3M4 13a8 8 0 0 0 14.9 3"/><path d="M4 4v4h4M20 20v-4h-4"/>', 12),
    ok: svgBq('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 12),
  };
  const mtSx = v => Math.round(montantDe(v) * 1000);
  const millimesSx = v => { const n = Number(String(v == null ? '' : v).replace(/[\s  ]/g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 1000) : NaN; };
  const dtSx = m => dtCd(m / 1000);
  const normSx = t => sansAccentsCl(t).replace(/[^a-z0-9]/g, '');
  const moisSx = () => (livresState.mode === 'mois' && livresState.mois ? livresState.mois : '');
  const ecrituresSx = () => ((livresState.livre && livresState.livre.ecritures) || []).filter(e => e.statut !== 'contrepassee' && e.journal !== 'AN');
  // (1.358.2, bout en bout 20) Ce qui attend au brouillard se compte sur le brouillard ENTIER, à-nouveaux compris : c'est
  // la liste que « Voir le brouillard » ouvre. En janvier, « rien n'attend au brouillard » s'affichait au-dessus d'AN-2026,
  // que cette liste montrait juste en dessous — les à-nouveaux sont hors des aides de la saisie, pas hors du brouillard.
  const auBrouillardSx = m => ((livresState.livre && livresState.livre.ecritures) || []).filter(e => e.statut === 'brouillard' && (!m || String(e.date).slice(0, 7) === m)).length;
  const achatSx = e => rubDeJournal(e.journal) === 'achats' || /^(AC|HA)/i.test(String(e.journal || ''));
  const ligne40Sx = e => (e.lignes || []).find(l => /^40/.test(String(l.compte)) && mtSx(l.credit) > 0) || (e.lignes || []).find(l => /^40/.test(String(l.compte))) || null;
  const nomTiersSx = e => { const l = ligne40Sx(e); return (l && l.tiers) || ''; };
  const tvaCompteSx = () => compteRoleCl(livresState.livre, 'tvaDeductible') || '4366';
  const sommeSx = (e, re, sens) => (e.lignes || []).filter(l => re.test(String(l.compte))).reduce((t, l) => t + mtSx(l[sens]), 0);
  const htSx = e => sommeSx(e, /^[26]/, 'debit');
  const tvaSx = e => (e.lignes || []).filter(l => String(l.compte).startsWith(tvaCompteSx().slice(0, 4))).reduce((t, l) => t + mtSx(l.debit) - mtSx(l.credit), 0);
  const ttcSx = e => sommeSx(e, /^40/, 'credit');
  // Le taux d'une écriture d'achat, lu sur ses lignes (TVA / hors taxes, au dixième) : jamais un taux écrit dans le code.
  // (1.325.0) Une écriture à plusieurs taux (une facture électronique, 19 % et 7 %) n'a pas UN taux : le rapport de ses
  // totaux (18,6 %) n'en est aucun ; elle n'en propose pas.
  const lignesTvaSx = e => (e.lignes || []).filter(l => String(l.compte).startsWith(tvaCompteSx().slice(0, 4)) && mtSx(l.debit) - mtSx(l.credit) !== 0);
  // (1.357.2) Un avoir reprend sa charge et sa TVA au crédit : son taux se lit dans l'autre sens.
  // (1.390.387) Et une facture à plusieurs taux importée sur UNE ligne de TVA (« 9,9 % ») non plus : `tauxReconnuSx`.
  const tauxDeSx = e => { if (lignesTvaSx(e).length > 1) return 'mixte'; const h = htSx(e) || sommeSx(e, /^[26]/, 'credit'), t = Math.abs(tvaSx(e)); return h > 0 && t > 0 ? tauxReconnuSx(lignesTvaSx(e)[0], h, t) : 'sans'; };
  const journalAchatsSx = () => { const j = ((livresState.livre && livresState.livre.journaux) || []).find(x => /^(AC|HA)|achat/i.test(`${x.code} ${x.libelle || ''}`)); return j ? j.code : 'AC'; };
  // (1.342.0) Un ticket payé en espèces : sa caisse (le premier compte 54 du plan du dossier, sinon 54) et son journal.
  const compteCaisseSx = () => { const r = compteRoleCl(livresState.livre, 'caisse'); if (r && r !== '54') return r; const c = ((livresState.livre && livresState.livre.plan) || []).find(x => /^54/.test(String(x.compte))); return c ? String(c.compte) : compteAuPlan(livresState.livre, '54'); };
  // (1.390.282) Le compte des fournisseurs : celui du cabinet (40100000) quand il l'a dit, sinon 401.
  const c401Sx = () => compteRoleCl(livresState.livre, 'fournisseurs') || compteAuPlan(livresState.livre, '401');
  const journalCaisseSx = () => { const j = ((livresState.livre && livresState.livre.journaux) || []).find(x => /^(CA|CAI)|caisse/i.test(`${x.code} ${x.libelle || ''}`)); return j ? j.code : journalBanqueSx(); };
  const journalBanqueSx = () => { const j = ((livresState.livre && livresState.livre.journaux) || []).find(x => /^(BQ|BAN)|banque/i.test(`${x.code} ${x.libelle || ''}`)); return j ? j.code : 'BQ'; };
  const fichierSx = x => (x.p ? x.p.fichier : x.doc ? x.doc.fichier : null) || { nom: x.titre || 'pièce', type: '' };
  const contenuSx = (dossier, x) => x.p ? api.pieces.contenu(dossier.id, x.p.fichier.id) : api.classeur.contenu(dossier.id, x.doc.id);
  // (1.325.0) La facture électronique reçue (le fichier El Fatoora) : lue sur le serveur dès qu'elle s'ouvre, sans l'IA
  // (lireEfactureCl) ; sa fiche part de ce que le fichier dit, chaque taux de TVA et le timbre compris, au millime.
  const estXmlSx = x => estEfactureCl(fichierSx(x));
  const teifSx = x => (x.lu && x.lu.source === 'teif' && x.lu.detail) || null;
  const deQuiSx = (dossier, x) => {
    if (x.p) {
      const j = jourTunisCl(x.p.recueLe), auj = K.today();
      const hier = new Date(Date.parse(`${auj}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
      const quand = j === auj ? `aujourd'hui à ${heureCl(x.p.recueLe)}` : j === hier ? `hier à ${heureCl(x.p.recueLe)}` : `le ${jjmm(j)}`;
      return `envoyée par ${prenomCl(x.p.de) || prenomCl(dossier.contact) || 'le client'} ${quand}${x.p.texte ? ` · « ${String(x.p.texte).slice(0, 80)} »` : ''}`;
    }
    return x.doc ? `déposée par ${prenomCl(x.doc.deposeNom) || 'le cabinet'} le ${jjmm(jourTunisCl(x.doc.deposeLe))}` : '';
  };
  // Les taux de TVA que ce dossier a déjà écrits sur ses achats : ce que la fiche propose (et « Autre taux… »).
  // (1.342.0) La liste ne proposait que les taux déjà vus dans CE livre : sur un dossier qui n'a encore aucun achat taxé
  // (un dossier tenu au cabinet, une première année), 19 % passait par « Autre taux… ». Les taux que SkanFact propose
  // aussi au client (7, 13, 19 %) sont toujours là ; un taux vu ailleurs s'y ajoute, et « Autre taux… » reste ouvert.
  const TAUX_PROPOSES_SX = ['7', '13', '19'];
  // (1.342.0) Le collaborateur qui a saisi une écriture (le serveur le dit) : la colonne « Par » du brouillard disait « le cabinet »
  // pour tous, alors que c'est ce que regarde celui qui valide. Un identifiant hors de l'équipe (le client, un ancien) : rien.
  // (1.390.121, revue du 30/11, CAB2-8) Un ancien membre garde son nom (le pont le rend, nommé seulement) : sa pièce
  // disait « le cabinet » dès son départ. `ancienSx` dit qu'il n'est plus dans l'équipe.
  const ancienSx = id => !!(id && !((S && S.collaborateurs) || []).some(y => y.id === id) && ((S && S.anciens) || []).some(y => y.id === id));
  const collabNomSx = id => { const c = id && (((S && S.collaborateurs) || []).find(y => y.id === id) || ((S && S.anciens) || []).find(y => y.id === id)); return c && c.nom ? c.nom : ''; };
  // Qui a validé une écriture (le serveur le garde, compta.dater_validation) ; « toi » quand c'est moi.
  const valideurSx = e => (e && e.validePar ? (e.validePar === (S && S.moi) ? 'toi' : collabNomSx(e.validePar)) : '');
  function tauxVusSx() {
    const vus = new Set([...TAUX_PROPOSES_SX, ...ecrituresSx().filter(achatSx).flatMap(e => lignesTvaSx(e).map(tauxDuLibelleSx)).filter(Boolean)]);
    return [...vus].sort((a, b) => Number(a) - Number(b));
  }
  // Ce que ce fournisseur a d'habitude : combien de pièces, et la charge, le taux et le compte de SA DERNIÈRE (1.211.0 : un
  // taux changé sur une pièce, les suivantes le reprennent ; « le plus fréquent » ne suivait jamais). « tous » dit si ses
  // pièces d'avant disent toutes la même chose (« comme ses 4 tickets ») ou non (« comme son dernier ticket »).
  function habitudesSx(nom, sauf) {
    // (1.390.387) Sans sa forme juridique : la facture dit « PNEUS EXPRESS SUARL », le livre « Pneus Express ».
    const n = cleTiersSx(nom);
    if (!n) return { n: 0 };
    // (1.357.2) Les habitudes se lisent sur ses FACTURES : un avoir (le fournisseur au débit) n'a pas de charge au débit, et
    // venu en dernier il ne proposait plus rien.
    const es = ecrituresSx().filter(e => achatSx(e) && e.id !== sauf && cleTiersSx(nomTiersSx(e)) === n && mtSx((ligne40Sx(e) || {}).credit) > 0)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.piece || '').localeCompare(String(b.piece || '')));
    if (!es.length) return { n: 0 };
    const charge = e => ((e.lignes || []).find(l => /^[26]/.test(String(l.compte)) && mtSx(l.debit) > 0) || {}).compte || '';
    const der = es[es.length - 1];
    const compte = charge(der), taux = tauxDeSx(der);
    const c40 = String((ligne40Sx(der) || {}).compte || '');
    const tauxes = lignesTvaSx(der).map(tauxDuLibelleSx); // les taux de sa dernière facture, quand elle en a plusieurs et les nomme
    return { n: es.length, compte, taux, tauxes: tauxes.length > 1 && tauxes.every(Boolean) ? tauxes : [], c40, es, tousCompte: es.every(e => charge(e) === compte), tousTaux: es.every(e => tauxDeSx(e) === taux) };
  }
  // « comme ses 4 tickets » quand toutes disent pareil, « comme son dernier ticket » sinon.
  const commeSx = (h, tous, un, plusieurs, fem) => (!h.n ? '' : h.n === 1 ? `comme ${fem ? 'sa' : 'son'} ${un}` : tous ? `comme ses ${h.n} ${plusieurs}` : `comme ${fem ? 'sa dernière' : 'son dernier'} ${un}`);
  // Un fournisseur que le nom du fichier ou le message nomme (« facture-electricite » : la STEG, s'il est au livre).
  function fournisseurDevineSx(x) {
    const dits = new Set(motsCl(`${fichierSx(x).nom} ${(x.p && x.p.texte) || ''}`));
    const noms = [...new Set(ecrituresSx().filter(achatSx).map(nomTiersSx).filter(Boolean))];
    return noms.find(t => motsCl(t).some(w => dits.has(w) || (VEND_CL[w] || []).some(v => dits.has(v)))) || '';
  }
  // Le numéro qui suit le dernier du journal (« FA-0919 » → « FA-0920 »), jamais un numéro déjà pris.
  function numeroSuivantSx(journal, serie) {
    const pris = new Set(ecrituresSx().map(e => String(e.piece || '')));
    // (1.356.2, joué : le four de la boulangerie) La suite se lit sur les pièces que le CABINET a numérotées : une écriture
    // venue de SkanFact porte le numéro de la facture du fournisseur (« EBA-2611 », Equipements Ben Ali), et la ligne
    // suivante proposait « EBA-2612 » — le numéro d'une facture que ce fournisseur n'a jamais faite, sur la pièce d'un autre.
    const der = ecrituresSx().filter(e => e.journal === journal && e.source !== 'skanfact' && e.source !== 'an' && /\d+$/.test(String(e.piece || '')) && (!serie || String(e.piece).toUpperCase().startsWith(serie)))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.piece).localeCompare(String(b.piece))).pop();
    if (!der) return '';
    const m = /^(.*?)(\d+)$/.exec(String(der.piece));
    // (1.390.299, remonté : « EN-2026-0419 » proposé pour un nouveau fournisseur, la suite de la facture du précédent) Une
    // série n'est celle du JOURNAL que si elle sert à plusieurs fournisseurs ; tapé comme pièce, le numéro de la facture d'un
    // fournisseur n'a de suite que chez lui. Sinon rien ne se propose : une case vide plutôt qu'un numéro faux.
    const meme = e => { const x = /^(.*?)(\d+)$/.exec(String(e.piece || '')); return x && x[1] === m[1] && x[2].length === m[2].length; };
    // (1.390.387) « Station Petrolia Mégrine » importé, « STATION PETROLIA MÉGRINE » lu : un fournisseur, pas deux ; et une
    // écriture sans nom n'en est pas un de plus.
    const tiers = tiersDistinctsSx(ecrituresSx().filter(e => e.journal === journal && e.source !== 'skanfact' && e.source !== 'an' && meme(e)).map(nomTiersSx));
    if (tiers.length < 2) return '';
    let n = Number(m[2]) + 1, p = '';
    for (let i = 0; i < 50; i++, n++) { p = `${m[1]}${String(n).padStart(m[2].length, '0')}`; if (!pris.has(p)) break; }
    return p;
  }
  // (1.211.0) La série des tickets d'un journal (« TK-0923 » → « TK ») : celle que le dossier a déjà, jamais une inventée.
  const serieTicketSx = journal => { const e = ecrituresSx().find(y => y.journal === journal && /^TK/i.test(String(y.piece || ''))); return e ? 'TK' : ''; };
  // Une ligne du relevé, sans écriture, du même montant et à dix jours au plus : la pièce a été payée par là.
  function ligneBanqueSx(ttcM, date) {
    if (!ttcM || !date) return null;
    for (const R of ((livresState.livre && livresState.livre.releves) || [])) {
      for (const l of R.lignes || []) {
        if (l.rapprochement && l.rapprochement.ecritureId) continue;
        if (mtSx(l.montant) !== -ttcM) continue;
        if (Math.abs(Date.parse(`${l.date}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 864e5 > 10) continue;
        return { R, l };
      }
    }
    return null;
  }
  // Les fournisseurs que le cabinet ne vérifie plus pour ce dossier (un réglage de sa fiche).
  const confianceSx = dossier => (Array.isArray(dossier.sansVerifier) ? dossier.sansVerifier : []).map(normSx);
  const dateArriveeSx = x => {
    const j = x.p ? jourTunisCl(x.p.recueLe) : x.doc ? jourTunisCl(x.doc.deposeLe) : K.today();
    if (j.slice(0, 7) === x.mois) return j;
    return new Date(Date.UTC(Number(x.mois.slice(0, 4)), Number(x.mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
  };

  // Les pièces du mois regardé (toute l'année sur « Toute l'année »), et ce que chacune demande.
  function piecesSx(dossier) {
    const s = livresState;
    if (!s.livre) return { pret: true, liste: [], lu: false };
    chargerClasseesCl(dossier); chargerDocsCl(dossier); chargerLecturesCl(dossier);
    const pret = !!(clState.classees && clState.classeesDe === dossier.id && (clState.docs.get(dossier.id) || {}).lu && (clState.lus.get(dossier.id) || {}).lu);
    if (!pret) return { pret: false, liste: [] };
    const m = moisSx();
    const items = modeleCl(dossier, String(s.annee), s.livre);
    const sansJustif = items.filter(x => x.sorte === 'ecr' && x.etat[1] === 'sans justificatif');
    const sansPiece = items.filter(x => x.sorte === 'ecr' && x.rub === 'achats').map(x => x.e.id);
    const conf = confianceSx(dossier);
    const liste = items.filter(x => (x.p || x.doc) && x.etat[2] === 'traiter' && x.rub === 'achats' && !['à importer', 'à ranger'].includes(x.etat[1]) && (x.etat[1] !== 'illisible' || x.p) && (!m || x.mois === m))
      .map(x => ({ ...x, sx: quoiSx(x, sansJustif, conf, sansPiece) }))
      // (1.390.360) À date égale, l'heure d'arrivée de la pièce puis sa clé : l'ordre ne dépendait que de celui du serveur, et
      // la pièce ouverte après une validation changeait d'une machine à l'autre (vu sur GitHub, 22/12/2026).
      .sort((a, b) => (a.sx.k === 'confiance') - (b.sx.k === 'confiance') || String(a.date).localeCompare(String(b.date))
        || String((a.p || {}).recueLe || '').localeCompare(String((b.p || {}).recueLe || '')) || String(a.k).localeCompare(String(b.k)));
    return { pret: true, liste, items };
  }
  // (1.390.385, N17) Les achats du livre qui sont, ou pourraient être, CETTE facture, le plus sûr d'abord. Un avoir ne répète
  // pas une facture : seules des pièces du même sens se comparent.
  const memesAchatsSx = a => ecrituresSx().filter(y => achatSx(y) && y.id !== a.sauf && !y.contrepasseDe).map(y => {
    const l = ligne40Sx(y) || {}, credit = mtSx(l.credit);
    return (credit > 0) === !a.avoir ? { e: y, i: K.memeAchat(a, { tiers: nomTiersSx(y), piece: y.piece, libelle: y.libelle, ttc: credit > 0 ? ttcSx(y) : mtSx(l.debit), date: y.date }) } : { i: '' };
  }).filter(o => o.i).sort((p, q) => (p.i === 'ressemble') - (q.i === 'ressemble'));
  // Avant d'écrire : la question, avec l'achat déjà au livre. Vrai : on écrit.
  async function pasDejaAuLivreSx(a) {
    const o = memesAchatsSx(a)[0];
    if (!o) return true;
    const y = o.e;
    return confirmDialog(o.i === 'sur' ? 'Déjà au livre ?' : 'Peut-être déjà au livre ?', `<p id="sx-deja-au-livre"><b>${esc(y.piece || 'Une écriture')}</b> ${esc(deFr(nomTiersSx(y)))}, du ${esc(fmtJourCourt(y.date))}, ${esc(dtSx(ttcSx(y)))} DT, ${o.i === 'sur' ? `porte déjà le numéro <b>${esc(a.numero)}</b>` : 'a le même fournisseur, le même total et la même date'}. L'écrire encore compterait la facture et sa TVA deux fois.</p>`, 'L\'écrire quand même', false, null, { prudent: true });
  }
  function quoiSx(x, sansJustif, conf, sansPiece) {
    if (x.etat[1] === 'illisible') return { k: 'illisible', ton: 'rouge', mot: 'illisible' };
    const e = x.numE ? ecrituresSx().find(y => y.id === x.numE) : null;
    if (x.etat[1] === 'à vérifier' && e) {
      if (x.lu && x.lu.date && String(x.lu.date).slice(0, 7) !== String(e.date).slice(0, 7)) return { k: 'mois', e, ton: 'ambre', mot: 'à reclasser' };
      if (conf.includes(normSx(nomTiersSx(e)))) return { k: 'confiance', e, ton: 'gris', mot: 'de confiance' };
      return { k: 'verifier', e, ton: 'ambre', mot: 'à vérifier' };
    }
    if (x.etat[1] === 'en double ?' && !sxState.saisir.has(x.k)) return { k: 'double', ton: 'ambre', mot: 'en double ?' };
    const dit = { total: x.lu && (!x.lu.devise || x.lu.devise === 'TND') && x.lu.total ? x.lu.total : null, numero: x.lu && x.lu.numero, fournisseur: x.lu && x.lu.fournisseur,
      texte: `${fichierSx(x).nom} ${(x.p && x.p.texte) || ''}`, mois: x.mois };
    if (!sxState.saisir.has(x.k)) {
      const c = sansJustif.map(c2 => ({ c: c2, i: indiceAchatCl({ num: c2.num, tiers: c2.titre, objet: `${c2.e.libelle || ''} ${(c2.e.lignes || []).map(l => l.libelle || '').join(' ')}`, montant: c2.montant, mois: c2.mois }, dit) }))
        .filter(o => o.i).sort((a, b) => INDICES_CL.indexOf(a.i) - INDICES_CL.indexOf(b.i))[0];
      if (c) return { k: 'deja', e: c.c.e, i: c.i, ton: 'bleu', mot: 'déjà saisie ?' };
      // (1.390.385, N17) Et parmi TOUS les achats sans pièce jointe, ceux du cabinet compris (saisis, importés) : la même facture
      // venue du journal puis en photo entrait deux fois, et sa TVA avec elle.
      const o = memesAchatsSx({ four: dit.fournisseur, numero: dit.numero, ttc: dit.total ? millimesSx(dit.total) : 0, date: x.lu && x.lu.date }).find(z => (sansPiece || []).includes(z.e.id));
      if (o) return { k: 'deja', e: o.e, i: o.i, ton: 'bleu', mot: 'déjà saisie ?' };
    }
    if (x.lu && x.lu.devise && x.lu.devise !== 'TND') return { k: 'devise', ton: 'ambre', mot: 'en devises' };
    return { k: 'saisir', ton: 'ambre', mot: 'à saisir' };
  }

  // La fiche d'une pièce à saisir : proposée une fois, puis telle que le comptable la corrige.
  function ficheSx(x) {
    let f = sxState.fiches.get(x.k);
    // (1.325.0) Le fichier se lit après l'ouverture de la fiche : elle repart de lui, tant que rien n'y a été tapé.
    if (f && !(((teifSx(x) && !f.teif) || (piedSx(x) && !f.pied && !f.devise)) && !f.touchee)) return f;
    const lu = x.lu || null, tnd = !lu || !lu.devise || lu.devise === 'TND';
    const four = (lu && lu.fournisseur) || fournisseurDevineSx(x);
    const h = habitudesSx(four);
    const j = journalAchatsSx();
    // Un ticket de caisse n'est pas une facture à son nom : sa TVA ne se récupère sans doute pas (À VÉRIFIER).
    const ticket = motPiecesSx(x)[0] === 'ticket';
    // (1.390.390) Un dossier qui ne récupère pas la TVA part de « Sans TVA récupérable », quoi que la pièce (ou le fichier) porte.
    const regime = sansTvaSx();
    f = {
      four, fourSrc: lu && lu.fournisseur ? 'lu' : four ? 'nom' : '',
      date: (lu && lu.date) || dateArriveeSx(x), dateSrc: lu && lu.date ? 'lu' : 'arrivee',
      ttc: lu && lu.total && tnd ? dtSx(millimesSx(lu.total)) : '', ttcSrc: lu && lu.total && tnd ? 'lu' : '',
      tva: regime ? 'sans' : h.n && h.taux !== 'mixte' ? h.taux : ticket ? 'sans' : '', tvaAutre: '', tvaSrc: regime ? 'regime' : h.n && h.taux !== 'mixte' ? 'hab' : ticket ? 'ticket' : '',
      compte: h.n ? h.compte : '', compteSrc: h.n ? 'hab' : '',
      c40: h.c40 || c401Sx(), journal: j, serie: ticket ? serieTicketSx(j) : '', numero: (lu && lu.numero) || '',
      paye: true, devise: tnd ? '' : String(lu.devise), montantDev: tnd ? '' : String(lu.total || '').replace('.', ','), taux: tnd ? '' : prefs.get(`sxTaux:${lu.devise}`, '') || '',
    };
    { const p = pieceProposeeSx(f, h); f.piece = p.piece; f.pieceSrc = p.src; }
    // Sa dernière facture a plusieurs taux : une ligne par taux s'ouvre, leurs montants à taper.
    if (f.tva === '' && h.taux === 'mixte' && h.tauxes.length && !(tnd && (teifSx(x) || piedSx(x)))) { f.tva = 'lignes'; f.tvaSrc = 'hab'; f.tvas = lignesDeTauxSx(f, h); }
    // (1.325.0) Le fichier El Fatoora dit chaque taux de TVA (et sa base) et le timbre : la fiche les prend tels quels,
    // « Celles du fichier » ; un avoir s'écrit à l'envers. Rien de deviné : le compte de la charge reste celui de ses habitudes.
    const D = tnd ? teifSx(x) : null;
    if (D) {
      f.teif = D; f.teifTotal = lu.total; f.avoir = !!D.avoir;
      if ((D.tva || []).length && !regime) { f.tva = 'fichier'; f.tvaSrc = 'lu'; }
      const tb = millimesSx(D.timbre);
      if (tb > 0) { f.timbre = dtSx(tb); f.timbreSrc = 'lu'; }
    } else if (tnd) partirDuPiedSx(f, x);
    sxState.fiches.set(x.k, f);
    return f;
  }
  const montantDevSx = f => { const n = Number(String(f.montantDev).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? money(n, f.devise) : '—'; };
  const tauxEffectifSx = f => (f.devise ? 0 : f.tva === 'autre' ? Number(String(f.tvaAutre).replace(',', '.')) || 0 : f.tva && f.tva !== 'sans' ? Number(f.tva) : 0);
  // La contre-valeur en millimes, en entiers : 2 350,00 € × 3,3812. (1.390.504) Le montant au millième (un dinar libyen en a trois) et le cours à six décimales, comme chez
  // l'entreprise : 0,02207 dinar pour un dinar algérien passait à 0,0221, quatorze dinars de trop sur dix mille.
  function contreValeurSx(f) {
    const c = Math.round(Number(String(f.montantDev).replace(/[\s  ]/g, '').replace(',', '.')) * 1000);
    const t = Math.round(Number(String(f.taux).replace(/[\s  ]/g, '').replace(',', '.')) * 1e6);
    return Number.isFinite(c) && Number.isFinite(t) && c > 0 && t > 0 ? Math.round(c * t / 1e6) : 0;
  }
  // L'écriture que la fiche écrit (en millimes), et pourquoi elle ne s'écrit pas encore.
  // (1.325.0) Les taux du fichier El Fatoora : une ligne de TVA par taux, chacune au millime du fichier ; la charge prend le
  // reste du total (le hors taxes et le timbre). Le total changé n'est plus celui du fichier : la fiche le dit, sans écrire.
  // (1.390.387) La même écriture pour une photo lue dont tout retombe (« Celles de la pièce ») et pour « Plusieurs taux… ».
  function ecritureFichierSx(f) {
    const T = tvasDeLaFicheSx(f), tvas = T.tvas, duFichier = f.tva === 'fichier', de = duFichier ? 'du fichier' : 'de la pièce';
    const ttc = millimesSx(f.ttc), timbre = millimesSx(f.timbre || '0') || 0, four = String(f.four || '').trim();
    const tva = tvas.reduce((a, t) => a + t.m, 0), charge = ttc - tva, fichier = (duFichier && millimesSx(f.teifTotal || '')) || 0;
    const lib = `${f.avoir ? 'Avoir ' : ''}${four}${f.numero ? ` · ${f.numero}` : ''}`.slice(0, 120);
    const refus = !four ? ['four', 'Le fournisseur manque : écris son nom.']
      : !/^\d{4}-\d{2}-\d{2}$/.test(f.date || '') ? ['date', 'La date manque : celle de la pièce.']
        : String(f.date).slice(0, 4) !== String(livresState.annee) ? ['date', `Le ${fmtJourCourt(f.date)} n'est pas dans l'exercice ${livresState.annee}.`]
          : !(ttc > 0) ? ['ttc', `Le total TTC manque : celui ${de}, en dinars.`]
            : fichier && ttc !== fichier ? ['ttc', `Le total n'est plus celui du fichier (${dtSx(fichier)}) : remets-le, ou choisis un taux.`]
              : T.refus ? T.refus : !(charge - timbre > 0) ? ['timbre', `Le timbre et la TVA dépassent le total : remets ceux ${de}.`]
                : !/^\d{2,12}$/.test(String(f.compte || '').trim()) ? ['compte', 'Le compte de la charge manque : son numéro (6061, 6066…).']
                  : null;
    const sens = (m, l) => (f.avoir ? { ...l, debit: 0, credit: m } : { ...l, debit: m, credit: 0 });
    const lignes = [
      sens(charge, { compte: String(f.compte || '').trim(), libelle: lib }),
      ...tvas.map(t => sens(t.m, { compte: tvaCompteSx(), libelle: `TVA ${t.taux.replace('.', ',')} % · ${four}`.slice(0, 120) })),
      f.avoir ? { compte: f.c40 || c401Sx(), libelle: lib, debit: ttc, credit: 0, tiers: four } : { compte: f.c40 || c401Sx(), libelle: lib, debit: 0, credit: ttc, tiers: four },
    ];
    return { ttc, ht: charge - timbre, tva, taux: 'fichier', timbre, lib, lignes, refus };
  }
  function ecritureSx(f) {
    if (f.tva === 'fichier' && f.teif && !f.devise) return ecritureFichierSx(f);
    if ((f.tva === 'piece' || f.tva === 'lignes') && !f.devise) { if (suitLaPieceSx(f)) return ecritureFichierSx(f); f = { ...f, tva: f.pied.tva[0].taux }; }
    const ttc = f.devise ? contreValeurSx(f) : millimesSx(f.ttc);
    const taux = tauxEffectifSx(f);
    // (1.221.0, l'épreuve d'un mois) Le timbre de la facture (1,000 DT sur la farine de la Minoterie) n'a pas de TVA : il sort
    // de la base, et va à la charge avec le HT, comme le fait l'achat chez le client (core.js : charge + frais). Sans lui, la
    // fiche déduisait 78,465 DT au lieu des 78,400 écrits sur la facture. Rien par défaut : la case vaut 0 tant qu'on n'y tape rien.
    const timbre = f.devise ? 0 : millimesSx(f.timbre || '0') || 0, base = ttc - timbre;
    const ht = taux ? Math.round(base * 100 / (100 + taux)) : base, tva = base - ht;
    const lib = `${String(f.four || '').trim()}${f.numero ? ` · ${f.numero}` : ''}${f.devise ? ` · ${montantDevSx(f).replace(/[\u202f\u00a0]/g, ' ')} à ${String(f.taux).replace('.', ',')}` : ''}`.slice(0, 120);
    const refus = !String(f.four || '').trim() ? ['four', 'Le fournisseur manque : écris son nom.']
      : !/^\d{4}-\d{2}-\d{2}$/.test(f.date || '') ? ['date', 'La date manque : celle de la pièce.']
        : String(f.date).slice(0, 4) !== String(livresState.annee) ? ['date', `Le ${fmtJourCourt(f.date)} n'est pas dans l'exercice ${livresState.annee}.`]
          : f.devise && !(Number(String(f.taux).replace(',', '.')) > 0) ? ['taux', `Le taux de change manque : celui du ${fmtJourCourt(f.date)} (À VÉRIFIER\u2060).`]
            : !(ttc > 0) ? ['ttc', f.devise ? 'Le montant en devises manque.' : 'Le total TTC manque : celui de la pièce, en dinars.']
              : timbre && !(base > 0) ? ['timbre', 'Le timbre dépasse le total : le total TTC le comprend déjà.']
              : !f.devise && f.tva === '' ? ['tva', 'La TVA manque : choisis le taux de la pièce, ou « Sans TVA récupérable ».']
                : !f.devise && f.tva === 'autre' && !(taux > 0) ? ['tva', 'Le taux de TVA manque.']
                  : !/^\d{2,12}$/.test(String(f.compte || '').trim()) ? ['compte', 'Le compte de la charge manque : son numéro (6061, 6066…).']
                    : null;
    const lignes = [
      { compte: String(f.compte || '').trim(), libelle: lib, debit: ht + timbre, credit: 0 },
      ...(tva ? [{ compte: tvaCompteSx(), libelle: `TVA ${String(taux).replace('.', ',')} % · ${String(f.four || '').trim()}`.slice(0, 120), debit: tva, credit: 0 }] : []),
      { compte: f.c40 || c401Sx(), libelle: lib, debit: 0, credit: ttc, tiers: String(f.four || '').trim() },
    ];
    // (1.325.0) Un avoir (lu dans son fichier) s'écrit à l'envers : le fournisseur au débit, la charge et la TVA reprises.
    if (f.avoir) return { ttc, ht, tva, taux, timbre, lib: `Avoir ${lib}`.slice(0, 120), lignes: lignes.map(l => ({ ...l, libelle: l.libelle === lib ? `Avoir ${lib}`.slice(0, 120) : l.libelle, debit: l.credit, credit: l.debit })), refus };
    return { ttc, ht, tva, taux, timbre, lib, lignes, refus };
  }
  const versLeLivreSx = lignes => lignes.map(l => ({ compte: l.compte, libelle: l.libelle, debit: l.debit / 1000, credit: l.credit / 1000, ...(l.tiers ? { tiers: l.tiers, tiersId: null, lettre: '' } : {}) }));

  // ---------- le dessin ----------
  const SRC_SX = { lu: ['lu', SX_IC.ok, 'lu sur la pièce'], nom: ['hab', SX_IC.rel, 'd\'après le nom du fichier'], hab: ['hab', SX_IC.rel, ''], arrivee: ['ambre', '!', 'date d\'arrivée : mets celle de la pièce'], calc: ['calc', '=', 'numéro suivant'] };
  const srcSx = (k, t) => { const s = SRC_SX[k]; return s ? `<span class="sx-src ${s[0]}">${s[1]} ${esc(t || s[2])}</span>` : '<span class="sx-src"></span>'; };
  // (1.390.387) Ticket ou facture : ce que la lecture a vu d'abord, sinon le message et le nom du fichier.
  const motPiecesSx = x => { const n = (piedSx(x) || {}).nature; return n === 'ticket' || (n !== 'facture' && ((x.p && x.p.genre === 'ticket') || /ticket/i.test(fichierSx(x).nom))) ? ['ticket', 'tickets'] : ['facture', 'factures']; };

  // (1.211.0) La pièce qui suit dans la bande, nommée dans la ligne des touches (« ouvre la pièce suivante (Minoterie…) »).
  const suivanteSx = x => { const L = (sxState.dernier || { liste: [] }).liste, i = L.findIndex(y => y.k === x.k), y = i < 0 ? null : L[i + 1]; return y ? ` (${courtSx(y)})` : ''; };
  // (1.211.0) Une pièce pas encore lue : « Lire la pièce » (avec l'accord du client), ou pourquoi elle se lit à l'œil.
  function lireSx(dossier, x) {
    // (1.390.387) Lue avant que la lecture garde son timbre et sa TVA : elle se relit, sur un clic.
    const ancienne = !!(x.lu && !x.lu.detail && !estXmlSx(x) && (!x.lu.devise || x.lu.devise === 'TND'));
    if ((x.lu && !ancienne) || (!x.p && !x.doc)) return '';
    if (estXmlSx(x)) {
      const e = (clState.ef || new Map()).get(x.k);
      return `<small class="sx-aide" id="sx-ef-etat">${e && e.etape === 'refus' ? esc(e.motif) : navigator.onLine === false ? 'Le fichier El Fatoora se lit avec le réseau, sur le serveur de SkanFact.' : 'Le fichier El Fatoora se lit sur le serveur de SkanFact, sans l\'IA…'}</small>`;
    }
    const L = clState.lus.get(dossier.id) || {}, encours = clState.lit && clState.lit.k === x.k;
    if (L.ia) return `<button type="button" class="btn btn-sm cl-ia-btn${encours ? ' cl-ia-encours' : ''}" id="sx-lire"${encours || clState.lit || navigator.onLine === false ? ` disabled title="${encours || clState.lit ? 'La lecture est en cours' : 'Attend le retour du réseau'}"` : ''}>${CL_IC.ia}${encours ? 'Lecture en cours…' : ancienne ? 'Relire la pièce, avec son timbre et sa TVA' : 'Lire la pièce'}</button>`;
    return L.coupee && !x.lu ? `<small class="sx-aide">${esc(cap(prenomCl(dossier.contact) || 'le client'))} a coupé la lecture de ses pièces : celle-ci se lit à l'œil.</small>` : '';
  }
  function barreSx(P, dossier) {
    const L = P.liste, i = Math.max(0, L.findIndex(x => x.k === sxState.sel));
    const km = sxState.mode === 'km';
    const m = moisSx();
    const conf = L.filter(x => x.sx.k === 'confiance');
    // (1.356.3) Au kilomètre ne se saisissent que les pièces « à saisir » (et en devises) : les autres (à vérifier,
    // illisible, en double, déjà saisie) se traitent face à la pièce. « 4 pièces à traiter » au-dessus d'une grille qui
    // n'en prend qu'une faisait chercher les trois autres ; le compte dit lesquelles se saisissent ici.
    const iciKm = L.filter(x => x.sx.k === 'saisir' || x.sx.k === 'devise').length, ailleursKm = L.length - iciKm;
    const nav = km
      ? `<span class="sx-n"><b>${m ? `Achats ${esc(deMois(m))}` : `Achats de ${esc(livresState.annee)}`}</b><span class="mu" id="sx-km-compte">journal ${esc(journalAchatsSx())} · ${esc(pl(L.length, 'pièce à traiter', 'pièces à traiter'))}${ailleursKm ? ` · ${iciKm ? `${esc(pl(iciKm, 'se saisit', 'se saisissent'))} ici, ${ailleursKm} face à la pièce` : `${L.length > 1 ? 'elles se traitent' : 'elle se traite'} face à la pièce`}` : ''}</span></span>`
      : `<span class="sx-n"><button type="button" class="btn btn-sm sx-fl" id="sx-prec" aria-label="Pièce d'avant"${i ? '' : ' disabled'}>${PC_IC.g}</button><b id="sx-rang">Pièce ${i + 1} sur ${L.length}</b><button type="button" class="btn btn-sm sx-fl" id="sx-suiv" aria-label="Pièce suivante"${i < L.length - 1 ? '' : ' disabled'}>${PC_IC.d}</button></span>
        <ol class="sx-p" aria-label="Les pièces à traiter">${L.map(x => `<li><button type="button" class="${x.k === L[i].k ? 'on ' : ''}${x.sx.ton}" data-sx-k="${esc(x.k)}" aria-pressed="${x.k === L[i].k}" title="${esc(`${x.titre} · ${x.sx.mot}`)}"><i aria-hidden="true">${x.photo ? CL_IC.photo : CL_IC.pdf}</i>${esc(courtSx(x))}</button></li>`).join('')}</ol>`;
    return `<div class="sx-barre">${nav}<span class="sx-esp"></span>${conf.length > 1 && !km && peutValiderCl(dossier) ? `<button type="button" class="btn btn-sm" id="sx-conf-tout">Marquer vérifiées les ${conf.length} de confiance</button>` : ''}
      <div class="sx-mode" role="group" aria-label="Comment saisir"><button type="button" data-sx-mode="face" aria-pressed="${!km}">${CL_IC.pdf} Face à la pièce</button><button type="button" data-sx-mode="km" aria-pressed="${km}">${SX_IC.clavier} Au kilomètre</button></div></div>`;
  }
  const courtSx = x => { const t = String((x.lu && x.lu.fournisseur) || (x.sx.e && nomTiersSx(x.sx.e)) || (sxState.fiches.get(x.k) || {}).four || fichierSx(x).nom.replace(/\.[a-z0-9]{2,4}$/i, '')); return t.length > 22 ? `${t.slice(0, 20)}…` : t; };

  function visionneuseSx(dossier, x, petit) {
    const f = fichierSx(x), xml = estXmlSx(x), photo = !xml && !/pdf/.test(f.type || '') && !/\.pdf$/i.test(f.nom);
    return `<div class="sx-dv${petit ? ' petit' : ''}${xml ? ' ef' : ''}"><div class="sx-dv-t"><span class="sx-f-ic">${photo ? CL_IC.photo : CL_IC.pdf}</span><span class="sx-dv-n"><b>${esc(f.nom)}</b><small>${esc(`${xml ? 'facture électronique (El Fatoora) · ' : ''}${deQuiSx(dossier, x)}`)}</small></span>
        <span class="sx-dv-z">${petit || xml ? '' : `<button type="button" class="btn btn-sm sx-fl" data-sx-z="-1" aria-label="Plus petit">${PC_IC.moins}</button><span id="sx-zoom">${Math.round(sxState.zoom * 100)} %</span><button type="button" class="btn btn-sm sx-fl" data-sx-z="1" aria-label="Plus grand">${PC_IC.plus}</button>${photo ? `<button type="button" class="btn btn-sm" id="sx-tourner">${PC_IC.tourne} Tourner</button>` : ''}`}<button type="button" class="btn btn-sm" id="sx-grand">${PC_IC.grand} En grand</button></span></div>
      <div class="sx-dv-f" id="sx-papier" data-k="${esc(x.k)}"><span class="mu">Ouverture de la pièce…</span></div></div>`;
  }

  function ficheSaisirSx(dossier, x) {
    const f = ficheSx(x), E = ecritureSx(f), h = habitudesSx(f.four);
    const [un, plusieurs] = motPiecesSx(x);
    const valide = peutValiderCl(dossier);
    const fem = un === 'facture';
    const habT = commeSx(h, h.tousTaux, un, plusieurs, fem), habC = commeSx(h, h.tousCompte, un, plusieurs, fem);
    const banque = !f.devise && !f.avoir && E.ttc > 0 ? ligneBanqueSx(E.ttc, f.date) : null;
    const D = f.teif || null, luT = D ? 'lu dans le fichier' : '';
    const carte = banque && /CARTE|\bCB\b|TPE/i.test(banque.l.libelle || '');
    const taux = tauxVusSx();
    const plan = ((livresState.livre || {}).plan || []);
    const nomC = c => ((plan.find(y => y.compte === String(c)) || {}).libelle) || KC.libelleDuPlan(String(c || '')) || '';
    const ch = (lab, id, champ, src) => `<div class="sx-fi-r"><label class="sx-fi-l" for="${id}">${lab}</label>${champ}${src}</div>`;
    // (1.325.0) « Celles du fichier » : chaque taux et son montant, tels que le fichier El Fatoora les dit.
    // (1.390.387) « Celles de la pièce » : les mêmes, lus sur une photo. « Plusieurs taux… » : une ligne par taux, à taper.
    const tauxF = D ? (D.tva || []).map(t => pctSx(t.taux)) : [], tauxP = f.pied && !f.devise ? f.pied.tva.map(t => pctSx(t.taux)) : [];
    const tvaSel = `<select id="sx-tva" class="sx-in">${tauxF.length ? `<option value="fichier"${f.tva === 'fichier' ? ' selected' : ''}>Celles du fichier : ${esc(tauxF.join(' et '))}</option>` : ''}${tauxP.length ? `<option value="piece"${f.tva === 'piece' ? ' selected' : ''}>Celle${tauxP.length > 1 ? 's' : ''} de la pièce : ${esc(enumererSx(tauxP))}</option>` : ''}<option value=""${f.tva === '' ? ' selected' : ''}>À choisir</option><option value="sans"${f.tva === 'sans' ? ' selected' : ''}>Sans TVA récupérable</option>${taux.map(t => `<option value="${esc(t)}"${f.tva === t ? ' selected' : ''}>${esc(t.replace('.', ','))} % de TVA</option>`).join('')}<option value="lignes"${f.tva === 'lignes' ? ' selected' : ''}>Plusieurs taux…</option><option value="autre"${f.tva === 'autre' ? ' selected' : ''}>Autre taux…</option></select>`;
    const devise = f.devise ? `<div class="sx-taux"><div><small>En ${esc(f.devise)}</small><b id="sx-mdev-v">${esc(montantDevSx(f))}</b></div>
        <div><small>Taux du ${esc(jjmm(f.date))} (À VÉRIFIER\u2060)</small><label class="sx-taux-in">× <input id="sx-taux" class="sx-in" inputmode="decimal" autocomplete="off" value="${esc(f.taux)}" placeholder="3,3812" aria-label="Le taux de change, en dinars pour 1 ${esc(f.devise)}"></label></div>
        <div class="eg"><small>Au livre, en dinars</small><b id="sx-cv">${E.ttc ? `${esc(dtSx(E.ttc))} DT` : '—'}</b></div></div>
      <ul class="sx-ck"><li class="info"><i>i</i><span><b>Au paiement, l'écart de change s'écrit à part</b><small>si le virement se fait à un autre taux : une perte (656) ou un gain (756), À VÉRIFIER\u2060</small></span></li>
        <li class="info"><i>i</i><span><b>La TVA et les droits payés à la douane</b><small>arrivent avec la déclaration en douane du transitaire : une pièce à part, à demander</small></span>${dossier.manual ? '' : `<button type="button" class="cp-plus" id="sx-douane">Demander</button>`}</li></ul>` : '';
    return `<div class="sx-fi" id="sx-fiche" data-arrondi-hote><div class="sx-fi-t"><div><b>${esc(f.devise ? `${f.four || fichierSx(x).nom} · facture en ${f.devise === 'EUR' ? 'euros' : f.devise}` : x.lu && x.lu.fournisseur ? `${x.lu.fournisseur}${x.lu.numero ? ` · ${f.avoir ? 'avoir' : un} ${x.lu.numero}` : ''}` : fichierSx(x).nom)}</b><small>${esc(D ? 'lue dans le fichier El Fatoora, sans l\'IA : chaque montant est celui du fichier, au millime' : x.lu ? `lue par SkanFact ${x.lu.luLe ? `le ${jjmm(jourTunisCl(x.lu.luLe))}` : ''} : chaque champ lu se vérifie sur la pièce` : 'pas encore lue : la fiche part de ses pièces d\'avant')}</small>${lireSx(dossier, x)}</div><span class="cl-st ambre">${esc(x.sx.mot)}</span></div>
      <div class="sx-fi-g">
        ${ch('Fournisseur', 'sx-four', `<span class="sx-cpt sx-cpt-f"><input id="sx-four" class="sx-in" autocomplete="off" list="sx-fours" value="${esc(f.four)}" placeholder="Son nom"><small id="sx-c40" class="mono" title="Son compte : celui de ses écritures d'avant, ou 401">${esc(f.c40 || c401Sx())}</small></span><datalist id="sx-fours">${[...new Set(ecrituresSx().filter(achatSx).map(nomTiersSx).filter(Boolean))].map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>`, f.fourSrc === 'lu' ? srcLuSx(f, 'fournisseur', srcSx('lu', luT)) : f.fourSrc ? srcSx(f.fourSrc) : h.n ? srcSx('hab', `${h.n} ${h.n > 1 ? plusieurs : un} au livre`) : '<span class="sx-src ambre">nouveau fournisseur</span>')}
        ${ch('Date', 'sx-date', `<input id="sx-date" class="sx-in" autocomplete="off" value="${esc(f.date ? fmtJourCourt(f.date) : '')}" placeholder="24/09/2026">`, f.dateSrc === 'lu' ? srcLuSx(f, 'date', srcSx('lu', luT || 'lu')) : srcSx(f.dateSrc))}
        ${f.devise ? ch('Montant', 'sx-mdev', `<input id="sx-mdev" class="sx-in" inputmode="decimal" autocomplete="off" value="${esc(f.montantDev)}">`, `<span class="sx-src">${esc(f.devise)}</span>`)
          : ch('Total TTC', 'sx-ttc', `<input id="sx-ttc" class="sx-in montant" inputmode="decimal" autocomplete="off" value="${esc(f.ttc)}" placeholder="85,000">`, f.ttcSrc === 'lu' ? srcLuSx(f, 'totalTTC', srcSx('lu', luT || 'lu')) : srcSx(f.ttcSrc))}
        ${f.devise ? '' : ch('Timbre', 'sx-timbre', `<input id="sx-timbre" class="sx-in mono" inputmode="decimal" autocomplete="off" value="${esc(f.timbre || '')}" placeholder="0,000">`, f.timbreSrc === 'lu' ? srcLuSx(f, 'timbre', srcSx('lu', `${luT || 'lu'} · sans TVA`)) : '<span class="sx-src">sans TVA : hors de sa base</span>')}
        ${f.devise ? '' : ch('TVA', 'sx-tva', `<span class="sx-tva">${tvaSel}${f.tva === 'autre' ? `<input id="sx-tva-autre" class="sx-in" inputmode="decimal" autocomplete="off" value="${esc(f.tvaAutre)}" placeholder="%" aria-label="Le taux de TVA, en %">` : ''}</span>`, srcTvaSx(f, h, habT))}
        ${!f.devise && f.tva === 'lignes' ? tvasHtml(f) : ''}
        ${ch('Compte', 'sx-compte', `<span class="sx-cpt"><input id="sx-compte" class="sx-in mono" autocomplete="off" value="${esc(f.compte)}" placeholder="Numéro"><small id="sx-compte-nom">${esc(nomC(f.compte))}</small></span>`, f.compteSrc === 'hab' && f.compte === h.compte ? srcSx('hab', habC) : f.devise ? '<span class="sx-src">ou une immobilisation ? À VÉRIFIER\u2060</span>' : '<span class="sx-src"></span>')}
        ${ch('Pièce', 'sx-piece', `<input id="sx-piece" class="sx-in mono" autocomplete="off" value="${esc(f.piece)}">`, f.pieceSrc === 'lu' ? srcLuSx(f, 'numero', srcSx('lu', luT || 'lu')) : f.piece && f.piece === numeroSuivantSx(f.journal, f.serie) ? srcSx('calc', `numéro suivant · ${f.serie ? 'série des tickets · ' : ''}journal ${f.journal}`) : `<span class="sx-src">journal ${esc(f.journal)}</span>`)}
      </div>
      ${!f.devise && (f.tvaSrc === 'hab' || f.compteSrc === 'hab' || f.tvaSrc === 'ticket') ? `<p class="sx-aide" id="sx-suivent">${h.n && (D || f.tva === 'piece' || ['nulle', 'regime'].includes(f.tvaSrc)) ? `Le compte reprend ${fem ? 'sa dernière' : 'son dernier'} ${esc(un)}${f.tvaSrc === 'regime' ? '' : ` (la TVA, elle, vient ${D ? 'du fichier' : 'de la pièce'})`} : changé ici, ${fem ? 'les prochaines' : 'les prochains'} ${esc(plusieurs)} ${esc(deFr(f.four || 'ce fournisseur'))} le reprendront.` : h.n ? `La TVA et le compte reprennent ${fem ? 'sa dernière' : 'son dernier'} ${esc(un)} : changés ici, ${fem ? 'les prochaines' : 'les prochains'} ${esc(plusieurs)} ${esc(deFr(f.four || 'ce fournisseur'))} les reprendront.` : `Enregistrés, la TVA et le compte se proposeront pareil pour ${fem ? 'les prochaines' : 'les prochains'} ${esc(plusieurs)} de ${esc(f.four || 'ce fournisseur')}.`}</p>` : ''}
      ${devise}${D ? controlesFichierSx(dossier, f) : ''}<div id="sx-pied-dit"${f.pied ? '' : ' hidden'}>${controlesPiedSx(f)}</div>
      ${banque ? `<label class="sx-paye"><input type="checkbox" id="sx-paye"${f.paye ? ' checked' : ''}><span><b>Payée ${carte ? 'par carte ' : ''}le ${esc(jjmm(banque.l.date))}</b><small>« ${esc(banque.l.libelle)} ${esc(dtSx(-mtSx(banque.l.montant)))} » est sur le relevé ${esc(banque.R.banque || 'de banque')}, sans écriture : coché, son règlement s'écrit et se rapproche en même temps</small></span></label>` : ''}
      ${!banque && !f.devise && !f.avoir ? `<label class="sx-paye"><input type="checkbox" id="sx-especes"${f.especes ? ' checked' : ''}><span><b>Payée en espèces, le jour de la pièce</b><small>aucun relevé ne la montre : cochée, son règlement s'écrit en caisse (${esc(compteCaisseSx())}) le même jour, et ${esc(f.four || 'le fournisseur')} ne reste pas dû</small></span></label>` : ''}
      <div class="sx-ec"><div class="sx-ec-t"><b>L'écriture qui s'écrit</b><button type="button" class="cp-plus" id="sx-lignes">Ouvrir en lignes</button></div>
        <table class="sx-t"><tbody id="sx-ec-l">${lignesEcritureSx(f, banque)}</tbody></table></div>
      <p class="sx-refus${sxState.tente.has(x.k) ? '' : ' reste'}" id="sx-refus" role="status"${E.refus ? '' : ' hidden'}>${E.refus ? esc(E.refus[1]) : ''}</p>
      <p class="sx-refus reste" id="sx-arrondi" data-note-arrondi role="note" hidden></p>
      <div class="sx-gestes">${valide ? '<button type="button" class="btn btn-primary" id="sx-ok-valider">Enregistrer et valider <kbd>↵</kbd></button><button type="button" class="btn" id="sx-ok">Au brouillard</button>'
        : `<button type="button" class="btn btn-primary" id="sx-ok">Enregistrer au brouillard <kbd>↵</kbd></button>`}<button type="button" class="btn" id="sx-autre">Autre chose…</button>${valide ? '' : `<span class="fd-qui" id="sx-qui-valide">${esc(cap(reviseurCl(dossier)))} valide le brouillard</span>`}</div>
      <p class="sx-touches">${SX_IC.clavier}<span><kbd>Tab</kbd> champ suivant · <kbd>↵</kbd> ${valide ? 'enregistre, valide' : 'enregistre au brouillard'} et ouvre la pièce suivante${esc(suivanteSx(x))} · <kbd>Alt</kbd>+<kbd>→</kbd> passe la pièce · <kbd>Alt</kbd>+<kbd>L</kbd> en lignes</span></p></div>`;
  }
  // (1.325.0) Ce que le fichier El Fatoora dit de plus qu'une photo : à qui il est adressé, s'il est signé, s'il est un avoir.
  function controlesFichierSx(dossier, f) {
    const D = f.teif, L = [];
    if (D.ailleurs) L.push(['ko', `Adressée à ${D.ailleurs.nom || 'une autre société'}${D.ailleurs.identifiant ? ` (${D.ailleurs.identifiant})` : ''}, pas à ${dossier.name}`, 'le fichier nomme un autre acheteur : à demander avant de la saisir']);
    L.push(D.signe ? ['ok', `Fichier signé${D.refTtn ? ` · réf. TTN ${D.refTtn}` : ''}`, 'chaque montant vient du fichier, au millime : rien n\'a été lu par l\'IA']
      : ['att', 'Le fichier n\'est pas signé', 'les montants viennent du fichier ; sa TVA se déduit-elle sans la signature ? À VÉRIFIER\u2060']);
    if (D.avoir) L.push(['info', 'Un avoir : l\'écriture est à l\'envers', `${D.refFacture ? `il diminue la facture ${D.refFacture}` : 'il diminue une facture'} ; la charge et la TVA se reprennent`]);
    const ic = { ok: CL_IC.ok, info: 'i', att: '!', ko: '!' };
    return `<ul class="sx-ck" id="sx-ef-ck">${L.map(([t, titre, sous]) => `<li class="${t}"><i>${ic[t]}</i><span><b>${esc(titre)}</b><small>${esc(sous)}</small></span></li>`).join('')}</ul>`;
  }
  function lignesEcritureSx(f, banque) {
    const E = ecritureSx(f), plan = ((livresState.livre || {}).plan || []);
    const nomC = (c, l) => l.tiers || ((plan.find(y => y.compte === String(c)) || {}).libelle) || KC.libelleDuPlan(String(c || '')) || '';
    const paye = banque && f.paye && !f.devise && !f.avoir;
    const r = E.lignes.map(l => `<tr><td class="mono">${esc(l.compte || '—')}</td><td>${esc(nomC(l.compte, l))}</td><td class="r">${l.debit ? esc(dtSx(l.debit)) : ''}</td><td class="r">${l.credit ? esc(dtSx(l.credit)) : ''}</td></tr>`).join('');
    // (1.342.0) Payée en espèces : le règlement en caisse se montre sous l'achat, comme celui du relevé.
    const ca = !paye && f.especes && !f.devise && !f.avoir && E.ttc > 0 ? `<tr class="bq"><td class="mono">${esc(f.c40 || c401Sx())}</td><td>Règlement en espèces${f.date ? ` du ${esc(jjmm(f.date))}` : ''}</td><td class="r">${esc(dtSx(E.ttc))}</td><td></td></tr><tr class="bq"><td class="mono">${esc(compteCaisseSx())}</td><td>Caisse</td><td></td><td class="r">${esc(dtSx(E.ttc))}</td></tr>` : '';
    const b = paye ? `<tr class="bq"><td class="mono">${esc(f.c40 || c401Sx())}</td><td>Règlement du ${esc(jjmm(banque.l.date))} · rapproché</td><td class="r">${esc(dtSx(E.ttc))}</td><td></td></tr><tr class="bq"><td class="mono">${esc(banque.R.compte || compteRoleCl(livresState.livre, 'banque') || compteAuPlan(livresState.livre, '532'))}</td><td>${esc(banque.R.banque || 'Banque')}</td><td></td><td class="r">${esc(dtSx(E.ttc))}</td></tr>` : '';
    return r + b + ca;
  }

  function ficheDejaSx(dossier, x) {
    const e = x.sx.e, lu = x.lu || null, qui = prenomCl(dossier.contact) || 'Le client';
    const fort = ['montant', 'numero', 'sur'].includes(x.sx.i), duClient = e.source === 'skanfact', justifie = e.justifClient === true;
    const tiers = nomTiersSx(e), l40 = ligne40Sx(e) || {};
    const ttc = ttcSx(e), tva = tvaSx(e);
    const egal = (a, b) => a != null && b != null && a === b;
    // (1.216.0) Une pièce pas encore lue n'a rien à dire : pas de colonne « à lire sur la pièce » répétée à chaque ligne.
    const luQ = !!(lu && (lu.fournisseur || lu.date || lu.total));
    const rang = (lab, a, b, ok) => `<tr><td class="mu">${lab}</td>${luQ ? `<td>${a == null ? '<span class="mu">—</span>' : esc(a)}</td>` : ''}<td>${esc(b)}</td><td class="ok">${ok ? CL_IC.ok : ''}</td></tr>`;
    const luTtc = lu && lu.total && (!lu.devise || lu.devise === 'TND') ? millimesSx(lu.total) : null;
    return `<div class="sx-fi" id="sx-fiche"><div class="sx-fi-t"><div><b>${esc(lu && lu.fournisseur ? `${lu.fournisseur}${lu.numero ? ` · facture ${lu.numero}` : ''}` : fichierSx(x).nom)}</b><small>${esc(deQuiSx(dossier, x))}</small></div><span class="cl-st bleu">${fort ? 'déjà saisie' : 'déjà saisie ?'}</span></div>
      <div class="bandeau info sx-band">${SX_IC.lien}<span class="txt"><b>${fort ? 'Elle est déjà au livre' : 'Peut-être déjà au livre'} : ${esc(e.piece || 'un achat')}${justifie ? '' : ', sans justificatif'}</b><span>${duClient ? `${esc(qui)} a saisi cet achat le ${esc(jjmm(e.date))} ${justifie ? 'avec son justificatif' : 'sans la pièce'}` : `Cet achat du ${esc(jjmm(e.date))} est au livre${e.statut === 'validee' ? '' : ', au brouillard'}, saisi ou importé au cabinet, sans sa pièce`}. ${esc(POURQUOI_CL[x.sx.i] || '')}. La saisir encore le compterait deux fois.</span></span></div>
      ${luQ ? '' : `<p class="sx-aide">La pièce n'est pas encore lue : compare-la à l'œil avec ce que dit ${esc(e.piece || 'l\'achat')}.</p>`}
      <table class="sx-t sx-cmp"><thead><tr><th></th>${luQ ? '<th>La pièce dit</th>' : ''}<th>${esc(e.piece || 'L\'achat')} dit</th><th></th></tr></thead><tbody>
        ${rang('Fournisseur', lu && lu.fournisseur ? lu.fournisseur : null, `${tiers || '—'}${l40.compte ? ` · ${l40.compte}` : ''}`, lu && normSx(lu.fournisseur) === normSx(tiers))}
        ${rang('Date', lu && lu.date ? fmtJourCourt(lu.date) : null, fmtJourCourt(e.date), lu && lu.date === e.date)}
        ${rang('Total TTC', luTtc != null ? dtSx(luTtc) : null, dtSx(ttc), egal(luTtc, ttc))}
        ${rang('TVA', tvaLueSx(lu) == null ? null : tvaLueSx(lu) ? dtSx(tvaLueSx(lu)) : 'aucune', tva ? `${dtSx(tva)} · ${tvaCompteSx()}` : 'aucune', egal(tvaLueSx(lu), tva))}
        <tr><td class="mu">Justificatif</td>${luQ ? '<td>cette pièce</td>' : ''}<td class="${justifie ? '' : 'ambre'}">${justifie ? 'déjà joint par le client' : 'aucun'}</td><td></td></tr></tbody></table>
      <p class="sx-aide">La joindre complète ${esc(e.piece || 'l\'achat')}${tva ? ` : ses ${esc(dtSx(tva))} DT de TVA deviennent justifiés pour le contrôle` : ''}. ${e.statut === 'validee' ? `${esc(e.piece || 'L\'achat')} est validé : rien ne s'y modifie, la pièce s'y ajoute.` : 'Rien ne s\'y modifie : la pièce s\'y ajoute.'}</p>
      <div class="sx-gestes"><button type="button" class="btn${x.sx.i === 'ressemble' ? '' : ' btn-primary'}" id="sx-joindre">${SX_IC.lien} Joindre à ${esc(e.piece || 'cet achat')}${x.sx.i === 'ressemble' ? '' : ' <kbd>↵</kbd>'}</button><button type="button" class="btn" id="sx-pas-meme">Ce n'est pas la même : la saisir</button></div>
      <p class="sx-touches">${SX_IC.clavier}<span>${x.sx.i === 'ressemble' ? '' : '<kbd>↵</kbd> joint et ouvre la pièce suivante · '}<kbd>Alt</kbd>+<kbd>→</kbd> la passe</span></p></div>`;
  }

  // (S1) Ce que SkanFact a contrôlé sur une pièce que le client a saisie lui-même, et ce qui reste à regarder.
  function controlesSx(dossier, x) {
    const e = x.sx.e, lu = x.lu || null, tiers = nomTiersSx(e), l40 = ligne40Sx(e) || {};
    const h = habitudesSx(tiers, e.id), ttc = ttcSx(e);
    const ch = (e.lignes || []).find(l => /^[26]/.test(String(l.compte)) && mtSx(l.debit) > 0) || {};
    const plan = ((livresState.livre || {}).plan || []);
    const nomC = c => ((plan.find(y => y.compte === String(c)) || {}).libelle) || KC.libelleDuPlan(String(c || '')) || '';
    const L = [];
    L.push(tiers || String(l40.compte || '').length > 3 ? ['ok', 'Le fournisseur et son compte', `${tiers || nomC(l40.compte)} · ${l40.compte}`, l40.compte] : ['att', 'Le fournisseur n\'est pas nommé', `la ligne ${l40.compte || '401'} n'a pas de tiers`, '']);
    if (!h.n) L.push(['info', 'Sa première facture au livre', `la charge : ${ch.compte || '—'} ${nomC(ch.compte)}`, ch.compte || '']);
    else if (h.compte === ch.compte) L.push(['ok', `La charge, ${commeSx(h, h.tousCompte, 'facture', 'factures', true)}${h.n === 1 || h.tousCompte ? ' d\'avant' : ''}`, nomC(ch.compte), ch.compte]);
    else L.push(['att', 'La charge n\'est pas celle d\'avant', `${h.tousCompte ? 'd\'habitude' : 'la dernière fois'} ${h.compte} ${nomC(h.compte)}, ici ${ch.compte || '—'}`, ch.compte || '']);
    const luT = lu && lu.total && (!lu.devise || lu.devise === 'TND') ? millimesSx(lu.total) : null;
    if (luT != null) L.push(luT === ttc ? ['ok', 'Le total lu = le total écrit', `${dtSx(ttc)} DT`, ''] : ['ko', 'Le total lu n\'est pas le total écrit', `la pièce dit ${dtSx(luT)}, l'écriture ${dtSx(ttc)} : à corriger avant de la marquer vérifiée`, '']);
    L.push(controleTvaSx(e, lu, luT != null));
    const num = (lu && lu.numero) || '';
    const memes = memesAchatsSx({ four: tiers, numero: num || e.piece, ttc, date: e.date, sauf: e.id }).filter(o => o.i === 'sur').map(o => o.e);
    L.push(memes.length ? ['ko', `${num ? `Le numéro ${num}` : 'Ce numéro'} est saisi deux fois`, `aussi dans ${memes.map(y => y.piece || jjmm(y.date)).join(', ')}`, ''] : ['ok', `${num ? `Le numéro ${num}` : `${e.piece || 'Ce numéro'}`} n'est saisi qu'une fois`, `aucune autre pièce de ${tiers || 'ce fournisseur'} avec ce numéro`, '']);
    // Payée : la ligne du fournisseur lettrée, ou un relevé qui la paie (au même montant, ou net d'une retenue).
    const rel = ((livresState.livre && livresState.livre.releves) || []).flatMap(R => (R.lignes || []).map(l => ({ R, l })))
      .find(o => o.l.rapprochement && o.l.rapprochement.ecritureId && ecrituresSx().some(y => y.id === o.l.rapprochement.ecritureId && (y.lignes || []).some(l => /^40/.test(String(l.compte)) && mtSx(l.debit) > 0 && normSx(l.tiers || '') === normSx(tiers))) && Math.abs(-mtSx(o.l.montant) - ttc) <= Math.max(1, Math.round(ttc * 0.05)));
    // Pas encore rapprochée : une ligne du relevé qui nomme le fournisseur, du même montant ou à 5 % près (net d'une retenue).
    const mots = motsCl(tiers);
    const surReleve = !rel && ((livresState.livre && livresState.livre.releves) || []).flatMap(R => (R.lignes || []).map(l => ({ R, l })))
      .find(o => !(o.l.rapprochement && o.l.rapprochement.ecritureId) && mtSx(o.l.montant) < 0 && mots.some(w => motsCl(o.l.libelle).includes(w)) && Math.abs(-mtSx(o.l.montant) - ttc) <= Math.max(1, Math.round(ttc * 0.05)));
    const cRs = compteRoleCl(livresState.livre, 'rsOperee');
    const rsDe = y => (y.lignes || []).filter(l => cRs && String(l.compte).startsWith(cRs)).reduce((t, l) => t + mtSx(l.credit), 0);
    // (1.215.0) La retenue naît au règlement : elle est sur l'achat (saisi net) ou sur l'écriture qui le paie (le fournisseur
    // débité du TTC de la pièce, la retenue au crédit).
    const reglt = rsDe(e) ? null : ecrituresSx().find(y => y.id !== e.id && rsDe(y) > 0 && (y.lignes || []).some(l => /^40/.test(String(l.compte)) && mtSx(l.debit) === ttc && normSx(l.tiers || '') === normSx(tiers)));
    L.push(l40.lettre ? ['ok', 'Payée, lettrée', `la ligne ${l40.compte} porte la lettre ${l40.lettre}`, ''] : reglt ? ['ok', `Payée le ${jjmm(reglt.date)}`, `${reglt.piece || reglt.libelle || 'son règlement'} · net de sa retenue`, dtSx(ttc - rsDe(reglt))] : rel ? ['ok', `Payée le ${jjmm(rel.l.date)}, rapprochée`, `${rel.l.libelle}${-mtSx(rel.l.montant) !== ttc ? ' · net de sa retenue' : ''}`, dtSx(-mtSx(rel.l.montant))]
      : surReleve ? ['att', `Payée le ${jjmm(surReleve.l.date)}, pas encore rapprochée`, `« ${surReleve.l.libelle} » sur le relevé ${surReleve.R.banque || ''}${-mtSx(surReleve.l.montant) !== ttc ? ` : ${dtSx(ttc + mtSx(surReleve.l.montant))} de moins, sa retenue à la source ?` : ''} · se rapproche dans la Banque`, dtSx(-mtSx(surReleve.l.montant))]
        : ['att', 'Pas encore payée dans ses livres', 'aucune ligne du relevé ne la paie encore', '']);
    const rs = rsDe(e) || (reglt ? rsDe(reglt) : 0);
    if (rs) {
      L.push(['att', 'L\'attestation de retenue à remettre', `${prenomCl(dossier.contact) || 'Le client'} a retenu ${dtSx(rs)} DT : ${tiers || 'le fournisseur'} attend son attestation, qui s'établit sur TEJ (À VÉRIFIER\u2060 : le délai)`, '', 'certif']);
      // (1.215.0, D2) Ce que le détail porte, lu sur l'écriture et sur le relevé qui la paie : jamais un taux écrit dans le code.
      const paye = reglt ? reglt.date : rel ? rel.l.date : surReleve ? surReleve.l.date : '';
      L.certif = { rs, brut: reglt ? ttc : ttc + rs, tiers, piece: num || e.piece || '', date: e.date, paye };
    }
    return L;
  }
  // (1.211.0) La confiance chiffrée : les pièces de ce client déjà vérifiées cette année, et celles de ce fournisseur.
  function confianceChiffreeSx(x, tiers) {
    const items = ((sxState.dernier || {}).items || []).filter(y => (y.p || y.doc) && y.etat[1] === 'vérifiée' && y.k !== x.k);
    const four = items.filter(y => y.deLAchat && normSx(nomTiersSx(y.deLAchat)) === normSx(tiers)).length;
    return { tout: items.length, four };
  }
  function ficheVerifierSx(dossier, x) {
    const e = x.sx.e, tiers = nomTiersSx(e), qui = prenomCl(dossier.contact) || 'Le client';
    const L = controlesSx(dossier, x), ko = L.some(c => c[0] === 'ko');
    const conf = x.sx.k === 'confiance';
    const ic = { ok: CL_IC.ok, info: 'i', att: '!', ko: '!' };
    // Un collaborateur en saisie ne vérifie ni ne demande : la page nomme qui le fait (comme le classeur).
    const enSaisie = !peutValiderCl(dossier), rev = enSaisie ? cap(reviseurCl(dossier)) : '';
    const cc = confianceChiffreeSx(x, tiers);
    const chiffre = cc.tout ? `${pl(cc.tout, `pièce de ${qui} déjà vérifiée`, `pièces de ${qui} déjà vérifiées`)} en ${livresState.annee}${cc.four ? `, dont ${cc.four} de ${tiers}` : ''}.` : '';
    const gestes = enSaisie ? `<span class="fd-qui" id="sx-qui-verifie">${esc(rev)} la vérifie</span>`
      : `<button type="button" class="btn${ko ? '' : ' btn-primary'}" id="sx-verifiee">Marquer vérifiée${ko ? '' : ' <kbd>↵</kbd>'}</button>${dossier.manual ? '' : `<button type="button" class="btn${ko ? ' btn-primary' : ''}" id="sx-corriger">Corriger…${ko ? ' <kbd>↵</kbd>' : ''}</button><button type="button" class="btn" id="sx-demander">Demander ${esc(aQui(qui))}</button>`}`;
    return `<div class="sx-fi" id="sx-fiche"><div class="sx-fi-t"><div><b>${esc(tiers || e.libelle || 'Achat')}${x.lu && x.lu.numero ? ` · ${esc(x.lu.numero)}` : ''}</b><small>saisie par ${esc(qui)} le ${esc(jjmm(e.date))} dans SkanFact · ${esc(e.piece || '')}</small></div><span class="cl-st ${conf ? 'gris' : 'ambre'}">${esc(x.sx.mot)}</span></div>
      <div class="sx-qui"><span class="sx-pers" aria-hidden="true">${esc(qui.slice(0, 1).toUpperCase())}</span><span><b>${esc(qui)} l'a saisie elle-même</b><small>la pièce est rangée dans son achat · l'écriture est ${e.statut === 'validee' ? 'validée' : 'au brouillard'} : elle suit son achat, ${esc(qui)} la corrige dans SkanFact</small></span></div>
      ${conf ? `<p class="sx-aide">Tu as dit de ne plus vérifier les factures ${esc(deFr(tiers))} : la marquer vérifiée suffit. <button type="button" class="cp-plus" id="sx-conf-non">Reprendre la vérification</button></p>` : ''}
      <ul class="sx-ck">${L.map(([t, titre, sous, droite, geste]) => `<li class="${t}"><i>${ic[t]}</i><span><b>${esc(titre)}</b><small>${esc(sous)}</small></span>${geste === 'certif' ? '<button type="button" class="cp-plus" id="sx-certif">Voir le détail</button>' : droite ? `<span class="mono">${esc(droite)}</span>` : ''}</li>`).join('')}</ul>
      ${ko ? `<p class="sx-refus" role="status">Un contrôle ne passe pas : « Corriger… » demande ${esc(aQui(qui))} de corriger son achat, l'écriture suit ; puis la pièce se vérifie.</p>` : ''}
      <div class="sx-gestes">${gestes}</div>
      ${!conf && tiers && !ko && !enSaisie ? `<p class="sx-conf">${CL_IC.ok}<span>${chiffre ? `${esc(chiffre)} ` : ''}Ses factures de ${esc(tiers)} passent toujours ?</span><button type="button" class="cp-plus" id="sx-conf-oui">Ne plus me faire vérifier ${esc(tiers)}</button></p>` : ''}
      ${enSaisie ? '' : `<p class="sx-touches">${SX_IC.clavier}<span>${ko ? `<kbd>↵</kbd> demande la correction` : `<kbd>↵</kbd> marque vérifiée et ouvre la pièce suivante${esc(suivanteSx(x))}`}${dossier.manual ? '' : ' · <kbd>C</kbd> corriger'} · <kbd>Alt</kbd>+<kbd>→</kbd> la passe</span></p>`}</div>`;
  }
  // (1.215.0, D2) Le DÉTAIL de la retenue, fait au cabinet. Ce qu'il porte vient de l'écriture (la retenue, le montant de la
  // pièce) et du relevé qui la paie. (1.390.402) Ce papier se disait « Certificat de retenue à la source » et le client devait
  // « le signer et le remettre » : l'attestation officielle s'établit sur TEJ (docs/cadrage/05 § 3.3, À VÉRIFIER). Il dit
  // maintenant ce qu'il est, avec les mots de l'entreprise (`attestationRetenue`), et ne porte plus une phrase écrite pour le cabinet.
  function certificatSx(dossier, x) {
    const c = controlesSx(dossier, x).certif;
    if (!c) return;
    const taux = c.brut > 0 ? String(Math.round(c.rs * 1000 / c.brut) / 10).replace('.', ',') : '—';
    const qui = prenomCl(dossier.contact) || 'le client';
    const lignes = [['Payeur', `<b>${esc(dossier.name)}</b>${dossier.matricule ? ` · MF ${esc(dossier.matricule)}` : ''}`], ['Bénéficiaire', `<b>${esc(c.tiers || 'Le fournisseur')}</b>`],
      ['Pièce', `${esc(c.piece || '—')} du ${esc(jjmmaaCl(c.date))}`], ['Montant de la pièce', `${esc(dtSx(c.brut))} DT TTC`],
      ['Retenue', `<b>${esc(dtSx(c.rs))} DT</b> · ${esc(taux)} %`], ['Réglée le', esc(c.paye ? jjmmaaCl(c.paye) : 'pas encore vue au relevé')]];
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Détail de la retenue à la source</title><style>
      body{font:13px/1.5 Inter,Arial,sans-serif;color:#1b2430;margin:48px}h1{font-size:20px;margin:0 0 4px}p.s{color:#5b6675;margin:0 0 28px}
      .p{display:flex;justify-content:space-between;gap:24px;margin-bottom:24px}.p div{flex:1;border:1px solid #d3d9e2;border-radius:8px;padding:12px}
      .p b{display:block;font-size:14px}table{width:100%;border-collapse:collapse;margin-top:8px}td{padding:8px 0;border-bottom:1px solid #e6eaf0}td:last-child{text-align:right;font-weight:600}
      .n{margin-top:32px;font-size:11px;color:#5b6675}</style></head><body>
      <h1>Détail de la retenue à la source</h1><p class="s">Établi le ${esc(jjmmaaCl(K.today()))}, préparé par le cabinet</p>
      <div class="p"><div><small>Payeur</small><b>${esc(dossier.name)}</b>${dossier.matricule ? `MF ${esc(dossier.matricule)}` : ''}</div><div><small>Bénéficiaire</small><b>${esc(c.tiers || '')}</b></div></div>
      <table>${lignes.slice(2).map(([k, v]) => `<tr><td>${k}</td><td>${v.replace(/<\/?b>/g, '')}</td></tr>`).join('')}</table>
      <p class="n">Ce détail explique la retenue opérée sur votre règlement. Il ne remplace pas l'attestation officielle de retenue à la source.</p></body></html>`;
    modal(`<h2>La retenue à la source · ${esc(c.tiers || 'ce fournisseur')}</h2>
      <dl class="sx-certif-l" id="sx-certif-l">${lignes.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <p class="small muted">La retenue se déclare et se reverse le mois qui suit son règlement. L'attestation officielle que ${esc(c.tiers || 'le fournisseur')} attend s'établit sur TEJ, la plateforme du ministère des Finances, par ${esc(qui)} ou par le cabinet avec son mandat ; faite ailleurs, elle peut coûter une amende (À VÉRIFIER\u2060). Le PDF donne le détail du calcul : il l'accompagne, il ne la remplace pas.</p>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn btn-primary" id="sx-certif-pdf">Le PDF du détail</button></div>`,
    (root, close) => {
      $('#sx-certif-pdf', root).onclick = async () => {
        try { const f = await api.exportPdf(html, `Detail-retenue_${String(c.piece || 'achat').replace(/[^\w-]/g, '')}.pdf`); close(); toast(f ? `Détail de la retenue prêt : ${f}` : 'Détail de la retenue prêt'); }
        catch (err) { toast(plainError(err), 'error'); }
      };
    });
  }
  // (1.211.0) « Corriger… » : l'achat du client suit sa pièce (le cabinet ne le réécrit pas chez lui). La demande nomme ce
  // qui ne passe pas, d'après les contrôles ; le client corrige dans SkanFact, l'écriture suit, la pièce revient à vérifier.
  function corrigerSx(dossier, x) {
    const e = x.sx.e, qui = prenomCl(dossier.contact);
    const L = controlesSx(dossier, x).filter(c => c[0] === 'ko' || c[0] === 'att');
    const quoi = L.length ? L.map(c => `${c[1].replace(/^./, m => m.toLowerCase())} (${c[2]})`).join(' ; ') : '';
    fenDemanderCl(dossier, { titre: `Corriger ${e.piece || 'son achat'} · ${nomTiersSx(e)}`, piece: `la correction de ${e.piece || 'votre achat'} (${nomTiersSx(e)})`, mois: x.mois,
      texte: `Bonjour${qui ? ` ${qui}` : ''}, sur votre achat ${e.piece || ''} (${nomTiersSx(e)}, ${dtSx(ttcSx(e))} DT, du ${jjmm(e.date)}) : ${quoi ? `${quoi}. ` : ''}Pouvez-vous le corriger dans SkanFact ? L'écriture suivra.` }, { hors: true });
  }

  // (S2) La pièce au mauvais mois : la TVA d'une facture se déduit au mois de sa date (À VÉRIFIER). Ce que le geste change
  // dans les deux mois, avant le geste.
  function ficheMoisSx(dossier, x) {
    const e = x.sx.e, lu = x.lu, tiers = nomTiersSx(e);
    const mE = String(e.date).slice(0, 7), mP = String(lu.date).slice(0, 7);
    const L = lireLivreFd(livresState.livre);
    const declE = !!(L.decl[mE] && L.decl[mE].deposee);
    const tva = tvaSx(e);
    const tvaMois = m => ecrituresSx().filter(y => String(y.date).slice(0, 7) === m).reduce((t, y) => t + tvaSx(y), 0);
    const avantE = tvaMois(mE), avantP = tvaMois(mP);
    // (1.211.0) La TVA à payer de chaque mois (la collectée moins la déductible, lues sur les écritures) : ce que le geste
    // change pour le client, avant le geste ; et le jour où le mois de la pièce se dépose.
    const cCol = compteRoleCl(livresState.livre, 'tvaCollectee') || '4367';
    const colMois = m => ecrituresSx().filter(y => String(y.date).slice(0, 7) === m).reduce((t, y) => t + (y.lignes || []).filter(l => String(l.compte).startsWith(cCol)).reduce((u, l) => u + mtSx(l.credit) - mtSx(l.debit), 0), 0);
    const aPayer = v => (v >= 0 ? dtSx(v) : `crédit ${dtSx(-v)}`);
    const payE = colMois(mE) - avantE, payP = colMois(mP) - avantP;
    const depot = (() => { try { return K.dateLimiteDeclaration(S, mP, 'tva', dossier) || ''; } catch { return ''; } })();
    const auj = K.today();
    const declP = !!(L.decl[mP] && L.decl[mP].deposee);
    const depotTxt = declP ? 'déjà déposé' : !depot ? '' : depot === auj ? 'se dépose aujourd\'hui' : depot < auj ? `devait se déposer le ${jjmm(depot)}` : `se dépose au plus tard le ${jjmm(depot)} (À VÉRIFIER\u2060)`;
    const enSaisie = !peutValiderCl(dossier), rev = enSaisie ? cap(reviseurCl(dossier)) : '';
    const horsEx = String(lu.date).slice(0, 4) !== String(livresState.annee);
    const avantDecl = declE && mP < mE;
    const cp = declE ? lu.date : e.date;
    // L'écriture d'un achat du client suit sa pièce (elle ne se change pas dans les livres) : c'est le client qui corrige la
    // date dans SkanFact, et le livre suit. Le cabinet le lui demande ; il ne réécrit rien chez lui.
    const client = e.source && e.source !== 'saisie';
    const qui = prenomCl(dossier.contact) || 'le client';
    const demDate = client ? dateDemandeeSx(dossier, e) : null;
    const bloque = client ? '' : horsEx ? `Le ${fmtJourCourt(lu.date)} n'est pas dans l'exercice ${livresState.annee} : à déplacer à la main.` : avantDecl ? `${cap(moisLong(mE))} est déclaré et la pièce est d'avant : la régularisation se fait à la main (À VÉRIFIER\u2060).` : '';
    return `<div class="sx-fi" id="sx-fiche"><div class="sx-fi-t"><div><b>${esc(tiers || 'Achat')}${lu.numero ? ` · ${esc(lu.numero)}` : ''}</b><small>saisie par ${esc(prenomCl(dossier.contact) || 'le client')} au ${esc(jjmm(e.date))} · ${esc(e.piece || '')}</small></div><span class="cl-st ambre">à reclasser</span></div>
      <div class="bandeau info sx-band">${SX_IC.cal}<span class="txt"><b>La facture est du ${esc(jjmm(lu.date))}, l'écriture du ${esc(jjmm(e.date))}</b><span>La TVA d'une facture se déduit le mois de sa date (À VÉRIFIER\u2060) : elle compte en ${esc(moisLong(mP))}, pas en ${esc(moisLong(mE))}.</span></span></div>
      <div class="sx-mv"><div class="de"><b>${esc(cap(moisLong(mE)))}</b><span class="r"><span>TVA déductible</span><b class="moins">${esc(dtSx(avantE))} → ${esc(dtSx(avantE - tva))}</b></span>${declE ? '' : `<span class="r" id="sx-mv-payer-e"><span>TVA à payer</span><b>${esc(aPayer(payE))} → ${esc(aPayer(payE + tva))}</b></span>`}<span class="mu">${declE ? 'déposé : il ne change pas, la correction passe au mois de la pièce' : 'pas encore déposé : il se recalcule'} · brouillard compris</span></div>
        <span class="fl" aria-hidden="true">→</span>
        <div class="vers"><b>${esc(cap(moisLong(mP)))}</b><span class="r"><span>TVA déductible</span><b class="plus">${esc(dtSx(avantP))} → ${esc(dtSx(avantP + tva))}</b></span><span class="r" id="sx-mv-payer-p"><span>TVA à payer</span><b>${esc(aPayer(payP))} → ${esc(aPayer(payP - tva))}</b></span><span class="r"><span>l'écriture</span><b class="mono">${esc(e.piece || '')} · ${esc(jjmm(lu.date))}</b></span>${depotTxt ? `<span class="mu" id="sx-mv-depot">${esc(cap(moisLong(mP)))} ${esc(depotTxt)}</span>` : ''}</div></div>
      <ul class="sx-ck"><li class="${declE ? 'info' : 'ok'}"><i>${declE ? 'i' : CL_IC.ok}</i><span><b>${esc(cap(moisLong(mE)))} ${declE ? 'est déposé' : 'n\'est pas déposé'}</b><small>${declE ? `rien de déclaré ne se réécrit : la contre-passation se date du ${esc(jjmm(cp))}, dans le mois de la pièce` : 'rien de déclaré ne change'}</small></span></li>
        ${client ? `<li class="info"><i>i</i><span><b>${esc(e.piece || 'L\'écriture')} suit l'achat ${esc(deQui(qui))}</b><small>elle ne se change pas dans les livres : ${esc(qui)} corrige la date dans SkanFact, et l'écriture suit${declE ? ` (${esc(moisLong(mE))} étant déposé, SkanFact la régularise au mois de la pièce)` : ''}</small></span></li>`
          : `<li class="ok"><i>${CL_IC.ok}</i><span><b>${e.statut === 'validee' ? `${esc(e.piece || 'L\'écriture')} se contre-passe au ${esc(jjmm(cp))}, et s'écrit à nouveau au ${esc(jjmm(lu.date))}` : `${esc(e.piece || 'L\'écriture')} est au brouillard : sa date passe au ${esc(jjmm(lu.date))}`}</b><small>${e.statut === 'validee' ? 'une écriture validée ne se modifie pas : elle se contre-passe' : 'rien n\'est encore validé : elle se corrige'}</small></span></li>`}</ul>
      ${bloque ? `<p class="sx-refus" role="status">${esc(bloque)}</p>` : ''}
      ${demDate ? `<p class="sx-attend" id="sx-date-demandee" role="status">${CL_IC.ok}<span><b>Demandée ${esc(aQui(qui))} le ${esc(jjmm(KC.jourDeLInstant(demDate.demandeeLe)))}</b> : elle corrige la date dans SkanFact, l'écriture suit. ${esc(e.piece || 'L\'écriture')} reste au brouillard d'ici là.</span></p>` : ''}
      <div class="sx-gestes">${enSaisie ? `<span class="fd-qui" id="sx-qui-verifie">${esc(rev)} ${client ? `la demande ${esc(aQui(qui))}` : 'la déplace'}</span>` : `${client ? (dossier.manual ? '' : demDate ? `<button type="button" class="btn" id="sx-demander-date">Relancer ${esc(qui)}</button>` : `<button type="button" class="btn btn-primary" id="sx-demander-date">Demander ${esc(aQui(qui))} de la dater du ${esc(jjmm(lu.date))} <kbd>↵</kbd></button>`)
        : `<button type="button" class="btn btn-primary" id="sx-deplacer"${bloque ? ' disabled' : ''}>Déplacer en ${esc(moisLong(mP))}${bloque ? '' : ' <kbd>↵</kbd>'}</button>`}<button type="button" class="btn" id="sx-verifiee" title="La date de l'écriture est la bonne : la pièce est vérifiée">Laisser en ${esc(moisLong(mE))}</button>`}</div>
      ${enSaisie || demDate ? '' : `<p class="sx-touches">${SX_IC.clavier}<span><kbd>↵</kbd> ${client ? `demande la date ${esc(aQui(qui))} et ouvre la pièce suivante` : `déplace et ouvre la pièce suivante${esc(suivanteSx(x))}`} · <kbd>Alt</kbd>+<kbd>→</kbd> la passe${client || declE ? '' : ` · la déclaration ${esc(deMois(mE))} se recalcule seule`}</span></p>`}</div>`;
  }

  function ficheDoubleSx(dossier, x) {
    const P = sxState.dernier || { items: [] };
    const j = (P.items || []).find(y => y.k === x.jumelle);
    return `<div class="sx-fi" id="sx-fiche"><div class="sx-fi-t"><div><b>${esc(fichierSx(x).nom)}</b><small>${esc(deQuiSx(dossier, x))}</small></div><span class="cl-st ambre">en double ?</span></div>
      <div class="bandeau ambre sx-band">${EC_IC.alerte}<span class="txt"><b>La même que ${esc(j ? j.titre : 'une autre pièce')}${j && j.num ? ` (${esc(j.num)})` : ''} ?</b><span>${x.doubleProbable === 'fichier' ? 'Le même fichier, de la même taille.' : 'La même lecture : le fournisseur, le numéro et le total.'} En double, elle sort du compte et reste dans l'historique.</span></span></div>
      <div class="sx-gestes"><button type="button" class="btn btn-primary" id="sx-double">Marquer en double <kbd>↵</kbd></button><button type="button" class="btn" id="sx-pas-double">Ce n'est pas la même : la saisir</button></div></div>`;
  }

  // (1.211.0, A2) La photo illisible : elle reste dans la bande (le mois n'est pas complet sans elle), redemandée ou à
  // redemander au client. Rien ne se saisit d'une pièce qu'on ne lit pas.
  function ficheIllisibleSx(dossier, x) {
    const qui = prenomCl(dossier.contact) || 'le client', redem = x.p && x.p.note;
    const enSaisie = !peutValiderCl(dossier);
    return `<div class="sx-fi" id="sx-fiche"><div class="sx-fi-t"><div><b>${esc(fichierSx(x).nom)}</b><small>${esc(deQuiSx(dossier, x))}</small></div><span class="cl-st rouge">illisible</span></div>
      <div class="bandeau rouge sx-band">${EC_IC.alerte}<span class="txt"><b>${redem ? `Redemandée à ${esc(cap(qui))}` : 'Illisible : à redemander'}</b><span>${esc(cap(x.em || 'marquée illisible'))}. Rien ne s'en saisit : la nouvelle photo arrive dans cette bande, à sa place.</span></span></div>
      <div class="sx-gestes">${enSaisie ? `<span class="fd-qui">${esc(cap(reviseurCl(dossier)))} relance ${esc(qui)}</span>` : (redem ? `<button type="button" class="btn" id="sx-relancer">Relancer ${esc(qui)}</button>` : `<button type="button" class="btn btn-primary" id="sx-relancer">Relancer ${esc(qui)} <kbd>↵</kbd></button>`)}<button type="button" class="btn" id="sx-lisible">Elle se lit : la saisir</button></div>
      <p class="sx-touches">${SX_IC.clavier}<span>${enSaisie || redem ? '' : `<kbd>↵</kbd> redemande la photo · `}<kbd>Alt</kbd>+<kbd>→</kbd> passe à la pièce suivante${esc(suivanteSx(x))}</span></p></div>`;
  }
  // (1.220.0, épreuve d'un mois) La date d'un achat du client demandée et pas encore reçue : la demande ouverte de la
  // conversation qui la nomme (« la bonne date de FA-0914 … »). Tant qu'elle court, la pièce le dit, ne la redemande pas
  // d'un Entrée, et la validation du mois la laisse au brouillard (validée, elle ne changerait plus de mois).
  const dateDemandeeSx = (dossier, e) => (e && e.piece ? ((piecesLues.demandes || []).find(d => d.entreprise === dossier.id && !d.recueLe && String(d.texte || '').includes(`bonne date de ${e.piece}`)) || null) : null);
  const moisAvantSx = m => { const [a, n] = m.split('-').map(Number); return n === 1 ? `${a - 1}-12` : `${a}-${String(n - 1).padStart(2, '0')}`; };
  // (CABSAISIE-11) Le mois regardé dans la période validée : la carte du mois vide le dit AVANT le geste, et la grille
  // s'ouvre au premier jour ouvert (même règle que la Banque, 1.385.8). Sinon la grille s'ouvre DANS le mois regardé
  // (aujourd'hui s'il est en cours, son dernier jour sinon), comme « Au kilomètre ».
  const finDuMoisSx = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const dateDuMoisSx = m => {
    const auj = K.today(), d = auj.slice(0, 7) === m ? auj : finDuMoisSx(m);
    if (!motifPeriodeValidee(d)) return d;
    const o = premierJourOuvertSa();
    return o.slice(0, 4) === m.slice(0, 4) ? o : d;
  };
  const fermeDuMoisSx = m => {
    if (!motifPeriodeValidee(`${m}-01`)) return null;
    const vj = String((((livresState.livre || {}).exercice) || {}).valideJusqua || ''), o = premierJourOuvertSa();
    if (o.slice(0, 4) !== m.slice(0, 4)) return { tout: true, clos: true, texte: `L'exercice ${m.slice(0, 4)} est validé jusqu'au ${fmtJour(vj)} : plus aucune écriture ne s'y date.` };
    if (vj >= finDuMoisSx(m)) return { tout: false, clos: true, texte: `La période est validée jusqu'au ${fmtJour(vj)} : une écriture ${deMois(m)} ne s'y date plus. La grille s'ouvre au ${fmtJour(o)}, premier jour ouvert.` };
    return { tout: false, clos: false, texte: `La période est validée jusqu'au ${fmtJour(vj)} : une écriture ${deMois(m)} se date du ${fmtJour(o)} au plus tôt.` };
  };
  // Les pièces à saisir arrivées ce mois-là ou après, dont le mois n'est que deviné : l'une d'elles est peut-être de ce mois.
  const piecesDevineesSx = (P, m) => (P.items || []).filter(x => x.moisDevine && x.etat[1] === 'à saisir' && x.mois !== m && jourTunisCl(x.p.recueLe).slice(0, 7) >= m);
  function zoneSx(dossier, P) {
    if (!P.pret) return '<div class="sx-attente mu">Lecture des pièces du mois…</div>';
    const m = moisSx();
    if (!P.liste.length) {
      const qui = prenomCl(dossier.contact);
      const br = auBrouillardSx(m);
      // (1.221.0, l'épreuve d'un mois) Le mois FINI n'est pas un mois vide : ses pièces sont traitées et rien n'attend au
      // brouillard. Il le dit, et le geste suivant est la déclaration (« Demander les pièces de septembre » à Sarra, qui
      // venait de tout envoyer, se lisait comme un reproche).
      const traiteesM = m ? (P.items || []).filter(y => (y.p || y.doc) && y.mois === m && y.etat[2] === 'ordre' && y.etat[1] !== 'en double').length : 0;
      const valideesM = m ? ecrituresSx().filter(e => e.statut !== 'brouillard' && String(e.date).slice(0, 7) === m).length : 0;
      if (m && !br && traiteesM) {
        // Un mois d'avant pas encore déposé (août en retard) se déclare d'abord : la TVA d'un mois reprend le reste du
        // précédent (le 4367 ne se solde pas sinon).
        const avant = moisDeLaFrise(dossier).find(x => x.m < m && x.m.slice(0, 4) === m.slice(0, 4) && /retard|à déposer/.test(x.dit));
        const cible = avant ? avant.m : m;
        return `<div class="sx-fini" id="sx-mois-fini"><span class="sx-vide-ic">${CL_IC.ok}</span><span class="txt"><b>${esc(cap(moisLong(m)))} : tout est saisi</b>
          <span>${esc(pl(traiteesM, 'pièce traitée', 'pièces traitées'))}${valideesM ? ` · ${esc(pl(valideesM, 'écriture validée', 'écritures validées'))}` : ''} · rien n'attend au brouillard.${avant ? ` ${esc(cap(moisLong(avant.m)))} n'est pas encore déposé : il se déclare d'abord.` : ''}</span></span>
          <span class="cp-gestes"><button type="button" class="btn btn-primary" id="sx-vers-declaration" data-mois="${esc(cible)}">Déclarer ${esc(moisLong(cible))}${avant ? ' d\'abord' : ''} <kbd>↵</kbd></button></span></div>`;
      }
      // (revue du 23/12) Des pièces attendent, et personne n'a encore lu leur date : rangées au mois de leur arrivée, elles
      // manquaient ici, et la page proposait de redemander à Sarra ce qu'elle venait d'envoyer.
      const nD = m ? piecesDevineesSx(P, m).length : 0;
      const titreVide = nD ? `${esc(pl(nD, 'pièce attend', 'pièces attendent'))}, ${nD > 1 ? 'leur' : 'son'} mois n'est pas encore connu` : 'aucune pièce à saisir pour l\'instant';
      // (1.217.0, maquette « savide ») Le mois vide : une carte au milieu de la page qu'il deviendra (grisée), le geste qui
      // la remplit (demander les pièces), et la grille derrière « Une écriture à la main ».
      if (videCacheSx(P)) {
        const av = moisAvantSx(m), faites = (P.items || []).filter(y => (y.p || y.doc) && y.mois === av && y.etat[2] === 'ordre' && y.etat[1] !== 'en double').length;
        const brAv = auBrouillardSx(av);
        const fermeSx = fermeDuMoisSx(m);
        const b2 = n => `<span class="apx-b" style="width:${n}%"></span>`;
        return `<div class="bq-ecran sx-vide-p"><div class="apx"><div class="apx-f" aria-hidden="true"><div class="apx-pills">${'<span class="apx-b"></span>'.repeat(6)}</div>
          <div class="apx-2"><div class="apx-r apx-cad">${b2(30)}${[82, 64, 90, 58, 76, 70].map(b2).join('')}</div><div class="apx-r apx-cad">${[1, 2, 3, 4, 5].map(() => '<span class="apx-b" style="height:28px"></span>').join('')}</div></div></div>
          <div class="apx-c" id="sx-vide"><span class="apx-ic${nD ? ' ambre' : ''}">${nD ? EC_IC.alerte : CL_IC.ok}</span><b>${esc(cap(moisLong(m)))} : ${titreVide}</b>
            <p>${nD ? `${nD > 1 ? 'Elles sont rangées' : 'Elle est rangée'} au mois de ${nD > 1 ? 'leur' : 'son'} arrivée tant que personne n'a lu ${nD > 1 ? 'leur' : 'sa'} date. Regarde-${nD > 1 ? 'les' : 'la'} avant de redemander quoi que ce soit${qui ? ` ${esc(aQui(qui))}` : ' au client'}.` : dossier.manual ? 'Ce dossier est tenu au cabinet : ses pièces se déposent dans son classeur, puis s\'ouvrent ici, en grand, face à leur fiche.' : `Quand ${esc(qui || 'le client')} photographie une facture ou un ticket dans SkanFact, la pièce arrive ici, en grand, face à sa fiche déjà remplie. Ses ventes et sa caisse arrivent seules au livre.`}${br ? ` ${esc(pl(br, 'écriture attend', 'écritures attendent'))} au brouillard.` : ''}</p>
            ${nD ? `<div class="cp-gestes"><button type="button" class="btn btn-primary" id="sx-voir-devinees">Voir ${nD > 1 ? `les ${nD} pièces` : 'la pièce'}</button></div>` : ''}
            ${dossier.manual ? '' : `<div class="cp-gestes"><button type="button" class="btn${nD || (fermeSx && fermeSx.clos) ? '' : ' btn-primary'}" id="sx-demander-mois">Demander les pièces ${esc(deMois(m))}${qui ? ` ${esc(aQui(qui))}` : ''}</button></div>`}
            ${fermeSx ? `<p class="ambre" id="sx-vide-ferme">${esc(fermeSx.texte)}</p>` : ''}
            <div class="cp-gestes"><button type="button" class="btn${dossier.manual && !(fermeSx && fermeSx.clos) ? ' btn-primary' : ''}" id="sx-vide-main"${fermeSx && fermeSx.tout ? ` disabled title="${esc(fermeSx.texte)}"` : ''}>Une écriture à la main</button><button type="button" class="btn" id="sx-vide-km"${fermeSx && fermeSx.tout ? ` disabled title="${esc(fermeSx.texte)}"` : ''}>Au kilomètre</button></div>
            ${faites || brAv ? `<span class="apx-mini" id="sx-vide-av">${esc(cap(moisLong(av)))} : ${esc(pl(faites, 'pièce saisie', 'pièces saisies'))}${brAv ? ` · ${esc(pl(brAv, 'écriture attend', 'écritures attendent'))} au brouillard` : ''}</span>` : ''}</div></div></div>`;
      }
      return `<div class="sx-vide" id="sx-vide"><span class="sx-vide-ic">${CL_IC.ok}</span><span class="txt"><b>${m ? `${esc(cap(moisLong(m)))} : ${titreVide}` : `Aucune pièce à saisir en ${esc(livresState.annee)} pour l'instant`}</b>
        <span>${dossier.manual ? 'Ce dossier est tenu au cabinet : ses pièces se déposent dans son classeur, puis s\'ouvrent ici, face à leur fiche.' : `Quand ${esc(qui || 'le client')} envoie une facture ou un ticket, la pièce arrive ici, en grand, face à sa fiche déjà remplie.`}${br ? ` ${esc(pl(br, 'écriture attend', 'écritures attendent'))} au brouillard.` : ''}</span>
        ${m ? (() => { const av = moisAvantSx(m), faites = (P.items || []).filter(y => (y.p || y.doc) && y.mois === av && y.etat[2] === 'ordre' && y.etat[1] !== 'en double').length, brAv = auBrouillardSx(av);
          return `<small class="sx-vide-av" id="sx-vide-av">${faites || brAv ? `${esc(cap(moisLong(av)))} : ${esc(pl(faites, 'pièce traitée', 'pièces traitées'))}${brAv ? ` · ${esc(pl(brAv, 'écriture attend', 'écritures attendent'))} au brouillard` : ''}. ` : ''}${dossier.manual ? '' : 'Ses ventes et sa caisse, saisies dans SkanFact, arrivent seules au livre.'}</small>`; })() : ''}</span>
        ${dossier.manual || !m ? '' : `<button type="button" class="btn btn-sm" id="sx-demander-mois">Demander les pièces ${esc(deMois(m))}${qui ? ` ${esc(aQui(qui))}` : ''}</button>`}</div>`;
    }
    if (!P.liste.some(x => x.k === sxState.sel)) sxState.sel = P.liste[0].k;
    const x = P.liste.find(y => y.k === sxState.sel);
    if (sxState.mode === 'km') return barreSx(P, dossier) + (moisSx() && !(saisieState.piece && saisieState.piece.depuisClasseur) ? (grilleCacheeSx(P)
      ? `<div class="sx-jm-g">${journalMoisSx(dossier, P)}<aside class="sx-km-d" id="sx-km-d">${cotePieceSx(dossier, P)}</aside></div>` : journalMoisSx(dossier, P)) : '');
    const fiche = x.sx.k === 'deja' ? ficheDejaSx(dossier, x) : x.sx.k === 'verifier' || x.sx.k === 'confiance' ? ficheVerifierSx(dossier, x)
      : x.sx.k === 'mois' ? ficheMoisSx(dossier, x) : x.sx.k === 'double' ? ficheDoubleSx(dossier, x) : x.sx.k === 'illisible' ? ficheIllisibleSx(dossier, x) : ficheSaisirSx(dossier, x);
    // (1.220.0, épreuve d'un mois) Tout ce qui reste attend le client (une date demandée, une photo redemandée) : rien
    // d'autre à faire ici, et l'étape suivante se propose (la Banque), au lieu de présenter ces pièces comme du travail.
    const attendClient = y => (y.sx.k === 'illisible' && y.p && y.p.note) || (y.sx.k === 'mois' && dateDemandeeSx(dossier, y.sx.e));
    const tousAttendent = P.liste.length && P.liste.every(attendClient) && !(dossier.manual);
    const fini = tousAttendent ? `<div class="sx-fini" id="sx-fini" role="status">${CL_IC.ok}<span><b>${esc(cap(moisLong(m || '')))}${m ? ' : ' : ''}rien d'autre à saisir pour l'instant</b><small>${esc(pl(P.liste.length, 'pièce attend', 'pièces attendent'))} ${esc(prenomCl(dossier.contact) || 'le client')} : ${esc(P.liste.map(y => y.sx.k === 'mois' ? `la date de ${y.sx.e.piece || 'son achat'}` : `une photo lisible de ${fichierSx(y).nom}`).join(', '))}. Elles reviendront ici dès sa réponse.</small></span><button type="button" class="btn btn-primary" id="sx-vers-banque">Passer à la Banque <kbd>↵</kbd></button></div>` : '';
    return `${barreSx(P, dossier)}${fini}<div class="sx-face">${visionneuseSx(dossier, x)}${fiche}</div>`;
  }
  // (1.213.0, S9) « Au kilomètre », le journal du mois : les achats du mois, une pièce par ligne (jour, pièce, compte du
  // fournisseur, libellé, TTC), sa charge et sa TVA dessous en gris, le justificatif de chaque ligne ; puis la ligne en
  // cours : le fournisseur et le TTC suffisent, la charge et la TVA se proposent d'après sa dernière pièce et la pièce se
  // solde seule. Un fournisseur sans pièce d'avant s'ouvre dans la grille (rien ne s'invente). La grille reste dessous.
  const jmSx = () => (sxState.jm = sxState.jm || { jour: '', four: '', ttc: '', piece: '' });
  // (revue du 23/12) Le nom d'un fournisseur commencé : le SEUL que ce dossier connaisse et qui commence par ce qu'on a tapé, ou
  // qui le contient. Deux qui répondent, aucun, ou moins de trois lettres : on garde ce qui est tapé, on ne devine pas.
  // La fiche « Face à la pièce » (1.221.0) et la ligne « Au kilomètre » passent par ici.
  const nomsFournisseursSx = () => [...new Set(ecrituresSx().filter(achatSx).map(nomTiersSx).filter(Boolean))];
  function completerFournisseurSx(texte) {
    const t = normSx(texte), connus = nomsFournisseursSx();
    if (t.length < 3 || connus.some(n => normSx(n) === t)) return texte;
    const deb = connus.filter(n => normSx(n).startsWith(t)), dans = connus.filter(n => normSx(n).includes(t));
    return deb.length === 1 ? deb[0] : !deb.length && dans.length === 1 ? dans[0] : texte;
  }
  function propositionJmSx(m) {
    const L = jmSx(), j = journalAchatsSx();
    const four = completerFournisseurSx(String(L.four || '').trim()), h = habitudesSx(four);
    const jour = /^\d{1,2}$/.test(String(L.jour).trim()) ? String(L.jour).trim().padStart(2, '0') : '';
    const date = jour ? `${m}-${jour}` : '';
    const f = { four, date, ttc: L.ttc, tva: h.n && h.taux !== 'mixte' ? h.taux : '', tvaAutre: '', compte: h.n ? h.compte : '', c40: (h.n && h.c40) || c401Sx(), journal: j, piece: L.piece || numeroSuivantSx(j), numero: '', devise: '' };
    const E = ecritureSx(f);
    const dateOk = date && !Number.isNaN(Date.parse(`${date}T12:00:00Z`)) && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
    const refus = !four ? 'Le fournisseur manque.' : !h.n ? `${four} n'a pas de pièce d'avant : rien ne se propose. « Ouvrir en lignes » la saisit dans la grille.` : !dateOk ? `Le jour manque : 1 à ${new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()}.`
      // (1.390.387) Un fournisseur à plusieurs taux : cette ligne n'a pas de quoi les dire, la grille si.
      : h.taux === 'mixte' ? `Sa dernière facture n'a pas un seul taux de TVA : « Ouvrir en lignes » la saisit dans la grille, une ligne par taux.` : E.refus ? E.refus[1] : '';
    return { f, E, h, refus, nouveau: four && (!h.n || h.taux === 'mixte') };
  }
  // (1.215.0, la maquette) Sur un mois, « Au kilomètre » montre le journal du mois et la pièce à côté ; la grille au clavier
  // reste derrière « Une écriture à la main » (plusieurs charges, un autre journal), ou s'ouvre quand une écriture y est commencée.
  // (1.217.0) Le mois vide cache la grille tant qu'on n'a pas choisi « Une écriture à la main » ou « Au kilomètre » pour CE mois.
  const videCacheSx = P => !!moisSx() && !!(P && P.pret && !P.liste.length) && sxState.mainVide !== moisSx()
    && !pieceEnCours(saisieState.piece) && !(saisieState.piece && saisieState.piece.depuisClasseur);
  const grilleCacheeSx = P => sxState.mode === 'km' && !!moisSx() && !!(P && P.pret && P.liste.length) && !sxState.grille
    && !pieceEnCours(saisieState.piece) && !(saisieState.piece && saisieState.piece.depuisClasseur);
  function journalMoisSx(dossier, P) {
    const m = moisSx(), j = journalAchatsSx(), L = jmSx();
    const plan = ((livresState.livre || {}).plan || []);
    const nomC = c => ((plan.find(y => y.compte === String(c)) || {}).libelle) || KC.libelleDuPlan(String(c || '')) || '';
    const es = ecrituresSx().filter(e => e.journal === j && String(e.date).slice(0, 7) === m)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.piece || '').localeCompare(String(b.piece || '')));
    const sansJ = new Set((P.items || []).filter(x => x.sorte === 'ecr' && x.etat[1] === 'sans justificatif').map(x => x.e && x.e.id));
    const avecJ = new Set((P.items || []).filter(x => (x.p || x.doc) && x.numE).map(x => x.numE));
    let deb = 0, cre = 0;
    const cTva = tvaCompteSx().slice(0, 4);
    const lignes = es.map(e => {
      (e.lignes || []).forEach(l => { deb += mtSx(l.debit); cre += mtSx(l.credit); });
      const l40 = ligne40Sx(e) || {}, tx = tauxDeSx(e);
      const just = sansJ.has(e.id) ? `<span class="sx-jm-sj" role="img" title="Sans justificatif : sa pièce l'attend « Face à la pièce »" aria-label="Sans justificatif">${EC_IC.alerte}</span>` : avecJ.has(e.id) || e.justifClient === true ? `<span class="sx-jm-j" role="img" title="Justificatif joint" aria-label="Justificatif joint">${svgBq(BQ_IC.doc, 15)}</span>` : '';
      // La pièce sur sa ligne (le fournisseur au crédit), puis chaque charge et la TVA dessous, au débit : comme le journal.
      // (1.357.2, bout en bout joué à la souris) Un avoir fournisseur va dans l'autre sens : le fournisseur au débit, ce que
      // l'avoir reprend au crédit. Il s'affichait « 0,000 » au crédit, sans ses lignes (seuls les débits passaient dessous).
      const avoir = !(mtSx(l40.credit) > 0) && mtSx(l40.debit) > 0;
      const colonnes = l => mtSx(l.debit) > 0 ? `<td class="r">${esc(dtSx(mtSx(l.debit)))}</td><td></td>` : `<td></td><td class="r">${esc(dtSx(mtSx(l.credit)))}</td>`;
      const dessous = (e.lignes || []).filter(l => l !== l40 && (mtSx(l.debit) > 0 || mtSx(l.credit) > 0)).map(l => {
        const estTva = String(l.compte).startsWith(cTva);
        return `<tr class="sx-jm-s"><td></td><td></td><td class="mono">${esc(l.compte || '')}</td><td>${esc(estTva ? (tx === 'mixte' ? l.libelle || 'TVA déductible' : `TVA déductible${tx !== 'sans' ? ` ${String(tx).replace('.', ',')} %` : ''}`) : (nomC(l.compte) || l.libelle || ''))}</td>${colonnes(l)}<td></td></tr>`;
      }).join('');
      return `<tr class="sx-jm-e"><td>${esc(String(e.date).slice(8, 10))}</td><td class="mono">${esc(e.piece || '—')}</td><td class="mono">${esc(l40.compte || '')}</td><td>${esc(nomTiersSx(e) || e.libelle || '')}${avoir ? ' <span class="mu">· avoir</span>' : ''}</td>${avoir ? colonnes(l40) : `<td></td><td class="r">${esc(dtSx(mtSx(l40.credit) || ttcSx(e)))}</td>`}<td>${just}</td></tr>${dessous}`;
    }).join('');
    const pr = propositionJmSx(m);
    const fours = nomsFournisseursSx();
    // Le nom que Tab va écrire se lit devant ce qui se propose, tant que la case n'en porte que le début.
    const nomPr = pr.f.four && pr.f.four !== String(L.four || '').trim() ? `<b>${esc(pr.f.four)}</b> : ` : '';
    const prop = pr.h.n && pr.h.taux !== 'mixte' && pr.E.ttc > 0 ? `${esc(pr.f.compte)} ${esc(nomC(pr.f.compte))} ${esc(dtSx(pr.E.ht))}${pr.E.tva ? ` · TVA ${esc(String(pr.E.taux).replace('.', ','))} % ${esc(dtSx(pr.E.tva))}` : ' · sans TVA'} · ${esc(pr.f.c40)} ${esc(dtSx(pr.E.ttc))} <span class="sx-src hab">${SX_IC.rel} ${esc(commeSx(pr.h, pr.h.tousCompte && pr.h.tousTaux, 'pièce', 'pièces', true))}</span>`
      : pr.h.taux === 'mixte' ? `<span class="mu">${nomPr}la charge ${esc(pr.h.compte)} ${esc(nomC(pr.h.compte))} se propose ; sa TVA s'écrit en lignes, un taux par ligne : sa dernière facture n'en a pas un seul</span>`
      : pr.h.n ? `<span class="mu">${nomPr}la charge ${esc(pr.h.compte)} ${esc(nomC(pr.h.compte))} et ${pr.h.taux === 'sans' ? 'sans TVA' : `la TVA à ${esc(String(pr.h.taux).replace('.', ','))} %`} se proposent : le TTC suffit</span>` : '';
    const equi = deb === cre;
    return `<section class="sx-jm" id="sx-jm" aria-label="Le journal du mois" data-arrondi-hote>
      <div class="sx-jm-t"><label class="sx-jm-sel">${svgBq(BQ_IC.chev, 12)}<select id="sx-jm-journal" aria-label="Le journal"><option value="${esc(j)}">${esc(j)} · Achats</option></select></label><label class="sx-jm-sel">${svgBq(BQ_IC.chev, 12)}<select id="sx-jm-mois" aria-label="Le mois">${MOIS_CD.map((n, i) => { const v = `${livresState.annee}-${String(i + 1).padStart(2, '0')}`; return `<option value="${v}"${v === m ? ' selected' : ''}>${esc(cap(moisLong(v)))} ${esc(String(livresState.annee))}</option>`; }).join('')}</select></label><span class="mu sx-jm-aide">Le compte du fournisseur et le TTC suffisent : la charge et la TVA se proposent d'après ses pièces d'avant, la pièce se solde seule.</span></div>
      <div class="scroll-x"><table class="sx-t sx-jm-l"><thead><tr><th>Jour</th><th>Pièce</th><th>Compte</th><th>Libellé</th><th class="r">Débit</th><th class="r">Crédit</th><th></th></tr></thead>
        <tbody>${lignes || `<tr><td colspan="7" class="mu">Aucun achat ${esc(deMois(m))} au journal ${esc(j)} pour l'instant.</td></tr>`}
        <tr class="sx-jm-n"><td><input id="sx-jm-jour" class="sx-in" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(L.jour)}" placeholder="jj" aria-label="Le jour"></td>
          <td><input id="sx-jm-piece" class="sx-in mono" autocomplete="off" value="${esc(L.piece || numeroSuivantSx(j))}" placeholder="n° pièce" aria-label="La pièce"></td>
          <td class="mono" id="sx-jm-c40">${esc(pr.f.c40)}</td>
          <td><input id="sx-jm-four" class="sx-in" list="sx-jm-fours" autocomplete="off" value="${esc(L.four)}" placeholder="Le fournisseur" aria-label="Le fournisseur"><datalist id="sx-jm-fours">${fours.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></td>
          <td></td><td><input id="sx-jm-ttc" class="sx-in mono r montant" inputmode="decimal" autocomplete="off" value="${esc(L.ttc)}" placeholder="TTC" aria-label="Le total TTC"></td>
          <td>${pr.nouveau ? '<button type="button" class="btn btn-sm" id="sx-jm-lignes">Ouvrir en lignes</button>' : ''}</td></tr>
        <tr class="sx-jm-p"><td colspan="7" id="sx-jm-prop">${prop}</td></tr>
        <tr class="sx-jm-tot"><td colspan="4"><span id="sx-jm-bilan">${esc(pl(es.length, 'pièce'))} · ${equi ? `débit = crédit ${CL_IC.ok}` : `débit ${esc(dtSx(deb))} ≠ crédit ${esc(dtSx(cre))}`}</span></td><td class="r">${esc(dtSx(deb))}</td><td class="r">${esc(dtSx(cre))}</td><td></td></tr></tbody></table></div>
      <p class="sx-refus${sxState.jmTente ? '' : ' reste'}" id="sx-jm-refus" role="status"${pr.refus && (L.four || L.ttc || sxState.jmTente) ? '' : ' hidden'}>${esc(pr.refus)}</p>
      <p class="sx-refus reste" id="sx-jm-arrondi" data-note-arrondi role="note" hidden></p>
      <div class="sx-jm-pied">${sxState.grille ? '' : '<button type="button" class="cp-plus" id="sx-jm-main">Une écriture à la main…</button>'}
        <p class="sx-touches">${SX_IC.clavier}<span><kbd>Tab</kbd> champ suivant · <kbd>↵</kbd> enregistre la pièce au brouillard et passe à la suivante · les pièces se rangent par date · plusieurs charges : « Ouvrir en lignes » ou « Une écriture à la main », la grille au clavier</span></p></div></section>`;
  }
  const enregistrerJmSx = (root, dossier) => unSeulGeste('journal-du-mois', () => ecrireJmSx(root, dossier));
  async function ecrireJmSx(root, dossier) {
    const m = moisSx(), pr = propositionJmSx(m);
    sxState.jmTente = true;
    if (pr.nouveau) { jmEnLignesSx(root, dossier); return; }
    if (pr.refus) {
      const r = $('#sx-jm-refus'); if (r) { r.hidden = false; r.classList.remove('reste'); r.textContent = pr.refus; }
      const champ = !pr.f.four ? '#sx-jm-four' : !pr.f.date ? '#sx-jm-jour' : '#sx-jm-ttc';
      const c = $(champ); if (c) { c.focus(); c.setAttribute('aria-invalid', 'true'); }
      return;
    }
    const s = livresState;
    if (!await pasDejaAuLivreSx({ four: pr.f.four, numero: pr.f.piece, ttc: pr.E.ttc, date: pr.f.date })) return;
    try {
      const res = await api.saisir(dossier.id, s.annee, { date: pr.f.date, journal: pr.f.journal, piece: String(pr.f.piece || '').trim(), libelle: pr.E.lib, source: 'saisie', pieceJointe: null, lignes: versLeLivreSx(pr.E.lignes) });
      s.livre = res.livre;
      toast(`${pr.f.four} · ${dtSx(pr.E.ttc)} DT : au brouillard${res.attente ? ' (gardée sur ce poste, elle partira au retour du réseau)' : ''}.`);
      sxState.jm = { jour: jmSx().jour, four: '', ttc: '', piece: '' };
      sxState.jmTente = false;
      drawLivres(root, dossier);
      const c = $('#sx-jm-four'); if (c) c.focus();
    } catch (err) { await infoDialog('Enregistrement impossible', plainError(err)); }
  }
  // Un fournisseur sans pièce d'avant : la grille reçoit le fournisseur et son TTC, la charge se choisit à la main.
  function jmEnLignesSx(root, dossier) {
    const m = moisSx(), pr = propositionJmSx(m), ttc = pr.E.ttc;
    if (pieceEnCours(saisieState.piece)) { toast('Une écriture est déjà commencée dans la grille : elle t\'attend dessous.'); return; }
    saisieState.dossierId = dossier.id;
    saisieState.piece = { ...pieceVide(pr.f.journal, pr.f.date || `${m}-01`), piece: pr.f.piece, libelle: pr.f.four, touchee: true,
      // (1.390.387) Un fournisseur connu à plusieurs taux garde sa charge, et ses lignes de TVA attendent leurs montants.
      lignes: [{ compte: pr.h.compte || '', libelle: pr.f.four, debit: ttc ? montantChamp(ttc / 1000) : '', credit: '' }, ...(pr.h.tauxes || []).map(t => ({ compte: tvaCompteSx(), libelle: `TVA ${pctSx(t)} · ${pr.f.four}`, debit: '', credit: '' })), { compte: pr.f.c40, libelle: pr.f.four, debit: '', credit: ttc ? montantChamp(ttc / 1000) : '', tiers: pr.f.four, tiersId: null, lettre: '' }, ligneVide()] };
    sxState.jm = { jour: jmSx().jour, four: '', ttc: '', piece: '' };
    sxState.grille = true;
    drawLivres(root, dossier);
    const c = $('#sa-lignes input'); if (c) c.focus();
  }
  // « Au kilomètre » : la pièce choisie à côté de la grille, et le geste qui la prend.
  // (1.215.0) Ce que l'IA a lu sur la pièce de l'écriture en cours passe dans la grille : le libellé (fournisseur et
  // numéro), la pièce, la date, et le total au crédit du fournisseur quand il est en dinars. Rien ne s'enregistre.
  function remplirGrilleSx(dossier) {
    const P = piecesSx(dossier), dc = (saisieState.piece || {}).depuisClasseur;
    const x = dc && P.liste.find(y => (y.p && dc.message === y.p.id) || (y.doc && dc.doc === y.doc.id));
    if (!x || !x.lu) return false;
    const lu = x.lu, p = saisieState.piece, tnd = !lu.devise || lu.devise === 'TND';
    if (lu.fournisseur) p.libelle = [lu.fournisseur, lu.numero].filter(Boolean).join(' · ');
    if (lu.numero) p.piece = lu.numero;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(lu.date || ''))) p.date = lu.date;
    // (1.390.387) Rien n'est tapé dans les lignes et tout retombe sur la pièce : la charge, la TVA de chaque taux et le
    // fournisseur s'y posent ensemble. Sinon, comme avant, le total au fournisseur.
    const duPied = tnd && p.lignes.every(l => !l.debit && !l.credit && (!l.compte || /^40/.test(String(l.compte)))) ? lignesDuPiedSx(x) : null;
    if (duPied) p.lignes = [...duPied, ligneVide()];
    else if (lu.total && tnd) {
      const t = montantChamp(Number(lu.total));
      const l40 = p.lignes.find(l => /^40/.test(String(l.compte))) || p.lignes.find(l => !l.compte && !l.debit && !l.credit);
      if (l40) { if (!l40.compte) l40.compte = c401Sx(); l40.credit = t; l40.debit = ''; if (lu.fournisseur && !l40.libelle) l40.libelle = lu.fournisseur; }
    }
    p.touchee = true;
    return true;
  }
  // (1.390.278, essai B n° 9) Le garde-fou entre la photo et la saisie : ce que SkanFact a lu sur la pièce (total, numéro,
  // fournisseur) face à ce qui va s'écrire. Un écart se dit AVANT d'écrire et n'interdit rien : la lecture peut se tromper.
  function ecartsLuSx(lu, o) {
    if (!lu) return [];
    const out = [], t = lu.total && (!lu.devise || lu.devise === 'TND') ? montantDe(lu.total) : 0;
    if (t > 0 && o.total != null && Math.abs(Math.abs(o.total) - t) >= 0.0005) out.push(`le total : la pièce dit <b>${esc(dtCd(t))} DT</b>, l'écriture <b>${esc(dtCd(Math.abs(o.total)))} DT</b>`);
    const n = normSx(lu.numero || '');
    if (n && !normSx(o.numeros).includes(n)) out.push(`le numéro : la pièce porte le n° <b>${esc(lu.numero)}</b>, ${o.piece ? `l'écriture le n° <b>${esc(o.piece)}</b>` : 'l\'écriture n\'en porte aucun'}`);
    // (1.390.387) La TVA aussi, quand l'écriture en récupère : celle que la pièce imprime (o.tva, en millimes).
    const tv = o.tva > 0 ? tvaLueSx(lu) : null;
    if (tv != null && tv !== o.tva) out.push(`la TVA : la pièce ${tv ? `dit <b>${esc(dtSx(tv))} DT</b>` : 'n\'en porte <b>aucune</b>'}, l'écriture <b>${esc(dtSx(o.tva))} DT</b>`);
    const mots = sansAccentsCl(lu.fournisseur || '').split(/[^a-z0-9]+/).filter(m => m.length >= 3 && !/^(sarl|suarl|ste|societe|ets|etablissements|cie|les|des)$/.test(m));
    if (mots.length && !mots.some(m => normSx(o.noms).includes(m))) out.push(`le fournisseur : la pièce dit <b>${esc(lu.fournisseur)}</b>, l'écriture ne le nomme pas`);
    return out;
  }
  const confirmerEcartsSx = (nom, ecarts, restes) => restes && restes.length ? confirmerRestesSx(nom, ecarts, restes) : !ecarts.length || confirmDialog(ecarts.length > 1 ? 'La pièce ne dit pas la même chose' : 'La pièce dit autre chose',
    `<p>Ce que SkanFact a lu sur <b>${esc(nom || 'la pièce')}</b> ne correspond pas à cette écriture :</p><ul>${ecarts.map(x => `<li>${x}</li>`).join('')}</ul><p class="small muted">La lecture peut se tromper : si l'écriture est juste, enregistre-la ; sinon, corrige avant d'écrire.</p>`,
    'L\'enregistrer quand même', false, 'Corriger');
  // La pièce jointe de la grille (venue de Pièces reçues ou de « Face à la pièce ») et ce qu'on y a lu.
  function luDeLaGrilleSx(dossier, dc) {
    const s = livresState;
    if (!dc || !s.livre) return null;
    const x = modeleCl(dossier, String(s.annee), s.livre).find(y => (y.p && dc.message === y.p.id) || (y.doc && dc.doc === y.doc.id));
    return (x && x.lu) || null;
  }
  function cotePieceSx(dossier, P) {
    if (!P.pret || !P.liste.length) return '';
    const x = P.liste.find(y => y.k === sxState.sel) || P.liste[0];
    const p = saisieState.piece || {};
    const dc = p.depuisClasseur;
    const prise = dc && ((x.p && dc.message === x.p.id) || (x.doc && dc.doc === x.doc.id));
    const autres = P.liste.filter(y => y.sx.k === 'deja');
    return `<span class="mu">${prise ? 'La pièce de l\'écriture en cours' : 'La pièce à côté'}</span>${visionneuseSx(dossier, x, true)}
      ${prise ? `${!x.lu ? lireSx(dossier, x).replace('id="sx-lire"', 'id="sx-lire-g"') : `<p class="sx-aide" id="sx-lu-g">Lue : ${esc([x.lu.fournisseur, x.lu.numero, x.lu.date ? jjmmaaCl(x.lu.date) : '', x.lu.total ? totalLu(x.lu) : ''].filter(Boolean).join(' · '))}. <button type="button" class="cp-plus" id="sx-lu-remplir">La reporter dans la grille</button></p>`}<p class="sx-aide">Enregistrée, l'écriture la prend pour justificatif.</p>` : x.sx.k === 'saisir' || x.sx.k === 'devise' ? '<button type="button" class="btn btn-sm" id="sx-km-prendre">La saisir dans la grille</button>' : `<p class="sx-aide">${esc(cap(x.sx.mot))} : elle se traite « Face à la pièce ».</p>`}
      ${P.liste.length > 1 ? `<span class="sx-km-nav"><button type="button" class="btn btn-sm sx-fl" id="sx-prec" aria-label="Pièce d'avant">${PC_IC.g}</button><span class="mu">${P.liste.indexOf(x) + 1} sur ${P.liste.length}</span><button type="button" class="btn btn-sm sx-fl" id="sx-suiv" aria-label="Pièce suivante">${PC_IC.d}</button></span>` : ''}
      ${autres.length ? `<p class="sx-aide">${esc(autres.map(y => y.sx.e.piece).filter(Boolean).join(', '))} ${autres.length > 1 ? 'n\'ont' : 'n\'a'} pas de justificatif ${EC_IC.alerte} : ${autres.length > 1 ? 'leurs pièces les attendent' : 'sa pièce l\'attend'} dans « Face à la pièce ».</p>` : ''}`;
  }

  // ---------- la pièce dans la visionneuse ----------
  async function chargerPapierSx(dossier, x, zone) {
    if (zone && estXmlSx(x)) { lireEfactureCl(dossier, x); zone.innerHTML = feuilleEfactureCl(x); return; }
    if (!zone || navigator.onLine === false) { if (zone) zone.innerHTML = '<span class="mu">Sans réseau, la pièce ne s\'ouvre pas : elle est gardée sur le serveur.</span>'; return; }
    const petit = !!zone.closest('.petit');
    const largeur = Math.round(Math.min(petit ? 230 : 430, Math.max(180, zone.clientWidth - 40)) * (petit ? 1 : sxState.zoom));
    let f;
    try { f = await contenuSx(dossier, x); } catch { if (zone.isConnected) zone.innerHTML = '<span class="mu">La pièce ne s\'est pas chargée : elle se rouvre en revenant dessus.</span>'; return; }
    try {
      let adresse = f.adresse;
      if (/pdf/.test(f.type)) { const img = await api.pieces.apercuPdf(f.blob, Math.max(900, largeur * 2), 1); if (!img) throw new Error('pdf'); adresse = img.adresse; }
      else if (!/^image\//.test(f.type)) throw new Error('type');
      if (!zone.isConnected || zone.dataset.k !== x.k) return;
      zone.innerHTML = `<img src="${adresse}" alt="${esc(fichierSx(x).nom)}" style="width:${largeur}px;transform:rotate(${petit ? 0 : sxState.rot}deg)">`;
    } catch { if (zone.isConnected) zone.innerHTML = '<span class="mu">Ce fichier ne se dessine pas ici : « En grand » l\'ouvre tel qu\'il est arrivé.</span>'; }
  }
  async function enGrandSx(dossier, x) {
    if (estXmlSx(x)) return feuilleEnGrandCl(x, dossier.name);
    if (x.p) { pieceState.rot = sxState.rot; return pieceEnGrand({ ...x.p, entreprise: dossier.id }); }
    const f = await contenuSx(dossier, x).catch(err => { toast(plainError(err), 'error'); return null; });
    if (!f) return;
    const calque = document.createElement('div');
    calque.className = 'pc-grand'; calque.setAttribute('role', 'dialog'); calque.setAttribute('aria-label', fichierSx(x).nom);
    calque.innerHTML = `<div class="pc-grand-t"><b>${esc(fichierSx(x).nom)}</b><span>${esc(dossier.name)}</span><span class="pc-sep"></span><button type="button" class="btn btn-sm" id="pcg-fermer">${PC_IC.fermer} Fermer</button></div><div class="pc-grand-d" id="pcg-d"><p style="color:#fff">Ouverture…</p></div>`;
    document.body.append(calque);
    const fermer = () => { calque.remove(); document.removeEventListener('keydown', echap, true); };
    const echap = e => { if (e.key === 'Escape') { e.stopPropagation(); fermer(); } };
    document.addEventListener('keydown', echap, true);
    $('#pcg-fermer', calque).onclick = fermer; $('#pcg-fermer', calque).focus();
    const zone = $('#pcg-d', calque);
    if (!/pdf/.test(f.type)) { zone.innerHTML = `<img src="${f.adresse}" alt="${esc(fichierSx(x).nom)}">`; return; }
    const img = await api.pieces.apercuPdf(f.blob, 1600, 1);
    zone.innerHTML = img ? `<img src="${img.adresse}" alt="${esc(fichierSx(x).nom)}">` : '<p style="color:#fff">Ce PDF ne se dessine pas ici.</p>';
  }

  // ---------- les gestes ----------
  // Après un geste : le livre et les pièces se relisent, la pièce suivante s'ouvre.
  // (1.390.385, N19) La grille ouverte POUR une pièce (« Saisie de … ») l'oublie quand elle est traitée autrement : face à la
  // pièce, au classeur, aux Pièces reçues, par un collègue. Après la dernière pièce, la grille revenait avec le bandeau, la date
  // et le libellé de la PREMIÈRE, déjà saisie : l'enregistrer l'aurait saisie deux fois. Rien de tapé, la grille repart vide
  // (même journal, même jour) ; des lignes tapées restent, sans la pièce.
  function oublierPieceFaiteSx(dossier, P) {
    const p = saisieState.dossierId === dossier.id ? saisieState.piece : null, dc = p && p.depuisClasseur;
    if (!dc || saisieState.enregistrement === dossier.id) return false;
    const y = ((P || piecesSx(dossier)).items || []).find(z => (z.p && dc.message === z.p.id) || (z.doc && dc.doc === z.doc.id));
    if (!y || y.etat[2] !== 'ordre') return false;
    if (pieceEnCours(p)) { delete p.depuisClasseur; toast(`« ${dc.nom} » vient d'être traitée : ce que tu tapes reste, la pièce ne s'y joindra pas.`); } else saisieState.piece = pieceVide(p.journal, p.date);
    return true;
  }
  async function apresSx(root, dossier, x, quoi = {}) {
    const P = sxState.dernier || { liste: [] };
    const i = P.liste.findIndex(y => y.k === x.k);
    const suivante = P.liste[i + 1] || P.liste[i - 1] || null;
    sxState.sel = suivante ? suivante.k : '';
    sxState.fiches.delete(x.k); sxState.saisir.delete(x.k);
    clState.docs.delete(dossier.id); clState.livres.delete(`${dossier.id}:${livresState.annee}`); clState.just.clear();
    await Promise.all([relirePieces(), chargerClasseesCl(dossier, true), quoi.docs ? chargerDocsCl(dossier, true) : null]).catch(() => {});
    drawLivres(root, dossier);
    // (1.342.0) La pièce suivante s'ouvrait hors de l'écran : le geste se fait au bas de la fiche, et la page restait
    // descendue sur le brouillard. Elle revient en tête de la pièce qui s'ouvre, quand celle-ci n'est plus visible.
    // Après le dessin ET la mise au point qui le suit (un champ qui prend le curseur ne fait défiler que jusqu'à lui).
    const amener = () => {
      const rang = $('#sx-rang');
      // La barre « Pièce 1 sur 2 » : le panneau qui la contient porte aussi les onglets, et viser lui ramenait trop haut.
      const tete = rang && (rang.closest('.sx-barre') || rang);
      const sousBarre = ($('.c-nav') || { getBoundingClientRect: () => ({ bottom: 0 }) }).getBoundingClientRect().bottom;
      // La zone de travail seule défile : scrollIntoView ferait aussi glisser la page entière, barre latérale comprise.
      const v = $('#view');
      if (tete && v && tete.getBoundingClientRect().top < sousBarre) v.scrollTop += tete.getBoundingClientRect().top - sousBarre - 8;
    };
    // Une seconde fois quand la page s'est posée : ce qui se replie au-dessus (le bandeau du mois) la remontait de quelques pixels.
    setTimeout(amener, 350);
    requestAnimationFrame(() => setTimeout(() => {
      amener();
      // (1.342.0) « ↵ enregistre, valide et ouvre la pièce suivante » : le curseur restait sur la page, et la frappe
      // suivante partait nulle part. Il va au premier champ de la pièce qui s'ouvre, sans refaire défiler.
      const a = document.activeElement;
      const premier = $('#sx-fiche #sx-four');
      if (premier && (!a || a === document.body || !a.isConnected)) premier.focus({ preventScroll: true });
    }, 0));
  }
  const classerSx = (dossier, x, raison) => x.p ? api.pieces.classer(dossier.id, x.p.id, true, raison) : api.classeur.classer(dossier.id, x.doc.id, true, raison);
  const declasserSx = (dossier, x) => x.p ? api.pieces.classer(dossier.id, x.p.id, false) : api.classeur.classer(dossier.id, x.doc.id, false);
  const joindreSx = (dossier, x, idE) => x.p ? api.pieces.joindre(dossier.id, x.p.id, idE) : api.classeur.classer(dossier.id, x.doc.id, true, 'jointe', idE);

  async function enregistrerSx(root, dossier, x, valider) {
    const f = ficheSx(x), E = ecritureSx(f), el = $('#sx-fiche');
    if (E.refus) {
      const champ = { four: '#sx-four', date: '#sx-date', timbre: '#sx-timbre', ttc: f.devise ? '#sx-mdev' : '#sx-ttc', tva: f.tva === 'autre' ? '#sx-tva-autre' : '#sx-tva', tvas: caseTvaVideSx(f), compte: '#sx-compte', taux: '#sx-taux' }[E.refus[0]];
      sxState.tente.add(x.k);
      const r = $('#sx-refus'); if (r) { r.hidden = false; r.classList.remove('reste'); r.textContent = E.refus[1]; }
      const c = champ && $(champ); if (c) { c.focus(); c.classList.add('sx-ko'); c.setAttribute('aria-invalid', 'true'); }
      return;
    }
    const s = livresState;
    // (S4) Le même fournisseur, le même numéro : déjà au livre, on le dit avant d'écrire.
    if (!await pasDejaAuLivreSx({ four: f.four, numero: f.numero || f.piece, ttc: E.ttc, date: f.date, avoir: f.avoir })) return;
    if (!await confirmerEcartsSx(fichierSx(x).nom, ecartsLuSx(x.lu, { total: f.devise ? null : E.ttc / 1000, tva: f.devise ? null : E.tva, ...numerosFicheSx(f), noms: f.four || '' }), restesPiedSx(f))) { const c = $('#sx-ttc'); if (c) c.focus(); return; }
    const banque = !f.devise && !f.avoir && f.paye ? ligneBanqueSx(E.ttc, f.date) : null;
    if (!banque && f.especes && !f.devise && !f.avoir && !await comptesPrets(root, dossier, ['caisse'])) return;
    const ok = el && $$('#sx-ok, #sx-ok-valider', el); if (ok) ok.forEach(b => { b.disabled = true; });
    try {
      const res = await api.saisir(dossier.id, s.annee, { date: f.date, journal: f.journal, piece: String(f.piece || '').trim(), libelle: E.lib, source: 'saisie', pieceJointe: null, lignes: versLeLivreSx(E.lignes) });
      s.livre = res.livre;
      if (f.devise && f.devise !== 'devise' && f.taux) prefs.set(`sxTaux:${f.devise}`, String(f.taux));
      if (res.attente) { toast(`Gardée sur ce poste, au brouillard${valider ? ' (elle se validera au retour, d\'ici)' : ''} : elle partira au retour du réseau. La pièce s'y joindra alors, depuis le classeur.`); oublierPieceFaiteSx(dossier, { items: [{ ...x, etat: ['', '', 'ordre'] }] }); drawLivres(root, dossier); return; }
      let dit = `${f.four} · ${dtSx(E.ttc)} DT : au brouillard`;
      const aValider = [res.id];
      try { await joindreSx(dossier, x, res.id); dit += ', la pièce jointe'; } catch (err) { dit += `, mais la pièce n'a pas pu s'y joindre (${plainError(err)})`; }
      if (banque) {
        try {
          const r2 = await api.saisir(dossier.id, s.annee, { date: banque.l.date, journal: journalBanqueSx(), piece: '', libelle: `Règlement ${f.four} · ${banque.l.libelle}`.slice(0, 120), source: 'saisie', pieceJointe: null,
            lignes: versLeLivreSx([{ compte: f.c40 || c401Sx(), libelle: `Règlement ${f.four}`, debit: E.ttc, credit: 0, tiers: f.four }, { compte: banque.R.compte || compteRoleCl(livresState.livre, 'banque') || compteAuPlan(livresState.livre, '532'), libelle: banque.l.libelle, debit: 0, credit: E.ttc }]) });
          s.livre = r2.livre;
          aValider.push(r2.id);
          const x2 = await api.rapprocher({ dossierId: dossier.id, annee: s.annee, releveId: banque.R.id, ligneId: banque.l.id, choix: { ecritureId: r2.id, ligne: 1, niveau: 'certain', date: K.today() } });
          s.livre = x2.livre;
          dit += `, son règlement du ${jjmm(banque.l.date)} rapproché`;
        } catch (err) { dit += ` ; le règlement n'a pas pu s'écrire (${plainError(err)})`; }
      } else if (f.especes && !f.devise && !f.avoir && E.ttc > 0) {
        // (1.342.0) Payée en espèces : le règlement s'écrit en caisse, le même jour (le fournisseur ne reste pas dû).
        try {
          const r2 = await api.saisir(dossier.id, s.annee, { date: f.date, journal: journalCaisseSx(), piece: '', libelle: `Règlement ${f.four} · espèces`.slice(0, 120), source: 'saisie', pieceJointe: null,
            lignes: versLeLivreSx([{ compte: f.c40 || c401Sx(), libelle: `Règlement ${f.four}`, debit: E.ttc, credit: 0, tiers: f.four }, { compte: compteCaisseSx(), libelle: 'Caisse', debit: 0, credit: E.ttc }]) });
          s.livre = r2.livre;
          aValider.push(r2.id);
          dit += ', son règlement en espèces écrit';
        } catch (err) { dit += ` ; le règlement en espèces n'a pas pu s'écrire (${plainError(err)})`; }
      }
      // (1.211.0) « Enregistrer et valider » : la tenue et la direction valident du même geste (l'achat et son règlement) ; un
      // refus du serveur laisse l'écriture au brouillard et le dit, avec sa raison.
      if (valider) {
        try {
          for (const id of aValider) s.livre = (await api.valider(dossier.id, s.annee, id)).livre;
          dit = dit.replace(': au brouillard', ': validée');
        } catch (err) { dit += ` ; pas validée (${plainError(err)}) : elle t'attend au brouillard`; }
      }
      toast(`${dit}.`);
      await apresSx(root, dossier, x, { docs: !!x.doc });
    } catch (err) { if (ok) ok.forEach(b => { b.disabled = false; }); await infoDialog('Enregistrement impossible', plainError(err)); }
  }
  // « Ouvrir en lignes » : la grille reçoit l'écriture de la fiche, la pièce s'y joindra à l'enregistrement.
  function enLignesSx(root, dossier, x) {
    const f = ficheSx(x), E = ecritureSx(f);
    if (saisieState.dossierId === dossier.id && pieceEnCours(saisieState.piece)) { toast('Une écriture est déjà commencée dans la grille : elle t\'attend « Au kilomètre ».'); sxState.mode = 'km'; drawLivres(root, dossier); return; }
    saisieState.dossierId = dossier.id;
    saisieState.piece = { ...pieceVide(f.journal, /^\d{4}-\d{2}-\d{2}$/.test(f.date) ? f.date : dateProposee(livresState.annee)), piece: f.piece, libelle: E.lib, touchee: true,
      lignes: E.lignes.filter(l => l.compte || l.debit || l.credit).map(l => ({ compte: l.compte, libelle: l.libelle, debit: l.debit ? montantChamp(l.debit / 1000) : '', credit: l.credit ? montantChamp(l.credit / 1000) : '', ...(l.tiers ? { tiers: l.tiers, tiersId: null, lettre: '' } : {}) })).concat([ligneVide()]),
      depuisClasseur: { nom: fichierSx(x).nom, ou: 'la Saisie, face à la pièce', ...(x.p ? { message: x.p.id } : { doc: x.doc.id }) } };
    sxState.mode = 'km';
    drawLivres(root, dossier);
  }
  async function deplacerSx(root, dossier, x) {
    const e = x.sx.e, lu = x.lu, s = livresState;
    const L = lireLivreFd(s.livre), declE = !!(L.decl[String(e.date).slice(0, 7)] && L.decl[String(e.date).slice(0, 7)].deposee);
    const lignes = (e.lignes || []).map(l => ({ compte: l.compte, libelle: l.libelle || '', debit: montantDe(l.debit), credit: montantDe(l.credit), ...(l.tiers ? { tiers: l.tiers, tiersId: l.tiersId || null, lettre: '' } : {}) }));
    try {
      if (e.statut === 'brouillard') {
        const r = await api.modifierEcriture(dossier.id, s.annee, e.id, { date: lu.date, journal: e.journal, piece: e.piece, libelle: e.libelle, source: e.source, pieceJointe: e.pieceJointe || null, lignes });
        s.livre = r.livre;
      } else {
        const r = await api.contrepasser(dossier.id, s.annee, e.id, declE ? lu.date : e.date);
        s.livre = r.livre;
        const r2 = await api.saisir(dossier.id, s.annee, { date: lu.date, journal: e.journal, piece: e.piece, libelle: `${e.libelle || ''} (au ${jjmm(lu.date)}, sa date)`.slice(0, 120), source: 'saisie', pieceJointe: e.pieceJointe || null, lignes });
        s.livre = r2.livre;
      }
      await classerSx(dossier, x, 'verifiee').catch(() => {});
      toast(`${e.piece || 'L\'écriture'} est au ${jjmm(lu.date)}${e.statut === 'brouillard' ? '' : ' (contre-passée, puis réécrite au brouillard)'} : la pièce est vérifiée.`);
      await apresSx(root, dossier, x);
    } catch (err) { await infoDialog('Déplacement impossible', plainError(err)); }
  }
  async function confianceSxPoser(root, dossier, nom, oui) {
    const avant = Array.isArray(dossier.sansVerifier) ? dossier.sansVerifier.slice() : [];
    const liste = oui ? [...avant.filter(n => normSx(n) !== normSx(nom)), nom] : avant.filter(n => normSx(n) !== normSx(nom));
    try {
      await api.sansVerifier(dossier.id, liste);
      dossier.sansVerifier = liste;
      const d2 = (S.dossiers || []).find(y => y.id === dossier.id); if (d2) d2.sansVerifier = liste;
      if (oui) toastUndo(`${nom} : ses factures ne se vérifient plus pièce par pièce. Elles restent dans la bande, « de confiance ».`, () => confianceSxPoser(root, dossier, nom, false));
      else toast(`${nom} : ses factures se vérifient à nouveau.`);
      drawLivres(root, dossier);
    } catch (err) { toast(plainError(err), 'error'); }
  }

  function brancherSx(el, root, dossier) {
    const zone = $('#sx-zone', el);
    if (!zone) return;
    const P = sxState.dernier || { liste: [] };
    const x = P.liste.find(y => y.k === sxState.sel);
    const aller = d => { const i = P.liste.findIndex(y => y.k === sxState.sel); const y = P.liste[i + d]; if (y) { sxState.sel = y.k; sxState.zoom = 1; sxState.rot = 0; redessinerSx(dossier, true); } };
    const on = (sel, f) => { $$(sel, el).forEach(b => { b.onclick = f; }); };
    on('#sx-prec', () => aller(-1));
    on('#sx-suiv', () => aller(1));
    $$('[data-sx-k]', el).forEach(b => { b.onclick = () => { sxState.sel = b.dataset.sxK; sxState.zoom = 1; sxState.rot = 0; redessinerSx(dossier, true); }; });
    $$('[data-sx-mode]', el).forEach(b => { b.onclick = () => {
      sxState.mode = b.dataset.sxMode;
      // (1.388.82, CE-10) Le choix fait à la main vaut pour la pièce en cours : arrivée de Pièces reçues (« Saisir l'achat »),
      // elle forçait « Au kilomètre » à chaque redessin, et « Face à la pièce » ne répondait pas. Ce qui est tapé reste
      // dans la grille, cachée dessous.
      sxState.modeVoulu = { mode: sxState.mode, piece: saisieState.piece };
      // (1.356.3) Au kilomètre ne se saisit qu'une pièce « à saisir » (ou en devises) : arrivé depuis une pièce « à
      // vérifier », la pièce à côté de la grille disait « elle se traite Face à la pièce » au-dessus d'une ligne vide. Le
      // kilomètre s'ouvre sur la première qui s'y saisit ; les flèches mènent toujours aux autres.
      if (sxState.mode === 'km' && !pieceEnCours(saisieState.piece)) {
        const L = (sxState.dernier || { liste: [] }).liste || [];
        const ici = z => z.sx && (z.sx.k === 'saisir' || z.sx.k === 'devise');
        const cur = L.find(z => z.k === sxState.sel);
        if (!(cur && ici(cur))) { const y = L.find(ici); if (y) sxState.sel = y.k; }
      }
      // (1.215.0, la maquette) « Au kilomètre » est le journal D'UN mois : sur « Toute l'année », il s'ouvre sur le mois de la
      // pièce en cours (celle de la bande). Rien ne change du reste de la Saisie tant qu'on n'a pas fait ce geste.
      if (sxState.mode === 'km' && !moisSx() && !pieceEnCours(saisieState.piece)) {
        const L = (sxState.dernier || { liste: [] }).liste || [];
        const y = L.find(z => z.k === sxState.sel) || L[0];
        if (y && y.mois) { livresState.mode = 'mois'; livresState.mois = y.mois; livresState.page = 1; }
      }
      // Au kilomètre sur un mois : la grille s'ouvre aux achats de ce mois (rien n'est écrasé de ce qu'on a commencé).
      const m = moisSx();
      if (sxState.mode === 'km' && m && !pieceEnCours(saisieState.piece) && !(saisieState.piece && saisieState.piece.depuisClasseur)) {
        saisieState.dossierId = dossier.id;
        // (CABSAISIE-11) Dans le mois regardé, et au premier jour ouvert s'il est dans la période validée.
        saisieState.piece = pieceVide(journalAchatsSx(), dateDuMoisSx(m));
      }
      drawLivres(root, dossier);
    }; });
    // (1.390.385, N23) Le bouton de l'étape suivante prend le curseur, sauf si la grille est ouverte : « Une écriture »
    // l'avait posé sur sa date, il repartait aussitôt au bouton, et Entrée menait à la déclaration.
    const curseurAuBouton = b => setTimeout(() => { const d = $('#sa-date'); if (!d || d.closest('[hidden]')) { try { b.focus(); } catch { /* rien */ } } }, 0);
    { const vb = $('#sx-vers-banque', el); if (vb) { vb.onclick = () => allerSousOnglet(root, dossier, 'banque'); curseurAuBouton(vb); } }
    const ouvrirVide = km => {
      const mv = moisSx(); sxState.mainVide = mv; if (km) sxState.mode = 'km';
      // (CABSAISIE-11) La grille s'ouvre dans le mois regardé, au premier jour ouvert s'il est validé ; rien de commencé
      // n'est écrasé (même garde que « Au kilomètre »), et une pièce en cours d'un AUTRE dossier n'est pas touchée.
      if (mv && !pieceEnCours(saisieState.piece) && !(saisieState.piece && saisieState.piece.depuisClasseur)) {
        const p0 = saisieState.dossierId === dossier.id ? saisieState.piece : null;
        const j = (p0 && p0.journal) || (km ? journalAchatsSx() : reglagesSaisie().journalParDefaut || dossier.dernierJournal || ((((livresState.livre || {}).journaux) || [])[0] || {}).code || '');
        saisieState.dossierId = dossier.id;
        saisieState.piece = pieceVide(j, dateDuMoisSx(mv));
      }
      drawLivres(root, dossier); const c = $('#sa-date'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); }
    };
    for (const [id, km] of [['#sx-vide-main', false], ['#sx-vide-km', true]]) { const b = $(id, el); if (b) b.onclick = () => ouvrirVide(km); }
    const vd = $('#sx-vers-declaration', el);
    if (vd) { vd.onclick = () => { if (vd.dataset.mois) { declState.mois = vd.dataset.mois; if (vd.dataset.mois !== livresState.mois) { livresState.mois = vd.dataset.mois; livresState.mode = 'mois'; } } allerSousOnglet(root, dossier, 'declaration'); }; curseurAuBouton(vd); }
    const vdv = $('#sx-voir-devinees', el);
    if (vdv) vdv.onclick = () => { const y = piecesDevineesSx(P, moisSx())[0]; Object.assign(livresState, { mode: 'exercice', page: 1 }); Object.assign(sxState, { mode: 'face', sel: y ? y.k : '' }); drawLivres(root, dossier); };
    const dm = $('#sx-demander-mois', el);
    if (dm) dm.onclick = () => fenDemanderCl(dossier, { titre: `Les pièces ${deMois(moisSx())}`, piece: `les pièces ${deMois(moisSx())} (factures d'achat, tickets, relevé)`, mois: moisSx() }, { hors: true });
    $$('#sx-papier', el).forEach(z => { const y = P.liste.find(w => w.k === z.dataset.k); if (y) chargerPapierSx(dossier, y, z); });
    $$('[data-sx-z]', el).forEach(b => { b.onclick = () => { sxState.zoom = Math.min(2, Math.max(0.5, sxState.zoom + Number(b.dataset.sxZ) * 0.25)); const z = $('#sx-zoom', el); if (z) z.textContent = `${Math.round(sxState.zoom * 100)} %`; if (x) chargerPapierSx(dossier, x, $('#sx-papier', zone)); }; });
    on('#sx-tourner', () => { sxState.rot = (sxState.rot + 90) % 360; const im = $('#sx-papier img', zone); if (im) im.style.transform = `rotate(${sxState.rot}deg)`; });
    on('#sx-grand', () => { if (x) enGrandSx(dossier, x); });
    on('#sx-conf-tout', async () => {
      const conf = P.liste.filter(y => y.sx.k === 'confiance');
      try { for (const y of conf) await classerSx(dossier, y, 'verifiee'); toast(`${pl(conf.length, 'pièce marquée vérifiée', 'pièces marquées vérifiées')}.`); } catch (err) { toast(plainError(err), 'error'); }
      await apresSx(root, dossier, conf[conf.length - 1] || { k: '' });
    });
    on('#sx-lire-g', () => { const P2 = piecesSx(dossier), dc = (saisieState.piece || {}).depuisClasseur, y = dc && P2.liste.find(z => (z.p && dc.message === z.p.id) || (z.doc && dc.doc === z.doc.id)); if (y) fenLireCl(dossier, y, () => { if (remplirGrilleSx(dossier)) toast('Ce que l\'IA a lu est dans la grille : vérifie-le sur la pièce.'); drawLivres(root, dossier); }); });
    on('#sx-lu-remplir', () => { if (remplirGrilleSx(dossier)) drawLivres(root, dossier); });
    on('#sx-km-prendre', () => { if (x) enLignesSx(root, dossier, x); });
    // (S9) La ligne en cours du journal du mois : chaque frappe met la proposition à jour ; Entrée enregistre.
    const jm = $('#sx-jm', el);
    if (jm) {
      const majJm = () => {
        const pr = propositionJmSx(moisSx()), z = $('#sx-jm', el); if (!z) return;
        const html = journalMoisSx(dossier, sxState.dernier || P);
        const tmp = document.createElement('div'); tmp.innerHTML = html;
        ['#sx-jm-prop', '#sx-jm-c40'].forEach(id => { const a = $(id, z), b = $(id, tmp); if (a && b) a.innerHTML = b.innerHTML; });
        const L = jmSx(), r = $('#sx-jm-refus', z); if (r) { r.hidden = !pr.refus || !(L.four || L.ttc || sxState.jmTente); r.textContent = pr.refus; }
        const cell = $('#sx-jm-lignes', z);
        if (pr.nouveau && !cell) { const td = $('#sx-jm-ttc', z).closest('tr').lastElementChild; td.innerHTML = '<button type="button" class="btn btn-sm" id="sx-jm-lignes">Ouvrir en lignes</button>'; $('#sx-jm-lignes', z).onclick = () => jmEnLignesSx(root, dossier); }
        else if (!pr.nouveau && cell) cell.remove();
      };
      // (1.390.396) Les cases écrivent dans LEUR ligne, jamais dans la suivante. Une ligne enregistrée s'efface avec ses cases,
      // et le total quitté à ce moment-là se met en forme (« 107 » → « 107,000 ») : il s'écrivait dans la ligne neuve, sous une
      // case vide à l'écran, et Entrée tapée avant le total enregistrait l'achat suivant au montant du précédent.
      const ligneJm = jmSx();
      // (revue du 23/12) « lev » puis Tab (ou Entrée) écrit « Levures du Sahel » : Tab gardait « lev », la page n'y trouvait
      // aucune pièce d'avant, et la facture suivante tombait dans la grille du dessous.
      const cFour = $('#sx-jm-four', jm);
      const poserFour = () => { const n = completerFournisseurSx(cFour.value.trim()); if (n !== cFour.value.trim()) { cFour.value = n; ligneJm.four = n; } };
      if (cFour) cFour.addEventListener('change', () => { poserFour(); majJm(); });
      [['#sx-jm-jour', 'jour'], ['#sx-jm-piece', 'piece'], ['#sx-jm-four', 'four'], ['#sx-jm-ttc', 'ttc']].forEach(([id, k]) => {
        const c = $(id, jm); if (!c) return;
        c.addEventListener('input', () => { ligneJm[k] = c.value; if (!c.isConnected) return; c.removeAttribute('aria-invalid'); majJm(); signalerSaisies(); });
        c.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); poserFour(); enregistrerJmSx(root, dossier); } });
      });
      on('#sx-jm-lignes', () => jmEnLignesSx(root, dossier));
      on('#sx-jm-main', () => { sxState.grille = true; drawLivres(root, dossier); const c = $('#sa-date'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); } });
      const jmM = $('#sx-jm-mois'); if (jmM) jmM.onchange = () => { livresState.mode = 'mois'; livresState.mois = jmM.value; livresState.page = 1; drawLivres(root, dossier); };
    }
    if (!x) return;
    // La fiche à saisir : chaque frappe change la fiche et l'écriture montrée, sans redessiner le champ sous le curseur.
    const f = (x.sx.k === 'saisir' || x.sx.k === 'devise') ? ficheSx(x) : null;
    const majEcriture = () => {
      const t = $('#sx-ec-l', zone); if (t) t.innerHTML = lignesEcritureSx(f, !f.devise && !f.avoir && f.paye ? ligneBanqueSx(ecritureSx(f).ttc, f.date) : null);
      const cv = $('#sx-cv', zone); if (cv) { const v = contreValeurSx(f); cv.textContent = v ? `${dtSx(v)} DT` : '—'; }
      const md = $('#sx-mdev-v', zone); if (md) md.textContent = montantDevSx(f);
      const r = $('#sx-refus', zone); if (r) { const E = ecritureSx(f); r.hidden = !E.refus; r.textContent = E.refus ? E.refus[1] : ''; }
      majPiedSx(dossier, zone, f);
    };
    if (f) {
      const champ = (id, k, lire) => { const c = $(id, zone); if (c) c.addEventListener('input', () => { f[k] = lire ? lire(c.value) : c.value; c.classList.remove('sx-ko'); c.removeAttribute('aria-invalid'); if (k === 'piece') numeroSuitSx(f); if (k === 'four' || k === 'ttc' || k === 'date' || k === 'timbre' || k === 'piece') { f[`${k}Src`] = ''; const lu = c.closest('.sx-fi-r') && c.closest('.sx-fi-r').querySelector('.sx-src'); if (lu) { lu.textContent = ''; lu.className = 'sx-src'; } } majEcriture(); }); };
      champ('#sx-four', 'four'); champ('#sx-ttc', 'ttc'); champ('#sx-timbre', 'timbre'); champ('#sx-mdev', 'montantDev'); champ('#sx-taux', 'taux'); champ('#sx-tva-autre', 'tvaAutre'); champ('#sx-piece', 'piece');
      const dt = $('#sx-date', zone);
      // (1.342.0) La date tapée n'est plus celle d'arrivée : l'avertissement « mets celle de la pièce » se tait, il restait là.
      if (dt) dt.addEventListener('input', () => { const iso = K.dateTapee(dt.value.trim(), livresState.annee); f.date = iso || ''; f.dateSrc = ''; dt.classList.remove('sx-ko'); const src = dt.closest('.sx-fi-r') && dt.closest('.sx-fi-r').querySelector('.sx-src'); if (src) { src.className = 'sx-src'; src.textContent = ''; } majEcriture(); });
      // Un fournisseur choisi : ses habitudes remplissent ce qui est encore vide (jamais ce qu'on a tapé).
      const four = $('#sx-four', zone);
      // (1.215.0) Quitter le champ pour cliquer un bouton de la fiche (« Lire la pièce ») redessinait la fiche entre l'appui
      // et le relâché : le bouton remplacé, le clic se perdait. Le redessin attend la fin du clic.
      // (1.221.0, l'épreuve d'un mois) « Minoterie » puis Entrée gardait le mot tapé, un « nouveau fournisseur » à côté de
      // Minoterie du Cap Bon (la liste du navigateur ne se choisit qu'avec ↓) : le seul fournisseur connu qui commence par
      // ce qu'on a tapé, ou qui le contient, est celui qu'on voulait.
      if (four) four.addEventListener('change', () => {
        const n = completerFournisseurSx(f.four);
        if (n !== f.four) { f.four = n; four.value = n; }
      });
      if (four) four.addEventListener('change', () => { const h = habitudesSx(f.four); if (h.n) { if (!f.compte) { f.compte = h.compte; f.compteSrc = 'hab'; } if (f.tva === '' && h.taux !== 'mixte') { f.tva = h.taux; f.tvaSrc = 'hab'; } } f.c40 = (h.n && h.c40) || '401';
        // (1.221.0) La date n'est que celle d'arrivée (« mets celle de la pièce ») : le curseur y va avant le total.
        const go = () => redessinerSx(dossier, true, f.dateSrc === 'arrivee' ? '#sx-date' : '#sx-ttc');
        const vise = zone.querySelector('button:hover');
        if (vise) { let fait = false; const une = () => { if (!fait) { fait = true; go(); } }; vise.addEventListener('click', () => setTimeout(une, 0), { once: true }); setTimeout(une, 800); } else go(); });
      // (1.342.0) Choisir la TVA au clavier, c'est taper ses premières lettres : la première suffisait à la choisir, la fiche
      // se redessinait et le reste du mot partait ailleurs (« Sans » donnait le compte « ans », puis « Autre taux… »). Pendant
      // le choix, seule l'écriture suit ; la fiche se redessine quand on quitte la liste, le curseur là où il est allé (et
      // jamais sous un bouton qu'on presse, 1.215.0). « Autre taux… » ouvre son champ tout de suite, comme avant.
      brancherTvasSx(dossier, zone, f, majEcriture);
      const tv = $('#sx-tva', zone);
      if (tv) {
        let aRedessiner = false;
        tv.onchange = () => { f.tva = tv.value; f.tvaSrc = ''; if (f.tva === 'autre') { redessinerSx(dossier, true, '#sx-tva-autre'); return; } if (f.tva === 'lignes') { f.tvas = lignesDeTauxSx(f, habitudesSx(f.four)); redessinerSx(dossier, true, '[data-sx-tm="0"]'); return; } aRedessiner = true; majEcriture(); };
        tv.addEventListener('blur', () => {
          if (!aRedessiner) return;
          aRedessiner = false;
          setTimeout(() => {
            if (zone.querySelector('button:hover')) return;
            const ici = document.activeElement && zone.contains(document.activeElement) && document.activeElement.id ? `#${document.activeElement.id}` : '';
            redessinerSx(dossier, true, ici);
            // (1.375.0) On tape peut-être DÉJÀ dans ce champ (Tab puis « 6241 » d'un trait) : le curseur va au bout de ce qui
            // est tapé, sans le sélectionner, sinon le chiffre suivant remplaçait les premiers (« 6241 » donnait « 41 »).
            const c = ici && $(ici, zone);
            if (c && c.tagName === 'INPUT' && c.value) { try { c.setSelectionRange(c.value.length, c.value.length); } catch (_) { /* un champ sans curseur */ } }
          }, 0);
        });
      }
      const cp = $('#sx-compte', zone);
      if (cp) {
        cp.addEventListener('input', () => { f.compte = cp.value.trim(); f.compteSrc = ''; const n = $('#sx-compte-nom', zone); if (n) n.textContent = (((livresState.livre || {}).plan || []).find(y => y.compte === f.compte) || {}).libelle || KC.libelleDuPlan(f.compte) || ''; majEcriture(); });
        suggererCompte(cp, () => ((livresState.livre || {}).plan || []), c => { f.compte = c.compte; f.compteSrc = ''; const n = $('#sx-compte-nom', zone); if (n) n.textContent = c.libelle || ''; majEcriture(); }, () => f.four);
      }
      const py = $('#sx-paye', zone); if (py) py.onchange = () => { f.paye = py.checked; majEcriture(); };
      const es = $('#sx-especes', zone); if (es) es.onchange = () => { f.especes = es.checked; majEcriture(); };
      on('#sx-ok', () => enregistrerSx(root, dossier, x, false));
      on('#sx-ok-valider', () => enregistrerSx(root, dossier, x, true));
      on('#sx-lignes', () => enLignesSx(root, dossier, x));
      on('#sx-douane', () => fenDemanderCl(dossier, { titre: `La déclaration en douane · ${f.four}`, piece: `la déclaration en douane de la facture ${f.four}${f.numero ? ` ${f.numero}` : ''} (${f.montantDev} ${f.devise}), avec la TVA et les droits payés`, mois: x.mois }, { hors: true }));
      on('#sx-autre', () => menuAutreSx(root, dossier, x, $('#sx-autre', zone)));
      // (1.211.0) « Lire la pièce » : la même lecture que le classeur (avec l'accord du client) ; lue, la fiche repart de ce
      // que la pièce dit, tant que rien n'y a été tapé.
      // (1.215.0) Ce que l'IA a lu remplace la fiche, même touchée : on l'a demandé (avant, une fiche touchée gardait ses
      // champs, et la lecture ne se voyait nulle part).
      on('#sx-lire', () => fenLireCl(dossier, x, () => { sxState.fiches.delete(x.k); redessinerSx(dossier, true); }));
      $$('input, select', zone).forEach(c => c.addEventListener('input', () => { f.touchee = true; signalerSaisies(); }));
    }
    on('#sx-joindre', async () => {
      try {
        await joindreSx(dossier, x, x.sx.e.id);
        const tvaJ = tvaSx(x.sx.e), reste = Math.max(0, P.liste.length - 1);
        toastUndo(`${x.photo ? 'La photo' : 'La pièce'} est jointe à ${x.sx.e.piece || 'son achat'}${tvaJ ? ` · ${dtSx(tvaJ)} DT de TVA justifiée` : ' : l\'achat a son justificatif'} · ${reste ? pl(reste, 'pièce attend', 'pièces attendent') : 'plus aucune pièce n\'attend'}.`, async () => { try { await declasserSx(dossier, x); await apresSx(root, dossier, { k: '' }); } catch (err) { toast(plainError(err), 'error'); } });
        await apresSx(root, dossier, x, { docs: !!x.doc });
      } catch (err) { toast(plainError(err), 'error'); }
    });
    on('#sx-pas-meme', () => { sxState.saisir.add(x.k); redessinerSx(dossier, true, '#sx-four'); });
    on('#sx-pas-double', () => { sxState.saisir.add(x.k); x.etat = ['ambre', 'à saisir', 'traiter']; redessinerSx(dossier, true, '#sx-four'); });
    on('#sx-double', async () => {
      try {
        const jum = ((sxState.dernier || {}).items || []).find(y => y.k === x.jumelle);
        if (jum) await api.classeur.doubler(dossier.id, x.p ? 'message' : 'document', x.p ? x.p.id : x.doc.id, jum.p ? 'message' : 'document', jum.p ? jum.p.id : jum.doc.id);
        else await classerSx(dossier, x, 'double');
        toastUndo(`${fichierSx(x).nom} : marquée en double, hors du compte.`, async () => { try { await declasserSx(dossier, x); await apresSx(root, dossier, { k: '' }); } catch (err) { toast(plainError(err), 'error'); } });
        await apresSx(root, dossier, x, { docs: !!x.doc });
      } catch (err) { toast(plainError(err), 'error'); }
    });
    on('#sx-verifiee', async () => {
      try {
        await classerSx(dossier, x, 'verifiee');
        toastUndo(`${courtSx(x)} : marquée vérifiée.`, async () => { try { await declasserSx(dossier, x); await apresSx(root, dossier, { k: '' }); } catch (err) { toast(plainError(err), 'error'); } });
        await apresSx(root, dossier, x, { docs: !!x.doc });
      } catch (err) { toast(plainError(err), 'error'); }
    });
    on('#sx-deplacer', () => deplacerSx(root, dossier, x));
    on('#sx-corriger', () => corrigerSx(dossier, x));
    on('#sx-certif', () => certificatSx(dossier, x));
    on('#sx-relancer', () => { if (x.p) redemanderPiece(x.p, dossier, async note => { try { await api.pieces.classer(dossier.id, x.p.id, false); await api.pieces.classer(dossier.id, x.p.id, true, 'illisible', note); } catch { /* déjà classée : la relance est partie */ } toast(`Relance envoyée ${aQui(prenomCl(dossier.contact) || 'le client')}.`); await apresSx(root, dossier, x); }); });
    on('#sx-lisible', async () => { try { await declasserSx(dossier, x); sxState.saisir.add(x.k); await apresSx(root, dossier, { k: '' }); sxState.sel = x.k; redessinerSx(dossier, true, '#sx-four'); } catch (err) { toast(plainError(err), 'error'); } });
    on('#sx-demander-date', () => {
      const e = x.sx.e, qui = prenomCl(dossier.contact);
      fenDemanderCl(dossier, { titre: `La date de ${e.piece || 'son achat'} · ${nomTiersSx(e)}`, piece: `la bonne date de ${e.piece || 'votre achat'} (${nomTiersSx(e)})`, mois: x.mois,
        texte: `Bonjour${qui ? ` ${qui}` : ''}, votre achat ${e.piece || ''} (${nomTiersSx(e)}, ${dtSx(ttcSx(e))} DT) est daté du ${jjmm(e.date)}, mais la facture est du ${jjmm(x.lu.date)}. Pouvez-vous corriger sa date dans SkanFact ? Sa TVA compte au mois de la facture.` }, { hors: true, apres: async () => { await apresSx(root, dossier, x); } });
    });
    on('#sx-demander', () => fenDemanderCl(dossier, { titre: `${courtSx(x)} · ${x.sx.e.piece || ''}`, texte: `Bonjour${prenomCl(dossier.contact) ? ` ${prenomCl(dossier.contact)}` : ''}, sur votre achat ${x.sx.e.piece || ''} (${nomTiersSx(x.sx.e)}, ${dtSx(ttcSx(x.sx.e))} DT), j'ai une question : `, mois: x.mois }, { hors: true }));
    on('#sx-conf-oui', () => confianceSxPoser(root, dossier, nomTiersSx(x.sx.e), true));
    on('#sx-conf-non', () => confianceSxPoser(root, dossier, nomTiersSx(x.sx.e), false));
  }
  // « Autre chose… » : ce qu'une pièce peut être d'autre qu'un achat à saisir.
  function menuAutreSx(root, dossier, x, ancre) {
    $$('.sx-menu').forEach(m => m.remove());
    const m = document.createElement('div');
    m.className = 'row-menu sx-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = `<button type="button" role="menuitem" data-sx-r="rien"><b>Rien à saisir</b><span>Un contrat, une attestation : gardée dans le dossier, à sa date</span></button>
      <button type="button" role="menuitem" data-sx-r="saisie"><b>Déjà saisie</b><span>Elle est déjà dans ses livres : classée sans rien ajouter</span></button>
      <button type="button" role="menuitem" data-sx-r="double"><b>En double</b><span>La même pièce est déjà arrivée</span></button>`;
    document.body.append(m);
    const r = ancre.getBoundingClientRect();
    m.style.position = 'fixed'; m.style.left = `${Math.max(8, Math.min(window.innerWidth - 330, r.left))}px`; m.style.top = `${r.bottom + 4}px`; m.style.zIndex = '60';
    // (1.390.431) Échap (et « Retour » au téléphone) le ferme, comme tout autre menu : il restait par-dessus la page suivante.
    const fermer = () => { m.remove(); document.removeEventListener('mousedown', dehors, true); document.removeEventListener('keydown', echap, true); };
    const dehors = e => { if (!m.contains(e.target)) fermer(); };
    const echap = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); } };
    document.addEventListener('keydown', echap, true);
    setTimeout(() => document.addEventListener('mousedown', dehors, true), 0);
    $$('[data-sx-r]', m).forEach(b => { b.onclick = async () => {
      fermer();
      try {
        await classerSx(dossier, x, b.dataset.sxR);
        toastUndo(`${fichierSx(x).nom} : ${b.querySelector('b').textContent.toLowerCase()}.`, async () => { try { await declasserSx(dossier, x); await apresSx(root, dossier, { k: '' }); } catch (err) { toast(plainError(err), 'error'); } });
        await apresSx(root, dossier, x, { docs: !!x.doc });
      } catch (err) { toast(plainError(err), 'error'); }
    }; });
  }
  // Le clavier de la fiche : Entrée enregistre (ou joint, ou vérifie), Alt+→ passe, Alt+← revient, Alt+L ouvre en lignes.
  function clavierSx(e) {
    if (!/\/comptabilite\/saisie/.test(location.hash) || sxState.mode === 'km' || $('#modal-root').children.length || !$('#sx-fiche')) return;
    if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const b = $(e.key === 'ArrowRight' ? '#sx-suiv' : '#sx-prec'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
    if (e.altKey && (e.key === 'l' || e.key === 'L')) { const b = $('#sx-lignes'); if (b) { e.preventDefault(); b.click(); } return; }
    // (1.211.0) C : corriger, hors d'un champ où l'on tape.
    if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) { const b = $('#sx-corriger'); if (b) { e.preventDefault(); b.click(); } return; }
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'TEXTAREA' || $('.sugg-pop'))) return;
    if (t && t !== document.body && !t.closest('#sx-fiche')) return;
    // (1.220.0) Tout attend le client : Entrée mène à l'étape suivante, jamais à une deuxième relance.
    const b = $('#sx-vers-banque') || $('#sx-vers-declaration') || $('#sx-fiche .btn-primary:not([disabled])');
    if (b) { e.preventDefault(); b.click(); }
  }
  document.addEventListener('keydown', clavierSx);
  // Un geste qui mène au brouillard d'un mois attend-il encore d'y arriver ? Il a fini quand les pièces sont lues.
  function versBrouillardSx(dossier) {
    const v = saisieState.versBrouillard;
    if (!v || v.id !== dossier.id) return false;
    if (v.jusqua < Date.now() || piecesSx(dossier).pret) saisieState.versBrouillard = null;
    return v.jusqua >= Date.now();
  }
  // Redessiner la seule zone des pièces (la grille et ce qu'on y tape ne bougent pas) : à l'arrivée des pièces, ou d'un clic.
  function redessinerSx(dossier, force, focus) {
    const zone = $('#sx-zone');
    if (!zone || livresState.onglet !== 'saisie' || livresState.dossierId !== dossier.id || $('#modal-root').children.length) return;
    if (!force && zone.contains(document.activeElement) && document.activeElement !== document.body && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const P = piecesSx(dossier);
    const avant = sxState.mode;
    // Les pièces sont arrivées : la Saisie passe face à la première, si rien n'est commencé dans la grille.
    if (!sxState.mode && P.pret && P.liste.length && !pieceEnCours(saisieState.piece) && !(saisieState.piece && saisieState.piece.depuisClasseur)) sxState.mode = 'face';
    if (P.pret && avant !== sxState.mode) { drawLivres(document, dossier); return; }
    if (oublierPieceFaiteSx(dossier, P)) { const b = $('.sa-depuis'); if (pieceEnCours(saisieState.piece)) { if (b) b.remove(); } else { drawLivres(document, dossier); return; } }
    // (1.336.0) Ouverte avant que les pièces soient lues (depuis la conversation ou « Pièces reçues »), la grille n'avait
    // pas de place à côté, et la pièce n'y venait jamais. Sa place se pose à leur arrivée, sans redessiner la grille où
    // l'on tape déjà.
    const km = $('.sx-km');
    if (km && sxState.mode === 'km' && P.pret && P.liste.length && !km.hidden && !grilleCacheeSx(P) && !videCacheSx(P) && !$('#sx-km-d')) {
      km.classList.remove('seul');
      km.insertAdjacentHTML('beforeend', '<div class="sx-km-d" id="sx-km-d"></div>');
    }
    const html = zoneSx(dossier, P);
    const cle = `${sxState.mode}|${sxState.sel}|${html.length}|${html}`;
    if (!force && cle === sxState.dessin) return;
    sxState.dessin = cle;
    sxState.dernier = P;
    zone.innerHTML = html;
    // (1.211.0) La grille suit le mode, même dessinée pendant que les pièces se relisaient (elle restait visible sous la fiche).
    const grille = $('.sx-km'); if (grille) grille.hidden = !!(P.pret && P.liste.length && sxState.mode === 'face') || grilleCacheeSx(P);
    const cote = $('#sx-km-d'); if (cote) cote.innerHTML = cotePieceSx(dossier, P);
    if (versBrouillardSx(dossier)) { pageFocus = 'sa-brouillard'; focaliser(document); }
    brancherSx(document.getElementById('c-livres') || document, document, dossier);
    // (1.342.0) Le curseur amené sur un champ déjà rempli (la date d'arrivée « à remplacer par celle de la pièce ») le
    // SÉLECTIONNE : la frappe remplace (9.4.5). Il se posait au début, et « 24/09/2026 » donnait « 24/09/202631/10/2026 ».
    if (focus) { const c = $(focus, zone); if (c) { c.focus(); if (c.tagName === 'INPUT' && c.value && typeof c.select === 'function' && !/checkbox|radio/.test(c.type)) c.select(); } }
  }

  function vueSaisie(dossier) {
    const s = livresState;
    const r = reglagesSaisie();
    if (s.livre.exercice.clos) {
      return `<div class="warn-box"><b>L'exercice ${esc(s.annee)} est clos.</b> On n'y saisit plus. Rouvre-le si tu dois vraiment y toucher : la réouverture demande un motif, et c'est elle qui expliquera plus tard pourquoi un chiffre a changé.
        <div class="ctrl-geste"><button type="button" class="btn" id="sa-rouvrir">Voir l'exercice ${esc(s.annee)}</button></div></div>`;
    }
    if (!saisieState.piece || saisieState.dossierId !== dossier.id) {
      // Une pièce commencée pour un AUTRE client se gare, elle ne s'écrase pas (U-09) : on la
      // retrouve telle quelle en revenant sur son dossier.
      if (saisieState.dossierId && saisieState.dossierId !== dossier.id && pieceEnCours(saisieState.piece)) {
        saisieState.enAttente[saisieState.dossierId] = saisieState.piece;
      }
      const garee = saisieState.enAttente[dossier.id];
      delete saisieState.enAttente[dossier.id];
      saisieState.dossierId = dossier.id;
      saisieState.piece = garee || null;
    }
    if (!saisieState.piece) {
      const j = r.journalParDefaut || dossier.dernierJournal || (s.livre.journaux[0] || {}).code || '';
      // La date est PROPOSÉE : aujourd'hui si l'on est dans l'exercice ouvert, sinon son dernier
      // jour. La grille s'ouvrait vide, et le refus annonçait « La date manque » sur un écran où
      // l'invite grise « 04/03/2026 » se lit comme une valeur — on cherchait ce qui n'allait pas.
      // Elle reste modifiable, et les pièces suivantes reprennent celle de la précédente.
      saisieState.piece = pieceVide(j, dateProposee(s.annee));
    }
    // (1.358.2, bout en bout 20) Une pièce VIERGE reprend la date de la précédente (la saisie au kilomètre) — mais pas
    // d'un exercice à l'autre : passée à 2026 après une pièce de décembre, la grille proposait « 31/12/2025 », une date
    // que le livre de 2026 refuse. Elle se repropose dans l'exercice regardé ; une pièce COMMENCÉE garde ce qu'on a tapé.
    if (!pieceEnCours(saisieState.piece) && saisieState.piece.date && String(saisieState.piece.date).slice(0, 4) !== String(s.annee)) {
      saisieState.piece.date = dateProposee(s.annee);
      // (1.390.481) En janvier, la pièce arrivée le 4 se saisit dans l'exercice qui finit : sa date n'est plus celle de son arrivée, la phrase non plus.
      const dA = saisieState.piece.depuisClasseur; if (dA && (dA.dateArrivee || dA.dateLue)) Object.assign(dA, { dateArrivee: false, dateLue: false, dateBornee: true });
    }
    let p = saisieState.piece;
    if (p.journalDe) {
      const re = { achats: /^(AC|HA)|achat/i, banque: /^(BQ|BAN)|banque/i, ventes: /^(VT|VE)|vente/i }[p.journalDe];
      const j = re && s.livre.journaux.find(x => re.test(`${x.code} ${x.libelle || ''}`));
      p.journal = j ? j.code : (r.journalParDefaut || dossier.dernierJournal || (s.livre.journaux[0] || {}).code || '');
      delete p.journalDe;
    }
    if (oublierPieceFaiteSx(dossier)) p = saisieState.piece;
    const brouillards = (s.livre.ecritures || []).filter(e => e.statut === 'brouillard')
      .slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const guides = K.guidesDuDossier(S, dossier);
    // Le brouillard d'un gros dossier comptait 3 532 pièces sous la grille : 153 000 px et deux
    // secondes à chaque redessin de la saisie (10.14.0, saturation). On pagine les PIÈCES (9.4.5) ;
    // les lots proposés, eux, portent sur tout le brouillard — c'est lui qu'ils valident.
    // (1.212.0, S8) Sur un mois de la frise, le brouillard montre CE mois (la maquette) ; « Tout le brouillard » le reste.
    const mBl = livresState.mode === 'mois' && livresState.mois && !sxState.blTout ? livresState.mois : '';
    const brVus = mBl ? brouillards.filter(e => String(e.date || '').slice(0, 7) === mBl) : brouillards;
    const pagerBrouillard = pagerBar(brVus.length, s, 'pièce');
    // (23/12/2026, CAB-24) Le tri d'un titre porte sur tout ce que la liste annonce, puis elle se coupe en pages. Un autre
    // dossier repart de l'ordre des dates.
    const triBl = (sxState.dossier === dossier.id && sxState.triBl) || TRI_BL, colsB = colsBl(dossier);
    const brouillardsPage = paginate(trierPar(brVus, triBl, colsB), s);
    // (1.210.0) Les pièces du mois, face à leur fiche : la grille reste dessous, cachée, pour « Au kilomètre » et « En lignes ».
    if (sxState.dossier !== dossier.id) { Object.assign(sxState, { ...ligneJmDe(dossier.id), dossier: dossier.id, sel: '', mode: '', zoom: 1, rot: 0, dessin: '', triBl: null }); sxState.fiches.clear(); sxState.saisir.clear(); }
    // (revue du 23/12) « Créer, Écriture » : la grille, comme « Une écriture » de cette page, le curseur dans « Pièce ». Demandée
    // d'une autre page, elle s'ouvre au premier dessin d'ici ; les pièces du client, lues après, ne prennent plus sa place.
    const vg = saisieState.versGrille && saisieState.versGrille.id === dossier.id ? saisieState.versGrille : null;
    if (vg) {
      if (vg.jusqua > Date.now()) {
        // « Saisir novembre » : ses pièces d'abord s'il y en a, face à leur fiche ; sinon la grille, datée de novembre, au
        // lieu de la carte du mois vide.
        if (vg.mois) { sxState.mainVide = vg.mois; if (!pieceEnCours(p) && !p.depuisClasseur) p.date = dateDuMoisSx(vg.mois); } else montrerLaGrille();
        saisieState.focusApres = { champ: '#sa-piece', jusqua: Date.now() + 2000 };
      }
      saisieState.versGrille = null;
    }
    // « Voir les 10 au brouillard » : la page descend à ses écritures, encore une fois quand les pièces du client sont lues
    // (elles prennent leur place au-dessus, et repoussaient le brouillard sous le bas de l'écran).
    if (versBrouillardSx(dossier)) pageFocus = 'sa-brouillard';
    const P = piecesSx(dossier);
    sxState.dernier = P;
    const faceVoulue = !!(sxState.modeVoulu && sxState.modeVoulu.mode === 'face' && sxState.modeVoulu.piece === p);
    if ((pieceEnCours(p) || p.depuisClasseur) && !faceVoulue) sxState.mode = 'km';
    else if (!sxState.mode && P.pret && P.liste.length) sxState.mode = 'face';
    const face = P.pret && P.liste.length > 0 && sxState.mode === 'face';
    const videSx = videCacheSx(P);
    const cache = face || grilleCacheeSx(P) || videSx;
    const cote = P.pret && P.liste.length > 0 && !cache;
    const zoneHtml = zoneSx(dossier, P);
    sxState.dessin = `${sxState.mode}|${sxState.sel}|${zoneHtml.length}|${zoneHtml}`;
    const mSx = moisSx();
    const brMois = mSx ? brouillards.filter(e => String(e.date || '').slice(0, 7) === mSx) : brouillards;
    // Le compteur du bouton compte ce que la fenêtre validera : sans l'achat dont la date est demandée au client (1.220.0).
    const aValiderMois = mSx ? brMois.filter(e => String(e.date || '') <= K.today() && !e.attente && !(achatSx(e) && dateDemandeeSx(dossier, e))) : [];
    // Les lots proposés : ceux qui EXISTENT dans le brouillard, pièces du jour et déjà au serveur (le mois choisi a son bouton).
    const lotsBl = lotsDuBrouillard(brouillards.filter(e => String(e.date || '') <= K.today() && !e.attente)).filter(l => !(l.type === 'mois' && l.cle === mSx && aValiderMois.length));
    const abosActifs = (Array.isArray(dossier.abonnements) ? dossier.abonnements : []).filter(a => a.actif).length;

    // (1.174.2) Une saisie ouverte depuis le classeur dit de quelle pièce elle vient : enregistrée, la pièce s'y joint.
    const dc = p.depuisClasseur;
    return `<div class="sx" id="sx-zone">${zoneHtml}</div><div class="sx-km${cote ? '' : ' seul'}"${cache ? ' hidden' : ''}><div class="sx-km-g" data-arrondi-hote>${dc ? `<div class="sa-depuis" role="note"><span><b>Saisie de « ${esc(dc.nom)} »</b> · ${esc(dc.ou)} : enregistrée, l'écriture la prend pour justificatif${dc.retour ? ', et elle sort des pièces à classer' : ', et le classeur la compte saisie'}.${dc.dateArrivee ? ' La date proposée est celle de son arrivée : mets celle de la facture.' : dc.dateLue ? ' La date proposée est celle que SkanFact a lue sur la facture.' : dc.dateBornee ? ` La date proposée est dans l'exercice ${esc(String(s.annee))} : mets celle de la facture.` : ''}</span><a class="btn btn-sm btn-ghost" href="${dc.retour ? esc(dc.retour) : `#/dossier/${encodeURIComponent(dossier.id)}/classeur`}">${dc.retour ? esc(dc.retourTexte || 'Retour aux pièces reçues') : 'Retour au classeur'}</a></div>` : ''}<div class="sa-tete" id="sa-tete">
        <label class="field sa-j"><span class="fl">Journal ${info('sa.journal')}</span>
          <select id="sa-journal">${s.livre.journaux.map(j => `<option value="${esc(j.code)}" ${p.journal === j.code ? 'selected' : ''}>${esc(j.code)} — ${esc(j.libelle)}</option>`).join('')}</select></label>
        <label class="field sa-d"><span class="fl">Date ${info('sa.date')}</span>
          ${/* Le champ montre le jour en FRANÇAIS, la pièce garde l'ISO. L'écran affichait
                « 2026-09-17 » sous une invite qui annonce « 04/03/2026 » : le format interne
                fuyait dans l'écran où un comptable tunisien lit une date. La saisie reste
                tolérante — `dateTapee` accepte 4, 4/3, 04/03/2026 et l'ISO. */''}
          <input id="sa-date" autocomplete="off" placeholder="${r.dateComplete ? '04/03/2026' : '4'}" value="${esc(dateAffichee(p.date, r))}"></label>
        <label class="field sa-p"><span class="fl">Pièce ${info('sa.piece')}</span>
          <input id="sa-piece" autocomplete="off" value="${esc(p.piece)}"></label>
        <label class="field sa-grow"><span class="fl">Libellé ${info('sa.libelle')}</span>
          <input id="sa-libelle" autocomplete="off" value="${esc(p.libelle)}"></label>
        ${/* 10.12.0 (U-01) — « Joindre » vit au bout de la ligne des champs, et l'aide des touches
              sous la grille : chacune coûtait une rangée AU-DESSUS, entre l'en-tête de la pièce et
              ses lignes — sur un portable, c'était la grille qu'on ne voyait plus. */''}
        <button type="button" class="btn btn-sm sa-joindre" id="sa-joindre">${p.pieceJointe ? 'Justificatif joint ✓' : 'Joindre un justificatif…'}</button>
      </div>
      ${guides.length ? `<div class="sa-outils">
        <select id="sa-guide" aria-label="Partir d'un guide d'écritures"><option value="">Partir d'un guide…</option>${guides.map(g => `<option value="${esc(g.id)}">${esc(g.nom)}</option>`).join('')}</select>
          <input id="sa-guide-montant" class="sa-montant" inputmode="decimal" placeholder="Montant" aria-label="Montant du guide" autocomplete="off">
          <input id="sa-guide-montant2" class="sa-montant" inputmode="decimal" placeholder="2e montant" aria-label="Second montant du guide" autocomplete="off" hidden>
      </div>` : ''}
      ${/* 10.12.0 (U-26) — des largeurs FIXES : l'intitulé du compte apparaît pendant la frappe, et
            la grille se recalculait à chaque caractère — les colonnes sautaient sous le curseur. */''}
      <div class="scroll-x"><table class="list compact sa-grille"><colgroup>
        <col class="sa-c-compte"><col class="sa-c-nom"><col class="sa-c-lib"><col class="sa-c-mt"><col class="sa-c-mt"><col class="sa-c-sup">
      </colgroup><thead><tr>
        <th class="nw">Compte</th><th>Intitulé</th><th>Libellé</th>
        <th class="r nw">Débit</th><th class="r nw">Crédit</th><th></th></tr></thead>
        <tbody id="sa-lignes">${lignesSaisieHtml()}</tbody>
        <tfoot><tr>
          <td colspan="3" class="sa-tl">Total de la pièce</td>
          <td class="r nw" id="sa-td">0,000</td><td class="r nw" id="sa-tc">0,000</td><td></td></tr>
          <tr id="sa-ecart-l"><td colspan="3" class="sa-tl">Écart</td>
          <td class="r nw" id="sa-te" colspan="2">0,000</td><td></td></tr></tfoot></table>${(noms => ['40', '41'].map(c => `<datalist id="sa-tiers-${c}">${noms.filter(t => t.compte.startsWith(c)).map(t => `<option value="${esc(t.nom)}">`).join('')}</datalist>`).join(''))(tiersDuLivreSa())}</div>
      <div class="sa-ajout"><button type="button" class="btn btn-sm btn-ghost" id="sa-ajouter">+ Ajouter une ligne</button></div>
      <div class="sa-pied">
        <div>
          <div id="sa-solde"></div>
          <div class="bandeau ambre sa-decl" id="sa-decl" role="note" hidden></div>
          <div class="bandeau ambre sa-decl" id="sa-double" role="note" hidden></div>
          ${/* Le motif du refus se lit AVANT le bouton, jamais dessous : un avertissement sous le
                geste arrive après la décision (règle 9.4.2). */''}
          <div class="sa-refus" id="sa-refus" hidden></div>
          <div class="bandeau ambre sa-decl" id="sa-arrondi" data-note-arrondi role="note" hidden></div>
        </div>
        <div class="sa-actions">
          <button type="button" class="btn btn-sm" id="sa-vider">Vider</button>
          ${/* (1.388.62, issue 24, CAB2-4) Un rôle qui ne valide pas ne se voit pas proposer de valider : le refus se disait
                après le clic. Le brouillard devient le geste principal, et la phrase nomme qui valide. */''}${peutValiderCl(dossier)
            ? `<button type="button" class="btn" id="sa-ok">Enregistrer en brouillard</button>
          <button type="button" class="btn btn-primary" id="sa-okvalider">Enregistrer et valider</button>`
            : `<span class="fd-qui" id="sa-qui-valide">${esc(cap(reviseurCl(dossier)))} valide le brouillard</span><button type="button" class="btn btn-primary" id="sa-ok">Enregistrer en brouillard</button>`}
        </div>
      </div>
      ${/* Les touches : sous la grille, là où les doigts les cherchent pendant qu'ils tapent — et
            repliables, le choix retenu. Un comptable qui les connaît n'a pas à les relire à chaque
            pièce ; un débutant les trouve à l'endroit du geste. */''}
      <details class="sa-touches" id="sa-touches"${prefs.get('saTouches', true) === false ? '' : ' open'}><summary>Les touches de la grille</summary>${aideTouches(peutValiderCl(dossier))}</details>
      </div>${cote ? `<div class="sx-km-d" id="sx-km-d">${cotePieceSx(dossier, P)}</div>` : ''}</div>
      <div class="sx-bl-z"${videSx && !brMois.length ? ' hidden' : ''}><div class="sx-bl-t"><h2 id="sa-brouillard">Le brouillard${mBl ? ` ${esc(deMois(mBl))}` : ''} ${info('sa.brouillard')}</h2><span class="mu" id="sx-bl-n">${brVus.length ? `${esc(pl(brVus.length, 'écriture'))}${mBl && brouillards.length > brVus.length ? ` · ${brouillards.length - brVus.length} d'autres mois` : ''} · ${brVus.length > 1 ? 'elles n\'entrent dans aucun chiffre tant qu\'elles ne sont pas validées' : 'elle n\'entre dans aucun chiffre tant qu\'elle n\'est pas validée'}` : mBl && brouillards.length ? `rien n'y attend ${esc(deMois(mBl))} · ${esc(pl(brouillards.length, 'écriture'))} d'autres mois` : 'rien n\'y attend'}</span>
        ${mSx && brouillards.length > brMois.length ? `<button type="button" class="cp-plus" id="sx-bl-tout">${sxState.blTout ? `Seulement ${esc(moisLong(mSx))}` : `Tout le brouillard (${brouillards.length})`}</button>` : ''}
        <span class="sx-bl-g"><button type="button" class="btn btn-sm" id="sx-abos" aria-expanded="${sxState.abosOuverts ? 'true' : 'false'}">Écritures qui reviennent <small class="sx-nb">${abosActifs}</small></button>${guides.length ? `<button type="button" class="btn btn-sm" id="sx-guides">Guides <small class="sx-nb">${guides.length}</small></button>` : ''}${r.validerParLot && aValiderMois.length ? (peutValiderCl(dossier) ? `<button type="button" class="btn btn-sm" data-lot-mois="${esc(mSx)}">Valider ${aValiderMois.length > 1 ? `les ${aValiderMois.length}` : 'celle'} ${esc(deMois(mSx))}</button>` : `<span class="fd-qui" id="sx-qui-lot">${esc(cap(reviseurCl(dossier)))} ${aValiderMois.length > 1 ? 'les valide' : 'la valide'}</span>`) : ''}</span></div>
      ${/* Les lots proposés sont ceux qui EXISTENT dans le brouillard (T-29) : « Valider tout le
            journal VT » quand le seul brouillard est en BQ ouvrait une fenêtre pour dire qu'il n'y
            avait rien à faire — un bouton vif qui ne peut rien valider de ce qui est affiché. Le
            compte est connu avant le clic, donc il est écrit dessus. (1.356.3) Le résumé replié
            comptait ses BOUTONS entre parenthèses : « (8) » sous « 13 écritures » se lisait comme un
            nombre d'écritures ; il dit « 8 choix ». */''}
      ${brouillards.length ? `${r.validerParLot && peutValiderCl(dossier) && lotsBl.length ? (lots => mSx || lotsBl.length > 3
          ? `<details class="sa-lot-plus" id="sa-lot-plus"><summary>${mSx ? 'Valider un autre lot' : 'Valider par lot'} <span class="mu">· ${pl((lots.match(/<button/g) || []).length, 'choix', 'choix')}, par journal ou par mois</span></summary><div class="sa-lot">${lots}<span class="muted small">Ce qui ne tombe pas juste n'est pas validé, et te sera nommé.</span></div></details>`
          : `<div class="sa-lot">${lots}<span class="muted small">Ce qui ne tombe pas juste n'est pas validé, et te sera nommé.</span></div>`)(`${(n => lotsBl.length > 2 && !lotsBl.some(l => l.n >= n) ? `<button type="button" class="btn btn-sm" data-lot-tout id="sa-lot-tout" title="Une année reprise d'un autre logiciel se valide d'un geste : la fenêtre liste ce qui part, et ce qui ne tombe pas juste reste au brouillard">Tout le brouillard (${n})</button>` : '')(brouillards.filter(e => String(e.date || '') <= K.today()).length)}${lotsBl.map(l => `<button type="button" class="btn btn-sm" data-lot-${l.type}="${esc(l.cle)}">${esc(K.libelleLot(l))}</button>`).join('')}`) : ''}
        ${(a => a.length === 1 ? `<p class="muted small" id="sa-attend">L'écriture ${esc(a[0].piece || '')} du journal ${esc(a[0].journal)} est datée du ${esc(fmtJour(a[0].date))} : elle se valide à partir de ce jour-là.</p>`
    : a.length ? `<p class="muted small" id="sa-attend">${a.length} pièces sont datées après aujourd'hui : chacune se valide à partir de sa date.</p>` : '')(brouillards.filter(e => String(e.date || '') > K.today()))}
        <div class="scroll-x"><table class="list compact sx-bl"><thead><tr>
          ${Object.keys(colsB).map(k => titreTri(k, triBl, colsB, { date: 'nw', piece: 'nw', par: 'nw c', montant: 'r nw' }[k])).join('')}<th></th></tr></thead>
        <tbody>${brouillardsPage.map(e => {
          const t = KC.soldeDeLignes(e.lignes);
          return `<tr data-br="${esc(e.id)}" class="br-ligne">
            <td class="nw">${esc(String(e.date || '').slice(0, 4) === String(livresState.annee) ? jjmm(e.date) : fmtJour(e.date))}</td><td>${esc(e.journal)}</td><td class="nw mono">${e.piece ? esc(e.piece) : '<span class="sx-sans-n" title="Sans numéro de pièce : la pièce qui la justifie ne se retrouvera pas">sans n°</span>'}</td>
            <td>${esc(e.libelle || '')}${e.pieceJointe ? ' <span title="Justificatif joint">📎</span>' : ''}${attenteBl(e) ? `<small class="sx-bl-att">au compte d'attente : ce que c'est reste à ${dossier.manual ? 'éclaircir' : `demander ${esc(aQui(prenomCl(dossier.contact) || 'le client'))}`}</small>` : ''}${
              /* (1.215.0, la maquette) Plus de colonne « État » qui dit « équilibrée » sur chaque ligne : seul ce qui ne va pas se dit, sous le libellé. */
              e.attente ? (e.refus ? `<small class="err-inline sa-refusee" title="${esc(e.refus)}">refusée : ${esc(e.refus)}</small>` : ' <span class="badge sa-attente">attend le réseau</span>')
              : t.equilibre ? '' : `<small class="err-inline sx-bl-ecart">écart ${esc(montant(t.ecart))}</small>`}</td>
            <td class="c">${(q => `<span class="sx-par" title="${esc(q)}${ancienSx(e.auteur) ? ' (a quitté le cabinet)' : ''}">${esc(q === 'le cabinet' ? initialesDe((S.cabinet && S.cabinet.name) || 'Cabinet') : q === 'reprise' ? 'AN' : initialesDe(q))}<span class="sr">${esc(q)}</span></span>`)(colsB.par.val(e))}</td>
            <td class="r nw">${esc(montant(t.debit))}</td>
            <td class="actions row-actions">${RowMenu.bouton('B:' + e.id, '⋯', 'sx-bl-plus').replace('<button ', `<button aria-label="Plus de gestes pour ${esc(e.piece || 'cette écriture')}" `)}</td></tr>`;
        }).join('')}</tbody></table></div>${pagerBrouillard}</div>`
        : `<div class="empty mini"><p>Rien en brouillard.</p><p class="muted small">Tout ce que tu saisis ici arrive en brouillard : rien ne prend de numéro tant que tu ne l'as pas validé.</p></div>`}

      ${/* Un abonnement est un modèle d'écriture récurrente : il appartient à la SAISIE (T-18). Posé
            hors des sous-onglets, il s'affichait sous la Balance, le Grand livre, la Banque et la
            Déclaration — un état vide secondaire qui repoussait chaque fois le contenu réel. */''}
      <div class="panel mt" id="c-abos"${sxState.abosOuverts ? '' : ' hidden'}><h2>Écritures qui reviennent ${info('sa.abonnements')}</h2><div id="d-abos"></div></div>`;
  }

  // (1.212.0) Une écriture qui passe par le compte d'attente (471) : ce qu'elle est reste à éclaircir.
  // (1.221.0) L'imputation qui SOLDE le 471 d'après la réponse du client (« Imputation : … », 1.180.0) n'y attend rien :
  // elle ne se décrit pas comme une écriture qui reste au compte d'attente.
  const attenteBl = e => !/^Imputation\b/.test(String(e.libelle || '')) && (e.lignes || []).some(l => litRoleCl(livresState.livre, 'attente')(l.compte) && (Number(l.debit) || Number(l.credit)));
  // Les colonnes du brouillard qui trient, et son ordre de départ : celui des dates. « Par » dit qui l'a saisie : le client, le
  // cabinet, la reprise.
  const TRI_BL = { cle: 'date', sens: 'asc' };
  const colsBl = dossier => ({
    date: { titre: 'Date', val: e => String(e.date || '') },
    journal: { titre: 'Journal', asc: true, val: e => e.journal },
    piece: { titre: 'Pièce', asc: true, val: e => e.piece },
    libelle: { titre: 'Libellé', asc: true, val: e => e.libelle },
    par: { titre: 'Par', par: 'personne qui l\'a saisie', asc: true, val: e => (e.source === 'skanfact' && !dossier.manual ? (prenomCl(dossier.contact) || 'le client') : e.source === 'an' ? 'reprise' : collabNomSx(e.auteur) || 'le cabinet') },
    montant: { titre: 'Montant', val: e => KC.soldeDeLignes(e.lignes).debit }
  });
  // Les périmètres qu'un lot peut valider, déduits du brouillard : par journal, puis par mois.
  function lotsDuBrouillard(brouillards) {
    const parJ = {}, parM = {};
    brouillards.forEach(e => {
      if (e.journal) parJ[e.journal] = (parJ[e.journal] || 0) + 1;
      const m = String(e.date || '').slice(0, 7);
      if (m) parM[m] = (parM[m] || 0) + 1;
    });
    const j = Object.keys(parJ).sort().map(k => ({ type: 'journal', cle: k, label: k, n: parJ[k] }));
    const m = Object.keys(parM).sort().map(k => ({ type: 'mois', cle: k, label: moisLabelCourt(k), n: parM[k] }));
    // Un seul journal ET un seul mois : les deux boutons valideraient la même chose.
    return j.length === 1 && m.length === 1 ? j : j.concat(m);
  }

  const TITRE_COMPTE_NEUF = 'Compte neuf pour ce dossier : il entrera au plan sous ce nom à l\'enregistrement.';
  // La case Intitulé d'une ligne, la même au dessin et pendant la frappe du compte.
  // 10.14.0 — un compte que le dossier n'a pas encore montre le nom qu'il PRENDRA (le plan de référence, comme
  // `assurerCompte`), en italique : on voit ce qu'on vient de taper avant de l'enregistrer.
  // (1.390.385, N30) Un compte de fournisseurs ou de clients demande LEQUEL : 401000 tapé dans la grille laissait l'écriture
  // sans nom, et la balance auxiliaire comme le lettrage ne savaient pas à qui elle était. Facultative ; les noms du livre
  // se proposent.
  function caseNomSa(l, i) {
    const n = String(l.compte || '').trim(), nom = ((((livresState.livre || {}).plan) || []).find(x => x.compte === n) || {}).libelle || '';
    const ref = !nom && n ? KC.libelleDuPlan(n) || '' : '', sorte = { 40: 'Fournisseur', 41: 'Client' }[n.slice(0, 2)];
    return { neuf: !!ref, html: !sorte ? esc(nom || ref) : `<input data-k="tiers" class="sa-tiers" list="sa-tiers-${n.slice(0, 2)}" aria-label="${sorte} — ligne ${i + 1}" title="${esc(nom || ref || sorte)}" autocomplete="off" value="${esc(l.tiers || '')}" placeholder="${sorte} : lequel ?">` };
  }
  function lignesSaisieHtml() {
    const p = saisieState.piece || pieceVide();
    // Chaque case porte son `aria-label` : le rapport entre une case et son en-tête de colonne est
    // évident à l'œil et invisible au clavier comme à la voix. Le numéro de ligne y est, sinon cinq
    // cases annoncent toutes « Compte » et on ne sait plus laquelle on remplit.
    const lab = (quoi, i) => `aria-label="${quoi} — ligne ${i + 1}"`;
    return (p.lignes || []).map((l, i) => [l, i, caseNomSa(l, i)]).map(([l, i, nom]) => `<tr data-i="${i}">
      <td><input data-k="compte" class="sa-compte" ${lab('Compte', i)} autocomplete="off" value="${esc(l.compte)}"></td>
      <td class="sa-nom muted small${nom.neuf ? ' sa-nom-neuf' : ''}" data-nom="${i}"${nom.neuf ? ` title="${esc(TITRE_COMPTE_NEUF)}"` : ''}>${nom.html}</td>
      <td><input data-k="libelle" ${lab('Libellé', i)} autocomplete="off" value="${esc(l.libelle)}" placeholder="${esc(p.libelle || '')}"></td>
      <td><input data-k="debit" class="r sa-montant${montantRefuse(l.debit) ? ' sa-ko' : ''}" ${lab('Débit', i)}${montantRefuse(l.debit) ? ' aria-invalid="true"' : ''} inputmode="decimal" autocomplete="off" value="${esc(l.debit)}"></td>
      <td><input data-k="credit" class="r sa-montant${montantRefuse(l.credit) ? ' sa-ko' : ''}" ${lab('Crédit', i)}${montantRefuse(l.credit) ? ' aria-invalid="true"' : ''} inputmode="decimal" autocomplete="off" value="${esc(l.credit)}"></td>
      <td class="sa-sup"><button type="button" class="btn btn-sm" data-sup="${i}" title="Retirer cette ligne" aria-label="Retirer cette ligne">✕</button></td>
    </tr>`).join('');
  }

  // (1.388.62, issue 24, CAB2-7 et CAB2-6) Un enregistrement refusé dit POURQUOI, et ce que devient la pièce tapée.
  // — Le dossier ne t'est plus ouvert (confié à un autre, ou tu as quitté l'équipe) : le serveur répond « Introuvable », pour ne
  //   rien dire de ce qui existe ; l'écran, lui, sait que c'était ton dossier. La pièce est recopiée dans la fenêtre, pour ne
  //   pas la retaper de mémoire.
  // — L'écriture a été validée par un autre poste pendant que tu la corrigeais : on relit le livre, on nomme son numéro, et
  //   le brouillard ne la montre plus comme modifiable.
  async function refusEnregistrement(e, p, dossier, root) {
    const msg = plainError(e);
    const lignes = lignesReelles(p || {});
    const recopie = lignes.length ? `<table class="list compact"><thead><tr><th>Compte</th><th>Libellé</th><th class="r">Débit</th><th class="r">Crédit</th></tr></thead><tbody>${lignes.map(l => `<tr><td>${esc(l.compte)}</td><td>${esc(l.libelle || p.libelle || '')}</td><td class="r">${l.debit ? esc(money(l.debit)) : ''}</td><td class="r">${l.credit ? esc(money(l.credit)) : ''}</td></tr>`).join('')}</tbody></table>` : '';
    if (/^introuvable\.?$/i.test(String(msg).trim())) {
      await infoHtml('Ce dossier ne t\'est plus ouvert', `<p>Ta pièce <b>n'est pas enregistrée</b> : ${esc(dossier.name || 'ce dossier')} a été confié à quelqu'un d'autre, ou tu ne fais plus partie de l'équipe du cabinet. Rien n'a été écrit dans le livre.</p><p>La voici, pour la transmettre à qui tient maintenant le dossier :</p><p class="small">${esc([p.journal, fmtJour(p.date), p.piece, p.libelle].filter(Boolean).join(' · '))}</p>${recopie}<p class="small muted">Demande à la direction du cabinet de te rendre le dossier si tu dois continuer.</p>`);
      return;
    }
    if (p && p.id && /validée ne se modifie pas/i.test(msg)) {
      const s = livresState;
      try { const r = await api.livre(dossier.id, s.annee); if (r && r.livre) s.livre = r.livre; } catch (_) { /* le livre se relira au prochain dessin */ }
      const v = ((s.livre && s.livre.ecritures) || []).find(x => x.id === p.id);
      await infoHtml('Validée pendant que tu la corrigeais', `<p>Cette écriture a été <b>validée</b> par ${valideurSx(v) && valideurSx(v) !== 'toi' ? `<b>${esc(valideurSx(v))}</b>` : 'quelqu\'un d\'autre'}${v && v.numero ? ` sous le n° ${esc(String(v.numero))}` : ''} pendant que tu la corrigeais : <b>ta correction n'y est pas</b>. Une écriture validée ne se modifie plus ; pour la corriger, ${peutValiderCl(dossier) ? 'contre-passe-la depuis le livre-journal' : `demande à ${esc(reviseurCl(dossier))} de la contre-passer depuis le livre-journal (la saisie ne contre-passe pas)`}, puis écris la bonne version.</p>${recopie ? `<p>Ta version, pour la réécrire :</p>${recopie}` : ''}`);
      saisieState.piece = pieceVide(p.journal, p.date);
      drawLivres(root, dossier);
      return;
    }
    await infoDialog('Enregistrement impossible', msg);
  }
  function brancherSaisie(el, root, dossier) {
    const s = livresState;
    // (1.384.4, issue 11, CABSAISIE-27) L'exercice clos dit « Rouvre-le » : le bouton y mène.
    const rv = $('#sa-rouvrir', el); if (rv) rv.onclick = () => allerSousOnglet(root, dossier, 'exercice');
    if (!s.livre || !saisieState.piece) return;
    brancherSx(el, root, dossier);
    const abos = $('#sx-abos', el);
    // (1.215.0, la maquette) « Écritures qui reviennent » est un bouton du brouillard : il ouvre (ou referme) leur liste.
    if (abos) abos.onclick = () => { sxState.abosOuverts = !sxState.abosOuverts; const c = $('#c-abos'); abos.setAttribute('aria-expanded', String(sxState.abosOuverts)); if (c) { c.hidden = !sxState.abosOuverts; if (!c.hidden) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
    // (plateforme, 1.87.7) La saisie s'ouvre le curseur dans « Pièce », comme après chaque enregistrement : elle s'ouvrait
    // sans curseur, et la saisie au clavier commençait par un clic (vu en recette le 21/10/2026). Seulement à la souris et au
    // clavier (au doigt, le clavier de l'écran s'ouvrirait), quand rien d'autre n'a le curseur ni de fenêtre ouverte.
    requestAnimationFrame(() => {
      // (CABSAISIE-15) Un geste qui amène une ligne précise (« Dire ce que c'est… ») y pose le curseur, le temps d'arriver.
      const vise = saisieState.focusApres && saisieState.focusApres.jusqua > Date.now() ? saisieState.focusApres : null;
      if (!vise) saisieState.focusApres = null;
      if (vise && vise.champ) { const c = $(vise.champ, el), a = document.activeElement; if (c && !(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) && !document.querySelector('#modal-root .modal')) c.focus({ preventScroll: true }); return; }
      if (vise) { const c = $(`#sa-lignes tr[data-i="${vise.i}"] input[data-k="${vise.k}"]`, el); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); if (c.select) c.select(); return; } }
      const libre = !document.activeElement || document.activeElement === document.body;
      if (libre && matchMedia('(hover: hover) and (pointer: fine)').matches && !document.querySelector('#modal-root .modal')) {
        // (plateforme) 1.100.0 — sans défiler : arrivée au brouillard (« Voir le brouillard »), la page remontait à la
        // grille sous l'effet de ce focus ; ouverte normalement, elle est déjà en haut, où est « Pièce ».
        // (revue du 23/12) « Au kilomètre » cache la grille : le curseur visait sa case « Pièce », donc rien, et il fallait 25 Tab
        // pour atteindre la première case. Il va au jour de la ligne en cours. La grille, elle, garde le sien : « Pièce ».
        const grille = $('#sa-piece', el), jour = $('#sx-jm-jour', el);
        const pc = grille && !grille.closest('[hidden]') ? grille : jour || grille;
        if (pc) pc.focus({ preventScroll: true });
      }
    });
    // (revue du 23/12) Un clic sur une ligne du brouillard montre l'écriture entière, comme au livre-journal : on la relit avant de
    // la valider, sans quitter la liste. La ligne ne répondait pas, et le menu envoyait ailleurs les pièces du client.
    $$('.sx-bl tr[data-br]', el).forEach(tr => { tr.onclick = ev => { if (!ev.target.closest('button, a, input, .row-actions') && !String(getSelection())) voirEcriture(ecritureDuLivre(s.livre, tr.dataset.br)); }; });
    // La pagination du brouillard : la pièce en cours vit dans `saisieState`, le redessin la garde.
    bindPager(el, () => drawLivres(root, dossier), s);
    const zBl = $('.sx-bl', el); if (zBl) brancherTri(zBl, cle => { sxState.triBl = basculerTri(sxState.triBl || TRI_BL, cle, colsBl(dossier)); s.page = 1; drawLivres(root, dossier); });
    const p = saisieState.piece;
    const corps = $('#sa-lignes', el);
    const t = touchesSaisie();
    const r = reglagesSaisie();

    // Le montant que ⇥ poserait sur la dernière ligne, ou `null` si le geste ne se propose pas.
    //
    // UNE fonction pour les deux moitiés : celle qui POSE le montant (le gestionnaire de Tab) et
    // celle qui l'ANNONCE dans la case d'où l'on appuie. L'aide disait « Solder la dernière ligne
    // ⇥ Tab » sans dire d'OÙ : le geste ne part que de la case Crédit, sur une ligne qui porte un
    // compte et pas encore de montant — trois conditions qu'aucun écran ne montrait, donc un
    // raccourci qui « ne marche pas » une fois sur deux sans qu'on sache pourquoi (T-48). C'est la
    // règle du bouton éteint (9.4.5) appliquée à une touche : ce qui refuse et ce qui annonce
    // doivent être la même fonction, sinon les deux divergent.
    const soldeProposable = () => {
      const i = (p.lignes || []).length - 1;
      const l = (p.lignes || [])[i];
      if (!l || !String(l.compte || '').trim()) return null;
      if (String(l.debit || '').trim() || String(l.credit || '').trim()) return null;
      const t2 = KC.soldeDeLignes(lignesReelles(p));
      if (t2.equilibre || (!t2.debit && !t2.credit)) return null;
      return { i, debit: t2.solde.debit, credit: t2.solde.credit };
    };

    // Le solde, recalculé sans rien redessiner d'autre. C'est le « contrôle d'équilibre en direct » :
    // il ne refuse rien tout seul — c'est `ecritureValide` qui refuse, à l'enregistrement — il dit
    // seulement où on en est, pendant qu'on tape.
    const majSolde = () => {
      const box = $('#sa-solde', el);
      if (!box) return;
      const t2 = KC.soldeDeLignes(lignesReelles(p));
      box.className = t2.equilibre && t2.debit ? 'sa-solde ok' : t2.debit || t2.credit ? 'sa-solde ko' : 'sa-solde';
      box.innerHTML = !t2.debit && !t2.credit
        ? '<span class="muted">Débit et crédit à zéro.</span>'
        : t2.equilibre
          ? `<b>Équilibrée</b> — ${esc(montant(t2.debit))} de chaque côté.`
          : `<b>Écart ${esc(montant(t2.ecart))}</b> — débit ${esc(montant(t2.debit))} / crédit ${esc(montant(t2.credit))}. Il manque ${t2.solde.debit ? `${esc(montant(t2.solde.debit))} au débit` : `${esc(montant(t2.solde.credit))} au crédit`}.`;

      // Les totaux vivent SOUS leurs colonnes, en chiffres de même chasse. Une somme annoncée dans
      // une phrase à gauche de l'écran ne se compare à rien : l'œil descend une colonne de montants
      // et doit trouver leur total au bout, pas ailleurs.
      const td = $('#sa-td', el), tc = $('#sa-tc', el), te = $('#sa-te', el), lig = $('#sa-ecart-l', el);
      if (td) td.textContent = montant(t2.debit);
      if (tc) tc.textContent = montant(t2.credit);
      if (lig) lig.hidden = t2.equilibre;
      if (te) te.textContent = montant(t2.ecart);

      // **Un bouton éteint dit POURQUOI.** `ecritureValide` est la même fonction que celle qui
      // refusera à l'enregistrement : le motif affiché ici est donc exactement celui qu'on aurait
      // vu après le clic — on le lit avant, pendant qu'on a encore le curseur dans la grille.
      //
      // DEUX verdicts, parce que les deux boutons n'exigent pas la même chose : le brouillard
      // accepte une pièce à moitié tapée (c'est sa raison d'être), la validation exige en plus un
      // libellé (T-51). Éteindre le brouillard sur le motif de la validation enfermerait la saisie
      // en cours ; ne rien dire ferait cliquer un bouton vif pour lire un refus.
      const plan = ((s.livre || {}).plan || []).map(c => c.compte);
      const v = verdictSaisie(p, plan);
      const vv = verdictSaisie(p, plan, { valider: true });
      const motif = $('#sa-refus', el);
      const bOk = $('#sa-ok', el), bVal = $('#sa-okvalider', el);
      if (bOk) { bOk.disabled = !v.ok; bOk.title = v.ok ? '' : v.motif; }
      if (bVal) { bVal.disabled = !vv.ok; bVal.title = vv.ok ? '' : vv.motif; }
      // (CABSAISIE-10) Un refus qui porte sur la DATE (période validée, hors de l'exercice) se voit sur la case Date ; la phrase
      // reste sous la grille, où elle ne pousse rien. Une date illisible garde la marque que lui pose `lire`.
      const dtC = $('#sa-date', el);
      if (dtC && !(dtC.value.trim() && !p.date)) {
        const surDate = !v.ok && v.champ === 'date';
        dtC.classList.toggle('sa-ko', surDate);
        if (surDate) dtC.setAttribute('aria-invalid', 'true'); else dtC.removeAttribute('aria-invalid');
      }
      const lbC = $('#sa-libelle', el);
      if (lbC) {
        const surNom = !v.ok && v.champ === 'libelle';
        lbC.classList.toggle('sa-ko', surNom);
        if (surNom) lbC.setAttribute('aria-invalid', 'true'); else lbC.removeAttribute('aria-invalid');
      }
      // 10.14.0 — un compte neuf pour le dossier se LIT ici, il n'éteint rien : il entrera au plan à
      // l'enregistrement (6.3.0). Un refus passe devant : c'est lui qui bloque.
      const av = (v.ok && vv.ok && v.avertissements) || [];
      const phrase = !v.ok ? v.motif : !vv.ok ? 'Pour valider : ' + vv.motif
        : av.length ? av[0] + (av.length > 1 ? ` Et ${pl(av.length - 1, 'autre compte neuf', 'autres comptes neufs')} dans cette pièce.` : '') : '';
      // (1.386.6, issue 11, CABSAISIE-24) L'écart se disait deux fois de suite, dans deux formats : la boîte du solde le dit
      // déjà (« Écart … Il manque … ») ; le refus « Débit … ≠ crédit … » ne se répète pas dessous (il reste sur le bouton).
      const dejaDit = !t2.equilibre && /≠/.test(phrase);
      if (motif) { motif.hidden = !phrase || dejaDit; motif.textContent = typoTexte(phrase); }

      // Le geste de solde s'annonce là où il se déclenche, avec le montant qu'il posera — et il
      // nomme la colonne quand ce n'est pas celle où l'on est. Le placeholder se remet à jour ici,
      // avec les totaux : écrit une fois au dessin, il serait périmé à la frappe suivante.
      const prop = soldeProposable();
      const derniere = $(`tr[data-i="${(p.lignes || []).length - 1}"] input[data-k="credit"]`, corps);
      if (derniere) {
        derniere.placeholder = prop
          ? `${!t.solder || t.solder === 'Tab' ? '⇥' : nomTouche(t.solder)} ${montant(prop.debit || prop.credit)}${prop.debit ? ' au débit' : ''}`
          : '';
      }
    };

    const redessinerLignes = (focus) => {
      corps.innerHTML = lignesSaisieHtml();
      brancherLignes();
      majSolde();
      if (focus) {
        const cible = $(`tr[data-i="${focus.i}"] input[data-k="${focus.k}"]`, corps);
        if (cible) { cible.focus(); cible.select(); }
      }
    };

    const ligneDe = inp => Number(inp.closest('tr').dataset.i);
    const allerA = (i, k) => {
      const cible = $(`tr[data-i="${i}"] input[data-k="${k}"]`, corps);
      if (cible) { cible.focus(); cible.select(); return true; }
      return false;
    };

    function brancherLignes() {
      // Le fournisseur (40) ou le client (41) que le livre connaît déjà sous ce nom, écrit autrement ou pas.
      const tiersConnuSa = (compte, nom) => normSx(nom) ? tiersDuLivreSa().find(x => x.compte.slice(0, 2) === String(compte || '').trim().slice(0, 2) && normSx(x.nom) === normSx(nom)) : null;
      const brancherCase = inp => {
        const i = ligneDe(inp), k = inp.dataset.k;
        inp.oninput = () => {
          p.lignes[i][k] = inp.value;
          p.touchee = true;
          if (k === 'tiers') Object.assign(p.lignes[i], { tiersId: (tiersConnuSa(p.lignes[i].compte, inp.value) || {}).tiersId || null, lettre: '', tiersPose: String(p.lignes[i].compte || '').trim() });
          if (k === 'compte') {
            const n = inp.value.trim();
            if (p.lignes[i].tiersPose && n !== p.lignes[i].tiersPose) { delete p.lignes[i].tiers; delete p.lignes[i].tiersId; delete p.lignes[i].lettre; delete p.lignes[i].tiersPose; }
            // La même case qu'au dessin : l'intitulé du compte, ou « Fournisseur : lequel ? ».
            const cell = $(`[data-nom="${i}"]`, corps);
            if (cell) {
              const nom = caseNomSa(p.lignes[i], i);
              cell.innerHTML = nom.html;
              cell.classList.toggle('sa-nom-neuf', nom.neuf);
              if (nom.neuf) cell.title = TITRE_COMPTE_NEUF; else cell.removeAttribute('title');
              $$('input[data-k]', cell).forEach(brancherCase);
            }
          }
          // Débit et crédit s'excluent : une ligne va d'un côté OU de l'autre, jamais des deux
          // (invariant de SPEC-DATA-005). On vide l'autre colonne plutôt que de laisser saisir une
          // ligne que la validation refusera trois écrans plus loin.
          if ((k === 'debit' || k === 'credit') && inp.value.trim()) {
            const autre = k === 'debit' ? 'credit' : 'debit';
            if (String(p.lignes[i][autre] || '').trim()) {
              p.lignes[i][autre] = '';
              const el2 = $(`tr[data-i="${i}"] input[data-k="${autre}"]`, corps);
              if (el2) el2.value = '';
            }
          }
          // La case qu'on ne sait pas lire se VOIT, pas seulement dans la phrase sous la grille (H-3).
          if (k === 'debit' || k === 'credit') {
            inp.classList.toggle('sa-ko', montantRefuse(inp.value));
            if (montantRefuse(inp.value)) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
          }
          majSolde();
          signalerSaisies();
        };
        inp.onkeydown = ev => {
          const touche = toucheDe(ev);
          if (touche === t.recopier) {
            ev.preventDefault();
            if (i > 0) { p.lignes[i][k] = p.lignes[i - 1][k] || ''; inp.value = p.lignes[i][k]; inp.dispatchEvent(new Event('input')); }
            return;
          }
          if (touche === t.dupliquer) { ev.preventDefault(); dupliquerPiece(); return; }
          if (touche === t.valider) { ev.preventDefault(); enregistrer(peutValiderCl(dossier)); return; }
          if (touche === t.ligneSuivante) {
            ev.preventDefault();
            // Sur la dernière ligne, Entrée en AJOUTE une : la grille suit la saisie, on ne clique
            // jamais « ajouter une ligne ».
            if (i === p.lignes.length - 1) { p.lignes.push(ligneVide()); redessinerLignes({ i: i + 1, k: 'compte' }); }
            else allerA(i + 1, 'compte');
            return;
          }
          // Tab depuis le CRÉDIT de la dernière ligne : on solde. C'est le geste qui fait gagner le
          // plus de temps de toute la grille — et il ne s'invente pas : `soldeDeLignes` calcule,
          // l'écran pose. Si la pièce tombe déjà juste, Tab reprend son comportement normal.
          // 1.382.1 (issue 11, constat 7) — la touche RÉGLÉE solde : « F9 » choisi dans les Réglages ne changeait
          // que la légende, c'est toujours Tab qui agissait.
          if (touche === (t.solder || 'Tab') && !ev.shiftKey && k === 'credit' && i === p.lignes.length - 1) {
            const prop = soldeProposable();
            if (prop && prop.i === i) {
              ev.preventDefault();
              p.lignes[i].debit = montantChamp(prop.debit);
              p.lignes[i].credit = montantChamp(prop.credit);
              redessinerLignes({ i, k: prop.debit ? 'debit' : 'credit' });
            }
          }
        };
        if (k === 'compte') {
          suggererCompte(inp, () => KC.comptesProposables(s.livre.plan || []), c => {
            // 10.14.0 — le libellé de la ligne ne reçoit plus le NOM DU COMPTE : « Banques » sur le
            // 532 ne dit rien de l'opération, il remplaçait dans le journal le libellé de la pièce
            // qu'une ligne vide reprend — et la règle T-51 (une validée dit ce qu'elle enregistre)
            // passait sur des noms de comptes. Le nom vit dans la colonne Intitulé ; le champ vide
            // montre, en attente, le libellé de la pièce qu'il reprendra.
            p.lignes[i].compte = c.compte; p.touchee = true;
            // (CABSAISIE-5) Un tiers choisi par son nom : la ligne le porte (son nom, et son identifiant s'il en a un), comme une
            // ligne reprise d'une écriture rangée ; un compte choisi ensuite le détache.
            if (c.estTiers) Object.assign(p.lignes[i], { tiers: c.tiers, tiersId: c.tiersId || null, lettre: '', tiersPose: c.compte });
            else if (p.lignes[i].tiersPose) { delete p.lignes[i].tiers; delete p.lignes[i].tiersId; delete p.lignes[i].lettre; delete p.lignes[i].tiersPose; }
            redessinerLignes({ i, k: /^4[01]/.test(c.compte) && !p.lignes[i].tiers ? 'tiers' : 'libelle' });
          }, () => (p.lignes[i] && p.lignes[i].libelle) || p.libelle || '', tiersDuLivreSa);
        }
        // Le nom que le livre porte déjà, tel qu'il l'écrit : « steg » ne fait pas un second fournisseur à côté de « STEG ».
        if (k === 'tiers') inp.onchange = () => { const c = tiersConnuSa(p.lignes[i].compte, inp.value); if (c) { p.lignes[i].tiers = c.nom; inp.value = c.nom; } };
      };
      $$('input[data-k]', corps).forEach(brancherCase);
      $$('[data-sup]', corps).forEach(b => {
        b.onclick = () => {
          const i = Number(b.dataset.sup);
          if (p.lignes.length <= 1) { p.lignes[0] = ligneVide(); } else { p.lignes.splice(i, 1); }
          p.touchee = true;
          redessinerLignes();
          signalerSaisies();
        };
      });
    }

    // L'entête : chaque champ écrit dans la pièce, aucun ne redessine la grille.
    // (1.210.0, S4) Le même numéro de pièce dans le même journal : déjà au livre. Dit pendant la frappe, et demandé avant
    // d'enregistrer : une facture saisie deux fois compte sa charge et sa TVA deux fois.
    const doublonDe = () => { const n = String(p.piece || '').trim(); return n ? (s.livre.ecritures || []).find(e => e.id !== p.id && e.statut !== 'contrepassee' && e.journal === p.journal && String(e.piece || '').trim() === n) || null : null; };
    // (1.390.260) Le même numéro de pièce dans un AUTRE journal, au même total : la même facture saisie deux fois, une fois
    // au mauvais journal (essai en production « Cabinet », FA-5521 aux Achats puis aux Ventes).
    const totalDe = ls => KC.round3((ls || []).reduce((t, l) => t + (lireMontant(l.debit) || 0), 0));
    const doublonAilleurs = () => { const n = String(p.piece || '').trim(), t = totalDe(p.lignes); return n && t ? (s.livre.ecritures || []).find(e => e.id !== p.id && e.statut !== 'contrepassee'
      && e.journal !== p.journal && String(e.piece || '').trim() === n && Math.abs(KC.round3((e.lignes || []).reduce((x, l) => x + (Number(l.debit) || 0), 0)) - t) < 0.0005) || null : null; };
    const majDouble = () => {
      const b = $('#sa-double', el); if (!b) return;
      const d2 = doublonDe();
      b.hidden = !d2;
      b.textContent = d2 ? `Déjà au livre : ${d2.journal} ${d2.piece} du ${fmtJour(d2.date)}${d2.libelle ? ` (${d2.libelle})` : ''}. Le même numéro deux fois, c'est souvent la même pièce saisie deux fois.` : '';
    };
    const j = $('#sa-journal', el);
    if (j) j.onchange = () => { p.journal = j.value; p.touchee = true; api.dernierJournal(dossier.id, j.value).catch(() => {}); majSolde(); majDouble(); };
    // (1.174.5) Un mois dont la déclaration est déposée : l'écriture le change après coup. Dit avant le geste (la maquette
    // « Mois déjà déclaré ») ; la règle de report est À VÉRIFIER avec un comptable.
    const majDecl = () => {
      const b = $('#sa-decl', el); if (!b) return;
      // (1.345.0) Dans la période validée, l'écriture ne s'y écrit plus du tout : le refus le dit sous la grille, et cet
      // encadré (« une facture arrivée en retard garde sa date ») promettait le contraire juste au-dessus.
      const avis = avisMoisDeclare(p.date);
      b.hidden = !avis;
      if (avis) b.innerHTML = avis;
    };
    majDecl();
    const dt = $('#sa-date', el);
    if (dt) {
      const lire = () => {
        const iso = K.dateTapee(dt.value, s.annee, p.date || `${s.annee}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
        p.date = iso || '';
        const ko = !!dt.value.trim() && !iso;
        dt.classList.toggle('sa-ko', ko);
        if (ko) dt.setAttribute('aria-invalid', 'true'); else dt.removeAttribute('aria-invalid');
        if (iso) dt.value = dateAffichee(iso, r);
        majSolde();
        majDecl();
        // 1.382.1 (issue 11, constat 10) — une date illisible se DIT, avec ce qui est tapé : la case
        // rougissait seule, et la phrase sous la grille disait « la date manque » d'une case pleine.
        const mref = $('#sa-refus', el);
        if (ko && mref) { mref.hidden = false; mref.textContent = typoTexte(`« ${dt.value.trim()} » n'est pas une date de ${s.annee} : tape le jour (4), le jour et le mois (4/3) ou la date entière (04/03/${s.annee}).`); }
        dt.title = ko ? 'Date illisible' : '';
      };
      dt.onblur = lire;
      // Un champ PRÉ-REMPLI se sélectionne au clic : sans ça, cliquer dedans et taper « 4/3 »
      // donne « 17/09/20264/3 », et il faut effacer à la main ce que l'application vient de
      // proposer. Le défaut est né avec la date proposée, deux corrections plus haut — c'est le
      // parcours réel qui l'a montré, jamais la relecture.
      dt.onfocus = () => dt.select();
    }
    const pc = $('#sa-piece', el); if (pc) pc.oninput = () => { p.piece = pc.value; p.touchee = true; signalerSaisies(); majDouble(); };
    majDouble();
    // 10.14.0 — l'en-tête RELIT le verdict : les lignes tapées d'abord, « Pour valider : le libellé
    // manque » restait écrit sous un libellé qu'on venait de taper, et le bouton restait éteint — un
    // état lu une fois se périme (7.1.x). Les lignes sans libellé montrent celui qu'elles reprendront.
    const lb = $('#sa-libelle', el); if (lb) lb.oninput = () => {
      p.libelle = lb.value; p.touchee = true; signalerSaisies();
      $$('input[data-k="libelle"]', corps).forEach(x => { x.placeholder = lb.value; });
      majSolde();
    };

    // L'en-tête a sa propre chaîne, et c'est ENTRÉE — la même touche que dans la grille. Tab ne
    // peut pas la faire : chaque libellé porte sa bulle « i », qui est un vrai bouton et prend donc
    // le focus au passage. Les retirer de l'ordre de tabulation rendrait l'explication
    // inatteignable au clavier, ce que ce projet s'interdit depuis la 7.0.0. On ajoute un chemin
    // au lieu d'en couper un : Entrée descend de champ en champ, jusqu'à la première ligne.
    // 10.14.1 (26/09, tapé comme un comptable) — et TAB vers l'avant fait pareil : l'aide des touches
    // annonce « Champ suivant : Tab », et un comptable tape Tab. Après la date, Tab tombait sur la
    // bulle de « Pièce » : la référence tapée partait dans un bouton, perdue sans un mot, et le
    // libellé atterrissait dans la case Pièce. Maj+Tab, lui, passe toujours par les bulles : elles
    // restent atteignables au clavier, par l'autre sens.
    const chaine = [dt, pc, lb];
    // Le journal, lui, ne prend que Tab : Entrée y ouvre la liste.
    if (j && dt) j.addEventListener('keydown', ev => {
      if (ev.key !== 'Tab' || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      ev.preventDefault(); dt.focus(); dt.select();
    });
    chaine.forEach((champ, i) => {
      if (!champ) return;
      champ.addEventListener('keydown', ev => {
        // (CABSAISIE-8) La touche « Dupliquer la pièce » marche aussi depuis l'en-tête : le curseur y est après « Enregistrer ».
        if (toucheDe(ev) === t.dupliquer) { ev.preventDefault(); dupliquerPiece(); return; }
        const avance = ev.key === 'Tab' && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey;
        if (!avance && toucheDe(ev) !== t.ligneSuivante) return;
        ev.preventDefault();
        if (champ === dt) champ.dispatchEvent(new Event('blur'));
        const suivant = chaine.slice(i + 1).find(Boolean);
        if (suivant) { suivant.focus(); suivant.select(); } else allerA(0, 'compte');
      });
    });

    // Les guides. Ils PRÉREMPLISSENT : après le clic, tout est encore modifiable, et rien n'est
    // enregistré. Un guide qui écrirait directement dans le livre serait un guide qu'on n'ose plus
    // utiliser.
    const gs = $('#sa-guide', el);
    if (gs) {
      // (1.386.2 ; issue 11, CABSAISIE-13) Le guide choisi AVANT le montant s'appliquait pour zéro, et le montant tapé
      // ensuite partait dans le libellé : le guide attend son montant (le curseur y va), Entrée l'applique.
      const champG = $('#sa-guide-montant', el);
      if (champG) {
        champG.addEventListener('keydown', e => { if (e.key === 'Enter' && gs.value) { e.preventDefault(); e.stopPropagation(); gs.onchange(); } });
        champG.addEventListener('change', () => { if (gs.value && String(champG.value).trim()) gs.onchange(); });
      }
      // (1.390.285, essai B n° 100) Le guide qui prend un 2e montant (la part carte d'un Z) l'attend après le premier.
      const champG2 = $('#sa-guide-montant2', el);
      if (champG2) champG2.addEventListener('keydown', e => { if (e.key === 'Enter' && gs.value) { e.preventDefault(); e.stopPropagation(); gs.onchange(); } });
      gs.onchange = () => {
        const g = K.guidesDuDossier(S, dossier).find(x => x.id === gs.value);
        if (!g) return;
        if (champG && !String(champG.value).trim()) { champG.placeholder = 'Montant, puis Entrée'; champG.classList.add('sa-attend'); champG.focus(); return; }
        // Un montant qu'on ne sait pas lire ne s'applique pas pour zéro : le guide répartirait
        // « 1 250 DT » en lignes à 0,000 sans un mot (10.14.1).
        const champM = $('#sa-guide-montant', el);
        if (champM && montantIllisible(champM.value)) { gs.value = ''; return refus(champM, motifIllisible(champM.value)); }
        const montant = lireMontant((champM || {}).value);
        const l2 = (g.lignes || []).find(l => l && l.base2);
        if (l2 && champG2 && !String(champG2.value).trim()) {
          champG2.hidden = false; champG2.placeholder = `${l2.libelle || `Compte ${l2.compte}`}, puis Entrée`; champG2.classList.add('sa-attend'); champG2.focus(); return;
        }
        if (l2 && champG2 && montantIllisible(champG2.value)) { gs.value = ''; return refus(champG2, motifIllisible(champG2.value)); }
        const ecr = KC.ecritureDepuisGuide(g, { date: p.date, journal: g.journal, piece: p.piece, libelle: p.libelle, montant, montant2: l2 && champG2 ? lireMontant(champG2.value) : 0 });
        p.journal = ecr.journal; p.libelle = ecr.libelle;
        p.lignes = ecr.lignes.map(l => ({
          compte: l.compte, libelle: l.libelle,
          debit: montantChamp(l.debit), credit: montantChamp(l.credit)
        }));
        p.lignes.push(ligneVide());
        p.touchee = true;
        gs.value = '';
        drawLivres(root, dossier);
      };
    }

    const jo = $('#sa-joindre', el);
    if (jo) jo.onclick = () => joindreJustificatif(root, dossier);
    const tch = $('#sa-touches', el);
    if (tch) tch.addEventListener('toggle', () => prefs.set('saTouches', tch.open));

    const dupliquerPiece = () => {
      // (CABSAISIE-8) La bulle promet « une pièce identique à celle qu'on vient d'enregistrer » : juste après « Enregistrer », la
      // grille est vide (la saisie au kilomètre enchaîne), la pièce de départ est donc celle qu'on vient de ranger.
      const d = saisieState.derniere && saisieState.derniere.dossierId === dossier.id ? saisieState.derniere : null;
      const enCours = lignesReelles(p);
      const base = enCours.length ? enCours : (d ? d.lignes : []);
      // (1.381.1, issue 11, constat 8) Sur une grille vide, la touche ne faisait rien, sans un mot : on dit pourquoi.
      if (!base.length) { toast('Rien à dupliquer : la grille est vide et aucune pièce n\'a encore été enregistrée ici. Ouvre une écriture, ou tape la première.'); return; }
      if (!enCours.length && d) { p.journal = d.journal; p.date = d.date; p.libelle = d.libelle; }
      p.lignes = base.map(l => ({ compte: l.compte, libelle: l.libelle, debit: montantChamp(l.debit), credit: montantChamp(l.credit),
        ...(l.tiers !== undefined ? { tiers: l.tiers, tiersId: l.tiersId || null, lettre: '' } : {}) }))
        .concat([ligneVide()]);
      p.id = ''; p.piece = ''; p.pieceJointe = null; p.touchee = true;
      toast('Pièce dupliquée : la nouvelle n\'a ni numéro ni pièce, tape-les.');
      drawLivres(root, dossier);
      const pc2 = $('#sa-piece'); if (pc2) pc2.focus();
    };

    // (audit #30, ROB-6) Un geste à la fois : deux clics rapides sur « Enregistrer et valider » écrivaient et validaient deux
    // fois la même écriture (les fenêtres et le contrôle de licence attendent, rien ne refusait le second passage). Les deux
    // boutons se grisent le temps du geste, comme « Émettre » côté entreprise ; le raccourci clavier passe par la même porte.
    // (#28, ROB-6) La garde vit dans saisieState, par dossier, et pas dans cette fermeture : une grille redessinée pendant
    // l'attente (une fenêtre, la licence, une relecture du livre) recréait une garde à false et des boutons vivants.
    const enregistrer = async (puisValider) => {
      if (saisieState.enregistrement === dossier.id) return;
      saisieState.enregistrement = dossier.id;
      const btns = ['#sa-ok', '#sa-okvalider'].map(x => $(x, el)).filter(Boolean);
      const avant = btns.map(b => b.disabled);
      btns.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
      try { await enregistrerUneFois(puisValider); }
      finally { saisieState.enregistrement = ''; if (btns.some(b => !b.isConnected) && $$('#sa-ok[aria-busy]').length) drawLivres(root, dossier); btns.forEach((b, i) => { if (b.isConnected) { b.disabled = avant[i]; b.removeAttribute('aria-busy'); } }); }
    };
    const enregistrerUneFois = async (puisValider) => {
      const ecr = ecritureSaisie(p);
      // Le contrôle porte sur le geste DEMANDÉ : valider exige un libellé, le brouillard non
      // (T-51). Sans ce drapeau, le pont refusait la validation APRÈS l'enregistrement, et l'écran
      // annonçait « Enregistrement impossible » sur une pièce pourtant bien rangée en brouillard.
      const v = verdictSaisie(p, (s.livre.plan || []).map(c => c.compte), puisValider ? { valider: true } : null);
      // Une saisie refusée se MONTRE : on amène le champ fautif à l'écran et on y met le curseur
      // (règle 7.0.0). Un message seul oblige à relire toute la grille. Un montant illisible amène
      // à SA case, pas au compte de la ligne.
      if (!v.ok) {
        const premier = v.motifs[0] || v.motif;
        const illisible = /n'est pas un montant \((débit|crédit)\)/.exec(premier);
        // Le montant illisible passe EN PREMIER : sa phrase cite ce qui est écrit dans la case, et
        // « « date » n'est pas un montant » enverrait sinon le curseur dans le champ Date.
        const ligneFautive = /Ligne (\d+)/.exec(premier);
        if (illisible && ligneFautive) allerA(Number(ligneFautive[1]) - 1, illisible[1] === 'débit' ? 'debit' : 'credit');
        else if (/date/i.test(premier) && dt) { dt.focus(); dt.classList.add('sa-ko'); dt.setAttribute('aria-invalid', 'true'); }
        else if (/journal/i.test(premier) && j) j.focus();
        else if (/libellé/i.test(premier) && lb) lb.focus();
        else if (ligneFautive) allerA(Number(ligneFautive[1]) - 1, 'compte');
        await infoDialog('Cette écriture n\'entre pas', v.motifs.join('\n'));
        return;
      }
      // 1.382.0 (issue 11, constat 5) — un compte que NI le plan du dossier NI le plan de référence ne
      // connaît (471471 pour 471) entrait au plan sans un mot. On demande, une fois, en le nommant :
      // le comptable reste libre de le créer (chaque cabinet a ses comptes), mais plus par accident.
      {
        const connus = (s.livre.plan || []).map(c => String(c.compte));
        const inconnus = [...new Set((ecr.lignes || []).map(l => String(l.compte || '').trim())
          // Suspect : inconnu de tout plan, OU un numéro long (5 chiffres et plus) qui n'est pas au plan du
          // dossier et n'y a aucun « frère » (même longueur, mêmes trois premiers chiffres). 411001 se
          // demande donc une fois, 411002 jamais ; 6132 (plan de référence) ne se demande pas.
          .filter(c => /^\d{1,12}$/.test(c) && !connus.includes(c) && (
            (!connus.some(k => c.startsWith(k)) && !KC.libelleDuPlan(c))
            || (c.length >= 5 && !connus.some(k => k.length === c.length && k.slice(0, 3) === c.slice(0, 3))))))];
        // (CABSAISIE-5) Le nom qu'il prendra, par la règle d'assurerCompte : le plan de référence, sinon le libellé de sa ligne
        // (le serveur met celui de la pièce quand la ligne n'en a pas).
        const nomDuCompteNeuf = c => KC.libelleDuPlan(c) || String(((ecr.lignes || []).find(l => String(l.compte || '').trim() === c) || {}).libelle || '').trim() || String(ecr.libelle || '').trim() || 'Compte hors plan';
        if (inconnus.length && !(await confirmDialog(
          inconnus.length > 1 ? 'Créer ces comptes ?' : `Créer le compte ${inconnus[0]} ?`,
          `<p>${inconnus.length > 1 ? `Les comptes <b>${esc(inconnus.join(', '))}</b> n'existent` : `Le compte <b>${esc(inconnus[0])}</b> n'existe`} pas encore dans le plan de ce dossier, et aucun compte voisin ne lui ressemble. C'est peut-être une faute de frappe.</p>
           <p class="small muted">Si tu continues, ${inconnus.length > 1 ? 'ils entrent' : 'il entre'} au plan du dossier sous ${inconnus.length > 1 ? 'les noms' : 'le nom'} ${inconnus.map(c => `<b>${esc(c)} « ${esc(nomDuCompteNeuf(c))} »</b>`).join(', ')} : celui que lui donne le plan de référence, sinon le libellé de sa ligne.</p>`,
          inconnus.length > 1 ? 'Créer ces comptes' : 'Créer ce compte', false, 'Corriger'))) {
          const i = (p.lignes || []).findIndex(l => String(l.compte || '').trim() === inconnus[0]);
          if (i >= 0) allerA(i, 'compte');
          return;
        }
      }
      // « Enregistrer et valider » sans licence : on le dit AVANT d'écrire quoi que ce soit, et la
      // pièce reste dans la grille — elle s'enregistre en brouillard d'un clic (10.14.0).
      // (1.390.260, essai en production « Cabinet ») Une facture d'achat passée au journal des Ventes (601/4366/401 en
      // VT), ou une vente aux Achats, était acceptée sans un mot : équilibrée, mais absurde. On le demande, une fois.
      {
        const jx = ((s.livre.journaux && s.livre.journaux.length ? s.livre.journaux : KC.JOURNAUX_PAR_DEFAUT) || []).find(x => x.code === p.journal) || {};
        const cs = (ecr.lignes || []).map(l => String(l.compte || '').trim());
        const achat = cs.filter(c => /^(6|401)/.test(c)), vente = cs.filter(c => /^(7|411)/.test(c));
        const etrange = jx.type === 'ventes' && achat.length && !vente.length ? { quoi: 'd\'achat', ici: 'des Ventes', comptes: achat }
          : jx.type === 'achats' && vente.length && !achat.length ? { quoi: 'de vente', ici: 'des Achats', comptes: vente } : null;
        if (etrange && !await confirmDialog(`Des comptes ${etrange.quoi} au journal ${etrange.ici} ?`,
          `<p>Cette écriture porte les comptes <b>${esc([...new Set(etrange.comptes)].join(', '))}</b>, ceux d'une pièce ${esc(etrange.quoi)}, dans le journal ${esc(etrange.ici)} (${esc(p.journal)}). C'est souvent un journal mal choisi.</p>`,
          'L\'enregistrer quand même', false, 'Changer le journal')) { if (j) j.focus(); return; }
      }
      { const L = ecr.lignes || [], c40 = L.filter(l => /^40/.test(String(l.compte))).reduce((t, l) => t + montantDe(l.credit) - montantDe(l.debit), 0);
        const ecarts = ecartsLuSx(luDeLaGrilleSx(dossier, p.depuisClasseur), { total: c40 || L.reduce((t, l) => t + montantDe(l.debit), 0), tva: tvaDesLignesSx(L), numeros: `${ecr.piece || ''} ${ecr.libelle || ''} ${L.map(l => l.libelle || '').join(' ')}`, piece: ecr.piece, noms: `${ecr.libelle || ''} ${L.map(l => `${l.libelle || ''} ${l.tiers || ''}`).join(' ')}` });
        if (!await confirmerEcartsSx(p.depuisClasseur && p.depuisClasseur.nom, ecarts)) { if (lb) lb.focus(); return; } }
      const deux = doublonDe() || doublonAilleurs();
      if (deux && !await confirmDialog('Déjà au livre ?', `<p>${esc(deux.journal)} ${esc(deux.piece)} du ${esc(fmtJour(deux.date))} porte déjà ce numéro. L'enregistrer encore compterait la pièce deux fois.</p>`, 'L\'enregistrer quand même')) return;
      // (plateforme) 1.105.0 — sans réseau, valider attend le serveur : on le dit avant d'écrire, la pièce reste ici.
      if (puisValider && api.horsLigne()) {
        if (await confirmDialog('Valider demande le réseau', '<p>Sans réseau, une écriture se garde au brouillard de ce poste, sans numéro : elle partira seule au retour du réseau, et tu la valideras alors.</p>', 'Enregistrer en brouillard')) await enregistrerUneFois(false);
        return;
      }
      try {
        const res = p.id
          ? await api.modifierEcriture(dossier.id, s.annee, p.id, ecr)
          : await api.saisir(dossier.id, s.annee, ecr);
        s.livre = res.livre;
        const dc = p.depuisClasseur, idE = res.id || p.id;
        let jointe = false;
        if (dc && idE && !res.attente) {
          try {
            if (dc.message) await api.pieces.joindre(dossier.id, dc.message, idE); else await api.classeur.classer(dossier.id, dc.doc, true, 'jointe', idE);
            // Le classeur relira ses pièces, ses documents et ce livre en revenant (sinon il montre encore « à saisir »).
            clState.docs.delete(dossier.id); clState.livres.delete(`${dossier.id}:${s.annee}`); clState.just.clear();
            void Promise.all([relirePieces(), chargerClasseesCl(dossier, true)]).catch(() => {});
            jointe = true;
            toast(dc.retour ? `« ${dc.nom} » est jointe à son écriture : elle sort des pièces à classer.` : `« ${dc.nom} » est jointe à son écriture : le classeur la compte saisie.`);
          } catch (x) { toast(`L'écriture est enregistrée, mais « ${dc.nom} » n'a pas pu s'y joindre : ${plainError(x)}`, 'error'); }
        }
        if (puisValider) {
          // (1.375.0) La pièce est DÉJÀ au brouillard quand la validation se refuse (une date future, un mois clos…) :
          // « Enregistrement impossible » la laissait dans la grille, et un second clic l'enregistrait deux fois
          // (issue 11). On dit ce qui s'est passé, la grille se vide, et le brouillard se relit.
          let w = null;
          try { w = await api.valider(dossier.id, s.annee, idE); }
          catch (e) { await infoHtml('Gardée au brouillard, pas validée', `<p>Ta pièce est enregistrée <b>au brouillard</b>, sans numéro : elle n'est pas perdue, et il ne faut pas la retaper.</p><p>Elle n'a pas pu être validée : ${esc(plainError(e))}</p><p>Corrige-la depuis le brouillard, juste en dessous, puis valide-la.</p>`); }
          if (w) { s.livre = w.livre; toast(`Écriture validée sous le n° ${w.numero}.`); }
        } else {
          toast(res.attente ? 'Gardée sur ce poste, au brouillard : elle partira seule au serveur au retour du réseau.'
            : p.id ? 'Écriture enregistrée au brouillard.' : 'Écriture enregistrée au brouillard : elle sera numérotée à la validation.');
        }
        // On enchaîne : même journal, même date, tout le reste vide. C'est ça, la saisie au
        // kilomètre — on ne revient jamais au menu entre deux pièces.
        // (CABSAISIE-8) La pièce qu'on vient de ranger reste à portée de F4 (« Dupliquer la pièce ») : la grille, elle, repart vide.
        saisieState.derniere = { dossierId: dossier.id, journal: p.journal, date: p.date, libelle: p.libelle, lignes: lignesReelles(p) };
        saisieState.piece = pieceVide(p.journal, p.date);
        // (1.174.5) Saisie depuis les Pièces reçues : on y revient, sur la pièce suivante (la maquette « Juste après »).
        if (jointe && dc.retour) {
          toast(`« ${dc.nom} » est jointe à son écriture, ${puisValider ? 'validée' : 'au brouillard'} : elle sort des pièces à classer.`);
          navigate(dc.retour);
          return;
        }
        drawLivres(root, dossier);
        const d2 = $('#sa-piece'); if (d2) d2.focus();
        majAValider(dossier);
      } catch (e) { await refusEnregistrement(e, p, dossier, root); }
    };

    const ok = $('#sa-ok', el); if (ok) ok.onclick = () => enregistrer(false);
    const okv = $('#sa-okvalider', el); if (okv) okv.onclick = () => enregistrer(true);
    // (#28, ROB-6) Une grille redessinée pendant l'enregistrement naît avec ses deux boutons éteints.
    if (saisieState.enregistrement === dossier.id) [ok, okv].filter(Boolean).forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    // « Vider » jetait une pièce commencée sans un mot ni un retour (U-09) : ce qui se répare laisse
    // un « Annuler » sous la main (7.12.0) — on rend la pièce telle qu'elle était, lignes comprises.
    const vd = $('#sa-vider', el);
    if (vd) vd.onclick = () => {
      const avant = saisieState.piece;
      saisieState.piece = pieceVide(p.journal, p.date);
      drawLivres(root, dossier);
      if (pieceEnCours(avant)) {
        toastUndo('Pièce vidée.', () => {
          // Rendue à SON dossier : si l'on est passé à un autre client entre-temps, elle attend là
          // où elle était, comme toute pièce commencée qu'on quitte.
          if (saisieState.dossierId === dossier.id && $('#sa-lignes')) { saisieState.piece = avant; drawLivres(root, dossier); }
          else { saisieState.enAttente[dossier.id] = avant; signalerSaisies(); }
        });
      }
    };

    $$('[data-lot-journal]', el).forEach(b => { b.onclick = () => validerUnLot(root, dossier, { journal: b.dataset.lotJournal }); });
    $$('[data-lot-mois]', el).forEach(b => { b.onclick = () => validerUnLot(root, dossier, { mois: b.dataset.lotMois }); });
    $$('[data-lot-tout]', el).forEach(b => { b.onclick = () => validerUnLot(root, dossier, { tout: true }); });
    const blTout = $('#sx-bl-tout', el); if (blTout) blTout.onclick = () => { sxState.blTout = !sxState.blTout; livresState.page = 1; pageFocus = 'sa-brouillard'; drawLivres(root, dossier); };
    // (1.212.0) « Guides » : la grille au clavier, le choix du guide ouvert.
    const gd = $('#sx-guides', el); if (gd) gd.onclick = () => { sxState.mode = 'km'; drawLivres(root, dossier); const g = $('#sa-guide'); if (g) { g.focus(); g.scrollIntoView({ block: 'center' }); if (typeof g.showPicker === 'function') { try { g.showPicker(); } catch { /* sans geste direct : le champ a le curseur */ } } } };
    // « + Ajouter une ligne » (T-32) : le clavier reste le chemin rapide (Entrée sur la dernière
    // ligne), la souris cesse d'être un cul-de-sac — chaque ligne offrait déjà son « ✕ ».
    const aj = $('#sa-ajouter', el);
    if (aj) aj.onclick = () => { p.lignes.push(ligneVide()); redessinerLignes({ i: p.lignes.length - 1, k: 'compte' }); };

    brancherLignes();
    majSolde();

    // Les actions d'un brouillard : une seule porte par ligne (règle 7.29.0), et chaque action
    // porte une phrase entière.
    bindRowMenus(el, cle => {
      if (String(cle).startsWith('A:')) return actionsAbonnement(root, dossier, cle);
      if (!String(cle).startsWith('B:')) return [];
      const e = ecritureDuLivre(s.livre, String(cle).slice(2));
      return e ? actionsEcriture(root, dossier, e) : [];
    });
  }

  // Une écriture rangée, reprise dans la grille. Les montants redeviennent du TEXTE : la grille est
  // faite de champs, et un zéro affiché « 0 » dans une colonne vide se retaperait à chaque pièce.
  const pieceDepuis = e => ({
    id: e.id, date: e.date, journal: e.journal, piece: e.piece, libelle: e.libelle,
    pieceJointe: e.pieceJointe || null,
    // Le tiers et le lettrage de chaque ligne voyagent avec elle, sans case à l'écran : reprise dans
    // la grille puis enregistrée, une ligne de règlement client perdait son tiers (10.14.1).
    lignes: (e.lignes || []).map(l => ({
      compte: l.compte, libelle: l.libelle,
      debit: montantChamp(l.debit), credit: montantChamp(l.credit),
      tiers: l.tiers || '', tiersId: l.tiersId || null, lettre: l.lettre || ''
    })).concat([ligneVide()])
  });

  // (CABSAISIE-15) « Dire ce que c'est… » : la ligne mise au compte d'attente remonte dans la grille, le curseur sur le
  // compte du 471 — on tape le bon compte, rien d'autre ne bouge (la reprise garde le rapprochement, § 1.386.3), et
  // « · en attente » part avec le 471 (ecritureSaisie). Une pièce en cours d'un AUTRE dossier se gare, comme ailleurs.
  // Une pièce reprise d'une écriture s'ouvre dans la grille VISIBLE : un mois qui a des pièces reçues les montre face à
  // leur fiche, un mois vide montre sa carte « Une écriture à la main » — la grille restait cachée dessous, et la pièce
  // reprise y tombait sans que rien ne s'affiche.
  const montrerLaGrille = () => { sxState.mode = 'km'; sxState.grille = true; sxState.mainVide = moisSx(); };
  // « Une écriture », depuis n'importe quelle page. Dans la comptabilité de ce dossier, c'est le bouton de la page : il dit
  // aussi pourquoi quand l'exercice est clos ou sans livre. Ailleurs, la saisie s'ouvre et la grille se montre en arrivant.
  function uneEcriture(dossierId) {
    const ici = /^#\/dossier\/([^/]+)\/comptabilite/.exec(location.hash), b = ici && decodeURIComponent(ici[1]) === dossierId ? $('#cp-ecrire') : null;
    if (b) { b.click(); const c = $('#sa-piece'); if (c && (document.activeElement || {}).id === 'sa-date') c.focus({ preventScroll: true }); return; }
    saisieState.versGrille = { id: dossierId, jusqua: Date.now() + 15_000 };
    location.hash = `#/dossier/${encodeURIComponent(dossierId)}/comptabilite/saisie`;
  }
  function direCeQueCest(root, dossier, e) {
    if (saisieState.dossierId && saisieState.dossierId !== dossier.id && pieceEnCours(saisieState.piece)) saisieState.enAttente[saisieState.dossierId] = saisieState.piece;
    const p = pieceDepuis(e);
    const i = p.lignes.findIndex(l => litRoleCl(livresState.livre, 'attente')(l.compte));
    saisieState.dossierId = dossier.id;
    saisieState.piece = p;
    montrerLaGrille();
    // Elle vaut deux secondes : la grille peut se redessiner une seconde fois en arrivant (le livre relu), et le curseur
    // posé au premier dessin partirait avec lui.
    saisieState.focusApres = { i: Math.max(0, i), k: 'compte', jusqua: Date.now() + 2000 };
    allerSousOnglet(root, dossier, 'saisie');
  }

  async function supprimerBrouillard(root, dossier, e) {
    const ok = await confirmDialog('Supprimer ce brouillard ?',
      `<p>${esc(e.journal)} ${esc(e.piece || '(sans pièce)')} du ${esc(fmtJour(e.date))}.</p>${ceQuellePorte(e, 'il')}<p>Il n'a pas de numéro : il ne laissera aucun trou dans la numérotation, et rien n'en restera.</p>`,
      'Supprimer', true);
    if (!ok) return;
    try {
      const r = await api.supprimerEcriture(dossier.id, livresState.annee, e.id);
      livresState.livre = r.livre;
      if (saisieState.piece && saisieState.piece.id === e.id) saisieState.piece = null;
      toast('Brouillard supprimé.');
      drawLivres(root, dossier);
    } catch (err) { await infoDialog('Suppression impossible', plainError(err)); }
  }

  async function joindreJustificatif(root, dossier, ecritureId) {
    const s = livresState;
    // Sans écriture rangée, on joint à la pièce EN COURS : le justificatif se regarde pendant qu'on
    // saisit, pas après (règle 8.5.1, apprise sur l'app entreprise). Il faut donc l'enregistrer
    // d'abord, et on le dit.
    let id = ecritureId;
    if (!id) {
      if (!saisieState.piece || !saisieState.piece.id) {
        // (CABSAISIE-9) Le refus se dit AVANT la question : sur une grille vide, « Enregistrer d'abord ? » s'ouvrait, puis
        // « Cette écriture n'entre pas ». Le même verdict que les boutons de la grille, et une seule fenêtre.
        const v0 = verdictSaisie(saisieState.piece || pieceVide(), (s.livre.plan || []).map(c => c.compte));
        if (!v0.ok) { await infoDialog('Rien à joindre pour l\'instant', 'Un justificatif se range avec son écriture : tape-la d\'abord, puis joins-le.\n\n' + v0.motifs.join('\n')); return; }
        const suite = await confirmDialog('Enregistrer d\'abord ?',
          '<p>Un justificatif se range avec une écriture. Celle-ci n\'est pas encore enregistrée.</p><p>Je l\'enregistre en brouillard, puis j\'ouvre le sélecteur de fichier — elle reste modifiable.</p>',
          'Enregistrer et joindre');
        if (!suite) return;
        const ecr = ecritureSaisie(saisieState.piece);
        const v = verdictSaisie(saisieState.piece, (s.livre.plan || []).map(c => c.compte));
        if (!v.ok) { await infoDialog('Cette écriture n\'entre pas', v.motifs.join('\n')); return; }
        try {
          const res = await api.saisir(dossier.id, s.annee, ecr);
          s.livre = res.livre; saisieState.piece.id = res.id; id = res.id;
        } catch (e) { await infoDialog('Enregistrement impossible', plainError(e)); return; }
      } else id = saisieState.piece.id;
    }
    // (1.375.1) En ligne, le fichier va au CLASSEUR du dossier, au mois de l'écriture, joint à elle du même geste : le
    // bouton appelait un geste que le Cabinet en ligne n'avait pas (« Justificatif impossible », partout — issue 11).
    const f = await choisirJustificatif();
    if (!f) return;
    try {
      const e = ((s.livre && s.livre.ecritures) || []).find(x => x.id === id) || saisieState.piece || {};
      const periode = /^\d{4}-\d{2}/.test(String(e.date || '')) ? String(e.date).slice(0, 7) : null;
      const doc = await api.classeur.deposer(dossier.id, { rubrique: 'piece', periode, titre: f.name, provenance: 'la Saisie du cabinet' }, f);
      await api.classeur.classer(dossier.id, doc.id, true, 'jointe', id);
      clState.docs.delete(dossier.id); clState.livres.delete(`${dossier.id}:${s.annee}`); clState.just.clear();
      if (saisieState.piece && saisieState.piece.id === id) saisieState.piece.pieceJointe = f.name;
      toast(`« ${f.name} » est joint à l'écriture : il est au classeur du dossier${periode ? `, en ${K.monthLabel(periode)}` : ''}.`);
      drawLivres(root, dossier);
    } catch (e) { await infoDialog('Justificatif impossible', plainError(e)); }
  }
  // Le fichier se choisit dans la fenêtre du système ; fermée sans rien choisir, rien ne se passe.
  function choisirJustificatif() {
    return new Promise(fini => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = '.pdf,image/*'; i.id = 'sa-justif-fichier'; i.hidden = true;
      document.body.appendChild(i);
      const rendre = f => { i.remove(); fini(f); };
      i.addEventListener('change', () => rendre((i.files && i.files[0]) || null));
      i.addEventListener('cancel', () => rendre(null));
      i.click();
    });
  }

  // Valider un lot. On DIT d'abord combien de pièces sont concernées : « valider » est irréversible,
  // et un bouton qui en validerait trente sans le dire serait un piège.
  async function validerUnLot(root, dossier, filtre) {
    const s = livresState;
    const toutes = (s.livre.ecritures || []).filter(e => e.statut === 'brouillard'
      && (!filtre.journal || e.journal === filtre.journal)
      && (!filtre.mois || String(e.date || '').slice(0, 7) === filtre.mois) && String(e.date || '') <= K.today());
    // (1.220.0, épreuve d'un mois) Une écriture dont la date est demandée au client reste au brouillard : validée, elle ne
    // changerait plus de mois, et la demande deviendrait sans objet.
    const enDemande = toutes.filter(e => achatSx(e) && dateDemandeeSx(dossier, e));
    const cibles = toutes.filter(e => !enDemande.includes(e));
    if (!cibles.length) { await infoDialog('Rien à valider', enDemande.length ? `${enDemande.map(e => e.piece || e.libelle).join(', ')} : sa date est demandée au client ; elle se validera une fois corrigée.` : 'Aucune écriture en brouillard ne correspond.'); return; }
    // (1.217.0, maquette) « de septembre » : l'exercice est déjà dans la page.
    const quoi = filtre.tout ? 'du brouillard' : filtre.journal ? `du journal ${filtre.journal}` : String(filtre.mois).slice(0, 4) === String(s.annee) ? deMois(filtre.mois) : KC.deMois(moisLabelCourt(filtre.mois));
    // L'accord suit le nombre (10.12.0, vu au test humain) : « Chacune… Celles qui… » sous « Valider
    // 1 écriture » se lisait comme un modèle de phrase qu'on n'a pas fini de remplir.
    const une = cibles.length === 1;
    // (plateforme) 1.125.0 — un achat du client sans justificatif se dit avant de valider (revue du mois d'un client,
    // point 8) : on peut valider quand même, ou le demander d'abord depuis la ligne.
    const sansJustif = cibles.filter(e => e.justifClient === false);
    const avert = sansJustif.length ? `<p class="small" id="lot-sans-justif"><b>${sansJustif.length > 1 ? `${sansJustif.length} achats du client n'ont pas de justificatif` : 'Un achat du client n\'a pas de justificatif'}</b> : ${sansJustif.slice(0, 5).map(e => esc(e.piece || e.libelle || '—')).join(', ')}${sansJustif.length > 5 ? '…' : ''}. Tu peux valider quand même, ou le lui demander d'abord (le menu de la ligne, « Demander le justificatif »).</p>` : '';
    // (1.390.385, N17) Deux factures qui se ressemblent (l'une dans ce lot) se nomment : une fois validée, la TVA prise deux
    // fois ne se rend que par une écriture de plus.
    const vues = new Set();
    const doubles = cibles.filter(e => achatSx(e) && !e.contrepasseDe).flatMap(e => {
      const l = ligne40Sx(e) || {}, avoir = !(mtSx(l.credit) > 0);
      return memesAchatsSx({ four: nomTiersSx(e), numero: e.piece, ttc: avoir ? mtSx(l.debit) : ttcSx(e), date: e.date, sauf: e.id, avoir }).slice(0, 1)
        .filter(o => { const c = [e.id, o.e.id].sort().join('|'); if (vues.has(c)) return false; vues.add(c); return true; }).map(o => [e, o.e]);
    });
    const avertDouble = doubles.length ? `<div class="bandeau ambre lot-cas" id="lot-doubles">${EC_IC.alerte}<span class="txt"><b>${doubles.length > 1 ? `${doubles.length} achats ressemblent` : 'Un achat ressemble'} à un autre du livre</b><span>${doubles.slice(0, 5).map(([a, b]) => `${esc(a.piece || a.libelle || '—')} et ${esc(b.piece || b.libelle || '—')} (${esc(nomTiersSx(b))}, ${esc(dtSx(ttcSx(b)))} DT, le ${esc(jjmm(b.date))})`).join(' ; ')}${doubles.length > 5 ? '…' : ''}. La même facture saisie deux fois compterait sa TVA deux fois.</span></span></div>` : '';
    // (1.212.0, S8) La fenêtre LISTE ce qu'elle valide (pièce, libellé, montant), dit les cas à part (le compte d'attente),
    // et vérifie AVANT : l'équilibre de chacune, aucun mois déposé. Le bouton dit combien.
    const fausses = cibles.filter(e => !KC.soldeDeLignes(e.lignes).equilibre);
    const decl = lireLivreFd(s.livre).decl;
    const deposes = cibles.filter(e => decl[String(e.date || '').slice(0, 7)] && decl[String(e.date || '').slice(0, 7)].deposee);
    const enAttente = cibles.filter(attenteBl);
    const qui = prenomCl(dossier.contact) || 'le client';
    const liste = `<div class="lot-l-w"><table class="list compact lot-l" id="lot-liste"><tbody>${cibles.slice(0, 12).map(e => `<tr><td class="nw mono">${esc(e.piece || '—')}</td><td>${esc(e.libelle || '')}</td><td class="r nw">${esc(montant(KC.soldeDeLignes(e.lignes).debit))}</td></tr>`).join('')}${cibles.length > 12 ? `<tr><td colspan="3" class="muted small">et ${pl(cibles.length - 12, 'autre')}</td></tr>` : ''}</tbody></table></div>`;
    // (1.217.0, maquette « valider ») Le compte d'attente en encadré ambre : ce qui arrive après, sans rien modifier.
    const cas = enAttente.length ? `<div class="bandeau ambre lot-cas" id="lot-attente">${EC_IC.alerte}<span class="txt"><b>${esc(enAttente.slice(0, 3).map(e => e.piece || e.libelle || '—').join(', '))}${enAttente.length > 3 ? '…' : ''} ${enAttente.length > 1 ? 'passent' : 'passe'} par le compte d'attente</b><span>${enAttente.length > 1 ? 'Validées, elles y restent' : 'Validée, elle y reste'} jusqu'à ce que ${dossier.manual ? 'tu saches ce que c\'est' : `${esc(qui)} dise ce que c'est`} ; « Imputer » ${enAttente.length > 1 ? 'les corrigera' : 'la corrigera'} par une écriture, sans ${enAttente.length > 1 ? 'les' : 'la'} modifier.</span></span></div>` : '';
    const verif = !fausses.length && !deposes.length
      ? `<p class="small lot-ok" id="lot-verif">${une ? 'Elle est équilibrée et ne tombe pas sur un mois déposé.' : 'Toutes sont équilibrées ; aucune ne tombe sur un mois déposé.'}</p>`
      : `<p class="small" id="lot-verif">${fausses.length ? `${pl(fausses.length, 'ne tombe pas juste', 'ne tombent pas juste')}` : ''}${fausses.length && deposes.length ? ' ; ' : ''}${deposes.length ? `${pl(deposes.length, 'tombe sur un mois déposé', 'tombent sur un mois déposé')}` : ''} : ${fausses.length ? (fausses.length + deposes.length > 1 ? 'elles ne seront pas validées, et te seront nommées' : 'elle ne sera pas validée, et te sera nommée') : (deposes.length > 1 ? 'la question suivante te demandera si elles se valident aussi' : 'la question suivante te demandera si elle se valide aussi')}.</p>`;
    const ok = await confirmDialog(`Valider ${une ? 'l\'écriture' : `les ${cibles.length} écritures`} ${quoi} ?`,
      `<div class="lot-fen">${liste}${enDemande.length ? `<div class="bandeau ambre lot-cas" id="lot-demande">${EC_IC.alerte}<span class="txt"><b>${esc(enDemande.map(e => e.piece || e.libelle || '—').join(', '))} ${enDemande.length > 1 ? 'restent' : 'reste'} au brouillard</b><span>${enDemande.length > 1 ? 'Leur date est demandée' : 'Sa date est demandée'} ${esc(aQui(prenomCl(dossier.contact) || 'le client'))} : ${enDemande.length > 1 ? 'validées, elles ne changeraient' : 'validée, elle ne changerait'} plus de mois.</span></span></div>` : ''}${avertDouble}${cas}${une
        ? '<p class="small muted lot-regle">Une écriture validée reçoit son numéro et ne se modifie plus : une erreur se contre-passe.</p>'
        : '<p class="small muted lot-regle">Chacune reçoit son numéro et ne se modifie plus : une erreur se contre-passe.</p>'}${verif}${avert}</div>`,
      une ? 'Valider l\'écriture' : `Valider les ${cibles.length} écritures`);
    if (!ok) return;
    // (1.390.92, revue du 30/11, UXC-6) La fenêtre promet que les écritures d'un mois DÉPOSÉ restent au brouillard : elles
    // partaient quand même dans le lot, se validaient et se numérotaient dans un mois déjà déclaré. Elles ne partent plus,
    // et le compte rendu les nomme avec les refusées du serveur.
    // (1.390.249, essai A du 02/01/2029) UNE règle pour le lot et pour l'écriture seule. Le lot refusait toujours une
    // écriture d'un mois déposé, « Valider cette écriture » l'acceptait sans un mot : les écritures nées après le dépôt
    // (un relevé rapproché plus tard, un complément) restaient au brouillard pour toujours, et l'exercice ne se clôturait
    // plus. Le lot DEMANDE : validées, elles entrent au livre de leur mois (le complément de la déclaration les reprend
    // si elles portent de la TVA) ; laissées, elles restent au brouillard et se nomment.
    const aussi = deposes.length ? await confirmDialog(deposes.length > 1 ? `${deposes.length} écritures tombent sur un mois déjà déposé` : 'Une écriture tombe sur un mois déjà déposé',
      `<div id="lot-deposes"><p>${esc([...new Set(deposes.map(e => cap(moisLong(String(e.date || '').slice(0, 7)))))].join(', '))} : ${phraseMoisDepose(deposes)}</p>
       <p class="small muted">${esc(deposes.slice(0, 6).map(e => e.piece || e.libelle || '—').join(', '))}${deposes.length > 6 ? '…' : ''}</p></div>`,
      deposes.length > 1 ? 'Les valider aussi' : 'La valider aussi', false, 'Laisser au brouillard') : false;
    const aValider = aussi ? cibles : cibles.filter(e => !deposes.includes(e));
    const gardees = (aussi ? [] : deposes).map(e => ({ journal: e.journal, piece: e.piece, date: e.date,
      motif: `${cap(moisLong(String(e.date || '').slice(0, 7)))} est déjà déclaré : elle reste au brouillard (une écriture validée ne changerait plus la déclaration déposée)` }));
    if (!aValider.length) { await infoDialog('Validation', [`${pl(gardees.length, 'écriture reste', 'écritures restent')} au brouillard :`, ...gardees.slice(0, 10).map(x => `  • ${x.journal} ${x.piece || '(sans pièce)'} du ${fmtJour(x.date)} : ${x.motif}`)].join('\n')); return; }
    try {
      const r0 = await api.validerLot({ dossierId: dossier.id, annee: s.annee, journal: filtre.journal, mois: filtre.mois, ids: aValider.map(e => e.id) });
      const r = { ...r0, refusees: [...(r0.refusees || []), ...gardees] };
      s.livre = r.livre;
      // Les numéros pris se DISENT : c'est ce que le comptable reporte sur la pièce papier, et « 3
      // écritures validées » l'obligeait à rouvrir le journal pour les lire (vu au test humain).
      const nums = r.validees.map(x => Number(x.numero)).filter(n => n > 0).sort((a, b) => a - b);
      const plage = !nums.length ? '' : nums.length === 1 ? ` sous le n° ${nums[0]}`
        : nums[nums.length - 1] - nums[0] === nums.length - 1 ? ` sous les n° ${nums[0]} à ${nums[nums.length - 1]}`
          : ` sous les n° ${nums.join(', ')}`;
      const lignes = [`${pl(r.validees.length, 'écriture validée', 'écritures validées')}${plage}.`];
      if (r.refusees.length) {
        // L'accord suit le nombre, et la date s'écrit comme à l'écran (U-28) : « 1 écriture n'est pas
        // entrée — elles restent en brouillard », « du 2026-08-31 », vus en relisant ce message.
        const plus = r.refusees.length > 1;
        lignes.push(`${pl(r.refusees.length, 'écriture n\'est pas entrée', 'écritures ne sont pas entrées')} — ${plus ? 'elles restent' : 'elle reste'} en brouillard :`);
        r.refusees.slice(0, 10).forEach(x => lignes.push(`  • ${x.journal} ${x.piece || '(sans pièce)'} du ${fmtJour(x.date)} : ${x.motif}`));
      }
      if (r.refusees.length) await infoDialog('Validation', lignes.join('\n'));
      else {
        // (plateforme) 1.131.0 — tout est entré : ce qui reste au brouillard des mois validés, tous journaux confondus, ou
        // l'étape suivante (revue du mois d'un client, point 18 : la validation finissait sur une fenêtre à fermer).
        const mois = new Set(cibles.map(e => String(e.date || '').slice(0, 7)));
        const reste = (s.livre.ecritures || []).filter(e => e.statut === 'brouillard' && mois.has(String(e.date || '').slice(0, 7))).length;
        const deQuand = mois.size === 1 ? KC.deMois(moisLabelCourt([...mois][0])) : 'de ces mois';
        toast(`${lignes[0]} ${reste ? `${pl(reste, 'autre reste', 'autres restent')} au brouillard ${deQuand}.`
          : `Prochaine étape : la déclaration, dans « Déclarer et clôturer ».`}`);
      }
      drawLivres(root, dossier);
      majAValider(dossier);
    } catch (e) { await infoDialog('Validation impossible', plainError(e)); }
  }

  // ---------------------------------------------------------------- les abonnements (9.3.0)
  //
  // Un abonnement = un guide + une périodicité. Il vit sur le DOSSIER : un loyer appartient à un
  // client, pas au cabinet. Il génère EN BROUILLARD, jamais une validée d'office — une écriture que
  // personne n'a regardée ne doit pas engager la signature du comptable.
  function dessinerAbonnements(root, dossier) {
    const box = $('#d-abos', root);
    if (!box) return;
    const abos = dossier.abonnements || [];
    const guides = K.guidesDuDossier(S, dossier);
    if (!guides.length) {
      // (plateforme) 1.76.0 — « abonnement » se lisait comme celui de SkanFact (recette du 20/10/2026) : une écriture qui revient.
      box.innerHTML = `<div class="sa-vide">Une écriture qui revient s'appuie sur un guide d'écritures, et il n'y en a aucun pour l'instant.</div>
        <div class="modal-actions"><button type="button" class="btn" id="ab-guides">Écrire un premier guide…</button></div>`;
      const b = $('#ab-guides', box);
      if (b) b.onclick = () => versReglages('pan-guides', null, { hash: location.hash, nom: `la saisie ${/^[aeiouhéèAEIOUHÉÈ]/.test(dossier.name || '') ? 'd\'' : 'de '}${dossier.name || 'ce dossier'}` });
      return;
    }
    // (1.390.127, revue du 30/11, CABSAISIE-12) Une occurrence de la période validée ne se génère pas (la génération la passe
    // et la nomme) : la compter « à générer » faisait une ligne qui ne retombait jamais. Elle se dit à part, à la main.
    const vj = String(((livresState.livre || {}).exercice || {}).valideJusqua || '');
    // (1.390.493) En janvier, sur l'exercice qui finit, le loyer de janvier se comptait « à générer » : « Générer ce qui manque » restait, et
    // un clic n'écrivait rien. Une occurrence d'un autre exercice se dit à part, avec son année.
    const { du: exDu = '', au: exAu = '' } = (livresState.livre || {}).exercice || {};
    const aGenerer = a => { const tout = KC.occurrencesAGenerer(a, K.today()), o = tout.filter(d => d >= exDu && !(exAu && d > exAu)), v = vj ? o.filter(d => d <= vj).length : 0; return { reste: o.length - v, validees: v, autres: tout.filter(d => !o.includes(d)) }; };
    box.innerHTML = `${abos.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
        <th>Nom</th><th>Guide</th><th class="nw">Depuis</th><th class="nw">Tous les</th>
        <th class="r nw">Montant</th><th class="nw">État</th><th></th></tr></thead>
      <tbody>${abos.map(a => {
        const g = guides.find(x => x.id === a.guideId);
        const { reste, validees, autres } = aGenerer(a);
        const aLaMain = validees ? `${pl(validees, 'mois')} en période validée, à passer à la main` : '';
        const ailleurs = a.actif && autres.length ? `<div class="small muted">${pl(autres.length, 'mois')} à générer dans le livre de ${[...new Set(autres.map(d => d.slice(0, 4)))].join(' et ')}</div>` : '';
        return `<tr data-ab="${esc(a.id)}">
          <td>${esc(a.nom || '')}</td>
          <td>${g ? esc(g.nom) : '<span class="err-inline">guide supprimé</span>'}</td>
          <td class="nw">${esc(a.depuis ? fmtJour(a.depuis) : '—')}</td>
          <td class="nw">${a.tousLesMois > 1 ? `${a.tousLesMois} mois` : 'mois'}</td>
          <td class="r nw">${esc(montant(Number(a.montant) || 0))}</td>
          <td class="nw">${!a.actif ? '<span class="muted">suspendu</span>' : reste ? `<b>${pl(reste, 'à générer', 'à générer')}</b>${aLaMain ? `<div class="small muted">${aLaMain}</div>` : ''}` : aLaMain ? `<span class="muted">${aLaMain}</span>` : '<span class="muted">à jour</span>'}${ailleurs}</td>
          ${RowMenu.cellule('A:' + a.id, '')}</tr>`;
      }).join('')}</tbody></table></div>`
      : `<div class="sa-vide">Aucune écriture qui revient. C'est ce qui évite de ressaisir le loyer tous les mois.</div>`}
      <div class="modal-actions">
        ${abos.some(a => a.actif && aGenerer(a).reste)
          ? '<button type="button" class="btn btn-primary" id="ab-gen">Générer ce qui manque</button>' : ''}
        <button type="button" class="btn" id="ab-new">Nouvelle écriture qui revient…</button></div>`;
    const nw = $('#ab-new', box); if (nw) nw.onclick = () => abonnementForm(root, dossier, null);
    const gen = $('#ab-gen', box);
    if (gen) gen.onclick = () => genererAbonnements(root, dossier);
    // (plateforme) La saisie branche ses menus AVANT que ce panneau soit dessiné : ses lignes se
    // branchent ici, le panneau étant leur racine (une table d'actions par racine, 9.4.8).
    bindRowMenus(box, cle => actionsAbonnement(root, dossier, cle));
  }

  function actionsAbonnement(root, dossier, cle) {
    const a = (dossier.abonnements || []).find(x => x.id === String(cle).slice(2));
    if (!a) return [];
    return [
      { icon: 'modifier', label: 'Modifier cette écriture qui revient', hint: 'Son guide, son montant, sa période', run: () => abonnementForm(root, dossier, a) },
      a.actif
        ? { icon: 'pause', label: 'Suspendre cette écriture qui revient', hint: 'Elle cesse de se proposer', run: () => basculerAbo(root, dossier, a, false) }
        : { icon: 'reprendre', label: 'Reprendre cette écriture qui revient', hint: 'Elle recommence à se proposer', run: () => basculerAbo(root, dossier, a, true) },
      // (1.384.9, issue 11, CABSAISIE-12) « Supprimer » n'était que dans la fenêtre « Modifier » : il est aussi au menu.
      { icon: 'supprimer', label: 'Supprimer cette écriture qui revient', hint: 'Ce qu\'elle a déjà créé reste dans le livre', danger: true, run: () => supprimerAbo(root, dossier, a) }
    ];
  }

  async function supprimerAbo(root, dossier, a) {
    const ok = await confirmDialog('Supprimer cette écriture qui revient ?',
      `<p>« ${esc(a.nom)} » ne se proposera plus.</p><p>Les écritures qu'elle a déjà créées ne bougent pas : elles vivent leur vie dans le livre.</p>`, 'Supprimer', true);
    if (!ok) return;
    try { S = await api.saveAbonnements(dossier.id, (dossier.abonnements || []).filter(x => x.id !== a.id)); toast('Écriture qui revient supprimée.'); render(); }
    catch (e) { toast(plainError(e), 'error'); }
  }

  async function basculerAbo(root, dossier, abo, actif) {
    const liste = (dossier.abonnements || []).map(a => a.id === abo.id ? { ...a, actif } : a);
    try {
      S = await api.saveAbonnements(dossier.id, liste);
      // (plateforme) 1.77.0 — le même nom que son titre et son menu (1.76.0 : « Écritures qui reviennent »).
      toast(actif ? 'Écriture qui revient reprise.' : 'Écriture qui revient suspendue.');
      render();
    } catch (e) { toast(plainError(e), 'error'); }
  }

  let generationAbos = false;
  async function genererAbonnements(root, dossier) {
    // (1.385.0, issue 11, CABSAISIE-12) Un double clic lançait deux générations : la seconde répondait « 0 écriture
    // créée » par-dessus la première, qui en avait créé une. Une seule à la fois, et le bouton le montre.
    if (generationAbos) return;
    generationAbos = true;
    const bouton = $('#ab-gen', root); if (bouton) bouton.disabled = true;
    const annee = livresState.annee || String(new Date().getFullYear());
    try {
      const r = await api.genererAbonnements({ dossierId: dossier.id, annee, jusquA: K.today() });
      livresState.livre = r.livre;
      await refresh(); // (1.390.493) les mois écrits se notent sur la fiche : sans la relire, la ligne disait encore « à générer »
      const lignes = [r.crees ? `${pl(r.crees, 'écriture créée', 'écritures créées')} en brouillard.` : 'Rien de plus à générer : ce qui était dû est déjà au brouillard ou au livre.'];
      if (r.crees) lignes.push('Elles n\'ont pas de numéro : relis-les, puis valide-les.');
      // (1.385.7 ; 11-12) Ce que la période validée a retenu se nomme, mois par mois.
      const retenues = r.validees || [];
      if (retenues.length) lignes.push(`${pl(retenues.length, 'occurrence tombe', 'occurrences tombent')} dans la période validée (${[...new Set(retenues.map(x => moisLong(x.slice(0, 7))))].join(', ')}) : ${retenues.length > 1 ? 'elles ne se sont pas écrites' : 'elle ne s\'est pas écrite'}. Si ${retenues.length > 1 ? 'elles manquent' : 'elle manque'} au livre, passe-${retenues.length > 1 ? 'les' : 'la'} à la main, à une date ouverte.`);
      if (r.horsExercice) lignes.push(`${pl(r.horsExercice, 'occurrence tombait', 'occurrences tombaient')} hors de l'exercice ${annee} : elles se génèreront dans le livre de leur année.`);
      if (r.sansGuide.length) lignes.push(`Guide introuvable pour : ${r.sansGuide.join(', ')}.`);
      await infoDialog('Écritures qui reviennent', lignes.join('\n\n'));
      render();
    } catch (e) { await infoDialog('Génération impossible', plainError(e)); }
    finally { generationAbos = false; const b2 = $('#ab-gen', root); if (b2) b2.disabled = false; }
  }

  // (1.385.7 ; issue 11, CABSAISIE-12) Le départ proposé d'une écriture qui revient : le premier jour ouvert — le
  // lendemain de la période validée, sinon le 1er janvier de l'exercice ouvert à l'écran.
  function premierJourOuvertSa() {
    const ex = ((livresState.livre || {}).exercice) || {}, vj = String(ex.valideJusqua || '');
    const debut = `${livresState.annee || new Date().getFullYear()}-01-01`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vj) || vj < debut) return debut;
    const d = new Date(vj + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }

  function abonnementForm(root, dossier, abo) {
    const guides = K.guidesDuDossier(S, dossier);
    const a = abo ? { ...abo } : {
      id: '', nom: '', guideId: (guides[0] || {}).id || '', actif: true,
      depuis: premierJourOuvertSa(), jusqua: '', tousLesMois: 1, montant: 0, piece: '', libelle: '', faites: []
    };
    modal(
      `<h2>${abo ? 'Modifier l\'écriture qui revient' : 'Nouvelle écriture qui revient'}</h2>
       <div class="grid-2">
         <label class="field obligatoire">${lbl('Nom', 'sa.abNom')}<input type="text" id="ab-nom" value="${esc(a.nom)}" placeholder="Loyer du local"></label>
         <label class="field obligatoire">${lbl('Guide', 'sa.abGuide')}<select id="ab-guide">${guides.map(g => `<option value="${esc(g.id)}" ${a.guideId === g.id ? 'selected' : ''}>${esc(g.nom)}</option>`).join('')}</select></label>
         <label class="field narrow obligatoire">${lbl('Depuis', 'sa.abDepuis')}<input type="date" id="ab-depuis" value="${esc(a.depuis)}"></label>
         <label class="field narrow">${lbl('Jusqu\'à', 'sa.abJusqua')}<input type="date" id="ab-jusqua" value="${esc(a.jusqua || '')}"></label>
         <label class="field narrow">${lbl('Tous les (mois)', 'sa.abPas')}<input type="number" id="ab-pas" min="1" max="12" value="${Number(a.tousLesMois) || 1}"></label>
         <label class="field narrow obligatoire">${lbl('Montant (DT)', 'sa.abMontant')}<input type="text" id="ab-montant" class="num montant" inputmode="decimal" value="${esc(montantChamp(a.montant))}"></label>
         <label class="field">${lbl('Préfixe de pièce', 'sa.abPiece')}<input type="text" id="ab-piece" value="${esc(a.piece || '')}" placeholder="LOYER"></label>
         <label class="field">${lbl('Libellé', 'sa.abLibelle')}<input type="text" id="ab-libelle" value="${esc(a.libelle || '')}" placeholder="Loyer du local"></label>
       </div>
       <p class="muted small">La génération crée les écritures manquantes <strong>en brouillard</strong>, jusqu'à aujourd'hui. Relancer ne double rien : les mois déjà générés sont retenus.</p>
       <div class="modal-actions">
         ${abo ? '<button class="btn btn-danger" id="ab-sup">Supprimer</button>' : ''}
         <button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (layer, close) => {
        $('#no', layer).onclick = close;
        const ecrire = async liste => {
          try { S = await api.saveAbonnements(dossier.id, liste); close(); render(); toast('Écriture qui revient enregistrée.'); }
          catch (e) { toast(plainError(e), 'error'); }
        };
        const sup = $('#ab-sup', layer);
        if (sup) {
          sup.onclick = async () => {
            const ok = await confirmDialog('Supprimer cette écriture qui revient ?',
              `<p>« ${esc(a.nom)} » ne se proposera plus.</p><p>Les écritures qu'elle a déjà créées ne bougent pas : elles vivent leur vie dans le livre.</p>`, 'Supprimer', true);
            if (ok) ecrire((dossier.abonnements || []).filter(x => x.id !== a.id));
          };
        }
        $('#ok', layer).onclick = () => {
          const nom = $('#ab-nom', layer).value.trim();
          if (!nom) return refus($('#ab-nom', layer), 'Donne-lui un nom : c\'est lui que tu liras dans la liste (« Loyer du local »).');
          const depuis = $('#ab-depuis', layer).value;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(depuis)) return refus($('#ab-depuis', layer), 'Il faut une date de départ : c\'est elle qui dit à partir de quel mois générer.');
          const montant = lireMontant($('#ab-montant', layer).value);
          if (!Number.isFinite(montant) || montant <= 0) return refus($('#ab-montant', layer), 'Le montant doit être un nombre positif : c\'est lui que le guide répartit.');
          const neuf = {
            ...a, nom, guideId: $('#ab-guide', layer).value, depuis,
            jusqua: $('#ab-jusqua', layer).value || '',
            tousLesMois: Math.max(1, Number($('#ab-pas', layer).value) || 1),
            montant, piece: $('#ab-piece', layer).value.trim(), libelle: $('#ab-libelle', layer).value.trim(),
            actif: a.actif !== false
          };
          if (!neuf.id) neuf.id = 'a' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
          const autres = (dossier.abonnements || []).filter(x => x.id !== neuf.id);
          ecrire(autres.concat([neuf]));
        };
      }
    );
  }

  // ---------------------------------------------------------------- la recherche (SPEC-UI-CAB-013)
  //
  // Chercher dans TOUT le journal de l'exercice, pas seulement dans la période affichée : on cherche
  // justement parce qu'on ne sait plus quand c'était. Le moteur est `compta.chercherEcritures` —
  // pur, testé, et il lit aussi bien un libellé qu'un montant.
  const rechState = { q: '', journal: '', statut: '' };

  function vueRecherche(/* lignes */) {
    const s = livresState;
    if (!s.livre) return '<div class="empty">La recherche a besoin d\'un livre.</div>';
    const trouvees = rechState.q.trim() || rechState.journal || rechState.statut
      // 1.352.0 — la recherche rend TOUT ce qui correspond, et se feuillette : « limité aux 200 premières, précise ta
      // recherche » cachait la 201e — celle qu'on cherchait, un jour sur deux, quand on cherche un journal entier.
      ? KC.chercherEcritures(s.livre, rechState.q, { journal: rechState.journal, statut: rechState.statut, max: 1e9 })
      : [];
    const pied = pagerBar(trouvees.length, s, 'écriture');
    const total = (s.livre.ecritures || []).length;
    return `<div class="filters mb">
        <input type="search" id="re-q" placeholder="Pièce, tiers, libellé, compte, numéro, montant…" value="${esc(rechState.q)}" style="min-width:280px">
        <select id="re-journal" aria-label="Le journal"><option value="">Tous les journaux</option>${(s.livre.journaux || []).map(j => `<option value="${esc(j.code)}" ${rechState.journal === j.code ? 'selected' : ''}>${esc(j.code)}</option>`).join('')}</select>
        <select id="re-statut" aria-label="L'état des écritures"><option value="">Brouillard et validées</option>
          <option value="brouillard" ${rechState.statut === 'brouillard' ? 'selected' : ''}>Brouillard seulement</option>
          <option value="validee" ${rechState.statut === 'validee' ? 'selected' : ''}>Validées seulement</option>
          <option value="contrepassee" ${rechState.statut === 'contrepassee' ? 'selected' : ''}>Contre-passées</option></select>
      </div>
      ${!rechState.q.trim() && !rechState.journal && !rechState.statut
        ? `<div class="empty"><p>Tape ce que tu cherches.</p><p class="muted small">${pl(total, 'écriture')} dans le livre de ${esc(s.annee)}. Un montant se cherche aussi : « 1191 » trouve 1 191,450, « 1191,000 » ce montant exact.</p></div>`
        : !trouvees.length
          ? `<div class="empty"><p>Rien ne correspond.</p><p class="muted small">La recherche porte sur toute l'année, pas seulement sur la période affichée en haut.</p></div>`
          // « 1 écriture trouvée sur 49 écritures » répétait le mot des deux côtés du « sur » :
          // un bandeau « n sur N » se lit d'un coup d'oeil, c'est sa raison d'être (T-54).
          : `<div class="muted small mb">${pl(trouvees.length, 'écriture trouvée', 'écritures trouvées')} sur ${total}.</div>
        <div class="scroll-x"><table class="list compact"><thead><tr>
          <th class="r nw">N°</th><th class="nw">Date</th><th>Journal</th><th class="nw">Pièce</th><th>Libellé</th>
          <th class="r nw">Total</th><th class="nw">État</th><th></th></tr></thead>
        <tbody>${paginate(trouvees, s).map(e => {
          const t = KC.soldeDeLignes(e.lignes);
          return `<tr data-re="${esc(e.id)}" data-ecr="${esc(e.id)}" class="${e.statut === 'brouillard' ? 'br-ligne' : e.statut === 'contrepassee' ? 'cp-ligne' : ''}">
            <td class="r nw">${e.numero == null ? '—' : e.numero}</td><td class="nw">${esc(fmtJour(e.date))}</td>
            <td>${esc(e.journal)}</td><td class="nw">${esc(e.piece || '—')}${marqueJustif(e, e.pieceJointe)}</td>
            <td>${esc(e.libelle || '')}</td>
            <td class="r nw">${esc(montant(t.debit))}</td>
            <td class="nw">${e.statut === 'brouillard' ? '<i>brouillard</i>' : e.statut === 'contrepassee' ? 'contre-passée' : 'validée'}</td>
            ${RowMenu.cellule('R:' + e.id, '')}</tr>`;
        }).join('')}</tbody></table></div>${pied}`}`;
  }

  // Un champ de recherche redessiné à la frappe perd le curseur, et on n'y tape qu'une lettre
  // (7.17.0). On le rend À SA PLACE, sélection comprise — pas au bout : corriger une faute au milieu
  // d'un mot renvoyait le curseur à la fin. UNE fonction pour tous les champs : la parade était
  // recopiée à deux endroits, et le troisième (le livre-journal) l'avait oubliée.
  function sansPerdreLaFrappe(champ, redessin) {
    const id = champ.id, debut = champ.selectionStart, fin = champ.selectionEnd;
    redessin();
    const n = document.getElementById(id);
    if (!n) return;
    if (document.activeElement !== n) n.focus();
    try { n.setSelectionRange(debut, fin); } catch (_) { /* un champ sans sélection : rien à rendre */ }
  }

  function brancherRecherche(el, root, dossier) {
    const s = livresState;
    const q = $('#re-q', el);
    if (q) {
      // On redessine à la frappe, mais le champ de recherche est REMIS et le curseur replacé au
      // bout : sans ça on ne peut taper qu'une lettre (défaut 7.17.0).
      q.oninput = () => { rechState.q = q.value; s.page = 1; sansPerdreLaFrappe(q, () => drawLivres(root, dossier)); };
    }
    const j = $('#re-journal', el); if (j) j.onchange = () => { rechState.journal = j.value; s.page = 1; drawLivres(root, dossier); };
    const st = $('#re-statut', el); if (st) st.onchange = () => { rechState.statut = st.value; s.page = 1; drawLivres(root, dossier); };
    // (1.378.3) Un résultat s'ouvre : l'écriture entière, comme au journal et au grand livre.
    $$('tr[data-ecr]', el).forEach(tr => { tr.onclick = ev => { if (!ev.target.closest('button, a, input, select, .row-actions') && s.livre) voirEcriture(ecritureDuLivre(s.livre, tr.dataset.ecr)); }; });
    bindPager(el, () => drawLivres(root, dossier), s);
    bindRowMenus(el, cle => {
      if (!String(cle).startsWith('R:') || !s.livre) return [];
      const e = ecritureDuLivre(s.livre, String(cle).slice(2));
      if (!e) return [];
      return actionsEcriture(root, dossier, e);
    });
  }

  // Une écriture retrouvée par son identifiant, dans un index tenu une fois par livre. Chaque menu de
  // ligne la cherchait dans TOUT le livre : un lettrage de 1 700 lignes sur un livre de 12 000 pièces
  // faisait vingt millions de comparaisons, 1,2 s à chaque dessin (10.14.0, saturation). L'index se
  // refait dès que la liste change de taille ou d'objet ; une validation modifie l'écriture SUR
  // place, et l'index pointe sur ce même objet.
  const INDEX_LIVRE = new WeakMap();
  function indexDuLivre(livre) {
    const ec = (livre && livre.ecritures) || [];
    let x = livre ? INDEX_LIVRE.get(livre) : null;
    if (!x || x.ec !== ec || x.n !== ec.length) {
      x = { ec, n: ec.length, parId: new Map(ec.map(e => [e.id, e])), extournees: new Set(ec.filter(e => e.extourneDe).map(e => e.extourneDe)) };
      if (livre) INDEX_LIVRE.set(livre, x);
    }
    return x;
  }
  const ecritureDuLivre = (livre, id) => indexDuLivre(livre).parId.get(id) || null;

  // Les actions d'une écriture, à UN endroit. Elles sont les mêmes depuis la recherche, le
  // livre-journal et le brouillard — trois tables séparées auraient divergé au premier ajout, et
  // c'est exactement le défaut que la 7.29.0 a trouvé sur le devis déjà facturé.
  // (1.378.3, issue 9 CABDECLARER-6) L'écriture ENTIÈRE, d'un clic sur une de ses lignes : toutes ses lignes, leurs
  // comptes nommés, le tiers, la lettre, le total des deux colonnes et son état. C'est le geste de base d'un contrôle —
  // « d'où vient ce montant ? » — et aucun écran ne l'offrait : la Recherche ne montrait qu'un total, le grand livre une
  // ligne sans sa contrepartie. La fenêtre ne modifie rien ; ses gestes restent ceux du menu de la ligne.
  // (1.390.306, retour d'essai : « le détail de l'écriture EN-2026-0418 affiche "Aucun justificatif joint" alors que le
  // classeur montre la pièce jointe ») La pièce jointe à l'écriture DEPUIS LE CLASSEUR (une pièce reçue du client, ou un
  // document rangé par le cabinet) : son nom ; '' s'il n'y en a pas ; null tant que le classeur du dossier n'est pas lu.
  function jointeAuClasseur(did, ecr) {
    const D = clState.docs.get(did);
    const classees = clState.classeesDe === did ? clState.classees : null;
    const doc = ((D && D.documents) || []).find(x => !x.remplacePar && x.jointe === ecr);
    if (doc) return (doc.fichier && doc.fichier.nom) || doc.titre || 'un document du classeur';
    const p = (classees || []).find(x => x.jointe === ecr);
    if (p) return (p.fichier && p.fichier.nom) || 'la pièce reçue du client';
    return D && D.lu && classees ? '' : null;
  }
  function phraseJustif(e, duClasseur) {
    return e.pieceJointe ? `Justificatif joint au cabinet : ${esc(String(e.pieceJointe).split(/[\\/]/).pop())}.`
      : duClasseur ? `Justificatif joint depuis le classeur : ${esc(duClasseur)}.`
        : e.justifClient === true ? 'Justificatif joint par le client à son achat, dans SkanFact.'
          : duClasseur === null ? 'Justificatif : lecture du classeur…' : 'Aucun justificatif joint.';
  }
  function voirEcriture(e) {
    if (!e) return;
    const nom = nomDeCompte();
    const t = KC.soldeDeLignes(e.lignes || []);
    const etat = e.statut === 'brouillard' ? 'au brouillard, sans numéro' : e.statut === 'contrepassee' ? `contre-passée (n°\u00a0${e.numero || '—'})` : `validée, n°\u00a0${e.numero || '—'}${valideurSx(e) ? ` par ${esc(valideurSx(e))}${ancienSx(e.validePar) ? ' (qui a quitté le cabinet)' : ''}` : ''}`;
    const jl = ((livresState.livre && livresState.livre.journaux) || KC.JOURNAUX_PAR_DEFAUT).find(j => j.code === e.journal);
    // Le dossier de la page ouverte (le classeur, la saisie, les livres) : celui des Livres n'est pas posé ailleurs.
    const ici = /^#\/dossier\/([^/]+)/.exec(location.hash);
    const did = ici ? decodeURIComponent(ici[1]) : livresState.dossierId;
    const duClasseur = jointeAuClasseur(did, e.id);
    if (duClasseur === null && !e.pieceJointe && e.justifClient !== true) {
      const d = (S.dossiers || []).find(x => x.id === did);
      if (d) Promise.all([chargerDocsCl(d), chargerClasseesCl(d)]).then(() => {
        const el = document.getElementById('ve-justif');
        if (el && el.dataset.ecr === e.id && el.firstElementChild) el.firstElementChild.innerHTML = `${phraseJustif(e, jointeAuClasseur(did, e.id) || '')} `;
      }, () => undefined);
    }
    const justif = phraseJustif(e, duClasseur);
    return infoHtml(`${e.piece || '(sans référence)'} · ${fmtJour(e.date)}`,
      `<p class="small" id="ve-tete">Journal <b>${esc(e.journal || '')}</b>${jl && jl.libelle ? ` (${esc(jl.libelle)})` : ''} — écriture ${etat}.${e.libelle ? ` ${esc(e.libelle)}` : ''}</p>
       <div class="scroll-x"><table class="list compact" id="ve-lignes"><thead><tr><th class="nw">Compte</th><th>Intitulé</th><th>Tiers</th><th>Libellé</th><th class="r nw">Débit</th><th class="r nw">Crédit</th><th class="nw">Let.</th></tr></thead>
       <tbody>${(e.lignes || []).map(l => `<tr><td class="nw">${esc(l.compte)}</td><td>${esc(nom(l.compte, l.tiers) || '')}</td><td>${esc(l.tiers || '')}</td><td>${esc(l.libelle || e.libelle || '')}</td>
         <td class="r nw">${l.debit ? esc(montant(l.debit)) : ''}</td><td class="r nw">${l.credit ? esc(montant(l.credit)) : ''}</td><td class="nw muted">${esc(l.lettre || '')}</td></tr>`).join('')}</tbody>
       <tfoot><tr><td colspan="4"><strong>${pl((e.lignes || []).length, 'ligne')}</strong></td><td class="r nw"><strong>${esc(montant(t.debit))}</strong></td><td class="r nw"><strong>${esc(montant(t.credit))}</strong></td><td></td></tr></tfoot></table></div>
       <p class="small muted" id="ve-justif" data-ecr="${esc(e.id)}"><span>${justif} </span>Pour la valider, la contre-passer ou y joindre un fichier : le bouton ${livresState.onglet === 'saisie' ? '« ⋯ » au bout' : '« Actions »'} de sa ligne.</p>`);
  }

  function actionsEcriture(root, dossier, e) {
    // (1.390.17, issue 9 CABDECLARER-34) L'écriture entière, en tête du menu de CHAQUE écriture : un clic sur la ligne
    // l'ouvrait déjà, sans que rien ne le dise. Une écriture du client validée n'avait que « Joindre un justificatif… »,
    // et le menu à une action devenait le bouton « Justificatif… » au milieu d'une colonne d'« Actions » (7.29.0) — et la
    // fenêtre de l'écriture renvoie au bouton « Actions » de sa ligne.
    // (revue du 23/12) Au brouillard aussi, et pour une pièce du client : son geste à elle quittait la liste pour le livre-journal.
    const a = [{ icon: 'loupe', label: 'Voir l\'écriture entière', hint: 'Toutes ses lignes, leurs comptes et le total', run: () => voirEcriture(e) }];
    // Le geste qui DÉTRUIT vit tout en bas, après un trait (7.29.0). Vu au test humain (10.12.0) :
    // posé au milieu, « Supprimer ce brouillard » était la ligne juste au-dessus de « Joindre un
    // justificatif… » — un clic qui glisse d'une ligne efface une pièce au lieu d'y joindre un scan.
    let detruire = null;
    if (e.statut === 'brouillard') {
      a.push({ icon: 'oui', label: 'Valider cette écriture', hint: 'Elle prend son numéro et ne se modifiera plus',
        run: () => validerEcriture(root, dossier, e) });
      // (1.388.82, CE-09) Un rôle qui ne valide pas ne se voit pas proposer de valider : la fenêtre « Valider cette écriture ? »
      // s'ouvrait, puis « Validation refusée ». Le geste se grise et nomme qui valide, avant le clic.
      if (!peutValiderCl(dossier)) Object.assign(a[a.length - 1], { hint: `${cap(reviseurCl(dossier))} la valide : ton rôle saisit au brouillard`, off: true,
        run: () => infoDialog('Ton rôle ne valide pas', `Ton rôle au cabinet saisit au brouillard ; ${reviseurCl(dossier)} valide les écritures de ce dossier. L'écriture reste au brouillard en attendant.`) });
      // (plateforme) 1.102.0 — datée après aujourd'hui (l'écriture de paie, au dernier jour du mois), elle ne se valide pas
      // encore : le geste se grise et dit son jour, au lieu d'un refus après le clic.
      if (String(e.date || '') > K.today()) Object.assign(a[a.length - 1], { hint: `À partir du ${fmtJour(e.date)}, sa date`, off: true,
        run: () => infoDialog(`Pas avant le ${fmtJour(e.date)}`, `Cette écriture est datée du ${fmtJour(e.date)} : une écriture ne se valide pas avant sa date, son numéro suit l'ordre des jours. Elle reste au brouillard et se valide à partir de ce jour-là.`) });
      // (plateforme) 1.105.0 — gardée sur ce poste sans réseau (docs/hors-ligne.md, H15) : elle part d'abord au serveur.
      if (e.attente) Object.assign(a[a.length - 1], { hint: 'Une fois partie au serveur, au retour du réseau', off: true,
        run: () => infoDialog('Elle attend le réseau', 'Cette écriture est gardée sur ce poste : elle part seule au serveur au retour du réseau, puis se valide comme les autres. D\'ici là, tu peux la reprendre dans la grille ou la supprimer.') });
      if (e.source !== 'skanfact' && attenteBl(e)) a.push({ icon: 'modifier', label: 'Dire ce que c\'est…', hint: 'Elle remonte dans la grille, le curseur sur le compte d\'attente (471)',
        run: () => direCeQueCest(root, dossier, e) });
      if (e.source !== 'skanfact') a.push({ icon: 'modifier', label: 'Reprendre dans la grille', hint: 'Elle remonte dans la saisie, modifiable',
        run: () => { saisieState.piece = pieceDepuis(e); montrerLaGrille(); allerSousOnglet(root, dossier, 'saisie'); } });
      // (1.390.250, essai A du 02/01/2029) Un règlement noté par le client que le cabinet a DÉJÀ au livre (rapproché au
      // relevé) : le cabinet ne supprime pas la pièce de son client, et ne doit pas la valider (le même argent deux fois).
      // L'issue est chez le client (« Modifier ce paiement », la case « déjà au livre ») : le geste la lui demande, en clair.
      if (e.source === 'skanfact' && e.origineType === 'encaissement' && !dossier.manual) {
        const total = (e.lignes || []).reduce((t, l) => t + (Number(l.debit) || 0), 0);
        const qui = prenomCl(dossier.contact) || 'ton client';
        a.push({ icon: 'email', label: `C'est un doublon ? Le dire ${aQui(qui)}…`, hint: 'Ce règlement est déjà à ton livre : il le marque chez lui, et il quitte ton brouillard',
          run: () => questionForm(root, dossier, {
            ecritureId: e.id, periode: String(e.date).slice(0, 7), piece: e.piece || '', montant: total, attendu: 'confirmation',
            titre: `${e.journal || ''} ${e.piece || '(sans pièce)'}`.trim(), sous: `${fmtJour(e.date)} · ${e.libelle || ''}${total ? ` · ${money(total)}` : ''}`,
            objet: `Règlement en double ? ${e.piece || e.libelle || ''} du ${fmtJour(e.date)}`.slice(0, 200),
            texte: `Le règlement ${e.piece ? `de ${e.piece} ` : ''}du ${fmtJour(e.date)}${total ? `, de ${money(total)},` : ''} est déjà à mon livre : je l'ai rapproché au relevé de banque. Si c'est bien le même argent, ouvrez la facture, « Modifier ce paiement », et cochez « C'est ce règlement-là, déjà au livre ». Il soldera toujours votre facture, et je ne le compterai plus deux fois.`,
            apres: () => drawLivres(root, dossier)
          }) });
      }
      if (e.source !== 'skanfact') detruire = { icon: 'supprimer', label: 'Supprimer ce brouillard', hint: 'Il n\'a pas de numéro : rien ne restera', danger: true,
        run: () => supprimerBrouillard(root, dossier, e) };
    }
    { const at = attenteDe(e); if (at && !lectureSeuleLivre()) a.push({ icon: 'modifier', label: 'Imputer le compte d\'attente…', hint: `${money(Math.abs(at.montant))} au ${at.compte} : une écriture au brouillard les en sort`, run: () => imputerEcriture(root, dossier, e) }); }
    if (e.statut === 'validee' && e.source !== 'skanfact' && !e.contrepasseDe) {
      // Le jour du miroir se dit dès le menu, par la fonction qui le propose (il se change dans la fenêtre, 1.390.385).
      a.push({ icon: 'contrat', label: 'Contre-passer cette écriture', hint: `Une écriture miroir, au ${fmtJour(jourMiroirPropose(dossier, e, K.today()))}${e.source === 'an' ? '' : ' : la date se choisit'}`,
        run: () => contrepasserEcriture(root, dossier, e) });
      // Ni des à-nouveaux (ils ouvrent l'exercice : rien à défaire au 1er février), ni un MIROIR
      // (l'extourne d'une contre-passation rétablirait l'erreur un mois plus tard) : l'extourne est
      // le geste des charges à payer et des produits à recevoir, et de rien d'autre (10.14.0).
      const extournable = e.source !== 'an' && !e.contrepasseDe && !e.extourneDe;
      if (extournable && !indexDuLivre(livresState.livre).extournees.has(e.id)) {
        a.push({ icon: 'horloge', label: 'Extourner au 1er du mois suivant', hint: 'Pour une charge à payer ou un produit à recevoir',
          run: () => extournerEcriture(root, dossier, e) });
      }
    }
    a.push({ icon: 'texte', label: e.pieceJointe ? 'Remplacer le justificatif…' : 'Joindre un justificatif…',
      court: 'Justificatif…',
      hint: 'Le fichier va au classeur du dossier, joint à cette écriture', run: () => joindreJustificatif(root, dossier, e.id) });
    // (plateforme) 1.105.0 — la pièce n'est pas encore au serveur : son justificatif attend qu'elle y soit.
    if (e.attente) Object.assign(a[a.length - 1], { hint: 'Une fois partie au serveur, au retour du réseau', off: true,
      run: () => infoDialog('Elle attend le réseau', 'Cette écriture est gardée sur ce poste : son justificatif se joint une fois qu\'elle est partie au serveur, au retour du réseau.') });
    // (plateforme) 1.135.0 — l'achat du client porte un justificatif : il s'ouvre d'ici (il n'était que dans le fil).
    if (e.justifClient === true && !e.attente) {
      a.push({ icon: 'ouvrir', label: 'Ouvrir le justificatif du client', court: 'Justificatif',
        hint: `Joint par ${dossier.name} à son achat, dans SkanFact`, run: () => ouvrirJustifEnLigne(dossier, e) });
    }
    // (plateforme) 1.125.0 — l'achat du client n'a pas de justificatif : le réclamer d'ici, la pièce citée d'avance, dans
    // le fil du client (revue du mois d'un client, point 7 : il fallait passer par les Messages et retaper le numéro).
    if (e.justifClient === false && !dossier.manual) {
      a.push({ icon: 'texte', label: `Demander le justificatif à ${dossier.name}`, court: 'Demander le justificatif',
        hint: 'Une demande de pièce dans vos messages, la pièce citée d\'avance',
        // (1.188.0) La demande part d'ici, de la fenêtre commune ; « Écrire plutôt dans la conversation » y mène.
        run: () => {
          const tiers = ((e.lignes || []).find(l => l.tiers) || {}).tiers;
          const prenom = prenomCl(dossier.contact);
          const piece = `Le justificatif de l'achat ${e.piece || e.libelle || ''} du ${fmtJour(e.date)}${tiers ? ` (${tiers})` : ''}`.replace(/\s+/g, ' ');
          fenDemanderCl(dossier, { piece, mois: String(e.date).slice(0, 7),
            texte: `Bonjour${prenom ? ` ${prenom}` : ''}, l'achat ${e.piece || e.libelle || ''} du ${fmtJour(e.date)}${tiers ? ` (${tiers})` : ''} est enregistré sans sa facture. Pouvez-vous m'en envoyer une photo ici ? Merci.`.replace(/ {2,}/g, ' ') },
          { hors: true, apres: async () => {} });
        } });
    }
    // (1.390.286, essai B n° 95) Le solde de départ d'un compte que le client ouvre arrive au compte d'attente (« à affecter :
    // apport, retrait de la banque ou solde déjà repris ») ; rien ne disait comment l'affecter. Une OD du même jour le sort
    // du compte d'attente vers le compte choisi : l'écriture d'ouverture reste celle du client (elle se recalcule s'il
    // change son solde), et l'affectation se relit au livre.
    const attenteOuv = affectationOuverture(e);
    if (attenteOuv && e.statut !== 'extournee') {
      a.push({ icon: 'texte', label: 'Affecter le solde de départ…', court: 'Affecter…',
        hint: `${money(attenteOuv.montant)} au compte d'attente ${attenteOuv.compte} : apport, capital, ou solde déjà repris`,
        run: () => affecterOuvertureForm(root, dossier, e, attenteOuv) });
    }
    // (plateforme) 1.189.0 — une question au client sur CETTE écriture, posée d'ici (la fenêtre de la révision) : elle porte
    // l'écriture, sa pièce et sa période ; « Envoyer maintenant » ou « Garder pour l'envoi groupé ».
    if (!dossier.manual && e.statut !== 'extournee') {
      const total = (e.lignes || []).reduce((t, l) => t + (Number(l.debit) || 0), 0);
      a.push({ icon: 'email', label: 'Poser une question au client', hint: 'Sur cette écriture : il la lit en face de sa pièce',
        run: () => questionForm(root, dossier, {
          ecritureId: e.id, periode: String(e.date).slice(0, 7), piece: e.piece || '', montant: total,
          titre: `${e.journal || ''} ${e.piece || '(sans pièce)'}`.trim(), sous: `${fmtJour(e.date)} · ${e.libelle || ''}${total ? ` · ${money(total)}` : ''}`,
          objet: `${e.piece || e.libelle || 'Écriture'} du ${fmtJour(e.date)}`.slice(0, 200),
          quoi: `l'écriture ${e.piece ? `${e.piece} ` : ''}du ${fmtJour(e.date)}${e.libelle ? ` (« ${e.libelle} »)` : ''}${total ? `, de ${money(total)}` : ''}`,
          apres: () => drawLivres(root, dossier)
        }) });
    }
    if (detruire) a.push({ sep: true }, detruire);
    return a;
  }

  // L'écriture d'ouverture d'un compte de trésorerie, tant que son compte d'attente n'est pas affecté : sa ligne au 47…
  // et son montant ; null sinon (ou si une affectation du même jour, du même montant, est déjà au livre).
  function affectationOuverture(e) {
    if (!/^Solde de départ\b/.test(String(e.libelle || '')) || (e.lignes || []).length !== 2) return null;
    const l = e.lignes.find(x => /^47/.test(String(x.compte || '')));
    const autre = e.lignes.find(x => x !== l);
    if (!l || !autre) return null;
    const montant = Number(l.credit) || Number(l.debit) || 0;
    if (!montant) return null;
    const deja = ((livresState.livre && livresState.livre.ecritures) || []).some(x => x.id !== e.id && x.date === e.date
      && /^Affectation du solde de départ\b/.test(String(x.libelle || '')) && x.statut !== 'extournee' && !x.contrepassee
      && (x.lignes || []).some(y => y.compte === l.compte && KC.round3((Number(y.debit) || 0) + (Number(y.credit) || 0) - montant) === 0));
    return deja ? null : { compte: String(l.compte), montant, auCredit: Number(l.credit) > 0, tresorerie: String(autre.compte) };
  }
  function affecterOuvertureForm(root, dossier, e, att) {
    const s = livresState;
    const nom = String(e.libelle || '').replace(/^Solde de départ\s*—\s*/, '').replace(/\s*\(à affecter[^)]*\)\s*$/, '');
    // Comptes à vérifier avec le plan du dossier (À VÉRIFIER) : la case « Autre compte » reste ouverte.
    const choix = [
      { k: 'apport', compte: '4421', lib: 'Un apport de l\'associé en compte courant', aide: 'l\'argent mis par l\'associé, à lui rendre un jour' },
      { k: 'capital', compte: '101', lib: 'Le capital versé à la création', aide: 'le dépôt du capital, à la constitution' },
      { k: 'repris', compte: att.tresorerie, lib: 'Déjà dans les soldes d\'ouverture repris', aide: `le compte ${att.tresorerie} compterait deux fois : l'affectation le ramène` },
      { k: 'autre', compte: '', lib: 'Un autre compte', aide: '' }];
    modal(`<h2>Affecter le solde de départ${nom ? ` ${esc(deFr(nom))}` : ''}</h2>
      <p class="small muted">${esc(money(att.montant))} attendent au compte d'attente ${esc(att.compte)} depuis le ${esc(fmtJour(e.date))}.
      D'où vient cet argent ? Une opération diverse du même jour le sort du compte d'attente ; l'écriture d'ouverture ne bouge pas.</p>
      <form id="ao" style="display:grid;gap:10px;margin-top:12px">${choix.map((c, i) => `<label style="display:flex;gap:10px;align-items:baseline;cursor:pointer"><input type="radio" name="k" value="${c.k}"${i ? '' : ' checked'}>
        <span><b>${esc(c.lib)}</b>${c.compte ? ` <span class="muted">(${esc(c.compte)})</span>` : ''}${c.aide ? `<small class="muted"> — ${esc(c.aide)}</small>` : ''}</span></label>`).join('')}
        <label class="field" id="ao-autre" hidden>${lbl('Compte', 'ao.compte')}<input name="compte" class="num" style="width:8em" placeholder="4421"></label></form>
      <p class="small muted mt">Elle arrive au <b>brouillard</b> (pièce OUVERTURE), à valider avec l'ouverture.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok">Passer au brouillard</button></div>`,
    (rm, close) => {
      const lu = () => { const k = (($('input[name=k]:checked', rm) || {}).value) || 'apport'; const c = choix.find(x => x.k === k);
        return { k, compte: k === 'autre' ? String(($('[name=compte]', rm) || {}).value || '').trim() : c.compte }; };
      $$('input[name=k]', rm).forEach(r => { r.onchange = () => { $('#ao-autre', rm).hidden = lu().k !== 'autre'; if (lu().k === 'autre') $('[name=compte]', rm).focus(); }; });
      $('#ok', rm).onclick = async () => {
        const c = lu();
        if (!/^\d{2,}$/.test(c.compte)) { toast('Écris le numéro du compte où va ce solde (au moins deux chiffres).', 'error'); const x = $('[name=compte]', rm); if (x) x.focus(); return; }
        if (c.compte === att.compte) { toast(`Le compte ${att.compte} est le compte d'attente lui-même : choisis le compte où va le solde.`, 'error'); return; }
        const lib = `Affectation du solde de départ${nom ? ` — ${nom}` : ''}`.slice(0, 200);
        const m = att.montant;
        const ec = { date: e.date, journal: 'OD', piece: 'OUVERTURE', libelle: lib, source: 'saisie', pieceJointe: null,
          lignes: [{ compte: att.compte, libelle: lib, debit: att.auCredit ? m : 0, credit: att.auCredit ? 0 : m },
            { compte: c.compte, libelle: lib, debit: att.auCredit ? 0 : m, credit: att.auCredit ? m : 0 }] };
        const b = $('#ok', rm); b.disabled = true;
        try {
          const res = await api.saisir(dossier.id, s.annee, ec);
          s.livre = res.livre; close();
          toast(`Solde de départ affecté au ${c.compte} : ${money(m)} au brouillard, à valider.`);
          await drawLivres(root, dossier);
        } catch (err) { toast(plainError(err), 'error'); b.disabled = false; }
      };
    });
  }

  async function extournerEcriture(root, dossier, e) {
    const date = KC.premierDuMoisSuivant(e.date);
    const ok = await confirmDialog('Extourner cette écriture ?',
      `<p>${esc(e.journal)} ${esc(e.piece || '(sans pièce)')} n° ${esc(String(e.numero))} du ${esc(fmtJour(e.date))}.</p><p>Une écriture miroir sera créée et VALIDÉE au ${esc(fmtJour(date))}. L'écriture d'origine ne bouge pas : elle reste dans son mois, avec son numéro — c'est ce qui distingue une extourne d'une contre-passation.</p>`,
      'Extourner');
    if (!ok) return;
    try {
      const r = await api.extourner(dossier.id, livresState.annee, e.id);
      livresState.livre = r.livre;
      toast(`Extourne créée au ${fmtJour(r.date)}, sous le n° ${r.numero}.`);
      drawLivres(root, dossier);
    } catch (err) { await infoDialog('Extourne impossible', plainError(err)); }
  }


  function brancherVue(el, root, dossier, lignes) {
    const s = livresState;
    const redraw = () => drawLivres(root, dossier);
    // Tout ce qui change la SÉLECTION remet la page à 1 : sans ça, filtrer sur un journal depuis la
    // page 7 donne un tableau vide, et rien à l'écran n'explique pourquoi.
    const j = $('#lv-journal', el); if (j) j.onchange = () => { s.journal = j.value; s.page = 1; redraw(); };
    // Le champ de recherche du livre-journal est redessiné à chaque frappe : sans la parade, on n'y
    // tapait qu'une lettre (vu au test humain, 10.12.0 — « PAIE-2026-08 » devenait « P »). La
    // Recherche et la page Dossiers l'avaient ; lui, jamais (le jumeau manquant, 7.3.0).
    const q = $('#lv-q', el); if (q) q.oninput = () => { s.q = q.value; s.page = 1; sansPerdreLaFrappe(q, redraw); };
    // (1.378.3, CABDECLARER-6) Une ligne s'ouvre : l'écriture entière ; le compte d'une balance : son grand livre, même période.
    const horsLigne = ev => ev.target.closest('button, a, input, select, summary, label, .row-actions');
    $$('tr[data-ecr]', el).forEach(tr => { tr.onclick = ev => { if (!horsLigne(ev) && s.livre) voirEcriture(ecritureDuLivre(s.livre, tr.dataset.ecr)); }; });
    $$('tr[data-gl-compte]', el).forEach(tr => { tr.onclick = ev => { if (horsLigne(ev)) return; s.compte = tr.dataset.glCompte; s.page = 1; allerSousOnglet(root, dossier, 'grand-livre'); }; });
    const qv = $('#lv-q-vider', el); if (qv) qv.onclick = () => { s.q = ''; s.journal = ''; s.page = 1; redraw(); }; // (1.378.3) une recherche sans résultat dit pourquoi, et se défait d'un geste
    const c = $('#lv-compte', el); if (c) c.onchange = () => { s.compte = c.value; s.page = 1; redraw(); };
    // Un compte qu'on a ouvert reste ouvert quand l'écran se redessine (« Montrer la suite », une
    // page suivante et retour) : sans ça, montrer plus de lignes refermait ce qu'on lisait.
    $$('details.gl-compte[data-gl]', el).forEach(d => d.addEventListener('toggle', () => {
      if (d.open) glOuverts().add(d.dataset.gl); else glOuverts().delete(d.dataset.gl);
    }));
    $$('[data-gl-plus]', el).forEach(b => b.onclick = () => {
      const compte = b.dataset.glPlus;
      s.glLimites = { ...(s.glLimites || {}), [compte]: glLimite(compte) + Number(b.dataset.glN) };
      glOuverts().add(compte);
      redraw();
    });
    const a = $('#lv-aux', el); if (a) a.onclick = () => { s.aux = !s.aux; s.page = 1; redraw(); };
    const ar = $('#lv-aux-role', el); if (ar) ar.onchange = () => { s.auxRole = ar.value; s.page = 1; redraw(); };
    const ri = $('#lv-reimport', el); if (ri) ri.onclick = () => importerTableur(root, dossier); const cu = $('#lv-cumul', el); if (cu) cu.onclick = () => reprendreCumul(root, dossier);
    // Le lettrage automatique (9.5.0). Il DIT ce qu'il a posé et ce qu'il a laissé : « 12 lignes
    // traitées » laisserait croire que tout est réglé alors que la moitié attend une décision.
    const au = $('#lv-auto', el);
    if (au) au.onclick = async () => {
      au.disabled = true;
      try {
        const r = await api.lettrageAuto({ dossierId: dossier.id, annee: s.annee, compte: s.compte || compteRoleCl(livresState.livre, 'clients') || compteAuPlan(livresState.livre, '411') });
        s.livre = r.livre;
        const brl = r.auBrouillard > 0 ? ` ${pl(r.auBrouillard, 'ligne au brouillard', 'lignes au brouillard')} ne se lettre${r.auBrouillard > 1 ? 'nt' : ''} qu'une fois validée${r.auBrouillard > 1 ? 's' : ''}.` : '';
        s.autoBilan = { dossier: dossier.id, compte: s.compte || compteRoleCl(livresState.livre, 'clients') || compteAuPlan(livresState.livre, '411'), annee: s.annee, texte: r.poses.length
          ? `${pl(r.poses.length, 'lettre posée', 'lettres posées')} ; ${pl(r.restent, 'ligne validée reste ouverte', 'lignes validées restent ouvertes')}.${brl}`
          : `Rien à lettrer d'office : ${pl(r.restent, 'ligne validée ouverte', 'lignes validées ouvertes')}, aucune paire qui se solde sans ambiguïté.${brl}` };
        redraw();
      } catch (e) { toast(plainError(e), 'error'); au.disabled = false; }
    };
    // L'export porte sur `lignes` — la sélection entière, jamais la page affichée.
    bindPager(el, redraw, s);
    // (1.378.9 ; issue 9, CABDECLARER-7) Lettrer à la main : les pièces cochées d'un tiers se lettrent quand leur somme
    // fait zéro ; sinon la barre dit l'écart, et le bouton reste éteint. Une lettre posée se retire (« Délettrer »).
    $$('.lt-tiers', el).forEach(bloc => {
      const barre = $('.lt-barre', bloc); if (!barre) return;
      const go = $('[data-lt-go]', barre), dit = $('.lt-dit', barre);
      const juger = () => {
        const coches = $$('.lt-coche:checked', bloc);
        const somme = Math.round(coches.reduce((t, c) => t + (Number(c.dataset.reste) || 0), 0) * 1000) / 1000;
        const pret = coches.length > 1 && somme === 0;
        go.disabled = !pret; go.classList.toggle('btn-primary', pret);
        dit.textContent = coches.length < 2 ? 'Coche les pièces qui se soldent entre elles, puis lettre-les.'
          : pret ? `${pl(coches.length, 'pièce cochée', 'pièces cochées')} : elles se soldent.`
            : `${pl(coches.length, 'pièce cochée', 'pièces cochées')} : écart de ${montant(Math.abs(somme))} — la somme doit faire zéro pour lettrer.`;
      };
      $$('.lt-coche', bloc).forEach(c => { c.onchange = juger; });
      go.onclick = async () => {
        const ids = $$('.lt-coche:checked', bloc).map(c => c.dataset.lt);
        go.disabled = true;
        try {
          // (1.390.11, CABDECLARER-7) Les lignes de CE client : une pièce d'à-nouveaux porte aussi les autres.
          const tiers = barre.dataset.tiersId ? { id: barre.dataset.tiersId } : { libelle: barre.dataset.tiersNom || '' };
          const r = await api.lettrer({ dossierId: dossier.id, annee: s.annee, compte: barre.dataset.compte, ids, tiers });
          s.livre = r.livre;
          toast(`Lettre ${r.lettre || ''} posée sur ${pl(ids.length, 'pièce')}.`.replace('  ', ' '));
          redraw();
        } catch (e) { toast(plainError(e), 'error'); juger(); }
      };
    });
    const lts = $('#lv-lettres', el);
    if (lts) {
      lts.ontoggle = () => { lettresState.ouvert = lts.open; };
      bindPager(lts, redraw, lettresState);
      $$('[data-delettrer]', lts).forEach(b => { b.onclick = async () => {
        b.disabled = true;
        try {
          s.livre = (await api.lettrer({ dossierId: dossier.id, annee: s.annee, delettrer: true, lettre: b.dataset.delettrer })).livre;
          toast(`Lettre ${b.dataset.delettrer} retirée : ses pièces sont de nouveau ouvertes.`);
          redraw();
        } catch (e) { toast(plainError(e), 'error'); b.disabled = false; }
      }; });
    }
    // « Ouvrir la pièce dans le paquet » : seulement si on sait DANS QUEL paquet elle vit.
    bindRowMenus(el, cle => {
      // Les exports de la barre (H3) : la MÊME table que les lignes — une seconde table sur cette
      // racine écraserait la première (9.4.8). Le FEC ne se propose que s'il y a un livre : il porte
      // les validées de l'exercice, qu'un paquet lu seul n'a pas.
      if (cle === 'EXP') {
        const barre = $('.filters[data-export]', el);
        // (1.390.385, cadrage 03 § 3.1) La comptabilité s'exporte (le FEC, la balance, le grand livre) par qui la valide. Le
        // livre-journal, lui, se sort et se réimporte corrigé : c'est la saisie.
        // (1.390.391) Le lettrage est le grand livre d'un compte ; et le fichier de tous les clients ne porte que les dossiers
        // que l'on valide : à qui n'en valide aucun, il est éteint, comme le FEC juste au-dessus.
        const ferme = { off: true, hint: `${cap(reviseurCl(dossier))} l'exporte : ton rôle saisit`, run: () => exportFerme(dossier) };
        const selonRole = x => (x && (x.cle === 'export-tous' ? !(S.dossiers || []).some(peutValiderCl) : !peutValiderCl(dossier) && (x.cle === 'export-fec' || (ONGLETS_DE_QUI_VALIDE.includes(s.onglet) && /^export-(csv|xlsx|pdf)$/.test(x.cle || '')))) ? { ...x, ...ferme } : x);
        return [
          { icon: 'extraire', label: barre ? barre.dataset.export : 'Exporter en CSV', cle: 'export-csv', hint: `Ce que tu vois (${ceQueGardeLExport()}), dans un fichier CSV que tout tableur ouvre`, run: () => exporterLivre(lignes) },
          { icon: 'extraire', label: 'Exporter en Excel (.xlsx)', cle: 'export-xlsx', hint: `Ce que tu vois (${ceQueGardeLExport()}), dans un classeur Excel : des nombres qui se calculent, la période en tête`, run: () => exporterLivre(lignes, 'xlsx') },
          { icon: 'pdf', label: 'Exporter en PDF', cle: 'export-pdf', hint: `Ce que tu vois (${ceQueGardeLExport()}), en PDF : à imprimer, ou à remettre au client ou au banquier`, run: () => exporterLivre(lignes, 'pdf') },
          s.livre && barre && barre.hasAttribute('data-fec') ? { icon: 'extraire', label: 'Fichier FEC…', cle: 'export-fec', hint: 'Les écritures validées de l\'exercice, au format que Sage, EBP ou Cegid importent', run: () => exporterFec() } : null,
          // Un libellé décrit l'écran d'ARRIVÉE (7.29.0) : il quitte ce dossier pour la page Écritures, l'export de tout le portefeuille.
          { sep: true },
          { icon: 'extraire', label: 'Exporter les écritures de tous les clients…', cle: 'export-tous', hint: 'Quitte ce dossier : la page Écritures regroupe les écritures de tous les clients d\'un mois', run: () => vers('#/ecritures') }
        ].map(selonRole);
      }
      // Sur le LIVRE, la clé désigne l'écriture : c'est elle qui se valide et se contre-passe.
      // Une validée n'offre JAMAIS « Modifier » ni « Supprimer » — elle se contre-passe, et c'est
      // toute la différence entre une comptabilité et un tableur.
      if (String(cle).startsWith('E:') && s.livre) {
        const id = String(cle).slice(2);
        const e = ecritureDuLivre(s.livre, id);
        if (!e) return [];
        // La MÊME table que la recherche et le brouillard : trois listes séparées auraient divergé
        // au premier ajout (règle 7.29.0).
        return actionsEcriture(root, dossier, e);
      }
      return [];
    });
  }

  // H3 — le fichier des écritures (FEC) du livre : l'EXERCICE entier, les seules validées, jamais le
  // filtre ni la recherche de l'écran (un fichier normé suit l'ordre de ses numéros). Les brouillards
  // ne partent pas, et la question le dit AVANT d'enregistrer (9.4.2) : un comptable qui croit avoir
  // tout exporté découvrirait le trou chez son autre logiciel. La date de validation est celle que
  // le livre a écrite (`valideeLe`).
  const ONGLETS_DE_QUI_VALIDE = ['balance', 'grand-livre', 'lettrage'];
  const exportFerme = dossier => infoDialog('Ton rôle n\'exporte pas la comptabilité', `Le FEC, la balance et le grand livre s'exportent par qui valide ce dossier : ${reviseurCl(dossier)}. Tu les lis ici, et tu peux exporter le livre-journal pour le corriger.`);
  // (1.390.391) Le serveur dit si le rôle du jour exporte ce dossier (`compta.livres.exporter`) : la page peut être ouverte
  // d'avant un changement de rôle. Sans réseau, le rôle que la page connaît.
  async function exportPermisCl() {
    const dossier = (S.dossiers || []).find(d => d.id === livresState.dossierId);
    if (dossier && !peutValiderCl(dossier)) { await exportFerme(dossier); return false; }
    const refuse = dossier ? await api.exportPermis(dossier.id) : '';
    if (refuse) await infoDialog('Export refusé', refuse);
    return !refuse;
  }
  async function exporterFec() {
    const s = livresState;
    if (!s.livre || !await exportPermisCl()) return;
    const toutes = KC.lignesDuLivre(s.livre, { brouillard: true });
    const brouillards = new Set(toutes.filter(l => l.statut === 'brouillard').map(l => l.ecritureId)).size;
    const plus = brouillards > 1;
    if (brouillards && !await confirmDialog(plus ? 'Des pièces en brouillard' : 'Une pièce en brouillard',
      `<p>${esc(pl(brouillards, 'pièce reste', 'pièces restent'))} en brouillard sur cet exercice : le fichier FEC ne porte que des écritures validées, ${plus ? 'elles ne partiront pas' : 'elle ne partira pas'}. ${plus ? 'Valide-les' : 'Valide-la'} d'abord dans la Saisie si le logiciel qui reçoit le fichier doit ${plus ? 'les' : 'la'} porter.</p>`,
      'Exporter sans les brouillards')) return;
    const valideLe = new Map((s.livre.ecritures || []).map(e => [e.id, e.valideeLe ? KC.jourDeLInstant(e.valideeLe) : '']));
    const nom = nomDeCompte();
    const r = KC.fichierFec(toutes.filter(l => l.statut !== 'brouillard'), {
      identifiant: (s.data.dossier || {}).matricule || (s.data.dossier || {}).name || '',
      fin: (s.livre.exercice || {}).au,
      decimales: 3,
      nomJournal: c => ((s.livre.journaux || KC.JOURNAUX_PAR_DEFAUT).find(j => j.code === c) || {}).libelle || c,
      nomCompte: (c, l) => nom(c, l.tiers),
      // Un sous-compte de tiers (411001) est son propre compte auxiliaire ; sur un collectif nu, le
      // code se tire du nom du tiers (1.378.3) : vide, le logiciel qui reprend le fichier perdait le client.
      aux: KC.fecAuxDeTiers(((S.dossiers || []).find(x => x.id === s.dossierId) || {}).codesTiers),
      dateValidation: p => valideLe.get((p.lignes[0] || {}).ecritureId) || p.date
    });
    if (!r.ok) {
      const refus = r.refus.slice(0, 8).map(x => `• ${x.piece} : ${x.motif}`).join('\n');
      if (r.vide) infoDialog('Rien à exporter', 'Aucune écriture validée sur cet exercice.');
      else infoDialog('Le fichier FEC ne peut pas s\'écrire', `${pl(r.refus.length, 'pièce')} ne passerai${r.refus.length > 1 ? 'ent' : 't'} pas l'import d'un logiciel comptable :\n\n${refus}`);
      return;
    }
    try {
      const f = await api.exportFec(r.texte, r.nom);
      if (f) toast(`Fichier FEC enregistré dans tes téléchargements : ${f.path || r.nom} — ${pl(r.pieces, 'pièce')}, ${pl(r.lignes, 'ligne')}.`);
    } catch (e) { toast(plainError(e), 'error'); }
  }

  // (1.388.4, issue 9, CABDECLARER-9) La page d'un PDF des livres : les colonnes et les lignes de l'export, à imprimer ou à
  // remettre au client ou au banquier. UNE fabrique pour les livres et la liasse : deux feuilles de style divergeraient.
  function pageLivresPdf(titre, sousTitre, tableaux) {
    const cellule = (v, k, montants) => (v === '' || v == null ? '' : montants.includes(k) && Number.isFinite(Number(v)) ? money(Number(v)) : k === 'date' ? fmtJour(v) : String(v));
    const table = ({ titre: tt, cols, rows, montants }) => `${tt ? `<h2>${esc(tt)}</h2>` : ''}<table><thead><tr>${cols.map(([k, l]) => `<th${montants.includes(k) ? ' class="r"' : ''}>${esc(l)}</th>`).join('')}</tr></thead><tbody>${
      rows.map(r => `<tr${r.total ? ' class="t"' : ''}>${cols.map(([k]) => `<td${montants.includes(k) ? ' class="r"' : ''}>${esc(cellule(r[k], k, montants))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(titre)}</title><style>@page{size:A4 landscape;margin:12mm}body{font:10px/1.35 Helvetica,Arial,sans-serif;color:#17202a;margin:0}h1{font-size:15px;margin:0 0 2px}h2{font-size:12px;margin:14px 0 4px}p{margin:0 0 10px;color:#5b6672}table{border-collapse:collapse;width:100%}thead{display:table-header-group}tr{page-break-inside:avoid}th,td{border-bottom:1px solid #dde2e7;padding:3px 5px;text-align:left;vertical-align:top}th{font-size:8.5px;color:#5b6672;text-transform:uppercase;letter-spacing:.03em}.r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.t td{font-weight:700;border-top:1px solid #17202a}</style></head><body><h1>${esc(titre)}</h1><p>${esc(sousTitre)}</p>${tableaux.map(table).join('')}</body></html>`;
  }
  // (1.390.269, essai B n°6) Ce qu'un export a gardé se DIT : la période et les filtres de l'écran (journal, recherche,
  // compte, brouillards) étaient appliqués au fichier sans un mot — un « livre-journal » de 12 pièces sur 40, au nom de
  // tout le livre. Le nom du fichier les porte, l'aide du menu les annonce avant le geste, le message les répète après.
  // Le fichier lui-même reste un tableau nu : le livre-journal exporté se réimporte (10.14.1).
  const periodeDuLivre = s => s.mode === 'mois' ? K.monthLabel(s.mois) : s.mode === 'intervalle' && s.du && s.au ? `${K.de(K.monthLabel(s.du))} à ${K.monthLabel(s.au)}` : `l'exercice ${s.annee}`;
  const periodeEnNom = s => s.mode === 'mois' ? String(s.mois || '') : s.mode === 'intervalle' && s.du && s.au ? `${s.du}-a-${s.au}` : String(s.annee || '');
  function filtresDuLivre(s) {
    const J = s.onglet === 'journal', q = String(s.q || '').trim();
    return [
      J && s.journal ? `journal ${s.journal}` : '',
      J && q ? `recherche « ${q} »` : '',
      s.onglet === 'grand-livre' && s.compte ? `compte ${s.compte}` : '',
      s.onglet === 'lettrage' ? `compte ${s.compte || compteRoleCl(livresState.livre, 'clients') || compteAuPlan(livresState.livre, '411')}` : '',
      s.onglet === 'balance' && s.aux ? (s.auxRole === 'fournisseurs' ? 'fournisseurs' : 'clients') : '',
      s.brouillard ? 'brouillards compris' : '',
    ].filter(Boolean);
  }
  const ceQueGardeLExport = () => { const s = livresState, f = filtresDuLivre(s); return `${periodeDuLivre(s)}${f.length ? ` · seulement : ${f.join(', ')}` : ''}`; };
  async function exporterLivre(lignes, format) {
    const s = livresState;
    if (ONGLETS_DE_QUI_VALIDE.includes(s.onglet) && !await exportPermisCl()) return;
    // (1.378.3, issue 9 CABDECLARER-9) Le grand livre exporte CE QUE L'ÉCRAN MONTRE : le compte choisi (ou tous), rangé par
    // compte, l'ouverture en tête, le solde après chaque ligne et son sens. Son fichier était le journal entier, dans
    // l'ordre du journal et sans solde, quel que soit le compte filtré.
    const GL = s.onglet === 'grand-livre';
    const cols = GL
      ? [['account', 'Compte'], ['intitule', 'Intitulé'], ['date', 'Date'], ['journal', 'Journal'], ['numero', 'N°'], ['piece', 'Pièce'], ['tiers', 'Tiers'], ['label', 'Libellé'], ['debit', 'Débit'], ['credit', 'Crédit'], ['soldeAbs', 'Solde'], ['sens', 'Sens'], ['lettre', 'Lettrage']]
      : s.onglet === 'balance'
      ? (s.aux
        ? [['tiers', 'Tiers'], ['account', 'Comptes'], ['ouvertureD', 'Ouverture débit'], ['ouvertureC', 'Ouverture crédit'], ['debit', 'Mouvements débit'], ['credit', 'Mouvements crédit'], ['soldeD', 'Solde débiteur'], ['soldeC', 'Solde créditeur']]
        : [['account', 'Compte'], ['label', 'Intitulé'], ['ouvertureD', 'Ouverture débit'], ['ouvertureC', 'Ouverture crédit'], ['debit', 'Mouvements débit'], ['credit', 'Mouvements crédit'], ['soldeD', 'Solde débiteur'], ['soldeC', 'Solde créditeur']])
      : [['numero', 'N°'], ['date', 'Date'], ['journal', 'Journal'], ['piece', 'Pièce'], ['account', 'Compte'], ['tiers', 'Tiers'], ['label', 'Libellé'], ['debit', 'Débit'], ['credit', 'Crédit'], ['lettre', 'Lettrage']];
    // La MÊME période que l'écran (ouverture comprise, T-38) : un export qui ne porte pas ce que
    // l'écran montre est un second document, et les deux finissent par se contredire.
    const sensDe = v => (Math.abs(Number(v) || 0) < 0.0005 ? '' : v < 0 ? 'C' : 'D');
    const rows = GL
      ? KC.grandLivreDepuisLignes(lignes, s.compte, (s.periode || {}).ouverture || null, nomDeCompte()).comptes.flatMap(c => [
        { account: c.account, intitule: c.label, date: '', journal: '', numero: '', piece: '', tiers: '', label: 'Ouverture', debit: '', credit: '', soldeAbs: Math.abs(c.ouverture), sens: sensDe(c.ouverture), lettre: '' },
        ...c.lignes.map(e => ({ ...e, intitule: c.label, numero: e.numero || '', soldeAbs: Math.abs(e.solde), sens: sensDe(e.solde) }))])
      : s.onglet === 'balance'
      ? (s.aux ? balanceAux(lignes, s.auxRole === 'fournisseurs' ? 'fournisseurs' : 'clients')
        : (pb => KC.balanceDepuisLignes(pb.lignes, pb.ouverture, nomDeCompte()))(pourLaBalance(lignes, (s.periode || {}).ouverture || null))).rows
      // (1.371.0) Le lettrage exporte le compte qu'il montre (411 par défaut), pas tout le grand livre : son fichier était
      // celui du grand livre, capital et TVA compris, sous le nom « lettrage ».
      // (1.388.4, CABDECLARER-9) Le livre-journal exporte ce que l'écran GARDE (le journal choisi, la recherche) : la même fonction.
      : (s.onglet === 'lettrage' ? KC.journalDepuisLignes(lignes) : journalGarde(lignes).lj).pieces.flatMap(p => p.lignes.map(e => ({ ...e, numero: p.numero })))
        .filter(e => s.onglet !== 'lettrage' || String(e.account || '').startsWith(s.compte || compteRoleCl(livresState.livre, 'clients') || compteAuPlan(livresState.livre, '411')));
    // `K.toCsvLine` échappe comme le reste du Cabinet : un libellé de facture contient un
    // point-virgule un jour sur dix, et un montant s'écrit à la virgule décimale.
    // Un montant et une date au format de l'app entreprise (C2) : les colonnes se reconnaissent à leur
    // clé, jamais au type de la valeur — un n° de pièce ou de compte est aussi un nombre.
    const MONTANTS = ['debit', 'credit', 'ouvertureD', 'ouvertureC', 'soldeD', 'soldeC', 'soldeAbs'];
    // (1.390.267, essai B) La balance s'écrit comme celle de Sage : une case à zéro reste vide (« 0,000 » partout noyait
    // les vrais montants), et une ligne « Total » ferme le fichier, débit et crédit côte à côte.
    const BAL = s.onglet === 'balance';
    const cell = (v, cle) => v === '' || (BAL && MONTANTS.includes(cle) && Math.abs(Number(v)) < 0.0005) ? '' : MONTANTS.includes(cle) ? K.csvMontant(v) : cle === 'date' ? K.csvDate(v) : String(v == null ? '' : v);
    const total = BAL && rows.length ? Object.fromEntries(cols.map(([k], i) => [k, MONTANTS.includes(k)
      ? Math.round(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0) * 1000) / 1000 : i === 0 ? 'Total' : ''])) : null;
    const csv = [K.toCsvLine(cols.map(c => c[1]))]
      .concat(rows.map(r => K.toCsvLine(cols.map(c => cell(r[c[0]], c[0])))))
      .concat(total ? [K.toCsvLine(cols.map(c => cell(total[c[0]], c[0])))] : [])
      .join('\r\n') + '\r\n';
    const nomQ = String(s.q || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
    const nom = [s.onglet === 'balance' ? `balance${s.aux ? `-${s.auxRole === 'fournisseurs' ? 'fournisseurs' : 'clients'}` : ''}` : GL ? `grand-livre${s.compte ? `-${s.compte}` : ''}`
      : s.onglet === 'lettrage' ? `lettrage-${s.compte || compteRoleCl(livresState.livre, 'clients') || compteAuPlan(livresState.livre, '411')}` : `livre-journal${s.journal ? `-${s.journal}` : ''}${nomQ ? `-recherche-${nomQ}` : ''}`,
    periodeEnNom(s), s.brouillard ? 'avec-brouillards' : ''].filter(Boolean).join('-');
    const dit = `${ONGLETS_COMPTA[s.onglet] || 'Livre'} exporté · ${ceQueGardeLExport()} (${pl(rows.length, 'ligne')}).`;
    // (1.390.276, essai B n° 6) Le classeur Excel : les mêmes colonnes, lignes et total que le CSV, des montants qui sont des
    // NOMBRES, et en tête le dossier, la période et le filtre de l'écran (ceQueGardeLExport) — le fichier dit ce qu'il porte.
    if (format === 'xlsx') {
      const dos = s.data.dossier;
      const quoi = `${ONGLETS_COMPTA[s.onglet] || 'Livre'}${s.onglet === 'balance' && s.aux ? ' auxiliaire' : ''}`;
      const enDate = r => (r.date ? { ...r, date: K.csvDate(r.date) } : r);
      const fichiers = KC.classeurDeTableau({ feuille: quoi, cols, montants: MONTANTS, rows: rows.map(enDate), total,
        titres: [`${quoi} — ${dos.name}${dos.matricule ? ` · ${dos.matricule}` : ''}`, `Ce que porte ce fichier : ${ceQueGardeLExport()} · ${pl(rows.length, 'ligne')}`] });
      try { const f = await api.exportXlsx(fichiers, `${nom}-${dos.matricule || dos.name}`); if (f) toast(`${dit} ${fichierDit(f)}`); }
      catch (e) { toast(plainError(e), 'error'); }
      return;
    }
    if (format === 'pdf') {
      const per = ceQueGardeLExport();
      const quoi = s.onglet === 'balance' && s.aux ? ' auxiliaire' : '';
      const dos = s.data.dossier;
      const html = pageLivresPdf(`${ONGLETS_COMPTA[s.onglet] || 'Livre'}${quoi}`, `${dos.name}${dos.matricule ? ` · ${dos.matricule}` : ''} · ${per}`, [{ cols, rows, montants: MONTANTS }]);
      try { const f = await api.exportPdf(html, `${nom}-${dos.matricule || dos.name}.pdf`); if (f) toast(`${dit} PDF enregistré : ${f}`); }
      catch (e) { toast(plainError(e), 'error'); }
      return;
    }
    try {
      // Le même chemin d'export que le reste de l'application : `cab:exportCsv` pose le BOM et la
      // fenêtre d'enregistrement. En écrire un second aurait fini par diverger sur l'un des deux.
      const r = await api.exportCsv(csv, `${nom}-${s.data.dossier.matricule || s.data.dossier.name}`);
      if (r) toast(`${dit} ${fichierDit(r)}`);
    } catch (e) { toast(plainError(e), 'error'); }
  }

  // 10.14.1 — L'aller-retour par le tableur : exporter le livre-journal, corriger dans Excel une
  // comptabilité mal tenue, et réimporter. Le comptable pilote le fait déjà avec Sage ; un logiciel
  // qui ne lui rend pas la main pour ça est un logiciel qu'on contourne. Deux temps : la fenêtre dit
  // ce qui entrera AVANT d'écrire quoi que ce soit (le moteur ne touche au livre qu'au second geste,
  // et il relit le fichier à ce moment-là).
  // (1.390.283, essai B n° 7) Le cumul des mois d'avant la mission : une mission qui commence en octobre reprend la balance de
  // l'ancien logiciel arrêtée au 30/09, charges et produits compris. Le jour est la veille du début de mission, dans l'exercice.
  const jourAvantMission = dossier => {
    const ex = (livresState.livre && livresState.livre.exercice) || {}, du = String(ex.du || ''), au = String(ex.au || ''), m = String((dossier && dossier.from) || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(m) || !du || `${m}-01` <= du || (au && `${m}-01` > au)) return '';
    return new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);
  };
  const cumulDejaRepris = () => ((livresState.livre && livresState.livre.ecritures) || []).some(e => e.piece === 'CUMUL' && !e.contrepassee);
  async function reprendreCumul(root, dossier) {
    const s = livresState, jour = jourAvantMission(dossier);
    if (!s.livre || !jour) return;
    let r;
    try { r = await api.importerBalance({ brute: true }); } catch (e) { return infoDialog('Balance illisible', plainError(e)); }
    if (!r || r.annule) return;
    const c = KC.cumulAvantMission(s.livre, r.lignes, jour);
    if (c.motif) return infoDialog('Le cumul ne se reprend pas', c.motif);
    const de = K.monthLabel(String(s.livre.exercice.du).slice(0, 7)), a = K.monthLabel(jour.slice(0, 7));
    if (!(await confirmDialog(`Reprendre le cumul jusqu'au ${fmtJour(jour)} ?`,
      `<p>« ${esc(r.fichier)} » arrête les comptes au ${esc(fmtJour(jour))}. Entre ce que le livre porte déjà (l'ouverture) et cette balance, <b>${esc(pl(c.lignes.length, 'compte'))}</b> ${c.lignes.length > 1 ? 'bougent' : 'bouge'}, pour <b>${esc(montant(c.total))} DT</b> de chaque côté. Les charges et les produits restent dans l'année.</p>`
      + `<p class="small muted">Une seule écriture, au journal ${esc(journalOdCumul())}, datée du ${esc(fmtJour(jour))}, entre au brouillard : tu la relis, puis tu la valides.</p>`, 'Écrire le cumul', false))) return;
    try {
      const res = await api.saisir(dossier.id, s.annee, { date: jour, journal: journalOdCumul(), piece: 'CUMUL', libelle: `Cumul repris de l'ancien logiciel, de ${de} à ${a}`.slice(0, 120), source: 'saisie', pieceJointe: null,
        lignes: c.lignes.map(l => ({ compte: l.compte, libelle: l.libelle, debit: l.debit, credit: l.credit })) });
      s.livre = res.livre;
      toast(`Cumul de ${de} à ${a} écrit au brouillard : ${pl(c.lignes.length, 'compte')}, ${montant(c.total)} DT de chaque côté.`);
      drawLivres(root, dossier);
    } catch (e) { await infoDialog('Cumul non écrit', plainError(e)); }
  }
  const journalOdCumul = () => { const J = (livresState.livre && livresState.livre.journaux && livresState.livre.journaux.length ? livresState.livre.journaux : KC.JOURNAUX_PAR_DEFAUT) || []; return (J.find(x => x.type === 'od') || J.find(x => x.code === 'OD') || { code: 'OD' }).code; };
  async function importerTableur(root, dossier) {
    const s = livresState;
    if (!s.livre) return;
    let lu;
    try { lu = await api.lireEcrituresTableur(dossier.id, s.annee); } catch (e) { return infoDialog('Ce fichier ne s\'importe pas', plainError(e)); }
    if (!lu || lu.annule) return;
    const a = lu.analyse, c = a.compte;
    const parAction = act => a.pieces.filter(p => p.action === act);
    const nomPiece = p => `${p.journal || '?'} ${p.piece || '(sans pièce)'} du ${fmtJour(p.date) || '?'}`;
    const lignesDe = p => (p.lignes_csv.length > 1 ? `lignes ${p.lignes_csv[0]} à ${p.lignes_csv[p.lignes_csv.length - 1]}` : `ligne ${p.lignes_csv[0]}`);
    const liste = (items, fn, max) => `<ul class="imp-liste">${items.slice(0, max || 8).map(x => `<li>${fn(x)}</li>`).join('')}${items.length > (max || 8) ? `<li class="muted">… et ${pl(items.length - (max || 8), 'autre')}</li>` : ''}</ul>`;
    const desequ = a.pieces.filter(p => ['nouvelle', 'brouillard', 'validee'].includes(p.action) && KC.round3(p.ecart) !== 0);
    const validees = parAction('validee');
    const aFaire = c.nouvelles + c.brouillards;
    // (1.390.385, N14 et N24) Le total de ce qui entre, à rapprocher du fichier ; et les comptes de l'État qu'aucune case de la
    // déclaration ne lit, dits avant l'import (4,000 DT de timbre au 437500 entraient sans un mot).
    const entrent = a.pieces.filter(p => ['nouvelle', 'brouillard'].includes(p.action));
    const totalEntre = k => KC.round3(entrent.reduce((t, p) => t + (Number(p[k]) || 0), 0));
    const horsDecl = KC.comptesHorsDeclaration(s.livre, entrent.flatMap(p => p.lignes || []));
    const jourMiroir = s.livre ? KC.dateDuMiroir(s.livre, {}, K.today()) : K.today();
    // Le bouton dit ce que le clic FERA — la case cochée ajoute un geste, le libellé l'ajoute aussi.
    const libelleOk = corriger => {
      const morceaux = [aFaire ? `Importer ${pl(aFaire, 'pièce')}` : '', corriger && validees.length ? `${aFaire ? 'corriger' : 'Corriger'} ${pl(validees.length, 'validée')}` : ''].filter(Boolean);
      return morceaux.length ? morceaux.join(' et ') : validees.length ? `Corriger ${pl(validees.length, 'validée')}` : 'Rien à importer';
    };
    modal(`<h2>${lu.fec ? 'Reprendre les écritures d\'un FEC' : 'Importer depuis un tableur'}</h2>
      <p class="small muted">${esc(lu.nom)} — ${pl(a.pieces.length, 'pièce lue', 'pièces lues')}. Rien n'est encore écrit : voici ce que l'import fera.</p>
      ${lu.fec ? lu.fec.html : ''}
      <div class="imp-bilan">
        ${c.nouvelles ? `<div class="ok-box mb"><b>${pl(c.nouvelles, 'pièce nouvelle', 'pièces nouvelles')}</b> — ${c.nouvelles > 1 ? 'elles entreront' : 'elle entrera'} en brouillard.</div>` : ''}
        ${c.brouillards ? `<div class="ok-box mb"><b>${pl(c.brouillards, 'brouillard corrigé', 'brouillards corrigés')}</b> — ta version remplace ${c.brouillards > 1 ? 'celles' : 'celle'} du livre, sans numéro.</div>` : ''}
        ${entrent.length ? `<p class="small" id="imp-total">Ce qui entre : débit <b>${esc(money(totalEntre('debit')))}</b> · crédit <b>${esc(money(totalEntre('credit')))}</b>.</p>` : ''}
        ${horsDecl.length ? `<div class="warn-box mb" id="imp-hors-decl"><b>${pl(horsDecl.length, 'compte')} de l'État ${horsDecl.length > 1 ? 'ne vont' : 'ne va'} dans aucune case de la déclaration du mois</b> : ${horsDecl.map(x => `<span class="mono">${esc(x.compte)}</span>${x.libelle ? ` ${esc(x.libelle)}` : ''}`).join(', ')}. Est-ce une TVA, un timbre ou une retenue ? Une fois importé, « Choisir les comptes de la déclaration… » (Déclarer et clôturer) dit à SkanFact quel compte lire.</div>` : ''}
        ${validees.length ? `<div class="warn-box mb" id="imp-validees"><b>${pl(validees.length, 'écriture validée que ton fichier change', 'écritures validées que ton fichier change')}</b> : une validée ne se modifie jamais.
          ${liste(validees, p => `n° ${p.cibleNumero} — ${esc(nomPiece(p))} <span class="muted">(${esc(lignesDe(p))})</span>`, 5)}
          <label class="check mt"><input type="checkbox" id="imp-corriger"> <span>${validees.length > 1 ? 'Les' : 'La'} contre-passer au ${esc(fmtJour(jourMiroir))} et poser ma version en brouillard</span></label>
          <span class="small muted">Sans cette case, ${validees.length > 1 ? 'elles restent telles quelles' : 'elle reste telle quelle'} dans le livre et ta version n'entre pas.</span></div>` : ''}
        ${c.identiques ? `<p class="small muted">${pl(c.identiques, 'pièce identique au livre', 'pièces identiques au livre')} : rien à faire.</p>` : ''}
        ${desequ.length ? `<div class="warn-box mb"><b>${pl(desequ.length, 'pièce ne tombe pas juste', 'pièces ne tombent pas juste')}</b> : ${desequ.length > 1 ? 'elles entreront' : 'elle entrera'} quand même en brouillard, pour que tu la corriges dans la grille avant de valider.
          ${liste(desequ, p => `${esc(nomPiece(p))} — écart ${esc(money(Math.abs(p.ecart)))} <span class="muted">(${esc(lignesDe(p))})</span>`, 5)}</div>` : ''}
        ${c.refusees ? `<div class="warn-box mb"><b>${pl(c.refusees, 'pièce refusée', 'pièces refusées')}</b> :
          ${liste(parAction('refusee'), p => `${esc(nomPiece(p))} <span class="muted">(${esc(lignesDe(p))})</span> — ${esc(p.motif)}`)}</div>` : ''}
        ${a.ignorees.length ? `<div class="warn-box mb"><b>${pl(a.ignorees.length, 'ligne écartée', 'lignes écartées')}</b> :
          ${liste(a.ignorees, i => `ligne ${i.ligne} — ${esc(i.motif)}`)}</div>` : ''}
        ${a.comptesNouveaux.length ? `<p class="small">Comptes qui entreront au plan de ce dossier : <b>${a.comptesNouveaux.map(esc).join(', ')}</b>.</p>` : ''}
      </div>
      <p class="small muted">Rien n'est supprimé : une écriture du livre absente de ton fichier ne bouge pas. Tout entre en brouillard : tu relis, puis tu valides toi-même.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="ok" ${aFaire || validees.length ? '' : 'disabled'}>${libelleOk(false)}</button></div>`,
    (rootModal, close) => {
      const ok = $('#ok', rootModal), coche = $('#imp-corriger', rootModal);
      // Sans pièce nouvelle ni brouillard, le seul geste est de corriger les validées : le bouton
      // s'éteint tant que la case n'est pas cochée, et le dit.
      const majOk = () => {
        ok.textContent = libelleOk(!!(coche && coche.checked));
        if (aFaire) return;
        ok.disabled = !(coche && coche.checked);
        ok.title = ok.disabled ? (validees.length ? 'Coche la case pour contre-passer les validées : sans elle, l\'import ne change rien.' : 'Ton fichier ne change rien au livre.') : '';
      };
      if (coche) coche.onchange = majOk;
      majOk();
      ok.onclick = async () => {
        const corriger = !!(coche && coche.checked);
        ok.disabled = true;
        try {
          const r = await api.importerEcrituresTableur(dossier.id, s.annee, lu.fichier, corriger);
          s.livre = r.livre;
          close();
          const faits = [[r.ajoutees, 'pièce ajoutée', 'pièces ajoutées'], [r.remplacees, 'brouillard corrigé', 'brouillards corrigés'],
            [r.corrigees, 'validée corrigée par contre-passation', 'validées corrigées par contre-passation']].filter(x => x[0]).map(x => pl(x[0], x[1], x[2]));
          toast(faits.length ? `Import fait : ${faits.join(', ')}. Tout est en brouillard.` : 'Rien n\'a changé dans le livre.');
          if (r.refusees.length) await infoDialog('Ce qui n\'est pas entré', r.refusees.map(x => `${x.nom} — ${x.motif}`).join('\n'));
          allerSousOnglet(root, dossier, 'saisie');
        } catch (e) { ok.disabled = false; await infoDialog('Import impossible', plainError(e)); }
      };
    });
  }

  // ---------- les formulaires de dossier ----------
  function dossierFields(d) {
    return `<div class="grid-2">
        <label class="field obligatoire span-2">${lbl('Nom du client', 'd.name')}<input type="text" id="f-name" value="${esc(d.name || '')}" ${d.id && !d.manual ? 'readonly' : ''}></label>
        <label class="field span-2">${lbl('Matricule fiscal', 'd.matricule')}<input type="text" id="f-mat" value="${esc(d.matricule || '')}" placeholder="1234567X/A/M/000" ${d.id && !d.manual ? 'readonly' : ''}></label>
        <label class="field">${lbl('Email', 'd.email')}<input type="email" id="f-email" value="${esc(d.email || '')}" placeholder="Pour les relances"></label>
        <label class="field">${lbl('Téléphone', 'd.phone')}<input type="tel" id="f-phone" value="${esc(d.phone || '')}" placeholder="+216 …"></label>
        <label class="field">${lbl('Interlocuteur', 'd.contact')}<input type="text" id="f-contact" value="${esc(d.contact || '')}" placeholder="La personne que tu appelles"></label>
        <label class="field">${lbl('Sa fonction', 'd.fonction')}<input type="text" id="f-fonction" maxlength="80" value="${esc(d.fonction || '')}" placeholder="responsable, comptable interne…"></label>
        <label class="field">${lbl('Forme', 'd.forme')}<input type="text" id="f-forme" maxlength="40" value="${esc(d.forme || '')}" placeholder="SARL, SUARL, SA…" list="f-formes"><datalist id="f-formes"><option value="SARL"><option value="SUARL"><option value="SA"><option value="Personne physique"></datalist></label>
        <label class="field">${lbl('Ville', 'd.ville')}<input type="text" id="f-ville" maxlength="80" value="${esc(d.ville || '')}" placeholder="Tunis"></label>
        <label class="field span-2">${lbl('Activité', 'd.activite')}<input type="text" id="f-activite" maxlength="80" value="${esc(d.activite || '')}" placeholder="boulangerie-pâtisserie, garage automobile…"></label>
        ${/* (plateforme) 1.72.0 — l'adresse et le gérant du client : en tête et au bas de ses documents (bulletin, documents du
             personnel), qui les imprimaient sans adresse et « Je soussigné » sans nom. */''}
        <label class="field span-2">${lbl('Adresse du client', 'd.adresse')}<textarea id="f-adresse" rows="2" maxlength="300" placeholder="12 rue de la Liberté&#10;2000 Le Bardo">${esc(d.adresse || '')}</textarea></label>
        <label class="field span-2">${lbl('Gérant (qui signe)', 'd.gerant')}<input type="text" id="f-gerant" maxlength="200" value="${esc(d.gerant || '')}" placeholder="Prénom et nom"></label>
        <label class="field">${lbl('Régime fiscal', 'd.regime')}<select id="f-regime">
          <option value="">— non précisé —</option>${K.choixRegimes(S, d.regime).map(r => `<option value="${esc(r.id)}" ${d.regime === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>
        <label class="field">${lbl('TVA', 'd.tvaPeriod')}<select id="f-tva">
          <option value="">— non précisé —</option>${K.TVA_PERIODS.map(r => `<option value="${esc(r.id)}" ${d.tvaPeriod === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>
        <label class="field">${lbl('Début de mission', 'd.from')}<input type="text" id="f-from" value="${esc(K.moisAffiche(d.from))}" placeholder="MM/AAAA" inputmode="numeric"></label>
        <label class="field">${lbl('Déclaré avant toi jusqu\'à', 'd.declareAvant')}<input type="text" id="f-avant" value="${esc(K.moisAffiche(d.declareAvant))}" placeholder="MM/AAAA" inputmode="numeric"></label>
        <label class="field">${lbl('Honoraires mensuels (DT)', 'd.fees')}<input type="text" inputmode="decimal" class="num montant" id="f-fees" value="${esc(montantChamp(d.fees))}" placeholder="0,000"></label>
        <label class="field">${lbl('Matricule CNSS employeur', 'd.cnss')}<input type="text" id="f-cnss" value="${esc(d.cnssEmployeur || '')}" placeholder="123456-72"></label>
        <label class="field">${lbl('Code d\'exploitation CNSS', 'd.cnssCode')}<input type="text" id="f-cnss-code" inputmode="numeric" value="${esc(d.cnssCode || '')}" placeholder="0000"></label>
      </div>
      <label class="field mt">${lbl('Note interne', 'd.note')}<textarea id="f-note" rows="3">${esc(d.note || '')}</textarea></label>`;
  }

  // La forme d'un matricule fiscal (brique 57) : la règle du serveur (serveur/matricule.ts ; E4, E5), quelle que soit
  // l'écriture (espaces, barres, points, tirets, minuscules) ; vide, il n'y en a pas. La case disait encore l'ancienne
  // (« sept chiffres, trois lettres, trois chiffres ») : une lettre-clé O passait, et le serveur la refusait ensuite
  // avec une autre phrase.
  const MATRICULE_FISCAL_FORME = 'Le matricule fiscal s\'écrit comme sur la carte d\'identification fiscale : sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et établissement (1234567A/A/M/000). Laisse la case vide si tu ne l\'as pas.';
  const matriculeFiscalLisible = m => !m || /^[0-9]{7}[A-HJ-NP-TV-Z][A-Z]{2}[0-9]{3}$/.test(String(m).toUpperCase().replace(/[\s/.\-_]/g, ''));
  // (1.390.133, CP-32) Un téléphone se lit en chiffres, au moins huit : une seule règle pour la création, la fiche et le
  // cabinet (« abc » s'enregistrait avec « ✓ enregistré »).
  const telephoneLisible = t => !t || (/^\+?[\d\s.()-]+$/.test(t) && t.replace(/\D/g, '').length >= 8);
  const TELEPHONE_FORME = 'Le téléphone s\'écrit en chiffres, au moins huit : « +216 71 234 567 » ou « 22 345 678 ».';
  function readDossierFields(layer) {
    const from = K.moisTape($('#f-from', layer).value);
    const avant = K.moisTape(($('#f-avant', layer) || {}).value || '');
    return {
      name: $('#f-name', layer).value.trim(),
      matricule: $('#f-mat', layer).value.trim(),
      email: $('#f-email', layer).value.trim(),
      phone: $('#f-phone', layer).value.trim(),
      contact: $('#f-contact', layer).value.trim(),
      // (plateforme) 1.169.0
      fonction: $('#f-fonction', layer).value.trim(),
      forme: $('#f-forme', layer).value.trim(),
      ville: $('#f-ville', layer).value.trim(),
      activite: $('#f-activite', layer).value.trim(),
      // (plateforme) 1.72.0
      adresse: $('#f-adresse', layer).value.trim(),
      gerant: $('#f-gerant', layer).value.trim(),
      regime: $('#f-regime', layer).value,
      tvaPeriod: $('#f-tva', layer).value,
      from: from.ok ? from.mois : '',
      declareAvant: avant.ok ? avant.mois : '',
      fees: lireMontant($('#f-fees', layer).value),
      cnssEmployeur: $('#f-cnss', layer).value.trim(),
      cnssCode: $('#f-cnss-code', layer).value.trim(),
      note: $('#f-note', layer).value
    };
  }

  // (1.287.1, rouge GitHub de 0902db2) La fenêtre attend le serveur avant de s'ouvrir : chaque clic pendant l'attente en
  // ouvrait une de plus (trois fenêtres empilées, trois « Coller une liste… »). Une seule à la fois.
  let ndEnCours = false;
  async function newDossierForm() {
    if (ndEnCours || document.getElementById('nd-coller')) return;
    ndEnCours = true;
    // (plateforme, 1.87.5) Le refus avant la saisie : seul un associé crée un dossier (vu en recette le 21/10/2026).
    const peut = await Promise.resolve(api.creationDossier().catch(() => null)).finally(() => { ndEnCours = false; });
    if (peut && !peut.ok) {
      // (plateforme, abonnement du cabinet) Un refus qui se lève ailleurs offre le bouton qui y mène : « Règle-la dans
      // Réglages » avec un seul « Compris » laissait chercher le panneau (recette du 23/10/2026).
      modal(`<h2>Ajouter un client</h2><p><b>${esc(peut.motif)}</b> ${esc(peut.geste)}</p>
        <div class="modal-actions">${peut.vers ? `<button class="btn" data-close>Plus tard</button><button class="btn btn-primary" id="nd-vers">${esc(peut.bouton)}</button>`
          : '<button class="btn btn-primary" data-close>Compris</button>'}</div>`, (layer, close) => {
        const v = $('#nd-vers', layer);
        if (v) v.onclick = () => { close(); versReglages(peut.vers); };
      });
      return;
    }
    const empty = { packs: [] };
    let change = () => false;
    modal(
      `<h2>Ajouter un client</h2>
       <p class="muted small">Ajoute un client même s'il n'utilise pas encore SkanFact ${info('d.manual')} : il compte dans ton portefeuille,
       et rien ne lui est réclamé tant qu'il n'a pas commencé.</p>
       ${peut && peut.avertissement ? `<p class="info-box small" id="nd-abonnement"><b>Ce dossier se paie.</b> ${esc(peut.avertissement)}</p>` : ''}
       ${peut && peut.gratuit ? `<p class="small muted" id="nd-gratuit">${esc(peut.gratuit)}</p>` : ''}
       ${S.codeAVenir && !(S.dossiers || []).some(d => !d.demo) ? `<p class="info-box small" id="nd-code"><b>Sept jours après ton premier vrai dossier, SkanFact te demandera de protéger ton compte</b> par un code sur ton téléphone : deux minutes, une seule fois. Tu peux le mettre en place dès maintenant, dans Réglages › Ton compte.</p>` : ''}
       <p class="small nd-plusieurs">Plusieurs clients d'un coup ? <button type="button" class="btn btn-sm" id="nd-coller">Coller une liste de clients…</button></p>
       ${dossierFields(empty)}
       <div class="modal-actions"><button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok">Créer le dossier</button></div>`,
      (layer, close) => {
        change = suivreSaisie(layer);
        $('#no', layer).onclick = close;
        $('#nd-coller', layer).onclick = () => { close(); collerDossiersForm(peut); };
        // (1.389.0, CONS3-3) Un double clic créait deux dossiers du même nom — et les deux se facturaient : le second clic
        // arrivait avant que le premier dossier revienne, et la question « déjà au portefeuille ? » ne le voyait pas. Un
        // clic, un dossier : le bouton se tient pendant l'envoi, et un clic de plus n'est rien.
        let creation = false;
        $('#ok', layer).onclick = async () => {
          if (creation) return;
          creation = true;
          const ok = $('#ok', layer);
          try { ok.disabled = true; ok.setAttribute('aria-busy', 'true'); await creerLeDossier(); }
          finally { creation = false; if (ok.isConnected) { ok.disabled = false; ok.removeAttribute('aria-busy'); } }
        };
        const creerLeDossier = async () => {
          const f = readDossierFields(layer);
          // Un refus MONTRE la case (7.0.0, 10.12.0) : le curseur y va, elle se marque.
          if (!f.name) return refus($('#f-name', layer), 'Donne au moins un nom à ce client.');
          if (!matriculeFiscalLisible(f.matricule)) return refus($('#f-mat', layer), MATRICULE_FISCAL_FORME);
          if (!telephoneLisible(f.phone)) return refus($('#f-phone', layer), TELEPHONE_FORME);
          const mois = K.moisTape($('#f-from', layer).value);
          if (!mois.ok) return refus($('#f-from', layer), mois.motif);
          const avantT = K.moisTape($('#f-avant', layer).value);
          if (!avantT.ok) return refus($('#f-avant', layer), avantT.motif);
          // (1.340.0) Un client déjà au portefeuille (même nom, accents et casse mis à part, ou même matricule) : la question
          // AVANT de créer. Un second dossier sépare ses pièces, ses écritures et sa conversation en deux ; « garage triki »
          // se créait à côté de « Garage Triki » sans un mot. Créer reste possible (deux homonymes existent).
          const meme = dossierDejaLa(f);
          if (meme) {
            const r = await questionDoublon(meme, !!cleMatDossier(f.matricule) && cleMatDossier(meme.matricule) === cleMatDossier(f.matricule));
            if (r === 'ouvrir') { close(); location.hash = '#/dossier/' + encodeURIComponent(meme.id); return; }
            if (r !== 'creer') return;
          }
          try {
            const r = await api.newDossier(f);
            S = r.state; close(); render(); toast('Dossier créé.');
            location.hash = '#/dossier/' + encodeURIComponent(r.id);
            // (1.371.0) Sans début de mission, toute l'année se compte « à saisir » : la question, tout de suite.
            const cree = (S.dossiers || []).find(x => x.id === r.id);
            if (cree && !cree.from) fenDebutMission(cree);
          } catch (e) {
            // (plateforme, E5) Un matricule déjà celui d'une entreprise sur SkanFact : refusé sur sa case, comme un
            // matricule mal écrit (il ne se disait qu'en bas de l'écran).
            // (1.388.82, CE-16) Le refus de la base ne nomme pas de champ : un refus qui parle du matricule se dit sur sa case
            // aussi, pas en bas de l'écran, hors de la fenêtre.
            if (e && (e.champ === 'matriculeFiscal' || (!e.champ && /matricule/i.test(plainError(e))))) return refus($('#f-mat', layer), plainError(e));
            toast(plainError(e), 'error');
          }
        };
      },
      null,
      { garde: () => change() }
    );
  }

  // (1.340.0) Le dossier du portefeuille qui porte déjà ce client : même nom (sans accents, sans casse, sans ponctuation) ou
  // même matricule fiscal (ses chiffres et lettres).
  const cleNomDossier = n => String(n || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const cleMatDossier = m => String(m || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  function dossierDejaLa(f) {
    const n = cleNomDossier(f.name), m = cleMatDossier(f.matricule);
    return (S.dossiers || []).find(d => (n && cleNomDossier(d.name) === n) || (m && cleMatDossier(d.matricule) === m)) || null;
  }
  function questionDoublon(d, parMat) {
    return new Promise(resolve => {
      modal(`<h2>${esc(d.name)} est déjà dans ton portefeuille</h2>
        <p>${d.archived ? 'Son dossier est archivé : le désarchiver le remet dans les listes, avec ses mois et ses écritures.' : `${d.manual ? 'Tenu au cabinet' : 'Relié à SkanFact'}${d.matricule ? `, matricule ${esc(d.matricule)}` : ''}.`} Un second dossier séparerait ses pièces, ses écritures et sa conversation en deux.</p>
        <div class="modal-actions"><button type="button" class="btn" id="dq-non">Revenir</button><button type="button" class="btn" id="dq-creer">Créer quand même</button><button type="button" class="btn btn-primary" id="dq-ouvrir">Ouvrir son dossier</button></div>`,
      (layer, close) => {
        $('#dq-non', layer).onclick = () => { close(); resolve(null); };
        $('#dq-creer', layer).onclick = () => { close(); resolve('creer'); };
        // (CABPORTEFEUILLE-11) Deux clients peuvent s'appeler pareil, pas porter le même matricule : il désigne l'entreprise.
        if (parMat) { const cr = $('#dq-creer', layer); if (cr) cr.hidden = true; const t = $('p', layer); if (t) t.textContent = 'Ce matricule est déjà dans ton portefeuille : deux dossiers ne portent pas le même matricule. Ouvre celui-là, ou corrige le matricule.'; }
        $('#dq-ouvrir', layer).onclick = () => { close(); resolve('ouvrir'); };
      },
      () => resolve(null));
    });
  }

  // 10.14.1 — la liste collée depuis un tableur (6.8.0 : « un par un dans un formulaire, personne ne
  // le ferait ») ne vivait QUE dans l'assistant de démarrage : passé ce premier écran, « + Nouveau
  // dossier » n'offrait plus que la fiche d'un seul client, pendant que sa visite promettait « toute
  // la liste collée depuis ton tableur ». Le même moteur (`cab:importDossiers`), une porte de plus.
  // 10.14.1 (IMP-02) — une liste collée se MONTRE avant d'entrer : un décalage de colonne (le
  // téléphone pris pour le matricule, donc pour l'identifiant du dossier) ne se rattrape pas après
  // coup sans recréer le dossier. L'aperçu est calculé par le MÊME moteur que l'enregistrement
  // (`parseDossierLines`) : deux lectures donneraient deux listes.
  const CONSIGNE_LISTE = 'Un client par ligne. Depuis Excel, copie tes colonnes <strong>avec leur ligne de titres</strong> : '
    + 'elles se reconnaissent à leur titre (nom, matricule, email, téléphone, interlocuteur, forme, ville, activité, adresse, '
    + 'régime, TVA), dans n\'importe quel ordre, et une colonne qu\'on ne sait pas lire est laissée de côté et nommée. Tapées à '
    + 'la main, sépare-les par un point-virgule. '
    + 'Seul le nom est obligatoire ; tu vois ce qui entrera avant de valider.';
  function brancherApercuListe(champ, zone, bouton, peut) {
    if (!champ || !zone) return;
    const dessiner = () => {
      const txt = champ.value.trim();
      if (!txt) { zone.innerHTML = ''; return; }
      const r = K.parseDossierLines(txt, S.dossiers || []);
      const n = r.dossiers.length;
      // (1.368.1) Un matricule que l'ajout refuserait se montre ICI, sur sa ligne : il n'était nommé qu'après « Ajouter »,
      // sous un aperçu qui venait d'annoncer que tout entrerait.
      const mfFaux = d => !!d.matricule && !api.matriculeLisible(d.matricule);
      const faux = r.dossiers.filter(mfFaux);
      const cellule = (v, douteux) => v ? `<td class="${douteux ? 'douteux' : ''}">${esc(v)}${douteux ? ' <span class="small">(à vérifier)</span>' : ''}</td>` : '<td class="muted">—</td>';
      zone.innerHTML = `<div class="${n && !faux.length ? 'ok-box' : 'warn-box'} mb">${faux.length ? `<b>${pl(faux.length, 'matricule fiscal ne se lit pas', 'matricules fiscaux ne se lisent pas')}</b> (${esc(faux.slice(0, 3).map(d => d.name).join(', '))}${faux.length > 3 ? '…' : ''}) : écris-${faux.length > 1 ? 'les' : 'le'} en entier, comme « 1234567A/A/M/000 », ou efface-${faux.length > 1 ? 'les' : 'le'} — tu ${faux.length > 1 ? 'les' : 'le'} compléteras sur la fiche. Rien n'entre tant qu'${faux.length > 1 ? 'ils restent' : 'il reste'}.` : n ? `${pl(n, 'client entrera', 'clients entreront')} dans ton portefeuille` : 'Aucun nom de client reconnu.'}${
        r.ignorés.length ? ` · ${pl(r.ignorés.length, 'déjà là, ignoré', 'déjà là, ignorés')} : ${esc(r.ignorés.slice(0, 3).join(', '))}${r.ignorés.length > 3 ? '…' : ''}` : ''}${
        (r.enDouble || []).length ? ` · ${pl(r.enDouble.length, 'nom en double dans ta liste, pris une fois', 'noms en double dans ta liste, pris une fois')} : ${esc(r.enDouble.slice(0, 3).join(', '))}` : ''}${
        (r.nonLues || []).length ? ` · ${pl(r.nonLues.length, 'cellule non lue', 'cellules non lues')} (ni matricule, ni e-mail, ni téléphone) : ${esc(r.nonLues.slice(0, 3).map(x => `« ${x.valeur} » (${x.nom})`).join(', '))}` : ''}${
        r.colonnesIgnorees && r.colonnesIgnorees.length ? ` · ${pl(r.colonnesIgnorees.length, 'colonne laissée de côté', 'colonnes laissées de côté')} : ${esc(r.colonnesIgnorees.join(', '))}` : ''}</div>
        ${n ? `<div class="scroll-x" style="max-height:170px"><table class="list compact"><thead><tr><th>Nom</th><th>Matricule</th><th>Email</th><th>Téléphone</th></tr></thead>
          <tbody>${r.dossiers.slice(0, 50).map(d => `<tr><td>${esc(d.name)}</td>${mfFaux(d) ? `<td class="douteux">${esc(d.matricule)} <span class="small">(incomplet)</span></td>` : cellule(d.matricule)}${cellule(d.email, d.email && K.emailDouteux(d.email))}${(d.phone ? `<td class="nw">${esc(d.phone)}</td>` : '<td class="muted">—</td>')}</tr>`).join('')}</tbody></table></div>` : ''}`;
      // (1.374.0) Le prix se lit AVANT de valider, compté sur ce qui entrera : la fenêtre d'un dossier le disait, pas celle-ci.
      const prix = n && peut && typeof peut.plusieurs === 'function' ? peut.plusieurs(n) : '';
      if (prix && zone.firstElementChild) zone.firstElementChild.insertAdjacentHTML('afterend', `<p class="info-box small mb" id="cl-prix"><b>Ce que ça coûte.</b> ${esc(prix)}</p>`);
      if (bouton) bouton.textContent = n ? `Ajouter ${pl(n, 'client')}` : 'Ajouter ces clients';
      if (bouton) bouton.disabled = faux.length > 0;
    };
    champ.addEventListener('input', dessiner);
    dessiner();
  }
  // (1.371.0) La même fenêtre pour les deux autres listes du premier jour : les salariés d'un client et le tableau de ses
  // immobilisations. `o.lire(texte)` rend { items, refus, ignores, colonnesIgnorees } (le moteur, `K.parseSalariesLines`
  // et `K.parseBiensLines`) ; `o.motif(item)` ajoute un refus que seul l'écran sait dire ; `o.enregistrer(item)` est le
  // geste ordinaire, un par un. On voit ce qui entrera avant de valider ; une ligne refusée est nommée, les autres entrent.
  function collerTableauForm(o) {
    let change = () => false;
    modal(
      `<h2>${esc(o.titre)}</h2>
       <p class="small">${o.consigne}</p>
       <label class="field mt">${lbl(o.etiquette, o.bulle)}
         <textarea id="ct-liste" rows="9" placeholder="${esc(o.exemple)}"></textarea></label>
       <div id="ct-apercu" class="apercu-liste" aria-live="polite"></div>
       <div class="modal-actions"><button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok" disabled>${esc(o.bouton)}</button></div>`,
      (layer, close) => {
        change = suivreSaisie(layer);
        const champ = $('#ct-liste', layer), zone = $('#ct-apercu', layer), ok = $('#ok', layer);
        let bons = [];
        const dessiner = () => {
          const txt = champ.value.trim();
          if (!txt) { zone.innerHTML = ''; bons = []; ok.disabled = true; ok.textContent = o.bouton; return; }
          const r = o.lire(txt);
          const refus = r.refus.slice();
          bons = r.items.filter(x => { const m = o.motif ? o.motif(x) : ''; if (m) refus.push({ ligne: 0, nom: o.nom(x), motif: m }); return !m; });
          const n = bons.length;
          zone.innerHTML = `<div class="${n && !refus.length ? 'ok-box' : 'warn-box'} mb" id="ct-bilan"><b>${n ? `${pl(n, o.un)} ${n > 1 ? 'entreront' : 'entrera'}` : `Aucun ${o.un} à ajouter`}</b>${
            refus.length ? ` · ${pl(refus.length, 'ligne refusée', 'lignes refusées')} : ${esc(refus.slice(0, 4).map(x => `${x.ligne ? `ligne ${x.ligne}` : ''}${x.nom ? `${x.ligne ? ' (' : ''}${x.nom}${x.ligne ? ')' : ''}` : ''}, ${x.motif}`).join(' ; '))}${refus.length > 4 ? '…' : ''}` : ''}${
            r.ignores.length ? ` · ${pl(r.ignores.length, 'déjà là, ignoré', 'déjà là, ignorés')} : ${esc(r.ignores.slice(0, 3).join(', '))}${r.ignores.length > 3 ? '…' : ''}` : ''}${
            r.colonnesIgnorees.length ? ` · ${pl(r.colonnesIgnorees.length, 'colonne laissée de côté', 'colonnes laissées de côté')} : ${esc(r.colonnesIgnorees.join(', '))}` : ''}</div>
            ${o.avertir && o.avertir(bons) ? `<div class="warn-box mb" id="ct-avertir">${o.avertir(bons)}</div>` : ''}
            ${n ? `<div class="scroll-x" style="max-height:190px"><table class="list compact"><thead><tr>${o.colonnes.map(c => `<th${c[2] ? ' class="num"' : ''}>${esc(c[0])}</th>`).join('')}</tr></thead>
              <tbody>${bons.slice(0, 50).map(x => `<tr>${o.colonnes.map(c => `<td${c[2] ? ' class="num"' : ''}>${c[1](x) || '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${
              n > 50 ? `<p class="small muted">Les 50 premiers sur ${n} ; tous entreront.</p>` : ''}` : ''}`;
          ok.disabled = !n; ok.textContent = n ? `Ajouter ${pl(n, o.un)}` : o.bouton;
        };
        champ.addEventListener('input', dessiner);
        $('#no', layer).onclick = close;
        ok.onclick = async () => {
          if (!bons.length) return refus(champ, `Colle au moins un ${o.un}, un par ligne.`);
          ok.disabled = true; champ.disabled = true;
          const liste = bons.slice(), rates = [];
          let faits = 0;
          // (1.390.385, N12) En un seul envoi quand la liste le sait ; sinon un par un.
          if (o.enregistrerTout) {
            ok.textContent = `Ajout ${liste.length > 1 ? `des ${liste.length} ${o.un}s` : `du ${o.un}`}…`;
            try { const r = await o.enregistrerTout(liste); faits = r.faits; rates.push(...r.refuses.map(x => `${x.nom} (${x.motif})`)); } catch (e) { ok.disabled = false; champ.disabled = false; dessiner(); return refus(champ, `Rien n'est entré : ${plainError(e)}`); }
          } else for (const x of liste) {
            ok.textContent = `${faits + rates.length + 1} sur ${liste.length}…`;
            try { await o.enregistrer(x); faits++; } catch (e) { rates.push(`${o.nom(x)} (${plainError(e)})`); }
          }
          change = () => false; close();
          toast(`${faits ? `${pl(faits, o.un)} ajouté${faits > 1 ? 's' : ''}` : `Aucun ${o.un} ajouté`}${rates.length ? ` · ${pl(rates.length, 'refusé', 'refusés')} : ${rates.slice(0, 2).join(' ; ')}${rates.length > 2 ? '…' : ''}` : ''}.`, rates.length ? 'error' : undefined);
          if (o.apres) await o.apres();
        };
      },
      null,
      { garde: () => change() }
    );
  }
  function collerSalariesForm(root, dossier) {
    const s = livresState;
    collerTableauForm({
      titre: 'Coller une liste de salariés', bulle: 'pa.liste', etiquette: 'Un salarié par ligne', un: 'salarié', bouton: 'Ajouter ces salariés',
      consigne: 'Depuis Excel, copie tes colonnes <strong>avec leur ligne de titres</strong> : nom, CIN, n° CNSS, poste, contrat, salaire brut, date d\'embauche, enfants. Elles se reconnaissent à leur titre, dans n\'importe quel ordre. Le nom et le salaire brut sont obligatoires ; tu vois ce qui entrera avant de valider.',
      exemple: 'Nom ; Poste ; Salaire brut ; Date d\'embauche\nAmine Ben Salah ; Boulanger ; 1 250,500 ; 01/03/2022\nSonia Khelifi ; Vendeuse ; 900 ; 15/09/2024',
      // Un n° CNSS mal écrit ne retient pas le salarié à la porte : il entre sans numéro, et la ligne le dit (la paie le
      // réclamera avant la déclaration du trimestre).
      lire: txt => { const r = K.parseSalariesLines(txt, { nombre: KC.nombreStrict, annee: s.annee, existants: (s.livre && s.livre.salaries) || [] });
        r.salaries.forEach(x => { if (x.cnss && !KC.lireMatriculeCnss(x.cnss).ok) { x.cnssIllisible = x.cnss; x.cnss = ''; } });
        return { items: r.salaries, refus: r.refus, ignores: r.ignores, colonnesIgnorees: r.colonnesIgnorees }; },
      nom: x => x.nom,
      // (1.390.260, essai en production « Cabinet ») Une date d'embauche absente devenait le 1er janvier en silence : un
      // « (à préciser) » discret dans la colonne. Elle se dit au-dessus du tableau, avant d'entrer.
      avertir: bons => { const n = bons.filter(x => x.embaucheSupposee).length;
        return n ? `<b>${esc(pl(n, 'date d\'embauche manque', 'dates d\'embauche manquent'))}</b> : ${n > 1 ? 'elles entreront' : 'elle entrera'} au ${esc(fmtJour(`${s.annee}-01-01`))}, à corriger sur ${n > 1 ? 'les fiches' : 'la fiche'} avant la paie. Si ta colonne existe, donne-lui le titre « Date d'embauche ».` : ''; },
      motif: x => (KC.salarieValide(x).ok ? '' : KC.salarieValide(x).motif),
      colonnes: [['Nom', x => esc(x.nom)], ['Poste', x => esc(x.poste)], ['Contrat', x => esc(x.contrat.toUpperCase())], ['N° CNSS', x => (x.cnssIllisible ? `<span class="small douteux">« ${esc(x.cnssIllisible)} » illisible : laissé vide</span>` : esc(x.cnss))],
        ['Embauche', x => `${esc(fmtJour(x.embauche))}${x.embaucheSupposee ? ' <span class="small douteux">(à préciser)</span>' : ''}`],
      // (1.390.385) Sa famille change son impôt : ce qui a été lu se voit avant d'entrer.
      ['Famille', x => esc([x.chefDeFamille ? 'chef de famille' : '', x.enfants ? pl(x.enfants, 'enfant') : ''].filter(Boolean).join(', '))], ['Brut', x => esc(montant(x.brut)), 1]],
      enregistrerTout: async l => { const r = await api.saveSalaries({ dossierId: dossier.id, annee: s.annee, salaries: l.map(({ embaucheSupposee: _e, cnssIllisible: _c, ...v }) => ({ ...v, id: '' })) }); s.livre = r.livre; return r; },
      apres: () => drawLivres(root, dossier)
    });
  }
  function collerBiensForm(root, dossier) {
    const s = livresState;
    collerTableauForm({
      titre: 'Coller le tableau des immobilisations', bulle: 'im.liste', etiquette: 'Un bien par ligne', un: 'bien', bouton: 'Ajouter ces biens',
      consigne: 'Depuis Excel, copie le tableau <strong>avec sa ligne de titres</strong> : désignation, date de mise en service, valeur d\'acquisition HT, durée (années) ou taux d\'amortissement, compte, compte d\'amortissement. La durée se déduit du taux. Amortissement linéaire, à vérifier avec le tableau d\'origine ; tu vois ce qui entrera avant de valider.',
      exemple: 'Désignation ; Date de mise en service ; Valeur HT ; Taux\nFour rotatif ; 15/03/2023 ; 45 000,000 ; 10 %\nCamionnette ; 01/06/2024 ; 62 000,000 ; 20 %',
      lire: txt => { const r = K.parseBiensLines(txt, { nombre: KC.nombreStrict, annee: s.annee, duree: KC.dureeLue, anneesDuTaux: KC.anneesDuTaux, familles: KC.DEFAULT_ASSET_CLASSES, existants: (s.livre && s.livre.immobilisations) || [] }); return { items: r.biens, refus: r.refus, ignores: r.ignores, colonnesIgnorees: r.colonnesIgnorees }; },
      nom: x => x.libelle,
      motif: x => { const v = KC.immoValide(ficheDuBienColle(x)); return !v.ok ? v.motifs[0] : x.compteAmort && !/^28\d*$/.test(x.compteAmort) ? `« ${x.compteAmort} » n'est pas un compte d'amortissement : il commence par 28` : ''; },
      colonnes: [['Désignation', x => esc(x.libelle)], ['Mise en service', x => esc(fmtJour(x.dateMiseEnService))], ['Durée', x => `${esc(String(x.duree).replace('.', ','))} ans${x.dureeProposee ? ' <span class="small douteux">(proposée)</span>' : ''}`],
        ['Compte', x => esc(ficheDuBienColle(x).compte)], ['Amortissement', x => esc(ficheDuBienColle(x).compteAmort)], ['Valeur HT', x => esc(montant(x.valeur)), 1]],
      enregistrer: async x => { const r = await api.saveImmobilisation({ dossierId: dossier.id, annee: s.annee, fiche: ficheDuBienColle(x) }); s.livre = r.livre; },
      apres: () => chargerImmobilisations(root, dossier)
    });
  }
  // La fiche d'un bien collé : les comptes du tableau, sinon ceux que le formulaire aurait proposés (la famille, le 28 du bien
  // que le plan tient, 681).
  const ficheDuBienColle = x => { const compte = x.compte || KC.compteDeFamille(x.famille) || '22';
    return { libelle: x.libelle, famille: x.famille, dateMiseEnService: x.dateMiseEnService, dateAcquisition: x.dateAcquisition, valeur: x.valeur, residuelle: 0,
      duree: x.duree, methode: 'lineaire', compte, compteAmort: x.compteAmort || compteAmortDe(livresState.livre, compte), compteDotation: x.compteDotation || compteRoleCl(livresState.livre, 'dotations') }; };
  function collerDossiersForm(peut) {
    let change = () => false;
    modal(
      `<h2>Coller une liste de clients</h2>
       <p class="small">${CONSIGNE_LISTE} Un client déjà dans ton portefeuille est ignoré et nommé.</p>
       <label class="field mt">${lbl('Un client par ligne', 'd.liste')}
         <textarea id="cl-liste" rows="9" spellcheck="false" placeholder="Menuiserie Trabelsi SUARL ; 1122334A/M/P/000 ; contact@trabelsi.tn&#10;Pharmacie El Menzah&#10;Café des Jasmins"></textarea></label>
       <div id="cl-apercu" class="apercu-liste" aria-live="polite"></div>
       <div class="modal-actions"><button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok">Ajouter ces clients</button></div>`,
      (layer, close) => {
        change = suivreSaisie(layer);
        brancherApercuListe($('#cl-liste', layer), $('#cl-apercu', layer), $('#ok', layer), peut);
        $('#no', layer).onclick = close;
        $('#ok', layer).onclick = async () => {
          const txt = $('#cl-liste', layer).value.trim();
          if (!txt) return refus($('#cl-liste', layer), 'Colle au moins un nom de client, un par ligne.');
          try {
            const r = await api.importDossiers(txt);
            const ignores = (r.ignorés || []);
            if (!r.added) return refus($('#cl-liste', layer), ignores.length
              ? `Aucun client ajouté : ${pl(ignores.length, 'client')} déjà dans ton portefeuille (${ignores.slice(0, 3).join(', ')}${ignores.length > 3 ? '…' : ''}).`
              : 'Aucun nom de client n\'a été reconnu dans cette liste.');
            const avant = new Set((S.dossiers || []).map(x => x.id));
            S = r.state; close(); render();
            toast(`${pl(r.added, 'client')} ajouté${r.added > 1 ? 's' : ''} à ton portefeuille`
              + (ignores.length ? ` — ${pl(ignores.length, 'doublon')} ignoré${ignores.length > 1 ? 's' : ''} : ${ignores.slice(0, 3).join(', ')}` : '') + '.');
            const neufs = (S.dossiers || []).filter(x => !avant.has(x.id) && x.manual && !x.from);
            if (neufs.length) fenDebutMission(neufs.length === 1 ? neufs[0] : neufs);
          } catch (e) { toast(plainError(e), 'error'); }
        };
      },
      null,
      { garde: () => change() }
    );
  }

  function dossierForm(dossier, opts) {
    let change = () => false;
    modal(
      `<h2>Fiche du dossier</h2>
       ${dossierFields(dossier)}
       ${!dossier.manual
         ? `<p class="muted small mt">Ce client est sur SkanFact : son nom et son matricule sont ceux qu'il y a donnés, lui seul les change.</p>`
         : ''}
       <div class="modal-actions">
         <button class="btn btn-danger" id="del">Retirer du portefeuille…</button>
         <span class="grow"></span>
         <button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (layer, close) => {
        change = suivreSaisie(layer);
        // Ouverte pour UNE case (le matricule CNSS que le fichier du trimestre réclame), elle y va.
        if (opts && opts.focus) { const c = $(opts.focus, layer); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); if (c.type !== 'checkbox' && typeof c.select === 'function') c.select(); } }
        $('#del', layer).onclick = async () => {
          const ok = await confirmTyped('Retirer ce dossier du portefeuille ?',
            `<p>Le dossier <strong>${esc(dossier.name)}</strong> sort de ton portefeuille : ni toi ni ton équipe ne le verrez plus.</p>
             <p class="muted small">${dossier.manual
    ? 'Tu tiens ce dossier pour un client hors SkanFact : il ne se retire que s\'il n\'a aucune écriture (un dossier créé par erreur). Si le client est simplement parti, préfère <strong>l\'archivage</strong> : il disparaît des listes sans rien perdre.'
    : 'Rien ne s\'efface : ses livres sont ceux de ton client, qui les garde. Pour que ton cabinet le reprenne, il faudra qu\'il te propose à nouveau le mandat.'}</p>`,
            'RETIRER', 'Retirer');
          if (!ok) return;
          try {
            S = await api.deleteDossier(dossier.id);
            close(); location.hash = '#/dossiers'; render(); toast('Dossier retiré du portefeuille.');
          } catch (e) { toast(plainError(e), 'error'); }
        };
        $('#ok', layer).onclick = async () => {
          const f = readDossierFields(layer);
          // (CABPORTEFEUILLE-10) On relève TOUTES les cases fautives, on les montre en rouge, la première avec le curseur :
          // une faute à la fois faisait cliquer « Enregistrer » autant de fois qu'il y avait de cases à reprendre, et
          // l'adresse, le téléphone ou les honoraires illisibles n'étaient refusés qu'après coup, par le serveur.
          const fautes = []; const faute = (sel, msg) => fautes.push([$(sel, layer), msg]);
          if (!f.name) faute('#f-name', 'Le nom du client manque : écris sa raison sociale.');
          if (dossier.manual && !matriculeFiscalLisible(f.matricule)) faute('#f-mat', MATRICULE_FISCAL_FORME);
          // (CABPORTEFEUILLE-11) Deux dossiers ne portent jamais le même matricule : il désigne l'entreprise.
          const cleM = dossier.manual ? cleMatDossier(f.matricule) : '';
          const dejaM = cleM && cleM !== cleMatDossier(dossier.matricule) ? (S.dossiers || []).find(x => x.id !== dossier.id && cleMatDossier(x.matricule) === cleM) : null;
          if (dejaM) faute('#f-mat', `Ce matricule est déjà celui ${deFr(dejaM.name)}${dejaM.archived ? ' (archivé)' : ''}, dans ton portefeuille : deux dossiers ne portent pas le même. Relis-le sur la carte d'identification fiscale ${deFr(f.name || dossier.name)}.`);
          if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) faute('#f-email', 'L\'adresse e-mail ne se lit pas : écris-la comme « gerant@entreprise.tn ».');
          if (!telephoneLisible(f.phone)) faute('#f-phone', TELEPHONE_FORME);
          const hon = String(($('#f-fees', layer) || { value: '' }).value).trim(), honN = KC.nombreStrict(hon);
          if (hon && (!Number.isFinite(honN) || honN < 0)) faute('#f-fees', Number.isFinite(honN) ? 'Les honoraires ne peuvent pas être négatifs : écris le montant mensuel HT, ou laisse la case vide.' : 'Les honoraires s\'écrivent en dinars, comme « 450,000 » : le montant mensuel HT.');
          // Un matricule CNSS se refuse À LA SAISIE quand sa forme est fausse : sinon le refus
          // n'arriverait qu'au fichier du trimestre, le jour de l'échéance.
          if (f.cnssEmployeur && !KC.lireMatriculeCnss(f.cnssEmployeur).ok) faute('#f-cnss', 'Le matricule CNSS s\'écrit 123456-72 : huit chiffres au plus, puis la clé sur deux.');
          if (f.cnssCode && !/^\d{1,4}$/.test(f.cnssCode)) faute('#f-cnss-code', 'Le code d\'exploitation tient en quatre chiffres (0000 pour le code ordinaire).');
          const mois = K.moisTape($('#f-from', layer).value);
          if (!mois.ok) faute('#f-from', mois.motif);
          const avantT = K.moisTape($('#f-avant', layer).value);
          if (!avantT.ok) faute('#f-avant', avantT.motif);
          if (fautes.length) {
            for (const [el, msg] of fautes.slice(1).reverse()) refus(el, msg);
            return refus(fautes[0][0], fautes.length > 1 ? `${fautes[0][1]} (Et ${pl(fautes.length - 1, 'autre case', 'autres cases')} en rouge.)` : fautes[0][1]);
          }
          try {
            const patch = { ...f };
            // Le nom et le matricule partent avec la fiche : ceux d'un dossier tenu se corrigent (brique 57).
            const r = await api.saveDossier(dossier.id, patch);
            S = r.state;
            close();
            // Corriger le matricule d'un dossier sans paquet change son identifiant : il faut suivre,
            // sinon la fiche qu'on vient d'enregistrer affiche « ce dossier n'existe plus ».
            if (r.id && r.id !== dossier.id) location.hash = '#/dossier/' + encodeURIComponent(r.id);
            else render();
            toast('Fiche enregistrée.');
            // (plateforme) 1.72.0 — ouverte depuis un document du personnel (le gérant à renseigner), elle y revient.
            if (opts && opts.apres && !(r.id && r.id !== dossier.id)) opts.apres();
          } catch (e) {
            // (plateforme, E5) Un matricule déjà celui d'une entreprise sur SkanFact : refusé sur sa case.
            if (e && (e.champ === 'matriculeFiscal' || (!e.champ && /matricule/i.test(plainError(e))))) return refus($('#f-mat', layer), plainError(e));
            toast(plainError(e), 'error');
          }
        };
      },
      null,
      { garde: () => change() }
    );
  }

  // ---------- relances ----------
  const drawRelances = view => chezQui(relState.qui, () => pageRelances(view));
  function pageRelances(view) {
    const toutes = lignesRelances();
    // La sélection venue d'une échéance. On la compare sur le NOM, parce que c'est ce que
    // `ligneEcheance` retient — et on garde ce qui reste à relancer : un client qui a envoyé son
    // mois entre-temps n'a plus rien à faire ici, même si l'échéance le nommait tout à l'heure.
    const filtre = Array.isArray(relState.seulement) ? new Set(relState.seulement) : null;
    const rows = filtre ? toutes.filter(r => filtre.has(r.name)) : toutes;
    // Une coche posée sur un client qui a envoyé son mois entre-temps n'a plus de sens : on la
    // laisse tomber au lieu de relancer quelqu'un qui n'a plus rien à envoyer.
    relState.coches = new Set([...relState.coches].filter(id => rows.some(r => r.id === id)));
    const coches = rows.filter(r => relState.coches.has(r.id));
    const rel = K.relanceDue({ ...S, dossiers: mesDossiers() });
    // « Personne à relancer : tous tes dossiers sont à jour » félicitait un cabinet qui n'a AUCUN
    // dossier. C'est la règle de la 7.0.0 — avant d'écrire une phrase rassurante, vérifier que
    // l'univers concerné est non vide — et c'était la seule des trois pages qui ne l'appliquait pas :
    // Échéances et Écritures ont leur état vide avec son geste depuis toujours.
    if (!K.dossierList(S).length) {
      relState.seulement = null; relState.depuis = ''; relState.coches.clear();
      view.innerHTML = `<div class="page-head"><h1>Relances</h1></div>
        <div class="panel"><h2>Aucun client pour l'instant</h2>
          <p>Cette page réunit les clients dont il te manque un mois, avec le message déjà écrit : les mois
          manquants sont nommés dedans, et la relance est enregistrée pour que tu saches, lundi, qui tu as
          déjà relancé.</p>
          <div class="modal-actions"><button class="btn btn-primary" id="rl-nd">Ajouter un client…</button></div></div>`;
      $('#rl-nd').onclick = () => newDossierForm();
      return;
    }
    // 10.12.0 (U-11) — un seul vert : le geste de GROUPE quand il y a plusieurs clients à relancer,
    // le « Écrire » de la ligne quand il n'y en a qu'un. Chaque ligne portait son « Écrire » en vert :
    // quatre boutons verts pour trois clients, et plus aucun ne disait par où commencer. Le bouton
    // de la ligne reste visible (c'est le geste pour lequel la page existe, 7.29.0) — sans couleur.
    // (1.334.0) Deux écrans, une même question (« à qui manque-t-il des pièces ? ») : les Échéances disaient « 2 pièces
    // reçues, à classer » du client que cette page proposait de relancer. Un client qui a envoyé des pièces les attend
    // classées, pas une relance ; un client relancé aujourd'hui ne se relance pas deux fois dans la journée. Les deux
    // restent dans la liste (la pastille la compte), mais ni le vert ni « Relancer tout le monde » ne les visent.
    const dossierDe = id => (S.dossiers || []).find(x => x.id === id);
    const piecesPar = new Map();
    for (const pc of piecesLues.pieces || []) piecesPar.set(pc.entreprise, (piecesPar.get(pc.entreprise) || 0) + 1);
    const aRelancer = r => !piecesPar.get(r.id) && !relanceAujourdhui(dossierDe(r.id));
    const candidats = rows.filter(aRelancer);
    const groupeVisible = coches.length > 0 || candidats.length > 1;
    const verte = groupeVisible ? null : (candidats[0] || rows.find(r => piecesPar.get(r.id)) || null);
    const vertLigne = r => (r === verte ? 'btn btn-primary btn-sm' : 'btn btn-sm');
    const nAuj = rows.filter(r => relanceAujourdhui(dossierDe(r.id))).length, nPieces = rows.filter(r => piecesPar.get(r.id)).length;
    const phraseRel = rows.length ? [`${pl(rows.length, 'client')} à qui il manque un mois`,
      nAuj ? `${nAuj > 1 ? `${nAuj} relancés` : '1 relancé'} aujourd'hui` : '',
      nPieces ? `${nPieces > 1 ? `${nPieces} ont` : '1 a'} envoyé des pièces, à classer` : ''].filter(Boolean).join(' · ') : '';
    // « Tous tes dossiers sont à jour » sur trois cents clients HORS SkanFact : aucun n'envoie de
    // paquet, donc aucun ne peut être « à jour » (10.14.0, saturation ; `hors` n'est pas `ok`, 6.8.0).
    // La phrase dit ce qu'on sait : combien envoient, et que les autres n'ont rien à t'envoyer.
    const phraseRienARelancer = () => {
      // Les dossiers de la portée (1.334.0) : Rim ne lit pas « tes 10 clients » quand on lui en confie deux.
      const vus = new Set(mesDossiers().map(d => d.id));
      const tous = K.dossierList(S).filter(r => vus.has(r.id));
      const envoient = tous.filter(r => r.level !== 'hors').length;
      // (1.390.148, CP-32) Une relance qu'on vient de noter (une pièce demandée à un client tenu au cabinet) ne disparaît
      // pas derrière « Personne à relancer » : la page dit la dernière, et mène à la fiche qui la garde.
      const derniere = tous.map(r => dossierDe(r.id)).filter(Boolean).map(d => ({ d, r: derniereRelance(d) })).filter(x => x.r)
        .sort((a, b) => Number(b.r.at) - Number(a.r.at))[0];
      const suite = derniere ? ` <span class="rl-derniere">Ta dernière relance : <a href="#/dossier/${encodeURIComponent(derniere.d.id)}">${esc(derniere.d.name || 'ce client')}</a>, ${esc(jourRelance(derniere.r.at))} — elle se relit sur sa fiche.</span>` : '';
      if (!envoient) return `<div class="info-box">Personne à relancer : ${tous.length === 1 ? 'ton client n\'est pas sur SkanFact. Tu tiens ses livres au cabinet, et aucun mois ne lui est réclamé' : `aucun de tes ${esc(pl(tous.length, 'client'))} n'est sur SkanFact. Tu tiens leurs livres au cabinet, et aucun mois ne leur est réclamé`}.${suite}</div>`;
      return `<div class="todo-ok">Personne à relancer : ${envoient === 1 ? 'ton client sur SkanFact est à jour' : `tes ${esc(pl(envoient, 'client'))} sur SkanFact sont à jour`}${envoient < tous.length ? (tous.length - envoient > 1 ? ` — les ${esc(String(tous.length - envoient))} autres sont tenus au cabinet : aucun mois ne leur est réclamé` : ' — l\'autre est tenu au cabinet : aucun mois ne lui est réclamé') : ''}.${suite}</div>`;
    };
    // Trois cents clients en retard faisaient trois cents lignes d'un bloc : on pagine ce qu'on NOMME.
    // Le geste de groupe, lui, porte sur tous ceux qui restent à relancer — pas sur la page.
    const pagerRel = pagerBar(rows.length, relState.pg, 'client');
    const rowsPage = paginate(rows, relState.pg);
    view.innerHTML = `
      ${/* U-13 — l'explication de la page vit dans la bulle du titre (règle 9.4.9) : un paragraphe
            permanent s'intercalait entre deux bandeaux, avant le premier nom. */''}
      <div class="cab-page" id="page-rel">${ctxCabinet()}
      <div class="page-head"><div><h1>Relances ${info('r.page')}</h1>${phraseRel ? `<p class="muted" id="rl-phrase">${esc(phraseRel)}</p>` : ''}</div>
        ${groupeVisible || demandeMoisPossible() ? `<div class="actions">${demandeMoisPossible() ? `<button class="btn" id="rl-mois">${esc(nomDemandeMois(dernierMoisFini()))}…</button>` : ''}${groupeVisible ? `<button class="btn btn-primary" id="group">${
  coches.length ? `Relancer ${pl(coches.length, 'client')} coché${coches.length > 1 ? 's' : ''}`
    : candidats.length === rows.length && !filtre && !relState.qui ? 'Relancer tout le monde' : `Relancer ${pl(candidats.length, 'client')}`}</button>${info('r.group')}` : ''}</div>` : ''}</div>
      ${filtre ? `<div class="banner"><span><strong>${pl(rows.length, 'client')}</strong> sur ${toutes.length}${
  relState.depuis ? ` — ceux qu'il te manque pour « ${esc(relState.depuis)} »` : ''}.</span>
        <button class="btn btn-sm" id="rl-tout">Voir tout le monde</button></div>` : ''}
      ${/* `rel.due` vaut « le jour de relance est ATTEINT », pas « c'est aujourd'hui » : le 23 avec
            un jour réglé au 10, la phrase doit dire que le jour est passé, pas que c'est lui. */''}
      ${rel.due && rel.total ? `<p class="small mb" id="rl-jour">On est le <strong>${rel.jour}</strong>${rel.jour === rel.day
    ? ', le jour de relance du cabinet.' : ` : le jour de relance du cabinet, le ${rel.day}, est passé.`}
        ${[
    rel.count ? `${pl(rel.count, 'dossier')} ${rel.count > 1 ? 'ont' : 'a'} des mois manquants` : '',
    rel.provisoires ? `${pl(rel.provisoires, rel.count ? 'autre' : 'dossier')} ${rel.provisoires > 1 ? 'ont' : 'a'} envoyé un mois qui n'est pas clôturé` : ''
  ].filter(Boolean).join(', et ')}.</p>` : ''}
      ${rows.length ? `<div class="scroll-x"><table class="list">
        ${/* M11 — « tout le monde ou personne » : un comptable relance les cinq clients d'une
              échéance, ou ceux qu'il n'a pas eus au téléphone. La case d'en-tête coche ce que
              l'écran MONTRE, jamais les soixante — cocher ce qu'on ne voit pas est un piège. */''}
        <thead><tr>
          <th class="nw sel-col"><input type="checkbox" id="rl-all" aria-label="Tout cocher sur cette page"
            ${rowsPage.length && rowsPage.every(r => relState.coches.has(r.id)) ? 'checked' : ''}></th>
          <th class="nw">Client</th><th class="nw">Contact</th><th class="nw">Ce qui manque</th><th class="nw">Dernière relance</th><th></th></tr></thead>
        <tbody>${rowsPage.map(r => `<tr>
          <td class="nw sel-col"><input type="checkbox" data-sel="${esc(r.id)}" aria-label="Relancer ${esc(r.name)}" ${relState.coches.has(r.id) ? 'checked' : ''}></td>
          <td class="nw"><span class="dot-lvl ${r.level === 'ok' ? '' : esc(r.level)}"></span>${esc(r.name)}</td>
          <td class="muted nw">${esc(r.email || r.phone || '— à renseigner')}</td>
          <td>${r.missingCount
            ? esc(K.missingLabel(r.missingMonths))
            : `<span class="muted">${pl(r.provisionalCount, 'mois', 'mois')} non clôturé${r.provisionalCount > 1 ? 's' : ''}</span>`}${piecesPar.get(r.id) ? `<br><small class="rl-pieces">${esc(pl(piecesPar.get(r.id), 'pièce reçue', 'pièces reçues'))}, à classer</small>` : ''}</td>
          <td class="muted nw">${(() => { const rec = derniereRelance(dossierDe(r.id)); if (!rec) return 'jamais'; const c = canalRelance(rec); return `${esc(fmtDay(rec.at))} <span class="small">(${esc(ago(rec.at))}${c ? `, ${esc(c)}` : ''})</span>`; })()}</td>
          ${rowMenuCell(r.id, piecesPar.get(r.id) ? `<button class="${vertLigne(r)}" data-rl-pieces="${esc(r.id)}">Ouvrir les pièces</button>` : `<button class="${vertLigne(r)}" data-rel="${esc(r.id)}">Écrire</button>`)}</tr>`).join('')}</tbody></table></div>${pagerRel}`
        : phraseRienARelancer()}</div>`;
    const findRow = id => K.dossierList(S).find(x => x.id === id);
    // « Écrire » reste le seul bouton visible de la ligne : c'est le geste pour lequel cette page
    // existe, et l'enfouir dans un menu ajouterait un clic à ce qu'on vient y faire. Le reste — qui
    // n'a pas à occuper une place permanente — vit dans le menu.
    $$('[data-rel]', view).forEach(b => { b.onclick = e => { e.stopPropagation(); const r = findRow(b.dataset.rel); if (r) writeRelance(r); }; });
    $$('[data-rl-pieces]', view).forEach(b => { b.onclick = e => { e.stopPropagation(); location.hash = `#/pieces/${encodeURIComponent(b.dataset.rlPieces)}`; }; });
    $$('[data-portee-page]', view).forEach(b => { b.onclick = () => { prefs.set('portee', b.dataset.porteePage); relState.coches.clear(); render(); }; });
    const qt = $('[data-qui-tous]', view); if (qt) qt.onclick = () => { relState.qui = ''; relState.coches.clear(); relState.pg.page = 1; render(); };
    const appeler = async (r) => {
      try { await api.tel({ number: r.phone }); await recordRelance(r, 'tel'); render(); }
      catch (e) { toast(plainError(e), 'error'); }
    };
    bindRowMenus(view, id => {
      const r = findRow(id); if (!r) return [];
      return [
        { icon: 'cloche', label: 'Écrire la relance', hint: 'Le message tout prêt, avec les mois qui manquent', run: () => writeRelance(r) },
        r.phone ? { icon: 'telephone', label: 'Appeler le client', hint: `${r.phone} — l'appel est noté comme une relance`, run: () => appeler(r) } : null,
        { sep: true },
        { icon: 'dossier', label: 'Ouvrir le dossier', hint: 'Ses mois, ses chiffres et son historique', run: () => { location.hash = '#/dossier/' + encodeURIComponent(r.id); } },
        // Le métier du Cabinet est une BOUCLE : un paquet arrive, on vérifie, on écrit, on exporte,
        // on relance qui n'a rien envoyé. Chaque écran doit finir par le geste suivant — c'est ce
        // que l'Aide de l'app entreprise applique depuis la 7.27.0, et qu'aucune page du Cabinet
        // n'appliquait. Avant d'écrire à quelqu'un, on va voir ce qu'on a déjà de lui.
        { icon: 'contrat', label: 'Ouvrir sa comptabilité', hint: 'Livre-journal, grand livre, balance, saisie',
          run: () => { location.hash = '#/dossier/' + encodeURIComponent(r.id) + '/comptabilite'; } }
      ];
    });
    // « Relancer tout le monde » porte sur ce que l'écran MONTRE : sous filtre, il ne peut pas
    // relancer soixante clients pendant que le bandeau en annonce onze (règle 7.16.0).
    const dm = $('#rl-mois'); if (dm) dm.onclick = () => fenDemandeMois();
    const g = $('#group'); if (g) g.onclick = () => groupRelance((coches.length ? coches : candidats).slice());
    $$('[data-sel]', view).forEach(c => {
      c.onchange = () => {
        if (c.checked) relState.coches.add(c.dataset.sel); else relState.coches.delete(c.dataset.sel);
        render();
      };
    });
    const all = $('#rl-all'); if (all) all.onchange = () => {
      // La case d'en-tête porte sur ce que l'écran MONTRE : sous filtre, cocher soixante clients
      // pendant que le bandeau en annonce onze serait exactement le chiffre qui ment (7.16.0).
      // Depuis la pagination (10.14.0), ce que l'écran montre est la PAGE : la case la coche, elle.
      rowsPage.forEach(r => { if (all.checked) relState.coches.add(r.id); else relState.coches.delete(r.id); });
      render();
    };
    bindPager(view, render, relState.pg);
    const rt = $('#rl-tout'); if (rt) rt.onclick = () => { relState.seulement = null; relState.depuis = ''; relState.pg.page = 1; render(); };
  }

  async function recordRelance(row, via, note) {
    try { S = await api.noteRelance(row.id, row.missingMonths || [], via, note || ''); }
    catch (e) { toast(plainError(e), 'error'); }
  }

  // (1.184.0) La relance de la page Relances, de la fiche et des livres : la même fenêtre que partout (fenEcrire), la
  // messagerie SkanFact d'abord, WhatsApp et l'e-mail au choix.
  function writeRelance(row, onDone) {
    const D = (S.dossiers || []).find(x => x.id === row.id);
    if (!D) { if (onDone) onDone(); return; }
    fenEcrire(D, { mois: (row.missingMonths || []).slice(), ...(onDone ? { onDone } : {}), rang: row.rang || '' });
  }

  // Douze retardataires ne doivent pas coûter douze allers-retours dans la liste.
  function groupRelance(rows) {
    const total = rows.length;
    const next = () => {
      const r = rows.shift();
      if (!r) { render(); return toast('Tournée de relances terminée.'); }
      const fresh = K.dossierList(S).find(x => x.id === r.id) || r;
      // (revue du 23/12) Une fenêtre après l'autre, sans dire combien il en reste : « 2 sur 4 » en tête.
      writeRelance({ ...fresh, rang: total > 1 ? `${total - rows.length} sur ${total}` : '' }, next);
    };
    next();
  }

  function noteRelanceForm(row) {
    modal(
      `<h2>Noter une relance</h2>
       <p class="muted small">Tu l'as appelé, croisé, ou relancé depuis ton téléphone : garde-en la trace ici.</p>
       <label class="field">${lbl('Moyen', 'r.via')}<select id="n-via">${K.RELANCE_WAYS.map(w => `<option value="${esc(w.id)}">${esc(w.label)}</option>`).join('')}</select></label>
       <label class="field mt">${lbl('Note', 'r.note')}<input type="text" id="n-note" placeholder="« promet d'envoyer avant vendredi »"></label>
       <div class="modal-actions"><button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (layer, close) => {
        $('#no', layer).onclick = close;
        $('#ok', layer).onclick = async () => {
          await recordRelance(row, $('#n-via', layer).value, $('#n-note', layer).value.trim());
          close(); render(); toast('Relance enregistrée.');
        };
      }
    );
  }

  // ---------- le calendrier des échéances ----------
  //
  // Une liste de dates, un comptable en a déjà une. Ce que personne d'autre ne fait pour lui :
  // rattacher chaque échéance aux paquets qu'il n'a PAS reçus.
  // ---------------------------------------------------------------- le tableau de production (9.9.0)
  //
  // « Où en est chaque client, et depuis quand ? » — la question qu'un cabinet se pose le lundi
  // matin et à laquelle il répondait jusqu'ici en ouvrant soixante fiches. Tout est LU (paquets
  // reçus, écritures du livre, déclarations pointées) : une liste d'états qu'on coche à la main
  // est fausse le jour où quelqu'un oublie de cocher.
  let prodState = { lignes: null, etapes: [], collaborateurs: [], collab: '', mois: 12, pg: { page: 1, size: 50 } };

  // Les Échéances sans aucune échéance : la raison, et le geste qui les remplit.
  function drawEcheancesVides(view) {
    // « Aucun client pour l'instant » s'affichait aussi à un cabinet qui en a — un client hors
    // SkanFact dont personne ne tient encore le livre n'a aucune échéance à suivre, et la page
    // disait qu'il n'existait pas (10.14.0, vu au test humain). Un état vide dit SA raison (E-06)
    // et le geste qui le remplit : ouvrir la comptabilité d'un client, ou lui remettre le fichier.
    const clients = K.dossierList(S);
    if (!clients.length) {
      view.innerHTML = `<div class="page-head"><h1>Échéances</h1></div>
        <div class="panel"><h2>Aucun client pour l'instant</h2>
          <p>Le calendrier se remplit tout seul à partir de tes dossiers et de la périodicité de TVA que tu leur donnes.</p>
          <div class="modal-actions"><button class="btn btn-primary" id="nd">Ajouter un client…</button></div></div>`;
      $('#nd').onclick = () => newDossierForm();
      return;
    }
    const seul = clients.length === 1 ? clients[0] : null;
    view.innerHTML = `<div class="page-head"><h1>Échéances</h1></div>
      <div class="panel"><h2>Aucune échéance à suivre pour l'instant</h2>
        <p>Le calendrier suit les clients dont les livres ont des écritures : ceux qui enregistrent leurs pièces dans
        SkanFact, et ceux dont tu tiens la comptabilité ici, mois par mois une fois le mois terminé. ${seul ? `<b>${esc(seul.name)}</b> n'a encore rien à déclarer sur un mois terminé`
    : `Tes ${clients.length} clients n'ont encore rien à déclarer sur un mois terminé`} : leurs déclarations apparaissent ici
        dès la fin du premier mois qui a des écritures.</p>
        <div class="modal-actions"><button class="btn btn-primary" id="ech-livre">${seul ? `Ouvrir la comptabilité ${esc(K.de(seul.name))}` : 'Choisir un client à tenir…'}</button></div></div>`;
    $('#ech-livre').onclick = () => { location.hash = seul ? `#/dossier/${seul.id}/comptabilite` : '#/dossiers'; };
    typographie(view);
  }

  // 26/09 — un client TENU AU CABINET sans début de mission se voit réclamer toute l'année, depuis
  // janvier : un cabinet qui le reprend en septembre voyait en rouge les déclarations de son
  // prédécesseur. Ce qui les écarte existe — le « Début de mission » de la fiche — et la page le dit,
  // sous « Déjà passées », là où le rouge se lit, avec le bouton qui ouvre la fiche sur cette case.
  function aideDebutDeMission(passees) {
    const sansDebut = [...new Set(passees.flatMap(e => e.aSaisirIds || []))]
      .map(id => (S.dossiers || []).find(d => d.id === id)).filter(d => d && !d.from);
    return sansDebut.length ? `<div class="ctrl-geste small mb" id="ec-mission">
        <span class="muted">Déjà déclarées par ton prédécesseur ? Le « Début de mission » de la fiche écarte d'ici les mois d'avant toi.</span>
        ${sansDebut.slice(0, 3).map(d => `<button class="btn btn-sm" data-mission="${esc(d.id)}" aria-label="${esc('Renseigner le début de mission — ' + d.name)}">Début de mission — ${esc(d.name)}</button>`).join('')}</div>` : '';
  }
  function brancherAideDebutDeMission(view) {
    $$('[data-mission]', view).forEach(b2 => {
      b2.onclick = () => {
        const d = (S.dossiers || []).find(x => x.id === b2.dataset.mission);
        if (d) dossierForm(d, { focus: '#f-from' });   // l'enregistrement redessine la page
      };
    });
  }

  // ---------- Échéances (telles que la maquette, 1.168.0) ----------
  // docs/maquettes/cabinet/echeances.html : à gauche chaque déclaration (en retard, aujourd'hui, à déposer, à venir,
  // déposées repliées), à droite celle qu'on ouvre, dossier par dossier : où il en est, son montant, SON geste. Les
  // états viennent de K.echeances (le même calcul que le chiffre de la barre) et de ce que le serveur sait de chaque
  // déclaration (préparée, déposée, payée, son montant).
  const echState = { qui: '', sel: '', filtre: 'tout', deposees: false, menu: '', ouverte: false, vue: 'liste', moisCal: '', q: '', replie: true };
  const EC_IC = {
    coche: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    chev: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    g: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    trois: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>',
    attente: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    alerte: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    liste: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    mois: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    d: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    jours: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    sortie: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  };
  // L'état d'un dossier pour une déclaration : [ton, ce qu'on lit].
  const EC_ST = {
    sans: ['rouge', 'Rien reçu'], saisir: ['ambre', 'À saisir au cabinet'], pieces: ['ambre', 'Pièces à classer'], valider: ['ambre', 'À réviser'],
    prete: ['sarcelle', 'Prête à préparer'], preparee: ['sarcelle', 'Préparée, à déposer'], deposee: ['vert', 'Déposée, à payer'], payee: ['vert', 'Déposée et payée'],
    pointee: ['vert', 'Déposée'], encours: ['gris', 'Le mois continue'],
  };
  const EC_ORDRE = ['sans', 'saisir', 'pieces', 'valider', 'prete', 'preparee', 'deposee', 'payee', 'pointee', 'encours'];
  const EC_FAIT = e => ['deposee', 'payee', 'pointee'].includes(e);
  const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  // Un montant en millimes, écrit en dinars (jamais un nombre à virgule).
  const enDinars = m => { const n = BigInt(m); const neg = n < 0n; const a = neg ? -n : n; return `${neg ? '−' : ''}${(a / 1000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${(a % 1000n).toString().padStart(3, '0')}`; };
  // « Déclaration d'août » au milieu d'une phrase ; « CNSS » garde ses capitales.
  const minuscule = t => /^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
  const jourMois = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  function titresEcheance(e) {
    if (e.id === 'tva-m') { const m = K.monthLabel(e.mois[0]); return { titre: `Déclaration ${K.de(m)}${e.physiques ? ' · personnes physiques' : ''}`, court: `Déclaration ${K.de(m.split(' ')[0])}`, moisNom: m.split(' ')[0], sorte: 'mens', physiques: !!e.physiques }; }
    if (e.id === 'employeur') return { titre: e.label, court: e.label.replace(/ \d{4}$/, ''), moisNom: e.label.slice(-4), sorte: 'annuelle' };
    const an = e.date.slice(0, 4) - (e.id === 'cnss' && e.date.slice(5, 7) === '01' ? 1 : 0);
    return { titre: /\d{4}/.test(e.label) ? e.label : `${e.label} ${an}`, court: e.label.replace(/ \d{4}$/, ''), moisNom: e.label.replace(/^CNSS du /, ''), sorte: e.id === 'cnss' ? 'cnss' : 'autre' };
  }
  // Le nom d'une échéance dans une liste repliée : deux « Déclaration de juillet » (le 15 et le 28) se distinguent.
  const nomCourtEch = x => `${x.t.court}${x.t.physiques ? ' (personnes physiques)' : ''}${x.e.id === 'employeur' ? ` ${x.t.moisNom}` : ''}`;
  // (CE-36) Une date limite qui tombe un samedi ou un dimanche : SkanFact ne la reporte pas (la règle n'est confirmée par
  // personne) — l'écran le dit au lieu de laisser croire qu'il a regardé.
  const jourChome = iso => { const j = new Date(String(iso || '').slice(0, 10) + 'T00:00:00Z').getUTCDay(); return j === 6 ? 'samedi' : j === 0 ? 'dimanche' : ''; };
  const quandEch = (e, fait) => e.jours === 0 ? 'aujourd\'hui' : e.jours > 0 ? `dans ${pl(e.jours, 'jour')}` : fait ? `il y a ${pl(-e.jours, 'jour')}` : `en retard de ${pl(-e.jours, 'jour')}`;
  // (1.175.0) Un dossier compté dans la CNSS sans qu'on sache s'il emploie : son trimestre n'est pas saisi ici (cabcore).
  function employeurInconnu(d, e) {
    const m = employeursConnus()[d.id] || {};
    const vus = e.mois.map(x => m[x]).filter(x => typeof x === 'boolean');
    return !vus.some(Boolean) && vus.length < e.mois.length;
  }
  let autresMoisSans = new Map();
  function lignesEcheance(e, piecesPar, pointee) {
    const parNom = new Map((S.dossiers || []).map(d => [d.name, d]));
    const vus = new Set(mesDossiers().map(d => d.id));
    const noms = [...new Set([...(e.deposes || []), ...(e.restants || [])])];
    return noms.map(n => parNom.get(n)).filter(d => d && vus.has(d.id)).map(d => {
      const p = e.mois[e.mois.length - 1];
      const decl = e.id === 'tva-m' ? declarationConnue(d.id, p) : null;
      const nPieces = piecesPar.get(d.id) || 0;
      let st;
      if ((e.deposes || []).includes(d.name) || pointee) st = decl && decl.payeeLe ? 'payee' : decl && decl.deposeeLe ? 'deposee' : 'pointee';
      else if (e.manquants.includes(d.name)) st = nPieces ? 'pieces' : d.manual ? 'saisir' : 'sans';
      else if ((e.aSaisir || []).includes(d.name)) st = 'saisir';
      else if (e.provisoires.includes(d.name)) st = 'valider';
      else st = decl && decl.prepareeLe ? 'preparee' : 'prete';
      const t = titresEcheance(e);
      const brouillards = e.mois.reduce((s, m) => s + brouillardsConnus(d.id, m), 0);
      // (1.175.0) Ce que la ligne d'un dossier qui n'a rien envoyé dit encore : les autres mois qu'il doit, sa dernière relance.
      const autres = st === 'sans' ? (autresMoisSans.get(d.id) || []).filter(m => !e.mois.includes(m)) : [];
      const dite = e.id === 'cnss' ? cnssDite(d.id, p) : null;
      const prudence = e.id === 'cnss' && !(dite && dite.par === 'client') && employeurInconnu(d, e); // il l'a déposée : il emploie
      const sous = {
        sans: [`rien reçu pour ${t.moisNom}`, autres.length ? `${autres.map(m => K.monthLabel(m).split(' ')[0]).join(', ')} attend${autres.length > 1 ? 'ent' : ''} aussi` : '', derniereRelanceCd(d)].filter(Boolean).join(' · '), saisir: `${t.moisNom} sans écriture : c'est au cabinet de le saisir`,
        pieces: `${pl(nPieces, 'pièce reçue', 'pièces reçues')}, à classer`, valider: brouillards ? `${pl(brouillards, 'écriture')}${t.sorte === 'mens' ? ` ${/^[aeiouo]/i.test(t.moisNom) ? 'd\'' : 'de '}${t.moisNom}` : t.sorte === 'cnss' ? ` du ${t.moisNom}` : ''} au brouillard` : `${t.moisNom} à réviser`,
        prete: t.sorte === 'mens' ? `${t.moisNom} validé : la déclaration peut se préparer` : 'les mois sont validés',
        preparee: decl && decl.prepareeLe ? `préparée le ${jourMois(decl.prepareeLe)}${decl.preparePar ? ` par ${decl.preparePar}` : ''}` : '',
        deposee: decl && decl.deposeeLe ? `déposée le ${jourMois(decl.deposeeLe)}${decl.deposeePar ? ` par ${decl.deposeePar}` : ''}${d.paieDecl === 'client' ? ' · le client la paie lui-même' : ''}` : '',
        payee: decl && decl.payeeLe ? `déposée le ${jourMois(decl.deposeeLe)} et payée le ${jourMois(decl.payeeLe)}` : '',
        pointee: dite && dite.par === 'client' ? `déposée par le client${dite.le ? ` le ${jourMois(dite.le)}` : ''}` : dite ? 'déposée : son accusé est au classeur' : `pointée déposée dans les Échéances${prudence ? ' · compté par prudence : son trimestre n\'est pas saisi ici' : ''}`,
      }[st];
      return { d, st, sous: prudence && st !== 'pointee' && sous ? `${sous} · compté par prudence` : sous, decl, prudence, montant: decl && decl.montant != null ? decl.montant : null };
    }).sort((a, b) => EC_ORDRE.indexOf(a.st) - EC_ORDRE.indexOf(b.st) || a.d.name.localeCompare(b.d.name, 'fr'));
  }
  // Les déclarations à venir : le mois en cours n'est pas terminé, rien n'est encore réclamé.
  function echeancesAVenir() {
    const j = K.deadlineSettings(S);
    const auj = K.today(), cur = auj.slice(0, 7);
    const out = [];
    const vide = { restants: [], deposes: [], manquants: [], provisoires: [], aSaisir: [] };
    const physiques = mesDossiers().some(d => !d.archived && K.periodeTva(S, d) === 'mensuelle' && K.personnePhysique(S, d));
    const jourPP = K.jourTva(S, { forme: 'Personne physique' });
    for (const m of [cur, K.addMonth(cur, 1)]) {
      out.push({ id: 'tva-m', avenir: true, label: `TVA ${K.de(K.monthLabel(m))}`, mois: [m], date: K.dayOf(K.addMonth(m, 1), j.tvaDay), ...vide });
      if (physiques && jourPP !== j.tvaDay) out.push({ id: 'tva-m', avenir: true, physiques: true, label: `TVA ${K.de(K.monthLabel(m))} · personnes physiques`, mois: [m], date: K.dayOf(K.addMonth(m, 1), jourPP), ...vide });
    }
    // (1.175.0) La déclaration annuelle d'employeur de l'année en cours, pour les dossiers dont la paie ou les comptes disent
    // qu'ils emploient. Un pense-bête « plus tard », jamais un retard. (1.390.402) Au plus tard le 30 avril qui suit (À VÉRIFIER),
    // comme le calendrier de l'entreprise : le cabinet disait le 28 février. Jusqu'à fin avril, celle de l'année écoulée est
    // encore à venir : la date et la bascule se changent ensemble, sinon l'échéance disparaît avant son jour.
    const an = Number(cur.slice(0, 4)) - (Number(cur.slice(5, 7)) <= 4 ? 1 : 0);
    const emp = employeursConnus();
    const employeurs = mesDossiers().filter(d => !d.archived && Object.values(emp[d.id] || {}).some(v => v === true));
    if (employeurs.length) out.push({ id: 'employeur', avenir: true, label: `Déclaration d'employeur ${an}`, mois: Array.from({ length: 12 }, (_, i) => `${an}-${String(i + 1).padStart(2, '0')}`), date: `${an + 1}-04-30`, employeurs: employeurs.map(d => d.id), ...vide });
    const mm = Number(cur.slice(5, 7)), fin = `${cur.slice(0, 4)}-${String(Math.ceil(mm / 3) * 3).padStart(2, '0')}`;
    const trim = Math.ceil(mm / 3);
    out.push({ id: 'cnss', avenir: true, label: `CNSS du ${trim}${trim === 1 ? 'ᵉʳ' : 'ᵉ'} trimestre`, mois: [fin], date: K.dayOf(K.addMonth(fin, 1), j.cnssDay), restants: [], deposes: [], manquants: [], provisoires: [], aSaisir: [] });
    for (const e of out) e.jours = Math.round((Date.parse(e.date + 'T00:00:00Z') - Date.parse(auj + 'T00:00:00Z')) / 86400000);
    return out;
  }
  // Chaque déclaration : ses lignes, ses comptes, son groupe. Une déclaration pointée ici (le pense-bête de la v10) est déposée pour tous.
  function itemsEcheances(liste) {
    const l = liste || echeancesConnues();
    const piecesPar = new Map();
    for (const p of piecesLues.pieces || []) piecesPar.set(p.entreprise, (piecesPar.get(p.entreprise) || 0) + 1);
    // Les mois sans rien de chaque dossier relié, toutes déclarations mensuelles confondues : « août attend aussi ».
    const parNom = new Map((S.dossiers || []).map(d => [d.name, d]));
    autresMoisSans = new Map();
    for (const e of l) if (e.id === 'tva-m') for (const n of e.manquants || []) {
      const d = parNom.get(n);
      if (!d || d.manual || piecesPar.get(d.id)) continue;
      if (!autresMoisSans.has(d.id)) autresMoisSans.set(d.id, []);
      autresMoisSans.get(d.id).push(e.mois[0]);
    }
    for (const v of autresMoisSans.values()) v.sort();
    const cur = K.today().slice(0, 7);
    return [...l, ...echeancesAVenir()].map(e0 => {
      // (issue 12, CABPORTEFEUILLE-16) Une déclaration annuelle de l'exercice EN COURS ne se réclame pas avant sa fin : elle
      // est « à venir », sans lignes ni relance. On réclamait l'IS 2026 en novembre 2026.
      const enCours = !e0.avenir && /^an-/.test(e0.id) && e0.mois[e0.mois.length - 1] >= cur;
      const e = enCours ? { ...e0, avenir: true, exerciceEnCours: true } : e0;
      const pointee = !e.avenir && K.echeanceDeposee(S, e);
      const lignes = e.avenir ? [] : lignesEcheance(e, piecesPar, pointee);
      const fait = lignes.filter(x => EC_FAIT(x.st)).length;
      const groupe = e.avenir ? 'avenir' : lignes.length && fait === lignes.length ? 'depose' : e.passee ? 'retard' : e.jours === 0 ? 'jour' : 'bientot';
      return { e, cle: e.avenir ? `avenir@${e.id}@${e.date}` : K.cleEcheance(e), lignes, fait, afaire: lignes.length - fait, groupe, pointee, t: titresEcheance(e) };
    }).filter(x => x.e.avenir || x.lignes.length);
  }
  // (issue 12, CABPORTEFEUILLE-17) Un raccourci vise la DÉCLARATION et la LIGNE du client, pas la page : depuis la fiche
  // d'un dossier, « Voir dans Échéances » posait le comptable en haut de la page, sur l'échéance choisie par défaut.
  function versEcheanceDe(d, mois) {
    let x = null;
    try { x = itemsEcheances(echeancesConnues()).find(y => /^tva-/.test(y.e.id) && (y.e.mois || []).includes(mois) && y.lignes.some(l => l.d.id === d.id)) || null; } catch { x = null; }
    if (x) Object.assign(echState, { sel: x.cle, filtre: 'tout', menu: '', ouverte: true, q: '', viseD: d.id, viseScroll: true });
    vers('#/echeances');
  }
  const drawEcheances = view => chezQui(echState.qui, () => pageEcheances(view));
  function pageEcheances(view) {
    const st = echState;
    const liste = echeancesConnues();
    // Chargement : rien n'est encore lu du serveur ; la page se dessine en squelette, sans rien affirmer.
    if (!questionsAttenteLues && !questionsAttenteRefus) {
      const r = '<div class="pc-r sq"><i></i><span><i></i><i></i></span></div>';
      view.innerHTML = `<div class="cab-page" id="page-ech">${ctxCabinet()}<div class="page-head"><div><h1>Échéances ${info('ec.dates')}</h1><p class="muted">Lecture du calendrier…</p></div></div>
        <div class="ec-grille"><div class="ec-col"><div class="pc-g2">${r}${r}${r}</div><div class="pc-g2">${r}${r}</div></div><section class="ec-det ec-sq"><div class="pc-papier vide"><b>Lecture du calendrier…</b><span>Les déclarations de tes dossiers, la plus pressée d'abord.</span></div></section></div></div>`;
      return;
    }
    if (!liste.length && questionsAttenteRefus) {
      view.innerHTML = `<div class="page-head"><h1>Échéances</h1></div>
        <div class="panel" id="ech-refus"><h2>Le calendrier n'a pas pu se lire</h2>
          <p>${esc(plainError(questionsAttenteRefus))}</p>
          <p class="small muted">Rien n'est perdu : les livres de tes clients sont intacts. Le calendrier se remplit dès que la lecture réussit.</p>
          <div class="modal-actions"><button class="btn btn-primary" id="ech-relire">Réessayer</button></div></div>`;
      $('#ech-relire', view).onclick = () => { chargerQuestionsAttente(false).then(() => drawEcheances(view)); };
      return;
    }
    if (!liste.length) { drawEcheancesVides(view); return; }
    const toutes = itemsEcheances(liste);
    if (!toutes.length) { drawEcheancesVides(view); return; }
    const ordreGroupe = ['jour', 'retard', 'bientot', 'avenir', 'depose'];
    const parDate = (a, b) => (a.e.date < b.e.date ? 1 : -1);
    // (issue 12, CABPORTEFEUILLE-16) Ce qui vient se lit dans l'ordre du calendrier, la plus proche en tête ; le passé (en
    // retard, déposées), du plus récent au plus ancien. « À déposer » mettait la plus urgente en bas.
    const enGroupe = g => toutes.filter(x => x.groupe === g).sort(['bientot', 'jour', 'avenir'].includes(g) ? (a, b) => -parDate(a, b) : parDate);
    const choisie = toutes.find(x => x.cle === st.sel) || ordreGroupe.map(g => enGroupe(g)[0]).find(Boolean);
    st.sel = choisie.cle;
    const presse = toutes.filter(x => x.groupe === 'retard' || x.groupe === 'jour' || (x.groupe === 'bientot' && x.e.jours <= 7));
    const nPresse = presse.length;
    // (1.390.106, revue du 30/11, UXC-11) « pour 5 dossiers » comptait le cabinet entier : les dossiers qui DOIVENT ces
    // échéances se comptent sur leurs restants, et un seul se nomme.
    const mesNoms = new Set(mesDossiers().map(d => d.name));
    const nomsPresse = [...new Set(presse.flatMap(x => (x.e.restants || []).filter(n => mesNoms.has(n) && !(x.e.deposes || []).includes(n))))];

    const ton = x => ({ retard: 'rouge', jour: 'rouge', bientot: x.afaire && x.e.jours <= 10 ? 'rouge' : 'gris', avenir: 'gris', depose: 'vert' }[x.groupe]);
    // (1.334.0) Ce qui reste à faire n'est rouge que si l'échéance presse (le ton de sa carte) : la déclaration d'octobre, due
    // dans dix-neuf jours, portait une barre toute rouge sous un titre gris.
    const tonReste = x => (x.groupe === 'depose' ? 'vert' : ton(x) === 'rouge' ? 'rouge' : 'gris');
    const barre = (x, grand) => { const prets = grand ? x.lignes.filter(l => ['prete', 'preparee'].includes(l.st)).length : 0; const ret = x.afaire - prets;
      return `<i class="ec-bar${grand ? ' grand' : ''}" aria-hidden="true">${x.fait ? `<b class="vert" style="--n:${x.fait}"></b>` : ''}${prets ? `<b class="sarcelle" style="--n:${prets}"></b>` : ''}${ret ? `<b class="${tonReste(x)}" style="--n:${ret}"></b>` : ''}</i>`; };
    const item = x => {
      const tout = x.groupe === 'depose';
      const q = quandEch(x.e, tout);
      const sous = x.groupe === 'avenir' ? q : tout ? `${q} · ${x.lignes.length === 1 ? 'déposée' : `${x.fait} sur ${x.lignes.length} déposées`}` : `${q} · ${x.afaire} sur ${x.lignes.length} à faire`;
      return `<button type="button" class="ec-i ${ton(x)}${x === choisie ? ' ici' : ''}" data-ech="${esc(x.cle)}"><span class="ec-d"><b>${esc(x.e.date.slice(8, 10))}</b><small>${MOIS_COURT[Number(x.e.date.slice(5, 7)) - 1]}</small></span><span class="ec-it"><b>${esc(x.t.court)}${x.t.physiques ? ' <i class="ec-pp">· personnes physiques</i>' : ''}${x.e.id === 'employeur' ? ` ${esc(x.t.moisNom)}` : ''}</b><small>${esc(sous)}</small>${x.groupe === 'avenir' ? '' : barre(x)}</span>${tout ? `<span class="ec-ok" aria-label="tout est déposé">${EC_IC.coche}</span>` : ''}</button>`;
    };
    const groupe = (titre, g) => {
      const l = enGroupe(g);
      if (!l.length) return '';
      const replie = g === 'depose' && !st.deposees && !l.includes(choisie);
      // (1.175.0) À venir : les trois prochaines ; les autres (la déclaration d'employeur…) sur une ligne « Plus tard ».
      const tard = g === 'avenir' && !st.plusTard ? l.slice(3).filter(x => x !== choisie) : [];
      const montres = replie ? [] : g === 'avenir' ? l.filter(x => !tard.includes(x)) : l;
      return `<div class="ec-g"><p class="ec-gt ${g}">${titre}<span>${l.length}</span>${g === 'depose' ? info('ec.passees') : ''}</p>${montres.map(item).join('')}${tard.length ? `<button type="button" class="ec-plus" id="ec-plus-tard">Plus tard : ${esc(tard.map(nomCourtEch).join(', '))} ${EC_IC.chev}</button>` : ''}${replie ? `<button type="button" class="ec-plus" id="ec-deposees">${esc(l.slice(0, 4).map(nomCourtEch).join(', '))}${l.length > 4 ? '…' : ''} ${EC_IC.chev}</button>` : ''}</div>`;
    };
    const vue = `<div class="ec-vue" role="group" aria-label="Montrer"><button type="button" data-ec-vue="liste" aria-pressed="${st.vue !== 'mois'}">${EC_IC.liste} Liste</button><button type="button" data-ec-vue="mois" aria-pressed="${st.vue === 'mois'}">${EC_IC.mois} Mois</button></div>`;
    const colonne = `<div class="ec-col">${vue}${st.vue === 'mois' ? calendrierEch(toutes, choisie, item) : `${groupe('En retard', 'retard')}${groupe('Aujourd\'hui', 'jour')}${groupe('À déposer', 'bientot')}${groupe('À venir', 'avenir')}${groupe('Déposées', 'depose')}`}</div>`;

    // La déclaration ouverte.
    const x = choisie, e = x.e;
    // (1.390.385) Ligne par ligne : le rôle est celui du dossier ; en tête, un seul dossier qu'on révise suffit.
    const lectureDe = D => !peutValiderCl(D), lecture = x.lignes.length ? x.lignes.every(l => lectureDe(l.d)) : monRole() === 'saisie';
    const hors = navigator.onLine === false;
    const sansReseau = ['relancer', 'deposer', 'payer'];
    const geste = l => {
      const D = l.d, mois = x.t.moisNom;
      if (lectureDe(D) && ['sans', 'valider', 'prete', 'preparee', 'deposee'].includes(l.st)) return ['', 'texte', { sans: 'la tenue du dossier relance', valider: 'la tenue du dossier révise', prete: 'la tenue du dossier prépare', preparee: 'la tenue du dossier la dépose', deposee: '' }[l.st]];
      return {
        sans: D.manual ? ['saisie', true, 'Ouvrir sa saisie'] : ['relancer', true, 'Relancer'], saisir: ['saisie', true, 'Ouvrir sa saisie'], pieces: ['pieces', true, 'Ouvrir les pièces'],
        valider: ['revision', true, `Réviser ${mois}`], prete: x.t.sorte === 'mens' ? ['declaration', true, 'Préparer'] : ['dossier', 'fantome', 'Ouvrir le dossier'],
        preparee: ['deposer', true, 'Marquer déposée'], deposee: D.paieDecl === 'client' && x.t.sorte === 'mens' ? ['declaration', 'fantome', 'Sa déclaration'] : ['payer', true, 'Marquer payée'],
        payee: x.t.sorte === 'mens' ? ['declaration', 'fantome', 'Sa déclaration'] : ['dossier', 'fantome', 'Ouvrir le dossier'], pointee: ['dossier', 'fantome', 'Ouvrir le dossier'],
      }[l.st];
    };
    const filtrees = x.lignes.filter(l => st.filtre === 'tout' || (st.filtre === 'faire' ? !EC_FAIT(l.st) : EC_FAIT(l.st)));
    // Le vert va à l'étape suivante : pas à « Relancer » un client qu'on vient de relancer aujourd'hui (1.334.0).
    const premier = filtrees.findIndex(l => geste(l)[1] === true && !(geste(l)[0] === 'relancer' && relanceAujourdhui(l.d)));
    const ligne = (l, i) => {
      const [ton2, lib] = l.st === 'deposee' && l.d.paieDecl === 'client' && x.t.sorte === 'mens' ? ['vert', 'Déposée'] : EC_ST[l.st];
      const [quoi, actif, texte] = geste(l);
      const btn = actif === 'texte' ? (texte ? `<span class="ec-qui">${esc(texte)}</span>` : '')
        : `<button type="button" class="btn btn-sm${i === premier && !(hors && sansReseau.includes(quoi)) ? ' btn-primary' : ''}${actif === 'fantome' ? ' btn-ghost' : ''}" data-ec-geste="${quoi}" data-ec-d="${esc(l.d.id)}"${hors && sansReseau.includes(quoi) ? ' disabled title="Attend le retour du réseau"' : ''}>${esc(texte)}</button>`;
      const suivi = suiviPar(l.d);
      const ouvert = st.menu === l.d.id;
      return `<div class="ec-r${st.viseD === l.d.id ? ' vise' : ''}" data-d="${esc(l.d.id)}"><span class="ec-rd">${marqueD(l.d)}<span><b>${esc(l.d.name)}</b><small>${typeD(l.d)}${x.t.physiques ? '<span>personne physique</span>' : ''}${suivi ? `<span>suivi par ${esc(suivi)}</span>` : ''}</small></span></span>
        <span class="ec-re"><span class="ec-st ${ton2}">${lib}</span>${l.sous ? `<small>${esc(l.sous)}</small>` : ''}</span>
        <span class="ec-rm">${l.montant != null ? `<b>${enDinars(l.montant)} DT</b><small>${l.st === 'payee' ? 'payé' : l.st === 'deposee' && l.d.paieDecl === 'client' ? 'à payer par le client' : EC_FAIT(l.st) || l.st === 'preparee' ? 'à payer' : 'provisoire'}</small>` : '<span class="muted">—</span>'}</span>
        <span class="ec-rg">${btn}${lectureDe(l.d) ? '' : `<span class="pc-menu-w"><button type="button" class="btn btn-sm btn-icone btn-ghost" data-ec-menu="${esc(l.d.id)}" aria-haspopup="menu" aria-expanded="${ouvert}" aria-label="Les autres gestes — ${esc(l.d.name)}">${EC_IC.trois}</button>${ouvert ? menuLigneEch(l, x) : ''}</span>`}</span></div>`;
    };
    const prets = x.lignes.filter(l => ['prete', 'preparee'].includes(l.st)).length, bloq = x.afaire - prets;
    // (1.334.0) « 2 prêtes à déposer » comptait aussi celle qui reste à préparer : la légende dit chacune.
    const nPrete = x.lignes.filter(l => l.st === 'prete').length, nPreparee = prets - nPrete;
    // « Tout est déposé pour 3ᵉ trimestre » : l'article qui manquait. Une déclaration d'octobre, celle du 3ᵉ trimestre.
    const pourQuoi = x.t.sorte === 'mens' ? ` pour ${x.t.moisNom}` : x.t.sorte === 'cnss' ? ` pour le ${x.t.moisNom}` : '';
    const resume = x.groupe === 'avenir' ? (e.exerciceEnCours ? `<div class="ec-ban gris">${EC_IC.attente}<span><b>L'exercice ${esc(e.mois[0].slice(0, 4))} n'est pas terminé : rien n'est réclamé avant sa fin.</b> ${esc(e.detail || '')}</span></div>` : e.id === 'employeur' ? `<div class="ec-ban gris">${EC_IC.attente}<span><b>L'année ${esc(x.t.moisNom)} n'est pas terminée : rien n'est réclamé avant sa fin.</b> La déclaration annuelle se fait d'après la paie de l'année, salarié par salarié, dans la Paie de chaque dossier (à déposer au plus tard le ${esc(jourMois(e.date))}, À VÉRIFIER\u2060).</span></div>`
      : `<div class="ec-ban gris">${EC_IC.attente}<span><b>${esc(K.monthLabel(e.mois[0]).replace(/^./, c => c.toUpperCase()))} n'est pas terminé : rien n'est réclamé avant sa fin.</b> Ce qui est déjà là, dossier par dossier.</span></div>`)
      : x.fait === x.lignes.length ? `<div class="ec-ban vert">${EC_IC.coche}<span><b>Tout est déposé${esc(pourQuoi)}.</b></span></div>`
        : `<div class="ec-som">${barre(x, true)}<span class="ec-som-l"><b>${x.fait} sur ${x.lignes.length}</b>${x.fait ? `<span><i class="ec-pt vert"></i>${pl(x.fait, 'déposée')}</span>` : ''}${nPreparee ? `<span><i class="ec-pt sarcelle"></i>${nPreparee} préparée${nPreparee > 1 ? 's' : ''}, à déposer</span>` : ''}${nPrete ? `<span><i class="ec-pt sarcelle"></i>${nPrete} à préparer</span>` : ''}${bloq ? `<span><i class="ec-pt ${tonReste(x)}"></i>${pl(bloq, 'dossier pas prêt', 'dossiers pas prêts')} : ce qui manque est sur ${bloq > 1 ? 'leur' : 'sa'} ligne</span>` : ''}</span></div>`;
    const puces = `<div class="pc-fl ec-fl" role="group" aria-label="Montrer">${[['tout', 'Tout', x.lignes.length], ['faire', 'À faire', x.afaire], ['deposees', 'Déposées', x.fait]].map(([k, t, n]) => `<button type="button" data-ec-filtre="${k}" aria-pressed="${st.filtre === k}">${t}<span>${n}</span></button>`).join('')}</div>`;
    const filtres = x.lignes.length > 15 ? `<div class="ec-outils">${puces}<label class="pc-cherche"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="ec-q" placeholder="Chercher un dossier…" aria-label="Chercher un dossier" value="${esc(st.q)}"></label></div>`
      : x.lignes.length < 4 ? '' : puces;
    const tonTete = x.groupe === 'depose' ? 'vert' : x.groupe === 'avenir' || (x.groupe === 'bientot' && ton(x) === 'gris') ? 'gris' : 'rouge';
    const contenu = x.t.sorte === 'mens' ? 'TVA, retenues à la source, TFP, FOPROLOS, droit de timbre : ce que chaque dossier doit, dans le même formulaire.' : x.t.sorte === 'cnss' ? (x.lignes.some(l => l.prudence) ? 'Les cotisations du trimestre des dossiers employeurs.' : esc(e.detail || 'Les cotisations du trimestre des dossiers employeurs.')) : esc(e.detail || '');
    // (1.175.0) Les personnes physiques à leur jour ; la CNSS qui compte un dossier par prudence, nommé.
    const autresNb = x.t.physiques ? mesDossiers().filter(d => !d.archived && K.periodeTva(S, d) === 'mensuelle' && !K.personnePhysique(S, d)).length : 0;
    const banPP = x.t.physiques ? `<div class="ec-av"><div class="pc-avert ambre">${EC_IC.alerte}<span><b>Les personnes physiques déposent le ${esc(K.jourTva(S, { forme: 'Personne physique' }))}</b> (À VÉRIFIER\u2060) : le jour vient de la forme « Personne physique » ou du régime de leur fiche, réglé dans ${estAssocie() ? '<a href="#/reglages" class="pc-lien">Le cabinet › Réglages</a>' : 'Le cabinet › Réglages'}.${autresNb ? ` ${autresNb > 1 ? `Les ${autresNb} autres dossiers, eux, déposent` : 'L\'autre dossier, lui, dépose'} le ${esc(K.deadlineSettings(S).tvaDay)}.` : ''}</span></div></div>` : '';
    const parPrudence = x.e.id === 'cnss' ? x.lignes.filter(l => l.prudence) : [];
    const banPrudence = parPrudence.length ? `<div class="ec-ban gris ec-prud"><span><b>${esc(parPrudence.length > 1 ? `${parPrudence.slice(0, -1).map(l => l.d.name).join(', ')} et ${parPrudence[parPrudence.length - 1].d.name} sont comptés par prudence` : `${parPrudence[0].d.name} est compté par prudence`)}</b> : ${parPrudence.length > 1 ? 'leur trimestre n\'est pas saisi ici, donc SkanFact ne sait pas s\'ils emploient quelqu\'un' : 'son trimestre n\'est pas saisi ici, donc SkanFact ne sait pas s\'il emploie quelqu\'un'}. Un trimestre saisi sans une ligne de salaire sort le dossier de la CNSS ; ne pas savoir n'est pas « non ».</span></div>` : '';
    const avert = x.groupe === 'retard' && x.t.sorte === 'mens' ? `<div class="ec-av"><div class="pc-avert rouge">${EC_IC.alerte}<span><b>Passé le ${jourMois(e.date)}, la ${esc(minuscule(x.t.court))} peut coûter des pénalités de retard</b> (À VÉRIFIER\u2060 : leur calcul se lit dans le code des droits et procédures fiscaux ; rien n'est calculé ici). Elle se dépose dès qu'elle est prête.</span></div>${aideDebutDeMission([e])}</div>` : '';
    // Au-delà de quinze dossiers : rangés par état, une recherche, les déposés repliés en une ligne.
    const beaucoup = x.lignes.length > 15;
    const q = st.q.trim().toLowerCase();
    const cherchees = filtrees.filter(l => !q || l.d.name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').includes(sansAccentsCl(q)));
    const TITRES = { sans: 'Rien reçu', saisir: 'À saisir au cabinet', pieces: 'Pièces à classer', valider: 'À réviser', prete: 'Prêtes à préparer', preparee: 'Préparées, à déposer', deposee: 'Déposées, à payer' };
    let rang = 0;
    const parEtat = () => Object.entries(TITRES).map(([k, t]) => {
      const l = cherchees.filter(y => y.st === k);
      if (!l.length) return '';
      const tous = k === 'sans' && !l.some(y => lectureDe(y.d)) && l.length > 1 ? `<button type="button" class="pc-lien" data-ec-tous="sans">Relancer les ${l.length}</button>` : '';
      return `<div class="ec-gr"><p class="ec-grt"><span class="ec-st ${EC_ST[k][0]}">${t}</span><span class="ec-grn">${l.length}</span>${tous}</p>${l.map(y => ligne(y, rang++)).join('')}</div>`;
    }).join('');
    const faits = cherchees.filter(y => ['payee', 'pointee'].includes(y.st));
    const replieHtml = !faits.length ? '' : st.replie ? `<button type="button" class="ec-replie" id="ec-replie">${marqueD(faits[0].d, '')}<span class="ec-rp-t"><b>${pl(faits.length, 'déposée')}</b> · ${esc(faits[0].d.name)}${faits.length > 1 ? ` et ${pl(faits.length - 1, 'autre')}` : ''}</span><span class="pc-lien">Les voir</span></button>` : faits.map(y => ligne(y, -1)).join('');
    const lignesHtml = x.groupe === 'avenir' ? lignesAVenir(e, x)
      : beaucoup ? `${parEtat()}${replieHtml}${cherchees.length ? '' : `<p class="muted small" style="padding:12px 18px">Aucun dossier ne contient « ${esc(st.q)} ».</p>`}`
        : `${filtrees.map(ligne).join('')}${filtrees.length ? '' : '<p class="muted small" style="padding:12px 18px">Aucun dossier dans ce filtre.</p>'}`;
    // (1.175.0) Le portail où la déclaration se dépose : une adresse qui s'ouvre dans le navigateur, rien ne part de SkanFact.
    const portail = K.PORTAILS[x.t.sorte === 'cnss' ? 'cnss' : 'ejibaya'];
    const lienPortail = `<a class="btn btn-sm" id="ec-portail" href="${esc(portail.url)}" target="_blank" rel="noopener" title="${esc(portail.url)} — À VÉRIFIER\u2060 : une adresse d'administration change">Ouvrir ${esc(portail.label)} ${EC_IC.sortie}</a>`;
    const actionsTete = lecture || x.groupe === 'avenir' ? (lienPortail ? `<div class="ec-dt-a">${lienPortail}</div>` : '') : `<div class="ec-dt-a">${lienPortail}<span class="pc-menu-w"><button type="button" class="btn btn-sm btn-icone" data-ec-menu="@tete" aria-haspopup="menu" aria-expanded="${st.menu === '@tete'}" aria-label="Les gestes de la déclaration">${EC_IC.trois}</button>${st.menu === '@tete'
      ? `<div class="row-menu ec-menu" role="menu"><button type="button" role="menuitem" id="ec-pointer"${hors ? ' disabled' : ''}><b>${x.pointee ? 'Annuler « toute déposée »' : `Marquer toute la ${esc(minuscule(x.t.court))} déposée…`}</b><span>${x.pointee ? 'Chaque dossier redevient ce qu\'il était' : 'Le pense-bête pour tous les dossiers d\'un coup'}</span></button><button type="button" role="menuitem" data-ec-geste="production"><b>Voir dans le tableau de bord</b><span>Les mois de chaque dossier, de la saisie à la déclaration</span></button></div>` : ''}</span></div>`;
    const detail = `<section class="ec-det" aria-label="${esc(x.t.titre)}"><button type="button" class="pc-retour" id="ec-retour">${EC_IC.g} Échéances</button>
      <div class="ec-dt"><div class="ec-dt-g"><h2>${esc(x.t.titre)}</h2><p>${x.groupe === 'depose' ? 'Date limite' : 'À déposer au plus tard le'} ${esc(new Date(e.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }))} <span class="ec-tag ${tonTete}">${esc(quandEch(e, x.groupe === 'depose'))}</span>${jourChome(e.date) && x.groupe !== 'depose' ? `<span class="ec-chome">Un ${jourChome(e.date)} : le report au premier jour ouvrable n'est pas compté — À VÉRIFIER\u2060</span>` : ''}</p><small>${contenu}</small></div>${actionsTete}</div>
      ${banPP}${avert}${banPrudence}${resume}${x.groupe === 'avenir' ? '' : filtres}<div class="ec-t" role="table"><div class="ec-th" role="row"><span>Dossier</span><span>Où il en est</span><span>Montant</span><span></span></div>${lignesHtml}</div>
      <p class="ec-pied">Des pense-bêtes : SkanFact ne dépose rien à ta place et ne se connecte à aucune administration ${info('ec.depot')}. Jours proposés : le ${esc(K.deadlineSettings(S).tvaDay)} (déclaration mensuelle), le ${esc(K.deadlineSettings(S).tvaDayPP)} (personnes physiques), le ${esc(K.deadlineSettings(S).cnssDay)} (CNSS), À VÉRIFIER\u2060${estAssocie() ? ', <a href="#/reglages" class="pc-lien">réglables dans Réglages</a>' : ''}.</p></section>`;

    const nD = mesDossiers().length;
    const toutFait = !toutes.some(y => ['retard', 'jour', 'bientot'].includes(y.groupe));
    const dernierFait = enGroupe('depose')[0];
    const sousTitre = toutFait && dernierFait ? `Tout est déposé jusqu'à ${dernierFait.t.moisNom}.` : `${nPresse ? `${pl(nPresse, 'échéance')} en retard ou dans les 7 jours` : 'Rien en retard ni dans les 7 jours'}, ${nPresse && nomsPresse.length === 1 ? `${nPresse > 1 ? 'toutes ' : ''}pour ${nomsPresse[0]}` : nPresse && nomsPresse.length ? `pour ${nomsPresse.length} dossiers sur ${nD}` : `pour ${pl(nD, 'dossier')}`}`;
    const bandeauHors = hors ? '<div class="pr-ban gris"><b>Pas de réseau : ce poste montre ce qu\'il savait à sa dernière lecture.</b><span>Les dates et les dossiers se lisent ; « Marquer déposée » et les relances attendent le retour du réseau. Ce qu\'un collègue a déposé depuis n\'est pas encore là.</span></div>' : '';
    view.innerHTML = `<div class="cab-page${st.ouverte ? ' ec-ouverte' : ''}" id="page-ech">${ctxCabinet()}
      <div class="page-head"><div><h1>Échéances ${info('ec.dates')}</h1><p class="muted">${esc(sousTitre)}</p></div>
        ${estAssocie() ? `<div class="actions"><a href="#/reglages" class="btn btn-sm">${EC_IC.jours} Les jours de dépôt</a></div>` : ''}</div>
      ${bandeauHors}<div class="ec-grille">${colonne}${detail}</div></div>`;

    const redessiner = () => drawEcheances(view);
    $$('[data-ech]', view).forEach(b => { b.onclick = () => { st.viseD = ''; st.sel = b.dataset.ech; st.filtre = 'tout'; st.menu = ''; st.ouverte = true; redessiner(); if (matchMedia('(max-width: 760px)').matches) for (const el of [view, $('main'), document.scrollingElement]) if (el) el.scrollTop = 0; }; });
    const dep = $('#ec-deposees', view); if (dep) dep.onclick = () => { st.deposees = true; redessiner(); };
    const pt = $('#ec-plus-tard', view); if (pt) pt.onclick = () => { st.plusTard = true; redessiner(); };
    $('#ec-retour', view).onclick = () => { st.ouverte = false; redessiner(); };
    $$('[data-ec-filtre]', view).forEach(b => { b.onclick = () => { st.filtre = b.dataset.ecFiltre; redessiner(); }; });
    $$('[data-ec-vue]', view).forEach(b => { b.onclick = () => { st.vue = b.dataset.ecVue; redessiner(); }; });
    $$('[data-ec-cal]', view).forEach(b => { b.onclick = () => { st.moisCal = b.dataset.ecCal; redessiner(); }; });
    const rp = $('#ec-replie', view); if (rp) rp.onclick = () => { st.replie = false; redessiner(); };
    const cq = $('#ec-q', view);
    if (cq) cq.oninput = () => { st.q = cq.value; redessiner(); const c = $('#ec-q', view); c.focus(); c.setSelectionRange(c.value.length, c.value.length); };
    $$('[data-ec-menu]', view).forEach(b => { b.onclick = ev => { ev.stopPropagation(); st.menu = st.menu === b.dataset.ecMenu ? '' : b.dataset.ecMenu; redessiner(); }; });
    $$('[data-portee-page]', view).forEach(b => { b.onclick = () => { prefs.set('portee', b.dataset.porteePage); render(); }; });
    const qt = $('[data-qui-tous]', view); if (qt) qt.onclick = () => { st.qui = ''; st.sel = ''; redessiner(); };
    const dossierDe = id => (S.dossiers || []).find(d => d.id === id);
    const annee = e.mois[e.mois.length - 1].slice(0, 4);
    const aller = (id, chemin) => { prefs.set('dossierOuvert', id); location.hash = `#/dossier/${encodeURIComponent(id)}/${chemin}`; };
    // Pointer une déclaration d'un dossier (déposée, payée), ou défaire : le serveur refait ses contrôles ; « Annuler » six secondes.
    const pointer = async (id, quoi, defaire) => {
      const periode = e.mois[e.mois.length - 1];
      try {
        void livreChange(id, annee, (await api.pointerDeclaration({ dossierId: id, annee, periode, quoi, valeur: defaire ? null : { le: K.today() } })).livre);
        await chargerQuestionsAttente(false);
        if (/^#\/echeances/.test(location.hash)) drawEcheances($('#view'));
        const D = dossierDe(id);
        if (!defaire) toastUndo(`${x.t.court} de ${D ? D.name : 'ce dossier'} : notée ${quoi === 'deposee' ? 'déposée' : 'payée'}.`, () => pointer(id, quoi, true));
        else toast('Pointage annulé.');
      } catch (err) { toast(plainError(err), 'error'); }
    };
    const GESTES = {
      relancer: id => fenRelancer(dossierDe(id), toutes),
      'marquer-sans-livre': id => fenPasPrete(dossierDe(id), x, () => chargerQuestionsAttente(false).then(() => { if (/^#\/echeances/.test(location.hash)) drawEcheances($('#view')); })),
      saisie: id => aller(id, `comptabilite/saisie/${annee}`), revision: id => aller(id, `comptabilite/revision/${annee}`),
      declaration: id => aller(id, `comptabilite/declaration/${annee}`), dossier: id => aller(id, 'fiche'), paie: id => aller(id, `comptabilite/paie/${annee}`),
      pieces: id => { location.hash = `#/pieces/${encodeURIComponent(id)}`; },
      deposer: id => fenDeposer(x.lignes.find(l => l.d.id === id), x, toutes, async (le, reference, paye, accuse) => {
        const periode = e.mois[e.mois.length - 1];
        const D = dossierDe(id);
        try {
          let r = await api.pointerDeclaration({ dossierId: id, annee, periode, quoi: 'deposee', valeur: { le, reference } });
          if (paye === '1') r = await api.pointerDeclaration({ dossierId: id, annee, periode, quoi: 'payee', valeur: { le } });
          void livreChange(id, annee, r.livre);
          // (1.175.0) « Le client la paie lui-même » se garde sur sa fiche ; « Payée le même jour » le défait.
          const qui = paye === 'client' ? 'client' : paye === '1' ? '' : (D && D.paieDecl) || '';
          if (D && (D.paieDecl || '') !== qui) S = (await api.saveDossier(id, { paieDecl: qui })).state;
          let joint = false;
          if (accuse) {
            try { await api.classeur.deposer(id, { rubrique: 'accuse', categorie: null, periode, titre: `Accusé de dépôt ${K.de(K.monthLabel(periode))}`, detail: reference || null, echeance: null, remplace: null }, accuse); joint = true; if (D) void chargerDocsCl(D, true); }
            catch (err) { toast(`Déposée, mais l'accusé ne s'est pas joint : ${plainError(err)} Il se joint aussi depuis le classeur du dossier.`, 'error'); }
          }
          await chargerQuestionsAttente(false);
          if (/^#\/echeances/.test(location.hash)) drawEcheances($('#view'));
          toastUndo(`${x.t.court} de ${D ? D.name : 'ce dossier'} : marquée déposée${paye === '1' ? ' et payée' : paye === 'client' ? ', payée par le client' : ''}${joint ? ', accusé joint' : ''}.`, () => pointer(id, 'deposee', true));
        } catch (err) { toast(plainError(err), 'error'); }
      }),
      payer: id => pointer(id, 'payee'),
      'annuler-depot': id => pointer(id, 'deposee', true),
      'annuler-pointage': () => { if (st.basculerPointage) st.basculerPointage(); },
      // (1.390.134, N3) Une déclaration trimestrielle se pointe en entier : la ligne d'un dossier le propose aussi.
      'pointer-toute': () => { if (st.basculerPointage) st.basculerPointage(); },
      ecrire: id => { location.hash = `#/messages/${encodeURIComponent(id)}`; },
      regime: id => { const D = dossierDe(id); if (D) dossierForm(D, { focus: x.t.sorte === 'cnss' ? '#f-regime' : '#f-tva' }); },
      production: () => { location.hash = '#/production'; },
    };
    $$('[data-ec-geste]', view).forEach(b => { b.onclick = () => { const ouvert = !!st.menu; st.menu = ''; if (ouvert) redessiner(); const f = GESTES[b.dataset.ecGeste]; if (f) f(b.dataset.ecD); }; });
    // « Relancer les N » : les Relances avec ces dossiers-là, pas la page entière.
    $$('[data-ec-tous]', view).forEach(b => { b.onclick = () => { relState.seulement = x.lignes.filter(l => l.st === 'sans').map(l => l.d.name); relState.pg.page = 1; relState.depuis = x.t.titre; vers('#/relances'); }; });
    // Le pense-bête de toute une échéance (la CNSS) : comme avant, dans les réglages du cabinet.
    const bp = $('#ec-pointer', view);
    // (1.168.0) Le même geste depuis la ligne d'un dossier pointé : « Annuler « déposée » » défait le pense-bête entier.
    const basculerPointage = async () => {
      const avant = ((S.settings || {}).depots || []).slice();
      const poser = async (l, refaire) => {
        try {
          S = await api.saveCabinet({ name: (S.cabinet || {}).name || '', email: (S.cabinet || {}).email || '', phone: (S.cabinet || {}).phone || '', settings: { depots: l } });
          render();
          if (refaire) toastUndo(l.includes(x.cle) ? `${x.t.court} : marquée déposée.` : 'Pointage annulé.', () => poser(avant, false));
        } catch (err) { toast(plainError(err), 'error'); }
      };
      st.menu = '';
      redessiner();
      if (x.pointee) { await poser(avant.filter(k => k !== x.cle), true); return; }
      if (!bloq) { await poser(avant.concat([x.cle]), true); return; }
      fenToute(x, () => poser(avant.concat([x.cle]), true));
    };
    if (bp) bp.onclick = basculerPointage;
    st.basculerPointage = basculerPointage;
    brancherAideDebutDeMission(view);
    if (st.viseScroll) { st.viseScroll = false; const r = $('.ec-r.vise', view); if (r) r.scrollIntoView({ block: 'center' }); }
  }
  const suiviPar = d => {
    const droits = d.droits || {};
    // Qui tient le dossier : le premier nommé dans ses droits (la tenue des dossiers ou la saisie), soi compris.
    const rang = r => ({ revision: 0, validation: 0, saisie: 1, paie: 2, supervision: 3 }[r] ?? 4); // les deux noms du même rôle (1.342.0)
    const ids = Object.keys(droits).sort((a, b) => rang(droits[a]) - rang(droits[b]));
    const noms = ids.map(id => ((S.collaborateurs || []).find(c => c.id === id) || {}).nom).filter(Boolean);
    return noms.length ? noms[0].split(' ')[0] : '';
  };
  // (1.175.0) Une échéance à venir : chaque dossier qu'elle concernera (les personnes physiques pour la leur, les employeurs
  // pour la déclaration d'employeur), ce qui est déjà là, et un geste pour l'ouvrir.
  // Les dossiers qu'une échéance à venir concernera (le Tableau de bord les compte, 1.195.0).
  function concerneAVenir(e) {
    const emp = e.id === 'employeur' ? new Set(e.employeurs || []) : null;
    const noms = e.exerciceEnCours ? new Set([...(e.restants || []), ...(e.deposes || [])]) : null;
    return d => !d.archived && (noms ? noms.has(d.name) : emp ? emp.has(d.id) : e.id !== 'tva-m' || (K.periodeTva(S, d) === 'mensuelle' && !!e.physiques === K.personnePhysique(S, d)));
  }
  function lignesAVenir(e, x) {
    const emp = e.id === 'employeur' ? new Set(e.employeurs || []) : null;
    const concerne = concerneAVenir(e);
    const cnss = e.id === 'cnss';
    return mesDossiers().filter(concerne).map(d => {
      const n = e.mois.reduce((s, m) => s + ecrituresConnues(d.id, m), 0);
      const suivi = suiviPar(d);
      const geste = emp ? ['paie', 'Ouvrir sa paie'] : ['dossier', 'Ouvrir le dossier'];
      // (1.390.106, revue du 30/11, UXC-10) Une déclaration déjà notée déposée se dit, même avant la fin du mois : « Le mois
      // continue » répondait à « la TVA d'Atelier est-elle déposée ? » sur une TVA déposée le 30/11.
      const decl = e.id === 'tva-m' ? declarationConnue(d.id, e.mois[e.mois.length - 1]) : null;
      if (decl && decl.deposeeLe) {
        const paye = !!decl.payeeLe;
        return `<div class="ec-r"><span class="ec-rd">${marqueD(d)}<span><b>${esc(d.name)}</b><small>${typeD(d)}${suivi ? `<span>suivi par ${esc(suivi)}</span>` : ''}</small></span></span><span class="ec-re"><span class="ec-st vert">${paye ? 'Déposée et payée' : 'Déposée'}</span><small>déposée le ${esc(jourMois(decl.deposeeLe))}${paye ? ` et payée le ${esc(jourMois(decl.payeeLe))}` : ` · à payer d'ici le ${esc(jourMois(e.date))}`}</small></span><span class="ec-rm">${decl.montant != null ? `<b>${enDinars(decl.montant)} DT</b><small>${paye ? 'payé' : 'à payer'}</small>` : '<span class="muted">—</span>'}</span><span class="ec-rg"><button type="button" class="btn btn-sm" data-ec-geste="${geste[0]}" data-ec-d="${esc(d.id)}">${geste[1]}</button></span></div>`;
      }
      return `<div class="ec-r doux"><span class="ec-rd">${marqueD(d)}<span><b>${esc(d.name)}</b><small>${typeD(d)}${K.personnePhysique(S, d) ? '<span>personne physique</span>' : ''}${suivi ? `<span>suivi par ${esc(suivi)}</span>` : ''}</small></span></span><span class="ec-re"><span class="ec-st gris">${emp || e.exerciceEnCours ? 'L\'année continue' : 'Le mois continue'}</span><small>${emp ? 'employeur, d\'après sa paie ou ses comptes' : n ? `${pl(n, 'écriture')} déjà là${cnss ? ' sur le trimestre' : ''}` : d.manual ? 'pas encore saisi au cabinet' : 'rien pour l\'instant'}</small></span><span class="ec-rm"><span class="muted">—</span></span><span class="ec-rg"><button type="button" class="btn btn-sm" data-ec-geste="${geste[0]}" data-ec-d="${esc(d.id)}">${geste[1]}</button></span></div>`;
    }).join('') || `<p class="muted small" style="padding:12px 18px">Aucun dossier ne la dépose pour l'instant.</p>`;
  }
  function menuLigneEch(l, x) {
    const D = l.d;
    const prenom = K.prenomDuContact(D.contact);
    const o = [
      x.t.sorte === 'mens' && ['sans', 'saisir', 'pieces', 'valider', 'prete'].includes(l.st) ? ['marquer-sans-livre', 'Marquer déposée…', 'Déposée avec des pièces reçues ailleurs, ou néant'] : null,
      x.t.sorte !== 'mens' && !x.pointee && !EC_FAIT(l.st) ? ['pointer-toute', `Marquer toute la ${minuscule(x.t.court)} déposée…`, 'Elle se pointe d\'un coup, pour tous ses dossiers'] : null,
      x.t.sorte === 'mens' && l.st === 'deposee' && D.paieDecl === 'client' ? ['payer', 'Marquer payée', 'Le client te dit l\'avoir payée'] : null,
      x.t.sorte === 'mens' ? ['declaration', 'Ouvrir sa déclaration', 'Les cases du formulaire, à copier pour le portail'] : null,
      ['dossier', 'Ouvrir le dossier', l.st === 'sans' && (D.relances || []).length ? `${D.name}, ${derniereRelanceCd(D)}` : D.name],
      ['production', 'Voir dans le tableau de bord', 'Ses mois, de la saisie à la déclaration'],
      D.manual ? null : ['ecrire', prenom ? `Écrire à ${prenom}` : 'Écrire au client', 'Un message dans votre conversation, sans demande'],
      ['regime', 'Ce dossier ne la dépose pas', 'Changer son régime ou sa périodicité, dans sa fiche'],
      x.t.sorte === 'mens' && ['deposee', 'payee'].includes(l.st) ? ['annuler-depot', 'Annuler « déposée »', 'Le pense-bête se défait ; la déclaration reste préparée'] : null,
      l.st === 'pointee' && x.pointee ? ['annuler-pointage', 'Annuler « déposée »', 'Le pense-bête de toute la déclaration se défait'] : null,
    ].filter(Boolean);
    return `<div class="row-menu ec-menu" role="menu">${o.map(([g, t, d]) => `<button type="button" role="menuitem" data-ec-geste="${g}" data-ec-d="${esc(D.id)}"><b>${esc(t)}</b><span>${esc(d)}</span></button>`).join('')}</div>`;
  }
  document.addEventListener('click', ev => {
    if (!echState.menu || !/^#\/echeances/.test(location.hash) || ev.target.closest('.pc-menu-w')) return;
    echState.menu = '';
    drawEcheances($('#view'));
  });

  // La vue « Mois » : le mois en grille, un point par déclaration (rouge s'il reste à faire, vert si déposée), puis la liste des jours.
  function calendrierEch(toutes, choisie, item) {
    const st = echState;
    const m = st.moisCal || K.today().slice(0, 7);
    const [a, mm] = m.split('-').map(Number);
    const premier = (new Date(Date.UTC(a, mm - 1, 1)).getUTCDay() + 6) % 7;
    const nbJours = new Date(Date.UTC(a, mm, 0)).getUTCDate();
    const duMois = toutes.filter(x => x.e.date.slice(0, 7) === m);
    const auj = K.today();
    let cases = '<span class="ec-cj hors"></span>'.repeat(premier);
    for (let d = 1; d <= nbJours; d++) {
      const jour = `${m}-${String(d).padStart(2, '0')}`;
      const ici = duMois.filter(x => x.e.date === jour);
      const we = [5, 6].includes((premier + d - 1) % 7);
      cases += `<span class="ec-cj${jour === auj ? ' auj' : ''}${we ? ' we' : ''}"><b>${d}</b>${ici.length ? `<span class="ec-cpts">${ici.map(x => `<b class="ec-pt ${x.groupe === 'depose' ? 'vert' : x.groupe === 'avenir' ? 'gris' : 'rouge'}"></b>`).join('')}</span>` : ''}</span>`;
    }
    const jours = [...new Set(duMois.map(x => x.e.date))].sort();
    const avant = toutes.filter(x => x.e.date.slice(0, 7) < m && x.groupe === 'retard');
    return `<div class="ec-cal"><div class="ec-cal-t"><button type="button" class="btn btn-sm btn-icone" data-ec-cal="${K.addMonth(m, -1)}" aria-label="Mois précédent">${EC_IC.g}</button><b>${esc(K.monthLabel(m).replace(/^./, c => c.toUpperCase()))}</b><button type="button" class="btn btn-sm btn-icone" data-ec-cal="${K.addMonth(m, 1)}" aria-label="Mois suivant">${EC_IC.d}</button></div>
      <div class="ec-cal-g">${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map(j => `<span class="ec-cjt">${j}</span>`).join('')}${cases}</div>
      <div class="ec-jours">${jours.map(j => `<p class="ec-jt">${esc(new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric' }).replace(/^./, c => c.toUpperCase()))}${j === auj ? ' · aujourd\'hui' : ''}</p>${duMois.filter(x => x.e.date === j).map(item).join('')}`).join('') || '<p class="muted small">Aucune déclaration ce mois-ci.</p>'}</div>
      ${avant.length ? `<p class="ec-cal-p"><i class="ec-pt rouge"></i><span>Encore en retard, d'un mois d'avant : ${avant.slice(0, 4).map(x => `la <b>${esc(minuscule(nomCourtEch(x)))}</b> (${jourMois(x.e.date)})`).join(', ')}${avant.length > 4 ? `, et ${pl(avant.length - 4, 'autre')}` : ''}.</span></p>` : ''}</div>`;
  }
  // Ce qu'on attend d'un dossier qui n'a rien envoyé : les mois sans pièces, des déclarations à faire.
  function moisAttendus(D, toutes) {
    return [...new Set(toutes.filter(x => !x.e.avenir && x.lignes.some(l => l.d.id === D.id && l.st === 'sans')).flatMap(x => x.e.id === 'tva-m' ? x.e.mois : []))].sort();
  }
  // Relancer : le message prêt, relu ; ce qu'on attend devient des demandes datées dans la conversation.
  // (1.390.493, constat 128) Un client qui déclare sa TVA au trimestre, ou qui n'y est pas assujetti, n'est dans aucune échéance du mois :
  // la relance partait sans un mois, et le message se réduisait à « Bonjour, ». Le mois que montre la page d'où l'on relance (`aDefaut`) y est alors.
  function fenRelancer(D, toutes, aDefaut) {
    if (!D) return;
    const lus = moisAttendus(D, toutes), mois = lus.length ? lus : (aDefaut || []).filter(Boolean);
    const retard = toutes.filter(x => x.groupe === 'retard' && x.lignes.some(l => l.d.id === D.id && l.st === 'sans')).sort((a, b) => (a.t.sorte === 'mens' ? 0 : 1) - (b.t.sorte === 'mens' ? 0 : 1))[0];
    fenEcrire(D, { mois, retard: retard ? ` : la ${minuscule(retard.t.court)} est en retard depuis le ${jourMois(retard.e.date)}` : '' });
  }
  // (1.184.0) Écrire à un client, d'où qu'on vienne (Dossiers, Fiche du dossier, Échéances, Relances, Livres) : la même
  // fenêtre, trois chemins au choix (Skander, 30/10/2026 : « laisser le choix entre mail, WhatsApp et messagerie »). La
  // messagerie SkanFact d'abord : elle OUVRE la conversation du client, le message posé dans sa zone d'écriture et les
  // pièces attendues en demandes datées, à relire et envoyer d'ici (avant, la fenêtre envoyait sans montrer le fil). Un
  // dossier tenu au cabinet n'a pas de conversation (son client n'a pas de compte) : WhatsApp ou e-mail, et son texte ne
  // lui parle pas de SkanFact. Chaque chemin se note sur la fiche (« relancé le… »), la conversation à l'envoi.
  // `o.onDone` : une tournée (plusieurs clients à la suite) ; la conversation reçoit alors le message sans quitter la page.
  function fenEcrire(D, o = {}) {
    if (!D) return;
    const mois = o.mois || [];
    const noms = mois.map(m => K.monthLabel(m).split(' ')[0]);
    const lesMois = noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}` : noms[0] || 'du mois';
    const relie = !D.manual;
    const signe = (S.cabinet || {}).name || 'votre cabinet';
    // (1.334.0) Un client sur SkanFact n'envoie pas ses ventes ni ses achats : il les enregistre, et le cabinet les lit dans
    // ses livres (le message le lui dit). En faire une « pièce demandée » lui proposait d'en envoyer une photo ou un PDF.
    // Seuls ses relevés bancaires sont une pièce ; les demandes datées ne vivent que dans la conversation.
    // (1.390.285, essai B n° 96) Un client de caisse (un café) envoie ses tickets Z en photo, et n'a pas toujours de relevé
    // suivi : la relance les propose aussi (pas cochés d'office), et son texte ne dit plus « seuls vos relevés ».
    const attendus = !mois.length || !relie ? [] : [`Vos relevés bancaires ${K.de(lesMois)}`, `Vos tickets Z de caisse ${K.de(lesMois)}`];
    const bonjour = D.contact ? `Bonjour ${K.prenomDuContact(D.contact)}` : 'Bonjour';
    const texte = o.texte || (!mois.length
      ? `${bonjour}, `
      : relie
        ? `${bonjour}, pour tenir votre comptabilité à jour, il me manque vos pièces ${K.de(lesMois)}${o.retard || ''}. Il vous suffit d'enregistrer vos ventes et vos achats dans SkanFact : je les vois dans vos livres dès qu'ils y sont, sans rien avoir à m'envoyer. Ce qui n'y est pas (vos relevés bancaires, vos tickets Z de caisse s'il y en a), envoyez-le-moi en photo ou en PDF, en réponse à ce message. Bien à vous, ${signe}`
        : `${bonjour}, pour tenir votre comptabilité à jour, il me manque vos pièces ${K.de(lesMois)}${o.retard || ''} : vos factures de ventes et d'achats, et vos relevés bancaires. Envoyez-les-moi en photo ou en PDF, en réponse à ce message. Bien à vous, ${signe}`);
    const sujet = mois.length ? `Il me manque vos pièces ${K.de(lesMois)}` : `Un mot de ${signe}`;
    // Dans deux jours, au calendrier du poste (jamais un instant converti par toISOString : à Tunis, entre minuit et une
    // heure, il rendait la veille).
    const pour = (() => { const j = new Date(K.today() + 'T00:00:00Z'); j.setUTCDate(j.getUTCDate() + 2); return j.toISOString().slice(0, 10); })();
    const tel = String(D.phone || '').replace(/[^\d+]/g, '');
    const tournee = typeof o.onDone === 'function';
    const CHEMINS = [
      ['fil', 'Messagerie SkanFact', relie ? 'conseillé' : 'pas de compte SkanFact'],
      // (1.390.141, N5) Une adresse se coupe à son « @ », jamais au milieu (« …@darzarrouk » puis « .tn ») ; un numéro reste
      // sur une ligne.
      ['whatsapp', 'WhatsApp', tel ? `<span class="nw">${esc(D.phone)}</span>` : 'tu choisis le contact'],
      ['mail', 'E-mail', D.email ? `<span class="ec-adr">${String(D.email).split('@').map(esc).join('<wbr>@')}</span>` : 'adresse à écrire'],
      ['copier', 'Copier le texte', 'pour un SMS, un autre outil'],
    ];
    let par = relie ? 'fil' : tel ? 'whatsapp' : 'mail';
    // (plateforme) 1.193.0 — comme la demande d'une pièce (1.188.0) : la relance part d'ici, on reste sur l'écran ; « Écrire
    // plutôt dans la conversation » y mène, le message posé, pour y joindre un fichier ou le reprendre.
    const NOTES = {
      fil: attendus.length ? 'Le message part dans sa conversation ; chaque pièce attendue devient une demande datée, qui se coche quand elle arrive.' : 'Le message part dans sa conversation.',
      whatsapp: 'WhatsApp s\'ouvre, le message tout prêt ; la relance se note sur sa fiche.',
      mail: 'Ta messagerie e-mail s\'ouvre, le message tout prêt ; la relance se note sur sa fiche.',
      copier: 'Le texte se copie : colle-le où tu veux ; la relance se note sur sa fiche.',
    };
    const BOUTON = { fil: 'Envoyer dans sa conversation', whatsapp: 'Ouvrir WhatsApp', mail: 'Ouvrir ma messagerie e-mail', copier: 'Copier le texte' };
    let passer = false; // (X-1) « Passer » continue la tournée ; Échap ou un clic à côté l'arrêtent.
    modal(`<h2>${esc(o.titre || (mois.length ? `Relancer ${D.name}` : `Écrire à ${D.name}`))}${o.rang ? ` <span class="ec-rang">${esc(o.rang)}</span>` : ''}</h2><p class="muted pc-m-sous">Choisis par où il part, relis le message, change ce que tu veux.</p>
      <div class="field"><span class="ec-lab">Par où</span><div class="pc-chips ec-par" role="group" aria-label="Par où">${CHEMINS.map(([k, t, s]) => `<button type="button" data-ec-par="${k}" aria-pressed="${k === par}"${k === 'fil' && !relie ? ' disabled' : ''}><b>${t}</b><small>${s}</small></button>`).join('')}</div></div>
      <label class="field" id="ec-mail-l"${par === 'mail' ? '' : ' hidden'}><span>Adresse e-mail</span><input type="email" id="ec-mail" value="${esc(D.email || '')}" placeholder="adresse@client.tn"></label>
      ${attendus.length ? `<div class="field" id="ec-att-l"${par === 'fil' ? '' : ' hidden'}><span>Ce qu'on attend</span><span class="ec-dems">${attendus.map((t, i) => `<label><input type="checkbox" data-ec-att="${i}"${i === 0 ? ' checked' : ''}> ${esc(t)}</label>`).join('')}</span></div>
      <label class="field" id="ec-pour-l"${par === 'fil' ? '' : ' hidden'}><span>Pour le</span><input type="date" id="ec-pour" value="${pour}" min="${K.today()}"></label>` : ''}
      <div class="field"><span>Le message <button type="button" class="pc-lien" id="ec-modele">Partir d'un modèle…</button></span><textarea class="pc-txt" id="ec-msg" rows="6" maxlength="4000" aria-label="Le message">${esc(texte)}</textarea></div>
      <p class="pc-note"><span id="ec-par-note">${NOTES[par]}</span>${mois.length ? ' Sa ligne dira « relancé aujourd\'hui ».' : ''} Tu l'as appelé ? <button type="button" class="pc-lien" id="ec-appel">Noter un appel comme relance</button>${relie && !tournee ? `<span id="ec-conv-l"${par === 'fil' ? '' : ' hidden'}> Un fichier à joindre ? <button type="button" class="pc-lien" id="ec-conv">Écrire plutôt dans la conversation</button></span>` : ''}</p>
      <div class="modal-actions"><button type="button" class="btn" id="ec-rel-non" data-close>${tournee ? 'Passer' : 'Annuler'}</button><button type="button" class="btn btn-primary" id="ok" title="Ctrl+Entrée">${BOUTON[par]}</button></div>`,
    (layer, close) => {
      // Chaque chemin se note sur la fiche du dossier (la même liste que « Noter une relance faite… ») : la ligne des
      // Échéances, la vue « Pièces manquantes » et la fiche disent la même dernière relance. Sans mois attendu, un simple
      // mot au client n'est pas une relance : rien ne se note.
      // (1.334.0) La page d'où l'on a relancé se redessine : les Relances et le Tableau de bord gardaient le client « à relancer »
      // et le vert sur lui, la relance partie (seules les Échéances se redessinaient).
      const noter = async (via, note) => { if (!mois.length) return; try { S = await api.noteRelance(D.id, mois, via, note); } catch { /* le message est parti ; sa trace se refera */ } if (/^#\/echeances/.test(location.hash)) drawEcheances($('#view')); else if (/^#\/(relances|production|dossiers)(\/|$)/.test(location.hash) && !tournee) render(); };
      const fini = () => { close(); if (tournee) o.onDone(); };
      $('#ec-appel', layer).onclick = () => { close(); fenNoterRelance(D, mois); };
      // (1.387.92, issue 12 CABPORTEFEUILLE-21) Les modèles de l'équipe servent là où on écrit à un client : le modèle choisi
      // remplace le message, rempli pour lui ({client} son prénom, {mois} les mois relancés), et se relit avant de partir.
      const bMod = $('#ec-modele', layer);
      if (bMod) bMod.onclick = () => api.modeles({
        client: D.contact ? K.prenomDuContact(D.contact) : D.name,
        mois: mois.length === 1 ? K.monthLabel(mois[0]) : mois.length ? lesMois : null,
        utiliser: t => { const z = $('#ec-msg', layer); if (!z) return; z.value = t; z.dispatchEvent(new Event('input', { bubbles: true })); z.focus(); },
      });
      const montrer = (id, oui) => { const n = $(id, layer); if (n) n.hidden = !oui; };
      $$('[data-ec-par]', layer).forEach(b => { b.onclick = () => {
        par = b.dataset.ecPar;
        $$('[data-ec-par]', layer).forEach(c => c.setAttribute('aria-pressed', String(c === b)));
        $('#ec-par-note', layer).textContent = NOTES[par]; $('#ok', layer).textContent = BOUTON[par];
        montrer('#ec-mail-l', par === 'mail'); montrer('#ec-att-l', par === 'fil'); montrer('#ec-pour-l', par === 'fil'); montrer('#ec-conv-l', par === 'fil');
      }; });
      layer.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); const ok = $('#ok', layer); if (ok && !ok.disabled) ok.click(); }
      });
      // La conversation s'ouvre, le message posé ; il part d'elle, et la relance se note à son envoi.
      const conv = $('#ec-conv', layer);
      if (conv) conv.onclick = () => {
        const t = $('#ec-msg', layer).value.trim();
        const demandes = $$('[data-ec-att]', layer).filter(c => c.checked).map(c => attendus[Number(c.dataset.ecAtt)]);
        const lePour = ($('#ec-pour', layer) || {}).value || null;
        const d = location.hash;
        const RETOURS = [[/^#\/echeances/, 'Revenir aux Échéances'], [/^#\/relances/, 'Revenir aux Relances'], [/^#\/dossiers/, 'Revenir à Tous les dossiers'], [/^#\/dossier\//, 'Revenir au dossier'], [/^#\/production/, 'Revenir au Tableau de bord']];
        const r = RETOURS.find(([re]) => re.test(d));
        messagePrepare = { id: D.id, texte: t, demandes, pour: lePour, retour: r ? { texte: r[1], hash: d } : null,
          apresEnvoi: () => { messagePrepare = null; void noter('conversation', 'Relance envoyée dans la conversation SkanFact'); } };
        close();
        location.hash = `#/messages/${encodeURIComponent(D.id)}`;
      };
      // (X-1) « Annuler » passe par la garde de la fenêtre : un message retouché ne se jette plus sans question.
      layer.addEventListener('click', ev => { passer = ev.target instanceof Element && !!ev.target.closest('#ec-rel-non'); }, true);
      layer.addEventListener('keydown', ev => { if (ev.key === 'Escape') passer = false; }, true);
      $('#ok', layer).onclick = async () => {
        const t = $('#ec-msg', layer).value.trim();
        if (!t) { toast('Écris le message avant de l\'envoyer.', 'error'); $('#ec-msg', layer).focus(); return; }
        const demandes = $$('[data-ec-att]', layer).filter(c => c.checked).map(c => attendus[Number(c.dataset.ecAtt)]);
        const lePour = ($('#ec-pour', layer) || {}).value || null;
        if (par === 'copier') {
          try { await navigator.clipboard.writeText(t); } catch { $('#ec-msg', layer).select(); toast('Sélectionné : copie-le avec Ctrl C.'); return; }
          toast(mois.length ? 'Texte copié : la relance est notée sur sa fiche.' : 'Texte copié.'); fini(); await noter('autre', 'Texte de relance copié'); return;
        }
        if (par === 'whatsapp') {
          try { if (tel) await api.tel({ number: D.phone, whatsapp: true, text: t }); else window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener'); }
          catch (x) { toast(plainError(x), 'error'); return; }
          fini(); await noter('whatsapp', ''); return;
        }
        if (par === 'mail') {
          const to = $('#ec-mail', layer).value.trim();
          // Sans destinataire, la messagerie s'ouvre sur un message qui ne part pas, et la relance se noterait à tort.
          if (!to) { toast('Écris son adresse e-mail : sans elle, rien ne partira.', 'error'); $('#ec-mail', layer).focus(); return; }
          if (to !== (D.email || '')) { try { S = (await api.saveDossier(D.id, { email: to })).state; } catch (x) { toast(`L'adresse n'a pas pu être enregistrée : ${plainError(x)}`, 'error'); return; } }
          try { await api.mail({ to, subject: sujet, body: t }); } catch (x) { toast(plainError(x), 'error'); return; }
          fini(); await noter('email', ''); return;
        }
        if (!relie) return;
        $('#ok', layer).disabled = true;
        try {
          const r = await api.relancerDossier(D.id, t, demandes, lePour);
          // (1.334.0) Une pièce déjà demandée et pas encore reçue ne se redemande pas (le serveur la garde seule) : le dire.
          const deja = r && Array.isArray(r.deja) ? r.deja.length : 0, neuves = demandes.length - deja;
          toast(mois.length ? `Relance partie à ${D.name}${neuves > 0 ? ` : ${pl(neuves, 'demande')} pour le ${jourMois(lePour || K.today())}` : ''}${deja ? `${neuves > 0 ? ',' : ' :'} ${deja > 1 ? `${deja} pièces déjà demandées` : '1 pièce déjà demandée'}, pas redemandée${deja > 1 ? 's' : ''}` : ''}.`
            : `Message envoyé à ${D.name}, dans sa conversation.`);
          fini(); await noter('conversation', 'Relance envoyée dans la conversation SkanFact');
        } catch (x) { $('#ok', layer).disabled = false; toast(plainError(x), 'error'); }
      };
    }, () => { if (tournee && passer) o.onDone(); });
  }
  // (1.185.0) Un dossier tout juste accepté (le pont l'a noté avant de recharger) : sa question, une fois.
  function proposerDebutMission() {
    let id = null;
    try { id = sessionStorage.getItem('skanfact.debutMission'); if (id) sessionStorage.removeItem('skanfact.debutMission'); } catch { return; }
    const d = id && S ? (S.dossiers || []).find(x => x.id === id) : null;
    // (1.390.385, essai du cabinet, N34) Un client accepté avec des livres déjà pleins aussi : la question ne se posait qu'aux
    // livres vides, et le comptable ne savait pas si mars était à lui ou au confrère d'avant.
    if (d && !d.from && !d.archived) fenDebutMission(d);
  }
  // (1.185.0) « À partir de quand tiens-tu ce dossier ? » : à l'acceptation d'un dossier, ou depuis « à préciser ». Trois
  // cas du métier (Skander, 30/10/2026) : une entreprise qui démarre (ce mois-ci), une reprise de l'année entière (janvier :
  // le bilan la demande), une reprise en cours d'année (un autre mois). Les déclarations déjà déposées par le comptable
  // d'avant ne se refont pas ; la lettre de mission fait foi (À VÉRIFIER). La date est le `from` de la fiche, celle que
  // « Modifier la fiche » change ensuite : SkanFact ne réclame rien avant elle.
  function fenDebutMission(D0) {
    // (1.371.0) Un dossier, ou plusieurs d'un coup (une liste de clients collée) : la même question, une seule fois.
    const Ds = (Array.isArray(D0) ? D0 : [D0]).filter(Boolean), D = Ds[0], n = Ds.length;
    if (!D) return;
    const mc = K.today().slice(0, 7), janv = `${mc.slice(0, 4)}-01`;
    const mois = []; for (let m = `${Number(mc.slice(0, 4)) - 1}-01`; m <= mc; m = K.addMonth(m, 1)) mois.push(m);
    // (1.390.385, N34) Le mois écrit par le client en confiant son dossier (« à partir d'avril ») se propose, dit comme tel.
    const ecrit = n === 1 && !D.manual && D.relieDepuis && D.relieDepuis <= mc ? D.relieDepuis : '', SON_MOIS = 'le mois où ton client te confie son dossier';
    // (1.390.480, constat 64) En janvier, « Ce mois-ci » d'abord faisait oublier décembre, qui se déclare maintenant, et l'année dont le bilan se fait.
    const mp = K.addMonth(mc, -1), an = `${mp.slice(0, 4)}-01`;
    const CHOIX = (mc !== janv ? [] : [[mp, `Le mois dernier · ${K.monthLabel(mp)}`, ecrit === mp ? SON_MOIS : 'à déclarer maintenant'], [an, `Depuis ${K.monthLabel(an)}`, ecrit === an ? SON_MOIS : 'tu reprends l\'année entière : son bilan se fait maintenant']])
      .concat([[mc, `Ce mois-ci · ${K.monthLabel(mc)}`, ecrit === mc ? SON_MOIS : 'une entreprise qui démarre']])
      .concat(ecrit && ecrit !== mc && ecrit !== janv && !(mc === janv && [mp, an].includes(ecrit)) ? [[ecrit, `Depuis ${K.monthLabel(ecrit)}`, SON_MOIS]] : [])
      .concat(janv < mc ? [[janv, `Depuis ${K.monthLabel(janv)}`, 'tu reprends l\'année entière : le bilan la demande']] : [])
      .concat([['autre', 'Un autre mois…', 'une reprise en cours d\'année']]);
    let choix = '';
    modal(`<h2>À partir de quand tiens-tu ${n > 1 ? `ces ${n} dossiers` : esc(D.name)} ?</h2><p class="muted pc-m-sous">${n > 1 ? 'Le début de ta mission, le même pour tous : rien n\'est compté avant. Un dossier qui commence à une autre date se corrige sur sa fiche.' : D.manual ? 'Le début de ta mission : rien n\'est compté avant, et chaque mois se saisit à partir de lui.' : 'Le début de ta mission : SkanFact ne lui réclame rien avant, et chaque mois à partir de lui.'}</p>
      <div class="field"><span class="ec-lab">Le début de mission</span><div class="pc-chips ec-par dm-choix" role="radiogroup" aria-label="Le début de mission">${CHOIX.map(([k, t, s2]) => `<button type="button" role="radio" aria-checked="false" aria-pressed="false" data-dm="${k}"><b>${esc(t)}</b><small>${esc(s2)}</small></button>`).join('')}</div></div>
      <label class="field" id="dm-autre-l" hidden><span>Le premier mois de ta mission</span><select id="dm-autre">${mois.slice().reverse().map(m => `<option value="${m}"${m === K.addMonth(mc, -1) ? ' selected' : ''}>${esc(K.monthLabel(m))}</option>`).join('')}</select></label>
      ${/* (1.390.271, essai « Cabinet » n° 8) Reprendre l'année entière n'est pas refaire ses déclarations : « Depuis janvier »
         mettait dix mois « pas encore déclarés » en rouge, déposés depuis longtemps par le comptable d'avant. */''}<label class="field" id="dm-avant-l" hidden><span>Le comptable d'avant a déjà déclaré jusqu'à</span><select id="dm-avant"></select></label>
      <p class="pc-note">Les déclarations déjà déposées par le comptable d'avant ne se refont pas : leurs mois se saisissent pour le bilan, sans retard. Ta lettre de mission fait foi (À VÉRIFIER\u2060 avec elle). Les deux dates se changent ensuite sur la fiche du dossier.</p>
      <div class="modal-actions"><button type="button" class="btn" id="dm-non">Plus tard</button><button type="button" class="btn btn-primary" id="ok" disabled>Choisis le début de mission</button></div>`,
    (layer, close) => {
      const ok = $('#ok', layer);
      const premier = () => (choix === 'autre' ? $('#dm-autre', layer).value : choix);
      // Les mois que le comptable d'avant a pu déclarer : du début de mission à celui d'avant le dernier mois fini (dont la
      // date de dépôt est passée ; le dernier mois fini se déclare ce mois-ci, par toi). (1.390.385) Rien n'est choisi
      // d'office : proposé, un clic trop vite effaçait deux mois de déclarations à faire ; « rien » en aurait mis dix en retard.
      const avantSel = $('#dm-avant', layer);
      const majAvant = m => {
        const fin = K.addMonth(mc, -1), possibles = []; for (let x = m; m && x < fin; x = K.addMonth(x, 1)) possibles.push(x);
        $('#dm-avant-l', layer).hidden = !possibles.length;
        const garde = possibles.includes(avantSel.value) ? avantSel.value : '';
        avantSel.innerHTML = `<option value="?" disabled${garde ? '' : ' selected'}>À choisir…</option><option value="">Rien : je dépose ces mois moi-même</option>${possibles.slice().reverse().map(x => `<option value="${x}"${x === garde ? ' selected' : ''}>${esc(K.monthLabel(x))}</option>`).join('')}`;
      };
      const dire = () => { const m = premier(), reste = !$('#dm-avant-l', layer).hidden && avantSel.value === '?'; ok.disabled = !m || reste; ok.textContent = !m ? 'Choisis le début de mission' : reste ? 'Dis ce qui est déjà déclaré' : `Commencer en ${K.monthLabel(m)}`; };
      const maj = () => { majAvant(premier()); dire(); };
      avantSel.onchange = dire;
      $$('[data-dm]', layer).forEach(b => { b.onclick = () => {
        choix = b.dataset.dm;
        $$('[data-dm]', layer).forEach(c => { c.setAttribute('aria-pressed', String(c === b)); c.setAttribute('aria-checked', String(c === b)); });
        $('#dm-autre-l', layer).hidden = choix !== 'autre';
        maj();
      }; });
      $('#dm-autre', layer).onchange = maj;
      // « Plus tard » redessine : la fiche lue pendant que la fenêtre était ouverte attendait pour s'afficher.
      $('#dm-non', layer).onclick = () => { close(); render(); };
      ok.onclick = async () => {
        const m = premier();
        if (!m) return;
        ok.disabled = true;
        try {
          const av = $('#dm-avant-l', layer).hidden ? '' : avantSel.value;
          for (const x of Ds) S = (await api.saveDossier(x.id, { from: m, declareAvant: av })).state;
          prodState.lignes = null;
          close(); render();
          const dejaDit = av ? ` Déclaré par le comptable d'avant jusqu'à ${K.monthLabel(av)} : ces mois se saisissent, sans retard.` : '';
          toast(n > 1 ? `${n} dossiers : ta mission commence en ${K.monthLabel(m)}. Rien n'est compté avant.${dejaDit}` : `${D.name} : ta mission commence en ${K.monthLabel(m)}. ${D.manual ? 'Rien n\'est compté avant.' : 'Rien ne lui est réclamé avant.'}${dejaDit}`);
        } catch (x) { ok.disabled = false; toast(plainError(x), 'error'); }
      };
    });
  }
  // Marquer déposée une déclaration préparée : la date, le paiement, l'accusé ; ce qui reste dû avant se lit d'abord.
  function fenDeposer(l, x, toutes, valider) {
    if (!l) return;
    const D = l.d;
    const avant = toutes.find(y => y !== x && y.t.sorte === 'mens' && y.e.date < x.e.date && y.lignes.some(z => z.d.id === D.id && !EC_FAIT(z.st)));
    // (1.175.0) La maquette : trois façons de payer, l'avertissement qui nomme les deux mois, l'accusé du portail joint ici.
    const PAYE = [['1', 'Payée le même jour'], ['0', 'Pas encore'], ['client', 'Le client la paie lui-même']];
    let paye = D.paieDecl === 'client' ? 'client' : '1';
    let accuse = null;
    const NOTE = { '1': 'Le paiement ne s\'écrit pas dans les livres : il viendra du relevé bancaire, sinon il compterait deux fois.', '0': 'Elle reste « déposée, à payer » : « Marquer payée » sur sa ligne, le jour où elle l\'est.', client: 'Le client la paie de son côté : sa ligne le dit, et ce choix reste pour ses déclarations suivantes. Le paiement viendra de son relevé bancaire.' };
    modal(`<h2>La ${esc(minuscule(x.t.court))} est déposée ? ${info('ec.depot')}</h2><p class="muted pc-m-sous">${esc(D.name)} · un pense-bête : SkanFact ne dépose rien à ta place.</p>
      <div class="pc-champs"><label class="field"><span>Déposée le</span><input type="date" id="ec-le" value="${K.today()}" max="${K.today()}"></label><label class="field"><span>Montant de la déclaration</span><b class="ec-m">${l.montant != null ? `${enDinars(l.montant)} DT` : '—'}</b></label></div>
      <div class="field"><span class="ec-lab">Le paiement</span><div class="pc-chips" role="group" aria-label="Le paiement">${PAYE.map(([k, t]) => `<button type="button" data-ec-paye="${k}" aria-pressed="${k === paye}">${t}</button>`).join('')}</div></div>
      ${avant ? `<div class="pc-avert ambre">${EC_IC.alerte}<span><b>${esc(cap(avant.t.moisNom))} n'est pas encore déposée pour ${esc(D.name)}.</b> Un crédit de TVA ${esc(K.de(avant.t.moisNom))} se reporte sur ${esc(x.t.moisNom)} : vérifie le montant ${esc(K.de(x.t.moisNom))} une fois ${esc(avant.t.moisNom)} révisé.</span></div>` : ''}
      <label class="field"><span>N° de l'accusé (facultatif)</span><input type="text" id="ec-ref" maxlength="100" placeholder="recopié du portail"></label>
      <label class="cl-zone ec-acc" id="ec-acc"><span class="cl-zone-i" aria-hidden="true">${CL_IC.deposer}</span><b id="ec-acc-t">L'accusé de dépôt</b><span id="ec-acc-s">${auDoigtCab() ? 'Choisis' : 'Glisse'} le PDF que donne ${esc(K.PORTAILS.ejibaya.label)} (facultatif) : il reste avec la déclaration, dans le classeur du dossier.</span><input type="file" id="ec-acc-f" accept="application/pdf,image/jpeg,image/png,image/webp" hidden></label>
      <p class="pc-note" id="ec-paye-note">${NOTE[paye]}</p>
      <div class="modal-actions"><button type="button" class="btn" id="ec-dep-non">Annuler</button><button type="button" class="btn btn-primary" id="ok">Marquer déposée</button></div>`,
    (layer, close) => {
      $$('[data-ec-paye]', layer).forEach(b => { b.onclick = () => { paye = b.dataset.ecPaye; $$('[data-ec-paye]', layer).forEach(c => c.setAttribute('aria-pressed', String(c === b))); $('#ec-paye-note', layer).textContent = NOTE[paye]; }; });
      const prendre = f => {
        if (!f) return;
        if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { toast(`« ${f.name} » n'est ni un PDF ni une photo : il ne se joint pas.`, 'error'); return; }
        accuse = f;
        $('#ec-acc-t', layer).textContent = f.name;
        $('#ec-acc-s', layer).textContent = `${tailleTxt(f.size)} · il se range avec la déclaration ${K.de(x.t.moisNom)}, dans le classeur.`;
        $('#ec-acc', layer).classList.add('pris');
      };
      $('#ec-acc-f', layer).onchange = () => prendre($('#ec-acc-f', layer).files[0]);
      const zone = $('#ec-acc', layer);
      zone.ondragover = ev => { ev.preventDefault(); zone.classList.add('sur'); };
      zone.ondragleave = () => zone.classList.remove('sur');
      zone.ondrop = ev => { ev.preventDefault(); zone.classList.remove('sur'); prendre((ev.dataTransfer.files || [])[0]); };
      $('#ec-dep-non', layer).onclick = close;
      $('#ok', layer).onclick = () => { const le = $('#ec-le', layer).value || K.today(); const ref = $('#ec-ref', layer).value.trim(); close(); valider(le, ref, paye, accuse); };
    });
  }
  // Un dossier qui n'a rien de prêt dans SkanFact, déposé quand même : néant, ou avec des pièces reçues ailleurs.
  function fenPasPrete(D, x, apres) {
    if (!D) return;
    const periode = x.e.mois[x.e.mois.length - 1];
    modal(`<h2>${esc(D.name)} n'a rien de prêt pour ${esc(x.t.moisNom)}</h2><p class="muted pc-m-sous">La déclaration a été déposée quand même ?</p>
      <div class="pc-choix"><button type="button" class="pc-ch" data-ec-choix="neant"><b>Néant : aucune activité en ${esc(x.t.moisNom)}</b><span>Seulement si le client te l'a confirmé. La relance s'arrête pour ${esc(x.t.moisNom)}.</span></button>
      <button type="button" class="pc-ch" data-ec-choix="ailleurs"><b>Avec des pièces reçues hors de SkanFact</b><span>Sur papier ou par e-mail. Elles restent à saisir : le mois reste « à saisir » dans sa comptabilité.</span></button></div>
      <div class="pc-champs"><label class="field"><span>Déposée le</span><input type="date" id="ec-le" value="${K.today()}" max="${K.today()}"></label><label class="field"><span>Montant (DT)</span><input type="text" inputmode="decimal" id="ec-montant" value="0,000"></label></div>
      <div class="modal-actions"><button type="button" class="btn" id="ec-pp-non">Pas encore</button><button type="button" class="btn btn-primary" id="ok" disabled title="Choisis d'abord ce qui a été déposé">Marquer déposée</button></div>`,
    (layer, close) => {
      let choix = '';
      $$('[data-ec-choix]', layer).forEach(b => { b.onclick = () => { choix = b.dataset.ecChoix; $$('[data-ec-choix]', layer).forEach(c => c.classList.toggle('ici', c === b)); $('#ok', layer).disabled = false; $('#ok', layer).removeAttribute('title'); if (choix === 'neant') $('#ec-montant', layer).value = '0,000'; }; });
      $('#ec-pp-non', layer).onclick = close;
      $('#ok', layer).onclick = async () => {
        $('#ok', layer).disabled = true;
        try {
          await api.declarerHorsLivre({ dossierId: D.id, periode, le: $('#ec-le', layer).value || K.today(), neant: choix === 'neant', montant: choix === 'neant' ? '0' : $('#ec-montant', layer).value });
          void livreChange(D.id, periode.slice(0, 4));
          close();
          toast(`${x.t.court} ${deFr(D.name)} : marquée déposée${choix === 'neant' ? ' (néant)' : ''}.`);
          apres();
        } catch (err) { $('#ok', layer).disabled = false; toast(plainError(err), 'error'); }
      };
    });
  }
  // Toute la déclaration d'un coup : ce qui n'est pas prêt se lit avant ; le geste sûr est « Annuler ».
  function fenToute(x, valider) {
    const pasPrets = x.lignes.filter(l => !EC_FAIT(l.st) && !['prete', 'preparee'].includes(l.st));
    const parEtat = k => pasPrets.filter(l => l.st === k).map(l => l.d.name);
    const phrases = [[parEtat('sans'), 'n\'ont rien envoyé', 'n\'a rien envoyé'], [parEtat('saisir'), 'sont à saisir', 'est à saisir'], [parEtat('pieces'), 'ont des pièces à classer', 'a des pièces à classer'], [parEtat('valider'), 'sont à réviser', 'est à réviser']]
      .filter(([l]) => l.length).map(([l, p, u]) => `${l.length > 1 ? `${l.length} ${p} (${l.join(', ')})` : `${l[0]} ${u}`}`);
    modal(`<h2>Marquer toute la ${esc(minuscule(x.t.court))} déposée ?</h2><p class="muted pc-m-sous">Le pense-bête pour chaque dossier d'un coup.</p>
      <div class="pc-avert ambre">${EC_IC.alerte}<span><b>Elle n'est pas prête pour ${pl(pasPrets.length, 'dossier')}</b> : ${esc(phrases.join(', '))}. Les marquer déposés ferait taire leur relance.</span></div>
      ${x.t.sorte === 'mens' ? '<p class="pc-note">Si tu les as déposées quand même (pièces reçues ailleurs, ou néant), pointe-les plutôt sur leur ligne : chacune garde sa date et son paiement.</p>' : '<p class="pc-note">Cette déclaration se pointe d\'un coup pour tous ses dossiers : il n\'y a pas de pointage dossier par dossier.</p>'}
      <div class="modal-actions"><button type="button" class="btn btn-primary" id="ok">Annuler</button><button type="button" class="btn" id="ec-toute-oui">Marquer déposée quand même</button></div>`,
    (layer, close) => {
      $('#ok', layer).onclick = close;
      $('#ec-toute-oui', layer).onclick = () => { close(); valider(); };
    });
  }

  // ---------- écritures regroupées ----------
  //
  // Chaque paquet porte déjà ses écritures en partie double. Mais rien ne les rassemblait : pour
  // importer un mois dans son logiciel de production, le comptable devait ouvrir soixante paquets
  // un par un — exactement le travail qu'on prétend lui épargner.
  // (1.390.12, CABDECLARER-17) `annee` : « Toute l'année » couvre l'exercice depuis janvier, même quand le premier mois de
  // livres est février — sinon la balance d'ouverture du 1er janvier restait hors du fichier.
  const ecrState = { from: '', to: '', ids: null, annee: '' };
  const periodeEcr = () => ({ from: ecrState.annee && ecrState.to.startsWith(ecrState.annee) ? `${ecrState.annee}-01` : ecrState.from, to: ecrState.to,
    // (1.390.391) Les dossiers que la personne valide : le fichier est la comptabilité de chacun (cadrage 03 § 3.1).
    ids: (S.dossiers || []).filter(d => peutValiderCl(d) && (!ecrState.ids || ecrState.ids.includes(d.id))).map(d => d.id) });

  function moisDisponibles() {
    const s = new Set();
    // (1.378.6) Les mois de l'exemple ne se proposent que s'il est seul : dès qu'un vrai client a des écritures, l'export
    // ne porte plus que les vrais (K.ecrituresPlan), et proposer un mois de l'exemple ouvrirait sur un fichier vide.
    const vrais = (S.dossiers || []).some(d => !d.demo && !d.archived && (d.packs || []).length);
    (S.dossiers || []).filter(d => !(d.demo && vrais)).forEach(d => (d.packs || []).forEach(p => { s.add(p.month); }));
    return [...s].sort();
  }

  function drawEcritures(view) {
    const mois = moisDisponibles(), aSaisir = (S.dossiers || []).filter(d => !d.archived && !d.demo && !peutValiderCl(d));
    if (aSaisir.length && !(S.dossiers || []).some(peutValiderCl)) {
      view.innerHTML = `${ctxCabinet({ sansPortee: true })}<div class="page-head"><h1>Export des écritures</h1></div>
        <div class="panel" id="e-ferme"><h2>Ce fichier s'exporte par qui valide les dossiers</h2>
          <p>Il porte la comptabilité entière de plusieurs clients, et ton rôle la saisit. Dans un dossier, tu peux exporter son
          <strong>livre-journal</strong> pour le corriger ; pour le reste, demande à ${esc(reviseurCl(aSaisir[0]))}.</p>
          <div class="modal-actions"><button class="btn btn-primary" id="e-dossiers">Voir mes dossiers</button></div></div>`;
      $('#e-dossiers').onclick = () => { location.hash = '#/dossiers'; };
      return;
    }
    if (!mois.length) {
      view.innerHTML = `${ctxCabinet({ sansPortee: true }) /* (1.390.150, CP-27) le fil des pages du cabinet */}<div class="page-head"><h1>Export des écritures</h1></div>
        <div class="panel"><h2>Rien à regrouper pour l'instant</h2>
          <p>Dès qu'un de tes clients aura une écriture dans ses livres, tu pourras sortir d'ici <strong>toutes les écritures
          du mois, tous clients confondus</strong>, dans un seul fichier à importer dans ton logiciel.</p>
          <p class="small muted">Les pièces qu'un client enregistre dans SkanFact arrivent dans ses livres d'elles-mêmes ; pour un
          client hors SkanFact, c'est ce que tu saisis dans sa comptabilité.</p>
          <div class="modal-actions"><button class="btn btn-primary" id="e-dossiers">Voir mes dossiers</button></div></div>`;
      $('#e-dossiers').onclick = () => { location.hash = '#/dossiers'; };
      return;
    }
    // (1.341.0) Le dernier mois FINI qui a des écritures : la page s'ouvrait sur le mois en cours (U-12), et « Le dernier
    // mois » y ramenait — un export pour le logiciel du cabinet porte un mois terminé.
    const enCours = K.today().slice(0, 7);
    const finis = mois.filter(m => m < enCours);
    const dernier = (finis.length ? finis : mois)[(finis.length ? finis : mois).length - 1];
    if (!ecrState.from || !mois.includes(ecrState.from)) ecrState.from = dernier;
    if (!ecrState.to || ecrState.to < ecrState.from) ecrState.to = ecrState.from;
    const plan = K.ecrituresPlan(S, periodeEcr());
    // L'accord suit le compte (10.12.0, vu au test humain) : « 1 paquet n'est pas définitif … Leur mois …
    // Ils sont quand même exportés » se lisait sur l'exemple, qui en a UN.
    const provPlus = plan.provisoires.length > 1;
    // (1.341.0) Les clients sans écriture sur la période, dits par ce qui les attend : tenu au cabinet (c'est à toi de
    // saisir), des pièces reçues (à classer), sinon à relancer — et rien à relancer sur un mois qui n'est pas fini. « 11
    // clients n'ont aucune écriture… Les relancer » mélangeait les trois, et visait le mois en cours.
    const sansP = (S.dossiers || []).filter(d => !d.archived && !d.demo && plan.sansPaquet.includes(d.name));
    const finEnCours = ecrState.to >= enCours;
    const nPc = d => (comptesBarre.piecesParDossier && comptesBarre.piecesParDossier.get(d.id)) || 0;
    const tenusP = sansP.filter(d => d.manual), recusP = sansP.filter(d => !d.manual && nPc(d)), aRel = sansP.filter(d => !d.manual && !nPc(d));
    const nomsP = ds => ds.length > 3 ? `${ds.slice(0, 2).map(d => esc(d.name)).join(', ')} et ${pl(ds.length - 2, 'autre')}` : ds.map(d => esc(d.name)).join(', ').replace(/, ([^,]*)$/, ' et $1');
    const sansLi = [
      tenusP.length ? `<li>Tenu${tenusP.length > 1 ? 's' : ''} au cabinet, à saisir par toi : ${nomsP(tenusP)}</li>` : '',
      recusP.length ? `<li>Des pièces reçues, à classer : ${nomsP(recusP)} · <a href="#/pieces">Les classer</a></li>` : '',
      aRel.length ? `<li>${finEnCours ? 'Le mois n\'est pas fini' : 'Rien reçu'} : ${nomsP(aRel)}${finEnCours ? '' : ' · <a href="#/relances">Les relancer</a>'}</li>` : '',
    ].join('');
    const opts = m => mois.map(x => `<option value="${esc(x)}" ${m === x ? 'selected' : ''}>${esc(K.monthLabel(x))}</option>`).join('');

    view.innerHTML = `${ctxCabinet({ sansPortee: true })}
      <div class="page-head"><h1>Export des écritures</h1></div>
      <p class="muted small mb">Un seul fichier CSV, toutes les écritures de la période, avec le client et le mois devant chaque ligne —
      à importer dans ton logiciel au lieu de ressaisir. ${info('e.import')}</p>
      ${/* 10.10.0 (C-07) — ce regroupement lit les PAQUETS reçus. Un client hors SkanFact n'en
            envoie aucun : il n'y entrera jamais, et le taire ferait croire à un export complet. */''}
      ${''}

      <div class="panel"><h2>La période ${info('e.periode')}</h2>
        <div class="filters">
          <label class="inline small">Du <select id="e-from">${opts(ecrState.from)}</select></label>
          <label class="inline small">au <select id="e-to">${opts(ecrState.to)}</select></label>
          <button class="btn btn-ghost btn-sm" id="e-last" title="${esc(cap(K.monthLabel(dernier)))}">Le dernier mois fini</button>
          <button class="btn btn-ghost btn-sm" id="e-year">Toute l'année ${esc(ecrState.to.slice(0, 4))}</button>
        </div>
        <div class="stats mt">
          <div class="stat"><div class="lbl">Mois de livres</div><div class="val">${plan.packs.length}</div>
            <div class="sub">${plan.mois.length ? `sur ${pl(plan.mois.length, 'mois', 'mois')}` : 'aucun'}</div></div>
          <div class="stat"><div class="lbl">Clients dans le fichier</div><div class="val">${new Set(plan.packs.map(p => p.id)).size}</div>
            <div class="sub">${plan.sansPaquet.length ? `${pl(plan.sansPaquet.length, 'autre')} sans mouvement` : 'tous ont des écritures'}</div></div>
          <div class="stat"><div class="lbl">À valider</div><div class="val ${plan.provisoires.length ? 'due' : 'ok'}">${plan.provisoires.length}</div>
            <div class="sub">${plan.provisoires.length ? 'chiffres susceptibles de bouger' : 'tout est validé'}</div></div>
          <div class="stat"><div class="lbl">Période</div><div class="val" style="font-size:16px">${esc(periodeEcr().from !== ecrState.from ? `Toute l'année ${ecrState.annee}` : plan.mois.length ? (plan.mois.length > 1 ? K.monthLabel(plan.mois[0]) + ' → ' + K.monthLabel(plan.mois[plan.mois.length - 1]) : K.monthLabel(plan.mois[0])) : '—')}</div></div>
        </div>

        ${plan.provisoires.length ? `<div class="warn-box mt">${info('e.provisoire')} <strong>${pl(plan.provisoires.length, 'mois')} ${provPlus ? 'sont' : 'est'} à valider</strong> :
          ${esc(plan.provisoires.slice(0, 6).join(' · '))}${plan.provisoires.length > 6 ? ' …' : ''}.
          Des écritures y sont encore au brouillard : les chiffres peuvent encore changer. ${provPlus ? 'Ils sont quand même exportés' : 'Il est quand même exporté'}.</div>` : ''}
        ${sansP.length ? `<p class="small mt">${info('e.manquants')} <span class="${aRel.length && !finEnCours ? 'err-inline' : ''}">${pl(sansP.length, 'client')} n'${sansP.length > 1 ? 'ont' : 'a'} aucun mouvement sur cette période</span> :</p><ul class="small" style="margin:4px 0 0;padding-inline-start:22px">${sansLi}</ul><p class="small muted" id="e-ouverture">Une balance d'ouverture, s'il en a une sur la période, part quand même dans le fichier.</p>` : ''}
        ${aSaisir.length ? `<p class="small mt" id="e-fermes">${pl(aSaisir.length, 'dossier')} n'${aSaisir.length > 1 ? 'entrent' : 'entre'} pas dans ce fichier : ${nomsP(aSaisir)}. Tu ${aSaisir.length > 1 ? 'les saisis, et leur' : 'le saisis, et sa'} comptabilité s'exporte par qui ${aSaisir.length > 1 ? 'les' : 'le'} valide.</p>` : ''}
        ${plan.exempleExclu ? `<p class="small muted mt" id="e-exemple">Le dossier d'exemple n'entre pas dans ce fichier : il est fait pour ton logiciel, avec tes vrais clients.</p>` : (S.dossiers || []).some(d => d.demo && plan.packs.some(p => p.id === d.id)) ? `<p class="small muted mt" id="e-exemple">${(plan.sans || []).length ? 'Seul le dossier d\'exemple a des mois de livres sur cette période ; la balance d\'ouverture de tes clients part avec lui s\'ils en ont une' : 'Seul le dossier d\'exemple a des écritures'} : ce fichier sert à essayer l'import dans ton logiciel.</p>` : ''}

        <div class="modal-actions">
          <button class="btn btn-primary" id="e-go" ${plan.packs.length ? '' : 'disabled'}>Exporter les écritures…</button>
          <span class="muted small">${plan.packs.length ? 'Un seul fichier, prêt pour ton logiciel.' : 'Aucune écriture sur cette période.'}</span>
        </div>
      </div>

      ${plan.packs.length ? `<div class="panel"><h2>Ce qui sera lu</h2>
        <div class="scroll-x"><table class="list compact"><thead><tr><th class="nw">Mois</th><th>Client</th><th class="nw">Matricule</th><th>État</th></tr></thead>
        <tbody>${plan.packs.map(p => `<tr>
          <td class="nw">${esc(K.monthLabel(p.month))}</td><td>${esc(p.name)}</td>
          <td class="muted nw">${esc(p.matricule || '—')}</td>
          <td>${p.definitive ? '<span class="badge accepté">validé</span>' : '<span class="badge partielle">à valider</span>'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;

    $('#e-from').onchange = e => { ecrState.annee = ''; ecrState.from = e.target.value; if (ecrState.to < ecrState.from) ecrState.to = ecrState.from; render(); };
    $('#e-to').onchange = e => { ecrState.annee = ''; ecrState.to = e.target.value; if (ecrState.to < ecrState.from) ecrState.from = ecrState.to; render(); };
    $('#e-last').onclick = () => { ecrState.annee = ''; ecrState.from = ecrState.to = dernier; render(); };
    $('#e-year').onclick = () => {
      const an = ecrState.to.slice(0, 4);
      const dedans = mois.filter(m => m.slice(0, 4) === an);
      if (dedans.length) { ecrState.annee = an; ecrState.from = dedans[0]; ecrState.to = dedans[dedans.length - 1]; render(); }
    };
    $('#e-go').onclick = async () => {
      const b = $('#e-go'); b.disabled = true; b.textContent = 'Lecture des livres…';
      try {
        const r = await api.exportEcritures(periodeEcr());
        if (r) showEcrituresReport(r);
      } catch (e) { toast(plainError(e), 'error'); }
      b.disabled = false; b.textContent = 'Exporter les écritures…';
    };
  }

  function showEcrituresReport(r) {
    modal(
      `<h2>${pl(r.lignes, 'ligne')} d'écriture regroupée${r.lignes > 1 ? 's' : ''}</h2>
       <div class="kv mt">
         <div><span>Clients</span><span>${r.dossiers}</span></div>
         <div><span>Mois</span><span>${esc(K.monthListLabel(r.mois))}</span></div>
         <div><span>Fichier</span><span class="path">${esc(r.path)}</span></div>
       </div>
       ${r.illisibles && r.illisibles.length ? `<div class="warn-box mt"><strong>${pl(r.illisibles.length, 'livre')} n'${r.illisibles.length > 1 ? 'ont' : 'a'} pas pu être lu${r.illisibles.length > 1 ? 's' : ''}</strong> :
         <ul class="small" style="margin:6px 0 0;padding-inline-start:18px">${r.illisibles.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
         <div class="small mt">Le fichier a quand même été écrit avec le reste : mieux vaut 95 % avec le trou signalé qu'un export qui échoue.</div></div>` : ''}
       ${r.interdits && r.interdits.length ? `<p class="small mt">Sans ${esc(r.interdits.join(', '))} : ton rôle d'aujourd'hui n'y valide pas, et sa comptabilité s'exporte par qui la valide.</p>` : ''}
       ${r.vides && r.vides.length ? `<p class="small muted mt">${pl(r.vides.length, 'mois', 'mois')} sans aucune écriture (mois sans activité) : ${esc(r.vides.slice(0, 5).join(', '))}.</p>` : ''}
       <p class="muted small mt">Les colonnes sont celles du livre-journal de SkanFact (numéro, date, journal, pièce, compte, tiers, libellé,
       débit, crédit, lettrage, état), avec <strong>Client</strong>, <strong>Matricule</strong> et <strong>Mois</strong> ajoutées devant. Le fichier est dans tes téléchargements.</p>
       <div class="modal-actions"><span class="grow"></span><button class="btn btn-primary" id="ok">Fermer</button></div>`,
      (layer, close) => {
        $('#ok', layer).onclick = close;
      }
    );
  }

  // ---------- réglages ----------

  // Les trois onglets, et les panneaux qui vivent dans chacun. Mêmes noms que l'app entreprise :
  // un comptable qui ouvre le SkanFact d'un client doit retrouver le même rangement.
  //
  // Mesuré avant de découper (npm run e2e:parametres) : 0,74 écran pour le premier onglet, 1 pour le
  // deuxième, 0,6 pour le troisième. Le troisième reste léger — c'est le prix de la symétrie avec
  // l'autre application, et c'est pour ça que « Signaler un problème » a quitté Sécurité, où il
  // n'avait rien à faire, pour rejoindre « Aide et dépannage ».
  // ---------------------------------------------------------------- l'abonnement du cabinet
  //
  // Le serveur le déduit (pont-cabinet.js, `licenceStatus`) : l'état, ce qui est compté, et la pastille du haut.
  let licCab = null;

  async function chargerLicence() {
    try { licCab = await api.licenceStatus(); } catch (e) { licCab = { erreur: plainError(e) }; }
    majBandeauLicence();
  }

  // Le bandeau, à trois tons.
  function majBandeauLicence() {
    const el = $('#lic-banner');
    if (!el) return;
    const p = (licCab && licCab.pastille) || { show: false };
    // (1.152.0) La pastille de la barre du Cabinet, dessinée comme celle de l'abonnement (deux lignes, son ton).
    window.SkanAbonnementCabinet.peindre(el, p);
  }

  // Les droits d'un dossier (9.9.0). Le tableau se dessine à partir de l'état déjà chargé (`S`) :
  // pas d'appel, donc pas de panneau qui apparaît une seconde après le reste.
  function panneauDroits(dossier) {
    const liste = (S.collaborateurs || []).filter(c => c.actif);
    // (plateforme) 1.139.0 — seul au cabinet, il n'y a personne à qui confier le dossier (UX 3).
    if (liste.length < 2) return '';
    const droits = dossier.droits || {};
    const confies = liste.filter(c => droits[c.id]);
    // (1.216.0) Une section de la fiche du dossier (l'ancien « Suivi » y est fondu).
    return `<section class="panel fd-p" id="d-droits" aria-labelledby="fd-dr"><div class="fd-ph"><h2 id="fd-dr">Qui travaille sur ce dossier ${info('eq.droits')}</h2><span class="fd-ph-n">${confies.length ? `confié à ${pl(confies.length, 'personne')}` : 'confié à personne'}</span></div>
      <div class="scroll-x"><table class="fd-t"><thead><tr>
        <th>Collaborateur</th><th>Rôle général</th><th>Sur ce dossier</th></tr></thead>
      <tbody>${liste.map(c => `<tr>
        <td>${esc(c.nom)}${c.id === S.moi ? ' <span class="badge">toi</span>' : ''}</td>
        <td class="muted">${esc(K.LIBELLE_ROLE[c.role])}</td>
        <td><select class="dr-role" data-collab="${esc(c.id)}" aria-label="Droit ${esc(deQui(c.nom))} sur ce dossier">
          <option value="">— pas confié —</option>
          ${K.ROLES_COLLAB.map(r => `<option value="${r}" ${droits[c.id] === r ? 'selected' : ''}>${esc(K.LIBELLE_ROLE[r])}</option>`).join('')}
        </select></td></tr>`).join('')}</tbody></table></div>
      ${/* « Confié » et « autorisé » ne sont pas la même question, et les confondre ferait mentir
            le « À faire » de chacun. On le DIT plutôt que de le laisser deviner. */''}
      <p class="fd-sv-n">${confies.length
    ? `Ce dossier est confié à <b>${confies.map(c => esc(c.nom)).join(', ')}</b> : il apparaît dans ${confies.length > 1 ? 'leurs' : 'son'} « À faire ».`
    : 'Ce dossier n\'est confié à personne : seule la supervision y travaille.'}</p>
      ${/* 10.14.1 (U-11) — au repos, rien à enregistrer : le vert de la page est « Relancer ». Le
            bouton s'allume au premier choix changé (`data-enreg` + `sale`, comme les Réglages). */''}
      <div class="fd-pa"><span class="saved" id="dr-saved" hidden></span>
        <button type="button" class="btn btn-sm" id="dr-save" data-enreg>Enregistrer les droits</button></div></section>`;
  }

  // (1.390.399) La page se redessine quand les questions des clients arrivent : un rôle choisi juste avant revenait à
  // l'ancien, et « Enregistrer les droits » gardait l'ancien. Le choix pas encore enregistré se repose, tant qu'on y reste.
  let droitsChoisis = { dossier: '', roles: {} };
  window.addEventListener('hashchange', () => { droitsChoisis = { dossier: '', roles: {} }; });

  function brancherDroits(view, dossier) {
    const b = $('#dr-save', view);
    if (!b) return;
    if (droitsChoisis.dossier !== dossier.id) droitsChoisis = { dossier: dossier.id, roles: {} };
    $$('.dr-role', view).forEach(sel => {
      const choisi = droitsChoisis.roles[sel.dataset.collab];
      if (choisi !== undefined && choisi !== sel.value) { sel.value = choisi; sale(sel); }
      sel.addEventListener('change', () => { droitsChoisis.roles[sel.dataset.collab] = sel.value; sale(sel); });
    });
    b.onclick = async () => {
      const droits = {};
      $$('.dr-role', view).forEach(s => { if (s.value) droits[s.dataset.collab] = s.value; });
      try {
        S = await api.saveDroits(dossier.id, droits);
        droitsChoisis.roles = {};
        // La page se redessine (la phrase « confié à … » change) : le « ✓ enregistré » se pose sur
        // le panneau NEUF — posé avant, il partait avec l'ancien, et on ne le voyait jamais.
        render();
        flash($('#dr-saved'));
      } catch (e) { await infoDialog('Les droits n\'ont pas été enregistrés', plainError(e)); }
    };
  }

  // ---------------------------------------------------------------- la page Équipe (23/12/2026)
  //
  // Qui tient quel dossier : une colonne par personne, ses dossiers le plus pressé d'abord, et ce qui attend la validation de
  // l'associé. Un dossier se confie par « Confier à… » (le menu de Tous les dossiers) ou en le glissant sur une personne ; les
  // deux disent d'avance ce que cela change pour chacun. Les nombres sortent de la lecture du Tableau de bord (`lignesTb`).
  // La page montre des dossiers : jamais une note, un temps ni un classement par personne (Skander, 23/12/2026).
  const eqState = { confier: '', glisse: '', tout: new Set() };
  const EQ_MONTRE = 8;
  // Les écritures au brouillard de ses mois finis, et ces mois : ce qui attend une validation.
  const brouillardEq = x => [...x.mois.values()].reduce((n, c) => n + (c.brouillards || 0), 0);
  const moisBrouillardEq = x => [...x.mois.values()].filter(c => c.brouillards).map(c => c.mois).sort();
  const piecesEq = x => comptesBarre.piecesParDossier.get(x.d.id) || 0;
  const depuisEq = x => (x.retard.length ? x.retard.map(m => dueTb(x.d, m)).sort()[0] : '');
  // Le plus pressé : la date passée depuis le plus longtemps, puis le plus de mois en retard, puis le plus d'attente.
  const presseEq = (a, b) => (depuisEq(a) || '9999').localeCompare(depuisEq(b) || '9999') || b.retard.length - a.retard.length
    || (brouillardEq(b) + piecesEq(b)) - (brouillardEq(a) + piecesEq(a)) || a.d.name.localeCompare(b.d.name, 'fr');
  const suitEq = (L, id) => L.filter(x => (x.eq.suit || {}).id === id);
  const retardEq = l => l.reduce((n, x) => n + x.retard.length, 0);
  // Ce que confier `x` à `c` change : ce qu'elle suivra, ce que quitte la personne d'avant, et qui validera ses brouillards.
  function effetEq(L, x, c) {
    const anc = x.eq.suit, n = x.retard.length, br = brouillardEq(x);
    const deC = suitEq(L, c.id), deA = anc ? suitEq(L, anc.id) : [];
    const avant = quiValideDe(x.d), apres = quiValideDe({ ...x.d, droits: droitsConfies(x.d, c) });
    const change = n ? [retardEq(deC), retardEq(deC) + n, retardEq(deA), retardEq(deA) - n] : [deC.length, deC.length + 1, deA.length, deA.length - 1];
    const quoi = n ? ' mois en retard' : change[1] > 1 ? ' dossiers' : ' dossier';
    return { change, quoi, valide: br && avant && apres && avant.id !== apres.id ? `${pl(br, 'écriture')} au brouillard ${br > 1 ? 'attendront' : 'attendra'} ${prenomDe(apres)}` : '',
      phrase: `${prenomDe(c)} passe de ${change[0]} à ${change[1]}${quoi}${anc ? `, ${prenomDe(anc)} de ${change[2]} à ${change[3]}` : ''}` };
  }
  async function drawEquipe(view) {
    if (!prodState.lignes && !prodState.erreur) {
      pageEquipe(view, 'chargement');
      await lireProduction();
      if (!/^#\/equipe/.test(location.hash)) return;
    }
    pageEquipe(view, prodState.erreur ? 'refus' : '');
    typographie(view);
  }
  function pageEquipe(view, etat) {
    const L = etat ? [] : chezQui(TOUT_LE_CABINET, lignesTb), hors = navigator.onLine === false, auj = K.today();
    const gens = equipeRangee().filter(c => c.actif !== false);
    const parValideur = new Map();
    for (const x of L) { const v = quiValideDe(x.d); if (v) parValideur.set(v.id, [...(parValideur.get(v.id) || []), x]); }
    const mois = tousMoisTb(L).slice(-4), dernier = mois[mois.length - 1];
    const quitte = x => {
      const a = gens.find(c => c.id !== (x.eq.suit || {}).id), e = x.eq.suit && a && effetEq(L, x, a);
      return e ? `${prenomDe(x.eq.suit)} passe de ${e.change[2]} à ${e.change[3]}${x.retard.length ? ' mois en retard' : e.change[3] > 1 ? ' dossiers' : ' dossier'}. ` : '';
    };
    const confier = (x, texte) => `<span class="cd-cf-w"><button type="button" class="btn ${texte ? 'btn-sm' : 'ico'}" data-eq-confier="${esc(x.d.id)}" title="Confier à…" aria-label="Confier ${esc(x.d.name)} à…" aria-haspopup="menu" aria-expanded="${eqState.confier === x.d.id}"${hors ? ' disabled' : ''}>${texte || CD_IC.confier}</button>${eqState.confier === x.d.id ? popConfier([x.d], { de: c => { const e = effetEq(L, x, c); return [x.retard.length ? `${e.change[0]}${e.quoi}, ${e.change[1]} avec celui-ci` : '', e.valide].filter(Boolean).join(' · '); }, note: quitte(x) }) : ''}</span>`;
    const signe = (x, m) => {
      const c = x.mois.get(m), av = avantTb(c), e = c ? c.etape : 'hors';
      const mot = !c ? 'hors mission' : av ? DIT_AVANT : (SIGNE_TB[e] || [])[1] || '';
      return `<span class="prod-p prod-${av ? 'avant' : e}${x.retard.includes(m) ? ' tb-tard' : ''}" title="${esc(cap(moisLong(m)))} : ${esc(mot)}${x.retard.includes(m) ? ', en retard' : ''}" aria-hidden="true">${av ? '◦' : (SIGNE_TB[e] || ['–'])[0]}</span>`;
    };
    // Ce qui presse, en mots ; sinon, où en est son dernier mois fini.
    const sous = (x, court) => {
      const n = x.retard.length, p = piecesEq(x), b = court ? 0 : brouillardEq(x), c = dernier && x.mois.get(dernier);
      return [n ? `${pl(n, 'mois', 'mois')} en retard` : '', p ? `${pl(p, 'pièce')} à classer` : '', b ? `${pl(b, 'écriture')} au brouillard` : ''].filter(Boolean).join(' · ')
        || (c && c.etape !== 'hors' ? `${moisLong(dernier)} : ${avantTb(c) ? DIT_AVANT : (SIGNE_TB[c.etape] || [])[1]}` : 'aucun mois fini à suivre');
    };
    const ligne = (x, texte) => {
      const j = depuisEq(x) ? joursEntre(depuisEq(x), auj) : 0;
      return `<li class="eq-d" data-eq-d="${esc(x.d.id)}"${hors ? '' : ' draggable="true"'}><a class="eq-l" href="#/dossier/${encodeURIComponent(x.d.id)}" draggable="false">${marqueD(x.d)}<span class="eq-t"><b title="${esc(x.d.name)}">${esc(x.d.name)}</b><small>${esc(sous(x, texte))}</small></span>${texte ? '' : `<span class="eq-m">${mois.map(m => signe(x, m)).join('')}</span><span class="eq-j"${j ? ` title="La plus ancienne date limite passée : le ${esc(jourMois(depuisEq(x)))} (À VÉRIFIER\u2060)">${j} j` : '>'}</span>`}</a>${confier(x, texte)}</li>`;
    };
    const liste = (cle, l, texte) => {
      const tout = eqState.tout.has(cle), vus = tout ? l : l.slice(0, EQ_MONTRE);
      return `<ul class="eq-ds">${vus.map(x => ligne(x, texte)).join('')}</ul>${l.length > EQ_MONTRE ? `<button type="button" class="btn-lien eq-plus" data-eq-tout="${esc(cle)}">${tout ? 'N\'en montrer que huit' : `Voir ${l.length - EQ_MONTRE > 1 ? `les ${l.length - EQ_MONTRE} autres` : 'l\'autre'}`}</button>` : ''}`;
    };
    const nb = (n, mot, ton) => `<span class="eq-n${n && ton ? ' ' + ton : ''}"><b>${n}</b><small>${mot}</small></span>`;
    const colonne = c => {
      const l = suitEq(L, c.id).sort(presseEq), val = (parValideur.get(c.id) || []).reduce((n, x) => n + brouillardEq(x), 0);
      return `<section class="panel eq-col" data-eq-col="${esc(c.id)}" aria-label="${esc(c.nom)} : ${esc(pl(l.length, 'dossier'))}">
        <header class="eq-h"><span class="eq-qui">${persCd(c, 34)}<span class="eq-t"><b>${esc(c.nom)}${c.id === S.moi ? ' <span class="badge">toi</span>' : ''}</b><small>${esc(nomRoleCd(c.role))} · ${l.length ? pl(l.length, 'dossier') : 'aucun dossier'}</small></span></span>
          <span class="eq-ns">${nb(retardEq(l), 'mois en retard', 'alerte')}${nb(l.reduce((n, x) => n + piecesEq(x), 0), 'à classer')}${nb(val, 'à valider')}</span>
          <span class="eq-effet" aria-hidden="true"></span></header>
        ${l.length ? liste(c.id, l) : `<p class="eq-vide">${c.role === 'supervision' ? 'Voit tous les dossiers, n\'en suit aucun.' : 'Glisse un dossier ici, ou « Confier à… » sur sa ligne.'}</p>`}</section>`;
    };
    // Une personne partie du cabinet n'a plus de colonne : ses dossiers sont à confier.
    const ids = new Set(gens.map(c => c.id)), sans = L.filter(x => !ids.has((x.eq.suit || {}).id)).sort(presseEq);
    const attend = (parValideur.get(S.moi) || []).filter(brouillardEq).sort((a, b) => moisBrouillardEq(a)[0].localeCompare(moisBrouillardEq(b)[0]) || a.d.name.localeCompare(b.d.name, 'fr'));
    const nAttend = attend.reduce((n, x) => n + brouillardEq(x), 0), toutA = eqState.tout.has('attend');
    const aValider = x => {
      const ms = moisBrouillardEq(x), noms = ms.map(moisLong);
      return `<li class="eq-a"><span class="eq-t"><b title="${esc(x.d.name)}">${esc(x.d.name)}</b><small>${esc(noms.length > 2 ? `${noms.length} mois, depuis ${noms[0]}` : noms.join(' et '))} · ${esc(pl(brouillardEq(x), 'écriture'))}${x.eq.suit && x.eq.suit.id !== S.moi ? ` · suivi par ${esc(prenomDe(x.eq.suit))}` : ''}</small></span><a class="btn btn-sm" href="#/dossier/${encodeURIComponent(x.d.id)}/comptabilite/saisie/${ms[0]}/brouillard" aria-label="Réviser ${esc(x.d.name)}, ${esc(moisLong(ms[0]))}">Réviser</a></li>`;
    };
    const cote = `<div class="eq-cote">${sans.length ? `<section class="panel eq-bloc" id="eq-sans"><div class="a-bloc-t"><h2>À confier</h2><span class="small muted">${pl(sans.length, 'dossier')} que personne ne suit</span></div>${liste('sans', sans, 'Confier à…')}</section>` : ''}
      <section class="panel eq-bloc" id="eq-attend"><div class="a-bloc-t"><h2>Attend ta validation ${info('eq.valider')}</h2>${nAttend ? `<span class="small muted">${pl(nAttend, 'écriture')} au brouillard</span>` : ''}</div>${attend.length
        ? `<ul class="eq-ds">${(toutA ? attend : attend.slice(0, EQ_MONTRE)).map(aValider).join('')}</ul>${attend.length > EQ_MONTRE ? `<button type="button" class="btn-lien eq-plus" data-eq-tout="attend">${toutA ? 'N\'en montrer que huit' : `Voir ${attend.length - EQ_MONTRE > 1 ? `les ${attend.length - EQ_MONTRE} autres` : 'l\'autre'}`}</button>` : ''}`
        : '<p class="eq-vide">Aucune écriture d\'un mois fini n\'attend que tu la valides.</p>'}</section></div>`;
    const nR = retardEq(L);
    const corps = etat === 'chargement' ? '<div class="panel tb-hero-sq"><div class="tb-sq"><i></i><i></i><i></i></div></div>'
      : etat === 'refus' ? `<div class="panel"><div class="bandeau rouge" id="eq-refus">${icB('cadenas', 18, 2)}<span class="txt"><b>L'équipe ne s'est pas lue</b><span>${esc(prodState.erreur)}</span></span><button type="button" class="btn" id="eq-relire">Réessayer</button></div></div>`
        : !L.length ? `<div class="panel"><div class="tb-vide" id="eq-rien"><b>Aucun dossier à répartir</b><span>Ajoute un client dans Tous les dossiers : il se confie ensuite d'ici.</span><a class="btn btn-sm" href="#/dossiers">Tous les dossiers</a></div></div>`
          : `<div class="eq-g">${cote}<div class="eq-cols">${gens.map(colonne).join('')}</div></div>
            <div class="lf eq-leg"><div class="leg tb-leg">${['recu', 'saisi', 'revise', 'declare', 'fini', 'hors'].map(e => `<span><span class="prod-p prod-${e}">${SIGNE_TB[e][0]}</span>${SIGNE_TB[e][1]}</span>`).join('')}</div></div>`;
    view.innerHTML = `<div class="cab-page cd-page eq-page" id="page-eq">${ctxCabinet({ sansPortee: true, texte: L.length ? `${L.length > 1 ? 'les ' : ''}${pl(L.length, 'dossier')} du cabinet` : 'tout le cabinet' })}
      <div class="page-head a-tete"><div><h1>Équipe ${info('eq.page')}</h1><p class="a-phrase muted">${etat ? 'Qui tient quel dossier.' : `${pl(L.length, 'dossier')}, ${pl(gens.length, 'personne')} · ${nR ? `${pl(nR, 'mois échu', 'mois échus')} pas encore déclaré${nR > 1 ? 's' : ''}` : 'aucun mois échu en retard'}.`}</p></div>
        <div class="actions"><button type="button" class="btn btn-sm" id="eq-personnes">Les personnes et leurs rôles</button></div></div>
      ${inboxBanner()}${corps}</div>`;
    // ---------- les gestes ----------
    const redessiner = () => pageEquipe(view, etat);
    const versId = id => { const b = $(`[data-eq-confier="${CSS.escape(id)}"]`, $('#view')); if (b) b.focus({ preventScroll: true }); };
    $('#eq-personnes', view).onclick = () => versReglages('pan-equipe');
    const rl = $('#eq-relire', view); if (rl) rl.onclick = () => { prodState.lignes = null; prodState.erreur = ''; void drawEquipe(view); };
    $$('[data-eq-tout]', view).forEach(b => { b.onclick = () => { const k = b.dataset.eqTout; if (eqState.tout.has(k)) eqState.tout.delete(k); else eqState.tout.add(k); redessiner(); const n = $(`[data-eq-tout="${CSS.escape(k)}"]`, view); if (n) n.focus({ preventScroll: true }); }; });
    $$('[data-eq-confier]', view).forEach(b => { b.onclick = e => {
      e.stopPropagation();
      const id = b.dataset.eqConfier;
      eqState.confier = eqState.confier === id ? '' : id;
      redessiner();
      const m = $('.cd-cf', view);
      if (!m) { versId(id); return; }
      const r = m.getBoundingClientRect();
      if (r.bottom > innerHeight - 8) m.classList.add('haut');
      // Dans la première colonne, le menu sortait à gauche, sous la barre.
      const bord = $('#page-eq', view).getBoundingClientRect().left;
      if (r.left < bord) m.style.right = `${Math.round(r.left - bord)}px`;
      const p = $('.cd-cf-i:not([disabled])', m); if (p) p.focus({ preventScroll: true });
    }; });
    const donner = async (idC, id) => { const x = L.find(y => y.d.id === id); eqState.confier = ''; if (!x) return; await confierA(idC, [x.d]); versId(id); };
    $$('[data-cd-a]', view).forEach(b => { b.onclick = () => { void donner(b.dataset.cdA, eqState.confier); }; });
    // Glisser un dossier sur une personne : sa colonne dit ce que cela change, à la place de ses nombres, sans rien pousser.
    const page = $('#page-eq', view), ici = col => $$('.eq-col', page).forEach(k => { if (k !== col) k.classList.remove('eq-ici'); });
    const finir = () => { eqState.glisse = ''; page.classList.remove('eq-glisse'); ici(null); $$('.eq-parti', page).forEach(l => l.classList.remove('eq-parti')); };
    $$('.eq-d[draggable]', page).forEach(li => {
      li.ondragstart = e => { eqState.glisse = li.dataset.eqD; eqState.confier = ''; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', li.dataset.eqD); li.classList.add('eq-parti'); requestAnimationFrame(() => page.classList.add('eq-glisse')); };
      li.ondragend = finir;
    });
    page.ondragover = e => {
      const x = eqState.glisse && L.find(y => y.d.id === eqState.glisse), col = e.target.closest('.eq-col');
      const c = x && col && col.dataset.eqCol !== (x.eq.suit || {}).id ? collabDe(col.dataset.eqCol) : null;
      ici(c ? col : null);
      if (!c) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      if (col.classList.contains('eq-ici')) return;
      const f = effetEq(L, x, c);
      $('.eq-effet', col).innerHTML = `<b>Confier à ${esc(prenomDe(c))}</b><small>${esc(f.phrase)}${f.valide ? ` · ${esc(f.valide)}` : ''}</small>`;
      col.classList.add('eq-ici');
    };
    page.ondrop = e => { const col = e.target.closest('.eq-ici'), id = eqState.glisse; if (!col || !id) return; e.preventDefault(); finir(); void donner(col.dataset.eqCol, id); };
  }
  function fermerMenuEq() {
    if (!eqState.confier || !$('#page-eq')) return false;
    const id = eqState.confier;
    eqState.confier = '';
    pageEquipe($('#view'), '');
    const b = $(`[data-eq-confier="${CSS.escape(id)}"]`); if (b) b.focus({ preventScroll: true });
    return true;
  }

  // ---------------------------------------------------------------- l'équipe (9.9.0)
  //
  // Trois questions, dans cet ordre, parce que c'est l'ordre où elles se posent : qui travaille sur
  // CE poste, qui compose le cabinet, et qui a le droit de faire quoi. Tant que personne n'est
  // déclaré, le panneau ne montre qu'une phrase et un bouton — un cabinet d'une personne n'a rien
  // à régler, et lui poser une grille de droits vide serait lui vendre un problème qu'il n'a pas.
  let equipe = null;
  // Les dossiers en cours confiés à une personne : ceux que garde « Suivi par » dans Tous les dossiers.
  const dossiersConfiesA = id => dossiersActifs().filter(d => d.droits && d.droits[id]).length;
  async function dessinerEquipe(view, dejaLu) {
    if (!dejaLu) {
      try { equipe = await api.collaborateurs(); } catch { equipe = null; }
      // La page a pu changer pendant l'attente : on redemande l'élément APRÈS (règle 7.6.0).
      return dessinerEquipe(document, true);
    }
    const box = $('#eq-panel', view);
    if (!box) return;
    if (!equipe) { box.innerHTML = '<p class="muted small">Chargement…</p>'; return; }
    const liste = (equipe.liste || []).filter(c => c.actif);
    const g = equipe.gestion || { ok: false };
    const moi = liste.find(c => c.id === equipe.moi) || null;
    // (1.333.0) Le nom du cabinet ne se change que par un associé (le serveur le refuse aux autres) : le champ se ferme AVANT
    // qu'on y tape — Rim (Saisie) tapait le nouveau nom et n'apprenait qu'à « Enregistrer » que ce n'était pas permis
    // (la règle de l'entreprise depuis la 1.327.0). La phrase sous le champ le dit en permanence : rien ne pousse la page.
    const champNom = $('#c-name');
    if (champNom && moi && moi.role !== 'supervision') { champNom.disabled = true; champNom.title = 'Seule la supervision du cabinet change son nom.'; }
    box.innerHTML = `
      ${moi ? `<div class="ok-box mb" id="eq-moi"><span class="eq-phrase">Tu es connecté sous le nom de <b>${esc(moi.nom)}</b> — ${esc(K.LIBELLE_ROLE[moi.role])}.
          Chacun entre avec son propre compte : chaque écriture validée porte le nom de qui l'a validée.</span></div>` : ''}

      ${liste.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
          <th>Nom</th><th>Rôle</th>${estAssocie() ? '<th class="nw">Dossiers confiés</th>' : ''}<th>Adresse</th><th></th></tr></thead>
        <tbody>${liste.map(c => `<tr${c.id === equipe.moi ? ' class="eq-moi"' : ''}>
          <td>${esc(c.nom)}${c.id === equipe.moi ? ' <span class="badge">toi</span>' : ''}</td>
          <td>${esc(K.LIBELLE_ROLE[c.role])}${c.paie && c.role !== 'supervision' ? ' <span class="badge" data-eq-paie>+ la paie</span>' : ''} <span class="muted small">— ${esc(K.DETAIL_ROLE[c.role])}${c.role === 'supervision' || c.paie ? '' : ' Ne voit pas la paie.'}</span></td>
          ${/* (revue du 23/12) « Qui tient quel dossier » ouvrait un tableau sans un dossier : le compte, et la liste d'un clic. */''}
          ${estAssocie() ? (n => `<td class="nw">${n ? `<button type="button" class="btn-lien" data-eq-dossiers="${esc(c.id)}" title="Voir ses dossiers">${pl(n, 'dossier')}</button>` : '<span class="muted">aucun</span>'}</td>`)(dossiersConfiesA(c.id)) : ''}
          <td class="muted eq-adresse">${esc(c.poste || '—')}</td>
          ${g.ok && c.id !== equipe.moi ? RowMenu.cellule('EQ:' + c.id) : '<td class="row-actions"></td>'}</tr>`).join('')}</tbody></table></div>` : ''}
      ${(equipe.invitations || []).length ? `<p class="small mt"><b>Invitations qui attendent :</b></p><div class="scroll-x"><table class="list compact" id="eq-invitations"><tbody>${equipe.invitations.map(i => `<tr>
          <td>${esc(i.email)}</td><td>${esc(K.LIBELLE_ROLE[i.role])}${i.paie ? ' <span class="badge" data-eq-paie>+ la paie</span>' : ''}</td><td class="muted small">jusqu'au ${esc(fmtJour(KC.jourDeLInstant(Date.parse(i.expire))))}${i.courriel === 'refuse' || i.courriel === 'sans_reponse' ? `<br><b>${i.courriel === 'refuse' ? 'e-mail refusé' : 'e-mail sans réponse du relais'}</b> : annule l'invitation et invite de nouveau (un nouveau lien)` : ''}</td>
          <td class="row-actions">${g.ok ? `<button type="button" class="btn btn-sm" data-inv="${esc(i.id)}">Annuler l'invitation</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}

      ${/* Un bouton éteint DIT pourquoi, et par la même fonction que celle qui refusera (9.4.5) :
            `peutGererCollaborateurs` est appelée côté processus principal au moment du geste, et
            son verdict voyage jusqu'ici. Deux contrôles recopiés finiraient par diverger, et
            l'écran proposerait un geste que l'enregistrement refuse. */''}
      ${g.ok ? '' : `<p class="muted small mt">${esc(g.motif || '')} ${esc(g.geste || '')}</p>`}
      <div class="modal-actions">
        <button class="btn" id="eq-add" ${g.ok ? '' : 'disabled'}>Inviter un collaborateur…</button>
      </div>
      ${/* 1.390.1 : un associé demande un code à chaque comptable (0219, 0245). La case se ferme pour les autres, avec la
            même phrase que le refus du serveur ; rien ne pousse le panneau quand elle change. */''}
      <label class="check mt" id="eq-code-l"><input type="checkbox" id="eq-code"${equipe.codeExige ? ' checked' : ''}${g.ok ? '' : ' disabled'}>
        <span>Demander un code de connexion à chaque comptable du cabinet ${info('eq.code')}</span></label>
      ${(equipe.trace || []).length ? `<p class="small mt"><b>Ce qui a changé dans l'équipe</b> <span class="muted">— les derniers gestes, du plus récent au plus ancien</span></p>
        <div class="scroll-x"><table class="list compact" id="eq-trace"><tbody>${equipe.trace.map(x => `<tr>
          <td class="nw muted small">${esc(fmtJour(KC.jourDeLInstant(Date.parse(x.instant))))}</td><td>${esc(x.phrase)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <p class="muted small">Chacun entre avec <strong>son propre compte</strong> et son code : les rôles disent
      <strong>qui</strong> a validé une écriture, et évitent qu'elle le soit par quelqu'un dont ce n'est pas le travail. La supervision
      voit tous les dossiers ; la saisie et la validation, ceux que la supervision leur confie, sur la fiche du dossier : <strong>Confier à…</strong>, dans « L'équipe ».</p>`;

    $$('[data-eq-dossiers]', box).forEach(b => { b.onclick = () => { Object.assign(dosState, { vue: 'tous', suivi: b.dataset.eqDossiers, q: '', page: 1 }); vers('#/dossiers'); }; });
    const add = $('#eq-add', box);
    if (add) add.onclick = () => formCollaborateur(null);
    const caseCode = $('#eq-code', box);
    if (caseCode) caseCode.onchange = async () => {
      const voulu = caseCode.checked;
      caseCode.disabled = true;
      try {
        await api.exigerCode(voulu);
        equipe = await api.collaborateurs();
        dessinerEquipe(document, true);
        toast(voulu ? 'Chaque comptable du cabinet tapera un code à la connexion.' : 'Le code de connexion n\'est plus demandé aux comptables du cabinet.');
      } catch (e) { caseCode.checked = !voulu; caseCode.disabled = false; toast(plainError(e), 'error'); }
    };
    $$('[data-inv]', box).forEach(b => { b.onclick = async () => {
      try { await api.annulerInvitation(b.dataset.inv); equipe = await api.collaborateurs(); dessinerEquipe(document, true); toast('Invitation annulée.'); }
      catch (e) { toast(plainError(e), 'error'); }
    }; });
    RowMenu.brancherMenus(box, id => {
      const c = liste.find(x => x.id === String(id).slice(3));
      if (!c) return [];
      return [
        { icon: 'modifier', label: 'Changer son rôle', detail: 'Et lui donner ou lui retirer la paie. Son nom est celui de son compte.', run: () => formCollaborateur(c) },
        { sep: true },
        { icon: 'supprimer', label: 'Retirer du cabinet', danger: true,
          detail: 'Son nom reste sur les écritures validées sous son nom : une piste d\'audit ne s\'efface pas.',
          run: () => retirerCollaborateur(c) }
      ];
    });
  }

  // La plateforme (brique 46) : une personne rejoint le cabinet par une INVITATION, à son adresse, avec
  // son rôle ; le lien se transmet à la personne, qui l'ouvre et se connecte avec cette adresse (ou crée
  // son compte avec elle). Son nom est celui de son compte : pour quelqu'un qui est déjà là, seul le rôle
  // se change.
  function formCollaborateur(c) {
    const role = c ? c.role : 'saisie';
    // (1.390.383) Le rôle est recopié sur chaque dossier confié : il y suit (0280), et la fenêtre le dit avant.
    const confies = c ? ((S && S.dossiers) || []).filter(d => d.droits && d.droits[c.id]).length : 0;
    modal(`<h2>${c ? 'Le rôle ' + esc(deFr(c.nom)) : 'Inviter un collaborateur'}</h2>
      ${c ? '' : `<label class="field obligatoire">${lbl('Son adresse e-mail', 'eq.email')}
        <input type="email" id="eq-email" autocomplete="off"></label>`}
      <label class="field">${lbl('Rôle', 'eq.role')}<select id="eq-role">
        ${K.ROLES_COLLAB.map(r => `<option value="${r}" ${role === r ? 'selected' : ''}>${esc(K.LIBELLE_ROLE[r])}</option>`).join('')}
      </select></label>
      <p class="muted small" id="eq-detail"></p>
      ${/* (1.390.385, N3) La paie s'ajoute au rôle, par personne, décochée au départ : elle montre le salaire de chacun. La
            supervision la voit toujours : la case se coche et se ferme, sans bouger. */''}<label class="check" id="eq-paie-l"><input type="checkbox" id="eq-paie"><span>Fait aussi la paie ${info('eq.paie')}</span></label>
      <p class="muted small" id="eq-paie-dit"></p>
      ${/* (1.390.130, revue du 30/11, C9) Les rôles se nomment comme dans la liste au-dessus : « associé » et « collaborateur »
            n'y figuraient pas. */''}<p class="muted small">La supervision voit tous les dossiers ; la saisie et la validation, ceux qu'on leur confie dans la fiche du dossier (« Confier à… »).</p>
      ${confies ? `<p class="small" id="eq-suit">Le nouveau rôle vaut tout de suite, ${confies > 1 ? `sur ses ${confies} dossiers confiés aussi` : 'sur son dossier confié aussi'}.</p>` : ''}
      <div class="modal-actions"><button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="eq-ok">${c ? 'Enregistrer' : 'Inviter'}</button></div>`,
    (couche, close) => {
      const r = $('#eq-role', couche), d = $('#eq-detail', couche), pa = $('#eq-paie', couche);
      let paie = !!(c && c.paie);
      const dire = () => {
        const sup = r.value === 'supervision';
        d.textContent = K.DETAIL_ROLE[r.value] || '';
        pa.checked = sup || paie; pa.disabled = sup;
        $('#eq-paie-dit', couche).textContent = sup ? 'La supervision voit la paie de tous les dossiers, sauf ceux où un rôle plus étroit lui est posé.' : 'Les salaires s\'ouvrent sur les dossiers confiés, quand le client a confié sa paie au cabinet.';
      };
      pa.onchange = () => { paie = pa.checked; };
      r.onchange = dire; dire();
      $('#eq-ok', couche).onclick = async () => {
        if (c) {
          const role2 = r.value !== c.role ? r.value : undefined, paie2 = paie !== !!c.paie ? paie : undefined;
          if (role2 === undefined && paie2 === undefined) { close(); return; }
          try {
            S = await api.saveCollaborateur({ id: c.id, role: role2, paie: paie2 });
            equipe = await api.collaborateurs();
            close(); dessinerEquipe(document, true);
            toast([role2 === undefined ? '' : confies ? `Rôle enregistré, au cabinet et sur ${confies > 1 ? `ses ${confies} dossiers confiés` : 'son dossier confié'}.` : 'Rôle enregistré.',
              paie2 === undefined ? '' : paie2 ? `${c.nom} fait aussi la paie${confies ? '' : ', dès qu\'un dossier lui est confié'}.` : `${c.nom} ne voit plus la paie.`].filter(Boolean).join(' '));
          } catch (e) { toast(plainError(e), 'error'); }
          return;
        }
        const email = $('#eq-email', couche).value.trim();
        // (1.390.27, issue 6 CAB-20) Une adresse mal écrite dit ce qui cloche : la même phrase pour un champ vide et
        // pour « pas-une-adresse » laissait chercher ce qu'on avait oublié.
        if (!email) return refus($('#eq-email', couche), 'Écris son adresse e-mail : c\'est avec elle que la personne rejoindra le cabinet.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return refus($('#eq-email', couche), /@/.test(email)
          ? `« ${email} » n'est pas une adresse complète : il manque la fin, par exemple « @gmail.com ».`
          : `« ${email} » n'est pas une adresse e-mail : il y manque le « @ », par exemple « nom@cabinet.tn ».`);
        try {
          const inv = await api.inviterCollaborateur({ email, role: r.value, paie: paie && r.value !== 'supervision' });
          equipe = await api.collaborateurs();
          close(); dessinerEquipe(document, true);
          // (plateforme, 0119) Avec un relais d'e-mails, l'invitation est déjà partie : le lien reste ici en secours.
          // (issue 18, ENT2-10) La même fenêtre que celle de l'entreprise : le geste principal est de copier le lien, et il
          // part aussi par WhatsApp ou par la messagerie, le message déjà écrit ; « Fermer » n'est qu'une sortie.
          const nomCab = (S.cabinet && S.cabinet.name) || 'le cabinet';
          const jusquau = fmtJour(KC.jourDeLInstant(Date.parse(inv.expire)));
          const texte = `Bonjour,\n\nJe t'invite à rejoindre ${nomCab} sur SkanFact. Ouvre ce lien, puis connecte-toi avec cette adresse (${email}) — ou crée ton compte avec elle :\n\n${inv.lien}\n\nLe lien vaut jusqu'au ${jusquau}, une seule fois.`;
          const objet = `Invitation à rejoindre ${nomCab} sur SkanFact`;
          modal(`<h2>${inv.courriel ? 'L\'invitation est partie' : 'L\'invitation est prête'}</h2>
            <p>${inv.courriel ? `Un e-mail est parti à <b>${esc(email)}</b> avec le lien.` : `Envoie ce lien à <b>${esc(email)}</b>.`} Il l'ouvre, se connecte avec cette adresse — ou crée son compte
            avec elle — et rejoint ${esc(nomCab)}. Le lien vaut jusqu'au <b>${esc(jusquau)}</b>, une seule fois.${inv.courriel ? ' Le voici aussi, s\'il ne trouve pas l\'e-mail :' : ''}</p>
            <div style="display:flex;gap:8px;margin:14px 0 10px"><input type="text" id="eq-lien" readonly value="${esc(inv.lien)}" aria-label="Le lien d'invitation" style="flex:1 1 auto;min-width:0"><button class="btn btn-primary" id="eq-copier">Copier le lien</button></div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
              <a class="btn" id="eq-whatsapp" href="https://wa.me/?text=${encodeURIComponent(texte)}" target="_blank" rel="noopener" style="text-decoration:none">Envoyer par WhatsApp</a>
              <a class="btn" id="eq-mail" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(texte)}" style="text-decoration:none">Envoyer par e-mail</a>
            </div>
            <div class="modal-actions"><button class="btn" data-close>Fermer</button></div>`,
          (c2) => {
            $('#eq-copier', c2).onclick = async () => {
              try { await navigator.clipboard.writeText(inv.lien); toast('Lien copié.'); }
              catch { $('#eq-lien', c2).select(); toast('Sélectionné : copie-le avec Ctrl C.'); }
            };
          });
        } catch (e) { refus($('#eq-email', couche), plainError(e)); }
      };
    });
  }

  async function retirerCollaborateur(c) {
    const ok = await confirmDialog(`Retirer ${c.nom} ?`,
      // (1.390.28, issue 6 CAB-19) Le neutre : « qu'il a validées », « Il n'ouvrira plus » se lisaient pour Rim comme pour Karim.
      '<p>Son nom <strong>reste</strong> sur les écritures saisies ou validées sous son nom, brouillards compris (1.390.121) : une piste d\'audit ne s\'efface pas, '
      + `et c'est elle que lit un contrôle.</p><p>${esc(c.nom)} n'ouvrira plus le cabinet ni les dossiers qui lui étaient confiés ; `
      + 'son compte, lui, reste le sien.</p>'
      // (1.390.110, revue du 30/11, CAB2-7) Ce qui est en cours chez cette personne, dit avant le geste : les dossiers qu'elle
      // suit reviennent au cabinet, une pièce qu'elle tape ne s'enregistrera pas (son écran la lui montre), ses brouillards restent.
      + (() => {
        const suivis = (S.dossiers || []).filter(d => !d.archived && (equipeDe(d).suit || {}).id === c.id);
        return `<p>${suivis.length ? `${esc(pl(suivis.length, 'dossier qu\'elle ou il suit', 'dossiers qu\'elle ou il suit'))} (${esc(suivis.slice(0, 3).map(d => d.name).join(', '))}${suivis.length > 3 ? '…' : ''}) ${suivis.length > 1 ? 'reviennent' : 'revient'} au cabinet. ` : ''}`
          + 'Une pièce qu\'elle ou il tape en ce moment ne s\'enregistrera pas : son écran la lui montre, pour la transmettre. Ses écritures au brouillard restent dans le livre de chaque dossier.</p>';
      })(), 'Retirer', true);
    if (!ok) return;
    try {
      S = await api.retirerCollaborateur(c.id);
      equipe = await api.collaborateurs();
      dessinerEquipe(document, true);
      toast(`${c.nom} ne fait plus partie du cabinet.`);
    } catch (e) { await infoDialog('Ce collaborateur reste en place', plainError(e)); }
  }

  async function dessinerLicence(view) {
    // (plateforme, abonnement du cabinet) Le panneau dit l'abonnement que le serveur déduit, et la pastille du haut avec.
    const boite = $('#lic-panel', view);
    if (boite) await api.dessinerAbonnementCabinet(boite);
    await chargerLicence();
  }

  // ---------------------------------------------------------------- Réglages → Comptabilité (9.3.0)
  //
  // Les touches de la grille et les guides d'écritures. Aucun n'a
  // de valeur imposée — c'est toute la raison d'être de cet onglet. Les touches surtout : elles se
  // reprennent de l'ancien logiciel du comptable, elles ne s'inventent pas.

  const SENS = [['debit', 'Débit'], ['credit', 'Crédit']];

  function brancherReglagesCompta(view) {
    // La capture : on APPUIE sur la touche, elle s'inscrit. Tab est une touche comme une autre ici
    // (c'est le raccourci « solder »), donc on l'intercepte aussi — sans quoi elle sortirait du
    // champ au lieu de s'y écrire. Échap rend la main sans rien changer : il faut toujours pouvoir
    // sortir d'un champ qui avale le clavier.
    $$('[data-touche]', view).forEach(inp => {
      const vue = $(`[data-vue="${inp.dataset.touche}"]`, view);
      // La touche vit dans `data-code` ; le champ reste VIDE — il n'est que la zone où l'on appuie.
      const poser = v => { inp.dataset.code = v; if (vue) vue.innerHTML = kbd(v); sale(inp); };
      inp.onkeydown = ev => {
        if (ev.key === 'Escape') { inp.blur(); return; }
        // Un modificateur seul n'est pas un raccourci : on attend la touche qui l'accompagne.
        if (['Control', 'Alt', 'Shift', 'Meta'].includes(ev.key)) { ev.preventDefault(); return; }
        ev.preventDefault();
        // (1.333.0) Une touche ne fait qu'un geste : déjà prise par un autre, elle est refusée tout de suite, en nommant ce
        // geste — enregistrée, la grille n'aurait fait que l'un des deux, sans un mot.
        const t = toucheDe(ev);
        const autre = $$('[data-touche]', view).find(x => x !== inp && String(x.dataset.code || '').toLowerCase() === t.toLowerCase());
        if (autre) { refus(inp, `${nomTouche(t)} sert déjà à « ${K.GESTES_DE_SAISIE[autre.dataset.touche] || autre.dataset.touche} » : choisis une autre touche, ou change d'abord celle-là.`); return; }
        poser(t);
      };
      inp.onfocus = () => { inp.placeholder = 'Appuie sur la touche…'; };
      inp.onblur = () => { inp.placeholder = 'Changer…'; };
    });
    $$('[data-touche-reset]', view).forEach(b => {
      b.onclick = () => {
        const k = b.dataset.toucheReset, d = K.DEFAULT_SAISIE.touches[k];
        const inp = $(`[data-touche="${k}"]`, view), vue = $(`[data-vue="${k}"]`, view);
        if (inp) inp.dataset.code = d;
        if (vue) vue.innerHTML = kbd(d);
        sale(b);
      };
    });
    const sr = $('#sr-save', view);
    if (sr) {
      sr.onclick = async () => {
        const touches = {};
        $$('[data-touche]', view).forEach(i => { touches[i.dataset.touche] = String(i.dataset.code || '').trim() || K.DEFAULT_SAISIE.touches[i.dataset.touche]; });
        // « Remettre d'origine » peut reposer une touche qu'un autre geste a prise entre-temps : le refus se dit ici aussi.
        const double = K.toucheEnDouble(touches);
        if (double) return refus(`[data-touche="${double.geste}"]`, `${nomTouche(double.touche)} sert à la fois à « ${K.GESTES_DE_SAISIE[double.deja]} » et à « ${K.GESTES_DE_SAISIE[double.geste]} » : une touche ne fait qu'un geste. Change l'une des deux.`);
        try {
          S = await api.saveCabinet({
            name: (S.cabinet || {}).name || '', email: (S.cabinet || {}).email || '', phone: (S.cabinet || {}).phone || '',
            settings: {
              saisie: {
                journalParDefaut: $('#sr-journal', view).value.trim().toUpperCase(),
                dateComplete: $('#sr-datec', view).checked,
                validerParLot: $('#sr-lot', view).checked,
                touches,
                // « Tes premiers pas » se cochent sur un GESTE (10.12.0) : `migrate` remplit ces
                // réglages d'office, leur présence ne prouve rien. L'enregistrement, si.
                regleLe: new Date().toISOString()
              }
            }
          });
          flash($('#sr-saved', view));
          // L'avertissement d'une touche en double se change sur place (sans pousser le bouton qu'on vient de cliquer) :
          // resté tel quel, il disait « F2 sert à deux gestes » sous « ✓ enregistré ».
          const dbl = $('#sr-touche-double', view);
          if (dbl) { dbl.className = 'ok-box mt'; dbl.textContent = 'Corrigé : chaque touche ne fait plus qu\'un geste dans la grille.'; }
        } catch (e) { toast(plainError(e), 'error'); }
      };
    }
    const ng = $('#sr-guide-new', view);
    if (ng) ng.onclick = () => guideForm(null);
    dessinerGuides(view);

    // F-9.6.0-12 (livré en 10.0.0) — les régimes et ce que chacun dépose. La table part VIDE : tant
    // qu'elle l'est, le calendrier ne change pas d'un pixel. C'est le cabinet qui écrit SES règles.
    const ra = $('#sr-reg-add', view);
    if (ra) ra.onclick = () => { regBrouillon = lireRegimes(view).concat([{ id: '', label: '', tva: '', cnss: true, annuelles: [] }]); dessinerRegimes(view); };
    const rb = $('#sr-reg-base', view);
    if (rb) rb.onclick = () => {
      regBrouillon = K.REGIMES.map(r => ({ id: r.id, label: r.label, tva: '', cnss: true, annuelles: [] }));
      dessinerRegimes(view);
      toast('Les trois régimes sont posés, sans aucune règle : à toi de dire ce que chacun dépose.');
    };
    const rs2 = $('#sr-reg-save', view);
    if (rs2) rs2.onclick = async () => {
      const lignes = $$('#sr-regimes tr[data-rg]', view), lus = lireRegimes(view);
      const garde = ' Rien n\'est enregistré, ta saisie reste là.';
      for (let i = 0; i < lus.length; i++) {
        const r = lus[i], tr = lignes[i];
        r.annuelles = r.annuelles.filter(a => a.label || a.jour || a.mois); // une rangée vide n'est pas une saisie
        if (!r.label && (r.id || r.annuelles.length || r.tva || !r.cnss)) return refus($('[data-k=label]', tr), 'Ce régime n\'a pas de nom : écris-le (par exemple « Régime forfaitaire »).' + garde);
        for (const x of $$('[data-an]', tr)) {
          const nom = $('[data-k=an-nom]', x), jo = $('[data-k=an-jour]', x), mo = $('[data-k=an-mois]', x);
          const n = nom.value.trim(), j = Number(jo.value) || 0, m = Number(mo.value) || 0;
          if (!n && !j && !m) continue;
          if (!n) return refus(nom, 'Cette échéance n\'a pas de nom (par exemple « Déclaration annuelle »).' + garde);
          if (!j) return refus(jo, `Choisis le jour de « ${n} ».` + garde);
          if (!m) return refus(mo, `Choisis le mois de « ${n} ».` + garde);
          if (j > JOURS_DU_MOIS[m - 1]) return refus(jo, `Le ${j} ${K.MONTHS_FR[m - 1]} n'existe pas : choisis un autre jour pour « ${n} ».` + garde);
        }
      }
      const noms = lus.map(r => r.label && K.sansAccents(r.label));
      const k2 = noms.findIndex((n, k) => n && noms.indexOf(n) !== k);
      if (k2 >= 0) return refus($('[data-k=label]', lignes[k2]), `Deux régimes s'appellent « ${lus[k2].label} » : donne-leur deux noms.` + garde);
      const pris = new Set(lus.map(r => r.id).filter(Boolean));
      const table = lus.filter(r => r.label).map(r => {
        const ids = new Set(r.annuelles.map(a => a.id).filter(Boolean)); let n = 1;
        return { id: r.id || idDeRegime(r.label, pris), label: r.label, tva: r.tva, cnss: r.cnss,
          annuelles: r.annuelles.map(a => { if (a.id) return a; while (ids.has('a' + n)) n++; ids.add('a' + n); return { ...a, id: 'a' + n }; }) };
      });
      try {
        S = await api.saveCabinet({ settings: { regimes: table } });
        regBrouillon = null; dessinerRegimes(view); flash($('#sr-reg-saved', view));
      } catch (e) { toast(plainError(e), 'error'); }
    };
    dessinerRegimes(view);

    // 9.10.0 — les cycles de révision et le questionnaire de fin d'exercice. Les deux se saisissent
    // et s'enregistrent ENSEMBLE : ce sont les deux moitiés d'une même chose, la méthode du cabinet.
    const ca = $('#sr-cycles-add', view);
    // (1.348.0) Ce qu'on ajoute reçoit le curseur : la frappe partait sur la page (« N » ouvrait « Créer », un « é »
    // choisissait « Écriture », et la question finissait dans la pièce d'une écriture).
    const curseurDans = sel => { const x = $$(sel, view).pop(); if (x) { x.focus(); x.scrollIntoView({ block: 'nearest' }); } };
    if (ca) ca.onclick = () => { cyclesBrouillon = lireCycles(view).concat([{ id: '', label: '', prefixes: [] }]); dessinerCycles(view); const tr = $$('#sr-cycles tr[data-cy]', view).pop(); const ch = tr ? $$('input', tr) : []; if (ch[1] || ch[0]) (ch[1] || ch[0]).focus(); };
    const cr = $('#sr-cycles-reset', view);
    if (cr) cr.onclick = async () => {
      if (!await confirmDialog('Reprendre les sept cycles proposés ?',
        '<p>Tes cycles à toi seront remplacés par ceux que SkanFact propose. Tu pourras les remodifier ensuite.</p>', 'Reprendre', false)) return;
      cyclesBrouillon = KC.CYCLES_REVISION.map(c => ({ ...c, prefixes: c.prefixes.slice() }));
      dessinerCycles(view);
    };
    const qa = $('#sr-quest-add', view);
    if (qa) qa.onclick = () => { questBrouillon = lireQuestionnaire(view).concat(['']); dessinerQuestionnaire(view); curseurDans('#sr-quest input[data-q]'); };
    const qs = $('#sr-quest-save', view);
    if (qs) qs.onclick = async () => {
      // Une table de cycles À MOITIÉ remplie est pire que pas de table : le compte tombe alors dans
      // un cycle qui n'a pas de nom, et la feuille maîtresse s'appelle « ».
      const cycles = lireCycles(view).filter(c => c.id || c.label || c.prefixes.length);
      const boiteux = cycles.filter(c => !c.id || !c.label || !c.prefixes.length);
      if (boiteux.length) return toast('Chaque cycle a besoin d\'un identifiant, d\'un nom et d\'au moins un préfixe de compte.', 'error');
      try {
        S = await api.saveQuestionnaire({ cycles, modeles: lireQuestionnaire(view).filter(Boolean) });
        cyclesBrouillon = null; questBrouillon = null;
        dessinerCycles(view); dessinerQuestionnaire(view);
        flash($('#sr-quest-saved', view));
      } catch (e) { toast(plainError(e), 'error'); }
    };
    dessinerCycles(view); dessinerQuestionnaire(view);

    // 10.0.0 — le modèle de liasse, qui se modifie désormais dans sa fenêtre (U-19).
    const lo = $('#sr-liasse-ouvrir', view);
    if (lo) lo.onclick = () => modeleLiasseForm(() => { const r = $('#sr-liasse-resume', view); if (r) r.innerHTML = resumeLiasse(); });
  }

  // Le modèle en UNE phrase : ce qui sert (le proposé ou le tien) et combien de rubriques par état.
  const resumeLiasse = () => {
    const propre = (S.liasse || []).length > 0;
    const table = propre ? S.liasse : KC.MODELE_LIASSE;
    const par = KC.LIASSE_ETATS.map(e => `${e.label} : ${table.filter(r => r.etat === e.id).length}`).join(' · ');
    return `<p class="small"><b>${propre ? 'Ton modèle' : 'Le modèle proposé par SkanFact'}</b> — ${esc(pl(table.length, 'rubrique'))} (${esc(par)}).</p>`;
  };

  // U-19 — la fenêtre du modèle. Même mécanique qu'avant : vide = celui que le moteur PROPOSE, et
  // dès qu'on en écrit un, il le remplace entièrement — jamais un mélange des deux, qui donnerait
  // un rattachement de compte que personne n'a décidé. Elle s'ouvre des Réglages ET de la liasse
  // d'un dossier : on ajuste le modèle là où l'on voit ce qu'il produit.
  function modeleLiasseForm(apres) {
    liasseBrouillon = null;
    // Le garde-fou de saisie en ses trois morceaux (6.8.1) : déclaré AVANT la fenêtre — `modal()`
    // appelle son montage tout de suite, et une variable lue avant sa ligne est une zone morte —,
    // armé au montage, passé à `modal()`.
    let change = () => false;
    modal(`<h2>Le modèle de liasse ${info('li.modele')}</h2>
      <p class="small">Le compte va dans la rubrique dont le préfixe est le plus <strong>long</strong>, parmi celles du bon
      sens de solde — le 44 débiteur est une créance sur l'État, le même 44 créditeur est une dette envers lui.
      <em>À VÉRIFIER\u2060 : la présentation exacte n'est validée par personne ici.</em></p>
      <div id="sr-liasse"></div>
      <div class="sous-table"><button class="btn btn-sm" id="sr-liasse-add">Ajouter une rubrique</button>
        <button class="btn btn-sm" id="sr-liasse-reset">Reprendre le modèle proposé</button></div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="sr-liasse-save">Enregistrer le modèle</button></div>`,
    (layer, close) => {
      $('.modal', layer).classList.add('cab-large');
      dessinerLiasse(layer);
      change = suivreSaisie(layer);
      $('#sr-liasse-add', layer).onclick = () => { liasseBrouillon = lireLiasse(layer).concat([{ id: '', etat: 'bilan-actif', label: '', comptes: [], signe: 1, deduit: false, charge: false }]); dessinerLiasse(layer); };
      $('#sr-liasse-reset', layer).onclick = async () => {
        if (!await confirmDialog('Reprendre le modèle proposé ?',
          '<p>Tes rubriques à toi seront remplacées par celles que SkanFact propose. Tu pourras les remodifier ensuite.</p>', 'Reprendre', false)) return;
        liasseBrouillon = KC.MODELE_LIASSE.map(r => ({ ...r, comptes: (r.comptes || []).slice() }));
        dessinerLiasse(layer);
      };
      $('#sr-liasse-save', layer).onclick = async () => {
        const table = lireLiasse(layer).filter(r => r.id || r.label || r.comptes.length);
        const boiteux = table.filter(r => !r.id || !r.label);
        if (boiteux.length) return toast('Chaque rubrique a besoin d\'un code et d\'un libellé : sans eux, elle s\'imprimerait « ».', 'error');
        const doublons = table.map(r => r.id).filter((x, i, a) => a.indexOf(x) !== i);
        if (doublons.length) return toast(`Le code « ${doublons[0]} » est posé deux fois : deux rubriques ne peuvent pas porter le même.`, 'error');
        try {
          S = await api.saveLiasse({ modele: table });
          liasseBrouillon = null;
          close();
          toast('Modèle de liasse enregistré.');
          if (apres) apres();
        } catch (e) { toast(plainError(e), 'error'); }
      };
    }, () => { liasseBrouillon = null; }, { garde: () => change() || liasseBrouillon !== null });
  }

  let liasseBrouillon = null;
  const lireLiasse = view => $$('#sr-liasse tr[data-lr]', view).map(tr => ({
    id: ($('[data-k=id]', tr) || {}).value || '',
    etat: ($('[data-k=etat]', tr) || {}).value || 'bilan-actif',
    label: ($('[data-k=label]', tr) || {}).value || '',
    comptes: String((($('[data-k=comptes]', tr) || {}).value) || '').split(/[,\s]+/).map(x => x.trim()).filter(Boolean),
    // « d-1 » / « d1 » : les deux sens (10.10.0, C-08), le signe disant lequel s'imprime en plus.
    signe: /-1$/.test(($('[data-k=signe]', tr) || {}).value || '') ? -1 : 1,
    deuxSens: /^d/.test(($('[data-k=signe]', tr) || {}).value || ''),
    deduit: !!($('[data-k=deduit]', tr) || {}).checked,
    charge: !!($('[data-k=charge]', tr) || {}).checked,
    resultat: ($('[data-k=res]', tr) || {}).value === '1'
  }));

  function dessinerLiasse(view) {
    const box = $('#sr-liasse', view);
    if (!box) return;
    const table = liasseBrouillon || (S.liasse || []);
    const propose = !table.length;
    const rows = propose ? KC.MODELE_LIASSE : table;
    const d = propose ? 'disabled' : '';
    box.innerHTML = `${propose ? '<div class="sa-vide">Le modèle proposé sert tant que tu n\'en écris pas un autre.</div>' : ''}
      <div class="scroll-x"><table class="list compact sa-table sa-liasse"><thead><tr>
        <th class="nw">Code</th><th class="nw">État</th><th>Libellé</th><th>Comptes</th><th class="nw">Solde</th><th class="nw">En moins</th><th></th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr data-lr="${i}">
        <td><input data-k="id" value="${esc(r.id)}" ${d} placeholder="AC1"></td>
        <td><select data-k="etat" ${d} aria-label="L'état où cette rubrique s'imprime">${KC.LIASSE_ETATS.map(e => `<option value="${esc(e.id)}" ${r.etat === e.id ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}</select></td>
        <td><input data-k="label" value="${esc(r.label)}" ${d} placeholder="Clients et comptes rattachés"></td>
        <td><input data-k="comptes" value="${esc((r.comptes || []).join(' '))}" ${d} placeholder="41"></td>
        <td><select data-k="signe" ${d} aria-label="Le sens du solde que cette rubrique capte">${[
          ['1', 'débiteur', !r.deuxSens && r.signe === 1], ['-1', 'créditeur', !r.deuxSens && r.signe === -1],
          ['d1', 'les deux (débiteur en plus)', r.deuxSens && r.signe === 1], ['d-1', 'les deux (créditeur en plus)', r.deuxSens && r.signe === -1]
        ].map(([v, l, on]) => `<option value="${v}" ${on ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
        <td><label class="check"><input type="checkbox" data-k="${r.charge ? 'charge' : 'deduit'}" ${(r.deduit || r.charge) ? 'checked' : ''} ${d}> ${r.charge ? 'charge' : 'déduit'}</label>
          <input type="hidden" data-k="res" value="${r.resultat ? '1' : '0'}"></td>
        <td class="sa-sup">${propose ? '' : `<button type="button" class="btn btn-sm" data-lrx="${i}" aria-label="Retirer cette rubrique">✕</button>`}</td>
      </tr>`).join('')}</tbody></table></div>`;
    $$('[data-lrx]', box).forEach(b => { b.onclick = () => {
      const t = lireLiasse(view); t.splice(Number(b.dataset.lrx), 1); liasseBrouillon = t; dessinerLiasse(view);
    }; });
  }

  let cyclesBrouillon = null, questBrouillon = null;
  const lireCycles = view => $$('#sr-cycles tr[data-cy]', view).map(tr => ({
    id: ($('[data-k=id]', tr) || {}).value || '', label: ($('[data-k=label]', tr) || {}).value || '',
    prefixes: String((($('[data-k=prefixes]', tr) || {}).value) || '').split(/[,\s]+/).map(s => s.trim()).filter(Boolean)
  }));
  const lireQuestionnaire = view => $$('#sr-quest input[data-q]', view).map(i => i.value.trim());

  function dessinerCycles(view) {
    const box = $('#sr-cycles', view);
    if (!box) return;
    // (1.348.0) Une table enregistrée telle que SkanFact l'avait proposée se montre comme la proposition du jour.
    const table = cyclesBrouillon || KC.cyclesEcrits(S.cycles || []);
    const propose = !table.length;
    const rows = propose ? KC.CYCLES_REVISION : table;
    box.innerHTML = `${propose ? '<div class="sa-vide">Les sept cycles proposés servent tant que tu n\'en écris pas d\'autres.</div>' : ''}
      <div class="scroll-x"><table class="list compact sa-table"><thead><tr>
        <th class="nw">Identifiant</th><th class="nw">Nom du cycle</th><th>Préfixes de comptes</th><th></th></tr></thead>
      <tbody>${rows.map((c, i) => `<tr data-cy="${i}">
        <td><input data-k="id" value="${esc(c.id)}" ${propose ? 'disabled' : ''} placeholder="tresorerie"></td>
        <td><input data-k="label" value="${esc(c.label)}" ${propose ? 'disabled' : ''} placeholder="Trésorerie"></td>
        <td><input data-k="prefixes" value="${esc((c.prefixes || []).join(' '))}" ${propose ? 'disabled' : ''} placeholder="5 53 54"></td>
        <td class="sa-sup">${propose ? '' : `<button type="button" class="btn btn-sm" data-cyx="${i}" aria-label="Retirer ce cycle">✕</button>`}</td>
      </tr>`).join('')}</tbody></table></div>`;
    $$('[data-cyx]', box).forEach(b => { b.onclick = () => {
      const t = lireCycles(view); t.splice(Number(b.dataset.cyx), 1); cyclesBrouillon = t; dessinerCycles(view);
    }; });
    if (cyclesBrouillon !== null) sale(box);
  }

  function dessinerQuestionnaire(view) {
    const box = $('#sr-quest', view);
    if (!box) return;
    const table = questBrouillon || (S.questionnaire || []).map(q => q.question);
    box.innerHTML = !table.length
      ? '<div class="sa-vide">Aucune question. Elles s\'ajoutent une à une, et se posent ensuite sur chaque exercice d\'un clic.</div>'
      : `<div class="scroll-x"><table class="list compact sa-table"><tbody>${table.map((q, i) => `<tr data-qr="${i}">
          <td><input data-q="${i}" value="${esc(q)}" placeholder="Tous les contrats de leasing ont-ils été communiqués ?"></td>
          <td class="sa-sup"><button type="button" class="btn btn-sm" data-qx="${i}" aria-label="Retirer cette question">✕</button></td>
        </tr>`).join('')}</tbody></table></div>`;
    $$('[data-qx]', box).forEach(b => { b.onclick = () => {
      const t = lireQuestionnaire(view); t.splice(Number(b.dataset.qx), 1); questBrouillon = t; dessinerQuestionnaire(view);
    }; });
    if (questBrouillon !== null) sale(box);
  }

  let regBrouillon = null;
  // Une échéance incomplète ou impossible se REFUSE sur sa case : jetée en silence, elle disparaissait à
  // l'enregistrement sans un mot, et le 31 février passait (issue 12). Les jours de chaque mois, février bissextile.
  const JOURS_DU_MOIS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  // (1.387.84, issue 12, CABPORTEFEUILLE-2) L'identifiant d'un régime est INTERNE : c'est lui que la fiche d'un client
  // retient. Il ne s'affiche plus. Un régime enregistré garde le sien ; un régime neuf le reçoit de son nom, en reprenant
  // celui de K.REGIMES quand le nom est l'un des trois proposés (sinon « Régime réel » serait un second « reel »).
  const idDeRegime = (label, pris) => {
    const plat = x => K.sansAccents(x).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const connu = K.REGIMES.find(r => plat(r.id) === plat(label) || plat(r.label) === plat(label));
    const base = (connu ? connu.id : plat(label).slice(0, 36)) || 'regime';
    let id = base; for (let n = 2; pris.has(id); n++) id = base + '-' + n;
    pris.add(id); return id;
  };
  // Toutes les rangées sont lues, même incomplètes : le tri se fait à l'enregistrement, où ce qui manque se refuse sur sa
  // case au lieu de disparaître (une échéance mal écrite était jetée en silence).
  const lireRegimes = view => $$('#sr-regimes tr[data-rg]', view).map(tr => ({
    id: tr.dataset.id || '', label: String((($('[data-k=label]', tr) || {}).value) || '').trim(),
    tva: ($('[data-k=tva]', tr) || {}).value || '',
    cnss: !!($('[data-k=cnss]', tr) || {}).checked,
    annuelles: $$('[data-an]', tr).map(x => ({
      id: x.dataset.aid || '', label: String((($('[data-k=an-nom]', x) || {}).value) || '').trim(),
      jour: Number(($('[data-k=an-jour]', x) || {}).value) || 0, mois: Number(($('[data-k=an-mois]', x) || {}).value) || 0,
    })),
  }));

  function dessinerRegimes(view) {
    const box = $('#sr-regimes', view);
    if (!box) return;
    const table = regBrouillon || ((S.settings || {}).regimes || []);
    box.innerHTML = !table.length
      ? `<div class="sa-vide">Aucun régime déclaré : le calendrier réclame la TVA mensuelle et la CNSS à tous tes
         clients. Déclare-les pour qu'un forfaitaire cesse de se voir réclamer une TVA qu'il ne dépose pas.</div>`
      : `<div class="scroll-x"><table class="list compact sa-table"><thead><tr>
          <th class="nw">Nom du régime</th><th class="nw">TVA</th><th class="nw">CNSS</th>
          <th>Échéances annuelles</th><th></th></tr></thead>
        <tbody>${table.map((r, i) => `<tr data-rg="${i}" data-id="${esc(r.id || '')}">
          <td><input data-k="label" value="${esc(r.label)}" maxlength="80" placeholder="Régime forfaitaire"></td>
          <td><select data-k="tva" aria-label="La périodicité de TVA de ce régime">${K.TVA_PERIODES.map(p => `<option value="${esc(p.id)}" ${(r.tva || '') === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></td>
          <td><label class="check"><input type="checkbox" data-k="cnss" ${r.cnss !== false ? 'checked' : ''}> dépose</label></td>
          <td>${(r.annuelles || []).map((a, j) => `<div class="rg-an" data-an="${j}" data-aid="${esc(a.id || '')}">
            <input data-k="an-nom" value="${esc(a.label || '')}" maxlength="120" placeholder="Déclaration annuelle" aria-label="Nom de l'échéance">
            <select data-k="an-jour" aria-label="Jour de l'échéance"><option value="">jour</option>${Array.from({ length: 31 }, (_, k) => `<option value="${k + 1}" ${Number(a.jour) === k + 1 ? 'selected' : ''}>${k + 1}</option>`).join('')}</select>
            <select data-k="an-mois" aria-label="Mois de l'échéance"><option value="">mois</option>${K.MONTHS_FR.map((n, k) => `<option value="${k + 1}" ${Number(a.mois) === k + 1 ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
            <button type="button" class="btn btn-sm" data-anx="${i}:${j}" aria-label="Retirer cette échéance">✕</button></div>`).join('')}
            <button type="button" class="btn btn-sm" data-ana="${i}">+ une échéance</button></td>
          <td class="sa-sup"><button type="button" class="btn btn-sm" data-rgx="${i}" aria-label="Retirer ce régime">✕</button></td>
        </tr>`).join('')}</tbody></table></div>
        <p class="small muted">Une échéance annuelle porte sur l'exercice écoulé : celle du 25 avril 2027 concerne 2026.</p>`;
    $$('[data-ana]', box).forEach(b => { b.onclick = () => {
      const i = Number(b.dataset.ana), t = lireRegimes(view); if (!t[i]) return;
      t[i].annuelles.push({ id: '', label: '', jour: 0, mois: 0 }); regBrouillon = t; dessinerRegimes(view);
      const tr = $$('#sr-regimes tr[data-rg]', view)[i], x = tr && $$('[data-k=an-nom]', tr).pop(); if (x) x.focus();
    }; });
    $$('[data-anx]', box).forEach(b => { b.onclick = () => {
      const [i, j] = b.dataset.anx.split(':').map(Number), t = lireRegimes(view);
      if (t[i]) t[i].annuelles.splice(j, 1); regBrouillon = t; dessinerRegimes(view);
    }; });
    $$('[data-rgx]', box).forEach(b => { b.onclick = () => {
      const t = lireRegimes(view); t.splice(Number(b.dataset.rgx), 1); regBrouillon = t; dessinerRegimes(view);
    }; });
    if (regBrouillon !== null) sale(box);
  }

  function dessinerGuides(view) {
    const box = $('#sr-guides', view);
    if (!box) return;
    const gs = (S.guides || []).slice().sort((a, b) => K.parNom(a.nom, b.nom));
    if (!gs.length) {
      // Un état vide qui explique le geste en prose n'est pas une interface (règle 7.0.0) : le
      // bouton qui crée est juste en dessous, et cette phrase dit à quoi ça sert, pas comment faire.
      box.innerHTML = `<div class="sa-vide">Aucun guide pour l'instant. Un guide fait gagner du temps sur les pièces qui reviennent : le loyer, les honoraires, un achat avec TVA.</div>`;
      return;
    }
    box.innerHTML = `<div class="scroll-x"><table class="list compact"><thead><tr>
        <th>Nom</th><th class="nw">Journal</th><th class="r nw">Lignes</th><th>Comptes</th><th></th></tr></thead>
      <tbody>${gs.map(g => `<tr data-g="${esc(g.id)}">
        <td>${esc(g.nom || '')}</td><td class="nw">${esc(g.journal || '')}</td>
        <td class="r nw">${(g.lignes || []).length}</td>
        <td class="muted small">${esc((g.lignes || []).map(l => l.compte).filter(Boolean).join(' · '))}</td>
        ${RowMenu.cellule('G:' + g.id, '')}</tr>`).join('')}</tbody></table></div>`;
    bindRowMenus(box, cle => {
      const g = (S.guides || []).find(x => x.id === String(cle).slice(2));
      if (!g) return [];
      return [
        { icon: 'modifier', label: 'Modifier ce guide', hint: 'Ses comptes et d\'où viennent ses montants', run: () => guideForm(g) },
        { icon: 'copier', label: 'Dupliquer ce guide', hint: 'Pour en écrire un proche sans repartir de zéro',
          run: () => guideForm({ ...g, id: '', nom: (g.nom || '') + ' (copie)' }) }
      ];
    });
  }

  // Le formulaire d'un guide. La suppression vit DEDANS, comme partout depuis la 5.2.1 : plus aucun
  // « Supprimer » en bout de ligne.
  // 10.14.1 — Le montant fixe et le taux d'une ligne de guide se rangent en NOMBRE quand ils se
  // lisent, et restent tels quels sinon (le moteur les refuse alors en nommant la ligne). Rangés en
  // texte français (« 1 250,000 »), ils se relisaient par `Number()` — c'est-à-dire en rien : le
  // guide rouvert montrait une case VIDE, et l'enregistrer à nouveau effaçait le loyer fixe.
  const nombreOuTexte = v => { const t = String(v == null ? '' : v).trim(); if (!t) return ''; return montantIllisible(t) ? t : lireMontant(t); };
  const montantDuGuide = v => { const n = nombreOuTexte(v); return typeof n === 'number' ? montantSaisi(n) : n; };
  const tauxDuGuide = v => { const n = nombreOuTexte(v); return typeof n === 'number' ? String(n).replace('.', ',') : n; };
  function guideForm(guide) {
    const g = guide
      ? { ...guide, lignes: (guide.lignes || []).map(l => ({ ...l })) }
      : { id: '', nom: '', journal: '', lignes: [{ compte: '', libelle: '', sens: 'debit', base: true }, { compte: '', libelle: '', sens: 'credit', solde: true }] };
    const existe = !!(guide && guide.id && (S.guides || []).some(x => x.id === guide.id));

    const lignesHtml = () => g.lignes.map((l, i) => `<tr data-i="${i}">
      <td><input data-k="compte" value="${esc(l.compte || '')}" placeholder="607"></td>
      <td class="g-lib"><input data-k="libelle" value="${esc(l.libelle || '')}" placeholder="Achat"></td>
      <td><select data-k="sens">${SENS.map(([v, t]) => `<option value="${v}" ${l.sens === v ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
      <td><input data-k="montant" class="num montant" inputmode="decimal" value="${esc(montantDuGuide(l.montant))}" placeholder="fixe"></td>
      <td><input data-k="taux" class="r" inputmode="decimal" value="${esc(tauxDuGuide(l.taux))}" placeholder="%"></td>
      <td class="nw"><label class="check"><input type="checkbox" data-k="base" ${l.base ? 'checked' : ''}> base</label></td>
      <td class="nw"><label class="check"><input type="checkbox" data-k="base2" ${l.base2 ? 'checked' : ''}> 2e montant</label></td>
      <td class="nw"><label class="check"><input type="checkbox" data-k="solde" ${l.solde ? 'checked' : ''}> solde</label></td>
      <td class="sa-sup"><button type="button" class="btn btn-sm" data-sup="${i}" aria-label="Retirer cette ligne">✕</button></td>
    </tr>`).join('');

    modal(
      `<h2>${existe ? 'Modifier le guide' : 'Nouveau guide'}</h2>
       <div class="grid-2">
         <label class="field obligatoire">${lbl('Nom', 'sa.gNom')}<input type="text" id="g-nom" value="${esc(g.nom || '')}" placeholder="Achat avec TVA 19 %"></label>
         <label class="field obligatoire">${lbl('Journal', 'sa.gJournal')}<select id="g-journal"><option value="">Choisis le journal</option>${[...(g.journal && !KC.JOURNAUX_PAR_DEFAUT.some(j => j.code === g.journal) ? [{ code: g.journal, libelle: '' }] : []), ...KC.JOURNAUX_PAR_DEFAUT.filter(j => j.code !== 'AN')].map(j => `<option value="${esc(j.code)}"${j.code === g.journal ? ' selected' : ''}>${esc(j.code)}${j.libelle ? ` — ${esc(j.libelle)}` : ''}</option>`).join('')}</select></label>
       </div>
       <h3 class="mt">Les lignes ${info('sa.guideLigne')}</h3>
       ${/* (1.390.425, constat 147) Chaque colonne a la place de ce qu'elle contient : six chiffres de compte, un taux. */''}<div class="scroll-x"><table class="list compact sa-table g-table"><thead><tr>
         <th class="nw g-cpt">Compte</th><th class="g-lib">Libellé</th><th class="nw g-sens">Sens</th><th class="r nw g-mt">Montant</th>
         <th class="r nw g-tx">Taux</th><th class="nw g-ca"></th><th class="nw g-ca2"></th><th class="nw g-ca"></th><th class="g-sup"></th></tr></thead>
       <tbody id="g-lignes">${lignesHtml()}</tbody></table></div>
       <div class="modal-actions" style="justify-content:flex-start"><button type="button" class="btn btn-sm" id="g-add">Ajouter une ligne</button></div>
       <p class="muted small">« base » = le montant que tu tapes. « taux » = un pourcentage de ce montant. « 2e montant » = un second montant tapé à la saisie, après le premier (la part payée par carte d'un Z de caisse, le reste allant en caisse par « solde »). « solde » = ce qu'il manque pour que la pièce tombe juste — une seule ligne peut le porter.</p>
       <div class="modal-actions">
         ${existe ? '<button class="btn btn-danger" id="g-sup">Supprimer ce guide</button>' : ''}
         <button class="btn" id="no" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (layer, close) => {
        $('.modal', layer).classList.add('cab-large');
        const corps = $('#g-lignes', layer);
        const relire = () => {
          $$('tr[data-i]', corps).forEach(tr => {
            const i = Number(tr.dataset.i);
            $$('[data-k]', tr).forEach(f => {
              const k = f.dataset.k;
              g.lignes[i][k] = f.type === 'checkbox' ? f.checked : (k === 'montant' || k === 'taux') ? nombreOuTexte(f.value) : f.value;
            });
          });
        };
        const redessiner = () => { corps.innerHTML = lignesHtml(); brancher(); };
        function brancher() {
          $$('[data-k]', corps).forEach(f => { f.onchange = relire; });
          $$('[data-sup]', corps).forEach(b => {
            b.onclick = () => { relire(); g.lignes.splice(Number(b.dataset.sup), 1); redessiner(); };
          });
        }
        brancher();
        $('#g-add', layer).onclick = () => { relire(); g.lignes.push({ compte: '', libelle: '', sens: 'debit' }); redessiner(); };
        $('#no', layer).onclick = close;
        const sup = $('#g-sup', layer);
        if (sup) {
          sup.onclick = async () => {
            const ok = await confirmDialog('Supprimer ce guide ?',
              `<p>« ${esc(g.nom)} » ne sera plus proposé dans la grille.</p><p>Les écritures qu'il a déjà produites ne bougent pas : un guide ne laisse aucun lien derrière lui, il préremplit et s'efface.</p>`,
              'Supprimer', true);
            if (!ok) return;
            try {
              S = await api.saveGuides((S.guides || []).filter(x => x.id !== g.id));
              close(); dessinerGuides(document); toast('Guide supprimé.');
            } catch (e) { toast(plainError(e), 'error'); }
          };
        }
        $('#ok', layer).onclick = async () => {
          relire();
          g.nom = $('#g-nom', layer).value.trim();
          g.journal = $('#g-journal', layer).value.trim().toUpperCase();
          const v = KC.guideValide(g);
          if (!v.ok) {
            if (/nom/i.test(v.motif)) return refus($('#g-nom', layer), v.motif);
            if (/journal/i.test(v.motif)) return refus($('#g-journal', layer), v.motif);
            await infoDialog('Ce guide n\'entre pas', v.motifs.join('\n'));
            return;
          }
          if (!g.id) g.id = 'g' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
          const autres = (S.guides || []).filter(x => x.id !== g.id);
          try {
            S = await api.saveGuides(autres.concat([g]));
            close(); dessinerGuides(document); toast(existe ? 'Guide modifié.' : 'Guide créé.');
          } catch (e) { toast(plainError(e), 'error'); }
        };
      }
    );
  }

  const REG_TABS = [['compte', 'Ton compte'], ['cabinet', 'Mon cabinet'], ['compta', 'Comptabilité'], ['donnees', 'Données et sécurité'], ['app', 'L\'application']];

  // Une seule table pour TROIS choses qui, écrites à trois endroits, divergent toujours : le titre du
  // panneau, les mots que sa recherche connaît sans qu'ils soient à l'écran, et son entrée de palette
  // Cmd+K. Même mécanique que SETTINGS_PANNEAUX côté entreprise, et pour la même raison : là-bas, six
  // alias écrits à la main ont nommé des onglets disparus et la palette n'a plus rien rendu.
  const REG_PANNEAUX = {
    'pan-compte': { onglet: 'compte', titre: 'Ton compte', mots: 'compte adresse email e-mail courriel mot de passe changer code telephone authentification double secours activer changer appareil verifier' },
    'pan-appareils': { onglet: 'compte', titre: 'Tes appareils', mots: 'appareil ordinateur telephone perdu vole retirer session connexion' },
    'pan-cabinet': { onglet: 'cabinet', titre: 'Ton cabinet', mots: 'cabinet nom email telephone jour relance tva cnss depot echeance' },
    'pan-appairage': { onglet: 'cabinet', titre: 'Le code de ton cabinet', mots: 'code cabinet client confier dossier mandat accepter' },
    'pan-equipe': { onglet: 'cabinet', titre: 'L\'équipe', mots: 'equipe collaborateur collaborateurs qui saisit valide supervision role droits personne poste partage plusieurs assistant stagiaire chef mission' },
    'pan-licence': { onglet: 'cabinet', titre: 'Ton abonnement', mots: 'abonnement licence payer prix dossiers tenus gratuits payants plafond facture echeance lecture seule anniversaire prorata' },
    'pan-saisie': { onglet: 'compta', titre: 'La grille de saisie', mots: 'saisie clavier touches raccourci solder recopier dupliquer journal date kilometre grille brouillard validation' },
    'pan-guides': { onglet: 'compta', titre: 'Guides d\'écritures', mots: 'guide modele ecriture type loyer salaire achat tva honoraires steg prerempli abonnement recurrent' },
    'pan-regimes': { onglet: 'cabinet', titre: 'Les régimes et leurs échéances', mots: 'regime regimes forfaitaire reel tva mensuelle trimestrielle cnss echeance annuelle calendrier fiscal depot' },
    'pan-liasse': { onglet: 'compta', titre: 'Le modèle de liasse', mots: 'liasse nct fiscale bilan actif passif resultat rubrique rubriques etats financiers annuel depot modele' },
    'pan-questionnaire': { onglet: 'compta', titre: 'Révision : cycles et questionnaire', mots: 'revision cycle cycles feuille maitresse lead schedule questionnaire fin exercice question client trésorerie ventes achats immobilisations personnel fiscal capitaux' },
    'pan-donnees': { onglet: 'donnees', titre: 'Tes données', mots: 'donnees sauvegarde sauvegardes copie nuit serveur tunisie restaurer revenir arriere erreur exporter reprendre livres' },
    'pan-secu': { onglet: 'donnees', titre: 'Sécurité', mots: 'securite deconnecter deconnexion session fermer quitter poste' },
    'pan-theme': { onglet: 'app', titre: 'Apparence', mots: 'theme apparence sombre clair nuit dark mode couleur fond ecran yeux' },
    'pan-support': { onglet: 'app', titre: 'Aide et dépannage', mots: 'probleme bug journal log support signaler panne aide idee suggestion amelioration proposer fonctionnalite demande manque' },
    'pan-exemple': { onglet: 'app', titre: 'Exemple', mots: 'exemple demo dossiers fictifs essayer decouvrir' }
  };
  const panneauReg = (id, extra) => {
    const p = REG_PANNEAUX[id] || { titre: id, mots: '' };
    return `<div class="panel" id="${id}" data-mots="${esc(p.mots)}"><h2>${esc(p.titre)}${extra ? ' ' + extra : ''}</h2>`;
  };
  // L'onglet affiché, et le panneau qu'on veut amener à l'écran en arrivant. Les deux survivent à la
  // navigation : c'est ce qui permet à « À faire → Enregistrer ma clé de secours » d'atterrir sur le
  // bon panneau, dans le bon onglet, plutôt qu'en haut d'une page.
  let reglagesTab = 'cabinet';
  let reglagesFocus = '';
  let reglagesRefus = null;
  // (1.386.0 ; issue 11, CABSAISIE-20) « Écrire un premier guide… » quittait le dossier sans retour : le chemin du
  // retour se garde le temps de la visite aux Réglages, et s'oublie dès qu'on va ailleurs.
  let reglagesRetour = null;
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/reglages')) reglagesRetour = null; });
  // (plateforme, abonnement du cabinet) Au démarrage, les Réglages se redessinent quand une relecture arrive après le
  // premier dessin (la boîte de réception, la clé de secours, les questions). Le second dessin ne savait plus quel
  // panneau amener, et remettait la page en haut : au retour d'un paiement, loin de « Ton abonnement », sur une machine
  // lente. Le panneau demandé reste demandé jusqu'à ce qu'il soit à l'écran ; un redessin sur place, sans panneau à
  // amener, garde le lecteur où il était.
  let reglagesAAmener = '';
  // (1.390.212) Deux redessins rapprochés (deux relectures qui arrivent ensemble) : le second mesurait la place du lecteur
  // pendant que le premier chargeait encore ses panneaux (la page, plus courte, l'avait déjà remonté), et la rendait
  // fausse. La place se garde d'un dessin à l'autre jusqu'à ce que le DERNIER la rende.
  let reglagesLieu = null, reglagesDessin = 0;

  function drawReglages(view) {
    const c = S.cabinet || {};
    const defileur = view.closest('main') || document.scrollingElement;
    const lieu = view.querySelector('#set-corps') && !reglagesFocus && !reglagesAAmener ? (reglagesLieu || { haut: defileur.scrollTop, page: window.scrollY }) : null;
    reglagesLieu = lieu;
    const dessin = ++reglagesDessin;
    if (!REG_TABS.some(t => t[0] === reglagesTab)) reglagesTab = 'cabinet';
    view.innerHTML = `
      <div class="page-head"><h1>Réglages</h1>
        <div class="actions set-search">
          <input type="search" id="set-q" placeholder="Chercher un réglage…" autocomplete="off" spellcheck="false">
        </div></div>
      ${reglagesRetour ? `<p class="set-retour"><a class="btn btn-sm" id="set-retour" href="${esc(reglagesRetour.hash)}">← Revenir à ${esc(reglagesRetour.nom)}</a></p>` : ''}
      <div id="set-res" class="set-res" hidden></div>
      <div id="set-corps">
      <div class="tabs" id="set-tabs" role="tablist" aria-label="Les réglages du cabinet">${REG_TABS.map(([id, label]) =>
        `<button role="tab" data-tab="${id}" class="${id === reglagesTab ? 'active' : ''}">${label}</button>`).join('')}</div>
      <div class="set-somm" id="set-somm"></div>
      <section data-pane="compte"${reglagesTab === 'compte' ? '' : ' hidden'}>
      ${panneauReg('pan-compte')}<div id="compte-panel"></div></div>
      ${panneauReg('pan-appareils')}<div id="appareils-panel"></div></div>
      </section>
      <section data-pane="cabinet"${reglagesTab === 'cabinet' ? '' : ' hidden'}>
      ${panneauReg('pan-cabinet')}
        <div class="grid-2">
          <label class="field span-2">${lbl('Nom du cabinet', 'cab.name')}<input type="text" id="c-name" value="${esc(c.name)}" placeholder="Cabinet Ben Salah"></label>
          <p class="muted small span-2">Ce nom apparaît en bas des relances que tu envoies, et tes clients le lisent quand ils te confient leur dossier. Seule la supervision du cabinet le change.</p>
          <label class="field">${lbl('Email', 'cab.email')}<input type="email" id="c-email" value="${esc(c.email)}" placeholder="contact@cabinet.tn"></label>
          <label class="field">${lbl('Téléphone', 'cab.phone')}<input type="tel" id="c-phone" value="${esc(c.phone || '')}" placeholder="+216 …"></label>
          <label class="field narrow">${lbl('Jour de relance', 'cab.relanceDay')}
                <span class="suffixe"><span class="suffixe-av">le</span><input type="number" id="c-day" min="1" max="28" value="${Number((S.settings || {}).relanceDay) || 10}"><span class="suffixe-ap">de chaque mois</span></span></label>
          <label class="field narrow">${lbl('Pièces attendues', 'cab.seuilPieces')}
                <span class="suffixe"><span class="suffixe-av">le</span><input type="number" id="c-seuil" min="1" max="31" value="${seuilTb()}"><span class="suffixe-ap">du mois suivant</span></span></label>
          ${/* (1.333.0) Un jour se dit avec son mois, comme le jour de relance juste au-dessus (9.4.8) : « 28 » seul ne dit
                ni de quel mois ni de quoi. La TVA se dépose le mois qui suit la période, la CNSS celui qui suit le trimestre. */''}
          <label class="field narrow">${lbl('TVA : jour de dépôt', 'ec.jours')}
                <span class="suffixe"><span class="suffixe-av">le</span><input type="number" id="c-tvaday" min="1" max="31" value="${K.deadlineSettings(S).tvaDay}"><span class="suffixe-ap">du mois suivant</span></span></label>
          <label class="field narrow">${lbl('TVA des personnes physiques : jour de dépôt', 'ec.jours')}
                <span class="suffixe"><span class="suffixe-av">le</span><input type="number" id="c-tvadaypp" min="1" max="31" value="${K.deadlineSettings(S).tvaDayPP}"><span class="suffixe-ap">du mois suivant</span></span></label>
          <label class="field narrow">${lbl('CNSS : jour de dépôt', 'ec.jours')}
                <span class="suffixe"><span class="suffixe-av">le</span><input type="number" id="c-cnssday" min="1" max="31" value="${K.deadlineSettings(S).cnssDay}"><span class="suffixe-ap">du mois qui suit le trimestre</span></span></label>
        </div>
        <p class="muted small">Les jours de dépôt alimentent la page <a href="#/echeances">Échéances</a>. Ils valent pour tous les dossiers : seule la supervision les change.
        <strong>À VÉRIFIER\u2060</strong> : ils dépendent de la forme juridique, du régime et de la loi de finances.</p>
        <div class="modal-actions"><span class="saved" id="c-saved" hidden></span><button class="btn" id="c-save" data-enreg>Enregistrer mon cabinet</button></div>
      </div>

      ${panneauReg('pan-appairage', info('cab.pairing'))}
        ${api.commentUnClientArrive(true)}
      </div>

      ${panneauReg('pan-regimes', info('rg.regimes'))}
        <p class="small">Ce que chaque <strong>régime</strong> dépose, et quand. Tant que tu n'en déclares aucun, le
        calendrier traite tous tes clients pareil.
        Dès que tu déclares un régime, les dossiers qui le portent suivent ses règles. <em>À VÉRIFIER\u2060 : les
        périodicités et les dates sont les TIENNES. SkanFact n'écrit aucune règle de droit.</em></p>
        <div id="sr-regimes"></div>
        <div class="sous-table"><button class="btn btn-sm" id="sr-reg-add">Ajouter un régime</button>
          <button class="btn btn-sm" id="sr-reg-base">Partir des trois régimes proposés</button></div>
        <div class="modal-actions"><span class="saved" id="sr-reg-saved" hidden></span><button class="btn" id="sr-reg-save" data-enreg>Enregistrer les régimes</button></div>
      </div>

      ${panneauReg('pan-equipe', info('eq.equipe'))}
        <div id="eq-panel"><p class="muted small">Chargement…</p></div>
      </div>

      ${panneauReg('pan-licence', info('abo.cab'))}
        <div id="lic-panel"><p class="muted small">Chargement…</p></div>
      </div>

      </section>

      <section data-pane="compta"${reglagesTab === 'compta' ? '' : ' hidden'}>
      ${panneauReg('pan-saisie')}
        <p class="small">La grille de saisie vit dans la fiche d'un client, onglet <strong>Comptabilité → Saisie</strong>.
        Ce qui se règle ici vaut pour tous tes dossiers.</p>
        ${/* Le champ n'est plus `narrow` : son propre texte d'invite (« le dernier utilisé ») y était
              coupé au milieu. Un champ trop étroit pour ce qu'il affiche lui-même est un champ qu'on
              ne peut pas relire. Et les deux cases sont ensemble, alignées à gauche comme tout le
              reste du panneau — l'une d'elles flottait seule à droite de la grille. */''}
        <div class="grid-2">
          ${/* Une liste fermée ne se saisit jamais en texte libre (7.30.0) : un journal tapé de
                travers — « VTE » au lieu de « VT » — ne correspond à aucun journal, et la grille
                s'ouvre alors sur le premier venu sans un mot. « Le dernier utilisé » est la
                première option, parce que c'est le bon défaut et non un vide à remplir. */''}
          <label class="field narrow">${lbl('Journal proposé', 'sa.journalDefaut')}
            <select id="sr-journal">
              <option value="">le dernier utilisé</option>
              ${journauxConnus().map(j => `<option value="${esc(j)}" ${((S.settings || {}).saisie || {}).journalParDefaut === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}
            </select></label>
          ${/* La case vient AVANT son libellé, comme les cinq autres de l'application. Dans une
                grille `span-2`, l'écrire après la posait 500 px à droite du texte qu'elle coche :
                l'œil la cherche à gauche et ne la trouve pas. */''}
          <label class="check span-2">
            <input type="checkbox" id="sr-datec" ${((S.settings || {}).saisie || {}).dateComplete !== false ? 'checked' : ''}>
            ${lbl('Écrire la date complète', 'sa.dateComplete')}</label>
          <label class="check span-2">
            <input type="checkbox" id="sr-lot" ${((S.settings || {}).saisie || {}).validerParLot !== false ? 'checked' : ''}>
            ${lbl('Proposer « valider tout le journal du mois »', 'sa.validerLot')}</label>
        </div>
        <h3 class="mt">${lbl('Les touches', 'sa.touches')}</h3>
        <p class="muted small">Clique sur « Changer… » et <strong>appuie sur la touche</strong> que tu veux utiliser : elle se dessine à gauche. Échap pour ressortir sans rien changer.</p>
        ${/* Chaque touche porte SA bulle : « Solder la pièce » ne dit pas ce que le geste fait, et
              c'est précisément ce qu'on veut savoir avant de lui donner une touche. */''}
        <div class="grid-2">
          ${/* Chacune est écrite en toutes lettres plutôt que produite par une boucle : la clé de la
                bulle doit être LITTÉRALE et en dernier argument, c'est ainsi qu'un test relit
                l'interface pour vérifier qu'aucun texte d'aide ne meurt oublié. */''}
          ${champTouche('ligneSuivante', 'Ligne suivante', 'sa.kSuivante')}
          ${champTouche('solder', 'Solder la pièce', 'sa.kSolder')}
          ${champTouche('recopier', 'Recopier la ligne du dessus', 'sa.kRecopier')}
          ${champTouche('dupliquer', 'Dupliquer la pièce', 'sa.kDupliquer')}
          ${champTouche('valider', 'Enregistrer et valider', 'sa.kValider')}
        </div>
        ${/* (1.333.0) Une touche donnée à deux gestes avant cette version se signale : la grille n'en fait qu'un. */''}
        ${(() => { const d = K.toucheEnDouble(((S.settings || {}).saisie || {}).touches); return d
          ? `<p class="warn-box mt" id="sr-touche-double"><strong>${esc(nomTouche(d.touche))} sert à deux gestes</strong> : « ${esc(K.GESTES_DE_SAISIE[d.deja])} » et « ${esc(K.GESTES_DE_SAISIE[d.geste])} ». Dans la grille, seul l'un des deux se fait. Change l'une des deux touches, puis enregistre.</p>` : ''; })()}
        <div class="modal-actions"><span class="saved" id="sr-saved" hidden></span><button class="btn" id="sr-save" data-enreg>Enregistrer la grille de saisie</button></div>
      </div>

      ${panneauReg('pan-guides', info('sa.guides'))}
        <p class="small">Un guide préremplit une pièce : un journal, des comptes, et d'où vient chaque montant.
        Il n'écrit rien tout seul — après le clic, tout reste modifiable.</p>
        <div id="sr-guides"></div>
        <div class="modal-actions"><button class="btn" id="sr-guide-new">Nouveau guide…</button></div>
      </div>

      ${panneauReg('pan-questionnaire', info('rv.reglages'))}
        <p class="small">Ta méthode de révision, écrite <strong>une fois pour tous tes dossiers</strong>. Les sept cycles
        proposés rattachent un compte à sa feuille maîtresse par son préfixe — le plus long gagne. Si ton cabinet range
        autrement, écris tes cycles ici : ils remplacent alors ceux que SkanFact propose. <em>À VÉRIFIER\u2060 : aucun rattachement
        n'est une vérité comptable.</em></p>
        <div id="sr-cycles"></div>
        <div class="sous-table"><button class="btn btn-sm" id="sr-cycles-add">Ajouter un cycle</button>
          <button class="btn btn-sm" id="sr-cycles-reset">Reprendre les sept cycles proposés</button></div>
        <p class="small mt">Le <strong>questionnaire de fin d'exercice</strong> : les questions que tu poses sur chaque
        dossier avant de clôturer. Il part vide — ce sont les tiennes, pas les nôtres.</p>
        <div id="sr-quest"></div>
        <div class="sous-table"><button class="btn btn-sm" id="sr-quest-add">Ajouter une question</button></div>
        <div class="modal-actions"><span class="saved" id="sr-quest-saved" hidden></span><button class="btn" id="sr-quest-save" data-enreg>Enregistrer ma méthode</button></div>
      </div>

      ${panneauReg('pan-liasse', info('li.modele'))}
        <p class="small">Les rubriques de la <strong>liasse</strong>, et les comptes que chacune capte. Le compte va
        dans la rubrique dont le préfixe est le plus <strong>long</strong>, parmi celles du bon sens de solde — le 44
        débiteur est une créance sur l'État, le même 44 créditeur est une dette envers lui.
        <em>À VÉRIFIER\u2060 : la présentation exacte du système comptable des entreprises n'est validée par personne ici.
        Confronte-la à ce que le portail attend avant de déposer.</em></p>
        ${/* U-19 — la grille de vingt-six rubriques faisait la MOITIÉ de l'onglet (1 998 px sur 4 193)
              pour un réglage qu'on touche une fois par an. Le panneau le résume ; il se modifie dans
              une fenêtre, la même que celle qu'ouvre la liasse d'un dossier. */''}
        <div id="sr-liasse-resume">${resumeLiasse()}</div>
        <div class="modal-actions"><button class="btn" id="sr-liasse-ouvrir">Voir et modifier le modèle…</button></div>
      </div>
      </section>

      <section data-pane="donnees"${reglagesTab === 'donnees' ? '' : ' hidden'}>
      ${/* (1.333.0) En ligne, l'onglet ne gardait que « Se déconnecter » : les filets du bureau (la copie sur une clé, la clé de
            secours) n'ont plus d'objet, et rien ne disait où sont les livres ni comment les reprendre. Le panneau dit ce que
            la veille du serveur a vu des copies (les mêmes phrases que l'entreprise), et comment reprendre ou défaire. */''}
      ${panneauReg('pan-donnees', info('b.donnees'))}
        <p class="small">Les livres de tes dossiers vivent sur le serveur de SkanFact, hébergé en France (conforme au RGPD) : tu les retrouves depuis n'importe quel
        ordinateur en te connectant. Les copies se font toutes seules, sans réglage ; ce qui suit dit ce que la surveillance du serveur en a vu.</p>
        <div id="sv-panel"><p class="muted small">Chargement…</p></div>
        <h3 class="mt">Reprendre tes livres</h3>
        <p class="small">Un dossier que tu tiens toi-même : ouvre-le, puis <strong>Consulter › Livre-journal</strong> et « Exporter le livre-journal »
        (la balance et le grand livre s'exportent de même, par qui valide le dossier). Un client sur SkanFact garde ses livres chez lui aussi, et les exporte de son côté.</p>
        <p class="small">Une erreur à défaire (un import, une suppression) ? Écris au support : l'équipe regarde avec toi ce qui peut revenir,
        dossier par dossier, et te dit ce qui changerait avant de faire quoi que ce soit.</p>
        <div class="modal-actions"><button class="btn" id="sv-support">Défaire une erreur : écrire au support…</button></div>
      </div>
      ${panneauReg('pan-secu')}<p class="small">La session ouverte sur ce poste se ferme, et ce qu'il gardait pour consulter tes dossiers sans réseau s'efface.</p>
        <div class="modal-actions"><button class="btn" id="s-lock">Se déconnecter</button></div></div>
      </section>

      <section data-pane="app"${reglagesTab === 'app' ? '' : ' hidden'}>
      ${panneauReg('pan-theme')}
        <p class="small">Un logiciel de comptabilité s'ouvre le matin et se referme le soir : sur un écran
        réglé en sombre, une fenêtre blanche fatigue au bout d'une heure.</p>
        <div class="theme-choix" role="radiogroup" aria-label="Le thème de l'application">
          ${[['auto', 'Comme le système', 'suit le réglage de ton ordinateur'],
            ['light', 'Clair', 'toujours clair'],
            ['dark', 'Sombre', 'toujours sombre']].map(([v, t, sub]) => `
            <label class="theme-op${themeCourant() === v ? ' on' : ''}">
              <input type="radio" name="theme" value="${v}" ${themeCourant() === v ? 'checked' : ''}>
              <span class="theme-ap" data-ap="${v}" aria-hidden="true"><i></i><b></b></span>
              <span class="theme-t">${esc(t)}</span>
              <span class="theme-s">${esc(sub)}</span>
            </label>`).join('')}
        </div>
      </div>

      ${panneauReg('pan-support')}
        ${/* (1.332.0) La demande part à l'équipe SkanFact et sa réponse revient dans le Cabinet. */''}
        <p class="small">Une question, quelque chose qui ne marche pas comme prévu : écris à l'équipe SkanFact. Elle te répond ici, dans
        « Tes demandes au support », en général dans la journée, et un e-mail te prévient que la réponse t'attend.</p>
        <p class="small">Et s'il manque quelque chose, dis-le : ce sont les cabinets qui s'en servent qui décident de la suite.</p>
        <div class="modal-actions"><button class="btn" id="s-support">Écrire au support…</button>
        <button class="btn" id="s-idee">Proposer une amélioration…</button>
        <button class="btn" id="s-demandes">Tes demandes au support</button></div>
      </div>

      ${panneauReg('pan-exemple')}
        ${(S.dossiers || []).some(d => d.demo)
          ? `<p>Ton <strong>dossier d'exemple</strong> est chargé : une pâtisserie inventée, tenue de A à Z. Rien de ce que tu y fais ne compte, et il n'entre pas dans ton abonnement.</p>
             <div class="modal-actions"><button class="btn" id="r-demo-voir">Ouvrir le dossier d'exemple</button><button class="btn btn-danger" id="r-demo-off">Retirer l'exemple</button></div>`
          : `<p>Charge un <strong>dossier d'exemple</strong> pour essayer le Cabinet sans toucher à un vrai client : une pâtisserie inventée, avec un exercice clôturé,
             un exercice en cours, la paie de trois salariés, deux relevés de banque et ses déclarations. Il te reste ce qu'on fait un vrai matin : déclarer le mois dernier,
             valider le brouillard, rapprocher un relevé.</p>
             <p class="small muted">Il n'entre pas dans ton abonnement, il se retire d'un geste, et tes vrais dossiers ne bougent pas.</p>
             <div class="modal-actions"><button class="btn" id="r-demo-on">Charger le dossier d'exemple</button></div>`}
      </div>
      </section>
      </div>`;
    if ($('#sv-panel')) void api.dessinerSauvegardes($('#sv-panel'));
    $('#s-lock').onclick = () => seDeconnecter();
    const svs = $('#sv-support');
    if (svs) svs.onclick = () => ecrireAuSupportCab('question', { sujet: 'Défaire une erreur',
      texte: 'Le dossier : \nCe qui s\'est passé : \nLe jour et l\'heure, juste avant l\'erreur : ', curseur: 'Le dossier : '.length, trous: true });
    void api.dessinerCompte($('#compte-panel'), { modal, toast: (texte, erreur) => toast(texte, erreur ? 'error' : undefined) });
    void api.dessinerAppareils($('#appareils-panel'));
    // Les onglets, le sommaire et la recherche : la mécanique vient de src/renderer/reglages.js,
    // partagée avec l'app entreprise, qui sait déjà basculer d'onglet — il suffit de lui dire
    // comment. Les trois rappels vont ENSEMBLE : n'en donner que deux laisse `montrer()`
    // silencieusement inerte, et on atterrit sur le bon panneau dans un onglet masqué.
    const showTab = id => {
      reglagesTab = id;
      $$('#set-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === id));
      $$('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== id; });
      reg.rafraichirSommaire(id);
      $('#view').scrollTop = 0;
    };
    const reg = Reglages.installer({
      corps: $('#set-corps'), champ: $('#set-q'), resultats: $('#set-res'), sommaire: $('#set-somm'),
      nomOnglet: pane => (REG_TABS.find(t => t[0] === pane) || [pane, pane])[1],
      ouvrirOnglet: pane => showTab(pane),
      ongletCourant: () => reglagesTab,
      pluriel: pl,
      rienTrouve: (mots, phrase) => `<div class="empty"><p>${phrase} Ou regarde dans l'<a href="#/aide">aide</a>.</p></div>`
    });
    $$('#set-tabs button').forEach(b => b.onclick = () => { reglagesFocus = ''; showTab(b.dataset.tab); });
    showTab(reglagesTab);
    // Un lien qui promet « la clé de secours » ou « les sauvegardes » doit amener LE PANNEAU, pas le
    // haut d'un onglet. Même porte que le sommaire et que la recherche : l'onglet suit tout seul.
    // 10.14.0 — et on l'amène APRÈS le chargement de l'onglet (règle 10.13.0 : une cible
    // asynchrone se pose après le chargement). « L'équipe » et « Licence » s'affichent
    // « Chargement… » au premier dessin et grandissent ensuite : le défilement posé tout de suite
    // visait une page plus courte, et la pastille de licence ouvrait « Le fichier à remettre »,
    // le panneau Licence 50 px sous le bas de l'écran. Trouvé à la souris.
    const vise = reglagesFocus || reglagesAAmener;
    reglagesFocus = '';
    reglagesAAmener = vise;
    const aRefuser = reglagesRefus;
    reglagesRefus = null;
    const sup = $('#s-support'); if (sup) sup.onclick = supportDialog;
    const idee = $('#s-idee'); if (idee) idee.onclick = ideeDialog;
    const dem = $('#s-demandes'); if (dem) dem.onclick = () => { location.hash = '#/support'; };
    // Le thème s'applique AVANT d'être enregistré : on choisit une apparence en la voyant, pas en
    // cliquant « Enregistrer » puis en attendant. Si l'écriture échoue, on remet ce qui était là —
    // une apparence appliquée que le disque ne porte pas reviendrait au prochain démarrage.
    $$('input[name=theme]', view).forEach(r => {
      r.onchange = async () => {
        const avant = themeCourant();
        S = { ...S, settings: { ...(S.settings || {}), theme: r.value } };
        appliquerTheme();
        try {
          S = await api.saveCabinet({ ...S.cabinet, settings: { theme: r.value } });
          $$('.theme-op', view).forEach(l => l.classList.toggle('on', l.querySelector('input').value === r.value));
        } catch (e) {
          S = { ...S, settings: { ...(S.settings || {}), theme: avant } };
          appliquerTheme();
          toast(plainError(e), 'error');
        }
      };
    });
    brancherReglagesCompta(view);
    // U-11 — une frappe ou un choix dans un panneau rend son « Enregistrer » principal (`sale`).
    // La délégation vit sur le CORPS, redessiné à chaque passage : aucun écouteur ne s'empile d'un
    // dessin à l'autre, et la recherche des réglages, posée hors du corps, ne salit rien.
    const corps = $('#set-corps', view);
    if (corps) { corps.addEventListener('input', e => sale(e.target)); corps.addEventListener('change', e => sale(e.target)); }
    Promise.allSettled([dessinerEquipe(view), dessinerLicence(view)]).then(() => {
      // (plateforme, abonnement du cabinet) Le panneau est amené : la consigne s'éteint ; un redessin sur place remet le
      // lecteur où il était, une fois les panneaux remplis.
      if (reglagesAAmener === vise) reglagesAAmener = '';
      if (lieu && dessin === reglagesDessin) { defileur.scrollTop = lieu.haut; window.scrollTo(0, lieu.page); reglagesLieu = null; }
      if (vise && location.hash.startsWith('#/reglages')) {
        // (plateforme, abonnement du cabinet) Le panneau est plus haut que l'écran : il arrive par son haut, sans glisser.
        const haut = vise === 'pan-licence' ? document.getElementById(vise) : null;
        if (haut) { haut.scrollIntoView({ block: 'start' }); haut.classList.add('flash'); setTimeout(() => haut.classList.remove('flash'), 1600); } else reg.montrer(vise);
      }
      if (aRefuser && location.hash.startsWith('#/reglages')) refus(aRefuser.sel, aRefuser.message);
    });
    if ($('#r-demo-on')) $('#r-demo-on').onclick = () => ouvrirExemple();
    if ($('#r-demo-voir')) $('#r-demo-voir').onclick = () => ouvrirExemple();
    if ($('#r-demo-off')) $('#r-demo-off').onclick = async () => {
      if (!await confirmerRetraitExemple()) return;
      try { S = await chargerOuRetirerExemple(false); render(); toast('Dossier d\'exemple retiré.'); } catch (e) { toast(plainError(e), 'error'); }
    };
    // (1.390.288, essai A) Un collègue qui n'est pas associé pouvait remplir les réglages du cabinet, et le refus ne tombait
    // qu'au clic sur « Enregistrer » (le serveur le refuse : compte.cabinet.gerer). L'onglet le dit d'abord, et ses cases
    // se lisent sans se modifier ; celles qui s'ajoutent plus tard (guides, cycles) aussi. Son compte et ses appareils restent à lui.
    if (!estAssocie()) ['cabinet', 'compta'].forEach(pane => {
      const sec = $(`section[data-pane="${pane}"]`, view);
      if (!sec) return;
      sec.insertAdjacentHTML('afterbegin', `<div class="info-box mb set-lecture" id="set-lecture-${pane}">Ces réglages sont ceux du cabinet : tu les lis, seule la supervision les change. Ton compte et tes appareils, eux, sont à toi (onglet « Ton compte »).</div>`);
      const verrouiller = () => $$('input, select, textarea, [data-enreg], [data-touche-reset], button[id^="sr-"]:not(#sr-liasse-ouvrir)', sec).forEach(x => { if (!x.disabled) { x.disabled = true; x.title = 'Seule la supervision du cabinet change ce réglage'; } });
      verrouiller();
      new MutationObserver(verrouiller).observe(sec, { childList: true, subtree: true });
    });
    $('#c-save').onclick = async () => {
      // Les trois jours sont bornés côté processus principal, qui écarte SILENCIEUSEMENT ce qui
      // sort des bornes et remet l'ancienne valeur. L'écran, lui, affichait « ✓ enregistré » en
      // vert et gardait la valeur refusée sous les yeux : on repartait convaincu d'avoir réglé son
      // calendrier. On refuse ici, on montre le champ, et on ne félicite plus personne à tort.
      const bornes = [['#c-day', 1, 28, 'Le jour de relance'], ['#c-tvaday', 1, 31, 'Le jour de dépôt de la TVA'],
        ['#c-tvadaypp', 1, 31, 'Le jour de dépôt des personnes physiques'], ['#c-cnssday', 1, 31, 'Le jour de dépôt CNSS']];
      for (const [sel, min, max, quoi] of bornes) {
        const v = Number($(sel).value);
        if (!Number.isFinite(v) || v < min || v > max || v !== Math.round(v)) {
          return refus(sel, `${quoi} doit être un jour du mois, entre ${min} et ${max}.`);
        }
      }
      // Sur la plateforme, le serveur refuse un nom vide et une adresse illisible : on le dit ici, sur
      // le champ, avant d'envoyer quoi que ce soit.
      if (!$('#c-name').value.trim()) return refus('#c-name', 'Donne un nom à ton cabinet : il signe tes relances.');
      const courriel = $('#c-email').value.trim();
      if (courriel && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel)) {
        return refus('#c-email', 'L\'adresse e-mail du cabinet ne se lit pas : écris-la comme « contact@cabinet.tn ».');
      }
      if (!telephoneLisible($('#c-phone').value.trim())) return refus('#c-phone', TELEPHONE_FORME);
      try {
        S = await api.saveCabinet({
          name: $('#c-name').value.trim(), email: $('#c-email').value.trim(), phone: $('#c-phone').value.trim(),
          settings: {
            relanceDay: Number($('#c-day').value),
            seuilPieces: Number($('#c-seuil').value),
            deadlines: { tvaDay: Number($('#c-tvaday').value), cnssDay: Number($('#c-cnssday').value), tvaDayPP: Number($('#c-tvadaypp').value) }
          }
        });
        $('#brand-cab').textContent = S.cabinet.name || 'Cabinet';
        // L'écran affiche ce qui a VRAIMENT été retenu : `migrate` peut encore corriger une valeur,
        // et un champ qui montre autre chose que l'état enregistré est un mensonge de plus.
        // (Si l'on a déjà quitté les Réglages, il n'y a plus de champ à remettre.)
        const d = K.deadlineSettings(S);
        if ($('#c-day')) {
          $('#c-day').value = Number((S.settings || {}).relanceDay) || 10;
          $('#c-seuil').value = seuilTb();
          $('#c-tvaday').value = d.tvaDay; $('#c-cnssday').value = d.cnssDay; $('#c-tvadaypp').value = d.tvaDayPP;
          flash($('#c-saved'));
        }
      } catch (e) { toast(plainError(e), 'error'); }
    };
    if ($('#c-copier-emp')) $('#c-copier-emp').onclick = () => copierEmpreinte(S.cabinet.fingerprint);
  }



  // Un exercice est TERMINÉ le lendemain de son 31 décembre (jour local, 5.2.3). Avant, clôturer
  // reste possible mais n'est jamais l'étape suivante : le bouton ne se colore pas (U-11).
  function exerciceTermine(annee) {
    return K.today() > `${annee}-12-31`;
  }

  // Les questions sans réponse, résumées dossier par dossier (9.10.0). Lues dans les INDEX, jamais
  // en déchiffrant soixante livres (mesure de la 9.1.0) : on ne redessine
  // que si le chiffre a vraiment changé, pour ne pas effacer une saisie en cours.
  let questionsAttente = [];
  // Ce que les livres savent des employeurs, mois par mois, lu dans le même résumé des index
  // (10.12.0, U-21). La page Échéances et « À faire » le reçoivent tous les deux : deux écrans qui
  // comptent la même CNSS avec deux connaissances différentes finiraient par se contredire.
  const employeursConnus = () => Object.fromEntries(questionsAttente.map(q => [q.dossierId, q.employeur || {}]));
  // Les livres des dossiers TENUS AU CABINET (10.12.0), du même résumé : ils entrent dans le
  // calendrier et dans « À faire » avec leurs mois à saisir, jamais comme des retardataires.
  const tenusConnus = () => Object.fromEntries(questionsAttente.filter(q => q.tenu).map(q => [q.dossierId, q.tenu]));
  // Les mois dont la déclaration est notée déposée dans le livre de chaque client (10.14.1).
  const declaresConnus = () => Object.fromEntries(questionsAttente.filter(q => (q.declares || []).length).map(q => [q.dossierId, q.declares]));
  // (1.390.240, essai B point 75) Les trimestres CNSS dont l'accusé est rangé au classeur (le dernier mois de chacun).
  const accusesCnssConnus = () => Object.fromEntries(questionsAttente.filter(q => (q.accusesCnss || []).length).map(q => [q.dossierId, q.accusesCnss]));
  // (1.390.425, constat 150) Qui l'a dit déposé : l'accusé rangé au classeur, ou le client dans son application (et le jour).
  const cnssDite = (id, finDuTrimestre) => ((questionsAttente.find(q => q.dossierId === id) || {}).cnssDits || {})[finDuTrimestre] || null;
  // (1.168.0) Ce que le serveur sait d'un mois d'un dossier : sa déclaration, ses écritures, celles au brouillard.
  const moisConnu = (id, m) => ((questionsAttente.find(q => q.dossierId === id) || {}).mois || {})[m] || null;
  const declarationConnue = (id, m) => (moisConnu(id, m) || {}).declaration || null;
  const brouillardsConnus = (id, m) => Number((moisConnu(id, m) || {}).brouillards || 0);
  const ecrituresConnues = (id, m) => Number((moisConnu(id, m) || {}).ecritures || 0);
  const dejaEcritConnu = id => Object.values((questionsAttente.find(q => q.dossierId === id) || {}).mois || {}).some(x => Number(x.ecritures) > 0);
  // (plateforme) 1.138.0 — la lecture refusée se retient : les Échéances disaient « Aucune échéance à suivre » d'une
  // lecture qui avait échoué (UX 2). Ce qu'on savait avant reste, plutôt qu'une liste vide.
  let questionsAttenteRefus = null;
  // (1.168.0) Lu au moins une fois : avant, les Échéances se dessinent en squelette, sans rien affirmer.
  let questionsAttenteLues = false;
  // (1.390.493) Un client relié arrive pendant que la page est ouverte (on l'accepte, un collègue aussi) : la dernière lecture ne le connaît pas.
  // Tant qu'elle n'est pas refaite, rien n'est affirmé de ses mois : la liste réclamait « nov. sans pièces » à un client à jour, sous la question
  // « À partir de quand tiens-tu ce dossier ? ». Un client tenu au cabinet se crée ici : on sait déjà qu'il n'a rien.
  let dossiersLus = new Set(), resumeEnLecture = false;
  const resumeLuPour = d => questionsAttenteLues && (!!d.manual || !!d.demo || dossiersLus.has(d.id));
  // Arrivé après la lecture, ou pendant : elle se refait, une seule à la fois.
  const relireLesInconnus = () => { if (questionsAttenteLues && !resumeEnLecture && ((S && S.dossiers) || []).some(d => !resumeLuPour(d))) void chargerQuestionsAttente(true); };
  // (1.390.396, N54) Les échéances du portefeuille se demandent ICI, et nulle part ailleurs : aucune tant que les livres ne sont
  // pas lus. Le tableau de bord, le menu et la cloche criaient « 8 déclarations en retard » deux secondes à chaque
  // ouverture, à un cabinet qui avait tout déposé (« 16 » au téléphone).
  const ceQueDisentLesLivres = () => ({ employeurs: employeursConnus(), tenus: tenusConnus(), declares: declaresConnus(), cnssDeposes: accusesCnssConnus(), sansEcheances: !questionsAttenteLues });
  const echeancesConnues = () => {
    if (!questionsAttenteLues) return [];
    const lus = (S.dossiers || []).filter(resumeLuPour);
    return K.echeances(lus.length === (S.dossiers || []).length ? S : { ...S, dossiers: lus }, null, ceQueDisentLesLivres());
  };
  // (1.390.397) Ce que la réponse change se dessine quand la fenêtre ouverte se ferme. Un dossier accepté pose sa question
  // (« À partir de quand… ? ») dès le premier dessin : la réponse arrivait dessous, et la liste restait sur « … » après Échap.
  const PAGE_QUI_LIT_LE_RESUME = /^#\/(production|echeances|dossiers)(\/|$)/;
  let dessinSousFenetre = null;
  const fenetreOuverte = () => !!$('#modal-root').children.length || !!$('#palette-root');
  function dessinerFenetreFermee() {
    if (!fenetreOuverte()) { render(); return; }
    drawNav(); // le menu n'est pas sous la fenêtre
    if (dessinSousFenetre || !PAGE_QUI_LIT_LE_RESUME.test(location.hash)) return;
    const ici = location.hash;
    dessinSousFenetre = new MutationObserver(() => {
      if (fenetreOuverte()) return;
      dessinSousFenetre.disconnect(); dessinSousFenetre = null;
      if (location.hash === ici) render();
    });
    dessinSousFenetre.observe(document.body, { childList: true });
    dessinSousFenetre.observe($('#modal-root'), { childList: true });
  }
  function chargerQuestionsAttente(redessiner) {
    const avant = JSON.stringify(questionsAttente), demandes = ((S && S.dossiers) || []).map(d => d.id);
    resumeEnLecture = true;
    return api.questionsEnAttente().then(r => {
      resumeEnLecture = false;
      // La première lecture redessine toujours, même vide : chaque page quitte son attente.
      const premiere = !questionsAttenteLues || demandes.some(id => !dossiersLus.has(id));
      questionsAttenteRefus = null;
      questionsAttenteLues = true;
      questionsAttente = Array.isArray(r) ? r : [];
      dossiersLus = new Set(demandes);
      if (redessiner && (premiere || JSON.stringify(questionsAttente) !== avant)) dessinerFenetreFermee();
      relireLesInconnus();
    }, x => { // une lecture refusée, jamais une page qui se dessine mal : celle-là se dit
      const deja = questionsAttenteRefus;
      resumeEnLecture = false; questionsAttenteRefus = x;
      if (redessiner && !deja && /^#\/(echeances|production)/.test(location.hash)) dessinerFenetreFermee();
    });
  }






  // ---------- le support de SkanFact, en ligne (1.332.0) ----------
  //
  // Joué par Leïla, au Cabinet : « Signaler un problème… » montrait le rapport de l'application de bureau (« Electron »,
  // « Dossiers : 0 », une copie externe) et n'envoyait rien ; « Proposer une amélioration » préparait un mail signé
  // « SkanFact Cabinet ? · ? », en vouvoyant. Le Cabinet écrit maintenant à l'équipe SkanFact comme une entreprise : la
  // demande part au serveur (serveur/support, base 0206), la réponse revient ICI, dans « Tes demandes au support » (la
  // même page que l'entreprise : plateforme/support.js), et un e-mail sans contenu prévient la personne. Ce qui part avec
  // une demande, compté et décidé : le sujet, le texte, la version et le NOM de la page où l'on travaillait — jamais un
  // client, un dossier ni un montant.
  const supportCab = () => (api && typeof api.supportEnLigne === 'object' && api.supportEnLigne) || null;
  // La page d'où l'on écrit : celle où l'on travaillait, pas l'Aide ni les Réglages par où l'on passe pour écrire.
  const PAGES_DU_SUPPORT_CAB = ['aide', 'reglages', 'support', 'guide'];
  let routeDeTravail = '';
  let supportCabOuvert = null;
  let sansSupportCab = false;
  // Le bandeau « L'équipe SkanFact a répondu… » : au-dessus de la page, reposé quand une page asynchrone la réécrit.
  const poserSupportCab = view => { if (supportCab() && window.SkanSupport) window.SkanSupport.poser(view); };
  async function relireSupportCab() {
    const s = supportCab();
    if (!s || !window.SkanSupport || sansSupportCab || document.visibilityState !== 'visible') return;
    // Une personne qui n'est plus du cabinet n'a pas de support ici : on ne redemande plus.
    try { window.SkanSupport.noter(await s.attente()); } catch (e) { if (e && e.statut === 403) { sansSupportCab = true; window.SkanSupport.noter(null); } }
  }
  let supportCabSuivi = false;
  function suivreSupportCab() {
    if (supportCabSuivi || !supportCab()) return;
    supportCabSuivi = true;
    void relireSupportCab();
    setInterval(() => { void relireSupportCab(); }, 60 * 1000);
    document.addEventListener('visibilitychange', () => { void relireSupportCab(); });
  }
  // `genre` : 'question', 'probleme' (les mêmes champs) ou 'idee' (ses deux questions). `pre` : le sujet et le texte déjà
  // là (la question tapée dans l'Aide, qui n'a rien trouvé) ; posés au montage, ils ne comptent pas comme une saisie.
  async function ecrireAuSupportCab(genre, pre) {
    const s = supportCab();
    if (!s) return;
    const idee = genre === 'idee';
    let v = null;
    try { v = await api.updVersion(); } catch (_) { /* sans version, la demande part sans elle */ }
    const version = v && v.version && v.version !== 'dev' && /^[0-9A-Za-z.+-]{1,40}$/.test(v.version) ? v.version : null;
    const page = /^[a-z][a-z0-9_-]{0,39}$/.test(routeDeTravail) ? routeDeTravail : null;
    const nomPage = page ? (NOMS_CAB[page] || ({ dossier: 'un dossier' })[page] || '') : '';
    const joint = [version ? `la version de SkanFact Cabinet (v${esc(version)})` : 'la version de SkanFact Cabinet', nomPage ? `la page où tu étais (${esc(nomPage)})` : ''].filter(Boolean).join(' et ');
    modal(`<h2>${idee ? 'Proposer une amélioration' : 'Écrire au support'}</h2>
      <p class="small">${idee
        ? 'Dis ce qui te manque — même si ça te paraît petit : c\'est souvent le geste répété pour chaque client qui fait gagner le plus. L\'équipe SkanFact lit chaque idée et te répond ici.'
        : 'Une question, ou quelque chose qui ne marche pas comme prévu : l\'équipe SkanFact te répond ici, dans le Cabinet, en général dans la journée. Un e-mail te prévient que la réponse t\'attend.'}</p>
      <form id="sup-form" novalidate>
        ${idee ? `<label class="field obligatoire">${lbl('Ce que tu aimerais faire', 'b.ideeQuoi')}
          <textarea id="sup-quoi" rows="3" maxlength="1800" placeholder="Ex. : relancer d'un seul geste tous les clients qui n'ont pas envoyé août."></textarea></label>
        <label class="field">${lbl('Comment tu fais aujourd\'hui', 'b.ideeAuj')}
          <textarea id="sup-auj" rows="3" maxlength="1800" placeholder="Ex. : j'ouvre chaque dossier et j'écris un mail à la main."></textarea></label>
        <p class="small muted">Cette seconde question est celle qui sert le plus : elle dit le vrai problème, et pas seulement la solution imaginée.</p>`
        : `<label class="field obligatoire">${lbl('Le sujet', 'b.supSujet')}
          <input id="sup-sujet" maxlength="140" autocomplete="off" placeholder="Ex. : la balance du mois ne tombe pas juste" value="${esc(String((pre && pre.sujet) || '').slice(0, 140))}"></label>
        <label class="field obligatoire">${lbl('Ce qui se passe', 'b.supTexte')}
          <textarea id="sup-texte-demande" rows="5" maxlength="4000" placeholder="Ce que tu faisais, ce que tu attendais, ce qui s'est passé à la place. Une question ? Pose-la telle quelle.">${esc(String((pre && pre.texte) || '').slice(0, 4000))}</textarea></label>`}
      </form>
      <div class="notes-md mt"><strong>Joint automatiquement</strong>
        <p class="small">${joint} : c'est ce qui aide l'équipe à voir ce que tu vois.</p>
        <p class="small muted">Rien d'autre : ni client, ni dossier, ni montant de ton cabinet.</p>
      </div>
      <div class="modal-actions">
        <button class="btn" data-close>Annuler</button>
        <button class="btn btn-primary" id="sup-send">Envoyer au support</button></div>`,
    (layer, close) => {
      const bouton = $('#sup-send', layer);
      // Une question venue de l'Aide : le curseur au bout du texte, pour la compléter sans chercher où cliquer.
      const tx = $('#sup-texte-demande', layer);
      if (pre && pre.texte && tx) requestAnimationFrame(() => {
        // (1.333.0) Un texte à trous (« Le dossier : … ») met le curseur dans le premier trou ; une question, à sa fin.
        const ici = typeof pre.curseur === 'number' ? Math.min(pre.curseur, tx.value.length) : tx.value.length;
        tx.focus(); tx.setSelectionRange(ici, ici);
      });
      const envoyer = async () => {
        if (bouton.disabled) return;
        let sujet, texte;
        if (idee) {
          const quoi = $('#sup-quoi', layer).value.trim();
          if (quoi.length < 3) return refus($('#sup-quoi', layer), 'Dis en une phrase ce que tu aimerais faire.');
          const auj = $('#sup-auj', layer).value.trim();
          // Le sujet de l'idée : sa première ligne, sans balise, tenue dans les 140 signes d'un sujet.
          const ligne = quoi.split('\n')[0].replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
          sujet = `Une idée : ${ligne}`;
          if (sujet.length > 140) sujet = sujet.slice(0, 139).trimEnd() + '…';
          texte = `Ce que j'aimerais faire :\n${quoi}\n\nComment je fais aujourd'hui :\n${auj || '(non précisé)'}`;
        } else {
          sujet = $('#sup-sujet', layer).value.trim();
          texte = $('#sup-texte-demande', layer).value.trim();
          if (sujet.length < 3) return refus($('#sup-sujet', layer), 'Donne un sujet à ta demande, en quelques mots : c\'est lui que l\'équipe lit en premier.');
          if (/[<>]/.test(sujet)) return refus($('#sup-sujet', layer), 'Le sujet s\'écrit sans les signes < et >.');
          if (texte.length < 3) return refus($('#sup-texte-demande', layer), 'Dis ce qui se passe : ce que tu faisais, ce que tu attendais. C\'est ce qui permet de t\'aider.');
          // (1.387.94, issue 12 CABPORTEFEUILLE-23) Le texte à trous (« Le dossier : … ») partait tel quel : ses libellés seuls
          // passaient la règle des trois signes, et l'équipe recevait une demande vide. On compte ce qui a été écrit DANS les trous.
          // Seul un texte À TROUS (`pre.trous`) se retire avant de compter : la question que l'Aide n'a pas trouvée est préremplie
          // elle aussi, et elle part telle quelle (« Pose-la telle quelle ») — la compter comme un modèle la refusait.
          const libelles = pre && pre.trous ? String(pre.texte || '').split('\n').map(l => l.trim()).filter(Boolean) : [];
          const ecrit = libelles.reduce((t, l) => t.split(l).join(' '), texte).replace(/\s+/g, ' ').trim();
          if (libelles.length && ecrit.length < 10) return refus($('#sup-texte-demande', layer), 'Écris ce qui s\'est passé, après chaque ligne : le modèle seul ne dit rien à l\'équipe.');
        }
        bouton.disabled = true;
        try {
          const r = await s.ecrire({ sujet, texte, version, page });
          close();
          toast('Envoyé : l\'équipe SkanFact te répond ici, dans « Tes demandes au support ».');
          void relireSupportCab();
          location.hash = '#/support/' + encodeURIComponent(r.id);
        } catch (e) { toast(plainError(e), 'error'); bouton.disabled = false; }
      };
      bouton.onclick = envoyer;
      $('#sup-form', layer).onsubmit = e => { e.preventDefault(); void envoyer(); };
    });
  }
  // La page « Tes demandes au support » : la même que l'entreprise, son chemin partant du Tableau de bord du Cabinet.
  function drawSupport(view, arg) {
    if (supportCabOuvert) { supportCabOuvert.arreter(); supportCabOuvert = null; }
    const s = supportCab();
    if (!s || !window.SkanSupport) {
      view.innerHTML = '<div class="page-head"><h1>Tes demandes au support</h1></div><div class="panel"><p class="small muted">Le support de SkanFact se joint en ligne, depuis le Cabinet.</p></div>';
      return;
    }
    view.innerHTML = '<div id="sup-racine"></div>';
    supportCabOuvert = window.SkanSupport.page($('#sup-racine'), {
      appel: s.appel,
      ecrire: () => ecrireAuSupportCab('question'),
      choisie: arg ? decodeURIComponent(arg) : null,
      toast: (t, erreur) => toast(t, erreur ? 'error' : undefined),
      ouvrirArticle: id => { location.hash = '#/aide/' + id; },
      accueil: { href: '#/production', nom: 'Tableau de bord' },
    });
  }

  // (1.332.0) Le problème, comme l'idée, part au support de SkanFact (deux questions pour l'idée : ce qu'on aimerait
  // faire, PUIS comment on s'en sort aujourd'hui) ; la réponse revient dans le Cabinet.
  function supportDialog() { return ecrireAuSupportCab('probleme'); }
  function ideeDialog() { return ecrireAuSupportCab('idee'); }

  // ---------- La visite guidée (10.14.0) ----------
  //
  // Skander, après la visite guidée de l'application entreprise : « commence par faire ce qu'on vient
  // de faire dans le dernier lot sur l'app cabinet ». Le MOTEUR est le même (`src/renderer/visite.js`,
  // chargé tel quel) ; le contenu vit dans `cabvisites.js` ; ici, ce qui les relie au Cabinet : la
  // navigation, la progression, « Tes premiers pas » et la page « Me guider ».
  //
  // La progression décrit la PERSONNE, pas le cabinet : elle vit sur ce poste (`prefs`), jamais dans la
  // base chiffrée ni dans les sauvegardes.
  const VISITES_PREF = 'visites';
  const visitesEtat = () => Object.assign({ faites: {}, reprise: null, vues: {}, proposer: true }, prefs.get(VISITES_PREF, {}) || {});
  const visitesPoser = modif => { const e = visitesEtat(); modif(e); prefs.set(VISITES_PREF, e); };
  // Les dossiers qui ont leur livre : ceux que l'index connaît, et celui qu'on regarde s'il est ouvert.
  const avecLivre = () => {
    const ids = new Set((questionsAttente || []).map(q => q.dossierId));
    if (livresState.dossierId && livresState.livre) ids.add(livresState.dossierId);
    return ids;
  };
  // Le dossier qu'une visite montre : celui qu'on regarde s'il convient, sinon la vitrine de l'exemple
  // qui le montre rempli, sinon le premier qui convient. `sorte` : 'skanfact' (il envoie ses paquets),
  // 'hors' (tenu au cabinet), 'livre' (il a son livre), 'client' (n'importe lequel), et 'saisie' (10.14.1,
  // S-03) : n'importe quel dossier qui a son livre — celui qu'on regarde d'abord, sinon le garage de
  // l'exemple. C'est la sorte des GESTES de saisie : « Saisir une pièce », lancé depuis « Guide-moi » sur
  // un client qui envoie ses paquets, se fait dans SON livre. La découverte, elle, garde 'hors' : ses
  // bulles parlent du garage, et ne doivent jamais se poser sur un autre dossier.
  function dossierPour(sorte) {
    const tous = (S && S.dossiers) || [];
    const livres = avecLivre();
    const convient = d => !!d && !d.archived && (sorte === 'client'
      || ((sorte === 'livre' || sorte === 'saisie') && livres.has(d.id))
      // (1.374.0) Un dossier tenu se saisit dès qu'il existe (son livre s'ouvre à la première pièce) : onze clients
      // tenus, et « Saisir une pièce » répondait « D'abord : ajouter un client » (issue 12).
      || (sorte === 'saisie' && !!d.manual)
      || (sorte === 'skanfact' && livres.has(d.id) && (d.packs || []).length > 0)
      || (sorte === 'hors' && livres.has(d.id) && !!d.manual));
    const ouvert = (/^#\/dossier\/([^/]+)/.exec(location.hash) || [])[1];
    const courant = ouvert ? tous.find(d => d.id === decodeURIComponent(ouvert)) : null;
    if (convient(courant)) return courant.id;
    const vitrines = K.demoDossiers(K.today()).filter(d => d.vitrine);
    const vit = vitrines.find(v => v.vitrine === (sorte === 'hors' || sorte === 'saisie' ? 'hors' : 'skanfact'));
    const v = vit && tous.find(d => d.id === vit.id);
    if (v && (sorte === 'client' || convient(v) || (v.demo && sorte !== 'client'))) return v.id;
    const r = tous.find(convient);
    return r ? r.id : null;
  }
  let VISITES = null;
  const visites = () => VISITES || (VISITES = CV.parcours({
    state: () => S, dossier: dossierPour, estExemple: () => (S.dossiers || []).some(d => d.demo),
    // Le nombre d'écritures du livre ouvert : la preuve qu'une pièce a été enregistrée (10.14.1).
    ecritures: () => ((livresState.livre && livresState.livre.ecritures) || []).length,
    // Et ses brouillards : la preuve qu'une pièce vient d'être validée (10.14.1).
    brouillards: () => ((livresState.livre && livresState.livre.ecritures) || []).filter(e => e.statut === 'brouillard').length,
    // Les relevés de la banque du livre de CE dossier — `null` quand son livre n'est pas en mémoire :
    // ne pas savoir n'est pas « aucun » (on ne cache pas une visite sur une donnée qu'on n'a pas lue).
    releves: id => (livresState.livre && String(livresState.livreCle || '').startsWith(id + '|') ? (livresState.livre.releves || []).length : null),
    // Les dossiers qui ont leur livre, et leur nombre : la preuve qu'un livre vient d'être créé (26/09).
    avecLivre: () => avecLivre(), livres: () => avecLivre().size,
    Visite
  }));
  const visiteParId = id => visites().find(v => v.id === id) || null;
  const visitePage = cle => visiteParId('page-' + cle);

  // Ce qui manque à une visite pour se dérouler, ou null — UNE fonction pour le bouton éteint de « Me
  // guider » et pour le refus au lancement : les deux ne peuvent pas diverger (9.4.5).
  function visiteManque(p) {
    if (!p || typeof p.si !== 'function') return null;
    let ok = true;
    try { ok = !!p.si(); } catch (_) { ok = false; }
    return ok ? null : (p.manque || { texte: 'Il faut d\'abord quelque chose à montrer ici.' });
  }
  // La première visite qu'on peut FAIRE en remontant ce qui manque — jamais un bouton éteint qui
  // renvoie à un autre bouton éteint. Bornée.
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
    modal(`<h2>${esc(p.titre)}</h2><p>${esc(m.texte)}</p>
      ${avant ? `<p class="small muted">La visite « ${esc(avant.titre)} » t'y amène pas à pas.</p>` : ''}
      <div class="modal-actions"><button class="btn" data-dismiss>Fermer</button>
        ${avant ? `<button class="btn btn-primary" id="vm-go">${esc(avant.titre)}</button>` : ''}</div>`,
    (root, close) => { const b = $('#vm-go', root); if (b) b.onclick = () => { close(); lancerVisite(avant); }; }, null, { garde: false });
  }
  async function lancerVisite(p, depart) {
    if (!p) return;
    // Rien ne reste ouvert par-dessus l'écran qu'on va montrer.
    if (fermerPalette) fermerPalette();
    const manque = visiteManque(p);
    if (manque) { expliquerManque(p, manque); return; }
    // La découverte se fait sur l'EXEMPLE : elle le charge d'abord. Les vrais dossiers ne bougent pas —
    // l'exemple vit à côté d'eux, et s'efface au premier vrai paquet.
    if (p.exemple && !(S.dossiers || []).some(d => d.demo)) {
      try { S = await chargerOuRetirerExemple(true); } catch (e) { toast(plainError(e), 'error'); return; }
      VISITES = null;
      render();
      toast(phraseExemple());
    }
    fermerAppelGuide();
    // Une visite lit le résumé des livres pendant qu'elle se déroule (l'exercice clos du garage, ses
    // dossiers tenus) : relu au lancement, jamais celui du démarrage — un exercice clôturé ou rouvert
    // depuis changerait sinon ce que les étapes montrent.
    await chargerQuestionsAttente(false);
    Visite.lancer(p, depart || 0);
  }
  // L'étape suivante des premiers pas, guidée : la même que celle que « À faire » nomme.
  function lancerPasSuivant() {
    const pp = lesPas();
    const e = pp.suivante;
    const v = e && visiteParId(PAS_VISITES[e.action]);
    if (v) lancerVisite(v); else navigate('#/guide');
  }
  async function actionDeVisite(id) {
    if (id === 'poser-cabinet') {
      lancerVisite(visiteParId('premiers-pas'));
    } else if (id === 'rester') {
      toast('Bonne exploration ! « Retirer l\'exemple », sur le bandeau du dossier d\'exemple ou dans les Réglages, le retire.');
    }
  }
  const navigate = hash => vers(hash);

  // Tes premiers pas (10.14.0) : lus sur l'état, jamais cochés à la main (`K.premiersPas`).
  const lesPas = () => K.premiersPas(S, {
    tenus: tenusConnus(), exempleCharge: (S.dossiers || []).some(d => d.demo)
  });
  // (1.370.0) Le dossier d'exemple en ligne : chargé s'il ne l'est pas (une demi-minute, qui se dit), puis ouvert sur sa
  // comptabilité — c'est là qu'il montre ce que le Cabinet fait.
  async function ouvrirExemple() {
    try {
      if (!(S.dossiers || []).some(d => d.demo)) { S = await chargerOuRetirerExemple(true); VISITES = null; toast(phraseExemple()); }
      const ex = (S.dossiers || []).find(d => d.demo);
      if (ex) vers(`#/dossier/${encodeURIComponent(ex.id)}`); else render();
    } catch (e) { toast(plainError(e), 'error'); render(); }
  }
  const PAS_ACTIONS = {
    decouverte: ['Charger le dossier d\'exemple', () => ouvrirExemple()],
    cabinet: ['Nommer mon cabinet', () => versReglages('pan-cabinet')],
    equipe: ['Inviter mon équipe', () => versReglages('pan-equipe')],
    clients: ['Ajouter un client…', () => newDossierForm()],
    saisie: ['Régler ma grille', () => versReglages('pan-saisie')],
    // (plateforme) Le livre de chaque dossier existe déjà : le premier geste est d'y saisir (C2).
    livre: ['Ouvrir sa saisie', () => ouvrirPremierLivre()]
  };
  function ouvrirPremierLivre() {
    const e = lesPas().etapes.find(x => x.id === 'travail');
    location.hash = e && e.dossierId ? '#/dossier/' + encodeURIComponent(e.dossierId) + '/comptabilite/saisie' : '#/dossiers';
  }
  const PAS_VISITES = { cabinet: 'nommer-cabinet', equipe: 'equipe', clients: 'ajouter-client', saisie: 'grille-saisie', livre: 'saisir-piece' };
  const ICONE_GUIDE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>';
  const ICONE_LECTURE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10.2 8.6l5 3.4-5 3.4z"/></svg>';
  const ICONE_COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const ICONE_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>';
  const ICONE_DECOUVRIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/></svg>';
  const ICONE_DEMARRER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>';
  // Le panneau complet des premiers pas : sur la page Dossiers VIDE, où il est le corps de l'écran.
  // Quand des dossiers existent, il se réduit à UNE ligne de « À faire » (la liste des clients ne se
  // mérite pas au défilement, 9.4.4) et la liste entière vit dans « Me guider ».
  // (plateforme, 1.87.4) Chaque « Me guider » porte le nom de son étape : trois boutons du même nom, un lecteur d'écran ne
  // disait pas où chacun mène (vu au clavier le 21/10/2026).
  // `vertEnTete` : l'en-tête porte déjà le vert de l'étape (U-11) — l'étape en cours ne le double pas.
  function premiersPasPanel(vertEnTete) {
    const p = lesPas();
    const suivante = p.suivante;
    return `<div class="panel premiers-pas">
      <h2>Tes premiers pas <span class="pp-compte">${p.faits} / ${p.total}</span></h2>
      <p class="small muted mb">Le Cabinet fait beaucoup de choses, mais elles s'enchaînent toujours dans le même ordre.
        Chaque étape se coche toute seule quand c'est fait ; celles marquées « facultatif » t'attendent sans te presser.</p>
      <ol class="pp-list">${p.etapes.map(e => {
        const a = PAS_ACTIONS[e.action];
        const encours = e === suivante;
        const guide = !e.fait && PAS_VISITES[e.action] && visiteParId(PAS_VISITES[e.action]) ? PAS_VISITES[e.action] : '';
        const libelle = a && a[0];
        return `<li class="${e.fait ? 'fait' : ''}${encours ? ' encours' : ''}">
          <span class="pp-marque">${e.fait ? '✓' : ''}</span>
          <span class="pp-txt"><strong>${esc(e.titre)}${e.facultatif && !e.fait ? ' <span class="pp-facult">facultatif</span>' : ''}</strong><span class="small muted">${esc(e.quoi)}</span></span>
          <span class="pp-go">${guide ? `<button type="button" class="pp-guide" data-pas-guide="${esc(guide)}" aria-label="Me guider : ${esc(e.titre)}" title="Je te montre où cliquer, étape par étape">${ICONE_GUIDE}Me guider</button>` : ''}${!e.fait && a
            ? `<button class="btn btn-sm ${encours && !vertEnTete ? 'btn-primary' : ''}" data-pas="${esc(e.action)}">${esc(libelle)}</button>` : ''}</span>
        </li>`;
      }).join('')}</ol></div>`;
  }
  function bindPremiersPas(root) {
    $$('[data-pas]', root).forEach(b => b.onclick = () => { const a = PAS_ACTIONS[b.dataset.pas]; if (a) a[1](); });
    $$('[data-pas-guide]', root).forEach(b => b.onclick = () => lancerVisite(visiteParId(b.dataset.pasGuide)));
  }
  // La ligne « Tes premiers pas » de « À faire », quand le portefeuille a déjà des dossiers.
  function lignePremiersPas() {
    const p = lesPas();
    if (!p.demarrage || !p.suivante) return null;
    return { id: 'premiers-pas', level: 'info', label: `Tes premiers pas — ${p.faits} sur ${p.total} : ${p.suivante.titre.charAt(0).toLowerCase() + p.suivante.titre.slice(1)}`,
      detail: p.suivante.quoi, count: 0, rows: [] };
  }

  // L'habillage que le moteur demande : la couleur et le dessin d'une visite, la suite, la fête.
  const iconeVisite = (coul, p) => {
    const propre = p && CV.iconeDe(p);
    const t = propre ? propre : '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>';
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${t}</svg>`;
  };
  function installerVisites() {
    Visite.installer({
      aller: hash => vers(hash),
      hash: () => location.hash || '#/dossiers',
      parcours: visiteParId,
      lancerSuite: p => lancerVisite(p),
      expliquer: el => CV.expliquer(el, { G }),
      zone: el => CV.zone(el),
      action: id => actionDeVisite(id),
      // Le jumeau de l'app entreprise : une liste vidée par une recherche ou un filtre se réaffiche
      // d'un clic depuis la bulle, au lieu de faire perdre la visite.
      remettre: '#reset-f',
      couleur: p => CV.couleurDe(p),
      icone: iconeVisite,
      progres: p => {
        if (!['premiers-pas', ...Object.values(PAS_VISITES)].includes(p.id)) return null;
        const pp = lesPas();
        return { titre: 'Tes premiers pas', fait: pp.faits, total: pp.total,
          // « 4 / 9 » au-dessus de « Tout est en place » se contredisait : ce qui reste est FACULTATIF
          // (la clé de secours avant le premier paquet, l'équipe, la grille), et la phrase le dit.
          texte: pp.suivante ? 'Prochaine étape : ' + pp.suivante.titre.charAt(0).toLowerCase() + pp.suivante.titre.slice(1) + '.'
            : pp.faits < pp.total ? `L'indispensable est fait : ${pl(pp.total - pp.faits, 'étape reste', 'étapes restent')} facultative${pp.total - pp.faits > 1 ? 's' : ''}, à faire le jour où ${pp.total - pp.faits > 1 ? 'elles serviront' : 'elle servira'}.`
              : 'Tout est en place : ton cabinet est prêt.' };
      },
      suites: p => {
        const et = visitesEtat();
        const pp = lesPas();
        const pas = pp.suivante && PAS_VISITES[pp.suivante.action];
        // Ce que l'écran RÉCLAME maintenant passe devant, même déjà appris : une ligne « Sans réponse »
        // attend son écriture, et la proposer derrière deux visites neuves la faisait oublier (26/09).
        let presse = [];
        try { presse = typeof p.pressee === 'function' ? (p.pressee() || []) : []; } catch (_) { presse = []; }
        const ids = [...presse, pas, ...(p.suite || [])].filter((id, i, a) => id && id !== p.id && a.indexOf(id) === i && visiteParId(id) && !visiteManque(visiteParId(id)));
        const neuves = ids.filter(id => presse.includes(id) || !et.faites[id]);
        return (neuves.length ? neuves : ids).slice(0, 3);
      },
      fete: p => p.type !== 'page' && !visitesEtat().faites[p.id],
      // L'étape où l'on en est, et le compte quand on le connaît (`Visite.pointDeReprise`).
      etape: (p, i, compte) => visitesPoser(e => { e.reprise = Object.assign({ id: p.id, i }, compte || {}); }),
      fini: p => {
        visitesPoser(e => { e.faites[p.id] = K.today(); if (e.reprise && e.reprise.id === p.id) e.reprise = null; });
        if (location.hash === '#/guide') render();
      },
      interrompu: (p, i, compte) => {
        visitesPoser(e => { e.reprise = Object.assign({ id: p.id, i: Math.max(0, i) }, compte || {}); });
        // Où la reprendre : « Guide-moi » de cet écran quand il la propose, sinon « Me guider » — la
        // découverte n'est que là (S-03, le jumeau de l'app entreprise).
        const g = Visite.guideDeLaPage(visites(), CV.cleDePage(location.hash), { cleDe: h => CV.cleDePage(h) });
        toast($('#guide-moi') && Visite.dansLeGuide(g, p.id)
          ? 'Visite mise en pause. Tu la reprends depuis « Guide-moi », en haut de cet écran, ou depuis « Me guider », dans le menu.'
          : 'Visite mise en pause. Tu la reprends quand tu veux depuis « Me guider », dans le menu.');
        if (location.hash === '#/guide') render();
      }
    });
  }

  // « Guide-moi » (10.14.1, S-03) — le jumeau de l'app entreprise, par le MÊME moteur
  // (`Visite.guideDeLaPage`, `Visite.menuDuGuide`) : dans l'en-tête de chaque écran, à la même place, la
  // liste de ce qu'on peut faire ICI — la visite de l'écran, chaque geste guidé pas à pas (ceux de
  // l'onglet ouvert d'abord), puis l'article qui l'explique et toutes les visites. Sur l'écran d'un
  // dossier, un geste ne se propose que s'il se fera dans CE dossier (`surLaPage`, cabvisites.js).
  // Un observateur le repose quand un écran redessine son en-tête — la fiche d'un dossier lit son livre
  // et réécrit `#view` après le routeur.
  const ICONE_GUIDE_MOI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>';
  function poserGuideMoi() {
    const view = $('#view');
    const head = view && view.querySelector('.page-head');
    if (!S || !head || head.querySelector('.guide-moi')) return;
    const cle = CV.cleDePage(location.hash);
    // « Me guider » EST la liste de toutes les visites : un bouton qui y mène depuis elle-même non.
    if (cle === 'guide') return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm guide-moi';
    b.id = 'guide-moi';
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.title = 'Ce qu\'on peut faire sur cet écran, montré pas à pas';
    b.innerHTML = ICONE_GUIDE_MOI + '<span>Guide-moi</span>';
    b.onclick = e => { e.stopPropagation(); ouvrirGuideMoi(b); };
    const actions = head.querySelector(':scope > .actions');
    if (actions) actions.insertBefore(b, actions.firstChild); else head.appendChild(b);
    // Un écran asynchrone pose son en-tête APRÈS le routeur : l'invitation attendait ce bouton.
    if (appelEnAttente && appelEnAttente === cle) { appelEnAttente = ''; appelGuide(); }
  }
  let guideObs = null;
  function surveillerGuideMoi() {
    const view = $('#view');
    if (guideObs || !view || !window.MutationObserver) return;
    guideObs = new MutationObserver(() => poserGuideMoi());
    guideObs.observe(view, { childList: true, subtree: true });
  }
  function ouvrirGuideMoi(bouton) {
    fermerAppelGuide();
    const cle = CV.cleDePage(location.hash);
    const et = visitesEtat();
    const ongletActif = barre => { const t = $(barre + ' button[data-tab].active'); return t ? t.dataset.tab : null; };
    const g = Visite.guideDeLaPage(visites(), cle, { cleDe: h => CV.cleDePage(h), ongletActif });
    // L'article suit l'onglet ouvert des Réglages (`G.articleDeLaPage`).
    const artId = G.articleDeLaPage ? G.articleDeLaPage(cle, ongletActif) : G.PAR_PAGE && G.PAR_PAGE[cle];
    const art = artId && G.ARTICLES.find(a => a.id === artId);
    const exemple = (S.dossiers || []).some(d => d.demo);
    const actions = Visite.menuDuGuide(g, {
      titrePage: g.page ? g.page.titre : 'Cet écran',
      lancer: (v, i) => lancerVisite(v, i),
      manque: v => visiteManque(v),
      fait: v => !!et.faites[v.id],
      // Une visite en pause se reprend à son étape (`Visite.pointDeReprise`, le même calcul que « Me guider »).
      reprise: v => (et.reprise && et.reprise.id === v.id ? Visite.pointDeReprise(v, et.reprise) : null),
      avertir: v => v.exemple && !exemple ? 'L\'exemple se charge d\'abord ; tes vrais dossiers ne bougent pas.' : '',
      // Le nom d'un onglet, tel qu'il est écrit dans sa barre — sans le compteur qui le suit.
      libelleOnglet: og => {
        const t = $(og.barre + ' button[data-tab="' + og.cle + '"]');
        return t ? [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() || og.cle : og.cle;
      },
      article: art ? { titre: art.t, ouvrir: () => navigate('#/aide/' + art.id) } : null,
      tout: () => navigate('#/guide')
    });
    RowMenu.ouvrir(bouton, actions, { classe: 'guide-menu', label: 'Guide-moi : ce qu\'on peut faire sur cet écran' });
  }

  // La première fois qu'on ouvre un écran, une invitation propose sa visite — trois fois au plus.
  // 10.14.1 (S-03) : elle s'ACCROCHE à « Guide-moi », par-dessus l'écran, au lieu de pousser l'écran de
  // travail (la bande d'avant faisait commencer la grille de saisie plus bas pendant ses trois
  // premières ouvertures), et elle apprend où la visite se retrouve. Pas de vert : le bouton principal
  // de l'écran reste le seul (U-11).
  const VISITE_PROPOSEE_MAX = 3;
  let appelEnAttente = '';
  // (plateforme) 1.144.0 — une seule proposition par ouverture du Cabinet, comme l'entreprise depuis la 1.129.0 (UX 3).
  let visiteProposeeIci = false;
  function fermerAppelGuide() {
    const a = document.getElementById('guide-appel');
    if (a) { if (typeof a._fermer === 'function') a._fermer(); else a.remove(); }
  }
  function appelGuide(reprise) {
    const cle = CV.cleDePage(location.hash);
    // (1.387.98, issue 6, CAB-16) Pas d'invitation sous une fenêtre ouverte : elle passerait derrière la question, ou la couvrirait.
    if (!S || Visite.enCours() || cle === 'guide' || cle === 'aide' || document.getElementById('ex-charge') || document.querySelector('#modal-root > *')) return;
    // (1.390.65) Au téléphone, l'invitation couvrait les chiffres de la fiche d'un dossier : comme dans l'app entreprise (DIR-16),
    // la visite reste à un toucher, dans « Guide-moi », et l'écran ne compte pas comme vu.
    if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) return;
    const p = visitePage(cle);
    const et = visitesEtat();
    if (!p || visiteManque(p) || !et.proposer || et.faites[p.id] || (!reprise && (et.vues[cle] || 0) >= VISITE_PROPOSEE_MAX)) return;
    if (visiteProposeeIci && !reprise) return;
    // Une page vide qui porte « Tes premiers pas » est déjà une invitation.
    // (1.194.0) Une proposition de client qui attend (`.cd-prop`) passe avant : l'invitation couvrait son « Accepter ».
    if ($('#view .premiers-pas, #view .cd-prop, #view .cab-neuf')) return;
    const bouton = $('#guide-moi');
    // Un écran asynchrone n'a pas encore son en-tête : l'invitation attend le bouton (`poserGuideMoi`).
    if (!bouton) { appelEnAttente = cle; return; }
    fermerAppelGuide();
    const coul = CV.couleurDe(p);
    const el = document.createElement('div');
    el.className = 'guide-appel' + (coul ? ' th-' + coul : '');
    el.id = 'guide-appel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'ga-t');
    el.innerHTML = `<span class="ga-fleche" aria-hidden="true"></span>
      <div class="ga-tete"><span class="ga-ico" aria-hidden="true">${ICONE_GUIDE}</span>
        <b id="ga-t">Première fois sur cet écran ?</b></div>
      <p class="ga-txt">${esc(p.resume || '')} Je te montre à quoi il sert et ce que fait chaque bouton, en ${esc(p.duree || 'une minute')}.</p>
      <div class="ga-actions"><button type="button" class="btn btn-sm ga-go" id="ga-go">${ICONE_LECTURE}Faire la visite</button>
        <button type="button" class="btn btn-ghost btn-sm" id="ga-non" title="Ne plus me proposer la visite de cet écran">Plus tard</button></div>
      <p class="ga-note">Tu la retrouves dans « Guide-moi », avec tout ce qu'on peut faire ici.
        <button type="button" class="ga-jamais" id="ga-jamais">Ne plus me proposer de visites</button></p>`;
    document.body.appendChild(el);
    typographie(el);
    const scroller = $('#view');
    const depart = scroller ? scroller.scrollTop : 0;
    // Le curseur que la personne avait (la case « Pièce » de la saisie) : « Plus tard » le lui rend, au lieu de le perdre
    // avec le bouton qui disparaît.
    let retour = null;
    el.addEventListener('mousedown', () => { retour = document.activeElement; }, true);
    // Sous le bouton, calée sur son bord droit, la flèche sur son milieu ; jamais hors de l'écran.
    const placer = () => {
      const r = bouton.getBoundingClientRect();
      if (!r.width || !document.body.contains(bouton)) { fermer(); return; }
      // (issue 3, C5) Dans le coin bas droit, comme dans l'entreprise : sous « Guide-moi », elle couvrait le premier écran.
      // « Guide-moi » s'allume tant qu'elle est là : elle dit toujours où se trouve la visite.
      el.classList.add('ga-coin'); bouton.classList.add('guide-moi-signale');
    };
    // Le premier geste ailleurs la referme : on s'est mis au travail.
    const dehors = e => { if (!el.contains(e.target)) fermer(); };
    const clavier = e => { if (e.key !== 'Escape' || document.querySelector('#modal-root > *')) return; const dedans = el.contains(document.activeElement); e.stopPropagation(); fermer(); if (dedans) bouton.focus(); };
    const defile = () => { if (!scroller || Math.abs(scroller.scrollTop - depart) > 4) fermer(); };
    function fermer() {
      el.remove();
      bouton.classList.remove('guide-moi-signale');
      document.removeEventListener('mousedown', dehors, true);
      document.removeEventListener('keydown', clavier, true);
      window.removeEventListener('resize', placer);
      if (scroller) scroller.removeEventListener('scroll', defile);
    }
    el._fermer = fermer;
    placer();
    if (!reprise) visitesPoser(e => { e.vues[cle] = (e.vues[cle] || 0) + 1; });
    visiteProposeeIci = true;
    document.addEventListener('mousedown', dehors, true);
    document.addEventListener('keydown', clavier, true);
    window.addEventListener('resize', placer);
    if (scroller) scroller.addEventListener('scroll', defile);
    $('#ga-go', el).onclick = () => { fermer(); lancerVisite(p); };
    $('#ga-jamais', el).onclick = () => {
      visitesPoser(e => { e.proposer = false; });
      fermer();
      toast('Plus de proposition de visite. Les visites restent dans « Guide-moi » ; la case de « Me guider » les rallume.');
    };
    $('#ga-non', el).onclick = () => {
      visitesPoser(e => { e.vues[cle] = VISITE_PROPOSEE_MAX; }); fermer();
      if (retour && retour !== document.body && document.body.contains(retour)) retour.focus();
    };
  }

  // La page « Me guider » : où j'en suis, LE prochain geste (un seul vert), les grands départs, chaque
  // famille avec ses visites, et chaque écran.
  let guideQ = '';
  function drawGuide(view) {
    const et = visitesEtat();
    const toutes = visites();
    const gestes = toutes.filter(v => v.type !== 'page');
    const pages = toutes.filter(v => v.type === 'page');
    const nbFaites = toutes.filter(v => et.faites[v.id]).length;
    const reprise = et.reprise && visiteParId(et.reprise.id);
    // Où la visite reprendra, et ce qu'on en sait (`Visite.pointDeReprise`, la même que SkanFact).
    const rep = reprise ? Visite.pointDeReprise(reprise, et.reprise) : null;
    const repriseI = rep ? rep.i : 0;
    const exemple = (S.dossiers || []).some(d => d.demo);
    const pp = lesPas();
    const pas = pp.suivante && visiteParId(PAS_VISITES[pp.suivante.action]);
    const pasPret = !!(pas && !visiteManque(pas));
    const prochain = reprise
      ? { etiq: 'En pause', label: 'Reprendre', titre: reprise.titre, sous: rep.note ? `${rep.texte} — ${rep.note}` : rep.texte, run: () => lancerVisite(reprise, repriseI) }
      : pasPret
          ? { etiq: 'Prochaine étape', label: 'Me guider', titre: pas.titre, sous: `Premier pas ${pp.etapes.indexOf(pp.suivante) + 1} sur ${pp.total} · ${pas.duree}`, run: () => lancerVisite(pas) }
          : null;
    const titreHero = reprise ? 'Reprends ta visite là où tu l\'as laissée'
      : pp.demarrage ? 'Continue tes premiers pas' : 'Tu as les bases — explore à ton rythme';
    const anneauPas = pp.demarrage;
    const aFait = anneauPas ? pp.faits : nbFaites;
    const aTotal = anneauPas ? pp.total : toutes.length;
    const aQuoi = anneauPas ? 'premiers pas' : 'visites faites';
    const pct = aTotal ? aFait / aTotal : 0;
    const R = 52, CIRC = 2 * Math.PI * R;
    const statut = v => et.faites[v.id] ? '<span class="g-etat fait">Fait</span>'
      : reprise && reprise.id === v.id ? `<span class="g-etat encours">En pause · ${rep.sur ? `${rep.num}/${rep.sur}` : `étape ${rep.num}`}</span>` : '';
    const libelle = v => et.faites[v.id] ? 'Refaire' : reprise && reprise.id === v.id ? 'Recommencer' : 'Commencer';
    const bouton = v => {
      const m = visiteManque(v);
      if (!m) return `<button type="button" class="btn btn-sm" data-visite="${esc(v.id)}">${libelle(v)}</button>`;
      const avant = visitePossibleAvant(v);
      return avant
        ? `<button type="button" class="btn btn-sm" data-visite="${esc(avant.id)}" title="${esc(m.texte)}">D'abord : ${esc(avant.titre.charAt(0).toLowerCase() + avant.titre.slice(1))}</button>`
        : `<button type="button" class="btn btn-sm" disabled title="${esc(m.texte)}">${libelle(v)}</button>`;
    };
    const cherche = v => esc(K.sansAccents([v.titre, v.resume, (v.mots || []).join(' ')].join(' ')));
    const manqueDe = v => { const m = visiteManque(v); return m ? `<span class="small g-manque">Pas encore : ${esc(m.texte.charAt(0).toLowerCase() + m.texte.slice(1))}</span>` : ''; };
    const ligne = v => `<li class="g-ligne${et.faites[v.id] ? ' faite' : ''}" data-cherche="${cherche(v)}">
        <span class="g-l-ico" aria-hidden="true">${et.faites[v.id] ? ICONE_COCHE : reprise && reprise.id === v.id ? ICONE_PAUSE : ICONE_LECTURE}</span>
        <span class="g-txt"><b>${esc(v.titre)}</b><span class="small muted">${esc(v.resume || '')}</span>${manqueDe(v)}</span>
        <span class="g-duree">${esc(v.duree || '')}</span>${statut(v)}${bouton(v)}</li>`;
    const themes = CV.THEMES.filter(t => t.id !== 'pages' && t.id !== 'demarrer').map(t => {
      const liste = gestes.filter(v => v.theme === t.id);
      if (!liste.length) return '';
      const faites = liste.filter(v => et.faites[v.id]).length;
      return `<section class="g-theme th-${esc(t.couleur)}" id="g-${esc(t.id)}" data-g-theme>
        <header class="g-th-tete"><span class="g-th-ico">${iconeVisite(t.couleur, t)}</span>
          <span class="g-th-t"><h2>${esc(t.titre)}</h2><span>${esc(t.sous)}</span></span>
          <span class="g-th-n" title="${esc(`${faites} ${faites > 1 ? 'visites faites' : 'visite faite'} sur ${liste.length}`)}">${faites}<small> / ${liste.length}</small></span></header>
        <span class="g-th-barre" aria-hidden="true"><i style="width:${Math.round(faites / liste.length * 100)}%"></i></span>
        <ul class="g-liste">${liste.map(ligne).join('')}</ul></section>`;
    }).join('');
    const pagesFaites = pages.filter(v => et.faites[v.id]).length;
    const gestesFaits = gestes.filter(v => et.faites[v.id]).length;
    view.innerHTML = `
      <div class="page-head"><h1>Me guider</h1>
        <div class="actions"><button type="button" class="btn" id="g-aide">Ouvrir l'Aide</button></div></div>
      <section class="g-hero">
        <div class="g-hero-txt"><span class="g-sur">Ton guide</span>
          <h2>${esc(titreHero)}</h2>
          <p>Chaque visite te montre où cliquer, sur ton vrai écran, et attend que tu l'aies fait. Pendant une visite, tu peux cliquer partout, faire une pause avec la croix, et reprendre ici.</p>
          ${prochain ? `<div class="g-prochain"><span class="g-pr-t"><span class="g-pr-etiq">${esc(prochain.etiq)}</span><b>${esc(prochain.titre)}</b><span class="small muted">${esc(prochain.sous)}</span></span>
            <button type="button" class="btn btn-primary" id="${reprise ? 'g-reprendre' : 'g-prochain'}">${ICONE_LECTURE}${esc(prochain.label)}</button></div>` : ''}</div>
        <div class="g-hero-mesure"><div class="g-anneau" role="img" aria-label="${esc(`${aFait} sur ${aTotal} : ${aQuoi}`)}">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="g-an-fond" cx="60" cy="60" r="${R}"/><circle class="g-an-plein" cx="60" cy="60" r="${R}" style="--circ:${CIRC.toFixed(1)};--off:${(CIRC * (1 - pct)).toFixed(1)}"/></svg>
          <span class="g-an-t"><b>${aFait}<small> / ${aTotal}</small></b><span>${aQuoi}</span></span></div>
          <ul class="g-chiffres">
            <li><b>${gestesFaits}<small> / ${gestes.length}</small></b><span>${gestes.length > 1 ? 'gestes guidés réussis' : 'geste guidé réussi'}</span></li>
            <li><b>${pagesFaites}<small> / ${pages.length}</small></b><span>${pages.length > 1 ? 'écrans découverts' : 'écran découvert'}</span></li>
          </ul></div>
      </section>
      ${pp.demarrage ? premiersPasPanel(!!prochain) : ''}
      <div class="g-cartes" id="g-demarrer" data-g-theme>
        ${gestes.filter(v => v.theme === 'demarrer').map(v => {
          const coul = CV.couleurDe(v);
          const lib = v.exemple && !exemple ? 'Charger l\'exemple et ' + libelle(v).toLowerCase() : libelle(v);
          return `<div class="g-carte${coul ? ' th-' + coul : ''}${et.faites[v.id] ? ' faite' : ''}" data-cherche="${cherche(v)}">
            <div class="g-carte-t"><span class="g-carte-ico">${v.exemple ? ICONE_DECOUVRIR : ICONE_DEMARRER}</span>
              <span class="g-duree">${esc(v.duree)}</span></div>
            <b class="g-carte-titre">${esc(v.titre)}</b>
            <p class="small">${esc(v.resume)}</p>${statut(v)}
            ${visiteManque(v) ? bouton(v) : `<button type="button" class="btn btn-sm" data-visite="${esc(v.id)}">${esc(lib)}</button>`}</div>`;
        }).join('')}
      </div>
      <div class="help-search g-cherche"><span class="hs-champ"><svg class="hs-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.2-4.2"/></svg>
        <input type="search" id="guide-q" placeholder="Je veux… (saisir une pièce, relancer un client, déclarer la TVA)" autocomplete="off" spellcheck="false" value="${esc(guideQ)}"></span>
        <div class="help-count small muted" id="guide-n" hidden></div></div>
      <div class="g-themes">${themes}</div>
      <section class="panel g-pages-sec" id="g-pages" data-g-theme>
        <div class="g-reu-tete"><h2>Chaque écran, en une minute</h2><span class="g-reu-n">${pagesFaites} sur ${pages.length}</span></div>
        <p class="small muted">À quoi il sert, et ce que fait chacun de ses boutons.</p>
        <ul class="g-pages">${pages.map(v => { const m = visiteManque(v); const c = CV.couleurDe(v); return `<li data-cherche="${cherche(v)}">
          <button type="button" class="g-page${c ? ' th-' + c : ''}${et.faites[v.id] ? ' fait' : ''}" data-visite="${esc(v.id)}"${m ? ` disabled title="${esc(m.texte)}"` : ` title="${esc(v.resume || '')}"`}>${et.faites[v.id] ? ICONE_COCHE : ''}${esc(v.titre)}</button></li>`; }).join('')}</ul>
      </section>
      <label class="check g-proposer"><input type="checkbox" id="guide-proposer" ${et.proposer ? 'checked' : ''}>
        <span>Me proposer la visite d'un écran quand je l'ouvre pour la première fois</span></label>`;
    // Le vert du héros porte LE prochain geste ; les cartes et les lignes n'en portent aucun (U-11).
    if (prochain) ($('#g-reprendre', view) || $('#g-prochain', view)).onclick = prochain.run;
    $$('[data-visite]', view).forEach(b => b.onclick = () => lancerVisite(visiteParId(b.dataset.visite)));
    bindPremiersPas(view);
    $('#g-aide', view).onclick = () => { location.hash = '#/aide'; };
    $('#guide-proposer', view).onchange = e => visitesPoser(x => { x.proposer = e.target.checked; if (e.target.checked) x.vues = {}; });
    // Chercher ne redessine rien : on montre ou on cache des lignes déjà là (la frappe reste).
    const q = $('#guide-q', view), n = $('#guide-n', view);
    const filtrer = () => {
      guideQ = q.value;
      const mots = K.sansAccents(q.value.trim()).split(/\s+/).filter(Boolean);
      let vus = 0;
      $$('[data-cherche]', view).forEach(li => { const ok = mots.every(m => li.dataset.cherche.includes(m)); li.hidden = !ok; if (ok) vus++; });
      $$('[data-g-theme]', view).forEach(sec => { sec.hidden = mots.length > 0 && !$$('[data-cherche]', sec).some(li => !li.hidden); });
      n.hidden = !mots.length;
      n.innerHTML = vus ? esc(`${pl(vus, 'visite')} pour « ${q.value.trim()} »`)
        : `Aucune visite pour « ${esc(q.value.trim())} ». <a href="#/aide" id="guide-aide">Chercher dans l'Aide →</a>`;
      const a = $('#guide-aide', view);
      if (a) a.onclick = ev => { ev.preventDefault(); aideQ = q.value.trim(); location.hash = '#/aide'; };
    };
    q.oninput = filtrer;
    if (guideQ) filtrer();
  }

  // ---------- recherche rapide (Cmd+K) ----------
  //
  // La palette vit à z-index 60 dans la feuille partagée, sous les fenêtres (400). Elle s'ouvrait quand même — DERRIÈRE — et prenait
  // le clavier avec `focus()` : la frappe suivante partait dans un champ invisible. Rien à l'écran,
  // rien en console, et le comptable en concluait que l'application était bloquée. C'est le
  // symptôme exact de la 5.2.2, réintroduit par une palette neuve.
  //
  // Ce garde ne vaut que dans un sens : il refuse d'ouvrir la palette sous une fenêtre. L'autre sens
  // — une fenêtre qui s'ouvre pendant que la palette est là — est tenu par `modal()`, qui la referme.
  function palettePossible() {
    return !$('#palette-root')
      && !$('#modal-root').children.length;
  }

  function openPalette() {
    if (!palettePossible()) return;
    fermerAppelGuide();
    const root = document.createElement('div');
    root.id = 'palette-root';
    // (1.390.141, N6) Au téléphone, l'invite tient dans la case (« … ou ta » était coupée) et le pied ne parle pas de
    // touches qu'un écran tactile n'a pas.
    const palTel = matchMedia('(max-width: 760px)').matches;
    const palDoigt = palTel || matchMedia('(pointer: coarse)').matches; // (02/01/2027) une tablette non plus n'a ni « Échap » ni flèches
    root.innerHTML = `<div class="palette">
      ${palDoigt ? '<button type="button" class="pal-fermer" aria-label="Fermer la recherche">✕</button>' : ''}
      <input type="text" id="pal-q" placeholder="${palTel ? 'Un dossier, une pièce, une action…' : 'Chercher un dossier, une pièce reçue, ou taper une action…'}" autocomplete="off" spellcheck="false" aria-label="Chercher un dossier, une pièce reçue, ou une action">
      <div class="results" id="pal-res"></div>
      <div class="hint">${palDoigt ? 'Touche un résultat pour l\'ouvrir' : '↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer'}</div></div>`;
    document.body.appendChild(root);
    const close = () => { root.remove(); document.removeEventListener('keydown', onKey, true); fermerPalette = null; };
    if (palDoigt) root.querySelector('.pal-fermer').onclick = close; // (1.390.389) pas de touche Échap sur un téléphone
    let sel = 0, items = [];
    // (1.390.109, revue du 30/11, ENT2-1) Les entreprises de la personne et ses autres cabinets, comme le menu « Le cabinet » :
    // « Ctrl K » et le nom de sa société répondaient « Rien ne correspond ». Lus au serveur à l'ouverture.
    let ailleurs = [];

    // Chaque entrée dit ce qu'elle EST (U-07) : un réglage étiqueté « action » faisait croire que
    // taper « tva » lançait quelque chose.
    const actions = [
      { kind: 'action', main: 'Ajouter un client…', go: () => newDossierForm() },
      { kind: 'page', main: 'Relances', go: () => { location.hash = '#/relances'; } },
      { kind: 'page', main: 'Échéances', go: () => { location.hash = '#/echeances'; } },
      // (1.390.240, essai B point 84) Le nom du menu (« Export des écritures ») : « export des écritures » ne trouvait rien.
      { kind: 'page', main: 'Export des écritures', sub: 'Le cabinet › tous les clients d\'un mois, en un fichier pour ton logiciel',
        text: 'export exporter ecritures regrouper cabinet mois tous les clients un fichier logiciel sage ciel import', go: () => { location.hash = '#/ecritures'; } },
      { kind: 'page', main: 'Tableau de bord', text: 'tableau de bord avancement production portefeuille', go: () => { location.hash = '#/production'; } },
      // Un réglage par PANNEAU, engendré depuis REG_PANNEAUX : taper « clé de secours » mène au
      // panneau Sécurité, pas en haut d'une page. Une liste écrite à la main se périmerait au
      // prochain découpage — c'est exactement ce qui est arrivé côté entreprise en 7.30.0.
      ...Object.keys(REG_PANNEAUX).map(id => ({
        kind: 'réglage', main: `Réglages → ${REG_PANNEAUX[id].titre}`,
        text: K.sansAccents('reglages ' + REG_PANNEAUX[id].titre + ' ' + REG_PANNEAUX[id].mots),
        go: () => versReglages(id)
      })),
      { kind: 'page', main: 'Aide', go: () => { location.hash = '#/aide'; } },
      { kind: 'page', main: 'Me guider', text: 'visite guidee guide apprendre tutoriel decouvrir', go: () => { location.hash = '#/guide'; } },
      // Les visites guidées (10.14.0) : chacune se lance d'ici, par ses mots — « relancer », « tva »,
      // « clé de secours ». Celles qui n'ont encore rien à montrer ne se proposent pas.
      ...visites().filter(v => v.type !== 'page' && !visiteManque(v)).map(v => ({
        kind: 'visite', main: v.titre, sub: v.resume,
        text: K.sansAccents([v.titre, v.resume, (v.mots || []).join(' ')].join(' ')),
        go: () => lancerVisite(v)
      }))
    ];
    // Le dossier OUVERT, lu dans l'adresse au moment où la palette s'ouvre : c'est de lui qu'on
    // parle quand on tape « balance » sur sa fiche.
    const ouvert = (/^#\/dossier\/([^/]+)/.exec(location.hash) || [])[1];
    const courantId = ouvert ? decodeURIComponent(ouvert) : null;
    const ecransPalette = Object.fromEntries(Object.keys(ONGLETS_COMPTA).map(k => [k, { label: ONGLETS_COMPTA[k], mots: MOTS_COMPTA[k] || '' }]));
    // Les ARTICLES d'Aide (10.12.0, vu au test humain) : « rapprochement » ne rendait que l'écran
    // Banque — jamais l'article qui explique comment on rapproche. La palette de l'app entreprise
    // les liste depuis toujours ; celle du Cabinet jamais (le jumeau manquant, 7.3.0). On cherche
    // dans le titre, le sous-titre ET le corps sans ses balises — « lettrage » n'est dans aucun
    // titre —, on classe (titre, puis sous-titre, puis corps : 7.27.0), et on en garde quatre :
    // la palette montre d'abord ce qu'on OUVRE, l'explication vient après.
    // (1.332.0) Par la recherche de l'Aide (aideTrouves) : deux recherches sur les mêmes articles finissaient par dire deux
    // choses, et celle d'ici ne trouvait rien à une question tapée en français (« comment lettrer un acompte »).
    const aidesPour = brut => (window.AideRecherche && window.AideRecherche.mots(brut).length ? aideTrouves(brut).slice(0, 4) : [])
      .map(a => ({ kind: 'aide', main: a.t, sub: a.s, go: () => { aideQ = ''; location.hash = '#/aide/' + a.id; } }));

    // (1.390.385, N40) « J'ai reçu un chèque de 10 408,264, c'est qui ? » : la palette ne cherchait que dans le dossier ouvert,
    // souvent pas le bon. Un montant, un numéro de pièce ou le nom d'un tiers se cherche dans les livres de tous les dossiers,
    // une fois la frappe posée. Un montant sans décimales vaut pour sa partie entière, comme dans la recherche d'un livre.
    let trouvees = { q: '', liste: [], plus: false }, minuterie = 0;
    const seCherche = brut => brut.length >= (/\d/.test(brut) ? 3 : 4);
    const chercherPartout = () => {
      clearTimeout(minuterie);
      minuterie = setTimeout(async () => {
        const brut = root.isConnected ? $('#pal-q', root).value.trim() : '';
        if (!seCherche(brut) || brut === trouvees.q || brut.length > 80) return;
        const n = KC.nombreStrict(brut.replace(/\s*(dt|tnd)\.?$/i, '')), m = Number.isFinite(n) && n ? Math.round(Math.abs(n) * 1000) : null;
        const r = await api.chercherEcritures(brut, m, !/[.,]\d/.test(brut)).catch(() => null);
        if (!root.isConnected || $('#pal-q', root).value.trim() !== brut) return;
        trouvees = { q: brut, liste: (r && r.ecritures) || [], plus: !!(r && r.plus), panne: !r };
        draw();
      }, 300);
    };

    function draw() {
      const brut = $('#pal-q', root).value.trim();
      const q = brut.toLowerCase();
      const tousLesDossiers = K.dossierList(S, null, { q, withArchived: true });
      const rows = tousLesDossiers.slice(0, 30).map(r => ({
        kind: 'dossier', main: r.name,
        sub: [r.matricule, r.missingCount ? pl(r.missingCount, 'mois', 'mois') + ' manquant' + (r.missingCount > 1 ? 's' : '') : ''].filter(Boolean).join(' · '),
        go: () => { location.hash = '#/dossier/' + encodeURIComponent(r.id); }
      }));
      // Les écrans de comptabilité, en couples client + écran : « balance » sur une fiche ouvre SA
      // balance, « béji balance » celle de Béji. Un écran du livre sur un dossier dont on SAIT qu'il
      // n'a pas de livre le dit : l'adresse le ramènerait au livre-journal, où le bouton qui crée le
      // livre attend.
      const ecrans = K.paletteCompta(brut, ecransPalette, S.dossiers, courantId).map(p => {
        const sansLivre = p.dossierId === livresState.dossierId && livresState.livreEtat === 'absent' && !ONGLETS_SANS_LIVRE.includes(p.ecran);
        return {
          kind: 'écran', main: `${ONGLETS_COMPTA[p.ecran]} — ${p.dossierNom}`,
          sub: sansLivre ? 'Comptabilité › s\'ouvre une fois son livre créé' : `Comptabilité › ${groupeCompta(p.ecran).label}`,
          go: () => { location.hash = adresseCompta({ id: p.dossierId }, p.ecran); }
        };
      });
      // On cherche aussi dans les synonymes : « backup », « token », « cle de secours » ne figurent
      // dans aucun libellé, et deux réponses vides suffisent à faire croire que la palette ne
      // connaît pas l'application.
      const qa = K.sansAccents(brut);
      const acts = actions.filter(a => !qa || K.sansAccents(a.main).includes(qa) || (a.text || '').includes(qa));
      // (1.387.97, issue 6, CAB-5) Les pièces reçues À CLASSER, déjà lues pour la barre (`piecesLues`), par la même recherche
      // que la page Pièces reçues (`pieceCorrespond`) : la pièce s'ouvre elle-même, dans son dossier. Les écritures et les
      // pièces classées ne sont pas en mémoire : l'état vide le dit pour elles.
      const pieces = qa ? (piecesLues.pieces || []).filter(pc => (S.dossiers || []).some(x => x.id === pc.entreprise) && pieceCorrespond(pc, brut)).slice(0, 8).map(pc => ({
        kind: 'pièce', main: (pc.fichier && pc.fichier.nom) || 'Pièce reçue',
        sub: `Pièces reçues · ${((S.dossiers || []).find(x => x.id === pc.entreprise) || {}).name || ''}`,
        go: () => {
          Object.assign(pieceState, { onglet: 'aclasser', sel: pc.id, q: '', filtre: 'tout' });
          pieceState.replies.delete(pc.entreprise);
          vers(`#/pieces/${encodeURIComponent(pc.entreprise)}`);
        }
      })) : [];
      const autresEspaces = qa ? ailleurs.filter(x => K.sansAccents(`${x.main} ${x.text}`.toLowerCase()).includes(qa.toLowerCase())) : [];
      // (1.390.139, CP-14) Un montant (« 1412,945 ») ou une référence de pièce (« FA-2026 ») se cherche dans les écritures :
      // la palette le propose pour le dossier ouvert, et ne répond plus par des articles d'aide sans rapport.
      const commePiece = /\d/.test(brut) && !/[a-zà-ÿ]{4,}/i.test(brut);
      const dOuvert = courantId ? (S.dossiers || []).find(x => x.id === courantId) : null;
      const dansEcritures = commePiece && dOuvert ? [{ kind: 'écritures', main: `Chercher « ${brut} » dans les écritures`, sub: `${dOuvert.name} · Consulter › Recherche`,
        go: () => { rechState.q = brut; location.hash = adresseCompta(dOuvert, 'recherche'); } }] : [];
      // (1.390.385, N40) Les écritures de TOUS les dossiers, lues au serveur (`chercherPartout`) : au bout de la liste, elles
      // arrivent après la frappe et ne poussent rien sous la ligne choisie.
      const partout = trouvees.q === brut ? trouvees.liste.map(x => ({ kind: 'écriture', main: [x.piece, x.tiers || x.libelle, `${montant(Number(x.total) / 1000)} DT`].filter(Boolean).join(' · '),
        sub: `${x.dossier} · ${fmtJour(x.date)}${x.statut === 'brouillard' ? ' · au brouillard' : ''}`,
        go: () => { rechState.q = brut; rechState.journal = ''; rechState.statut = ''; location.hash = `#/dossier/${encodeURIComponent(x.entreprise)}/comptabilite/recherche/${String(x.date).slice(0, 4)}`; } })) : [];
      items = ecrans.concat(rows, pieces, autresEspaces, acts, qa && !commePiece ? aidesPour(brut) : [], partout);
      items.splice(ecrans.length + rows.length, 0, ...dansEcritures);
      if (sel >= items.length) sel = Math.max(0, items.length - 1);
      $('#pal-res', root).innerHTML = items.length
        ? items.map((x, i) => `<div class="res ${i === sel ? 'sel' : ''}" data-i="${i}">
            <span class="kind">${esc(x.kind)}</span><span class="main">${esc(x.main)}</span>
            ${x.sub ? `<span class="sub">${esc(x.sub)}</span>` : ''}</div>`).join('')
        // (1.379.0 ; 1.387.97, issue 6, CAB-5) La palette cherche les clients, les gestes et les pièces à classer ; une écriture
        // ou une pièce déjà classée se cherche dans son dossier : l'état vide le dit, au lieu de laisser croire qu'elle n'existe pas.
        : `<div class="res" id="pal-rien"><span class="main muted" style="white-space:normal">${seCherche(brut) && trouvees.q !== brut ? 'Je cherche dans les livres de tes dossiers…'
          : `Rien ne correspond${seCherche(brut) && !trouvees.panne ? ', dans tes dossiers ni dans leurs livres' : ''}. Un mot d'un libellé se cherche dans son dossier : Consulter › Recherche ; une pièce déjà classée, dans le classeur du dossier.`}</span></div>`;
      if (partout.length && trouvees.plus) $('#pal-res', root).insertAdjacentHTML('beforeend', '<div class="res"><span class="main muted">D\'autres écritures correspondent : précise le montant ou le numéro.</span></div>');
      $$('.res[data-i]', root).forEach(el => {
        el.onclick = () => { const x = items[Number(el.dataset.i)]; close(); if (x) x.go(); };
      });
      // (1.388.62, issue 24, CAB2-10) La ligne choisie au clavier reste à l'écran : sans ça, Entrée ouvrait un dossier jamais
      // affiché. Et une recherche qui en trouve plus que la liste n'en montre le dit.
      const choisie = $('.res.sel', root);
      if (choisie && choisie.scrollIntoView) choisie.scrollIntoView({ block: 'nearest' });
      if (tousLesDossiers.length > rows.length) $('#pal-res', root).insertAdjacentHTML('beforeend', `<div class="res" id="pal-plus"><span class="main muted">${pl(tousLesDossiers.length, 'dossier')} correspondent, ${rows.length} montrés : affine ta recherche.</span></div>`);
    }
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
      if (e.key === 'Enter') { e.preventDefault(); const x = items[sel]; close(); if (x) x.go(); }
    };
    document.addEventListener('keydown', onKey, true);
    fermerPalette = close;                // la seule prise depuis l'extérieur : `modal()` s'en sert
    root.addEventListener('mousedown', e => { if (e.target === root) close(); });
    $('#pal-q', root).oninput = () => { sel = 0; draw(); chercherPartout(); };
    draw();
    $('#pal-q', root).focus();
    void api.entrees().then(x => {
      if (!root.isConnected || !x) return;
      const ici = new URLSearchParams(location.search).get('c');
      ailleurs = [
        ...(x.entreprises || []).map(e => ({ kind: 'entreprise', main: e.name, sub: 's\'ouvre dans SkanFact', text: 'entreprise societe ouvrir', go: () => location.assign(`/v10/?e=${encodeURIComponent(e.id)}`) })),
        ...(x.cabinets || []).filter(c => c.id !== ici).map(c => ({ kind: 'cabinet', main: c.name, sub: 'un autre cabinet', text: 'cabinet ouvrir', go: () => location.assign(`/v10/cabinet/?c=${encodeURIComponent(c.id)}`) })),
      ];
      if ($('#pal-q', root).value.trim()) draw();
    }).catch(() => {});
  }

  // ---------- aide (refondue en 7.28.0) ----------
  //
  // Avant : les huit articles dépliés l'un sous l'autre sur une seule page, sans sous-titres, sans
  // recherche, sans un seul lien vers l'application. Cinq écrans de prose grise où l'on ne savait
  // ni ce qu'il y avait, ni où l'on en était. C'est le premier contact d'un comptable avec
  // SkanFact, et l'app entreprise venait d'être refaite : celle-ci ne pouvait pas rester ainsi.
  //
  // Maintenant : un plan de huit cartes colorées, une recherche qui traverse le corps des articles,
  // et un article qui dit d'où il vient, ce qu'il contient et où il mène. Les classes sont celles
  // de la feuille PARTAGÉE (`.help-…`, `.th-…`) : c'est le même langage visuel que chez le client,
  // et surtout pas un second jeu de règles qui dériverait (règle 6.8.0 sur les collisions de noms).
  let aideQ = '';
  const aideIcone = a => `<svg viewBox="0 0 24 24" aria-hidden="true">${a.icon || ''}</svg>`;

  // (1.332.0) La recherche de l'Aide est celle de l'entreprise (modules/socle/aide/recherche.js) : on tape une QUESTION —
  // les petits mots ne cherchent rien, un mot se cherche par sa racine (« lettrer » trouve « lettrage »), et un article qui
  // n'a qu'une partie des mots se propose après ceux qui les ont tous. Celle d'ici exigeait chaque mot : « comment valider
  // une écriture » ne trouvait rien. Les accents restent ignorés (10.12.0, U-08).
  const champsAide = a => ({ titre: a.t, sous: a.s || '', corps: a.d || '' });
  const RA = () => window.AideRecherche;
  function aideTrouves(q) {
    return RA().filtre(G.ARTICLES, q, champsAide);
  }

  const aideCarte = a => `<button class="help-art grande ${esc(a.couleur || '')}" data-art="${esc(a.id)}">
      <span class="ht"><span class="ha-ico">${aideIcone(a)}</span>${esc(a.t)}</span>
      <span class="hs">${esc(a.s || '')}</span></button>`;

  // Le chemin d'un écran VIDE vers l'article qui l'explique (10.12.0, U-08) : c'est le jour où
  // l'écran est vide qu'on a le plus besoin de l'article — et la bulle de son titre n'existe pas
  // encore, puisque le titre n'apparaît qu'avec la première ligne.
  const lienArticle = id => {
    const a = G.ARTICLES.find(x => x.id === id);
    return a ? `<a class="lien-aide" href="#/aide/${esc(id)}">Comment ça marche : « ${esc(a.t)} » →</a>` : '';
  };

  // Le geste qui finit un article (7.27.0 côté entreprise, 7.28.0 ici). Un écran de comptabilité
  // n'a pas d'adresse à lui seul : il vit dans CHAQUE dossier. Le geste mène donc à celui du dossier
  // ouvert en dernier — en le nommant, pour qu'on sache où l'on va — et, quand aucun ne l'a été, fait
  // choisir le dossier plutôt que d'en deviner un (10.12.0, U-08).
  function gesteAide(g) {
    const pourquoi = '<span class="small muted">On lit une explication pour faire quelque chose.</span>';
    if (g.ecran) {
      const d = (S.dossiers || []).find(x => x.id === livresState.dossierId && !x.archived);
      // Un écran du livre sur un dossier qui n'en a pas : le bouton ne promet pas un écran que
      // l'adresse ramènerait au livre-journal — il mène à la comptabilité, où l'on crée le livre.
      if (d && livresState.livreEtat === 'absent' && !ONGLETS_SANS_LIVRE.includes(g.ecran)) {
        return `<button class="btn btn-primary" data-ecran="journal" data-dossier="${esc(d.id)}">Ouvrir la comptabilité ${esc(K.de(d.name))}</button>
          <span class="small muted">${esc(ONGLETS_COMPTA[g.ecran] || '')} s'ouvre une fois son livre créé : le bouton qui le crée est en tête de sa comptabilité.</span>`;
      }
      if (d) return `<button class="btn btn-primary" data-ecran="${esc(g.ecran)}" data-dossier="${esc(d.id)}">${esc(g.label)} ${esc(K.de(d.name))}</button>${pourquoi}`;
      return `<button class="btn btn-primary" data-geste="#/">Choisir le dossier</button>
        <span class="small muted">${esc(ONGLETS_COMPTA[g.ecran] ? `L'écran « ${ONGLETS_COMPTA[g.ecran]} »` : 'Cet écran')} vit dans chaque dossier : ouvre un client, puis la barre de gauche.</span>`;
    }
    return `<button class="btn btn-primary" data-geste="${esc(g.hash)}"${g.panneau ? ` data-panneau="${esc(g.panneau)}"` : ''}>${esc(g.label)}</button>${pourquoi}`;
  }

  const CHEVRON_AIDE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  // (1.332.0) Une carte de résultat : le titre surligné, et l'extrait du corps où le mot se trouve (sinon le sous-titre).
  const aideCarteTrouvee = (a, q) => {
    const R = RA();
    const mots = R.mots(q);
    const ex = R.extrait(a.d || '', q, esc);
    return `<button class="help-art grande ${esc(a.couleur || '')}" data-art="${esc(a.id)}">
      <span class="ht"><span class="ha-ico">${aideIcone(a)}</span>${R.surligne(String(a.t || ''), mots, esc)}</span>
      <span class="hs">${ex || R.surligne(String(a.s || ''), mots, esc)}</span></button>`;
  };

  function drawAide(view, arg) {
    const a = G.ARTICLES.find(x => x.id === arg) || null;
    if (a) aideQ = '';
    const i = a ? G.ARTICLES.indexOf(a) : -1;
    const prec = i > 0 ? G.ARTICLES[i - 1] : null;
    const suiv = i >= 0 && i < G.ARTICLES.length - 1 ? G.ARTICLES[i + 1] : null;
    const sup = !!supportCab();
    // (1.332.0) L'en-tête des autres pages du Cabinet (le chemin Tableau de bord › Aide › l'article, le titre et sa phrase),
    // et les gestes du support à droite : en ligne, on écrit à l'équipe SkanFact ; hors ligne, le rapport du poste.
    // « Une question que cette aide ne tranche pas ? Réglages → … » faisait chercher un panneau pour un rapport qui ne
    // partait nulle part.
    view.innerHTML = `
      <div class="page-head lf-tete aide-tete"><div class="titre"><div class="chemin"><a href="#/production">Tableau de bord</a>${CHEVRON_AIDE}${a
        ? `<a href="#/aide" data-home="1">Aide</a>${CHEVRON_AIDE}<span>${esc(a.t)}</span>` : '<span>Aide</span>'}</div>
        <h1>Comment ça marche</h1><p class="sous">Ce que fait SkanFact Cabinet, et comment tenir tes dossiers sans rien perdre</p></div>
        <div class="actions">${sup ? '<button class="btn" id="aide-demandes">Tes demandes au support</button>' : ''}<button class="btn" id="aide-support">${sup ? 'Écrire au support' : 'Signaler un problème'}</button></div></div>
      ${a ? '' : `<p class="lead">Cherche un mot ou pose ta question, ou choisis un article. Partout ailleurs dans l'application, les petits <span class="i-demo">i</span> expliquent le champ juste à côté.</p>`}
      <div class="help-search">
        ${/* 10.12.0 (U-30) — la loupe vit AVEC le champ. Centrée sur le bloc entier, elle
              descendait sous la ligne du texte dès que le compte des résultats s'affichait. */''}
        <span class="hs-champ"><svg class="hs-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.2-4.2"/></svg>
        <input type="search" id="aide-q" placeholder="Rechercher : un mot, une question… (« comment lettrer un acompte »)" autocomplete="off" spellcheck="false" value="${esc(aideQ)}"></span>
        <div class="help-count small muted" id="aide-n" hidden></div>
      </div>
      <div id="aide-res" hidden></div>
      <div id="aide-vue"></div>`;

    // Le bas d'un article et de l'accueil : où aller quand l'aide ne tranche pas — le support, nommé par ce qu'il fait.
    const pied = sup
      ? 'Une question que cette aide ne tranche pas ? <b>Écris au support</b> (en haut de cette page) : l\'équipe SkanFact te répond ici, en général dans la journée, et ta demande n\'emporte aucune donnée de tes clients.'
      : 'Une question que cette aide ne tranche pas ? <b>Signaler un problème</b> (en haut de cette page) : le rapport dit où l\'application s\'est arrêtée, et ne contient aucune donnée de tes clients.';
    const vue = $('#aide-vue');
    if (a) {
      vue.innerHTML = `
        <div class="help-layout seul ${esc(a.couleur || '')}">
          <div class="help-col">
            <article class="panel help-body">
              <h2 class="help-h"><span class="ha-ico">${aideIcone(a)}</span>${esc(a.t)}</h2>
              <p class="help-sub">${esc(a.s || '')}</p>
              ${a.d}
              ${a.geste ? `<div class="help-geste">${gesteAide(a.geste)}</div>` : ''}
              <p class="small muted help-foot">${pied}</p>
            </article>
            <div class="help-suite">
              ${prec ? `<button class="btn btn-ghost" data-art="${esc(prec.id)}">← ${esc(prec.t)}</button>` : '<span></span>'}
              ${suiv ? `<button class="btn" data-art="${esc(suiv.id)}">${esc(suiv.t)} →</button>` : '<span></span>'}
            </div>
          </div>
        </div>`;
    } else {
      vue.innerHTML = `<div class="help-arts help-res">${G.ARTICLES.map(aideCarte).join('')}</div>
        <p class="small muted mt">${pied}</p>
        ${sup ? '<div class="help-bas"><div><b>Une idée pour le Cabinet ?</b><span>Dis ce qui te manque, et comment tu fais aujourd\'hui : l\'équipe te répond ici.</span><button class="btn btn-sm" id="aide-idee">Proposer une amélioration</button></div></div>' : ''}`;
    }

    const brancher = () => {
      $$('[data-art]').forEach(b => b.onclick = () => { aideQ = ''; location.hash = '#/aide/' + b.dataset.art; });
      $$('[data-home]').forEach(b => b.onclick = e => { e.preventDefault(); aideQ = ''; location.hash = '#/aide'; });
      // Un geste peut viser un PANNEAU des Réglages, pas seulement une page : depuis les onglets,
      // « Ouvrir les réglages » en haut d'un onglet de trois panneaux n'apprend rien.
      $$('[data-geste]').forEach(b => b.onclick = () => {
        if (b.dataset.panneau) return versReglages(b.dataset.panneau);
        location.hash = b.dataset.geste;
      });
      $$('[data-ecran]').forEach(b => b.onclick = () => { location.hash = adresseCompta({ id: b.dataset.dossier }, b.dataset.ecran); });
    };
    brancher();
    $('#aide-support').onclick = supportDialog;
    if ($('#aide-demandes')) $('#aide-demandes').onclick = () => { location.hash = '#/support'; };
    if ($('#aide-idee')) $('#aide-idee').onclick = ideeDialog;

    const q = $('#aide-q');
    const chercher = () => {
      aideQ = q.value;
      const mots = aideQ.trim();
      const res = $('#aide-res'), n = $('#aide-n');
      res.hidden = !mots; n.hidden = !mots;
      $('#aide-vue').hidden = !!mots;
      if (!mots) { brancher(); return; }
      const trouves = aideTrouves(aideQ);
      // (1.332.0) Ce que la liste contient se dit (comme l'Aide de l'entreprise, 1.331.0) : les articles qui portent tous
      // les mots, puis ceux qui n'en ont qu'une partie — sans quoi une réponse approchée se lirait comme LA réponse.
      const complets = trouves.filter(x => RA().tous(x, aideQ, champsAide)).length;
      const autres = trouves.length - complets;
      const total = G.ARTICLES.length;
      n.textContent = !trouves.length ? `Aucun article sur ${total}`
        : !autres ? `${pl(trouves.length, 'article')} sur ${total}, le plus proche en premier`
          : complets ? `${pl(complets, 'article')} avec tous tes mots, puis ${pl(autres, 'autre')} qui en ${autres > 1 ? 'ont' : 'a'} une partie`
            : `Aucun article n'a tous tes mots : ${trouves.length > 1 ? `les ${trouves.length} plus proches, celui qui en a le plus en premier` : 'le plus proche'}`;
      const grille = xs => `<div class="help-arts help-res">${xs.map(x => aideCarteTrouvee(x, aideQ)).join('')}</div>`;
      // Quand l'Aide ne répond pas, la question part au support telle qu'elle a été tapée (1.331.0 côté entreprise) :
      // c'était « Essaie-les un par un », et le comptable repartait sans réponse.
      const versSupport = sup ? `<div class="help-support"><span>Pas la réponse que tu cherches ? L'équipe SkanFact répond ici, en général dans la journée.</span>
          <button class="btn btn-sm" id="aide-q-support">Poser ma question au support</button></div>` : '';
      res.innerHTML = trouves.length
        ? (complets && autres
          ? `${grille(trouves.slice(0, complets))}<p class="help-res-part small muted" id="aide-partie">Avec une partie de tes mots</p>${grille(trouves.slice(complets))}`
          : grille(trouves)) + versSupport
        : `<div class="empty"><p>Aucun article ne parle de « ${esc(mots)} ». ${sup ? 'Pose ta question au support : l\'équipe SkanFact te répond ici, en général dans la journée.' : 'Essaie un mot voisin, ou parcours les articles.'}</p>
          <div class="inline mt">${sup ? '<button type="button" class="btn btn-primary" id="aide-q-support">Poser ma question au support</button>' : ''}<button type="button" class="btn${sup ? '' : ' btn-sm'}" id="aide-effacer">Revenir aux ${esc(pl(total, 'article'))}</button></div></div>`;
      const effacer = $('#aide-effacer');
      if (effacer) effacer.onclick = () => { q.value = ''; chercher(); q.focus(); };
      const poser = $('#aide-q-support');
      if (poser) poser.onclick = () => ecrireAuSupportCab('question', { sujet: mots, texte: mots });
      brancher();
    };
    q.oninput = chercher;
    q.onkeydown = e => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; chercher(); } };
    if (aideQ) chercher();
  }

  // ---------- démarrage ----------
  boot().catch(e => { $('#lock-sub').textContent = 'Erreur au démarrage : ' + plainError(e); });
})();
