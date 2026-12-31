  // ---------- « Montre cette page à ton comptable » (Skander, 23/12/2026) ----------
  //
  // Ce qui est incertain (fiscal, social) s'écrit « À VÉRIFIER » dans nos textes, et l'écran le montrait à chaque phrase : six fois
  // sur le calendrier fiscal, trois fois sur la paie. À cette dose, le gérant lit « ils ne sont pas sûrs de leur logiciel » au moment
  // de payer un impôt. La mention RESTE dans le code, à l'endroit de ce qu'on ne sait pas ; l'écran la retire et dit UNE phrase au
  // bas de la page, avec le bouton pour l'envoyer au comptable quand il est relié. Le Cabinet ne change pas : c'est lui qui lit.
  // La mention d'un de nos textes s'écrit `À VÉRIFIER\u2060` (le signe qui suit ne se voit pas) : la même phrase écrite par le
  // comptable dans un message, ou par le gérant dans une note, n'est jamais touchée. Un seul observateur, comme la typographie.
  const MENTION = C.MENTION_VERIFIER;
  const ATTRS_MENTION = ['title', 'data-tip', 'aria-label', 'placeholder'];
  const SEL_MENTION = ATTRS_MENTION.map(a => `[${a}*="${MENTION}"]`).join(', ');
  const videe = e => !e.textContent.trim() && !e.querySelector('svg, img, input, button, select, textarea, canvas');
  // Le texte qui vient juste après un mot, sur la même ligne ; `colle` : la phrase continue (et ne commence pas une autre case).
  function texteApres(n) {
    let x = n;
    for (;;) {
      while (!x.nextSibling) { x = x.parentElement; if (!x || !x.matches('em, b, strong, i, span, small')) return null; }
      x = x.nextSibling;
      if (x.nodeType === 3 && x.nodeValue.trim()) return { noeud: x, colle: true };
      const t = x.nodeType === 1 && document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
      while (t && t.nextNode()) if (t.currentNode.nodeValue.trim()) return { noeud: t.currentNode, colle: false };
    }
  }
  function sansMentions(racine) {
    const noeuds = [];
    if (racine.nodeType === 3) noeuds.push(racine);
    else if (racine.nodeType === 1) { const it = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT); while (it.nextNode()) noeuds.push(it.currentNode); }
    let faite = false;
    noeuds.forEach(n => {
      const ou = n.parentElement;
      if (!n.nodeValue.includes(MENTION) || !ou || ou.closest('textarea, script, style')) return;
      faite = true;
      ou.dataset.mention = '';
      // (1.390.511) La phrase commencée avant elle (« … reste continue — <em>À VÉRIFIER avec ton comptable</em>. Une fois… ») se lit entière : retirée seule, la
      // mention laissait un tiret en l'air, ou une question sans réponse (« Qui doit retenir et à quel taux : »).
      const dit = ou.previousSibling, z = ou.nextSibling, fin = z && z.nodeType === 3 ? z : null;
      if (dit && dit.nodeType === 3 && /[—–;:,]\s*$/.test(dit.nodeValue) && ou.childNodes.length === 1 && n.nodeValue.trimStart().startsWith(MENTION)) {
        dit.nodeValue = C.sansMention(dit.nodeValue + n.nodeValue + (fin ? fin.nodeValue : '')).texte; n.nodeValue = ''; if (fin) fin.nodeValue = '';
      }
      const r = C.sansMention(n.nodeValue), apres = r.suite ? texteApres(n) : null;
      n.nodeValue = r.texte;
      if (apres) {
        const t = apres.noeud, avant = n.previousSibling || ou.previousSibling;
        // « (<em>À VÉRIFIER avec ton comptable</em>). » : la parenthèse part avec ce qu'elle entourait.
        if (avant && avant.nodeType === 3 && /\($/.test(avant.nodeValue) && /^\s*\)/.test(t.nodeValue)) { avant.nodeValue = avant.nodeValue.replace(/\s*\($/, ''); t.nodeValue = t.nodeValue.replace(/^\s*\)/, ''); }
        else t.nodeValue = apres.colle ? C.apresMention(t.nodeValue, r.suite) : C.apresMention(t.nodeValue, 'majuscule');
      }
      // Ce qui ne portait que la mention s'efface ; une case de tableau garde un tiret.
      for (let e = ou; e && e !== racine.parentElement && e.id !== 'view' && videe(e); e = e.parentElement) {
        if (/^T[DH]$/.test(e.tagName)) { e.textContent = '—'; break; }
        e.hidden = true; e.dataset.mention = '';
      }
    });
    if (racine.nodeType === 1) [racine, ...racine.querySelectorAll(SEL_MENTION)].forEach(e => ATTRS_MENTION.forEach(a => {
      const v = e.getAttribute(a); if (v && v.includes(MENTION)) e.setAttribute(a, C.sansMention(v).texte.trim());
    }));
    return faite;
  }
  // (1.390.441) « avant de déposer » ne se dit que là où une déclaration se prépare : au Stock ou dans les Réglages, rien ne se dépose. (1.390.463) Ni dans
  // les livres de la Comptabilité : un résultat, un journal ou une clôture se montrent, ils ne se déposent pas. (1.390.464) À la Paie, seulement sur
  // « Déclarer » : un pointage, un congé ou un taux ne se déposent pas non plus.
  const seDepose = () => { const page = routeOf(location.hash); return page === 'paie' ? !!$('#dc-verses') : page === 'compta' && ['mois', 'calendrier', 'tva'].includes(comptaState.tab); };
  const phraseDuComptable = () => `Montre cette page à ton comptable${seDepose() ? ' avant de déposer' : ''}.`;
  function phraseComptable() {
    const v = $('#view'); if (!v) return;
    // Les Réglages gardent toutes leurs pages, une seule montrée : c'est elle qui compte, et la phrase se range dans sa colonne
    // (posée sous le tout, elle passait derrière le menu). Ce que la mention seule a vidé est caché par nous (`data-mention`).
    const bas = $('.rg-page', v) || v, veut = $$('[data-mention]', v).some(e => !e.closest('[hidden]:not([data-mention])')), bouton = peutEcrireAuCabinet() && !/^(aide|guide)$/.test(routeOf(location.hash));
    let p = $('#montrer-comptable');
    if (!veut) { if (p) p.remove(); return; }
    if (p && p.dataset.bouton === String(bouton) && $('span', p).textContent === phraseDuComptable()) { if (p.parentElement !== bas || p.nextElementSibling) bas.appendChild(p); return; }
    if (!p) { p = document.createElement('p'); p.id = 'montrer-comptable'; bas.appendChild(p); }
    p.dataset.bouton = String(bouton);
    p.innerHTML = `${lfIc('aide', 15)}<span>${phraseDuComptable()}</span>${bouton ? '<button type="button" class="btn btn-sm">La lui envoyer</button>' : ''}`;
    const b = $('button', p);
    if (b) b.onclick = () => {
      const lire = s => { const e = $(s, v); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
      const titre = [lire('h1'), lire('#c-livres:not([hidden]) .active') || lire('.tabs .active, .choix-t .on, [role="tab"][aria-selected="true"]').replace(/\s*\d+$/, '')].filter(Boolean).join(' › ');
      ecrireAuComptable(`Bonjour, peux-tu regarder ma page « ${titre} »${seDepose() ? ' avant que je dépose' : ''} ?`);
    };
  }
  if (window.MutationObserver) {
    new MutationObserver(recs => {
      recs.forEach(r => r.addedNodes.forEach(n => {
        if (!sansMentions(n) || n.nodeType !== 1) return;
        // Une fenêtre qui s'ouvre avec la mention dit la phrase au-dessus de ses boutons, dès l'ouverture (rien ne pousse ensuite).
        const m = n.matches('.modal-bg') ? $('.modal', n) : null, bas = m && $$('.modal-actions', m).pop();
        if (m) { const p = document.createElement('p'); p.className = 'small muted verif-fenetre'; p.textContent = phraseDuComptable(); if (bas) bas.before(p); else m.appendChild(p); }
      }));
      phraseComptable();
    }).observe(document.body, { childList: true, subtree: true });
  }

