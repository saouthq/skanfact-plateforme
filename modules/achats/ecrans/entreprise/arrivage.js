// Le coût de revient d'un arrivage (1.390.453 ; docs/achats.md). Un importateur reçoit une facture en devise, puis une déclaration de
// douane, un transport, un transitaire : un seul écran où tout se tape, le coût bougeant sous les yeux, et les prix de vente au bout.
// L'écran n'a rien à lui : chaque frais est une ligne d'une pièce d'achat ordinaire (`approchePour`), une pièce par personne payée ;
// la TVA, les dettes, le stock et les écritures les lisent comme n'importe quel achat. Chargé à la demande.
// En haut, le calcul (sans écran : les essais le jouent dans Node) ; en bas, la page.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanArrivage = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // Les frais d'un arrivage, dans l'ordre où ils arrivent. `tva` faux : la case part à 0 % (un transport international n'en porte souvent
  // pas) ; le taux se recopie de la facture, jamais d'une règle supposée.
  const FRAIS = [{ k: 'droits', nom: 'Droits de douane', tva: false }, { k: 'transport', nom: 'Transport', tva: false }, { k: 'transitaire', nom: 'Transitaire', tva: true },
    { k: 'assurance', nom: 'Assurance', tva: false }, { k: 'analyses', nom: 'Analyses', tva: true }, { k: 'magasinage', nom: 'Magasinage au port', tva: true },
    { k: 'livraison', nom: 'Livraison en camion', tva: true }];
  const RANG = new Map(FRAIS.map((x, i) => [x.k, i]));
  const CATEGORIE = 'Douane et transit';
  // La douane, tant que sa fiche n'existe pas : elle naît à l'enregistrement.
  const DOUANE = '@douane';
  const nb = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const somme = xs => C.round3(xs.reduce((s, x) => s + x, 0));
  const devise = (x, co) => C.normCurrency((x && x.currency) || (co || {}).currency || 'TND');

  // (1.390.502, manques n° 1 et 2 des vidéos) Selon quoi un frais se partage entre les articles (`C.CLES_DE_PARTAGE`) : la valeur ne s'écrit pas. Le poids, le
  // volume et le taux demandent quelque chose à chaque article : `champ`, sur sa ligne de facture, pour une unité ; l'écran les demande pour toute la ligne,
  // comme les donne la liste de colisage de l'usine.
  const poserCle = (l, cle) => { if (cle && cle !== 'valeur') l.repartir = cle; else delete l.repartir; return l; };
  const MESURES = [{ k: 'poids', champ: 'poids', nom: 'le poids', titre: 'Poids total', u: 'kg' }, { k: 'volume', champ: 'volume', nom: 'le volume', titre: 'Volume total', u: 'm³' }, { k: 'taux', champ: 'tauxDouane', nom: 'le taux de douane', titre: 'Taux de douane', u: '%' }];
  const estDit = v => v != null && v !== '';
  const sixDecimales = n => Math.round(n * 1e6) / 1e6;

  const rattachees = (data, p) => (data.purchases || []).filter(f => f.approchePour === p.id && f.id !== p.id && f.kind !== 'acompte');
  // Une pièce née de cet écran : chaque ligne y est un frais nommé, pour un. Dès qu'on y ajoute autre chose sur sa page, elle se lit là-bas.
  const duCalcul = f => (f.kind || 'facture') === 'facture' && (f.lines || []).length > 0 && !nb(f.fees) && f.lines.every(l => l.frais && nb(l.qty) === 1 && l.destination === 'charge');
  // Ce qui interdit de la retoucher d'ici : la raison, telle qu'elle se lit à côté du montant.
  function pourquoiFigee(data, f) {
    if ((f.payments || []).length) return 'réglée';
    if (C.isClosedDate(data, f.date)) return 'mois clôturé';
    if (devise(f, data.company) !== devise(null, data.company)) return `en ${f.currency}`;
    if ((data.purchases || []).some(x => x.achatLie === f.id)) return 'un avoir y est rattaché';
    return '';
  }
  const pieceDeDouane = f => nb(f.avanceImpot) > 0 || (f.lines || []).some(l => l.douane);

  // Chaque frais garde la personne et le taux du dernier arrivage : le même transitaire revient presque toujours.
  function habitudes(data, p) {
    const vus = new Map(), connus = new Set((data.suppliers || []).filter(s => !s.archived).map(s => s.id));
    (data.purchases || []).filter(f => f.approchePour && f.approchePour !== p.id && duCalcul(f)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0))
      .forEach(f => f.lines.forEach(l => { if (l.douane !== 'tva' && l.frais !== 'autre' && !vus.has(l.frais)) vus.set(l.frais, { qui: connus.has(f.supplierId) ? f.supplierId : '', taux: nb(l.vatRate), selon: C.cleDePartage(l) }); }));
    return vus;
  }
  // Ce que pesait l'unité de chaque article la dernière fois qu'on l'a dit, et son taux : sa case part de là, et se corrige.
  function mesuresConnues(data, p) {
    const vues = new Map();
    (data.purchases || []).filter(f => f.id !== p.id && (f.kind || 'facture') === 'facture' && (f.lines || []).some(l => MESURES.some(m => estDit(l[m.champ])))).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0))
      .forEach(f => f.lines.forEach(l => {
        const item = C.itemOfLine(l, data); if (!item) return;
        const x = vues.get(item.id) || {};
        MESURES.forEach(m => { if (x[m.k] == null && estDit(l[m.champ])) x[m.k] = nb(l[m.champ]); });
        vues.set(item.id, x);
      }));
    return vues;
  }
  const ficheDouane = data => ((data.suppliers || []).find(s => s.douane && !s.archived) || {}).id || DOUANE;
  const tauxPropose = (data, k, qui) => {
    const f = FRAIS.find(x => x.k === k);
    return f && !f.tva ? 0 : C.tauxAchatPropose(data.company || {}, null, (data.suppliers || []).find(s => s.id === qui) || null);
  };

  // Ce que l'écran montre d'un achat de marchandises : ce qui est déjà enregistré, et une case à zéro pour chaque frais qui manque.
  function lire(data, p, aujourdhui) {
    const co = data.company || {}, garde = p.arrivage || {}, siennes = rattachees(data, p), habitude = habitudes(data, p);
    const lignes = [], ailleurs = [], cp = co.calculPrix || {};
    const laDouane = siennes.find(f => duCalcul(f) && pieceDeDouane(f)) || null;
    const montants = new Map(C.fraisDApproche(data, p.id).pieces.map(x => [x.id, x.montant]));
    siennes.forEach(f => {
      if (!duCalcul(f) || (pieceDeDouane(f) && f !== laDouane)) {
        const cles = [...new Set((f.lines || []).filter(chargeDe).map(C.cleDePartage))];
        ailleurs.push({ piece: f.id, qui: f.supplierId || '', montant: montants.get(f.id) || 0, selon: cles.length > 1 ? '' : cles[0] || 'valeur', clos: C.isClosedDate(data, f.date) }); return;
      }
      const fige = pourquoiFigee(data, f);
      f.lines.forEach((l, rang) => {
        if (l.douane !== 'tva') lignes.push({ k: RANG.has(l.frais) ? l.frais : 'autre', nom: l.label || '', qui: f.supplierId || '', ht: nb(l.unitPrice), taux: nb(l.vatRate), piece: f.id, rang, fige, selon: C.cleDePartage(l) });
      });
      if (f === laDouane && !f.lines.some(l => l.douane === 'droits')) lignes.push({ k: 'droits', nom: FRAIS[0].nom, qui: f.supplierId || '', ht: 0, taux: 0, piece: f.id, rang: -1, fige, selon: 'valeur' });
    });
    FRAIS.forEach(f => {
      if (lignes.some(l => l.k === f.k)) return;
      const h = habitude.get(f.k), qui = h && h.qui ? h.qui : f.k === 'droits' ? ficheDouane(data) : '';
      lignes.push({ k: f.k, nom: f.nom, qui, ht: 0, taux: h ? h.taux : tauxPropose(data, f.k, qui), piece: '', rang: -1, fige: '', selon: (h && h.selon) || 'valeur' });
    });
    lignes.sort((a, b) => (RANG.has(a.k) ? RANG.get(a.k) : 99) - (RANG.has(b.k) ? RANG.get(b.k) : 99));
    lignes.forEach((l, i) => { l.cle = `l${i}`; });
    const tva = laDouane ? laDouane.lines.find(l => l.douane === 'tva') : null, date = (laDouane && laDouane.date) || garde.date || aujourdhui;
    return relireLaFacture(data, p, {
      declaration: garde.declaration || (laDouane ? laDouane.number || '' : ''), date, dateAvant: date, cours: p.exchangeRate === '' || p.exchangeRate == null ? '' : nb(p.exchangeRate) || '',
      coursFige: C.isClosedDate(data, p.date) ? 'mois clôturé' : '', lignes, ailleurs, tvaDouane: tva ? nb(tva.tvaDouane) : 0, avance: laDouane ? nb(laDouane.avanceImpot) : 0,
      douane: laDouane ? laDouane.id : '', douaneFigee: laDouane ? pourquoiFigee(data, laDouane) : '', avanceDansPrix: !!garde.avanceDansPrix,
      arrondi: garde.arrondi != null ? nb(garde.arrondi) : nb(cp.arrondi), marge: garde.marge != null ? garde.marge : cp.mode === 'marge' && nb(cp.valeur) > 0 ? nb(cp.valeur) : '',
      prix: JSON.parse(JSON.stringify(garde.prix || {})), suite: lignes.length, surFacture: {}, mesures: {}
    });
  }
  // Ce que l'écran garde de la facture elle-même : la clé de ses frais comptés dans le coût, et ce qu'on sait de chaque article. Une ligne qui change de place
  // pendant qu'on tape (« Le compter dans le coût », « Les suivre en stock ») y entre à son tour.
  function relireLaFacture(data, p, e) {
    let connues = null;
    (p.lines || []).forEach((l, i) => {
      if (!C.ligneAuCout(l, p)) delete e.surFacture[i]; else if (e.surFacture[i] == null) e.surFacture[i] = C.cleDePartage(l);
      if (l.destination !== 'stock' || !(nb(l.qty) > 0)) { delete e.mesures[i]; return; }
      if (e.mesures[i]) return;
      connues = connues || mesuresConnues(data, p);
      const item = C.itemOfLine(l, data), x = (item && connues.get(item.id)) || {};
      e.mesures[i] = Object.fromEntries(MESURES.map(m => [m.k, estDit(l[m.champ]) ? nb(l[m.champ]) : x[m.k] == null ? null : x[m.k]]));
    });
    return e;
  }
  // Ce qu'on tape pour un article entier (« 240 kg » pour ses 200 pièces) se garde à l'unité sur chacune de ses lignes ; une case vidée ne dit plus rien.
  function mesurer(p, e, a, k, v) {
    const qty = a.rangs.reduce((s, i) => s + nb(p.lines[i].qty), 0);
    a.rangs.forEach(i => { e.mesures[i] = { ...e.mesures[i], [k]: v == null ? null : k === 'taux' ? v : v / qty }; });
  }
  const autreFrais = e => { const l = { cle: `l${e.suite++}`, k: 'autre', nom: '', qui: '', ht: 0, taux: 0, piece: '', rang: -1, fige: '', selon: 'valeur' }; e.lignes.push(l); return l; };
  const chargeDe = l => l.destination !== 'stock' && l.destination !== 'immobilisation';
  // Ce que les frais de l'écran demandent à chaque article : le poids, le volume, le taux.
  const mesuresUtiles = e => { const cles = new Set([...e.lignes, ...e.ailleurs].map(l => l.selon).concat(Object.values(e.surFacture))); return MESURES.filter(m => cles.has(m.k)); };

  // Changer la façon de partager un frais ne touche aucun montant : la clé s'écrit donc aussi sur une pièce réglée, en devise ou saisie sur sa page (`pieces`).
  // Sur la facture de la marchandise (`lignes`, ou null si rien n'y change) : la clé de ses propres frais, et ce qu'on a dit de chaque article. Un mois clôturé
  // ne bouge pas.
  function partage(data, p, e, reecrites) {
    const pieces = new Map(), poser = (id, selon, rang) => {
      const f0 = selon && !reecrites.has(id) ? (data.purchases || []).find(f => f.id === id) : null;
      if (!f0 || C.isClosedDate(data, f0.date)) return;
      const f = pieces.get(id) || { ...f0, lines: (f0.lines || []).map(l => ({ ...l })) };
      f.lines.forEach((l, i) => { if (rang == null ? chargeDe(l) : i === rang) poserCle(l, selon); });
      pieces.set(id, f);
    };
    e.lignes.filter(l => l.fige && l.rang >= 0).forEach(l => poser(l.piece, l.selon, l.rang));
    e.ailleurs.forEach(a => poser(a.piece, a.selon));
    const utiles = mesuresUtiles(e), lignes = C.isClosedDate(data, p.date) ? p.lines : (p.lines || []).map((l, i) => {
      const x = { ...l }, dit = e.mesures[i];
      if (e.surFacture[i] != null && C.ligneAuCout(l, p)) poserCle(x, e.surFacture[i]);
      if (dit) utiles.forEach(m => { if (estDit(dit[m.k])) x[m.champ] = dit[m.k]; else delete x[m.champ]; });
      return x;
    });
    const autre = (x, y) => JSON.stringify(x) !== JSON.stringify(y);
    return { pieces: [...pieces.values()].filter(f => autre(f, (data.purchases || []).find(x => x.id === f.id))), lignes: autre(lignes, p.lines) ? lignes : null };
  }

  // Les pièces d'achat que l'écran écrit : une par personne payée. Une pièce déjà là se corrige (elle garde son numéro, son justificatif,
  // son rang dans les livres) ; celle d'une personne changée pour une autre suit la nouvelle ; celle dont il ne reste aucun frais s'enlève.
  // `nouvelle(qui, date)` fait naître une facture d'achat (la même que partout : sa retenue, son échéance, son régime de TVA).
  function pieces(data, p, e, nouvelle) {
    const libres = new Map(rattachees(data, p).filter(f => duCalcul(f) && (!pieceDeDouane(f) || f.id === e.douane) && !pourquoiFigee(data, f)).map(f => [f.id, f]));
    const tva = e.douaneFigee ? 0 : Math.max(0, nb(e.tvaDouane)), avance = e.douaneFigee ? 0 : Math.max(0, nb(e.avance));
    const actives = e.lignes.filter(l => !l.fige && (nb(l.ht) > 0 || (l.k === 'droits' && (tva > 0 || avance > 0))));
    const groupes = new Map(), sienne = l => { const f = libres.get(l.piece); return f && (f.supplierId || '') === l.qui ? f : null; };
    const mettre = (cle, l, f) => { if (!groupes.has(cle)) groupes.set(cle, { qui: l.qui, f, ls: [] }); groupes.get(cle).ls.push(l); };
    actives.forEach(l => { const f = sienne(l); if (f) mettre(f.id, l, f); });
    actives.forEach(l => { if (!sienne(l)) { const g = [...groupes.values()].find(x => x.qui === l.qui); if (g) g.ls.push(l); else { const f = l.qui ? [...libres.values()].find(x => (x.supplierId || '') === l.qui) : null; mettre(f ? f.id : `?${l.qui}`, l, f || null); } } });
    const pris = new Set([...groupes.values()].filter(g => g.f).map(g => g.f.id));
    groupes.forEach(g => { if (!g.f) { const l = g.ls.find(x => libres.has(x.piece) && !pris.has(x.piece)); if (l) { g.f = libres.get(l.piece); pris.add(l.piece); } } });
    const garde = String((p.arrivage || {}).declaration || '').trim(), declaration = String(e.declaration || '').trim(), decale = e.date && e.date !== e.dateAvant ? C.daysBetween(e.dateAvant, e.date) : 0;
    const ecrire = [...groupes.values()].map(g => {
      const nee = !g.f, f = g.f ? { ...g.f } : nouvelle(g.qui, e.date);
      if (nee) Object.assign(f, { supplierId: g.qui, subject: `Frais de l'arrivage ${C.referenceAchat(p, data)}`, category: CATEGORIE });
      else {
        if (f.date === e.dateAvant && decale) { f.date = e.date; if (f.dueDate) f.dueDate = C.addDays(f.dueDate, decale); C.rattacherFrais(data, f, p.id); }
        if ((f.supplierId || '') !== g.qui) {
          const n = nouvelle(g.qui, f.date);
          Object.assign(f, { supplierId: g.qui, dueDate: n.dueDate, withholdingRate: n.withholdingRate });
          if (n.seuilRetenue) f.seuilRetenue = n.seuilRetenue; else delete f.seuilRetenue;
        }
      }
      if (!f.approchePour) C.rattacherFrais(data, f, p.id);
      const ligne = (anc, champs) => ({ ...(anc || {}), label: '', qty: 1, unit: '', unitPrice: 0, vatRate: 0, destination: 'charge', deductible: true, ...champs });
      const ancienne = l => (g.f && l.piece === g.f.id && l.rang >= 0 ? g.f.lines[l.rang] : null);
      f.lines = g.ls.flatMap(l => {
        if (l.k !== 'droits') return [ligne(ancienne(l), { label: String(l.nom || '').trim() || 'Frais', unitPrice: C.round3(nb(l.ht)), vatRate: nb(l.taux), frais: l.k })].map(x => poserCle(x, l.selon));
        const deTva = g.f ? g.f.lines.find(x => x.douane === 'tva') : null;
        return [...(nb(l.ht) > 0 || !tva ? [poserCle(ligne(ancienne(l), { label: l.nom, unitPrice: C.round3(nb(l.ht)), frais: 'droits', douane: 'droits' }), l.selon)] : []),
          ...(tva ? [ligne(deTva, { label: 'TVA à la douane', vatRate: deTva ? nb(deTva.vatRate) : C.tauxAchatPropose(data.company || {}, null, null), frais: 'droits', douane: 'tva', tvaDouane: C.round3(tva) })] : [])];
      });
      const porteDouane = g.ls.some(l => l.k === 'droits');
      if (porteDouane && avance) f.avanceImpot = C.round3(avance); else delete f.avanceImpot;
      // Le numéro de la déclaration est celui de la pièce de la douane ; un numéro tapé sur sa page reste.
      const num = String(f.number || '').trim();
      if (!num || num === garde) f.number = g.ls.every(l => l.k === 'droits') ? declaration : '';
      return { piece: f, avant: g.f || null, change: nee || JSON.stringify(f) !== JSON.stringify(g.f) };
    });
    return { ecrire, retirer: [...libres.values()].filter(f => !pris.has(f.id)), partage: partage(data, p, e, new Set([...libres.keys()])) };
  }

  // Les données telles qu'elles seraient une fois l'écran enregistré : le coût qu'il montre est celui que le stock comptera.
  function suppose(data, p, e, plan) {
    const enleves = new Set(plan.retirer.map(f => f.id)), ecrites = new Map([...plan.partage.pieces.map(f => [f.id, f]), ...plan.ecrire.map(x => [x.piece.id, x.piece])]), connus = new Set((data.purchases || []).map(f => f.id));
    const p2 = { ...p, exchangeRate: enDevise(data, p) ? nb(e.cours) : 1, lines: plan.partage.lignes || p.lines };
    return { p2, v: { ...data, purchases: (data.purchases || []).filter(f => !enleves.has(f.id)).map(f => (f.id === p.id ? p2 : ecrites.get(f.id) || f)).concat(plan.ecrire.filter(x => !connus.has(x.piece.id)).map(x => x.piece)) } };
  }
  const enDevise = (data, p) => devise(p, data.company) !== devise(null, data.company);

  // Tout ce que l'écran affiche. `coef` : ce qu'une unité de la devise revient à coûter, en dinars. Vide tant que le cours manque.
  function calculer(data, p, e, nouvelle) {
    relireLaFacture(data, p, e);
    const co = data.company || {}, plan = pieces(data, p, e, nouvelle), { p2, v } = suppose(data, p, e, plan), sansCours = enDevise(data, p) && !(nb(e.cours) > 0);
    // (1.390.499) Ce que la facture porte déjà en plus de ses articles : le transport de l'usine compté dans leur coût (`enLigne`), et ce qui reste en
    // charge (`horsCout`). Un avoir qui en rend une partie se lit avec eux. Tant que le cours manque, ces dollars ne valent aucun dinar.
    const t = C.purchaseTotals(p2, co), fa = C.fraisDApproche(v, p.id), siens = fa.pieces.filter(x => x.enLigne), frais = sansCours ? C.round3(fa.total - somme(siens.map(x => x.montant))) : fa.total;
    const valeur = l => C.round3(nb(l.qty) * nb(l.unitPrice)), enCharge = (p.lines || []).map((l, rang) => ({ rang, label: String(l.label || '').trim() || 'Frais', montant: valeur(l) })).filter(x => C.destinationDe(p.lines[x.rang], p) !== 'stock' && C.destinationDe(p.lines[x.rang], p) !== 'immobilisation' && x.montant > 0);
    const enLigne = enCharge.filter(x => C.ligneAuCout(p.lines[x.rang], p)).map(x => ({ ...x, base: sansCours ? null : C.purchaseTotals({ ...p2, lines: [p.lines[x.rang]], fees: 0, avanceImpot: 0 }, co).base.cout.charge }));
    const rendus = sansCours ? [] : siens.filter(x => x.id !== p.id).map(x => ({ piece: x.id, montant: x.montant }));
    const avance = somme(rattachees(v, p).map(f => C.purchaseTotals(f, co).base.avanceImpot)), dansPrix = e.avanceDansPrix ? avance : 0;
    const rangs = (p.lines || []).map((l, i) => i).filter(i => p.lines[i].destination === 'stock' && nb(p.lines[i].qty) > 0);
    const couts = C.coutsDeRevient(v, p2), partsAvance = C.repartitionApproche(v, p2, dansPrix), articles = new Map();
    rangs.forEach((i, k) => {
      const l = p.lines[i], x = couts[k], item = C.itemOfLine(l, data), qty = nb(l.qty), cle = item ? item.id : `=${String(l.label || '').trim().toLowerCase()}`;
      const a = articles.get(cle) || { cle, item: item || null, label: (item && item.label) || l.label || 'Article', code: (item && item.code) || '', unit: l.unit || (item && item.unit) || '', suivi: x.suivi, attend: false, qty: 0, prix: 0, avant: 0, part: 0, avance: 0, rangs: [] };
      a.rangs.push(i); a.qty += qty; a.prix += qty * nb(l.unitPrice); a.avant += qty * x.avant; a.part += x.part; a.avance += partsAvance.get(i) || 0;
      if (x.suivi && x.apres == null) a.attend = true;
      articles.set(cle, a);
    });
    const lignes = [...articles.values()].map(a => ({ cle: a.cle, item: a.item, label: a.label, code: a.code, unit: a.unit, suivi: a.suivi, attend: a.attend, rangs: a.rangs, qty: C.round3(a.qty), prix: C.round3(a.prix / a.qty),
      revient: sansCours ? null : C.round3(Math.max(0, (a.avant + a.part) / a.qty)), cout: sansCours ? null : C.round3(Math.max(0, (a.avant + a.part + a.avance) / a.qty)) }));
    const montant = somme(rangs.map(i => nb(p.lines[i].qty) * nb(p.lines[i].unitPrice))), marchandise = sansCours ? null : t.base.cout.stock, total = sansCours ? null : C.round3(marchandise + frais + dansPrix);
    // Ce que chaque article dit de lui, et ceux à qui il manque quelque chose : en attendant, leurs frais se partagent selon la valeur.
    const mesures = mesuresUtiles(e).map(m => {
      const dites = lignes.map(a => (!a.rangs.every(i => estDit(e.mesures[i][m.k])) ? null : m.k === 'taux' ? e.mesures[a.rangs[0]].taux : sixDecimales(a.rangs.reduce((s, i) => s + e.mesures[i][m.k] * nb(p.lines[i].qty), 0))));
      return { ...m, dites, total: sixDecimales(dites.reduce((s, x) => s + nb(x), 0)), manque: lignes.filter((a, i) => dites[i] == null).map(a => a.label) };
    });
    return { plan, sansCours, montant, marchandise, frais, avance, dansPrix, total, mesures, partage: C.partageDesFrais(v, p2), coef: total != null && montant > 0 ? C.round3(total / montant) : null, coefLivres: total != null && montant > 0 ? C.round3((marchandise + frais) / montant) : null,
      ailleursFacture: C.round3(t.totalTTC - t.totalVAT - montant - somme(enLigne.map(x => x.montant))), enLigne, rendus, horsCout: enCharge.filter(x => !C.ligneAuCout(p.lines[x.rang], p)), lignes,
      tvaFrais: somme(plan.ecrire.map(x => x.piece.lines.reduce((s, l) => s + (l.douane === 'tva' ? 0 : C.round3(nb(l.unitPrice) * nb(l.vatRate) / 100)), 0)).concat(e.lignes.filter(l => l.fige).map(l => C.round3(l.ht * l.taux / 100)))) };
  }

  // ---------- les prix de vente ----------
  // La TVA que porte le prix de l'article ; chez un fabricant, la FODEC est dedans (`fodec` : son taux du jour).
  function tvaDeVente(item, co, fodec) {
    if (!item || !C.assujettiTVA(co)) return 0;
    const f = item.fodec === true && co.fodec === true ? nb(fodec) : 0;
    return C.round3(((1 + f / 100) * (1 + nb(item.vatRate) / 100) - 1) * 100);
  }
  const prixActuel = (item, co, fodec) => { const ht = nb(item && item.unitPrice); return ht > 0 ? C.etiquetteDe(item, item, co) || C.round3(ht * (1 + tvaDeVente(item, co, fodec) / 100)) : 0; };
  // Le prix d'un article : ce qu'on a tapé (une marge, ou un prix TTC) ; sinon son prix d'aujourd'hui, avec la marge qu'il laisse sur ce
  // coût-ci ; sinon la marge commune. Le TTC s'arrondit au-dessus, et la marge se relit sur le prix arrondi.
  function prixDe(a, e, co, fodec) {
    const tva = tvaDeVente(a.item, co, fodec), pose = e.prix[a.cle], actuel = prixActuel(a.item, co, fodec), commune = nb(e.marge) > 0 ? nb(e.marge) : '';
    const regle = pose ? pose : actuel ? { mode: 'ttc', valeur: actuel, tel: true } : { mode: 'marge', valeur: commune };
    const r = a.cout == null || !(a.cout > 0) ? { ok: false } : C.calculPrix({ mode: regle.mode, valeur: regle.valeur, arrondi: regle.mode === 'ttc' ? 0 : e.arrondi, decimales: C.decimalsFor(co.currency), cout: a.cout, tva });
    const ttc = r.ok ? (r.cible != null ? r.cible : r.ttc) : null;
    return { ok: r.ok, ht: r.ok ? r.ht : null, ttc, marge: r.ok ? r.tauxMarge : null, tapee: regle.mode === 'marge' ? regle.valeur : null, mode: regle.mode, perte: !!r.perte, actuel, change: r.ok && !regle.tel && Math.abs(ttc - actuel) > 0.0005, tva };
  }
  function poserPrix(item, r, co) {
    if (r.tva && !(item.fodec === true && co.fodec === true)) { item.prixEtiquette = C.round3(r.ttc); item.unitPrice = C.round3(C.htDeTtc(r.ttc, nb(item.vatRate))); } else { delete item.prixEtiquette; item.unitPrice = r.ht; }
    delete item.sansEtiquette;
    return item;
  }

  // ---------- la page ----------
  // `o` : ce que les autres écrans utilisent déjà (la liste déroulante, le champ date, le garde-fou, les refus). La page ne se redessine
  // pas pendant la frappe : `maj` repose seulement ce qui se lit, et laisse la case où l'on tape.
  const PAR_PAGE = 60, ARRONDIS = [0, 0.1, 0.5, 1];
  const NOMS_EN = { EUR: 'En euros', USD: 'En dollars', GBP: 'En livres sterling', CHF: 'En francs suisses', MAD: 'En dirhams', DZD: 'En dinars algériens' };
  const SELON = { valeur: 'selon la valeur', quantite: 'selon la quantité', poids: 'selon le poids', volume: 'selon le volume', taux: 'selon le taux' };
  const copie = x => JSON.parse(JSON.stringify(x));
  // Ce qui, sur l'écran, s'enregistre : une case à zéro ne dit rien, elle ne fait pas demander « quitter sans enregistrer ? ».
  const empreinte = e => JSON.stringify([e.declaration, e.date, nb(e.cours), e.lignes.filter(l => l.ht > 0 || l.piece).map(l => [l.cle, l.nom, l.qui, l.ht, l.taux, l.selon]), e.tvaDouane, e.avance, e.avanceDansPrix, e.arrondi, nb(e.marge), e.prix,
    e.ailleurs.map(a => a.selon), e.surFacture, mesuresUtiles(e).map(m => [m.k, Object.keys(e.mesures).map(i => e.mesures[i][m.k])])]);

  function ecran(o) {
    const { $, $$, h, lbl, pl, pct, toast, refus } = o;
    let vue = null; // l'arrivage ouvert ; gardé tel quel si la page se redessine pendant la saisie
    const data = () => o.donnees(), co = () => o.company(), base = () => co().currency || 'DT';
    const achat = id => (data().purchases || []).find(x => x.id === id) || null;
    const nu = n => (n == null ? '—' : o.frMontant(n, base())), argent = n => (n == null ? '—' : C.money(n, base()));
    const lu = x => Math.max(0, o.lireMontant(x.value) || 0);
    const nomQui = id => (id === DOUANE ? 'Recette des douanes' : id ? o.supplierName(id) : 'Sans fournisseur');
    const sale = () => !!vue && empreinte(vue.e) !== vue.base;
    const devisePiece = p => p.currency || base();

    // Une facture d'achat comme partout ailleurs, à la date de la déclaration et en dinars. La douane se paie comptant.
    const nouvelle = (qui, date) => {
      const sup = qui && qui !== DOUANE ? o.supplierById(qui) : null, f = o.newPurchase('facture', sup ? sup.id : '');
      f.date = date || f.date;
      return Object.assign(f, { dueDate: C.addDays(f.date, qui === DOUANE || (sup && sup.douane) ? 0 : o.delaiAchat(f.supplierId)), withholdingRate: sup ? C.tauxRetenueFournisseur(sup, f.date) : 0, currency: base(), exchangeRate: 1 });
    };
    const calcul = () => calculer(data(), achat(vue.id), vue.e, nouvelle);
    const ouvrir = p => { const e = lire(data(), p, C.today()); return { id: p.id, e, base: empreinte(e), tout: false, autrement: false, toutPese: false }; };
    // (1.390.502) Sous le nom de chaque frais, comment il se partage. La valeur va à presque tout le monde : le choix ne se montre qu'à qui le demande (« Répartir
    // autrement… »), ou dès qu'un frais s'en sert.
    const intouchable = () => o.enLecture('purchases') || C.isClosedDate(data(), achat(vue.id).date);
    const autrement = () => vue.autrement || [...vue.e.lignes, ...vue.e.ailleurs].some(l => l.selon !== 'valeur') || Object.values(vue.e.surFacture).some(k => k !== 'valeur');
    const caseSelon = (attr, cle, nom, douane, fige) => `<span class="arr-selon">${fige ? h(SELON[cle] || 'de plusieurs façons') : `<select ${attr} aria-label="${h(nom)}, comment il se répartit">${cle ? '' : '<option value="" selected>de plusieurs façons</option>'}${Object.keys(SELON)
      .filter(k => k !== 'taux' || douane || cle === 'taux').map(k => `<option value="${k}"${k === cle ? ' selected' : ''}>${SELON[k]}</option>`).join('')}</select>`}</span>`;

    // ── ce qui se dessine une fois ──
    const personnes = l => [...(l.k === 'droits' && ficheDouane(data()) === DOUANE ? [{ v: DOUANE, label: 'Recette des douanes', sub: 'la fiche se crée à l\'enregistrement' }] : []),
      ...o.fournisseursEnService(l.qui).map(x => ({ v: x.id, label: x.name, sub: [x.contact, x.matricule ? `MF ${x.matricule}` : ''].filter(Boolean).join(' · '), text: `${x.name} ${x.contact || ''} ${x.matricule || ''}` }))];
    const caseMontant = (attrs, v, dit, ferme) => `<input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" ${attrs} value="${v ? h(nu(v)) : ''}" placeholder="${h(nu(0))}" aria-label="${h(dit)}"${ferme ? ' disabled' : ''}>`;
    function rangFrais(l, ferme) {
      const fige = l.fige, nom = l.nom || 'Frais';
      return `<tr data-l="${l.cle}"${fige ? ' class="arr-fige"' : ''}>
        <th scope="row">${l.k === 'autre' && !fige && !ferme ? `<input type="text" data-nom value="${h(l.nom)}" placeholder="Nom du frais" aria-label="Nom du frais" maxlength="80" autocomplete="off">` : h(nom)}${caseSelon('data-selon', l.selon, nom, l.k === 'droits', intouchable() || fige === 'mois clôturé')}</th>
        <td class="arr-qui">${fige ? `<a href="#/achat/${h(l.piece)}">${h(nomQui(l.qui))}</a><small>${h(fige)} : ça se corrige sur sa page</small>` : ferme ? `<span class="arr-rien">${l.qui ? h(nomQui(l.qui)) : '—'}</span>`
          : o.combo({ name: `qui-${l.cle}`, value: l.qui, items: personnes(l), placeholder: '+ À qui ?', search: 'Rechercher un fournisseur…', add: '+ Nouveau fournisseur' })}</td>
        <td class="r" data-t="Montant HT">${fige ? `<b>${nu(l.ht)}</b>` : caseMontant('data-ht', l.ht, `${nom}, montant hors taxe`, ferme)}</td>
        <td class="r arr-tva" data-t="${h(motTva())}">${l.k === 'droits' ? '<span class="arr-rien">—</span>' : `${fige ? '' : `<select data-taux aria-label="${h(nom)}, taux de TVA"${ferme ? ' disabled' : ''}>${[...new Set([...C.VAT_RATES, nb(l.taux)])].sort((a, b) => a - b).map(t => `<option value="${t}"${t === nb(l.taux) ? ' selected' : ''}>${pct(t)} %</option>`).join('')}</select>`}<span data-tva></span>`}</td></tr>`;
    }
    const motTva = () => (C.assujettiTVA(co()) ? 'TVA récupérée' : 'TVA');
    function rangArticle(a, i, ferme, tva) {
      const unite = C.uniteAccordee(a.qty, a.unit || 'pièce');
      const sous = [h(a.code), `${pct(a.qty)} ${h(unite)}`, a.item ? '' : 'pas au catalogue', a.item && !a.suivi ? 'non suivi en stock : sa part reste une charge' : a.attend ? 'pas encore reçu' : ''].filter(Boolean).join(' · ');
      const non = ferme || !a.item, dit = a.label;
      return `<tr data-i="${i}"><th scope="row">${h(a.label)}<small>${sous}</small></th>
        <td class="r" data-t="Prix d'achat">${h(o.argentLu(a.prix, devisePiece(achat(vue.id))))}</td>
        <td class="r arr-cout" data-t="Te revient à" data-cout></td>
        <td class="r" data-t="Marge sur le coût"><span class="arr-pc"><input type="text" inputmode="decimal" data-montant data-signe autocomplete="off" class="num" data-marge aria-label="${h(dit)}, marge sur le coût en pour cent"${non ? ' disabled' : ''}><i>%</i></span></td>
        ${tva ? '<td class="r" data-t="Vente HT" data-pht></td>' : ''}
        <td class="r arr-ttc" data-t="${tva ? 'Vente TTC' : 'Prix de vente'}"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-ttc aria-label="${h(dit)}, prix de vente${tva ? ' TTC' : ''}"${non ? ' disabled' : ''}><small data-actuel></small></td></tr>`;
    }

    function dessiner(parts) {
      const p = achat(parts[0]);
      if (!p || (p.kind || 'facture') !== 'facture' || p.approchePour) return o.navigate(p ? `#/achat/${p.id}` : '#/achats');
      if (!vue || vue.id !== p.id || !sale()) vue = ouvrir(p);
      const e = vue.e, r = calcul(), dev = devisePiece(p), etranger = enDevise(data(), p), symbole = o.symboleDevise(dev), ferme = o.enLecture('purchases'), nom = C.referenceAchat(p, data());
      const tva = C.assujettiTVA(co()), sansPrix = ferme || o.enLecture('catalog'), unites = new Set(r.lignes.map(a => a.unit)), qte = C.round3(r.lignes.reduce((s, a) => s + a.qty, 0));
      const combien = !r.lignes.length ? '' : unites.size === 1 ? `${pct(qte)} ${C.uniteAccordee(qte, [...unites][0] || 'pièce')}` : pl(r.lignes.length, 'article');
      const retour = `Revenir à l'achat ${nom}`;
      // (1.390.488) Un article au catalogue qu'on ne suit pas, ou qu'on a suivi depuis : sa ligne est en charge, elle se disait « hors articles (transport,
      // emballage…) ».
      const attente = o.stockOuvert() ? C.articlesHorsStock(data(), p) : { liens: [], articles: [] }, n = attente.articles.length, plusieurs = n > 1, neufs = attente.articles.some(c => !c.tracked);
      const enCharge = somme(attente.liens.filter(x => p.lines[x.rang].destination !== 'stock').map(x => nb(p.lines[x.rang].qty) * nb(p.lines[x.rang].unitPrice))), autres = C.round3(r.ailleursFacture - enCharge);
      // (1.390.499, manque n° 5 des vidéos) Le transport écrit sur la facture de l'usine : la page disait « retire-le de la facture », et la facture devenait fausse.
      const attendues = new Set(attente.liens.map(x => x.rang)), aCompter = r.horsCout.filter(x => !attendues.has(x.rang)), dAutre = C.round3(autres - somme(aCompter.map(x => x.montant))), seul = aCompter.length === 1;
      const nommer = xs => `${xs.slice(0, 3).map(x => `« ${h(x.label)} »`).join(', ')}${xs.length > 3 ? ` et ${pl(xs.length - 3, 'autre')}` : ''} (${h(o.argentLu(somme(xs.map(x => x.montant)), dev))})`;
      const figee = C.isClosedDate(data(), p.date) ? 'Le mois de cette facture est clôturé : son coût ne change plus.' : ferme ? 'Le propriétaire ou un administrateur peut le compter.' : '';
      const pourquoiPas = C.isClosedDate(data(), p.date) ? 'Le mois de cette facture est clôturé : elle ne les fait plus entrer en stock.' : ferme || (neufs && o.enLecture('catalog')) ? 'Le propriétaire ou un administrateur peut les faire entrer.' : '';
      const geste = classe => (pourquoiPas ? `<span class="small">${pourquoiPas}</span>` : `<button type="button" class="btn${classe}" id="arr-suivre">${plusieurs ? 'Les' : 'Le'} ${neufs ? 'suivre' : 'mettre'} en stock</button>`);
      $('#view').innerHTML = `<div class="page-head ed-tete arr-tete">
        <button type="button" class="ed-retour-btn" data-retour-liste="#/achat/${h(p.id)}" aria-label="${h(retour)}" title="${h(retour)}">${o.lfIc('retour', 18, 2.2)}</button>
        <div class="ed-titre"><div class="chemin ed-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><a href="#/achats">Achats et dépenses</a><span class="sep" aria-hidden="true">›</span><a href="#/achat/${h(p.id)}">${h(nom)}</a></div>
          <div class="ed-h1"><h1>Coût de revient de l'arrivage</h1>${etranger ? `<span class="badge envoyée">${h(NOMS_EN[C.normCurrency(dev)] || `En ${dev}`)}</span>` : ''}<span class="dirty-dot" id="dirty-dot" hidden>Modifications non enregistrées</span></div>
          <div class="small muted">${[p.supplierId ? h(o.supplierName(p.supplierId)) : '', p.number ? `facture ${h(p.number)}` : `facture du ${C.fmtDate(p.date)}`, h(combien)].filter(Boolean).join(' · ')}</div></div>
        <div class="actions">${r.lignes.length ? `<span class="arr-tel"><small data-coef-mot></small><b data-coef></b></span>${ferme ? '' : `<button type="button" class="btn btn-primary" id="save">${o.lfIc('coche', 16, 2.4)}Enregistrer</button>`}` : ''}</div></div>
      ${!r.lignes.length && n ? `<div class="panel" id="arr-vide"><h2>${plusieurs ? `Ses ${n} articles n'entrent` : 'Son article n\'entre'} pas en stock</h2><p>${plusieurs ? 'Ils sont' : 'Il est'} dans ton catalogue, mais ${neufs ? `tu ne ${plusieurs ? 'les' : 'le'} suis pas` : plusieurs ? 'leurs lignes sont en charge' : 'sa ligne est en charge'} : aucun prix de revient ne se calcule. ${neufs ? 'Suis' : 'Mets'}-${plusieurs ? 'les' : 'le'} ${neufs ? '' : 'en stock '}à partir de cette facture : ${plusieurs ? 'leurs quantités entrent' : 'sa quantité entre'} en rayon, tes ventes ${plusieurs ? 'les en' : 'l\'en'} font sortir.</p><div class="actions">${geste(' btn-primary')}</div></div>`
        : !r.lignes.length ? `<div class="panel" id="arr-vide"><h2>Aucun article à compter</h2><p>Les frais d'un arrivage augmentent le coût des articles qui entrent en stock, et cette facture n'en a pas. Mets ses lignes « en stock », puis reviens ici.</p><div class="actions"><a class="btn btn-primary" href="#/achat/${h(p.id)}/modifier">Modifier la facture</a></div></div>`
        : `<div class="editor charte buy-editor arr" id="arr" data-devise="${h(base())}"><div class="ed-gauche">
        <div class="panel" id="arr-1"><h2>1. La marchandise</h2><div class="arr-champs${etranger ? ' cinq' : ''}">
          <label class="field">${lbl('N° de déclaration en douane', 'arr.declaration')}<input type="text" name="declaration" value="${h(e.declaration)}" maxlength="60" autocomplete="off"${ferme || e.douaneFigee ? ' disabled' : ''}></label>
          ${o.dateFieldHtml(lbl('Date de la déclaration', 'arr.date'), 'dateDouane', e.date, { obligatoire: true, ro: ferme || !!e.douaneFigee })}
          <div class="field"><span class="fl">Montant de la facture</span><output class="arr-lu" id="arr-montant">${h(o.argentLu(r.montant, dev))}</output></div>
          ${etranger ? `<label class="field obligatoire">${lbl('Cours de la déclaration', 'arr.cours')}<input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" name="cours" value="${e.cours ? h(o.frChiffre(e.cours, 3)) : ''}"${ferme || e.coursFige ? ' disabled' : ''}></label>
          <div class="field"><span class="fl">En dinars</span><output class="arr-lu" data-dinars></output></div>` : ''}
        </div><p class="small arr-note" id="arr-jumelle" hidden></p>
        ${etranger && e.coursFige ? `<p class="small muted arr-note">Le mois de cette facture est clôturé : son cours ne change plus.</p>` : ''}
        ${n ? `<div class="warn-box arr-attend" id="arr-attend"><span><b>${plusieurs ? `${n} articles de cette facture n'entrent` : `« ${h(attente.articles[0].label)} » n'entre`} pas en stock.</b> ${enCharge > 0 ? `${plusieurs ? 'Leurs lignes restent' : 'Sa ligne reste'} en charge (${h(o.argentLu(enCharge, dev))}), hors de ce coût.` : `${plusieurs ? 'Leur' : 'Sa'} part des frais reste une charge.`}</span>${geste(' btn-sm')}</div>` : ''}
        ${aCompter.length ? `<div class="warn-box arr-attend" id="arr-ailleurs"><span>Cette facture porte aussi ${nommer(aCompter)}, en charge : ce coût ne ${seul ? 'le' : 'les'} compte pas.</span>${figee ? `<span class="small">${figee}</span>` : `<button type="button" class="btn btn-sm" id="arr-compter">${seul ? 'Le' : 'Les'} compter dans le coût</button>`}</div>` : ''}
        ${dAutre > 0.0005 ? `<p class="small muted arr-note" id="arr-reste">Et ${h(o.argentLu(dAutre, dev))} d'autre chose (timbre, frais ou matériel), hors de ce coût.</p>` : ''}</div>
        <div class="panel arr-panneau" id="arr-2"><div class="arr-h"><h2>2. Les frais de cet arrivage</h2><span class="small muted">hors taxe ; une case vide ne compte pas</span></div>
          <table class="arr-t arr-frais${autrement() ? ' partage' : ''}" data-sans-cartes><thead><tr><th>Frais</th><th>À qui</th><th class="r">Montant HT</th><th class="r">${motTva()} ${o.info('arr.tva')}</th></tr></thead>
          <tbody>${r.enLigne.map(x => `<tr class="arr-fige" data-ligne="${x.rang}"><th scope="row">${h(x.label)}${caseSelon('data-selon-ligne', e.surFacture[x.rang], x.label, false, intouchable())}</th><td class="arr-qui"><span>Écrit sur cette facture</span><small>${etranger ? h(o.argentLu(x.montant, dev)) : ''}${figee ? '' : `${etranger ? ' · ' : ''}<button type="button" class="arr-lien" data-oter="${x.rang}">Le laisser en charge</button>`}</small></td><td class="r" data-t="Montant HT"><b data-ligne-dt></b></td><td class="r"></td></tr>`).join('')}${r.rendus.map(x => `<tr class="arr-fige"><th scope="row">Rendu par un avoir</th><td class="arr-qui"><a href="#/achat/${h(x.piece)}">${h(C.referenceAchat(achat(x.piece) || {}, data()))}</a></td><td class="r" data-t="Montant HT"><b>${nu(x.montant)}</b></td><td class="r"></td></tr>`).join('')}${e.lignes.map(l => rangFrais(l, ferme)).join('')}${e.ailleurs.map(a => `<tr class="arr-fige" data-ailleurs="${h(a.piece)}"><th scope="row">Autres frais${caseSelon('data-selon-piece', a.selon, `Autres frais, ${nomQui(a.qui)}`, false, intouchable() || a.clos)}</th><td class="arr-qui"><a href="#/achat/${h(a.piece)}">${h(nomQui(a.qui))}</a><small>${h(C.referenceAchat(achat(a.piece) || {}, data()))} : saisie sur sa page</small></td><td class="r" data-t="Montant HT"><b>${nu(a.montant)}</b></td><td class="r"></td></tr>`).join('')}</tbody>
          <tfoot><tr class="arr-total"><th scope="row">Total des frais</th><td>${ferme ? '' : '<button type="button" class="arr-lien" id="arr-autre">+ Un autre frais</button>'}</td><td class="r" data-frais></td><td class="r" data-tva-frais></td></tr></tfoot></table>
          <p class="small muted arr-partage" id="arr-partage"></p><div id="arr-mesures" hidden></div></div>
        <div class="panel arr-panneau" id="arr-3"><div class="arr-h"><h2>3. Tes prix de vente</h2>
          <div class="arr-regles">${sansPrix ? '' : `<label class="arr-tous">${lbl('Marge pour tous', 'arr.marge')}<span class="arr-pc"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" name="marge" aria-label="Marge pour tous les articles, en pour cent"><i>%</i></span></label>`}
          <span class="arr-arrondi"><span class="small muted">Arrondir le ${tva ? 'TTC' : 'prix'} à</span><span class="segment petit" role="group" aria-label="Arrondir le prix de vente">${ARRONDIS.map(a => `<button type="button" data-arrondi="${a}" aria-pressed="${nb(e.arrondi) === a}"${sansPrix ? ' disabled' : ''}>${a ? h(nu(a)) : 'au millime'}</button>`).join('')}</span></span></div></div>
          <table class="arr-t arr-prix" data-sans-cartes><thead><tr><th>Article</th><th class="r">Prix d'achat</th><th class="r">Te revient à</th><th class="r">Marge sur le coût</th>${tva ? '<th class="r">Vente HT</th>' : ''}<th class="r">${tva ? 'Vente TTC' : 'Prix de vente'}</th></tr></thead>
          <tbody>${r.lignes.slice(0, vue.tout ? undefined : PAR_PAGE).map((a, i) => rangArticle(a, i, sansPrix, tva)).join('')}</tbody></table>
          <div class="arr-pied">${r.lignes.length > PAR_PAGE && !vue.tout ? `<button type="button" class="btn btn-sm" id="arr-tout">Montrer ${r.lignes.length - PAR_PAGE > 1 ? `les ${r.lignes.length - PAR_PAGE} autres` : 'le dernier'}</button>` : ''}
          <span class="small muted" id="arr-dit-prix"></span>${sansPrix ? '' : '<button type="button" class="btn" id="arr-appliquer">Appliquer ces prix</button>'}</div></div>
      </div><aside class="ed-droite">
        <div class="panel ed-totaux" id="arr-tot"><dl class="arr-tot"><div><dt>Marchandise</dt><dd data-marchandise></dd></div><div><dt>Frais</dt><dd data-frais></dd></div><div data-avance-l hidden><dt>Avance d'impôt</dt><dd data-avance></dd></div><div class="trait"><dt>Coût total</dt><dd data-total></dd></div></dl>
          <div class="arr-coef"><small data-coef-dit-1></small><p><strong data-coef></strong> <em>${h(base())}</em></p><span data-coef-dit></span></div><p class="small muted" data-livres hidden></p></div>
        <div class="panel" id="arr-hors"><h2>Payé, mais hors du coût</h2>
          <label class="arr-hl">${lbl('TVA à la douane', 'arr.tvaDouane')}${caseMontant('name="tvaDouane"', e.tvaDouane, 'TVA payée à la douane', ferme || e.douaneFigee)}</label><p class="small muted">${tva ? 'Elle se récupère sur ta déclaration du mois.' : 'Tu ne récupères pas la TVA : elle entre dans le coût.'}</p>
          <label class="arr-hl">${lbl('Avance d\'impôt', 'arr.avance')}${caseMontant('name="avance"', e.avance, 'Avance d\'impôt payée à la douane', ferme || e.douaneFigee)}</label><p class="small muted">Elle vient en moins de l'impôt de l'année.</p>
          ${e.douaneFigee ? `<p class="small muted"><a href="#/achat/${h(e.douane)}">La pièce de la douane</a> est ${h(e.douaneFigee === 'mois clôturé' ? 'dans un mois clôturé' : e.douaneFigee)} : ces deux montants se corrigent sur sa page.</p>` : ''}
          <label class="arr-cc"><input type="checkbox" name="avanceDansPrix"${e.avanceDansPrix ? ' checked' : ''}${ferme ? ' disabled' : ''}><span>La compter dans le coût</span></label></div>
        <div class="panel" id="arr-ecrit"><h2>Ce que SkanFact écrit</h2><p class="small muted">Une pièce d'achat par personne payée : la douane, le transporteur, le transitaire… Ta TVA, tes dettes et ta comptabilité restent justes.</p><ul class="arr-pieces" id="arr-pieces"></ul></div>
      </aside></div>`}`;
      if ($('#arr-suivre')) $('#arr-suivre').onclick = suivre;
      if ($('#arr-compter')) $('#arr-compter').onclick = () => compter(aCompter.map(x => x.rang), true);
      $$('[data-oter]', $('#view')).forEach(b => { b.onclick = () => compter([Number(b.dataset.oter)], false); });
      if (!r.lignes.length) return;
      dessinerMesures(r);
      brancher(p, ferme);
      maj(r);
      o.setGuard({ dirty: sale, what: 'le coût de revient de cet arrivage', save: enregistrer, discard: () => { vue = null; }, manque: () => (manque(achat(vue.id), vue.e) || {}).court });
    }

    // Ce qu'un frais demande à chaque article : son poids, son volume ou son taux de douane. Une colonne par clé dont on se sert ; le tableau se redessine quand on
    // en change, jamais pendant la frappe.
    const familleDe = a => String((a.item && a.item.famille) || '').trim();
    function dessinerMesures(r = calcul()) {
      const zone = $('#arr-mesures'), ferme = intouchable(), unites = { kg: 'en kilos', 'm³': 'en mètres cubes', '%': 'en pour cent' };
      zone.hidden = !r.mesures.length;
      if (!r.mesures.length) { zone.innerHTML = ''; return; }
      const noms = C.liste(r.mesures.map(m => m.nom)), taux = r.mesures.find(m => m.k === 'taux'), pese = C.liste(r.mesures.filter(m => m.k !== 'taux').map(m => m.nom)), familles = [...new Set(r.lignes.map(familleDe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), reste = r.lignes.length - PAR_PAGE;
      zone.innerHTML = `<div class="arr-h"><h3>${h(noms.charAt(0).toUpperCase() + noms.slice(1))} de chaque article</h3>${taux && !ferme ? `<div class="arr-tous"><span class="fl">Le même taux pour</span>${familles.length > 1 ? `<select data-taux-famille aria-label="Le même taux pour quels articles"><option value="">tous les articles</option>${familles.map(x => `<option value="${h(x)}">${h(x)}</option>`).join('')}</select>` : '<span class="small muted">tous</span>'}<span class="arr-pc"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-taux-tous aria-label="Taux de douane, le même pour tous ces articles, en pour cent"><i>%</i></span></div>` : ''}</div>
        <p class="small muted">${[pese && !ferme ? `Tape ${pese} de toute la ligne, pas d'une pièce : c'est ce que donne la liste de colisage de l'usine.<span class="arr-coller"> Une colonne copiée d'un tableur se colle d'un coup, depuis la première case.</span>` : '', taux ? 'Le taux que ta déclaration en douane donne à chaque article : il partage les droits, leur montant reste celui que tu as tapé.' : ''].filter(Boolean).join(' ')}</p>
        <table class="arr-t arr-mes" data-sans-cartes><thead><tr><th>Article</th>${r.mesures.map(m => `<th class="r">${m.titre} (${m.u})</th>`).join('')}</tr></thead>
        <tbody>${r.lignes.slice(0, vue.toutPese ? undefined : PAR_PAGE).map((a, i) => `<tr data-m="${i}"><th scope="row">${h(a.label)}<small>${[h(a.code), `${pct(a.qty)} ${h(C.uniteAccordee(a.qty, a.unit || 'pièce'))}`].filter(Boolean).join(' · ')}</small></th>${r.mesures.map(m => `<td class="r" data-t="${m.titre} (${m.u})"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-mesure="${m.k}" aria-label="${h(a.label)}, ${m.titre.toLowerCase()} ${unites[m.u]}"${ferme ? ' disabled' : ''}></td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr class="arr-total"><th scope="row">Total</th>${r.mesures.map(m => `<td class="r" data-total-de="${m.k}"></td>`).join('')}</tr></tfoot></table>
        ${reste > 0 && !vue.toutPese ? `<div class="arr-pied"><button type="button" class="btn btn-sm" id="arr-tout-peser">Montrer ${reste > 1 ? `les ${reste} autres` : 'le dernier'}</button></div>` : ''}
        <p class="arr-note arr-il-manque" id="arr-manque" role="status" hidden></p>`;
      if ($('#arr-tout-peser')) $('#arr-tout-peser').onclick = () => { vue.toutPese = true; dessinerMesures(); maj(); };
    }

    // ── ce qui se relit à chaque frappe ──
    const poser = (sel, texte) => $$(sel, $('#view')).forEach(x => { if (x.textContent !== texte) x.textContent = texte; });
    const remplir = (x, v) => { if (x && x !== document.activeElement && x.value !== v) x.value = v; };
    function maj(r = calcul()) {
      const p = achat(vue.id), e = vue.e, dev = devisePiece(p), etranger = enDevise(data(), p), page = $('#arr'), coef = r.coef == null ? '—' : nu(r.coef);
      poser('[data-dinars]', argent(r.marchandise)); poser('[data-marchandise]', nu(r.marchandise)); poser('[data-frais]', nu(r.frais)); poser('[data-tva-frais]', r.tvaFrais ? nu(r.tvaFrais) : '—');
      poser('[data-avance]', nu(r.dansPrix)); $$('[data-avance-l]', page).forEach(x => { x.hidden = !r.dansPrix; });
      // Partagés autrement que selon la valeur, les frais ne pèsent plus pareil sur chaque article : ce que coûte un dollar est une moyenne.
      const moyen = r.partage.some(k => k !== 'valeur') ? 'en moyenne ' : '';
      poser('[data-total]', argent(r.total)); poser('[data-coef]', coef); poser('[data-coef-mot]', `1 ${o.symboleDevise(dev)} te revient ${moyen}à`); poser('[data-coef-dit-1]', `1 ${o.symboleDevise(dev)} ${etranger ? '' : 'd\'achat '}te revient ${moyen}à`);
      majMesures(r);
      poser('[data-coef-dit]', r.coef == null ? 'Tape le cours de la déclaration.' : `${nu(r.total)} ÷ ${etranger ? o.argentLu(r.montant, dev) : nu(r.montant)}`);
      const livres = $('[data-livres]', page); livres.hidden = !r.dansPrix || r.coefLivres == null;
      livres.textContent = livres.hidden ? '' : `Pour tes prix, avec l'avance d'impôt. Dans ton stock et ta comptabilité : ${nu(r.coefLivres)} ${base()}, sans elle.`;
      r.enLigne.forEach(x => { const c = $(`tr[data-ligne="${x.rang}"] [data-ligne-dt]`, page); if (c) c.textContent = nu(x.base); });
      e.lignes.forEach(l => {
        const tr = $(`tr[data-l="${l.cle}"]`, page); if (!tr) return;
        const t = $('[data-tva]', tr), montant = C.round3(l.ht * l.taux / 100);
        if (t) t.textContent = montant ? nu(montant) : '—';
        tr.classList.toggle('arr-manque', !l.fige && l.ht > 0 && !l.qui);
      });
      const fodec = o.fodec(), prix = r.lignes.map(a => prixDe(a, e, co(), fodec));
      $$('tr[data-i]', page).forEach(tr => {
        const a = r.lignes[Number(tr.dataset.i)], x = prix[Number(tr.dataset.i)], marge = $('[data-marge]', tr);
        $('[data-cout]', tr).textContent = nu(a.cout);
        remplir(marge, x.tapee != null && x.tapee !== '' ? o.frChiffre(x.tapee) : x.marge != null ? o.frChiffre(Math.round(x.marge * 10) / 10) : '');
        marge.closest('.arr-pc').classList.toggle('perte', x.perte);
        if ($('[data-pht]', tr)) $('[data-pht]', tr).textContent = nu(x.ht);
        remplir($('[data-ttc]', tr), x.ttc != null ? nu(x.ttc) : '');
        $('[data-actuel]', tr).textContent = x.perte ? 'tu vends à perte' : x.change && x.actuel ? `aujourd'hui ${nu(x.actuel)}` : '';
      });
      const change = prix.filter((x, i) => x.change && r.lignes[i].item).length, bouton = $('#arr-appliquer');
      if (bouton) bouton.disabled = !change;
      $('#arr-dit-prix').textContent = !bouton ? '' : change ? `${pl(change, 'prix change', 'prix changent')} dans ton catalogue` : 'Tape une marge ou un prix : rien ne change dans ton catalogue avant « Appliquer ces prix ».';
      const avecItem = r.lignes.map((a, i) => (a.item ? prix[i] : null)).filter(Boolean), commune = nb(e.marge) > 0 && avecItem.length && avecItem.every(x => x.tapee === nb(e.marge));
      remplir($('[name=marge]', page), commune ? o.frChiffre(nb(e.marge)) : '');
      const num = String(e.declaration || '').trim(), jumelle = num ? (data().purchases || []).find(f => f.approchePour && f.approchePour !== p.id && pieceDeDouane(f) && String(f.number || '').trim() === num) : null, dit = $('#arr-jumelle');
      dit.hidden = !jumelle; dit.textContent = jumelle ? `Ce numéro est déjà celui de l'arrivage ${C.referenceAchat(achat(jumelle.approchePour) || jumelle, data())}. C'est normal si une seule déclaration couvre les deux factures.` : '';
      const pieces = [...r.plan.ecrire.map(x => ({ f: x.piece, la: !!x.avant })), ...[...new Set([...e.lignes.filter(l => l.fige).map(l => l.piece), ...e.ailleurs.map(a => a.piece)])].map(id => ({ f: achat(id), la: true })).filter(x => x.f)];
      $('#arr-pieces').innerHTML = pieces.map(({ f, la }) => `<li><span>${la ? `<a href="#/achat/${h(f.id)}">${h(nomQui(f.supplierId))}</a>` : h(nomQui(f.supplierId))}</span><b>${h(C.money(C.purchaseTotals(f, co()).netToPay, f.currency || base()))}</b></li>`).join('');
      const s = sale(), dot = $('#dirty-dot'); if (dot) dot.hidden = !s;
      o.reportDirty();
    }

    function majMesures(r) {
      const page = $('#arr'), ouvert = autrement(), ferme = intouchable(), dit = $('#arr-partage'), etat = ouvert ? 'choix' : ferme ? 'ferme' : 'valeur';
      $('.arr-frais', page).classList.toggle('partage', ouvert);
      if (dit.dataset.etat !== etat) {
        dit.dataset.etat = etat; dit.hidden = ouvert && ferme;
        dit.innerHTML = ouvert ? `Sous chaque frais, choisis comment il se répartit entre les articles. ${o.info('arr.selon')}` : `Ces frais se répartissent selon la valeur de chaque article.${ferme ? '' : ` <button type="button" class="arr-lien" id="arr-selon">Répartir autrement…</button> ${o.info('arr.selon')}`}`;
        if ($('#arr-selon')) $('#arr-selon').onclick = () => { vue.autrement = true; maj(); const x = $('.arr-selon select', page); if (x) x.focus(); };
      }
      if (!r.mesures.length) return;
      $$('tr[data-m]', page).forEach(tr => r.mesures.forEach(m => { const v = m.dites[Number(tr.dataset.m)], x = $(`[data-mesure="${m.k}"]`, tr); remplir(x, v == null ? '' : o.frChiffre(v)); x.classList.toggle('manque', v == null); }));
      r.mesures.forEach(m => poser(`[data-total-de="${m.k}"]`, m.k === 'taux' ? '' : m.manque.length === r.lignes.length ? '—' : `${o.frChiffre(m.total)} ${m.u}`));
      const e = vue.e, manques = r.mesures.filter(m => m.manque.length), frais = k => [...e.lignes, ...e.ailleurs].filter(l => l.selon === k).map(l => (l.nom || '').trim() || 'ce frais').concat(r.enLigne.filter(x => e.surFacture[x.rang] === k).map(x => x.label));
      const note = $('#arr-manque'); note.hidden = !manques.length;
      note.textContent = manques.map(m => `Il manque ${m.nom} de ${m.manque.length === 1 ? `« ${m.manque[0]} »` : pl(m.manque.length, 'article')} : en attendant, ${C.liste(frais(m.k).map(x => `« ${x} »`))} se ${frais(m.k).length > 1 ? 'répartissent' : 'répartit'} selon la valeur.`).join(' ');
    }

    function brancher(p, ferme) {
      const page = $('#arr'), e = vue.e, de = x => e.lignes.find(l => l.cle === x.closest('tr').dataset.l);
      const articleDe = x => calcul().lignes[Number(x.closest('tr').dataset.i)];
      o.bindDateFields(page);
      const lier = l => {
        const el = $(`[data-combo="qui-${l.cle}"]`, page); if (!el || ferme) return;
        const choisir = v => { if (v !== l.qui && !l.tauxTape && !l.piece) { l.taux = tauxPropose(data(), l.k, v); const s = $('[data-taux]', el.closest('tr')); if (s) s.value = String(l.taux); } l.qui = v; maj(); };
        o.bindCombo(el, { items: personnes(l), placeholder: '+ À qui ?', onPick: choisir,
          onAdd: nom => o.supplierForm(null, s => { el.setItems(personnes({ ...l, qui: s.id }), s.id); choisir(s.id); }, { name: nom }) });
      };
      e.lignes.forEach(lier);
      page.addEventListener('input', ev => {
        const x = ev.target;
        if (x.matches('[data-ht]')) de(x).ht = lu(x);
        else if (x.matches('[data-nom]')) de(x).nom = x.value;
        else if (x.matches('[data-mesure]')) mesurer(p, e, calcul().lignes[Number(x.closest('tr').dataset.m)], x.dataset.mesure, x.value.trim() === '' ? null : lu(x));
        else if (x.matches('[data-taux-tous]')) {
          const famille = $('[data-taux-famille]', page), v = x.value.trim() === '' ? null : lu(x);
          calcul().lignes.filter(a => !famille || !famille.value || familleDe(a) === famille.value).forEach(a => mesurer(p, e, a, 'taux', v));
        }
        else if (x.matches('[name=declaration]')) e.declaration = x.value;
        else if (x.matches('[name=cours]')) e.cours = lu(x) || '';
        else if (x.matches('[name=tvaDouane]')) e.tvaDouane = lu(x);
        else if (x.matches('[name=avance]')) e.avance = lu(x);
        else if (x.matches('[data-marge], [data-ttc]')) {
          const a = articleDe(x), mode = x.matches('[data-ttc]') ? 'ttc' : 'marge', v = o.lireMontant(x.value);
          if (x.value.trim() === '' || !Number.isFinite(v)) delete e.prix[a.cle]; else e.prix[a.cle] = { mode, valeur: v };
        } else if (x.matches('[name=marge]')) {
          const v = x.value.trim() === '' ? '' : lu(x); e.marge = v;
          calcul().lignes.filter(a => a.item).forEach(a => { if (v === '') delete e.prix[a.cle]; else e.prix[a.cle] = { mode: 'marge', valeur: v }; });
        } else return;
        maj();
      });
      page.addEventListener('change', ev => {
        const x = ev.target;
        if (x.matches('[data-taux]')) { const l = de(x); l.taux = nb(x.value); l.tauxTape = true; }
        else if (x.matches('[data-selon], [data-selon-ligne], [data-selon-piece]')) {
          const tr = x.closest('tr');
          if (x.matches('[data-selon]')) de(x).selon = x.value; else if (x.matches('[data-selon-ligne]')) e.surFacture[tr.dataset.ligne] = x.value; else e.ailleurs.find(a => a.piece === tr.dataset.ailleurs).selon = x.value;
          vue.autrement = true; dessinerMesures();
        } else if (x.matches('[data-taux-famille]')) { $('[data-taux-tous]', page).value = ''; return; }
        else if (x.matches('[name=dateDouane]')) e.date = x.value;
        else if (x.matches('[name=avanceDansPrix]')) e.avanceDansPrix = x.checked;
        else return;
        maj();
      });
      // Une case quittée s'écrit comme les autres : le prix arrondi, la marge d'un prix tapé, un cours à trois décimales (« 3,400 »).
      page.addEventListener('focusout', ev => {
        const x = ev.target; if (!x.matches('[data-marge], [data-ttc], [name=marge], [name=cours], [data-mesure]')) return;
        setTimeout(() => { if (!page.isConnected) return; if (x.name === 'cours' && nb(e.cours) > 0) remplir(x, o.frChiffre(nb(e.cours), 3)); maj(); }, 0);
      });
      // Une colonne copiée de la liste de colisage se colle d'un coup : une rangée par article à partir de la case, et les colonnes voisines avec elle.
      page.addEventListener('paste', ev => {
        const x = ev.target, t = x.matches && x.matches('[data-mesure]') && ev.clipboardData ? ev.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '') : '';
        if (!/[\n\t]/.test(t)) return;
        ev.preventDefault();
        const r = calcul(), cles = r.mesures.map(m => m.k), depuis = Number(x.closest('tr').dataset.m), colonne = cles.indexOf(x.dataset.mesure);
        t.split('\n').slice(0, r.lignes.length - depuis).forEach((rangee, i) => rangee.split('\t').slice(0, cles.length - colonne).forEach((v, j) => {
          const lue = v.replace(/[^\d.,\s\u00a0\u202f]/g, '').trim(); mesurer(p, e, r.lignes[depuis + i], cles[colonne + j], /\d/.test(lue) ? Math.max(0, o.lireMontant(lue)) : null);
        }));
        x.blur(); maj();
      });
      // Entrée descend dans la colonne, comme dans un tableur.
      page.addEventListener('keydown', ev => {
        const x = ev.target, mesure = x.dataset && x.dataset.mesure, col = ev.key === 'Enter' && (mesure ? `data-mesure="${mesure}"` : ['data-ht', 'data-marge', 'data-ttc'].find(k => x.hasAttribute && x.hasAttribute(k))); if (!col) return;
        ev.preventDefault();
        const cases = $$(`[${col}]:not([disabled])`, page), suivante = cases[cases.indexOf(x) + (ev.shiftKey ? -1 : 1)];
        if (suivante) { suivante.focus(); suivante.select(); } else x.blur();
      });
      $$('[data-arrondi]', page).forEach(b => { b.onclick = () => { e.arrondi = nb(b.dataset.arrondi); $$('[data-arrondi]', page).forEach(y => y.setAttribute('aria-pressed', String(y === b))); maj(); }; });
      if ($('#arr-autre')) $('#arr-autre').onclick = () => {
        const l = autreFrais(e), corps = $('.arr-frais tbody', page), garde = document.createElement('tbody'), siennes = $$('tr[data-l]', corps);
        garde.innerHTML = rangFrais(l, false); corps.insertBefore(garde.firstElementChild, siennes.length ? siennes[siennes.length - 1].nextElementSibling : null);
        lier(l); maj(); $(`tr[data-l="${l.cle}"] [data-nom]`, page).focus();
      };
      if ($('#arr-tout')) $('#arr-tout').onclick = () => { vue.tout = true; o.render(true); };
      if ($('#arr-appliquer')) $('#arr-appliquer').onclick = appliquer;
      if ($('#save')) $('#save').onclick = enregistrer;
    }

    // ── enregistrer ──
    // Ce qui manque pour écrire, avec la case à remplir ; `court` : la même chose, dite dans la question de sortie.
    function manque(p, e) {
      const ici = (l, sel) => `tr[data-l="${l.cle}"] ${sel}`;
      if (!e.date) return { champ: '[name=dateDouane]', dit: 'Donne la date de la déclaration : la TVA et les frais entrent dans son mois.', court: 'donne la date de la déclaration' };
      if (enDevise(data(), p) && !(nb(e.cours) > 0)) return { champ: '[name=cours]', dit: `Tape le cours de la déclaration : combien vaut 1 ${o.symboleDevise(devisePiece(p))} en dinars ? Sans lui, aucun coût ne se calcule.`, court: 'tape le cours de la déclaration' };
      const l = e.lignes.find(x => !x.fige && (x.ht > 0 || (x.k === 'droits' && (e.tvaDouane > 0 || e.avance > 0))) && (!x.qui || (x.k === 'autre' && !x.nom.trim())));
      if (!l) return null;
      return !l.nom.trim() ? { champ: ici(l, '[data-nom]'), dit: 'Donne un nom à ce frais, ou vide son montant.', court: 'donne un nom à chaque frais' }
        : { champ: ici(l, '.combo-btn'), dit: `À qui as-tu payé « ${l.nom.trim()} » ? Choisis la personne, ou vide le montant.`, court: `dis à qui tu as payé « ${l.nom.trim()} »` };
    }
    // La Recette des douanes devient un fournisseur la première fois : ses pièces se lisent dans les achats comme les autres.
    function ficheDeLaDouane() {
      const s = { id: C.uid(), name: 'Recette des douanes', contact: '', matricule: '', address: '', phone: '', email: '', rib: '', bank: '', notes: 'Créée par SkanFact pour les droits et la TVA payés à la douane.', paymentTermsDays: 0, withholdingRate: 0, douane: true };
      data().suppliers.push(s); return s.id;
    }
    // Des pièces que la comptabilité a déjà validées : la question se pose avant d'y toucher. `false` : la personne renonce.
    async function accordDuComptable(touchees) {
      const d = data(), validees = [];
      for (const f of touchees) { const x = await o.ecritureDe(f).catch(() => null); if (x && x.statut === 'validee') validees.push(f); }
      if (!validees.length) return true;
      const n = validees.length > 1;
      if (await o.choiceDialog(n ? 'Modifier des pièces déjà validées ?' : 'Modifier une pièce déjà validée ?', `La comptabilité a validé ${n ? 'les écritures' : 'l\'écriture'} de ${validees.map(f => C.referenceAchat(f, d)).join(', ')}. Si tu enregistres, ${n ? 'elles seront contre-passées et de nouvelles partiront' : 'elle sera contre-passée et une nouvelle partira'}, à revalider.`, 'Enregistrer quand même', null, 'Annuler') !== 'a') return false;
      validees.forEach(o.retenirValidee);
      return true;
    }
    // (1.390.488) Les articles de cette facture qui étaient au catalogue sans entrer en stock : ils y entrent avec elle, et leur coût se calcule. Ce qu'on a
    // déjà tapé dans la page y reste.
    async function suivre() {
      const p = achat(vue.id);
      for (const partie of C.articlesHorsStock(data(), p).articles.some(c => !c.tracked) ? ['purchases', 'catalog'] : ['purchases']) if (o.enLecture(partie)) { toast(o.refusLecture(partie), true); return; }
      if (o.closedBlock(p.date, 'Cet achat') || !await accordDuComptable([p])) return;
      const lignes = copie(p.lines), mis = C.mettreEnStock(data(), p), ids = mis.suivis.map(c => c.id), n = new Set(mis.liens.map(x => x.article.id)).size, dit = `${pl(n, 'article entre', 'articles entrent')} en stock avec cette facture`, validee = o.dateDansLaPeriodeValidee([p.date]);
      o.save(true); o.render(true);
      if (validee) o.direAuComptableApres(dit, { fait: 'de mettre en stock', plur: n > 1, quoi: `des articles de l'achat ${C.referenceAchat(p, data())}, daté du ${C.fmtDate(validee)}` });
      else o.toastUndo(dit, () => {
        const la = achat(p.id); if (la) la.lines = lignes;
        data().catalog.forEach(c => { if (ids.includes(c.id)) c.tracked = false; });
        o.save(true); o.render(true);
      });
    }
    // (1.390.499) Une ligne de la facture elle-même, comptée dans le coût de ses articles ou laissée en charge. Ni la facture, ni son écriture, ni ce qu'on doit
    // ne changent ; ce qu'on a déjà tapé dans la page y reste.
    function compter(rangs, oui) {
      const p = achat(vue.id);
      if (o.enLecture('purchases')) { toast(o.refusLecture('purchases'), true); return; }
      if (!rangs.length || o.closedBlock(p.date, 'Cet achat')) return;
      const lignes = copie(p.lines), un = rangs.length === 1, nom = un ? `« ${String(p.lines[rangs[0]].label || 'Frais').trim()} »` : pl(rangs.length, 'ligne');
      rangs.forEach(i => C.poserDestination(p.lines[i], oui ? 'approche' : 'charge'));
      o.save(true); o.render(true);
      o.toastUndo(oui ? `${nom} ${un ? 'compte' : 'comptent'} dans le coût des articles` : `${nom} reste en charge`, () => { const la = achat(p.id); if (la) la.lines = lignes; o.save(true); o.render(true); });
    }
    async function enregistrer() {
      const p = achat(vue.id), e = vue.e, d = data();
      if (o.enLecture('purchases')) { toast(o.refusLecture('purchases'), true); return false; }
      const illisible = o.dateIllisibleDans($('#view')); if (illisible) { refus(illisible, o.DATE_ILLISIBLE); return false; }
      const m = manque(p, e); if (m) { refus(m.champ, m.dit); return false; }
      const { plan, coef, partage: cles } = calcul(), { pieces: repartagees, lignes: relues } = plan.partage, ecrites = plan.ecrire.filter(x => x.change), parties = plan.retirer, clos = C.isClosedDate(d, p.date);
      const cours = enDevise(d, p) && !clos && nb(e.cours) !== nb(p.exchangeRate), garde = { declaration: String(e.declaration || '').trim(), date: e.date, avanceDansPrix: e.avanceDansPrix, arrondi: nb(e.arrondi), marge: e.marge, prix: e.prix };
      const retenu = !clos && JSON.stringify(garde) !== JSON.stringify(p.arrivage || null);
      if (!ecrites.length && !parties.length && !cours && !retenu && !repartagees.length && !relues) { toast('Tout est déjà enregistré.'); return true; }
      if (ecrites.some(x => !x.avant) && o.licenceBlock('Enregistrer les frais d\'un arrivage', 'achats')) return false;
      if (o.closedBlock(ecrites.map(x => x.piece.date), 'La déclaration de cet arrivage', { changerDate: () => { const x = $('#arr-1 .d-txt'); if (x) { x.focus(); x.select(); } } })) return false;
      const joints = parties.filter(f => (f.attachments || []).length);
      if (joints.length && !await o.confirmDialog(`Enlever ${joints.length > 1 ? 'les pièces' : 'la pièce'} de ${joints.map(f => nomQui(f.supplierId)).join(', ')} ? ${joints.length > 1 ? 'Elles ne portent' : 'Elle ne porte'} plus aucun frais de cet arrivage, et ${joints.length > 1 ? 'leurs justificatifs partent avec elles' : 'son justificatif part avec elle'}.`, 'Enlever et enregistrer', true)) return false;
      const touchees = [...ecrites.filter(x => x.avant).map(x => x.avant), ...parties, ...(cours ? [p] : [])];
      if (!await accordDuComptable(touchees)) return false;
      const avant = { p: copie(p), anciennes: copie(touchees.filter(f => f.id !== p.id).concat(repartagees.map(f => achat(f.id)))), nees: ecrites.filter(x => !x.avant).map(x => x.piece.id) }, neuve = ecrites.some(x => x.piece.supplierId === DOUANE) ? ficheDeLaDouane() : '';
      ecrites.forEach(({ piece }) => {
        if (piece.supplierId === DOUANE) piece.supplierId = neuve;
        const i = d.purchases.findIndex(f => f.id === piece.id); if (i >= 0) d.purchases[i] = piece; else d.purchases.push(piece);
      });
      repartagees.forEach(f => { d.purchases[d.purchases.findIndex(x => x.id === f.id)] = f; });
      if (relues) p.lines = relues;
      parties.forEach(f => o.forget('purchases', f.id, f.number || '')); d.purchases = d.purchases.filter(f => !parties.some(x => x.id === f.id));
      if (cours) p.exchangeRate = nb(e.cours);
      if (!clos) p.arrivage = copie(garde);
      const validee = o.dateDansLaPeriodeValidee(ecrites.map(x => x.piece.date)), n = plan.ecrire.length;
      o.save(true); vue = null; o.clearGuard(); o.render(true);
      const dit = `Enregistré${n ? ` : ${pl(n, 'pièce d\'achat', 'pièces d\'achat')}` : ''}${coef != null ? `, 1 ${o.symboleDevise(devisePiece(p))} te revient ${cles.some(k => k !== 'valeur') ? 'en moyenne ' : ''}à ${argent(coef)}` : ''}`;
      if (validee) o.direAuComptableApres(dit, { fait: 'd\'enregistrer', plur: true, quoi: `les frais de l'arrivage ${C.referenceAchat(p, d)}, datés du ${C.fmtDate(validee)}` });
      else o.toastUndo(dit, () => {
        const dd = data(), rendues = new Set(avant.anciennes.map(f => f.id)), la = achat(avant.p.id);
        avant.nees.forEach(id => o.forget('purchases', id, ''));
        dd.purchases = dd.purchases.filter(f => !avant.nees.includes(f.id) && !rendues.has(f.id)).concat(avant.anciennes);
        dd.deleted = (dd.deleted || []).filter(t => !rendues.has(t.id));
        if (la) { la.exchangeRate = avant.p.exchangeRate; if (avant.p.arrivage) la.arrivage = avant.p.arrivage; else delete la.arrivage; if (relues) la.lines = avant.p.lines; }
        o.save(true); vue = null; o.render(true);
      });
      return true;
    }

    // Les prix ne changent dans le catalogue qu'ici : l'arrivage s'enregistre d'abord, puis chaque article prend le sien.
    async function appliquer() {
      if (o.enLecture('catalog')) { toast(o.refusLecture('catalog'), true); return; }
      const fodec = o.fodec(), choix = calcul().lignes.filter(a => a.item).map(a => ({ id: a.item.id, x: prixDe(a, vue.e, co(), fodec) })).filter(y => y.x.change);
      if (!choix.length || (sale() && !await enregistrer())) return;
      const avant = [];
      choix.forEach(({ id, x }) => { const it = data().catalog.find(c => c.id === id); if (!it) return; avant.push({ id, unitPrice: it.unitPrice, prixEtiquette: it.prixEtiquette, sansEtiquette: it.sansEtiquette }); poserPrix(it, x, co()); });
      o.save(true); o.render(true);
      o.toastUndo(`${pl(avant.length, 'prix de vente changé', 'prix de vente changés')} dans ton catalogue`, () => {
        avant.forEach(a => { const it = data().catalog.find(c => c.id === a.id); if (!it) return; ['unitPrice', 'prixEtiquette', 'sansEtiquette'].forEach(k => { if (a[k] === undefined) delete it[k]; else it[k] = a[k]; }); });
        o.save(true); o.render(true);
      });
    }
    return { dessiner };
  }

  return { FRAIS, CATEGORIE, DOUANE, MESURES, lire, autreFrais, mesurer, pieces, calculer, prixDe, poserPrix, prixActuel, tauxPropose, duCalcul, pourquoiFigee, enDevise, ficheDouane, ecran };
});
