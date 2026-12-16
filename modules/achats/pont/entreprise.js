// @ts-check
// Le pont du module Achats, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'un module demande de neuf au pont
// s'écrit dans son dossier, assemblé à la suite du pont). Posé à la 1.390.312 (16/12/2026) : les factures d'un dossier
// envoyées au serveur, qui les lit lui-même, l'ordinateur fermé (serveur/achats/lecture-fond.ts ; base 0262).
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle) return;
  /** @type {(methode: string, chemin: string, corps?: unknown) => Promise<any>} */
  const appel = w.Socle.porte('pont').appel;
  // Une facture du dossier, confiée au serveur : sa photo se dépose (réduite, comme celle de la pile : deposerAllege), puis
  // sa lecture se demande. Rend la fiche de la pièce ; la pile la recevra lue, ou pas lue avec sa raison.
  // (1.390.315) Une photo déjà déposée dont la demande de lecture a échoué garde sa pièce : le renvoi ne redemande que la
  // lecture (sans la garder, le fichier, oublié au dépôt, ne se renvoyait plus, et la photo serait partie deux fois).
  /** @type {Map<string, any>} */ const deposees = new Map();
  w.skanfact.ocrConfierAuServeur = async (/** @type {string} */ chemin, /** @type {{ nom: string, lot: string, rang: number }} */ o) => {
    const fiche = deposees.get(chemin) || await w.skanfact.deposerAllege(chemin);
    deposees.set(chemin, fiche);
    await appel('POST', '/achats/lectures-attente', { piece: fiche.file, nom: o.nom, lot: o.lot, rang: o.rang, fiche, ia: true });
    deposees.delete(chemin);
    return fiche;
  };
  // Ce qui attend encore d'être lu par le serveur, par lot.
  w.skanfact.lecturesEnAttente = async () => appel('GET', '/achats/lectures-attente');
})();
