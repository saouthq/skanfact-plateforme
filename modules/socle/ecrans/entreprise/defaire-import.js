// « Revenir sur un import » (1.390.500, demande de Skander du 30/12/2026 ; docs/revenir-sur-un-import.md). Un import mal parti laissait deux cent cinquante articles à supprimer un par
// un. Cette fenêtre montre ce qui est entré d'un coup, retire ce qu'on coche, garde ce qui sert déjà ailleurs en disant où, et remet tout avec « Annuler ».
// En haut, le calcul (sans écran : les essais le jouent dans Node) ; en bas, la fenêtre. Chargé au premier geste : rien n'en pèse à l'ouverture.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanDefaire = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // ---------- retrouver ce qui est entré d'un coup ----------
  // Ce qu'un import peut créer, dans l'ordre où une phrase le compte.
  const LISTES = ['purchases', 'catalog', 'suppliers', 'clients', 'ventesAvant', 'achatsAvant', 'assets', 'employees', 'depots'], PIECES = ['purchases', 'ventesAvant', 'achatsAvant'];
  const MOTS = { purchases: ['achat', 'achats'], catalog: ['article', 'articles'], suppliers: ['fournisseur', 'fournisseurs'], clients: ['client', 'clients'], employees: ['salarié', 'salariés'], depots: ['dépôt', 'dépôts'], assets: ['bien', 'biens'],
    ventesAvant: ['facture de client d\'avant SkanFact', 'factures de clients d\'avant SkanFact'], achatsAvant: ['facture de fournisseur d\'avant SkanFact', 'factures de fournisseurs d\'avant SkanFact'] };
  // Trois fiches nées à moins d'une seconde l'une de l'autre : personne ne tape si vite. Un achat de vingt lignes et plus se propose aussi, pendant deux mois : une facture
  // importée n'est qu'une pièce, et rien ne la distingue d'une facture tapée.
  const ECART = 1000, ASSEZ = 3, LIGNES = 20, RECENT = 60 * 864e5;
  // L'identifiant d'une fiche commence par l'instant où elle est née (`uid`, core-1.js) : un import déjà fait se retrouve sans avoir laissé de trace. 0 : un identifiant d'ailleurs.
  function ne(id, maintenant) {
    const m = /^([0-9a-z]{8})[0-9a-z]{1,6}$/.exec(String(id || '')), t = m ? parseInt(m[1], 36) : 0;
    return t > 1577836800000 && t <= (maintenant || Date.now()) + 864e5 ? t : 0;
  }
  const fiche = (liste, objet) => ({ liste, id: objet.id, objet });
  const seul = (p, maintenant) => ({ le: Number(p.createdAt) || ne(p.id, maintenant), fiches: [fiche('purchases', p)] });
  // Ce qui peut se retirer, le plus récent d'abord : `{ le, fiches }`. `o.peut(liste)` : ce que la personne a le droit d'écrire.
  function entrees(data, o) {
    const maintenant = (o && o.maintenant) || Date.now(), peut = (o && o.peut) || (() => true), nees = [];
    // L'exemple se quitte d'un geste, et les exemples de l'assistant de départ se retirent dans le catalogue : ce ne sont pas des imports.
    if (C.estDemo(data)) return [];
    LISTES.filter(peut).forEach(l => (data[l] || []).forEach(x => { const t = x && !x.fromSetup ? ne(x.id, maintenant) : 0; if (t) nees.push({ t, f: fiche(l, x) }); }));
    nees.sort((a, b) => a.t - b.t);
    const lots = [];
    nees.forEach(({ t, f }) => { const g = lots[lots.length - 1]; if (g && t - g.fin <= ECART) { g.fin = t; g.fiches.push(f); } else lots.push({ le: t, fin: t, fiches: [f] }); });
    const rangees = lots.filter(g => g.fiches.length >= ASSEZ).map(g => ({ le: g.le, fiches: g.fiches })), dedans = new Set(rangees.flatMap(r => r.fiches.map(f => f.id)));
    if (peut('purchases')) (data.purchases || []).forEach(p => {
      const r = !dedans.has(p.id) && (p.lines || []).length >= LIGNES ? seul(p, maintenant) : null;
      if (r && maintenant - r.le < RECENT) rangees.push(r);
    });
    return rangees.sort((a, b) => b.le - a.le);
  }

  // ---------- ce qui sert ailleurs ----------
  // Tout ce qui cite une de ces fiches, où que ce soit dans le dossier. Un identifiant est unique : le lire partout, en valeur comme en clé, n'oublie aucune liste, pas même celle
  // qu'on ajoutera demain. Une ligne sans article en désigne un par son nom (`itemOfLine`, core-1.js) : elle compte aussi.
  // Les versions écartées d'un conflit (`conflictArchive`) ne servent plus à rien : elles ne retiennent personne.
  const nomDeLigne = v => String(v || '').trim().toLowerCase();
  function citations(data, ids) {
    const par = new Map(), noms = new Map();
    const noter = (id, liste, objet) => { if (!par.has(id)) par.set(id, new Map()); par.get(id).set(objet || liste, { liste, objet }); };
    (data.catalog || []).forEach(c => { const n = ids.has(c.id) && nomDeLigne(c.label); if (n) noms.set(n, (noms.get(n) || []).concat([c.id])); });
    const lire = (v, liste, objet) => {
      if (typeof v === 'string') { if (ids.has(v) && !(objet && objet.id === v)) noter(v, liste, objet); return; }
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(x => lire(x, liste, objet)); return; }
      Object.keys(v).forEach(k => {
        if (ids.has(k)) noter(k, liste, objet);
        if (k === 'lines' && Array.isArray(v[k])) v[k].forEach(l => { if (l && !l.itemId) (noms.get(nomDeLigne(l.label)) || []).forEach(id => noter(id, liste, objet)); });
        lire(v[k], liste, objet);
      });
    };
    Object.keys(data).filter(l => l !== 'conflictArchive').forEach(l => { if (Array.isArray(data[l])) data[l].forEach(x => lire(x, l, x)); else lire(data[l], l, null); });
    return par;
  }
  // Un règlement entré avec sa pièce part avec elle. Noté depuis, pointé au relevé ou parti dans un ordre de virement, c'est de l'argent : il la retient.
  const regle = (x, r) => { const a = ne(x.id), b = ne(r.id); return !!(r.reconciled || r.ordre) || !a || !b || Math.abs(a - b) > ECART; };
  // Ce qui ne se retire pas, même si rien ne le cite. `o.validee(date)` : la période que le cabinet a validée.
  function refus({ liste, objet: x }, data, o) {
    const regles = PIECES.includes(liste) ? (x.payments || []).filter(r => regle(x, r)).length : 0;
    if (regles) return regles > 1 ? 'des règlements y sont notés' : 'un règlement y est noté';
    if (liste === 'purchases') return C.isClosedDate(data, x.date) ? 'son mois est clôturé' : o && o.validee && o.validee(x.date) ? 'ton cabinet a validé son mois' : '';
    if (liste === 'receptions') return x.status === 'validée' && C.isClosedDate(data, x.date) ? 'son mois est clôturé' : '';
    if (liste === 'stockAdjustments') return C.isClosedDate(data, x.date) ? DEPART_CLOS : '';
    // (1.390.515) Un bien repris d'un tableau : la règle de sa fiche. Entré dans un mois clôturé, il ne bouge plus ; sorti du patrimoine, sa sortie est dans les comptes.
    if (liste === 'assets') return C.isClosedDate(data, C.entreeDuBien(x)) ? 'il est entré dans un mois clôturé' : o && o.validee && o.validee(C.entreeDuBien(x)) ? 'ton cabinet a validé son mois' : x.disposal ? 'sa sortie est notée' : '';
    return liste === 'catalog' && Number(x.initialQty) && C.isClosedDate(data, x.initialDate) ? DEPART_CLOS : '';
  }
  const DEPART_CLOS = 'son stock de départ est dans un mois clôturé';
  const PAR = { supplierOrders: 'sur une commande à un fournisseur', receptions: 'sur une réception', recurring: 'sur un contrat', templates: 'dans un modèle de document', projects: 'sur une affaire',
    priceLists: 'dans une liste de prix ou une promotion', stockAdjustments: 'son stock a été compté ou corrigé', serials: 'sur un numéro de série', bonsSortie: 'sur un bon de sortie', aVerifier: 'sur une facture à vérifier',
    payslips: 'sur un bulletin de paie', leaves: 'sur un congé', advances: 'sur une avance', timesheets: 'dans le pointage', ventesAvant: 'sur une facture d\'avant SkanFact', achatsAvant: 'sur une facture d\'avant SkanFact', assets: 'un bien en tient sa fiche, dans Immobilisations' };
  // « l'achat YT-88 », « la dépense du 12/11/2026 » : une pièce d'achat, dans une phrase.
  const laPiece = p => `${{ avoir: 'l\'avoir', depense: 'la dépense', acompte: 'l\'acompte' }[p.kind] || 'l\'achat'} ${String(p.number || '').trim() || `du ${C.fmtDate(p.date || '')}`}`;
  function ouCa(f, { liste, objet: x }) {
    if (x && liste === 'documents') return x.number ? `sur ${x.number}` : 'sur une pièce en brouillon';
    if (x && liste === 'purchases') return f.liste === 'purchases' ? `${laPiece(x)} y est rattaché${x.kind === 'depense' ? 'e' : ''}` : `sur ${laPiece(x)}`;
    if (x && liste === 'catalog') return f.liste === 'depots' ? `le stock de départ de « ${x.label} » y est` : `dans « ${x.label} »`;
    if (x && liste === 'stockAdjustments' && f.liste === 'depots') return 'des mouvements de stock y sont notés';
    if (x && liste === 'stockAdjustments' && x.source === 'depart') return DEPART_CLOS;
    return PAR[liste] || 'ailleurs dans ton dossier';
  }
  // (1.390.508) Un achat en route part avec ses arrivées : elles ne viennent que de lui, et le retenaient.
  // (1.390.514) Un article part avec ses stocks de départ, un par dépôt : c'est l'import qui les a posés.
  const avecArrivees = (data, fiches) => {
    const ids = new Set(fiches.map(f => f.id));
    return fiches.concat((data.receptions || []).filter(r => r.achat && ids.has(r.achat) && !ids.has(r.id)).map(r => fiche('receptions', r)),
      (data.stockAdjustments || []).filter(m => m.source === 'depart' && ids.has(m.itemId) && !ids.has(m.id)).map(m => fiche('stockAdjustments', m)));
  };
  // Ce qui part et ce qui reste, si l'on retire ces fiches-là. Une fiche qui reste retient ce qu'elle cite : un achat réglé garde ses articles.
  function prevoir(data, choisies, o) {
    const fiches = avecArrivees(data, choisies);
    const ids = new Set(fiches.map(f => f.id)), restent = new Map();
    fiches.forEach(f => { const r = refus(f, data, o); if (r) restent.set(f.id, { raison: r }); });
    const cites = citations(data, ids), tient = c => !c.objet || !ids.has(c.objet.id) || restent.has(c.objet.id);
    for (let bouge = true; bouge;) {
      bouge = false;
      fiches.forEach(f => {
        const par = restent.has(f.id) || !cites.has(f.id) ? [] : [...cites.get(f.id).values()].filter(tient);
        if (par.length) { restent.set(f.id, { raison: ouCa(f, par[0]), par }); bouge = true; }
      });
    }
    return { partent: fiches.filter(f => !restent.has(f.id)), restent: fiches.filter(f => restent.has(f.id)).map(f => ({ ...f, ...restent.get(f.id) })) };
  }
  // Les achats qui, retirés eux aussi, laisseraient partir des fiches retenues : `[{ achat, fiches }]`. Un achat réglé ou d'un mois clôturé n'en est pas un.
  function quiRetient(data, plan, o) {
    const par = new Map();
    plan.restent.forEach(f => { if (f.par && f.par.every(c => c.liste === 'purchases' && c.objet && !refus(fiche('purchases', c.objet), data, o))) f.par.forEach(c => par.set(c.objet, (par.get(c.objet) || []).concat([f]))); });
    return [...par].map(([achat, fiches]) => ({ achat, fiches })).sort((a, b) => b.fiches.length - a.fiches.length);
  }
  // Ce qui est entré avec un achat, d'un coup : les articles que ses lignes portent, et son fournisseur. « Supprimer » l'achat les laissait dans le dossier, à retirer un par un.
  function avecLui(data, p, o) {
    const L = p.lines || [], siens = new Set(L.map(l => l.itemId).filter(Boolean)), noms = new Set(L.filter(l => !l.itemId).map(l => nomDeLigne(l.label)));
    const aLui = f => (f.liste === 'catalog' ? siens.has(f.id) || noms.has(nomDeLigne(f.objet.label)) : f.liste === 'suppliers' && f.id === p.supplierId);
    return entrees(data, o).map(r => ({ le: r.le, fiches: r.fiches.filter(f => f.id !== p.id) }))
      .filter(r => r.fiches.length && r.fiches.every(aLui) && prevoir(data, [fiche('purchases', p)].concat(r.fiches), o).partent.length > 1);
  }
  // Retirer, et de quoi tout remettre à sa place. La marque de suppression part aussi sur les autres postes du dossier.
  function retirer(data, fiches) {
    const parListe = new Map();
    fiches.forEach(f => { parListe.set(f.liste, (parListe.get(f.liste) || new Set()).add(f.id)); C.trackDeletion(data, f.liste, f.id, nomDe(f)); });
    const places = [...parListe].map(([liste, ids]) => {
      const la = data[liste].map((x, i) => [i, x]).filter(([, x]) => ids.has(x.id));
      data[liste] = data[liste].filter(x => !ids.has(x.id));
      return [liste, la];
    });
    return d => {
      places.forEach(([liste, la]) => { const l = (d[liste] || []).slice(); la.forEach(([i, x]) => { if (!l.some(y => y.id === x.id)) l.splice(Math.min(i, l.length), 0, x); }); d[liste] = l; });
      const remis = new Set(fiches.map(f => f.id));
      d.deleted = (d.deleted || []).filter(m => !remis.has(m.id));
    };
  }

  // ---------- les mots ----------
  const enTete = s => s.charAt(0).toUpperCase() + s.slice(1);
  const nomDe = ({ liste, objet: x }) => (liste === 'purchases' ? enTete(laPiece(x)) : liste === 'receptions' ? `Son arrivée ${x.number || ''}`.trim() : String((liste === 'catalog' || liste === 'assets' ? x.label : PIECES.includes(liste) ? x.number : liste === 'depots' ? x.nom : x.name) || '').trim());
  // « 1 achat et 248 articles ». `mots.catalog` : les prestations d'un artisan.
  function compter(fiches, mots) {
    const M = { ...MOTS, ...mots };
    return C.liste(LISTES.map(l => [l, fiches.filter(f => f.liste === l).length]).filter(x => x[1]).map(([l, n]) => `${n.toLocaleString('fr-FR').replace(/\u202f/g, ' ')} ${M[l][n > 1 ? 1 : 0]}`));
  }
  // « retiré », « retirés », « retirées » : ce qui suit s'accorde avec ce qu'on a compté.
  const accord = (fiches, mots) => (fiches.every(f => f.liste === 'ventesAvant' || f.liste === 'achatsAvant' || (f.liste === 'catalog' && mots && mots.feminin)) ? 'e' : '') + (fiches.length > 1 ? 's' : '');
  // « aujourd'hui à 14:05 », « hier à 17:40 », « le 22/12/2026 à 09:30 ».
  function quand(ms, maintenant) {
    const d = new Date(ms), a = new Date(maintenant || Date.now()), jour = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((jour(a) - jour(d)) / 864e5), deux = x => String(x).padStart(2, '0');
    return `${n === 0 ? 'aujourd\'hui' : n === 1 ? 'hier' : `le ${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}`} à ${deux(d.getHours())}:${deux(d.getMinutes())}`;
  }

  // ---------- la fenêtre ----------
  const PREMIERES = 6, NOMMEES = 40;
  function ecrans(o) {
    const { h, $, $$, info, pl, modal, save, toast, toastUndo } = o, D = () => o.donnees();
    const regles = () => ({ peut: l => !o.enLecture(l), validee: d => o.periodeValidee(d) });
    const mots = () => { const M = o.motsCatalogue(); return { catalog: [M.un, M.des.toLowerCase()], feminin: M.un !== 'article' }; };
    // Ce que dit une rangée : ce qui est entré, et de quoi le reconnaître.
    const dire = r => {
      const p = r.fiches.length === 1 && r.fiches[0].liste === 'purchases' ? r.fiches[0].objet : null, noms = p ? [] : r.fiches.map(nomDe).filter(Boolean);
      return p ? [`${h(nomDe(r.fiches[0]))}${p.supplierId ? ` ${h(C.deNom(o.supplierName(p.supplierId)))}` : ''}`, `${pl((p.lines || []).length, 'ligne')}, ${h(C.money(C.purchaseTotals(p, o.company()).totalTTC, p.currency || o.company().currency))}`]
        : [h(compter(r.fiches, mots())), `${noms.slice(0, 3).map(x => h(x)).join(', ')}${noms.length > 3 ? '…' : ''}`];
    };
    // `R` : les rangées ; `coches` : celles qui le sont d'avance ; `verbe` : « Retirer », ou « Supprimer » quand on vient de là ; `apres(ids | null)` : ce qui se redessine, null quand tout revient.
    function fenetre({ R, coches, titre, texte, verbe, fermer, apres }) {
      let tout = [...coches].some(i => i >= PREMIERES);
      modal(`<h2>${titre}</h2>
        ${R.length ? `<p class="small muted">${texte}</p><div class="di-l" id="di-l" role="group" aria-label="Ce qui est entré"></div><div class="di-bilan" id="di-bilan" aria-live="polite"></div>`
          : '<p id="di-rien">Rien n\'est entré d\'un coup dans ton dossier : il n\'y a aucun import à reprendre.</p>'}
        <div class="modal-actions"><button class="btn" data-close>${fermer}</button>${R.length ? `<button type="button" class="btn btn-danger" id="di-ok" disabled>${verbe}</button>` : ''}</div>`, (root, close) => {
        if (!R.length) return;
        const zone = $('#di-l', root), bilan = $('#di-bilan', root), ok = $('#di-ok', root), choisies = () => [...coches].sort((a, b) => a - b).flatMap(i => R[i].fiches);
        const rangees = () => {
          const caches = R.length - PREMIERES;
          zone.innerHTML = R.map((r, i) => { if (!tout && i >= PREMIERES) return ''; const [quoi, detail] = dire(r);
            return `<label class="di-x"><input type="checkbox" data-di="${i}"${coches.has(i) ? ' checked' : ''}><span><b>${quoi}</b><small>${quand(r.le)} · ${detail}</small></span></label>`; }).join('')
            + (!tout && caches > 0 ? `<button type="button" class="btn-lien" id="di-plus">${caches > 1 ? `Voir les ${caches} plus anciens` : 'Voir le plus ancien'}</button>` : '');
          $$('[data-di]', zone).forEach(c => { c.onchange = () => { const i = Number(c.dataset.di); if (c.checked) coches.add(i); else coches.delete(i); compte(); }; });
          if ($('#di-plus', zone)) $('#di-plus', zone).onclick = () => { tout = true; rangees(); $(`[data-di="${PREMIERES}"]`, zone).focus(); };
        };
        const compte = () => {
          const plan = prevoir(D(), choisies(), regles()), aussi = quiRetient(D(), plan, regles()).slice(0, 2), dits = new Set(aussi.flatMap(x => x.fiches.map(f => f.id))), autres = plan.restent.filter(f => f.liste !== 'stockAdjustments' && !dits.has(f.id));   // un stock de départ : son article le dit
          ok.disabled = !plan.partent.length;
          ok.textContent = plan.partent.length ? `${verbe} ${compter(plan.partent, mots())}` : verbe;
          const liste = `<ul class="small">${autres.slice(0, NOMMEES).map(f => `<li>${h(nomDe(f) || 'Sans nom')} : ${h(f.raison)}</li>`).join('')}${autres.length > NOMMEES ? `<li>et ${autres.length - NOMMEES} autres</li>` : ''}</ul>`;
          const reste = `${h(compter(autres, mots()))} ${autres.length > 1 ? 'restent' : 'reste'}`;
          bilan.innerHTML = aussi.map(({ achat, fiches }) => `<p class="di-aussi"><span>${h(compter(fiches, mots()))} ${fiches.length > 1 ? 'servent' : 'sert'} à ${h(laPiece(achat))}, qui reste.</span><button type="button" class="btn btn-sm" data-di-aussi="${h(achat.id)}">Le retirer aussi</button></p>`).join('')
            + (!autres.length ? '' : autres.length > 3 ? `<details class="plus-details" id="di-restent"><summary>${reste} : voir pourquoi</summary>${liste}</details>` : `<div id="di-restent"><p class="small">${reste} :</p>${liste}</div>`);
          $$('[data-di-aussi]', bilan).forEach(b => { b.onclick = () => {
            const p = D().purchases.find(x => x.id === b.dataset.diAussi);
            if (!p) return compte();
            let i = R.findIndex(x => x.fiches.some(f => f.id === p.id));
            if (i < 0) i = R.push(seul(p)) - 1;
            coches.add(i); tout = tout || i >= PREMIERES; rangees(); compte(); $(`[data-di="${i}"]`, zone).focus();
          }; });
        };
        ok.onclick = () => {
          // Relu au moment du geste : un autre poste a pu s'en servir depuis que la fenêtre est ouverte.
          const la = new Set(choisies().map(f => f.id)), { partent } = prevoir(D(), LISTES.flatMap(l => (D()[l] || []).filter(x => la.has(x.id)).map(x => fiche(l, x))), regles());
          if (!partent.length) { compte(); return toast('Rien n\'est parti : ces fiches servent ailleurs maintenant.', true); }
          const remettre = retirer(D(), partent), dit = compter(partent, mots()), fin = accord(partent, mots());
          save(true); close();
          if (apres) apres(new Set(partent.map(f => f.id)));
          toastUndo(`${dit} retiré${fin}`, () => { remettre(D()); save(true); if (apres) apres(null); toast(`${dit} remis${fin.startsWith('e') ? fin : ''} en place`); }, '', 15000);
        };
        rangees(); compte();
      });
    }
    // `liste` : d'où l'on vient (« Importer mon catalogue » : 'catalog') ; le dernier import de cette liste est coché d'avance.
    async function revenir({ liste, apres } = {}) {
      await o.periodeLue();
      const R = entrees(D(), regles()), i = liste ? R.findIndex(r => r.fiches.some(f => f.liste === liste)) : -1;
      fenetre({ R, coches: new Set(i < 0 ? [] : [i]), titre: `Revenir sur un import ${info('imp.revenir')}`, verbe: 'Retirer', fermer: 'Fermer', apres,
        texte: 'Coche ce qui est mal entré : tout part d\'un coup, avec ce que tu y as changé depuis. Ce qui sert déjà ailleurs reste.' });
    }
    // « Supprimer » un achat dont l'import a créé des articles : ils partent avec lui, sauf décochés. `false` : il n'en a pas, la question ordinaire suffit.
    function supprimer(p, apres) {
      const siens = avecLui(D(), p, regles()), n = siens.flatMap(r => r.fiches);
      if (!n.length) return false;
      fenetre({ R: [seul(p)].concat(siens), coches: new Set([0].concat(siens.map((r, i) => i + 1))), titre: `Supprimer ${h(laPiece(p))} ?`, verbe: 'Supprimer', fermer: 'Annuler', apres,
        texte: `${h(compter(n, mots()))} ${n.length > 1 ? 'sont' : 'est'} entré${accord(n, mots())} avec cette pièce. Décoche ce que tu gardes.` });
      return true;
    }
    return { revenir, supprimer };
  }

  return { LISTES, ne, entrees, citations, prevoir, quiRetient, avecLui, retirer, compter, accord, quand, ecrans };
});
