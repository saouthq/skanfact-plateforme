// « Catalogue » (1.390.468 ; docs/catalogue.md) : ce que l'entreprise vend, ses modèles de documents, ses textes prédéfinis. Chargé à la demande.
//
// Les règles de l'écran :
//   1. la liste est celle des Clients et des Fournisseurs : chercher, montrer une partie, une ligne par article, le pied qui totalise ;
//   2. un article se reconnaît à son image, à son nom et à sa famille ; les familles sont celles de la caisse ;
//   3. le prix d'abord est celui qu'on annonce : TVA comprise là où il y a une caisse, hors taxes ailleurs ; l'autre est juste dessous ;
//   4. ce qui demande un geste (sans prix, vendu à perte, à recommander) se compte et se montre d'un clic, par la règle qui le liste ;
//   5. au téléphone, une ligne dit le nom, le prix et le stock ; le reste est sur la fiche.
window.SkanCatalogue = function (o) {
  const { $, $$, C, h, pl, pct, sPl, info, lbl, lfIc, field, company, modal, refus, toast, toastUndo, confirmDialog, formValues, deepCopy, forget, save, etatVide, paginate, pagerBar, bindPager,
    sortHead, applySort, bindSort, toggleSort, bindRowMenus, sansPerdreLaFrappe, apresFrappe, montantCompta, uniteHtml, stockDit, basDit, combo, bindCombo, choixArticles, frChiffre, lireChiffre,
    navigate, bridge, poserGuideMoi, enLecture, peutEcrireDossier, voitCouts, motsCatalogue, aLaCaisse, ttcAuComptoir, voitStock, catalogForm, imageForm, imageArticle, poserImages, lesIcones, snippetForm, importerTableau, archiverArticle, desarchiverArticle,
    chevron, onglets: ONGLETS, etat: S } = o;
  const data = () => o.donnees(), P = S.presta;

  // ---------- ce qu'une ligne dit d'un article ----------
  const tva = () => C.assujettiTVA(company());
  // L'entreprise vend au comptoir : ses prix s'annoncent TVA comprise. La même réponse pour toute l'équipe, que l'on voie la caisse ou non.
  const comptoir = () => tva() && C.moduleOn(data(), 'caisse');
  // Le prix TVA comprise : celui de sa tuile à la caisse, hors promotion. Un produit fabriqué porte la FODEC sur sa facture : son prix la compte.
  function ttcDe(c) {
    if (c.fodec === true && company().fodec === true) return C.computeTotals({ type: 'facture', applyStamp: false, currency: company().currency, lines: [{ qty: 1, unitPrice: Number(c.unitPrice) || 0, vatRate: c.vatRate, fodec: true }] }, company()).totalTTC;
    const p = C.prixAuComptoir(data(), c, company(), '', C.today());
    return p.avant == null ? p.ttc : p.avant;
  }
  // (1.387.66, ENTACHATS-5) Le coût d'un article suivi qui a du stock est son coût moyen, celui de sa fiche de stock.
  function lire(c) {
    const cout = voitCouts() ? C.coutDeLArticle(data(), c) : { cout: 0 }, prix = Number(c.unitPrice) || 0, marge = cout.cout > 0 && prix > 0 ? C.round3(prix - cout.cout) : null;
    return { c, prix, cout, marge, taux: marge === null ? null : Math.round(marge / prix * 1000) / 10, st: c.tracked ? C.stockOf(data(), c.id) : null };
  }
  const MONTRER = [['', 'Tous'], ['sansprix', 'Sans prix'], ['perte', 'À perte'], ['bas', 'À recommander'], ['exemples', 'Exemples'], ['archives', 'Archivés']];
  // « À recommander » est la liste des alertes du Stock, comptée par la même fonction.
  const passe = (x, f, bas) => (f === 'archives' ? !!x.c.archived : !x.c.archived && (f === 'sansprix' ? !(x.prix > 0) : f === 'perte' ? x.marge !== null && x.marge <= 0 : f === 'bas' ? bas.has(x.c.id) : f === 'exemples' ? !!x.c.fromSetup : true));
  const famille = c => String(c.famille || '').trim();
  const trouve = (x, q) => !q || C.correspondRecherche(`${x.c.label} ${x.c.description || ''} ${x.c.unit || ''} ${x.c.code || ''} ${x.c.famille || ''}`, q);
  const image = c => imageArticle(c, 'kt-img');

  // Une colonne qui n'a rien à dire (aucun coût, aucun article en stock : une entreprise de services) ne se montre pas.
  const COLONNES = a => [
    { key: 'label', label: motsCatalogue().un === 'article' ? 'Article' : 'Prestation', asc: true, val: x => String(x.c.label || '').toLowerCase() },
    { key: 'price', label: !tva() ? 'Prix' : comptoir() ? 'Prix TTC' : 'Prix HT', r: true, w: '15%', val: x => (comptoir() ? x.prix * (100 + (Number(x.c.vatRate) || 0)) : x.prix) },
    ...(a.cout ? [{ key: 'cost', label: 'Coût HT', r: true, w: '11%', val: x => x.cout.cout }, { key: 'margin', label: 'Marge', r: true, w: '11%', val: x => (x.marge === null ? -Infinity : x.marge) }] : []),
    ...(a.stock ? [{ key: 'stock', label: 'Stock', r: true, w: '14%', val: x => (x.st ? x.st.qty : -Infinity) }] : [])
  ];
  function prixDit(x) {
    const c = x.c, u = C.uniteDite(c.unit), par = u ? `<span class="dv"> / ${h(u)}</span>` : '';
    // (1.390.486) Un catalogue d'importateur naît sans prix : deux cents fois en orange, le mot ne montre plus rien. Le filtre « Sans prix » les compte.
    if (!(x.prix > 0)) return lus && lus.sansPrix ? '<span class="mu">sans prix</span>' : '<span class="manque">sans prix</span><small>à donner avant de le vendre</small>';
    // Chez une entreprise qui ne facture pas de TVA, un article à 19 % sort à 0 % sur ses pièces (10.14.0) : un seul prix, et le survol dit le taux de l'article.
    if (!tva()) return `<b${Number(c.vatRate) > 0 ? ` title="${h(`Taux de l'article : ${pct(c.vatRate)} %. Ton régime (${C.regimeOf(company()).court.toLowerCase()}) ne facture pas de TVA : tes pièces le portent à 0 %.`)}"` : ''}>${montantCompta(x.prix)}</b>${par}`;
    const t = `TVA ${pct(Number(c.vatRate) || 0)} %`;
    return comptoir() ? `<b>${montantCompta(ttcDe(c))}</b>${par}<small>${montantCompta(x.prix)} HT · ${t}</small>` : `<b>${montantCompta(x.prix)}</b>${par}<small>${montantCompta(ttcDe(c))} TTC · ${t}</small>`;
  }
  const RIEN = '<span class="mu">—</span>';
  const coutDit = x => (x.cout.cout ? `<span${x.cout.source === 'moyen' ? ` title="Coût moyen de ce qui est en stock${x.cout.fiche && Math.abs(x.cout.fiche - x.cout.cout) > 0.0005 ? ` (coût saisi sur la fiche : ${h(C.money(x.cout.fiche, company().currency))})` : ''}"` : ''}>${montantCompta(x.cout.cout)}</span>` : RIEN);
  const margeDite = x => (x.marge === null ? RIEN : `<span class="${x.marge <= 0 ? 'manque' : ''}">${montantCompta(x.marge)}</span><small>${x.marge < 0 ? 'à perte' : `${pct(x.taux)} % du prix`}</small>`);
  function stockDuDit(x) {
    const c = x.c, st = x.st;
    if (C.estKit(c)) { const n = C.kitsPossibles(data(), c); return `<span class="${n ? '' : 'manque'}" data-kit-possibles><b>${pct(n)}</b> possible${sPl(n)}</span><small>kit de ${pl(C.composantsDe(data(), c).length, 'composant')}</small>`; }
    if (!st) return RIEN;
    const d = st.promis || c.parLot ? stockDit(c.id) : null;
    return `<span class="${st.negative || st.low ? 'manque' : ''}"><b>${pct(st.qty)}</b>${uniteHtml(st.qty, c.unit)}</span>${st.negative ? '<small class="manque">négatif</small>' : `${d && d.reste ? `<small data-dispo>${pct(d.disponible)} disponible${sPl(d.disponible)}</small>` : ''}${st.low ? `<small class="manque">${basDit(st, 'sous le seuil')}</small>` : ''}`}`;
  }
  function ligne(x, a) {
    const c = x.c, code = String(c.code || ''), sous = [famille(c), String(c.label).endsWith(' ' + code) ? '' : code, String(c.description || '').split('\n')[0]].filter(Boolean).map(h).join(' · ');
    return `<tr class="clickable" data-ouvrir="${h(c.id)}">
      <td class="cl k-nom"><span class="cl-i">${image(c)}<span><b>${h(c.label)}</b>${c.archived ? ` <span class="badge" title="Archivé le ${h(C.fmtDate(c.archived))} : il ne se vend plus">archivé</span>` : ''}${c.fromSetup ? ' <span class="badge" title="Proposée par l\'assistant : mets ton prix et enregistre-la pour qu\'elle devienne la tienne.">exemple</span>' : ''}${sous ? `<small>${sous}</small>` : ''}</span></span></td>
      <td class="r k-prix">${prixDit(x)}</td>${a.cout ? `<td class="r k-cout">${coutDit(x)}</td><td class="r k-marge">${margeDite(x)}</td>` : ''}${a.stock ? `<td class="r k-stock">${stockDuDit(x)}</td>` : ''}
      <td class="actions row-actions lf-act"><button type="button" class="row-menu-btn btn ico" data-rowmenu="${h(c.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Actions sur ${h(c.label)}">${lfIc('plus', 16)}</button></td></tr>`;
  }

  // ---------- les articles ----------
  // Ce que la page a lu du dossier. Chercher, trier, montrer une famille s'en servent sans relire les huit mille articles à chaque lettre ;
  // la page redessinée et une fiche enregistrée le relisent.
  let lus = null;
  function lireTout() {
    const tout = data().catalog.map(lire), vifs = tout.filter(x => !x.c.archived), muets = vifs.filter(x => !(x.prix > 0)).length;
    return { tout, sansPrix: muets > 10 && muets * 4 > vifs.length, memesNoms: enLecture('catalog') || S.tab !== 'presta' ? new Map() : C.nomsDistincts(vifs.map(x => x.c)), bas: new Set(voitStock() ? C.stockAlerts(data()).map(r => r.itemId) : []), a: { cout: voitCouts() && tout.some(x => x.cout.cout > 0), stock: tout.some(x => x.st || C.estKit(x.c)) } };
  }
  function articles() {
    const m = motsCatalogue(), { tout, bas, a } = lus || (lus = lireTout()), cols = COLONNES(a);
    const montrer = MONTRER.map(([k, n]) => [k, n, k ? tout.filter(x => passe(x, k, bas)).length : tout.filter(x => !x.c.archived).length]).filter(([k, , n]) => !k || n || P.f === k);
    const vue = tout.filter(x => passe(x, P.f, bas)), noms = new Map();
    vue.forEach(x => { const f = famille(x.c); noms.set(f, (noms.get(f) || 0) + 1); });
    if (P.fam !== null && !noms.has(P.fam)) P.fam = null;
    const rayons = [...noms].sort((a, b) => (a[0] === '') - (b[0] === '') || a[0].localeCompare(b[0], 'fr'));
    const L = applySort(vue.filter(x => (P.fam === null || famille(x.c) === P.fam) && trouve(x, P.q)), cols, P.sort);
    return { m, a, cols, tout, montrer, vue, rayons, L };
  }
  // Le pied porte sur toute la sélection, jamais sur la page affichée ; chaque total sous sa colonne.
  function pied({ m, a, L }) {
    const suivis = L.filter(x => x.st), valeur = C.round3(suivis.reduce((n, x) => n + Math.max(0, x.st.value), 0)), avec = L.filter(x => x.marge !== null), ventes = avec.reduce((n, x) => n + x.prix, 0);
    const taux = ventes > 0 ? Math.round(avec.reduce((n, x) => n + x.marge, 0) / ventes * 1000) / 10 : null;
    return `<tfoot><tr><td class="k-nom"><span class="pied-t"><b>${pl(L.length, m.un)}</b>${suivis.length ? `<span>${pl(suivis.length, m.suivi)} en stock</span>` : ''}</span></td><td class="k-prix"></td>
      ${a.cout ? `<td class="k-cout"></td><td class="r k-marge">${taux === null ? '' : `<b>${pct(taux)} %</b><small>en moyenne</small>`}</td>` : ''}${a.stock ? `<td class="r k-stock" data-pied="stock">${suivis.length && voitCouts() ? `<b>${montantCompta(valeur)}</b><small>valeur, au coût moyen</small>` : ''}</td>` : ''}<td class="lf-act"></td></tr></tfoot>`;
  }
  const dessinerArticles = () => { lus = null; montrerArticles(); compter(); };
  const montrerArticles = () => C.enLot(() => {
    const w = $('#list-wrap'); if (!w) return;
    etiquettes(); nomsRepetes();
    if (!data().catalog.length) {
      w.innerHTML = etatVide('Ce que tu vends, prêt à reprendre', [
        'Ce que tu vends — une prestation, un article — se crée une fois ici : son prix, sa TVA et son unité se reprennent ensuite d\'un clic sur tes devis et tes factures.',
        'Ta liste de prix est déjà dans un tableur ? Ouvre-la : toutes les lignes entrent d\'un coup.'],
      enLecture('catalog') ? [] : [['cat-vide-new', '+ Ajouter ' + motsCatalogue().unNom, true], ['cat-vide-imp', 'Importer depuis un tableur']]);
      if ($('#cat-vide-new', w)) $('#cat-vide-new', w).onclick = () => catalogForm(null, dessinerArticles);
      if ($('#cat-vide-imp', w)) $('#cat-vide-imp', w).onclick = () => importerTableau('catalogue', dessinerArticles);
      return;
    }
    const z = articles(), { m, a, cols, montrer, vue, rayons, L } = z, v = paginate(L, P), filtre = !!(P.f || P.q || P.fam !== null);
    w.innerHTML = `${montrer.length > 1 ? `<div class="t-puces">${montrer.slice(1).map(([k, n, nb]) => `<button type="button" class="t-puce${k === 'archives' || k === 'exemples' ? ' calme' : ''}" data-f="${k}" aria-pressed="${P.f === k}">${n} <b>${nb}</b></button>`).join('')}</div>` : ''}
      <div class="filtres"><label class="cherche">${lfIc('recherche', 16)}<input type="search" id="q" class="q" value="${h(P.q)}" placeholder="Nom ou référence…" autocomplete="off" aria-label="Chercher dans le catalogue"><kbd>/</kbd></label>
        ${montrer.length > 1 ? `<div class="segment petit" role="group" aria-label="Montrer">${montrer.map(([k, n, nb]) => `<button type="button" data-f="${k}" aria-pressed="${P.f === k}">${n}${k ? ` <span class="mu">${nb}</span>` : ''}</button>`).join('')}</div>` : ''}
        ${info('cat.colonnes').replace('class="i"', 'class="i i-b"').replace('>i</button>', `>${lfIc('aide', 16, 2)}</button>`)}
        <span class="f-note" id="f-note">${filtre ? `<b>${L.length}</b> sur ${pl(P.f === 'archives' ? vue.length : z.tout.filter(x => !x.c.archived).length, m.un)}` : `<b>${L.length}</b> ${L.length > 1 ? m.des.toLowerCase() : m.un}`}</span></div>
      ${rayons.length > 1 ? `<div class="pa-seg filtre" id="cat-familles-l" role="group" aria-label="Les familles"><button type="button" data-fam="*" aria-pressed="${P.fam === null}">Toutes les familles</button>${rayons.map(([f, n]) => `<button type="button" data-fam="=${h(f)}" aria-pressed="${P.fam === f}">${h(f || 'Sans famille')} <span class="mu">${n}</span></button>`).join('')}</div>` : ''}
      ${L.length ? `<div class="panel lf-tab scroll-x"><table class="list sortable lf-table kt-table" data-sans-cartes><thead>${sortHead(cols, P.sort, '<th class="row-actions-h" style="width:52px"><span class="vh">Actions</span></th>')}</thead><tbody>${v.rows.map(x => ligne(x, a)).join('')}</tbody>${pied(z)}</table>${pagerBar(v.pg, { noun: m.un, grandTotal: vue.length })}</div>`
    : `<div class="panel vide-f">${lfIc('recherche', 26, 1.6)}<b>${P.q ? `Rien ne correspond à « ${h(P.q)} »` : 'Rien ici pour l\'instant'}</b><span>La recherche lit le nom, la description, la référence et la famille.</span>${filtre ? '<button type="button" class="btn" id="reset-f">Tout revoir</button>' : ''}</div>`}`;
    const sans = enLecture('catalog') ? [] : sansImage();
    if (sans.length) {
      w.insertAdjacentHTML('beforeend', `<p class="kt-note" id="cat-sans-image">${sans.length > 1 ? `${pl(sans.length, m.un)} n'ont` : `1 ${m.un} n'a`} pas d'image. <button type="button" class="btn-lien">${sans.length > 1 ? 'Leur' : 'Lui'} proposer une icône…</button></p>`);
      $('#cat-sans-image button', w).onclick = () => void donnerDesIcones();
    }
    brancherArticles(w, z);
  });
  function brancherArticles(w, { cols, tout }) {
    const depart = () => { P.page = 1; P.cur = -1; }, de = id => (tout.find(x => x.c.id === id) || {}).c;
    $('#q', w).oninput = e => { P.q = e.target.value; depart(); const c = e.target; apresFrappe(() => sansPerdreLaFrappe(c, montrerArticles)); };
    $$('[data-f]', w).forEach(b => { b.onclick = () => { P.f = P.f === b.dataset.f ? '' : b.dataset.f; depart(); montrerArticles(); }; });
    $$('[data-fam]', w).forEach(b => { b.onclick = () => { const f = b.dataset.fam; P.fam = f === '*' || P.fam === f.slice(1) ? null : f.slice(1); depart(); montrerArticles(); }; });
    if ($('#reset-f', w)) $('#reset-f', w).onclick = () => { Object.assign(P, { q: '', f: '', fam: null }); depart(); montrerArticles(); };
    bindSort(w, k => { P.sort = toggleSort(P.sort, k, cols); depart(); montrerArticles(); });
    bindPager(w, P, montrerArticles, '#list-wrap');
    // La ligne s'ouvre au clic, comme celles des Clients, des Factures et des Achats (10.12.0).
    $$('tr[data-ouvrir]', w).forEach(tr => { tr.onclick = e => { if (e.target.closest('button, a, input, select, textarea, label')) return; const c = de(tr.dataset.ouvrir); if (c) catalogForm(c, dessinerArticles); }; });
    bindRowMenus(w, id => menu(de(id)), id => (de(id) || {}).label || '');
    void poserImages(w);
  }
  const menu = c => (!c ? [] : [
    { icon: 'modifier', label: `Modifier ${c.tracked ? 'l\'article' : motsCatalogue().le}`, hint: 'Prix, coût, TVA, unité, suivi en stock', run: () => catalogForm(c, dessinerArticles) },
    enLecture('catalog') ? null : { icon: 'image', label: 'Photo ou icône…', hint: c.photo || c.icone ? 'La changer, ou la retirer' : 'À la place de ses initiales', run: () => imageForm(c, dessinerArticles) },
    // Un chiffre qu'on lit doit s'ouvrir (7.15.0) : la quantité vient de sa fiche de stock.
    c.tracked ? { icon: 'stock', label: 'Voir la fiche stock', hint: 'Mouvements, coût moyen, historique', run: () => navigate('#/article/' + c.id) } : null,
    { sep: true },
    { icon: 'copier', label: 'Dupliquer', hint: 'La même fiche, à renommer et à ajuster', run: () => duplicateCatalogItem(c, dessinerArticles) },
    enLecture('catalog') ? null : c.archived ? { icon: 'restaurer', label: 'Le remettre dans le catalogue', hint: 'Il revient dans les choix d\'une pièce et de la caisse', run: () => desarchiverArticle(c, dessinerArticles) }
      : { icon: 'dossier', label: 'Archiver', hint: 'Il ne se vend plus ; son stock et ses pièces restent', run: () => archiverArticle(c, dessinerArticles) }
  ]);
  // Une icône pour chaque article sans image, celle que son nom propose : on décoche ce qui ne va pas. Deux cents à la fois.
  const sansImage = () => data().catalog.filter(c => !c.archived && !c.photo && !c.icone);
  async function donnerDesIcones() {
    const icones = await lesIcones(), m = motsCatalogue(); if (!icones) return;
    const sans = sansImage(), dites = sans.map(c => ({ c, icone: icones.proposer({ label: c.label, famille: c.famille }, 1)[0] })).filter(x => x.icone), L = dites.slice(0, 200), muets = sans.length - dites.length;
    if (!L.length) return toast(`${sans.length > 1 ? 'Leurs noms ne disent' : 'Son nom ne dit'} pas quelle icône choisir : elle se met depuis la fiche de l'article.`, true);
    modal(`<h2>${L.length > 1 ? 'Une icône pour chacun' : 'Une icône'}</h2>
      <p>SkanFact la choisit d'après le nom. Décoche ce qui ne va pas : elle se change ensuite depuis la fiche.</p>
      <div class="ia-tous">${L.map((x, i) => `<label class="ia-l"><input type="checkbox" data-ia-l="${i}" checked>${imageArticle({ ...x.c, icone: x.icone }, 'kt-img')}<span><b>${h(x.c.label)}</b><small>${h(icones.nom(x.icone))}</small></span></label>`).join('')}</div>
      ${dites.length > L.length ? `<p class="small muted">Les ${L.length} premiers : recommence pour les ${dites.length - L.length} suivants.</p>` : ''}${muets ? `<p class="small muted">${muets > 1 ? `${pl(muets, m.un)} n'en ont pas : leur nom ne dit` : `1 ${m.un} n'en a pas : son nom ne dit`} pas laquelle choisir.</p>` : ''}
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ia-ok"></button></div>`, (root, close) => {
      const cases = $$('[data-ia-l]', root), ok = $('#ia-ok', root), prises = () => L.filter((_, i) => cases[i].checked);
      const compter = () => { const n = prises().length; ok.textContent = n ? `Mettre ${pl(n, 'icône')}` : 'Mettre les icônes'; ok.disabled = !n; };
      cases.forEach(c => { c.onchange = compter; }); compter();
      ok.onclick = () => {
        const P2 = prises(), poser = v => { P2.forEach(x => { if (v) x.c.icone = x.icone; else delete x.c.icone; }); save(true); dessinerArticles(); };
        poser(true); close();
        toastUndo(P2.length > 1 ? `${P2.length} articles ont leur icône.` : `« ${P2[0].c.label} » a son icône.`, () => poser(false), 'Annuler');
      };
    }, null, { garde: false });
  }
  // (1.390.486) Des articles du même nom, que seule leur référence distingue : un tarif d'usine importé tel quel. Elle ne se lit ni sur une facture ni sur un ticket.
  // On le dit à partir de trois, et un geste la fait entrer dans leur nom.
  function nomsRepetes() {
    const el = $('#cat-noms'); if (!el) return;
    const L = [...(lus ||= lireTout()).memesNoms], montre = L.length > 2 && P.f !== 'archives';
    el.innerHTML = !montre ? '' : `<div class="banner"><span><b>${L.length} articles portent le nom d'un autre.</b> « ${h(L[0][0].label)} » : sur une facture ou un ticket, rien ne les distingue.</span><button type="button" class="btn btn-sm" id="cat-noms-voir">Ajouter leur référence au nom…</button></div>`;
    if (montre) $('#cat-noms-voir', el).onclick = () => mettreLaReference(L);
  }
  function mettreLaReference(L) {
    const familles = [...new Set(L.map(([, x]) => x.famille).filter(Boolean))], VUS = 6;
    modal(`<h2>Ajouter leur référence au nom</h2>
      <p>${L.length} articles portent le nom d'un autre : leur référence les distingue partout où leur nom s'écrit.</p>
      <div class="scroll-x"><table class="list compact" id="nr-liste"><thead><tr><th>Référence</th><th>Aujourd'hui</th><th>Après</th></tr></thead><tbody>
        ${L.slice(0, VUS).map(([c, x]) => `<tr><td>${h(c.code || '')}</td><td>${h(c.label)}</td><td><b>${h(x.label)}</b></td></tr>`).join('')}</tbody></table></div>
      ${L.length > VUS ? `<p class="small muted">… et ${pl(L.length - VUS, 'autre')}, de la même façon.</p>` : ''}
      ${familles.length ? `<label class="check mt"><input type="checkbox" id="nr-familles" checked> <span>Ranger aussi chaque type dans sa famille : ${familles.slice(0, 3).map(f => `« ${h(f)} »`).join(', ')}${familles.length > 3 ? '…' : ''}</span></label>` : ''}
      <p class="small muted mt">Tes pièces déjà faites ne changent pas.</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="nr-ok">Renommer ${L.length} articles</button></div>`, (root, close) => {
      $('#nr-ok', root).onclick = () => {
        const avecFamille = !!familles.length && $('#nr-familles', root).checked, avant = new Map(L.map(([c]) => [c.id, { label: c.label, famille: c.famille }]));
        // Une fiche a pu être fusionnée avec un autre poste pendant que la fenêtre était ouverte : on écrit dans celle du dossier.
        const poser = de => { data().catalog.forEach(c => { if (avant.has(c.id)) de(c, avant.get(c.id)); }); save(true); dessinerArticles(); };
        const neuf = new Map(L.map(([c, x]) => [c.id, x]));
        poser(c => { const x = neuf.get(c.id); c.label = x.label; if (avecFamille && x.famille) c.famille = x.famille; });
        close();
        toastUndo(`${L.length} articles renommés`, () => poser((c, a) => { c.label = a.label; if (a.famille === undefined) delete c.famille; else c.famille = a.famille; }), 'Annuler');
      };
    }, null, { garde: false });
  }
  // (1.390.399, essai S1) Les articles que la caisse vend à un millime de leur étiquette. « Rien ne me le dit » : on le dit ici, et on corrige
  // d'un geste, article par article ; rien ne change tout seul.
  function etiquettes() {
    const el = $('#cat-etiquettes'); if (!el) return;
    const l = aLaCaisse() && peutEcrireDossier('catalog') && P.f !== 'archives' ? data().catalog.filter(c => !c.archived && C.etiquetteProbable(c, company())) : [], cur = company().currency;
    el.innerHTML = !l.length ? '' : `<div class="banner warn"><span><b>${l.length > 1 ? `${l.length} articles se vendent` : 'Un article se vend'} à un millime de ${l.length > 1 ? 'leur' : 'son'} étiquette.</b> « ${h(l[0].label)} » passe à ${h(C.money(ttcAuComptoir(l[0]), cur))} à la caisse : son étiquette dit sans doute ${h(C.money(C.etiquetteProbable(l[0], company()), cur))}.</span><button type="button" class="btn btn-sm" id="cat-etiquettes-voir">Voir et corriger…</button></div>`;
    if (l.length) $('#cat-etiquettes-voir', el).onclick = () => remettreLesEtiquettes(l, dessinerArticles);
  }
  // (1.390.399, essai S1) Coché, l'article prend son prix d'étiquette ; décoché, son prix vient bien du hors taxe, et la question ne revient pas.
  function remettreLesEtiquettes(articles, done) {
    const cur = company().currency;
    modal(`<h2>Remettre le prix de l'étiquette</h2>
      <p>Ces articles datent d'avant que SkanFact garde le prix TTC que tu tapes : la caisse le recalcule depuis le hors taxe, et tombe un millime à côté. Décoche ceux dont l'étiquette ne dit pas ce prix rond.</p>
      <div class="scroll-x" style="max-height:46vh;overflow:auto"><table class="list compact" id="et-liste"><thead><tr><th>Article</th><th class="r">À la caisse</th><th class="r">Étiquette</th></tr></thead><tbody>
        ${articles.map((c, i) => `<tr><td><label class="check"><input type="checkbox" data-et="${i}" checked> ${h(c.label)}</label></td><td class="r nw">${h(C.money(ttcAuComptoir(c), cur))}</td><td class="r nw"><b>${h(C.money(C.etiquetteProbable(c, company()), cur))}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="small muted mt">Le prix hors taxe, tes factures et les tickets déjà faits ne changent pas. Un article décoché garde son prix, et la question ne revient plus pour lui.</p>
      <div class="modal-actions"><button class="btn" data-close>Plus tard</button><button class="btn btn-primary" id="et-ok"></button></div>`,
      (root, close) => {
        const coches = () => $$('[data-et]', root).filter(x => x.checked);
        const dire = () => { const n = coches().length; $('#et-ok', root).textContent = n ? `Corriger ${pl(n, 'article')}` : 'Garder ces prix'; };
        $$('[data-et]', root).forEach(x => { x.onchange = dire; }); dire();
        $('[data-close]', root).onclick = close;
        $('#et-ok', root).onclick = () => {
          const n = coches().length, ids = $$('[data-et]', root).map(x => ({ c: data().catalog.find(y => y.id === articles[Number(x.dataset.et)].id), oui: x.checked })).filter(x => x.c);
          ids.forEach(({ c, oui }) => { const e = C.etiquetteProbable(c, company()); if (!e) return; if (oui) c.prixEtiquette = e; else c.sansEtiquette = true; });
          save(true); close(); if (done) done();
          toastUndo(n ? `${pl(n, 'article')} au prix de ${n > 1 ? 'leur' : 'son'} étiquette. Les caisses ouvertes le prennent dans la minute.` : 'Ces prix restent comme ils sont.', () => {
            ids.forEach(({ c, oui }) => { const x = data().catalog.find(y => y.id === c.id); if (x) delete x[oui ? 'prixEtiquette' : 'sansEtiquette']; });
            save(true); if (done) done();
          });
        };
      });
  }
  // Une variante d'une prestation existante (« Audit 1 jour » / « Audit 2 jours ») se saisissait en
  // recopiant à la main sept champs — prix, coût, TVA, unité, seuil de stock. On ouvre la copie dans
  // le formulaire au lieu de l'enregistrer tout de suite : deux lignes au même nom dans un catalogue
  // sont indiscernables dans un devis, donc le nom se décide AVANT d'exister.
  function duplicateCatalogItem(item, done) {
    const copie = { ...deepCopy(item), id: C.uid(), label: item.label + ' (copie)' };
    // Le stock ne se duplique pas : la quantité d'origine appartient à l'article d'origine, et la
    // recopier inventerait de la marchandise que personne n'a achetée.
    delete copie.initialQty; delete copie.initialCost;
    // (1.390.386, S4) Ni son code-barres : deux articles qui le portent, et la douchette n'en trouve qu'un.
    delete copie.code;
    catalogForm(copie, done, { creation: true, titre: 'Dupliquer ' + motsCatalogue().le });
  }

  // ---------- les modèles de documents ----------
  function templateForm(tpl, done) {
    const t = deepCopy(tpl);
    if (!Array.isArray(t.lines)) t.lines = [];
    const cur = company().currency;
    modal(`<h2>Modifier le modèle</h2>
      <form id="tf2" class="grid-2">
        <label class="field span-2 obligatoire">${lbl('Nom du modèle', 'cat.tplName')}<input type="text" name="name" value="${h(t.name || '')}"></label>
        <label class="field">${lbl('Type', 'cat.tplType')}<select name="type">${['devis', 'facture'].map(x => `<option value="${x}" ${t.type === x ? 'selected' : ''}>${C.docLabel(x, company())}</option>`).join('')}</select></label>
        ${field(lbl('Remise globale (%)', 'cat.tplDiscount'), 'discountRate', t.discountRate || 0, 'number', 'min="0" max="100" step="0.5" class="num"')}
        <label class="field span-2">${lbl('Objet', 'cat.tplSubject')}<input type="text" name="subject" value="${h(t.subject || '')}" placeholder="Ce qui sera proposé comme objet du document"></label>
        <label class="field span-2">${lbl('Notes', 'cat.tplNotes')}<textarea name="notes" rows="3">${h(t.notes || '')}</textarea></label>
      </form>
      <div class="panel"><h2>Lignes</h2>
        <div class="catalog-pick"><div id="tf-cat">${combo({ items: [], placeholder: 'Ajouter depuis le catalogue…', search: 'Rechercher dans le catalogue…' })}</div>
          <button type="button" class="btn btn-sm" id="tf-add">+ Ligne vide</button></div>
        <table class="lines-edit"><thead><tr><th>Désignation</th><th class="r" style="width:62px">Qté</th><th class="r" style="width:96px">P.U. HT</th><th style="width:76px">TVA</th><th class="r" style="width:118px">Total HT</th><th></th></tr></thead>
          <tbody id="tf-lines"></tbody></table>
        <div class="inline mt"><span class="small muted" id="tf-sum"></span></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-danger" id="tf-del" style="margin-inline-end:auto">Supprimer</button>
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        const drawLines = () => {
          $('#tf-lines', root).innerHTML = t.lines.length ? t.lines.map((l, i) => `<tr data-i="${i}">
            <td><input type="text" data-k="label" value="${h(l.label || '')}" placeholder="Désignation"></td>
            <td><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-k="qty" value="${h(frChiffre(l.qty != null ? l.qty : 1))}"></td>
            <td><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-k="unitPrice" value="${h(frChiffre(l.unitPrice || 0))}"></td>
            <td><select data-k="vatRate">${C.VAT_RATES.map(r => `<option value="${r}" ${Number(l.vatRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}</select></td>
            <td class="total">${C.money(C.round3((Number(l.qty) || 0) * (Number(l.unitPrice) || 0)), cur)}</td>
            <td class="line-tools"><button type="button" class="btn btn-ghost btn-sm" data-x="${i}" title="Supprimer">✕</button></td></tr>`).join('')
            : '<tr><td colspan="6" class="small muted">Aucune ligne. Un modèle sans ligne sert quand même : il pose l\'objet et les notes.</td></tr>';
          // La frappe met à jour la DONNÉE et les seuls totaux qui en dépendent (10.14.1, règle 7.17.0) :
          // redessiner toutes les lignes à chaque caractère détruisait le champ sous le curseur, et
          // « 250 » devenait « 2 ». Les lignes ne se redessinent qu'à l'ajout ou au retrait.
          $$('[data-k]', $('#tf-lines', root)).forEach(el => el.oninput = el.onchange = () => {
            const tr = el.closest('tr'), i = Number(tr.dataset.i);
            t.lines[i][el.dataset.k] = el.type === 'number' || el.dataset.montant !== undefined ? lireChiffre(el) : el.dataset.k === 'vatRate' ? Number(el.value) : el.value;
            const l = t.lines[i], cell = $('td.total', tr);
            if (cell) cell.textContent = C.money(C.round3((Number(l.qty) || 0) * (Number(l.unitPrice) || 0)), cur);
            majSomme();
          });
          $$('[data-x]', $('#tf-lines', root)).forEach(b => b.onclick = () => { t.lines.splice(Number(b.dataset.x), 1); drawLines(); });
          majSomme();
        };
        const majSomme = () => {
          const tot = C.round3(t.lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0));
          $('#tf-sum', root).innerHTML = `${pl(t.lines.length, 'ligne')} · <b>${C.money(tot, cur)}</b> HT`;
        };
        drawLines();
        bindCombo($('.combo', $('#tf-cat', root)), {
          reset: true, placeholder: 'Ajouter depuis le catalogue…',
          items: choixArticles(data().catalog, { droite: c => C.money(c.unitPrice, cur) + ' HT' }),
          onPick: id => {
            const it = data().catalog.find(c => c.id === id); if (!it) return;
            t.lines.push({ label: it.label, description: it.description || '', qty: 1, unit: it.unit || '',
              unitPrice: it.unitPrice, unitCost: C.coutPourLigne(data, it), vatRate: C.tauxPourRegime(company(), it.vatRate), itemId: it.id });
            drawLines();
          }
        });
        $('#tf-add', root).onclick = () => { t.lines.push(C.newLine(company())); drawLines(); };
        $('#ok', root).onclick = () => {
          const v = formValues($('#tf2', root));
          if (!(v.name || '').trim()) return refus($('[name=name]', root), 'Donne un nom à ce modèle.');
          const idx = data().templates.findIndex(x => x.id === t.id);
          const next = { ...t, ...v, discountRate: Number(v.discountRate) || 0 };
          if (idx >= 0) data().templates[idx] = next; else data().templates.push(next);
          save(true); close(); if (done) done();
        };
        $('#tf-del', root).onclick = async () => {
          if (!await confirmDialog(`Supprimer le modèle « ${t.name} » ?`)) return;
          forget('templates', t.id, t.name);
          data().templates = data().templates.filter(x => x.id !== t.id);
          save(true); close(); if (done) done();
        };
      });
  }
  function dessinerModeles() {
    const w = $('#tpl-wrap'); if (!w) return;
    compter();
    const m = S.modeles, tous = data().templates || [];
    const L = tous.filter(t => !m.q || C.correspondRecherche(`${t.name} ${t.subject || ''}`, m.q)).slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr')), v = paginate(L, m);
    const comment = 'Pour en garder un : ouvre un devis ou une facture, « Plus\u00a0▾ », puis « Enregistrer comme modèle ».';
    if (!tous.length) { w.innerHTML = `<div class="panel vide-f">${lfIc('piece', 26, 1.6)}<b>Aucun modèle</b><span>Un devis que tu refais souvent se garde ici, avec ses lignes et ses notes : tu le reprends en un clic. ${comment}</span></div>`; return; }
    const total = t => { const n = (t.lines || []).reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0); return C.round3(n - n * (Number(t.discountRate) || 0) / 100); };
    w.innerHTML = `${barre('tpl', m, tous.length, 'Rechercher un modèle…')}${L.length ? `<div class="panel lf-tab"><table class="list lf-table kt-mod" data-sans-cartes><thead><tr><th style="width:34%">Modèle</th><th>Ce qu'il contient</th><th class="r" style="width:14%">Total HT</th><th style="width:172px"><span class="vh">Reprendre</span></th></tr></thead><tbody>${v.rows.map(t => {
      const l = t.lines || [], devis = t.type === 'devis';
      return `<tr class="clickable" data-modele="${h(t.id)}"><td class="k-nom"><b>${h(t.name)}</b><small>${h(t.subject || C.docLabel(t.type, company()))}</small></td>
        <td class="k-lignes">${l.length ? h(l.slice(0, 3).map(x => x.label || 'une ligne sans nom').join(', ')) + (l.length > 3 ? ` et ${pl(l.length - 3, 'autre')}` : '') : '<span class="mu">l\'objet et les notes seulement</span>'}</td>
        <td class="r k-total">${l.length ? `<b>${montantCompta(total(t))}</b>${Number(t.discountRate) ? `<small>remise de ${pct(t.discountRate)} % déduite</small>` : ''}` : RIEN}</td>
        <td class="r k-geste">${enLecture('documents') ? '' : `<button type="button" class="btn btn-sm" data-reprendre="${h(t.id)}" title="Un brouillon prérempli avec ce modèle, à ajuster puis à envoyer">${devis ? 'Nouveau devis' : 'Nouvelle facture'}</button>`}</td></tr>`; }).join('')}</tbody></table>${pagerBar(v.pg, { noun: 'modèle' })}</div><p class="kt-note">${comment}</p>`
      : `<div class="panel vide-f">${lfIc('recherche', 26, 1.6)}<b>Rien ne correspond à « ${h(m.q)} »</b></div>`}`;
    brancherBarre(w, 'tpl', m, dessinerModeles);
    bindPager(w, m, dessinerModeles, '#tpl-wrap');
    $$('[data-reprendre]', w).forEach(b => { b.onclick = () => { const t = tous.find(x => x.id === b.dataset.reprendre); if (t) navigate(`#/doc/new/${t.type}/tpl/${t.id}`); }; });
    $$('tr[data-modele]', w).forEach(tr => { tr.onclick = e => { if (e.target.closest('button, a')) return; const t = tous.find(x => x.id === tr.dataset.modele); if (t) templateForm(t, dessinerModeles); }; });
  }

  // ---------- les textes prédéfinis ----------
  function dessinerTextes() {
    const w = $('#snip-wrap'); if (!w) return;
    compter();
    const m = S.textes, tous = data().snippets || [];
    const L = tous.filter(x => !m.q || C.correspondRecherche(`${x.name} ${x.text || ''}`, m.q)).slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr')), v = paginate(L, m);
    if (!tous.length) { w.innerHTML = `<div class="panel vide-f">${lfIc('piece', 26, 1.6)}<b>Aucun texte prédéfini</b><span>Conditions de garantie, modalités de paiement, mentions que tu répètes : écris-les une fois, et ajoute-les aux notes d'une pièce en un clic.</span></div>`; return; }
    w.innerHTML = `${barre('snip', m, tous.length, 'Rechercher un texte…')}${L.length ? `<div class="panel lf-tab"><table class="list lf-table kt-txt" data-sans-cartes><thead><tr><th style="width:26%">Nom</th><th>Texte</th></tr></thead><tbody>${v.rows.map(x => `<tr class="clickable" data-texte="${h(x.id)}"><td class="k-nom"><b>${h(x.name)}</b></td><td class="k-texte"><span>${h(x.text)}</span></td></tr>`).join('')}</tbody></table>${pagerBar(v.pg, { noun: 'texte' })}</div>`
      : `<div class="panel vide-f">${lfIc('recherche', 26, 1.6)}<b>Rien ne correspond à « ${h(m.q)} »</b></div>`}`;
    brancherBarre(w, 'snip', m, dessinerTextes);
    bindPager(w, m, dessinerTextes, '#snip-wrap');
    $$('tr[data-texte]', w).forEach(tr => { tr.onclick = () => { const x = tous.find(y => y.id === tr.dataset.texte); if (x) snippetForm(x, dessinerTextes); }; });
  }
  // Une recherche seulement quand la liste ne se lit plus d'un regard.
  const barre = (id, m, n, quoi) => (n > 8 || m.q ? `<div class="filtres"><label class="cherche">${lfIc('recherche', 16)}<input type="search" id="${id}-q" value="${h(m.q)}" placeholder="${quoi}" autocomplete="off" aria-label="${quoi}"></label></div>` : '');
  const brancherBarre = (w, id, m, redessiner) => { const q = $(`#${id}-q`, w); if (q) q.oninput = () => { m.q = q.value; m.page = 1; sansPerdreLaFrappe(q, redessiner); }; };

  // ---------- la page ----------
  // (1.390.389) La page porte le nom que le menu lui donne, comme toutes les autres ; l'onglet ouvert dit « Prestations ».
  const SOUS = { presta: 'Ce que tu vends, avec son prix, sa TVA et son unité : tes devis et tes factures le reprennent d\'un clic',
    modeles: 'Des devis et des factures prêts à reprendre, enregistrés depuis une pièce', textes: 'Des phrases que tu ajoutes aux notes d\'une pièce en un clic' };
  const nombres = () => ({ presta: data().catalog.filter(c => !c.archived).length, modeles: (data().templates || []).length, textes: (data().snippets || []).length });
  const nomOnglet = (id, n) => `${id === 'presta' ? motsCatalogue().des : ONGLETS.find(x => x[0] === id)[1]}${n ? ` <small>${n}</small>` : ''}`;
  // (1.390.484) L'onglet compte ce que sa liste montre. Un import, une création, un archivage redessinent la liste seule : le chiffre suit.
  function compter() {
    const n = nombres();
    $$('#cat-tabs button').forEach(b => { b.innerHTML = nomOnglet(b.dataset.tab, n[b.dataset.tab]); });
    if ($('#new')) $('#new').classList.toggle('btn-primary', data().catalog.length > 0);
  }
  function tete() {
    const onglet = ONGLETS.find(x => x[0] === S.tab), ecrit = peutEcrireDossier('catalog');
    $('#cat-head').innerHTML = `<div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${chevron}<span>Catalogue</span></div><h1>Catalogue ${info(onglet[2])}</h1><p class="sous">${h(SOUS[S.tab])}</p></div><div class="actions">
        ${S.tab === 'presta' && ecrit ? `<button type="button" class="btn" id="imp-catalogue">${lfIc('importer', 15)} Importer…</button><button type="button" class="btn${data().catalog.length ? ' btn-primary' : ''}" id="new">${lfIc('croix', 15, 2.4)} ${motsCatalogue().nouveau}</button>` : ''}
        ${S.tab === 'textes' ? `<button type="button" class="btn btn-primary" id="new-snip">${lfIc('croix', 15, 2.4)} Nouveau texte</button>` : ''}</div>`;
    if ($('#new')) $('#new').onclick = () => catalogForm(null, dessinerArticles);
    if ($('#imp-catalogue')) $('#imp-catalogue').onclick = () => importerTableau('catalogue', dessinerArticles);
    if ($('#new-snip')) $('#new-snip').onclick = () => snippetForm(null, dessinerTextes);
    poserGuideMoi();
  }
  function ouvrirOnglet(id) {
    S.tab = id;
    $$('#cat-tabs button').forEach(b => { const ici = b.dataset.tab === id; b.classList.toggle('active', ici); b.setAttribute('aria-selected', String(ici)); });
    $$('#ca [data-pane]').forEach(p => { p.hidden = p.dataset.pane !== id; });
    tete();
  }
  function dessiner() {
    if (!ONGLETS.some(t => t[0] === S.tab)) S.tab = 'presta';
    P.cur = -1;
    const n = nombres();
    $('#view').innerHTML = `<div class="page-head lf-tete" id="cat-head" data-nouveau="article"></div>
      <div class="lf mg kt" id="ca">
        <div class="mg-barre"><div class="pa-seg" id="cat-tabs" role="tablist" aria-label="Le catalogue">${ONGLETS.map(([id]) => `<button type="button" role="tab" data-tab="${id}">${nomOnglet(id, n[id])}</button>`).join('')}</div></div>
        <div id="cat-etiquettes"></div>
        <div id="cat-noms"></div>
        <div data-pane="presta"><div id="list-wrap" class="kt-pane"></div>
          <p class="raccourcis">${lfIc('clavier', 14)} <kbd>/</kbd> chercher · <kbd>↑</kbd> <kbd>↓</kbd> d'un article à l'autre · <kbd>Entrée</kbd> ouvrir sa fiche · <kbd>Échap</kbd> fermer</p></div>
        <div data-pane="modeles" hidden><div id="tpl-wrap" class="kt-pane"></div></div>
        <div data-pane="textes" hidden><div id="snip-wrap" class="kt-pane"></div></div>
      </div>`;
    $$('#cat-tabs button').forEach(b => { b.onclick = () => ouvrirOnglet(b.dataset.tab); });
    ouvrirOnglet(S.tab);
    dessinerArticles(); dessinerModeles(); dessinerTextes();
  }
  // Le clavier de la liste, celui des Clients : « / » cherche, ↑ ↓ passent d'un article à l'autre, Entrée ouvre sa fiche.
  document.addEventListener('keydown', e => {
    if (!$('#ca') || S.tab !== 'presta' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, select, textarea, [contenteditable], .modal, .row-menu')) { if (e.key === 'Escape' && t.id === 'q') t.blur(); return; }
    if (document.querySelector('#modal-root .modal')) return;
    const lignes = $$('#list-wrap tr[data-ouvrir]');
    if (e.key === '/' && $('#q')) { e.preventDefault(); $('#q').focus(); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && lignes.length) {
      e.preventDefault();
      const pas = e.key === 'ArrowDown' ? 1 : -1, i = Math.max(0, Math.min(lignes.length - 1, (P.cur < 0 ? (pas > 0 ? -1 : lignes.length) : P.cur) + pas));
      lignes.forEach(x => x.classList.remove('kb')); P.cur = i; lignes[i].classList.add('kb'); lignes[i].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && P.cur >= 0 && lignes[P.cur]) { e.preventDefault(); lignes[P.cur].click(); }
  });

  return { dessiner };
};
