// @ts-check
// La place de chaque objet dans sa liste, et ce qui a vraiment changé ailleurs (revue du 23/12/2026, UE10). Deux règles pures,
// assemblées à la suite du pont (modules/assemblage.json), qui les appelle une fois la page chargée.
//
// Le rang envoyé au serveur était la place dans la liste : supprimer une vieille facture déplaçait toutes les suivantes, et
// l'enregistrement les renvoyait toutes. L'autre poste lisait « 281 pièces faites ou changées » pour une seule suppression.
// Le serveur trie par rang : un trou ne le gêne pas, seul l'ordre compte.
(function () {
  'use strict';
  /**
   * Le rang de chaque objet d'une liste, dans l'ordre de la page : celui que le serveur a, tant que l'ordre tient ; un objet
   * neuf ou déplacé prend la place juste après le précédent, et ne pousse les suivants que s'il n'y a pas de trou.
   * @param {string[]} cles @param {(cle: string) => number | null | undefined} connu
   */
  const poser = (cles, connu) => {
    let dernier = -1, pose = false;
    return cles.map((cle) => {
      const r = connu(cle);
      // Deux objets peuvent avoir le même rang au serveur (deux postes ont ajouté en même temps) : il départage par la clé.
      const garde = typeof r === 'number' && (r > dernier || (r === dernier && !pose));
      dernier = garde ? /** @type {number} */ (r) : dernier + 1;
      pose = !garde;
      return dernier;
    });
  };
  /** Le rang d'un objet qu'on ajoute au bout : après le plus grand, et jamais avant la longueur de la liste. @param {number} longueur @param {Iterable<number | null>} rangs */
  const auBout = (longueur, rangs) => { let r = longueur; for (const x of rangs) if (x !== null && x >= r) r = x + 1; return r; };
  /** Le rang d'une pièce de vente faite à l'instant. @param {any[]} liste la page @param {Map<string, { rang: number | null }>} vu ce que le serveur a */
  const pieceAuBout = (liste, vu) => auBout(liste.length, [...vu].filter(([k]) => k.startsWith('documents\u0000')).map(([, x]) => x.rang));
  /** @param {any} v @returns {any} */
  const trie = (v) => (Array.isArray(v) ? v.map(trie) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((c) => [c, trie(v[c])])) : v);
  /** Le même contenu, dans quelque ordre que la base rende ses champs : un objet renvoyé pour sa seule place dans la liste n'est pas « changé
   *  ailleurs », la page prend sa révision et c'est tout. @param {string} json @param {any} contenu */
  const memeContenu = (json, contenu) => JSON.stringify(trie(JSON.parse(json))) === JSON.stringify(trie(contenu));
  /** @type {any} */ (window).SkanRangs = { poser, auBout, pieceAuBout, memeContenu };
})();
