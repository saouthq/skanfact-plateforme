// Un article acheté se suit en stock (1.390.488 ; docs/achats.md). Un importateur met son catalogue dans SkanFact, puis y donne la facture de son fournisseur : ses articles
// étaient là sans être SUIVIS, et leurs lignes partaient en charge, sans stock ni coût de revient. Le calcul seul, sans écran. Données inventées.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Article = Obj & { id: string; tracked: boolean; label: string };
type Lien = { rang: number; article: Article };
const C = ecranDeLaPlateforme('core.js') as {
  peutSeSuivre: (c: unknown) => boolean;
  articlesHorsStock: (data: unknown, p: unknown) => { liens: Lien[]; articles: Article[] };
  mettreEnStock: (data: unknown, p: unknown, rangs?: number[]) => { liens: Lien[]; suivis: Article[] };
  articlesLus: (data: unknown, lignes: unknown[], tous?: boolean) => (l: unknown) => Article | null;
  coutsDeRevient: (data: unknown, p: unknown) => { label: string; suivi: boolean; apres: number | null }[];
  stockOf: (data: unknown, id: string) => { qty: number; value: number };
  planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: Obj) => { stock: boolean; lignes: { objet: Obj }[] };
  appliquerImport: (data: unknown, plan: unknown, company: unknown, opts: Obj) => unknown;
};
type Plan = { aSuivre: Article[]; lignes: Obj[] };
const L = ecranDeLaPlateforme('lignes-achat.js') as {
  plan: (texte: string, data: unknown, piece: unknown, company: unknown, choix: Obj) => Plan;
  construire: (p: Plan, piece: unknown, company: unknown, supplier: unknown, creer: string, suivre?: boolean) => { articles: Article[]; lignes: Obj[]; suivis: string[] };
};
const CO = { currency: 'DT', regime: 'reel', country: 'Tunisie', activity: 'gros' };
const article = (id: string, code: string, label: string, plus: Obj = {}) => ({ id, code, label, unit: '', unitPrice: 0, vatRate: 19, tracked: false, initialQty: 0, initialCost: 0, initialDate: '2026-01-01', ...plus });
const ligne = (label: string, qty: number, prix: number, plus: Obj = {}) => ({ label, qty, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const donnees = (catalog: Obj[], lines: Obj[], plus: Obj = {}) => {
  const achat = { id: 'a1', kind: 'facture', number: 'BH-1', date: '2026-12-10', supplierId: 'bh', currency: 'USD', exchangeRate: 3, fees: 0, payments: [], lines, ...plus };
  return { achat, data: { company: CO, catalog, purchases: [achat], suppliers: [{ id: 'bh', name: 'Bright Home', country: 'Chine' }], documents: [], receptions: [], stockAdjustments: [], clients: [], accounts: [] } };
};

describe('l\'article d\'un achat qui attend d\'être suivi en stock', () => {
  it('une ligne dont l\'article est au catalogue sans être suivi ; ni un service, ni un kit, ni un archivé, ni un frais, ni un bien, ni une quantité nulle', () => {
    const { data, achat } = donnees([article('l', 'L-1', 'Lanterne L-1'), article('p', 'P-1', 'Plateau P-1'), article('s', 'S-1', 'Pose', { nature: 'services' }), article('k', 'K-1', 'Coffret', { composants: [{ itemId: 'l', qty: 2 }] }),
      article('v', 'V-1', 'Vieux vase', { archived: true }), article('d', 'D-1', 'Miroir', { tracked: true }), article('t', '', 'Transport')],
    [ligne('Lanterne L-1', 10, 4, { itemId: 'l' }), ligne('plateau p-1', 5, 6), ligne('Pose', 2, 9, { itemId: 's' }), ligne('Coffret', 2, 9, { itemId: 'k' }), ligne('Vieux vase', 2, 9, { itemId: 'v' }), ligne('Miroir', 2, 9, { itemId: 'd', destination: 'stock' }),
      ligne('Transport', 1, 90, { itemId: 't' }), ligne('Lanterne L-1', 1, 4, { itemId: 'l', destination: 'immobilisation' }), ligne('Lanterne L-1', 0, 4, { itemId: 'l' }), ligne('Lanterne L-1', 3, 4, { itemId: 'l' }), ligne('Inconnu', 3, 4)]);
    const x = C.articlesHorsStock(data, achat);
    // La même lanterne sur deux lignes : deux lignes, un seul article.
    expect([x.liens.map((y) => [y.rang, y.article.id]), x.articles.map((c) => c.id)]).toEqual([[[0, 'l'], [1, 'p'], [9, 'l']], ['l', 'p']]);
    expect(C.articlesHorsStock(data, null)).toEqual({ liens: [], articles: [] });
    expect([C.peutSeSuivre(null), C.peutSeSuivre(article('x', '', 'X')), C.peutSeSuivre(article('x', '', 'X', { tracked: true }))]).toEqual([false, true, false]);
  });

  it('les suivre : leurs lignes entrent en stock, leur quantité et leur coût de revient suivent ; avant, rien', () => {
    const { data, achat } = donnees([article('l', 'L-1', 'Lanterne L-1'), article('p', 'P-1', 'Plateau P-1'), article('m', 'M-1', 'Miroir', { tracked: true })],
      [ligne('Lanterne L-1', 10, 4, { itemId: 'l' }), ligne('Plateau P-1', 5, 6, { itemId: 'p' }), ligne('Miroir', 2, 15, { itemId: 'm', destination: 'stock' })]);
    // La douane, 300 DT : les 100 dollars de marchandise se la partagent selon leur valeur.
    Object.assign(data, { purchases: [achat, { id: 'd1', kind: 'facture', number: 'IM4', date: '2026-12-11', supplierId: 'x', currency: 'DT', exchangeRate: 1, fees: 0, payments: [], approchePour: 'a1', lines: [ligne('Droits de douane', 1, 300)] }] });
    const lus = () => C.coutsDeRevient(data, achat).map((x) => [x.label, x.suivi, x.apres]);
    expect([lus(), C.stockOf(data, 'l').qty]).toEqual([[['Miroir', true, 195]], 0]);
    const r = C.mettreEnStock(data, achat);
    expect([r.suivis.map((c) => c.id), achat.lines.map((l) => (l as Obj).destination)]).toEqual([['l', 'p'], ['stock', 'stock', 'stock']]);
    // 1 dollar revient à 6 DT (3 de change, 3 de douane), pour les trois.
    expect(lus()).toEqual([['Lanterne L-1', true, 24], ['Plateau P-1', true, 36], ['Miroir', true, 90]]);
    expect([C.stockOf(data, 'l').qty, C.stockOf(data, 'p').qty, C.stockOf(data, 'l').value]).toEqual([10, 5, 240]);
    // Plus rien n'attend, et le refaire ne change rien.
    expect([C.articlesHorsStock(data, achat).liens, C.mettreEnStock(data, achat)]).toEqual([[], { liens: [], suivis: [] }]);
  });

  it('seulement les lignes demandées ; une ligne lue par l\'IA prend le nom de son article, une ligne retouchée garde le sien ; « en stock » sans suivi attend aussi', () => {
    const { data, achat } = donnees([article('l', 'L-1', 'Lanterne L-1'), article('p', 'P-1', 'Plateau P-1'), article('v', 'V-1', 'Vase V-1')],
      [ligne('L-1 Lanterne', 10, 4, { ref: 'L-1' }), ligne('Plateau en cuivre, retouché', 5, 6, { itemId: 'p' }), ligne('Vase V-1', 2, 5, { itemId: 'v', destination: 'stock' })]);
    expect(C.articlesHorsStock(data, achat).liens.map((x) => x.rang)).toEqual([0, 1, 2]);
    C.mettreEnStock(data, achat, [0, 1]);
    expect(achat.lines.map((l) => [(l as Obj).label, (l as Obj).itemId, (l as Obj).destination])).toEqual([['Lanterne L-1', 'l', 'stock'], ['Plateau en cuivre, retouché', 'p', 'stock'], ['Vase V-1', 'v', 'stock']]);
    expect(data.catalog.map((c) => c.tracked)).toEqual([true, true, false]);
  });

  it('un article suivi après sa facture : la ligne restée en charge entre en stock, et lui ne « devient » pas suivi ; archivé, on n\'y touche pas', () => {
    const { data, achat } = donnees([article('l', 'L-1', 'Lanterne L-1', { tracked: true }), article('p', 'P-1', 'Plateau P-1'), article('v', 'V-1', 'Vase V-1', { tracked: true, archived: true })],
      [ligne('Lanterne L-1', 10, 4, { itemId: 'l' }), ligne('Plateau P-1', 5, 6, { itemId: 'p' }), ligne('Vase V-1', 2, 5, { itemId: 'v' }), ligne('Lanterne L-1', 3, 4, { itemId: 'l', destination: 'stock' })]);
    expect(C.articlesHorsStock(data, achat).liens.map((x) => [x.rang, x.article.id])).toEqual([[0, 'l'], [1, 'p']]);
    const r = C.mettreEnStock(data, achat);
    expect([r.liens.map((x) => x.rang), r.suivis.map((c) => c.id), achat.lines.map((l) => (l as Obj).destination)]).toEqual([[0, 1], ['p'], ['stock', 'stock', 'charge', 'stock']]);
    expect(C.stockOf(data, 'l').qty).toBe(13);
  });

  it('la facture lue reconnaît un article non suivi seulement quand on le demande, et un article suivi passe devant', () => {
    const { data } = donnees([article('nu', 'L-101', 'Lanterne'), article('la', 'P-201', 'Plateau', { tracked: true }), article('jumeau', 'P-201', 'Plateau')], []);
    const l = ligne('L-101 Lanterne', 1, 4, { ref: 'L-101' }), p = ligne('P-201 Plateau', 1, 4, { ref: 'P-201' });
    const [suivis, tous] = [C.articlesLus(data, [l, p]), C.articlesLus(data, [l, p], true)];
    expect([suivis(l)?.id ?? null, suivis(p)?.id, tous(l)?.id, tous(p)?.id]).toEqual([null, 'la', 'nu', 'la']);
  });

  it('une référence en chiffres, dite dans le nom de l\'article : la deuxième facture lue le retrouve, sans se tromper de voisin', () => {
    const { data } = donnees([article('a', '101', 'Lanterne 101', { tracked: true }), article('b', '102', 'Lanterne 102', { tracked: true }), article('c', '103', 'Vase bleu', { tracked: true })], []);
    const lignes = [ligne('101 Lanterne', 1, 4, { ref: '101' }), ligne('102 Lanterne', 1, 4, { ref: '102' }), ligne('103 Lanterne', 1, 4, { ref: '103' })], de = C.articlesLus(data, lignes);
    // 103 est le code maison d'un vase : une lanterne 103 n'est pas lui.
    expect(lignes.map((l) => de(l)?.id ?? null)).toEqual(['a', 'b', null]);
  });
});

describe('importer les lignes d\'une facture, et un catalogue', () => {
  const TEXTE = ['Référence\tDésignation\tQuantité\tPrix unitaire\tMontant', 'L-1\tLanterne\t10\t4\t40', 'P-1\tPlateau\t5\t6\t30', 'M-1\tMiroir\t2\t15\t30', 'N-1\tBougeoir\t4\t5\t20'].join('\n');
  const CATALOGUE = () => [article('l', 'L-1', 'Lanterne L-1'), article('p', 'P-1', 'Pose', { nature: 'services' }), article('m', 'M-1', 'Miroir', { tracked: true })];

  it('le plan nomme les articles connus qu\'on ne suit pas ; acceptés, leurs lignes entrent en stock ; refusés, elles restent en charge', () => {
    const { data, achat } = donnees(CATALOGUE(), []), p = L.plan(TEXTE, data, achat, CO, {});
    expect(p.aSuivre.map((c) => c.id)).toEqual(['l']);
    const oui = L.construire(p, achat, CO, null, 'stock', true), non = L.construire(p, achat, CO, null, 'stock', false);
    expect([oui.suivis, oui.articles.length, oui.lignes.map((l) => l.destination)]).toEqual([['l'], 1, ['stock', 'charge', 'stock', 'stock']]);
    expect([non.suivis, non.lignes.map((l) => l.destination)]).toEqual([[], ['charge', 'charge', 'stock', 'stock']]);
    // Rien ne s'écrit ici : le catalogue ne change qu'au clic.
    expect(data.catalog[0]?.tracked).toBe(false);
  });

  it('un catalogue sans colonne de stock peut naître suivi, à zéro ; sa colonne de stock garde ses quantités', () => {
    const vide = { catalog: [], documents: [], clients: [], suppliers: [] }, sans = 'Référence\tDésignation\nL-1\tLanterne\nP-1\tPlateau', avec = 'Référence\tDésignation\tStock\nL-1\tLanterne\t12\nP-1\tPlateau\t';
    const vu = (texte: string, choix: Obj = {}) => C.planImport('catalogue', texte, vide, CO, choix).lignes.map((l) => [l.objet.tracked ?? false, l.objet.initialQty ?? null]);
    expect([vu(sans), vu(sans, { suivre: true }), vu(avec), vu(avec, { suivre: true })]).toEqual([[[false, null], [false, null]], [[true, 0], [true, 0]], [[true, 12], [false, null]], [[true, 12], [true, 0]]]);
    const data = { ...vide, catalog: [] as Obj[] };
    C.appliquerImport(data, C.planImport('catalogue', sans, data, CO, { suivre: true }), CO, {});
    expect(data.catalog.map((c) => [c.label, c.tracked, c.initialQty])).toEqual([['Lanterne', true, 0], ['Plateau', true, 0]]);
  });
});
