  // ---------- Paie (5.0.0) : ce que l'arrivée en montre ----------
  // (plateforme, 17 § 3.2, lot P1b) La boîte du Personnel : rien de ce qui suit ne se voit plus du reste de la page. Le
  // Personnel voit encore ce qui est commun (le socle) ; il ne parle aux autres que par les registres du socle : ses
  // pages, ses lignes de « À faire », de la palette et de « Créer », et les points qu'il remplit.
  // (1.390.391, L23 ; docs/leger.md) Son écran (paie.js, la plus grosse part d'app.js) ne part plus avec la première ouverture :
  // il se charge à la première page de la paie, ou au premier geste qui en a besoin. Ici, ce que l'accueil, la palette, la
  // Trésorerie et la Comptabilité lisent sans l'attendre.
  (function () {
  const lastMonth = C.addMonths(C.today().slice(0, 7) + '-01', -1, 1);
  // `tab` vide : la page choisit où s'ouvrir la première fois (`ongletDArrivee`, paie.js).
  const paieState = { tab: '', year: lastMonth.slice(0, 4), month: String(Number(lastMonth.slice(5, 7))),
    quarter: String(Math.ceil(Number(lastMonth.slice(5, 7)) / 3)), salaries: { page: 1 }, compteurs: { page: 1 }, absences: { page: 1 },
    // (1.249.0) Toute liste qu'on nomme se pagine (recette du 02/11) : les bulletins du mois, les avances, le registre.
    bul: { page: 1 }, av: { page: 1 }, reg: { page: 1 }, regDocs: { page: 1 } };
  // PAIE_TABS garde TOUS les onglets : la recherche (Ctrl K) les propose tous, sous-vues comprises (les vues : paie.js).
  const PAIE_TABS = [['pt-jour', 'Aujourd\'hui'], ['pt-semaine', 'La semaine : les horaires de chacun'], ['bulletins', 'Le mois : les bulletins'], ['salaries', 'L\'équipe'], ['pointage', 'Le mois : le pointage'], ['payer', 'Le mois : payer les salaires'],
    ['declarations', 'Le mois : les déclarations'], ['conges', 'Congés et absences'], ['annee', 'L\'année'], ['avances', 'Avances et prêts'], ['registre', 'Registre du personnel'], ['baremes', 'Réglages de la paie'],
    ['pt-salarie', 'Pointage par salarié'], ['pt-horaires', 'Les horaires']];
  // Les icônes que la paie ajoute à celles du socle, et que d'autres pages montrent aussi.
  Object.assign(LF_IC, { echeance: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' });
  // (1.255.0) « Modifier sa sortie… » et « Modifier le bulletin » appelaient une icône qui n'existait pas (bouton sans dessin).
  // (1.259.0) La vue grille du pointage, et une vraie croix pour « Absent » (`croix` est le plus de « Créer »).
  Object.assign(LF_IC, { grille: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', absent: '<path d="M6 6l12 12M18 6 6 18"/>' });
  // (1.267.0) Un billet, pour les espèces et les avances (« argent » n'était pas dans les icônes : le bouton restait sans dessin).
  Object.assign(LF_IC, { argent: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>' });
  Object.assign(LF_IC, { modifier: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>' });

  // (1.334.1, L10 ; docs/leger.md) La maquette de la paie (`plateforme/paie-maquette.css`, toute sous `.pm`) et (L23) son écran
  // (paie.js) ne partent pas avec la première ouverture : les deux pages du Personnel les attendent (« Un instant… », puis la
  // page), une fois. Sans réseau et jamais chargés, la page le dit et se redessine seule au retour du réseau ; chargés, le
  // service des écrans les garde pour le hors-ligne. Une fenêtre demandée d'ailleurs (la palette, la Trésorerie) les attend aussi.
  const MAQUETTE_PAIE = '../plateforme/paie-maquette.css';
  const SANS_RESEAU_PAIE = 'La paie n\'est pas encore sur ce poste, et le réseau manque : elle s\'ouvre dès qu\'il revient.';
  let ecranPaie = null;
  const chargerPaie = () => Promise.all([window.SkanPaie ? true : chargerScript('paie.js'), chargerFeuille(MAQUETTE_PAIE, '../plateforme/paie.css')]).then(([script, feuille]) => {
    if (script && window.SkanPaie && !ecranPaie) ecranPaie = window.SkanPaie({
      $, $$, accountFieldHtml, accountForm, allerParametres, apercuDocument, avertValideHtml, bindBack, bindCombo, bindPager, bindRowMenus, bridge, C,
      chiffreLisible, clearGuard, closedBlock, combo, company, compteSuitLeMode, confirmDialog, dansUnLot, dateDansLaPeriodeValidee,
      dateFieldHtml, deepCopy, demoBlock, depotDuCabinet, direAuComptableApres, ecrireAuComptable, emailComptablePret, enLecture, enTete,
      etatVide, field, forget, formValues, frChiffre, h, ICONE_CHEVRON, importerTableau, info, infoDialog, joursDitCourt,
      justificatifsJoints, lbl, leaveOk, lfIc, licenceBlock, lireChiffre, lireMontant, majAvertValide, manqueDit, modal, montantU,
      navigate, nombreFr, ouvrirJustificatif, pagerBar, paginate, paieConfieeAuCabinet, paieState, panneauJustificatifs, pct,
      periodeValideeLue, peutEcrireAuCabinet, phraseAnnulationValidee, phrasePeriodeValidee, pl, plainError, poserApercu, poserDateField, poserGuideMoi,
      premierJourOuvert, refus, refusLecture, render, reportDirty, retirerJustificatif, routeOf, rowMenuCell, sansCabinetRelie, save,
      setGuard, sPl, toast, toastUndo, tvaChezCabinet, chargerScript, chargerFeuille, pasCharge,
      donnees: () => data, valide: () => valideCabinet });
    return !!(ecranPaie && feuille);
  });
  // Une fusion a remplacé les données : une fenêtre de la paie ouverte à ce moment écrit dans les nouvelles.
  Socle.ecouter('donnees-remplacees', () => { if (ecranPaie) ecranPaie.relire(); });
  const avecPaie = geste => chargerPaie().then(ok => (ok ? geste(ecranPaie) : direPasCharge(SANS_RESEAU_PAIE)));
  const pagePersonnel = (titre, dessiner) => parts => attendreAvant(() => !!ecranPaie && feuillePrete(MAQUETTE_PAIE), chargerPaie, titre, SANS_RESEAU_PAIE,
    p => dessiner(ecranPaie, p))(parts);

  // (plateforme, 17 § 3.3, lot P1b) Ce que le Personnel pose chez le socle, chaque entrée à son rang d'aujourd'hui (sa
  // place dans la liste que le socle écrivait en dur), et les points qu'il remplit. Sa porte reste vide : aucun autre
  // module ne lit le Personnel à l'écran.
  // Ses deux pages (rangs 38 et 39 de `PAGE_LABELS`) ; la Paie donne ses onglets à la palette (au rang 1 de ses pages à onglets).
  Socle.poser('pages', 'personnel', { rang: 38, route: 'paie', libelle: 'Paie', ouvrir: pagePersonnel('Paie', E => E.pagePaie()), onglets: { rang: 1, liste: PAIE_TABS, ouvrir: v => { paieState.tab = v; } } });
  Socle.poser('pages', 'personnel', { rang: 39, route: 'salarie', ouvrir: pagePersonnel('Un salarié', (E, parts) => E.ficheDuSalarie(parts)) });
  // Ses lignes de « À faire » (leurs rangs dans `TODO_ACTIONS`).
  // E-04 : la ligne mène au MOIS du premier bulletin impossible, pas à la liste du mois courant —
  // un bulletin qu'on doit chercher mois par mois ne se corrige pas.
  Socle.poser('a-faire', 'personnel', { rang: 1, id: 'bulletins-impossibles', label: 'Voir le bulletin', run: vers('#/paie', () => {
    const b = C.bulletinsImpossibles(data)[0];
    paieState.tab = 'bulletins';
    if (b) { paieState.year = String(b.year); paieState.month = String(Number(b.month)); paieState.moisTouche = true; }
  }) });
  // (plateforme) 1.232.0 — la paie qui attend : le mois du premier bulletin concerné, ou les congés.
  Socle.poser('a-faire', 'personnel', { rang: 2, id: 'paie-correction', label: 'Voir la correction', run: vers('#/paie', () => { const t = (C.todoList(data, company(), C.today()).find(x => x.id === 'paie-correction') || {}).mois; paieState.tab = 'bulletins'; if (t) { paieState.year = t.slice(0, 4); paieState.month = String(Number(t.slice(5, 7))); paieState.moisTouche = true; } }) });
  Socle.poser('a-faire', 'personnel', { rang: 3, id: 'paie-bon-a-payer', label: 'Approuver', run: vers('#/paie', () => { const t = (C.todoList(data, company(), C.today()).find(x => x.id === 'paie-bon-a-payer') || {}).mois; paieState.tab = 'bulletins'; if (t) { paieState.year = t.slice(0, 4); paieState.month = String(Number(t.slice(5, 7))); paieState.moisTouche = true; } }) });
  Socle.poser('a-faire', 'personnel', { rang: 4, id: 'conges-demandes', label: 'Répondre', run: vers('#/paie', () => { paieState.tab = 'pt-jour'; }) });
  // Le lien ouvre la déclaration qu'il ANNONCE : la plus ancienne CNSS à déposer, son année et son
  // trimestre (10.14.1) — pas le trimestre en cours, éteint, qu'on trouvait à la place.
  Socle.poser('a-faire', 'personnel', { rang: 32, id: 'declarations-sociales', label: 'Voir les déclarations', run: vers('#/paie', () => {
    paieState.tab = 'declarations';
    const dues = C.socialDue(data), d = dues.find(x => x.kind === 'cnss') || dues[0];
    if (d) { paieState.year = String(d.year); paieState.moisTouche = true; paieState.decl = d.kind === 'cnss' ? 'cnss' : 'annee'; if (d.quarter) paieState.quarter = String(d.quarter); }
  }) });
  // « Voir les bulletins », et le même bouton dans les contrôles avant clôture (`controle`, qui reçoit le contrôle) :
  // le PREMIER mois qui manque (10.14.1) ; « 44 bulletins de paie à établir » sur trois ans menait au
  // mois en cours, et laissait chercher, année par année, où l'oubli commençait.
  Socle.poser('a-faire', 'personnel', { rang: 33, id: 'bulletins', label: 'Voir les bulletins', run: vers('#/paie', () => { paieState.tab = 'bulletins'; }), controle: c => vers('#/paie', () => {
    paieState.tab = 'bulletins';
    if (c && /^\d{4}-\d{2}$/.test(c.mois || '')) { paieState.year = c.mois.slice(0, 4); paieState.month = String(Number(c.mois.slice(5, 7))); paieState.moisTouche = true; }
  })() });
  // Le pointage dans « Créer » (rang 9 de sa table).
  Socle.poser('creer', 'personnel', { rang: 9, cle: 'pointage', vue: 'paie', libelle: 'Pointage', sous: 'Les heures du jour', lettre: 'H', faire: vers('#/paie', () => { paieState.tab = 'pt-jour'; delete paieState.ptJourIso; }) });
  // Ses gestes dans la palette (rangs 15 et 41 à 47). (plateforme) 1.232.0 — les gestes de la paie (docs/revue-paie.md,
  // P2) : chacun ouvre « Le mois » et lance le sien ; ces quatre-là ne s'y trouvent qu'avec au moins un salarié.
  Socle.poser('palette', 'personnel', { rang: 15, libelle: 'Nouveau salarié', faire: () => avecPaie(E => E.employeeForm(null, () => render())) });
  const avecSalaries = () => !!data.employees.length;
  Socle.poser('palette', 'personnel', { rang: 41, libelle: 'Payer les salaires du mois', visible: avecSalaries, faire: vers('#/paie', () => { paieState.tab = 'payer'; paieState.geste = 'payer'; }) });
  Socle.poser('palette', 'personnel', { rang: 42, libelle: 'Établir les bulletins du mois', visible: avecSalaries, faire: vers('#/paie', () => { paieState.tab = 'bulletins'; paieState.geste = 'etablir'; }) });
  Socle.poser('palette', 'personnel', { rang: 43, libelle: 'Remettre les bulletins du mois', visible: avecSalaries, faire: vers('#/paie', () => { paieState.tab = 'payer'; paieState.geste = 'remettre'; }) });
  Socle.poser('palette', 'personnel', { rang: 44, libelle: 'Approuver les bulletins du mois', visible: avecSalaries, faire: vers('#/paie', () => { paieState.tab = 'bulletins'; paieState.geste = 'approuver'; }) });
  Socle.poser('palette', 'personnel', { rang: 45, libelle: 'Nouveau salarié', faire: () => avecPaie(E => E.employeeForm(null, () => { paieState.tab = 'salaries'; navigate('#/paie'); })) });
  Socle.poser('palette', 'personnel', { rang: 46, libelle: 'Importer mes salariés depuis un tableur', faire: () => importerTableau('salaries', () => { paieState.tab = 'salaries'; navigate('#/paie'); }) });
  Socle.poser('palette', 'personnel', { rang: 47, libelle: 'Combien coûte une embauche ?', faire: () => avecPaie(E => E.simulationEmbauche()) });
  // Le point « sorties prévues » de la Trésorerie : les salaires et les avances de ses échéances, et comment ouvrir
  // chacun (le bulletin, l'avance, la paie pour un salaire seulement prévu). Leurs montants viennent encore du moteur.
  Socle.remplir('sorties-prevues', 'personnel', () => [
    { sorte: 'salaire', ouvre: e => e.kind === 'salaire' || e.source === 'paie', ouvrir: (e, apres) => avecPaie(E => { const sl = (data.payslips || []).find(x => x.id === e.id); if (sl) E.payslipForm(sl, (data.employees || []).find(x => x.id === sl.employeeId), sl.year, sl.month, apres); }) },
    { sorte: 'salaire-prevu', ouvre: e => e.kind === 'salaire-prevu', ouvrir: () => navigate('#/paie') },
    { sorte: 'avance', ouvre: e => e.source === 'avance', ouvrir: (e, apres) => avecPaie(E => { const a = (data.advances || []).find(x => x.id === e.id); if (a) E.advanceForm(a, a.employeeId, apres); }) }
  ]);
  // Le point « déclarations sociales » du calendrier fiscal : la CNSS et la déclaration d'employeur se préparent sur
  // l'onglet Déclarations de la paie, et leur mention « déposée » se retire par la même question (16 § 10.1-6).
  const versDeclarations = () => { paieState.tab = 'declarations'; navigate('#/paie'); };
  // (1.390.462) « Préparer » la CNSS due le 15/10 ouvre le 3e trimestre, pas celui en cours.
  const versTrimestre = echeance => {
    const s = echeance ? C.echeanceSociale('cnss', echeance) : null, m = s && /^cnss-(\d{4})-T([1-4])$/.exec(s.id);
    if (m) { paieState.year = m[1]; paieState.quarter = m[2]; paieState.moisTouche = true; }
    paieState.decl = 'cnss'; paieState.voirDecl = true; versDeclarations();
  };
  const retirerDeclaration = (id, label, apres) => avecPaie(E => E.retirerDeclarationSociale(id, label, apres));
  // (1.390.349, essai comptable T42) « Préparer » la déclaration annuelle due le 30/04/2029 ouvre l'état de 2028, pas l'année en cours.
  const versAnnuelle = echeance => {
    if (/^\d{4}/.test(echeance || '')) { paieState.year = String(Number(echeance.slice(0, 4)) - 1); paieState.moisTouche = true; }
    paieState.decl = 'annee'; paieState.voirDecl = true; versDeclarations();
  };
  // (1.355.9) La déclaration MENSUELLE porte la TVA et la part paie : l'onglet TVA de la Comptabilité dit ce que la paie y
  // ajoute (`partDuMois`, null sans bulletin ce mois-là) et ouvre CE mois dans les déclarations de la paie (`ouvrirMois`) —
  // il ouvrait la Paie sur « Aujourd'hui ». C'est le module qui lit ses bulletins : le socle ne les nomme pas.
  const partDuMois = ym => {
    const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    if (!C.payslipsOf(data, y, m).length) return null;
    const dE = C.declarationMensuelleSalaires(data, y, m), f = (data.socialFilings || []).find(x => x.id === `dm-${ym}`);
    const { irpp, tfp } = C.montantSocial(data, `dm-${ym}`).parts;
    return { montant: f && f.paidDate ? Number(f.amount) || 0 : dE.total, payeeLe: f && f.paidDate ? f.paidDate : '', limite: dE.dueDate, lignes: dE.lignes, bulletins: dE.salaries, irpp, taxes: tfp };
  };
  // (1.390.460) Payée avec la TVA du mois, d'un seul paiement : la même mention que « Déposée et payée » de la Paie. Rend le geste qui la retire.
  const noterPaiement = (ym, v) => {
    const id = `dm-${ym}`, m = C.montantSocial(data, id), mois = C.monthLabel(`${ym}-01`), avant = (data.socialFilings || []).filter(x => x.id === id);
    if (!m || !(m.montant > 0)) return null;
    data.socialFilings = (data.socialFilings || []).filter(x => x.id !== id).concat([{ id, filedAt: C.today(), label: `les retenues et taxes sur les salaires ${C.deLibelle(mois)}`,
      amount: m.montant, parts: m.parts, paidDate: v.paidDate, accountId: v.accountId, method: v.method, reference: v.reference }]);
    // Déposée d'abord, payée ensuite : la défaire rend la mention d'avant.
    return () => { data.socialFilings = (data.socialFilings || []).filter(x => x.id !== id).concat(avant); };
  };
  const ouvrirMois = ym => vers('#/paie', () => {
    paieState.tab = 'declarations'; paieState.year = ym.slice(0, 4); paieState.month = String(Number(ym.slice(5, 7)));
    paieState.moisTouche = true; paieState.quarter = ''; paieState.decl = 'mois'; paieState.voirDecl = true;
  })();
  Socle.remplir('declarations-sociales', 'personnel', () => [
    { id: 'cnss', preparer: versTrimestre, retirer: retirerDeclaration },
    { id: 'employeur', preparer: versAnnuelle, retirer: retirerDeclaration },
    { id: 'mensuelle', partDuMois, ouvrirMois, noterPaiement }
  ]);
  })(); // la boîte du Personnel se ferme ici
