// (1.390.320) La carte « Le lien du mois pour ton comptable » des Réglages (décidé avec Skander le 13/12/2026 ;
// docs/cadrage/00-les-trois-parcours.md § 4 ter). Chargée à l'ouverture de son panneau (reglages.js, `dessinerLiensDuMois`),
// jamais avec la première ouverture (docs/leger.md) : l'application lui passe ses outils (`o`).
(function () {
  'use strict';
  // Les gestes du lien au serveur (serveur/lien-du-mois.ts), par la porte que le pont pose au socle : chargés avec la carte.
  // Les fichiers se font à l'écran (`fichiersDuMois`) ; les PDF des pièces, imprimés par le serveur comme « Exporter les PDF ».
  // Le lien se crée, reçoit ses fichiers un à un, puis se publie : c'est là seulement qu'il rend son adresse. Une étape qui
  // échoue retire le lien commencé (rien ne reste à moitié).
  const porte = () => /** @type {any} */ (window).Socle.porte('pont');
  const enBase64 = (/** @type {any} */ t) => {
    const o = new TextEncoder().encode(t);
    let b = '';
    for (let i = 0; i < o.length; i += 0x8000) b += String.fromCharCode.apply(null, Array.from(o.subarray(i, i + 0x8000)));
    return btoa(b);
  };
  const auServeur = {
    lister: async () => (await porte().appel('GET', '/liens-du-mois')).liens || [],
    retirer: async (/** @type {any} */ id) => porte().appel('DELETE', `/liens-du-mois/${encodeURIComponent(id)}`),
    // (1.390.470) Un papier d'achat est déjà au serveur : on le nomme (`piece`), rien ne se renvoie. Ils passent en dernier, et celui que le lien
    // n'a plus la place de porter (413, `dehors`) ou qui n'est plus en ligne (404, `perdus`) reste dehors et se dit : le mois part quand même.
    creer: async (/** @type {any} */ mois, /** @type {any} */ fichiers, /** @type {any} */ avance, email = '') => {
      const { appel, appelCompte } = porte();
      const { id } = await appel('POST', '/liens-du-mois', { mois });
      let dehors = 0, perdus = 0;
      try {
        let fait = 0;
        for (const f of fichiers) {
          if (f.piece) {
            await appel('POST', `/liens-du-mois/${id}/fichiers`, { nom: f.nom, piece: f.piece }).catch((/** @type {any} */ e) => { if (e.statut === 413) dehors += 1; else if (e.statut === 404) perdus += 1; else throw e; });
            if (avance) avance(++fait, fichiers.length);
            continue;
          }
          const pdf = f.html != null ? await appelCompte('POST', '/pdf', { html: f.html, nom: f.nom }) : null;
          await appel('POST', `/liens-du-mois/${id}/fichiers`, pdf
            ? { nom: f.nom, type: 'application/pdf', contenu: String(pdf.pdf) }
            : { nom: f.nom, type: /\.csv$/i.test(f.nom) ? 'text/csv' : 'text/plain', contenu: enBase64(String(f.texte || '')) });
          if (avance) avance(++fait, fichiers.length);
        }
        return { ...(await appel('POST', `/liens-du-mois/${id}/publier`, email ? { email } : {})), dehors, perdus };
      } catch (e) {
        await appel('DELETE', `/liens-du-mois/${id}`).catch(() => null);
        throw e;
      }
    },
  };
  /** @type {any} */ (window).SkanLienDuMois = function (/** @type {any} */ o) {
    const { $, $$, h, pl, lbl, C, bridge, toast, modal, confirmDialog, copierTexte, plainError, company, clientById, stampFor, pageCachee, paieCachee } = o;
    // (1.390.396) Une page ouverte avant la mise en ligne : son moteur ne sait ni citer la facture d'un ticket, ni mettre la paie en
    // totaux. Rien ne part d'elle, et la carte dit quoi faire (le bouton restait muet).
    if (!C.pieceParId) return { fichiersDuMois: () => [], auto: () => undefined, dessiner: (/** @type {any} */ el) => { el.innerHTML = '<p class="small warn-text" id="lm-version">Une version neuve de SkanFact est en ligne : recharge la page pour créer le lien.</p>'; } };
    // (1.390.320) Le lien du mois, pour un comptable qui n'est pas sur SkanFact (décidé avec Skander le 13/12/2026 ;
    // docs/cadrage/00-les-trois-parcours.md § 4 ter). Les fichiers sont CEUX QUE LA GÉRANTE EXPORTE DÉJÀ, chacun par la
    // fonction de son export : les journaux (ventes, encaissements, achats, règlements), les écritures et leur FEC, l'état des
    // impayés, les PDF des factures et avoirs émis du mois. Ils sont figés au moment du lien.
    // (1.390.470, constat 158 de Skander) Et les papiers de ses achats du mois, ce que le comptable réclame en premier.
    const COLS_IMPAYES_LIEN = [{ key: 'numero', label: 'Facture' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'echeance', label: 'Échéance', type: 'date' },
      { key: 'client', label: 'Client' }, { key: 'retard', label: 'Jours de retard' }, { key: 'resteTTC', label: 'Reste dû TTC', type: 'money' }, { key: 'resteHT', label: 'Reste dû HT', type: 'money' },
      { key: 'relances', label: 'Relances' }, { key: 'derniereRelance', label: 'Dernière relance', type: 'date' }, { key: 'litige', label: 'Litige' }];
    function fichiersDuMois(/** @type {any} */ mois) {
      const p = C.packPeriod(mois.slice(0, 4), mois.slice(5, 7)), co = company(), data = o.donnees(), /** @type {any[]} */ f = [];
      const tableau = (/** @type {any} */ nom, /** @type {any} */ lignes, /** @type {any} */ cols) => { if (lignes.length) f.push({ nom, texte: C.toCsv(lignes, cols), sorte: 'tableau' }); };
      const ventes = C.salesJournal(data, co, p);
      tableau(`journal-ventes-${mois}.csv`, ventes, C.salesCsvColumns());
      tableau(`encaissements-${mois}.csv`, C.paymentsJournal(data, co, p), C.payCsvColumns());
      tableau(`journal-achats-${mois}.csv`, C.purchaseJournal(data, co, p), C.buyCsvColumns());
      tableau(`reglements-fournisseurs-${mois}.csv`, C.supplierPayments(data, co, p), C.supplierPayCsvColumns());
      if (!pageCachee('compta')) {
        // (1.390.394) Un comptable hors de SkanFact n'a aucun mandat de paie : la paie y est en totaux, sans un salarié.
        const totaux = { paieEnTotaux: true };
        tableau(`ecritures-${mois}.csv`, C.livreJournal(data, co, p, totaux), C.entryCsvColumns());
        // Le FEC suit sa règle d'export : pas sans la paie, et pas s'il ne passerait pas l'import d'un logiciel comptable.
        const fec = paieCachee() ? null : C.fecEntreprise(data, co, p, totaux);
        if (fec && fec.ok) f.push({ nom: fec.nom, texte: fec.texte, sorte: 'fec' });
      }
      tableau(`impayes-au-${C.today()}.csv`, C.etatDesImpayes(data, co, undefined, o.auLivre()).lignes, COLS_IMPAYES_LIEN);
      ventes.map((/** @type {any} */ r) => C.pieceParId(data, r.id)).filter(Boolean).forEach((/** @type {any} */ d) => f.push({ sorte: 'pdf',
        nom: /** @type {any} */ (window).SkanCompta.nomDeFichier(`${d.number}_${String((clientById(d.clientId) || {}).name || '').replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_')}.pdf`),
        html: C.documentHtml(d, clientById(d.clientId), co, { stampText: stampFor(d) }) }));
      // Deux papiers du même nom ne s'écrasent pas ; un papier joint dans l'application de bureau est resté sur son ordinateur.
      const pris = new Set(f.map((/** @type {any} */ x) => x.nom.toLowerCase()));
      const unique = (/** @type {string} */ base, /** @type {string} */ ext) => { for (let k = 1; ; k++) { const fin = `${k > 1 ? `-${k}` : ''}${ext}`, n = base.slice(0, 150 - fin.length) + fin; if (!pris.has(n.toLowerCase())) { pris.add(n.toLowerCase()); return n; } } };
      C.purchaseJournal(data, co, p).forEach((/** @type {any} */ r) => C.justificatifsDe(data, { purchaseId: r.id }).filter((/** @type {any} */ a) => a && /^[0-9a-f-]{36}$/.test(String(a.file || ''))).forEach((/** @type {any} */ a) => {
        const nom = C.nomDansPaquet(a), ext = (/\.[a-z0-9]{2,5}$/i.exec(nom) || [''])[0];
        f.push({ sorte: 'achat', nom: unique(`Achat_${C.dossierDuPaquet(`${r.piece}_${r.supplier}`)}_${ext ? nom.slice(0, -ext.length) : nom}`, ext), piece: String(a.file) });
      }));
      return f;
    }
    // Les achats du mois sans papier : le même compte que « À vérifier » de la Comptabilité.
    const sansPapier = (/** @type {any} */ mois) => (bridge.piecesJointes === false ? [] : (o.donnees().purchases || []).filter((/** @type {any} */ p) => String(p.date || '').slice(0, 7) === mois && C.sansJustificatif(p)));
    const moisEnClair = (/** @type {any} */ m) => C.monthLabel(`${m}-01`);
    function resumeFichiersDuMois(/** @type {any} */ f) {
      const pdf = f.filter((/** @type {any} */ x) => x.sorte === 'pdf').length, achat = f.filter((/** @type {any} */ x) => x.sorte === 'achat').length, tab = f.filter((/** @type {any} */ x) => x.sorte === 'tableau').length, fec = f.some((/** @type {any} */ x) => x.sorte === 'fec');
      const parts = [pdf ? pl(pdf, 'facture ou avoir en PDF', 'factures et avoirs en PDF') : '', achat ? pl(achat, 'papier d\'achat', 'papiers d\'achat') : '', tab ? pl(tab, 'tableau', 'tableaux') + ' (journaux, écritures, impayés)' : '', fec ? 'le fichier FEC' : ''].filter(Boolean);
      return parts.length ? `Il portera ${parts.join(', ').replace(/, ([^,]*)$/, ' et $1')}.` : 'Rien n\'est exporté pour ce mois : ni pièce, ni écriture.';
    }
    function messageLienDuMois(/** @type {any} */ mois, /** @type {any} */ adresse, /** @type {any} */ fin) {
      return `Bonjour,\n\nVoici les fichiers ${C.deLibelle(moisEnClair(mois))} ${C.deLibelle(company().name || 'mon entreprise')} : ${adresse}\n\nLe lien s'ouvre sans compte, jusqu'au ${C.fmtDate(fin)}.\n\nMerci.`;
    }
    function montrerLienDuMois(/** @type {any} */ r) {
      const adresse = `${location.origin}${r.adresse}`, fin = C.jourDeLInstant(r.expireLe), texte = messageLienDuMois(r.mois, adresse, fin);
      modal(`<h2>Le lien ${h(C.deLibelle(moisEnClair(r.mois)))} est prêt</h2>
        <p class="small">Envoie-le à ton comptable : il l'ouvre sans compte, jusqu'au ${h(C.fmtDate(fin))}. Tu le vois dans la liste quand il l'ouvre.</p>
        ${r.dehors ? `<p class="small warn-text" id="lm-dehors">${pl(r.dehors, 'papier d\'achat n\'a', 'papiers d\'achat n\'ont')} pas tenu dans le lien. Envoie-${r.dehors > 1 ? 'les' : 'le'} à part : Comptabilité, « … », « Les pièces du mois ».</p>` : ''}
        ${r.perdus ? `<p class="small warn-text" id="lm-perdus">${pl(r.perdus, 'papier d\'achat n\'est', 'papiers d\'achat ne sont')} plus en ligne : joins-${r.perdus > 1 ? 'les' : 'le'} de nouveau à l'achat, puis refais le lien.</p>` : ''}
        <input type="text" id="lm-adresse" readonly value="${h(adresse)}" style="width:100%">
        <p class="small muted mt">Garde-le pour toi et ton comptable : qui a le lien voit ces fichiers. Tu peux le retirer à tout moment.</p>
        <div class="modal-actions"><button class="btn" data-close>Fermer</button><button class="btn" id="lm-wa">Par WhatsApp</button><button class="btn" id="lm-mail">Par e-mail</button><button class="btn btn-primary" id="lm-copier">Copier le lien</button></div>`,
      (/** @type {any} */ root, /** @type {any} */ close) => {
        $('[data-close]', root).onclick = close;
        $('#lm-copier', root).onclick = () => copierTexte(adresse, 'Lien copié : colle-le dans ton message');
        $('#lm-wa', root).onclick = async () => { try { await bridge.ouvrirWhatsApp({ numero: '', texte }); } catch (e) { toast(plainError(e), true); } };
        $('#lm-mail', root).onclick = async () => {
          try { await bridge.composeMail({ to: company().accountantEmail || '', subject: `Les fichiers ${C.deLibelle(moisEnClair(r.mois))} — ${company().name || ''}`.trim(), body: texte }); } catch (e) { toast(plainError(e), true); }
        };
      });
    }
    function dessiner(/** @type {any} */ el) {
      const auj = C.today(), /** @type {string[]} */ mois = [];
      for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(Number(auj.slice(0, 4)), Number(auj.slice(5, 7)) - 1 - i, 1)); mois.push(d.toISOString().slice(0, 7)); }
      // Le mois fini d'abord : c'est celui qu'on envoie au comptable.
      const choisi = el.dataset.mois || mois[1];
      el.innerHTML = `<div class="lm-cree inline"><label class="field">${lbl('Le mois', 'lienmois.mois')}<select id="lm-mois">${mois.map((/** @type {any} */ m) => `<option value="${m}"${m === choisi ? ' selected' : ''}>${h(moisEnClair(m))}${m === mois[0] ? ' (en cours)' : ''}</option>`).join('')}</select></label>
          <button type="button" class="btn btn-primary" id="lm-creer">Créer le lien</button></div>
        <p class="aide-l" id="lm-contenu" aria-live="polite"></p>
        <p class="small warn-text lm-manque" id="lm-manque" hidden></p>
        <div id="lm-auto" class="mt"></div>
        <div id="lm-liste"><p class="small muted">Lecture de tes liens…</p></div>`;
      // (1.390.324) L'envoi automatique : le lien du mois fini part tout seul, par le serveur, à l'adresse du comptable, à la
      // première ouverture de SkanFact du mois (`auto`, plus bas). Il faut cette adresse, et un serveur qui envoie des e-mails.
      const email = String(company().accountantEmail || '').trim();
      void Promise.resolve(bridge.etatDuDemarrage()).then((/** @type {any} */ e) => !!(e && e.compte && e.compte.courriel), () => false).then((/** @type {boolean} */ relais) => {
        const zone = $('#lm-auto', el); if (!zone) return;
        zone.innerHTML = !email ? '<p class="small muted" id="lm-auto-dit">Pour que le lien parte tout seul chaque mois, donne l\'e-mail de ton comptable ' + (el.closest('.modal') ? 'dans Réglages › Comptable.' : 'plus haut.') + '</p>'
          : !relais ? '<p class="small muted" id="lm-auto-dit">L\'envoi automatique chaque mois viendra quand ce serveur enverra des e-mails : d\'ici là, crée le lien et envoie-le toi-même.</p>'
            : `<label class="check" id="lm-auto-l"><input type="checkbox" id="lm-auto-c"${company().lienMoisAuto ? ' checked' : ''}> Chaque mois, l'envoyer tout seul à <b>${h(email)}</b></label>
              <p class="small muted" id="lm-auto-dit">À ta première ouverture de SkanFact du mois, le lien du mois fini part par e-mail depuis SkanFact (le lien seul, sans le nom de ton entreprise), s'il n'est pas déjà parti.</p>`;
        const c = $('#lm-auto-c', zone);
        if (c) c.onchange = () => { company().lienMoisAuto = !!c.checked; o.save(true); toast(c.checked ? `Chaque mois, le lien partira tout seul à ${email}` : 'Le lien du mois ne partira plus tout seul'); };
      });
      const dire = () => { const f = fichiersDuMois($('#lm-mois', el).value); $('#lm-contenu', el).textContent = resumeFichiersDuMois(f); $('#lm-creer', el).disabled = !f.length;
        const manque = sansPapier($('#lm-mois', el).value), dit = $('#lm-manque', el);
        dit.hidden = !f.length || !manque.length;
        dit.textContent = manque.length > 1 ? `${manque.length} achats n'ont pas leur facture jointe : elles n'y seront pas.` : 'Un achat n\'a pas sa facture jointe : elle n\'y sera pas.';
        return f; };
      $('#lm-mois', el).onchange = () => { el.dataset.mois = $('#lm-mois', el).value; dire(); };
      dire();
      $('#lm-creer', el).onclick = async () => {
        const m = $('#lm-mois', el).value, f = dire(), b = $('#lm-creer', el);
        if (!f.length) return;
        b.disabled = true;
        const avance = (/** @type {any} */ n, /** @type {any} */ t) => { $('#lm-contenu', el).textContent = `Préparation des fichiers : ${n} sur ${t}…`; };
        avance(0, f.length);
        try {
          const r = await auServeur.creer(m, f.map(({ nom, texte, html, piece }) => (piece ? { nom, piece } : html != null ? { nom, html } : { nom, texte })), avance);
          montrerLienDuMois(r);
          dessiner(el);
        } catch (e) { toast(`Le lien n'a pas été créé : ${plainError(e)}`, true); dire(); } finally { b.disabled = false; }
      };
      void auServeur.lister().then((/** @type {any} */ liens) => {
        const zone = $('#lm-liste', el); if (!zone) return;
        if (!liens.length) { zone.innerHTML = '<p class="small muted">Aucun lien envoyé pour l\'instant.</p>'; return; }
        const maintenant = new Date().toISOString();
        zone.innerHTML = `<ul class="lm-liens">${liens.map((/** @type {any} */ l) => {
          const vues = (l.ouvertures || []).filter((/** @type {any} */ o) => o.quoi == null || o.quoi), derniere = vues[0];
          const etat = l.retireLe ? `retiré le ${C.fmtDate(C.jourDeLInstant(l.retireLe))}` : l.expireLe < maintenant ? `fini le ${C.fmtDate(C.jourDeLInstant(l.expireLe))}` : `valable jusqu'au ${C.fmtDate(C.jourDeLInstant(l.expireLe))}`;
          const ouvert = !vues.length ? 'pas encore ouvert' : `ouvert ${pl(vues.filter((/** @type {any} */ o) => o.quoi == null).length || 1, 'fois', 'fois')}, la dernière le ${C.fmtDate(C.jourDeLInstant(derniere.le))} à ${new Date(derniere.le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Tunis' })}${vues.some((/** @type {any} */ o) => o.quoi) ? ` · ${pl(vues.filter((/** @type {any} */ o) => o.quoi).length, 'téléchargement')}` : ''}`;
          return `<li data-lm="${h(l.id)}"><b>${h(moisEnClair(l.mois))}</b> <span class="small muted">${l.envoyeA ? `parti par e-mail à ${h(l.envoyeA)} le` : 'envoyé le'} ${h(C.fmtDate(C.jourDeLInstant(l.publieLe)))}${l.creePar ? ` par ${h(l.creePar)}` : ''}${l.fichiers ? ` · ${pl(l.fichiers, 'fichier')}` : ' · ses fichiers sont effacés'} · ${h(etat)}</span>
            <span class="small${vues.length ? ' ok-text' : ''}">${h(ouvert)}</span> ${!l.retireLe && l.expireLe > maintenant ? `<button type="button" class="btn btn-sm" data-lm-retirer="${h(l.id)}">Retirer</button>` : ''}</li>`;
        }).join('')}</ul>`;
        $$('[data-lm-retirer]', zone).forEach((/** @type {any} */ b) => b.onclick = async () => {
          const l = liens.find((/** @type {any} */ x) => x.id === b.dataset.lmRetirer);
          if (!(await confirmDialog(`Le lien ${C.deLibelle(moisEnClair(l.mois))} ne s'ouvrira plus, et ses fichiers s'effacent. Ton comptable devra t'en demander un nouveau.`, 'Retirer le lien', true, { titre: 'Retirer ce lien ?' }))) return;
          try { await auServeur.retirer(l.id); toast('Lien retiré : il ne s\'ouvre plus'); dessiner(el); } catch (e) { toast(plainError(e), true); }
        });
      }).catch((/** @type {any} */ e) => { const zone = $('#lm-liste', el); if (zone) zone.innerHTML = `<p class="small warn-text">Tes liens ne se lisent pas : ${h(plainError(e))}</p>`; });
    }
    // (1.390.324) L'envoi automatique du mois fini : rien s'il est déjà parti (un lien de ce mois existe, même retiré), rien
    // s'il n'a aucun fichier ; sinon le lien se crée et part à l'adresse du comptable. Rend ce qui est parti, ou null.
    // Appelée par l'application quelques secondes après l'accueil (reglages.js, `lienDuMoisAuto`) ; elle dit ce qu'elle a fait.
    async function auto() {
      try {
        const r = await envoyerSeul();
        if (r) toast(`Le lien ${C.deLibelle(r.moisEnClair)} est parti tout seul à ${r.email}${r.r.dehors + r.r.perdus ? `, sans ${pl(r.r.dehors + r.r.perdus, 'papier d\'achat', 'papiers d\'achat')} : envoie-${r.r.dehors + r.r.perdus > 1 ? 'les' : 'le'} à part` : ''}`);
        return r;
      } catch (e) {
        toast(`Le lien du mois n'est pas parti tout seul : ${plainError(e)}. Envoie-le depuis Réglages › Comptable.`, true);
        return null;
      }
    }
    async function envoyerSeul() {
      const email = String(company().accountantEmail || '').trim();
      if (!company().lienMoisAuto || !email) return null;
      const auj = C.today(), mois = new Date(Date.UTC(Number(auj.slice(0, 4)), Number(auj.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
      if ((await auServeur.lister()).some((/** @type {any} */ l) => l.mois === mois)) return null;
      const f = fichiersDuMois(mois);
      if (!f.length) return null;
      const r = await auServeur.creer(mois, f.map(({ nom, texte, html, piece }) => (piece ? { nom, piece } : html != null ? { nom, html } : { nom, texte })), null, email);
      return { mois, email, moisEnClair: moisEnClair(mois), r };
    }
    return { dessiner, fichiersDuMois, auto };
  };
})();
