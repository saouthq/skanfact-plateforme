// La fiche compacte de la scannette (1.390.400, demande de Skander : « scanner partout » ; docs/scannette.md). Un code scanné hors d'une pièce, d'une
// réception, d'un inventaire et de la caisse dit ce qu'il porte, sans quitter la page : le prix, le stock, les numéros de série, et les gestes qui
// suivent. Le scan suivant remplace la fiche, Échap la ferme et rend la page telle quelle. Chargée au premier scan, avec sa feuille
// (plateforme/scannette.css). `C.lireUnCode` dit ce qu'est le code ; les droits sont ceux des pages (`pageCachee`, `peutEcrireDossier`).
// Au téléphone, l'écran de l'appareil photo (scanner-photo.js) dit les mêmes choses, avec les mêmes gestes : `dire(code)` les calcule, sans rien
// dessiner, et `o.telephone()` rend cet écran quand il est ouvert.
window.SkanScannette = function (o) {
  'use strict';
  const { C, company, bridge, toast, modal, lbl, h, $, refus, navigate, combo, bindCombo, pct, pl, lfIc, pastilleClient, lisible, peutEcrireDossier, motsCatalogue, etatGarantie } = o;
  const D = () => o.donnees();
  const argent = v => C.money(Number(v) || 0, company().currency);
  const qte = (q, unite) => `${pct(q)}${unite ? ` ${h(C.uniteAccordee(q, unite))}` : ''}`;
  const qteHtml = (q, unite) => `${pct(q)}${o.uniteHtml(q, unite)}`;

  // ── La fenêtre : une seule à la fois ──
  let ouverte = null;
  // `gestes` : [identifiant, libellé, icône, geste, principal]. Le premier marqué « principal » est l'étape suivante (sinon le dernier : ouvrir la fiche) ; les autres sont au-dessus du pied.
  function montrer(corps, gestes, apres) {
    if (ouverte) ouverte();
    const l = gestes.filter(Boolean), principal = l.find(g => g[4]) || l[l.length - 1], autres = l.filter(g => g !== principal);
    modal(`${corps}
      ${autres.length ? `<div class="sf-gestes">${autres.map(g => `<button type="button" class="btn" id="${g[0]}">${lfIc(g[2], 16)}${h(g[1])}</button>`).join('')}</div>` : ''}
      <div class="modal-actions"><button class="btn" data-close>Fermer</button>${principal ? `<button class="btn btn-primary" id="${principal[0]}">${h(principal[1])}</button>` : ''}</div>`,
    (root, close) => {
      ouverte = close;
      l.forEach(g => { const b = $(`#${g[0]}`, root); if (b) b.onclick = () => { close(); g[3](); }; });
      // Un lien (la commande, le client, la pièce) mène à sa page : la fiche ne reste pas par-dessus.
      root.addEventListener('click', e => { if (e.target instanceof Element && e.target.closest('a[href^="#/"]')) close(); });
      // Le curseur sur « Fermer » : l'Entrée d'une scannette ne déclenche aucun geste, celle d'une main rend la page.
      $('[data-close]', root).focus();
      if (apres) apres(root);
    }, () => { ouverte = null; }, { garde: false, classe: 'scan-fiche' });
  }
  // La photo de l'article, posée quand elle est lue ; ses initiales tiennent sa place, et restent si elle ne vient pas.
  const vignette = it => `<span class="sf-photo" aria-hidden="true"${it.photo ? ` data-photo="${h(it.photo)}" data-de="${h(it.id)}"` : ''}>${pastilleClient(it.id || it.label, it.label || '?')}</span>`;
  async function poserLaPhoto(root) {
    const el = $('[data-photo]', root);
    if (!el || !bridge.photosArticles) return;
    const lue = (await bridge.photosArticles([{ id: el.dataset.de, photo: el.dataset.photo }]).catch(() => ({})))[el.dataset.photo];
    if (!lue || !el.isConnected) return;
    const i = new Image(); i.alt = ''; i.src = lue; el.replaceChildren(i);
  }
  const tete = (image, titre, sous, badges) => `<div class="sf-tete">${image}<div class="sf-nom"><h2>${h(titre)}</h2><p class="sous">${sous}</p></div>${badges ? `<div class="sf-etats">${badges}</div>` : ''}</div>`;
  const chiffre = (l, v, sous, ton) => `<div class="mg-chiffre"><span class="mu">${l}</span><b class="${ton || ''}">${v}</b><small>${sous || '&nbsp;'}</small></div>`;

  // ── Un article ──
  // Ce que le stock en dit, par les fonctions de la page Stock. Sans le droit de lire le stock, la quantité seule, comme sur une tuile de la caisse.
  function stockDe(it) {
    const kit = C.estKit(it);
    if (!it.tracked && !kit) return null;
    if (kit) { const n = C.kitsPossibles(D(), it); return { kit: true, qty: n, ton: n > 0 ? '' : 'rouge', sous: 'à composer avec ce qui est en stock' }; }
    const st = C.stockOf(D(), it.id), min = Number(it.minStock) || 0;
    if (!lisible('stock')) return { qty: st.qty, ton: st.qty > 0 ? '' : 'rouge', sous: '' };
    const reserves = it.serialized ? C.numerosReserves(D()) : new Set(), pris = (D().serials || []).filter(x => x.itemId === it.id && reserves.has(x.id)).length;
    // (1.390.407) Ce qu'il en reste à vendre, et ce qui arrive : les phrases de la pièce et de la page Stock.
    const attendu = lisible('commandesf') ? C.commandesEnCoursDeLArticle(D(), it.id) : [], dispo = o.stockDit(it.id);
    const alerte = C.stockAlerts(D()).find(r => r.itemId === it.id) || null;
    // (1.390.408) Pour combien de jours il en reste, et le dépôt qui manque : ce que dit la page des alertes.
    const temps = it.archived ? null : C.commandeATemps(D(), it.id);
    return { qty: st.qty, pris, attendu, alerte, dispo, temps, bas: st.depotsBas, depots: C.depotsDe(D()).length > 1 ? C.stockParDepot(D(), it.id) : [],
      ton: st.qty <= 0 ? 'rouge' : alerte && alerte.kind !== 'depotBas' ? 'ambre' : '',
      sous: st.negative ? 'impossible : il manque une entrée' : dispo.reste ? `${pct(dispo.disponible)} disponible${dispo.disponible > 1 ? 's' : ''} (${dispo.moins})` : min ? `seuil d'alerte : ${pct(min)}` : 'sans seuil d\'alerte' };
  }
  const badge = (texte, ton) => `<span class="badge${ton ? ` ${ton}` : ''}">${h(texte)}</span>`;
  const ligne = (l, v) => `<div class="sf-ligne"><span class="mu">${l}</span><span>${v}</span></div>`;
  // Ce qu'on peut en faire, dans l'ordre où l'ordinateur le montre : chacun « [identifiant, libellé, icône, geste] », ou rien si le rôle ne le permet pas.
  function articleDit(it, plus) {
    const s = stockDe(it), prix = C.prixAuComptoir(D(), it, company(), '', C.today()), aPrix = Number(it.unitPrice) > 0;
    const attendu = s && s.attendu ? s.attendu.reduce((n, x) => n + x.reste, 0) : 0;
    const commander = lisible('commandesf') && peutEcrireDossier('supplierOrders') && it.tracked && !it.archived;
    // Ce qu'il faut commander, par la fonction de la page des alertes (`C.stockAlerts`), et d'où vient ce nombre : 14 à commander à côté de 14 en
    // stock se lisait comme le même.
    const aCommander = commander && s ? (s.alerte && s.alerte.aCommander) || (s.temps && s.temps.aCommander) || 0 : 0;
    const facturer = lisible('factures') && peutEcrireDossier('documents') && !it.archived;
    return { genre: 'article', it, s, aPrix, prix, attendu, aCommander, plus, gestes: {
      remettre: it.archived && peutEcrireDossier('catalog') && ['sf-remettre', 'Le remettre au catalogue', 'annuler', () => o.remettre(it)],
      facturer: facturer && ['sf-facturer', 'Facturer', 'factures', () => navigate(`#/doc/new/facture/article/${it.id}`)],
      commander: commander && ['sf-commander', aCommander ? `Commander ${pct(aCommander)}${it.unit ? ` ${C.uniteAccordee(aCommander, it.unit)}` : ''}` : 'Commander', 'entree', () => o.commander(it, aCommander)],
      mouvement: it.tracked && lisible('stock') && peutEcrireDossier('stockAdjustments') && ['sf-mouvement', 'Mouvement de stock', 'depot', () => o.mouvement(it.id)],
      etiquette: it.code && lisible('catalogue') && ['sf-etiquette', 'Imprimer l\'étiquette', 'etiquette', () => etiquettes(it)],
      ouvrir: it.tracked && lisible('stock') ? ['sf-ouvrir', 'Ouvrir la fiche', 'agrandir', () => navigate(`#/article/${it.id}`)]
        : lisible('catalogue') && peutEcrireDossier('catalog') && ['sf-ouvrir', 'Ouvrir la fiche', 'agrandir', () => o.fiche(it)],
    } };
  }
  const principal = g => g && [...g, true];
  function ficheArticle(it, plus) {
    const tel = o.telephone && o.telephone();
    if (tel) return tel.montrer(articleDit(it, plus));
    const { s, prix, aPrix, attendu, aCommander, gestes: g } = articleDit(it);
    const series = it.serialized && lisible('stock') ? C.availableSerials(D(), it.id) : [];
    const promis = s && s.dispo ? s.dispo.promis : 0;
    const compte = aCommander ? `pour en avoir ${pct(C.round3(aCommander + s.qty + attendu - promis))}${promis ? ' une fois les clients livrés' : ''} (${pct(s.qty)} en stock${promis ? `, ${pct(promis)} promis` : ''}${attendu ? `, ${pct(attendu)} déjà en commande` : ''})` : '';
    const lignes = [
      s && s.depots && s.depots.length ? ligne('Par dépôt', s.depots.map(d => `<b class="${d.qty < 0 ? 'rouge' : ''}">${pct(d.qty)}</b> ${h(d.nom)}${(b => (b ? ` <span class="warn-text">(minimum ${pct(b.min)})</span>` : ''))(s.bas.find(b => b.depotId === d.depotId))}`).join(' · ')) : '',
      s && s.pris ? ligne('Réservé', `<b>${pct(s.pris)}</b> sur ${s.pris > 1 ? 'des brouillons' : 'un brouillon'}`) : '',
      attendu ? ligne('Attendu', `<b>${qteHtml(attendu, it.unit)}</b> en commande (${s.attendu.slice(0, 2).map(x => `<a href="#/commandef/${h(x.id)}">${h(x.number || 'brouillon')}</a>`).join(', ')}${s.attendu.length > 2 ? '…' : ''})${s.dispo.attenduDit && s.dispo.arrive.some(a => a.date) ? `<span class="mu"> · ${s.dispo.attenduDit.replace(/^.* en commande, /, '')}</span>` : ''}`)
        : s && s.dispo && s.dispo.attenduDit ? ligne('Attendu', s.dispo.attenduDit) : '',
      s && s.temps && s.temps.disponible > 0 ? ligne('Reste pour', `<b>${s.temps.jours ? pl(s.temps.jours, 'jour') : 'moins d\'un jour'}</b>${s.temps.delai ? `<span class="mu"> · ton fournisseur ${o.livreEn(s.temps.delai)}</span>` : ''}`) : '',
      aCommander ? ligne('À commander', `<b>${qteHtml(aCommander, it.unit)}</b>, ${compte}`) : '',
      it.serialized && lisible('stock') ? ligne('Numéros', series.length ? `<span class="sf-series">${series.slice(0, 8).map(x => `<span class="badge">${h(x.serial)}</span>`).join('')}${series.length > 8 ? `<span class="mu">et ${pl(series.length - 8, 'autre')}</span>` : ''}</span>` : '<span class="mu">aucun disponible</span>') : '',
    ].filter(Boolean);
    montrer(`${tete(vignette(it), it.label, [it.code ? `<span class="sf-code">${h(it.code)}</span>` : 'sans code', it.famille ? h(it.famille) : ''].filter(Boolean).join(' · '),
      [it.archived ? badge('Archivé') : '', s && !s.kit && s.qty <= 0 ? badge('Rupture', 'retard') : s && s.alerte && s.alerte.kind === 'bas' ? badge('Sous le seuil', 'partielle') : ''].join(''))}
      ${plus ? `<p class="small" id="sf-plus">${plus}</p>` : ''}
      <div class="lf mg"><div class="mg-resume sf-chiffres">
        ${chiffre('Prix TTC', aPrix ? h(argent(prix.ttc)) : 'à fixer', aPrix ? `${prix.avant != null ? `au lieu de ${h(argent(prix.avant))}` : `${h(argent(it.unitPrice))} HT`}${it.unit ? ` · ${it.unit === 'u' ? 'l\'unité' : h(it.unit)}` : ''}` : '', aPrix ? '' : 'ambre')}
        ${s ? chiffre(s.kit ? 'On peut en composer' : 'En stock', qteHtml(s.qty, it.unit), s.sous, s.ton) : ''}</div></div>
      ${lignes.length ? `<div class="sf-lignes">${lignes.join('')}</div>` : ''}`,
    [
      principal(g.remettre), aCommander ? g.facturer : principal(g.facturer), aCommander ? principal(g.commander) : g.commander,
      g.facturer || g.commander ? g.mouvement : principal(g.mouvement), g.etiquette, g.ouvrir,
    ], poserLaPhoto);
  }

  // ── Un numéro de série : où il est, chez qui, garanti jusqu'à quand ──
  function serieDite(serie, autres) {
    const x = C.serialList(D(), {}).find(y => y.id === serie.id), it = (D().catalog || []).find(c => c.id === x.itemId), reserve = C.numerosReserves(D()).has(x.id);
    const doc = x.outDocId ? C.pieceParId(D(), x.outDocId) : null, aLui = lisible('clients') && x.clientName;
    // Qui vend choisit l'unité qui part, le commercial comme le propriétaire (`peutChoisirSeries`).
    const facturer = x.status === 'stock' && it && !it.archived && lisible('factures') && peutEcrireDossier('documents') && o.peutChoisirSeries();
    // En stock, elle prendra la garantie de son article le jour de la vente (`sortirLUnite`).
    const garantie = Number(x.warrantyMonths) || Number((it || {}).warrantyMonths) || 0;
    const vendu = x.status === 'vendu', etat = reserve ? ['Réservé, sur un brouillon', 'partielle'] : x.status === 'stock' ? ['En stock', 'b-paid'] : [C.serialStatusLabel(x.status), ''];
    return { genre: 'serie', x, it, doc, aLui, autres, reserve, vendu, etat, gestes: {
      piece: doc && lisible('factures') && ['sf-piece', `Ouvrir ${doc.number || 'le brouillon'}`, 'factures', () => navigate(`#/doc/${doc.id}`)],
      facturer: facturer && ['sf-facturer', 'Facturer cet appareil', 'factures', () => navigate(`#/doc/new/facture/article/${it.id}/serie/${x.id}`)],
      article: it && ['sf-article', 'Voir l\'article', 'agrandir', () => ficheArticle(it)],
      numero: peutEcrireDossier('serials') && lisible('stock') && ['sf-serie', 'Modifier ce numéro', 'ecriture', () => o.numero(serie)],
    }, garantie: vendu && !reserve ? etatGarantie(x) : x.status === 'stock' ? (garantie ? `${pct(garantie)} mois à partir de la vente` : 'sans garantie') : '' };
  }
  function ficheSerie(serie, autres) {
    const { x, it, doc, aLui, reserve, etat, garantie, gestes: g } = serieDite(serie, autres);
    const piece = doc && lisible('factures') ?` (<a href="#/doc/${h(doc.id)}">${h(doc.number || 'brouillon')}</a>)` : '';
    montrer(`${tete(vignette(it || { label: x.itemLabel }), `N° ${x.serial}`, h(x.itemLabel || 'article supprimé'), badge(...etat))}
      <div class="sf-lignes">
        ${x.inDate ? ligne('Entré le', C.fmtDate(x.inDate)) : ''}
        ${x.status === 'vendu' ? ligne(reserve ? 'Réservé' : 'Vendu', `${x.outDate ? `le ${C.fmtDate(x.outDate)}` : ''}${aLui ? ` à <a href="#/client/${h(x.clientId)}"><b>${h(x.clientName)}</b></a>` : ''}${piece}` || '—') : ''}
        ${garantie ? ligne('Garantie', garantie) : ''}
        ${autres ? ligne('Aussi', `${pl(autres, 'autre article porte', 'autres articles portent')} ce même numéro`) : ''}
      </div>`,
    [principal(g.piece), principal(g.facturer), doc ? g.article : principal(g.article), g.numero,
    ], poserLaPhoto);
  }

  // ── Un code que rien ne porte ──
  function inconnuDit(code) {
    const mots = motsCatalogue(), ecrit = lisible('catalogue') && peutEcrireDossier('catalog');
    const sans = (D().catalog || []).filter(c => !c.archived && !C.normCode(c.code));
    return { genre: 'inconnu', code, ecrit, mots, gestes: {
      creer: ecrit && ['sf-creer', `Créer ${mots.le} avec ce code`, 'ajout', () => o.creer(code)],
      donner: ecrit && sans.length > 0 && ['sf-donner', `Donner ce code à ${mots.unNom}…`, 'etiquette', () => donnerLeCode(code, sans)],
    } };
  }
  function ficheInconnue(code) {
    const { mots, ecrit, gestes: g } = inconnuDit(code);
    montrer(`${tete(`<span class="sf-photo inconnu" aria-hidden="true">${lfIc('loupe', 24)}</span>`, 'Aucun article ne porte ce code', `<span class="sf-code">${h(code)}</span>`)}
      <p>${ecrit ? `Crée ${mots.le} avec ce code, ou donne-le à ${mots.unNom} qui n'en a pas encore. Au prochain scan, sa fiche s'ouvre.` : 'Le catalogue se complète par le propriétaire ou un administrateur.'}</p>`,
    [principal(g.creer), g.donner]);
  }
  function donnerLeCode(code, sans) {
    const mots = motsCatalogue();
    const items = sans.map(c => ({ v: c.id, label: c.label, sub: [c.famille, argent(c.unitPrice) + ' HT'].filter(Boolean).join(' · '), text: `${c.label} ${c.famille || ''}` }));
    modal(`<h2>Donner ce code à ${h(mots.unNom)}</h2><p class="small muted">Le code <span class="sf-code">${h(code)}</span> s'écrira sur sa fiche. ${pl(sans.length, 'article')} sans code au catalogue.</p>
      <div class="field">${lbl('Article', '')}${combo({ name: 'sf-qui', value: '', items, placeholder: '— Choisir —', search: 'Rechercher par son nom…' })}</div>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="sf-donner-ok">Lui donner ce code</button></div>`,
    (root, close) => {
      bindCombo($('[data-combo]', root), { items, placeholder: '— Choisir —' });
      $('#sf-donner-ok', root).onclick = () => {
        const it = (D().catalog || []).find(c => c.id === $('[name=sf-qui]', root).value);
        if (!it) return refus($('[name=sf-qui]', root), 'Choisis l\'article qui porte cette étiquette.');
        close(); o.donner(it, code); ficheArticle(it, 'Ce code est le sien maintenant.');
      };
    });
  }

  // ── L'étiquette d'un article : son nom, son prix, son code-barres ──
  // EAN-13 ou EAN-8 quand la clé de contrôle est juste, sinon Code 128 : une référence maison se scanne aussi.
  const EAN = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const PARITES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const inverse = x => x.replace(/./g, c => (c === '0' ? '1' : '0')), retourne = x => [...x].reverse().join('');
  const cleJuste = code => { const c = [...code].map(Number), n = c.length; return (10 - c.slice(0, -1).reduce((s, x, i) => s + x * ((n - i) % 2 ? 1 : 3), 0) % 10) % 10 === c[n - 1]; };
  const C128 = '212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232'.match(/.{6}/g);
  function barresDe(code) {
    const k = C.normCode(code);
    if (/^\d{13}$/.test(k) && cleJuste(k)) {
      const c = [...k].map(Number), p = PARITES[c[0]];
      return { bits: `101${c.slice(1, 7).map((n, i) => (p[i] === 'L' ? EAN[n] : retourne(inverse(EAN[n])))).join('')}01010${c.slice(7).map(n => inverse(EAN[n])).join('')}101`, texte: `${k[0]} ${k.slice(1, 7)} ${k.slice(7)}` };
    }
    if (/^\d{8}$/.test(k) && cleJuste(k)) {
      const c = [...k].map(Number);
      return { bits: `101${c.slice(0, 4).map(n => EAN[n]).join('')}01010${c.slice(4).map(n => inverse(EAN[n])).join('')}101`, texte: `${k.slice(0, 4)} ${k.slice(4)}` };
    }
    if (!/^[ -~]{1,40}$/.test(k)) return null;
    // Les chiffres par deux (jeu C) quand il n'y a que ça, en nombre pair ; sinon le jeu B, lettres et signes.
    const enC = /^(\d\d)+$/.test(k), valeurs = enC ? [105, ...k.match(/\d\d/g).map(Number)] : [104, ...[...k].map(x => x.charCodeAt(0) - 32)];
    const cle = valeurs.reduce((s, v, i) => s + v * (i || 1), 0) % 103;
    const largeurs = [...valeurs, cle].map(v => C128[v]).join('') + '2331112';
    return { bits: [...largeurs].map((n, i) => (i % 2 ? '0' : '1').repeat(Number(n))).join(''), texte: k };
  }
  // Le dessin d'un code : une barre par trait, d'un seul tenant (deux carrés côte à côte laissent parfois un filet blanc à l'impression).
  const MARGE = 9, vueDe = b => `viewBox="0 0 ${b.bits.length + MARGE * 2} 30" preserveAspectRatio="none" shape-rendering="crispEdges"`;
  const tracer = b => b.bits.match(/1+|0+/g).reduce(({ d, x }, r) => ({ d: r[0] === '1' ? `${d}M${x} 0h${r.length}v30h-${r.length}z` : d, x: x + r.length }), { d: '', x: MARGE }).d;
  function barresSvg(code, dessin) {
    const b = barresDe(code);
    return b ? `<svg ${vueDe(b)} role="img" aria-label="Code-barres ${h(code)}">${dessin || `<path d="${tracer(b)}"/>`}</svg><span class="c">${h(b.texte)}</span>` : '';
  }
  // Le prix de la caisse, promotion du jour comprise ; au poids ou à la mesure, celui d'un kilo, d'un litre. Sans prix de vente : rien, jamais 0,000.
  const prixAuRayon = it => (Number(it.unitPrice) > 0 ? C.prixAuComptoir(D(), it, company(), '', C.today()) : null);
  const parMesure = it => (C.seMesure(it.unit) ? ` / ${C.uniteDite(it.unit)}` : '');
  const prixImprime = it => { const p = prixAuRayon(it); return p ? argent(p.ttc) + parMesure(it) : ''; };
  const FORMATS = [['rouleau', 'Rouleau, 50 × 30 mm', 50, 30, 1], ['a4', 'A4, 24 étiquettes 70 × 37 mm', 70, 37, 24]];
  const formatDe = v => FORMATS.find(x => x[0] === v) || FORMATS[0];
  // `lignes` : [{ article, combien }]. `debut` : la première étiquette libre d'une feuille entamée. Chaque code n'est dessiné qu'une fois, en tête : deux
  // mille étiquettes le reprennent sans figer la page.
  function etiquettesHtml(lignes, format, debut) {
    const f = formatDe(format), feuille = f[4] > 1, vide = '<div class="e"></div>', codes = lignes.map(l => barresDe(l.article.code));
    const cases = lignes.flatMap(({ article: it, combien }, i) => {
      const prix = prixImprime(it);
      return Array(Math.max(0, combien)).fill(`<div class="e"><b class="n">${h(it.label)}</b>${prix ? `<b class="p">${h(prix)}</b>` : ''}<div class="b">${barresSvg(it.code, `<use href="#b${i}"/>`)}</div></div>`);
    });
    if (feuille) cases.unshift(...Array(Math.max(1, Number(debut) || 1) - 1).fill(vide));
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${lignes.length === 1 ? `Étiquettes ${h(lignes[0].article.label)}` : 'Étiquettes'}</title><style>
      @page { size: ${feuille ? 'A4' : `${f[2]}mm ${f[3]}mm`}; margin: 0; } * { box-sizing: border-box; } html, body { margin: 0; background: #fff; color: #000; font: 11px/1.2 "Helvetica Neue", Arial, sans-serif; }
      .page { display: grid; grid-template-columns: repeat(${feuille ? 3 : 1}, ${f[2]}mm); grid-auto-rows: ${f[3]}mm; ${feuille ? 'width: 210mm; height: 296.5mm; ' : ''}break-after: page; } .page:last-child { break-after: auto; }
      .e { display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 2mm 3mm; overflow: hidden; text-align: center; } .dessins { position: absolute; width: 0; height: 0; }
      .n { max-height: 2.4em; overflow: hidden; font-size: ${feuille ? 13 : 11}px; } .p { font-size: ${feuille ? 19 : 15}px; } .b { width: 100%; } .b svg { display: block; width: 100%; height: ${feuille ? 12 : 9}mm; } .c { font-size: 10px; letter-spacing: 1px; }
    </style></head><body><svg class="dessins" aria-hidden="true"><defs>${codes.map((b, i) => (b ? `<path id="b${i}" d="${tracer(b)}"/>` : '')).join('')}</defs></svg>${
      Array.from({ length: Math.ceil(cases.length / f[4]) }, (_, i) => `<div class="page">${cases.slice(i * f[4], (i + 1) * f[4]).join('')}</div>`).join('')}</body></html>`;
  }
  const CLE_FORMAT = 'skanfact.etiquettes', CLE_SUITE = 'skanfact.etiquettes.suite', AU_PLUS = 2000;
  const retenu = cle => { try { return localStorage.getItem(cle) || ''; } catch (_) { return ''; } }; // sans mémoire, le premier papier, une feuille neuve
  const retenir = (cle, v) => { try { localStorage.setItem(cle, v); } catch (_) { /* se rechoisira */ } };
  // Ce qu'une ligne doit dire avant d'imprimer : ce qui manquera sur l'étiquette, et la promotion qui la fera refaire.
  function remarqueDe(it) {
    const p = prixAuRayon(it), dit = [], promo = p && p.source === 'promo' && p.avant != null ? `En promotion : ${argent(p.avant)}${parMesure(it)} ensuite.` : '';
    if (!p) dit.push('Pas de prix de vente : l\'étiquette sort sans prix.');
    if (!C.normCode(it.code)) dit.push('Sans code : elle ne se scannera pas.');
    else if (!barresDe(it.code)) dit.push('Son code ne s\'écrit pas en code-barres : elle ne se scannera pas.');
    return (promo ? `<small>${promo}</small>` : '') + (dit.length ? `<small class="warn-text">${dit.join(' ')}</small>` : '');
  }
  // La fenêtre, pour un article (depuis la scannette) ou tout un arrivage : `lignes` = [{ article, combien, qty, mesure }].
  function imprimerEtiquettes(titre, lignes, sans) {
    const seul = !sans && lignes.length === 1 && lignes[0].qty === undefined, suite = Number(retenu(CLE_SUITE)) || 1;
    const nombre = (i, v, dit) => `<input type="number" data-et-n="${i}" min="0" max="${AU_PLUS}" step="1" value="${v}" inputmode="numeric" aria-label="Combien d'étiquettes : ${h(dit)}">`;
    const uneLigne = ({ article: it, combien, qty, mesure }, i) => `<div class="et-ligne" data-et-ligne="${i}"><label class="check"><input type="checkbox" data-et="${i}" checked><span><b>${h(it.label)}</b>
        <small>${[prixImprime(it), `reçu : ${pct(qty)} ${h(C.uniteAccordee(qty, it.unit))}`, mesure ? 'une étiquette pour le bac' : ''].filter(Boolean).join(' · ')}</small>${remarqueDe(it)}</span></label>${nombre(i, combien, it.label)}</div>`;
    modal(`<h2>${h(titre)}</h2>
      ${seul ? '' : `<div class="et-lignes">${lignes.map(uneLigne).join('')}</div>${sans ? `<p class="small muted">${sans > 1 ? `${sans} lignes ne sont pas des articles suivis` : '1 ligne n\'est pas un article suivi'} en stock : pas d'étiquette.</p>` : ''}`}
      <div class="et-reglages">${seul ? `<label class="field">Combien${nombre(0, 1, lignes[0].article.label)}</label>` : ''}
        <label class="field">Le papier<select id="et-format">${FORMATS.map(([v, l]) => `<option value="${v}"${v === formatDe(retenu(CLE_FORMAT))[0] ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field" id="et-debut-f">Commencer à l'étiquette n°<input type="number" id="et-debut" min="1" max="24" step="1" value="1" inputmode="numeric"></label></div>
      <p class="small" id="et-bilan" role="status"></p>
      <div class="sf-apercu" id="et-apercu" aria-label="Aperçu"></div>
      <p class="small muted">Dans la fenêtre d'impression, garde l'échelle à 100 % et aucune marge : le code se scanne à sa taille.</p>
      <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="et-imprimer"></button></div>`,
    (root, close) => {
      const champ = i => $(`[data-et-n="${i}"]`, root), coche = i => $(`[data-et="${i}"]`, root), debut = $('#et-debut', root);
      const combien = i => (coche(i) && !coche(i).checked ? 0 : Number(champ(i).value));
      const format = () => formatDe($('#et-format', root).value);
      const compte = () => {
        const n = lignes.reduce((s, _, i) => s + (combien(i) || 0), 0), parPage = format()[4], fin = n + (parPage > 1 ? (Number(debut.value) || 1) - 1 : 0);
        return { n, pages: Math.ceil(fin / parPage), suite: parPage > 1 ? fin % parPage + 1 : 0 };
      };
      let vu = 0;
      const montrer = () => { const it = lignes[vu].article, prix = prixImprime(it); $('#et-apercu', root).innerHTML = `<div class="sf-une"><b>${h(it.label)}</b>${prix ? `<strong>${h(prix)}</strong>` : ''}${barresSvg(it.code)}</div>`; };
      const dire = () => {
        const x = compte(), a4 = format()[4] > 1;
        $('#et-debut-f', root).hidden = !a4;
        $('#et-imprimer', root).textContent = x.n > 0 ? `Imprimer ${x.n > 1 ? `${x.n} étiquettes` : '1 étiquette'}` : 'Imprimer';
        const reprise = a4 && suite > 1 && Number(debut.value) === 1 ? ` Ta dernière feuille s'est arrêtée à la ${suite - 1} : <button type="button" class="lien-fl" id="et-reprendre">reprendre à la ${suite}</button>.` : '';
        $('#et-bilan', root).innerHTML = `${!a4 || !(x.n > 0) ? '' : `${x.pages > 1 ? `${x.pages} feuilles` : '1 feuille'}. ${x.suite > 1 ? `La prochaine fois, commence à l'étiquette ${x.suite}.` : 'La dernière sera pleine.'}`}${reprise}`;
        if (reprise) $('#et-reprendre', root).onclick = () => { debut.value = String(suite); dire(); };
      };
      lignes.forEach((_, i) => {
        champ(i).oninput = () => { if (coche(i)) coche(i).checked = Number(champ(i).value) > 0; dire(); };
        if (coche(i)) coche(i).onchange = () => { if (coche(i).checked && !(Number(champ(i).value) > 0)) champ(i).value = '1'; dire(); };
        if (!seul) $(`[data-et-ligne="${i}"]`, root).addEventListener('focusin', () => { vu = i; montrer(); });
      });
      $('#et-format', root).onchange = dire; debut.oninput = dire;
      montrer(); dire();
      if (seul) champ(0).select(); else $('#et-imprimer', root).focus();
      $('#et-imprimer', root).onclick = () => {
        const faux = lignes.findIndex((_, i) => !Number.isInteger(combien(i)) || combien(i) < 0), { n, suite: ensuite } = compte();
        if (faux >= 0) return refus(champ(faux), 'Le nombre d\'étiquettes est un nombre entier.');
        if (!n) return refus(champ(0), 'Aucune étiquette à imprimer : dis combien.');
        if (n > AU_PLUS) return refus(champ(lignes.findIndex((_, i) => combien(i) > 0)), `${pct(n)} étiquettes d'un coup, c'est trop : imprime-les en plusieurs fois, ${pct(AU_PLUS)} au plus.`);
        if (format()[4] > 1 && !(Number.isInteger(Number(debut.value)) && Number(debut.value) >= 1 && Number(debut.value) <= 24)) return refus(debut, 'Une feuille porte 24 étiquettes : dis la première libre, de 1 à 24.');
        const w = window.open('', '_blank');
        if (!w) return toast('Ton navigateur a bloqué la fenêtre d\'impression : autorise les fenêtres de ce site, puis réessaie.', true);
        retenir(CLE_FORMAT, format()[0]);
        if (ensuite) retenir(CLE_SUITE, String(ensuite));
        w.document.write(etiquettesHtml(lignes.map((l, i) => ({ article: l.article, combien: combien(i) })), format()[0], debut.value)); w.document.close(); w.focus(); w.print(); close();
      };
    }, null, { garde: false, classe: seul ? '' : 'et-fenetre' });
  }
  function etiquettes(it) {
    if (!barresDe(it.code)) return toast(`Le code « ${it.code} » ne s'écrit pas en code-barres : il n'accepte ni accent, ni plus de quarante signes. Change-le sur la fiche de l'article.`, true);
    imprimerEtiquettes(`Étiquettes de « ${it.label} »`, [{ article: it, combien: 1 }]);
  }
  // (1.390.409) Celles d'un arrivage : ce qu'une réception, ou un achat entré sans elle, a mis en stock.
  function etiquettesDe(docId) {
    const { lignes, sans } = C.etiquettesDeLArrivage(D(), docId), a = C.arrivagesDuStock(D()).find(x => x.docId === docId);
    if (!lignes.length) return toast('Rien de cette pièce n\'est entré en stock : il n\'y a pas d\'étiquette à imprimer.', true);
    imprimerEtiquettes(a.ref ? `Étiquettes de ${a.ref}` : `Étiquettes de l'arrivage du ${C.fmtDate(a.date)}`, lignes, sans);
  }
  // Depuis Stock, pour qui n'ouvre ni les réceptions ni les achats (le magasinier) : le jour et les articles suffisent à reconnaître son arrivage.
  function choisirUnArrivage() {
    const tous = C.arrivagesDuStock(D()), etat = { page: 1 }, depots = C.depotsDe(D()).length > 1;
    if (!tous.length) return toast('Rien n\'est encore arrivé : une réception validée, ou un achat « en stock », apparaîtra ici.', true);
    const quoi = a => `${a.articles.slice(0, 2).join(', ')}${a.articles.length > 2 ? ` et ${pl(a.articles.length - 2, 'autre')}` : ''}`;
    modal('<h2>Étiqueter un arrivage</h2><p class="small muted">Choisis ce qui vient d\'arriver : une étiquette par pièce reçue, que tu ajustes avant d\'imprimer.</p><div id="et-arrivages"></div><div class="modal-actions"><button class="btn" data-close>Annuler</button></div>', (root, close) => {
      const dessiner = () => {
        const { rows, pg } = o.paginate(tous, etat);
        $('#et-arrivages', root).innerHTML = `${rows.map(a => `<button type="button" class="et-arrivage" data-arrivage="${h(a.docId)}"><b>${h(C.fmtDate(a.date))}${a.ref ? ` · ${h(a.ref)}` : ''}</b><span>${h(quoi(a))}</span>${depots ? `<small>${h(C.nomDepot(D(), a.depotId))}</small>` : ''}</button>`).join('')}${o.pagerBar(pg, { noun: 'arrivage' })}`;
        o.$$('[data-arrivage]', root).forEach(b => { b.onclick = () => { close(); etiquettesDe(b.dataset.arrivage); }; });
        o.bindPager(root, etat, dessiner);
      };
      dessiner();
    }, null, { garde: false });
  }

  // ── Un scan ──
  const peseDit = lu => (lu.pese ? `Étiquette de balance : <b>${qte(lu.qty, lu.article.unit)}</b>, soit ${h(argent(C.prixAuComptoir(D(), lu.article, company(), '', C.today()).ttc * lu.qty))}.`
    : lu.genre === 'archive' ? 'Cet article est archivé : il ne se propose plus sur une pièce, ni à la caisse.' : '');
  function dire(code) {
    const lu = C.lireUnCode(D(), code);
    if (!lu) return inconnuDit(String(code).trim());
    if (lu.genre === 'ticket') return { genre: 'ticket', ticket: lu.ticket, gestes: { ouvrir: ['sf-ticket', 'Ouvrir le ticket', 'factures', () => o.ticket(lu.ticket)] } };
    return lu.genre === 'serie' ? serieDite(lu.serie, lu.autres) : articleDit(lu.article, peseDit(lu));
  }
  function lire(code) {
    const tel = o.telephone && o.telephone();
    if (tel) return tel.lire(code);
    const lu = C.lireUnCode(D(), code);
    if (!lu) return ficheInconnue(String(code).trim());
    if (lu.genre === 'ticket') { if (ouverte) ouverte(); return o.ticket(lu.ticket); }
    if (lu.genre === 'serie') return ficheSerie(lu.serie, lu.autres);
    return ficheArticle(lu.article, peseDit(lu));
  }
  return { lire, dire, direArticle: it => articleDit(it), article: ficheArticle, etiquettesDe, choisirUnArrivage, etiquettesHtml, barresDe, ouverte: () => !!ouverte };
};
