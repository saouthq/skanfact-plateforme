// « Payer par virement » : régler plusieurs fournisseurs d'un coup, et la lettre à remettre à la banque (1.390.411 ; docs/tresorerie.md). Chargée au
// premier geste (les Achats, la Trésorerie, le menu d'un règlement). Ce qui reste à payer, ce qui empêche un virement, la feuille et les ordres déjà
// faits se calculent au moteur (`C.piecesAVirer`, `C.lignesDOrdre`, `C.ordresDeVirement`, `C.ordreDeVirementHtml`) ; ici, on choisit et on enregistre.
// Un règlement par pièce, comme « Régler ensemble » ; ce que la banque a signé se garde à côté, sur le règlement (`ordre`). SkanFact ne vire rien.
window.SkanVirement = function (o) {
  'use strict';
  const { C, company, h, $, $$, modal, refus, toast, toastUndo, confirmDialog, lbl, pl, formValues, lireMontant, dateFieldHtml, enLecture, refusLecture, peutComptes,
    accountForm, modeleCompte, supplierById, supplierForm, purchaseById, allerParametres, save, closedBlock, avertValideHtml, majAvertValide, periodeValideeLue, dateDansLaPeriodeValidee,
    phraseAnnulationValidee, direAuComptableApres, brancherAvantDepart, apercuDocument, bridge, sansReseau = () => navigator.onLine === false } = o;
  const D = () => o.donnees();
  const argent = v => C.money(v, company().currency);
  const compteDe = id => (D().accounts || []).find(a => a.id === id) || null;
  const comptesCaches = () => (bridge.droitsDossier().cachees || []).includes('accounts');
  const HORS_LIGNE = 'Un règlement attend le réseau, pour ne jamais payer deux fois : réessaie dès qu\'il revient.';
  // Régler, compléter, défaire : le rôle et le réseau d'abord, avant toute saisie.
  const retenu = () => (enLecture('purchases') ? refusLecture('purchases') : sansReseau() ? HORS_LIGNE : '');
  const POURQUOI = {
    fournisseur: 'Aucun fournisseur sur cette pièce : ouvre-la pour le choisir',
    vide: 'RIB à compléter : sans lui, la banque ne peut pas virer',
    faux: 'RIB à corriger',
    etranger: 'Compte à l\'étranger : ce virement se demande à part à ta banque',
  };

  // `ids` : les pièces déjà choisies dans la liste (sinon, tout ce qui presse est coché). `garde` : la fenêtre telle qu'on l'a laissée.
  function ouvrir(ids, done, garde) {
    if (retenu()) { toast(retenu(), true); return; }
    const t = C.today(), cur = company().currency, g = garde || {}, voulues = ids && ids.length ? ids : null;
    const { pieces: toutes, devises } = C.piecesAVirer(D(), company(), t);
    // Les pièces choisies d'abord ; les autres attendent derrière un bouton.
    const pieces = voulues ? [...toutes.filter(x => voulues.includes(x.id)), ...toutes.filter(x => !voulues.includes(x.id))] : toutes;
    if (!pieces.length) { toast(devises.length ? 'Il ne reste à payer que des pièces en devise : chacune se règle seule, au taux du jour.' : 'Rien à payer : toutes tes pièces sont réglées.'); return; }
    const caches = voulues && !g.vues && pieces.some(x => voulues.includes(x.id)) ? pieces.filter(x => !voulues.includes(x.id)) : [];
    const coche0 = x => !x.sansRib && (g.coches ? g.coches.includes(x.id) : voulues ? voulues.includes(x.id) : x.presse);
    const banques = (D().accounts || []).filter(a => a.kind !== 'caisse');
    const compte0 = banques.find(a => a.id === g.accountId) || banques.find(a => a.isDefault) || banques[0] || null;
    const dus = new Map(C.detteFournisseurs(D(), company(), t).avoirs.map(a => [a.supplierId, a.montant]));
    const premiere = new Set(pieces.filter((x, i) => pieces.findIndex(y => y.supplierId === x.supplierId) === i).map(x => x.id));
    const echeance = x => (!x.echeance ? 'sans échéance' : x.retard ? `<span class="warn-text">en retard de ${pl(x.retard, 'jour')}</span>` : x.echeance === t ? 'à payer aujourd\'hui' : `échéance ${C.fmtDate(x.echeance)}`);
    const fin = x => String(x.rib).replace(/\s/g, '').slice(-4);
    const pourquoi = x => (x.sansRib === 'faux' ? `${POURQUOI.faux} : ${C.verifRib(x.rib).court}` : POURQUOI[x.sansRib]);
    const parties = g.parties || {};
    const ligne = (x, i) => `<div class="rm-effet" data-vi="${i}"${caches.includes(x) ? ' hidden' : ''}>
        <label class="check"><input type="checkbox" value="${h(x.id)}" ${coche0(x) ? 'checked' : ''}${x.sansRib ? ' disabled' : ''}><span><b>${h(x.nom || 'Sans fournisseur')}</b> · ${h(x.piece)}
          <small>${echeance(x)}${x.sansRib ? '' : ` · RIB ··· ${h(fin(x))}`}<span data-vi-rs></span>${dus.has(x.supplierId) && premiere.has(x.id) ? ` · <span class="warn-text">te doit déjà ${argent(dus.get(x.supplierId))} (un avoir ou un trop-payé à déduire)</span>` : ''}</small></span></label>
        <b class="m nw" data-vi-m>${argent(x.reste)}</b>
        ${x.sansRib ? `<div class="rm-b vi-non"><span class="warn-text">${h(pourquoi(x))}</span>${/vide|faux/.test(x.sansRib) && !enLecture('suppliers') ? ` <button type="button" class="vi-lien" data-vi-rib="${i}">${x.sansRib === 'vide' ? 'Compléter le RIB…' : 'Corriger le RIB…'}</button>` : ''}</div>`
          : `<button type="button" class="btn-lien rm-b" data-vi-ouvre="${i}" aria-expanded="${parties[x.id] ? 'true' : 'false'}">Virer une partie…</button>
        <div class="rm-banque" id="vi-partie-${i}"${parties[x.id] ? '' : ' hidden'}><label class="field">${lbl('Montant à virer', 'tre.ordrePartie')}<input type="text" inputmode="decimal" class="num montant" data-montant autocomplete="off" data-vi-mt="${i}" value="${h(parties[x.id] || C.money(x.reste, null, C.decimalsFor(cur)))}"></label></div>`}</div>`;
    const sansCompte = comptesCaches() ? 'Ton rôle ne montre pas les comptes : l\'argent sortira du compte par défaut.' : 'Aucun compte bancaire : l\'ordre ne dira pas quel compte débiter.';
    modal(`<h2>Payer par virement</h2>
      <p class="small">Coche ce que tu paies : un règlement s'enregistre par pièce, et l'ordre à remettre à ta banque porte une ligne par fournisseur. SkanFact ne fait aucun virement lui-même.</p>
      <div class="rm-haut"><label class="check"><input type="checkbox" id="vi-tout"> Tout cocher</label>${pieces.length > 12 ? '<input type="search" id="vi-q" placeholder="Fournisseur, pièce, montant…" aria-label="Chercher une pièce à payer">' : ''}</div>
      <div class="rm-liste" id="vi-liste" data-devise="${h(cur)}">${pieces.map(ligne).join('')}</div>
      ${caches.length ? `<p class="small" id="vi-autres-l"><button type="button" class="vi-lien" id="vi-autres">Voir ${caches.length > 1 ? `les ${caches.length} autres pièces` : 'l\'autre pièce'} à payer</button></p>` : ''}
      ${devises.length ? `<p class="small muted" id="vi-devises">${devises.length > 1 ? `${devises.length} pièces en devise ne sont` : 'Une pièce en devise n\'est'} pas ici : ${devises.length > 1 ? 'chacune se règle seule' : 'elle se règle seule'}, au taux du jour.</p>` : ''}
      <p class="rm-pied"><b id="vi-tot" aria-live="polite"></b><span class="small muted" id="vi-rs" aria-live="polite"></span></p>
      <form id="vi" class="grid-2" data-devise="${h(cur)}">
        ${dateFieldHtml(lbl('Date du virement', 'tre.ordreDate'), 'date', g.date || t, { obligatoire: true })}
        ${banques.length ? `<label class="field">${lbl('Compte à débiter', 'tre.ordreCompte')}<select name="accountId">${banques.map(a => `<option value="${h(a.id)}" ${compte0 && a.id === compte0.id ? 'selected' : ''}>${h(a.name || 'Compte')}</option>`).join('')}</select></label>`
          : `<div class="field"><span class="small">${sansCompte}</span>${peutComptes() && !comptesCaches() ? ' <button type="button" class="btn btn-sm" id="vi-compte">Créer le compte bancaire…</button>' : ''}</div>`}
        <label class="field span-2">${lbl('Référence', 'tre.ordreRef')}<input type="text" name="reference" maxlength="40" value="${h(g.reference == null ? C.referenceDOrdre(D(), g.date || t) : g.reference)}"></label>
      </form>
      <div id="vi-avert"></div>
      ${avertValideHtml('vi-valide')}
      ${avertValideHtml('vi-avant')}
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button type="button" class="btn" id="vi-voir">Voir l'ordre</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        const f = $('#vi', root), cases = $$('#vi-liste input[type=checkbox]', root), rangees = $$('#vi-liste [data-vi]', root), ref = $('[name=reference]', f), jour = $('[name=date]', f);
        const caseMontant = i => $(`[data-vi-mt="${i}"]`, root);
        const enPartie = i => { const z = $(`#vi-partie-${i}`, root); return !!z && !z.hidden; };
        const montant = i => (enPartie(i) ? C.round3(lireMontant(caseMontant(i).value)) : pieces[i].reste);
        const cochees = () => pieces.map((x, i) => ({ x, i })).filter(({ i }) => cases[i].checked);
        const visibles = () => rangees.map((x, i) => (x.hidden || cases[i].disabled ? -1 : i)).filter(i => i >= 0);
        const compteChoisi = () => (banques.length ? banques.find(a => a.id === $('[name=accountId]', f).value) || null : null);
        // La fenêtre se referme pour une fiche et revient telle quelle. `plus` : le fournisseur dont le RIB vient d'être complété, à payer.
        const tenu = plus => ({ coches: [...cochees().map(({ x }) => x.id), ...pieces.filter(x => plus && x.supplierId === plus).map(x => x.id)], date: formValues(f).date, accountId: (compteChoisi() || {}).id, reference: ref.value,
          vues: !$('#vi-autres', root), parties: Object.fromEntries(pieces.map((x, i) => [x.id, enPartie(i) ? caseMontant(i).value : '']).filter(([, v]) => v)) });
        const revenir = plus => { const x = tenu(plus); close(); ouvrir(ids, done, x); };
        // La référence suit le jour tant qu'on ne l'a pas écrite soi-même.
        const soldes = new Map(), soldeAu = (c, iso) => { const k = `${c.id}|${iso}`; if (!soldes.has(k)) soldes.set(k, C.accountBalance(D(), company(), c.id, iso).balance); return soldes.get(k); };
        let refSuit = g.reference == null || g.reference === C.referenceDOrdre(D(), g.date || t);
        ref.addEventListener('input', () => { refSuit = false; });

        const dire = () => {
          const v = formValues(f), l = cochees(), jourV = v.date || t, dec = C.decimalsFor(cur);
          if (refSuit && v.date) ref.value = C.referenceDOrdre(D(), v.date);
          let total = 0, retenue = 0;
          pieces.forEach((x, i) => {
            if (x.sansRib) return;
            const m = montant(i), rs = C.retenueDUnReglement(D(), company(), purchaseById(x.id) || {}, m, jourV);
            $('[data-vi-m]', rangees[i]).textContent = argent(m > 0 ? m : 0);
            $('[data-vi-rs]', rangees[i]).textContent = `${enPartie(i) && m < x.reste - 0.0005 ? ` · sur ${C.money(x.reste, null, dec)}` : ''}${rs > 0.0005 ? ` · tu gardes ${C.money(rs, null, dec)} pour l'État` : ''}`;
            if (cases[i].checked) { total = C.round3(total + Math.max(0, m)); retenue = C.round3(retenue + rs); }
          });
          const combien = new Set(l.map(({ x }) => x.supplierId)).size;
          $('#vi-tot', root).textContent = l.length ? `${pl(l.length, 'pièce')}, ${pl(combien, 'fournisseur')} · ${argent(total)}` : 'Rien de coché.';
          $('#vi-rs', root).textContent = retenue > 0.0005 ? `Tu gardes ${argent(retenue)} pour l'État (retenue à la source), à reverser avec la déclaration ${C.deLibelle(`${C.MONTHS_FR[Number(jourV.slice(5, 7)) - 1]} ${jourV.slice(0, 4)}`)}. Taux et assiette : À VÉRIFIER\u2060 avec ton comptable.` : '';
          const ok = $('#ok', root);
          ok.textContent = l.length > 1 ? `Enregistrer les ${l.length} règlements` : 'Enregistrer le règlement';
          const vis = visibles(), tout = $('#vi-tout', root);
          tout.disabled = !vis.length; tout.checked = vis.length > 0 && vis.every(i => cases[i].checked); tout.indeterminate = vis.some(i => cases[i].checked) && !tout.checked;
          avertir(l, total, jourV);
          majAvertValide($('#vi-valide', root), dateDansLaPeriodeValidee([v.date], dire), v.date, { sujet: 'Ce virement', fem: false, neuve: true, geste: 'En l\'enregistrant' });
        };

        // Ce que la banque renverrait, ou ce que le compte ne porte pas : dit avant le geste, avec le bouton qui le règle.
        function avertir(l, total, jourV) {
          const c = compteChoisi(), dits = [];
          if (!String(company().name || '').trim()) dits.push(['<span>Le nom de ta société n\'est pas sur ta fiche : l\'ordre ne dirait pas qui l\'envoie.</span>', 'societe', 'Renseigner ta fiche…', () => { close(); allerParametres('entreprise', 'p-identite:name'); }]);
          if (c && !String(c.rib || '').trim()) dits.push([`<span>Le compte « ${h(c.name)} » n'a pas de RIB : l'ordre ne dira pas quel compte débiter.</span>`, 'rib', peutComptes() ? 'Renseigner le RIB du compte…' : '', () => accountForm(c, () => revenir(), null, { focus: 'rib' })]);
          const parRib = new Map();
          l.forEach(({ x }) => { const k = String(x.rib).replace(/\s/g, ''); parRib.set(k, (parRib.get(k) || new Map()).set(x.supplierId, x.nom)); });
          parRib.forEach((noms, k) => { if (noms.size > 1) dits.push([`<span>${[...noms.values()].map(n => `<b>${h(n)}</b>`).join(' et ')} ont le même RIB (··· ${h(k.slice(-4))}) : vérifie leurs fiches avant de remettre l'ordre.</span>`]); });
          if (c && total > 0) {
            const porte = soldeAu(c, jourV), apres = C.round3(porte - total);
            if (apres < -0.0005) dits.push([`<span>« ${h(c.name)} » porte ${argent(porte)} ${jourV === t ? 'aujourd\'hui' : `au ${C.fmtDate(jourV)}`} : après ce virement, ${argent(apres)}.</span>`]);
          }
          $('#vi-avert', root).innerHTML = dits.length ? `<div class="warn-box">${dits.map(([txt, id, bouton]) => `<div class="ctrl-geste">${txt}${bouton ? `<button type="button" class="btn btn-sm" id="vi-a-${id}">${bouton}</button>` : ''}</div>`).join('')}</div>` : '';
          dits.forEach(([, id, bouton, geste]) => { if (bouton) $(`#vi-a-${id}`, root).onclick = geste; });
        }

        $('#vi-liste', root).addEventListener('change', e => { if (e.target.type === 'checkbox') dire(); });
        $('#vi-liste', root).addEventListener('input', e => { if (e.target.dataset.viMt == null) return; cases[Number(e.target.dataset.viMt)].checked = true; dire(); });
        f.addEventListener('input', dire); f.addEventListener('change', dire);
        $('#vi-tout', root).onchange = e => { visibles().forEach(i => { cases[i].checked = e.target.checked; }); $('#vi-liste', root).dispatchEvent(new Event('change')); dire(); };
        if ($('#vi-q', root)) $('#vi-q', root).oninput = e => {
          const q = e.target.value.trim(), vus = !$('#vi-autres', root);
          pieces.forEach((x, i) => { rangees[i].hidden = q ? !C.correspondRecherche([x.nom, x.piece, C.money(x.reste, '')].join(' '), q) : !vus && caches.includes(x); });
          dire();
        };
        if ($('#vi-autres', root)) $('#vi-autres', root).onclick = () => {
          caches.forEach(x => { rangees[pieces.indexOf(x)].hidden = false; }); $('#vi-autres-l', root).remove(); dire();
          (cases[pieces.indexOf(caches.find(x => !x.sansRib) || caches[0])]).focus();
        };
        // Refermer « une partie » rend la pièce à son reste entier : ce qui ne se voit plus ne compte plus.
        $$('[data-vi-ouvre]', root).forEach(b => b.onclick = () => {
          const i = Number(b.dataset.viOuvre), z = $(`#vi-partie-${i}`, root), c = caseMontant(i);
          z.hidden = !z.hidden; b.setAttribute('aria-expanded', String(!z.hidden)); b.textContent = z.hidden ? 'Virer une partie…' : 'Virer tout le reste';
          if (z.hidden) c.value = C.money(pieces[i].reste, null, C.decimalsFor(cur)); else { c.focus(); c.select(); }
          dire();
        });
        pieces.forEach((x, i) => { if (enPartie(i)) $(`[data-vi-ouvre="${i}"]`, root).textContent = 'Virer tout le reste'; });
        $$('[data-vi-rib]', root).forEach(b => b.onclick = () => { const x = supplierById(pieces[Number(b.dataset.viRib)].supplierId); if (x) supplierForm(x, () => revenir(x.id), null, { focus: 'rib' }); });
        if ($('#vi-compte', root)) $('#vi-compte', root).onclick = () => accountForm(null, () => revenir(), modeleCompte());
        brancherAvantDepart(f, $('#vi-avant', root), 'ce virement');
        dire();

        // Ce qui est coché, contrôlé : la même porte pour « Voir l'ordre » et pour « Enregistrer ».
        const lire = () => {
          const v = formValues(f), l = cochees(), dec = C.decimalsFor(cur), non = (el, m) => { refus(el, m); return null; };
          if (!l.length) return non($('#vi-liste', root), 'Coche au moins une pièce à payer.');
          for (const { x, i } of l) {
            if (!enPartie(i)) continue;
            const m = montant(i), brut = String(lireMontant(caseMontant(i).value));
            if (!(m > 0)) return non(caseMontant(i), 'Écris le montant à virer en chiffres, plus grand que zéro : par exemple 250,500.');
            if ((brut.split('.')[1] || '').length > dec) return non(caseMontant(i), `Un montant en ${cur} se compte à ${dec} décimales au plus.`);
            if (m > x.reste + 0.0005) return non(caseMontant(i), `Il ne reste que ${argent(x.reste)} à payer sur ${x.piece} : un virement plus grand se note sur la pièce elle-même.`);
          }
          if (!v.date) return non(jour, 'Écris le jour où ta banque doit faire ces virements.');
          const c = compteChoisi(), choix = l.map(({ x, i }) => ({ ...x, montant: montant(i) }));
          return { v, choix, total: C.round3(choix.reduce((a, x) => a + x.montant, 0)), compte: c ? { bank: c.bank || c.name || '', rib: c.rib || '' } : { bank: company().bank || '', rib: company().rib || '' } };
        };
        $('#vi-voir', root).onclick = () => {
          const x = lire();
          if (x) apercu({ le: x.v.date, reference: x.v.reference || '', compteRib: x.compte.rib, compteBanque: x.compte.bank, total: x.total, montant: x.total, lignes: C.lignesDOrdre(x.choix) }, 'rien n\'est encore enregistré : ferme, puis « Enregistrer »');
        };
        $('#ok', root).onclick = async () => {
          if (retenu()) return refus(jour, retenu());
          const x = lire();
          if (!x) return;
          if (x.v.date > t && !await confirmDialog(`La date (${C.fmtDate(x.v.date)}) est dans le futur. Enregistrer quand même ?`, 'Enregistrer', undefined, { titre: 'Un virement daté dans le futur' })) return;
          if (closedBlock(x.v.date, x.choix.length > 1 ? 'Cet ordre de virement' : 'Ce règlement', { changerDate: () => { const c = $('.d-txt', f); if (c) { c.focus(); c.select(); } } })) return;
          // Une pièce réglée entre-temps depuis un autre poste ne se paie pas deux fois : on relit ce qui reste, juste avant d'écrire.
          const frais = new Map(C.piecesAVirer(D(), company(), t).pieces.map(y => [y.id, y.reste]));
          const parties2 = x.choix.filter(y => y.montant > (frais.get(y.id) || 0) + 0.0005);
          if (parties2.length) {
            parties2.forEach(y => { const i = pieces.findIndex(z => z.id === y.id), reste = frais.get(y.id) || 0; pieces[i].reste = reste; cases[i].checked = false; if (!(reste > 0)) { cases[i].disabled = true; pieces[i].sansRib = 'reglee'; $('[data-vi-m]', rangees[i]).textContent = argent(0); } });
            dire();
            return refus($('#vi-liste', root), `${parties2.map(y => `${y.piece} (${y.nom})`).join(', ')} ${parties2.length > 1 ? 'viennent d\'être réglées' : 'vient d\'être réglée'} ailleurs : ${parties2.length > 1 ? 'elles sont décochées' : 'elle est décochée'}. Vérifie le total, puis enregistre.`);
          }
          const valide = dateDansLaPeriodeValidee([x.v.date]), id = C.uid(), compteId = C.compteAEcrire(D(), (compteChoisi() || {}).id || '', 'virement');
          const note = `Ordre de virement de ${argent(x.total)} pour ${pl(x.choix.length, 'pièce')}`;
          x.choix.forEach(y => {
            const p = purchaseById(y.id);
            p.payments = (p.payments || []).concat([{ id: C.uid(), date: x.v.date, amount: y.montant, method: 'virement', accountId: compteId, reference: x.v.reference || '', note,
              ordre: { id, le: x.v.date, nom: y.nom, rib: y.rib, banque: y.banque, compteRib: x.compte.rib, compteBanque: x.compte.bank, total: x.total } }]);
          });
          save(true); close(); if (done) done();
          const dit = `${x.choix.length > 1 ? `${x.choix.length} règlements enregistrés` : 'Règlement enregistré'} : ${argent(x.total)}, à remettre à ta banque`;
          ordre(id, done);
          if (valide) direAuComptableApres(dit, { fait: 'd\'enregistrer', fem: false, quoi: `un ordre de virement daté du ${C.fmtDate(valide)} (${x.choix.map(y => `${y.nom}, ${y.piece}`).join(' ; ')} ; ${argent(x.total)})` });
          else toast(dit);
        };
      });
  }

  const lettre = r => C.ordreDeVirementHtml(company(), { objet: 'règlement de nos fournisseurs', titre: `fournisseurs, ${C.fmtDate(r.le)}`, reference: r.reference, date: r.le, compte: { bank: r.compteBanque, rib: r.compteRib }, lignes: r.lignes });
  // La feuille telle qu'elle sortira. `essai` : elle se regarde avant d'enregistrer. Sinon elle se rouvre autant qu'on veut, avec les RIB du jour où elle est partie.
  function apercu(r, essai, gestes) {
    apercuDocument({ titre: `Ordre de virement · ${C.fmtDate(r.le)}`, html: lettre(r), fichier: `Ordre_de_virement_${r.reference || r.le}.pdf`, imprimer: true,
      cote: `<div class="pa-doc-i"><b>${pl(r.lignes.length, 'bénéficiaire')} · ${argent(r.montant)}</b><span>${essai ? h(essai) : 'signe-le, mets ton cachet, et remets-le à ta banque'}</span></div>
        ${r.compteRib ? '' : '<div class="pa-doc-i"><b>Le compte à débiter n\'a pas de RIB</b><span>la feuille ne le porte pas : écris-le à la main, ou complète la fiche du compte avant d\'enregistrer</span></div>'}
        ${r.change ? `<div class="pa-doc-i" id="vi-change"><b>Un règlement a changé depuis</b><span>la feuille du ${C.fmtDate(r.le)} portait ${argent(r.total)} ; celle-ci dit ${argent(r.montant)}</span></div>` : ''}
        <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>certaines banques demandent leur propre formulaire, ou un fichier à déposer sur leur site</span></div>`,
      gestes: gestes || [] });
  }
  const trouver = id => C.ordresDeVirement(D()).find(r => r.id === id);
  function ordre(id, done) {
    const r = trouver(id);
    if (!r) return;
    apercu(r, '', [{ id: 'vi-csv', label: 'Fichier (CSV)', run: () => fichier(r).then(() => ordre(id, done)) },
      ...(enLecture('purchases') ? [] : [{ id: 'vi-defaire', label: 'Défaire l\'ordre…', run: () => defaire(id, done) }])]);
  }
  // Pour un site de banque qui prend un tableau, ou pour la personne qui saisit : une ligne par bénéficiaire. Le RIB reste groupé, donc du texte.
  async function fichier(r) {
    const nom = await bridge.saveText(`ordre-de-virement-${r.reference || r.le}.csv`, C.toCsv(r.lignes.map(l => ({ ...l, date: r.le, reference: r.reference })),
      [{ key: 'name', label: 'Bénéficiaire' }, { key: 'rib', label: 'RIB' }, { key: 'banque', label: 'Banque' }, { key: 'net', label: 'Montant', type: 'money' }, { key: 'motif', label: 'Motif' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'reference', label: 'Référence' }]));
    if (nom) toast('Exporté : ' + nom.split(/[\\/]/).pop());
  }

  // Défaire : ses règlements s'en vont, les pièces redeviennent dues. Pas s'il est sur le relevé (la banque l'a fait), ni dans un mois clôturé.
  async function defaire(id, done) {
    if (retenu()) { toast(retenu(), true); return; }
    let r = trouver(id);
    if (!r) return;
    const pointe = r.reglements.find(x => x.pointe);
    if (pointe) { toast(`Le règlement de ${pointe.piece} est déjà pointé sur ton relevé : la banque a fait ce virement. Dépointe-le d'abord, dans Trésorerie, Rapprochement.`, true); return; }
    if (closedBlock(r.reglements.map(x => x.date), 'Cet ordre de virement')) return;
    await periodeValideeLue();
    const valide = dateDansLaPeriodeValidee(r.reglements.map(x => x.date));
    if (valide && !await confirmDialog(`Défaire l'ordre de virement du ${C.fmtDate(r.le)} ? ${phraseAnnulationValidee(valide, { sujet: 'Il', fem: false })}`, 'Défaire l\'ordre')) return;
    r = trouver(id);
    if (!r) return;
    const photo = r.reglements.map(x => { const p = purchaseById(x.purchaseId); return [x.purchaseId, (p.payments || []).findIndex(y => y.id === x.id), p.payments.find(y => y.id === x.id)]; });
    const partis = new Set(r.reglements.map(x => x.id));
    new Set(r.reglements.map(x => x.purchaseId)).forEach(k => { const p = purchaseById(k); p.payments = p.payments.filter(y => !partis.has(y.id)); });
    save(true); if (done) done();
    const dit = `Ordre du ${C.fmtDate(r.le)} défait : ${r.reglements.length > 1 ? `${r.reglements.length} pièces sont de nouveau à payer` : `${r.reglements[0].piece} est de nouveau à payer`}`;
    if (valide) direAuComptableApres(dit, { fait: 'de défaire', fem: false, annule: true, quoi: `un ordre de virement daté du ${C.fmtDate(valide)} (${r.lignes.map(l => `${l.name}, ${l.motif}`).join(' ; ')} ; ${argent(r.montant)})` });
    else toastUndo(dit, () => {
      photo.forEach(([k, i, y]) => { const p = purchaseById(k); if (p && !(p.payments || []).some(z => z.id === y.id)) { p.payments = (p.payments || []).slice(); p.payments.splice(Math.max(0, i), 0, y); } });
      save(true); if (done) done();
    });
  }
  return { ouvrir, ordre, defaire };
};
