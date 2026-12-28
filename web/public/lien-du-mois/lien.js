// @ts-check
// Le lien du mois (1.390.320 ; docs/cadrage/00-les-trois-parcours.md § 4 ter). Le comptable d'une entreprise, qui n'est
// pas sur SkanFact, ouvre le lien qu'elle lui a envoyé et télécharge les fichiers du mois qu'elle y a mis : un par un, ou
// tous d'un coup (un .zip). Rien ne change d'ici. Le jeton vit dans le fragment « # » de l'adresse : le navigateur ne
// l'envoie jamais, il part au serveur dans le corps d'une requête.
(function () {
  'use strict';
  const racine = /** @type {HTMLElement} */ (document.getElementById('lien'));
  const jeton = decodeURIComponent(location.hash.replace(/^#/, ''));
  const esc = (/** @type {unknown} */ x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const moisEnClair = (/** @type {string} */ m) => `${MOIS[Number(m.slice(5, 7)) - 1] || ''} ${m.slice(0, 4)}`;
  const jour = (/** @type {string} */ iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Tunis' });
  const taille = (/** @type {number} */ o) => (o < 1024 ? `${o} octets` : o < 1048576 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1048576).toFixed(1).replace('.', ',')} Mo`);
  const SORTES = /** @type {Record<string, string>} */ ({ 'application/pdf': 'PDF', 'text/csv': 'CSV', 'text/plain': 'TXT', 'image/jpeg': 'PHOTO', 'image/png': 'PHOTO', 'image/webp': 'PHOTO', 'application/xml': 'XML' });
  // (1.390.470) Avec les papiers des achats, un mois fait des dizaines de fichiers : ils se rangent par sorte, ce que le comptable saisit d'abord.
  const RANGS = /** @type {[string, (f: { type: string, achat?: boolean }) => boolean][]} */ ([['Les factures et les avoirs', (f) => !f.achat && f.type === 'application/pdf'],
    ['Les papiers des achats', (f) => !!f.achat], ['Les tableaux et les écritures', (f) => !f.achat && f.type !== 'application/pdf']]);

  // Au téléphone, un nom de fichier se coupe après un tiret ou un souligné, jamais au milieu d'un mot.
  const nomLisible = (/** @type {string} */ n) => `<b>${esc(n).replace(/[_-]/g, (c) => `${c}<wbr>`)}</b>`;

  /** @param {string} titre @param {string} texte */
  function refus(titre, texte) {
    racine.innerHTML = `<div class="refus" role="alert"><strong>${esc(titre)}</strong>${esc(texte)}</div>`;
  }

  /** @param {string} chemin @param {Record<string, unknown>} corps */
  async function demander(chemin, corps) {
    const r = await fetch(`/v1${chemin}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps), cache: 'no-store' });
    const texte = await r.text();
    /** @type {any} */ let lu;
    try { lu = texte ? JSON.parse(texte) : {}; } catch { lu = {}; }
    if (!r.ok) {
      const e = new Error(typeof lu.motif === 'string' ? lu.motif : 'Le serveur ne répond pas comme prévu : réessayez dans un instant.');
      /** @type {any} */ (e).statut = r.status;
      throw e;
    }
    return lu;
  }

  /** @param {{ nom: string, type: string, contenu: string }} f @param {string} [nom] */
  function enregistrer(f, nom) {
    const octets = Uint8Array.from(atob(f.contenu), (c) => c.charCodeAt(0));
    const adresse = URL.createObjectURL(new Blob([octets], { type: f.type }));
    const a = document.createElement('a');
    a.href = adresse;
    a.download = nom || f.nom;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
  }

  /** @param {any} v */
  function dessiner(v) {
    const fichiers = /** @type {{ nom: string, type: string, taille: number, achat?: boolean }[]} */ (v.fichiers || []);
    const ligne = (/** @type {typeof fichiers[number]} */ f) => `<li><span class="sorte">${esc(SORTES[f.type] || 'FICHIER')}</span><span class="nom">${nomLisible(f.nom)}<small>${esc(taille(f.taille))}</small></span>
          <button type="button" data-f="${fichiers.indexOf(f)}">Télécharger</button></li>`;
    const rangs = RANGS.map(([titre, est]) => ({ titre, l: fichiers.filter(est) })).filter((x) => x.l.length);
    const nom = String(v.entreprise || 'L\'entreprise');
    const initiales = nom.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || 'SF';
    const total = fichiers.reduce((s, f) => s + f.taille, 0);
    racine.innerHTML = `<header><span class="pastille" aria-hidden="true">${esc(initiales)}</span><div><h1>${esc(nom)} — ${esc(moisEnClair(String(v.mois)))}</h1>
        <p>Les fichiers du mois que ${esc(nom)} vous envoie par SkanFact. Ce lien vaut jusqu'au ${esc(jour(String(v.expireLe)))}.</p></div></header>
      <section class="carte"><div class="tete"><div><h2>${fichiers.length} fichier${fichiers.length > 1 ? 's' : ''}</h2><small>${esc(taille(total))} en tout</small></div>
        ${fichiers.length > 1 ? '<button type="button" class="principal" id="tout">Tout télécharger (.zip)</button>' : ''}</div>
        ${rangs.map((x) => `${rangs.length > 1 ? `<h3>${esc(x.titre)} <small>${x.l.length}</small></h3>` : ''}<ul class="fichiers">${x.l.map(ligne).join('')}</ul>`).join('')}
        <p class="erreur" id="erreur" role="alert" hidden></p></section>
      <p class="pied">Vous n'avez besoin d'aucun compte. Chaque ouverture de ce lien est notée, et ${esc(nom)} la voit. Les fichiers sont ceux du jour où le lien a été envoyé : pour un mois corrigé, demandez un nouveau lien.</p>`;
    const erreur = /** @type {HTMLElement} */ (document.getElementById('erreur'));
    /** @param {HTMLButtonElement} b @param {string | undefined} nomF */
    const prendre = async (b, nomF) => {
      const avant = b.textContent;
      b.disabled = true; b.textContent = 'Téléchargement…'; erreur.hidden = true;
      try {
        const f = await demander('/lien-du-mois/fichier', nomF ? { jeton, nom: nomF } : { jeton });
        enregistrer(f, nomF ? undefined : `${nom.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}-${v.mois}.zip`);
      } catch (e) {
        erreur.textContent = /** @type {Error} */ (e).message;
        erreur.hidden = false;
      } finally { b.disabled = false; b.textContent = avant; }
    };
    const tout = /** @type {HTMLButtonElement | null} */ (document.getElementById('tout'));
    if (tout) tout.onclick = () => { void prendre(tout, undefined); };
    racine.querySelectorAll('button[data-f]').forEach((b) => {
      const f = fichiers[Number(/** @type {HTMLElement} */ (b).dataset.f)];
      /** @type {HTMLButtonElement} */ (b).onclick = () => { void prendre(/** @type {HTMLButtonElement} */ (b), f && f.nom); };
    });
  }

  async function ouvrir() {
    if (jeton.length < 20) { refus('Ce lien est incomplet', 'Recopiez l\'adresse en entier, telle que vous l\'avez reçue (elle se termine par une longue suite de lettres et de chiffres).'); return; }
    try {
      dessiner(await demander('/lien-du-mois', { jeton }));
    } catch (e) {
      const x = /** @type {any} */ (e);
      refus(x.statut === 404 ? 'Ce lien n\'est plus valable' : 'Le lien ne s\'ouvre pas', String(x.message || '').replace(/^./, (c) => c.toUpperCase()));
    }
  }
  void ouvrir();
})();
