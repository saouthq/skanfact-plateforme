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

  // (1.390.503, manque n° 3 des vidéos) Un conteneur porte souvent plusieurs factures : `p` est la première, l'écran est le sien, ses frais sont ceux de toutes. Une
  // ligne se nomme par son rang sur la première, par sa facture et son rang sur une autre ; chacune garde sa monnaie et son cours.
  const factures = (data, p) => C.facturesDeLArrivage(data, p);
  const cleDe = (p, m, i) => (m.id === p.id ? i : `${m.id}/${i}`);
  const coursDe = (p, e, m) => (m.id === p.id ? e.cours : e.coursDe[m.id]);
  const coursEcrit = m => (m.exchangeRate === '' || m.exchangeRate == null ? '' : nb(m.exchangeRate) || '');
  const rattachees = (data, p) => { const ids = new Set(factures(data, p).map(m => m.id)); return (data.purchases || []).filter(f => ids.has(f.approchePour) && !ids.has(f.id) && f.kind !== 'acompte'); };
  // Celles qu'on peut y ranger : une facture de marchandises qui n'est dans aucun arrivage, au mois ouvert ; la plus proche en date d'abord.
  const aRanger = (data, p) => C.enLot(() => {
    const dedans = new Set(factures(data, p).map(m => m.id)), loin = x => Math.abs(C.daysBetween(p.date, x.date) || 0);
    return (data.purchases || []).filter(x => !dedans.has(x.id) && (x.kind || 'facture') === 'facture' && !x.approchePour && factures(data, x).length < 2 && !C.isClosedDate(data, x.date)
      && ((x.lines || []).some(l => l.destination === 'stock' && nb(l.qty) > 0) || C.articlesHorsStock(data, x).articles.length)).sort((a, b) => loin(a) - loin(b) || (a.id < b.id ? -1 : 1));
  });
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
    const vus = new Map(), connus = new Set((data.suppliers || []).filter(s => !s.archived).map(s => s.id)), dIci = new Set(rattachees(data, p).map(f => f.id));
    (data.purchases || []).filter(f => f.approchePour && !dIci.has(f.id) && duCalcul(f)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0))
      .forEach(f => f.lines.forEach(l => { if (l.douane !== 'tva' && l.frais !== 'autre' && !vus.has(l.frais)) vus.set(l.frais, { qui: connus.has(f.supplierId) ? f.supplierId : '', taux: nb(l.vatRate), selon: C.cleDePartage(l) }); }));
    return vus;
  }
  // Ce que pesait l'unité de chaque article la dernière fois qu'on l'a dit, et son taux : sa case part de là, et se corrige.
  function mesuresConnues(data) {
    const vues = new Map();
    (data.purchases || []).filter(f => (f.kind || 'facture') === 'facture' && (f.lines || []).some(l => MESURES.some(m => estDit(l[m.champ])))).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0))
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
    const garde = p.arrivage || {}, cp = (data.company || {}).calculPrix || {};
    const e = { declaration: garde.declaration || '', date: garde.date || aujourdhui, cours: coursEcrit(p), coursDe: {}, lignes: [], ailleurs: [], vues: new Set(), tvaDouane: 0, avance: 0,
      douane: '', douaneFigee: '', avanceDansPrix: !!garde.avanceDansPrix, arrondi: garde.arrondi != null ? nb(garde.arrondi) : nb(cp.arrondi), marge: garde.marge != null ? garde.marge : cp.mode === 'marge' && nb(cp.valeur) > 0 ? nb(cp.valeur) : '',
      prix: JSON.parse(JSON.stringify(garde.prix || {})), suite: 0, surFacture: {}, mesures: {} };
    accorder(data, p, e); e.dateAvant = e.date;
    return relireLesFactures(data, p, e);
  }
  // Les pièces de frais de l'arrivage, telles que l'écran les tient : une neuve y entre (elle prend la case vide de son nom), une partie en sort. Une facture sortie
  // de l'arrivage emmène ses frais, un autre appareil peut en avoir saisi un : gardé tel quel, l'écran effaçait l'un et recopiait l'autre. Vrai si quelque chose a changé.
  function accorder(data, p, e) {
    const siennes = rattachees(data, p), ids = new Set(siennes.map(f => f.id)), neuves = siennes.filter(f => !e.vues.has(f.id)), change = neuves.length > 0 || [...e.vues].some(id => !ids.has(id));
    if (!change && e.lignes.length) return false;
    e.lignes = e.lignes.filter(l => !l.piece || ids.has(l.piece)); e.ailleurs = e.ailleurs.filter(a => ids.has(a.piece)); e.vues = ids;
    if (e.douane && !ids.has(e.douane)) Object.assign(e, { douane: '', douaneFigee: '', tvaDouane: 0, avance: 0 });
    const laDouane = e.douane || e.tvaDouane || e.avance ? null : neuves.find(f => duCalcul(f) && pieceDeDouane(f)) || null, montants = new Map(C.fraisDApproche(data, p.id).pieces.map(x => [x.id, x.montant]));
    const entrer = l => { const i = e.lignes.findIndex(x => x.k === l.k && x.k !== 'autre' && !x.piece && !(nb(x.ht) > 0)); if (i < 0) e.lignes.push(l); else e.lignes[i] = l; };
    neuves.forEach(f => {
      if (!duCalcul(f) || (pieceDeDouane(f) && f !== laDouane)) {
        const cles = [...new Set((f.lines || []).filter(chargeDe).map(C.cleDePartage))];
        e.ailleurs.push({ piece: f.id, qui: f.supplierId || '', montant: montants.get(f.id) || 0, selon: cles.length > 1 ? '' : cles[0] || 'valeur', clos: C.isClosedDate(data, f.date) }); return;
      }
      const fige = pourquoiFigee(data, f);
      f.lines.forEach((l, rang) => {
        if (l.douane !== 'tva') entrer({ k: RANG.has(l.frais) ? l.frais : 'autre', nom: l.label || '', qui: f.supplierId || '', ht: nb(l.unitPrice), taux: nb(l.vatRate), piece: f.id, rang, fige, selon: C.cleDePartage(l) });
      });
      if (f === laDouane && !f.lines.some(l => l.douane === 'droits')) entrer({ k: 'droits', nom: FRAIS[0].nom, qui: f.supplierId || '', ht: 0, taux: 0, piece: f.id, rang: -1, fige, selon: 'valeur' });
    });
    if (laDouane) Object.assign(e, { douane: laDouane.id, douaneFigee: pourquoiFigee(data, laDouane), declaration: e.declaration || laDouane.number || '', date: laDouane.date || e.date, dateAvant: laDouane.date || e.date,
      tvaDouane: nb((laDouane.lines.find(l => l.douane === 'tva') || {}).tvaDouane), avance: nb(laDouane.avanceImpot) });
    const habitude = habitudes(data, p);
    FRAIS.forEach(f => {
      if (e.lignes.some(l => l.k === f.k)) return;
      const h = habitude.get(f.k), qui = h && h.qui ? h.qui : f.k === 'droits' ? ficheDouane(data) : '';
      e.lignes.push({ k: f.k, nom: f.nom, qui, ht: 0, taux: h ? h.taux : tauxPropose(data, f.k, qui), piece: '', rang: -1, fige: '', selon: (h && h.selon) || 'valeur' });
    });
    e.lignes.sort((a, b) => (RANG.has(a.k) ? RANG.get(a.k) : 99) - (RANG.has(b.k) ? RANG.get(b.k) : 99));
    e.lignes.forEach(l => { if (!l.cle) l.cle = `l${e.suite++}`; });
    return change;
  }
  // Ce que l'écran garde des factures elles-mêmes : le cours de chacune, la clé de ses frais comptés dans le coût, et ce qu'on sait de chaque article. Une ligne qui
  // change de place pendant qu'on tape (« Le compter dans le coût », « Les suivre en stock »), une facture qui entre dans l'arrivage ou en sort : l'écran suit.
  function relireLesFactures(data, p, e) {
    let connues = null;
    const surFacture = {}, mesures = {}, cours = {};
    factures(data, p).forEach(m => {
      if (m.id !== p.id) cours[m.id] = m.id in e.coursDe ? e.coursDe[m.id] : coursEcrit(m);
      (m.lines || []).forEach((l, i) => {
        const k = cleDe(p, m, i);
        if (C.ligneAuCout(l, m)) surFacture[k] = e.surFacture[k] == null ? C.cleDePartage(l) : e.surFacture[k];
        if (l.destination !== 'stock' || !(nb(l.qty) > 0)) return;
        if (e.mesures[k]) { mesures[k] = e.mesures[k]; return; }
        connues = connues || mesuresConnues(data);
        const item = C.itemOfLine(l, data), x = (item && connues.get(item.id)) || {};
        mesures[k] = Object.fromEntries(MESURES.map(z => [z.k, estDit(l[z.champ]) ? nb(l[z.champ]) : x[z.k] == null ? null : x[z.k]]));
      });
    });
    return Object.assign(e, { surFacture, mesures, coursDe: cours });
  }
  // Ce qu'on tape pour un article entier (« 240 kg » pour ses 200 pièces) se garde à l'unité sur chacune de ses lignes ; une case vidée ne dit plus rien.
  function mesurer(e, a, k, v) { a.rangs.forEach(r => { e.mesures[r] = { ...e.mesures[r], [k]: v == null ? null : k === 'taux' ? v : v / a.nombre }; }); }
  // Une même déclaration, une même monnaie : le cours tapé pour une facture vaut pour celles qui avaient le même, ou aucun. Elles se comptent en entrant dans la
  // case : à moitié tapé (« 3,1 » pour « 3,16 »), un cours ressemble à celui d'une autre.
  function memeCours(data, p, e, id) {
    const ms = factures(data, p), m = ms.find(x => x.id === id), le = x => nb(coursDe(p, e, x));
    return ms.filter(x => x === m || (devise(x, data.company) === devise(m, data.company) && !C.isClosedDate(data, x.date) && (!(le(x) > 0) || le(x) === le(m)))).map(x => x.id);
  }
  const poserCours = (p, e, ids, v) => ids.forEach(id => { if (id === p.id) e.cours = v; else e.coursDe[id] = v; });
  const autreFrais = e => { const l = { cle: `l${e.suite++}`, k: 'autre', nom: '', qui: '', ht: 0, taux: 0, piece: '', rang: -1, fige: '', selon: 'valeur' }; e.lignes.push(l); return l; };
  const chargeDe = l => l.destination !== 'stock' && l.destination !== 'immobilisation';
  // Ce que les frais de l'écran demandent à chaque article : le poids, le volume, le taux.
  const mesuresUtiles = e => { const cles = new Set([...e.lignes, ...e.ailleurs].map(l => l.selon).concat(Object.values(e.surFacture))); return MESURES.filter(m => cles.has(m.k)); };

  // Changer la façon de partager un frais ne touche aucun montant : la clé s'écrit donc aussi sur une pièce réglée, en devise ou saisie sur sa page (`pieces`).
  // Sur les factures de marchandise (`relues` : celles où quelque chose change, et leurs lignes) : la clé de leurs propres frais, et ce qu'on a dit de chaque
  // article. Un mois clôturé ne bouge pas.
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
    const utiles = mesuresUtiles(e), autre = (x, y) => JSON.stringify(x) !== JSON.stringify(y), relues = factures(data, p).filter(m => !C.isClosedDate(data, m.date)).map(m => ({ id: m.id, lines: (m.lines || []).map((l, i) => {
      const x = { ...l }, k = cleDe(p, m, i), dit = e.mesures[k];
      if (e.surFacture[k] != null && C.ligneAuCout(l, m)) poserCle(x, e.surFacture[k]);
      if (dit) utiles.forEach(z => { if (estDit(dit[z.k])) x[z.champ] = dit[z.k]; else delete x[z.champ]; });
      return x;
    }), avant: m.lines })).filter(x => autre(x.lines, x.avant || []));
    return { pieces: [...pieces.values()].filter(f => autre(f, (data.purchases || []).find(x => x.id === f.id))), relues };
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
        if (f.date === e.dateAvant && decale) { f.date = e.date; if (f.dueDate) f.dueDate = C.addDays(f.dueDate, decale); C.rattacherFrais(data, f, f.approchePour); }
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
    const lignes = new Map(plan.partage.relues.map(x => [x.id, x.lines])), siennes = factures(data, p).map(m => ({ ...m, exchangeRate: enDevise(data, m) ? nb(coursDe(p, e, m)) : 1, lines: lignes.get(m.id) || m.lines || [] })), par = new Map(siennes.map(m => [m.id, m]));
    return { siennes, v: { ...data, purchases: (data.purchases || []).filter(f => !enleves.has(f.id)).map(f => par.get(f.id) || ecrites.get(f.id) || f).concat(plan.ecrire.filter(x => !connus.has(x.piece.id)).map(x => x.piece)) } };
  }
  const enDevise = (data, p) => devise(p, data.company) !== devise(null, data.company);

  // Une facture de l'arrivage, telle qu'elle serait une fois l'écran enregistré. (1.390.499) Ce qu'elle porte en plus de ses articles : le transport de l'usine compté
  // dans leur coût (`enLigne`), et ce qui reste en charge (`horsCout`). Tant que son cours manque, ses dollars ne valent aucun dinar.
  function lireFacture(data, p, m) {
    const co = data.company || {}, t = C.purchaseTotals(m, co), sansCours = enDevise(data, m) && !(nb(m.exchangeRate) > 0);
    const ls = m.lines.map((l, i) => ({ l, ou: C.destinationDe(l, m), dit: { rang: cleDe(p, m, i), label: String(l.label || '').trim() || 'Frais', montant: C.round3(nb(l.qty) * nb(l.unitPrice)) } }));
    const enCharge = ls.filter(x => x.ou !== 'stock' && x.ou !== 'immobilisation' && x.dit.montant > 0), montant = somme(ls.filter(x => x.ou === 'stock' && nb(x.l.qty) > 0).map(x => nb(x.l.qty) * nb(x.l.unitPrice)));
    const enLigne = enCharge.filter(x => x.ou === 'approche').map(x => ({ ...x.dit, base: sansCours ? null : C.purchaseTotals({ ...m, lines: [x.l], fees: 0, avanceImpot: 0 }, co).base.cout.charge }));
    return { id: m.id, devise: devise(m, co), etrangere: enDevise(data, m), sansCours, montant, marchandise: sansCours ? null : t.base.cout.stock, part: 0, avance: 0, enLigne, horsCout: enCharge.filter(x => x.ou !== 'approche').map(x => x.dit),
      ailleursFacture: C.round3(t.totalTTC - t.totalVAT - montant - somme(enLigne.map(x => x.montant))) };
  }
  // Tout ce que l'écran affiche. `coefs` : par monnaie, ce qu'une unité revient à coûter, en dinars. Vide tant qu'un cours manque.
  function calculer(data, p, e, nouvelle) {
    relireLesFactures(data, p, e);
    const co = data.company || {}, plan = pieces(data, p, e, nouvelle), { siennes, v } = suppose(data, p, e, plan), fs = siennes.map(m => lireFacture(data, p, m)), sansCours = fs.some(f => f.sansCours);
    // Un avoir qui rend une partie d'un transport écrit sur une facture se lit avec lui ; sans le cours de cette facture, ni l'un ni l'autre ne valent de dinars.
    const fa = C.fraisDApproche(v, p.id), sienne = x => x.achat || p.id, muets = new Set(fs.filter(f => f.sansCours).map(f => f.id)), siens = fa.pieces.filter(x => x.enLigne);
    const frais = C.round3(fa.total - somme(siens.filter(x => muets.has(sienne(x))).map(x => x.montant))), rendus = siens.filter(x => x.id !== sienne(x) && !muets.has(sienne(x))).map(x => ({ piece: x.id, montant: x.montant }));
    const avance = somme(rattachees(v, p).map(f => C.purchaseTotals(f, co).base.avanceImpot)), dansPrix = e.avanceDansPrix ? avance : 0, articles = new Map();
    siennes.forEach((m, n) => {
      const f = fs[n], couts = C.coutsDeRevient(v, m), partsAvance = C.repartitionApproche(v, m, dansPrix), rangs = m.lines.map((l, i) => i).filter(i => m.lines[i].destination === 'stock' && nb(m.lines[i].qty) > 0);
      rangs.forEach((i, k) => {
        const l = m.lines[i], x = couts[k], item = C.itemOfLine(l, data), qty = nb(l.qty), cle = item ? item.id : `=${String(l.label || '').trim().toLowerCase()}`, avanceIci = partsAvance.get(i) || 0;
        const a = articles.get(cle) || { cle, item: item || null, label: (item && item.label) || l.label || 'Article', code: (item && item.code) || '', unit: l.unit || (item && item.unit) || '', suivi: x.suivi, attend: false, qty: 0, prix: 0, avant: 0, part: 0, avance: 0, rangs: [], devises: new Set() };
        a.rangs.push(cleDe(p, m, i)); a.devises.add(f.devise); a.qty += qty; a.prix += qty * nb(l.unitPrice); a.avant += qty * x.avant; a.part += x.part; a.avance += avanceIci;
        if (x.suivi && x.apres == null) a.attend = true;
        f.part += x.part; f.avance += avanceIci;
        articles.set(cle, a);
      });
    });
    // Un article acheté dans deux monnaies à la fois : son prix d'achat moyen se lit en dinars.
    const lignes = [...articles.values()].map(a => { const une = a.devises.size === 1; return { cle: a.cle, item: a.item, label: a.label, code: a.code, unit: a.unit, suivi: a.suivi, attend: a.attend, rangs: a.rangs, nombre: a.qty, qty: C.round3(a.qty),
      devise: une ? [...a.devises][0] : devise(null, co), prix: une ? C.round3(a.prix / a.qty) : sansCours ? null : C.round3(a.avant / a.qty),
      revient: sansCours ? null : C.round3(Math.max(0, (a.avant + a.part) / a.qty)), cout: sansCours ? null : C.round3(Math.max(0, (a.avant + a.part + a.avance) / a.qty)) }; });
    const marchandise = sansCours ? null : somme(fs.map(f => f.marchandise)), total = sansCours ? null : C.round3(marchandise + frais + dansPrix), monnaies = [...new Set(fs.map(f => f.devise))];
    const parMonnaie = monnaies.map(d => {
      const xs = fs.filter(f => f.devise === d), montant = somme(xs.map(f => f.montant)), livres = sansCours ? null : monnaies.length < 2 ? C.round3(marchandise + frais) : somme(xs.map(f => f.marchandise + f.part)), tout = sansCours ? null : monnaies.length < 2 ? total : C.round3(livres + somme(xs.map(f => f.avance)));
      return { devise: d, montant, total: tout, coef: tout != null && montant > 0 ? C.round3(tout / montant) : null, coefLivres: tout != null && montant > 0 ? C.round3(livres / montant) : null };
    }), chiffrees = parMonnaie.filter(c => c.montant > 0), coefs = chiffrees.length ? chiffrees : parMonnaie.slice(0, 1);
    // Ce que chaque article dit de lui, et ceux à qui il manque quelque chose : en attendant, leurs frais se partagent selon la valeur.
    const quantites = new Map(siennes.flatMap(m => m.lines.map((l, i) => [cleDe(p, m, i), nb(l.qty)]))), mesures = mesuresUtiles(e).map(m => {
      const dites = lignes.map(a => (!a.rangs.every(r => estDit(e.mesures[r][m.k])) ? null : m.k === 'taux' ? e.mesures[a.rangs[0]].taux : sixDecimales(a.rangs.reduce((s, r) => s + e.mesures[r][m.k] * quantites.get(r), 0))));
      return { ...m, dites, total: sixDecimales(dites.reduce((s, x) => s + nb(x), 0)), manque: lignes.filter((a, i) => dites[i] == null).map(a => a.label) };
    });
    const cles = new Set(siennes.flatMap(m => C.partageDesFrais(v, m)));
    return { plan, sansCours, factures: fs, coefs, montant: coefs[0].montant, marchandise, frais, avance, dansPrix, total, mesures, partage: C.CLES_DE_PARTAGE.map(c => c[0]).filter(k => cles.has(k)), coef: coefs[0].coef, coefLivres: coefs[0].coefLivres,
      ailleursFacture: fs[0].ailleursFacture, enLigne: fs.flatMap(f => f.enLigne), rendus, horsCout: fs[0].horsCout, lignes,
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

  // ---------- estimer avant de commander ----------
  // (1.390.510, manque n° 7 des vidéos ; docs/commandes-fournisseurs.md, C13) Une commande à l'usine se décide sur ce que chaque article reviendra, pas sur son prix en dollars.
  // Ce que les frais ont ajouté au prix de l'usine sur le dernier arrivage dans cette monnaie : une PART, pas un coefficient, car le cours d'aujourd'hui n'est pas celui d'alors. C'est le
  // calcul de SA page, l'avance d'impôt comprise quand on l'y compte. En mer et sans sa douane, il lui en manque : on remonte au précédent. null : rien à proposer.
  function dernierePart(data, dev) {
    return C.enLot(() => {
      const achats = data.purchases || [], enMer = new Set(C.achatsEnRoute(data).map(x => x.achat.id)), vus = new Set();
      const portent = new Set(achats.flatMap(x => (x.approchePour ? [x.approchePour] : (x.lines || []).some(l => l.approche) ? [x.id] : [])));
      const siens = achats.filter(x => (x.kind || 'facture') === 'facture' && !x.approchePour && devise(x, data.company) === dev && (x.lines || []).some(l => l.destination === 'stock' && nb(l.qty) > 0))
        .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')) || nb(y.createdAt) - nb(x.createdAt));
      for (const p of siens) {
        if (vus.has(p.id)) continue;
        const ensemble = factures(data, p); ensemble.forEach(m => vus.add(m.id));
        if (!ensemble.some(m => portent.has(m.id)) || (ensemble.some(m => enMer.has(m.id)) && !rattachees(data, p).some(pieceDeDouane))) continue;
        const r = calculer(data, p, lire(data, p, p.date)), ici = r.coefs.find(c => c.devise === dev), marchandise = somme(r.factures.filter(m => m.devise === dev).map(m => nb(m.marchandise)));
        if (ici && marchandise > 0 && nb(ici.total) > marchandise) return { achat: p, part: ici.total / marchandise - 1 };
      }
      return null;
    });
  }
  // Un coefficient se lit : trois décimales, comme sur la page de l'arrivage ; quatre chiffres qui comptent quand la monnaie vaut moins d'un dinar (1 ¥ = 0,02441 DT).
  const coefLu = x => (x >= 1 ? C.round3(x) : Number(x.toPrecision(4)));
  // `est`, gardé sur la commande : le coefficient OU les frais prévus en dinars (le dernier tapé des deux), la marge voulue et l'arrondi. Sans rien taper : le cours de la commande, et la part
  // des frais du dernier arrivage (`vu`). Des frais tapés se répartissent selon la valeur, et leur total tombe juste : le coefficient ne s'arrondit qu'à l'écran. Le transport écrit sur la
  // commande n'est pas un article : il compte dans le coût des autres, et `frais` est ce qui vient en plus.
  function estimer(data, commande, fodec, vu) {
    const co = data.company || {}, est = commande.estimation || {}, cp = co.calculPrix || {}, cours = nb(commande.exchangeRate), decimales = C.decimalsFor(co.currency);
    const chiffrees = (commande.lines || []).filter(l => nb(l.qty) > 0 && nb(l.unitPrice) > 0), estFrais = l => !C.itemOfLine(l, data) && C.ligneDeFrais(l.label, l.qty, C.refDeLigne(l)), valeur = xs => somme(xs.map(l => nb(l.qty) * nb(l.unitPrice)));
    const achete = chiffrees.filter(l => !estFrais(l)), montant = valeur(achete), port = montant ? valeur(chiffrees.filter(estFrais)) : 0;
    const propose = cours > 0 && vu && montant > 0 ? coefLu(cours * (1 + Math.max(vu.part, port / montant))) : null, tape = nb(est.coef) > 0 ? 'coef' : est.frais != null ? 'frais' : '';
    const coef = tape === 'coef' ? nb(est.coef) : tape === 'frais' ? (cours > 0 && montant > 0 ? cours + (nb(est.frais) + port * cours) / montant : null) : propose;
    const marge = est.marge != null ? est.marge : cp.mode === 'marge' && nb(cp.valeur) > 0 ? nb(cp.valeur) : '', arrondi = est.arrondi != null ? nb(est.arrondi) : nb(cp.arrondi);
    const lignes = achete.map(l => {
      const item = C.itemOfLine(l, data), tva = tvaDeVente(item, co, fodec), cout = coef ? C.round3(nb(l.unitPrice) * coef) : null, actuel = prixActuel(item, co, fodec);
      const prix = (mode, valeur, pas) => (cout ? C.calculPrix({ mode, valeur, arrondi: pas, decimales, cout, tva }) : { ok: false }), laisse = actuel ? prix('ttc', actuel, 0) : { ok: false }, vise = nb(marge) > 0 && item ? prix('marge', marge, arrondi) : { ok: false };
      return { label: l.label || (item && item.label) || 'Article', code: (item && item.code) || '', unit: l.unit || (item && item.unit) || '', qty: nb(l.qty), prix: nb(l.unitPrice), cout, actuel, marge: laisse.ok ? laisse.tauxMarge : null, vise: vise.ok ? (vise.cible != null ? vise.cible : vise.ttc) : null };
    });
    return { cours, coef, propose, tape, marge, arrondi, lignes, montant, port, total: coef ? C.round3(montant * coef) : null, frais: tape === 'frais' ? nb(est.frais) : coef && cours > 0 ? C.round3(montant * (coef - cours) - port * cours) : null, part: coef && cours > 0 ? coef / cours - 1 : null };
  }

  // ---------- la page ----------
  // `o` : ce que les autres écrans utilisent déjà (la liste déroulante, le champ date, le garde-fou, les refus). La page ne se redessine
  // pas pendant la frappe : `maj` repose seulement ce qui se lit, et laisse la case où l'on tape.
  const PAR_PAGE = 60, ARRONDIS = [0, 0.1, 0.5, 1];
  const SELON = { valeur: 'selon la valeur', quantite: 'selon la quantité', poids: 'selon le poids', volume: 'selon le volume', taux: 'selon le taux' };
  const copie = x => JSON.parse(JSON.stringify(x));
  // Ce qui, sur l'écran, s'enregistre : une case à zéro ne dit rien, elle ne fait pas demander « quitter sans enregistrer ? ».
  const empreinte = e => JSON.stringify([e.declaration, e.date, nb(e.cours), Object.entries(e.coursDe).map(([id, c]) => [id, nb(c)]), e.lignes.filter(l => l.ht > 0 || l.piece).map(l => [l.cle, l.nom, l.qui, l.ht, l.taux, l.selon]), e.tvaDouane, e.avance, e.avanceDansPrix, e.arrondi, nb(e.marge), e.prix,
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
    const nomFacture = m => C.referenceAchat(m, data()), leCours = d => `1 ${o.symboleDevise(d)}`;

    // Une facture d'achat comme partout ailleurs, à la date de la déclaration et en dinars. La douane se paie comptant.
    const nouvelle = (qui, date) => {
      const sup = qui && qui !== DOUANE ? o.supplierById(qui) : null, f = o.newPurchase('facture', sup ? sup.id : '');
      f.date = date || f.date;
      return Object.assign(f, { dueDate: C.addDays(f.date, qui === DOUANE || (sup && sup.douane) ? 0 : o.delaiAchat(f.supplierId)), withholdingRate: sup ? C.tauxRetenueFournisseur(sup, f.date) : 0, currency: base(), exchangeRate: 1 });
    };
    const calcul = () => calculer(data(), achat(vue.id), vue.e, nouvelle);
    // (1.390.510) Ce qu'on avait prévu en passant la commande, sous ce qu'un dollar coûte vraiment : une fois par commande et par monnaie.
    const prevu = ms => {
      const vues = new Map(ms.flatMap(m => C.commandesDeLAchat(data(), m)).map(id => (data().supplierOrders || []).find(x => x.id === id)).filter(x => x && nb((x.estimation || {}).retenu) > 0).map(x => [x.id, x]));
      return vues.size ? `<p class="small muted" id="arr-prevu">Prévu ${[...vues.values()].map(x => `sur <a href="#/commandef/${h(x.id)}">${h(x.number || 'ta commande')}</a> : ${h(leCours(x.currency))} à ${nu(x.estimation.retenu)} ${h(base())}`).join(' ; ')}.</p>` : '';
    };
    const ouvrir = p => { const e = lire(data(), p, C.today()); return { id: p.id, e, base: empreinte(e), tout: false, autrement: false, toutPese: false }; };
    // (1.390.502) Sous le nom de chaque frais, comment il se partage. La valeur va à presque tout le monde : le choix ne se montre qu'à qui le demande (« Répartir
    // autrement… »), ou dès qu'un frais s'en sert.
    const intouchable = () => o.enLecture('purchases') || factures(data(), achat(vue.id)).some(m => C.isClosedDate(data(), m.date));
    const autrement = () => vue.autrement || [...vue.e.lignes, ...vue.e.ailleurs].some(l => l.selon !== 'valeur') || Object.values(vue.e.surFacture).some(k => k !== 'valeur');
    const caseSelon = (attr, cle, nom, douane, fige) => `<span class="arr-selon">${fige ? h(SELON[cle] || 'de plusieurs façons') : `<select ${attr} aria-label="${h(nom)}, comment il se répartit">${cle ? '' : '<option value="" selected>de plusieurs façons</option>'}${Object.keys(SELON)
      .filter(k => k !== 'taux' || douane || cle === 'taux').map(k => `<option value="${k}"${k === cle ? ' selected' : ''}>${SELON[k]}</option>`).join('')}</select>`}</span>`;

    // La facture d'une ligne, d'après sa clé, et le rang qu'elle y a.
    const factureDe = k => (String(k).includes('/') ? String(k).slice(0, String(k).lastIndexOf('/')) : vue.id), rangDe = k => Number(String(k).slice(String(k).lastIndexOf('/') + 1));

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
        <td class="r" data-t="Prix d'achat">${a.prix == null ? '—' : h(o.argentLu(a.prix, a.devise))}</td>
        <td class="r arr-cout" data-t="Te revient à" data-cout></td>
        <td class="r" data-t="Marge sur le coût"><span class="arr-pc"><input type="text" inputmode="decimal" data-montant data-signe autocomplete="off" class="num" data-marge aria-label="${h(dit)}, marge sur le coût en pour cent"${non ? ' disabled' : ''}><i>%</i></span></td>
        ${tva ? '<td class="r" data-t="Vente HT" data-pht></td>' : ''}
        <td class="r arr-ttc" data-t="${tva ? 'Vente TTC' : 'Prix de vente'}"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-ttc aria-label="${h(dit)}, prix de vente${tva ? ' TTC' : ''}"${non ? ' disabled' : ''}><small data-actuel></small></td></tr>`;
    }

    // Ce qu'une facture porte sans qu'on le compte : des articles pas encore en stock (1.390.488 : au catalogue, mais pas suivis, ou suivis depuis ; leur ligne en
    // charge se disait « hors articles (transport, emballage…) »), et le transport écrit dessus (1.390.499 ; la page disait « retire-le de la facture », et la facture
    // devenait fausse). `une` : la facture est seule, on dit « cette facture » ; à plusieurs, chacune se nomme.
    function aCote(m, f, une, ferme) {
      const dev = devisePiece(m), nom = nomFacture(m), attente = o.stockOuvert() ? C.articlesHorsStock(data(), m) : { liens: [], articles: [] }, n = attente.articles.length, plusieurs = n > 1, neufs = attente.articles.some(c => !c.tracked);
      const enCharge = somme(attente.liens.filter(x => m.lines[x.rang].destination !== 'stock').map(x => nb(m.lines[x.rang].qty) * nb(m.lines[x.rang].unitPrice)));
      const attendues = new Set(attente.liens.map(x => (une ? x.rang : cleDe(achat(vue.id), m, x.rang)))), aCompter = f.horsCout.filter(x => !attendues.has(x.rang)), dAutre = C.round3(f.ailleursFacture - enCharge - somme(aCompter.map(x => x.montant))), seul = aCompter.length === 1;
      const nommer = xs => `${xs.slice(0, 3).map(x => `« ${h(x.label)} »`).join(', ')}${xs.length > 3 ? ` et ${pl(xs.length - 3, 'autre')}` : ''} (${h(o.argentLu(somme(xs.map(x => x.montant)), dev))})`;
      const clos = C.isClosedDate(data(), m.date), figee = clos ? 'Le mois de cette facture est clôturé : son coût ne change plus.' : ferme ? 'Le propriétaire ou un administrateur peut le compter.' : '';
      const pourquoiPas = clos ? 'Le mois de cette facture est clôturé : elle ne les fait plus entrer en stock.' : ferme || (neufs && o.enLecture('catalog')) ? 'Le propriétaire ou un administrateur peut les faire entrer.' : '';
      const geste = classe => (pourquoiPas ? `<span class="small">${pourquoiPas}</span>` : `<button type="button" class="btn${classe}"${une ? ' id="arr-suivre"' : ''} data-suivre="${h(m.id)}">${plusieurs ? 'Les' : 'Le'} ${neufs ? 'suivre' : 'mettre'} en stock</button>`);
      const id = x => (une ? ` id="${x}"` : ''), de = une ? 'cette facture' : h(nom);
      return { n, plusieurs, neufs, geste, html: `${n ? `<div class="warn-box arr-attend"${id('arr-attend')}><span><b>${plusieurs ? `${n} articles de ${de} n'entrent` : `« ${h(attente.articles[0].label)} »${une ? '' : ` (${de})`} n'entre`} pas en stock.</b> ${enCharge > 0 ? `${plusieurs ? 'Leurs lignes restent' : 'Sa ligne reste'} en charge (${h(o.argentLu(enCharge, dev))}), hors de ce coût.` : `${plusieurs ? 'Leur' : 'Sa'} part des frais reste une charge.`}</span>${geste(' btn-sm')}</div>` : ''}
        ${aCompter.length ? `<div class="warn-box arr-attend"${id('arr-ailleurs')}><span>${une ? 'Cette facture' : de} porte aussi ${nommer(aCompter)}, en charge : ce coût ne ${seul ? 'le' : 'les'} compte pas.</span>${figee ? `<span class="small">${figee}</span>` : `<button type="button" class="btn btn-sm"${id('arr-compter')} data-compter="${h(aCompter.map(x => x.rang).join(' '))}">${seul ? 'Le' : 'Les'} compter dans le coût</button>`}</div>` : ''}
        ${dAutre > 0.0005 ? `<p class="small muted arr-note"${id('arr-reste')}>${une ? 'Et' : `Sur ${de},`} ${h(o.argentLu(dAutre, dev))} d'autre chose (timbre, frais ou matériel), hors de ce coût.</p>` : ''}` };
    }

    // Les factures d'un arrivage qui en compte plusieurs : chacune son montant, son cours, et ce qu'elle fait en dinars.
    const caseCours = (m, attr, ferme) => `<input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" ${attr} value="${coursDe(achat(vue.id), vue.e, m) ? h(o.frChiffre(coursDe(achat(vue.id), vue.e, m), 3)) : ''}"${ferme || C.isClosedDate(data(), m.date) ? ' disabled' : ''}>`;
    const tableau = (p, ms, r, ferme) => `<table class="arr-t arr-factures" id="arr-factures" data-sans-cartes><thead><tr><th>Facture</th><th class="r">Montant</th><th class="r">Cours ${o.info('arr.cours')}</th><th class="r">En dinars</th><th></th></tr></thead>
      <tbody>${ms.map((m, n) => { const nom = nomFacture(m), f = r.factures[n]; return `<tr data-f="${h(m.id)}"><th scope="row"><a href="#/achat/${h(m.id)}">${h(nom)}</a><small>${[m.supplierId ? h(o.supplierName(m.supplierId)) : '', C.fmtDate(m.date)].filter(Boolean).join(' · ')}</small></th>
        <td class="r" data-t="Montant"><b>${h(o.argentLu(f.montant, f.devise))}</b></td><td class="r arr-c" data-t="Cours">${f.etrangere ? `<span>${h(leCours(f.devise))} =</span>${caseCours(m, `${m.id === p.id ? 'name="cours"' : `data-cours="${h(m.id)}"`} aria-label="Cours de la déclaration pour ${h(nom)}"`, ferme)}` : '<span class="arr-rien">—</span>'}</td>
        <td class="r arr-dt" data-t="En dinars"><b data-dinars-de="${h(m.id)}"></b></td><td class="r arr-ote">${m.id === p.id || ferme ? '' : `<button type="button" class="arr-x" data-sortir="${h(m.id)}" aria-label="Sortir ${h(nom)} de cet arrivage" title="Sortir ${h(nom)} de cet arrivage">✕</button>`}</td></tr>`; }).join('')}</tbody></table>`;
    // Les autres factures de marchandises, à choisir ; ce que chacune a déjà de frais vient avec elle.
    const autresFactures = (p, avecFrais = new Set((data().purchases || []).map(f => f.approchePour))) => aRanger(data(), p).map(x => { const qui = x.supplierId ? o.supplierName(x.supplierId) : '';
      return { v: x.id, label: [nomFacture(x), qui].filter(Boolean).join(' · '), sub: [C.fmtDate(x.date), o.argentLu(C.purchaseTotals(x, co()).totalHT, devisePiece(x)), avecFrais.has(x.id) ? 'avec ses frais' : ''].filter(Boolean).join(' · '), text: `${x.number || ''} ${qui} ${x.subject || ''}` }; });

    // (1.390.508) Un conteneur en route : le coût se calcule déjà, le stock attend. Le jour où il arrive, toutes ses factures entrent d'un geste.
    const enMer = ms => ms.map(m => C.arriveeDeLAchat(data(), m)).filter(x => x && x.reste > 0);
    function bandeauRoute(ms) {
      const E = enMer(ms);
      if (!E.length) return '';
      const jours = [...new Set(E.map(x => x.attendueLe).filter(Boolean))].sort(), jour = jours[0], passe = !!jour && jour < C.today(), plusieurs = E.length > 1;
      return `<div class="bandeau ${passe ? 'ambre' : 'info'}" id="arr-route" role="status">${o.lfIc('camion', 18)}<span class="txt"><b>${plusieurs ? `${E.length} factures en route` : 'En route'}${jour ? `, ${plusieurs && jours.length > 1 ? 'la première attendue' : `attendue${plusieurs ? 's' : ''}`} ${o.quandAttendu(jour)}` : ''}</b><span>${E.map(x => `${ms.length > 1 ? `${h(nomFacture(x.achat))} : ` : ''}${o.quoiArrive(x.lignes)}`).join(' · ')}. Le coût se calcule déjà ; le stock attend l'arrivée.</span></span>${o.enLecture('receptions') ? '' : '<button type="button" class="btn btn-sm" id="arr-arrivee">Elle est arrivée…</button>'}</div>`;
    }
    function dessiner(parts) {
      const venu = achat(parts[0]);
      if (!venu || (venu.kind || 'facture') !== 'facture' || venu.approchePour) return o.navigate(venu ? `#/achat/${venu.id}` : '#/achats');
      const ms = factures(data(), venu), p = ms[0], seule = ms.length < 2;
      if (!vue || vue.id !== p.id || !sale()) vue = ouvrir(p); else accorder(data(), p, vue.e);
      const e = vue.e, r = calcul(), dev = devisePiece(p), etranger = enDevise(data(), p), ferme = o.enLecture('purchases'), nom = nomFacture(venu), monnaies = [...new Set(r.factures.filter(f => f.etrangere).map(f => f.devise))];
      const tva = C.assujettiTVA(co()), sansPrix = ferme || o.enLecture('catalog'), unites = new Set(r.lignes.map(a => a.unit)), qte = C.round3(r.lignes.reduce((s, a) => s + a.qty, 0));
      const enLigneDit = x => { const m = achat(factureDe(x.rang)), horsBase = enDevise(data(), m); return `${horsBase ? h(o.argentLu(x.montant, devisePiece(m))) : ''}${ferme || C.isClosedDate(data(), m.date) ? '' : `${horsBase ? ' · ' : ''}<button type="button" class="arr-lien" data-oter="${h(x.rang)}">Le laisser en charge</button>`}`; };
      const combien = !r.lignes.length ? '' : unites.size === 1 ? `${pct(qte)} ${C.uniteAccordee(qte, [...unites][0] || 'pièce')}` : pl(r.lignes.length, 'article');
      const retour = `Revenir à l'achat ${nom}`;
      const notes = ms.map((m, i) => aCote(m, r.factures[i], seule, ferme)), { n, plusieurs, neufs, geste } = notes[0], items = ferme ? [] : autresFactures(p);
      $('#view').innerHTML = `<div class="page-head ed-tete arr-tete">
        <button type="button" class="ed-retour-btn" data-retour-liste="#/achat/${h(venu.id)}" aria-label="${h(retour)}" title="${h(retour)}">${o.lfIc('retour', 18, 2.2)}</button>
        <div class="ed-titre"><div class="chemin ed-chemin" role="navigation" aria-label="Chemin"><a href="#/dashboard">Accueil</a><span class="sep" aria-hidden="true">›</span><a href="#/achats">Achats et dépenses</a><span class="sep" aria-hidden="true">›</span><a href="#/achat/${h(venu.id)}">${h(nom)}</a></div>
          <div class="ed-h1"><h1>Coût de revient de l'arrivage</h1>${monnaies.map(d => `<span class="badge envoyée">${d === 'USD' ? 'En dollars' : `En ${h(C.nomsDeDevise(d))}`}</span>`).join('')}<span class="dirty-dot" id="dirty-dot" hidden>Modifications non enregistrées</span></div>
          <div class="small muted">${(seule ? [p.supplierId ? h(o.supplierName(p.supplierId)) : '', p.number ? `facture ${h(p.number)}` : `facture du ${C.fmtDate(p.date)}`, h(combien)] : [`${ms.length} factures : ${ms.map(m => h(nomFacture(m))).join(', ')}`, h(combien)]).filter(Boolean).join(' · ')}</div></div>
        <div class="actions">${r.lignes.length ? `<span class="arr-tel${r.coefs.length > 1 ? ' plusieurs' : ''}"><small data-coef-mot></small>${r.coefs.length > 1 ? r.coefs.map(c => `<b data-coef-tel="${h(c.devise)}"></b>`).join(' ') : '<b data-coef></b>'}</span>${ferme ? '' : `<button type="button" class="btn btn-primary" id="save">${o.lfIc('coche', 16, 2.4)}Enregistrer</button>`}` : ''}</div></div>
      ${bandeauRoute(ms)}
      ${!r.lignes.length && n ? `<div class="panel" id="arr-vide"><h2>${plusieurs ? `Ses ${n} articles n'entrent` : 'Son article n\'entre'} pas en stock</h2><p>${plusieurs ? 'Ils sont' : 'Il est'} dans ton catalogue, mais ${neufs ? `tu ne ${plusieurs ? 'les' : 'le'} suis pas` : plusieurs ? 'leurs lignes sont en charge' : 'sa ligne est en charge'} : aucun prix de revient ne se calcule. ${neufs ? 'Suis' : 'Mets'}-${plusieurs ? 'les' : 'le'} ${neufs ? '' : 'en stock '}à partir de cette facture : ${plusieurs ? 'leurs quantités entrent' : 'sa quantité entre'} en rayon, tes ventes ${plusieurs ? 'les en' : 'l\'en'} font sortir.</p><div class="actions">${geste(' btn-primary')}</div></div>`
        : !r.lignes.length ? `<div class="panel" id="arr-vide"><h2>Aucun article à compter</h2><p>Les frais d'un arrivage augmentent le coût des articles qui entrent en stock, et cette facture n'en a pas. Mets ses lignes « en stock », puis reviens ici.</p><div class="actions"><a class="btn btn-primary" href="#/achat/${h(p.id)}/modifier">Modifier la facture</a></div></div>`
        : `<div class="editor charte buy-editor arr ed-fiche" id="arr" data-devise="${h(base())}"><div class="ed-gauche">
        <div class="panel" id="arr-1"><h2>1. La marchandise</h2><div class="arr-champs${!seule ? ' deux' : etranger ? ' cinq' : ''}">
          <label class="field">${lbl('N° de déclaration en douane', 'arr.declaration')}<input type="text" name="declaration" value="${h(e.declaration)}" maxlength="60" autocomplete="off"${ferme || e.douaneFigee ? ' disabled' : ''}></label>
          ${o.dateFieldHtml(lbl('Date de la déclaration', 'arr.date'), 'dateDouane', e.date, { obligatoire: true, ro: ferme || !!e.douaneFigee })}
          ${!seule ? '' : `<div class="field"><span class="fl">Montant de la facture</span><output class="arr-lu" id="arr-montant">${h(o.argentLu(r.montant, dev))}</output></div>
          ${etranger ? `<label class="field obligatoire">${lbl('Cours de la déclaration', 'arr.cours')}${caseCours(p, 'name="cours"', ferme)}</label>
          <div class="field"><span class="fl">En dinars</span><output class="arr-lu" data-dinars></output></div>` : ''}`}
        </div>${seule ? '' : tableau(p, ms, r, ferme)}${ferme ? '' : `<div class="arr-plus">${o.combo({ name: 'autreFacture', value: '', items, placeholder: '+ Une autre facture dans cet arrivage', search: 'Rechercher : n°, fournisseur…', add: '+ Enregistrer une nouvelle facture' })}</div>`}
        <div class="small arr-note" id="arr-jumelle" hidden></div>
        ${ms.filter(m => enDevise(data(), m) && C.isClosedDate(data(), m.date)).map(m => `<p class="small muted arr-note">Le mois ${seule ? 'de cette facture' : h(C.deNom(nomFacture(m)))} est clôturé : son cours ne change plus.</p>`).join('')}
        ${notes.map(x => x.html).join('')}</div>
        <div class="panel arr-panneau" id="arr-2"><div class="arr-h"><h2>2. Les frais de cet arrivage</h2><span class="small muted">hors taxe ; une case vide ne compte pas</span></div>
          <table class="arr-t arr-frais${autrement() ? ' partage' : ''}" data-sans-cartes><thead><tr><th>Frais</th><th>À qui</th><th class="r">Montant HT</th><th class="r">${motTva()} ${o.info('arr.tva')}</th></tr></thead>
          <tbody>${r.enLigne.map(x => `<tr class="arr-fige" data-ligne="${h(x.rang)}"><th scope="row">${h(x.label)}${caseSelon('data-selon-ligne', e.surFacture[x.rang], x.label, false, intouchable())}</th><td class="arr-qui"><span>Écrit sur ${seule ? 'cette facture' : h(nomFacture(achat(factureDe(x.rang))))}</span><small>${enLigneDit(x)}</small></td><td class="r" data-t="Montant HT"><b data-ligne-dt></b></td><td class="r"></td></tr>`).join('')}${r.rendus.map(x => `<tr class="arr-fige"><th scope="row">Rendu par un avoir</th><td class="arr-qui"><a href="#/achat/${h(x.piece)}">${h(C.referenceAchat(achat(x.piece) || {}, data()))}</a></td><td class="r" data-t="Montant HT"><b>${nu(x.montant)}</b></td><td class="r"></td></tr>`).join('')}${e.lignes.map(l => rangFrais(l, ferme)).join('')}${e.ailleurs.map(a => `<tr class="arr-fige" data-ailleurs="${h(a.piece)}"><th scope="row">Autres frais${caseSelon('data-selon-piece', a.selon, `Autres frais, ${nomQui(a.qui)}`, false, intouchable() || a.clos)}</th><td class="arr-qui"><a href="#/achat/${h(a.piece)}">${h(nomQui(a.qui))}</a><small>${h(C.referenceAchat(achat(a.piece) || {}, data()))} : saisie sur sa page</small></td><td class="r" data-t="Montant HT"><b>${nu(a.montant)}</b></td><td class="r"></td></tr>`).join('')}</tbody>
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
          ${r.coefs.length < 2 ? `<div class="arr-coef"><small data-coef-dit-1></small><p><strong data-coef></strong> <em>${h(base())}</em></p><span data-coef-dit></span></div>`
            : `<div class="arr-coef plusieurs">${r.coefs.map(c => `<div data-monnaie="${h(c.devise)}"><small data-coef-dit-1></small><p><strong data-coef></strong> <em>${h(base())}</em></p><span data-coef-dit></span></div>`).join('')}</div>`}<p class="small muted" data-livres hidden></p>${prevu(ms)}</div>
        <div class="panel" id="arr-hors"><h2>Payé, mais hors du coût</h2>
          <label class="arr-hl">${lbl('TVA à la douane', 'arr.tvaDouane')}${caseMontant('name="tvaDouane"', e.tvaDouane, 'TVA payée à la douane', ferme || e.douaneFigee)}</label><p class="small muted">${tva ? 'Elle se récupère sur ta déclaration du mois.' : 'Tu ne récupères pas la TVA : elle entre dans le coût.'}</p>
          <label class="arr-hl">${lbl('Avance d\'impôt', 'arr.avance')}${caseMontant('name="avance"', e.avance, 'Avance d\'impôt payée à la douane', ferme || e.douaneFigee)}</label><p class="small muted">Elle vient en moins de l'impôt de l'année.</p>
          ${e.douaneFigee ? `<p class="small muted"><a href="#/achat/${h(e.douane)}">La pièce de la douane</a> est ${h(e.douaneFigee === 'mois clôturé' ? 'dans un mois clôturé' : e.douaneFigee)} : ces deux montants se corrigent sur sa page.</p>` : ''}
          <label class="arr-cc"><input type="checkbox" name="avanceDansPrix"${e.avanceDansPrix ? ' checked' : ''}${ferme ? ' disabled' : ''}><span>La compter dans le coût</span></label></div>
        <div class="panel" id="arr-ecrit"><h2>Ce que SkanFact écrit</h2><p class="small muted">Une pièce d'achat par personne payée : la douane, le transporteur, le transitaire… Ta TVA, tes dettes et ta comptabilité restent justes.</p><ul class="arr-pieces" id="arr-pieces"></ul></div>
      </aside></div>`}`;
      if ($('#arr-arrivee')) $('#arr-arrivee').onclick = () => o.noterArrivee(enMer(ms).map(x => x.achat.id), () => o.render(true));
      $$('[data-suivre]', $('#view')).forEach(b => { b.onclick = () => suivre(b.dataset.suivre); });
      $$('[data-compter]', $('#view')).forEach(b => { b.onclick = () => compter(b.dataset.compter.split(' '), true); });
      $$('[data-oter]', $('#view')).forEach(b => { b.onclick = () => compter([b.dataset.oter], false); });
      $$('[data-sortir]', $('#view')).forEach(b => { b.onclick = () => sortir(b.dataset.sortir); });
      const plus = $('[data-combo=autreFacture]', $('#view'));
      if (plus) o.bindCombo(plus, { items, reset: true, placeholder: '+ Une autre facture dans cet arrivage', vide: 'Aucune autre facture de marchandises : enregistre-la d\'abord, elle se proposera ici.', onPick: ranger, onAdd: () => o.navigate('#/achat/new') });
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
      const p = achat(vue.id), e = vue.e, page = $('#arr');
      poser('[data-dinars]', argent(r.marchandise)); poser('[data-marchandise]', nu(r.marchandise)); poser('[data-frais]', nu(r.frais)); poser('[data-tva-frais]', r.tvaFrais ? nu(r.tvaFrais) : '—');
      poser('[data-avance]', nu(r.dansPrix)); $$('[data-avance-l]', page).forEach(x => { x.hidden = !r.dansPrix; });
      // Partagés autrement que selon la valeur, les frais ne pèsent plus pareil sur chaque article : ce que coûte un dollar est une moyenne.
      const moyen = r.partage.some(k => k !== 'valeur') ? 'en moyenne ' : '', horsBase = d => d !== C.normCurrency(base()), une = r.coefs.length < 2;
      poser('[data-total]', argent(r.total)); r.factures.forEach(f => poser(`[data-dinars-de="${f.id}"]`, argent(f.marchandise)));
      // Une monnaie, un chiffre ; deux monnaies, un pour chacune : un dollar et un euro ne reviennent pas au même prix.
      r.coefs.forEach(c => {
        const ici = une ? '' : `[data-monnaie="${c.devise}"] `;
        poser(`[data-coef-tel="${c.devise}"]`, `${leCours(c.devise)} : ${c.coef == null ? '—' : nu(c.coef)}`);
        poser(`${ici}[data-coef]`, c.coef == null ? '—' : nu(c.coef)); poser(`${ici}[data-coef-dit-1]`, `${leCours(c.devise)} ${horsBase(c.devise) ? '' : 'd\'achat '}te revient ${moyen}à`);
        poser(`${ici}[data-coef-dit]`, c.coef == null ? 'Tape le cours de la déclaration.' : `${nu(c.total)} ÷ ${horsBase(c.devise) ? o.argentLu(c.montant, c.devise) : nu(c.montant)}`);
      });
      poser('[data-coef-mot]', une ? `${leCours(r.coefs[0].devise)} te revient ${moyen}à` : `Te revient${moyen ? ' en moyenne' : ''} à`);
      majMesures(r);
      const livres = $('[data-livres]', page), chiffres = r.coefs.filter(c => c.coefLivres != null); livres.hidden = !r.dansPrix || !chiffres.length;
      livres.textContent = livres.hidden ? '' : `Pour tes prix, avec l'avance d'impôt. Dans ton stock et ta comptabilité : ${chiffres.map(c => `${une ? '' : `${leCours(c.devise)} à `}${nu(c.coefLivres)} ${base()}`).join(', ')}, sans elle.`;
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
      const num = String(e.declaration || '').trim(), dIci = new Set(r.factures.map(f => f.id)), jumelle = num ? (data().purchases || []).find(f => f.approchePour && !dIci.has(f.approchePour) && pieceDeDouane(f) && String(f.number || '').trim() === num) : null, dit = $('#arr-jumelle');
      const autre = jumelle ? achat(jumelle.approchePour) : null, etat = jumelle ? jumelle.id : '';
      if (dit.dataset.etat !== etat) {
        dit.dataset.etat = etat; dit.hidden = !jumelle;
        dit.innerHTML = jumelle ? `<span>Ce numéro est déjà celui de l'arrivage ${h(C.referenceAchat(autre || jumelle, data()))} : une seule déclaration couvre les deux factures ?</span>${autre && !o.enLecture('purchases') && aRanger(data(), p).some(x => x.id === autre.id) ? '<button type="button" class="btn btn-sm" id="arr-reunir">Les réunir</button>' : ''}` : '';
        if ($('#arr-reunir')) $('#arr-reunir').onclick = () => ranger(autre.id);
      }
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

    // Chaque case d'un cours, réécrite à trois décimales ; celle qu'on tape reste telle quelle.
    const lesCours = () => { const p = achat(vue.id); factures(data(), p).forEach(m => { const v = nb(coursDe(p, vue.e, m)); if (v > 0) remplir($(m.id === p.id ? '[name=cours]' : `[data-cours="${m.id}"]`, $('#arr')), o.frChiffre(v, 3)); }); };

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
        else if (x.matches('[data-mesure]')) mesurer(e, calcul().lignes[Number(x.closest('tr').dataset.m)], x.dataset.mesure, x.value.trim() === '' ? null : lu(x));
        else if (x.matches('[data-taux-tous]')) {
          const famille = $('[data-taux-famille]', page), v = x.value.trim() === '' ? null : lu(x);
          calcul().lignes.filter(a => !famille || !famille.value || familleDe(a) === famille.value).forEach(a => mesurer(e, a, 'taux', v));
        }
        else if (x.matches('[name=declaration]')) e.declaration = x.value;
        else if (x.matches('[name=cours], [data-cours]')) poserCours(p, e, vue.memes || memeCours(data(), p, e, x.dataset.cours || p.id), lu(x) || '');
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
      page.addEventListener('focusin', ev => { const x = ev.target; vue.memes = x.matches('[name=cours], [data-cours]') ? memeCours(data(), p, e, x.dataset.cours || p.id) : null; });
      // Une case quittée s'écrit comme les autres : le prix arrondi, la marge d'un prix tapé, un cours à trois décimales (« 3,400 »).
      page.addEventListener('focusout', ev => {
        const x = ev.target; if (!x.matches('[data-marge], [data-ttc], [name=marge], [name=cours], [data-cours], [data-mesure]')) return;
        setTimeout(() => { if (!page.isConnected) return; lesCours(); maj(); }, 0);
      });
      // Une colonne copiée de la liste de colisage se colle d'un coup : une rangée par article à partir de la case, et les colonnes voisines avec elle.
      page.addEventListener('paste', ev => {
        const x = ev.target, t = x.matches && x.matches('[data-mesure]') && ev.clipboardData ? ev.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '') : '';
        if (!/[\n\t]/.test(t)) return;
        ev.preventDefault();
        const r = calcul(), cles = r.mesures.map(m => m.k), depuis = Number(x.closest('tr').dataset.m), colonne = cles.indexOf(x.dataset.mesure);
        t.split('\n').slice(0, r.lignes.length - depuis).forEach((rangee, i) => rangee.split('\t').slice(0, cles.length - colonne).forEach((v, j) => {
          const lue = v.replace(/[^\d.,\s\u00a0\u202f]/g, '').trim(); mesurer(e, r.lignes[depuis + i], cles[colonne + j], /\d/.test(lue) ? Math.max(0, o.lireMontant(lue)) : null);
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
      const muette = factures(data(), p).find(m => enDevise(data(), m) && !(nb(coursDe(p, e, m)) > 0));
      if (muette) return { champ: muette.id === p.id ? '[name=cours]' : `[data-cours="${muette.id}"]`, dit: `Tape le cours de la déclaration : combien vaut ${leCours(devisePiece(muette))} en dinars ? Sans lui, aucun coût ne se calcule.`, court: 'tape le cours de la déclaration' };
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
    async function suivre(id) {
      const p = achat(id);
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
    function compter(cles, oui) {
      const p = achat(factureDe(cles[0])), rangs = cles.map(rangDe);
      if (o.enLecture('purchases')) { toast(o.refusLecture('purchases'), true); return; }
      if (!rangs.length || o.closedBlock(p.date, 'Cet achat')) return;
      const lignes = copie(p.lines), un = rangs.length === 1, nom = un ? `« ${String(p.lines[rangs[0]].label || 'Frais').trim()} »` : pl(rangs.length, 'ligne');
      rangs.forEach(i => C.poserDestination(p.lines[i], oui ? 'approche' : 'charge'));
      o.save(true); o.render(true);
      o.toastUndo(oui ? `${nom} ${un ? 'compte' : 'comptent'} dans le coût des articles` : `${nom} reste en charge`, () => { const la = achat(p.id); if (la) la.lines = lignes; o.save(true); o.render(true); });
    }
    // (1.390.503) Une facture entre dans l'arrivage, ou en sort : son montant, son écriture et ce qu'on doit ne changent pas, seul le partage des frais suit. Ses propres
    // frais la suivent (`accorder`), et ce qu'on tapait reste ; ce qu'on a retapé sur SES frais s'enregistre avant qu'elle les emporte.
    function bouger(id, dit, faire) {
      const d = data(), m = achat(id), touchees = [m, ...(d.purchases || []).filter(x => x.arrivageDe === id)];
      if (o.enLecture('purchases')) { toast(o.refusLecture('purchases'), true); return; }
      if (!m || o.closedBlock(touchees.map(x => x.date), 'Cette facture')) return;
      const avant = touchees.map(x => [x.id, x.arrivageDe]);
      faire(m); o.save(true); o.render(true);
      o.toastUndo(dit(nomFacture(m)), () => { avant.forEach(([x, de]) => { const la = achat(x); if (!la) return; if (de) la.arrivageDe = de; else delete la.arrivageDe; }); o.save(true); o.render(true); });
    }
    const ranger = id => bouger(id, nom => `${nom} partage maintenant les frais de cet arrivage`, m => C.rangerDansLArrivage(data(), m, achat(vue.id)));
    const sortir = async id => (sale() && data().purchases.some(f => f.approchePour === id) && !await enregistrer()) || bouger(id, nom => `${nom} ne fait plus partie de cet arrivage`, m => C.sortirDeLArrivage(data(), m));
    async function enregistrer() {
      const p = achat(vue.id), e = vue.e, d = data();
      if (o.enLecture('purchases')) { toast(o.refusLecture('purchases'), true); return false; }
      if (accorder(d, p, e)) { o.render(true); toast('Les frais de cet arrivage ont changé sur un autre appareil : relis-les, puis enregistre.', true); return false; }
      const illisible = o.dateIllisibleDans($('#view')); if (illisible) { refus(illisible, o.DATE_ILLISIBLE); return false; }
      const m = manque(p, e); if (m) { refus(m.champ, m.dit); return false; }
      const { plan, coefs, partage: cles } = calcul(), { pieces: repartagees, relues } = plan.partage, ecrites = plan.ecrire.filter(x => x.change), parties = plan.retirer, clos = C.isClosedDate(d, p.date);
      const autreCours = factures(d, p).filter(m => enDevise(d, m) && !C.isClosedDate(d, m.date) && nb(coursDe(p, e, m)) !== nb(m.exchangeRate)), garde = { declaration: String(e.declaration || '').trim(), date: e.date, avanceDansPrix: e.avanceDansPrix, arrondi: nb(e.arrondi), marge: e.marge, prix: e.prix };
      const retenu = !clos && JSON.stringify(garde) !== JSON.stringify(p.arrivage || null);
      if (!ecrites.length && !parties.length && !autreCours.length && !retenu && !repartagees.length && !relues.length) { toast('Tout est déjà enregistré.'); return true; }
      if (ecrites.some(x => !x.avant) && o.licenceBlock('Enregistrer les frais d\'un arrivage', 'achats')) return false;
      if (o.closedBlock(ecrites.map(x => x.piece.date), 'La déclaration de cet arrivage', { changerDate: () => { const x = $('#arr-1 .d-txt'); if (x) { x.focus(); x.select(); } } })) return false;
      const joints = parties.filter(f => (f.attachments || []).length);
      if (joints.length && !await o.confirmDialog(`Enlever ${joints.length > 1 ? 'les pièces' : 'la pièce'} ${C.deNom(joints.map(f => nomQui(f.supplierId)).join(', '))} ? ${joints.length > 1 ? 'Elles ne portent' : 'Elle ne porte'} plus aucun frais de cet arrivage, et ${joints.length > 1 ? 'leurs justificatifs partent avec elles' : 'son justificatif part avec elle'}.`, 'Enlever et enregistrer', true)) return false;
      const siennes = [...ecrites.filter(x => x.avant).map(x => x.avant), ...parties];
      if (!await accordDuComptable([...siennes, ...autreCours])) return false;
      const avant = { factures: copie(factures(d, p).map(m => ({ id: m.id, exchangeRate: m.exchangeRate, lines: m.lines, arrivage: m.arrivage }))), anciennes: copie(siennes.concat(repartagees.map(f => achat(f.id)))), nees: ecrites.filter(x => !x.avant).map(x => x.piece.id) }, neuve = ecrites.some(x => x.piece.supplierId === DOUANE) ? ficheDeLaDouane() : '';
      ecrites.forEach(({ piece }) => {
        if (piece.supplierId === DOUANE) piece.supplierId = neuve;
        const i = d.purchases.findIndex(f => f.id === piece.id); if (i >= 0) d.purchases[i] = piece; else d.purchases.push(piece);
      });
      repartagees.forEach(f => { d.purchases[d.purchases.findIndex(x => x.id === f.id)] = f; });
      relues.forEach(x => { achat(x.id).lines = x.lines; });
      parties.forEach(f => o.forget('purchases', f.id, f.number || '')); d.purchases = d.purchases.filter(f => !parties.some(x => x.id === f.id));
      autreCours.forEach(m => { m.exchangeRate = nb(coursDe(p, e, m)); });
      if (!clos) p.arrivage = copie(garde);
      const validee = o.dateDansLaPeriodeValidee(ecrites.map(x => x.piece.date)), n = plan.ecrire.length;
      o.save(true); vue = null; o.clearGuard(); o.render(true);
      const dit = `Enregistré${n ? ` : ${pl(n, 'pièce d\'achat', 'pièces d\'achat')}` : ''}${coefs.every(c => c.coef != null) ? `, ${C.liste(coefs.map((c, i) => `${leCours(c.devise)} ${i ? '' : `te revient ${cles.some(k => k !== 'valeur') ? 'en moyenne ' : ''}`}à ${argent(c.coef)}`))}` : ''}`;
      if (validee) o.direAuComptableApres(dit, { fait: 'd\'enregistrer', plur: true, quoi: `les frais de l'arrivage ${C.referenceAchat(p, d)}, datés du ${C.fmtDate(validee)}` });
      else o.toastUndo(dit, () => {
        const dd = data(), rendues = new Set(avant.anciennes.map(f => f.id));
        avant.nees.forEach(id => o.forget('purchases', id, ''));
        dd.purchases = dd.purchases.filter(f => !avant.nees.includes(f.id) && !rendues.has(f.id)).concat(avant.anciennes);
        dd.deleted = (dd.deleted || []).filter(t => !rendues.has(t.id));
        const reprises = new Set(relues.map(x => x.id));
        avant.factures.forEach(m => { const la = achat(m.id); if (!la) return; la.exchangeRate = m.exchangeRate; if (m.arrivage) la.arrivage = m.arrivage; else delete la.arrivage; if (reprises.has(m.id)) la.lines = m.lines; });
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

    // Le panneau d'une commande (1.390.510). `commande` : elle telle qu'elle est à l'écran, qui change pendant la frappe ; `change` : elle est à enregistrer ; `versLeCours` : montrer sa case. Les
    // cases où l'on tape restent en place : seuls les chiffres se reposent (`maj`). Rien ne s'écrit ailleurs que sur la commande : ni pièce, ni stock, ni prix de vente.
    function estimation(zone, commande, change, versLeCours) {
      const tva = C.assujettiTVA(co()), dev = commande().currency, ttc = tva ? ' TTC' : '', un = leCours(dev), vu = dernierePart(data(), devise(commande(), co())), r0 = estimer(data(), commande(), o.fodec(), vu);
      const saisie = (nom, u, dit, large) => `<span class="arr-pc${large ? ' large' : ''}"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" name="${nom}" aria-label="${h(dit)}"><i>${h(u)}</i></span>`;
      let tout = false;
      zone.classList.add('arr-panneau');
      zone.innerHTML = `<div class="arr-h"><h2>Ce que ça te reviendra ${o.info('cf.estimer')}</h2><span class="small muted">Une estimation : rien ne s'écrit en comptabilité.</span></div>
        <div class="arr-regles arr-est"><label class="arr-tous">${lbl('Frais prévus', 'cf.frais')}${saisie('frais', base(), `Les frais prévus pour toute la commande, en ${base()}`, true)}</label>
          <label class="arr-tous">${lbl(`${h(un)} te reviendra à`, 'cf.coef')}${saisie('coef', base(), `Ce que ${un} te reviendra, frais compris, en ${base()}`, true)}</label>
          <label class="arr-tous">${lbl('Marge voulue', 'arr.marge')}${saisie('marge', '%', 'La marge que tu veux sur le coût, en pour cent')}</label>
          <span class="arr-arrondi"><span class="small muted">Arrondir le ${tva ? 'TTC' : 'prix'} à</span><span class="segment petit" role="group" aria-label="Arrondir le prix de vente">${ARRONDIS.map(x => `<button type="button" data-arrondi="${x}" aria-pressed="${r0.arrondi === x}">${x ? h(nu(x)) : 'au millime'}</button>`).join('')}</span></span></div>
        <p class="small muted arr-note" data-dou></p>
        <table class="arr-t arr-prix arr-esti" data-sans-cartes><thead><tr><th>Article</th><th class="r">Prix d'usine</th><th class="r">Te reviendra à</th><th class="r">Tu le vends${ttc}</th><th class="r">À vendre${ttc}</th></tr></thead><tbody></tbody></table>
        <div class="arr-pied"><button type="button" class="btn btn-sm" data-tout hidden></button><span class="small muted" data-total-est></span></div>`;
      const poserCase = (nom, v) => { const x = $(`[name=${nom}]`, zone); if (x !== document.activeElement) x.value = v == null || v === '' ? '' : nom === 'frais' ? nu(v) : o.frChiffre(v); };
      const garder = (k, v) => {
        const c = commande(), est = { ...c.estimation };
        if (k === 'coef' || k === 'frais') { delete est.coef; delete est.frais; }
        if (v === '' || v == null) delete est[k]; else est[k] = v;
        c.estimation = est; change(); maj();
      };
      const deLui = () => { const n = String(vu.achat.number || '').trim(); return `<a href="#/arrivage/${h(vu.achat.id)}">${n ? `la facture ${h(n)}` : 'ta facture'}</a> du ${C.fmtDate(vu.achat.date)}`; }, enPlus = part => `${pct(Math.round(part * 1000) / 10)} %`;
      function dou(r) {
        if (!r.cours) return 'Le cours de la commande manque : le coût en part. <button type="button" class="arr-lien" data-cours>Le saisir</button>';
        if (!r.coef) return `Écris ce que tu penses payer en transport, douane et transitaire, hors TVA : ce que chaque article te reviendra se calcule. Après ton premier arrivage en ${h(C.nomsDeDevise(dev))}, SkanFact te proposera le chiffre.`;
        if (!r.tape) return `Proposé d'après ${deLui()} : les frais y ont ajouté ${enPlus(vu.part)} au prix de l'usine.`;
        const suite = vu && Math.abs(coefLu(r.coef) - r.propose) > 1e-9 ? ` Sur ${deLui()}, c'était ${enPlus(vu.part)}. <button type="button" class="arr-lien" data-reprendre>Reprendre ce chiffre</button>` : '';
        return `${r.part < 0 ? `C'est moins que ton cours, ${o.frChiffre(r.cours)} : il manque les frais.` : `Les frais ajoutent ${enPlus(r.part)} au prix de l'usine.`}${suite}`;
      }
      const dejaDits = r => (r.port ? ` Les frais écrits sur la commande (${o.argentLu(r.port, dev)}) sont déjà comptés : n'ajoute que le reste.` : '');
      function maj() {
        const c = commande(), r = estimer(data(), c, o.fodec(), vu), voulue = nb(r.marge), vues = tout ? r.lignes : r.lignes.slice(0, PAR_PAGE), note = $('[data-dou]', zone);
        // Ce qu'on avait prévu se relit à l'arrivée du conteneur : le chiffre que l'écran a montré, tapé ou proposé.
        if (c.estimation) { if (r.coef) c.estimation.retenu = coefLu(r.coef); else delete c.estimation.retenu; }
        poserCase('coef', r.coef && coefLu(r.coef)); poserCase('frais', r.frais != null && r.frais >= 0 ? r.frais : ''); poserCase('marge', r.marge);
        note.innerHTML = dou(r) + dejaDits(r); note.classList.toggle('arr-il-manque', !r.cours || r.part < 0);
        $('tbody', zone).innerHTML = vues.map(l => `<tr><th scope="row">${h(l.label)}<small>${[l.code, `${pct(l.qty)} ${C.uniteAccordee(l.qty, l.unit || 'pièce')}`].filter(Boolean).map(h).join(' · ')}</small></th>
          <td class="r" data-t="Prix d'usine">${h(o.frMontant(l.prix, dev))} ${h(o.symboleDevise(dev))}</td><td class="r arr-cout" data-t="Te reviendra à">${nu(l.cout)}</td>
          <td class="r" data-t="Tu le vends${ttc}">${l.actuel ? nu(l.actuel) : '—'}${l.marge == null ? '' : `<small class="${l.marge < 0 ? 'perte' : voulue > 0 && l.marge < voulue - 0.05 ? 'juste' : ''}">${l.marge < 0 ? 'à perte' : `marge ${pct(Math.round(l.marge))} %`}</small>`}</td>
          <td class="r" data-t="À vendre${ttc}">${nu(l.vise)}</td></tr>`).join('');
        const plus = $('[data-tout]', zone), n = r.lignes.length - vues.length; plus.hidden = !n; plus.textContent = n > 1 ? `Montrer les ${n} autres` : 'Montrer le dernier';
        $('[data-total-est]', zone).textContent = r.total == null ? '' : `En tout : ${o.argentLu(C.round3(r.montant + r.port), dev)}, soit ${argent(r.total)} une fois chez toi.`;
        const rendre = $('[data-reprendre]', note), cours = $('[data-cours]', note); if (rendre) rendre.onclick = () => garder('coef', ''); if (cours) cours.onclick = versLeCours;
      }
      zone.oninput = ev => { const x = ev.target; if (x.name) garder(x.name, x.value.trim() === '' ? '' : lu(x)); };
      zone.addEventListener('focusout', ev => { if (ev.target.name) setTimeout(maj, 0); });
      $$('[data-arrondi]', zone).forEach(b => { b.onclick = () => { $$('[data-arrondi]', zone).forEach(y => y.setAttribute('aria-pressed', String(y === b))); garder('arrondi', nb(b.dataset.arrondi)); }; });
      $('[data-tout]', zone).onclick = () => { tout = true; maj(); };
      maj();
      return { maj, dev };
    }
    return { dessiner, estimation };
  }

  return { dernierePart, estimer, FRAIS, CATEGORIE, DOUANE, MESURES, lire, accorder, aRanger, autreFrais, mesurer, memeCours, poserCours, pieces, calculer, prixDe, poserPrix, prixActuel, tauxPropose, duCalcul, pourquoiFigee, enDevise, ficheDouane, ecran };
});
