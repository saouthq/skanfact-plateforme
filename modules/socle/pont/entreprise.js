// @ts-check
// Le pont du socle, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'on demande de neuf au pont s'écrit ici, assemblé
// à sa suite). (1.390.388, Y18) Les droits de la personne suivent le serveur PENDANT que la page est ouverte.
//
// Le serveur juge chaque demande avec les rôles du jour ; la page, elle, gardait ceux de son ouverture : le menu, les listes et
// les gestes d'un rôle retiré restaient jusqu'au rechargement. Deux moments suffisent à le savoir :
//   - un refus du serveur (`skanfact-refus` : interdit, ou introuvable pour qui n'est plus de l'entreprise) : on lui demande tout
//     de suite quels rôles il connaît ;
//   - la relecture que la page fait déjà toutes les deux minutes et au retour sur l'onglet (`skanfact-relu`).
// Un droit en moins : la page se vide, dit pourquoi, et se relit (`skanfact-droits`, app-2.js). Un droit EN PLUS ne coupe
// personne : il se voit à la prochaine ouverture.
// (1.390.391) On compare ce que les rôles OUVRENT, pas leurs noms : un rôle retiré qui n'ouvrait rien de plus ne change rien.
// Et l'écran garde la main (`preventDefault`) tant qu'une saisie encore permise est ouverte : on le lui redemande à la page
// suivante et à la relecture suivante, jamais pendant un envoi.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle) return;
  const pont = w.Socle.porte('pont');
  let enCours = false, fini = false, luLe = Date.now();
  /** @type {any} */ let tenu = null; // ce que l'écran a fait attendre
  /** @param {any} detail */
  const fermer = (detail) => {
    if (fini) return;
    fini = window.dispatchEvent(new CustomEvent('skanfact-droits', { detail, cancelable: true }));
    tenu = fini ? null : { droits: detail.droits };
  };
  // Ce que la personne pouvait à l'ouverture et ne peut plus : une partie qui ne se lit plus, ou ne s'écrit plus ; un pouvoir.
  /** @param {any} d */
  const perdu = (d) => {
    const a = w.skanfact.droitsDossier(), liste = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
    return liste(d.cachees).some((/** @type {string} */ x) => !a.cachees.includes(x))
      || (d.tout === false && (!a.ecrivables || a.ecrivables.some((/** @type {string} */ x) => !liste(d.ecrivables).includes(x))))
      || ['responsable', 'messagerie', 'proprietaire', 'caisse', 'validerInventaire', 'choisirSeries', 'couts'].some((x) => a[x] === true && d[x] === false)
      || (!a.paieCachee && d.paieCachee === true);
  };
  /** @param {any} droits @param {boolean} [refusee] une écriture vient d'être refusée */
  const comparer = (droits, refusee) => {
    luLe = Date.now();
    if (!pont.rolesLus() || !droits || !Array.isArray(droits.roles)) return;
    if (perdu(droits)) fermer({ droits, refusee: !!refusee }); else tenu = null;
  };
  window.addEventListener('skanfact-relu', (e) => comparer(/** @type {CustomEvent} */ (e).detail));
  window.addEventListener('skanfact-refus', async (e) => {
    // Un refus pendant l'ouverture, ou pendant cette question-ci, ne relance rien. Des lectures refusées sont ordinaires (ce que
    // le rôle n'a jamais lu : la messagerie, les livres) : elles ne redemandent pas ce qui vient d'être lu.
    const lecture = /** @type {CustomEvent} */ (e).detail === 'GET';
    if (enCours || fini || !pont.rolesLus() || (lecture && Date.now() - luLe < 20_000)) return;
    enCours = true;
    try {
      comparer((await pont.appel('GET', pont.lectureDepuis())).droits, !lecture);
    } catch (x) {
      // Le dossier lui-même se refuse : la personne n'est plus de l'entreprise. Une coupure ou une panne ne décide de rien.
      if ([403, 404].includes(/** @type {any} */ (x).statut)) fermer({ sorti: true });
    } finally { enCours = false; }
  });
  const revoir = () => {
    if (!tenu || fini) return;
    if (pont.dossier.etat().occupe) setTimeout(revoir, 1000); else fermer(tenu);
  };
  window.addEventListener('hashchange', () => { if (tenu) setTimeout(revoir, 60); });
  window.addEventListener('skanfact-droits-revoir', revoir);
})();
