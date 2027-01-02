// Le moteur comptable, partagé par les DEUX applications (9.1.0, SPEC-FUNC-100).
//
// Pourquoi ce fichier existe. Depuis la 8.8.0, tout ce qui fait une comptabilité — grand livre,
// balance, livre-journal, centralisateur, lettrage — vit dans `core.js`, et `core.js` travaille sur
// `data` : les factures, les achats, les bulletins d'une entreprise. L'application du cabinet, elle,
// n'a pas de `data`. Elle a des LIGNES D'ÉCRITURE, lues dans les paquets que ses clients lui
// envoient. Les mêmes tableaux, à partir d'une matière différente.
//
// La règle qui décide du découpage, et qui ne doit pas bouger : **une fonction qui prend `data`
// reste dans core.js ; une fonction qui prend des LIGNES vit ici.** C'est ce qui rend ce module
// utile aux deux côtés — et c'est ce qui permet au test de parité d'exister : la balance que le
// cabinet calcule sur les lignes reçues doit être identique, au millime, à celle que l'entreprise
// calcule sur ses pièces. Deux chemins, un seul résultat ; sans ça, le comptable et son client
// n'auraient aucun moyen de savoir lequel des deux a raison.
//
// Ce fichier ne dépend de RIEN — pas même de core.js. C'est délibéré : il se charge AVANT lui dans
// les deux `index.html`, et un module qui appellerait core.js ne pourrait plus servir au cabinet,
// qui ne le charge pas. `round3` y est donc redéfini à l'identique plutôt qu'importé ; un test
// compare les deux corps caractère par caractère, parce que deux arrondis qui divergent d'un
// millime, c'est une balance qui ne tombe plus juste et personne qui sait pourquoi.
//
// Fonctionne dans le navigateur (window.SkanCompta) et dans Node (module.exports) pour les tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SkanCompta = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // Le dinar tunisien compte trois décimales : un arrondi à deux centimes fabriquerait un écart de
  // balance sur la première facture venue. Corps IDENTIQUE à celui de core.js — un test l'exige.
  // Un comparateur construit une fois (10.14.0) : voir core.js.
  const TRI_NUMERIQUE = new Intl.Collator(undefined, { numeric: true });
  function round3(n) { const x = Number(n) || 0, r = Math.round(Math.abs(x) * 1000 * (1 + 4 * Number.EPSILON)) / 1000; return x < 0 && r ? -r : r; }

  // 10.10.0 (C-04) — un montant ou une date qui sort du moteur DANS UNE PHRASE s'écrit comme
  // l'écran les écrit : « 120,000 » et « 01/01/2027 », jamais « 120.000 » ni « 2027-01-01 ». Onze
  // phrases le faisaient à la machine, à une ligne d'un chiffre écrit en français : un comptable
  // tunisien lit « 100.000 » comme cent mille — un facteur mille, sur un refus d'écriture. Les
  // milliers sont séparés par une espace fine INSÉCABLE : un montant ne se coupe pas en fin de ligne.
  function fmtMontant(n, devise) {
    const v = round3(n);
    const corps = Math.abs(v).toFixed(3).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
    // La devise tient au nombre par une espace INSÉCABLE (10.14.1), comme `money()` : « 1 500,000 »
    // en fin de ligne et « DT » au début de la suivante se lisaient comme deux choses.
    return (v < 0 ? '−' : '') + corps + (devise ? '\u00a0' + devise : '');
  }
  function fmtJour(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
  }
  // Un INSTANT — l'horodatage d'un geste (`le`, `closLe`, `revuLe`, `at`…) — se lit comme le JOUR
  // LOCAL de celui qui l'a fait, jamais comme le jour UTC (règle 5.2.3). Seize endroits des deux
  // applications faisaient `new Date(t).toISOString().slice(0, 10)` : à Tunis entre minuit et une
  // heure, c'est la veille — et le 1er du mois, le mois d'avant. L'un d'eux DATAIT une écriture : la
  // contre-passation d'un geste fait le 1er juin à 0 h 30 tombait le 31 mai, dans un mois peut-être
  // déjà déclaré (règle 6.0.0). « Aujourd'hui » s'écrit donc `jourDeLInstant(Date.now())`.
  function jourDeLInstant(t) {
    if (t === '' || t == null) return '';
    // (1.323.1) Un jour de calendrier est déjà un jour : « 2026-11-08 » lu comme minuit UTC tomberait la veille à l'ouest.
    if (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    const d = new Date(t);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  // 10.12.0 (U-28) — un mois dans une phrase se dit « juillet 2026 », jamais « 2026-07 » : c'est la
  // même règle que fmtJour (C-04), sur la dernière forme machine qui sortait encore du moteur.
  const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function fmtMois(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
    return m && MOIS_FR[Number(m[2]) - 1] ? `${MOIS_FR[Number(m[2]) - 1]} ${m[1]}` : String(ym || '');
  }
  // « de » devant un mois s'élide (10.12.0) : « Déclaration de août 2026 » était le libellé d'une
  // ÉCRITURE du livre, relue dans le journal et le grand livre. Avril, août et octobre commencent
  // par une voyelle ; le jumeau de `de()` du Cabinet (Cabinet 1.0.0), pour un moteur qui ne le charge pas.
  const deMois = label => (/^[aeiouéèê]/i.test(String(label || '')) ? 'd\'' : 'de ') + String(label || '');
  // « de » et « que » devant un NOM (client, fournisseur, salarié, enseigne) : une seule règle, pour l'entreprise, le Cabinet, leurs messages et
  // l'espace du client. Une voyelle élide (« d'Olfa », « qu'Amine ») ; un y, seulement devant une consonne (« d'Yves », mais « de Yasmine ») ; « ou »
  // devant une voyelle se dit « w » (« de Ouafa ») ; un h, seulement dans les mots français où il est muet, ceux des enseignes (« d'Hôtel Marhaba »,
  // « d'Huilerie Zouari »), jamais dans un prénom (« de Hatem »). Un fichier se cite tel quel (« la même que IMG_8850.jpg »), une référence aussi (« ce qui manque de YT-91 »). Jumelle de `ELISION` (textes/textes.ts) : un essai compare les deux.
  const ELISION = /^(?!.*\.(?:jpe?g|png|gif|webp|heic|pdf|xlsx?|xlsm|ods|csv|txt|xml|zip|docx?)$)(?![a-z]{1,5}[-_]?\d)(?:[aeiàâäéèêëîïôöùûüœæ]|o(?!u(?!est\b|at)[aeiouéèêy])|u|y(?![aeiouàâéèêëîïôöùûü])|h(?:abil|abit|armon|ebdo|éberg|élic|élec|erb|érit|ésit|eur|exa|ist|iver|omm|omo|onn|onor|[oô]pit|orair|orizon|orlog|orti|osp|[oô]te|uil|u[iî]tr|uman|umeur|umid|ydr|yg|yp))/i;
  const elide = nom => ELISION.test(String(nom == null ? '' : nom).trim().normalize('NFC'));
  const deDevant = nom => (elide(nom) ? 'd\'' : 'de '); // le mot seul, quand une balise le sépare du nom (« d'<b>Olfa</b> »)
  const deNom = nom => deDevant(nom) + (nom == null ? '' : nom);
  const queNom = nom => (elide(nom) ? 'qu\'' : 'que ') + (nom == null ? '' : nom);
  // (1.390.395, Y48) Le nom d'un fichier que le navigateur enregistre. Un Chrome dont la machine n'est pas en UTF-8 remplaçait
  // tout nom accentué par « download » : « FAC-2029-028_Pâtisserie_Nesrine.pdf » perdait son numéro et son « .pdf ». Le nom
  // s'écrit sans accent, avec les seules lettres que toute machine accepte ; le numéro et l'extension restent toujours.
  function nomDeFichier(nom) {
    const s = String(nom == null ? '' : nom).replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/æ/g, 'ae').replace(/Æ/g, 'AE').replace(/ß/g, 'ss').replace(/[–—]/g, '-').replace(/’/g, '\'')
      .normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/[\\/:*?"<>|]/g, '_');
    const point = s.lastIndexOf('.'), ext = point < 0 ? '' : s.slice(point);
    return ((point < 0 ? s : s.slice(0, point)).replace(/[\s_-]+$/, '') || 'document') + ext;
  }

  // (1.324.0) Ce qu'une pièce dit de l'écart entre deux sociétés d'un même groupe (serveur/groupe.ts, `entreSocietes`) :
  // une facture de l'une absente des achats de l'autre, un achat noté chez l'une sans facture de ce numéro chez l'autre,
  // ou la même pièce à deux montants. La même phrase dans la page Groupe de l'entreprise et dans l'onglet Inventaire du
  // Cabinet : deux écrans qui montrent la même chose disent la même chose. `nom` donne le nom d'une société, `argent` un
  // montant écrit.
  function phraseEntreSocietes(p, nom, argent) {
    const avoir = p.type === 'avoir';
    const v = nom(p.vendeur), a = nom(p.acheteur), date = fmtJour(p.date);
    if (p.manque === 'achats') return `${avoir ? 'L\'avoir' : 'La facture'} ${p.numero} du ${date} (${argent(p.chezVendeur)}) ${deNom(v)} n'est pas dans les achats de ${a}.`;
    if (p.manque === 'ventes') return `${a} a noté ${avoir ? 'l\'avoir' : 'l\'achat'} « ${p.numero || 'sans numéro'} » du ${date} (${argent(p.chezAcheteur)}) venant ${deNom(v)}, qui n'a ${avoir ? 'émis aucun avoir' : 'émis aucune facture'} de ce numéro.`;
    return `${avoir ? 'L\'avoir' : 'La facture'} ${p.numero} : ${argent(p.chezVendeur)} chez ${v}, ${argent(p.chezAcheteur)} dans les achats de ${a}.`;
  }

  // La clé d'une pièce comptable. Trois champs, toujours les mêmes, partout : c'est ce qui fait
  // qu'une pièce est UNE pièce, et que ses lignes s'équilibrent entre elles.
  const cleDePiece = e => `${e.journal || ''}|${e.piece || ''}|${e.date || ''}`;

  // ---------------------------------------------------------------- l'injection de formule CSV
  //
  // Un tableur ne lit pas un CSV comme un fichier de données : une cellule qui commence par `=`,
  // `+`, `-` ou `@` est une FORMULE, qu'il exécute à l'ouverture. Un libellé de facture ou un nom
  // de client passe dans nos exports tel quel — et nos exports, on les envoie au comptable. Écrire
  // `=HYPERLINK("http://…"&A1)` dans le libellé d'une ligne suffisait à faire partir le contenu de
  // sa balance vers une adresse choisie par celui qui a tapé le libellé, sans que rien ne plante et
  // sans qu'il voie autre chose qu'une cellule un peu bizarre. La parade est celle de tout le
  // monde : une apostrophe devant, que le tableur mange et qui force le texte.
  //
  // La tabulation et le retour chariot y sont aussi : certains tableurs les avalent et découvrent
  // le `=` derrière.
  //
  // Elle est volontairement STRICTE, et ne fait aucune exception pour ce qui ressemble à un
  // nombre : c'est à l'appelant de ne pas lui donner ses montants. Dans `core.toCsv`, les colonnes
  // `money` et `date` sortent par leur propre branche et ne la voient jamais — un `-12,500` reste
  // donc un montant. Et un numéro de téléphone `+216 71 123 456`, lui, DOIT être préfixé : c'est
  // du texte, et un tableur qui l'évalue le remplace par `#NOM?`. Une exception « ça ressemble à
  // un nombre » l'aurait perdu, parce qu'aucune règle ne distingue un téléphone d'un montant.
  //
  // Corps IDENTIQUE à celui recopié dans `src/cabinet/cabcore.js` (qui ne charge pas ce module) —
  // un test l'exige, comme pour `round3`.
  function csvDangereux(cellule) {
    return /^[=+\-@\t\r]/.test(cellule);
  }

  const txt = v => String(v == null ? '' : v).trim();
  const num = v => Number(v) || 0;
  // Le pluriel, ici aussi. « 1 pièce(s) » est littéralement l'exemple de la règle fondatrice du
  // Cabinet (« un logiciel qui écrit « 1 dossier(s) » paraît bâclé ») — et ce module, créé en
  // 9.1.0, n'avait jamais été couvert par le garde-fou de la 7.30.0. Même corps que `plFr` de
  // core.js, et un test compare les deux.
  const plFr = (n, un, plur) => `${Math.abs(n) >= 1000 ? Number(n).toLocaleString('fr-FR') : n} ${Math.abs(n) > 1 ? (plur || un + 's') : un}`;

  // ---------------------------------------------------------------- la validité d'une écriture
  //
  // Sept motifs, dans l'ordre où ils se remarquent. Le premier est celui qu'on montre : empiler
  // sept phrases devant quelqu'un qui a fait UNE faute, c'est lui demander de les trier lui-même.
  // La liste entière reste disponible dans `motifs` pour l'écran qui veut tout dire.
  //
  // Ce que cette fonction NE fait pas : juger si un compte existe dans le plan. `plan` n'est là que
  // pour le dire quand on le lui donne — un plan de comptes est propre à chaque cabinet (6.3.0),
  // et refuser une écriture parce qu'un numéro n'est pas dans NOTRE liste serait imposer la nôtre.
  function ecritureValide(ecriture, plan, opts) {
    const motifs = [];
    const avertissements = [];
    const e = ecriture || {};
    const lignes = (Array.isArray(e.lignes) ? e.lignes : [])
      .filter(l => l && (txt(l.compte) || num(l.debit) || num(l.credit)));

    if (!/^\d{4}-\d{2}-\d{2}$/.test(txt(e.date))) motifs.push('La date manque.');
    if (!txt(e.journal)) motifs.push('Le journal manque : c\'est lui qui range l\'écriture (ventes, achats, banque, OD).');
    if (lignes.length < 2) motifs.push('Une écriture a au moins deux lignes : un compte au débit, un compte au crédit.');

    lignes.forEach((l, i) => {
      const compte = txt(l.compte);
      const d = num(l.debit), c = num(l.credit);
      if (!compte) motifs.push(`Ligne ${i + 1} : le compte manque.`);
      else if (!/^\d{1,12}$/.test(compte)) motifs.push(`Ligne ${i + 1} : le compte doit être un numéro.`);
      else if (plan && plan.length && !plan.some(p => compte === String(p) || compte.startsWith(String(p)))) {
        // 10.14.0 — un compte hors plan se SIGNALE, il ne fait jamais refuser (6.3.0 : chaque cabinet a
        // son plan). Rangé parmi les motifs, il éteignait les DEUX boutons de la grille — brouillard
        // compris — alors que rien d'autre ne fait entrer un compte dans le plan d'un dossier : dès la
        // première pièce, le comptable ne pouvait plus en saisir un seul nouveau. La phrase dit ce qui
        // se passera : le compte entre au plan à l'enregistrement, sous le nom que lui donnera
        // `assurerCompte` — ou, si même le plan de référence ne le connaît pas, qu'il faut le relire.
        const ref = libelleDuPlan(compte);
        avertissements.push(ref
          ? `Ligne ${i + 1} : ${compte} n'est pas encore dans le plan de ce dossier — il y entrera à l'enregistrement, sous le nom « ${ref} ».`
          : `Ligne ${i + 1} : ${compte} n'est ni dans le plan de ce dossier ni dans le plan de référence — à vérifier, c'est peut-être une faute de frappe.`);
      }
      if (d < 0 || c < 0) motifs.push(`Ligne ${i + 1} : un montant négatif change de colonne, il ne garde pas son signe.`);
      if (d && c) motifs.push(`Ligne ${i + 1} : une ligne va au débit OU au crédit, pas les deux.`);
      if (!d && !c) motifs.push(`Ligne ${i + 1} : aucun montant.`);
    });

    const debit = round3(lignes.reduce((s, l) => s + num(l.debit), 0));
    const credit = round3(lignes.reduce((s, l) => s + num(l.credit), 0));
    if (lignes.length >= 2 && round3(debit - credit) !== 0) {
      motifs.push(`Débit ${fmtMontant(debit)} ≠ crédit ${fmtMontant(credit)} : l'écriture ne tombe pas juste.`);
    }

    // Ce que la VALIDATION exige en plus (T-51). Le brouillard, lui, accepte tout : c'est sa raison
    // d'être, on y laisse une pièce à moitié tapée et on y revient. Une validée, non — elle est
    // définitive et numérotée, et dans deux ans c'est le LIBELLÉ qui dira ce qu'elle enregistre.
    // Il peut vivre sur la pièce OU sur chaque ligne : `lignesDuLivre` affiche `l.libelle ||
    // e.libelle`, donc ce qu'on refuse est une ligne que RIEN ne nomme, jamais une forme.
    // La RÉFÉRENCE de pièce, elle, n'est pas exigée : savoir si un cabinet l'impose est une règle
    // d'organisation que personne n'a confirmée (règle 9.1.1). La fenêtre de validation écrit
    // « (sans référence) » pour qu'on le voie, et laisse passer.
    if (opts && opts.valider && !txt(e.libelle) && lignes.some(l => !txt(l.libelle))) {
      motifs.push('Le libellé manque : une écriture validée ne se modifie plus, et rien ne dirait ce qu\'elle enregistre. Écris-le sur la pièce, ou sur chaque ligne.');
    }
    return { ok: !motifs.length, motif: motifs[0] || '', motifs, avertissements, debit, credit, lignes };
  }

  // ---------------------------------------------------------------- lire `journaux/ecritures.csv`
  //
  // Les colonnes s'associent par NOM, jamais par position (règle apprise en 6.8.0) : un client sous
  // une version plus ancienne de SkanFact n'a pas les mêmes colonnes ni le même ordre, et aligner à
  // l'aveugle met des montants dans « Tiers » sans que rien ne plante.
  //
  // Le lecteur est un vrai lecteur de CSV : un libellé de facture contient un point-virgule un jour
  // sur dix, et c'est ce jour-là que le fichier d'un cabinet part de travers.
  const ENTETES = {
    'n°': 'numero', 'n0': 'numero', 'no': 'numero', 'numero': 'numero', 'numéro': 'numero',
    'date': 'date',
    'journal': 'journal', 'jnl': 'journal', 'code journal': 'journal',
    'pièce': 'piece', 'piece': 'piece', 'n° pièce': 'piece', 'reference': 'piece', 'référence': 'piece',
    'compte': 'account', 'n° compte': 'account', 'compte général': 'account',
    'tiers': 'tiers', 'auxiliaire': 'tiers', 'compte tiers': 'tiers',
    'libellé': 'label', 'libelle': 'label', 'intitulé': 'label', 'intitule': 'label',
    'débit': 'debit', 'debit': 'debit',
    'crédit': 'credit', 'credit': 'credit',
    'lettrage': 'lettre', 'lettre': 'lettre',
    'devise': 'currency', 'monnaie': 'currency',
    // (1.390.277, l'essai du comptable qui garde Sage, n° 5) Les titres d'un export d'écritures de Sage et de ses voisins :
    // le compte, le tiers, le libellé et la date sous leurs noms longs, et un MONTANT unique que son SENS (D ou C) range.
    'n° compte général': 'account', 'numéro de compte': 'account', 'numero de compte': 'account', 'n° de compte': 'account', 'compte general': 'account',
    'n° compte tiers': 'tiers', 'compte auxiliaire': 'tiers', 'n° tiers': 'tiers', 'code tiers': 'tiers',
    'libellé écriture': 'label', 'libelle ecriture': 'label', 'libellé de l\'écriture': 'label',
    'date pièce': 'date', 'date piece': 'date', 'date écriture': 'date', 'date ecriture': 'date', 'date (jjmmaa)': 'date',
    'montant': 'montant', 'montant tnd': 'montant', 'montant dt': 'montant', 'montant (dt)': 'montant',
    'sens': 'sens', 'd/c': 'sens', 'débit/crédit': 'sens', 'debit/credit': 'sens',
    // (1.390.385, N14) « Montant débit » et « Montant crédit », les titres du journal de Sage : l'import le refusait.
    'montant débit': 'debit', 'montant crédit': 'credit', 'débits': 'debit', 'crédits': 'credit',
    'débit tnd': 'debit', 'crédit tnd': 'credit', 'débit dt': 'debit', 'crédit dt': 'credit', 'débit (dt)': 'debit', 'crédit (dt)': 'credit'
  };
  // Ce qui peut se lire aussi sans ses accents ni sa ponctuation (« Montant debit », « N°pièce ») : jamais le numéro
  // d'écriture — « N. », le rang de la ligne dans un tableur, couperait chaque pièce en autant de pièces que de lignes.
  const ENTETES_SOUPLES = ['account', 'tiers', 'label', 'date', 'piece', 'debit', 'credit', 'montant', 'sens'];

  // Un montant tel qu'un tableur l'écrit. Trois écritures possibles pour le même nombre, et la
  // seule façon de ne pas se tromper est de regarder QUEL séparateur vient en dernier : dans
  // « 1.234,567 » c'est la virgule qui décide, dans « 1,234.567 » c'est le point.
  function nombreDepuisCsv(v) {
    // 10.14.1 — le moins que l'écran AFFICHE (U+2212, « −1 500,000 ») est un moins : copié depuis
    // une colonne et collé dans un solde de relevé, il était jeté avec les lettres, et le solde
    // perdait son signe sans un mot (le refus accusait ensuite des lignes manquantes).
    let s = String(v == null ? '' : v).replace(/\u2212/g, '-').replace(/\s| | /g, '').replace(/[^\d.,+-]/g, '');
    if (!s) return 0;
    const dVirgule = s.lastIndexOf(','), dPoint = s.lastIndexOf('.');
    if (dVirgule >= 0 && dPoint >= 0) {
      s = dVirgule > dPoint ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (dVirgule >= 0) {
      // Une seule virgule : décimale (« 1234,567 »). Plusieurs : séparateur de milliers.
      s = s.split(',').length === 2 ? s.replace(',', '.') : s.replace(/,/g, '');
    } else if (s.split('.').length > 2) {
      // Plusieurs points et aucune virgule : « 1.250.000 », des milliers. Un seul point reste une
      // décimale (« 250.500 »). Sans cette ligne, `Number` rendait NaN et le montant valait ZÉRO,
      // en silence — la grille de saisie affichait « 1.250.000 » sur une ligne « sans montant ».
      s = s.replace(/\./g, '');
    }
    const n = Number(s);
    return isFinite(n) ? n : 0;
  }

  // Une date telle qu'un CSV la porte. `toCsv` écrit `JJ/MM/AAAA` (c'est ce qu'un tableur français
  // attend), et la RELIRE telle quelle donnait des mois « 01/01/2 » : le centralisateur groupait
  // par les six premiers caractères, le grand livre triait des chaînes qui ne se comparent pas, et
  // rien ne plantait. Un aller-retour qui ne revient pas est le pire des deux mondes — on ramène
  // donc toujours au jour de calendrier `AAAA-MM-JJ`.
  //
  // Aucun objet Date ici : une date de l'app est un JOUR, pas un instant (règle 5.2.3). Trois
  // découpages de chaîne, et la machine de test à Tunis comme à Londres rend la même chose.
  // Un jour du calendrier : le 32/13 et le 30 février n'en sont pas.
  function jourQuiExiste(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }
  function dateDepuisCsv(v) {
    const s = txt(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);           // 10/03/2026
    if (m) return `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    m = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);                  // 2026/03/10
    if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    // (1.390.277, essai B n° 5) Les dates collées des logiciels comptables : AAAAMMJJ (le FEC) quand le jour existe ainsi,
    // sinon JJMMAAAA ; et JJMMAA (Sage), siècle 2000. Un jour qui n'existe pas reste tel quel : l'écran le montrera.
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m && /^(19|20)/.test(m[1]) && jourQuiExiste(`${m[1]}-${m[2]}-${m[3]}`)) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{2})(\d{2})(\d{4})$/) || s.match(/^(\d{2})(\d{2})(\d{2})$/);
    if (m) { const iso = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2]}-${m[1]}`; if (jourQuiExiste(iso)) return iso; }
    return s;   // ce qu'on ne sait pas lire reste tel quel : l'écran le montrera, on ne l'invente pas
  }

  // Le découpage d'un texte de tableur, le seul pour les deux applications (1.390.450 : le Cabinet avait le sien, et « TUYAU 1/2" » dans
  // un libellé y avalait les lignes suivantes jusqu'au guillemet d'après). Un guillemet n'OUVRE une case protégée qu'en tête de case (c'est
  // ce qu'écrivent Excel et les CSV) : « Écran 24" » au milieu d'une désignation est un caractère. Dans une vraie case protégée, un
  // guillemet est DOUBLÉ ; un guillemet seul que ne suit ni un séparateur ni une fin de ligne (« "Premium" pack ») dit que ce n'en était
  // pas une : la case redevient du texte ordinaire, tel quel, sans aller chercher sa fermeture trois lignes plus bas. Une case qui ne se
  // referme jamais, pareil. Chaque rangée porte son numéro dans le tableur (`no`, 1 = l'entête), les vides comprises : une case écrite sur
  // plusieurs lignes n'en fait qu'une. Le BOM que les tableurs posent en tête est retiré : sans ça, la PREMIÈRE colonne ne s'associe
  // jamais, et c'est justement « N° » ou « Date ». « ="00123" » est la façon qu'ont des banques et des catalogues d'empêcher Excel de
  // manger les zéros d'un numéro : la case est ce que les guillemets entourent.
  function rangeesBrutes(texte, sep) {
    const s = String(texte == null ? '' : texte).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), n = s.length, rows = [];
    let ligne = [], i = 0;
    const blancs = j => { while (j < n && s[j] !== sep && (s[j] === ' ' || s[j] === '\t')) j++; return j; };
    const brut = () => { let j = i; while (j < n && s[j] !== '\n' && s[j] !== sep) j++; const c = s.slice(i, j); i = j; return c; };
    const finir = () => { ligne.no = rows.length + 1; rows.push(ligne); ligne = []; };
    while (i <= n) {
      let champ;
      const d = blancs(i);
      if (s[d] === '"') {
        let j = d + 1, buf = '', ferme = -1;
        while (j < n) {
          if (s[j] === '"') {
            if (s[j + 1] === '"') { buf += '"'; j += 2; continue; }
            const k = blancs(j + 1);
            if (k >= n || s[k] === '\n' || s[k] === sep) ferme = k;
            break;
          }
          buf += s[j]; j++;
        }
        if (ferme >= 0) { champ = buf; i = ferme; } else champ = brut();
      } else champ = brut();
      ligne.push(champ.includes('="') ? champ.replace(/^\s*="([^"]*)"\s*$/, '$1') : champ);
      if (i >= n) { finir(); break; }
      if (s[i] === sep) { i++; if (i === n) { ligne.push(''); finir(); break; } continue; }
      finir(); i++;
      if (i === n) break;
    }
    return rows;
  }
  // Les rangées écrites, chaque case d'un trait : un libellé tient sur une ligne (« VIREMENT », « SOTUVER » : « VIREMENT SOTUVER »).
  function lignesCsv(texte, sep) {
    const rows = rangeesBrutes(texte, sep).filter(r => r.length > 1 || txt(r[0]) !== '');
    rows.forEach(r => r.forEach((c, i) => { if (c.includes('\n')) r[i] = c.replace(/\s*\n\s*/g, ' '); }));
    return rows;
  }

  // 10.14.1 (IMP-01) — le séparateur se DÉDUIT des premières lignes, pas de la première seule. Un
  // export de banque ou de logiciel commence souvent par un titre (« Relevé de compte courant »,
  // « Journal général au 31/12 ») qui ne porte aucun séparateur : la première ligne seule faisait
  // choisir au hasard. On retient le séparateur qui découpe le plus la ligne qui en porte le plus.
  function separateurCsv(brut) {
    const lignes = String(brut || '').split(/\r?\n/).slice(0, 20);
    let meilleur = ';', max = 0;
    [';', '\t', ','].forEach(c => {
      const n = lignes.reduce((m, l) => Math.max(m, l.split(c).length - 1), 0);
      if (n > max) { max = n; meilleur = c; }
    });
    return meilleur;
  }
  // Les rangées d'un texte de tableur, séparateur déduit. C'est la porte des imports du Cabinet
  // (plan, balance, relevé) : `cabcore.parseCsv` ne connaît que le point-virgule, et un relevé en
  // virgules ou en tabulations y devenait une seule colonne.
  function rangeesDeTexte(texte) {
    const brut = String(texte || '').replace(/^﻿/, '');
    return lignesCsv(brut, separateurCsv(brut));
  }
  // 10.14.1 (IMP-01) — la ligne de TITRES n'est pas toujours la première. Une banque écrit son nom,
  // le titulaire, le numéro de compte et la période au-dessus de son tableau ; un logiciel écrit le
  // nom du dossier. Prendre la première ligne pour les titres faisait proposer « BANQUE
  // INTERNATIONALE… », « Colonne 2 », « Colonne 3 » à associer — à un comptable qui avait choisi le
  // fichier tel que sa banque le donne, c'est-à-dire exactement ce que l'écran lui demandait.
  // On cherche parmi les trente premières rangées la première qui NOMME les colonnes attendues.
  function ligneDEntete(rows, estEntete) {
    const n = Math.min((rows || []).length, 30);
    for (let i = 0; i < n; i++) if (estEntete(rows[i] || [])) return i;
    return 0;
  }

  function entreesDepuisCsv(texte) {
    const brut = String(texte || '').replace(/^﻿/, '');
    // Le séparateur se DÉDUIT : celui qu'on voit le plus. Un fichier exporté d'un tableur
    // anglophone arrive en tabulations, et le refuser n'apprendrait rien à personne.
    const sep = separateurCsv(brut);
    const rows = lignesCsv(brut, sep);
    const out = [];
    out.ignorees = 0; out.colonnes = {}; out.sep = sep;
    if (!rows.length) { out.entete = false; return out; }

    const mapDe = ligne => {
      const m = {};
      ligne.map(c => txt(c).toLowerCase()).forEach((nom, i) => { if (ENTETES[nom] && m[ENTETES[nom]] == null) m[ENTETES[nom]] = i; });
      const nus = Object.keys(ENTETES).map(k => [normEntete(k), ENTETES[k]]).filter(([k, champ]) => k.length > 2 && ENTETES_SOUPLES.includes(champ));
      ligne.forEach((t, i) => {
        if (Object.values(m).includes(i)) return;
        const champ = (nus.find(([k]) => k === normEntete(t)) || [])[1];
        if (champ && m[champ] == null) m[champ] = i;
      });
      return m;
    };
    const h = ligneDEntete(rows, l => mapDe(l).account != null);
    const map = mapDe(rows[h]);
    out.colonnes = map;
    // Sans colonne « Compte », ce n'est pas un fichier d'écritures. On le dit au lieu de rendre
    // deux cents lignes vides : un import qui réussit sur rien est pire qu'un import qui refuse.
    out.entete = map.account != null;
    if (!out.entete) return out;

    // 10.14.1 — le NUMÉRO de ligne du fichier voyage avec chaque ligne, et ceux qui sont ignorés sont
    // retenus : un import d'écritures qui dit « 3 lignes ignorées » sans dire lesquelles fait relire
    // tout le tableur. Une ligne de tableur se compte à partir de 1, entête compris — c'est le numéro
    // que le comptable voit à gauche de sa feuille.
    out.ignoreesLignes = [];
    // (1.390.277, essai B n° 5) Un montant et son sens (Sage : « Montant » et « Sens » D ou C) quand le fichier n'a ni
    // débit ni crédit : le sens range le montant ; sans colonne de sens, un montant négatif est au crédit. Un sens qu'on
    // ne sait pas lire n'est jamais deviné : la ligne arrive sans montant, et la pièce qui ne tombe pas juste le dit.
    const parSens = map.debit == null && map.credit == null && map.montant != null;
    const montantsDeLigne = c => {
      if (!parSens) return { debit: round3(map.debit == null ? 0 : nombreDepuisCsv(c[map.debit])), credit: round3(map.credit == null ? 0 : nombreDepuisCsv(c[map.credit])) };
      const v = round3(nombreDepuisCsv(c[map.montant]));
      const sens = map.sens == null ? (v < 0 ? 'c' : 'd') : txt(c[map.sens]).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const d = /^(d|db|deb|debit|\+|1)$/.test(sens), k = /^(c|cr|cred|credit|-|2)$/.test(sens);
      return { debit: d ? Math.abs(v) : 0, credit: k ? Math.abs(v) : 0, ...(d || k || !v ? {} : { sensIllisible: txt(c[map.sens]) || '(vide)' }) };
    };
    for (let r = h + 1; r < rows.length; r++) {
      const c = rows[r];
      const at = k => (map[k] == null ? '' : txt(c[map[k]]));
      const account = at('account');
      if (!account) {
        out.ignorees++;
        // Une rangée entièrement vide (« ;;;; » qu'un tableur laisse en bas) se compte mais ne se
        // NOMME pas : la citer ferait chercher une faute qui n'existe pas.
        if (c.some(x => txt(x))) out.ignoreesLignes.push(c.no || r + 1);
        continue;
      }
      out.push({
        ligneCsv: c.no || r + 1,
        numero: Number(at('numero')) || 0,
        date: dateDepuisCsv(at('date')), journal: at('journal'), piece: at('piece'),
        account, tiers: at('tiers'), label: at('label'),
        ...montantsDeLigne(c),
        lettre: at('lettre'), currency: at('currency')
      });
    }
    return out;
  }

  // Le texte d'un fichier ouvert pour l'import. Un CSV enregistré par Excel sous Windows est en
  // Windows-1252, pas en UTF-8 : lu comme de l'UTF-8, « Hôtel » devenait « H�tel » sur chaque fiche.
  // Un classeur (.xlsx, .ods, .xls) n'est pas du texte : on le DIT, avec le geste qui marche, au
  // lieu d'afficher des caractères illisibles.
  // 10.14.1 (IMP-01) — un classeur Excel se LIT, il ne se refuse plus. Une banque, un logiciel de
  // paie ou un confrère donnent un .xlsx neuf fois sur dix, et « enregistre-le au format CSV »
  // demandait à un comptable un geste que son tableur lui cache derrière trois menus — et qui, sous
  // Windows, écrit un fichier dans un encodage que personne ne choisit. Un .xlsx est un ZIP de XML :
  // `main.js` l'ouvre (zip.js), ceci lit la PREMIÈRE feuille et la rend en texte de tableur
  // (point-virgule), pour que la suite de chaque import reste la même.
  //
  // Ce qu'un classeur a de piégeux, et que ce lecteur tient :
  //  - les textes vivent dans une table à part (sharedStrings) : une cellule `t="s"` n'en porte que
  //    le RANG ;
  //  - une DATE est un nombre de jours depuis 1900 (ou 1904), et seul le FORMAT de la cellule dit que
  //    c'est une date : lue comme un nombre, le 02/10/2026 devenait « 46297 » ;
  //  - une cellule vide n'existe pas dans le fichier : c'est sa RÉFÉRENCE (« D7 ») qui dit sa colonne.
  const XML_ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const xmlTexte = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return XML_ENTITES[e.toLowerCase()] || m;
  });
  // (1.390.450) Un texte de cellule écrit ses caractères de contrôle « _x000D_ » (un retour à la ligne venu d'un autre logiciel), et le
  // souligné qui les imiterait « _x005F_ » : la désignation « Brake pad_x000D_ » se lisait telle quelle.
  const texteCellule = s => xmlTexte(s).replace(/_x00(0[0-9a-f]|1[0-9a-f]|5f)_/gi, (_, x) => (/^5f$/i.test(x) ? '_' : /^0[9ad]$/i.test(x) ? String.fromCharCode(parseInt(x, 16)) : ''));
  // Le texte d'un `<si>` ou d'un `<is>` : toutes ses `<t>`, sauf la phonétique (`<rPh>`).
  const texteXml = frag => {
    const sans = String(frag || '').replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    let out = ''; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let m;
    while ((m = re.exec(sans))) out += texteCellule(m[1]);
    return out;
  };
  const DATES_INTEGREES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
  function formatEstDate(code) {
    const c = String(code || '').replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
    return /[dy]/.test(c) || /mmm/.test(c);
  }
  const colonneDe = ref => {
    const m = /^([A-Z]+)/.exec(String(ref || ''));
    if (!m) return -1;
    return m[1].split('').reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
  };
  // Un nombre de jours Excel → « JJ/MM/AAAA », en UTC pur (règle 5.2.3) : c'est un JOUR, pas un
  // instant. Le système 1900 compte depuis le 30/12/1899 (Excel croit au 29/02/1900, le décalage est
  // déjà dans cette origine) ; le système 1904 depuis le 01/01/1904.
  function jourExcel(serie, date1904) {
    const t = (date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + Math.floor(Number(serie)) * 86400000;
    const d = new Date(t);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  }
  const celluleCsv = v => /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

  // `lire(nom)` rend le texte d'un fichier du classeur, ou null. Pure : les tests lui donnent des XML. (1.390.442) `rang` : la feuille
  // voulue (la première sans rien dire) ; `feuilles` rend leurs noms : la facture d'un fournisseur est souvent derrière sa liste de colisage.
  function texteDeClasseur(lire, rang) {
    const wb = lire('xl/workbook.xml');
    if (wb == null) return { ok: false, motif: '' };
    const date1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/i.test(wb);
    // La PREMIÈRE feuille dans l'ordre du classeur, pas « sheet1.xml » : une feuille déplacée garde
    // son nom de fichier.
    const listees = (wb.match(/<sheet\b[^>]*\br:id="[^"]+"[^>]*>/g) || []).map(x => [xmlTexte((/\bname="([^"]*)"/.exec(x) || [])[1] || ''), /\br:id="([^"]+)"/.exec(x)[1]]);
    const premiere = listees[rang || 0];
    let chemin = 'xl/worksheets/sheet1.xml';
    const rels = lire('xl/_rels/workbook.xml.rels');
    if (premiere && rels) {
      const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${premiere[1].replace(/[^\w-]/g, '')}"[^>]*>`).exec(rels);
      const cible = rel && /\bTarget="([^"]+)"/.exec(rel[0]);
      if (cible) chemin = cible[1].startsWith('/') ? cible[1].slice(1) : 'xl/' + cible[1].replace(/^\.\//, '');
    }
    const feuille = lire(chemin);
    if (feuille == null) return { ok: false, motif: 'La première feuille de ce classeur est introuvable.' };
    const partages = [];
    const ss = lire('xl/sharedStrings.xml');
    if (ss) { const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g; let m; while ((m = re.exec(ss))) partages.push(texteXml(m[1])); }
    // Les formats de cellule (styles.xml) : lesquels sont des dates.
    const estDateStyle = [];
    const st = lire('xl/styles.xml');
    if (st) {
      const perso = {};
      const reF = /<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g; let m;
      while ((m = reF.exec(st))) perso[m[1]] = xmlTexte(m[2]);
      const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st);
      if (xfs) {
        const reX = /<xf\b([^>]*)\/?>/g;
        while ((m = reX.exec(xfs[1]))) {
          const id = Number((/numFmtId="(\d+)"/.exec(m[1]) || [])[1] || 0);
          estDateStyle.push(DATES_INTEGREES.has(id) || (perso[id] != null && formatEstDate(perso[id])));
        }
      }
    }
    const rangees = [];
    // Une rangée VIDE n'existe pas dans le fichier non plus : c'est son numéro (`r="7"`) qui dit
    // où elle est. Sans lui, « ligne 7 » d'un refus ne serait plus la ligne 7 du tableur.
    const reRow = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g; let mr;
    while ((mr = reRow.exec(feuille))) {
      const numero = Number((/\br="(\d+)"/.exec(mr[1] || mr[3] || '') || [])[1] || 0);
      while (numero && rangees.length < numero - 1) rangees.push([]);
      const cells = [];
      const reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let mc;
      while ((mc = reC.exec(mr[2] || ''))) {
        const att = mc[1], corps = mc[2] || '';
        const ref = (/\br="([A-Z]+\d+)"/.exec(att) || [])[1];
        const t = (/\bt="([^"]+)"/.exec(att) || [])[1] || 'n';
        const s = Number((/\bs="(\d+)"/.exec(att) || [])[1] || 0);
        const v = (/<v>([\s\S]*?)<\/v>/.exec(corps) || [])[1];
        let val = '';
        if (t === 's') val = partages[Number(v)] || '';
        else if (t === 'inlineStr') val = texteXml(corps);
        // (1.390.513) Une image mise DANS la cellule (Excel 365 y laisse « #VALUE! », WPS sa formule « =DISPIMG(…) ») n'est pas un texte : `SkanTableur.photos` la lit.
        else if ((t === 'str' || t === 'e') && (/\bvm="/.test(att) || /^=?(?:_xlfn\.)?DISPIMG\(/.test(v || ''))) val = '';
        else if (t === 'str' || t === 'e') val = texteCellule(v || '');
        else if (t === 'b') val = v === '1' ? 'VRAI' : v === '0' ? 'FAUX' : '';
        else if (v != null && v !== '') {
          const n = Number(v);
          val = !isFinite(n) ? xmlTexte(v) : estDateStyle[s] ? jourExcel(n, date1904) : String(Math.round(n * 1e6) / 1e6);
        }
        const i = ref ? colonneDe(ref) : cells.length;
        while (cells.length < i) cells.push('');
        cells[i] = val;
      }
      rangees.push(cells);
    }
    return { ok: true, texte: rangees.map(c => c.map(x => celluleCsv(String(x))).join(';')).join('\n'), feuilles: listees.map(x => x[0]) };
  }

  function lireFichierTexte(octets, nom, opts) {
    const u8 = octets instanceof Uint8Array ? octets : new Uint8Array(octets || []);
    const debut = Array.from(u8.slice(0, 4));
    // Un .xlsx se lit quand l'appelant sait ouvrir un ZIP (le processus principal, qui a zlib). Un
    // .ods (LibreOffice) et un .xls (l'ancien format binaire d'Excel) se refusent ici, avec le
    // geste qui marche. En ligne, `plateforme/tableur.js` les a déjà traduits en .xlsx (1.390.443).
    if (debut[0] === 0x50 && debut[1] === 0x4b && opts && typeof opts.dezipper === 'function') {
      let entrees = null;
      try { entrees = opts.dezipper(u8); } catch (_) { entrees = null; }
      if (entrees) {
        const par = {};
        entrees.forEach(e => { par[e.name] = e; });
        const lire = n => { const e = par[n]; if (!e) return null; try { return new TextDecoder('utf-8').decode(e.data()); } catch (_) { return null; } };
        if (par['xl/workbook.xml']) {
          const r = texteDeClasseur(lire, opts.feuille);
          if (r.ok) return { ok: true, texte: r.texte, classeur: true, feuilles: r.feuilles };
          return { ok: false, motif: `« ${nom || 'Ce classeur'} » ne se lit pas : ${r.motif || 'sa première feuille est illisible.'} Ouvre-le dans ton tableur et enregistre-le de nouveau (Excel .xlsx ou CSV).` };
        }
        if (par['content.xml']) {
          return { ok: false, motif: `« ${nom || 'Ce fichier'} » est un classeur LibreOffice (.ods). Dans LibreOffice : Fichier → Enregistrer sous… → « Excel 2007-365 (.xlsx) », puis choisis ce fichier-là.` };
        }
      }
    }
    const classeur = (debut[0] === 0x50 && debut[1] === 0x4b) ? 'un classeur (Excel .xlsx ou LibreOffice .ods)'
      : (debut[0] === 0xd0 && debut[1] === 0xcf && debut[2] === 0x11 && debut[3] === 0xe0) ? 'un classeur Excel de l\'ancien format (.xls)' : '';
    if (classeur) {
      return { ok: false, motif: `« ${nom || 'Ce fichier'} » est ${classeur}. Dans Excel : Fichier → Enregistrer sous… → « Classeur Excel (.xlsx) » ou « CSV (séparateur : point-virgule) », puis choisis ce fichier-là. Tu peux aussi sélectionner les lignes, les copier et les coller ici.` };
    }
    let texte;
    if (debut[0] === 0xff && debut[1] === 0xfe) texte = new TextDecoder('utf-16le').decode(u8.slice(2));
    else if (debut[0] === 0xfe && debut[1] === 0xff) texte = new TextDecoder('utf-16be').decode(u8.slice(2));
    else {
      try { texte = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (_) { texte = new TextDecoder('windows-1252').decode(u8); }
    }
    return { ok: true, texte: texte.replace(/^﻿/, '') };
  }

  // ---------------------------------------------------------------- l'équilibre
  //
  // Déplacé de core.js (6.3.0), corps identique : ce qui est garanti d'une comptabilité, ce n'est
  // aucun numéro de compte — c'est que débit = crédit sur CHAQUE pièce, pas seulement au total. Un
  // total équilibré peut cacher deux pièces fausses qui se compensent.
  function entriesBalance(entries) {
    const byPiece = {};
    entries.forEach(e => {
      const k = `${e.journal}|${e.piece}|${e.date}`;
      byPiece[k] = byPiece[k] || { key: k, journal: e.journal, piece: e.piece, date: e.date, debit: 0, credit: 0 };
      byPiece[k].debit = round3(byPiece[k].debit + e.debit);
      byPiece[k].credit = round3(byPiece[k].credit + e.credit);
    });
    const pieces = Object.keys(byPiece).map(k => byPiece[k]);
    const off = pieces.filter(p => round3(p.debit - p.credit) !== 0);
    const debit = round3(entries.reduce((s, e) => s + e.debit, 0));
    const credit = round3(entries.reduce((s, e) => s + e.credit, 0));
    return { debit, credit, balanced: round3(debit - credit) === 0 && !off.length, pieces: pieces.length, off, lines: entries.length };
  }

  // La balance par compte : ce que le comptable regarde pour voir si un compte a été oublié.
  function entriesByAccount(entries) {
    const by = {};
    entries.forEach(e => {
      by[e.account] = by[e.account] || { account: e.account, debit: 0, credit: 0, lines: 0 };
      by[e.account].debit = round3(by[e.account].debit + e.debit);
      by[e.account].credit = round3(by[e.account].credit + e.credit);
      by[e.account].lines++;
    });
    return Object.keys(by).sort().map(k => ({ ...by[k], solde: round3(by[k].debit - by[k].credit) }));
  }

  // Un solde d'ouverture arrive sous deux formes selon d'où il vient : `soldesOuverture` (core.js)
  // rend un nombre SIGNÉ par compte, un fichier de reprise rend { debit, credit }. On accepte les
  // deux plutôt que d'obliger chaque appelant à convertir — c'est la conversion oubliée quelque
  // part qui fabrique une balance fausse.
  function ouvertureDe(ouverture, compte) {
    const v = ouverture && ouverture[compte];
    if (v == null) return 0;
    if (typeof v === 'object') return round3(num(v.debit) - num(v.credit));
    return round3(num(v));
  }

  // ---------------------------------------------------------------- la balance
  //
  // `libelle(compte, tiers)` est facultatif : un intitulé de compte dépend du plan de celui qui
  // regarde, et ce module ne connaît aucun plan. Sans lui, les lignes portent leur `tiers` et
  // l'appelant nomme ce qu'il veut.
  //
  // Ce qui est GARANTI, et testé : les trois paires de totaux tombent juste (ouverture, mouvements,
  // soldes). Ce n'est pas la même chose que « la balance est juste » — une balance dont les ventes
  // reportaient l'année précédente tomberait juste aussi. C'est la seule chose qu'on affirme.
  function balanceDepuisLignes(entries, ouverture, libelle) {
    const by = {};
    const row = k => (by[k] = by[k] || { account: k, ouverture: 0, debit: 0, credit: 0, lignes: 0, tiers: '' });
    Object.keys(ouverture || {}).forEach(k => { row(k).ouverture = ouvertureDe(ouverture, k); });
    (entries || []).forEach(e => {
      const r = row(e.account);
      r.debit = round3(r.debit + num(e.debit));
      r.credit = round3(r.credit + num(e.credit));
      r.lignes++;
      if (e.tiers && !r.tiers) r.tiers = e.tiers;
    });
    const rows = Object.keys(by).sort().map(k => {
      const r = by[k];
      const solde = round3(r.ouverture + r.debit - r.credit);
      return {
        ...r,
        label: libelle ? libelle(k, r.tiers) : '',
        classe: String(k).slice(0, 1),
        ouvertureD: r.ouverture > 0 ? r.ouverture : 0,
        ouvertureC: r.ouverture < 0 ? round3(-r.ouverture) : 0,
        solde, soldeD: solde > 0 ? solde : 0, soldeC: solde < 0 ? round3(-solde) : 0
      };
    });
    const sum = f => round3(rows.reduce((s, r) => s + f(r), 0));
    const totaux = {
      ouvertureD: sum(r => r.ouvertureD), ouvertureC: sum(r => r.ouvertureC),
      debit: sum(r => r.debit), credit: sum(r => r.credit),
      soldeD: sum(r => r.soldeD), soldeC: sum(r => r.soldeC)
    };
    const ok = round3(totaux.ouvertureD - totaux.ouvertureC) === 0
      && round3(totaux.debit - totaux.credit) === 0
      && round3(totaux.soldeD - totaux.soldeC) === 0;
    return { rows, totaux, ok, equilibree: ok };
  }

  // ---------------------------------------------------------------- la balance auxiliaire
  //
  // Le DÉTAIL D'UN COMPTE COLLECTIF par tiers — pas un annuaire de tout ce qui porte un nom. La
  // première version (Cabinet, 9.1.0) regroupait par tiers TOUTES les lignes qui en portaient un ;
  // or `entrySet` pose le tiers de la pièce sur chacune de ses lignes (411, 706, 4367, 4368…), donc
  // chaque client additionnait une pièce ÉQUILIBRÉE sous son nom : débit = crédit, solde 0,000,
  // pour tous les clients, toujours, y compris ceux qui n'avaient jamais payé (T-41). Un écran qui
  // ne peut RIEN dire ferme la question au lieu de la poser (règle 9.5.0, portée au lettrage).
  //
  // On ne garde que les lignes des COLLECTIFS demandés (411…, 401…), désignés par leur RÔLE dans
  // le plan du dossier — jamais un numéro écrit en dur (règle 6.3.0) ; les numéros ci-dessous ne
  // sont que le repli d'un plan qui n'a pas nommé ses collectifs. Le contrôle qui prouve la
  // correction : le total de l'auxiliaire EST le solde du collectif dans la balance générale.
  const COMPTES_TIERS = { clients: '411', fournisseurs: '401' };
  const COMPTE_FRAIS_ACHAT = '608'; // les frais accessoires d'un achat, comme dans DEFAULT_ACCOUNTS (core-2.js)
  function collectifsDeTiers(livre, role) {
    const p = ((livre && livre.plan) || []).filter(c => c && c.role === role).map(c => txt(c.compte)).filter(Boolean);
    if (p.length) return p;
    return COMPTES_TIERS[role] ? [COMPTES_TIERS[role]] : [];
  }
  // (1.358.2) Un tiers connu par son seul NOM (une ligne écrite avant que la ligne ait sa case, 0210) : les à-nouveaux d'un
  // client (son nom) et son règlement de janvier (son identifiant) se lettraient sous deux tiers. Un nom que porte UN seul
  // tiers désigne ce tiers ; deux tiers du même nom, et la ligne garde son nom seul (un rapprochement faux ferme la question,
  // 9.5.0). Reçoit des paires [nom, identifiant] ; rend la fonction qui, d'un nom, donne l'identifiant ou null.
  function tiersParNomUnique(paires) {
    const idsDuNom = new Map();
    for (const [nom, id] of paires || []) {
      const n = txt(nom); if (!n || !id) continue;
      if (!idsDuNom.has(n)) idsDuNom.set(n, new Set());
      idsDuNom.get(n).add(String(id));
    }
    return nom => { const ids = idsDuNom.get(txt(nom)); return ids && ids.size === 1 ? [...ids][0] : null; };
  }
  function balanceAuxiliaireDepuisLignes(entries, collectifs, opts) {
    const o = opts || {};
    const C = (Array.isArray(collectifs) ? collectifs : [collectifs]).map(txt).filter(Boolean);
    const dedans = e => C.some(c => txt(e.account).startsWith(c));
    const cle = e => e.tiersId || ('~' + (txt(e.tiers) || '(sans tiers)'));
    const noms = {}, comptes = {};
    const echanger = e => {
      const k = cle(e);
      noms[k] = txt(e.tiers) || '(sans tiers)';
      (comptes[k] = comptes[k] || new Set()).add(txt(e.account));
      return { ...e, account: k };
    };
    // L'ouverture par tiers se déduit des lignes d'AVANT la période (`opts.avant`) : un solde
    // d'ouverture par compte ne sait pas se répartir entre les clients.
    const ouverture = {};
    (Array.isArray(o.avant) ? o.avant : []).filter(dedans).forEach(e => {
      const k = cle(echanger(e));
      ouverture[k] = round3((ouverture[k] || 0) + num(e.debit) - num(e.credit));
    });
    const b = balanceDepuisLignes((entries || []).filter(dedans).map(echanger), ouverture, null);
    const rows = b.rows
      .map(r => ({ ...r, tiers: noms[r.account], tiersId: r.account.startsWith('~') ? '' : r.account, account: [...(comptes[r.account] || [])].sort().join(', '), label: noms[r.account] }))
      .sort((x, y) => x.tiers.localeCompare(y.tiers, 'fr'));
    // Pas de `ok` ici : une balance auxiliaire n'a aucune raison d'être « équilibrée » (les clients
    // sont tous débiteurs). Son seul contrôle est externe — le total contre le collectif de la
    // balance générale — et c'est l'appelant qui le fait, avec le chiffre qu'il affiche.
    return { rows, totaux: b.totaux, collectifs: C, solde: round3(b.totaux.soldeD - b.totaux.soldeC) };
  }

  // ---------------------------------------------------------------- le grand livre
  //
  // `compte` est un numéro ou un PRÉFIXE : « 4 » donne tous les tiers, « 411 » les clients. Les
  // lignes sont triées date puis pièce, et le solde avance ligne par ligne jusqu'au total — c'est
  // cette dernière égalité qui fait qu'un grand livre se lit : la dernière valeur de la colonne
  // « solde » EST le solde du compte dans la balance. Un test le vérifie compte par compte.
  function grandLivreDepuisLignes(entries, compte, ouverture, libelle) {
    const filtre = txt(compte);
    const comptes = {};
    const get = k => (comptes[k] = comptes[k] || { account: k, ouverture: ouvertureDe(ouverture, k), lignes: [], debit: 0, credit: 0, tiers: '' });
    Object.keys(ouverture || {}).forEach(k => { if (!filtre || String(k).startsWith(filtre)) get(k); });
    (entries || []).forEach(e => {
      const a = txt(e.account);
      if (filtre && !a.startsWith(filtre)) return;
      const c = get(a);
      c.lignes.push(e);
      if (e.tiers && !c.tiers) c.tiers = e.tiers;
    });
    const out = Object.keys(comptes).sort().map(k => {
      const c = comptes[k];
      let solde = c.ouverture;
      c.lignes.sort((a, b) => txt(a.date).localeCompare(txt(b.date))
        || (num(a.numero) - num(b.numero))
        || txt(a.journal).localeCompare(txt(b.journal))
        || TRI_NUMERIQUE.compare(txt(a.piece), txt(b.piece)));
      c.lignes = c.lignes.map(e => {
        solde = round3(solde + num(e.debit) - num(e.credit));
        c.debit = round3(c.debit + num(e.debit));
        c.credit = round3(c.credit + num(e.credit));
        return { ...e, solde };
      });
      return { ...c, label: libelle ? libelle(k, c.tiers) : '', classe: String(k).slice(0, 1), solde };
    });
    return {
      comptes: out,
      debit: round3(out.reduce((s, c) => s + c.debit, 0)),
      credit: round3(out.reduce((s, c) => s + c.credit, 0)),
      lignes: out.reduce((s, c) => s + c.lignes.length, 0)
    };
  }

  // ---------------------------------------------------------------- le livre-journal
  //
  // Une pièce par (date, journal, numéro de pièce), dans l'ordre (date, pièce). Le numéro dépend
  // d'OÙ viennent les lignes, et les deux cas ne se confondent pas :
  //
  // - Des lignes du LIVRE (elles portent `ecritureId`) : le numéro est celui que la validation a
  //   ÉCRIT (9.2.0 — il naît à la validation, par ordre de validation, et ne bouge plus). Un
  //   brouillard n'en a pas : `null`, et l'écran met son badge. Recompter 1..n par date ici, c'est
  //   ce que faisait la 9.1.0 : une pièce de mars validée en septembre passait « n° 1 » et poussait
  //   toutes les validées d'avant d'un cran — sur l'écran d'un comptable, le numéro qu'il a vu la
  //   veille avait changé (T-52).
  // - Des lignes lues dans un PAQUET (pas d'`ecritureId`) : le numéro est celui que le CLIENT lit
  //   dans son livre-journal, que le paquet porte depuis la 10.12.0 (E-07). Recompter 1..n ici
  //   donnait au comptable un autre numéro que celui du client pour la même pièce — « la pièce 42 »
  //   au téléphone n'était pas la même des deux côtés — et un numéro qui CHANGEAIT avec la recherche
  //   (l'inventaire du 31 décembre, n° 272 chez le client, s'affichait « 1 » dès qu'on le cherchait).
  //   On ne recompte que si les numéros reçus ne tiennent pas : absents (un paquet d'avant la
  //   10.12.0), ou contradictoires — deux paquets fabriqués à des moments différents peuvent donner
  //   le même numéro à deux pièces, puisque le client DÉDUIT les siens tant que le mois est ouvert.
  //   `numeros` dit lequel des trois cas on lit (`livre`, `client`, `recomptes`).
  function journalDepuisLignes(entries) {
    const by = {};
    const ordre = [];
    (entries || []).forEach(e => {
      // (1.386.4 ; issue 11, CABSAISIE-4) Dans le livre, une écriture est UNE pièce du journal : une écriture et son
      // miroir (même journal, même pièce, même jour) se fondaient en « 1 pièce · 6 lignes », sous le seul numéro du
      // miroir. Les lignes d'un paquet, sans identifiant d'écriture, se groupent comme avant.
      const k = e.ecritureId ? `E|${e.ecritureId}` : cleDePiece(e);
      if (!by[k]) {
        by[k] = { key: k, date: txt(e.date), journal: txt(e.journal), piece: txt(e.piece), lignes: [], debit: 0, credit: 0, fixe: 0 };
        ordre.push(k);
      }
      const p = by[k];
      p.lignes.push(e);
      if (e.ecritureId) p.fixe = Math.max(p.fixe, Math.floor(num(e.numero)) || 0);
      p.debit = round3(p.debit + num(e.debit));
      p.credit = round3(p.credit + num(e.credit));
    });
    const duLivre = ordre.some(k => by[k].lignes.some(e => e.ecritureId));
    // Les numéros reçus d'un paquet valent s'ils tiennent : chaque pièce en porte UN (le même sur
    // toutes ses lignes, jamais 0), et deux pièces n'ont jamais le même.
    let recus = !duLivre && ordre.length > 0;
    const pris = new Set();
    if (recus) {
      for (const k of ordre) {
        const n = [...new Set(by[k].lignes.map(e => Math.floor(num(e.numero)) || 0))];
        if (n.length !== 1 || !n[0] || pris.has(n[0])) { recus = false; break; }
        pris.add(n[0]);
        by[k].fixe = n[0];
      }
      if (!recus) ordre.forEach(k => { by[k].fixe = 0; });
    }
    const pieces = ordre.map(k => by[k])
      .sort((a, b) => a.date.localeCompare(b.date)
        // Le même jour : les validées dans l'ordre de leur numéro, puis les brouillards.
        || ((a.fixe ? 0 : 1) - (b.fixe ? 0 : 1)) || (a.fixe - b.fixe)
        || TRI_NUMERIQUE.compare(a.piece, b.piece)
        || a.journal.localeCompare(b.journal))
      .map((p, i) => {
        const { fixe, ...reste } = p;
        return { ...reste, numero: duLivre ? (fixe || null) : recus ? fixe : i + 1, equilibree: round3(p.debit - p.credit) === 0 };
      });
    return {
      pieces,
      numeros: duLivre ? 'livre' : recus ? 'client' : 'recomptes',
      debit: round3(pieces.reduce((s, p) => s + p.debit, 0)),
      credit: round3(pieces.reduce((s, p) => s + p.credit, 0)),
      lignes: (entries || []).length,
      off: pieces.filter(p => !p.equilibree)
    };
  }

  // Le centralisateur : mois par mois, journal par journal. C'est le récapitulatif que le
  // livre-journal coté et paraphé reprend, et la première chose qu'un comptable regarde pour voir
  // si un mois est vide alors qu'il ne devrait pas l'être.
  function centralisateurDepuisLignes(entries) {
    const by = {};
    const vues = {};
    (entries || []).forEach(e => {
      const mois = txt(e.date).slice(0, 7);
      const journal = txt(e.journal);
      const k = `${mois}|${journal}`;
      by[k] = by[k] || { mois, journal, debit: 0, credit: 0, pieces: 0 };
      by[k].debit = round3(by[k].debit + num(e.debit));
      by[k].credit = round3(by[k].credit + num(e.credit));
      const p = k + '|' + txt(e.piece);
      if (!vues[p]) { vues[p] = true; by[k].pieces++; }
    });
    return Object.keys(by).sort().map(k => by[k]);
  }

  // ---------------------------------------------------------------- le lettrage
  //
  // Rapprocher chaque règlement de sa facture, tiers par tiers. Ce n'est pas une saisie : c'est une
  // LECTURE. Ce qui porte une lettre est soldé, ce qui n'en porte pas est listé avec son reste.
  //
  // Le contrôle qui compte — et qu'aucun équilibre ne remplace : **le reste ouvert doit être le
  // solde du compte**. C'est lui qui a trouvé, en 8.9.0, une facture couverte par un avoir dont
  // l'écriture sautait pendant que celle de l'avoir restait : la balance tombait juste (une pièce
  // équilibrée en moins reste équilibrée) et le client finissait créditeur sans raison.
  function lettrageDepuisLignes(entries, compteOuRole, todayIso) {
    const role = compteOuRole === 'clients' || compteOuRole === 'fournisseurs' ? compteOuRole : '';
    const prefixe = role ? '' : txt(compteOuRole);
    const t = txt(todayIso);
    const dans = e => {
      if (role) return e.role === role;
      return !prefixe || txt(e.account).startsWith(prefixe);
    };
    const by = {};
    const tiersDe = e => {
      const k = e.tiersId || ('~' + txt(e.tiers));
      return by[k] = by[k] || {
        tiersId: e.tiersId || '', tiers: txt(e.tiers) || '(sans tiers)',
        account: txt(e.account), lettrees: 0, ouverts: [], reste: 0, solde: 0
      };
    };
    const pieces = {};
    (entries || []).filter(dans).forEach(e => {
      const r = tiersDe(e);
      r.solde = round3(r.solde + num(e.debit) - num(e.credit));
      const k = `${r.tiersId || r.tiers}|${txt(e.lettre)}|${txt(e.piece)}`;
      if (!pieces[k]) {
        // `ecritureId` et `mois` : ce qui permet à l'écran d'OUVRIR la pièce qu'il nomme (T-11).
        pieces[k] = { r, lettre: txt(e.lettre), piece: txt(e.piece), date: txt(e.date), echeance: txt(e.echeance), debit: 0, credit: 0, ecritureId: txt(e.ecritureId), mois: txt(e.mois) };
      }
      pieces[k].debit = round3(pieces[k].debit + num(e.debit));
      pieces[k].credit = round3(pieces[k].credit + num(e.credit));
      if (txt(e.date) < pieces[k].date || !pieces[k].date) pieces[k].date = txt(e.date);
    });
    // Un lettrage dont les pièces ne se soldent PAS entre elles est une faute de saisie : 100 de
    // facture lettrés contre 60 de règlement. Sans ce contrôle, l'écart apparaîtrait seulement
    // dans `concorde` — donc sous la phrase « le reste ouvert n'est pas le solde du compte », qui
    // est vraie mais n'apprend rien. On le NOMME, avec sa lettre et son écart.
    const parLettre = {};
    Object.keys(pieces).forEach(k => {
      const p = pieces[k];
      if (!p.lettre) return;
      // (1.390.94, revue du 30/11, CALCC-3) Une lettre se juge EN ENTIER : une facture saisie au 411 sans client, lettrée
      // avec le règlement qui porte le client, faisait deux moitiés « qui ne se soldent pas » — l'application posait une
      // lettre puis la dénonçait. Une lettre est propre à son compte : on la somme sur tous ses tiers.
      const c = `${p.r.account}|${p.lettre}`;
      parLettre[c] = parLettre[c] || { tiers: '', lettre: p.lettre, debit: 0, credit: 0, pieces: 0 };
      if (p.r.tiers && p.r.tiers !== '(sans tiers)' && !parLettre[c].tiers.split(', ').includes(p.r.tiers)) parLettre[c].tiers = [parLettre[c].tiers, p.r.tiers].filter(Boolean).join(', ');
      parLettre[c].debit = round3(parLettre[c].debit + p.debit);
      parLettre[c].credit = round3(parLettre[c].credit + p.credit);
      parLettre[c].pieces++;
    });
    const lettragesFaux = Object.keys(parLettre).map(k => parLettre[k])
      .map(l => ({ ...l, tiers: l.tiers || '(sans tiers)', ecart: round3(l.debit - l.credit) }))
      .filter(l => l.ecart !== 0);

    Object.keys(pieces).forEach(k => {
      const p = pieces[k];
      const reste = round3(p.debit - p.credit);
      // Une pièce lettrée, ou qui se solde d'elle-même, sort de la liste des ouverts : elle est
      // réglée, et la montrer noyerait ce qui reste vraiment à réclamer.
      if (p.lettre || reste === 0) { p.r.lettrees++; return; }
      p.r.ouverts.push({
        piece: p.piece || '(sans numéro)', date: p.date, echeance: p.echeance,
        montant: round3(Math.abs(p.debit || p.credit)), debit: p.debit, credit: p.credit,
        reste, retard: !!(p.echeance && t && p.echeance < t),
        ecritureId: p.ecritureId, mois: p.mois
      });
      p.r.reste = round3(p.r.reste + reste);
    });
    const rows = Object.keys(by).map(k => by[k])
      .filter(r => r.lettrees || r.ouverts.length)
      .map(r => ({ ...r, ouverts: r.ouverts.sort((a, b) => txt(a.date).localeCompare(txt(b.date))) }))
      .sort((a, b) => Math.abs(b.reste) - Math.abs(a.reste) || a.tiers.localeCompare(b.tiers));
    const resteOuvert = round3(rows.reduce((s, r) => s + r.reste, 0));
    const soldeCompte = round3(rows.reduce((s, r) => s + r.solde, 0));
    return {
      role: role || prefixe, rows, resteOuvert, soldeCompte, lettragesFaux,
      // Le contrôle, rendu explicite : l'écran doit pouvoir le DIRE, pas seulement le calculer.
      concorde: round3(resteOuvert - soldeCompte) === 0,
      ecart: round3(resteOuvert - soldeCompte),
      ouverts: rows.reduce((s, r) => s + r.ouverts.length, 0),
      lettrees: rows.reduce((s, r) => s + r.lettrees, 0)
    };
  }

  // ================================================================ LE LIVRE (9.2.0)
  //
  // `livre.json` : un fichier par dossier ET par exercice, côté cabinet. Tout ce qui suit est PUR —
  // la forme du livre, ses invariants et les six gestes qui l'écrivent se testent sans Electron,
  // sans disque et sans clé. `cabstore` ne fait que poser le résultat sur le disque, chiffré.
  //
  // Les trois règles qui décident de tout le reste, et qui ne bougent plus :
  //
  //   1. **Une écriture VALIDÉE ne se modifie jamais.** Ni ses lignes, ni sa date, ni son journal.
  //      On la contre-passe : une écriture miroir, datée du jour où l'on corrige. C'est ce qui fait
  //      qu'un livre se relit deux ans plus tard et dit la vérité de ce qui a été fait — une
  //      comptabilité qu'on peut réécrire n'est pas une comptabilité.
  //   2. **Le numéro s'attribue à la VALIDATION, jamais au brouillard**, et par ordre de
  //      validation, pas par date. C'est la différence avec la numérotation déduite de la 8.9.0 :
  //      là-bas un numéro bougeait quand on insérait une pièce en arrière (et la page le disait) ;
  //      ici il est écrit, et il ne bouge plus jamais.
  //   3. **Le paquet du client ne gagne jamais contre le cabinet.** Un mois renvoyé remplace les
  //      brouillards et ne touche AUCUNE validée : on calcule l'écart, on l'affiche, et c'est le
  //      comptable qui tranche. L'inverse — écraser son travail parce que le client a rouvert son
  //      mois — serait la pire chose que ce logiciel puisse faire.

  const LIVRE_FORMAT = 1;
  const SOURCES_ECRITURE = ['skanfact', 'saisie', 'banque', 'inventaire', 'an', 'import', 'od'];

  // Les journaux d'un dossier neuf. Le comptable les modifie ; ce ne sont que des propositions.
  const JOURNAUX_PAR_DEFAUT = [
    { code: 'VT', libelle: 'Ventes', type: 'ventes' },
    { code: 'AC', libelle: 'Achats', type: 'achats' },
    { code: 'BQ', libelle: 'Banque', type: 'tresorerie', compte: '532' },
    { code: 'CA', libelle: 'Caisse', type: 'tresorerie', compte: '54' },
    { code: 'PAIE', libelle: 'Paie', type: 'paie' },
    { code: 'OD', libelle: 'Opérations diverses', type: 'od' },
    { code: 'AN', libelle: 'À-nouveaux', type: 'an' }
  ];

  // ---------------------------------------------------------------- le plan comptable (9.8.5)
  //
  // Déplacé de core.js : le Cabinet ne charge pas core.js, et il a besoin de NOMMER un compte. La
  // règle de découpage de la 9.1.0 le veut ici — cette table ne prend pas `data`, elle prend un
  // numéro. core.js la réexporte, et un test compare les deux par identité d'objet (9.6.1).
  //
  // Aucun de ces numéros n'est une vérité (règle 6.3.0) : ils suivent l'usage tunisien, chaque
  // cabinet a les siens, et le plan d'un dossier les écrase. Ce qui compte, c'est qu'un compte ait
  // un NOM de compte — et pas, comme jusqu'à la 9.8.4, le libellé de la première écriture qui l'a
  // touché.
  const PLAN_COMPTABLE = [
    ['1', 'Capitaux propres et passifs non courants'],
    ['10', 'Capital'], ['101', 'Capital social'], ['11', 'Réserves'], ['12', 'Résultats reportés'],
    ['13', 'Résultat de l\'exercice'], ['131', 'Résultat bénéficiaire'], ['135', 'Résultat déficitaire'],
    ['14', 'Autres capitaux propres'], ['15', 'Provisions pour risques et charges'],
    ['16', 'Emprunts et dettes assimilées'], ['17', 'Dettes rattachées à des participations'], ['18', 'Comptes de liaison'],
    ['2', 'Actifs non courants'],
    ['21', 'Immobilisations incorporelles'], ['213', 'Logiciels'], ['22', 'Immobilisations corporelles'],
    ['221', 'Terrains'], ['222', 'Constructions'], ['223', 'Installations techniques et matériel'],
    ['224', 'Matériel de transport'], ['228', 'Autres immobilisations corporelles'], ['2282', 'Matériel de bureau'],
    ['2283', 'Matériel informatique'], ['2284', 'Mobilier'], ['23', 'Immobilisations en cours'],
    ['24', 'Immobilisations à statut juridique particulier'], ['25', 'Participations'],
    ['26', 'Autres immobilisations financières'], ['27', 'Autres actifs non courants'],
    ['28', 'Amortissements des immobilisations'], ['281', 'Amortissements des immobilisations incorporelles'],
    ['282', 'Amortissements des immobilisations corporelles'], ['29', 'Provisions pour dépréciation des immobilisations'],
    ['3', 'Stocks'],
    ['31', 'Matières premières'], ['32', 'Autres approvisionnements'], ['33', 'En-cours de production'],
    ['34', 'Produits intermédiaires'], ['35', 'Produits finis'], ['37', 'Marchandises'], ['39', 'Provisions pour dépréciation des stocks'],
    ['4', 'Tiers'],
    ['40', 'Fournisseurs et comptes rattachés'], ['401', 'Fournisseurs d\'exploitation'], ['403', 'Fournisseurs — effets à payer'],
    ['404', 'Fournisseurs d\'immobilisations'], ['408', 'Fournisseurs — factures non parvenues'], ['409', 'Fournisseurs débiteurs (avances)'],
    ['41', 'Clients et comptes rattachés'], ['411', 'Clients'], ['413', 'Clients — effets à recevoir'], ['416', 'Clients douteux'],
    ['418', 'Clients — produits à recevoir'], ['419', 'Clients créditeurs (avances reçues)'],
    // (1.347.0) 421 et 425 portaient le même nom : deux comptes « rémunérations dues » dans un grand livre. Dans le plan
    // tunisien, 421 est celui des avances et acomptes, 425 celui des rémunérations dues (À VÉRIFIER).
    ['42', 'Personnel et comptes rattachés'], ['421', 'Personnel — avances et acomptes'], ['425', 'Personnel — rémunérations dues'],
    ['4251', 'Personnel — acomptes sur rémunérations'], ['427', 'Personnel — oppositions'], ['428', 'Personnel — charges à payer'],
    ['43', 'État et collectivités publiques'], ['431', 'État — impôt sur les bénéfices'], ['432', 'État — impôts et taxes retenus à la source'],
    ['4321', 'Retenues à la source sur salaires (IRPP)'], ['433', 'État — autres impôts et taxes'], ['4331', 'Taxe sur les établissements (TCL)'],
    ['4335', 'TFP et FOPROLOS'], ['434', 'État — acomptes provisionnels'], ['435', 'État — retenues à la source'],
    ['4352', 'Retenue à la source opérée (à reverser)'], ['4358', 'Retenue à la source subie (à imputer)'],
    ['436', 'État — taxes sur le chiffre d\'affaires'], ['4364', 'Crédit de TVA à reporter'], ['4365', 'TVA à payer'],
    ['4366', 'TVA déductible'], ['4367', 'TVA collectée'], ['4368', 'Timbre fiscal'], ['437', 'État — obligations cautionnées'],
    ['44', 'Sociétés du groupe et associés'], ['442', 'Associés — comptes courants'], ['4421', 'Apports en compte courant'],
    ['446', 'Associés — dividendes à payer'],
    ['45', 'Organismes sociaux'], ['453', 'CNSS'], ['4531', 'CNSS — cotisations à payer'],
    ['46', 'Débiteurs et créditeurs divers'], ['47', 'Comptes transitoires ou d\'attente'], ['471', 'Compte d\'attente'],
    ['48', 'Comptes de régularisation'], ['49', 'Provisions pour dépréciation des comptes de tiers'],
    ['5', 'Comptes financiers'],
    ['50', 'Placements courants'], ['53', 'Banques et établissements financiers'], ['532', 'Banques'],
    ['54', 'Caisse'], ['58', 'Virements internes'], ['59', 'Provisions pour dépréciation des comptes financiers'],
    ['6', 'Charges'],
    ['60', 'Achats'], ['601', 'Achats de matières premières'], ['602', 'Achats d\'approvisionnements'],
    ['603', 'Variation des stocks'], ['606', 'Achats non stockés (fournitures, services)'], ['607', 'Achats de marchandises'],
    ['608', 'Frais accessoires d\'achat'],
    ['61', 'Services extérieurs'], ['611', 'Sous-traitance'], ['613', 'Locations'], ['615', 'Entretien et réparations'],
    ['616', 'Assurances'], ['618', 'Divers services extérieurs'],
    ['62', 'Autres services extérieurs'], ['621', 'Personnel extérieur'], ['622', 'Honoraires'], ['623', 'Publicité'],
    ['624', 'Transports'], ['625', 'Déplacements et réceptions'], ['626', 'Frais postaux et télécommunications'],
    ['627', 'Services bancaires'], ['628', 'Divers'],
    ['63', 'Charges diverses ordinaires'], ['64', 'Charges de personnel'], ['640', 'Salaires et traitements'],
    ['641', 'Rémunérations du personnel'], ['645', 'Charges sociales'], ['647', 'Charges sociales légales'],
    ['65', 'Charges financières'], ['651', 'Intérêts des emprunts'], ['655', 'Pertes de change'], ['66', 'Impôts, taxes et versements assimilés'],
    ['661', 'Impôts et taxes sur rémunérations (TFP, FOPROLOS)'], ['665', 'Autres impôts et taxes (TCL…)'],
    ['67', 'Pertes extraordinaires'], ['675', 'Valeur comptable des immobilisations cédées'],
    ['68', 'Dotations aux amortissements et provisions'], ['681', 'Dotations aux amortissements'], ['69', 'Impôt sur les bénéfices'],
    ['7', 'Produits'],
    ['70', 'Ventes'], ['701', 'Ventes de produits finis'], ['706', 'Prestations de services'], ['707', 'Ventes de marchandises'],
    ['708', 'Produits des activités annexes'], ['71', 'Production stockée'], ['72', 'Production immobilisée'],
    ['73', 'Produits divers ordinaires'], ['74', 'Subventions d\'exploitation'], ['75', 'Produits financiers'], ['755', 'Gains de change'],
    ['77', 'Gains extraordinaires'], ['775', 'Produits des cessions d\'immobilisations'], ['78', 'Reprises sur amortissements et provisions'],
    ['79', 'Transferts de charges']
  ];

  // Les MOTS de tous les jours qui mènent à un compte : ce qu'on tape quand on ne connaît pas le
  // nom du plan (« loyer » pour 613 « Locations », « électricité » pour 606). Ils ne servent qu'à
  // CHERCHER — jamais à ranger une pièce d'office : le compte reste choisi par la personne. Chaque
  // clé existe dans PLAN_COMPTABLE (un test le tient) ; un sous-compte (6132) hérite des mots de son
  // compte (613) par le plus long préfixe.
  const MOTS_COURANTS = {
    101: ['capital'], 12: ['resultat', 'report'],
    401: ['fournisseur', 'facture fournisseur'], 411: ['client', 'facture client'],
    421: ['salaire du', 'net a payer'], 4321: ['irpp', 'impot sur salaire'],
    4352: ['retenue a la source', 'rs'], 4358: ['retenue subie', 'rs'],
    4366: ['tva deductible', 'tva achat'], 4367: ['tva collectee', 'tva vente'], 4365: ['tva a payer'],
    4368: ['timbre'], 4531: ['cnss'], 442: ['associe', 'gerant', 'compte courant'],
    532: ['banque', 'compte bancaire', 'virement', 'cheque', 'biat', 'stb', 'bna', 'attijari', 'amen', 'ubci', 'bh', 'zitouna'],
    54: ['caisse', 'especes', 'liquide', 'cash'],
    601: ['matiere premiere'], 606: ['fourniture', 'electricite', 'steg', 'eau', 'sonede', 'gaz', 'carburant', 'essence', 'papeterie'],
    607: ['marchandise', 'achat de marchandises', 'revente'],
    611: ['sous-traitance'], 613: ['loyer', 'location', 'bail'], 615: ['entretien', 'reparation', 'maintenance'],
    616: ['assurance'], 622: ['honoraires', 'avocat', 'comptable', 'expert'], 623: ['publicite', 'pub', 'annonce'],
    624: ['transport', 'livraison', 'fret'], 625: ['deplacement', 'voyage', 'restaurant', 'mission', 'hotel'],
    626: ['telephone', 'internet', 'poste', 'ooredoo', 'orange', 'tunisie telecom', 'topnet', 'mobile'],
    // (1.390.260, essai en production « Cabinet ») Les agios sont des intérêts débiteurs : une charge financière (65), pas
    // un service bancaire (627). À VÉRIFIER avec un comptable ; ce n'est qu'une suggestion, le comptable choisit.
    627: ['frais bancaires', 'commission', 'tenue de compte', 'frais de banque'],
    640: ['salaire', 'paie', 'personnel'], 645: ['cnss patronale', 'charges sociales'],
    651: ['interet', 'agios', 'interets debiteurs'], 661: ['tfp', 'foprolos'], 665: ['tcl', 'taxe'],
    681: ['amortissement', 'dotation'],
    706: ['prestation', 'service vendu'], 707: ['vente', 'vente de marchandises', 'recette']
  };
  function motsCourantsDe(compte) {
    const n = String(compte || '').trim();
    let best = '';
    Object.keys(MOTS_COURANTS).forEach(p => { if (n.startsWith(p) && p.length > best.length) best = p; });
    return best ? MOTS_COURANTS[best] : [];
  }

  // Le nom d'un compte d'après le plan, par le plus LONG préfixe : `4366` donne « TVA déductible »
  // et pas « Tiers ». Rend `''` quand le plan ne connaît pas le numéro — c'est à l'appelant de
  // décider quoi mettre, et surtout pas à cette fonction d'inventer.
  // (1.369.0) Ce numéro est-il, tel quel, un compte du plan ? « 411 » oui, « 41100001 » non : c'est un sous-compte,
  // celui d'un client ou d'une banque, et le nom que lui donnait l'ancien logiciel du cabinet est le sien.
  function estAuPlan(compte) {
    const n = String(compte || '').trim();
    return !!n && PLAN_COMPTABLE.some(([p]) => p === n);
  }
  // Le nom qu'une balance reprise donne à un sous-compte. Jamais celui d'un compte du plan (son nom est celui du plan),
  // jamais depuis une écriture de tous les jours (son libellé dit l'opération, pas le compte : règle 9.8.5).
  function nommerSousCompte(livre, compte, libelle) {
    const n = String(compte || '').trim(), nom = String(libelle || '').trim();
    if (!n || !nom || estAuPlan(n)) return null;
    let c = livre.plan.find(x => x.compte === n);
    if (!c) { c = { compte: n, libelle: nom, nature: natureDeCompte(n), source: 'reprise' }; livre.plan.push(c); }
    else if (c.source !== 'cabinet') { c.libelle = nom; c.source = 'reprise'; }
    return c;
  }
  // Les comptes d'une écriture entrent au plan du livre ; celle qui reprend une balance d'ouverture (`reprise`) nomme en
  // plus ses sous-comptes. Un collectif repris tiers par tiers (un FEC : « Pièces Auto Sfax — non lettré ») garde le nom
  // du plan : son libellé dit le tiers, pas le compte. Un sous-compte n'a qu'une ligne, et son libellé est son nom.
  function comptesDeLEcriture(livre, e, reprise) {
    const L = (e && e.lignes) || [];
    L.forEach(l => {
      if (reprise && l.libelle && l.libelle !== e.libelle && (!l.tiers || l.tiers === l.libelle) && L.filter(x => x.compte === l.compte).length === 1) nommerSousCompte(livre, l.compte, l.libelle);
      assurerCompte(livre, l.compte, l.libelle);
    });
  }
  function libelleDuPlan(compte) {
    const n = String(compte || '').trim();
    if (!n) return '';
    let best = null;
    PLAN_COMPTABLE.forEach(([p, l]) => { if (n.startsWith(p) && (!best || p.length > best[0].length)) best = [p, l]; });
    return best ? best[1] : '';
  }

  // La nature d'un compte DÉDUITE de son numéro, quand le CSV importé ne la donne pas. Aucun de ces
  // rangements n'est une vérité — chaque cabinet a les siens — mais deviner vaut mieux que laisser
  // vide : une nature vide casserait la balance par classe, et personne ne saurait pourquoi.
  function natureDeCompte(compte) {
    const n = String(compte || '').trim();
    if (!/^\d/.test(n)) return '';
    if (/^(411|401|40|41|42|43|44|45|46)/.test(n)) return 'tiers';
    if (/^(53|54|58|50)/.test(n)) return 'tresorerie';
    if (/^[67]/.test(n)) return 'gestion';
    if (/^[1-5]/.test(n)) return 'bilan';
    return '';
  }

  // Un identifiant d'écriture. Pas de `Date.now()` ni de `Math.random()` imposés : l'appelant donne
  // la graine, parce que ce module doit rester reproductible (règle des workflows, et surtout :
  // un test qui dépend de l'horloge ne prouve rien).
  let compteurId = 0;
  function idEcriture(graine) {
    compteurId = (compteurId + 1) % 1000000;
    return 'e_' + String(graine || 0).toString(36) + '_' + compteurId.toString(36);
  }

  // 10.14.1 (CA-01) — l'exercice qu'une reprise peut poser. Tout le moteur raisonne en ANNÉE CIVILE :
  // les à-nouveaux s'ouvrent au 1er janvier, l'exercice suivant naît du 1er janvier au 31 décembre, les
  // dotations se calculent par année, les extournes de décembre partent au 1er janvier. Un exercice
  // du 1er avril au 31 mars s'acceptait pourtant : l'exercice suivant commençait le 1er janvier d'après,
  // neuf mois plus tard, et tout ce qui tombait entre les deux n'appartenait à aucun livre — sans un
  // mot. On refuse donc ce qu'on ne sait pas tenir, en le DISANT (À VÉRIFIER : un exercice décalé est
  // légal en Tunisie pour certaines sociétés ; le tenir demande que le moteur cesse de supposer l'année
  // civile — noté dans A-FAIRE.md). Un PREMIER exercice plus court (une société créée en cours
  // d'année) reste possible : il finit le 31 décembre, c'est tout ce que le moteur exige.
  // Rend { ok, du, au } ou { ok: false, champ, motif } — `champ` nomme la case que l'écran montre.
  function exerciceDeReprise(annee, du, au) {
    const a = String(annee == null ? '' : annee).trim();
    if (!/^\d{4}$/.test(a)) return { ok: false, champ: 'annee', motif: 'Une année s\'écrit sur quatre chiffres.' };
    // Un jour du calendrier se vérifie par ses composantes, en UTC pur (5.2.3) : le 30 février
    // retombe sur un autre jour, et c'est à ça qu'on le reconnaît.
    const jourValide = j => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(j);
      if (!m) return false;
      const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
    };
    const debut = String(du || '').trim() || `${a}-01-01`;
    const fin = String(au || '').trim() || `${a}-12-31`;
    if (!jourValide(debut)) return { ok: false, champ: 'du', motif: `« ${debut} » n'est pas un jour du calendrier.` };
    if (!jourValide(fin)) return { ok: false, champ: 'au', motif: `« ${fin} » n'est pas un jour du calendrier.` };
    if (fin !== `${a}-12-31`) {
      return { ok: false, champ: 'au', motif: `L'exercice ${a} doit finir le 31/12/${a}. SkanFact Cabinet ne tient que des exercices qui suivent l'année civile : les à-nouveaux s'ouvrent au 1er janvier, et un exercice qui finit le ${fmtJour(fin)} laisserait tout ce qui suit, jusqu'au 1er janvier, hors de tout livre. À VÉRIFIER\u2060 avec le client si son exercice est décalé.` };
    }
    if (debut < `${a}-01-01`) {
      return { ok: false, champ: 'du', motif: `L'exercice ${a} ne peut pas commencer avant le 01/01/${a} : un premier exercice de plus de douze mois se reprend en deux livres, l'un par année.` };
    }
    if (debut > fin) return { ok: false, champ: 'du', motif: `L'exercice commence le ${fmtJour(debut)}, après sa fin (${fmtJour(fin)}).` };
    return { ok: true, du: debut, au: fin };
  }

  function livreVide(dossierId, annee, opts) {
    const o = opts || {};
    const a = Number(annee) || 0;
    return {
      format: LIVRE_FORMAT,
      dossier: String(dossierId || ''),
      exercice: {
        annee: a,
        du: o.du || `${a}-01-01`,
        au: o.au || `${a}-12-31`,
        clos: false, closLe: null, closPar: null, reouvertures: []
      },
      plan: Array.isArray(o.plan) ? o.plan.slice() : [],
      journaux: Array.isArray(o.journaux) ? o.journaux.slice() : JOURNAUX_PAR_DEFAUT.map(j => ({ ...j })),
      ecritures: [],
      lettrages: [],
      // Trois listes VIDES dont la forme est figée dès maintenant (SPEC-DATA-005). Elles ne se
      // remplissent qu'en 9.5.0, 9.6.0 et 9.7.0 — mais un relevé « par ligne » ne se transforme pas
      // en relevé « par compte » une fois écrit chez soixante clients.
      releves: [], immobilisations: [], declarations: [],
      // La quatrième liste, ajoutée en 9.7.0 : l'inventaire de stock de fin d'exercice. Elle ne
      // pouvait pas être une écriture — une écriture porte UN montant, un inventaire porte ce qui a
      // été compté, ligne par ligne, et un chiffre qu'on ne peut pas ouvrir se croit ou ne se croit
      // pas. Absente d'un livre écrit avant, elle vaut `[]` : aucun lecteur ancien ne s'en plaint.
      inventaires: [],
      // La cinquième, ajoutée en 9.9.0 et remplie en 9.10.0 : l'état de RÉVISION, mois par mois.
      // Elle est posée maintenant pour la même raison que les trois de la 9.2.0 — le tableau de
      // production la lit dès aujourd'hui pour dire « révisé : — » au lieu de « non », et une
      // liste dont la forme change après avoir été écrite chez soixante clients ne se rattrape
      // plus. Absente d'un livre écrit avant, elle vaut `[]`.
      revisions: [],
      // La sixième, ajoutée en 9.10.0 : les questions posées au client. Elle est dans le livre et
      // non au niveau du cabinet parce qu'une question naît d'une LIGNE : elle porte l'écriture,
      // la pièce et le compte sur lesquels elle est née, et ces trois-là n'existent que dans
      // l'exercice où ils ont été écrits. Absente d'un livre écrit avant, elle vaut `[]`.
      questions: [],
      // Les septième et huitième, ajoutées en 10.3.0 : les SALARIÉS du dossier et leurs BULLETINS.
      // Un cabinet a soixante clients dont deux utilisent SkanFact : pour les cinquante-huit autres
      // — ceux qui PAIENT — il n'existait aucun moyen de tenir la paie, alors que c'est le travail
      // mensuel le plus réclamé après la TVA. Elles vivent dans le livre de l'exercice parce qu'un
      // bulletin appartient à un mois, et que son calcul est figé comme une écriture validée.
      // Absentes d'un livre écrit avant, elles valent `[]`.
      salaries: [], bulletins: [],
      ouverture: { date: null, source: null, lignes: [] },
      audit: []
    };
  }

  // Une écriture CONTRE-PASSÉE ou supprimée ne porte plus rien (10.12.0). Quatre objets retenaient
  // son identifiant — les bulletins d'une paie, la ligne d'une dotation dans le plan d'un bien, une
  // déclaration, un inventaire — et continuaient de se dire « écrits ». Le refus disait
  // « contre-passe-la d'abord » ; une fois la contre-passation faite, il répétait la même phrase : la
  // paie ne se refaisait plus, la fiche du bien ne se corrigeait plus, la déclaration ne se
  // réécrivait plus. Trois impasses derrière un message qui promettait une sortie, trouvées en
  // complétant l'année du garage de l'exemple. Le lien se défait au moment où l'écriture cesse de
  // valoir, à UN endroit pour les quatre.
  function liensMorts(livre, mort) {
    let n = 0;
    const defaire = (o, cle, vide) => { if (o && txt(o[cle]) && mort(txt(o[cle]))) { o[cle] = vide; n++; } };
    (livre.bulletins || []).forEach(b => defaire(b, 'ecritureId', null));
    (livre.immobilisations || []).forEach(f => (f.plan || []).forEach(p => defaire(p, 'ecritureId', '')));
    (livre.declarations || []).forEach(d => defaire(d, 'ecritureId', ''));
    (livre.inventaires || []).forEach(i => defaire(i, 'ecritureId', ''));
    return n;
  }
  const libererEcriture = (livre, id) => liensMorts(livre, x => x === txt(id));
  // Ce qu'une écriture PORTE, dit en mots (10.12.0) : ce que la supprimer ou la contre-passer rendra
  // « à passer ». Une suppression nomme ce qu'elle casse (7.19.0) — et elle le dit AVANT le geste :
  // sinon la paie d'août redevient « à passer » sans que personne sache pourquoi. Les mêmes quatre
  // objets que `liensMorts`, dans le même ordre : deux listes séparées divergeraient.
  function ceQuePorte(livre, id) {
    const cible = txt(id);
    if (!cible || !livre) return [];
    const out = [];
    const moisPaie = new Set();
    (livre.bulletins || []).forEach(b => {
      if (txt(b.ecritureId) === cible) moisPaie.add(`${Number(b.annee)}-${String(Number(b.mois)).padStart(2, '0')}`);
    });
    [...moisPaie].sort().forEach(m => out.push(`la paie ${deMois(fmtMois(m))}`));
    (livre.immobilisations || []).forEach(f => (f.plan || []).forEach(p => {
      if (txt(p.ecritureId) === cible) out.push(`la dotation ${p.annee} de « ${txt(f.libelle) || 'ce bien'} »`);
    }));
    (livre.declarations || []).forEach(d => { if (txt(d.ecritureId) === cible) out.push(`la déclaration ${deMois(fmtMois(d.periode))}`); });
    (livre.inventaires || []).forEach(i => { if (txt(i.ecritureId) === cible) out.push(`l'inventaire du ${fmtJour(i.date)}`); });
    return out;
  }
  // Le geste qui LIBÈRE un objet de son écriture, selon ce qu'elle est (10.12.0) : « contre-passe-la
  // d'abord » sur une écriture encore au BROUILLARD était un conseil impossible — un brouillard ne se
  // contre-passe pas (« il se modifie »), et c'était une impasse de plus. Il se supprime.
  function gesteQuiLibere(livre, id) {
    const e = (livre.ecritures || []).find(x => x.id === txt(id));
    return e && e.statut === 'brouillard'
      // (1.387.9, issue 10, CABPAIE-35) Une virgule : la phrase qui l'accueille porte déjà son deux-points.
      ? 'elle est encore au brouillard, supprime-la d\'abord dans la Saisie'
      : 'contre-passe-la d\'abord';
  }

  const trace = (livre, qui, quoi, detail, quand) =>
    livre.audit.push({ quand: Number(quand) || 0, qui: String(qui || ''), quoi, detail: detail || '' });

  // Le plan reçoit un compte qu'il n'a pas. JAMAIS un refus silencieux : une ligne qui référence un
  // compte absent doit entrer, avec son compte marqué `import`, sinon l'écriture disparaîtrait et
  // la balance serait fausse sans que rien ne le dise (invariant 2 de SPEC-DATA-005).
  // **Un compte porte un NOM DE COMPTE, jamais le libellé d'une écriture** (9.8.5). Jusqu'à la
  // 9.8.4, `libelle` était le libellé de la ligne qui créait le compte : le 401 s'appelait
  // « Achat LOC-2026-08 — Agence Immobilière Le Lac » et le 706 « Facture FAC-2026-014 — Clinique
  // Les Jasmins ». Ça ressortait au grand livre, à la balance, au bilan, dans la colonne INTITULÉ
  // de la saisie — et le sélecteur de compte RECOPIAIT ce nom dans la ligne saisie, donc dans une
  // écriture validée, définitive. Le plan tranche d'abord ; le libellé reçu n'est qu'un repli, pour
  // un compte que le plan ne connaît pas.
  function assurerCompte(livre, compte, libelle) {
    const n = String(compte || '').trim();
    if (!n) return null;
    let c = livre.plan.find(x => x.compte === n);
    if (c) return c;
    c = { compte: n, libelle: libelleDuPlan(n) || libelle || 'Compte hors plan', nature: natureDeCompte(n), source: 'import' };
    livre.plan.push(c);
    return c;
  }

  // Ajouter une écriture : TOUJOURS en brouillard, TOUJOURS sans numéro. Il n'existe aucun chemin
  // qui écrive directement une validée — c'est ce qui garantit que tout ce qui porte un numéro est
  // passé par `validerEcriture`, donc par `ecritureValide`.
  function ajouterEcriture(livre, ecriture, qui, quand) {
    const e = {
      id: (ecriture && ecriture.id) || idEcriture(quand),
      numero: null,
      date: String((ecriture && ecriture.date) || ''),
      journal: String((ecriture && ecriture.journal) || ''),
      piece: String((ecriture && ecriture.piece) || ''),
      libelle: String((ecriture && ecriture.libelle) || ''),
      source: SOURCES_ECRITURE.includes(ecriture && ecriture.source) ? ecriture.source : 'saisie',
      mois: (ecriture && ecriture.mois) || String((ecriture && ecriture.date) || '').slice(0, 7),
      docId: (ecriture && ecriture.docId) || null,
      pieceJointe: (ecriture && ecriture.pieceJointe) || null,
      statut: 'brouillard',
      auteur: String(qui || ''),
      creeLe: Number(quand) || 0,
      valideeLe: null,
      contrepasseDe: (ecriture && ecriture.contrepasseDe) || null,
      extourneDe: (ecriture && ecriture.extourneDe) || null,
      // 9.8.0 — « cette écriture d'inventaire se défait au 1er janvier ». Le drapeau doit vivre
      // ICI : `ajouterEcriture` normalise et jette ce qu'elle ne connaît pas, exprès — la forme
      // d'une écriture est fixée, sinon chaque appelant y glisserait ses champs à lui.
      // `extourneeLe` retient que l'extourne a été posée : sans lui, elle repartirait chaque fois
      // qu'on rouvre l'exercice suivant, et la charge serait annulée deux fois.
      extourne: !!(ecriture && ecriture.extourne),
      extourneeLe: (ecriture && ecriture.extourneeLe) || null,
      lignes: (Array.isArray(ecriture && ecriture.lignes) ? ecriture.lignes : []).map(l => ({
        compte: String((l && l.compte) || '').trim(),
        tiersId: (l && l.tiersId) || null,
        // 9.8.5 — le NOM DU TIERS de la ligne. Il existait dans le CSV du paquet et se perdait ici :
        // la forme d'une ligne ne le portait pas, donc `lignesDuLivre` en inventait un à partir du
        // libellé. Conséquence, sur six écrans : le lettrage groupait par FACTURE, la balance âgée
        // rendait une ligne par pièce, le bilan étiquetait chaque rubrique du nom d'une opération.
        // C'est une décision de FORMAT (règle 9.7.0) : le test du format tombe pour le dire.
        tiers: String((l && l.tiers) || ''),
        libelle: String((l && l.libelle) || ''),
        debit: round3(Math.max(0, Number(l && l.debit) || 0)),
        credit: round3(Math.max(0, Number(l && l.credit) || 0)),
        lettre: String((l && l.lettre) || '')
      }))
    };
    e.lignes.forEach(l => assurerCompte(livre, l.compte, l.libelle));
    livre.ecritures.push(e);
    return e;
  }

  // Valider : le seul endroit où un numéro naît. Le contrôle passe AVANT l'attribution — sinon un
  // refus trouerait la numérotation, exactement le défaut que la 6.0.0 a trouvé sur `nextNumber`.
  //
  // `lot` (interne) : ce que `validerLot` a déjà calculé une fois — l'index des écritures, le plan et
  // le plus grand numéro. Sans lui, chaque validation d'un lot relisait le livre entier deux fois :
  // 2,2 s pour douze mille pièces, le processus principal muet pendant ce temps (10.14.0,
  // saturation). Le numéro reste le même : le plus grand attribué, plus un.
  function validerEcriture(livre, id, qui, quand, lot) {
    const e = lot ? lot.parId.get(id) : livre.ecritures.find(x => x.id === id);
    if (!e) return { ok: false, motif: 'Cette écriture n\'existe pas.' };
    if (e.statut !== 'brouillard') return { ok: false, motif: 'Cette écriture est déjà validée : elle se contre-passe, elle ne se revalide pas.' };
    const v = ecritureValide(e, lot ? lot.plan : livre.plan.map(c => c.compte), { valider: true });
    if (!v.ok) return { ok: false, motif: v.motif, motifs: v.motifs };
    e.numero = (lot ? lot.max : livre.ecritures.reduce((m, x) => Math.max(m, Number(x.numero) || 0), 0)) + 1;
    if (lot) lot.max = e.numero;
    e.statut = 'validee';
    e.valideeLe = Number(quand) || 0;
    trace(livre, qui, 'validation', `${e.journal} ${e.piece} n° ${e.numero}`, quand);
    return { ok: true, ecriture: e };
  }

  // Contre-passer : le MIROIR, jamais une modification ni une suppression. La date est celle du jour
  // où l'on corrige, pas celle de l'écriture d'origine — corriger en mars une écriture de janvier
  // dans un janvier déjà déclaré changerait la TVA de janvier en silence (règle 6.0.0).
  //
  // Le jour du miroir reste DANS l'exercice du livre (10.14.0), et jamais avant l'écriture qu'il
  // corrige. On corrige un exercice PASSÉ au moment où on le clôture — en février, en mars : daté du
  // jour, le miroir tombait en 2026 dans le livre de 2025, hors de toutes ses lectures, et la
  // balance, le bilan, la liasse et les à-nouveaux gardaient l'écriture « contre-passée » comme si
  // de rien n'était. Il se pose alors au dernier jour de l'exercice, là où vivent les corrections
  // d'inventaire.
  //
  // Et une exception de fond : des À-NOUVEAUX se contre-passent à LEUR date, le premier jour de
  // l'exercice. Une ouverture ne se corrige qu'au jour où elle s'ouvre : contre-passée le 25
  // septembre puis reposée au 1er janvier, elle comptait les soldes d'ouverture DEUX FOIS de janvier
  // à septembre — dans chaque balance d'un mois, chaque grand livre, chaque crédit de TVA reporté.
  // Vu à la souris, en suivant le conseil que l'écran de l'exercice donnait alors. L'argument de la
  // règle ne tient pas ici : reposer l'ouverture change janvier de toute façon.
  function dateDuMiroir(livre, e, dateIso) {
    const ex = (livre && livre.exercice) || {};
    // (1.390.481) Une période validée ne reçoit plus rien : le miroir entre au premier jour ouvert, dans l'exercice suivant si celui-ci est
    // validé en entier. La fenêtre proposait le 31/12, et le message disait ensuite « contre-passée au 01/01 ».
    const vj = txt(ex.valideJusqua), ouvert = /^\d{4}-\d{2}-\d{2}$/.test(vj) ? new Date(Date.parse(vj + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10) : '';
    if (e && e.source === 'an' && e.date) return ouvert > e.date ? ouvert : e.date;
    let d = txt(dateIso);
    if (ex.au && d > ex.au && !(ouvert > ex.au)) d = ex.au;
    if (ex.du && d && d < ex.du) d = ex.du;
    if (e && e.date && d < e.date) d = e.date;
    return ouvert > d ? ouvert : d;
  }
  // Un miroir garde TOUT ce qui situe une ligne : son compte, son tiers (l'identifiant ET le nom), son
  // libellé. Le nom se perdait depuis la 9.8.5 (la forme d'une ligne l'avait gagné, les miroirs non) :
  // la contre-passation d'un règlement client tombait « sans tiers » dans la balance auxiliaire.
  const ligneMiroir = l => ({ compte: l.compte, tiersId: l.tiersId, tiers: l.tiers, libelle: l.libelle, debit: l.credit, credit: l.debit });
  function contrepasser(livre, id, qui, dateIso, quand) {
    const e = livre.ecritures.find(x => x.id === id);
    if (!e) return { ok: false, motif: 'Cette écriture n\'existe pas.' };
    if (e.statut !== 'validee') return { ok: false, motif: 'Une écriture en brouillard se modifie : elle n\'a pas besoin d\'être contre-passée.' };
    if (livre.ecritures.some(x => x.contrepasseDe === id)) return { ok: false, motif: 'Cette écriture a déjà été contre-passée.' };
    const date = dateDuMiroir(livre, e, dateIso);
    const miroir = ajouterEcriture(livre, {
      date, journal: e.journal, piece: e.piece,
      libelle: 'Contre-passation — ' + e.libelle,
      source: e.source, mois: String(date).slice(0, 7), contrepasseDe: id,
      lignes: e.lignes.map(ligneMiroir)
    }, qui, quand);
    const r = validerEcriture(livre, miroir.id, qui, quand);
    if (!r.ok) { livre.ecritures = livre.ecritures.filter(x => x.id !== miroir.id); return r; }
    e.statut = 'contrepassee';
    const liberes = libererEcriture(livre, id);
    trace(livre, qui, 'contre-passation', `${e.journal} ${e.piece} n° ${e.numero} → n° ${miroir.numero}`, quand);
    return { ok: true, ecriture: miroir, liberes };
  }

  // Lettrer : relier des écritures d'un même compte dont la somme débit − crédit fait zéro. C'est le
  // geste qui dit « cette facture est payée par ce règlement », et la somme nulle EST la preuve.
  const LETTRES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function prochaineLettre(livre) {
    const prises = new Set((livre.lettrages || []).map(l => l.lettre));
    for (let n = 1; n < 5; n++) {
      const gen = (i) => {
        let s = '', k = i;
        for (let j = 0; j < n; j++) { s = LETTRES[k % 26] + s; k = Math.floor(k / 26); }
        return s;
      };
      for (let i = 0; i < Math.pow(26, n); i++) { const s = gen(i); if (!prises.has(s)) return s; }
    }
    return 'ZZZZ';
  }
  // (1.390.11, CABDECLARER-7) `tiers` ({ id } ou { libelle }) limite le lettrage aux lignes d'UN client, comme l'écran les
  // range : une pièce d'à-nouveaux porte chaque client sur sa ligne, et ses autres clients ne comptent pas dans la somme.
  // C'est la règle du serveur (compta.ligne_du_tiers, 0247).
  const ligneDuTiers = (l, tiers) => !tiers || (!tiers.id && tiers.libelle == null) ? true
    : tiers.id ? String(l.tiersId || '') === String(tiers.id) : !l.tiersId && String(l.tiers || '') === String(tiers.libelle || '');
  // Les lignes d'un client parmi des écritures (le pont les envoie au serveur, qui ne lettre que celles-là) : `ligneId`
  // est l'identifiant de la ligne côté serveur. Sans client : rien (toutes les lignes du compte).
  // (1.390.289) Une pièce d'à-nouveaux rouvre parfois plusieurs factures d'un MÊME client (une ligne par pièce encore due) :
  // `tiers.seules` vise, dans une écriture, les seules lignes de la paire (par leur rang) — le virement d'une facture de
  // décembre se lettre avec SA ligne, pas avec la somme des factures du client.
  const ligneRetenue = (tiers, ecritureId, i) => !(tiers && tiers.seules && Array.isArray(tiers.seules[ecritureId])) || tiers.seules[ecritureId].includes(i);
  function lignesDuTiers(livre, compte, ids, tiers) {
    if (!tiers) return {};
    const n = String(compte || '').trim(), garde = new Set(ids || []);
    const lignes = [];
    (livre.ecritures || []).forEach(e => { if (garde.has(e.id)) (e.lignes || []).forEach((l, i) => { if (l.compte === n && l.ligneId && ligneDuTiers(l, tiers) && ligneRetenue(tiers, e.id, i)) lignes.push(String(l.ligneId)); }); });
    return { lignes };
  }
  function lettrer(livre, compte, ids, lettre, qui, dateIso, tiers) {
    const n = String(compte || '').trim();
    const ecr = (ids || []).map(id => livre.ecritures.find(e => e.id === id)).filter(Boolean);
    if (ecr.length !== (ids || []).length) return { ok: false, motif: 'Une des écritures à lettrer n\'existe pas.' };
    if (ecr.length < 2) return { ok: false, motif: 'Le lettrage relie au moins deux écritures : une facture et son règlement.' };
    const lignes = [];
    ecr.forEach(e => e.lignes.forEach((l, i) => { if (l.compte === n && ligneDuTiers(l, tiers) && ligneRetenue(tiers, e.id, i)) lignes.push({ e, i, l }); }));
    if (!lignes.length) return { ok: false, motif: `Aucune de ces écritures ne touche le compte ${n}.` };
    const solde = round3(lignes.reduce((s, x) => s + x.l.debit - x.l.credit, 0));
    // La somme nulle n'est pas une formalité : un lettrage qui ne solde pas affirme qu'une facture
    // est payée alors qu'il reste quelque chose. C'est un mensonge que le grand livre propagerait.
    if (solde !== 0) return { ok: false, motif: `Ces écritures ne se soldent pas : il reste ${fmtMontant(solde)}.`, ecart: solde };
    const L = String(lettre || '').trim().toUpperCase() || prochaineLettre(livre);
    lignes.forEach(x => { x.l.lettre = L; });
    livre.lettrages.push({ lettre: L, compte: n, ecritures: ecr.map(e => e.id), le: String(dateIso || ''), par: String(qui || '') });
    return { ok: true, lettre: L };
  }
  function delettrer(livre, lettre, qui, quand) {
    const L = String(lettre || '').trim().toUpperCase();
    const avant = livre.lettrages.length;
    livre.lettrages = livre.lettrages.filter(x => x.lettre !== L);
    if (livre.lettrages.length === avant) return { ok: false, motif: 'Ce lettrage n\'existe pas.' };
    livre.ecritures.forEach(e => e.lignes.forEach(l => { if (l.lettre === L) l.lettre = ''; }));
    trace(livre, qui, 'délettrage', L, quand);
    return { ok: true };
  }

  // Les écritures du livre, aplaties en LIGNES — la matière des quatre lectures de la 9.1.0. Un
  // brouillard n'entre pas dans une balance : ce n'est pas encore de la comptabilité.
  function lignesDuLivre(livre, opts) {
    const o = opts || {};
    // Le numéro de l'écriture d'ORIGINE d'un miroir (contre-passation, extourne) : c'est le lien
    // « ↩ n° 49 » que l'écran doit pouvoir afficher (T-34). Le moteur posait trois liens et l'écran
    // n'en atteignait aucun — une donnée enregistrée et jamais affichée n'existe pas (7.21.0).
    const parId = new Map((livre.ecritures || []).map(e => [e.id, e]));
    const numeroDe = id => { const x = id && parId.get(id); return x ? (Number(x.numero) || 0) : 0; };
    return (livre.ecritures || [])
      .filter(e => o.brouillard ? true : e.statut !== 'brouillard')
      .filter(e => !o.du || (e.date >= o.du && e.date <= (o.au || '9999-12-31')))
      // Le contrat est celui d'`entreesDepuisCsv`, au champ près : `account` et `label`, pas
      // `compte` et `libelle`. C'est ce qui permet aux QUATRE lectures de la 9.1.0 de servir telles
      // quelles sur le livre — deux contrats voisins mais différents auraient obligé à réécrire la
      // balance pour le cabinet, et c'est exactement ce que ce module existe pour éviter.
      .flatMap(e => e.lignes.map(l => ({
        numero: e.numero || 0, date: e.date, journal: e.journal, piece: e.piece,
        // `tiers` est le NOM DU TIERS, pas le libellé (9.8.5). Écrire `tiers: l.libelle` — ce que
        // faisait la 9.2.0 — revenait à dire que le client d'une facture s'appelle « Facture
        // FAC-2026-014 ». Vide quand la ligne n'en porte pas : « (sans tiers) » est honnête, un
        // libellé recopié ne l'est pas.
        account: l.compte, tiers: l.tiers || '', label: l.libelle || e.libelle,
        debit: l.debit, credit: l.credit, lettre: l.lettre || '', dateLettre: l.lettre ? (l.lettreLe || '') : '',
        tiersId: l.tiersId || '', ecritureId: e.id, statut: e.statut,
        // Le libellé de PIÈCE (« Contre-passation — … ») et les liens du miroir vers son origine.
        libellePiece: e.libelle || '', mois: e.mois || '',
        // (1.309.0) L'échéance de la pièce, quand l'écriture en porte une (une vente lue du serveur) : l'échéancier et la
        // balance âgée la lisent (`echeancierDepuisLignes`) ; sans elle, une facture se rangeait selon sa date.
        echeance: e.echeance || '',
        contrepasseDe: e.contrepasseDe || '', extourneDe: e.extourneDe || '',
        origineNumero: numeroDe(e.contrepasseDe || e.extourneDe)
      })));
  }

  // ================================================================ LA SAISIE (9.3.0)
  //
  // L'écran où un comptable passe ses journées. Tout ce qui suit est PUR : les règles de la saisie
  // se prouvent sans Electron, sans disque et sans clavier.
  //
  // Ce que la 9.2.0 avait posé et qui ne bouge pas : une validée ne se modifie jamais, le numéro
  // naît à la validation, le contrôle passe AVANT l'attribution. Ce que la 9.3.0 ajoute, c'est ce
  // qu'on fait AUTOUR : modifier et supprimer un brouillard (les deux gestes qui n'existaient pas,
  // donc une saisie qu'on ne pouvait pas corriger), valider un lot, extourner, chercher, et les
  // deux mécanismes qui font gagner du temps sans jamais écrire à la place de quelqu'un — les
  // guides et les abonnements.
  //
  // Aucune de ces fonctions ne trace : c'est l'appelant qui trace, en passant `quoi` à la porte
  // d'écriture unique (`ecrireLeLivre`, 9.2.0). Deux endroits qui tracent le même geste écrivent la
  // piste d'audit en double, et une piste d'audit en double ne se lit plus.

  // Les dates, en UTC PUR (règle 5.2.3). Un jour de calendrier n'est jamais un instant : à minuit à
  // Tunis il est 23 h la veille en UTC, et toute l'arithmétique se décalerait d'un jour.
  const jourUTC = iso => new Date(String(iso) + 'T00:00:00Z');
  const isoUTC = d => d.toISOString().slice(0, 10);
  const estUnJour = iso => /^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''));

  function premierDuMoisSuivant(iso) {
    if (!estUnJour(iso)) return '';
    const d = jourUTC(iso);
    return isoUTC(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)));
  }

  // Ajouter des mois à un jour du calendrier. Le jour se GARDE et ne recule que s'il n'existe pas
  // dans le mois d'arrivée : 31 janvier + 1 mois = 28 février, pas le 3 mars.
  function ajouterMoisIso(iso, n) {
    if (!estUnJour(iso)) return '';
    const d = jourUTC(iso);
    const cible = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (Number(n) || 0), 1));
    const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
    return isoUTC(new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth(), Math.min(d.getUTCDate(), dernier))));
  }

  // Comparer sans accent : « interets » trouve « Intérêts ». `\p{M}` après une décomposition NFD,
  // parce qu'un intervalle de caractères combinants écrit en dur dans la source est illisible et
  // se fait manger par le premier éditeur qui normalise le fichier.
  // Les ligatures comme les accents (10.14.0, le jumeau de `plier` dans core.js) : « œ » ne se
  // décompose pas, et un clavier AZERTY ne le tape pas.
  const sansAccents = s => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u00e6/g, 'ae');

  // Ce qui manque pour que la pièce tombe juste. C'est le moteur du « Tab solde automatiquement » :
  // l'écran ne calcule rien lui-même, sinon sa façon d'arrondir finirait par différer de celle de
  // la validation, et une pièce soldée à l'écran serait refusée à l'enregistrement.
  function soldeDeLignes(lignes) {
    const L = Array.isArray(lignes) ? lignes : [];
    const debit = round3(L.reduce((s, l) => s + Math.max(0, num(l && l.debit)), 0));
    const credit = round3(L.reduce((s, l) => s + Math.max(0, num(l && l.credit)), 0));
    const ecart = round3(debit - credit);
    return {
      debit, credit, ecart,
      equilibre: ecart === 0,
      // Ce qu'il faut poser sur une ligne neuve. Un montant négatif CHANGE DE COLONNE (règle
      // 6.3.0) : il ne garde jamais son signe.
      solde: ecart > 0 ? { debit: 0, credit: ecart } : ecart < 0 ? { debit: round3(-ecart), credit: 0 } : { debit: 0, credit: 0 }
    };
  }

  // Les comptes qu'on PEUT proposer à la frappe (10.14.1, BANK-02) : ceux du plan du dossier, puis
  // ceux du plan de référence qu'il n'a pas encore. Un dossier qui vient de naître n'a que les
  // comptes de sa balance d'ouverture : chercher « achat » dans ce seul plan ne rendait rien, et le
  // débutant tapait un mot à la place d'un numéro. Un compte de référence est marqué `horsPlan` —
  // il entrera au plan à l'enregistrement (10.14.0), et la liste le dit. Une classe (« 6 ») ou un
  // groupe qui a des sous-comptes (« 60 ») ne s'imputent pas.
  function comptesProposables(plan) {
    const du = (Array.isArray(plan) ? plan : []).filter(c => c && c.compte && !c.desactive);
    const deja = new Set(du.map(c => String(c.compte)));
    // Un compte à deux chiffres qui n'a aucun sous-compte au plan (54 Caisse, 12 Résultat) se
    // saisit tel quel : l'écarter faisait chercher « caisse » dans le vide (10.14.1). Les classes
    // et les groupes qui ont des sous-comptes (53, 60…) restent de côté.
    const feuille = n => n.length >= 3 || (n.length === 2 && !PLAN_COMPTABLE.some(([m]) => m.length > 2 && m.startsWith(n)));
    // (1.390.220, l'essai du comptable qui garde Sage) Un compte que le plan du dossier DÉTAILLE (41100000 repris de Sage)
    // ne se propose plus aussi dans le plan de référence : « 411 » et « 41100000 Clients » côte à côte coupaient les
    // clients en deux comptes, au hasard du premier choisi.
    const detaille = n => [...deja].some(c => c.length > n.length && c.startsWith(n));
    const ref = PLAN_COMPTABLE.filter(([n]) => feuille(n) && !deja.has(n) && !detaille(n))
      .map(([compte, libelle]) => ({ compte, libelle, horsPlan: true }));
    return du.concat(ref);
  }

  // Chercher un compte par NUMÉRO ou par NOM pendant la frappe. L'ordre n'est pas décoratif : celui
  // qui tape « 411 » veut le compte 411, pas « Achats 411xx » ; celui qui tape « client » veut les
  // comptes dont le nom commence par là. Un classement au hasard rend la liste inutilisable, et on
  // retourne taper le numéro de mémoire — ce que cette liste existe précisément pour éviter.
  // `contexte` (facultatif) : le libellé de la ligne qu'on écrit — une ligne de relevé. Parmi les
  // comptes qui répondent à ce qu'on a TAPÉ, ceux que le libellé nomme aussi passent devant, et le
  // disent (`parLibelle`) : « frais » sur « FRAIS TENUE DE COMPTE » proposait 608, frais d'achat, en
  // tête — un débutant prend le premier (vu en guidant, 26/09). Le libellé ne fait jamais entrer un
  // compte que la frappe n'a pas trouvé : il classe, il ne choisit pas.
  function dansLeLibelle(numero, contexte) {
    if (!contexte) return false;
    const ctx = ' ' + sansAccents(contexte).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    return motsCourantsDe(numero).some(w => ctx.includes(' ' + w + ' '));
  }
  function comptesQuiCorrespondent(plan, q, max, contexte) {
    const terme = sansAccents(q).trim();
    const n = Math.max(1, Number(max) || 12);
    const tous = (Array.isArray(plan) ? plan : []).filter(c => c && c.compte && !c.desactive);
    // Champ vide : ce que le libellé de la ligne nomme passe devant (« PRLV STEG » → 606), puis le plan.
    // Sans ça, la liste s'ouvrait sur « 101 Capital social » en surbrillance, et Tab le prenait pour un
    // prélèvement STEG (vu en guidant un débutant, 26/09).
    if (!terme) {
      return tous.map(c => ({ c, l: dansLeLibelle(c.compte, contexte) }))
        .sort((a, b) => (b.l - a.l) || (a.c.compte < b.c.compte ? -1 : 1))
        .slice(0, n).map(x => (x.l ? { ...x.c, parLibelle: true } : x.c));
    }
    const mots = terme.split(/\s+/).filter(Boolean);
    const rang = c => {
      const numero = String(c.compte);
      const lib = sansAccents(c.libelle);
      if (numero === terme) return 0;
      if (numero.startsWith(terme)) return 1;
      if (lib.startsWith(terme)) return 2;
      if (mots.every(m => numero.includes(m) || lib.includes(m))) return 3;
      // Le mot qu'on emploie, pas celui du plan : « loyer » ne trouvait pas « Locations » (vu au
      // guide, un comptable débutant, 10.14.1). Après les numéros et les noms, jamais avant.
      const courants = motsCourantsDe(numero);
      if (courants.length && mots.every(m => courants.some(w => w.split(' ').some(x => x.startsWith(m))))) return 4;
      return -1;
    };
    return tous.map(c => ({ c, r: rang(c), l: dansLeLibelle(c.compte, contexte) })).filter(x => x.r >= 0)
      .sort((a, b) => (b.l - a.l) || a.r - b.r || (a.c.compte < b.c.compte ? -1 : 1))
      .slice(0, n).map(x => (x.l ? { ...x.c, parLibelle: true } : x.c));
  }

  // Modifier un brouillard. Le garde-fou est ici, pas dans l'écran : `modifierEcriture` est le seul
  // chemin qui touche aux lignes d'une écriture existante, et il refuse une validée. Un test relit
  // la source et exige qu'aucune autre fonction n'écrive dans `ecriture.lignes`.
  // Une écriture qu'un relevé désigne ne se modifie ni ne se supprime en douce : le rapprochement
  // pointerait un montant qui a changé, ou une écriture disparue, et il continuerait d'afficher
  // « rapproché ». Même parade que pour le lettrage — on nomme, et on dit le geste qui débloque.
  function rapprochementDe(livre, id) {
    for (const r of (livre.releves || [])) {
      for (const l of r.lignes) if (facesDuRapprochement(l.rapprochement).some(f => f.ecritureId === id)) return { releve: r, ligne: l };
    }
    return null;
  }

  // (1.299.0) Ce qui répond d'une ligne de relevé : l'écriture qu'elle désigne, et, pour une remise de chèques (une ligne
  // de la banque pour trois chèques écrits un par un), les `autres`. Chaque endroit qui compte ce qui est déjà pris lit
  // CETTE fonction : un compte qui oublierait les autres proposerait le deuxième chèque à une autre ligne, et
  // l'encaissement compterait deux fois.
  function facesDuRapprochement(r) {
    if (!r || !r.ecritureId) return [];
    return [{ ecritureId: r.ecritureId, ligne: r.ligne }].concat((Array.isArray(r.autres) ? r.autres : []).filter(a => a && a.ecritureId));
  }

  // 10.14.1 — ce que le rapprochement TIENT, c'est la ligne qu'il désigne (son compte, son montant)
  // et la date de la pièce ; pas le reste. Le refus portait sur toute l'écriture : écrire depuis le
  // relevé « PRLV STEG 214,500 » puis ventiler la TVA (606 + 4366) — le geste qu'un comptable fait
  // juste après — était refusé, alors que la ligne 532 n'avait pas bougé (vu au test humain). Rend
  // l'index que chaque ligne désignée prend dans les nouvelles lignes, ou le motif du refus.
  function rapprochementTient(livre, e, p) {
    // Un lien est l'objet qui porte `ligne` : le rapprochement lui-même, ou l'une de ses `autres` (1.299.0, une remise).
    const liens = [];
    for (const r of (livre.releves || [])) {
      for (const l of r.lignes) {
        const R0 = l.rapprochement;
        if (!R0 || !R0.ecritureId) continue;
        [R0].concat(Array.isArray(R0.autres) ? R0.autres : []).forEach(f => { if (f && f.ecritureId === e.id) liens.push(f); });
      }
    }
    if (!liens.length) return { ok: true, liens: [] };
    const refus = quoi => ({ ok: false, motif: `Cette écriture est rapprochée d'une ligne de relevé : ${quoi} change, et le rapprochement désignerait un montant qui n'est plus le même. Défais le rapprochement d'abord (onglet Banque) — ou ne change que les autres lignes : ventiler la TVA ou corriger la contrepartie reste possible.` });
    if (p.date !== undefined && String(p.date || '') !== String(e.date || '')) return refus('sa date');
    if (!Array.isArray(p.lignes)) return { ok: true, liens: liens.map(f => ({ f, i: f.ligne })) };
    const neuves = p.lignes.map(l => ({ compte: String((l && l.compte) || '').trim(), debit: round3(Math.max(0, Number(l && l.debit) || 0)), credit: round3(Math.max(0, Number(l && l.credit) || 0)) }));
    const pris = new Set();
    const places = [];
    for (const f of liens) {
      const ancienne = (e.lignes || [])[f.ligne];
      if (!ancienne) return refus('la ligne désignée');
      const pareille = j => !pris.has(j) && neuves[j] && neuves[j].compte === ancienne.compte
        && neuves[j].debit === round3(ancienne.debit || 0) && neuves[j].credit === round3(ancienne.credit || 0);
      const i = pareille(f.ligne) ? f.ligne : neuves.findIndex((_, j) => pareille(j));
      if (i < 0) return refus(`la ligne ${ancienne.compte} de ${fmtMontant(ancienne.debit || ancienne.credit || 0)}`);
      pris.add(i); places.push({ f, i });
    }
    return { ok: true, liens: places };
  }

  function modifierEcriture(livre, id, patch, quand) {
    const e = (livre.ecritures || []).find(x => x.id === id);
    if (!e) return { ok: false, motif: 'Cette écriture n\'existe pas.' };
    if (e.statut !== 'brouillard') {
      return { ok: false, motif: 'Cette écriture est validée : elle ne se modifie pas, elle se contre-passe.' };
    }
    const tient = rapprochementTient(livre, e, patch || {});
    if (!tient.ok) return { ok: false, motif: tient.motif };
    // La ligne désignée a pu changer de rang (une ligne insérée au-dessus) : le lien la suit.
    tient.liens.forEach(x => { x.f.ligne = x.i; });
    const p = patch || {};
    ['journal', 'piece', 'libelle'].forEach(k => { if (p[k] !== undefined) e[k] = String(p[k] == null ? '' : p[k]); });
    if (p.pieceJointe !== undefined) e.pieceJointe = p.pieceJointe || null;
    // Le `mois` d'une pièce venue d'un paquet est le mois du PAQUET, pas celui de sa date : c'est lui
    // que le paquet relu cherche. Changer la date d'une pièce du client (le comptable la range en
    // avril) le lui faisait perdre, et le paquet de mars reposait la pièce à côté de la corrigée.
    if (p.date !== undefined) { e.date = String(p.date || ''); if (e.source !== 'skanfact' || !e.mois) e.mois = e.date.slice(0, 7); }
    // 10.14.1 — une pièce du CLIENT reste une pièce du client. La grille renvoie `source: 'saisie'`
    // pour tout ce qu'elle enregistre : reprise dans la grille puis corrigée, une pièce venue d'un
    // paquet devenait une « saisie », le paquet relu ne la reconnaissait plus, et il reposait SA
    // version à côté — la même facture deux fois au 411 et au 706. Elle garde sa source, et la
    // correction se RETIENT (`corrigeeLe`) : c'est ce qui dit au paquet relu de ne pas l'écraser.
    if (p.source !== undefined && SOURCES_ECRITURE.includes(p.source) && e.source !== 'skanfact') e.source = p.source;
    if (Array.isArray(p.lignes)) {
      const avant = e.lignes || [];
      e.lignes = p.lignes.map(l => {
        // Le tiers de la ligne (9.8.5) se perdait ici : la forme d'une ligne l'avait gagné, cette
        // fonction non — corriger le libellé d'un règlement client le faisait tomber « sans tiers »
        // dans la balance auxiliaire. Une ligne qui ne dit rien de son tiers garde celui qu'elle
        // avait (même compte) ; une ligne qui en dit un le prend.
        const compte = String((l && l.compte) || '').trim();
        const origine = (l && l.tiers === undefined) ? avant.find(x => x.compte === compte && (x.tiers || x.tiersId)) : null;
        return {
          compte,
          tiersId: (l && l.tiersId) || (origine && origine.tiersId) || null,
          tiers: String((l && l.tiers !== undefined ? l.tiers : origine && origine.tiers) || ''),
          libelle: String((l && l.libelle) || ''),
          debit: round3(Math.max(0, Number(l && l.debit) || 0)),
          credit: round3(Math.max(0, Number(l && l.credit) || 0)),
          lettre: String((l && l.lettre) || '')
        };
      });
      e.lignes.forEach(l => assurerCompte(livre, l.compte, l.libelle));
    }
    if (e.source === 'skanfact') e.corrigeeLe = Number(quand) || e.corrigeeLe || 1;
    return { ok: true, ecriture: e };
  }

  function supprimerEcriture(livre, id) {
    const e = (livre.ecritures || []).find(x => x.id === id);
    if (!e) return { ok: false, motif: 'Cette écriture n\'existe pas.' };
    if (e.statut !== 'brouillard') {
      return { ok: false, motif: 'Une écriture validée ne se supprime pas : elle se contre-passe. C\'est ce qui fait qu\'un livre dit la vérité de ce qui a été fait.' };
    }
    if ((e.lignes || []).some(l => l.lettre)) {
      return { ok: false, motif: 'Cette écriture est lettrée : délettre d\'abord, sinon le lettrage désignerait une écriture disparue.' };
    }
    if (rapprochementDe(livre, id)) {
      return { ok: false, motif: 'Cette écriture est rapprochée d\'une ligne de relevé : défais le rapprochement d\'abord, sinon il désignerait une écriture disparue.' };
    }
    livre.ecritures = livre.ecritures.filter(x => x.id !== id);
    const liberes = libererEcriture(livre, id);
    return { ok: true, ecriture: e, liberes };
  }

  // ================================================================ L'ALLER-RETOUR PAR LE TABLEUR (10.14.1)
  //
  // Le métier réel, dit par un comptable : une entreprise qui n'a jamais tenu sa comptabilité arrive
  // avec des pièces fausses et mal rangées ; il EXPORTE tout dans Excel, corrige, ajuste, et
  // RÉIMPORTE dans son logiciel. Un logiciel qui ne rend pas la main pour ça est un logiciel qu'on
  // contourne. Deux temps, comme l'import d'un relevé (9.5.0) : on LIT et on montre ce qui entrera,
  // puis on applique — écrire dans un livre à partir d'un fichier que personne n'a regardé, non.
  //
  // Les quatre règles, et aucune ne se négocie :
  //   — rien n'est SUPPRIMÉ : une écriture du livre absente du fichier ne bouge pas. Un fichier peut
  //     n'être qu'un extrait, et un import qui efface ce qu'il ne voit pas serait une catastrophe ;
  //   — tout entre en BROUILLARD, même équilibré : le comptable relit et valide lui-même ;
  //   — une VALIDÉE ne se modifie jamais (9.2.0) : si le fichier la change, on le dit, et on propose
  //     le seul geste juste — la contre-passer et poser la version corrigée en brouillard ;
  //   — rien de ce qui pourrait se lire n'est jeté en silence : chaque ligne écartée est NOMMÉE par
  //     son numéro de ligne dans le tableur, chaque pièce refusée par sa raison.
  const jourReel = iso => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
    const d = new Date(String(iso) + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === iso;
  };
  const signatureLignes = (lignes, libellePiece) => (lignes || [])
    .map(l => [txt(l.compte), round3(num(l.debit)), round3(num(l.credit)), txt(l.libelle || libellePiece), txt(l.tiers)].join('|'))
    .sort().join('¦');

  function analyserImportEcritures(livre, texte) {
    const lu = entreesDepuisCsv(texte);
    const res = {
      ok: false, motif: '', pieces: [], ignorees: [], comptesNouveaux: [],
      colonnes: lu.colonnes || {}, sep: lu.sep, avecTiers: false,
      compte: { nouvelles: 0, brouillards: 0, validees: 0, identiques: 0, refusees: 0, desequilibrees: 0 }
    };
    if (!lu.entete) {
      res.motif = 'Ce fichier n\'a pas de colonne « Compte » : ce n\'est pas un fichier d\'écritures. La première ligne doit nommer les colonnes — Date, Journal, Pièce, Compte, Libellé, Débit, Crédit — comme dans l\'export du livre-journal.';
      return res;
    }
    const col = lu.colonnes;
    if (col.date == null) { res.motif = 'Ce fichier n\'a pas de colonne « Date » : sans elle, SkanFact ne saurait pas dans quel mois ranger chaque pièce.'; return res; }
    if (col.debit == null && col.credit == null && col.montant == null) { res.motif = 'Ce fichier n\'a ni colonne « Débit » ni colonne « Crédit » (ni « Montant » avec son « Sens ») : il n\'y a aucun montant à importer.'; return res; }
    res.avecTiers = col.tiers != null;
    (lu.ignoreesLignes || []).forEach(no => res.ignorees.push({ ligne: no, motif: 'aucun compte sur cette ligne' }));

    const ex = livre.exercice || {};
    const planAvant = new Set((livre.plan || []).map(c => c.compte));
    const nouveaux = new Set();
    // Les pièces du fichier : par NUMÉRO quand la ligne en porte un (c'est l'identité d'une validée,
    // et l'export du livre-journal l'écrit), sinon par journal, pièce et date.
    const groupes = new Map();
    lu.forEach(l => {
      const compte = txt(l.account).replace(/\s+/g, '');
      if (!/^\d{1,12}$/.test(compte)) { res.ignorees.push({ ligne: l.ligneCsv, motif: `le compte « ${txt(l.account)} » n'est pas un numéro` }); return; }
      let d = round3(num(l.debit)), c = round3(num(l.credit));
      // Un montant négatif CHANGE DE COLONNE (6.3.0) — c'est ce qu'un tableur fait écrire le plus
      // souvent (« -40 » au débit pour annuler). Une ligne qui porte les deux garde leur différence.
      if (d < 0) { c = round3(c - d); d = 0; }
      if (c < 0) { d = round3(d - c); c = 0; }
      if (d && c) { const n = round3(d - c); d = n > 0 ? n : 0; c = n < 0 ? -n : 0; }
      if (!d && !c) { res.ignorees.push({ ligne: l.ligneCsv, motif: l.sensIllisible ? `le sens « ${l.sensIllisible} » n'est ni D (débit) ni C (crédit)` : `aucun montant sur le compte ${compte}` }); return; }
      const cle = l.numero > 0 ? 'N:' + l.numero : 'P:' + cleDePiece(l);
      if (!groupes.has(cle)) {
        groupes.set(cle, { numero: l.numero > 0 ? l.numero : 0, date: l.date, journal: l.journal, piece: l.piece, libelle: '', lignes: [], lignesCsv: [] });
      }
      const g = groupes.get(cle);
      if (!g.journal && l.journal) g.journal = l.journal;
      if (!g.libelle && l.label) g.libelle = l.label;
      g.lignesCsv.push(l.ligneCsv);
      g.lignes.push({ compte, tiers: txt(l.tiers), libelle: txt(l.label), debit: d, credit: c, lettre: txt(l.lettre) });
    });
    const ecritures = livre.ecritures || [];
    const parCle = new Map();
    ecritures.forEach(e => { const k = cleDePiece(e); if (!parCle.has(k)) parCle.set(k, e); });
    const parNumero = new Map(ecritures.filter(e => e.numero).map(e => [Number(e.numero), e]));
    const dejaPris = new Set();

    groupes.forEach(g => {
      const p = {
        numero: g.numero, date: g.date, journal: txt(g.journal), piece: txt(g.piece), libelle: txt(g.libelle),
        lignes: g.lignes, lignes_csv: g.lignesCsv.slice().sort((a, b) => a - b), action: '', motif: '', cibleId: '', cibleNumero: 0
      };
      const sd = soldeDeLignes(p.lignes);
      p.debit = sd.debit; p.credit = sd.credit; p.ecart = sd.ecart;
      if (!jourReel(p.date)) { p.action = 'refusee'; p.motif = `la date « ${p.date || '(vide)'} » ne se lit pas comme un jour — écris-la JJ/MM/AAAA`; }
      else if ((ex.du && p.date < ex.du) || (ex.au && p.date > ex.au)) { p.action = 'refusee'; p.motif = `datée du ${p.date.split('-').reverse().join('/')}, hors de l'exercice ${ex.annee || ''} — importe-la dans le livre de son exercice`; }
      if (!p.action) {
        let cible = p.numero ? parNumero.get(p.numero) : null;
        if (p.numero && !cible) { p.action = 'refusee'; p.motif = `le n° ${p.numero} ne désigne aucune écriture validée de ce livre — vide la colonne « N° » pour l'importer comme une pièce nouvelle`; }
        if (!p.action && !cible) cible = parCle.get(cleDePiece(p)) || null;
        // Une pièce en brouillard dont on a changé la DATE dans le tableur : même journal, même
        // pièce, et une seule candidate — c'est la même, pas une nouvelle à côté de l'ancienne.
        if (!p.action && !cible && p.piece) {
          const memes = ecritures.filter(e => e.statut === 'brouillard' && e.journal === p.journal && e.piece === p.piece);
          if (memes.length === 1) cible = memes[0];
        }
        if (cible && dejaPris.has(cible.id)) { p.action = 'refusee'; p.motif = `deux pièces du fichier désignent la même écriture (${cible.journal} ${cible.piece || '(sans pièce)'}) — donne-leur deux références différentes`; }
        else if (cible) {
          dejaPris.add(cible.id);
          p.cibleId = cible.id; p.cibleNumero = Number(cible.numero) || 0;
          const pareil = p.date === cible.date && p.journal === txt(cible.journal) && p.piece === txt(cible.piece)
            && signatureLignes(p.lignes, p.libelle) === signatureLignes(cible.lignes, cible.libelle);
          // Un tiers que le fichier ne porte pas (colonne absente) n'est pas un changement.
          const pareilSansTiers = !res.avecTiers && p.date === cible.date && p.journal === txt(cible.journal) && p.piece === txt(cible.piece)
            && signatureLignes(p.lignes, p.libelle) === signatureLignes((cible.lignes || []).map(l => ({ ...l, tiers: '' })), cible.libelle);
          if (pareil || pareilSansTiers) p.action = 'identique';
          else if (ex.clos) { p.action = 'refusee'; p.motif = `l'exercice ${ex.annee || ''} est clôturé : rouvre-le d'abord (onglet Exercice), avec son motif`; }
          else if (cible.statut === 'contrepassee') { p.action = 'refusee'; p.motif = `l'écriture n° ${cible.numero} est déjà contre-passée : sa correction existe peut-être déjà dans le livre`; }
          else if (cible.statut === 'validee') p.action = 'validee';
          else if (rapprochementDe(livre, cible.id)) { p.action = 'refusee'; p.motif = 'ce brouillard est rapproché d\'une ligne de relevé : défais le rapprochement d\'abord (onglet Banque)'; }
          else p.action = 'brouillard';
          // Les identifiants de tiers se retrouvent par le compte et le NOM : l'export ne les porte
          // pas, et les perdre ferait tomber la ligne « sans tiers » dans la balance auxiliaire.
          p.lignes.forEach(l => {
            const o = (cible.lignes || []).find(x => x.compte === l.compte && txt(x.tiers) === l.tiers && x.tiersId);
            if (o) l.tiersId = o.tiersId;
          });
        } else if (!p.action) {
          if (ex.clos) { p.action = 'refusee'; p.motif = `l'exercice ${ex.annee || ''} est clôturé : rouvre-le d'abord (onglet Exercice), avec son motif`; }
          else p.action = 'nouvelle';
        }
      }
      if (['nouvelle', 'brouillard', 'validee'].includes(p.action) && !sd.equilibre) res.compte.desequilibrees++;
      res.compte[{ nouvelle: 'nouvelles', brouillard: 'brouillards', validee: 'validees', identique: 'identiques', refusee: 'refusees' }[p.action]]++;
      // Les comptes que l'import fera entrer au plan : seulement ceux des pièces qui ENTRENT —
      // une pièce refusée n'ajoute rien, et la nommer ici ferait croire le contraire.
      if (['nouvelle', 'brouillard', 'validee'].includes(p.action)) p.lignes.forEach(l => { if (!planAvant.has(l.compte)) nouveaux.add(l.compte); });
      res.pieces.push(p);
    });
    res.comptesNouveaux = [...nouveaux].sort();
    // Dans l'ordre du tableur : on les corrige en descendant la feuille.
    res.ignorees.sort((x, y) => x.ligne - y.ligne);
    res.ok = true;
    return res;
  }

  // Valider un LOT — un journal, un mois, ou une sélection. Chaque pièce passe par `validerEcriture`
  // une par une : c'est ce qui garantit que le contrôle reste avant l'attribution, donc qu'une pièce
  // refusée au milieu du lot ne troue pas la numérotation. Les refusées sont NOMMÉES : un lot qui
  // dirait « 12 validées » en avalant 3 refus en silence serait pire qu'un refus global.
  //
  // L'ordre est celui de la DATE puis de la saisie. Le numéro suit toujours l'ordre de validation
  // (règle 2) ; valider un lot étant UN geste, autant que ses numéros se lisent dans l'ordre du
  // journal plutôt que dans celui, invisible, où les pièces ont été tapées.
  function validerLot(livre, filtre, qui, quand) {
    const f = filtre || {};
    const ids = Array.isArray(f.ids) ? new Set(f.ids) : null;
    const cibles = (livre.ecritures || [])
      .filter(e => e.statut === 'brouillard')
      .filter(e => !f.journal || e.journal === f.journal)
      .filter(e => !f.mois || String(e.date || '').slice(0, 7) === f.mois)
      .filter(e => !ids || ids.has(e.id))
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.creeLe) || 0) - (Number(b.creeLe) || 0)));
    const validees = [], refusees = [];
    const lot = {
      parId: new Map((livre.ecritures || []).map(x => [x.id, x])),
      plan: (livre.plan || []).map(c => c.compte),
      max: (livre.ecritures || []).reduce((m, x) => Math.max(m, Number(x.numero) || 0), 0)
    };
    cibles.forEach(e => {
      const r = validerEcriture(livre, e.id, qui, quand, lot);
      if (r.ok) validees.push({ id: e.id, numero: e.numero, piece: e.piece, journal: e.journal, date: e.date });
      else refusees.push({ id: e.id, piece: e.piece, journal: e.journal, date: e.date, motif: r.motif, motifs: r.motifs || [] });
    });
    return { ok: true, candidates: cibles.length, validees, refusees };
  }

  // Extourner : le miroir au 1er du mois suivant. Ce n'est PAS une contre-passation — l'écriture
  // d'origine reste `validee` et garde sa place dans son mois. C'est le geste des charges à payer
  // et des produits à recevoir : on provisionne en fin de mois, on annule au début du suivant, et
  // les deux écritures existent vraiment.
  function extourner(livre, id, qui, quand) {
    const e = (livre.ecritures || []).find(x => x.id === id);
    if (!e) return { ok: false, motif: 'Cette écriture n\'existe pas.' };
    if (e.statut !== 'validee') return { ok: false, motif: 'On extourne une écriture validée. Un brouillard se modifie ou se supprime.' };
    if (livre.ecritures.some(x => x.extourneDe === id)) return { ok: false, motif: 'Cette écriture a déjà été extournée.' };
    // Des à-nouveaux n'ont rien à défaire au 1er février : ils OUVRENT l'exercice. Les extourner
    // effacerait le bilan d'ouverture un mois après l'avoir posé — le menu ne le propose plus, et le
    // moteur refuse pour le cas où un autre chemin le demanderait.
    if (e.source === 'an') return { ok: false, motif: 'Des à-nouveaux ne s\'extournent pas : ils ouvrent l\'exercice. Un écart avec la clôture se reprend depuis l\'exercice précédent.' };
    const date = premierDuMoisSuivant(e.date);
    if (!date) return { ok: false, motif: 'Cette écriture n\'a pas de date lisible : impossible de savoir quel est le mois suivant.' };
    // Une extourne de décembre tombe au 1er janvier, c'est-à-dire dans l'exercice SUIVANT — et un
    // livre porte un seul exercice. On le dit au lieu de la poser silencieusement au mauvais
    // endroit : une écriture de janvier rangée dans le livre de décembre fausserait les deux.
    if (date > String(livre.exercice.au)) {
      return { ok: false, motif: `L'extourne tomberait le ${fmtJour(date)}, après la fin de cet exercice (${fmtJour(livre.exercice.au)}). Elle se saisit dans le livre de l'exercice suivant — c'est là qu'elle doit vivre.` };
    }
    const miroir = ajouterEcriture(livre, {
      date, journal: e.journal, piece: e.piece,
      libelle: 'Extourne — ' + e.libelle,
      source: e.source, mois: date.slice(0, 7), extourneDe: id,
      lignes: e.lignes.map(ligneMiroir)
    }, qui, quand);
    const r = validerEcriture(livre, miroir.id, qui, quand);
    if (!r.ok) { livre.ecritures = livre.ecritures.filter(x => x.id !== miroir.id); return r; }
    trace(livre, qui, 'extourne', `${e.journal} ${e.piece} n° ${e.numero} → n° ${miroir.numero} au ${date}`, quand);
    return { ok: true, ecriture: miroir };
  }


  // Chercher dans tout le journal de l'exercice : pièce, tiers, libellé, compte, numéro, montant.
  // Un comptable cherche « le virement de 1 191 » aussi souvent que « la facture Trabelsi » — un
  // moteur qui ne saurait pas lire un montant enverrait à la liste complète, qu'on relit à la main.
  function chercherEcritures(livre, q, opts) {
    const o = opts || {};
    const terme = sansAccents(q).trim();
    const mots = terme.split(/\s+/).filter(Boolean);
    // 10.14.1 — un montant se cherche comme l'écran l'ÉCRIT : « 1 200,000 » copié de la colonne Total,
    // « 1 200 » comme la visite le propose, « 1.200,000 », « −1 200 » ou « 1 200 DT ». La lecture
    // d'avant (`^\d+(\.\d{1,3})?$`) ne connaissait ni l'espace des milliers ni l'unité : « Rien ne
    // correspond » sur une pièce qui porte exactement ce montant. Une seule porte, celle des montants.
    const nb = nombreStrict(terme.replace(/\s*(dt|tnd)\.?$/i, ''));
    const montant = nb != null && Number.isFinite(nb) ? round3(Math.abs(nb)) : null;
    // (1.347.0) Un montant tapé SANS décimales se cherche par sa partie entière : « 1846 » trouve
    // 1 846,199. Un comptable retient « à peu près 1846 », pas les millimes ; ce qu'il copie de
    // l'écran (« 1 846,199 ») reste une recherche exacte.
    const entier = montant != null && !/[.,]\d/.test(terme);
    const vaut = v => { const x = round3(v); return x === montant || (entier && x > 0 && Math.trunc(x) === montant); };
    return (livre.ecritures || [])
      .filter(e => !o.journal || e.journal === o.journal)
      .filter(e => !o.statut || e.statut === o.statut)
      .filter(e => !o.du || (e.date >= o.du && e.date <= (o.au || '9999-12-31')))
      .filter(e => {
        if (!mots.length) return true;
        const foin = sansAccents([
          e.piece, e.libelle, e.journal, e.date, e.numero == null ? '' : e.numero,
          // (1.390.385, N40) Le tiers aussi : la case l'annonçait (« Pièce, tiers, libellé… ») et il ne se trouvait pas.
          (e.lignes || []).map(l => `${l.compte} ${l.libelle} ${l.tiers || ''}`).join(' ')
        ].join(' '));
        if (mots.every(m => foin.includes(m))) return true;
        return montant != null && (e.lignes || []).some(l => vaut(l.debit) || vaut(l.credit));
      })
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (Number(b.creeLe) || 0) - (Number(a.creeLe) || 0)))
      .slice(0, Math.max(1, Number(o.max) || 200));
  }

  // ---------------------------------------------------------------- guides et abonnements
  //
  // Un GUIDE préremplit, il n'écrit pas. Un ABONNEMENT est un guide plus une périodicité, et il
  // génère EN BROUILLARD, jamais une validée d'office : un logiciel qui validerait tout seul une
  // écriture que personne n'a regardée engagerait le comptable sur des chiffres qu'il n'a pas vus.
  //
  // Ni l'un ni l'autre ne vit dans `livre.json` (format figé, SPEC-DATA-005) : les guides au niveau
  // du cabinet, les abonnements sur le dossier.

  // 10.14.1 — Le montant et le taux d'une ligne de guide se lisent comme un comptable les TAPE :
  // « 12,5 », « 1 250,000 ». `Number()` les rendait NaN, et `num` les ramenait à ZÉRO sans un mot :
  // un guide « TVA 5,5 % » posait une ligne à 0, et un loyer fixe « 1 250,000 » aussi. Ce qui ne se
  // lit pas du tout est REFUSÉ par `guideValide`, en nommant la ligne ; ici il vaut 0.
  const nombreDuGuide = v => { const n = nombreStrict(v); return Number.isFinite(n) ? n : 0; };
  function guideValide(guide) {
    const g = guide || {};
    const motifs = [];
    if (!txt(g.nom)) motifs.push('Le guide a besoin d\'un nom : c\'est lui qu\'on tape pour le retrouver.');
    if (!txt(g.journal)) motifs.push('Le journal manque : c\'est lui qui range les écritures que ce guide produira.');
    const lignes = (Array.isArray(g.lignes) ? g.lignes : []).filter(l => l && (txt(l.compte) || txt(l.libelle)));
    if (lignes.length < 2) motifs.push('Un guide a au moins deux lignes : un compte au débit, un compte au crédit.');
    lignes.forEach((l, i) => {
      if (!/^\d{1,12}$/.test(txt(l.compte))) motifs.push(`Ligne ${i + 1} : le compte doit être un numéro.`);
      if (l.sens !== 'debit' && l.sens !== 'credit') motifs.push(`Ligne ${i + 1} : il faut dire si la ligne va au débit ou au crédit.`);
      if (txt(l.montant) && !Number.isFinite(nombreStrict(l.montant))) motifs.push(`Ligne ${i + 1} : « ${txt(l.montant)} » n'est pas un montant. Écris-le en chiffres.`);
      else if (txt(l.montant) && nombreDuGuide(l.montant) < 0) motifs.push(`Ligne ${i + 1} : un montant négatif change de colonne, il ne garde pas son signe.`);
      if (txt(l.taux) && !Number.isFinite(nombreStrict(l.taux))) motifs.push(`Ligne ${i + 1} : « ${txt(l.taux)} » n'est pas un taux. Écris-le en chiffres.`);
      else if (txt(l.taux) && nombreDuGuide(l.taux) < 0) motifs.push(`Ligne ${i + 1} : un taux négatif n'existe pas.`);
      // 10.14.1 — une ligne prend son montant à UN seul endroit. `ecritureDepuisGuide` choisit dans
      // l'ordre (montant fixe, taux, base, solde) et oublie le reste sans un mot : cochée « base »
      // avec un loyer fixe, la ligne ignorait le montant tapé ; cochée « solde » avec un taux, elle
      // ignorait le taux. Un guide qui dit deux choses sur la même ligne en fait une fausse.
      const sources = [txt(l.montant) && 'un montant fixe', txt(l.taux) && 'un taux', l.base && '« base »', l.base2 && '« 2e montant »', l.solde && '« solde »'].filter(Boolean);
      if (sources.length > 1) motifs.push(`Ligne ${i + 1} : ${sources.slice(0, -1).join(', ')} et ${sources[sources.length - 1]} à la fois — une ligne prend son montant d'un seul endroit. Garde celui que tu veux.`);
    });
    const soldes = lignes.filter(l => l.solde).length;
    // (1.390.285, essai B n° 100) Le second montant tapé à la saisie (la part carte d'un Z) : une seule ligne le prend.
    if (lignes.filter(l => l.base2).length > 1) motifs.push('Une seule ligne peut prendre le 2e montant : deux lignes qui le réclament le compteraient deux fois.');
    if (soldes > 1) motifs.push('Une seule ligne peut porter le solde : deux lignes qui réclament « le reste » n\'ont pas de réponse.');
    return { ok: !motifs.length, motif: motifs[0] || '', motifs };
  }

  // Le guide appliqué. Trois façons de poser un montant sur une ligne, dans cet ordre :
  //   — `montant` fixe (un abonnement de loyer),
  //   — `taux` en pourcentage du montant de base (la TVA),
  //   — `base` : le montant de base lui-même.
  // Et `solde: true` pour la ligne qui reçoit ce qui manque. Une ligne sans rien reste à zéro : on
  // la tape. Le guide PROPOSE, il ne devine pas — c'est la règle « aucun taux écrit en dur dans un
  // calcul » (5.0.0) appliquée à la saisie : le taux vient du guide, que le comptable a réglé.
  function ecritureDepuisGuide(guide, champs) {
    const g = guide || {}, c = champs || {};
    const base = nombreDuGuide(c.montant);
    const lignes = (Array.isArray(g.lignes) ? g.lignes : []).filter(l => l && txt(l.compte)).map(l => {
      let m = 0;
      if (txt(l.montant)) m = round3(nombreDuGuide(l.montant));
      else if (txt(l.taux)) m = round3(base * nombreDuGuide(l.taux) / 100);
      else if (l.base2) m = round3(nombreDuGuide(c.montant2));
      else if (l.base) m = round3(base);
      return {
        compte: txt(l.compte), tiersId: l.tiersId || null,
        libelle: txt(l.libelle) || txt(c.libelle) || txt(g.nom),
        debit: l.sens === 'debit' ? m : 0,
        credit: l.sens === 'credit' ? m : 0,
        lettre: '',
        _solde: !!l.solde, _sens: l.sens
      };
    });
    const s = soldeDeLignes(lignes.filter(l => !l._solde));
    lignes.forEach(l => {
      if (!l._solde) return;
      // La ligne de solde reçoit ce qui manque, DANS SA COLONNE si elle en a une : un guide qui
      // dit « le crédit va en 401 » ne doit pas voir sa ligne basculer au débit sur un cas limite.
      const v = l._sens === 'debit' ? Math.max(0, s.ecart < 0 ? round3(-s.ecart) : 0) : Math.max(0, s.ecart > 0 ? s.ecart : 0);
      l.debit = l._sens === 'debit' ? (v || s.solde.debit) : 0;
      l.credit = l._sens === 'credit' ? (v || s.solde.credit) : 0;
    });
    lignes.forEach(l => { delete l._solde; delete l._sens; });
    return {
      date: txt(c.date), journal: txt(c.journal) || txt(g.journal), piece: txt(c.piece),
      libelle: txt(c.libelle) || txt(g.nom), source: 'saisie', lignes
    };
  }

  // Les occurrences d'un abonnement qui restent à générer. `faites` porte les mois DÉJÀ générés :
  // rejouer ne double donc rien, et c'est ce qui rend le geste sûr à répéter — la même règle que
  // l'import d'un paquet (9.2.0).
  function occurrencesAGenerer(abonnement, jusquA, faites) {
    const a = abonnement || {};
    const out = [];
    if (!a.actif) return out;
    if (!estUnJour(a.depuis)) return out;
    const deja = new Set(Array.isArray(faites) ? faites : (Array.isArray(a.faites) ? a.faites : []));
    const fin = estUnJour(jusquA) ? String(jusquA) : String(a.depuis);
    const pas = Math.max(1, Number(a.tousLesMois) || 1);
    let d = String(a.depuis);
    for (let garde = 0; garde < 600 && d && d <= fin; garde++) {
      if (!txt(a.jusqua) || d <= String(a.jusqua)) {
        if (!deja.has(d.slice(0, 7))) out.push(d);
      }
      d = ajouterMoisIso(d, pas);
    }
    return out;
  }

  // ---------------------------------------------------------------- les deux imports CSV
  //
  // Par NOM de colonne, jamais par position (règle 6.8.0) : un plan exporté d'un autre logiciel n'a
  // pas les mêmes colonnes ni le même ordre, et aligner à l'aveugle met des libellés dans « Débit »
  // sans que rien ne plante.
  const normEntete = s => String(s || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  // (1.390.385, N1) Un titre se reconnaît aussi sans ses petits mots, puis au singulier : « Intitulé des comptes », celui de
  // Sage, est « Intitulé compte ». Les trois formes, de la plus exacte à la plus souple.
  const PETITS_MOTS = ['de', 'du', 'des', 'le', 'la', 'les', 'l', 'd', 'n', 'no', 'num'];
  function formesDEntete(t) {
    const mots = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(m => m && !PETITS_MOTS.includes(m));
    return [normEntete(t), mots.join(''), mots.map(m => (m.length > 3 && m !== 'tiers' ? m.replace(/s$/, '') : m)).join('')];
  }
  // `souple` va à la balance, au plan et aux tiers, jamais au relevé bancaire : « Date de valeur » y deviendrait la date.
  function colonnesPar(tete, alias, souple) {
    const out = {};
    const formes = tete.map(t => (souple ? formesDEntete(t) : [normEntete(t)]));
    for (let f = 0; f < (souple ? 3 : 1); f++) {
      formes.forEach((n, i) => {
        if (f && Object.values(out).includes(i)) return;
        Object.keys(alias).forEach(k => { if (out[k] === undefined && n[f] && alias[k].includes(n[f]) && !(f && Object.values(out).includes(i))) out[k] = i; });
      });
    }
    return out;
  }

  function balanceDepuisCsv(rows) {
    const r = Array.isArray(rows) ? rows : [];
    if (!r.length) return { lignes: [], ignorees: [], motif: 'Le fichier est vide.' };
    // (1.369.0) Une balance sortie d'un autre logiciel porte souvent les MOUVEMENTS et les SOLDES côte à côte
    // (« Total débit, Total crédit, Solde débiteur, Solde créditeur ») : ce qui ouvre un livre, ce sont les soldes. On
    // les prend quand ils sont là ; sinon les deux colonnes de mouvements, et chaque compte ouvre de son solde (le
    // débit moins le crédit), jamais des deux côtés à la fois. Les titres se lisent aussi dans leur forme longue
    // (« N° de compte », « Intitulé du compte »).
    const ALIAS = {
      compte: ['compte', 'numero', 'numerodecompte', 'numerocompte', 'numcompte', 'ncompte', 'ndecompte', 'nodecompte', 'nocompte', 'code', 'comptegeneral'],
      libelle: ['libelle', 'intitule', 'nom', 'designation', 'intituleducompte', 'libelleducompte', 'intitulecompte', 'libellecompte', 'nomducompte', 'nomcompte', 'designationcompte', 'intitulecomptegeneral', 'libellecomptegeneral'],
      soldeDebit: ['soldedebit', 'debiteur', 'soldedebiteur', 'soldesdebiteurs', 'soldedebiteurs', 'soldefindebit', 'soldefinaldebit'],
      soldeCredit: ['soldecredit', 'crediteur', 'soldecrediteur', 'soldescrediteurs', 'soldecrediteurs', 'soldefincredit', 'soldefinalcredit'],
      debit: ['debit', 'totaldebit', 'mouvementdebit', 'mouvementsdebit', 'cumuldebit', 'totaldebits', 'montantdebit', 'debittnd', 'debitdt'],
      credit: ['credit', 'totalcredit', 'mouvementcredit', 'mouvementscredit', 'cumulcredit', 'totalcredits', 'montantcredit', 'credittnd', 'creditdt'],
      // (1.390.260, essai en production « Cabinet ») Une seule colonne « Solde », signée : positive au débit, négative au
      // crédit (ce qu'exportent beaucoup de logiciels). Elle était refusée ; la comptable retouchait son fichier.
      solde: ['solde', 'soldefinal', 'soldefin', 'soldenet', 'soldesigne', 'soldedecloture', 'soldecloture', 'soldeau']
    };
    const paires = c => (c.soldeDebit !== undefined && c.soldeCredit !== undefined) || (c.debit !== undefined && c.credit !== undefined) || c.solde !== undefined;
    // « Balance générale au 31/12/2025 » au-dessus du tableau : on cherche la ligne des titres (IMP-01).
    const h = ligneDEntete(r, l => { const c = colonnesPar(l, ALIAS, true); return c.compte !== undefined && paires(c); });
    const col = colonnesPar(r[h], ALIAS, true);
    if (col.compte === undefined || !paires(col)) {
      return { lignes: [], ignorees: [], motif: 'Il faut les colonnes « Compte », « Débit » et « Crédit » (ou « Solde débiteur » et « Solde créditeur », ou une seule colonne « Solde », positive au débit et négative au crédit).' };
    }
    const soldes = col.soldeDebit !== undefined && col.soldeCredit !== undefined;
    const signe = !soldes && !(col.debit !== undefined && col.credit !== undefined) && col.solde !== undefined;
    const cd = soldes ? col.soldeDebit : signe ? col.solde : col.debit, cc = soldes ? col.soldeCredit : signe ? -1 : col.credit;
    const lignes = [], ignorees = [];
    r.slice(h + 1).forEach((ligne, i) => {
      const n = String(ligne[col.compte] || '').trim();
      if (!n || ligneDeTotal(n)) return;                     // « Total général » : un total, pas un compte
      if (col.libelle !== undefined && ligneDeTotal(String(ligne[col.libelle] || '').trim()) && !/^\d/.test(n)) return;
      if (!/^\d{1,12}$/.test(n)) { ignorees.push({ ligne: ligne.no || (h + i + 2), motif: `« ${n} » n'est pas un numéro de compte`, valeur: n }); return; }
      const d = nombreDepuisCsv(ligne[cd]), c = nombreDepuisCsv(ligne[cc]);
      const solde = round3(d - c);
      if (!solde) return;                                      // un compte à zéro n'ouvre rien
      lignes.push({ compte: n, libelle: col.libelle !== undefined ? String(ligne[col.libelle] || '').trim() : '', debit: solde > 0 ? solde : 0, credit: solde < 0 ? round3(-solde) : 0 });
    });
    // (1.390.385, N1) Ce que le fichier porte et que personne n'a lu se dit : la colonne des noms se perdait en silence.
    const prises = Object.values(col), colonnesIgnorees = (r[h] || []).map(txt).filter((t, i) => t && !prises.includes(i));
    return { lignes, ignorees, motif: '', colonnesIgnorees, sansNom: col.libelle === undefined, colonnes: soldes ? 'soldes' : signe ? 'solde' : 'mouvements' };
  }

  // (1.369.0) La reprise d'une balance lue dans un tableur, d'un bloc : ses lignes d'ouverture, et ce que l'écran en dit
  // avant de changer la balance de la fenêtre (`balance`). Un sous-compte de client ou de fournisseur porte le nom de
  // ce tiers : la ligne d'ouverture le garde (lettrage, balance par tiers), comme les à-nouveaux d'un FEC.
  function repriseDepuisBalance(rows, fichier) {
    const r = balanceDepuisCsv(rows);
    if (r.motif) return { motif: r.motif };
    if (!r.lignes.length) return { motif: `« ${txt(fichier)} » ne porte aucun compte avec un solde : rien n'est repris. Vérifie que c'est bien une balance (une ligne par compte, ses colonnes « Débit » et « Crédit » ou « Solde débiteur » et « Solde créditeur »).` };
    const o = ouvertureDepuisBalance(r.lignes);
    // (1.390.220) 41100000 « Clients » est le compte COLLECTIF d'un plan à huit chiffres (Sage), pas un client : un
    // sous-compte n'est un tiers que si son numéro porte autre chose que des zéros après 411 ou 401.
    // (1.390.264, essai en production « Cabinet » n° 18) « Clients, effets à recevoir » (41110000) est un compte, pas un
    // client : un intitulé qui commence par « Clients » ou « Fournisseurs » au pluriel nomme le compte, il n'entre pas en tiers.
    o.lignes.forEach(l => { const c = txt(l.compte); if (/^(411|401)\d*[1-9]\d*$/.test(c) && l.libelle && !l.tiers && !/^(clients|fournisseurs)\b/i.test(txt(l.libelle))) l.tiers = txt(l.libelle).slice(0, 200); });
    return { motif: '', lignes: o.lignes, ignorees: r.ignorees, balance: { comptes: new Set(r.lignes.map(l => l.compte)).size, lues: r.lignes.length, colonnes: r.colonnes, colonnesIgnorees: r.colonnesIgnorees, sansNom: r.sansNom, ignorees: r.ignorees.length, gestion: o.gestion, resultat: o.resultat, compteResultat: o.compteResultat, debit: o.debit, credit: o.credit, ecart: o.ecart, lignes: o.lignes.length } };
  }

  // (1.390.220, l'essai du comptable qui garde Sage) La balance des TIERS — la « balance auxiliaire » d'un ancien logiciel,
  // un client ou un fournisseur par ligne, son compte collectif, son solde — détaille la balance d'ouverture : la ligne
  // 41100000 « Clients » devient une ligne par client (même compte, son nom en tiers), et le lettrage des factures d'avant
  // devient possible. Pure : rend les nouvelles lignes et ce qui s'est passé, que la fenêtre montre avant de les prendre.
  //   - le compte collectif vient de sa colonne, sinon du début du numéro du tiers (« 411DARJ », « 40100012 ») ;
  //   - il désigne la ligne de la balance qui porte ce numéro, ou qui le détaille (411 → 41100000), ou qu'il détaille ;
  //   - un compte déjà détaillé se redétaille (le même fichier repris deux fois ne double rien) ;
  //   - si les tiers ne font pas le solde du compte, l'écart reste sur une ligne sans tiers, et se dit : la balance ne
  //     change jamais de total.
  // (1.390.281, essai B n° 2) Le plan comptable du cabinet (Sage : « N° compte », « Intitulé ») : chaque compte avec son
  // nom, tel que le cabinet l'écrit. Rien n'est inventé : une ligne sans numéro lisible ou sans intitulé est écartée et
  // nommée, un numéro vu deux fois garde son premier intitulé.
  function planDepuisRangees(rows) {
    const r = Array.isArray(rows) ? rows : [];
    const ALIAS = {
      compte: ['compte', 'ncompte', 'numerodecompte', 'numero', 'numerocompte', 'ndecompte', 'ncomptegeneral', 'comptegeneral', 'codecompte', 'code'],
      libelle: ['intitule', 'libelle', 'intituleducompte', 'libelleducompte', 'designation', 'nom', 'nomducompte', 'intitulecompte', 'libellecompte', 'nomcompte', 'designationcompte', 'intitulecomptegeneral', 'libellecomptegeneral']
    };
    const h = ligneDEntete(r, l => { const c = colonnesPar(l, ALIAS, true); return c.compte !== undefined && c.libelle !== undefined; });
    const col = colonnesPar(r[h] || [], ALIAS, true);
    if (col.compte === undefined || col.libelle === undefined) return { motif: 'Il faut une colonne « Compte » (ou « N° compte ») et une colonne « Intitulé » (ou « Libellé ») : le numéro de chaque compte et son nom.' };
    const comptes = [], ignorees = [], vus = new Set();
    for (let i = h + 1; i < r.length; i++) {
      const c = r[i] || [], no = c.no || i + 1;
      const compte = txt(c[col.compte]).replace(/\s+/g, ''), libelle = txt(c[col.libelle]).replace(/\s+/g, ' ').slice(0, 120);
      if (!compte && !libelle) continue;
      if (!/^[0-9][0-9A-Za-z]{0,19}$/.test(compte)) { ignorees.push({ ligne: no, motif: compte ? `« ${compte.slice(0, 30)} » n'est pas un numéro de compte` : 'pas de numéro de compte' }); continue; }
      if (!libelle) { ignorees.push({ ligne: no, motif: `le compte ${compte} n'a pas d'intitulé` }); continue; }
      if (vus.has(compte)) { ignorees.push({ ligne: no, motif: `le compte ${compte} est déjà plus haut` }); continue; }
      vus.add(compte); comptes.push({ compte, libelle });
    }
    if (!comptes.length) return { motif: 'Aucun compte lisible dans ce fichier.', ignorees };
    return { motif: '', comptes, ignorees };
  }
  // (1.390.283, essai B n° 7) Le cumul des mois d'avant la mission : la balance de l'ancien logiciel arrêtée la veille du
  // premier mois tenu (le 30/09 pour une mission d'octobre), comptes de charges et de produits compris. Ce qui s'écrit est
  // l'ÉCART avec ce que le livre porte déjà à ce jour (l'ouverture, au moins) : une écriture qui tombe juste, rien d'inventé.
  function cumulAvantMission(livre, lignes, jour) {
    const j = txt(jour);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return { motif: 'Le jour du cumul manque.' };
    const L = (Array.isArray(lignes) ? lignes : []).filter(l => txt(l.compte));
    if (!L.length) return { motif: 'La balance est vide.' };
    const d0 = round3(L.reduce((t, l) => t + num(l.debit), 0)), c0 = round3(L.reduce((t, l) => t + num(l.credit), 0));
    if (d0 !== c0) return { motif: `Cette balance ne tombe pas juste : ${d0.toFixed(3)} au débit, ${c0.toFixed(3)} au crédit. Le cumul serait faux.` };
    const deja = new Map();
    ((livre && livre.ecritures) || []).forEach(e => {
      if (txt(e.date) > j || e.contrepassee) return;
      (e.lignes || []).forEach(l => { const c = txt(l.compte); deja.set(c, round3((deja.get(c) || 0) + num(l.debit) - num(l.credit))); });
    });
    const voulu = new Map();
    L.forEach(l => { const c = txt(l.compte); voulu.set(c, round3((voulu.get(c) || 0) + num(l.debit) - num(l.credit))); });
    const libelles = new Map(L.map(l => [txt(l.compte), txt(l.libelle)]));
    const out = [];
    [...new Set([...voulu.keys(), ...deja.keys()])].sort().forEach(c => {
      const ecart = round3((voulu.get(c) || 0) - (deja.get(c) || 0));
      if (ecart) out.push({ compte: c, libelle: libelles.get(c) || '', debit: ecart > 0 ? ecart : 0, credit: ecart < 0 ? round3(-ecart) : 0 });
    });
    if (!out.length) return { motif: 'Le livre porte déjà ces soldes à ce jour : il n\'y a rien à reprendre.' };
    return { motif: '', lignes: out, total: round3(out.reduce((t, l) => t + l.debit, 0)) };
  }
  // (1.390.282, essai B n° 1) Les comptes que les écritures préparées par SkanFact écrivent, rôle par rôle : le compte par
  // défaut (411, 401, 532…) cède la place au compte du cabinet qui le détaille (41100000, 40100000, 53200000…).
  // (1.390.392, N43) UNE liste, pour toute écriture que SkanFact propose (la paie y pose les siens, compta-paie.js) : le rôle, le
  // compte de SkanFact, son nom, sa famille, et les mots qui font PROPOSER un compte du plan quand aucun numéro ne correspond.
  const ROLES_DU_DOSSIER = [['clients', '411', 'Clients', 'tiers'], ['fournisseurs', '401', 'Fournisseurs', 'tiers'], ['banque', '532', 'Banque', 'tresorerie'],
    ['caisse', '54', 'Caisse', 'tresorerie', /caisse/], ['attente', '471', 'Compte d\'attente', 'tresorerie', /attente/],
    ['tvaDeductible', '4366', 'TVA déductible', 'tva', /tva.*(deduc|recup)/], ['tvaCollectee', '4367', 'TVA collectée', 'tva', /tva.*collect/],
    ['creditTva', '4364', 'Crédit de TVA à reporter', 'tva', /credit.*tva|tva.*(report|credit)/], ['tvaAPayer', '4365', 'TVA à payer', 'tva', /tva.*(payer|decaisser)/],
    ['timbre', '4368', 'Timbre fiscal', 'tva', /timbre/], ['fodec', '4369', 'FODEC collectée', 'tva', /fodec/],
    ['rsOperee', '4352', 'Retenue à la source opérée', 'tva', /retenue.*(operee|source|tiers)/], ['rsSubie', '4358', 'Retenue à la source subie', 'tva', /retenue.*(subie|imputer|recuperer)/],
    ['immobilisations', '22', 'Immobilisations', 'biens'], ['amortissements', '28', 'Amortissements', 'biens'], ['dotations', '681', 'Dotations aux amortissements', 'biens', /dotation/],
    ['vncCedee', '675', 'Valeur comptable d\'un bien cédé', 'biens', /cede|cession/], ['produitsCession', '775', 'Produit d\'une cession', 'biens', /cession/],
    ['stocks', '37', 'Stocks', 'biens', /stock/], ['variationStocks', '603', 'Variation des stocks', 'biens', /variation.*stock/],
    ['resultat', '13', 'Résultat de l\'exercice', 'cloture', /resultat/], ['reportANouveau', '12', 'Report à nouveau', 'cloture', /report/]];
  // Ce qui ne se demande pas : le relevé dit sa banque, la fiche du bien ses comptes, et des tiers ont chacun le leur.
  const ROLES_SANS_QUESTION = new Set(['clients', 'fournisseurs', 'banque', 'immobilisations', 'amortissements']);
  // Le compte que CE dossier utilise pour un rôle, et d'où il vient (une seule règle, partout) :
  //   `choisi`    — le cabinet l'a dit (`rolesCabinet`) ;
  //   `plan`      — son plan est à longueur fixe (Sage, six chiffres et plus) et un seul de ses comptes lui correspond (432100
  //                 pour 4321 ; entre 436600 et 436610, c'est 436600) ;
  //   `plusieurs` — SkanFact ne devine pas : il le demande une fois, et le retient (`aDemander`). D'ici là, le premier ;
  //   `absent`    — aucun : la racine, au format du plan (433500), ou telle qu'elle est déjà au livre (4335). Elle ne se demande
  //                 que si le plan nomme ailleurs un compte de ce rôle (437100 « TFP et FOPROLOS à payer » n'est pas sous 4335), ou
  //                 si ce compte sert déjà à un autre rôle (`pris`) ;
  //   `defaut`    — le dossier tient le plan de SkanFact.
  function compteDuDossier(livre, role) {
    const [, defaut, nom, famille, mots] = ROLES_DU_DOSSIER.find(r => r[0] === role) || [role, COMPTES_FISCAUX[role] || '', role, ''];
    const plan = ((livre && livre.plan) || []), choisi = plan.find(c => c.role === role), base = { role, nom, famille, defaut };
    if (choisi && txt(choisi.compte)) return { ...base, compte: txt(choisi.compte), source: 'choisi', candidats: [], aDemander: false };
    const L = longueurDuPlan(livre);
    if (!defaut || !L || L <= defaut.length) return { ...base, compte: defaut, source: 'defaut', candidats: [], aDemander: false };
    const aLui = c => txt(c.compte).length === L && !c.role, C = plan.filter(c => aLui(c) && txt(c.compte).startsWith(defaut)).map(c => txt(c.compte)).sort();
    const general = defaut.padEnd(L, '0'), seul = C.includes(general) ? general : C.length === 1 ? C[0] : '';
    if (seul) return { ...base, compte: seul, source: 'plan', candidats: C, aDemander: false };
    const candidats = C.length || !mots ? C : plan.filter(c => aLui(c) && txt(c.compte)[0] === defaut[0] && mots.test(sansAccents(c.libelle))).map(c => txt(c.compte)).sort();
    const racine = plan.some(c => txt(c.compte) === defaut) ? defaut : general;
    // Le compte de la racine tient déjà un autre rôle (les retenues des fournisseurs au 432100) : écrire là ferait perdre l'autre.
    const pris = C.length ? null : plan.find(c => txt(c.compte) === racine && c.role);
    return { ...base, compte: C[0] || racine, source: C.length ? 'plusieurs' : 'absent', candidats, ...(pris ? { pris: pris.role } : {}), aDemander: (candidats.length > 0 || !!pris) && !ROLES_SANS_QUESTION.has(role) };
  }
  // Ce qui se LIT d'un rôle : le début de ses comptes (`debut`), et `lit(compte)`, qui prend aussi le compte de SkanFact lui-même :
  // le 425 et le 425000 d'un dossier sont le même personnel.
  // (1.390.399) Choisir un compte dit où ÉCRIRE, pas de cesser de lire ses voisins : le 436610 retenu, un achat au 436620 sortait
  // de la déclaration (1 140 DT de trop à payer). Un compte de la racine laisse donc lire toute la racine, moins les comptes que
  // le cabinet a donnés à un autre rôle ; un compte d'ailleurs (432100 pour les retenues) se lit lui-même.
  function lecteurDuRole(livre, role) {
    const defaut = (ROLES_DU_DOSSIER.find(r => r[0] === role) || [])[1] || '', plan = (livre && livre.plan) || [], c = txt((plan.find(x => x.role === role) || {}).compte);
    const debut = !c || (defaut && c.startsWith(defaut)) ? defaut : c, autres = plan.filter(x => x.role && x.role !== role && txt(x.compte).startsWith(debut)).map(x => txt(x.compte));
    return { debut, lit: compte => { const n = txt(compte); return n === defaut || (n.startsWith(debut) && !autres.some(a => n.startsWith(a) && !(c && n.startsWith(c) && c.length > a.length))); } };
  }
  // (1.390.399) Une écriture qui déplace un solde d'un compte à l'autre du MÊME rôle, pour tous ses rôles (« Les réunir… ») : ni une
  // naissance, ni un paiement, même quand elle touche la caisse. Rend le juge d'un livre : il lit ses rôles une fois.
  function jugeDeReunion(livre) {
    const L = ROLES_DU_DOSSIER.map(([role]) => [role, lecteurDuRole(livre, role).lit]), vus = new Map();
    const roleDe = c => { if (!vus.has(c)) vus.set(c, (L.find(([, lit]) => lit(c)) || [''])[0]); return vus.get(c); };
    return e => {
      const lignes = ((e && e.lignes) || []).filter(l => txt(l.compte)), total = {};
      if (lignes.length < 2 || e.journal === 'AN') return false;
      for (const l of lignes) { const r = roleDe(txt(l.compte)); if (!r) return false; total[r] = round3((total[r] || 0) + num(l.debit) - num(l.credit)); }
      return Object.values(total).every(v => Math.abs(v) < 0.0005);
    };
  }
  // Les rôles d'un plan qu'on reprend : ceux que ses comptes disent sans question.
  function rolesDepuisPlan(comptes) {
    const L = (Array.isArray(comptes) ? comptes : []).map(c => txt(c && c.compte)).filter(Boolean), out = {};
    ROLES_DU_DOSSIER.filter(r => !['immobilisations', 'amortissements'].includes(r[0])).forEach(([role, defaut]) => {
      const C = L.filter(x => x !== defaut && x.startsWith(defaut)), c = C.find(x => /^0*$/.test(x.slice(defaut.length))) || (C.length === 1 || ROLES_SANS_QUESTION.has(role) ? C[0] : '');
      if (c) out[role] = c;
    });
    return out;
  }
  // (1.390.392, N33 et N43) Deux comptes d'un même rôle : celui que SkanFact écrivait (4366, 425, 4321…) et celui du dossier
  // (436600, 425000, 432100…). Ils restent face à face, et le bilan compte la même somme de chaque côté : 34 952,951 DT de trop
  // sur la clinique de l'essai. Les écritures validées ne bougent pas : une OD ramène le solde du premier au second.
  function comptesFaceAFace(livre, au) {
    const plan = (livre && livre.plan) || [], fin = txt(au) || txt(((livre && livre.exercice) || {}).au) || '9999';
    const paires = ROLES_DU_DOSSIER.map(([role]) => compteDuDossier(livre, role)).filter(r => (r.compte !== r.defaut || r.aDemander) && plan.some(c => txt(c.compte) === r.defaut));
    if (!paires.length) return [];
    const de = new Map(paires.map(r => [r.defaut, { solde: 0, reuni: 0, dernier: '', tiers: new Map() }])), vers = new Map(paires.map(r => [r.compte, 0])), reunie = jugeDeReunion(livre);
    ((livre && livre.ecritures) || []).forEach(e => {
      // (1.390.399) Au brouillard, seule compte l'écriture qui les réunit : une autre pièce au 471 la cachait, et chaque clic en
      // écrivait une de plus (471 créditeur de 220 et 471000 à 600, au lieu de 80 et 300).
      if (e.date > fin || (e.statut === 'brouillard' && !reunie(e))) return;
      (e.lignes || []).forEach(l => {
        const c = txt(l.compte), v = round3(num(l.debit) - num(l.credit)), d = de.get(c), t = txt(l.tiers), k = t || txt(l.tiersId);
        if (e.statut !== 'brouillard' && vers.has(c)) vers.set(c, round3(vers.get(c) + v));
        if (!d) return;
        const x = d.tiers.get(k) || { tiers: t, tiersId: l.tiersId || null, solde: 0 };
        x.solde = round3(x.solde + v); d.tiers.set(k, x);
        if (e.statut === 'brouillard') { d.reuni = round3(d.reuni + v); return; }
        d.solde = round3(d.solde + v); if (e.date > d.dernier) d.dernier = e.date;
      });
    });
    return paires.map(r => { const d = de.get(r.defaut);
      // `pose` : l'écriture qui les réunit attend déjà au brouillard (`reste` : ce qu'elle ne porte pas encore). `deTrop` : ce que
      // le bilan compte deux fois. `dernier` : le jour de la dernière écriture au compte de SkanFact.
      const v = r.compte === r.defaut ? 0 : vers.get(r.compte), reste = round3(d.solde + d.reuni);
      return { ...r, de: r.defaut, vers: r.compte, solde: d.solde, reste, soldeVers: v, dernier: d.dernier, pose: Math.abs(reste) < 0.0005, deTrop: d.solde * v < 0 ? Math.min(Math.abs(d.solde), Math.abs(v)) : 0,
        tiers: [...d.tiers.values()].filter(x => Math.abs(x.solde) >= 0.0005) }; })
      .filter(r => Math.abs(r.solde) >= 0.0005);
  }
  // Ce que le contrôle avant clôture en dit : les deux comptes, leurs montants, et ce qu'il reste à faire.
  function phraseFaceAFace(paires) {
    const cote = v => `${fmtMontant(Math.abs(v), 'DT')} au ${v > 0 ? 'débit' : 'crédit'}`, L = paires || [], aFaire = L.filter(p => !p.pose), trop = round3(aFaire.reduce((t, p) => t + p.deTrop, 0));
    if (!L.length) return '';
    if (!aFaire.length) return 'L\'écriture qui réunit les comptes en double attend au brouillard : elle compte une fois validée.';
    const dites = aFaire.slice(0, 3).map(p => `${p.nom} : ${cote(p.solde)} au ${p.de}${p.aDemander ? '' : `, ${p.soldeVers ? cote(p.soldeVers) : 'rien'} au ${p.vers}`}`).join(' ; ');
    return `${plFr(aFaire.length, 'rôle est tenu par deux comptes', 'rôles sont tenus par deux comptes')} : celui de SkanFact et celui de ce dossier. ${dites}${aFaire.length > 3 ? ` ; et ${aFaire.length - 3} de plus` : ''}.${trop ? ` Le bilan compte ${fmtMontant(trop, 'DT')} de trop de chaque côté.` : ''}`;
  }
  // L'OD qui les réunit, au brouillard, au jour donné ; un compte de tiers se déplace tiers par tiers. Rien à réunir : null.
  function ecritureDeReclassement(livre, paires, date) {
    const lignes = [];
    (paires || []).filter(p => !p.aDemander && !p.pose).forEach(p => {
      const libelle = `${p.nom} : du ${p.de} au ${p.vers}`, L = p.famille === 'tiers' ? p.tiers : [{ solde: p.reste === undefined ? p.solde : p.reste }];
      L.forEach(x => [[p.de, -x.solde], [p.vers, x.solde]].forEach(([compte, v]) => lignes.push({ compte, libelle, ...(x.tiers ? { tiers: x.tiers, tiersId: x.tiersId } : {}), debit: v > 0 ? round3(v) : 0, credit: v < 0 ? round3(-v) : 0 })));
    });
    return lignes.length ? { journal: 'OD', date, piece: 'RECLASSEMENT', libelle: 'Reclassement aux comptes du dossier', source: 'saisie', pieceJointe: null, lignes } : null;
  }
  // Le plan du cabinet posé sur un livre : ses comptes y entrent avec leur nom, et leur nom n'y est plus réécrit (source « cabinet »).
  function poserPlanCabinet(livre, plan, roles) {
    if (!livre || !Array.isArray(livre.plan)) return livre;
    Object.entries(plan && typeof plan === 'object' ? plan : {}).forEach(([n, nom]) => {
      const compte = String(n || '').trim(), libelle = String(nom || '').trim();
      if (!/^[0-9][0-9A-Za-z]{0,19}$/.test(compte) || !libelle) return;
      const c = livre.plan.find(x => x.compte === compte);
      if (c) { c.libelle = libelle; c.source = 'cabinet'; } else livre.plan.push({ compte, libelle, nature: natureDeCompte(compte), source: 'cabinet' });
    });
    // Un rôle tenu par UN compte : celui que le cabinet a choisi (compteDuRole le lit).
    Object.entries(roles && typeof roles === 'object' ? roles : {}).forEach(([role, n]) => {
      const compte = String(n || '').trim();
      if (!ROLES_DU_DOSSIER.some(r => r[0] === role) || !/^[0-9][0-9A-Za-z]{0,19}$/.test(compte)) return;
      livre.plan.forEach(x => { if (x.role === role && x.compte !== compte) delete x.role; });
      const c = livre.plan.find(x => x.compte === compte) || assurerCompte(livre, compte, (plan && plan[compte]) || '');
      if (c) c.role = role;
    });
    return livre;
  }
  // (1.390.385, N24) Les comptes que la déclaration du mois LIT, dans l'ordre où l'écran les propose au choix.
  const ROLES_DE_LA_DECLARATION = [['tvaCollectee', 'TVA collectée'], ['tvaDeductible', 'TVA déductible'], ['creditTva', 'Crédit de TVA à reporter'], ['tvaAPayer', 'TVA à payer'],
    ['timbre', 'Droit de timbre'], ['rsOperee', 'Retenue à la source opérée (à reverser)'], ['rsSubie', 'Retenue à la source subie (à imputer)'],
    ['irpp', 'IRPP retenu sur les salaires']];
  // (1.390.399) Un compte ne tient qu'UN rôle : donné à un second, il faisait perdre le premier (« IRPP, TFP, FOPROLOS » au 432100 :
  // 180 DT dans chaque case, et la question reposée à chaque bulletin). `dits` : ce qu'on vient de répondre ; `roles` : tout ce
  // que la fiche retiendra. Rend la case à montrer. Le crédit de TVA, lui, peut rester sur le compte de la TVA déductible.
  function refusCompteDejaTenu(livre, roles, dits) {
    const nu = { ...livre, plan: ((livre && livre.plan) || []).map(c => ({ ...c, role: undefined })) };
    const tenu = r => txt((roles || {})[r]) || (x => (x.source === 'plan' || x.source === 'defaut' ? x.compte : ''))(compteDuDossier(nu, r));
    const ensemble = (a, b) => ['creditTva', 'tvaDeductible'].includes(a) && ['creditTva', 'tvaDeductible'].includes(b);
    for (const [role, v] of Object.entries(dits || {})) {
      const autre = txt(v) && ROLES_DU_DOSSIER.find(([r]) => r !== role && !ensemble(r, role) && tenu(r) === txt(v));
      if (autre) return { role, motif: `Le ${txt(v)} sert déjà à « ${autre[2]} » : un compte ne tient qu'un rôle, sinon la part de chacun ne se sait plus. Donne-lui un compte à part ; s'il n'est pas encore dans ce plan, tape son numéro.` };
    }
    return null;
  }
  // (1.390.391) Ce que ce choix ne peut pas dire : un crédit cherché dans la TVA collectée (l'écran disait « enregistré » et
  // gardait le même chiffre), deux cases sur un même compte, un compte qui porte la paie ET les retenues. Rend la case à
  // montrer et pourquoi ; rien ne se devine.
  function refusComptesDeclaration(livre, roles) {
    const R = roles || {}, lu = role => txt(R[role]) || COMPTES_FISCAUX[role] || '';
    const credit = txt(R.creditTva);
    if (credit && credit.startsWith(lu('tvaCollectee'))) return { role: 'creditTva', credit, motif: `Le ${credit} est un compte de la TVA collectée : un crédit repris là ne se reporte pas. Range-le au ${compteAuPlan(livre, COMPTES_FISCAUX.creditTva)}, « crédit de TVA à reporter ».` };
    for (const [role] of ROLES_DE_LA_DECLARATION) {
      const autre = txt(R[role]) && ROLES_DE_LA_DECLARATION.find(([r]) => r !== role && lu(r) === txt(R[role]) && !(role === 'creditTva' && r === 'tvaDeductible') && !(role === 'tvaDeductible' && r === 'creditTva'));
      if (autre) return { role, motif: `Le ${txt(R[role])} sert déjà à « ${autre[1]} » : un compte ne nourrit qu'une case.` };
    }
    const { lit } = comptesDeLaDeclaration({ plan: Object.keys(R).map(role => ({ role, compte: txt(R[role]) })) });
    // Une ouverture porte tous les comptes à la fois : elle ne mêle rien (1.390.396).
    const porte = (role, tiers) => ((livre && livre.ecritures) || []).find(e => e.journal !== 'AN' && (e.lignes || []).some(l => num(l.credit) > 0 && lit(role)(l.compte)) && (e.lignes || []).some(l => tiers.test(txt(l.compte))));
    for (const [role, quoi, tiers] of [['rsOperee', 'l\'IRPP des salaires', /^(42|64)/], ['irpp', 'la retenue d\'un fournisseur', /^40/]]) {
      const e = txt(R[role]) ? porte(role, tiers) : null;
      if (e) return { role, motif: `Le ${txt(R[role])} porte aussi ${quoi} (${txt(e.piece) || txt(e.libelle)}, le ${fmtJour(e.date)}) : la part de chacun ne se devine pas. Donne un compte à part à l'un des deux.` };
    }
    return null;
  }
  // L'écriture qui range au 4364 un crédit de TVA repris au compte de la collectée : au jour donné, au journal des opérations
  // diverses. Rien à ranger : null.
  function rangementDuCredit(livre, compte, montant, date) {
    const v = round3(num(montant)), vers = compteAEcrire(livre, 'creditTva');
    if (!(v > 0)) return null;
    const cible = vers.startsWith(compteDuRole(livre, 'tvaCollectee')) ? compteAuPlan(livre, COMPTES_FISCAUX.creditTva) : vers;
    const libelle = `Crédit de TVA repris au ${compte}, rangé au ${cible}`;
    return { journal: 'OD', date, piece: 'CREDIT-TVA', libelle, source: 'saisie', pieceJointe: null,
      lignes: [{ compte: cible, libelle, debit: v, credit: 0 }, { compte: txt(compte), libelle, debit: 0, credit: v }] };
  }
  // (1.390.392) Les crédits de TVA repris au compte de la collectée que ce mois porte encore : ce qui en reste à ranger, une
  // fois comptés les rangements qu'il ne voit pas (au brouillard, ou datés d'après lui). La page de janvier redemandait un
  // crédit rangé le 1er février : le second clic le comptait deux fois.
  function creditsRepris(livre, decl) {
    const { comptes, au } = decl || {};
    return ((decl && decl.comptesNonLus) || []).filter(x => x.ouverture).map(x => {
      const porte = round3(x.debit - x.credit), sur = e => round3((e.lignes || []).filter(l => txt(l.compte) === x.compte).reduce((t, l) => t + num(l.credit) - num(l.debit), 0));
      const apres = (livre.ecritures || []).filter(e => (e.statut === 'brouillard' || e.date > au) && e.journal !== 'AN' && !estEcritureDeclaration(e, comptes) && estVirementDeTva(e, comptes) && sur(e));
      const range = Math.min(porte, Math.max(0, round3(apres.reduce((t, e) => t + sur(e), 0))));
      const poses = range ? apres.filter(e => sur(e) > 0 && e.statut !== 'contrepassee') : [];
      return { compte: x.compte, libelle: x.libelle, montant: round3(porte - range), cible: rangementDuCredit(livre, x.compte, porte, '').lignes[0].compte,
        range, le: poses.map(e => txt(e.date)).sort().pop() || '', auBrouillard: poses.some(e => e.statut === 'brouillard') };
    });
  }
  function detailParTiers(rows, lignes, fichier) {
    const r = Array.isArray(rows) ? rows : [];
    const L = (Array.isArray(lignes) ? lignes : []).filter(l => txt(l.compte));
    if (!L.length) return { motif: 'La balance de la fenêtre est vide : reprends d\'abord la balance générale, puis détaille-la par tiers.' };
    const ALIAS = {
      tiers: ['tiers', 'comptetiers', 'ncomptetiers', 'numerotiers', 'codetiers', 'ntiers', 'compteauxiliaire', 'auxiliaire', 'numeroauxiliaire', 'codeauxiliaire', 'ncompteauxiliaire', 'codeclient', 'codefournisseur', 'numerodetiers'],
      nom: ['intitule', 'libelle', 'nom', 'raisonsociale', 'designation', 'nomdutiers', 'intituledutiers', 'intituletiers', 'intituleducompte', 'libelleducompte'],
      collectif: ['collectif', 'comptecollectif', 'compteprincipal', 'comptegeneral', 'general', 'collectiftiers'],
      soldeDebit: ['soldedebit', 'debiteur', 'soldedebiteur', 'soldesdebiteurs', 'soldedebiteurs', 'soldefindebit', 'soldefinaldebit'],
      soldeCredit: ['soldecredit', 'crediteur', 'soldecrediteur', 'soldescrediteurs', 'soldecrediteurs', 'soldefincredit', 'soldefinalcredit'],
      debit: ['debit', 'totaldebit', 'mouvementdebit', 'mouvementsdebit', 'cumuldebit', 'totaldebits', 'montantdebit', 'debittnd', 'debitdt'],
      credit: ['credit', 'totalcredit', 'mouvementcredit', 'mouvementscredit', 'cumulcredit', 'totalcredits', 'montantcredit', 'credittnd', 'creditdt']
    };
    const paires = c => (c.soldeDebit !== undefined && c.soldeCredit !== undefined) || (c.debit !== undefined && c.credit !== undefined);
    // « Compte » seul : le numéro du tiers quand aucune colonne ne s'appelle « Tiers », son compte collectif sinon.
    const GENERIQUES = ['compte', 'ncompte', 'numerodecompte', 'numero', 'numerocompte'];
    const colonnes = l => {
      const c = colonnesPar(l, ALIAS, true);
      const g = (l || []).findIndex((t, i) => !Object.values(c).includes(i) && formesDEntete(t).some(f => GENERIQUES.includes(f)));
      if (g >= 0 && c.tiers === undefined) c.tiers = g;
      else if (g >= 0 && c.collectif === undefined && g !== c.tiers) c.collectif = g;
      return c;
    };
    const h = ligneDEntete(r, l => { const c = colonnes(l); return c.tiers !== undefined && paires(c); });
    const col = colonnes(r[h] || []);
    if (col.tiers === undefined || !paires(col)) return { motif: 'Il faut les colonnes « Tiers » (ou « Compte »), « Débit » et « Crédit » (ou « Solde débiteur » et « Solde créditeur »).' };
    const soldes = col.soldeDebit !== undefined && col.soldeCredit !== undefined;
    const cd = soldes ? col.soldeDebit : col.debit, cc = soldes ? col.soldeCredit : col.credit;
    const ignorees = [];
    const parCompte = new Map();     // compte de la balance → [{ tiers, solde }]
    const cible = collectif => {
      const n = txt(collectif);
      const exacts = L.filter(l => txt(l.compte) === n);
      if (exacts.length) return txt(exacts[0].compte);
      const proches = [...new Set(L.map(l => txt(l.compte)).filter(c => c.startsWith(n) || n.startsWith(c)).filter(c => /^4/.test(c)))];
      return proches.length === 1 ? proches[0] : null;
    };
    r.slice(h + 1).forEach((ligne, i) => {
      const no = ligne.no || (h + i + 2);
      const code = txt(ligne[col.tiers]);
      const nom = col.nom !== undefined ? txt(ligne[col.nom]) : '';
      if (!code && !nom) return;
      if (ligneDeTotal(code) || (nom && ligneDeTotal(nom) && !code)) return;
      const solde = round3(nombreDepuisCsv(ligne[cd]) - nombreDepuisCsv(ligne[cc]));
      if (!solde) return;
      const coll = col.collectif !== undefined && txt(ligne[col.collectif]) ? txt(ligne[col.collectif]).replace(/\s/g, '') : ((/^(4\d{2})/.exec(code) || [])[1] || '');
      if (!coll) { ignorees.push({ ligne: no, motif: `« ${nom || code} » : son compte collectif (411, 401…) n'est ni dans une colonne « Compte collectif », ni au début de son numéro`, valeur: code }); return; }
      const compte = cible(coll);
      if (!compte) { ignorees.push({ ligne: no, motif: `« ${nom || code} » : la balance de la fenêtre n'a pas de compte ${coll}`, valeur: code }); return; }
      if (!parCompte.has(compte)) parCompte.set(compte, []);
      // (1.390.275, l'essai du comptable qui garde Sage, n° 3 et 4) Le code du tiers dans l'ancien logiciel se garde à côté
      // de son nom : le FEC le reprend en compte auxiliaire, au lieu d'en fabriquer un (411NOM) que Sage ne connaît pas.
      parCompte.get(compte).push({ tiers: (nom || code).slice(0, 200), code: nom && code && code !== nom ? code.replace(/\s+/g, '').slice(0, 40) : '', solde });
    });
    if (!parCompte.size) return { motif: `« ${txt(fichier)} » ne détaille aucun compte de la balance de la fenêtre.${ignorees.length ? ' ' + ignorees.slice(0, 3).map(x => x.motif).join(' ; ') + '.' : ''}` };
    const comptes = [];
    const out = [];
    const fait = new Set();
    L.forEach(l => {
      const c = txt(l.compte);
      if (!parCompte.has(c)) { out.push({ ...l }); return; }
      if (fait.has(c)) return;
      fait.add(c);
      const memes = L.filter(x => txt(x.compte) === c);
      const total = round3(memes.reduce((a, x) => a + (Number(x.debit) || 0) - (Number(x.credit) || 0), 0));
      const libelle = txt((memes.find(x => !txt(x.tiers)) || memes[0]).libelle);
      const tiers = parCompte.get(c);
      const detail = round3(tiers.reduce((a, t) => a + t.solde, 0));
      tiers.forEach(t => out.push({ compte: c, libelle: t.tiers, tiers: t.tiers, debit: t.solde > 0 ? t.solde : 0, credit: t.solde < 0 ? round3(-t.solde) : 0 }));
      const ecart = round3(total - detail);
      if (ecart) out.push({ compte: c, libelle: libelle || 'Reste non détaillé', debit: ecart > 0 ? ecart : 0, credit: ecart < 0 ? round3(-ecart) : 0 });
      comptes.push({ compte: c, libelle, tiers: tiers.length, total, detail, ecart });
    });
    const codes = {};
    parCompte.forEach(T => T.forEach(t => { if (t.code && /^[0-9A-Za-z._-]{1,40}$/.test(t.code)) codes[t.tiers] = t.code; }));
    return { motif: '', lignes: out, ignorees, codes, rapport: { fichier: txt(fichier), colonnes: soldes ? 'soldes' : 'mouvements', comptes, tiers: comptes.reduce((a, x) => a + x.tiers, 0), codes: Object.keys(codes).length } };
  }

  // (1.369.0) Une balance de fin d'exercice, sortie avant l'affectation du résultat, porte encore les comptes de charges
  // et de produits (classes 6 et 7). Ils n'ouvrent pas l'exercice suivant : leur net est le résultat, qui se reporte au
  // compte de résultat (13), exactement comme la clôture le fait (`anouveauxDe`). Pure : rend les lignes d'ouverture et
  // ce qui a été replié, pour que la fenêtre le dise avant de changer la balance.
  function ouvertureDepuisBalance(lignes, o) {
    const L = Array.isArray(lignes) ? lignes : [], compteResultat = txt(o && o.compteResultat) || compteDuDossier({ plan: L.map(l => ({ compte: txt(l.compte), libelle: txt(l.libelle) })) }, 'resultat').compte;
    let gestion = 0, charges = 0, produits = 0, nb = 0;
    const out = [];
    L.forEach(l => {
      const c = txt(l.compte).charAt(0);
      if (c === '6' || c === '7') {
        const solde = round3((Number(l.debit) || 0) - (Number(l.credit) || 0));
        gestion = round3(gestion + solde); nb++;
        if (c === '6') charges = round3(charges + solde); else produits = round3(produits - solde);
        return;
      }
      out.push({ ...l });
    });
    const resultat = round3(-gestion);                          // un bénéfice est créditeur
    if (nb && resultat) {
      const deja = out.find(l => txt(l.compte) === compteResultat);
      const net = round3((deja ? (Number(deja.credit) || 0) - (Number(deja.debit) || 0) : 0) + resultat);
      const ligne = { compte: compteResultat, libelle: deja && deja.libelle || 'Résultat de l\'exercice', debit: net < 0 ? round3(-net) : 0, credit: net > 0 ? net : 0 };
      if (deja) Object.assign(deja, ligne); else out.push(ligne);
    }
    const debit = round3(out.reduce((t, l) => t + (Number(l.debit) || 0), 0)), credit = round3(out.reduce((t, l) => t + (Number(l.credit) || 0), 0));
    return { lignes: out.filter(l => (Number(l.debit) || 0) || (Number(l.credit) || 0)), gestion: nb, charges, produits, resultat, compteResultat, debit, credit, ecart: round3(debit - credit) };
  }

  const RELEVE_JOURS = 3;          // ± n jours pour apparier une date — réglable, À VÉRIFIER

  const ALIAS_RELEVE = {
    date: ['date', 'dateoperation', 'dateopration', 'dateop', 'datevaleur', 'jour', 'dateecriture', 'datecriture'],
    libelle: ['libelle', 'libell', 'libelleoperation', 'intitule', 'intitul', 'description', 'motif', 'operation', 'oprtion', 'nature', 'detail'],
    montant: ['montant', 'mouvement', 'somme', 'amount'],
    debit: ['debit', 'dbit', 'retrait', 'sortie', 'depense', 'dpense', 'montantdebit', 'debittnd', 'debitdt'], // (1.390.385, N14)
    credit: ['credit', 'crdit', 'versement', 'entree', 'entre', 'recette', 'montantcredit', 'credittnd', 'creditdt'],
    reference: ['reference', 'rfrence', 'ref', 'numero', 'numro', 'piece', 'pice', 'numoperation'],
    solde: ['solde', 'soldedt', 'soldetnd', 'soldecourant', 'soldeprogressif', 'soldecumule', 'soldecumul', 'soldeapresoperation', 'soldeaprsopration', 'soldeapres', 'soldeaprs', 'nouveausolde', 'balance'] // (1.390.399)
  };

  // L'association devinée : ce que l'écran propose avant que le comptable la corrige. Elle rend
  // AUSSI ce qu'elle n'a pas trouvé — un assistant qui ne dit pas ce qui lui manque ne sert à rien.
  function colonnesReleve(tete) {
    const col = colonnesPar(Array.isArray(tete) ? tete : [], ALIAS_RELEVE);
    const manque = [];
    if (col.date === undefined) manque.push('date');
    if (col.libelle === undefined) manque.push('libelle');
    if (col.montant === undefined && (col.debit === undefined || col.credit === undefined)) manque.push('montant');
    return { colonnes: col, manque, entetes: (tete || []).map(t => txt(t)) };
  }

  // Une ligne de relevé qui n'est pas un MOUVEMENT : « Solde initial », « Nouveau solde », « Total
  // des mouvements ». Les compter comme des mouvements fausserait tout le relevé — un solde de
  // 5 000 lu comme un versement, un total qui double chaque colonne. On les reconnaît au mot qui
  // COMMENCE la ligne, et « solde » seulement suivi d'un mot de solde : « SOLDE FACTURE 123 » est un
  // vrai mouvement, un règlement qui solde une facture.
  const motsLigne = v => String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const SUITE_SOLDE = /^(initial|final|au|du|a|debut|de debut|fin|de fin|precedent|anterieur|reporte|report|crediteur|debiteur|disponible|comptable|d ouverture|de cloture|actuel|en date|nouveau|de depart)\b/;
  function ligneDeSolde(texte) {
    const t = motsLigne(texte);
    const m = /^(ancien |nouveau |nouvel )?solde(?: (.*))?$/.exec(t);
    return !!m && (!!m[1] || !m[2] || SUITE_SOLDE.test(m[2]));
  }
  function ligneDeTotal(texte) { return /^(sous )?totale?s?\b|^totaux\b/.test(motsLigne(texte)); }
  // Un montant écrit dans une cellule, et SEULEMENT un montant : la date d'un « Solde au 31/10/2026 »
  // n'en est pas un (lue par `nombreDepuisCsv`, elle donnait 31 102 026).
  function celluleMontant(v) {
    const s = txt(v);
    if (!/\d/.test(s) || /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(s)) return null;
    const m = /^([+\-−]?)\s*([\d\s  .,]+?)\s*(dt|tnd|d|db|c|cr)?\s*([+\-−]?)$/i.exec(s);
    if (!m) return null;
    let n = nombreDepuisCsv(m[2]);
    const signe = (m[1] || m[4] || '').replace('−', '-');
    const suffixe = (m[3] || '').toLowerCase();
    if (signe === '-' || suffixe === 'd' || suffixe === 'db') n = -n;
    return round3(n);
  }
  // Le solde que porte une ligne « Solde… » : dans la colonne Débit, il est débiteur (négatif pour la
  // banque, c'est un découvert) ; dans Crédit ou Montant, tel qu'il est écrit ; sinon, le montant
  // qu'on trouve ailleurs sur la ligne.
  function montantDeSolde(l, col) {
    const lu = k => (col[k] !== undefined ? celluleMontant(l[col[k]]) : null);
    const d = lu('debit'), c = lu('credit'), m = lu('montant');
    if (d) return -Math.abs(d);
    if (c) return Math.abs(c);
    if (m) return m;
    for (let i = l.length - 1; i >= 0; i--) {
      if (i === col.date || i === col.libelle) continue;
      const v = celluleMontant(l[i]);
      if (v) return v;
    }
    return null;
  }

  // Le signe est celui de la BANQUE : un crédit bancaire (l'argent entre) est positif, un débit
  // négatif. C'est le seul endroit du livre où un montant porte un signe, et c'est voulu : un
  // relevé se relit à côté de son original papier, et l'inverser rendrait la comparaison
  // impossible. La conversion en débit/crédit comptable se fait au rapprochement, pas ici.
  //
  // 10.14.1 (IMP-01) — un relevé tel que la banque l'exporte : des lignes de présentation au-dessus
  // du tableau (la ligne des TITRES se cherche), et des lignes de solde et de total dedans ou autour.
  // Les soldes que la banque écrit sont RENDUS (`soldes`) : c'est exactement ce que la fenêtre
  // demandait de recopier du relevé papier. Les totaux ne sont ni des mouvements ni des soldes.
  // (1.390.399, Skander) Le solde que la banque écrit à côté de chaque opération, dans une colonne : celui de la dernière est le
  // solde final, et le départ se déduit de la première. Un relevé exporté du plus récent au plus ancien se lit dans l'autre sens ;
  // d'un seul jour, c'est l'enchaînement qui dit le sens. Un solde qui ne suit pas ses mouvements, ou une dernière opération
  // sans solde : on ne devine pas, la personne le recopie.
  function soldesDeColonne(lignes, soldes) {
    const lire = (L, S) => {
      const k = L.map((l, i) => (S[i] == null ? -1 : i)).filter(i => i >= 0), n = k.length;
      if (!n) return { suit: false, debut: null, fin: null };
      const somme = (i, j) => L.slice(i, j).reduce((t, l) => round3(t + l.montant), 0);
      const tient = j => n < 2 || Math.abs(round3(S[k[j - 1]] + somme(k[j - 1] + 1, k[j] + 1) - S[k[j]])) < 0.0015;
      const fin = k[n - 1] === L.length - 1 && tient(n - 1) ? S[k[n - 1]] : null;
      return { suit: tient(n - 1), debut: tient(1) ? round3(S[k[0]] - somme(0, k[0] + 1)) : null, fin, ...(fin == null ? {} : { finLe: L[L.length - 1].date }) };
    };
    const envers = () => lire(lignes.slice().reverse(), soldes.slice().reverse());
    const a = (lignes[0] || {}).date, z = (lignes[lignes.length - 1] || {}).date;
    if (a > z) return envers();
    const r = lire(lignes, soldes), e = a === z && !r.suit ? envers() : r;
    return e.suit ? e : r;
  }
  function releveDepuisCsv(rows, assoc) {
    const r = (Array.isArray(rows) ? rows : []).filter(l => Array.isArray(l) && l.some(c => txt(c)));
    if (!r.length) return { lignes: [], ignorees: [], colonnes: {}, soldes: { debut: null, fin: null }, motif: 'Le fichier est vide.' };
    const h = ligneDEntete(r, l => {
      const c = colonnesReleve(l).colonnes;
      return c.date !== undefined && (c.montant !== undefined || c.debit !== undefined || c.credit !== undefined);
    });
    const devine = colonnesReleve(r[h]);
    const col = (assoc && Object.keys(assoc).length) ? assoc : devine.colonnes;
    const aDate = col.date !== undefined, aLib = col.libelle !== undefined;
    const aMontant = col.montant !== undefined;
    const aDC = col.debit !== undefined && col.credit !== undefined;
    if (!aDate || !aLib || (!aMontant && !aDC)) {
      return {
        lignes: [], ignorees: [], colonnes: col, entetes: devine.entetes, manque: devine.manque, ligneTitres: (r[h] && r[h].no) || h + 1,
        soldes: { debut: null, fin: null },
        motif: 'Ce fichier n\'a pas les colonnes attendues : il faut une date, un libellé, et un montant (ou un débit et un crédit). Associe-les à la main, je retiendrai l\'association pour cette banque.'
      };
    }
    const lignes = [], ignorees = [], soldesLus = [], aCote = [];
    const iSolde = col.solde !== undefined ? col.solde : devine.colonnes.solde;
    let totaux = 0, sansJour = 0;
    // Une rangée « Solde… » au-dessus des titres (le résumé de la banque) compte aussi.
    const estSolde = l => ligneDeSolde(l[col.libelle]) || l.some(c => ligneDeSolde(c));
    r.slice(0, h).forEach(l => {
      if (estSolde(l)) { const v = montantDeSolde(l, col); if (v != null) soldesLus.push({ rang: -1, texte: motsLigne(l.join(' ')), montant: v }); }
    });
    r.slice(h + 1).forEach((l, i) => {
      const no = l.no || (h + i + 2);
      if (estSolde(l)) {
        const v = montantDeSolde(l, col);
        if (v != null) soldesLus.push({ rang: lignes.length, texte: motsLigne(l.join(' ')), montant: v });
        return;
      }
      if (ligneDeTotal(l[col.libelle]) || ligneDeTotal(l[col.date]) || ligneDeTotal(l.find(c => txt(c)))) { totaux++; return; }
      const date = dateDepuisCsv(l[col.date]);
      const libelle = txt(l[col.libelle]);
      const montant = aMontant
        ? round3(nombreDepuisCsv(l[col.montant]))
        : round3(nombreDepuisCsv(l[col.credit]) - nombreDepuisCsv(l[col.debit]));
      // (1.384.3, issue 11, CABSAISIE-18) un jour qui n'existe pas — « 32/13/2026 » — n'est pas une date : la
      // ligne est illisible, elle ne donne pas un mouvement « du 32/13 ».
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !jourQuiExiste(date)) { ignorees.push({ ligne: no, motif: `date illisible (« ${txt(l[col.date]).slice(0, 20)} »)` }); if (montant) sansJour++; return; }
      if (!montant) { ignorees.push({ ligne: no, motif: 'montant nul ou illisible' }); return; }
      lignes.push({
        id: '', date, libelle, montant,
        reference: col.reference !== undefined ? txt(l[col.reference]) : '',
        rapprochement: { niveau: 'aucun', ecritureId: '', ligne: -1, le: '', par: '' },
        ecritureId: ''
      });
      aCote.push(iSolde === undefined ? null : celluleMontant(l[iSolde]));
    });
    // Début ou fin : le mot le dit (« initial », « nouveau »…) ; sinon la PLACE — avant le premier
    // mouvement c'est le départ, après le dernier c'est l'arrivée.
    const soldes = { debut: null, fin: null };
    soldesLus.forEach(s => {
      const debut = /initial|debut|depart|precedent|anterieur|ancien|report|ouverture/.test(s.texte);
      const fin = /final|\bfin\b|nouveau|nouvel|cloture|actuel/.test(s.texte);
      if (debut && !fin) { if (soldes.debut == null) soldes.debut = s.montant; return; }
      if (fin && !debut) { soldes.fin = s.montant; return; }
      if (s.rang <= 0 && soldes.debut == null) soldes.debut = s.montant;
      else if (s.rang >= lignes.length) soldes.fin = s.montant;
    });
    // Une ligne « Solde final » écrite par la banque passe avant sa colonne ; une opération sans jour lisible, et la colonne ne dit
    // plus rien : la dernière opération est peut-être celle-là.
    const dits = soldesDeColonne(lignes, sansJour ? [] : aCote);
    if (soldes.debut == null) soldes.debut = dits.debut;
    if (soldes.fin == null && dits.fin != null) { soldes.fin = dits.fin; soldes.finLe = dits.finLe; }
    // Aucune ligne lisible : ce fichier n'est pas un relevé — le dire, plutôt qu'un aperçu vide sous des coches.
    const motif = !lignes.length && ignorees.length
      ? 'Ce fichier n\'est pas un relevé : aucune de ses lignes ne porte une date et un montant lisibles.' : '';
    return { lignes, ignorees, totaux, colonnes: col, entetes: devine.entetes, ligneTitres: (r[h] && r[h].no) || h + 1, soldes, motif };
  }

  // Le contrôle qui décide si un relevé entre : `soldeDebut + Σ montants = soldeFin`. Un relevé
  // dont la somme ne tombe pas juste a perdu des lignes — au découpage, au copier-coller, ou parce
  // qu'une page manque. L'importer quand même ferait un rapprochement faux que personne ne
  // saurait expliquer trois mois plus tard, d'où le refus AVEC l'écart (ERR-CAB-040).
  function releveValide(releve) {
    const R = releve || {};
    const L = Array.isArray(R.lignes) ? R.lignes : [];
    if (!txt(R.compte)) return { ok: false, motif: 'Choisis le compte bancaire de ce relevé avant de l\'importer : il ne se devine pas.' };
    if (!L.length) return { ok: false, motif: 'Ce relevé ne porte aucune ligne lisible.' };
    const somme = round3(L.reduce((s, l) => s + num(l.montant), 0));
    const attendu = round3(num(R.soldeDebut) + somme);
    const ecart = round3(attendu - num(R.soldeFin));
    if (ecart !== 0) {
      return {
        ok: false, ecart,
        motif: `Ce relevé ne se boucle pas : ${fmtMontant(num(R.soldeDebut))} au départ, ${fmtMontant(somme)} de mouvements, cela fait ${fmtMontant(attendu)} — et le relevé annonce ${fmtMontant(num(R.soldeFin))}. Il manque ${fmtMontant(Math.abs(ecart))} : il manque des lignes, ou le solde de fin n'est pas le bon.`
      };
    }
    return { ok: true, motif: '', somme };
  }

  // Le même fichier, déjà dans le livre. Deux fois le même fichier, c'est deux fois les mêmes
  // mouvements : le rapprochement trouverait deux lignes pour chaque écriture et n'en
  // rapprocherait plus aucune avec certitude. Exposée à part pour que l'écran puisse le dire DÈS
  // que le fichier est choisi — l'empreinte est connue à la lecture, avant toute saisie de solde.
  function releveDejaImporte(livre, empreinte) {
    const emp = txt(empreinte);
    if (!emp) return null;
    return ((livre && livre.releves) || []).find(x => txt(x.empreinte) === emp) || null;
  }

  function ajouterReleve(livre, releve, qui, quand) {
    livre.releves = Array.isArray(livre.releves) ? livre.releves : [];
    const emp = txt((releve || {}).empreinte);
    // Le doublon se juge AVANT le bouclage (T-08). Il est une propriété du fichier, connue avant
    // toute saisie ; reprocher d'abord les soldes envoyait le comptable chercher dans un relevé
    // papier une information qui ne servait à rien, pour apprendre dix minutes plus tard que
    // l'import n'aurait de toute façon pas eu lieu. Deux refus pour une situation, le premier faux.
    const deja = releveDejaImporte(livre, emp);
    if (deja) {
      return { ok: false, deja: true, motif: `Ce fichier a déjà été importé le ${txt(deja.importeLe).slice(0, 10) || '(date inconnue)'} (${txt(deja.du)} → ${txt(deja.au)}).` };
    }
    const v = releveValide(releve);
    if (!v.ok) return { ok: false, motif: v.motif, ecart: v.ecart };
    const id = 'REL-' + (livre.releves.length + 1) + '-' + String(quand || 0);
    const R = {
      id,
      compte: txt(releve.compte),
      banque: txt(releve.banque),
      du: txt(releve.du) || (releve.lignes[0] || {}).date || '',
      au: txt(releve.au) || (releve.lignes[releve.lignes.length - 1] || {}).date || '',
      soldeDebut: round3(num(releve.soldeDebut)),
      soldeFin: round3(num(releve.soldeFin)),
      fichier: txt(releve.fichier),
      empreinte: emp,
      importeLe: txt(quand ? new Date(quand).toISOString() : ''),
      par: txt(qui),
      lignes: releve.lignes.map((l, i) => ({
        ...l, id: `${id}-L${i + 1}`,
        rapprochement: { niveau: 'aucun', ecritureId: '', ligne: -1, le: '', par: '' },
        ecritureId: txt(l.ecritureId)
      }))
    };
    livre.releves.push(R);
    trace(livre, qui, 'relevé importé', `${R.compte} ${R.du} → ${R.au} (${plFr(R.lignes.length, 'ligne')})`, quand);
    return { ok: true, releve: R };
  }

  // Un relevé mal importé se retire SANS toucher au journal : le lien va de la ligne vers
  // l'écriture, jamais l'inverse (SPEC-DATA-005). Les écritures nées d'une ligne, elles, restent —
  // elles ont été décidées par un clic, et ce clic ne se défait pas en effaçant un fichier.
  function supprimerReleve(livre, id) {
    const L = Array.isArray(livre.releves) ? livre.releves : [];
    const i = L.findIndex(r => r.id === id);
    if (i < 0) return { ok: false, motif: 'Ce relevé n\'existe pas.' };
    const nees = L[i].lignes.filter(l => txt(l.ecritureId)).length;
    livre.releves = L.filter((_, k) => k !== i);
    return { ok: true, ecrituresGardees: nees };
  }

  // Les lignes du livre qui touchent le compte bancaire, du point de vue de la BANQUE : un débit
  // comptable sur le 532 (l'argent entre) est un crédit bancaire, donc un montant positif.
  function lignesBancaires(livre, compte) {
    const n = txt(compte);
    const out = [];
    (livre.ecritures || []).forEach(e => {
      // Le brouillard COMPTE ici, et c'est un choix : le comptable saisit depuis le relevé et ne
      // valide qu'ensuite. L'exclure rendrait le rapprochement inutile très exactement pendant la
      // demi-journée où il sert. Ce qu'il fallait en contrepartie, c'est qu'un brouillard rapproché
      // ne puisse plus être modifié ni supprimé en douce : la garde vit dans les deux fonctions qui
      // le feraient, comme celle du lettrage.
      (e.lignes || []).forEach((l, i) => {
        if (txt(l.compte) !== n) return;
        out.push({ ecritureId: e.id, ligne: i, date: e.date, libelle: l.libelle || e.libelle, piece: e.piece, journal: e.journal, statut: e.statut, montant: round3(num(l.debit) - num(l.credit)) });
      });
    });
    return out;
  }

  // Ce qui peut répondre d'une ligne de relevé : tout le compte, SAUF l'à-nouveau (10.12.0, vu au
  // test humain). Le solde reporté au 1er janvier n'est pas un mouvement que la banque a passé :
  // il se compare au solde de départ du relevé, jamais à une de ses lignes. La fenêtre « Choisir
  // l'écriture en face » le proposait en tête des candidats (« Banque — solde reporté,
  // 18 500,000 »), et l'automatique pouvait l'apparier à un virement du même montant en janvier.
  // UNE fonction pour l'automatique, les suspens et la fenêtre : trois filtres écrits à la main
  // divergeraient au premier ajout. Les SOLDES, eux, lisent `lignesBancaires` : l'à-nouveau y compte.
  function lignesARapprocher(livre, compte) {
    return lignesBancaires(livre, compte).filter(c => txt(c.journal) !== 'AN');
  }

  // (1.390.399) Celles qui se PROPOSENT à une ligne du relevé. Une écriture contre-passée, comme son miroir, n'est passée en
  // banque que si le relevé porte les deux lignes : le chèque déposé, puis revenu impayé. Contre-passée par erreur, elle
  // répondait « certain » à la ligne qu'on voulait réécrire. L'inverse se cherche près du jour de l'autre écriture, libre ou
  // déjà en face d'elle (au milieu d'une remise de chèques). `annulee` : elle se confirme, elle ne se pose jamais d'office.
  function lignesProposables(livre, compte, jours) {
    const parId = new Map(), miroirDe = new Map();
    (livre.ecritures || []).forEach(e => { parId.set(e.id, e); if (e.contrepasseDe) miroirDe.set(e.contrepasseDe, e); });
    const releve = (livre.releves || []).filter(x => txt(x.compte) === txt(compte)).flatMap(x => x.lignes || []);
    const inverseAuReleve = (c, autre) => releve.some(y => {
      const faces = facesDuRapprochement(y.rapprochement);
      return faces.length ? faces.some(f => f.ecritureId === autre.id) : round3(num(y.montant) + c.montant) === 0 && ecartJours(y.date, autre.date) <= jours;
    });
    return lignesARapprocher(livre, compte).flatMap(c => {
      const e = parId.get(c.ecritureId), annulee = e.statut === 'contrepassee', autre = annulee ? miroirDe.get(e.id) : parId.get(e.contrepasseDe);
      if (!annulee && !autre) return [c];
      return !autre || inverseAuReleve(c, autre) ? [{ ...c, annulee: true }] : [];
    });
  }

  const motsDe = s => sansAccents(String(s || '').toLowerCase()).split(/[^a-z0-9]+/).filter(m => m.length >= 4);
  // On COMPTE les mots communs au lieu de répondre oui/non. « REMISE CHEQUE DUPONT » ressemble aux
  // deux écritures « CHEQUE DUPONT » et « CHEQUE MARTIN » si l'on se contente d'un mot partagé —
  // et le mot partagé est « cheque », celui qui n'apprend rien. C'est le nombre de mots communs qui
  // départage, et seulement quand un candidat en a STRICTEMENT plus que tous les autres.
  function motsCommuns(a, b) {
    const A = motsDe(a), B = motsDe(b);
    return A.filter(m => B.includes(m)).length;
  }
  // (1.390.242 ; essai B, point 101) La RÉFÉRENCE d'une pièce dans le libellé de la banque : « VIR FACT FA-2027-0012 »
  // nomme la facture mieux que tous les mots du tiers. Le numéro entier (lettres et chiffres, sans les tirets), ou ses
  // chiffres quand ils sont au moins quatre et forment, seuls, un numéro du libellé (« 2027/0012 ») : un « 12 » isolé
  // serait aussi un montant ou un jour, il ne prouve rien.
  const sansSep = s => sansAccents(String(s || '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
  function refDans(libelle, piece) {
    const P = sansSep(piece);
    if (P.length < 3 || !/\d/.test(P)) return false;
    // (1.390.424) Le numéro ENTIER : « FAC-2026-04 » n'est pas cité par « FAC-2026-041 », ni « F-12 » par « REF-12 ».
    if (sansSep(libelle).includes(P) && new RegExp(`${/^\d/.test(P) ? '(^|[^0-9])' : /^[A-Z]{1,2}\d/.test(P) ? '(^|[^A-Z])' : ''}${P.split('').join('[^A-Z0-9]*')}(?![0-9])`).test(sansAccents(String(libelle || '')).toUpperCase())) return true;
    const ch = P.replace(/\D/g, '');
    return ch.length >= 4 && (String(libelle || '').match(/\d[\d\-/.]*\d/g) || []).some(x => x.replace(/\D/g, '') === ch);
  }
  // Parmi des pièces du même montant, celle — une seule — dont le libellé porte la référence.
  const parReference = (liste, libelle, cle) => {
    const t = liste.filter(p => refDans(libelle, cle(p)));
    return t.length === 1 ? t[0] : null;
  };
  const ecartJours = (a, b) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return 99999;
    return Math.abs(Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000));
  };

  // Le rapprochement automatique, à quatre niveaux. La règle qui ne bouge pas : **seul `certain` se
  // pose d'office, et une ambiguïté n'est JAMAIS certaine**. Deux écritures du même montant à deux
  // jours d'écart, c'est exactement le cas où un logiciel qui tranche tout seul se trompe sans que
  // personne ne le voie — et un rapprochement faux est pire qu'un rapprochement absent, parce qu'il
  // ferme la question.
  function rapprocherAuto(livre, releveId, opts) {
    const o = opts || {};
    const jours = o.jours == null ? RELEVE_JOURS : Math.max(0, Number(o.jours) || 0);
    const R = (livre.releves || []).find(x => x.id === releveId);
    if (!R) return { ok: false, motif: 'Ce relevé n\'existe pas.' };
    const dispo = lignesProposables(livre, R.compte, jours);
    // Ce qui est déjà rapproché ailleurs ne se propose plus : sinon la même écriture répondrait de
    // deux lignes du relevé, et le compte tomberait juste deux fois pour un seul mouvement.
    const prises = new Set();
    (livre.releves || []).forEach(x => x.lignes.forEach(l => {
      facesDuRapprochement(l.rapprochement).forEach(f => prises.add(f.ecritureId + '#' + f.ligne));
    }));
    const compte = { certain: 0, probable: 0, 'a-confirmer': 0, aucun: 0 };
    const detail = [];
    R.lignes.forEach(l => {
      // Une ligne POSÉE (d'office ou à la main) ne se rejuge pas. Une SUGGESTION, si : l'ambiguïté a
      // pu disparaître depuis (un doublon supprimé), et c'est ce que le comptable revient vérifier.
      if (l.rapprochement && l.rapprochement.ecritureId) { compte[l.rapprochement.niveau]++; return; }
      const { candidats, niveau } = jugerLigne(l, dispo, prises, jours);
      if (niveau === 'certain') {
        const c = candidats[0];
        l.rapprochement = { niveau: 'certain', ecritureId: c.ecritureId, ligne: c.ligne, le: txt(o.date), par: 'auto' };
        prises.add(c.ecritureId + '#' + c.ligne);
      } else {
        // 10.12.0 — l'ambiguïté se GARDE, jamais l'écriture. Elle ne vivait que dans le message de fin :
        // la ligne restait « Sans réponse — rien dans le livre en face » avec deux candidats au même
        // montant, et la carte « À trancher » ne pouvait jamais dépasser zéro. Le niveau est rangé,
        // l'écriture reste vide : rien n'est posé d'office, et l'écran dit enfin ce qui l'attend.
        l.rapprochement = { niveau, ecritureId: '', ligne: -1, le: niveau === 'aucun' ? '' : txt(o.date), par: niveau === 'aucun' ? '' : 'auto' };
      }
      compte[niveau]++;
      detail.push({ ligneId: l.id, niveau, candidats: niveau === 'certain' ? [] : candidats });
    });
    return { ok: true, compte, detail, jours };
  }

  // Le jugement d'UNE ligne de relevé, partagé par l'automatique et par la fenêtre qui fait trancher
  // (10.12.0). Un seul candidat au bon montant, à ± n jours : certain. Plusieurs : le libellé ne
  // départage que si un candidat partage STRICTEMENT plus de mots que tous les autres — il est alors
  // « probable », et c'est lui qu'on désigne ; sinon « à confirmer », sans préférence. Deux jugements
  // écrits séparément finiraient par dire « probable » d'un côté et désigner une autre écriture de
  // l'autre.
  function jugerLigne(l, dispo, prises, jours) {
    const candidats = dispo
      .filter(c => !prises.has(c.ecritureId + '#' + c.ligne))
      .filter(c => round3(c.montant - num(l.montant)) === 0)
      .filter(c => ecartJours(c.date, l.date) <= jours);
    if (candidats.length === 1) return { candidats, niveau: candidats[0].annulee ? 'probable' : 'certain', meilleur: candidats[0] };
    if (!candidats.length) return { candidats, niveau: 'aucun', meilleur: null };
    const ref = parReference(candidats, l.libelle, c => c.piece);
    if (ref) return { candidats, niveau: 'probable', meilleur: ref, parRef: true };
    const scores = candidats.map(c => motsCommuns(c.libelle, l.libelle));
    const haut = Math.max(...scores);
    const seul = haut > 0 && scores.filter(x => x === haut).length === 1;
    return { candidats, niveau: seul ? 'probable' : 'a-confirmer', meilleur: seul ? candidats[scores.indexOf(haut)] : null };
  }

  // Ce que l'automatique juge d'UNE ligne, rendu à la fenêtre qui fait trancher (10.12.0, vu au test
  // humain) : la ligne disait « Probable » et la fenêtre montrait deux écritures à égalité — le
  // comptable devait refaire de tête le jugement que le logiciel venait de faire. Ce qui est déjà
  // rapproché AILLEURS ne se propose pas ; ce que cette ligne-ci porterait, si.
  function candidatsDeLigne(livre, releveId, ligneId, opts) {
    const o = opts || {};
    const jours = o.jours == null ? RELEVE_JOURS : Math.max(0, Number(o.jours) || 0);
    const R = (livre.releves || []).find(x => x.id === releveId);
    const l = R && R.lignes.find(x => x.id === ligneId);
    if (!l) return { candidats: [], niveau: 'aucun', meilleur: null, libres: [] };
    const prises = new Set();
    (livre.releves || []).forEach(x => x.lignes.forEach(y => {
      if (y.id !== l.id) facesDuRapprochement(y.rapprochement).forEach(f => prises.add(f.ecritureId + '#' + f.ligne));
    }));
    // `libres` : tout le compte encore disponible, quel qu'en soit le montant — la fenêtre montre
    // aussi « les autres écritures du compte », et elle ne refait pas le tri des déjà-prises.
    return { ...jugerLigne(l, lignesProposables(livre, R.compte, jours), prises, jours), libres: lignesARapprocher(livre, R.compte).filter(c => !prises.has(c.ecritureId + '#' + c.ligne)) };
  }

  // (1.299.0) La REMISE de chèques : la banque crédite en une ligne trois chèques que le livre porte un par un (l'entreprise
  // les a notés à leur arrivée, le pont en a fait trois écritures). Aucune écriture ne fait la ligne seule ; deux à quatre
  // la font ensemble, au millime. Même règle que l'import de l'entreprise (apparierReleve, 1.298.0) : les écritures du
  // même sens, des vingt jours d'avant la ligne (jusqu'à `jours` après), les vingt plus proches ; et seulement quand UNE
  // combinaison tombe juste. Deux combinaisons, c'est au comptable de choisir (`possibles`) : une ambiguïté n'est jamais
  // sûre. Rien n'est posé ici : la proposition se confirme d'un geste.
  function remiseDeLigne(livre, releveId, ligneId, opts) {
    const o = opts || {};
    const jours = o.jours == null ? RELEVE_JOURS : Math.max(0, Number(o.jours) || 0);
    const vide = { ecritures: [], possibles: [], combinaisons: 0 };
    const R = (livre.releves || []).find(x => x.id === releveId);
    const l = R && R.lignes.find(x => x.id === ligneId);
    const m = l ? round3(num(l.montant)) : 0;
    if (!l || !m || !/^\d{4}-\d{2}-\d{2}$/.test(String(l.date || ''))) return vide;
    const prises = new Set();
    (livre.releves || []).forEach(x => x.lignes.forEach(y => {
      if (y.id !== l.id) facesDuRapprochement(y.rapprochement).forEach(f => prises.add(f.ecritureId + '#' + f.ligne));
    }));
    const t = Date.parse(l.date + 'T00:00:00Z');
    const avant = c => (t - Date.parse(String(c.date) + 'T00:00:00Z')) / 86400000;
    const C = lignesProposables(livre, R.compte, jours)
      .filter(c => !prises.has(c.ecritureId + '#' + c.ligne) && Math.sign(c.montant) === Math.sign(m) && round3(c.montant)
        && /^\d{4}-\d{2}-\d{2}$/.test(String(c.date)) && avant(c) <= 20 && avant(c) >= -jours)
      .sort((a, b) => Math.abs(avant(a)) - Math.abs(avant(b)))
      .slice(0, 20)
      .map(c => ({ c, v: Math.round(Math.abs(c.montant) * 1000) }));
    const cible = Math.round(Math.abs(m) * 1000);
    const trouvees = [];
    const essayer = (debut, faces, total) => {
      if (trouvees.length > 1) return;
      if (faces.length >= 2 && total === cible) { trouvees.push(faces.slice()); return; }
      if (faces.length === 4 || total >= cible) return;
      for (let i = debut; i < C.length; i++) { faces.push(C[i].c); essayer(i + 1, faces, total + C[i].v); faces.pop(); }
    };
    essayer(0, [], 0);
    // Dans l'ordre du bordereau : du plus ancien au plus récent.
    const enOrdre = liste => liste.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.piece || '').localeCompare(String(b.piece || '')));
    // (1.363.1, bout en bout 30) La remise de CARTES : la banque verse en une ligne les ventes par carte d'un jour (ou de jours
    // d'affilée), MOINS sa commission. Quand le client l'a pointée chez lui, le pont a écrit la commission (frais bancaires
    // contre la banque) : la ligne est alors faite des encaissements de ces jours ET de cette écriture de frais, au millime.
    // Faute d'une remise de même sens, une ligne qui entre cherche donc une écriture de frais bancaires (elle touche un 627)
    // des sept jours d'avant (jusqu'à `jours` après) et, avec elle, les encaissements de jours entiers d'affilée — ou, à
    // défaut, une à quatre écritures — qui font la ligne. Une seule réponse se propose ; à deux, rien (9.5.0). Sans
    // l'écriture de frais, rien ne se propose ici : le livre ne dit pas quel encaissement vient d'une carte.
    if (!trouvees.length && m > 0) {
      const libres = lignesProposables(livre, R.compte, jours).filter(c => !prises.has(c.ecritureId + '#' + c.ligne) && round3(c.montant)
        && /^\d{4}-\d{2}-\d{2}$/.test(String(c.date)) && avant(c) <= 7 && avant(c) >= -jours);
      const deFrais = c => c.montant < 0 && ((livre.ecritures || []).find(e => e.id === c.ecritureId) || { lignes: [] }).lignes.some(x => txt(x.compte).startsWith('627'));
      const entrees = libres.filter(c => c.montant > 0 && avant(c) >= 0).map(c => ({ c, v: Math.round(c.montant * 1000) }));
      const lesJours = [...new Set(entrees.map(x => String(x.c.date)))].sort();
      const reponses = new Map();
      libres.filter(deFrais).forEach(f => {
        const but = cible + Math.round(-f.montant * 1000);
        const avantF = reponses.size;
        for (let i = 0; i < lesJours.length; i++) {
          let somme = 0;
          for (let k = i; k < lesJours.length && somme < but; k++) {
            somme += entrees.filter(x => String(x.c.date) === lesJours[k]).reduce((t, x) => t + x.v, 0);
            if (somme === but) {
              const faces = entrees.filter(x => String(x.c.date) >= lesJours[i] && String(x.c.date) <= lesJours[k]).map(x => x.c).concat([f]);
              reponses.set(faces.map(x => x.ecritureId + '#' + x.ligne).sort().join('|'), { faces, commission: round3(-f.montant) });
            }
          }
        }
        if (reponses.size > avantF) return;
        const proches = entrees.slice().sort((x, y) => avant(x.c) - avant(y.c)).slice(0, 20);
        const parmi = (debut, faces, total) => {
          if (faces.length && total === but) { const l2 = faces.concat([f]); reponses.set(l2.map(x => x.ecritureId + '#' + x.ligne).sort().join('|'), { faces: l2, commission: round3(-f.montant) }); return; }
          if (faces.length === 4 || total >= but) return;
          for (let i = debut; i < proches.length && reponses.size < 3; i++) { faces.push(proches[i].c); parmi(i + 1, faces, total + proches[i].v); faces.pop(); }
        };
        parmi(0, [], 0);
      });
      if (reponses.size === 1) { const r = [...reponses.values()][0]; return { ecritures: enOrdre(r.faces), possibles: [], combinaisons: 1, commission: r.commission }; }
    }
    if (trouvees.length === 1) return { ecritures: enOrdre(trouvees[0]), possibles: [], combinaisons: 1 };
    if (!trouvees.length) return vide;
    const union = [];
    trouvees.flat().forEach(c => { if (!union.some(u => u.ecritureId === c.ecritureId && u.ligne === c.ligne)) union.push(c); });
    return { ecritures: [], possibles: enOrdre(union), combinaisons: trouvees.length };
  }

  // (1.208.0) Les pièces de tiers ENCORE OUVERTES, celles qu'une ligne de relevé peut payer quand le livre n'a pas encore
  // l'écriture de banque (maquette de la Banque, B7, B12, B13). De l'argent qui entre règle une facture de client (411, au
  // débit) ; de l'argent qui sort, une facture de fournisseur (401, au crédit). Ouverte : sa ligne n'est pas lettrée, et
  // les règlements pas encore lettrés du même tiers ne l'ont pas déjà couverte (les plus anciennes d'abord). Sans cette
  // dernière règle, une facture payée le mois dernier et pas encore lettrée se proposerait encore : on la paierait deux
  // fois. `reste` porte le signe de la banque (+ un client paie, − on paie un fournisseur).
  function piecesOuvertes(livre, sens, opts) {
    const o = opts || {};
    const prefixe = sens > 0 ? (txt(o.compteClients) || COMPTES_TIERS.clients) : (txt(o.compteFournisseurs) || COMPTES_TIERS.fournisseurs);
    const groupes = new Map();
    // (1.390.399) Une écriture contre-passée et son miroir ne doivent rien et ne paient rien. Lus comme des pièces, le règlement
    // annulé revenait en facture à payer sous son propre numéro, et la facture annulée restait ouverte à la place de sa voisine.
    // Le miroir dont l'original n'est pas dans ce livre (l'exercice d'avant) compte toujours : il solde ce que l'à-nouveau rouvre.
    const annulees = new Set((livre.ecritures || []).filter(e => e.statut === 'contrepassee').map(e => e.id));
    const vivantes = (livre.ecritures || []).filter(e => !annulees.has(e.id) && !annulees.has(e.contrepasseDe));
    // (1.390.441) `horsRetenue` : ce que la retenue à la source ne prend pas, comme chez l'entreprise : le timbre d'une vente (au
    // compte que ce dossier lui donne), les frais d'un achat (timbre du fournisseur, port).
    const horsAssiette = sens > 0 ? comptesDeLaDeclaration(livre).lit('timbre') : c => c.startsWith(COMPTE_FRAIS_ACHAT);
    vivantes.forEach(e => {
      const surCompte = {};
      (e.lignes || []).forEach(l => { const c = txt(l.compte); surCompte[c] = round3((surCompte[c] || 0) + num(l.debit) - num(l.credit)); });
      const horsRetenue = round3(Math.abs(Object.keys(surCompte).filter(horsAssiette).reduce((s, c) => s + surCompte[c], 0)));
      (e.lignes || []).forEach((l, i) => {
        const compte = txt(l.compte);
        if (!compte.startsWith(prefixe) || txt(l.lettre)) return;
        const m = round3(num(l.debit) - num(l.credit));
        if (!m) return;
        const tiers = txt(l.tiers);
        const k = compte + '|' + sansAccents(tiers.toLowerCase());
        if (!groupes.has(k)) groupes.set(k, []);
        // `seule` : la pièce ne porte que cette ligne sur le compte ; c'est ce qui permet de la lettrer avec son règlement
        // (le lettrage solde TOUTES les lignes du compte des écritures qu'il relie).
        // (1.390.289) Une facture rouverte par l'à-nouveau se nomme par SON numéro (« Agence Ulysse — K-2512-131 du 09/12/2025 »),
        // pas par celui de la pièce d'à-nouveaux que portent toutes ses voisines.
        const rouverte = txt(e.journal) === 'AN' ? /—\s*(\S+)\s+du\s+\d\d\/\d\d\/\d{4}$/.exec(txt(l.libelle)) : null;
        // (1.390.394, N45) Un AVOIR n'est pas un règlement : il ne passe pas par la banque, et sa contrepartie est une charge, un
        // produit ou un bien. Il se coche avec la facture qu'il diminue ; déduit d'office de la plus ancienne, il la disait
        // « déjà payée en partie », et la ligne qui payait une autre facture moins cet avoir ne trouvait rien.
        const comptesE = (e.lignes || []).map(x => txt(x.compte)), regle = comptesE.some(c => /^5/.test(c));
        const avoir = !regle && txt(e.journal) !== 'AN' && Math.sign(m) !== sens && comptesE.some(c => /^[2367]/.test(c));
        const seule = round3(surCompte[compte] - m) === 0;
        groupes.get(k).push({ avoir, regle, ecritureId: e.id, ligne: i, date: txt(e.date), piece: rouverte ? rouverte[1] : txt(e.piece), libelle: txt(l.libelle) || txt(e.libelle), journal: txt(e.journal),
          statut: e.statut, compte, tiers, montant: m, seule, horsRetenue: seule ? horsRetenue : 0 });
      });
    });
    const out = [];
    // (1.390.254, essai A du 05/01/2029) Un règlement qui NOMME sa pièce (« Quincaillerie Ghali · lettre FAC-2028-048 », la
    // ligne que « Rapprocher et lettrer » écrit) la paie, même si les deux lignes ne portent pas le même tiers (la facture
    // venue de l'entreprise n'en porte pas sur sa ligne 411) et qu'aucun lettrage ne les relie encore : la banque
    // reproposait une facture déjà réglée, au risque de la régler deux fois. Ce règlement-là ne couvre que sa pièce.
    // (1.390.385, N25) Une pièce que PLUSIEURS tiers portent (la balance d'ouverture détaillée, « OUVERTURE ») se paie tiers par
    // tiers : les 39 240,120 de deux clients se déduisaient en bloc, et effaçaient la créance d'un troisième qui n'avait rien
    // payé. Le règlement va d'abord à la pièce de SON tiers ; sans tiers d'un côté ou de l'autre, ou quand une seule pièce
    // porte ce numéro (un nom écrit de deux façons), à celle qu'il nomme ; s'il nomme une pièce que ce livre n'a pas (une
    // facture de l'an passé, reprise en bloc), il couvre son tiers.
    const nommes = [], parPiece = new Map(), connues = new Set();
    vivantes.forEach(e => { if ((e.lignes || []).some(l => txt(l.compte).startsWith(prefixe) && Math.sign(num(l.debit) - num(l.credit)) === sens)) connues.add(txt(e.piece)); });
    const nomNu = t => sansAccents(txt(t).toLowerCase());
    // (1.390.397) Le numéro se lit en entier, même sans nom de tiers devant (« lettre ME-340 ») et même avec une espace (« FA 13 ») :
    // l'acompte se retranchait de la facture la plus ancienne. Suivi d'autres mots, son premier mot.
    const numeros = new Set(connues);
    groupes.forEach(lignes => lignes.forEach(x => numeros.add(x.piece)));
    const pieceLettree = lib => { const m = /^(?:.* )?lettre (.+)$/.exec(lib); return !m ? '' : numeros.has(m[1]) ? m[1] : m[1].split(' ')[0]; };
    groupes.forEach((lignes, groupe) => lignes.forEach(x => {
      if (x.avoir) return;
      const lettree = pieceLettree(x.libelle);
      // Un avoir compté dans un règlement (« lettre AV-12 », de son côté) n'est pas une facture : il est consommé.
      const av = lettree && x.regle && Math.sign(x.montant) === sens && lignes.find(y => y.avoir && y.piece === lettree && !y.pris);
      if (av) { av.pris = true; x.rendu = true; return; }
      if (Math.sign(x.montant) === sens) { parPiece.set(x.piece, (parPiece.get(x.piece) || new Set()).add(nomNu(x.tiers))); return; }
      if (lettree) { x.nomme = true; nommes.push({ groupe, piece: lettree, tiers: nomNu(x.tiers), reste: Math.round(Math.abs(x.montant) * 1000) }); }
    }));
    const payeParNom = new Map();
    const payer = admet => groupes.forEach(lignes => lignes.filter(x => Math.sign(x.montant) === sens && !x.rendu)
      .sort((a, b) => a.date.localeCompare(b.date)).forEach(f => nommes.filter(n => n.reste && n.piece === f.piece && admet(n, f)).forEach(n => {
        const pris = Math.min(n.reste, Math.round(Math.abs(f.montant) * 1000) - (payeParNom.get(f) || 0));
        n.reste -= pris; payeParNom.set(f, (payeParNom.get(f) || 0) + pris);
      })));
    payer((n, f) => n.tiers === nomNu(f.tiers));
    payer((n, f) => !n.tiers || !f.tiers || parPiece.get(f.piece).size === 1);
    groupes.forEach((lignes, groupe) => {
      const factures = lignes.filter(x => Math.sign(x.montant) === sens && !x.rendu).sort((a, b) => a.date.localeCompare(b.date) || a.piece.localeCompare(b.piece));
      const avoirs = lignes.filter(x => x.avoir && !x.pris);
      let couvert = Math.round(Math.abs(lignes.filter(x => Math.sign(x.montant) !== sens && !x.nomme && !x.avoir).reduce((s, x) => s + x.montant, 0)) * 1000);
      if (groupe.split('|')[1]) couvert += nommes.filter(n => n.groupe === groupe && !connues.has(n.piece)).reduce((t, n) => t + n.reste, 0);
      factures.forEach(f => {
        let due = Math.round(Math.abs(f.montant) * 1000);
        const parNom = payeParNom.get(f) || 0;
        if (parNom) { due -= parNom; if (!due) return; }
        const pris = Math.min(due, couvert);
        couvert -= pris;
        if (due - pris <= 0) return;
        // Annulée par un avoir du même montant, ou payée net de son avoir sans que rien ne le nomme : ce qui lui reste est
        // l'avoir, au millime. Les deux sont soldés.
        const av = avoirs.find(a => !a.pris && Math.round(Math.abs(a.montant) * 1000) === due - pris);
        if (av) { av.pris = true; return; }
        out.push({ ...f, reste: sens * (due - pris) / 1000, entiere: pris === 0 && !parNom });
      });
      avoirs.filter(a => !a.pris).forEach(a => out.push({ ...a, reste: a.montant, entiere: true }));
    });
    return out.sort((a, b) => b.date.localeCompare(a.date) || a.piece.localeCompare(b.piece));
  }

  // (1.390.394, N44) Ce que le livre DOIT encore à l'État, à la caisse sociale et au personnel, mois par mois : le paiement
  // d'une déclaration n'a pas de facture, et la Banque disait « Rien dans le livre en face » de chiffres que SkanFact venait
  // de calculer. Aucun compte ne se choisit ici : on lit ceux que la paie et l'écriture du mois ont crédités (43… sans la TVA
  // du mois ni l'impôt sur les bénéfices, 453…, 425…), quel que soit le plan du dossier. Une dette est du mois que sa pièce
  // nomme (DECL-2029-01, PAIE-2029-01), sinon de sa date ; celles de l'ouverture restent ensemble (`periode` : 'ouverture').
  // La CNSS se lit par trimestre et par mois. `brut` : le montant né, avant tout paiement.
  // (1.390.397) Un PAIEMENT est tout débit d'un de ces comptes, quelle que soit sa contrepartie (la banque, le 471 qu'on impute,
  // l'associé, une ligne partagée) ; seule une correction, contre une charge ou un produit, change le mois où elle s'écrit. Il
  // solde la période qu'il nomme (sa pièce PAIE-2029-01, DM-2029-01, CNSS-2029-T1, ou le libellé que la Banque lui a donné) ;
  // sinon l'ouverture et les mois d'avant lui, le même montant d'abord, puis le plus ancien ; et dans son propre mois, ce qui
  // était déjà né. Les salaires de décembre payés le 3 janvier n'effacent plus ceux de janvier, que le livre n'a pas encore.
  // `derniere` : le jour où elle finit de naître ; `avance` : une part en a été versée avant ; `doute` : un versement du même
  // mois ne dit pas s'il la paie.
  const trimestreDe = m => (/^\d{4}-\d\d$/.test(m) ? `${m.slice(0, 4)}-T${Math.ceil(Number(m.slice(5)) / 3)}` : '');
  const finDePeriode = n => (/T\d$/.test(n) ? `${n.slice(0, 4)}-${String(Number(n.slice(-1)) * 3).padStart(2, '0')}` : n);
  const titreDeDette = d => { const n = nomDeDette(d).replace(/^(la|les) /, ''); return n.charAt(0).toUpperCase() + n.slice(1); };
  function dettesDuLivre(livre) {
    const { lit } = comptesDeLaDeclaration(livre), horsDette = ['collectee', 'deductible', 'credit', 'rsSubie'].map(lit), social = compteDuRole(livre, 'cnss');
    const sortes = new Map(), lireSorte = c => (/^453/.test(c) || (social && c.startsWith(social)) ? 'cnss' : /^425/.test(c) ? 'salaires'
      : /^43/.test(c) && !/^431/.test(c) && !horsDette.some(f => f(c)) ? 'declaration' : '');
    const sorteDe = c => { if (!sortes.has(c)) sortes.set(c, lireSorte(c)); return sortes.get(c); };
    const par = new Map(), paiements = [];
    // (1.390.397) Ce que SkanFact avait écrit au sien (425, 4321) se doit au compte du dossier (425000, 432100) : l'écriture qui les
    // réunit ne fait ni une dette ni un paiement, et la banque ne rouvre pas le compte qu'on vient de solder.
    const auDossier = new Map(ROLES_DU_DOSSIER.map(([role]) => compteDuDossier(livre, role)).filter(r => r.compte !== r.defaut && !r.aDemander).map(r => [r.defaut, r.compte]));
    const vivantes = ((livre && livre.ecritures) || []).filter(e => e.statut !== 'contrepassee' && !e.contrepasseDe);
    const debut = txt(((livre && livre.exercice) || {}).du) || vivantes.reduce((m, e) => (!m || txt(e.date) < m ? txt(e.date) : m), '');
    vivantes.forEach(e => {
      const L = e.lignes || [], date = txt(e.date), an = txt(e.journal) === 'AN', banque = L.some(l => /^5/.test(txt(l.compte)));
      const nommee = (/^(?:DECL|PAIE|DM|CNSS)-(\d{4}-(?:0[1-9]|1[0-2]|T[1-4]))/.exec(txt(e.piece)) || [])[1] || '', duMois = !banque && /-\d\d$/.test(nommee) ? nommee : '';
      // Une correction : la charge revue, ou la retenue d'une facture annulée. Elle change ce qui est né, elle ne paie rien.
      const autres = L.map(l => txt(l.compte)).filter(c => !sorteDe(c));
      const corrige = c => autres.length > 0 && autres.every(x => /^[67]/.test(x) || (/^4[01]/.test(x) && lit('rsOperee')(c)));
      const soldes = new Map();
      L.forEach(l => { const c = auDossier.get(txt(l.compte)) || txt(l.compte); if (sorteDe(c)) soldes.set(c, (soldes.get(c) || 0) + Math.round((num(l.credit) - num(l.debit)) * 1000)); });
      soldes.forEach((v, c) => {
        if (v < 0 && !an && (banque || (!duMois && !corrige(c)))) { paiements.push({ compte: c, reste: -v, date, nommee, dits: L.filter(l => (auDossier.get(txt(l.compte)) || txt(l.compte)) === c).map(l => txt(l.libelle)) }); return; }
        const periode = an ? 'ouverture' : duMois || date.slice(0, 7), k = `${sorteDe(c)}|${periode}`;
        const d = par.get(k) || { sorte: sorteDe(c), periode, brut: new Map(), reste: new Map(), nees: new Map(), fins: new Map() };
        d.brut.set(c, (d.brut.get(c) || 0) + v); par.set(k, d);
        if (v > 0 && !(d.nees.get(c) <= date)) d.nees.set(c, date);
        if (v > 0 && !(d.fins.get(c) >= date)) d.fins.set(c, date);
      });
    });
    const rang = d => `${d.periode === 'ouverture' ? '0' : d.periode}|${d.sorte}`, dettes = [...par.values()].sort((a, b) => rang(a).localeCompare(rang(b)));
    dettes.forEach(d => { d.reste = new Map(d.brut); });
    const du = (d, c) => Math.max(0, d.reste.get(c) || 0), total = m => [...m.values()].reduce((t, v) => t + v, 0);
    const jours = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000;
    const avantLExercice = n => !!n && finDePeriode(n) < debut.slice(0, 7);
    const nomme = (p, d) => p.dits.includes(titreDeDette(d)) || (d.periode === 'ouverture' ? avantLExercice(p.nommee)
      : d.periode === p.nommee || trimestreDe(d.periode) === p.nommee || (d.sorte === 'cnss' && p.dits.includes(titreDeDette({ sorte: 'cnss', periode: trimestreDe(d.periode) }))));
    const verser = (p, d) => { const pris = Math.min(p.reste, du(d, p.compte)); p.reste -= pris; if (pris) d.reste.set(p.compte, du(d, p.compte) - pris); };
    paiements.sort((a, b) => a.date.localeCompare(b.date)).forEach(p => {
      const c = p.compte, mois = p.date.slice(0, 7), siennes = dettes.filter(d => d.brut.has(c) && nomme(p, d));
      if (siennes.length || avantLExercice(p.nommee)) { siennes.forEach(d => verser(p, d)); return; }
      const avance = d => d.sorte === 'salaires' && d.periode === mois && d.nees.get(c) > p.date && p.reste < total(d.brut);
      // Dans son propre mois : une déclaration, un mois de CNSS, en entier et déjà nés ; des salaires déjà nés, une avance, ou le
      // virement passé quelques jours avant que leur écriture ne se date (le 28 pour le 31).
      const admise = d => du(d, c) > 0 && (d.periode === 'ouverture' || d.periode < mois || (d.periode === mois && (d.sorte !== 'salaires' ? d.fins.get(c) <= p.date && du(d, c) <= p.reste
        : d.nees.get(c) <= p.date || avance(d) || (du(d, c) === p.reste && jours(p.date, d.nees.get(c)) <= 10))));
      // Le trimestre de CNSS de ce montant, comme le mois de ce montant : le 2e payé avant le 1er ne solde pas le 1er.
      const juste = dettes.find(d => admise(d) && du(d, c) === p.reste), trimestre = juste || sorteDe(c) !== 'cnss' ? null
        : dettes.map(d => dettes.filter(x => trimestreDe(x.periode) && trimestreDe(x.periode) === trimestreDe(d.periode) && du(x, c))).find(T => T.every(x => x.periode <= mois) && T.reduce((t, x) => t + du(x, c), 0) === p.reste);
      (juste ? [juste] : trimestre || dettes).forEach(d => { if (p.reste && admise(d)) { d.avance = d.avance || avance(d); verser(p, d); } });
      if (p.reste) dettes.forEach(d => { if (d.periode === mois && du(d, c) && (d.sorte === 'salaires' || d.fins.get(c) <= p.date)) d.doute = true; });
    });
    const lignes = m => [...m].filter(([, v]) => v > 0).map(([compte, v]) => ({ compte, montant: v / 1000 })).sort((a, b) => a.compte.localeCompare(b.compte));
    const fin = d => [...d.fins].filter(([c]) => du(d, c)).reduce((m, [, j]) => (j > m ? j : m), '');
    const out = dettes.map(d => ({ sorte: d.sorte, periode: d.periode, lignes: lignes(d.reste), brut: lignes(d.brut), derniere: fin(d), avance: !!d.avance, doute: !!d.doute }));
    // Un trimestre de CNSS : ses mois encore dus, quand il y en a plus d'un (seul, le mois se dit lui-même).
    const trimestres = new Map();
    dettes.filter(d => d.sorte === 'cnss' && d.periode !== 'ouverture' && lignes(d.reste).length).forEach(d => {
      const t = trimestreDe(d.periode), r = trimestres.get(t) || { n: 0, reste: new Map(), derniere: '', doute: false };
      r.n++; d.reste.forEach((v, c) => r.reste.set(c, (r.reste.get(c) || 0) + v)); trimestres.set(t, r);
      r.derniere = fin(d) > r.derniere ? fin(d) : r.derniere; r.doute = r.doute || !!d.doute;
    });
    trimestres.forEach((r, periode) => { if (r.n > 1) out.push({ sorte: 'cnss', periode, lignes: lignes(r.reste), brut: [], derniere: r.derniere, avance: false, doute: r.doute }); });
    return out;
  }

  // (N44) La dette qu'une ligne de relevé paie, au millime : une déclaration entière (ou une partie de ses comptes, l'IRPP
  // versé à part), la CNSS d'un trimestre ou d'un mois, le net des salaires d'un mois (celui de ses bulletins quand la paie
  // est tenue ici). Rend TOUTES les réponses ; celle que le libellé nomme (« 01/2029 », « T1 », « janvier ») les départage.
  // `o.dettes` : lues une fois pour tout le relevé ; `o.prises` : celles qu'une autre ligne paie déjà.
  const nomDeDette = d => (d.periode === 'ouverture' ? { declaration: 'la déclaration reprise à l\'ouverture', cnss: 'la CNSS reprise à l\'ouverture', salaires: 'les salaires repris à l\'ouverture' }[d.sorte]
    : d.sorte === 'declaration' ? `la déclaration ${deMois(fmtMois(d.periode))}` : d.sorte === 'salaires' ? `les salaires ${deMois(fmtMois(d.periode))}`
      : /-T\d$/.test(d.periode) ? `la CNSS du ${d.periode.slice(-1) === '1' ? '1er' : `${d.periode.slice(-1)}e`} trimestre ${d.periode.slice(0, 4)}` : `la CNSS ${deMois(fmtMois(d.periode))}`);
  // (1.390.397) Les périodes qu'un libellé nomme : « 01/2029 », « 2029-01 », « JANV 29 », « T1 », « 1er trimestre ». Une date entière
  // (« DU 28/02/2029 ») est le jour de l'opération, pas ce qu'on paie, et « LA MARSA » n'est pas le mois de mars. Sans année, la
  // dernière de ce nom à la date de la ligne. Rend des mois (« 2029-01 ») et des trimestres (« 2029-T1 »).
  const MOIS_LUS = ['janv(?:ier)?|jan', 'fevr(?:ier)?|fev', 'mars', 'avr(?:il)?', 'mai', 'juin', 'juil(?:let)?', 'aout', 'sept(?:embre)?|sep', 'oct(?:obre)?', 'nov(?:embre)?', 'decembre']
    .map(m => new RegExp(`(?:^|[^a-z])(?:${m})(?![a-z])[ ./-]*(20\\d\\d|\\d\\d)?(?!\\d)`, 'g'));
  function periodesDuLibelle(libelle, date) {
    const an = Number(txt(date).slice(0, 4)), mois = Number(txt(date).slice(5, 7)), out = new Set();
    const proche = y => y === an || y === an - 1, lue = a => (!a ? 0 : a.length === 4 ? Number(a) : proche(2000 + Number(a)) ? 2000 + Number(a) : 0);
    const mm = m => String(m).padStart(2, '0'), trimestre = (q, a) => out.add(`${lue(a) || (q > Math.ceil(mois / 3) ? an - 1 : an)}-T${q}`);
    const t = sansAccents(libelle)
      .replace(/(^|\D)20\d\d([/.-])\d{1,2}\2\d{1,2}(?!\d)/g, '$1 ').replace(/(^|\D)\d{1,2}([ /.-])\d{1,2}\2(?:20\d\d|\d\d)(?!\d)/g, '$1 ')
      .replace(/(^|\D)(0[1-9]|1[0-2])(?:([ /.-]?)(20\d\d)|[/.-](\d\d))(?!\d)/g, (x, a, m, s, y4, y2) => {
        const y = Number(y4 || `20${y2}`);
        if (!proche(y) && !(y4 && s.trim())) return x;
        out.add(`${y}-${m}`); return `${a} `;
      })
      .replace(/(^|\D)(20\d\d)[ /.-]?(0[1-9]|1[0-2])(?!\d)/g, (x, a, y, m) => { if (!proche(Number(y))) return x; out.add(`${y}-${m}`); return `${a} `; });
    MOIS_LUS.forEach((re, i) => { for (const x of t.matchAll(re)) out.add(`${lue(x[1]) || (i + 1 > mois ? an - 1 : an)}-${mm(i + 1)}`); });
    for (const x of t.matchAll(/(?:^|[^a-z0-9])t ?([1-4])(?![0-9a-z])[ ./-]*(20\d\d|\d\d)?(?!\d)/g)) trimestre(Number(x[1]), x[2]);
    for (const x of t.matchAll(/(?:^|\D)([1-4]) ?(?:er|ere|eme|e)? ?t(?:rim[a-z]*)?(?![a-z])[ ./-]*(20\d\d|\d\d)?(?!\d)/g)) trimestre(Number(x[1]), x[2]);
    return [...out];
  }
  // `sur` : née avant le paiement, encore due au millime, en entier, et le libellé ne nomme pas une autre période. Sinon `doute` dit
  // pourquoi (date, paye, avance, partie, bulletins, mois) et la personne décide. `nommee` : le libellé nomme SA période.
  function dettesDeLigne(livre, ligne, opts) {
    const o = opts || {}, l = ligne || {}, cible = Math.round(-num(l.montant) * 1000), prises = o.prises || new Set();
    if (!(cible > 0)) return [];
    const somme = L => L.reduce((t, x) => t + Math.round(x.montant * 1000), 0), out = [];
    // Un trimestre pris par une autre ligne prend ses mois, et un mois pris, son trimestre.
    const prise = d => prises.has(`${d.sorte}|${d.periode}`) || (d.sorte === 'cnss' && [...prises].some(k => k.startsWith('cnss|') && (trimestreDe(k.slice(5)) === d.periode || k.slice(5) === trimestreDe(d.periode))));
    (o.dettes || dettesDuLivre(livre)).forEach(d => {
      const mois = /-T\d$/.test(d.periode) ? `${d.periode.slice(0, 4)}-${String(Number(d.periode.slice(-1)) * 3 - 2).padStart(2, '0')}` : d.periode;
      if (prise(d) || (mois !== 'ouverture' && `${mois}-01` > txt(l.date))) return;
      const pose = (lignes, plus) => out.push({ sorte: d.sorte, periode: d.periode, cle: `${d.sorte}|${d.periode}`, nom: nomDeDette(d), lignes, debut: d.derniere,
        doute: d.derniere > txt(l.date) ? 'date' : d.doute ? 'paye' : '', ...(plus || {}) });
      if (d.sorte === 'salaires') {
        // Une paie tenue ici se lit sur ses bulletins pas encore payés ; ceux de décembre, dans ce que l'ouverture reprend. Tous
        // payés, ce qui reste au compte du personnel n'est plus un salaire (une saisie à verser) : la ligne garde ses gestes ordinaires.
        const siens = d.periode === 'ouverture' ? (livre && livre.bulletinsDecembreAvant) || [] : ((livre && livre.bulletins) || []).filter(b => `${b.annee}-${String(b.mois).padStart(2, '0')}` === d.periode);
        const bulletins = siens.filter(b => !b.payeLe), net = bulletins.reduce((t, b) => t + Math.round(num((b.calcul || {}).net) * 1000), 0);
        if (bulletins.length && net === cible) pose([{ compte: ((d.lignes[0] || d.brut[0]) || {}).compte, montant: cible / 1000 }], { bulletins: bulletins.map(b => b.id), doute: '' });
        else if (bulletins.length && d.periode === 'ouverture' && somme(d.lignes) === cible) pose(d.lignes, { bulletins: bulletins.map(b => b.id), autreNet: net / 1000, doute: 'bulletins' });
        if (siens.length) return;
        if (somme(d.lignes) === cible) pose(d.lignes);
        else if (d.avance && somme(d.brut) === cible) pose(d.brut, { doute: 'avance' });
        return;
      }
      if (somme(d.lignes) === cible) { pose(d.lignes); return; }
      // Une partie de ses comptes : seulement quand une seule façon tombe juste.
      const L = d.lignes.slice(0, 10), parts = [];
      for (let k = 1; k < (1 << L.length) - 1 && parts.length < 2; k++) { const p = L.filter((x, i) => k & (1 << i)); if (somme(p) === cible) parts.push(p); }
      if (parts.length === 1) pose(parts[0], { partie: true, reste: (somme(d.lignes) - cible) / 1000, doute: 'partie' });
    });
    const dites = periodesDuLibelle(l.libelle, l.date);
    const sienne = d => n => (d.periode === 'ouverture' ? finDePeriode(n) < d.debut.slice(0, 7) : n === d.periode);
    out.forEach(d => {
      d.nommee = dites.some(sienne(d));
      if (!d.doute && dites.length && !d.nommee && !(d.sorte === 'cnss' && dites.some(n => trimestreDe(n) === d.periode || trimestreDe(d.periode) === n))) d.doute = 'mois';
      d.sur = !d.doute;
    });
    // Un mois dû au millime passe avant un mois déjà payé en partie.
    const entieres = out.filter(d => d.doute !== 'avance'), R = entieres.length ? entieres : out, nommees = R.filter(d => d.nommee);
    return nommees.length === 1 ? nommees : R;
  }
  // L'écriture de ce paiement : la banque au crédit, chaque compte de la dette au débit, pour ce qu'il porte. Un brouillon,
  // comme `ecritureDeReglement` : elle se lit avant de se passer.
  function ecritureDeDette(ligne, dette, opts) {
    const o = opts || {}, l = ligne || {}, titre = titreDeDette(dette), lib = txt(l.libelle) || dette.nom;
    return { journal: txt(o.journal) || 'BQ', date: txt(l.date), piece: txt(l.reference), libelle: lib, source: 'banque',
      lignes: [{ compte: txt(o.compte), libelle: lib, debit: 0, credit: Math.abs(round3(num(l.montant))) },
        ...dette.lignes.map(x => ({ compte: x.compte, libelle: titre, debit: x.montant, credit: 0 }))] };
  }

  // La retenue à la source qui explique qu'une ligne paie MOINS que ses pièces : au millime, à l'un des taux du cabinet,
  // calculée sur le reste de chaque pièce. (1.390.441) D'abord sans le timbre ni les frais, comme l'entreprise la compte (119,000 et
  // non 119,010 sur 11 901,000 à 1 %), puis avec : tous les clients ne l'ôtent pas, et c'est la ligne de la banque qui tranche. Une
  // pièce déjà payée en partie se lit sur son reste. Sans taux réglé, rien ne s'explique ainsi (la règle inconnue ne fait rien :
  // 9.1.1) — une ligne qui paie moins reste « un écart ».
  function retenueDeReglement(pieces, montantLigne, taux) {
    const T = (Array.isArray(taux) ? taux : []).map(Number).filter(t => t > 0 && t < 100);
    const total = Math.round(Math.abs((pieces || []).reduce((s, p) => s + num(p.reste), 0)) * 1000);
    const ligne = Math.round(Math.abs(num(montantLigne)) * 1000);
    if (!(pieces || []).length || !(ligne < total)) return null;
    const ote = p => (p.entiere ? num(p.horsRetenue) : 0);
    for (const sans of (pieces.some(p => ote(p) > 0) ? [true, false] : [false])) {
      for (const t of T) {
        // Un avoir retire sa part de la retenue, comme il retire son montant.
        const rs = Math.abs(pieces.reduce((s, p) => s + Math.sign(num(p.reste)) * Math.round((Math.abs(num(p.reste)) - (sans ? ote(p) : 0)) * 1000 * t / 100), 0));
        if (rs && total - rs === ligne) return { taux: t, montant: rs / 1000 };
      }
    }
    return null;
  }

  // (1.390.394, N45) La ligne paie MOINS que les pièces cochées, sans retenue qui l'explique : un acompte. Les plus anciennes
  // sont payées en entier, la plus récente en partie, et `du` dit ce qui lui reste. Rien quand la ligne ne va pas jusqu'à elle
  // (une facture de trop est cochée), ni quand la ligne paie plus que ses pièces.
  function reglementPartiel(pieces, montantLigne) {
    const ms = v => Math.round(num(v) * 1000), total = (pieces || []).reduce((s, p) => s + ms(p.reste), 0), m = ms(montantLigne);
    const manque = Math.abs(total) - Math.abs(m);
    const factures = (pieces || []).filter(p => !p.avoir).sort((a, b) => a.date.localeCompare(b.date) || a.piece.localeCompare(b.piece));
    const last = factures[factures.length - 1];
    if (!m || !last || Math.sign(total) !== Math.sign(m) || manque <= 0 || manque >= Math.abs(ms(last.reste))) return null;
    const sens = Math.sign(m);
    return { piece: last, du: manque / 1000, pieces: pieces.map(p => (p === last ? { ...p, reste: sens * (Math.abs(ms(p.reste)) - manque) / 1000 } : p)) };
  }

  // Ce qui, parmi les pièces ouvertes, répond d'une ligne de relevé, et pourquoi : une pièce du même montant (`meme`),
  // une pièce payée au net de sa retenue (`net`), plusieurs pièces dont la somme tombe juste (`remise`, une remise de
  // chèques). Seule une réponse UNIQUE se propose (`proposees`) : deux factures du même montant, ou deux combinaisons
  // qui tombent juste, c'est au comptable de choisir — même règle que le rapprochement (une ambiguïté n'est jamais sûre).
  function reponsesDeLigne(livre, releveId, ligneId, opts) {
    const o = opts || {};
    const R = (livre.releves || []).find(x => x.id === releveId);
    const l = R && R.lignes.find(x => x.id === ligneId);
    const vide = { ouvertes: [], meme: [], net: [], remise: null, proposees: [], pourquoi: '', retenue: null, duTiers: [] };
    if (!l) return vide;
    const m = round3(num(l.montant));
    if (!m) return vide;
    // `o.ouvertes` : les pièces déjà lues pour tout le relevé ({ 1: …, -1: … }), pour ne pas relire le livre à chaque ligne.
    const ouvertes = (o.ouvertes && o.ouvertes[m > 0 ? 1 : -1]) || piecesOuvertes(livre, m > 0 ? 1 : -1, o);
    // Le TIERS d'une pièce, sinon son libellé : « Facture STEG » partagerait « facture » avec toute ligne qui le dit.
    const nomDe = p => p.tiers || p.libelle;
    const mots = p => motsCommuns(nomDe(p), l.libelle);
    const factures = ouvertes.filter(p => !p.avoir);
    const meme = factures.filter(p => round3(p.reste - m) === 0);
    const net = [];
    factures.forEach(p => { const r = retenueDeReglement([p], m, o.taux); if (r) net.push({ ...p, retenue: r }); });
    // Le tiers que la banque nomme départage deux pièces du même montant (comme le rapprochement : STRICTEMENT plus de
    // mots communs que toutes les autres).
    const departage = liste => {
      if (liste.length === 1) return liste[0];
      const r = parReference(liste, l.libelle, p => p.piece);
      if (r) return r;
      const sc = liste.map(mots), haut = Math.max(0, ...sc);
      return haut > 0 && sc.filter(x => x === haut).length === 1 ? liste[sc.indexOf(haut)] : null;
    };
    let remise = null;
    if (!meme.length && !net.length) {
      // Deux à quatre pièces parmi les vingt plus récentes : au-delà, la combinaison qui tombe juste ne prouve plus rien.
      const C = factures.slice(0, 20).map(p => ({ p, v: Math.round(Math.abs(p.reste) * 1000) }));
      const cible = Math.round(Math.abs(m) * 1000);
      const trouvees = [];
      const chercher = (debut, pris, somme) => {
        if (trouvees.length > 1) return;
        if (pris.length >= 2 && somme === cible) { trouvees.push(pris.slice()); return; }
        if (pris.length === 4 || somme >= cible) return;
        for (let i = debut; i < C.length; i++) { pris.push(C[i].p); chercher(i + 1, pris, somme + C[i].v); pris.pop(); }
      };
      chercher(0, [], 0);
      // (1.390.394, N45) Des factures moins un avoir du MÊME tiers : un avoir, et une à trois de ses factures. (1.390.397) Ou leur
      // net une fois la retenue à la source ôtée : ce que la ligne paie quand le client retient (2 000 moins 500, moins 1,5 %).
      const nu = p => `${p.compte}|${sansAccents(p.tiers.toLowerCase())}`, tauxHaut = Math.max(0, ...(Array.isArray(o.taux) ? o.taux : []).map(Number).filter(t => t > 0 && t < 100));
      ouvertes.filter(p => p.avoir).slice(0, 20).forEach(a => {
        const siennes = factures.filter(p => nu(p) === nu(a)).slice(0, 20), but = cible + Math.round(Math.abs(a.reste) * 1000);
        // Au-delà, même le plus fort des taux n'explique plus l'écart (quatre millimes : l'arrondi de chaque pièce).
        const haut = but + cible * tauxHaut / (100 - tauxHaut) + 4;
        const avecLui = (debut, pris, somme) => {
          if (trouvees.length > 1) return;
          if (pris.length && (somme === but || (somme > but && retenueDeReglement([...pris, a], m, o.taux)))) { trouvees.push([...pris, a]); return; }
          if (pris.length === 3 || somme > haut) return;
          for (let i = debut; i < siennes.length; i++) { pris.push(siennes[i]); avecLui(i + 1, pris, somme + Math.round(Math.abs(siennes[i].reste) * 1000)); pris.pop(); }
        };
        avecLui(0, [], 0);
      });
      // Du plus ancien au plus récent : l'ordre où on les lit sur le bordereau de remise.
      if (trouvees.length === 1) remise = trouvees[0].slice().sort((a, b) => a.date.localeCompare(b.date) || a.piece.localeCompare(b.piece));
    }
    const rsAvoir = remise && remise.some(p => p.avoir) ? retenueDeReglement(remise, m, o.taux) : null;
    const un = departage(meme);
    const unNet = !un && departage(net);
    const proposees = un ? [un] : unNet ? [unNet] : remise || [];
    const seuleNonReglee = un && ouvertes.filter(p => p.compte === un.compte && sansAccents(p.tiers.toLowerCase()) === sansAccents(un.tiers.toLowerCase())).length === 1;
    const mot = p => { const A = motsDe(l.libelle); const B = motsDe(nomDe(p)); const c = A.find(x => B.includes(x)); return c ? `« ${c.toUpperCase()} »` : ''; };
    const pourquoi = un ? ['même montant', refDans(l.libelle, un.piece) ? `réf. ${un.piece} au libellé` : mot(un), seuleNonReglee && un.tiers ? 'la seule non réglée' : ''].filter(Boolean).join(' · ')
      : unNet || rsAvoir ? `${rsAvoir ? 'moins l\'avoir, ' : ''}net de sa retenue ${fmtMontant((rsAvoir || unNet.retenue).montant)}${m > 0 ? ' · certificat à demander' : ' · certificat à remettre'}`
        : remise ? (remise.some(p => p.avoir) ? 'moins l\'avoir, au millime' : `${remise.length} pièces : leur somme fait la ligne`) : '';
    // `duTiers` : les pièces ouvertes du tiers que la banque nomme, montrées en face même quand rien ne tombe juste.
    const duTiers = ouvertes.filter(p => mots(p) > 0);
    return { ouvertes, meme, net, remise, proposees, pourquoi, retenue: unNet ? unNet.retenue : rsAvoir, duTiers };
  }

  // L'écriture de RÈGLEMENT d'une ligne de relevé : la banque d'un côté, chaque pièce payée de l'autre (son compte, son
  // tiers, sa pièce dans le libellé, pour que le lettrage la retrouve), et la retenue à la source quand la ligne est le
  // net de ses pièces — subie (4358, une créance) quand un client a retenu, opérée (4352, une dette) quand on a retenu
  // sur un fournisseur (comptes À VÉRIFIER, ceux de COMPTES_FISCAUX). Jamais enregistrée ici : un brouillon, comme
  // `ecritureProposee`.
  function ecritureDeReglement(ligne, pieces, opts) {
    const o = opts || {};
    const l = ligne || {};
    const m = round3(num(l.montant));
    const lib = txt(l.libelle) || 'Règlement';
    const rs = o.retenue && num(o.retenue.montant) > 0 ? round3(num(o.retenue.montant)) : 0;
    const lignes = [{ compte: txt(o.compte), libelle: lib, debit: m > 0 ? Math.abs(m) : 0, credit: m < 0 ? Math.abs(m) : 0 }];
    (pieces || []).forEach(p => {
      // (1.390.394, N45) Un avoir compté dans le règlement se solde de l'autre côté.
      const v = round3(Math.abs(num(p.reste))), auDebit = num(p.reste) < 0;
      lignes.push({ compte: txt(p.compte), tiers: txt(p.tiers), libelle: [txt(p.tiers), p.piece ? `lettre ${txt(p.piece)}` : ''].filter(Boolean).join(' · ') || lib,
        debit: auDebit ? v : 0, credit: auDebit ? 0 : v });
    });
    if (rs) {
      // (1.390.385, N24) Aux comptes de retenue du DOSSIER quand on les donne : sinon deux comptes portaient la même chose.
      lignes.push(m > 0 ? { compte: txt(o.rsSubie) || COMPTES_FISCAUX.rsSubie, libelle: `Retenue à la source subie${o.retenue.taux ? ` (${String(o.retenue.taux).replace('.', ',')} %)` : ''}`, debit: rs, credit: 0 }
        : { compte: txt(o.rsOperee) || COMPTES_FISCAUX.rsOperee, libelle: `Retenue à la source opérée${o.retenue.taux ? ` (${String(o.retenue.taux).replace('.', ',')} %)` : ''}`, debit: 0, credit: rs });
    }
    const pieceNom = (pieces || []).map(p => txt(p.piece)).filter(Boolean);
    return { journal: txt(o.journal) || 'BQ', date: txt(l.date), piece: txt(l.reference) || pieceNom.join(' ').slice(0, 60), libelle: lib, source: 'banque', lignes };
  }

  // Les suspens, DANS LES DEUX SENS (règle 6.8.1) : ce que la banque porte et que le livre n'a pas,
  // et ce que le livre porte et que la banque n'a pas. Ne regarder qu'un seul côté laisserait
  // passer un chèque émis jamais encaissé — c'est-à-dire l'écart le plus courant.
  function suspens(livre, releveId) {
    const R = (livre.releves || []).find(x => x.id === releveId);
    if (!R) return { banque: [], livre: [], ecart: 0, totalBanque: 0, totalLivre: 0 };
    const rapprochees = new Set();
    (livre.releves || []).filter(x => x.compte === R.compte).forEach(x => x.lignes.forEach(l => {
      facesDuRapprochement(l.rapprochement).forEach(f => rapprochees.add(f.ecritureId + '#' + f.ligne));
    }));
    const cote = R.lignes.filter(l => !(l.rapprochement && l.rapprochement.ecritureId));
    const toutes = lignesBancaires(livre, R.compte).filter(c => c.date <= (R.au || '9999-12-31'));
    // 10.12.0 — l'à-nouveau n'est jamais un suspens. C'est le solde de départ du compte, pas un
    // mouvement qui attend la banque : le lister côté livre faisait d'un rapprochement PARFAIT
    // depuis le 1er janvier un « écart 0,000 — dont 18 500,000 d'avant les relevés », et mettait la
    // balance d'ouverture en tête des pièces à pointer. Il reste dans le solde comptable, où il
    // compte ; il sort de la liste, où il n'a rien à faire. La règle vit dans `lignesARapprocher`.
    const aPointer = new Set(lignesARapprocher(livre, R.compte).map(c => c.ecritureId + '#' + c.ligne));
    const cotL = toutes.filter(c => !rapprochees.has(c.ecritureId + '#' + c.ligne) && aPointer.has(c.ecritureId + '#' + c.ligne));
    const sB = round3(cote.reduce((s, l) => s + num(l.montant), 0));
    const sL = round3(cotL.reduce((s, c) => s + c.montant, 0));
    // L'ÉCART est celui du rapprochement classique : le solde que la banque annonce à la date du
    // relevé, moins ce que le livre porte sur le compte à la même date (T-06). La première version
    // faisait « Σ suspens banque − Σ suspens livre » : sans borne basse côté livre et sans jamais
    // relire `soldeFin`, ce nombre ne pouvait pas tomber à zéro dès que les relevés ne couvraient
    // pas toute l'histoire du livre — le cas normal d'un cabinet qui reprend un dossier en cours
    // d'année. Un indicateur qui ne peut pas atteindre zéro est une décoration.
    // Les deux LISTES ne bougent pas : elles sont justes, et l'absence de borne basse côté livre y
    // est voulue (un chèque émis en juillet et encaissé en août doit apparaître). Ce qu'elles
    // expliquent de l'écart se compare ; le reste vient d'avant le premier relevé, et on le nomme.
    const soldeComptable = round3(toutes.reduce((s, c) => s + c.montant, 0));
    const ecart = round3(num(R.soldeFin) - soldeComptable);
    const ecartSuspens = round3(sB - sL);
    // Les deux TOTAUX aussi (10.12.0, vu au test humain) : l'écran les affichait sans les sommer, et
    // rien ne disait que « banque − livre » redonne l'écart. Un total que l'écran recalculerait
    // arrondirait autrement que celui-ci (9.3.0) : il vient d'ici.
    return { banque: cote, livre: cotL, ecart, soldeComptable, soldeFin: round3(num(R.soldeFin)), ecartSuspens, avant: round3(ecart - ecartSuspens), totalBanque: sB, totalLivre: sL };
  }

  // L'écriture PROPOSÉE depuis une ligne non rapprochée. Elle n'est jamais enregistrée ici : cette
  // fonction rend un brouillon, et il faut un clic pour qu'il devienne une écriture — la banque ne
  // fait pas foi contre la pièce. La table libellé → compte part VIDE : écrire « STEG → 606 » dans
  // le code serait poser une règle comptable que personne n'a validée (règle de la 9.1.1 : la
  // valeur par défaut d'une règle qu'on ne connaît pas est celle qui ne fait rien). Elle se
  // remplit toute seule, un libellé à la fois, quand le comptable choisit un compte.
  // 10.14.1 — les mots qu'on trouve sur TOUTES sortes de lignes de relevé ne disent rien du compte.
  // Le mot retenu était le plus long du libellé : « PRLV STEG FACTURE 0926 » retenait FACTURE → 606,
  // et le virement d'un CLIENT « VIR RECU FACTURE 012 » était ensuite proposé en charge (vu au test
  // humain). Un mot de cette liste n'est jamais retenu, et une règle ancienne qui n'en porte qu'un
  // ne décide plus rien.
  const MOTS_BANCAIRES = ['facture', 'factures', 'fact', 'prlv', 'prelevement', 'prelev', 'virement', 'vir', 'virt',
    'recu', 'recue', 'emis', 'emise', 'cheque', 'cheques', 'chq', 'remise', 'paiement', 'reglement', 'carte', 'agence',
    'compte', 'date', 'reference', 'numero', 'mois', 'tunis', 'tunisie', 'banque', 'operation', 'montant', 'dinars', 'client', 'fournisseur'];
  function motGenerique(m) { return MOTS_BANCAIRES.includes(sansAccents(String(m || '').toLowerCase()).trim()); }

  // Le mot d'un libellé qui servira de règle : le plus long de quatre lettres ou plus qui n'est pas un
  // mot bancaire. « PRLV STEG FACTURE 0926 » → STEG ; « FRAIS TENUE DE COMPTE » → FRAIS. Rien si le
  // libellé n'en a aucun : mieux vaut ne rien retenir que retenir un mot qui trompera.
  function motifDeLibelle(libelle) {
    const mots = String(libelle || '').split(/[^\p{L}]+/u).filter(m => m.length >= 4 && !motGenerique(m));
    let choisi = '';
    mots.forEach(m => { if (m.length > choisi.length) choisi = m; });
    return choisi.toUpperCase();
  }

  // (1.209.0) Une règle bornée à un sens ou à un montant ne prend que les lignes qui y entrent : `sens` « debit » (l'argent
  // sort, montant < 0) ou « credit » (il entre), `auPlusMillimes` le montant absolu au plus. Sans montant connu (un appel
  // d'avant), seules les règles sans borne s'appliquent : une borne qu'on ne peut pas vérifier ne prend rien.
  function regleAdmet(x, montant) {
    const borne = x.sens === 'debit' || x.sens === 'credit' || num(x.auPlusMillimes) > 0;
    if (!borne) return true;
    if (montant === undefined || montant === null || montant === '') return false;
    const m = round3(num(montant));
    if (x.sens === 'debit' && !(m < 0)) return false;
    if (x.sens === 'credit' && !(m > 0)) return false;
    if (num(x.auPlusMillimes) > 0 && Math.round(Math.abs(m) * 1000) > num(x.auPlusMillimes)) return false;
    return true;
  }
  // La précision d'une règle : le motif le plus long, puis une borne de plus (sens, montant) passe devant.
  const precisionRegle = x => txt(x.motif).length * 4 + (x.sens ? 2 : 0) + (num(x.auPlusMillimes) > 0 ? 1 : 0);
  function compteDuLibelle(table, libelle, montant) {
    const L = sansAccents(String(libelle || '').toLowerCase());
    const T = (Array.isArray(table) ? table : []).filter(x => x && txt(x.motif) && txt(x.compte) && !motGenerique(x.motif));
    // Le motif le plus LONG gagne : « STEG PRELEVEMENT » est plus précis que « STEG », et sans
    // cette règle le résultat dépendrait de l'ordre du tableau (règle de la correspondance, 9.3.0).
    let choisi = null;
    T.forEach(x => {
      if (!L.includes(sansAccents(txt(x.motif).toLowerCase()))) return;
      if (!regleAdmet(x, montant)) return;
      if (!choisi || precisionRegle(x) > precisionRegle(choisi)) choisi = x;
    });
    if (!choisi) return null;
    const t = choisi.tva && num(choisi.tva.taux) > 0 && txt(choisi.tva.compte) ? { taux: num(choisi.tva.taux), compte: txt(choisi.tva.compte) } : null;
    return { compte: txt(choisi.compte), libelle: txt(choisi.libelle), motif: txt(choisi.motif), tva: t, regle: choisi };
  }

  function ecritureProposee(ligne, table, opts) {
    const o = opts || {};
    const l = ligne || {};
    const m = round3(num(l.montant));
    const trouve = compteDuLibelle(table, l.libelle, l.montant);
    const banque = txt(o.compte);
    const contre = trouve ? trouve.compte : '';
    const lib = txt(l.libelle) || 'Mouvement bancaire';
    const a = Math.abs(m);
    // (1.209.0) Une règle avec TVA sépare le montant : hors taxe au compte de la règle, la TVA au sien, au millime (la TVA
    // est le reste, pour que l'écriture tombe juste). Taux et compte viennent de la règle : rien n'est écrit en dur.
    const tva = trouve && trouve.tva ? round3(a - round3(a / (1 + trouve.tva.taux / 100))) : 0;
    const ht = round3(a - tva);
    const contreLignes = tva
      ? [{ compte: contre, libelle: trouve.libelle || lib, debit: m < 0 ? ht : 0, credit: m > 0 ? ht : 0 },
        { compte: trouve.tva.compte, libelle: `TVA ${String(trouve.tva.taux).replace('.', ',')} % · ${lib}`, debit: m < 0 ? tva : 0, credit: m > 0 ? tva : 0 }]
      : [{ compte: contre, libelle: trouve && trouve.libelle ? trouve.libelle : lib, debit: m < 0 ? a : 0, credit: m > 0 ? a : 0 }];
    return {
      journal: txt(o.journal) || 'BQ',
      date: txt(l.date),
      piece: txt(l.reference),
      libelle: lib,
      source: 'banque',
      // L'argent entre (montant > 0) : la banque est débitée. Il sort : elle est créditée.
      lignes: [
        { compte: banque, libelle: lib, debit: m > 0 ? a : 0, credit: m < 0 ? a : 0 },
        ...contreLignes
      ],
      // Sans règle connue, la contrepartie reste VIDE et `ecritureValide` refusera l'enregistrement.
      // C'est voulu : verser d'office au 471 rangerait le doute dans un compte que personne ne
      // solde, et la question disparaîtrait sans avoir été posée.
      aChoisir: !contre,
      regle: trouve ? trouve.motif : ''
    };
  }

  // Le lettrage AUTOMATIQUE : on ne relie que ce qui se solde exactement (règle de `lettrer`), et
  // on ne relie jamais deux pièces que la référence ou le montant ne désignent pas ensemble.
  // Un lettrage automatique trop généreux est pire qu'aucun : il affirme qu'une facture est payée.
  function lettrageAuto(livre, compte, opts) {
    const o = opts || {};
    const jours = o.jours == null ? 90 : Math.max(0, Number(o.jours) || 0);
    const n = txt(compte);
    const ouvertes = [];
    // (1.360.0) Ce qui attend au brouillard ne se lettre pas d'office, et le compte rendu le DIT : « 3 lignes ouvertes »
    // sous un tableau qui en montre quatre (le brouillard compté) faisait chercher la quatrième.
    let auBrouillard = 0;
    (livre.ecritures || []).forEach(e => {
      if (e.statut === 'brouillard') { auBrouillard += (e.lignes || []).filter(l => txt(l.compte) === n && !txt(l.lettre)).length; return; }
      const ici = [];
      (e.lignes || []).forEach((l, i) => {
        if (txt(l.compte) !== n || txt(l.lettre)) return;
        ici.push({ id: e.id, i, date: e.date, piece: txt(e.piece), tiersId: txt(l.tiersId), tiers: txt(l.tiers), montant: round3(num(l.debit) - num(l.credit)) });
      });
      // (1.390.289) Plusieurs lignes ouvertes du même client dans une écriture (les à-nouveaux pièce par pièce) : chacune
      // se lettre seule, la pièce rouverte lue dans son libellé départage deux montants égaux.
      ici.forEach(x => {
        const memes = ici.filter(y => (y.tiersId || '~' + y.tiers) === (x.tiersId || '~' + x.tiers));
        if (memes.length > 1) { x.seule = true; const lib = txt((e.lignes[x.i] || {}).libelle); x.piece = (/—\s*(\S+)\s+du\s/.exec(lib) || [])[1] || x.piece; }
        ouvertes.push(x);
      });
    });
    const debits = ouvertes.filter(x => x.montant > 0);
    const credits = ouvertes.filter(x => x.montant < 0);
    // (1.390.11) Une écriture d'à-nouveaux porte plusieurs clients : ce qui est « utilisé » est la ligne d'UN client, pas
    // l'écriture entière, et la paire se lettre sur les lignes de ce client.
    const cle = x => `${x.id}|${x.tiersId || '~' + x.tiers}${x.seule ? '|' + x.i : ''}`;
    // Le client de la paire : le même identifiant des deux côtés, ou — sans identifiant des deux côtés — le même nom (un
    // dossier hors SkanFact ne nomme ses clients que par leur nom). Sinon la règle d'avant : la paire se forme, et se lettre
    // sur toutes les lignes du compte des deux écritures.
    const tiersDe = (x, y) => x.tiersId ? (x.tiersId === y.tiersId ? { id: x.tiersId } : undefined)
      : !y.tiersId && x.tiers && x.tiers === y.tiers ? { libelle: x.tiers } : undefined;
    const memeTiers = (a, b) => !a.tiersId || !b.tiersId || a.tiersId === b.tiersId;
    const utilises = new Set();
    const poses = [];
    debits.forEach(d => {
      if (utilises.has(cle(d))) return;
      const cands = credits.filter(c => !utilises.has(cle(c)) && c.id !== d.id && round3(c.montant + d.montant) === 0)
        .filter(c => memeTiers(c, d))
        .filter(c => ecartJours(c.date, d.date) <= jours);
      // La référence tranche quand plusieurs règlements du même montant existent ; sans elle, deux
      // candidats veulent dire qu'on ne sait pas, et on ne lettre pas.
      const parRef = cands.filter(c => d.piece && c.piece && (c.piece.includes(d.piece) || d.piece.includes(c.piece)));
      const choisi = parRef.length === 1 ? parRef[0] : (cands.length === 1 ? cands[0] : null);
      if (!choisi) return;
      const t0 = tiersDe(d, choisi);
      const seules = [d, choisi].filter(x => x.seule);
      const t = seules.length && t0 ? { ...t0, seules: Object.fromEntries(seules.map(x => [x.id, [x.i]])) } : t0;
      if (seules.length && !t0) return;
      const r = lettrer(livre, n, [d.id, choisi.id], '', o.par || 'auto', o.date || '', t);
      if (!r.ok) return;
      utilises.add(cle(d)); utilises.add(cle(choisi));
      poses.push({ lettre: r.lettre, ecritures: [d.id, choisi.id], montant: d.montant, ...(t ? { tiers: t } : {}) });
    });
    return { ok: true, poses, restent: ouvertes.length - ouvertes.filter(x => utilises.has(cle(x))).length, auBrouillard };
  }

  // Les tranches d'âge, en UN seul endroit. Elles vivaient dans core.js depuis la 2.5.0 ; le
  // Cabinet ne charge pas core.js (l'application gratuite n'embarque pas le produit payant), donc
  // les recopier aurait garanti deux définitions divergentes — et deux balances âgées qui ne disent
  // pas la même chose. core.js les réexporte depuis ici. À VÉRIFIER avec le comptable : 30/60/90
  // est l'usage, ce n'est pas une règle.
  const AGING_BUCKETS = [[0, 0, 'Pas encore échu'], [1, 30, '1 à 30 jours'], [31, 60, '31 à 60 jours'], [61, 90, '61 à 90 jours'], [91, 99999, 'Plus de 90 jours']];

  // L'échéancier et la balance âgée lisent les lignes de tiers NON LETTRÉES — jamais une liste à
  // part (SPEC-UI-CAB-022). Une seconde liste se désynchroniserait au premier lettrage.
  function echeancierDepuisLignes(entries, compteOuRole, todayIso) {
    const l = lettrageDepuisLignes(entries, compteOuRole, todayIso);
    const aujourdhui = txt(todayIso);
    const lignes = [];
    (l.rows || []).forEach(t => (t.ouverts || []).forEach(p => {
      // L'échéance quand la pièce en porte une, sa date sinon : une pièce sans échéance est due
      // le jour où elle est émise, et la ranger « pas encore échue » pour toujours la ferait
      // disparaître de ce que le cabinet doit réclamer.
      const echeance = txt(p.echeance) || txt(p.date);
      lignes.push({
        tiersId: t.tiersId, tiers: t.tiers, account: t.account,
        piece: p.piece, date: p.date, echeance, montant: round3(num(p.reste)),
        retard: aujourdhui && echeance && echeance < aujourdhui ? ecartJours(aujourdhui, echeance) : 0
      });
    }));
    lignes.sort((a, b) => (a.echeance || '').localeCompare(b.echeance || '') || (a.tiers || '').localeCompare(b.tiers || ''));
    return { lignes, total: round3(lignes.reduce((s, x) => s + x.montant, 0)), concorde: l.concorde, reste: l.reste };
  }

  function balanceAgeeDepuisLignes(entries, compteOuRole, todayIso, tranches) {
    const T = (Array.isArray(tranches) && tranches.length ? tranches : AGING_BUCKETS)
      .map(([min, max, label]) => ({ label, min, max, montant: 0, nombre: 0 }));
    const e = echeancierDepuisLignes(entries, compteOuRole, todayIso);
    // (1.378.8 ; issue 9, CABDECLARER-8) Tant qu'un compte n'est pas lettré, une facture de février et son règlement de
    // juin tombaient dans deux tranches : « plus de 90 jours : 10 138,800 » pour un client qui ne devait rien de si
    // vieux. Par tiers, ce qui vient en sens contraire (règlements, avoirs non lettrés) s'impute aux pièces les plus
    // ANCIENNES ; seul le reste se range par âge. `impute` dit que l'écran doit l'annoncer.
    let impute = false;
    const groupes = new Map();
    e.lignes.forEach(l => { const k = l.tiersId || ('~' + l.tiers); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(l); });
    const restes = [];
    groupes.forEach(ls => {
      const total = round3(ls.reduce((t, l) => t + l.montant, 0));
      const signe = total < 0 ? -1 : 1;
      let aImputer = round3(ls.filter(l => l.montant * signe < 0).reduce((t, l) => t - l.montant * signe, 0));
      if (!aImputer) { restes.push(...ls); return; }
      impute = true;
      ls.filter(l => l.montant * signe > 0).sort((x, y) => (x.echeance || '').localeCompare(y.echeance || '')).forEach(l => {
        const pris = Math.min(aImputer, l.montant * signe);
        aImputer = round3(aImputer - pris);
        const reste = round3(l.montant * signe - pris);
        if (reste) restes.push({ ...l, montant: reste * signe });
      });
    });
    const parTiers = {};
    restes.forEach(l => {
      const t = T.find(x => l.retard >= x.min && l.retard <= x.max) || T[T.length - 1];
      t.montant = round3(t.montant + l.montant); t.nombre++;
      const k = l.tiersId || ('~' + l.tiers);
      const r = parTiers[k] = parTiers[k] || { tiersId: l.tiersId, tiers: l.tiers, total: 0, parTranche: T.map(x => ({ label: x.label, montant: 0 })) };
      r.total = round3(r.total + l.montant);
      const i = T.indexOf(t);
      r.parTranche[i].montant = round3(r.parTranche[i].montant + l.montant);
    });
    return {
      tranches: T, tiers: Object.values(parTiers).sort((a, b) => b.total - a.total),
      total: round3(T.reduce((s, x) => s + x.montant, 0)), impute
    };
  }

  // ================================================== LA DÉCLARATION MENSUELLE (9.6.0)
  //
  // Ce que cette version fait : elle prépare les chiffres que le comptable RECOPIE sur le portail.
  // Ce qu'elle ne fera jamais : déposer à sa place. « Marquer déposée » est un pense-bête, pas un
  // accusé de réception — une application qui déposerait se tromperait un jour sans que personne ne
  // le sache (règle de la 5.2.0).
  //
  // La règle qui tient tout le reste : **une case dont on ne connaît pas la règle vaut `null`,
  // jamais 0.** Un zéro se recopie sur un formulaire ; un « — » avec sa raison se demande au
  // comptable. C'est la même règle que le seuil de retenue de la 9.1.1, appliquée à un formulaire
  // fiscal — et c'est la seule façon honnête de livrer cette version avant que le pilote ait montré
  // sa déclaration.
  //
  // Les comptes fiscaux vivent ICI parce que le Cabinet en a besoin et ne charge pas core.js. Un
  // test confronte cette table à `DEFAULT_ACCOUNTS` : deux tables séparées divergent, toujours
  // (6.8.0, 7.23.0), et deux déclarations qui ne lisent pas les mêmes comptes ne se comparent pas.
  const COMPTES_FISCAUX = {
    tvaCollectee: '4367',      // TVA collectée
    tvaDeductible: '4366',     // TVA déductible (porte aussi le crédit reporté)
    creditTva: '4364',         // (1.390.385) Crédit de TVA à reporter, quand le cabinet le tient sur son compte à lui
    tvaAPayer: '4365',         // TVA à décaisser : le net du mois, timbre et retenues compris
    timbre: '4368',            // Timbre fiscal encaissé pour le compte de l'État
    rsSubie: '4358',           // Retenue à la source SUBIE — une créance, jamais une dette
    rsOperee: '4352',          // Retenue à la source OPÉRÉE sur un fournisseur — une dette
    irpp: '4321',              // IRPP retenu sur les salaires
    cnss: '4531',              // CNSS — trimestrielle, rappelée ici pour mémoire
    fodec: '4369'              // (1.155.0) FODEC collectée sur les produits fabriqués (À VÉRIFIER, comme dans DEFAULT_ACCOUNTS)
  };

  // Les cases dont la RÈGLE n'est pas connue, et ce qu'on répond à leur place. Elles existent dans
  // l'objet — les taire ferait croire qu'elles n'existent pas — mais elles valent `null` et portent
  // la raison. Le jour où le comptable tranche, on remplace le motif par un calcul.
  // (1.378.6 ; issue 9, CABDECLARER-28) « À VÉRIFIER avec le comptable » s'affichait… au comptable, dans le Cabinet.
  // La mention suit le lecteur : chez lui, elle renvoie aux textes ; dans l'application du client, à son comptable.
  const A_VERIFIER = (typeof location !== 'undefined' && /\/cabinet\//.test(String(location.pathname || '')))
    ? 'À VÉRIFIER\u2060 dans les textes en vigueur' : 'À VÉRIFIER\u2060 avec le comptable';
  const CASES_A_VERIFIER = {
    tfp: 'La taxe de formation professionnelle se calcule sur la masse salariale ; aucun compte du plan de ce dossier ne la porte, et le taux dépend du secteur. ' + A_VERIFIER + '.',
    foprolos: 'Le FOPROLOS se calcule sur la masse salariale ; aucun compte du plan ne le porte. ' + A_VERIFIER + '.',
    tcl: 'La taxe sur les établissements : ni l\'assiette ni le taux ne sont établis ici. ' + A_VERIFIER + '.',
    acomptes: 'Les acomptes provisionnels dépendent de l\'impôt de l\'exercice précédent, que ce livre ne porte pas. ' + A_VERIFIER + '.'
  };

  // Reconnaître l'écriture de DÉCLARATION à sa forme, jamais à son libellé : elle touche le compte
  // « à décaisser » ET un compte de TVA dans la même pièce. C'est la seule signature qui tienne —
  // le client de l'exemple nomme la sienne « TVA-2026-08 », la nôtre s'appelle « DECL-2026-08 »,
  // et un cabinet la nommera autrement. Sans elle, la TVA collectée d'un mois déjà déclaré tombe
  // à zéro : l'écriture de déclaration DÉBITE le 4367 d'exactement ce que les ventes y ont crédité,
  // et le mois paraît vide. C'est le parcours réel qui l'a montré, sur le jeu d'exemple.
  // 10.14.0 — et un mois en CRÉDIT n'a rien à décaisser : sans timbre ni retenue, sa déclaration
  // solde la collectée contre la déductible et ne touche pas le 4365. Non reconnue, elle effaçait la
  // TVA collectée du mois (190 déclarés par le client, 0 au Cabinet) et la déductible avec elle —
  // le net tombait juste, les deux cases qu'on recopie, non. Même chose un mois où les avoirs
  // dépassent les ventes. Trouvé en confrontant les deux applications sur des jeux que l'exemple ne
  // portait pas (chaque facture de l'exemple a un timbre, donc chaque déclaration un 4365). La
  // seconde signature est étroite exprès : une pièce qui ne touche QUE des comptes fiscaux, qui
  // porte la collectée ET la déductible, au dernier jour de son mois — une autoliquidation, datée de
  // sa facture, n'y ressemble pas. Et un mois sans TVA mais avec un timbre (une vente exonérée) ou
  // une retenue opérée déclare ces seuls comptes contre le 4365 : la première signature les lit aussi,
  // sinon la case « Droit de timbre » tombait à zéro (1 DT déclaré par le client, 0 au Cabinet).
  //
  // (1.390.392) Un miroir a la nature de son ORIGINAL. Jugé sur ses lignes retournées, celui d'un crédit rangé au 4364 avait
  // la forme d'une écriture de déclaration (la collectée au débit, le crédit au crédit, le dernier jour du mois), et celui
  // d'un mois sans achat celle d'un rangement : l'un restait compté sans l'autre, et le crédit reporté était faux.
  const aJuger = (e, comptes) => (e && (e.contrepasseDe || e.extourneDe) && comptes && comptes.originalDe && comptes.originalDe(e)) || e;
  // (1.390.394) Jugée une fois par lecture du livre (`comptesDeLaDeclaration`) : chaque case relit toutes les écritures, et le
  // contrôle avant clôture relit chaque mois.
  const jugee = (quoi, e, comptes, juger) => {
    const g = e && comptes && comptes.jugees ? comptes.jugees[quoi] : null;
    if (!g) return juger(e, comptes);
    if (!g.has(e)) g.set(e, juger(e, comptes));
    return g.get(e);
  };
  function estEcritureDeclaration(ecriture, comptes) {
    return jugee('declaration', ecriture, comptes, aLaFormeDeLaDeclaration);
  }
  function aLaFormeDeLaDeclaration(ecriture, comptes) {
    const e = aJuger(ecriture, comptes);
    // (1.390.88, revue du 30/11, CALCC-1) Un À-NOUVEAU n'est jamais l'écriture de déclaration d'un mois : une balance
    // d'ouverture qui porte un crédit de TVA (4366) et la TVA de décembre à payer (4365) en avait la FORME, et janvier
    // cochait « ✓ Écriture du mois passée » sans qu'aucune ne le soit — plus aucun bouton ne l'écrivait.
    if (e && (e.journal === 'AN' || e.source === 'an')) return false;
    const c = comptes || {};
    if (!txt(c.aPayer)) return false;
    const lignes = (e && e.lignes) || [], roles = lignes.map(l => roleLu(l.compte, c)), touche = r => roles.includes(r), autres = ['collectee', 'deductible', 'credit', 'timbre', 'rsOperee', 'fodec'];
    if (rangeSousLaDeductible(lignes, c, 1) || neTouchePasLesRoles(lignes, roles)) return false;
    // (1.390.391) Le 4364 aussi : une vente de janvier arrivée après coup réduit le crédit d'avril, et son complément ne touche
    // que le crédit et l'à-payer. Non reconnu, il n'était jamais proposé.
    if (touche('aPayer') && autres.some(touche)) return true;
    // (1.390.385) Un mois sans achat s'impute tout entier sur le crédit reporté (4364) : la collectée au débit, le crédit au
    // crédit. Dans l'autre sens, c'est un reclassement (`estVirementDeTva`).
    const surLeCredit = lignes.some((l, i) => roles[i] === 'credit' && num(l.credit) > 0) && lignes.some((l, i) => roles[i] === 'collectee' && num(l.debit) > 0);
    if (!touche('collectee') || !(touche('deductible') || surLeCredit)) return false;
    if (!roles.every(r => r === 'aPayer' || autres.includes(r))) return false;
    const d = txt(e.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    return Number(d.slice(8, 10)) === new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
  }

  // (1.390.385) Un virement entre comptes de TVA n'est l'activité d'aucun mois : le crédit rangé du 4366 au 4364, un 436700
  // repris au 4364, deux sous-comptes déductibles rectifiés. Compté, il se lisait comme de la TVA du mois.
  function estVirementDeTva(ecriture, comptes) {
    return jugee('virement', ecriture, comptes, aLaFormeDuVirement);
  }
  function aLaFormeDuVirement(ecriture, comptes) {
    // Un miroir a les comptes de son original : la forme se lit sur lui.
    const c = comptes || {}, lignes = ((ecriture && ecriture.lignes) || []).filter(l => txt(l.compte)), L = lignes.map(l => roleLu(l.compte, c));
    if (!L.length || !txt(c.deductible)) return false;
    if (neTouchePasLesRoles(lignes, L)) return true;
    if (!L.every(r => r === 'collectee' || r === 'deductible' || r === 'credit')) return false;
    // Une autoliquidation (collectée et déductible, sans le crédit reporté) est l'activité du mois.
    return !L.includes('collectee') || (L.includes('credit') && !L.includes('deductible')) || rangeSousLaDeductible(lignes, c);
  }
  // Le rôle fiscal qui LIT ce compte (`comptesDeLaDeclaration`) ; des comptes donnés sans leur livre : le plus long début.
  const roleLu = (compte, comptes) => (comptes.roleDe ? comptes.roleDe(txt(compte))
    : (Object.entries(comptes).filter(([, p]) => txt(p) && txt(compte).startsWith(txt(p))).sort((a, b) => txt(b[1]).length - txt(a[1]).length)[0] || [''])[0]);
  // (1.390.392, N33) Une OD qui ramène au compte du dossier ce que SkanFact écrivait au sien (`ecritureDeReclassement`) : chaque
  // rôle fiscal qu'elle touche y retrouve son total. Elle n'est ni l'activité ni la déclaration d'aucun mois.
  const neTouchePasLesRoles = (lignes, roles) => {
    const total = {};
    lignes.forEach((l, i) => { if (roles[i]) total[roles[i]] = round3((total[roles[i]] || 0) + num(l.debit) - num(l.credit)); });
    const v = Object.values(total);
    return v.length > 0 && v.every(x => Math.abs(x) < 0.0005);
  };
  // (1.390.392) Le crédit à reporter que le cabinet a choisi SOUS la TVA déductible (43667) : un crédit repris à la collectée
  // et rangé là se lisait comme une TVA collectée et une déductible de plus, et ne se déduisait d'aucun mois. `sens` : 1 pour
  // ce qui y entre (l'autre sens est l'écriture d'un mois sans achat).
  const rangeSousLaDeductible = (lignes, c, sens) => {
    const L = (lignes || []).filter(l => txt(l.compte)), sous = l => txt(l.compte).startsWith(c.creditSous), net = L.filter(l => c.creditSous && sous(l)).reduce((t, l) => round3(t + num(l.debit) - num(l.credit)), 0);
    return !!net && L.every(l => sous(l) || roleLu(l.compte, c) === 'collectee') && (!sens || net * sens > 0);
  };
  // (1.390.392) Le crédit de TVA qu'une écriture apporte (ou retire) hors de l'activité du mois et de sa déclaration : une
  // ouverture, un rangement, son annulation, une OD au 4364. Il compte pour le mois de SA date, quel que soit le chemin qui
  // calcule le crédit reporté : rangé le 1er février, il attendait mars, et février faisait payer 107,377 DT non dus.
  function creditApporte(e, comptes, lit) {
    if (estEcritureDeclaration(e, comptes)) return 0;
    const entier = e.journal === 'AN' || estVirementDeTva(e, comptes), surCred = lit('credit'), surDed = lit('deductible');
    return (e.lignes || []).reduce((t, l) => (surCred(l.compte) || (entier && surDed(l.compte)) ? round3(t + num(l.debit) - num(l.credit)) : t), 0);
  }

  // (1.390.299, remonté de l'écran à la 1.390.385) Un dossier au plan à six chiffres (401000, 436600) recevait des écritures
  // en 4366 et 401. Un compte écrit par défaut prend le FORMAT du plan du dossier : le compte du plan qui le prolonge
  // (« 4366 » → « 436600 »), sinon complété de zéros jusqu'à sa longueur.
  function compteAuPlan(livre, compte) {
    const c = String(compte || ''), L = longueurDuPlan(livre);
    if (!c || !L || L <= c.length) return c;
    return livre.plan.map(x => String(x.compte || '')).filter(x => x.length === L && x.startsWith(c)).sort()[0] || c.padEnd(L, '0');
  }
  // La longueur du plan : celle de la plupart de ses comptes (un 401 venu d'une pièce de SkanFact ne la change pas). Seul un
  // plan à longueur fixe (six chiffres ou plus, comme Sage) en a une : le plan tunisien mêle 401 et 4366. Rend 0 sinon.
  const longueursLues = new WeakMap();
  function longueurDuPlan(livre) {
    const source = (livre && livre.plan) || [], lue = longueursLues.get(source);
    if (lue && lue.n === source.length) return lue.L;
    const plan = [...new Set(source.map(x => String(x.compte || '')).filter(x => /^\d{3,}$/.test(x)))], longueurs = {};
    plan.forEach(x => { longueurs[x.length] = (longueurs[x.length] || 0) + 1; });
    const [l, n] = Object.entries(longueurs).map(([x, k]) => [Number(x), k]).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [0, 0];
    const L = l < 6 || n / plan.length < 0.6 ? 0 : l;
    longueursLues.set(source, { n: source.length, L });
    return L;
  }

  // Le début des comptes qu'une case LIT : celui du compte choisi. (1.390.392) Le compte général du plan (436600 pour 4366) lit
  // toute sa famille, comme avant d'être choisi : 436610 et 436620 y sont. (1.390.399) Un de ses sous-comptes aussi (`lecteurDuRole`).
  const compteDuRole = (livre, role) => {
    const p = (livre.plan || []).find(c => c.role === role), c = txt(p && p.compte), defaut = COMPTES_FISCAUX[role] || '';
    return !c || (defaut && c.startsWith(defaut)) ? defaut : c;
  };
  const estReuni = (e, comptes) => { const L = ((e && e.lignes) || []).filter(l => txt(l.compte)); return neTouchePasLesRoles(L, L.map(l => roleLu(l.compte, comptes))); };
  // Le compte où une écriture préparée ÉCRIT ce rôle : celui de ce dossier (`compteDuDossier`).
  const compteAEcrire = (livre, role) => {
    const p = ((livre && livre.plan) || []).find(c => c.role === role);
    return txt(p && p.compte) || (role === 'tvaAPayer' && compteAPayerDeLAnnee(livre)) || compteDuDossier(livre, role).compte;
  };
  // (1.390.391) La TVA à payer reste au compte que le livre utilise déjà cette année : janvier écrit au 4365 et payé au 4365,
  // février partait au 436500, et les deux comptes restaient ouverts de chaque côté du bilan. La dernière écriture de
  // déclaration le dit ; sinon l'à-nouveau ou le versement de l'année.
  function compteAPayerDeLAnnee(livre) {
    const debut = COMPTES_FISCAUX.tvaAPayer, sur = e => (e.lignes || []).find(l => txt(l.compte).startsWith(debut));
    const L = ((livre && livre.ecritures) || []).filter(e => e.statut !== 'contrepassee' && !e.contrepasseDe && sur(e)).sort((a, b) => (txt(a.date) < txt(b.date) ? 1 : -1));
    if (!L.length) return '';
    const { comptes } = comptesDeLaDeclaration(livre);
    const e = L.find(x => estEcritureDeclaration(x, comptes)) || L.find(x => x.journal === 'AN' || (x.lignes || []).some(l => /^5/.test(txt(l.compte))));
    return e ? txt(sur(e).compte) : '';
  }
  // Les comptes que la déclaration lit dans ce livre, et `lit(compte, role)` : (1.390.391) une ligne ne nourrit qu'UNE case,
  // celle dont le compte est le plus long début du sien. Le 432100 choisi pour les retenues opérées se lisait aussi comme
  // l'IRPP des salaires (4321), et la déclaration comptait 120 DT deux fois.
  function comptesDeLaDeclaration(livre) {
    const de = role => compteDuRole(livre, role);
    const cColl = de('tvaCollectee'), cDed = de('tvaDeductible');
    // (1.390.385, N39) Le crédit reporté se lit sur le 4366 ET sur le 4364 « Crédit de TVA à reporter » : 846,215 DT repris
    // au 4364 étaient ignorés, et le mois faisait payer une TVA que le crédit couvrait. Un 43667, lui, est déjà sous le 4366.
    const cCred = (c => (!c || (cDed && c.startsWith(cDed)) || (cColl && c.startsWith(cColl)) ? '' : c))(compteDuRole(livre, 'creditTva'));
    const comptes = { collectee: cColl, deductible: cDed, credit: cCred, aPayer: de('tvaAPayer'), timbre: de('timbre'), rsOperee: de('rsOperee'), rsSubie: de('rsSubie'), irpp: de('irpp'), fodec: de('fodec') };
    const roles = Object.entries(comptes).filter(([, c]) => c), vus = new Map();
    // Hors de la liste des comptes : l'écriture qu'un miroir annule (`aJuger`), cherchée au premier miroir ; et le compte du
    // crédit à reporter quand il est sous la TVA déductible (`rangeSousLaDeductible`).
    let parId = null;
    const sousDed = compteDuRole(livre, 'creditTva');
    // (1.390.392, N43) Et le compte de SkanFact lui-même (4352, sans suite) : ce qu'il y a écrit avant que le dossier ait son compte
    // (432100) reste de ce rôle, sinon un mois déjà déclaré changeait de chiffre.
    const nus = new Map(Object.keys(comptes).map(r => [COMPTES_FISCAUX[{ collectee: 'tvaCollectee', deductible: 'tvaDeductible', credit: 'creditTva', aPayer: 'tvaAPayer' }[r] || r], r]));
    // (1.390.399) Le compte donné à un rôle que la déclaration ne lit pas (la TFP au 432150) sort de la case de sa racine.
    const ailleurs = ((livre && livre.plan) || []).filter(c => c.role && !COMPTES_FISCAUX[c.role] && txt(c.compte)).map(c => txt(c.compte));
    const roleDe = compte => {
      if (!vus.has(compte)) {
        const lu = roles.filter(([, c]) => compte.startsWith(c)).sort((a, b) => b[1].length - a[1].length)[0] || null;
        vus.set(compte, !lu ? nus.get(compte) || '' : ailleurs.some(a => a.length > lu[1].length && compte.startsWith(a)) ? '' : lu[0]);
      }
      return vus.get(compte);
    };
    Object.defineProperties(comptes, { jugees: { value: { declaration: new WeakMap(), virement: new WeakMap() } }, creditSous: { value: cDed && sousDed !== cDed && sousDed.startsWith(cDed) ? sousDed : '' }, roleDe: { value: roleDe },
      originalDe: { value: e => (parId = parId || new Map((livre.ecritures || []).map(x => [x.id, x]))).get(e.contrepasseDe || e.extourneDe) } });
    return { comptes, reunie: jugeDeReunion(livre), lit: role => { const r = { tvaCollectee: 'collectee', tvaDeductible: 'deductible' }[role] || role; return compte => roleDe(txt(compte)) === r; } };
  }

  // Le mouvement d'un compte (et de ses sous-comptes) sur une période, avec les écritures qui le
  // font : c'est ce qui rend une case TRAÇABLE. Un chiffre qu'on ne peut pas ouvrir se croit ou ne
  // se croit pas ; un chiffre qui montre ses pièces se vérifie.
  function mouvementCompte(livre, prefixe, du, au, exclure, lit) {
    const n = txt(prefixe);
    let debit = 0, credit = 0;
    const ecritures = [], sous = {};
    if (!n) return { debit: 0, credit: 0, ecritures: [], sous };
    (livre.ecritures || []).forEach(e => {
      if (e.statut === 'brouillard') return;
      if (du && e.date < du) return;
      if (au && e.date > au) return;
      if (exclure && exclure(e)) return;
      let touche = false;
      (e.lignes || []).forEach(l => {
        if (lit ? !lit(l.compte) : !txt(l.compte).startsWith(n)) return;
        touche = true;
        debit = round3(debit + num(l.debit));
        credit = round3(credit + num(l.credit));
        const k = txt(l.compte);
        sous[k] = sous[k] || { compte: k, debit: 0, credit: 0 };
        sous[k].debit = round3(sous[k].debit + num(l.debit));
        sous[k].credit = round3(sous[k].credit + num(l.credit));
      });
      if (touche) ecritures.push(e.id);
    });
    return { debit, credit, ecritures, sous };
  }

  // Ce qu'on RETIENT dans le mois n'est pas ce qu'on REVERSE (10.12.0). La case « IRPP » lisait le
  // mouvement NET du 4321 : l'IRPP de juin, reversé en juillet, se retranchait de celui retenu en
  // juillet, et la case tombait à presque rien — un chiffre faux à recopier sur le portail, trouvé en
  // faisant reverser son IRPP au garage de l'exemple. Un reversement se reconnaît à sa FORME : il
  // solde la dette dans une pièce qui touche la trésorerie (classe 5). Une correction — la
  // contre-passation d'une paie — la solde sans trésorerie : elle compte, elle. Pour une CRÉANCE
  // (retenue subie), c'est l'inverse : ce qui la rembourse passe par la trésorerie.
  function retenuDuMois(livre, compte, du, au, exclure, lit, sens) {
    const n = txt(compte);
    const ecritures = [], sous = {};
    let v = 0;
    if (!n) return { v: 0, e: [], sous };
    const creance = sens === 'creance';
    (livre.ecritures || []).forEach(e => {
      if (e.statut === 'brouillard') return;
      if (du && e.date < du) return;
      if (au && e.date > au) return;
      if (exclure && exclure(e)) return;
      // Un RÈGLEMENT de tiers n'est pas un reversement (10.14.0) : il touche la trésorerie ET un
      // compte de client ou de fournisseur. La retenue y naît au paiement, et un remboursement au
      // tiers la défait — les deux comptent. Seul ce qui passe de l'État à la banque (ou l'inverse),
      // sans tiers, solde la retenue sans la défaire.
      const tresorerie = (e.lignes || []).some(l => /^5/.test(txt(l.compte)))
        && !(e.lignes || []).some(l => /^4[01]/.test(txt(l.compte)));
      let touche = false;
      (e.lignes || []).forEach(l => {
        if (lit ? !lit(l.compte) : !txt(l.compte).startsWith(n)) return;
        const naitre = creance ? num(l.debit) : num(l.credit);
        const solder = tresorerie ? 0 : (creance ? num(l.credit) : num(l.debit));
        if (!naitre && !solder) return;
        touche = true;
        v = round3(v + naitre - solder);
        sous[txt(l.compte)] = round3((sous[txt(l.compte)] || 0) + naitre - solder);
      });
      if (touche) ecritures.push(e.id);
    });
    return { v, e: ecritures, sous };
  }

  const caseDe = (montant, ecritures) => ({ montant: round3(montant), ecritures: ecritures || [] });
  const caseInconnue = motif => ({ montant: null, ecritures: [], motif });

  // (1.378.7 ; issue 9, CABDECLARER-23) « D'où ça vient » listait les pièces d'une case sans un montant : on ne pouvait
  // pas recompter la TVA due. Chaque pièce porte ce qu'elle met dans la case (le mouvement du compte de la case) et,
  // pour la TVA, sa base hors taxes ; le total ne se rend que s'il retombe sur la case (une égalité se vérifie avant
  // de s'afficher).
  const ROLE_CASE = { tvaCollectee: ['tvaCollectee', 1], tvaDeductible: ['tvaDeductible', -1], timbre: ['timbre', 1],
    retenuesOperees: ['rsOperee', 1], retenuesSubies: ['rsSubie', -1], irpp: ['irpp', 1], fodec: ['fodec', 1] };
  function piecesDeCase(livre, cle, c) {
    const rc = ROLE_CASE[cle];
    const lit = rc && txt(compteDuRole(livre, rc[0])) ? comptesDeLaDeclaration(livre).lit(rc[0]) : null;
    const index = new Map(((livre && livre.ecritures) || []).map(e => [e.id, e]));
    const lignes = ((c && c.ecritures) || []).map(id => {
      const e = index.get(id);
      if (!e) return null;
      const som = (garde, sens) => round3((e.lignes || []).filter(l => garde(txt(l.compte)))
        .reduce((t, l) => t + sens * ((Number(l.credit) || 0) - (Number(l.debit) || 0)), 0));
      return { id, date: e.date, journal: e.journal, piece: e.piece, libelle: e.libelle,
        base: cle === 'tvaCollectee' ? som(k => /^7/.test(k), 1) : cle === 'tvaDeductible' ? som(k => /^[236]/.test(k), -1) : null,
        montant: lit ? som(lit, rc[1]) : null };
    }).filter(Boolean);
    const tot = k => (lignes.some(l => l[k] != null) ? round3(lignes.reduce((t, l) => t + (l[k] || 0), 0)) : null);
    const montant = tot('montant');
    const juste = montant != null && c && c.montant != null && Math.abs(round3(montant - c.montant)) < 0.0005;
    return { lignes, base: juste ? tot('base') : null, montant: juste ? montant : null, juste };
  }

  // (1.390.385, N24) Un compte de l'État (43…) que le mois a mouvementé et qu'AUCUNE case ne lit : 4,000 DT de timbre au 437500
  // se déclaraient « 0,000 · calculé ». SkanFact ne dit pas ce que c'est (aucune correspondance ne s'invente) : il le nomme,
  // et le comptable choisit le compte à lire. Un versement à l'État n'en est pas un, et l'impôt sur les bénéfices (431) n'a
  // pas sa place dans cette déclaration. `ouverture` : un crédit de TVA repris au compte de la collectée, que rien ne reporte.
  const compteTfpFoprolos = livre => lecteurDuRole(livre, 'tfpFoprolos').debut;
  const prefixesLus = livre => [...ROLES_DE_LA_DECLARATION.map(r => r[0]), 'irpp', 'fodec', ...Object.keys(CASES_A_VERIFIER)].map(r => compteDuRole(livre, r))
    .concat(compteTfpFoprolos(livre)).filter(Boolean);
  const horsDesCases = (lus, compte) => /^43/.test(compte) && !/^431/.test(compte) && !lus.some(p => compte.startsWith(p));
  function comptesNonLus(livre, du, au, comptes) {
    const lus = prefixesLus(livre), par = new Map(), ouv = new Map();
    const noter = (carte, l) => { const c = txt(l.compte), x = carte.get(c) || { compte: c, debit: 0, credit: 0 }; x.debit = round3(x.debit + num(l.debit)); x.credit = round3(x.credit + num(l.credit)); carte.set(c, x); };
    (livre.ecritures || []).forEach(e => {
      if (e.statut === 'brouillard' || e.date > au) return;
      // (1.390.391) Le crédit rangé au 4364 par une OD ne se redemande pas : elle solde l'ouverture, quel que soit son journal.
      if (e.journal === 'AN' || (estVirementDeTva(e, comptes) && !estEcritureDeclaration(e, comptes))) { if (!estReuni(e, comptes)) (e.lignes || []).filter(l => roleLu(l.compte, comptes) === 'collectee').forEach(l => noter(ouv, l)); return; }
      if (e.date < du || estEcritureDeclaration(e, comptes)) return;
      const L = e.lignes || [];
      if (L.some(l => /^5/.test(txt(l.compte))) && !L.some(l => /^4[01]/.test(txt(l.compte)))) return;
      L.filter(l => horsDesCases(lus, txt(l.compte))).forEach(l => noter(par, l));
    });
    const nomme = x => ({ ...x, libelle: txt(((livre.plan || []).find(c => c.compte === x.compte) || {}).libelle) || libelleDuPlan(x.compte) });
    return [...par.values()].filter(x => Math.abs(round3(x.debit - x.credit)) >= 0.0005).map(nomme)
      .concat([...ouv.values()].filter(x => round3(x.debit - x.credit) >= 0.0005).map(x => ({ ...nomme(x), ouverture: true })))
      .sort((a, b) => a.compte.localeCompare(b.compte));
  }
  // Les mêmes, dans un fichier d'écritures qu'on s'apprête à importer : dits AVANT que rien n'entre.
  function comptesHorsDeclaration(livre, lignes) {
    const lus = prefixesLus(livre), vus = new Map();
    (lignes || []).forEach(l => { const c = txt(l.compte); if (horsDesCases(lus, c) && !vus.has(c)) vus.set(c, { compte: c, libelle: txt(((livre.plan || []).find(p => p.compte === c) || {}).libelle) || txt(l.libelle) }); });
    return [...vus.values()].sort((a, b) => a.compte.localeCompare(b.compte));
  }

  // (1.390.394, N49) Un mois DÉPOSÉ ne se réécrit pas (règle 10.14.0) : ses cases restent celles du dépôt. Ce qu'une pièce
  // arrivée après lui change se déclare dans le premier mois pas encore déposé, nommé à part, et le crédit qu'on y reporte est
  // celui qui a été déposé. La page d'avril montrait 419,013 DT de crédit d'avant pour 410,463 déposés, et 8,550 DT de TVA
  // déductible de moins : le solde tombait juste, et les deux cases à recopier étaient fausses. Le délai et la case d'une TVA
  // oubliée : À VÉRIFIER (docs/a-decider.md).
  const CASES_EN_RETARD = ['tvaCollectee', 'tvaDeductible', 'timbre', 'fodec', 'retenuesOperees', 'irpp', 'tfp', 'foprolos'];
  const montantDeCase = x => (x && x.montant != null && x.montant !== '' ? num(x.montant) : null);
  const moisApres = m => (m.slice(5) === '12' ? `${Number(m.slice(0, 4)) + 1}-01` : `${m.slice(0, 5)}${String(Number(m.slice(5)) + 1).padStart(2, '0')}`);
  // (1.390.399) Deux questions à part : ce mois est-il DÉPOSÉ (le jour du dépôt suffit), et sait-on ses chiffres de TVA (`lu`) ?
  // Pointé depuis les Échéances, « Néant » ou « pièces reçues ailleurs » répond oui à la première, et pas à la seconde : pris
  // pour ouvert, il recevait la TVA tardive des autres mois, et personne ne la déclarait.
  function depotDuMois(livre, periode) {
    const d = ((livre && livre.declarations) || []).find(x => x.periode === periode);
    if (!d || !d.deposee || !d.deposee.le) return null;
    const cases = d.cases || {}, lu = k => montantDeCase(cases[k]);
    lu.vide = k => k in cases && lu(k) === null; // déposée sans qu'elle se sache : la paie du mois attendait
    const plein = ['tvaCollectee', 'tvaDeductible', 'creditReporte', 'netAPayer', 'creditAReporter'].every(k => lu(k) !== null);
    // `pris` : l'instant où ses chiffres ont été pris au livre (la préparation), sinon la fin du jour du dépôt.
    const jour = Date.parse(txt(d.deposee.le).slice(0, 10) + 'T23:59:59Z');
    return { lu: plein ? lu : null, neant: !plein && lu('tvaCollectee') === 0 && lu('tvaDeductible') === 0, total: lu('aDecaisser'), pris: Number(d.prepareeLe) > 1e11 ? Number(d.prepareeLe) : jour, repris: CASES_EN_RETARD.some(k => lu(k + 'Retard')) };
  }
  // Les chiffres d'un mois déposé « Néant » : rien, et le crédit d'avant passe tel quel.
  const CASES_NEANT = ['tvaCollectee', 'tvaDeductible', 'netAPayer', 'timbre', 'fodec', 'retenuesOperees', 'irpp', 'tfp', 'foprolos', 'aDecaisser'];
  const luNeant = credit => { const lu = k => (k === 'creditReporte' || k === 'creditAReporter' ? Math.max(0, credit) : CASES_NEANT.includes(k) ? 0 : null); lu.vide = () => false; return lu; };
  // Ce que les écritures de déclaration d'un mois ont déclaré AU-DELÀ du dépôt : un complément écrit pour une rectificative
  // (l'ancienne règle, ou un exercice déposé en entier). C'est déclaré : le mois suivant ne le reprend pas, et rien ne le défait.
  // Un complément posé après le dépôt dit tout ce qui le dépasse ; une écriture seule, passée après lui, ce que le livre confirme.
  function priseParComplement(ecritures, comptes, pm, D, lu, retard) {
    const E = { collectee: 0, timbre: 0, rsOperee: 0, fodec: 0, aPayer: 0 }, prise = {}, { passees } = ecrituresDeLaDeclaration({ ecritures }, comptes, pm + '-01', pm + '-31');
    const complement = passees.length > 1 && passees.some(e => e.statut === 'brouillard' || !(Number(e.valideeLe) <= D.pris));
    if (!passees.length || !(complement || Object.keys(retard).length)) return { prise, pieces: [] };
    passees.forEach(e => (e.lignes || []).forEach(l => { const r = roleFiscalDe(l.compte, comptes); if (r in E) E[r] = round3(E[r] + (r === 'aPayer' ? -1 : 1) * (num(l.debit) - num(l.credit))); }));
    const prendre = (k, v) => { const r = retard[k] || 0, x = complement ? v : v * r > 0 ? Math.sign(r) * Math.min(Math.abs(v), Math.abs(r)) : 0; if (Math.abs(x) >= 0.0005) prise[k] = round3(x); return x; };
    const juste = [['tvaCollectee', 'collectee'], ['timbre', 'timbre'], ['retenuesOperees', 'rsOperee'], ['fodec', 'fodec']]
      .map(([k, r]) => { const v = round3(E[r] - (lu(k) || 0)); return Math.abs(round3(v - prendre(k, v))) < 0.0005; }).every(Boolean);
    // La TVA déductible se lit au net que l'écriture a fait payer ; un mois en crédit n'en dit que ce que l'imputation demande.
    const net = round3(E.aPayer - E.timbre - E.rsOperee - E.fodec), x = round3(E.collectee - lu('tvaDeductible') - lu('creditReporte') - net);
    if (juste) prendre('tvaDeductible', net > 0.0005 ? x : Math.max(0, x));
    return { prise, pieces: Object.keys(prise).length ? passees.slice(1).concat(passees.length > 1 ? [] : passees).map(e => txt(e.piece)).filter(Boolean) : [] };
  }
  // Les cases d'une déclaration avec `plus` en plus : le net, le crédit et le total se refont.
  function casesAvec(cases, plus) {
    const v = k => round3((montantDeCase(cases[k]) || 0) + (plus[k] || 0)), net = round3(v('tvaCollectee') - v('tvaDeductible') - v('creditReporte')), out = { ...cases };
    ['tvaCollectee', 'tvaDeductible', 'timbre', 'retenuesOperees', 'fodec'].forEach(k => { out[k] = { ...cases[k], montant: v(k) }; });
    return { ...out, netAPayer: { ...cases.netAPayer, montant: Math.max(0, net) }, creditAReporter: { ...cases.creditAReporter, montant: Math.max(0, -net) },
      aDecaisser: { ...cases.aDecaisser, montant: round3(Math.max(0, net) + v('timbre') + v('retenuesOperees') + v('fodec')) } };
  }
  // Mois par mois, du début de l'exercice à `p` : le crédit qui y arrive (`depose` : celui du dépôt d'avant, quand le mois
  // d'avant est déposé), et ce que les mois déjà déposés n'ont pas déclaré (`retard`, par case ; `deMois`, lesquels). `apres`
  // est ce qui reste à déclarer une fois `p` déposé. (1.390.399) L'année part de `livre.avant` (`etatEnFinDExercice`) : ce que
  // l'exercice d'avant, déposé jusqu'en décembre, n'a pas déclaré entre en janvier comme d'un mois à l'autre.
  function suiteDesMois(livre, p, lecture) {
    const { comptes, lit } = lecture, surDed = lit('deductible'), surCred = lit('credit'), parMois = new Map(), mois = new Map(), servis = new Set(), debut = txt(livre.exercice.du), A = livre.avant || {};
    const brouillons = new Map();
    (livre.ecritures || []).forEach(e => {
      const m = txt(e.date).slice(0, 7), carte = e.statut === 'brouillard' ? brouillons : parMois;
      if (e.date < debut || m > p) return;
      if (!carte.has(m)) carte.set(m, []);
      carte.get(m).push(e);
    });
    const horsMois = e => estEcritureDeclaration(e, comptes) || e.journal === 'AN' || estVirementDeTva(e, comptes) || lecture.reunie(e);
    let credit = A.parDepot ? A.credit : 0, depose = A.parDepot ? A.depose : null, parDepot = !!A.parDepot, retard = { ...(A.retard || {}) }, concernes = [...(A.deMois || [])], flou = !!A.flou, ensemble = !!A.ensemble, out = null;
    const bouger = (k, v) => { const r = round3((retard[k] || 0) + v); if (Math.abs(r) < 0.0005) delete retard[k]; else retard[k] = r; };
    // Une pièce entrée depuis le dépôt, ou un compte que la déclaration ne lisait pas encore : la ligne ne dit que ce qui est sûr.
    const saisi = pm => { if (pm < debut.slice(0, 7)) return A.saisi !== false;
      const le = Date.parse(txt((livre.declarations || []).find(x => x.periode === pm).deposee.le).slice(0, 10) + 'T00:00:00Z') - 3600000;
      return !Number.isFinite(le) || (parMois.get(pm) || []).some(e => !horsMois(e) && !(Number(e.valideeLe) < le)); };
    const etat = () => ({ retard: { ...retard }, deMois: flou ? [] : [...concernes], flou, ensemble, saisi: flou || concernes.some(saisi) });
    const propre = (pm, L) => declarationMensuelle({ ...livre, ecritures: L.filter(e => !horsMois(e)) }, pm, { lecture, propre: true }).cases;
    for (let pm = debut.slice(0, 7), n = 0; n < 24 && pm <= p; n++, pm = moisApres(pm)) {
      const L = parMois.get(pm) || [], D = depotDuMois(livre, pm);
      // Le crédit de l'à-nouveau est celui du dépôt de décembre : il ne se compte pas deux fois.
      const apport = L.reduce((t, e) => round3(t + (A.parDepot && e.journal === 'AN' ? 0 : creditApporte(e, comptes, lit))), 0), entree = round3(credit + apport);
      L.filter(e => e.journal === 'AN' || !horsMois(e)).forEach(e => (e.lignes || []).forEach(l => { if (surDed(l.compte)) servis.add(txt(l.compte)); }));
      L.forEach(e => (e.lignes || []).forEach(l => { if (surCred(l.compte)) servis.add(txt(l.compte)); }));
      if (pm === p) out = { credit: entree, depose: depose === null ? null : round3(depose + apport), parDepot, mois, apport, lu: null, ...etat() };
      if (pm === p && !D) break;
      const c = propre(pm, L), du = round3(Math.max(0, round3(c.tvaCollectee.montant - c.tvaDeductible.montant - Math.max(0, entree))) + c.timbre.montant + c.retenuesOperees.montant + c.fodec.montant
        + ['irpp', 'tfp', 'foprolos'].reduce((t, k) => t + (montantDeCase(c[k]) || 0), 0) + (c.tfp && c.tfp.montant == null && c.tfp.ensemble ? c.tfp.ensemble.montant : 0));
      // Payé zéro quand le livre doit : ses pièces n'ont pas été déclarées. Sinon le dépôt dit ce que le livre porte.
      const lu = !D ? null : D.lu || (D.neant || (D.total === 0 && du >= 0.0005) ? luNeant(depose === null ? entree : round3(depose + apport)) : null);
      if (pm === p) { out.lu = lu; out.deposeAilleurs = !lu; }
      if (lu) {
        // Ce que ce dépôt a repris des mois d'avant lui ; puis ce qui lui est arrivé, à lui, depuis.
        let ecart = round3(entree - lu('creditReporte')), repris = false;
        const sien = {};
        // (`avantNonLu` : ce qu'il a repris d'une année qu'on n'a pas lue n'est pas une correction.)
        CASES_EN_RETARD.forEach(k => { const v = lu(k + 'Retard'), r = retard[k] || 0; if (v) { bouger(k, !livre.avantNonLu ? -v : v * r > 0 ? -Math.sign(v) * Math.min(Math.abs(v), Math.abs(r)) : 0); repris = true; } });
        // Un dépôt d'avant cette règle comptait cette TVA dans son crédit reporté : elle est déclarée.
        if (ecart < 0 && retard.tvaDeductible > 0) { const v = Math.min(-ecart, retard.tvaDeductible); bouger('tvaDeductible', -v); ecart = round3(ecart + v); repris = true; }
        const vider = () => { if (!Object.keys(retard).length) { concernes = []; flou = false; ensemble = false; } };
        vider(); if (repris && concernes.length) flou = true;
        // La paie d'un mois déposé sans elle : ce que le livre en savait au moment du dépôt (rien, le plus souvent).
        const alors = apres => propre(pm, L.filter(e => (apres ? !(Number(e.valideeLe) > D.pris) : Number(e.valideeLe) && Number(e.valideeLe) <= D.pris)));
        CASES_EN_RETARD.forEach(k => {
          let a = lu(k), b = montantDeCase(c[k]);
          const taxe = k === 'tfp' && b === null && c.tfp.ensemble ? c.tfp.ensemble.montant : null;
          if (taxe !== null) { // la TFP et le FOPROLOS ensemble (le livre d'un client) : le dépôt ne les a pas séparés
            const x = a !== null ? null : alors(true).tfp;
            b = taxe; a = a !== null ? round3(a + (lu('foprolos') || 0) - (lu('foprolosRetard') || 0)) : lu.vide(k) ? (x && x.ensemble ? x.ensemble.montant : 0) : null;
          } else if (a === null && b !== null && lu.vide(k)) a = montantDeCase(alors(false)[k]) || 0;
          const v = a === null || b === null ? 0 : round3(b - a + (lu(k) === null ? 0 : lu(k + 'Retard') || 0));
          if (Math.abs(v) < 0.0005) return;
          bouger(k, v); sien[k] = { avant: a, maintenant: b, ensemble: taxe !== null }; if (taxe !== null) ensemble = true;
          if (!concernes.includes(pm)) concernes.push(pm);
        });
        const { prise, pieces } = priseParComplement(L.concat(brouillons.get(pm) || []), comptes, pm, D, lu, retard), avec = casesAvec(Object.fromEntries(['tvaCollectee', 'tvaDeductible', 'creditReporte', 'timbre', 'retenuesOperees', 'fodec', 'netAPayer', 'creditAReporter', 'aDecaisser'].map(k => [k, { montant: lu(k) }])), prise);
        Object.keys(prise).forEach(k => bouger(k, -prise[k])); if (pieces.length && !concernes.includes(pm)) concernes.push(pm); vider();
        depose = pieces.length ? avec.creditAReporter.montant : lu('creditAReporter'); credit = round3(depose + ecart); parDepot = true;
        mois.set(pm, { collectee: avec.tvaCollectee.montant, net: pieces.length ? avec.netAPayer.montant : lu('netAPayer'), servis: [...servis] });
        if (pm === p) { out.sien = sien; out.prise = prise; out.pieces = pieces; }
      } else {
        // Un mois déposé dont les chiffres ne se savent pas ne reprend rien : ce qui attend le traverse. Ouvert, il le prend.
        // Un crédit retiré après avoir servi (son rangement contre-passé) laisse un manque : le crédit suivant le comble,
        // comme sur les comptes, et le remettre ne le compte pas deux fois.
        const prend = D ? {} : retard, collectee = round3(c.tvaCollectee.montant + (prend.tvaCollectee || 0)), net = round3(collectee - c.tvaDeductible.montant - (prend.tvaDeductible || 0) - Math.max(0, entree));
        if (Object.keys(prend).length) mois.set(pm, { collectee, net: Math.max(0, net) });
        credit = round3(Math.min(0, entree) + Math.max(0, -net));
        depose = null;
        if (!D) { retard = {}; concernes = []; flou = false; ensemble = false; }
      }
      if (pm === p) { out.apres = { ...etat(), credit, depose, parDepot }; break; }
    }
    return out || { credit: 0, depose: null, parDepot: false, mois, retard: {}, deMois: [] };
  }
  // Ce qu'un exercice laisse à déclarer au suivant quand son dernier mois est déposé (`livre.avant` de l'année d'après) ; null
  // quand ce mois est encore ouvert : il prend tout.
  function etatEnFinDExercice(livre) {
    const fin = txt(((livre || {}).exercice || {}).au).slice(0, 7);
    return fin && depotDuMois(livre, fin) ? suiteDesMois(livre, fin, comptesDeLaDeclaration(livre)).apres || null : null;
  }
  // Le premier mois pas encore déposé après `p`, dans cet exercice ou dans le suivant s'il existe (`livre.suivant` : ses
  // déclarations). '' : il n'y en a plus, et aucune phrase n'en promet un.
  function premierMoisOuvert(livre, p) {
    const m = moisLibre(livre, p);
    return m.slice(0, 4) <= txt(livre.exercice.au).slice(0, 4) || (livre.suivant && Number(m.slice(0, 4)) === Number(livre.exercice.au.slice(0, 4)) + 1) ? m : '';
  }
  function moisLibre(livre, p) { // le même, que son exercice existe ou non
    const fin = txt(livre.exercice.au).slice(0, 7);
    let m = p;
    while (depotDuMois(m <= fin ? livre : livre.suivant, m)) m = moisApres(m);
    return m;
  }
  // Où se déclare ce qui est arrivé à un mois après son dépôt : `ou`, le premier mois pas encore déposé ; `dans`, le mois déposé
  // depuis qui l'a déjà repris, ou `par`, le complément qui l'a déclaré. `reste` : il est encore à déclarer ; sans mois ouvert,
  // `complement` nomme le mois qui le porte, le dernier déposé.
  function ouSeDeclare(livre, p, lecture, sien) {
    const fin = txt(livre.exercice.au).slice(0, 7), ouvert = premierMoisOuvert(livre, p), S = livre.suivant || {};
    const deposes = []; for (let m = moisApres(p); m && m !== ouvert && deposes.length < 24; m = moisApres(m)) { const D = depotDuMois(m <= fin ? livre : S, m); if (!D) break; if (D.repris) deposes.push(m); }
    const s = suiteDesMois(livre, ouvert && ouvert <= fin ? ouvert : fin, lecture), e = ouvert && ouvert <= fin ? s : s.apres || s, reste = { ...e.retard };
    // Ce que les dépôts de l'exercice suivant ont déjà repris de celui-ci.
    deposes.filter(m => m > fin).forEach(m => { const d = (S.declarations || []).find(x => x.periode === m); CASES_EN_RETARD.forEach(k => { const v = montantDeCase(d.cases[k + 'Retard']) || 0; if (v * (reste[k] || 0) > 0) { reste[k] = round3(reste[k] - v); if (Math.abs(reste[k]) < 0.0005 || reste[k] * v < 0) delete reste[k]; } }); });
    const encore = Object.keys(reste).some(k => !sien || k in sien) && (e.flou || e.deMois.includes(p));
    return { reste: encore, ou: encore ? ouvert : '', dans: encore ? '' : deposes[deposes.length - 1] || '', complement: encore && !ouvert ? fin : '', attend: encore && !ouvert ? moisLibre(livre, p) : '' };
  }
  // La même réponse en mots, pour tous les écrans qui la disent : aucun ne promet un mois ouvert quand il n'y en a plus.
  const enQuelMois = ad => (ad.ou ? `en ${fmtMois(ad.ou)}, le premier mois pas encore déposé, sur une ligne à part`
    : `en ${fmtMois(ad.attend)}, sur une ligne à part, une fois l'exercice ${ad.attend.slice(0, 4)} ouvert (tous les mois d'ici là sont déposés)`);
  const phraseOuSeDeclare = ad => `la différence se déclare ${enQuelMois(ad)}`;
  // Avant même qu'une pièce y arrive : où se déclarera ce qui s'ajoute à un mois déposé (« en mai 2029, le premier… »).
  const moisQuiDeclarera = (livre, p) => enQuelMois({ ou: premierMoisOuvert(livre, p), attend: moisLibre(livre, p) });
  // Et ce qui s'est déjà déclaré : par qui.
  const phraseDejaDeclaree = ad => ((ad.par || []).length ? `est portée par ${ad.par.length > 1 ? 'les compléments' : 'le complément'} ${ad.par.join(', ')}, écrit${ad.par.length > 1 ? 's' : ''} pour une déclaration rectificative (si aucune n'a été déposée, contre-passe-${ad.par.length > 1 ? 'les' : 'le'} : elle se déclarera dans un mois qui suit)`
    : ad.dans ? `a été déclarée en ${fmtMois(ad.dans)}` : 'est déjà comptée dans une déclaration déposée depuis');
  // « de janvier à mars », « de janvier et mars », « des mois déjà déposés » (quand un dépôt en a déjà repris une partie).
  function moisEnRetard(liste, p) {
    const autre = txt(p) && [...(liste || [])].some(m => m.slice(0, 4) !== txt(p).slice(0, 4)); // d'une année à l'autre, le mois dit son année
    const L = [...(liste || [])].sort(), nom = m => (autre ? fmtMois(m) : fmtMois(m).split(' ')[0]), rang = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
    if (!L.length) return 'des mois déjà déposés';
    if (L.length === 1) return deMois(nom(L[0]));
    const suivis = L.every((m, i) => !i || rang(m) === rang(L[i - 1]) + 1);
    return suivis && L.length > 2 ? `${deMois(nom(L[0]))} à ${nom(L[L.length - 1])}` : `${deMois(L.slice(0, -1).map(nom).join(', '))} et ${nom(L[L.length - 1])}`;
  }

  // La déclaration d'une période, DÉDUITE des écritures validées. Rien ne se saisit : un chiffre
  // saisi à côté d'un livre est un chiffre qui finira par le contredire. `propre` : les seules cases que les pièces du mois
  // remplissent (`suiteDesMois` les compare au dépôt).
  function declarationMensuelle(livre, periode, opts) {
    const o = opts || {};
    const p = txt(periode);
    if (!/^\d{4}-\d{2}$/.test(p)) return { ok: false, motif: 'La période d\'une déclaration mensuelle s\'écrit AAAA-MM.' };
    const du = p + '-01';
    const au = p + '-' + String(new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0');
    const lecture = o.lecture || comptesDeLaDeclaration(livre), { comptes, lit } = lecture, cColl = comptes.collectee, cDed = comptes.deductible, cCred = comptes.credit;
    // L'écriture de déclaration du mois — la nôtre ou celle que le client a déjà passée dans ses
    // propres livres — ne compte PAS dans ce qu'elle déclare : elle solde ce qu'on est en train de
    // lire. L'inclure ferait afficher zéro sur un mois plein.
    const horsDeclaration = e => estEcritureDeclaration(e, comptes);
    // 10.14.0 — un À-NOUVEAU n'est pas l'activité d'un mois. Il est daté du 1er janvier, donc il
    // tombait dans la déclaration de janvier : l'IRPP de décembre, reporté au crédit du 4321, y
    // comptait comme retenu en janvier (175,460 au lieu de 87,730 sur le garage de l'exemple), et
    // les retenues opérées et le timbre de décembre avec lui — payés deux fois. Chaque client tenu
    // sur deux exercices l'aurait eu, chaque mois de janvier : c'est l'exemple sur deux exercices qui
    // l'a montré. L'ouverture (reprise ou report, journal AN) sort des cases du mois ; le crédit de
    // TVA qu'elle porte va au crédit REPORTÉ, qui est ce qu'il est.
    const ouverture = e => e.journal === 'AN';
    // (1.390.399) Et l'écriture qui réunit deux comptes d'un même rôle : avec sa ligne de caisse, elle passait pour un paiement
    // de la TFP, et son crédit au 437100 pour la taxe de neuf mois née en octobre.
    const horsMois = e => horsDeclaration(e) || ouverture(e) || estVirementDeTva(e, comptes) || lecture.reunie(e);
    const mColl = mouvementCompte(livre, cColl, du, au, horsMois, lit('collectee'));
    const mDed = mouvementCompte(livre, cDed, du, au, horsMois, lit('deductible'));
    // (1.390.394, N49) Ce que les mois déjà déposés n'ont pas déclaré entre ici, dans le premier mois pas encore déposé ; une
    // fois celui-ci déposé, c'est ce que son dépôt en a repris.
    // (1.390.399) Déposé sans que ses chiffres se sachent (`deposeAilleurs`), il ne reprend rien non plus.
    const suite = o.propre ? { credit: 0, depose: null, parDepot: false, retard: {}, deMois: [], mois: new Map() } : suiteDesMois(livre, p, lecture), depot = suite.lu || null;
    const retard = depot ? Object.fromEntries(CASES_EN_RETARD.map(k => [k, depot(k + 'Retard')]).filter(x => x[1])) : suite.deposeAilleurs ? {} : suite.retard;
    const enPlus = k => retard[k] || 0;
    const collectee = round3(mColl.credit - mColl.debit + enPlus('tvaCollectee'));
    const deductible = round3(mDed.debit - mDed.credit + enPlus('tvaDeductible'));
    // Le crédit REPORTÉ, c'est ce que le 4366 portait encore la veille — jamais un chiffre saisi.
    // Une déclaration isolée qui l'ignore donne un net faux, et c'est le défaut que `vatChain`
    // corrigeait déjà côté entreprise en 3.1.0. Ce qu'il portait « la veille » du 1er janvier, c'est
    // son à-nouveau : il compte ici, même daté du jour même.
    const porte = garde => { // ce que portent ensemble la TVA déductible et le crédit à reporter
      const x = mouvementCompte(livre, cDed, livre.exercice.du, au, e => !garde(e), lit('deductible')), y = mouvementCompte(livre, cCred, livre.exercice.du, au, e => !garde(e), lit('credit'));
      return round3(x.debit - x.credit + y.debit - y.credit);
    };
    // (1.390.391) Un crédit repris au compte de la collectée (436700) et rangé au 4364 dans le mois, même par une OD, est du
    // crédit d'avant : hors de l'activité du mois, il n'entrait nulle part, et janvier faisait payer 161,968 DT.
    const apport = (livre.ecritures || []).reduce((t, e) => (e.statut === 'brouillard' || e.date < du || e.date > au ? t : round3(t + creditApporte(e, comptes, lit))), 0);
    // Une déclaration annulée et son miroir ne comptent ni l'un ni l'autre : annulée le 30 avril et refaite au 31 janvier,
    // celle de janvier se lisait deux fois jusqu'en avril.
    const annulee = e => horsDeclaration(e) && (e.statut === 'contrepassee' || (e.contrepasseDe && aJuger(e, comptes) !== e));
    const avant = round3(porte(e => e.date < du && !annulee(e)) + apport);
    // 1.350.0 — Lire le crédit sur le 4366 suppose que chaque mois précédent a passé son écriture de déclaration : c'est
    // elle qui retire du 4366 la TVA déductible déjà imputée. Sans elle, le compte garde toute la TVA déductible depuis
    // janvier, et la case annonçait un « crédit du mois précédent » que l'entreprise n'a jamais eu — un chiffre que le
    // comptable recopie sur le portail (2 505,389 DT sur la boulangerie de l'exemple, dont chaque mois était à payer).
    // Le signe qui ne trompe pas : la TVA collectée n'est pas soldée à l'ouverture du mois. Alors le report se refait
    // par l'enchaînement des déclarations (la règle de `vatChain`, 3.1.0), mois par mois, et la case le DIT.
    // (1.390.392) Un crédit repris à ce compte et pas encore rangé n'est pas un mois sans déclaration : il se dit à part.
    // (1.390.399) En janvier, l'à-nouveau est « la veille » : la TVA que décembre n'a pas déclarée y est.
    const soldeCollectee = garde => { const x = mouvementCompte(livre, cColl, livre.exercice.du, au, e => !((e.date < du || (livre.avant && ouverture(e))) && garde(e)), lit('collectee')); return round3(x.credit - x.debit); };
    const collAvant = round3(soldeCollectee(e => !annulee(e)) - Math.min(0, soldeCollectee(e => ouverture(e) || (estVirementDeTva(e, comptes) && !horsDeclaration(e)))));
    // (1.390.391) Ou un mois sans vente dont les avoirs des fournisseurs l'emportent : sa TVA à payer, pas encore écrite, se
    // retranchait du crédit du mois suivant. (1.390.394) La TVA collectée arrivée après un dépôt n'en est pas un : ce mois-ci
    // la déclare.
    const portee = o.propre ? { portes: new Map(), avoirsDus: false } : tvaPorteeAvant(livre, p, suite, lecture), collOuverte = Math.abs(round3(collAvant - (suite.retard.tvaCollectee || 0))) > 0.0005;
    const nonSolde = collOuverte || portee.avoirsDus;
    // (1.390.394, N49) Un mois d'avant déposé : le crédit reporté est celui de son dépôt. Et sur un mois déposé avant cette
    // règle, la TVA arrivée après un dépôt a été comptée dans ce crédit : elle y reste.
    const attendu = depot && suite.depose !== null ? suite.depose : suite.credit;
    const compte = depot ? Math.min(Math.max(0, round3(depot('creditReporte') - Math.max(0, attendu))), Math.max(0, suite.retard.tvaDeductible || 0)) : 0;
    const reporte = Math.max(0, suite.parDepot || nonSolde ? round3(Math.max(0, attendu) + compte) : avant);
    // (1.390.264, essai en production « Cabinet » n° 12) La note tenait en quatre lignes : une suffit à dire pourquoi la case n'est pas à zéro.
    const noteReport = nonSolde && suite.depose === null
      ? `Recalculé mois par mois : les mois d'avant n'ont pas leur écriture de déclaration${collOuverte ? ` (${cColl} non soldé au ${du.slice(8, 10)}/${du.slice(5, 7)}/${du.slice(0, 4)})` : ''}.`
      : !depot && suite.depose === reporte && !suite.apport && Object.keys(retard).length ? 'Celui de la déclaration déposée le mois d\'avant.' : '';
    const net = round3(collectee - deductible - reporte);
    const retenu = (role, sens) => retenuDuMois(livre, comptes[role], du, au, horsMois, lit(role), sens);
    const timbre = retenu('timbre'), rsOp = retenu('rsOperee'), rsSub = retenu('rsSubie', 'creance'), irpp = retenu('irpp');
    // (1.155.0) La FODEC collectée du mois : ce que son compte a reçu. Seul un fabricant en a ; à zéro, la case se tait.
    const fodec = retenu('fodec');
    [['timbre', timbre], ['retenuesOperees', rsOp], ['fodec', fodec]].forEach(([k, x]) => { x.v = round3(x.v + enPlus(k)); });

    // Le détail par TAUX ne s'invente pas : il demande un sous-compte de TVA collectée par taux.
    // Quand le plan n'en a qu'un, on le DIT au lieu de rendre un tableau à une ligne qui laisserait
    // croire que tout est à 19 %.
    const sousColl = Object.values(mColl.sous).filter(x => x.compte !== cColl);
    const parTaux = sousColl.length >= 2
      ? sousColl.map(x => ({ compte: x.compte, montant: round3(x.credit - x.debit) })).sort((a, b) => a.compte.localeCompare(b.compte))
      : null;

    const cases = {
      tvaCollectee: caseDe(collectee, mColl.ecritures),
      tvaDeductible: caseDe(deductible, mDed.ecritures),
      creditReporte: { ...caseDe(reporte, []), ...(noteReport ? { note: noteReport } : {}) },
      netAPayer: caseDe(Math.max(0, net), []),
      creditAReporter: caseDe(Math.max(0, -net), []),
      timbre: caseDe(timbre.v, timbre.e),
      // (1.390.108, revue du 30/11, FISC-2) La FODEC se verse avec la déclaration du mois : le récapitulatif du formulaire
      // la comptait dans son total pendant que « Total à décaisser » la laissait dehors — deux totaux pour un versement. Elle
      // entre dans le total et dans l'écriture du mois, comme le timbre. Sa ligne du formulaire et son taux : À VÉRIFIER.
      fodec: caseDe(fodec.v, fodec.e),
      retenuesOperees: caseDe(rsOp.v, rsOp.e),
      // Une somme qu'on RÉCUPÈRE, jamais qu'on paie : rangée après le total, sans ce mot, elle se
      // lisait comme une ligne oubliée du total (T-16).
      retenuesSubies: { ...caseDe(rsSub.v, rsSub.e), sens: 'creance' },
      // L'IRPP retenu sur les salaires est calculé et tracé, mais il N'ENTRE PAS dans le total : la
      // règle (le reverse-t-on avec la déclaration mensuelle de TVA, ou à part ?) n'est confirmée
      // par personne, et « la valeur par défaut d'une règle qu'on ne connaît pas est celle qui ne
      // fait rien » (9.1.1). Ce qui était faux, c'était de ne pas le DIRE : un total posé au bas
      // d'une colonne se lit comme la somme de la colonne (9.4.5). Le champ `horsTotal` porte la
      // raison, et l'écran l'affiche à côté de la ligne.
      irpp: { ...caseDe(irpp.v, irpp.e), horsTotal: 'Non compris dans le total à décaisser — ' + A_VERIFIER + ' : selon le régime, l\'IRPP retenu se reverse avec cette déclaration ou à part.' },
      // Le total NOMME ce qu'il additionne (`composantes`) : c'est ce qui permet à l'écran de
      // l'écrire dans le libellé, et à un test de refuser une composante ajoutée sans son nom.
      aDecaisser: { ...caseDe(round3(Math.max(0, net) + timbre.v + rsOp.v + fodec.v), []), composantes: ['netAPayer', 'timbre', 'retenuesOperees', 'fodec'] }
    };
    // TFP et FOPROLOS (10.12.0). « Aucun compte du plan ne la porte » était FAUX pour tout dossier
    // dont la paie est tenue : l'écriture de paie — celle du Cabinet comme celle de l'app entreprise —
    // les crédite ENSEMBLE au 4335. Quand le Cabinet tient la paie, les deux montants sont figés sur
    // chaque bulletin, au taux qui a servi : on les lit là. Quand seul le compte les porte (un livre
    // venu des paquets), on DIT ce qu'il porte et pourquoi on ne le sépare pas — sans inventer une
    // répartition. Trouvé en rendant l'année du garage de l'exemple complète.
    const bulletinsDuMoisDecl = (livre.bulletins || []).filter(b => `${b.annee}-${String(b.mois).padStart(2, '0')}` === p);
    const valideeDecl = id => (livre.ecritures || []).some(e => e.id === id && e.statut === 'validee');
    const bulletinsEcrits = bulletinsDuMoisDecl.filter(b => b.ecritureId && valideeDecl(b.ecritureId));
    // L'IRPP d'un mois dont les bulletins sont établis mais pas encore ÉCRITS : le 4321 ne le porte
    // pas encore, et la case disait « 0,000 — calculé ». Un zéro se recopie sur le portail (9.6.0) :
    // tant que la paie du mois n'est pas validée, la case attend, et dit pourquoi.
    if (bulletinsDuMoisDecl.length > bulletinsEcrits.length) {
      cases.irpp = { ...caseInconnue('La paie de ce mois n\'a pas encore d\'écriture validée : l\'IRPP retenu se lira sur ses bulletins dès qu\'elle le sera.'), horsTotal: cases.irpp.horsTotal, attente: 'paie' };
    }
    const cTfp = compteTfpFoprolos(livre);
    const nomTaxe = { tfp: 'la TFP', foprolos: 'le FOPROLOS' };
    Object.keys(CASES_A_VERIFIER).forEach(k => {
      const c = compteDuRole(livre, k);
      // Si le plan du dossier porte un compte pour cette taxe, on la calcule ; sinon on le dit.
      const declare = (livre.plan || []).some(x => x.role === k);
      if (declare) {
        const m = mouvementCompte(livre, c, du, au, horsMois);
        cases[k] = caseDe(round3(m.credit - m.debit), m.ecritures);
        return;
      }
      if (nomTaxe[k]) {
        if (bulletinsEcrits.length) {
          cases[k] = {
            ...caseDe(bulletinsEcrits.reduce((s, b) => s + (Number((b.calcul || {})[k]) || 0), 0), [...new Set(bulletinsEcrits.map(b => b.ecritureId))]),
            horsTotal: `Lu sur ${plFr(bulletinsEcrits.length, 'bulletin')} du mois, au taux figé sur chacun. Non compris dans le total à décaisser — ${A_VERIFIER} : le taux dépend du secteur, et le versement suit cette déclaration ou non selon le régime.`
          };
          return;
        }
        if (bulletinsDuMoisDecl.length) {
          // `attente` : ce n'est pas une règle inconnue, c'est une ÉTAPE — l'écran mène à la paie.
          cases[k] = { ...caseInconnue(`La paie de ce mois n'a pas encore d'écriture validée : ${nomTaxe[k]} se lira sur ses bulletins dès qu'elle le sera.`), attente: 'paie' };
          return;
        }
        const porte = retenuDuMois(livre, cTfp, du, au, horsMois, lecteurDuRole(livre, 'tfpFoprolos').lit);
        if (porte.v) {
          // (1.390.243, essai A) Leur SOMME, elle, se sait : le formulaire la compte dans son total (`ensemble`), sur une
          // ligne qui dit qu'elle porte les deux. Sans elle, le total de la déclaration perdait 139,500 DT par mois, et la
          // déclaration se disait « payée » quand la gérante lisait sur sa paie un montant plus grand.
          cases[k] = k === 'tfp' ? { ...caseInconnue(`Le compte ${cTfp} porte ${fmtMontant(porte.v, 'DT')} ce mois-ci, TFP et FOPROLOS ENSEMBLE : leur répartition ne s'invente pas, elle se lit sur les bulletins du client. ${A_VERIFIER}.`),
            ensemble: { montant: round3(porte.v), compte: cTfp } } : caseInconnue(k === 'tfp'
            ? `Le compte ${cTfp} porte ${fmtMontant(porte.v, 'DT')} ce mois-ci, TFP et FOPROLOS ENSEMBLE : leur répartition ne s'invente pas, elle se lit sur les bulletins du client. ${A_VERIFIER}.`
            : `Porté avec la TFP sur le compte ${cTfp} : voir la ligne au-dessus.`);
          return;
        }
      }
      // Une paie tenue, rien encore sur CE mois (1.82.0) : ce n'est pas une règle inconnue, c'est une ÉTAPE.
      if (nomTaxe[k] && (livre.bulletins || []).length) {
        cases[k] = { ...caseInconnue(`Pas encore de paie sur ce mois : ${nomTaxe[k]} se lira sur ses bulletins dès qu'elle sera faite.`), attente: 'paie' };
        return;
      }
      cases[k] = caseInconnue(CASES_A_VERIFIER[k]);
    });
    if (o.propre) return { ok: true, cases };
    // (1.390.394, N49) La part des mois déjà déposés se garde avec la case (« …Retard ») : le formulaire la nomme, et le dépôt
    // dit ce qu'il a repris. (1.390.399) Une case qui ne se sait pas encore (la paie au brouillard) le reprend à côté d'elle :
    // d'un mois sans paie à l'autre, la TFP en retard ne se déclarait jamais.
    CASES_EN_RETARD.filter(enPlus).forEach(k => {
      if (['irpp', 'tfp', 'foprolos'].includes(k) && cases[k].montant != null) cases[k] = { ...cases[k], montant: round3(cases[k].montant + enPlus(k)) };
      cases[k + 'Retard'] = caseDe(enPlus(k), []);
    });
    // Un mois déposé montre ce qui a été DÉPOSÉ ; ce que le livre donnerait aujourd'hui (`calcul`) ne sert qu'à dire l'écart.
    const calcul = { ...cases };
    if (depot) Object.keys(cases).forEach(k => {
      const v = depot(k);
      if (v !== null) cases[k] = { ...cases[k], montant: round3(v) };
      else if (depot.vide(k) && cases[k].montant != null) cases[k] = { ...cases[k], ...caseInconnue('Elle n\'était pas connue au dépôt.') };
    });
    // La TFP et le FOPROLOS ensemble : la somme que le livre portait au dépôt, pas celle d'aujourd'hui.
    const sien = suite.sien || {}, taxes = depot && sien.tfp && sien.tfp.ensemble && cases.tfp.montant == null ? sien.tfp : null;
    if (taxes) cases.tfp = taxes.avant ? { ...cases.tfp, ensemble: { ...cases.tfp.ensemble, montant: taxes.avant } } : caseInconnue('Elle n\'était pas connue au dépôt.');
    if (taxes && !taxes.avant) cases.foprolos = caseInconnue('Il n\'était pas connu au dépôt.');

    // L'écriture de déclaration DÉJÀ passée sur ce mois, quelle que soit sa pièce : c'est elle qui
    // éteint le bouton « Écrire l'écriture du mois ». La repasser compterait la TVA deux fois.
    // 10.12.0 — un BROUILLARD compte : exclu, il laissait le bouton allumé après l'écriture, et un
    // second clic en fabriquait une seconde. Une écriture CONTRE-PASSÉE et son miroir, non : on
    // contre-passe précisément pour refaire, et le bouton restait éteint pour toujours.
    const { passees: duMois, reclassements } = ecrituresDeLaDeclaration(livre, comptes, du, au);
    const existante = duMois[0] || null;
    // Celle qui attend au BROUILLARD — l'écriture du mois ou son complément : c'est elle que le
    // contrôle nomme quand le 4367 n'est pas soldé, et le bouton dit « à valider ».
    const auBrouillard = duMois.concat(reclassements).find(e => e.statut === 'brouillard') || null;
    // (1.390.88, CALCC-8) Ce que CHAQUE compte de TVA collectée a reçu ce mois-ci (le compte du rôle et ses sous-comptes
    // par taux) : l'écriture du mois solde chacun, sinon les 4367x restent créditeurs et le 4367 débiteur — rangés de
    // part et d'autre du bilan, une créance qui n'existe pas.
    // (1.390.394, N49) Avec ce que les mois déjà déposés ont laissé sur chaque compte : l'écriture du premier mois ouvert le solde.
    // Un mois déposé, lui, ne solde que ce qu'il a déposé.
    // `montants` : les cases dont l'écriture se fait (celles du dépôt, ou celles de son complément).
    const parCompteDu = (role, k, duMoisSeul, montants) => {
      const somme = L => round3(L.reduce((t, x) => t + x.montant, 0)), propres = Object.entries(duMoisSeul).map(([compte, montant]) => ({ compte, montant: round3(montant) })).filter(x => Math.abs(x.montant) >= 0.0005);
      const total = (montants || cases)[k].montant || 0, ecart = round3(total - somme(propres));
      if (Math.abs(ecart) < 0.0005) return propres.sort((a, b) => a.compte.localeCompare(b.compte));
      const lus = (E, s, L0) => { const reste = Object.fromEntries((L0 || []).map(x => [x.compte, x.montant]));
        E.forEach(e => (e.lignes || []).forEach(l => { const c = txt(l.compte); if (lit(role)(c)) reste[c] = round3((reste[c] || 0) + s * (num(l.credit) - num(l.debit))); }));
        return Object.entries(reste).map(([compte, montant]) => ({ compte, montant })).filter(x => x.montant); };
      const auLivre = e => e.statut !== 'brouillard' || horsDeclaration(e);
      // Déposé et écrit : les comptes de son écriture ; son complément solde aussi ce que les comptes portent encore. Pas encore
      // déposé : ce que les comptes portent la veille (en janvier, l'à-nouveau d'une année déposée).
      const L = depot ? lus(duMois, -1)
        : lus((livre.ecritures || []).filter(e => (e.date < du ? !ouverture(e) || livre.avant : livre.avant && ouverture(e) && e.date <= au) && auLivre(e) && (horsDeclaration(e) || !estVirementDeTva(e, comptes))), 1);
      const autres = depot && [L, montants ? lus((livre.ecritures || []).filter(e => e.date <= au && auLivre(e)), 1, L) : []].find(x => Math.abs(round3(somme(x) - total)) < 0.0005);
      if (autres) return autres.sort((a, b) => a.compte.localeCompare(b.compte));
      const ajout = !depot && Math.abs(round3(somme(L) - ecart)) < 0.0005 ? L
        : [{ compte: (propres.slice().sort((a, b) => Math.abs(b.montant) - Math.abs(a.montant))[0] || { compte: compteAEcrire(livre, { collectee: 'tvaCollectee' }[role] || role) }).compte, montant: ecart }];
      const tous = new Map(propres.map(x => [x.compte, x.montant]));
      ajout.forEach(x => tous.set(x.compte, round3((tous.get(x.compte) || 0) + x.montant)));
      return [...tous].map(([compte, montant]) => ({ compte, montant })).filter(x => Math.abs(x.montant) >= 0.0005).sort((a, b) => a.compte.localeCompare(b.compte));
    };
    const soldeColl = Object.fromEntries(Object.values(mColl.sous).map(x => [x.compte, x.credit - x.debit])), collecteeParCompte = parCompteDu('collectee', 'tvaCollectee', soldeColl);
    // (1.390.385, N33) Et chaque compte qui PORTE de la TVA déductible, du crédit reporté, du timbre, des retenues ou de la
    // FODEC : l'écriture créditait le 4366 d'un dossier dont les achats sont au 436600, et le bilan gonflait des deux côtés.
    const enListe = sous => Object.entries(sous).map(([compte, montant]) => ({ compte, montant: round3(montant) }))
      .filter(x => Math.abs(x.montant) >= 0.0005).sort((a, b) => a.compte.localeCompare(b.compte));
    const soldesDe = (prefixe, role) => Object.fromEntries(Object.values(mouvementCompte(livre, prefixe, du, au, e => horsDeclaration(e) || ouverture(e), lit(role)).sous)
      .map(x => [x.compte, x.debit - x.credit]));
    const portesAvant = Object.fromEntries(portee.portes);
    const creditDuMois = soldesDe(cCred, 'credit');
    Object.keys(creditDuMois).forEach(c => { portesAvant[c] = round3((portesAvant[c] || 0) + creditDuMois[c]); });
    // La TVA déductible d'abord, le crédit à reporter (4364) en dernier : c'est ce qui y reste qui se reporte.
    const reportes = enListe(portesAvant);
    const portent = {
      deductible: enListe(soldesDe(cDed, 'deductible')),
      reporte: [...reportes.filter(x => !lit('credit')(x.compte)), ...reportes.filter(x => lit('credit')(x.compte))],
      timbre: parCompteDu('timbre', 'timbre', timbre.sous), rsOperee: parCompteDu('rsOperee', 'retenuesOperees', rsOp.sous), fodec: parCompteDu('fodec', 'fodec', fodec.sous)
    };
    // (CALCC-5) Les sous-comptes de TVA collectée que le PLAN tient (pas seulement ceux du mois).
    const sousDuPlan = (livre.plan || []).filter(x => txt(x.compte) !== cColl && txt(x.compte).startsWith(cColl) && cColl).length;
    const out = { ok: true, type: 'mensuelle', periode: p, du, au, cases, calcul, retard: { cases: retard, deMois: suite.deMois, saisi: suite.saisi !== false, ensemble: !!suite.ensemble },
      parTaux: parTaux && (depot || enPlus('tvaCollectee')) ? collecteeParCompte.filter(x => x.compte !== cColl) : parTaux, collecteeParCompte, portent, sousDuPlan, comptes, ecritureExistante: existante ? existante.id : '', ecritureAuBrouillard: auBrouillard ? auBrouillard.id : '' };
    out.comptesNonLus = comptesNonLus(livre, du, au, comptes);
    out.enAttente = (depot || suite.deposeAilleurs) && suite.apres ? suite.apres.retard : {}; // ce qui reste à déclarer une fois ce mois déposé
    // Ce qui est arrivé à un mois déposé : où cela se déclare, ou s'est déjà déclaré.
    out.apresDepot = depot && Object.keys(sien).length ? { ...ouSeDeclare(livre, p, lecture, sien), par: suite.pieces || [] } : null;
    // (1.390.399) Un complément ne défait jamais ce qu'une rectificative a déclaré ; et quand l'exercice est déposé en entier,
    // sans exercice suivant, celui de son dernier mois porte tout ce qui est arrivé depuis.
    out.toutDepose = !!depot && au === livre.exercice.au && Object.keys(out.enAttente).length > 0 && !premierMoisOuvert(livre, p);
    if (depot && duMois.length && (out.toutDepose || Object.keys(suite.prise || {}).length)) {
      const plus = Object.fromEntries(CASES_EN_RETARD.map(k => [k, round3(((suite.prise || {})[k] || 0) + (out.toutDepose ? out.enAttente[k] || 0 : 0))])), avec = casesAvec(cases, plus);
      Object.defineProperty(out, 'aCompleter', { value: { ...out, cases: avec, collecteeParCompte: parCompteDu('collectee', 'tvaCollectee', soldeColl, avec),
        portent: { ...portent, timbre: parCompteDu('timbre', 'timbre', timbre.sous, avec), rsOperee: parCompteDu('rsOperee', 'retenuesOperees', rsOp.sous, avec), fodec: parCompteDu('fodec', 'fodec', fodec.sous, avec) } } });
    }
    out.servis = (suite.mois.get(p) || {}).servis || null;
    out.repris = creditsRepris(livre, out);
    Object.defineProperty(out, 'decouverts', { value: portee.decouverts });
    out.lus = Object.fromEntries(Object.entries(ROLE_CASE).map(([k, [role]]) => [k, compteDuRole(livre, role)]));
    // 10.14.0 — ce qui MANQUE à l'écriture passée (une pièce saisie après elle), et ce qui sépare les
    // chiffres préparés de ceux du livre. Les deux se lisent ici, pas dans l'écran : c'est la même
    // réponse pour le bouton, pour le contrôle et pour le pont qui écrira.
    const complement = ecritureComplementDeclaration(livre, out);
    out.complement = complement ? complement.lignes : [];
    const reclasser = !!complement && estReclassementDeDeclaration(complement, comptes);
    // Les comptes que l'écriture du mois touche vraiment (l'écran les nomme) : ceux du dossier, pas ceux du plan type.
    const ecriture = ecritureDeclaration(livre, out);
    out.ecrits = Object.fromEntries([['collectee', 'tvaCollectee'], ['deductible', 'tvaDeductible'], ['aPayer', 'tvaAPayer']].map(([r, role]) => {
      const L = [...new Set(ecriture.lignes.map(l => l.compte).filter(c => roleFiscalDe(c, comptes) === r))];
      return [r, L.length ? L : [compteAEcrire(livre, role)]];
    }));
    const posee = (livre.declarations || []).find(x => x.periode === p) || null;
    out.ecart = ecartDeclaration(posee, out);
    if (sien.tfp && sien.tfp.ensemble) out.ecart.push({ cle: 'tfpFoprolos', libelle: 'TFP et FOPROLOS ensemble', avant: sien.tfp.avant, maintenant: sien.tfp.maintenant });
    out.controles = controlesDeclaration(livre, p, { ...cases, au, comptes, repris: out.repris, enAttente: out.enAttente, toutDepose: out.toutDepose, apresDepot: out.apresDepot, existante, passees: duMois, auBrouillard, complement: out.complement, reclasser, posee, ecart: out.ecart }, o);
    // 10.14.1 — un mois sans TVA n'a pas d'écriture à passer : le bouton vert « Écrire l'écriture du
    // mois » l'apprenait par un refus rouge APRÈS le clic. La réponse vit ici, construite par la MÊME
    // fonction que celle qui écrira (`ecritureDeclaration`) : le bouton s'éteint en le disant, et le
    // pont refuse par la même phrase.
    out.rienAEcrire = !existante && !ecriture.lignes.length;
    return out;
  }

  // 10.14.1 (D1bis) — la déclaration du mois DANS L'ORDRE DU FORMULAIRE officiel (déclaration
  // mensuelle des impôts, imprimé 2026) : ses rubriques, ses numéros de ligne, et son récapitulatif
  // « ce qui se paie ». Les cases du moteur restent ce qu'elles sont (l'écriture du mois, le
  // pointage et la parité les lisent) ; ceci les RANGE là où le comptable les recopie, pour qu'une
  // case copiée tombe sur une case du formulaire. Ce qui ne se sait pas vaut `null` avec sa raison
  // (règle 9.1.1) — rien ne se répartit au hasard : les retenues opérées ne connaissent pas leur
  // ligne (4 à 31, selon le taux), et restent un total qu'on répartit sur le portail.
  // Le formulaire tranche une question que le moteur laissait « À VÉRIFIER » depuis la 9.8.8 : la
  // retenue sur les salaires (ligne 1), la contribution sociale solidaire (ligne 3), la TFP et le
  // FOPROLOS figurent sur CETTE déclaration et dans son récapitulatif. Ils entrent donc dans le total
  // de ce qui se paie ; le montant que l'écriture du mois porte au compte « à décaisser » ne change
  // pas — ces taxes se versent depuis leurs propres comptes (4321, 4335).
  const RUBRIQUES_FORMULAIRE = [
    { id: 'rs', titre: 'Retenue à la source', ar: 'الخصم من المورد' },
    { id: 'tfp', titre: 'Taxe de formation professionnelle', ar: 'الأداء على التكوين المهني' },
    { id: 'foprolos', titre: 'FOPROLOS', ar: 'المساهمة في صندوق النهوض بالمسكن لفائدة الأجراء' },
    { id: 'tva', titre: 'TVA', ar: 'الأداء على القيمة المضافة' },
    { id: 'timbre', titre: 'Droit de timbre', ar: 'معلوم الطابع الجبائي' },
    { id: 'tcl', titre: 'Taxes des collectivités locales', ar: 'المعاليم الراجعة للجماعات المحلية' }
  ];
  const MOTIF_TCL = 'La taxe sur les établissements (TCL) : 0,2 % du chiffre d\'affaires local brut, 0,1 % à l\'export — ou 25 % de l\'impôt sur le revenu ou sur les sociétés, selon la catégorie de l\'entreprise (formulaire 2026). La catégorie se choisit : rien ne la dit dans ce livre. ' + A_VERIFIER + '.';
  // La paie la plus proche dans les trois mois d'avant la période (« 2027-01 ») : sa période et son nombre de bulletins.
  function paieDesMoisDAvant(livre, p) {
    const [a, m] = String(p).split('-').map(Number);
    if (!a || !m) return null;
    for (let k = 1; k <= 3; k++) {
      const d = new Date(Date.UTC(a, m - 1 - k, 1));
      const per = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const n = (livre.bulletins || []).filter(b => `${b.annee}-${String(b.mois).padStart(2, '0')}` === per).length;
      if (n) return { periode: per, n };
    }
    return null;
  }
  // (1.390.286, essai B n° 105) Les jours de caisse d'un mois : les dates distinctes où une écriture met des ventes à la
  // caisse (54 au débit, 70… au crédit), au brouillard ou validée. Un café qui envoie 10 Z sur 31 jours se déclarait exact
  // sur ce qu'il avait envoyé, et rien ne le disait.
  function joursDeCaisse(livre, per) {
    const jours = new Set();
    (livre.ecritures || []).forEach(e => {
      if (!e || String(e.date).slice(0, 7) !== per || e.statut === 'extournee' || e.contrepassee) return;
      const ls = e.lignes || [];
      if (ls.some(l => /^54/.test(String(l.compte)) && Number(l.debit) > 0) && ls.some(l => /^70/.test(String(l.compte)) && Number(l.credit) > 0)) jours.add(String(e.date).slice(0, 10));
    });
    return jours.size;
  }
  function alerteJoursDeCaisse(livre, p) {
    const n = joursDeCaisse(livre, p);
    const [a, m] = String(p).split('-').map(Number);
    if (!a || !m) return '';
    let avant = 0, moisAvant = '';
    for (let k = 1; k <= 3; k++) {
      const d = new Date(Date.UTC(a, m - 1 - k, 1));
      const per = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const x = joursDeCaisse(livre, per);
      if (x > avant) { avant = x; moisAvant = per; }
    }
    // Un commerce qui envoie un Z par semaine (4 par mois) ne se compare pas : il faut une habitude d'au moins 8 jours.
    if (avant < 8 || n >= avant * 0.6) return '';
    return `${n ? `Seulement ${plFr(n, 'jour')} de caisse` : 'Aucun jour de caisse'} en ${fmtMois(p)}, contre ${avant} en ${fmtMois(moisAvant)} : les tickets Z qui manquent ne sont pas dans cette TVA.`;
  }
  function formulaireMensuel(livre, decl) {
    if (!decl || !decl.ok || !decl.cases) return null;
    const c = decl.cases;
    const p = decl.periode;
    const m = k => (c[k] && c[k].montant != null ? c[k].montant : null);
    // (1.390.394, N49) Ce que les mois déjà déposés n'ont pas déclaré, sur sa ligne à lui : comprise dans la case quand le
    // portail n'en a qu'une (« Dont… »), à côté d'elle quand la rubrique s'additionne.
    const plus = k => m(k + 'Retard') || 0, quels = moisEnRetard((decl.retard || {}).deMois, p);
    const NOMS_RETARD = { tvaCollectee: ['Dont la TVA', 'e'], tvaDeductible: ['Dont la TVA', 'e'], timbre: ['Dont le timbre', ''], fodec: ['Dont la FODEC', 'e'],
      retenuesOperees: ['Retenues', 'es'], irpp: ['Retenues sur les salaires', 'es'], tfp: (decl.retard || {}).ensemble ? ['TFP et FOPROLOS', 's'] : ['TFP', 'e'], foprolos: ['FOPROLOS', ''] };
    const enRetard = k => (plus(k) ? [ligne({ cle: k + 'Retard', libelle: `${NOMS_RETARD[k][0]} ${quels}, ${plus(k) < 0 ? 'corrigé' : decl.retard && decl.retard.saisi === false ? 'compté' : 'saisi'}${NOMS_RETARD[k][1]} après le dépôt`, montant: plus(k),
      note: `Un mois déposé ne se réécrit pas : ce qui s'y ajoute se déclare dans le premier mois pas encore déposé. Le délai et la case : ${A_VERIFIER}.` })] : []);
    // Les bulletins du mois ÉCRITS : c'est eux qui séparent l'IRPP de la contribution sociale (le
    // 4321 les porte ensemble) et qui donnent la BASE de la TFP et du FOPROLOS — celle que le calcul
    // a réellement prise, pas une base refaite à côté.
    const validee = id => (livre.ecritures || []).some(e => e.id === id && e.statut === 'validee');
    const bulletins = (livre.bulletins || []).filter(b => `${b.annee}-${String(b.mois).padStart(2, '0')}` === p && b.ecritureId && validee(b.ecritureId));
    const somme = champ => round3(bulletins.reduce((s, b) => s + (Number((b.calcul || {})[champ]) || 0), 0));
    const tauxDe = champ => {
      const t = [...new Set(bulletins.map(b => Number(((b.calcul || {}).rates || {})[champ]) || 0))];
      return t.length === 1 && t[0] ? t[0] : null;
    };
    const ligne = (o) => ({ ref: '', base: null, taux: null, montant: null, source: '', note: '', motif: '', attente: '', ...o });

    // 1. La retenue à la source.
    const rs = [];
    const irpp = c.irpp && c.irpp.montant != null ? { ...c.irpp, montant: round3(c.irpp.montant - plus('irpp')) } : c.irpp || {};
    if (irpp.montant == null) {
      rs.push(ligne({ cle: 'rs1', ref: 'Lignes 1 et 3', libelle: 'Salaires : IRPP et contribution sociale solidaire', motif: irpp.motif || '', attente: irpp.attente || '' }));
    } else if (bulletins.length && Math.abs(round3(somme('irpp') + somme('css')) - irpp.montant) < 0.0005) {
      // Les deux montants des bulletins refont exactement le 4321 : la répartition est sûre.
      rs.push(ligne({ cle: 'rs1', ref: 'Ligne 1', libelle: 'Salaires et traitements (IRPP retenu)', montant: somme('irpp'), source: 'irpp' }));
      rs.push(ligne({ cle: 'rs3', ref: 'Ligne 3', libelle: 'Contribution sociale solidaire sur les salaires', montant: somme('css'), source: 'irpp' }));
    } else if (irpp.montant) {
      rs.push(ligne({ cle: 'rs1', ref: 'Lignes 1 et 3', libelle: 'Salaires : IRPP et contribution sociale solidaire, ensemble', montant: irpp.montant, source: 'irpp',
        note: `Le compte ${compteDuRole(livre, 'irpp')} les porte ensemble : leur répartition entre la ligne 1 et la ligne 3 se lit sur les bulletins du client.` }));
    }
    const autres = round3((m('retenuesOperees') || 0) - plus('retenuesOperees'));
    if (autres) {
      rs.push(ligne({ cle: 'rsAutres', ref: 'Lignes 4 à 31', libelle: 'Autres retenues opérées (honoraires, loyers, achats de 1 000 DT et plus…)', montant: autres, source: 'retenuesOperees',
        note: 'Ce livre ne dit pas le taux de chaque retenue : le total se répartit sur le portail, ligne par ligne, selon la nature du paiement.' }));
    }
    // Rien de retenu ce mois (aucun salaire, aucune retenue opérée) : la rubrique le DIT, avec son
    // zéro connu. Un titre sans une ligne dessous se lisait comme une case perdue (26/09).
    // Son zéro se colle dans la case de la RUBRIQUE : la phrase n'est pas une case du portail, et
    // « colle-le dans la case « Aucune retenue ce mois… » » envoyait chercher ce qui n'existe pas.
    // (1.390.286, essai A n° 7) Un mois SANS paie dans un dossier qui en a une : « ni salaire » se déposait à zéro sans
    // rien dire, et la paie faite ensuite rendait la déclaration fausse. La ligne nomme le mois d'avant et ses bulletins.
    const avant = !rs.length ? paieDesMoisDAvant(livre, p) : null;
    if (!rs.length && avant) {
      rs.push(ligne({ cle: 'rs0', libelle: `Aucune paie ce mois : ${fmtMois(avant.periode)} en avait ${plFr(avant.n, 'bulletin')}`, montant: 0, caseCopie: 'Retenue à la source',
        note: 'Des salaires versés ce mois ? Fais la paie avant de déposer : déposée à zéro, la déclaration serait à refaire. Personne n\'a été payé ce mois ? Elle se dépose à zéro.' }));
    // (1.390.385, N37) Des pièces du mois attendent au brouillard : « ni salaire, ni honoraires… » ne se sait pas encore.
    } else if (!rs.length && (livre.ecritures || []).some(e => e.statut === 'brouillard' && e.date >= decl.du && e.date <= decl.au)) {
      rs.push(ligne({ cle: 'rs0', libelle: 'Aucune retenue dans les pièces validées de ce mois', montant: 0, caseCopie: 'Retenue à la source' }));
    } else if (!rs.length) rs.push(ligne({ cle: 'rs0', libelle: 'Aucune retenue ce mois : ni salaire, ni honoraires, loyers ou achats retenus', montant: 0, caseCopie: 'Retenue à la source' }));
    rs.push(...enRetard('irpp'), ...enRetard('retenuesOperees'));
    // 2 et 3. La TFP et le FOPROLOS, avec leur base quand les bulletins la donnent.
    // (1.390.243) Le 4335 porte la TFP et le FOPROLOS ENSEMBLE, sans bulletin pour les séparer : une ligne pour les deux,
    // dans le total ; le FOPROLOS renvoie à elle au lieu de dire « à vérifier » une seconde fois.
    const ens = c.tfp && c.tfp.montant == null && (!c.foprolos || c.foprolos.montant == null) && c.tfp.ensemble ? c.tfp.ensemble : null;
    const taxe = (k, champTaux) => {
      const x = c[k] || {};
      if (ens && k === 'tfp') return [ligne({ cle: k, libelle: `TFP et FOPROLOS ensemble (compte ${ens.compte})`, montant: ens.montant,
        note: `Le compte ${ens.compte} les porte ensemble : leur répartition entre la TFP et le FOPROLOS se lit sur les bulletins du client. ${A_VERIFIER}.` }), ...enRetard(k)];
      if (ens && k === 'foprolos') return [ligne({ cle: k, libelle: 'Compris avec la TFP, ligne au-dessus', motif: `Le compte ${ens.compte} porte les deux ensemble.` }), ...enRetard(k)];
      if (x.montant == null) return [ligne({ cle: k, libelle: 'Base : la masse salariale du mois', motif: x.motif || '', attente: x.attente || '' }), ...enRetard(k)];
      return [ligne({ cle: k, libelle: 'Base : la masse salariale du mois', base: bulletins.length ? somme('cnssBase') : null, taux: tauxDe(champTaux), montant: round3(x.montant - plus(k)), source: k }), ...enRetard(k)];
    };
    // 4. La TVA, dans l'ordre du formulaire : ce qui est dû (I), ce qui se déduit (II), le report.
    const tva = [
      ligne({ cle: 'tvaI', ref: 'I', libelle: 'TVA due sur le chiffre d\'affaires', montant: m('tvaCollectee'), source: 'tvaCollectee',
        note: decl.parTaux ? '' : noteTauxUnique(decl) }), ...enRetard('tvaCollectee'),
      ligne({ cle: 'tvaII', ref: 'II', libelle: 'TVA déductible sur les achats', montant: m('tvaDeductible'), source: 'tvaDeductible',
        note: 'Répartie sur le portail entre immeubles, équipements et autres achats, locaux ou importés : ce livre ne porte pas cette catégorie.' }), ...enRetard('tvaDeductible'),
      ligne({ cle: 'tvaReport', libelle: 'Crédit du mois précédent', montant: m('creditReporte'), source: 'creditReporte', note: (c.creditReporte || {}).note || '' }),
      m('creditAReporter') > 0
        ? ligne({ cle: 'tvaSolde', libelle: 'Solde : crédit à reporter', montant: m('creditAReporter'), source: 'creditAReporter' })
        : ligne({ cle: 'tvaSolde', libelle: 'Solde : TVA à payer', montant: m('netAPayer'), source: 'netAPayer' })
    ];
    const rubriques = RUBRIQUES_FORMULAIRE.map(r => ({ ...r, lignes: [] }));
    const R = id => rubriques.find(r => r.id === id);
    R('rs').lignes = rs;
    R('tfp').lignes = taxe('tfp', 'tfpRate');
    R('foprolos').lignes = taxe('foprolos', 'foprolosRate');
    R('tva').lignes = tva;
    R('timbre').lignes = [ligne({ cle: 'timbre', libelle: 'Droit de timbre sur les factures', montant: m('timbre'), source: 'timbre' }), ...enRetard('timbre')];
    R('tcl').lignes = [ligne({ cle: 'tcl', libelle: 'Taxe sur les établissements (TCL)', motif: MOTIF_TCL })];
    // (1.155.0) La FODEC, pour un fabricant seulement : la rubrique n'existe que quand le mois en a collecté.
    const avecFodec = m('fodec') > 0 || !!plus('fodec');
    if (avecFodec) {
      rubriques.splice(rubriques.findIndex(r => r.id === 'timbre'), 0, { id: 'fodec', titre: 'FODEC', ar: '', lignes: [
        ligne({ cle: 'fodec', libelle: 'FODEC sur les ventes de produits fabriqués', montant: m('fodec'), source: 'fodec',
          note: 'La ligne du formulaire et le taux sont ' + A_VERIFIER + '.' }), ...enRetard('fodec')] });
    }

    // Le récapitulatif : une ligne par taxe, comme la dernière page du formulaire. Ce qui ne se
    // sait pas n'entre pas dans le total, et le total le DIT (un total se lit comme la somme de
    // la colonne, 9.4.5).
    const rsConnu = rs.every(l => l.montant != null);
    const recap = [
      { cle: 'rs', libelle: 'Retenue à la source', montant: rsConnu ? round3(rs.reduce((s, l) => s + (l.montant || 0), 0)) : null },
      ...(ens ? [{ cle: 'tfp', libelle: 'TFP et FOPROLOS, ensemble', montant: ens.montant }]
        : [{ cle: 'tfp', libelle: 'Taxe de formation professionnelle', montant: m('tfp') }, { cle: 'foprolos', libelle: 'FOPROLOS', montant: m('foprolos') }]),
      // (1.390.399) Le mois ne se sait pas encore, ou se sait ensemble : la part en retard, elle, se sait, et entre dans le total.
      ...['tfp', 'foprolos'].filter(k => plus(k) && m(k) == null).map(k => ({ cle: k + 'Retard', libelle: `${NOMS_RETARD[k][0]} ${quels}`, montant: plus(k) })),
      { cle: 'tva', libelle: 'TVA', montant: m('netAPayer') },
      ...(avecFodec ? [{ cle: 'fodec', libelle: 'FODEC', montant: m('fodec') }] : []),
      { cle: 'timbre', libelle: 'Droit de timbre', montant: m('timbre') },
      { cle: 'tcl', libelle: 'Taxes des collectivités locales', montant: null }
    ];
    const connues = recap.filter(x => x.montant != null);
    const manquent = recap.filter(x => x.montant == null).map(x => x.libelle);
    const total = round3(connues.reduce((s, x) => s + x.montant, 0));
    // Ce que ce formulaire ne porte pas, et que l'écran montre à part : la retenue SUBIE (une
    // créance, imputée sur l'impôt de l'année) et les acomptes provisionnels (une autre déclaration).
    const horsFormulaire = [
      ligne({ cle: 'retenuesSubies', libelle: 'Retenues subies — à récupérer sur l\'impôt de l\'année, pas à payer', montant: m('retenuesSubies'), source: 'retenuesSubies' }),
      ligne({ cle: 'acomptes', libelle: 'Acomptes provisionnels — une déclaration à part', motif: (c.acomptes || {}).motif || CASES_A_VERIFIER.acomptes })
    ];
    return { periode: p, rubriques, recap, total, manquent, horsFormulaire, aDecaisser: m('aDecaisser'), alerteCaisse: alerteJoursDeCaisse(livre, p) };
  }

  // (1.390.391) Les lignes du compte d'attente qui attendent VRAIMENT une explication : ni lettrées, ni sorties par leur
  // imputation. Une imputation (une écriture sans trésorerie) sort UNE ligne de même montant et de sens contraire : celle que
  // sa pièce nomme (« n° 12 »), sinon celle de la même pièce, sinon une autre. Cherchée au premier 471 et à son libellé, la
  // seconde ligne d'une écriture ne se proposait plus, et une imputation renommée se reproposait. Un compte soldé n'attend rien.
  function lignesEnAttente(livre, compte) {
    const lit = txt(compte) ? c => c.startsWith(txt(compte)) : lecteurDuRole(livre, 'attente').lit, L = [];
    (livre && livre.ecritures || []).forEach(e => {
      if (e.statut === 'contrepassee' || e.contrepasseDe) return;
      // (1.390.399) Une pièce qui déplace l'attente d'un compte à l'autre (471 → 471000) n'attend aucune explication.
      if (Math.abs((e.lignes || []).reduce((t, l) => (lit(txt(l.compte)) ? round3(t + num(l.debit) - num(l.credit)) : t), 0)) < 0.0005) return;
      const caisse = (e.lignes || []).some(l => /^5/.test(txt(l.compte)));
      (e.lignes || []).forEach((ligne, rang) => {
        const montant = round3(num(ligne.debit) - num(ligne.credit));
        if (lit(txt(ligne.compte)) && montant && !ligne.lettre) L.push({ e, ligne, rang, montant, caisse, sortie: false });
      });
    });
    if (Math.abs(L.reduce((t, x) => round3(t + x.montant), 0)) < 0.0005) return [];
    const deLui = (b, a) => a.e.numero != null && new RegExp(`(^|\\s)n° ${a.e.numero}$`).test(txt(b.e.piece));
    for (const lien of [deLui, (b, a) => txt(b.e.piece) && txt(a.e.piece) === txt(b.e.piece), () => true]) {
      L.filter(b => !b.caisse).forEach(b => {
        if (b.sortie) return;
        const a = L.find(x => !x.sortie && x.e !== b.e && x.montant === -b.montant && lien(b, x));
        if (a) { a.sortie = true; b.sortie = true; }
      });
    }
    // (1.390.399) `compte` : là où l'attente se trouve AUJOURD'HUI. Réunie au 471000, l'imputer au 471 de sa ligne rouvrait les deux.
    const soldes = new Map(), reunie = jugeDeReunion(livre), duDossier = compteDuDossier(livre, 'attente').compte;
    (livre.ecritures || []).filter(e => e.statut !== 'brouillard' || reunie(e)).forEach(e => (e.lignes || []).forEach(l => { const c = txt(l.compte); if (lit(c)) soldes.set(c, round3((soldes.get(c) || 0) + num(l.debit) - num(l.credit))); }));
    const porte = (c, v) => (soldes.get(c) || 0) * v > 0 && Math.abs(soldes.get(c)) + 0.0005 > Math.abs(v), ou = (c, v) => (!porte(c, v) && lit(duDossier) && porte(duDossier, v) ? duDossier : c);
    return L.filter(x => !x.sortie).map(({ e, ligne, montant }) => ({ ecriture: e, ligne, montant, compte: ou(txt(ligne.compte), montant) }));
  }
  // (1.390.385, N26) Les lignes des relevés d'une période que rien ne rapproche d'une écriture.
  const lignesSansEcriture = (livre, du, au) => (livre.releves || []).flatMap(r => r.lignes || [])
    .filter(l => l.date >= du && l.date <= au && num(l.montant) && !(l.rapprochement && l.rapprochement.ecritureId));
  // (1.390.385, N37) Le même formulaire une fois validées les pièces du mois encore au brouillard : le client lisait « à
  // verser pour mars 2 999,046 » pendant que son comptable lisait 0,000 dans toutes les cases. Rien au brouillard : rien.
  function formulaireUneFoisValide(livre, decl) {
    if (!decl || !decl.ok) return null;
    const attend = e => e.statut === 'brouillard' && e.date >= decl.du && e.date <= decl.au && !estEcritureDeclaration(e, decl.comptes);
    const n = (livre.ecritures || []).filter(attend).length;
    if (!n) return null;
    // (1.390.399) Avec les dépôts du livre : sans eux, ce que le mois reprend des mois déposés disparaissait de ces chiffres-là.
    const apres = { ...livre, ecritures: livre.ecritures.map(e => (attend(e) ? { ...e, statut: 'validee' } : e)) };
    const d = declarationMensuelle(apres, decl.periode);
    return d.ok ? { n, formulaire: formulaireMensuel(apres, d) } : null;
  }

  // Les contrôles AVANT dépôt. Ils ne bloquent jamais — un mois déclaré avec deux manques signalés
  // vaut mieux qu'un mois jamais déclaré parce que l'application faisait la difficile (règle 6.0.0).
  function controlesDeclaration(livre, periode, cases, opts) {
    const o = opts || {};
    const du = periode + '-01', au = cases && cases.au ? cases.au : periode + '-31';
    const out = [];
    const brouillards = (livre.ecritures || []).filter(e => e.statut === 'brouillard' && e.date >= du && e.date <= au);
    out.push({
      id: 'brouillard', ok: !brouillards.length,
      detail: brouillards.length ? `${plFr(brouillards.length, 'pièce')} encore en brouillard sur ce mois : ${brouillards.length > 1 ? 'elles n\'entrent' : 'elle n\'entre'} dans aucun chiffre de cette déclaration.` : ''
    });
    const lecAttente = lecteurDuRole(livre, 'attente'), attente = mouvementCompte(livre, lecAttente.debut, livre.exercice.du, au, null, lecAttente.lit);
    const solde471 = round3(attente.debit - attente.credit);
    out.push({
      id: 'attente', ok: solde471 === 0,
      detail: solde471 ? `Le compte d'attente porte encore ${fmtMontant(solde471, 'DT')} : tant qu'il n'est pas soldé, une pièce est rangée nulle part.` : ''
    });
    // (1.390.385, N26) Une ligne du relevé sans écriture n'est dans aucun chiffre, et une retenue à la source naît au
    // RÈGLEMENT : un loyer viré le 25 février, encore « à traiter » dans la Banque, laissait 120 DT de retenue oubliés.
    const banque = lignesSansEcriture(livre, du, au);
    out.push({
      id: 'banque', ok: !banque.length, n: banque.length,
      detail: banque.length ? `${plFr(banque.length, 'ligne')} du relevé ${deMois(fmtMois(periode))} ${banque.length > 1 ? 'n\'ont' : 'n\'a'} pas encore ${banque.length > 1 ? 'leur' : 'son'} écriture (${fmtMontant(round3(banque.reduce((t, l) => t + Math.abs(num(l.montant)), 0)), 'DT')}) : ${banque.length > 1 ? 'elles n\'entrent' : 'elle n\'entre'} dans aucun chiffre de cette déclaration, et une retenue à la source naît au règlement.` : ''
    });
    // Le 4367 doit être SOLDÉ à la fin du mois : c'est l'écriture de déclaration qui le solde, et
    // tant qu'elle n'est pas passée, la TVA du mois n'est écrite nulle part. Ce contrôle-là dit
    // exactement ce qu'il reste à faire, alors qu'un contrôle sur le report de crédit dirait la
    // même chose d'une façon que personne ne sait traduire en geste.
    const lus = cases.comptes || comptesDeLaDeclaration(livre).comptes, cColl = lus.collectee, litCase = r => c => roleLu(c, lus) === r;
    const cDed = lus.deductible;
    // (1.390.392) Un crédit repris à ce compte n'est la TVA d'aucun mois : il se compte et se dit à part. Rangé depuis, à une
    // date d'après ce mois, il ne manque plus rien.
    const repris = cases.repris || [], aRanger = repris.filter(x => x.montant || x.auBrouillard);
    const soldeColl = (() => { const m = mouvementCompte(livre, cColl, livre.exercice.du, au, null, litCase('collectee')); return repris.reduce((t, x) => round3(t + x.montant + x.range), round3(m.credit - m.debit - ((cases.enAttente || {}).tvaCollectee || 0))); })();
    // 10.14.0 — la raison se DIT telle qu'elle est. « n'a pas été passée » s'affichait sous
    // « Écriture du mois passée ✓ » dès qu'une pièce arrivait après elle : deux phrases du même
    // écran qui se contredisent (6.8.1). Quand l'écriture passée ne couvre plus le mois, c'est le
    // contrôle suivant qui parle, avec son geste.
    const ex = cases.existante || null;
    const aCompleter = !!(ex && (cases.complement || []).length);
    const piece = ex ? (ex.piece || 'du mois') : '';
    // Au brouillard, l'écriture du mois OU son complément : elle ne solde rien tant qu'elle n'est pas
    // validée, et c'est la seule raison à donner — pas « un mois précédent n'est pas soldé ».
    const br = cases.auBrouillard || (ex && ex.statut === 'brouillard' ? ex : null);
    out.push({
      id: 'tva-soldee', ok: (soldeColl === 0 && !aRanger.length) || aCompleter,
      detail: aCompleter ? ''
        : soldeColl === 0 ? aRanger.map(x => `Le compte ${x.compte} porte encore ${fmtMontant(round3(x.montant + x.range), 'DT')} au débit : un crédit de TVA repris à l'ouverture, à ranger au ${x.cible}.`).join(' ')
        : !ex ? `Le compte ${cColl} porte encore ${fmtMontant(soldeColl, 'DT')} à la fin du mois : l'écriture de déclaration n'a pas été passée.`
        : br ? `Le compte ${cColl} porte encore ${fmtMontant(soldeColl, 'DT')} à la fin du mois : l'écriture de déclaration ${br.piece || piece} est encore au brouillard — elle ne le solde qu'une fois validée.`
        : `Le compte ${cColl} porte encore ${fmtMontant(soldeColl, 'DT')} à la fin du mois alors que l'écriture de déclaration ${piece} est passée : un mois précédent n'est pas soldé, ou cette écriture ne suit pas la forme attendue — vérifie le compte.`
    });
    // L'écriture passée ne couvre plus le mois : une pièce saisie ou corrigée après elle. Même
    // quand le 4367 tombe juste (un achat de plus sur un mois qui paie), le 4365 dirait une dette
    // fausse — d'où ce contrôle-là, qui ne regarde pas un compte mais ce qui MANQUE.
    out.push({
      id: 'decl-complete', ok: !aCompleter,
      // Une phrase vraie de CHAQUE écriture passée : après un premier complément, elles sont deux.
      detail: aCompleter ? (() => {
        const ps = (cases.passees || [ex]).map(e => e.piece || 'du mois');
        // (1.390.385, N33) Rien n'est arrivé après elle : elle a soldé un autre compte que celui qui porte la TVA du dossier.
        if (cases.reclasser) {
          const de = (cases.complement || []).filter(l => num(l.debit) > 0), vers = (cases.complement || []).filter(l => num(l.credit) > 0);
          return `L'écriture de déclaration ${ps[ps.length - 1]} a soldé le ${de.map(l => l.compte).join(', ')} pour ${fmtMontant(round3(de.reduce((t, l) => t + num(l.debit), 0)), 'DT')}, et cette TVA est au ${vers.map(l => l.compte).join(', ')} : les deux comptes restent ouverts, et le bilan compte cette somme de trop de chaque côté. Écris le complément : il la remet au bon compte, et aucun chiffre déclaré ne change.`;
        }
        // (1.390.399) L'exercice est déposé en entier : le complément ne s'écrit que pour une rectificative.
        if (cases.toutDepose) return `Des pièces sont arrivées après les dépôts, et il n'y a plus de mois à déposer dans cet exercice (${(cases.complement || []).map(l => l.compte).join(', ')}). Le complément de ${ps[ps.length - 1]} les solde : écris-le seulement si une déclaration rectificative est déposée. Sinon il n'y a rien à écrire ici, elles se déclareront dans l'exercice suivant.`;
        const qui = ps.length > 1 ? `Les écritures de déclaration ${ps.slice(0, -1).join(', ')} et ${ps[ps.length - 1]} ne couvrent` : `L'écriture de déclaration ${ps[0]} ne couvre`;
        return `${qui} plus tout le mois : une pièce a été saisie ou corrigée après ${ps.length > 1 ? 'elles' : 'elle'} (${(cases.complement || []).map(l => l.compte).join(', ')}). Écris le complément : ce qui est passé, lui, ne se refait pas.`;
      })() : ''
    });
    // Les chiffres POINTÉS déposés ne sont plus ceux du livre : une pièce est arrivée après le dépôt.
    // On ne bloque rien (6.0.0) — le dépôt est fait — mais on le dit, avec ce qui a bougé.
    // (1.390.394, N49) Et où la différence se déclare : dans le premier mois pas encore déposé. Reprise par un dépôt, il n'y a
    // plus rien à faire.
    const deposee = !!(cases.posee && cases.posee.deposee && cases.posee.deposee.le), ad = cases.apresDepot;
    out.push({
      id: 'depot-perime', ok: !(deposee && (cases.ecart || []).length && !(ad && !ad.reste)),
      detail: deposee && (cases.ecart || []).length && !(ad && !ad.reste)
        ? `Déposée le ${fmtJour(cases.posee.deposee.le)} avec d'autres chiffres (${phraseEcartDeclaration(cases.ecart)}) : une pièce a été saisie ou corrigée après le dépôt. ${ad
          ? `Ce qui est déposé ne se réécrit pas : ${phraseOuSeDeclare(ad)}. À VÉRIFIER\u2060 avec le client : une déclaration rectificative à la place.`
          : 'À VÉRIFIER\u2060 avec le client : une déclaration rectificative.'}`
        : ''
    });
    // Et le 4366 ne peut pas être CRÉDITEUR : une TVA déductible négative n'existe pas. Quand elle
    // apparaît, c'est qu'une déclaration a imputé plus de crédit qu'il n'y en avait.
    // (1.390.385) Avec le crédit reporté que le cabinet tient au 4364 : l'un et l'autre se rangent, l'ensemble ne va pas sous zéro.
    const soldeDed = (() => {
      const m = mouvementCompte(livre, cDed, livre.exercice.du, au, null, litCase('deductible')), k = mouvementCompte(livre, lus.credit, livre.exercice.du, au, null, litCase('credit'));
      return round3(m.debit - m.credit + k.debit - k.credit);
    })();
    out.push({
      id: 'tva-credit', ok: soldeDed >= 0,
      detail: soldeDed >= 0 ? ''
        : `Le compte ${cDed} est créditeur de ${fmtMontant(Math.abs(soldeDed), 'DT')} : une déclaration a imputé plus de crédit de TVA qu'il n'y en avait.`
    });
    return out;
  }

  // L'écriture de déclaration, au DERNIER jour du mois. Elle solde la TVA du mois et porte le net
  // au 4365, timbre et retenues opérées compris — c'est ce qui fait que le compte « à décaisser »
  // dit vraiment ce qu'il faut payer.
  // (1.390.385, N33 et N39) Où s'impute la TVA déductible utilisée : d'abord les comptes qui ont reçu celle du mois, chacun de
  // ce qu'il porte, puis ceux qui portent encore du crédit d'avant (le 4364 en dernier : ce qui y reste est le crédit à
  // reporter). Rend { compte, montant } : positif, la part prise à ce compte ; négatif, ce qu'il reçoit.
  function placerImputation(livre, decl, imputee) {
    const P = decl.portent || {}, parts = new Map();
    const noter = (compte, v) => { if (Math.abs(v) >= 0.0005) parts.set(compte, round3((parts.get(compte) || 0) + v)); };
    let reste = round3(num(imputee));
    const lus = L => (L || []).map(x => ({ compte: txt(x.compte), montant: num(x.montant) }));
    const duMois = lus(P.deductible), reporte = lus(P.reporte);
    // Un compte créditeur (l'avoir d'un fournisseur) se solde lui aussi. (1.390.391) En entier : arrêté au reste à imputer,
    // il gardait 231,636 au crédit quand le 4364 les portait au débit, et l'écriture se disait incomplète sitôt posée. Celui
    // d'un mois sans vente se solde au mois suivant, de ce que les autres comptes portent. (1.390.392) Tous les comptes, une
    // fois l'imputation prise : un crédit retiré du 4364 après avoir servi se comble aussi du crédit de ce mois.
    let couvert = round3([...duMois.map(x => x.montant), ...reporte.map(x => Math.max(0, x.montant))].reduce((t, v) => t + v, 0) - reste);
    [...duMois, ...reporte].filter(x => x.montant < 0).forEach(x => {
      const part = duMois.includes(x) ? x.montant : Math.max(x.montant, Math.min(0, -couvert));
      if (!duMois.includes(x)) couvert = round3(couvert + part);
      noter(x.compte, part); reste = round3(reste - part);
    });
    [...duMois, ...reporte].filter(x => x.montant > 0).forEach(x => {
      const part = Math.min(x.montant, Math.max(0, reste));
      noter(x.compte, part); reste = round3(reste - part);
    });
    // Ce qui ne trouve pas sa place (une déclaration enregistrée avant ce détail), et ce que les avoirs rendent : au compte
    // qui porte la TVA déductible du dossier, jamais au 4364, qui ne reçoit que du crédit.
    if (Math.abs(reste) >= 0.0005) noter((duMois.find(x => x.montant > 0) || (P.reporte || []).find(x => num(x.montant) > 0 && roleLu(x.compte, decl.comptes || {}) === 'deductible') || { compte: compteAEcrire(livre, 'tvaDeductible') }).compte, reste);
    return [...parts].map(([compte, montant]) => ({ compte, montant })).filter(x => Math.abs(x.montant) >= 0.0005);
  }
  // Les comptes où prendre de la TVA déductible, dans l'ordre : ceux du mois, puis ceux d'avant, le crédit à reporter en dernier.
  function comptesQuiPortent(comptes, soldes, duMois) {
    const rang = k => (roleLu(k, comptes || {}) === 'credit' ? 2 : (duMois.get(k) || 0) > 0 ? 0 : 1);
    return [...soldes].filter(([, v]) => v > 0).sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b)).map(([compte, montant]) => ({ compte, montant }));
  }
  // Les comptes que les écritures de déclaration d'un mois ont rendus créditeurs, remis à zéro par ceux qui portent la TVA du
  // dossier. (1.390.391) `soldes` part des mois d'avant une fois LEURS compléments passés (`tvaPorteeAvant`) : lu au solde du
  // jour, le complément de mars reprenait janvier et février, et les trois écrits ensemble déplaçaient 5 107,072 DT de trop.
  // (1.390.392) Le crédit à reporter aussi, quand un rangement annulé après coup l'a mis à découvert.
  // (1.390.394) `servis` : sur un mois déposé, les comptes que les pièces du dossier utilisent. Leur découvert vient d'une pièce
  // arrivée après (un avoir), pas d'une erreur de compte : le premier mois ouvert la déclare et le solde.
  // (1.390.396) Et jamais plus que ce que le compte doit encore au livre d'AUJOURD'HUI (`decouverts`) : réunis d'un coup avant
  // la clôture (`ecritureDeReclassement`), les mois d'avant ne redemandent plus leur complément.
  function remettreAuBonCompte(comptes, soldes, duMois, touches, bouger, servis, decouverts) {
    const aussi = [...soldes].filter(([k, v]) => v < 0 && roleLu(k, comptes || {}) === 'credit' && !touches.has(k)).map(([k]) => k);
    [...touches, ...aussi].sort().filter(c => !(servis && servis.includes(c))).forEach(c => comptesQuiPortent(comptes, soldes, duMois).filter(x => x.compte !== c).forEach(({ compte: k }) => {
      const v = Math.min(soldes.get(k) || 0, round3(-(soldes.get(c) || 0)), decouverts ? decouverts.get(c) || 0 : Infinity);
      if (v >= 0.0005) { bouger(c, v); bouger(k, round3(-v)); if (decouverts) decouverts.set(c, round3(decouverts.get(c) - v)); }
    }));
  }
  function decouvertsDuLivre(livre, comptes) {
    const soldes = new Map();
    ((livre && livre.ecritures) || []).forEach(e => (e.lignes || []).forEach(l => {
      const c = txt(l.compte), r = roleLu(c, comptes);
      if (r === 'deductible' || r === 'credit') soldes.set(c, round3((soldes.get(c) || 0) + num(l.credit) - num(l.debit)));
    }));
    return soldes;
  }
  // (1.390.391) Ce que chaque compte de TVA déductible et de crédit porte au DÉBUT du mois, les mois d'avant une fois déclarés
  // et leurs compléments passés : l'écriture du mois est la même qu'on écrive janvier avant ou après février, au brouillard ou
  // validé. Lu au solde du jour, février prenait au 436600 ce que l'écriture de janvier allait y prendre.
  function tvaPorteeAvant(livre, periode, suite, lecture) {
    const { comptes, lit } = lecture || comptesDeLaDeclaration(livre), surDed = lit('deductible'), surCred = lit('credit'), surColl = lit('collectee');
    const portes = new Map(), parMois = new Map(), decouverts = decouvertsDuLivre(livre, comptes);
    let avoirsDus = false; // un mois d'avant sans vente, dont les avoirs des fournisseurs font une TVA à payer, sans son écriture
    const noter = (carte, c, v) => carte.set(c, round3((carte.get(c) || 0) + v)), ouverture = e => e.journal === 'AN';
    const verser =(carte, e) => (e.lignes || []).forEach(l => { const c = txt(l.compte); if (surDed(c) || surCred(c)) noter(carte, c, num(l.debit) - num(l.credit)); });
    (livre.ecritures || []).forEach(e => {
      const m = txt(e.date).slice(0, 7);
      if (m < periode || (m === periode && ouverture(e))) { if (!parMois.has(m)) parMois.set(m, []); parMois.get(m).push(e); }
    });
    [...parMois.keys()].sort().forEach(m => {
      // Une ouverture compte au mois de sa date : contre-passée et reposée en février, elle ne change pas janvier.
      parMois.get(m).filter(e => ouverture(e) && e.statut !== 'brouillard').forEach(e => verser(portes, e));
      if (m === periode) return;
      const L = parMois.get(m).filter(e => !ouverture(e)), duMois = new Map();
      let collectee = 0, apport = 0;
      L.filter(e => e.statut !== 'brouillard' && !estEcritureDeclaration(e, comptes)).forEach(e => {
        verser(duMois, e); apport = round3(apport + creditApporte(e, comptes, lit));
        if (!estVirementDeTva(e, comptes)) (e.lignes || []).forEach(l => { if (surColl(l.compte)) collectee = round3(collectee + num(l.credit) - num(l.debit)); });
      });
      const { passees, reclassements } = ecrituresDeLaDeclaration({ ecritures: L }, comptes, m + '-01', m + '-31');
      const liste = carte => [...carte].map(([compte, montant]) => ({ compte, montant })).sort((a, b) => (surCred(a.compte) ? 1 : 0) - (surCred(b.compte) ? 1 : 0) || a.compte.localeCompare(b.compte));
      const somme = carte => [...carte.values()].reduce((t, v) => round3(t + v), 0);
      let imputee = Math.min(collectee, round3(Math.max(0, round3(somme(portes) + apport)) + somme(duMois) - apport));
      if (!collectee && imputee < 0 && !passees.some(e => e.statut !== 'brouillard')) avoirsDus = true;
      // (1.390.394, N49) Un mois déposé impute ce qu'il a déposé, et le premier mois ouvert prend aussi ce qu'il n'a pas déclaré.
      const S = suite && suite.mois.get(m);
      if (S) { collectee = S.collectee; imputee = round3(S.collectee - S.net); }
      if (passees.length) {
        passees.concat(reclassements.filter(e => e.statut === 'brouillard')).forEach(e => verser(duMois, e));
        const soldes = new Map(portes);
        duMois.forEach((v, c) => noter(soldes, c, v));
        remettreAuBonCompte(comptes, soldes, duMois, new Set(passees.concat(reclassements).flatMap(e => (e.lignes || []).map(l => txt(l.compte)))), (c, v) => { noter(soldes, c, v); noter(duMois, c, v); }, S && S.servis, decouverts);
      } else {
        // Le 4364 du mois se range avec le crédit d'avant, comme dans la déclaration de ce mois (`portent`).
        const avant = new Map(portes);
        duMois.forEach((v, c) => { if (surCred(c)) noter(avant, c, v); });
        if (collectee || imputee < 0) placerImputation(livre, { comptes, portent: { deductible: liste(duMois).filter(x => !surCred(x.compte)), reporte: liste(avant) } }, imputee).forEach(x => noter(duMois, x.compte, -x.montant));
      }
      duMois.forEach((v, c) => noter(portes, c, v));
    });
    return { portes, avoirsDus, decouverts };
  }
  const MOTIF_RIEN_A_ECRIRE = 'Ce mois ne porte aucune TVA : il n\'y a pas d\'écriture à passer.';
  function ecritureDeclaration(livre, decl) {
    const c = decl.cases;
    const collectee = c.tvaCollectee.montant || 0;
    const deductible = c.tvaDeductible.montant || 0;
    const reporte = c.creditReporte.montant || 0;
    const net = Math.max(0, round3(collectee - deductible - reporte));
    // On ne crédite du 4366 que ce qui est UTILISÉ : le reste est le crédit à reporter, et il doit
    // rester sur le compte. Le solder entièrement ferait disparaître le report.
    // (1.390.229, essai A) Un mois où les avoirs l'emportent sur les ventes a une TVA collectée NÉGATIVE : rien ne s'impute
    // sur elle, et ce qu'elle rend s'ajoute au crédit à reporter, porté au 4366 comme le reste du crédit. Une ligne de
    // -4,180 au débit était refusée (« lignes.1.credit ») et le crédit se perdait.
    const imputee = round3(collectee - net);
    const timbre = c.timbre.montant || 0;
    const rs = c.retenuesOperees.montant || 0;
    const fodec = (c.fodec && c.fodec.montant) || 0;
    const lignes = [];
    // Une ligne, jamais négative : `v` au débit, ou au crédit quand il est négatif.
    const poser = (compte, libelle, v) => { if (Math.abs(num(v)) >= 0.0005) lignes.push({ compte: txt(compte), libelle, debit: v > 0 ? round3(v) : 0, credit: v < 0 ? round3(-v) : 0 }); };
    // (1.390.88, CALCC-8 ; 1.390.385 pour les autres taxes) Chaque compte se solde de ce qu'il a reçu : un sous-compte par
    // taux (43671…) ne se solde pas par un débit au 4367. Quand les comptes ne refont pas la case (une déclaration
    // enregistrée avant), une seule ligne au compte du rôle, comme avant.
    const solder = (parCompte, montant, role, libelle) => {
      const L = (parCompte || []).filter(x => Math.abs(num(x.montant)) >= 0.0005);
      const refait = L.length && Math.abs(round3(L.reduce((t, x) => t + num(x.montant), 0)) - montant) < 0.0005;
      if (refait) L.forEach(x => poser(x.compte, libelle, num(x.montant)));
      else poser(compteAEcrire(livre, role), libelle, montant);
    };
    if (collectee) solder(decl.collecteeParCompte, collectee, 'tvaCollectee', 'TVA collectée du mois');
    if (collectee || imputee) placerImputation(livre, decl, imputee).forEach(x => poser(x.compte, x.montant > 0 ? 'TVA déductible imputée' : collectee < 0 ? 'TVA rendue par les avoirs, au crédit à reporter' : 'TVA déductible rendue', -x.montant));
    const P = decl.portent || {};
    if (timbre) solder(P.timbre, timbre, 'timbre', 'Timbre fiscal du mois');
    if (rs) solder(P.rsOperee, rs, 'rsOperee', 'Retenues opérées du mois');
    if (fodec) solder(P.fodec, fodec, 'fodec', 'FODEC collectée du mois');
    const aPayer = round3(net + timbre + rs + fodec);
    if (aPayer) poser(compteAEcrire(livre, 'tvaAPayer'), 'À décaisser', -aPayer);
    return {
      journal: 'OD', date: decl.au, piece: 'DECL-' + decl.periode,
      libelle: `Déclaration ${deMois(fmtMois(decl.periode))}`, source: 'declaration', lignes
    };
  }

  // 10.14.0 — Une pièce saisie ou corrigée APRÈS l'écriture de déclaration laisse la TVA du mois sur
  // son compte : l'écriture passée ne couvre plus le mois. Trouvé à la souris : DECL-2026-09 validée,
  // puis une vente de septembre saisie — l'écran disait « Écriture du mois passée ✓ » au-dessus de
  // « l'écriture de déclaration n'a pas été passée », et plus aucun bouton ne l'écrivait (« elle
  // existe déjà »). On ne la contre-passe pas pour la refaire : on pose ce qui MANQUE, la règle des
  // à-nouveaux complémentaires (215g). Compte par RÔLE, la différence entre l'écriture que la
  // déclaration écrirait aujourd'hui et celles déjà passées — brouillards compris, puisqu'ils seront
  // validés. Un sous-compte (43671) compte pour son rôle (4367) : l'écriture de déclaration écrit
  // sur le compte du rôle, et c'est le total du rôle qui doit tomber juste.
  // (1.390.88, revue du 30/11, CALCC-5) « ce dossier n'a qu'un compte de TVA collectée » sur un dossier qui en tient trois :
  // le compte se fait sur le PLAN, et le mois dit quel compte a servi.
  function noteTauxUnique(decl) {
    const servis = ((decl && decl.collecteeParCompte) || []).map(x => x.compte);
    if (Number(decl && decl.sousDuPlan) < 2) return 'Répartie par taux (7 %, 13 %, 19 %) sur le portail : ce dossier n\'a qu\'un compte de TVA collectée.';
    if (!servis.length) return 'Aucun compte de TVA collectée n\'a servi ce mois-ci.';
    return servis.length === 1 ? `Ce mois-ci, un seul compte de TVA collectée a servi : ${servis[0]}.` : `Ce mois-ci, la TVA collectée est passée par ${servis.join(', ')}.`;
  }
  const LIBELLE_COMPLEMENT = { collectee: 'TVA collectée', deductible: 'TVA déductible imputée', timbre: 'Timbre fiscal', rsOperee: 'Retenues opérées', fodec: 'FODEC collectée', aPayer: 'À décaisser' };
  // Le rôle fiscal d'un compte : le préfixe le PLUS LONG qui le porte (règle des correspondances, 9.3.0). Le crédit à
  // reporter (4364) et la TVA déductible ne font qu'un : l'un et l'autre s'imputent sur la collectée.
  const ROLES_DECL = ['collectee', 'deductible', 'credit', 'timbre', 'rsOperee', 'fodec', 'aPayer', 'irpp'];
  const roleFiscalDe = (compte, comptes) => {
    const lu = roleLu(compte, comptes || {}), r = ROLES_DECL.includes(lu) ? lu : '';
    return r === 'credit' ? 'deductible' : r === 'irpp' ? '' : r;
  };
  // (1.390.385, N33) Un reclassement entre comptes d'un même rôle, au dernier jour du mois : c'est ce que pose le complément
  // d'une écriture qui avait soldé le 4366 quand la TVA est au 436600. Il ne change aucun chiffre déclaré.
  function estReclassementDeDeclaration(e, comptes) {
    const L = (e && e.lignes) || [], d = txt(e && e.date);
    if (L.length < 2 || e.journal === 'AN' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    if (Number(d.slice(8, 10)) !== new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate()) return false;
    const parRole = {};
    L.forEach(l => { const r = roleFiscalDe(l.compte, comptes); parRole[r] = round3((parRole[r] || 0) + num(l.debit) - num(l.credit)); });
    return !('' in parRole) && Object.values(parRole).every(v => Math.abs(v) < 0.0005);
  }
  // Ce que le mois porte déjà de sa déclaration : l'écriture du mois et ses compléments, au brouillard ou validés, puis les
  // reclassements posés après elle.
  function ecrituresDeLaDeclaration(livre, comptes, du, au) {
    const L = ((livre && livre.ecritures) || []).filter(e => e.date >= du && e.date <= au && e.statut !== 'contrepassee' && !e.contrepasseDe);
    const passees = L.filter(e => estEcritureDeclaration(e, comptes));
    return { passees, reclassements: passees.length ? L.filter(e => !passees.includes(e) && estReclassementDeDeclaration(e, comptes)) : [] };
  }
  function ecritureComplementDeclaration(livre, declDuMois) {
    const decl = (declDuMois && declDuMois.aCompleter) || declDuMois;
    if (!decl || !decl.ok || !decl.cases) return null;
    const comptes = decl.comptes || {};
    const { passees, reclassements } = ecrituresDeLaDeclaration(livre, comptes, decl.du, decl.au);
    if (!passees.length) return null;
    // Un reclassement validé est déjà dans ce que les comptes portent ; au brouillard, il s'ajoute à ce qui est passé.
    const poses = passees.concat(reclassements.filter(e => e.statut === 'brouillard'));
    const net = {};
    // (1.390.88, CALCC-8) Chaque taxe se compte par COMPTE (le rôle et ses sous-comptes) : un complément qui la posait sur
    // le 4367 laissait les 4367x créditeurs. La TVA déductible et l'à-payer se comptent par rôle, puis se placent.
    const cle = compte => { const r = roleFiscalDe(compte, comptes); return !r || r === 'deductible' || r === 'aPayer' ? r : `${r}:${txt(compte)}`; };
    const ajoute = (compte, sens, montant) => { const k = cle(compte); if (k) net[k] = round3((net[k] || 0) + sens * montant); };
    ecritureDeclaration(livre, decl).lignes.forEach(l => ajoute(l.compte, 1, num(l.debit) - num(l.credit)));
    poses.forEach(e => (e.lignes || []).forEach(l => ajoute(l.compte, -1, num(l.debit) - num(l.credit))));
    const lignes = [];
    const poser = (compte, libelle, v) => { if (Math.abs(v) >= 0.0005) lignes.push({ compte: txt(compte), libelle, debit: v > 0 ? round3(v) : 0, credit: v < 0 ? round3(-v) : 0 }); };
    // (1.390.392) Une taxe soldée au mauvais compte, et réunie depuis d'un coup (`ecritureDeReclassement`) : rien ne manque plus.
    const reuni = K => Math.abs(K.reduce((t, k) => round3(t + net[k]), 0)) < 0.0005 && K.filter(k => net[k] < 0).every(k => (livre.ecritures || []).reduce((t, e) => (e.lignes || [])
      .reduce((s, l) => (txt(l.compte) === k.slice(k.indexOf(':') + 1) ? round3(s + num(l.debit) - num(l.credit)) : s), t), 0) < 0.0005);
    const parCompte = r => { const K = Object.keys(net).filter(k => k.startsWith(r + ':')).sort(); if (!reuni(K)) K.forEach(k => poser(k.slice(r.length + 1), `${LIBELLE_COMPLEMENT[r]} — complément`, net[k])); };
    parCompte('collectee');
    // La TVA déductible : ce qui manque se prend aux comptes qui en portent ENCORE, une fois retiré ce qui est passé ; puis un
    // compte que l'écriture du mois a rendu créditeur est remis à zéro par celui qui porte la TVA du dossier.
    const P = decl.portent || {}, soldes = new Map(), duMois = new Map(), deplace = new Map();
    const noter = (carte, compte, v) => carte.set(txt(compte), round3((carte.get(txt(compte)) || 0) + v));
    const bouger = (compte, v) => { noter(soldes, compte, v); noter(duMois, compte, v); };
    (P.reporte || []).forEach(x => noter(soldes, x.compte, num(x.montant)));
    (P.deductible || []).forEach(x => bouger(x.compte, num(x.montant)));
    const deductibles = L => L.flatMap(e => e.lignes || []).filter(l => roleFiscalDe(l.compte, comptes) === 'deductible');
    deductibles(poses).forEach(l => bouger(l.compte, num(l.debit) - num(l.credit)));
    const declares = deductibles(passees.concat(reclassements)), touches = new Set(declares.map(l => txt(l.compte)));
    const bougerAussi = (compte, v) => { bouger(compte, v); noter(deplace, compte, v); };
    // (1.390.391) Imputé en trop (une vente ou un avoir arrivé après coup) : rendu aux comptes que cela a mis à découvert, puis à
    // ceux où l'écriture l'a pris, le crédit à reporter d'abord. Rendu au 436600, il laissait le 4364 créditeur d'autant.
    let aRendre = Math.max(0, net.deductible || 0);
    const rendre = (compte, max) => { const v = Math.min(aRendre, round3(max)); if (v >= 0.0005) { bougerAussi(compte, v); aRendre = round3(aRendre - v); } };
    if (aRendre) {
      const pris = new Map(), cred = txt(comptes.credit);
      declares.forEach(l => noter(pris, l.compte, num(l.credit) - num(l.debit)));
      // (1.390.392) Le 4364 aussi, même si l'écriture du mois ne l'a pas touché : le crédit qui y manque a été retiré depuis.
      [...touches].sort().concat([...soldes.keys()].filter(c => !touches.has(c)).sort()).forEach(c => rendre(c, -(soldes.get(c) || 0)));
      [...pris.keys()].sort((a, b) => (cred && b.startsWith(cred) ? 1 : 0) - (cred && a.startsWith(cred) ? 1 : 0) || a.localeCompare(b)).forEach(c => rendre(c, round3(pris.get(c) - Math.max(0, deplace.get(c) || 0))));
    }
    const manque = round3(aRendre + Math.min(0, net.deductible || 0));
    // (1.390.392) Un compte créditeur se solde avec ce qui se prend, comme dans l'écriture du mois (`placerImputation`).
    const aDecouvert = [...soldes].filter(([, v]) => v < 0).map(([compte, montant]) => ({ compte, montant }));
    if (Math.abs(manque) >= 0.0005) placerImputation(livre, { comptes, portent: { reporte: comptesQuiPortent(comptes, soldes, duMois).concat(aDecouvert) } }, -manque).forEach(x => bougerAussi(x.compte, -x.montant));
    remettreAuBonCompte(comptes, soldes, duMois, touches, bougerAussi, decl.servis, decl.decouverts && new Map(decl.decouverts));
    [...deplace].forEach(([compte, v]) => poser(compte, Math.abs(net.deductible || 0) >= 0.0005 ? `${LIBELLE_COMPLEMENT.deductible} — complément` : 'TVA déductible remise au compte qui la porte', v));
    ['timbre', 'rsOperee', 'fodec'].forEach(parCompte);
    if (net.aPayer) poser((passees.flatMap(e => e.lignes || []).find(l => roleFiscalDe(l.compte, comptes) === 'aPayer') || { compte: compteAEcrire(livre, 'tvaAPayer') }).compte, `${LIBELLE_COMPLEMENT.aPayer} — complément`, net.aPayer);
    if (!lignes.length) return null;
    const e = {
      journal: 'OD', date: decl.au, piece: `DECL-${decl.periode}-C${passees.length + reclassements.length}`,
      libelle: `Complément de la déclaration ${deMois(fmtMois(decl.periode))}`, source: 'declaration', lignes
    };
    // Ce qu'on propose doit tomber juste ET être reconnu comme une écriture de déclaration (ou comme un reclassement qui ne
    // change aucun chiffre) : sinon il compterait dans la TVA du mois qu'il solde. Aucun des deux ne se devine : on vérifie.
    const d = lignes.reduce((s, l) => round3(s + l.debit - l.credit), 0);
    if (Math.abs(d) >= 0.0005 || !(estEcritureDeclaration(e, comptes) || estReclassementDeDeclaration(e, comptes))) return null;
    return e;
  }

  // Les chiffres PRÉPARÉS (la déclaration enregistrée) et ceux du livre aujourd'hui. Une pièce saisie
  // après la préparation les sépare, et « Marquer déposée » pointerait alors un dépôt sur des chiffres
  // qui ne sont plus ceux qu'on recopie. Seules les cases que la préparation portait se comparent :
  // une case ajoutée par une version plus récente ne rend pas une préparation périmée.
  const LIBELLES_CASES_DECL = {
    tvaCollectee: 'TVA collectée', tvaDeductible: 'TVA déductible', creditReporte: 'Crédit reporté du mois précédent',
    netAPayer: 'TVA nette à payer', creditAReporter: 'Crédit à reporter', timbre: 'Droit de timbre',
    retenuesOperees: 'Retenues à la source opérées', retenuesSubies: 'Retenues subies — à récupérer, pas à payer',
    irpp: 'IRPP retenu sur salaires', aDecaisser: 'Total à décaisser (TVA nette + timbre + retenues opérées)',
    tfp: 'TFP', foprolos: 'FOPROLOS', tcl: 'TCL', acomptes: 'Acomptes provisionnels', fodec: 'FODEC'
  };
  function ecartDeclaration(posee, decl) {
    if (!posee || !posee.cases || !decl || !decl.cases) return [];
    const m = x => (x && x.montant != null && x.montant !== '') ? num(x.montant) : null;
    const livre = decl.calcul || decl.cases;
    return Object.keys(livre).filter(k => k in posee.cases && !/Retard$/.test(k)).map(k => ({
      cle: k, libelle: LIBELLES_CASES_DECL[k] || k, avant: m(posee.cases[k]), maintenant: m(livre[k])
    })).filter(x => !(x.avant === null && x.maintenant === null) && (x.avant === null || x.maintenant === null || Math.abs(x.avant - x.maintenant) >= 0.0005));
  }
  // « TVA collectée : 190,000 → 285,000 DT » — les deux premiers écarts, et le compte du reste.
  function phraseEcartDeclaration(ecart) {
    const f = v => v === null ? '—' : fmtMontant(v, 'DT');
    const tete = (ecart || []).slice(0, 2).map(x => `${x.libelle} : ${f(x.avant)} → ${f(x.maintenant)}`).join(' ; ');
    return (ecart || []).length > 2 ? `${tete} ; et ${plFr(ecart.length - 2, 'autre case', 'autres cases')}` : tete;
  }

  // Enregistrer la déclaration dans le livre. Une même période ne s'y trouve qu'UNE fois : la
  // refaire remplace la précédente plutôt que de s'y ajouter — deux déclarations du même mois, et
  // plus personne ne sait laquelle a été déposée.
  function poserDeclaration(livre, decl, qui, quand) {
    if (!decl || !decl.ok) return { ok: false, motif: (decl && decl.motif) || 'Déclaration illisible.' };
    livre.declarations = Array.isArray(livre.declarations) ? livre.declarations : [];
    const avant = livre.declarations.find(d => d.periode === decl.periode && d.type === decl.type);
    if (avant && avant.deposee && avant.deposee.le) {
      return { ok: false, motif: `La déclaration ${deMois(fmtMois(decl.periode))} est marquée déposée le ${fmtJour(avant.deposee.le)}. Dé-pointe-la d'abord si tu veux la refaire — sinon deux chiffres différents auraient porté le même dépôt.` };
    }
    const obj = {
      id: avant ? avant.id : 'DECL-' + decl.periode + '-' + String(quand || 0),
      type: decl.type, periode: decl.periode, prepareeLe: Number(quand) || 0, par: txt(qui),
      cases: decl.cases, controles: decl.controles,
      deposee: (avant && avant.deposee) || { le: '', par: '', reference: '' },
      payee: (avant && avant.payee) || { le: '', par: '' },
      ecritureId: (avant && avant.ecritureId) || ''
    };
    livre.declarations = livre.declarations.filter(d => d !== avant).concat([obj]);
    trace(livre, qui, avant ? 'déclaration refaite' : 'déclaration préparée', decl.periode, quand);
    return { ok: true, declaration: obj };
  }

  // Pointer et dé-pointer. Les deux, toujours : ce qui se pointe par erreur se dé-pointe (7.12.0),
  // et un pense-bête qui ne se défait pas devient un mensonge le jour où on se trompe de mois.
  function pointerDeclaration(livre, periode, quoi, valeur, qui, quand) {
    const d = (livre.declarations || []).find(x => x.periode === periode);
    if (!d) return { ok: false, motif: 'Aucune déclaration préparée pour cette période.' };
    if (quoi !== 'deposee' && quoi !== 'payee') return { ok: false, motif: 'On ne pointe qu\'un dépôt ou un paiement.' };
    if (quoi === 'payee' && valeur && !(d.deposee && d.deposee.le)) {
      return { ok: false, motif: 'Cette déclaration n\'est pas marquée déposée : on ne paie pas ce qu\'on n\'a pas déposé.' };
    }
    // 10.14.0 — un dépôt se pointe sur les chiffres qu'on RECOPIE. Préparée avant une pièce saisie
    // après elle, la déclaration porterait 190 pendant que l'écran en montre 285 : le dépôt pointé
    // dirait l'un, le portail l'autre. Le bouton s'éteint par la même fonction (9.4.5).
    if (quoi === 'deposee' && valeur) {
      const ecart = ecartDeclaration(d, declarationMensuelle(livre, periode));
      if (ecart.length) {
        return { ok: false, motif: `Les chiffres du mois ont changé depuis la préparation (${phraseEcartDeclaration(ecart)}) : recalcule la déclaration avant de la pointer déposée — sinon le dépôt porterait d'autres chiffres que ceux que tu recopies.` };
      }
    }
    d[quoi] = valeur
      ? { le: txt((valeur && valeur.le) || ''), par: txt(qui), reference: txt((valeur && valeur.reference) || '') }
      : { le: '', par: '', reference: '' };
    trace(livre, qui, (valeur ? '' : 'dé-') + (quoi === 'deposee' ? 'pointage dépôt' : 'pointage paiement'), periode, quand);
    // Ce qu'on interdit de poser dans un sens est interdit d'obtenir dans l'autre (T-21). Annuler
    // le dépôt d'une déclaration déjà payée laissait « payée mais pas déposée » — l'état exact que
    // la porte d'entrée refuse — et le bouton du paiement, éteint dès que le dépôt est vide, ne
    // permettait plus d'en sortir. Le paiement tombe donc avec le dépôt, et l'appelant le DIT.
    let aussiPayee = false;
    if (quoi === 'deposee' && !valeur && d.payee && d.payee.le) {
      d.payee = { le: '', par: '', reference: '' };
      trace(livre, qui, 'dé-pointage paiement', periode + ' (avec le dépôt)', quand);
      aussiPayee = true;
    }
    return { ok: true, declaration: d, aussiPayee };
  }

  // L'état d'un mois, côté cabinet : reçu → saisi → déclaré → payé. Chaque étape se DÉDUIT de ce
  // qui existe, jamais d'une case qu'on coche — sauf les deux dernières, qui sont des pense-bêtes
  // et qui le disent.
  function etatDuMois(livre, periode, opts) {
    const o = opts || {};
    const du = periode + '-01', au = periode + '-31';
    const ecritures = (livre.ecritures || []).filter(e => e.date >= du && e.date <= au);
    const validees = ecritures.filter(e => e.statut === 'validee');
    const d = (livre.declarations || []).find(x => x.periode === periode) || null;
    // Les quatre drapeaux d'abord, le mot ensuite — et le mot se DÉDUIT des drapeaux. Les calculer
    // deux fois, c'est se retrouver avec un état qui dit « reçu » à côté d'un drapeau « saisi »,
    // c'est-à-dire deux chiffres du même écran qui se contredisent (règle 6.8.1).
    const etat = {
      periode,
      recu: !!o.recu,
      saisi: validees.length > 0,
      brouillard: ecritures.length - validees.length,
      declare: !!(d && d.deposee && d.deposee.le),
      paye: !!(d && d.payee && d.payee.le),
      declaration: d
    };
    etat.etat = etat.paye ? 'payé' : etat.declare ? 'déclaré' : etat.saisi ? 'saisi' : etat.recu ? 'reçu' : 'rien';
    return etat;
  }

  // ---------- les immobilisations et l'inventaire du cabinet (9.7.0) ----------
  //
  // Le cabinet tient les fiches de biens de ses dossiers HORS SkanFact : ceux-là n'ont aucune
  // application qui les leur calcule. Le modèle est celui de l'app entreprise (`data.assets`,
  // 3.5.0), avec les noms de champs du livre — et le calcul est le MÊME, celui qui vient de
  // déménager en 9.6.1. Recopier le moteur aurait donné deux plans d'amortissement pour un seul
  // bien, et c'est exactement le risque que cette version devait éviter.
  //
  // Ce qui n'y est PAS, et pourquoi :
  //  — l'amortissement DÉROGATOIRE. Le format de `livre.json` est figé et ne lui réserve rien, et
  //    la règle du plan est explicite : s'il n'est pas demandé, il n'existe pas. Le jour où un
  //    cabinet le demande, c'est une décision de format, pas une ligne de code en plus.
  //  — l'inventaire PERMANENT. Il attend qu'un cabinet le demande ; l'intermittent est ce que fait
  //    un cabinet pour un dossier qui n'a pas de logiciel de stock.

  const IMMO_METHODES = ['lineaire', 'degressif'];

  // Les comptes par défaut. Aucun numéro de compte n'est une vérité (règle 6.3.0) : c'est le RÔLE
  // qui désigne, le plan du dossier qui tranche, et ces valeurs ne servent que si le plan est muet.
  const COMPTES_IMMO = {
    immobilisations: '22', amortissements: '28', dotations: '681',
    vncCedee: '675', produitsCession: '775',
    stocks: '37', variationStocks: '603',
    subventions: '14', repriseSubventions: '739'
  };

  // Ce dont personne n'a confirmé la règle. Comme pour les cases fiscales de la 9.6.0 : on ne
  // remplit pas à la place du comptable, on DIT ce qui manque.
  const IMMO_A_VERIFIER = {
    // (1.387.20, issue 10, CABPAIE-25) Des consignes, pas des notes de travail : « personne ne l'a confirmé » se lisait
    // comme un brouillon par l'expert-comptable à qui la fenêtre s'adresse.
    // (1.390.199, issue 10 CABPAIE-24) La fenêtre du bien pose les deux phrases dans le même paragraphe : une seule mention
    // « À VÉRIFIER », à la fin, pour le taux et la bascule ensemble.
    tauxDegressif: 'Saisis le taux dégressif qui s\'applique à ce bien (le coefficient dépend de sa durée) : SkanFact ne le devine jamais.',
    bascule: 'À cocher si tu passes au linéaire l\'année où il devient plus favorable ; décoché, le dégressif va jusqu\'au bout. Le taux et la bascule sont À VÉRIFIER\u2060 selon la règle en vigueur.',
    subvention: 'La subvention se reprend au rythme de l\'amortissement du bien. Les comptes et la règle sont À VÉRIFIER\u2060.'
  };

  // (1.390.396, N43) Où une écriture d'inventaire s'ÉCRIT : le compte du dossier, comme toute écriture proposée. Lire se fait par
  // `lecteurDuRole`. Les subventions n'ont pas de rôle au paramétrage : celui du plan du client, sinon le compte de SkanFact.
  const compteImmo = (livre, role) => {
    if (ROLES_DU_DOSSIER.some(r => r[0] === role)) return compteDuDossier(livre, role).compte;
    const p = (livre.plan || []).find(c => c.role === role);
    return txt(p && p.compte) || COMPTES_IMMO[role] || '';
  };
  // La fiche d'un bien porte son compte de dotation ; « 681 » tout court n'est que ce que le formulaire proposait.
  const compteDeDotation = (livre, f) => (txt(f.compteDotation) && txt(f.compteDotation) !== COMPTES_IMMO.dotations ? txt(f.compteDotation) : compteImmo(livre, 'dotations'));

  // La fiche du livre → la forme que connaît le moteur partagé. Deux jeux de noms pour un seul
  // modèle : le livre écrit en français (`valeur`, `duree`, `cession`), le moteur porte les noms
  // qu'il a depuis la 3.5.0. L'adaptateur vit à UN endroit, sinon les deux côtés divergent.
  function bienVersActif(fiche) {
    const f = fiche || {};
    return {
      amount: num(f.valeur),
      residual: num(f.residuelle),
      years: num(f.duree),
      date: txt(f.dateMiseEnService) || txt(f.dateAcquisition),
      disposal: f.cession && f.cession.date
        ? { date: txt(f.cession.date), amount: num(f.cession.prix), reason: txt(f.cession.motif) }
        : null
    };
  }

  // Le plan DÉGRESSIF. Le taux se saisit — jamais un coefficient écrit dans le code : il dépend de
  // la durée et du régime, et écrire en dur une règle de droit que personne n'a confirmée est très
  // exactement ce que ce projet s'interdit (règle 9.1.1).
  //
  // Chaque exercice : dotation = valeur nette de début × taux, au prorata des jours (base 360) sur
  // le premier et le dernier. La dernière annuité solde le reste, comme en linéaire — sans quoi un
  // dégressif pur ne finit jamais, et le bien resterait au bilan pour l'éternité.
  function planDegressif(fiche) {
    const a = bienVersActif(fiche);
    const taux = num(fiche.tauxDegressif) / 100;
    const base = round3(Math.max(0, a.amount - a.residual));
    if (!a.date || a.years <= 0 || base <= 0 || taux <= 0) return [];
    const fin = finDuPlan(a.date, dureeExacte(a.years));
    const premier = Number(a.date.slice(0, 4));
    const dernier = Number(fin.slice(0, 4));
    const rows = [];
    let cumul = 0;
    for (let y = premier; y <= dernier; y++) {
      const du = y === premier ? a.date : `${y}-01-01`;
      const au = y === dernier ? fin : `${y}-12-31`;
      const jours = Math.max(0, days360(du, au) + 1);
      const reste = round3(base - cumul);
      let dotation = round3(reste * taux * jours / 360);
      // La bascule au linéaire : DÉCOCHÉE par défaut. Elle change le plan, donc le résultat
      // imposable : la poser d'office reviendrait à décider à la place du comptable.
      if (fiche.bascule) {
        const joursRestants = Math.max(1, days360(du, fin) + 1);
        const lineaire = round3(reste * jours / joursRestants);
        if (lineaire > dotation) dotation = lineaire;
      }
      if (y === dernier) dotation = reste;
      if (round3(cumul + dotation) > base) dotation = round3(base - cumul);
      cumul = round3(cumul + dotation);
      rows.push({ year: y, from: du, to: au, days: jours, annuity: dotation, cumulated: cumul, nbv: round3(a.amount - cumul) });
    }
    return rows;
  }

  // Le plan d'un bien, quelle que soit sa méthode, dans les noms du livre.
  //
  // Il est RECALCULÉ depuis les champs, jamais saisi (invariant SPEC-DATA-005). Mais `ecritureId`
  // est un FAIT, pas un calcul : la dotation de 2026 a été passée en écriture ou elle ne l'a pas
  // été, et aucun recalcul ne peut le défaire. On le reporte donc depuis le plan rangé.
  function planDuBien(fiche) {
    const f = fiche || {};
    const rows = txt(f.methode) === 'degressif' ? planDegressif(f) : assetSchedule(bienVersActif(f));
    const ancien = {};
    (f.plan || []).forEach(p => { if (p && p.ecritureId) ancien[p.annee] = p.ecritureId; });
    const ced = f.cession && f.cession.date ? Number(String(f.cession.date).slice(0, 4)) : 0;
    return rows.filter(r => !ced || r.year <= ced).map(r => {
      // L'année de la cession, on n'amortit que jusqu'au jour de la sortie.
      const coupe = ced === r.year;
      const dot = coupe ? round3(cumulDuBien(f, f.cession.date) - cumulDuBien(f, `${r.year - 1}-12-31`)) : r.annuity;
      const cum = coupe ? cumulDuBien(f, f.cession.date) : r.cumulated;
      return {
        annee: r.year, dotation: dot, cumul: cum,
        vnc: round3(num(f.valeur) - cum),
        ecritureId: ancien[r.year] || ''
      };
    });
  }

  // Cumul à une date quelconque — en dégressif comme en linéaire. En linéaire c'est le moteur
  // partagé ; en dégressif on interpole dans l'année du plan, parce qu'un dégressif ne s'écoule pas
  // linéairement dans le temps et qu'une règle de trois sur la durée totale donnerait un faux.
  function cumulDuBien(fiche, dateIso) {
    const f = fiche || {};
    if (txt(f.methode) !== 'degressif') {
      // (1.390.89, revue du 30/11, CALCC-6) Le cumul à une date part du PLAN (des annuités arrondies chaque année), pas d'un
      // calcul d'un seul tenant : 45 000,002 DT sur 5 ans donnait 13 250,001 au 31/12/2025 quand les deux dotations écrites
      // font 13 250,000 — la sortie reprenait un cumul que les dotations n'ont jamais écrit, et le 2824 restait à 0,001.
      const actif = bienVersActif(f);
      const brut = cappedCumulated(actif, dateIso);
      if (!estUnJour(dateIso)) return brut;
      const an = Number(dateIso.slice(0, 4));
      const plan = assetSchedule(actif);
      const ligne = plan.find(r => r.year === an);
      if (ligne && dateIso >= `${an}-12-31`) return ligne.cumulated;
      const prec = plan.filter(r => r.year < an).pop();
      return prec ? round3(prec.cumulated + round3(brut - cappedCumulated(actif, `${an - 1}-12-31`))) : brut;
    }
    const rows = planDegressif(f);
    if (!rows.length || !estUnJour(dateIso)) return 0;
    let cumul = 0;
    for (const r of rows) {
      if (dateIso >= r.to) { cumul = r.cumulated; continue; }
      if (dateIso < r.from) break;
      const jours = Math.max(0, days360(r.from, dateIso) + 1);
      cumul = round3(cumul + r.annuity * Math.min(1, jours / Math.max(1, r.days)));
      break;
    }
    return cumul;
  }

  const vncDuBien = (fiche, dateIso) => round3(num((fiche || {}).valeur) - cumulDuBien(fiche, dateIso));

  // Le résultat d'une cession — ou d'une mise au rebut, qui est une cession à prix nul. Les deux
  // s'écrivent pareil ; ce qui change, c'est le motif, et il figure sur la pièce.
  function resultatCession(fiche) {
    const c = (fiche || {}).cession;
    if (!c || !c.date) return null;
    const vnc = vncDuBien(fiche, c.date);
    const prix = num(c.prix);
    return { date: txt(c.date), prix, vnc, resultat: round3(prix - vnc), motif: txt(c.motif) || 'cession' };
  }

  // La quote-part de subvention reprise sur l'exercice : elle suit le rythme de l'amortissement du
  // bien qu'elle a financé. Les comptes et la règle sont À VÉRIFIER — le calcul, lui, est une règle
  // de trois sur le plan, pas une règle de droit.
  function repriseSubvention(fiche, annee) {
    const sub = (fiche || {}).subvention;
    if (!sub || !num(sub.montant)) return 0;
    const base = round3(Math.max(0, num(fiche.valeur) - num(fiche.residuelle)));
    if (base <= 0) return 0;
    const ligne = planDuBien(fiche).find(p => p.annee === Number(annee));
    if (!ligne) return 0;
    return round3(num(sub.montant) * ligne.dotation / base);
  }

  function immoValide(fiche) {
    const f = fiche || {};
    const motifs = [];
    // (1.390.199, issue 10 CABPAIE-27) Le refus nomme la case de la fenêtre, « Désignation ».
    if (!txt(f.libelle)) motifs.push('La désignation du bien manque : une ligne sans nom ne se retrouve jamais.');
    if (!estUnJour(txt(f.dateMiseEnService) || txt(f.dateAcquisition))) motifs.push('La date de mise en service manque : c\'est elle qui fait partir l\'amortissement.');
    if (num(f.valeur) <= 0) motifs.push('La valeur d\'acquisition doit être positive.');
    if (num(f.residuelle) < 0) motifs.push('Une valeur résiduelle négative n\'existe pas.');
    if (num(f.residuelle) >= num(f.valeur) && num(f.valeur) > 0) motifs.push('La valeur résiduelle ne peut pas atteindre la valeur d\'acquisition : il n\'y aurait rien à amortir.');
    if (num(f.duree) <= 0) motifs.push('La durée d\'amortissement doit être d\'au moins un an.');
    if (IMMO_METHODES.indexOf(txt(f.methode) || 'lineaire') < 0) motifs.push('La méthode d\'amortissement doit être linéaire ou dégressive.');
    if (txt(f.methode) === 'degressif' && num(f.tauxDegressif) <= 0) {
      motifs.push('Un amortissement dégressif demande son TAUX : il dépend de la durée et du régime, et l\'application ne le devine pas.');
    }
    if (!txt(f.compte)) motifs.push('Le compte d\'immobilisation manque.');
    const c = f.cession;
    if (c && c.date && !estUnJour(txt(c.date))) motifs.push('La date de cession n\'est pas un jour du calendrier.');
    if (c && c.date && txt(c.date) < (txt(f.dateMiseEnService) || txt(f.dateAcquisition))) {
      motifs.push('Un bien ne se cède pas avant d\'être mis en service.');
    }
    return { ok: !motifs.length, motifs };
  }

  // Même fabrique d'identifiant que les écritures : un compteur, jamais un tirage au sort — deux
  // fiches créées dans la même milliseconde doivent porter deux identifiants différents, et un
  // hasard non semé rend les tests impossibles à rejouer.
  let compteurImmo = 0;
  const idImmo = graine => {
    compteurImmo = (compteurImmo + 1) % 1000000;
    return 'i_' + String(graine || 0).toString(36) + '_' + compteurImmo.toString(36);
  };

  function ajouterImmobilisation(livre, fiche, qui, quand) {
    const v = immoValide(fiche);
    if (!v.ok) return { ok: false, motif: v.motifs[0], motifs: v.motifs };
    livre.immobilisations = Array.isArray(livre.immobilisations) ? livre.immobilisations : [];
    const f = {
      id: txt(fiche.id) || idImmo(quand),
      libelle: txt(fiche.libelle),
      compte: txt(fiche.compte) || compteImmo(livre, 'immobilisations'),
      compteAmort: txt(fiche.compteAmort) || compteImmo(livre, 'amortissements'),
      compteDotation: compteDeDotation(livre, fiche),
      dateAcquisition: txt(fiche.dateAcquisition) || txt(fiche.dateMiseEnService),
      dateMiseEnService: txt(fiche.dateMiseEnService) || txt(fiche.dateAcquisition),
      valeur: round3(num(fiche.valeur)),
      residuelle: round3(num(fiche.residuelle)),
      tva: round3(num(fiche.tva)),
      methode: txt(fiche.methode) || 'lineaire',
      duree: num(fiche.duree),
      tauxDegressif: fiche.tauxDegressif == null || fiche.tauxDegressif === '' ? null : num(fiche.tauxDegressif),
      bascule: !!fiche.bascule,
      prorata: 'jours360',
      subvention: fiche.subvention && num(fiche.subvention.montant)
        ? {
          montant: round3(num(fiche.subvention.montant)),
          compte: txt(fiche.subvention.compte) || compteImmo(livre, 'subventions'),
          compteReprise: txt(fiche.subvention.compteReprise) || compteImmo(livre, 'repriseSubventions')
        }
        : null,
      origine: fiche.origine || { source: 'saisie', docId: '', mois: '' },
      plan: [],
      cession: fiche.cession && fiche.cession.date ? { ...fiche.cession, date: txt(fiche.cession.date), prix: round3(num(fiche.cession.prix)) } : null,
      creeLe: Number(quand) || 0,
      par: txt(qui)
    };
    f.plan = planDuBien(f);
    livre.immobilisations.push(f);
    trace(livre, qui, 'immobilisation créée', f.libelle, quand);
    return { ok: true, fiche: f };
  }

  // La dotation d'une ligne de plan vit-elle dans un AUTRE livre ? C'est le cas d'un bien repris
  // (10.14.0) : les années d'avant ont été écrites dans l'exercice d'où il vient.
  const dotationAilleurs = (livre, ligne) => Number(ligne.annee) !== Number(livre.exercice.annee)
    && !(livre.ecritures || []).some(e => e.id === txt(ligne.ecritureId));

  // Modifier une fiche recalcule son plan. Mais une dotation DÉJÀ passée en écriture est un fait
  // écrit dans le livre : la changer en silence ferait diverger le plan et la comptabilité, et
  // personne ne verrait lequel des deux a raison. On refuse en nommant le geste qui débloque.
  function modifierImmobilisation(livre, id, patch, qui, quand) {
    const f = (livre.immobilisations || []).find(x => x.id === id);
    if (!f) return { ok: false, motif: 'Cette immobilisation n\'existe pas.' };
    const essai = { ...f, ...(patch || {}) };
    const v = immoValide(essai);
    if (!v.ok) return { ok: false, motif: v.motifs[0], motifs: v.motifs };
    essai.plan = f.plan;
    const neuf = planDuBien(essai);
    const change = (f.plan || []).filter(p => p.ecritureId
      && round3(p.dotation) !== round3(((neuf.find(n => n.annee === p.annee)) || {}).dotation || 0));
    if (change.length) {
      // 10.14.0 — un bien REPRIS d'un exercice précédent porte les dotations écrites de cet
      // exercice-là : elles vivent dans SON livre, et « contre-passe-la d'abord » envoyait chercher
      // une écriture que ce livre n'a pas. Le refus nomme l'exercice où la corriger.
      const a = Number(change[0].annee);
      if (dotationAilleurs(livre, change[0])) {
        return {
          ok: false,
          motif: `La dotation de ${a} est passée dans l'exercice ${a} : ce changement la rendrait fausse. Corrige ce bien dans ${a} (rouvre-le s'il est clos), puis refais les à-nouveaux de ${livre.exercice.annee} : le bien repris suivra.`
        };
      }
      return {
        ok: false,
        motif: `La dotation de ${a} est déjà passée en écriture : ce changement la rendrait fausse. L'écriture de dotation de ${a} : ${gesteQuiLibere(livre, change[0].ecritureId)}, puis recommence.`
      };
    }
    Object.assign(f, patch || {});
    f.valeur = round3(num(f.valeur));
    f.residuelle = round3(num(f.residuelle));
    f.plan = neuf;
    trace(livre, qui, 'immobilisation modifiée', f.libelle, quand);
    return { ok: true, fiche: f };
  }

  function supprimerImmobilisation(livre, id, qui, quand) {
    const f = (livre.immobilisations || []).find(x => x.id === id);
    if (!f) return { ok: false, motif: 'Cette immobilisation n\'existe pas.' };
    const ecrite = (f.plan || []).find(p => p.ecritureId);
    if (ecrite) {
      // Un bien repris d'un exercice précédent ne se SUPPRIME pas ici : il existe dans le registre
      // de l'exercice d'où il vient, et ses à-nouveaux portent sa valeur. S'il n'est plus là, c'est
      // une sortie — qui s'écrit, elle, dans cet exercice.
      if (dotationAilleurs(livre, ecrite)) {
        return { ok: false, motif: `Ce bien vient de l'exercice ${ecrite.annee}, où sa dotation est passée : le supprimer ici laisserait son amortissement sans bien. S'il n'est plus dans l'entreprise, enregistre sa cession ou sa mise au rebut.` };
      }
      return { ok: false, motif: `La dotation de ${ecrite.annee} est passée en écriture : supprimer la fiche laisserait une dotation sans bien. L'écriture de dotation : ${gesteQuiLibere(livre, ecrite.ecritureId)}.` };
    }
    livre.immobilisations = (livre.immobilisations || []).filter(x => x.id !== id);
    trace(livre, qui, 'immobilisation supprimée', f.libelle, quand);
    return { ok: true };
  }

  // (1.364.1) Un bien du client enregistré APRÈS coup entre dans les livres à une date plus tardive que sa
  // mise en service, et son entrée porte déjà les amortissements des exercices finis. La dotation d'un de ces
  // exercices ne s'écrit donc pas une seconde fois : la ligne reste au tableau, elle dit pourquoi.
  function entreeTardive(livre, f) {
    const b = f && f.origine && f.origine.source === 'client' ? (livre.biensClient || []).find(x => txt(x.id) === txt(f.origine.docId)) : null;
    const mes = txt(f && f.dateMiseEnService) || txt(f && f.dateAcquisition);
    return b && !txt(b.achat) && txt(b.entree) > mes ? txt(b.entree) : '';
  }

  // L'état des immobilisations d'un exercice : une ligne par bien, et des totaux qui tombent juste.
  function etatImmobilisations(livre, annee) {
    const y = Number(annee) || 0;
    const rows = (livre.immobilisations || []).map(f => {
      const ligne = planDuBien(f).find(p => p.annee === y);
      const ouverture = cumulDuBien(f, `${y - 1}-12-31`);
      const ced = resultatCession(f);
      const sorti = !!(ced && Number(ced.date.slice(0, 4)) <= y);
      return {
        id: f.id, libelle: f.libelle, compte: f.compte, methode: f.methode,
        // (CABPAIE-23) La durée se lit sur la ligne du bien, comme dans le tableau des biens du client.
        duree: num(f.duree) || null,
        date: txt(f.dateMiseEnService) || txt(f.dateAcquisition),
        valeur: round3(num(f.valeur)),
        ouverture: round3(ouverture),
        dotation: ligne ? ligne.dotation : 0,
        cumul: ligne ? ligne.cumul : round3(cumulDuBien(f, `${y}-12-31`)),
        vnc: sorti ? 0 : round3(num(f.valeur) - (ligne ? ligne.cumul : cumulDuBien(f, `${y}-12-31`))),
        reprise: repriseSubvention(f, y),
        cession: ced && Number(ced.date.slice(0, 4)) === y ? ced : null,
        ecrite: !!(ligne && ligne.ecritureId),
        couverte: Number(entreeTardive(livre, f).slice(0, 4)) > y ? entreeTardive(livre, f) : '',
        // Repris d'un exercice précédent par « Ouvrir N+1 » (10.14.0) : l'écran le DIT, sinon on ne
        // comprend ni son cumul au 1er janvier ni pourquoi il refuse de se supprimer ici.
        reporteDe: Number(f.reporteDe) || null,
        actif: (txt(f.dateMiseEnService) || txt(f.dateAcquisition)) <= `${y}-12-31`
          && !(ced && Number(ced.date.slice(0, 4)) < y)
      };
    }).filter(r => r.actif).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const somme = f => round3(rows.reduce((s, r) => s + (Number(f(r)) || 0), 0));
    return {
      rows,
      // Au 31/12, un bien sorti dans l'année n'est plus à l'actif : sa dotation compte, sa valeur et
      // son cumul non — sinon valeur − cumul ne retombe pas sur la VNC, qui l'exclut déjà (10.14.0 ;
      // le jumeau de `assetTotals` de l'app entreprise, trouvé à la souris le même jour).
      valeur: somme(r => r.cession ? 0 : r.valeur), ouverture: somme(r => r.ouverture),
      dotation: somme(r => r.dotation), cumul: somme(r => r.cession ? 0 : r.cumul), vnc: somme(r => r.vnc),
      reprise: somme(r => r.reprise),
      cessions: rows.filter(r => r.cession),
      // Ce qui reste à passer en écriture : c'est ce chiffre qui fait le bouton.
      aEcrire: rows.filter(r => !r.ecrite && !r.couverte && (r.dotation || r.cession)).length
    };
  }

  // Ce que les Immobilisations RÉCLAMENT à une date (10.12.0, vu au test humain). Une sortie d'actif
  // s'écrit à sa date : elle se réclame tout de suite. Une dotation est une écriture d'INVENTAIRE
  // (9.0.0) : elle ne se réclame qu'à partir du dernier mois de l'exercice. Compter en septembre les
  // dotations de décembre posait une pastille — et un bouton vert — sur un geste qui n'est pas
  // encore dû, et apprenait à ignorer les pastilles qui disent vrai. La préparer plus tôt reste
  // possible : `aEcrire` ne bouge pas, c'est lui qui arme le bouton.
  function aReclamerImmobilisations(etat, exercice, aujourdhui) {
    const au = txt((exercice || {}).au);
    const dues = !au || String(aujourdhui || '') >= au.slice(0, 7) + '-01';
    return ((etat && etat.rows) || []).filter(r => !r.ecrite && !r.couverte && (r.cession || (dues && r.dotation))).length;
  }

  // Les lignes d'un compte d'immobilisation qui n'ont AUCUNE fiche : le pont avec ce que le client
  // a envoyé dans son paquet. On ne crée jamais la fiche tout seul — la durée d'amortissement est
  // une décision, pas une donnée (règle 3.5.0, portée ici).
  function immobilisationsACreer(livre, annee) {
    const prefixe = lecteurDuRole(livre, 'immobilisations').debut;
    if (!prefixe) return [];
    const connus = new Set();
    (livre.immobilisations || []).forEach(f => { if (f.origine && f.origine.docId) connus.add(f.origine.docId); });
    // 10.14.0 — le REPORT d'un exercice n'est pas une acquisition. Les à-nouveaux portent au débit des
    // comptes d'immobilisation la valeur brute des biens repris de l'exercice précédent : ceux-là ont
    // leur fiche (« Ouvrir N+1 » les reprend). Seul ce que ces fiches NE couvrent PAS se propose —
    // sans quoi le pont élévateur se proposait comme un achat du 1er janvier, et créer sa fiche
    // relançait son amortissement à zéro (le défaut C-10). Et on ne tait pas le reste : un bien qui
    // n'avait pas de fiche dans N n'en a toujours pas, et c'est ici qu'on le dit.
    const repris = {};
    (livre.immobilisations || []).filter(f => f.reporteDe).forEach(f => {
      repris[txt(f.compte)] = round3((repris[txt(f.compte)] || 0) + num(f.valeur));
    });
    const y = Number(annee) || 0;
    const out = [];
    // (1.364.0) L'ENTRÉE d'un bien saisi à la main (`entreesManquantes`) est née de sa fiche : la proposer en « ligne sans
    // fiche » ferait créer une seconde fiche du même bien, donc l'amortir deux fois.
    const entrees = new Set((livre.immobilisations || []).map(f => 'ENT-' + txt(f.id).slice(-4)));
    (livre.ecritures || []).forEach(e => {
      if (e.statut === 'contrepassee') return;
      if (y && Number(String(e.date).slice(0, 4)) !== y) return;
      if (entrees.has(txt(e.piece))) return;
      (e.lignes || []).forEach((l, i) => {
        if (!txt(l.compte).startsWith(prefixe)) return;
        if (!num(l.debit)) return;                       // une acquisition DÉBITE le compte
        const cle = e.id + '#' + i;
        if (connus.has(cle)) return;
        let montant = round3(num(l.debit));
        if (e.journal === 'AN' && repris[txt(l.compte)]) {
          const couvert = Math.min(montant, repris[txt(l.compte)]);
          repris[txt(l.compte)] = round3(repris[txt(l.compte)] - couvert);
          montant = round3(montant - couvert);
          if (montant <= 0) return;
        }
        out.push({ docId: cle, ecritureId: e.id, date: e.date, libelle: txt(l.libelle) || txt(e.libelle), compte: txt(l.compte), montant });
      });
    });
    return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  // (plateforme 1.314.0) Les biens que le CLIENT tient dans son SkanFact (`data.assets`), lus par son cabinet : un seul
  // registre pour une entreprise (« deux registres, à réunir », 29/09/2026). Le cabinet ne les écrit jamais ; il les voit
  // avec le plan que le client voit (le même moteur, `assetSchedule`), et sa propre fiche se reprend de la leur. Un bien
  // se reconnaît dans le registre du cabinet par sa fiche reprise (`origine` « client » + l'identifiant du bien), par
  // l'achat dont il est né (la ligne au compte 22 de cet achat, de même montant), sinon par son nom, sa valeur et sa date.
  const ficheDuClient = b => ({
    // (1.345.0) Sa famille aussi : reprise sans elle, la fiche du cabinet repartait au compte 22 (« — »), loin du 224 d'une
    // camionnette. Elle ne sert qu'à proposer la famille et son compte ; elle ne s'enregistre pas.
    libelle: txt(b.libelle), famille: txt(b.famille), valeur: num(b.valeur), residuelle: num(b.residuelle), duree: num(b.duree), methode: 'lineaire',
    tauxDegressif: null, bascule: false, dateMiseEnService: txt(b.date), dateAcquisition: txt(b.date),
    cession: b.sortie && txt(b.sortie.date) ? { date: txt(b.sortie.date), prix: num(b.sortie.prix), motif: num(b.sortie.prix) ? 'cession' : 'rebut' } : null
  });
  function biensDuClient(livre, biens, annee) {
    const y = Number(annee) || 0;
    const fiches = livre.immobilisations || [];
    const parId = new Map((livre.ecritures || []).map(e => [e.id, e]));
    // La pièce d'origine d'une fiche née d'une ligne du livre (« id#rang ») : l'achat que la ligne porte.
    const achatDe = f => { const e = f.origine && parId.get(txt(f.origine.docId).split('#')[0]); return e ? txt(e.docId) : ''; };
    const jour = fmtJour, money = v => fmtMontant(v, 'DT'), ans = n => `${String(n).replace('.', ',')} an${n >= 2 ? 's' : ''}`;
    return (biens || []).map(b => {
      const fiche = ficheDuClient(b);
      const ligne = planDuBien(fiche).find(p => p.annee === y);
      const tenue = fiches.find(f => f.origine && f.origine.source === 'client' && f.origine.docId === txt(b.id))
        || (txt(b.achat) && fiches.find(f => achatDe(f) === txt(b.achat) && Math.abs(num(f.valeur) - fiche.valeur) < 0.0005))
        || fiches.find(f => txt(f.libelle).toLowerCase() === fiche.libelle.toLowerCase() && Math.abs(num(f.valeur) - fiche.valeur) < 0.0005
          && (txt(f.dateMiseEnService) || txt(f.dateAcquisition)) === fiche.dateMiseEnService) || null;
      const ecarts = [];
      if (tenue) {
        if (Math.abs(num(tenue.valeur) - fiche.valeur) >= 0.0005) ecarts.push(`valeur ${money(num(tenue.valeur))} ici, ${money(fiche.valeur)} chez le client`);
        if (Math.abs(num(tenue.duree) - fiche.duree) >= 0.005) ecarts.push(`${ans(num(tenue.duree))} ici, ${ans(fiche.duree)} chez le client`);
        const mes = txt(tenue.dateMiseEnService) || txt(tenue.dateAcquisition);
        if (mes !== fiche.dateMiseEnService) ecarts.push(`mis en service le ${jour(mes)} ici, le ${jour(fiche.dateMiseEnService)} chez le client`);
        if (Math.abs(num(tenue.residuelle) - fiche.residuelle) >= 0.0005) ecarts.push(`valeur résiduelle ${money(num(tenue.residuelle))} ici, ${money(fiche.residuelle)} chez le client`);
        if (txt(tenue.methode) === 'degressif') ecarts.push('dégressif ici, linéaire chez le client');
        const ct = tenue.cession, cc = fiche.cession;
        if (cc && !ct) ecarts.push(`sorti le ${jour(cc.date)} chez le client${cc.prix ? ` (vendu ${money(cc.prix)})` : ''}, toujours à l'actif ici`);
        else if (ct && !cc) ecarts.push(`sorti le ${jour(ct.date)} ici, toujours à l'actif chez le client`);
        else if (ct && cc && (txt(ct.date) !== cc.date || Math.abs(num(ct.prix) - cc.prix) >= 0.0005)) ecarts.push(`sortie du ${jour(ct.date)} à ${money(num(ct.prix))} ici, du ${jour(cc.date)} à ${money(cc.prix)} chez le client`);
      }
      return { id: txt(b.id), achat: txt(b.achat), fiche, dotation: ligne ? ligne.dotation : 0,
        cumul: ligne ? ligne.cumul : round3(cumulDuBien(fiche, `${y}-12-31`)),
        sorti: !!(fiche.cession && Number(fiche.cession.date.slice(0, 4)) <= y), tenue: tenue ? tenue.id : '', ecarts,
        // Une dotation de la fiche du cabinet déjà passée : son plan ne se reprend qu'une fois l'écriture retirée (C29).
        ecrite: !!(tenue && (tenue.plan || []).some(p => p && p.ecritureId)),
        actif: fiche.dateMiseEnService <= `${y}-12-31` && !(fiche.cession && Number(fiche.cession.date.slice(0, 4)) < y) };
    }).filter(r => r.actif).sort((a, b) => a.fiche.dateMiseEnService.localeCompare(b.fiche.dateMiseEnService));
  }
  // (1.345.0) La fiche du REGISTRE qu'une ligne à créer désigne sans doute : une fiche saisie à la main (aucune ligne du
  // livre ne la porte encore), de même valeur, et une seule — deux candidates, c'est au comptable de choisir dans la
  // fenêtre, jamais à nous. Sans elle, « Créer la fiche du bien… » restait vert sous un bien déjà au registre : un clic,
  // et le four s'amortissait deux fois.
  function ficheARattacher(livre, ligne) {
    const libres = (livre.immobilisations || []).filter(f => !f.reporteDe && !(f.origine && txt(f.origine.docId))
      && Math.abs(num(f.valeur) - num(ligne && ligne.montant)) < 0.0005);
    return libres.length === 1 ? libres[0] : null;
  }
  // La ligne du livre (à créer) dont le client a déjà la fiche : la même pièce d'achat, le même montant.
  function bienDuClientPourLaLigne(livre, ligne, biens) {
    const e = (livre.ecritures || []).find(x => x.id === ligne.ecritureId);
    const achat = e ? txt(e.docId) : '';
    return (achat && (biens || []).find(b => txt(b.achat) === achat && Math.abs(num(b.valeur) - num(ligne.montant)) < 0.0005)) || null;
  }

  // Les écritures d'inventaire des immobilisations, au dernier jour de l'exercice. Une pièce par
  // bien : « 14 biens » sur une seule pièce serait équilibré et illisible, et la première question
  // du comptable devant un cumul est toujours « lequel ? ».
  function ecrituresImmobilisations(livre, annee, opts) {
    const o = opts || {};
    const y = Number(annee) || 0;
    const au = txt(o.au) || `${y}-12-31`;
    const etat = etatImmobilisations(livre, y);
    const out = [];
    etat.rows.forEach(r => {
      const f = (livre.immobilisations || []).find(x => x.id === r.id);
      if (!f) return;
      if (r.dotation && !r.ecrite && !r.couverte) {
        // (1.345.0) La dotation d'un bien SORTI dans l'exercice se date du jour de sa sortie, comme dans l'app
        // entreprise (« au 31 décembre, ou au jour de la sortie ») : datée du 31/12, après une sortie du 30/09, elle
        // laissait le 28 débiteur d'octobre à décembre — la sortie reprenait un amortissement pas encore écrit.
        const ced = r.cession && txt(r.cession.date);
        out.push({
          immoId: f.id, genre: 'dotation',
          journal: 'OD', date: ced && ced <= au ? ced : au, piece: 'DOT-' + y + '-' + f.id.slice(-4),
          libelle: `Dotation ${y} — ${f.libelle}`, source: 'inventaire',
          lignes: [
            { compte: compteDeDotation(livre, f), libelle: `Dotation ${y}`, debit: r.dotation, credit: 0 },
            { compte: txt(f.compteAmort) || compteImmo(livre, 'amortissements'), libelle: `Amortissement ${f.libelle}`, debit: 0, credit: r.dotation }
          ]
        });
      }
      if (r.reprise) {
        out.push({
          immoId: f.id, genre: 'subvention',
          journal: 'OD', date: au, piece: 'SUB-' + y + '-' + f.id.slice(-4),
          libelle: `Reprise de subvention ${y} — ${f.libelle}`, source: 'inventaire',
          lignes: [
            { compte: f.subvention.compte, libelle: 'Quote-part reprise', debit: r.reprise, credit: 0 },
            { compte: f.subvention.compteReprise, libelle: 'Reprise de subvention', debit: 0, credit: r.reprise }
          ]
        });
      }
      if (r.cession && !r.ecrite) {
        // La SORTIE d'actif seulement. Le prix de vente n'est jamais inventé : il arrive par une
        // facture ou un mouvement de banque (règle 9.0.0). L'écrire d'office au 471 laisserait un
        // compte d'attente que personne ne solde.
        const lignes = [];
        const cum = r.cumul;
        const vnc = round3(num(f.valeur) - cum);
        if (cum) lignes.push({ compte: txt(f.compteAmort) || compteImmo(livre, 'amortissements'), libelle: 'Amortissements repris', debit: cum, credit: 0 });
        if (vnc) lignes.push({ compte: compteImmo(livre, 'vncCedee'), libelle: r.cession.motif === 'rebut' ? 'Mise au rebut' : 'Valeur comptable cédée', debit: vnc, credit: 0 });
        lignes.push({ compte: txt(f.compte), libelle: f.libelle, debit: 0, credit: round3(num(f.valeur)) });
        out.push({
          immoId: f.id, genre: 'cession',
          journal: 'OD', date: r.cession.date, piece: 'SOR-' + y + '-' + f.id.slice(-4),
          libelle: `${r.cession.motif === 'rebut' ? 'Mise au rebut' : 'Sortie'} — ${f.libelle}`, source: 'inventaire', lignes
        });
      }
    });
    return out;
  }

  // (1.364.0, bout en bout 31) Un bien du registre qu'AUCUNE ligne du livre n'a fait entrer : saisi à la main ici, ou
  // repris d'une fiche que le client a saisie à la main (sans facture d'achat). Sa dotation crédite le 28 et sa sortie
  // crédite le 22 d'une valeur que le compte n'a jamais reçue : 30 000 DT créditeurs au bilan, sur une camionnette
  // revendue. On propose son entrée, au brouillard : la valeur au compte du bien, les amortissements des exercices
  // finis avant ce jour, le reste au report à nouveau — ce que l'application du client écrit de son côté. Rien ne se
  // propose si une ligne débite déjà ce compte de cette valeur, ou si l'entrée est déjà passée.
  function entreesManquantes(livre, annee, biens) {
    const y = Number(annee) || 0, debut = `${y}-01-01`, fin = `${y}-12-31`;
    const ecritures = (livre.ecritures || []).filter(e => e && e.statut !== 'contrepassee');
    const parId = new Set(ecritures.map(e => e.id));
    const out = [];
    (livre.immobilisations || []).forEach(f => {
      const mes = txt(f.dateMiseEnService) || txt(f.dateAcquisition), valeur = round3(num(f.valeur));
      // (1.364.1) « Repris de N-1 » dit que les à-nouveaux portent déjà le bien — sauf celui que le client a fait
      // entrer CETTE année, après coup : aucun à-nouveau ne le porte, son entrée s'écrit ici.
      const tard = entreeTardive(livre, f);
      if (!f || (f.reporteDe && !(tard >= debut && tard <= fin)) || !valeur || !mes || mes > fin) return;
      if (f.origine && parId.has(txt(f.origine.docId).split('#')[0])) return;
      const compte = txt(f.compte) || compteImmo(livre, 'immobilisations'), piece = 'ENT-' + txt(f.id).slice(-4);
      if (ecritures.some(e => txt(e.piece) === piece || (e.lignes || []).some(l => txt(l.compte) === compte && Math.abs(num(l.debit) - valeur) < 0.0005))) return;
      const b = f.origine && f.origine.source === 'client' ? (biens || []).find(x => txt(x.id) === txt(f.origine.docId)) : null;
      if (b && txt(b.achat)) return;
      const date = [mes, txt(b && b.entree), debut].sort().pop();
      if (date > fin) return;   // entré dans les livres après cet exercice : son entrée s'écrit dans le sien
      const anterieurs = date.slice(0, 4) > mes.slice(0, 4) ? round3(cumulDuBien(f, `${Number(date.slice(0, 4)) - 1}-12-31`)) : 0;
      const ran = compteDuDossier(livre, 'reportANouveau').compte;   // le compte du client (DEFAULT_ACCOUNTS.reportANouveau) : deux chemins, un chiffre
      const lignes = [{ compte, libelle: `Entrée — ${f.libelle}`, debit: valeur, credit: 0 }];
      if (anterieurs) lignes.push({ compte: txt(f.compteAmort) || compteImmo(livre, 'amortissements'), libelle: 'Amortissements antérieurs', debit: 0, credit: anterieurs });
      // (1.390.112, revue du 30/11, CABPAIE-14) Un bien ACQUIS dans l'exercice n'est pas une reprise : le report à nouveau
      // ne l'a jamais payé. Sa contrepartie se CHOISIT (fournisseur, banque, caisse, associé) ; on propose le fournisseur
      // d'immobilisations (404), que le règlement soldera. Un bien d'un exercice passé garde le report à nouveau.
      const acquis = mes >= debut;
      if (round3(valeur - anterieurs)) lignes.push(acquis
        ? { compte: compteAuPlan(livre, '404'), libelle: `Acquisition — ${f.libelle}`, debit: 0, credit: round3(valeur - anterieurs) }
        : { compte: ran, libelle: 'Bien entré sans facture d\'achat', debit: 0, credit: round3(valeur - anterieurs) });
      out.push({ immoId: f.id, bien: txt(f.libelle), compte, valeur, journal: 'OD', date, piece, libelle: `Entrée — ${f.libelle} (saisie à la main)`, source: 'inventaire', lignes, ...(acquis ? { aChoisir: true } : {}) });
    });
    return out;
  }

  // ---------- l'inventaire de stock (9.7.0) ----------
  //
  // Inventaire INTERMITTENT : on compte ce qui reste au dernier jour, et la variation devient une
  // écriture. C'est ce que fait un cabinet pour un dossier qui n'a aucun logiciel de stock — et
  // c'est le seul cas qui existe ici, puisqu'un dossier SkanFact tient déjà son stock (4.0.0).

  function inventaireValide(inv) {
    const i = inv || {};
    const motifs = (Array.isArray(i.refus) ? i.refus : []).map(r => r.motif);
    if (!estUnJour(txt(i.date))) motifs.push('La date de l\'inventaire manque : c\'est le dernier jour de l\'exercice.');
    const lignes = Array.isArray(i.lignes) ? i.lignes : [];
    if (!lignes.length) motifs.push('Un inventaire sans une seule ligne ne dit pas « le stock est vide », il dit « rien n\'a été compté ».');
    lignes.forEach((l, k) => {
      if (!txt(l.libelle)) motifs.push(`Ligne ${k + 1} : la désignation manque.`);
      if (num(l.quantite) < 0) motifs.push(`Ligne ${k + 1} : une quantité négative ne s\'inventorie pas.`);
      if (num(l.cout) < 0) motifs.push(`Ligne ${k + 1} : un coût unitaire négatif n\'existe pas.`);
      // (1.319.0) Une ligne peut dire sa valeur : celle du coût moyen exact du SkanFact du client, dont le coût unitaire
      // n'est que l'arrondi au millime. Elle doit rester la quantité fois ce coût, à l'arrondi près.
      if (aUneValeur(l) && !valeurTenue(l)) {
        motifs.push(`Ligne ${k + 1} : la valeur ${fmtMontant(num(l.valeur))} n\'est pas la quantité fois le coût unitaire (${fmtMontant(num(l.quantite) * num(l.cout))}).`);
      }
    });
    // (1.387.9, issue 10, CABPAIE-35) Les refus se lisent dans l'ordre des lignes : ceux de la lecture (une quantité
    // illisible) passaient tous avant ceux du contrôle (une désignation qui manque) — « ligne 2, ligne 4, ligne 3 ».
    const rang = m => { const x = /^Ligne (\d+)\b/.exec(m); return x ? Number(x[1]) : 0; };
    const ranges = motifs.map((m, k) => [rang(m), k, m]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
    return { ok: !ranges.length, motifs: ranges };
  }

  // 10.10.0 (C-16) — les lignes COLLÉES depuis un tableur, lues ici et pas dans l'écran. Une
  // quantité restée en texte (« douze ») devenait 0 en silence : la ligne comptait dans « 3 lignes
  // comptées », n'apportait rien à la valeur, et la variation de stock qui entre au résultat était
  // fausse de cette ligne — c'est très exactement « rien n'a été compté » dit sous la forme « le stock
  // est vide », la phrase que l'écran interdit deux lignes plus haut. Une cellule illisible est
  // REFUSÉE en nommant la ligne et ce qui y est écrit ; une cellule vide aussi, sauf un coût vide
  // (un article reçu gratuitement se compte à zéro, et ça se voit sur la ligne).
  function nombreStrict(v) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return null;
    if (!/^[+\-\u2212]?[\d\s\u00a0\u202f.,]+$/.test(t) || !/\d/.test(t)) return NaN;
    return nombreDepuisCsv(t);
  }
  // (1.319.0) La valeur d'une ligne, quand elle est dite : jamais négative, et à moins d'un demi-millime par unité de la
  // quantité fois le coût unitaire (le coût moyen arrondi au millime), plus le millime de l'arrondi de la valeur elle-même.
  const aUneValeur = l => l != null && l.valeur != null && l.valeur !== '';
  const valeurTenue = l => num(l.valeur) >= 0 && Math.abs(num(l.valeur) - num(l.quantite) * num(l.cout)) <= Math.abs(num(l.quantite)) * 0.0005 + 0.001 + 1e-9;
  const valeurDeLigne = l => (aUneValeur(l) ? round3(num(l.valeur)) : round3(num(l.quantite) * num(l.cout)));
  function lignesInventaireDepuisTexte(texte) {
    const lignes = [], refus = [];
    String(texte || '').split(/\r?\n/).forEach((brut, k) => {
      // (1.319.0) Seule la fin de la ligne se nettoie : une tabulation de tête est la case vide de la référence. Rognée,
      // elle décalait les colonnes d'une ligne à cinq cases (la désignation devenait la référence, la quantité le nom).
      const l = brut.replace(/[\t; \u00a0]+$/, '');
      if (!l.trim()) return;
      const p = l.split(/\t|;/).map(x => x.trim());
      // Quatre colonnes attendues ; avec trois, la référence manque — le cas le plus courant d'un
      // tableur qui n'en tient pas.
      // (1.319.0) Une cinquième colonne, la valeur de la ligne (l'état du stock d'un client SkanFact la porte).
      const [ref, libelle, q, c, v] = p.length >= 4 ? p : ['', p[0], p[1], p[2]];
      const quantite = nombreStrict(q), cout = nombreStrict(c), valeur = v == null ? null : nombreStrict(v);
      const n = k + 1;
      if (quantite === null) refus.push({ ligne: n, motif: `Ligne ${n} (${libelle || ref || '?'}) : la quantité manque.` });
      else if (Number.isNaN(quantite)) refus.push({ ligne: n, motif: `Ligne ${n} (${libelle || ref || '?'}) : « ${q} » n'est pas une quantité. Écris-la en chiffres.` });
      if (Number.isNaN(cout)) refus.push({ ligne: n, motif: `Ligne ${n} (${libelle || ref || '?'}) : « ${c} » n'est pas un coût unitaire. Écris-le en chiffres.` });
      // (1.390.94, revue du 30/11, CALCC-10) Un coût au-delà du millime est REFUSÉ, pas arrondi en silence : l'aperçu
      // annonçait 2 450,321 et l'inventaire enregistré gardait 2 450,320 (245,0321 devenu 245,032).
      else if (cout !== null && /[.,]\d{4,}$/.test(String(c || '').replace(/\s/g, ''))) refus.push({ ligne: n, motif: `Ligne ${n} (${libelle || ref || '?'}) : « ${c} » a plus de trois décimales ; un coût se dit au millime.` });
      if (Number.isNaN(valeur)) refus.push({ ligne: n, motif: `Ligne ${n} (${libelle || ref || '?'}) : « ${v} » n'est pas une valeur. Écris-la en chiffres.` });
      lignes.push({ ref: ref || '', libelle: libelle || '', quantite: Number.isNaN(quantite) || quantite === null ? 0 : quantite, cout: Number.isNaN(cout) || cout === null ? 0 : cout,
        ...(valeur === null || Number.isNaN(valeur) ? {} : { valeur }) });
    });
    return { lignes, refus };
  }

  const totalInventaire = inv => round3(((inv && inv.lignes) || [])
    .reduce((s, l) => s + valeurDeLigne(l), 0));

  function poserInventaire(livre, inv, qui, quand) {
    const v = inventaireValide(inv);
    if (!v.ok) return { ok: false, motif: v.motifs[0], motifs: v.motifs };
    livre.inventaires = Array.isArray(livre.inventaires) ? livre.inventaires : [];
    const annee = Number(String(inv.date).slice(0, 4));
    const avant = livre.inventaires.find(x => Number(String(x.date).slice(0, 4)) === annee);
    if (avant && avant.ecritureId) {
      // Le geste qui débloque dépend de l'écriture (10.12.0) : un brouillard se supprime, il ne se
      // contre-passe pas — la même porte que la paie et les dotations.
      return { ok: false, motif: `L'inventaire de ${annee} est déjà passé en écriture (la variation de stock) : ${gesteQuiLibere(livre, avant.ecritureId)}, puis refais-le.` };
    }
    const obj = {
      id: avant ? avant.id : 'inv_' + annee + '_' + String(quand || 0).toString(36),
      date: txt(inv.date),
      lignes: (inv.lignes || []).map(l => ({
        ref: txt(l.ref), libelle: txt(l.libelle),
        quantite: num(l.quantite), cout: round3(num(l.cout)),
        valeur: valeurDeLigne(l), ...(aUneValeur(l) ? { valeurDite: true } : {})
      })),
      total: totalInventaire(inv),
      compte: txt(inv.compte) || compteImmo(livre, 'stocks'),
      saisiLe: Number(quand) || 0, par: txt(qui),
      ecritureId: (avant && avant.ecritureId) || ''
    };
    livre.inventaires = livre.inventaires.filter(x => x !== avant).concat([obj]);
    trace(livre, qui, avant ? 'inventaire refait' : 'inventaire saisi', String(annee), quand);
    return { ok: true, inventaire: obj };
  }

  // La variation de stock : ce que le compte de stock portait à l'ouverture contre ce qu'on vient
  // de compter. Le stock AUGMENTE → on débite le stock et on crédite la variation (c'est une charge
  // en moins) ; il DIMINUE → l'inverse. Une variation nulle ne produit aucune écriture : une pièce
  // à zéro dans un journal n'apprend rien et se relit dix fois.
  function variationDeStock(livre, annee) {
    const y = Number(annee) || 0;
    const inv = (livre.inventaires || []).find(x => Number(String(x.date).slice(0, 4)) === y);
    if (!inv) return { ok: false, motif: `Aucun inventaire saisi pour ${y}.` };
    const cStock = txt(inv.compte) || compteImmo(livre, 'stocks');
    const cVar = compteImmo(livre, 'variationStocks');
    const lecteur = txt(inv.compte) ? null : lecteurDuRole(livre, 'stocks');
    const m = mouvementCompte(livre, lecteur ? lecteur.debut : cStock, livre.exercice.du, inv.date, e => e.id === inv.ecritureId, lecteur && lecteur.lit);
    const initial = round3(m.debit - m.credit);
    const final = round3(inv.total);
    const ecart = round3(final - initial);
    if (!ecart) {
      return { ok: true, ecart: 0, initial, final, ecriture: null, motif: 'Le stock compté est exactement celui des comptes : aucune écriture à passer.' };
    }
    const lignes = ecart > 0
      ? [{ compte: cStock, libelle: `Stock au ${inv.date}`, debit: ecart, credit: 0 },
        { compte: cVar, libelle: 'Variation de stock', debit: 0, credit: ecart }]
      : [{ compte: cVar, libelle: 'Variation de stock', debit: -ecart, credit: 0 },
        { compte: cStock, libelle: `Stock au ${inv.date}`, debit: 0, credit: -ecart }];
    return {
      ok: true, ecart, initial, final,
      ecriture: {
        journal: 'OD', date: inv.date, piece: 'STK-' + y,
        libelle: `Variation de stock ${y}`, source: 'inventaire', lignes
      }
    };
  }

  // (1.320.0) Les FACTURES NON PARVENUES d'un état du stock envoyé par le client : ce qu'il a reçu sans facture à la date
  // de l'état est dans son stock compté, mais sa charge n'est dans aucun livre ; sans elle, le bénéfice de l'année est trop
  // haut. Elle devient une charge de l'exercice : 607 au débit pour le total hors taxes, 408 au crédit, une ligne par
  // fournisseur. Au jour de l'état, au brouillard : le comptable la relit (le compte de charge se change), la valide, puis
  // l'extourne au 1er janvier, quand la vraie facture prend sa place. La TVA de ces factures n'y est pas (À VÉRIFIER avec
  // un comptable : un compte de TVA à régulariser, ou rien).
  const COMPTES_FNP = { charge: '607', fournisseurs: '408' };
  function ecritureFacturesNonParvenues(etat, annee) {
    const sf = (etat && etat.sansFacture) || {};
    const recs = (Array.isArray(sf.receptions) ? sf.receptions : []).filter(r => round3(num(r.ht)) > 0);
    if (!recs.length) return { ok: false, motif: 'Le client n\'a rien reçu sans facture à cette date : il n\'y a pas de facture non parvenue à passer.' };
    const date = txt(etat.date);
    const jour = date.split('-').reverse().join('/');
    if (date.slice(0, 4) !== String(annee)) return { ok: false, motif: `L'état du ${jour} n'est pas de l'exercice ${annee}.` };
    const parFournisseur = new Map();
    recs.forEach(r => {
      const f = txt(r.fournisseur) || 'Fournisseur';
      parFournisseur.set(f, round3((parFournisseur.get(f) || 0) + round3(num(r.ht))));
    });
    const total = round3([...parFournisseur.values()].reduce((a, x) => a + x, 0));
    const lignes = [{ compte: COMPTES_FNP.charge, libelle: `Reçu sans facture au ${jour}`, debit: total, credit: 0 }]
      .concat([...parFournisseur].map(([f, m]) => ({ compte: COMPTES_FNP.fournisseurs, libelle: `Facture non parvenue — ${f}`, debit: 0, credit: m })));
    return {
      ok: true, total, receptions: recs.length,
      ecriture: { journal: 'OD', date, piece: 'FNP-' + annee, libelle: `Factures non parvenues au ${jour}`, source: 'inventaire', lignes }
    };
  }

  // (1.321.0) La PROVISION d'une créance douteuse, d'après l'état des impayés envoyé par le client : la dotation au débit
  // (6817), la provision au crédit (491), du montant hors taxes que le comptable retient — au plus ce qui reste dû hors
  // taxes —, au dernier jour de l'exercice. Elle ne s'extourne pas : elle se reprend quand le risque disparaît. Les comptes
  // sont À VÉRIFIER avec un comptable (plan tunisien), comme le reclassement en 416 (clients douteux), qui ne se fait pas ici.
  // (1.322.0) LA PROVISION POUR GARANTIES : les réparations que le client fera gratuitement sur ce qu'il a déjà vendu, sous
  // garantie au jour de l'état (le dernier jour de l'exercice). Le montant, c'est le comptable qui le juge (ce que coûtent
  // d'habitude ces réparations) : rien n'est proposé, aucun taux inventé. Au plus ce que ces appareils ont été vendus hors
  // taxes : au-delà, c'est une faute de frappe. À VÉRIFIER avec un comptable : 6815 / 1512.
  const COMPTES_PROVISION_GARANTIES = { dotation: '6815', provision: '1512' };
  function ecritureProvisionGaranties(etat, montant, annee) {
    const e = etat || {};
    if (!(Number(num(e.nombre)) > 0)) return { ok: false, motif: 'Aucun appareil n\'est sous garantie à cette date : il n\'y a pas de provision à passer.' };
    const date = txt(e.date), jour = date.split('-').reverse().join('/');
    if (String(annee) !== date.slice(0, 4)) return { ok: false, motif: `L'état du ${jour} n'est pas de l'exercice ${annee}.` };
    const saisi = String(montant == null ? '' : montant).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
    const m = round3(num(saisi));
    if (!(m > 0)) return { ok: false, motif: 'Le montant de la provision manque : écris ce que tu retiens.' };
    const plafond = round3(num(e.ht));
    if (plafond > 0 && round3(m - plafond) > 0) return { ok: false, motif: `Une provision pour garanties ne dépasse pas ce que ces appareils ont été vendus hors taxes (${fmtMontant(plafond)}).` };
    const libelle = `Provision pour garanties au ${jour}`;
    return {
      ok: true, montant: m,
      ecriture: { journal: 'OD', date, piece: `PROV-GAR-${annee}`, libelle, source: 'inventaire', lignes: [
        { compte: COMPTES_PROVISION_GARANTIES.dotation, libelle, debit: m, credit: 0 },
        { compte: COMPTES_PROVISION_GARANTIES.provision, libelle, debit: 0, credit: m }] }
    };
  }
  const COMPTES_PROVISION = { dotation: '6817', provision: '491' };
  function ecritureProvisionCreance(ligne, montant, au) {
    const m = round3(num(String(montant == null ? '' : montant).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')));
    // (1.390.497) Une facture d'avant SkanFact dont personne n'a dit le hors taxes : ce qui reste dû toutes taxes est la seule borne connue.
    const htInconnu = !ligne || ligne.resteHT == null || ligne.resteHT === '', plafond = round3(num(htInconnu ? ligne && ligne.resteTTC : ligne.resteHT));
    if (!(m > 0)) return { ok: false, motif: 'Le montant de la provision manque : écris ce que tu retiens, hors taxes.' };
    if (plafond > 0 && m > plafond + 0.0005) return { ok: false, motif: `Une provision ne dépasse pas ce qui reste dû ${htInconnu ? 'toutes' : 'hors'} taxes (${fmtMontant(plafond)}).` };
    const date = txt(au);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, motif: 'Le dernier jour de l\'exercice manque.' };
    const numero = txt(ligne && ligne.numero), client = txt(ligne && ligne.client);
    const libelle = `Provision — ${numero}${client ? ` (${client})` : ''}`;
    return {
      ok: true, montant: m,
      ecriture: { journal: 'OD', date, piece: 'PROV-' + numero, libelle, source: 'inventaire', lignes: [
        { compte: COMPTES_PROVISION.dotation, libelle, debit: m, credit: 0 },
        { compte: COMPTES_PROVISION.provision, libelle, debit: 0, credit: m }] }
    };
  }

  // ---------- la clôture d'exercice (9.8.0) ----------
  //
  // Ce que cette section fait : les écritures d'inventaire guidées, les contrôles avant clôture,
  // la clôture elle-même (définitive, tracée, réouvrable contre un motif), les à-nouveaux
  // EXPLICITES de l'exercice suivant, et les états financiers.
  //
  // Ce qu'elle ne fait PAS, et l'écran le dit : la liasse fiscale. Les états sont DÉDUITS de la
  // balance, rubrique par rubrique. Confondre les deux ferait promettre ce que la 10.0.0 seule
  // livrera, et une liasse est le document où une erreur coûte le plus cher.

  // Les guides d'inventaire LIVRÉS. Ils désignent des RÔLES quand le rôle existe, et laissent le
  // compte à choisir quand il n'existe pas : la liste exacte et les comptes de provisions par
  // nature sont une question au comptable (SPEC-UI-CAB-040). Chacun dit s'il s'EXTOURNE.
  const GUIDES_INVENTAIRE = [
    { id: 'cca', nom: 'Charge constatée d\'avance', extourne: true,
      aide: 'La part de charge qui appartient à l\'exercice suivant. Elle s\'extourne au 1er janvier.',
      debit: { compte: '', libelle: 'Charges constatées d\'avance (47…)' }, credit: { role: '', libelle: 'Le compte de charge d\'origine' } },
    { id: 'pca', nom: 'Produit constaté d\'avance', extourne: true,
      aide: 'La part de produit qui appartient à l\'exercice suivant.',
      debit: { role: '', libelle: 'Le compte de produit d\'origine' }, credit: { compte: '', libelle: 'Produits constatés d\'avance (47…)' } },
    { id: 'fnp', nom: 'Facture non parvenue', extourne: true,
      aide: 'Une charge engagée dont la facture n\'est pas arrivée.',
      debit: { role: '', libelle: 'Le compte de charge' }, credit: { compte: '', libelle: 'Fournisseurs — factures non parvenues (408)' } },
    { id: 'fae', nom: 'Facture à établir', extourne: true,
      aide: 'Un produit acquis dont la facture n\'est pas encore émise.',
      debit: { compte: '', libelle: 'Clients — factures à établir (418)' }, credit: { role: '', libelle: 'Le compte de produit' } },
    { id: 'provision', nom: 'Provision', extourne: false,
      aide: 'Une charge probable. Elle ne s\'extourne pas : elle se reprend quand le risque disparaît. Les comptes par nature sont À VÉRIFIER\u2060.',
      debit: { role: '', libelle: 'La dotation aux provisions (68…)' }, credit: { compte: '', libelle: 'La provision (15… ou 49…)' } }
  ];

  // Les contrôles AVANT clôture. Ils ne bloquent JAMAIS (règle 6.0.0) : un exercice clôturé avec
  // trois manques signalés vaut mieux qu'un exercice jamais clôturé parce que l'application faisait
  // la difficile. Chacun dit un GESTE, pas un constat.
  function controlesCloture(livre, opts) {
    const o = opts || {};
    const du = livre.exercice.du, au = livre.exercice.au;
    const out = [];
    const dedans = e => e.date >= du && e.date <= au && e.statut !== 'contrepassee';

    const brouillards = (livre.ecritures || []).filter(e => e.statut === 'brouillard' && dedans(e));
    out.push({
      id: 'brouillard', ok: !brouillards.length,
      detail: brouillards.length
        ? `${plFr(brouillards.length, 'pièce')} encore en brouillard : ${brouillards.length > 1 ? 'elles n\'entrent dans aucun état. Valide-les ou supprime-les' : 'elle n\'entre dans aucun état. Valide-la ou supprime-la'} avant de clôturer.`
        : ''
    });

    const lecAttente = lecteurDuRole(livre, 'attente'), attente = mouvementCompte(livre, lecAttente.debut, du, au, null, lecAttente.lit);
    const solde471 = round3(attente.debit - attente.credit);
    out.push({
      id: 'attente', ok: solde471 === 0,
      detail: solde471 ? `Le compte d'attente porte encore ${fmtMontant(solde471, 'DT')} : une pièce est rangée nulle part. Ventile-la avant la clôture.` : ''
    });

    // La TVA de chaque mois de l'exercice a-t-elle sa déclaration préparée ? On ne réclame pas le
    // mois en cours ni un mois sans la moindre écriture : on ne réclame pas le néant (6.8.0).
    // 10.12.0 — l'à-nouveau n'est pas l'activité d'un mois : un dossier repris le 1er janvier se
    // voyait réclamer la TVA de janvier pour sa seule balance d'ouverture — le néant, encore (6.8.0).
    const moisAvecEcritures = [...new Set((livre.ecritures || []).filter(e => dedans(e) && e.journal !== 'AN').map(e => String(e.date).slice(0, 7)))].sort();
    const declarees = new Set((livre.declarations || []).map(d => d.periode));
    // (1.378.5, issue 9 CABDECLARER-24) Le mois en cours ne se réclame pas — le commentaire le disait, le code non :
    // le 16 novembre, « 1 mois sans déclaration préparée (novembre) » sur un mois qui n'est pas fini. L'appelant
    // donne le jour ; sans lui (un essai du moteur), rien n'est écarté.
    const moisEnCours = String(o.aujourdhui || '').slice(0, 7);
    const sansDecl = moisAvecEcritures.filter(m => !declarees.has(m) && !(moisEnCours && m >= moisEnCours));
    out.push({
      id: 'tva', ok: !sansDecl.length,
      detail: sansDecl.length
        ? `${sansDecl.length} mois sans déclaration préparée (${sansDecl.slice(0, 4).map(fmtMois).join(', ')}${sansDecl.length > 4 ? '…' : ''}). Prépare-les dans l'onglet Déclaration.`
        : ''
    });

    // 10.14.1 (CA-02) — une déclaration préparée ou DÉPOSÉE se confronte au livre d'AUJOURD'HUI. Le
    // contrôle ci-dessus ne regardait que l'EXISTENCE d'une déclaration : un exercice rouvert pour une
    // vente de décembre oubliée se reclôturait avec « ok », pendant que le dépôt au fisc portait 190 de
    // TVA collectée et le livre 285. La même fonction que l'onglet Déclaration (`ecartDeclaration`,
    // 10.14.0) dit l'écart ; une déposée demande une rectificative (À VÉRIFIER), une préparée se refait.
    // Ça ne bloque pas (règle 6.0.0) : ça se NOMME, mois par mois.
    const lecture = comptesDeLaDeclaration(livre), calculees = new Map();
    const calculer = m => { if (!calculees.has(m)) calculees.set(m, declarationMensuelle(livre, m, { lecture })); return calculees.get(m); };
    const perimees = (livre.declarations || [])
      .filter(dd => dd && dd.type === 'mensuelle' && dd.cases && dd.periode >= String(du).slice(0, 7) && dd.periode <= String(au).slice(0, 7))
      .map(dd => {
        let ecart = [], ad = null;
        // (1.390.394, N49) Ce qui est arrivé à un mois après son dépôt, et qu'un autre dépôt a déjà déclaré, n'attend plus rien.
        try { const c = calculer(dd.periode); ad = c.apresDepot; ecart = ad && !ad.reste ? [] : c.ecart; } catch (_) { ecart = []; }
        return { dd, ecart, ou: (ad && ad.ou) || '', ad, deposee: !!(dd.deposee && dd.deposee.le) };
      })
      .filter(x => x.ecart.length)
      .sort((a, b) => String(a.dd.periode).localeCompare(String(b.dd.periode)));
    const deposees0 = perimees.filter(x => x.deposee), preparees = perimees.filter(x => !x.deposee);
    // (1.390.285, essai B n° 110) Un écart sur un mois où RIEN n'a été saisi ni validé depuis le dépôt ne vient pas
    // d'une saisie : il vient du calcul (une case ajoutée depuis, la TFP du 1.390.243). L'écran le dit, au lieu de
    // laisser croire qu'une pièce a changé un mois déclaré.
    const touchApres = x => {
      const fin = Date.parse(String(x.dd.deposee.le).slice(0, 10) + 'T23:59:59Z');
      if (!Number.isFinite(fin)) return true;
      return (livre.ecritures || []).some(e => String(e.date).slice(0, 7) === x.dd.periode && e.journal !== 'AN' && (!x.dd.ecritureId || e.id !== x.dd.ecritureId)
        && (e.statut === 'brouillard' || Number(e.valideeLe) > fin));
    };
    const parCalcul = deposees0.filter(x => !touchApres(x)), deposees = deposees0.filter(x => touchApres(x));
    // (1.378.5, CABDECLARER-24) Un mois DÉPOSÉ dont l'écriture de déclaration n'est pas au livre : le compte de TVA
    // collectée reste chargé, et ce contrôle disait « rien à signaler ». Il se nomme, mois par mois.
    const sansEcriture = (livre.declarations || [])
      .filter(dd => dd && dd.type === 'mensuelle' && dd.deposee && dd.deposee.le && dd.periode >= String(du).slice(0, 7) && dd.periode <= String(au).slice(0, 7))
      .filter(dd => { try { const c = calculer(dd.periode); return !c.ecritureExistante && !c.rienAEcrire; } catch (_) { return false; } })
      .map(dd => dd.periode).sort();
    const moisDe = xs => xs.slice(0, 3).map(x => `${fmtMois(x.dd.periode)} (${phraseEcartDeclaration(x.ecart.slice(0, 1))})`).join(', ') + (xs.length > 3 ? '…' : '');
    out.push({
      id: 'declarations', ok: !perimees.length && !sansEcriture.length,
      detail: [
        sansEcriture.length ? `${plFr(sansEcriture.length, 'mois déposé n\'a pas son écriture de déclaration', 'mois déposés n\'ont pas leur écriture de déclaration')} au livre : ${sansEcriture.slice(0, 4).map(fmtMois).join(', ')}${sansEcriture.length > 4 ? '…' : ''}. Écris-la dans l'onglet Déclaration.` : '',
        deposees.length ? `${plFr(deposees.length, 'déclaration déposée ne correspond', 'déclarations déposées ne correspondent')} plus au livre : ${moisDe(deposees)}. ${deposees.every(x => x.ou) ? `La différence se déclare ${deposees.every(x => x.ou === deposees[0].ou) ? `en ${fmtMois(deposees[0].ou)}, le premier mois pas encore déposé` : 'dans le premier mois pas encore déposé après chacun'}, sur une ligne à part — À VÉRIFIER\u2060 avec le client : une déclaration rectificative à la place.` : deposees.every(x => x.ad && x.ad.attend) ? `La différence se déclare ${enQuelMois(deposees[0].ad)} — À VÉRIFIER\u2060 avec le client : une déclaration rectificative à la place.` : 'Une déclaration rectificative est à déposer — À VÉRIFIER\u2060 avec le client.'}` : '',
        parCalcul.length ? `${plFr(parCalcul.length, 'déclaration déposée diffère', 'déclarations déposées diffèrent')} du calcul d'aujourd'hui sans qu'aucune pièce du mois n'ait été saisie ni validée depuis le dépôt : ${moisDe(parCalcul)}. L'écart vient d'une règle de calcul ajoutée depuis, pas d'une saisie : compare avec le formulaire déposé avant de rectifier — À VÉRIFIER\u2060 avec le client.` : '',
        preparees.length ? `${plFr(preparees.length, 'déclaration préparée est périmée', 'déclarations préparées sont périmées')} : ${moisDe(preparees)}. Refais-les dans l'onglet Déclaration.` : ''
      ].filter(Boolean).join(' ')
    });

    // La balance des tiers : un compte client CRÉDITEUR ou un fournisseur DÉBITEUR n'est pas une
    // faute en soi (acompte, avoir), mais c'est ce qu'un réviseur regarde en premier.
    const lignes = lignesDuLivre(livre, { du, au });
    const bal = balanceDepuisLignes(lignes, soldesDepuisOuverture(livre));
    const anormaux = bal.rows.filter(r =>
      (String(r.account).startsWith(txt(o.compteClients) || '411') && r.solde < -0.001)
      || (String(r.account).startsWith(txt(o.compteFournisseurs) || '401') && r.solde > 0.001));
    // (1.390.286, essai A) Le personnel qui doit de l'argent à l'entreprise (425, 3 709,921 DT chez Amira) ne se signalait
    // nulle part : une avance à retenir sur les salaires, ou une paie dont le net n'est pas écrit.
    // (1.390.396, N43) Le compte de SkanFact et celui du dossier sont le même personnel : 24 994,113 DT s'annonçaient pour 150,000.
    const pers = lecteurDuRole(livre, 'personnel'), nomPers = compteDuDossier(livre, 'personnel'), parPers = new Map();
    bal.rows.filter(r => pers.lit(r.account)).forEach(r => { const k = String(r.account) === nomPers.defaut ? nomPers.compte : String(r.account); parPers.set(k, round3((parPers.get(k) || 0) + r.solde)); });
    const avancesPersonnel = round3([...parPers.values()].filter(v => v > 0.001).reduce((t, v) => t + v, 0));
    // (1.390.396, N33 et N43) Deux comptes d'un même rôle face à face : le contrôle disait « rien à signaler » pendant que le
    // bilan comptait la même somme de chaque côté.
    const paires = comptesFaceAFace(livre, au);
    out.push({ id: 'comptes', ok: !paires.length, paires, detail: phraseFaceAFace(paires) });
    out.push({
      id: 'tiers', ok: !anormaux.length && !avancesPersonnel,
      detail: [anormaux.length
        ? `${plFr(anormaux.length, 'compte')} de tiers au solde inversé (${anormaux.slice(0, 3).map(r => r.account).join(', ')}). Un acompte l'explique ; une pièce oubliée aussi.`
        : '',
      avancesPersonnel ? `Le personnel doit ${fmtMontant(avancesPersonnel, 'DT')} à l'entreprise (${nomPers.compte}) : des avances à retenir sur les salaires, ou une paie dont le net n'est pas écrit.` : ''
      ].filter(Boolean).join(' ')
    });

    // Les dotations de l'exercice sont-elles passées ? C'est le contrôle qui relie la 9.7.0 à la
    // clôture : sans dotation, le résultat est faux de tout l'amortissement de l'année.
    const etatImmo = etatImmobilisations(livre, Number(String(au).slice(0, 4)));
    // (1.390.89, revue du 30/11, CALCC-9) Une ligne au compte d'immobilisation SANS fiche ne s'amortit nulle part : le
    // contrôle cochait « rien à signaler » pendant que l'onglet Immobilisations le disait. Même fonction que l'onglet.
    const sansFiche = immobilisationsACreer(livre, Number(String(au).slice(0, 4)));
    out.push({
      id: 'dotations', ok: !etatImmo.aEcrire && !sansFiche.length,
      detail: [
        etatImmo.aEcrire ? `${plFr(etatImmo.aEcrire, 'bien')} dont la dotation n'est pas passée : le résultat est faux de ce montant.` : '',
        sansFiche.length ? `${plFr(sansFiche.length, 'ligne')} au compte d'immobilisation sans fiche : ${sansFiche.length > 1 ? 'ces biens ne s\'amortissent' : 'ce bien ne s\'amortit'} nulle part, le résultat est trop fort de ${sansFiche.length > 1 ? 'leur' : 'sa'} dotation.` : ''
      ].filter(Boolean).join(' ') + (etatImmo.aEcrire || sansFiche.length ? ' Onglet Immobilisations.' : '')
    });

    // 10.10.0 (C-10) — le tableau d'amortissement et le compte 28 se RAPPROCHENT, comme la balance
    // auxiliaire se confronte à son collectif (9.8.8). Reprendre un parc déjà amorti en posant la
    // date de reprise au lieu de la vraie date de mise en service le faisait repartir de zéro :
    // « cumul au 01/01 : 0,000 DT » en face d'un 28 qui portait 12 945 DT, et rien ne le disait. Le
    // contrôle ne vaut que si le cabinet TIENT le parc (au moins une fiche) : les biens d'un client
    // sur SkanFact vivent dans son application, pas ici, et un 28 sans fiche n'est pas une faute.
    // Ce qu'on attend : le cumul de fin pour un bien dont la dotation est passée, le cumul
    // d'ouverture sinon — et rien pour un bien sorti par une cession écrite.
    if ((livre.immobilisations || []).length) {
      const attendu = round3(etatImmo.rows.reduce((t, r) => t + (r.cession && r.ecrite ? 0 : r.ecrite ? r.cumul : r.ouverture), 0));
      const pref = lecteurDuRole(livre, 'amortissements').debut;
      const porte = round3(-bal.rows.filter(r => String(r.account).startsWith(pref)).reduce((t, r) => t + r.solde, 0));
      const ecart = round3(porte - attendu);
      // (1.390.396, N48) Le cumul repris d'un autre logiciel s'arrondit une fois, le tableau année par année : 93 535,317 contre
      // 93 535,316, « à voir » pour toujours, sans rien à y faire. Un millime au plus par bien repris et par exercice passé.
      const an = Number(String(au).slice(0, 4)), marge = etatImmo.rows.reduce((t, r) => t + (r.ouverture ? Math.max(0, an - Number(String(r.date).slice(0, 4))) : 0), 0) / 1000;
      const ok = Math.abs(ecart) < marge + 0.0005;
      out.push({
        id: 'amortissements', ok, attendu, porte, ecart,
        detail: ok ? (ecart ? `Écart de ${fmtMontant(ecart, 'DT')} : l'arrondi au millime des amortissements repris. Rien à corriger.` : '') : `Le compte ${pref} porte ${fmtMontant(porte, 'DT')} d'amortissements, le tableau des biens en justifie ${fmtMontant(attendu, 'DT')} (écart ${fmtMontant(ecart, 'DT')}). Un bien repris doit porter sa VRAIE date de mise en service : c'est elle qui reconstitue ce qui a déjà été amorti.`
      });
    }

    out.push({
      id: 'equilibre', ok: bal.ok,
      detail: bal.ok ? '' : 'La balance de l\'exercice ne tombe pas juste. Une pièce a été écrite hors de la porte d\'écriture : c\'est à regarder avant tout le reste.'
    });
    return out;
  }

  // Les soldes d'ouverture rangés sur le livre (pièce d'à-nouveau ou reprise de balance).
  // Un dossier SANS livre (lu dans ses paquets) n'a pas d'ouverture : `{}`, jamais une exception.
  // C'est ce qui rendait le bouton « Balance auxiliaire » muet sur tout dossier hors livre (T-46) :
  // le redessin plantait ici, en silence, et l'écran restait celui d'avant le clic.
  //
  // 10.12.0 — … que les écritures du livre ne portent PAS déjà. `balanceOuverture` range une reprise
  // à DEUX endroits : `livre.ouverture` (d'où elle vient) et l'écriture AN, pièce OUVERTURE (ce
  // qu'elle est). Toutes les lectures ajoutaient les deux : une reprise de 10 000 en banque
  // s'affichait 20 000 dans la balance, les états, la liasse, les feuilles de révision — et dans les
  // à-nouveaux de l'exercice suivant. Actif et passif doublaient ENSEMBLE, donc « équilibré » restait
  // vrai et rien ne le montrait, sur les seuls dossiers que le cabinet reprend à la main : ceux qu'il
  // facture. C'est la vitrine de l'exemple (U-10) qui l'a fait voir, par le contrôle de la 10.10.0
  // (C-10) : « le 28 porte 7 200, le tableau des biens en justifie 3 600 ».
  function soldesDepuisOuverture(livre) {
    const porteeParUneEcriture = ((livre && livre.ecritures) || []).some(e => e.journal === 'AN' && e.piece === 'OUVERTURE');
    return porteeParUneEcriture ? {} : soldesRepris(livre);
  }
  // Ce qui a été REPRIS, compte par compte : la SOURCE de la reprise, pas une balance. L'auxiliaire
  // s'en sert pour dire qu'une reprise faite par compte collectif ne se répartit pas entre les
  // tiers ; aucune lecture ne doit l'ajouter à des lignes qui la portent déjà.
  function soldesRepris(livre) {
    const o = {};
    ((livre && livre.ouverture && livre.ouverture.lignes) || []).forEach(l => {
      o[txt(l.compte)] = round3((o[txt(l.compte)] || 0) + num(l.debit) - num(l.credit));
    });
    return o;
  }

  // Une réouverture exige un MOTIF : c'est la seule trace qui explique pourquoi un chiffre a changé
  // après que le client l'a reçu (règle 6.0.0).
  function rouvrirExercice(livre, motif, qui, quand) {
    if (!livre.exercice.clos) return { ok: false, motif: 'Cet exercice n\'est pas clos.' };
    const m = txt(motif);
    if (m.length < 5) return { ok: false, motif: 'Une réouverture demande un motif : c\'est la seule trace qui expliquera pourquoi un chiffre a changé après coup.' };
    livre.exercice.clos = false;
    livre.exercice.reouvertures = Array.isArray(livre.exercice.reouvertures) ? livre.exercice.reouvertures : [];
    livre.exercice.reouvertures.push({ le: Number(quand) || 0, par: txt(qui), motif: m, closLe: livre.exercice.closLe });
    livre.exercice.closLe = null; livre.exercice.closPar = null;
    trace(livre, qui, 'exercice rouvert', m, quand);
    return { ok: true };
  }

  // Les à-nouveaux de l'exercice SUIVANT, calculés sur les écritures RÉELLES de celui-ci plus son
  // ouverture. Les classes 1 à 5 se reportent ; le net des classes 6 et 7 va au compte de résultat.
  // C'est l'écriture qu'on posera dans le livre suivant — explicite, jamais déduite deux fois
  // (règle 9.0.0 : l'implicite disparaît au profit de l'explicite, il ne s'y ajoute pas).
  //
  // 10.14.0 — les comptes de TIERS rouvrent pièce par pièce (« à-nouveaux détaillés »), comme
  // dans l'application entreprise. Un seul solde global du 411 perdait le fil : la facture de
  // décembre réglée en janvier arrivait dans l'exercice suivant par son seul règlement, et la
  // balance auxiliaire de l'exercice rangeait toute l'ouverture sous « (sans tiers) ». Chaque ligne
  // rouvre avec son tiers et sa LETTRE ; le total par compte ne change pas d'un millime. Une reprise
  // d'ouverture saisie par compte collectif ne se répartit pas : elle rouvre telle quelle.
  function anouveauxDe(livre, opts) {
    const o = opts || {};
    const compteResultat = txt(o.compteResultat) || compteDuDossier(livre, 'resultat').compte;
    const lignes = lignesDuLivre(livre, { du: livre.exercice.du, au: livre.exercice.au });
    const collectifs = collectifsDeTiers(livre, 'clients').concat(collectifsDeTiers(livre, 'fournisseurs'));
    const deTiers = compte => collectifs.some(c => txt(compte).startsWith(c));
    const bal = balanceDepuisLignes(lignes.filter(l => !deTiers(l.account)), soldesDepuisOuverture(livre));
    const out = [];
    let gestion = 0;
    bal.rows.forEach(r => {
      if (!r.solde) return;
      const c = String(r.account).slice(0, 1);
      if (c === '6' || c === '7') { gestion = round3(gestion + r.solde); return; }
      // Une reprise d'ouverture sur un collectif est rangée ici (ses lignes ne sont pas dans
      // `lignes`) : elle rouvre sans détail, parce qu'elle n'en a jamais eu.
      out.push({ compte: r.account, libelle: r.label || '', debit: r.soldeD, credit: r.soldeC });
    });
    // Une pièce LETTRÉE rouvre seule, avec sa lettre ; ce qui n'est pas lettré se résume en une
    // ligne par tiers. Rouvrir chaque ligne non lettrée ferait une pièce d'à-nouveau de plusieurs
    // centaines de lignes chez un cabinet qui ne lettre pas — et ce qui compte pour lui, c'est ce
    // que chaque client doit à l'ouverture.
    const parTiers = new Map();
    lignes.filter(l => deTiers(l.account)).forEach(l => {
      const k = [txt(l.account), l.tiersId || txt(l.tiers), l.lettre ? 'L:' + l.lettre : 'N'].join('|');
      const t = parTiers.get(k) || { compte: txt(l.account), tiers: txt(l.tiers), tiersId: l.tiersId || '', lettre: l.lettre || '', piece: l.lettre ? txt(l.piece) : '', v: 0, ls: [] };
      t.v = round3(t.v + num(l.debit) - num(l.credit));
      if (!l.lettre) t.ls.push(l);
      parTiers.set(k, t);
    });
    // (1.390.289, essai B n° 32) Le non lettré d'un tiers rouvre PIÈCE PAR PIÈCE quand ses pièces les plus récentes, du
    // côté de son solde, le font exactement (les factures de décembre que janvier va payer) : une seule ligne « non
    // lettré » faisait dire au rapprochement de janvier « Rien dans le livre au même montant » pour 22 virements sur 24.
    // Ce qui ne tombe pas juste (un acompte, un règlement partiel) garde sa ligne unique ; le total ne change pas.
    const piecesOuvertes = t => {
      const cote = t.v > 0 ? 'debit' : 'credit', cible = Math.abs(t.v);
      const xs = t.ls.filter(l => num(l[cote]) > 0).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.piece || '').localeCompare(String(a.piece || '')));
      const pris = [];
      let somme = 0;
      for (const l of xs) {
        if (pris.length >= 60 || somme >= cible) break;
        pris.push(l); somme = round3(somme + num(l[cote]));
      }
      return round3(somme - cible) === 0 && pris.length > 1 ? pris.reverse() : null;
    };
    [...parTiers.keys()].sort().forEach(k => {
      const t = parTiers.get(k);
      if (!t.v) return;
      const detail = !t.lettre ? piecesOuvertes(t) : null;
      if (detail) {
        detail.forEach(l => {
          const m = round3(num(l[t.v > 0 ? 'debit' : 'credit']));
          const ligne = { compte: t.compte, libelle: [t.tiers, `${txt(l.piece) || 'sans n°'} du ${String(l.date).slice(8, 10)}/${String(l.date).slice(5, 7)}/${String(l.date).slice(0, 4)}`].filter(Boolean).join(' — '),
            debit: t.v > 0 ? m : 0, credit: t.v < 0 ? m : 0 };
          if (t.tiers) ligne.tiers = t.tiers;
          if (t.tiersId) ligne.tiersId = t.tiersId;
          out.push(ligne);
        });
        return;
      }
      const quoi = t.lettre ? (t.piece || t.lettre) : 'non lettré';
      const ligne = { compte: t.compte, libelle: [t.tiers, quoi].filter(Boolean).join(' — '), debit: t.v > 0 ? t.v : 0, credit: t.v < 0 ? round3(-t.v) : 0 };
      if (t.tiers) ligne.tiers = t.tiers;
      if (t.tiersId) ligne.tiersId = t.tiersId;
      if (t.lettre) ligne.lettre = t.lettre;
      out.push(ligne);
    });
    // `gestion` est le solde net des comptes de gestion, signe débiteur : positif = charges >
    // produits = PERTE. Une perte est un débit au compte de résultat, un bénéfice un crédit.
    if (gestion) out.push({ compte: compteResultat, libelle: 'Résultat de l\'exercice ' + livre.exercice.annee, debit: gestion > 0 ? gestion : 0, credit: gestion < 0 ? round3(-gestion) : 0 });
    const d = round3(out.reduce((s, l) => s + l.debit, 0));
    const c = round3(out.reduce((s, l) => s + l.credit, 0));
    return { lignes: out, debit: d, credit: c, equilibre: round3(d - c) === 0, resultat: round3(-gestion) };
  }

  function ecritureAnouveaux(livre, anneeSuivante, opts) {
    const an = anouveauxDe(livre, opts);
    const y = Number(anneeSuivante) || (Number(livre.exercice.annee) + 1);
    return {
      journal: 'AN', date: `${y}-01-01`, piece: 'AN-' + y,
      libelle: `À-nouveaux ${y} — repris de ${livre.exercice.annee}`, source: 'an',
      lignes: an.lignes, an
    };
  }

  // Les EXTOURNES : ce qui a été provisionné à la clôture et qui se défait au premier jour de
  // l'exercice suivant. Une écriture d'inventaire porte `extourne: true` ; l'extourne est une
  // écriture miroir, datée du 1er janvier — jamais une modification de l'originale, qui reste dans
  // son exercice avec son numéro (règle 9.3.0 : une extourne n'est pas une contre-passation).
  //
  // `dejaFaites` est l'ensemble des écritures d'origine dont l'extourne est DÉJÀ validée dans le
  // livre suivant. Sans lui, rouvrir l'exercice suivant une seconde fois reposerait les extournes,
  // et la charge serait annulée deux fois — sans que rien ne le montre.
  function extournesDe(livre, anneeSuivante, dejaFaites) {
    const y = Number(anneeSuivante) || (Number(livre.exercice.annee) + 1);
    const au = `${y}-01-01`;
    const faites = dejaFaites instanceof Set ? dejaFaites : new Set(Array.isArray(dejaFaites) ? dejaFaites : []);
    return (livre.ecritures || [])
      .filter(e => e.extourne && e.statut === 'validee' && !e.extourneeLe && !faites.has(e.id))
      .map(e => ({
        origineId: e.id, extourneDe: e.id,
        journal: 'OD', date: au, piece: 'EXT-' + (e.piece || e.numero || ''),
        libelle: 'Extourne — ' + (e.libelle || ''), source: 'inventaire',
        lignes: (e.lignes || []).map(l => ({ ...ligneMiroir(l), debit: round3(num(l.credit)), credit: round3(num(l.debit)) }))
      }));
  }

  // ---------------------------------------------------------------- l'exercice suivant (10.14.0)
  //
  // « Ouvrir N+1 » posait les à-nouveaux et les extournes… et laissait derrière lui le REGISTRE du
  // dossier. Le livre de N+1 naissait sans un bien ni un salarié : les dotations de N+1 n'étaient
  // réclamées nulle part, le contrôle des dotations passait sur un registre vide, et l'écran
  // proposait de « créer la fiche » du pont élévateur comme d'un achat du 1er janvier — ce qui
  // relançait son amortissement à zéro, le défaut même que la 10.10.0 (C-10) a fermé. La paie
  // repartait de « Aucun salarié ». Aucun test ne pouvait le voir : c'est l'exemple sur DEUX
  // exercices qui l'a montré — il n'avait plus rien à montrer après le 1er janvier.
  //
  // Ce que N+1 REPREND de N : les biens encore détenus au dernier jour (leur plan se recalcule ; les
  // dotations déjà écrites restent des faits de LEUR exercice) et les salariés encore présents au
  // premier jour. Les bulletins, eux, restent dans leur mois : ils appartiennent à N.
  //
  // Un bien repris se REFAIT avec les à-nouveaux tant que N+1 n'a rien décidé sur lui (ni dotation
  // écrite, ni cession) — comme un brouillard d'à-nouveaux se refait tant qu'il n'est pas validé :
  // un bien corrigé ou cédé dans N après l'ouverture de N+1 y arrive corrigé, ou en sort. Un salarié
  // repris ne se réécrit jamais (une augmentation décidée en janvier ne se perd pas) ; il ne sort
  // que s'il a quitté l'entreprise dans N et n'a aucun bulletin dans N+1.
  const decideDansLExercice = (f, annee) => !!(f && f.cession && f.cession.date)
    || ((f && f.plan) || []).some(p => Number(p.annee) >= Number(annee) && p.ecritureId);

  function biensAReprendre(livre) {
    const au = txt(livre.exercice.au) || `${livre.exercice.annee}-12-31`;
    return (livre.immobilisations || []).filter(f => {
      const sortie = f.cession && f.cession.date ? txt(f.cession.date) : '';
      return !sortie || sortie > au;
    });
  }

  function reporterBiens(livre, cible, qui, quand) {
    cible.immobilisations = Array.isArray(cible.immobilisations) ? cible.immobilisations : [];
    const annee = Number(livre.exercice.annee), suivante = Number(cible.exercice.annee);
    const sources = biensAReprendre(livre);
    const ids = new Set(sources.map(f => f.id));
    const r = { repris: 0, refaits: 0, gardes: 0, retires: 0, total: 0 };
    // Ce que N ne détient plus (cédé, ou retiré du registre après l'ouverture de N+1) sort de N+1,
    // sauf si N+1 a déjà décidé quelque chose sur lui — alors c'est le contrôle du 28 qui parlera.
    cible.immobilisations = cible.immobilisations.filter(f => {
      if (Number(f.reporteDe) !== annee || ids.has(f.id)) return true;
      if (decideDansLExercice(f, suivante)) { r.gardes++; return true; }
      r.retires++;
      return false;
    });
    sources.forEach(src => {
      const copie = JSON.parse(JSON.stringify(src));
      copie.reporteDe = annee;
      copie.plan = planDuBien(copie);
      const i = cible.immobilisations.findIndex(f => f.id === src.id);
      if (i < 0) { cible.immobilisations.push(copie); r.repris++; return; }
      const deja = cible.immobilisations[i];
      if (Number(deja.reporteDe) === annee && !decideDansLExercice(deja, suivante)) {
        cible.immobilisations[i] = copie;
        r.refaits++;
        return;
      }
      r.gardes++;
    });
    r.total = cible.immobilisations.filter(f => Number(f.reporteDe) === annee).length;
    if (r.repris || r.retires) {
      trace(cible, qui, 'biens repris', `${plFr(r.repris, 'bien')} de ${annee}${r.retires ? `, ${plFr(r.retires, 'retiré')}` : ''}`, quand);
    }
    return r;
  }

  function salariesAReprendre(livre, suivante) {
    const premier = `${Number(suivante)}-01-01`;
    return (livre.salaries || []).filter(s => s.actif !== false && (!s.sortie || String(s.sortie) >= premier));
  }

  function reporterSalaries(livre, cible, qui, quand) {
    cible.salaries = Array.isArray(cible.salaries) ? cible.salaries : [];
    const annee = Number(livre.exercice.annee), suivante = Number(cible.exercice.annee);
    const sources = salariesAReprendre(livre, suivante);
    const ids = new Set(sources.map(s => s.id));
    const aUnBulletin = id => (cible.bulletins || []).some(b => b.salarieId === id);
    const r = { repris: 0, gardes: 0, retires: 0, total: 0 };
    cible.salaries = cible.salaries.filter(s => {
      if (Number(s.reporteDe) !== annee || ids.has(s.id)) return true;
      if (aUnBulletin(s.id)) { r.gardes++; return true; }
      r.retires++;
      return false;
    });
    sources.forEach(src => {
      if (cible.salaries.some(s => s.id === src.id)) { r.gardes++; return; }
      cible.salaries.push({ ...normaliserSalarie(src, src.id), reporteDe: annee });
      r.repris++;
    });
    r.total = cible.salaries.filter(s => ids.has(s.id)).length;
    if (r.repris || r.retires) {
      trace(cible, qui, 'salariés repris', `${plFr(r.repris, 'salarié')} de ${annee}${r.retires ? `, ${plFr(r.retires, 'retiré')}` : ''}`, quand);
    }
    return r;
  }

  // Des à-nouveaux EN VIGUEUR : validés, ni contre-passés (l'original passe alors `contrepassee`) ni
  // le MIROIR d'une contre-passation — qui garde `source: 'an'` et se valide. Compter le miroir
  // faisait répondre « déjà validés, contre-passe-les » APRÈS la contre-passation que la phrase
  // conseillait : une sortie promise qui n'existait pas (10.12.0), trouvée en corrigeant le bouton.
  const anEnVigueur = e => !!e && e.source === 'an' && e.statut === 'validee' && !e.contrepasseDe;

  // Le livre vide qui reçoit l'exercice suivant : le plan et les journaux de N, recopiés. UNE
  // construction pour le geste, pour l'essai qui décide du libellé du bouton, et pour l'exemple.
  // `dossierId` : celui du dossier tel qu'on l'a ouvert, qui prime sur celui que N a retenu.
  const livreSuivantVide = (livre, dossierId) => livreVide(dossierId || livre.dossier, Number(livre.exercice.annee) + 1, {
    plan: (livre.plan || []).map(p => ({ ...p })), journaux: (livre.journaux || []).map(j => ({ ...j }))
  });

  // Ouvrir l'exercice SUIVANT : les à-nouveaux en brouillard (refaits tant qu'ils ne sont pas
  // validés), les extournes, et le registre. Pur : main.js lit les deux livres et écrit la cible, et
  // l'exemple passe par ici — un exemple qui fabriquerait son second exercice à la main montrerait un
  // écran que le produit ne sait pas produire (9.2.2).
  //
  // À-nouveaux DÉJÀ validés : ils ne bougent pas (« contre-passe-les si le report a changé »), mais
  // le registre se reprend quand même — un livre de N+1 ouvert avant la 10.14.0 retrouve ainsi ses
  // biens et ses salariés par le même geste, au lieu de rester vide pour toujours. Les EXTOURNES
  // aussi : une extourne n'est pas un à-nouveau, et « Prévoir l'extourne » promet que ce geste la
  // posera — il refusait dès que les à-nouveaux étaient validés, et l'extourne ne partait jamais.
  function ouvrirExerciceSuivant(livre, cible, qui, quand, opts) {
    const annee = Number(livre.exercice.annee);
    const suivante = annee + 1;
    if (Number(cible.exercice.annee) !== suivante) {
      return { ok: false, motif: `Le livre qui reçoit les à-nouveaux porte l'exercice ${cible.exercice.annee}, pas ${suivante}.` };
    }
    const brouillon = ecritureAnouveaux(livre, suivante, opts);
    if (!brouillon.lignes.length) return { ok: false, motif: 'Cet exercice ne porte aucun solde à reporter.' };
    if (!brouillon.an.equilibre) return { ok: false, motif: 'Les à-nouveaux ne s\'équilibrent pas : la balance de l\'exercice est fausse, et la reporter propagerait la faute.' };
    cible.ecritures = Array.isArray(cible.ecritures) ? cible.ecritures : [];
    if (cible.ecritures.some(anEnVigueur)) {
      // Seules les extournes qui MANQUENT : ni validées, ni déjà en brouillard — une extourne posée
      // deux fois annule la charge deux fois.
      const presentes = new Set(cible.ecritures.filter(e => e.extourneDe && (e.statut === 'validee' || e.statut === 'brouillard')).map(e => e.extourneDe));
      const extournes = extournesDe(livre, suivante, presentes).map(x => ajouterEcriture(cible, x, qui, quand));
      const biens = reporterBiens(livre, cible, qui, quand);
      const salaries = reporterSalaries(livre, cible, qui, quand);
      const complement = poserComplementAnouveaux(livre, cible, qui, quand, opts);
      if (!extournes.length && !biens.repris && !biens.retires && !salaries.repris && !salaries.retires && !complement.change) {
        // `rien` : ce n'est pas une panne, c'est que tout est déjà fait. L'écran ne propose pas ce
        // geste-là (`etatExerciceSuivant`) ; un appelant qui le fait quand même le sait.
        return { ok: false, rien: true, motif: complement.enAttente
          ? `L'écart des à-nouveaux de ${suivante} est déjà posé en brouillard, au 1er janvier : il reste à le valider.`
          : `Les à-nouveaux de ${suivante} sont déjà validés, et ils reprennent la clôture de ${annee}.` };
      }
      return { ok: true, annee: suivante, anDejaValides: true, ecriture: complement.ecriture, refaits: 0, complement: complement.lignes,
        complementRetire: complement.retire, extournes: extournes.length, biens, salaries };
    }
    const ancien = cible.ecritures.filter(e => e.statut === 'brouillard' && (e.source === 'an' || e.extourneDe));
    // Ce qui a DÉJÀ été validé ne se repose pas : une extourne posée deux fois annule la charge deux
    // fois, et rien à l'écran ne le montrerait.
    const dejaFaites = new Set(cible.ecritures.filter(e => e.statut === 'validee' && e.extourneDe).map(e => e.extourneDe));
    cible.ecritures = cible.ecritures.filter(e => !ancien.includes(e));
    const ecriture = ajouterEcriture(cible, brouillon, qui, quand);
    const extournes = extournesDe(livre, suivante, dejaFaites).map(x => ajouterEcriture(cible, x, qui, quand));
    const biens = reporterBiens(livre, cible, qui, quand);
    const salaries = reporterSalaries(livre, cible, qui, quand);
    return { ok: true, annee: suivante, anDejaValides: false, ecriture, refaits: ancien.length, extournes: extournes.length, biens, salaries };
  }

  // Les à-nouveaux EN VIGUEUR de N+1 reprennent-ils encore la clôture de N ? Ce que le report
  // calcule aujourd'hui contre ce que les pièces validées portent — par compte ET, sur un collectif,
  // par tiers. Un règlement réaffecté d'un client à l'autre dans N ne change pas le 411 : il change
  // ce que CHACUN doit à l'ouverture, et c'est ce que la balance auxiliaire de N+1 doit dire.
  function nettesAnouveaux(livre, cible, opts) {
    const suivante = Number(livre.exercice.annee) + 1;
    const net = new Map();
    const ajoute = (l, cote) => {
      const compte = txt(l.compte), tiersId = l.tiersId || '', tiers = txt(l.tiers);
      const k = compte + '|' + (tiersId || tiers);
      const t = net.get(k) || { compte, tiersId, tiers, libelle: txt(l.libelle), attendu: 0, porte: 0 };
      t[cote] = round3(t[cote] + num(l.debit) - num(l.credit));
      net.set(k, t);
    };
    const portees = ((cible && cible.ecritures) || []).filter(anEnVigueur).flatMap(e => e.lignes || []);
    // (1.390.399) Des à-nouveaux validés au « 13 » gardent leur compte de résultat : comparés à celui du dossier (131000), un
    // exercice clos sans y toucher se disait changé, et « Ajuster » rouvrait un 13 déjà affecté.
    const { lit } = lecteurDuRole(livre, 'resultat'), duDossier = compteDuDossier(livre, 'resultat').compte;
    const deja = (opts && txt(opts.compteResultat)) || portees.some(l => txt(l.compte) === duDossier) ? '' : txt((portees.find(l => lit(l.compte)) || {}).compte);
    ecritureAnouveaux(livre, suivante, deja ? { ...opts, compteResultat: deja } : opts).lignes.forEach(l => ajoute(l, 'attendu'));
    portees.forEach(l => ajoute(l, 'porte'));
    return [...net.keys()].sort().map(k => net.get(k)).map(t => ({ ...t, ecart: round3(t.attendu - t.porte) }));
  }

  // Compte par compte, pour l'écran : « contre-passe-les si le report a changé » se VÉRIFIE ici au
  // lieu de se deviner — un exercice rouvert et corrigé après la validation des à-nouveaux laisse un
  // bilan d'ouverture qui ne suit plus, et rien ne le montrait. `tiers` compte les tiers dont
  // l'ouverture diffère : un compte au même solde mais réparti autrement se nomme aussi. Vide : ils
  // suivent.
  function ecartAnouveaux(livre, cible, opts) {
    const par = new Map();
    nettesAnouveaux(livre, cible, opts).forEach(t => {
      const x = par.get(t.compte) || { compte: t.compte, attendu: 0, porte: 0, tiers: 0 };
      x.attendu = round3(x.attendu + t.attendu);
      x.porte = round3(x.porte + t.porte);
      if (t.ecart && (t.tiersId || t.tiers)) x.tiers++;
      par.set(t.compte, x);
    });
    return [...par.values()].map(x => ({ ...x, ecart: round3(x.attendu - x.porte) })).filter(x => x.ecart || x.tiers);
  }

  // L'écart, en LIGNES d'écriture : une par compte (et par tiers sur un collectif), au sens de
  // l'écart. Somme nulle par construction — le report et les pièces validées s'équilibrent chacun.
  function lignesComplementAnouveaux(livre, cible, opts) {
    return nettesAnouveaux(livre, cible, opts).filter(t => t.ecart).map(t => {
      const l = { compte: t.compte, libelle: t.tiers ? `${t.tiers} — écart d'ouverture` : t.libelle,
        debit: t.ecart > 0 ? t.ecart : 0, credit: t.ecart < 0 ? round3(-t.ecart) : 0 };
      if (t.tiers) l.tiers = t.tiers;
      if (t.tiersId) l.tiersId = t.tiersId;
      return l;
    });
  }

  // Deux jeux de lignes disent-ils la même chose ? Compte, tiers et montants, dans n'importe quel
  // ordre : c'est ce qui dit qu'un complément déjà posé n'a pas à être refait.
  const empreinteLignes = lignes => (lignes || [])
    .map(l => [txt(l.compte), l.tiersId || txt(l.tiers), round3(num(l.debit)), round3(num(l.credit))].join('|')).sort().join(';');

  // L'écart avec la clôture, posé en À-NOUVEAUX COMPLÉMENTAIRES (10.14.0) : une pièce de plus, au 1er
  // janvier, en brouillard, qui porte la différence et rien d'autre. La pièce d'à-nouveaux validée ne
  // bouge pas (9.2.0), et rien n'est contre-passé : l'écran conseillait avant de contre-passer puis de
  // reposer — la contre-passation tombait à la date du jour, la nouvelle ouverture au 1er janvier, et
  // entre les deux chaque solde comptait l'ouverture deux fois. Vu à la souris, sur le garage.
  // Un complément encore en brouillard se REFAIT (comme les à-nouveaux eux-mêmes) ; identique, il
  // attend sa validation et le geste n'a rien à faire.
  function poserComplementAnouveaux(livre, cible, qui, quand, opts) {
    const suivante = Number(livre.exercice.annee) + 1;
    const lignes = lignesComplementAnouveaux(livre, cible, opts);
    const bro = cible.ecritures.filter(e => e.source === 'an' && e.statut === 'brouillard');
    if (!lignes.length && !bro.length) return { change: false, ecriture: null, lignes: 0, retire: 0 };
    if (bro.length === 1 && lignes.length && empreinteLignes(bro[0].lignes) === empreinteLignes(lignes)) {
      return { change: false, enAttente: true, ecriture: null, lignes: lignes.length, retire: 0 };
    }
    cible.ecritures = cible.ecritures.filter(e => !bro.includes(e));
    if (!lignes.length) return { change: true, ecriture: null, lignes: 0, retire: bro.length };
    const deja = cible.ecritures.filter(e => e.source === 'an' && !e.contrepasseDe && /-C\d+$/.test(String(e.piece || ''))).length;
    const ecriture = ajouterEcriture(cible, {
      journal: 'AN', date: `${suivante}-01-01`, piece: `AN-${suivante}-C${deja + 1}`,
      libelle: `À-nouveaux complémentaires ${suivante} — écart avec la clôture de ${livre.exercice.annee}`,
      source: 'an', lignes
    }, qui, quand);
    trace(cible, qui, 'à-nouveaux complémentaires', `${plFr(lignes.length, 'ligne')} au ${suivante}-01-01`, quand);
    return { change: true, ecriture, lignes: lignes.length, retire: bro.length };
  }

  // Ce que ferait « Ouvrir N+1 » MAINTENANT, sans rien écrire (10.14.0). Le bouton de l'onglet
  // Exercice disait « Ouvrir 2026 (à-nouveaux)… » sur un exercice dont 2026 portait déjà ses
  // à-nouveaux validés, et le clic répondait en rouge « déjà validés, contre-passe-les » — une
  // impasse, sur le geste le plus normal qui soit : aller voir l'année d'après. L'état se décide en
  // jouant LE MÊME geste sur une copie : le libellé ne peut pas promettre autre chose que ce que le
  // clic fera, et un bouton éteint dit pourquoi par la fonction qui refuserait (9.4.5).
  //   ouvrir    N+1 n'a pas encore d'à-nouveaux (absent, ou créé autrement)
  //   refaire   ses à-nouveaux sont en brouillard : le geste les remplace
  //   completer ses à-nouveaux sont validés, mais un écart avec la clôture, un bien, un salarié ou une
  //             extourne reste à reporter — `complement` dit si le geste posera l'écart
  //   voir      tout est reporté : le geste est d'aller voir — `enAttente` si un complément posé
  //             attend sa validation
  //   refus     le report est impossible (rien à reporter, balance fausse) — avec le motif
  function etatExerciceSuivant(livre, cible, opts) {
    const annee = Number(livre.exercice.annee) + 1;
    const essai = cible ? JSON.parse(JSON.stringify(cible)) : livreSuivantVide(livre);
    const r = ouvrirExerciceSuivant(livre, essai, '', 0, opts);
    const ecr = (cible && cible.ecritures) || [];
    const base = { annee, existe: !!cible };
    if (ecr.some(anEnVigueur)) {
      const ecart = ecartAnouveaux(livre, cible, opts);
      const enAttente = ecr.some(e => e.source === 'an' && e.statut === 'brouillard');
      if (r.ok) {
        return { ...base, etat: 'completer', ecart, enAttente, complement: !!(r.complement || r.complementRetire), extournes: r.extournes,
          biens: r.biens.repris + r.biens.retires, salaries: r.salaries.repris + r.salaries.retires };
      }
      return { ...base, etat: 'voir', ecart, enAttente };
    }
    if (!r.ok) return { ...base, etat: 'refus', motif: r.motif };
    return { ...base, etat: ecr.some(e => e.source === 'an' && e.statut === 'brouillard') ? 'refaire' : 'ouvrir' };
  }

  // ---------------------------------------------------------------- les états financiers

  // Le rangement des états financiers, UN pour les deux applications (10.14.0). Il vivait en deux
  // exemplaires (ici et dans core.js), et les deux portaient la même faute : le passif rangeait la
  // classe 1 ENTIÈRE sous « Capitaux propres » — un emprunt de 50 000 DT (16) et une provision pour
  // risques (15) y gonflaient les fonds propres d'autant, sur le PDF de clôture envoyé au client.
  // Le total tombait juste, donc aucun contrôle ne le voyait. Et une provision pour dépréciation
  // des clients (49) ou des placements (59) passait au passif, comme une dette, au lieu de venir
  // EN MOINS de ce qu'elle déprécie — actif et passif gonflés du même montant, encore une fois juste
  // en total. Les capitaux propres sont les comptes 10 à 14 ; 15 à 19 sont des passifs non courants.
  const PROVISION_ACTIF = /^(28|29|39|49|59)/;
  function groupesDesEtats(rows, ligne, estAmorti) {
    const amorti = r => PROVISION_ACTIF.test(String(r.account)) || !!(estAmorti && estAmorti(r));
    const propres = r => /^1[0-4]/.test(String(r.account));
    const groupe = (titre, pred, signe) => {
      const l = rows.filter(pred).map(r => ligne(r, round3(signe * r.solde)));
      return { titre, lignes: l, total: round3(l.reduce((s, x) => s + x.montant, 0)) };
    };
    return {
      actif: [
        groupe('Actifs non courants (valeur brute)', r => r.classe === '2' && !amorti(r), 1),
        groupe('Amortissements et provisions', r => r.classe === '2' && amorti(r), 1),
        groupe('Stocks', r => r.classe === '3', 1),
        groupe('Clients et autres créances', r => r.classe === '4' && (r.solde > 0 || amorti(r)), 1),
        groupe('Trésorerie', r => r.classe === '5' && (r.solde > 0 || amorti(r)), 1)
      ],
      passif: [
        groupe('Capitaux propres et résultats reportés', r => r.classe === '1' && propres(r), -1),
        groupe('Passifs non courants (provisions, emprunts)', r => r.classe === '1' && !propres(r), -1),
        groupe('Fournisseurs et autres dettes', r => r.classe === '4' && r.solde < 0 && !amorti(r), -1),
        groupe('Concours bancaires', r => r.classe === '5' && r.solde < 0 && !amorti(r), -1)
      ],
      produits: groupe('Produits', r => r.classe === '7', -1),
      charges: groupe('Charges', r => r.classe === '6', 1)
    };
  }

  // Déduits de la BALANCE, rubrique par rubrique. Ce qui est garanti et testé : actif = passif, et
  // le résultat du bilan égale celui de l'état de résultat. Ce qui n'est PAS garanti : la
  // présentation exacte NCT 01, que personne n'a encore validée — et l'écran l'écrit.
  function etatsDepuisLignes(lignes, ouverture, opts) {
    const o = opts || {};
    const libelle = o.libelle || (() => '');
    const bal = balanceDepuisLignes(lignes, ouverture || {}, libelle);
    const rows = bal.rows.filter(r => r.solde);
    const { actif, passif, produits, charges } = groupesDesEtats(rows,
      (r, montant) => ({ compte: r.account, libelle: r.label || '', montant }));
    const resultat = round3(produits.total - charges.total);
    const totalActif = round3(actif.reduce((s, g) => s + g.total, 0));
    const totalPassif = round3(passif.reduce((s, g) => s + g.total, 0) + resultat);
    return {
      actif, passif, produits, charges, resultat, totalActif, totalPassif,
      equilibre: round3(totalActif - totalPassif) === 0,
      balance: bal
    };
  }

  // Les soldes intermédiaires de gestion et quelques ratios. Les rubriques retenues sont celles de
  // l'usage — À VÉRIFIER : la présentation SCE exacte n'est validée par personne, et un ratio
  // affiché sans sa formule ne vaut rien. Chacun porte donc la sienne.
  function sigDepuisLignes(lignes, ouverture, opts) {
    const e = etatsDepuisLignes(lignes, ouverture, opts);
    const somme = (g, pref) => round3(g.lignes.filter(l => String(l.compte).startsWith(pref)).reduce((s, l) => s + l.montant, 0));
    const ventes = round3(somme(e.produits, '70') + somme(e.produits, '71'));
    const achats = round3(somme(e.charges, '60') + somme(e.charges, '61') + somme(e.charges, '62'));
    const valeurAjoutee = round3(ventes - achats);
    // Le 64 seul (10.14.0) : le 65, ce sont les charges FINANCIÈRES — un intérêt d'emprunt faisait
    // baisser l'excédent brut d'exploitation, qui existe précisément pour ne pas le compter.
    const personnel = somme(e.charges, '64');
    const impots = somme(e.charges, '66');
    const ebe = round3(valeurAjoutee - personnel - impots);
    const dotations = somme(e.charges, '68');
    const resultatExploitation = round3(ebe - dotations);
    const pct = (a, b) => (b ? round3(100 * a / b) : null);
    return {
      lignes: [
        { id: 'ca', label: 'Chiffre d\'affaires', montant: ventes, formule: 'comptes 70 et 71' },
        { id: 'achats', label: 'Achats et charges externes', montant: achats, formule: 'comptes 60, 61 et 62' },
        { id: 'va', label: 'Valeur ajoutée', montant: valeurAjoutee, formule: 'chiffre d\'affaires − achats et charges externes' },
        { id: 'personnel', label: 'Charges de personnel', montant: personnel, formule: 'compte 64' },
        { id: 'ebe', label: 'Excédent brut d\'exploitation', montant: ebe, formule: 'valeur ajoutée − personnel − impôts et taxes' },
        { id: 'dotations', label: 'Dotations aux amortissements', montant: dotations, formule: 'compte 68' },
        { id: 'rex', label: 'Résultat d\'exploitation', montant: resultatExploitation, formule: 'EBE − dotations' },
        { id: 'net', label: 'Résultat de l\'exercice', montant: e.resultat, formule: 'produits − charges' }
      ],
      ratios: [
        { id: 'marge', label: 'Taux de marge (VA / CA)', valeur: pct(valeurAjoutee, ventes), unite: '%' },
        { id: 'personnel', label: 'Poids du personnel (charges de personnel / VA)', valeur: pct(personnel, valeurAjoutee), unite: '%' },
        { id: 'rentabilite', label: 'Rentabilité nette (résultat / CA)', valeur: pct(e.resultat, ventes), unite: '%' }
      ],
      // Un ratio sans dénominateur ne vaut RIEN, et `null` le dit mieux que 0 % (règle 9.6.0).
      etats: e
    };
  }

  // Ce que le CLIENT en fait. Pur, et il refuse plus qu'il n'accepte : un fichier de clôture pose
  // les à-nouveaux officiels de son comptable, c'est-à-dire qu'il écrase ce que le client croyait.
  function clotureValide(obj, attendu) {
    const motifs = [];
    if (!obj || typeof obj !== 'object') return { ok: false, motifs: ['Ce fichier n\'est pas un dossier de clôture.'] };
    if (obj.format !== 1) {
      return { ok: false, tropRecent: Number(obj.format) > 1, motifs: [Number(obj.format) > 1
        ? 'Ce dossier de clôture vient d\'une version plus récente de SkanFact. Mets l\'application à jour : l\'ouvrir avec les règles d\'aujourd\'hui perdrait ce qu\'elle y a mis.'
        : 'Ce dossier de clôture n\'est pas d\'un format connu.'] };
    }
    if (!obj.exercice || !obj.exercice.annee) motifs.push('Ce dossier de clôture ne dit pas sur quel exercice il porte.');
    const an = Array.isArray(obj.anouveaux) ? obj.anouveaux : [];
    if (!an.length) motifs.push('Ce dossier de clôture ne porte aucun à-nouveau : il n\'y aurait rien à reprendre.');
    const d = round3(an.reduce((s, l) => s + num(l.debit), 0));
    const c = round3(an.reduce((s, l) => s + num(l.credit), 0));
    if (round3(d - c) !== 0) motifs.push(`Les à-nouveaux ne s'équilibrent pas : ${fmtMontant(d)} au débit contre ${fmtMontant(c)} au crédit.`);
    if (attendu && txt(attendu.matricule) && txt(obj.matricule) && txt(attendu.matricule) !== txt(obj.matricule)) {
      motifs.push('Ce dossier de clôture porte le matricule d\'une autre entreprise.');
    }
    return { ok: !motifs.length, motifs, debit: d, credit: c };
  }

  // ------------------------------------------------------ la liasse et l'annuel (10.0.0)
  //
  // Le document où une erreur coûte le plus cher. Trois règles, et elles tiennent tout :
  //
  //  1. **Aucune rubrique n'est une vérité, et aucun taux n'est écrit dans un calcul.** Le modèle
  //     livré suit l'usage tunisien ; la présentation exacte du système comptable des entreprises
  //     n'est validée par personne, et la liasse réelle du pilote n'a pas encore été produite.
  //     Chaque rubrique est donc une LIGNE DE TABLE modifiable (`data.liasse` côté cabinet),
  //     chaque écran porte « À VÉRIFIER », et les taux d'impôt se SAISISSENT (règle 5.0.0 et
  //     9.1.1 : la valeur par défaut d'une règle qu'on ne connaît pas est celle qui ne fait rien).
  //  2. **Une rubrique qui ne capte aucun compte le DIT.** Un zéro se recopie sur un formulaire ;
  //     un « — » avec sa raison se demande au comptable (règle des cases fiscales, 9.6.0).
  //  3. **Ce qui n'entre dans aucune rubrique est MONTRÉ.** Une liasse qui perd un compte en
  //     silence est une liasse fausse, et personne ne s'en aperçoit avant le contrôle.

  const LIASSE_ETATS = [
    { id: 'bilan-actif', label: 'Bilan — Actif' },
    { id: 'bilan-passif', label: 'Bilan — Capitaux propres et passifs' },
    { id: 'resultat', label: 'État de résultat' }
  ];

  // Le modèle livré. `signe` dit quel SOLDE la rubrique capte et comment elle l'affiche : 1 pour un
  // solde débiteur, −1 pour un créditeur. Le montant d'une rubrique est donc toujours POSITIF quand
  // elle est remplie — c'est ainsi qu'une liasse s'imprime, et un montant négatif change de
  // colonne, il ne garde pas son signe (règle 6.3.0). `deduit` et `charge` disent que la rubrique
  // se RETRANCHE de son état : les amortissements de l'actif, les charges du résultat.
  const MODELE_LIASSE = [
    { id: 'AC1', etat: 'bilan-actif', label: 'Immobilisations incorporelles', comptes: ['20'], signe: 1 },
    { id: 'AC2', etat: 'bilan-actif', label: 'Amortissements des immobilisations incorporelles', comptes: ['280'], signe: -1, deduit: true },
    // 10.14.0 — le 24 (« à statut juridique particulier » au plan : un bien en crédit-bail) n'avait
    // aucune rubrique, dans aucun sens : un dossier qui l'utilise sortait de sa liasse.
    { id: 'AC3', etat: 'bilan-actif', label: 'Immobilisations corporelles', comptes: ['21', '22', '23', '24'], signe: 1 },
    // 10.10.0 (C-08) — « 28 » et pas seulement 281/282/283 : le moteur des deux applications écrit
    // ses dotations sur le compte 28 NU (`DEFAULT_ACCOUNTS.amortissements`), et un dossier alimenté
    // par SkanFact n'avait donc AUCUN amortissement dans sa liasse — le bilan ne tombait jamais
    // juste. 280 reste aux incorporelles : le préfixe le plus long gagne.
    { id: 'AC4', etat: 'bilan-actif', label: 'Amortissements des immobilisations corporelles', comptes: ['28'], signe: -1, deduit: true },
    // Une provision pour dépréciation des immobilisations (29) vient EN MOINS de l'actif, comme un
    // amortissement ; sans rubrique, elle sortait de la liasse (10.14.0).
    { id: 'AC11', etat: 'bilan-actif', label: 'Provisions pour dépréciation des immobilisations', comptes: ['29'], signe: -1, deduit: true },
    { id: 'AC5', etat: 'bilan-actif', label: 'Immobilisations financières', comptes: ['25', '26', '27'], signe: 1 },
    { id: 'AC6', etat: 'bilan-actif', label: 'Stocks', comptes: ['3'], signe: 1 },
    { id: 'AC7', etat: 'bilan-actif', label: 'Provisions sur stocks', comptes: ['39'], signe: -1, deduit: true },
    { id: 'AC8', etat: 'bilan-actif', label: 'Clients et comptes rattachés', comptes: ['41'], signe: 1 },
    // Un fournisseur DÉBITEUR (avoir non imputé, acompte versé — 10.2.0) est une créance : sans
    // « 40 » ici, il sortait de la liasse. Le sens du solde le départage de PA3.
    // Le 48 (comptes de régularisation : charges constatées d'avance au débit, produits constatés
    // d'avance au crédit) est la première écriture d'inventaire d'un cabinet — il n'avait pas de
    // rubrique (10.14.0). Le sens du solde le départage de PA4.
    { id: 'AC9', etat: 'bilan-actif', label: 'Autres actifs courants', comptes: ['40', '42', '43', '44', '45', '46', '47', '48'], signe: 1 },
    // Une provision sur créances douteuses (49) vient en moins des créances qu'elle déprécie ; sans
    // rubrique elle sortait de la liasse, et dans les états elle passait pour une dette (10.14.0).
    { id: 'AC12', etat: 'bilan-actif', label: 'Provisions sur clients et autres créances', comptes: ['49'], signe: -1, deduit: true },
    { id: 'AC10', etat: 'bilan-actif', label: 'Liquidités et équivalents', comptes: ['5'], signe: 1 },
    // Et une provision sur placements (59), en moins des liquidités — le préfixe « 5 » en faisait un
    // concours bancaire.
    { id: 'AC13', etat: 'bilan-actif', label: 'Provisions sur placements et liquidités', comptes: ['59'], signe: -1, deduit: true },
    { id: 'CP1', etat: 'bilan-passif', label: 'Capital social', comptes: ['10'], signe: -1 },
    { id: 'CP2', etat: 'bilan-passif', label: 'Réserves et primes', comptes: ['11'], signe: -1 },
    // 10.14.0 — le 14 s'appelle « Autres capitaux propres » au plan (subventions d'investissement)
    // et il était rangé sous « Provisions », au passif : les capitaux propres de la liasse étaient
    // sous-estimés d'autant, en tombant quand même juste.
    { id: 'CP5', etat: 'bilan-passif', label: 'Autres capitaux propres', comptes: ['14'], signe: -1 },
    // Le 12 s'appelle « Résultats reportés » dans le plan, et le 13 porte les exercices passés
    // (à-nouveau, 8.8.0) : les deux sont des résultats reportés. Et un résultat reporté peut être
    // une PERTE — un solde débiteur, que la rubrique n'acceptait pas : il sortait de la liasse, et
    // la phrase « aucun compte 13 n'est mouvementé » contredisait le bandeau du dessus. `deuxSens`
    // : la rubrique prend les deux, et une perte s'y lit en négatif, comme sur un bilan.
    { id: 'CP3', etat: 'bilan-passif', label: 'Résultats reportés', comptes: ['12', '13'], signe: -1, deuxSens: true },
    { id: 'CP4', etat: 'bilan-passif', label: 'Résultat de l\'exercice', comptes: [], signe: -1, resultat: true },
    { id: 'PA1', etat: 'bilan-passif', label: 'Emprunts et dettes financières', comptes: ['16', '17'], signe: -1 },
    { id: 'PA2', etat: 'bilan-passif', label: 'Provisions', comptes: ['15'], signe: -1 },
    { id: 'PA3', etat: 'bilan-passif', label: 'Fournisseurs et comptes rattachés', comptes: ['40'], signe: -1 },
    // Un client CRÉDITEUR (avance reçue, avoir non remboursé) est une dette.
    { id: 'PA4', etat: 'bilan-passif', label: 'Autres passifs courants', comptes: ['41', '42', '43', '44', '45', '46', '47', '48'], signe: -1 },
    { id: 'PA5', etat: 'bilan-passif', label: 'Concours bancaires', comptes: ['5'], signe: -1 },
    // Un compte de gestion peut changer de sens sans changer de nature : des avoirs de vente qui
    // dépassent les ventes d'un compte, un stock qui baisse (603), un rabais obtenu sur un achat.
    // Ils restent dans leur rubrique, en moins — les sortir de la liasse la faussait.
    { id: 'RE1', etat: 'resultat', label: 'Revenus', comptes: ['70', '71'], signe: -1, deuxSens: true },
    // 10.14.0 — le 75 est « Produits financiers » dans le plan de cette application : il n'a rien à
    // faire dans l'exploitation. Le 79 (transferts de charges), lui, y est chez lui.
    // Le 72 (production immobilisée) est un produit d'exploitation, et il n'avait aucune rubrique.
    { id: 'RE2', etat: 'resultat', label: 'Autres produits d\'exploitation', comptes: ['72', '73', '74', '79'], signe: -1, deuxSens: true },
    { id: 'RE3', etat: 'resultat', label: 'Achats consommés', comptes: ['60'], signe: 1, charge: true, deuxSens: true },
    { id: 'RE4', etat: 'resultat', label: 'Charges externes', comptes: ['61', '62'], signe: 1, charge: true, deuxSens: true },
    // 10.12.0 (U-03) — les charges sociales patronales (645, 647) font partie des charges de
    // PERSONNEL : c'est le 64 entier, et la paie du cabinet les y écrit. RE6 et RE11 portaient des
    // NOMS que le plan de cette même application dément : RE6 « Charges sociales » lisait le 65,
    // que le plan appelle « Charges financières » (un intérêt d'emprunt y devenait une charge
    // sociale) ; RE11 « Charges financières » lisait le 69, que le plan appelle « Impôt sur les
    // bénéfices ». Les comptes ne bougent pas, les noms suivent le plan, et l'ordre suit la lecture
    // d'un état de résultat : le financier après l'exploitation, l'impôt en dernier.
    { id: 'RE5', etat: 'resultat', label: 'Charges de personnel', comptes: ['64'], signe: 1, charge: true, deuxSens: true },
    { id: 'RE7', etat: 'resultat', label: 'Impôts et taxes', comptes: ['66'], signe: 1, charge: true, deuxSens: true },
    { id: 'RE8', etat: 'resultat', label: 'Dotations aux amortissements et provisions', comptes: ['68'], signe: 1, charge: true, deuxSens: true },
    // Les reprises (78) viennent en face des dotations (68) qu'elles défont.
    { id: 'RE12', etat: 'resultat', label: 'Reprises sur amortissements et provisions', comptes: ['78'], signe: -1, deuxSens: true },
    { id: 'RE9', etat: 'resultat', label: 'Autres charges', comptes: ['63'], signe: 1, charge: true, deuxSens: true },
    // 10.14.0 — « Produits financiers » lisait 76, 77, 78 et 79 : le prix d'un bien cédé (775, un
    // gain extraordinaire au plan), une reprise d'amortissement et un transfert de charges s'y
    // présentaient comme des produits de placement, et le vrai produit financier (75) était dans
    // l'exploitation. Le 76 reste ici : un cabinet habitué à l'autre plan y range ses intérêts.
    { id: 'RE10', etat: 'resultat', label: 'Produits financiers', comptes: ['75', '76'], signe: -1, deuxSens: true },
    { id: 'RE6', etat: 'resultat', label: 'Charges financières', comptes: ['65'], signe: 1, charge: true, deuxSens: true },
    // Le prix d'une cession (775) et la valeur du bien cédé (675) se lisent côte à côte, sous les noms
    // que le plan leur donne.
    { id: 'RE13', etat: 'resultat', label: 'Gains extraordinaires', comptes: ['77'], signe: -1, deuxSens: true },
    { id: 'RE14', etat: 'resultat', label: 'Pertes extraordinaires', comptes: ['67'], signe: 1, charge: true, deuxSens: true },
    { id: 'RE11', etat: 'resultat', label: 'Impôt sur les bénéfices', comptes: ['69'], signe: 1, charge: true, deuxSens: true }
  ];

  // Les deux NOMS livrés jusqu'à la 10.11.0, que le plan de l'application dément (voir RE6).
  // Une copie du cabinet qui porte encore l'un d'eux sur les MÊMES comptes est renommée ; une
  // rubrique que le cabinet a renommée lui-même est la sienne, et reste telle quelle.
  const NOMS_10_11_0 = {
    RE6: { label: 'Charges sociales', comptes: ['65'] },
    RE11: { label: 'Charges financières', comptes: ['69'] }
  };

  // 10.10.0 (C-08) — les trois rubriques de la 10.0.0 qui laissaient des comptes DEHORS, telles
  // qu'elles étaient livrées. Un cabinet qui a ouvert le modèle et cliqué « Enregistrer » sans rien
  // changer en porte une COPIE — et une copie ne suit pas un correctif. On ne remplace qu'une ligne
  // restée IDENTIQUE à celle d'alors : une rubrique que le cabinet a réécrite est la sienne.
  const LIASSE_10_0_0 = {
    AC4: { comptes: ['281', '282', '283'], signe: -1 },
    AC9: { comptes: ['42', '43', '44', '45', '46', '47'], signe: 1 },
    CP2: { comptes: ['11', '12'], signe: -1 },
    CP3: { comptes: ['13'], signe: -1 },
    PA4: { comptes: ['42', '43', '44', '45', '46', '47'], signe: -1 },
    RE10: { comptes: ['76'], signe: -1 },
    // Écrites en toutes lettres depuis la 10.14.0, qui a changé leurs comptes : les déduire du
    // modèle d'aujourd'hui ne reconnaîtrait plus la copie d'hier.
    RE2: { comptes: ['73', '74', '75'], signe: -1 },
    RE9: { comptes: ['63', '67'], signe: 1 }
  };
  const RE_10_0_0 = ['RE1', 'RE3', 'RE4', 'RE5', 'RE6', 'RE7', 'RE8', 'RE11'];
  // 10.14.0 — les rubriques livrées jusqu'à la 10.13.0 qui contredisaient le plan ou laissaient un
  // compte du plan dehors, TELLES QU'ELLES ÉTAIENT (drapeau « deux sens » compris), et les rubriques
  // nées pour les remplacer. Même règle : on ne touche qu'une ligne restée IDENTIQUE à celle d'alors,
  // et on n'ajoute une rubrique que si aucune ligne ne lit déjà ses comptes — sinon deux rubriques
  // se disputeraient le même compte. Une rubrique ajoutée se pose après sa voisine du modèle.
  const LIASSE_10_13 = {
    AC3: { comptes: ['21', '22', '23'], signe: 1 },
    AC9: { comptes: ['40', '42', '43', '44', '45', '46', '47'], signe: 1 },
    PA2: { comptes: ['14', '15'], signe: -1 },
    PA4: { comptes: ['41', '42', '43', '44', '45', '46', '47'], signe: -1 },
    RE2: { comptes: ['73', '74', '75'], signe: -1, deuxSens: true },
    RE9: { comptes: ['63', '67'], signe: 1, deuxSens: true },
    RE10: { comptes: ['76', '77', '78', '79'], signe: -1, deuxSens: true }
  };
  const RUBRIQUES_10_14 = ['AC11', 'AC12', 'AC13', 'CP5', 'RE12', 'RE13', 'RE14'];
  function migrerModeleLiasse(table) {
    if (!Array.isArray(table) || !table.length) return table;
    const livre = new Map(MODELE_LIASSE.map(r => [r.id, r]));
    const meme = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const renommer = r => {
      const v = r && NOMS_10_11_0[r.id];
      return v && r.label === v.label && meme(r.comptes || [], v.comptes)
        ? { ...r, label: livre.get(r.id).label } : r;
    };
    const out = table.map(r0 => {
      const r = renommer(r0);
      const neuf = livre.get(r && r.id);
      if (!neuf) return r;
      const v13 = LIASSE_10_13[r.id];
      if (v13 && !!r.deuxSens === !!v13.deuxSens && meme(r.comptes || [], v13.comptes) && Number(r.signe) === v13.signe) {
        return { ...r, comptes: neuf.comptes.slice() };
      }
      const vieux = LIASSE_10_0_0[r.id]
        || (RE_10_0_0.includes(r.id) ? { comptes: neuf.comptes, signe: neuf.signe } : null);
      if (!vieux || r.deuxSens) return r;
      if (!meme(r.comptes || [], vieux.comptes) || Number(r.signe) !== vieux.signe) return r;
      return { ...r, comptes: neuf.comptes.slice(), deuxSens: !!neuf.deuxSens };
    });
    // Une ligne « lit déjà » les comptes d'une rubrique neuve si elle porte ce préfixe ou un plus
    // précis — ou un préfixe plus COURT que le cabinet a écrit lui-même (une rubrique « 7 » pour
    // tous ses produits est son choix). Un préfixe plus court resté celui du modèle ne compte pas :
    // la rubrique neuve existe précisément pour lui reprendre ce compte (le 59 que « 5 » rangeait
    // en concours bancaire).
    const lit = p => out.some(r => (r.comptes || []).some(c0 => {
      const c = String(c0);
      if (c.startsWith(p)) return true;
      if (!p.startsWith(c)) return false;
      const neuf = livre.get(r.id);
      return !(neuf && meme(r.comptes || [], neuf.comptes));
    }));
    const ordre = MODELE_LIASSE.map(r => r.id);
    ordre.filter(id => RUBRIQUES_10_14.includes(id)).forEach(id => {
      const neuf = livre.get(id);
      if (out.some(r => r.id === id) || neuf.comptes.some(lit)) return;
      // Après la rubrique qui la précède dans le modèle, si la copie la porte ; sinon après la
      // dernière rubrique du même état ; sinon à la fin.
      const avant = ordre.slice(0, ordre.indexOf(id)).reverse().find(x => out.some(r => r.id === x));
      let i = avant ? out.findIndex(r => r.id === avant) + 1 : -1;
      if (i < 0) {
        const j = out.map(r => r.etat).lastIndexOf(neuf.etat);
        i = j < 0 ? out.length : j + 1;
      }
      out.splice(i, 0, { ...neuf, comptes: neuf.comptes.slice() });
    });
    return out;
  }

  const modeleLiasse = table => (Array.isArray(table) && table.length ? table : MODELE_LIASSE);

  // Un compte va dans la rubrique dont le préfixe est le PLUS LONG, parmi celles du bon SENS de
  // solde. Le sens compte : le 44 débiteur est une créance sur l'État, le même 44 créditeur est une
  // dette envers lui — les deux rubriques existent et portent le même préfixe. Sans ce départage,
  // la TVA à décaisser se retrouverait à l'actif.
  function rubriqueDuCompte(compte, solde, table) {
    const n = txt(compte);
    if (!n) return null;
    let best = null;
    modeleLiasse(table).forEach(r => {
      if (r.resultat) return;
      if (!r.deuxSens && solde > 0 && r.signe !== 1) return;
      if (!r.deuxSens && solde < 0 && r.signe !== -1) return;
      (r.comptes || []).forEach(p => {
        if (n.startsWith(p) && (!best || p.length > best.p.length)) best = { p, r };
      });
    });
    return best ? best.r : null;
  }

  // La liasse, déduite de la balance. Elle ne s'invente rien : chaque rubrique porte les comptes
  // qui l'ont remplie, et on peut donc l'ouvrir. Trois choses garanties et testées : actif =
  // passif, résultat du bilan = résultat de l'état de résultat, et AUCUN compte perdu.
  const contribution = l => round3(l.reduce((s, x) =>
    s + (x.montant == null ? 0 : ((x.deduit || x.charge) ? -x.montant : x.montant)), 0));

  function liasseDepuisLignes(lignes, ouverture, opts) {
    const o = opts || {};
    const table = modeleLiasse(o.modele);
    const libelle = o.libelle || (() => '');
    const bal = balanceDepuisLignes(lignes, ouverture || {}, libelle);
    const rows = bal.rows.filter(r => r.solde);
    const par = new Map(table.map(r => [r.id, { ...r, montant: 0, comptesVus: [] }]));
    const orphelins = [];
    let resultat = 0;
    rows.forEach(r => {
      // Les comptes de gestion font le résultat ; ils entrent AUSSI dans l'état de résultat.
      if (r.classe === '6' || r.classe === '7') resultat = round3(resultat - r.solde);
      const rub = rubriqueDuCompte(r.account, r.solde, table);
      if (!rub) { orphelins.push({ compte: r.account, libelle: r.label || '', solde: r.solde }); return; }
      const cible = par.get(rub.id);
      const m = round3(rub.signe * r.solde);
      cible.montant = round3(cible.montant + m);
      cible.comptesVus.push({ compte: r.account, libelle: r.label || '', montant: m });
    });
    const ligneResultat = par.get((table.find(r => r.resultat) || {}).id);
    if (ligneResultat) ligneResultat.montant = resultat;
    const etats = LIASSE_ETATS.map(e => {
      const l = table.filter(r => r.etat === e.id).map(r => {
        const x = par.get(r.id);
        return {
          id: r.id, label: r.label, comptes: r.comptes || [], deduit: !!r.deduit, charge: !!r.charge,
          // Une rubrique qu'AUCUN compte n'a remplie vaut `null`, jamais 0 : un zéro se recopie sur
          // un formulaire, un « — » se demande au comptable (règle 9.6.0).
          montant: x.comptesVus.length || r.resultat ? x.montant : null,
          detail: x.comptesVus,
          // Et la raison dit le SENS quand la rubrique n'en prend qu'un : « aucun compte 13 n'est
          // mouvementé » s'affichait sous un bandeau qui annonçait ce même 13, débiteur (C-08).
          raison: x.comptesVus.length || r.resultat ? '' : (r.comptes || []).length
            ? `Aucun compte ${r.comptes.join(', ')} ${r.deuxSens ? 'n\'est mouvementé' : `n'a de solde ${r.signe === 1 ? 'débiteur' : 'créditeur'}`}.`
            : 'Aucun compte n\'est rattaché à cette rubrique.'
        };
      });
      // UNE règle pour les trois états : ce qui est marqué `deduit` ou `charge` se retranche, le
      // reste s'ajoute. Deux règles distinctes divergeraient au premier état ajouté.
      const total = contribution(l);
      return { ...e, lignes: l, total };
    });
    const actif = etats.find(e => e.id === 'bilan-actif').total;
    const passif = etats.find(e => e.id === 'bilan-passif').total;
    const resultatEtat = etats.find(e => e.id === 'resultat').total;
    return {
      etats, orphelins, resultat, resultatEtat,
      totalActif: actif, totalPassif: passif,
      equilibre: round3(actif - passif) === 0,
      coherent: round3(resultat - resultatEtat) === 0,
      balance: bal
    };
  }

  // ------------------------------------------------------------ l'impôt annuel

  // Les natures de retraitement. Ce qui se réintègre et ce qui se déduit dépend du DROIT : la liste
  // livrée est un pense-bête, chaque ligne se saisit à la main avec son montant, et rien n'est
  // proposé par défaut. Le taux ne figure NULLE PART dans le code (règle 5.0.0).
  const RETRAITEMENTS = [
    { id: 'reintegration', label: 'Réintégration', signe: 1, aide: 'Charge comptabilisée que le droit fiscal n\'admet pas.' },
    { id: 'deduction', label: 'Déduction', signe: -1, aide: 'Produit comptabilisé que le droit fiscal n\'impose pas, ou charge déductible non comptabilisée.' },
    { id: 'deficit', label: 'Report déficitaire', signe: -1, aide: 'Déficit d\'un exercice antérieur imputé sur ce bénéfice.' },
    { id: 'amortissement', label: 'Amortissement différé', signe: -1, aide: 'Amortissement réputé différé en période déficitaire.' }
  ];

  function retraitementValide(r) {
    const motifs = [];
    if (!RETRAITEMENTS.some(x => x.id === txt(r && r.nature))) motifs.push('La nature de ce retraitement n\'est pas connue.');
    if (!txt(r && r.libelle)) motifs.push('Un retraitement sans libellé ne s\'explique pas devant un contrôle.');
    if (!(num(r && r.montant) > 0)) motifs.push('Le montant doit être positif : c\'est la NATURE qui dit dans quel sens il joue.');
    return { ok: !motifs.length, motifs };
  }

  // Le résultat fiscal, et l'impôt s'il y a un taux. `taux` vaut `null` tant que personne ne l'a
  // saisi — et l'impôt vaut alors `null`, que l'écran écrit « — » avec sa raison. Le minimum
  // d'impôt n'est PAS calculé : il dépend d'une règle de droit que personne n'a confirmée, et un
  // chiffre inventé sur une déclaration coûte plus cher qu'une case vide.
  function resultatFiscal(resultatComptable, retraitements, opts) {
    const o = opts || {};
    const rs = (Array.isArray(retraitements) ? retraitements : []).filter(r => retraitementValide(r).ok);
    const par = id => round3(rs.filter(r => txt(r.nature) === id).reduce((s, r) => s + num(r.montant), 0));
    const reintegrations = par('reintegration');
    const deductions = round3(par('deduction') + par('deficit') + par('amortissement'));
    const base = round3(num(resultatComptable) + reintegrations - deductions);
    const taux = o.taux == null || txt(o.taux) === '' ? null : num(o.taux);
    const imposable = base > 0 ? base : 0;
    return {
      resultatComptable: round3(num(resultatComptable)),
      reintegrations, deductions, base, imposable,
      deficitaire: base < 0,
      taux,
      impot: taux == null ? null : round3(imposable * taux / 100),
      raisonImpot: taux == null
        ? 'Aucun taux saisi : le taux d\'impôt dépend de la forme juridique, du secteur et de la loi de finances de l\'année. À VÉRIFIER\u2060 avec ton client et à saisir ici.'
        : '',
      lignes: rs.map(r => ({ ...r, signe: (RETRAITEMENTS.find(x => x.id === txt(r.nature)) || {}).signe || 1 }))
    };
  }

  // (plateforme) 1.73.0 — les salaires de l'année, par salarié : la part « salaires » de la déclaration annuelle
  // d'employeur. Déménagée de core.js (`employerAnnual`) dans le moteur commun : le Cabinet la prépare aussi pour ses
  // clients, sur les bulletins de leur paie, et une copie diverge. Sur la forme de l'entreprise (`employees`, `payslips` et
  // leur `computed`) ; le Cabinet y met ses salariés et ses bulletins. Le total d'une colonne est la somme de ses lignes.
  function salairesDeLAnnee(data, year) {
    const y = Number(year);
    const byEmp = {};
    ((data && data.payslips) || []).filter(p => Number(p.year) === y).forEach(p => {
      const c = p.computed || {};
      const emp = (data.employees || []).find(x => x.id === p.employeeId) || {};
      const e = byEmp[p.employeeId] || (byEmp[p.employeeId] = {
        employeeId: p.employeeId, name: emp.name || '', cin: emp.cin || '', cnss: emp.cnss || '',
        position: emp.position || '', months: 0, gross: 0, cnss_: 0, taxable: 0, irpp: 0, css: 0, net: 0
      });
      e.months += 1;
      e.gross = round3(e.gross + (c.gross || 0));
      e.cnss_ = round3(e.cnss_ + (c.cnssEmployee || 0));
      e.taxable = round3(e.taxable + ((c.annualTaxable || 0) / 12));
      e.irpp = round3(e.irpp + (c.irpp || 0));
      e.css = round3(e.css + (c.css || 0));
      e.net = round3(e.net + (c.net || 0));
    });
    const rows = Object.values(byEmp).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    const sum = f => round3(rows.reduce((s, r) => s + (Number(f(r)) || 0), 0));
    return { year: y, employees: rows.length, rows,
      gross: sum(r => r.gross), cnss: sum(r => r.cnss_), irpp: sum(r => r.irpp), css: sum(r => r.css), net: sum(r => r.net) };
  }
  // Les colonnes de l'état, dans le fichier CSV des deux applications : [clé, libellé, montant ?]. « Net des bulletins » :
  // ce que les bulletins portent, payé ou non (l'entreprise disait « Net versé », le nom de sa tuile qui ne compte que les
  // bulletins payés — deux chiffres sous un nom).
  const COLONNES_SALAIRES_ANNEE = [['name', 'Salarié'], ['cin', 'CIN'], ['cnss', 'N° CNSS'], ['months', 'Mois payés'],
    ['gross', 'Brut annuel', true], ['cnss_', 'CNSS retenue', true], ['irpp', 'IRPP retenu', true], ['css', 'Solidarité', true],
    ['net', 'Net des bulletins', true]];

  // (plateforme) 1.73.0 — la déclaration d'employeur du livre confrontée aux bulletins de l'exercice : deux chemins, un
  // chiffre. Les salaires (le 64 hors charges sociales) face au brut des bulletins ; les retenues sur salaires (le 4321 : l'IRPP
  // et la contribution sociale de solidarité, comme l'écriture de paie les y porte) face à ce que les bulletins retiennent.
  // Un écart se dit, avec ce qui le fait d'ordinaire ; il ne bloque rien.
  function ecartsEmployeur(employeur, salaires) {
    const s = salaires || {};
    const bulletins = { salaires: round3(num(s.gross)), irpp: round3(num(s.irpp) + num(s.css)) };
    const causes = {
      salaires: ['une écriture de paie au brouillard ou pas encore passée', 'une charge de personnel saisie à la main au 64'],
      irpp: ['une écriture de paie au brouillard ou pas encore passée', 'une retenue saisie à la main au compte']
    };
    return ((employeur && employeur.cases) || []).filter(c => bulletins[c.id] !== undefined).map(c => {
      const ecart = round3(num(c.montant) - bulletins[c.id]);
      return { id: c.id, livre: round3(num(c.montant)), bulletins: bulletins[c.id], ecart,
        cause: ecart < 0 ? `Le livre porte moins : ${causes[c.id][0]}.` : `Le livre porte plus : ${causes[c.id][1]}.` };
    }).filter(x => Math.abs(x.ecart) > 0.0005);
  }

  // La déclaration annuelle d'employeur, lue dans le LIVRE. Elle porte DEUX choses distinctes
  // qu'on confond (règle 5.2.0) : les salaires versés, et les retenues à la source pratiquées sur
  // des fournisseurs. Les deux figurent sur le même formulaire. (plateforme) 1.73.0 — les masses ;
  // le détail par bénéficiaire se lit sur les bulletins (`salairesDeLAnnee`), et s'y confronte
  // (`ecartsEmployeur`). La v10 disait que le cabinet n'a pas les bulletins : sur la plateforme, il les a.
  function employeurAnnuel(livre, opts) {
    const o = opts || {};
    const lignes = lignesDuLivre(livre, { du: livre.exercice.du, au: livre.exercice.au });
    const bal = balanceDepuisLignes(lignes, {}, () => '');
    const masse = pref => round3(bal.rows.filter(r => String(r.account).startsWith(pref))
      .reduce((s, r) => s + r.debit - r.credit, 0));
    // (plateforme) 1.73.0 — les retenues de l'EXERCICE : ce que ses écritures ont porté au crédit du compte, moins ce que
    // leurs contre-passations et extournes en ont retiré. La v10 lisait le SOLDE du compte, qui n'est que ce qui reste à
    // verser : chaque versement au Trésor le débite, et au 31 décembre il ne restait que la retenue du dernier mois. Les
    // à-nouveaux (le reste de l'an passé) n'en sont pas. Un débit qui n'est pas un miroir est un versement : une
    // régularisation passée en débit direct ne se retranche donc pas (À VÉRIFIER au premier dossier réel).
    // (1.390.392) Une OD qui déplace le solde d'un compte du rôle à l'autre (4321 → 432100) ne retient rien.
    const lecteur = (compte, role) => (txt(compte) ? { debut: txt(compte), lit: c => c.startsWith(txt(compte)) } : lecteurDuRole(livre, role));
    const irpp = lecteur(o.compteIrpp, 'irpp'), rs = lecteur(o.compteRs, 'rsOperee');
    const credit = ({ lit }) => {
      const L = lignes.filter(l => lit(String(l.account)) && l.journal !== 'AN'), parE = new Map();
      L.forEach(l => parE.set(l.ecritureId, round3((parE.get(l.ecritureId) || 0) + num(l.debit) - num(l.credit))));
      return round3(L.filter(l => Math.abs(parE.get(l.ecritureId)) >= 0.0005).reduce((s, l) => s + (l.contrepasseDe || l.extourneDe ? -num(l.debit) : num(l.credit)), 0));
    };
    // 10.12.0 (U-03) — les charges patronales se lisent là où la paie les ÉCRIT (645, et 647 que le
    // plan nomme « charges sociales légales »), jamais dans le 65 que le plan appelle « charges
    // financières ». Et les salaires sont le 64 MOINS ces charges : lire le 64 entier comptait les
    // charges sociales deux fois, une fois dans chaque case.
    const comptesCharges = (Array.isArray(o.comptesCharges) && o.comptesCharges.length
      ? o.comptesCharges : [...new Set([lecteurDuRole(livre, 'chargesPatronales').debut, '647'])]).map(txt);
    const charges = round3(comptesCharges.reduce((s, c) => s + masse(c), 0));
    const cases = [
      { id: 'salaires', label: 'Salaires et traitements versés', montant: round3(masse('64') - charges),
        comptes: [`64 hors ${comptesCharges.join(', ')}`] },
      { id: 'charges', label: 'Charges sociales patronales', montant: charges, comptes: comptesCharges },
      // 1.351.0 — les retenues se lisent là où le logiciel les ÉCRIT : le compte du RÔLE (4352 pour une retenue opérée sur un
      // fournisseur, celui de la déclaration du mois et de la Banque). La case lisait un « 4322 » que rien n'écrit : elle
      // répondait « aucun mouvement » à un dossier qui avait retenu toute l'année (un rôle désigne le compte, 10.12.0).
      { id: 'irpp', label: 'Retenues à la source sur salaires', montant: credit(irpp), comptes: [irpp.debut] },
      { id: 'rsFournisseurs', label: 'Retenues à la source sur fournisseurs', montant: credit(rs), comptes: [rs.debut] }
    ].map(c => c.montant ? c : { ...c, montant: null, raison: `Aucun mouvement sur ${c.comptes.join(', ')} dans cet exercice.` });
    return { exercice: livre.exercice.annee, cases };
  }

  // ------------------------------------------------- la révision et les questions (9.10.0)
  //
  // Le dossier de travail du comptable, et le seul mécanisme du projet qui remonte du cabinet vers
  // le client. Trois principes, et ils ne bougent pas :
  //
  //  1. **Le cabinet n'écrit JAMAIS chez le client** (Cabinet 1.0.0). Une question n'est pas une
  //     écriture : c'est une demande, qui part scellée, s'affiche en face de la pièce, et attend.
  //     Le client répond ou ne répond pas ; rien de ce qui arrive ici ne touche à ses chiffres.
  //  2. **La méthode de révision appartient au comptable.** Les sept cycles sont nommés dans la
  //     spécification — trésorerie, ventes-clients, achats-fournisseurs, immobilisations,
  //     personnel, fiscal, capitaux — mais le rattachement d'un compte à son cycle est une table
  //     de PRÉFIXES entièrement surchargeable : un cabinet qui range son 47 ailleurs le range
  //     ailleurs. La table PROPOSE (5.0.0, 8.3.0), elle n'enferme pas.
  //  3. **Le questionnaire de fin d'exercice part VIDE.** Les cinq questions les plus fréquentes
  //     du pilote ne sont pas connues ; les inventer serait écrire sa méthode à sa place, et un
  //     dossier de travail imposé par un logiciel ne sert à personne. La valeur par défaut d'une
  //     règle qu'on ne connaît pas est celle qui ne fait rien (9.1.1).

  // (1.348.0) Rangés selon le plan que l'application propose (À VÉRIFIER) : 43 est l'État (fiscal), 45 les organismes
  // sociaux (personnel : la CNSS 4531 était « hors cycle »), 4321 l'impôt retenu sur les salaires (personnel), 44 les
  // associés et 65 les charges financières (capitaux et emprunts). La table d'avant mettait 43 dans le personnel ET le
  // fiscal : à longueur égale le premier gagnait, et la retenue à la source sur les fournisseurs (4352) se révisait
  // avec les salaires.
  const CYCLES_REVISION = [
    { id: 'tresorerie', label: 'Trésorerie', prefixes: ['5'] },
    { id: 'ventes', label: 'Ventes et clients', prefixes: ['41', '70', '73'] },
    { id: 'achats', label: 'Achats et fournisseurs', prefixes: ['40', '60', '61', '62', '63'] },
    { id: 'immobilisations', label: 'Immobilisations', prefixes: ['2', '68', '78'] },
    { id: 'personnel', label: 'Personnel', prefixes: ['42', '4321', '45', '64'] },
    { id: 'fiscal', label: 'Fiscal', prefixes: ['43', '66', '67', '69'] },
    { id: 'capitaux', label: 'Capitaux et emprunts', prefixes: ['1', '44', '65'] }
  ];
  // Les tables que SkanFact a PROPOSÉES par le passé. Enregistrer le questionnaire enregistre aussi la table affichée :
  // un cabinet qui n'a jamais touché à ses cycles en garde donc une copie, que la correction d'ici n'atteindrait pas.
  // Une table identique à une table proposée se lit comme « non écrite » : elle suit la proposition du jour. Une
  // table que le cabinet a changée, même d'un préfixe, reste la sienne.
  const CYCLES_PROPOSES_AVANT = [[
    ['tresorerie', 'Trésorerie', ['5']], ['ventes', 'Ventes et clients', ['41', '70', '73']],
    ['achats', 'Achats et fournisseurs', ['40', '60', '61', '62', '65']], ['immobilisations', 'Immobilisations', ['2', '68', '78']],
    ['personnel', 'Personnel', ['42', '43', '64']], ['fiscal', 'Fiscal', ['436', '43', '44', '66', '67', '69']],
    ['capitaux', 'Capitaux et emprunts', ['1']]
  ], CYCLES_REVISION.map(c => [c.id, c.label, c.prefixes])];
  const formeCycles = t => JSON.stringify((t || []).map(c => Array.isArray(c) ? c : [txt(c.id), txt(c.label), (c.prefixes || []).map(p => txt(p))]));
  function cyclesEcrits(cycles) {
    if (!Array.isArray(cycles) || !cycles.length) return [];
    const f = formeCycles(cycles);
    return CYCLES_PROPOSES_AVANT.some(t => formeCycles(t) === f) ? [] : cycles;
  }
  const cyclesEnVigueur = cycles => { const t = cyclesEcrits(cycles); return t.length ? t : CYCLES_REVISION; };

  // Le cycle d'un compte : le préfixe le plus LONG gagne, jamais l'ordre du tableau (même règle
  // que `libelleDuPlan` et que `compteDuLibelle`). Sans ça, le résultat
  // dépendrait de l'ordre dans lequel les cycles ont été écrits — 436 irait en « personnel »
  // ou en « fiscal » selon le jour.
  function cycleDuCompte(compte, cycles) {
    const n = txt(compte);
    if (!n) return '';
    let best = null;
    cyclesEnVigueur(cycles).forEach(c => {
      (c.prefixes || []).forEach(p => {
        if (n.startsWith(p) && (!best || p.length > best.p.length)) best = { p, id: c.id };
      });
    });
    return best ? best.id : '';
  }

  const libelleCycle = (id, cycles) => {
    const c = cyclesEnVigueur(cycles).find(x => x.id === id);
    return c ? c.label : '';
  };

  // La révision d'une période. `periode` vaut soit un mois (`AAAA-MM`), soit l'exercice (`AAAA`) :
  // on révise un mois pour arrêter une TVA, et l'exercice pour arrêter un bilan. C'est la même
  // fiche, parce que ce sont les mêmes gestes.
  function revisionVide(periode) {
    return {
      periode: txt(periode), faite: false, faiteLe: null, faitePar: '',
      comptes: [], notes: [], questionnaire: []
    };
  }

  const revisionDe = (livre, periode) =>
    ((livre && livre.revisions) || []).find(r => txt(r.periode) === txt(periode)) || null;

  function assurerRevision(livre, periode) {
    let r = revisionDe(livre, periode);
    if (!r) { r = revisionVide(periode); livre.revisions = (livre.revisions || []).concat([r]); }
    ['comptes', 'notes', 'questionnaire'].forEach(k => { if (!Array.isArray(r[k])) r[k] = []; });
    return r;
  }

  // La feuille maîtresse d'un cycle (F-9.10.0-02) : chaque compte du cycle avec son ouverture, ses
  // mouvements, son solde — et son état de revue. C'est le tableau qu'un comptable appelle « lead
  // schedule », et il n'apprend rien sans la VARIATION : c'est elle qui désigne ce qu'il faut
  // regarder. Un compte qui n'a pas bougé et dont le solde est nul ne se révise pas.
  function feuilleMaitresse(livre, cycleId, opts) {
    const o = opts || {};
    const cycles = o.cycles;
    // Une feuille maîtresse se bâtit sur les VALIDÉES : on ne révise pas un brouillard, qui par
    // définition n'est pas encore un fait. `brouillard: true` reste possible pour regarder ce qui
    // attend, et les contrôles le NOMMENT avant d'arrêter une révision.
    // (1.378.1, issue 9 CABDECLARER-5) L'OUVERTURE est celle de la Balance de la même période : les soldes repris, tout ce
    // qui précède le premier jour, ET les à-nouveaux (journal AN). Sur octobre, la banque s'ouvrait à 0 et son « solde »
    // n'était que le mouvement du mois (1 147,798 pour 57 562,607) : le réviseur pointait un chiffre faux contre son
    // relevé. Sur l'exercice, l'à-nouveau comptait en mouvement : la « variation » répétait le solde.
    const du = o.du || livre.exercice.du, au = o.au || livre.exercice.au;
    const ouverture = soldesDepuisOuverture(livre);
    const lignes = [];
    lignesDuLivre(livre, { brouillard: !!o.brouillard }).forEach(l => {
      if (l.date > au) return;
      if (l.date < du || l.journal === 'AN') ouverture[l.account] = round3((ouverture[l.account] || 0) + num(l.debit) - num(l.credit));
      else lignes.push(l);
    });
    const bal = balanceDepuisLignes(lignes, ouverture, c => nomDuCompte(livre, c));
    const rev = revisionDe(livre, o.periode || String(livre.exercice.annee));
    const vus = new Map(((rev && rev.comptes) || []).map(c => [txt(c.compte), c]));
    const rows = bal.rows
      .filter(r => !cycleId || cycleDuCompte(r.account, cycles) === cycleId)
      .map(r => {
        const v = vus.get(txt(r.account));
        return {
          compte: r.account, libelle: r.label, cycle: cycleDuCompte(r.account, cycles),
          ouverture: r.ouverture, debit: r.debit, credit: r.credit, solde: r.solde,
          variation: round3(r.solde - r.ouverture), lignes: r.lignes,
          revu: !!v, revuLe: (v && v.revuLe) || null, revuPar: (v && v.revuPar) || '', note: (v && v.note) || ''
        };
      });
    const tot = rows.reduce((s, r) => ({
      ouverture: round3(s.ouverture + r.ouverture), debit: round3(s.debit + r.debit),
      credit: round3(s.credit + r.credit), solde: round3(s.solde + r.solde)
    }), { ouverture: 0, debit: 0, credit: 0, solde: 0 });
    return {
      cycle: cycleId, label: libelleCycle(cycleId, cycles), rows,
      totaux: { ...tot, variation: round3(tot.solde - tot.ouverture) },
      revus: rows.filter(r => r.revu).length, total: rows.length
    };
  }

  const nomDuCompte = (livre, compte) => {
    const c = ((livre && livre.plan) || []).find(x => txt(x.compte) === txt(compte));
    return (c && c.libelle) || libelleDuPlan(compte) || '';
  };

  // Le dossier de révision au complet (F-9.10.0-01) : un cycle par feuille, et l'avancement.
  function dossierDeRevision(livre, opts) {
    const o = opts || {};
    const periode = txt(o.periode) || String(livre.exercice.annee);
    const cycles = cyclesEnVigueur(o.cycles);
    const bornes = /^\d{4}-\d{2}$/.test(periode)
      ? { du: `${periode}-01`, au: finDuMois(periode) }
      : { du: livre.exercice.du, au: livre.exercice.au };
    const feuilles = cycles.map(c => feuilleMaitresse(livre, c.id, { ...o, ...bornes, periode, cycles }));
    // Les comptes qu'aucun cycle ne réclame. On les MONTRE plutôt que de les perdre : un compte
    // hors cycle est exactement celui qu'une révision doit voir (règle du « Compte hors plan »).
    const hors = feuilleMaitresse(livre, '', { ...o, ...bornes, periode, cycles })
      .rows.filter(r => !r.cycle);
    const rev = revisionDe(livre, periode);
    const revus = feuilles.reduce((s, f) => s + f.revus, 0) + hors.filter(r => r.revu).length;
    const total = feuilles.reduce((s, f) => s + f.total, 0) + hors.length;
    return {
      periode, du: bornes.du, au: bornes.au, feuilles, hors,
      revus, total, reste: total - revus,
      faite: !!(rev && rev.faite), faiteLe: (rev && rev.faiteLe) || null, faitePar: (rev && rev.faitePar) || '',
      notes: (rev && rev.notes) || [], questionnaire: (rev && rev.questionnaire) || []
    };
  }

  const finDuMois = m => {
    const [a, mo] = String(m).split('-').map(Number);
    return new Date(Date.UTC(a, mo, 0)).toISOString().slice(0, 10);
  };

  // Signer un compte (F-9.10.0-03). C'est un pointage, donc il se DÉFAIT (7.12.0) : `revu: false`
  // retire la ligne. Un dossier de révision qu'on ne peut pas corriger ne se remplit pas.
  function signerCompte(livre, periode, compte, qui, quand, opts) {
    const o = opts || {};
    const r = assurerRevision(livre, periode);
    const n = txt(compte);
    if (!n) return { ok: false, motif: 'Aucun compte désigné.' };
    r.comptes = r.comptes.filter(c => txt(c.compte) !== n);
    if (o.revu === false) return { ok: true, revu: false, compte: n };
    r.comptes.push({ compte: n, revuLe: Number(quand) || 0, revuPar: txt(qui), note: txt(o.note) });
    return { ok: true, revu: true, compte: n };
  }

  // Une note de revue (F-9.10.0-05). Elle porte son cycle quand elle en vise un, et son auteur
  // toujours : une note de superviseur sans nom ne vaut rien devant un contrôle.
  function ajouterNoteRevue(livre, periode, note, qui, quand) {
    const texte = txt(note && note.texte);
    if (!texte) return { ok: false, motif: 'Une note de revue sans texte n\'apprend rien.' };
    const r = assurerRevision(livre, periode);
    const n = {
      id: idEcriture(quand), texte, cycle: txt(note && note.cycle),
      compte: txt(note && note.compte), par: txt(qui), le: Number(quand) || 0,
      levee: false, leveeLe: null, leveePar: ''
    };
    r.notes.push(n);
    return { ok: true, note: n };
  }

  function leverNoteRevue(livre, periode, id, qui, quand, levee) {
    const r = revisionDe(livre, periode);
    const n = r && (r.notes || []).find(x => x.id === id);
    if (!n) return { ok: false, motif: 'Cette note de revue n\'existe plus.' };
    n.levee = levee !== false;
    n.leveeLe = n.levee ? (Number(quand) || 0) : null;
    n.leveePar = n.levee ? txt(qui) : '';
    return { ok: true, note: n };
  }

  // Le questionnaire de fin d'exercice (F-9.10.0-06). Il part VIDE, et c'est le cabinet qui
  // l'écrit — une fois, au niveau du cabinet (`modeles`), puis il se pose sur chaque exercice.
  function poserQuestionnaire(livre, periode, modeles, qui, quand) {
    const r = assurerRevision(livre, periode);
    const deja = new Set(r.questionnaire.map(q => txt(q.question)));
    let poses = 0;
    (Array.isArray(modeles) ? modeles : []).forEach(m => {
      const q = txt(typeof m === 'string' ? m : m && m.question);
      if (!q || deja.has(q)) return;
      r.questionnaire.push({ id: idEcriture(quand), question: q, reponse: '', par: '', le: null });
      deja.add(q); poses++;
    });
    trace(livre, qui, 'questionnaire', `${periode} : ${plFr(poses, 'question posée', 'questions posées')}`, quand);
    return { ok: true, poses, total: r.questionnaire.length };
  }

  function repondreQuestionnaire(livre, periode, id, reponse, qui, quand) {
    const r = revisionDe(livre, periode);
    const q = r && (r.questionnaire || []).find(x => x.id === id);
    if (!q) return { ok: false, motif: 'Cette question n\'existe plus.' };
    q.reponse = txt(reponse); q.par = txt(qui); q.le = Number(quand) || 0;
    return { ok: true, question: q };
  }

  // Arrêter la révision d'une période. Les contrôles NOMMENT sans bloquer (règle 6.0.0) : une
  // révision arrêtée avec deux comptes non signés vaut mieux qu'une révision jamais arrêtée parce
  // que l'application faisait la difficile.
  function controlesRevision(livre, periode, opts) {
    const d = dossierDeRevision(livre, { ...(opts || {}), periode });
    const c = [];
    const brouillards = (livre.ecritures || []).filter(e => e.statut === 'brouillard'
      && e.date >= d.du && e.date <= d.au).length;
    if (brouillards) c.push({ id: 'brouillard', gravite: 'attention', texte: `${plFr(brouillards, 'écriture est encore au brouillard', 'écritures sont encore au brouillard')} sur la période, donc hors des feuilles maîtresses.` });
    if (d.reste) c.push({ id: 'comptes', gravite: 'info', texte: `${plFr(d.reste, 'compte n\'est pas signé', 'comptes ne sont pas signés')}.` });
    const ouvertes = (d.notes || []).filter(n => !n.levee).length;
    if (ouvertes) c.push({ id: 'notes', gravite: 'attention', texte: `${plFr(ouvertes, 'note de revue n\'est pas levée', 'notes de revue ne sont pas levées')}.` });
    const sansReponse = (d.questionnaire || []).filter(q => !txt(q.reponse)).length;
    if (sansReponse) c.push({ id: 'questionnaire', gravite: 'info', texte: `${plFr(sansReponse, 'question du questionnaire est sans réponse', 'questions du questionnaire sont sans réponse')}.` });
    // 10.13.0 (test humain du pont) — une question qu'on vient de poser « attendait sa réponse »
    // alors qu'elle n'était pas encore partie : le comptable pouvait attendre un client qui ne l'a
    // jamais reçue. Les deux états se disent séparément, et le premier nomme le geste qui l'envoie.
    const qs = questionsOuvertes(livre, { periode });
    // (plateforme) 1.388.86 — une question part quand on la pose ; celle qui n'est pas partie a été gardée pour plus
    // tard, ou posée par une saisie et attend qu'on l'envoie.
    const aEnvoyer = qs.filter(q => !q.envoyeeLe).length;
    const enAttente = qs.length - aEnvoyer;
    if (aEnvoyer) c.push({ id: 'questions', gravite: 'attention', envoyer: true, texte: `${plFr(aEnvoyer, 'question au client n\'est pas encore partie', 'questions au client ne sont pas encore parties')} : ${aEnvoyer > 1 ? 'elles attendent, gardées,' : 'elle attend, gardée,'} dans ta conversation avec le client et ${aEnvoyer > 1 ? 'partiront' : 'partira'} avec ton prochain message, ou tout de suite par le bouton d'envoi.` });
    if (enAttente) c.push({ id: 'questions-attente', gravite: 'attention', texte: `${plFr(enAttente, 'question au client attend sa réponse', 'questions au client attendent leur réponse')}.` });
    return c;
  }

  function arreterRevision(livre, periode, qui, quand, opts) {
    const o = opts || {};
    const r = assurerRevision(livre, periode);
    if (o.faite === false) {
      r.faite = false; r.faiteLe = null; r.faitePar = '';
      trace(livre, qui, 'revision', `${periode} : révision rouverte`, quand);
      return { ok: true, faite: false, controles: controlesRevision(livre, periode, o) };
    }
    const controles = controlesRevision(livre, periode, o);
    r.faite = true; r.faiteLe = Number(quand) || 0; r.faitePar = txt(qui);
    trace(livre, qui, 'revision', `${periode} : révision arrêtée`, quand);
    return { ok: true, faite: true, controles };
  }

  // ------------------------------------------------------------------- les questions au client

  // Ce qu'on attend en retour. Trois valeurs seulement, et « correction proposée » n'en est PAS
  // une : le format d'une correction venue du client n'est pas décidé (il attend les cinq
  // questions les plus fréquentes du pilote), et une case qu'on ne sait pas traiter est pire
  // qu'une case absente.
  const QUESTION_ATTENDUS = [
    { id: 'piece', label: 'Une pièce justificative' },
    { id: 'explication', label: 'Une explication' },
    { id: 'confirmation', label: 'Une confirmation' }
  ];
  function questionValide(q) {
    const motifs = [];
    if (!txt(q && q.texte)) motifs.push('Une question sans texte n\'apprend rien au client.');
    if (txt(q && q.attendu) && !QUESTION_ATTENDUS.some(a => a.id === txt(q.attendu))) {
      motifs.push('Ce que la question attend en retour n\'est pas connu.');
    }
    return { ok: !motifs.length, motifs };
  }

  // Une question naît depuis la LIGNE (F-9.10.0-07) : elle porte le compte, l'écriture et la pièce
  // sur lesquels elle est née. C'est ce qui permet à SkanFact de l'afficher EN FACE de la pièce
  // plutôt que dans une liste que personne n'ouvre — et c'est tout l'intérêt du mécanisme.
  function ajouterQuestion(livre, question, qui, quand) {
    const v = questionValide(question);
    if (!v.ok) return { ok: false, motifs: v.motifs };
    const src = question || {};
    const e = txt(src.ecritureId) && (livre.ecritures || []).find(x => x.id === txt(src.ecritureId));
    const q = {
      id: idEcriture(quand),
      creeLe: Number(quand) || 0, creePar: txt(qui),
      periode: txt(src.periode) || (e ? String(e.date || '').slice(0, 7) : ''),
      cycle: txt(src.cycle) || cycleDuCompte(src.compte, src.cycles),
      compte: txt(src.compte), ecritureId: txt(src.ecritureId),
      piece: txt(src.piece) || (e ? txt(e.piece) : ''),
      numero: e ? (Number(e.numero) || null) : null,
      montant: num(src.montant),
      objet: txt(src.objet), texte: txt(src.texte),
      attendu: txt(src.attendu) || 'explication',
      // (plateforme) 1.388.86 — le jour de son envoi (0 : pas encore partie), sa date « pour le », ses relances.
      statut: 'ouverte', envoyeeLe: 0, pourLe: txt(src.pour), relances: 0, relanceLe: 0, reponse: null, closeLe: null, closePar: ''
    };
    livre.questions = (livre.questions || []).concat([q]);
    trace(livre, qui, 'question', `${q.piece || q.compte || q.periode} : ${q.objet || q.texte.slice(0, 40)}`, quand);
    return { ok: true, question: q };
  }

  function modifierQuestion(livre, id, champs, qui, quand) {
    const q = ((livre && livre.questions) || []).find(x => x.id === id);
    if (!q) return { ok: false, motifs: ['Cette question n\'existe plus.'] };
    if (q.statut === 'repondue' || q.statut === 'close') {
      return { ok: false, motifs: ['Cette question a reçu sa réponse : elle ne se réécrit plus.'] };
    }
    const c = champs || {};
    const v = questionValide({ texte: c.texte == null ? q.texte : c.texte, attendu: c.attendu == null ? q.attendu : c.attendu });
    if (!v.ok) return { ok: false, motifs: v.motifs };
    ['objet', 'texte', 'attendu', 'cycle', 'compte'].forEach(k => { if (c[k] != null) q[k] = txt(c[k]); });
    if (c.pour !== undefined) q.pourLe = txt(c.pour);
    trace(livre, qui, 'question', `${q.piece || q.compte} : question modifiée`, quand);
    return { ok: true, question: q };
  }

  function supprimerQuestion(livre, id, qui, quand) {
    const q = ((livre && livre.questions) || []).find(x => x.id === id);
    if (!q) return { ok: false, motifs: ['Cette question n\'existe plus.'] };
    if (q.envoyeeLe) {
      return { ok: false, motifs: ['Cette question est déjà partie chez le client : elle se ferme, elle ne s\'efface pas.'] };
    }
    livre.questions = (livre.questions || []).filter(x => x.id !== id);
    trace(livre, qui, 'question', 'question retirée', quand);
    return { ok: true };
  }

  function fermerQuestion(livre, id, qui, quand, ouvrir) {
    const q = ((livre && livre.questions) || []).find(x => x.id === id);
    if (!q) return { ok: false, motifs: ['Cette question n\'existe plus.'] };
    if (ouvrir) {
      q.statut = q.reponse ? 'repondue' : (q.envoyeeLe ? 'envoyee' : 'ouverte');
      q.closeLe = null; q.closePar = '';
    } else {
      q.statut = 'close'; q.closeLe = Number(quand) || 0; q.closePar = txt(qui);
    }
    return { ok: true, question: q };
  }

  // Ce qui part chez le client. Les questions CLOSES ne partent pas — elles ont trouvé leur
  // réponse ailleurs, et les renvoyer ferait chercher au client quelque chose qui n'existe plus.
  function questionsAEnvoyer(livre, opts) {
    const o = opts || {};
    return ((livre && livre.questions) || []).filter(q => {
      if (q.statut === 'close' || q.statut === 'repondue') return false;
      // 10.12.0 — une ANNÉE contient ses mois. La révision de l'exercice se demande sur « 2026 », une
      // question naît sur le mois de sa pièce (« 2026-08 ») : comparées à l'identique, les questions
      // de l'année n'existaient pour aucun contrôle de l'exercice — « arrêter la révision » se faisait
      // sans dire qu'un client attendait une réponse. C'est la vitrine de l'exemple qui l'a montré.
      if (o.periode && txt(q.periode) !== txt(o.periode) && !txt(q.periode).startsWith(txt(o.periode) + '-')) return false;
      return true;
    });
  }

  const questionsOuvertes = (livre, opts) => questionsAEnvoyer(livre, opts);

  // ------------------------------------------------------------ côté client (F-9.10.0-08 à 10)
  //
  // Ces fonctions vivent ici plutôt que dans core.js parce qu'elles ne prennent pas `data` : elles prennent une LISTE de
  // questions (règle de découpage 9.1.0). core.js les réexporte. (plateforme) 1.388.86 — les questions arrivent du
  // serveur, plus d'un fichier : la fusion des envois reçus et le décompte des réceptions sont partis avec le fichier.

  // Les questions qui visent UNE pièce. C'est ce que l'écran d'un devis, d'une facture ou d'un
  // achat affiche en face du document (F-9.10.0-08). On compare sur le numéro de pièce, seule
  // chose que les deux applications nomment pareil.
  function questionsDeLaPiece(liste, numero) {
    const n = txt(numero);
    if (!n) return [];
    return (Array.isArray(liste) ? liste : []).filter(q => txt(q.piece) === n && !(q.reponse && txt(q.reponse.texte)));
  }

  function repondreQuestion(liste, id, reponse, quand) {
    const out = (Array.isArray(liste) ? liste : []).map(q => {
      if (txt(q.id) !== txt(id)) return q;
      return { ...q, reponse: {
        texte: txt(reponse && reponse.texte), le: Number(quand) || 0,
        piece: reponse && reponse.piece ? { nom: txt(reponse.piece.nom), sha256: txt(reponse.piece.sha256) } : null
      } };
    });
    const q = out.find(x => txt(x.id) === txt(id));
    if (!q) return { ok: false, motif: 'Cette question n\'existe plus.' };
    if (!txt(q.reponse.texte) && !q.reponse.piece) {
      return { ok: false, motif: 'Une réponse vide n\'apprend rien à ton comptable.' };
    }
    return { ok: true, liste: out, question: q };
  }

  // (plateforme) 1.388.86 — les questions dont la date « pour le » est passée sans réponse (jour `aujourdhui`, AAAA-MM-JJ).
  // C'est la même règle des deux côtés : le cabinet la lit sur ses questions, le client sur celles qu'il a reçues ; elles
  // se relancent par e-mail chaque semaine, et le comptable ne peut pas arrêter le mois tant qu'elles restent en l'air.
  const questionsEnRetard = (liste, aujourdhui) => (Array.isArray(liste) ? liste : [])
    .filter(q => !(q.reponse && (txt(q.reponse.texte) || q.reponse.piece)) && txt(q.pourLe) && txt(q.pourLe) < txt(aujourdhui));

  // ---------- la pièce équilibrée et l'amortissement (9.6.1) ----------
  //
  // Ces deux moteurs vivaient dans core.js depuis la 3.5.0 et la 6.3.0. Ils n'y avaient plus leur
  // place : aucun ne prend `data`, tous prennent un OBJET (une pièce, un bien) — c'est très
  // exactement la règle de découpage posée en 9.1.0. Et le Cabinet, qui ne charge pas core.js, en a
  // besoin dès la 9.7.0 pour les dossiers hors SkanFact. core.js les réexporte à l'identique.

  function ajouterJoursIso(iso, n) {
    if (!estUnJour(iso)) return '';
    const d = jourUTC(iso);
    d.setUTCDate(d.getUTCDate() + (Number(n) || 0));
    return isoUTC(d);
  }

  // Une pièce = un ensemble d'écritures qui s'équilibrent. On la construit avec ce petit aide :
  // il arrondit, ignore les montants nuls, et refuse de rendre un déséquilibre sans le signaler.
  function entrySet(base) {
    const lines = [];
    const push = (account, label, debit, credit, extra) => {
      let d = round3(debit || 0), c = round3(credit || 0);
      // Un avoir produit des montants négatifs. Aucun logiciel comptable n'accepte un débit négatif :
      // un montant négatif change de colonne, il ne garde pas son signe. C'est ce qui fait qu'un
      // avoir s'écrit D ventes / D TVA / C client, exactement à l'envers d'une facture.
      if (d < 0) { c = round3(c - d); d = 0; }
      if (c < 0) { d = round3(d - c); c = 0; }
      if (!d && !c) return;
      lines.push({ ...base, account: String(account || ''), label: label || base.label || '', debit: d, credit: c, ...(extra || {}) });
    };
    return {
      debit: (a, l, n, e) => push(a, l, n, 0, e),
      credit: (a, l, n, e) => push(a, l, 0, n, e),
      done() {
        const d = round3(lines.reduce((s, x) => s + x.debit, 0));
        const c = round3(lines.reduce((s, x) => s + x.credit, 0));
        // Un écart de quelques millimes vient des arrondis de TVA ligne par ligne. On l'absorbe sur
        // la dernière ligne plutôt que de livrer une pièce qui ne passera pas à l'import.
        const gap = round3(d - c);
        if (gap && lines.length) {
          // 10.14.1 — l'écart va dans la COLONNE de la ligne qui le reçoit, et sur la plus grosse ligne
          // qui n'est pas celle d'un tiers. Il allait sur la DERNIÈRE ligne, et dans la colonne d'en
          // face quand elle était au crédit : « 4368 D 0,001 C 1,002 », une ligne à deux colonnes que
          // le Cabinet refuse de valider (et le timbre, un droit fixe, déclaré faux d'un millime). Posé
          // sur le client ou le fournisseur, il laisserait un reste d'un millime au lettrage.
          const hors = lines.filter(x => !x.role);
          const cible = (hors.length ? hors : lines).reduce((m, x) => Math.max(x.debit, x.credit) > Math.max(m.debit, m.credit) ? x : m);
          if (cible.credit > 0) cible.credit = round3(cible.credit + gap); else cible.debit = round3(cible.debit - gap);
          const last = cible;
          if (last.credit < 0) { last.debit = round3(last.debit - last.credit); last.credit = 0; }
          if (last.debit < 0) { last.credit = round3(last.credit - last.debit); last.debit = 0; }
          // MAIS L'ABSORBEUR DIT CE QU'IL A AVALÉ (10.1.0), au-delà de ce qu'un arrondi peut
          // produire. Il existe depuis la 6.3.0 pour les quelques millimes que laisse une TVA
          // calculée ligne par ligne ; il avalait en réalité N'IMPORTE QUEL écart, et rendait une
          // pièce parfaitement équilibrée, parfaitement plausible, et fausse. Trouvé en prouvant la
          // conversion de devise des achats : le défaut réintroduit (le fournisseur crédité du
          // montant natif au lieu du converti) laissait 2 856 DT de trou, et la pièce sortait juste
          // — donc le test ne pouvait pas le voir, et un vrai défaut du même genre passerait de
          // même. On continue d'équilibrer (une pièce déséquilibrée ne s'importe nulle part), mais
          // on MARQUE : `ecartAbsorbe` porte le trou, et c'est lui qui se vérifie.
          //
          // La tolérance est un millime par ligne : c'est le maximum que `round3` peut laisser, et
          // pas un seuil choisi au jugé.
          const tolerance = round3(0.001 * lines.length);
          if (Math.abs(gap) > tolerance) lines.forEach(l => { l.ecartAbsorbe = gap; });
        }
        return lines;
      }
    };
  }

  // (1.390.516) Aucune durée proposée ne va plus vite que l'impôt ne l'accepte : une machine partait sur cinq ans, soit 20 % par an, quand le décret s'arrête à 15 %.
  const DEFAULT_ASSET_CLASSES = [
    ['informatique', 'Matériel informatique', 3],
    ['logiciel', 'Logiciels et licences', 3],
    ['bureau', 'Matériel de bureau', 5],
    ['mobilier', 'Mobilier', 10],
    ['outillage', 'Outillage et matériel technique', 6.67],
    ['transport', 'Matériel de transport', 5],
    ['agencement', 'Agencements et installations', 10],
    ['construction', 'Constructions', 20],
    ['autre', 'Autre immobilisation', 6.67]
  ];
  const assetClassLabel = k => (DEFAULT_ASSET_CLASSES.find(c => c[0] === k) || [, 'Autre immobilisation'])[1];
  const assetClassYears = k => (DEFAULT_ASSET_CLASSES.find(c => c[0] === k) || [, , 6.67])[2];
  // Le taux le plus haut que l'impôt accepte par an, famille par famille (décret n° 2008-492 du 25/02/2008, article premier ; docs/immobilisations.md). Plus vite, la part en trop ne se
  // déduit pas. Le second taux est celui des biens de la même famille que le décret traite mieux. Un agencement n'y est pas nommé : rien ne s'en dit.
  const TAUX_MAX = {
    informatique: [33.33], logiciel: [33.33], bureau: [20], mobilier: [20], transport: [20],
    outillage: [15, 20, 'un engin de chantier, un tracteur ou une cuisine de restaurant'], autre: [15, 20, 'un brevet ou une marque'], construction: [5, 10, 'une construction légère']
  };
  const tauxParAn = years => { const n = dureeExacte(years); return n > 0 ? Math.round(10000 / n) / 100 : 0; };
  const tauxEcrit = t => `${String(t).replace('.', ',')}\u202f%`;
  // Ce qu'il faut savoir quand une durée va plus vite que le décret ; '' quand il n'y a rien à dire. Chaque application y ajoute ce que devient la part en trop.
  function motTropVite(category, years) {
    const m = TAUX_MAX[category], t = tauxParAn(years);
    if (!m || t <= m[0] + 0.01) return '';
    const court = Math.round(10000 / m[0]) / 100, sauf = m[2] ? `, sauf pour ${m[2]} (${tauxEcrit(m[1])})` : '';
    return `${tauxEcrit(t)} par an : pour cette famille, l'impôt en accepte ${tauxEcrit(m[0])} au plus, soit ${String(court).replace('.', ',')} ans${sauf}.`;
  }
  // (1.345.0) Le compte du plan de référence d'une famille de biens. Il se PROPOSE au Cabinet tant que le compte n'a pas
  // été touché (comme la durée) : « Matériel de transport » restait au 22, et la sortie d'un bien acheté au 224
  // créditait un autre compte que celui que l'achat avait débité. Une famille inconnue ne propose rien (« ») —
  // jamais un compte deviné. À VÉRIFIER : chaque cabinet a son plan, et le compte reste modifiable.
  const COMPTE_DE_FAMILLE = {
    informatique: '2283', logiciel: '213', bureau: '2282', mobilier: '2284', outillage: '223',
    transport: '224', agencement: '228', construction: '222', autre: '228'
  };
  const compteDeFamille = k => COMPTE_DE_FAMILLE[k] || '';

  // Nombre de jours entre deux dates en base 360 (mois de 30 jours), comme le veut le prorata temporis.
  function days360(fromIso, toIso) {
    if (!fromIso || !toIso || toIso < fromIso) return 0;
    const [y1, m1, d1] = fromIso.split('-').map(Number);
    const [y2, m2, d2] = toIso.split('-').map(Number);
    return (y2 - y1) * 360 + (m2 - m1) * 30 + (Math.min(d2, 30) - Math.min(d1, 30));
  }

  // (1.390.515) Une durée à virgule vient d'un taux : 6,67 ans, c'est 15 % par an, le maximum du décret n° 2008-492 (25/02/2008) pour une machine. Prise à deux décimales, elle retirait
  // trois dinars par an à un bien de 45 000 DT, et le plan ne tombait plus sur le tableau du comptable. Le taux rond se retrouve, au demi-point près : la durée redevient exacte.
  function dureeExacte(years) {
    const n = Number(years) || 0, taux = n > 0 ? Math.round(200 / n) / 2 : 0;
    return taux > 0 && !Number.isInteger(n) && Math.abs(100 / taux - n) < 0.005 ? 100 / taux : n;
  }
  // Le dernier jour amorti : les mois entiers de la durée, puis ses jours (mois de 30).
  function finDuPlan(start, years) {
    const mois = Math.round(years * 12000) / 1000, pleins = Math.floor(mois);
    return ajouterJoursIso(ajouterMoisIso(start, pleins), Math.round((mois - pleins) * 30) - 1);
  }
  // Une durée ÉCRITE dans un tableau : « 5 », « 5 ans », « 60 mois », « 6 ans et 8 mois ». `enMois` : la colonne compte en mois. En années, à deux décimales ; 0 : elle ne se lit pas.
  function dureeLue(v, enMois) {
    const s = String(v == null ? '' : v).toLowerCase().replace(/[\s\u00a0\u202f]+/g, ' ').replace(/(\d),(\d)/g, '$1.$2').trim();
    const ans = /(\d+(?:\.\d+)?) ?(?:ans?|ann[ée]es?)\b/.exec(s), mois = /(\d+(?:\.\d+)?) ?mois\b/.exec(s), seul = /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : 0;
    const n = ans || mois ? (ans ? Number(ans[1]) : 0) + (mois ? Number(mois[1]) / 12 : 0) : enMois ? seul / 12 : seul;
    return n > 0 && n <= 100 ? Math.round(n * 100) / 100 : 0;
  }
  // Un taux écrit, en années à deux décimales : « 20 % » fait 5 ans, « 15 % » 6,67. « 33,33 % », « 33 % », « 6,67 % » arrondissent une part ronde (un tiers, un quinzième) : la durée est entière.
  // « 0,2 » est la case d'un tableur qui montre 20 %. 0 : le taux ne se lit pas, ou il est nul.
  function anneesDuTaux(v) {
    const brut = String(v == null ? '' : v), s = brut.replace(/[%\s\u00a0\u202f]/g, '').replace(',', '.'), lu = /^\d+(\.\d+)?$/.test(s) ? Number(s) : 0, part = lu <= 1 && !brut.includes('%');
    const t = part ? Math.round(lu * 1e6) / 1e4 : lu, d = Math.max(0, (s.split('.')[1] || '').length - (part ? 2 : 0));
    if (!(t >= 1 && t <= 100)) return 0;
    const n = 100 / t, entier = Math.round(n), rond = Math.abs(100 / entier - t) < (d ? 1.01 * 10 ** -d : 0.0005) || (entier === 3 && Math.floor(t) === 33);
    return rond ? entier : Math.round(n * 100) / 100;
  }

  // Le tableau d'amortissement d'un bien : une ligne par exercice, de la mise en service à la fin.
  // `base` = valeur amortissable (acquisition − valeur résiduelle). La dernière annuité absorbe les
  // arrondis, sinon la VNC finirait à 0,001 DT au lieu de zéro.
  function assetSchedule(asset) {
    const value = Number(asset.amount) || 0;
    const residual = Number(asset.residual) || 0;
    const years = dureeExacte(asset.years);
    const start = asset.date || '';
    const base = round3(Math.max(0, value - residual));
    if (!start || years <= 0 || base <= 0) return [];
    const end = finDuPlan(start, years);
    const perYear = base / years;
    const rows = [];
    let cumulated = 0;
    const firstYear = Number(start.slice(0, 4));
    const lastYear = Number(end.slice(0, 4));
    for (let y = firstYear; y <= lastYear; y++) {
      const from = y === firstYear ? start : `${y}-01-01`;
      const to = y === lastYear ? end : `${y}-12-31`;
      // +1 jour : le jour de mise en service compte, et le 31/12 aussi.
      const d = Math.max(0, days360(from, to) + 1);
      let annuity = round3(perYear * d / 360);
      if (y === lastYear) annuity = round3(base - cumulated);         // la dernière solde le reste
      if (round3(cumulated + annuity) > base) annuity = round3(base - cumulated);
      cumulated = round3(cumulated + annuity);
      rows.push({ year: y, from, to, days: d, annuity, cumulated, nbv: round3(value - cumulated) });
    }
    return rows;
  }

  // Amortissement cumulé à une date quelconque (utile pour la VNC au jour d'une cession).
  function assetCumulated(asset, dateIso) {
    const value = Number(asset.amount) || 0;
    const residual = Number(asset.residual) || 0;
    const years = dureeExacte(asset.years);
    const start = asset.date || '';
    const base = round3(Math.max(0, value - residual));
    if (!start || years <= 0 || base <= 0 || dateIso < start) return 0;
    // `d` est un nombre de jours base 360 ; la durée totale vaut `years * 360` jours.
    const d = Math.min(years * 360, days360(start, dateIso) + 1);
    return round3(Math.min(base, base * d / (years * 360)));
  }

  // Dotation de l'exercice `year` — zéro hors période d'amortissement, et zéro après une cession
  // (l'année de la cession, on amortit jusqu'au jour de la sortie).
  function assetYear(asset, year) {
    const rows = assetSchedule(asset);
    const row = rows.find(r => r.year === year);
    const disposal = asset.disposal && asset.disposal.date ? asset.disposal.date : '';
    // Sorti d'un exercice antérieur : plus rien ne bouge, le cumul reste figé au jour de la cession.
    if (disposal && Number(disposal.slice(0, 4)) < year) return { annuity: 0, cumulated: assetCumulated(asset, disposal), nbv: 0, out: true };
    // Hors plan (bien entièrement amorti, toujours en service) : il n'est « sorti » que l'année de
    // sa sortie. `!!disposal` seul marquait sorti, dès 2033, un bien amorti en 2031 et vendu en 2035
    // (10.12.0).
    if (!row) return { annuity: 0, cumulated: assetCumulated(asset, `${year}-12-31`), nbv: round3((Number(asset.amount) || 0) - assetCumulated(asset, `${year}-12-31`)), out: !!disposal && Number(disposal.slice(0, 4)) === year };
    if (disposal && Number(disposal.slice(0, 4)) === year) {
      const partial = assetCumulated(asset, disposal);
      const before = assetCumulated(asset, `${year - 1}-12-31`);
      return { annuity: round3(partial - before), cumulated: partial, nbv: round3((Number(asset.amount) || 0) - partial), out: true };
    }
    return { annuity: row.annuity, cumulated: row.cumulated, nbv: row.nbv, out: false };
  }

  // Valeur nette comptable : ce que le bien « vaut » encore dans les comptes.
  function assetNBV(asset, dateIso) {
    return round3((Number(asset.amount) || 0) - assetCumulated(asset, dateIso));
  }

  // Résultat d'une cession : prix de vente moins la VNC au jour de la sortie.
  // Positif = plus-value (imposable), négatif = moins-value. À VÉRIFIER avec le comptable.
  function disposalResult(asset) {
    const dis = asset.disposal;
    if (!dis || !dis.date) return null;
    const nbv = assetNBV(asset, dis.date);
    const price = Number(dis.amount) || 0;
    return { date: dis.date, price, nbv, result: round3(price - nbv), reason: dis.reason || '' };
  }

  // Amortissement cumulé, figé au jour de la sortie : après une cession, plus rien ne se déduit.
  function cappedCumulated(asset, dateIso) {
    const out = asset.disposal && asset.disposal.date ? asset.disposal.date : '';
    return assetCumulated(asset, out && dateIso > out ? out : dateIso);
  }

  // (1.276.1) Ce que les modules ajoutent au moteur (docs/cadrage/17-rangement.md § 2) : le socle ne nomme jamais une
  // fonction d'un module ; le module la pose ici, et le moteur la rend avec les siennes.
  const ajoutsDesModules = {};

