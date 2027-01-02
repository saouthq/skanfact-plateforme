  // ---------- la paie (10.3.0, déménagée de core.js) ----------
  // Le moteur de paie prend un SALARIÉ et une SAISIE, jamais `data` : il était du mauvais côté
  // depuis la 5.0.0 (règle de découpage de la 9.1.0, relue dans les deux sens en 9.6.1). Le Cabinet
  // en a besoin pour tenir la paie des dossiers qui ne sont PAS sur SkanFact — un cabinet a soixante
  // clients dont deux utilisent SkanFact — et il ne charge pas core.js. La seule alternative était
  // la recopie ; core.js le réexporte à l'identique, et un test compare les OBJETS, jamais leurs
  // résultats (9.6.1).
  //
  // Les trois principes de la 5.0.0 ne bougent pas : aucun taux n'est écrit en dur dans un calcul,
  // les valeurs livrées sont INDICATIVES (« À VÉRIFIER avec le comptable »), et un bulletin garde
  // une COPIE de ce qui a servi à le calculer.

  // H4 (10.15.0) — le contrat SAISONNIER et le CIVP, qui a pris la suite du SIVP. La clé `sivp` reste :
  // des salariés la portent, et un contrat en cours garde le nom sous lequel il a été signé.
  const CONTRACT_TYPES = [
    ['cdi', 'CDI — contrat à durée indéterminée'],
    ['cdd', 'CDD — contrat à durée déterminée'],
    ['saisonnier', 'Saisonnier — contrat pour une saison ou une campagne'],
    ['civp', 'CIVP — contrat d\'initiation à la vie professionnelle'],
    ['sivp', 'SIVP (ancien dispositif) — stage d\'initiation à la vie professionnelle'],
    ['karama', 'Contrat Karama'],
    ['stage', 'Stage'],
    ['autre', 'Autre']
  ];
  const contractLabel = k => (CONTRACT_TYPES.find(x => x[0] === k) || [, k])[1];
  // (1.390.97, revue indépendante CALCP-6) Les motifs d'une sortie, partagés : le Cabinet ne connaissait que le jour, et le
  // même départ donnait un solde avec l'indemnité de licenciement dans l'entreprise, sans elle au Cabinet.
  const MOTIFS_SORTIE = [['demission', 'Démission'], ['fin-cdd', 'Fin de CDD'], ['licenciement', 'Licenciement'], ['commun', 'Rupture d\'un commun accord'],
    ['essai', 'Fin de la période d\'essai'], ['retraite', 'Départ à la retraite'], ['autre', 'Autre motif']];

  // Le RÉGIME d'un type de contrat (H4, 10.15.0) : les taux qui s'écartent du barème général pour ce
  // contrat, et l'exonération d'impôt. Un CIVP, un contrat Karama peuvent être exonérés de charges —
  // la règle dépend du dispositif, de l'année et parfois de l'entreprise, donc AUCUNE n'est écrite ici :
  // la table part VIDE (la valeur par défaut d'une règle qu'on ne connaît pas est celle qui ne fait
  // rien, 9.1.1), le comptable la règle une fois, et chaque bulletin de ce contrat la suit. Une case
  // vide veut dire « comme le barème général », jamais zéro. À VÉRIFIER avec le comptable.
  const REGIME_TAUX = [
    ['cnssEmployee', 'CNSS salarié'], ['cnssEmployer', 'CNSS employeur'], ['accidentRate', 'Accident'],
    ['tfpRate', 'TFP'], ['foprolosRate', 'FOPROLOS'], ['solidarity', 'Solidarité']
  ];
  const contratRegle = k => CONTRACT_TYPES.some(c => c[0] === k) && k !== 'cdi';
  function regimeDuContrat(baremes, contrat) {
    const r = (((baremes || {}).regimesContrat) || {})[contrat];
    const out = {};
    if (!r || typeof r !== 'object' || !contratRegle(contrat)) return out;
    REGIME_TAUX.forEach(([k]) => {
      const v = r[k];
      if (v === '' || v == null) return;
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0 && n <= 100) out[k] = n;
    });
    if (r.sansIrpp === true) out.sansIrpp = true;
    return out;
  }
  // Le régime en mots, pour le dire là où il agit (l'aperçu d'un bulletin, la fiche du salarié) : un
  // taux qui diffère du barème sans explication se lit comme une erreur de calcul.
  function libelleRegime(regime) {
    const r = regime || {};
    const morceaux = REGIME_TAUX.filter(([k]) => r[k] != null)
      .map(([k, lab]) => `${lab} ${String(r[k]).replace('.', ',')} %`);
    if (r.sansIrpp) morceaux.push('sans IRPP');
    return morceaux.join(', ');
  }
  // Ce qui s'enregistre : les seuls contrats connus, les seuls taux connus, rien de vide. Un régime
  // qui ne change rien n'est pas gardé — il ferait croire au bulletin qu'un régime s'applique.
  function normaliserRegimes(x) {
    const out = {};
    Object.keys(x || {}).forEach(k => {
      const r = regimeDuContrat({ regimesContrat: x }, k);
      if (Object.keys(r).length) out[k] = r;
    });
    return out;
  }

  // Valeurs de départ, toutes modifiables. Régime tunisien, secteur non agricole.
  // À VÉRIFIER avec le comptable : chacune de ces lignes peut changer d'une loi de finances à l'autre.
  const DEFAULT_PAYROLL = {
    // (plateforme) 1.59.0 — les taux d'un journal de paie et d'un état CNSS réels de 2026 (reçus le 19/10/2026,
    // non gardés) : 9,68 % et 17,07 %, soit 26,75 % sur l'état du trimestre. Avant : 9,18 % et 16,57 %. La date
    // où ils ont changé est À VÉRIFIER (une source la donne au 1er janvier 2025, avec l'assurance chômage).
    cnssEmployee: 9.68,        // part salarié
    cnssEmployer: 17.07,       // part employeur
    accidentRate: 0.4,         // accident du travail : dépend de l'activité
    tfpRate: 2,                // taxe de formation professionnelle : 2 % (1 % pour les industries manufacturières) — 9.0.0
    foprolosRate: 1,           // FOPROLOS (logement social) : 1 % de la masse salariale — 9.0.0
    // (1.390.421) Le taux de la loi change avec le mois du bulletin (`SOLIDARITE_LOI`, plus bas) : 0,5 % ici se lit « celui de
    // la loi ». Et rien n'est dû quand l'imposable de l'année ne dépasse pas ce seuil.
    solidarity: 0.5,           // contribution sociale de solidarité, en points sur la base imposable
    solidariteSeuil: 5000,     // imposable annuel jusqu'auquel elle n'est pas due, en dinars (0 : pas de seuil)
    proRate: 10,               // frais professionnels : % du salaire imposable…
    proCap: 2000,              // …plafonnés à ce montant par an
    headOfFamily: 300,         // déduction annuelle chef de famille
    perChild: 100,             // déduction annuelle par enfant à charge
    maxChildren: 4,
    workedDays: 26,            // jours ouvrables d'un mois complet
    offDays: [0],              // jours chômés de la semaine (0 = dimanche) — semaine de six jours
    leaveDaysPerYear: 18,      // droit annuel à congé payé, en jours ouvrables
    // (plateforme) 1.60.0 — les heures supplémentaires du pointage : les heures d'un mois complet (26 jours de 8 heures),
    // et jusqu'à trois majorations en %, à 0 tant qu'on ne les a pas réglées (aucune n'est écrite d'avance : À VÉRIFIER).
    heuresMois: 208,
    hsMaj1: 0, hsMaj2: 0, hsMaj3: 0,
    // (plateforme) 1.256.0 — la sortie et l'ancienneté (docs/etudes/paie-concurrents.md, points 4 et 5). Rien n'est écrit
    // d'avance : 0 et une liste vide ne font rien, tant que l'entreprise (ou son comptable) ne les a pas réglés. À VÉRIFIER :
    // le Code du travail et la convention collective du secteur.
    convention: '',            // (1.257.0) le nom de la convention collective du secteur ; vide : rien n'est dit réglé
    preavisJours: 0,           // préavis d'une démission ou d'un licenciement, en jours calendaires
    indemniteJoursParAn: 0,    // indemnité de licenciement : jours de salaire par année d'ancienneté
    anciennete: [],            // prime d'ancienneté : [{ ans, taux }] — le taux (en % du salaire de base) de la tranche atteinte
    // (1.257.0) Le pointage tel que la maquette : rien n'est écrit d'avance, une liste vide et 0 ne font rien.
    equipes: [],               // [{ id, nom, debut 'HH:MM', fin 'HH:MM', jours [1..6, 0], pointe 'main'|'pointeuse', minimum }]
    // (1.390.457) Les horaires de « La semaine » (compta-semaine.js). `auPlanning` : ceux qui n'ont pas d'équipe n'ont pas de jours fixes,
    // on les pose semaine par semaine. `joursAvant` : ce que valaient les jours de l'entreprise avant un changement.
    horaires: [], auPlanning: false, joursAvant: [],
    feries: [],                // [{ date 'AAAA-MM-JJ', nom }] : posés « Jour férié » dans la grille, payés (À VÉRIFIER chaque année)
    // (1.390.426) À l'heure ou à la journée : un férié de la liste est payé, sauf celui marqué `paye: false` (le Code du travail et
    // la convention du secteur le disent, À VÉRIFIER) ; un jour de maladie ne l'est que si ce réglage le dit.
    maladieAuTemps: false,
    retenirRetards: false,     // un retard se note toujours ; il ne se retient du salaire que si ce réglage le dit (À VÉRIFIER)
    hsArrondi: 0,              // les heures sup lues à la pointeuse s'arrondissent à l'inférieur à ce pas (minutes) ; 0 : à la minute
    joursAValider: false,       // (1.258.0) le mois ne se valide que quand chaque journée passée l'est ; faux : d'un coup
    retardMinimum: 0,          // un retard lu à la pointeuse compte dès ce nombre de minutes ; 0 : dès la première
    hsPlafondAn: 0,            // plafond d'heures supplémentaires par an : 0, pas de plafond dit (À VÉRIFIER)
    // (1.258.0) Les heures de nuit : une plage ('HH:MM', vide : rien ne se compte) et sa majoration en % (0 : comptées,
    // rien ne s'ajoute au bulletin). La plage légale et la majoration : À VÉRIFIER (Code du travail, convention collective).
    nuitDebut: '',
    nuitFin: '',
    nuitMajoration: 0,
    // Barème IRPP annuel progressif : `upTo` en dinars (null = au-delà), `rate` en %.
    brackets: [
      { upTo: 5000, rate: 0 },
      { upTo: 10000, rate: 15 },
      { upTo: 20000, rate: 25 },
      { upTo: 30000, rate: 30 },
      { upTo: 40000, rate: 33 },
      { upTo: 50000, rate: 36 },
      { upTo: 70000, rate: 38 },
      { upTo: null, rate: 40 }
    ]
  };

  // (1.390.421) La contribution sociale de solidarité, telle que la loi l'écrit (loi 2017-66 art. 53, texte consolidé par
  // l'administration fiscale) : un point sur la base imposable, sans date de fin ; un demi-point de 2023 à 2025 (loi de
  // finances 2023), prolongé pour 2026 (loi de finances 2026 art. 87) et pas au-delà (loi de finances 2027). Elle n'est pas
  // due quand le revenu annuel, déductions familiales retirées, ne dépasse pas 5 000 DT (loi de finances 2020 art. 39) :
  // `solidariteSeuil`. Une loi relue ajoute une ligne ici et AVANCE la date d'en dessous ; un bulletin établi garde son barème.
  const SOLIDARITE_LOI = [{ depuis: '2018-01-01', taux: 1 }, { depuis: '2023-01-01', taux: 0.5 }, { depuis: '2027-01-01', taux: 1 }];
  const BAREMES_RELUS_JUSQU_AU = '2027-12-31';
  const moisLu = (annee, mois) => { const a = Number(annee), m = Number(mois);
    return Number.isInteger(a) && a > 0 && Number.isInteger(m) && m >= 1 && m <= 12 ? `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-01` : null; };
  // Le taux de la loi ce mois-là, et celui qu'un bulletin de ce mois prend pour un taux réglé. Réglé au taux d'une loi (0,5 ou
  // 1), il suit la loi : « Enregistrer les barèmes » écrit chaque taux, et le demi-point d'hier serait resté à vie. Un autre
  // taux (0 : exonéré, ou celui d'une entreprise) est un choix : il ne bouge pas. Sans mois (une estimation), rien ne change.
  const solidariteDeLaLoi = (annee, mois) => { const j = moisLu(annee, mois), l = j ? SOLIDARITE_LOI.filter(x => x.depuis <= j) : []; return l.length ? l[l.length - 1].taux : null; };
  function tauxSolidarite(regle, annee, mois) {
    const r = regle === undefined || regle === null || regle === '' ? DEFAULT_PAYROLL.solidarity : Number(regle) || 0, loi = solidariteDeLaLoi(annee, mois);
    return loi !== null && SOLIDARITE_LOI.some(x => x.taux === r) ? loi : r;
  }
  // Le mois où la loi change de taux, pour le dire avant d'établir : { avant, taux } ou null.
  function solidariteQuiChange(annee, mois) {
    const i = SOLIDARITE_LOI.findIndex(x => x.depuis === moisLu(annee, mois));
    return i > 0 ? { avant: SOLIDARITE_LOI[i - 1].taux, taux: SOLIDARITE_LOI[i].taux } : null;
  }
  function baremesNonRelus(annee, mois) { const j = moisLu(annee, mois); return j === null || j <= BAREMES_RELUS_JUSQU_AU ? null : { annee: Number(annee), relusJusquAu: BAREMES_RELUS_JUSQU_AU }; }

  // (1.390.385, N8) Ces deux phrases, une seule fois pour l'entreprise, le bulletin imprimé et le Cabinet : pourquoi un bulletin
  // n'en retient pas. `cssFinie` : un bulletin fait par une version qui n'avait pas encore lu la loi de finances 2027.
  const dinarsRonds = n => fmtMontant(n).replace(/,000$/, '');
  function phraseCss(calcul) {
    const c = calcul || {};
    if (Number(c.css) > 0) return '';
    if (c.cssExoneree) return `non due, l'imposable de l'année ne dépasse pas ${dinarsRonds(c.cssExoneree)} DT`;
    return c.cssFinie ? `non retenue, sa règle s'arrête le ${fmtJour(c.cssFinie)}` : '';
  }
  // « 0,5 % jusqu'en décembre 2026, 1 % à partir de janvier 2027 ; rien jusqu'à… » : ce que la loi dit autour d'un mois.
  function phraseSolidarite(annee, mois) {
    const j = moisLu(annee, mois), suite = j ? SOLIDARITE_LOI.findIndex(x => x.depuis > j) : -1, i = suite > 0 ? suite : SOLIDARITE_LOI.length - 1;
    const depuis = SOLIDARITE_LOI[i].depuis, veille = new Date(Date.parse(depuis) - 864e5).toISOString(), de = x => `${String(x.taux).replace('.', ',')} %`;
    return `${de(SOLIDARITE_LOI[i - 1])} jusqu'en ${fmtMois(veille.slice(0, 7))}, ${de(SOLIDARITE_LOI[i])} à partir ${deMois(fmtMois(depuis.slice(0, 7)))} ; rien jusqu'à ${dinarsRonds(DEFAULT_PAYROLL.solidariteSeuil)} DT d'imposable par an`;
  }
  function phraseBaremes(annee, mois, autres) {
    const r = baremesNonRelus(annee, mois);
    if (!r) return null;
    return { titre: `Barèmes de ${r.annee} pas encore relus`,
      dit: `SkanFact n'a pas encore lu la loi de finances ${r.annee} : les bulletins ${deMois(MOIS_PAIE[Number(mois) - 1])} gardent l'impôt et la contribution de solidarité de ${r.relusJusquAu.slice(0, 4)}, et les autres taux ${autres || 'du dossier'}.` };
  }
  // Le régime d'un contrat tel qu'il s'applique CE mois-là : sa solidarité au taux de la loi du mois.
  function regimeDuMois(baremes, contrat, annee, mois) {
    const r = regimeDuContrat(baremes, contrat);
    if (r.solidarity !== undefined) r.solidarity = tauxSolidarite(r.solidarity, annee, mois);
    return r;
  }
  // (1.390.385, N6) Les mois payés de chaque salarié, tous exercices, lus dans les objets du dossier : « premier bulletin fait
  // ici » ne se dit qu'à qui n'en a aucun.
  function moisPayesDe(objets) {
    const par = {};
    (objets || []).filter(o => o.collection === 'payslips').forEach(({ contenu: c }) => (par[c.employeeId] = par[c.employeeId] || []).push(`${c.year}-${String(c.month).padStart(2, '0')}`));
    return par;
  }
  // Ce que le livre a VERSÉ de la CNSS d'un trimestre : les règlements passés le trimestre suivant (elle se paie dans le mois qui le
  // suit). (1.390.399) Débit moins crédit : l'écriture qui réunit le 4531 au 453100, avec la caisse dedans, n'a rien versé. Et
  // l'argent sort quand la dette baisse : une paie écrite et payée d'un seul tenant fait naître la cotisation, elle ne la paie pas.
  function cnssVersee(livre, annee, t) {
    const fin = m => new Date(Date.UTC(Number(annee), m, 0)).toISOString().slice(0, 10), au = fin(t * 3), lecteur = lecteurDuRole(livre, 'cnss');
    const net = (e, lu) => (e.lignes || []).reduce((s, l) => (lu(txt(l.compte)) ? round3(s + num(l.debit) - num(l.credit)) : s), 0);
    const x = mouvementCompte(livre, lecteur.debut, '', fin(t * 3 + 3), e => e.date <= au || !(net(e, lecteur.lit) * net(e, c => /^5/.test(c)) < 0), lecteur.lit);
    return round3(x.debit - x.credit);
  }
  Object.assign(ajoutsDesModules, { phraseCss, phraseBaremes, phraseSolidarite, tauxSolidarite, solidariteQuiChange, regimeDuMois, moisPayesDe, cnssVersee }); // le socle ne nomme pas une fonction d'un module

  // Impôt annuel sur un revenu imposable, barème progressif par tranches.
  function irppAnnual(base, brackets) {
    const total = Math.max(0, Number(base) || 0);
    let from = 0, tax = 0;
    for (const b of brackets) {
      const to = b.upTo == null ? Infinity : Number(b.upTo);
      // La tranche ne porte que sur la part du revenu comprise entre `from` et `to` — surtout pas sur
      // toute la tranche quand le revenu s'arrête au milieu (c'est l'erreur classique du barème).
      const slice = Math.max(0, Math.min(total, to) - from);
      // (1.390.111) En millimes et en dix-millièmes de point, entiers : en virgule flottante, 89,370 × 15 % donnait
      // 13,40549… et s'arrondissait à 13,405 au lieu de 13,406 (le demi-millime pile). Le serveur calcule en entiers.
      if (slice > 0) tax += Math.round(slice * 1000) * Math.round((Number(b.rate) || 0) * 10000);
      from = to;
      if (from >= total) break;
    }
    return Math.round(tax / 1e6) / 1000;
  }

  // Le calcul d'un bulletin. `input` porte ce qui varie d'un mois à l'autre :
  // { gross, bonuses:[{label, amount, taxable}], deductions:[{label, amount}], absentDays, workedDays }
  // Retourne TOUT le détail, pour que le bulletin imprimé et l'écran disent exactement la même chose.
  function computePayslip(employee, input, settings) {
    const i = input || {};
    const emp = employee || {};
    // H4 — le régime du contrat remplace les taux qu'il fixe, et eux seuls. L'app entreprise nomme le
    // champ `contract`, le Cabinet `contrat` : le moteur lit les deux.
    const contrat = String(emp.contract || emp.contrat || 'cdi');
    const regime = regimeDuContrat(settings, contrat);
    const s = { ...(settings || DEFAULT_PAYROLL), ...regime };
    // (1.390.421) La solidarité est au taux de la loi du mois, qui vient de la saisie. `s` et `regime` sont des objets neufs : le
    // taux, le barème figé et le régime rendus disent celui qui s'est appliqué, et le serveur recalcule la même chose. Un barème
    // déjà figé (`solidariteFigee`, posé par `baremesDuBulletin`) garde le sien : un bulletin remis ne change pas de taux.
    if (Number(s.solidariteFigee) !== Number(s.solidarity)) s.solidarity = tauxSolidarite(s.solidarity, i.year, i.month);
    if (regime.solidarity !== undefined) regime.solidarity = s.solidarity;
    const baseGross = round3(Number(i.gross != null ? i.gross : emp.grossSalary) || 0);
    const workedDays = Number(i.workedDays) || 26;      // jours ouvrables du mois, modifiable
    const absent = Math.max(0, Number(i.absentDays) || 0);
    // Absence non rémunérée : le brut est réduit au prorata des jours.
    // (plateforme) 1.62.0 — au taux journalier du salaire du CONTRAT : le mois d'une entrée ou d'une sortie, le brut est
    // déjà proratisé (`prorata`), et l'absence s'en retirait encore au prorata (650 × 2 / 26 au lieu de 1 300 × 2 / 26 :
    // 50 de trop). Un brut retouché à la main n'est plus proratisé : l'absence se retire de lui.
    const brutDuMois = i.prorata && Number(i.prorata.brutFiche) > 0 && round3(Number(i.prorata.brut)) === baseGross
      ? round3(Number(i.prorata.brutFiche)) : baseGross;
    const absenceCut = absent > 0 && workedDays > 0 ? round3(brutDuMois * absent / workedDays) : 0;

    const bonuses = (i.bonuses || []).map(b => ({ label: b.label || 'Prime', amount: round3(Number(b.amount) || 0), taxable: b.taxable !== false }));
    const taxableBonus = round3(bonuses.filter(b => b.taxable).reduce((a, b) => a + b.amount, 0));
    const freeBonus = round3(bonuses.filter(b => !b.taxable).reduce((a, b) => a + b.amount, 0));

    const gross = round3(baseGross - absenceCut + taxableBonus + freeBonus);
    const cnssBase = round3(baseGross - absenceCut + taxableBonus);   // les primes non imposables sont hors assiette
    const cnssEmployee = round3(cnssBase * (Number(s.cnssEmployee) || 0) / 100);

    // Base imposable mensuelle → annualisée pour appliquer le barème, puis ramenée au mois.
    const afterCnss = round3(cnssBase - cnssEmployee);
    const annualAfterCnss = round3(afterCnss * 12);
    const pro = round3(Math.min(annualAfterCnss * (Number(s.proRate) || 0) / 100, Number(s.proCap) || 0));
    // (1.390.111, revue du 30/11, N10-1) Les enfants à charge se déduisent chez le CHEF DE FAMILLE seulement (Code de l'IRPP,
    // art. 40) : une salariée « pas chef de famille » avec deux enfants voyait 200 DT par an retranchés de son imposable.
    // À VÉRIFIER avec l'expert-comptable (cas du conjoint qui ne travaille pas, de la garde).
    const children = emp.headOfFamily ? Math.min(Number(emp.children) || 0, Number(s.maxChildren) || 0) : 0;
    const family = round3((emp.headOfFamily ? (Number(s.headOfFamily) || 0) : 0) + children * (Number(s.perChild) || 0));
    const annualTaxable = round3(Math.max(0, annualAfterCnss - pro - family));
    const irppYear = regime.sansIrpp ? 0 : irppAnnual(annualTaxable, s.brackets || DEFAULT_PAYROLL.brackets);
    const irpp = round3(irppYear / 12);
    // Sous le seuil, rien n'est dû ; au-dessus, tout l'imposable la porte (ce n'est pas une tranche).
    const seuil = Number(s.solidariteSeuil ?? DEFAULT_PAYROLL.solidariteSeuil) || 0, exonere = Number(s.solidarity) > 0 && seuil > 0 && annualTaxable <= seuil;
    const css = exonere ? 0 : round3(annualTaxable * (Number(s.solidarity) || 0) / 100 / 12);

    const deductions = (i.deductions || []).map(d => ({ label: d.label || 'Retenue', amount: round3(Number(d.amount) || 0) }));
    const otherDeductions = round3(deductions.reduce((a, d) => a + d.amount, 0));

    const net = round3(gross - cnssEmployee - irpp - css - otherDeductions);
    const cnssEmployer = round3(cnssBase * (Number(s.cnssEmployer) || 0) / 100);
    const accident = round3(cnssBase * (Number(s.accidentRate) || 0) / 100);
    // 9.0.0 : la TFP et le FOPROLOS sont des taxes patronales sur la masse salariale, déclarées
    // chaque mois avec la TVA. Elles entrent dans le coût employeur, jamais dans le net.
    const tfp = round3(cnssBase * (Number(s.tfpRate) || 0) / 100);
    const foprolos = round3(cnssBase * (Number(s.foprolosRate) || 0) / 100);
    const employerCharges = round3(cnssEmployer + accident + tfp + foprolos);
    const employerCost = round3(gross + employerCharges);

    return {
      baseGross, absenceCut, absentDays: absent, workedDays,
      bonuses, taxableBonus, freeBonus, gross,
      cnssBase, cnssEmployee, afterCnss, pro, family, children,
      annualTaxable, irppYear, irpp, css,
      deductions, otherDeductions, net,
      cnssEmployer, accident, tfp, foprolos, employerCharges, employerCost,
      // (plateforme) 1.62.0 — le salaire d'un mois complet sur lequel l'absence s'est retirée : le serveur le relit.
      brutDuMois,
      // Le régime appliqué est FIGÉ avec le calcul (5.0.0) : changer la table plus tard ne réécrit
      // pas un bulletin remis, et le bulletin dit pourquoi ses taux diffèrent du barème.
      contrat, regime: Object.keys(regime).length ? regime : null,
      rates: {
        cnssEmployee: Number(s.cnssEmployee) || 0, cnssEmployer: Number(s.cnssEmployer) || 0,
        accidentRate: Number(s.accidentRate) || 0, solidarity: Number(s.solidarity) || 0,
        tfpRate: Number(s.tfpRate) || 0, foprolosRate: Number(s.foprolosRate) || 0
      },
      // (plateforme) Le barème ENTIER de ce calcul et la situation du salarié ce mois-là : le bulletin
      // les garde, et le serveur le recalcule avec eux.
      bareme: {
        cnssEmployee: Number(s.cnssEmployee) || 0, cnssEmployer: Number(s.cnssEmployer) || 0, accidentRate: Number(s.accidentRate) || 0,
        tfpRate: Number(s.tfpRate) || 0, foprolosRate: Number(s.foprolosRate) || 0, solidarity: Number(s.solidarity) || 0, solidariteSeuil: seuil,
        proRate: Number(s.proRate) || 0, proCap: Number(s.proCap) || 0, headOfFamily: Number(s.headOfFamily) || 0,
        perChild: Number(s.perChild) || 0, maxChildren: Number(s.maxChildren) || 0, sansIrpp: !!regime.sansIrpp,
        brackets: (s.brackets || DEFAULT_PAYROLL.brackets).map(b => ({ upTo: b.upTo == null ? null : Number(b.upTo), rate: Number(b.rate) || 0 }))
      },
      situation: { headOfFamily: !!emp.headOfFamily, children: Number(emp.children) || 0, enfantsDeduits: children },
      ...(exonere ? { cssExoneree: seuil } : {})
    };
  }
  // Les charges patronales d'un bulletin, telles qu'il les a FIGÉES (5.0.0) : un bulletin d'avant la
  // 9.0.0 n'a ni TFP ni FOPROLOS, et ne doit pas en gagner après coup.
  const employerChargesOf = c => round3((Number(c.cnssEmployer) || 0) + (Number(c.accident) || 0) + (Number(c.tfp) || 0) + (Number(c.foprolos) || 0));

  // La fusion des barèmes, pure : les valeurs livrées, écrasées par ce que l'utilisateur a réglé.
  // `core.payrollSettings(data)` l'appelle puis ajoute la TFP PROPOSÉE par le métier (9.1.1), qui
  // demande `data.company` — c'est la moitié qui reste du côté de l'entreprise.
  function baremesPaie(reglages) {
    const s = reglages || {};
    return {
      ...DEFAULT_PAYROLL, ...s,
      brackets: Array.isArray(s.brackets) && s.brackets.length ? s.brackets : DEFAULT_PAYROLL.brackets
    };
  }

  // ---------- la paie d'un DOSSIER du cabinet (10.3.0) ----------
  //
  // Ce que le Cabinet ne savait pas faire, et que ses clients lui demandent tous les mois. Un
  // cabinet a soixante clients dont deux utilisent SkanFact : pour les cinquante-huit autres — ceux
  // qui PAIENT — il n'existait aucun moyen de tenir la paie. Le comptable établissait les bulletins
  // ailleurs et retapait l'écriture à la main dans SkanFact Cabinet.
  //
  // Le moteur est celui de l'app entreprise, déménagé juste au-dessus : `computePayslip`. Deux
  // chemins, un seul résultat — c'est la même exigence que la parité des balances (9.1.0).
  //
  // Les comptes proposés suivent l'usage ; À VÉRIFIER. Ils sont surchargeables par le dossier, et
  // aucun numéro de compte n'est une vérité (règle 6.3.0).
  const COMPTES_PAIE = {
    salairesBruts: '640',        // Rémunérations du personnel
    chargesPatronales: '645',    // Charges sociales patronales
    taxesSalaires: '661',        // TFP et FOPROLOS : impôts et taxes sur rémunérations (charge)
    tfpFoprolos: '4335',         // TFP et FOPROLOS à payer (dette envers l'État)
    cnss: '4531',                // CNSS (part salariale + part patronale + accident)
    irpp: '4321',                // IRPP et contribution sociale retenus à la source
    personnel: '425'             // Personnel — rémunérations dues
  };
  // (1.390.392, N43) Les rôles de la paie, posés dans la liste du dossier (compta-1.js) : la paie écrivait 425, 4321, 4335 et
  // 4531 à côté des 425000, 432100, 437100 et 453100 d'un plan repris, et rien ne les changeait.
  const NOMS_PAIE = { personnel: ['Personnel, rémunérations dues', /personnel.*(du|remun)|remuneration.*du|salaires? a payer/], cnss: ['CNSS à payer', /cnss|securite sociale/],
    irpp: ['IRPP retenu sur les salaires', /irpp|retenue.*salaire|impot.*salaire/], tfpFoprolos: ['TFP et FOPROLOS à payer', /tfp|foprolos|formation professionnelle/],
    salairesBruts: ['Salaires bruts', /salaire/], chargesPatronales: ['Charges sociales patronales', /charges? (sociale|patronale)/], taxesSalaires: ['TFP et FOPROLOS, la charge', /tfp|foprolos|taxes?.*(salaire|remuneration)/] };
  ROLES_DU_DOSSIER.push(...Object.entries(NOMS_PAIE).map(([role, [nom, mots]]) => [role, COMPTES_PAIE[role], nom, 'paie', mots]));
  const MOIS_PAIE = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const moisPaie = m => MOIS_PAIE[Number(m) - 1] || '';
  const TRIMESTRES_PAIE = [[1, '1er trimestre', [1, 2, 3]], [2, '2e trimestre', [4, 5, 6]],
    [3, '3e trimestre', [7, 8, 9]], [4, '4e trimestre', [10, 11, 12]]];

  // (plateforme) 1.59.0 — les primes de chaque mois, posées sur la fiche du salarié (`primes` : { label, amount,
  // taxable, parJour }). Une prime « au jour » suit les jours payés : le journal de paie réel de septembre 2026 prorate
  // ainsi la prime de présence et celle de transport, arrondies au millime. Une prime fixe passe entière. Le bulletin
  // garde, avec le montant du mois, le montant de la fiche et les jours qui l'ont proratisé (`mensuel`, `jours`, `sur`).
  // (plateforme) 1.68.0 — déménagé de core.js : le Cabinet en a besoin, et une copie diverge. À VÉRIFIER avec le
  // comptable : quelles primes la convention collective proratise.
  function primesDuMois(employee, payes, total) {
    const t = Number(total) || 26;
    const p = Number(payes);
    const j = Number.isFinite(p) ? Math.max(0, Math.min(t, round3(p))) : t;
    return ((employee && employee.primes) || [])
      .filter(x => x && Number(x.amount) > 0)
      .map(x => {
        const mensuel = round3(Number(x.amount) || 0);
        const label = String(x.label || '').trim() || 'Prime';
        return x.parJour
          ? { label, amount: round3(mensuel * j / t), taxable: x.taxable !== false, parJour: true, mensuel, jours: j, sur: t }
          : { label, amount: mensuel, taxable: x.taxable !== false };
      });
  }
  // (1.390.385) Le mois plein d'une fiche, ses primes et TOUJOURS son mois : la solidarité est datée, une estimation sans
  // mois la retenait encore. La fiche de l'entreprise (`saisieDeLaFiche`) et l'avance au Cabinet passent par ici.
  const moisPleinDeLaFiche = (employee, jours, an, mois) => ({ bonuses: primesDuMois(employee, jours, jours), year: Number(an), month: Number(mois) });
  Object.assign(ajoutsDesModules, { moisPleinDeLaFiche });

  // (plateforme) 1.69.0 — pour le pointage, que le Cabinet tient aussi : les natures de congé (5.1.0) et celles qui sont
  // payées (core.js les reprend : une seule liste), le nombre de jours d'un mois (en UTC pur, règle 5.2.3) et
  // l'identifiant d'un objet du dossier (core.js garde les siens, deux lignes chacun : des essais le chargent sans le
  // moteur commun).
  function daysInMonth(year, month) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }   // month 1-12
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  const LEAVE_KINDS = [
    ['conges', 'Congé payé', true],
    ['maladie', 'Arrêt maladie', true],
    ['maternite', 'Congé de maternité', true],
    ['autorisation', 'Autorisation d\'absence', true],
    ['sans-solde', 'Absence sans solde', false],
    ['abandon', 'Absence injustifiée', false]
  ];
  const leaveIsPaid = k => { const f = LEAVE_KINDS.find(x => x[0] === k); return f ? f[2] : true; };
  // (1.390.426) Cette absence se paie-t-elle ? Ce qu'on a choisi, sinon sa nature. Un arrêt maladie d'un salarié payé à la journée
  // ou à l'heure ne se compte pas dans son mois, sauf si le réglage le dit : la fenêtre et les listes disent comme le bulletin.
  function congePaye(data, l) {
    if (l.paid != null) return l.paid;
    if (l.kind !== 'maladie' || !l.from) return leaveIsPaid(l.kind);
    const e = ((data && data.employees) || []).find(x => x.id === l.employeeId);
    return !(e && payeAuTemps(employeAuMois(e, Number(l.from.slice(0, 4)), Number(l.from.slice(5, 7)))) && !baremesPaie(data.payrollSettings || {}).maladieAuTemps);
  }
  // (plateforme) 1.70.0 — les congés et absences (5.1.0), déménagés de core.js dans le moteur commun : le Cabinet les
  // saisit pour un dossier tenu, et en montre le solde ; core.js les reprend tels quels. Comme le pointage, ils ne lisent
  // de `data` que la paie (les salariés, les congés, les réglages).
  const leaveKindLabel = k => (LEAVE_KINDS.find(x => x[0] === k) || [, k])[1];
  // Le nombre de jours entre deux jours du calendrier, en UTC pur (règle 5.2.3).
  const joursEntre = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

  // Jours ouvrables entre deux dates incluses. `offDays` = jours de la semaine chômés (0 = dimanche).
  // Par défaut le dimanche seul : c'est la semaine de six jours encore courante en Tunisie, et c'est
  // cohérent avec les 26 jours ouvrables du bulletin. À VÉRIFIER avec le comptable.
  function workingDays(fromIso, toIso, offDays) {
    if (!fromIso || !toIso || toIso < fromIso) return 0;
    const off = Array.isArray(offDays) ? offDays : [0];
    // On compte sur des instants UTC, jamais en avançant une chaîne jour par jour : c'est cette
    // boucle-là qui ne finissait jamais dès que l'ordinateur n'était pas réglé en UTC. Et une borne,
    // parce qu'une absence de trente ans est une faute de saisie, pas un calcul à faire.
    const start = Date.parse(fromIso + 'T00:00:00Z'), end = Date.parse(toIso + 'T00:00:00Z');
    if (isNaN(start) || isNaN(end)) return 0;
    const span = Math.min(Math.round((end - start) / 86400000), 366 * 30);
    let n = 0;
    for (let i = 0; i <= span; i++) {
      if (!off.includes(new Date(start + i * 86400000).getUTCDay())) n++;
    }
    return n;
  }

  // Les jours d'un congé qui tombent dans un mois donné : un congé à cheval sur deux mois se répartit
  // entre les deux bulletins, sinon le salarié serait retenu deux fois ou pas du tout.
  function leaveDaysInMonth(leave, year, month, offDays) {
    const first = `${year}-${String(month).padStart(2, '0')}-01`;
    const last = ajouterJoursIso(first, daysInMonth(year, month) - 1);
    const from = leave.from > first ? leave.from : first;
    const to = leave.to < last ? leave.to : last;
    if (to < from) return 0;
    return workingDays(from, to, offDays);
  }

  // (plateforme) 1.226.0 — une demande de congé (la maquette de la paie) : écrite, elle ne compte nulle part (ni solde, ni
  // pointage, ni bulletin) tant qu'elle n'est pas acceptée ; refusée, elle reste écrite avec sa raison et sa date.
  const congeRetenu = l => !l.statut || l.statut === 'accepte';
  function leavesOf(data, employeeId, year) {
    return (data.leaves || [])
      .filter(l => (!employeeId || l.employeeId === employeeId)
        && (!year || (l.from || '').slice(0, 4) === String(year) || (l.to || '').slice(0, 4) === String(year)))
      .map(l => ({ ...l, days: workingDays(l.from, l.to, (data.payrollSettings || {}).offDays),
        // (1.274.0, audit du 04/11/2026, G10) Les jours qui tombent DANS l'année demandée : un congé du 30/12 au 02/01 en
        // compte une part à chaque année, jamais tous ses jours aux deux. Sans année, ce sont tous ses jours.
        joursAnnee: year ? workingDays(l.from > `${year}-01-01` ? l.from : `${year}-01-01`, l.to < `${year}-12-31` ? l.to : `${year}-12-31`, (data.payrollSettings || {}).offDays) : undefined,
        paid: congePaye(data, l), kindLabel: leaveKindLabel(l.kind), retenu: congeRetenu(l) }))
      .sort((a, b) => (b.from || '').localeCompare(a.from || ''));
  }

  // (1.390.202, CABPAIE-8 ; ici depuis la 1.390.457) Les jours notés sur le pointage (C, M, A, D : « La journée », « La semaine », la
  // grille) qu'aucun congé saisi ne couvre. Le bulletin les lisait, le solde des congés de l'entreprise non : « Congé payé, pris sur ses
  // jours » n'en retirait aucun. Un jour couvert par un congé retenu est déjà compté par lui.
  // (1.390.464) Jour par jour et dans l'ordre, les jours travaillés compris (`code` vide) : le solde des congés les additionne, la liste
  // des absences de l'année les range en périodes. Elle disait « aucune absence » sous un solde qui en comptait trois.
  const NOTE_AU_POINTAGE = { C: ['conges', 1], M: ['maladie', 1], A: ['sans-solde', 1], D: ['sans-solde', 0.5] };
  function joursNotes(data, employee, year) {
    const conges = (data.leaves || []).filter(l => l.employeeId === employee.id && congeRetenu(l)), out = [];
    const mois = new Set((data.timesheets || []).filter(t => t.employeeId === employee.id && Number(t.year) === Number(year) && Object.values(t.jours || {}).some(c => NOTE_AU_POINTAGE[c])).map(t => Number(t.month)));
    [...mois].sort((a, b) => a - b).forEach(m => {
      if (!mois.has(m - 1)) out.push({ iso: '', code: '' }); // un mois sans rien de noté sépare deux périodes
      pointageDuMois(data, employee, Number(year), m).jours.forEach(j => {
        if (j.repos) return;
        out.push({ iso: j.iso, code: j.source === 'pointe' && NOTE_AU_POINTAGE[j.code] && !conges.some(l => l.from <= j.iso && j.iso <= l.to) ? j.code : '' });
      });
    });
    return out;
  }
  function pointesDeLAnnee(data, employee, year) {
    const r = { conges: 0, maladie: 0, 'sans-solde': 0 };
    joursNotes(data, employee, year).forEach(j => { if (j.code) r[NOTE_AU_POINTAGE[j.code][0]] += NOTE_AU_POINTAGE[j.code][1]; });
    return { conges: r.conges, maladie: r.maladie, sansSolde: r['sans-solde'] };
  }
  // Les absences notées au pointage, en périodes : trois jours de suite font une ligne. Un jour de repos ne coupe pas une période, un
  // jour travaillé si. Les mêmes champs qu'un congé saisi, pour se ranger dans la même liste.
  function absencesNotees(data, year) {
    const out = [];
    (data.employees || []).forEach(e => {
      let c = null;
      joursNotes(data, e, year).forEach(j => {
        if (!j.code) { c = null; return; }
        const [kind, n] = NOTE_AU_POINTAGE[j.code];
        if (!c || c.code !== j.code) { c = { employeeId: e.id, code: j.code, kind, from: j.iso, to: j.iso, days: 0 }; out.push(c); }
        c.to = j.iso;
        c.days = round3(c.days + n);
      });
    });
    return out.map(x => ({ ...x, paid: congePaye(data, x), kindLabel: x.code === 'D' ? 'Demi-journée sans solde' : leaveKindLabel(x.kind) }));
  }
  // Le compteur de congés : acquis au prorata des mois travaillés, moins ce qui a été pris (saisi d'avance, ou noté au pointage).
  // Le droit annuel se règle dans les barèmes — il dépend de la convention collective.
  function leaveBalance(data, employeeId, year, todayIso) {
    const s = baremesPaie((data && data.payrollSettings) || {});
    const emp = (data.employees || []).find(e => e.id === employeeId) || {};
    const t = todayIso || jourDeLInstant(Date.now());
    const y = Number(year) || Number(t.slice(0, 4));
    const start = `${y}-01-01`, end = `${y}-12-31`;
    // Mois effectivement travaillés dans l'année, bornés par l'embauche, la sortie et aujourd'hui.
    const from = emp.hireDate && emp.hireDate > start ? emp.hireDate : start;
    const stop = [emp.endDate || end, end, t > end ? end : t].filter(Boolean).sort()[0];
    const months = stop < from ? 0 : Math.max(0, Math.min(12, Math.round((joursEntre(from, stop) + 1) / 30.4)));
    const perYear = Number(s.leaveDaysPerYear) || 0;
    const acquired = round3(perYear * months / 12);
    const carry = Number((emp.leaveCarry || {})[y]) || 0;
    const list = leavesOf(data, employeeId, y).filter(l => l.retenu);
    const pointes = emp.id ? pointesDeLAnnee(data, emp, y) : { conges: 0, maladie: 0, sansSolde: 0 }, plus = { conges: pointes.conges, maladie: pointes.maladie, 'sans-solde': pointes.sansSolde };
    const byKind = {};
    LEAVE_KINDS.forEach(([k]) => { byKind[k] = round3(list.filter(l => l.kind === k).reduce((a, l) => a + l.joursAnnee, 0) + (plus[k] || 0)); });
    const taken = byKind.conges || 0;
    return { year: y, months, acquired, carry, taken, byKind, pointes,
      remaining: round3(acquired + carry - taken), perYear, list };
  }

  // ---------- documents du personnel (5.1.0) ----------
  // (plateforme) 1.72.0 — déménagés de core.js dans le moteur commun : le Cabinet imprime aussi l'attestation, le certificat
  // de travail et le solde de tout compte d'un salarié, et une copie diverge. core.js les reprend.
  // (plateforme) 1.223.0 — la maquette de la paie (docs/maquettes/paie.html) : le contrat et son avenant (en PROJET, à
  // signer), l'attestation de salaire (3 derniers mois), l'attestation annuelle de salaires et de retenues, la fin de
  // période d'essai. Les modèles et mentions obligatoires : À VÉRIFIER avec le comptable.
  const HR_DOCS = [
    ['contrat', 'Contrat de travail', 'Le contrat, depuis sa fiche : poste, date d\'entrée, durée, salaire. Un PROJET, à relire et à signer des deux.'],
    ['avenant', 'Avenant au contrat', 'Ce qui change (salaire, poste, date de fin d\'un CDD), depuis sa fiche : un PROJET, daté, signé des deux.'],
    ['attestation', 'Attestation de travail', 'Atteste qu\'une personne fait partie du personnel aujourd\'hui. Demandée par une banque, un bailleur, une administration.'],
    ['certificat', 'Certificat de travail', 'Remis à la fin du contrat. Obligatoire : il indique les dates et l\'emploi occupé, rien d\'autre.'],
    ['salaire', 'Attestation de salaire', 'Son salaire des trois derniers mois établis (brut et net versé) : pour sa banque, un crédit, un loyer.'],
    ['annuelle', 'Attestation de salaires et de retenues', 'Ce qu\'il a gagné dans l\'année et ce qui a été retenu (CNSS, impôt), bulletin par bulletin : pour sa déclaration.'],
    ['essai', 'Fin de période d\'essai', 'Confirmer son poste à la fin de sa période d\'essai, par écrit.'],
    ['solde', 'Solde de tout compte', 'Récapitule ce qui reste dû au départ : salaire du mois, congés non pris, indemnités.']
  ];
  const hrDocLabel = k => (HR_DOCS.find(x => x[0] === k) || [, k])[1];
  // La civilité d'un salarié (1.72.0) : elle précède son nom sur ces documents, et en fait l'accord (« employée »).
  const CIVILITES = [['m', 'Monsieur'], ['f', 'Madame']];

  // (plateforme) 1.72.0 — l'indemnité de congés non pris d'un salarié à son départ : le solde de ses congés au jour de sa
  // sortie (sans sortie, au jour donné), au salaire d'un jour de son dernier bulletin (son brut sur les jours ouvrables d'un
  // mois complet, 26 au barème), à défaut de bulletin de sa fiche. Ce que la fenêtre du solde de tout compte propose ET ce
  // que le document imprime (core.js, `hrDocumentHtml`), dans l'entreprise comme au Cabinet : une fonction, un chiffre. Le
  // document comptait au jour du document et sur le dernier bulletin seul, la fenêtre au jour de la fenêtre et sur la fiche
  // à défaut de bulletin : deux chiffres pour la même ligne. Un solde négatif (des congés pris d'avance) n'indemnise rien.
  // À VÉRIFIER avec le comptable : la base de l'indemnité (le dernier salaire, la moyenne de l'année).
  function indemniteConges(data, employeeId, dateIso) {
    const e = (data.employees || []).find(x => x.id === employeeId) || {};
    const jour = String(e.endDate || dateIso || jourDeLInstant(Date.now()));
    const solde = leaveBalance(data, employeeId, Number(jour.slice(0, 4)), jour).remaining;
    // (1.388.42, SOCIAL-1) Le salaire d'un jour se prend sur un mois COMPLET : le brut de la fiche (celui du mois de la
    // sortie, s'il a changé dans l'année). Il se prenait sur le dernier bulletin — celui du mois de départ, déjà raboté par
    // le prorata : le même droit perdait la moitié de sa valeur parce que le bulletin du mois avait été fait. Sans brut sur la
    // fiche, le brut d'avant prorata du dernier bulletin.
    const dernier = (data.payslips || []).filter(p => p.employeeId === employeeId && p.computed)
      .sort((a, b) => (Number(b.year) - Number(a.year)) || (Number(b.month) - Number(a.month)))[0];
    const ouvrables = Number(baremesPaie((data && data.payrollSettings) || {}).workedDays) || 26;
    const fiche = Number(employeAuMois(e, Number(jour.slice(0, 4)), Number(jour.slice(5, 7))).grossSalary) || 0;
    const base = fiche || (dernier ? Number((dernier.prorata && dernier.prorata.brutFiche) || dernier.gross || dernier.computed.gross) || 0 : 0);
    const journalier = round3(base / ouvrables);
    const jours = Math.max(0, solde);
    // (1.390.108, revue du 30/11, GEST-13) Le montant se calcule sur le salaire d'un jour EXACT : arrondi d'abord, puis
    // multiplié, il perdait ou gagnait des millimes (4,5 j : 155,768 pour 155,769). Le journalier arrondi reste pour l'affichage.
    return { solde, jours, journalier, journalierExact: ouvrables > 0 ? base / ouvrables : 0, montant: ouvrables > 0 ? round3(base * jours / ouvrables) : 0 };
  }

  // (1.388.42, SOCIAL-1) L'indemnité de congés non pris arrive sur le bulletin du mois de la sortie : elle est soumise à la CNSS
  // et à l'impôt comme un salaire (À VÉRIFIER avec le comptable). La fenêtre de départ l'annonçait « ajoutée au bulletin » et
  // aucun bulletin ne la portait : ni CNSS, ni impôt, ni écriture. Les deux constructeurs de bulletin (l'entreprise, le
  // Cabinet) la posent par cette fonction.
  function congesDuDepart(data, employee, year, month) {
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    if (!employee || !employee.endDate || String(employee.endDate).slice(0, 7) !== ym) return [];
    const ic = indemniteConges(data, employee.id, employee.endDate);
    if (!(ic.montant > 0)) return [];
    return [{ label: `Indemnité de congés non pris (${String(round3(ic.jours)).replace('.', ',')} jour${ic.jours >= 2 ? 's' : ''})`, amount: ic.montant, taxable: true, conges: true }];
  }

  // Les lignes que le solde de tout compte propose : le salaire du mois, l'indemnité de congés non pris (`cle: 'conges'`, que
  // la fenêtre fait suivre la date tant qu'on n'y touche pas), le préavis, la fin de contrat. Les montants sont à celui qui
  // l'établit : seule l'indemnité de congés se calcule.
  // Le bulletin du mois de départ porte-t-il déjà l'indemnité ? Alors le solde la rappelle sans la compter deux fois.
  const surBulletin = (data, employeeId) => (data.payslips || []).some(p => p.employeeId === employeeId && (p.bonuses || []).some(b => b && b.conges));
  function lignesDuSolde(data, employeeId, dateIso) {
    const ic = indemniteConges(data, employeeId, dateIso);
    const lic = indemniteLicenciement(data, employeeId, dateIso);
    return [
      { label: 'Salaire du mois en cours (s\'il n\'est pas sur un bulletin)', amount: 0 },
      surBulletin(data, employeeId)
        ? { label: `Indemnité de congés non pris (${String(round3(ic.jours)).replace('.', ',')} jour${ic.jours >= 2 ? 's' : ''}) : sur son dernier bulletin`, amount: 0 }
        : { label: `Indemnité de congés non pris (${String(round3(ic.jours)).replace('.', ',')} jour${ic.jours >= 2 ? 's' : ''})`, amount: ic.montant, cle: 'conges' },
      { label: 'Indemnité de préavis', amount: 0 },
      lic ? { label: lic.label, amount: lic.montant, cle: 'licenciement' } : { label: 'Indemnité de fin de contrat', amount: 0 }
    ];
  }
  // (plateforme) 1.256.0 — l'indemnité de LICENCIEMENT : seulement quand le motif de sortie est un licenciement. Les jours
  // de salaire par année d'ancienneté viennent des réglages (0 par défaut : la ligne se dit, à zéro, et dit où se règle le
  // barème) ; les années comptent les mois commencés au douzième (3 ans et 7 mois : 3,58). Le salaire d'un jour est celui de
  // l'indemnité de congés (le dernier bulletin). À VÉRIFIER avec le comptable : le barème du Code du travail et de la
  // convention, les exclusions (faute grave), le plafond.
  function indemniteLicenciement(data, employeeId, dateIso) {
    const e = (data.employees || []).find(x => x.id === employeeId) || {};
    if (e.sortieMotif !== 'licenciement') return null;
    const s = baremesPaie((data && data.payrollSettings) || {});
    const jpa = Number(s.indemniteJoursParAn) || 0;
    const fin = String(e.endDate || dateIso || jourDeLInstant(Date.now()));
    const ans = anneesAnciennete(e, fin);
    let mois = 0;
    if (e.hireDate) { const m = (Number(fin.slice(0, 4)) - Number(e.hireDate.slice(0, 4))) * 12 + Number(fin.slice(5, 7)) - Number(e.hireDate.slice(5, 7)) - (fin.slice(8, 10) < e.hireDate.slice(8, 10) ? 1 : 0); mois = Math.max(0, m - ans * 12); }
    // (1.390.87, revue indépendante CALCP-5) L'ancienneté se compte en fraction exacte (3 ans et 8 mois = 3 + 8/12), sur le
    // salaire d'un jour non arrondi, et le montant s'arrondit une fois : l'ancienneté arrondie au centième d'année donnait
    // 367,000 pour 366,667, et l'écart changeait de sens d'un mois à l'autre. L'écran garde l'ancienneté au centième.
    const exactes = ans + mois / 12;
    const annees = Math.round(exactes * 100) / 100;
    const ic = indemniteConges(data, employeeId, dateIso);
    const montant = jpa > 0 ? round3(ic.journalierExact * jpa * exactes) : 0;
    const v = n => String(n).replace('.', ',');
    return { jpa, annees, journalier: ic.journalier, montant,
      label: jpa > 0 ? `Indemnité de licenciement (${v(jpa)} j × ${v(annees)} an${annees >= 2 ? 's' : ''})` : 'Indemnité de licenciement (barème à régler dans les réglages de la paie)' };
  }

  // ---------- le pointage (plateforme, 1.60.0) ----------
  // (plateforme) 1.69.0 — déménagé de core.js dans le moteur commun : le Cabinet pointe aussi les salariés d'un dossier,
  // et une copie diverge. L'exception à la règle de ce fichier (une fonction qui prend `data` reste dans core.js) : ces
  // fonctions ne lisent de `data` que la paie (`employees`, `leaves`, `timesheets`, `payrollSettings`), que l'entreprise y
  // tient et que le Cabinet compose dans la même forme. core.js les reprend telles quelles.
  // Une case par salarié et par jour. Les codes : P présent, D demi-journée (la moitié non payée), A absent non payé,
  // C congé payé, M maladie, F férié, R repos ; « - » hors contrat (avant l'entrée, après la sortie), qui ne se pointe
  // pas. Une maladie et un férié sont payés, comme les congés de la v10 (`leaveIsPaid`). À VÉRIFIER avec le comptable.
  const CODES_POINTAGE = [['P', 'Présent'], ['D', 'Demi-journée'], ['A', 'Absent, non payé'], ['C', 'Congé payé'],
    ['M', 'Maladie'], ['F', 'Jour férié'], ['R', 'Repos']];
  // Un jour de repos de la semaine se pointe « Repos », ou « Présent » s'il a été travaillé (ses heures se paient en
  // heures supplémentaires) : il n'est ni payé ni retiré du mois complet.
  const CODES_REPOS = ['R', 'P'];
  const libellePointage = code => code === '-' ? 'Hors contrat' : (CODES_POINTAGE.find(x => x[0] === code) || [, code])[1];
  // (16 § 10.1, urgence 2) Un objet par salarié et par mois, sous un identifiant qui en découle : deux postes qui ouvrent le
  // même mois écrivent le même objet, et le serveur le dit (un conflit, que la fusion rassemble case par case) au lieu d'en
  // garder deux dont un seul se lit.
  const idPointage = (employeeId, year, month) => `pt-${employeeId}-${Number(year)}-${String(Number(month)).padStart(2, '0')}`;
  const pointageEnregistre = (data, employeeId, year, month) => (data.timesheets || [])
    .find(t => t.employeeId === employeeId && Number(t.year) === Number(year) && Number(t.month) === Number(month)) || null;
  // La grille d'un mois : ce qui a été pointé à la main, sinon le congé ou l'absence saisis, sinon le calendrier (le
  // repos de la semaine des barèmes). Les jours payés suivent la règle du bulletin : le mois complet des barèmes (26),
  // moins les jours ouvrables hors contrat, moins les absences non payées.
  // (1.257.0) L'équipe d'un salarié (ses horaires, ses jours de travail) ; sans équipe, les horaires de l'entreprise.
  // (1.390.457) Avec un jour (`iso`), son équipe CE jour-là, à ses heures de ce jour-là : un changement d'équipe se date
  // (`equipesDatees`, compta-semaine.js), et une équipe qui change d'heures garde les anciennes. Changer Karim d'équipe le 20 effaçait
  // sa majoration de nuit du 1er au 19.
  function equipeDe(settings, employee, iso) {
    const L = Array.isArray(settings && settings.equipes) ? settings.equipes : [];
    const H = iso && employee && Array.isArray(employee.equipesDatees) ? employee.equipesDatees.filter(x => x && x.des).sort((a, b) => a.des.localeCompare(b.des)) : [];
    const vus = H.filter(x => x.des <= iso), id = vus.length ? vus[vus.length - 1].equipe : H.length ? H[0].avant : employee && employee.equipeId;
    const q = (id && L.find(x => x && x.id === id)) || null, v = q && iso ? valableLe(q.avant, iso) : null;
    return v ? { ...q, debut: v.debut, fin: v.fin, pause: v.pause, jours: v.jours, auPlanning: !!v.auPlanning } : q;
  }
  // Les jours de l'entreprise, ce jour-là : { offDays, auPlanning }.
  const entrepriseLe = (settings, iso) => (iso && valableLe(settings && settings.joursAvant, iso)) || settings || {};
  function joursReposDe(settings, employee, iso) {
    const q = equipeDe(settings, employee, iso);
    if (q && Array.isArray(q.jours) && q.jours.length) return [0, 1, 2, 3, 4, 5, 6].filter(i => !q.jours.includes(i));
    const off = entrepriseLe(settings, iso).offDays;
    return Array.isArray(off) ? off : [0];
  }
  function ferieDu(settings, iso) {
    return (Array.isArray(settings && settings.feries) ? settings.feries : []).find(f => f && f.date === iso) || null;
  }
  function pointageDuMois(data, employee, year, month) {
    const s = baremesPaie((data && data.payrollSettings) || {});
    const total = Number(s.workedDays) || 26;
    const premier = `${year}-${String(month).padStart(2, '0')}-01`;
    const t = pointageEnregistre(data, employee.id, year, month);
    const conges = (data.leaves || []).filter(l => l.employeeId === employee.id && congeRetenu(l));
    const jours = [];
    for (let d = 1; d <= daysInMonth(year, month); d++) {
      const iso = ajouterJoursIso(premier, d - 1);
      const wd = new Date(iso + 'T00:00:00Z').getUTCDay(), hc = horsContrat(employee, iso), l0 = conges.find(x => x.from <= iso && iso <= x.to) || null;
      // (1.390.457) Ce qu'il devait faire ce jour-là (compta-semaine.js) : rien, c'est un repos. Hors contrat, ou en congé sur une semaine
      // que personne n'a encore remplie, ses jours de travail ordinaires : un congé sans solde s'y compte, le prorata aussi.
      const pv = prevuDuJour(data, employee, iso, s, t), repos = hc || (pv.source === 'aPoser' && l0) ? joursReposDe(s, employee, iso).includes(wd) : !pv.blocs.length;
      let code = repos ? 'R' : 'P', source = 'calendrier';
      if (hc) code = '-';
      else {
        const l = code === 'P' ? l0 : null;
        if (l) { code = !(l.paid != null ? l.paid : leaveIsPaid(l.kind)) ? 'A' : l.kind === 'maladie' ? 'M' : 'C'; source = 'conge'; }
        // (1.257.0) Un férié de la liste se pose de lui-même sur un jour de travail, comme un congé saisi.
        const fe = code === 'P' && pv.source !== 'pose' ? ferieDu(s, iso) : null;   // posé exprès ce jour-là : il vient
        if (fe) { code = 'F'; source = 'ferie'; }
        const o = t && t.jours ? t.jours[String(d)] : null;
        if (o && CODES_POINTAGE.some(x => x[0] === o)) { code = o; source = 'pointe'; }
      }
      const rm = t && t.retards ? Math.max(0, Math.round(Number(t.retards[String(d)]) || 0)) : 0;
      // Le retard noté à la main gagne ; sinon celui que lit la pointeuse (l'arrivée après le début du planning).
      const pb = passagesDuJour(data, employee, iso, s, t).mn.length > 0;
      const rb = !rm && code === 'P' && pb ? (journeeBadges(data, employee, iso) || {}).retard || 0 : 0;
      const rt = rm || rb;
      // (1.390.457) Ce que ses heures notées disent (`faits`), et le temps prévu quand ses heures sont connues : ce qui paie un salarié à l'heure.
      const F = code === 'P' || code === 'D' ? faitsDuJour(t, d) : null, x = F ? ecartsDuJour(pv.blocs, F) : null, manque = code === 'D' && !!x && x.absents > 0;
      const mn = pv.blocs.length && pv.blocs.every(b => b.minutes != null) ? pv.blocs.reduce((a, b) => a + (manque && F[b.h] && F[b.h].absent ? 0 : minutesPayees(s, employee, iso, b)), 0) : null;
      jours.push({ jour: d, iso, wd, code, source, repos, ...(mn != null ? { mn } : {}), ...(manque ? { manque } : {}), ...(x && x.tot ? { tot: x.tot } : {}), ...(x && x.plus ? { plus: x.plus } : {}), ...(rt ? { retard: rt } : {}), ...(rb ? { retardBadge: true } : {}), ...(pb ? { badge: true } : {}), ...(code === 'F' && ferieDu(s, iso) ? { ferie: ferieDu(s, iso).nom || '' } : {}) });
    }
    const retards = jours.reduce((a, j) => a + (j.retard || 0), 0);
    // Une absence ne se compte que sur un jour ouvrable : le repos de la semaine n'est pas payé en plus, il ne se retire
    // pas non plus (poserPointage n'y pose que « Repos » ou « Présent »).
    const absences = round3(jours.reduce((a, j) => a + (j.repos ? 0 : j.code === 'A' ? 1 : j.code === 'D' ? 0.5 : 0), 0));
    const hors = Math.min(total, jours.filter(j => j.code === '-' && !j.repos).length);
    const payes = round3(Math.max(0, total - hors - absences));
    const hs = {};
    Object.keys((t && t.hs) || {}).forEach(k => { const h = round3(Number(t.hs[k]) || 0); if (h > 0) hs[k] = h; });
    return { jours, absences, payes, total, hs, retards, pointe: !!t && !planSeul(t) };
  }
  // (1.257.0) LA POINTEUSE. Son fichier (texte ou tableur) : une ligne par passage, « badge ; date ; heure » (séparés par
  // ; , une tabulation ou des espaces ; la date en JJ/MM/AAAA ou AAAA-MM-JJ ; l'heure en HH:MM, les secondes ignorées).
  // Une ligne qu'on ne sait pas lire se compte, sans rien deviner.
  function lireBadges(texte) {
    const passages = [];
    let illisibles = 0;
    String(texte || '').split(/\r?\n/).forEach(l0 => {
      const l = l0.trim();
      if (!l) return;
      const m = /^"?([A-Za-z0-9-]{1,20})"?[\s;,\t]+"?(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})"?[\sT;,\t]+"?(\d{1,2})[:h](\d{2})(?::\d{2})?/.exec(l)
        || /^"?([A-Za-z0-9-]{1,20})"?[\s;,\t]+"?(\d{4})-(\d{2})-(\d{2})"?[\sT;,\t]+"?(\d{1,2})[:h](\d{2})(?::\d{2})?/.exec(l);
      if (!m) { if (!/badge|matricule|date|heure/i.test(l)) illisibles++; return; }
      const iso = m[4].length === 4 ? `${m[4]}-${m[3].padStart(2, '0')}-${m[2].padStart(2, '0')}` : `${m[2]}-${m[3]}-${m[4]}`;
      const hh = Number(m[5]), mi = Number(m[6]);
      if (hh > 23 || mi > 59 || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(iso)) { illisibles++; return; }
      passages.push({ badge: m[1].replace(/^0+(?=\d)/, ''), iso, heure: `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}` });
    });
    return { passages, illisibles };
  }
  const minutesDe = hm => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  // Ce qu'un import ferait, sans rien écrire (`ecrire` faux), ou l'écrit : chaque passage va au salarié dont la fiche porte
  // ce n° de badge ; un jour garde sa première et sa dernière heure ; un passage déjà importé s'ignore. Les cases pointées à
  // la main ne bougent pas : les badges se gardent à côté (`timesheet.badges`).
  function importerBadges(data, passages, ecrire) {
    const norm = b => String(b || '').trim().replace(/^0+(?=\d)/, '');
    const parBadge = new Map((data.employees || []).filter(e => norm(e.badge)).map(e => [norm(e.badge), e]));
    const r = { lus: passages.length, rattaches: 0, deja: 0, inconnus: [], jours: 0, du: '', au: '' };
    const groupes = new Map();
    passages.forEach(p => {
      const e = parBadge.get(norm(p.badge));
      if (!e) { if (!r.inconnus.includes(p.badge)) r.inconnus.push(p.badge); return; }
      r.rattaches++;
      if (!r.du || p.iso < r.du) r.du = p.iso; if (!r.au || p.iso > r.au) r.au = p.iso;
      const k = `${e.id}|${p.iso}`; if (!groupes.has(k)) groupes.set(k, { e, iso: p.iso, h: [] }); groupes.get(k).h.push(p.heure);
    });
    groupes.forEach(({ e, iso, h }) => {
      const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = String(Number(iso.slice(8, 10)));
      let t = pointageEnregistre(data, e.id, y, m);
      const avant = t && t.badges && t.badges[d] ? t.badges[d] : null;
      const vus = new Set(avant ? avant.h || [] : []);
      const neufs = [...new Set(h)].filter(x => !vus.has(x));
      r.deja += h.length - neufs.length;
      if (!neufs.length) return;
      r.jours++;
      if (!ecrire) return;
      if (!t) { if (!Array.isArray(data.timesheets)) data.timesheets = []; t = { id: idPointage(e.id, y, m), employeeId: e.id, year: y, month: m, jours: {}, hs: {} }; data.timesheets.push(t); }
      t.badges = t.badges || {};
      const tout = [...vus, ...neufs].sort();
      t.badges[d] = { h: tout, ...(avant && avant.sortieMain ? { sortieMain: avant.sortieMain } : {}), ...(avant && avant.entreeMain ? { entreeMain: avant.entreeMain } : {}) };
    });
    return r;
  }
  // (1.390.456) LES PASSAGES D'UNE JOURNÉE DE TRAVAIL. Le fichier de la pointeuse se garde comme il arrive, au jour du calendrier ;
  // la journée de travail, elle, peut finir le lendemain : l'équipe de nuit (22:00 – 6:00) badge sa sortie au matin d'après, un
  // service du soir déborde à 1 h. Rangée au calendrier, une nuit se lisait « arrivé à 6:00, parti à 22:00 » : 16 heures au lieu
  // de 8. La coupe tombe au milieu de ses heures de repos (`coupeEntre`, sur ses horaires de la veille, du jour et du lendemain) ; sans
  // horaire connu, à minuit, comme avant. Les minutes comptent
  // depuis minuit du jour où l'on prend son poste (1:00 le lendemain : 1500). Deux passages à moins de trois minutes n'en font
  // qu'un : on badge parfois deux fois. Une sortie du matin sans l'entrée de la veille se dit à part (`seule`).
  const MEME_PASSAGE = 3;
  const heureDe = mn => `${String(Math.floor((mn % 1440) / 60)).padStart(2, '0')}:${String(mn % 60).padStart(2, '0')}`;
  function passagesDuJour(data, employee, iso, s0, t0) {
    const du = (jour, t) => { const x = t && t.badges ? t.badges[String(Number(jour.slice(8, 10)))] : null; return x || null; };
    const mois = jour => pointageEnregistre(data, employee.id, Number(jour.slice(0, 4)), Number(jour.slice(5, 7)));
    const t = t0 === undefined ? mois(iso) : t0, b = du(iso, t), hier = ajouterJoursIso(iso, -1), apres = ajouterJoursIso(iso, 1);
    const tH = hier.slice(0, 7) === iso.slice(0, 7) ? t : mois(hier), tA = apres.slice(0, 7) === iso.slice(0, 7) ? t : mois(apres), bH = du(hier, tH), bA = du(apres, tA);
    if (!b && !bH && !bA) return { mn: [], seule: null, attendus: [], b: null };
    const s = s0 || baremesPaie((data && data.payrollSettings) || {}), attendus = attendusLe(data, employee, iso, s, t);
    const coupe = coupeEntre(attendusLe(data, employee, hier, s, tH), attendus), suite = coupeEntre(attendus, attendusLe(data, employee, apres, s, tA));
    const lire = x => ((x && x.h) || []).map(minutesDe).filter(mn => mn != null);
    const ici = lire(b).filter(mn => mn >= coupe && mn < suite + 1440);
    const veille = coupe < 0 ? lire(bH).filter(mn => mn >= coupe + 1440).map(mn => mn - 1440) : [], demain = suite > 0 ? lire(bA).filter(mn => mn < suite).map(mn => mn + 1440) : [];
    const tous = [...veille, ...ici, ...demain].sort((x, y) => x - y), mn = [];
    tous.forEach(x => { if (!mn.length || x - mn[mn.length - 1] >= MEME_PASSAGE) mn.push(x); });
    // Rien ce jour-là, qu'une sortie au matin du lendemain : l'entrée manque, et ce n'est pas une journée lue. Deux passages au
    // matin du lendemain, si : il a pris sa nuit en retard, après minuit.
    return ici.length || veille.length || mn.length > 1 ? { mn, seule: null, attendus, b } : { mn: [], seule: mn.length ? mn[mn.length - 1] : null, attendus, b };
  }
  // La journée d'un salarié lue sur ses badges : l'arrivée, le départ (la sortie posée à la main, si le badge l'a oubliée),
  // le temps passé, le retard sur le planning de son équipe et ce qui dépasse le planning. `null` sans badge ce jour-là.
  // (1.390.456) Une entrée, une sortie, une entrée, une sortie : la coupure ne se compte pas (midi et soir au restaurant se
  // lisaient 11 h 30 au lieu de 8 h, le déjeuner badgé au bureau s'ajoutait). `plages` : chaque moment travaillé. Un nombre impair
  // de passages : si le dernier est une sortie (il tombe à la fin de son horaire), c'est celui du milieu qui manque, et le temps va
  // de la première à la dernière heure, comme avant ; sinon la dernière entrée attend sa sortie.
  // (1.390.457) Deux horaires le même jour : chaque moment se compare au sien, et un retard au service du soir se voit. `tot` : parti
  // avant la fin. Une pause qui ne se compte pas se retire quand il ne l'a pas badgée.
  function journeeBadges(data, employee, iso) {
    const s = baremesPaie((data && data.payrollSettings) || {}), P = passagesDuJour(data, employee, iso, s), n = P.mn.length;
    if (!n) return null;
    const { mn, attendus: att, b } = P, debut = att.length ? att[0][0] : null, fin = att.length ? att[att.length - 1][1] : null, a = mn[0], der = mn[n - 1], main = b && b.sortieMain ? minutesDe(b.sortieMain) : null;
    const ouverte = n % 2 === 1 && (n === 1 || (fin != null && der < fin - 120)), plages = [];
    if (n % 2 === 1 && !ouverte) plages.push([a, der]); else for (let i = 0; i + 1 < n; i += 2) plages.push([mn[i], mn[i + 1]]);
    const sortie = !ouverte ? der : main == null ? null : main >= der % 1440 ? main + Math.floor(der / 1440) * 1440 : main + (Math.floor(der / 1440) + 1) * 1440;
    if (ouverte && sortie != null) plages.push([der, sortie]);
    const arrivee = heureDe(a + 1440), depart = sortie == null ? '' : heureDe(sortie);
    const pause = plages.length === 1 && att.length === 1 ? prevuDuJour(data, employee, iso, s).blocs.reduce((x, y) => x + y.pause, 0) : 0;
    const travaille = sortie == null ? null : Math.max(0, plages.reduce((x, [d1, f1]) => x + f1 - d1, 0) - pause);
    const prevu = fin != null ? att.reduce((x, [d1, f1]) => x + f1 - d1, 0) - pause : null;
    const seuil = Math.max(1, Math.round(Number(s.retardMinimum) || 0));
    const enFace = att.length > 1 && plages.length === att.length ? att.map((x, i) => [plages[i], x]) : null;
    const retards = enFace ? enFace.map(([[x], [d1]]) => x - d1) : debut != null ? [a - debut] : [];
    const retard = retards.reduce((x, y) => x + (y >= seuil && y < 240 ? y : 0), 0);
    // Au-delà du planning : ce qui passe la fin prévue (une arrivée en avance ne compte pas), arrondi à l'inférieur au pas
    // réglé (`hsArrondi`, en minutes ; 0 : à la minute).
    const ecarts = enFace ? enFace.map(([[, x], [, f1]]) => x - f1) : fin != null && sortie != null ? [sortie - fin] : [];
    const somme = L => L.reduce((x, y) => x + (y > 0 && y < 720 ? y : 0), 0), apres = somme(ecarts), tot = somme(ecarts.map(x => -x));
    const pas = Math.max(1, Math.round(Number(s.hsArrondi) || 0));
    const au_dela = apres > 0 && apres < 720 ? Math.floor(apres / pas) * pas : 0;
    return { arrivee, depart, sortieMain: ouverte && main != null, travaille, prevu, retard, auDela: au_dela, tot, passages: n, plages, ...(pause ? { pause } : {}), ...(ouverte && sortie == null ? { attend: heureDe(der) } : {}) };
  }
  // À régler avant d'envoyer le pointage d'un mois : une entrée sans sortie (« Mettre la sortie à 11:00 »), et les jours de
  // travail passés sans badge ni rien pour les justifier (ni congé saisi, ni férié, ni case changée à la main) chez ceux qui
  // pointent à la pointeuse. Les jours avant le premier badge importé du mois, ou après le dernier, ne se comptent pas.
  // (1.390.457) Son équipe de CE jour-là pointe à la pointeuse : arrivé au fournil le 20, il ne lui manque aucun badge du 1er au 19.
  const aLaPointeuseLe = (s, employee, iso) => (equipeDe(s, employee, iso) || {}).pointe === 'pointeuse';
  function anomaliesPointage(data, year, month, jourIso) {
    const s = baremesPaie((data && data.payrollSettings) || {});
    const out = [];
    (data.employees || []).forEach(e => {
      const t = pointageEnregistre(data, e.id, year, month);
      const B = t && t.badges ? t.badges : null;
      if (!B || !Object.keys(B).length) return;
      const p = pointageDuMois(data, e, year, month), jours = p.jours.filter(j => j.badge).map(j => j.jour), seules = new Set();
      // (1.390.456) La journée de travail, pas le jour du calendrier : la sortie d'une nuit est au matin du lendemain. Une sortie sans
      // l'entrée de la veille se dit aussi.
      p.jours.forEach(j => {
        if (!j.badge) { const x = passagesDuJour(data, e, j.iso, s, t); if (x.seule != null) { seules.add(j.jour); out.push({ sorte: 'entree', employeeId: e.id, jour: j.jour, sortie: heureDe(x.seule), proposee: x.attendus.length ? heureDe(x.attendus[0][0]) : '' }); } return; }
        const b = journeeBadges(data, e, j.iso); if (!b || !b.attend) return;
        // La fin proposée : celle du moment qu'il venait de commencer.
        const att = attendusLe(data, e, j.iso, s, t), mn = minutesDe(b.attend), fin = att.find(([, f]) => mn < f) || att[att.length - 1];
        out.push({ sorte: 'sortie', employeeId: e.id, jour: j.jour, entree: b.attend, proposee: fin ? heureDe(fin[1]) : '' });
      });
      if (!jours.length) return;
      const sans = p.jours.filter(j => j.jour >= jours[0] && j.jour <= jours[jours.length - 1] && (!jourIso || j.iso <= jourIso) && aLaPointeuseLe(s, e, j.iso)
        && !j.repos && j.code === 'P' && j.source === 'calendrier' && !j.badge && !seules.has(j.jour)).map(j => j.jour);
      if (sans.length) out.push({ sorte: 'sansBadge', employeeId: e.id, jours: sans });
    });
    return out;
  }
  function poserSortie(data, employee, year, month, jour, heure) {
    const t = pointageEnregistre(data, employee.id, year, month), b = t && t.badges ? t.badges[String(jour)] : null;
    if (!b || minutesDe(heure) == null) return false;
    b.sortieMain = heure;
    return true;
  }
  // (1.390.456) L'entrée qu'il a oublié de badger : un passage de plus, posé par toi ce jour-là, que le fichier relu garde.
  function poserEntree(data, employee, year, month, jour, heure) {
    const mn = minutesDe(heure), t = pointageEnregistre(data, employee.id, year, month);
    if (mn == null || !t) return false;
    t.badges = t.badges || {};
    const b = t.badges[String(jour)] || (t.badges[String(jour)] = { h: [] });
    b.h = [...new Set([...(b.h || []), heureDe(mn)])].sort();
    b.entreeMain = heureDe(mn);
    return true;
  }
  // (1.257.0) Un retard, en minutes, sur un jour du mois (0 l'efface). Il se note toujours ; il ne se retient que si le
  // réglage `retenirRetards` le dit.
  function poserRetard(data, employee, year, month, jour, minutes) {
    const naturel = pointageDuMois(data, employee, year, month).jours.find(j => j.jour === Number(jour));
    if (!naturel || naturel.code === '-') return false;
    let t = pointageEnregistre(data, employee.id, year, month);
    const mn = Math.max(0, Math.min(600, Math.round(Number(minutes) || 0)));
    if (!t) {
      if (!mn) return true;
      if (!Array.isArray(data.timesheets)) data.timesheets = [];
      t = { id: idPointage(employee.id, year, month), employeeId: employee.id, year: Number(year), month: Number(month), jours: {}, hs: {} };
      data.timesheets.push(t);
    }
    t.retards = t.retards || {};
    if (mn) t.retards[String(jour)] = mn; else delete t.retards[String(jour)];
    oublierFaits(t, jour, true);
    return true;
  }
  // Poser le code d'un jour : seul ce qui diffère de ce que le calendrier et les congés donneraient se garde. Un jour hors
  // contrat, ou un code qu'un jour de repos ne prend pas, se refuse sans rien écrire.
  function poserPointage(data, employee, year, month, jour, code) {
    if (!CODES_POINTAGE.some(x => x[0] === code)) return false;
    let t = pointageEnregistre(data, employee.id, year, month);
    const garde = t && t.jours ? t.jours[String(jour)] : undefined;
    if (garde !== undefined) delete t.jours[String(jour)];
    const naturel = pointageDuMois(data, employee, year, month).jours.find(j => j.jour === Number(jour));
    if (!naturel || naturel.code === '-' || (naturel.repos && !CODES_REPOS.includes(code))) {
      if (garde !== undefined) t.jours[String(jour)] = garde;
      return false;
    }
    if (!t) {
      if (!Array.isArray(data.timesheets)) data.timesheets = [];
      t = { id: idPointage(employee.id, year, month), employeeId: employee.id, year: Number(year), month: Number(month), jours: {}, hs: {} };
      data.timesheets.push(t);
    }
    t.jours = t.jours || {};
    if (naturel.code !== code) t.jours[String(jour)] = code;
    // (1.271.0) Le « Pourquoi ? » d'une absence s'en va avec elle.
    if (code !== 'A' && code !== 'D' && t.motifs && t.motifs[String(jour)] !== undefined) { delete t.motifs[String(jour)]; if (!Object.keys(t.motifs).length) delete t.motifs; }
    if (code !== 'P' && code !== 'D' && t.heures) delete t.heures[String(jour)];   // (1.390.426) absent, il n'a pas d'heures
    oublierFaits(t, jour);
    return true;
  }
  // Les heures supplémentaires du mois, par majoration (en %).
  function poserHeuresSup(data, employee, year, month, majoration, heures) {
    let t = pointageEnregistre(data, employee.id, year, month);
    if (!t) {
      if (!Array.isArray(data.timesheets)) data.timesheets = [];
      t = { id: idPointage(employee.id, year, month), employeeId: employee.id, year: Number(year), month: Number(month), jours: {}, hs: {} };
      data.timesheets.push(t);
    }
    t.hs = t.hs || {};
    const h = round3(Number(heures) || 0);
    if (h > 0) t.hs[String(majoration)] = h; else delete t.hs[String(majoration)];
    return true;
  }
  // (1.259.0) Les heures sup notées sur UNE journée (« La journée », docs/maquettes/pointage.html) : gardées jour par jour
  // (`timesheet.hsJours`, pour les relire et les défaire), et ajoutées à celles du mois de la même majoration — c'est le
  // total du mois que le bulletin paie (`heuresSupDuMois`). 0 les retire, du jour et du mois ; une autre majoration
  // remplace celle du jour. Jamais négatif : un total du mois retouché à la main plus bas ne descend pas sous zéro.
  function heuresSupDuJour(data, employee, year, month, jour) {
    const t = pointageEnregistre(data, employee.id, year, month), x = t && t.hsJours ? t.hsJours[String(jour)] : null;
    return x && Number(x.heures) > 0 ? { majoration: Number(x.majoration), heures: round3(Number(x.heures)) } : null;
  }
  function poserHeuresSupDuJour(data, employee, year, month, jour, majoration, heures) {
    const naturel = pointageDuMois(data, employee, year, month).jours.find(j => j.jour === Number(jour));
    if (!naturel || naturel.code === '-') return false;
    const h = round3(Math.max(0, Number(heures) || 0)), maj = Number(majoration);
    if (h > 0 && !(maj > 0)) return false;
    let t = pointageEnregistre(data, employee.id, year, month);
    if (!t) {
      if (!h) return true;
      if (!Array.isArray(data.timesheets)) data.timesheets = [];
      t = { id: idPointage(employee.id, year, month), employeeId: employee.id, year: Number(year), month: Number(month), jours: {}, hs: {} };
      data.timesheets.push(t);
    }
    t.hs = t.hs || {}; t.hsJours = t.hsJours || {};
    const avant = t.hsJours[String(jour)];
    const ajouter = (k, d) => { const v = round3(Math.max(0, (Number(t.hs[String(k)]) || 0) + d)); if (v > 0) t.hs[String(k)] = v; else delete t.hs[String(k)]; };
    if (avant && Number(avant.heures) > 0) ajouter(avant.majoration, -Number(avant.heures));
    if (h > 0) { t.hsJours[String(jour)] = { majoration: maj, heures: h }; ajouter(maj, h); } else delete t.hsJours[String(jour)];
    oublierFaits(t, jour, true);
    return true;
  }
  const majorationsHs = s => [s && s.hsMaj1, s && s.hsMaj2, s && s.hsMaj3].map(Number).filter(x => x > 0);
  // (1.274.0, audit du 04/11/2026, G09) Les heures d'un mois complet DE CE SALARIÉ : celles du réglage pour un temps plein ;
  // pour un temps partiel (heures par semaine sur sa fiche), celles de son contrat, sur 52 semaines rapportées au mois
  // (24 h par semaine : 104 h). Son brut est celui de ces heures : l'heure sup, la retenue d'un retard et l'heure de nuit
  // se valorisent sur elles. À VÉRIFIER avec le comptable : les heures complémentaires d'un temps partiel et leur majoration.
  function heuresDuMoisDe(s, employee) {
    const h = Number(employee && employee.weeklyHours) || 0;
    return h > 0 ? round3(h * 52 / 12) : (Number(s && s.heuresMois) || 0);
  }
  // (1.390.426) PAYÉ À LA JOURNÉE OU À L'HEURE (docs/paie.md). La fiche porte `payeAu` (« jour », « heure » ; rien : au mois) et
  // `taux`, le prix d'un jour ou d'une heure. `grossSalary` y garde l'ÉQUIVALENT d'un mois complet : une prévision, un coût, un
  // salaire d'un jour de congé se calculent comme avant. Le brut du mois, lui, est le taux fois ce que le pointage compte.
  const PAYES_AU = [['mois', 'Au mois'], ['jour', 'À la journée'], ['heure', 'À l\'heure']];
  const payeAuTemps = e => !!e && (e.payeAu === 'jour' || e.payeAu === 'heure') && Number(e.taux) > 0;
  // Un taux fois un nombre, en millièmes entiers : le serveur refait la même multiplication, au millime.
  const fois3 = (a, b) => Math.floor((Math.round(Number(a) * 1000) * Math.round(Number(b) * 1000) + 500) / 1000) / 1000;
  // Les heures d'une journée de ce salarié : sa semaine (son contrat, ou les heures d'un mois complet) sur ses jours de travail.
  function heuresDUnJour(s, employee, iso) {
    const semaine = Number(employee && employee.weeklyHours) || (Number(s && s.heuresMois) || 0) * 12 / 52;
    const jours = 7 - new Set(joursReposDe(s, employee, iso)).size;
    return jours > 0 ? Math.round(semaine / jours * 100) / 100 : 0;
  }
  // Ce qu'un mois complet donnerait à ce taux : les jours d'un mois complet, ou ses heures.
  const equivalentMensuel = (s, employee) => (payeAuTemps(employee)
    ? fois3(employee.taux, employee.payeAu === 'jour' ? Number(s && s.workedDays) || 26 : heuresDuMoisDe(s, employee)) : round3(Number(employee && employee.grossSalary) || 0));
  // Ce mois est-il pointé pour ce salarié ? Oui s'il a sa grille, si le mois est validé, ou si une de ses journées l'est : un jour où
  // tout le monde est là se valide sans rien poser dans la grille (sauf pour qui pointe par badge : sans badge, rien ne le dit là).
  const moisValide = (d, ym) => (d.pointageVersions || []).some(v => v && v.ym === ym) && !(d.pointageOuverts || []).includes(ym);
  function moisPointe(data, employee, year, month) {
    const d = data || {}, ym = `${year}-${String(month).padStart(2, '0')}`, s = baremesPaie(d.payrollSettings || {});
    return !!pointageFait(d, employee.id, year, month) || moisValide(d, ym)
      || (Array.isArray(d.joursValides) ? d.joursValides : []).some(x => x && !x.rouvertLe && String(x.iso).slice(0, 7) === ym && !aLaPointeuseLe(s, employee, x.iso));
  }
  // Ce que le pointage d'un mois fait payer : le nombre de jours, le nombre d'heures, et d'où ils viennent. Une demi-journée
  // compte pour la moitié, une absence pour rien, un congé payé et un férié payé pour une journée. Un jour de repos travaillé
  // compte, sauf si ses heures sont notées en heures supplémentaires (elles se paient là). À l'heure : les heures tapées sur le
  // jour (`timesheet.heures`), sinon celles de son horaire de ce jour-là, posé pour lui ou celui de son équipe (`mn` : un samedi matin vaut
  // quatre heures, une garde vingt-quatre), sinon celles d'une journée moyenne ; moins le retard et le départ en avance.
  function tempsPaye(data, employee, year, month, p0) {
    if (!payeAuTemps(employee)) return null;
    const s = baremesPaie((data && data.payrollSettings) || {}), p = p0 || pointageDuMois(data, employee, year, month);
    const t = pointageEnregistre(data, employee.id, year, month), hj = heuresDUnJour(s, employee);
    const tapees = (t && t.heures) || {}, sup = (t && t.hsJours) || {};
    const d = { travailles: 0, repos: 0, conges: 0, feries: 0, maladie: 0, feriesNonPayes: 0, maladieNonPayee: 0, absences: 0, retards: 0 };
    let jours = 0, heures = 0;
    // Un congé de maladie que l'entreprise a dit payé l'est, quoi que dise le réglage.
    const malade = iso => s.maladieAuTemps || (data.leaves || []).some(l => l.employeeId === employee.id && congeRetenu(l) && l.kind === 'maladie' && l.paid === true && l.from <= iso && iso <= l.to);
    const compter = (part, h) => { jours += part; heures += h; };
    p.jours.forEach(j => {
      const k = String(j.jour);
      if (!j.repos) d.absences += j.code === 'A' ? 1 : j.code === 'D' ? 0.5 : 0;
      if (j.code === 'P' || j.code === 'D') {
        if (j.repos && sup[k] && Number(sup[k].heures) > 0) return;
        const part = j.code === 'D' ? 0.5 : 1;
        let h = j.mn != null ? j.mn / 60 * (j.code === 'D' && !j.manque ? 0.5 : 1) : hj * part;
        if (tapees[k] !== undefined) h = Number(tapees[k]) || 0;
        else if (j.code === 'P' || j.manque) {
          const b = j.badge && !faitsDuJour(t, j.jour) ? journeeBadges(data, employee, j.iso) : null;
          if (b && b.prevu == null && b.travaille != null) h = Math.min(h, b.travaille / 60);
          h -= ((j.retard || 0) + (b ? b.tot : j.tot || 0)) / 60;
          // Resté plus longtemps sans majoration réglée : à l'heure, ces heures se paient au prix normal plutôt que de se perdre.
          if (employee.payeAu === 'heure' && j.plus && !(sup[k] && Number(sup[k].heures) > 0)) h += j.plus / 60;
          if (employee.payeAu === 'heure') d.retards += j.retard || 0;
        }
        d.travailles += part; if (j.repos) d.repos += part;
        compter(part, Math.max(0, h));
      } else if (j.code === 'C') { d.conges++; compter(1, hj); }
      else if (j.code === 'F') { const f = ferieDu(s, j.iso); if (f && f.paye === false) d.feriesNonPayes++; else { d.feries++; compter(1, hj); } }
      else if (j.code === 'M') { if (malade(j.iso)) { d.maladie++; compter(1, hj); } else d.maladieNonPayee++; }
    });
    const j3 = round3(jours), h3 = Math.round(heures * 100) / 100;
    return { unite: employee.payeAu, taux: round3(Number(employee.taux)), nombre: employee.payeAu === 'jour' ? j3 : h3, jours: j3, heures: h3, heuresParJour: hj, detail: d, pointe: p.pointe || moisPointe(data, employee, year, month) };
  }
  // Les heures travaillées un jour, tapées à la main ('' les efface : la journée reprend celles de son horaire).
  function poserHeures(data, employee, year, month, jour, heures) {
    const naturel = pointageDuMois(data, employee, year, month).jours.find(j => j.jour === Number(jour));
    if (!naturel || naturel.code === '-') return false;
    const vide = heures === '' || heures == null, h = Math.round(Math.max(0, Math.min(24, Number(heures) || 0)) * 100) / 100;
    let t = pointageEnregistre(data, employee.id, year, month);
    if (!t) {
      if (vide) return true;
      if (!Array.isArray(data.timesheets)) data.timesheets = [];
      t = { id: idPointage(employee.id, year, month), employeeId: employee.id, year: Number(year), month: Number(month), jours: {}, hs: {} };
      data.timesheets.push(t);
    }
    t.heures = t.heures || {};
    if (vide) delete t.heures[String(jour)]; else t.heures[String(jour)] = h;
    return true;
  }
  // Le prix de `heures` à `pct` pour cent du taux horaire : le brut du mois sur les heures d'un mois complet, le taux à l'heure
  // tel quel, le taux d'un jour sur les heures de sa journée.
  function prixDesHeures(s, employee, heures, pct) {
    if (payeAuTemps(employee)) {
      const base = employee.payeAu === 'heure' ? 1 : heuresDUnJour(s, employee);
      return base > 0 ? round3(round3(Number(employee.taux)) * heures * pct / 100 / base) : 0;
    }
    const heuresMois = heuresDuMoisDe(s, employee);
    return heuresMois > 0 ? round3(round3(Number(employee && employee.grossSalary) || 0) * heures * pct / 100 / heuresMois) : 0;
  }
  // Ce que vaut une journée : le taux, ou les heures d'une journée au taux de l'heure ; au mois, le brut sur les jours d'un mois complet.
  function prixDUneJournee(s, employee) {
    if (payeAuTemps(employee)) return employee.payeAu === 'jour' ? round3(Number(employee.taux)) : fois3(employee.taux, heuresDUnJour(s, employee));
    return round3((Number(employee && employee.grossSalary) || 0) / (Number(s && s.workedDays) || 26));
  }
  // Un changement de salaire daté : l'entrée de ce mois remplacée, ce qui valait avant gardé, et la fiche remise au dernier état
  // connu. `neuf` : { grossSalary, payeAu, taux } ; `plus` : ce que l'écran ajoute (le jour où c'est noté, l'augmentation en lot).
  function poserSalaire(employee, des, neuf, plus) {
    const tous = (Array.isArray(employee.salaires) ? employee.salaires : []).filter(Boolean), H = tous.filter(x => x.des !== des), refait = tous.find(x => x.des === des);
    // Refait pour le même mois : « avant » reste ce qu'il gagnait avant le premier des deux (sinon les mois d'avant prenaient
    // le salaire corrigé).
    const av = refait && !H.some(x => x.des < des) ? { grossSalary: refait.avant, payeAu: refait.payeAuAvant, taux: refait.tauxAvant }
      : employeAuMois({ ...employee, salaires: H }, Number(des.slice(0, 4)), Number(des.slice(5, 7)));
    H.push({ des, brut: round3(Number(neuf.grossSalary) || 0), avant: round3(Number(av.grossSalary) || 0) || round3(Number(employee.grossSalary) || 0),
      ...(payeAuTemps(neuf) ? { payeAu: neuf.payeAu, taux: round3(Number(neuf.taux)) } : {}), ...(payeAuTemps(av) ? { payeAuAvant: av.payeAu, tauxAvant: av.taux } : {}), ...(plus || {}) });
    employee.salaires = H.sort((a, b) => a.des.localeCompare(b.des));
    const fin = employeAuMois(employee, 9999, 12);
    employee.grossSalary = fin.grossSalary;
    ['payeAu', 'taux'].forEach(k => { if (payeAuTemps(fin)) employee[k] = fin[k]; else delete employee[k]; });
    return employee;
  }
  // La saisie d'un bulletin payé au temps, dans les termes du calcul : le brut est le taux fois le nombre, aucune absence ne s'en
  // retire (un jour non travaillé n'est pas compté), et `workedDays` dit les jours payés, que la déclaration CNSS reprend. Un
  // mois qui n'est pas pointé donne le calendrier et le dit (`aConfirmer`) : l'écran demande le nombre avant d'établir.
  // `nombre` : celui tapé à la main sur le bulletin.
  function saisieAuTemps(data, employee, year, month, nombre) {
    const st = baremesPaie((data && data.payrollSettings) || {}), total = Number(st.workedDays) || 26, p = pointageDuMois(data, employee, year, month);
    // Tapé, il se dit « à la main » quand le pointage en dit un autre, ou quand rien n'est pointé.
    const tp = tempsPaye(data, employee, year, month, p), main = nombre != null && nombre !== '' && (!tp.pointe || round3(Number(nombre) || 0) !== tp.nombre);
    const n = main ? round3(Math.max(0, Number(nombre) || 0)) : tp.nombre;
    const jours = !main ? tp.jours : tp.unite === 'jour' ? n : round3(tp.heures > 0 ? tp.jours * n / tp.heures : tp.heuresParJour > 0 ? n / tp.heuresParJour : 0);
    const gross = fois3(tp.taux, n), vars = variablesDuMois(employee, year, month);
    const ans = primeAncienneteDuMois({ ...employee, grossSalary: gross }, st, year, month, total, total).map(b => ({ label: b.label, amount: b.amount, taxable: true, anciennete: b.anciennete }));
    const auto = tp.pointe ? [...heuresSupDuMois(data, employee, year, month), ...(tp.unite === 'jour' ? retardsDuMois(data, employee, year, month, p) : []), ...heuresDeNuitDuMois(data, employee, year, month, p).lignes] : [];
    return { gross, workedDays: Math.min(31, jours), absentDays: 0, prorata: null,
      temps: { unite: tp.unite, taux: tp.taux, nombre: n, jours, heuresParJour: tp.heuresParJour, ...(main ? { main: true } : { detail: tp.detail }), ...(tp.pointe || main ? {} : { aConfirmer: true }) },
      bonuses: [...primesDuMois(employee, jours, total), ...ans, ...regulsDuMois(employee, year, month, data), ...vars.bonuses, ...auto],
      deductions: [...echeancesDuMois(data, employee.id, year, month), ...saisiesDuMois(data, employee, year, month), ...vars.deductions] };
  }
  // Ce que dit un bulletin payé au temps (« 142,5 heures à 2,667 »), le même sur la pièce imprimée et dans les deux applications.
  // `montant` : comment l'écran écrit un montant.
  function direLeTemps(temps, montant) {
    if (!temps) return '';
    const n = Number(temps.nombre) || 0;
    return `${String(n).replace('.', ',')} ${temps.unite === 'heure' ? 'heure' : 'journée'}${n >= 2 ? 's' : ''} à ${montant(Number(temps.taux) || 0)}`;
  }
  // Et d'où vient ce nombre : ce que le pointage a compté, puis ce qu'il n'a pas compté (une absence, un férié ou une maladie pas payés).
  function direLeDetail(temps) {
    const d = temps && temps.detail; if (!d) return '';
    const n = x => String(x).replace('.', ','), s = x => (Number(x) >= 2 ? 's' : ''), oui = [], non = [];
    if (d.travailles) oui.push(`${n(d.travailles)} journée${s(d.travailles)} travaillée${s(d.travailles)}`);
    if (d.conges) oui.push(`${n(d.conges)} de congé payé`);
    if (d.feries) oui.push(`${n(d.feries)} férié${s(d.feries)} payé${s(d.feries)}`);
    if (d.maladie) oui.push(`${n(d.maladie)} de maladie`);
    if (d.absences) non.push(`${n(d.absences)} jour${s(d.absences)} d'absence`);
    if (d.maladieNonPayee) non.push(`${n(d.maladieNonPayee)} jour${s(d.maladieNonPayee)} de maladie`);
    if (d.feriesNonPayes) non.push(`${n(d.feriesNonPayes)} férié${s(d.feriesNonPayes)}`);
    if (d.retards) non.push(`${n(d.retards)} min de retard`);
    return `${oui.join(', ') || 'aucune journée'}${non.length ? ` ; pas payé : ${non.join(', ')}` : ''}`;
  }
  // Le Cabinet change le prix sur la fiche, sans dire à partir de quel mois : c'est le DERNIER changement daté du client qui se
  // corrige. Laissé à l'ancien prix, le bulletin suivant le reprenait, et la fiche en disait un autre.
  function salairesCorriges(avant, neuf) {
    const L = Array.isArray(avant && avant.salaires) ? avant.salaires.filter(Boolean) : [], a = avant || {}, prix = e => [round3(Number(e.grossSalary) || 0), ...(payeAuTemps(e) ? [e.payeAu, round3(Number(e.taux))] : [])].join('/');
    if (!L.length || prix(a) === prix(neuf)) return L;
    const d = L.reduce((x, y) => (String(y.des) > String(x.des) ? y : x));
    return L.map(x => {
      if (x !== d) return x;
      const { payeAu, taux, ...reste } = x; void payeAu; void taux;
      return { ...reste, brut: round3(Number(neuf.grossSalary) || 0), ...(payeAuTemps(neuf) ? { payeAu: neuf.payeAu, taux: round3(Number(neuf.taux)) } : {}) };
    });
  }
  Object.assign(ajoutsDesModules, { direLeTemps, direLeDetail, salairesCorriges, PAYES_AU, payeAuTemps, heuresDUnJour, equivalentMensuel, tempsPaye, poserHeures, saisieAuTemps, poserEntree, prixDUneJournee, prixDesHeures, poserSalaire, brutAuTemps: fois3, congePaye, absencesNotees });
  // Une prime imposable par majoration : le brut de la fiche divisé par les heures d'un mois complet, majoré.
  function heuresSupDuMois(data, employee, year, month) {
    const s = baremesPaie((data && data.payrollSettings) || {});
    const t = pointageEnregistre(data, employee.id, year, month);
    if (!t || !t.hs || !(heuresDuMoisDe(s, employee) > 0)) return [];
    const pct = n => String(n).replace('.', ',');
    return majorationsHs(s).filter(x => Number(t.hs[String(x)]) > 0).map(x => {
      const h = round3(Number(t.hs[String(x)]));
      return { label: `Heures supplémentaires : ${pct(h)} h à +${pct(x)} %`, amount: prixDesHeures(s, employee, h, 100 + x), taxable: true, hs: x, heures: h };
    }).filter(b => b.amount > 0);
  }
  // Ce que le pointage change à une saisie de bulletin : les absences non payées, les primes au jour (sur les jours
  // payés), les heures supplémentaires (celles d'avant s'en vont). Le reste de la saisie ne bouge pas.
  // (1.258.0) La retenue des retards du mois, quand le réglage `retenirRetards` le dit (éteint par défaut ; À VÉRIFIER : ce
  // qui peut se retenir) : les minutes du mois au taux horaire de la fiche (le brut divisé par les heures d'un mois
  // complet, comme les heures sup), en une ligne imposable négative : le brut baisse, la CNSS et l'impôt suivent.
  function retardsDuMois(data, employee, year, month, p) {
    const s = baremesPaie((data && data.payrollSettings) || {});
    const heuresMois = heuresDuMoisDe(s, employee), mn = Math.round(Number((p || pointageDuMois(data, employee, year, month)).retards) || 0);
    if (!s.retenirRetards || !(heuresMois > 0) || !(mn > 0)) return [];
    const montant = payeAuTemps(employee) ? prixDesHeures(s, employee, mn / 60, 100) : round3(round3(Number(employee.grossSalary) || 0) * mn / 60 / heuresMois);
    return montant > 0 ? [{ label: `Retenue pour retards : ${mn} min`, amount: -montant, taxable: true, retard: true, minutes: mn }] : [];
  }
  // (1.258.0) Les heures de nuit du mois : chaque jour travaillé (présent), de l'arrivée au départ lus sur les badges, ou,
  // sans badge, l'horaire de son équipe ; ce qui tombe dans la plage de nuit réglée (elle peut passer minuit). Sans plage
  // réglée, rien. La majoration réglée en fait une prime imposable : le brut de la fiche divisé par les heures d'un mois
  // complet, fois les heures de nuit, fois la majoration (l'heure elle-même est déjà dans le salaire).
  function heuresDeNuitDuMois(data, employee, year, month, p) {
    const s = baremesPaie((data && data.payrollSettings) || {});
    const ns = minutesDe(s.nuitDebut), ne = minutesDe(s.nuitFin);
    if (ns == null || ne == null || ns === ne) return { minutes: 0, lignes: [], reglee: false };
    const fenetre = [ns, ne > ns ? ne : ne + 1440];
    const t = pointageEnregistre(data, employee.id, year, month);
    const recouvre = (a, d) => [-1440, 0, 1440].reduce((t, k) => t + Math.max(0, Math.min(d, fenetre[1] + k) - Math.max(a, fenetre[0] + k)), 0);
    let minutes = 0;
    for (const j of (p || pointageDuMois(data, employee, year, month)).jours) {
      if ((j.code !== 'P' && !j.manque) || j.repos) continue;
      const F = faitsDuJour(t, j.jour);
      const b = j.badge && !F ? journeeBadges(data, employee, j.iso) : null;
      // (1.390.456) Sur ses badges, chaque moment travaillé : la coupure de l'après-midi, ou d'une nuit, n'est pas une heure de nuit.
      if (b) { if (b.depart) b.plages.forEach(([x, f]) => { minutes += recouvre(x, f); }); continue; }
      // Sans badge, ses horaires de CE jour-là, à ses heures notées ; la pause qui ne se compte pas se retire au prorata.
      prevuDuJour(data, employee, j.iso, s, t).blocs.forEach(x => {
        const f = (F && F[x.h]) || {}, L = x.plages.map(p => p.slice()), der = L.length - 1;
        if (f.absent || !L.length) return;
        if (f.de) L[0][0] += ecartHeures(minutesDe(f.de), L[0][0]);
        if (f.a) L[der][1] += ecartHeures(minutesDe(f.a), L[der][1]);
        const nuit = L.reduce((n, [a, d0]) => n + recouvre(a, d0), 0), tout = L.reduce((n, [a, d0]) => n + d0 - a, 0);
        minutes += x.pause && tout > 0 ? Math.round(nuit * Math.max(0, tout - x.pause) / tout) : nuit;
      });
    }
    const heuresMois = heuresDuMoisDe(s, employee), maj = Number(s.nuitMajoration) || 0, h = round3(minutes / 60);
    const pc = n => String(n).replace('.', ',');
    const montant = maj > 0 && heuresMois > 0 ? prixDesHeures(s, employee, h, maj) : 0;
    return { minutes, reglee: true, lignes: montant > 0 ? [{ label: `Heures de nuit : ${pc(h)} h à +${pc(maj)} %`, amount: montant, taxable: true, nuit: true, heures: h }] : [] };
  }
  function reprisePointage(i, p, hs, rt) {
    const total = Number(i.workedDays) || 26;
    const hors = i.prorata ? Math.max(0, Number(i.prorata.sur) - Number(i.prorata.jours)) : 0;
    const absentDays = p.absences;
    const j = Math.max(0, Math.min(total, round3(total - hors - absentDays)));
    const bonuses = (i.bonuses || []).filter(b => !b.hs && !b.retard && !b.nuit)
      .map(b => b.parJour ? { ...b, amount: round3(Number(b.mensuel) * j / total), jours: j, sur: total } : b)
      .concat(hs, rt || []);
    return { absentDays, bonuses };
  }
  // Un bulletin établi qui ne suit plus le pointage de son mois : ce qu'il deviendrait. `null` sans pointage.
  function pointageSurBulletin(data, slip) {
    const fiche = (data.employees || []).find(x => x.id === slip.employeeId);
    if (!fiche) return null;
    // Payé au temps, un mois validé suffit : un salarié présent à ses horaires n'a pas de grille, et une absence posée après en retire un jour.
    if (slip.temps && moisValide(data, `${slip.year}-${String(slip.month).padStart(2, '0')}`)) return tempsSurBulletin(data, fiche, slip);
    if (!pointageFait(data, fiche.id, slip.year, slip.month) && !(pointageEnregistre(data, fiche.id, slip.year, slip.month) && moisPointe(data, fiche, slip.year, slip.month))) return null;
    if (slip.temps) return tempsSurBulletin(data, fiche, slip);
    // Son salaire de CE mois-là : après une augmentation, les heures sup d'un mois d'avant se comparaient au nouveau prix, et le
    // bulletin « ne suivait plus le pointage » sans que rien n'ait bougé.
    const r = bulletinRelu(data, employeAuMois(fiche, slip.year, slip.month), slip);
    // (1.390.441) Payé ou validé, il se relit au salaire qu'IL porte, comme au Cabinet : une augmentation d'après se rappelle, elle
    // ne dit pas que les heures ont changé (et les reprendre ici la compterait deux fois).
    return r.change && (slip.paidDate || slip.valideLe) ? bulletinRelu(data, salaireDuBulletin(fiche, slip), slip) : r;
  }
  function bulletinRelu(data, e, slip) {
    const pm = pointageDuMois(data, e, slip.year, slip.month);
    const r = reprisePointage(slip, pm, heuresSupDuMois(data, e, slip.year, slip.month), retardsDuMois(data, e, slip.year, slip.month, pm).concat(heuresDeNuitDuMois(data, e, slip.year, slip.month, pm).lignes));
    const empreinte = l => JSON.stringify((l || []).map(b => [b.label, round3(Number(b.amount) || 0)]));
    const avant = round3(Number(slip.absentDays) || 0);
    // Ce qui diffère, pour le dire : les absences, les heures supplémentaires (les primes au jour suivent les absences).
    const absences = avant !== r.absentDays;
    const heures = empreinte((slip.bonuses || []).filter(b => b.hs)) !== empreinte(r.bonuses.filter(b => b.hs));
    const change = absences || empreinte(slip.bonuses) !== empreinte(r.bonuses);
    return { ...r, change, avant, absences, heures };
  }
  // (1.390.426) Le même, pour un bulletin payé à l'heure ou à la journée : le nombre du pointage au taux DU BULLETIN (une
  // augmentation d'après ne passe pas par là), les lignes que le pointage pose refaites, celles tapées à la main gardées.
  function tempsSurBulletin(data, employee, slip) {
    const e = { ...employeAuMois(employee, slip.year, slip.month), payeAu: slip.temps.unite, taux: slip.temps.taux };
    const i = saisieAuTemps(data, e, slip.year, slip.month), total = Number(baremesPaie((data && data.payrollSettings) || {}).workedDays) || 26;
    const posee = b => b.hs || b.retard || b.nuit || b.anciennete;
    const bonuses = (slip.bonuses || []).filter(b => !posee(b))
      .map(b => (b.parJour ? { ...b, amount: round3(Number(b.mensuel) * Math.min(total, i.workedDays) / total), jours: Math.min(total, i.workedDays), sur: total } : b)).concat(i.bonuses.filter(posee));
    const empreinte = l => JSON.stringify((l || []).map(b => [b.label, round3(Number(b.amount) || 0)]).sort());
    const avant = round3(Number(slip.temps.nombre) || 0), temps = i.temps, compte = avant !== temps.nombre;
    const heures = empreinte((slip.bonuses || []).filter(b => b.hs)) !== empreinte(bonuses.filter(b => b.hs));
    return { gross: i.gross, workedDays: i.workedDays, absentDays: 0, bonuses, temps, avant, absences: false, compte, heures, change: compte || empreinte(slip.bonuses) !== empreinte(bonuses) };
  }

  // (plateforme) 1.71.0 — les avances sur salaire (celles de l'entreprise, 5.1.0) : une somme prêtée au salarié, remboursée
  // par retenues mensuelles sur ses bulletins. Dans le moteur commun, que le Cabinet lit aussi : une seule copie (core.js la
  // reprend). Ce qui est remboursé se lit sur les bulletins eux-mêmes : leurs retenues marquées du numéro de l'avance.
  function advancesOf(data, employeeId) {
    return (data.advances || [])
      .filter(a => !employeeId || a.employeeId === employeeId)
      .map(a => {
        const monthly = round3(Number(a.monthly) || 0);
        const amount = round3(Number(a.amount) || 0);
        const repaid = round3((data.payslips || [])
          .filter(p => p.employeeId === a.employeeId)
          .reduce((s2, p) => s2 + ((p.deductions || []).filter(d => d.advanceId === a.id).reduce((x, d) => x + (Number(d.amount) || 0), 0)), 0));
        return { ...a, amount, monthly, repaid, remaining: round3(Math.max(0, amount - repaid)), done: repaid >= amount - 0.0005 };
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  function advanceBalance(data, employeeId) {
    return round3(advancesOf(data, employeeId).reduce((s, a) => s + a.remaining, 0));
  }

  // Les avances d'une année, telles que le Cabinet les montre : versées cette année-là, ou avant et encore à rembourser, ou
  // remboursées en partie dans l'année (une avance de décembre se retient sur les bulletins de janvier). Une avance soldée
  // avant l'année, ou versée après, n'en est pas.
  function avancesDeLAnnee(data, year) {
    const y = String(year);
    const retenueEn = new Set((data.payslips || []).filter(p => String(p.year) === y)
      .flatMap(p => (p.deductions || []).map(d => d.advanceId).filter(Boolean)));
    return advancesOf(data, '').filter(a => String(a.date || '').slice(0, 4) === y
      || (String(a.date || '') < `${y}-01-01` && (!a.done || retenueEn.has(a.id))));
  }

  // L'échéance de chaque avance en cours d'un salarié sur le bulletin d'un mois : la retenue convenue, jamais plus que ce qui
  // reste (la dernière solde l'avance) ; une avance versée après ce mois n'en a pas encore. Ce que le bulletin de
  // l'entreprise propose depuis la 6.0 (core.js, `payslipInputFor`), et celui du Cabinet depuis la 1.71.0.
  function echeancesDuMois(data, employeeId, year, month) {
    const jjmmaaaa = iso => String(iso).split('-').reverse().join('/');
    // (plateforme) 1.226.0 — un prêt commence ses retenues au mois convenu (`debut`, AAAA-MM), pas avant.
    return advancesOf(data, employeeId).filter(a => !a.done && a.date <= `${year}-${String(month).padStart(2, '0')}-31` && (!a.debut || a.debut <= `${year}-${String(month).padStart(2, '0')}`))
      .map(a => ({ label: `Remboursement d'avance du ${jjmmaaaa(a.date)}`, amount: round3(Math.min(a.monthly || a.remaining, a.remaining)), advanceId: a.id }))
      .filter(d => d.amount > 0);
  }

  // (plateforme) 1.69.0 — la saisie d'un bulletin NOUVEAU, lue sur la grille du mois du salarié : son entrée ou sa sortie
  // (le brut proratisé sur les jours ouvrables hors contrat, 10.12.0), ses absences non payées (ses congés, ou son
  // pointage), ses primes de chaque mois (au jour sur les jours payés, 1.59.0) et, le mois pointé, ses heures
  // supplémentaires. C'est la saisie de l'entreprise (core.js, `payslipInputFor`) : un essai compare les deux (deux
  // chemins, un chiffre). (plateforme) 1.71.0 — avec les échéances de ses avances, que le Cabinet lit désormais.
  // (plateforme) 1.229.0 — un salaire qui change à une DATE : la fiche garde `salaires` ([{ des: 'AAAA-MM', brut, avant }]).
  // Le brut d'un mois est celui du dernier changement entré en vigueur ce mois-là ou avant ; un mois d'avant le premier
  // changement garde l'ancien salaire (`avant`). Sans historique, le brut de la fiche. Un bulletin d'un mois passé, refait
  // plus tard, ne prend donc jamais l'augmentation d'après.
  // (1.274.0, audit du 04/11/2026, G08) Ce qu'une augmentation qui compte depuis un mois passé doit rappeler pour un bulletin
  // déjà payé (ou d'un mois clos) : le brut que ce mois aurait eu au salaire d'aujourd'hui, moins celui qu'il a eu, moins ce
  // qu'un rappel d'avant a déjà porté pour ce mois (`rappelDe`, gardé par le rappel). Le mois d'une entrée ou d'une sortie, son
  // prorata se refait au nouveau salaire (le salaire du contrat ET le brut proratisé) : avec l'ancien, le moteur ne le
  // reconnaît plus et retire l'absence du brut proratisé (1 300 → 1 400 DT, 14 jours sur 26, 2 jours d'absence : 95,858 DT
  // au lieu de 46,154). La façon d'imposer un rappel : À VÉRIFIER avec le comptable.
  // (1.390.441) Les lignes d'un bulletin qui se comptent sur le salaire (heures supplémentaires, heures de nuit, retenue des
  // retards, prime d'ancienneté) au salaire d'APRÈS l'augmentation : elles restaient au prix d'avant. `avant` : le salaire du
  // bulletin. Une ligne qui ne valait pas son calcul (un montant tapé à la main) garde son montant.
  function lignesAuSalaire(bonuses, avant, apres, settings) {
    const s = baremesPaie(settings || {});
    const mensuel = (b, e) => round3((Number(e.grossSalary) || 0) * Number(b.anciennete.taux) / 100);
    const prix = (b, e) => b.hs && Number(b.heures) > 0 ? prixDesHeures(s, e, Number(b.heures), 100 + Number(b.hs))
      : b.nuit && Number(b.heures) > 0 ? prixDesHeures(s, e, Number(b.heures), Number(s.nuitMajoration) || 0)
        : b.retard && Number(b.minutes) > 0 ? -prixDesHeures(s, e, Number(b.minutes) / 60, 100)
          : b.anciennete ? (Number(b.sur) > 0 ? round3(mensuel(b, e) * Number(b.jours) / Number(b.sur)) : mensuel(b, e)) : 0;
    return (bonuses || []).map(b => {
      if (!b || !prix(b, avant) || prix(b, avant) !== round3(Number(b.amount) || 0) || !prix(b, apres)) return b;
      return { ...b, amount: prix(b, apres), ...(b.mensuel && b.anciennete ? { mensuel: mensuel(b, apres) } : {}) };
    });
  }
  // Le salaire d'un bulletin, dans les termes d'une fiche : celui qui a servi à calculer ses lignes.
  const salaireDuBulletin = (employee, p) => (p.temps ? { ...employee, payeAu: p.temps.unite, taux: Number(p.temps.taux) || 0, grossSalary: Number(p.gross) || 0 }
    : { ...employee, payeAu: undefined, taux: undefined, grossSalary: (p.prorata && Number(p.prorata.brutFiche)) || Number(p.gross) || 0 });
  function ecartDeRappel(employee, slip, settings) {
    const e = employee || {}, p = slip || {}, y = Number(p.year), m = Number(p.month);
    // (1.390.426) Payé au temps : le nombre du bulletin au taux qu'a la fiche ce mois-là. Passé depuis d'une façon d'être payé à
    // l'autre, les deux mois ne se comparent pas : rien n'est rappelé tout seul.
    const em = employeAuMois(e, y, m), auTemps = payeAuTemps(em);
    if (!!p.temps !== auTemps || (auTemps && em.payeAu !== p.temps.unite)) return 0;
    const fiche = auTemps ? fois3(em.taux, p.temps.nombre) : brutDuMois(e, y, m);
    const g = p.prorata ? round3(fiche * Number(p.prorata.jours) / Number(p.prorata.sur)) : fiche;
    const prorata = p.prorata ? { ...p.prorata, brutFiche: fiche, brut: g } : null;
    const c0 = p.computed || computePayslip(e, p, settings);
    // (1.390.441) Ses heures supplémentaires, sa nuit, ses retards et son ancienneté se rappellent aussi, au nouveau salaire.
    const bonuses = lignesAuSalaire(p.bonuses, salaireDuBulletin(e, p), auTemps ? { ...em, grossSalary: g } : { ...em, grossSalary: fiche }, settings);
    const c1 = computePayslip(e, { year: p.year, month: p.month, gross: g, workedDays: p.workedDays, absentDays: p.absentDays, bonuses, deductions: p.deductions || [], prorata }, settings);
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    const deja = (Array.isArray(e.regularisations) ? e.regularisations : []).filter(r => r && r.rappel && Array.isArray(r.rappelDe))
      .reduce((a, r) => a + r.rappelDe.filter(x => x && x.mois === ym).reduce((t, x) => t + (Number(x.brut) || 0), 0), 0);
    return round3(Number(c1.gross) - Number(c0.gross) - round3(deja));
  }
  // (1.377.0, CABPAIE-1) Ce qu'un pointage changé APRÈS la validation laisse à régulariser : le brut que le bulletin aurait
  // eu avec les absences et les heures du pointage (`reprise` : ce que rend `pointageSurBulletin`), moins celui qu'il a eu,
  // moins ce que des régularisations ont déjà porté pour ce bulletin (`deBulletin`). Négatif : une absence non payée arrivée
  // après coup. Le bulletin validé, lui, ne bouge pas.
  function ecartDePointage(employee, slip, reprise, settings) {
    const e = employee || {}, p = slip || {};
    const de = (abs, primes, brut) => Number(computePayslip(e, { year: p.year, month: p.month, gross: brut === undefined ? p.gross : brut, workedDays: p.workedDays, absentDays: abs, bonuses: primes || [], deductions: [], prorata: p.prorata || null }, settings).gross) || 0;
    const deja = (Array.isArray(e.regularisations) ? e.regularisations : []).filter(r => r && p.id && r.deBulletin === p.id).reduce((a, r) => a + (Number(r.amount) || 0), 0);
    return round3(de(reprise.absentDays, reprise.bonuses, reprise.temps ? reprise.gross : undefined) - de(p.absentDays, p.bonuses) - round3(deja));
  }
  // Rendues par le moteur (1.276.1) sans que le socle les nomme.
  Object.assign(ajoutsDesModules, { heuresDuMoisDe, ecartDeRappel, ecartDePointage, lignesAuSalaire, salaireDuBulletin });
  function brutDuMois(employee, year, month) {
    const e = employee || {}, L = Array.isArray(e.salaires) ? e.salaires.filter(x => x && /^\d{4}-\d{2}$/.test(x.des)).slice().sort((a, b) => a.des.localeCompare(b.des)) : [];
    if (!L.length) return round3(Number(e.grossSalary) || 0);
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    const vu = L.filter(x => x.des <= ym).pop();
    return round3(Number(vu ? vu.brut : L[0].avant) || 0);
  }
  // (plateforme) 1.230.0 — CORRIGER SANS RÉÉCRIRE (docs/revue-paie.md, M5 et M6). Un bulletin payé et remis ne change plus
  // en silence : l'écart se porte sur un mois suivant, en RÉGULARISATION (`employee.regularisations` : { id, pourMois
  // 'AAAA-MM', label, amount signé, taxable, motif, deBulletin, le }). Un rappel d'augmentation passée est une
  // régularisation positive et imposable. Le bulletin du mois la reprend comme une prime (négative : un trop-perçu) ;
  // imposable, elle entre dans l'assiette de la CNSS et de l'impôt. À VÉRIFIER avec le comptable : l'impôt d'un rappel
  // se calcule-t-il sur le mois qui le paie (ce que fait ce calcul) ou se répartit-il sur les mois qu'il couvre ?
  // (plateforme) 1.256.0 — NET → BRUT (« il veut 1 000 DT net : quel brut ? », le geste d'une embauche négociée). Le net
  // croît avec le brut (chaque tranche de l'impôt prend moins d'un dinar par dinar) : on cherche, au millime, le plus petit
  // brut dont le net atteint celui qu'on vise, par le calcul même des bulletins (`computePayslip`). Le net trouvé peut
  // dépasser le net visé de quelques millimes (les arrondis) : il se dit tel qu'il est. `null` si aucun brut n'y arrive.
  function brutPourNet(employee, netVise, settings, input) {
    const vise = round3(Number(netVise) || 0);
    if (!(vise > 0)) return null;
    const netDe = mil => computePayslip({ ...(employee || {}), grossSalary: mil / 1000 }, { ...(input || {}), gross: mil / 1000 }, settings).net;
    let bas = 0, haut = Math.round(Math.max(1000, vise * 3) * 1000);
    if (netDe(haut) < vise) return null;
    while (haut - bas > 1) { const m = Math.floor((bas + haut) / 2); if (netDe(m) >= vise) haut = m; else bas = m; }
    return { gross: round3(haut / 1000), net: netDe(haut) };
  }
  // (plateforme) 1.256.0 — l'ANCIENNETÉ : des années pleines, de l'embauche au jour donné (un jour de calendrier, sans
  // heure). Le 10/03/2023 → le 09/03/2026 : 2 ans ; le 10/03/2026 : 3 ans.
  function anneesAnciennete(employee, jourIso) {
    const d0 = String((employee && employee.hireDate) || ''), d1 = String(jourIso || '');
    if (!/^\d{4}-\d{2}-\d{2}/.test(d0) || !/^\d{4}-\d{2}-\d{2}/.test(d1) || d1 < d0) return 0;
    const a = Number(d1.slice(0, 4)) - Number(d0.slice(0, 4));
    return d1.slice(5, 10) < d0.slice(5, 10) ? a - 1 : a;
  }
  // La tranche de la prime d'ancienneté atteinte : la plus haute dont les années sont atteintes. Une tranche sans taux, ou
  // une liste vide, ne donne rien.
  function trancheAnciennete(settings, ans) {
    const L = (((settings || {}).anciennete) || []).map(t => ({ ans: Number(t && t.ans), taux: Number(t && t.taux) }))
      .filter(t => t.ans > 0 && t.taux > 0).sort((a, b) => a.ans - b.ans);
    return L.filter(t => t.ans <= ans).pop() || null;
  }
  // La prime d'ancienneté d'un mois : le taux de la tranche atteinte au dernier jour du mois, sur le salaire de base du
  // mois, au jour comme une prime « au jour » (le pointage, l'entrée, la sortie la proratisent). Imposable et cotisable.
  // À VÉRIFIER avec le comptable : la base (salaire de base ou brut), les tranches et les taux de la convention.
  function primeAncienneteDuMois(employee, settings, year, month, payes, total) {
    const e = employee || {};
    const fin = `${year}-${String(month).padStart(2, '0')}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
    const ans = anneesAnciennete(e, fin), t = trancheAnciennete(settings, ans);
    if (!t) return [];
    const mensuel = round3((Number(e.grossSalary) || 0) * t.taux / 100);
    const j = Math.max(0, Math.min(Number(total) || 26, Number(payes)));
    const amount = Number(total) > 0 && j < Number(total) ? round3(mensuel * j / Number(total)) : mensuel;
    if (!(amount > 0)) return [];
    return [{ label: `Prime d'ancienneté (${ans} ans, ${String(t.taux).replace('.', ',')} %)`, amount, taxable: true, parJour: true, mensuel, jours: j, sur: Number(total) || 26, anciennete: { ans, taux: t.taux } }];
  }
  // (plateforme) 1.256.0 — les VARIABLES DU MOIS importées d'un tableur (`employee.variables` : { id, mois 'AAAA-MM', sorte
  // 'prime' | 'retenue', label, amount, taxable, le }) : une prime entre au brut (imposable sauf mention), une retenue se
  // retire du net. Le bulletin du mois les reprend ; un bulletin déjà établi et pas payé les reçoit tout de suite.
  function variablesDuMois(employee, year, month) {
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    const L = ((employee && employee.variables) || []).filter(v => v && v.mois === ym && Number(v.amount) > 0);
    return {
      bonuses: L.filter(v => v.sorte !== 'retenue').map(v => ({ label: String(v.label || '').trim() || 'Prime du mois', amount: round3(Number(v.amount)), taxable: v.taxable !== false, variableId: v.id })),
      deductions: L.filter(v => v.sorte === 'retenue').map(v => ({ label: String(v.label || '').trim() || 'Retenue du mois', amount: round3(Number(v.amount)), variableId: v.id }))
    };
  }
  // `data` (SOCIAL-1) : avec lui, le mois de la sortie porte aussi l'indemnité de congés non pris — les deux bâtisseurs
  // de bulletin (l'entreprise, le Cabinet) passent par ici, donc par la même règle.
  function regulsDuMois(employee, year, month, data) {
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    return ((employee && employee.regularisations) || []).filter(r => r && r.pourMois === ym && Number(r.amount))
      .map(r => ({ label: String(r.label || '').trim() || 'Régularisation', amount: round3(Number(r.amount)), taxable: r.taxable !== false, regulId: r.id }))
      .concat(data ? congesDuDepart(data, employee, year, month) : []);
  }
  // (plateforme) 1.230.0 — la SAISIE SUR SALAIRE (une opposition, une pension alimentaire : `employee.saisies` : { id,
  // creancier, total, monthly, debut 'AAAA-MM', reference, versements: [{ id, date, amount, accountId, method }] }).
  // L'employeur retient chaque mois la somme convenue, jamais plus que ce qui reste, et la verse au créancier. Ce qui est
  // retenu se lit sur les bulletins (leurs retenues marquées du numéro de la saisie), ce qui est versé sur la saisie.
  // À VÉRIFIER avec le comptable : la part du salaire que la loi permet de saisir (la retenue n'est pas plafonnée ici :
  // elle est celle que la décision du tribunal fixe).
  function saisiesOf(data, employee) {
    const e = employee || {};
    return (Array.isArray(e.saisies) ? e.saisies : []).filter(x => x && x.id).map(x => {
      const total = round3(Number(x.total) || 0), monthly = round3(Number(x.monthly) || 0);
      const retenu = round3((data.payslips || []).filter(p => p.employeeId === e.id)
        .reduce((s, p) => s + (p.deductions || []).filter(d => d.saisieId === x.id).reduce((a, d) => a + (Number(d.amount) || 0), 0), 0));
      const verse = round3((x.versements || []).reduce((s, v) => s + (Number(v.amount) || 0), 0));
      return { ...x, total, monthly, retenu, verse, reste: round3(Math.max(0, total - retenu)), aVerser: round3(Math.max(0, retenu - verse)), done: total > 0 && retenu >= total - 0.0005 };
    });
  }
  function saisiesDuMois(data, employee, year, month) {
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    return saisiesOf(data, employee).filter(x => !x.done && (!x.debut || x.debut <= ym))
      .map(x => ({ label: `Saisie sur salaire — ${String(x.creancier || '').trim() || 'créancier'}`, amount: round3(Math.min(x.monthly || x.reste, x.reste)), saisieId: x.id }))
      .filter(d => d.amount > 0);
  }
  // (1.390.426) Avec la façon d'être payé de ce mois-là : chaque changement garde la sienne et celle d'avant (`payeAu`, `taux`,
  // `payeAuAvant`, `tauxAvant`). Un changement d'avant la 1.390.426 n'en dit rien : le salarié était au mois.
  const employeAuMois = (employee, year, month) => {
    if (!employee || !Array.isArray(employee.salaires) || !employee.salaires.length) return employee;
    const ym = `${year}-${String(month).padStart(2, '0')}`, L = employee.salaires.filter(x => x && /^\d{4}-\d{2}$/.test(x.des)).slice().sort((a, b) => a.des.localeCompare(b.des));
    const vu = L.filter(x => x.des <= ym).pop(), x = vu ? { payeAu: vu.payeAu, taux: vu.taux } : L.length ? { payeAu: L[0].payeAuAvant, taux: L[0].tauxAvant } : employee;
    const { payeAu, taux, ...reste } = employee;
    return { ...reste, grossSalary: brutDuMois(employee, year, month), ...(payeAuTemps(x) ? { payeAu: x.payeAu, taux: x.taux } : {}) };
  };
  function saisieDuMois(data, employee0, year, month) {
    const employee = employeAuMois(employee0, year, month);
    if (payeAuTemps(employee)) return saisieAuTemps(data, employee, year, month);
    const p = pointageDuMois(data, employee, year, month);
    const total = p.total;
    const hors = Math.min(total, p.jours.filter(j => j.code === '-' && !j.repos).length);
    const premier = `${year}-${String(month).padStart(2, '0')}-01`;
    const dernier = ajouterJoursIso(premier, daysInMonth(year, month) - 1);
    const jjmmaaaa = iso => String(iso).split('-').reverse().join('/');
    const motifs = [];
    if (employee.hireDate && employee.hireDate > premier && employee.hireDate <= dernier) motifs.push(`entrée le ${jjmmaaaa(employee.hireDate)}`);
    if (employee.endDate && employee.endDate >= premier && employee.endDate < dernier) motifs.push(`sortie le ${jjmmaaaa(employee.endDate)}`);
    const brutFiche = round3(Number(employee.grossSalary) || 0);
    const gross = hors ? round3(brutFiche * (total - hors) / total) : employee.grossSalary;
    const prorata = hors ? { jours: round3(total - hors), sur: total, motif: motifs.join(', '), brutFiche, brut: gross } : null;
    // (plateforme) 1.256.0 — la prime d'ancienneté et les variables du mois, comme le bulletin de l'entreprise (core.js,
    // `payslipInputForSansPointage`) : une règle des deux côtés, un chiffre.
    const vars = variablesDuMois(employee, year, month), st = baremesPaie((data && data.payrollSettings) || {});
    const i = { gross, workedDays: total, absentDays: p.absences, bonuses: [...primesDuMois(employee, total - hors - p.absences, total), ...primeAncienneteDuMois(employee, st, year, month, total - hors - p.absences, total), ...regulsDuMois(employee, year, month, data), ...vars.bonuses], prorata,
      deductions: [...echeancesDuMois(data, employee.id, year, month), ...saisiesDuMois(data, employee, year, month), ...vars.deductions] };
    return p.pointe ? { ...i, ...reprisePointage(i, p, heuresSupDuMois(data, employee, year, month), retardsDuMois(data, employee, year, month, p).concat(heuresDeNuitDuMois(data, employee, year, month, p).lignes)) } : i;
  }

  // Un salarié se REFUSE tant qu'il manque ce sans quoi aucun bulletin n'est possible. Le reste —
  // CIN, numéro CNSS, poste — se complète plus tard : on ne bloque pas une paie parce qu'un numéro
  // manque, on le signale.
  function salarieValide(sal) {
    const e = sal || {};
    if (!String(e.nom || '').trim()) return { ok: false, motif: 'Le nom du salarié est obligatoire.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e.embauche || ''))) return { ok: false, motif: 'La date d\'embauche est obligatoire.' };
    if (e.sortie && String(e.sortie) < String(e.embauche)) return { ok: false, motif: 'La date de sortie précède l\'embauche.' };
    if ((e.payeAu === 'jour' || e.payeAu === 'heure') && !(Number(e.taux) > 0)) return { ok: false, motif: `Le salaire brut ${e.payeAu === 'jour' ? 'd\'une journée' : 'd\'une heure'} doit être supérieur à zéro.` };
    if (!(Number(e.brut) > 0)) return { ok: false, motif: 'Le salaire brut mensuel doit être supérieur à zéro.' };
    return { ok: true, motif: '' };
  }

  // La forme d'un salarié est FIXÉE, comme celle d'une écriture : ce qu'on ne connaît pas est jeté,
  // sinon chaque appelant y glisserait ses champs à lui (même règle qu'`ajouterEcriture`).
  function normaliserSalarie(sal, id) {
    const e = sal || {};
    return {
      id: String(id || e.id || ''), nom: String(e.nom || '').trim(),
      cin: String(e.cin || '').trim(), cnss: String(e.cnss || '').trim(),
      // 10.14.1 (DECL D2) — l'identité telle que la CNSS l'écrit : « prénom, prénom du père, nom »,
      // comme sur la carte d'assuré. Vide, le fichier du trimestre reprend `nom` et le dit.
      identiteCnss: String(e.identiteCnss || '').trim(),
      poste: String(e.poste || '').trim(),
      categorie: String(e.categorie || '').trim(),
      // (plateforme) 1.72.0 — sa civilité (« m », « f »), qui fait l'accord des documents du personnel ; inconnue, vide.
      genre: CIVILITES.some(c => c[0] === e.genre) ? e.genre : '',
      contrat: CONTRACT_TYPES.some(c => c[0] === e.contrat) ? e.contrat : 'cdi',
      embauche: String(e.embauche || ''), sortie: String(e.sortie || ''),
      // (1.390.97, CALCP-6) Le motif d'une sortie (`MOTIFS_SORTIE`) ; sans sortie, aucun.
      sortieMotif: e.sortie && MOTIFS_SORTIE.some(m => m[0] === e.sortieMotif) ? e.sortieMotif : '',
      brut: round3(Number(e.brut) || 0),
      // (1.390.426) Payé à la journée ou à l'heure : `brut` reste l'équivalent d'un mois complet.
      ...(payeAuTemps(e) ? { payeAu: e.payeAu, taux: round3(Number(e.taux)) } : {}),
      chefDeFamille: !!e.chefDeFamille, enfants: Math.max(0, Number(e.enfants) || 0),
      actif: e.actif !== false, note: String(e.note || ''),
      // (plateforme) 1.68.0 — ses primes de chaque mois (celles de l'entreprise, 1.59.0) : un bulletin nouveau les
      // reprend. Une ligne sans nom ni montant ne se garde pas.
      primes: (Array.isArray(e.primes) ? e.primes : []).filter(p => p && (String(p.label || '').trim() || Number(p.amount) > 0))
        .map(p => ({ label: String(p.label || '').trim() || 'Prime', amount: round3(Number(p.amount) || 0), taxable: p.taxable !== false, parJour: !!p.parJour })),
      // (1.377.0, CABPAIE-1) Ses régularisations (celles de l'entreprise, 1.230.0 : { id, pourMois 'AAAA-MM', label, amount
      // signé, taxable, deBulletin, le }) : le Cabinet les jetait, donc ne pouvait rien porter sur un mois suivant.
      regularisations: (Array.isArray(e.regularisations) ? e.regularisations : []).filter(r => r && r.id && /^\d{4}-\d{2}$/.test(String(r.pourMois)) && Number(r.amount))
    };
  }

  function ajouterSalarie(livre, salarie, qui, quand) {
    const v = salarieValide(salarie);
    if (!v.ok) return { ok: false, motif: v.motif };
    const s = normaliserSalarie(salarie, (salarie && salarie.id) || ('sal-' + (Number(quand) || 0) + '-' + livre.salaries.length));
    const dejaLa = livre.salaries.findIndex(x => x.id === s.id);
    // D'où vient la fiche (10.14.0) est un FAIT de la fiche, pas une donnée du formulaire : corriger
    // le salaire d'un salarié repris de l'exercice précédent ne le fait pas naître ici.
    if (dejaLa >= 0 && livre.salaries[dejaLa].reporteDe) s.reporteDe = livre.salaries[dejaLa].reporteDe;
    if (dejaLa >= 0) livre.salaries[dejaLa] = s; else livre.salaries.push(s);
    trace(livre, qui, dejaLa >= 0 ? 'salarie-modifie' : 'salarie-ajoute', s.nom, quand);
    return { ok: true, salarie: s };
  }
  // (1.390.385, N12) Une liste collée : les salariés qui entrent, et ceux que le moteur refuse, nommés.
  function ajouterSalaries(livre, liste, quand) {
    const faits = [], refuses = [];
    (liste || []).forEach(x => { const r = ajouterSalarie(livre, x, '', quand); if (r.ok) faits.push(r.salarie); else refuses.push({ nom: txt((x || {}).nom), motif: r.motif }); });
    return { faits, refuses };
  }

  // (1.362.3, bout en bout 27) Les salariés qu'un mois attend : leur contrat couvre au moins un jour du mois. Le contrôle
  // jugeait sur le 28 seul : une entrée le 30 ou une sortie le 15 n'avaient pas leur bulletin réclamé ce mois-là. L'écran
  // du Cabinet lit la même liste (« Bulletins : n à faire »), sinon il retombait sur tous les salariés en poste — un
  // bulletin réclamé en janvier pour une embauche d'octobre.
  function salariesDuMois(livre, annee, mois) {
    const premier = `${annee}-${String(mois).padStart(2, '0')}-01`;
    const dernier = ajouterJoursIso(premier, daysInMonth(Number(annee), Number(mois)) - 1);
    // (1.377.1, CABPAIE-9) Un salarié SORTI avec sa date compte dans les mois où il était là : sa sortie notée le 20 ne
    // retire pas son bulletin du mois. Sorti sans date (l'ancien geste), il ne compte plus nulle part, comme avant.
    return (livre.salaries || []).filter(s => (s.actif || (s.sortie && s.sortie >= premier)) && (!s.embauche || s.embauche <= dernier) && (!s.sortie || s.sortie >= premier));
  }
  // Le socle ne nomme pas une fonction d'un module (1.276.1) : l'écran de la Paie du Cabinet la lit dans ses ajouts.
  Object.assign(ajoutsDesModules, { salariesDuMois, MOTIFS_SORTIE, ajouterSalaries });

  const bulletinsDuMois = (livre, annee, mois) => (livre.bulletins || [])
    .filter(b => Number(b.annee) === Number(annee) && Number(b.mois) === Number(mois));

  // Le SEUL juge d'un bulletin, et l'écran l'appelle pendant la frappe pour éteindre son bouton :
  // un contrôle recopié dans l'écran finirait par diverger de celui qui refuse (9.4.5).
  //
  // 10.10.0 (C-11) — un bulletin à salaire NÉGATIF devenait une écriture validée. Quarante jours
  // d'absence sur vingt-six ouvrables — la confusion la plus banale du formulaire — donnaient un
  // brut de −646 DT, et le moteur comptable, irréprochable, inversait les colonnes : 640 Salaires
  // au CRÉDIT, 425 Personnel DÉBITEUR, une pièce équilibrée au millime et parfaitement plausible
  // dans un journal de cent pièces. Ce qui manquait n'était pas un calcul, c'était une saisie
  // refusée. Et le refus dit les DEUX chiffres, parce que c'est leur rapport qui est faux.
  // (plateforme) 1.63.0 — ce qu'une prime porte en plus de son nom, de son montant et de sa case « imposable », et que
  // le Cabinet garde en réécrivant le bulletin du SkanFact de son client : une prime d'heures supplémentaires (sa
  // majoration, ses heures : le journal la range dans sa colonne, et reprendre le pointage la remplace au lieu de
  // l'ajouter une seconde fois), une prime au jour (son montant d'un mois plein, ses jours payés, ceux du mois).
  // (1.377.0) `regulId` : la ligne d'une régularisation garde le lien vers elle (ce qui est repris se lit sur le bulletin).
  // (1.390.87, revue indépendante CALCP-1) `conges` : l'indemnité de congés posée par `congesDuDepart`. Perdue au rangement, le
  // solde de tout compte du Cabinet la reproposait une seconde fois (825 DT payés deux fois).
  // (1.390.426) `retard`, `nuit` et `anciennete` : les lignes que le pointage refait sur un bulletin payé au temps.
  const MARQUES_DE_PRIME = ['hs', 'heures', 'parJour', 'mensuel', 'jours', 'sur', 'regulId', 'conges'], MARQUES_AU_TEMPS = [...MARQUES_DE_PRIME, 'retard', 'minutes', 'nuit', 'anciennete'];
  const marquesDePrime = (p, auTemps) => Object.fromEntries((auTemps ? MARQUES_AU_TEMPS : MARQUES_DE_PRIME).filter(k => p && p[k] != null && p[k] !== '').map(k => [k, p[k]]));
  // Le prorata d'une entrée ou d'une sortie que porte le bulletin (1.62.0), tant que son brut est celui que le prorata
  // a calculé : retouché à la main, il n'est plus proratisé (la règle de l'entreprise).
  const prorataDuBulletin = x => (x && x.prorata && Number(x.prorata.brutFiche) > 0
    && round3(Number(x.prorata.brut)) === round3(Number(x.brut) || 0) ? x.prorata : null);

  function bulletinValide(b, livre, baremes) {
    const x = b || {};
    const s = (livre.salaries || []).find(y => y.id === x.salarieId);
    if (!s) return { ok: false, motif: 'Choisis un salarié.' };
    const m = Number(x.mois);
    if (!(m >= 1 && m <= 12)) return { ok: false, motif: 'Le mois doit être compris entre 1 et 12.' };
    if (Number(x.annee) !== Number(livre.exercice.annee)) {
      return { ok: false, motif: `Ce bulletin est daté de ${x.annee} et ce livre porte l'exercice ${livre.exercice.annee}.` };
    }
    const jumeau = (livre.bulletins || []).find(y => y.id !== x.id && y.salarieId === x.salarieId
      && Number(y.annee) === Number(x.annee) && Number(y.mois) === Number(m));
    if (jumeau) return { ok: false, motif: `${s.nom} a déjà un bulletin pour ${moisPaie(m)} ${x.annee}.` };
    return saisiePaieValide({
      year: Number(x.annee), month: Number(x.mois),
      gross: x.brut, workedDays: x.joursTravailles, absentDays: x.joursAbsence,
      bonuses: (x.primes || []).map(p => ({ label: p.label, amount: p.amount, taxable: p.taxable !== false, ...(p.regulId ? { regulId: p.regulId } : {}) })),
      deductions: (x.retenues || []).map(d => ({ label: d.label, amount: d.amount })),
      prorata: prorataDuBulletin(x), ...(x.temps ? { temps: x.temps } : {})
    }, { grossSalary: s.brut, headOfFamily: s.chefDeFamille, children: s.enfants, contrat: s.contrat }, baremesPaie(baremes));
  }

  // La saisie d'un mois de paie, dans les termes du MOTEUR (`computePayslip`) : c'est ce qui permet
  // aux DEUX applications de l'appeler — le Cabinet par `bulletinValide`, l'app entreprise depuis
  // son formulaire de bulletin. Le moteur de paie est partagé depuis la 10.3.0 ; son garde-fou
  // l'est donc aussi, sinon l'une des deux laisserait passer ce que l'autre refuse (7.3.0).
  function saisiePaieValide(saisie, salarie, baremes) {
    const i = saisie || {};
    // (1.390.426) Payé au temps : un nombre, et le brut qui est ce nombre au taux, au millime (le serveur refait la multiplication).
    const tps = i.temps && typeof i.temps === 'object' ? i.temps : null, mot = tps && tps.unite === 'heure' ? 'heures' : 'jours';
    if (tps && !(Number(tps.nombre) > 0)) return { ok: false, motif: `Combien ${mot === 'heures' ? 'd\'heures' : 'de jours'} ce mois-ci ? Sans ${mot === 'heures' ? 'heure' : 'jour'}, il n'y a pas de bulletin.` };
    if (tps && Number(tps.nombre) > (mot === 'heures' ? 744 : 31)) return { ok: false, motif: `Un mois ne compte pas ${String(tps.nombre).replace('.', ',')} ${mot}.` };
    if (tps && round3(Number(i.gross)) !== fois3(tps.taux, tps.nombre)) return { ok: false, motif: `Le brut (${fmtMontant(round3(Number(i.gross) || 0))}) n'est pas ${String(tps.nombre).replace('.', ',')} ${mot} à ${fmtMontant(round3(Number(tps.taux) || 0))}.` };
    if (!(Number(i.gross) > 0)) return { ok: false, motif: 'Le brut du mois doit être supérieur à zéro.' };
    const ouvrables = i.workedDays == null || i.workedDays === '' ? 26 : Number(i.workedDays);
    if (!((tps ? ouvrables > 0 : ouvrables >= 1) && ouvrables <= 31)) {
      return { ok: false, motif: 'Les jours ouvrables du mois se comptent entre 1 et 31.' };
    }
    const absence = i.absentDays == null || i.absentDays === '' ? 0 : Number(i.absentDays);
    if (!(absence >= 0)) return { ok: false, motif: 'Les jours d\'absence ne peuvent pas être négatifs.' };
    if (absence > ouvrables) {
      return { ok: false, motif: `${plFr(absence, 'jour')} d'absence pour ${plFr(ouvrables, 'jour ouvrable', 'jours ouvrables')} dans le mois : une absence ne retient pas plus que le mois entier.` };
    }
    // (1.377.0) La ligne d'une RÉGULARISATION (`regulId`) est signée par nature : un trop-perçu se reprend en négatif.
    if ((i.bonuses || []).concat(i.deductions || []).some(p => !(Number(p && p.amount) >= 0) && !(p && p.regulId && Number.isFinite(Number(p.amount))))) {
      return { ok: false, motif: 'Une prime ou une retenue se saisit en positif : c\'est sa ligne qui dit dans quel sens elle joue.' };
    }
    // Et le calcul lui-même : une retenue plus grosse que le salaire rend un net négatif, que rien
    // d'autre ci-dessus ne peut voir. On calcule avec le MÊME moteur que l'enregistrement.
    const c = computePayslip(salarie || {}, { ...i, gross: Number(i.gross), workedDays: ouvrables, absentDays: absence }, baremes);
    if (!(c.gross > 0)) return { ok: false, motif: 'Le brut du mois, absences déduites, doit rester supérieur à zéro.' };
    if (c.net < 0) {
      return { ok: false, motif: `Les retenues (${fmtMontant(round3(c.gross - c.net))}) dépassent le brut du mois (${fmtMontant(c.gross)}) : le net serait négatif. Une avance se rembourse sur plusieurs mois.` };
    }
    return { ok: true, motif: '' };
  }

  // (plateforme) 1.64.0 — le barème d'un bulletin que le Cabinet MODIFIE : celui figé avec son calcul, les taux du client
  // ce mois-là (accident du travail, TFP, FOPROLOS…). Recalculé avec les réglages du dossier au Cabinet, un bulletin que
  // le client avait établi changeait de taux en silence. Ce qu'un régime de contrat fixait revient du régime : le sien,
  // figé, pour le même contrat ; celui du dossier, si le contrat a changé. Un bulletin nouveau prend les réglages du dossier.
  function baremesDuBulletin(livre, bulletin, baremes) {
    const r = baremes || {};
    const avant = bulletin && bulletin.id ? ((livre && livre.bulletins) || []).find(x => x.id === bulletin.id) : null;
    const c = avant && avant.calcul;
    if (!c || !c.bareme || typeof c.bareme !== 'object') return r;
    // (1.390.421) Un barème figé avant le seuil de la solidarité n'en avait pas : il se relit sans. Et un bulletin fait par une
    // version qui n'avait pas lu la loi (`cssFinie`) n'a pas de taux figé : il prend celui de la loi de son mois.
    const taux = { solidariteSeuil: 0, ...c.bareme, solidariteFigee: c.bareme.solidarity };
    if (c.cssFinie) ['solidarity', 'solidariteSeuil', 'solidariteFigee'].forEach(k => { delete taux[k]; });
    delete taux.sansIrpp;
    const regime = c.regime && typeof c.regime === 'object' ? c.regime : null;
    if (regime) Object.keys(regime).forEach(k => { delete taux[k]; });
    const regimesContrat = regime && c.contrat ? { ...(r.regimesContrat || {}), [c.contrat]: { ...regime } } : r.regimesContrat;
    return { ...r, ...taux, ...(regimesContrat ? { regimesContrat } : {}) };
  }

  // Le bulletin garde une COPIE de son calcul (règle 5.0.0) : changer un barème ne doit jamais
  // réécrire un bulletin déjà remis à un salarié.
  function ajouterBulletin(livre, bulletin, baremesDuDossier, qui, quand, opts) {
    // (plateforme) 1.64.0 — un bulletin modifié se recalcule avec son barème figé (baremesDuBulletin). 1.66.0 — ou avec
    // les taux du jour du dossier, quand on le demande (`opts.tauxDuJour` : la case de la fenêtre d'un dossier tenu).
    const baremes = opts && opts.tauxDuJour ? (baremesDuDossier || {}) : baremesDuBulletin(livre, bulletin, baremesDuDossier);
    const v = bulletinValide(bulletin, livre, baremes);
    if (!v.ok) return { ok: false, motif: v.motif };
    const s = livre.salaries.find(y => y.id === bulletin.salarieId);
    const saisie = {
      // (plateforme) 1.266.3 — le mois du bulletin, pour la règle datée de la CSS : `b` recopie les champs un à un.
      year: Number(bulletin.annee), month: Number(bulletin.mois),
      gross: round3(Number(bulletin.brut) || 0),
      workedDays: Number(bulletin.joursTravailles) || 26,
      absentDays: Math.max(0, Number(bulletin.joursAbsence) || 0),
      // (plateforme) 1.63.0 — chaque prime garde ses marques (heures supplémentaires, au jour), et le bulletin son prorata.
      bonuses: (bulletin.primes || []).map(p => ({ label: String(p.label || 'Prime'), amount: round3(Number(p.amount) || 0), taxable: p.taxable !== false, ...marquesDePrime(p, !!bulletin.temps) })),
      // (plateforme) 1.71.0 — et chaque retenue le numéro de l'avance qu'elle rembourse (`advanceId`, que le bulletin de
      // l'entreprise y met) : il était jeté, et un bulletin établi ou MODIFIÉ au Cabinet ne remboursait rien — l'avance
      // restait ouverte chez le client, et le bulletin suivant en proposait de nouveau l'échéance.
      deductions: (bulletin.retenues || []).map(d => ({ label: String(d.label || 'Retenue'), amount: round3(Number(d.amount) || 0),
        ...(typeof d.advanceId === 'string' && d.advanceId ? { advanceId: d.advanceId } : {}) })),
      prorata: prorataDuBulletin(bulletin)
    };
    const emp = { grossSalary: s.brut, headOfFamily: s.chefDeFamille, children: s.enfants, contrat: s.contrat };
    const b = {
      id: String(bulletin.id || ('bul-' + (Number(quand) || 0) + '-' + livre.bulletins.length)),
      salarieId: s.id, annee: Number(bulletin.annee), mois: Number(bulletin.mois),
      brut: saisie.gross, joursTravailles: saisie.workedDays, joursAbsence: saisie.absentDays,
      primes: saisie.bonuses, retenues: saisie.deductions, prorata: saisie.prorata, ...(bulletin.temps ? { temps: { ...bulletin.temps } } : {}),
      calcul: computePayslip(emp, saisie, baremesPaie(baremes)),
      payeLe: String(bulletin.payeLe || ''), ecritureId: null,
      creeLe: Number(quand) || 0, auteur: String(qui || '')
    };
    const dejaLa = livre.bulletins.findIndex(x => x.id === b.id);
    if (dejaLa >= 0) {
      // Un bulletin dont l'écriture est PASSÉE ne se réécrit pas : l'écriture ferait mentir le
      // livre. On contre-passe, puis on refait — même règle que pour une dotation (9.7.0).
      if (livre.bulletins[dejaLa].ecritureId) {
        return { ok: false, motif: `L'écriture de paie de ce mois est déjà passée : ${gesteQuiLibere(livre, livre.bulletins[dejaLa].ecritureId)}.` };
      }
      b.ecritureId = null;
      livre.bulletins[dejaLa] = b;
    } else livre.bulletins.push(b);
    trace(livre, qui, dejaLa >= 0 ? 'bulletin-modifie' : 'bulletin-ajoute', `${s.nom} ${moisPaie(b.mois)} ${b.annee}`, quand);
    return { ok: true, bulletin: b };
  }

  function supprimerBulletin(livre, id, qui, quand) {
    const i = livre.bulletins.findIndex(b => b.id === id);
    if (i < 0) return { ok: false, motif: 'Bulletin introuvable.' };
    if (livre.bulletins[i].ecritureId) return { ok: false, motif: `L'écriture de paie de ce mois est déjà passée : ${gesteQuiLibere(livre, livre.bulletins[i].ecritureId)}.` };
    const b = livre.bulletins[i];
    livre.bulletins.splice(i, 1);
    trace(livre, qui, 'bulletin-supprime', `${b.salarieId} ${moisPaie(b.mois)} ${b.annee}`, quand);
    return { ok: true };
  }

  function masseSalariale(bulletins) {
    const z = { brut: 0, cnssSalarie: 0, irpp: 0, css: 0, retenues: 0, net: 0,
      cnssEmployeur: 0, accident: 0, tfp: 0, foprolos: 0, chargesPatronales: 0, cout: 0, assiette: 0 };
    (bulletins || []).forEach(b => {
      const c = b.calcul || {};
      z.brut = round3(z.brut + (c.gross || 0));
      z.assiette = round3(z.assiette + (c.cnssBase || 0));
      z.cnssSalarie = round3(z.cnssSalarie + (c.cnssEmployee || 0));
      z.irpp = round3(z.irpp + (c.irpp || 0));
      z.css = round3(z.css + (c.css || 0));
      z.retenues = round3(z.retenues + (c.otherDeductions || 0));
      z.net = round3(z.net + (c.net || 0));
      z.cnssEmployeur = round3(z.cnssEmployeur + (c.cnssEmployer || 0));
      z.accident = round3(z.accident + (c.accident || 0));
      z.tfp = round3(z.tfp + (c.tfp || 0));
      z.foprolos = round3(z.foprolos + (c.foprolos || 0));
      z.chargesPatronales = round3(z.chargesPatronales + employerChargesOf(c));
      z.cout = round3(z.cout + (c.employerCost || 0));
    });
    z.count = (bulletins || []).length;
    return z;
  }

  // (plateforme) 1.247.0 — Le virement d'un salaire revenu sur le compte (docs/revue-paie-cabinet.md, « le virement
  // rejeté ») : une ligne du relevé au CRÉDIT, du montant net exact d'un bulletin marqué payé (au millime), datée du
  // paiement ou dans les 60 jours qui suivent, et dont le libellé le dit (rejet, retour, impayé, annulé, refusé). Le relevé
  // le dit ; SkanFact ne le devine pas d'un montant seul (un salaire au même net qui rentre n'est pas un rejet). Une ligne ne
  // répond qu'à un bulletin : si deux bulletins ont le même net, celui dont le salarié est nommé dans le libellé l'emporte,
  // sinon le plus ancien. Rien n'est écrit : c'est un constat, que le cabinet dit au client.
  const MOTS_DU_REJET = /\b(rejet|rejete|retour|retourne|impaye|annul|annule|refus|refuse|return|reject)/;
  function virementsRevenus(releves, bulletins, nomDe) {
    const mill = x => Math.round(Number(x || 0) * 1000);
    const jours = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
    const payes = (bulletins || []).filter(b => b.payeLe && mill((b.calcul || {}).net) > 0)
      .slice().sort((a, b) => String(a.payeLe).localeCompare(String(b.payeLe)) || String(a.id).localeCompare(String(b.id)));
    const pris = new Set(), out = [];
    const lignes = [];
    (releves || []).forEach(r => (r.lignes || []).forEach(l => lignes.push({ r, l })));
    lignes.sort((x, y) => String(x.l.date).localeCompare(String(y.l.date)) || String(x.l.id).localeCompare(String(y.l.id)));
    for (const { r, l } of lignes) {
      if (mill(l.montant) <= 0) continue;
      const lib = sansAccents(`${l.libelle || ''} ${l.reference || ''}`);
      if (!MOTS_DU_REJET.test(lib)) continue;
      const candidats = payes.filter(b => !pris.has(b.id) && mill((b.calcul || {}).net) === mill(l.montant)
        && String(l.date) >= String(b.payeLe).slice(0, 10) && jours(String(b.payeLe).slice(0, 10), String(l.date)) <= 60);
      if (!candidats.length) continue;
      const nomme = candidats.find(b => { const n = sansAccents(nomDe ? nomDe(b.salarieId) : '').split(/\s+/).filter(m => m.length > 2); return n.length && n.some(m => lib.includes(m)); });
      const b = nomme || candidats[0];
      pris.add(b.id);
      out.push({ bulletin: b.id, salarieId: b.salarieId, net: round3((b.calcul || {}).net), payeLe: String(b.payeLe).slice(0, 10), date: String(l.date), libelle: String(l.libelle || ''), releve: r.id, ligne: l.id });
    }
    return out;
  }

  // La déclaration CNSS d'un trimestre : un salarié par ligne, son assiette et les deux parts.
  // SkanFact ne DÉPOSE rien et ne se connecte à aucune administration (règle 5.2.0) : c'est un
  // tableau à recopier. L'échéance proposée est le 15 du mois qui suit le trimestre — À VÉRIFIER.
  function cnssDuTrimestre(livre, annee, trimestre) {
    const t = TRIMESTRES_PAIE.find(x => x[0] === Number(trimestre)) || TRIMESTRES_PAIE[0];
    const dans = (livre.bulletins || []).filter(b => Number(b.annee) === Number(annee) && t[2].includes(Number(b.mois)));
    const par = {};
    dans.forEach(b => {
      const s = (livre.salaries || []).find(x => x.id === b.salarieId) || {};
      const k = b.salarieId;
      par[k] = par[k] || { salarieId: k, nom: s.nom || '', cnss: s.cnss || '', cin: s.cin || '', identite: s.identiteCnss || '', mois: 0, assiette: 0, partSalarie: 0, partEmployeur: 0, accident: 0 };
      const c = b.calcul || {};
      par[k].mois++;
      par[k].assiette = round3(par[k].assiette + (c.cnssBase || 0));
      par[k].partSalarie = round3(par[k].partSalarie + (c.cnssEmployee || 0));
      par[k].partEmployeur = round3(par[k].partEmployeur + (c.cnssEmployer || 0));
      par[k].accident = round3(par[k].accident + (c.accident || 0));
    });
    const lignes = Object.keys(par).map(k => par[k]).sort((a, b) => (a.nom || '').localeCompare(b.nom || '', 'fr'));
    const som = k => round3(lignes.reduce((s, l) => s + l[k], 0));
    const finMois = t[2][2] + 1;
    return {
      annee: Number(annee), trimestre: Number(trimestre), libelle: t[1], mois: t[2],
      lignes, salaries: lignes.length, bulletins: dans.length,
      // (1.390.288, essai A n° 7) Les mois du trimestre sans AUCUN bulletin, quand d'autres en ont : la CNSS se disait juste
      // au millime avec un seul mois sur trois, et l'oubli d'une paie passait jusqu'au portail.
      moisSansBulletin: dans.length ? t[2].filter(m => !dans.some(b => Number(b.mois) === m)) : [],
      assiette: som('assiette'), partSalarie: som('partSalarie'), partEmployeur: som('partEmployeur'),
      accident: som('accident'),
      total: round3(som('partSalarie') + som('partEmployeur') + som('accident')),
      // Le 4e trimestre bascule sur l'année suivante : `finMois` vaut alors 13.
      echeance: finMois > 12 ? `${Number(annee) + 1}-01-15` : `${annee}-${String(finMois).padStart(2, '0')}-15`
    };
  }

  // ---------- Le fichier de télédéclaration CNSS (format « DS », nouvelle version 2012) ----------
  // Le document de la CNSS fixe un enregistrement de 122 caractères par salarié : employeur
  // (matricule 8 + clé 2), code d'exploitation (4), trimestre (1) et année (4), n° de page (3) et de
  // ligne (2) — exactement 12 lignes par page, sans trou ni doublon —, assuré (matricule 8 + clé 2),
  // identité (60, en majuscules, « prénom, prénom du père, nom » comme sur la carte d'assuré), CIN
  // (8), salaire du trimestre en millimes sans virgule (10) et une zone vierge (10). Le nom du fichier
  // est « DS » + employeur sur 10 chiffres + code sur 4 + « . » + trimestre + année.
  // SkanFact ne DÉPOSE rien (règle 5.2.0) : il fabrique le fichier que le portail demande. Et il n'en
  // fabrique AUCUN tant qu'une ligne est fausse — un fichier rejeté le jour de l'échéance coûte plus
  // cher qu'un refus qui nomme la case à corriger. Le format porte sa version : quand la CNSS en
  // publiera une autre, c'est ici qu'elle s'écrira, et l'écran le dit.
  const FORMAT_CNSS = { nom: 'CNSS 2012', longueur: 122, lignesParPage: 12 };

  // Un matricule CNSS s'écrit « 123456-72 » : le matricule, puis sa clé sur deux chiffres. Sans
  // séparateur, les deux derniers chiffres sont la clé. On ne CALCULE pas la clé (la règle n'est pas
  // publiée ici) : on vérifie seulement la forme.
  function lireMatriculeCnss(txt) {
    const brut = String(txt == null ? '' : txt).trim();
    if (!brut) return { ok: false, motif: 'manquant' };
    const parts = brut.split(/[\s\-/.]+/).filter(Boolean);
    let mat, cle;
    if (parts.length === 2) { mat = parts[0]; cle = parts[1]; }
    else if (parts.length === 1) { mat = parts[0].slice(0, -2); cle = parts[0].slice(-2); }
    else return { ok: false, motif: 'forme' };
    if (!/^\d{1,8}$/.test(mat) || !/^\d{2}$/.test(cle)) return { ok: false, motif: 'forme' };
    return { ok: true, matricule: mat.padStart(8, '0'), cle, texte: mat.padStart(8, '0') + cle };
  }

  // L'identité passe en MAJUSCULES sans accents (le fichier est en ASCII : aucun encodage à deviner).
  // Ce qui n'est pas une lettre latine — un nom saisi en arabe — ne se translittère pas au hasard :
  // on le refuse, et la fiche du salarié a un champ pour l'écrire comme sur sa carte d'assuré.
  function identiteCnss(txt) {
    const t = String(txt == null ? '' : txt).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      // La virgule SÉPARE ce que la CNSS demande (« prénom, prénom du père, nom ») : c'est ainsi
      // que l'invite du champ l'écrit, donc ainsi qu'on le tape. Refuser la virgule qu'on vient de
      // souffler, c'était dire « pas en lettres latines » d'une identité qui l'est (test humain).
      .replace(/[’`]/g, '\'').replace(/[,;/]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!t) return { ok: false, motif: 'manquant' };
    if (!/^[A-Z][A-Z '.-]*$/.test(t)) {
      // Le refus NOMME ce qui ne passe pas : « lettres latines » ne se corrige pas sans savoir quoi.
      const hors = [...new Set(t.replace(/[A-Z '.-]/g, ''))].join(' ');
      return { ok: false, motif: 'latin', car: hors };
    }
    if (t.length > 60) return { ok: false, motif: 'long' };
    return { ok: true, texte: t };
  }

  const MOTIFS_CNSS = {
    employeur: {
      manquant: 'Le matricule CNSS de l\'employeur manque.',
      forme: 'Le matricule CNSS de l\'employeur n\'a pas la forme 123456-72 (huit chiffres au plus, puis la clé sur deux).'
    },
    code: { forme: 'Le code d\'exploitation doit tenir en quatre chiffres (0000 pour le code ordinaire).' },
    cnss: {
      manquant: 'Son numéro d\'assuré CNSS manque.',
      forme: 'Son numéro d\'assuré CNSS n\'a pas la forme 12345678-90 (huit chiffres au plus, puis la clé sur deux).'
    },
    identite: {
      manquant: 'Son identité manque.',
      latin: 'Son identité doit s\'écrire en lettres latines, comme sur sa carte d\'assuré.',
      long: 'Son identité dépasse les 60 caractères que le fichier accepte.'
    },
    cin: { forme: 'Son numéro de CIN doit compter huit chiffres.' },
    salaire: {
      negatif: 'Son salaire du trimestre est négatif.',
      trop: 'Son salaire du trimestre dépasse ce que le fichier peut écrire (dix chiffres en millimes).'
    }
  };

  // La phrase d'un refus d'identité, pour le fichier ET pour la fiche du salarié (qui refuse à la
  // saisie) : deux phrases pour le même refus finiraient par ne pas dire la même chose.
  function motifIdentiteCnss(id) {
    const r = id || {};
    if (r.ok) return '';
    if (r.motif === 'latin' && r.car) return `Son identité contient « ${r.car} » : seules les lettres latines, l'espace, le tiret, le point et l'apostrophe passent dans le fichier, comme sur sa carte d'assuré.`;
    return MOTIFS_CNSS.identite[r.motif] || MOTIFS_CNSS.identite.latin;
  }

  function fichierCnss(o) {
    const e = o || {};
    const refus = [];
    const avertissements = [];
    const emp = lireMatriculeCnss(e.employeur);
    if (!emp.ok) refus.push({ champ: 'employeur', motif: MOTIFS_CNSS.employeur[emp.motif] });
    const codeTxt = String(e.code == null || e.code === '' ? '0' : e.code).trim();
    const code = /^\d{1,4}$/.test(codeTxt) ? codeTxt.padStart(4, '0') : null;
    if (!code) refus.push({ champ: 'code', motif: MOTIFS_CNSS.code.forme });
    const annee = Number(e.annee);
    const trimestre = Number(e.trimestre);
    if (!(annee >= 1000 && annee <= 9999) || ![1, 2, 3, 4].includes(trimestre)) refus.push({ champ: 'periode', motif: 'La période déclarée est invalide.' });
    const lignes = (e.lignes || []).filter(l => l);
    if (!lignes.length) refus.push({ champ: 'lignes', motif: 'Aucun salaire à déclarer sur ce trimestre.' });
    if (lignes.length > 999 * FORMAT_CNSS.lignesParPage) refus.push({ champ: 'lignes', motif: 'Trop de salariés pour un seul fichier.' });
    let total = 0;
    const vus = new Map();
    const faites = lignes.map((l, i) => {
      const qui = { salarieId: l.salarieId || '', nom: l.nom || '' };
      const nt = refus.length;
      const cn = lireMatriculeCnss(l.cnss);
      if (!cn.ok) refus.push({ ...qui, champ: 'cnss', motif: MOTIFS_CNSS.cnss[cn.motif] });
      // (1.248.1) Deux salariés sous le même n° d'assuré : le fichier mêlerait leurs salaires sur un seul compte CNSS
      // (recette du 02/11 : cinq fiches recopiées sur la première, et le fichier sortait). Le second se corrige.
      else if (vus.has(cn.texte)) refus.push({ ...qui, champ: 'cnss', motif: `Son n° CNSS est déjà celui ${deNom(vus.get(cn.texte) || 'un autre salarié')} : chaque salarié a le sien, sur sa carte d'assuré.` });
      else vus.set(cn.texte, l.nom || '');
      const id = identiteCnss(l.identite || l.nom);
      if (!id.ok) refus.push({ ...qui, champ: 'identite', motif: motifIdentiteCnss(id) });
      else if (!String(l.identite || '').trim()) avertissements.push({ ...qui, champ: 'identite', motif: 'Son identité reprend son nom tel qu\'il est saisi : la CNSS demande « prénom, prénom du père, nom », comme sur sa carte d\'assuré (le nom de jeune fille pour une femme mariée). À VÉRIFIER\u2060.' });
      const cinTxt = String(l.cin == null ? '' : l.cin).replace(/\s+/g, '');
      if (cinTxt && !/^\d{8}$/.test(cinTxt)) refus.push({ ...qui, champ: 'cin', motif: MOTIFS_CNSS.cin.forme });
      if (!cinTxt) avertissements.push({ ...qui, champ: 'cin', motif: 'Son numéro de CIN manque : la case part vide. À VÉRIFIER\u2060 — le portail peut la refuser.' });
      const millimes = Math.round((Number(l.salaire) || 0) * 1000);
      if (millimes < 0) refus.push({ ...qui, champ: 'salaire', motif: MOTIFS_CNSS.salaire.negatif });
      else if (millimes > 9999999999) refus.push({ ...qui, champ: 'salaire', motif: MOTIFS_CNSS.salaire.trop });
      if (refus.length > nt || !emp.ok || !code) return null;
      total += millimes;
      const page = Math.floor(i / FORMAT_CNSS.lignesParPage) + 1;
      const ligne = (i % FORMAT_CNSS.lignesParPage) + 1;
      return emp.texte + code + String(trimestre) + String(annee) +
        String(page).padStart(3, '0') + String(ligne).padStart(2, '0') +
        cn.texte + id.texte.padEnd(60, ' ') + (cinTxt || '').padEnd(8, ' ') +
        String(millimes).padStart(10, '0') + ' '.repeat(10);
    });
    const ok = !refus.length;
    return {
      ok, format: FORMAT_CNSS.nom, refus, avertissements,
      lignes: lignes.length, total: round3(total / 1000),
      // (1.387.14, issue 10, CABPAIE-30) Les refus rangés par SALARIÉ : un salarié dont le n° CNSS et le CIN sont faux
      // paraissait deux fois dans la liste des corrections, avec deux boutons qui ouvrent la même fiche. Un groupe par
      // salarié (dans l'ordre où il paraît), ses motifs dans l'ordre ; un refus qui ne vise personne (employeur, code,
      // période) reste seul. Les deux applications lisent CE champ : une seule règle de regroupement.
      refusParSalarie: refus.reduce((gs, r) => {
        const g = r.salarieId ? gs.find(x => x.salarieId === r.salarieId) : null;
        if (g) { g.champs.push(r.champ); g.motifs.push(r.motif); } else gs.push({ salarieId: r.salarieId || '', nom: r.nom || '', champ: r.champ, champs: [r.champ], motifs: [r.motif] });
        return gs;
      }, []),
      nom: ok ? `DS${emp.texte}${code}.${trimestre}${annee}` : '',
      // Chaque salarié sur sa ligne, chaque ligne finie par un retour chariot (l'ancien format le
      // précise, le nouveau ne le contredit pas).
      contenu: ok ? faites.map(r => r + '\r\n').join('') : ''
    };
  }

  // Le fichier d'un trimestre, depuis le LIVRE : la même fonction pour l'écran (qui annonce les
  // refus avant le geste) et pour le processus principal (qui écrit le fichier) — deux calculs
  // finiraient par ne pas dire la même chose. Le salaire déclaré est l'ASSIETTE du trimestre.
  function fichierCnssDuLivre(livre, employeur, annee, trimestre) {
    const t = cnssDuTrimestre(livre, annee, trimestre);
    const e = employeur || {};
    return fichierCnss({
      employeur: e.matricule, code: e.code, annee: t.annee, trimestre: t.trimestre,
      lignes: t.lignes.map(l => ({ salarieId: l.salarieId, nom: l.nom, identite: l.identite, cnss: l.cnss, cin: l.cin, salaire: l.assiette }))
    });
  }

  // (plateforme) 1.355.4 — le mois TERMINÉ (le précédent, dans l'exercice regardé) dont un salarié en poste attend encore son
  // bulletin : c'est là que la Paie du Cabinet s'ouvre, comme celle de l'entreprise (`moisDePaie`). Elle s'ouvrait sur le
  // mois en cours (« le dernier mois qui a des bulletins, sinon le mois courant ») : un salarié embauché le 1er octobre,
  // lu le 11 novembre, laissait octobre sans bulletin derrière une page de novembre. 0 quand rien n'attend.
  function moisPaieEnRetard(livre, annee, aujourdhui) {
    const a = Number(annee), y = Number(String(aujourdhui || '').slice(0, 4)), m = Number(String(aujourdhui || '').slice(5, 7));
    const p = y === a ? m - 1 : y > a ? 12 : 0;
    if (!(p >= 1 && p <= 12)) return 0;
    return controlesPaie(livre || {}, a, p).some(c => c.id === 'bulletins-manquants') ? p : 0;
  }
  // Le socle ne nomme pas une fonction d'un module : elle se pose dans ses ajouts (1.276.1).
  Object.assign(ajoutsDesModules, { moisPaieEnRetard });

  // Ce qui manque avant de déclarer ou de passer l'écriture. On NOMME, on ne bloque jamais
  // (règle 6.0.0) : un mois déclaré avec deux manques signalés vaut mieux qu'un mois jamais déclaré.
  function controlesPaie(livre, annee, mois) {
    const out = [];
    const add = (id, niveau, quoi, detail, n) => out.push({ id, niveau, quoi, detail, count: n });
    const attendus = salariesDuMois(livre, annee, mois);
    const faits = bulletinsDuMois(livre, annee, mois);
    const sans = attendus.filter(s => !faits.some(b => b.salarieId === s.id));
    if (sans.length) add('bulletins-manquants', 'warn', `${plFr(sans.length, 'salarié')} sans bulletin`,
      sans.map(s => s.nom).join(', '), sans.length);
    const sansCnss = attendus.filter(s => !s.cnss);
    // On NOMME (10.3.0) : « 1 salarié sans numéro CNSS » ne se traduit en aucun geste, « Yassine
    // Gharbi » si — et `ids` permet à l'écran d'ouvrir sa fiche (vu au test humain, 10.12.0).
    if (sansCnss.length) {
      add('cnss-manquant', 'warn', `${plFr(sansCnss.length, 'salarié')} sans numéro CNSS`,
        `${sansCnss.map(s => s.nom).join(', ')} — la déclaration trimestrielle demande le numéro de chaque salarié.`, sansCnss.length);
      out[out.length - 1].ids = sansCnss.map(s => s.id);
    }
    const negatifs = faits.filter(b => !((b.calcul || {}).gross > 0) || (b.calcul || {}).net < 0);
    if (negatifs.length) add('bulletin-negatif', 'err', `${plFr(negatifs.length, 'bulletin')} à salaire négatif`,
      negatifs.map(b => ((livre.salaries || []).find(s => s.id === b.salarieId) || {}).nom || '').filter(Boolean).join(', ')
        + ' — l\'absence ou une retenue dépasse le mois : à corriger avant l\'écriture.', negatifs.length);
    // Le net dû au personnel se LIT dans le livre (10.12.0). « 2 bulletins non réglés — tant que le
    // règlement n'est pas noté » promettait un geste qu'aucun écran du Cabinet n'offre : `payeLe` vient
    // du modèle de l'app entreprise, et rien ne le pose ici. Chaque bulletin du Cabinet se disait donc
    // « non réglé » pour toujours, y compris sur un compte du personnel soldé. Ce que le comptable veut
    // savoir, c'est ce que ce compte porte encore à la fin du mois — et il ne porte rien tant que
    // l'écriture de paie n'est pas passée : c'est alors l'étape suivante, pas un impayé.
    const lecteur = lecteurDuRole(livre, 'personnel'), cPers = compteDuDossier(livre, 'personnel').compte;
    const finMois = `${annee}-${String(mois).padStart(2, '0')}-${String(new Date(Date.UTC(Number(annee), Number(mois), 0)).getUTCDate()).padStart(2, '0')}`;
    const mp = mouvementCompte(livre, lecteur.debut, (livre.exercice || {}).du || '', finMois, null, lecteur.lit);
    const duPersonnel = round3(mp.credit - mp.debit);
    if (duPersonnel > 0) add('non-payes', 'info', `${fmtMontant(duPersonnel, 'DT')} dus au personnel`,
      `le compte ${cPers} porte ce net au ${fmtJour(finMois)} : le règlement des salaires n'est pas encore écrit.`, 1);
    return out;
  }

