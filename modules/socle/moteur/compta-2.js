  // ---------------------------------------------------------------- le fichier des écritures (H3)
  //
  // Le FEC (« fichier des écritures comptables ») est la norme française de l'article A.47 A-1 du
  // LPF : dix-huit colonnes, une ligne par ligne d'écriture, séparées par une tabulation. La
  // Tunisie ne l'exige pas (À VÉRIFIER avec le comptable) ; il est pourtant la langue commune des
  // logiciels comptables — Sage, EBP, Cegid et la plupart des outils de révision l'importent tels
  // quels. C'est ce qui fait sa valeur ici : un cabinet qui tient ses dossiers ailleurs reprend nos
  // écritures sans une ligne de ressaisie, et un contrôleur qui le demande l'obtient.
  //
  // UN constructeur pour les deux applications : il prend des LIGNES (le contrat de
  // `entreesDepuisCsv`), jamais `data` — la règle de découpage de la 9.1.0. Ce que chaque
  // application sait mieux que lui (le nom d'un compte, le code d'un tiers, la date de validation)
  // lui est prêté par l'appelant.
  //
  // Ce qu'il REFUSE, parce qu'un logiciel qui l'importe le refusera aussi (la règle du TEIF, 10.15.0 :
  // un fichier qu'un tiers refusera ne s'écrit pas) : une pièce en brouillard (le FEC ne porte que
  // des écritures validées), une pièce sans numéro, une pièce déséquilibrée. Chaque refus nomme sa
  // pièce.
  const FEC_COLONNES = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib',
    'CompAuxNum', 'CompAuxLib', 'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit',
    'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise'];
  // Un champ du FEC ne contient ni tabulation ni retour à la ligne (ce sont ses séparateurs), et
  // une cellule qu'un tableur exécuterait reçoit son apostrophe (9.1.1 : le fichier peut s'ouvrir
  // dans Excel).
  const fecTexte = v => {
    const t = String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return csvDangereux(t) ? '\'' + t : t;
  };
  // AAAAMMJJ, sans séparateur. Une date illisible reste vide : le refus la nommera.
  const fecDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[1] + m[2] + m[3] : ''; };
  // La virgule décimale, aucun séparateur de milliers, et le nombre de décimales de la devise
  // (trois pour le dinar : le millime compte). Compté en unités entières — jamais `toFixed` sur un
  // flottant, qui arrondit 1,0005 vers le bas.
  function fecMontant(n, decimales) {
    const d = decimales == null ? 3 : decimales;
    const f = Math.pow(10, d);
    const u = Math.round(Math.abs(num(n)) * f + 1e-7);
    const ent = Math.floor(u / f), dec = String(u % f).padStart(d, '0');
    return (num(n) < 0 && u ? '-' : '') + ent + (d ? ',' + dec : '');
  }
  // Le nom que la norme donne au fichier : l'identifiant de l'entreprise, « FEC », la date de
  // clôture. En France, le SIREN ; ici le matricule fiscal compacté (À VÉRIFIER : aucune règle
  // tunisienne ne le fixe).
  // (issue 12, CABPORTEFEUILLE-18) Les accents se retirent avant les lettres : « Pâtisserie » donnait « PTISSERIE ».
  const fecNom = (identifiant, fin) => `${String(identifiant || '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^0-9A-Z]/g, '') || 'SKANFACT'}FEC${fecDate(fin) || '00000000'}.txt`;

  // (1.378.3, issue 9 CABDECLARER-10) Le compte auxiliaire d'une ligne de tiers. Un sous-compte
  // (411001) est son propre auxiliaire. Sur un collectif nu (411), le tiers n'a pas de numéro : le
  // fichier portait alors deux colonnes vides, et le logiciel qui le reprend perdait le client. Le
  // code se tire du NOM du tiers (411CAFEJASMIN) : il ne change pas d'un export à l'autre, et se
  // relit. Un nom sans lettre latine prend son identifiant. Deux tiers au même début de nom ne se
  // confondent pas : le second prend un chiffre. Une fabrique par fichier, pour tenir ce registre.
  // (1.390.275) `codes` : le code de chaque tiers dans l'ancien logiciel du dossier (sa fiche, repris de sa balance des
  // tiers) ; un tiers qui en a un le porte tel quel, celui de Sage, au lieu d'un code tiré de son nom.
  function fecAuxDeTiers(codes) {
    const pris = new Map();
    const connus = codes && typeof codes === 'object' ? codes : {};
    return l => {
      const compte = String((l && l.account) || '');
      const tiers = String((l && l.tiers) || '').trim();
      if (!tiers || !/^4[01]/.test(compte)) return null;
      // Le code connu d'abord : sur un plan à huit chiffres (41100000, le collectif de Sage), le compte n'est pas le tiers.
      const sien = Object.prototype.hasOwnProperty.call(connus, tiers) ? String(connus[tiers] || '') : '';
      if (sien) { pris.set(sien, tiers.toLowerCase()); return { num: sien, lib: tiers }; }
      if (compte.length > 3) return { num: compte, lib: tiers };
      const cle = tiers.toLowerCase();
      const brut = tiers.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12)
        || String(l.tiersId || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(-8) || 'TIERS';
      let code = compte + brut, n = 1;
      while (pris.has(code) && pris.get(code) !== cle) code = compte + brut + (++n);
      pris.set(code, cle);
      return { num: code, lib: tiers };
    };
  }

  function fichierFec(lignes, opts) {
    const o = opts || {};
    const nomJournal = o.nomJournal || (c => c);
    const nomCompte = o.nomCompte || (() => '');
    const aux = o.aux || (() => null);
    const validation = o.dateValidation || (p => p.date);
    const dec = o.decimales == null ? 3 : o.decimales;
    const j = journalDepuisLignes(lignes || []);
    const refus = [];
    j.pieces.forEach(p => {
      const nom = `${p.journal || '?'} ${p.piece || '(sans référence)'} du ${fmtJour(p.date)}`;
      if (p.lignes.some(l => l.statut === 'brouillard')) refus.push({ piece: nom, motif: 'encore en brouillard : le FEC ne porte que des écritures validées' });
      else if (!p.numero) refus.push({ piece: nom, motif: 'sans numéro d\'écriture' });
      else if (!p.equilibree) refus.push({ piece: nom, motif: `déséquilibrée (débit ${fmtMontant(p.debit)}, crédit ${fmtMontant(p.credit)})` });
      else if (!fecDate(p.date)) refus.push({ piece: nom, motif: 'sans date lisible' });
    });
    const nom = fecNom(o.identifiant, o.fin || (j.pieces.length ? j.pieces[j.pieces.length - 1].date : ''));
    if (refus.length || !j.pieces.length) {
      return { ok: false, refus, nom, pieces: j.pieces.length, lignes: 0, debit: j.debit, credit: j.credit,
        vide: !j.pieces.length };
    }
    // L'ordre de la norme est celui des numéros : c'est l'ordre dans lequel les écritures ont été
    // validées, et un contrôle le vérifie (aucun trou, aucun retour en arrière).
    const pieces = j.pieces.slice().sort((a, b) => a.numero - b.numero || a.date.localeCompare(b.date));
    const rangs = [FEC_COLONNES.join('\t')];
    pieces.forEach(p => {
      const valide = fecDate(validation(p)) || fecDate(p.date);
      p.lignes.forEach(l => {
        const a = aux(l) || null;
        rangs.push([
          fecTexte(p.journal), fecTexte(nomJournal(p.journal)), String(p.numero), fecDate(p.date),
          fecTexte(l.account), fecTexte(nomCompte(l.account, l)),
          fecTexte(a ? a.num : ''), fecTexte(a ? a.lib : ''),
          fecTexte(p.piece || String(p.numero)), fecDate(l.pieceDate || p.date),
          fecTexte(l.label || l.libellePiece || p.piece), fecMontant(l.debit, dec), fecMontant(l.credit, dec),
          fecTexte(l.lettre), l.lettre && l.dateLettre ? fecDate(l.dateLettre) : '', valide,
          '', ''
        ].join('\t'));
      });
    });
    return {
      ok: true, refus: [], nom, texte: rangs.join('\r\n') + '\r\n',
      pieces: pieces.length, lignes: rangs.length - 1, debit: j.debit, credit: j.credit,
      du: pieces.reduce((m, p) => (!m || p.date < m ? p.date : m), ''),
      au: pieces.reduce((m, p) => (p.date > m ? p.date : m), '')
    };
  }
  // (1.390.276, l'essai du comptable qui garde Sage, n° 6) Un tableau du livre (balance, grand livre, livre-journal) en
  // classeur Excel (.xlsx) : ce qu'un cabinet ouvre et retravaille sans convertir un CSV. Les MONTANTS sont des nombres
  // (au format 0,000 du dinar), pas du texte ; les lignes de tête disent le dossier, la période et le filtre de l'écran
  // (un fichier sorti d'un écran filtré qui ne le dit pas passe pour le tout) ; la ligne de total, en gras, ferme la
  // feuille. Rend les fichiers XML du classeur ; l'appelant les range dans un ZIP (le format d'un .xlsx).
  function classeurDeTableau(o) {
    const x = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const lettre = i => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
    const cols = o.cols || [], montants = o.montants || [];
    const cellule = (v, i, r, gras) => {
      const ref = lettre(i) + r;
      if (v === '' || v == null) return '';
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${gras ? 3 : 2}"><v>${round3(v)}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${gras ? ' s="1"' : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    };
    const rangees = [];
    (o.titres || []).filter(Boolean).forEach((t, k) => rangees.push({ cases: [t], gras: k === 0 }));
    if (rangees.length) rangees.push({ cases: [] });
    rangees.push({ cases: cols.map(c => c[1]), gras: true });
    const valeur = (r, k) => {
      const v = r[k];
      if (montants.includes(k)) { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) || Math.abs(n) < 0.0005 ? '' : round3(n); }
      return v == null ? '' : String(v);
    };
    (o.rows || []).forEach(r => rangees.push({ cases: cols.map(([k]) => valeur(r, k)) }));
    if (o.total) rangees.push({ cases: cols.map(([k]) => valeur(o.total, k)), gras: true });
    const lignesXml = rangees.map((r, i) => `<row r="${i + 1}">${r.cases.map((v, j) => cellule(v, j, i + 1, r.gras)).join('')}</row>`).join('');
    const largeurs = cols.map(([k], i) => `<col min="${i + 1}" max="${i + 1}" width="${montants.includes(k) ? 16 : k === 'label' || k === 'intitule' || k === 'tiers' ? 46 : 12}" customWidth="1"/>`).join('');
    const tete = (o.titres || []).filter(Boolean).length + ((o.titres || []).filter(Boolean).length ? 1 : 0) + 1;
    const nomFeuille = x(String(o.feuille || 'Feuille').replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Feuille');
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    return [
      { chemin: '[Content_Types].xml', octets: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { chemin: '_rels/.rels', octets: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { chemin: 'xl/workbook.xml', octets: `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nomFeuille}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
      { chemin: 'xl/_rels/workbook.xml.rels', octets: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { chemin: 'xl/styles.xml', octets: `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>` },
      { chemin: 'xl/worksheets/sheet1.xml', octets: `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${tete}" topLeftCell="A${tete + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${largeurs ? `<cols>${largeurs}</cols>` : ''}<sheetData>${lignesXml}</sheetData></worksheet>` }
    ];
  }
  return {
    round3, fmtMontant, fmtJour, jourDeLInstant, nomDeFichier, fmtMois, deMois, deDevant, deNom, queNom, phraseEntreSocietes, cleDePiece, csvDangereux, nombreDepuisCsv, nombreStrict, dateDepuisCsv,
    ecritureValide, entreesDepuisCsv,
    entriesBalance, entriesByAccount,
    balanceDepuisLignes, grandLivreDepuisLignes, balanceAuxiliaireDepuisLignes, collectifsDeTiers, COMPTES_TIERS, COMPTE_FRAIS_ACHAT, tiersParNomUnique,
    journalDepuisLignes, centralisateurDepuisLignes,
    lettrageDepuisLignes,
    // Le livre (9.2.0)
    LIVRE_FORMAT, SOURCES_ECRITURE, JOURNAUX_PAR_DEFAUT,
    PLAN_COMPTABLE, libelleDuPlan,
    natureDeCompte, livreVide, exerciceDeReprise, assurerCompte,
    ajouterEcriture, validerEcriture, contrepasser,
    lettrer, lignesDuTiers, delettrer, prochaineLettre, lignesDuLivre,
    balanceDepuisCsv, ouvertureDepuisBalance, repriseDepuisBalance, detailParTiers, planDepuisRangees, poserPlanCabinet, cumulAvantMission, rolesDepuisPlan, ROLES_DU_DOSSIER, compteDuDossier, lecteurDuRole, comptesFaceAFace, ecritureDeReclassement, estAuPlan, nommerSousCompte, comptesDeLEcriture,
    // La saisie (9.3.0)
    premierDuMoisSuivant, ajouterMoisIso, sansAccents, soldeDeLignes, comptesQuiCorrespondent, comptesProposables, MOTS_COURANTS, motsCourantsDe,
    modifierEcriture, supprimerEcriture, analyserImportEcritures, lireFichierTexte, texteDeClasseur, rangeesDeTexte, rangeesBrutes, separateurCsv, validerLot, extourner, chercherEcritures, ceQuePorte,
    guideValide, ecritureDepuisGuide, occurrencesAGenerer,
    // La banque (9.5.0)
    RELEVE_JOURS, AGING_BUCKETS,
    colonnesReleve, releveDepuisCsv, releveValide, releveDejaImporte, ajouterReleve, supprimerReleve,
    lignesBancaires, lignesARapprocher, candidatsDeLigne, remiseDeLigne, facesDuRapprochement, piecesOuvertes, dettesDuLivre, dettesDeLigne, ecritureDeDette, retenueDeReglement, reglementPartiel, reponsesDeLigne, refDans, ecritureDeReglement, rapprocherAuto, suspens,
    compteDuLibelle, regleAdmet, motifDeLibelle, ecritureProposee, lettrageAuto,
    echeancierDepuisLignes, balanceAgeeDepuisLignes,
    // La déclaration mensuelle (9.6.0)
    COMPTES_FISCAUX, compteAuPlan, CASES_A_VERIFIER, mouvementCompte, declarationMensuelle, controlesDeclaration,
    ecritureDeclaration, MOTIF_RIEN_A_ECRIRE, ecritureComplementDeclaration, ecartDeclaration, phraseEcartDeclaration, etatEnFinDExercice, premierMoisOuvert, moisQuiDeclarera, phraseOuSeDeclare, phraseDejaDeclaree, CASES_NEANT, LIBELLES_CASES_DECL, formulaireMensuel, formulaireUneFoisValide, lignesSansEcriture, comptesHorsDeclaration, ROLES_DE_LA_DECLARATION, refusComptesDeclaration, refusCompteDejaTenu, rangementDuCredit, creditsRepris, lignesEnAttente, compteAEcrire, RUBRIQUES_FORMULAIRE,
    poserDeclaration, pointerDeclaration, etatDuMois,
    // Les immobilisations et l'inventaire (9.7.0)
    IMMO_METHODES, COMPTES_IMMO, IMMO_A_VERIFIER,
    bienVersActif, planDegressif, planDuBien, cumulDuBien, vncDuBien,
    resultatCession, repriseSubvention, immoValide,
    ajouterImmobilisation, modifierImmobilisation, supprimerImmobilisation,
    etatImmobilisations, aReclamerImmobilisations, immobilisationsACreer, biensDuClient, bienDuClientPourLaLigne, ficheARattacher, ficheDuClient, ecrituresImmobilisations, entreesManquantes,
    inventaireValide, lignesInventaireDepuisTexte, totalInventaire, poserInventaire, variationDeStock, ecritureFacturesNonParvenues, ecritureProvisionCreance, ecritureProvisionGaranties,
    // La clôture d'exercice (9.8.0)
    GUIDES_INVENTAIRE, controlesCloture, piecesDeCase, soldesDepuisOuverture, soldesRepris,
    rouvrirExercice, anouveauxDe, ecritureAnouveaux, extournesDe,
    biensAReprendre, salariesAReprendre, reporterBiens, reporterSalaries, ouvrirExerciceSuivant,
    anEnVigueur, livreSuivantVide, ecartAnouveaux, lignesComplementAnouveaux, poserComplementAnouveaux, etatExerciceSuivant, dateDuMiroir,
    etatsDepuisLignes, groupesDesEtats, sigDepuisLignes, clotureValide,
    // Le fichier des écritures (H3)
    FEC_COLONNES, fichierFec, fecAuxDeTiers, fecMontant, fecNom, classeurDeTableau,
    // La liasse et l'annuel (10.0.0)
    LIASSE_ETATS, MODELE_LIASSE, RETRAITEMENTS,
    modeleLiasse, migrerModeleLiasse, rubriqueDuCompte, liasseDepuisLignes,
    retraitementValide, resultatFiscal, employeurAnnuel,
    // (plateforme) 1.73.0 — les salaires de l'année par salarié, et leurs écarts avec le livre.
    salairesDeLAnnee, COLONNES_SALAIRES_ANNEE, ecartsEmployeur,
    // La révision et les questions (9.10.0)
    CYCLES_REVISION, cyclesEcrits, cyclesEnVigueur, QUESTION_ATTENDUS,
    cycleDuCompte, libelleCycle, nomDuCompte,
    revisionVide, revisionDe, assurerRevision, feuilleMaitresse, dossierDeRevision,
    signerCompte, ajouterNoteRevue, leverNoteRevue,
    poserQuestionnaire, repondreQuestionnaire, controlesRevision, arreterRevision,
    questionValide, ajouterQuestion, modifierQuestion, supprimerQuestion, fermerQuestion,
    questionsAEnvoyer, questionsOuvertes,
    questionsDeLaPiece, repondreQuestion, questionsEnRetard,
    // Le cabinet à plusieurs (9.9.0)
    // La paie (10.3.0)
    CONTRACT_TYPES, contractLabel, REGIME_TAUX, regimeDuContrat, normaliserRegimes, libelleRegime, DEFAULT_PAYROLL, baremesPaie,
    irppAnnual, computePayslip, employerChargesOf, baremesNonRelus,
    COMPTES_PAIE, MOIS_PAIE, moisPaie, TRIMESTRES_PAIE,
    salarieValide, normaliserSalarie, ajouterSalarie,
    bulletinsDuMois, bulletinValide, saisiePaieValide, ajouterBulletin, supprimerBulletin, masseSalariale, virementsRevenus,
    // (plateforme) 1.64.0
    baremesDuBulletin,
    // (plateforme) 1.68.0
    primesDuMois,
    // (plateforme) 1.69.0 — le pointage, et ce qu'il compte.
    LEAVE_KINDS, leaveIsPaid,
    // (plateforme) 1.70.0 — les congés.
    leaveKindLabel, workingDays, leaveDaysInMonth, leavesOf, leaveBalance, congeRetenu,
    CODES_POINTAGE, CODES_REPOS, libellePointage, pointageEnregistre, pointageDuMois, poserPointage, poserHeuresSup, heuresSupDuJour, poserHeuresSupDuJour, poserRetard, equipeDe, joursReposDe, ferieDu, lireBadges, importerBadges, journeeBadges, anomaliesPointage, poserSortie, majorationsHs, heuresSupDuMois, retardsDuMois, heuresDeNuitDuMois, reprisePointage, pointageSurBulletin,
    // Ce que les modules posent eux-mêmes (compta-1.js, `ajoutsDesModules`).
    ...ajoutsDesModules,
    saisieDuMois, brutDuMois, employeAuMois, regulsDuMois, saisiesOf, saisiesDuMois,
    // (plateforme) 1.256.0 — net → brut, l'ancienneté, les variables du mois, l'indemnité de licenciement.
    brutPourNet, anneesAnciennete, trancheAnciennete, primeAncienneteDuMois, variablesDuMois, indemniteLicenciement,
    // (plateforme) 1.71.0 — les avances.
    advancesOf, advanceBalance, echeancesDuMois, avancesDeLAnnee,
    // (plateforme) 1.72.0 — les documents du personnel.
    HR_DOCS, hrDocLabel, CIVILITES, indemniteConges, lignesDuSolde,
    cnssDuTrimestre, controlesPaie,
    fichierCnss, fichierCnssDuLivre, lireMatriculeCnss, identiteCnss, motifIdentiteCnss, FORMAT_CNSS,
    // La pièce équilibrée et l'amortissement (9.6.1)
    ajouterJoursIso, entrySet,
    DEFAULT_ASSET_CLASSES, assetClassLabel, assetClassYears, compteDeFamille, dureeLue, anneesDuTaux, tauxParAn, motTropVite, days360,
    assetSchedule, assetCumulated, assetYear, assetNBV, disposalResult, cappedCumulated
  };
});
