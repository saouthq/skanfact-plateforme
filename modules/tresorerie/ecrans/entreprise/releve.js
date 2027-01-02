// Du relevé de banque à la facture (1.390.424 ; docs/tresorerie.md). Dans la fenêtre du relevé importé, la section des lignes reçues qui répondent à une
// facture ouverte : ce que la banque nomme et qui tombe juste se présente coché, le reste se propose avec sa phrase. Chargée à l'import d'un relevé.
// Ce qui répond et ce qui s'écrit se calculent au moteur (`C.facturesDuReleve`, `C.noterPaiementsDuReleve`) ; ici, on montre et on choisit.
// `i` : le rang de la ligne parmi celles que SkanFact ne connaît pas, le même que celui du bouton « Créer le mouvement ».
window.SkanReleve = function (o) {
  'use strict';
  const { C, company, h, $, $$, pl, info, enLecture, avertValideHtml, majAvertValide, dateDansLaPeriodeValidee, dejaDansSkanFact, facturesAEncaisser,
    encaisserEnsemble, paymentForm, docById } = o;
  const D = () => o.donnees();
  const argent = v => C.money(v, company().currency);

  // `lignes` : celles du relevé que SkanFact ne connaît pas ; `libres` : les mouvements du compte que ce relevé n'a pas rapprochés. Rien à proposer : null.
  function devant(lignes, libres, accId, auLivre) {
    const reponses = C.facturesDuReleve(D(), company(), lignes, libres);
    if (!reponses.length) return null;
    const lecture = enLecture('documents');
    const vues = reponses.map(r => {
      const parts = r.choix.length === 1 ? r.choix[0].parts : [];
      const clos = C.isClosedDate(D(), r.ligne.date) ? C.closedPeriodLabel(D(), r.ligne.date) : '';
      // Ton cabinet a déjà écrit une part de cette facture, mais pas toute la ligne : ce n'est pas à cette fenêtre de les accorder.
      const aMoitie = parts.find(x => { const d = C.dejaAuLivreDe(D(), x.piece, auLivre); return d > 0.0005 && d < x.montant - 0.0005; });
      const auCabinet = parts.length > 0 && !aMoitie && parts.every(x => C.dejaAuLivreDe(D(), x.piece, auLivre) > 0.0005);
      const cochable = !lecture && !clos && !r.depasse && !aMoitie && r.choix.length > 0;
      // Le client qu'on peut servir à la main, quand la case ne suffit pas : celui que la banque nomme, ou dont elle cite la facture.
      const ouvertes = r.client && r.client.id ? facturesAEncaisser(r.client.id) : [];
      return { ...r, parts, clos, aMoitie, auCabinet, cochable, ouvertes, aLaMain: !lecture && !clos && ouvertes.length > 0 && (r.depasse > 0 || !!aMoitie || !!r.suite) };
    });
    const parRang = new Map(vues.map(v => [v.i, v]));

    const uneFacture = (x, seule) => `<div class="tr-imp-m"><b class="nw">${h(x.piece.numero || 'Sans numéro')}</b> <span class="small muted">${h(x.piece.client || '—')} · ${x.piece.avant ? 'd\'avant SkanFact, ' : ''}du ${C.fmtDate(x.piece.date)}</span> <span class="nw m">${seule ? '' : argent(x.montant)}</span></div>`;
    const lesFactures = choix => choix.parts.map(x => uneFacture(x, choix.parts.length === 1)).join('');
    // Ce qu'il faut savoir avant de cocher. Rien, quand la banque nomme la facture ou le client et que le montant tombe juste.
    function phrases(v) {
      const n = v.choix.length, l = v.parts, une = l.length === 1, reste = l.length ? l[l.length - 1].reste : 0, out = [];
      if (v.clos) out.push(`${h(v.clos.charAt(0).toUpperCase() + v.clos.slice(1))} est clôturé : rouvre-le dans Comptabilité, Clôtures, pour y noter ce paiement.`);
      if (v.aMoitie) out.push(`Ton cabinet a déjà écrit ${argent(C.dejaAuLivreDe(D(), v.aMoitie.piece, auLivre))} de ${h(v.aMoitie.piece.numero)} à son livre : note ce paiement à la main, pour dire lequel c'est.`);
      else if (v.auCabinet) out.push('Ton cabinet l\'a déjà à son livre : il ne le comptera pas deux fois.');
      const deTrop = v.suite ? C.round3(Number(v.ligne.montant) - v.suite.total) : v.depasse || 0, rs = v.suite ? v.suite.retenue : v.retenue;
      if (v.suite && !(deTrop > 0)) out.push(`Aucune facture ${h(C.deNom(v.client.nom))} ne fait ce montant : ce client te doit ${argent(v.suite.total)} sur ${v.suite.factures} factures.`);
      else if (deTrop > 0) {
        const du = argent(C.round3(Number(v.ligne.montant) - deTrop));
        out.push(`${v.suite ? `${h(v.client.nom)} ne te doit plus que ${du}${v.suite.factures > 1 ? ` sur ${v.suite.factures} factures` : ''}` : `${une ? 'Cette facture n\'attend' : 'Ces factures n\'attendent'} plus que ${du}`} : la ligne porte ${argent(deTrop)} de plus.${rs && Math.abs(rs - deTrop) < 0.0005 ? ' C\'est la retenue à la source que ton client devait garder : il a tout payé.' : ''}`);
      }
      if (v.suite && !v.ouvertes.length) out.push('C\'est une facture d\'avant SkanFact : note ce paiement depuis la fiche du client.');
      if (v.suite || v.depasse) { /* dit au-dessus */
      } else if (n > 1) {
        out.push(`${v.autres ? 'Plus de quatre réponses tombent' : `${n} réponses tombent`} juste : choisis celle que la ligne paie.${v.parce === 'montant' ? ' La banque ne nomme aucun de ces clients.' : ''}`);
      } else if (n) {
        if (v.enPartie) out.push(`Payée en partie : il ${une ? 'lui ' : ''}resterait ${argent(reste)}${une ? '' : ` sur ${h(l[l.length - 1].piece.numero)}`}.`);
        if (v.parce === 'montant') out.push(`${une ? 'Même montant' : 'Leur somme fait ce montant'}, mais la banque ne nomme pas ce client : coche si c'est bien lui.`);
        if (v.parce === 'cheques') out.push('Ces factures font la somme du dépôt, et leurs chèques ne sont pas notés : coche si ce sont bien elles.');
        if (v.avec) out.push('La banque ne cite pas toutes ces factures, mais leur somme fait ce montant : coche si ce sont bien elles.');
        if (v.plusTard) out.push('Cette facture est datée après le paiement : coche si l\'argent est arrivé avant elle.');
        const rs = v.enPartie ? 0 : C.round3(l.reduce((s, x) => s + (x.piece.retenue || 0), 0));
        if (rs > 0.0005) out.push(`Ton client garde ${argent(rs)} de retenue à la source : demande-lui son attestation.`);
        if (v.choix[0].ecart) out.push(`${argent(Math.abs(v.choix[0].ecart))} d'arrondi ${v.choix[0].ecart > 0 ? 'manque' : 'en trop'} : la facture se solde avec.`);
      }
      if (v.deja && v.cochable) out.push('Le même montant est déjà dans SkanFact, noté autrement : en cochant, tu diras si c\'est cet argent-là.');
      return out.map(x => `<div class="small muted">${x}</div>`).join('');
    }
    const rangee = (v, creer) => {
      const nums = v.parts.map(x => x.piece.numero).join(', '), radio = (x, j, texte) => `<label class="tr-imp-choix"><input type="radio" name="fac-${v.i}" data-fac="${v.i}" value="${j}"${j === '' ? ' checked' : ''}${v.cochable ? '' : ' disabled'}><span>${texte}</span></label>`;
      return `<tr data-ligne-fac="${v.i}"><td>${v.choix.length === 1 && v.cochable ? `<input type="checkbox" data-fac="${v.i}" value="0"${v.sur ? ' checked' : ''} aria-label="${h(`Noter ce paiement sur ${nums}`)}">` : ''}</td>
        <td><span class="nw">${C.fmtDate(v.ligne.date)}</span><div class="small muted">${h(v.ligne.libelle)}</div></td>
        <td>${v.choix.length > 1 ? v.choix.map((x, j) => radio(x, j, lesFactures(x))).join('') + radio(null, '', 'Aucune de celles-là') : v.choix.length ? lesFactures(v.choix[0]) : ''}${phrases(v)}
          ${v.aLaMain ? `<div class="mt"><button type="button" class="btn btn-sm" data-fac-main="${v.i}">${v.ouvertes.length > 1 ? 'Noter sur ses factures…' : 'Noter ce paiement…'}</button></div>` : ''}</td>
        <td class="r"><span class="nw m ok-text">${argent(v.ligne.montant)}</span><div class="mt">${creer(v.i)}</div></td></tr>`;
    };
    // `creer(i)` : le bouton « Créer le mouvement » de la ligne, celui de toute la fenêtre.
    const html = creer => `<h3 class="tr-h">Un paiement pas encore noté : sa facture est ouverte ${info('tre.releveFacture')}</h3>
      <p class="small muted">${lecture ? 'Ton rôle te laisse lire les factures, pas y noter un paiement : le propriétaire ou un administrateur peut le faire.' : 'Coche ceux que tu reconnais : chaque paiement se note sur sa facture, au jour de la banque, et naît pointé.'}</p>
      <div class="scroll-x"><table class="list compact" id="imp-factures"><thead><tr><th style="width:40px"></th><th>Sur le relevé</th><th>La facture</th><th class="r">Montant</th></tr></thead><tbody>${vues.map(v => rangee(v, creer)).join('')}</tbody></table></div>`;

    // La fenêtre ouverte. `dire` redit son bouton ; `retenir(i, x)` pointe des mouvements déjà là à la place ; `regler(i, mot)` : la ligne n'attend plus rien.
    function brancher(root, { dire, retenir, regler }) {
      const cases = $$('[data-fac]', root), sures = new Set();
      const choixDe = c => (c.value === '' ? null : parRang.get(Number(c.dataset.fac)).choix[Number(c.value)]);
      const cochees = () => cases.filter(c => c.checked && !c.disabled && choixDe(c)).map(c => { const v = parRang.get(Number(c.dataset.fac)); return { i: v.i, ligne: v.ligne, choix: choixDe(c) }; });
      // Une facture ne se paie qu'une fois : ce qu'une ligne a pris ne se choisit plus sur une autre tant qu'elle le tient. `reglees` : les
      // lignes créées en mouvement, retenues ou notées à la main.
      function poser(reglees) {
        const tient = new Map();
        reglees.forEach(lacher);
        cases.filter(c => c.checked && choixDe(c)).forEach(c => choixDe(c).parts.forEach(x => tient.set(x.piece.id, c.dataset.fac)));
        $$('[data-fac-main]', root).forEach(b => { b.disabled = reglees.has(b.dataset.facMain); });
        cases.forEach(c => {
          const pris = choixDe(c) && choixDe(c).parts.find(x => tient.has(x.piece.id) && tient.get(x.piece.id) !== c.dataset.fac);
          c.disabled = reglees.has(c.dataset.fac) || !parRang.get(Number(c.dataset.fac)).cochable || !!(pris && !c.checked);
          c.title = pris && !c.checked ? `${pris.piece.numero} est déjà prise par une autre ligne de ce relevé` : '';
        });
        const jour = dateDansLaPeriodeValidee(cochees().map(x => x.ligne.date), dire);
        majAvertValide($('#imp-valide', root), jour, jour, { sujet: 'Un de ces paiements', fem: false, neuve: true, geste: 'En le notant' });
      }
      const lacher = i => cases.filter(c => c.dataset.fac === String(i)).forEach(c => { c.checked = c.type === 'radio' && c.value === ''; });
      cases.forEach(c => c.onchange = () => {
        const v = parRang.get(Number(c.dataset.fac));
        if (!c.checked || !choixDe(c) || !v.deja || sures.has(v.i)) return dire();
        // L'argent est peut-être déjà dans SkanFact, noté autrement : la question, avant de cocher.
        lacher(v.i); dire();
        dejaDansSkanFact(v.ligne, v.deja, () => { sures.add(v.i); c.checked = true; dire(); }, x => retenir(v.i, x), 'noter le paiement');
      });
      $$('[data-fac-main]', root).forEach(b => b.onclick = () => {
        const v = parRang.get(Number(b.dataset.facMain)), l = v.ligne;
        const prevu = { amount: C.round3(Number(l.montant)), date: l.date, method: C.moyenDuReleve(l.libelle), accountId: accId, reference: l.reference || '', reconciled: true };
        const note = () => { b.textContent = 'Noté, pointé'; regler(v.i, 'Noté sur sa facture'); };
        const ouvertes = facturesAEncaisser(v.client.id), citee = v.parts.find(x => !x.piece.avant);
        if (ouvertes.length > 1) return encaisserEnsemble(v.client.id, { ...prevu, ...(citee ? { exige: citee.piece.id } : {}) }, note);
        if (ouvertes.length) paymentForm(docById(ouvertes[0].id), note, null, false, undefined, prevu);
      });
      return { cochees, poser };
    }

    // Écrire ce qui est coché. `dit` : la phrase du message ; `valides` et `quoi` : les paiements tombés dans la période que le cabinet a validée.
    function noter(choisies) {
      const r = C.noterPaiementsDuReleve(D(), company(), choisies, { accountId: accId, auLivre }), n = new Set(r.ecrits.map(e => e.ligne)).size, f = new Set(r.ecrits.map(e => e.porteur)).size, m = r.refus.length;
      const dedans = [...new Set(r.ecrits.map(e => e.ligne))].filter(l => dateDansLaPeriodeValidee([l.date]));
      return { defaire: () => r.defaire(D()), valides: dedans.length,
        quoi: dedans.length ? `${dedans.length > 1 ? `${dedans.length} paiements de clients, datés du ${C.fmtDate(dedans[0].date)} au ${C.fmtDate(dedans[dedans.length - 1].date)}` : `un paiement de client daté du ${C.fmtDate(dedans[0].date)}`} (relevé de la banque)` : '',
        dit: [n ? `${pl(n, 'paiement noté', 'paiements notés')} sur ${f > 1 ? `${f} factures` : 'sa facture'}` : '',
          m ? `${pl(m, 'paiement')} ${m > 1 ? 'n\'ont pas été notés : leurs factures ont' : 'n\'a pas été noté : sa facture a'} été payée${m > 1 ? 's' : ''} entre-temps` : ''].filter(Boolean).join(' ; ') };
    }
    return { nb: vues.length, a: i => parRang.has(i), html, brancher, noter, avertHtml: () => avertValideHtml('imp-valide') };
  }
  return { devant };
};
