// Le calcul d'une pièce d'achat lue par l'IA (1.390.387 ; docs/achats.md, « Le modèle lit, le code calcule » ; docs/leger.md, L21).
// Il servait dans core.js et partait avec la première ouverture de tout le monde ; il se charge avec la première lecture, et
// s'ajoute alors aux fonctions du moteur (`C.examenLecture`…). Le serveur le charge d'emblée.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const { decimalsFor, normCurrency, ocrToPurchase, purchaseTotals, round3, VAT_RATES } = C;

  // ---------- une pièce d'achat lue par l'IA, recalculée (1.390.387 ; docs/achats.md, « Le modèle lit, le code calcule ») ----------
  // Le modèle LIT la pièce ; ce fichier CALCULE et vérifie. Il sert à l'écran (chaque case tranchée se recalcule sans
  // réseau) et au serveur (`codeDeLEcran('lecture-piece.js')`) : une règle, pas deux. Tout est en entiers (millièmes) ; les faits lus
  // (`brut`) arrivent et repartent en texte (« 132.100 »), jamais corrigés.
  //
  // La règle. Les prix d'une pièce sont hors taxes OU toutes taxes comprises : on essaie les deux, et on garde ce qui retombe
  // sur TOUS les totaux que la pièce imprime (hors taxes, TVA, TVA de chaque taux, total TTC). L'écart admis pour choisir est
  // celui d'un arrondi : un demi-millime par ligne (un demi-centime en devise), plus, pour une quantité à deux décimales ou
  // plus (22,68 L), le demi-pas de sa dernière décimale fois le prix, vingt millimes au plus. Le total de l'achat, lui, se
  // compare au millime, NET À PAYER compris. Rien ne retombe : les montants se remplissent comme écrits, et le doute reste.
  // Un taux que la pièce n'écrit pas n'est jamais « lu » : il se propose, et se tranche.
  const lecEntier = (v, d) => {
    if (v == null) return null;
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v).trim().replace(/[\s\u00a0\u202f%]/g, '').replace(',', '.'));
    if (!m || (m[3] || '').length > d) return null;
    const n = BigInt(m[2] + (m[3] || '').padEnd(d, '0'));
    return m[1] ? -n : n;
  };
  const lecDiv = (a, b) => { const neg = a < 0n, x = neg ? -a : a, q = (2n * x + b) / (2n * b); return neg ? -q : q; };
  const lecAbs = x => (x < 0n ? -x : x);
  const lecSomme = xs => xs.reduce((a, b) => a + b, 0n);
  const lecTexte = (v, d) => { const s = lecAbs(v).toString().padStart(d + 1, '0'); return `${v < 0n ? '-' : ''}${s.slice(0, -d)}.${s.slice(-d)}`; };
  const lecCourt = (v, d) => lecTexte(v, d).replace(/\.?0+$/, '');
  const LEC_CENT = 100000n; // 100 %, un taux étant tenu au millième de pour-cent

  // Une lecture d'avant la 1.390.387 (déjà dans la pile « À vérifier ») n'a pas ses faits bruts : on les reprend de ce
  // qu'elle porte, pour qu'elle se recalcule comme une neuve.
  function brutDeLecture(r) {
    if (r && r.brut) return r.brut;
    const x = r || {};
    return { devise: x.currency || null, nature: x.kind === 'avoir' ? 'avoir' : '', prix: '', totalHT: x.totalHT, totalTVA: null, tvas: [], timbre: x.fees, fodec: null, remise: null, retenue: null, totalTTC: x.totalTTC, net: null,
      lignes: (Array.isArray(x.lines) ? x.lines : []).map(l => ({ label: l.label, qty: l.qty, prix: l.unitPrice, remise: null, taux: l.vatRate, total: null })) };
  }

  // Le calcul. Rend les lignes à enregistrer (hors taxes au millime, `ttc` quand le montant TTC de la ligne fait foi), le pied
  // lu, ce qui ne retombe pas (`ecarts`), et le taux à trancher s'il n'est pas écrit.
  function calculLecture(brut) {
    const b = brut || {};
    const devise = normCurrency(b.devise);
    const pas = decimalsFor(devise) === 3 ? 1n : 10n;
    const arr = (num, den) => lecDiv(num, den * pas) * pas;
    // Un avoir imprime parfois ses montants en négatif : la pièce s'enregistre en positif, c'est sa nature qui dit le sens.
    const signe = [b.totalTTC, b.net, b.totalHT].map(x => lecEntier(x, 3)).find(x => x != null && x !== 0n);
    const sens = signe != null && signe < 0n ? -1n : 1n;
    const M = x => { const v = lecEntier(x, 3); return v == null ? null : v * sens; };
    const pied = { ht: M(b.totalHT), tva: M(b.totalTVA), timbre: M(b.timbre), fodec: M(b.fodec), remise: M(b.remise), retenue: M(b.retenue), ttc: M(b.totalTTC), net: M(b.net) };
    const tvas = (Array.isArray(b.tvas) ? b.tvas : []).map(t => ({ taux: lecEntier(t && t.taux, 3), base: M(t && t.base), montant: M(t && t.montant) }))
      .filter(t => t.taux != null || t.montant != null);
    const tauxDuPied = [...new Set(tvas.filter(t => t.taux != null).map(t => t.taux))];
    // Le détail par taux fait le total de la TVA quand la pièce ne l'imprime pas elle-même.
    if (pied.tva == null && tvas.length && tvas.every(t => t.montant != null)) pied.tva = lecSomme(tvas.map(t => t.montant));
    const timbre = pied.timbre || 0n, fodec = pied.fodec || 0n;

    // Les lignes telles que lues. Sans aucune ligne lisible, le pied en tient lieu : une par taux, ou une seule.
    let lues = (Array.isArray(b.lignes) ? b.lignes : []).map(l => ({ label: l.label, q: lecEntier(l.qty, 3), qtxt: String(l.qty == null ? '' : l.qty).trim(), pu: lecEntier(l.prix, 6), remise: lecEntier(l.remise, 3) || 0n,
      tot: M(l.total), taux: lecEntier(l.taux, 3), choisi: !!l.tauxChoisi, src: 'ligne' }));
    if (sens < 0n) lues.forEach(l => { if (l.pu != null && l.pu < 0n) l.pu = -l.pu; else if (l.q != null && l.q < 0n) l.q = -l.q; });
    if (!lues.length) {
      const une = (tot, taux) => ({ label: b.objet || '', q: 1000n, qtxt: '1', pu: null, remise: 0n, tot, taux, choisi: false, src: 'ligne' });
      const bases = tvas.length && tvas.every(t => t.taux != null && t.base != null);
      if (bases) { lues = tvas.map(t => une(t.base, t.taux)); const reste = pied.ht == null ? 0n : pied.ht - lecSomme(tvas.map(t => t.base)); if (reste > 0n) lues.push(une(reste, 0n)); }
      else { const tot = pied.ht != null ? pied.ht : pied.ttc != null ? pied.ttc - timbre : pied.net != null ? pied.net - timbre : null; lues = tot == null ? [] : [une(tot, null)]; }
    }
    const sansTaux = lues.map((l, i) => (l.taux == null ? i : -1)).filter(i => i >= 0);
    const unTaux = tauxDuPied.length === 1 ? tauxDuPied[0] : null;
    const candidats = tauxDuPied.length ? [...new Set([0n, ...tauxDuPied])] : VAT_RATES.map(t => BigInt(t) * 1000n);

    // Le montant d'une ligne : celui qu'elle imprime quand il ne diffère de quantité × prix que d'un arrondi ; sinon, d'abord
    // quantité × prix, puis (seconde variante) le total imprimé, le prix étant alors recalculé.
    lues.forEach(l => {
      l.net = l.pu == null ? null : lecDiv(l.pu * (LEC_CENT - l.remise), LEC_CENT);
      l.calc = l.q == null || l.pu == null ? null : arr(l.q * l.pu * (LEC_CENT - l.remise), 100000000000n);
      const dec = (/[.,](\d+)$/.exec(l.qtxt) || ['', ''])[1].length;
      const t = dec >= 2 && l.net != null ? lecAbs(l.net) * 5n / (1000n * 10n ** BigInt(dec + 1)) + 1n : 0n;
      l.tolQ = t > 20n ? 20n : t;
      l.proche = l.tot != null && l.calc != null && lecAbs(l.tot - l.calc) <= pas + l.tolQ;
    });
    const montants = v => lues.map(l => (v === 'total' ? (l.tot != null ? l.tot : l.calc) : l.calc == null || l.proche ? l.tot : l.calc)).map(x => x || 0n);
    const n = BigInt(Math.max(1, lues.length)), demi = (n + 1n) / 2n;

    // La remise en pied se répartit sur les lignes au prorata (un achat n'a pas de remise globale).
    const avecRemise = (a, r) => {
      const s = lecSomme(a);
      if (!r || s <= 0n) return a;
      const parts = a.map(x => (r * x / s) / pas * pas);
      let d = r - lecSomme(parts);
      for (let i = 0; d > 0n && i < parts.length; i++) { parts[i] += pas; d -= pas; }
      return a.map((x, i) => x - parts[i]);
    };

    // Une hypothèse, essayée contre chaque total imprimé.
    const essai = h => {
      const taux = lues.map(l => (l.taux != null ? l.taux : h.tx));
      const a = avecRemise(montants(h.variante), h.remise ? pied.remise : 0n);
      const memes = [...new Set(taux)];
      if (h.fodec === 'ligne' && memes.length !== 1) return null;
      const par = new Map();
      a.forEach((x, i) => par.set(taux[i], (par.get(taux[i]) || 0n) + x));
      if (h.fodec === 'ligne') par.set(memes[0], par.get(memes[0]) + fodec);
      const tva = new Map(), ht = new Map();
      par.forEach((x, t) => { if (h.base === 'HT') { ht.set(t, x); tva.set(t, arr(x * t, LEC_CENT)); } else { const y = arr(x * LEC_CENT, LEC_CENT + t); ht.set(t, y); tva.set(t, x - y); } });
      const totHT = lecSomme([...ht.values()]), totTVA = lecSomme([...tva.values()]);
      const S = totHT + totTVA + (h.fodec === 'frais' ? fodec : 0n), ST = S + timbre;
      const tolQ = lecSomme(lues.map(l => (l.tot != null && (l.proche || h.variante === 'total') ? 0n : l.tolQ)));
      const tolH = pas * demi + tolQ, tolT = pas * (demi + 1n) + tolQ, tolS = tolH + tolT;
      const pres = (lu, vs, tol) => vs.some(v => lecAbs(lu - v) <= tol);
      const netLus = [ST, ST - (pied.retenue || 0n)];
      // Le « total hors taxes » de la pièce se lit après la remise, ou avant ; avec la FODEC, ou sans.
      const htVus = [totHT, h.fodec === 'ligne' ? totHT - fodec : totHT + fodec, ...(h.remise && h.base === 'HT' ? [totHT + pied.remise] : [])];
      const ok = {
        ht: pied.ht == null || pres(pied.ht, htVus, tolH),
        tva: pied.tva == null || pres(pied.tva, [totTVA], tolT),
        tvas: tvas.every(t => t.taux == null || ((t.montant == null || pres(t.montant, [tva.get(t.taux) || 0n], tolT)) && (t.base == null || pres(t.base, [ht.get(t.taux) || 0n, par.get(t.taux) || 0n], tolH)))),
        total: pied.ttc != null ? pres(pied.ttc, [ST, S], tolS) : pied.net != null ? pres(pied.net, netLus, tolS) : null,
      };
      return { ...h, taux, a, tva, totHT, totTVA, S, ST, ok, htVus, tout: ok.ht && ok.tva && ok.tvas && ok.total !== false && (ok.total === true || pied.ht != null || pied.tva != null) };
    };
    const essais = (variante, txs) => {
      const out = [];
      for (const remise of pied.remise ? [true, false] : [false]) for (const tx of txs) for (const base of ['HT', 'TTC'])
        for (const f of base === 'HT' && fodec > 0n ? ['frais', 'ligne'] : ['']) { const e = essai({ variante, remise, tx, base, fodec: f }); if (e) out.push(e); }
      return out;
    };
    const differe = lues.some(l => l.tot != null && l.calc != null && !l.proche);
    const txs = !sansTaux.length ? [0n] : unTaux != null ? [unTaux] : candidats;
    let tous = [], bons = [];
    for (const v of differe ? ['prix', 'total'] : ['prix']) { const e = essais(v, txs); tous = tous.concat(e); bons = e.filter(x => x.tout); if (bons.length) break; }
    const tranche = bons.length > 0;
    // Rien ne retombe partout (un montant lu de travers) : ce qui retombe sur le plus de montants imprimés, le total à payer
    // d'abord, sert à remplir, et l'écart se dit.
    const force = x => (x.ok.total === true ? 3 : 0) + (pied.ht != null && x.ok.ht ? 1 : 0) + (pied.tva != null && x.ok.tva ? 1 : 0);
    if (!bons.length) { const m = Math.max(0, ...tous.map(force)); bons = m ? tous.filter(x => force(x) === m) : []; }
    const ordreTx = x => (x.tx === 0n ? 0 : 1);
    const nul = bons.filter(x => x.totTVA === 0n);
    let choisie = null;
    if (nul.length) choisie = nul.find(x => x.base === 'HT') || nul[0];
    else if (bons.length) {
      const bases = [...new Set(bons.map(x => x.base))];
      const indice = b.prix === 'TTC' || b.prix === 'HT' ? b.prix : null;
      if (bases.length === 1 || indice) choisie = bons.filter(x => bases.length === 1 || x.base === indice).sort((x, y) => ordreTx(x) - ordreTx(y))[0] || null;
    }
    const connue = !!choisie;
    if (!choisie) choisie = essai({ variante: 'prix', remise: !!pied.remise, tx: unTaux != null ? unTaux : 19000n, base: b.prix === 'TTC' ? 'TTC' : 'HT', fodec: fodec > 0n && b.prix !== 'TTC' ? 'frais' : '' });
    const e = choisie, tombe = connue && e.ok.total === true;

    // Le total que l'achat doit faire : le TTC imprimé (plus le timbre, s'il est écrit à part), sinon le net à payer (et la
    // retenue qu'il déduit).
    const netPlein = pied.net == null ? null : pied.net + (pied.retenue && lecAbs(e.ST - pied.net) > lecAbs(e.ST - pied.net - pied.retenue) ? pied.retenue : 0n);
    // « Total TTC » s'écrit avec le timbre ou avant lui : le net à payer le dit, sinon le hors taxes et la TVA, sinon les lignes.
    const avecTimbre = x => lecAbs(pied.ttc - x - timbre) <= lecAbs(pied.ttc - x);
    const compris = pied.ttc == null || !timbre || (netPlein != null && (netPlein === pied.ttc || netPlein === pied.ttc + timbre) ? netPlein === pied.ttc
      : pied.ht != null && pied.tva != null ? avecTimbre(pied.ht + pied.tva + (lecAbs(pied.ttc - pied.ht - pied.tva - fodec) < lecAbs(pied.ttc - pied.ht - pied.tva) ? fodec : 0n)) : !connue || avecTimbre(e.S));
    const total = pied.ttc == null ? netPlein : compris ? pied.ttc : pied.ttc + timbre;

    // Les lignes à enregistrer. Le reste d'un arrondi va d'abord à la quantité à virgule qui l'explique, puis un millime par
    // ligne, les plus grosses d'abord, sans qu'aucune ne s'éloigne de son calcul de plus de `max` (le moteur en admet deux :
    // `tvaLigneAchat`).
    const k = e.a.length, taux = e.taux.slice(), a = e.a.slice();
    if (e.fodec === 'ligne') { a.push(fodec); taux.push(e.taux[0]); }
    const rangs = a.map((_, i) => i), auTaux = t => rangs.filter(i => taux[i] === t), taxees = rangs.filter(i => taux[i] > 0n);
    const absorber = (vals, cible) => {
      let d = cible - lecSomme(vals);
      rangs.forEach(i => { const m = lues[i] && lues[i].tot == null ? lues[i].tolQ : 0n, x = d > m ? m : d < -m ? -m : d; vals[i] += x; d -= x; });
      ajuster(vals, cible, rangs, vals.slice(), 1n);
    };
    const ajuster = (vals, cible, qui, calc, max) => {
      let d = cible - lecSomme(qui.map(i => vals[i]));
      const ordre = qui.slice().sort((i, j) => { const x = lecAbs(vals[i]), y = lecAbs(vals[j]); return x < y ? 1 : x > y ? -1 : i - j; });
      for (let bouge = true; d !== 0n && bouge;) {
        bouge = false;
        for (const i of ordre) { const x = d > 0n ? pas : -pas; if (d === 0n || lecAbs(vals[i] + x - calc[i]) > max * pas) continue; vals[i] += x; d -= x; bouge = true; }
      }
    };
    const imprimee = t => (connue && e.ok.tvas ? (tvas.find(x => x.taux === t && x.montant != null) || {}).montant : null);
    let ht, ttc;
    if (e.base === 'HT') {
      ht = a.slice();
      // Le hors taxes à atteindre : celui de la pièce ; à défaut, avec une quantité à virgule, celui que donne son total.
      const seul = tombe && [...new Set(taux)].length === 1 ? arr((total - timbre - (e.fodec === 'frais' ? fodec : 0n)) * LEC_CENT, LEC_CENT + taux[0]) : null;
      const vise = connue && pied.ht != null && e.ok.ht ? e.htVus.map(x => pied.ht + e.totHT - x).sort((x, y) => (lecAbs(x - e.totHT) < lecAbs(y - e.totHT) ? -1 : 1))[0]
        : seul != null && lues.some(l => l.tolQ > 0n && l.tot == null) ? seul : null;
      if (vise != null) absorber(ht, vise);
      const calc = ht.map((x, i) => arr(x * taux[i], LEC_CENT)), v = calc.slice();
      [...new Set(taux)].forEach(t => { const lu = t > 0n ? imprimee(t) : null; if (lu != null) ajuster(v, lu, auTaux(t), calc, 2n); });
      if (tombe) ajuster(v, total - timbre - (e.fodec === 'frais' ? fodec : 0n) - lecSomme(ht), taxees, calc, 2n);
      ttc = ht.map((x, i) => x + v[i]);
    } else {
      ttc = a.slice();
      if (tombe) absorber(ttc, total - timbre);
      const calc = ttc.map((x, i) => arr(x * LEC_CENT, LEC_CENT + taux[i]));
      ht = calc.slice();
      const vus = [...new Set(taux)].filter(t => t > 0n);
      vus.forEach(t => {
        const s = lecSomme(auTaux(t).map(i => ttc[i]));
        const lu = imprimee(t) != null ? imprimee(t) : connue && vus.length === 1 && pied.tva != null && e.ok.tva ? pied.tva : s - arr(s * LEC_CENT, LEC_CENT + t);
        ajuster(ht, s - lu, auTaux(t), calc, 1n);
      });
    }
    const nulle = connue && e.totTVA === 0n;
    const lignes = rangs.map(i => {
      const l = lues[i] || { label: 'FODEC', q: 1000n, net: null, calc: null, taux: null, src: 'pied' };
      // La quantité lue se garde ; sans elle, la ligne vaut un.
      const q = l.q != null && l.q !== 0n ? l.q : 1000n;
      const vaut = u => arr(q * u, 1000000n);
      let u = l.net != null && e.base === 'HT' ? l.net : null;
      if (u == null || vaut(u) !== ht[i]) u = lecDiv(ht[i] * 1000000n, q);
      const reel = vaut(u), v = arr(reel * taux[i], LEC_CENT);
      const inconnu = i < k && l.taux == null && unTaux == null;
      // Le TTC de la ligne fait foi (la pièce est en TTC, ou n'écrit aucune TVA) : changer le taux garde le total payé.
      const prixTtc = e.base === 'TTC' || (inconnu && nulle);
      const garde = prixTtc || (connue && ttc[i] !== reel + v && taux[i] > 0n && lecAbs(ttc[i] - reel - v) <= 2n);
      return { label: l.label, qty: lecCourt(q, 3), unitPrice: lecCourt(u, 6), vatRate: inconnu && !connue ? null : lecCourt(taux[i], 3),
        ...(garde ? { ttc: lecTexte(ttc[i], 3) } : {}), ...(prixTtc ? { ttcLu: true } : {}),
        // Ce que la pièce écrit pour cette ligne, quand ce n'est pas ce qui s'enregistre : l'écran l'explique.
        ...(e.base === 'TTC' && i < k ? { ecrit: { prix: l.net == null ? null : lecCourt(l.net, 6), total: lecTexte(ttc[i], 3) } } : {}),
        ...(e.variante === 'total' && l.tot != null && l.calc != null && !l.proche ? { recalculee: { prix: lecCourt(l.net, 6), total: lecTexte(l.tot, 3) } } : {}),
        tauxSrc: i >= k ? 'pied' : l.choisi ? 'choisi' : l.taux != null ? 'ligne' : unTaux != null ? 'pied' : 'absent' };
    });

    const P = x => (x == null ? null : lecTexte(x, 3));
    const lu = { devise, ht: P(pied.ht), tva: P(pied.tva), timbre: P(pied.timbre), fodec: P(pied.fodec), remise: P(pied.remise), retenue: P(pied.retenue), ttc: P(pied.ttc), net: P(pied.net), total: P(total),
      tvas: tvas.map(t => ({ taux: t.taux == null ? null : lecCourt(t.taux, 3), base: P(t.base), montant: P(t.montant) })) };
    const frais = timbre + (e.fodec === 'frais' ? fodec : 0n);
    const piece = { currency: devise, fees: Number(lecTexte(frais, 3)), lines: lignes.map(l => ({ qty: Number(l.qty), unitPrice: Number(l.unitPrice), vatRate: Number(l.vatRate == null ? 19 : l.vatRate), ...(l.ttc ? { ttcTicket: Number(l.ttc) } : {}) })) };
    const controle = controleLecture(piece, lu, {});
    // Le taux à trancher : la pièce ne l'écrit ni sur la ligne ni, seul, au pied (ou celui du pied ne retombe pas).
    const aTrancher = sansTaux.length && (unTaux == null || !tranche) ? { lignes: sansTaux, duPied: unTaux != null, parLigne: tauxDuPied.length > 1, nulle: nulle && !tvas.some(t => t.taux != null), candidats: candidats.map(t => lecCourt(t, 3)) } : null;
    return { base: connue ? (nulle ? 'HT' : e.base) : null, lignes, frais: P(frais), remise: !!(e.remise && pied.remise), fodec: e.fodec || (fodec > 0n ? 'compris' : ''), lu, taux: aTrancher, juste: controle.juste, ecarts: controle.ecarts, arrondi: controle.arrondi };
  }

  // Ce que la pièce imprime, face à ce que l'achat ferait. Le total et le net à payer au millime ; le hors taxes et la TVA à
  // l'arrondi des lignes près (un millime par ligne ; un centime en devise). `juste` : true quand tout retombe, total à payer
  // compris ; false dès qu'un montant diffère ; null quand la pièce n'a aucun total à payer lisible.
  // `arrondi` : ce qui reste du total quand il ne PEUT pas tomber au millime, et qui se dit au lieu de se demander : un prix
  // unitaire tenu à six décimales sur plus de 1 600 unités, ou une TVA au centime répartie sur des lignes en devise.
  function controleLecture(piece, lu, company) {
    const t = purchaseTotals({ ...piece, withholdingRate: 0 }, company || {});
    const L = lu || {}, nb = x => (x == null || x === '' ? null : Number(x));
    const pas = decimalsFor(normCurrency(L.devise || piece.currency)) === 3 ? 0.001 : 0.01;
    // Un prix unitaire est tenu à six décimales : sur une très grande quantité, son dernier chiffre vaut quelques millimes.
    const q = (piece.lines || []).reduce((s, l) => s + Math.abs(Number(l.qty) || 0), 0);
    const tol = Math.max(1, t.lines.length) * pas + Math.floor(q * 0.0005) * 0.001 + 0.0001;
    const pres = (a, xs, d) => xs.some(x => Math.abs(a - x) <= d);
    const ecarts = [], fodec = nb(L.fodec) || 0, retenue = nb(L.retenue) || 0;
    const total = nb(L.total), ht = nb(L.ht), tva = nb(L.tva), net = nb(L.net), ttc = nb(L.ttc);
    const admis = 0.0005 + (pas === 0.001 ? Math.floor(q * 0.0006) * 0.001 : Math.ceil(t.lines.length / 2) * 0.01);
    if (total != null && !pres(t.totalTTC, [total], admis)) ecarts.push({ quoi: 'total', lu: total, calcule: t.totalTTC });
    if (net != null && ttc != null && !pres(net, [t.totalTTC, round3(t.totalTTC - retenue)], admis) && !(ecarts.length && pres(net, [total, round3(total - retenue)], 0.0005))) ecarts.push({ quoi: 'net', lu: net, calcule: round3(t.totalTTC - retenue) });
    if (ht != null && !pres(ht, [t.totalHT, t.totalHT + fodec, t.totalHT - fodec, t.totalHT + (nb(L.remise) || 0)], tol)) ecarts.push({ quoi: 'ht', lu: ht, calcule: t.totalHT });
    if (tva != null && !pres(tva, [t.totalVAT], tol)) ecarts.push({ quoi: 'tva', lu: tva, calcule: t.totalVAT });
    else (L.tvas || []).forEach(x => {
      if (x.taux == null || x.montant == null) return;
      const v = (t.vatByRate[Number(x.taux)] || { vat: 0 }).vat;
      if (!pres(nb(x.montant), [v], tol)) ecarts.push({ quoi: 'taux', taux: x.taux, lu: nb(x.montant), calcule: v });
    });
    return { juste: ecarts.length ? false : total == null ? null : true, ecarts, totaux: t, arrondi: ecarts.length || total == null ? 0 : round3(t.totalTTC - total) };
  }

  // Un choix de la personne (un doute tranché) se pose sur les FAITS lus, puis tout se recalcule : jamais une ligne convertie
  // à la main. `choix` : { d0: '6', taux: '0', 'taux:2': '7', nature: 'facture' }. Le rang d'une ligne part de 0.
  function lectureTranchee(read, choix) {
    const c = choix || {}, r = JSON.parse(JSON.stringify(read || {}));
    const B = r.brut = brutDeLecture(r);
    const ligne = i => (i != null && B.lignes[i]) || null;
    const sansTaux = B.lignes.map((l, i) => (l.taux == null || l.taux === '' ? i : -1)).filter(i => i >= 0);
    (r.doutes || []).forEach((d, i) => {
      const v = c['d' + i];
      if (v == null) return;
      const l = ligne(d.ligne);
      if (d.champ === 'numero') r.number = v;
      else if (d.champ === 'date') r.date = v;
      else if (d.champ === 'echeance') r.dueDate = v;
      else if (d.champ === 'fournisseur') r.supplier = v;
      else if (d.champ === 'matricule') r.matricule = v;
      else if (d.champ === 'totalHT') B.totalHT = v;
      else if (d.champ === 'totalTVA') { B.totalTVA = v; if ((B.tvas || []).length === 1) B.tvas[0].montant = v; }
      else if (d.champ === 'totalTTC') { const pareil = B.net != null && (B.totalTTC == null || B.net === B.totalTTC); if (B.totalTTC != null || B.net == null) B.totalTTC = v; if (pareil) B.net = v; }
      else if (l && d.champ === 'totalLigne') l.total = v;
      else if (l && d.champ === 'tauxTva') Object.assign(l, { taux: v, tauxChoisi: true });
      // Une quantité ou un prix choisi refait le montant de la ligne : le total imprimé ne le contredit plus en silence.
      else if (l && d.champ === 'quantite') { l.qty = v; if (!ligneTient(l)) l.total = null; }
      else if (l && d.champ === 'prixUnitaire') { l.prix = v; if (!ligneTient(l)) l.total = null; }
    });
    sansTaux.forEach(i => { const v = c['taux:' + i] != null ? c['taux:' + i] : c.taux; if (v != null && (B.lignes[i].taux == null || B.lignes[i].taux === '')) Object.assign(B.lignes[i], { taux: v, tauxChoisi: true }); });
    if (c.nature != null) r.kind = c.nature === 'avoir' ? 'avoir' : 'facture';
    return r;
  }
  function ligneTient(l) {
    const t = lecEntier(l.total, 3), q = lecEntier(l.qty, 3), p = lecEntier(l.prix, 6);
    if (t == null || q == null || p == null) return true;
    return lecAbs(t - lecDiv(q * p * (LEC_CENT - (lecEntier(l.remise, 3) || 0n)), 100000000000n)) <= 10n;
  }

  // Tout ce que les écrans ont besoin de savoir d'une lecture, après les choix de la personne : l'achat qu'elle donne, le
  // calcul, et les cases à trancher (celles que l'IA hésite à lire, et celles que le calcul ne peut pas affirmer : un taux
  // que la pièce n'écrit pas, un avoir, un prix qui ne donne pas le total de sa ligne). UNE liste pour tous les écrans.
  const LEC_CHIFFRES = ['quantite', 'prixUnitaire', 'tauxTva', 'totalLigne', 'totalHT', 'totalTVA', 'totalTTC'];
  function examenLecture(read, choix, data, todayIso) {
    const c = choix || {}, avant = calculLecture(brutDeLecture(read));
    const lu = lectureTranchee(read, c), prep = ocrToPurchase(lu, data, todayIso), calcul = prep.calcul || calculLecture(brutDeLecture(lu));
    const avec = (cle, v) => calculLecture(brutDeLecture(lectureTranchee(read, { ...c, [cle]: v }))).juste;
    // Une valeur « tombe juste » si, elle choisie, tout retombe ; si aucune ne le fait, le calcul ne départage rien.
    const juger = (cle, vs) => { const j = vs.map(v => avec(cle, v)); return vs.map((valeur, i) => ({ valeur, juste: j.includes(true) ? j[i] === true : null })); };
    const doutes = [];
    (read.doutes || []).forEach((d, i) => {
      const cle = 'd' + i, vs = ((d && d.valeurs) || []).map(v => String(v && v.valeur != null ? v.valeur : v));
      if (!vs.length) return;
      const chiffre = LEC_CHIFFRES.includes(d.champ);
      const valeurs = chiffre ? juger(cle, vs) : vs.map(valeur => ({ valeur, juste: null }));
      // Une seule valeur, déjà lue : le calcul qui tombe juste la confirme ; sinon elle reste à regarder.
      if (chiffre && vs.length === 1 && calcul.juste === true) return;
      doutes.push({ ...d, cle, valeurs, choisi: c[cle] == null ? null : c[cle], source: 'ia' });
    });
    // Le taux seul au pied de la pièce ne se demande que tant que rien ne retombe (un total tranché peut suffire).
    if (avant.taux && !(avant.taux.duPied && !calcul.taux && c.taux == null)) {
      // Une ligne dont l'IA hésite déjà sur le taux a son doute à elle.
      const T = avant.taux, reste = T.lignes.filter(i => !(read.doutes || []).some(d => d.champ === 'tauxTva' && d.ligne === i));
      (T.parLigne ? reste.map(i => ['taux:' + i, [i]]) : reste.length ? [['taux', reste]] : []).forEach(([cle, lignes]) => {
        const propose = (calcul.lignes[lignes[0]] || {}).vatRate;
        doutes.push({ cle, champ: 'tauxTva', ligne: T.parLigne ? lignes[0] : null, lignes, valeurs: juger(cle, T.candidats), raison: '', zone: null, choisi: c[cle] == null ? null : c[cle], source: 'taux', nulle: T.nulle, propose: propose == null ? '19' : propose });
      });
    }
    calcul.lignes.forEach((l, i) => { if (l.recalculee) doutes.push({ cle: 'ligne:' + i, champ: 'prixUnitaire', ligne: i, valeurs: [{ valeur: l.unitPrice, juste: null }], raison: '', zone: null, choisi: c['ligne:' + i] == null ? null : c['ligne:' + i], source: 'ligne', recalculee: l.recalculee }); });
    if (read.kind === 'avoir' && read.moteur === 'ia') doutes.push({ cle: 'nature', champ: 'nature', ligne: null, valeurs: [{ valeur: 'avoir', juste: null }, { valeur: 'facture', juste: null }], raison: '', zone: null, choisi: c.nature == null ? null : c.nature, source: 'nature' });
    // Une case reste à revoir tant qu'elle n'est pas tranchée, ou tranchée sur une valeur qui ne tombe pas juste.
    doutes.forEach(d => { d.ouvert = d.choisi == null || (d.valeurs.find(v => v.valeur === d.choisi) || {}).juste === false; });
    return { lu, prep, calcul, doutes };
  }

  return Object.assign(C, C.brancherLecture({ brutDeLecture, calculLecture, controleLecture, lectureTranchee, examenLecture }));
});
