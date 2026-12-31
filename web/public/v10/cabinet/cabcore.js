// SkanFact Cabinet — la logique du comptable, sans Electron et sans DOM.
//
// Ce que le cabinet fait, et ce qu'il ne fait PAS. Il LIT les paquets que ses clients lui envoient :
// il ne modifie jamais leurs données, il n'en renvoie aucune. Un cabinet qui corrigerait la
// comptabilité de son client dans son dos créerait deux vérités — c'est exactement le problème que la
// 3.2.0 a passé du temps à éliminer côté entreprise.
//
// L'écran qui compte n'est pas un tableau de bord : c'est « lequel de mes soixante clients ne m'a pas
// envoyé mars ». Tout ce fichier existe pour répondre à cette question.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CabCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT = 1;
  const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  const pad2 = n => String(n).padStart(2, '0');
  // « 1 dossier(s) » : un logiciel qui parle mal paraît bâclé, et c'est le premier contact d'un
  // comptable avec SkanFact.
  // (COLLAB-24) Un nombre non entier s'écrit à la française (« 3,5 articles ») : `${n}` écrivait « 3.5 ».
  const pl = (n, un, plur) => `${Number.isInteger(n) && Math.abs(n) < 1000 ? n : Number(n).toLocaleString('fr-FR')} ${Math.abs(n) > 1 ? (plur || (/[sxz]$/.test(un) ? un : un + 's')) : un}`;
  // Un compte de milliers se lit groupé : « 3 526 », jamais « 3526 » (10.14.0, saturation).
  const nbFr = n => (Math.abs(Number(n)) >= 1000 ? Number(n).toLocaleString('fr-FR') : String(n));
  function round3(n) { const x = Number(n) || 0, r = Math.round(Math.abs(x) * 1000 * (1 + 4 * Number.EPSILON)) / 1000; return x < 0 && r ? -r : r; }
  // Un nom se trie comme on le lit : « Café 3 » avant « Café 13 », accents et casse ignorés.
  // Un seul comparateur, créé une fois : localeCompare(…, 'fr') le recrée à chaque comparaison.
  const TRI_NOM = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  const parNom = (a, b) => TRI_NOM.compare(String(a || ''), String(b || ''));
  function monthLabel(m) {
    const [y, mm] = String(m || '').split('-').map(Number);
    return (MONTHS_FR[mm - 1] || '?') + ' ' + (y || '?');
  }
  // Un MOIS tapé comme un comptable l'écrit (10.14.1) : « 01/2026 », « 1/2026 », « 01-2026 » — et
  // l'ancienne forme « 2026-01 », pour ce qui a été tapé avant. Le champ « Début de mission »
  // réclamait l'écriture machine (« s'écrit comme 2026-01 ») et effaçait EN SILENCE toute autre
  // forme à la création d'un dossier. Rend { ok: true, mois: 'AAAA-MM' | '' } ou { ok: false, motif }.
  function moisTape(texte) {
    const t = String(texte == null ? '' : texte).trim();
    if (!t) return { ok: true, mois: '' };
    let m = /^(\d{4})-(\d{1,2})$/.exec(t), an, mo;
    if (m) { an = +m[1]; mo = +m[2]; } else {
      m = /^(\d{1,2})\s*[/.\-\s]\s*(\d{4})$/.exec(t);
      if (!m) return { ok: false, motif: `« ${t} » n'est pas un mois : écris-le comme 01/2026.` };
      mo = +m[1]; an = +m[2];
    }
    if (mo < 1 || mo > 12 || an < 1990 || an > 2999) return { ok: false, motif: `« ${t} » n'est pas un mois : écris-le comme 01/2026.` };
    return { ok: true, mois: `${an}-${String(mo).padStart(2, '0')}` };
  }
  // Le mois rangé (« 2026-01 ») s'affiche comme il se tape : « 01/2026 ».
  const moisAffiche = m => /^\d{4}-\d{2}$/.test(String(m || '')) ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '';
  // Arithmétique de mois en UTC pur : même règle que côté entreprise (voir CLAUDE.md, 5.2.3).
  function addMonth(m, n) {
    const [y, mm] = String(m).split('-').map(Number);
    const t = y * 12 + (mm - 1) + n;
    return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`;
  }
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  // 10.12.0 (U-12) — le mois sur lequel un écran de travail s'ouvre, et la MÊME règle partout : le
  // DERNIER mois qui a des données, sinon le mois courant. La Paie s'ouvrait sur décembre et sur le
  // quatrième trimestre en septembre — deux périodes futures, donc deux écrans vides qui avaient
  // l'air d'un dossier vide —, pendant que la Déclaration s'ouvrait sur janvier faute d'écriture.
  // Un exercice PASSÉ sans données s'ouvre sur son dernier mois, un exercice futur sur son premier :
  // jamais un mois qui n'existe pas encore.
  // 10.14.1 — une pièce datée d'un mois FUTUR (un prélèvement programmé, une faute de frappe) ne
  // l'emporte pas : la Déclaration s'ouvrait sur octobre, fin septembre, pour une seule pièce en
  // brouillard du 20/10 (vu au guide, un comptable débutant).
  function moisDeTravail(moisAvecDonnees, annee, aujourdhui) {
    const a = Number(annee), y = Number(String(aujourdhui || '').slice(0, 4)), m = Number(String(aujourdhui || '').slice(5, 7));
    const courant = y === a && m >= 1 && m <= 12;
    const faits = (moisAvecDonnees || []).map(Number).filter(x => x >= 1 && x <= 12 && (!courant || x <= m));
    if (faits.length) return Math.max(...faits);
    if (courant) return m;
    return y > a ? 12 : 1;
  }
  // 10.14.1 — une DÉCLARATION porte sur un mois TERMINÉ : le 26 septembre, c'est la TVA d'août qui
  // se dépose (avant le 28), pas celle d'un septembre qui n'est pas fini. L'écran s'ouvrait sur
  // septembre avec « Préparer la déclaration » en vert, et un débutant guidé préparait un mois
  // incomplet pendant qu'août, qu'il venait de saisir, attendait. Le dernier mois FINI qui a des
  // données ; sinon la règle des écrans de travail.
  function moisADeclarer(moisAvecDonnees, annee, aujourdhui) {
    const a = Number(annee), y = Number(String(aujourdhui || '').slice(0, 4)), m = Number(String(aujourdhui || '').slice(5, 7));
    const finis = (moisAvecDonnees || []).map(Number).filter(x => x >= 1 && x <= 12 && (y > a || (y === a && x < m)));
    if (finis.length) return Math.max(...finis);
    return moisDeTravail(moisAvecDonnees, annee, aujourdhui);
  }
  function monthsBetween(from, to) {
    const out = [];
    let m = from;
    while (m <= to && out.length < 240) { out.push(m); m = addMonth(m, 1); }
    return out;
  }

  // Les régimes de TVA qu'on rencontre en Tunisie. Ils ne changent pas ce qu'on ATTEND (un client
  // tient sa comptabilité tous les mois quoi qu'il arrive) mais ce qu'on DÉCLARE pour lui.
  // À VÉRIFIER avec le comptable : les périodicités et les échéances dépendent du régime réel.
  const TVA_PERIODS = [
    { id: 'mensuelle', label: 'TVA mensuelle' },
    { id: 'trimestrielle', label: 'TVA trimestrielle' },
    { id: 'non-assujetti', label: 'Non assujetti à la TVA' }
  ];
  const REGIMES = [
    { id: 'reel', label: 'Régime réel' },
    { id: 'forfaitaire', label: 'Régime forfaitaire' },
    { id: 'autre', label: 'Autre / à préciser' }
  ];
  const RELANCE_WAYS = [
    { id: 'email', label: 'Email' },
    { id: 'tel', label: 'Téléphone' },
    { id: 'whatsapp', label: 'WhatsApp' },
    { id: 'autre', label: 'Autre' }
  ];

  // Cinq ans : au-delà, ce n'est plus un retard, c'est une reprise d'archives — et réclamer soixante
  // mois par mail ne fait bouger personne.
  const MAX_MOIS_ATTENDUS = 60;
  // Les réglages de la SAISIE (9.3.0). Ils sont tous réglables, et c'est voulu : les touches d'une
  // grille de saisie ne s'inventent pas, elles se reprennent de celles que le comptable a déjà dans
  // les doigts. Tant que personne n'a regardé le pilote travailler, ce qui est ici n'est qu'une
  // proposition — et une proposition qu'on change dans un écran, pas dans une version.
  const DEFAULT_SAISIE = {
    journalParDefaut: '',        // vide = le dernier journal utilisé sur ce dossier
    dateComplete: true,          // false = on ne tape que le jour, dans le mois en cours
    validerParLot: true,         // proposer « valider tout le journal du mois » en plus du geste pièce par pièce
    touches: {
      ligneSuivante: 'Enter',
      solder: 'Tab',             // sur la dernière ligne : le reste se pose tout seul
      recopier: 'F2',            // recopier la ligne du dessus
      dupliquer: 'F4',           // dupliquer la pièce entière
      valider: 'Control+Enter'
    }
  };
  // (1.333.0) Ce que fait chaque touche, dit comme les Réglages le disent. Une touche ne fait qu'UN geste : donnée à deux,
  // la grille n'en fait qu'un, et l'autre ne se fait plus jamais au clavier, sans un mot (vu à la souris : « Solder la
  // pièce » posé sur F2, déjà « Recopier la ligne du dessus »). La première paire en double, ou null.
  const GESTES_DE_SAISIE = {
    ligneSuivante: 'Ligne suivante', solder: 'Solder la pièce', recopier: 'Recopier la ligne du dessus',
    dupliquer: 'Dupliquer la pièce', valider: 'Enregistrer et valider'
  };
  function toucheEnDouble(touches) {
    const vues = {};
    for (const k of Object.keys(GESTES_DE_SAISIE)) {
      const t = String((touches || {})[k] || DEFAULT_SAISIE.touches[k] || '').trim().toLowerCase();
      if (!t) continue;
      if (vues[t]) return { touche: String((touches || {})[k] || DEFAULT_SAISIE.touches[k]), deja: vues[t], geste: k };
      vues[t] = k;
    }
    return null;
  }
  // `theme` (9.4.3) : « light », « dark » ou « auto » (le réglage du système). L'app entreprise a le
  // sien depuis la 1.6.0 ; le Cabinet n'en avait AUCUN — pas une ligne — donc une fenêtre blanche
  // éblouissante à côté de tout le reste sur un poste réglé en sombre. Défaut `auto` : on suit le
  // système plutôt que d'imposer un choix que personne n'a fait.
  // `depots` (9.4.6) : les échéances qu'on a POINTÉES, une par une. SkanFact ne dépose rien et ne se
  // connecte à aucune administration — c'est un pense-bête, pas un accusé de réception (règle
  // 5.2.0). On pointe une OCCURRENCE (`tva-m@2026-05-15`), jamais une règle : faire taire « TVA »
  // ferait taire tous les mois suivants, et c'est le défaut que la 7.21.0 a corrigé côté entreprise.
  // `formatCopie` (10.14.1, D1) : la forme d'un montant qu'on COPIE pour le coller sur un portail
  // (e-jibaya, CNSS). Aucune n'est garantie : le cahier du portail ne se lit pas d'ici, et un format
  // qui change un jour se change dans la liste, pas dans une version. Défaut « point » : c'est ce
  // qu'accepte un champ numérique de navigateur. À VÉRIFIER avec le comptable pilote.
  const DEFAULT_SETTINGS = { relanceDay: 10, seuilPieces: 20, deadlines: null, saisie: null, theme: 'auto', depots: [], formatCopie: 'point' };
  const DEFAULT_STATE = {
    format: FORMAT,
    cabinet: { name: '', email: '', phone: '', publicKey: '', privateKey: '' },
    dossiers: [],
    licence: null,
    // Ce que l'exemple chargé sait de lui-même : la version qui l'a fabriqué et le mois sur lequel
    // il a été recalé. Les deux servent à le REFAIRE tout seul (9.4.2) — `null` tant qu'aucun
    // exemple n'est chargé.
    exemple: null,
    // Les guides d'écritures vivent au niveau du CABINET : un comptable écrit « achat avec TVA »
    // une fois, pas soixante fois. Un dossier peut en ajouter (`dossiers[].guides`), jamais en
    // retirer — surcharger n'est pas censurer.
    guides: [],
    // Les collaborateurs (9.9.0). Vide = cabinet d'une personne : tout est permis, et rien ne
    // change à l'écran tant que personne n'est déclaré.
    collaborateurs: [],
    // Le questionnaire de fin d'exercice et les cycles de révision (9.10.0). Vides tous les deux :
    // la méthode de révision appartient au comptable, pas à nous. Cycles vides = ceux que le
    // moteur PROPOSE (`CYCLES_REVISION`).
    questionnaire: [], cycles: [],
    // Le modèle de liasse (10.0.0). Vide = celui que le moteur propose. Aucune rubrique n'est une
    // vérité : la présentation exacte du SCE n'est validée par personne, et « À VÉRIFIER » est
    // écrit sur chaque écran qui l'affiche.
    liasse: [],
    settings: { ...DEFAULT_SETTINGS }
  };

  // Une fiche de dossier complète. Tout ce qui est ajouté ici doit être FACULTATIF à la lecture :
  // un cabinet qui ouvre une base d'avant cette version ne doit rien perdre et rien voir casser.
  function migrateDossier(d) {
    d = d || {};
    return {
      id: d.id || '', name: d.name || '', matricule: d.matricule || '',
      email: d.email || '', phone: d.phone || '', contact: d.contact || '',
      note: d.note || '', archived: !!d.archived, demo: !!d.demo,
      // Créé à la main : le client n'utilise pas (encore) SkanFact. On ne lui réclame rien, mais il
      // compte dans le portefeuille — c'est ce qui permet au cabinet de voir ses 60 clients ici.
      manual: !!d.manual,
      // (1.390.275) Le code de chaque tiers dans l'ancien logiciel (Sage…), repris de sa balance des tiers : le FEC le porte.
      codesTiers: d.codesTiers && typeof d.codesTiers === 'object' ? Object.fromEntries(Object.entries(d.codesTiers).filter(([n, c]) => n && /^[0-9A-Za-z._-]{1,40}$/.test(String(c)))) : {},
      planCabinet: d.planCabinet && typeof d.planCabinet === 'object' ? Object.fromEntries(Object.entries(d.planCabinet).filter(([n, l]) => /^[0-9][0-9A-Za-z]{0,19}$/.test(n) && String(l || '').trim())) : {},
      rolesCabinet: d.rolesCabinet && typeof d.rolesCabinet === 'object' ? Object.fromEntries(Object.entries(d.rolesCabinet).filter(([r, c]) => /^[a-zA-Z]{2,30}$/.test(r) && /^[0-9][0-9A-Za-z]{0,19}$/.test(String(c || '')))) : {},
      // (1.168.0) Ce que le client a confié au cabinet (plateforme) : null quand on ne le sait pas, ou dossier tenu.
      perimetre: Array.isArray(d.perimetre) ? d.perimetre.map(String) : null,
      // (1.172.0) Depuis quand le dossier est relié au cabinet (le début de son mandat, AAAA-MM) : vide pour un dossier tenu.
      relieDepuis: /^\d{4}-(0[1-9]|1[0-2])$/.test(String(d.relieDepuis || '')) ? String(d.relieDepuis) : '',
      // Premier mois attendu de ce client. Vide = le premier mois reçu. C'est ce qui permet de dire
      // « je reprends ce dossier à partir de janvier » et d'être alerté sur les mois d'avant.
      from: /^\d{4}-\d{2}$/.test(String(d.from || '')) ? d.from : '', declareAvant: /^\d{4}-\d{2}$/.test(String(d.declareAvant || '')) ? d.declareAvant : '',
      regime: d.regime || '', tvaPeriod: d.tvaPeriod || '', fees: Number(d.fees) || 0,
      // 10.14.1 (DECL D2) — le matricule CNSS de l'EMPLOYEUR et son code d'exploitation (0000 pour
      // le code ordinaire) : le fichier de télédéclaration du trimestre en a besoin. Même règle que
      // les champs plus bas : absents d'ici, ils seraient jetés au prochain chargement.
      cnssEmployeur: String(d.cnssEmployeur || ''), cnssCode: String(d.cnssCode || ''),
      // (plateforme) 1.72.0 — l'adresse et le gérant du client, que ses documents impriment (le bulletin, les documents du
      // personnel). Même règle que les champs d'ici : absents de cette liste, ils seraient jetés au prochain chargement.
      adresse: String(d.adresse || ''), gerant: String(d.gerant || ''),
      // (plateforme) 1.169.0 — sa forme (SARL, SUARL…), sa ville, la fonction de son contact : la liste des Dossiers les montre.
      forme: String(d.forme || ''), ville: String(d.ville || ''), fonction: String(d.fonction || ''), activite: String(d.activite || ''),
      // (plateforme) 1.175.0 — qui paie ses déclarations : « client » quand il les paie lui-même (les Échéances le disent).
      paieDecl: d.paieDecl === 'client' ? 'client' : '',
      createdAt: d.createdAt || null,
      // L'historique des relances. Sans lui, le lundi suivant on ne sait plus qui a été relancé.
      relances: Array.isArray(d.relances) ? d.relances.map(r => ({
        at: r.at || null, months: Array.isArray(r.months) ? r.months : [],
        via: r.via || 'email', note: r.note || ''
      })) : [],
      // La clé publique ÉPINGLÉE de ce client (9.2.0) et la trace de son épinglage. Ces quatre
      // champs DOIVENT figurer ici : un champ absent de cette liste est un champ que `migrate`
      // jette au prochain chargement, en silence — c'est le défaut de `matricule` trouvé en 6.8.0,
      // et ici il désarmerait la vérification d'origine sans que rien ne le dise.
      clePublique: d.clePublique || '',
      cleEmpreinte: d.cleEmpreinte || '',
      cleEpingleeLe: d.cleEpingleeLe || null,
      // 9.3.0 — même règle que les quatre champs ci-dessus : absents d'ici, ils seraient jetés au
      // prochain chargement, en silence. Un abonnement perdu, c'est un loyer qui cesse d'être
      // écrit sans que personne ne le remarque avant le bilan.
      abonnements: Array.isArray(d.abonnements) ? d.abonnements : [],
      // 9.4.0 — ce qui décide si ce dossier se compte dans la licence du cabinet. Même règle que
      // les champs ci-dessus : absents d'ici, ils seraient jetés au prochain chargement, et le
      // comptage se mettrait à facturer des dossiers qui ne le devaient pas.
      clientLicence: (d.clientLicence && typeof d.clientLicence === 'object') ? d.clientLicence : null,
      derniereValidation: d.derniereValidation || '',
      guides: Array.isArray(d.guides) ? d.guides : [],
      // Le dernier journal utilisé sur CE dossier : c'est lui qu'on propose à l'ouverture de la
      // grille. Un journal d'un autre client n'apprend rien.
      dernierJournal: d.dernierJournal || '',
      // 9.5.0 — le compte bancaire proposé à l'import d'un relevé, et le « ± n jours » de CE
      // dossier : une petite affaire encaisse le jour même, un gros client a trois jours de
      // décalage. Réglable, donc enregistré — sinon le réglage repartirait à zéro à chaque
      // ouverture, ce qui est la façon la plus sûre de faire croire qu'il ne sert à rien.
      banque: (d.banque && typeof d.banque === 'object') ? d.banque : null,
      // 9.9.0 — les droits SUR CE DOSSIER, collaborateur par collaborateur. Absent d'ici, le
      // droit posé sur un dossier serait jeté au prochain chargement et chacun retomberait sur son
      // rôle général : le seul cas où ça se verrait est celui où ça compte — quelqu'un qui n'avait
      // pas le droit de valider ici l'aurait à nouveau, sans un mot.
      droits: (d.droits && typeof d.droits === 'object' && !Array.isArray(d.droits)) ? d.droits : {},
      // 10.15.0 (H4) — les barèmes de paie propres à CE dossier, dont les taux par contrat (CIVP,
      // Karama, saisonnier). Lus depuis la 10.3.0 (`KC.baremesPaie(dossier.paie)`) et jamais gardés :
      // absent d'ici, un régime réglé serait jeté au prochain chargement, et le bulletin suivant
      // retiendrait la CNSS d'un CIVP exonéré sans que rien ne le dise.
      paie: (d.paie && typeof d.paie === 'object' && !Array.isArray(d.paie)) ? d.paie : {},
      audit: Array.isArray(d.audit) ? d.audit : [],
      // Les mois du client, tels que le pont les rend (`moisVersPaquets`) : le nom vient des paquets d'avant.
      packs: Array.isArray(d.packs) ? d.packs : []
    };
  }



  // ================================================================ LES COLLABORATEURS (9.9.0)
  //
  // Un cabinet de plus d'une personne. Trois rôles, et ils se contiennent l'un l'autre :
  // `supervision` ⊃ `validation` ⊃ `saisie`.
  //
  // **Ce qui est décidé, et pourquoi** : une identité DÉCLARÉE, pas un mot de passe par
  // collaborateur. Le mot de passe du cabinet ouvre déjà toute la base — celle de soixante
  // entreprises — donc un second mot de passe par personne ne protégerait rien de plus : qui
  // connaît le premier lit tout. Ce que l'identité apporte, ce n'est pas le secret, c'est
  // l'ATTRIBUTION (qui a validé cette écriture) et les DROITS (qui a le droit de la valider).
  // Prétendre le contraire serait exactement le genre d'affirmation que cette application
  // s'interdit depuis « 7 pièces vérifiées, intactes » (Cabinet 1.0.0), et l'écran le dit.
  // **À VÉRIFIER avec le cabinet pilote** : un mot de passe par collaborateur devient utile le jour
  // où un cabinet le demande — c'est alors une décision, pas un effet de bord.
  //
  // **La valeur par défaut est celle qui ne fait rien** (9.1.1) : tant qu'AUCUN collaborateur n'est
  // déclaré, tout est permis et rien ne change à l'écran. Un cabinet d'une personne — c'est-à-dire
  // tous ceux d'aujourd'hui — ne doit pas se retrouver enfermé dehors par une mise à jour.
  const ROLES_COLLAB = ['saisie', 'validation', 'supervision'];
  const RANG_ROLE = { saisie: 1, validation: 2, supervision: 3 };
  const LIBELLE_ROLE = {
    saisie: 'Saisie', validation: 'Saisie et validation', supervision: 'Supervision'
  };
  const DETAIL_ROLE = {
    saisie: 'Écrit au brouillard, importe, rapproche. Ne valide pas.',
    validation: 'Tout ce que fait la saisie, plus la validation, le lettrage et les déclarations.',
    supervision: 'Tout, plus la clôture d\'un exercice et la gestion des collaborateurs.'
  };

  function migrateCollaborateur(c) {
    c = c || {};
    return {
      id: String(c.id || ''),
      nom: String(c.nom || '').trim(),
      role: ROLES_COLLAB.includes(c.role) ? c.role : 'saisie',
      actif: c.actif !== false,
      creeLe: c.creeLe || null,
      // Le poste sur lequel cette personne travaille d'habitude. Indicatif : il sert à proposer la
      // bonne identité à l'ouverture, jamais à interdire quoi que ce soit — quelqu'un qui dépanne
      // sur le poste d'un autre reste lui-même.
      poste: String(c.poste || '')
    };
  }

  const collaborateurs = state => (state && Array.isArray(state.collaborateurs) ? state.collaborateurs : []).filter(c => c.actif);
  const collaborateurDe = (state, id) => collaborateurs(state).find(c => c.id === String(id || '')) || null;

  // Le rôle de quelqu'un SUR UN DOSSIER. Un droit posé sur le dossier l'emporte sur le rôle général
  // — c'est le sens de « droits par dossier » : quelqu'un qui valide partout peut n'être que
  // saisisseur sur le dossier d'un proche, et l'inverse est vrai aussi.
  //
  // Rend `'libre'` quand aucun collaborateur n'est déclaré : il n'y a alors personne à qui refuser
  // quoi que ce soit.
  function roleSurDossier(state, dossierId, collabId) {
    if (!collaborateurs(state).length) return 'libre';
    const c = collaborateurDe(state, collabId);
    if (!c) return '';
    const d = (state.dossiers || []).find(x => x.id === dossierId);
    const pose = d && d.droits && ROLES_COLLAB.includes(d.droits[c.id]) ? d.droits[c.id] : '';
    return pose || c.role;
  }

  // La porte unique des droits. Elle rend un objet, jamais un booléen nu : un refus dit TROIS
  // choses — ce qui est refusé, pourquoi, et qui peut le faire (7.0.0).
  function peut(state, dossierId, collabId, geste) {
    const exige = RANG_ROLE[geste] || RANG_ROLE.saisie;
    const role = roleSurDossier(state, dossierId, collabId);
    if (role === 'libre') return { ok: true, role: 'libre' };
    if (!role) {
      return { ok: false, role: '', motif: 'Ce poste ne dit pas qui travaille dessus.',
        geste: 'Choisis ton nom dans les Réglages, panneau « Collaborateurs ».' };
    }
    if ((RANG_ROLE[role] || 0) >= exige) return { ok: true, role };
    const c = collaborateurDe(state, collabId);
    const qui = collaborateurs(state).filter(x => (RANG_ROLE[roleSurDossier(state, dossierId, x.id)] || 0) >= exige);
    return {
      ok: false, role, exige: geste,
      motif: `${c ? c.nom : 'Ce collaborateur'} a le rôle « ${LIBELLE_ROLE[role]} » sur ce dossier : ce geste demande « ${LIBELLE_ROLE[geste] || geste} ».`,
      geste: qui.length
        ? `${qui.map(x => x.nom).join(', ')} ${qui.length > 1 ? 'peuvent' : 'peut'} le faire.`
        // 10.14.0 — sans superviseur, personne ne peut « donner » ce rôle : la gestion de l'équipe
        // est alors ouverte à tous (`peutGererCollaborateurs`), et c'est là qu'il se change. Le refus
        // envoyait chercher un superviseur qui n'existe pas — un refus qui promet une sortie qui
        // n'existe pas (10.12.0). Vu au test humain : un cabinet qui s'était déclaré « Saisie ».
        : !collaborateurs(state).some(x => x.role === 'supervision')
          ? `Aucun superviseur n'est déclaré : ce rôle se change dans ${CHEMIN_EQUIPE}.`
          : 'Personne n\'a encore ce rôle sur ce dossier : un superviseur peut le donner dans la fiche du dossier.'
    };
  }

  // Où l'équipe se règle — une phrase qui dit où cliquer est une promesse (10.9.2) : un test la
  // confronte aux onglets et aux panneaux réels des Réglages.
  const CHEMIN_EQUIPE = 'Réglages → Mon cabinet → L\'équipe';

  // Les dossiers CONFIÉS à quelqu'un : ceux où un droit est posé explicitement pour lui. C'est une
  // question différente de « a-t-il le droit d'y toucher ? » — tout le monde a un rôle général, donc
  // tout le monde peut travailler partout tant qu'on ne restreint rien. Ce qui fait un « À faire »
  // personnel, c'est l'ATTRIBUTION : ce dossier est à moi. Personne n'a rien de confié → la liste
  // est vide, et l'écran le DIT avec le geste (ouvrir la fiche, poser un droit), plutôt que de
  // montrer tout le cabinet sous le nom d'une personne.
  function dossiersConfies(state, collabId) {
    const id = String(collabId || '');
    return (state.dossiers || []).filter(d => d.droits && ROLES_COLLAB.includes(d.droits[id]));
  }

  // ================================================================ LA PRODUCTION (9.9.0)
  //
  // Par dossier et par mois : reçu → saisi → révisé → déclaré, qui et depuis quand. Tout est LU — les mois écrits du
  // client pour « reçu », l'index des livres pour le reste — jamais tenu à la main : une liste d'états qu'on coche est
  // fausse le jour où quelqu'un oublie de cocher.

  // `index` est l'index des livres de CE dossier (`livre-index.json`), pas le livre lui-même : le
  // tableau de production d'un portefeuille de soixante dossiers ne peut pas ouvrir et déchiffrer
  // cent quatre-vingts livres pour dessiner une grille (c'est la mesure de la 9.1.0 qui l'interdit).
  function productionDuDossier(dossier, index, todayIso, graceDay) {
    const parMois = {};
    const exercices = (index && index.exercices) || [];
    exercices.forEach(ex => {
      const p = (ex && ex.production) || {};
      Object.keys(p).forEach(m => { parMois[m] = p[m]; });
    });
    // Un dossier TENU AU CABINET (10.12.0, vu au test humain) n'envoie aucun paquet : ses mois sont
    // ceux de ses LIVRES, du premier mois de l'exercice à celui qui vient de finir. Sans eux, le
    // garage de l'exemple — sept déclarations déposées et payées — paraissait « hors mission » sur
    // toute sa ligne, pendant que sa Déclaration disait juillet « payé » : deux écrans qui se
    // contredisent (6.8.1). Et sa chaîne commence à la SAISIE : « pas encore reçu » ne se dit pas
    // d'un client à qui l'on ne réclame jamais de paquet (`recu` vaut null — ne pas savoir n'est
    // pas « non », 9.6.0). Un dossier SUR SkanFact, lui, ne prend pas ses mois dans son livre : on
    // ne lui attribue pas un retard sur des mois qu'on ne lui a jamais réclamés.
    const tenu = !!(dossier && dossier.manual);
    const liste = dossierMonths(dossier, todayIso, graceDay).map(m => ({ month: m.month, label: m.label, pack: m.pack, state: m.state }));
    if (tenu) {
      const dernier = addMonth(String(todayIso || today()).slice(0, 7), -1);   // le mois en cours n'est jamais dû
      const vus = new Set(liste.map(m => m.month));
      // 26/09 — un mois AVANT le début de mission n'est pas à saisir ici : un client repris en
      // septembre avait mai, juin et juillet « à saisir » en rouge dans les Échéances, alors que ces
      // déclarations sont celles du prédécesseur — et la fiche promettait l'inverse (« Avant le début
      // de mission : rien n'est réclamé »). Un mois de ce temps-là qui PORTE des écritures reste : c'est
      // du travail fait, pas une réclamation.
      const mission = dossier.from ? debutDeMission(dossier, todayIso) : '';
      exercices.forEach(ex => {
        const du = String((ex && ex.du) || '').slice(0, 7);
        const au = String((ex && ex.au) || '').slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(du) || !/^\d{4}-\d{2}$/.test(au)) return;
        monthsBetween(du, au < dernier ? au : dernier).forEach(m => {
          if (mission && m < mission && !(Number((parMois[m] || {}).ecritures) > 0)) return;
          if (!vus.has(m)) { vus.add(m); liste.push({ month: m, label: monthLabel(m), pack: null, state: 'tenu' }); }
        });
      });
      liste.sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
    }
    // (1.390.271, essai « Cabinet » n° 8) Un mois que le comptable d'avant a déjà déclaré (`declareAvant`, la fiche) est
    // déclaré : il se saisit encore pour le bilan, il ne se déclare pas une seconde fois, et rien n'est en retard.
    const avantDe = dossier && /^\d{4}-\d{2}$/.test(String(dossier.declareAvant || '')) ? dossier.declareAvant : '';
    return liste.map(m => {
      const p0 = parMois[m.month] || {};
      const avant = !!avantDe && m.month <= avantDe && !p0.declare;
      const p = avant ? { ...p0, declare: true } : p0;
      const recu = tenu ? null : !!m.pack;
      const saisi = Number(p.ecritures) || 0;
      return {
        mois: m.month, label: m.label, recu, etat: tenu ? 'tenu' : m.state, pack: m.pack || null,
        saisi, validees: Number(p.validees) || 0, brouillards: Number(p.brouillards) || 0,
        // `null` et non `false` : sans livre sur cet exercice, on ne SAIT pas — et ne pas savoir
        // n'est pas « non ». L'écran écrit « — » (règle des cases fiscales, 9.6.0).
        revise: p.revise === undefined ? null : !!p.revise,
        declare: p.declare === undefined ? null : !!p.declare,
        qui: p.qui || '', depuis: p.depuis || null, avant,
        // L'étape où ce mois EST BLOQUÉ, c'est-à-dire la première qui n'est pas franchie.
        //
        // « Révisé » ne BLOQUE rien, et c'est une décision : il n'a pas encore d'écrivain — la
        // 9.10.0 le remplira — donc le faire barrer la route mettrait TOUS les mois de TOUS les
        // dossiers à « bloqué à la révision » le jour de la livraison, et une grille entièrement
        // rouge n'apprend rien à personne. Un mois déclaré est au bout de la chaîne, révisé ou
        // non. (1.390.396, N58) UN état par mois, celui des Échéances (`echeances`), de la fiche et de la liste des dossiers :
        // « à réviser » tant qu'une écriture attend au brouillard, « prêt » une fois tout validé. Le tableau de bord
        // attendait en plus que la révision soit arrêtée : « À réviser 3 · Prête 0 » pour un mois que les Échéances
        // disaient prêt à déclarer. La révision garde sa ligne dans la fiche du mois.
        etape: recu === false ? 'recu' : !saisi ? 'saisi' : p.declare ? 'fini' : Number(p.brouillards) > 0 ? 'revise' : 'declare'
      };
    });
  }

  // Le tableau entier : une ligne par dossier, ses mois, et combien sont bloqués où.
  function production(state, index, opts) {
    const o = opts || {};
    const jour = (state.settings || {}).relanceDay;
    return (state.dossiers || [])
      .filter(d => !d.archived && (o.avecExemple !== false || !d.demo))
      .map(d => {
        const mois = productionDuDossier(d, (index && index[d.id]) || null, o.today, jour);
        return {
          id: d.id, name: d.name, matricule: d.matricule || '', demo: !!d.demo, manual: !!d.manual,
          mois, recus: mois.filter(m => m.recu).length, saisis: mois.filter(m => m.saisi).length,
          declares: mois.filter(m => m.declare).length,
          aSaisir: mois.filter(m => m.etape === 'saisi').length,
          dernier: mois.filter(m => m.recu).slice(-1)[0] || null
        };
      })
      .sort((a, b) => (b.aSaisir - a.aSaisir) || parNom(a.name, b.name));
  }

  function migrate(state) {
    const s = { ...DEFAULT_STATE, ...(state && typeof state === 'object' ? state : {}) };
    s.cabinet = { ...DEFAULT_STATE.cabinet, ...(s.cabinet || {}) };
    s.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
    const day = Number(s.settings.relanceDay);
    s.settings.relanceDay = day >= 1 && day <= 28 ? Math.round(day) : 10;
    // (1.197.0) Le jour du mois suivant où tout doit être là (« Quand les pièces arrivent ») : un réglage du cabinet.
    const seuil = Number(s.settings.seuilPieces);
    s.settings.seuilPieces = seuil >= 1 && seuil <= 31 ? Math.round(seuil) : 20;
    // Les jours d'échéance : aucun n'est une vérité, tous sont réglables, et un réglage aberrant
    // retombe sur l'usage plutôt que de faire disparaître l'échéance du calendrier.
    const dl = { ...DEFAULT_DEADLINES, ...(s.settings.deadlines || {}) };
    ['tvaDay', 'cnssDay', 'tvaDayPP'].forEach(k => {
      const v = Number(dl[k]);
      dl[k] = v >= 1 && v <= 31 ? Math.round(v) : DEFAULT_DEADLINES[k];
    });
    s.settings.deadlines = dl;
    // Les réglages de saisie (9.3.0). `touches` se fusionne touche par touche : quelqu'un qui n'en
    // a redéfini qu'une ne doit pas perdre les autres, et une version qui en ajoute une nouvelle
    // doit la donner à ceux qui ont déjà réglé les leurs.
    const sa = { ...DEFAULT_SAISIE, ...(s.settings.saisie || {}) };
    sa.touches = { ...DEFAULT_SAISIE.touches, ...((s.settings.saisie || {}).touches || {}) };
    sa.journalParDefaut = String(sa.journalParDefaut || '').toUpperCase().slice(0, 5);
    sa.dateComplete = sa.dateComplete !== false;
    sa.validerParLot = sa.validerParLot !== false;
    s.settings.saisie = sa;
    // Un thème inconnu retombe sur « auto » : une valeur inventée ne doit pas laisser l'application
    // dans un état qu'aucun écran ne propose.
    if (!['light', 'dark', 'auto'].includes(s.settings.theme)) s.settings.theme = 'auto';
    if (!FORMATS_COPIE.some(f => f.id === s.settings.formatCopie)) s.settings.formatCopie = 'point';
    // Absent de cette liste, le pointage serait jeté au prochain démarrage et chaque échéance
    // déposée se remettrait à crier — en silence (défaut `matricule`, 6.8.0).
    // Les régimes déclarés par le cabinet (F-9.6.0-12). Absents d'ici, ils seraient jetés au
    // prochain chargement et le calendrier redeviendrait le même pour tous — sans un mot.
    s.settings.regimes = (Array.isArray(s.settings.regimes) ? s.settings.regimes : [])
      .map(migrateRegime).filter(r => r.id && r.label);
    s.settings.depots = (Array.isArray(s.settings.depots) ? s.settings.depots : [])
      // Le mois et le jour sont bornés, pas seulement comptés : « tva-m@2026-13-99 » ne pourra
      // jamais désigner une échéance réelle, donc il n'a rien à faire dans les données — il y
      // traînerait pour toujours à faire taire on ne sait quoi.
      .map(x => String(x || ''))
      .filter(x => /^[a-z-]+@\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x));
    s.guides = Array.isArray(s.guides) ? s.guides : [];
    // La licence du cabinet (9.4.0). Elle vit dans l'état CHIFFRÉ, donc elle voyage avec la clé de
    // secours : un cabinet qui change d'ordinateur retrouve sa licence en même temps que ses
    // paquets. Et elle est attachée à son EMPREINTE, qui ne change pas non plus.
    s.licence = (s.licence && typeof s.licence === 'object') ? s.licence : null;
    // Le repère de l'exemple (9.4.2). Absent de cette liste, il serait jeté au prochain chargement
    // — et l'exemple se referait à CHAQUE ouverture, silencieusement (défaut `matricule`, 6.8.0).
    s.exemple = (s.exemple && typeof s.exemple === 'object') ? s.exemple : null;
    // 9.9.0 — les collaborateurs. Même règle que tout ce qui précède : absents d'ici, ils seraient
    // jetés au prochain chargement, et un cabinet de trois personnes redeviendrait anonyme sans un
    // mot — la piste d'audit cesserait de dire QUI, ce qui est le seul point de cette version.
    s.collaborateurs = (Array.isArray(s.collaborateurs) ? s.collaborateurs : [])
      .map(migrateCollaborateur).filter(c => c.id && c.nom);
    // 9.10.0 — le questionnaire de fin d'exercice et les cycles de révision, au niveau du CABINET
    // comme les guides : on les écrit une fois pour soixante clients. Les deux partent VIDES — les
    // cinq questions les plus fréquentes du pilote ne sont pas connues, et les inventer serait
    // écrire sa méthode à sa place. Absents d'ici, ils seraient jetés au prochain chargement.
    // 10.0.0 — le modèle de liasse, au niveau du cabinet lui aussi : on l'ajuste une fois pour
    // soixante clients. Vide = celui que le moteur PROPOSE. Absent d'ici, il serait jeté au
    // prochain chargement et le cabinet devrait le refaire chaque matin (défaut `matricule`, 6.8.0).
    s.liasse = (Array.isArray(s.liasse) ? s.liasse : []).map(r => ({
      id: String((r && r.id) || '').trim(), etat: String((r && r.etat) || '').trim(),
      label: String((r && r.label) || '').trim(),
      comptes: (Array.isArray(r && r.comptes) ? r.comptes : []).map(c => String(c).trim()).filter(Boolean),
      signe: Number(r && r.signe) === -1 ? -1 : 1,
      deduit: !!(r && r.deduit), charge: !!(r && r.charge), resultat: !!(r && r.resultat),
      // 10.10.0 (C-08) : une rubrique qui prend les DEUX sens de solde (un résultat reporté peut
      // être une perte). Absent d'ici, le drapeau serait jeté au chargement et la perte ressortirait.
      deuxSens: !!(r && r.deuxSens)
    })).filter(r => r.id && r.label && r.etat);
    s.questionnaire = (Array.isArray(s.questionnaire) ? s.questionnaire : [])
      .map(q => ({ question: String((q && q.question != null ? q.question : q) || '').trim() }))
      .filter(q => q.question);
    s.cycles = (Array.isArray(s.cycles) ? s.cycles : []).map(c => ({
      id: String((c && c.id) || '').trim(), label: String((c && c.label) || '').trim(),
      prefixes: (Array.isArray(c && c.prefixes) ? c.prefixes : []).map(p => String(p).trim()).filter(Boolean)
    })).filter(c => c.id && c.label);
    // 9.5.0 — les deux tables de la banque, au niveau du CABINET : un comptable associe les
    // colonnes d'une banque une fois pour ses soixante clients, et reconnaît « STEG » une fois.
    // Absentes d'ici, elles seraient jetées au prochain chargement et il faudrait tout réassocier
    // à chaque import, sans un mot (défaut `matricule`, 6.8.0).
    s.banques = (s.banques && typeof s.banques === 'object' && !Array.isArray(s.banques)) ? s.banques : {};
    s.libelles = Array.isArray(s.libelles) ? s.libelles : [];
    s.dossiers = Array.isArray(s.dossiers) ? s.dossiers.map(migrateDossier) : [];
    s.format = FORMAT;
    return s;
  }

  // Une date TAPÉE, dans la grille de saisie (9.3.0). Le comptable tape « 4 », « 4/3 », « 04/03/26 »,
  // « 2026-03-04 » ou « 040326 » au pavé numérique — et il tape vite. N'accepter qu'une seule forme,
  // c'est lui faire lever les mains du clavier pour aller chercher un calendrier à la souris : très
  // exactement ce que cette grille existe pour éviter.
  //
  // Tout est ramené à un JOUR DU CALENDRIER (AAAA-MM-JJ), jamais à un instant (règle 5.2.3), et une
  // date qui n'existe pas (le 30 février) rend la chaîne vide plutôt qu'un jour voisin inventé.
  function dateTapee(texte, annee, moisDefaut) {
    const t = String(texte || '').trim().replace(/[.\s-]/g, '/').replace(/\/+/g, '/');
    const iso = String(texte || '').trim();
    const an = Number(annee) || Number(String(moisDefaut || '').slice(0, 4)) || 0;
    const moisD = Number(String(moisDefaut || '').slice(5, 7)) || 0;
    const fini = (y, m, d) => {
      if (!y || !(m >= 1 && m <= 12) || !(d >= 1)) return '';
      const dernier = new Date(Date.UTC(y, m, 0)).getUTCDate();
      if (d > dernier) return '';
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    };
    let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(iso))) return fini(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) return fini(+m[3], +m[2], +m[1]);
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(t))) return fini(2000 + +m[3], +m[2], +m[1]);
    if ((m = /^(\d{1,2})\/(\d{1,2})$/.exec(t))) return fini(an, +m[2], +m[1]);
    if ((m = /^(\d{1,2})$/.exec(t))) return fini(an, moisD, +m[1]);
    if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(t))) return fini(+m[3], +m[2], +m[1]);
    if ((m = /^(\d{2})(\d{2})(\d{2})$/.exec(t))) return fini(2000 + +m[3], +m[2], +m[1]);
    return '';
  }

  // Les guides utilisables sur un dossier : ceux du cabinet, plus les siens. Un guide du dossier qui
  // porte le même `id` qu'un guide du cabinet le REMPLACE — c'est la surcharge, et elle vaut mieux
  // qu'un doublon dans la liste, où l'on ne saurait pas lequel est le bon.
  function guidesDuDossier(state, dossier) {
    const cab = Array.isArray(state && state.guides) ? state.guides : [];
    const loc = Array.isArray(dossier && dossier.guides) ? dossier.guides : [];
    const par = new Map();
    cab.forEach(g => par.set(g.id, { ...g, portee: 'cabinet' }));
    loc.forEach(g => par.set(g.id, { ...g, portee: 'dossier' }));
    return Array.from(par.values()).sort((a, b) => parNom(a.nom, b.nom));
  }

  // L'identité d'un dossier vient du MATRICULE FISCAL quand il existe : c'est le seul identifiant
  // stable d'une entreprise. Un nom se corrige, se raccourcit, change de forme juridique — et deux
  // clients peuvent s'appeler « Ben Ali ». Sans matricule, on retombe sur le nom normalisé.
  // Garder TOUTES les lettres, pas seulement l'alphabet latin. « شركة الأمان » et « مخبزة الياسمين »
  // donnaient tous deux la clé vide « NOM: » : dans un portefeuille tunisien, tous les clients dont
  // la raison sociale est en arabe tombaient dans un SEUL dossier, et leurs paquets s'écrasaient les
  // uns les autres. Un cabinet de Sfax qui colle ses soixante clients en aurait perdu la moitié.
  const sansAccents = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u00e6/g, 'ae');
  function normNom(s) {
    return String(s || '').normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toUpperCase();
  }
  // L'identifiant d'un dossier : son matricule fiscal, sinon son nom ; jamais de clé vide (elle ferait tomber tous les
  // sans-nom dans le même dossier).
  function dossierKey(matricule, nom) {
    const mf = String(matricule || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (mf) return 'MF:' + mf;
    const n = normNom(nom);
    return n ? 'NOM:' + n : '';
  }

  // Créer un dossier à la main : le cabinet a soixante clients, deux sous SkanFact. Sans ça,
  // l'application ne montre que la portion congrue de son portefeuille et ne sert à rien tant que
  // tout le monde n'a pas migré.
  function newDossier(fields) {
    const f = fields || {};
    const id = dossierKey(f.matricule, f.name);
    return migrateDossier({ ...f, id, manual: true, packs: [] });
  }

  // Lire une liste de clients collée depuis un tableur ou un carnet d'adresses. Un cabinet a
  // soixante clients : les saisir un par un dans un formulaire, personne ne le fera, et
  // l'application resterait vide le jour de la démonstration.
  // Une ligne = un client. Les colonnes, quand il y en a : nom ; matricule ; email ; téléphone.
  // On accepte le point-virgule et la tabulation (ce que produisent Excel et Numbers en français).
  const ENTETE_NOM = /^(noms?( (du|de la) (client|dossier|société|entreprise))?|clients?|raison sociale|soci[ée]t[ée]s?|d[ée]nomination( sociale)?|entreprises?|dossiers?)$/i;
  const ENTETE_COLONNE = /^(matricule( fiscal)?|m\.? ?f\.?|identifiant( fiscal| unique)?|e-?mails?|courriel|t[ée]l[ée]phone|t[ée]l\.?|portable|gsm)$/i;
  // Un matricule fiscal tunisien : sept chiffres et une lettre, suivis ou non du code TVA, de la
  // catégorie et du numéro d'établissement (« 1234567A/M/A/000 »). Sept chiffres seuls passent aussi :
  // c'est ainsi qu'un client le recopie souvent.
  const RE_MATRICULE = /^\d{7}\s*[A-Za-z]?(\s*[/.-]?\s*[A-Za-z]\s*[/.-]?\s*[A-Za-z]\s*[/.-]?\s*\d{3})?$/;
  const RE_TELEPHONE = /^\+?[\d\s().-]{6,}$/;
  const TITRES_DOSSIER = [
    ['name', /^(noms?( (du|de la) (client|dossier|soci[ée]t[ée]|entreprise))?|clients?|raison sociale|soci[ée]t[ée]s?|d[ée]nomination( sociale)?|entreprises?|dossiers?)$/i],
    ['matricule', /^(matricule( fiscal)?|m\.? ?f\.?|identifiant( fiscal| unique)?|code tva)$/i],
    ['email', /^(e-?mails?|courriel|adresse (e-?mail|[ée]lectronique)|mail)$/i],
    ['phone', /^(t[ée]l[ée]phone|t[ée]l\.?|portable|gsm|mobile|num[ée]ro de t[ée]l[ée]phone)$/i],
    // (1.390.260, essai en production « Cabinet ») Ce que la fiche d'un client a déjà : une liste collée ne le perd plus.
    ['contact', /^(interlocuteur|contact|personne [àa] contacter|responsable)$/i],
    ['fonction', /^(sa )?fonction( du contact)?$/i],
    ['forme', /^(forme( juridique)?|statut( juridique)?)$/i],
    ['ville', /^(ville|localit[ée]|gouvernorat)$/i],
    ['activite', /^(activit[ée]s?( principale)?|secteur( d['’]activit[ée])?|m[ée]tier)$/i],
    ['adresse', /^(adresse( postale| du si[èe]ge)?|si[èe]ge)$/i],
    ['gerant', /^(g[ée]rant|dirigeant|repr[ée]sentant l[ée]gal)$/i],
    ['regime', /^r[ée]gime( fiscal)?$/i],
    ['tvaPeriod', /^(tva|p[ée]riodicit[ée]( tva| de la tva)?|d[ée]claration tva)$/i]
  ];
  // Un régime ou une périodicité de TVA écrits en toutes lettres dans le tableur, lus comme la fiche les choisit.
  const regimeLu = v => { const t = String(v || '').trim(); return !t ? '' : /r[ée]el/i.test(t) ? 'reel' : /forfait/i.test(t) ? 'forfaitaire' : 'autre'; };
  const tvaLue = v => { const t = String(v || '').trim(); return !t ? '' : /non|exon|pas/i.test(t) ? 'non-assujetti' : /trim/i.test(t) ? 'trimestrielle' : /mens/i.test(t) ? 'mensuelle' : ''; };
  // Les titres d'Excel décident des colonnes. Une colonne qu'on ne sait pas lire (Adresse, Ville…)
  // est ignorée et NOMMÉE, jamais versée dans un autre champ.
  function carteDesTitres(cols, ignorees) {
    const carte = {};
    cols.forEach((c, i) => {
      const t = TITRES_DOSSIER.find(([, re]) => re.test(c));
      if (t && carte[t[0]] === undefined) carte[t[0]] = i;
      else if (c) ignorees.push(c);
    });
    if (carte.name === undefined) carte.name = 0;
    return carte;
  }
  function champsParTitres(cols, carte) {
    const lu = k => (carte[k] === undefined ? '' : (cols[carte[k]] || ''));
    const f = { name: lu('name'), matricule: lu('matricule'), email: lu('email'), phone: lu('phone') };
    for (const k of ['contact', 'fonction', 'forme', 'ville', 'activite', 'adresse', 'gerant']) if (lu(k)) f[k] = lu(k);
    if (regimeLu(lu('regime'))) f.regime = regimeLu(lu('regime'));
    if (tvaLue(lu('tvaPeriod'))) f.tvaPeriod = tvaLue(lu('tvaPeriod'));
    return f;
  }
  // Sans titres : le nom d'abord, puis chaque cellule selon ce qu'elle EST — un « @ » est un email,
  // une suite de chiffres un téléphone, et seul ce qui ressemble à un matricule en devient un.
  // (1.390.137, CP-29) Une cellule qui n'est ni un email, ni un matricule, ni un téléphone n'est plus jetée en silence :
  // elle est rendue (`nonLues`), et l'aperçu la nomme (« pas-un-matricule » devenait un « — » sans un mot).
  function champsDevines(cols, nonLues) {
    const f = { name: cols[0] || '', matricule: '', email: '', phone: '' };
    cols.slice(1).forEach(v => {
      if (!v) return;
      if (v.includes('@')) { if (!f.email) f.email = v; return; }
      if (!f.matricule && RE_MATRICULE.test(v)) { f.matricule = v; return; }
      if (RE_TELEPHONE.test(v)) { if (!f.phone) f.phone = v; return; }
      if (nonLues) nonLues.push({ nom: f.name, valeur: v });
    });
    return f;
  }
  // Une adresse email qui ne peut pas recevoir de mail : sans « @ », sans domaine, ou sans point
  // après l'arobase (« amira@gmail »). On le SIGNALE, on ne refuse pas : c'est une faute de frappe
  // qu'on voit tout de suite, pas une règle qu'on impose.
  function emailDouteux(v) {
    const s = String(v || '').trim();
    return !!s && !/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(s);
  }
  function parseDossierLines(text, existants) {
    const vus = new Set((existants || []).map(d => d.id));
    // 10.14.1 — la clé d'un dossier est son matricule quand il en a un : « Pharmacie El Menzah »
    // collée SANS matricule prenait la clé NOM:… et passait à côté du dossier MF:… du même nom — le
    // client entrait une seconde fois, pendant que la bulle promettait « même nom : ignoré ». Un nom
    // déjà connu ne s'écarte que si les DEUX côtés portent un matricule, et qu'ils diffèrent : deux
    // homonymes aux matricules distincts sont deux entreprises.
    const parNom = new Map();
    (existants || []).forEach(d => { const n = normNom(d.name); if (n) parNom.set(n, (parNom.get(n) || []).concat([String(d.matricule || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()])); });
    const memeNom = f => {
      const n = normNom(f.name); if (!n || !parNom.has(n)) return false;
      const mf = String(f.matricule || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      return parNom.get(n).some(m => !m || !mf || m === mf);
    };
    const out = [], ignorés = [], colonnesIgnorees = [], nonLues = [], enDouble = [], deLaListe = new Set();
    // 10.14.1 (IMP-02) — trois défauts trouvés en collant une vraie liste Excel, à la souris :
    //  - le séparateur `\s*[;\t]\s*` avalait une cellule VIDE : entre deux tabulations, `\s*` mange la
    //    première, et toute la ligne se décalait d'une colonne. Le Café sans matricule prenait son
    //    TÉLÉPHONE pour matricule — c'est-à-dire pour identifiant de dossier (MF:22333444) ;
    //  - une ligne de titres était reconnue… puis jetée : l'ordre des colonnes d'Excel, qu'elle
    //    donnait en toutes lettres, n'était pas lu, et une colonne Adresse finissait en matricule ;
    //  - toute cellule qu'on ne savait pas classer devenait le matricule.
    // Désormais : une tabulation sépare exactement (une cellule vide reste vide), les titres
    // décident des colonnes quand il y en a, et seul ce qui RESSEMBLE à un matricule en devient un.
    const cellules = ligne => (ligne.includes('\t') ? ligne.split('\t') : ligne.split(';')).map(c => String(c || '').trim());
    let carte = null, premiere = true;
    String(text || '').split(/\r?\n/).forEach(ligne => {
      if (!ligne.trim()) return;
      const cols = cellules(ligne);
      // Une ligne d'entête copiée avec le tableau ne doit pas devenir un client nommé « Nom ». On la
      // reconnaît à son premier titre, OU à un titre de colonne ailleurs. Seule la PREMIÈRE ligne non
      // vide peut en être une : un client appelé « Société » plus bas reste un client.
      const titre = premiere && (ENTETE_NOM.test(cols[0]) || cols.slice(1).some(c => ENTETE_COLONNE.test(c)));
      premiere = false;
      if (titre) { carte = carteDesTitres(cols, colonnesIgnorees); return; }
      const f = carte ? champsParTitres(cols, carte) : champsDevines(cols, nonLues);
      if (!f.name) return;
      const d = newDossier(f);
      // (1.390.137, CP-29) Un nom tapé deux fois dans la LISTE n'est pas « déjà là » : il se dit « en double ».
      if (deLaListe.has(d.id)) return enDouble.push(f.name);
      if (vus.has(d.id) || memeNom(f)) return ignorés.push(f.name);
      vus.add(d.id); deLaListe.add(d.id);
      const n = normNom(f.name);
      parNom.set(n, (parNom.get(n) || []).concat([String(f.matricule || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()]));
      out.push(d);
    });
    return { dossiers: out, ignorés, colonnesIgnorees, nonLues, enDouble };
  }

  // (1.371.0) Deux listes de plus se collent depuis un tableur le premier jour : les salariés d'un client et le tableau de
  // ses immobilisations (jusque-là, un par un dans un formulaire). Même règle que la liste de clients : la ligne de
  // titres décide des colonnes, dans n'importe quel ordre ; une colonne qu'on ne sait pas lire est laissée de côté et
  // nommée ; une ligne qu'on ne peut pas lire est REFUSÉE avec son numéro et sa raison, les autres entrent. Rien ne
  // s'écrit ici : l'écran montre ce qui entrera, puis enregistre par les gestes ordinaires. `nombre` est le lecteur
  // strict du moteur (`nombreStrict`) : une cellule vide rend null, une cellule illisible NaN.
  const TITRES_SALARIE = [
    ['nom', /^(noms?( et pr[ée]noms?)?|pr[ée]noms? et noms?|nom complet|salari[ée]e?s?|employ[ée]e?s?)$/i],
    ['prenom', /^pr[ée]noms?$/i],
    ['cin', /^((n[°o]\.?|num[ée]ro) ?)?(de )?(la )?c\.?i\.?n\.?$/i],
    ['cnss', /^((n[°o]\.?|num[ée]ro|matricule|immatriculation) ?)?(de )?(la )?c\.?n\.?s\.?s\.?$/i],
    ['poste', /^(postes?( occup[ée]s?)?|fonctions?|emplois?|qualifications?)$/i],
    ['contrat', /^((type|nature) (de|du) )?contrats?$/i],
    ['brut', /^(salaires?( bruts?| de base)?( mensuels?)?|bruts?( mensuels?)?)( \(?(dt|tnd)\)?)?$/i],
    // (1.390.260, essai en production « Cabinet ») « Date embauche », sans l'apostrophe, n'était pas reconnue.
    ['embauche', /^(dates? ?)?(d['’ ]|de l['’ ]?|de |du )?(embauches?|entr[ée]es?( en service)?|recrutements?)( le)?$/i],
    ['enfants', /^((nombre|nb\.?) d['’])?enfants?( [àa] charge)?$/i],
    ['chef', /^chef de famille$/i],
    ['genre', /^(civilit[ée]|sexe|genre)$/i]
  ];
  const TITRES_BIEN = [
    ['libelle', /^(d[ée]signations?|libell[ée]s?|biens?|immobilisations?|nature|description)$/i],
    ['famille', /^(familles?|cat[ée]gories?|types?)$/i],
    ['mise', /^((date )?(de )?mise en service|date|date d['’]entr[ée]e)$/i],
    ['acquisition', /^(date )?(d['’]acquisition|d['’]achat)$/i],
    ['valeur', /^(valeurs?( d['’]acquisition| d['’]origine| brutes?)?|prix( d['’]achat| d['’]acquisition)?|co[uû]ts?( d['’]acquisition)?|montants?)( h\.?t\.?)?( \(?(dt|tnd)\)?)?$/i],
    ['duree', /^dur[ée]es?( d['’]amortissement| de vie)?( \(?(ans?|ann[ée]es?)\)?)?$/i],
    ['taux', /^taux( d['’]amortissement)?( \(?%\)?)?$/i],
    ['compte', /^(n[°o]\.? ?(de )?)?comptes?( du bien)?$/i],
    // (1.390.385, N32) Les cumuls repris sont au 282410 : ignorée, la colonne laissait les dotations partir au « 28 ».
    ['compteAmort', /^(n[°o]\.? ?(de )?)?comptes? (d['’]|des? )?amort(\.|issements?)?( cumul[ée]s?)?$/i],
    ['compteDotation', /^(n[°o]\.? ?(de )?)?comptes? (de |des )?dotations?( aux amortissements)?$/i]
  ];
  const cellulesCollees = ligne => (ligne.includes('\t') ? ligne.split('\t') : ligne.split(';')).map(c => String(c || '').trim());
  // Les lignes d'un tableau collé : `carte` (titre → colonne) quand la première ligne est une ligne de titres.
  function tableauColle(text, titres) {
    const lignes = [], colonnesIgnorees = [];
    let carte = null, premiere = true;
    String(text || '').split(/\r?\n/).forEach((brut, k) => {
      if (!brut.trim()) return;
      const cols = cellulesCollees(brut);
      if (premiere) {
        premiere = false;
        // Un titre se lit sans ses espaces doubles ni ses deux-points (« Date  embauche : »).
        const net = c => String(c).replace(/\s+/g, ' ').replace(/\s*:$/, '').trim();
        if (cols.some(c => titres.some(([, re]) => re.test(net(c))))) {
          carte = {};
          cols.forEach((c, i) => { const t = titres.find(([, re]) => re.test(net(c))); if (t && carte[t[0]] === undefined) carte[t[0]] = i; else if (c) colonnesIgnorees.push(c); });
          return;
        }
      }
      lignes.push({ n: k + 1, cols });
    });
    return { lignes, carte, colonnesIgnorees };
  }
  const CONTRATS_LUS = [[/ind[ée]termin|c\.?d\.?i/i, 'cdi'], [/d[ée]termin|c\.?d\.?d/i, 'cdd'], [/saison/i, 'saisonnier'], [/civp/i, 'civp'], [/sivp/i, 'sivp'], [/karama/i, 'karama'], [/stag/i, 'stage']];
  function parseSalariesLines(text, opts) {
    const o = opts || {}, nombre = o.nombre || (v => { const t = String(v || '').trim(); return t ? Number(t.replace(/\s/g, '').replace(',', '.')) : null; });
    const { lignes, carte, colonnesIgnorees } = tableauColle(text, TITRES_SALARIE);
    const vus = new Set((o.existants || []).map(x => normNom(x.nom)));
    const salaries = [], refus = [], ignores = [];
    lignes.forEach(({ n, cols }) => {
      let f;
      if (carte) {
        const lu = k => (carte[k] === undefined ? '' : (cols[carte[k]] || ''));
        f = { nom: [lu('prenom'), lu('nom')].filter(Boolean).join(' '), cin: lu('cin'), cnss: lu('cnss'), poste: lu('poste'), contrat: lu('contrat'),
          brut: lu('brut'), embauche: lu('embauche'), enfants: lu('enfants'), chef: lu('chef'), genre: lu('genre') };
      } else {
        // Sans titres : le nom d'abord, puis chaque cellule est reconnue à sa forme (une date, un matricule CNSS, une
        // CIN de huit chiffres, un montant) ; le premier texte qui reste est le poste.
        f = { nom: cols[0] || '', cin: '', cnss: '', poste: '', contrat: '', brut: '', embauche: '', enfants: '', chef: '', genre: '' };
        cols.slice(1).forEach(c => {
          if (!c) return;
          if (!f.embauche && dateTapee(c, o.annee)) f.embauche = c;
          else if (!f.cnss && /^\d{1,8}\s?-\s?\d{2}$/.test(c)) f.cnss = c;
          else if (!f.cin && /^\d{8}$/.test(c)) f.cin = c;
          else if (!f.brut && Number.isFinite(nombre(c)) && nombre(c) > 0) f.brut = c;
          else if (!f.contrat && CONTRATS_LUS.some(([re]) => re.test(c)) && c.length < 30) f.contrat = c;
          else if (!f.poste && !/^[\d\s.,-]+$/.test(c)) f.poste = c;
        });
      }
      const nom = String(f.nom || '').replace(/\s+/g, ' ').trim();
      if (!nom) { if (cols.some(Boolean)) refus.push({ ligne: n, motif: 'le nom manque' }); return; }
      const brut = nombre(f.brut);
      if (brut === null) return refus.push({ ligne: n, nom, motif: 'le salaire brut manque' });
      if (!Number.isFinite(brut) || !(brut > 0)) return refus.push({ ligne: n, nom, motif: `le salaire brut « ${f.brut} » ne se lit pas` });
      let embauche = '', embaucheSupposee = false;
      if (String(f.embauche || '').trim()) {
        embauche = dateTapee(f.embauche, o.annee);
        if (!embauche) return refus.push({ ligne: n, nom, motif: `la date d'embauche « ${f.embauche} » ne se lit pas (JJ/MM/AAAA)` });
      } else if (o.annee) { embauche = `${o.annee}-01-01`; embaucheSupposee = true; }   // dite à l'écran avant d'entrer : à corriger sur la fiche
      else return refus.push({ ligne: n, nom, motif: 'la date d\'embauche manque' });
      if (vus.has(normNom(nom))) return ignores.push(nom);
      vus.add(normNom(nom));
      const contrat = (CONTRATS_LUS.find(([re]) => re.test(f.contrat)) || [, String(f.contrat || '').trim() ? 'autre' : 'cdi'])[1];
      const enfants = Number(String(f.enfants || '').replace(/\D/g, '')) || 0;
      const genre = /^(m|mr|m\.|monsieur|h|homme|masculin)$/i.test(String(f.genre).trim()) ? 'm' : /^(mme|mlle|madame|mademoiselle|f|femme|f[ée]minin)$/i.test(String(f.genre).trim()) ? 'f' : '';
      salaries.push({ nom, cin: String(f.cin || '').trim(), cnss: String(f.cnss || '').replace(/\s/g, ''), poste: String(f.poste || '').trim(), contrat, brut, embauche, embaucheSupposee,
        enfants, chefDeFamille: /^(oui|o|x|1|vrai|true)$/i.test(String(f.chef).trim()) || enfants > 0 && !String(f.chef).trim(), genre, actif: true, primes: [] });
    });
    return { salaries, refus, ignores, colonnesIgnorees, avecTitres: !!carte };
  }
  // Le tableau des immobilisations. La durée se lit en années, ou se déduit d'un taux (20 % : cinq ans) ; sans l'une ni
  // l'autre, la famille reconnue propose la sienne (dite à l'écran), sinon la ligne est refusée : une durée ne se devine pas.
  function parseBiensLines(text, opts) {
    const o = opts || {}, nombre = o.nombre || (v => { const t = String(v || '').trim(); return t ? Number(t.replace(/\s/g, '').replace(',', '.')) : null; });
    const familles = o.familles || [];
    const { lignes, carte, colonnesIgnorees } = tableauColle(text, TITRES_BIEN);
    // (1.390.515) Trois ordinateurs pareils sur trois lignes sont trois biens : une fiche déjà là n'en écarte qu'un. Les lignes pareilles s'écartaient l'une l'autre, et le registre perdait des biens.
    const restent = (o.existants || []).map(x => `${normNom(x.libelle)}|${x.dateMiseEnService || ''}|${Number(x.valeur) || 0}`);
    const biens = [], refus = [], ignores = [];
    lignes.forEach(({ n, cols }) => {
      let f;
      if (carte) {
        const lu = k => (carte[k] === undefined ? '' : (cols[carte[k]] || ''));
        f = { libelle: lu('libelle'), famille: lu('famille'), mise: lu('mise') || lu('acquisition'), acquisition: lu('acquisition'), valeur: lu('valeur'), duree: lu('duree'), taux: lu('taux'), compte: lu('compte'), compteAmort: lu('compteAmort'), compteDotation: lu('compteDotation') };
      } else {
        f = { libelle: cols[0] || '', famille: '', mise: '', acquisition: '', valeur: '', duree: '', taux: '', compte: '' };
        cols.slice(1).forEach(c => {
          if (!c) return;
          if (!f.mise && dateTapee(c, o.annee)) f.mise = c;
          else if (!f.taux && /%$/.test(c)) f.taux = c;
          else if (!f.valeur && Number.isFinite(nombre(c)) && nombre(c) > 0) f.valeur = c;
          else if (!f.duree && /^\d{1,2}( ?ans?)?$/i.test(c)) f.duree = c;
        });
      }
      const libelle = String(f.libelle || '').replace(/\s+/g, ' ').trim();
      if (!libelle) { if (cols.some(Boolean)) refus.push({ ligne: n, motif: 'la désignation manque' }); return; }
      const valeur = nombre(f.valeur);
      if (valeur === null) return refus.push({ ligne: n, nom: libelle, motif: 'la valeur d\'acquisition manque' });
      if (!Number.isFinite(valeur) || !(valeur > 0)) return refus.push({ ligne: n, nom: libelle, motif: `la valeur « ${f.valeur} » ne se lit pas` });
      if (!String(f.mise || '').trim()) return refus.push({ ligne: n, nom: libelle, motif: 'la date de mise en service manque : c\'est elle qui fait partir l\'amortissement' });
      const mise = dateTapee(f.mise, o.annee);
      if (!mise) return refus.push({ ligne: n, nom: libelle, motif: `la date « ${f.mise} » ne se lit pas (JJ/MM/AAAA)` });
      const acquisition = String(f.acquisition || '').trim() ? dateTapee(f.acquisition, o.annee) : '';
      const cle = normNom(f.famille || libelle);
      const fam = familles.find(c => normNom(c[1]) === normNom(f.famille) || normNom(c[0]) === normNom(f.famille))
        // Tous les mots de la famille doivent y être : « matériel » seul rangeait le matériel de bureau en informatique.
        || familles.find(c => { const mots = normNom(c[1]).split(' ').filter(m => m.length > 3 && m !== 'AUTRE'); return c[0] !== 'autre' && mots.length > 0 && mots.every(m => (' ' + cle + ' ').includes(' ' + m + ' ')); }) || null;
      // « 60 mois » fait cinq ans, « 33 % » trois : la règle du moteur (`dureeLue`, `anneesDuTaux`), celle de la reprise faite chez le client.
      let duree = o.duree(f.duree) || o.anneesDuTaux(f.taux), dureeProposee = false;
      if (!duree && fam) { duree = fam[2]; dureeProposee = true; }
      if (!(duree > 0)) return refus.push({ ligne: n, nom: libelle, motif: 'ni durée ni taux d\'amortissement : la durée ne se devine pas' });
      const deja = restent.indexOf(`${normNom(libelle)}|${mise}|${valeur}`);
      if (deja >= 0) { restent.splice(deja, 1); return ignores.push(libelle); }
      biens.push({ libelle, famille: fam ? fam[0] : '', dateMiseEnService: mise, dateAcquisition: acquisition || mise, valeur, duree, dureeProposee,
        compte: String(f.compte || '').replace(/\s/g, ''), compteAmort: String(f.compteAmort || '').replace(/\s/g, ''), compteDotation: String(f.compteDotation || '').replace(/\s/g, ''), methode: 'lineaire' });
    });
    return { biens, refus, ignores, colonnesIgnorees, avecTitres: !!carte };
  }

  // Enregistrer qu'on a relancé. Le geste existait, la trace non : on cliquait « Écrire », le mail
  // partait, et le lundi suivant plus personne ne savait qui avait été relancé.
  function noteRelance(dossier, months, via, at, note) {
    dossier.relances = (dossier.relances || []).concat([{
      at: at || Date.now(), months: (months || []).slice(), via: via || 'email', note: note || ''
    }]).slice(-50);
    return dossier;
  }

  // Le premier mois qu'on attend de ce client, et s'il a fallu le borner. 10.12.0 (U-05) — UNE
  // fonction pour les deux onglets de la fiche : le calendrier du Suivi en déduisait ses mois
  // « hors mission », pendant que la Comptabilité comptait les manques depuis le 1er janvier, et
  // annonçait « Il manque 6 mois » sur six mois que l'onglet voisin disait hors mission — encore
  // après la création du livre. Un compteur et la liste qu'il annonce se calculent avec la même
  // fonction (6.8.1). '' quand on n'attend rien de lui.
  function premierMoisAttendu(dossier, todayIso) {
    // Un client hors SkanFact n'a rien à envoyer — SAUF si le comptable a posé une date de début
    // de mission (voir `dossierMonths`).
    if (!dossier || (dossier.manual && !dossier.from)) return { mois: '', tronque: false };
    // `from` est la date de début de mission, saisie par le comptable. C'est le seul moyen de dire
    // « je reprends ce client à partir de janvier » : sans elle, l'attente démarre au premier paquet
    // reçu et les mois d'avant ne sont jamais réclamés — un client repris en cours d'année passait
    // à travers sans que rien ne l'annonce.
    const recus = (dossier.packs || []).map(p => String(p.month || '')).filter(m => /^\d{4}-\d{2}$/.test(m)).sort();
    const brut = dossier.from || recus[0] || '';
    if (!brut) return { mois: '', tronque: false };
    // Une date de début de mission sans plancher fait réclamer vingt ans périmés — et le rabot de
    // `monthsBetween` coupe par la FIN, donc les mois réellement en retard disparaissent de la liste
    // pendant que des mois de 2006 s'affichent. On borne à cinq ans, et on le dit.
    const plancher = addMonth(String(todayIso || today()).slice(0, 7), -MAX_MOIS_ATTENDUS);
    return brut < plancher ? { mois: plancher, tronque: true } : { mois: brut, tronque: false };
  }
  function debutDeMission(dossier, todayIso) { return premierMoisAttendu(dossier, todayIso).mois; }

  // L'état d'un dossier, mois par mois. `from` = le premier mois qu'on attend de ce client ;
  // par défaut le premier reçu, parce qu'avant ça on ne sait rien et qu'on ne réclame pas le néant.
  // `graceDay` : le jour du mois avant lequel on ne réclame pas encore le mois qui vient de finir.
  // Le 1er septembre, personne n'a encore envoyé août — et pourtant tout le portefeuille basculait
  // en rouge d'un coup. Le compteur d'alerte était maximal le jour où personne n'était fautif.
  function dossierMonths(dossier, todayIso, graceDay) {
    const t = todayIso || today();
    const curMonth = t.slice(0, 7);
    const grace = Number(graceDay) > 0 ? Number(graceDay) : 0;
    const jour = Number(t.slice(8, 10)) || 1;
    const moisDeGrace = grace && jour < grace ? addMonth(curMonth, -1) : null;
    // Un dossier créé à la main suit un client qui n'utilise pas encore SkanFact : on ne lui réclame
    // rien tant qu'il n'a pas commencé. Le réclamer afficherait vingt mois manquants le jour de sa
    // création, et noierait les vrais retards.
    // Un client hors SkanFact n'a rien à envoyer — SAUF si le comptable a posé une date de début de
    // mission : c'est précisément ce que la fiche lui propose de faire. Sans cette exception, l'écran
    // réclamait un geste qui ne faisait rien.
    // 10.14.1 (MC-14) — mais ces mois ne sont jamais des paquets MANQUANTS. Depuis la 10.12.0, un
    // dossier créé à la main est TENU AU CABINET : sa fiche dit « aucun paquet attendu », son Suivi
    // « Rien n'est réclamé au client ». Sa date de début de mission dit d'où partent les mois À SAISIR
    // (la Production, les Échéances), jamais qu'on attend un envoi : marqués « manquant », ces mois
    // le mettaient en tête des Relances, en rouge dans « À faire » (« n'a pas envoyé son mois »), et
    // sa fiche proposait « Relancer » en vert — à un client qui n'utilise pas SkanFact.
    const tenu = !!dossier.manual;
    const { mois: first, tronque } = premierMoisAttendu(dossier, t);
    if (!first) return [];
    const last = addMonth(curMonth, -1);                    // le mois en cours n'est jamais attendu
    if (first > last) return [];
    const out = monthsBetween(first, last).map(m => {
      const p = (dossier.packs || []).find(x => x.month === m);
      return {
        month: m, label: monthLabel(m), pack: p || null,
        state: tenu ? 'tenu' : !p ? (m === moisDeGrace ? 'attendu' : 'manquant') : p.definitive ? 'complet' : 'provisoire'
      };
    });
    if (tronque && out.length) out[0].tronque = true;       // l'interface peut le dire
    return out;
  }

  // La ligne d'un dossier dans l'écran principal. Trois faits, dans l'ordre où ils comptent :
  // combien de mois manquent, où en est le dernier reçu, et quand il est arrivé.
  function dossierRow(dossier, todayIso, graceDay) {
    const months = dossierMonths(dossier, todayIso, graceDay);
    const missing = months.filter(m => m.state === 'manquant');
    const attendus = months.filter(m => m.state === 'attendu');
    const provisional = months.filter(m => m.state === 'provisoire');
    // (1.362.3, bout en bout 27) Le dernier mois d'un dossier est le dernier qui a COMMENCÉ (U-12) : une écriture datée de
    // janvier prochain au brouillard faisait dire « janvier au brouillard » à la carte du dossier ouvert, et le portefeuille
    // classait le dossier sur un mois qui n'existe pas encore. Sans mois commencé, le premier à venir.
    const parMois = (dossier.packs || []).slice().sort((a, b) => a.month < b.month ? 1 : -1);
    const moisDuJour = String(todayIso || today()).slice(0, 7);
    const last = parMois.find(p => String(p.month) <= moisDuJour) || parMois[parMois.length - 1] || null;
    // « hors » n'est pas « à jour » : un client qui n'utilise pas SkanFact n'a rien envoyé, mais il
    // n'est pas en retard non plus. Les confondre ferait afficher « tout est à jour » à un cabinet
    // dont cinquante-huit clients sur soixante n'envoient rien.
    const level = dossier.manual ? 'hors' : missing.length ? 'danger' : provisional.length ? 'warn' : 'ok';
    const relances = dossier.relances || [];
    const lastRel = relances.length ? relances[relances.length - 1] : null;
    return {
      id: dossier.id, name: dossier.name, matricule: dossier.matricule,
      email: dossier.email, phone: dossier.phone || '', contact: dossier.contact || '',
      archived: !!dossier.archived, manual: !!dossier.manual,
      regime: dossier.regime || '', tvaPeriod: dossier.tvaPeriod || '', fees: Number(dossier.fees) || 0,
      from: dossier.from || '',
      relanceCount: relances.length,
      lastRelanceAt: lastRel ? lastRel.at : null,
      lastRelanceVia: lastRel ? lastRel.via : '',
      lastRelanceMonths: lastRel ? (lastRel.months || []) : [],
      lastMonth: last ? last.month : '', lastLabel: last ? last.label : '',
      lastAt: last ? last.receivedAt : null, lastDefinitive: last ? last.definitive : false,
      lastFigures: last ? (last.figures || null) : null,
      months: months.length, missingMonths: missing.map(m => m.month), missingCount: missing.length,
      // Le mois qui vient de finir et qu'on ne réclame pas encore : il se montre, il ne crie pas.
      awaited: attendus.map(m => m.month),
      provisionalCount: provisional.length, level,
      // ce qui décide du tri : un dossier en retard de trois mois passe devant un dossier à jour
      score: missing.length * 1000 + provisional.length * 10
    };
  }

  // Le tri des listes. On garde le classement par urgence comme tri PAR DÉFAUT (c'est la question
  // que l'application existe pour répondre), mais un cabinet à soixante lignes a besoin de ranger
  // par nom, par dernier mois reçu, par chiffre d'affaires.
  const SORTS = {
    urgence: (a, b) => b.score - a.score || parNom(a.name, b.name),
    nom: (a, b) => parNom(a.name, b.name),
    dernier: (a, b) => String(b.lastMonth || '').localeCompare(String(a.lastMonth || '')) || parNom(a.name, b.name),
    recu: (a, b) => (b.lastAt || 0) - (a.lastAt || 0) || parNom(a.name, b.name),
    ca: (a, b) => ((b.lastFigures && b.lastFigures.ca) || 0) - ((a.lastFigures && a.lastFigures.ca) || 0) || parNom(a.name, b.name),
    manquants: (a, b) => b.missingCount - a.missingCount || parNom(a.name, b.name),
    relance: (a, b) => (a.lastRelanceAt || 0) - (b.lastRelanceAt || 0) || parNom(a.name, b.name)
  };

  function dossierList(state, todayIso, opts) {
    opts = opts || {};
    const grace = Number((state.settings || {}).relanceDay) || 0;
    const rows = (state.dossiers || [])
      .filter(d => opts.withArchived ? true : !d.archived)
      .filter(d => opts.onlySkanfact ? !d.manual : true)
      .map(d => dossierRow(d, todayIso, grace));
    // « epicerie » doit trouver « Épicerie », « patisserie » « Pâtisserie » : personne ne tape les
    // accents dans un champ de recherche, surtout pas sur un clavier arabe-français.
    const q = sansAccents(opts.q).trim();
    const kept = q
      ? rows.filter(r => sansAccents(r.name + ' ' + r.matricule + ' ' + r.email + ' ' + r.phone + ' ' + String(r.phone || '').replace(/\s/g, '') + ' ' + r.contact).includes(q))
      : rows;
    const cmp = SORTS[opts.sort] || SORTS.urgence;
    const out = kept.slice().sort(cmp);
    if (opts.desc && opts.sort && opts.sort !== 'urgence') out.reverse();
    return out;
  }

  // Le portefeuille d'un coup d'œil. C'est ce qui manquait pour qu'un comptable voie autre chose
  // qu'une liste : combien de clients, combien sont à jour, combien de chiffre d'affaires suivi.
  // 10.12.0 (U-04) — le chiffre d'affaires d'un portefeuille, sur UN mois NOMMÉ. La carte « de CA
  // suivi » additionnait le DERNIER mois reçu de chaque client : le mars d'un retardataire et
  // l'août d'un client à jour, dans un seul chiffre qui ne voulait rien dire. Un agrégat porte une
  // devise ET une période nommée (3.1.0, 7.16.0) : on prend le mois le plus récent qu'au moins un
  // client a envoyé — jamais le mois en cours s'il en existe un clos —, on dit combien de clients
  // il couvre, et on refuse d'additionner deux devises. `montant` vaut null quand ce n'est pas
  // additionnable, jamais 0 (9.6.0). La carte et le pied du tableau lisent CETTE fonction (6.8.1).
  function caDuPortefeuille(dossiers, todayIso) {
    const dernierClos = addMonth(String(todayIso || today()).slice(0, 7), -1);
    const parMois = new Map();
    let sur = 0;
    (dossiers || []).forEach(d => {
      if (!d || d.manual) return;
      sur++;
      (d.packs || []).forEach(p => {
        const brut = p && p.figures ? p.figures.ca : null;
        const ca = Number(brut);
        const m = String((p && p.month) || '');
        // Un champ venu d'un paquet peut être une chaîne : additionnée telle quelle, elle se
        // CONCATÈNE, et 42 500 DT devenaient « 0,000 DT » (défaut du pied de liste, 6.8.1).
        if (brut == null || brut === '' || !isFinite(ca) || !/^\d{4}-\d{2}$/.test(m)) return;
        const x = parMois.get(m) || { montant: 0, clients: new Set(), devises: new Set() };
        x.montant += ca; x.clients.add(d.id); x.devises.add(p.figures.devise || 'DT');
        parMois.set(m, x);
      });
    });
    const mois = [...parMois.keys()].sort();
    const clos = mois.filter(m => m <= dernierClos);
    const choisi = (clos.length ? clos : mois).pop() || '';
    if (!choisi) return { mois: '', montant: null, devise: '', clients: 0, sur, devises: 0 };
    const x = parMois.get(choisi);
    const devises = [...x.devises];
    return {
      mois: choisi,
      montant: devises.length > 1 ? null : round3(x.montant),
      devise: devises.length > 1 ? '' : devises[0],
      clients: x.clients.size, sur, devises: devises.length
    };
  }

  function portfolio(state, todayIso) {
    const rows = dossierList(state, todayIso, { withArchived: false });
    const suivis = rows.filter(r => !r.manual);
    const ids = new Set(rows.map(r => r.id));
    const ca = caDuPortefeuille((state.dossiers || []).filter(d => ids.has(d.id)), todayIso);
    const fees = rows.reduce((s, r) => s + (r.fees || 0), 0);
    return {
      total: rows.length,
      surSkanfact: suivis.length,
      horsSkanfact: rows.filter(r => r.manual).length,
      aJour: suivis.filter(r => r.level === 'ok').length,
      enRetard: suivis.filter(r => r.missingCount > 0).length,
      provisoires: suivis.filter(r => r.provisionalCount > 0 && !r.missingCount).length,
      moisManquants: suivis.reduce((s, r) => s + r.missingCount, 0),
      ca,
      honoraires: round3(fees)
    };
  }

  // « Le 10 : la page Dossiers te dit qui n'a rien envoyé » — l'aide le promettait depuis la 1.0.0
  // et rien ne l'implémentait. Voilà le jour venu.
  // RÈGLE : un compteur et la liste qu'il annonce se calculent avec la MÊME fonction. Le bandeau de
  // la page Relances comptait les seuls mois manquants pendant que le tableau, dix pixels plus bas,
  // listait aussi les provisoires — « 2 dossiers » au-dessus de trois lignes. Une fois la question
  // posée à voix haute, plus aucun chiffre n'est cru sur parole, et l'app n'est faite que de
  // chiffres. Tout part donc de `relanceRows`, et on distingue les deux motifs à l'intérieur.
  function relanceDue(state, todayIso) {
    const t = todayIso || today();
    const day = Number((state.settings || {}).relanceDay) || 10;
    const jour = Number(t.slice(8, 10));
    const toutes = relanceRows(state, t);
    const rows = toutes.filter(r => r.missingCount > 0);
    return {
      day, due: jour >= day, jour,
      count: rows.length, rows,                                   // il manque des mois
      provisoires: toutes.length - rows.length,                   // reçus, mais non clôturés
      total: toutes.length, toutes                                // ce que la page affiche
    };
  }

  // Qui figure sur la page Relances. La pastille de la barre latérale compte EXACTEMENT ces
  // lignes-là : avant, elle comptait les seuls retardataires pendant que la page en listait trois
  // (elle y ajoutait les provisoires). Deux chiffres pour la même chose, et aucun des deux faux —
  // c'est le genre d'incohérence qui fait douter de tout le reste.
  function relanceRows(state, todayIso) {
    // (plateforme) Des écritures à valider sont le travail du cabinet (C8) : on ne relance le client
    // que pour un mois passé sans aucune écriture (C14).
    return dossierList(state, todayIso).filter(r => r.missingCount > 0);
  }

  // ---------- Tes premiers pas (10.14.0) ----------
  //
  // Skander : « quelqu'un qui découvre n'a pas envie de lire l'Aide » ; puis « si on tombe sur un
  // formulaire au début, on a tendance à passer ». Chaque étape vit ici, au moment où elle sert, et se
  // DÉDUIT de l'état (jamais une case qu'on coche : elle mentirait le jour d'une fausse manœuvre).
  //
  // `ctx` : ce que l'état ne porte pas — les dossiers tenus au cabinet, et si l'exemple est chargé.
  function premiersPas(state, ctx) {
    const s = state || {};
    const c = ctx || {};
    const reels = (s.dossiers || []).filter(d => !d.demo);
    const tenus = c.tenus || {};
    const cab = s.cabinet || {};
    const unPaquet = reels.some(d => (d.packs || []).length);
    const unLivre = reels.some(d => tenus[d.id]);
    // Le premier client qu'on tiendra : hors SkanFact (aucun paquet), sans livre, pas archivé.
    // (plateforme) Un client tenu au cabinet d'abord : un client sur SkanFact remplit ses livres lui-même.
    const sansLivre = d => !d.archived && !(d.packs || []).length && !tenus[d.id];
    const aTenir = reels.find(d => d.manual && sansLivre(d)) || reels.find(sansLivre) || null;
    const etapes = [
      // La découverte : facultative, comme dans l'application entreprise. (1.370.0) L'exemple est UN dossier tenu,
      // dans son propre cabinet : l'étape se coche quand il est chargé.
      { id: 'decouverte', titre: 'Essayer sur un dossier d\'exemple', fait: !!c.exempleCharge, facultatif: true,
        quoi: c.exempleCharge ? 'Le dossier d\'exemple est dans ton cabinet : saisis, valide, déclare, clôture — rien n\'y compte. Tu le retires quand tu veux (Réglages, « Exemple »).'
          : 'Une pâtisserie inventée, tenue de A à Z : un exercice clôturé, un exercice en cours, la paie, la banque, les déclarations. Rien de ce que tu y fais ne compte, et il n\'entre pas dans ton abonnement.',
        action: 'decouverte' },
      { id: 'cabinet', titre: 'Nommer ton cabinet', fait: !!String(cab.name || '').trim(),
        quoi: 'Ce nom signe tes relances, et tes clients le lisent quand ils te confient leur dossier.', action: 'cabinet' },
      // 10.14.0 (l'assistant, jusqu'au bout) — ce qui se règle UNE fois pour tout le cabinet et qui ne
      // se demande pas au premier écran (un formulaire au premier écran se saute) : l'équipe, puis la
      // grille de saisie, plus bas. Facultatifs : seul, on n'a personne à déclarer, et la grille marche
      // telle quelle. Chacun se coche sur un GESTE du comptable, jamais sur une valeur posée par le
      // logiciel (10.12.0) : `migrate` remplit les réglages de saisie d'office, donc leur présence ne
      // prouve rien — c'est l'enregistrement du panneau qui laisse `regleLe`.
      // (1.373.0) Le fondateur est déjà dans l'équipe : seul, il n'a rien « déclaré », et l'étape se cochait
      // sans qu'il ait rien fait (revue du 16/11/2026). Elle se coche au premier collaborateur invité.
      { id: 'equipe', titre: 'Inviter ton équipe', fait: collaborateurs(state).length > 1, facultatif: true,
        quoi: collaborateurs(state).length > 1 ? 'Ton équipe est déclarée : la piste d\'audit porte le nom de chacun, et chacun ne fait que ce que son rôle permet.'
          : 'Si tu n\'es pas seul : chaque collaborateur, son rôle (saisie, validation, supervision) et les dossiers qu\'on lui confie. Seul, il n\'y a rien à faire : rien n\'est restreint tant que personne n\'est déclaré.',
        action: 'equipe' },
      { id: 'clients', titre: 'Ajouter tes clients', fait: reels.length > 0,
        quoi: 'Tous, même ceux qui n\'utilisent pas SkanFact : l\'application devient le tableau de bord de ton portefeuille, et rien n\'est réclamé à ceux qui n\'ont pas commencé.',
        action: 'clients' },
      // 26/09 — juste après les clients : c'est le MÉTIER (un livre qui vit), et un cabinet dont les
      // clients sont tous hors SkanFact — le cas du premier jour — n'a pas à passer par le fichier
      // d'appairage pour y arriver. Son geste suit le portefeuille : un client hors SkanFact sans livre
      // → commencer son livre.
      // (plateforme) Plus de paquet à recevoir : les livres d'un client sur SkanFact se remplissent au fil
      // de ses pièces ; « unPaquet » compte ici les dossiers dont un mois est écrit.
      { id: 'travail', titre: 'Tenir un premier livre', fait: unPaquet || unLivre,
        quoi: unPaquet || unLivre ? 'Ton portefeuille vit : les mois écrits de chaque client s\'y comptent tout seuls.'
          : aTenir ? 'Ouvre ' + aTenir.name + ' et saisis sa première pièce. Un client sur SkanFact, lui, remplit ses livres en enregistrant ses pièces : tu les vois ici dès qu\'elles y sont.'
            : 'Un client sur SkanFact remplit ses livres en enregistrant ses pièces ; pour un client hors SkanFact, tu saisis ici.',
        action: 'livre', dossierId: aTenir ? aTenir.id : null },
      { id: 'saisie', titre: 'Régler ta grille de saisie', fait: !!(((s.settings || {}).saisie || {}).regleLe), facultatif: true,
        quoi: (((s.settings || {}).saisie || {}).regleLe) ? 'Ta grille est réglée : ses touches et le journal proposé valent pour tous tes dossiers.'
          : 'Les touches (solder la pièce, recopier la ligne, valider), le journal proposé, la date : reprends celles de ton logiciel actuel, pour saisir sans y penser. Telle quelle, la grille marche déjà.',
        action: 'saisie' },
    ];
    const faits = etapes.filter(x => x.fait).length;
    // Le panneau ne vaut que pendant le DÉMARRAGE : les facultatives ne le retiennent pas (un panneau
    // qui ne disparaîtrait jamais parce qu'on n'a pas fait la découverte est celui qu'on apprend à ne
    // plus lire), et il disparaît tout seul quand le métier est en place.
    const demarrage = etapes.some(x => !x.fait && !x.facultatif);
    const suivante = etapes.find(x => !x.fait && !x.facultatif) || null;
    return { etapes, faits, total: etapes.length, demarrage, suivante };
  }

  // Ce que le cabinet a sur le feu, tous dossiers confondus. C'est ce qu'il regarde en arrivant.
  function cabinetTodo(state, todayIso, opts) {
    // « À faire » par collaborateur (9.9.0). On restreint le PORTEFEUILLE, pas la liste d'arrivée :
    // filtrer les lignes après coup laisserait chaque libellé annoncer le compte du cabinet entier
    // au-dessus d'une liste réduite — un compteur et la liste qu'il annonce se calculent avec la
    // même fonction (6.8.1). Ici, la même fonction sur un portefeuille plus petit.
    if (opts && opts.collabId) state = { ...state, dossiers: dossiersConfies(state, opts.collabId) };
    const rows = dossierList(state, todayIso);
    const out = [];
    // Le jour de relance : c'est une échéance, pas un état.
    const rel = relanceDue(state, todayIso);
    if (rel.due && rel.total) out.push({
      id: 'jour-de-relance', level: 'danger',
      label: `On est le ${rel.jour} : ${pl(rel.total, 'dossier')} à relancer`,
      detail: `Tu as fixé le ${rel.day} du mois comme jour de relance (Réglages). `
        + [
          rel.count ? `${pl(rel.count, 'dossier')} ${rel.count > 1 ? 'ont' : 'a'} des mois manquants` : '',
          rel.provisoires ? `${pl(rel.provisoires, rel.count ? 'autre' : 'dossier')} ${rel.provisoires > 1 ? 'ont' : 'a'} envoyé un mois qui n'est pas clôturé` : ''
        ].filter(Boolean).join(', et ') + '.',
      count: rel.total, rows: rel.toutes
    });
    // Une échéance qui approche avec des pièces qui manquent : c'est le seul cas où une date compte
    // plus qu'un état. Une échéance proche mais complète n'a pas à crier.
    // La MÊME connaissance des employeurs que la page Échéances : un compteur et la liste qu'il
    // annonce se calculent avec la même fonction ET les mêmes données (règle 6.8.1). (1.390.396, N54) `sansEcheances` : ces
    // données ne sont pas encore lues, aucune date ne presse encore.
    const urgente = (opts && opts.sansEcheances ? [] : echeances(state, todayIso, { avant: 1, apres: 1, employeurs: (opts || {}).employeurs, tenus: (opts || {}).tenus, declares: (opts || {}).declares, cnssDeposes: (opts || {}).cnssDeposes }))
      // Un mois qu'un dossier TENU AU CABINET attend encore de saisir bloque la déclaration autant
      // qu'un paquet qui n'est pas arrivé (10.12.0) — mais il ne se dit pas pareil : on ne l'a pas
      // « envoyé », on ne l'a pas saisi.
      .filter(e => !e.passee && e.jours <= 12 && (e.manquants.length || e.aSaisir.length))
      .sort((a, b) => a.jours - b.jours)[0];
    if (urgente) {
      const m = urgente.manquants.length, a = urgente.aSaisir.length;
      const plusieursMois = urgente.mois.length > 1;
      const morceaux = [
        // « 2 clients n'ont pas envoyé son mois » : l'accord suit les clients, pas l'échéance.
        m ? `${pl(m, 'client')} ${m > 1 ? 'n\'ont' : 'n\'a'} aucune écriture sur ${plusieursMois ? 'ces mois' : 'ce mois'}` : '',
        a ? `${pl(a, m ? 'autre' : 'client')} tenu${a > 1 ? 's' : ''} au cabinet ${a > 1 ? 'sont' : 'est'} encore à saisir` : ''
      ].filter(Boolean);
      const noms = urgente.manquants.concat(urgente.aSaisir);
      // La date en lettres : « (2026-09-28) » est le format de la machine, pas celui d'un comptable
      // (U-28, porté ici).
      const leJour = `${Number(urgente.date.slice(8, 10))} ${monthLabel(urgente.date.slice(0, 7))}`;
      out.push({
        id: 'echeance', level: urgente.jours <= 5 ? 'danger' : 'warn',
        label: `${urgente.label} : ${morceaux.join(', ')}`,
        detail: `À déposer dans ${urgente.jours} jour${urgente.jours > 1 ? 's' : ''} (le ${leJour}). ${noms.slice(0, 5).join(', ')}${noms.length > 5 ? '…' : ''}`,
        count: m + a, rows: []
      });
    }
    const late = rows.filter(r => r.missingCount > 0);
    if (late.length) out.push({
      id: 'manquants', level: 'danger',
      label: `${pl(late.length, 'dossier')} ${late.length > 1 ? 'ont' : 'a'} des mois sans écriture`,
      detail: late.slice(0, 6).map(r => `${r.name} (${pl(r.missingCount, 'mois', 'mois')})`).join(' · '),
      count: late.length, rows: late
    });
    const prov = rows.filter(r => r.provisionalCount > 0 && !r.missingCount);
    if (prov.length) out.push({
      id: 'provisoires', level: 'warn',
      label: `${pl(prov.length, 'dossier')} ${prov.length > 1 ? 'ont' : 'a'} des écritures à valider`,
      // (plateforme) Des brouillards dans des mois passés : c'est au cabinet de les valider (C8).
      detail: `${prov.slice(0, 6).map(r => `${r.name} (${pl(r.provisionalCount, 'mois', 'mois')})`).join(' · ')} — valide-les avant de déclarer.`,
      count: prov.length, rows: prov
    });
    // (plateforme) 1.388.86 — les questions posées au client qui attendent sa réponse : celles dont la date « pour le »
    // est passée, ou qui attendent depuis plus d'une semaine. Plus de « deux paquets » : elles partent quand on les pose
    // et se relancent seules ; ce qui compte pour le comptable, c'est depuis combien de JOURS le client ne répond pas.
    const jourMs = 86400000, maintenant = Number(opts && opts.maintenant) || Date.now();
    const joursDe = q => q.attendDepuis ? Math.max(0, Math.floor((maintenant - Number(q.attendDepuis)) / jourMs)) : 0;
    const qs = (opts && Array.isArray(opts.questions) ? opts.questions : [])
      .filter(q => (q.enRetard > 0) || joursDe(q) >= 7)
      .sort((a, b) => joursDe(b) - joursDe(a));
    if (qs.length) out.push({
      id: 'questions', level: qs.some(q => q.enRetard > 0) ? 'warn' : 'info',
      label: `${pl(qs.length, 'client n\'a pas répondu', 'clients n\'ont pas répondu')} à tes questions`,
      detail: qs.slice(0, 6).map(q => `${q.name} (${pl(joursDe(q), 'jour', 'jours')} d'attente${q.enRetard ? `, ${pl(q.enRetard, 'en retard', 'en retard')}` : ''})`).join(' · '),
      // (1.388.92) La pastille compte ce que le libellé nomme : des CLIENTS (elle comptait des questions en retard).
      count: qs.length,
      rows: qs.map(q => rows.find(r => r.id === q.dossierId)).filter(Boolean)
    });
    return out;
  }

  // « juin 2026, juillet 2026 et août 2026 » : personne n'écrit ça. Tant qu'on reste dans la même
  // année, elle ne se dit qu'une fois, à la fin.
  function monthListLabel(months) {
    const list = (months || []).slice();
    if (!list.length) return '';
    const sameYear = list.every(m => m.slice(0, 4) === list[0].slice(0, 4));
    const parts = list.map((m, i) => (sameYear && i < list.length - 1) ? monthLabel(m).split(' ')[0] : monthLabel(m));
    return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1] : parts[0];
  }

  // « de octobre » ne s'écrit pas. Quatre des douze mois commencent par une voyelle.
  function de(label) { return (/^[aeiouéèê]/i.test(label) ? 'd\'' : 'de ') + label; }

  // Le libellé d'un bouton de lot de la grille de saisie (T-53) : « Valider la seule pièce d'AC »,
  // « Valider les 3 pièces de VT », « Valider la seule pièce d'août ». L'écran écrivait « Valider la
  // seule de AC » — sans le nom, et sans l'élision que la branche des mois faisait pourtant trois
  // caractères plus loin. Un code de journal commence par une voyelle une fois sur trois (AC, OD).
  function libelleLot(lot) {
    const n = Number(lot && lot.n) || 0;
    // (1.386.8, issue 11, CABSAISIE-24) Le brouillard compte des « écritures », son bouton aussi (il disait « pièces »).
    const quoi = n > 1 ? `les ${nbFr(n)} écritures` : 'la seule écriture';
    return `Valider ${quoi} ${de(String((lot && lot.label) || ''))}`;
  }

  // Ce qui manque, dit en une ligne. Au-delà de trois mois on donne l'intervalle : une énumération de
  // onze mois n'est plus lue, elle est vue comme un pavé — que ce soit dans un tableau ou dans un mail.
  // (1.390.235, essai B du 11/07/2028) « de… à » affirme que les mois se suivent : « 12 mois, de février 2027 à février
  // 2028 » cachait janvier 2028, saisi. Les mois se disent par plages qui se suivent ; au-delà de trois plages, « entre ».
  function plagesDeMois(months) {
    const m = (months || []).slice().sort(), plages = [];
    m.forEach(x => { const p = plages[plages.length - 1]; if (p && addMonth(p[1], 1) === x) p[1] = x; else plages.push([x, x]); });
    if (plages.length > 3) return `entre ${monthLabel(m[0])} et ${monthLabel(m[m.length - 1])}`;
    const dit = plages.map(([a, b]) => (a === b ? monthLabel(a)
      : `${de(a.slice(0, 4) === b.slice(0, 4) ? monthLabel(a).split(' ')[0] : monthLabel(a))} à ${monthLabel(b)}`));
    return dit.length > 1 ? `${dit.slice(0, -1).join(', ')} et ${dit[dit.length - 1]}` : dit[0];
  }
  function missingLabel(months) {
    const m = months || [];
    if (!m.length) return '';
    return m.length > 3
      ? `${pl(m.length, 'mois', 'mois')}, ${plagesDeMois(m)}`
      : monthListLabel(m);
  }

  // Le mail de relance. Il nomme les mois manquants : « envoie-moi tes documents » ne fait bouger
  // personne, « il me manque mars et avril » si. Au-delà de trois mois on donne l'intervalle :
  // un objet de mail qui énumère onze mois n'est plus lu, il est vu comme un pavé.
  function relanceMail(cabinet, row, todayIso) {
    const miss = row.missingMonths || [];
    const mois = miss.map(monthLabel);
    const longue = miss.length > 3;
    const intervalle = longue ? plagesDeMois(miss) : '';
    // (plateforme) Plus de paquet à fabriquer ni de mois à clôturer : le client enregistre ses pièces
    // dans SkanFact, et le cabinet les voit dans ses livres dès qu'elles y sont (C14).
    const sujet = mois.length
      ? (longue
        ? `Il me manque ${miss.length} mois de pièces (${intervalle})`
        : `Il me manque vos pièces ${de(monthListLabel(miss))}`)
      : 'Vos pièces dans SkanFact';
    const corps = `Bonjour,\n\n`
      + (mois.length
        ? 'Pour tenir votre comptabilité à jour, il me manque vos pièces '
          + (longue ? `des ${miss.length} mois suivants :\n${mois.map(m => '  · ' + m).join('\n')}\n` : `${de(monthListLabel(miss))}.\n`)
        : 'Pour tenir votre comptabilité à jour, j\'ai besoin de vos dernières pièces.\n')
      + '\nIl vous suffit de les enregistrer dans SkanFact — vos ventes, vos achats, vos notes de frais : je les vois dans vos livres dès qu\'elles y sont, sans rien avoir à m\'envoyer.\n\n'
      + `Bien à vous,\n${(cabinet && cabinet.name) || ''}`;
    return { to: row.email || '', subject: sujet, body: corps };
  }


  // Un jeu d'exemple. Un comptable qui ouvre l'application pour la première fois tombe sinon sur un
  // écran vide, et ne voit pas ce qu'elle lui apporterait. Six dossiers montrent ce qu'un cabinet
  // rencontre : à jour, en retard, provisoire, pièces manquantes, endormi — et hors SkanFact, tenu
  // au cabinet de bout en bout. Les données sont ouvertement fictives et l'écran le dit.
  function demoDossiers(todayIso) {
    const cur = (todayIso || today()).slice(0, 7);
    const M = n => addMonth(cur, n);
    // Un paquet se fabrique APRÈS la fin du mois qu'il couvre — jamais pendant. L'exemple datait
    // chaque envoi du 8 du mois lui-même : « août, définitif, reçu le 08/08 ». Le premier
    // comptable à qui on le montre pose la question (« il a clôturé août le 8 août ? ») et toute
    // la promesse du produit s'écroule sur son premier exemple. Le jour change d'un client à
    // l'autre : cinq dossiers reçus à la même minute, ça ne ressemble à rien non plus.
    const JOURS_ENVOI = [6, 9, 11, 14, 19];
    const cePourJour = Date.parse((todayIso || today()) + 'T09:30:00Z');
    // Le jour d'envoi tombe dans le mois SUIVANT celui que le paquet couvre. Pour le mois qui
    // vient tout juste de finir, ce jour peut ne pas être encore arrivé : on ramène alors la
    // réception à aujourd'hui, plutôt que d'afficher une date future.
    const recu = (m, rang) => {
      const jour = JOURS_ENVOI[(rang || 0) % JOURS_ENVOI.length];
      return Math.min(cePourJour, Date.parse(`${addMonth(m, 1)}-${String(jour).padStart(2, '0')}T09:30:00Z`));
    };
    const pack = (m, definitif, ca, rang) => ({
      month: m, label: monthLabel(m), definitive: definitif, receivedAt: recu(m, rang),
      figures: { ca: ca || 0, tvaCollectee: round3((ca || 0) * 0.19), tvaDeductible: round3((ca || 0) * 0.07),
        tvaADecaisser: round3((ca || 0) * 0.12), creditTva: 0, encaisse: round3((ca || 0) * 0.8), devise: 'DT' }
    });
    const d = (name, matricule, email, packs) => ({ id: 'MF:' + matricule.replace(/[^A-Z0-9]/gi, '').toUpperCase(), name, matricule, email, note: '', archived: false, packs, demo: true });
    // Trabelsi porte DOUZE mois depuis la 10.0.0 : la liasse porte sur un exercice, et un exemple
    // à trois mois montre un onglet Liasse tronqué — c'est-à-dire l'inverse de ce que cette
    // version doit démontrer. Les quatre autres dossiers gardent leur scénario : ce qu'ils
    // enseignent, c'est le RETARD, le provisoire et le client endormi, pas la production annuelle.
    const CA_ANNEE = [28450, 31200, 26980, 24310, 29740, 22860, 25120, 30480, 27310, 23990, 26640, 28120];
    return [
      d('Menuiserie Trabelsi SUARL', '1122334A/M/P/000', 'contact@trabelsi.tn',
        CA_ANNEE.map((ca, i) => pack(M(-(i + 1)), true, ca, 0))),
      d('Pharmacie El Menzah', '2233445B/A/M/000', 'pharmacie.menzah@example.tn',
        [pack(M(-4), true, 84300, 1), pack(M(-5), true, 79150, 1)]),    // deux mois de retard
      d('Studio Sfax Design', '3344556C/N/M/000', 'hello@sfaxdesign.tn',
        [pack(M(-1), false, 12400, 2), pack(M(-2), true, 15750, 2)]),   // dernier mois provisoire
      // Les deux VITRINES de la 10.12.0 (U-10) : un client sur SkanFact dont le cabinet rapproche la
      // banque et révise l'exercice, et le client hors SkanFact dont il tient les biens et la paie.
      // Le scénario les NOMME ; `exemple-vitrine.js` les remplit, par les vrais moteurs.
      { ...d('Transports Béji & Fils', '4455667D/P/M/000', '',
        [pack(M(-1), true, 46800, 3), pack(M(-2), true, 44120, 3)]), vitrine: 'skanfact' },
      d('Café des Jasmins', '5566778E/C/M/000', 'jasmins@example.tn',
        [pack(M(-6), true, 9870, 4)]),                                        // parti ou endormi
      // Un client HORS SkanFact (10.0.0). Un cabinet a soixante clients dont deux sur SkanFact
      // (6.8.0) : un exemple qui ne montrerait que ceux qui envoient leurs paquets donnerait une
      // image fausse du portefeuille — et surtout, ce dossier-là est celui qui COMPTE dans la
      // licence. On ne lui réclame rien : il n'a rien promis d'envoyer.
      { ...d('Garage Ben Salem', '6677889F/G/M/000', '', []), manual: true, vitrine: 'hors',
        note: 'Client hors SkanFact : ses pièces arrivent sur papier. Le cabinet tient sa comptabilité à la main, dans la Saisie.' }
    ];
  }

  // ---------- le calendrier des échéances ----------
  //
  // La vie d'un comptable, ce sont des dates. Mais une liste de dates, il en a déjà une. Ce que
  // SkanFact peut faire et que personne d'autre ne fait : rattacher chaque échéance aux paquets
  // qu'il n'a PAS reçus. « TVA d'août, à déposer le 28 septembre : douze clients concernés, trois
  // ne t'ont rien envoyé. » C'est ça qui vaut le détour.
  //
  // AUCUNE de ces dates n'est une vérité. Elles suivent l'usage tunisien, elles sont modifiables,
  // et l'écran écrit « À VÉRIFIER » — les délais dépendent de la forme juridique, du régime et de
  // la loi de finances de l'année.
  // (1.175.0, maquette des Échéances) Les personnes physiques déposent leur déclaration mensuelle plus tôt que les
  // sociétés : le 15, dit l'usage (À VÉRIFIER), réglable comme les deux autres jours.
  const DEFAULT_DEADLINES = { tvaDay: 28, cnssDay: 15, tvaDayPP: 15 };

  // ---------- le calendrier par RÉGIME (F-9.6.0-12, livré en 10.0.0) ----------
  //
  // Le champ `regime` existe sur une fiche de dossier depuis la 6.8.0 et n'avait aucun lecteur :
  // le calendrier traitait tous les clients pareil, et un forfaitaire se voyait réclamer une TVA
  // qu'il ne dépose pas. La 9.6.0 avait laissé cette ligne de côté pour une bonne raison, écrite
  // alors : « les régimes à distinguer et les échéances de chacun sont une question au comptable
  // pilote ; les inventer serait écrire du droit que personne n'a confirmé ».
  //
  // Ce qui est livré ici n'écrit toujours AUCUN droit : la table part **vide**, et tant qu'elle
  // l'est, rien ne change à l'écran — exactement comme les collaborateurs (9.9.0) ou le
  // questionnaire (9.10.0). C'est le cabinet qui déclare SES régimes et ce que chacun dépose ;
  // SkanFact ne fait que l'appliquer. La valeur par défaut d'une règle qu'on ne connaît pas est
  // celle qui ne fait rien (9.1.1).
  const TVA_PERIODES = [
    { id: '', label: 'Comme le dossier le dit' },
    { id: 'mensuelle', label: 'TVA mensuelle' },
    { id: 'trimestrielle', label: 'TVA trimestrielle' },
    { id: 'aucune', label: 'Pas de TVA' }
  ];

  function migrateRegime(r) {
    return {
      id: String((r && r.id) || '').trim(),
      label: String((r && r.label) || '').trim(),
      tva: TVA_PERIODES.some(p => p.id && p.id === String(r && r.tva)) ? String(r.tva) : '',
      cnss: !(r && r.cnss === false),
      // Les échéances ANNUELLES propres à un régime : le cabinet les écrit lui-même, une par
      // ligne, avec son mois et son jour. Rien n'est proposé — ni date, ni nom.
      annuelles: (Array.isArray(r && r.annuelles) ? r.annuelles : []).map(a => ({
        id: String((a && a.id) || '').trim(),
        label: String((a && a.label) || '').trim(),
        // Un mois ABSENT (0, vide, illisible) reste 0 et la ligne est jetée : le ramener à janvier
        // inventerait une date que personne n'a donnée. Un mois hors bornes, lui, se BORNE — c'est
        // une faute de frappe sur une intention claire, pas une intention manquante.
        mois: Number(a && a.mois) >= 1 ? Math.min(12, Math.round(Number(a.mois))) : 0,
        jour: Number(a && a.jour) >= 1 ? Math.min(31, Math.round(Number(a.jour))) : 0
      })).filter(a => a.id && a.label && a.mois && a.jour)
    };
  }

  const regimes = state => ((state && state.settings && state.settings.regimes) || []).filter(r => r.id && r.label);
  const regimeDe = (state, dossier) => regimes(state).find(r => r.id === String((dossier && dossier.regime) || '')) || null;
  // Les régimes qu'une fiche de client peut PORTER : les trois de départ — sous le nom que le cabinet
  // leur a donné s'il les a déclarés —, puis chaque régime qu'il a écrit lui-même. Jusqu'à la 10.14.1,
  // la fiche ne proposait que les trois de départ : un régime ajouté par « Ajouter un régime » ne
  // pouvait être porté par AUCUN client, et ses règles ne servaient jamais (vu en déroulant la visite
  // des Réglages). Un régime que le dossier porte encore mais que les réglages ont retiré reste dans
  // la liste, nommé comme tel : une liste dont aucune option ne correspond retient la première, en
  // silence, et rouvrir la fiche changerait le régime du client (8.3.0).
  function choixRegimes(state, actuel) {
    const decl = regimes(state);
    const out = REGIMES.map(r => { const d = decl.find(x => x.id === r.id); return { id: r.id, label: d ? d.label : r.label }; });
    decl.forEach(d => { if (!out.some(x => x.id === d.id)) out.push({ id: d.id, label: d.label }); });
    const a = String(actuel || '');
    if (a && !out.some(x => x.id === a)) out.push({ id: a, label: a + ' (retiré des réglages)' });
    return out;
  }
  // Le régime dans une PHRASE (l'en-tête de la fiche) : « régime réel », jamais « régime Régime réel »
  // — le libellé d'une liste porte déjà le mot, parce qu'il s'y lit seul. La majuscule tombe au milieu
  // d'une phrase, sauf sur un sigle (« BNC » reste « BNC »).
  function regimeEnPhrase(label) {
    const l = String(label || '').trim();
    if (!l) return '';
    const bas = /^\p{Lu}\p{Ll}/u.test(l) ? l.charAt(0).toLowerCase() + l.slice(1) : l;
    return /^régime(\s|$)/i.test(l) ? bas : 'régime ' + bas;
  }

  // La périodicité de TVA qui s'applique VRAIMENT à un dossier : celle de son régime quand le
  // cabinet en a déclaré une, sinon celle posée sur sa fiche, sinon mensuelle. Le régime prime sur
  // un réglage oublié — même règle que `defaultVat` côté entreprise (7.22.0).
  function periodeTva(state, dossier) {
    const r = regimeDe(state, dossier);
    if (r && r.tva) return r.tva;
    return String((dossier && dossier.tvaPeriod) || '') || 'mensuelle';
  }
  const deposeCnss = (state, dossier) => { const r = regimeDe(state, dossier); return !r || r.cnss !== false; };
  // (1.175.0) Une personne physique : sa forme le dit (« Personne physique » sur sa fiche), ou le nom de son régime.
  const personnePhysique = (state, dossier) => {
    const r = regimeDe(state, dossier);
    return /personne\s+physique/i.test(String((dossier && dossier.forme) || '')) || !!(r && /personne\s+physique/i.test(String(r.label || '')));
  };
  // Le jour du mois où la TVA d'un dossier se dépose : celui des personnes physiques pour elles, sinon celui de tous.
  const jourTva = (state, dossier) => {
    const cfg = deadlineSettings(state);
    return dossier && personnePhysique(state, dossier) ? Number(cfg.tvaDayPP) || cfg.tvaDay : cfg.tvaDay;
  };

  const QUARTER_END = { 3: 1, 6: 2, 9: 3, 12: 4 };

  function deadlineSettings(state) {
    return { ...DEFAULT_DEADLINES, ...((state && state.settings && state.settings.deadlines) || {}) };
  }

  // Le jour J d'un mois, en date calendaire. Un mois plus court que le jour demandé ramène au
  // dernier jour : « le 31 » n'existe pas en février, et une échéance qui disparaît est pire
  // qu'une échéance approximative.
  function dayOf(month, day) {
    const [y, m] = String(month).split('-').map(Number);
    const dernier = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${pad2(Math.min(day, dernier))}`;
  }

  // 10.14.1 (D1, question de Skander du 26/09) — le comptable RECOPIE les chiffres sur le portail :
  // SkanFact ne dépose rien et ne se connecte à aucune administration (5.2.0). Ce qui supprime la
  // ressaisie sans rien déposer, c'est d'abord de COPIER un montant sous la forme que le portail
  // accepte : sans espace, sans devise, avec la décimale choisie — ou en millimes entiers.
  const FORMATS_COPIE = [
    { id: 'point', label: '1234.567 — point décimal' },
    { id: 'virgule', label: '1234,567 — virgule décimale' },
    { id: 'millimes', label: '1234567 — en millimes' }
  ];
  function montantPortail(n, format) {
    const v = Math.round(Number(n || 0) * 1000);
    if (format === 'millimes') return String(v);
    const signe = v < 0 ? '-' : '', a = Math.abs(v);
    const txt = `${signe}${Math.floor(a / 1000)}.${String(a % 1000).padStart(3, '0')}`;
    return format === 'virgule' ? txt.replace('.', ',') : txt;
  }
  // Les deux portails où le comptable dépose. Des ADRESSES, pas des connexions : le lien ouvre le
  // navigateur, rien ne part de SkanFact. À VÉRIFIER : une adresse d'administration change.
  const PORTAILS = {
    ejibaya: { url: 'https://www.jibaya.tn/', label: 'e-jibaya' },
    cnss: { url: 'https://www.cnss.tn/dspc/Cotisants.html', label: 'le portail CNSS' }
  };
  // La date limite d'UNE déclaration, par la MÊME règle que le calendrier des Échéances (le jour
  // réglé dans les Réglages) : deux écrans qui disent la même échéance ne peuvent pas donner deux
  // dates. Un mois d'un TRIMESTRE (la CNSS toujours, la TVA d'un dossier trimestriel) se dépose le
  // mois qui suit la FIN du trimestre — sinon l'écran de février annoncerait le 28 mars une TVA
  // que le calendrier réclame le 28 avril.
  function dateLimiteDeclaration(state, mois, sorte, dossier) {
    const cfg = deadlineSettings(state);
    let m = String(mois).slice(0, 7);
    if (sorte === 'cnss' || (dossier && periodeTva(state, dossier) === 'trimestrielle')) {
      const mm = Number(m.slice(5, 7));
      m = addMonth(m, (3 - (mm % 3)) % 3);
    }
    return dayOf(addMonth(m, 1), sorte === 'cnss' ? cfg.cnssDay : jourTva(state, dossier));
  }

  function echeances(state, todayIso, opts) {
    opts = opts || {};
    const t = todayIso || today();
    const cfg = deadlineSettings(state);
    const curMonth = t.slice(0, 7);
    const grace = Number((state.settings || {}).relanceDay) || 0;
    const avant = Number(opts.avant || 3);
    // On ne fabrique d'échéance que pour des mois TERMINÉS. Un calendrier qui réclame le mois en
    // cours et les trois suivants montre quatre cartes rouges sur cinq à un cabinet parfaitement à
    // jour — et c'est l'inverse de ce que dit `dossierMonths` dix lignes plus haut.
    const dernierMoisFini = addMonth(curMonth, -1);

    // Ce que chaque dossier doit VRAIMENT : `dossierMonths` connaît le début de mission, les clients
    // hors SkanFact et le mois de grâce. Les recalculer ici séparément, c'était se contredire d'un
    // écran à l'autre.
    const actifs = (state.dossiers || []).filter(d => !d.archived);
    const attendus = new Map();
    actifs.forEach(d => {
      const parMois = new Map(dossierMonths(d, t, grace).map(m => [m.month, m.state]));
      // Un dossier TENU AU CABINET (10.12.0, vu au test humain) : ses mois sont ceux de son LIVRE —
      // la MÊME fonction que la Production et le Suivi —, et ce qui lui manque n'est pas un paquet
      // à réclamer, c'est une saisie que le cabinet doit faire lui-même avant la date. Sans lui, le
      // calendrier comptait « sur 5 clients » un portefeuille de six : le garage de l'exemple, dont
      // le cabinet dépose lui-même la TVA, n'y figurait jamais — alors qu'un cabinet a soixante
      // clients dont deux sur SkanFact (6.8.0), et que ce sont ceux-là qu'il déclare.
      // 10.14.1 (MC-14) — TOUT dossier tenu, pas seulement celui dont on connaît déjà le livre : un
      // dossier créé ce matin avec un début de mission n'a encore aucun livre, et ses mois sont
      // précisément « à saisir ». Sans ça il retombait sur `dossierMonths` et se lisait « n'a pas
      // envoyé son mois » — la phrase d'un paquet qu'on ne lui a jamais demandé.
      // (1.390.385, N9) Un mois tenu qui a des écritures au brouillard n'est pas prêt : « février validé : la déclaration
      // peut se préparer » s'écrivait au-dessus d'un seul bulletin en attente. Comme un mois relié, il est provisoire.
      if (d.manual) productionDuDossier(d, (opts.tenus || {})[d.id] || null, t, grace).forEach(m => parMois.set(m.mois, m.etape === 'saisi' ? 'a-saisir' : m.brouillards > 0 ? 'provisoire' : 'tenu'));
      // (1.390.271) Ce que le comptable d'avant a déjà déclaré n'est pas une échéance de ce cabinet.
      if (/^\d{4}-\d{2}$/.test(String(d.declareAvant || ''))) [...parMois.keys()].forEach(m => { if (m <= d.declareAvant) parMois.delete(m); });
      attendus.set(d, parMois);
    });
    const concerne = (d, mois) => mois.some(m => attendus.get(d).has(m));
    // (1.390.122, revue du 30/11, PONT-12) Un client qui n'a PAS confié ses déclarations au cabinet (son mandat) ne se voit
    // réclamer ni sa TVA ni ses déclarations annuelles : six écrans disaient « Déclaration d'octobre · en retard » pendant
    // que sa page Déclaration disait le contraire. La CNSS suit la paie quand elle est confiée. Un dossier tenu : tout.
    const confie = (d, quoi) => d.manual || !Array.isArray(d.perimetre) || d.perimetre.includes(quoi);

    const out = [];
    for (let k = avant; k >= 0; k--) {
      const mois = addMonth(dernierMoisFini, -k);
      const depot = addMonth(mois, 1);

      const tousMensuels = actifs.filter(d => confie(d, 'declarations') && periodeTva(state, d) === 'mensuelle' && concerne(d, [mois]));
      // « TVA de octobre » ne s'écrit pas : quatre mois sur douze commencent par une voyelle.
      // 10.14.1 — un client dont la Déclaration de CE mois est notée déposée dans son livre est
      // DÉPOSÉ ici aussi : c'est le même pense-bête, lu au même endroit (`opts.declares`, tiré des
      // index). Sans ça, « Marquer déposée » dans la Déclaration laissait la carte réclamer ce client.
      // (1.175.0) Les personnes physiques à leur jour (le 15, À VÉRIFIER) : une échéance à part, à sa date, qui le dit.
      // Un même jour pour tous (réglé ainsi) : une seule échéance, comme avant.
      const parJour = new Map();
      for (const d of tousMensuels) { const j = jourTva(state, d); if (!parJour.has(j)) parJour.set(j, []); parJour.get(j).push(d); }
      for (const [jour, mensuels] of parJour) {
        const physiques = jour !== cfg.tvaDay;
        const deposes = mensuels.filter(d => ((opts.declares || {})[d.id] || []).includes(mois));
        const e = ligneEcheance('tva-m', `TVA ${de(monthLabel(mois))}${physiques ? ' · personnes physiques' : ''}`, dayOf(depot, jour), mois, mensuels, t, attendus,
          physiques ? `Déclaration mensuelle des personnes physiques : elles déposent le ${jour} (À VÉRIFIER\u2060), d'après la forme ou le régime de leur fiche.`
            : 'Déclaration mensuelle de TVA. Les clients dont tu n\'as pas le mois ne peuvent pas être déclarés.', deposes);
        if (physiques) e.physiques = true;
        out.push(e);
      }

      const [, mm] = mois.split('-').map(Number);
      if (QUARTER_END[mm]) {
        const trim = QUARTER_END[mm];
        const moisTrim = [addMonth(mois, -2), addMonth(mois, -1), mois];
        // (1.175.0) Au jour de chacun, comme la mensuelle : la date que dit sa Déclaration (`dateLimiteDeclaration`).
        const parJourT = new Map();
        for (const d of actifs.filter(x => confie(x, 'declarations') && periodeTva(state, x) === 'trimestrielle' && concerne(x, moisTrim))) { const j = jourTva(state, d); if (!parJourT.has(j)) parJourT.set(j, []); parJourT.get(j).push(d); }
        for (const [jour, trimestriels] of parJourT) {
          const physiques = jour !== cfg.tvaDay;
          const e = ligneEcheance('tva-t', `TVA du ${trim}${trim === 1 ? 'ᵉʳ' : 'ᵉ'} trimestre${physiques ? ' · personnes physiques' : ''}`, dayOf(depot, jour), moisTrim, trimestriels, t, attendus,
            'Déclaration trimestrielle de TVA. Il te faut les trois mois du trimestre.');
          if (physiques) e.physiques = true;
          out.push(e);
        }
        // 10.12.0 (U-21) — la CNSS ne vise que les EMPLOYEURS, d'après ce que leur livre sait
        // (`moisEmployeur`, lu dans les index). « SkanFact ne sait pas lesquels : à toi de filtrer »
        // se lisait pendant que la Paie connaissait les salariés. Un client ne sort de la liste que
        // sur un trimestre ENTIÈREMENT saisi sans une ligne de personnel ; sans livre ou sur un
        // trimestre incomplet il reste compté, par prudence, et la carte le DIT — ne pas savoir
        // n'est pas « non » (règle 9.6.0), et une CNSS oubliée coûte plus qu'un rappel de trop.
        const employeurDe = d => {
          const m = ((opts.employeurs || {})[d.id]) || {};
          const vus = moisTrim.map(x => m[x]).filter(x => typeof x === 'boolean');
          return vus.some(Boolean) ? true : vus.length === moisTrim.length ? false : null;
        };
        // (plateforme, 1.370.0) Le dossier d'exemple a payé ses trimestres passés (ses livres le portent) et la CNSS se
        // pointe pour tout le cabinet : il ne réclame donc que le trimestre à venir, jamais un retard inventé.
        const exemplePasse = d => !!d.demo && dayOf(depot, cfg.cnssDay) < t;
        // (1.387.18, issue 10, CABPAIE-34) Un dossier compté seulement par prudence (rien ne dit s'il emploie) et entré au
        // cabinet APRÈS la date limite n'est pas réclamé pour ce trimestre-là : « en retard de 32 jours » sur un dossier créé
        // ce matin inventait un retard. Dès que sa Paie dit qu'il emploie, il est compté comme les autres.
        const entreApres = d => employeurDe(d) === null && !!d.createdAt && String(d.createdAt).slice(0, 10) > dayOf(depot, cfg.cnssDay);
        const employeurs = actifs.filter(d => (confie(d, 'declarations') || confie(d, 'paie')) && deposeCnss(state, d) && concerne(d, moisTrim) && employeurDe(d) !== false && !exemplePasse(d) && !entreApres(d));
        const inconnus = employeurs.filter(d => employeurDe(d) === null).length;
        // La phrase suit ce qui est SU : « leur Paie le dit » ne s'écrit pas au-dessus de clients
        // qui sont tous comptés faute de savoir (trouvé en testant comme un humain).
        const connus = employeurs.length - inconnus;
        const prudence = `${pl(inconnus, 'client')} dont le trimestre n'est pas encore saisi ici ${inconnus > 1 ? 'sont comptés' : 'est compté'} par prudence`;
        // (1.390.240, essai B point 75) L'accusé CNSS rangé au classeur dit le trimestre déposé : sans lui, la CNSS restait
        // « en retard de 62 jours » chaque matin pour des dossiers dont la Paie disait « Déposée ».
        const finTrim = moisTrim[moisTrim.length - 1];
        const cnssDeposes = employeurs.filter(d => ((opts.cnssDeposes || {})[d.id] || []).includes(finTrim));
        if (employeurs.length) out.push(ligneEcheance('cnss', `CNSS du ${trim}${trim === 1 ? 'ᵉʳ' : 'ᵉ'} trimestre`, dayOf(depot, cfg.cnssDay), moisTrim, employeurs, t, attendus,
          !inconnus ? 'Déclaration sociale trimestrielle des clients employeurs : leur Paie ou leurs comptes de rémunération le disent.'
            : !connus ? `Déclaration sociale trimestrielle des clients employeurs. ${inconnus > 1 ? `Le trimestre de ces ${inconnus} clients n'est pas encore saisi ici : ils sont comptés` : 'Le trimestre de ce client n\'est pas encore saisi ici : il est compté'} par prudence.`
              : `Déclaration sociale trimestrielle des clients employeurs : ${pl(connus, 'client')} d'après ${connus > 1 ? 'leur Paie ou leurs comptes' : 'sa Paie ou ses comptes'} de rémunération, et ${prudence}.`, cnssDeposes));
      }
    }
    // Les échéances ANNUELLES déclarées par le cabinet, régime par régime. Elles portent sur
    // l'exercice écoulé : ce qui se dépose en 2027 concerne 2026. Aucune n'existe tant que le
    // cabinet n'en a pas écrit une — la table part vide, exprès.
    regimes(state).forEach(r => {
      const concernes = actifs.filter(d => confie(d, 'declarations') && String(d.regime || '') === r.id);
      if (!concernes.length) return;
      (r.annuelles || []).forEach(a => {
        // Deux occurrences : celle de cette année et celle de l'an prochain. La borne qui suit
        // ne garde que ce qui est utile — l'échéance qu'on vient de passer (jusqu'à deux mois) et
        // celle qui vient. Sans les DEUX années, une échéance d'avril disparaîtrait du calendrier
        // dès le mois de juin pour n'y revenir qu'au 1er janvier.
        [0, 1].forEach(decal => {
          const an = Number(t.slice(0, 4)) + decal;
          const date = dayOf(`${an}-${pad2(a.mois)}`, a.jour);
          const exercice = an - 1;
          const moisEx = Array.from({ length: 12 }, (_, i) => `${exercice}-${pad2(i + 1)}`);
          const jours = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(t + 'T00:00:00Z')) / 86400000);
          if (jours < -60 || jours > 366) return;
          out.push(ligneEcheance(`an-${r.id}-${a.id}`, `${a.label} ${exercice}`, date, moisEx, concernes, t, attendus,
            `Échéance annuelle que tu as déclarée pour le régime « ${r.label} ». Elle porte sur l'exercice ${exercice}.`));
        });
      });
    });
    return out
      .filter(e => e.clients > 0)
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : parNom(a.label, b.label));
  }

  // La clé d'une occurrence : la RÈGLE et sa DATE. Elle vit ici, pas dans l'écran, parce que le
  // pointage et la lecture du pointage doivent la fabriquer pareil — deux versions divergeraient au
  // premier changement de format, et un dépôt pointé cesserait d'être reconnu sans rien dire.
  const cleEcheance = e => `${(e || {}).id || ''}@${(e || {}).date || ''}`;
  const echeanceDeposee = (state, e) =>
    ((((state || {}).settings || {}).depots) || []).includes(cleEcheance(e));

  // (Maquettes de « Mon cabinet », 28/10/2026) Les déclarations en retard : une date passée, et un dossier dont la
  // déclaration n'est pas notée déposée. Une ligne par dossier et par date ; la pastille des Échéances les compte.
  function enRetard(liste) {
    const out = [];
    for (const e of liste || []) {
      if (!e.passee || e.toutDepose) continue;
      for (const n of e.restants || []) out.push({ echeance: e.id, date: e.date, label: e.label, dossier: n, jours: -e.jours });
    }
    return out;
  }
  function ligneEcheance(id, label, date, mois, dossiers, todayIso, attendus, detail, deposesDans) {
    const liste = Array.isArray(mois) ? mois : [mois];
    const deposes = (deposesDans || []).filter(d => dossiers.includes(d));
    // `aSaisir` : les dossiers tenus au cabinet dont un mois n'a encore aucune écriture (10.12.0).
    // Jamais mêlés aux `manquants` : un manquant se RELANCE, un mois à saisir se saisit — relancer
    // un client qui n'envoie rien serait la faute que la 10.12.0 a retirée du livre.
    const manquants = [], provisoires = [], aSaisir = [], aSaisirIds = [], provisoiresIds = [];
    dossiers.forEach(d => {
      // Déjà déposé (sa Déclaration le dit) : ce client n'a plus rien qui manque pour cette date.
      if (deposes.includes(d)) return;
      // Un mois qui n'est pas attendu de ce client (avant son début de mission) n'est pas un manque.
      const etats = liste.map(m => attendus.get(d).get(m)).filter(Boolean);
      if (!etats.length) return;
      if (etats.some(e => e === 'manquant')) manquants.push(d.name);
      else if (etats.some(e => e === 'a-saisir')) { aSaisir.push(d.name); aSaisirIds.push(d.id); }
      else if (etats.some(e => e === 'provisoire')) { provisoires.push(d.name); provisoiresIds.push(d.id); }
    });
    const jours = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(todayIso + 'T00:00:00Z')) / 86400000);
    const clients = dossiers.length;
    const bloques = manquants.length + aSaisir.length;
    return {
      id, label, date, detail, mois: liste,
      clients, manquants, provisoires, aSaisir, aSaisirIds, provisoiresIds,
      deposes: deposes.map(d => d.name),
      // Les dossiers dont la déclaration de cette date n'est pas déposée (prêts compris) : ce qui reste à faire.
      restants: dossiers.filter(d => !deposes.includes(d) && liste.some(m => attendus.get(d).get(m))).map(d => d.name),
      // Tous les clients de la date ont leur déclaration notée déposée dans leur livre : la carte
      // l'est aussi, sans un second pointage.
      toutDepose: clients > 0 && deposes.length === clients,
      prets: clients - deposes.length - manquants.length - provisoires.length - aSaisir.length,
      jours, passee: jours < 0,
      // Ce qui décide de la couleur : une échéance proche avec des pièces qui manquent est le seul
      // cas vraiment urgent. Une échéance proche mais complète n'a pas à crier. Un mois qu'on doit
      // encore saisir soi-même bloque la déclaration autant qu'un paquet qui n'est pas arrivé.
      level: bloques && jours <= 10 ? 'danger' : bloques ? 'warn' : jours <= 3 && jours >= 0 ? 'warn' : 'ok'
    };
  }

  // ---------- regrouper les écritures ----------
  //
  // Chaque paquet porte son `journaux/ecritures.csv`, déjà en partie double. Mais rien ne les
  // rassemblait : pour importer un mois dans son logiciel de production, le comptable devait ouvrir
  // soixante paquets un par un — exactement le travail qu'on prétend lui épargner.
  //
  // Un lecteur de CSV honnête : point-virgule, guillemets doublés, retours à la ligne dans les
  // champs. Écrire le sien plutôt que découper sur « ; » n'est pas un luxe : un libellé de facture
  // contient un point-virgule un jour sur dix, et la ligne partirait en morceaux sans rien signaler.
  function parseCsv(text) {
    const s = String(text || '').replace(/^﻿/, '');
    const rows = [];
    let ligne = [], champ = '', i = 0, guill = false;
    while (i < s.length) {
      const c = s[i];
      if (guill) {
        if (c === '"') {
          if (s[i + 1] === '"') { champ += '"'; i += 2; continue; }
          guill = false; i++; continue;
        }
        champ += c; i++; continue;
      }
      if (c === '"') { guill = true; i++; continue; }
      if (c === ';') { ligne.push(champ); champ = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { ligne.push(champ); rows.push(ligne); ligne = []; champ = ''; i++; continue; }
      champ += c; i++;
    }
    if (champ !== '' || ligne.length) { ligne.push(champ); rows.push(ligne); }
    return rows.filter(r => r.length > 1 || (r[0] || '').trim() !== '');
  }

  // La parade à l'injection de formule CSV (9.1.1). Corps IDENTIQUE à celui de
  // `src/renderer/compta.js` — un test l'exige, comme pour `round3` : ce fichier ne charge pas
  // compta.js (il est requis par `main.js`, par le renderer et par les tests, sans dépendance), et
  // deux parades qui divergent, c'est celle qu'on a oubliée qui laisse passer.
  //
  // Ici c'est plus grave qu'ailleurs : les cellules viennent des paquets de SOIXANTE clients
  // différents, recollées dans un seul fichier que le comptable ouvre dans son tableur.
  function csvDangereux(cellule) {
    return /^[=+\-@\t\r]/.test(cellule);
  }

  // Ici, et ici seulement, l'exception numérique. Le cabinet n'a pas de types de colonnes : ses
  // cellules arrivent DÉJÀ MISES EN FORME, lues dans les CSV des paquets de ses clients. Un
  // `-12,500` y est un montant et il n'existe aucun autre moyen de le savoir ; sans cette ligne,
  // chaque montant négatif du fichier fusionné partirait préfixé d'une apostrophe et le comptable
  // ne pourrait plus additionner une seule colonne.
  //
  // Elle n'a pas sa place dans `csvDangereux` : là où les types existent (`core.toCsv`), c'est la
  // colonne qui décide, et un texte qui ressemble à un nombre — un téléphone — doit être protégé.
  const estNombreCsv = cellule => /^[-+]?[\d\s]*[.,]?\d+$/.test(cellule);

  // Un MONTANT et une DATE dans un CSV du Cabinet s'écrivent comme dans ceux de l'app entreprise
  // (`core.toCsv`, 10.14.1 — C2) : trois décimales à la virgule, jour/mois/année. Le Cabinet écrivait
  // « 1234,5 » et « 2026-09-01 » — un format de machine, et deux formats pour les mêmes chiffres selon
  // l'application qui les exporte. Vide reste vide : une case inconnue ne devient jamais un zéro.
  function csvMontant(v) {
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) return '';
    return round3(v).toFixed(3).replace('.', ',');
  }
  function csvDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso == null ? '' : iso);
  }

  function toCsvLine(cells) {
    return cells.map(v => {
      let t = String(v == null ? '' : v);
      if (csvDangereux(t) && !estNombreCsv(t)) t = '\'' + t;
      return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    }).join(';');
  }

  // Fusionner les écritures de plusieurs paquets en un seul fichier, avec le client en tête de
  // chaque ligne. Les colonnes sont associées PAR NOM, pas par position : un paquet fabriqué par une
  // version plus ancienne ou plus récente de SkanFact n'a pas forcément les mêmes, et aligner à
  // l'aveugle mettrait des montants dans la colonne « Tiers » sans que rien ne plante.
  function mergeEcritures(sources) {
    const colonnes = [];
    const lues = [];
    (sources || []).forEach(src => {
      const rows = parseCsv(src.csv);
      if (rows.length < 2) return lues.push({ ...src, lignes: [], vide: true });
      const entete = rows[0].map(x => String(x).trim());
      entete.forEach(c => { if (c && !colonnes.includes(c)) colonnes.push(c); });
      const lignes = rows.slice(1).map(r => {
        const o = {};
        entete.forEach((c, i) => { if (c) o[c] = r[i] == null ? '' : r[i]; });
        return o;
      });
      lues.push({ ...src, lignes });
    });
    const tete = ['Client', 'Matricule', 'Mois'].concat(colonnes);
    const corps = [];
    lues.forEach(src => {
      (src.lignes || []).forEach(o => {
        corps.push(toCsvLine([src.name || '', src.matricule || '', src.month || ''].concat(colonnes.map(c => o[c] == null ? '' : o[c]))));
      });
    });
    return {
      // Le BOM : sans lui, Excel en français lit « Société » comme « SociÃ©tÃ© ».
      csv: '﻿' + [toCsvLine(tete)].concat(corps).join('\r\n') + '\r\n',
      lignes: corps.length,
      // (1.378.6 ; issue 9, CABDECLARER-17) Des CLIENTS, pas des mois de livres : un client et onze mois faisaient
      // « Clients : 11 » au compte rendu.
      dossiers: new Set(lues.filter(s => (s.lignes || []).length).map(s => `${s.name || ''}|${s.matricule || ''}`)).size,
      vides: lues.filter(s => !(s.lignes || []).length).map(s => `${s.name} (${monthLabel(s.month)})`)
    };
  }

  // (1.378.6) Ce que l'export lit vraiment : les mois du plan, plus — pour un client sans mouvement sur la période — les
  // mois où son livre porte quand même une écriture (sa balance d'ouverture). `livres` : id du dossier → ses écritures.
  function packsAvecOuvertures(plan, livres) {
    const plus = [];
    // (1.390.12, CABDECLARER-17) Un client qui a des mois de livres sur la période garde aussi ses AUTRES mois lus dans son
    // livre — sa balance d'ouverture du 1er janvier, qui ne fait pas un « mois » : « Toute l'année » la perdait dès qu'il
    // avait une vente en février.
    const deja = new Set((plan.packs || []).map(p => `${p.id}|${p.month}`)), vus = new Set();
    (plan.packs || []).concat(plan.sans || []).forEach(d => {
      if (vus.has(d.id)) return;
      vus.add(d.id);
      const mois = [...new Set(((livres && livres.get(d.id)) || []).map(e => String(e.date).slice(0, 7)))].sort();
      mois.filter(m => !deja.has(`${d.id}|${m}`)).forEach(m => plus.push({ id: d.id, name: d.name, matricule: d.matricule, month: m, definitive: true, ouverture: true }));
    });
    return (plan.packs || []).concat(plus).sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : parNom(a.name, b.name)));
  }

  // Quels paquets lire pour une période donnée. Pur : l'interface montre ce qui partira AVANT de
  // fabriquer quoi que ce soit, et le processus principal se contente d'exécuter.
  function ecrituresPlan(state, opts) {
    opts = opts || {};
    const du = opts.from || opts.month || '';
    const au = opts.to || opts.month || du;
    const ids = opts.ids && opts.ids.length ? new Set(opts.ids) : null;
    const pris = [], sansPaquet = [], sans = [];
    // (1.378.6 ; issue 9, CABDECLARER-17) Le dossier d'exemple ne part pas dans le fichier destiné au logiciel du cabinet
    // dès qu'un vrai client a des écritures sur la période. Seul, il part : c'est avec lui qu'on essaie l'export.
    const dansPeriode = d => (d.packs || []).some(p => (!du || (p.month >= du && p.month <= au)));
    const vrais = (state.dossiers || []).some(d => !d.demo && !d.archived && (!ids || ids.has(d.id)) && dansPeriode(d));
    let exempleExclu = false;
    (state.dossiers || []).forEach(d => {
      if (d.demo && vrais) { if (dansPeriode(d)) exempleExclu = true; return; }
      // Il n'y a plus de garde « d.demo » ici, et c'est un correctif, pas un oubli. Elle datait de
      // la 6.8.0, où l'exemple n'avait aucun fichier sur le disque : l'exclure était juste. Depuis
      // la 9.2.2 il livre de VRAIS `.skanpack`, et la garde a fabriqué une contradiction que
      // personne n'a vue — `moisDisponibles()` proposait les mois de l'exemple, `ecrituresPlan` les
      // sautait, et la page Écritures s'ouvrait sur quatre zéros et un bouton éteint en annonçant
      // « Aucun paquet sur cette période » pour une période qu'elle venait elle-même de proposer.
      // Ce qui décide reste `p.path` : ce qui a un fichier s'exporte, ce qui n'en a pas ne s'exporte
      // pas — un seul critère, le même pour tout le monde.
      if (ids && !ids.has(d.id)) return;
      const dans = (d.packs || []).filter(p => (!du || (p.month >= du && p.month <= au)))
        .sort((a, b) => a.month < b.month ? -1 : 1);
      // `sansPaquet` nomme les clients à qui il manque quelque chose : un dossier d'exemple n'y entre
      // jamais, même sans fichier. On ne reproche rien à un client qui n'existe pas — c'est la règle
      // « on ne réclame pas le néant » (Cabinet 1.0.0), et c'est la SEULE chose que l'étiquette
      // `demo` décide ici ; ce qui entre dans l'export, lui, se décide sur le fichier.
      // `sans` : les mêmes, avec de quoi relire leur livre — une balance d'ouverture seule ne fait pas un « mois »,
      // mais elle part dans le fichier comme les à-nouveaux des autres (1.378.6).
      if (!dans.length) { if (!d.archived && !d.demo) { sansPaquet.push(d.name); sans.push({ id: d.id, name: d.name, matricule: d.matricule }); } return; }
      dans.forEach(p => pris.push({
        id: d.id, name: d.name, matricule: d.matricule, month: p.month,
        definitive: !!p.definitive
      }));
    });
    pris.sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : parNom(a.name, b.name)));
    return {
      packs: pris, sansPaquet, sans, exempleExclu,
      mois: [...new Set(pris.map(p => p.month))],
      provisoires: pris.filter(p => !p.definitive).map(p => `${p.name} (${monthLabel(p.month)})`)
    };
  }

  // Les mois d'une période sans la moindre pièce — jamais le mois en cours, jamais l'avenir
  // (Cabinet 1.0.0 : « le mois en cours n'est jamais réclamé »). UNE fonction pour les deux états
  // d'un dossier (T-47) : lu dans ses paquets, il annonçait « 9 mois manquants » sur un exercice
  // dont quatre mois n'étaient pas encore arrivés, et « 5 » une minute plus tard, avec un livre.
  // Un compteur et la liste qu'il annonce se calculent avec la même fonction (6.8.1).
  function moisManquants(vus, du, au, aujourdhui) {
    const d = String(du || '').slice(0, 7), a = String(au || '').slice(0, 7);
    const out = [];
    if (d.length !== 7 || a.length !== 7) return out;
    const dernier = addMonth(String(aujourdhui || today()).slice(0, 7), -1);
    const fin = a < dernier ? a : dernier;
    const v = new Set([...(vus || [])].map(m => String(m || '').slice(0, 7)));
    let m = d;
    for (let garde = 0; garde < 120 && m <= fin; garde++) {
      if (!v.has(m)) out.push(m);
      m = addMonth(m, 1);
    }
    return out;
  }


  // Un lien `mailto:` a une LONGUEUR qui ne se voit pas : au-delà d'environ deux mille caractères,
  // Windows (et Outlook) le coupent ou ne l'ouvrent pas du tout — sans une erreur. Soixante adresses
  // en copie cachée et un message accentué (chaque « é » devient « %C3%A9 ») dépassent vite. Les
  // adresses entrent dans le lien seulement s'il tient ; sinon le lien part sans elles, et l'appelant
  // les met dans le presse-papiers en le DISANT. Le message, lui, part toujours.
  const LIMITE_MAILTO = 2000;
  function mailtoUrl(m, limite) {
    const o = m || {};
    const max = limite || LIMITE_MAILTO;
    const params = t => ['subject=' + encodeURIComponent(o.subject || ''), 'body=' + encodeURIComponent(o.body || '')]
      .concat(t && (o.bcc || []).length ? ['bcc=' + (o.bcc || []).map(encodeURIComponent).join(',')] : []).join('&');
    const avec = `mailto:${encodeURIComponent(o.to || '')}?${params(true)}`;
    if (!(o.bcc || []).length || avec.length <= max) return { url: avec, bccInclus: (o.bcc || []).length > 0 };
    return { url: `mailto:${encodeURIComponent(o.to || '')}?${params(false)}`, bccInclus: false };
  }

  // Les mots d'un nom de fournisseur qui le désignent : ni sa forme (SARL), ni « facture », ni un nom de mois seul.
  const MOTS_VIDES = new Set(['sarl', 'suarl', 'ste', 'societe', 'ets', 'etablissements', 'tunisie', 'tunis', 'cie', 'les', 'des', 'and', 'facture', 'ticket', 'achat', 'img', 'jpg', 'jpeg', 'png', 'pdf', 'scan', 'photo',
    'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre', 'mois']);
  const motsDuNom = t => sansAccents(t).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^\d+$/.test(w) && !MOTS_VIDES.has(w));
  const nu = t => sansAccents(t).replace(/[^a-z0-9]/g, '');
  // (1.390.385, N17) Le même fournisseur, écrit de deux façons : « PNEUS EXPRESS SUARL » et « Pneus Express ». Un nom sans
  // aucun mot parlant (« 3M », une écriture sans tiers) n'est jamais celui d'un autre.
  function memeFournisseur(a, b) {
    const x = nu(a), y = nu(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const A = motsDuNom(a), B = motsDuNom(b), dans = (p, g) => p.every(w => g.includes(w));
    return !!A.length && !!B.length && (dans(A, B) || dans(B, A));
  }
  // Une facture face à un achat du livre. a = { four, numero, ttc, date } ; b = { tiers, piece, libelle, ttc, date }, les
  // montants en millimes. « sur » : le même fournisseur et le même numéro (la pièce, ou un mot ENTIER du libellé : « 55 »
  // n'est pas dans « PE-552 ») ; un nom seulement voisin demande aussi le même total. « ressemble » : même fournisseur, même
  // total, même jour (deux tickets de péage existent). Sinon rien.
  function memeAchat(a, b) {
    if (!a || !b || !memeFournisseur(a.four, b.tiers)) return '';
    const memeTotal = Number(a.ttc) > 0 && Number(a.ttc) === Number(b.ttc);
    // (1.390.391) La pièce entière suffit, même « 12 » : une facture n° 12 entrait deux fois, et la fiche cochait « n'est saisi
    // qu'une fois ». Dans un libellé, un numéro d'un ou deux chiffres ne compte qu'après « facture » ou « n° ».
    const n = nu(a.numero), mots = String(b.libelle || '').split(/[\s·]+/).map(nu);
    const numero = !!n && (nu(b.piece) === n || mots.some((m, i) => m === n && (n.length > 2 || /^(?:facture|fact|fac|n|no|num|numero)$/.test(mots[i - 1] || ''))));
    if (numero && (memeTotal || nu(a.four) === nu(b.tiers))) return 'sur';
    return numero || (memeTotal && !!a.date && String(a.date) === String(b.date)) ? 'ressemble' : '';
  }
  // (1.390.385, N4) Le prénom d'un interlocuteur : « Dr Olfa Mansar » se disait « Écrire à Dr… ». Un titre se saute tant qu'il
  // reste un nom derrière ; un titre et un seul nom (« Dr Mansar ») se disent ensemble : ce n'est pas un prénom.
  const TITRE = /^(?:dr|dre|docteur|pr|prof|professeur|m|mr|monsieur|mme|madame|mlle|mademoiselle|me|maitre)\.?$/;
  // (1.390.493, constat 127) Le nom d'un client relié est celui qu'il a tapé à son inscription : « BEN SALAH Ahmed », « Société Ennour »,
  // parfois son adresse. « Bonjour Ben, » ne se dit pas : un nom qui ne commence pas par un prénom se dit en entier, et les majuscules se posent.
  const PAS_UN_PRENOM = /^(?:ben|bin|ibn|bel|el|al|ould|oueld|haj|hadj|hajj|si|sidi|ste|societe|entreprise|ets|etablissements?|groupe|cabinet)\.?$/;
  const poserMajuscules = mot => (mot.length > 2 && /\p{L}/u.test(mot) && mot === mot.toUpperCase() ? mot.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, avant, l) => avant + l.toUpperCase()) : mot);
  function prenomDuContact(nom) {
    const entier = String(nom || '').split('·')[0].trim();
    if (entier.includes('@')) return '';
    const mots = entier.split(/\s+/).filter(Boolean).map(poserMajuscules);
    let i = 0;
    while (i < mots.length - 1 && TITRE.test(sansAccents(mots[i])) && !/^(?:et|and|&)$/i.test(mots[i + 1])) i++;
    if (i && i === mots.length - 1) return `${mots[i - 1]} ${mots[i]}`;
    return PAS_UN_PRENOM.test(sansAccents(mots[i])) ? mots.slice(i).join(' ') : mots[i] || '';
  }

  // ---------- la demande du mois (1.390.415 ; docs/messagerie.md, « La demande du mois ») ----------
  // Un message par client, avec seulement ce qui lui manque. Le serveur a lu ses livres (serveur/cabinet/manques.ts) ; ici, ce
  // que ça devient : des pièces nommées comme il les cherchera, cochées d'avance, sauf ce qu'on lui a déjà demandé et ce qu'il
  // a déjà envoyé. `o` : { mois ; livres : son mois manque-t-il (la règle des Relances) ; relance : le jour où on le lui a déjà
  // dit ; demandes : les siennes ; connue(libellé, montant) : une règle du cabinet sait déjà où va ce paiement ; laisses : ce
  // que le comptable a décoché en envoyant ce mois-là, clé → jour : ça ne se repropose pas chaque matin, mais se recoche }.
  const netDemande = s => sansAccents(s).replace(/\s+/g, ' ').trim();
  const dinarsDe = millimes => { const n = Math.abs(Math.trunc(Number(millimes) || 0)); return `${String(Math.floor(n / 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')},${String(n % 1000).padStart(3, '0')}`; };
  const jourDuMois = iso => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`;
  // Ce que la banque ou l'État prélève n'a pas de facture : le demander au client ferait chercher un papier qui n'existe pas.
  const SANS_FACTURE = /\b(?:frais|commissions?|agios?|interets?|tenue de compte|retraits?|dab|gab|salaires?|paies?|cnss|impots?|recette des finances|tva|timbres?|(?:echeances?|remboursements?) (?:de |du |d')?(?:credit|pret|emprunt|leasing))\b/;
  const PIECES_PAR_ENVOI = 10; // la limite du serveur pour un message (serveur/messagerie/routes.ts)
  function demandeDuMois(lu, o) {
    const mois = String(o.mois), nom = monthLabel(mois).split(' ')[0], deNom = de(nom), items = [];
    const ouvertes = (o.demandes || []).filter(x => x && !x.recueLe && (!x.demandeeLe || String(x.demandeeLe).slice(0, 7) >= mois)).map(x => ({ t: netDemande(x.texte), pour: x.pour }));
    const deja = test => { const x = ouvertes.find(y => test(y.t)); return x ? `déjà demandé${x.pour ? `, pour le ${jourDuMois(x.pour)}` : ''}` : ''; };
    const laisses = o.laisses || {};
    const poser = (cle, sorte, texte, dit) => { const pourquoi = dit || (laisses[cle] ? `laissé de côté le ${jourDuMois(laisses[cle])}` : ''); items.push({ cle, sorte, texte, coche: !pourquoi, pourquoi }); };
    // Ses ventes et ses achats : il les enregistre, il ne les envoie pas (1.334.0) ; c'est le message qui le lui dit.
    if (o.livres) poser('livres', 'livres', `Ses ventes et ses achats ${deNom}`, o.relance ? `déjà demandé ${o.relance}` : '');
    // Ses relevés. Autant de relevés reçus que de banques sans relevé : ils sont là, c'est au cabinet de les importer.
    const absents = lu.releves || [], recus = Number(lu.relevesRecus) || 0;
    const leMois = new RegExp(`\\b${sansAccents(nom)}\\b`);
    const releve = (cle, banque, compte) => {
      const b = netDemande(banque), autres = absents.map(r => netDemande(r.banque)).filter(x => x && x !== b);
      poser(cle, 'releve', `Le relevé ${banque || 'bancaire'} ${deNom}${compte ? ` (compte ${compte})` : ''}`,
        deja(t => t.includes('relev') && leMois.test(t) && ((b && t.includes(b)) || !autres.some(x => t.includes(x)))) || (recus ? `${pl(recus, 'relevé reçu', 'relevés reçus')}, à importer` : ''));
    };
    if (absents.length > recus) absents.forEach(r => releve(`r:${r.compte}`, r.banque, absents.some(x => x !== r && netDemande(x.banque) === netDemande(r.banque)) ? r.compte : ''));
    else if (!absents.length && !recus && !lu.banques && (lu.banqueSuivie || !lu.livre)) releve('releve', '', '');
    // Ses achats sans justificatif : nommés par leur numéro, sinon par leur montant et leur jour, ce à quoi l'application du
    // client reconnaît la dépense quand la photo arrive (elle s'y joint au lieu de se compter deux fois).
    const tousLesAchats = netDemande(`Les factures d'achat ${de(monthLabel(mois))} qui manquent`);
    for (const a of lu.achats || []) {
      const num = String(a.piece || '').trim(), qui = a.tiers ? ` ${String(a.tiers).slice(0, 60)}` : '', argent = dinarsDe(a.montant), jour = jourDuMois(a.le);
      poser(`a:${a.ecriture}`, 'achat', num ? `La facture${qui} n° ${num} (${argent} DT, du ${jour})` : `Le justificatif de la dépense${qui} de ${argent} DT du ${jour}`,
        deja(t => t === tousLesAchats || (num.length > 2 && t.includes(netDemande(num))) || (t.includes(netDemande(argent)) && t.includes(jour))));
    }
    // Les paiements du relevé que rien n'explique.
    for (const p of lu.paiements || []) {
      const lib = String(p.libelle || '').replace(/\s+/g, ' ').trim(), net = netDemande(lib), argent = dinarsDe(p.montant), jour = jourDuMois(p.le);
      if (SANS_FACTURE.test(net) || (o.connue && o.connue(p.libelle, -Number(p.montant) / 1000))) continue;
      const cheque = /\b(?:chq|cheque)/.test(net), n = cheque ? (/\d{3,}/.exec(lib) || /\d{3,}/.exec(String(p.reference || '')) || [''])[0] : '';
      poser(`p:${p.ligne}`, 'paiement', cheque ? `La facture payée par le chèque${n ? ` n° ${n}` : ''} de ${argent} DT du ${jour}` : `La facture du paiement de ${argent} DT du ${jour}${lib ? ` (${lib.slice(0, 80)})` : ''}`,
        deja(t => /\b(?:paiement|cheque)/.test(t) && t.includes(jour) && (!/\d,\d{3}/.test(t) || t.includes(netDemande(argent)))));
    }
    items.filter(x => x.sorte !== 'livres' && x.coche).slice(PIECES_PAR_ENVOI).forEach(x => { x.coche = false; x.pourquoi = `${PIECES_PAR_ENVOI} pièces au plus par envoi`; });
    return items;
  }
  // Le message que reçoit UN client : le mot commun, puis ce que ses pièces demandent. {client} devient son prénom ; sans
  // contact, « Bonjour {client}, » se dit « Bonjour, ». `o` : { prenom, mois, livres, pieces : combien }.
  function messageDuMois(mot, o) {
    const nom = monthLabel(o.mois).split(' ')[0], deNom = de(nom);
    const dit = String(mot || '').replace(o.prenom ? /\{client\}/g : /\s*\{client\}/g, () => o.prenom || '').replace(/\bde \{mois\}/g, () => deNom).replace(/\{mois\}/g, () => nom).trim();
    return [dit,
      o.livres ? `Vos ventes et vos achats ${deNom} ne sont pas encore dans SkanFact : enregistrez-les, je les vois dès qu'ils y sont, sans rien avoir à m'envoyer.` : '',
      o.pieces ? `Pour ${o.pieces > 1 ? 'chaque pièce demandée' : 'la pièce demandée'} ci-dessous, une photo ou un PDF suffit.` : '',
      'Merci.'].filter(Boolean).join(' ');
  }

  // 10.12.0 (U-07) — la palette connaît la comptabilité. « balance » rendait « Rien ne correspond. » :
  // elle ne cherchait que des clients, six pages et les panneaux des Réglages, alors que le comptable
  // passe ses journées dans les quatorze écrans d'un dossier. Chaque mot de la recherche désigne soit
  // un ÉCRAN (un mot de trois lettres au moins qui commence un mot de son libellé ou de ses
  // synonymes : « rappro » → Banque, « tva » → Déclaration), soit un CLIENT (tout le reste :
  // « béji balance »). Rend des couples { dossierId, dossierNom, ecran }, le dossier OUVERT d'abord,
  // puis les clients nommés — ou tout le portefeuille quand aucun client n'est nommé et qu'aucun
  // dossier n'est ouvert. Pure : l'écran ne fait qu'afficher et naviguer.
  //   ecrans   : { cle: { label, mots } } — la table de l'écran, jamais recopiée ici
  //   dossiers : [{ id, name, matricule, archived }]
  function paletteCompta(q, ecrans, dossiers, courantId, max) {
    const plafond = max || 8;
    const mots = sansAccents(q).split(/\s+/).filter(Boolean);
    if (!mots.length) return [];
    const cles = Object.keys(ecrans || {});
    const jetons = c => sansAccents(`${ecrans[c].label} ${ecrans[c].mots || ''}`).split(/[\s'’-]+/).filter(Boolean);
    const designe = (m, c) => m.length >= 3 && jetons(c).some(t => t.startsWith(m));
    const motsEcran = mots.filter(m => cles.some(c => designe(m, c)));
    if (!motsEcran.length) return [];
    const vues = cles.filter(c => motsEcran.every(m => designe(m, c)));
    if (!vues.length) return [];
    const motsClient = mots.filter(m => !motsEcran.includes(m));
    const actifs = (dossiers || []).filter(d => d && d.id && !d.archived);
    const nomme = d => motsClient.every(m => sansAccents(`${d.name || ''} ${d.matricule || ''}`).includes(m));
    const courant = actifs.find(d => d.id === courantId);
    let clients = motsClient.length ? actifs.filter(nomme) : (courant ? [courant] : actifs);
    // Le dossier ouvert passe devant : c'est de lui qu'on parle quand on tape « balance » sur sa fiche.
    clients = clients.slice().sort((a, b) => (b.id === courantId) - (a.id === courantId)
      || parNom(a.name, b.name));
    const out = [];
    for (const d of clients) {
      for (const c of vues) {
        if (out.length >= plafond) return out;
        out.push({ dossierId: d.id, dossierNom: d.name || '', ecran: c, courant: d.id === courantId });
      }
    }
    return out;
  }

  return {
    nbFr,
    parNom,
    mailtoUrl, MONTHS_FR, DEFAULT_SAISIE, TVA_PERIODS, REGIMES, RELANCE_WAYS, GESTES_DE_SAISIE, toucheEnDouble,
    sansAccents, paletteCompta, motsDuNom, memeFournisseur, memeAchat, prenomDuContact,
    guidesDuDossier, dateTapee, demandeDuMois, messageDuMois, PIECES_PAR_ENVOI,
    monthLabel, moisTape, moisAffiche, monthListLabel, missingLabel, addMonth, monthsBetween, moisDeTravail, moisADeclarer, today, de, libelleLot,
    cleEcheance, echeanceDeposee,
    FORMATS_COPIE, montantPortail, PORTAILS, dateLimiteDeclaration,
    migrate, migrateDossier, demoDossiers, newDossier, parseDossierLines, parseSalariesLines, parseBiensLines, emailDouteux, noteRelance, portfolio, relanceDue, relanceRows, toCsvLine, csvMontant, csvDate, mergeEcritures, ecrituresPlan, packsAvecOuvertures,
    deadlineSettings, echeances, enRetard, dayOf,
    TVA_PERIODES, regimes, regimeDe, choixRegimes, regimeEnPhrase, periodeTva, personnePhysique, jourTva,
    dossierMonths, debutDeMission, dossierRow, dossierList, cabinetTodo, premiersPas, relanceMail,
    moisManquants,
    // Le cabinet à plusieurs (9.9.0)
    ROLES_COLLAB, LIBELLE_ROLE, DETAIL_ROLE,
    collaborateurs, peut, productionDuDossier, production
  };
}));
