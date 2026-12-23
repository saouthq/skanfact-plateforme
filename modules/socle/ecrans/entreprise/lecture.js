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
    return e.quoi === 'total' ? `le total fait ${m(e.calcule)}, la pièce dit ${m(e.lu)}`
      : e.quoi === 'net' ? `le net à payer écrit sur la pièce est ${m(e.lu)}, l'achat fait ${m(e.calcule)}`
        : e.quoi === 'ht' ? `le hors taxes fait ${m(e.calcule)}, la pièce dit ${m(e.lu)}`
          : `la TVA${e.quoi === 'taux' ? ` à ${pct(e.taux)} %` : ''} fait ${m(e.calcule)}, la pièce dit ${m(e.lu)}`;
  }
  const horsListeLu = X => X.calcul.lignes.map((l, i) => (l.vatRate != null && !C.VAT_RATES.includes(Number(l.vatRate)) ? { ligne: i, taux: l.vatRate } : null)).filter(Boolean);
  // Le prix d'une ligne tel que la pièce l'écrit, quand il est TTC : « 3 × 5,900 = 17,700 TTC sur la pièce ».
  const ecritTtc = (l, qty, nb) => (l && l.ecrit ? `${l.ecrit.prix && Number(qty) !== 1 ? `${pct(qty)} × ${nb(Number(l.ecrit.prix))} = ` : ''}${nb(Number(l.ecrit.total))} TTC sur la pièce` : '');
  const valeursLues = d => d.valeurs.map(v => (/^\d{4}-\d{2}-\d{2}$/.test(v.valeur) ? C.fmtDate(v.valeur) : v.valeur));

  // Les cases que la lecture laisse ouvertes (X : `C.examenLecture`). `du` : « La lecture n'est pas sûre … » ; `phrase` : une
  // phrase entière ; `marques` : les champs de la pièce à montrer en ambre.
  function casesDeLecture(X, autre) {
    const L = X.prep.lines, out = [];
    const nom = i => `« ${(L[i] || {}).label || `ligne ${i + 1}`} »`;
    if (autre) out.push({ type: 'autre', phrase: `elle est adressée au matricule ${autre}, pas à celui de ton entreprise`, marques: [] });
    X.doutes.filter(d => d.ouvert).forEach(d => {
      if (d.source === 'taux') { out.push({ type: 'taux', propose: d.propose, phrase: `la pièce n'écrit ${d.nulle ? 'aucune TVA' : d.lignes.length === 1 && L.length > 1 ? `pas le taux de ${nom(d.lignes[0])}` : 'pas le taux de TVA'} : ${pct((L[d.lignes[0]] || {}).vatRate)} % est proposé, pas lu`, marques: d.lignes.map(i => ({ ligne: i, k: 'vatRate' })) }); return; }
      if (d.source === 'nature') { out.push({ type: 'nature', phrase: 'elle se lit comme un avoir : il diminue ce que tu dois au fournisseur', marques: [] }); return; }
      if (d.source === 'ligne') { out.push({ type: 'ligne', phrase: `le prix lu pour ${nom(d.ligne)} (${pct(d.recalculee.prix)}) ne donne pas le total de sa ligne (${pct(d.recalculee.total)}) : il est recalculé de ce total`, marques: [{ ligne: d.ligne, k: 'unitPrice' }] }); return; }
      const quoi = d.champ === 'numero' ? 'du numéro de facture' : d.champ === 'date' ? 'de la date' : d.champ === 'echeance' ? 'de l\'échéance' : d.champ === 'fournisseur' ? 'du fournisseur' : d.champ === 'matricule' ? 'de son matricule'
        : d.ligne != null && L[d.ligne] ? `${d.champ === 'prixUnitaire' ? 'du prix' : d.champ === 'tauxTva' ? 'du taux de TVA' : d.champ === 'totalLigne' ? 'du montant' : 'de la quantité'} de ${nom(d.ligne)}`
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
    if (controle && controle.juste === false) ecartsADire(controle.ecarts).forEach(e => reste.push({ type: 'ecart', phrase: phraseEcart(e, cur), marques: [], dur: true }));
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
    const vu = lu.tranches || (lu.cases || []).length, unite = C.decimalsFor(C.normCurrency(p.currency || company().currency)) === 3 ? 'millime' : 'centime', a = Math.abs((R.controle && R.controle.arrondi) || 0);
    return { ton: 'info', ic: 'eclat', titre: `Lue par l'IA${vu ? ', et tout a été vérifié' : ''}`,
      corps: `${vu ? 'Les cases douteuses ont été tranchées' : 'Aucune case douteuse à la lecture'} ; les totaux tombent juste ${a ? `à ${argentLu(a, p.currency || company().currency)} près, l'arrondi des lignes` : `au ${unite}`}${lu.lu && lu.lu.net != null ? ', net à payer compris' : ''}.` };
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

  // Changer le taux d'une ligne. Ses prix venaient d'une pièce en TTC : c'est le total payé qui ne bouge pas, et le hors taxes
  // qui se recalcule (un ticket lu à 0 %, passé à 19 %, redevenait 19 % trop cher). Une autre ligne garde son hors taxes.
  function poserTaux(l, taux, cur) {
    if (l.ttcLu && l.ttcTicket != null) Object.assign(l, C.lignePourTaux(l, taux, cur));
    else { l.vatRate = taux; delete l.ttcTicket; }
  }

