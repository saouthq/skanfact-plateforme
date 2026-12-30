// Le calcul d'une pièce d'achat lue par l'IA (1.390.387 ; docs/achats.md, « Le modèle lit, le code calcule » ; docs/leger.md, L21).
// Il servait dans core.js et partait avec la première ouverture de tout le monde ; il se charge avec la première lecture, et
// s'ajoute alors aux fonctions du moteur (`C.examenLecture`…). Le serveur le charge d'emblée.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const { arrondiDevise, CURRENCIES, decimalsFor, normCurrency, ocrToPurchase, purchaseTotals, round3, VAT_RATES } = C;

  // ---------- une pièce d'achat lue par l'IA, recalculée (1.390.387 ; docs/achats.md, « Le modèle lit, le code calcule ») ----------
  // Le modèle LIT la pièce ; ce fichier CALCULE et vérifie. Il sert à l'écran (chaque case tranchée se recalcule sans
  // réseau) et au serveur (`codeDeLEcran('lecture-piece.js')`) : une règle, pas deux. Tout est en entiers (millièmes) ; les faits lus
  // (`brut`) arrivent et repartent en texte (« 132.100 »), jamais corrigés.
  //
  // La règle. Les prix d'une pièce sont hors taxes OU toutes taxes comprises : on essaie les deux, et on garde ce qui retombe
  // sur TOUS les totaux que la pièce imprime (hors taxes, TVA, TVA de chaque taux, total TTC). L'écart admis pour choisir est
  // celui d'un arrondi QUI A PU SE FAIRE (1.390.390) : un demi-pas de la devise par ligne dont quantité × prix ne tombe pas
  // juste, rien pour une ligne exacte (un prix mal lu de cinq centimes passait pour un arrondi, et s'étalait sur les autres),
  // plus, pour une quantité à deux décimales ou plus (22,68 L), le demi-pas de sa dernière décimale fois le prix, vingt
  // millimes au plus ; la TVA, comptée par taux ou ligne par ligne, à un pas près. Le total de l'achat, lui, se compare au
  // millime, NET À PAYER compris. Rien ne retombe : les montants se remplissent comme écrits, et le doute reste.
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
  // (1.390.446) `tunisien` : la pièce porte un matricule d'ici (sept chiffres et une lettre) ; celui que la personne a tranché compte.
  const DICI = /^[0-9]{7}[A-Z]/;
  function brutEcrit(r) {
    if (r && r.brut) return r.matricule === undefined ? r.brut : { ...r.brut, tunisien: DICI.test(String(r.matricule || '').toUpperCase().replace(/[^0-9A-Z]/g, '')) };
    const x = r || {};
    return { devise: x.currency || null, nature: x.kind === 'avoir' ? 'avoir' : '', prix: '', totalHT: x.totalHT, totalTVA: null, tvas: [], timbre: x.fees, fodec: null, remise: null, retenue: null, totalTTC: x.totalTTC, net: null,
      lignes: (Array.isArray(x.lines) ? x.lines : []).map(l => ({ label: l.label, qty: l.qty, prix: l.unitPrice, remise: null, taux: l.vatRate, total: null })) };
  }
  // (1.390.390) Le timbre fiscal lu à la fois dans sa case ET comme une ligne ne se compte qu'une fois : la ligne s'écarte
  // (« Timbre fiscal », pour le montant de la case ; un carnet de timbres reste un article).
  function ligneDeTimbre(l, timbre) {
    const t = lecEntier(timbre, 3);
    if (!t || !l || !/^\W*(droits?\s+de\s+)?timbre(\s+fiscal)?\b/i.test(typeof l.label === 'string' ? l.label : '')) return false;
    const v = l.total != null ? lecEntier(l.total, 3) : lecDiv((lecEntier(l.qty, 3) || 0n) * (lecEntier(l.prix, 6) || 0n), 1000000n);
    return v != null && lecAbs(v) === lecAbs(t);
  }
  function brutDeLecture(r) {
    const B = brutEcrit(r), lignes = B.lignes || [], gardees = lignes.filter(l => !ligneDeTimbre(l, B.timbre));
    return gardees.length === lignes.length ? B : { ...B, lignes: gardees };
  }
  // La lecture sans sa ligne de timbre : les doutes des lignes suivantes remontent d'un rang (leur clé, elle, ne change pas).
  function lectureNette(r) {
    const B = brutEcrit(r), L = B.lignes || [], garde = L.map(l => !ligneDeTimbre(l, B.timbre));
    if (!garde.includes(false)) return r;
    const suit = d => (d.ligne == null || !L[d.ligne] ? d : garde[d.ligne] ? { ...d, ligne: garde.slice(0, d.ligne).filter(Boolean).length } : { ...d, ligne: null, valeurs: [] });
    return { ...r, brut: brutDeLecture(r), doutes: (r.doutes || []).map(suit) };
  }

  // Le calcul. Rend les lignes à enregistrer (hors taxes au millime, `ttc` quand le montant TTC de la ligne fait foi), le pied
  // lu, ce qui ne retombe pas (`ecarts`), et le taux à trancher s'il n'est pas écrit.
  function calculLecture(brut) {
    const b = brut || {};
    // (1.390.504) Une pièce lue quand on ne tenait pas encore sa monnaie (le yuan) la garde à part (`deviseInconnue`) : c'est la sienne, maintenant.
    const tenue = CURRENCIES.includes(b.deviseInconnue) ? b.deviseInconnue : '', devise = normCurrency(b.devise || tenue);
    const pas = 10n ** BigInt(3 - decimalsFor(devise));
    const arr = (num, den) => lecDiv(num, den * pas) * pas;
    // Un avoir imprime parfois ses montants en négatif : la pièce s'enregistre en positif, c'est sa nature qui dit le sens.
    // (1.390.390) Le signe se lit dans les totaux, sinon dans la TVA, sinon dans la somme des lignes ; une pièce négative est un
    // avoir à confirmer, quoi que l'IA en dise (`negatif` ; une régularisation dite « facture » entrait en dette positive). Les
    // lignes se retournent en bloc, leurs signes entre elles gardés, même quand l'avoir imprime ses totaux en positif.
    const lignesLues = (Array.isArray(b.lignes) ? b.lignes : []).map(l => ({ label: l.label, ref: l.ref, q: lecEntier(l.qty, 3), qtxt: String(l.qty == null ? '' : l.qty).trim(), pu: lecEntier(l.prix, 6), remise: lecEntier(l.remise, 3) || 0n,
      tot: lecEntier(l.total, 3), taux: lecEntier(l.taux, 3), choisi: !!l.tauxChoisi, src: 'ligne' }));
    const vautLu = l => { const x = l.q != null && l.pu != null ? lecDiv(l.q * l.pu, 1000000n) : 0n; return l.tot ? (x < 0n && l.tot > 0n ? -l.tot : l.tot) : x; };
    const somme = lecSomme(lignesLues.map(vautLu));
    const signe = [b.totalTTC, b.totalHT, b.totalTVA, ...(Array.isArray(b.tvas) ? b.tvas : []).map(t => t && t.montant), b.net].map(x => lecEntier(x, 3)).find(x => x != null && x !== 0n);
    const sens = (signe != null ? signe : somme) < 0n ? -1n : 1n;
    if (somme < 0n && (sens < 0n || b.nature === 'avoir')) lignesLues.forEach(l => {
      const s = vautLu(l) < 0n ? 1n : -1n;
      Object.assign(l, { tot: l.tot == null ? null : s * lecAbs(l.tot), q: l.q == null ? null : s * lecAbs(l.q), pu: l.pu == null ? null : lecAbs(l.pu) });
    });
    const M = x => { const v = lecEntier(x, 3); return v == null ? null : v * sens; };
    const positif = x => (x == null ? null : lecAbs(x)); // une remise ou une retenue s'imprime souvent « -10,000 »
    const pied = { ht: M(b.totalHT), tva: M(b.totalTVA), timbre: M(b.timbre), fodec: M(b.fodec), remise: positif(M(b.remise)), retenue: positif(M(b.retenue)), ttc: M(b.totalTTC), net: M(b.net) };
    const tvas = (Array.isArray(b.tvas) ? b.tvas : []).map(t => ({ taux: lecEntier(t && t.taux, 3), base: M(t && t.base), montant: M(t && t.montant) }))
      .filter(t => t.taux != null || t.montant != null);
    const tauxDuPied = [...new Set(tvas.filter(t => t.taux != null).map(t => t.taux))];
    // Le détail par taux fait le total de la TVA quand la pièce ne l'imprime pas elle-même.
    if (pied.tva == null && tvas.length && tvas.every(t => t.montant != null)) pied.tva = lecSomme(tvas.map(t => t.montant));
    const timbre = pied.timbre || 0n, fodec = pied.fodec || 0n;

    // Les lignes telles que lues. Sans aucune ligne lisible, le pied en tient lieu : une par taux, ou une seule.
    let lues = lignesLues;
    if (!lues.length) {
      const une = (tot, taux) => ({ label: b.objet || '', q: 1000n, qtxt: '1', pu: null, remise: 0n, tot, taux, choisi: false, src: 'pied' });
      const bases = tvas.length && tvas.every(t => t.taux != null && t.base != null);
      if (bases) { lues = tvas.map(t => une(t.base, t.taux)); const reste = pied.ht == null ? 0n : pied.ht - lecSomme(tvas.map(t => t.base)); if (reste > 0n) lues.push(une(reste, 0n)); }
      else { const tot = pied.ht != null ? pied.ht : pied.ttc != null ? pied.ttc - timbre : pied.net != null ? pied.net - timbre : null; lues = tot == null ? [] : [une(tot, null)]; }
    }
    // (1.390.446, l'essai d'un importateur : « TVA à trancher » sur cent vingt lignes, 0 % proposé) Une facture en devise, sans matricule
    // d'ici et sans un mot de TVA, vient de l'étranger : elle n'en porte pas (celle des marchandises se paie à la douane). C'est 0 %, sans rien demander.
    const etranger = (devise !== 'DT' || !!b.deviseInconnue) && !b.tunisien && !timbre && !fodec && !tauxDuPied.length && !pied.tva && !lues.some(l => l.taux > 0n) && lues.some(l => l.taux == null);
    if (etranger) lues.forEach(l => { if (l.taux == null) Object.assign(l, { taux: 0n, etranger: true }); });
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
      // (1.390.390) Rien ne s'est arrondi sur cette ligne : quantité × prix tombe juste (et c'est ce qu'elle imprime), ou bien
      // elle n'écrit que son montant.
      l.exacte = l.calc != null ? l.q * l.pu * (LEC_CENT - l.remise) === l.calc * 100000000000n && (l.tot == null || l.tot === l.calc) : l.src === 'ligne';
    });
    const montants = v => lues.map(l => (v === 'total' ? (l.tot != null ? l.tot : l.calc) : l.calc == null || l.proche ? l.tot : l.calc)).map(x => x || 0n);
    const n = BigInt(Math.max(1, lues.length));
    // L'écart admis sur la somme des lignes : un demi-pas par ligne arrondie, et ce qu'explique une quantité à virgule.
    const margeLignes = v => pas * ((BigInt(lues.filter(l => !l.exacte).length) + 1n) / 2n) + lecSomme(lues.map(l => (l.tot != null && (l.proche || v === 'total') ? 0n : l.tolQ)));

    // La remise en pied se répartit sur les lignes au prorata (un achat n'a pas de remise globale).
    const avecRemise = (a, r) => {
      const s = lecSomme(a);
      if (!r || s <= 0n) return a;
      const parts = a.map(x => (r * x / s) / pas * pas);
      let d = r - lecSomme(parts);
      for (let i = 0; d > 0n && i < parts.length; i++) { parts[i] += pas; d -= pas; }
      return a.map((x, i) => x - parts[i]);
    };

    // (1.390.390) Un seul taux au pied, et sa base ne couvre pas la pièce : des lignes en sont exonérées. La base imprimée désigne
    // les lignes taxées : celles dont la somme la fait (seize lignes au plus), les autres à 0 %.
    const auPied = unTaux > 0n ? tvas.find(t => t.taux === unTaux && t.base != null) : null;
    const dejaLu = pied.ttc != null ? pied.ttc : pied.net;
    const plein = !auPied ? null : pied.ht != null ? pied.ht : dejaLu != null && auPied.montant != null ? dejaLu - timbre - auPied.montant : null;
    const enPartie = sansTaux.length > 0 && plein != null && auPied.base < plein - pas;
    const designees = h => {
      if (sansTaux.length > 16) return null;
      const a = avecRemise(montants(h.variante), h.remise ? pied.remise : 0n);
      let cible = auPied.base - (h.fodec === 'ligne' ? fodec : 0n) + (h.base === 'TTC' ? (auPied.montant != null ? auPied.montant : arr(auPied.base * unTaux, LEC_CENT)) : 0n);
      lues.forEach((l, i) => { if (l.taux === unTaux) cible -= a[i]; });
      const x = sansTaux.map(i => Number(a[i])), c = Number(cible), tol = Number(margeLignes(h.variante) + (h.base === 'TTC' ? pas : 0n));
      // Chaque ensemble de lignes, une ligne changée à la fois (code de Gray) : sa somme se suit sans se refaire.
      let ens = 0, s = 0, mieux = null, ecart = tol + 1;
      for (let g = 0; g < 2 ** x.length; g++) {
        if (g) { const k = 31 - Math.clz32(g & -g); ens ^= 1 << k; s += ens & (1 << k) ? x[k] : -x[k]; }
        if (Math.abs(s - c) < ecart) { ecart = Math.abs(s - c); mieux = ens; }
      }
      return mieux == null ? null : lues.map((l, i) => (l.taux != null ? l.taux : mieux & (1 << sansTaux.indexOf(i)) ? unTaux : 0n));
    };

    // Une hypothèse, essayée contre chaque total imprimé. La TVA d'une pièce se compte par taux, ou ligne par ligne : les deux
    // comptes (`ht` et `tva`, `htL` et `tvaL`) bornent ce qu'elle peut imprimer, à un pas près.
    const essai = h => {
      const taux = h.par ? designees(h) : lues.map(l => (l.taux != null ? l.taux : h.tx));
      if (!taux || (h.fodec === 'ligne' && !taux.includes(h.tf))) return null;
      const a = avecRemise(montants(h.variante), h.remise ? pied.remise : 0n);
      const par = new Map(), parL = new Map(), plus = (m, t, x) => m.set(t, (m.get(t) || 0n) + x);
      const uneL = (x, t) => (h.base === 'HT' ? arr(x * t, LEC_CENT) : arr(x * LEC_CENT, LEC_CENT + t));
      a.forEach((x, i) => { plus(par, taux[i], x); plus(parL, taux[i], uneL(x, taux[i])); });
      if (h.fodec === 'ligne') { plus(par, h.tf, fodec); plus(parL, h.tf, uneL(fodec, h.tf)); }
      const tva = new Map(), ht = new Map(), tvaL = new Map(), htL = new Map();
      par.forEach((x, t) => {
        const u = uneL(x, t), v = parL.get(t);
        if (h.base === 'HT') { ht.set(t, x); htL.set(t, x); tva.set(t, u); tvaL.set(t, v); } else { ht.set(t, u); htL.set(t, v); tva.set(t, x - u); tvaL.set(t, x - v); }
      });
      const tout = m => lecSomme([...m.values()]), totHT = tout(ht), totTVA = tout(tva), dHT = tout(htL) - totHT, dTVA = tout(tvaL) - totTVA;
      const S = totHT + totTVA + (h.fodec === 'frais' ? fodec : 0n), ST = S + timbre;
      const taxes = BigInt([...par.keys()].filter(t => t > 0n).length), tolL = margeLignes(h.variante), ttc = h.base === 'TTC';
      const tolR = h.remise ? pas * n : 0n, tolV = taxes ? tolL + pas * taxes + tolR : 0n, tolS = ttc ? tolL : tolL + pas * taxes;
      const entre = (lu, v, d, tol) => lu >= (d < 0n ? v + d : v) - tol && lu <= (d > 0n ? v + d : v) + tol;
      // Le « total hors taxes » de la pièce se lit après la remise, ou avant ; avec la FODEC, ou sans.
      const htVus = [totHT, h.fodec === 'ligne' ? totHT - fodec : totHT + fodec, ...(h.remise && !ttc ? [totHT + pied.remise] : [])];
      const duTaux = (m, mL, t) => [m.get(t) || 0n, (mL.get(t) || 0n) - (m.get(t) || 0n)];
      const ok = {
        ht: pied.ht == null || htVus.some(v => entre(pied.ht, v, dHT, tolL + (ttc ? pas * taxes : 0n))),
        tva: pied.tva == null || entre(pied.tva, totTVA, dTVA, tolV),
        tvas: tvas.every(t => t.taux == null || ((t.montant == null || entre(t.montant, ...duTaux(tva, tvaL, t.taux), t.taux > 0n ? tolL + pas + tolR : 0n))
          && (t.base == null || entre(t.base, ...duTaux(ht, htL, t.taux), tolL + tolR + (ttc ? pas : 0n)) || entre(t.base, par.get(t.taux) || 0n, 0n, tolL + tolR)))),
        total: pied.ttc != null ? [ST, S].some(v => entre(pied.ttc, v, dHT + dTVA, tolS)) : pied.net != null ? [ST, ST - (pied.retenue || 0n)].some(v => entre(pied.net, v, dHT + dTVA, tolS)) : null,
      };
      return { ...h, taux, a, totHT, totTVA, S, ST, ok, htVus, vaut: x => entre(x, ST, dHT + dTVA, tolS), tout: ok.ht && ok.tva && ok.tvas && ok.total !== false && (ok.total === true || pied.ht != null || pied.tva != null) };
    };
    // La FODEC s'ajoute au pied (« frais »), ou entre dans la base de la TVA (« ligne ») ; avec plusieurs taux, dans celle du taux
    // que la pièce imprime : chacun s'essaie (1.390.390).
    const fodecs = base => (base === 'HT' && fodec > 0n ? [['frais'], ...[...new Set([...lues.map(l => l.taux), ...tauxDuPied, ...(sansTaux.length ? candidats : [])])].filter(t => t != null).map(t => ['ligne', t])] : [['']]);
    const essais = (variante, txs) => {
      const out = [];
      for (const remise of pied.remise ? [true, false] : [false]) for (const tx of txs) for (const base of ['HT', 'TTC'])
        for (const [f, tf] of fodecs(base)) { const e = essai({ variante, remise, ...tx, base, fodec: f, tf }); if (e) out.push(e); }
      return out;
    };
    const differe = lues.some(l => l.tot != null && l.calc != null && !l.proche);
    const txs = (!sansTaux.length ? [0n] : unTaux != null ? [unTaux] : candidats).map(tx => ({ tx }));
    let tous = [], bons = [], partiel = false;
    for (const v of differe ? ['prix', 'total'] : ['prix']) {
      for (const par of enPartie ? [false, true] : [false]) { const e = essais(v, par ? [{ tx: unTaux, par }] : txs); tous = tous.concat(e); bons = e.filter(x => x.tout); if (bons.length) { partiel = par; break; } }
      if (bons.length) break;
    }
    const tranche = bons.length > 0;
    if (!tranche && enPartie) partiel = true;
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
    const e = choisie;

    // Le total que l'achat doit faire : le TTC imprimé (plus le timbre, s'il est écrit à part), sinon le net à payer (et la
    // retenue qu'il déduit).
    const netPlein = pied.net == null ? null : pied.net + (pied.retenue && lecAbs(e.ST - pied.net) > lecAbs(e.ST - pied.net - pied.retenue) ? pied.retenue : 0n);
    // « Total TTC » s'écrit avec le timbre, ou avant lui. (1.390.390) Avant lui, la pièce le PROUVE : son net à payer, ou son hors
    // taxes et sa TVA qui font ce TTC. Sinon le TTC imprimé reste le total, et l'écart du timbre se dit : ajouté sur la foi des
    // seules lignes, un timbre déjà compté dans l'une d'elles donnait un total que la pièce n'écrit nulle part, « juste ».
    const sommes = pied.ht == null || pied.tva == null ? [] : [0n, fodec, -(pied.remise || 0n), fodec - (pied.remise || 0n)].map(x => pied.ht + pied.tva + x);
    const tombeSur = x => sommes.some(s => lecAbs(pied.ttc - s - x) <= 2n * pas);
    const aPart = pied.ttc != null && timbre !== 0n && (netPlein != null && (netPlein === pied.ttc || netPlein === pied.ttc + timbre) ? netPlein !== pied.ttc
      : tranche && sommes.length ? lecAbs(pied.ttc - e.S - timbre) > lecAbs(pied.ttc - e.S) : tombeSur(0n) && !tombeSur(timbre));
    const total = pied.ttc == null ? netPlein : aPart ? pied.ttc + timbre : pied.ttc;
    const tombe = connue && total != null && e.vaut(total);

    // Les lignes à enregistrer. Le reste d'un arrondi va d'abord à la quantité à virgule qui l'explique, puis un millime par
    // ligne, les plus grosses d'abord, sans qu'aucune ne s'éloigne de son calcul de plus de `max` (le moteur en admet deux :
    // `tvaLigneAchat`). (1.390.390) Une ligne exacte ne prend jamais le reste d'une autre ; une ligne négative (un bon de
    // réduction), dont le moteur ne tient pas le TTC, laisse le sien aux lignes positives.
    const k = e.a.length, taux = e.taux.slice(), a = e.a.slice();
    if (e.fodec === 'ligne') { a.push(fodec); taux.push(e.tf); }
    const rangs = a.map((_, i) => i), auTaux = t => rangs.filter(i => taux[i] === t), taxees = rangs.filter(i => taux[i] > 0n);
    const absorber = (vals, cible) => {
      let d = cible - lecSomme(vals);
      rangs.forEach(i => { const m = lues[i] && lues[i].tot == null ? lues[i].tolQ : 0n, x = d > m ? m : d < -m ? -m : d; vals[i] += x; d -= x; });
      ajuster(vals, cible, rangs, vals.slice(), 1n, rangs.filter(i => lues[i] && !lues[i].exacte));
    };
    const ajuster = (vals, cible, qui, calc, max, portent) => {
      let d = cible - lecSomme(qui.map(i => vals[i]));
      const positives = qui.filter(i => a[i] > 0n);
      const ordre = (portent || (positives.length ? positives : qui)).slice().sort((i, j) => { const x = lecAbs(vals[i]), y = lecAbs(vals[j]); return x < y ? 1 : x > y ? -1 : i - j; });
      // Un reste se répartit à la plus petite unité de la monnaie. Ce qui est en dessous (des centimes d'euro imprimés au millième) ne se répartit pas : l'écart le dit.
      for (let bouge = true; bouge && lecAbs(d) >= pas;) {
        bouge = false;
        for (const i of ordre) { const x = d > 0n ? pas : -pas; if (lecAbs(d) < pas || lecAbs(vals[i] + x - calc[i]) > max * pas) continue; vals[i] += x; d -= x; bouge = true; }
      }
    };
    const imprimee = t => (connue && e.ok.tvas ? (tvas.find(x => x.taux === t && x.montant != null) || {}).montant : null);
    let ht, ttc, ecrits = [];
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
      ecrits = ttc.slice();
      vus.forEach(t => {
        const moteur = ht.map(x => x + arr(x * t, LEC_CENT)), perdu = lecSomme(auTaux(t).filter(i => ttc[i] < 0n).map(i => ttc[i] - moteur[i]));
        if (perdu) ajuster(ttc, lecSomme(auTaux(t).map(i => ttc[i])) + perdu, auTaux(t), moteur, 2n);
      });
    }
    const nulle = connue && e.totTVA === 0n, nonEcrit = unTaux == null || partiel;
    const lignes = rangs.map(i => {
      const l = lues[i] || { label: 'FODEC', q: 1000n, net: null, calc: null, taux: null, src: 'pied' };
      // La quantité lue se garde ; sans elle, la ligne vaut un.
      const q = l.q != null && l.q !== 0n ? l.q : 1000n;
      const vaut = u => arr(q * u, 1000000n);
      let u = l.net != null && e.base === 'HT' ? l.net : null;
      if (u == null || vaut(u) !== ht[i]) u = lecDiv(ht[i] * 1000000n, q);
      const reel = vaut(u), v = arr(reel * taux[i], LEC_CENT);
      const inconnu = i < k && l.taux == null && nonEcrit;
      // Le TTC de la ligne fait foi (la pièce est en TTC, ou n'écrit aucune TVA) : changer le taux garde le total payé.
      const prixTtc = e.base === 'TTC' || (inconnu && nulle);
      const garde = prixTtc || (connue && ttc[i] !== reel + v && taux[i] > 0n && lecAbs(ttc[i] - reel - v) <= 2n);
      return { label: l.label, ...(l.ref ? { ref: l.ref } : {}), qty: lecCourt(q, 3), unitPrice: lecCourt(u, 6), vatRate: inconnu && !connue ? null : lecCourt(taux[i], 3),
        ...(garde ? { ttc: lecTexte(ttc[i], 3) } : {}), ...(prixTtc ? { ttcLu: true } : {}),
        // Ce que la pièce écrit pour cette ligne, quand ce n'est pas ce qui s'enregistre : l'écran l'explique.
        ...(e.base === 'TTC' && i < k ? { ecrit: { prix: l.net == null ? null : lecCourt(l.net, 6), total: lecTexte(ecrits[i], 3) } } : {}),
        ...(e.variante === 'total' && l.tot != null && l.calc != null && !l.proche ? { recalculee: { prix: lecCourt(l.net, 6), total: lecTexte(l.tot, 3) } } : {}),
        tauxSrc: i >= k ? 'pied' : l.choisi ? 'choisi' : l.etranger ? 'etranger' : l.taux != null ? 'ligne' : nonEcrit ? 'absent' : 'pied' };
    });

    const P = x => (x == null ? null : lecTexte(x, 3));
    const lu = { devise, ht: P(pied.ht), tva: P(pied.tva), timbre: P(pied.timbre), fodec: P(pied.fodec), remise: P(pied.remise), retenue: P(pied.retenue), ttc: P(pied.ttc), net: P(pied.net), total: P(total),
      tvas: tvas.map(t => ({ taux: t.taux == null ? null : lecCourt(t.taux, 3), base: P(t.base), montant: P(t.montant) })) };
    const frais = timbre + (e.fodec === 'frais' ? fodec : 0n);
    const piece = { currency: devise, fees: Number(lecTexte(frais, 3)), lines: lignes.map(l => ({ qty: Number(l.qty), unitPrice: Number(l.unitPrice), vatRate: Number(l.vatRate == null ? 19 : l.vatRate), ...(l.ttc ? { ttcTicket: Number(l.ttc) } : {}), ...(l.ttcLu ? { ttcLu: true } : {}) })) };
    const controle = controleLecture(piece, lu, {});
    // Le taux à trancher : la pièce ne l'écrit ni sur la ligne ni, seul, au pied (ou celui du pied ne retombe pas, ou il ne
    // couvre qu'une partie de la pièce : chaque ligne se tranche). `auPied` : ce que le pied, lui, écrit.
    const aTrancher = sansTaux.length && (nonEcrit || !tranche) ? { lignes: sansTaux, duPied: unTaux != null && !partiel, parLigne: tauxDuPied.length > 1 || partiel, auPied: tauxDuPied.filter(t => t > 0n).map(t => lecCourt(t, 3)), nulle: nulle && !tvas.some(t => t.taux != null), candidats: candidats.map(t => lecCourt(t, 3)) } : null;
    return { base: connue ? (nulle ? 'HT' : e.base) : null, lignes, frais: P(frais), remise: !!(e.remise && pied.remise), fodec: e.fodec || (fodec > 0n ? 'compris' : ''), lu, taux: aTrancher, etranger, deviseInconnue: tenue ? '' : b.deviseInconnue || '', negatif: sens < 0n, juste: controle.juste, ecarts: controle.ecarts, arrondi: controle.arrondi };
  }

  // Ce que la pièce imprime, face à ce que l'achat ferait. Le total et le net à payer au millime ; le hors taxes et la TVA à
  // l'arrondi près des lignes qui s'arrondissent (1.390.390 : dix lignes exactes n'en ont aucun). `juste` : true quand tout
  // retombe, total à payer compris ; false dès qu'un montant diffère ; null quand la pièce n'a aucun total à payer lisible.
  // `arrondi` : ce qui reste du total quand il ne PEUT pas tomber au millime, et qui se dit au lieu de se demander : un prix
  // unitaire tenu à six décimales sur plus de 1 600 unités, ou une TVA en devise, au centime par ligne ici, par taux sur la pièce.
  function controleLecture(piece, lu, company) {
    const t = purchaseTotals({ ...piece, withholdingRate: 0 }, company || {});
    const L = lu || {}, nb = x => (x == null || x === '' ? null : Number(x));
    const devise = normCurrency(L.devise || piece.currency), pas = 1 / 10 ** decimalsFor(devise), rd = arrondiDevise(devise);
    // Un prix unitaire est tenu à six décimales : sur une très grande quantité, son dernier chiffre vaut quelques millimes.
    let q = 0, arrondies = 0;
    // Le même achat, sa TVA comptée par taux (sur la somme des lignes) au lieu de ligne par ligne.
    const parTaux = new Map();
    t.lines.forEach(l => {
      const x = parTaux.get(l.vatRate) || { ht: 0, ttc: 0 }, enTtc = !!l.ttcLu && l.ttcTicket != null && l.vatRate > 0 && Math.abs(l.ttc - Number(l.ttcTicket)) <= 2 * pas + 1e-6; // changée depuis, une ligne n'a plus son TTC d'avant
      if (Math.abs(l.unitPrice * 1e5 - Math.round(l.unitPrice * 1e5)) > 1e-3) q += Math.abs(l.qty);
      if (enTtc || Math.abs(l.qty * l.unitPrice - l.ht) > 1e-9) arrondies++;
      if (enTtc) x.ttc += Number(l.ttcTicket); else x.ht += l.ht;
      parTaux.set(l.vatRate, x);
    });
    const G = {}, G0 = { ht: 0, tva: 0 };
    parTaux.forEach((x, r) => { const y = rd(x.ttc / (1 + r / 100)), v = round3(rd(x.ht * r / 100) + x.ttc - y); G[r] = v; G0.ht = round3(G0.ht + x.ht + y); G0.tva = round3(G0.tva + v); });
    const taxes = [...parTaux.keys()].filter(r => r > 0).length, remise = nb(L.remise) || 0;
    const gros = Math.floor(q * 0.0005) * 0.001 + 0.0001, demi = pas * Math.ceil(arrondies / 2), tolT = taxes ? demi + pas * taxes + (remise ? pas * t.lines.length : 0) + gros : 0.0001;
    const pres = (a, xs, d) => xs.some(x => Math.abs(a - x) <= d), entre = (a, x, y, d) => a >= Math.min(x, y) - d && a <= Math.max(x, y) + d;
    const ecarts = [], fodec = nb(L.fodec) || 0, retenue = nb(L.retenue) || 0, timbre = nb(L.timbre) || 0;
    const total = nb(L.total), ht = nb(L.ht), tva = nb(L.tva), net = nb(L.net), ttc = nb(L.ttc);
    const totaux = pas === 0.001 ? [t.totalTTC] : [t.totalTTC, round3(G0.ht + G0.tva + t.fees)];
    const admis = 0.0005 + (pas === 0.001 ? Math.floor(q * 0.0006) * 0.001 : taxes ? pas : 0);
    // `timbre` : la différence est exactement le timbre, sans doute déjà compté dans une ligne ; l'écran le dit.
    if (total != null && !pres(total, totaux, admis)) ecarts.push({ quoi: 'total', lu: total, calcule: t.totalTTC, ...(timbre > 0 && pres(t.totalTTC - total, [timbre], 0.0005) ? { timbre } : {}) });
    if (net != null && ttc != null && !pres(net, totaux.flatMap(x => [x, round3(x - retenue)]), admis) && !(ecarts.length && pres(net, [total, round3(total - retenue)], 0.0005))) ecarts.push({ quoi: 'net', lu: net, calcule: round3(t.totalTTC - retenue) });
    if (ht != null && ![0, fodec, -fodec, remise].some(x => entre(ht, t.totalHT + x, G0.ht + x, demi + gros))) ecarts.push({ quoi: 'ht', lu: ht, calcule: t.totalHT });
    if (tva != null && !entre(tva, t.totalVAT, G0.tva, tolT)) ecarts.push({ quoi: 'tva', lu: tva, calcule: t.totalVAT });
    else (L.tvas || []).forEach(x => {
      if (x.taux == null || x.montant == null) return;
      const v = (t.vatByRate[Number(x.taux)] || { vat: 0 }).vat;
      if (!entre(nb(x.montant), v, G[Number(x.taux)] || 0, tolT)) ecarts.push({ quoi: 'taux', taux: x.taux, lu: nb(x.montant), calcule: v });
    });
    // (1.390.446) Tout tombe, et la pièce demande moins que son total (« Balance due », un tiers payé d'avance) : ce n'est pas une erreur de
    // lecture, c'est un acompte (`acompte` : ce qu'il manque). En dessous de cinq pour cent, l'écart reste un écart.
    if (ecarts.length === 1 && ecarts[0].quoi === 'net' && net > 0 && ecarts[0].calcule - net >= ecarts[0].calcule * 0.05) ecarts[0].acompte = round3(ecarts[0].calcule - net);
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
    // (1.390.390) Des montants négatifs font un avoir, quoi qu'ait dit l'IA (une lecture d'avant dans la pile comprise).
    if (c.nature != null) r.kind = c.nature === 'avoir' ? 'avoir' : 'facture';
    else if (r.moteur === 'ia' && calculLecture(B).negatif) r.kind = 'avoir';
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
  function examenLecture(lecture, choix, data, todayIso) {
    const read = lectureNette(lecture || {}), c = choix || {}, avant = calculLecture(brutDeLecture(read));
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
        doutes.push({ cle, champ: 'tauxTva', ligne: T.parLigne ? lignes[0] : null, lignes, valeurs: juger(cle, T.candidats), raison: '', zone: null, choisi: c[cle] == null ? null : c[cle], source: 'taux', nulle: T.nulle, auPied: T.auPied, propose: propose == null ? '19' : propose });
      });
    }
    calcul.lignes.forEach((l, i) => { if (l.recalculee) doutes.push({ cle: 'ligne:' + i, champ: 'prixUnitaire', ligne: i, valeurs: [{ valeur: l.unitPrice, juste: null }], raison: '', zone: null, choisi: c['ligne:' + i] == null ? null : c['ligne:' + i], source: 'ligne', recalculee: l.recalculee }); });
    // Un avoir se confirme. (1.390.390) Des montants négatifs en font un, même si l'IA dit « facture » : dite « facture », la pièce
    // augmenterait ce qu'on doit au lieu de le diminuer, et la case reste ouverte.
    const N = avant.negatif;
    if (read.moteur === 'ia' && (read.kind === 'avoir' || N)) doutes.push({ cle: 'nature', champ: 'nature', ligne: null, valeurs: [{ valeur: 'avoir', juste: N || null }, { valeur: 'facture', juste: N ? false : null }], raison: '', zone: null, choisi: c.nature == null ? null : c.nature, source: 'nature', negatif: N, lueAvoir: brutEcrit(read).nature === 'avoir' });
    // Une case reste à revoir tant qu'elle n'est pas tranchée, ou tranchée sur une valeur qui ne tombe pas juste.
    doutes.forEach(d => { d.ouvert = d.choisi == null || (d.valeurs.find(v => v.valeur === d.choisi) || {}).juste === false; });
    return { lu, prep, calcul, doutes };
  }

  return Object.assign(C, C.brancherLecture({ brutDeLecture, calculLecture, controleLecture, lectureTranchee, examenLecture, ligneDeTimbre }));
});
