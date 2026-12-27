// (1.390.358, essai C : « l'inventaire sans import de comptage, 53 pages à saisir à la main ») Le fichier de comptage
// rempli en rayon devient le comptage de l'inventaire : chaque ligne se reconnaît par sa référence, sinon par son nom.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Resultat = { comptes: Record<string, number>; articles: number; lignes: number; nonReconnus: { ligne: number; texte: string }[]; refus: { ligne: number; texte: string; motif: string }[]; additionnes: string[]; titres: boolean };
const C = ecranDeLaPlateforme('core.js') as { comptageDepuisTableau: (data: unknown, texte: string) => Resultat };
const data = { catalog: [
  { id: 'dj16', label: 'Disjoncteur 16 A', code: 'DJ-16', unit: 'pièce', tracked: true },
  { id: 'cab', label: 'Câble électrique 2,5 mm²', code: '', unit: 'm', tracked: true },
  { id: 'vis', label: 'Vis inox', code: 'V200', unit: 'boîte', tracked: true },
  { id: 'pose', label: 'Pose d\'un tableau', code: 'POSE', tracked: false },
], purchases: [], documents: [], stockAdjustments: [], receptions: [] };

describe('(1.390.358) importer un comptage', () => {
  // (1.390.450) Un nom écrit sur deux lignes dans sa case, une ligne vide entre les deux : c'est le même article.
  it('une case sur plusieurs lignes se lit comme une seule ; les numéros restent ceux du fichier', () => {
    const r = C.comptageDepuisTableau(data, 'Désignation;Compté\n"Disjoncteur\n\n16 A";88\n\n;;\n"Ampoule\n\nLED";4');
    expect(r.comptes).toEqual({ dj16: 88 });
    expect(r.nonReconnus.map(x => x.ligne)).toEqual([5]);
  });

  it('par référence, puis par nom sans accents ; deux rayons s\'additionnent ; l\'inconnu et l\'illisible se disent', () => {
    const texte = [
      'Inventaire du 31/12 — Quincaillerie Mokhtar', '',
      'Réf.;Désignation;Emplacement;Selon SkanFact;Compté',
      'DJ-16;Disjoncteur;Allée A;93;88',
      ';cable electrique 2,5 mm²;Allée B;120,5;118,5',
      'V200;Vis inox;Allée C;40;12',
      'V200;Vis inox (réserve);Réserve;0;30',
      'XX-9;Ampoule LED;Allée D;5;4',
      'POSE;Pose d\'un tableau;;;1',
      ';Câble électrique 2,5 mm²;Réserve;;dix',
    ].join('\n');
    const r = C.comptageDepuisTableau(data, texte);
    expect(r.titres).toBe(true);
    expect(r.comptes).toEqual({ dj16: 88, cab: 118.5, vis: 42 });
    expect(r.articles).toBe(3);
    expect(r.lignes).toBe(4);
    expect(r.additionnes).toEqual(['Vis inox']);
    // Un article qui n'est pas suivi en stock (une prestation) ne se compte pas : il est inconnu de l'inventaire.
    expect(r.nonReconnus).toEqual([{ ligne: 8, texte: 'Ampoule LED' }, { ligne: 9, texte: 'Pose d\'un tableau' }]);
    expect(r.refus).toEqual([{ ligne: 10, texte: 'Câble électrique 2,5 mm²', motif: 'la quantité « dix » n\'est pas un nombre' }]);
  });

  it('sans titres : l\'article dans la première colonne, la quantité dans la dernière', () => {
    const r = C.comptageDepuisTableau(data, 'Disjoncteur 16 A\t88\nV200\t12');
    expect(r.titres).toBe(false);
    expect(r.comptes).toEqual({ dj16: 88, vis: 12 });
  });

  it('« Stock théorique » n\'est pas le comptage : la colonne « Quantité » l\'est', () => {
    const r = C.comptageDepuisTableau(data, 'Article;Stock théorique;Quantité\nVis inox;40;35');
    expect(r.comptes).toEqual({ vis: 35 });
  });
});
