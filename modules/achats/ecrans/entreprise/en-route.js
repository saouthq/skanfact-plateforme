// La marchandise en route (1.390.508, manque n° 4 des vidéos ; docs/achats.md). La facture de l'usine arrive des semaines avant le conteneur : dite « pas encore arrivée », ses articles
// n'entrent en stock que le jour où on le dit. Ici, les fenêtres qui le disent : tout est là, compter d'abord, le reste ne viendra pas ; et, sur une facture déjà enregistrée, qu'elle est
// en route, ou que son jour change. Une arrivée est une réception ordinaire qui nomme son achat : sa page la compte, la scanne, l'étiquette et l'annule. Chargé au premier geste.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanEnRoute = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  function ecrans(o) {
    const { h, $, $$, pl, lbl, modal, save, toast, toastUndo, refus, dateFieldHtml, formValues, closedBlock, confirmDialog, navigate, supplierName, quoiArrive, soldesDeLAchat, soldeClos, receptions } = o, D = () => o.donnees();
    const achat = id => (D().purchases || []).find(p => p.id === id), etat = id => C.arriveeDeLAchat(D(), achat(id));
    const nom = p => `${h(C.nomAchat(p))}${p.supplierId ? ` ${h(C.deNom(supplierName(p.supplierId)))}` : ''}`;
    // Un comptage commencé se reprend : une seconde réception ferait entrer la marchandise deux fois.
    const comptage = id => receptions().find(r => r.achat === id && r.status === 'brouillon');
    const champJour = root => $('.d-txt', root);
    // Le jour de l'arrivée, et le dépôt : null quand ils ne vont pas (la fenêtre le dit sur le champ).
    function lire(root) {
      const v = formValues($('form', root)), champ = champJour(root);
      if (!v.le) { refus(champ, 'Écris le jour où elle est arrivée.'); return null; }
      if (v.le > C.today()) { refus(champ, 'Ce jour n\'est pas encore venu : tant qu\'elle n\'est pas là, elle reste en route.'); return null; }
      return closedBlock(v.le, 'Cette arrivée', { changerDate: () => { champ.focus(); champ.select(); } }) ? null : v;
    }
    const ranger = (r, jour) => { r.number = C.numeroSuivant(D(), receptions(), 'BR', jour); receptions().push(r); return r; };
    function retirer(faites) {
      const la = new Set(faites.map(r => r.id));
      faites.forEach(r => o.forget('receptions', r.id, r.number));
      D().receptions = receptions().filter(r => !la.has(r.id));
    }

    // (1.390.509) Plusieurs commandes attendent les mêmes articles, ou les ont déjà reçus : laquelle cette facture facture-t-elle ? La plus ressemblante d'abord ; aucune n'est choisie d'avance.
    function commandes(liste, choisir) {
      const vues = liste.slice(0, 8), n = x => pl(x.rangs.size, 'ligne') + ' de cette facture';
      modal(`<h2>C'est la facture de quelle commande ?</h2>
        <div class="di-l" role="radiogroup" aria-label="Les commandes de ce fournisseur">${vues.map((x, i) => `<label class="di-x"><input type="radio" name="cmd" value="${i}"><span><b>${h(x.number || 'Sans numéro')}</b><small>${x.receptions ? `déjà reçue par ${h(C.liste(x.receptions.map(r => r.number)))}` : `du ${C.fmtDate(x.date)}, pas encore reçue`} · ${n(x)}</small></span></label>`).join('')}</div>
        ${liste.length > vues.length ? `<p class="small muted">Et ${pl(liste.length - vues.length, 'autre')}, qui ${liste.length - vues.length > 1 ? 'ressemblent' : 'ressemble'} moins à cette facture.</p>` : ''}
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="cmd-ok">C'est sa facture</button></div>`, (root, close) => {
        $('#cmd-ok', root).onclick = () => {
          const c = $('[name=cmd]:checked', root);
          if (!c) return refus($('[name=cmd]', root), 'Choisis la commande que cette facture facture.');
          close(); choisir(vues[Number(c.value)]);
        };
      });
    }

    // « Elle est arrivée… » : `ids`, une facture, ou toutes celles d'un conteneur.
    function arrivee(ids, apres) {
      const E = ids.map(etat).filter(e => e && e.reste > 0), un = E.length === 1 ? E[0] : null;
      if (!E.length) return toast('Tout est déjà arrivé.');
      if (un && comptage(un.achat.id)) return navigate('#/reception/' + comptage(un.achat.id).id);
      const depots = C.depotsDe(D()), dedans = E[0].achat.depotId || C.DEPOT_PRINCIPAL;
      modal(`<h2>${!un ? 'Ces factures sont arrivées' : un.recu ? 'Le reste est arrivé' : 'La marchandise est arrivée'}</h2>
        ${un ? `<p class="small">${nom(un.achat)} : <b>${quoiArrive(un.lignes)}</b>.</p>`
          : `<div class="di-l" role="group" aria-label="Les factures arrivées">${E.map((e, i) => { const c = !!comptage(e.achat.id); return `<label class="di-x"><input type="checkbox" data-ar="${i}"${c ? ' disabled' : ' checked'}><span><b>${nom(e.achat)}</b><small>${quoiArrive(e.lignes)}${c ? ' · tu as commencé à la compter : finis sur sa page' : ''}</small></span></label>`; }).join('')}</div>`}
        <form class="grid-2" id="ar-f">${dateFieldHtml(lbl('Arrivée le', 'route.le'), 'le', C.today(), { obligatoire: true })}
          ${depots.length > 1 ? `<label class="field">${lbl('Dépôt', 'dep.reception')}<select name="depotId">${depots.map(d => `<option value="${h(d.id)}"${d.id === dedans ? ' selected' : ''}>${h(d.nom)}</option>`).join('')}</select></label>` : ''}</form>
        <p class="small muted">${un ? '« Tout est là » : ses articles entrent en stock ce jour-là. S\'il en manque, compte d\'abord : la liste s\'ouvre, tu tapes ou tu scannes ce qui est arrivé.'
          : 'Leurs articles entrent en stock ce jour-là. S\'il manque quelque chose sur l\'une d\'elles, décoche-la, et compte-la depuis sa page.'}</p>
        <div class="modal-actions"><button class="btn" data-close>Annuler</button>${un ? '<button type="button" class="btn" id="ar-compter">Compter d\'abord…</button>' : ''}<button type="button" class="btn btn-primary" id="ar-ok">Tout est là</button></div>`, (root, close) => {
        $('#ar-ok', root).onclick = () => {
          const v = lire(root), choisies = un ? [un] : E.filter((e, i) => $(`[data-ar="${i}"]`, root).checked);
          if (!v) return;
          if (!choisies.length) return toast('Coche au moins une facture arrivée.', true);
          // Relu au moment du geste : un autre poste a pu noter la même arrivée pendant que la fenêtre était ouverte.
          const faites = choisies.map(e => achat(e.achat.id)).filter(p => p && !comptage(p.id)).map(p => C.arriveeANoter(D(), p, { date: v.le, depotId: v.depotId })).filter(Boolean).map(r => ranger(r, v.le));
          close();
          if (!faites.length) { apres(); return toast('Cette arrivée était déjà notée.'); }
          save(true); apres();
          toastUndo(`${faites.length > 1 ? `${faites.length} arrivées notées : leurs articles sont` : `Arrivée notée (${faites[0].number}) : ${quoiArrive(choisies[0].lignes)}`} en stock`,
            () => { retirer(faites); save(true); apres(); toast('Annulé : la marchandise est de nouveau en route.'); }, '', 12000);
        };
        if (un) $('#ar-compter', root).onclick = () => {
          const v = lire(root), r = v && (comptage(un.achat.id) || C.arriveeANoter(D(), achat(un.achat.id), { date: v.le, depotId: v.depotId, brouillon: true }));
          if (!v) return;
          close();
          if (!r) return apres();
          if (!receptions().includes(r)) { receptions().push(r); save(true); }
          navigate('#/reception/' + r.id);
        };
      });
    }

    // « Le reste ne viendra pas… » : ce qui manque cesse d'être attendu, ce qui est là porte tous les frais de l'arrivage.
    async function solder(id, apres) {
      const e = etat(id);
      if (!e || !e.reste) return;
      const rien = !e.arrivees.length, quoi = quoiArrive(e.lignes, 'reste', true);
      if (!await confirmDialog(`SkanFact n'attendra plus ${rien ? 'la marchandise' : 'ce qui manque'} ${C.deNom(C.nomAchat(e.achat))} (${quoi}), et rien ${rien ? '' : 'de plus '}n'entrera en stock. ${rien ? '' : 'Ce qui est déjà là porte tous les frais de l\'arrivage. '}Si le fournisseur te rembourse, saisis son avoir depuis cette facture.`,
        rien ? 'Elle ne viendra pas' : 'Le reste ne viendra pas', false, { titre: rien ? 'La marchandise ne viendra pas ?' : 'Le reste ne viendra pas ?' })) return;
      const p = achat(id);
      if (!p) return;
      p.soldeLe = C.today(); save(true); apres();
      toastUndo(`On n'attend plus rien ${C.deNom(C.nomAchat(p))}`, () => { const x = achat(id); if (x) { delete x.soldeLe; save(true); apres(); } });
    }

    // « On ne l'attend plus » était une erreur : ce qui manque est de nouveau en route.
    function reprendre(id, apres) {
      const p = achat(id);
      if (!p || soldeClos(p)) return;
      soldesDeLAchat(p).forEach(x => { delete x.soldeLe; });
      save(true); apres(); toast(`De nouveau en route : ${quoiArrive(etat(id).lignes)}`);
    }

    // Une facture enregistrée sans dire qu'elle était en route ; ou, si elle l'est déjà, son jour attendu.
    function annoncer(id, apres) {
      const p = achat(id), deja = C.attendSonArrivee(p);
      if (!p || (!deja && closedBlock(p.date, 'Cet achat', { autrement: 'son mois est clôturé avec cette marchandise en stock. Si elle n\'est pas là, sors-la par un mouvement de stock daté d\'aujourd\'hui, et rentre-la quand elle arrive.' }))) return;
      const lignes = (deja ? etat(id) : C.arriveeDeLAchat(D(), { ...p, enRoute: true })).lignes, parArticle = new Map();
      lignes.forEach(x => parArticle.set(x.itemId, { ...x, qty: C.round3(x.qty + ((parArticle.get(x.itemId) || {}).qty || 0)) }));
      // Vendue avant d'être là : son stock passera sous zéro. On le dit, on ne bloque pas.
      const vendus = deja ? [] : [...parArticle.values()].filter(x => C.stockOf(D(), x.itemId).qty < x.qty - 0.0005);
      modal(`<h2>${deja ? 'Quand arrive-t-elle ?' : 'Elle n\'est pas encore arrivée'}</h2>
        <p class="small">${nom(p)} : <b>${quoiArrive(lignes, deja ? 'reste' : 'qty')}</b>.${deja ? '' : ' Ses articles sortent de ton stock ; ils y entreront le jour où tu diras « Elle est arrivée ». Ce que tu dois au fournisseur ne change pas.'}</p>
        <form id="an-f">${dateFieldHtml(lbl('Attendue le (optionnel)', 'route.attendue'), 'le', p.attendueLe || '', { clearable: true, quick: true })}</form>
        ${vendus.length ? `<div class="warn-box small" id="an-vendus">Déjà sorti de ton stock, en tout ou en partie : ${vendus.slice(0, 5).map(x => h(x.label)).join(', ')}${vendus.length > 5 ? ` et ${pl(vendus.length - 5, 'autre')}` : ''}. ${vendus.length > 1 ? 'Leur stock passera' : 'Son stock passera'} sous zéro jusqu'à l'arrivée.</div>` : ''}
        <div class="modal-actions"><button class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="an-ok">${deja ? 'Enregistrer' : 'Elle est en route'}</button></div>`, (root, close) => {
        $('#an-ok', root).onclick = () => {
          const { le } = formValues($('#an-f', root)), x = achat(id);
          close();
          if (!x) return apres();
          const avant = [x.enRoute, x.attendueLe];
          x.enRoute = true; x.attendueLe = le || ''; save(true); apres();
          toastUndo(deja ? 'Le jour attendu est noté' : 'C\'est noté : elle est en route, et plus dans ton stock', () => {
            const y = achat(id);
            if (!y) return;
            if (avant[0]) y.attendueLe = avant[1] || ''; else { delete y.enRoute; delete y.attendueLe; }
            save(true); apres();
          });
        };
      });
    }
    return { arrivee, solder, reprendre, annoncer, commandes };
  }

  return { ecrans };
});
