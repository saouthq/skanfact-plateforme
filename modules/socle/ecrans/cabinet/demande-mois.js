  // ---------- la demande du mois (1.390.415 ; docs/messagerie.md, « La demande du mois ») ----------
  // « Il faut la refaire chaque mois » : la même demande partait à tout le monde, et un client qui avait tout envoyé la
  // recevait aussi. Ici, un message par client, avec seulement ce qui lui manque, lu dans ses livres (serveur/cabinet/manques.ts)
  // et déjà coché : le comptable relit, décoche, envoie. Rien ne part sans lui, et ce qui est déjà demandé ne se redemande pas.
  // La fenêtre, la ligne du tableau de bord et les boutons des Relances et des Messages lisent la MÊME liste
  // (`lignesDemandeMois`) : ce qu'un écran annonce, la fenêtre le montre.
  const dernierMoisFini = () => K.addMonth(K.today().slice(0, 7), -1);
  // Un client tenu au cabinet n'a pas de conversation ; un mois d'avant la mission n'est pas dû ; un client confié pour sa seule
  // paie n'a ni relevé ni facture à envoyer.
  const dansLaDemande = (d, mois) => !d.manual && !d.archived && !debutAPreciser(d) && !avantMission(d, mois) && !(Array.isArray(d.perimetre) && !d.perimetre.includes('comptabilite'));
  const demandeMoisPossible = () => typeof api.manques === 'function' && mesDossiers().some(d => dansLaDemande(d, dernierMoisFini()));
  const nomDemandeMois = mois => `La demande ${deMois(mois)}`;
  // Ce que le comptable décoche en envoyant (« ce virement, je sais ce que c'est ») : sans mémoire, la ligne du tableau de bord
  // le reproposait le lendemain. Gardé sur ce poste, comme les autres préférences d'affichage ; les vieux mois s'en vont.
  const laissesDemande = (ent, mois) => ((prefs.get('demandeMois', {}) || {})[mois] || {})[ent] || {};
  function laisserDeCote(ent, mois, l) {
    const tout = prefs.get('demandeMois', {}) || {}, garde = {}, vieux = K.addMonth(dernierMoisFini(), -6);
    for (const m of Object.keys(tout)) if (m > vieux) garde[m] = tout[m];
    const siens = { ...((garde[mois] || {})[ent] || {}) };
    for (const y of l.items) { if (y.coche) delete siens[y.cle]; else if (l.decoches.has(y.cle)) siens[y.cle] = K.today(); }
    garde[mois] = { ...(garde[mois] || {}), [ent]: siens };
    prefs.set('demandeMois', garde);
  }
  function lignesDemandeMois(mois, lu) {
    const par = new Map(((lu && lu.dossiers) || []).map(x => [x.entreprise, x])), regles = Array.isArray(S.libelles) ? S.libelles : [];
    const lignes = [], ajour = [];
    for (const d of mesDossiers()) {
      const x = par.get(d.id);
      if (!x || !dansLaDemande(d, mois)) continue;
      const r = K.dossierRow(d), rel = (d.relances || []).filter(y => y && y.at && (y.months || []).includes(mois)).sort((a, b) => Number(b.at) - Number(a.at))[0];
      const items = K.demandeDuMois(x, { mois, livres: r.missingMonths.includes(mois) || r.awaited.includes(mois), relance: rel ? jourRelance(rel.at) : '',
        demandes: (piecesLues.demandes || []).filter(y => y.entreprise === d.id), connue: (lib, montant) => !!KC.compteDuLibelle(regles, lib, montant), laisses: laissesDemande(d.id, mois) });
      if (!items.length) { ajour.push(d); continue; }
      // Il a envoyé des pièces : on les classe avant de lui redemander quoi que ce soit (1.334.0). Il a promis, ou on vient de
      // le relancer : on attend. Ses pièces restent là, à cocher si on y tient.
      const nPc = comptesBarre.piecesParDossier.get(d.id) || 0, pr = (etatsMessages.get(d.id) || {}).promesse;
      const attente = nPc ? `${pl(nPc, 'pièce reçue', 'pièces reçues')}, à classer d'abord` : pr && !pr.echue ? `a promis ses pièces pour le ${jjmm(pr.pour)}` : relanceAujourdhui(d) ? 'relancé aujourd\'hui' : '';
      const proposes = items.filter(y => y.coche).map(y => y.cle);
      if (attente) items.forEach(y => { y.coche = false; });
      lignes.push({ d, items, proposes, attente, decoches: new Set() });
    }
    const pret = l => l.items.some(y => y.coche);
    lignes.sort((a, b) => Number(pret(b)) - Number(pret(a)) || K.parNom(a.d.name, b.d.name));
    return { lignes, ajour: ajour.sort((a, b) => K.parNom(a.name, b.name)) };
  }

  // Le tableau de bord : la demande du dernier mois fini, une ligne, tant qu'il reste quelqu'un à qui l'envoyer. Lue une fois
  // par passage sur la page ; un refus du serveur ne barre rien, la ligne attend le passage suivant.
  let demandeMoisState = { mois: '', lu: null, lecture: false };
  async function lireDemandeMois() {
    const mois = dernierMoisFini();
    if (!demandeMoisPossible() || demandeMoisState.lecture || demandeMoisState.mois === mois) return;
    demandeMoisState = { mois, lu: null, lecture: true };
    try { demandeMoisState.lu = await api.manques(mois); } catch (_) { /* la page vit sans cette ligne */ }
    demandeMoisState.lecture = false;
    if (demandeMoisState.lu) redessinerPrioritesSiOuvertes();
  }
  const oublierDemandeMois = () => { if (!demandeMoisState.lecture) demandeMoisState = { mois: '', lu: null, lecture: false }; };
  function lignePrioriteDemandeMois() {
    const { mois, lu } = demandeMoisState;
    if (!lu || !comptesBarre.piecesLues) return null; // sans ses demandes, on redemanderait
    const prets = lignesDemandeMois(mois, lu).lignes.filter(l => l.items.some(y => y.coche));
    if (!prets.length) return null;
    const qui = quiSeul; // (1.390.438) chez une personne, la fenêtre montre les clients que la ligne a comptés
    const n = prets.reduce((s, l) => s + l.items.filter(y => y.coche).length, 0);
    return { cle: 'demande-mois', dossier: null, dossiers: prets.map(l => l.d), quoi: nomDemandeMois(mois), sous: `${pl(n, 'chose manque', 'choses manquent')} ; chaque client reçoit seulement les siennes`, ton: 'attire',
      geste: 'Préparer…', faire: () => fenDemandeMois(mois, qui) };
  }

  // La fenêtre : les clients et ce qui leur manque d'un côté, le mot commun et ce que recevra le premier de l'autre.
  function fenDemandeMois(depart, qui) {
    const MOIS = Array.from({ length: 6 }, (_, i) => K.addMonth(dernierMoisFini(), -i));
    const dansJours = n => { const j = new Date(`${K.today()}T00:00:00Z`); j.setUTCDate(j.getUTCDate() + n); return j.toISOString().slice(0, 10); };
    let mois = MOIS.includes(depart) ? depart : MOIS[0], lignes = [], ajour = [], etat = 'lecture', refusLu = '', envoi = false, vu = '', touche = false;
    const pieces = l => l.items.filter(y => y.coche && y.sorte !== 'livres');
    const choisis = () => lignes.filter(l => l.items.some(y => y.coche));
    modal(`<div class="tb-rel-t"><span class="cd-ic dm-ic">${icB('pieces', 18, 2)}</span><span><h2 id="dmo-t">${esc(nomDemandeMois(mois))}</h2><small>Chaque client reçoit seulement ce qui lui manque, dans sa conversation. ${info('msg.demandeMois')}</small></span><button type="button" class="tb-mc-x" data-close aria-label="Fermer">${CL_IC.croix}</button></div>
      <div class="dmo-corps">
        <div class="dmo-qui">
          <div class="dmo-champs"><label class="field"><span>Le mois</span><select id="dmo-mois">${MOIS.map(m => `<option value="${m}"${m === mois ? ' selected' : ''}>${esc(cap(K.monthLabel(m)))}</option>`).join('')}</select></label>
            <label class="field"><span>Pour le</span><input type="date" id="dmo-pour" value="${dansJours(2)}" min="${K.today()}"></label></div>
          <div class="dmo-liste" id="dmo-liste" role="group" aria-label="Les clients et ce qui leur manque"></div>
          <p class="pc-note" id="dmo-ajour" hidden></p></div>
        <div class="dmo-mot">
          <label class="field"><span>Le mot, le même pour tous</span><textarea class="pc-txt" id="dmo-txt" rows="4" maxlength="2000">${esc('Bonjour {client}, voici ce qu\'il me manque pour tenir votre comptabilité de {mois}.')}</textarea></label>
          <p class="pc-note">{client} devient le prénom de chacun, {mois} le mois demandé.</p>
          <div class="dm-apercu" id="dmo-apercu" aria-live="polite"></div></div></div>
      <div class="modal-actions"><span class="tb-rel-res" id="dmo-res" aria-live="polite"></span><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ok" disabled>Envoyer</button></div>`,
    (layer, close) => {
      $('.modal', layer).classList.add('tb-fen', 'cd-fen', 'cd-fen-xl');
      const parId = id => lignes.find(l => l.d.id === id);
      const dessinerListe = () => {
        const el = $('#dmo-liste', layer), haut = el.scrollTop;
        el.innerHTML = etat === 'lecture' ? '<p class="pc-note dmo-vide">Lecture des livres de tes clients…</p>'
          : etat === 'refus' ? `<p class="pc-note dmo-vide">Les livres ne se sont pas lus : ${esc(refusLu)} <button type="button" class="pc-lien" id="dmo-relire">Réessayer</button></p>`
          : !lignes.length ? `<p class="pc-note dmo-vide">${ajour.length ? `Rien ne manque pour ${esc(moisLong(mois))} : aucun message à envoyer.` : 'Aucun de tes clients n\'est concerné par ce mois.'}</p>`
          : lignes.map(l => {
            const n = l.items.filter(y => y.coche).length;
            return `<section class="dmo-c${n ? ' on' : ''}" data-dmo="${esc(l.d.id)}"><label class="dmo-ct"><input type="checkbox" data-dmo-c="${esc(l.d.id)}"${n ? ' checked' : ''}>${marqueD(l.d)}<span><b>${esc(l.d.name)}</b><small>${esc(l.attente || (n ? pl(n, 'chose à lui demander', 'choses à lui demander') : 'rien à lui redemander'))}</small></span></label>
              <div class="dmo-is">${l.items.map(y => `<label class="dmo-i"><input type="checkbox" data-dmo-i="${esc(y.cle)}"${y.coche ? ' checked' : ''}><span>${esc(y.texte)}${y.pourquoi ? `<small>${esc(y.pourquoi)}</small>` : ''}</span></label>`).join('')}</div></section>`;
          }).join('');
        typographie(el);
        el.scrollTop = haut;
        const aj = $('#dmo-ajour', layer);
        aj.hidden = !(ajour.length && lignes.length);
        aj.textContent = aj.hidden ? '' : `Rien ne manque à ${ajour.slice(0, 5).map(d => d.name).join(', ')}${ajour.length > 5 ? ` et ${pl(ajour.length - 5, 'autre')}` : ''} : pas de message pour ${ajour.length > 1 ? 'eux' : 'ce client'}.`;
        const rr = $('#dmo-relire', layer); if (rr) rr.onclick = () => { void lire(); };
        dessinerSuite();
      };
      const leMessage = l => K.messageDuMois($('#dmo-txt', layer).value, { prenom: l.d.contact ? K.prenomDuContact(l.d.contact) : '', mois, livres: l.items.some(y => y.sorte === 'livres' && y.coche), pieces: pieces(l).length });
      function dessinerSuite() {
        const cs = choisis(), n = cs.length, p = cs.reduce((s, l) => s + pieces(l).length, 0), pour = $('#dmo-pour', layer).value;
        const l = cs.find(x => x.d.id === vu) || cs[0], ap = $('#dmo-apercu', layer);
        ap.hidden = !l;
        if (l) {
          const ps = pieces(l);
          ap.innerHTML = `<span class="dm-apercu-t">Ce ${esc(KC.queNom((l.d.contact && K.prenomDuContact(l.d.contact)) || l.d.name))} recevra</span><p class="dmo-msg">${esc(leMessage(l))}</p>${ps.map(y => `<div class="dm-carte">${icB('pieces', 16, 2)}<span><b>Pièce demandée</b><span>${esc(y.texte)}</span>${pour ? `<small>pour le ${esc(jjmm(pour))}</small>` : ''}</span></div>`).join('')}`;
          typographie(ap);
        }
        $('#dmo-res', layer).textContent = etat !== 'lu' ? '' : !n ? (lignes.length ? 'Coche les clients à qui écrire.' : '') : `${pl(n, 'client')}${p ? ` · ${pl(p, 'pièce demandée', 'pièces demandées')}` : ''}`;
        const ok = $('#ok', layer);
        if (envoi) return;
        ok.disabled = !n; ok.textContent = n > 1 ? `Envoyer aux ${n} clients` : 'Envoyer au client';
      }
      const lire = async () => {
        const pourCe = mois;
        etat = 'lecture'; lignes = []; ajour = []; dessinerListe();
        try {
          const lu = await api.manques(pourCe);
          if (!comptesBarre.piecesLues) await relirePieces();
          if (pourCe !== mois || !layer.isConnected) return;
          ({ lignes, ajour } = chezQui(qui, () => lignesDemandeMois(mois, lu))); etat = 'lu';
        } catch (e) { if (pourCe !== mois) return; etat = 'refus'; refusLu = plainError(e); }
        dessinerListe();
      };
      $('#dmo-mois', layer).onchange = e => { mois = e.target.value; vu = ''; $('#dmo-t', layer).textContent = nomDemandeMois(mois); void lire(); };
      $('#dmo-pour', layer).onchange = dessinerSuite;
      $('#dmo-txt', layer).addEventListener('input', () => { touche = true; dessinerSuite(); });
      $('#dmo-liste', layer).addEventListener('change', e => {
        const c = e.target.closest('input[type="checkbox"]'); if (!c || envoi) return;
        const l = parId(c.closest('[data-dmo]').dataset.dmo); if (!l) return;
        touche = true; vu = l.d.id;
        const cle = c.dataset.dmoI;
        // Cocher le client reprend ce que SkanFact proposait pour lui ; s'il ne proposait rien (tout est déjà demandé), tout.
        if (cle) { l.items.find(y => y.cle === cle).coche = c.checked; l.decoches[c.checked ? 'delete' : 'add'](cle); }
        else l.items.forEach((y, i) => { y.coche = c.checked && (l.proposes.length ? l.proposes.includes(y.cle) : i < K.PIECES_PAR_ENVOI); });
        if (pieces(l).length > K.PIECES_PAR_ENVOI) { l.items.find(y => y.cle === cle).coche = false; toast(`Un message porte ${K.PIECES_PAR_ENVOI} pièces au plus : décoche-en une d'abord.`, 'error'); }
        dessinerListe();
        const meme = cle ? $$('[data-dmo-i]', $(`[data-dmo="${CSS.escape(l.d.id)}"]`, layer)).find(x => x.dataset.dmoI === cle) : $(`[data-dmo-c="${CSS.escape(l.d.id)}"]`, layer);
        if (meme) meme.focus({ preventScroll: true });
      });
      $('#ok', layer).onclick = async () => {
        const cs = choisis(), ok = $('#ok', layer), pour = $('#dmo-pour', layer).value || null;
        if (!cs.length || envoi) return;
        if (!$('#dmo-txt', layer).value.trim()) { refus($('#dmo-txt', layer), 'Écris le mot qui accompagne la demande.'); return; }
        if (cs.some(l => pieces(l).length) && !pour) { refus($('#dmo-pour', layer), 'Dis pour quand : sans date, la demande ne se relance pas.'); return; }
        envoi = true; ok.disabled = true;
        const partis = [], rates = [];
        for (const l of cs) {
          ok.textContent = cs.length > 1 ? `Envoi… ${partis.length + rates.length + 1} sur ${cs.length}` : 'Envoi…';
          try {
            await api.relancerDossier(l.d.id, leMessage(l), pieces(l).map(y => y.texte), pour);
            partis.push(l); laisserDeCote(l.d.id, mois, l);
            // La même dernière relance que partout (la fiche, les Relances, les Échéances). Le message est parti : une trace qui
            // ne s'écrit pas ne le fait pas renvoyer.
            try { S = await api.noteRelance(l.d.id, [mois], 'conversation', nomDemandeMois(mois)); } catch (_) { /* elle se renote à la main */ }
          } catch (e) { rates.push({ l, motif: plainError(e) }); }
        }
        envoi = false;
        oublierDemandeMois();
        await relirePieces();
        if (rates.length) {
          // Ceux qui sont partis sortent de la liste : renvoyer ne vise plus que les autres.
          lignes = lignes.filter(l => !partis.includes(l));
          for (const r of rates) r.l.attente = `pas parti : ${r.motif}`;
          dessinerListe();
          toast(`${partis.length ? `${pl(partis.length, 'message parti', 'messages partis')}, ` : ''}${rates.length} pas ${rates.length > 1 ? 'partis' : 'parti'} : réessaie.`, 'error');
          return;
        }
        touche = false; close(); render(); void lireDemandeMois();
        toast(partis.length > 1 ? `Demande envoyée à ${partis.length} clients, chacun dans sa conversation.` : `Demande envoyée à ${partis[0].d.name}, dans sa conversation.`);
      };
      void lire();
    }, null, { garde: () => touche && !envoi, perte: 'Aucun message n\'est parti : ce que tu as coché et écrit sera perdu.' });
  }

