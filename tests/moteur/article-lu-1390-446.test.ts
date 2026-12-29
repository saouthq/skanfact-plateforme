// (1.390.446) L'article qu'une ligne lue sur une facture désigne (`articlesLus`, core-1.js), et ceux qu'on en crée (`articlesDesLignes`,
// lignes-achat.js) : la référence que le fournisseur écrit fait son code, le reste son nom. Deux références font deux articles, même nom ou pas.

import { describe, expect, it } from 'vitest';
import { codeDeLEcran } from '../../serveur/v10/teif.ts';

type Obj = Record<string, unknown>;
type Article = { id: string; label: string; code: string; tracked: boolean; unitCost: number };
const C = codeDeLEcran<{ articlesLus: (data: Obj, lignes: Obj[]) => (l: Obj) => { id: string } | null; refDeLigne: (l: Obj) => string; nomDeLigne: (l: Obj) => string;
  poserArticleLu: (l: Obj, a: Obj | null) => Obj; ligneDeFrais: (label: string, qty: number | null, code: string) => boolean;
  categorieDeCharge: (c?: string) => boolean }>('core.js');
const A = codeDeLEcran<{ articlesDesLignes: (l: Obj[], rangs: number[], p: Obj, d: Obj, c: Obj, s: Obj | null) => { articles: Article[]; liens: { rang: number; article: Article }[] } }>('lignes-achat.js');

const CO = { currency: 'DT' }, USD = { currency: 'USD', exchangeRate: 3.1 };
const ligne = (ref: string, nom: string, o: Obj = {}) => ({ ...(ref ? { ref } : {}), label: ref && nom ? `${ref} ${nom}` : ref || nom, qty: 2, unitPrice: 10, ...o });
const quoi = (catalog: Obj[], lignes: Obj[]) => { const de = C.articlesLus({ catalog }, lignes); return lignes.map(l => de(l)?.id ?? null); };

describe('la référence et le nom d\'une ligne lue', () => {
  it('la référence se retire de la désignation ; retouchée à la main, elle ne vaut plus', () => {
    expect([C.refDeLigne(ligne('PL-1001', 'Poulie de 80')), C.nomDeLigne(ligne('PL-1001', 'Poulie de 80'))]).toEqual(['PL-1001', 'Poulie de 80']);
    expect(C.nomDeLigne({ ref: 'PL-1001', label: 'pl-1001 — Poulie de 80' })).toBe('Poulie de 80');
    expect(C.nomDeLigne({ ref: 'BT-22', label: 'Courroie BT-22' })).toBe('Courroie BT-22');
    expect([C.refDeLigne({ ref: 'PL-1001', label: 'Poulie neuve' }), C.nomDeLigne({ ref: 'PL-1001', label: 'PL-1001' })]).toEqual(['', 'PL-1001']);
  });

  it('un article se reconnaît à sa référence même sous un autre nom, ou à son nom ; en stock seulement', () => {
    const cat = [{ id: 'a', code: 'pl 1001', label: 'Poulie', tracked: true }, { id: 'b', code: '', label: 'Courroie', tracked: true }, { id: 'c', code: '12', label: 'Vis', tracked: true }, { id: 'd', code: 'ZZ-9000', label: 'Pose', tracked: false }];
    // « 12 » est trop court pour désigner quelqu'un tout seul : une référence du fournisseur tombe par hasard sur un code maison.
    expect(quoi(cat, [ligne('PL-1001', 'PULLEY 80MM'), ligne('', 'courroie'), ligne('BT-22', 'Courroie'), ligne('12', 'Screw'), ligne('12', 'Vis'), ligne('ZZ-9000', 'Pose')])).toEqual(['a', 'b', 'b', null, 'c', null]);
    expect(quoi(cat, [ligne('12', 'Screw')])).toEqual([null]);
  });

  it('deux références font deux articles, même s\'ils portent le même nom ; et un nom porté deux fois ne désigne personne', () => {
    const cat = [{ id: 'a', code: 'LED-1001', label: 'Ampoule LED', tracked: true }];
    expect(quoi(cat, [ligne('LED-1001', 'Ampoule LED'), ligne('LED-1002', 'Ampoule LED')])).toEqual(['a', null]);
    expect(quoi([...cat, { id: 'b', code: 'LED-1002', label: 'Ampoule LED', tracked: true }], [ligne('LED-1002', 'Ampoule LED'), ligne('', 'Ampoule LED')])).toEqual(['b', null]);
    // Un article archivé ne cache pas le vivant.
    expect(quoi([{ id: 'v', label: 'Ampoule LED', tracked: true, archived: true }, { id: 'w', label: 'Ampoule LED', tracked: true }], [ligne('', 'Ampoule LED')])).toEqual(['w']);
  });

  it('une référence que la pièce donne à plusieurs couleurs ne désigne pas la première', () => {
    const cat = [{ id: 'noire', code: 'CH-900', label: 'Chaise noire', tracked: true }, { id: 'blanche', code: '', label: 'Chaise blanche', tracked: true }];
    expect(quoi(cat, [ligne('CH-900', 'Chaise noire'), ligne('CH-900', 'Chaise blanche'), ligne('CH-900', 'Chaise rouge')])).toEqual(['noire', 'blanche', null]);
    expect(quoi(cat, [ligne('CH-900', 'Black chair')])).toEqual(['noire']);
  });

  it('la ligne prend le nom de son article et entre en stock', () => {
    expect(C.poserArticleLu({ ref: 'PL-1001', label: 'PL-1001 PULLEY', qty: 4 }, { id: 'a', label: 'Poulie' })).toEqual({ label: 'Poulie', qty: 4, itemId: 'a', destination: 'stock' });
    expect(C.poserArticleLu({ label: 'Papier' }, null)).toEqual({ label: 'Papier' });
  });

  it('« Achats de marchandises » ne dit pas une charge ; « Assurances », si ; une catégorie à soi ne dit rien', () => {
    expect(['Achats de marchandises', 'Achats de matières premières', 'Assurances', 'Divers', 'Import Chine', '', undefined].map(c => C.categorieDeCharge(c))).toEqual([false, false, true, true, false, false, false]);
  });

  it('le transport écrit en ligne est un frais ; avec une référence ou une quantité, c\'est un article', () => {
    expect([C.ligneDeFrais('OCEAN FREIGHT', 1, ''), C.ligneDeFrais('Assurance', null, ''), C.ligneDeFrais('Emballage carton', 40, ''), C.ligneDeFrais('Port USB', 1, 'USB-3')]).toEqual([true, true, false, false]);
    // « Frais de port », « Port et emballage » en tête ; « Poisson frais », « Carte à un port » sont des marchandises.
    expect(['Frais de port', 'Port et emballage', 'Port', 'Poisson frais', 'Carte à un port', 'Port USB'].map(x => C.ligneDeFrais(x, 1, ''))).toEqual([true, true, true, false, false, false]);
  });
});

describe('les articles créés depuis les lignes lues', () => {
  it('la référence fait le code, le reste fait le nom ; deux références de même nom, deux articles ; la même, un seul', () => {
    // (1.390.486) Deux articles du même nom prennent leur référence dans leur nom : rien d'autre ne les distinguerait sur une facture.
    const l = [ligne('LED-1001', 'Ampoule LED'), ligne('LED-1002', 'Ampoule LED'), ligne('LED-1001', 'Ampoule LED'), ligne('', 'Fil de cuivre')];
    const r = A.articlesDesLignes(l, [0, 1, 2, 3], USD, { catalog: [] }, CO, null);
    expect(r.articles.map(a => [a.label, a.code, a.tracked, a.unitCost])).toEqual([['Ampoule LED LED-1001', 'LED-1001', true, 31], ['Ampoule LED LED-1002', 'LED-1002', true, 31], ['Fil de cuivre', '', true, 31]]);
    expect(r.liens.map(x => x.article.code)).toEqual(['LED-1001', 'LED-1002', 'LED-1001', '']);
  });

  it('une référence déjà prise ne se donne pas deux fois ; un article connu se rattache, un article qu\'on ne suit pas attend la personne', () => {
    const cat = { catalog: [{ id: 'n', code: 'CH-900', label: 'Chaise noire', tracked: true }, { id: 'p', code: '', label: 'Pose', tracked: false }] };
    const l = [ligne('CH-900', 'Chaise noire'), ligne('CH-900', 'Chaise rouge'), ligne('PO-1', 'Pose')];
    const r = A.articlesDesLignes(l, [0, 1, 2], USD, cat, CO, null);
    expect(r.liens.map(x => [x.rang, x.article.id === 'n' ? 'n' : x.article.label])).toEqual([[0, 'n'], [1, 'Chaise rouge']]);
    expect(r.articles.map(a => [a.label, a.code])).toEqual([['Chaise rouge', '']]);
  });
});
