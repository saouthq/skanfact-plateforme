// « Avant SkanFact » (1.390.302 et 1.390.343 ; ce fichier depuis la 1.390.497 ; docs/avant-skanfact.md). Ce que les clients devaient déjà le jour où l'on a commencé :
// l'encaisser, le corriger, le voir d'un coup, et reprendre toute la liste depuis un tableur, sans l'IA. Et ce qu'on devait soi-même à ses fournisseurs (1.390.498) :
// la même lecture, d'autres mots, une autre pièce (`sens` : 'dois'). Chargé au premier geste : rien n'en pèse à l'ouverture.
// En haut, le calcul (sans écran : les essais le jouent dans Node) ; en bas, les fenêtres. Rien ne part : le tableau se lit sur le poste.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanAvant = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // ---------- lire la liste d'un ancien logiciel ----------
  const CHAMPS = [
    { k: 'number', label: 'N° de facture' }, { k: 'client', label: 'Client', joint: true }, { k: 'date', label: 'Date' }, { k: 'dueDate', label: 'Échéance' },
    { k: 'ttc', label: 'Montant TTC' }, { k: 'reste', label: 'Reste à payer' }, { k: 'paye', label: 'Déjà payé' }, { k: 'statut', label: 'Payée ou non' }, { k: 'ht', label: 'Montant HT' },
    { k: 'subject', label: 'Objet', joint: true }, { k: 'matricule', label: 'Matricule du client' }, { k: 'phone', label: 'Téléphone du client' }, { k: 'email', label: 'E-mail du client' }, { k: 'devise', label: 'Devise' }];
  const DE_JOINT = new Set(CHAMPS.filter(c => c.joint).map(c => c.k));
  // Les mêmes cases, dites pour un fournisseur.
  const champsDe = sens => (sens !== 'dois' ? CHAMPS : CHAMPS.map(c => ({ ...c, label: c.label.replace(/^Client$/, 'Fournisseur').replace('du client', 'du fournisseur') })));
  const texteDe = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const cle = v => texteDe(v).toLowerCase();
  // Le yuan n'est pas tenu (`C.CURRENCIES`), il se nomme quand même.
  const monnaie = d => (d === 'CNY' ? 'yuan' : C.nomDeDevise(d).toLowerCase());
  const plat = C.platTitre;

  // Ce que dit un titre de colonne : [sa case, sa force]. La plus forte l'emporte quand deux colonnes disent la même chose (« Total » et « Montant TTC »). Vide : de côté.
  const LUI = /\b(fournisseurs?|suppliers?|vendors?|creanciers?|frs)\b/g, UN_CODE = /\b(codes?|comptes?|id|n|no|num|numero)\b/;
  function lireTitre(brut, sens) {
    const sansJour = texteDe(brut).replace(/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/g, ''), t = plat(sansJour), a = re => re.test(t);
    // Une case qui porte une adresse ou un numéro est une donnée, jamais un titre.
    if (!t || sansJour.includes('@') || (sansJour.match(/\d/g) || []).length >= 5) return null;
    if (a(/\b(e ?mails?|mails?|courriels?)\b/)) return ['email', 2];
    if (a(/\b(tel|telephones?|gsm|portables?|mobiles?|phones?|fixe)\b/)) return ['phone', 2];
    if (a(/\b(matricules?|mf|cin|fiscal|vat number|tax id)\b/)) return ['matricule', 2];
    // « Fournisseur », « N° facture fournisseur », « Solde fournisseur » : dans ce qu'on doit, c'est lui, sauf ce que le reste du titre dit déjà. Dans une liste de clients, de côté.
    const sansLui = t.replace(LUI, ' ').replace(/\s+/g, ' ').trim();
    if (sansLui !== t) return sens !== 'dois' || (UN_CODE.test(sansLui) && !/\b(factures?|pieces?|invoices?)\b/.test(sansLui)) ? null : lireTitre(sansLui, sens) || ['client', 3];
    if (sens === 'dois' && a(/\b(clients?|customers?|debiteurs?)\b/)) return null;
    if (a(/\b(tva|vat|timbres?|fodec|retenues?|rs|remises?|taux|fournisseurs?|suppliers?|commandes?|orders?|bl|devis|relances?|jours|days|age|retards?|modes?|moyens?|banques?|cheques?|commercial|vendeurs?|agents?|villes?|adresses?|pays|types?|natures?)\b/)) return null;
    const jour = a(/\b(dates?|jour)\b/);
    if (!jour && (a(/\b(restes?|restante?s?|soldes?|impayee?s?|creances?|encours|outstanding|unpaid|remaining|balance)\b/) || a(/\b(montant|total|somme|amount|net) (du|dus|due|dues)\b|^(du|dus)$/) || a(/\bnon (regle|paye|encaisse|solde|verse)e?s?\b/)))
      return ['reste', a(/\b(restes?|soldes?|outstanding|balance)\b/) ? 3 : 2];
    if (a(/\b(payee?s?|reglee?s?|reglements?|encaissee?s?|encaissements?|versee?s?|versements?|acomptes?|avances?|recue?s?|paid|received|paiements?|payments?)\b/)) return jour || a(/\b(le|ref|references?|n|no|numero)\b/) ? null : ['paye', 2];
    if (a(/\b(statuts?|status|etats?|situation|soldee?s?|lettree?s?|lettrage)\b/)) return ['statut', 2];
    if (a(/\b(echeances?|due|limite|payable)\b/)) return ['dueDate', 3];
    if (jour || a(/\b(emise?|emission|issued)\b/)) return ['date', a(/\b(factures?|pieces?|emise?|emission|invoices?)\b/) ? 3 : 2];
    if (a(/\b(devises?|monnaies?|currency)\b/)) return ['devise', 2];
    if (a(/\b(ht|hors taxes?|excl\w*)\b/) && !a(/\bttc\b/)) return ['ht', 2];
    if (a(/\bttc\b/)) return ['ttc', 4];
    // Au compte d'un fournisseur, le débit est ce qu'on lui a payé, le crédit ce qu'il a facturé.
    if (sens === 'dois' && a(/\bdebits?\b/)) return ['paye', 1];
    if (a(/\b(montants?|totaux|total|amounts?|valeurs?|net a payer|credits?|debits?)\b/)) return ['ttc', a(/\b(factures?|total|net)\b/) ? 3 : 2];
    if (a(/\b(clients?|customers?|debiteurs?|tiers|raison|societes?|company|noms?|prenoms?|name|intitules?)\b/)) return a(/\b(codes?|n|no|num|numero|ref|references?|id|comptes?)\b/) ? null : ['client', 2];
    if (a(/\b(factures?|invoices?|pieces?|documents?|doc|numeros?|num|n|no|nr|number|refs?|references?)\b/)) return ['number', a(/\b(factures?|invoices?)\b/) ? 4 : a(/\b(pieces?|documents?|doc)\b/) ? 3 : 2];
    if (a(/\b(objets?|libelles?|designations?|descriptions?|subject|label|observations?|notes?|commentaires?|remarques?|travaux|prestations?)\b/)) return ['subject', 1];
    return null;
  }

  // « 1 200,500 DT », « 120,000- » et « (120,000) » (un avoir), « 350,000 C » (au crédit). null : vide ; NaN : illisible, jamais un zéro inventé.
  function montantDe(v, us) {
    let s = texteDe(v).replace(/\u2212/g, '-');
    if (!s || /^[-–—./*]+$/.test(s)) return null;
    let moins = false;
    const par = /^\((.+)\)$/.exec(s); if (par) { s = par[1]; moins = true; }
    if (/\d\s*-$/.test(s)) { s = s.replace(/-$/, ''); moins = true; }
    const sens = /\d\s*(d|c|db|cr)\.?$/i.exec(s); if (sens) { s = s.slice(0, s.length - sens[0].length + 1); if (/^c/i.test(sens[1])) moins = true; }
    if (us) s = s.replace(/,/g, '');
    const n = C.nombreImport(s);
    return n === null || Number.isNaN(n) ? n : moins ? -Math.abs(n) : n;
  }
  const MOIS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'], MOIS_EN = { feb: 2, apr: 4, may: 5, jun: 6, jul: 7, aug: 8 };
  // « 16/10/2026 », « 2026-10-16 00:00 », « 16 octobre 2026 ». null : vide ; NaN : illisible.
  function jourDe(v) {
    const s = texteDe(v).replace(/[ T]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?Z?$/, '').replace(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/, '$1-$2-$3');
    if (!s || /^[-–—./]+$/.test(s)) return null;
    const m = /^(\d{1,2}) ([a-z]{3,9}) (\d{2,4})$/.exec(plat(s));
    if (!m) return C.dateImport(s);
    const i = MOIS.findIndex(x => m[2].startsWith(x)) + 1 || MOIS_EN[m[2].slice(0, 3)] || 0;
    return i ? C.dateImport(`${m[1]}/${i}/${m[3]}`) : NaN;
  }
  const OUI = /^(oui|o|yes|y|x|ok|vrai|true|payee?|reglee?|soldee?|encaissee?|acquittee?|lettree?|paid|closed|settled)$/;
  const NON = /^(non|n|no|faux|false|impayee?|non (payee?|reglee?|soldee?|encaissee?|lettree?)|en attente|en cours|en retard|echue?|ouverte?|due?|a (payer|regler|encaisser)|unpaid|open|overdue|pending|not paid|envoyee?|emise?|validee?)$/;
  const EN_PARTIE = /\b(partiel\w*|en partie|partly|partial\w*)\b/;
  // « Total », « TOTAL GÉNÉRAL » : rien que des mots de total. « Total Énergies » est un client.
  const RIEN_QU_UN_TOTAL = /^((sous|sub|grand|total|totaux|general|montant|solde|balance|net|a payer|reste|du|ttc|ht|dt|tnd|dinars?|amount|due|clients?|fournisseurs?|factures?|impayee?s?|creances?|dettes?)\s*)+$/;
  const estTotal = v => { const t = plat(v); return !!t && /^(sous total|soustotal|sub total|subtotal|grand total|total|totaux|montant total|solde total)\b/.test(t); };

  // Les colonnes d'une rangée de titres : la case de chacune, une seule colonne par case (sauf le nom et l'objet, qui s'écrivent parfois en deux).
  function poserLesTitres(titres, sens) {
    const lus = titres.map(t => lireTitre(t, sens)), out = titres.map(() => ''), mieux = {};
    lus.forEach((x, i) => { if (x && !DE_JOINT.has(x[0]) && (mieux[x[0]] === undefined || x[1] > lus[mieux[x[0]]][1])) mieux[x[0]] = i; });
    lus.forEach((x, i) => { if (x && (DE_JOINT.has(x[0]) || mieux[x[0]] === i)) out[i] = x[0]; });
    return out;
  }
  // La rangée des titres : celle, parmi les trente premières, qui nomme le plus de colonnes, dont une somme et un client ou un numéro. Une rangée qui porte un montant
  // ou une date est une ligne, pas des titres.
  function rangeeDesTitres(rows, sens) {
    let mieux = null;
    rows.slice(0, 30).forEach((r, i) => {
      if (r.c.some(x => /\d/.test(x) && (Number.isFinite(montantDe(x)) || typeof jourDe(x) === 'string'))) return;
      const vus = new Set(r.c.map(t => lireTitre(t, sens)).filter(Boolean).map(x => x[0]));
      if (vus.size < 2 || !(vus.has('client') || vus.has('number')) || !(vus.has('ttc') || vus.has('reste'))) return;
      if (!mieux || vus.size > mieux.n) mieux = { i, n: vus.size };
    });
    return mieux ? mieux.i : -1;
  }
  // Sans titres, les cases parlent : une date est une date, un nombre à virgule un montant, un mot un client, un mot avec des chiffres un numéro. À corriger à l'écran.
  function deviner(rows, largeur) {
    const out = new Array(largeur).fill(''), libre = k => !out.includes(k);
    for (let i = 0; i < largeur; i++) {
      const cases = rows.slice(0, 40).map(r => r.c[i]).filter(Boolean), part = f => cases.filter(f).length / Math.max(1, cases.length);
      if (!cases.length) continue;
      const dates = part(x => typeof jourDe(x) === 'string' && !/^\d+$/.test(x)), nombres = part(x => Number.isFinite(montantDe(x)));
      if (dates > 0.6) out[i] = libre('date') ? 'date' : libre('dueDate') ? 'dueDate' : '';
      else if (nombres > 0.6 && part(x => /[.,]\d/.test(x)) > 0.3) out[i] = libre('ttc') ? 'ttc' : libre('reste') ? 'reste' : '';
      else if (part(x => /\d/.test(x)) > 0.6) out[i] = libre('number') ? 'number' : '';
      else if (part(x => /[a-z]{2}/i.test(x)) > 0.6) out[i] = libre('client') ? 'client' : libre('subject') ? 'subject' : '';
    }
    return out;
  }

  // Le PLAN d'une reprise. `choix` : { sens ('dois' : à des fournisseurs), entete, champs, le (la date, quand le fichier n'en donne pas), creer (faux : ce rôle ne crée pas de
  // fiche), taux (par monnaie) et seuil (de la retenue), pour ce qu'on doit }. Chaque rangée rend son état : `nouveau` (elle entre), `payee` (de côté, ou dans l'historique si on le
  // veut), `taux` (elle attend celui de sa monnaie), `deja`, `doublon`, `faveur` (un avoir, un trop-perçu), `total`, `refus`. Un montant se compte dans notre monnaie.
  function plan(texte, data, company, choix, auj) {
    const o = choix || {}, co = company || {}, T = auj || C.today(), base = C.normCurrency(co.currency), d = data || {};
    const dois = o.sens === 'dois', tiers = dois ? 'fournisseur' : 'client', fiches = (dois ? d.suppliers : d.clients) || [], devises = new Map(), numDe = x => cle(x.number);
    const rows = C.decouperTableau(texte, C.separateurTableau(texte), true).map((r, k) => ({ n: k + 1, c: r.map(texteDe) })).filter(r => r.c.some(Boolean));
    const largeur = rows.reduce((m, r) => Math.max(m, r.c.length), 0);
    rows.forEach(r => { while (r.c.length < largeur) r.c.push(''); });
    const trouve = rangeeDesTitres(rows, o.sens), rang = o.entete === false ? -1 : trouve >= 0 ? trouve : o.entete === true ? 0 : -1;
    const titres = rang >= 0 ? rows[rang].c : [], suite = rows.slice(rang + 1);
    const champs = Array.from({ length: largeur }, (_, i) => (o.champs ? o.champs[i] || '' : rang >= 0 ? poserLesTitres(titres, o.sens)[i] : deviner(suite, largeur)[i]) || '');
    const col = k => champs.indexOf(k), cases = k => (col(k) < 0 ? [] : suite.map(r => r.c[col(k)]).filter(Boolean));
    // « Impayé : oui », « Réglé : non », « Payé : 12/11/2026 » : des mots ou des jours là où l'on attendait un montant. C'est un état, pas une somme.
    let envers = false;
    ['reste', 'paye'].forEach(k => {
      const v = cases(k);
      if (!v.length || col('statut') >= 0 || v.filter(x => Number.isFinite(montantDe(x))).length * 2 >= v.length) return;
      if (v.filter(x => OUI.test(plat(x)) || NON.test(plat(x)) || EN_PARTIE.test(plat(x)) || typeof jourDe(x) === 'string').length * 2 < v.length) return;
      champs[col(k)] = 'statut'; envers = k === 'reste';
    });
    const us = cases('ttc').concat(cases('reste'), cases('paye')).some(x => /,\d{3}\.\d/.test(x));
    // Sans numéro de facture nulle part, une ligne est le SOLDE d'un client. Sans date nulle part, on la demande : rien ne l'invente.
    const soldes = col('number') < 0, sansDate = col('date') < 0, enGroupes = col('client') < 0;
    const duTitre = titres.map(t => /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.exec(t)).filter(Boolean).map(m => jourDe(m[0])).find(j => typeof j === 'string' && j <= T);
    const le = o.le && o.le <= T ? o.le : duTitre || T;

    const lire = (r, k) => [...new Set(r.c.filter((x, i) => champs[i] === k && x))].join(' ');
    const lignes = [], vues = new Map(), neufs = new Map(), totaux = [];
    let groupe = '', sansEcheance = 0;
    const emises = dois ? new Map() : new Map((d.documents || []).filter(x => (x.type === 'facture' || x.type === 'avoir') && x.number).map(x => [cle(x.number), x]));
    suite.forEach(r => {
      const mots = r.c.filter(Boolean), dire = (statut, motif, plus) => { const l = { n: r.n, statut, motif: motif || '', texte: mots.slice(0, 3).join(', '), ...plus }; lignes.push(l); return l; };
      const ttcLu = montantDe(lire(r, 'ttc'), us), resteLu = montantDe(lire(r, 'reste'), us), payeLu = montantDe(lire(r, 'paye'), us);
      const numero = lire(r, 'number'), jourLu = jourDe(lire(r, 'date')), nom = lire(r, 'client') || (enGroupes ? groupe : '');
      // Un sous-total, un total : jamais une facture. Le dernier sert à vérifier ce qu'on a lu.
      const premier = mots.find(x => /[a-z]/i.test(x)) || '';
      if (estTotal(premier) && typeof jourLu !== 'string' && (soldes && !enGroupes ? RIEN_QU_UN_TOTAL.test(plat(premier)) : true)) {
        const m = resteLu != null && !Number.isNaN(resteLu) ? resteLu : ttcLu;
        totaux.push({ n: r.n, texte: premier, montant: m == null || Number.isNaN(m) ? null : C.round3(m), general: RIEN_QU_UN_TOTAL.test(plat(premier)) }); dire('total'); return;
      }
      // Un relevé rangé par client : son nom seul sur une rangée, ses factures dessous.
      if (enGroupes && mots.length < 3 && typeof jourLu !== 'string' && !Number.isFinite(ttcLu) && !Number.isFinite(resteLu)) { groupe = premier.replace(/^(clients?|fournisseurs?|compte|tiers)\s*:?\s+/i, '').replace(/^(411\w*|c?\d{3,})\s*[-–:]?\s+/i, '').trim(); dire('groupe'); return; }
      if (!nom) { dire('refus', `le ${tiers} manque`); return; }
      if (!soldes && !numero) { dire('refus', 'son numéro manque'); return; }
      const illisible = [['ttc', ttcLu], ['reste', resteLu], ['paye', payeLu]].find(([, v]) => Number.isNaN(v));
      if (illisible) { dire('refus', `« ${lire(r, illisible[0])} » n'est pas un montant`); return; }
      if (Number.isNaN(jourLu)) { dire('refus', `« ${lire(r, 'date')} » n'est pas une date : écris-la jour/mois/année, comme 16/10/2026`); return; }
      const sienne = lire(r, 'devise'), autre = [sienne, lire(r, 'ttc'), lire(r, 'reste')].flatMap(C.devisesDans).find(x => x !== base) || '';   // (le yuan, qu'on ne tient pas, se lisait en dinars)
      if (sienne && !C.devisesDans(sienne).length) { dire('refus', `« ${sienne} » : SkanFact ne connaît pas cette monnaie`); return; }
      if (autre && dois && !C.CURRENCIES.includes(autre)) { dire('refus', `elle est en ${monnaie(autre)} : SkanFact ne tient pas encore cette monnaie, écris-y son montant converti en ${monnaie(base)}`); return; }
      if (autre && !dois) { dire('refus', `elle est en ${monnaie(autre)} : une facture d'avant se reprend en ${monnaie(base)}, écris-y son montant converti`); return; }

      const s = plat(lire(r, 'statut')), jourPaye = s ? jourDe(lire(r, 'statut')) : null;
      const dit = !s ? null : typeof jourPaye === 'string' ? 'oui' : EN_PARTIE.test(s) ? 'partie' : OUI.test(s) ? (envers ? 'non' : 'oui') : NON.test(s) ? (envers ? 'oui' : 'non') : null;
      let ttc = ttcLu, reste = resteLu;
      if (reste === null && ttc !== null && payeLu !== null) reste = C.round3(ttc - payeLu);
      if (ttc === null && reste !== null) ttc = C.round3(reste + Math.max(0, payeLu || 0));
      if (ttc === null) { dire('refus', 'il manque son montant'); return; }
      if (reste === null) {
        if (dit === 'partie') { dire('refus', 'payée en partie, sans dire combien il reste : ajoute une colonne « Reste à payer »'); return; }
        reste = dit === 'oui' ? 0 : ttc;
      }
      ttc = C.round3(ttc); reste = C.round3(reste);
      if (ttc < 0 || reste < 0) { dire('faveur', '', { client: nom, montant: C.round3(-Math.min(ttc, reste)) }); return; }
      if (reste > ttc + 0.0005) { dire('refus', `il en resterait ${C.money(reste)} sur ${C.money(ttc)} : l'un des deux montants est faux`); return; }
      if (ttc === 0) { dire('refus', 'son montant est à zéro'); return; }

      const echLue = jourDe(lire(r, 'dueDate')), echDite = typeof echLue === 'string' ? echLue : '';
      const date = typeof jourLu === 'string' ? jourLu : echDite && echDite < le ? echDite : le;
      if (!sansDate && jourLu === null) { dire('refus', 'sa date manque'); return; }
      if (date > T) { dire('refus', `sa date (${C.fmtDate(date)}) est à venir`); return; }
      // Le client, ou le fournisseur : celui qui a ce matricule ou ce nom, sinon une fiche à créer.
      const qui = { name: nom, matricule: lire(r, 'matricule') }, connu = fiches.find(c => C.memeClient(c, qui)) || null, k = connu ? connu.id : 'neuf:' + C.cleNom(nom);
      if (!connu && o.creer === false) { dire('refus', `« ${nom} » n'a pas de fiche, et ton rôle n'en crée pas`); return; }
      if (!connu) { const f = neufs.get(k) || { name: nom, matricule: '', phone: '', email: '' }; ['matricule', 'phone', 'email'].forEach(x => { f[x] = f[x] || lire(r, x); }); neufs.set(k, f); }
      // La même facture sur deux lignes : deux échéances, ou la même deux fois.
      let number = soldes ? `Solde au ${C.fmtDate(date)}` : numero;
      const meme = vues.get(k + '|' + cle(number));
      if (meme && !(echDite && meme.echeances.every(e => e && e !== echDite))) { dire('doublon', `la même facture qu'à la ligne ${meme.n}`, { client: nom }); return; }
      if (meme) { meme.echeances.push(echDite); number = `${number} (${meme.echeances.length}e échéance)`; } else vues.set(k + '|' + cle(number), { n: r.n, echeances: [echDite] });
      // Dans une autre monnaie, ce qu'on doit se compte à son taux ; tant qu'on ne l'a pas dit, la facture attend.
      const taux = autre ? Number((o.taux || {})[autre]) || 0 : 1, enBase = C.round3(reste * taux), paye = reste <= 0.0005;
      const ici = !connu ? null : dois ? (d.achatsAvant || []).find(v => v.supplierId === connu.id && numDe(v) === cle(number)) : (d.ventesAvant || []).find(v => v.clientId === connu.id && numDe(v) === cle(number));
      if (ici) { const la = dois ? C.etatAchatAvant(ici, co, d).reste : C.round3(Number(ici.reste) || 0), mo = n => C.money(n, autre || undefined); dire('deja', Math.abs(la - reste) > 0.0005 ? `ici il en reste ${mo(la)}, ton fichier dit ${mo(reste)} : corrige-la sur la fiche de ${connu.name} si besoin` : '', { client: nom, reste: enBase }); return; }
      if (!soldes && emises.has(cle(number))) { dire('deja', 'c\'est le numéro d\'une facture émise dans SkanFact', { client: nom, reste }); return; }
      if (dois && connu && (d.purchases || []).some(x => x.supplierId === connu.id && (x.kind || 'facture') === 'facture' && numDe(x) === cle(number))) { dire('deja', 'cette facture est déjà dans tes achats', { client: nom, reste: enBase }); return; }
      if (autre && !paye) { const x = devises.get(autre) || { devise: autre, n: 0, reste: 0, taux }; x.n += 1; x.reste = C.round3(x.reste + reste); devises.set(autre, x); }

      const avertis = [];
      let dueDate = echDite;
      if (Number.isNaN(echLue)) avertis.push(`« ${lire(r, 'dueDate')} » n'est pas une date`); else if (dueDate && dueDate < date) { avertis.push(`son échéance (${C.fmtDate(dueDate)}) est avant sa date`); dueDate = ''; }
      if (!dueDate) { dueDate = dois ? C.addDays(date, C.delaiJours(connu ? connu.paymentTermsDays : '', 30)) : C.echeancePour(date, connu, co); if (!paye) sansEcheance += 1; }
      if (dois) {
        // La retenue de sa fiche, au-dessus du seuil, comme pour un achat : elle se garde en payant.
        const rs = !paye && ttc * taux >= (Number(o.seuil) || 0) ? C.tauxRetenueFournisseur(connu, date) : 0;
        if (!autre && connu && connu.currency && C.normCurrency(connu.currency) !== base) avertis.push(`${connu.name} facture en ${monnaie(connu.currency)}, ton tableau ne dit aucune monnaie : le montant est lu en ${monnaie(base)}`);
        dire(paye ? 'payee' : taux ? 'nouveau' : 'taux', avertis.join(', '), { client: nom, cleClient: k, neuf: !connu, reste: enBase, devise: autre, garde: C.round3(enBase * rs / 100), muette: resteLu === null && payeLu === null && !dit, fournisseur: connu ? connu.id : '',
          achat: { number, date, dueDate, ttc, reste, subject: lire(r, 'subject'), currency: autre || co.currency, exchangeRate: taux, withholdingRate: rs, vatRate: rs ? C.tauxAchatPropose(co, null, connu) : 0 } });
        return;
      }
      dire(paye ? 'payee' : 'nouveau', avertis.length ? `${avertis.join(', ')} : SkanFact met le ${C.fmtDate(dueDate)}` : '', { client: nom, cleClient: k, neuf: !connu, reste: paye ? 0 : reste, muette: resteLu === null && payeLu === null && !dit,
        vente: { number, date, dueDate, clientId: connu ? connu.id : '', subject: lire(r, 'subject'), ht: soldes ? null : ((h) => (h > 0 && h <= ttc ? h : null))(montantDe(lire(r, 'ht'), us)), tva: null, timbre: null, ttc, avoir: false,
          paye, payeLe: paye && typeof jourPaye === 'string' ? jourPaye : '', reste: paye ? 0 : reste, payments: [], source: 'tableur' } });
    });

    const de = s => lignes.filter(l => l.statut === s), entre = de('nouveau'), somme = l => C.round3(l.reduce((a, x) => a + (x.reste || 0), 0));
    const general = totaux.filter(t => t.general && t.montant != null).pop() || null;
    const quandDue = l => (l.vente || l.achat).dueDate;
    return {
      sens: dois ? 'dois' : 'doit', devises: [...devises.values()], garde: C.round3(entre.reduce((s, l) => s + (l.garde || 0), 0)), attendent: de('taux').length,
      champs, titres, ligneTitres: rang >= 0 ? rows[rang].n : 0, largeur, avant: rows.slice(0, Math.max(0, rang)), ignorees: titres.filter((t, i) => t && !champs[i]), rangees: suite, lignes, soldes, sansDate, le,
      entre, total: somme(entre), echu: somme(entre.filter(l => quandDue(l) < T)), clients: new Set(entre.map(l => l.cleClient)).size, neufs: [...new Set(entre.filter(l => l.neuf).map(l => l.cleClient))].map(k => neufs.get(k)), neufDe: neufs,
      payees: de('payee'), deja: de('deja'), doublons: de('doublon'), faveur: de('faveur'), refus: de('refus'), sansEcheance, ditPaye: ['reste', 'paye', 'statut'].some(k => col(k) >= 0), muettes: entre.filter(l => l.muette).length,
      // Le total écrit dans le tableau, contre tout ce que ses lignes disent : ce qui entre, ce qui est déjà là, et ce qui est en faveur des clients.
      annonce: general && !devises.size && { montant: general.montant, lu: C.round3(somme(entre) + somme(de('deja')) - de('faveur').reduce((s, l) => s + l.montant, 0)) }
    };
  }

  // Écrire ce que le plan montre. `payees` : garder aussi celles qui sont soldées, pour l'historique. Rend de quoi tout défaire.
  function reprendre(data, p, payees, auj, company) {
    if (p.sens === 'dois') return reprendreDettes(data, p, auj, company);
    const crees = { clients: [], ventes: [] }, fiches = new Map();
    data.clients = data.clients || []; data.ventesAvant = data.ventesAvant || [];
    p.lignes.filter(l => l.statut === 'nouveau' || (payees && l.statut === 'payee')).forEach(l => {
      let clientId = l.vente.clientId;
      if (!clientId) {
        if (!fiches.has(l.cleClient)) { const c = C.clientVierge(p.neufDe.get(l.cleClient)); data.clients.push(c); crees.clients.push(c.id); fiches.set(l.cleClient, c.id); }
        clientId = fiches.get(l.cleClient);
      }
      const v = { id: C.uid(), ...l.vente, clientId, payments: [], importeLe: auj || C.today() };
      data.ventesAvant.push(v); crees.ventes.push(v.id);
    });
    return crees;
  }
  // Ce qu'on doit : chaque facture passe par le contrôle du moteur, comme celle qu'on note à la main.
  function reprendreDettes(data, p, auj, company) {
    const crees = { fournisseurs: [], achats: [], refus: [] }, fiches = new Map();
    data.suppliers = data.suppliers || [];
    p.entre.forEach(l => {
      let id = l.fournisseur;
      if (!id) {
        if (!fiches.has(l.cleClient)) { const s = C.fournisseurVierge({ ...p.neufDe.get(l.cleClient), ...(l.devise ? { currency: l.devise } : null) }); data.suppliers.push(s); crees.fournisseurs.push(s.id); fiches.set(l.cleClient, s.id); }
        id = fiches.get(l.cleClient);
      }
      const r = C.ajouterAchatAvant(data, company, id, l.achat, auj, 'tableur');
      if (r.refus) crees.refus.push(`ligne ${l.n} : ${r.refus}`); else crees.achats.push(r.achat.id);
    });
    return crees;
  }
  // « Annuler » : ce qui vient d'entrer s'en va, sauf une facture déjà encaissée ou réglée depuis, et la fiche dont on s'est servi.
  function defaire(data, crees) {
    if (crees.achats) {
      data.achatsAvant = (data.achatsAvant || []).filter(x => !crees.achats.includes(x.id) || (x.payments || []).length);
      data.suppliers = data.suppliers.filter(s => !crees.fournisseurs.includes(s.id) || C.achatsEtAvant(data).some(x => x.supplierId === s.id));
      return;
    }
    data.ventesAvant = (data.ventesAvant || []).filter(v => !crees.ventes.includes(v.id) || (v.payments || []).length);
    const tenu = id => (data.documents || []).some(d => d.clientId === id) || data.ventesAvant.some(v => v.clientId === id);
    data.clients = data.clients.filter(c => !crees.clients.includes(c.id) || tenu(c.id));
  }

  // ---------- les fenêtres ----------
  // `o` : les outils de l'écran (app-1.js).
  const APERCU = 8;
  const ETATS = { nouveau: ['b-paid', 'entre'], payee: ['', 'payée'], deja: ['', 'déjà là'], doublon: ['', 'en double'], faveur: ['b-due', 'en sa faveur'], taux: ['b-part', 'attend son taux'], total: ['', 'total'], groupe: ['', 'client'], refus: ['b-late', 'refusée'] };
  function ecrans(o) {
    const { h, $, $$, lbl, info, pl, lfIc, modal, save, toast, toastUndo, plainError, methodLabel, nombreFr, frMontant, closedBlock, bridge, dateInput, dateFieldHtml, bindDateFields, poserDateField } = o;
    const D = () => o.donnees(), cur = () => o.company().currency || 'TND', argent = n => C.money(n, cur());
    const refuser = (root, sel, texte, champ) => { const r = $(sel, root); r.textContent = texte; r.hidden = false; const x = champ && $(champ, root); if (x) { x.focus(); if (x.select) x.select(); } };
    // La case qu'on tape, à côté de la valeur que garde le champ de date.
    const tapee = nom => `[name="${nom}"] ~ .d-txt`;
    const delaiDe = c => { const n = c && c.paymentTermsDays !== '' && c.paymentTermsDays != null ? Number(c.paymentTermsDays) : C.delaiJours(o.company().paymentTermsDays, 30); return n > 0 ? `${pl(n, 'jour')} après sa date` : 'le jour même'; };

    const ditEcheances = (n, une, dois) => `${pl(n, une)} sans échéance : SkanFact met le délai du ${dois ? 'fournisseur, sinon 30 jours' : `client, sinon celui de tes réglages (${delaiDe(null)})`}. Elle se change sur chaque facture.`;
    const seuilRs = () => Number(bridge.seuilRetenue && bridge.seuilRetenue()) || 0;

    // Encaisser, en tout ou en partie, le jour où l'argent arrive. Le règlement se range dans la facture d'avant ; la Trésorerie et les écritures le lisent là.
    function encaisser(id, apres) {
      const v = (D().ventesAvant || []).find(x => x.id === id);
      if (!v) return;
      const cl = (D().clients || []).find(c => c.id === v.clientId) || {}, comptes = D().accounts || [], du = C.round3(Number(v.reste) || 0);
      // (1.390.498) Un client qui garde une retenue verse moins : la part de l'État se propose au taux de sa fiche, au-dessus du seuil, sauf si l'entreprise en est exonérée.
      const gardee = Number(v.ttc) >= seuilRs() && !C.exonerationRS(o.company(), C.today()) ? C.round3(Math.max(0, du - (Number(v.timbre) || 0)) * (Number(cl.withholdingRate) || 0) / 100) : 0;
      modal(`<h2>Encaisser ${h(v.number || 'une facture d\'avant SkanFact')}</h2>
        <p class="small muted" id="va-qui">${h(cl.name || '—')} · facture du ${C.fmtDate(v.date)} · reste à encaisser <b>${argent(Number(v.reste) || 0)}</b></p>
        <div class="grid-2">
          ${dateFieldHtml(lbl('Reçu le'), 'va-date', C.today())}
          <label class="field">${lbl('Montant reçu')}<input id="va-montant" class="num montant" inputmode="decimal" data-montant autocomplete="off" value="${h(frMontant(C.round3(du - gardee), cur()))}"></label>
          <label class="field">${lbl('Retenue à la source gardée', 'avant.retenue')}<input id="va-rs" class="num montant" inputmode="decimal" data-montant autocomplete="off" placeholder="aucune" value="${gardee ? h(frMontant(gardee, cur())) : ''}"></label>
          <label class="field">${lbl('Moyen')}<select id="va-mode">${C.PAYMENT_METHODS.filter(([k]) => k !== 'en_ligne').map(([k, l]) => `<option value="${k}">${h(l)}</option>`).join('')}</select></label>
          ${comptes.length > 1 ? `<label class="field">${lbl('Sur le compte')}<select id="va-compte"><option value="">Selon le moyen</option>${comptes.map(a => `<option value="${h(a.id)}">${h(a.name)}</option>`).join('')}</select></label>` : ''}
          <label class="field${comptes.length > 1 ? ' span-2' : ''}">${lbl('Référence')}<input id="va-ref" placeholder="N° du chèque, du virement…"></label>
        </div>
        <p class="small annonce-stable" id="va-suite" aria-live="polite"></p>
        <p class="small warn-text" id="va-refus" hidden></p>
        <p class="small muted">L'argent entre dans ta trésorerie et dans tes écritures, au compte du client. La facture, elle, date d'avant SkanFact : ton comptable la reprend dans le solde d'ouverture (À VÉRIFIER\u2060 avec lui).</p>
        <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn btn-primary" id="va-ok">Encaisser</button></div>`, (root, close) => {
        // Le compte suit le moyen : des espèces vont dans la caisse, le reste à la banque (la personne peut changer).
        const choixCompte = $('#va-compte', root);
        const suivreMoyen = () => { if (!choixCompte) return; const esp = $('#va-mode', root).value === 'especes';
          const c = comptes.find(a => (a.kind === 'caisse') === esp && a.isDefault) || comptes.find(a => (a.kind === 'caisse') === esp); choixCompte.value = c ? c.id : ''; };
        $('#va-mode', root).onchange = suivreMoyen; suivreMoyen();
        // Ce que la facture devient, dit avant d'enregistrer. Un petit reste est presque toujours la retenue qu'il a gardée (quinze pour cent au plus) : un appui la note.
        const lu = sel => C.round3(nombreFr($(sel, root).value) || 0);
        const suite = () => {
          const m = lu('#va-montant'), rs = lu('#va-rs'), apres = C.round3(du - m - rs), z = $('#va-suite', root);
          z.innerHTML = !(m > 0) || apres < -0.0005 ? '' : apres <= 0.0005 ? (rs > 0.0005 ? `Elle sera soldée. Ces ${argent(rs)}, c'est l'État qui te les doit : réclame son attestation à ton client.` : 'Elle sera soldée.')
            : `Il restera ${argent(apres)} à encaisser.${!rs && apres <= du * 0.15 + 0.0005 ? ' <button type="button" class="btn-lien" id="va-garde">C\'est la retenue qu\'il a gardée</button>' : ''}`;
          if ($('#va-garde', root)) $('#va-garde', root).onclick = () => { $('#va-rs', root).value = frMontant(apres, cur()); suite(); $('#va-rs', root).focus(); };
        };
        ['#va-montant', '#va-rs'].forEach(s => $(s, root).addEventListener('input', suite)); suite();
        // Le refus dit ce qui ne va pas MAINTENANT : il s'efface dès qu'une case change.
        ['input', 'change'].forEach(e => root.addEventListener(e, () => { $('#va-refus', root).hidden = true; }));
        $('#va-ok', root).onclick = () => {
          const date = $('[name="va-date"]', root).value;
          if (/^\d{4}-\d{2}-\d{2}$/.test(date) && closedBlock(date, 'Ce paiement')) return;
          const r = C.encaisserVenteAvant(D(), id, { date, amount: nombreFr($('#va-montant', root).value), rs: lu('#va-rs'), method: $('#va-mode', root).value,
            reference: $('#va-ref', root).value, accountId: ($('#va-compte', root) || {}).value || '' }, C.today());
          if (r.refus) return refuser(root, '#va-refus', r.refus, r.champ === 'rs' ? '#va-rs' : /date/.test(r.refus) ? tapee('va-date') : '#va-montant');
          save(true); close();
          toastUndo(`${argent(r.reglement.amount)} encaissés sur ${v.number || 'la facture d\'avant'}${r.reglement.rs ? `, ${argent(r.reglement.rs)} de retenue` : ''}`, () => { C.annulerEncaissementVenteAvant(D(), id, r.reglement.id); save(true); if (apres) apres(); });
          if (apres) apres();
        };
      });
    }

    // Une facture d'avant : la noter (`v` absent), ou relire et corriger celle qui existe, avec ses règlements. (constat 172) Son échéance se propose, date plus délai du
    // client : sans elle, une facture ne se relançait jamais, et la fenêtre promettait le contraire.
    function facture(c, apres, v) {
      const regles = (v && v.payments) || [], peut = !o.enLecture('documents'), retenu = C.round3(regles.reduce((s, p) => s + (Number(p.rs) || 0), 0));
      modal(`<h2>${v ? `${h(v.number || 'Facture')}, d'avant SkanFact` : 'Une facture d\'avant SkanFact'}</h2>
        <p class="small muted" id="fa-qui">${h(c.name)}${v ? '' : ' · une facture que tu lui as faite avant SkanFact et qu\'il n\'a pas encore (toute) payée'}</p>
        <div class="grid-2">
          <label class="field">${lbl('Son numéro')}<input id="fa-num" placeholder="Celui qu'elle portait, ex. F-2026-118" value="${h(v ? v.number || '' : '')}"></label>
          ${dateFieldHtml(lbl('Datée du'), 'fa-date', v ? v.date : '', { ro: !peut })}
          <label class="field">${lbl('Montant TTC')}<input id="fa-ttc" class="num montant" inputmode="decimal" data-montant autocomplete="off" placeholder="0,000" value="${v ? h(frMontant(C.round3(Number(v.ttc) || 0), cur())) : ''}"></label>
          <label class="field">${lbl('Reste à encaisser')}<input id="fa-reste" class="num montant" inputmode="decimal" data-montant autocomplete="off" placeholder="tout le montant" value="${v ? h(frMontant(C.round3(Number(v.reste) || 0), cur())) : ''}"></label>
          <div class="field">${lbl('Échéance')}${dateInput('fa-ech', v ? v.dueDate || '' : '', { ro: !peut, clearable: true })}<small class="small muted" id="fa-ech-dit"></small></div>
          <label class="field">${lbl('Objet')}<input id="fa-objet" placeholder="facultatif" value="${h(v ? v.subject || '' : '')}"></label>
        </div>
        ${regles.length ? `<div class="scroll-x"><table class="cf-mini" id="fa-regles"><thead><tr><th>Reçu le</th><th>Moyen</th><th class="r">Montant</th><th></th></tr></thead><tbody>${regles.map(p => `<tr><td class="nw">${C.fmtDate(p.date)}</td><td>${h(methodLabel(p.method))}${p.reference ? `<small>${h(p.reference)}</small>` : ''}</td><td class="r num nw">${argent(Number(p.amount) || 0)}${Number(p.rs) > 0.0005 ? `<small>+ ${argent(p.rs)} retenus</small>` : ''}</td>
          <td class="r">${peut ? `<button type="button" class="btn-lien" data-fa-retirer="${h(p.id)}">Retirer</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${retenu ? `<label class="check"><input type="checkbox" id="fa-attest"${v.withholdingCertificate ? ' checked' : ''}> <span>Son attestation de retenue est reçue (${argent(retenu)})</span></label>` : ''}
        <p class="small warn-text" id="fa-refus" hidden></p>
        <p class="small muted">${v ? 'Elle garde son numéro d\'origine : elle ne compte ni dans ta TVA ni dans ton journal des ventes.' : 'Elle ne compte ni dans ta TVA ni dans ton journal des ventes : elle a été déclarée avant SkanFact. Elle s\'encaisse et se relance comme les autres. Au compte du client, ton comptable la reprend dans le solde d\'ouverture (À VÉRIFIER\u2060 avec lui).'}</p>
        <div class="modal-actions">${v && peut ? '<button type="button" class="btn btn-danger" id="fa-supprimer">Supprimer</button>' : ''}<button class="btn" data-close>Fermer</button>${peut ? `<button class="btn btn-primary" id="fa-ok">${v ? 'Enregistrer' : 'Ajouter'}</button>` : ''}</div>`, (root, close) => {
        const ech = $('[name="fa-ech"]', root), jour = $('[name="fa-date"]', root), valable = x => /^\d{4}-\d{2}-\d{2}$/.test(x);
        // Posée par SkanFact, elle suit la date ; tapée ou vidée par la personne, elle ne bouge plus.
        let auto = !v || !v.dueDate;
        const poser = () => { if (auto && valable(jour.value) && !v) poserDateField(root, 'fa-ech', C.echeancePour(jour.value, c, o.company())); dire(); };
        const dire = () => { $('#fa-ech-dit', root).textContent = !ech.value ? (valable(jour.value) ? 'Sans échéance, elle ne sera jamais en retard ni relancée.' : '') : auto && !v ? `${delaiDe(c)}, ${c.paymentTermsDays !== '' && c.paymentTermsDays != null ? 'le délai de ce client' : 'le délai de tes réglages'}` : ''; };
        jour.addEventListener('change', poser); ech.addEventListener('change', () => { auto = false; dire(); }); poser();
        if (!peut) $$('input', root).forEach(x => { x.disabled = true; });
        ['input', 'change'].forEach(e => root.addEventListener(e, () => { $('#fa-refus', root).hidden = true; }));
        const champ = { number: '#fa-num', date: tapee('fa-date'), dueDate: tapee('fa-ech'), ttc: '#fa-ttc', reste: '#fa-reste' };
        const refait = v2 => { save(true); close(); if (apres) apres(v2); };
        if ($('#fa-ok', root)) $('#fa-ok', root).onclick = () => {
          const reste = $('#fa-reste', root).value.trim();
          const f = { number: $('#fa-num', root).value, date: jour.value, dueDate: ech.value, ttc: nombreFr($('#fa-ttc', root).value), reste: reste === '' ? null : nombreFr(reste), subject: $('#fa-objet', root).value };
          const r = v ? C.modifierVenteAvant(D(), v.id, f, C.today()) : C.ajouterVenteAvant(D(), c.id, f, C.today());
          if (r.refus) return refuser(root, '#fa-refus', r.refus, champ[r.champ]);
          if ($('#fa-attest', root)) r.vente.withholdingCertificate = $('#fa-attest', root).checked;
          refait(r.vente);
          const du = r.vente.reste > 0.0005 ? `${argent(r.vente.reste)} à encaisser` : 'déjà payée';
          toastUndo(`${r.vente.number} ${v ? 'corrigée' : 'ajoutée'} : ${du}`, () => {
            if (v) Object.assign(v, r.avant); else D().ventesAvant = (D().ventesAvant || []).filter(x => x.id !== r.vente.id || (x.payments || []).length);
            save(true); if (apres) apres();
          });
        };
        if ($('#fa-supprimer', root)) $('#fa-supprimer', root).onclick = () => {
          const r = C.retirerVenteAvant(D(), v.id);
          if (r.refus) return refuser(root, '#fa-refus', r.refus);
          refait();
          toastUndo(`${v.number || 'La facture d\'avant'} est supprimée`, () => { D().ventesAvant = (D().ventesAvant || []).concat([r.vente]); save(true); if (apres) apres(); });
        };
        // Un règlement noté par erreur : la facture redevient due, et la Trésorerie perd l'entrée.
        $$('[data-fa-retirer]', root).forEach(b => { b.onclick = () => {
          const p = regles.find(x => x.id === b.dataset.faRetirer);
          if (!p || closedBlock(p.date, 'Ce paiement')) return;
          const avant = JSON.parse(JSON.stringify(v));
          C.annulerEncaissementVenteAvant(D(), v.id, p.id); refait();
          toastUndo(`${argent(C.round3((Number(p.amount) || 0) + (Number(p.rs) || 0)))} retirés : ${v.number || 'la facture'} doit encore ${argent(v.reste)}`, () => { Object.assign(v, avant); save(true); if (apres) apres(); });
        }; });
      });
    }

    // (1.390.498) Une facture qu'on devait à un fournisseur avant SkanFact : la noter (`p` absent), ou la relire, la corriger, la régler. Elle se règle par la fenêtre d'un achat ; sa monnaie et sa
    // retenue se proposent comme sur un achat, et un règlement noté les fige. Ce qu'on versera et ce qu'on gardera pour l'État se lit avant d'enregistrer, par le calcul du moteur.
    function dette(s, apres, p) {
      const peut = !o.enLecture('purchases'), co = o.company(), notre = C.normCurrency(cur()), regles = (p && p.payments) || [], fige = regles.length > 0, valable = x => /^\d{4}-\d{2}-\d{2}$/.test(x);
      const e = p ? C.etatAchatAvant(p, co, D()) : null, parts = p ? C.retenueDesReglements(p, co, D()).parts : {}, avoirs = p ? (D().purchases || []).filter(x => x.achatLie === p.id) : [], sienne = C.normCurrency((p ? p.currency : s.currency) || cur()), monnaies = C.CURRENCIES.includes(sienne) ? C.CURRENCIES : C.CURRENCIES.concat([sienne]);
      const tauxDeLui = p ? Number(p.withholdingRate) || 0 : C.tauxRetenueFournisseur(s, C.today()), tva = p && p.withholdingRate ? Number(((p.lines || [])[0] || {}).vatRate) || 0 : C.tauxAchatPropose(co, null, s);
      const num = n => h(frMontant(C.round3(Number(n) || 0), sienne)), ici = x => C.money(x, p ? p.currency : cur()), delai = C.delaiJours(s.paymentTermsDays, 30);
      const montant = (id, valeur, invite) => `<span class="in-u"><input id="${id}" class="num montant" inputmode="decimal" data-montant autocomplete="off" placeholder="${invite}" value="${valeur}"><small data-fd-u>${h(sienne === notre ? cur() : sienne)}</small></span>`;
      modal(`<h2>${p ? `${h(p.number || 'Facture')}, d'avant SkanFact` : 'Une facture d\'avant SkanFact'}</h2>
        <p class="small muted" id="fd-qui">${h(s.name)}${p ? '' : ' · une facture qu\'il t\'a faite avant SkanFact et que tu n\'as pas encore (toute) payée'}</p>
        <div class="grid-2">
          <label class="field">${lbl('Son numéro')}<input id="fd-num" placeholder="Celui qu'elle porte, ex. A-2231" value="${h(p ? p.number || '' : '')}"></label>
          ${dateFieldHtml(lbl('Datée du'), 'fd-date', p ? p.date : '', { ro: !peut })}
          <label class="field">${lbl('Montant TTC')}${montant('fd-ttc', p ? num(p.ttc) : '', '0,000')}</label>
          <label class="field">${lbl('Reste à payer', 'avant.resteDu')}${montant('fd-reste', p ? num(e.reste) : '', 'tout le montant')}</label>
          <div class="field">${lbl('Échéance')}${dateInput('fd-ech', p ? p.dueDate || '' : '', { ro: !peut, clearable: true })}<small class="small muted" id="fd-ech-dit"></small></div>
          <label class="field">${lbl('Objet')}<input id="fd-objet" placeholder="facultatif" value="${h(p ? p.subject || '' : '')}"></label>
        </div>
        <details class="plus-details" id="fd-plus"${sienne !== notre || tauxDeLui ? ' open' : ''}><summary>Monnaie et retenue à la source</summary><div class="grid-2">
          <label class="field">${lbl('Monnaie')}<select id="fd-devise"${fige ? ' disabled' : ''}>${monnaies.map(c => `<option value="${h(c)}"${c === sienne ? ' selected' : ''}>${h(C.libelleDevise(c))}</option>`).join('')}</select></label>
          <label class="field" id="fd-taux-l"><span data-fd-taux-n></span><span class="in-u"><input id="fd-taux" class="num" inputmode="decimal" autocomplete="off" placeholder="ex. 3,100" value="${p && sienne !== notre ? h(o.tauxLu(p.exchangeRate)) : ''}"><small>${h(cur())}</small></span><small class="small muted" id="fd-dernier"></small></label>
          <label class="field">${lbl('Retenue à la source', 'sup.withholding')}${o.withholdingSelect('fd-rs', tauxDeLui, {}, `id="fd-rs"${fige ? ' disabled' : ''}`)}</label>
          <label class="field" data-fd-rs>${lbl('TVA de la facture', 'avant.tvaRetenue')}<select id="fd-tva">${[...new Set(C.VAT_RATES.concat([tva]))].sort((x, y) => y - x).map(x => `<option value="${x}"${x === tva ? ' selected' : ''}>${x ? `${o.pct(x)} %` : 'Sans TVA'}</option>`).join('')}</select></label>
          <label class="field" data-fd-rs>${lbl('Dont timbre fiscal')}<span class="in-u"><input id="fd-timbre" class="num montant" inputmode="decimal" data-montant autocomplete="off" placeholder="aucun" value="${p && Number(p.fees) ? num(p.fees) : ''}"${fige ? ' disabled' : ''}><small>${h(cur())}</small></span></label>
        </div></details>
        <p class="small annonce-stable" id="fd-dit" aria-live="polite"></p>
        ${regles.length ? `<div class="scroll-x"><table class="cf-mini" id="fd-regles"><thead><tr><th>Payé le</th><th>Moyen</th><th class="r">Versé</th><th></th></tr></thead><tbody>${regles.map(x => `<tr><td class="nw">${C.fmtDate((x.effet && x.effet.recuLe) || x.date)}${x.effet ? `<small>échéance le ${C.fmtDate(x.date)}</small>` : ''}</td><td>${h(o.modeReglement(x))}${x.reference ? `<small>${h(x.reference)}</small>` : ''}</td><td class="r num nw">${ici(Number(x.amount) || 0)}${parts[x.id] > 0.0005 ? `<small>+ ${ici(parts[x.id])} gardés</small>` : ''}</td>
          <td class="r nw">${peut ? `<button type="button" class="btn-lien" data-fd-changer="${h(x.id)}">Modifier</button> <button type="button" class="btn-lien" data-fd-retirer="${h(x.id)}">Retirer</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${avoirs.length ? `<p class="small muted" id="fd-avoirs">${avoirs.map(x => `<a href="#/achat/${h(x.id)}" data-close>Avoir ${h(x.number || '')}</a> du ${C.fmtDate(x.date)}, ${ici(C.purchaseTotals(x, co).totalTTC)}`).join(' ; ')} : ${avoirs.length > 1 ? 'ils en sont déduits' : 'il en est déduit'}.</p>` : ''}
        ${e && e.retenu > 0.0005 ? `<label class="check"><input type="checkbox" id="fd-attest"${p.withholdingCertificate ? ' checked' : ''}${peut ? '' : ' disabled'}> <span>Son attestation de retenue lui est remise (${ici(e.retenu)})</span></label>` : ''}
        <p class="small warn-text" id="fd-refus" role="alert" hidden></p>
        <p class="small muted">${p ? 'Elle garde son numéro : elle ne compte ni dans la TVA que tu récupères ni dans tes charges.' : 'Elle ne compte ni dans la TVA que tu récupères ni dans tes charges : elle y est déjà, dans tes comptes d\'avant. Elle se paie comme un achat. Au compte du fournisseur, ton comptable la reprend dans le solde d\'ouverture (À VÉRIFIER\u2060 avec lui).'}</p>
        <div class="modal-actions">${p && peut ? '<button type="button" class="btn btn-danger" id="fd-supprimer">Supprimer</button>' : ''}<button class="btn" data-close>Fermer</button>${peut && e && e.net > 0.0005 ? '<button type="button" class="btn" id="fd-regler">Régler…</button>' : ''}${peut ? `<button class="btn btn-primary" id="fd-ok">${p ? 'Enregistrer' : 'Ajouter'}</button>` : ''}</div>`, (root, close) => {
        const jour = $('[name="fd-date"]', root), ech = $('[name="fd-ech"]', root), dev = $('#fd-devise', root), rs = $('#fd-rs', root), tx = $('#fd-taux', root), T = C.today();
        let echAuto = !p, rsAuto = !p;
        const lire = () => { const v = id => $(id, root).value, reste = v('#fd-reste').trim(), ailleurs = dev.value !== notre;
          return { number: v('#fd-num'), date: jour.value, dueDate: ech.value, ttc: nombreFr(v('#fd-ttc')), reste: reste === '' ? null : nombreFr(reste), subject: v('#fd-objet'), currency: dev.value, exchangeRate: ailleurs ? nombreFr(v('#fd-taux')) : 1,
            withholdingRate: Number(rs.value) || 0, vatRate: Number(v('#fd-tva')) || 0, fees: ailleurs ? 0 : nombreFr(v('#fd-timbre')) || 0 }; };
        // Ce que deviendrait la facture : le moteur la pose sur une copie, et dit ce qu'on versera et ce qu'on gardera.
        const essai = f => { const d = { suppliers: D().suppliers, purchases: avoirs, achatsAvant: p ? [JSON.parse(JSON.stringify(p))] : [] }, r = p ? C.modifierAchatAvant(d, co, p.id, f, T) : C.ajouterAchatAvant(d, co, s.id, f, T); return r.refus ? null : C.etatAchatAvant(r.achat, co, d); };
        const maj = () => {
          const ailleurs = dev.value !== notre, f = lire();
          $$('[data-fd-u]', root).forEach(x => { x.textContent = dev.value === notre ? cur() : dev.value; });
          $('#fd-taux-l', root).hidden = !ailleurs; $('[data-fd-taux-n]', root).innerHTML = lbl(`1 ${h(dev.value)} vaut`, 'avant.taux');
          // La retenue de sa fiche, au-dessus du seuil : comme sur un achat. Choisie par la personne, elle ne bouge plus.
          if (rsAuto) { const enBase = f.ttc * (ailleurs ? f.exchangeRate || 0 : 1); rs.value = String(enBase >= seuilRs() || !(f.ttc > 0) ? tauxDeLui : 0); f.withholdingRate = Number(rs.value) || 0; }
          $$('[data-fd-rs]', root).forEach(x => { x.hidden = !f.withholdingRate || ailleurs; });
          const der = ailleurs && !fige && !(f.exchangeRate > 0) ? C.achatsEtAvant(D()).filter(x => x !== p && Number(x.exchangeRate) > 0 && C.normCurrency(x.currency) === dev.value).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0] : null;
          $('#fd-dernier', root).innerHTML = der ? `<button type="button" class="btn-lien" id="fd-reprendre">Reprendre ${h(o.tauxLu(der.exchangeRate))}</button>, celui de ${h(der.number || 'ton dernier achat')} du ${C.fmtDate(der.date)}` : '';
          if (der) $('#fd-reprendre', root).onclick = () => { tx.value = o.tauxLu(der.exchangeRate); maj(); };
          $('#fd-ech-dit', root).textContent = !ech.value ? (valable(jour.value) ? 'Sans échéance, elle ne sera jamais en retard.' : '') : echAuto ? `${delai ? `${pl(delai, 'jour')} après sa date` : 'le jour même'}, ${s.paymentTermsDays !== '' && s.paymentTermsDays != null ? 'le délai de ce fournisseur' : 'sans délai sur sa fiche'}` : '';
          const x = f.ttc > 0 && valable(f.date) ? essai({ ...f, number: f.number.trim() || '—' }) : null, mo = n => C.money(n, dev.value), soit = n => (ailleurs ? `, soit ${argent(C.round3(n * f.exchangeRate))}` : '');
          $('#fd-dit', root).innerHTML = !x || !(x.net > 0.0005) ? '' : x.aRetenir > 0.0005 ? `En la payant, tu lui verseras <b>${mo(x.net)}</b>${soit(x.net)}, et tu garderas <b>${mo(x.aRetenir)}</b> de retenue à la source : tu les reverses à l'État avec la déclaration du mois où tu paies.`
            : ailleurs ? `Il en reste <b>${mo(x.net)}</b> à payer${soit(x.net)}.` : '';
        };
        // Posée par SkanFact, l'échéance suit la date ; tapée ou vidée par la personne, elle ne bouge plus.
        jour.addEventListener('change', () => { if (echAuto && valable(jour.value)) poserDateField(root, 'fd-ech', C.addDays(jour.value, delai)); });
        ech.addEventListener('change', () => { echAuto = false; }); rs.addEventListener('change', () => { rsAuto = false; });
        ['input', 'change'].forEach(y => root.addEventListener(y, () => { $('#fd-refus', root).hidden = true; maj(); }));
        maj();
        if (!peut) $$('input, select', root).forEach(x => { x.disabled = true; });
        const champ = { number: '#fd-num', date: tapee('fd-date'), dueDate: tapee('fd-ech'), ttc: '#fd-ttc', reste: '#fd-reste', currency: '#fd-devise', exchangeRate: '#fd-taux', withholdingRate: '#fd-rs', vatRate: '#fd-tva', fees: '#fd-timbre' };
        const refait = () => { save(true); close(); if (apres) apres(); }, remettre = () => { const avant = JSON.parse(JSON.stringify(p)); return () => { Object.keys(p).forEach(k => { delete p[k]; }); Object.assign(p, avant); save(true); if (apres) apres(); }; };
        if ($('#fd-ok', root)) $('#fd-ok', root).onclick = () => {
          const defaireP = p ? remettre() : null, r = p ? C.modifierAchatAvant(D(), co, p.id, lire(), T) : C.ajouterAchatAvant(D(), co, s.id, lire(), T);
          if (r.refus) { if (r.champ && $(champ[r.champ], root).closest('#fd-plus')) $('#fd-plus', root).open = true; return refuser(root, '#fd-refus', r.refus, champ[r.champ]); }
          if ($('#fd-attest', root)) { const oui = $('#fd-attest', root).checked; if (oui && !r.achat.withholdingCertificate) r.achat.withholdingCertificateAmount = e.retenu; r.achat.withholdingCertificate = oui; }
          refait();
          const du = C.etatAchatAvant(r.achat, co, D()).net;
          toastUndo(`${r.achat.number} ${p ? 'corrigée' : 'ajoutée'} : ${du > 0.0005 ? `${C.money(du, r.achat.currency)} à payer` : 'déjà payée'}`, defaireP || (() => { D().achatsAvant = (D().achatsAvant || []).filter(x => x.id !== r.achat.id || (x.payments || []).length); save(true); if (apres) apres(); }));
        };
        if ($('#fd-supprimer', root)) $('#fd-supprimer', root).onclick = () => {
          const r = C.retirerAchatAvant(D(), p.id);
          if (r.refus) return refuser(root, '#fd-refus', r.refus);
          refait();
          toastUndo(`${p.number || 'La facture d\'avant'} est supprimée`, () => { D().achatsAvant = (D().achatsAvant || []).concat([r.achat]); save(true); if (apres) apres(); });
        };
        if ($('#fd-regler', root)) $('#fd-regler', root).onclick = () => { close(); o.supplierPaymentForm(p, apres); };
        $$('[data-fd-changer]', root).forEach(b => { b.onclick = () => { const x = regles.find(y => y.id === b.dataset.fdChanger); close(); o.supplierPaymentForm(p, apres, x); }; });
        // Un règlement noté par erreur : la facture redevient due, la Trésorerie, les écritures et la retenue du mois le perdent.
        $$('[data-fd-retirer]', root).forEach(b => { b.onclick = () => {
          const x = regles.find(y => y.id === b.dataset.fdRetirer);
          if (!x || closedBlock(x.date, 'Ce règlement')) return;
          const defaireR = remettre(); p.payments = p.payments.filter(y => y.id !== x.id); refait();
          toastUndo(`${ici(Number(x.amount) || 0)} retirés : tu dois encore ${ici(C.etatAchatAvant(p, co, D()).net)} sur ${p.number || 'cette facture'}`, defaireR);
        }; });
      });
    }

    // Toutes celles qui restent à encaisser : la fenêtre qu'ouvrent l'accueil et la page Factures. La liste et le montant viennent de la même fonction (`C.ventesAvantOuvertes`).
    function aEncaisser(apres) {
      const peut = !o.enLecture('documents');
      const corps = () => {
        const l = C.ventesAvantOuvertes(D(), C.today());
        if (!l.liste.length) return '<p id="va-rien">Plus rien à encaisser sur tes factures d\'avant SkanFact.</p>';
        return `<p class="small muted" id="va-t">${pl(l.liste.length, 'facture')} d'avant SkanFact · ${argent(l.total)} à encaisser${l.enRetard > 0.0005 ? `, dont ${argent(l.enRetard)} en retard` : ''}</p>
          <div class="scroll-x"><table class="cf-mini va-t" id="va-liste"><thead><tr><th>Client</th><th>Facture</th><th>Échéance</th><th class="r">Reste</th><th></th></tr></thead><tbody>
          ${l.liste.map(x => `<tr class="clic" data-va="${h(x.v.id)}"><td class="va-1"><a href="#/client/${h(x.v.clientId)}" data-va-client>${h(x.client || '—')}</a></td><td class="va-2"><b>${h(x.v.number || '—')}</b><small>du ${C.fmtDate(x.v.date)}</small></td><td class="nw va-3">${x.v.dueDate ? C.fmtDate(x.v.dueDate) : '—'}${x.retard ? `<small>${pl(x.retard, 'jour')} de retard</small>` : x.v.dueDate ? '' : '<small>ne se relance pas</small>'}</td><td class="r num nw va-r">${argent(x.reste)}</td>
            <td class="r va-g">${peut ? `<button type="button" class="btn btn-sm" data-va-encaisser="${h(x.v.id)}">Encaisser</button>` : ''}</td></tr>`).join('')}
          </tbody></table></div>`;
      };
      modal(`<h2>Factures d'avant SkanFact à encaisser</h2><div id="va-corps">${corps()}</div>
        <div class="modal-actions">${peut ? `<button type="button" class="btn" id="va-importer">${lfIc('importer', 15)} En reprendre d'autres…</button>` : ''}<button class="btn" data-close>Fermer</button></div>`, (root, close) => {
        const lier = () => {
          const refaire = () => { if (root.isConnected) { $('#va-corps', root).innerHTML = corps(); lier(); } if (apres) apres(); };
          $$('[data-va-encaisser]', root).forEach(b => { b.onclick = () => encaisser(b.dataset.vaEncaisser, refaire); });
          $$('[data-va-client]', root).forEach(a => { a.onclick = () => close(); });
          $$('tr[data-va]', root).forEach(tr => { tr.onclick = e => { if (e.target.closest('button, a')) return; const v = (D().ventesAvant || []).find(x => x.id === tr.dataset.va), c = v && (D().clients || []).find(x => x.id === v.clientId); if (c) facture(c, refaire, v); }; });
        };
        lier();
        if ($('#va-importer', root)) $('#va-importer', root).onclick = () => { close(); importer(apres); };
      }, null, { classe: 'hs-large' });
    }

    // Reprendre la liste d'un ancien logiciel. Le plan se MONTRE avant d'écrire : ce qui entre et son total, ce qui reste de côté et pourquoi ; « Annuler » défait tout.
    // `texte` : une liste déjà collée ou ouverte dans une autre fenêtre d'import. `sens` : 'dois' pour ce qu'on devait à ses fournisseurs (1.390.498).
    async function importer(apres, texte, sens) {
      const dois = sens === 'dois', partie = dois ? 'purchases' : 'documents', tiers = dois ? 'fournisseur' : 'client', titre = dois ? 'Reprendre ce que je dois' : 'Reprendre mes impayés', geste = dois ? 'Reprendre ce que tu dois' : 'Reprendre tes impayés';
      if (o.enLecture(partie)) { toast(o.refusLecture(partie, 'repris'), true); return; }
      if (o.licenceBlock(geste, dois ? 'achats' : 'ventes')) return;
      if (await o.demoBlock(geste)) return;
      const doigt = matchMedia('(pointer: coarse)').matches, creer = !o.enLecture(dois ? 'suppliers' : 'clients'), taux = {}, a = dois ? 'payer' : 'encaisser';
      let choix = {}, p = null, minuteur = null, payees = false, touche = false;
      const cites = (l, n) => `${l.slice(0, n).map(x => `« ${h(x.length > 48 ? x.slice(0, 48) + '…' : x)} »`).join(', ')}${l.length > n ? '…' : ''}`;
      modal(`<div class="import-tableau${dois ? ' ri-dois' : ''}" id="ri"><h2>${titre} ${info(dois ? 'imp.dettes' : 'imp.impayes')}</h2>
        <p class="small muted">${dois ? 'Ce que tu devais déjà à tes fournisseurs' : 'Ce que tes clients te devaient déjà'} quand tu as commencé SkanFact : une ligne par facture, ou une ligne par ${tiers} si tu n'as que son solde. ${doigt ? 'Ouvre ton fichier Excel ou CSV, ou colle ton tableau dans la case' : `Copie ton tableau (${o.clavierLocal('<kbd>⌘</kbd> <kbd>C</kbd>')}) et colle-le dans la case (${o.clavierLocal('<kbd>⌘</kbd> <kbd>V</kbd>')}), ou ouvre ton fichier Excel ou CSV`}, <b>avec la ligne des titres</b>. Rien n'est enregistré avant ton accord.</p>
        <form id="ri-form" onsubmit="return false"><label class="field">${lbl('Tes lignes', 'imp.lignes')}<textarea id="ri-texte" rows="6" spellcheck="false" placeholder="${h(dois ? 'N° facture\tFournisseur\tDate\tÉchéance\tMontant TTC\tReste à payer\nA-2231\tBois du Sahel\t16/10/2026\t15/12/2026\t1 190,000\t1 190,000' : 'N° facture\tClient\tDate\tÉchéance\tMontant TTC\tReste à payer\nF-118\tHôtel Dar El Marsa\t16/10/2026\t15/11/2026\t1 200,500\t700,500')}"></textarea></label></form>
        <div class="inline imp-source"><button type="button" class="btn btn-sm" id="ri-fichier">Ouvrir un fichier Excel ou CSV…</button>${dois ? '' : `<button type="button" class="btn btn-sm" id="ri-ia">${lfIc('etoile', 14, 2)}Une photo, un PDF ? L'IA le lit</button>`}<span class="small muted" id="ri-lu"></span></div>${o.lienModele('ri-modele')}
        <div id="ri-apercu" aria-live="polite"></div>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ri-ok" disabled>Reprendre</button></div></div>`,
      (layer, close) => {
        const zone = $('#ri-apercu', layer), ok = $('#ri-ok', layer), champ = $('#ri-texte', layer);
        const dessiner = () => {
          const actif = document.activeElement, retour = actif && zone.contains(actif) ? (actif.dataset.col != null ? `[data-col="${actif.dataset.col}"]` : actif.dataset.taux ? `[data-taux="${actif.dataset.taux}"]` : actif.id ? '#' + actif.id : actif.closest('#ri-le') ? tapee('ri-le') : null) : null;
          if (!champ.value.trim()) { p = null; zone.innerHTML = ''; ok.disabled = true; ok.textContent = 'Reprendre'; return; }
          p = plan(champ.value, D(), o.company(), { ...choix, creer, sens, taux, seuil: seuilRs() });
          const n = p.entre.length, nP = p.payees.length, une = p.soldes ? 'solde' : 'facture', etat = new Map(p.lignes.map(l => [l.n, l]));
          const ecart = p.annonce ? C.round3(p.annonce.montant - p.annonce.lu) : 0;
          const bilan = !n && !nP ? (p.deja.length ? `Rien à reprendre : ${p.deja.length > 1 ? `ces ${p.deja.length} ${une}s sont` : `ce${p.soldes ? '' : 'tte'} ${une} est`} déjà dans SkanFact.` : p.attendent ? `${pl(p.attendent, `${une} attend`, `${une}s attendent`)} le taux de ${p.devises.length > 1 ? 'leur monnaie' : 'sa monnaie'} : écris-le ci-dessous.` : `Aucune ligne à reprendre : choisis ci-dessous la colonne du ${tiers} et celle du montant.`)
            : `<b>${n ? `${pl(n, une)} à ${a} · ${argent(p.total)}` : `Rien à ${a}`}</b>${n && p.echu > 0.0005 ? `, dont ${argent(p.echu)} déjà en retard` : ''}${n ? ` · ${p.neufs.length === p.clients ? pl(p.clients, `nouveau ${tiers}`, `nouveaux ${tiers}s`) : `${pl(p.clients, tiers)}${p.neufs.length ? `, dont ${p.neufs.length > 1 ? `${p.neufs.length} nouveaux` : 'un nouveau'}` : ''}`}` : ''}${!p.annonce ? '' : Math.abs(ecart) <= 0.0005 ? '. C\'est le total écrit dans ton tableau.' : `. <span class="warn-text">Ton tableau annonce ${argent(p.annonce.montant)}, soit ${argent(Math.abs(ecart))} ${ecart > 0 ? 'de plus' : 'de moins'} : regarde les lignes laissées de côté.</span>`}`;
          const notes = [];
          if (p.avant.length) notes.push(`${p.avant.length > 1 ? `Les ${p.avant.length} lignes au-dessus des titres restent` : 'La ligne au-dessus des titres reste'} de côté.`);
          if (p.ignorees.length) notes.push(`<span id="ri-ignorees">${p.ignorees.length > 1 ? 'Colonnes laissées' : 'Colonne laissée'} de côté : ${cites(p.ignorees, 6)}.</span>`);
          if (n && !p.ditPaye && !p.soldes) notes.push('<span id="ri-tout-du">Ton fichier ne dit pas ce qui est déjà payé : chaque facture entre comme impayée, pour tout son montant.</span>');
          if (n && p.ditPaye && p.muettes) notes.push(`<span id="ri-muettes">${p.muettes > 1 ? `${p.muettes} ${une}s dont` : `1 ${une} dont`} ton fichier ne dit pas ce qui est payé : ${p.muettes > 1 ? 'elles entrent' : p.soldes ? 'il entre' : 'elle entre'} pour tout ${p.muettes > 1 ? 'leur' : 'son'} montant.</span>`);
          if (p.sansEcheance) notes.push(`<span id="ri-echeances">${ditEcheances(p.sansEcheance, une, dois)}</span>`);
          if (dois && nP) notes.push(`${nP > 1 ? `${nP} factures déjà payées restent` : '1 facture déjà payée reste'} de côté.`);
          if (p.garde > 0.0005) notes.push(`<span id="ri-garde">En les payant, tu garderas ${argent(p.garde)} de retenue à la source pour l'État, au taux de la fiche de chacun : tu leur verseras ${argent(C.round3(p.total - p.garde))}.</span>`);
          if (p.neufs.length) notes.push(`${dois ? 'Fournisseur' : 'Client'}${p.neufs.length > 1 ? 's créés' : ' créé'} : ${cites(p.neufs.map(x => x.name), 4)}.`);
          if (p.deja.length && (n || nP)) notes.push(`${p.deja.length > 1 ? `${p.deja.length} ${une}s sont` : `1 ${une} est`} déjà dans SkanFact.`);
          p.deja.concat(p.entre).filter(l => l.motif).slice(0, 6).forEach(l => notes.push(`Ligne ${l.n} (${h(l.texte)}) : ${h(l.motif)}.`));
          if (p.doublons.length) notes.push(`${pl(p.doublons.length, 'ligne')} en double : ${p.doublons.slice(0, 3).map(l => `ligne ${l.n}, ${h(l.motif)}`).join(' ; ')}${p.doublons.length > 3 ? '…' : ''}.`);
          const cols = Array.from({ length: p.largeur }, (_, i) => i);
          zone.innerHTML = `<p class="imp-bilan" id="ri-bilan">${bilan}</p>
            <div class="la-choix">${(n || nP) && p.sansDate ? `<div id="ri-le">${dateFieldHtml(lbl(p.soldes ? 'Ces soldes sont ceux du' : 'Ton fichier ne donne pas la date des factures. Elles prennent celle-ci'), 'ri-le', p.le)}</div>` : ''}${p.devises.map(x => `<label class="field ri-taux">${lbl(`1 ${h(x.devise)} vaut`, 'avant.taux')}<span class="in-u"><input class="num" inputmode="decimal" autocomplete="off" data-taux="${h(x.devise)}" placeholder="ex. 3,100" value="${x.taux ? h(o.tauxLu(x.taux)) : ''}"><small>${h(cur())}</small></span><small class="small muted">${pl(x.n, 'facture')} · ${h(C.money(x.reste, x.devise))}${x.taux ? `, soit ${argent(C.round3(x.reste * x.taux))}` : ''}</small></label>`).join('')}</div>
            ${nP && !dois ? `<label class="check" id="ri-payees-z"><input type="checkbox" id="ri-payees"${payees ? ' checked' : ''}> <span>${nP > 1 ? `${nP} factures sont déjà payées : les garder aussi` : '1 facture est déjà payée : la garder aussi'}, pour l'histoire de tes clients</span></label>` : ''}
            ${p.faveur.length ? `<div class="info-box" id="ri-faveur"><b>${pl(p.faveur.length, 'ligne')} en ${dois ? 'ta faveur' : `faveur de ${p.faveur.length > 1 ? 'tes clients' : 'ton client'}`}, laissée${p.faveur.length > 1 ? 's' : ''} de côté</b> : ${p.faveur.slice(0, 3).map(l => `${h(l.client)}, ${argent(l.montant)}`).join(' ; ')}${p.faveur.length > 3 ? '…' : ''}. Un avoir ou un ${dois ? 'trop-payé' : 'trop-perçu'} se déduit de la facture qu'il corrige : baisse ce qu'il en reste à payer.</div>` : ''}
            ${p.refus.length ? `<div class="warn-box imp-refus" id="ri-refus"><b>${pl(p.refus.length, 'ligne refusée', 'lignes refusées')} : ${p.refus.length > 1 ? 'elles n\'entrent' : 'elle n\'entre'} pas.</b><ul>${p.refus.map(l => `<li>Ligne ${l.n}${l.texte ? ` (${h(l.texte)})` : ''} : ${h(l.motif)}.</li>`).join('')}</ul>
              <span class="small">Corrige ${p.refus.length > 1 ? 'ces lignes' : 'cette ligne'} dans ton tableur et recommence : ce qui est déjà repris sera reconnu, jamais doublé.</span></div>` : ''}
            <p class="small muted">Au-dessus de chaque colonne, ce qu'elle contient : change-le si SkanFact s'est trompé. Une colonne sur « Ignorer » n'entre pas.</p>
            <div class="scroll-x imp-cadre"><table class="mini imp-table" data-sans-cartes>
              <thead><tr><th class="imp-st-h">Ligne</th>${cols.map(i => `<th><select data-col="${i}" aria-label="Colonne ${i + 1}${p.titres[i] ? ` « ${h(p.titres[i])} »` : ''} : ce qu'elle contient"><option value="">— Ignorer —</option>${champsDe(sens).map(c => `<option value="${c.k}"${p.champs[i] === c.k ? ' selected' : ''}>${h(c.label)}</option>`).join('')}</select>${p.titres[i] ? `<div class="small muted imp-titre">« ${h(p.titres[i])} »</div>` : ''}</th>`).join('')}</tr></thead>
              <tbody>${p.rangees.slice(0, APERCU).map(r => { const l = etat.get(r.n) || {}, [cls, mot] = ETATS[l.statut] || ['', ''], dit = !dois ? mot : l.statut === 'groupe' ? tiers : l.statut === 'faveur' ? 'en ta faveur' : mot; return `<tr class="${l.statut === 'refus' ? 'row-warn' : ''}"><td class="nw"><span class="small muted">${r.n}</span>${dit ? ` <span class="badge ${cls}">${dit}</span>` : ''}</td>${cols.map(i => `<td class="${p.champs[i] ? '' : 'imp-ignore'}" title="${h(r.c[i])}">${h(r.c[i])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
            ${p.rangees.length > APERCU ? `<p class="small muted">… et ${pl(p.rangees.length - APERCU, 'autre ligne', 'autres lignes')}, lues de la même façon.</p>` : ''}
            <label class="check"><input type="checkbox" id="ri-entete"${p.ligneTitres ? ' checked' : ''}> La première ligne donne les titres des colonnes ${info('imp.entete')}</label>
            ${notes.length ? `<ul class="small muted imp-notes" id="ri-notes">${notes.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}`;
          const k = n + (payees && !dois ? nP : 0);
          ok.disabled = !k; ok.textContent = k ? `Reprendre ${pl(k, une)}` : 'Reprendre';
          $$('[data-col]', zone).forEach(s => { s.onchange = () => {
            const v = s.value; touche = true;
            choix.champs = p.champs.map(x => (v && !DE_JOINT.has(v) && x === v ? '' : x)); choix.champs[Number(s.dataset.col)] = v; dessiner();
          }; });
          bindDateFields(zone);
          if ($('#ri-le', zone)) $('[name="ri-le"]', zone).onchange = e => { choix.le = e.target.value; dessiner(); };
          $$('[data-taux]', zone).forEach(x => { x.onchange = () => { const t = nombreFr(x.value); touche = true; if (t > 0) taux[x.dataset.taux] = t; else delete taux[x.dataset.taux]; dessiner(); }; });
          if ($('#ri-payees', zone)) $('#ri-payees', zone).onchange = e => { payees = e.target.checked; dessiner(); };
          $('#ri-entete', zone).onchange = e => { choix = { entete: e.target.checked, ...(choix.le ? { le: choix.le } : {}) }; dessiner(); };
          const la = retour && $(retour, zone); if (la) la.focus();
        };
        // Une AUTRE liste collée repart de zéro : les colonnes choisies pour la précédente ne veulent rien dire pour celle-ci.
        let tete = '';
        const poser = (t, lu) => { champ.value = t; tete = (t.split(/\r?\n/)[0] || '').trim(); choix = {}; touche = false; $('#ri-lu', layer).textContent = lu || ''; dessiner(); };
        champ.oninput = () => {
          const t = (champ.value.split(/\r?\n/)[0] || '').trim();
          if (t !== tete) { tete = t; choix = {}; }
          clearTimeout(minuteur); minuteur = setTimeout(dessiner, 120);
        };
        $('#ri-modele', layer).onclick = e => o.telechargerLeModele(e.currentTarget, dois ? 'dettes' : 'impayes', { titre });
        if ($('#ri-ia', layer)) $('#ri-ia', layer).onclick = () => { close(); o.importerAvecIA('impayes'); };
        $('#ri-fichier', layer).onclick = async () => {
          let r;
          try { r = await bridge.openText({ title: titre }); } catch (e) { return toast(plainError(e), true); }
          if (!r || r.canceled) return;
          if (!r.ok) { p = null; ok.disabled = true; zone.innerHTML = `<div class="warn-box" id="ri-illisible" role="alert">${h(r.motif)}</div>`; return; }
          poser(r.texte, `Lu dans « ${r.nom} »`);
        };
        ok.onclick = () => {
          // Le dernier caractère tapé a pu arriver après le dernier dessin : on relit ce qui est dans la case.
          clearTimeout(minuteur); $$('[data-taux]', zone).forEach(x => { const t = nombreFr(x.value); if (t > 0) taux[x.dataset.taux] = t; }); dessiner();
          const n = p ? p.entre.length : 0, nP = p && payees && !dois ? p.payees.length : 0;
          if (!(n + nP)) return;
          const total = p.total, une = p.soldes ? 'solde' : 'facture', crees = reprendre(D(), p, payees, C.today(), o.company()), neufs = (crees.clients || crees.fournisseurs).length;
          save(true); close(); if (apres) apres();
          toastUndo(`${pl(n + nP, `${une} repris${p.soldes ? '' : 'e'}`, `${une}s repris${p.soldes ? '' : 'es'}`)} : ${total > 0.0005 ? `${argent(total)} à ${a}` : `rien à ${a}`}${neufs ? `, ${pl(neufs, `${tiers} créé`, `${tiers}s créés`)}` : ''}`, () => {
            defaire(D(), crees); save(true); if (apres) apres(); toast('Reprise annulée : rien n\'a changé.');
          });
        };
        if (texte) poser(texte); else (doigt ? $('#ri-fichier', layer) : champ).focus();
      }, null, { garde: () => !!p && (touche || !$('#ri-lu').textContent), perte: 'Les lignes lues dans cette fenêtre ne seront pas reprises.' });
    }

    // (1.390.298) Ce que l'IA a lu d'un registre de ventes, relu avant d'entrer (décision du 16/12/2026) : chaque facture garde son numéro d'origine, à part de la
    // numérotation, du journal des ventes et de la TVA. (1.390.497) Ce que le fichier dit du paiement se garde, « Reste à payer » compris ; ce qu'il tait se demande :
    // la fenêtre proposait « elles sont toutes payées », et l'argent à recevoir disparaissait.
    const LUES = { nouveau: ['b-paid', 'Nouvelle'], deja: ['', 'Déjà là'], verifier: ['b-part', 'À vérifier'], refus: ['b-late', 'Refusée'] };
    function relire(r, nom, apres) {
      if (o.enLecture('documents')) { toast(o.refusLecture('documents'), true); return; }
      const creer = !o.enLecture('clients'), c = r.controle || {}, remarques = r.remarques || [];
      // Le total que le fichier porte lui-même, contre la somme de ses lignes.
      const controle = c.totalDuFichier == null ? '' : c.ecart == null ? `Ensemble, elles font ${argent(Number(c.totalTtc))} : c'est le total que ton fichier porte lui-même (${h(c.ou)}).`
        : `<span class="warn-text">Ensemble, elles font ${argent(Number(c.totalTtc))} ; ton fichier porte ${argent(Number(c.totalDuFichier))} (${h(c.ou)}) : vérifie qu'il ne manque pas une ligne.</span>`;
      const muettes = C.planImportVentesAvant(r, D(), C.today(), false).lignes.filter(l => l.muette && l.statut !== 'deja').length, toutes = muettes === r.lignes.length;
      modal(`<h2>Importer ${pl(r.lignes.length, 'facture')} d'avant SkanFact de « ${h(nom)} »</h2>
        <p class="muted">L'IA voit ${h(r.vu || 'des factures de vente')}. ${r.moteur === 'classeur' ? 'Les montants sont pris dans les cases de ton fichier.' : 'Les montants sont lus sur ta photo : vérifie-les.'}</p>
        <div class="bandeau info" id="iva-regle">${lfIc('aide', 18)}<span class="txt"><b>Elles gardent leur numéro, et ne comptent ni dans ta TVA ni dans ton journal des ventes</b><span>Leur TVA a été déclarée avant SkanFact. Tu les retrouves dans la fiche de chaque client.</span></span></div>
        ${controle ? `<p class="small" id="iva-controle">${controle}</p>` : ''}
        ${remarques.length ? `<ul class="small" id="iva-remarques">${remarques.map(x => `<li>${h(x)}</li>`).join('')}</ul>` : ''}
        ${muettes ? `<label class="field mt" id="iva-payees-l">${toutes ? (muettes > 1 ? 'Ton fichier ne dit pas lesquelles sont payées' : 'Ton fichier ne dit pas si elle est payée') : `Ton fichier ne dit rien du paiement de ${pl(muettes, 'facture')}`}<select id="iva-payees"><option value="">Choisis…</option>${muettes > 1 ? '<option value="oui">elles sont toutes payées</option><option value="non">elles restent toutes à encaisser</option>' : '<option value="oui">elle est payée</option><option value="non">elle reste à encaisser</option>'}</select></label><p class="small warn-text" id="iva-refus" role="alert" hidden></p>` : ''}
        <p class="imp-bilan" id="iva-bilan"></p>
        <p class="small muted" id="iva-neufs"></p>
        <div id="iva-zone"></div>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="iva-go"></button></div>`, (root, close) => {
        const go = $('#iva-go', root), question = $('#iva-payees', root), coches = new Set();
        let lu = null, vu = false;
        const dites = () => !question || question.value !== '';
        const pris = () => [...coches].map(i => lu.lignes[i]).filter(l => l && l.statut !== 'deja' && l.statut !== 'refus');
        const dessiner = () => {
          lu = C.planImportVentesAvant(r, D(), C.today(), !!question && question.value === 'oui');
          if (!creer) lu.lignes.forEach(l => { if (l.clientNeuf && l.statut !== 'deja') { l.statut = 'refus'; l.raisons.push('ce client n\'a pas de fiche, et ton rôle n\'en crée pas'); } });
          if (!vu) lu.lignes.forEach((l, i) => { if (l.statut === 'nouveau') coches.add(i); });
          vu = true;
          $('#iva-zone', root).innerHTML = `<div class="scroll-x"><table class="list compact" id="iva-lignes"><thead><tr><th></th><th>Date</th><th>Client</th><th>N°</th><th class="r">TTC</th><th>Payée</th><th>État</th></tr></thead><tbody>
            ${lu.lignes.map((l, i) => { const [ton, lib] = LUES[l.statut], bloquee = l.statut === 'deja' || l.statut === 'refus'; return `<tr data-i="${i}">
              <td><input type="checkbox" data-iva="${i}" ${coches.has(i) && !bloquee ? 'checked' : ''} ${bloquee ? 'disabled' : ''} aria-label="Importer la ligne ${h(l.ou)}"></td>
              <td class="nw">${l.jour ? h(C.fmtDate(l.jour)) : '—'}</td><td>${h(l.client || '—')}${l.clientNeuf ? ' <span class="badge">nouveau</span>' : ''}</td><td class="nw">${h(l.vente.number || '—')}</td>
              <td class="r num nw">${argent(l.vente.ttc)}</td><td>${l.vente.avoir ? 'avoir' : l.muette && !dites() ? 'à dire' : l.vente.paye ? 'oui' : `reste ${argent(l.vente.reste)}`}</td>
              <td><span class="badge ${ton}">${lib}</span>${l.raisons.length ? `<div class="small muted">${h(l.raisons.join(' ; '))}</div>` : ''}</td></tr>`; }).join('')}
            </tbody></table></div>`;
          $$('[data-iva]', root).forEach(x => { x.onchange = () => { const i = Number(x.dataset.iva); if (x.checked) coches.add(i); else coches.delete(i); maj(); }; });
          maj();
        };
        const maj = () => {
          const l = pris(), n = l.length, dues = l.filter(x => x.vente.reste > 0.0005), du = C.round3(dues.reduce((s, x) => s + x.vente.reste, 0)), retard = C.round3(dues.filter(x => x.vente.dueDate && x.vente.dueDate < C.today()).reduce((s, x) => s + x.vente.reste, 0));
          const posees = dues.filter(x => x.posee).length, neufs = [...new Set(l.filter(x => x.clientNeuf).map(x => x.client))];
          if (question) $('#iva-refus', root).hidden = true;
          $('#iva-bilan', root).innerHTML = !n || (!dites() && l.some(x => x.muette)) ? '' : `<b>${dues.length ? `${pl(dues.length, 'facture')} à encaisser · ${argent(du)}` : 'Rien à encaisser'}</b>${retard > 0.0005 ? `, dont ${argent(retard)} déjà en retard` : ''}${posees ? `<br><span class="small muted" id="iva-echeances">${ditEcheances(posees, 'facture')}</span>` : ''}`;
          $('#iva-neufs', root).textContent = neufs.length ? `${pl(neufs.length, 'client')} ${neufs.length > 1 ? 'seront créés' : 'sera créé'} : ${neufs.join(', ')}.` : '';
          go.textContent = n ? `Importer ${pl(n, 'facture')}` : 'Coche les lignes à importer'; go.disabled = !n;
        };
        if (question) question.onchange = dessiner;
        dessiner();
        go.onclick = () => {
          const l = pris();
          if (!dites() && l.some(x => x.muette)) { $('#iva-payees-l', root).scrollIntoView({ block: 'center' }); return refuser(root, '#iva-refus', `Dis d'abord si ${muettes > 1 ? 'elles sont payées' : 'elle est payée'} : ton fichier ne le dit pas, et SkanFact ne le devine pas.`, '#iva-payees'); }
          const crees = C.appliquerImportVentesAvant(D(), lu, lu.lignes.map((x, i) => (l.includes(x) ? i : -1)).filter(i => i >= 0)), du = C.round3(l.reduce((s, x) => s + x.vente.reste, 0));
          save(true); close(); if (apres) apres();
          toastUndo(`${pl(crees.ventes.length, 'facture')} d'avant SkanFact importée${crees.ventes.length > 1 ? 's' : ''}${crees.clients.length ? `, ${pl(crees.clients.length, 'client')} créé${crees.clients.length > 1 ? 's' : ''}` : ''}.${du > 0.0005 ? ` ${argent(du)} à encaisser.` : ''}`, () => { defaire(D(), crees); save(true); if (apres) apres(); });
        };
      });
    }
    return { encaisser, facture, aEncaisser, importer, relire, dette };
  }

  return { CHAMPS, lireTitre, plan, reprendre, defaire, ecrans };
});
