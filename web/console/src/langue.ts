// Les textes de la console, avec la typographie française : une espace fine insécable devant « : ; ? ! » et à
// l'intérieur des guillemets. Sans elle, le navigateur coupe la ligne juste avant le signe (« en place » en fin de
// ligne, « : dans l'application » au début de la suivante). Le catalogue (textes/) garde des espaces ordinaires :
// la typographie se pose au moment d'afficher, ici, et sur ce que le serveur répond (contexte.ts).
import { dire as direBrut, LANGUE, phrase as phraseBrute, titre as titreBrut } from '../../src/langue.ts';
import type { Valeurs } from '../../../textes/index.ts';

const FINE = '\u202f';
// « 45,500 DT HT » reste d'un seul tenant. Un nombre qui suit un deux-points reste avec lui (« Complet : 1 », jamais « Complet : » puis « 1 » à la ligne) ; un
// nombre reste avec ce qu'il compte ou son unité (« 4 processeurs », « 300 ms », « 1 % » : jamais « 300 » en fin de
// ligne et « ms » au début de la suivante).
export const typo = (s: string) => s.replace(/ ([:;?!»])/g, `${FINE}$1`).replace(/« /g, `«${FINE}`).replace(/: (\d)/g, ':\u00a0$1')
  .replace(/(\d) (?=[\p{L}%])/gu, '$1\u00a0').replace(/DT (?=(?:HT|TTC)(?!\p{L}))/gu, 'DT\u00a0');

export { LANGUE };
export const dire = (cle: string, valeurs: Valeurs = {}) => typo(direBrut(cle, valeurs));
export const phrase = (cle: string, valeurs: Valeurs = {}) => typo(phraseBrute(cle, valeurs));
export const titre = (cle: string, valeurs: Valeurs = {}) => typo(titreBrut(cle, valeurs));
// Un compte nul, au singulier ou au pluriel : les clés `<cle>_0`, `<cle>_1` et `<cle>_n` (« aucun dossier », « un
// dossier », « 4 dossiers »), `{n}` posé dans les trois.
export const selon = (n: number, cle: string, valeurs: Valeurs = {}) => dire(`${cle}_${n === 0 ? '0' : n === 1 ? '1' : 'n'}`, { n, ...valeurs });
// Une majuscule en tête (un morceau de texte posé seul : une cellule, une puce). Un texte qui commence par un nombre la
// garde en minuscule : « 6 pièces », jamais « 6 Pièces ».
export const maj = (s: string) => {
  const i = s.search(/[\p{L}\p{N}]/u);
  return i < 0 || !/\p{L}/u.test(s.charAt(i)) ? s : s.slice(0, i) + s.charAt(i).toUpperCase() + s.slice(i + 1);
};
// Un morceau de texte devenu une phrase : sa majuscule et son point, s'il n'en a pas déjà un (un compte, une énumération).
export const enPhrase = (s: string) => maj(/[.!?…]$/.test(s) ? s : `${s}.`);
// (1.390.527) Ce que quelqu'un a écrit (un motif, un message), entre guillemets qui ne le quittent pas : des espaces ordinaires laissaient un « » » seul au début d'une ligne.
export const cite = (s: string) => `«${FINE}${s}${FINE}»`;
// Un texte posé d'avance dans un champ : on l'enregistre tel quel, ses espaces redeviennent ordinaires (une recherche ne retrouverait pas une espace insécable).
export const pourUnChamp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
