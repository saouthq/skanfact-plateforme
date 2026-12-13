// @ts-check
// Le pont du module Déclarations, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'un module demande de neuf
// au pont s'écrit dans son dossier, assemblé à la suite du pont ; posé au lot 1.301.0, le 07/11/2026). Il parle au
// serveur par la porte que le pont pose au socle (`Socle.porte('pont').appel`) et ajoute ses gestes à `window.skanfact`.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle) return;
  /** @type {(methode: string, chemin: string, corps?: unknown) => Promise<any>} */
  const appel = w.Socle.porte('pont').appel;
  // (1.301.0) Ce que le cabinet a fait des livres : ses déclarations de l'année (déposée le…, sa référence, ses cases) et la
  // période qu'il a validée. La Comptabilité de l'entreprise le dit à côté de ses propres chiffres ; sans le droit de lire
  // les livres, ou hors ligne, `null` : la page dit ce qu'elle sait, sans inventer.
  w.skanfact.livresDuCabinet = async (/** @type {number} */ annee) => {
    try {
      const [d, c] = await Promise.all([appel('GET', `/compta/declarations?annee=${Number(annee)}`), appel('GET', '/compta/cloture')]);
      return { annee: Number(annee), declarations: Array.isArray(d.declarations) ? d.declarations : [], valideJusqua: typeof c.jusqua === 'string' ? c.jusqua.slice(0, 10) : '' };
    } catch { return null; }
  };
  // (1.390.239, essai A du 12 et 14/09/2028) La banque que le cabinet suit : ses relevés de l'année (sinon de l'année d'avant),
  // ce qu'ils disent du solde et combien de leurs lignes il a rapprochées. La Trésorerie de la gérante était vide, et son
  // Rapprochement offert tel quel, pendant que le cabinet lisait le solde au relevé. `null` sans droit de lire, ou hors ligne.
  w.skanfact.banqueDuCabinet = async (/** @type {number} */ annee) => {
    try {
      for (const a of [Number(annee), Number(annee) - 1]) {
        const r = await appel('GET', `/compta/releves?annee=${a}`);
        const releves = (Array.isArray(r.releves) ? r.releves : []).map((/** @type {any} */ x) => ({
          banque: String(x.banque || ''), compte: String(x.compte || ''), du: String(x.du || ''), au: String(x.au || ''), soldeFin: Number(x.soldeFin) || 0,
          lignes: (x.lignes || []).length, rapprochees: (x.lignes || []).filter((/** @type {any} */ l) => l.rapprochement).length,
        }));
        if (releves.length) return { annee: a, releves };
      }
      return { annee: Number(annee), releves: [] };
    } catch { return null; }
  };
})();
