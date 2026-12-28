  // ============================================================ COMPTABILITÉ › CABINET (1.390.459 ; docs/cabinet.md, « Chez l'entreprise »)
  //
  // Le dessin accepté par Skander le 28/12/2026 : qui tient le dossier, ce qu'il attend de toi, où il en est mois par mois, et ce que tu lui
  // confies. Ses questions se répondent dans la conversation, où elles vivent (1.191.0) : l'onglet en gardait un second tableau, et rien n'y
  // disait ce que le cabinet avait fait du mois. Un dossier pas encore confié, ou proposé, garde son panneau (pont.js, `dessinerMandat`).
  const CONFIE = [
    ['comptabilite', 'La comptabilité', 'Il tient tes écritures et valide tes mois.', 'pas confiée', 'Il ne valide pas tes mois.'],
    ['declarations', 'Les déclarations', 'La TVA et les retenues à la source.', 'pas confiées', 'C\'est toi qui les déposes.'],
    ['saisie_achats', 'La saisie des achats', 'Il saisit les factures que tu lui envoies.', 'pas confiée', 'C\'est toi qui la fais.'],
    ['paie', 'La paie', 'Il prépare les bulletins, et voit le salaire de chacun.', 'pas confiée', 'Il ne voit pas le salaire de chacun.']];
  const MOIS_DU_CABINET = 5;   // le mois en cours et les quatre d'avant ; le reste des douze d'un clic
  let mandatLu = null, livresParMois = null, cabinetTout = false;

  // Le mandat, puis ses livres : lus au serveur, au plus toutes les trente secondes. Ce qu'on savait reste à l'écran le temps de la réponse,
  // et la page ne se redessine que si la réponse a changé.
  function lireLeMandat(quandLu) {
    const cab = messagerieVue ? messagerieVue.cabinet || '' : null;
    if (mandatLu && (mandatLu.enCours || (mandatLu.cab === cab && Date.now() - mandatLu.lu < 30000))) return mandatLu;
    const avant = mandatLu;
    mandatLu = { ...(avant || {}), cab, lu: Date.now(), enCours: true };
    void bridge.mandat.lire().then(m => ({ m: m || null }), e => ({ m: avant ? avant.m : undefined, refus: plainError(e) })).then(r => {
      mandatLu = { ...r, cab, lu: Date.now() };
      if (!avant || JSON.stringify([avant.m, avant.refus]) !== JSON.stringify([r.m, r.refus])) quandLu();
    });
    return mandatLu;
  }
  function lireSesLivres(m, quandLu) {
    const P = m.perimetre || [], compta = P.includes('comptabilite'), decl = P.includes('declarations');
    if (!compta && !decl) return null;
    const auj = C.today(), du = `${C.addDays(`${auj.slice(0, 7)}-01`, -330).slice(0, 7)}-01`, cle = `${m.id}|${P.join()}|${du}`, avant = livresParMois && livresParMois.cle === cle ? livresParMois : null;
    if (avant && (avant.enCours || Date.now() - avant.lu < 30000)) return avant;
    livresParMois = { ...(avant || {}), cle, lu: Date.now(), enCours: true };
    const annees = [...new Set([du.slice(0, 4), auj.slice(0, 4)])];
    void Promise.all([compta ? bridge.moisDuCabinet(du, auj) : null, ...(decl ? annees.map(a => bridge.livresDuCabinet(Number(a))) : [])]).then(([mois, ...L]) => {
      const neuf = { cle, lu: Date.now(), lus: true, mois, declarations: decl && L.every(Boolean) ? Object.fromEntries(annees.map((a, i) => [a, L[i].declarations])) : null };
      livresParMois = neuf;
      if (!avant || JSON.stringify([avant.mois, avant.declarations]) !== JSON.stringify([neuf.mois, neuf.declarations])) quandLu();
    });
    return livresParMois;
  }

  // Ce qu'il attend, dit une seule fois : la première de ses questions sans réponse, puis combien d'autres. Les questions se relisent au
  // retour sur la page, leur compte toutes les trente secondes : le plus grand des deux est le plus à jour.
  function ceQuilAttend() {
    const mv = messagerieVue || {}, ouvertes = (data.questionsCabinet || []).filter(x => x.statut !== 'close' && !repondue(x)), questions = Math.max(ouvertes.length, mv.questions || 0), n = questions + (mv.demandes || 0);
    if (!n || pageCachee('comptable')) return null;
    const q = ouvertes.sort((a, b) => String(a.pourLe || '9').localeCompare(String(b.pourLe || '9')) || Number(a.recueLe || 0) - Number(b.recueLe || 0))[0];
    // Un numéro de compte n'aide personne ici : une question sans autre mot dit seulement qu'elle attend.
    const objet = q && !/^\s*compte\b/i.test(String(q.objet || '')) ? q.objet : '', texte = q ? C.typoFr(String(q.texte || objet || 'une question à lire')).trim() : '', court = texte.length > 90 ? `${texte.slice(0, 88).trimEnd()}…` : texte;
    return { q, titre: `Ton cabinet attend ${[mv.demandes ? pl(mv.demandes, 'pièce') : '', questions ? pl(questions, 'réponse') : ''].filter(Boolean).join(' et ')} de toi`,
      dit: q ? `${q.piece && !texte.includes(q.piece) ? `Sur ${q.piece} : ` : ''}« ${court} »${q.pourLe ? `, pour le ${C.fmtDate(q.pourLe).slice(0, 5)}` : ''}${n > 1 ? `, et ${pl(n - 1, 'autre').replace(' ', '\u00a0')}` : ''}.` : phraseQuandCabinet(mv) || 'Dans votre conversation, avec le fichier qu\'il attend.' };
  }

  // Une case du tableau : un point de couleur, ce qu'on lit, et ce qui reste à faire dessous.
  const jourMois = iso => C.fmtDate(iso).slice(0, 5);
  const etatDuMois = (ton, quoi, dit, sous) => `<span class="dc-et ${ton}"><i></i><u>${quoi}</u><span>${h(dit)}${sous || ''}</span></span>`;
  function livresDuMois(x, lus) {
    const l = x.livres, e = (ton, dit) => etatDuMois(ton, 'Tes livres', dit);
    if (!l) return e('gris', lus ? 'Ne se lisent pas d\'ici' : '…');
    return { 'en-cours': () => e('gris', 'Mois en cours'), rien: () => e('gris', 'Rien d\'écrit'), 'a-valider': () => e('cours', `${pl(l.n, 'écriture')} à valider`), valides: () => e('ok', l.le ? `Validés le ${jourMois(l.le)}` : 'Validés') }[l.etat]();
  }
  function tvaDuMois(x, lus) {
    const t = x.tva, e = (ton, dit, sous) => etatDuMois(ton, 'Ta TVA', dit, sous);
    if (!t) return e('gris', lus ? 'Ne se lit pas d\'ici' : '…');
    const avant = t.limite ? `avant le ${jourMois(t.limite)}` : '';
    return { rien: () => e('gris', '—'), avant: () => e('gris', 'Avant ton cabinet'), 'par-toi': () => e('ok', 'Déposée par toi'), 'a-venir': () => e('gris', `À déposer ${avant}`), 'a-preparer': () => e('cours', `À préparer, à déposer ${avant}`), prete: () => e('att', `Prête, à déposer ${avant}`),
      retard: () => e('mal', `En retard : à déposer ${avant}`), deposee: () => e('ok', `Déposée le ${jourMois(t.le)}`, `${t.resteAVerser > 0.0005 ? `<small class="${t.limite < C.today() ? 'warn-text' : ''}">${h(C.money(t.resteAVerser, company().currency))} à verser</small>` : ''}${t.change ? '<small class="warn-text">tes pièces du mois ont changé depuis</small>' : ''}`) }[t.etat]();
  }
  function tableauDuCabinet(m, L) {
    const P = m.perimetre || [], compta = P.includes('comptabilite'), decl = P.includes('declarations'), lus = !!(L && L.lus);
    if (!L) return '';
    const R = C.suiviDuCabinet(data, company(), { mois: compta ? L.mois : null, declarations: decl ? L.declarations : null, debut: String(m.debut || '').slice(0, 10) }), vus = cabinetTout ? R : R.slice(0, MOIS_DU_CABINET);
    const A = [...new Set(vus.map(x => x.annee))].sort(), nom = x => `${x.label.charAt(0).toUpperCase()}${x.label.slice(1)}${A.length > 1 && x.annee !== A[A.length - 1] ? ` ${x.annee}` : ''}`;
    return `<section class="panel o3" id="dc-mois"><div class="dc-tete"><h2>Où en est ton cabinet ${info('cab.suivi')}</h2><span>${A.length > 1 ? A.join(' et ') : `Année ${A[0]}`}</span></div>
      <table class="dc-mois"><thead><tr><th>Mois</th>${compta ? '<th>Tes livres</th>' : ''}${decl ? '<th>Ta déclaration de TVA</th><th></th>' : ''}</tr></thead><tbody>
        ${vus.map(x => `<tr data-mois="${x.periode}"><td>${h(nom(x))}</td>${compta ? `<td>${livresDuMois(x, lus)}</td>` : ''}${decl ? `<td>${tvaDuMois(x, lus)}</td><td class="r">${x.tva && !['a-venir', 'rien'].includes(x.tva.etat) ? `<button type="button" class="dc-lien" data-dc-tva="${x.periode}" aria-label="Voir la TVA ${h(C.deLibelle(x.label))}">Voir la TVA</button>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table>
      ${R.length > MOIS_DU_CABINET ? `<button type="button" class="dc-lien dc-plus" id="dc-tout" aria-expanded="${cabinetTout}">${cabinetTout ? 'Voir moins de mois' : R.length - MOIS_DU_CABINET > 1 ? `Voir les ${R.length - MOIS_DU_CABINET} mois d'avant` : 'Voir le mois d\'avant'}</button>` : ''}</section>`;
  }

  function dessinerCabinet(hote, { redessiner, voirTva }) {
    // Une fenêtre ouverte (« Changer ») garde la page sous elle : la réponse du serveur se dessine quand elle se ferme.
    const refaire = () => { if (!hote.isConnected || comptaState.tab !== 'cabinet') return; if ($('#modal-root .modal')) setTimeout(refaire, 400); else redessiner(); };
    // Un dossier pas encore pris se relit à chaque retour ici : le cabinet a pu l'accepter pendant qu'on regardait ailleurs.
    if (mandatLu && mandatLu.vu && !(mandatLu.m && mandatLu.m.statut === 'actif')) mandatLu = null;
    const lu = lireLeMandat(refaire), m = lu.m;
    if (m === undefined && lu.enCours) { hote.innerHTML = '<p class="muted" id="cab-lecture" role="status">Un instant…</p>'; return; }
    if (!m || m.statut !== 'actif') {
      lu.vu = true;
      hote.innerHTML = `<div class="panel" id="p-cabinet-mandat"><h2>Ton cabinet comptable</h2><div id="cab-pair"></div>
        ${messagerieVue && messagerieVue.anciens && !pageCachee('comptable') ? '<p class="small muted mt" id="cab-anciens">Tes échanges avec ton cabinet d\'avant se relisent dans <a href="#/comptable">Mon comptable</a>.</p>' : ''}</div>`;
      void bridge.dessinerMandat($('#cab-pair', hote), false, () => { mandatLu = null; refaire(); }, m === undefined ? undefined : { m });
      return;
    }
    const proprio = !!bridge.droitsDossier().proprietaire, parler = !!bridge.messagerie && !pageCachee('comptable'), P = m.perimetre || [], nom = m.cabinet.nom || 'Ton cabinet', att = ceQuilAttend(), icone = lfIc('comptable', 17);
    hote.innerHTML = `<div class="dc"><div class="col">
        ${att ? `<div class="dc-attend o2" id="dc-attend"><span class="ic">${icone}</span><div class="tx"><b>${h(att.titre)}</b><span>${h(att.dit)}</span></div><button type="button" class="btn" id="dc-repondre">Répondre</button></div>` : ''}
        ${tableauDuCabinet(m, lireSesLivres(m, refaire))}
      </div><div class="col c2">
        <section class="panel o1" id="p-cabinet-mandat"><div class="dc-qui"><span class="av" aria-hidden="true">${h(C.initialesDe(nom))}</span><div><b>${h(nom)}</b><span>Relié à ton dossier depuis le ${h(C.fmtDate(String(m.debut || '').slice(0, 10)))}</span></div></div>
          ${parler ? `<button type="button" class="btn btn-primary dc-large" id="dc-ecrire">${icone} Écrire à mon comptable</button>` : ''}</section>
        <section class="panel o4" id="dc-confie"><div class="dc-tete"><h2>Ce que tu lui confies</h2>${proprio ? '<button type="button" class="dc-lien" id="mandat-changer">Changer</button>' : ''}</div>
          <ul class="dc-conf">${CONFIE.map(([k, l, oui, pas, non]) => (P.includes(k) ? `<li><span class="r">${lfIc('coche', 13, 3)}</span><div><b>${l}</b><span>${oui}</span></div></li>` : `<li><span class="r non" aria-hidden="true">–</span><div><b>${l} : ${pas}</b><span>${non}</span></div></li>`)).join('')}</ul>
          <p class="dc-pied">Il ne touche jamais à tes factures, à ta caisse ni à ton équipe.</p></section>
        ${proprio ? '<div class="dc-fin o5"><button type="button" class="dc-lien" id="mandat-arreter">Ne plus travailler avec ce cabinet…</button></div>' : ''}
      </div></div>`;
    // Après un geste, on relit d'abord ce que la messagerie sait du cabinet : l'onglet redessiné dit tout de suite où relire vos échanges.
    const apres = async () => { mandatLu = null; livresParMois = null; if (bridge.messagerie) await bridge.messagerie.attente().then(majMessagerie, () => {}); if (comptaState.tab === 'cabinet' && hote.isConnected) redessiner(); };
    const poser = (id, geste) => { const b = $(id, hote); if (b) b.onclick = geste; };
    poser('#dc-repondre', () => (att.q ? repondreA(att.q.id) : navigate('#/comptable')));
    poser('#dc-ecrire', () => navigate('#/comptable'));
    poser('#dc-tout', () => { cabinetTout = !cabinetTout; redessiner(); const b = $('#dc-tout'); if (b) b.focus({ preventScroll: true }); });
    poser('#mandat-changer', () => changerCeQueJeConfie(m, nom, apres));
    poser('#mandat-arreter', () => arreterMonCabinet(m, nom, apres));
    $$('[data-dc-tva]', hote).forEach(b => { b.onclick = () => voirTva(b.dataset.dcTva); });
  }

  function changerCeQueJeConfie(m, nom, apres) {
    const cle = L => L.slice().sort().join(), avant = cle(m.perimetre || []);
    modal(`<h2>Ce que tu confies à ${h(nom)}</h2>
      <div id="mandat-perimetre">${bridge.PERIMETRES.map(([k, l, d]) => `<label class="check dc-choix"><input type="checkbox" data-perimetre="${k}"${(m.perimetre || []).includes(k) ? ' checked' : ''}><span>${h(l)}<small>${h(d.charAt(0).toUpperCase() + d.slice(1))}</small></span></label>`).join('')}</div>
      <p class="small muted mt">Ce que tu retires, ton cabinet ne le voit plus dès que tu enregistres ; ce que tu ajoutes, il le voit aussitôt. Ce qu'il a déjà validé reste validé. Un message le lui dit dans votre conversation.</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="mandat-perim-ok" disabled>Enregistrer</button></div>`, (root, close) => {
      const ok = $('#mandat-perim-ok', root), lire = () => $$('[data-perimetre]', root).filter(x => x.checked).map(x => x.dataset.perimetre);
      $('#mandat-perimetre', root).onchange = () => { ok.disabled = cle(lire()) === avant; };
      ok.onclick = async () => {
        const p = lire(); if (!p.length) return refus($('[data-perimetre]', root), 'Coche au moins une chose : pour ne plus rien lui confier, choisis « Ne plus travailler avec ce cabinet ».');
        ok.disabled = true;
        try { await bridge.mandat.changer(p); } catch (e) { ok.disabled = false; toast(plainError(e), true); return; }
        close(); toast('C\'est changé : ton cabinet le lit dans votre conversation'); apres();
      };
    });
  }
  // Arrêter se demande : le cabinet ne verra plus les livres, ni ce qu'il n'a pas encore classé.
  async function arreterMonCabinet(m, nom, apres) {
    const confie = CONFIE.filter(([k]) => (m.perimetre || []).includes(k)).map(([, l]) => l.toLowerCase());
    if (!await confirmDialog(`${nom} ne verra plus tes livres à partir d'aujourd'hui${confie.length ? `, et ne fera plus ce que tu lui confiais (${confie.join(', ')})` : ''}.\nLes pièces que tu lui as envoyées et qu'il n'a pas encore classées, il ne les verra plus : garde-les pour ton prochain cabinet.\nCe qu'il a déjà validé reste validé, votre conversation reste lisible, et un message le lui dit.`,
      'Arrêter', true, { titre: `Ne plus travailler avec ${nom} ?`, annuler: 'Garder mon cabinet', prudent: true })) return;
    try { await bridge.mandat.arreter(); } catch (e) { toast(plainError(e), true); return; }
    toast(`${nom} ne tient plus ton dossier`); apres();
  }
