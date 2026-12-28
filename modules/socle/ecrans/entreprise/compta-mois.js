// « Le mois » (1.390.460 ; docs/comptabilite.md) et, plus bas, « Échéances » (1.390.462) : les deux premières pages de la Comptabilité. Où en est chaque mois, ce qu'il fait verser et d'où
// vient chaque dinar, ce qui manque avant de déclarer, puis les deux gestes du mois : déclarer, clôturer. Le calcul est dans core-2.js
// (`moisDeLAnnee`, `leMois`, `declarationARecopier`) : ici, ce qui se voit et ce qui se touche. Chargé à la demande.
//
// Les règles de l'écran (le dessin accepté par Skander le 27/12/2026) :
//   1. un seul montant et une seule date en tête ; dessous, une ligne par impôt, et leur somme est ce montant ;
//   2. un seul bouton vert : l'étape qui suit ;
//   3. les chiffres sont ceux de « À faire », des Échéances et de « TVA à payer » : les mêmes fonctions ;
//   4. ce que le cabinet dépose ne se prépare pas ici : l'écran dit où il en est ;
//   5. rien ne se dit fait que l'écran ne sache : une déclaration pas notée n'est jamais « déclarée ».
window.SkanComptaMois = function (o) {
  const { $, $$, C, h, pl, lbl, info, lfIc, toast, toastUndo, modal, refus, company, dateFieldHtml, formValues, montantCompta, MONTHS, deMois, RowMenu, etat: S } = o;
  const data = () => o.donnees(), dinars = n => C.money(n, company().currency), auj = () => C.today();
  // « 1 DT », « 0,600 DT » : le prix d'un timbre se dit comme on le dit.
  const rond = n => (Number.isInteger(n) ? `${n} ${C.normCurrency(company().currency)}` : dinars(n));

  // ---------- les mois et les dates, en mots ----------
  const MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], JL = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const maj = t => t.charAt(0).toLocaleUpperCase('fr') + t.slice(1), liste = L => (L.length > 1 ? `${L.slice(0, -1).join(', ')} et ${L[L.length - 1]}` : L[0] || '');
  // « novembre », et son année quand ce n'est pas celle en cours.
  const nomMois = p => MONTHS[Number(p.slice(5, 7)) - 1] + (p.slice(0, 4) === auj().slice(0, 4) ? '' : ` ${p.slice(0, 4)}`), suivant = p => C.addMonths(`${p}-01`, 1, 1).slice(0, 7);
  const nJ = iso => (iso.slice(8) === '01' ? '1er' : String(Number(iso.slice(8)))), jour = iso => `${JL[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${nJ(iso)}`;
  const dans = iso => C.daysBetween(auj(), iso), date = iso => `${nJ(iso)} ${MONTHS[Number(iso.slice(5, 7)) - 1]}${Math.abs(dans(iso)) > 300 ? ` ${iso.slice(0, 4)}` : ''}`;
  // « aujourd'hui », « demain », « lundi 28 », « le 28 janvier ».
  const quand = iso => { const n = dans(iso); return n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : n > 1 && n < 7 ? jour(iso) : `le ${date(iso)}`; };
  const limiteDite = iso => (dans(iso) < 0 ? `la date limite était le ${date(iso)}` : `au plus tard ${quand(iso)}${dans(iso) === 1 ? `, ${jour(iso)}` : ''}`);

  // ---------- ce qu'on lit ----------
  // Un cabinet qui tient les déclarations : ses dépôts, lus dans ses livres (l'écran se redessine quand ils arrivent).
  function lire(annee = Number(S.year)) {
    const cab = o.cabinetTva();
    return { cab, valide: o.valide(annee), opts: { today: auj(), creditDepose: cab ? o.creditDepose() : null, reserves: o.reserves(), sansPiecesJointes: o.sansPiecesJointes, ...(cab ? { cabinet: o.depots(annee), debut: o.debutDuMandat() } : {}) } };
  }
  const peutDeclarer = () => !o.enLecture('fiscalFilings'), peutCloturer = () => !o.enLecture('closedUntil');

  // ---------- la bande des mois ----------
  const TONS = { avenir: ['vide', 'à venir'], rien: ['vide', '—'], 'en-cours': ['', 'en cours'], clos: ['ok', 'clos'], declare: ['ok', 'déclaré'], retard: ['rouge', 'en retard'], 'a-declarer': ['ambre', 'à déclarer'], 'a-cloturer': ['', 'à clôturer'] };
  const ouvrable = m => m.etat !== 'avenir' && m.etat !== 'rien';
  const estFini = x => x.etat !== 'en-cours' && x.etat !== 'avenir';
  function bande(M) {
    const Y = o.annees(), i = Y.indexOf(S.year), entiere = !S.month;
    return `<div class="cm-bande" role="group" aria-label="Les mois de ${h(S.year)}"><span class="cm-an"><button type="button" class="cm-fl" id="cm-an-prec" aria-label="Année précédente"${i >= Y.length - 1 ? ' disabled' : ''}>${o.CHEVRON}</button><b id="cm-an">${h(S.year)}</b><button type="button" class="cm-fl cm-fl-s" id="cm-an-suiv" aria-label="Année suivante"${i <= 0 ? ' disabled' : ''}>${o.CHEVRON}</button></span>
      ${M.map((m, k) => { const [ton, dit] = TONS[m.etat], on = !entiere && Number(S.month) === k + 1; return `<button type="button" class="cm-mo ${ton}${on ? ' on' : ''}" data-cm-mois="${m.periode.slice(5)}" aria-pressed="${on}"${ouvrable(m) || on ? '' : ' disabled'} title="${h(`${maj(m.label)} : ${dit}`)}"><b>${MC[k]}</b><small>${dit}</small></button>`; }).join('')}
      <button type="button" class="cm-tout${entiere ? ' on' : ''}" data-cm-mois="" aria-pressed="${entiere}"><span>Toute </span>l'année</button></div>`;
  }

  // ---------- les quatre étapes ----------
  const HT = n => `${dinars(n)} hors taxes`;
  function etapes(x, L) {
    const V = x.ventes, A = x.achats, fini = estFini(x), quoi = [V.n ? pl(V.n, 'facture') : '', V.tickets ? pl(V.tickets, 'ticket') : '', V.avoirs ? pl(V.avoirs, 'avoir') : ''].filter(Boolean);
    const dit3 = x.deposee ? `déposée${x.deposeeLe ? ` le ${date(x.deposeeLe)}` : ''}` : !fini ? `à partir du ${date(suivant(x.periode) + '-01')}` : L.cab ? (x.etat === 'retard' ? 'en retard chez ton cabinet' : 'ton cabinet la dépose') : !(x.verser > 0.0005) ? 'rien à verser' : x.etat === 'retard' ? `${dinars(x.verser)}, en retard` : x.limite && dans(x.limite) >= 0 ? `${dinars(x.verser)} au plus tard ${quand(x.limite)}` : 'pas notée déposée';
    const E = [
      { cle: 'ventes', titre: 'Ventes', dit: quoi.length ? `${quoi.join(', ')} · ${HT(V.ht)}` : 'aucune facture', nb: V.brouillons, dire: `${pl(V.brouillons, 'facture')} en brouillon`, fait: fini },
      { cle: 'achats', titre: 'Achats', dit: A.n ? `${pl(A.n, 'pièce')} · ${A.sansPiece ? `${A.sansPiece} sans facture jointe` : HT(A.ht)}` : 'aucun achat', nb: A.sansPiece, dire: `${pl(A.sansPiece, 'achat')} sans facture jointe`, fait: fini },
      ...(x.due || x.deposee ? [{ cle: 'declarer', titre: 'Déclarer', dit: dit3, fait: x.deposee }] : []),
      { cle: 'cloturer', titre: 'Clôturer', dit: x.clos ? 'plus rien n\'y bouge' : !fini ? 'une fois le mois fini' : x.due && !x.deposee ? 'une fois la déclaration faite' : L.valide && x.au <= L.valide ? 'ton cabinet l\'a validé : clôture-le aussi' : 'pour que plus rien n\'y bouge', fait: x.clos }];
    // Un mois clos n'a plus d'étape en cours, même si sa déclaration n'a jamais été notée.
    const ici = x.etat === 'clos' ? -1 : E.findIndex(e => !e.fait);
    return `<ol class="cm-chemin" style="--cm-n: ${E.length}">${E.map((e, i) => { const cours = i === ici || (!fini && i < 2); return `<li><button type="button" class="cm-etape${e.fait ? ' fait' : cours ? ' cours' : ''}${i === ici && i > 1 ? ' ouverte' : ''}" data-cm-etape="${e.cle}"${i === ici ? ' aria-current="step"' : ''}><span class="n">${e.fait ? lfIc('coche', 13, 3) : i + 1}</span>${e.nb ? `<span class="cm-nb" title="${h(e.dire)}">${e.nb}</span>` : ''}<b>${e.titre}</b><span class="d">${h(e.dit)}</span></button></li>`; }).join('')}</ol>`;
  }

  // ---------- ce qu'il fait verser ----------
  const NOMS = {
    tva: (l, x) => ['La TVA', `${montantCompta(l.collectee)} sur tes ventes${l.deductible > 0.0005 ? `, moins ${montantCompta(l.deductible)} sur tes achats` : ''}${l.repris ? `, moins ${montantCompta(l.repris)} de crédit reporté` : ''}${l.credit > 0.0005 ? ` : ${montantCompta(l.credit)} en ta faveur, à déduire ${deMois(nomMois(suivant(x.periode)))}` : ''}`],
    timbres: (l, x) => ['Les timbres', l.n === 1 ? `${rond(l.montant)} sur ta facture` : l.n && !x.ventes.avoirs ? `${rond(C.round3(l.montant / l.n))} sur chacune de tes ${l.n} factures` : 'sur tes factures, moins tes avoirs'],
    fodec: () => ['La FODEC', 'sur ce que tu fabriques'],
    retenues: () => ['Ce que tu as retenu à tes fournisseurs', 'la retenue à la source, sur ce que tu leur as payé dans le mois'],
    irpp: (l, x) => ['L\'impôt retenu sur les salaires', `${pl(l.n, 'bulletin')} ${deMois(nomMois(x.periode))}`],
    taxes: () => ['Les taxes sur les salaires', 'formation professionnelle et logement (TFP, FOPROLOS)'],
    paie: () => ['La part de la paie', 'l\'impôt retenu et les taxes sur les salaires'],
    payee: l => ['La part de la paie', `déjà payée le ${date(l.le)}`],
  };
  function aVerser(x, L) {
    const mois = nomMois(x.periode), fini = estFini(x), total = x.total, rien = !(total > 0.0005), chezLui = x.aNoter > 0.0005, paye = !(x.reste > 0.0005) && (x.paye > 0.0005 || chezLui), tard = x.etat === 'retard' && !L.cab;
    const droite = !fini ? '' : paye ? `payé le ${date(x.payeLe)}` : x.deposee ? `déposée${x.deposeeLe ? ` le ${date(x.deposeeLe)}` : ''}` : x.limite ? limiteDite(x.limite) : '';
    const titre = rien ? `Rien à verser pour ${mois}` : `${paye ? 'Versé' : 'À verser'} pour ${mois}${fini ? '' : ', pour l\'instant'}`;
    const sous = rien ? (x.credit > 0.0005 ? `${dinars(x.credit)} de TVA en ta faveur : ils se déduisent ${deMois(nomMois(suivant(x.periode)))}.` : 'Ni TVA, ni timbre, ni retenue ce mois-ci.')
      : chezLui ? 'Payée par ton cabinet. Ta Trésorerie ne le montre pas encore : note-le, pour que le solde de ta banque soit juste.'
      : x.paye > 0.0005 && x.reste > 0.0005 ? `${dinars(x.paye)} déjà payés : il reste ${dinars(x.reste)}.` : L.cab && !x.deposee && fini ? `Ton cabinet la dépose : il ne l'a pas encore fait${x.limite && dans(x.limite) < 0 ? '' : `, il a jusqu'au ${date(x.limite)}`}.` : 'Une seule déclaration, un seul paiement.';
    const lignes = x.juste ? x.lignes.map(l => { const [t, d] = NOMS[l.cle](l, x); return `<div class="cm-l" data-cm-ligne="${l.cle}"><div class="tx"><b>${h(t)}</b><span>${h(d)}</span></div><span class="m">${montantCompta(l.montant)}</span></div>`; }).join('') : `<p class="cm-sous">D'après la déclaration de ton cabinet.</p>`;
    const G = [];
    if (fini && !L.cab && !x.deposee && x.limite && peutDeclarer()) G.push('<button type="button" class="btn" data-cm="deposer">Marquer déposée</button>');
    if (((x.deposee && x.reste > 0.0005) || chezLui) && o.peutPayer()) G.push('<button type="button" class="btn" data-cm="payer">Noter le paiement…</button>');
    if (L.cab && fini && !x.deposee && x.limite && dans(x.limite) < 0 && o.peutEcrireAuCabinet()) G.push('<button type="button" class="btn" data-cm="ecrire">Lui écrire</button>');
    G.push(`<button type="button" class="btn${G.length ? ' btn-ghost' : ''}" data-cm="detail">Voir le détail</button>`);
    return `<section class="cm-c" id="cm-verser"><div class="cm-tete"><h2>${h(titre)} ${info('compta.mois.verser')}</h2>${droite ? `<span${tard ? ' class="tard"' : ''}>${h(droite)}</span>` : ''}</div>
      ${rien ? '' : `<div class="cm-somme" id="cm-somme">${montantCompta(total)} <small>${h(C.normCurrency(company().currency))}</small></div>`}
      <p class="cm-sous">${h(sous)}${L.cab ? '' : ' <em>À VÉRIFIER\u2060 avec ton comptable.</em>'}</p>${rien && !x.lignes.length ? '' : lignes}${G.length ? `<div class="cm-pied">${G.join('')}</div>` : ''}</section>`;
  }

  // ---------- ce qui est à vérifier ----------
  // Avant de déclarer : ce qui change la déclaration. Avant de clôturer : tout ce que la clôture regarde (`closureChecks`).
  const AVANT = ['brouillons', 'justificatifs', 'bulletins', 'fonds-caisse'];
  const MOTS = {
    brouillons: c => [`${pl(c.count, 'facture')} en brouillon`, 'Sans numéro, une facture ne compte pas dans la déclaration.', 'Voir'],
    justificatifs: (c, x) => { const s = C.tvaSansPiece(data(), company(), { from: x.du, to: x.au }); return [`${pl(c.count, 'achat')} sans facture jointe`, s && s.tva > 0.0005 ? `${dinars(s.tva)} de TVA que le fisc peut te refuser` : 'Ton comptable te demandera la pièce de chacun.', 'Joindre']; },
    bulletins: c => [`${pl(c.count, 'bulletin')} de paie à établir`, 'L\'impôt retenu sur ces salaires manque à la déclaration.', 'Voir'],
    pointage: c => [`${pl(c.count, 'mouvement')} de banque à pointer`, 'Pointés contre ton relevé, ils prouvent que ta banque est juste.', 'Pointer'],
  };
  function verifier(x) {
    const cloture = x.deposee || !x.due, d = data(), V = x.ventes, L = [], mois = nomMois(x.periode);
    x.controles.filter(c => cloture || AVANT.includes(c.id)).sort((a, b) => (a.level !== 'danger') - (b.level !== 'danger')).forEach(c => { const a = o.actionDeControle(c.id), [t, s, b] = MOTS[c.id] ? MOTS[c.id](c, x) : [c.label, c.detail, 'Voir']; L.push({ cle: c.id, t, s, b: a ? b : '' }); });
    if (V.manquants.length) L.push({ cle: 'numeros', t: V.manquants.length > 1 ? `${V.manquants.length} numéros de facture manquent` : `Il manque la facture ${V.manquants[0]}`, s: V.manquants.length > 1 ? `${V.manquants.slice(0, 3).join(', ')}${V.manquants.length > 3 ? '…' : ''} : ils doivent se suivre, sans trou.` : 'Les numéros doivent se suivre, sans trou.', b: 'Voir' });
    if (x.attestations.n) L.push({ cle: 'attestations', t: `${pl(x.attestations.n, 'attestation')} de retenue à réclamer`, s: `${dinars(x.attestations.montant)} à déduire de ton impôt`, b: 'Voir' });
    const ok = [];
    if (V.suivies > 1 && !V.manquants.length) ok.push(`Tes ${V.suivies} factures se suivent, sans numéro manquant`);
    if (x.achats.n && !x.achats.sansPiece && !o.sansPiecesJointes) ok.push(x.achats.n > 1 ? `Tes ${x.achats.n} achats ont leur facture` : 'Ton achat a sa facture');
    if (x.partPaie && x.partPaie.bulletins && !x.controles.some(c => c.id === 'bulletins')) ok.push(`Les salaires ${deMois(mois)} sont établis`);
    if (cloture && !x.controles.some(c => c.id === 'pointage') && C.cashMovements(d, company()).some(m => m.date >= x.du && m.date <= x.au && m.reconciled)) ok.push(`Ta banque est pointée jusqu'à fin ${mois}`);
    return { cloture, L, ok };
  }
  const ligneAVoir = l => `<div class="cm-l" data-cm-controle="${l.cle}"><span class="cm-rd at" aria-hidden="true">!</span><div class="tx"><b>${h(l.t)}</b><span>${h(l.s)}</span></div>${l.b ? `<button type="button" class="btn btn-sm" data-cm-voir="${l.cle}" aria-label="${h(`${l.b} : ${l.t}`)}">${l.b}</button>` : ''}</div>`;
  function carteVerifier(x) {
    const v = verifier(x);
    if (x.etat === 'clos' || (!v.L.length && !v.ok.length)) return '';
    return `<section class="cm-c" id="cm-verifier"><div class="cm-tete"><h2>À vérifier avant de ${v.cloture ? 'clôturer' : 'déclarer'} ${info('compta.mois.verifier')}</h2></div><div class="cm-liste">${v.L.map(ligneAVoir).join('')}${v.ok.map(t => `<div class="cm-l" data-cm-ok><span class="cm-rd" aria-hidden="true">${lfIc('coche', 13, 3)}</span><div class="tx"><b>${h(t)}</b></div></div>`).join('')}</div></section>`;
  }

  // ---------- la colonne de droite ----------
  const barre = (n, max) => `<i><u style="width:${max > 0 && n > 0 ? Math.max(1, Math.round(n / max * 100)) : 0}%"></u></i>`;
  const signe = n => (n < 0 ? `− ${dinars(-n)}` : dinars(n));
  function carteResultat(titre, r, lien) {
    const max = Math.max(r.vendu, r.depense);
    return `<section class="cm-c" id="cm-resultat"><div class="cm-tete"><h2>${h(titre)} ${info('compta.result')}</h2>${lien ? '<button type="button" class="cm-lien" data-cm="resultat">Détail</button>' : ''}</div>
      <div class="cm-br"><div><span>Vendu</span><b>${montantCompta(r.vendu)}</b></div>${barre(r.vendu, max)}</div>
      <div class="cm-br dep"><div><span>Dépensé${r.dontPaie > 0.0005 ? `, dont ${montantCompta(r.dontPaie)} de paie` : ''}</span><b>${montantCompta(r.depense)}</b></div>${barre(r.depense, max)}</div>
      <div class="cm-res"><span>Résultat</span><b class="${r.resultat < -0.0005 ? 'mal' : ''}">${h(signe(r.resultat))}</b></div></section>`;
  }
  // Ce qui arrive : les mêmes lignes que la page « Échéances » (`pageDesEcheances`), sous les mêmes noms.
  function carteArrive() {
    const E = lireEch().P.aVenir.slice(0, 4);
    if (!E.length) return '';
    return `<section class="cm-c" id="cm-arrive"><div class="cm-tete"><h2>Ce qui arrive ${info('compta.fiscal')}</h2><button type="button" class="cm-lien" data-cm="echeances">Tout voir</button></div>
      <div class="cm-liste">${E.map(x => `<div class="cm-ec"><em${x.jours <= 7 ? ' class="v"' : ''}>${h(x.jours === 0 ? 'Aujourd\'hui' : x.jours === 1 ? 'Demain' : x.jours < 7 ? maj(jour(x.limite)) : `${nJ(x.limite)} ${MC[Number(x.limite.slice(5, 7)) - 1]}`)}</em><span>${h(nomDecl(x))}${x.parCabinet ? '<small>ton cabinet la dépose</small>' : ''}</span></div>`).join('')}</div></section>`;
  }
  const avantDe = iso => C.addMonths(`${iso.slice(0, 7)}-01`, -1, 1).slice(0, 7);
  function carteComptable(x) {
    const mois = nomMois(x.periode), c = o.cabinet();
    if (c) return `<section class="cm-c" id="cm-comptable"><h2>Pour ton comptable</h2><p class="cm-sous">Ton cabinet lit ${h(mois)} en direct : tu n'as rien à lui envoyer.</p>${o.peutEcrireAuCabinet() ? '<div class="cm-pied nu"><button type="button" class="btn" data-cm="message">Lui écrire</button></div>' : ''}</section>`;
    // Le lien du mois porte les douze derniers mois ; plus loin, l'export des pièces reste dans « … ».
    if (!o.peutEnvoyer || !estFini(x) || vide(x) || x.periode < C.addMonths(`${auj().slice(0, 7)}-01`, -11, 1).slice(0, 7)) return '';
    return `<section class="cm-c" id="cm-comptable"><h2>Pour ton comptable</h2><p class="cm-sous">Les factures, les achats et les écritures ${h(deMois(mois))}, dans un seul dossier.</p><div class="cm-pied nu"><button type="button" class="btn" data-cm="envoyer">Envoyer ${h(mois)}</button></div></section>`;
  }

  // ---------- les retards ----------
  function bandeauRetard() {
    const R = o.echeances().filter(e => e.retard).sort((a, b) => (a.id !== 'tva') - (b.id !== 'tva') || a.date.localeCompare(b.date));
    if (!R.length) return '';
    // La déclaration d'employeur récapitule ce qui est déjà versé : son montant n'est pas à payer.
    const somme = C.round3(R.filter(e => e.id !== 'employeur').reduce((t, e) => t + (e.amount || 0), 0)), une = R.length === 1;
    const quoi = R.map(e => (e.id === 'tva' ? nomMois(e.mois) : e.id === 'cnss' ? `la ${e.label.replace(/^Déclaration /, '').replace(new RegExp(` ${auj().slice(0, 4)}$`), '').replace('CNSS ', 'CNSS du ')}` : `la ${e.label.charAt(0).toLowerCase()}${e.label.slice(1)}`)), dits = quoi.length > 5 ? [...quoi.slice(0, 4), `${quoi.length - 4} autres`] : quoi;
    return `<div class="cm-retard" id="cm-retard"><span class="ic">${lfIc('horloge', 18)}</span><div class="tx"><b>${pl(R.length, 'déclaration')} en retard${somme > 0.0005 ? `, ${h(dinars(somme))} à verser` : ''}</b><span>${h(maj(liste(dits)))}. ${une ? 'Déjà faite\u00a0? Marque-la déposée.' : 'Déjà faites\u00a0? Marque-les déposées.'}</span></div><button type="button" class="btn" data-cm="echeances">${une ? 'La voir' : `Voir les ${R.length}`}</button></div>`;
  }

  // ---------- toute l'année ----------
  function annee(M) {
    const d = data(), R = M.filter(ouvrable).map(m => { const r = C.simpleResult(d, company(), { from: m.du, to: m.au }, auj()); return { ...m, vendu: r.produits, depense: C.round3(r.produits - r.resultat), dontPaie: r.payroll, resultat: r.resultat }; });
    const T = k => C.round3(R.reduce((s, r) => s + r[k], 0)), tot = { vendu: T('vendu'), depense: T('depense'), dontPaie: T('dontPaie'), resultat: T('resultat') };
    if (!R.length) return { corps: `<section class="cm-c"><p class="cm-sous">Rien en ${h(S.year)} : tes factures et tes achats se rangent ici tout seuls.</p></section>`, cote: '' };
    return { cote: carteResultat(`Ton année ${S.year}`, tot, false), corps: `<section class="cm-c" id="cm-annee"><div class="cm-tete"><h2>${h(S.year)}, mois par mois</h2></div><table class="cm-t"><thead><tr><th>Mois</th><th class="r">Vendu</th><th class="r">Dépensé</th><th class="r">Résultat</th><th class="r">Déclaration</th><th>Où il en est</th></tr></thead><tbody>
      ${R.map(r => { const [ton, dit] = TONS[r.etat]; return `<tr data-cm-mois="${r.periode.slice(5)}"><td><button type="button" class="cm-lien">${h(maj(MONTHS[Number(r.periode.slice(5)) - 1]))}</button></td><td class="r"><u>Vendu</u>${montantCompta(r.vendu)}</td><td class="r"><u>Dépensé</u>${montantCompta(r.depense)}</td><td class="r"><u>Résultat</u><b${r.resultat < -0.0005 ? ' class="mal"' : ''}>${r.resultat < 0 ? '− ' : ''}${montantCompta(Math.abs(r.resultat))}</b></td><td class="r"><u>Déclaration</u>${r.total > 0.0005 ? montantCompta(r.total) : '—'}</td><td class="e"><span class="cm-et ${ton}">${dit}</span></td></tr>`; }).join('')}
      </tbody><tfoot><tr><td>Total</td><td class="r"><u>Vendu</u>${montantCompta(tot.vendu)}</td><td class="r"><u>Dépensé</u>${montantCompta(tot.depense)}</td><td class="r"><u>Résultat</u><b${tot.resultat < -0.0005 ? ' class="mal"' : ''}>${tot.resultat < 0 ? '− ' : ''}${montantCompta(Math.abs(tot.resultat))}</b></td><td></td><td></td></tr></tfoot></table></section>` };
  }

  // ---------- la page ----------
  const vide = x => !x.ventes.n && !x.ventes.tickets && !x.ventes.avoirs && !x.ventes.brouillons && !x.achats.n && !x.lignes.length && !(x.dontPaie > 0.0005);
  function phrase(x, L) {
    const M = maj(nomMois(x.periode));
    if (x.etat === 'avenir') return `${M} n'a pas encore commencé`;
    if (x.etat === 'rien') return `Aucune pièce ${deMois(nomMois(x.periode))}`;
    if (x.etat === 'en-cours') return x.limite ? `${M} est en cours : il se déclare au plus tard le ${date(x.limite)}` : `${M} est en cours`;
    if (x.etat === 'clos') return `${M} est clôturé : plus rien n'y bouge`;
    if (x.etat === 'declare') return `${M} est déclaré${x.clos ? '' : ' : il reste à le clôturer'}`;
    if (x.etat === 'retard') return L.cab ? `Ton cabinet n'a pas encore déclaré ${nomMois(x.periode)}` : `${M} devait se déclarer au plus tard le ${date(x.limite)}`;
    if (x.etat === 'a-declarer') return `${M} se déclare au plus tard ${quand(x.limite)}${L.cab ? ' : ton cabinet s\'en charge' : ''}`;
    return `${M} n'est pas encore clôturé`;
  }
  // Le bouton vert : l'étape qui suit, ou rien.
  function geste(x, L) {
    if (!x) return null;
    if (!L.cab && !x.deposee && x.due && (x.etat === 'a-declarer' || x.etat === 'retard') && peutDeclarer()) return { cle: 'preparer', dit: 'Préparer la déclaration' };
    if (!x.clos && estFini(x) && (x.deposee || x.etat === 'a-cloturer') && peutCloturer()) return { cle: 'cloturer', dit: `Clôturer ${nomMois(x.periode)}` };
    return null;
  }
  let hote = null, vu = null;
  function dessiner(ou) {
    hote = ou;
    const t = auj(), d = data();
    if (!S.moisChoisi && !S.periodeChoisie) { const p = C.moisAOuvrir(d, t); S.year = p.slice(0, 4); S.month = p.slice(5, 7); }
    // Le clavier garde sa place d'un dessin à l'autre : le mois qu'on vient de choisir, l'année, l'étape.
    const L = lire(), foyer = document.activeElement && hote.contains(document.activeElement) ? document.activeElement : null, D = foyer ? foyer.dataset : {};
    const retour = !foyer ? '' : foyer.id ? `#${foyer.id}` : D.cmMois != null ? `.cm-bande [data-cm-mois="${D.cmMois}"]` : D.cmEtape ? `[data-cm-etape="${D.cmEtape}"]` : D.cm ? `[data-cm="${D.cm}"]` : '';
    const M = C.moisDeLAnnee(d, company(), Number(S.year), L.opts), periode = S.month ? `${S.year}-${S.month}` : '', partPaie = periode ? o.partPaie(periode) : null;
    const x = periode ? { ...C.leMois(d, company(), periode, { ...L.opts, paie: partPaie }), partPaie } : null, an = x ? null : annee(M);
    vu = { x, L, M };
    hote.innerHTML = `${bandeauRetard()}${bande(M)}${x ? etapes(x, L) : ''}<div class="cm"><div class="col">${x ? (vide(x) ? `<section class="cm-c" id="cm-vide"><h2>Rien ${estFini(x) ? '' : 'encore '}en ${h(nomMois(periode))}</h2><p class="cm-sous">${estFini(x) ? 'Aucune facture, aucun achat, aucun salaire ce mois-là.' : 'Tes factures, tes achats et tes salaires se rangent ici tout seuls : cette page dira ce que tu verses, et pour quand.'}</p></section>` : `${aVerser(x, L)}${carteVerifier(x)}`) : an.corps}</div>
      <div class="col">${x ? (vide(x) ? '' : carteResultat(`Ton mois ${deMois(nomMois(periode))}`, x, true)) : an.cote}${carteArrive()}${x ? carteComptable(x) : ''}</div></div>`;
    const g = geste(x, L);
    $$('[data-cm]', o.tete(x ? phrase(x, L) : `${S.year}, mois par mois`, `<button type="button" class="btn ico" data-cm="plus" id="cm-plus" aria-haspopup="menu" aria-label="Autres gestes" title="Autres gestes">${lfIc('plus', 16)}</button>${g ? `<button type="button" class="btn btn-primary" data-cm="${g.cle}" id="cm-geste">${h(g.dit)}</button>` : ''}`)).forEach(b => { b.onclick = () => faire(b.dataset.cm, b); });
    { const on = $('.cm-bande .on', hote), rang = on && on.parentElement; if (rang && rang.scrollWidth > rang.clientWidth) rang.scrollLeft = on.offsetLeft - (rang.clientWidth - on.offsetWidth) / 2; }
    brancher();
    const r = retour && $(retour, hote);
    if (r) r.focus({ preventScroll: true });
  }
  const choisir = mois => { S.month = mois; S.moisChoisi = true; S.sautTva = ''; o.redessiner(); };
  function changerAnnee(pas) {
    const Y = o.annees(), y = Y[Y.indexOf(S.year) + pas];
    if (!y) return;
    S.year = y; S.moisChoisi = true; S.sautTva = '';
    // Le même mois s'il a quelque chose à dire, sinon le plus récent qui en a.
    if (S.month) { const M = C.moisDeLAnnee(data(), company(), Number(y), { today: auj() }), L = M.filter(ouvrable); if (L.length && !ouvrable(M[Number(S.month) - 1])) S.month = L[L.length - 1].periode.slice(5); }
    o.redessiner();
  }
  function brancher() {
    $$('[data-cm-mois]', hote).forEach(b => { b.onclick = () => choisir(b.dataset.cmMois); });
    if ($('#cm-an-prec', hote)) $('#cm-an-prec', hote).onclick = () => changerAnnee(1);
    if ($('#cm-an-suiv', hote)) $('#cm-an-suiv', hote).onclick = () => changerAnnee(-1);
    $$('[data-cm]', hote).forEach(b => { b.onclick = () => faire(b.dataset.cm, b); });
    $$('[data-cm-voir]', hote).forEach(b => { b.onclick = () => voir(b.dataset.cmVoir); });
    $$('[data-cm-etape]', hote).forEach(b => { b.onclick = () => etape(b.dataset.cmEtape); });
  }
  function etape(cle) {
    const { x, L } = vu;
    if (cle === 'ventes' || cle === 'achats') return o.allerLivre(cle);
    if (cle === 'cloturer') return x.clos || !estFini(x) || !peutCloturer() ? o.allerLivre('clotures') : fenetreCloture();
    const g = geste(x, L);
    if (g && g.cle === 'preparer') return fenetreDeclaration();
    const c = $('#cm-verser', hote);
    if (c) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function voir(cle) {
    const { x } = vu, c = x.controles.find(k => k.id === cle);
    if (cle === 'numeros') return o.allerFactures();
    if (cle === 'attestations') return o.actionDeControle('attestations').run();
    if (cle === 'justificatifs') { const { ids } = C.tvaSansPiece(data(), company(), { from: x.du, to: x.au }) || {}; if (ids && ids.length === 1 && c.count === 1) return o.navigate(`#/achat/${ids[0]}`); }
    return o.actionDeControle(cle).run(c);
  }
  function faire(cle, b) {
    const { x } = vu;
    if (cle === 'preparer') return fenetreDeclaration();
    if (cle === 'cloturer') return fenetreCloture();
    if (cle === 'deposer') return deposer();
    if (cle === 'payer') return fenetrePaiement();
    if (cle === 'detail') return o.allerLivre('tva');
    if (cle === 'resultat') return o.allerLivre('tva', 'p-resultat');
    if (cle === 'echeances') return o.allerEcheances();
    if (cle === 'message') return o.ecrireAuComptable('');
    if (cle === 'ecrire') return o.ecrireAuComptable(`Bonjour, où en est ma déclaration ${deMois(nomMois(x.periode))} ? La date limite était le ${C.fmtDate(x.limite)}.`);
    if (cle === 'envoyer') return o.envoyerLeMois(x.periode, nomMois(x.periode));
    if (cle === 'plus') return menu(b);
  }
  function menu(b) {
    const { x, L } = vu, M = x ? maj(nomMois(x.periode)) : '';
    RowMenu.ouvrir(b, [
      ...(x ? [{ titre: M },
        ...(x.deposee && !L.cab && !vide(x) ? [{ icon: 'texte', label: 'Revoir la déclaration', hint: 'les chiffres recopiés, dans l\'ordre du formulaire', run: () => fenetreDeclaration() }] : []),
        ...(x.deposee && !L.cab && peutDeclarer() ? [{ icon: 'annuler', label: 'Retirer « déposée »', hint: 'si tu l\'as marquée par erreur', run: () => deposer() }] : []),
        ...(x.ventes.n || x.achats.n ? [{ icon: 'dossier', label: 'Les pièces du mois, sans écriture (.zip)', hint: 'pour un comptable qui saisit tout lui-même', run: () => o.dossierPieces() }] : []),
        ...(x.clos && peutCloturer() ? [{ icon: 'restaurer', label: 'Rouvrir le mois…', hint: 'avec un motif, inscrit au journal des clôtures', run: () => o.allerLivre('clotures') }] : [])] : []),
      { titre: 'La Comptabilité' },
      { icon: 'horloge', label: 'Les dates limites et leur réglage', hint: 'ce qui te concerne, et le jour de chacune', run: () => o.allerEcheances() },
      ...(o.sansLivresComplets() ? [{ icon: 'nouveau', label: 'Comptabilité complète…', hint: 'grand livre, balance, états financiers', run: () => o.ajouterComptaComplete() }] : []),
    ]);
  }

  // ---------- déposer ----------
  function deposer() {
    const { x } = vu, id = `tva@${x.limite}`, d = data(), M = maj(nomMois(x.periode)), poser = L => { d.fiscalFilings = L; o.save(true); o.redessiner(); };
    if (!peutDeclarer()) return toast(o.refusLecture('fiscalFilings'), true);
    if (S.tab === 'mois') S.moisChoisi = true;
    const avant = d.fiscalFilings || [], la = avant.some(f => f.id === id);
    poser(la ? avant.filter(f => f.id !== id) : avant.concat([{ id, at: Date.now() }]));
    toastUndo(la ? `${M} n'est plus marqué déposé` : `${M} est noté déclaré`, () => poser((data().fiscalFilings || []).filter(f => f.id !== id).concat(la ? avant.filter(f => f.id === id) : [])));
  }

  // ---------- la déclaration, à recopier ----------
  const PORTAIL = 'https://www.jibaya.tn/';   // une adresse, pas une connexion : rien ne part de SkanFact (À VÉRIFIER : elle peut changer)
  // Le portail veut un point : « 525.073 », comme au Cabinet.
  const pourLePortail = n => { const v = Math.round(Math.abs(Number(n) || 0) * 1000); return `${Math.floor(v / 1000)}.${String(v % 1000).padStart(3, '0')}`; };
  function fenetreDeclaration() {
    const { x, L } = vu, mois = nomMois(x.periode), D = C.declarationARecopier(data(), company(), x.periode, { ...L.opts, paie: x.partPaie });
    const copie = (n, quoi, fort) => `<button type="button" class="cm-cp${fort ? ' fort' : ''}" data-cm-copie="${pourLePortail(n)}" aria-label="${h(`Copier ${montantCompta(n)}, ${quoi}`)}">${montantCompta(n)}<span aria-hidden="true">${lfIc('copier', 13)}</span></button>`;
    const pct = t => `${String(t).replace('.', ',')} %`, manque = x.controles.filter(c => c.id === 'brouillons' || c.id === 'bulletins');
    modal(`<h2>Ta déclaration ${h(deMois(mois))}</h2>
      <p class="small muted">Dans l'ordre du formulaire du site des impôts. Touche un chiffre pour le copier, puis colle-le dans sa case.${x.deposee ? '' : ' Montre-la à ton comptable avant de la déposer.'}</p>
      ${manque.length ? `<div class="warn-box small" id="cm-d-manque">${manque.map(c => `<p>${h(MOTS[c.id](c, x)[0])} : ${c.id === 'brouillons' ? 'pas dans ces chiffres' : 'l\'impôt retenu n\'est pas dans ces chiffres'}. <button type="button" class="btn-lien" data-cm-d-voir="${c.id}">Voir</button></p>`).join('')}</div>` : ''}
      <div class="cm-d">${D.rubriques.map((r, i) => `<section><h3>${i + 1}. ${h(r.titre)}</h3>${r.lignes.map(l => `<div class="cm-dl${l.solde ? ' solde' : ''}" data-cm-case="${l.cle}"><div class="tx"><b>${h(l.libelle)}</b>${l.ref ? `<span>${h(/^I+$/.test(l.ref) ? `rubrique ${l.ref}` : l.ref)}</span>` : ''}</div>
        <span class="ba">${l.base != null ? `<u>base</u>${copie(l.base, `base, ${l.libelle}`)}` : l.n ? `<u>${pl(l.n, 'facture')}</u>` : ''}</span><span class="ta">${l.taux != null && l.taux !== '' ? pct(l.taux) : ''}</span><span class="mnt">${l.moins ? '<i aria-hidden="true">−</i>' : ''}${copie(l.montant, l.libelle, true)}</span></div>`).join('')}</section>`).join('')}
        <div class="cm-dl total" data-cm-case="total"><div class="tx"><b>Total à verser</b><span>${h(x.deposee ? 'déposée' : limiteDite(x.limite))}</span></div><span class="mnt">${copie(D.total, 'total à verser', true)}</span></div></div>
      <div class="modal-actions"><a class="btn btn-ghost" href="${PORTAIL}" target="_blank" rel="noopener" id="cm-portail">Ouvrir le site des impôts ↗</a><button type="button" class="btn" data-close>Fermer</button>${x.deposee || !peutDeclarer() ? '' : '<button type="button" class="btn btn-primary" id="ok">Marquer déposée</button>'}</div>`, (root, close) => {
      // Un chiffre copié garde sa coche : on sait où on en est de la recopie.
      $$('[data-cm-copie]', root).forEach(b => { b.onclick = async () => {
        try { await navigator.clipboard.writeText(b.dataset.cmCopie); } catch { return toast('La copie n\'a pas pu se faire : sélectionne le chiffre et copie-le à la main.', true); }
        b.classList.add('fait'); $('span', b).innerHTML = lfIc('coche', 13, 3); toast(`Copié : ${b.dataset.cmCopie}`);
      }; });
      $$('[data-cm-d-voir]', root).forEach(b => { b.onclick = () => { close(); voir(b.dataset.cmDVoir); }; });
      if ($('#ok', root)) $('#ok', root).onclick = () => { close(); deposer(); };
    }, null, { classe: 'cm-fen' });
  }

  // ---------- le paiement ----------
  // Une déclaration, un paiement : la TVA et ses voisines font un mouvement de trésorerie contre la dette du mois (4365), la part de la paie
  // se note où la Paie la lit. Les deux au même jour, depuis le même compte.
  function fenetrePaiement() {
    const { x } = vu, mois = nomMois(x.periode), d = data(), reste = x.reste || x.aNoter, dePaie = reste >= x.paieDue - 0.0005 ? x.paieDue : 0, partPaie = o.peutPayerLaPaie() ? dePaie : 0, tva = C.round3(reste - dePaie), somme = C.round3(tva + partPaie), comptes = (d.accounts || []).filter(a => !a.archived), propose = C.compteAEcrire(d, '', 'virement');
    if (!(somme > 0.0005)) return;
    modal(`<h2>Le paiement ${h(deMois(mois))}</h2><p class="small muted"><b class="cm-pay" id="cm-pay">${h(dinars(somme))}</b> : le montant de ta déclaration, il ne se retape pas. ${dePaie > 0.0005 && !partPaie ? `La part de la paie (${h(dinars(dePaie))}) se note dans la Paie. ` : ''}Une pénalité de retard se note à part, dans la Trésorerie.</p>
      <form id="cm-pf" class="grid-2">${dateFieldHtml(lbl('Payée le', 'soc.payeLe'), 'date', auj(), { obligatoire: true })}
        <label class="field">${lbl('Depuis le compte', 'soc.compte')}<select name="accountId">${comptes.map(a => `<option value="${h(a.id)}"${a.id === propose ? ' selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
        <label class="field">${lbl('Mode', 'soc.mode')}<select name="method"><option value="virement">Virement</option><option value="cheque">Chèque</option><option value="especes">Espèces</option></select></label>
        <label class="field">${lbl('Référence', 'soc.ref')}<input name="reference" maxlength="80" placeholder="n° de quittance, de virement"></label></form>${o.avertValideHtml('cm-valide')}
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ok">Noter le paiement</button></div>`, (root, close) => {
      const f = $('#cm-pf', root), lireF = () => formValues(f), avert = () => { const v = lireF().date; o.majAvertValide($('#cm-valide', root), v ? o.dateDansLaPeriodeValidee([v], avert) : '', v, { sujet: 'Ce paiement', fem: false, neuve: true, geste: 'En le notant' }); };
      f.addEventListener('input', avert); f.addEventListener('change', avert); avert();
      $('#ok', root).onclick = () => {
        const v = lireF(), ref = String(v.reference || '').trim();
        if (!v.date) return refus($('[name=date]', root), 'Dis quel jour elle a été payée.');
        if (v.date > auj()) return refus($('[name=date]', root), 'Ce jour n\'est pas encore passé : note le paiement quand il est fait.');
        if (o.closedBlock(v.date, 'Ce paiement')) return;
        const id = C.uid(), compte = C.compteAEcrire(d, v.accountId, v.method), defaire = [];
        if (tva > 0.0005) {
          d.movements = (d.movements || []).concat([{ id, date: v.date, kind: 'impot', compte: '4365', amount: tva, accountId: compte, label: `Déclaration ${deMois(`${MONTHS[Number(x.periode.slice(5)) - 1]} ${x.periode.slice(0, 4)}`)}`, reference: ref || `TVA-${x.periode}`, method: v.method, tvaPeriode: x.periode, createdAt: Date.now() }]);
          defaire.push(() => { data().movements = (data().movements || []).filter(m => m.id !== id); });
        }
        if (partPaie) defaire.push(o.payerPartPaie(x.periode, { paidDate: v.date, accountId: compte, method: v.method, reference: ref }));
        S.moisChoisi = true;
        o.save(true); close(); o.redessiner();
        toastUndo(`Paiement noté : ${dinars(somme)} le ${C.fmtDate(v.date)}`, () => { defaire.forEach(z => z && z()); o.save(true); o.redessiner(); });
      };
    });
  }

  // ---------- clôturer ----------
  function fenetreCloture() {
    const { x, L: lu } = vu, d = data(), mois = nomMois(x.periode), L = C.closableMonths(d, auj()).filter(m => m.month <= x.periode);
    if (!L.length) return o.allerLivre('clotures');
    const avant = L.slice(0, -1).map(m => nomMois(m.month)), K = C.closureChecks(d, company(), L[0].from, x.au, { reserves: o.reserves(), sansPiecesJointes: o.sansPiecesJointes }), y = { ...x, du: L[0].from };
    // Clôturer n'est pas déclarer : ce que la page dit en retard ou à déclarer se dit ici aussi, avant le geste. Chez le cabinet, c'est lui qui déclare.
    const etats = lu.cab ? [] : [...new Set(L.map(m => m.month.slice(0, 4)))].flatMap(a => (a === S.year ? vu.M : C.moisDeLAnnee(d, company(), Number(a), lu.opts))), dus = L.map(m => etats.find(e => e.periode === m.month)).filter(m => m && (m.etat === 'retard' || m.etat === 'a-declarer')).map(m => nomMois(m.periode)), pls = dus.length > 1;
    const nonDits = !dus.length ? '' : ligneAVoir({ cle: 'a-declarer', t: `${maj(liste(dus.length > 4 ? [`${dus.length} mois`] : dus))} ${pls ? 'ne sont pas encore déclarés' : 'n\'est pas encore déclaré'}`, s: `${pls ? 'Clos, ils se déclarent encore, mais leurs' : 'Clos, il se déclare encore, mais ses'} pièces ne se corrigent plus.`, b: dus.length === 1 && dus[0] === mois ? '' : 'Voir' });
    modal(`<h2>Clôturer ${h(mois)}</h2><p>Après, plus aucune pièce datée jusqu'au <b>${h(C.fmtDate(x.au))}</b> ne peut être créée, modifiée ou supprimée. Tu pourras rouvrir, avec un motif.</p>
      ${avant.length ? `<p class="small muted" id="cm-cl-avant">${h(maj(liste(avant.length > 4 ? [`${avant.length} mois d'avant, depuis ${avant[0]}`] : avant)))} ${avant.length > 1 ? 'se clôturent' : 'se clôture'} en même temps.</p>` : ''}
      ${K.length || nonDits ? `<div class="cm-liste cm-cl"><p class="small muted">Tu peux clôturer quand même : ces points sont là pour que tu les voies.</p>${nonDits}${K.sort((a, b) => (a.level !== 'danger') - (b.level !== 'danger')).map(c => { const [t, s, b] = MOTS[c.id] ? MOTS[c.id](c, y) : [c.label, c.detail, 'Voir']; return ligneAVoir({ cle: c.id, t, s, b: o.actionDeControle(c.id) ? b : '' }); }).join('')}</div>` : '<p class="small ok-text" id="cm-cl-ok">Rien à signaler.</p>'}
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ok">Clôturer ${h(mois)}</button></div>`, (root, close) => {
      $$('[data-cm-voir]', root).forEach(b => { b.onclick = () => { const c = K.find(k => k.id === b.dataset.cmVoir); close(); if (c) o.actionDeControle(c.id).run(c); else o.allerEcheances(); }; });
      $('#ok', root).onclick = () => {
        const r = C.closePeriod(d, x.au, { at: Date.now(), by: o.quiFait() });
        close();
        if (r.error) return toast(r.error, true);
        S.moisChoisi = true;
        o.save(true); o.redessiner(); o.apresCloture(`${maj(mois)} est clôturé`, x.au);
      };
    });
  }

  // ==================== « Échéances » (1.390.462) ====================
  // Ce qui est en retard, ce qui arrive, ce qui est déposé, ce qui te concerne : UNE ligne par déclaration (`pageDesEcheances`, core-paie.js).
  //   1. le plus ancien retard d'abord, son montant, et le geste qui le règle sur la même ligne ;
  //   2. « déposée » se note pour plusieurs à la fois, et « Annuler » les défait ensemble ;
  //   3. un mois ou un trimestre pas fini ne se note pas déposé : il dit son montant du jour, et mène là où il se remplit ;
  //   4. ce que le cabinet dépose se lit : ses retards à lui ont leur carte, le nombre de l'onglet ne compte que ce qui te revient ;
  //   5. le réglage s'ouvre dans une fenêtre et n'écrit que ce qui a changé : un jour jamais touché suit toujours ta forme juridique.
  const LETTRES = ['aucune', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'], enLettres = n => LETTRES[n] || String(n);
  const moisDe = iso => MONTHS[Number(iso.slice(5, 7)) - 1];
  // Le nom d'une déclaration dit ce qu'elle déclare : le mois, le trimestre, l'année. Ailleurs qu'en cette année, l'année aussi.
  function nomDecl(x) {
    const an = Number(x.limite.slice(0, 4)), t = /^(\d{4})-T([1-4])$/.exec(x.periode || '');
    return { tva: () => `Déclaration ${deMois(nomMois(x.periode))}`, dm: () => `Impôt et taxes sur les salaires ${deMois(nomMois(x.periode))}`,
      cnss: () => (t ? `CNSS du ${C.quarterLabel(t[2])}${t[1] === auj().slice(0, 4) ? '' : ` ${t[1]}`}` : 'CNSS du trimestre'), employeur: () => `Déclaration d'employeur ${x.periode || an - 1}`,
      acompte: () => `Acompte sur l'impôt ${an}`, bilan: () => `Déclaration annuelle ${an - 1}`, tcl: () => `Taxe sur les établissements ${deMois(nomMois(avantDe(x.limite)))}` }[x.regle]?.() || x.label || 'Déclaration';
  }
  // « la déclaration de novembre », « la CNSS du 3e trimestre », « l'acompte… » : au milieu d'une phrase.
  const avecArticle = x => { const n = nomDecl(x); return x.regle === 'cnss' ? `la ${n}` : /^[AI]/.test(n) ? `l'${n.charAt(0).toLowerCase()}${n.slice(1)}` : `la ${n.charAt(0).toLowerCase()}${n.slice(1)}`; };
  const depuis = n => { const m = Math.round(n / 30.4); return n < 28 ? (n === 1 ? 'd\'un jour' : `de ${n} jours`) : m < 2 ? 'd\'un mois' : `de ${m} mois`; };
  const PARTS = { tva: 'TVA', timbres: 'timbres', fodec: 'FODEC', retenues: 'retenues à tes fournisseurs', paie: 'impôt et taxes sur les salaires' };
  // Ce que la ligne dit sous son nom.
  function ditEch(x, P) {
    if (x.avant) return `la date limite était le ${date(x.limite)}`;
    if (x.jours < 0) return x.parCabinet ? (x.preparee ? 'préparée, pas encore déposée' : 'pas encore préparée') : `en retard ${depuis(-x.jours)}`;
    if (x.enCours) return `se remplit jusqu'au ${date(x.fin)}${x.parCabinet ? ' ; ton cabinet la déposera' : ''}`;
    if (x.parCabinet) return 'ton cabinet la dépose';
    if (x.regle === 'tva') return x.parts.length ? x.parts.map(k => PARTS[k]).join(', ') : 'rien à verser';
    if (x.regle === 'cnss') return 'ta part et celle de tes salariés';
    if (x.regle === 'employeur') return 'ce que tu as versé et retenu dans l\'année ; rien à payer';
    if (x.regle === 'tcl') return 'avec la déclaration du mois, au même jour';
    if (x.regle === 'bilan') return { morale: 'ton bilan et l\'impôt sur les sociétés', physique: 'ton impôt sur le revenu' }[C.formeJuridique(company())] || 'ton bilan et ton impôt de l\'année';
    if (x.regle !== 'acompte') return '';
    const M = (P.regles.find(r => r.id === 'acompte') || {}).months || [], i = M.indexOf(Number(x.limite.slice(5, 7))), rang = ['le premier', 'le deuxième', 'le troisième'][i];
    return `${rang ? `${rang}${i === M.length - 1 ? ' et dernier' : ''} ; ` : ''}${C.acompteReclame(data(), x.limite) ? 'son montant se voit avec ton comptable' : 'seulement si tu as payé de l\'impôt l\'an dernier'}`;
  }
  // Une déclaration se note déposée une fois sa période finie, par qui a le droit de l'écrire ; celle du cabinet, depuis son menu.
  const peutNoter = x => !x.enCours && !o.enLecture(x.socialId ? 'socialFilings' : 'fiscalFilings') && (x.regle !== 'bilan' || auj() > `${Number(x.limite.slice(0, 4)) - 1}-12-31`);
  // Le geste d'une ligne : la préparer là où elle se prépare ; sans écran à elle, dire qu'elle est faite.
  function boutonEch(x) {
    if (x.parCabinet) return { cle: 'cabinet', dit: '' };
    if (x.regle === 'tva') return x.enCours || x.avant ? { cle: 'voir', dit: 'Voir' } : { cle: 'preparer', dit: 'Préparer' };
    if (x.socialId) return o.peutPreparer(x.regle) ? { cle: 'social', dit: x.enCours ? 'Voir' : 'Préparer' } : null;
    return peutNoter(x) ? { cle: 'fait', dit: x.regle === 'acompte' ? 'C\'est payé' : 'C\'est fait' } : null;
  }
  function ligneEch(x, P) {
    const b = boutonEch(x), nom = nomDecl(x), ton = x.avant ? '' : x.jours < 0 ? ' ret' : x.jours <= 7 && !x.enCours ? ' tot' : '';
    return `<div class="ec-l${ton}${b ? ' ouvre' : ''}" data-ec="${h(x.cle)}"><span class="ec-j"><b>${nJ(x.limite)}</b><small>${MC[Number(x.limite.slice(5, 7)) - 1]}</small></span><div class="tx"><b>${h(nom)}</b><span>${h(ditEch(x, P))}</span></div>
      <span class="m">${x.montant > 0.0005 ? montantCompta(x.montant) : ''}${x.montant > 0.0005 && x.enCours ? '<small>pour l\'instant</small>' : ''}</span>${!b ? '<span></span>' : b.dit ? `<button type="button" class="btn btn-sm${b.dit === 'Voir' ? ' btn-ghost' : ''}" data-ec-geste="${b.cle}" aria-label="${h(`${b.dit} : ${nom}`)}">${b.dit}</button>`
        : `<button type="button" class="btn btn-sm ico" data-ec-geste="${b.cle}" aria-haspopup="menu" aria-label="${h(`Autres gestes : ${nom}`)}">${lfIc('plus', 15)}</button>`}</div>`;
  }
  // Les siens et ceux du cabinet : le nombre de l'onglet et la somme ne comptent que les premiers.
  const notables = P => P.retards.filter(x => !x.parCabinet && peutNoter(x));
  function carteRetards(P) {
    const L = P.retards.filter(x => !x.parCabinet), somme = C.round3(L.reduce((t, x) => t + (x.montant || 0), 0)), n = notables(P).length;
    if (!L.length) return '';
    return `<section class="cm-c" id="ec-retard"><div class="cm-tete"><h2>En retard ${info('compta.retard')}</h2>${somme > 0.0005 ? `<span class="tard">${h(dinars(somme))} à verser</span>` : ''}</div>
      <p class="cm-sous">${L.length > 1 ? 'La plus ancienne d\'abord. Chaque mois de retard peut coûter une pénalité.' : 'Chaque mois de retard peut coûter une pénalité.'}</p>${L.map(x => ligneEch(x, P)).join('')}
      ${n ? `<div class="ec-pied"><button type="button" class="btn" data-ec-geste="deposees" id="ec-deposees">${n > 1 ? 'Les marquer déposées…' : 'La marquer déposée'}</button><span>${n > 1 ? `Tu les as déjà faites\u00a0? Un seul geste suffit pour les ${enLettres(n)}.` : 'Tu l\'as déjà faite\u00a0? Note-le ici.'}</span></div>` : ''}</section>`;
  }
  function carteCabinet(P) {
    const L = P.retards.filter(x => x.parCabinet);
    if (!L.length) return '';
    return `<section class="cm-c" id="ec-cabinet"><div class="cm-tete"><h2>En retard chez ton cabinet</h2></div><p class="cm-sous">C'est lui qui ${L.length > 1 ? 'les' : 'la'} dépose : demande-lui où il en est.</p>${L.map(x => ligneEch(x, P)).join('')}
      ${o.peutEcrireAuCabinet() ? '<div class="ec-pied"><button type="button" class="btn" data-ec-geste="ecrire" id="ec-ecrire">Lui écrire</button></div>' : ''}</section>`;
  }
  // Leur date limite est passée avant que le cabinet prenne le dossier : ce n'est pas son retard, et personne n'a dit qu'elles sont faites.
  function carteAvant(P) {
    const n = P.avant.length, m = P.avant.filter(peutNoter).length;
    if (!n) return '';
    return `<section class="cm-c" id="ec-avant"><div class="cm-tete"><h2>D'avant ton cabinet</h2></div><p class="cm-sous">${n > 1 ? 'Leur date limite est passée avant qu\'il prenne ton dossier : vois avec lui qui les dépose.' : 'Sa date limite est passée avant qu\'il prenne ton dossier : vois avec lui qui la dépose.'}</p>${P.avant.map(x => ligneEch(x, P)).join('')}
      ${m ? `<div class="ec-pied"><button type="button" class="btn" data-ec-geste="deposeesAvant" id="ec-avant-deposees">${m > 1 ? 'Les marquer déposées…' : 'La marquer déposée'}</button><span>${m > 1 ? 'Tu les avais déjà faites\u00a0? Note-le ici.' : 'Tu l\'avais déjà faite\u00a0? Note-le ici.'}</span></div>` : ''}</section>`;
  }
  // Ce qui arrive cette semaine se lit au jour près ; plus loin, par mois.
  function carteAVenir(P) {
    const G = [];
    P.aVenir.forEach(x => { const t = x.jours < 7 ? `${x.jours === 0 ? 'Aujourd\'hui, ' : x.jours === 1 ? 'Demain, ' : ''}${jour(x.limite)} ${moisDe(x.limite)}` : moisDe(x.limite), g = G.find(y => y.t === t); if (g) g.L.push(x); else G.push({ t, L: [x] }); });
    return `<section class="cm-c" id="ec-avenir"><div class="cm-tete"><h2>À venir ${info('compta.fiscal')}</h2><span>les quatre prochains mois</span></div>
      ${G.length ? G.map(g => `<h3 class="ec-mois">${h(maj(g.t))}</h3>${g.L.map(x => ligneEch(x, P)).join('')}`).join('') : `<p class="cm-sous">${P.regles.some(r => r.active !== false) ? 'Rien à déposer d\'ici là.' : 'Aucune déclaration n\'est suivie : coche celles qui te concernent.'}</p>`}</section>`;
  }
  // Un dépôt noté après la date limite ne dit pas quel jour il a eu lieu : la page dit quel jour il a été noté.
  function ditFaite(x) {
    const le = x.deposeeLe, m = x.regle === 'acompte', e = m ? '' : 'e', quoi = m ? 'payé' : x.regle === 'bilan' || x.regle === 'tcl' ? 'faite' : 'déposée';
    if (x.parCabinet) return `${quoi} par ton cabinet le ${date(le)}${x.reference ? `, réf. ${x.reference}` : ''}`;
    const paye = !x.payeeLe ? '' : `, payée le ${x.payeeLe === le ? 'même jour' : le && x.payeeLe.slice(0, 7) === le.slice(0, 7) ? nJ(x.payeeLe) : date(x.payeeLe)}`;
    return `${!le ? quoi : x.limite && le > x.limite ? `noté${e} ${quoi} le ${date(le)}` : `${quoi} le ${date(le)}`}${paye}`;
  }
  const faite = (x, retirer) => `<div class="ec-f" data-ec-faite="${h(x.cle)}"><span class="cm-rd" aria-hidden="true">${lfIc('coche', 13, 3)}</span><div class="tx"><b>${h(nomDecl(x))}</b><span>${h(ditFaite(x))}</span>${x.reste > 0.0005 ? `<button type="button" class="cm-lien ec-du" data-ec-mois="${x.periode}">${h(dinars(x.reste))} à verser</button>` : ''}${x.ecart ? `<button type="button" class="cm-lien ec-du" data-ec-tva="${x.periode}">tes pièces ont changé depuis</button>` : ''}</div>
      ${retirer && x.ids.length && !o.enLecture(x.ids[0].sociale ? 'socialFilings' : 'fiscalFilings') ? `<button type="button" class="btn btn-sm" data-ec-retirer="${h(x.cle)}" aria-label="${h(`Retirer « déposée » : ${nomDecl(x)}`)}">Retirer</button>` : ''}</div>`;
  function carteFaites(P) {
    if (!P.faites.length) return '';
    return `<section class="cm-c" id="ec-faites"><div class="cm-tete"><h2>Déjà fait</h2><button type="button" class="cm-lien" data-ec-geste="faites">Tout voir</button></div><div class="cm-liste">${P.faites.slice(0, 3).map(x => faite(x, false)).join('')}</div></section>`;
  }
  const REGLES = { tva: 'La déclaration du mois', cnss: 'La CNSS', acompte: 'L\'acompte sur l\'impôt', bilan: 'La déclaration annuelle', employeur: 'La déclaration d\'employeur', tcl: 'La taxe sur les établissements' };
  const rythme = r => (r.id === 'cnss' ? `chaque trimestre, au plus tard le ${r.day}` : r.id === 'tcl' ? 'chaque mois, avec la déclaration' : r.every === 'month' ? `chaque mois, au plus tard le ${r.day}` : r.every === 'year' ? `une fois par an, le ${Number(r.day) === 1 ? '1er' : r.day} ${MONTHS[(Number(r.month) || 1) - 1]}` : `${liste((r.months || []).map(m => MONTHS[m - 1]))}, le ${r.day}`);
  const rangees = P => Object.keys(REGLES).map(id => P.regles.find(r => r.id === id)).filter(Boolean).sort((a, b) => (a.active === false) - (b.active === false));
  function carteRegles(P) {
    return `<section class="cm-c" id="ec-regles"><div class="cm-tete"><h2>Ce qui te concerne</h2>${o.enLecture('fiscalDeadlines') ? '' : '<button type="button" class="cm-lien" data-ec-geste="regler">Changer</button>'}</div><div class="cm-liste">${rangees(P).map(r => { const on = r.active !== false; return `<div class="ec-f" data-ec-regle="${r.id}"><span class="cm-rd${on ? '' : ' non'}" aria-hidden="true">${on ? lfIc('coche', 13, 3) : '–'}</span><div class="tx"><b>${h(REGLES[r.id])}${on ? '' : ' : pas suivie'}</b><span>${h(rythme(r))}</span></div></div>`; }).join('')}</div>
      <p class="ec-note">C'est ton pense-bête : tes dates dépendent de ta forme juridique et de tes salariés, ton comptable te les confirme.</p></section>`;
  }

  // La phrase du haut : ce qui est en retard, puis ce qui presse.
  function phraseEch(P) {
    const n = P.retards.filter(x => !x.parCabinet).length, siens = P.retards.length - n, L = P.aVenir.filter(x => x.jours <= 7 && !x.enCours && !x.parCabinet), seul = L.length === 1 ? L[0] : null, dernier = L[L.length - 1];
    const pour = !L.length ? '' : L.every(x => x.limite === dernier.limite) ? `pour ${quand(dernier.limite)}` : `d'ici ${quand(dernier.limite)}`, presse = !L.length ? '' : `${seul && seul.regle === 'acompte' ? 'un acompte' : enLettres(L.length)} ${pour}`;
    if (n) return `${maj(enLettres(n))} déclaration${n > 1 ? 's' : ''} en retard${presse ? `, ${presse}` : ''}`;
    const debut = siens ? `Rien en retard de ton côté, ${enLettres(siens)} chez ton cabinet` : 'Rien en retard', x = P.aVenir.find(y => !y.parCabinet && !y.enCours) || P.aVenir[0];
    if (seul) return `${debut}. ${nomDecl(seul)} : ${quand(seul.limite)}`;
    if (presse) return `${debut}, ${presse}`;
    return x ? `${debut}. La prochaine : ${avecArticle(x)}, ${quand(x.limite)}` : debut;
  }
  // Le bouton vert : la déclaration du mois qui tombe cette semaine ; sinon le plus ancien retard ; sinon le mois fini.
  function gesteEch(P) {
    const x0 = P.aVenir.find(x => x.regle === 'tva' && !x.parCabinet && !x.enCours) || null, peut = x => (x.regle === 'tva' ? peutDeclarer() : !!x.socialId && o.peutPreparer(x.regle));
    const x = [x0 && x0.jours <= 7 ? x0 : null, ...P.retards.filter(y => !y.parCabinet), x0].find(y => y && peut(y));
    return x ? { x, dit: `Préparer ${x.regle === 'tva' ? nomMois(x.periode) : x.regle === 'cnss' ? 'la CNSS' : 'la déclaration d\'employeur'}` } : null;
  }

  let vuEch = null;
  function lireEch() {
    const cab = o.cabinetTva(), an = Number(auj().slice(0, 4));
    // Janvier déclare décembre : ses dépôts de l'an passé comptent aussi.
    const cabinet = cab ? new Map([...o.depots(an - 1), ...o.depots(an)]) : null;
    return { cab, P: C.pageDesEcheances(data(), { company: company(), today: auj(), cabinet, debut: cab ? o.debutDuMandat() : '', creditDepose: cab ? o.creditDepose() : null }) };
  }
  function dessinerEcheances(ou) {
    hote = ou;
    const { P } = (vuEch = lireEch()), foyer = document.activeElement && hote.contains(document.activeElement) ? document.activeElement : null;
    const ligne = foyer && foyer.closest('[data-ec]'), retour = !foyer ? '' : foyer.id ? `#${foyer.id}` : ligne ? `[data-ec="${ligne.dataset.ec}"] button` : foyer.dataset.ecGeste ? `[data-ec-geste="${foyer.dataset.ecGeste}"]` : '';
    hote.innerHTML = `<div class="cm" id="ec-page"><div class="col">${carteRetards(P)}${carteCabinet(P)}${carteAVenir(P)}${carteAvant(P)}</div><div class="col">${carteFaites(P)}${carteRegles(P)}</div></div>`;
    const g = gesteEch(P), t = o.tete(phraseEch(P), g ? `<button type="button" class="btn btn-primary" id="cm-geste">${h(g.dit)}</button>` : '');
    if (g) $('#cm-geste', t).onclick = () => preparerEch(g.x);
    $$('[data-ec-geste]', hote).forEach(b => { const l = b.closest('[data-ec]'), x = l && [...P.retards, ...P.aVenir, ...P.avant].find(y => y.cle === l.dataset.ec); b.onclick = () => gestesEch[b.dataset.ecGeste](x, b); });
    liens(hote);
    const r = retour && $(retour, hote);
    if (r) r.focus({ preventScroll: true });
  }
  // Ce qu'un dépôt du cabinet laisse à faire : le verser (« Le mois »), ou voir ce qui a changé (« TVA à payer »).
  const liens = (ou, avant) => { $$('[data-ec-mois], [data-ec-tva]', ou).forEach(b => { b.onclick = () => { if (avant) avant(); if (b.dataset.ecMois) o.allerMois(b.dataset.ecMois); else o.allerTva(b.dataset.ecTva); }; }); };
  // La fenêtre de recopie s'ouvre d'ici aussi, sur le mois de la ligne ; la CNSS et la déclaration d'employeur se préparent dans la Paie.
  function preparerEch(x) {
    if (x.socialId) return o.preparerSociale(x.regle, x.limite);
    const L = lire(Number(x.periode.slice(0, 4))), partPaie = o.partPaie(x.periode);
    vu = { x: { ...C.leMois(data(), company(), x.periode, { ...L.opts, paie: partPaie }), partPaie }, L, M: [] };
    fenetreDeclaration();
  }
  const gestesEch = {
    preparer: preparerEch, social: preparerEch, voir: x => o.allerMois(x.periode), faites: () => fenetreFaites(), regler: () => fenetreRegles(),
    // Au téléphone la ligne entière répond : une fenêtre dit d'abord ce qui va se noter. Ailleurs le bouton le dit, et « Annuler » le défait.
    fait: x => (window.matchMedia('(max-width: 760px)').matches ? fenetreFait(x) : noter([x])),
    deposees: () => plusieurs(notables(vuEch.P)), deposeesAvant: () => plusieurs(vuEch.P.avant.filter(peutNoter)),
    ecrire: () => { const L = vuEch.P.retards.filter(x => x.parCabinet); o.ecrireAuComptable(`Bonjour, où ${L.length > 1 ? 'en sont mes déclarations' : 'en est ma déclaration'} ${liste(L.map(x => deMois(nomMois(x.periode))))} ? ${L.length > 1 ? 'Les dates limites sont passées' : `La date limite était le ${C.fmtDate(L[0].limite)}`}.`); },
    cabinet: (x, b) => RowMenu.ouvrir(b, [{ titre: nomDecl(x) },
      ...(o.peutEcrireAuCabinet() ? [{ icon: 'message', label: 'Écrire à ton cabinet', hint: 'où en est cette déclaration', run: () => o.ecrireAuComptable(`Bonjour, où en est ma déclaration ${deMois(nomMois(x.periode))} ? ${x.jours < 0 ? 'La date limite était' : 'Elle est à déposer au plus tard'} le ${C.fmtDate(x.limite)}.`) }] : []),
      { icon: 'ouvrir', label: 'Voir le mois', hint: 'ce qu\'il fait verser, et pourquoi', run: () => o.allerMois(x.periode) },
      ...(peutNoter(x) ? [{ icon: 'oui', label: 'Je l\'ai déposée moi-même', hint: 'elle ne comptera plus en retard', run: () => noter([x]) }] : [])]),
  };

  // ---------- noter déposé, et revenir en arrière ----------
  const plusieurs = L => (L.length > 1 ? fenetreDeposees(L) : noter(L));
  function noter(L) {
    const F = L.filter(x => !x.socialId).map(x => ({ id: x.filingId, at: Date.now() })), So = L.filter(x => x.socialId).map(x => ({ id: x.socialId, filedAt: auj(), label: x.label || nomDecl(x) })), ids = new Set([...F, ...So].map(x => x.id));
    const poser = plus => { const d = data(); if (F.length) d.fiscalFilings = (d.fiscalFilings || []).filter(x => !ids.has(x.id)).concat(plus ? F : []); if (So.length) d.socialFilings = (d.socialFilings || []).filter(x => !ids.has(x.id)).concat(plus ? So : []); o.save(true); o.redessiner(); };
    if (!L.length) return;
    poser(true);
    toastUndo(L.length > 1 ? `${maj(enLettres(L.length))} déclarations notées déposées` : L[0].regle === 'acompte' ? 'Acompte noté payé' : `${nomDecl(L[0])} : notée ${L[0].regle === 'bilan' || L[0].regle === 'tcl' ? 'faite' : 'déposée'}`, () => poser(false));
  }
  function fenetreDeposees(L) {
    modal(`<h2>Ce que tu as déjà déposé</h2><p class="small muted">Garde la coche de ce qui est fait : ces déclarations quittent les retards, ici, dans « À faire » et sur l'accueil. Rien ne part aux impôts.</p>
      <div class="ec-fen" id="ec-liste">${L.map((x, i) => `<label class="ec-c"><input type="checkbox" data-ec-coche="${i}" checked><span class="tx"><b>${h(nomDecl(x))}</b><span>à déposer avant le ${h(date(x.limite))}</span></span><span class="m">${x.montant > 0.0005 ? montantCompta(x.montant) : ''}</span></label>`).join('')}</div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ok"></button></div>`, (root, close) => {
      const choisies = () => $$('[data-ec-coche]', root).filter(c => c.checked).map(c => L[Number(c.dataset.ecCoche)]), ok = $('#ok', root);
      const dire = () => { const n = choisies().length; ok.disabled = !n; ok.textContent = n > 1 ? `Marquer ces ${n} déposées` : n ? 'La marquer déposée' : 'Coche ce qui est fait'; };
      $$('[data-ec-coche]', root).forEach(c => { c.onchange = dire; });
      dire();
      ok.onclick = () => { const x = choisies(); close(); noter(x); };
    });
  }
  function fenetreFait(x) {
    modal(`<h2>${h(nomDecl(x))}</h2><p>${x.regle === 'acompte' ? 'À payer' : 'À déposer'} ${h(limiteDite(x.limite))}. ${h(maj(ditEch(x, vuEch.P)))}.</p><p class="small muted">SkanFact ne ${x.regle === 'acompte' ? 'paie' : 'dépose'} rien : tu notes ici ce que tu as fait.</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Fermer</button><button type="button" class="btn btn-primary" id="ok">${boutonEch(x).dit}</button></div>`, (root, close) => { $('#ok', root).onclick = () => { close(); noter([x]); }; });
  }
  function fenetreFaites() {
    const { P } = vuEch;
    modal(`<h2>Déjà fait</h2><p class="small muted">Une déclaration notée déposée par erreur se retire ici, même longtemps après.</p><div class="ec-fen">${P.faites.map(x => faite(x, true)).join('')}</div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Fermer</button></div>`, (root, close) => {
      liens(root, close);
      $$('[data-ec-retirer]', root).forEach(b => { b.onclick = () => { close(); retirerFaite(P.faites.find(x => x.cle === b.dataset.ecRetirer)); }; });
    });
  }
  // Une note à la fois : la part de la paie, payée avec le mois, garde la sienne (et son paiement), que la Paie sait défaire.
  function retirerFaite(x) {
    const i = x.ids.find(k => !k.sociale), d = data();
    if (!i) return o.retirerSociale(x.ids[0].id, avecArticle(x), o.redessiner);
    const garde = (d.fiscalFilings || []).filter(f => f.id === i.id);
    d.fiscalFilings = (d.fiscalFilings || []).filter(f => f.id !== i.id); o.save(true); o.redessiner();
    toastUndo(`${nomDecl(x)} : ${x.regle === 'acompte' ? 'plus noté payé' : 'plus notée déposée'}`, () => { const e = data(); e.fiscalFilings = (e.fiscalFilings || []).filter(f => f.id !== i.id).concat(garde); o.save(true); o.redessiner(); });
  }

  // ---------- ce qui te concerne ----------
  function fenetreRegles() {
    const L = rangees(vuEch.P), forme = C.formeJuridique(company());
    const AIDE = { tva: { morale: 'le 28 pour une société, le 20 si elle déclare et paie en ligne', physique: 'le 15 en nom propre' }[forme] || 'le 15 en nom propre, le 28 pour une société : dis ta forme juridique dans Réglages → Entreprise', cnss: 'les cotisations du trimestre, si tu as des salariés', acompte: 'trois fois par an, sur l\'impôt de l\'année d\'avant',
      bilan: { morale: 'le 25 mars pour une société dont l\'année finit en décembre', physique: 'avril pour un commerçant, mai pour des services, juillet pour un artisan' }[forme] || 'le 25 mars pour une société, d\'avril à juillet en nom propre', employeur: 'les salaires et les retenues de l\'année', tcl: 'sur ton chiffre d\'affaires local, avec la déclaration du mois' };
    modal(`<h2>Ce qui te concerne</h2><p class="small muted">Coche ce que tu déposes, et corrige le jour si ton comptable t'en donne un autre.</p>
      <form id="ec-form" class="ec-fen">${L.map(r => `<div class="ec-r" data-ec-regle="${r.id}"><label class="ec-c"><input type="checkbox" name="${r.id}-active"${r.active !== false ? ' checked' : ''}><span class="tx"><b>${h(REGLES[r.id])}</b><span>${h(AIDE[r.id])}</span></span></label>
        <span class="ec-q">le <input type="number" class="num" name="${r.id}-day" min="1" max="31" value="${Number(r.day) || 28}" aria-label="${h(`Jour limite : ${REGLES[r.id]}`)}">${r.every === 'year' ? `<select name="${r.id}-month" aria-label="${h(`Mois : ${REGLES[r.id]}`)}">${MONTHS.map((m, i) => `<option value="${i + 1}"${i + 1 === (Number(r.month) || 1) ? ' selected' : ''}>${h(m)}</option>`).join('')}</select>` : ''}</span></div>`).join('')}</form>
      <p class="small muted">Un jour limite qui tombe un dimanche ou un jour férié passe au lendemain, sans pénalité.</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ok">Enregistrer</button></div>`, (root, close) => {
      const f = $('#ec-form', root), champ = n => f.elements[n];
      $('#ok', root).onclick = () => {
        const change = [];
        for (const r of L) {
          const j = champ(`${r.id}-day`), n = Number(j.value), m = champ(`${r.id}-month`), plus = {};
          if (!Number.isInteger(n) || n < 1 || n > 31) return refus(j, 'Un jour entre 1 et 31.');
          if (champ(`${r.id}-active`).checked !== (r.active !== false)) plus.active = champ(`${r.id}-active`).checked;
          if (n !== (Number(r.day) || 28)) plus.day = n;
          if (m && Number(m.value) !== (Number(r.month) || 1)) plus.month = Number(m.value);
          if (Object.keys(plus).length) change.push({ id: r.id, ...plus });
        }
        close();
        if (!change.length) return;
        const d = data(), avant = Array.isArray(d.fiscalDeadlines) ? d.fiscalDeadlines : [], poser = R => { data().fiscalDeadlines = R; o.save(true); o.redessiner(); };
        poser(change.reduce((R, c) => (R.some(x => x && x.id === c.id) ? R.map(x => (x && x.id === c.id ? { ...x, ...c } : x)) : R.concat([c])), avant));
        toastUndo('Tes échéances sont à jour', () => poser(avant));
      };
    });
  }

  return { dessiner, dessinerEcheances };
};
