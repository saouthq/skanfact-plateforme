// @ts-check
// L'espace client (brique 77 ; docs/espace-client.md ; 14 § 2.1). Le client d'une entreprise ouvre le
// lien qu'elle lui a donné, et voit, sans rien installer, ses pièces émises — chacune exactement comme
// l'entreprise l'imprime (le gabarit de la v10, `SkanCore.documentHtml`) — et ce qu'il en doit (le
// chiffre du serveur), puis ses devis envoyés (le devis par son lien, 06/10/2026), qui ne comptent pas dans ce qu'il doit. Rien ne change d'ici. Le lien secret vit dans le fragment « # » de l'adresse :
// le navigateur ne l'envoie jamais, et il part au serveur dans le corps d'une requête.
(function () {
  'use strict';
  /** @type {any} */ const C = /** @type {any} */ (window).SkanCore;
  const racine = /** @type {HTMLElement} */ (document.getElementById('espace'));
  const jeton = decodeURIComponent(location.hash.replace(/^#/, ''));
  const esc = (/** @type {unknown} */ x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // (1.390.388, E11) Les mots de la page (mots.js) : au « vous », et en anglais quand toutes les pièces du lien le sont.
  /** @type {any} */ const MOTS = /** @type {any} */ (window).SkanEspaceMots;
  /** @type {'fr' | 'en'} */ let langue = 'fr';
  /** @type {any} */ let L = MOTS.fr;
  /** @param {'fr' | 'en'} l */
  function parler(l) { langue = l; L = MOTS[l]; document.documentElement.lang = l; }
  parler(MOTS.duNavigateur);
  { const attente = racine.querySelector('.attente'); if (attente) attente.textContent = L.ouverture; }
  // Le motif d'un refus s'écrit au serveur, en français : en anglais, la page dit sa propre phrase. Un serveur en peine ou
  // trop sollicité répond par une phrase commune à toute l'application, écrite pour ses utilisateurs : la page dit la sienne.
  // (1.390.391) Un refus de paiement porte son code : « rien à payer » devenait, en anglais, « réessayez, ou payez autrement ».
  const motifDuRefus = (/** @type {Response} */ r, /** @type {any} */ lu, /** @type {string} */ sinon) =>
    (r.status === 429 ? L.trop : typeof lu.code === 'string' && L[`refus_${lu.code}`] ? L[`refus_${lu.code}`]
      : r.status >= 500 || langue === 'en' || typeof lu.motif !== 'string' ? sinon : lu.motif);

  // Les nombres non entiers arrivent en texte exact ({ "~n": "450.5" }), comme le dossier les garde.
  /** @param {unknown} v @returns {any} */
  function decoder(v) {
    if (Array.isArray(v)) return v.map(decoder);
    if (v && typeof v === 'object') {
      const cles = Object.keys(v);
      if (cles.length === 1 && cles[0] === '~n') return Number(/** @type {any} */ (v)['~n']);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decoder(x)]));
    }
    return v;
  }

  /** @param {string} titre @param {string} texte @param {boolean} [reessayer] */
  function refus(titre, texte, reessayer = false) {
    racine.innerHTML = `<div class="refus" role="alert"><strong>${esc(titre)}</strong> ${esc(texte)}${reessayer ? `<p><button type="button" id="reessayer">${esc(L.reessayer)}</button></p>` : ''}</div>`;
    const b = document.getElementById('reessayer');
    if (b) b.onclick = () => location.reload();
  }

  // L'état d'une facture, et celui d'un devis (le serveur le dit, avec la règle de la v10 : envoyé et sa validité passée,
  // il est expiré).
  const ETATS = ['a_payer', 'en_retard', 'partielle', 'payee', 'annulee', 'en_attente', 'accepte', 'refuse', 'expire'];
  const etat = (/** @type {string} */ s) => (ETATS.includes(s) ? String(L[s]) : '');
  /** @type {any} */ let vue = null;
  // La devise telle que la pièce l'écrit (le dinar s'écrit « DT » sur les pièces, « TND » en anglais : `money`).
  const devise = (/** @type {string} */ d) => (d === 'TND' ? 'DT' : d);
  const jour = (/** @type {string} */ iso) => C.fmtDateLangue(iso, langue);
  const montant = (/** @type {string | null} */ x, /** @type {string} */ d) => C.money(Number(x), devise(d), null, langue);
  /** @param {any} p */
  const titre = (p) => `${C.titreDePiece(p.document, vue.entreprise, langue)} ${p.numero}`;

  // (1.155.0, maquette « ce que voit le client » de docs/maquettes/facture.html) Une seule page : en haut, qui écrit et
  // ce qu'est ce lien ; à gauche, ce que le client doit, ses pièces des douze derniers mois et la pièce ouverte, telle
  // que l'entreprise l'imprime ; à droite, le reste à payer et LE geste (payer en ligne), puis le PDF et le fichier
  // El Fatoora.
  const initiales = (/** @type {string} */ n) => String(n || '').trim().split(/\s+/).filter((m) => !/^(de|du|des|la|le|les|et|d'|l')$/i.test(m)).slice(0, 2).map((m) => m[0]).join('').toUpperCase() || '·';
  function entete() {
    const e = vue.entreprise;
    return `<header class="societe">${e.logo ? `<img src="${esc(e.logo)}" alt="">` : `<span class="pastille" aria-hidden="true">${esc(initiales(e.name))}</span>`}<div><h1>${esc(e.name)}</h1>
      <p>${esc(L.espaceDe(vue.client.name))}</p></div><span class="lien-dit">${esc(L.lien)}</span></header>`;
  }

  // Sur un téléphone, la liste passe en cartes : chaque chiffre y dit ce qu'il est (sur un écran large,
  // le titre de la colonne le dit, et l'étiquette se cache).
  const etiquette = (/** @type {string} */ nom) => `<span class="etiquette">${esc(nom + L.deuxPoints)}</span>`;

  // Ce qu'une facture a déjà reçu : ses paiements, et ses avoirs (qui ont leur ligne dans la liste).
  /** @param {any} p */
  const recu = (p) => [
    Number(p.paye) > 0 ? esc(L.paye + L.deuxPoints + montant(p.paye, p.devise)) : '',
    Number(p.credite) > 0 ? esc(L.avoirs + L.deuxPoints + montant(p.credite, p.devise)) : '',
  ].filter(Boolean).join(' · ');

  // La pièce ouverte : { genre: 'piece' | 'devis', i }. Par défaut, la plus ancienne qui doit encore (celle à régler
  // d'abord), sinon la plus récente.
  /** @type {{ genre: 'piece' | 'devis', i: number } | null} */ let ouverte = null;
  let toutVoir = false;
  const ilYaUnAn = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return d.toISOString().slice(0, 10); })();
  const recente = (/** @type {any} */ p) => !p.date || p.date >= ilYaUnAn;
  function parDefaut() {
    const dues = vue.pieces.map((/** @type {any} */ p, /** @type {number} */ i) => [p, i]).filter((/** @type {any[]} */ [p]) => Number(p.reste) > 0);
    if (dues.length) return { genre: /** @type {'piece'} */ ('piece'), i: dues[dues.length - 1][1] };
    if (vue.pieces.length) return { genre: /** @type {'piece'} */ ('piece'), i: 0 };
    if (vue.devis.length) return { genre: /** @type {'devis'} */ ('devis'), i: 0 };
    return null;
  }
  const PASTILLES = { a_payer: 'a-payer', en_retard: 'retard', partielle: 'partielle', payee: 'payee', annulee: 'annulee' };

  function releve() { dessiner(); }
  /** @param {any} _p */
  function piece(_p) { ouverte = { genre: 'piece', i: vue.pieces.indexOf(_p) }; dessiner(); }
  /** @param {any} _d */
  function devis(_d) { ouverte = { genre: 'devis', i: vue.devis.indexOf(_d) }; dessiner(); }

  function dessiner() {
    if (!ouverte) ouverte = parDefaut();
    const du = vue.totaux.filter((/** @type {any} */ t) => Number(t.du) > 0);
    // (1.390.400) Ce que l'entreprise lui doit : une facture payée, puis annulée ou réduite par un avoir.
    const credit = vue.totaux.filter((/** @type {any} */ t) => Number(t.credit) > 0).map((/** @type {any} */ t) => montant(t.credit, t.devise)).join(' · ');
    const dues = vue.pieces.filter((/** @type {any} */ p) => Number(p.reste) > 0);
    const prochaine = dues.map((/** @type {any} */ p) => p.echeance).filter(Boolean).sort()[0];
    const seule = vue.lien === 'piece';
    const montrees = vue.pieces.map((/** @type {any} */ p, /** @type {number} */ i) => [p, i]).filter((/** @type {any[]} */ [p, i]) => seule || toutVoir || recente(p) || Number(p.reste) > 0 || (ouverte && ouverte.genre === 'piece' && ouverte.i === i));
    const cachees = vue.pieces.length - montrees.length;
    const sel = ouverte && ouverte.genre === 'piece' ? vue.pieces[ouverte.i] : null;
    const selDevis = ouverte && ouverte.genre === 'devis' ? vue.devis[ouverte.i] : null;
    const ligne = (/** @type {any} */ p, /** @type {number} */ i) => {
      const ouv = sel === p;
      return `<tr class="${ouv ? 'ouverte' : ''}"><td><strong>${p.type === 'avoir' ? `${esc(L.avoir)} ` : ''}${esc(p.numero)}</strong>${recu(p) ? `<div class="recu">${recu(p)}</div>` : ''}</td>
        <td>${etiquette(L.date)}${esc(jour(p.date))}</td><td>${etiquette(L.echeance)}${p.echeance ? `<span class="court">${esc(L.echeanceCourt)}</span>${esc(jour(p.echeance))}` : '—'}</td>
        <td class="m">${etiquette(L.montant)}${esc(montant(p.net, p.devise))}</td>
        <td class="s">${p.statut ? `<span class="statut ${esc(/** @type {any} */ (PASTILLES)[p.statut] || p.statut)}">${esc(etat(p.statut))}</span>` : ''}</td>
        <td class="g"><button type="button" data-voir="${i}"${ouv ? ' aria-current="true"' : ''}>${esc(ouv ? L.ouverte : L.voir)}</button></td></tr>`;
    };
    const tuile = du.length
      ? `<section class="carte du"><span>${esc(L.vousDevez)}</span> ${du.map((/** @type {any} */ t) => `<strong>${esc(montant(t.du, t.devise))}</strong>`).join(' ')}
          <p class="aide">${dues.length ? esc(L.dues(dues.length, prochaine ? jour(prochaine) : '')) : ''}${credit ? ` · ${esc(L.dontCredit(credit))}` : ''}</p></section>`
      : credit ? `<section class="carte du rien"><strong>${esc(L.rienAPayer)}</strong><span>${esc(L.dontCredit(credit))}</span></section>`
      : `<section class="carte du rien"><strong>${esc(L.rienAPayer)}</strong><span>${esc(L.merci)}</span></section>`;
    const liste = `<section class="carte liste"><div class="carte-t"><h2>${esc(seule ? L.votrePiece : L.vosPieces)}</h2>${seule ? '' : `<small>${esc(toutVoir ? L.toutes : L.douzeMois)}</small>`}</div>
        ${vue.pieces.length ? `<table class="pieces"><tbody>${montrees.map((/** @type {any[]} */ [p, i]) => ligne(p, i)).join('')}</tbody></table>` : `<p>${esc(L.aucune)}</p>`}
        ${cachees > 0 ? `<button type="button" class="plus-anciennes" id="plus-anciennes">${esc(L.plusAnciennes(cachees))}</button>` : ''}</section>`;
    const devisVus = vue.devis.filter((/** @type {any} */ d) => toutVoir || recente(d) || d === selDevis || d.statut === 'en_attente').length;
    const tesDevis = vue.devis.length ? `<section class="carte liste devis-l"><div class="carte-t"><h2>${esc(L.vosDevis)}</h2>${devisVus < vue.devis.length ? `<small>${esc(L.douzeMois)} · <button type="button" class="lien" id="devis-tous">${esc(L.autresDevis(vue.devis.length - devisVus))}</button></small>` : ''}</div><table class="pieces devis"><tbody>
        ${vue.devis.map((/** @type {any} */ d, /** @type {number} */ i) => [d, i]).filter((/** @type {any[]} */ [d]) => toutVoir || recente(d) || d === selDevis || d.statut === 'en_attente').map((/** @type {any[]} */ [d, i]) => `<tr class="${selDevis === d ? 'ouverte' : ''}"><td><strong>${esc(d.numero)}</strong></td>
          <td>${etiquette(L.date)}${d.date ? esc(jour(d.date)) : '—'}</td><td>${etiquette(L.valable)}${d.validite ? `<span class="court">${esc(L.valableCourt)}</span>${esc(jour(d.validite))}` : '—'}</td>
          <td class="m">${etiquette(L.montant)}${esc(montantDevis(d))}</td>
          <td class="s"><span class="statut devis-${esc(d.statut)}">${esc(etat(d.statut))}</span></td>
          <td class="g"><button type="button" data-devis="${i}">${esc(selDevis === d ? L.ouvert : L.voir)}</button></td></tr>`).join('')}</tbody></table></section>` : '';
    // La colonne de droite : ce qui reste à payer sur la pièce ouverte, et le geste.
    let droite = '';
    const qui = vue.entreprise.name;
    if (sel) {
      const doc = sel.document, t = C.computeTotals(doc, vue.entreprise);
      const doit = Number(sel.reste) > 0, rendre = Number(sel.reste) < 0;
      // (1.390.388) Le fichier d'El Fatoora se propose quand il existe. Un bouton éteint, « après signature », ne disait rien à
      // un client de Berlin, et personne ne sait encore ici si cette facture sera signée.
      droite = `<section class="carte reste-carte"><span class="k">${esc(sel.reste === null ? (sel.type === 'avoir' ? L.avoir : L.montant) : rendre ? L.aVousRendre : L.reste)}</span>
          <strong class="reste-mt">${esc(sel.reste === null ? montant(sel.net, sel.devise) : montant(rendre ? String(sel.reste).replace('-', '') : sel.reste, sel.devise))}</strong>
          ${sel.payable ? `<button type="button" class="principal" id="payer">${carte}${esc(L.payer(montant(sel.reste, sel.devise)))}</button>
            <p class="aide">${esc(L.parCarte(qui))}</p>`
          : `<p class="aide">${esc(doit ? L.regler(qui) : rendre ? L.rendreDit(qui) : sel.type === 'avoir' ? L.avoirDit : L.rienSurPiece)}</p>`}
          ${recu(sel) ? `<p class="recu">${recu(sel)}</p>` : ''}</section>
        <section class="carte gestes-carte">${Number(t.withholding) > 0 && doit ? `<p class="note">${esc(L.retenue(C.money(t.withholding, devise(sel.devise), null, langue), qui))}</p>` : ''}
          <button type="button" id="imprimer">${fleche}${esc(L.pdf)}</button>
          ${doc.ttn ? `<button type="button" id="efacture" title="${esc(L.efactureDit)}">${fleche}${esc(L.efacture)}</button>` : ''}
          <p class="refus-paiement" role="alert" hidden></p></section>`;
    } else if (selDevis) {
      const d = selDevis;
      const dit = d.statut === 'en_attente' ? `${L.en_attente}${d.validite ? L.valableAu(jour(d.validite)) : ''}`
        : d.statut === 'expire' && d.validite ? L.expireLe(jour(d.validite)) : etat(d.statut);
      // (1.390.392) « Pour l'accepter, le devis dit comment » ne se dit qu'au devis qui attend encore une réponse : accepté,
      // refusé ou expiré, la phrase dit où on en est, et à qui écrire.
      const suite = d.statut === 'en_attente' ? L.accepter : d.statut === 'accepte' ? L.accepteDit(qui) : d.statut === 'refuse' ? L.refuseDit(qui) : L.expireDit(qui);
      droite = `<section class="carte reste-carte"><span class="k">${esc(L.devis)} ${esc(d.numero)}</span><strong class="reste-mt">${esc(montantDevis(d))}</strong><p class="aide">${esc(dit)}. ${esc(suite)}</p></section>
        <section class="carte gestes-carte"><button type="button" id="imprimer">${fleche}${esc(L.pdf)}</button></section>`;
    }
    const titreOuverte = sel ? titre(sel) : selDevis ? titre(selDevis) : '';
    // (1.390.388, M13) Sans pièce émise, la carte « Vos pièces » n'a rien à dire (« Aucune pièce émise » au-dessus d'un devis) ;
    // et le lien d'un seul devis montre ce devis, pas une liste d'un devis : la colonne de droite dit son numéro et son état.
    const avecListe = vue.pieces.length > 0 || (!seule && !vue.devis.length);
    const pied = !seule ? L.piedPieces(qui, vue.devis.length > 0) : selDevis ? L.piedDevis(qui) : L.piedPiece(qui);
    racine.innerHTML = `${entete()}
      <div class="grille">
        <div class="gauche">${seule ? '' : tuile}${avecListe ? liste : ''}
          ${sel || selDevis ? `<div class="papier"><iframe class="piece" sandbox="allow-same-origin" title="${esc(titreOuverte)}"></iframe></div>` : ''}${seule ? '' : tesDevis}</div>
        ${droite ? `<aside class="droite">${droite}</aside>` : ''}
      </div>
      <footer>${esc(pied)}</footer>`;
    racine.querySelectorAll('[data-voir]').forEach((b) => {
      /** @type {HTMLElement} */ (b).onclick = () => { ouverte = { genre: 'piece', i: Number(/** @type {HTMLElement} */ (b).dataset.voir) }; dessiner(); voirLaPiece(); };
    });
    racine.querySelectorAll('[data-devis]').forEach((b) => {
      /** @type {HTMLElement} */ (b).onclick = () => { ouverte = { genre: 'devis', i: Number(/** @type {HTMLElement} */ (b).dataset.devis) }; dessiner(); voirLaPiece(); };
    });
    const dt = document.getElementById('devis-tous');
    if (dt) dt.onclick = () => { toutVoir = true; dessiner(); };
    const pa = document.getElementById('plus-anciennes');
    if (pa) pa.onclick = () => { toutVoir = true; dessiner(); };
    const bp = /** @type {HTMLButtonElement | null} */ (document.getElementById('payer'));
    if (bp && sel) bp.onclick = () => { void payer(sel, bp); };
    const be = /** @type {HTMLButtonElement | null} */ (document.getElementById('efacture'));
    if (be && sel) be.onclick = () => { void telechargerEfacture(sel, be); };
    const ouvert = sel || selDevis;
    // Le tampon est une clé du gabarit d'impression, qui le traduit lui-même : il reste écrit en français ici.
    const tampon = sel ? (sel.statut === 'payee' ? 'Payée' : sel.statut === 'annulee' ? 'Annulée' : undefined) : undefined;
    const bi = document.getElementById('imprimer');
    if (bi && ouvert) bi.onclick = () => imprimer(ouvert.document, tampon);
    const cadre = /** @type {HTMLIFrameElement | null} */ (racine.querySelector('iframe.piece'));
    if (cadre && ouvert) {
      const zoom = Math.max(0.3, Math.min(1, Math.floor((cadre.clientWidth - 2) / 794 * 100) / 100));
      // Les mêmes pages que son PDF, puis la hauteur qu'elles font.
      cadre.onload = () => { try { C.mettreEnPage(cadre.contentDocument); const h = cadre.contentDocument?.documentElement.scrollHeight; if (h) cadre.style.height = `${h + 4}px`; } catch { /* la hauteur par défaut reste */ } };
      cadre.srcdoc = C.documentHtml(ouvert.document, vue.client, vue.entreprise, { preview: true, stampText: tampon, zoom });
    }
  }
  // Sur un téléphone, la pièce choisie est plus bas : on y descend.
  function voirLaPiece() {
    if (window.matchMedia('(max-width: 900px)').matches) racine.querySelector('.papier')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const carte = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg>';
  const fleche = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5M5 20h14"/></svg>';

  // « Payer en ligne » (brique 78 ; docs/paiement-en-ligne.md) : le serveur ouvre le paiement chez le
  // prestataire de l'entreprise, pour le reste à payer ; le client y paie, puis revient sur la page de
  // retour (retour.html), qui le ramène ici. Le lien se garde dans l'onglet pour ce retour seulement.
  /** @param {any} p @param {HTMLButtonElement} b */
  async function payer(p, b) {
    const dire = (/** @type {string} */ texte) => {
      const a = /** @type {HTMLElement} */ (racine.querySelector('.refus-paiement'));
      a.textContent = texte;
      a.hidden = false;
      b.disabled = false;
    };
    b.disabled = true;
    let r;
    try {
      r = await fetch('/v1/espace/payer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jeton, numero: p.numero }) });
    } catch {
      dire(L.coupure);
      return;
    }
    const lu = await r.json().catch(() => ({}));
    if (!r.ok || typeof lu.adresse !== 'string') {
      dire(motifDuRefus(r, lu, L.payerRefus));
      // Déjà réglée (l'avis du prestataire s'est perdu, ce clic l'a retrouvé) : l'espace se relit, elle s'affiche payée.
      if (lu.code === 'rien_a_payer') void ouvrir();
      return;
    }
    // La page de retour parle la langue de celle-ci.
    try { sessionStorage.setItem('skanfact.espace.langue', langue); } catch { /* elle prendra celle du navigateur */ }
    // Le retour ramène à CET espace, jamais à un abonnement payé avant dans l'onglet (14b).
    try { sessionStorage.setItem('skanfact.espace', jeton); sessionStorage.removeItem('skanfact.abonnement.retour'); } catch { /* la page de retour proposera de la fermer */ }
    location.assign(lu.adresse);
  }

  // La facture électronique que la TTN a validée (brique 141 ; docs/espace-client.md, E8) : c'est elle qui fait
  // foi. Le fichier vient du serveur, tel qu'il le garde, et s'enregistre sur l'appareil du client.
  /** @param {any} p @param {HTMLButtonElement} b */
  async function telechargerEfacture(p, b) {
    const dire = (/** @type {string} */ texte) => {
      const a = /** @type {HTMLElement} */ (racine.querySelector('.refus-paiement'));
      a.textContent = texte;
      a.hidden = false;
      b.disabled = false;
    };
    b.disabled = true;
    let r;
    try {
      r = await fetch('/v1/espace/efacture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jeton, type: p.type, numero: p.numero }) });
    } catch {
      dire(L.coupure);
      return;
    }
    const lu = await r.json().catch(() => ({}));
    if (!r.ok) { dire(motifDuRefus(r, lu, L.fichierRefus)); return; }
    b.disabled = false;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lu.xml], { type: 'application/xml' }));
    a.download = lu.nom;
    a.click();
  }

  // « Imprimer ou enregistrer en PDF » : une page à part, mise en page comme la v10 le fait pour son PDF
  // (resserrée, puis en vraies pages). La pièce n'exécute rien (« sandbox ») : elle s'affiche, et s'imprime
  // (« allow-modals »).
  /** @param {any} documentV10 @param {string | undefined} tampon */
  function imprimer(documentV10, tampon) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-same-origin allow-modals');
    f.className = 'impression';
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
    f.onload = () => {
      const d = f.contentDocument;
      if (d) { try { C.fitToPage(d); C.paginate(d); } catch { /* la page s'imprime telle quelle */ } }
      f.contentWindow?.print();
      setTimeout(() => f.remove(), 60_000);
    };
    f.srcdoc = C.documentHtml(documentV10, vue.client, vue.entreprise, { stampText: tampon });
    document.body.appendChild(f);
  }

  // Le montant d'un devis : son total TTC, calculé comme la v10 l'imprime (le même gabarit, la même fonction).
  /** @param {any} d */
  const montantDevis = (d) => C.money(C.computeTotals(d.document, vue.entreprise).totalTTC, d.document.currency || vue.entreprise.currency, null, langue);

  async function ouvrir() {
    if (!jeton) { refus(L.incomplet, L.incompletSuite); return; }
    let r;
    try {
      r = await fetch('/v1/espace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jeton }) });
    } catch {
      refus(L.muet, L.muetSuite, true);
      return;
    }
    const lu = await r.json().catch(() => ({}));
    if (!r.ok) { refus(L.ferme, motifDuRefus(r, lu, r.status >= 500 ? L.instant : L.lienMort), r.status >= 500); return; }
    // La fiche société telle que l'entreprise l'imprime : complétée de ses valeurs par défaut (les conditions d'un
    // devis, de paiement…) par la même fonction que la v10 (`migrateData`), sinon le client lirait une pièce sans elles.
    vue = { ...lu, entreprise: C.migrateData({ company: decoder(lu.entreprise) }).company, client: decoder(lu.client),
      pieces: lu.pieces.map((/** @type {any} */ p) => ({ ...p, document: decoder(p.document) })),
      devis: (lu.devis || []).map((/** @type {any} */ d) => ({ ...d, document: decoder(d.document) })) };
    // La langue de ce qu'on montre : l'anglais quand toutes les pièces du lien sont en anglais, le français sinon.
    const documents = [...vue.pieces, ...vue.devis].map((/** @type {any} */ x) => x.document);
    if (documents.length) parler(documents.every((/** @type {any} */ d) => (d.lang || vue.entreprise.defaultLang) === 'en') ? 'en' : 'fr');
    document.title = `${vue.entreprise.name} — ${L.onglet}`;
    if (vue.lien === 'piece' && vue.pieces[0]) piece(vue.pieces[0]);
    else if (vue.lien === 'piece' && vue.devis[0]) devis(vue.devis[0]);
    // Le lien d'un devis repris en brouillon après son envoi : il le dit, sans rien montrer.
    else if (vue.lien === 'piece') refus(L.pasEnvoyee, L.demandez(vue.entreprise.name));
    else releve();
  }
  void ouvrir();
})();
