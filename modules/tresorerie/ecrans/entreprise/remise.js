// La remise de chèques et de traites à la banque (1.390.410 ; docs/tresorerie.md). La fenêtre où l'on coche ce qu'on dépose ensemble, et le bordereau
// à imprimer pour le guichet. Chargée au premier geste (la Trésorerie, le menu d'un paiement sur sa facture). Ce qui est en main, ce qui est remis et
// la feuille se calculent au moteur (`C.chequesARemettre`, `C.remisesDeBanque`, `C.bordereauDeRemiseHtml`) ; ici, on choisit et on enregistre.
// Le règlement ne bouge pas : sa date et son montant restent, la remise se range à côté (`remiseBanque: { id, le }`). Seul son compte la suit.
window.SkanRemise = function (o) {
  'use strict';
  const { C, company, h, $, $$, modal, refus, toast, toastUndo, lbl, pl, formValues, dateFieldHtml, methodLabel, enLecture, refusLecture, peutComptes, accountForm,
    modeleCompte, save, avertValideHtml, majAvertValide, dateDansLaPeriodeValidee, direAuComptableApres, apercuDocument } = o;
  const D = () => o.donnees();
  const argent = v => C.money(v, company().currency);
  const compteDe = id => (D().accounts || []).find(a => a.id === id) || null;
  const nomDe = c => `${methodLabel(c.type)}${c.numero ? ` n° ${c.numero}` : ''}`;
  const reglement = id => {
    for (const d of [...(D().documents || []), ...(D().ventesAvant || [])]) { const p = (d.payments || []).find(x => x.id === id); if (p) return { d, p }; }
    return null;
  };

  // Écrire sur des règlements, et rendre de quoi le défaire : ce qui a changé revient tel quel, sur les règlements qui existent encore. Le rejet d'un
  // chèque revenu impayé est sur le même compte que lui : il le suit.
  const CHAMPS = ['remiseBanque', 'cheque', 'effet', 'accountId'];
  function ecrire(ids, geste) {
    const photo = [];
    ids.map(reglement).filter(Boolean).forEach(({ d, p }) => {
      const rejet = C.rejetDuPaiement(d, p);
      [p, rejet].filter(Boolean).forEach(x => photo.push([x.id, CHAMPS.map(k => [k, x[k] === undefined ? undefined : JSON.parse(JSON.stringify(x[k]))])]));
      geste(p);
      if (rejet && (rejet.accountId || '') !== (p.accountId || '')) rejet.accountId = p.accountId;
    });
    save(true);
    return done => () => {
      photo.forEach(([id, champs]) => { const r = reglement(id); if (r) champs.forEach(([k, v]) => { if (v === undefined) delete r.p[k]; else r.p[k] = v; }); });
      save(true); if (done) done();
    };
  }
  const enMain = p => { delete p.remiseBanque; if (p.effet) { const { remisLe: _le, ...reste } = p.effet; p.effet = reste; } };

  // `ids` : les règlements déjà cochés. `idRemise` : une remise déjà faite, qu'on corrige ; ses chèques sont cochés, ceux en main se proposent dessous.
  function ouvrir(ids, done, idRemise) {
    if (enLecture('documents')) { toast(refusLecture('documents'), true); return; }
    const t = C.today(), r = idRemise ? C.remisesDeBanque(D(), company()).find(x => x.id === idRemise) : null;
    const main = C.chequesARemettre(D(), company(), t), dedans = r ? r.cheques : [];
    const tous = [...dedans, ...main.cheques, ...main.anciens];
    if (!tous.length) { toast('Aucun chèque ni aucune traite en main : tout est déjà à la banque.'); return; }
    const estCoche = c => dedans.includes(c) || c.ids.some(id => ids.includes(id));
    // Les plus anciens (plus de soixante jours) attendent derrière un bouton : ils sont sûrement déjà à la banque. Demandés, ils sont là.
    const caches = main.anciens.some(estCoche) ? [] : main.anciens;
    const banques = (D().accounts || []).filter(a => a.kind !== 'caisse');
    const voulu = r ? r.compte : (tous.find(estCoche) || {}).compte;
    const compte0 = banques.find(a => a.id === voulu) || banques.find(a => a.isDefault) || banques[0];
    // La banque du chèque : celle qu'on a écrite, sinon celle du dernier chèque de ce client, dite et corrigible.
    const banqueDe = tous.map(c => ({ banque: c.banque || (c.type === 'cheque' ? C.banqueDuDernierCheque(D(), c.clientId) : ''), tireur: c.tireur }));
    const connues = [...new Set([...banques.map(a => a.bank), ...tous.map(c => c.banque), ...banqueDe.map(b => b.banque)].map(x => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const motBanque = c => (c.type === 'traite' ? 'Banque de la traite' : 'Banque du chèque');
    const ditBanque = (c, i) => (banqueDe[i].banque || banqueDe[i].tireur
      ? `${[banqueDe[i].banque && `Banque : ${banqueDe[i].banque}`, banqueDe[i].tireur && `tireur : ${banqueDe[i].tireur}`].filter(Boolean).join(' · ')}`
      : `Ajouter ${c.type === 'traite' ? 'la banque de la traite' : 'la banque du chèque'}`);
    const ligne = (c, i) => `<div class="rm-effet" data-rm="${i}"${caches.includes(c) ? ' hidden' : ''}>
        <label class="check"><input type="checkbox" value="${h(c.id)}" ${estCoche(c) ? 'checked' : ''}><span><b>${h(nomDe(c))}</b> · ${h(c.tiers || 'client sans nom')}
          <small>${[h(c.pieces.join(', ')), c.recuLe ? `reçu le ${C.fmtDate(c.recuLe)}` : '', c.echeance ? `échéance ${C.fmtDate(c.echeance)}` : ''].filter(Boolean).join(' · ')}${c.rejete ? ' · <span class="warn-text">revenu impayé</span>' : ''}</small></span></label>
        <b class="m nw">${C.money(c.montantPiece, c.devise)}</b>
        <button type="button" class="btn-lien rm-b" data-rm-banque="${i}" aria-expanded="false">${h(ditBanque(c, i))}</button>
        <div class="rm-banque" id="rm-banque-${i}" hidden>
          <label class="field">${lbl(motBanque(c), 'tre.banqueCheque')}<input type="text" list="rm-banques" maxlength="60" data-rm-b="${i}" value="${h(banqueDe[i].banque)}"></label>
          <label class="field">${lbl('Tireur, si ce n\'est pas le client', 'tre.tireur')}<input type="text" maxlength="80" data-rm-t="${i}" value="${h(banqueDe[i].tireur)}" placeholder="${h(c.tiers)}"></label></div></div>`;
    modal(`<h2>${r ? `Modifier la remise du ${C.fmtDate(r.le)}` : 'Remettre à la banque'}</h2>
      <p class="small">Coche les chèques et les traites que tu déposes ensemble : SkanFact prépare leur bordereau. L'argent reste compté au jour de chaque paiement ; un effet, à son échéance.</p>
      ${tous.length > 1 ? `<div class="rm-haut"><label class="check"><input type="checkbox" id="rm-tout"> Tout cocher</label>${tous.length > 12 ? '<input type="search" id="rm-q" placeholder="Client, numéro, facture…" aria-label="Chercher un chèque">' : ''}</div>` : ''}
      <div class="rm-liste" id="rm-liste">${tous.map(ligne).join('')}</div>
      <datalist id="rm-banques">${connues.map(b => `<option value="${h(b)}"></option>`).join('')}</datalist>
      ${caches.length ? `<p class="small muted" id="rm-anciens-l">${pl(caches.length, 'chèque')} de plus de deux mois ${caches.length > 1 ? 'ne sont pas notés' : 'n\'est pas noté'} à la banque. <button type="button" class="btn-lien" id="rm-anciens">${caches.length > 1 ? 'Les voir' : 'Le voir'}</button></p>` : ''}
      <p class="small rm-pied"><b id="rm-tot" aria-live="polite"></b>${r ? '' : '<button type="button" class="btn-lien" id="rm-deja">Déjà déposés : ne plus me les proposer</button>'}</p>
      <form id="rm" class="grid-2">
        ${dateFieldHtml(lbl('Remis le', 'tre.remise'), 'date', (r && r.le) || t, { obligatoire: true })}
        ${banques.length ? `<label class="field">${lbl('Sur le compte', 'tre.compteRemise')}<select name="accountId">${banques.map(a => `<option value="${h(a.id)}" ${compte0 && a.id === compte0.id ? 'selected' : ''}>${h(a.name || 'Compte')}</option>`).join('')}</select></label>`
          : `<div class="field"><span class="small">Aucun compte bancaire : un chèque se remet à une banque.</span>${peutComptes() ? ' <button type="button" class="btn btn-sm" id="rm-compte">Créer le compte bancaire…</button>' : ''}</div>`}
      </form>
      ${avertValideHtml('rm-valide')}
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer la remise</button></div>`,
      (root, close) => {
        const cases = $$('#rm-liste input[type=checkbox]', root), rangees = $$('#rm-liste [data-rm]', root);
        const coches = () => tous.filter((_, i) => cases[i].checked);
        const visibles = () => rangees.map((x, i) => (x.hidden ? -1 : i)).filter(i => i >= 0);
        // Ceux dont le compte change : ils sont comptés ailleurs aujourd'hui.
        const deplaces = v => (v.accountId ? coches().filter(c => c.ids.some(id => { const x = reglement(id); return x && C.compteTombe(D(), x.p) !== v.accountId; })) : []);
        const dire = () => {
          const c = coches(), v = formValues($('#rm', root)), vis = visibles();
          $('#rm-tot', root).textContent = c.length ? `${C.direLesCheques(c)} · ${argent(C.round3(c.reduce((a, x) => a + x.montant, 0)))}` : 'Rien de coché.';
          if ($('#rm-tout', root)) { $('#rm-tout', root).checked = vis.length > 0 && vis.every(i => cases[i].checked); $('#rm-tout', root).indeterminate = vis.some(i => cases[i].checked) && !vis.every(i => cases[i].checked); }
          majAvertValide($('#rm-valide', root), dateDansLaPeriodeValidee(deplaces(v).map(x => x.date), dire), '', { sujet: 'Un de ces paiements', fem: false, neuve: false, geste: 'En changeant son compte' });
        };
        $('#rm-liste', root).addEventListener('change', e => { if (e.target.type === 'checkbox') dire(); });
        $('#rm', root).addEventListener('change', dire);
        if ($('#rm-tout', root)) $('#rm-tout', root).onchange = e => { visibles().forEach(i => { cases[i].checked = e.target.checked; }); $('#rm-liste', root).dispatchEvent(new Event('change')); dire(); };
        if ($('#rm-q', root)) $('#rm-q', root).oninput = e => {
          const q = e.target.value.trim(), vus = !$('#rm-anciens', root);
          tous.forEach((c, i) => { rangees[i].hidden = q ? !C.correspondRecherche([c.tiers, c.numero, c.pieces.join(' '), c.tireur, c.banque, C.money(c.montantPiece, '')].join(' '), q) : !vus && caches.includes(c); });
          dire();
        };
        if ($('#rm-anciens', root)) $('#rm-anciens', root).onclick = () => { caches.forEach(c => { rangees[tous.indexOf(c)].hidden = false; }); $('#rm-anciens-l', root).remove(); dire(); cases[tous.indexOf(caches[0])].focus(); };
        $$('[data-rm-banque]', root).forEach(b => b.onclick = () => {
          const z = $(`#rm-banque-${b.dataset.rmBanque}`, root);
          z.hidden = !z.hidden; b.setAttribute('aria-expanded', String(!z.hidden));
          if (!z.hidden) { const c = $('input', z); c.focus(); c.select(); }
        });
        const noter = (sel, quoi) => $$(sel, root).forEach(x => x.oninput = () => {
          const i = Number(x.dataset.rmB || x.dataset.rmT); banqueDe[i][quoi] = x.value.trim(); $(`[data-rm-banque="${i}"]`, root).textContent = ditBanque(tous[i], i);
        });
        noter('[data-rm-b]', 'banque'); noter('[data-rm-t]', 'tireur');
        if ($('#rm-compte', root)) $('#rm-compte', root).onclick = () => { const c = coches().flatMap(x => x.ids); close(); accountForm(null, () => ouvrir(c, done, idRemise), modeleCompte()); };
        dire();

        // « Il y est déjà » : sans jour ni bordereau. Un effet, lui, garde son jour : c'est lui qui dit où il en est.
        if ($('#rm-deja', root)) $('#rm-deja', root).onclick = () => {
          const c = coches();
          if (!c.length) return refus($('#rm-liste', root), 'Coche d\'abord les chèques que ta banque a déjà.');
          const effet = c.find(x => x.echeance);
          if (effet) return refus(rangees[tous.indexOf(effet)], `${nomDe(effet)} a une échéance : note le jour où tu l'as déposé${effet.type === 'traite' ? 'e' : ''}, ou décoche-${effet.type === 'traite' ? 'la' : 'le'}.`);
          const defaire = ecrire(c.flatMap(x => x.ids), p => { p.remiseBanque = { deja: true }; });
          close(); if (done) done();
          toastUndo(c.length > 1 ? `${C.direLesCheques(c)} ne te seront plus proposés` : `${nomDe(c[0])} ne te sera plus proposé`, defaire(done));
        };

        $('#ok', root).onclick = () => {
          const v = formValues($('#rm', root)), c = coches(), jour = $('[name=date]', root);
          if (enLecture('documents')) return refus(jour, refusLecture('documents'));
          if (!c.length) return refus($('#rm-liste', root), r ? 'Coche au moins un chèque ou une traite. Pour tout reprendre, ferme et choisis « Défaire la remise ».' : 'Coche au moins un chèque ou une traite à remettre.');
          if (!banques.length) return refus($('#rm-compte', root) || jour, 'Crée d\'abord le compte bancaire où tu les déposes.');
          if (!v.date) return refus(jour, 'Écris le jour où tu les déposes à la banque.');
          if (v.date > C.addDays(t, 31)) return refus(jour, 'Ce jour est dans plus d\'un mois : vérifie la date de la remise.');
          const avant = c.find(x => x.recuLe && v.date < x.recuLe);
          if (avant) return refus(jour, `${nomDe(avant)} a été reçu${avant.type === 'traite' ? 'e' : ''} le ${C.fmtDate(avant.recuLe)} : ${avant.type === 'traite' ? 'elle' : 'il'} ne se remet pas avant.`);
          // Un mois clôturé ne bouge plus : son chèque reste sur le compte où il est compté.
          const bouge = deplaces(v), clos = bouge.find(x => C.isClosedDate(D(), x.date));
          if (clos) return refus($('[name=accountId]', root), `${nomDe(clos)} est déjà compté${clos.type === 'traite' ? 'e' : ''} sur « ${(compteDe(clos.compte) || {}).name || 'un autre compte'} » en ${C.closedPeriodLabel(D(), clos.date)}, un mois clôturé : garde ce compte, ou décoche-${clos.type === 'traite' ? 'la' : 'le'}.`);
          // Pointé sur un relevé, il y est : le changer de compte ferait mentir les deux rapprochements.
          const pointe = bouge.find(x => x.pointe);
          if (pointe) return refus($('[name=accountId]', root), `${nomDe(pointe)} est déjà pointé${pointe.type === 'traite' ? 'e' : ''} sur le relevé de « ${(compteDe(pointe.compte) || {}).name || 'son compte'} » : garde ce compte, ou décoche-${pointe.type === 'traite' ? 'la' : 'le'}.`);
          const valide = dateDansLaPeriodeValidee(bouge.map(x => x.date));
          const id = r && !r.ancienne ? r.id : C.uid(), sortis = dedans.filter(x => !c.includes(x)).flatMap(x => x.ids);
          const infos = new Map(c.flatMap(x => x.ids.map(k => [k, banqueDe[tous.indexOf(x)]])));
          ecrire([...infos.keys(), ...sortis], p => {
            const b = infos.get(p.id);
            if (!b) return enMain(p);
            p.remiseBanque = { id, le: v.date };
            if (p.effet) p.effet = { ...p.effet, remisLe: v.date };
            if (C.compteTombe(D(), p) !== v.accountId) p.accountId = v.accountId;
            if (b.banque || b.tireur) p.cheque = { ...(b.banque ? { banque: b.banque } : {}), ...(b.tireur ? { tireur: b.tireur } : {}) }; else delete p.cheque;
          });
          close(); if (done) done();
          const dit = `${C.direLesCheques(c)} ${c.length > 1 ? 'remis' : c[0].type === 'traite' ? 'remise' : 'remis'} à la banque le ${C.fmtDate(v.date)} : ${argent(C.round3(c.reduce((a, x) => a + x.montant, 0)))} sur ${(compteDe(v.accountId) || {}).name || 'ton compte'}`;
          bordereau(id, done);
          if (valide) direAuComptableApres(dit, { fait: 'de changer le compte de', fem: false, plur: bouge.length > 1, quoi: `${pl(bouge.length, 'paiement')} (${bouge.map(x => `${nomDe(x)}, ${argent(x.montant)}`).join(' ; ')})` });
          else toast(dit);
        };
      });
  }

  // Le bordereau à imprimer, tel qu'il sortira. Il se rouvre autant qu'on veut : il se refait de ce qui est noté.
  function bordereau(id, done) {
    const r = C.remisesDeBanque(D(), company()).find(x => x.id === id);
    if (!r) return;
    const compte = compteDe(r.compte), ailleurs = r.cheques.filter(c => c.compte !== r.compte);
    const feuilles = C.feuillesDeRemise(r).length;
    apercuDocument({ titre: `Remise à la banque du ${C.fmtDate(r.le)}`, html: C.bordereauDeRemiseHtml(company(), r, compte), fichier: `Bordereau_de_remise_${r.le}`, imprimer: true,
      cote: `<div class="pa-doc-i"><b>${h(C.direLesCheques(r.cheques))} · ${argent(r.total)}</b><span>${compte ? `sur ${h(compte.name)}${compte.rib ? '' : ' : son RIB n\'est pas sur sa fiche, la feuille ne le porte pas'}` : 'sans compte bancaire'}</span></div>
        ${feuilles > 1 ? `<div class="pa-doc-i"><b>${feuilles} feuilles</b><span>une par nature et par devise : la banque les prend à part</span></div>` : ''}
        ${r.impayes ? `<div class="pa-doc-i"><b>${r.impayes > 1 ? `${r.impayes} sont revenus impayés` : 'Un est revenu impayé'}</b><span>${r.impayes > 1 ? 'ils restent' : 'il reste'} sur ce bordereau, qui dit ce que tu as déposé ce jour-là</span></div>` : ''}
        ${ailleurs.length ? `<div class="pa-doc-i"><b>${h(nomDe(ailleurs[0]))} est sur un autre compte</b><span>il est compté sur « ${h((compteDe(ailleurs[0].compte) || {}).name || '')} » : corrige-le avec « Modifier la remise… »</span></div>` : ''}
        <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>certaines banques demandent leur propre bordereau : celui-ci garde ta liste, avec le total en lettres</span></div>`,
      gestes: enLecture('documents') ? [] : [{ id: 'rm-modifier', label: 'Modifier la remise…', run: () => ouvrir([], done, id) }] });
  }

  function defaire(id, done) {
    const r = C.remisesDeBanque(D(), company()).find(x => x.id === id);
    if (!r) return;
    if (enLecture('documents')) { toast(refusLecture('documents'), true); return; }
    const rendre = ecrire(r.cheques.flatMap(c => c.ids), enMain);
    if (done) done();
    toastUndo(`Remise du ${C.fmtDate(r.le)} défaite : ${C.direLesCheques(r.cheques)} ${r.cheques.length > 1 ? 'sont' : 'est'} de nouveau en main`, rendre(done));
  }
  // Depuis un règlement (sa facture, le portefeuille) : la remise qui le porte.
  const remiseDe = idReglement => C.remisesDeBanque(D(), company()).find(r => r.cheques.some(c => c.ids.includes(idReglement)));
  const corriger = (idReglement, done) => { const r = remiseDe(idReglement); if (r) ouvrir([], done, r.id); };
  const bordereauDe = (idReglement, done) => { const r = remiseDe(idReglement); if (r) bordereau(r.id, done); };
  // Un seul papier qui n'était pas parti : il sort de sa remise, les autres y restent.
  function reprendre(idReglement, done) {
    const c = (remiseDe(idReglement) || { cheques: [] }).cheques.find(x => x.ids.includes(idReglement));
    if (!c) return;
    if (enLecture('documents')) { toast(refusLecture('documents'), true); return; }
    const rendre = ecrire(c.ids, enMain);
    if (done) done();
    toastUndo(`${nomDe(c)} est de nouveau en main`, rendre(done));
  }
  return { ouvrir, corriger, bordereau, bordereauDe, defaire, reprendre };
};
