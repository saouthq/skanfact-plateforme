// « Immobilisations » (1.390.467 ; docs/immobilisations.md) : ce que l'entreprise garde plusieurs années, et la fiche d'un bien. Chargé à la demande.
//
// Les règles de l'écran :
//   1. un achat marqué « immobilisation » sans fiche se dit en haut, avec le geste qui le règle : tant qu'il attend, rien n'en est déduit ;
//   2. un chiffre a deux noms : celui de tous les jours (« Vaut encore »), et celui du comptable en petit (« valeur nette comptable ») ;
//   3. un total est la somme de ce qu'on lit au-dessus : un bien sorti dans l'année a sa liste à lui, et sa part de l'année y est ;
//   4. le tableau des amortissements que le comptable attend est à un clic et dans l'export, au millime près ;
//   5. un geste que la personne ne peut pas faire (son rôle, l'offre) ne se propose pas en vert, et ne se propose pas du tout à qui ne fait que lire.
window.SkanImmos = function (o) {
  const { $, $$, C, h, pl, pct, info, lbl, lfIc, field, company, modal, refus, toast, confirmDialog, formValues, dateFieldHtml, closedBlock, save, etatVide, paginate, pagerBar, bindPager,
    sortHead, applySort, bindSort, toggleSort, sansPerdreLaFrappe, sansAccents, montantCompta, montantU, navigate, render, bridge, assetForm, reprendreBiens, supplierName, clientName, purchaseById, nomAchat,
    retourListe, ongletsCompta, brancherOngletsCompta, dansLaCompta, chevron, enLecture, etat: S } = o;
  const data = () => o.donnees(), monnaie = () => company().currency;
  const P = S.pages || (S.pages = { biens: { page: 1 }, attente: { page: 1 }, sorties: { page: 1 } });
  // La facture de la cession d'un bien : la même recherche pour la fiche et la liste des sorties.
  const factureDeCession = a => data().documents.find(d => d.assetId === a.id && d.type === 'facture') || null;

  // ---------- la sortie d'un bien ----------
  // Céder un bien moins de cinq ans après son acquisition peut obliger à reverser une part de la TVA récupérée à l'achat. SkanFact ne calcule
  // rien : il rappelle la question au bon moment, au passé une fois la sortie enregistrée, et « la vente » seulement quand un prix a été donné.
  const vatWarning = (asset, dateIso, { vente = true, passe = false } = {}) => {
    if (!asset.date || !dateIso || dateIso < asset.date) return '';
    if (C.days360(asset.date, dateIso) >= 5 * 360) return '';
    return `Ce bien ${passe ? 'n\'a été détenu' : 'n\'aura été détenu'} que ${dureeDetenue(C.days360(asset.date, dateIso))}. Une sortie avant cinq ans peut imposer de reverser une partie de la TVA récupérée à l'achat. <em>À VÉRIFIER\u2060 avec ton comptable${vente && !passe ? ' avant de conclure la vente' : ''}.</em>`;
  };
  // La durée se dit comme on la dit : « moins d'un mois », « 3 ans et 4 mois ».
  function dureeDetenue(jours) {
    const mois = Math.floor(Math.max(0, jours) / 30);
    if (mois < 1) return 'moins d\'un mois';
    if (mois < 12) return `${mois} mois`;
    const ans = Math.floor(mois / 12), reste = mois % 12;
    return pl(ans, 'an') + (reste ? ` et ${reste} mois` : '');
  }
  // Tant qu'aucun prix n'est donné (vide ou zéro), on dit la valeur nette et ce qu'elle deviendrait sans prix, en gris ; la couleur n'arrive
  // qu'avec un prix, c'est lui qui fait une plus- ou une moins-value (10.12.0).
  function annonceSortie(r, avecPrix, cur) {
    const vnc = `Valeur nette comptable au ${C.fmtDate(r.date)} : <b>${C.money(r.nbv, cur)}</b>`;
    if (!avecPrix) return `<span class="small muted">${vnc}. Sans prix (mis au rebut, volé), la sortie est une moins-value de ce montant ; si tu le vends, indique le prix obtenu.</span>`;
    return `<span class="small">${vnc} — `
      + (r.result >= 0
        ? `<span class="ok-text">plus-value de ${C.money(r.result, cur)}</span>`
        : `<span class="warn-text">moins-value de ${C.money(-r.result, cur)}</span>`)
      + `. <em>À VÉRIFIER\u2060 avec ton comptable : le traitement fiscal de cette ${r.result >= 0 ? 'plus-value' : 'moins-value'}.</em></span>`;
  }

  function disposalForm(asset, done) {
    const d = { ...(asset.disposal || { date: C.today(), amount: 0, reason: '' }) };
    const cur = monnaie();
    modal(`<h2>Sortie de « ${h(asset.label)} »</h2>
      <p class="small muted">Vendu, mis au rebut ou volé : le bien quitte l'actif. On amortit jusqu'au jour de la sortie, puis on compare le prix obtenu à ce qu'il valait encore dans les comptes.</p>
      <form id="dsf" class="grid-2">
        ${dateFieldHtml(lbl('Date de sortie', 'immo.disposal'), 'date', d.date, { obligatoire: true })}
        ${field(lbl(`Prix de cession HT (${h(C.normCurrency(cur))})`, 'immo.disposalPrice'), 'amount', asset.disposal ? (d.amount || 0) : '', 'number', 'step="0.001" min="0" class="num" placeholder="0 si mis au rebut ou volé"')}
        <label class="field span-2">${lbl('Motif', 'immo.disposalReason')}<input type="text" name="reason" value="${h(d.reason || '')}" placeholder="Revendu, mis au rebut, volé…"></label>
        <div class="span-2 annonce-stable" id="dsf-hint"></div>
      </form>
      <div class="modal-actions">
        ${/* Remettre un bien à l'actif se refait d'un clic : ce n'est pas un geste destructeur, donc pas de rouge (10.12.0). */''}
        ${asset.disposal ? '<button class="btn" id="undo-dis" style="margin-inline-end:auto">Annuler la sortie</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer la sortie</button></div>`,
      (root, close) => {
        const hint = () => {
          const v = formValues($('#dsf', root));
          const r = C.disposalResult({ ...asset, disposal: { date: v.date, amount: Number(v.amount) || 0 } });
          const el = $('#dsf-hint', root);
          if (!r) { el.innerHTML = ''; return; }
          const tva = vatWarning(asset, v.date, { vente: Number(v.amount) > 0 });
          el.innerHTML = annonceSortie(r, Number(v.amount) > 0, cur) + (tva ? `<div class="small warn-text mt">${tva}</div>` : '');
        };
        $('#dsf', root).oninput = hint; $('#dsf', root).onchange = hint; hint();
        $('#ok', root).onclick = async () => {
          const v = formValues($('#dsf', root));
          const champ = n => $(`#dsf [name=${n}]`, root);
          if (!v.date) return refus(champ('date'), 'Indique la date de sortie.');
          if (v.date < asset.date) return refus(champ('date'), `La sortie ne peut pas précéder la mise en service (${C.fmtDate(asset.date)}).`);
          if (v.date > C.today() && !await confirmDialog(`La date (${C.fmtDate(v.date)}) est dans le futur. Enregistrer quand même ?`, 'Enregistrer', undefined, { titre: 'Une sortie datée dans le futur' })) return;
          if (closedBlock([asset.disposal && asset.disposal.date, v.date], 'Cette sortie')) return;
          // Un prix laissé VIDE n'est pas un prix décidé : on demande une fois si le bien sort vraiment sans être vendu. Un « 0 » tapé, lui, est
          // une réponse.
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

  // ---------- la page ----------
  // Ce qu'on lit d'un bien à la fin d'une année : la part de sa valeur déjà déduite, et le jour où il n'y aura plus rien à déduire.
  function lu(a, an) {
    const plan = C.assetSchedule(a), fin = plan.length ? plan[plan.length - 1].to : '', base = C.round3((Number(a.amount) || 0) - (Number(a.residual) || 0));
    return { a, fin, fini: !!fin && fin <= `${an}-12-31`, part: base > 0 ? Math.min(100, Math.round(a.cumulated / base * 100)) : 0 };
  }
  const annees = () => {
    // Chaque année depuis le premier bien, pas les seules années d'achat : un bien s'amortit tous les ans (1.390.421).
    const cette = Number(C.today().slice(0, 4)), nees = data().assets.map(a => Number((/^(?:19|20)\d\d/.exec(a.date || '') || [])[0])).filter(Boolean);
    const derniere = Math.max(cette, ...nees);
    return Array.from({ length: derniere - Math.min(cette, ...nees) + 1 }, (_, k) => String(derniere - k));
  };

  // Un achat à garder plusieurs années, sans fiche. Le compte 22 l'a depuis l'achat, son amortissement n'est nulle part : on le dit au
  // comptable en bas de la carte (10.14.1).
  function aEnregistrer(attente, hors, ferme, lit) {
    if (!attente.length) return '';
    const un = attente.length === 1, v = paginate(attente, P.attente), S0 = hors.sansFiche, passe = `${S.year}-12-31` < C.today();
    return `<section class="bi-s" id="im-faire"><div class="bi-t"><h2>À enregistrer <span class="bi-nb">${attente.length}</span>${info('immo.waiting')}</h2>
        <span class="bi-d">${ferme ? `Ton comptable ${un ? 'le' : 'les'} voit dans tes écritures et établit le plan : tu n'as rien à faire.` : lit ? `${un ? 'Acheté' : 'Achetés'} pour durer, sans fiche : rien ne s'en déduit encore.` : `${un ? 'Acheté' : 'Achetés'} pour durer : dis combien d'années ${un ? 'il' : 'chacun'} va servir, et une part s'en déduit chaque année.`}</span></div>
      <ul>${v.rows.map(w => { const i = attente.indexOf(w); return `<li class="bi-f"><div><b>${h(w.label || 'Un achat sans désignation')}</b><span>acheté le ${C.fmtDate(w.date)} à ${h(supplierName(w.supplierId))} · <a href="#/achat/${h(w.purchaseId)}">${h(w.number || 'voir l\'achat')}</a></span></div>
        <b class="bi-m">${C.money(w.amount, monnaie())}</b>${ferme || lit ? '' : `<button type="button" class="btn${i === 0 ? ' btn-primary' : ''}" data-mk="${i}" title="Nom, famille, durée d'amortissement, date de mise en service">Créer sa fiche…</button>`}</li>`; }).join('')}</ul>
      ${pagerBar(v.pg, { noun: 'ligne' })}
      ${S0.length ? `<p class="bi-n" id="im-sans-fiche">${C.money(C.round3(S0.reduce((t, w) => t + w.amount, 0)), monnaie())} ${passe ? `au bilan du 31/12/${h(S.year)} (compte 22)` : `au bilan (compte 22) depuis ${S0.length === 1 ? 'son' : 'leur'} achat`}, sans aucun amortissement.</p>` : ''}</section>`;
  }

  function chiffres(t) {
    const cur = monnaie(), an = h(S.year), restent = t.rows.filter(r => !r.out).length, sortis = t.rows.some(r => r.out && r.annuity);
    const c = (nom, aide, v, dit) => `<div class="mg-chiffre"><span class="mu">${nom}${aide ? ` ${info(aide)}` : ''}</span><b>${montantU(v, cur)}</b><small>${dit}</small></div>`;
    return `<section class="bi-s bi-k mg-resume" id="im-chiffres">${c('Acheté', 'immo.gross', t.grossActif, restent ? `valeur d'acquisition de ${pl(restent, 'bien')}` : `aucun bien gardé au 31/12/${an}`)}${c('Déjà déduit', '', t.cumulActif, 'amortissements cumulés')}
      ${c('Vaut encore', 'immo.nbv', t.nbv, `valeur nette comptable au 31/12/${an}`)}${c(`Déduit en ${an}`, 'immo.annuity', t.annuity, `dotation de l'année${sortis ? ', biens sortis compris' : ''}`)}</section>`;
  }

  const COLONNES = an => [
    { key: 'bien', label: 'Bien', asc: true, val: x => x.a.label || '', cls: 'k-bien', get: ({ a }) => `<a class="bi-nom" href="#/immo/${h(a.id)}">${h(a.label)}</a><small>${h(C.assetClassLabel(a.category))}<span class="bi-pc">&nbsp;· depuis le ${C.fmtDate(a.date)}&nbsp;· ${pl(Number(a.years) || 0, 'an')}</span></small>` },
    { key: 'usure', label: 'Déjà déduit', val: x => x.part, cls: 'k-usure', get: x => (x.fin ? `<span class="bi-u${x.fini ? ' fini' : ''}" aria-hidden="true"><i style="width:${x.part}%"></i></span><small>${x.part} % · ${x.fini ? 'fini le' : 'jusqu\'au'} ${C.fmtDate(x.fin)}</small>` : '<small class="warn-text">sans durée : complète sa fiche</small>') },
    { key: 'achete', label: 'Acheté', r: true, val: x => Number(x.a.amount) || 0, cls: 'k-achete', get: x => montantCompta(x.a.amount) },
    { key: 'an', label: `Déduit en ${an}`, r: true, val: x => x.a.annuity, cls: 'k-an', get: x => montantCompta(x.a.annuity) },
    { key: 'vaut', label: 'Vaut encore', r: true, val: x => x.a.nbv, cls: 'k-vaut', get: x => `<b>${montantCompta(x.a.nbv)}</b>` }
  ];
  function liste(L, t) {
    const an = S.year, cols = COLONNES(an), tri = applySort(L, cols, P.biens.sort), v = paginate(tri, P.biens), s = f => montantCompta(C.round3(L.reduce((n, x) => n + (Number(f(x.a)) || 0), 0)));
    if (!L.length) return `<p class="bi-n" id="im-rien">${S.q ? `Rien ne correspond à « ${h(S.q)} ».` : `Aucun bien gardé au 31/12/${h(an)}.`}</p>`;
    return `<table class="list compact bi-tab" id="im-t" data-sans-cartes><thead>${sortHead(cols, P.biens.sort)}</thead>
      <tbody>${v.rows.map(x => `<tr class="clickable" data-aid="${h(x.a.id)}">${cols.map(c => `<td class="${c.cls}${c.r ? ' r nw' : ''}">${c.get(x)}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr class="total-row"><td class="k-bien">${pl(L.length, 'bien')}${L.length < t.rows.filter(r => !r.out).length ? ' sur cette recherche' : ''}</td><td class="k-usure"></td><td class="k-achete r nw">${s(a => a.amount)}</td><td class="k-an r nw">${s(a => a.annuity)}</td><td class="k-vaut r nw"><b>${s(a => a.nbv)}</b></td></tr></tfoot></table>${pagerBar(v.pg, { noun: 'bien' })}`;
  }
  // Le tableau que le comptable demande à chaque clôture : tous les biens de l'exercice, ceux qui en sont sortis compris. Ce qui n'entre pas
  // dans un total le dit (9.8.8).
  function tableau(t) {
    const an = h(S.year), v = paginate(t.rows, P.biens), hors = x => `<span class="muted">${montantCompta(x)}</span><small>hors total</small>`;
    return `<div class="scroll-x"><table class="list compact bi-am" id="im-am"><thead><tr><th>Bien</th><th>Famille</th><th class="r">Mise en service</th><th class="r">Durée</th><th class="r">Valeur HT</th><th class="r">Cumul au 01/01</th><th class="r">Dotation ${an}</th><th class="r">Cumul au 31/12</th><th class="r">VNC ${info('immo.nbv')}</th></tr></thead>
      <tbody>${v.rows.map(a => `<tr class="clickable" data-aid="${h(a.id)}"><td><a class="bi-nom" href="#/immo/${h(a.id)}">${h(a.label)}</a>${a.out ? `<small class="warn-text">sorti le ${C.fmtDate(a.disposalResult.date)}</small>` : ''}</td><td>${h(C.assetClassLabel(a.category))}</td><td class="r nw">${C.fmtDate(a.date)}</td><td class="r nw">${pl(Number(a.years) || 0, 'an')}</td>
        <td class="r nw">${a.out ? hors(a.amount) : montantCompta(a.amount)}</td><td class="r nw">${montantCompta(a.opening)}</td><td class="r nw"><b>${montantCompta(a.annuity)}</b></td><td class="r nw">${a.out ? hors(a.cumulated) : montantCompta(a.cumulated)}</td><td class="r nw">${a.out ? '<span class="muted">—</span>' : montantCompta(a.nbv)}</td></tr>`).join('')}</tbody>
      <tfoot><tr class="total-row"><td colspan="4">Total</td><td class="r nw">${montantCompta(t.grossActif)}</td><td class="r nw">${montantCompta(t.opening)}</td><td class="r nw">${montantCompta(t.annuity)}</td><td class="r nw">${montantCompta(t.cumulActif)}</td><td class="r nw">${montantCompta(t.nbv)}</td></tr></tfoot></table></div>${pagerBar(v.pg, { noun: 'bien' })}
      ${t.rows.some(r => r.out) ? `<p class="bi-n" id="im-hors">Un bien sorti en ${an} compte dans la dotation jusqu'au jour de sa sortie. Le 31/12, il n'est plus là : ni sa valeur ni son cumul n'entrent dans le total.</p>` : ''}`;
  }

  // Ce que la page doit encore dire de l'année, en bas : ce qui est au bilan sans être au tableau et l'inverse (10.14.1), et ce que le résultat
  // compte aujourd'hui (1.390.390 : « déjà comptée » était faux tant que l'année court).
  function notes(hors) {
    const an = h(S.year), jour = C.today(), cur = monnaie(), nomme = L => L.map(r => `« ${h(r.label || 'sans désignation')} » (${C.money(r.amount, cur)})`).join(', ');
    const E = hors.pasEnService, F = hors.avantFacture;
    return `${E.length ? `<p id="im-pas-en-service">Au bilan du 31/12/${an} sans être dans cette liste : ${nomme(E)}, acheté${E.length > 1 ? 's' : ''} en ${an} et mis en service plus tard. L'amortissement commence à la mise en service.</p>` : ''}
      ${F.length ? `<p id="im-avant-facture">Dans cette liste sans être encore au bilan du 31/12/${an} : ${nomme(F)}, mis en service avant ${F.length > 1 ? 'leur facture' : 'sa facture'}. Le compte 22 ${F.length > 1 ? 'les' : 'le'} reçoit avec la facture d'achat.</p>` : ''}
      <p id="im-regle">Chaque bien se déduit en parts égales sur sa durée, au jour près la première et la dernière année. ${jour >= `${S.year}-12-31` ? `La part de ${an} est déjà comptée dans ton résultat et dans ton seuil de rentabilité.`
        : `Ton résultat et ton seuil de rentabilité en comptent la part courue jusqu'à aujourd'hui, ${C.money(jour < `${S.year}-01-01` ? 0 : C.depreciationFor(data(), { from: `${S.year}-01-01`, to: jour }), cur)}, et l'année entière une fois l'exercice terminé.`} <em>À VÉRIFIER\u2060 avec ton comptable : les durées retenues et la règle de prorata.</em></p>`;
  }

  // Ce qui est parti dans l'année : combien il a rapporté devant ce qu'il valait encore, et la facture de sa vente.
  function sorties(t) {
    const L = t.disposals.map(a => ({ a, d: a.disposalResult })).sort((x, z) => z.d.date.localeCompare(x.d.date));
    if (!L.length) return '';
    const v = paginate(L, P.sorties), cur = monnaie(), plus = C.round3(L.reduce((n, x) => n + Math.max(0, x.d.result), 0)), moins = C.round3(L.reduce((n, x) => n + Math.min(0, x.d.result), 0));
    const facture = ({ a, d }) => {
      if (!(d.price > 0)) return '';
      const f = factureDeCession(a);
      return !f ? (enLecture('documents') ? '' : `<button type="button" class="btn btn-sm" data-facturer="${h(a.id)}">Facturer…</button>`) : `<a href="#/doc/${h(f.id)}">${f.status === 'brouillon' ? 'facture en brouillon' : h(f.number)}</a>`;
    };
    return `<section class="bi-s" id="im-sorties"><div class="bi-t"><h2>Sortis en ${h(S.year)} <span class="bi-nb">${L.length}</span>${info('immo.disposal')}</h2><span class="bi-d">vendus, mis au rebut ou volés</span></div>
      <table class="list compact bi-tab bi-so" id="im-so" data-sans-cartes><thead><tr><th>Bien</th><th>Sorti le</th><th class="r">Vendu</th><th class="r">Valait encore</th><th class="r">Déduit en ${h(S.year)}</th><th class="r">Résultat</th><th></th></tr></thead>
      <tbody>${v.rows.map(x => `<tr class="clickable" data-aid="${h(x.a.id)}"><td class="k-bien"><a class="bi-nom" href="#/immo/${h(x.a.id)}">${h(x.a.label)}</a>${x.d.reason ? `<small>${h(x.d.reason)}</small>` : ''}</td><td class="k-le nw">${C.fmtDate(x.d.date)}</td>
        <td class="k-prix r nw">${x.d.price > 0 ? montantCompta(x.d.price) : '<span class="muted">sans prix</span>'}</td><td class="k-valait r nw">${montantCompta(x.d.nbv)}</td><td class="k-an r nw">${montantCompta(x.a.annuity)}</td>
        <td class="k-res r nw">${x.d.result ? `<b class="${x.d.result < 0 ? 'warn-text' : 'ok-text'}">${x.d.result < 0 ? '− ' : '+ '}${montantCompta(Math.abs(x.d.result))}</b><small>${x.d.result < 0 ? 'moins-value' : 'plus-value'}</small>` : '<span class="muted">—</span>'}</td><td class="k-fact r">${facture(x)}</td></tr>`).join('')}</tbody></table>${pagerBar(v.pg, { noun: 'sortie' })}
      ${L.filter(x => x.d.result).length > 1 ? `<p class="bi-n" id="im-plus-moins">${[plus ? `Plus-values : <b class="ok-text">${C.money(plus, cur)}</b>` : '', moins ? `Moins-values : <b class="warn-text">${C.money(moins, cur)}</b>` : ''].filter(Boolean).join(' · ')}. <em>À VÉRIFIER\u2060 avec ton comptable : une plus-value de cession est en principe imposable, une moins-value déductible.</em></p>` : ''}</section>`;
  }

  function dessiner() {
    const A = annees(), dedans = dansLaCompta(), nom = dedans ? 'Comptabilité' : 'Immobilisations';
    if (!A.includes(S.year)) S.year = A[0];
    // On arrive parfois avec une idée en tête (l'accueil, la recherche, un achat) : ce qui attend, ce qui est sorti, le tableau du comptable.
    const vers = S.tab; S.tab = '';
    S.vue = vers === 'tableau' ? 'tableau' : vers || S.vue !== 'tableau' ? 'liste' : 'tableau';
    $('#view').innerHTML = `
      <div class="page-head lf-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${chevron}<span>${nom}</span></div><h1>${nom}</h1><p class="sous">Ce que tu gardes plusieurs années, ce qu'il coûte chaque année, ce qu'il vaut encore</p></div>
        <div class="actions"><select id="im-year" aria-label="L'année">${A.map(y => `<option ${y === S.year ? 'selected' : ''}>${y}</option>`).join('')}</select><button type="button" class="btn" id="im-csv">Exporter en CSV</button>${enLecture('assets') ? '' : `<button type="button" class="btn" id="im-importer">${lfIc('importer', 16)} Importer…</button><button type="button" class="btn" id="new-imm">+ Nouveau bien</button>`}</div></div>
      <div class="lf mg ca im">${dedans ? `<div class="mg-barre" id="c-barre">${ongletsCompta('immos')}</div>` : ''}<div class="bi" id="im-body"></div></div>`;
    if (dedans) brancherOngletsCompta(() => navigate('#/compta'));
    $('#im-year').onchange = e => { S.year = e.target.value; Object.values(P).forEach(x => { x.page = 1; }); corps(); };
    if ($('#new-imm')) $('#new-imm').onclick = () => assetForm(null, () => render());
    if ($('#im-importer')) $('#im-importer').onclick = () => reprendreBiens(() => render());
    $('#im-csv').onclick = exporter;
    corps();
    const cible = { attente: '#im-faire', sorties: '#im-sorties' }[vers], voir = () => { const x = cible && $(cible); if (x) x.scrollIntoView({ block: 'start' }); };
    // Le routeur ramène la page en haut après l'avoir dessinée : on y retourne juste après lui.
    if (cible) { voir(); setTimeout(voir, 0); }
  }
  const corps = () => C.enLot(() => {
    const y = Number(S.year), D = data(), t = C.assetTotals(D, y), hors = C.immosHorsTableau(D, y), attente = C.assetsToCreate(D), ferme = (o.licence().reserves || []).includes('immos'), lit = enLecture('assets'), z = $('#im-body');
    $('#im-year').hidden = annees().length < 2;
    $('#im-csv').hidden = !D.assets.length;
    // Un seul geste vert : la première ligne à enregistrer, sinon « + Nouveau bien », sinon celui de la page vide.
    if (!lit) $('#new-imm').classList.toggle('btn-primary', !!D.assets.length && !attente.length && !ferme);
    if (!D.assets.length && !attente.length) {
      z.innerHTML = etatVide('Ce que tu gardes plusieurs années',
        ['Un ordinateur, un véhicule, une machine, du mobilier : un bien qui sert plus d\'un an ne se passe pas en charge d\'un coup, il s\'<b>amortit</b> — une part de sa valeur chaque année, sur sa durée d\'utilisation.',
          'Enregistre-le ici avec sa valeur et sa date de mise en service, ou saisis sa facture d\'achat avec la destination «\u00a0immobilisation\u00a0»\u00a0: SkanFact te proposera d\'en créer la fiche.'],
        lit ? [] : [['immo-premier', '+ Enregistrer mon premier bien', true], ['immo-importer', 'Reprendre mes biens depuis un tableur']]);
      if (!lit) { $('#immo-premier').onclick = () => assetForm(null, () => render()); $('#immo-importer').onclick = () => reprendreBiens(() => render()); }
      return;
    }
    const tous = t.rows.filter(r => !r.out).map(a => lu(a, S.year)), mots = sansAccents(S.q || '').split(/\s+/).filter(Boolean);
    const L = tous.filter(x => { const foin = sansAccents([x.a.label, C.assetClassLabel(x.a.category), x.a.supplierId ? supplierName(x.a.supplierId) : ''].join(' ')); return mots.every(m => foin.includes(m)); });
    const seg = `<div class="pa-seg" id="im-vues" role="group" aria-label="Comment lire tes biens">${[['liste', 'Liste'], ['tableau', 'Tableau complet']].map(([k, n]) => `<button type="button" data-vue="${k}" aria-pressed="${S.vue === k}" class="${S.vue === k ? 'active' : ''}">${n}</button>`).join('')}</div>`;
    z.innerHTML = `${aEnregistrer(attente, hors, ferme, lit)}${D.assets.length ? `${chiffres(t)}
      <section class="bi-s" id="im-liste"><div class="bi-t"><h2>${S.vue === 'tableau' ? `Tableau des amortissements ${h(S.year)} ${info('immo.table')}` : `Tes biens <span class="bi-nb">${tous.length}</span>`}</h2>
        ${S.vue === 'liste' && tous.length > 8 ? `<label class="cherche bi-q">${lfIc('recherche', 16)}<input type="search" id="im-q" autocomplete="off" placeholder="Un bien, une famille…" value="${h(S.q || '')}" aria-label="Chercher dans tes biens"></label>` : ''}${t.rows.length ? seg : ''}</div>
        ${S.vue === 'tableau' && t.rows.length ? tableau(t) : liste(L, t)}</section>
      ${sorties(t)}<div class="bi-notes">${notes(hors)}</div>` : ''}`;
    brancher(attente);
  });
  function brancher(attente) {
    const z = $('#im-body');
    $$('[data-mk]', z).forEach(b => { b.onclick = () => { const w = attente[Number(b.dataset.mk)]; assetForm(null, () => render(), { label: w.label, amount: w.amount, date: w.date, supplierId: w.supplierId, purchaseId: w.purchaseId, lineIndex: w.lineIndex }); }; });
    $$('tr[data-aid]', z).forEach(tr => { tr.onclick = e => { if (!e.target.closest('a, button')) navigate('#/immo/' + tr.dataset.aid); }; });
    $$('[data-facturer]', z).forEach(b => { b.onclick = () => navigate(`#/doc/new/facture/cession/${b.dataset.facturer}`); });
    $$('#im-vues [data-vue]', z).forEach(b => { b.onclick = () => { S.vue = b.dataset.vue; P.biens.page = 1; corps(); }; });
    if ($('#im-q')) $('#im-q').oninput = e => { S.q = e.target.value; P.biens.page = 1; sansPerdreLaFrappe(e.target, corps); };
    if ($('#im-t')) bindSort($('#im-t'), k => { P.biens.sort = toggleSort(P.biens.sort, k, COLONNES(S.year)); P.biens.page = 1; corps(); });
    if ($('#im-faire')) bindPager($('#im-faire'), P.attente, corps, '#im-faire');
    if ($('#im-liste')) bindPager($('#im-liste'), P.biens, corps, '#im-liste');
    if ($('#im-sorties')) bindPager($('#im-sorties'), P.sorties, corps, '#im-sorties');
  }
  async function exporter() {
    const t = C.assetTotals(data(), Number(S.year));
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
    const f = await bridge.saveText(`immobilisations-${S.year}.csv`, C.toCsv(t.rows, cols));
    if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
  }

  // ---------- la fiche d'un bien ----------
  // (1.289.0, Skander : « respecter la DA de ce qu'on a déjà fait avec facture et devis ») Le squelette des pièces : ‹ vers la liste, chemin, titre
  // et pastille ; frise mise en service → amortissement → fin ; à gauche le plan, l'achat d'origine et les notes ; à droite ce que le bien vaut et
  // ses gestes. Un bien en service n'a pas d'étape suivante (son plan court seul) : la colonne le dit, sans bouton vert (10.12.0).
  function fiche(parts) {
    const a = data().assets.find(x => x.id === parts[0]);
    if (!a) return navigate('#/immos');
    const cur = monnaie(), argent = n => h(C.money(n, cur));
    const rows = C.assetSchedule(a), dis = C.disposalResult(a), thisYear = Number(C.today().slice(0, 4)), buy = a.purchaseId ? purchaseById(a.purchaseId) : null;
    const amorti = C.assetCumulated(a, dis ? dis.date : C.today());
    const partAmortie = a.amount ? Math.min(100, Math.round(amorti / a.amount * 1000) / 10) : 0;
    const fin = rows.length ? rows[rows.length - 1].to : '';
    const fini = !dis && !!fin && fin <= C.today();
    const etatImmo = dis ? 'sorti' : fini ? 'amorti' : 'en service';
    const ligneAn = rows.find(r => r.year === thisYear);
    const frise = `<div class="panel ed-frise trois" id="im-frise"><ol>
        <li class="fait"><span class="rond" aria-hidden="true">${lfIc('coche', 13, 3)}</span><span class="ed-fr-txt"><b>Mis en service</b><span>${h(C.fmtDate(a.date))}${C.entreeDuBien(a) > a.date ? ` · entré dans tes livres le ${h(C.fmtDate(a.entreeLe))}` : ''}${buy ? ` · <a href="#/achat/${h(buy.id)}">${h(C.nomAchat(buy))}</a>` : ''}</span></span><span class="vh"> : fait</span></li>
        <li class="${dis || fini ? 'fait' : 'partiel'}"><span class="rond" aria-hidden="true">${dis || fini ? lfIc('coche', 13, 3) : 2}</span><span class="ed-fr-txt"><b>Amortissement</b><span>${pct(partAmortie)} % de sa valeur${dis ? ' à la sortie' : ''}</span></span><span class="vh">${dis || fini ? ' : fait' : ' : en cours'}</span></li>
        <li class="${dis || fini ? 'fait' : ''}"><span class="rond" aria-hidden="true">${dis || fini ? lfIc('coche', 13, 3) : 3}</span><span class="ed-fr-txt"><b>${dis ? 'Sorti' : 'Fin du plan'}</b><span>${dis ? h(C.fmtDate(dis.date)) + (dis.reason ? ' · ' + h(dis.reason) : '') : fin ? (fini ? 'amorti le ' : 'le ') + h(C.fmtDate(fin)) : '—'}</span></span><span class="vh">${dis || fini ? ' : fait' : ' : pas encore'}</span></li>
      </ol></div>`;
    const deux = (mot, compta) => `${mot} <small>${compta}</small>`;
    const resume = `<div class="totals-box" id="im-resume"><table class="ed-tot bi-re">
        <tr><td>${deux('Acheté', 'valeur d\'acquisition')}</td><td>${argent(a.amount)}</td></tr>
        ${Number(a.residual) ? `<tr class="sous"><td>${deux('Vaudra encore', 'valeur résiduelle')}</td><td>${argent(a.residual)}</td></tr>` : ''}
        <tr><td>Durée</td><td>${pl(Number(a.years) || 0, 'an')}</td></tr>
        <tr><td>${deux('Déjà déduit', `amorti ${dis ? 'à la sortie' : 'à ce jour'}`)}</td><td>${argent(amorti)}</td></tr>
        <tr class="trait"><td>${deux(`Vaut encore ${info('immo.nbv')}`, 'valeur nette comptable')}</td><td>${dis ? argent(0) : argent(C.assetNBV(a, C.today()))}</td></tr>
      </table></div>`;
    const phrase = dis ? (dis.price > 0 ? `Vendu ${argent(dis.price)} : ${dis.result >= 0 ? `plus-value de ${argent(dis.result)}` : `moins-value de ${argent(-dis.result)}`}.` : `Sorti sans prix : moins-value de ${argent(dis.nbv)}.`)
      : fini ? 'Entièrement amorti : il ne coûte plus rien chaque année, et reste au bilan tant que tu le gardes.'
      : `En service : ${ligneAn ? `${argent(ligneAn.annuity)} déduits en ${thisYear}` : 'rien à déduire cette année'}, et ainsi jusqu'au ${h(C.fmtDate(fin))}. Rien à faire : le plan court seul.`;
    // (1.289.0) Un bien vendu se facture à l'acheteur : la fiche l'offre tant qu'aucune facture de la cession n'existe, puis montre celle qui
    // existe. Rien ne l'impose : la vente a pu être facturée ailleurs, la fiche reste libre.
    const factCession = dis && dis.price > 0 ? factureDeCession(a) : null, vend = !enLecture('documents');
    const aFacturer = !!(dis && dis.price > 0 && !factCession && vend);
    // Préparée mais pas émise : l'étape suivante est de l'émettre, le bouton vert y mène.
    const brouillonCession = factCession && factCession.status === 'brouillon' && vend ? factCession : null;
    const gesteCession = factCession && !brouillonCession ? `<p class="small" id="im-cession">Facturée : <a href="#/doc/${h(factCession.id)}">${h(factCession.number || 'brouillon de facture')}</a>${factCession.clientId ? ' · ' + h(clientName(factCession.clientId)) : ''}</p>` : '';
    const tva = dis ? vatWarning(a, dis.date, { passe: true }) : '';
    $('#view').innerHTML = `
      <div class="page-head ed-tete">
        ${retourListe('#/immos', 'immobilisations')}<div class="ed-titre">
          <div class="chemin ed-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><a href="#/immos" class="ed-retour">Immobilisations</a><span class="sep" aria-hidden="true">›</span><span aria-current="page">${h(a.label)}</span></div>
          <div class="ed-h1"><h1>${h(a.label)}</h1><span class="badge ${dis ? '' : fini ? 'facturé' : 'payée'}" id="im-etat">${etatImmo}</span></div>
          <div class="small muted" id="im-sous">${[C.assetClassLabel(a.category), 'mis en service le ' + C.fmtDate(a.date), a.supplierId ? supplierName(a.supplierId) : ''].filter(Boolean).map(h).join(' · ')}</div>
        </div>
        <div class="actions"></div></div>
      <div class="buy-editor editor charte ed-fiche">
        <div class="ed-gauche">
      ${frise}
      ${/* 10.12.0 — un bien sorti n'est pas une erreur : liseré neutre ; la phrase suit le prix. */''}
      ${dis ? `<div class="panel" id="im-sortie">
        <h2>Sorti le ${C.fmtDate(dis.date)}${dis.reason ? ' — ' + h(dis.reason) : ''}</h2>
        <p class="small">${dis.price > 0
          ? `Vendu ${C.money(dis.price, cur)} alors qu'il valait encore ${C.money(dis.nbv, cur)} dans les comptes : ${dis.result >= 0 ? `<b class="ok-text">plus-value de ${C.money(dis.result, cur)}</b>` : `<b class="warn-text">moins-value de ${C.money(-dis.result, cur)}</b>`}.`
          : `Sorti sans prix (mis au rebut, volé) alors qu'il valait encore ${C.money(dis.nbv, cur)} dans les comptes : <b>moins-value de ${C.money(dis.nbv, cur)}</b>.`}
        <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>
        ${tva ? `<p class="small warn-text">${tva}</p>` : ''}</div>` : ''}
      <div class="panel"><h2>Plan d'amortissement ${info('immo.plan')}</h2>
        ${rows.length ? `<div class="scroll-x"><table class="list compact bi-plan" id="im-plan" data-sans-cartes><thead><tr><th>Exercice</th><th>Période</th><th class="r">Jours</th><th class="r">Dotation</th><th class="r">Cumul</th><th class="r">VNC au 31/12</th></tr></thead><tbody>
          ${rows.map(r => `<tr class="${r.year === thisYear ? 'row-now' : ''}">
            <td class="k-an"><strong>${r.year}</strong>${r.year === thisYear ? ' <span class="small muted">(exercice en cours)</span>' : ''}</td>
            <td class="k-per nw">${C.fmtDate(r.from)} → ${C.fmtDate(r.to)}</td>
            <td class="k-jr r nw">${r.days}</td><td class="k-dot r nw"><strong>${C.money(r.annuity, cur)}</strong></td>
            <td class="k-cum r nw">${C.money(r.cumulated, cur)}</td><td class="k-vnc r nw">${C.money(r.nbv, cur)}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">Plan indisponible : vérifie la valeur, la durée et la date de mise en service.</div>'}
        ${dis ? `<p class="small muted mt">Ce tableau est le plan <b>d'origine</b>, celui qui aurait couru si le bien était resté. Il est sorti le ${C.fmtDate(dis.date)} : l'exercice ${dis.date.slice(0, 4)} n'a été amorti que jusqu'à ce jour-là (${C.money(C.round3(C.assetCumulated(a, dis.date) - C.assetCumulated(a, `${Number(dis.date.slice(0, 4)) - 1}-12-31`)), cur)}), et les suivants n'ont plus aucune dotation. C'est ce que montre le tableau des amortissements de l'exercice.</p>` : ''}
      </div>
      ${buy ? `<div class="panel"><h2>Achat d'origine</h2>
        <p class="small">Ce bien vient de cet achat : <a href="#/achat/${h(buy.id)}">${h(nomAchat(buy))}</a>${buy.number ? ` du ${C.fmtDate(buy.date)}` : ''}${buy.supplierId ? ', ' + h(supplierName(buy.supplierId)) : ''}. Modifier l'achat ne change pas cette fiche : la valeur immobilisée est recopiée à la création.</p></div>` : ''}
      ${a.notes ? `<div class="panel"><h2>Notes</h2><p class="small">${C.nl2br(a.notes)}</p></div>` : ''}
        </div>
        <aside class="ed-droite">
          <div class="panel ed-totaux">${resume}</div>
          ${aFacturer ? `<div class="panel ed-geste" id="ed-geste"><button class="btn btn-primary btn-grand" id="im-facturer">Facturer la cession</button>
            <p class="ed-phrase">${phrase} Il reste à facturer l'acheteur : la facture s'ouvre avec le bien et son prix.</p>`
          : brouillonCession ? `<div class="panel ed-geste" id="ed-geste"><button class="btn btn-primary btn-grand" id="im-cession-ouvrir">Émettre la facture de la cession</button>
            <p class="ed-phrase">${phrase} Sa facture est préparée${brouillonCession.clientId ? ' pour ' + h(clientName(brouillonCession.clientId)) : ''}, pas encore émise.</p>` : `<div class="panel ed-geste ed-geste-calme" id="ed-geste"><p class="ed-phrase ed-etat">${lfIc('coche', 16, 2.4)}<span>${phrase}</span></p>`}
            ${enLecture('assets') ? '' : `<div class="ed-deux"><button class="btn" id="edit-imm">Modifier</button><button class="btn" id="dispose">${dis ? 'Modifier la sortie' : 'Sortir du patrimoine'}</button></div>`}${gesteCession}</div>
        </aside>
      </div>`;
    if ($('#edit-imm')) $('#edit-imm').onclick = () => assetForm(a, () => render());
    if ($('#dispose')) $('#dispose').onclick = () => disposalForm(a, () => render());
    if ($('#im-facturer')) $('#im-facturer').onclick = () => navigate(`#/doc/new/facture/cession/${a.id}`);
    if ($('#im-cession-ouvrir')) $('#im-cession-ouvrir').onclick = () => navigate(`#/doc/${brouillonCession.id}`);
  }

  return { dessiner, fiche };
};
