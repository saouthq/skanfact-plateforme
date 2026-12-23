// @ts-check
// Le retour d'un paiement en ligne (brique 78 ; docs/paiement-en-ligne.md ; 14 § 2.2). Le client revient
// de chez le prestataire ; cette page demande au serveur où en est SON paiement (la demande et son secret
// sont dans le fragment « # »). Le serveur le redemande au prestataire : la page ne décide de rien, et
// ce qu'elle dit, c'est ce que le prestataire a confirmé.
(function () {
  'use strict';
  /** @type {any} */ const C = /** @type {any} */ (window).SkanCore;
  /** @type {any} */ const MOTS = /** @type {any} */ (window).SkanEspaceMots;
  const racine = /** @type {HTMLElement} */ (document.getElementById('retour'));
  const esc = (/** @type {unknown} */ x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fragment = location.hash.replace(/^#/, '');
  // Un prestataire qui ajoute sa référence à l'adresse ne coupe rien : on lit chaque nom jusqu'à « & » ou « ? ».
  const lire = (/** @type {string} */ nom) => { const m = new RegExp(`(?:^|[&?])${nom}=([^&?]*)`).exec(fragment); return m ? decodeURIComponent(m[1] ?? '') : ''; };
  const paiement = lire('paiement'), secret = lire('s'), echec = lire('echec') === '1';
  let jeton = '', abonnement = '', parlee = '';
  try {
    jeton = sessionStorage.getItem('skanfact.espace') || '';
    abonnement = sessionStorage.getItem('skanfact.abonnement.retour') || '';
    parlee = sessionStorage.getItem('skanfact.espace.langue') || '';
  } catch { /* sans eux, on propose de fermer la page */ }
  // L'abonné de SkanFact, parti de « Ton abonnement » (14b ; docs/abonnement.md B5) : il y revient, dans son entreprise
  // (posée avant de partir ; l'application rouvre l'onglet en la lisant).
  // Un associé parti de « Ton abonnement » de son Cabinet (lot 3, 23/10/2026) : « c: » et le cabinet.
  const deLAbonnement = /^(c:)?[0-9a-f-]{36}$/.test(abonnement);
  const duCabinet = abonnement.startsWith('c:');
  // (1.390.388, E11) Deux publics sur cette page : le client d'une entreprise, à qui l'on dit « vous » dans la langue de sa
  // pièce (mots.js), et l'abonné de SkanFact, qu'on tutoie comme dans toute l'application.
  const ABONNE = {
    ...MOTS.fr, r_ici: 'ton abonnement', r_revenir: 'Revenir à ton abonnement',
    r_muetDit: 'Vérifie ta connexion, puis recharge cette page : ton paiement sera vérifié.',
    r_recuSuite: 'Ton abonnement se met à jour tout seul : la facture y est marquée payée.',
    r_refuseDit: (/** @type {string} */ somme) => `Ce paiement de ${somme} n'est pas enregistré : écris à l'entreprise.`,
    r_echoueDit: (/** @type {string} */ somme, /** @type {string} */ ici) => `Le paiement de ${somme} n'a pas abouti : il n'est pas enregistré. Tu peux réessayer depuis ${ici}.`,
    r_coursDit: (/** @type {string} */ somme, /** @type {string} */ num) => `Le prestataire confirme ton paiement de ${somme} pour la facture ${num}.`,
    r_attenteDit: (/** @type {string} */ somme) => `Le prestataire n'a pas encore confirmé ton paiement de ${somme}. S'il est confirmé, il s'enregistrera tout seul sur la facture.`,
  };
  const langue = deLAbonnement ? 'fr' : parlee === 'fr' || parlee === 'en' ? parlee : MOTS.duNavigateur;
  const L = deLAbonnement ? ABONNE : MOTS[langue];
  document.documentElement.lang = langue;
  document.title = L.r_titre;
  { const attente = racine.querySelector('.r-vide'); if (attente) attente.textContent = L.r_verification; }
  const FLECHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const revenir = deLAbonnement
    ? `<a class="r-bouton" href="${duCabinet ? `/v10/cabinet/?c=${encodeURIComponent(abonnement.slice(2))}` : `/v10/?e=${encodeURIComponent(abonnement)}`}">${L.r_revenir} ${FLECHE}</a>`
    : jeton
      ? `<a class="r-bouton" href="/espace/#${encodeURIComponent(jeton)}">${L.r_revenir} ${FLECHE}</a>`
      : `<p>${L.r_fermer}</p>`;
  // Chaque état a son ton (ok : la menthe ; attente : l'ambre ; refus : le corail) et son icône, sans texte : le titre dit.
  const ICONES = {
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    attente: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>',
    refus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  };
  /** @typedef {{ montant: string, numero: string, etat: string }} Recu */
  /**
   * La carte : le haut sombre dit l'état ; dessous, le reçu (le montant, la facture, l'état) et la suite. Le pied « État lu
   * auprès du prestataire » ne vient qu'avec un reçu : sans réponse du serveur, rien n'a été lu.
   * @param {'ok' | 'attente' | 'refus'} ton @param {string} titre @param {string} texte @param {string} suite @param {Recu} [recu]
   */
  const dire = (ton, titre, texte, suite, recu) => {
    const corps = recu ? `<div class="r-montant"><span>${L.montant}</span><b>${esc(recu.montant)}</b></div>
        <dl class="r-lignes">
          <div><dt>${L.r_facture}</dt><dd>${esc(recu.numero)}</dd></div>
          <div><dt>${L.r_moyen}</dt><dd>${L.r_enLigne}</dd></div>
          <div><dt>${L.r_etat}</dt><dd><span class="r-pastille">${esc(recu.etat)}</span></dd></div>
        </dl>` : '';
    racine.innerHTML = `<section class="r-carte r-${ton}">
      <div class="r-tete"><span class="r-icone">${ICONES[ton]}</span><h1>${esc(titre)}</h1><p>${texte}</p></div>
      ${corps || suite ? `<div class="r-corps">${corps}${suite ? `<div class="r-suite">${suite}</div>` : ''}</div>` : ''}
    </section>${recu ? `
    <p class="r-pied"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${L.r_pied}</p>` : ''}`;
  };
  const devise = (/** @type {string} */ d) => (d === 'TND' ? 'DT' : d);

  /** @param {number} essai */
  async function verifier(essai) {
    let r;
    try {
      r = await fetch('/v1/espace/paiement', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paiement, s: secret }) });
    } catch {
      dire('attente', L.r_muet, L.r_muetDit, revenir);
      return;
    }
    const lu = await r.json().catch(() => ({}));
    if (!r.ok) { dire('refus', L.r_introuvable, esc(langue === 'fr' && r.status < 500 && r.status !== 429 && typeof lu.motif === 'string' ? lu.motif : L.r_introuvableDit), revenir); return; }
    const somme = C.money(Number(lu.montant), devise(lu.devise), null, langue);
    // Un numéro ne se coupe pas en fin de ligne (« FAC- » puis « 2026-002 »).
    const num = `<span class="r-num">${esc(lu.numero)}</span>`, enGras = `<b>${esc(somme)}</b>`;
    const recu = (/** @type {string} */ etat) => ({ montant: somme, numero: String(lu.numero ?? ''), etat });
    if (lu.etat === 'encaisse') {
      dire('ok', L.r_recu, L.r_recuDit(num), `${revenir}<p>${L.r_recuSuite}</p>`, recu(L.payee));
      return;
    }
    if (lu.etat === 'echoue') { dire('refus', L.r_refuse, L.r_refuseDit(enGras), revenir, recu(L.r_refusePastille)); return; }
    if (echec) { dire('refus', L.r_echoue, L.r_echoueDit(enGras, L.r_ici), revenir, recu(L.r_echouePastille)); return; }
    // Le prestataire n'a pas encore confirmé : on redemande un moment, puis on dit ce qui se passera.
    if (essai < 10) {
      dire('attente', L.r_cours, L.r_coursDit(enGras, num), '', recu(L.r_coursPastille));
      setTimeout(() => { void verifier(essai + 1); }, 2000);
      return;
    }
    dire('attente', L.r_attente, L.r_attenteDit(enGras), revenir, recu(L.r_attentePastille));
  }

  if (!paiement || !secret) dire('refus', L.r_incomplet, L.r_incompletDit, revenir);
  else void verifier(0);
})();
