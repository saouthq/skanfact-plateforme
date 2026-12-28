// « Demandes d'accord » (1.390.466 ; docs/accords.md) : ce qui attend une décision, avec de quoi la prendre ; ce qui est déjà décidé ; ce qui
// demande un accord. La fenêtre « Décider » de l'accueil montre la même chose. Chargé à la demande.
//
// Les règles de l'écran :
//   1. une demande est une phrase (qui, quoi, pour qui) ; dessous, trois chiffres au plus, ceux qui font décider ;
//   2. on décide sur la pièce d'AUJOURD'HUI : si elle a changé, l'accord n'en couvrirait que l'ancien montant. On l'ouvre, ou on refuse ;
//   3. l'accueil et cette page comptent les mêmes demandes (`aDecider`) ;
//   4. les chiffres sont pour qui décide, le propriétaire ou un administrateur : ils voient les coûts et les achats. Qui demande lit sa réponse.
window.SkanAccords = function (o) {
  const { $, $$, C, h, pl, info, lfIc, modal, refus, toastUndo, company, paginate, pagerBar, bindPager, montant, taux, tiers, lien, etat: S } = o;
  const data = () => o.donnees(), sorte = a => a.geste || 'encours', enCommande = a => a.geste === 'commande', mot = a => (enCommande(a) ? 'commande' : 'facture');
  const nomDe = a => (tiers(a) || {}).name || (enCommande(a) ? 'un fournisseur' : 'un client');
  const pieceDe = a => ((enCommande(a) ? data().supplierOrders : data().documents) || []).find(x => x.id === a.piece) || null;
  const argent = (n, d) => C.money(n, (d && d.currency) || company().currency), entier = n => Math.round(n * Math.pow(10, C.decimalsFor(company().currency)));

  // « à l'instant », « il y a 12 min », « aujourd'hui à 14:05 », « hier à 17:40 », « le 22/12/2026 à 09:30 ».
  function quand(x) {
    const d = new Date(x), n = (Date.now() - d.getTime()) / 60000, a = `à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    const jour = y => y.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }), hier = new Date();
    hier.setDate(hier.getDate() - 1);
    if (n < 1) return 'à l\'instant';
    if (n < 60) return `il y a ${Math.floor(n)} min`;
    return jour(d) === jour(new Date()) ? `aujourd'hui ${a}` : jour(d) === jour(hier) ? `hier ${a}` : `le ${jour(d)} ${a}`;
  }

  // ---------- où en est la pièce depuis la demande ----------
  // `absente` : faite sur un autre poste depuis l'ouverture de celui-ci. `inutile` : revenue dans ce qui est permis, elle n'attend plus rien.
  // `auj` : ce qu'elle porte aujourd'hui, quand l'accord demandé ne la couvre plus.
  function situation(a) {
    const d = pieceDe(a);
    if (!d) return { d, absente: true };
    if (enCommande(a)) {
      const m = entier(C.montantCommandeFournisseur(d, company()));
      return m <= Number(a.plafond) ? { d, inutile: true } : { d, auj: m > Number(a.montant) ? `${montant(m)} hors taxes` : '' };
    }
    if (!o.besoinAccord(d, sorte(a))) return { d, inutile: true };
    const v = o.accordAttendu(d, true);
    return { d, auj: v && v.geste === sorte(a) && (a.statut === 'accorde' || (v.perimee && v.perimee.id === a.id)) ? (sorte(a) === 'remise' ? `${taux(v.taux)} de remise` : montant(v.montant)) : '' };
  }
  const demande = a => (sorte(a) === 'remise' ? taux(a.taux) : `${montant(a.montant)}${enCommande(a) ? ' hors taxes' : ''}`);

  // ---------- la demande en une phrase ----------
  const quoi = (a, d) => {
    if (sorte(a) === 'remise') { const e = d ? C.remiseEffective(data(), d, company()) : null, l = e && Math.round(e.taux * 100) === Number(a.taux) ? e.ligne : ''; return `<b>${taux(a.taux)} de remise</b>${l ? ` sur ${h(l)}` : ''} à <b>${h(nomDe(a))}</b>`; }
    return enCommande(a) ? `une commande de <b>${montant(a.montant)}</b> hors taxes à <b>${h(nomDe(a))}</b>` : `une facture de <b>${montant(a.montant)}</b> pour <b>${h(nomDe(a))}</b>`;
  };
  const voudrait = a => ({ remise: 'faire', commande: 'envoyer', encours: 'émettre' })[sorte(a)];
  const laPiece = (a, d) => (d ? `${d.number ? h(d.number) : `${enCommande(a) ? 'Commande' : 'Facture'} en brouillon`}${sorte(a) === 'remise' ? ` de ${argent(C.computeTotals(d, company()).netToPay, d)}` : ''}` : `${enCommande(a) ? 'Commande faite' : 'Facture faite'} sur un autre poste`);

  // ---------- ce qui fait décider ----------
  // Ce que la remise retire, hors taxes : du prix que SkanFact propose à ce client (ou du prix écrit, s'il est plus haut) à ce que la facture en garde.
  function remiseEnArgent(d) {
    const co = company(), t = C.computeTotals(d, co), garde = C.round3(t.lines.filter(l => !l.noDiscount).reduce((s, l) => s + l.ht, 0) - (t.totalHT - t.netHT));
    const plein = (d.lines || []).filter(l => !l.noDiscount && !C.estTitre(l)).reduce((s, l) => {
      const it = (data().catalog || []).find(x => x.id === l.itemId), prix = it ? Number(C.prixDuCatalogue(C.prixArticlePour(data(), it, d.clientId, d.date, l.qty).prix, d, co)) || 0 : 0;
      return s + Math.max(prix, Number(l.unitPrice) || 0) * (Number(l.qty) || 0);
    }, 0);
    return C.round3(plein - garde);
  }
  // Ce que ce client a de factures échues : les siennes, et celles d'avant SkanFact.
  function enRetard(client) {
    const L = C.overdueInvoices(data(), company(), C.today()).filter(x => x.doc.clientId === client).map(x => [C.toBase(x.doc, x.remaining, company()), x.daysLate])
      .concat(C.ventesAvantOuvertes(data(), C.today()).liste.filter(x => x.v.clientId === client && x.retard > 0).map(x => [x.reste, x.retard]));
    return { somme: C.round3(L.reduce((s, x) => s + x[0], 0)), jours: Math.max(0, ...L.map(x => x[1])) };
  }
  // Trois chiffres au plus : [ce que c'est, combien, ce qu'il faut en savoir, son ton].
  function chiffres(a, d) {
    const co = company();
    if (enCommande(a)) {
      const F = [['Permis sans accord', montant(a.plafond), 'hors taxes'], ['Au-delà', montant(a.montant - a.plafond), 'hors taxes']];
      const s = C.supplierSummary(data(), co, a.client, C.today());
      if (s.remaining > 0.0005) F.push(['Tu lui dois déjà', C.money(s.remaining, co.currency), s.late > s.remaining - 0.0005 ? 'tout est en retard' : s.late > 0.0005 ? `dont ${C.money(s.late, co.currency)} en retard` : 'rien en retard', s.late > 0.0005 ? 'rouge' : '']);
      return F;
    }
    if (sorte(a) === 'remise') {
      const F = [['Permis sans accord', taux(a.seuil), '']];
      if (d) {
        F.push(['Ce qu\'elle retire', argent(remiseEnArgent(d), d), 'hors taxes']);
        // La marge ne se dit que si chaque ligne a son coût : sinon elle promettrait un gain qu'on ne connaît pas.
        const m = C.documentMargin(d, data(), co);
        if (m.complete) F.push([m.margin < 0 ? 'Tu y perds' : 'Tu gagnes encore', argent(Math.abs(m.margin), d), m.rate === null ? '' : `${String(Math.abs(m.rate)).replace('.', ',')} % du prix`, m.margin < 0 ? 'rouge' : '']);
      }
      return F;
    }
    const x = d ? C.depassementEncours(data(), d, co) : null, r = enRetard(a.client), C2 = n => C.money(n, co.currency);
    const deja = x ? x.encours : null, apres = x ? C2(x.apres) : montant(Number(a.encours) + Number(a.montant)), trop = x ? C2(x.depasse) : montant(Number(a.encours) + Number(a.montant) - Number(a.plafond));
    return [['Autorisé pour ce client', x ? C2(x.plafond) : montant(a.plafond), ''],
      ['Déjà en cours', deja === null ? montant(a.encours) : C2(deja), r.somme > 0.0005 ? `dont ${C2(r.somme)} en retard, jusqu'à ${pl(r.jours, 'jour')}` : 'rien en retard', r.somme > 0.0005 ? 'rouge' : ''],
      ['Avec cette facture', apres, `${trop} de trop`, 'ambre']];
  }
  const tuiles = (a, d) => `<dl class="dac-f">${chiffres(a, d).map(([t, v, s, ton]) => `<div><dt>${h(t)}</dt><dd>${v}${s ? `<small${ton ? ` class="${ton}"` : ''}>${h(s)}</small>` : ''}</dd></div>`).join('')}</dl>`;
  // Ce qui a changé depuis, dit AVANT de décider, avec le geste qui marche.
  function alerte(a, v) {
    if (v.inutile) return `<p class="dac-n">Elle est revenue dans ce qui est permis : elle ${enCommande(a) ? 'part' : 's\'émet'} sans ton accord, la demande n'a plus d'objet.</p>`;
    if (v.absente) return `<p class="dac-n">Cette ${mot(a)} a été faite après l'ouverture de SkanFact sur ce poste : recharge pour la lire avant de décider.</p>`;
    if (v.auj) return `<p class="dac-n ambre">Elle a changé depuis la demande : <b>${v.auj}</b> aujourd'hui, ${demande(a)} ${sorte(a) === 'remise' ? 'demandés' : 'à la demande'}. Ton accord ne la couvrirait plus${enCommande(a) ? '' : ' : ouvre-la pour l\'émettre toi-même si elle te va, ou refuse pour qu\'on te redemande'}.</p>`;
    return '';
  }

  // ---------- une demande à décider ----------
  const ouvrir = (a, d, vert) => (d ? `<a class="btn${vert ? ' btn-primary' : ''}" data-dac-ouvrir href="${h(lien(a))}">Voir la ${mot(a)}</a>` : `<button type="button" class="btn" data-dac-recharger="${h(lien(a))}">Recharger pour la lire</button>`);
  const boutons = (a, v, vert) => {
    const non = `<button type="button" class="btn btn-danger" data-accord-refuser="${h(a.id)}">Refuser…</button>`;
    if (v.inutile) return ouvrir(a, v.d, vert);
    return v.auj ? non + ouvrir(a, v.d, vert) : `${ouvrir(a, v.d)}${non}<button type="button" class="btn${vert ? ' btn-primary' : ''}" data-accord-accorder="${h(a.id)}">${lfIc('coche', 16, 2.4)}Accorder${sorte(a) === 'remise' ? ` ${taux(a.taux)}` : ''}</button>`;
  };
  const pastille = nom => `<span class="dac-av" aria-hidden="true">${h(C.initialesDe(nom))}</span>`;
  // `premiere` : le seul bouton vert de la page, sur la demande qui attend depuis le plus longtemps.
  function carte(a, premiere) {
    const v = situation(a);
    return `<li class="dac-c" data-accord="${h(a.id)}">${pastille(a.demandeur)}<div class="dac-tx"><h3><b>${h(a.demandeur)}</b> voudrait ${voudrait(a)} ${quoi(a, v.d)}</h3>
        <p>${laPiece(a, v.d)} · demandé ${quand(a.demandeLe)}</p></div>
      ${tuiles(a, v.d)}${alerte(a, v)}<div class="dac-g">${boutons(a, v, premiere)}</div></li>`;
  }
  // Pour qui a demandé : où en est sa demande, et le geste quand elle est accordée.
  function mienne(a, premiere) {
    const v = situation(a), oui = a.statut === 'accorde', faire = enCommande(a) ? 'l\'envoyer' : 'l\'émettre';
    const dit = v.auj ? `Elle a changé depuis : <b>${v.auj}</b> aujourd'hui, ${demande(a)} ${oui ? 'accordés' : 'demandés'}. Redemande l'accord depuis la ${mot(a)}.`
      : oui ? `<b>${h(a.decideur)}</b> a accordé ${quand(a.decideLe)} : tu peux ${faire}.` : v.inutile ? `Elle est revenue dans ce qui est permis : tu peux ${faire} sans accord.` : '';
    return `<li class="dac-c" data-accord="${h(a.id)}"><span class="dac-p ${v.auj ? 'ambre' : oui || v.inutile ? 'ok' : 'ambre'}">${v.auj ? 'À redemander' : oui ? 'Accordée' : v.inutile ? 'Plus besoin' : 'En attente'}</span><div class="dac-tx"><h3>Tu voudrais ${voudrait(a)} ${quoi(a, v.d)}</h3>
        <p>${laPiece(a, v.d)} · demandé ${quand(a.demandeLe)}</p></div>${dit ? `<p class="dac-n">${dit}</p>` : ''}<div class="dac-g">${ouvrir(a, v.d, premiere)}</div></li>`;
  }

  // ---------- les autres : décidées, ou sans objet ----------
  function resume(a) {
    const d = pieceDe(a), attend = a.statut === 'en_attente', oui = a.statut === 'accorde';
    return { a, d, texte: sorte(a) === 'remise' ? `${taux(a.taux)} de remise à ${nomDe(a)}` : enCommande(a) ? `Commande de ${montant(a.montant)} hors taxes chez ${nomDe(a)}` : `Facture de ${montant(a.montant)} pour ${nomDe(a)}`,
      etat: attend ? (situation(a).inutile ? ['', 'Sans objet'] : ['ambre', 'En attente']) : oui ? ['ok', 'Accordée'] : ['rouge', 'Refusée'],
      suite: attend ? (situation(a).inutile ? 'revenue dans ce qui est permis, elle n\'attend plus de réponse' : 'attend une décision') : `${a.decideur} a ${oui ? 'accordé' : 'refusé'} ${quand(a.decideLe)}` };
  }
  const ligne = ({ a, d, texte, etat, suite }) => `<li class="dac-l" data-accord="${h(a.id)}"><span class="dac-p ${etat[0]}">${etat[1]}</span><div class="dac-tx"><b>${h(texte)}</b><span>Demandé par ${a.mienne ? 'toi' : h(a.demandeur)} · ${h(suite)}</span>${a.motif ? `<q>${h(a.motif)}</q>` : ''}</div>${d ? `<a href="${h(lien(a))}">${h(d.number || 'Brouillon')}</a>` : '<span class="muted">pas sur ce poste</span>'}</li>`;

  // ---------- ce qui demande un accord ----------
  function regles(peut) {
    const c = company(), r = Number(c.remiseAccordAuDela) || 0, m = Number(c.commandeAccordAuDela) || 0, dit = (oui, t) => (oui ? `<dd>${t}</dd>` : '<dd class="muted">jamais</dd>');
    return `<section class="dac-s" id="dac-regles"><div class="dac-t"><h2>${peut ? 'Ce qui demande ton accord' : 'Ce qui demande un accord'} ${info('doc.encoursAccord')}</h2>${peut ? '<button type="button" class="btn" id="dac-regler">Modifier…</button>' : ''}</div>
      <dl class="dac-r"><div><dt>Une remise</dt>${dit(r > 0, `au-delà de ${String(r).replace('.', ',')} %`)}</div><div><dt>Une facture</dt>${dit(c.encoursAccord === true, 'au-delà de l\'encours autorisé du client')}</div><div><dt>Une commande fournisseur</dt>${dit(m > 0, `au-delà de ${C.money(m, c.currency)} hors taxes`)}</div></dl>
      <p>${peut ? 'Toi et les administrateurs, vous n\'en avez jamais besoin.' : 'Le propriétaire et les administrateurs n\'en ont pas besoin.'}</p></section>`;
  }
  // Les trois seuils, ici plutôt qu'au fond des Réglages (ils y restent, sous « Règles de facturation »).
  function regler() {
    const c = company(), n = x => (Number(x) > 0 ? Number(x) : ''), cur = h(C.normCurrency(c.currency));
    const L = (cle, on, avant, champ, apres, aide) => `<div class="dac-o"><label><input type="checkbox" name="${cle}"${on ? ' checked' : ''}><span>${avant}</span></label>${champ}${apres ? `<span>${apres}</span>` : ''}${aide ? `<small>${aide}</small>` : ''}</div>`;
    const nb = (cle, v, pas, dit) => `<input type="number" class="num" name="${cle}-n" value="${v}" step="${pas}" min="0" aria-label="${h(dit)}">`;
    modal(`<h2>Ce qui demande ton accord</h2><p class="small muted">Au-delà, la personne te le demande avant d'émettre ou d'envoyer, et tu réponds depuis ton accueil.</p>
      <form id="dac-form" class="dac-form">${L('remise', c.remiseAccordAuDela > 0, 'Une remise de plus de', nb('remise', n(c.remiseAccordAuDela), '0.01', 'Remise permise sans accord, en pour cent'), '%', 'Sur la facture entière, sur une ligne, ou un prix baissé sous celui du catalogue.')}
        ${L('encours', c.encoursAccord === true, 'Une facture au-delà de l\'encours autorisé du client', '', '', 'Jusqu\'où tu lui fais crédit : ça se règle sur la fiche de chaque client.')}
        ${L('commande', c.commandeAccordAuDela > 0, 'Une commande fournisseur de plus de', nb('commande', n(c.commandeAccordAuDela), '0.001', 'Commande permise sans accord, hors taxes'), `${cur} hors taxes`, '')}</form>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ok">Enregistrer</button></div>`, (root, close) => {
      const f = $('#dac-form', root), champ = k => f.elements[k];
      ['remise', 'commande'].forEach(k => { champ(`${k}-n`).oninput = ev => { champ(k).checked = ev.target.value !== ''; }; champ(k).onchange = ev => { if (ev.target.checked) champ(`${k}-n`).focus(); }; });
      const enregistrer = () => {
        const lu = k => (champ(k).checked ? Number(champ(`${k}-n`).value) : 0), remise = lu('remise'), commande = lu('commande');
        if (champ('remise').checked && !(remise > 0 && remise < 100)) return refus(champ('remise-n'), 'Un pourcentage entre 0 et 100.');
        if (champ('commande').checked && !(commande > 0)) return refus(champ('commande-n'), 'À partir de quel montant, hors taxes ?');
        const co = data().company, avant = { remiseAccordAuDela: co.remiseAccordAuDela, encoursAccord: co.encoursAccord, commandeAccordAuDela: co.commandeAccordAuDela };
        const poser = v => { Object.assign(data().company, v); o.save(true); o.redessiner(); };
        close(); poser({ remiseAccordAuDela: remise, encoursAccord: champ('encours').checked, commandeAccordAuDela: commande });
        toastUndo('C\'est réglé', () => poser(avant));
      };
      $('#ok', root).onclick = enregistrer;
      f.onsubmit = ev => { ev.preventDefault(); enregistrer(); };
    });
  }

  // ---------- la page ----------
  const parDate = (a, b) => String(a.demandeLe).localeCompare(String(b.demandeLe));
  function dessiner(z) {
    const l = o.lus(), peut = l.peutDecider, regle = o.accordRegle();
    const attend = o.aDecider(l).slice().sort(parDate);
    // Ce qu'on a demandé soi-même et qui n'est pas encore parti : la réponse, puis le geste.
    const miennes = l.accords.filter(a => a.mienne && a.statut !== 'refuse' && o.pieceEncoreBrouillon(a.piece, a.geste)).sort((a, b) => (b.statut === 'accorde') - (a.statut === 'accorde') || parDate(a, b));
    const autres = l.accords.filter(a => !attend.includes(a) && !miennes.includes(a)).map(resume);
    if (!l.accords.length && !regle) {
      z.innerHTML = o.etatVide('Aucune demande d\'accord', [peut ? 'Tu peux garder la main sur ce que ton équipe fait seule : au-delà d\'une remise, du crédit laissé à un client ou du montant d\'une commande fournisseur, SkanFact lui fait demander ton accord. Tu réponds ici, ou depuis ton accueil.' : 'Quand l\'entreprise le demande, une remise, un crédit ou une commande au-delà d\'un seuil attend l\'accord du propriétaire ou d\'un administrateur. Pour l\'instant, rien n\'en demande.'], peut ? [['dac-regler', 'Choisir ce qui demande ton accord…', true]] : [], { ic: 'personne' });
    } else {
      const q = S.q.trim().toLocaleLowerCase('fr'), vus = q ? autres.filter(x => [x.texte, x.suite, x.a.demandeur, x.a.motif, x.d && x.d.number].join(' ').toLocaleLowerCase('fr').includes(q)) : autres, page = paginate(vus, S);
      const tete = (t, n, suite = '') => `<div class="dac-t"><h2>${t}${n ? ` <span class="dac-nb">${n}</span>` : ''}</h2>${suite}</div>`;
      z.innerHTML = `${peut ? `<section class="dac-s" id="dac-attend">${tete('À décider', attend.length, attend.length ? '<span class="dac-d">Un accord couvre la pièce telle qu\'elle est : si elle grossit, on te redemande.</span>' : '')}
          ${attend.length ? `<ul>${attend.map((a, i) => carte(a, i === 0)).join('')}</ul>` : '<p class="dac-rien">Rien n\'attend ta décision.</p>'}</section>` : ''}
        ${miennes.length || !peut ? `<section class="dac-s" id="dac-miennes">${tete('Tes demandes', miennes.length, miennes.some(a => a.statut === 'en_attente') ? '<span class="dac-d">Le propriétaire ou un administrateur décide. Tu verras sa réponse ici et sur ton accueil.</span>' : '')}${miennes.length ? `<ul>${miennes.map((a, i) => mienne(a, i === 0 && !attend.length && a.statut === 'accorde')).join('')}</ul>` : '<p class="dac-rien">Tu n\'as rien demandé qui attende une réponse.</p>'}</section>` : ''}
        ${autres.length ? `<section class="dac-s" id="dac-faites">${tete(autres.every(x => x.a.statut !== 'en_attente') ? 'Déjà décidées' : 'Les autres demandes', autres.length, autres.length > 8 ? `<label class="cherche dac-q">${lfIc('recherche', 16)}<input type="search" id="dac-q" autocomplete="off" placeholder="Une personne, un client…" value="${h(S.q)}" aria-label="Chercher dans les demandes"></label>` : '')}
          ${vus.length ? `<ul>${page.rows.map(ligne).join('')}</ul>${pagerBar(page.pg, { noun: 'demande' })}` : '<p class="dac-rien">Aucune demande ne correspond à ta recherche.</p>'}${l.accords.length >= 50 ? '<p class="dac-rien">Les 50 demandes les plus récentes.</p>' : ''}</section>` : ''}
        ${regles(peut)}`;
    }
    brancher(z, o.redessiner);
    if ($('#dac-regler', z)) $('#dac-regler', z).onclick = regler;
    const qq = $('#dac-q', z);
    if (qq) qq.oninput = () => { S.q = qq.value; S.page = 1; o.sansPerdreLaFrappe(qq, () => dessiner(z)); };
    if ($('#dac-faites', z)) bindPager($('#dac-faites', z), S, () => dessiner(z), '#dac-faites');
  }
  // La pièce d'un autre poste n'est pas encore dans le dossier lu à l'ouverture : la page se relit, sur la pièce.
  function brancher(z, fini) {
    o.brancherDecisions(z, fini);
    $$('[data-dac-recharger]', z).forEach(b => { b.onclick = () => { history.replaceState(null, '', b.dataset.dacRecharger); location.reload(); }; });
  }

  // ---------- la même, dans une fenêtre (l'accueil) ----------
  function fenetre(id, fini) {
    const a = ((o.lus() || {}).accords || []).find(x => x.id === id);
    if (!a) return;
    const v = situation(a);
    modal(`<h2>${h(a.demandeur)} demande ton accord</h2>
      <div class="dac-w" data-accord="${h(a.id)}"><p class="dac-wq">${h(a.demandeur)} voudrait ${voudrait(a)} ${quoi(a, v.d)}.</p><p class="small muted">${laPiece(a, v.d)} · demandé ${quand(a.demandeLe)}</p>
      ${tuiles(a, v.d)}${alerte(a, v)}
      ${v.inutile || v.auj ? '' : `<p class="small muted">Si tu acceptes, ${h(a.demandeur)} ${enCommande(a) ? 'envoie la commande' : 'émet la facture'} telle qu'elle est aujourd'hui. Si tu refuses, elle reste en brouillon et ton mot lui est montré.</p>`}</div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Plus tard</button>${boutons(a, v, true)}</div>`, (root, close) => {
      brancher(root, fini);
      // Décider ferme la fenêtre d'abord : « Refuser… » ouvre la sienne, et le résultat se lit sur l'accueil.
      $$('[data-accord-accorder], [data-accord-refuser], [data-dac-ouvrir]', root).forEach(b => { const faire = b.onclick; b.onclick = ev => { close(); if (faire) faire(ev); }; });
    });
  }
  return { dessiner, fenetre };
};
