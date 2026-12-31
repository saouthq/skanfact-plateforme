// « Reprendre mes biens » (1.390.515 ; docs/immobilisations.md) : le matériel qu'une entreprise avait déjà quand elle a commencé SkanFact, repris d'un coup depuis un tableur. Chaque bien se
// saisissait à la main, et redisait depuis quand SkanFact le tient. Ici, une question pour tous ; ce qui est déjà amorti entre avec chaque bien, et se compare à ce que dit le tableau du comptable.
// En haut, le calcul (sans écran : les essais le jouent dans Node) ; en bas, la fenêtre. Chargé au premier geste : rien n'en pèse à l'ouverture. Rien ne part : le tableau se lit sur le poste.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanBiens = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // ---------- lire le tableau d'un comptable ----------
  const CHAMPS = [
    { k: 'label', label: 'Désignation' }, { k: 'famille', label: 'Famille' }, { k: 'mise', label: 'Mise en service' }, { k: 'achat', label: 'Date d\'achat' }, { k: 'valeur', label: 'Valeur d\'achat HT' },
    { k: 'duree', label: 'Durée (années)' }, { k: 'taux', label: 'Taux d\'amortissement' }, { k: 'cumul', label: 'Déjà amorti' }, { k: 'nette', label: 'Valeur nette' }, { k: 'residuelle', label: 'Valeur résiduelle' },
    { k: 'fournisseur', label: 'Fournisseur' }, { k: 'compte', label: 'Compte' }, { k: 'sortie', label: 'Sorti le' }, { k: 'notes', label: 'Notes', joint: true }];
  const DE_JOINT = new Set(CHAMPS.filter(c => c.joint).map(c => c.k));
  const texteDe = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const plat = C.platTitre, montantDe = C.montantImport, moisSeul = m => m >= 1 && m <= 12;

  // Le jour d'un bien : une date, ou un mois (« 03/2019 », « mars 2019 »), ou une année (« 2019 ») : il part alors de leur premier jour, et la fenêtre le dit. « 15/03/98 » est de 1998.
  function jourDuBien(v, auj) {
    const s = texteDe(v), m = /^(\d{1,2})[/.-]((?:19|20)\d\d)$/.exec(s);
    if (/^(19|20)\d\d$/.test(s)) return { jour: `${s}-01-01`, devine: true };
    if (m && moisSeul(Number(m[1]))) return { jour: `${m[2]}-${m[1].padStart(2, '0')}-01`, devine: true };
    const mot = /^\p{L}{3,9}\.? (19|20)\d\d$/u.test(s) ? C.jourImport(`1 ${s.replace('.', '')}`) : NaN;
    if (typeof mot === 'string') return { jour: mot, devine: true };
    const j = C.jourImport(s);
    return { jour: typeof j === 'string' && j > auj && /[/.-]\d{2}$/.test(s) ? `${Number(j.slice(0, 4)) - 100}${j.slice(4)}` : j, devine: false };
  }

  // Une famille ÉCRITE, dans sa colonne ou dans le titre qui range les lignes : le nom que SkanFact lui donne, ou les mots d'un plan comptable. '' : aucune ne s'y reconnaît, et on la demande.
  // « Mobilier et matériel de bureau » est une seule famille du décret n° 2008-492 (20 %) ; « Installations techniques, matériel et outillage » en est une autre (15 %).
  const ECRITES = [['informatique', /\b(informatiques?|ordinateurs?)\b/], ['logiciel', /\b(logiciels?|licences?|softwares?)\b/], ['transport', /\b(transports?|vehicules?|roulants?|voitures?|camions?)\b/],
    ['outillage', /\b(outillages?|outils?|industriels?|techniques?|machines?|exploitation|production|cuisine)\b/], ['bureau', /\bbureau(x|tique)?\b/], ['mobilier', /\b(mobiliers?|meubles?)\b/],
    ['agencement', /\b(agencements?|installations?|amenagements?)\b/], ['construction', /\b(constructions?|batiments?|immeubles?)\b/], ['autre', /^(autres?|divers)\b/]];
  const familleNommee = v => { const t = plat(v), x = t && C.DEFAULT_ASSET_CLASSES.find(([, nom]) => plat(nom) === t); return x ? x[0] : ''; };
  const familleEcrite = v => familleNommee(v) || (ECRITES.find(([, re]) => re.test(plat(v))) || [''])[0];
  // Son compte, quand le tableau est celui d'un comptable : 2283 pour l'informatique, 224 pour le transport. Le plus précis l'emporte ; un compte que deux familles partagent (228) ne dit rien.
  const COMPTES = C.DEFAULT_ASSET_CLASSES.map(([k]) => [C.compteDeFamille(k), k]).filter(([c], i, l) => l.filter(x => x[0] === c).length === 1).concat([['2281', 'agencement']]).sort((a, b) => b[0].length - a[0].length);
  const familleDuCompte = v => { const c = String(v || '').replace(/\D/g, ''), x = c.length >= 3 ? COMPTES.find(([p]) => c.startsWith(p)) : null; return x ? x[1] : ''; };
  // « Total », « TOTAL GÉNÉRAL DES IMMOBILISATIONS » : rien que des mots de total. « Total matériel de transport » n'additionne que les siens. Une page imprimée porte aussi son « À reporter ».
  const RIEN_QU_UN_TOTAL = /^((sous|sub|grand|total|totaux|general|generaux|montant|des?|du|les|immobilisations?|immos?|biens?|actifs?|ht|dt|tnd|dinars?)\s*)+$/, REPORT = /^(a )?report(er|s)?\b/;
  // Ce qui ne s'use pas ne s'amortit pas (À VÉRIFIER avec un comptable) : sa fiche n'aurait pas de plan.
  const SANS_USURE = /^(terrains?|fonds? (de )?commerc\w+|droits? au bail|pas de porte)\b/, COMPTE_SANS_USURE = /^(221|214)/;

  // Ce que dit un titre de colonne : [sa case, sa force]. La plus forte l'emporte quand deux colonnes disent la même chose. null : de côté.
  function lireTitre(brut) {
    const sansJour = texteDe(brut).replace(/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/g, ' '), t = plat(sansJour).replace(/\bv ([cnob]) ?([cnob])?\b/g, (x, a, b) => `v${a}${b || ''}`), a = re => re.test(t);
    if (!t || (sansJour.match(/\d/g) || []).length >= 5) return null;
    const amorti = a(/\b(amort\w*|amts?)\b/), jour = a(/\b(dates?|jour|debut|depart)\b/), cumul = a(/\b(cum\w*|total|totaux)\b/);
    if (a(/\b(comptes?|cptes?)\b/)) return amorti || a(/\b(dotations?|charges?)\b/) ? null : ['compte', 2];
    if (a(/\b(cessions?|sorties?|sorti|cedee?|vendue?|rebut|reforme)\b/)) return a(/\b(prix|valeur|montant|motif|plus|moins)\b/) ? null : ['sortie', 2];
    if (a(/\b(taux|tx|pourcentage)\b/) || /^%$/.test(t)) return ['taux', 3];
    if (a(/\b(vnc|vcn|nette?s?)\b/)) return ['nette', 3];
    // « Reste à amortir » est ce qu'il vaut encore ; « Durée restante » ne sert à rien ici.
    if (a(/\brest\w*\b/)) return amorti ? ['nette', 2] : null;
    if (a(/\bresiduel\w*\b/)) return ['residuelle', 3];
    if (a(/\b(amortissable|amortir)\b/)) return ['valeur', 1];
    if (a(/\b(mode|methode|regime|type) (d )?amort/)) return null;
    // « Fin d'amortissement » est une date que SkanFact calcule ; « Amortissements fin d'exercice » est un cumul.
    if (a(/\bfin\b/) && !cumul && !a(/\b(exercice|annee|periode)\b/)) return null;
    if (!jour && a(/\b(durees?|ans|annees|mois|vie)\b/)) return ['duree', 3];
    if (a(/\b(dot|dotations?|dap|annuites?|annuel\w*|mensuel\w*)\b/) || (a(/\b(exercice|periode)\b/) && !cumul && !a(/\b(anterieurs?|ant|fin|debut)\b/))) return null;
    if (!jour && (amorti || cumul || a(/\banterieurs?\b/))) return cumul && !amorti && !a(/\bcum\w*\b/) ? null : cumul || a(/\bfin\b/) ? ['cumul', 3] : a(/\b(anterieurs?|ant)\b/) ? ['cumul', 2] : /\b(19|20)\d\d\b/.test(sansJour) ? null : ['cumul', 1];
    if (a(/\b(service|mes|utilisation)\b/) || (jour && (amorti || a(/\bentree\b/)))) return ['mise', 4];
    if (a(/\b(qtes?|quantites?|tva|timbres?)\b/)) return null;
    if ((jour || a(/\b(annee|acquis|achetee?)\b/)) && a(/\b(acq\w*|achats?|achetee?|factures?|receptions?)\b/)) return ['achat', 3];
    if (jour || a(/^annee$/)) return ['mise', 1];
    if (a(/\b(valeurs?|val|vo|vb|montants?|prix|couts?|brute?s?|origine|investissements?|base|ht|ttc)\b/) || a(/^(acquisitions?|achats?)$/)) return ['valeur', a(/\bttc\b/) ? 1 : a(/\b(acq\w*|orig\w*|brute?s?|achat|vo|vb|ht)\b/) ? 4 : 2];
    if (a(/\b(fournisseurs?|vendeurs?|suppliers?|vendors?)\b/)) return ['fournisseur', 2];
    if (a(/\b(series?|inventaire|immatriculations?|localisations?|emplacements?|lieu|site|affectations?|marques?|modeles?|notes?|observations?|remarques?|commentaires?|factures?)\b/)) return ['notes', 1];
    if (a(/\b(codes?|n|no|num|numeros?|refs?|references?)\b/)) return null;
    if (a(/\b(familles?|categories?|types?|classes?|rubriques?|groupes?)\b/)) return ['famille', 2];
    if (a(/\bnatures?\b/)) return ['famille', 1];
    if (a(/\b(designations?|libelles?|intitules?|descriptions?)\b/)) return ['label', 3];
    return a(/\b(biens?|immobilisations?|articles?|materiels?|equipements?|objets?|noms?|elements?|actifs?|assets?|items?|name)\b/) ? ['label', 2] : null;
  }
  // La case de chaque colonne : une seule colonne par case, sauf les notes. Sans « Désignation », la « Nature » nomme le bien.
  function poserLesTitres(titres) {
    const lus = titres.map(lireTitre), out = titres.map(() => ''), mieux = {};
    if (!lus.some(x => x && x[0] === 'label')) { const i = lus.findIndex(x => x && x[0] === 'famille' && x[1] === 1); if (i >= 0) lus[i] = ['label', 1]; }
    lus.forEach((x, i) => { if (x && !DE_JOINT.has(x[0]) && (mieux[x[0]] === undefined || x[1] > lus[mieux[x[0]]][1])) mieux[x[0]] = i; });
    lus.forEach((x, i) => { if (x && (DE_JOINT.has(x[0]) || mieux[x[0]] === i)) out[i] = x[0]; });
    return out;
  }
  // La rangée des titres : celle, parmi les trente premières, qui nomme le plus de colonnes, dont le bien et sa valeur ou sa date. « 2024 », « 2025 » y sont des titres, un montant n'en est pas un.
  function rangeeDesTitres(rows) {
    let mieux = null;
    rows.slice(0, 30).forEach((r, i) => {
      if (r.c.some(x => /\d/.test(x) && !/^(19|20)\d\d$/.test(x) && Number.isFinite(montantDe(x)))) return;
      const vus = new Set(r.c.map(lireTitre).filter(Boolean).map(x => x[0]));
      if (vus.size < 2 || !(vus.has('label') || vus.has('famille')) || !(vus.has('valeur') || vus.has('mise') || vus.has('achat'))) return;
      if (!mieux || vus.size > mieux.n) mieux = { i, n: vus.size };
    });
    return mieux ? mieux.i : -1;
  }
  // Sans titres, les cases parlent : une date, un taux (« 20 % »), une durée (« 5 ans »), un montant, un nom. À corriger à l'écran.
  function deviner(rows, largeur, auj) {
    const out = new Array(largeur).fill(''), libre = k => !out.includes(k);
    for (let i = 0; i < largeur; i++) {
      const cases = rows.slice(0, 40).map(r => r.c[i]).filter(Boolean), part = f => cases.filter(f).length / Math.max(1, cases.length);
      if (!cases.length) continue;
      if (part(x => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$|^\d{4}-\d{2}-\d{2}|^(\d{1,2}[/.-]|\p{L}+ )?(19|20)\d\d$/u.test(x) && typeof jourDuBien(x, auj).jour === 'string') > 0.6) out[i] = libre('mise') ? 'mise' : '';
      else if (part(x => /%$/.test(x)) > 0.6) out[i] = libre('taux') ? 'taux' : '';
      else if (part(x => /^\d+([.,]\d+)? ?(ans?|mois)$/i.test(x)) > 0.6) out[i] = libre('duree') ? 'duree' : '';
      else if (part(x => Number.isFinite(montantDe(x))) > 0.6) out[i] = libre('valeur') && part(x => Number(montantDe(x)) >= 60) > 0.6 ? 'valeur' : '';
      else if (part(x => !!familleEcrite(x) && x.length < 45) > 0.8 && !libre('label')) out[i] = libre('famille') ? 'famille' : '';
      else if (part(x => /[a-z]{2}/i.test(x)) > 0.6) out[i] = libre('label') ? 'label' : '';
    }
    return out;
  }
  // Le jour que porte un titre : « au 31/12/2025 », « exercice 2025 ». Un 1er janvier dit la veille : c'est ce qui était amorti avant l'année.
  function jourEcrit(v) {
    const s = texteDe(v), j = (s.match(/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/g) || []).map(x => C.jourImport(x)).find(x => typeof x === 'string'), a = /\b((?:19|20)\d\d)\b/.exec(s);
    return !j ? (a ? `${a[1]}-12-31` : '') : j.endsWith('-01-01') ? C.addDays(j, -1) : j;
  }

  // Le PLAN d'une reprise. `choix` : { entete, champs, depuis (le premier jour que SkanFact tient, '' : depuis toujours), familles (la famille choisie pour un texte), semblables (les reprendre quand
  // même) }. Chaque rangée rend son état : `nouveau` (elle entre), `famille` (elle attend qu'on la choisisse), `deja`, `semblable` (même prix et même jour, ou même nom et même prix, qu'un
  // bien déjà là), `sorti`, `titre` (elle range celles d'après), `total`, `refus`.
  function plan(texte, data, company, choix, auj) {
    const o = choix || {}, d = data || {}, T = auj || C.today(), base = C.normCurrency((company || {}).currency), familles = o.familles || {};
    const rows = C.decouperTableau(texte, C.separateurTableau(texte), true).map((r, k) => ({ n: k + 1, c: r.map(texteDe) })).filter(r => r.c.some(Boolean));
    const largeur = rows.reduce((m, r) => Math.max(m, r.c.length), 0);
    rows.forEach(r => { while (r.c.length < largeur) r.c.push(''); });
    const trouve = rangeeDesTitres(rows), rang = o.entete === false ? -1 : trouve >= 0 ? trouve : o.entete === true ? 0 : -1;
    let titres = rang >= 0 ? rows[rang].c.slice() : [], suite = rows.slice(rang + 1);
    // Des titres sur deux rangées : « Amortissements » au-dessus de « Antérieurs », « Exercice » et « Cumulés ». Une case fusionnée n'écrit que sa première colonne : elle vaut pour les suivantes.
    const sous = rang >= 0 && suite.length ? suite[0].c : [], nomme = titres.findIndex(t => (lireTitre(t) || [])[0] === 'label');
    if (sous.filter(Boolean).length > 1 && !sous[nomme] && !sous.some(x => Number.isFinite(montantDe(x)) || typeof C.jourImport(x) === 'string') && sous.some((x, i) => x && lireTitre(`${titres[i]} ${x}`))) {
      let dernier = '';
      titres = titres.map((t, i) => { dernier = t || dernier; return sous[i] ? texteDe(`${t || dernier} ${sous[i]}`) : t; }); suite = suite.slice(1);
    }
    const champs = Array.from({ length: largeur }, (_, i) => (o.champs ? o.champs[i] || '' : rang >= 0 ? poserLesTitres(titres)[i] : deviner(suite, largeur, T)[i]) || '');
    const col = k => champs.indexOf(k), cases = k => (col(k) < 0 ? [] : suite.map(r => r.c[col(k)]).filter(Boolean)), presque = (k, f) => { const v = cases(k); return v.length > 0 && v.filter(f).length * 2 > v.length; };
    const us = ['valeur', 'cumul', 'nette'].some(k => cases(k).some(x => /,\d{3}\.\d/.test(x))), montant = x => montantDe(x, us);
    // Ce que les cases contredisent : un titre « Acquisition » au-dessus de dates, une « Durée » en pour cent, une « Valeur résiduelle » qui est ce que le bien vaut encore aujourd'hui.
    if (!o.champs) {
      const passer = (de, a) => { if (col(de) >= 0 && col(a) < 0) champs[col(de)] = a; };
      if (presque('valeur', x => typeof C.jourImport(x) === 'string' && !/^\d+$/.test(x))) passer('valeur', 'achat');
      ['achat', 'mise'].forEach(k => { if (presque(k, x => typeof jourDuBien(x, T).jour !== 'string' && Number.isFinite(montant(x)))) passer(k, 'valeur'); });
      if (presque('duree', x => /%/.test(x))) passer('duree', 'taux');
      if (presque('taux', x => /\b(ans?|mois)\b/i.test(x))) passer('taux', 'duree');
      const lu = (r, k) => (col(k) < 0 ? null : montant(r.c[col(k)]));
      if (col('residuelle') >= 0 && col('cumul') >= 0 && col('nette') < 0 && suite.filter(r => lu(r, 'residuelle') > 0 && Math.abs(lu(r, 'valeur') - lu(r, 'cumul') - lu(r, 'residuelle')) < 1).length * 2 > cases('residuelle').filter(x => montant(x) > 0).length) passer('residuelle', 'nette');
    }
    const enMois = col('duree') >= 0 && /\bmois\b/.test(plat(titres[col('duree')])), ttc = col('valeur') >= 0 && /\bttc\b/.test(plat(titres[col('valeur')]));
    const muet = /^(notes?|observations?|remarques?|commentaires?)?$/;
    const lire = (r, k) => (DE_JOINT.has(k) ? r.c.map((x, i) => (champs[i] !== k || !x ? '' : muet.test(plat(titres[i])) ? x : `${titres[i]} : ${x}`)).filter(Boolean).join(' · ') : col(k) < 0 ? '' : r.c[col(k)]);

    // Le jour où ces biens entrent dans les livres : le premier que SkanFact tient. Dans un mois clôturé, le premier jour ouvert, comme pour un bien saisi à la main.
    const clos = C.closedUntil(d), depuis = o.depuis === undefined ? C.debutDansSkanFact(d, T) : o.depuis;
    const entreeDe = (date, voulu) => (voulu > date && !C.isClosedDate(d, voulu) ? voulu : C.isClosedDate(d, date) ? C.addDays(clos, 1) : '');
    // Ce qui est déjà là : trois ordinateurs pareils sur trois lignes sont trois ordinateurs, et un seul au dossier n'en écarte qu'un.
    const restent = (d.assets || []).slice(), attendus = C.assetsToCreate(d).slice(), tirer = f => { const i = restent.findIndex(f); return i < 0 ? null : restent.splice(i, 1)[0]; };
    const memePrix = (x, v) => Math.abs((Number(x.amount) || 0) - v) < 0.0005;

    const lignes = [], totaux = [], inconnues = new Map(), sansFiche = new Set();
    let groupe = '', familleDuGroupe = '';
    suite.forEach(r => {
      const mots = r.c.filter(Boolean), dire = (statut, motif, plus) => { const l = { n: r.n, statut, motif: motif || '', texte: mots.slice(0, 3).join(', '), ...plus }; lignes.push(l); return l; };
      const premier = mots.find(x => /[a-z]{2}/i.test(x)) || '', nom = lire(r, 'label'), valeur = montant(lire(r, 'valeur')), quand = jourDuBien(lire(r, 'mise') || lire(r, 'achat'), T), date = quand.jour;
      if ((C.estTotalImport(premier) || REPORT.test(plat(premier))) && typeof date !== 'string') { if (Number.isFinite(valeur) && valeur !== null && RIEN_QU_UN_TOTAL.test(plat(premier))) totaux.push(C.round3(valeur)); dire('total'); return; }
      // Une rangée qui n'a ni valeur ni date range celles d'après : « Matériel de transport », « 2244 Matériel de transport ».
      if (valeur === null && date === null && mots.length < 3) { groupe = premier || mots[0]; familleDuGroupe = familleDuCompte(mots.find(x => /^2\d{2,}/.test(x))) || familleEcrite(groupe); dire('titre'); return; }
      if (!nom) { dire('refus', 'son nom manque'); return; }
      if (valeur === null) { dire('refus', 'sa valeur d\'achat manque', { nom }); return; }
      if (Number.isNaN(valeur)) { dire('refus', `« ${lire(r, 'valeur')} » n'est pas un montant`, { nom }); return; }
      const lue = { nom, valeur: C.round3(valeur) };
      if (!(valeur > 0)) { dire('refus', valeur < 0 ? 'sa valeur est négative' : 'sa valeur est à zéro', lue); return; }
      const autre = C.devisesDans(lire(r, 'valeur')).find(x => x !== base);
      if (autre) { dire('refus', `sa valeur est en ${C.nomsDeDevise(autre)} : écris-la en ${C.nomsDeDevise(base)}, au cours du jour de l'achat`, lue); return; }
      if (date === null) { dire('refus', 'sa date manque : c\'est elle qui fait partir son amortissement', lue); return; }
      if (typeof date !== 'string') { dire('refus', `« ${lire(r, 'mise') || lire(r, 'achat')} » n'est pas une date : écris-la jour/mois/année, comme 16/10/2023`, lue); return; }
      if (date > T) { dire('refus', `sa date (${C.fmtDate(date)}) est à venir`, lue); return; }
      const parti = lire(r, 'sortie');
      if (parti && !/^(non|n|0|-)$/i.test(parti) && montant(parti) !== null) { const j = jourDuBien(parti, T).jour; dire('sorti', typeof j === 'string' ? `sorti le ${C.fmtDate(j)}` : 'déjà sorti', lue); return; }

      const duTaux = C.anneesDuTaux(lire(r, 'taux')), ecrite = C.dureeLue(lire(r, 'duree'), enMois) || (/%/.test(lire(r, 'duree')) ? C.anneesDuTaux(lire(r, 'duree')) : 0), dite = ecrite || duTaux;
      const sienne = lire(r, 'famille');
      if (!dite && (SANS_USURE.test(plat(nom)) || SANS_USURE.test(plat(sienne || groupe)) || COMPTE_SANS_USURE.test(lire(r, 'compte')))) { dire('refus', 'il ne s\'use pas : il ne s\'amortit pas, et n\'a pas de fiche ici. Garde-le dans le bilan d\'ouverture', lue); return; }
      if (!dite && (lire(r, 'duree') || lire(r, 'taux'))) { dire('refus', `« ${lire(r, 'duree') || lire(r, 'taux')} » n'est ni une durée ni un taux`, lue); return; }
      // Sa famille : sa colonne, son compte, le titre au-dessus, puis un mot de son nom. Sinon on la demande, une fois par texte.
      // Un « Bureau » est un meuble, « Matériel de bureau » une famille : dans un nom, le mot d'un bien passe avant celui d'un plan comptable.
      const texteFamille = sienne || (familleDuGroupe || !groupe ? '' : groupe) || nom, cleFamille = plat(texteFamille);
      const trouvee = familleEcrite(sienne) || familleDuCompte(lire(r, 'compte')) || familleDuGroupe || familleNommee(nom) || (C.familleDuBien(nom) || {}).category || familleEcrite(nom).replace(/^autre$/, ''), category = trouvee || familles[cleFamille] || '';
      if (!trouvee) { const x = inconnues.get(cleFamille) || { cle: cleFamille, texte: texteFamille, n: 0, choisie: category }; x.n += 1; inconnues.set(cleFamille, x); }
      const residuelle = montant(lire(r, 'residuelle')) || 0;
      if (Number.isNaN(montant(lire(r, 'residuelle'))) || residuelle < 0 || residuelle >= valeur) { dire('refus', `sa valeur résiduelle (${lire(r, 'residuelle')}) doit rester en dessous de sa valeur`, lue); return; }
      const cumulLu = montant(lire(r, 'cumul')), netteLue = montant(lire(r, 'nette')), dit = Number.isFinite(cumulLu) && cumulLu !== null ? Math.abs(cumulLu) : Number.isFinite(netteLue) && netteLue !== null ? C.round3(valeur - netteLue) : null;

      const cle = plat(nom);
      if (tirer(x => plat(x.label) === cle && x.date === date && memePrix(x, valeur))) { dire('deja', '', lue); return; }
      const proche = tirer(x => memePrix(x, valeur) && (x.date === date || plat(x.label) === cle)), comme = proche ? `comme « ${proche.label} », déjà là, en service depuis le ${C.fmtDate(proche.date)}` : '';
      if (proche && !o.semblables) { dire('semblable', comme, { ...lue, comme }); return; }
      // Acheté dans SkanFact, sa facture attend sa fiche : la ligne la lui donne. Sans ce lien, le bien compterait deux fois au bilan.
      const i = attendus.findIndex(w => Math.abs(w.amount - valeur) < 0.0005 && (plat(w.label) === cle || String(w.date || '').slice(0, 7) === date.slice(0, 7))), achat = i < 0 ? null : attendus.splice(i, 1)[0];
      const qui = lire(r, 'fournisseur'), connu = qui ? (d.suppliers || []).find(s => C.cleNom(s.name) === C.cleNom(qui)) : null, notes = [lire(r, 'notes'), qui && !connu && !achat ? `Fournisseur : ${qui}` : ''].filter(Boolean).join(' · ');
      if (qui && !connu && !achat) sansFiche.add(qui);
      const entreeLe = entreeDe(date, achat ? '' : depuis);
      const bien = { label: nom, category, date, amount: C.round3(valeur), residual: C.round3(residuelle), years: dite || (category ? C.assetClassYears(category) : 0), supplierId: achat ? achat.supplierId || '' : connu ? connu.id : '',
        purchaseId: achat ? achat.purchaseId : '', lineIndex: achat ? achat.lineIndex : null, notes, ...(entreeLe ? { entreeLe } : {}) };
      const cumul = category && entreeLe ? C.amortissementsAnterieurs(bien).montant : 0;
      dire(category ? 'nouveau' : 'famille', '', { ...lue, comme, bien, cumul, dit, devine: quand.devine, proposee: !dite, deLAchat: !lire(r, 'mise') && !!lire(r, 'achat'), achat });
    });

    const de = s => lignes.filter(l => l.statut === s), entre = de('nouveau'), somme = (l, f) => C.round3(l.reduce((a, x) => a + (Number(f(x)) || 0), 0));
    const cumul = somme(entre, l => l.cumul), an = Number(T.slice(0, 4)), exercice = Math.max(an, Number(String(depuis || '').slice(0, 4)) || 0);
    // Le total écrit dans le tableau, contre la somme de ses lignes. Un « Total » sous chaque famille : c'est leur somme, sauf quand le dernier les additionne déjà.
    const lu = somme(lignes, l => l.valeur), dernier = totaux[totaux.length - 1], avantDernier = totaux.slice(0, -1).reduce((s, x) => s + x, 0), pareil = (x, y) => Math.abs(x - y) <= 0.0005;
    const annonce = !totaux.length ? null : { lu, montant: totaux.some(x => pareil(x, lu)) ? lu : totaux.length > 1 && !pareil(dernier, avantDernier) ? C.round3(avantDernier + dernier) : dernier };
    // Deux chemins, un chiffre : ce que le tableau dit déjà amorti, et ce que SkanFact calcule au même jour. Le jour est écrit quelque part, sinon c'est la fin d'année qui colle le mieux.
    const compares = entre.filter(l => l.dit !== null), k = col('cumul') >= 0 ? 'cumul' : 'nette';
    let comparaison = null;
    if (compares.length) {
      const titre = titres[col(k)] || '', entete = rows.slice(0, Math.max(0, rang)).map(r => r.c.join(' ')).map(jourEcrit).filter(Boolean).pop() || '', debut = /\b(anterieurs?|debut)\b/.test(plat(titre));
      const ecrit = jourEcrit(titre) || (entete && debut ? `${Number(entete.slice(0, 4)) - 1}-12-31` : entete), calcule = (l, au) => C.assetCumulated(l.bien, au), ecartDe = au => compares.reduce((s, l) => s + Math.abs(calcule(l, au) - l.dit), 0);
      const au = ecrit && ecrit <= `${an + 1}-12-31` ? ecrit : [1, 2, 3, 4, 0].map(x => `${an - x}-12-31`).concat([T]).map(j => [j, ecartDe(j)]).sort((x, y) => x[1] - y[1])[0][0];
      const ecarts = compares.map(l => ({ n: l.n, nom: l.nom, dit: l.dit, calcule: calcule(l, au), valeur: l.valeur })).filter(x => Math.abs(x.dit - x.calcule) > Math.max(1, x.valeur * 0.005)).sort((x, y) => Math.abs(y.dit - y.calcule) - Math.abs(x.dit - x.calcule));
      comparaison = { au, n: compares.length, dit: somme(compares, l => l.dit), calcule: somme(compares, l => calcule(l, au)), ecarts };
    }
    const proposees = new Map();
    entre.filter(l => l.proposee).forEach(l => proposees.set(l.bien.category, (proposees.get(l.bien.category) || 0) + 1));
    const premiere = entre.concat(de('famille')).map(l => l.bien.date).sort()[0] || '', anciens = entre.concat(de('famille')).filter(l => !l.achat && Number(l.bien.date.slice(0, 4)) < an);
    return {
      champs, titres, ligneTitres: rang >= 0 ? rows[rang].n : 0, largeur, avant: rows.slice(0, Math.max(0, rang)), ignorees: titres.filter((t, i) => t && !champs[i]), rangees: suite, lignes, us,
      entre, total: somme(entre, l => l.valeur), cumul, nette: C.round3(somme(entre, l => l.valeur) - cumul), dotation: somme(entre, l => C.assetYear(l.bien, exercice).annuity), exercice, annee: an,
      amortis: entre.filter(l => { const p = C.assetSchedule(l.bien); return p.length > 0 && p[p.length - 1].to < T; }).length,
      attendent: de('famille'), inconnues: [...inconnues.values()], deja: de('deja'), semblables: lignes.filter(l => l.comme), sortis: de('sorti'), rangent: de('titre'), refus: de('refus'),
      depuis, premiere, demande: anciens.length > 0, clos: clos && entre.some(l => l.bien.entreeLe === C.addDays(clos, 1)) ? clos : '',
      proposees: [...proposees], devinees: entre.filter(l => l.devine).length, delAchat: entre.length > 0 && entre.every(l => l.deLAchat), factures: entre.filter(l => l.achat).length, sansFiche: [...sansFiche], ttc,
      comparaison, annonce, repetes: [...entre.reduce((m, l) => m.set(`${plat(l.nom)}|${l.bien.date}|${l.valeur}`, (m.get(`${plat(l.nom)}|${l.bien.date}|${l.valeur}`) || []).concat([l])), new Map()).values()].filter(g => g.length > 1).map(g => ({ nom: g[0].nom, n: g.length }))
    };
  }

  // Écrire ce que le plan montre, une fiche par bien. Rend les identifiants, de quoi tout défaire.
  function reprendre(data, p) {
    data.assets = data.assets || [];
    return p.entre.map(l => { const a = { id: C.uid(), ...l.bien }; data.assets.push(a); return a.id; });
  }
  // « Annuler » : ce qui vient d'entrer s'en va, sauf un bien sorti du patrimoine depuis.
  function defaire(data, ids) { data.assets = (data.assets || []).filter(a => !ids.includes(a.id) || a.disposal); }

  // ---------- la fenêtre ----------
  // `o` : les outils de l'écran (app-1.js).
  // Un tableau de deux cents noms sans famille : on en demande vingt, « Toutes » règle le reste.
  const APERCU = 8, DE_PLUS = 50, CITES = 6, FAMILLES_DITES = 20;
  const ETATS = { nouveau: ['b-paid', 'entre'], famille: ['b-part', 'sa famille ?'], deja: ['', 'déjà là'], semblable: ['b-due', 'déjà là ?'], sorti: ['', 'sorti'], total: ['', 'total'], titre: ['', 'titre'], refus: ['b-late', 'refusé'] };
  function ecrans(o) {
    const { h, $, $$, lbl, info, pl, lfIc, modal, save, toast, toastUndo, plainError, bridge } = o;
    const D = () => o.donnees(), argent = n => C.money(n, o.company().currency), ans = n => pl(n, 'an');
    const cites = (l, n) => `${l.slice(0, n).map(x => `« ${h(x.length > 48 ? x.slice(0, 48) + '…' : x)} »`).join(', ')}${l.length > n ? '…' : ''}`;
    const choixFamille = choisie => `<option value="">— Choisis la famille —</option>${C.DEFAULT_ASSET_CLASSES.map(([v, nom]) => `<option value="${v}"${v === choisie ? ' selected' : ''}>${h(nom)}</option>`).join('')}`;

    // `texte` : un tableau déjà collé ou ouvert dans une autre fenêtre d'import.
    async function importer(apres, texte) {
      const geste = 'Reprendre tes biens', titre = 'Reprendre mes biens';
      if (o.enLecture('assets')) { toast(o.refusLecture('assets', 'repris'), true); return; }
      if (o.licenceBlock(geste, 'immos')) return;
      if (await o.demoBlock(geste)) return;
      const doigt = matchMedia('(pointer: coarse)').matches;
      let choix = {}, p = null, minuteur = null, touche = false, montre = APERCU;
      modal(`<div class="import-tableau" id="ib"><h2>${titre} ${info('imp.biens')}</h2>
        <p class="small muted">Le matériel que tu avais déjà quand tu as commencé SkanFact : ordinateurs, véhicules, machines, mobilier. Une ligne par bien, avec son nom, sa date, son prix, et sa durée ou son taux. Le tableau des amortissements de ton comptable convient tel quel. ${doigt ? 'Ouvre ton fichier Excel ou CSV, ou colle ton tableau dans la case' : `Copie ton tableau (${o.clavierLocal('<kbd>⌘</kbd> <kbd>C</kbd>')}) et colle-le dans la case (${o.clavierLocal('<kbd>⌘</kbd> <kbd>V</kbd>')}), ou ouvre ton fichier Excel ou CSV`}, <b>avec la ligne des titres</b>. Rien n'est enregistré avant ton accord.</p>
        <form id="ib-form" onsubmit="return false"><label class="field">${lbl('Tes lignes', 'imp.lignes')}<textarea id="ib-texte" rows="6" spellcheck="false" placeholder="${h('Désignation\tFamille\tMise en service\tValeur HT\tDurée\nCamionnette\tMatériel de transport\t15/03/2023\t62 000,000\t5 ans')}"></textarea></label></form>
        <div class="inline imp-source"><button type="button" class="btn btn-sm" id="ib-fichier">Ouvrir un fichier Excel ou CSV…</button><span class="small muted" id="ib-lu"></span></div>${o.lienModele('ib-modele')}
        <div id="ib-apercu" aria-live="polite"></div>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ib-ok" disabled>Reprendre</button></div></div>`,
      (layer, close) => {
        const zone = $('#ib-apercu', layer), ok = $('#ib-ok', layer), champ = $('#ib-texte', layer);
        const dessiner = () => {
          const actif = document.activeElement, retour = actif && zone.contains(actif) ? (actif.dataset.col != null ? `[data-col="${actif.dataset.col}"]` : actif.dataset.fam != null ? `[data-fam="${CSS.escape(actif.dataset.fam)}"]` : actif.id ? '#' + actif.id : null) : null;
          if (!champ.value.trim()) { p = null; zone.innerHTML = ''; ok.disabled = true; ok.textContent = 'Reprendre'; return; }
          p = plan(champ.value, D(), o.company(), choix);
          const n = p.entre.length, etat = new Map(p.lignes.map(l => [l.n, l])), nA = p.attendent.length, ecart = p.annonce ? C.round3(p.annonce.montant - p.annonce.lu) : 0;
          const bilan = n ? `<b>${pl(n, 'bien')} · ${argent(p.total)}</b>${p.cumul > 0.0005 ? `, dont ${argent(p.cumul)} déjà amortis : ${n > 1 ? 'ils valent' : 'il vaut'} encore ${argent(p.nette)}` : ''}.`
            : nA ? `<b>${pl(nA, 'bien attend', 'biens attendent')} ${nA > 1 ? 'leur' : 'sa'} famille</b> : choisis-la ci-dessous.`
              : p.deja.length ? `Rien à reprendre : ${p.deja.length > 1 ? `ces ${p.deja.length} biens sont` : 'ce bien est'} déjà dans SkanFact.` : 'Aucun bien à reprendre : choisis ci-dessous la colonne du nom, celle de la date et celle de la valeur.';
          // Le total du tableau se vérifie sur toutes ses lignes ; quand une partie reste de côté, il se dit avec elle, jamais à la place de ce qui entre.
          const total = !p.annonce || !(n || nA) ? '' : Math.abs(ecart) <= 0.0005 ? (Math.abs(p.total - p.annonce.lu) <= 0.0005 ? ' C\'est le total écrit dans ton tableau.' : ` Avec ce qui n'entre pas encore, c'est le total écrit dans ton tableau : ${argent(p.annonce.montant)}.`) : ` <span class="warn-text">Ton tableau annonce ${argent(p.annonce.montant)}, ses lignes en font ${argent(p.annonce.lu)} : vérifie qu'il n'en manque pas une.</span>`;

          const notes = [];
          if (n && p.dotation > 0.0005) notes.push(`<span id="ib-dotation">SkanFact en déduira ${argent(p.dotation)} de ton résultat de ${p.exercice}, un peu chaque jour.</span>`);
          if (p.amortis) notes.push(`<span id="ib-amortis">${p.amortis > 1 ? `${p.amortis} biens sont entièrement amortis : ils ne coûtent plus rien, et restent dans ta liste tant que tu les gardes.` : '1 bien est entièrement amorti : il ne coûte plus rien, et reste dans ta liste tant que tu le gardes.'}</span>`);
          if (p.proposees.length) notes.push(`<span id="ib-durees">Sans durée dans ton tableau, un bien prend celle de sa famille : ${p.proposees.map(([k]) => `${h(C.assetClassLabel(k).toLowerCase())}, ${ans(C.assetClassYears(k))}`).join(' ; ')}. Elle se change sur sa fiche (À VÉRIFIER\u2060 avec ton comptable).</span>`);
          if (p.delAchat) notes.push('<span id="ib-achat">Ton tableau donne la date d\'achat : c\'est elle qui fait partir l\'amortissement.</span>');
          if (p.devinees) notes.push(`<span id="ib-devinees">${p.devinees > 1 ? `${p.devinees} biens n'ont pas de jour précis : leur amortissement part` : '1 bien n\'a pas de jour précis : son amortissement part'} du premier jour de l'année ou du mois écrit.</span>`);
          if (p.ttc) notes.push('<span class="warn-text" id="ib-ttc">Ta colonne est toutes taxes comprises. Si tu as récupéré la TVA de ces achats, il faut la valeur hors taxes.</span>');
          if (p.factures) notes.push(`<span id="ib-factures">${p.factures > 1 ? `${p.factures} biens sont déjà dans tes achats : ils prennent leur fiche, et ne comptent pas` : '1 bien est déjà dans tes achats : il prend sa fiche, et ne compte pas'} deux fois.</span>`);
          if (p.repetes.length) notes.push(`<span id="ib-repetes">${p.repetes.slice(0, 3).map(x => `« ${h(x.nom)} » est écrit ${x.n} fois : ce sont ${x.n} biens`).join(' ; ')}${p.repetes.length > 3 ? '…' : ''}.</span>`);
          if (p.sansFiche.length) notes.push(`Fournisseur${p.sansFiche.length > 1 ? 's' : ''} sans fiche, noté${p.sansFiche.length > 1 ? 's' : ''} sur le bien : ${cites(p.sansFiche, 4)}.`);
          if (p.deja.length && (n || nA)) notes.push(`${p.deja.length > 1 ? `${p.deja.length} biens sont` : '1 bien est'} déjà dans SkanFact.`);
          if (p.sortis.length) notes.push(`<span id="ib-sortis">${p.sortis.length > 1 ? `${p.sortis.length} biens déjà sortis restent` : '1 bien déjà sorti reste'} de côté : ${cites(p.sortis.map(l => l.nom), 3)}.</span>`);
          if (p.avant.length) notes.push(`${p.avant.length > 1 ? `Les ${p.avant.length} lignes au-dessus des titres restent` : 'La ligne au-dessus des titres reste'} de côté.`);
          if (p.rangent.length) notes.push(`<span id="ib-rangent">${p.rangent.length > 1 ? 'Lignes lues comme des titres' : 'Ligne lue comme un titre'}, sans valeur ni date : ${cites(p.rangent.map(l => l.texte), 5)}.</span>`);
          if (p.ignorees.length) notes.push(`<span id="ib-ignorees">${p.ignorees.length > 1 ? 'Colonnes laissées' : 'Colonne laissée'} de côté : ${cites(p.ignorees, 6)}.</span>`);

          // « Dans tes comptes SkanFact depuis » : une question pour tous, celle de la fiche d'un bien. Un bien de l'année n'en a pas besoin.
          const jours = [];
          for (let y = Math.max(Number(p.premiere.slice(0, 4)) + 1 || p.annee, p.annee - 11); y <= p.annee + 1; y++) jours.push(`${y}-01-01`);
          if (p.depuis && !jours.includes(p.depuis)) jours.push(p.depuis);
          const veille = p.depuis ? C.addDays(p.depuis, -1) : '';
          const question = !p.demande ? '' : `<label class="field" id="ib-depuis-l">${lbl('Dans tes comptes SkanFact depuis', 'immo.entree')}<select id="ib-depuis">${jours.sort().map(j => `<option value="${j}"${j === p.depuis ? ' selected' : ''}>${h(C.fmtDate(j))}</option>`).join('')}<option value=""${p.depuis ? '' : ' selected'}>Leur mise en service : SkanFact tient aussi les années d'avant</option></select>
            <small class="small muted" id="ib-depuis-dit">${p.clos ? `Tes comptes sont clôturés jusqu'au ${C.fmtDate(p.clos)} : ces biens y entrent le ${C.fmtDate(C.addDays(p.clos, 1))}, le premier jour ouvert. Leur amortissement part bien de leur date.` : p.depuis ? `Ce qui est amorti au ${C.fmtDate(veille)} est déjà dans tes comptes d'avant : il entre avec chaque bien, sans redevenir une charge.` : 'SkanFact comptera en charge l\'amortissement de chacune des années passées.'}</small></label>`;
          const reste = p.inconnues.filter(x => !x.choisie), familles = !p.inconnues.length ? '' : `<div class="info-box ib-familles" id="ib-familles"><b>${reste.length ? `${pl(nA, 'bien attend', 'biens attendent')} ${nA > 1 ? 'leur' : 'sa'} famille` : 'Leur famille est choisie'}</b> : elle range tes biens, et propose leur durée.
            ${p.inconnues.slice(0, FAMILLES_DITES).map(x => `<label class="ib-fam"><span>« ${h(x.texte)} »${x.n > 1 ? ` <small class="muted">${pl(x.n, 'bien')}</small>` : ''}</span><select data-fam="${h(x.cle)}">${choixFamille(x.choisie)}</select></label>`).join('')}
            ${reste.length > 1 ? `<label class="ib-fam ib-fam-tout"><span>${reste.length < p.inconnues.length ? 'Toutes celles qui restent' : 'Toutes'}</span><select data-fam="*">${choixFamille('')}</select></label>` : ''}</div>`;
          const M = p.comparaison, juste = M && !M.ecarts.length;
          const compare = !M ? '' : juste ? `<p class="small" id="ib-compare"><span class="ok-text">${lfIc('coche', 14, 2.6)} Au ${C.fmtDate(M.au)}, ton tableau et SkanFact disent la même chose</span> : ${argent(M.calcule)} déjà amortis${Math.abs(M.dit - M.calcule) > 0.0005 ? `, à ${argent(Math.abs(C.round3(M.dit - M.calcule)))} près` : ''}.</p>`
            : `<div class="warn-box" id="ib-compare"><b>Au ${C.fmtDate(M.au)}, ton tableau dit ${argent(M.dit)} déjà amortis, SkanFact en calcule ${argent(M.calcule)}.</b>
              <ul>${M.ecarts.slice(0, CITES).map(x => `<li>Ligne ${x.n}, « ${h(x.nom)} » : ${argent(x.dit)} dans ton tableau, ${argent(x.calcule)} ici.</li>`).join('')}${M.ecarts.length > CITES ? `<li>et ${pl(M.ecarts.length - CITES, 'autre bien', 'autres biens')}.</li>` : ''}</ul>
              <span class="small">Regarde ${M.ecarts.length > 1 ? 'leur date, leur durée et leur' : 'sa date, sa durée et sa'} valeur résiduelle. SkanFact compte la première année au jour près : ton comptable compte peut-être l'année entière. À VÉRIFIER\u2060 avec lui.</span></div>`;
          // Le nom du bien, et ce que SkanFact en fera : au téléphone, les colonnes du tableau sont hors de vue.
          const lu = l => {
            const b = l.bien, uni = x => `<span class="nw">${h(x)}</span>`;   // un nombre ne se sépare pas de ce qu'il compte
            const dit = !b ? h(l.motif) : !b.category ? 'famille à choisir' : [h(C.assetClassLabel(b.category)), uni(ans(b.years) + (l.proposee ? ' proposés' : ''))].concat(l.cumul > 0.0005 ? uni(`${argent(l.cumul)} amortis`) : []).join(' · ');
            return `${l.nom ? h(l.nom) : ''}${dit ? `<small class="muted">${dit}</small>` : ''}`;
          };
          const cols = Array.from({ length: p.largeur }, (_, i) => i), cachees = p.rangees.length - montre;
          zone.innerHTML = `<p class="imp-bilan" id="ib-bilan">${bilan}${total}</p>
            <div class="la-choix">${question}</div>${familles}${compare}
            ${p.semblables.length ? `<div class="info-box" id="ib-semblables"><b>${p.semblables.length > 1 ? `${p.semblables.length} biens ressemblent` : '1 bien ressemble'} à un bien déjà là</b> : ${p.semblables.slice(0, 4).map(l => `« ${h(l.nom)} » (${h(l.comme)})`).join(' ; ')}${p.semblables.length > 4 ? '…' : ''}.
              <label class="check"><input type="checkbox" id="ib-semblables-ok"${choix.semblables ? ' checked' : ''}> <span>${p.semblables.length > 1 ? 'Ce sont d\'autres biens : les reprendre aussi' : 'C\'est un autre bien : le reprendre aussi'}</span></label></div>` : ''}
            ${p.refus.length ? `<div class="warn-box imp-refus" id="ib-refus"><b>${pl(p.refus.length, 'ligne refusée', 'lignes refusées')} : ${p.refus.length > 1 ? 'elles n\'entrent' : 'elle n\'entre'} pas.</b><ul>${p.refus.map(l => `<li>Ligne ${l.n}${l.texte ? ` (${h(l.texte)})` : ''} : ${h(l.motif)}.</li>`).join('')}</ul>
              <span class="small">Corrige ${p.refus.length > 1 ? 'ces lignes' : 'cette ligne'} dans ton tableur et recommence : ce qui est déjà repris sera reconnu, jamais doublé.</span></div>` : ''}
            <p class="small muted">Au-dessus de chaque colonne, ce qu'elle contient : change-le si SkanFact s'est trompé. Une colonne sur « Ignorer » n'entre pas.</p>
            <div class="scroll-x imp-cadre"><table class="mini imp-table" data-sans-cartes>
              <thead><tr><th class="imp-st-h">Ligne</th><th class="imp-st-h">Ce que SkanFact lit</th>${cols.map(i => `<th><select data-col="${i}" aria-label="Colonne ${i + 1}${p.titres[i] ? ` « ${h(p.titres[i])} »` : ''} : ce qu'elle contient"><option value="">— Ignorer —</option>${CHAMPS.map(c => `<option value="${c.k}"${p.champs[i] === c.k ? ' selected' : ''}>${h(c.label)}</option>`).join('')}</select>${p.titres[i] ? `<div class="small muted imp-titre">« ${h(p.titres[i])} »</div>` : ''}</th>`).join('')}</tr></thead>
              <tbody>${p.rangees.slice(0, montre).map(r => { const l = etat.get(r.n) || {}, [cls, mot] = ETATS[l.statut] || ['', '']; return `<tr class="${l.statut === 'refus' ? 'row-warn' : ''}" data-ib="${r.n}"><td class="nw"><span class="small muted">${r.n}</span>${mot ? ` <span class="badge ${cls}">${mot}</span>` : ''}</td><td class="ib-lu">${lu(l)}</td>${cols.map(i => `<td class="${p.champs[i] ? '' : 'imp-ignore'}" title="${h(r.c[i])}">${h(r.c[i])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
            ${cachees > 0 ? `<button type="button" class="btn-lien" id="ib-plus">Voir ${cachees > 1 ? `les ${Math.min(cachees, DE_PLUS)} lignes suivantes` : 'la dernière ligne'}</button>` : ''}
            <label class="check"><input type="checkbox" id="ib-entete"${p.ligneTitres ? ' checked' : ''}> La première ligne donne les titres des colonnes ${info('imp.entete')}</label>
            ${notes.length ? `<ul class="small muted imp-notes" id="ib-notes">${notes.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}`;
          ok.disabled = !n; ok.textContent = n ? `Reprendre ${pl(n, 'bien')}` : 'Reprendre';

          $$('[data-col]', zone).forEach(s => { s.onchange = () => { const v = s.value; touche = true; choix.champs = p.champs.map(x => (v && !DE_JOINT.has(v) && x === v ? '' : x)); choix.champs[Number(s.dataset.col)] = v; dessiner(); }; });
          $$('[data-fam]', zone).forEach(s => { s.onchange = () => { touche = true; choix.familles = { ...choix.familles }; (s.dataset.fam === '*' ? p.inconnues.filter(x => !x.choisie).map(x => x.cle) : [s.dataset.fam]).forEach(c => { choix.familles[c] = s.value; }); dessiner(); }; });
          if ($('#ib-depuis', zone)) $('#ib-depuis', zone).onchange = e => { touche = true; choix.depuis = e.target.value; dessiner(); };
          if ($('#ib-semblables-ok', zone)) $('#ib-semblables-ok', zone).onchange = e => { touche = true; choix.semblables = e.target.checked; dessiner(); };
          if ($('#ib-plus', zone)) $('#ib-plus', zone).onclick = () => { montre += DE_PLUS; dessiner(); };
          $('#ib-entete', zone).onchange = e => { choix = { entete: e.target.checked, ...(choix.depuis === undefined ? {} : { depuis: choix.depuis }) }; dessiner(); };
          const la = retour && $(retour, zone); if (la) la.focus();
        };
        // Un AUTRE tableau collé repart de zéro : les colonnes et les familles choisies pour le précédent ne veulent rien dire pour celui-ci.
        let tete = '';
        const poser = (t, lu) => { champ.value = t; tete = (t.split(/\r?\n/)[0] || '').trim(); choix = {}; touche = false; montre = APERCU; $('#ib-lu', layer).textContent = lu || ''; dessiner(); };
        champ.oninput = () => {
          const t = (champ.value.split(/\r?\n/)[0] || '').trim();
          if (t !== tete) { tete = t; choix = {}; montre = APERCU; }
          clearTimeout(minuteur); minuteur = setTimeout(dessiner, 120);
        };
        $('#ib-modele', layer).onclick = e => o.telechargerLeModele(e.currentTarget, 'biens', { titre });
        $('#ib-fichier', layer).onclick = async () => {
          let r;
          try { r = await bridge.openText({ title: titre }); } catch (e) { return toast(plainError(e), true); }
          if (!r || r.canceled) return;
          if (!r.ok) { p = null; ok.disabled = true; zone.innerHTML = `<div class="warn-box" id="ib-illisible" role="alert">${h(r.motif)}</div>`; return; }
          poser(r.texte, `Lu dans « ${r.nom} »`);
        };
        ok.onclick = () => {
          // Le dernier caractère tapé a pu arriver après le dernier dessin : on relit ce qui est dans la case.
          clearTimeout(minuteur); dessiner();
          if (!p || !p.entre.length) return;
          const n = p.entre.length, dit = `${pl(n, 'bien repris', 'biens repris')} : ${argent(p.total)}${p.cumul > 0.0005 ? `, dont ${argent(p.cumul)} déjà amortis` : ''}`, ids = reprendre(D(), p);
          save(true); close(); if (apres) apres();
          toastUndo(dit, () => { defaire(D(), ids); save(true); if (apres) apres(); toast('Reprise annulée : rien n\'a changé.'); });
        };
        if (texte) poser(texte); else (doigt ? $('#ib-fichier', layer) : champ).focus();
      }, null, { garde: () => !!p && (touche || !$('#ib-lu').textContent), perte: 'Les lignes lues dans cette fenêtre ne seront pas reprises.' });
    }
    return { importer };
  }

  return { CHAMPS, lireTitre, familleEcrite, familleDuCompte, jourDuBien, plan, reprendre, defaire, ecrans };
});
