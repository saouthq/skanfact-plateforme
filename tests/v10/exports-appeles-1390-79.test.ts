// 1.390.79 — Une fonction que l'écran appelle existe dans ce que le moteur exporte. Le nettoyage du 30/11/2026 (1.390.72)
// avait retiré `monthsBetween` des exports du Cabinet alors que son pont l'appelait encore : la fiche d'un dossier ne
// s'ouvrait plus (« K.monthsBetween is not a function »), et seuls trois parcours à la souris l'ont vu, en ligne. Ce test
// lit chaque appel `K.…` (le moteur du Cabinet) et `C.…` (celui de l'entreprise) et exige qu'il soit exporté.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { scriptSansCommentaires } from '../../web/alleger.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

// Le code sans ses commentaires : un nom cité dans une explication n'est pas un appel. (1.390.387) Retirés comme à la mise en
// ligne : l'ancienne expression prenait la chaîne « image/* » pour le début d'un commentaire, et sautait des pages de code.
const appels = (nom: string, objet: string) => [...scriptSansCommentaires(nom, lireEcran(nom)).matchAll(new RegExp(`(?<![\\w.$])${objet}\\.([A-Za-z_$][\\w$]*)`, 'g'))].map((m) => m[1] ?? '');
const absents = (sources: string[], objet: string, exporte: Record<string, unknown>) =>
  [...new Set(sources.flatMap((s) => appels(s, objet)))].filter((n) => !(n in exporte)).sort();

describe('1.390.79 — ce que les écrans appellent, le moteur l\'exporte', () => {
  it('le Cabinet (écran et pont) n\'appelle aucune fonction de cabcore qui ne soit exportée', () => {
    const K = ecranDeLaPlateforme('cabinet/cabcore.js') as Record<string, unknown>;
    expect(Object.keys(K).length).toBeGreaterThan(50);
    expect(absents(['v10/cabinet/app.js', 'plateforme/pont-cabinet.js'], 'K', K)).toEqual([]);
  });

  it('l\'écran de l\'entreprise n\'appelle aucune fonction du moteur qui ne soit exportée', () => {
    const C = ecranDeLaPlateforme('core.js') as Record<string, unknown>;
    expect(Object.keys(C).length).toBeGreaterThan(200);
    // (1.390.387, L21) Le calcul d'une pièce lue se charge avec la première lecture. app.js n'en appelle qu'UNE fonction, une
    // fois la lecture chargée : une autre nommée ici partirait dans le vide pour qui n'a encore rien lu.
    expect(absents(['v10/app.js', 'v10/paie.js', 'v10/caisse.js', 'v10/facture-ticket.js', 'v10/remise.js', 'v10/releve.js', 'v10/lignes-achat.js', 'v10/virement.js', 'v10/scannette.js', 'v10/scanner-photo.js'], 'C', C)).toEqual(['examenLecture']);
    const lue = ecranDeLaPlateforme('lecture-piece.js') as Record<string, unknown>;
    expect(absents(['v10/app.js', 'v10/lecture.js', 'v10/paie.js', 'v10/caisse.js', 'v10/facture-ticket.js', 'v10/remise.js', 'v10/releve.js', 'v10/lignes-achat.js', 'v10/virement.js', 'v10/scannette.js', 'v10/scanner-photo.js'], 'C', lue)).toEqual([]);
  });
});
