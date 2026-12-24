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

