// La langue de l'écran : le français, ou la langue factice (?langue=factice) qui montre ce qui
// déborde et ce qui a échappé au catalogue. Les réponses du serveur arrivent dans la même langue.
import { majuscule, motif, rendre, t, typoFr, type Langue, type Valeurs } from '../../textes/textes.ts';
import './textes.ts';

// (Sans page autour, un essai qui lit une phrase seule : le français.)
export const LANGUE: Langue = typeof location !== 'undefined' && new URLSearchParams(location.search).get('langue') === 'factice' ? 'factice' : 'fr';

// Un morceau de texte (un libellé), tel quel.
export const dire = (cle: string, valeurs: Valeurs = {}) => rendre(t(cle, valeurs), LANGUE);
// Une phrase entière (majuscule, point final).
// (1.390.64) Une phrase d'écran est de la prose : sa ponctuation double prend l'espace insécable (typoFr).
export const phrase = (cle: string, valeurs: Valeurs = {}) => {
  const s = rendre(motif(cle, valeurs), LANGUE);
  return LANGUE === 'fr' ? typoFr(s) : s;
};
// Un libellé avec sa majuscule, sans point (un titre, un bouton). Un libellé qui commence par un nombre n'en prend pas
// (« 95 % des requêtes », « 24 h »).
export const titre = (cle: string, valeurs: Valeurs = {}) => majuscule(dire(cle, valeurs));
