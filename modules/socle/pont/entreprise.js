// @ts-check
// Le pont du socle, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'on demande de neuf au pont s'écrit ici, assemblé
// à sa suite). (1.390.388, Y18) Les droits de la personne suivent le serveur PENDANT que la page est ouverte.
//
// Le serveur juge chaque demande avec les rôles du jour ; la page, elle, gardait ceux de son ouverture : le menu, les listes et
// les gestes d'un rôle retiré restaient jusqu'au rechargement. Deux moments suffisent à le savoir :
//   - un refus du serveur (`skanfact-refus` : interdit, ou introuvable pour qui n'est plus de l'entreprise) : on lui demande tout
//     de suite quels rôles il connaît ;
//   - la relecture que la page fait déjà toutes les deux minutes et au retour sur l'onglet (`skanfact-relu`).
// Un rôle en moins : la page se vide, dit pourquoi, et se relit (`skanfact-droits`, app-2.js). Un rôle EN PLUS ne coupe
// personne : il se voit à la prochaine ouverture.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle) return;
  const pont = w.Socle.porte('pont');
  let enCours = false, fini = false, luLe = Date.now();
  /** @param {{ sorti?: boolean }} [detail] */
  const fermer = (detail) => { if (fini) return; fini = true; window.dispatchEvent(new CustomEvent('skanfact-droits', { detail: detail || {} })); };
  /** @param {any} droits */
  const comparer = (droits) => {
    luLe = Date.now();
    const avant = /** @type {string[] | null} */ (pont.rolesLus()), maintenant = droits && Array.isArray(droits.roles) ? droits.roles.map(String) : null;
    if (avant && maintenant && avant.some((r) => !maintenant.includes(r))) fermer();
  };
  window.addEventListener('skanfact-relu', (e) => comparer(/** @type {CustomEvent} */ (e).detail));
  window.addEventListener('skanfact-refus', async (e) => {
    // Un refus pendant l'ouverture, ou pendant cette question-ci, ne relance rien. Des lectures refusées sont ordinaires (ce que
    // le rôle n'a jamais lu : la messagerie, les livres) : elles ne redemandent pas ce qui vient d'être lu.
    if (enCours || fini || !pont.rolesLus() || (/** @type {CustomEvent} */ (e).detail === 'GET' && Date.now() - luLe < 20_000)) return;
    enCours = true;
    try {
      comparer((await pont.appel('GET', pont.lectureDepuis())).droits);
    } catch (x) {
      // Le dossier lui-même se refuse : la personne n'est plus de l'entreprise. Une coupure ou une panne ne décide de rien.
      if ([403, 404].includes(/** @type {any} */ (x).statut)) fermer({ sorti: true });
    } finally { enCours = false; }
  });
})();
