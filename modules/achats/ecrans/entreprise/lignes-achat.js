// Les lignes d'une facture d'achat, prises dans un tableur (1.390.442 ; docs/achats.md). Un importateur reçoit de son fournisseur une facture de cent vingt
// lignes en Excel : les retaper prend une demi-journée. Chargé à la demande, avec la première facture qu'on importe : rien n'en pèse à l'ouverture.
// En haut, le calcul (sans écran : les essais le jouent dans Node) ; en bas, la fenêtre. Rien ne part : le tableau se lit sur le poste.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanLignesAchat = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // ---------- lire le tableau d'un fournisseur ----------
  const CHAMPS = [
    { k: 'code', label: 'Référence' }, { k: 'ref', label: 'Réf. fournisseur' }, { k: 'label', label: 'Désignation', joint: true }, { k: 'qty', label: 'Quantité' }, { k: 'unit', label: 'Unité' },
    { k: 'prix', label: 'Prix unitaire HT' }, { k: 'total', label: 'Montant HT' }, { k: 'taux', label: 'TVA %' }];
  const texteDe = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // (1.390.492) Les titres, la devise et les mots d'un total se lisent dans le moteur : « Importer mon catalogue » lit les mêmes.
  const { platTitre: plat, lireTitre, devisesDans, EST_TOTAL, DE_REGISTRE } = C;
  const cleNom = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const cleCode = v => texteDe(v).toLowerCase();
  const somme = xs => C.round3(xs.reduce((s, x) => s + x, 0));

  // Un nombre, écrit comme sur une facture : « 1,250.00 », « 1.250,00 », « 1 250,000 », « US$ 12.50 », « 240 PCS », « (25.00) ». `forme` : 'us' (la virgule sépare
  // les milliers), 'fr' (le point les sépare), 'auto' (le dernier signe est la décimale). null : vide ; NaN : illisible (« 12 x 6 »).
  const DEVANT = /^[\s(+-]*((us|hk|cn)?[$€¥£]|usd|eur(os?)?|rmb|cny|gbp|chf|dt|tnd|mad|dzd)?[\s.:(+-]*$/i;
  function lireNombre(v, forme) {
    const s = texteDe(v).replace(/\u2212/g, '-');
    if (!s || /^[-–—./*\s]+$/.test(s) || /^n ?\/? ?a\.?$/i.test(s)) return { n: null, reste: '' };
    if (/^(foc|free( of charge)?|gratuit|offert)$/i.test(s)) return { n: 0, reste: '' };
    const m = /^([^\d]*?)(\d[\d.,\s'’]*)([^\d]*)$/.exec(s.replace(/^([^\d]*)[.,](\d)/, '$10.$2'));
    // Devant le chiffre, une devise ou un signe : « SR-12 » est une référence, pas moins douze.
    if (!m || !DEVANT.test(m[1])) return { n: NaN, reste: '' };
    let x = m[2].replace(/[\s'’]/g, '').replace(/[.,]+$/, '');
    const virg = x.lastIndexOf(','), point = x.lastIndexOf('.');
    if (forme === 'us') x = x.replace(/,/g, '');
    else if (forme === 'fr') x = virg >= 0 || /^[1-9]\d{0,2}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x;
    else if (virg >= 0 && point >= 0) x = virg > point ? x.replace(/\./g, '') : x.replace(/,/g, '');
    if ((x.match(/,/g) || []).length > 1) x = x.replace(/,/g, '');
    x = x.replace(',', '.');
    if ((x.match(/\./g) || []).length > 1) x = x.replace(/\./g, '');
    const n = Number(x), moins = /-\s*$/.test(m[1]) || /^-/.test(m[1].trim()) || (/\($/.test(m[1].trim()) && /^\s*\)/.test(m[3]));
    return { n: moins ? -n : n, reste: m[3].replace(/^[\s)/]+/, '').trim() };
  }
  // Ce que les cases d'un tableau disent de leur écriture. Trois chiffres après un signe ne disent rien (« 1,250 » : mille deux cent cinquante, ou un et quart).
  function formeEcrite(cases) {
    let us = false, fr = false;
    cases.forEach(v => {
      const s = texteDe(v);
      const x = (/\d[\d.,\s'’]*/.exec(s) || [''])[0].trim();
      if (/,\d{3}\.\d/.test(x) || /\.\d{1,2}$|\.\d{4,}$|^0\.\d/.test(x)) us = true;
      if (/\.\d{3},\d|\d \d{3},\d/.test(x) || (/,\d{1,2}$|,\d{4,}$|^0,\d/.test(x) && !x.includes('.'))) fr = true;
    });
    return us && !fr ? 'us' : fr && !us ? 'fr' : 'auto';
  }

  // Le prix qui, multiplié par la quantité, redonne le montant de la ligne : aux décimales de la devise, et davantage s'il le faut (0,0125 $ la vis).
  function prixDuMontant(total, qty, cur) {
    const rd = C.arrondiDevise(cur);
    for (let d = C.decimalsFor(cur); d <= 9; d++) { const p = Number((total / qty).toFixed(d)); if (rd(p * qty) === rd(total)) return p; }
    return Number((total / qty).toFixed(9));
  }

  // Le tableau, rangée par rangée, chacune avec son numéro dans le FICHIER : une ligne vide y reste, c'est là qu'on ira la relire.
  function rangees(texte) {
    return C.decouperTableau(texte, C.separateurTableau(texte), true).map((r, k) => ({ n: k + 1, c: r.map(texteDe) })).filter(r => r.c.some(Boolean));
  }

  // La rangée des titres : celle, parmi les soixante premières (l'en-tête d'un fournisseur en prend quinze), qui nomme le plus de colonnes, dont ce qu'on
  // achète et un nombre. Une rangée qui porte des montants est une ligne, pas des titres.
  function rangeeDesTitres(rows) {
    let mieux = null;
    rows.slice(0, 60).forEach((r, i) => {
      const t = r.c.map(lireTitre), a = ks => t.some(x => x.some(([k]) => ks.includes(k)));
      const nombres = r.c.filter(x => x && /\d/.test(x) && Number.isFinite(lireNombre(x, 'auto').n)).length;
      const vus = t.filter(x => x.length).length;
      if (vus < 2 || nombres > 0 || !a(['label', 'code']) || !a(['qty', 'prix', 'total'])) return;
      if (!mieux || vus > mieux.vus) mieux = { i, vus, t };
    });
    return mieux;
  }

  // Quelle colonne est la quantité, le prix, le montant ? Les titres proposent, les chiffres tranchent : sur une vraie facture, quantité × prix fait le montant.
  // « QTY/CTN 24 » et « Total QTY 240 », un prix en dollars et un autre en euros, « 1,250 » qui vaut mille deux cent cinquante : tout se départage là.
  function accorder(rows, cand, impose) {
    const dates = (k, vide) => { const l = cand.filter(x => x.k === k).sort((a, b) => b.rang - a.rang).slice(0, 5); return l.length ? l : vide; };
    const Q = dates('qty', [null]), P = dates('prix', [null]), T = dates('total', [null]);
    const col = [...new Set([...Q, ...P, ...T].filter(Boolean).map(x => x.i))];
    const echantillon = rows.slice(0, 400), ecrite = formeEcrite(echantillon.flatMap(r => col.map(i => r.c[i]).filter(Boolean)));
    let mieux = null;
    for (const forme of [...new Set([ecrite, 'auto', 'us', 'fr'])]) for (const q of Q) for (const p of P) for (const t of T) {
      if ((q && p && q.i === p.i) || (q && t && q.i === t.i) || (p && t && p.i === t.i)) continue;
      let vus = 0, justes = 0;
      if (q && p && t) echantillon.forEach(r => {
        const a = lireNombre(r.c[q.i], forme).n, b = lireNombre(r.c[p.i], forme).n, m = lireNombre(r.c[t.i], forme).n;
        if (!(a > 0) || !(b > 0) || !(m > 0)) return;
        vus++;
        // Un prix affiché à deux décimales s'écarte d'un demi-centime par pièce : c'est encore le même calcul.
        if (Math.abs(a * b - m) <= Math.max(0.011, a * 0.0051)) justes++;
      });
      const note = (vus && justes * 2 >= vus ? 1000 * justes / vus : 0) + (q ? q.rang : 0) + (p ? p.rang : 0) + (t ? t.rang : 0) + (forme === ecrite ? 0.5 : forme === 'auto' ? 0.2 : 0);
      if (!mieux || note > mieux.note) mieux = { note, forme, qty: q && q.i, prix: p && p.i, total: t && t.i };
    }
    return impose ? { ...mieux, forme: mieux ? mieux.forme : ecrite } : mieux || { forme: ecrite, qty: null, prix: null, total: null };
  }

  // Sans titres connus (des lignes copiées seules, une facture turque), le tableau commence à la première rangée qui porte deux nombres : l'adresse du fournisseur
  // au-dessus faussait le compte de ses colonnes. La rangée d'avant se montre comme ses titres quand elle en a l'air : trois cases, aucun chiffre.
  const estNombre = v => !!v && Number.isFinite(lireNombre(v, 'auto').n) && !/[a-z]{4,}/i.test(v);
  function debutSansTitres(rows) {
    const deux = r => r.c.filter(estNombre).length > 1;
    let i = rows.filter(deux).length > 2 ? rows.findIndex(deux) : 0;
    // « Transport, 50 » juste au-dessus est une ligne aussi : elle n'a qu'un montant.
    while (i > 0 && rows[i - 1].c.some(estNombre)) i--;
    const dessus = i > 0 ? rows[i - 1].c.filter(Boolean) : [];
    return { i, titres: dessus.length > 2 && !dessus.some(x => /\d/.test(x)) };
  }
  // Ses colonnes se reconnaissent alors à ce qu'elles portent.
  function colonnesSansTitres(rows, largeur) {
    const cols = Array.from({ length: largeur }, (_, i) => rows.map(r => r.c[i] || '').filter(Boolean));
    const nombre = i => cols[i].length > 0 && cols[i].filter(estNombre).length / cols[i].length >= 0.8;
    const textes = cols.map((_, i) => i).filter(i => cols[i].length && !nombre(i)), chiffres = cols.map((_, i) => i).filter(nombre);
    const out = new Array(largeur).fill('');
    const mots = i => cols[i].reduce((s, v) => s + v.length, 0) / cols[i].length;
    if (textes.length) {
      const nom = textes.slice().sort((a, b) => mots(b) - mots(a))[0];
      out[nom] = 'label';
      const code = textes.find(i => i < nom && cols[i].every(v => !/\s/.test(v)) && new Set(cols[i]).size * 2 > cols[i].length);
      if (code != null) out[code] = 'code';
    }
    // Des numéros longs, sans décimale, devant le nom : une référence, pas une quantité.
    const premier = chiffres[0], nom = out.indexOf('label');
    if (!out.includes('code') && premier != null && nom > premier && cols[premier].every(v => /^\d{5,14}$/.test(v))) { out[premier] = 'code'; chiffres.shift(); }
    // « 1, 2, 3… » en tête : le rang de la ligne.
    if (chiffres.length > 1 && chiffres[0] < (nom < 0 ? 1 : nom) && cols[chiffres[0]].every((v, i) => Number(v) === i + Number(cols[chiffres[0]][0]))) chiffres.shift();
    const cand = [];
    chiffres.forEach((i, r) => { cand.push({ k: 'qty', i, rang: 3 - r }, { k: 'prix', i, rang: r === 1 ? 3 : 1 }); if (chiffres.length > 2) cand.push({ k: 'total', i, rang: r }); });
    if (chiffres.length === 1) { const i = chiffres[0]; out[i] = cols[i].every(v => Number.isInteger(lireNombre(v, 'auto').n)) ? 'qty' : 'prix'; return { out, cand: [] }; }
    return { out, cand };
  }


  // Le plan : ce que le tableau donne, ligne par ligne, et tout ce qui n'entre pas, avec sa raison. Il n'écrit rien.
  // `choix` : { champs: ['label', '', 'qty'…] (les colonnes choisies à la main), selon: 'prix' | 'totaux', creer: 'stock' | 'sans' | 'non' }.
  function plan(texte, data, piece, company, choix) {
    const o = choix || {}, rows = rangees(texte), cur = C.normCurrency((piece && piece.currency) || (company || {}).currency || 'DT');
    const largeur = rows.reduce((m, r) => Math.max(m, r.c.length), 0);
    // (constat 170) Une liste de factures : ses titres se montrent, mais aucun ne nomme une colonne de lignes. Rien ne se devine, toutes restent sur « Ignorer » tant que
    // la personne n'a rien dit.
    const tete = rangeeDesTitres(rows), liste = tete ? { rang: -1, titres: [] } : C.titresDeRegistre(rows.map(r => r.c)), seul = tete || liste.rang >= 0 ? { i: 0 } : debutSansTitres(rows);
    const ti = tete ? tete.i : liste.rang >= 0 ? liste.rang : seul.i - 1, titrees = !!tete || liste.rang >= 0 || !!seul.titres;
    let corps = rows.slice(ti + 1);
    // Une seconde rangée de titres (« (PCS) », « (USD) ») : des mots courts, aucun chiffre, rien sous la désignation.
    const colNom = tete ? tete.t.findIndex(x => x.some(([k]) => k === 'label')) : -1;
    let sousTitre = null;
    if (tete && corps.length && !corps[0].c.some(x => /\d/.test(x)) && !(corps[0].c[colNom] || '') && corps[0].c.every(x => x.length <= 14)) { sousTitre = corps[0]; corps = corps.slice(1); }
    const titres = titrees ? rows[ti].c.map((x, i) => texteDe(`${x} ${(sousTitre && sousTitre.c[i]) || ''}`)) : [];

    // --- les colonnes
    let champs = new Array(largeur).fill(''), forme, cand = [];
    if (tete) {
      const lus = titres.map(lireTitre);
      lus.forEach((l, i) => l.forEach(([k, rang]) => {
        // Deux colonnes de prix : celle qui nomme la devise de la pièce l'emporte.
        const dv = k === 'prix' || k === 'total' ? devisesDans(titres[i]) : [];
        cand.push({ k, i, rang: rang + (dv.length ? (dv.includes(cur) ? 1 : -1) : 0) });
      }));
      const chiffree = i => { const v = corps.map(r => r.c[i]).filter(Boolean); return v.length > 0 && v.filter(x => /^\d+([.,]\d+)?$/.test(x)).length / v.length > 0.8; };
      // « Unit » qui porte « PCS » est une unité ; qui porte 12.50, un prix. « Item » qui porte 1, 2, 3 (ou 26, 27, 28 : la suite d'une page) n'est
      // ni un nom ni une référence ; des références qui se suivent (0012, 0013 ; 1201, 1202) en restent (1.390.450).
      const rangs = i => { const t = corps.map(r => r.c[i]).filter(x => /^\d{1,4}$/.test(x)), v = t.map(Number); return v.length > 1 && v.every((x, j) => !j || x === v[j - 1] + 1) && (v[0] <= 1 || (v[0] < 100 && t[0][0] !== '0' && !/\b(refs?|references?|codes?|sku)\b/.test(plat(titres[i])))); };
      cand = cand.filter(x => x.k === 'unit' ? !chiffree(x.i) : ['qty', 'prix'].includes(x.k) && x.rang <= 1 && lus[x.i].some(([k]) => k === 'unit') ? chiffree(x.i)
        : x.k === 'label' ? !chiffree(x.i) : x.k === 'code' ? !rangs(x.i) : true);
      // (1.390.492) « Code article » et « Référence » : le sien est le code, celle de l'usine distingue. Un code que la moitié des lignes partagent est celui d'une famille.
      const aSoi = i => { const v = corps.map(r => r.c[i]).filter(Boolean); return v.length > 0 && new Set(v).size * 2 > v.length; };
      cand.filter(x => x.k === 'code').forEach(x => { x.rang += (aSoi(x.i) ? 0 : -9) + C.deQuelCode(titres[x.i]) / 4; });
      const pris = new Set(), meilleur = k => { const l = cand.filter(x => x.k === k && !pris.has(x.i)).sort((a, b) => b.rang - a.rang || a.i - b.i)[0]; if (l) { champs[l.i] = k; pris.add(l.i); } };
      meilleur('code'); meilleur('label');
      const sien = champs.indexOf('code'), autre = cand.filter(x => x.k === 'code' && x.rang >= 2 && !pris.has(x.i)).sort((a, b) => b.rang - a.rang || a.i - b.i)[0];
      if (autre && (C.deQuelCode(titres[sien]) > 0 || /\b(fournisseurs?|suppliers?|vendors?)\b/.test(plat(titres[autre.i])))) { champs[autre.i] = 'ref'; pris.add(autre.i); }
      // « Item No » et rien d'autre : la référence sert de nom. « Model » et « Item » : l'un est la référence, l'autre le nom.
      meilleur('unit'); meilleur('taux');
      if (champs.includes('label')) cand.filter(x => x.k === 'suite' && !pris.has(x.i)).forEach(x => { champs[x.i] = 'label'; pris.add(x.i); });
    } else if (liste.rang < 0) {
      const s = colonnesSansTitres(corps, largeur);
      champs = s.out; cand = s.cand;
    }
    const lignesChiffrees = corps.filter(r => !EST_TOTAL.test(plat(r.c.find(Boolean))));
    if (Array.isArray(o.champs)) {
      champs = champs.map((_, i) => o.champs[i] || '');
      const impose = k => { const i = champs.indexOf(k); return i < 0 ? [] : [{ k, i, rang: 1 }]; };
      forme = accorder(lignesChiffrees, [...impose('qty'), ...impose('prix'), ...impose('total')], true).forme;
    } else {
      const a = accorder(lignesChiffrees, cand);
      forme = a.forme;
      ['qty', 'prix', 'total'].forEach(k => { if (a[k] != null && !champs[a[k]]) champs[a[k]] = k; });
    }
    const col = k => champs.indexOf(k), cols = k => champs.map((x, i) => (x === k ? i : -1)).filter(i => i >= 0);
    const ignorees = titres.filter((t, i) => t && !champs[i] && corps.some(r => r.c[i]));

    // --- la devise du fichier : les titres des montants, leurs cases, puis l'en-tête de la facture
    const colsArgent = [col('prix'), col('total')].filter(i => i >= 0);
    const ditesPar = xs => [...new Set(xs.flatMap(devisesDans))];
    let vues = ditesPar(colsArgent.map(i => titres[i] || ''));
    if (!vues.length) vues = ditesPar(corps.slice(0, 30).flatMap(r => colsArgent.map(i => r.c[i])));
    if (!vues.length && ti >= 0) vues = ditesPar(rows.slice(0, titrees ? ti : ti + 1).flatMap(r => r.c));
    const devise = vues.length === 1 ? vues[0] : '';

    // --- les rangées
    const catalogue = data.catalog || [], vifs = catalogue.filter(c => !c.archived);
    const parCode = new Map(), parNom = new Map();
    catalogue.forEach(c => { const k = cleCode(c.code); if (k && (!parCode.has(k) || parCode.get(k).archived)) parCode.set(k, c); });
    vifs.forEach(c => { const k = cleNom(c.label); if (k) parNom.set(k, (parNom.get(k) || []).concat(c)); });
    const lignes = [], cote = [], refus = [], totaux = [];
    const rd = C.arrondiDevise(cur);
    const val = (r, k) => { const i = col(k); return i < 0 ? '' : r.c[i] || ''; };
    corps.forEach(r => {
      const code = val(r, 'code'), nom = cols('label').map(i => r.c[i]).filter(Boolean).join(' ');
      const label = nom || code, premier = r.c.find(Boolean) || '', q = lireNombre(val(r, 'qty'), forme), p = lireNombre(val(r, 'prix'), forme), t = lireNombre(val(r, 'total'), forme);
      const dire = (liste, motif) => liste.push({ ligne: r.n, texte: texteDe(label || premier).slice(0, 60), motif });
      // Les titres répétés en haut de chaque page.
      if (titrees && r.c.filter((x, i) => x && plat(x) === plat(rows[ti].c[i])).length >= 2) return;
      // « TOTAL » sans prix est un total ; « Total Quartz 5W30 », avec son prix, est un bidon d'huile.
      const motTotal = r.c.some(x => EST_TOTAL.test(plat(x)));
      if (motTotal && p.n == null) {
        const nombres = r.c.map(x => lireNombre(x, forme).n).filter(x => Number.isFinite(x));
        const m = Number.isFinite(t.n) ? t.n : nombres.length ? nombres[nombres.length - 1] : null;
        totaux.push({ ligne: r.n, texte: texteDe(r.c.find(x => EST_TOTAL.test(plat(x)))), montant: m });
        return;
      }
      if (q.n == null && p.n == null && t.n == null) { if (label || premier) dire(cote, 'texte'); return; }
      if (Number.isNaN(q.n)) return dire(refus, `« ${val(r, 'qty')} » n'est pas une quantité`);
      if (Number.isNaN(p.n)) return dire(refus, `« ${val(r, 'prix')} » n'est pas un prix`);
      const tn = Number.isNaN(t.n) ? null : t.n;
      if (q.n < 0 || p.n < 0 || tn < 0) return dire(refus, 'son montant est négatif (une remise, un retour)');
      if (q.n === 0) return dire(cote, 'zéro');
      if (!label) return dire(refus, 'elle n\'a ni désignation ni référence');
      let qty = q.n, prix = p.n;
      if (qty == null) qty = prix > 0 && tn > 0 && Number.isInteger(C.round3(tn / prix)) ? C.round3(tn / prix) : 1;
      const seulLeMontant = prix == null && tn != null;
      if (seulLeMontant) prix = prixDuMontant(tn, qty, cur);
      const ecrit = val(r, 'taux'), lu = lireNombre(ecrit, 'auto').n, pc = Number.isFinite(lu) && lu != null ? C.round3(lu > 0 && lu < 1 ? lu * 100 : lu) : null;
      const frais = C.ligneDeFrais(label, q.n, code);
      lignes.push({ n: r.n, code, ...(val(r, 'ref') ? { ref: val(r, 'ref') } : {}), label, qty, unit: C.uniteImport(val(r, 'unit') || (/^[a-z²³. ]{1,12}$/i.test(q.reste) ? q.reste : '')), prix: prix == null ? '' : prix, total: tn, seulLeMontant, frais,
        taux: C.VAT_RATES.includes(pc) ? pc : null, tauxInconnu: pc != null && !C.VAT_RATES.includes(pc) ? ecrit : '' });
    });

    // --- quantité × prix, ou le montant écrit ? (un prix affiché arrondi, une remise dans sa colonne)
    const ecarts = lignes.filter(l => l.total > 0 && l.prix !== '' && !l.seulLeMontant && Math.abs(rd(l.qty * l.prix) - rd(l.total)) > 0.0005);
    const parPrix = somme(lignes.map(l => rd(l.qty * (Number(l.prix) || 0)))), parTotaux = somme(lignes.map(l => (l.total > 0 ? rd(l.total) : rd(l.qty * (Number(l.prix) || 0)))));
    const pareil = (a, b) => Math.abs(a - b) <= 0.0005;
    const annonces = totaux.filter(x => x.montant > 0);
    // Rien ne tranche ? Les prix écrits. Le total du fichier est celui des montants, pas celui des prix : les montants.
    const selon = o.selon || (ecarts.length && !annonces.some(x => pareil(x.montant, parPrix)) && annonces.some(x => pareil(x.montant, parTotaux)) ? 'totaux' : 'prix');
    if (selon === 'totaux') ecarts.forEach(l => { l.prix = prixDuMontant(l.total, l.qty, cur); });

    // --- les articles : la référence d'abord, puis le nom. Un nom que plusieurs articles portent n'en désigne aucun.
    const nomsDuCode = new Map();
    lignes.forEach(l => { const k = cleCode(l.code); if (k) nomsDuCode.set(k, (nomsDuCode.get(k) || new Set()).add(cleNom(l.label))); });
    const neufs = new Map(), codesNeufs = new Set();
    lignes.forEach(l => {
      const kc = cleCode(l.code), kn = cleNom(l.label), partage = kc && nomsDuCode.get(kc).size > 1;
      if (l.frais) return;
      // (1.390.446) Deux références font deux articles, même s'ils portent le même nom.
      const duCode = kc ? parCode.get(kc) : null, duNom = (parNom.get(kn) || []).filter(c => !kc || !cleCode(c.code) || cleCode(c.code) === kc);
      // (1.390.492) « Lanterne » LT-200, quand le catalogue a « Lanterne LT-200 » sous le code de l'entreprise : son nom porte cette référence, c'est lui.
      const deSaRef = l.ref || l.code ? parNom.get(cleNom(C.nomDecline(l.label, '', l.ref || l.code))) || [] : [];
      const connu = duCode && (!partage || cleNom(duCode.label) === kn) ? duCode : deSaRef.length === 1 ? deSaRef[0] : duNom.length === 1 ? duNom[0] : null;
      if (connu) { l.itemId = connu.id; l.article = connu; l.aSuivre = C.peutSeSuivre(connu); return; }
      if (duNom.length > 1) { l.homonymes = duNom.length; return; }
      const cle = partage || !kc ? `n:${kn}` : `c:${kc}`;
      l.neuf = cle;
      if (!neufs.has(cle)) {
        // La même référence pour trois couleurs : la première la garde, une référence n'est qu'à un article.
        const libre = kc && !codesNeufs.has(kc) && !parCode.has(kc);
        if (libre) codesNeufs.add(kc);
        neufs.set(cle, { cle, label: l.label, code: libre ? l.code : '', codePris: kc && !libre ? l.code : '', ...(l.ref ? { ref: l.ref } : {}), ligne: l });
      }
    });

    // (1.390.486) « Lanterne » pour cent références : chacune prend la sienne dans son nom, et le type devient sa famille (la règle de l'import du catalogue).
    const distincts = C.nomsDistincts([...neufs.values()], vifs, !!o.refPartout);
    distincts.forEach((x, n) => Object.assign(n, x));
    // (1.390.492) La référence du fournisseur n'a servi à aucun nom : sa colonne reste de côté, et ça se lit.
    const colRef = col('ref');
    if (colRef >= 0 && !o.refPartout && ![...distincts.keys()].some(n => n.ref) && !lignes.some(l => l.ref && l.article && cleNom(l.article.label) === cleNom(C.nomDecline(l.label, '', l.ref)))) { champs[colRef] = ''; if (titres[colRef]) ignorees.push(titres[colRef]); }

    // (constat 170) Plusieurs factures dans le même tableau : la fenêtre le dit. Une date ou un bon de livraison qui change est ordinaire (la facture du mois d'une
    // carrière) ; un client, un fournisseur, un numéro de facture qui change ne l'est pas.
    const dites = new Set(lignes.map(l => l.n)), varie = i => new Set(corps.filter(r => dites.has(r.n)).map(r => r.c[i]).filter(Boolean)).size > 1;
    const registre = tete ? titres.filter((x, i) => !champs[i] && i !== colRef && DE_REGISTRE.test(plat(x)) && !/\b(dates?|echeances?|bl|pieces?)\b/.test(plat(x)) && varie(i)) : liste.titres;
    const total = selon === 'totaux' ? parTotaux : parPrix;
    // (1.390.492) Une liste d'arrivage répète sa commande sur chaque ligne : elle devient l'objet de l'achat. Ce qu'on compte en ouvrant les cartons : le nombre de pièces,
    // quand ce sont bien des pièces (un arrivage, une unité écrite, « PCS » dans le titre) ; quatre mètres cubes de gravier n'en sont pas.
    const commande = tete && !registre.length ? C.commandeDuTableau(titres, corps.filter(r => dites.has(r.n)).map(r => r.c)) : null, articles = lignes.filter(l => !l.frais), unites = [...new Set(articles.map(l => l.unit))];
    if (commande && ignorees.includes(titres[commande.i])) ignorees.splice(ignorees.indexOf(titres[commande.i]), 1);
    const enPieces = unites.length === 1 && articles.every(l => Number.isInteger(l.qty)) && (!!unites[0] || !!commande || /\b(pcs|pieces?|pairs?|paires?)\b/.test(plat(titres[col('qty')] || '')));
    return { lignes, distingues: distincts.size, colRef, commande, pieces: enPieces ? somme(articles.map(l => l.qty)) : 0, unite: unites.length === 1 ? unites[0] : '',
      monnaieTue: devise || !titrees ? '' : C.monnaieTue(titres, !!commande), cote, refus, totaux, titres, champs, largeur, forme, ignorees, avant: rows.slice(0, titrees ? ti : ti + 1), ligneTitres: tete ? rows[ti].n : 0, registre, apercu: corps, devise, cur,
      ecarts, parPrix, parTotaux, selon, total, neufs: [...neufs.values()], aSuivre: [...new Set(lignes.filter(l => l.aSuivre).map(l => l.article))],
      sansPrix: lignes.filter(l => l.prix === '').length, annonce: annonces.find(x => pareil(x.montant, total)) || annonces[annonces.length - 1] || null };
  }

  // Ce que le plan écrit : les articles à ajouter au catalogue et les lignes de la pièce. `creer` : 'stock' (suivis en stock), 'sans' (sans suivi), 'non'.
  // (1.390.488) `suivre` : les articles déjà au catalogue mais pas suivis le deviennent (`suivis`, leurs identifiants), et leurs lignes entrent en stock.
  // (1.390.499) `fret` : le transport ou l'assurance écrits dans le fichier se répartissent dans le coût de ces articles, au lieu de rester une charge à part.
  const vaEnStock = (l, creer, suivre) => (l.article ? !!l.article.tracked || (suivre && l.aSuivre) : !!l.neuf && creer === 'stock');
  function construire(p, piece, company, supplier, creer, suivre, fret) {
    // Une facture en devise étrangère n'a pas de TVA d'ici, que la devise soit sur la fiche du fournisseur ou seulement sur la pièce (la règle de `articleDUneLigneAchat`).
    const dehors = C.vendeurDUnePiece(piece, supplier, company), articles = [], ids = new Map();
    const taux = (it, l) => (l.taux != null && !(l.taux > 0 && C.fournisseurEtranger(dehors, company)) ? l.taux : C.tauxAchatPropose(company, it, dehors));
    if (creer !== 'non') p.neufs.forEach(n => {
      const l = n.ligne, suivi = creer === 'stock';
      const a = C.articleVierge(company, { label: n.label, code: n.code, unit: l.unit, ...(n.famille ? { famille: n.famille } : {}),
        ...C.articleDUneLigneAchat({ destination: suivi ? 'stock' : 'charge', unitPrice: l.prix, vatRate: taux(null, l) }, piece, company, supplier) });
      articles.push(a); ids.set(n.cle, a);
    });
    const lignes = p.lignes.map(l => {
      const it = l.article || ids.get(l.neuf) || null;
      // (1.390.450) Une ligne sans article garde sa référence, écrite devant son nom comme sur une facture lue (`refDeLigne`) : elle se perdait, et
      // les articles créés ensuite d'un clic n'avaient pas de code.
      const nom = l.ref && p.champs.includes('ref') ? C.nomDecline(l.label, '', l.ref) : l.label, seul = l.code && !C.plier(l.label).includes(C.plier(l.code)) ? `${l.code} ${nom}` : nom;
      return { label: it ? it.label : seul, qty: l.qty, unit: l.unit || (it && it.unit) || '', unitPrice: l.prix, vatRate: taux(it, l), ...(it ? { itemId: it.id } : l.code ? { ref: l.code } : {}),
        destination: it && (it.tracked || (suivre && l.aSuivre)) ? 'stock' : 'charge', deductible: true };
    });
    if (fret && lignes.some(l => l.destination === 'stock')) p.lignes.forEach((l, i) => { if (l.frais) C.poserDestination(lignes[i], 'approche'); });
    return { articles, lignes, suivis: suivre ? p.aSuivre.map(c => c.id) : [] };
  }

  // Des lignes déjà sur la pièce, sans article (tapées, lues par l'IA) : l'article suivi qui porte ce nom, sinon un neuf, un par nom. Un nom que
  // plusieurs articles portent, ou celui d'un article qu'on ne suit pas en stock, reste à la main de la personne.
  // (1.390.446) La référence lue à part (`ref`) fait son code, et le reste de la désignation son nom : deux références, deux articles, le même nom ou pas.
  function articlesDesLignes(lignes, rangs, piece, data, company, supplier) {
    const parNom = new Map(), neufs = new Map(), articles = [], liens = [];
    const codes = new Set((data.catalog || []).map(c => cleCode(c.code)).filter(Boolean)), articleDe = C.articlesLus(data, lignes);
    (data.catalog || []).filter(c => !c.archived).forEach(c => { const k = cleNom(c.label); parNom.set(k, (parNom.get(k) || []).concat(c)); });
    rangs.forEach(rang => {
      const l = lignes[rang], ref = C.refDeLigne(l), nom = texteDe(C.nomDeLigne(l)), k = cleNom(nom);
      if (!k) return;
      const lu = ref ? articleDe(l) : null, connus = lu ? [lu] : (parNom.get(k) || []).filter(c => !ref || !cleCode(c.code) || cleCode(c.code) === cleCode(ref));
      if (connus.length > 1 || (connus[0] && !connus[0].tracked)) return;
      const cle = ref ? `c:${cleCode(ref)} ${k}` : k;
      let article = connus[0] || neufs.get(cle);
      if (!article) {
        // Une référence n'est qu'à un article : la même pour deux noms reste au premier.
        const libre = ref && !codes.has(cleCode(ref));
        if (libre) codes.add(cleCode(ref));
        article = C.articleVierge(company, { label: nom, ...(libre ? { code: ref } : {}), unit: l.unit || '', ...C.articleDUneLigneAchat({ ...l, destination: 'stock' }, piece, company, supplier) });
        neufs.set(cle, article); articles.push(article);
      }
      liens.push({ rang, article });
    });
    C.nomsDistincts(articles, (data.catalog || []).filter(c => !c.archived)).forEach((x, a) => Object.assign(a, x));
    return { articles, liens };
  }

  // Le tableau d'un classeur à plusieurs feuilles : celle qui porte le plus de lignes avec un prix. « Packing list » a des quantités, jamais de prix.
  function meilleureFeuille(textes, data, piece, company) {
    let mieux = { rang: 0, note: -1 };
    textes.forEach((t, rang) => { const x = plan(t, data, piece, company, {}), note = x.lignes.length - x.sansPrix; if (note > mieux.note) mieux = { rang, note }; });
    return mieux.rang;
  }

  // (1.390.486) Ce classeur est-il UNE facture d'un fournisseur, avec ses lignes d'articles ? Donné à « Importer avec l'IA », il y entrait comme un seul achat d'une ligne :
  // son total. Une facture : au moins trois lignes, presque toutes avec un prix, une désignation ou une référence, et une quantité qui, fois le prix, fait le montant (ou
  // un en-tête qui dit « invoice »). Un registre (une rangée par pièce) a une date, un fournisseur ou un numéro qui change d'une rangée à l'autre : ce n'en est pas une.
  // (1.390.492) Une liste d'arrivage n'a ni l'un ni l'autre : sa commande, répétée sur chaque ligne, le dit (`commande`). `o.achats` : donnée depuis la page Achats, des titres sûrs
  // suffisent, on demande avant de rien faire. `facture` : c'en est une, avec son montant ; sinon « un achat ».
  const EST_FACTURE = /\b(invoices?|factures?|proforma|packing list|bon de livraison|delivery note)\b/;
  function reconnaitre(textes, data, company, o) {
    const piece = { currency: C.normCurrency((company || {}).currency), exchangeRate: 1 }, rang = textes.length > 1 ? meilleureFeuille(textes, data, piece, company) : 0;
    const p = plan(textes[rang] || '', data, piece, company, {}), n = p.lignes.length, a = k => p.champs.includes(k);
    if (n < 3 || p.sansPrix * 5 > n || !a('qty') || !(a('label') || a('code')) || !(a('prix') || a('total'))) return null;
    const dites = new Set(p.lignes.map(l => l.n)), siennes = p.apercu.filter(r => dites.has(r.n));
    if (p.titres.some((t, i) => !p.champs[i] && i !== p.colRef && DE_REGISTRE.test(plat(t)) && new Set(siennes.map(r => texteDe(r.c[i])).filter(Boolean)).size > 1)) return null;
    const tombe = a('prix') && a('total') && p.ecarts.length * 5 <= n, entete = p.avant.some(r => r.c.some(x => EST_FACTURE.test(plat(x)))) || textes.some(t => EST_FACTURE.test(plat(String(t).slice(0, 600))));
    // (constat 170) Sans titres reconnus, ses colonnes ne sont qu'une supposition : le mot « facture » écrit quelque part ne suffit pas, il faut le calcul.
    if (!p.ligneTitres && !tombe) return null;
    if (!tombe && !entete && !p.commande && !(o && o.achats)) return null;
    // Ses articles seuls, pour le catalogue : leur coût s'écrit quand la facture est dans la monnaie de l'entreprise.
    const articles = p.lignes.filter(l => !l.frais), cout = p.devise ? p.devise === piece.currency : p.monnaieTue !== 'demander', refs = p.champs.includes('ref'), propre = v => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
    const texte = [['Désignation', 'Référence', ...(refs ? ['Référence fournisseur'] : []), 'Unité', ...(cout ? ['Coût de revient HT'] : [])], ...articles.map(l => [l.label, l.code, ...(refs ? [l.ref || ''] : []), l.unit, ...(cout ? [String(l.prix).replace('.', ',')] : [])])].map(r => r.map(propre).join('\t')).join('\n');
    return { rang, lignes: n, monnaieTue: p.monnaieTue, facture: tombe || entete, commande: C.objetDeLaCommande(p.commande), articles: new Set(articles.map(l => (cleCode(l.code) || cleNom(l.label)))).size, total: p.total, devise: p.devise || piece.currency, deviseEcrite: p.devise || '', texte, rangees: articles.map(l => l.n) };
  }
  // Un classeur lu en entier, feuille par feuille (douze au plus). Rien ne quitte l'ordinateur.
  async function lireFeuilles(T, octets, nom) {
    const r = await T.lire(octets, nom);
    if (!r.ok) return { ok: false, motif: r.motif };
    const feuilles = r.feuilles || [], textes = [r.texte];
    for (let i = 1; i < Math.min(feuilles.length, FEUILLES); i++) { const x = await T.lire(octets, nom, i); textes[i] = x.ok ? x.texte : ''; }
    return { ok: true, feuilles, textes };
  }

  // ---------- la fenêtre ----------
  // `o` : les outils de l'écran (app-1.js), la pièce en cours, et `poser` qui y met les lignes. Rien n'est écrit avant le clic sur « Ajouter ».
  const APERCU = 8, FEUILLES = 12;
  const ETATS = { neuf: ['b-paid', 'article à créer'], connu: ['b-paid', 'article connu'], libre: ['b-paid', 'entre'], frais: ['b-due', 'en charge'], port: ['b-paid', 'un frais'], cout: ['b-paid', 'dans le coût'], refus: ['b-late', 'refusée'], cote: ['', 'à part'], total: ['', 'total'] };
  function fenetre(o) {
    const { h, $, $$, lbl, info, pl, toast, lireMontant } = o;
    const papier = o.papier || 'facture', facture = papier === 'facture';   // (1.390.510) où entrent les lignes : une facture, une commande, une demande de prix
    const piece = o.piece, base = C.normCurrency(o.company().currency), suivi = o.stock && !o.catalogueFerme;
    let suivre = !!suivi, fret = !!suivi, choix = {}, lu = null, minuteur = null, vu = null, creer = o.catalogueFerme ? 'non' : suivi ? 'stock' : 'sans', remplacer = o.deLaCommande ? true : null, duFichier = false, envoi = false, devise = C.normCurrency(piece.currency || base), taux = Number(piece.exchangeRate) || '';
    const tauxManque = devise !== base && !(Number(taux) > 0);
    // (1.390.486) Des lignes déjà là sans article, qui font ensemble le montant de ce fichier : la même facture, entrée par son seul total. Les garder la compterait deux fois.
    // La monnaie ne compte pas : une facture en dollars importée par son total est entrée en dinars, au même chiffre.
    const memeMontant = p => o.dejaTotal > 0 && Math.abs(o.dejaTotal - p.total) < 0.01;
    // (1.390.510) L'usine renvoie sa liste corrigée : la moitié de ses articles au moins sont déjà sur la commande. Les ajouter à la suite les commanderait deux fois.
    const dejaLa = new Set(o.dejaArticles || []), memesArticles = p => { const ici = p.lignes.filter(x => x.itemId); return ici.length > 0 && ici.filter(x => dejaLa.has(x.itemId)).length * 2 >= ici.length; };
    // (Le numéro d'un conteneur n'en est pas un : la commande n'est pas encore partie.)
    const reference = p => (!facture && p.commande && p.commande.valeurs.length === 1 && /^(Commande|Contrat|Proforma) /.test(C.objetDeLaCommande(p.commande)) ? p.commande.valeurs[0] : '');
    const laisse = p => (remplacer === null ? memeMontant(p) || memesArticles(p) : remplacer);
    // La pièce telle qu'elle serait : la devise et le cours choisis ici n'y entrent qu'avec les lignes.
    const vue = () => ({ ...piece, currency: devise, exchangeRate: devise === base ? 1 : taux });
    const doigt = matchMedia('(pointer: coarse)').matches;   // pas de clavier à citer, et pas de clavier à faire monter devant le bouton
    const argent = n => C.money(n, devise), nomDe = d => `${C.nomsDeDevise(d)} (${d})`;
    const cites = (l, n) => `${l.slice(0, n).map(x => `« ${h(x.length > 48 ? x.slice(0, 48) + '…' : x)} »`).join(', ')}${l.length > n ? '…' : ''}`;
    o.modal(`<div class="import-tableau" id="la-import"><h2>Importer les lignes de la ${papier} ${info('buy.import')}</h2>
      <p class="small muted" id="la-mode">${doigt ? 'Ouvre le fichier Excel de ton fournisseur, ou colle son tableau dans la case, <b>avec la ligne des titres</b>.'
        : `Ouvre le fichier Excel de ton fournisseur, ou copie son tableau <b>avec la ligne des titres</b> (${o.clavierLocal('<kbd>⌘</kbd> <kbd>C</kbd>')}) et colle-le dans la case (${o.clavierLocal('<kbd>⌘</kbd> <kbd>V</kbd>')}).`} Rien n'entre dans la ${papier} avant ton accord : tu vois d'abord ce qui entre.</p>
      <div class="inline imp-source"><button type="button" class="btn btn-sm" id="la-fichier">Ouvrir un fichier Excel ou CSV…</button><span class="small muted" id="la-lu"></span>
        <label class="inline small" id="la-feuille-z" hidden>Feuille <select id="la-feuille" aria-label="La feuille du classeur à lire"></select></label>
        <button type="button" class="btn btn-sm" id="la-coller" hidden>Coller un tableau à la place</button></div>
      <div id="la-modele-z">${o.lienModele('la-modele')}</div>
      <form id="la-form" onsubmit="return false">
        <label class="field">${lbl('Son tableau', 'buy.import')}<textarea id="la-texte" rows="5" spellcheck="false" placeholder="${h('Référence\tDésignation\tQuantité\tPrix unitaire\tMontant\nSR-101\tPoulie de 80\t40\t2,350\t94,000')}"></textarea></label>
      </form>
      <div id="la-apercu" aria-live="polite"></div></div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="la-ok" disabled>Ajouter à la ${papier}</button></div>`,
    (layer, close) => {
      const zone = $('#la-apercu', layer), ok = $('#la-ok', layer), champ = $('#la-texte', layer);
      // (1.390.513) Les photos de la feuille lue : une par article, sauf celui qui a déjà son image. `ids` : l'article de chaque ligne, une fois créé ; avant, ce qui le nomme.
      // Tant qu'elles se lisent, le bouton attend : un clic trop rapide importait sans elles, et sans le dire.
      let photos = null, cherche = false, lente = false, leBouton = () => undefined;
      const lirePhotos = async (fichier, feuille) => {
        const texte = champ.value;
        setTimeout(() => { if (cherche && champ.value === texte) { lente = true; ok.textContent = 'Lecture des photos…'; } }, 300);
        const lot = o.photosDuClasseur ? await o.photosDuClasseur(fichier, feuille) : null;
        if (!layer.isConnected || champ.value !== texte) return;
        cherche = false; photos = lot;
        // Sans photo, seul le bouton change : redessiner l'aperçu faisait perdre un clic donné à ce moment-là.
        if (lot) dessiner(); else leBouton();
      };
      const sesPhotos = (p, ids) => (!photos ? null
        : photos.pour(p.lignes.map((l, i) => ({ n: l.n, article: ids ? ids[i] : l.itemId || (creer !== 'non' && l.neuf) || '', image: !!(l.article && (l.article.photo || l.article.icone)) }))));
      const etatDe = p => {
        const m = new Map(), dansLeCout = suivi && fret && p.lignes.some(l => vaEnStock(l, creer, suivre));
        p.lignes.forEach(l => m.set(l.n, l.frais ? (!facture ? 'port' : dansLeCout ? 'cout' : 'frais') : l.itemId ? 'connu' : l.neuf && creer !== 'non' ? 'neuf' : 'libre'));
        p.refus.forEach(x => m.set(x.ligne, 'refus')); p.totaux.forEach(x => m.set(x.ligne, 'total'));
        return n => ETATS[m.get(n) || 'cote'];
      };
      const dessiner = () => {
        const actif = document.activeElement;
        const retour = actif && zone.contains(actif) ? (actif.dataset.col != null ? `[data-col="${actif.dataset.col}"]` : actif.id ? '#' + actif.id : null) : null;
        const pose = retour && actif.selectionStart != null ? actif.selectionStart : null;
        if (!champ.value.trim()) { vu = null; zone.innerHTML = ''; ok.disabled = true; ok.textContent = `Ajouter à la ${papier}`; return; }
        // (constat 170) `muet` : une liste de factures dont personne n'a dit les colonnes. L'avertissement se lit seul, sans pastille ni bilan qui diraient autre chose.
        const p = vu = plan(champ.value, o.donnees(), vue(), o.company(), choix), n = p.lignes.length, muet = p.registre.length > 0 && !p.champs.some(Boolean), etat = muet ? () => ['', ''] : etatDe(p);
        const ecart = p.annonce ? C.round3(p.annonce.montant - p.total) : 0, frais = p.lignes.filter(l => l.frais), homonymes = p.lignes.filter(l => l.homonymes), tauxInconnus = p.lignes.filter(l => l.tauxInconnu);
        const connus = new Set(p.lignes.filter(l => l.itemId).map(l => l.itemId)).size, ote = laisse(p);
        const bilan = !n ? 'Aucune ligne à lire : choisis ci-dessous la colonne de la désignation et celle du prix.'
          : `<b>${pl(n, 'ligne')}</b>${p.pieces > n ? ` · <span id="la-pieces">${h(o.pct(p.pieces))} ${h(C.uniteAccordee(p.pieces, p.unite || 'pièce'))}</span>` : ''} · <b>${argent(p.total)}</b> hors taxes${!p.annonce ? '' : Math.abs(ecart) <= 0.0005 ? ', comme le total écrit dans le tableau' : ` · <span class="warn-text">le tableau annonce ${argent(p.annonce.montant)}, soit ${argent(Math.abs(ecart))} ${ecart > 0 ? 'de plus' : 'de moins'} : compare les lignes avant d'ajouter</span>`}`;
        const cols = Array.from({ length: p.largeur }, (_, i) => i), ph = sesPhotos(p);
        const notes = [];
        if (p.avant.length) notes.push(`${p.avant.length > 1 ? `Les ${p.avant.length} rangées` : 'La rangée'} au-dessus ${p.titres.length ? 'des titres' : 'du tableau'} ${p.avant.length > 1 ? 'restent' : 'reste'} de côté.`);
        if (p.ignorees.length) notes.push(`<span id="la-ignorees">${p.ignorees.length > 1 ? 'Colonnes laissées' : 'Colonne laissée'} de côté : ${cites(p.ignorees, 6)}.</span>`);
        if (facture && p.commande && !o.objet) notes.push(`<span id="la-commande">« ${h(C.objetDeLaCommande(p.commande))} » devient l'objet de l'achat.</span>`);
        if (reference(p) && !o.objet) notes.push(`<span id="la-reference">« ${h(reference(p))} » devient la référence de la ${papier}.</span>`);
        if (p.cote.length) notes.push(`${pl(p.cote.length, 'rangée')} sans quantité ni prix : ${cites(p.cote.map(x => x.texte), 3)}.`);
        const repartir = facture && suivi && frais.length > 0 && p.lignes.some(l => vaEnStock(l, creer, suivre));
        if (frais.length && !facture) notes.push(`${cites(frais.map(x => x.label), 3)} : ${frais.length > 1 ? 'des frais, pas des articles. Ils entrent tels quels' : 'un frais, pas un article. Il entre tel quel'} sur la ${papier}.`);
        else if (frais.length && !repartir) notes.push(`Des frais entrent en charge, sans article : ${cites(frais.map(l => l.label), 3)}. Ils ne s'ajoutent pas au coût des articles.`);
        if (p.sansPrix) notes.push(`${pl(p.sansPrix, 'ligne')} sans prix : ${p.sansPrix > 1 ? 'elles entrent, leur prix reste' : 'elle entre, son prix reste'} à remplir sur la ${papier}.`);
        if (p.distingues && creer !== 'non') notes.push(`<span id="la-distincts">Le même nom pour plusieurs références : chacune entre dans le nom de son article.</span>`);
        if (homonymes.length) notes.push(`Plusieurs de tes articles portent ce nom : ${cites([...new Set(homonymes.map(l => l.label))], 3)}. ${homonymes.length > 1 ? 'Ces lignes entrent' : 'La ligne entre'} sans article, à choisir sur la ${papier}.`);
        if (tauxInconnus.length) notes.push(`TVA « ${h(tauxInconnus[0].tauxInconnu)} » : ce taux n'existe pas en Tunisie, SkanFact pose celui de l'article.`);
        const autre = p.devise && p.devise !== devise, muette = n > 0 && !!p.monnaieTue && C.normCurrency(piece.currency || base) === base;
        const plusieurs = p.registre.length > 1, registre = !p.registre.length ? '' : `<div class="warn-box imp-autre" id="la-registre">${p.ligneTitres
          ? `<b>Ce tableau semble porter plusieurs factures</b> : ${cites(p.registre, 3)} ${plusieurs ? 'changent' : 'change'} d'une ligne à l'autre, et tout entrerait dans celle-ci.`
          : `<b>Cette liste ressemble à plusieurs factures, pas aux lignes d'une seule</b> — ses titres : ${cites(p.registre, 4)}${p.registre.length > 4 ? '' : '.'}`} Achats › « Importer avec l'IA » lit une liste de factures.${muet
          ? `<br><span class="small">Ce sont bien les lignes de cette ${papier} ? Dis ci-dessous ce que contient chaque colonne.</span>` : ''}</div>`;
        zone.innerHTML = `${registre}${muet ? '' : `<p class="imp-bilan" id="la-bilan">${bilan}</p>`}
          ${autre ? `<div class="warn-box" id="la-devise"><b>Ce fichier est en ${h(nomDe(p.devise))}, ta ${papier} en ${h(nomDe(devise))}.</b> <button type="button" class="btn btn-sm" id="la-passer">Passer la ${papier} en ${h(nomDe(p.devise))}</button></div>` : ''}
          <div class="la-choix">${muette ? `<label class="field" id="la-monnaie-z">${lbl('Ce fichier ne dit pas sa monnaie : ses prix sont en', 'buy.currency')}<select id="la-monnaie">${C.CURRENCIES.map(d => `<option value="${d}"${d === devise ? ' selected' : ''}>${h(nomDe(d))}</option>`).join('')}</select></label>` : ''}
          ${devise !== base && (tauxManque || devise !== C.normCurrency(piece.currency || base)) ? `<label class="field" id="la-taux-z">${lbl(`Le cours du jour : 1 ${h(devise)} = combien de ${h(base)} ?`, 'buy.rate')}<input type="text" inputmode="decimal" data-montant id="la-taux" autocomplete="off" value="${h(taux ? String(taux).replace('.', ',') : '')}" placeholder="3,100">${C.noteDuCours(devise) ? `<small class="small muted">${h(C.noteDuCours(devise))}</small>` : ''}</label>` : ''}
          ${p.ecarts.length ? `<label class="field" id="la-selon-z">${lbl(`Sur ${pl(p.ecarts.length, 'ligne')}, quantité × prix ne donne pas le montant écrit (ligne ${p.ecarts[0].n} : ${h(p.ecarts[0].label.slice(0, 40))})`, 'buy.importEcart')}<select id="la-selon">
            <option value="prix"${p.selon === 'prix' ? ' selected' : ''}>Garder les prix écrits : ${argent(p.parPrix)}</option><option value="totaux"${p.selon === 'totaux' ? ' selected' : ''}>Garder les montants écrits : ${argent(p.parTotaux)}</option></select></label>` : ''}
          ${n && p.neufs.length && !o.catalogueFerme ? `<label class="field" id="la-creer-z">${lbl(`${p.neufs.length > 1 ? `${p.neufs.length} articles ne sont` : '1 article n\'est'} pas dans ton catalogue${connus ? ` (${connus} y ${connus > 1 ? 'sont' : 'est'} déjà)` : ''}`, 'buy.importArticles')}<select id="la-creer">
            ${[['stock', p.neufs.length > 1 ? 'Les créer, suivis en stock' : 'Le créer, suivi en stock'], ['sans', p.neufs.length > 1 ? 'Les créer, sans suivre leur stock' : 'Le créer, sans suivre son stock'], ['non', `Ne pas ${p.neufs.length > 1 ? 'les' : 'le'} créer : ${p.neufs.length > 1 ? 'de simples lignes' : 'une simple ligne'}`]].filter(x => x[0] !== 'stock' || suivi).map(([v, t]) => `<option value="${v}"${creer === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
          ${n && o.dejaLa ? `<label class="field" id="la-deja-z">${lbl(o.dejaLa > 1 ? `Les ${o.dejaLa} lignes déjà sur la ${papier}` : `La ligne déjà sur la ${papier}`, 'buy.import')}<select id="la-deja"><option value=""${ote ? '' : ' selected'}>${o.dejaLa > 1 ? 'Les garder' : 'La garder'}, et ajouter à la suite</option><option value="oui"${ote ? ' selected' : ''}>${o.dejaLa > 1 ? 'Les remplacer' : 'La remplacer'}</option></select></label>` : ''}</div>
          ${n && o.deLaCommande ? `<p class="small${ote ? ' muted' : ' warn-text'}" id="la-commande">${o.dejaLa > 1 ? `Les ${o.dejaLa} lignes déjà sur la facture viennent` : 'La ligne déjà sur la facture vient'} de la commande ${h(o.deLaCommande)} : ${ote ? 'celles du fichier prennent leur place, et la facture lui reste rattachée.' : 'les garder compterait la marchandise deux fois.'}</p>` : ''}
          ${n && memeMontant(p) ? `<p class="small${ote ? '' : ' warn-text'}" id="la-meme">${o.dejaLa > 1 ? `Les ${o.dejaLa} lignes déjà sur la ${papier} font` : `La ligne déjà sur la ${papier} fait`} le même montant que ce fichier : ${ote ? `${o.dejaLa > 1 ? 'elles laissent leur' : 'elle laisse sa'} place à celles-ci.` : `${o.dejaLa > 1 ? 'les garder' : 'la garder'} compterait la ${papier} deux fois.`}</p>`
            : n && memesArticles(p) ? `<p class="small${ote ? '' : ' warn-text'}" id="la-memes">${connus > 1 ? 'Ces articles sont' : 'Cet article est'} déjà sur la ${papier} : ${ote ? 'ses lignes laissent leur place à celles du fichier.' : 'garder ses lignes les commanderait deux fois.'}</p>` : ''}
          ${n && p.neufs.length ? (o.catalogueFerme ? `<p class="small" id="la-ferme">${pl(p.neufs.length, 'article')} de cette ${papier} ${p.neufs.length > 1 ? 'ne sont' : 'n\'est'} pas au catalogue. ${h(o.catalogueFerme)}</p>`
            : creer === 'non' ? '' : `<p class="small muted" id="la-neufs">${p.neufs.length > 1 ? 'Articles créés' : 'Article créé'} : ${cites(p.neufs.map(x => x.label), 3)}${p.neufs.length > 3 ? '' : '.'} ${p.neufs.length > 1 ? 'Leur' : 'Son'} prix de vente reste à donner, dans le Catalogue.</p>`) : n && connus ? `<p class="small muted" id="la-connus">${connus > 1 ? `Les ${connus} articles sont` : 'L\'article est'} déjà dans ton catalogue.</p>` : ''}
          ${suivi && p.aSuivre.length ? `<label class="check" id="la-suivre-z"><input type="checkbox" id="la-suivre"${suivre ? ' checked' : ''}> <span>${p.aSuivre.length > 1 ? `${p.aSuivre.length} articles de ton catalogue ne sont pas suivis en stock : les suivre à partir de cette ${papier}. Sans ça, leurs lignes restent` : `Un article de ton catalogue n'est pas suivi en stock : le suivre à partir de cette ${papier}. Sans ça, sa ligne reste`} en charge, sans stock ni coût de revient.</span></label>` : ''}
          ${repartir ? `<label class="check" id="la-fret-z"><input type="checkbox" id="la-fret"${fret ? ' checked' : ''}> <span>${cites(frais.map(l => l.label), 3)} (${argent(C.round3(frais.reduce((s, l) => s + Number(l.qty) * (Number(l.prix) || 0), 0)))}) : ${frais.length > 1 ? 'les' : 'le'} répartir dans le coût des articles. Sans ça, ${frais.length > 1 ? 'ils restent des charges' : 'il reste une charge'} à part.</span></label>` : ''}
          ${ph && n ? photos.bloc(ph, 'la-photos') : ''}
          <p class="small muted">Au-dessus de chaque colonne, ce qu'elle contient : change-le si SkanFact s'est trompé. Une colonne sur « Ignorer » n'entre pas.</p>
          <div class="scroll-x imp-cadre"><table class="mini imp-table" data-sans-cartes>
            <thead><tr><th class="imp-st-h">Ligne</th>${cols.map(i => `<th><select data-col="${i}" aria-label="Colonne ${i + 1}${p.titres[i] ? ` « ${h(p.titres[i])} »` : ''} : ce qu'elle contient"><option value="">— Ignorer —</option>${CHAMPS.map(c => `<option value="${c.k}"${p.champs[i] === c.k ? ' selected' : ''}>${h(c.label)}</option>`).join('')}</select>${p.titres[i] ? `<div class="small muted imp-titre">« ${h(p.titres[i])} »</div>` : ''}</th>`).join('')}</tr></thead>
            <tbody>${p.apercu.slice(0, APERCU).map(r => { const [cls, dit] = etat(r.n); return `<tr class="${cls === 'b-late' ? 'row-warn' : ''}"><td class="nw">${ph ? photos.vignette(r.n) : ''}<span class="small muted">${r.n}</span>${dit ? ` <span class="badge ${cls}">${dit}</span>` : ''}</td>${cols.map(i => `<td class="${p.champs[i] ? '' : 'imp-ignore'}" title="${h(r.c[i] || '')}">${h(r.c[i] || '')}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
          ${p.apercu.length > APERCU ? `<p class="small muted">… et ${pl(p.apercu.length - APERCU, 'autre rangée', 'autres rangées')}, lue${p.apercu.length - APERCU > 1 ? 's' : ''} de la même façon.</p>` : ''}
          ${p.refus.length ? `<div class="warn-box imp-refus" id="la-refus"><b>${pl(p.refus.length, 'ligne refusée', 'lignes refusées')} : ${p.refus.length > 1 ? 'elles n\'entrent' : 'elle n\'entre'} pas.</b><ul>${p.refus.map(x => `<li>Ligne ${x.ligne} (${h(x.texte)}) : ${h(x.motif)}.</li>`).join('')}</ul></div>` : ''}
          ${notes.length && !muet ? `<ul class="small muted imp-notes" id="la-notes">${notes.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}`;
        leBouton = () => { ok.disabled = !n || cherche; ok.textContent = cherche && lente ? 'Lecture des photos…' : n ? `Ajouter ${pl(n, 'ligne')}` : `Ajouter à la ${papier}`; };
        leBouton();
        $$('[data-col]', zone).forEach(s => { s.onchange = () => {
          // Une colonne de nombre n'a qu'une place : la choisir ailleurs libère l'ancienne. La désignation, elle, s'écrit en deux colonnes s'il le faut.
          const k = s.value, joint = (CHAMPS.find(c => c.k === k) || {}).joint;
          if (k === 'ref') choix.refPartout = true;
          choix.champs = p.champs.map(x => (k && !joint && x === k ? '' : x)); choix.champs[Number(s.dataset.col)] = k;
          delete choix.selon; dessiner();
        }; });
        const sur = (sel, geste) => { const el = $(sel, zone); if (el) el.onchange = () => { geste(el.value); dessiner(); }; };
        sur('#la-selon', v => { choix.selon = v; }); sur('#la-creer', v => { creer = v; }); sur('#la-deja', v => { remplacer = !!v; });
        const s = $('#la-suivre', zone); if (s) s.onchange = () => { suivre = s.checked; dessiner(); };
        const f = $('#la-fret', zone); if (f) f.onchange = () => { fret = f.checked; dessiner(); };
        if (ph) {
          photos.montrer(zone);
          const c = $('#la-photos', zone); if (c) c.onchange = () => { photos.mettre = c.checked; };
        }
        const m = $('#la-monnaie', zone); if (m) m.onchange = () => { devise = m.value; if (devise === base || Number(taux) === 1) taux = ''; dessiner(); const x = $('#la-taux', zone); if (x) x.focus(); };
        const t = $('#la-taux', zone); if (t) t.oninput = () => { taux = lireMontant(t.value) || ''; };
        const passer = $('#la-passer', zone); if (passer) passer.onclick = () => { devise = p.devise; if (Number(taux) === 1) taux = ''; delete choix.selon; dessiner(); const x = $('#la-taux', zone); if (x) x.focus(); };
        const la = retour && $(retour, zone); if (la) { la.focus(); if (pose != null) la.setSelectionRange(pose, pose); }
      };
      // Un fichier lu : la case du texte s'efface devant ce qu'on y a trouvé. « Coller un tableau à la place » la rend, vide.
      const source = fichierLu => { duFichier = fichierLu; ['#la-mode', '#la-form', '#la-modele-z'].forEach(s => { $(s, layer).hidden = fichierLu; }); $('#la-coller', layer).hidden = !fichierLu; };
      $('#la-coller', layer).onclick = () => { source(false); $('#la-feuille-z', layer).hidden = true; lireTexte('', ''); champ.focus(); };
      const lireTexte = (texte, dit, sesImages) => { champ.value = texte; choix = {}; photos = null; cherche = !!sesImages; lente = false; $('#la-lu', layer).textContent = dit || ''; dessiner(); };
      const refuser = motif => { vu = null; source(false); champ.value = ''; $('#la-lu', layer).textContent = ''; $('#la-feuille-z', layer).hidden = true; ok.disabled = true; zone.innerHTML = `<div class="warn-box" id="la-illisible" role="alert">${h(motif)}</div>`; };
      const ouvrir = async f => {
        let T, r;
        try { T = await window.SkanChargerTableur(); } catch (e) { return toast(o.plainError(e), true); }
        const lourd = T.tropLourd(f, `${facture ? 'la facture' : 'la liste'} d'un fournisseur`);
        if (lourd) return refuser(lourd);
        const octets = new Uint8Array(await f.arrayBuffer()), [a, b, c] = octets;
        if (!f.size) return refuser(`« ${f.name} » est vide : enregistre-le de nouveau depuis ton tableur, puis choisis-le.`);
        if ((a === 0x89 && b === 0x50) || (a === 0xff && b === 0xd8) || (a === 0x25 && b === 0x50 && c === 0x44)) return refuser(`« ${f.name} » est une image ou un PDF, pas un tableau. Demande le fichier Excel à ton fournisseur, ${facture ? 'ou joins le PDF à la facture et saisis en le regardant' : 'ou saisis en le regardant'}.`);
        // Plusieurs feuilles : chacune se lit, et celle qui porte les prix s'ouvre. Les autres restent à un choix.
        try { r = await lireFeuilles(T, octets, f.name); } catch (e) { return toast(o.plainError(e), true); }
        if (!r.ok) return refuser(r.motif);
        lu = { textes: r.textes, feuilles: r.feuilles };
        const rang = lu.textes.length > 1 ? meilleureFeuille(lu.textes, o.donnees(), vue(), o.company()) : 0, s = $('#la-feuille', layer);
        $('#la-feuille-z', layer).hidden = lu.textes.length < 2;
        s.innerHTML = lu.textes.map((_, i) => `<option value="${i}"${i === rang ? ' selected' : ''}>${h(lu.feuilles[i] || `Feuille ${i + 1}`)}</option>`).join('');
        const montrer = i => { lireTexte(lu.textes[i], `Lu dans « ${f.name} »`, true); void lirePhotos(f, i); };
        s.onchange = () => montrer(Number(s.value));
        source(true);
        montrer(rang);
      };
      let tete = '';
      champ.oninput = () => {
        const t = (champ.value.split(/\r?\n/)[0] || '').trim();
        if (t !== tete) { tete = t; choix = {}; }
        clearTimeout(minuteur); minuteur = setTimeout(dessiner, 120);
      };
      $('#la-modele', layer).onclick = e => o.telechargerLeModele(e.currentTarget, 'lignes', { titre: `Importer les lignes de la ${papier}` });
      $('#la-fichier', layer).onclick = () => {
        const i = document.createElement('input');
        i.type = 'file'; i.id = 'la-choisi'; i.hidden = true; i.accept = '.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt,text/csv,text/plain';
        i.addEventListener('change', () => { const f = i.files && i.files[0]; i.remove(); if (f) ouvrir(f); });
        i.addEventListener('cancel', () => i.remove());
        document.body.appendChild(i); i.click();
      };
      ok.onclick = async () => {
        // Le dernier caractère tapé a pu arriver après le dernier dessin : on relit ce qui est dans la case.
        clearTimeout(minuteur);
        const p = plan(champ.value, o.donnees(), vue(), o.company(), choix);
        if (!p.lignes.length) return;
        const r = construire(p, vue(), o.company(), o.fournisseur, creer, suivre, fret), ph = sesPhotos(p, r.lignes.map(l => l.itemId));
        // Les photos partent d'abord, la fenêtre encore ouverte : un article naît avec la sienne.
        envoi = !!(ph && ph.combien);
        const parties = envoi ? await photos.envoyer(ph, layer, ok) : null;
        if (envoi && !parties) return;
        envoi = false;
        if (o.poser({ ...r, photos: parties, remplacer: laisse(p), devise, taux, objet: C.objetDeLaCommande(p.commande), reference: reference(p) })) close();
      };
      if (o.fichier) ouvrir(o.fichier); else (doigt ? $('#la-fichier', layer) : champ).focus();
      // Fermer un fichier qu'on vient de lire ne perd rien : la question ne se pose que pour un tableau collé, ou des colonnes corrigées à la main.
      // Et jamais pendant que les photos partent : l'import finissait derrière elle, alors qu'on venait d'annuler.
    }, null, { garde: () => !envoi && !!vu && (!duFichier || !!choix.champs), perte: `Les lignes lues dans cette fenêtre n'entreront pas dans la ${papier}.` });
  }

  return { CHAMPS, plan, construire, lireNombre, lireTitre, prixDuMontant, meilleureFeuille, articlesDesLignes, reconnaitre, lireFeuilles, fenetre };
});
