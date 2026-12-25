  // ---------- Trésorerie : la remise de chèques et de traites à la banque (1.390.410) ----------
  // Un chèque reçu se note sur sa facture ; il se dépose ensuite à la banque avec les autres, sur un bordereau de remise.
  // Deux faits à part : le règlement (sa date, son montant) ne bouge jamais quand on le dépose, et la remise se range à côté
  // de lui, sur le règlement même : `remiseBanque: { id, le }`. Le compte est celui du règlement (`accountId`), une seule
  // fois écrit. Un effet à échéance garde aussi son `effet.remisLe` (1.390.224), que tout l'existant lit.
  // `remiseBanque: { deja: true }` : « il y est déjà », sans jour ni bordereau (les chèques d'avant ce lot).
  // Rien ne change dans la comptabilité : À VÉRIFIER avec le comptable, le compte des chèques en main (531) n'est pas tenu à part.
  const CHEQUE_ANCIEN = 60;   // en jours : au-delà, un chèque jamais noté à la banque y est sûrement ; il se montre à part.
  const remiseEnBanqueDe = p => {
    const r = p && p.remiseBanque;
    if (r && r.le) return { id: r.id || '', le: r.le };
    if (r && r.deja) return { id: '', le: '', deja: true };
    const le = p && p.effet && p.effet.remisLe;
    return le ? { id: '', le } : null;
  };
  // Le nom d'une remise : le sien, ou, pour celles d'avant ce lot, son jour et son compte (« déposés ensemble »).
  const cleDeRemise = (data, p) => {
    const r = remiseEnBanqueDe(p);
    return r && r.le ? r.id || `jour:${r.le}|${compteTombe(data, p)}` : '';
  };
  // Chaque chèque ou traite reçu d'un client, un règlement à la fois, d'où qu'il vienne : une facture, un ticket de caisse, une
  // facture d'avant SkanFact. Pas le timbre (1 DT) d'une facture tirée d'un ticket : le serveur l'écrit seul, la remise ne s'y
  // rangerait pas.
  function chequesRecus(data, company) {
    const base = normCurrency((company || {}).currency), noms = new Map(((data && data.clients) || []).map(c => [c.id, c.name || '']));
    const out = [];
    const lire = (d, venteAvant) => (d.payments || []).forEach(p => {
      if ((p.method !== 'cheque' && p.method !== 'traite') || !p.date || !((Number(p.amount) || 0) > 0) || estRejet(p) || estEcart(p)) return;
      out.push({ p, clientId: d.clientId || '', tiers: venteAvant ? noms.get(d.clientId) || '' : nomClientDe(d, data, id => noms.get(id)), piece: d.number || '',
        docId: venteAvant ? '' : d.id, venteAvantId: venteAvant ? d.id : '', devise: normCurrency(venteAvant ? base : d.currency || base),
        montant: venteAvant ? round3(Number(p.amount)) : montantRegle(d, p, company), rejete: !!rejetDuPaiement(d, p) });
    });
    ((data && data.documents) || []).forEach(d => { if (d.type === 'facture') lire(d); });
    ((data && data.ventesAvant) || []).forEach(v => lire(v, true));
    return out;
  }
  // Un seul papier pour plusieurs factures : « un chèque de 1 200,000 DT pour 3 factures » est écrit une part par facture. Le
  // bordereau compte le PAPIER. Ce qui le dit : le même client, le même jour, le même moyen, et le même numéro ; sans numéro,
  // la note que « règle plusieurs factures en un paiement » a posée. Sans l'un ni l'autre, chaque règlement est un papier.
  const NOTE_UN_PAPIER = /^Une? (chèque|traite) de .+ pour \d+ factures : /;
  function papierDe(data, x) {
    const p = x.p, no = String(p.reference || '').replace(/\s+/g, '').toLowerCase();
    const commun = [p.method, x.clientId || (/\d{3}/.test(no) ? '' : x.docId), p.date, x.devise, cleDeRemise(data, p), remiseEnBanqueDe(p) ? 1 : 0].join('|');
    if (/\d{3}/.test(no)) return `${commun}|n|${no}`;
    return NOTE_UN_PAPIER.test(p.note || '') ? `${commun}|t|${p.note}` : `seul|${p.id}`;
  }
  function enPapiers(data, recus) {
    const par = new Map();
    recus.forEach(x => {
      const cle = papierDe(data, x), p = x.p;
      let c = par.get(cle);
      if (!c) par.set(cle, c = { id: p.id, ids: [], type: p.method, numero: String(p.reference || '').trim(), tiers: x.tiers, clientId: x.clientId, pieces: [], docIds: [],
        recuLe: p.effet ? p.effet.recuLe || '' : p.date, echeance: p.effet ? p.date : '', date: p.date, montant: 0, montantPiece: 0, devise: x.devise, compte: compteTombe(data, p),
        banque: '', tireur: '', remisLe: (remiseEnBanqueDe(p) || {}).le || '', remise: cleDeRemise(data, p), pointe: false, rejete: false });
      c.ids.push(p.id);
      if (x.piece && !c.pieces.includes(x.piece)) c.pieces.push(x.piece);
      if (x.docId) c.docIds.push(x.docId);
      c.montant = round3(c.montant + x.montant); c.montantPiece = round3(c.montantPiece + Number(p.amount));
      c.banque = c.banque || (p.cheque || {}).banque || ''; c.tireur = c.tireur || (p.cheque || {}).tireur || '';
      c.pointe = c.pointe || !!p.reconciled; c.rejete = c.rejete || x.rejete;
    });
    return [...par.values()];
  }
  const parDateDePapier = (a, b) => a.date.localeCompare(b.date) || (a.tiers || '').localeCompare(b.tiers || '', 'fr') || a.numero.localeCompare(b.numero);
  // Ce qui est encore en main : ni remis, ni pointé sur un relevé, ni revenu impayé. Un effet dont l'échéance est passée depuis
  // moins de trente jours reste proposé (`passe` : on note souvent la remise le lendemain) ; après, l'argent est sur le compte.
  // `anciens` : les chèques reçus depuis plus de soixante jours. `presse` : ce qui se dépose maintenant, une échéance d'ici cinq
  // jours, ou un chèque sans échéance quand l'entreprise note ses remises (à qui n'en a jamais noté une, on ne réclame rien).
  function chequesARemettre(data, company, todayIso) {
    const t = todayIso || today(), vieux = addDays(t, -CHEQUE_ANCIEN), bientot = addDays(t, 5), passes = addDays(t, -30);
    const cheques = [], anciens = [], recus = chequesRecus(data, company), suivies = recus.some(x => (remiseEnBanqueDe(x.p) || {}).le);
    enPapiers(data, recus.filter(x => !remiseEnBanqueDe(x.p))).forEach(c => {
      if (c.pointe || c.rejete || (c.echeance ? c.echeance <= passes : c.date > t)) return;
      c.passe = !!c.echeance && c.echeance <= t;
      c.presse = c.echeance ? !c.passe && c.echeance <= bientot : suivies;
      if (!c.echeance && c.recuLe < vieux) { c.presse = false; anciens.push(c); } else cheques.push(c);
    });
    const presses = cheques.sort(parDateDePapier).filter(c => c.presse);
    return { cheques, anciens: anciens.sort(parDateDePapier), presses, total: round3(presses.reduce((s, c) => s + c.montant, 0)) };
  }
  // « 2 chèques et 1 traite » : les mots d'une remise, partout les mêmes.
  function direLesCheques(cheques) {
    const t = cheques.filter(c => c.type === 'traite').length, n = cheques.length - t;
    return [n || !t ? `${n} chèque${n > 1 ? 's' : ''}` : '', t ? `${t} traite${t > 1 ? 's' : ''}` : ''].filter(Boolean).join(' et ');
  }
  // Les remises déjà faites, la dernière d'abord. Un chèque revenu impayé reste sur son bordereau (`impayes` les compte) : c'est
  // le papier déposé ce jour-là. `ancienne` : une remise d'avant ce lot, refaite par son jour et son compte.
  function remisesDeBanque(data, company) {
    const par = new Map();
    enPapiers(data, chequesRecus(data, company).filter(x => (remiseEnBanqueDe(x.p) || {}).le)).forEach(c => {
      const r = par.get(c.remise);
      if (r) r.cheques.push(c); else par.set(c.remise, { id: c.remise, le: c.remisLe, ancienne: c.remise.startsWith('jour:'), cheques: [c] });
    });
    return [...par.values()].map(r => {
      const voix = new Map();
      r.cheques.forEach(c => voix.set(c.compte, (voix.get(c.compte) || 0) + 1));
      return { ...r, cheques: r.cheques.sort(parDateDePapier), compte: [...voix.entries()].sort((a, b) => b[1] - a[1])[0][0],
        total: round3(r.cheques.reduce((s, c) => s + c.montant, 0)), impayes: r.cheques.filter(c => c.rejete).length };
    }).sort((a, b) => b.le.localeCompare(a.le) || b.id.localeCompare(a.id));
  }
  // La banque écrite sur le dernier chèque de ce client : la même la fois suivante, le plus souvent.
  function banqueDuDernierCheque(data, clientId) {
    if (!clientId) return '';
    let dernier = null;
    const lire = d => { if (d.clientId === clientId) (d.payments || []).forEach(p => { if (p.cheque && p.cheque.banque && (!dernier || p.date >= dernier.date)) dernier = p; }); };
    ((data && data.documents) || []).forEach(lire); ((data && data.ventesAvant) || []).forEach(lire);
    return dernier ? dernier.cheque.banque : '';
  }
  // Le bordereau : une feuille par nature (les banques prennent les chèques et les traites sur deux bordereaux) et par devise,
  // chacune avec son nombre, son total en chiffres et en lettres. Un chèque se compte dans SA devise.
  function feuillesDeRemise(remise) {
    const par = new Map();
    ((remise && remise.cheques) || []).forEach(c => {
      const cle = `${c.type}|${c.devise}`, f = par.get(cle);
      if (f) f.cheques.push(c); else par.set(cle, { type: c.type, devise: c.devise, cheques: [c] });
    });
    return [...par.values()].map(f => ({ ...f, total: round3(f.cheques.reduce((s, c) => s + c.montantPiece, 0)) }))
      .sort((a, b) => a.type.localeCompare(b.type) || a.devise.localeCompare(b.devise));
  }
  // La feuille A4 à déposer au guichet. Les mentions qu'une banque exige sur son propre bordereau : À VÉRIFIER, banque par banque.
  function bordereauDeRemiseHtml(company, remise, compte) {
    const co = company || {}, c0 = compte || {};
    const ink = co.primaryColor || '#1b2430', accent = co.accentColor || '#0f9d8f';
    const ville = (co.address || '').split('\n').pop().replace(/^\d+\s*/, '').trim();
    const feuilles = feuillesDeRemise(remise);
    const page = f => {
      const traites = f.type === 'traite', n = f.cheques.length, fmt = x => money(x, null, decimalsFor(f.devise), 'fr');
      const mot = `${n} ${traites ? 'traite' : 'chèque'}${n > 1 ? 's' : ''}`, avecEcheance = f.cheques.some(c => c.echeance);
      const col = 5 + (avecEcheance ? 1 : 0);
      return `<div class="page">
  <div class="head">
    <div><div class="co-name">${escapeHtml(co.name || '')}</div>
    <div class="co-sub">${escapeHtml(co.address || '').replace(/\n/g, '<br>')}${co.matricule ? `<br>MF : ${escapeHtml(matriculeLisible(co.matricule))}` : ''}</div></div>
    <div class="dest">Remis à<br><b>${escapeHtml(c0.bank || c0.name || 'notre banque')}</b>${c0.rib ? `<br>Compte à créditer<br><b class="rib">${escapeHtml(c0.rib)}</b>` : ''}</div>
  </div>
  <h1>Bordereau de remise de ${traites ? 'traites' : 'chèques'}</h1>
  <p class="objet">${mot} remis à l'encaissement le <b>${fmtDate(remise.le)}</b></p>
  <table><thead><tr><th>N°</th><th>${traites ? 'Traite' : 'Chèque'} n°</th><th>${traites ? 'Banque domiciliataire' : 'Banque du chèque'}</th><th>Tireur</th><th>Facture</th>${avecEcheance ? '<th>Échéance</th>' : ''}<th class="n">Montant (${escapeHtml(f.devise)})</th></tr></thead><tbody>
    ${f.cheques.map((c, i) => `<tr><td>${i + 1}</td><td class="nw">${escapeHtml(c.numero)}</td><td>${escapeHtml(c.banque)}</td><td>${escapeHtml(c.tireur || c.tiers)}</td><td>${escapeHtml(c.pieces.join(', '))}</td>${avecEcheance ? `<td class="nw">${c.echeance ? fmtDate(c.echeance) : ''}</td>` : ''}<td class="n">${fmt(c.montantPiece)}</td></tr>`).join('')}
    <tr class="tot"><td colspan="${col}">Total (${mot})</td><td class="n">${fmt(f.total)}</td></tr>
  </tbody></table>
  <p>Arrêté le présent bordereau à la somme de : <em>${escapeHtml(amountToWords(f.total, f.devise))}</em>.</p>
  <div class="signs"><div class="sign">${ville ? `${escapeHtml(ville)}, le` : 'Le'} ${fmtDate(remise.le)}<br>Le déposant${co.managerName ? `<br>${escapeHtml(co.managerName)}` : ''}<div class="cachet"></div>Cachet et signature</div>
  <div class="sign"><br>La banque<div class="cachet"></div>Cachet, date et signature</div></div>
  <div class="pied">Établi avec SkanFact le ${fmtDate(today())}. À vérifier avec ta banque : certaines demandent leur propre bordereau.</div>
</div>`;
    };
    return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<title>Bordereau de remise du ${escapeHtml(fmtDate((remise || {}).le))}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; color: ${ink}; font-size: 10pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 210mm; min-height: 297mm; padding: 16mm; background: #fff; }
  .page + .page { break-before: page; }
  .head { display: flex; justify-content: space-between; gap: 12mm; padding-bottom: 10px; border-bottom: 2px solid ${accent}; }
  .co-name { font-size: 13pt; font-weight: 700; }
  .co-sub { font-size: 8.5pt; color: #6a7480; line-height: 1.5; }
  .dest { width: 75mm; flex: none; }
  h1 { margin: 22px 0 4px; font-size: 15pt; letter-spacing: .3px; color: ${accent}; }
  .objet { margin: 0 0 14px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0 6px; }
  th { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3px; color: ${accent}; border-bottom: 1px solid ${ink}; padding: 5px 4px; text-align: left; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th.n, td.n { text-align: right; }
  td { padding: 5px 4px; border-bottom: 1px solid #e6e9ee; overflow-wrap: anywhere; }
  .nw { white-space: nowrap; }
  td.n { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rib { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 9pt; white-space: nowrap; }
  tr.tot td { border-top: 1.5px solid ${ink}; border-bottom: none; font-weight: 700; }
  .signs { display: flex; justify-content: space-between; gap: 12mm; margin-top: 28px; break-inside: avoid; }
  .sign { width: 80mm; text-align: center; }
  .cachet { height: 26mm; }
  .pied { margin-top: 16px; font-size: 7.5pt; color: #6a7480; }
</style></head>
<body>${feuilles.map(page).join('\n')}</body></html>`;
  }

  // ---------- Trésorerie : l'ordre de virement des fournisseurs (1.390.411 ; docs/tresorerie.md) ----------
  // Régler plusieurs fournisseurs d'un coup : un règlement par pièce, et UN papier pour la banque, une ligne par fournisseur.
  // Ce que la banque a signé se garde sur chaque règlement (`ordre`) : le nom, le RIB, le compte débité, le total du papier. Une
  // fiche corrigée ensuite ne change pas une feuille déjà déposée. SkanFact ne fait aucun virement : il prépare la lettre.
  const RIB_TN = /^(TN\d{2})?\d{20}$/;
  // Ce qui empêche un fournisseur d'être sur l'ordre : '' (rien), 'fournisseur' (pas de fiche), 'vide', 'faux', 'etranger' (un
  // virement international se demande à part, avec sa devise et ses papiers).
  function ribPourVirement(fiche) {
    if (!fiche) return 'fournisseur';
    const v = verifRib(fiche.rib);
    if (v.vide) return paysEtranger(fiche) ? 'etranger' : 'vide';
    if (!v.ok) return 'faux';
    return RIB_TN.test(ribNu(fiche.rib)) ? '' : 'etranger';
  }
  const ribNu = rib => String(rib || '').replace(/[\s.\-]/g, '').toUpperCase();
  // Un RIB se lit par groupes (banque, agence, compte, clé), et un tableur le garde alors en texte : collé, il l'arrondit.
  function ribLisible(rib) {
    const v = ribNu(rib), tete = /^TN\d{22}$/.test(v) ? v.slice(0, 4) + ' ' : '', n = tete ? v.slice(4) : v;
    return /^\d{20}$/.test(n) ? `${tete}${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 18)} ${n.slice(18)}` : v.replace(/(.{4})(?=.)/g, '$1 ');
  }
  // Ce que ce règlement garde pour l'État (la retenue à la source naît au paiement, 10.14.0) : la même règle que la fenêtre d'une pièce.
  function retenueDUnReglement(data, company, purchase, montant, iso) {
    if (!(Number(purchase.withholdingRate) > 0) || !(montant > 0)) return 0;
    const essai = { ...purchase, payments: (purchase.payments || []).concat([{ id: '__essai', date: iso, amount: montant }]) };
    return round3(retenueDesReglements(essai, company, data).parts.__essai || 0);
  }
  // Les pièces à payer, telles qu'un ordre de virement peut les prendre, un fournisseur après l'autre. `sansRib` : pourquoi il ne
  // peut pas. `presse` : en retard, ou à payer d'ici sept jours. `devises` : celles qui se règlent seules, au taux du jour.
  function piecesAVirer(data, company, todayIso) {
    const t = todayIso || today(), base = normCurrency((company || {}).currency), bientot = addDays(t, 7);
    const fiches = new Map(((data && data.suppliers) || []).map(f => [f.id, f])), achats = new Map(((data && data.purchases) || []).map(p => [p.id, p]));
    const pieces = [], devises = [];
    payablesList(data, company, t).forEach(x => {
      const p = achats.get(x.id), f = fiches.get(x.supplierId) || null;
      if (normCurrency(p.currency || base) !== base) { devises.push(x.id); return; }
      pieces.push({ id: p.id, supplierId: x.supplierId || '', nom: (f && f.name) || '', rib: f ? f.rib || '' : '', banque: f ? f.bank || '' : '', sansRib: ribPourVirement(f),
        piece: referenceAchat(p, data), date: p.date || '', echeance: x.dueDate, retard: x.late, reste: x.remaining, presse: !!x.dueDate && x.dueDate <= bientot, taux: Number(p.withholdingRate) || 0 });
    });
    const rang = x => x.echeance || '9999';
    pieces.sort((a, b) => (a.nom ? 0 : 1) - (b.nom ? 0 : 1) || a.nom.localeCompare(b.nom, 'fr') || a.supplierId.localeCompare(b.supplierId) || rang(a).localeCompare(rang(b)) || a.piece.localeCompare(b.piece));
    return { pieces, devises };
  }
  // Une ligne par fournisseur : la banque fait un virement à chacun, le motif dit les pièces qu'il solde.
  function lignesDOrdre(choix) {
    const par = new Map();
    (choix || []).forEach(x => {
      const cle = `${x.supplierId || ''}|${ribNu(x.rib)}`, l = par.get(cle);
      if (l) { l.net = round3(l.net + x.montant); if (x.piece && !l.pieces.includes(x.piece)) l.pieces.push(x.piece); }
      else par.set(cle, { supplierId: x.supplierId || '', name: x.nom || '', rib: ribLisible(x.rib), banque: x.banque || '', net: round3(x.montant), pieces: x.piece ? [x.piece] : [] });
    });
    return [...par.values()].map(l => ({ ...l, motif: l.pieces.join(', ') }));
  }
  // Les ordres déjà faits, le dernier d'abord, refaits de leurs règlements. `total` : celui du papier ; `montant` : ce que les
  // règlements disent aujourd'hui. Les deux diffèrent quand un règlement a été corrigé ou supprimé depuis (`change`).
  function ordresDeVirement(data) {
    const par = new Map();
    ((data && data.purchases) || []).forEach(pu => (pu.payments || []).forEach(p => {
      const o = p.ordre;
      if (!o || !o.id) return;
      let r = par.get(o.id);
      if (!r) par.set(o.id, r = { id: o.id, le: o.le || p.date, reference: p.reference || '', compte: p.accountId || '', compteRib: o.compteRib || '', compteBanque: o.compteBanque || '', total: Number(o.total) || 0, choix: [], reglements: [] });
      r.choix.push({ supplierId: pu.supplierId || '', nom: o.nom || '', rib: o.rib || '', banque: o.banque || '', piece: referenceAchat(pu, data), montant: Number(p.amount) || 0 });
      r.reglements.push({ id: p.id, purchaseId: pu.id, date: p.date, montant: Number(p.amount) || 0, pointe: !!p.reconciled, piece: referenceAchat(pu, data) });
    }));
    return [...par.values()].map(({ choix, ...r }) => {
      const montant = round3(choix.reduce((s, x) => s + x.montant, 0));
      choix.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.piece.localeCompare(b.piece));
      return { ...r, lignes: lignesDOrdre(choix), montant, change: Math.abs(montant - r.total) > 0.0005 };
    }).sort((a, b) => b.le.localeCompare(a.le) || b.reference.localeCompare(a.reference) || b.id.localeCompare(a.id));
  }
  // La référence proposée, celle que la banque reporte sur le relevé : le jour, et un numéro quand il y en a déjà un ce jour-là.
  function referenceDOrdre(data, iso) {
    const base = `VIR-${String(iso || today()).replace(/-/g, '')}`, prises = new Set(ordresDeVirement(data).map(o => o.reference));
    let n = 1;
    while (prises.has(n > 1 ? `${base}-${n}` : base)) n++;
    return n > 1 ? `${base}-${n}` : base;
  }
  // La lettre à la banque : celle des salaires (`o.year`, `o.month`), ou celle des fournisseurs (`o.objet`, un motif par ligne).
  function ordreDeVirementHtml(company, o) {
    const co = company || {};
    const lignes = (o && o.lignes) || [];
    const compte = (o && o.compte) || {};
    const cur = co.currency || 'DT';
    const fmt = n => money(n, null, decimalsFor(cur), 'fr');
    const total = round3(lignes.reduce((s, l) => s + (Number(l.net) || 0), 0));
    const ink = co.primaryColor || '#1b2430';
    const accent = co.accentColor || '#0f9d8f';
    const salaires = o && o.objet ? '' : `salaires ${Compta.deMois(monthLabel(`${o.year}-${pad2(o.month)}-01`))}`;
    const motifs = lignes.some(l => l.motif);
    const ville = (co.address || '').split('\n').pop().replace(/^\d+\s*/, '').trim();
    return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<title>Ordre de virement — ${escapeHtml(salaires || o.titre || o.objet)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; color: ${ink}; font-size: 10pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 210mm; min-height: 297mm; padding: 16mm; background: #fff; }
  .head { padding-bottom: 10px; border-bottom: 2px solid ${accent}; }
  .co-name { font-size: 13pt; font-weight: 700; }
  .co-sub { font-size: 8.5pt; color: #6a7480; line-height: 1.5; }
  .dest { margin: 18px 0 0 auto; width: 75mm; }
  h1 { margin: 22px 0 4px; font-size: 15pt; letter-spacing: .3px; color: ${accent}; }
  .objet { margin: 0 0 14px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0 6px; }
  th { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3px; color: ${accent}; border-bottom: 1px solid ${ink}; padding: 5px 4px; text-align: left; }
  th.n, td.n { text-align: right; }
  td { padding: 5px 4px; border-bottom: 1px solid #e6e9ee; }
  td.n { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rib { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 9pt; white-space: nowrap; }
  tr.tot td { border-top: 1.5px solid ${ink}; border-bottom: none; font-weight: 700; }
  .sign { margin: 28px 0 0 auto; width: 80mm; text-align: center; }
  .cachet { height: 26mm; }
  .pied { margin-top: 16px; font-size: 7.5pt; color: #6a7480; }
</style></head>
<body><div class="page">
  <div class="head">
    <div class="co-name">${escapeHtml(co.name || '')}</div>
    <div class="co-sub">${escapeHtml(co.address || '').replace(/\n/g, '<br>')}${co.matricule ? `<br>MF : ${escapeHtml(matriculeLisible(co.matricule))}` : ''}</div>
  </div>
  <div class="dest">À l'attention de<br><b>${escapeHtml(compte.bank || 'notre banque')}</b></div>
  <h1>Ordre de virement</h1>
  <p class="objet"><b>Objet :</b> ${escapeHtml(salaires ? `virement des ${salaires}` : o.objet)}${o.reference ? `<br><b>Notre référence :</b> ${escapeHtml(o.reference)}` : ''}</p>
  <p>Nous vous prions de bien vouloir virer, par le débit de notre compte${compte.rib ? ` n° <b class="rib">${escapeHtml(compte.rib)}</b>` : ''}, les sommes suivantes aux bénéficiaires désignés ci-dessous.</p>
  <table><thead><tr><th>N°</th><th>Bénéficiaire</th><th>RIB / IBAN</th>${motifs ? '<th>Motif</th>' : ''}<th class="n">Montant (${escapeHtml(normCurrency(cur))})</th></tr></thead><tbody>
    ${lignes.map((l, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(l.name || '')}</td><td class="rib">${escapeHtml(l.rib || '')}</td>${motifs ? `<td>${escapeHtml(l.motif || '')}</td>` : ''}<td class="n">${fmt(l.net)}</td></tr>`).join('')}
    <tr class="tot"><td colspan="${motifs ? 4 : 3}">Total (${lignes.length} virement${lignes.length > 1 ? 's' : ''})</td><td class="n">${fmt(total)}</td></tr>
  </tbody></table>
  <p>Arrêté le présent ordre à la somme de : <em>${escapeHtml(amountToWords(total, cur))}</em>.</p>
  <div class="sign">${ville ? `${escapeHtml(ville)}, le` : 'Le'} ${fmtDate((o && o.date) || today())}<br>Pour la société${co.managerName ? `<br>${escapeHtml(co.managerName)}` : ''}<div class="cachet"></div>Cachet et signature</div>
  <div class="pied">Établi avec SkanFact le ${fmtDate(today())}.</div>
</div></body></html>`;
  }

  // ---------- Le relevé de banque devant les factures ouvertes (1.390.424) ----------
  // Un virement reçu que personne n'a encore noté : au lieu de « pas dans SkanFact », la ligne propose la facture qu'elle paie.
  // Rien ne s'écrit ici : `facturesDuReleve` dit ce qui répond, `noterPaiementsDuReleve` écrit ce que la personne a coché.
  // `sur` : la case se présente cochée. Il faut que la banque NOMME la facture ou le client, et que le montant tombe juste ; un
  // montant seul ne prouve rien (deux clients au même forfait), il se propose, décoché, et la phrase dit pourquoi.
  const SOMMES_FACTURES = 4;   // une somme de plus de quatre factures, ou plus de quatre réponses, ne prouve plus rien
  const MOTS_SANS_NOM = new Set(('sarl suarl sa sas ste societe ets etablissement etablissements entreprise groupe group compagnie cie company tunisie tunisia '
    + 'tunisienne client clients divers comptoir passage les des du de la le el al et and vir virement virements recu recus').split(' '));
  const motsDuReleve = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  // Ce que la banque dit du nom d'un client : la part de ses mots qu'elle écrit (elle les coupe : « DISTRIB »). La moitié au
  // moins, dont un vrai mot : un prénom courant ne suffit pas à reconnaître « Mohamed Ben Ali ». 0 : elle ne le nomme pas.
  function nommeParLaBanque(nom, mots) {
    const siens = motsDuReleve(nom).filter(m => m.length > 1 && !MOTS_SANS_NOM.has(m));
    const dits = siens.filter(m => mots.some(x => x === m || (x.length >= 4 && m.startsWith(x))));
    if (!dits.length || dits.length * 2 < siens.length || !(dits.some(m => m.length >= 4) || dits.length === siens.length)) return 0;
    return dits.length + dits.length / (siens.length + 1);
  }
  // Les factures qui attendent de l'argent, la plus ancienne d'abord : émises, dans la devise de l'entreprise (le relevé d'un
  // compte en dinars ne dit pas le taux d'une facture en euros), et celles d'avant SkanFact.
  function piecesAEncaisser(data, company) {
    const base = normCurrency((company || {}).currency), noms = new Map(((data && data.clients) || []).map(c => [c.id, c.name || '']));
    const out = [];
    ((data && data.documents) || []).forEach(d => {
      if (d.type !== 'facture' || !d.number || !isLocked(d) || d.status === 'annulée' || normCurrency(d.currency || base) !== base) return;
      const reste = invoiceBalance(d, data, company).remaining;
      if (reste > 0.0005) out.push({ id: d.id, avant: false, numero: d.number, date: d.date || '', clientId: d.clientId || '', client: nomClientDe(d, data, id => noms.get(id)) || '', reste, retenue: retenueASubir(d, data, company), litige: !!d.litige });
    });
    ((data && data.ventesAvant) || []).forEach(v => {
      const reste = round3(Number(v.reste) || 0);
      if (reste > 0.0005 && !v.avoir) out.push({ id: v.id, avant: true, numero: v.number || '', date: v.date || '', clientId: v.clientId || '', client: noms.get(v.clientId) || '', reste, retenue: 0, litige: false });
    });
    out.forEach(p => { p.fin = (p.numero.match(/\d+(?=\D*$)/) || [''])[0]; });
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.numero.localeCompare(b.numero, 'fr', { numeric: true }));
  }
  // Le moyen que la ligne dit : un chèque remis, une traite encaissée ; sinon un virement.
  const moyenDuReleve = libelle => { const t = motsDuReleve(libelle).join(' '); return /\b(cheques?|chqs?)\b/.test(t) ? 'cheque' : /\b(traites?|effets?|lcn)\b/.test(t) ? 'traite' : /\bespeces\b/.test(t) ? 'especes' : 'virement'; };
  const enMl = n => Math.round(round3(n) * 1000);
  // Deux à `max` pièces dont la somme fait `cible` (en millimes) ; on s'arrête à cinq réponses. Les vingt premières de la liste.
  function sommesDeFactures(pieces, cible, max) {
    const l = pieces.slice(0, 20).map(p => ({ p, v: enMl(p.reste) })).filter(x => x.v < cible), out = [];
    const essayer = (debut, pris, somme) => {
      if (out.length > SOMMES_FACTURES) return;
      if (pris.length >= 2 && somme === cible) { out.push(pris.slice()); return; }
      if (pris.length === max || somme >= cible) return;
      for (let i = debut; i < l.length; i++) { pris.push(l[i].p); essayer(i + 1, pris, somme + l[i].v); pris.pop(); }
    };
    essayer(0, [], 0);
    return out;
  }
  // Ce qu'une ligne paie de ces pièces, la plus ancienne d'abord : la dernière en partie quand la ligne ne va pas au bout.
  function partsDeLigne(pieces, montant) {
    let x = enMl(montant);
    return pieces.map(p => { const r = enMl(p.reste), m = Math.min(r, Math.max(0, x)); x -= m; return { piece: p, montant: m / 1000, reste: (r - m) / 1000 }; }).filter(y => y.montant > 0);
  }

  // Ce qu'une ligne dit, lu une fois : les factures dont elle porte le numéro, et le ou les clients qu'elle nomme le mieux.
  function motsDeLaLigne(l, pieces, clients) {
    const mots = motsDuReleve(l.libelle), notes = clients.map(c => ({ id: c.id, n: nommeParLaBanque(c.nom, mots) })).filter(x => x.n > 0);
    const haut = Math.max(0, ...notes.map(x => x.n)), chiffres = String(l.libelle || '').replace(/\D/g, '');
    // Les derniers chiffres du numéro d'abord : ils manquent presque toujours, et la lecture entière est longue sur un gros relevé.
    return { mots, cite: new Set(pieces.filter(p => p.fin && chiffres.includes(p.fin) && Compta.refDans(l.libelle, p.numero)).map(p => p.id)), nommes: notes.filter(x => x.n === haut).map(x => x.id) };
  }
  // Ce qu'une ligne trouve parmi les pièces ouvertes. `choix` : une ou plusieurs réponses (à plusieurs, la personne dit laquelle).
  // `parce` : ce qui les relie, dans cet ordre : le numéro de la facture, le nom du client, un dépôt de chèques, le montant seul.
  // `depasse` : la ligne porte plus que ce qui reste dû (le client n'a pas gardé sa retenue, ou il paie autre chose avec).
  // `suite` : la banque nomme un client qui doit de l'argent, mais aucune de ses factures ne fait ce montant.
  // `lu` : ce que la ligne dit une fois pour toutes, le numéro des factures qu'elle cite et les clients qu'elle nomme (`motsDeLaLigne`).
  function reponseDuReleve(l, libres, lu) {
    const m = round3(Number(l.montant) || 0), cible = enMl(m), dit = lu.mots.join(' ');
    if (!(cible > 0)) return null;
    const exact = (pieces, plus) => ({ parts: partsDeLigne(pieces, m), ecart: 0, ...(plus || {}) });
    const aLArrondi = p => { const e = enMl(p.reste) - cible; return !p.avant && e && Math.abs(e) <= LIMITE_ECART * 1000; };
    const arrondi = p => ({ parts: [{ piece: p, montant: m, reste: 0 }], ecart: (enMl(p.reste) - cible) / 1000 });
    const de = p => ({ id: p.clientId, nom: p.client });
    // 1. La banque écrit le numéro d'une facture ouverte, ou de plusieurs.
    const citees = lu.cite.size ? libres.filter(p => lu.cite.has(p.id)) : [];
    if (citees.length) {
      const total = citees.reduce((s, p) => s + enMl(p.reste), 0), rep = { parce: 'numero', client: de(citees[0]), choix: [exact(citees)], sur: false };
      if (total === cible) return { ...rep, sur: true };
      if (citees.length === 1 && aLArrondi(citees[0])) return { ...rep, choix: [arrondi(citees[0])], sur: true };
      if (total > cible) return { ...rep, enPartie: true };
      // Elle paie plus que la facture citée : une autre du même client avec, si une seule somme tombe juste.
      const ids = new Set(citees.map(p => p.id)), qui = citees[0].clientId;
      const siennes = libres.filter(p => qui && p.clientId === qui && !ids.has(p.id));
      const avec = siennes.filter(p => enMl(p.reste) === cible - total).map(p => [p]).concat(sommesDeFactures(siennes, cible - total, 3));
      if (avec.length === 1) return { ...rep, avec: true, choix: [exact(citees.concat(avec[0]))] };
      return { ...rep, depasse: (cible - total) / 1000, retenue: citees.reduce((s, p) => s + enMl(p.retenue), 0) / 1000 };
    }
    // 2. Elle nomme un client : lui seul, ou plusieurs qu'elle ne départage pas.
    const nommes = lu.nommes;
    if (nommes.length) {
      const siennes = libres.filter(p => nommes.includes(p.clientId));
      if (!siennes.length) return null;
      const seul = nommes.length === 1, rep = { parce: 'client', client: seul ? de(siennes[0]) : null, sur: false };
      const memes = siennes.filter(p => enMl(p.reste) === cible);
      if (memes.length) return { ...rep, choix: memes.slice(0, SOMMES_FACTURES).map(p => exact([p])), autres: memes.length > SOMMES_FACTURES, sur: seul && memes.length === 1 };
      const presque = siennes.filter(aLArrondi);
      if (seul && presque.length === 1) return { ...rep, choix: [arrondi(presque[0])], sur: true };
      if (seul) {
        if (siennes.length > 1 && siennes.reduce((s, p) => s + enMl(p.reste), 0) === cible) return { ...rep, choix: [exact(siennes, { tout: true })], sur: true };
        const sommes = sommesDeFactures(siennes, cible, 4);
        if (sommes.length) return { ...rep, choix: sommes.slice(0, SOMMES_FACTURES).map(x => exact(x)), autres: sommes.length > SOMMES_FACTURES, sur: sommes.length === 1 };
        if (siennes.length === 1 && enMl(siennes[0].reste) > cible) return { ...rep, choix: [exact(siennes)], enPartie: true };
        return { ...rep, choix: [], suite: { factures: siennes.length, total: siennes.reduce((s, p) => s + enMl(p.reste), 0) / 1000, retenue: siennes.reduce((s, p) => s + enMl(p.retenue), 0) / 1000 } };
      }
      return null;
    }
    // Des ventes par carte, des espèces versées, un salaire rendu : personne n'est nommé, le montant ne dit rien d'une facture.
    if (/\b(cartes?|tpe|cb|monetique|especes|versements?|interets?|agios?|salaires?|deblocage)\b/.test(dit)) return null;
    const avantElle = libres.filter(p => !p.date || !l.date || p.date <= l.date);
    // 3. Un dépôt de chèques : la somme de factures de plusieurs clients (les plus récentes), quand une seule tombe juste.
    const depot = moyenDuReleve(l.libelle) === 'cheque', memes = avantElle.filter(p => enMl(p.reste) === cible);
    if (memes.length) return memes.length > SOMMES_FACTURES ? null : { parce: 'montant', client: null, choix: memes.map(p => exact([p])), sur: false };
    if (depot) {
      const s = sommesDeFactures(avantElle.slice().reverse(), cible, 4);
      return s.length === 1 ? { parce: 'cheques', client: null, choix: [exact(s[0].slice().reverse())], sur: false } : null;
    }
    // 4. Personne de nommé : deux ou trois factures d'un MÊME client, quand un seul client répond, et d'une seule façon.
    const parClient = new Map(), trouve = [];
    avantElle.forEach(p => { if (p.clientId) { const g = parClient.get(p.clientId); if (g) g.push(p); else parClient.set(p.clientId, [p]); } });
    parClient.forEach(g => { if (g.length > 1 && trouve.length < 2) trouve.push(...sommesDeFactures(g, cible, 3)); });
    return trouve.length === 1 ? { parce: 'montant', client: null, choix: [exact(trouve[0])], sur: false } : null;
  }

  // Le relevé entier : une facture ne répond qu'à UNE ligne parmi les réponses sûres, et celles-ci servent d'abord (la ligne qui
  // cite FAC-012 la prend, même lue après une ligne du même montant). `mouvements` : ceux du compte que ce relevé n'a pas rapprochés ;
  // l'argent est peut-être déjà là (noté en « Autre entrée »), et la case ne se coche alors pas d'office (`deja`).
  // Rend, dans l'ordre reçu, une réponse par ligne qui en a une : { i, ligne, parce, client, choix, sur, … }.
  function facturesDuReleve(data, company, lignes, mouvements) {
    return enLot(() => {
      const libres = piecesAEncaisser(data, company), prises = new Set(), trouvees = new Map();
      if (!libres.length) return [];
      const clients = ((data && data.clients) || []).map(c => ({ id: c.id, nom: c.name || '' }));
      const aVoir = (lignes || []).map((ligne, i) => ({ ligne, i })).filter(x => Number(x.ligne.montant) > 0).map(x => ({ ...x, lu: motsDeLaLigne(x.ligne, libres, clients) }));
      // Deux mois avant, deux semaines après (`sommesPourLigne`) : lue une fois par ligne, dans les seuls mouvements de ces jours.
      const vus = new Map(), dejaLa = x => {
        if (!vus.has(x.i)) { const du = addDays(x.ligne.date, -60), au = addDays(x.ligne.date, 15); vus.set(x.i, sommesPourLigne(x.ligne, (mouvements || []).filter(m => m.date >= du && m.date <= au && Number(m.amount) > 0))); }
        return vus.get(x.i);
      };
      const lire = x => {
        const r = reponseDuReleve(x.ligne, libres.filter(p => !prises.has(p.id)), x.lu);
        if (!r) return null;
        const pieces = r.choix.flatMap(c => c.parts.map(y => y.piece)), nom = r.client && r.client.nom;
        // Une facture datée après le paiement : un acompte reçu avant elle, peut-être, mais ce n'est pas à SkanFact de le dire.
        const plusTard = r.sur && pieces.some(p => p.date > x.ligne.date);
        const deja = dejaLa(x);
        // La banque nomme le client : le paiement d'un AUTRE client, noté sur sa facture, n'est pas cet argent.
        const choix = deja.choix.filter(c => !nom || c.mouvements.every(m => (m.source !== 'vente' && m.source !== 'venteAvant') || m.party === nom));
        return { ligne: x.ligne, i: x.i, ...r, plusTard, deja: choix.length ? { ...deja, choix } : null, sur: r.sur && !plusTard && !choix.length };
      };
      // Le numéro d'abord, puis le nom ; et l'on recommence tant qu'une réponse sûre en a rendu une autre sûre.
      ['numero', 'client'].forEach(parce => {
        for (let encore = true; encore;) {
          encore = false;
          aVoir.forEach(x => {
            if (trouvees.has(x.i) || (parce === 'numero' ? !x.lu.cite.size : !x.lu.nommes.length)) return;
            const r = lire(x);
            if (!r || !r.sur || r.parce !== parce) return;
            trouvees.set(x.i, r); encore = parce === 'client';
            r.choix[0].parts.forEach(y => prises.add(y.piece.id));
          });
        }
      });
      aVoir.forEach(x => { if (!trouvees.has(x.i)) { const r = lire(x); if (r) trouvees.set(x.i, { ...r, sur: false }); } });
      return aVoir.map(x => trouvees.get(x.i)).filter(Boolean);
    });
  }

  // Ce que le livre du cabinet porte déjà d'une facture, moins ce qui en est déjà noté ici (`auLivre` : { numéro: { montant } }).
  function dejaAuLivreDe(data, piece, auLivre) {
    const a = !piece.avant && auLivre && auLivre[piece.numero], d = a && ((data && data.documents) || []).find(x => x.id === piece.id);
    if (!d) return 0;
    return Math.max(0, round3((Number(a.montant) || 0) - (d.payments || []).filter(p => p.dejaAuLivre).reduce((s, p) => s + (Number(p.amount) || 0), 0)));
  }

  // Écrire les paiements cochés : un par facture, au jour de la ligne, sur ce compte, pointé (la banque le montre). Le reste dû se
  // relit au moment d'écrire (un autre poste a pu encaisser entre-temps) : la ligne qui ne tient plus n'écrit rien et se dit
  // (`refus`). `choisies` : [{ ligne, choix }]. Rend ce qui est écrit et de quoi le défaire (`defaire(data)`).
  function noterPaiementsDuReleve(data, company, choisies, o) {
    const opts = o || {}, ecrits = [], refus = [];
    const trouver = p => (p.avant ? (data.ventesAvant || []) : (data.documents || [])).find(x => x.id === p.id);
    (choisies || []).forEach(({ ligne, choix }) => {
      const method = moyenDuReleve(ligne.libelle), parts = choix.parts;
      const tient = parts.every(({ piece, montant }) => {
        const v = trouver(piece), reste = v && (piece.avant ? round3(Number(v.reste) || 0) : v.status === 'annulée' ? 0 : invoiceBalance(v, data, company).remaining);
        return v && enMl(montant) <= enMl(reste) + (choix.ecart < 0 ? enMl(-choix.ecart) : 0) && (!piece.avant || !v.date || v.date <= ligne.date);
      });
      if (!tient) { refus.push(ligne); return; }
      const cur = (company || {}).currency, nom = { cheque: 'Un chèque', traite: 'Une traite', virement: 'Un virement' }[method] || 'Un paiement';
      const note = parts.length > 1 ? `${nom} de ${money(Number(ligne.montant), cur)} pour ${parts.length} factures : ${parts.map(x => x.piece.numero).join(', ')}` : '';
      parts.forEach(({ piece, montant }) => {
        const v = trouver(piece), reference = String(ligne.reference || '').trim();
        if (piece.avant) {
          const r = encaisserVenteAvant(data, piece.id, { date: ligne.date, amount: montant, method, reference, accountId: opts.accountId }, ligne.date);
          if (r.refus) { refus.push(ligne); return; }
          Object.assign(r.reglement, { accountId: opts.accountId, reconciled: true, ...(note ? { note } : {}) });
          ecrits.push({ avant: true, porteur: piece.id, id: r.reglement.id, ligne }); return;
        }
        const auLivre = dejaAuLivreDe(data, piece, opts.auLivre);
        const paye = { id: uid(), date: ligne.date, amount: round3(montant), method, accountId: opts.accountId, reference, note, reconciled: true, ...(auLivre >= montant - 0.0005 && auLivre > 0 ? { dejaAuLivre: true } : {}) };
        const solde = choix.ecart && !paye.dejaAuLivre ? ecartASolder(v, choix.ecart, company) : 0;
        v.payments = (v.payments || []).concat([paye], solde ? [reglementEcart(paye, solde, ligne.date)] : []);
        ecrits.push({ avant: false, porteur: piece.id, id: paye.id, ligne });
      });
    });
    const defaire = d2 => ecrits.forEach(e => {
      if (e.avant) { annulerEncaissementVenteAvant(d2, e.porteur, e.id); return; }
      const v = (d2.documents || []).find(x => x.id === e.porteur);
      if (v) v.payments = (v.payments || []).filter(p => p.id !== e.id && p.ecartDe !== e.id);
    });
    return { ecrits, refus, defaire };
  }
