// L'écran de la lecture d'une pièce d'achat par l'IA (1.390.387 ; docs/achats.md ; docs/leger.md, L21) : « Vérifier en série »,
// « Ce que SkanFact a compris », la facture électronique reçue, « Vérifier case par case », et la liste des cases à revoir que
// tous les écrans partagent. Il vivait dans app.js et partait avec
// la première ouverture de tout le monde ; il se charge avec la première lecture, et le service des écrans le garde pour le
// hors-ligne. L'application lui passe ses outils (`o`) ; `data` se relit à chaque appel, et quand une fusion la remplace.
// (1.390.392) `SkanLecture` est la lecture du support (plateforme/acces.js) : le même nom effaçait sa bande et sa fermeture.
window.SkanLecturePiece = function (o) {
  'use strict';
  const {
    $, $$, apresLeDoigt, argentLu, bindCombo, bindDateFields, bridge, C, closedBlock, combo, company, confirmDialog, dateFieldHtml,
    deepCopy, delaiAchat, enLecture, envoyerAuCabinet, field, fileSize, formValues, fournisseurDuLu, fournisseursEnService, frChiffre, h,
    ICONE_CHEVRON, lbl, lfIc, licenceBlock, lireChiffre, modal, navigate, newPurchase, nomSimple, ouvrirDeLaPile,
    pct, pileTriee, pl, plainError, poserRetenueLue, poserTaux, purchaseById, refus, refusLecture, render, save, supplierById, supplierForm,
    supplierName, symboleDevise, toast, toastUndo
  } = o;
  let data = o.donnees();

  // ---------- ce qu'une pièce lue par l'IA laisse à vérifier (1.390.387 ; docs/achats.md, « Le modèle lit, le code calcule ») ----------
  // UNE liste de cases à revoir, pour tous les écrans : « Ce que SkanFact a compris », « Vérifier case par case », « Vérifier
  // en série » et la pièce remplie. Le titre, le bouton, le bandeau, le message et la question à l'enregistrement comptent la
  // même chose. Un essai comptable (23/12/2026) : l'écart de total vu à la lecture se perdait en remplissant la pièce, le
  // bandeau disait « Aucune case douteuse », et l'achat faux s'enregistrait sans une question.

  // Ce qu'un écart dit, dans la devise de la pièce. Le total (ou le net à payer) d'abord : le hors taxes et la TVA d'une pièce
  // dont le total ne tombe pas n'en sont que la suite.
  const ecartsADire = ecarts => { const p = (ecarts || []).filter(e => e.quoi === 'total' || e.quoi === 'net'); return p.length ? p : (ecarts || []); };
  function phraseEcart(e, cur) {
    const m = x => argentLu(x, cur);
    // (1.390.446) Son total tombe, et elle demande moins : un acompte déjà versé (« Balance due »), pas une erreur de lecture.
    if (e.acompte) return `la pièce demande ${m(e.lu)} sur un total de ${m(e.calcule)} : les ${m(e.acompte)} de moins sont sans doute un acompte déjà versé${C.normCurrency(cur) === 'DT' ? ', ou une retenue à la source' : ''}. Enregistre l'achat en entier, cette somme se déduit dans ses règlements`;
    return e.quoi === 'total' ? `le total fait ${m(e.calcule)}, la pièce dit ${m(e.lu)}${e.timbre ? ' : la différence est le timbre (déjà compté dans une ligne\u00a0? vide « Timbre et frais »)' : ''}`
      : e.quoi === 'net' ? `le net à payer écrit sur la pièce est ${m(e.lu)}, l'achat fait ${m(e.calcule)}`
        : e.quoi === 'ht' ? `le hors taxes fait ${m(e.calcule)}, la pièce dit ${m(e.lu)}`
          : `la TVA${e.quoi === 'taux' ? ` à ${pct(e.taux)} %` : ''} fait ${m(e.calcule)}, la pièce dit ${m(e.lu)}`;
  }
  // (1.390.390) Des montants négatifs font un avoir ; dite « facture », la pièce garde sa case ouverte, et dit pourquoi.
  const phraseNature = d => (d.choisi === 'facture' ? 'ses montants sont négatifs : en facture, elle augmente ce que tu dois au fournisseur au lieu de le diminuer'
    : d.negatif && !d.lueAvoir ? 'ses montants sont négatifs, elle se compte en avoir : il diminue ce que tu dois au fournisseur' : 'elle se lit comme un avoir : il diminue ce que tu dois au fournisseur');
  // (1.390.446) Une monnaie que SkanFact ne tient pas : ses prix se liraient en dinars.
  const PHRASE_MONNAIE = 'la pièce est dans une monnaie que SkanFact ne tient pas : demande-la en dollars ou en euros, ou convertis ses prix';
  const horsListeLu = X => X.calcul.lignes.map((l, i) => (l.vatRate != null && !C.VAT_RATES.includes(Number(l.vatRate)) ? { ligne: i, taux: l.vatRate } : null)).filter(Boolean);
  // Le prix d'une ligne tel que la pièce l'écrit, quand il est TTC : « 3 × 5,900 = 17,700 TTC sur la pièce ».
  const ecritTtc = (l, qty, nb) => (l && l.ecrit ? `${l.ecrit.prix && Number(qty) !== 1 ? `${pct(qty)} × ${nb(Number(l.ecrit.prix))} = ` : ''}${nb(Number(l.ecrit.total))} TTC sur la pièce` : '');
  const valeursLues = d => d.valeurs.map(v => (/^\d{4}-\d{2}-\d{2}$/.test(v.valeur) ? C.fmtDate(v.valeur) : v.valeur));

  // Les cases que la lecture laisse ouvertes (X : `C.examenLecture`). `du` : « La lecture n'est pas sûre … » ; `phrase` : une
  // phrase entière ; `marques` : les champs de la pièce à montrer en ambre.
  function casesDeLecture(X, autre) {
    const L = X.prep.lines, out = [];
    const nom = i => `« ${(L[i] || {}).label || `ligne ${i + 1}`} »`;
    // Choisir une autre devise ne convertit pas les prix : seule la personne dit que c'est fait.
    if (X.calcul.deviseInconnue) out.push({ type: 'monnaie', phrase: PHRASE_MONNAIE, court: 'la pièce est dans une autre monnaie : ses prix se liraient en dinars', marques: [] });
    if (autre) out.push({ type: 'autre', phrase: `elle est adressée au matricule ${autre}, pas à celui de ton entreprise`, marques: [] });
    X.doutes.filter(d => d.ouvert).forEach(d => {
      // (1.390.390) Un taux écrit au pied, et pas sur la ligne, ne se dit pas « pas écrit ».
      if (d.source === 'taux') { out.push({ type: 'taux', propose: d.propose, phrase: `${(d.auPied || []).length ? `la pièce écrit sa TVA au pied, pas ${d.lignes.length === 1 && L.length > 1 ? `sur la ligne ${nom(d.lignes[0])}` : 'sur ses lignes'}` : `la pièce n'écrit ${d.nulle ? 'aucune TVA' : d.lignes.length === 1 && L.length > 1 ? `pas le taux ${C.deNom(nom(d.lignes[0]))}` : 'pas le taux de TVA'}`} : ${pct((L[d.lignes[0]] || {}).vatRate)} % est proposé, pas lu`, marques: d.lignes.map(i => ({ ligne: i, k: 'vatRate' })) }); return; }
      if (d.source === 'nature') { out.push({ type: 'nature', phrase: phraseNature(d), marques: [] }); return; }
      if (d.source === 'ligne') { out.push({ type: 'ligne', phrase: `le prix lu pour ${nom(d.ligne)} (${pct(d.recalculee.prix)}) ne donne pas le total de sa ligne (${pct(d.recalculee.total)}) : il est recalculé de ce total`, marques: [{ ligne: d.ligne, k: 'unitPrice' }] }); return; }
      const quoi = d.champ === 'numero' ? 'du numéro de facture' : d.champ === 'date' ? 'de la date' : d.champ === 'echeance' ? 'de l\'échéance' : d.champ === 'fournisseur' ? 'du fournisseur' : d.champ === 'matricule' ? 'de son matricule'
        : d.ligne != null && L[d.ligne] ? `${d.champ === 'prixUnitaire' ? 'du prix' : d.champ === 'tauxTva' ? 'du taux de TVA' : d.champ === 'totalLigne' ? 'du montant' : 'de la quantité'} ${C.deNom(nom(d.ligne))}`
          : d.champ === 'totalHT' ? 'du hors taxes' : d.champ === 'totalTVA' ? 'de la TVA' : 'du total';
      out.push({ type: 'doute', du: `${quoi} (${valeursLues(d).join(' ou ')} ?)`,
        marques: d.champ === 'numero' ? [{ k: 'number' }] : d.champ === 'date' ? [{ k: 'date' }] : d.champ === 'echeance' ? [{ k: 'dueDate' }]
          : d.ligne != null ? [{ ligne: d.ligne, k: d.champ === 'prixUnitaire' || d.champ === 'totalLigne' ? 'unitPrice' : d.champ === 'tauxTva' ? 'vatRate' : 'qty' }] : [] });
    });
    horsListeLu(X).forEach(x => out.push({ type: 'hors', phrase: `le taux ${pct(x.taux)} % lu pour ${nom(x.ligne)} n'est pas un taux que SkanFact propose : 19 % est mis à sa place`, marques: [{ ligne: x.ligne, k: 'vatRate' }] }));
    return out;
  }

  // Ce qui reste à revoir sur une pièce, MAINTENANT : les cases de la lecture pas encore vues, les montants de la pièce
  // recomparés à ce que l'achat fait, et ce qui lui manque. `dur` : redemandé à l'enregistrement (le reste a déjà son
  // contrôle à lui : le fournisseur, la date, le taux de change, la facture déjà saisie). Rien n'est gardé : tout se déduit.
  function resteDeLecture(lu, p) {
    const cur = p.currency || company().currency, controle = lu.lu ? C.controleLecture(p, lu.lu, company()) : null;
    const reste = (lu.cases || []).filter(c => !c.vu).map(c => Object.assign(c, { dur: true }));
    if (controle && controle.juste === false) ecartsADire(controle.ecarts).forEach(e => (e.acompte && p.kind !== 'avoir' ? lu.acompteVu || reste.push({ type: 'acompte', phrase: phraseEcart(e, cur), court: `${argentLu(e.acompte, cur)} déjà versés, sans doute un acompte`, marques: [] })
      : reste.push({ type: 'ecart', phrase: phraseEcart({ ...e, acompte: 0 }, cur), marques: [], dur: true })));
    if (controle && controle.juste === null) reste.push({ type: 'sanstotal', phrase: 'le total à payer ne se lit pas sur la pièce : compare-le', marques: [] });
    if (!p.supplierId && p.kind !== 'depense') reste.push({ type: 'fournisseur', phrase: 'le fournisseur est à choisir', marques: [] });
    if (!String(p.number || '').trim() && p.kind !== 'depense') reste.push({ type: 'numero', phrase: 'aucun numéro n\'est lu : il est obligatoire pour déduire la TVA', marques: [] });
    if (p.date > C.today()) reste.push({ type: 'futur', phrase: 'sa date est dans le futur', marques: [] });
    if (C.missingRate(p, company())) reste.push({ type: 'devise', phrase: 'le taux de change est à saisir', marques: [] });
    if (String(p.number || '').trim() && C.achatDoublon(data, p)) reste.push({ type: 'deja', phrase: `${p.number} est déjà dans tes achats`, marques: [] });
    return { reste, controle };
  }
  // Une ligne retirée de la pièce emporte ses cases, et les suivantes remontent d'un rang.
  function ligneRetiree(cases, i) {
    (cases || []).forEach(c => {
      const n = c.marques.length;
      c.marques = c.marques.filter(m => m.ligne !== i).map(m => (m.ligne > i ? { ...m, ligne: m.ligne - 1 } : m));
      if (n && !c.marques.length) c.vu = true;
    });
  }
  const majLu = t => String(t).replace(/^./, c => c.toUpperCase());

  // Le bandeau de la pièce remplie depuis la lecture : ce qui reste à vérifier, ou, plus rien ne restant, que tout l'a été (et
  // que les totaux tombent juste, net à payer compris : la phrase ne se lit que quand c'est vrai).
  function texteBandeauLu(lu, R, p) {
    const n = R.reste.length, dus = R.reste.filter(x => x.du).map(x => x.du), autres = R.reste.filter(x => !x.du).map(x => `${majLu(x.phrase)}.`);
    const liste = dus.length > 1 ? `${dus.slice(0, -1).join(', ')} et ${dus[dus.length - 1]}` : dus[0] || '';
    if (n) return { ton: 'ambre', ic: 'photo', titre: `Lue par l'IA : ${pl(n, 'case')} à vérifier`,
      corps: `${autres.length ? `${autres.join(' ')} ` : ''}${dus.length ? `La lecture n'est pas sûre ${liste}. ${dus.length > 1 ? 'Elles sont marquées' : 'Elle est marquée'} en ambre ; compare` : 'Compare'} avec ${lu.pdf ? 'le PDF' : 'la photo'} avant d'enregistrer.` };
    const vu = lu.tranches || lu.acompteVu || (lu.cases || []).length, a = Math.abs((R.controle && R.controle.arrondi) || 0);
    return { ton: 'info', ic: 'eclat', titre: `Lue par l'IA${vu ? ', et tout a été vérifié' : ''}`,
      corps: `${vu ? 'Les cases douteuses ont été tranchées' : 'Aucune case douteuse à la lecture'} ; les totaux tombent juste ${a ? `à ${argentLu(a, p.currency || company().currency)} près, l'arrondi des lignes` : C.auPlusPres(p.currency || company().currency)}${lu.acompteVu ? ' ; ce que la pièce ne demande plus se déduit dans ses règlements' : lu.lu && lu.lu.net != null ? ', net à payer compris' : ''}.` };
  }

  // La question avant d'écrire : ce que la lecture laisse encore ouvert. « Corriger » d'abord ; rien n'est interdit (la pièce,
  // ou la lecture, peut se tromper).
  function lectureOk(reste) {
    const L = reste.filter(x => x.dur);
    if (!L.length) return Promise.resolve(true);
    const ecart = L.length === 1 && L[0].type === 'ecart';
    return new Promise(resolve => {
      let dit = false;
      const fin = v => { if (!dit) { dit = true; resolve(v); } };
      modal(`<h2>${ecart ? 'Le total n\'est pas celui de la pièce' : `${pl(L.length, 'point')} de la lecture ${L.length > 1 ? 'restent' : 'reste'} à vérifier`}</h2>
        <ul class="lec-points" id="lec-points">${L.map(x => `<li>${h(majLu(x.du ? `la lecture n'est pas sûre ${x.du}` : x.phrase))}</li>`).join('')}</ul>
        <p class="small muted">La lecture peut se tromper, la pièce aussi : si l'achat est juste, enregistre-le.</p>
        <div class="modal-actions"><button class="btn" id="lec-quand">L'enregistrer quand même</button><button class="btn btn-primary" id="lec-corriger">${ecart ? 'Corriger' : 'Vérifier'}</button></div>`,
      (root, close) => {
        // `close` passe par la sortie de la fenêtre (« non ») : la réponse se dit avant.
        $('#lec-corriger', root).onclick = () => { fin(false); close(); };
        $('#lec-quand', root).onclick = () => { fin(true); close(); };
        setTimeout(() => { const b = $('#lec-corriger', root); if (b) b.focus(); }, 0);
      }, () => fin(false));
    });
  }

  // ── (1.390.308) « Vérifier en série » (maquette validée par Skander le 16/12/2026 : « je valide ») ──────────────────────
  // Ses mots : « on ne peut pas zoomer sur la photo » ; « ça ne montre pas les petits repères pour dire c'est là » ; « on est
  // obligé de vérifier une, revenir, l'autre, revenir ». UN écran : la pile à gauche, la photo au centre (zoom, glisser,
  // tourner, un repère par case lue), ce que l'IA a lu à droite ; « Enregistrer et passer à la suivante » (Entrée) fait les
  // MÊMES contrôles que la saisie (rôle, offre, fournisseur, date, devise, mois clôturé, doublon) et crée le même achat, sa
  // photo jointe. Les factures sans aucun doute s'enregistrent d'un coup, « Annuler » les retire toutes.
  const serie = { id: '', vue: '', zoom: 1, tx: 0, ty: 0, rot: 0, base: null, choix: {}, faites: 0, filtre: 'revoir', champ: '' };
  // (1.390.397) Ce qu'elle a corrigé en série ne vit qu'ici, jusqu'à « Enregistrer » : un rechargement l'effacerait.
  window.SkanEcrans.enMemoire('serie', () => (o.donnees().aVerifier || []).some(it => Object.keys(serie.choix[it.id] || {}).length) && 'tes corrections des factures lues');
  const autreAcheteurDe = lu => ((((lu && lu.remarques) || []).map(m => /matricule\s+(\S+), et pas celui de ta société/i.exec(String(m))).find(Boolean)) || [])[1] || '';
  // La catégorie de la dernière facture du même fournisseur : on ne la rechoisit pas à chaque pièce.
  const categorieHabituelle = supId => {
    if (!supId) return '';
    const der = (data.purchases || []).filter(x => x.supplierId === supId && x.category).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    return der ? der.category : '';
  };
  const choixDe = it => serie.choix[it.id] || (serie.choix[it.id] = {});
  // L'achat que la facture deviendra : celui que la saisie ferait de la même lecture (`C.examenLecture`, avec ce que la personne
  // a tranché ; newPurchase, le stock reconnu à son article suivi, l'échéance du délai du fournisseur), sa photo jointe telle
  // qu'elle est déjà déposée. La lecture gardée dans la pile ne change pas.
  function achatDeLaPile(it) {
    const c = choixDe(it), X = C.examenLecture(it.lecture || {}, c, data), prep = X.prep;
    if (c.number != null) prep.head.number = c.number;
    if (c.date) prep.head.date = c.date;
    const supplierId = c.supplierId || prep.head.supplierId || '';
    const p = newPurchase(prep.head.kind, supplierId);
    Object.assign(p, { number: prep.head.number, date: prep.head.date, subject: prep.head.subject, fees: prep.head.fees || 0, lines: prep.lines,
      category: c.category != null ? c.category : categorieHabituelle(supplierId), attachments: it.piece ? [it.piece] : [] });
    if (prep.head.currency && C.normCurrency(prep.head.currency) !== C.normCurrency(company().currency || 'TND')) Object.assign(p, { currency: prep.head.currency, exchangeRate: '' });
    p.dueDate = p.kind === 'avoir' ? '' : prep.head.dueDate || C.addDays(p.date, delaiAchat(supplierId));
    if (p.kind === 'avoir' && prep.head.refFacture) {
      const f = (data.purchases || []).find(x => !C.PURCHASE_LIES.includes(x.kind) && x.number === prep.head.refFacture && (!supplierId || x.supplierId === supplierId));
      if (f) Object.assign(p, { achatLie: f.id, tvaRecuperable: C.tvaRecuperable(f, company()) });
    }
    poserRetenueLue(p);
    const articleDe = C.articlesLus(data, p.lines);
    p.lines.forEach(l => {
      if (l.itemId || l.destination === 'stock') return;
      C.poserArticleLu(l, articleDe(l));
    });
    return { p, prep, X };
  }
  // Ce qui reste à revoir sur une facture, en mots ; `cle` : sans (rien à revoir), revoir, deja (déjà saisie ?), pas (pas lue).
  function examenPile(it) {
    if (it.statut !== 'lue') return { cle: 'pas', raisons: [it.motif || 'L\'IA ne l\'a pas lue.'] };
    const { p, prep, X } = achatDeLaPile(it);
    const c = choixDe(it), cur = p.currency || company().currency;
    const autre = autreAcheteurDe(it.lecture);
    const lu = { cases: casesDeLecture(X, c.autreOk ? '' : autre), lu: X.calcul.lu }, { reste, controle } = resteDeLecture(lu, p);
    // (1.390.387) Les mêmes cases que la lecture d'une seule facture : un taux non écrit, un avoir, un total qui ne tombe pas
    // sur le net à payer, un total illisible la sortent des « sans doute ».
    const ouverts = reste.filter(x => x.type === 'doute').length;
    const raisons = reste.filter(x => !['doute', 'deja', 'fournisseur', 'devise'].includes(x.type)).map(x => x.phrase);
    if (!p.supplierId) raisons.unshift(prep.head.supplierName ? `« ${prep.head.supplierName} » n'est pas dans tes fournisseurs` : 'aucun fournisseur lu');
    if (ouverts) raisons.push(pl(ouverts, 'case douteuse', 'cases douteuses'));
    if (C.missingRate(p, company())) raisons.push(`en ${p.currency} : le taux de change manque`);
    if (C.isClosedDate(data, p.date)) raisons.push('datée dans un mois clôturé');
    const jumeau = C.achatDoublon(data, p);
    // `points` : chaque case douteuse compte pour elle, comme à l'écran (« 2 cases douteuses » n'est qu'une raison).
    return { cle: jumeau ? 'deja' : raisons.length ? 'revoir' : 'sans', points: raisons.length + Math.max(0, ouverts - 1), p, prep, X, reste, controle, raisons, jumeau, t: C.purchaseTotals(p, company()), juste: controle ? controle.juste : null, autre, cur };
  }
  const SERIE_ETATS = { sans: ['Sans doute', 'payée'], revoir: ['À revoir', 'partielle'], deja: ['Déjà saisie ?', 'partielle'], double: ['En double ?', 'partielle'], pas: ['Pas lue', 'retard'] };
  function listeSerie() {
    const pile = pileTriee().map(it => ({ it, e: examenPile(it) }));
    // (02/01/2027) La même facture photographiée deux fois : par la règle de la saisie (`C.achatDoublon`), la seconde se dit. « Enregistrer les N sans doute » les
    // rangeait toutes les deux, et la TVA se comptait deux fois.
    const avant = [];
    pile.forEach(x => {
      if (!x.e.p) return;
      const j = x.e.cle === 'deja' ? null : C.achatDoublon({ purchases: avant.map(y => y.e.p) }, x.e.p);
      if (j) Object.assign(x.e, { cle: 'double', autrePhoto: avant.find(y => y.e.p === j).it.nom });
      avant.push(x);
    });
    if (serie.filtre !== 'revoir') return pile;
    const rang = { revoir: 0, deja: 1, double: 1, pas: 2, sans: 3 };
    return pile.slice().sort((a, b) => rang[a.e.cle] - rang[b.e.cle]);
  }
  // Enregistrer : les contrôles de la saisie (persist), dans le même ordre ; la facture quitte la pile.
  async function enregistrerDeLaPile(it) {
    const refus = m => { const z = $('#vs-refus'); if (z) { z.textContent = m; z.hidden = false; } toast(m, true); return false; };
    if (enLecture('purchases')) return refus(refusLecture('purchases'));
    if (licenceBlock('Enregistrer un nouvel achat', 'achats')) return false;
    const e = examenPile(it);
    if (e.cle === 'pas') return refus('Cette facture n\'a pas été lue : « Relire », ou ouvre la saisie complète.');
    const p = e.p;
    if (!p.supplierId) return refus('Choisis le fournisseur, ou crée sa fiche depuis la pièce.');
    if (!p.date) return refus('La date de la pièce est obligatoire.');
    if (C.missingRate(p, company())) return refus(`Cette facture est en ${p.currency} : ouvre la saisie complète pour indiquer le taux de change.`);
    if (!p.lines.some(l => (l.label || '').trim() || Number(l.unitPrice))) return refus('Aucune ligne lue : ouvre la saisie complète.');
    if (p.dueDate && p.dueDate < p.date) p.dueDate = '';
    if (closedBlock([p.date], 'Cette facture')) return false;
    if (e.jumeau) {
      const t = C.purchaseTotals(e.jumeau, company());
      if (!await confirmDialog(`La facture n° ${p.number} ${C.deNom(supplierName(p.supplierId))} est déjà dans tes achats (celle du ${C.fmtDate(e.jumeau.date)}, ${C.money(t.totalTTC, e.jumeau.currency || company().currency)}). La saisir une seconde fois compterait deux fois sa TVA et sa charge.`, 'L\'enregistrer quand même', true, { titre: 'Cette facture est déjà saisie' })) return false;
    }
    // (1.390.387) Ce que la lecture laisse ouvert se redemande ici aussi (le bouton comme la touche Entrée).
    if (!await lectureOk(e.reste)) return false;
    data.purchases.push(deepCopy(p));
    C.apprendreDevise(data, company(), p);
    data.aVerifier = (data.aVerifier || []).filter(x => x.id !== it.id);
    delete serie.choix[it.id];
    serie.faites++;
    save(true);
    return p;
  }
  function suivanteDeLaSerie(apres) {
    const l = listeSerie().map(x => x.it);
    const i = l.findIndex(x => x.id === apres);
    return (i >= 0 ? l.slice(i + 1).concat(l.slice(0, i)) : l).find(x => x.id !== apres) || null;
  }
  function ouvrirSerie(id) { serie.id = id || ''; if ((location.hash || '') === '#/achats/verifier') render(); else navigate('#/achats/verifier'); }

  // La photo : zoom (boutons, molette, pincement), glisser, tourner ; un repère par case située par l'IA.
  function appliquerVue() {
    const t = $('#vs-toile'); if (!t) return;
    t.style.transform = `translate(${serie.tx}px, ${serie.ty}px) scale(${serie.zoom})`;
    const r = $('#vs-rot'); if (r) r.style.transform = `rotate(${serie.rot}deg)`;
    const v = $('#vs-zoom'); if (v) v.textContent = `${Math.round(serie.zoom * 100)} %`;
  }
  function ajusterVue() {
    const vue = $('#vs-vue'), img = $('#vs-img');
    if (!vue || !img || !img.naturalWidth) return;
    const W = vue.clientWidth, H = vue.clientHeight, ratio = img.naturalWidth / img.naturalHeight;
    const w = Math.min(W - 24, (H - 24) * ratio);
    serie.base = { w, h: w / ratio };
    $('#vs-toile').style.width = `${w}px`;
    Object.assign(serie, { zoom: 1, tx: (W - w) / 2, ty: (H - w / ratio) / 2 });
    appliquerVue();
  }
  function zoomer(z, cx, cy) {
    const vue = $('#vs-vue'); if (!vue) return;
    const z2 = Math.min(6, Math.max(0.5, z));
    const x = cx == null ? vue.clientWidth / 2 : cx, y = cy == null ? vue.clientHeight / 2 : cy;
    serie.tx = x - (x - serie.tx) * (z2 / serie.zoom); serie.ty = y - (y - serie.ty) * (z2 / serie.zoom);
    serie.zoom = z2; appliquerVue();
  }
  function viserZone(cle, zone) {
    serie.champ = cle;
    $$('[data-vs-marque]').forEach(m => m.classList.toggle('on', m.dataset.vsMarque === cle));
    $$('[data-vs-ligne]').forEach(m => m.classList.toggle('on', m.dataset.vsLigne === cle));
    const vue = $('#vs-vue');
    if (!zone || !vue || !serie.base) return;
    const z = Math.max(serie.zoom, 2.4);
    const cx = (zone[0] + zone[2] / 2) / 1000 * serie.base.w, cy = (zone[1] + zone[3] / 2) / 1000 * serie.base.h;
    Object.assign(serie, { rot: 0, zoom: z, tx: vue.clientWidth / 2 - cx * z, ty: vue.clientHeight / 2 - cy * z });
    appliquerVue();
  }

  function vueVerifierSerie() {
    const pile = listeSerie();
    const total = pile.length + serie.faites;
    const tete = `<div class="page-head lf-tete vs-tete"><div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}<a href="#/achats">Achats et dépenses</a>${ICONE_CHEVRON}<span>Vérifier les factures lues</span></div><h1>Vérifier les factures lues</h1></div>`;
    if (!pile.length) {
      $('#view').innerHTML = `${tete}</div><div class="card vs-fini"><h2>${serie.faites ? `Tout est vérifié : ${pl(serie.faites, 'facture enregistrée', 'factures enregistrées')}` : 'Rien à vérifier'}</h2><p class="muted">Les factures lues par « Importer avec l'IA » arrivent ici.</p><button class="btn btn-primary" id="vs-retour">Revenir aux achats</button></div>`;
      $('#vs-retour').onclick = () => navigate('#/achats');
      return;
    }
    if (!pile.some(x => x.it.id === serie.id)) { serie.id = pile[0].it.id; serie.champ = ''; }
    const ici = pile.find(x => x.it.id === serie.id), it = ici.it, e = ici.e, c = choixDe(it);
    const sans = pile.filter(x => x.e.cle === 'sans');
    const rang = pile.findIndex(x => x.it.id === it.id);
    const cur = (e.p && e.p.currency) || company().currency;
    const zones = Object.assign({}, (it.lecture && it.lecture.zones) || {});
    // Le total : le « net à payer » si l'IA l'a situé, sinon son total hors taxes (vu sur une vraie facture, 16/12/2026).
    if (!zones.totalTTC && zones.totalHT) zones.totalTTC = zones.totalHT;
    // Les cases de la facture, dans l'ordre où on les lit ; chacune a son numéro, et son repère quand l'IA l'a située.
    const cases = [];
    const ajouter = (cle, nom, html, revoir) => cases.push({ cle, nom, html, revoir, zone: zones[cle] || null });
    if (e.cle !== 'pas') {
      // (1.390.387) Les doutes de `C.examenLecture` : le rang d'une ligne part de 0 (un doute sur la deuxième ligne s'affichait
      // sous la première, et la changeait).
      const X = e.X, doutes = X.doutes, nb = x => C.money(x, null, C.decimalsFor(cur));
      const doutesDe = champs => doutes.filter(d => d.source === 'ia' && champs.includes(d.champ));
      const ouvert = L => L.some(d => d.ouvert);
      const puces = (list, dire) => list.map(d => `<div class="vs-doute"><span>${h(d.raison || (d.source === 'taux' ? `${(d.auPied || []).length ? 'taux écrit au pied, pas ici' : 'taux non écrit'}, à trancher` : d.source === 'nature' ? 'à confirmer' : 'à vérifier'))} :</span>${d.valeurs.map((v, k) => `<button type="button" class="btn btn-sm${d.choisi === v.valeur ? ' btn-primary' : ''}" data-vs-doute="${h(d.cle)}" data-v="${h(v.valeur)}">${h(dire ? dire(v.valeur) : valeursLues(d)[k])}${v.juste ? ' ✓' : ''}</button>`).join('')}</div>`).join('');
      const enPct = v => `${pct(v)} %`;
      const fourn = e.p.supplierId ? `<b>${h(supplierName(e.p.supplierId))}</b><small>${c.supplierId ? 'choisi' : 'reconnu'}${e.prep.head.matricule ? ` · MF ${h(e.prep.head.matricule)} lu` : ''}</small>`
        : `<b>${h(e.prep.head.supplierName || 'aucun lu')}</b><small>pas dans tes fournisseurs</small>${e.prep.head.supplierName ? `<button type="button" class="btn btn-sm btn-primary" id="vs-creer">Créer « ${h(e.prep.head.supplierName)} »</button>` : ''}`;
      const dF = doutesDe(['fournisseur', 'matricule']), dN = doutesDe(['numero']), dD = doutesDe(['date', 'echeance']), dT = doutesDe(['totalHT', 'totalTVA', 'totalTTC']);
      ajouter('supplier', 'Fournisseur', `${fourn}<select id="vs-four" aria-label="Choisir le fournisseur"><option value="">ou choisir…</option>${(data.suppliers || []).filter(s => !s.archived).map(s => `<option value="${h(s.id)}"${s.id === e.p.supplierId ? ' selected' : ''}>${h(s.name)}</option>`).join('')}</select>${puces(dF)}`, !e.p.supplierId || ouvert(dF));
      const nature = doutes.filter(d => d.source === 'nature');
      if (nature.length) ajouter('nature', 'Nature', `<b>${e.p.kind === 'avoir' ? 'Avoir fournisseur' : 'Facture'}</b><small>${e.p.kind === 'avoir' ? `il diminue ce que tu dois au fournisseur${e.p.achatLie ? ` · il corrige ${h(e.prep.head.refFacture)}` : ''}` : nature[0].ouvert ? h(phraseNature(nature[0])) : 'choisi par toi'}</small>${puces(nature, v => (v === 'avoir' ? 'C\'est un avoir' : 'C\'est une facture'))}`, ouvert(nature));
      ajouter('number', 'N° de facture', `<input id="vs-num" value="${h(e.p.number || '')}" aria-label="Numéro de la facture">${it.lecture.ou && it.lecture.ou.number ? `<small>lu : « ${h(it.lecture.ou.number)} »</small>` : ''}${puces(dN)}`, !e.p.number || ouvert(dN));
      ajouter('date', 'Date', `<input id="vs-date" type="date" value="${h(e.p.date || '')}" aria-label="Date de la facture">${puces(dD)}`, C.isClosedDate(data, e.p.date) || e.p.date > C.today() || ouvert(dD));
      const hors = horsListeLu(X);
      e.p.lines.forEach((l, i) => {
        const dl = doutes.filter(d => d.ligne === i && d.source !== 'taux'), dt = doutes.filter(d => d.source === 'taux' && d.ligne === i), sansT = doutes.some(d => d.source === 'taux' && d.ouvert && d.lignes.includes(i)), h2 = hors.find(x => x.ligne === i);
        const ttc = ecritTtc(X.calcul.lignes[i], l.qty, nb);
        ajouter(`ligne:${i + 1}`, `Ligne ${i + 1}`, `<b>${h(l.label)}</b><small>${pct(C.round3(l.qty))} × ${C.money(l.unitPrice, cur)} = ${C.money((e.t.lines[i] || {}).ht || 0, cur)} · ${sansT ? 'TVA à trancher' : `TVA ${pct(l.vatRate)} %`}${l.destination === 'stock' ? ' · en stock' : ''}</small>${ttc ? `<small>${ttc}, hors taxes ici</small>` : ''}${h2 ? `<small>taux ${h(pct(h2.taux))} % lu : pas un taux proposé, mis à 19 %</small>` : ''}${puces(dl)}${puces(dt, enPct)}`, ouvert(dl) || ouvert(dt) || !!h2);
      });
      const toute = doutes.filter(d => d.cle === 'taux');
      if (toute.length) ajouter('taux', 'Taux de TVA', `<b>${toute[0].choisi != null ? `${h(pct(toute[0].choisi))} %` : `${h(pct((e.p.lines[toute[0].lignes[0]] || {}).vatRate))} % proposé`}</b><small>${toute[0].nulle ? 'la pièce n\'écrit aucune TVA' : (toute[0].auPied || []).length ? 'la pièce l\'écrit au pied, pas sur ses lignes' : 'la pièce ne l\'écrit pas'}${toute[0].choisi != null ? ' : choisi par toi' : ''}</small>${puces(toute, enPct)}`, ouvert(toute));
      const ecartsT = e.reste.filter(x => x.type === 'ecart' || x.type === 'acompte'), arrondi = Math.abs((e.controle && e.controle.arrondi) || 0);
      ajouter('totalTTC', 'Total', `<b>${C.money(e.t.totalTTC, cur)}</b><small>${e.juste === true ? `recalculé = ${X.calcul.lu.net != null ? 'net à payer' : 'total'} de la pièce, ${arrondi ? `à ${nb(arrondi)} près (l'arrondi des lignes)` : C.auPlusPres(cur)}` : e.juste === false ? `${h(ecartsT.map(x => x.phrase).join(' ; '))}${ecartsT.some(x => x.type === 'ecart') ? ' : vérifie les lignes, ou ouvre la saisie complète' : ''}` : 'aucun total à payer lu : compare avec la photo'}</small><small>HT ${nb(e.t.totalHT)} · TVA ${nb(e.t.totalVAT)}${e.t.fees ? ` · timbre ${nb(e.t.fees)}` : ''}</small>${puces(dT)}`, e.juste !== true || ouvert(dT));
      if (e.autre) ajouter('matricule', 'Adressée à', `<b>au matricule ${h(e.autre)}</b><small>pas celui de ton entreprise : vérifie qu'elle est bien à toi</small><label class="vs-ok"><input type="checkbox" id="vs-autre"${c.autreOk ? ' checked' : ''}> C'est bien ma facture</label>`, !c.autreOk);
    }
    const marques = cases.filter(x => x.zone).map(x => `<button type="button" class="vs-marque${x.revoir ? ' revoir' : ''}${serie.champ === x.cle ? ' on' : ''}" data-vs-marque="${h(x.cle)}" aria-label="Repère ${cases.indexOf(x) + 1} : ${h(x.nom)}" style="left:${x.zone[0] / 10}%;top:${x.zone[1] / 10}%;width:${x.zone[2] / 10}%;height:${x.zone[3] / 10}%"><span>${cases.indexOf(x) + 1}</span></button>`).join('');
    const [etat, ton] = SERIE_ETATS[e.cle];
    const cats = C.expenseCategories(data);
    const cat = e.p ? e.p.category : '';
    $('#view').innerHTML = `${tete}
        <div class="vs-avance"><div><b>${pl(serie.faites, 'enregistrée')} sur ${total}</b><span class="muted small">${pl(pile.length, 'reste', 'restent')}${sans.length ? ` · ${sans.length} sans aucun doute` : ''}</span></div><div class="pile-barre"><span style="width:${Math.round((serie.faites / total) * 100)}%"></span></div></div>
        <div class="actions">${sans.length ? `<button class="btn" id="vs-dun-coup">Enregistrer ${sans.length > 1 ? `les ${sans.length}` : 'celle'} sans doute…</button>` : ''}<button class="btn" id="vs-quitter">Quitter · la pile garde le reste</button></div></div>
      <div class="vs">
        <nav class="vs-liste card" aria-label="Les factures à vérifier">
          <div class="vs-filtres"><button type="button" class="btn btn-sm${serie.filtre === 'revoir' ? ' btn-primary' : ''}" data-vs-filtre="revoir">À revoir d'abord</button><button type="button" class="btn btn-sm${serie.filtre !== 'revoir' ? ' btn-primary' : ''}" data-vs-filtre="ordre">Dans l'ordre</button></div>
          <div class="vs-items">${pile.map(({ it: x, e: ex }) => { const l = x.lecture || {}; const [t2, ton2] = SERIE_ETATS[ex.cle]; return `<button type="button" class="vs-item${x.id === it.id ? ' on' : ''}" data-vs-item="${h(x.id)}"><span class="vs-i-t"><b>${h((ex.p && ex.p.supplierId && supplierName(ex.p.supplierId)) || l.supplier || (ex.cle === 'pas' ? 'Pas encore lue' : 'Fournisseur non lu'))}</b><small>${h(x.nom)}${l.totalTTC ? ` · ${C.money(Number(l.totalTTC), C.normCurrency(l.currency || company().currency))}` : ''}</small></span><span class="badge ${ton2}">${t2}</span></button>`; }).join('')}</div>
        </nav>
        <section class="vs-photo card" aria-label="La photo">
          <div class="vs-outils"><b class="vs-nom" title="${h(it.nom)}">${h(it.nom)}</b><span class="muted small">${it.piece && /pdf$/i.test(it.piece.name || '') ? 'PDF' : 'photo'} · lue par l'IA</span><span class="vs-esp"></span>
            <button type="button" class="btn btn-sm" id="vs-moins" aria-label="Réduire">−</button><span id="vs-zoom" class="vs-zv">100 %</span><button type="button" class="btn btn-sm" id="vs-plus" aria-label="Agrandir">+</button>
            <button type="button" class="btn btn-sm" id="vs-ajuster">Ajuster</button><button type="button" class="btn btn-sm" id="vs-tourner" aria-label="Tourner d'un quart de tour">↻ Tourner</button></div>
          <div class="vs-vue" id="vs-vue"><div class="vs-toile" id="vs-toile"><div class="vs-rot" id="vs-rot"><img id="vs-img" alt="${h(it.nom)}" draggable="false"><div class="vs-marques">${marques}</div></div></div><span class="vs-charge muted small" id="vs-charge">La photo se charge…</span></div>
          <p class="small muted vs-aide">Molette ou pincement pour zoomer, glisser pour se déplacer. Un clic sur une case à droite amène la photo dessus, agrandie. Orange : à revoir · vert : lu.</p>
        </section>
        <section class="vs-lu card" aria-label="Ce que l'IA a lu">
          <div class="vs-lu-t"><b>Facture ${rang + 1} sur ${pile.length}</b><span class="badge ${ton}">${e.cle === 'revoir' ? pl(e.points, 'point à revoir', 'points à revoir') : etat}</span></div>
          ${e.cle === 'pas' ? `<div class="bandeau ambre"><span class="txt"><b>L'IA n'a pas lu cette facture</b><span>${h(e.raisons[0])}</span></span></div>` : ''}
          ${e.cle === 'deja' ? `<div class="bandeau ambre"><span class="txt"><b>Déjà saisie ?</b><span>Le n° ${h(e.p.number)} est déjà dans tes achats, le ${h(C.fmtDate(e.jumeau.date))}. L'enregistrer une seconde fois compterait deux fois sa TVA.</span></span></div>` : ''}
          ${e.cle === 'double' ? `<div class="bandeau ambre"><span class="txt"><b>En double ?</b><span>Le n° ${h(e.p.number)} est aussi dans cette série, sur «\u00a0${h(e.autrePhoto)}\u00a0». Enregistre l'une et retire l'autre : les deux compteraient deux fois sa TVA.</span></span></div>` : ''}
          ${cases.map((x, i) => `<div class="vs-case${x.revoir ? ' revoir' : ''}${serie.champ === x.cle ? ' on' : ''}" data-vs-ligne="${h(x.cle)}"><button type="button" class="vs-num" data-vs-viser="${h(x.cle)}" aria-label="Montrer « ${h(x.nom)} » sur la photo"${x.zone ? '' : ' disabled title="L\'IA n\'a pas situé cette case sur la photo"'}>${i + 1}</button><div class="vs-c"><span class="vs-c-n">${h(x.nom)}</span>${x.html}</div></div>`).join('')}
          ${e.cle !== 'pas' ? `<label class="vs-cat">Catégorie de charge<select id="vs-cat"><option value="">— À choisir —</option>${cats.map(k => `<option${k === cat ? ' selected' : ''}>${h(k)}</option>`).join('')}</select>${cat && c.category == null ? '<small>comme la dernière fois chez ce fournisseur</small>' : ''}</label>` : ''}
          <p class="vs-refus" id="vs-refus" role="alert" hidden></p>
          <div class="vs-gestes">
            ${e.cle === 'pas' ? '<button type="button" class="btn btn-primary" id="vs-relire">Relire avec l\'IA</button>' : '<button type="button" class="btn btn-primary vs-ok-btn" id="vs-ok">Enregistrer et passer à la suivante <span class="touche-ecrite">· Entrée</span></button>'}
            <div class="vs-2"><button type="button" class="btn" id="vs-passer">Passer · plus tard</button><button type="button" class="btn" id="vs-retirer">Retirer de la pile</button></div>
            <button type="button" class="vs-lien" id="vs-complete">Ouvrir la saisie complète (lignes, stock, affaire, règlement)</button>
          </div>
        </section>
      </div>`;
    brancherSerie(it, e, cases);
  }

  function brancherSerie(it, e, cases) {
    const c = choixDe(it);
    const redessiner = () => vueVerifierSerie();
    $('#vs-quitter').onclick = () => navigate('#/achats');
    $$('[data-vs-filtre]').forEach(b => { b.onclick = () => { serie.filtre = b.dataset.vsFiltre; redessiner(); }; });
    $$('[data-vs-item]').forEach(b => { b.onclick = () => { serie.id = b.dataset.vsItem; serie.champ = ''; redessiner(); }; });
    $$('[data-vs-doute]').forEach(b => { b.onclick = () => { c[b.dataset.vsDoute] = b.dataset.v; redessiner(); }; });
    const parCle = cle => cases.find(x => x.cle === cle);
    $$('[data-vs-viser]').forEach(b => { b.onclick = () => { const x = parCle(b.dataset.vsViser); viserZone(b.dataset.vsViser, x && x.zone); }; });
    $$('[data-vs-marque]').forEach(b => { b.onclick = ev => { ev.stopPropagation(); viserZone(b.dataset.vsMarque, null); const l = $(`[data-vs-ligne="${CSS.escape(b.dataset.vsMarque)}"]`); if (l) l.scrollIntoView({ block: 'nearest' }); }; });
    if ($('#vs-four')) $('#vs-four').onchange = ev => { c.supplierId = ev.target.value; if (c.category == null) delete c.category; redessiner(); };
    if ($('#vs-creer')) $('#vs-creer').onclick = () => fournisseurDuLu({ name: e.prep.head.supplierName, matricule: e.prep.head.matricule || '' }, s => { c.supplierId = s ? s.id : ''; redessiner(); });
    if ($('#vs-num')) {
      const num = $('#vs-num');
      num.oninput = () => { c.number = num.value.trim(); };
      num.onchange = () => apresLeDoigt(() => { if (num.isConnected && !($('#vs-ok') || {}).disabled) redessiner(); });
    }
    if ($('#vs-date')) $('#vs-date').onchange = ev => { c.date = ev.target.value; redessiner(); };
    if ($('#vs-autre')) $('#vs-autre').onchange = ev => { c.autreOk = ev.target.checked; redessiner(); };
    if ($('#vs-cat')) $('#vs-cat').onchange = ev => { c.category = ev.target.value; };
    const suivante = () => { const s = suivanteDeLaSerie(it.id); serie.id = s ? s.id : ''; serie.champ = ''; redessiner(); };
    if ($('#vs-ok')) $('#vs-ok').onclick = async () => {
      const b = $('#vs-ok'); if (!b || b.disabled) return;
      b.disabled = true;
      const s = suivanteDeLaSerie(it.id);
      const p = await enregistrerDeLaPile(it);
      if (!p) { if (b.isConnected) b.disabled = false; return; }
      toast(`Enregistrée : ${supplierName(p.supplierId)}${p.number ? `, n° ${p.number}` : ''}`);
      serie.id = s ? s.id : ''; serie.champ = ''; redessiner();
    };
    $('#vs-passer').onclick = suivante;
    $('#vs-retirer').onclick = () => {
      const s = suivanteDeLaSerie(it.id);
      data.aVerifier = (data.aVerifier || []).filter(x => x.id !== it.id);
      save(true); serie.id = s ? s.id : ''; redessiner();
      toastUndo(`« ${it.nom} » retirée de la pile`, () => { data.aVerifier = (data.aVerifier || []).concat([it]); save(true); serie.id = it.id; if ((location.hash || '') === '#/achats/verifier') redessiner(); });
    };
    $('#vs-complete').onclick = () => ouvrirDeLaPile(it);
    if ($('#vs-relire')) $('#vs-relire').onclick = async () => {
      const b = $('#vs-relire'); b.disabled = true; b.textContent = 'Lecture…';
      try {
        const file = await bridge.ocrDepuisPiece(it.piece);
        const lecture = await bridge.ocrRead(file.path, { ia: true });
        Object.assign(it, { statut: 'lue', lecture, motif: '' }); save(true);
      } catch (err) { it.motif = err.message || 'Erreur inconnue.'; save(true); toast(plainError(err), true); }
      if ((location.hash || '') === '#/achats/verifier') redessiner();
    };
    if ($('#vs-dun-coup')) $('#vs-dun-coup').onclick = () => enregistrerSansDoute();
    // La photo.
    $('#vs-plus').onclick = () => zoomer(serie.zoom * 1.5);
    $('#vs-moins').onclick = () => zoomer(serie.zoom / 1.5);
    $('#vs-ajuster').onclick = () => { serie.rot = 0; serie.champ = ''; ajusterVue(); $$('[data-vs-marque], [data-vs-ligne]').forEach(m => m.classList.remove('on')); };
    $('#vs-tourner').onclick = () => { serie.rot = (serie.rot + 90) % 360; appliquerVue(); };
    const vue = $('#vs-vue');
    vue.addEventListener('wheel', ev => { ev.preventDefault(); const r = vue.getBoundingClientRect(); zoomer(serie.zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), ev.clientX - r.left, ev.clientY - r.top); }, { passive: false });
    const doigts = new Map(); let pince = null;
    vue.addEventListener('pointerdown', ev => { if (ev.target.closest('.vs-marque')) return; vue.setPointerCapture(ev.pointerId); doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); vue.classList.add('tient'); });
    vue.addEventListener('pointermove', ev => {
      const avant = doigts.get(ev.pointerId); if (!avant) return;
      doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (doigts.size === 2) {
        const [a, b] = [...doigts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pince) { const r = vue.getBoundingClientRect(); zoomer(serie.zoom * (d / pince), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); }
        pince = d; return;
      }
      serie.tx += ev.clientX - avant.x; serie.ty += ev.clientY - avant.y; appliquerVue();
    });
    const lacher = ev => { doigts.delete(ev.pointerId); if (doigts.size < 2) pince = null; if (!doigts.size) vue.classList.remove('tient'); };
    vue.addEventListener('pointerup', lacher); vue.addEventListener('pointercancel', lacher);
    const img = $('#vs-img');
    // La même facture redessinée (une puce tranchée, une case corrigée) garde son zoom ; une autre s'ajuste.
    const meme = serie.vue === it.id && serie.base;
    serie.vue = it.id;
    img.onload = () => {
      const ch = $('#vs-charge'); if (ch) ch.remove();
      if (meme) { $('#vs-toile').style.width = `${serie.base.w}px`; appliquerVue(); return; }
      const garde = serie.champ; ajusterVue();
      if (garde) { const x = parCle(garde); viserZone(garde, x && x.zone); }
    };
    const pdf = it.piece && /\.pdf$/i.test(it.piece.name || '');
    Promise.resolve(it.piece && bridge.apercuPiece ? bridge.apercuPiece(it.piece.file) : null).then(async a => {
      if (!a) throw new Error('aperçu');
      const adresse = pdf || /pdf/i.test(a.type || '') ? ((await bridge.apercuPdf(a.blob, 1600, 1)) || {}).adresse : a.adresse;
      if (!adresse) throw new Error('aperçu');
      if (img.isConnected) img.src = adresse;
    }).catch(() => { const ch = $('#vs-charge'); if (ch) ch.textContent = 'La photo ne s\'affiche pas ici : « Ouvrir la saisie complète » la montre.'; });
  }
  // Entrée : enregistrer et passer à la suivante (hors d'une liste déroulante, d'une fenêtre ou d'un bouton qui a le focus).
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' || ev.isComposing || (location.hash || '') !== '#/achats/verifier') return;
    const t = ev.target;
    if ($('#modal-root') && $('#modal-root').children.length) return;
    if (t && (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.tagName === 'A')) return;
    const b = $('#vs-ok'); if (!b) return;
    if (t && t.tagName === 'INPUT') t.dispatchEvent(new Event('change', { bubbles: true }));
    ev.preventDefault();
    setTimeout(() => { const b2 = $('#vs-ok'); if (b2) b2.click(); }, 0);
  });
  // Les factures sans aucun doute, d'un coup : la liste comptée, « Annuler » retire tout.
  async function enregistrerSansDoute() {
    if (enLecture('purchases')) return toast(refusLecture('purchases'), true);
    if (licenceBlock('Enregistrer de nouveaux achats', 'achats')) return;
    const lot = listeSerie().filter(x => x.e.cle === 'sans');
    if (!lot.length) return;
    const cur = company().currency;
    const ttc = C.round3(lot.reduce((t, x) => t + x.e.t.totalTTC, 0)), tva = C.round3(lot.reduce((t, x) => t + (x.e.t.totalVAT || 0), 0));
    const une = lot.length === 1;
    const oui = await confirmDialog(`${une ? 'L\'IA n\'a aucun doute sur elle' : 'Pour chacune, l\'IA n\'a aucun doute'}, et SkanFact l'a vérifiée : le fournisseur est reconnu, elle est adressée à ton entreprise, le total recalculé tombe juste sur celui de la pièce, son taux de TVA y est écrit, elle n'est pas déjà saisie, et son mois n'est pas clôturé. ${pl(lot.length, 'facture')}, ${C.money(ttc, cur)} TTC, dont ${C.money(tva, cur)} de TVA. ${une ? 'Elle entre avec sa photo jointe ; « Annuler » juste après la retire' : 'Chacune entre avec sa photo jointe ; « Annuler » juste après les retire toutes'}.`, une ? 'Enregistrer' : `Enregistrer les ${lot.length}`, false, { titre: une ? 'Enregistrer cette facture sans doute ?' : `Enregistrer les ${pl(lot.length, 'facture')} sans doute ?` });
    if (!oui) return;
    const crees = [], retires = [];
    lot.forEach(({ it, e }) => { data.purchases.push(deepCopy(e.p)); C.apprendreDevise(data, company(), e.p); crees.push(e.p.id); retires.push(it); delete serie.choix[it.id]; });
    const ids = new Set(retires.map(x => x.id));
    data.aVerifier = (data.aVerifier || []).filter(x => !ids.has(x.id));
    serie.faites += crees.length;
    save(true); vueVerifierSerie();
    toastUndo(`${pl(crees.length, 'facture enregistrée', 'factures enregistrées')} d'un coup`, () => {
      data.purchases = data.purchases.filter(x => !crees.includes(x.id));
      data.aVerifier = (data.aVerifier || []).concat(retires);
      serie.faites -= crees.length;
      save(true); if ((location.hash || '') === '#/achats/verifier') vueVerifierSerie();
    });
  }

  // ---------- validation de ce qui a été lu sur la photo (4.2.0) ----------
  // C'est ici que se joue la règle la plus importante du module : l'application ne remplit jamais toute
  // seule. Elle montre ce qu'elle a cru lire, signale ce qui ne colle pas, et attend un clic.
  // `o.source` vaut 'teif' pour une facture électronique (H1) : la même relecture, mais ce qui a été lu
  // est EXACT (un XML ne se devine pas) et ses remarques sont celles du recomptage, pas d'une machine.
  function ocrReviewForm(read, file, done, o) {
    o = o || {};
    // Où chaque champ a été lu sur la pièce (brique 84 ; 14 § 2.3) : la ligne lue, en petit sous le champ,
    // en entier (elle passe à la ligne sur un téléphone : c'est elle qui dit d'où vient le chiffre).
    const luIci = (...cles) => {
      const lu = cles.map(k => o.ou && o.ou[k]).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ');
      return lu ? `<span class="small muted lu-ici" title="${h(lu)}" style="display:block;margin-top:3px;overflow-wrap:anywhere">Lu : « ${h(lu)} »</span>` : '';
    };
    const ici = (html, k) => { const s = luIci(k); return s ? html.replace(/<\/(label|div)>\s*$/, `${s}</$1>`) : html; };
    const teif = o.source === 'teif';
    const cur = (read && read.currency && C.normCurrency(read.currency)) || company().currency;
    // Toute la normalisation (nombres, dates, reconnaissance du fournisseur, avertissements) vit dans
    // core.js : elle est testable sans Electron, ce qui compte quand on manipule ce qu'une machine a cru lire.
    // (1.390.387) Une pièce lue par l'IA part des choix déjà faits (`o.choix`) et du même calcul que « Ce que SkanFact a compris ».
    const X = read && read.moteur === 'ia' ? C.examenLecture(read, o.choix || {}, data) : null;
    const prep = X ? X.prep : C.ocrToPurchase(read, data);
    // `o.categorie` : celle déjà choisie sur la page de lecture (elle ne se perd pas en passant à la vérification).
    const head = { ...prep.head, category: o.categorie || '', ...(o.supplierId ? { supplierId: o.supplierId } : {}), ...(o.numero != null ? { number: o.numero } : {}) };
    const lu = X ? { cases: casesDeLecture(X, autreAcheteurDe({ remarques: o.remarques })), lu: X.calcul.lu, tranches: X.doutes.filter(d => d.choisi != null && !d.ouvert).length } : null;
    const vues = (i, k) => { if (lu) lu.cases.forEach(c => { const n = c.marques.length; c.marques = c.marques.filter(m => !(m.ligne === i && m.k === k)); if (n && !c.marques.length) c.vu = true; }); };
    const lines = prep.lines;

    const computed = () => C.round3(lines.reduce((a, l) => a + l.qty * l.unitPrice, 0));
    const gapHT = () => prep.readHT == null ? null : C.round3(computed() - prep.readHT);

    const autre = head.kind === 'avoir' && head.refFacture
      ? data.purchases.find(x => x.kind !== 'avoir' && x.number === head.refFacture && (!head.supplierId || x.supplierId === head.supplierId)) : null;
    // (1.163.0, maquette achat « Vérifier case par case ») La pièce à gauche, chaque case à droite avec ce qui a été lu dessous,
    // le contrôle qui se refait à chaque frappe, le geste au pied. Elle remplace la fenêtre « Ce que SkanFact a lu » : ses
    // phrases en vrac, une liste qui sortait du cadre, des euros comptés en millimes (vu par Skander le 27/10/2026).
    const base = C.normCurrency(company().currency);
    const enDevise = cur !== base;
    const fichierVu = file && file.path ? bridge.fichierALire(file.path) : null;
    const urlVue = fichierVu && /^image\//.test(fichierVu.type || '') ? URL.createObjectURL(fichierVu) : '';
    const pdfVu = fichierVu && /pdf/i.test(fichierVu.type || '') && bridge.apercuPdf;
    const docHtml = urlVue ? `<img src="${urlVue}" alt="${h(file.name)}">` : pdfVu ? '<span class="small muted">La première page se prépare…</span>' : `<span class="vc-sans">${lfIc(teif ? 'piece' : 'photo', 28)}<b>${h(file.name)}</b><small>${teif ? 'chaque montant vient du fichier signé' : 'la pièce n\'est plus là pour la montrer'}</small></span>`;
    modal(`<div class="vc-tete"><h2>${teif ? (head.kind === 'avoir' ? 'La facture d\'avoir électronique' : 'La facture électronique') + (head.number ? ' ' + h(head.number) : '') : 'Vérifier case par case'}</h2>
        <span class="small muted">${h(file.name)} · ${teif ? 'lue sans rien envoyer nulle part, chaque montant recompté · ' : ''}rien n'entre dans tes données avant « Remplir la pièce »</span></div>
      <div class="vc-corps"><div class="vc-doc" id="vc-doc">${docHtml}</div>
      <div class="vc-form">
      <form id="orf">
        <section class="vc-g"><h4>Le fournisseur</h4>
        <div class="field obligatoire">${lbl('Fournisseur', 'ocr.supplier')}
          ${combo({ name: 'supplierId', value: head.supplierId, items: fournisseursEnService(head.supplierId).map(x => ({ v: x.id, label: x.name, sub: x.matricule || '', text: `${x.name} ${x.matricule || ''}` })), placeholder: '— À choisir —', search: 'Rechercher un fournisseur…', add: head.supplierName && !head.supplierId ? `+ Créer « ${h(head.supplierName)} »` : '+ Nouveau fournisseur' })}${luIci('supplier', 'matricule')}
        </div></section>
        <section class="vc-g"><h4>La pièce</h4>
        <div class="vc-2">${ici(field(lbl('Numéro de la facture', 'buy.number'), 'number', head.number, 'text', ''), 'number')}
        ${ici(dateFieldHtml(lbl('Date', 'buy.date'), 'date', head.date, { obligatoire: true }), 'date')}</div>
        <div class="vc-2">${ici(dateFieldHtml(lbl('Échéance', 'buy.due'), 'dueDate', head.dueDate, { clearable: true }), 'dueDate')}
        <div class="field">${lbl('Catégorie de charge', 'buy.category')}
          ${combo({ name: 'category', value: head.category, items: C.expenseCategories(data).map(c => ({ v: c, label: c })), placeholder: '— À choisir —', search: 'Rechercher une catégorie…' })}
        </div></div>
        ${enDevise ? `<label class="field vc-devise">${lbl('Devise', 'buy.currency')}<span class="vc-taux">${h(symboleDevise(cur))} · 1 ${h(symboleDevise(cur))} = <input type="text" inputmode="decimal" data-montant autocomplete="off" name="exchangeRate" class="num" placeholder="taux" aria-label="Taux de change : 1 ${h(cur)} en ${h(base)}"> ${h(base)}</span><span class="small muted lu-ici">lue sur la pièce · le taux du jour de la pièce, À VÉRIFIER\u2060 avec ton cabinet</span></label>` : ''}
        <div class="vc-2">${ici(field(lbl(`Timbre et frais (${h(symboleDevise(cur))})`, 'buy.fees'), 'fees', head.fees, 'number', `step="${1 / 10 ** C.decimalsFor(cur)}" min="0" class="num"`), 'fees')}
        ${ici(`<label class="field">${lbl('Objet', 'buy.subject')}<input type="text" name="subject" value="${h(head.subject)}"></label>`, 'subject')}</div></section>
      </form>
      <section class="vc-g"><h4>Les lignes <small>· ${h(symboleDevise(cur))}, ${C.auPlusPres(cur)}</small></h4>
        <table class="lines-edit buy-lines"><thead><tr><th>Désignation</th><th class="r" style="width:70px">Qté</th><th class="r" style="width:100px">P.U. HT</th><th style="width:80px">TVA</th><th class="r" style="width:118px">Total HT</th><th></th></tr></thead>
          <tbody id="orf-lines"></tbody></table>
        <div class="inline mt"><button type="button" class="btn btn-sm" id="orf-add">+ Ligne</button>
          <span class="small muted" id="orf-sum"></span></div></section>
      <section class="vc-g"><h4>Le contrôle <small>· se refait à chaque frappe</small></h4><div id="ocr-warn"></div></section>
      </div></div>
      <div class="vc-pied"><span class="small muted" id="vc-reste"></span><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">${lfIc('coche', 15, 2.4)}Remplir la pièce</button></div>`,
      (root, close) => {
        const supCombo = bindCombo($('[data-combo=supplierId]', root), {
          items: fournisseursEnService(head.supplierId).map(x => ({ v: x.id, label: x.name, text: x.name })), placeholder: '— À choisir —',
          onAdd: saisi => supplierForm(null, sup => {
            supCombo.setItems(fournisseursEnService(sup.id).map(x => ({ v: x.id, label: x.name, text: x.name })));
            supCombo.setValue(sup.id);
          }, head.supplierName && !head.supplierId ? Object.assign({ name: saisi || head.supplierName, matricule: head.matricule || '' },
            // Une facture électronique porte aussi l'adresse et les contacts du fournisseur : la fiche naît complète.
            teif && read.fournisseur ? { address: read.fournisseur.adresse || '', phone: read.fournisseur.telephone || '', email: read.fournisseur.email || '' } : {}) : { name: saisi })
        });
        bindCombo($('[data-combo=category]', root), { items: C.expenseCategories(data).map(c => ({ v: c, label: c })), placeholder: '— À choisir —' });
        bindDateFields(root);
        if (pdfVu) bridge.apercuPdf(fichierVu, 900).then(r => { const z = $('#vc-doc', root); if (z) z.innerHTML = r ? `<img src="${r.adresse}" alt="Première page de « ${h(file.name)} »">${r.pages > 1 ? `<p class="small muted">Page 1 sur ${r.pages}</p>` : ''}` : '<span class="small muted">Ce PDF ne se montre pas ici.</span>'; });

        // (1.163.0) Ce que le contrôle laisse à revoir en remplissant la pièce : la phrase « elles restent en ambre sur la pièce »
        // se tient (la pièce le dit dans son bandeau « Lue par l'IA »).
        const drawLines = () => {
          $('#orf-lines', root).innerHTML = lines.map((l, i) => `<tr data-i="${i}">
            <td><input type="text" data-k="label" value="${h(l.label)}">${l.ttcLu && l.ttcTicket != null ? `<small class="muted">${argentLu(l.ttcTicket, cur)} TTC sur la pièce</small>` : ''}</td>
            <td><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-k="qty" value="${h(frChiffre(l.qty))}"></td>
            <td><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-k="unitPrice" value="${h(frChiffre(l.unitPrice))}"></td>
            <td><select data-k="vatRate">${C.VAT_RATES.map(r => `<option value="${r}" ${Number(l.vatRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}</select></td>
            <td class="total">${argentLu(C.round3(l.qty * l.unitPrice), cur)}</td>
            <td class="line-tools"><button type="button" class="btn btn-ghost btn-sm" data-rm="${i}" title="Supprimer">✕</button></td></tr>`).join('');
          $$('[data-k]', $('#orf-lines', root)).forEach(el => el.oninput = el.onchange = () => {
            const i = Number(el.closest('tr').dataset.i);
            vues(i, el.dataset.k);
            if (el.dataset.k === 'vatRate') poserTaux(lines[i], Number(el.value), cur);
            else {
              lines[i][el.dataset.k] = el.type === 'number' || el.dataset.montant !== undefined ? lireChiffre(el) : el.value;
              if (el.dataset.k !== 'label') { delete lines[i].ttcTicket; delete lines[i].ttcLu; }
            }
            drawLines();
          });
          $$('[data-rm]', $('#orf-lines', root)).forEach(b => b.onclick = () => { lines.splice(Number(b.dataset.rm), 1); if (lu) ligneRetiree(lu.cases, Number(b.dataset.rm)); if (!lines.length) lines.push({ label: '', qty: 1, unit: '', unitPrice: 0, vatRate: 19, destination: 'charge', deductible: true }); drawLines(); });
          const g = gapHT();
          $('#orf-sum', root).innerHTML = `Total des lignes : <b>${argentLu(computed(), cur)}</b> HT`
            + (prep.readHT != null ? ` · total lu sur la pièce : ${argentLu(prep.readHT, cur)}${lu ? ' HT' : ''}` : '') + luIci('totalHT');
          const taux = $('[name=exchangeRate]', root);
          if (taux && taux.closest('.vc-taux')) taux.closest('.vc-taux').classList.toggle('ok', lireChiffre(taux) > 0);
          // (1.390.387) Pour l'IA, la même liste que partout (`resteDeLecture`) : le net à payer, la TVA et les cases pas sûres.
          const piece = { ...head, lines, currency: cur, supplierId: $('input[name=supplierId]', root).value, number: ($('[name=number]', root).value || '').trim(), date: $('input[name=date]', root).value || head.date, fees: lireChiffre($('[name=fees]', root)) || 0, exchangeRate: enDevise ? (taux ? lireChiffre(taux) : '') : 1 };
          const R = lu ? resteDeLecture(lu, piece) : null, tt = lu ? R.controle.totaux : null;
          const ctl = lu ? [
            ['Le fournisseur', !!piece.supplierId, piece.supplierId ? 'choisi' : 'aucun reconnu : choisis-le, ou crée-le depuis la liste'],
            ...(R.controle.juste ? [['Le total', true, `recalculé ${argentLu(tt.totalTTC, cur)} = ${lu.lu.net != null ? 'net à payer' : 'total'} de la pièce, ${R.controle.arrondi ? `à ${argentLu(Math.abs(R.controle.arrondi), cur)} près (l'arrondi des lignes)` : C.auPlusPres(cur)} · HT ${argentLu(tt.totalHT, cur)}, TVA ${argentLu(tt.totalVAT, cur)}`]] : []),
            ...(enDevise && piece.exchangeRate > 0 ? [['La devise', true, `1 ${symboleDevise(cur)} = ${frChiffre(piece.exchangeRate)} ${base}`]] : []),
            ...R.reste.filter(x => x.type !== 'fournisseur').map(x => [({ ecart: 'Le total', acompte: 'Le net à payer', monnaie: 'La devise', sanstotal: 'Le total', numero: 'Le numéro', futur: 'La date', devise: 'La devise', deja: 'Déjà saisie ?', autre: 'Le destinataire', taux: 'Le taux de TVA', hors: 'Le taux de TVA', nature: 'La nature', ligne: 'Un prix' })[x.type] || 'La lecture', false,
              x.type === 'devise' ? `en ${cur} : le taux de change, ci-dessus, avant d'enregistrer` : majLu(x.du ? `la lecture n'est pas sûre ${x.du}` : x.phrase)]),
            // Ce que le serveur dit encore de la pièce, sans que rien soit à revoir : la retenue, la FODEC, la remise en pied.
            ...(o.remarques || []).filter(m => /retenue à la source|FODEC|remise de/i.test(m)).map(m => ['À savoir', true, m])
          ] : [
            ['Le fournisseur', !!$('input[name=supplierId]', root).value, $('input[name=supplierId]', root).value ? 'choisi' : 'aucun reconnu : choisis-le, ou crée-le depuis la liste'],
            ['Le total', g == null || Math.abs(g) <= 0.005, g == null ? `lignes : ${argentLu(computed(), cur)} HT, aucun total lu pour comparer` : Math.abs(g) <= 0.005 ? `recalculé ${argentLu(computed(), cur)} = total lu ${argentLu(prep.readHT, cur)} HT, ${C.auPlusPres(cur)}` : `les lignes font ${argentLu(computed(), cur)}, la pièce dit ${argentLu(prep.readHT, cur)} : un écart de ${argentLu(g, cur)}`],
            ...(!read.number ? [['Le numéro', !!($('[name=number]', root).value || '').trim(), 'obligatoire pour déduire la TVA : saisis-le']] : []),
            ...(enDevise ? [['La devise', !!(taux && lireChiffre(taux) > 0), taux && lireChiffre(taux) > 0 ? `1 ${symboleDevise(cur)} = ${frChiffre(lireChiffre(taux))} ${base}` : `en ${cur} : le taux de change, ci-dessus, avant d'enregistrer`]] : []),
            ...(head.kind === 'avoir' && head.refFacture && !autre ? [['La facture corrigée', false, `${head.refFacture} n'est pas dans tes achats : l'avoir sera enregistré sans y être rattaché`]] : []),
            // Ce que le serveur a remarqué en lisant (le destinataire, la devise, le total) : redit ici, une ligne chacun.
            // (Le total lu et la devise ont déjà leur ligne, refaite à chaque frappe.)
            ...(o.remarques || []).filter(m => !/^La pièce est en [A-Z]{3}|^Recompt/i.test(m)).map(m => [/matricule/i.test(m) ? 'Le destinataire' : 'La lecture', /celui de la pièce|tombe juste/i.test(m), m])
          ];
          $('#ocr-warn', root).innerHTML = ctl.map(([n, ok, t]) => `<div class="ac-lec-l ${ok ? 'sur' : 'douteux'}"><span class="st">${ok ? lfIc('coche', 12, 3) : '!'}</span><span class="n">${h(n)}</span><span class="v"><span class="vt">${h(t)}</span></span></div>`).join('');
          const reste = ctl.filter(x => !x[1]).length;
          $('#vc-reste', root).textContent = reste ? `${pl(reste, 'case')} à revoir : ${reste > 1 ? 'elles restent' : 'elle reste'} en ambre sur la pièce` : 'Tout est vérifié';
        };
        drawLines();
        $('#orf-add', root).onclick = () => { lines.push({ label: '', qty: 1, unit: '', unitPrice: 0, vatRate: 19, destination: 'charge', deductible: true }); drawLines(); };
        $('#orf', root).oninput = $('#orf', root).onchange = e => { if (e && e.target && e.target.name) vues(undefined, e.target.name); drawLines(); };
        $('#ok', root).onclick = () => {
          const v = formValues($('#orf', root));
          if (!v.supplierId) return refus($('[name=supplierId]', root), 'Choisis le fournisseur : sans lui, l\'achat n\'est rattaché à personne.');
          close();
          const extra = teif || head.kind === 'avoir' ? {
            kind: head.kind, achatLie: autre ? autre.id : '',
            ...(head.currency && head.currency !== C.normCurrency(company().currency) ? { currency: head.currency } : {}),
            ...(head.refTtn ? { notes: `Référence TTN : ${head.refTtn}` } : {})
          } : {};
          done({ head: { supplierId: v.supplierId, number: v.number || '', date: v.date || C.today(), dueDate: v.dueDate || '',
            subject: v.subject || '', category: v.category || '', fees: Number(v.fees) || 0, currency: cur, exchangeRate: enDevise ? (Number(v.exchangeRate) > 0 ? Number(v.exchangeRate) : '') : 1, ...extra }, lines,
            ...(lu ? { lu: { ...lu, zones: [], photo: file.name, pdf: /\.pdf$/i.test(file.name || '') } } : {}) });
        };
      }, () => { if (urlVue) URL.revokeObjectURL(urlVue); }, { classe: 'modal-vc' });
  }

  // ---------- les deux pages d'une pièce lue : « Ce que SkanFact a compris » et « Ce que dit le fichier El Fatoora » ----------
  // (1.390.390, L21) Elles vivaient dans la page de l'achat, qui leur prête maintenant ses gestes (`page`).
  function pageLue(page) {
    const {
      apercuFichier, appliquerLecture, avecCabinet, brancherEnGrand, creerOuChoisir, fermerLecture, gesteEnGrand, lirePhoto,
      lignesHorsStock, lignesSansArticle, motsLu, pageLecture, peindrePdfs, pieceLue, retenueChoisie, sortirDuChoix, supplierItems, tenirLecture, untouch
    } = page;
    // (1.390.391) La retenue que l'achat portera, dite de même par les deux pages, sur `pieceLue` : elles l'annonçaient à 3 %
    // sous le seuil, et la pièce remplie n'en portait pas. Sans taux de change, le seuil (en dinars) ne se compare pas encore.
    const retenueDite = (q, t, cur) => {
      const taux = Number(q.withholdingRate) || 0, seuil = Number(q.seuilRetenue) || 0;
      const vise = q.kind === 'avoir' && q.achatLie ? purchaseById(q.achatLie) : null;
      return [!taux ? 'aucune'
        : seuil > 0 && C.missingRate(q, company()) ? `${pct(taux)} % à partir de ${argentLu(seuil, C.normCurrency(company().currency))} TTC : le taux de change le dira`
          : t.sousLeSeuil ? `aucune · ${argentLu(C.round3(t.totalHT + t.totalVAT), cur)} TTC${t.fees ? ' hors timbre' : ''}, sous le seuil`
            : `${pct(taux)} % · ${argentLu(t.withholding, cur)}`,
      retenueChoisie() ? 'le taux choisi par toi sur la pièce' : vise ? `comme la facture qu'il corrige${vise.number ? `, ${h(vise.number)}` : ''}` : 'règle de la fiche du fournisseur'];
    };
    // (1.155.13, maquette « Lecture intelligente · à vérifier ») Ce que SkanFact a compris, case par case : d'où vient chaque
    // valeur (lue, reconnue, de sa fiche, proposée) et ce qui reste à trancher. Ce qui manque se tape ici ; « Remplir la pièce »
    // remplit le formulaire, rien n'est enregistré avant « Enregistrer l'achat ».
    function lectureComprise(read, file, detail) {
      const ou = read.ou || {};
      const mf = x => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      const parIA = read.moteur === 'ia';
      const M = motsLu(file);
      const enImage = !M.pdf;
      // (1.390.387) Ce que la personne tranche se pose sur les FAITS lus, et tout se recalcule (`C.examenLecture`) : une valeur
      // choisie sur un ticket en TTC est un prix TTC, un total choisi change le total comparé.
      const choix = {};
      let supplierId = null, numero = null, categorie = '';
      // La fiche créée d'un clic depuis cette lecture : la ligne le dit (« nouveau »), au lieu de « reconnu ».
      let creeIci = '';
      const CHAMPS_LIGNE = ['quantite', 'prixUnitaire', 'tauxTva', 'totalLigne'];
      const enDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? C.fmtDate(v) : v;
      const NOM_DOUTE = { fournisseur: 'Fournisseur', matricule: 'Matricule', echeance: 'Échéance', totalHT: 'Total hors taxes', totalTVA: 'TVA', totalTTC: 'Total TTC' };
      // (1.163.0, maquette « en euros ») La pièce adressée à un autre matricule que celui de l'entreprise : le serveur l'a vu en
      // lisant (achats.lecture.autre_acheteur), la page le dit à sa ligne, et il compte parmi les cases à revoir.
      const autreAcheteur = autreAcheteurDe(read);
      const dessiner = () => {
        const X = C.examenLecture(read, choix, data), { doutes: D, calcul } = X, lignes = X.prep.lines;
        const tete = Object.assign({}, X.prep.head);
        if (supplierId != null) tete.supplierId = supplierId;
        if (numero != null) tete.number = numero;
        // (1.160.0, maquette « zone 1 », « zone 2 ») Les doutes que l'IA sait situer sur la photo portent un numéro, posé sur
        // l'image ; la ligne dit « lu sur la photo · zone 1 ». Un PDF ne se montre pas en image : pas de zone.
        const zones = enImage ? D.filter(d => Array.isArray(d.zone) && d.zone.length === 4) : [];
        const zoneDe = d => { const i = zones.indexOf(d); return i >= 0 ? ` · zone ${i + 1}` : ''; };
        const doute = (champ, i) => D.find(d => d.source === 'ia' && (Array.isArray(champ) ? champ.includes(d.champ) : d.champ === champ) && (i === undefined ? d.ligne == null : d.ligne === i) && d.ouvert);
        const choixHtml = (d, dire) => `<span class="ac-lec-choix">${d.valeurs.map(v => `<button type="button" data-doute="${h(d.cle)}" data-v="${h(v.valeur)}" aria-pressed="${d.choisi === v.valeur}">${h(dire ? dire(v.valeur) : /date|echeance/.test(d.champ) ? enDate(v.valeur) : v.valeur)}</button>`).join('')}</span>`;
        const sup = supplierById(tete.supplierId);
        const parMF = sup && tete.matricule && mf(sup.matricule) === mf(tete.matricule);
        const delai = sup ? delaiAchat(sup.id) : 0;
        const avoir = tete.kind === 'avoir';
        const ech = avoir ? '' : tete.dueDate || (sup && tete.date ? C.addDays(tete.date, delai) : '');
        const derniers = sup ? (data.purchases || []).filter(x => x.supplierId === sup.id && x.category).slice(-4) : [];
        const propose = derniers.length ? derniers[derniers.length - 1].category : '';
        const cat = categorie || propose;
        const pareil = derniers.filter(x => x.category === propose).length;
        const jumeau = tete.number && sup ? C.achatDoublon(data, { id: '', supplierId: sup.id, number: tete.number, kind: tete.kind || 'facture' }) : null;
        // (1.163.0) La devise lue sur la pièce : ses montants s'écrivent dans sa devise (une facture en euros parlait au
        // millime, en dinars), et le taux de change reste à poser sur la pièce (vu par Skander le 27/10/2026).
        const curP = tete.currency ? C.normCurrency(tete.currency) : C.normCurrency(company().currency);
        const enDevise = curP !== C.normCurrency(company().currency);
        const nb = x => C.money(x, null, C.decimalsFor(curP));
        const matNous = String(company().matricule || '').trim();
        // La facture qu'un avoir corrige, s'il la nomme et qu'elle est dans les achats : il s'y rattache.
        const lie = avoir && tete.refFacture ? (data.purchases || []).find(x => !C.PURCHASE_LIES.includes(x.kind) && x.number === tete.refFacture && (!sup || x.supplierId === sup.id)) : null;
        // Ce que la pièce reçoit : ses valeurs, et l'achat qu'elles donnent (ses totaux, sa retenue).
        const valeurs = () => ({ head: { supplierId: tete.supplierId, number: tete.number || '', date: tete.date || C.today(), dueDate: avoir ? '' : tete.dueDate || '',
          subject: tete.subject || '', category: cat || '', fees: Number(tete.fees) || 0, currency: curP, exchangeRate: enDevise ? '' : 1, ...(avoir ? { kind: 'avoir', achatLie: lie ? lie.id : '' } : {}) }, lines: lignes });
        const achat = pieceLue(valeurs()), tt = C.purchaseTotals(achat, company());
        // UNE liste de cases à revoir (`resteDeLecture`) : le titre, le bouton, puis le bandeau et le message de la pièce.
        const lu = { cases: casesDeLecture(X, autreAcheteur), lu: calcul.lu, tranches: D.filter(d => d.choisi != null && !d.ouvert).length };
        const piece = { ...tete, id: '', currency: curP, exchangeRate: enDevise ? '' : 1, lines: lignes };
        const R = resteDeLecture(lu, piece), doutes = R.reste.length;
        const ligne = (ok, nom, val, src, saisie) => `<div class="ac-lec-l ${ok ? 'sur' : 'douteux'}"><span class="st">${ok ? lfIc('coche', 12, 3) : '!'}</span><span class="n">${nom}</span><span class="v">${val ? `<span class="vt">${val}</span>` : ''}${saisie || ''}</span><span class="src">${src}</span></div>`;
        const kNum = doute('numero'), kDate = doute('date'), futur = tete.date > C.today();
        const nature = D.find(d => d.source === 'nature'), sansTaux = D.filter(d => d.source === 'taux'), toute = sansTaux.find(d => d.cle === 'taux');
        // Un doute de ligne encore ouvert : la valeur qui fait tomber les lignes juste, s'il y en a une ; une valeur choisie qui ne
        // tombe pas juste nomme celle qui tombe juste.
        const bonne = d => (d.valeurs.find(v => v.juste === true) || {}).valeur;
        const kLigne = D.find(d => d.source === 'ia' && d.choisi == null && CHAMPS_LIGNE.includes(d.champ) && bonne(d) != null);
        const tranchee = D.find(d => d.source === 'ia' && d.choisi != null && CHAMPS_LIGNE.includes(d.champ) && d.ouvert && bonne(d) != null);
        const hors = horsListeLu(X), ecarts = R.reste.filter(x => x.type === 'ecart'), acompte = R.reste.find(x => x.type === 'acompte');
        const detailTotal = [`HT ${nb(tt.totalHT)}`, `TVA ${nb(tt.totalVAT)}`, tt.fees ? `timbre${Number(calcul.lu.fodec) && calcul.fodec === 'frais' ? ' et FODEC' : ''} ${nb(tt.fees)}` : '', calcul.remise ? `remise de ${nb(Number(calcul.lu.remise))} répartie sur les lignes` : ''].filter(Boolean).join(' · ');
        const z = pageLecture(doutes ? `${pl(doutes, 'case')} à vérifier` : 'Vérifiée', doutes ? 'partielle' : 'payée', file, { geste: gesteEnGrand(file), titre: M.titre });
        if (!z) return;
        brancherEnGrand(file);
        // Une ligne de la pièce : ce qui s'enregistre (hors taxes), et d'où ça vient (lu tel quel, converti d'un prix TTC, un taux
        // proposé que la pièce n'écrit pas).
        const articleDe = C.articlesLus(data, lignes), neuves = new Set(lignesSansArticle(achat).map(x => x.i)), attendent = new Set(lignesHorsStock(achat).map(x => x.rang));
        const ligneDePiece = (l, i) => {
          const c = calcul.lignes[i] || {}, d = doute(CHAMPS_LIGNE, i), rec = D.find(x => x.source === 'ligne' && x.ligne === i && x.ouvert), dt = sansTaux.find(x => x.ligne === i), sansT = sansTaux.some(x => x.ouvert && x.lignes.includes(i));
          const it = articleDe(l), autrement = it && nomSimple(it.label) !== nomSimple(l.label);
          const calc = `${pct(l.qty)} × ${nb(l.unitPrice)} = <b>${nb((tt.lines[i] || {}).ht || 0)}</b>`, nomL = h(l.label || 'Sans désignation'), ttc = ecritTtc(c, l.qty, nb);
          if (d) return ligne(false, nomL, d.choisi == null ? `${h(d.raison || 'pas sûr')} :` : `${calc} :`, d.choisi == null ? `lue ${M.sur}${zoneDe(d)}` : 'avec cette valeur, le total ne tombe pas sur celui de la pièce', choixHtml(d));
          if (rec) return ligne(false, nomL, `${calc} · TVA ${pct(l.vatRate)} %`, `le prix lu (${h(pct(rec.recalculee.prix))}) ne donne pas le total de la ligne (${h(pct(rec.recalculee.total))}) : il est recalculé de ce total`, `<span class="ac-lec-choix"><button type="button" data-doute="${h(rec.cle)}" data-v="${h(rec.valeurs[0].valeur)}">C'est juste</button></span>`);
          const h2 = hors.find(x => x.ligne === i);
          const src = [ttc ? `${ttc}, hors taxes ici` : 'lue', it ? `en stock, ${autrement ? `ton article « ${h(it.label)} »` : 'comme ton article'}` : attendent.has(i) ? 'dans ton catalogue, pas encore suivi en stock' : neuves.has(i) ? 'pas encore dans tes articles' : 'en charge'].join(' · ');
          if (dt && dt.ouvert) return ligne(false, nomL, `${calc} · TVA à trancher :`, `son taux ${(dt.auPied || []).length ? 'est écrit au pied de la pièce, pas sur sa ligne' : 'n\'est pas écrit sur la pièce'} : ${h(pct(l.vatRate))} % proposé${ttc ? ` · ${ttc}` : ''}`, choixHtml(dt, v => `${pct(v)} %`));
          return ligne(!h2 && !sansT, nomL, `${calc} · ${sansT ? 'TVA à trancher' : `TVA ${pct(l.vatRate)} %`}`, h2 ? `taux ${h(pct(h2.taux))} % lu : pas un taux proposé, mis à 19 %` : sansT ? src.replace(/^lue · /, '') : src);
        };
        const total = (() => {
          if (tranchee) return ecarts.map(() => ligne(false, 'Total', `avec ${h(tranchee.choisi)}, l'achat fait <b>${nb(tt.totalTTC)}</b>, la pièce dit <b>${nb(Number(calcul.lu.total))}</b>`, `ce n'est donc pas ${h(tranchee.choisi)} : choisis ${h(bonne(tranchee))}`)).slice(0, 1).join('');
          if (kLigne) {
            // (1.160.0, maquette) Le total que la personne compare avec la facture : le TTC, avec la bonne valeur.
            const l = lignes[kLigne.ligne], Y = C.examenLecture(read, { ...choix, [kLigne.cle]: bonne(kLigne) }, data);
            const ttc = C.purchaseTotals({ ...Y.prep.head, currency: curP, withholdingRate: 0, lines: Y.prep.lines }, company()).totalTTC;
            return ligne(true, 'Total', `avec ${h(bonne(kLigne))}${l && kLigne.champ === 'quantite' ? ` × « ${h(l.label || '')} »` : ''}, le total tombe juste : <b>${nb(ttc)}</b>`, tt.fees ? `TVA ligne par ligne, timbre ${nb(tt.fees)} à part` : 'les lignes recomptées contre le total de la pièce');
          }
          if (ecarts.length) return ecarts.map(x => ligne(false, 'Total', `${h(majLu(x.phrase))}`, `${detailTotal} · compare les lignes avec ${M.le}, et corrige sur la pièce`)).join('');
          if (calcul.juste == null) return ligne(false, 'Total', `l'achat fait <b>${nb(tt.totalTTC)}</b> TTC`, 'aucun total à payer ne se lit sur la pièce : compare-le');
          const ecartA = Math.abs(calcul.arrondi || 0);
          return (acompte ? ligne(false, 'Net à payer', h(majLu(acompte.phrase)), 'lu sur la pièce') : '') + ligne(true, 'Total', `recalculé <b>${nb(tt.totalTTC)}</b> = ${calcul.lu.net != null && !acompte ? 'net à payer' : 'total'} de la pièce, ${ecartA ? `à ${nb(ecartA)} près (l'arrondi des lignes)` : C.auPlusPres(curP)}`, detailTotal);
        })();
        z.innerHTML = `<div class="buy-editor editor charte ac-lec"><div class="ed-gauche"><div class="panel ac-lec-compris">
          <div class="ac-lec-t"><h2>${lfIc('eclat', 17)}Ce que SkanFact a compris</h2><span class="small muted">${doutes ? `${pl(doutes, 'case')} à trancher` : 'tout est vérifié'}</span></div>
          <div class="ac-lec-g"><b class="gt">Le fournisseur</b>
            ${sup && sup.id === creeIci ? ligne(true, 'Fournisseur', `<b>${h(sup.name)}</b> <span class="badge payée">nouveau</span>`, `fiche créée depuis la pièce : son nom${sup.matricule ? ` et son matricule ${h(sup.matricule)}` : ''}`)
              : sup ? ligne(true, 'Fournisseur', `<b>${h(sup.name)}</b>`, parMF ? `reconnu par son matricule ${h(tete.matricule)}${ou.matricule ? ', lu sur la pièce' : ''}` : 'reconnu par son nom')
              : ligne(false, 'Fournisseur', tete.supplierName ? `« ${h(tete.supplierName)} » n'est pas dans tes fournisseurs :` : 'aucun nom lu :', tete.supplierName ? (tete.matricule ? `nom et matricule ${h(tete.matricule)} lus sur la pièce` : 'nom lu sur la pièce, sans matricule') : 'à choisir, ou à créer', creerOuChoisir('lecSup', tete.supplierName))}
            ${sup && !avoir ? ligne(true, 'Délai de paiement', `${pl(delai, 'jour')}${ech ? ` · échéance ${C.fmtDate(ech)}` : ''}`, tete.dueDate ? 'lue sur la pièce' : 'de sa fiche') : ''}
          </div>
          <div class="ac-lec-g"><b class="gt">La pièce</b>
            ${nature ? ligne(!nature.ouvert, 'Nature', nature.ouvert && (nature.choisi != null || !nature.lueAvoir) ? `${h(phraseNature(nature))} :` : nature.ouvert ? 'elle se lit comme un avoir :' : avoir ? 'avoir fournisseur' : 'facture', avoir ? `${nature.ouvert ? 'un avoir diminue ce que tu dois au fournisseur : confirme-le' : 'choisi par toi'}${tete.refFacture ? ` · il corrige ${h(tete.refFacture)}${lie ? ', dans tes achats : il s\'y rattache' : ', qui n\'est pas dans tes achats'}` : ''}` : 'choisi par toi', choixHtml(nature, v => (v === 'avoir' ? 'C\'est un avoir' : 'C\'est une facture'))) : ''}
            ${kNum ? ligne(false, 'Numéro', `${h(kNum.raison || 'pas sûr')} :`, `lu ${M.sur}${zoneDe(kNum)}${ou.number ? ` : « ${h(ou.number)} »` : ''}`, choixHtml(kNum))
              : tete.number ? ligne(true, 'Numéro', `<b>${h(tete.number)}</b>`, ou.number ? `lu : « ${h(ou.number)} »` : 'lu sur la pièce') : ligne(false, 'Numéro', 'aucun numéro lu :', 'il est obligatoire pour déduire la TVA', '<span class="ac-lec-saisie"><input type="text" id="lec-num" placeholder="Le numéro écrit sur la facture"></span>')}
            ${kDate ? ligne(false, 'Date', `${h(kDate.raison || 'pas sûre')} :`, `lue ${M.sur}${zoneDe(kDate)}`, choixHtml(kDate)) : ligne(!futur, 'Date', C.fmtDate(tete.date), futur ? 'dans le futur : vérifie-la sur la photo' : ou.date ? `lue : « ${h(ou.date)} »` : 'lue sur la pièce')}
            ${autreAcheteur ? ligne(false, 'Adressée à', `au matricule ${h(autreAcheteur)}, pas à celui de ton entreprise${matNous ? ` (${h(matNous)})` : ''}`, 'vérifie qu\'elle est bien à toi : sinon, ne la saisis pas ici') : ''}
            ${calcul.deviseInconnue ? ligne(false, 'Devise', h(majLu(PHRASE_MONNAIE)), 'ses prix sont repris tels quels') : ''}
            ${calcul.etranger ? ligne(true, 'TVA', '0 % sur toutes les lignes', 'une facture de l\'étranger n\'en porte pas ; celle des marchandises se paie à la douane') : ''}
            ${enDevise ? ligne(false, 'Devise', `la facture est en ${curP === 'USD' ? 'dollars' : h(C.nomsDeDevise(curP))} (${h(symboleDevise(curP))})`, 'le taux de change se saisit sur la pièce, avant de l\'enregistrer') : ''}
            ${cat && !categorie ? ligne(true, 'Catégorie', h(cat), `proposée : ${pareil > 1 ? `ses ${pareil} dernières factures` : 'sa dernière facture'}`)
              : ligne(true, 'Catégorie', '', cat ? 'choisie par toi' : sup ? 'aucune facture de lui pour la proposer : choisis-la ici, ou plus tard sur la pièce' : 'choisis-la ici, ou plus tard sur la pièce',
                `<span class="ac-lec-saisie">${combo({ name: 'lecCat', value: categorie, items: C.expenseCategories(data).map(c => ({ v: c, label: c })), placeholder: '— À choisir —', search: 'Rechercher une catégorie…' })}</span>`)}
          </div>
          <div class="ac-lec-g"><b class="gt">Les lignes</b>
            ${lignes.map(ligneDePiece).join('')}
          </div>
          <div class="ac-lec-g"><b class="gt">Le contrôle</b>
            ${D.map(d => d.source === 'ia' && d.ouvert && NOM_DOUTE[d.champ] ? ligne(false, NOM_DOUTE[d.champ], `${h(d.raison || 'pas sûr')} :`, `compare avec ${M.le}${zoneDe(d)}`, choixHtml(d)) : '').join('')}
            ${toute ? ligne(!toute.ouvert, 'Taux de TVA', toute.ouvert ? (toute.nulle ? 'la pièce n\'écrit aucune TVA :' : toute.choisi != null ? `à ${h(pct(toute.choisi))} %, le total ne tombe pas sur celui de la pièce :` : (toute.auPied || []).length ? 'la pièce l\'écrit au pied, pas sur ses lignes :' : 'la pièce ne l\'écrit pas :') : `${h(pct(toute.choisi))} %`,
                toute.choisi != null ? 'choisi par toi' : `${h(pct((lignes[toute.lignes[0]] || {}).vatRate))} % proposé${bonne(toute) != null ? ', le taux qui tombe sur le total' : ''} : à trancher${lignes.length > 1 ? `, pour ${toute.lignes.length === lignes.length ? 'toutes les lignes' : pl(toute.lignes.length, 'ligne')}` : ''}`, choixHtml(toute, v => `${pct(v)} %`)) : ''}
            ${total}
            ${sup && tete.number ? ligne(!jumeau, 'Déjà saisie ?', jumeau ? `oui : ${h(tete.number)} est déjà saisie, du ${C.fmtDate(jumeau.date)}` : `non : aucune ${h(tete.number)} chez ${h(sup.name)}`, 'vérifié dans tes achats') : ''}
            ${sup || achat.withholdingRate ? ligne(true, 'Retenue', ...retenueDite(achat, tt, curP)) : ''}
          </div></div></div>
          <aside class="ed-droite">
            <div class="panel ac-lec-geste"><button type="button" class="btn btn-primary btn-grand" id="lec-remplir">${lfIc('coche', 17, 2.4)}Remplir la pièce${doutes ? ` · ${doutes} à revoir` : ''}</button>
              <p class="ed-phrase">${doutes ? 'Tu peux remplir tout de suite : ce qui reste à trancher se corrige sur la pièce. ' : ''}Rien n'est enregistré avant que tu cliques sur « Enregistrer l'achat ».</p></div>
            <div class="panel ac-lec-photo"><div class="q"><span>${M.vu}</span><span>${h(file.name)}</span></div><div class="ac-lec-zones">${apercuFichier(file)}${zones.map((d, i) => d.ouvert ? `<span class="ac-lec-repere" style="left:${d.zone[0] / 10}%;top:${d.zone[1] / 10}%;width:${d.zone[2] / 10}%;height:${d.zone[3] / 10}%" title="${h(d.raison || '')}"><i>${i + 1}</i></span>` : '').join('')}</div></div>
            <div class="panel ed-avant"><h3>${M.parti}</h3><ul>
              <li class="ok">${lfIc('coche', 15, 2.4)}<span>${parIA ? 'Lue par l\'IA de Claude (Anthropic), hors de Tunisie, avec ton accord' : 'Lue par le service de lecture, avec ton accord'}</span></li>
              <li class="ok">${lfIc('coche', 15, 2.4)}<span>Rien d'autre de SkanFact n'est parti : ni ta liste de clients, ni tes comptes, ni tes autres pièces</span></li>
              <li class="ok">${lfIc('coche', 15, 2.4)}<span>${M.joint} à l'achat quand tu remplis la pièce</span></li></ul></div>
            <div class="panel ac-lec-autres"><button type="button" class="btn btn-sm" id="lec-detail">Vérifier case par case</button><button type="button" class="btn btn-sm" id="lec-relire">Relire</button><button type="button" class="btn btn-sm" id="lec-main">Saisir à la main</button>${bridge.messagerie && bridge.messagerie.envoyerFichier && avecCabinet() && bridge.fichierALire(file.path) ? '<button type="button" class="btn btn-sm" id="lec-cabinet">Confier au cabinet</button>' : ''}</div>
          </aside></div>`;
        peindrePdfs(z);
        const sc = $('[data-combo=lecSup]', z);
        if (sc) bindCombo(sc, { items: supplierItems(), placeholder: tete.supplierName ? 'ou choisir' : '— Choisir —', onPick: v => { supplierId = v; dessiner(); },
          onAdd: saisi => supplierForm(null, x => { supplierId = x.id; dessiner(); }, { name: saisi || tete.supplierName, matricule: tete.matricule || '' }) });
        const cree = $('#lec-creer', z);
        if (cree) cree.onclick = () => fournisseurDuLu({ name: tete.supplierName, matricule: tete.matricule || '' }, x => { supplierId = x ? x.id : ''; creeIci = x ? x.id : ''; dessiner(); });
        const cc = $('[data-combo=lecCat]', z);
        if (cc) bindCombo(cc, { items: C.expenseCategories(data).map(c => ({ v: c, label: c })), placeholder: '— À choisir —', onPick: v => { categorie = v; dessiner(); } });
        const num = $('#lec-num', z); if (num) { num.oninput = () => { numero = tete.number = num.value.trim(); }; num.onchange = () => apresLeDoigt(() => { if (num.isConnected) dessiner(); }); }
        $$('[data-doute]', z).forEach(b => b.onclick = () => { choix[b.dataset.doute] = b.dataset.v; if (D.some(d => d.cle === b.dataset.doute && d.champ === 'matricule')) supplierId = null; dessiner(); });
        $('#lec-relire', z).onclick = () => { fermerLecture(); lirePhoto(file); };
        if ($('#lec-cabinet', z)) $('#lec-cabinet', z).onclick = async () => {
          const f = bridge.fichierALire(file.path);
          const r = f ? await envoyerAuCabinet([f]) : { partis: [] };
          if (r.partis.length) { fermerLecture(); untouch(); navigate('#/achat/envoyee'); }
        };
        $('#lec-detail', z).onclick = () => detail({ choix, supplierId: tete.supplierId, numero, categorie: cat });
        $('#lec-main', z).onclick = () => { fermerLecture(); sortirDuChoix(); };
        // Ce que la pièce reçoit : ses valeurs, et ce qui reste à vérifier (gardé avec elle jusqu'à l'enregistrement).
        const verser = () => [valeurs(), file, undefined,
        // (1.160.0, maquette « 6 ou 8 ? ») Chaque case à revoir dit ses valeurs possibles, et se marque en ambre sur la pièce.
        { ...lu, zones: zones.filter(d => d.ouvert).map(d => ({ zone: d.zone, n: zones.indexOf(d) + 1 })), photo: file.name, pdf: M.pdf }];
        tenirLecture(verser);
        $('#lec-remplir', z).onclick = () => { const v = verser(); fermerLecture(); appliquerLecture(...v); };
      };
      dessiner();
    }
    // (27/10/2026, maquette « Facture électronique reçue », docs/maquettes/complements.html) Le fichier El Fatoora d'un
    // fournisseur : une page, plus une fenêtre où la liste des catégories débordait sur les lignes. Ce que dit le fichier, case
    // par case, d'où vient chaque case, et ce qui reste à trancher (fournisseur à créer, catégorie, facture adressée à une autre
    // société, fichier pas signé, total qui ne tombe pas juste). Le fichier se lit sur l'appareil : rien ne part. « Remplir la
    // pièce » remplit l'achat ; rien ne s'enregistre avant « Enregistrer l'achat ».
    const REMARQUES_TENUES = [/^Cette facture est adressée à/, /^Les lignes totalisent/, /^Hors taxes, TVA et timbre/, /^Ce fichier n'est pas signé/, /^C'est une facture d'AVOIR/, /^La facture est en /];
    function teifComprise(read, file, remarques) {
      const prep = C.ocrToPurchase(read, data);
      const tete = Object.assign({}, prep.head);
      const lignes = prep.lines.map(l => Object.assign({}, l));
      let categorie = '';
      let creeDuFichier = '';
      const ailleurs = remarques.some(m => REMARQUES_TENUES[0].test(m));
      const autresRemarques = remarques.filter(m => !REMARQUES_TENUES.some(r => r.test(m)));
      const avoir = tete.kind === 'avoir';
      const lie = avoir && tete.refFacture ? (data.purchases || []).find(x => x.kind !== 'avoir' && x.number === tete.refFacture && (!tete.supplierId || x.supplierId === tete.supplierId)) : null;
      const curF = tete.currency || C.normCurrency(company().currency);
      const etrangere = tete.currency && tete.currency !== C.normCurrency(company().currency);
      const dessiner = () => {
        const sup = supplierById(tete.supplierId);
        const nb = x => C.money(x, null, C.decimalsFor(curF));
        const ligne = (ok, nom, val, src, saisie) => `<div class="ac-lec-l ${ok ? 'sur' : 'douteux'}"><span class="st">${ok ? lfIc('coche', 12, 3) : '!'}</span><span class="n">${nom}</span><span class="v">${val ? `<span class="vt">${val}</span>` : ''}${saisie || ''}</span><span class="src">${src}</span></div>`;
        const derniers = sup ? (data.purchases || []).filter(x => x.supplierId === sup.id && x.category).slice(-4) : [];
        const propose = derniers.length ? derniers[derniers.length - 1].category : '';
        const pareil = derniers.filter(x => x.category === propose).length;
        const cat = categorie || propose;
        const delai = tete.dueDate && tete.date ? C.daysBetween(tete.date, tete.dueDate) : sup ? delaiAchat(sup.id) : null;
        const ech = tete.dueDate || (sup && tete.date ? C.addDays(tete.date, delai) : '');
        const valeurs = () => ({ head: { supplierId: tete.supplierId, number: tete.number || '', date: tete.date || C.today(), dueDate: tete.dueDate || '',
          subject: tete.subject || '', category: cat || '', fees: Number(tete.fees) || 0, kind: tete.kind, achatLie: lie ? lie.id : '',
          ...(etrangere ? { currency: tete.currency } : {}), ...(tete.refTtn ? { notes: `Référence TTN : ${tete.refTtn}` } : {}) }, lines: lignes });
        const achat = pieceLue(valeurs()), tt = C.purchaseTotals(achat, company());
        const calculHT = C.round3(lignes.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0));
        const ecartHT = prep.readHT == null ? 0 : C.round3(calculHT - prep.readHT);
        const ecartTTC = read.totalTTC == null ? 0 : C.round3(tt.totalTTC - read.totalTTC);
        const ecart = Math.abs(ecartHT) > 0.0005 || Math.abs(ecartTTC) > 0.0015;
        const jumeau = tete.number && sup ? C.achatDoublon(data, { id: '', supplierId: sup.id, number: tete.number, kind: tete.kind || 'facture' }) : null;
        // (1.325.0) Le fichier d'une facture DÉJÀ saisie (la facture papier saisie à la main, puis le fichier signé qui arrive ;
        // ou le même fichier renvoyé par le fournisseur) ne se saisit pas une seconde fois : ses montants se comparent à ceux
        // de l'achat, et le geste qui suit est d'y joindre le fichier signé (ou d'ouvrir l'achat, s'il l'a déjà).
        const ttcJumeau = jumeau ? C.purchaseTotals(jumeau, company()).totalTTC : null;
        const memeMontant = !!jumeau && read.totalTTC != null && Math.abs(C.round3(ttcJumeau - read.totalTTC)) <= 0.0005;
        const xmlDeja = jumeau ? (jumeau.attachments || []).find(a => /\.xml$/i.test(String(a.name || ''))) : null;
        const auFin = C.auPlusPres(curF);
        const horsListe = i => read.lines && read.lines[i] && read.lines[i].vatRate != null && !C.VAT_RATES.includes(Number(read.lines[i].vatRate));
        const doutes = [!sup, !cat, ailleurs, !read.signe, ecart, !tete.number, !!jumeau, etrangere, ...lignes.map((l, i) => horsListe(i))].filter(Boolean).length + autresRemarques.length;
        const titre = `${avoir ? 'Avoir électronique' : 'Facture électronique'}${tete.number ? ' ' + tete.number : ''}`;
        const z = pageLecture(doutes ? `${pl(doutes, 'case')} à vérifier` : 'Vérifiée', doutes ? 'partielle' : 'payée', file, {
          titre, chemin: avoir ? 'Avoir électronique reçu' : 'Facture électronique reçue',
          geste: '<button type="button" class="btn" id="tf-main" data-geste-lecture>Saisir à la main</button>' });
        if (!z) return;
        const acheteur = read.acheteur || null;
        const nous = company().matricule || '';
        const four = read.fournisseur || {}, articleDe = C.articlesLus(data, lignes), neuves = new Set(lignesSansArticle(achat).map(x => x.i)), attendent = new Set(lignesHorsStock(achat).map(x => x.rang));
        const bandeaux = [
          jumeau ? `<div class="bandeau ${memeMontant ? 'info' : 'ambre'}" id="tf-deja">${lfIc(memeMontant ? 'piece' : 'aide', 18, 2)}<span class="txt"><b>${h(jumeau.number || tete.number)} est déjà dans tes achats, du ${C.fmtDate(jumeau.date)}</b><span>${
            read.totalTTC == null ? 'Ouvre-la pour comparer avec le fichier.'
              : memeMontant ? `Mêmes montants que le fichier, ${auFin} : ${nb(ttcJumeau)} TTC. ${xmlDeja ? `Son fichier El Fatoora y est déjà joint (${h(xmlDeja.name)}) : rien à refaire.` : 'Joins-lui ce fichier signé plutôt que de la saisir deux fois.'}`
                : `Elle y est à ${nb(ttcJumeau)} TTC ; le fichier dit ${nb(read.totalTTC)} TTC : écart de ${nb(Math.abs(C.round3(ttcJumeau - read.totalTTC)))}. Ouvre-la pour comparer ligne par ligne.`}</span></span></div>` : '',
          ailleurs ? `<div class="bandeau rouge">${lfIc('alerte', 18, 2)}<span class="txt"><b>Cette facture est adressée à « ${h(acheteur.nom || acheteur.identifiant)} » (${h(acheteur.identifiant)}), pas à ta société</b><span>Vérifie que c'est bien la tienne avant de la saisir : sa TVA ne se récupère que sur une facture à ton nom.</span></span></div>` : '',
          !read.signe ? `<div class="bandeau ambre">${lfIc('cadenas', 18, 2)}<span class="txt"><b>Ce fichier n'est pas signé : ce n'est pas encore la facture validée par la TTN</b><span>Tu peux la saisir ; garde aussi celle que la plateforme El Fatoora t'enverra, signée.</span></span></div>` : '',
          ecart ? `<div class="bandeau ambre">${lfIc('aide', 18, 2)}<span class="txt"><b>Le total recompté ne tombe pas sur celui du fichier</b><span>SkanFact ne choisit pas à ta place : compare la ligne marquée avec la facture du fournisseur.</span></span></div>` : ''
        ].join('');
        z.innerHTML = `<div class="buy-editor editor charte ac-lec ac-tf"><div class="ed-gauche">${bandeaux}<div class="panel ac-lec-compris">
          <div class="ac-lec-t"><h2>${lfIc('piece', 17)}Ce que dit le fichier El Fatoora</h2><span class="small muted">${doutes ? `${pl(doutes, 'case')} à trancher` : 'tout est vérifié'}</span></div>
          <div class="ac-lec-g"><b class="gt">Le fournisseur</b>
            ${sup && sup.id === creeDuFichier ? ligne(true, 'Fournisseur', `<b>${h(sup.name)}</b> <span class="badge payée">nouveau</span>`, `fiche créée depuis le fichier : ${[sup.matricule ? `matricule ${h(sup.matricule)}` : '', sup.address ? 'adresse' : '', sup.phone ? 'téléphone' : ''].filter(Boolean).join(', ')}`)
              : sup ? ligne(true, 'Fournisseur', `<b>${h(sup.name)}</b>`, read.matricule && String(sup.matricule || '').toUpperCase().replace(/[^0-9A-Z]/g, '') === String(read.matricule).toUpperCase().replace(/[^0-9A-Z]/g, '') ? `reconnu par son matricule ${h(read.matricule)}, lu dans le fichier` : 'reconnu par son nom')
              : ligne(false, 'Fournisseur', tete.supplierName ? `« ${h(tete.supplierName)} » n'est pas dans tes fournisseurs :` : 'aucun nom dans le fichier :', [read.matricule ? `matricule ${h(read.matricule)}` : '', four.adresse || four.telephone ? `${[four.adresse ? 'adresse' : '', four.telephone ? 'téléphone' : ''].filter(Boolean).join(' et ')} repris du fichier` : ''].filter(Boolean).join(', ') || 'à choisir ou à créer',
                creerOuChoisir('tfSup', tete.supplierName))}
            ${delai != null && !avoir ? ligne(true, 'Délai de paiement', `${pl(delai, 'jour')}${ech ? ` · échéance ${C.fmtDate(ech)}` : ''}`, tete.dueDate ? 'lue dans le fichier' : 'de sa fiche') : ''}
          </div>
          <div class="ac-lec-g"><b class="gt">La pièce</b>
            ${tete.number ? ligne(!jumeau, 'Numéro', `<b>${h(tete.number)}</b>`, 'lu dans le fichier') : ligne(false, 'Numéro', 'aucun numéro dans le fichier :', 'il est obligatoire pour déduire la TVA', '<span class="ac-lec-saisie"><input type="text" id="tf-num" placeholder="Le numéro écrit sur la facture"></span>')}
            ${ligne(true, 'Date', C.fmtDate(tete.date), read.date ? 'lue dans le fichier' : 'aucune date dans le fichier : celle du jour')}
            ${avoir ? ligne(true, 'Nature', `facture d'avoir${tete.refFacture ? ` sur la facture <b>${h(tete.refFacture)}</b>` : ''}`, lie ? 'la facture qu\'il diminue est dans tes achats : il s\'y rattache' : tete.refFacture ? 'la facture qu\'il diminue n\'est pas dans tes achats : il s\'enregistre sans y être rattaché' : 'il diminue ce que tu dois au fournisseur') : ''}
            ${acheteur && acheteur.identifiant ? ligne(!ailleurs, 'Adressée à', ailleurs ? `${h(acheteur.nom || '')} · ${h(acheteur.identifiant)}` : `ta société · ${h(acheteur.identifiant)}`, ailleurs ? 'pas ton matricule : vérifie qu\'elle est à toi' : nous ? 'ton matricule, lu dans le fichier' : 'ton matricule n\'est pas dans « Mon entreprise » : rien à comparer') : ''}
            ${tete.subject ? ligne(true, 'Objet', h(tete.subject), 'lu dans le fichier') : ''}
            ${etrangere ? ligne(false, 'Devise', `la facture est en ${h(tete.currency)}`, 'saisis le taux de change sur l\'achat avant de l\'enregistrer') : ''}
            ${cat && !categorie ? ligne(true, 'Catégorie', h(cat), `proposée : ${pareil > 1 ? `ses ${pareil} dernières factures` : 'sa dernière facture'}`)
              : ligne(!!cat, 'Catégorie', '', cat ? 'choisie par toi' : sup ? 'aucune facture de lui pour la proposer : la liste s\'ouvre ici, sous la case' : 'la liste s\'ouvre ici, sous la case',
                `<span class="ac-lec-saisie">${combo({ name: 'tfCat', value: categorie, items: C.expenseCategories(data).map(c => ({ v: c, label: c })), placeholder: '— À choisir —', search: 'Rechercher une catégorie…' })}</span>`)}
          </div>
          <div class="ac-lec-g"><b class="gt">Les lignes</b>
            ${lignes.map((l, i) => { const it = articleDe(l);
              const hors = horsListe(i);
              // (1.325.0) La remise de la ligne se dit : « 76,500 » seul ne se reconnaissait pas du tarif (85,000 moins 10 %).
              const rl = read.lines && read.lines[i] && read.lines[i].remise > 0 && read.lines[i].puBrut != null ? read.lines[i] : null;
              return ligne(!hors && !ecart, h(l.label || 'Sans désignation'), `${pct(l.qty)} × ${nb(l.unitPrice)} = <b>${nb(C.round3(l.qty * l.unitPrice))}</b> · TVA ${pct(l.vatRate)} %`,
                hors ? `taux ${h(String(read.lines[i].vatRate))} % lu : pas un taux proposé, mis à 19 %` : ecart ? `les lignes font ${nb(calculHT)} HT, le fichier annonce ${nb(prep.readHT)} HT`
                  : `${rl ? `remise de ${pct(rl.remise)} % sur ${nb(rl.puBrut)} · ` : ''}${it ? 'lue · en stock, comme ton article' : attendent.has(i) ? 'lue · dans ton catalogue, pas encore suivi en stock' : neuves.has(i) ? 'lue · pas encore dans tes articles' : 'lue · en charge'}`); }).join('')}
          </div>
          <div class="ac-lec-g"><b class="gt">Le contrôle</b>
            ${read.totalTTC == null ? ligne(true, 'Total', `lignes : <b>${nb(tt.totalTTC)}</b> TTC`, 'aucun total dans le fichier pour comparer')
              : ecart ? ligne(false, 'Total', `recompté <b>${nb(tt.totalTTC)}</b>, le fichier dit <b>${nb(read.totalTTC)}</b> TTC`, `écart de ${nb(Math.abs(ecartTTC || ecartHT))} : corrige la ligne marquée`)
              : ligne(true, 'Total', `recompté <b>${nb(tt.totalTTC)}</b> = total du fichier <b>${nb(read.totalTTC)}</b> TTC, ${auFin}`, [`HT ${nb(tt.totalHT)}`, ...Object.keys(read.vatByRate || {}).map(r => `TVA ${pct(Number(r))} % ${nb(read.vatByRate[r].vat)}`), tete.fees ? `timbre ${nb(tete.fees)}` : ''].filter(Boolean).join(' · '))}
            ${ligne(!!read.signe, 'Signature', read.signe ? `signature électronique présente${tete.refTtn ? ` · réf. TTN ${h(tete.refTtn)}` : ''}` : 'pas de signature électronique dans le fichier', read.signe ? (tete.refTtn ? 'la référence lue dans le fichier' : 'aucune référence TTN dans le fichier') : 'pas encore validée par la TTN')}
            ${sup && tete.number ? ligne(!jumeau, 'Déjà saisie ?', jumeau ? `oui : ${h(tete.number)} est déjà saisie, du ${C.fmtDate(jumeau.date)}${ttcJumeau != null ? ` · ${nb(ttcJumeau)} TTC${memeMontant ? ', comme le fichier' : ''}` : ''}` : `non : aucune ${h(tete.number)} chez ${h(sup.name)}`, 'vérifié dans tes achats') : ''}
            ${sup || achat.withholdingRate ? ligne(true, 'Retenue', ...retenueDite(achat, tt, curF)) : ''}
            ${autresRemarques.map(m => ligne(false, 'À noter', h(m), 'lu dans le fichier')).join('')}
          </div></div></div>
          <aside class="ed-droite">
            <div class="panel ac-lec-geste">${jumeau ? `${memeMontant && !xmlDeja && file.path ? `<button type="button" class="btn btn-primary btn-grand" id="tf-joindre">${lfIc('depot', 17, 2.2)}Joindre à ${h(jumeau.number || tete.number)}</button>
              <p class="ed-phrase">Le fichier signé devient son justificatif${tete.refTtn ? ', sa référence TTN va dans ses notes' : ''} ; rien d'autre ne change sur l'achat.</p>`
              : `<button type="button" class="btn btn-primary btn-grand" id="tf-ouvrir">${lfIc('piece', 17, 2)}Ouvrir ${h(jumeau.number || tete.number)}</button>`}
              <button type="button" class="btn btn-sm" id="tf-remplir">Saisir quand même une autre pièce</button>`
              : `<button type="button" class="btn btn-primary btn-grand" id="tf-remplir">${lfIc('coche', 17, 2.4)}Remplir la pièce${doutes ? ` · ${doutes} à revoir` : ''}</button>
              <p class="ed-phrase">${doutes ? 'Tu peux remplir tout de suite : ce qui reste à trancher se corrige sur la pièce. ' : ''}Rien n'est enregistré avant que tu cliques sur « Enregistrer l'achat ».</p>`}</div>
            <div class="panel ac-tf-fich"><div class="f-l"><span class="f-ic">XML</span><span><b>${h(file.name)}</b><small>${fileSize(file.size || 0)} · ${avoir ? 'avoir' : 'facture'} électronique</small></span></div>
              ${read.signe ? `<div class="sig ok">${lfIc('coche', 15, 2.4)}<span><b>Signature présente</b>${tete.refTtn ? `<small>réf. TTN ${h(tete.refTtn)}</small>` : ''}</span></div>` : `<div class="sig non">${lfIc('cadenas', 15, 2)}<span><b>Pas encore signée par la TTN</b><small>garde aussi la facture signée qu'El Fatoora t'enverra</small></span></div>`}</div>
            <div class="panel ed-avant"><h3>Où a été lu le fichier</h3><ul>
              <li class="ok">${lfIc('coche', 15, 2.4)}<span>Lu sur ton appareil, sans aucun service de lecture</span></li>
              <li class="ok">${lfIc('coche', 15, 2.4)}<span>Chaque montant recompté ${auFin}</span></li>
              ${/* (27/10/2026, maquette achat) Sur la plateforme aussi, le XML se joint à l'achat (base 0178). */''}${file.path ? `<li class="ok">${lfIc('coche', 15, 2.4)}<span>${jumeau ? `Il se joint à ${h(jumeau.number || tete.number)} d'un geste` : 'Il se joint à l\'achat quand tu remplis la pièce'}, gardé dix ans</span></li>` : `<li>${lfIc('info', 15, 2)}<span>Garde le fichier XML : il ne se joint pas d'ici</span></li>`}
              ${tete.refTtn ? `<li class="ok">${lfIc('coche', 15, 2.4)}<span>Sa référence TTN se garde dans les notes de l'achat</span></li>` : ''}</ul></div>
            <div class="panel ac-lec-autres"><button type="button" class="btn btn-sm" id="tf-detail">Vérifier case par case</button>${$('#teif-lire') ? '<button type="button" class="btn btn-sm" id="tf-autre">Choisir un autre fichier</button>' : ''}</div>
          </aside></div>`;
        const cree = $('#lec-creer', z);
        if (cree) cree.onclick = () => fournisseurDuLu({ name: tete.supplierName, matricule: tete.matricule || '', address: four.adresse || '', phone: four.telephone || '', email: four.email || '' },
          x => { tete.supplierId = x ? x.id : ''; creeDuFichier = x ? x.id : ''; dessiner(); });
        const sc = $('[data-combo=tfSup]', z);
        if (sc) bindCombo(sc, { items: supplierItems(), placeholder: tete.supplierName ? 'ou choisir' : '— Choisir —', onPick: v => { tete.supplierId = v; dessiner(); },
          onAdd: saisi => supplierForm(null, x => { tete.supplierId = x.id; dessiner(); }, Object.assign({ name: saisi || tete.supplierName, matricule: tete.matricule || '' },
            // Le fichier porte aussi l'adresse et les contacts du fournisseur : la fiche naît complète.
            { address: four.adresse || '', phone: four.telephone || '', email: four.email || '' })) });
        const cc = $('[data-combo=tfCat]', z);
        if (cc) bindCombo(cc, { items: C.expenseCategories(data).map(c => ({ v: c, label: c })), placeholder: '— À choisir —', onPick: v => { categorie = v; dessiner(); } });
        const num = $('#tf-num', z); if (num) { num.oninput = () => { tete.number = num.value.trim(); }; num.onchange = () => apresLeDoigt(() => { if (num.isConnected) dessiner(); }); }
        const verser = () => [{ ...valeurs(), reste: doutes }, file, 'facture électronique', { teif: true, signe: !!read.signe, reste: [] }];
        tenirLecture(verser);
        $('#tf-remplir', z).onclick = () => { const v = verser(); fermerLecture(); appliquerLecture(...v); };
        const ouvrirJumeau = () => { fermerLecture(); navigate(`#/achat/${jumeau.id}`); };
        if ($('#tf-ouvrir', z)) $('#tf-ouvrir', z).onclick = ouvrirJumeau;
        if ($('#tf-joindre', z)) $('#tf-joindre', z).onclick = async () => {
          const b = $('#tf-joindre', z); b.disabled = true;
          let piece;
          try { piece = await bridge.attachPath(jumeau.id, file.path); } catch (e) { b.disabled = false; return toast(plainError(e), true); }
          const s2 = purchaseById(jumeau.id);
          if (!s2 || !piece) { b.disabled = false; return toast(`${jumeau.number || 'L\'achat'} n'est plus dans tes achats : saisis la pièce.`, true); }
          s2.attachments = (s2.attachments || []).concat(piece);
          const ref = tete.refTtn ? `Référence TTN : ${tete.refTtn}` : '';
          if (ref && !String(s2.notes || '').includes(tete.refTtn)) s2.notes = [String(s2.notes || '').trim(), ref].filter(Boolean).join('\n');
          save(true);
          ouvrirJumeau();
          toast(`Le fichier El Fatoora est joint à ${jumeau.number || 'l\'achat'}${memeMontant ? ` : mêmes montants, ${auFin}` : ''}.`);
        };
        // (27/10/2026, revue des fenêtres) La vérification s'ouvre PAR-DESSUS la page : « Annuler » y revient, rien n'est perdu.
        $('#tf-detail', z).onclick = () => ocrReviewForm(read, file, values => { fermerLecture(); appliquerLecture(values, file, 'facture électronique', { teif: true, signe: !!read.signe, reste: [] }); }, { source: 'teif', remarques, categorie: cat });
        if ($('#tf-autre', z)) $('#tf-autre', z).onclick = () => { fermerLecture(); const b = $('#teif-lire'); if (b) b.click(); };
        const m = $('#tf-main'); if (m) m.onclick = () => { fermerLecture(); sortirDuChoix(); };
      };
      dessiner();
    }
    return { lectureComprise, teifComprise };
  }

  const relire = () => { data = o.donnees(); };
  const rendus = {
    lectureOk, ligneRetiree, majLu, ocrReviewForm, ouvrirSerie, pageLue, resteDeLecture, texteBandeauLu, vueVerifierSerie
  };
  return Object.assign({ relire }, Object.fromEntries(Object.entries(rendus).map(([n, f]) => [n, (...a) => { relire(); return f(...a); }])));
};
