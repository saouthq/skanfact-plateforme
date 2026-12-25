// @ts-check
// (1.390.310) Importer un dossier entier (maquette validée par Skander le 16/12/2026 : « Oui construis-le »). Son frère veut
// « tout importer » de son dossier (photos de factures rangées par mois, chiffre d'affaires, économat, salaires, menu ;
// parfois 1 Go et plus). Trois temps : choisir le dossier (ou le glisser) ; relire le plan coché, fait SUR L'ORDINATEUR
// d'après les noms (C.trierDossier : rien ne part pour trier) ; suivre l'import. Les factures se lisent en lot vers
// « Vérifier en série » ; chaque tableau ou document passe par l'import de sa page, avec son aperçu et son « Annuler ».
// Chargé au premier clic sur « Un dossier entier » (app-1.js, `avecDossier`), jamais avec la première ouverture
// (docs/leger.md) : l'application lui passe ses outils (`o`).
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  /** @typedef {any} Tout */
  const DOSSIER_DEST = /** @type {Record<string, [string, string]>} */ ({
    ventes: ['Ventes d\'avant SkanFact', 'l\'IA le lit'], salaries: ['Salariés', 'lu sur ton ordinateur'], clients: ['Clients', 'lu sur ton ordinateur'],
    fournisseurs: ['Fournisseurs', 'lu sur ton ordinateur'], catalogue: ['Catalogue', 'lu sur ton ordinateur'], stock: ['Articles et stock de départ', 'lu sur ton ordinateur'],
    achats: ['Achats (un tableau)', 'l\'IA le lit'] });
  /** @param {string} cle */
  const dest = (cle) => DOSSIER_DEST[cle] || ['', ''];
  // Un tableur pour une page qui sait coller un tableau se lit sur l'ordinateur ; le reste (un PDF, des ventes, des achats en
  // tableau) passe par l'import avec l'IA, qui dit ce qu'il contient.
  /** @param {Tout} d */
  const docSurOrdinateur = (d) => d.tableur && ['salaries', 'clients', 'fournisseurs', 'catalogue', 'stock'].includes(d.dest);
  const plier = (/** @type {unknown} */ t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const LISTES = ['salaries', 'catalogue', 'fournisseurs', 'clients'];

  // (1.390.328) Skander, sur dev le 17/12/2026 : « ça me demande quelle colonne… je ne le trouve ni ludique ni facile ». Un
  // tableur ne se reconnaissait qu'à son NOM : « Feuille de calcul sans titre.xlsx » attendait qu'on dise ce qu'il est, sans
  // rien montrer de lui. Il se lit ici, sur l'ordinateur (rien ne part) : ses titres de colonnes s'affichent sous son nom, et
  // disent ce qu'il est quand ils ne laissent pas de doute (les titres que l'import de chaque page reconnaît déjà).
  /** @param {Tout} C @param {Tout} r ce que rend `ocrTexteTableur` */
  function apercuTableur(C, r) {
    if (!r || !r.ok || !r.texte) return null;
    const lignes = C.decouperTableau(r.texte, C.separateurTableau(r.texte))
      .map((/** @type {unknown[]} */ l) => l.map((c) => String(c == null ? '' : c).trim())).filter((/** @type {string[]} */ l) => l.some(Boolean));
    if (!lignes.length) return null;
    // La ligne des titres : parmi les cinq premières, celle où l'import reconnaît le plus de colonnes (un « EXPORT 2019 »
    // au-dessus n'en est pas une) ; une liste de pièces (une date ET un montant) passe avant une liste de fiches.
    const mouvement = lignes.slice(0, 5).findIndex((/** @type {string[]} */ l) => /\bdate\b/.test(plier(l.join(' | '))) && /\b(ttc|ht|montant|total|net a payer)\b/.test(plier(l.join(' | '))));
    let k = Math.max(0, mouvement), devine = '';
    if (mouvement >= 0) {
      const t = plier(lignes[k].join(' | '));
      devine = /fournisseur/.test(t) && !/client/.test(t) ? 'achats' : /client/.test(t) && !/fournisseur/.test(t) ? 'ventes' : '';
    }
    // Une date et un montant sans tiers nommé (« Date d'embauche », « Net à payer ») : une liste de fiches, peut-être.
    if (!devine) {
      /** @type {Record<string, number>} */ const score = {};
      let meilleur = -1, best = 0;
      lignes.slice(0, 5).forEach((/** @type {string[]} */ l, /** @type {number} */ i) => LISTES.forEach((t) => {
        const n = l.filter((c) => C.champDeEntete(t, c)).length;
        if (n > best) { best = n; meilleur = i; }
      }));
      if (meilleur >= 0) {
        k = meilleur;
        LISTES.forEach((t) => { score[t] = lignes[k].filter((/** @type {string} */ c) => C.champDeEntete(t, c)).length; });
        const tete = plier(lignes[k].join(' | '));
        const top = LISTES.filter((t) => score[t] === best);
        // Les clients et les fournisseurs ont les mêmes colonnes : seul un titre qui les nomme les départage.
        if (best >= 2) devine = top.length === 1 ? String(top[0]) : top.every((t) => t === 'clients' || t === 'fournisseurs')
          ? (/fournisseur/.test(tete) && !/client/.test(tete) ? 'fournisseurs' : /client/.test(tete) && !/fournisseur/.test(tete) ? 'clients' : '') : '';
      }
    }
    const titres = lignes[k].filter(Boolean);
    return { titres: titres.slice(0, 6).join(' · ') + (titres.length > 6 ? ' …' : ''), n: lignes.length - k - 1, devine };
  }

  /** @param {Tout} o */
  w.SkanDossier = function (o) {
    const { $, $$, h, pl, lfIc, toast, modal, C, bridge } = o;
    /** @param {string | null} m */
    const moisLisible = (m) => (m ? `${C.monthLabel(`${m}-01`)}` : '');

    async function importer() {
      if (o.enLecture('purchases')) return toast(o.refusLecture('purchases'), true);
      if (o.licenceBlock('Importer des achats', 'achats')) return;
      if (!bridge.ocrPickDossier) return toast('Ce poste ne sait pas ouvrir un dossier entier : choisis tes fichiers avec « Importer avec l\'IA ».', true);
      if (o.lotEnCours()) return toast('Une lecture de factures est déjà en cours : attends qu\'elle finisse avant d\'importer un dossier.', true);
      // (1.390.329) Les outils du dossier (plateforme/convertir.js) se chargent pendant qu'on regarde la fenêtre.
      if (bridge.ocrConvertir) void bridge.ocrConvertir();
      const st = await bridge.ocrStatus().catch(() => null);
      const iaOk = !!(st && st.iaServeur && o.company().lectureIA !== false);
      // (1.390.312) Le serveur lit lui-même les factures : le navigateur ne fait que les envoyer, puis on peut fermer SkanFact.
      const auServeur = !!(st && st.lectureFond && o.bridge.ocrConfierAuServeur);
      /** @type {Tout[] | null} */
      const fichiers = await new Promise((resolve) => {
        let fait = false;
        modal(`<div class="dos-choisir"><h2>Importer un dossier entier</h2>
          <div class="dos-depot" id="dos-depot" tabindex="-1">
            <svg viewBox="0 0 96 72" aria-hidden="true"><path d="M6 14a6 6 0 0 1 6-6h22l8 8h42a6 6 0 0 1 6 6v40a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" fill="currentColor" opacity=".18"/><path d="M6 24h84v38a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" fill="currentColor" opacity=".55"/></svg>
            <b>${window.matchMedia('(pointer: coarse)').matches ? 'Choisis ton dossier' : 'Glisse ton dossier ici'}</b><span class="small muted">Photos, PDF, Excel et CSV, avec tous ses sous-dossiers. Même 1 Go et plus.</span>
            <button type="button" class="btn btn-primary" id="dos-choisir">Choisir un dossier…</button></div>
          <div class="bandeau info">${lfIc('cadenas', 18)}<span class="txt"><b>Rien ne part à cette étape</b><span>SkanFact regarde d'abord, sur ton ordinateur, les noms, les dossiers et les tailles. Il te montre son plan avant d'envoyer quoi que ce soit.</span></span></div>
          ${iaOk ? '' : `<p class="small warn-box">${o.company().lectureIA === false ? 'La lecture par l\'IA est coupée dans tes réglages (Réglages › Confidentialité) : les factures en photo ne pourront pas être lues ; les tableaux, si.' : 'Ce serveur n\'a pas la lecture par l\'IA : les factures en photo ne pourront pas être lues ; les tableaux, si.'}</p>`}
          <div class="modal-actions"><button class="btn" data-close>Annuler</button></div></div>`,
        (/** @type {Tout} */ root, /** @type {() => void} */ close) => {
          /** @param {Tout[] | null} liste */
          const fini = (liste) => { fait = true; close(); resolve(liste); };
          $('[data-close]', root).onclick = () => fini(null);
          $('#dos-choisir', root).onclick = async () => { try { const l = await bridge.ocrPickDossier(); if (l.length) fini(l); } catch (e) { toast(o.plainError(e), true); } };
          const zone = $('#dos-depot', root);
          zone.addEventListener('dragover', (/** @type {DragEvent} */ e) => { e.preventDefault(); zone.classList.add('survol'); });
          zone.addEventListener('dragleave', () => zone.classList.remove('survol'));
          zone.addEventListener('drop', (/** @type {DragEvent} */ e) => {
            e.preventDefault(); zone.classList.remove('survol');
            bridge.ocrDepuisDepot(e.dataTransfer).then((/** @type {Tout[]} */ l) => { if (l.length) fini(l); else toast('Rien à lire dans ce que tu as glissé.', true); },
              (/** @type {unknown} */ e2) => toast(o.plainError(e2), true));
          });
        }, () => { if (!fait) resolve(null); });
      });
      if (!fichiers) return;
      // Dans l'ordre du dossier (« 01-2026 » avant « 02-2026 », IMG_2 avant IMG_10) : des deux photos identiques, la première
      // gardée est l'originale, pas sa copie rangée plus loin.
      fichiers.sort((x, y) => String(x.rel || x.name).localeCompare(String(y.rel || y.name), 'fr', { numeric: true }));
      const nomDossier = (String(fichiers[0].rel || '').split('/')[0] || 'ton dossier');
      const tri = C.trierDossier(fichiers);
      // Deux photos identiques ne se lisent qu'une fois : l'empreinte ne se calcule que pour les fichiers de même taille.
      /** @type {Map<number, number[]>} */
      const parTaille = new Map();
      tri.factures.forEach((/** @type {number} */ i) => { const k = fichiers[i].size; parTaille.set(k, (parTaille.get(k) || []).concat(i)); });
      const doubles = new Set();
      for (const ix of parTaille.values()) {
        if (ix.length < 2) continue;
        const vus = new Map();
        for (const i of ix) {
          const e = await bridge.ocrEmpreinte(fichiers[i].path).catch(() => '');
          if (e && vus.has(e)) doubles.add(i); else if (e) vus.set(e, i);
        }
      }
      const factures = tri.factures.filter((/** @type {number} */ i) => !doubles.has(i));
      const docs = tri.documents.map((/** @type {Tout} */ d) => Object.assign({}, d, { f: fichiers[d.i] }));
      // (1.390.328) Un seul choix par tableau : ce qu'il est, ou « Ne pas l'importer ». Son nom pas clair, ses colonnes
      // le disent ; sinon la question reste posée (le nom qui fait penser à l'économat le suggère seulement).
      let lus = 0;
      for (const d of docs) {
        // Quarante tableurs lus au plus (chacun en quelques millisecondes) : au-delà, leur nom seul les range.
        const a = d.tableur && bridge.ocrTexteTableur && lus++ < 40 ? apercuTableur(C, await bridge.ocrTexteTableur(d.f.path).catch(() => null)) : null;
        if (a) { d.colonnes = a.titres; d.lignes = a.n; }
        if (a && a.devine && (iaOk || !['ventes', 'achats'].includes(a.devine))) { d.devine = a.devine !== d.dest || !d.coche; d.dest = a.devine; d.coche = true; }
        if (!d.coche) { d.suggere = d.dest === 'stock' ? d.dest : ''; d.dest = ''; }
      }
      const plan = await planDuDossier(nomDossier, fichiers, tri, factures, doubles.size, docs, iaOk, auServeur);
      if (!plan) return;
      const d = o.dossier({ nom: nomDossier, etat: {}, factures: plan.factures.length, docs: plan.docs.map((/** @type {Tout} */ x) => Object.assign(x, { ouvert: false })), cotes: tri.cotes.length });
      if (plan.factures.length) o.importerPlusieurs(plan.factures.map((/** @type {number} */ i) => fichiers[i]), { accepte: true, sansFenetre: true, etat: d.etat, serveur: auServeur });
      else d.etat = { faites: 0, total: 0, lues: 0, ratees: 0, fini: true };
      suivi();
    }

    /** @param {string} nom @param {Tout[]} fichiers @param {Tout} tri @param {number[]} factures @param {number} nDoubles @param {Tout[]} docs @param {boolean} iaOk @param {boolean} auServeur @returns {Promise<Tout>} */
    function planDuDossier(nom, fichiers, tri, factures, nDoubles, docs, iaOk, auServeur) {
      return new Promise((resolve) => {
        let fait = false;
        const photos = factures.filter((i) => !/\.pdf$/i.test(fichiers[i].name)).length, pdf = factures.length - photos;
        let avecFactures = iaOk && factures.length > 0;
        const liste = (/** @type {number[]} */ ix, n = 40) => `<ul class="dos-fichiers">${ix.slice(0, n).map((i) => `<li>${h(fichiers[i].rel || fichiers[i].name)}</li>`).join('')}${ix.length > n ? `<li class="muted">… et ${ix.length - n} autres</li>` : ''}</ul>`;
        const per = tri.periode ? `, ${moisLisible(tri.periode.de)} → ${moisLisible(tri.periode.a)}` : '';
        // Sous le choix, ce qu'il fera (lu sur l'ordinateur, ou par l'IA) ; d'où vient la réponse ; ou la question.
        const commentaire = (/** @type {Tout} */ d) => d.dest ? `${dest(d.dest)[1]}${d.devine ? ' · reconnu à ses colonnes' : ''}`
          : d.repondu ? 'Il reste sur ton ordinateur.' : `Je ne l'ai pas reconnu : dis-moi ce que c'est${d.suggere ? ` (peut-être : ${dest(d.suggere)[0]})` : ''}.`;
        const go = () => {
          const n = (avecFactures ? factures.length : 0), m = docs.filter((d) => d.coche).length;
          return n || m ? `Importer ${[n ? pl(n, 'facture') : '', m ? pl(m, 'tableau', 'tableaux') : ''].filter(Boolean).join(' et ')}` : 'Rien de coché';
        };
        const partent = () => {
          const ia = docs.filter((d) => d.coche && !docSurOrdinateur(d)).length;
          return `Partent chez l'IA de Claude (Anthropic), hors de Tunisie, une à une : ${[avecFactures && factures.length ? `les <b>${pl(factures.length, 'facture')}</b> (photos réduites)` : '', ia ? `<b>${pl(ia, 'document')}</b> que l'IA lit` : ''].filter(Boolean).join(' et ') || '<b>rien</b>'}. Le reste se lit sur ton ordinateur.`;
        };
        modal(`<div class="dos-plan"><h2>Voici ce que j'ai trouvé dans « ${h(nom)} »</h2>
          <p class="muted small">Choisis ce qui doit entrer ; rien n'est encore importé.</p>
          <div class="dos-chiffres"><div><b>${(fichiers.length - tri.systeme).toLocaleString('fr-FR')}</b><span>fichiers, ${(tri.poids / 1048576).toFixed(tri.poids > 1073741824 ? 0 : 1).replace('.', ',')} Mo</span></div>
            ${tri.dossiers ? `<div><b>${tri.dossiers}</b><span>sous-dossier${tri.dossiers > 1 ? 's' : ''}${h(per)}</span></div>` : ''}
            ${nDoubles ? `<div><b>${nDoubles}</b><span>photo${nDoubles > 1 ? 's' : ''} en double, ignorée${nDoubles > 1 ? 's' : ''}</span></div>` : ''}</div>
          <ul class="dos-liste">
            ${factures.length ? `<li data-dos="factures"><label class="dos-case"><input type="checkbox" id="dos-factures"${avecFactures ? ' checked' : ''}${iaOk ? '' : ' disabled'}></label>
              <div><div class="dos-t">Factures d'achat <span class="badge payée">${factures.length}</span></div>
              <div class="small muted">${[photos ? pl(photos, 'photo') : '', pdf ? pl(pdf, 'PDF', 'PDF') : ''].filter(Boolean).join(' et ')} → <b>lues par l'IA, puis « Vérifier en série »</b>${iaOk ? '' : ' (la lecture par l\'IA n\'est pas disponible)'}</div>
              <details><summary>Voir les fichiers</summary>${liste(factures)}</details></div></li>` : ''}
            ${docs.map((d, k) => `<li data-dos-doc="${k}"${d.dest ? '' : ' class="dos-question"'}><span class="dos-case dos-ic" aria-hidden="true">${lfIc('piece', 18)}</span>
              <div><div class="dos-t">${h(d.f.name)}</div>
              ${d.colonnes ? `<div class="small muted dos-cols">Colonnes : ${h(d.colonnes)}${d.lignes ? ` <span class="dos-n">(${pl(d.lignes, 'ligne')})</span>` : ''}</div>` : ''}
              <div class="small dos-vers"><label for="dos-dest-${k}">C'est :</label><select id="dos-dest-${k}" data-dos-dest="${k}">
                <option value=""${d.dest ? '' : ' selected'}>— Ne pas l'importer —</option>${Object.entries(DOSSIER_DEST).filter(([c]) => d.tableur || !['salaries', 'stock'].includes(c)).map(([c, [l]]) => `<option value="${c}"${c === d.dest ? ' selected' : ''}${!iaOk && !docSurOrdinateur({ tableur: d.tableur, dest: c }) ? ' disabled' : ''}>${h(l)}</option>`).join('')}</select>
                <span class="muted" data-dos-comment="${k}">${h(commentaire(d))}</span></div></div></li>`).join('')}
            ${tri.cotes.length ? `<li class="dos-cote"><span class="dos-case"></span><div><div class="dos-t">Laissés de côté <span class="badge partielle">${tri.cotes.length}</span></div>
              <div class="small muted">Ils restent sur ton ordinateur.</div>
              <details><summary>Voir la liste</summary><ul class="dos-fichiers">${tri.cotes.slice(0, 60).map((/** @type {Tout} */ c) => `<li>${h(fichiers[c.i].rel || fichiers[c.i].name)} <span class="muted">— ${h(c.raison)}</span></li>`).join('')}${tri.cotes.length > 60 ? `<li class="muted">… et ${tri.cotes.length - 60} autres</li>` : ''}</ul></details></div></li>` : ''}
          </ul>
          <div class="small dos-comment">${lfIc('cadenas', 15)}<div><p>Trié sur ton ordinateur, d'après les noms des dossiers et des fichiers et les colonnes des tableaux. Pour trier, rien n'est parti. Rien n'entre dans SkanFact sans que tu l'aies vu.</p>
            <p id="dos-partent">${partent()}</p>
            <p class="muted">${auServeur ? 'Garde cet onglet ouvert le temps d\'envoyer les photos ; ensuite le serveur les lit une à une : tu peux fermer SkanFact, elles arrivent dans « À vérifier ».' : 'Garde cet onglet ouvert pendant la lecture des factures (une demi-minute chacune) : tu peux travailler à côté, et vérifier celles déjà lues.'}</p></div></div>
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="dos-go">${go()}</button></div></div>`,
        (/** @type {Tout} */ root, /** @type {() => void} */ close) => {
          const maj = () => { $('#dos-go', root).textContent = go(); $('#dos-go', root).disabled = go() === 'Rien de coché'; $('#dos-partent', root).innerHTML = partent(); };
          if ($('#dos-factures', root)) $('#dos-factures', root).onchange = (/** @type {Tout} */ e) => { avecFactures = e.target.checked; maj(); };
          $$('[data-dos-dest]', root).forEach((/** @type {Tout} */ c) => {
            c.onchange = () => {
              const k = c.dataset.dosDest, d = docs[Number(k)];
              d.dest = c.value; d.coche = !!c.value; d.devine = false; d.repondu = true;
              $(`[data-dos-comment="${k}"]`, root).textContent = commentaire(d);
              $(`[data-dos-doc="${k}"]`, root).classList.toggle('dos-question', false);
              maj();
            };
          });
          $('[data-close]', root).onclick = () => { fait = true; close(); resolve(null); };
          $('#dos-go', root).onclick = () => { fait = true; close(); resolve({ factures: avecFactures ? factures : [], docs: docs.filter((d) => d.coche) }); };
          maj();
        }, () => { if (!fait) resolve(null); }, { classe: 'large' });
      });
    }

    // Le suivi du dossier : la lecture des factures (combien sur combien, la barre, « Vérifier en série »), puis chaque tableau,
    // à importer d'un clic (sa fenêtre d'import s'ouvre ; le suivi se rouvre de la pile des achats).
    function suivi() {
      const d = o.dossier();
      if (!d) return;
      /** @type {ReturnType<typeof setInterval> | null} */
      let minuteur = null;
      const lignes = () => {
        const e = d.etat, pile = o.donnees().aVerifier || [], prets = pile.filter((/** @type {Tout} */ x) => x.statut === 'lue').length;
        // (1.390.312) Au serveur : d'abord l'envoi (combien sur combien), puis ce qu'il a lu de ce lot, arrivé dans la pile.
        const parServeur = pile.filter((/** @type {Tout} */ x) => x.lot === e.lot).length;
        // (1.390.315, vu sur dev le 16/12/2026) Une photo pas partie (le réseau coupé, le serveur qui refuse) se nomme, avec sa
        // raison, et se renvoie seule : « 1 fichier pas envoyé » ne disait ni lequel ni quoi faire, et tout réimporter relisait
        // (et payait) les photos déjà parties.
        const echecs = /** @type {Tout[]} */ (e.echecs || []), re = e.renvoi;
        const rates = e.fini && !re && echecs.length ? `<details class="dos-rates"><summary>${pl(echecs.length, 'photo')} pas envoyée${echecs.length > 1 ? 's' : ''} : voir pourquoi</summary>
            <ul class="dos-fichiers">${echecs.slice(0, 40).map((x) => `<li>${h(x.f.rel || x.f.name)} <span class="muted">— ${h(x.raison)}</span></li>`).join('')}${echecs.length > 40 ? `<li class="muted">… et ${echecs.length - 40} autres</li>` : ''}</ul></details>` : '';
        const fact = d.factures && e.serveur ? `<div class="dos-ligne"><div><b>${re ? `Renvoi au serveur : ${re.faites || 0} sur ${re.total || echecs.length}` : e.fini ? `Factures d'achat : ${parServeur} sur ${e.lues || 0} lues par le serveur` : `Envoi au serveur : ${e.faites || 0} sur ${e.total || d.factures}`}</b>
            <div class="small muted">${re || !e.fini ? 'Garde cet onglet ouvert jusqu\'à la fin de l\'envoi.' : !(e.lues || 0) ? 'Aucune n\'est partie.' : parServeur >= (e.lues || 0) ? 'Toutes lues.' : 'Tu peux fermer SkanFact : le serveur continue, elles arrivent dans « À vérifier ».'}</div>${rates}</div>
            <div class="dos-boutons">${rates ? `<button type="button" class="btn" id="dos-renvoyer">Renvoyer ${pl(echecs.length, 'photo')}</button>` : ''}${prets ? `<button type="button" class="btn btn-primary" id="dos-serie">Vérifier en série (${prets})</button>` : ''}</div></div>
          <div class="pile-barre"><span style="width:${Math.round((re ? (re.faites || 0) / Math.max(1, re.total || 1) : (e.fini ? parServeur : (e.faites || 0)) / Math.max(1, e.fini ? (e.lues || 1) : (e.total || d.factures))) * 100)}%"></span></div>`
          : d.factures ? `<div class="dos-ligne"><div><b>Factures d'achat : ${e.faites || 0} sur ${e.total || d.factures} lues</b>
            <div class="small muted">${e.fini ? `Fini : ${pl(e.lues || 0, 'lue')}${e.ratees ? `, ${pl(e.ratees, 'pas lue')} (elles se relisent depuis la pile)` : ''}` : `${pl(e.lues || 0, 'lue')}${e.ratees ? `, ${pl(e.ratees, 'pas lue')}` : ''} · garde cet onglet ouvert`}</div></div>
            ${prets ? `<button type="button" class="btn btn-primary" id="dos-serie">Vérifier en série (${prets})</button>` : ''}</div>
          <div class="pile-barre"><span style="width:${Math.round(((e.faites || 0) / Math.max(1, e.total || d.factures)) * 100)}%"></span></div>` : '';
        const docs = d.docs.map((/** @type {Tout} */ x, /** @type {number} */ k) => `<div class="dos-ligne"><div><b>${h(x.f.name)}</b><div class="small muted">→ ${h(dest(x.dest)[0])} · ${h(dest(x.dest)[1])}</div></div>
            ${x.ouvert ? `<span class="small ok-txt">${lfIc('coche', 14, 2.4)} Ouvert</span> <button type="button" class="btn btn-sm" data-dos-imp="${k}">Rouvrir</button>` : `<button type="button" class="btn" data-dos-imp="${k}">Importer</button>`}</div>`).join('');
        return `${fact}${docs}${d.cotes ? `<p class="small muted">${pl(d.cotes, 'fichier')} laissé${d.cotes > 1 ? 's' : ''} de côté, resté${d.cotes > 1 ? 's' : ''} sur ton ordinateur.</p>` : ''}`;
      };
      modal(`<div class="dos-suivi"><h2>Import du dossier « ${h(d.nom)} »</h2><div id="dos-lignes">${lignes()}</div>
        <p class="small muted">Rien n'entre dans tes achats tant que tu ne l'as pas vérifié. ${d.etat && d.etat.serveur ? 'Ferme cette fenêtre quand tu veux ; une fois l\'envoi fini, ferme même SkanFact : le serveur continue de lire, et ce suivi se rouvre depuis la pile « À vérifier » de tes achats.' : 'Ferme cette fenêtre quand tu veux : la lecture continue tant que l\'onglet reste ouvert, et ce suivi se rouvre depuis la pile « À vérifier » de tes achats.'}</p>
        <div class="modal-actions"><button class="btn" data-close>Fermer</button></div></div>`,
      (/** @type {Tout} */ root, /** @type {() => void} */ close) => {
        const brancher = () => {
          if ($('#dos-serie', root)) $('#dos-serie', root).onclick = () => { close(); o.ouvrirSerie(''); };
          if ($('#dos-renvoyer', root)) $('#dos-renvoyer', root).onclick = () => { void renvoyer(d); };
          $$('[data-dos-imp]', root).forEach((/** @type {Tout} */ b) => { b.onclick = () => { close(); importerDoc(d.docs[Number(b.dataset.dosImp)]); }; });
        };
        brancher();
        let avant = '';
        minuteur = setInterval(() => {
          if (!root.isConnected) { if (minuteur) clearInterval(minuteur); return; }
          const z = $('#dos-lignes', root), html = lignes();
          if (html !== avant) { z.innerHTML = html; avant = html; brancher(); }
        }, 1000);
        $('[data-close]', root).onclick = close;
      }, () => { if (minuteur) clearInterval(minuteur); });
    }

    // Les photos pas parties, renvoyées seules, dans le lot du dossier (son suivi les compte avec les autres). Celles qui
    // échouent encore restent nommées, avec leur nouvelle raison.
    /** @param {Tout} d */
    async function renvoyer(d) {
      const e = d.etat, liste = (e.echecs || []).map((/** @type {Tout} */ x) => x.f);
      if (!liste.length || e.renvoi) return;
      /** @type {Tout} */ const re = { faites: 0, total: liste.length };
      e.renvoi = re;
      try { await o.importerPlusieurs(liste, { accepte: true, sansFenetre: true, etat: re, serveur: true, lot: e.lot }); }
      finally { e.lues = (e.lues || 0) + (re.lues || 0); e.ratees = re.ratees || 0; e.echecs = re.echecs || []; e.perdues = re.perdues || []; e.renvoi = null; }
    }

    /** @param {Tout} x */
    async function importerDoc(x) {
      x.ouvert = true;
      if (docSurOrdinateur(x)) {
        let r;
        try { r = await bridge.ocrTexteTableur(x.f.path); } catch (e) { return toast(o.plainError(e), true); }
        if (!r || !r.ok) return toast(`« ${x.f.name} » ne se lit pas : ${(r && r.motif) || 'fichier illisible'}.`, true);
        o.importerTableau(x.dest === 'stock' ? 'catalogue' : x.dest, () => o.render(), r.texte);
        return;
      }
      await o.importerUnFichierIA(x.f, { accepte: true });
    }

    return { importer, suivi };
  };
})();
