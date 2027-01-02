// La facture d'un ticket déjà payé, à l'écran (1.390.392 ; docs/caisse.md, « La facture d'un ticket »). Une seule fenêtre, la même au
// comptoir, au bureau et au téléphone : au nom de qui, comment le timbre est payé, ce qu'il y a à encaisser, puis la facture, prête à
// imprimer. Le serveur décide de tout ce qui compte (le timbre, le total, ce qui manque au client) ; la fenêtre le montre avant le geste.
// Chargée au premier geste, avec sa feuille (plateforme/facture-ticket.css).
window.SkanFactureTicket = function (o) {
  'use strict';
  const { C, company, bridge, toast, plainError, modal, h, $, $$, refus, info, navigate, combo, bindCombo, clientItems, rafraichir } = o;
  const argent = v => C.money(Number(v) || 0, company().currency);
  const enClair = v => C.money(Number(v) || 0, null, 3);
  const MODES = [['especes', 'Espèces'], ['carte', 'Carte'], ['cheque', 'Chèque']];
  const texte = v => String(v == null ? '' : v).trim();
  // « déjà payée en espèces et par carte » : comment le ticket a été réglé, en une phrase.
  function commentPaye(doc) {
    const parts = C.paiementsDuTicket(doc), credit = parts.some(p => p.mode === 'compte');
    const noms = [...new Set(parts.map((p, i) => (!i && ((doc.caisse || {}).echange) ? 'avec l\'article repris' : p.mode === 'especes' ? 'en espèces' : p.mode === 'carte' ? 'par carte' : p.mode === 'cheque' ? 'par chèque' : p.mode === 'bon' ? 'avec un bon d\'achat' : '')))].filter(Boolean);
    return credit ? 'mise sur le compte du client' : `déjà payée ${C.liste ? C.liste(noms) : noms.join(' et ')}`.trim();
  }

  // ── La facture, faite : on la lit, on l'imprime ──
  const html = (facture, plus) => C.documentHtml(facture, null, company(), { stampText: C.estDemo(o.donnees()) ? 'EXEMPLE' : undefined, ...plus });
  const nomDuPdf = facture => `${[facture.number, String((facture.client || {}).name || '').replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_')].filter(Boolean).join('_')}.pdf`;
  function imprimer(facture) {
    const w = window.open('', '_blank');
    if (!w) { toast('Ton navigateur a bloqué la fenêtre d\'impression : autorise les fenêtres de ce site, ou enregistre la facture en PDF.', true); return; }
    w.document.write(html(facture));
    w.document.close();
    try { C.paginate(w.document); } catch (_) { /* une page de trop se coupe comme avant */ }
    w.focus(); w.print();
  }
  const enPdf = facture => Promise.resolve(bridge.exportPdf(html(facture), nomDuPdf(facture)))
    .then(p => { if (p) toast((facture.type === 'avoir' ? 'Avoir enregistré : ' : 'Facture enregistrée : ') + p); }).catch(e => toast(plainError(e), true));
  // La pièce telle qu'elle sortira, à la largeur de sa place (la page A4 fait 794 px).
  function apercu(facture, el) {
    el.innerHTML = `<iframe class="ft-apercu" title="Aperçu ${facture.type === 'avoir' ? 'de l\'avoir' : 'de la facture'} ${h(facture.number)}" sandbox></iframe>`;
    const cadre = $('iframe', el);
    cadre.srcdoc = html(facture, { preview: true, zoom: Math.min(1, Math.max(0.3, Math.floor((cadre.clientWidth - 2) / 794 * 100) / 100)) });
  }
  // `suite` : ce que la caisse a encore à dire (« Mets 1,000 DT dans le tiroir »). La même fenêtre montre l'avoir d'un ticket facturé :
  // il cite la facture, et le client repart avec.
  function montrer(facture, suite) {
    const avoir = facture.type === 'avoir';
    modal(`<h2>${avoir ? 'Avoir' : 'Facture'} ${h(facture.number)}</h2>${suite ? `<p class="small" id="ft-suite">${h(suite)}</p>` : ''}
      <div id="ft-cadre"></div>
      ${C.imagesDeSignature(company()).length === 2 ? '' : `<p class="small muted">Signe-${avoir ? 'le' : 'la'} et mets ton cachet avant de ${avoir ? 'le' : 'la'} donner.</p>`}
      <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn" id="ft-pdf">Enregistrer en PDF</button><button class="btn btn-primary" id="ft-imprimer">Imprimer ${avoir ? 'l\'avoir' : 'la facture'}</button></div>`,
    (root, close) => {
      apercu(facture, $('#ft-cadre', root));
      $('[data-close]', root).onclick = close;
      $('#ft-pdf', root).onclick = () => enPdf(facture);
      $('#ft-imprimer', root).onclick = () => imprimer(facture);
      $('#ft-imprimer', root).focus();
    }, null, { garde: false, classe: 'ft-lecture' });
  }

  // Ce qui empêche la facture, avec le geste qui débloque : dit dès l'ouverture, rien n'est fait.
  function empechee(titre, phrase, geste) {
    modal(`<h2>${h(titre)}</h2><div class="banner" role="alert" id="ft-empeche"><span>${h(phrase)}</span></div>
      <div class="modal-actions"><button class="btn" data-close>Fermer</button>${geste ? `<button class="btn btn-primary" id="ft-geste">${h(geste[0])}</button>` : ''}</div>`,
    (root, close) => {
      $('[data-close]', root).onclick = close;
      if (geste) { $('#ft-geste', root).onclick = () => { close(); geste[1](); }; $('#ft-geste', root).focus(); }
    }, null, { garde: false });
  }
  const majuscule = t => { const x = texte(t); return x && x.charAt(0).toUpperCase() + x.slice(1) + (/[.!?]$/.test(x) ? '' : '.'); };

  // ── La faire ──
  // `opts` : la caisse passe ce qu'elle a déjà (les cases du responsable, les clients qu'un caissier peut choisir, l'ouverture de la
  // caisse et du tiroir, `apres`).
  async function ouvrir(doc, opts) {
    const q = opts || {}, titre = `Facture du ticket ${doc.number}`;
    if (doc.caisseHorsLigne) return empechee(titre, 'Ce ticket attend encore le réseau : sa facture se fera une fois qu\'il sera enregistré.', ['Réessayer', () => { void ouvrir(q.relire ? q.relire(doc) : doc, q); }]);
    let p;
    try { p = await bridge.preparerFacture(doc.id); } catch (e) {
      return empechee(titre, e && e.horsLigne ? 'Sans réseau, la facture ne peut pas prendre son numéro. Le ticket suffit en attendant : fais-la dès le retour du réseau.' : majuscule(plainError(e)), ['Réessayer', () => { void ouvrir(doc, q); }]);
    }
    if (p.facture) {
      if (q.apres) q.apres(p.facture);
      return empechee(titre, `Ce ticket a déjà sa facture : ${p.facture.number}, au nom ${C.deNom((p.facture.client || {}).name || '')}, faite le ${C.fmtDate(p.facture.date)}. Un ticket n'en a qu'une.`, ['Voir la facture', () => montrer(p.facture)]);
    }
    if (p.refus) return empechee(titre, majuscule(p.refus.motif), p.refus.cle === 'caisse.facture_fermee' && q.ouvrirLaCaisse ? ['Ouvrir la caisse', q.ouvrirLaCaisse] : p.refus.cle === 'caisse.facture_tout_rendu' && q.voirLeTicket ? ['Voir le ticket', q.voirLeTicket] : null);
    if (p.code && !q.dessinerResponsable) return empechee(titre, 'Ce ticket est d\'un autre jour : sa facture se fait depuis la page Caisse, avec le code d\'un responsable présent.', ['Aller à la caisse', () => navigate('#/caisse')]);
    fenetre(doc, titre, p, q);
  }

  function fenetre(doc, titre, prep, q) {
    let p = prep, sorte = p.client && p.client.personne ? 'particulier' : 'entreprise', neuve = false, pris = '';
    const items = () => (q.clients ? q.clients() : clientItems());
    const comptes = caisse => ((o.donnees().accounts || []).filter(a => (a.kind === 'caisse') === caisse && !a.archived));
    modal(`<h2>${h(titre)}</h2>
      <p class="small">Vente du ${h(C.fmtDate(p.ticket.date))}, ${h(argent(p.ticket.net))}, ${h(commentPaye(doc))}.</p>
      ${p.surLeCompte ? `<p class="small" id="ft-compte">Ce ticket est sur le compte ${C.deDevant((p.client || {}).nom)}<b>${h((p.client || {}).nom || '')}</b> : sa facture est à son nom, et ce qu'il doit reste dû.</p>` : `<div class="ft-choix" role="radiogroup" aria-label="Au nom de qui ?">
        ${[['entreprise', 'Une entreprise', 'Son matricule fiscal est demandé'], ['particulier', 'Un particulier', 'Son nom et son adresse suffisent']].map(([v, l, aide]) => `<label class="ft-carte"><input type="radio" name="ft-sorte" value="${v}"><span><b>${l}</b><small>${aide}</small></span></label>`).join('')}</div>`}
      <div id="ft-client"></div>
      <div id="ft-timbre"></div>
      <div id="rd-responsable" class="grid-2 mt" ${p.code ? '' : 'hidden'}></div>
      <table class="ft-compte-rendu" id="ft-recap"></table>
      <p class="small muted">La vente ne compte qu'une fois : la facture reprend le ticket. Relis le nom : une fois faite, elle ne change plus. ${info('cs.factureTicket')}</p>
      <div class="modal-actions"><p class="small warn-text" role="alert" id="ft-refus"></p><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ft-ok">Faire la facture</button></div>`,
    (root, close) => {
      const id = C.uid();
      const dire = t => { $('#ft-refus', root).textContent = t || ''; };
      const champ = (nom, libelle, valeur, plus = '') => `<label class="field${plus.includes('obligatoire') ? ' obligatoire' : ''}${plus.includes('large') ? ' span-2' : ''}">${libelle}${nom === 'adresse' ? `<textarea name="${nom}" rows="2" maxlength="500" autocomplete="off">${h(valeur)}</textarea>` : `<input type="text" name="${nom}" maxlength="${nom === 'nom' ? 200 : 60}" value="${h(valeur)}" autocomplete="off"${nom === 'cin' ? ' inputmode="numeric"' : ''}>`}</label>`;
      const val = nom => { const x = $(`#ft-client [name=${nom}]`, root); return x ? x.value.trim() : ''; };
      // Le client : une fiche choisie se lit, et seul ce qui lui manque se tape ; une entreprise neuve, ou un particulier, se tape.
      const dessinerClient = () => {
        const c = p.client, garde = { nom: val('nom'), matricule: val('matricule'), adresse: val('adresse') };
        const fiche = c && (p.surLeCompte || (sorte === 'entreprise' ? !neuve && !c.personne : c.personne || pris === c.cle));
        const manque = c ? c.manque.filter(m => m !== 'matricule' || sorte === 'entreprise') : [];
        $('#ft-client', root).innerHTML = `${sorte === 'entreprise' && !p.surLeCompte ? `<label class="field ft-qui">Son client${combo({ name: 'client', items: items(), value: fiche ? c.cle : '', placeholder: neuve ? 'Une entreprise neuve' : 'Cherche dans tes clients…', search: 'Un nom, un matricule…', add: '+ Une entreprise qui n\'y est pas' })}</label>` : ''}
          ${fiche ? `<div class="ft-fiche"><b>${h(c.nom)}</b>${c.matricule ? `<span>${c.personne ? 'CIN' : 'MF'} ${h(c.matricule)}</span>` : ''}${c.adresse ? `<span>${h(c.adresse).replace(/\n/g, ', ')}</span>` : ''}</div>
            ${manque.length ? `<p class="small ft-manque">Il manque ${manque.includes('matricule') && manque.includes('adresse') ? 'son matricule et son adresse' : manque.includes('matricule') ? 'son matricule' : 'son adresse'}. Tape-${manque.length > 1 ? 'les : ils seront gardés' : manque[0] === 'adresse' ? 'la : elle sera gardée' : 'le : il sera gardé'} sur sa fiche.</p><div class="grid-2">${manque.includes('matricule') ? champ('matricule', 'Matricule fiscal', garde.matricule, 'obligatoire') : ''}${manque.includes('adresse') ? champ('adresse', 'Adresse', garde.adresse, 'obligatoire large') : ''}</div>` : ''}`
          : sorte === 'entreprise' && !neuve ? ''
            : `<div class="grid-2">${champ('nom', sorte === 'entreprise' ? 'Raison sociale' : 'Son nom', garde.nom, 'obligatoire')}${sorte === 'entreprise' ? champ('matricule', 'Matricule fiscal', garde.matricule, 'obligatoire') : champ('cin', 'CIN (facultatif)', '')}${champ('adresse', 'Adresse', garde.adresse, 'obligatoire large')}</div>`}`;
        if (sorte === 'entreprise' && !p.surLeCompte) bindCombo($('.combo', $('#ft-client', root)), { items: items(), onPick: v => { neuve = false; if (v) void relire({ client: v }); }, onAdd: () => { neuve = true; p = aUnAutreNom(); dessiner(); const n = $('#ft-client [name=nom]', root); if (n) n.focus(); } });
        // Un matricule déjà connu : c'est sa fiche, sous son nom, qu'on prend ; dit avant la facture, qui ne changera plus.
        const mf = $('#ft-client [name=matricule]', root);
        if (mf && neuve) mf.onchange = async () => {
          if (!mf.value.trim()) return;
          const r = await bridge.preparerFacture(doc.id, { matricule: mf.value.trim() }).catch(() => null);
          if (r && r.client && neuve) { prendre(r); dire(''); toast(`Ce matricule est celui de « ${r.client.nom} », déjà dans tes clients : la facture est à ce nom.`); }
        };
      };
      const mode = () => { const x = $('input[name="ft-mode"]:checked', root); return x ? x.value : ''; };
      const dessinerTimbre = () => {
        const du = Number(p.aEncaisser) > 0, avant = mode() || 'especes', compte = $('#ft-compte-choisi', root), choisi = compte ? compte.value : '';
        const ouverts = du && !(p.caisseIci && avant === 'especes') ? comptes(avant === 'especes') : [];
        $('#ft-timbre', root).innerHTML = !du
          ? `<p class="small" id="ft-rien">Rien à encaisser : ${p.timbre.raison === 'exonere' ? 'ce client est exonéré du timbre' : 'le timbre est déjà sur le ticket'}.</p>`
          : `<span class="ft-titre">Le timbre fiscal, ${h(argent(p.aEncaisser))}, payé</span><div class="ft-choix trois" role="radiogroup" aria-label="Comment le timbre est payé">${MODES.map(([v, l]) => `<label class="ft-carte"><input type="radio" name="ft-mode" value="${v}"${v === avant ? ' checked' : ''}><span><b>${l}</b></span></label>`).join('')}</div>
            ${ouverts.length > 1 || (ouverts.length && !p.caisseIci) ? `<label class="field mt">${avant === 'especes' ? 'Dans quelle caisse' : 'Sur quel compte'}<select id="ft-compte-choisi">${ouverts.map(a => `<option value="${h(a.id)}"${a.id === choisi || (!choisi && a.isDefault) ? ' selected' : ''}>${h(a.name || 'Compte')}</option>`).join('')}</select></label>` : ''}`;
        $$('input[name="ft-mode"]', root).forEach(x => { x.onchange = dessinerTimbre; });
      };
      const dessinerRecap = () => {
        const t = p.ticket, du = Number(p.aEncaisser) > 0;
        $('#ft-recap', root).innerHTML = [['Ticket', enClair(t.horsTimbre)], ...(p.timbre.raison === 'exonere' ? [] : [['Timbre', enClair(p.timbre.montant)]]), ['<b>Total de la facture</b>', `<b>${enClair(p.total)}</b>`],
          p.surLeCompte ? ['Reste sur son compte', `− ${enClair(t.horsTimbre)}`] : ['Déjà payé', `− ${enClair(C.round3(Number(p.total) - Number(p.aEncaisser)))}`], ['<b>À encaisser maintenant</b>', `<b id="ft-a-encaisser">${enClair(p.aEncaisser)}</b>`]]
          .map(([l, m]) => `<tr><td>${l}</td><td class="r num">${m}</td></tr>`).join('') + (Number(t.timbre) > 0 && p.timbre.raison !== 'sur_le_ticket' ? `<tr><td colspan="2" class="small muted">Le ticket portait aussi son timbre de ${enClair(t.timbre)} : il se paie avec lui, en plus de la facture.</td></tr>` : '');
        $('#ft-ok', root).textContent = du ? `Encaisser ${argent(p.aEncaisser)} et faire la facture` : 'Faire la facture';
      };
      const dessiner = () => { dessinerClient(); dessinerTimbre(); dessinerRecap(); };
      // (1.390.397) Le nom change : l'exonération du client d'avant ne reste pas (« Rien à encaisser », et le serveur refusait).
      const aUnAutreNom = () => ({ ...p, client: null, ...p.sansFiche });
      // La fiche choisie, dans la case où elle se lit : une carte d'identité est celle d'un particulier. Elle disparaissait sous « Une entreprise ».
      const prendre = r => {
        const change = sorte === 'entreprise' && !!r.client && r.client.personne && !r.surLeCompte;
        p = r; neuve = false; pris = r.client ? r.client.cle : '';
        if (r.client && !r.surLeCompte) sorte = r.client.personne ? 'particulier' : 'entreprise';
        $$('input[name="ft-sorte"]', root).forEach(x => { x.checked = x.value === sorte; });
        dessiner();
        if (!change) return;
        toast(`« ${r.client.nom} » a une carte d'identité : sa facture est celle d'un particulier.`);
        ($('#ft-client input, #ft-client textarea', root) || $('#ft-ok', root)).focus(); // la liste vient de partir, le curseur avec
      };
      const relire = async x => { try { const r = await bridge.preparerFacture(doc.id, x); if (r.facture) { close(); montrer(r.facture); return; } dire(''); prendre(r); } catch (e) { dire(majuscule(plainError(e))); } };
      $$('input[name="ft-sorte"]', root).forEach(x => {
        x.checked = x.value === sorte;
        x.onchange = () => { sorte = x.value; neuve = false; if (p.client && (sorte === 'entreprise' ? p.client.personne : !p.client.personne && pris !== p.client.cle)) p = aUnAutreNom(); dire(''); dessiner(); const n = $(sorte === 'entreprise' ? '#ft-client .combo-btn' : '#ft-client [name=nom]', root); if (n) n.focus(); };
      });
      $('[data-close]', root).onclick = close;
      dessiner();
      if (p.code) void q.dessinerResponsable($('#rd-responsable', root), 'La facture d\'un ticket d\'un autre jour');
      const premier = $('#ft-client .combo-btn, #ft-client input, #ft-client textarea', root); if (premier && !(p.client && !p.client.manque.length)) premier.focus();

      // Le champ qu'un refus montre : le curseur y va, la phrase reste sous les cases.
      const montrerChamp = nom => { const x = $(nom === 'client' ? '#ft-client .combo-btn' : `#ft-client [name=${nom}]`, root); if (x) { x.focus(); const f = x.closest('.field'); if (f) { f.classList.add('champ-faute'); x.addEventListener('input', () => f.classList.remove('champ-faute'), { once: true }); } } };
      const manque = (nom, phrase) => { dire(phrase); montrerChamp(nom); };
      $('#ft-ok', root).onclick = async () => {
        dire('');
        const c = p.client, fiche = !!$('.ft-fiche', root);
        if (sorte === 'entreprise' && !fiche && !neuve) return manque('client', 'Choisis l\'entreprise, ou ajoute-la : sa facture est à son nom.');
        const besoin = [['nom', 'Il manque son nom : la loi le demande sur une facture.'], ['matricule', 'Il manque son matricule fiscal : la loi le demande sur la facture d\'une entreprise.'], ['adresse', 'Il manque son adresse : la loi la demande sur une facture.']];
        for (const [nom, phrase] of besoin) if ($(`#ft-client [name=${nom}]`, root) && !val(nom)) return manque(nom, phrase);
        let responsable;
        if (p.code) {
          const qui = $('#rd-resp', root), code = $('#rd-code', root);
          if (!qui) return dire('Cette facture demande le code d\'un responsable présent : aucun n\'a encore posé le sien.');
          if (!qui.value) return refus(qui, 'Choisis le responsable présent : c\'est lui qui tape son code.');
          if (!/^[0-9]{4}$/.test(code.value)) return refus(code, 'Le code de responsable a 4 chiffres.');
          responsable = { utilisateur: qui.value, code: code.value };
        }
        const compte = $('#ft-compte-choisi', root), m = Number(p.aEncaisser) > 0 ? mode() : '';
        const corps = { id, ticket: doc.id, total: p.total, ...(m ? { mode: m } : {}), ...(compte ? { compte: compte.value } : {}), ...(responsable ? { responsable } : {}),
          ...(fiche ? { client: c.cle, particulier: sorte === 'particulier' || c.personne, ...(val('matricule') || val('adresse') ? { complement: { ...(val('matricule') ? { matricule: val('matricule') } : {}), ...(val('adresse') ? { adresse: val('adresse') } : {}) } } : {}) }
            : sorte === 'entreprise' ? { nouveau: { nom: val('nom'), matricule: val('matricule'), adresse: val('adresse') } } : { passage: { nom: val('nom'), adresse: val('adresse'), ...(val('cin') ? { cin: val('cin') } : {}) } }) };
        const b = $('#ft-ok', root); b.disabled = true;
        try {
          const r = await bridge.facturerTicket(corps);
          close();
          if (q.apres) q.apres(r.facture); else if (rafraichir) rafraichir();
          if (r.dejaFaite) { montrer(r.facture, `Ce ticket avait déjà sa facture, au nom ${C.deNom((r.facture.client || {}).name || '')} : la voici.`); return; }
          if (m === 'especes' && q.tiroir) q.tiroir();
          montrer(r.facture, m === 'especes' ? `Facture faite. Mets ${argent(p.aEncaisser)} dans le tiroir.` : 'Facture faite.');
        } catch (e) {
          b.disabled = false;
          if ($('#rd-code', root)) $('#rd-code', root).value = '';
          dire(e && e.horsLigne ? 'Sans réseau, la facture ne peut pas prendre son numéro. Le ticket suffit en attendant : fais-la dès le retour du réseau.' : majuscule(plainError(e)));
          const bouton = String((e && e.bouton) || '');
          if (bouton.startsWith('champ:')) montrerChamp(bouton.slice(6));
          if (bouton.startsWith('client:')) void relire({ client: bouton.slice(7) });
        }
      };
    });
  }
  return { ouvrir, montrer, apercu, imprimer, enPdf };
};
