// Cent articles du même nom (1.390.486 ; docs/achats.md, docs/reprise-fiches.md). Un fournisseur nomme ses articles par leur type et les distingue par leur référence,
// qui ne se lit ni sur une facture ni sur un ticket : elle entre dans le nom, et le type devient la famille. La même règle à l'import d'un tableau, à la création
// depuis les lignes d'un achat, et sur un catalogue déjà importé. Tableaux inventés.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Plan = { lignes: { statut: string; objet: Obj }[]; memesNoms: string[]; nouveaux: number; inchanges: number; distingues: { n: number; types: string[]; exemple: string; famille: boolean; applique: boolean } | null };
const C = ecranDeLaPlateforme('core.js') as {
  planImport: (type: string, texte: string, data: Obj, company: Obj, choix?: Obj) => Plan;
  appliquerImport: (data: Obj, plan: Plan, company: Obj) => { crees: string[] };
  nomsDistincts: (articles: Obj[], deja?: Obj[]) => Map<Obj, Obj>;
};
const L = ecranDeLaPlateforme('lignes-achat.js') as {
  plan: (t: string, d: Obj, p: Obj, c: Obj, o?: Obj) => { distingues: number; neufs: Obj[] };
  construire: (p: unknown, piece: Obj, c: Obj, s: Obj | null, creer: string) => { articles: Obj[]; lignes: Obj[] };
  articlesDesLignes: (l: Obj[], rangs: number[], p: Obj, d: Obj, c: Obj, s: Obj | null) => { articles: Obj[]; liens: { rang: number; article: Obj }[] };
};
const CO = { currency: 'DT', regimeTva: 'reel', regime: 'reel', country: 'Tunisie' };
const vide = (catalog: Obj[] = []) => ({ clients: [], suppliers: [], catalog, company: CO });
const TARIF = ['Désignation;Référence', 'Lanterne;L-204', 'Lanterne;L-205', 'Plateau cuivre;P-1', 'Lanterne;L-206', 'Miroir;M-1', 'Miroir;M-2'].join('\n');
const noms = (p: Plan) => p.lignes.filter((l) => l.statut === 'nouveau').map((l) => [l.objet.label, l.objet.famille ?? '']);

describe('plusieurs articles du même nom', () => {
  it('à l\'import, leur référence entre dans leur nom et le type devient leur famille ; un nom seul ne change pas', () => {
    const p = C.planImport('catalogue', TARIF, vide(), CO);
    expect(noms(p)).toEqual([['Lanterne L-204', 'Lanterne'], ['Lanterne L-205', 'Lanterne'], ['Plateau cuivre', ''], ['Lanterne L-206', 'Lanterne'], ['Miroir M-1', ''], ['Miroir M-2', '']]);
    expect([p.memesNoms, p.distingues]).toEqual([[], { n: 5, types: ['Lanterne', 'Miroir'], exemple: 'Lanterne L-204', famille: true, applique: true }]);
    // Rien à distinguer : rien ne se dit.
    expect(C.planImport('catalogue', 'Désignation;Référence\nLanterne;L-1\nPlateau;P-1', vide(), CO).distingues).toBeNull();
    // Le même fichier une seconde fois : les mêmes articles, reconnus à leur référence.
    const data = vide();
    C.appliquerImport(data, p, CO);
    const encore = C.planImport('catalogue', TARIF, data, CO);
    expect([encore.nouveaux, encore.inchanges]).toEqual([0, 6]);
  });

  it('la personne peut refuser : les noms restent ceux du fichier, et l\'écran redit combien se confondent', () => {
    const p = C.planImport('catalogue', TARIF, vide(), CO, { refDansNom: false });
    expect(noms(p).map(([n, f]) => `${n}${f}`)).toEqual(['Lanterne', 'Lanterne', 'Plateau cuivre', 'Lanterne', 'Miroir', 'Miroir']);
    expect([p.memesNoms.length, p.distingues?.applique, p.distingues?.n]).toEqual([5, false, 5]);
  });

  it('la famille du fichier reste ; la référence nomme, même quand le code gardé est le code-barres', () => {
    const p = C.planImport('catalogue', ['Désignation;Référence;Code-barres;Famille', 'Lanterne;L-204;6191000000017;Déco', 'Lanterne;L-205;6191000000024;', 'Lanterne;L-206;6191000000031;Déco'].join('\n'), vide(), CO);
    expect(noms(p)).toEqual([['Lanterne L-204', 'Déco'], ['Lanterne L-205', ''], ['Lanterne L-206', 'Déco']]);
    expect(p.lignes.map((l) => l.objet.code)).toEqual(['6191000000017', '6191000000024', '6191000000031']);
    // La référence écartée ne reste pas sur l'article : elle a servi à le nommer.
    expect(p.lignes[0]?.objet).not.toHaveProperty('ref');
  });

  it('un article du catalogue porte déjà ce nom : celui qui entre prend sa référence, l\'ancien ne change pas', () => {
    const ancien = { id: 'a', label: 'Lanterne', code: 'L-100' }, data = vide([ancien]);
    const p = C.planImport('catalogue', 'Désignation;Référence\nLanterne;L-204', data, CO);
    expect([noms(p), ancien.label]).toEqual([[['Lanterne L-204', '']], 'Lanterne']);
  });

  // (constat 174) La commande suivante apporte un seul « Vase » : rien ne le confond dans son fichier, et il entrait « Vase » à côté de « Vase V-101 » et « Vase V-104 ».
  it('le catalogue a déjà « Vase V-101 » : celui de la commande suivante, seul de son nom, prend sa référence et leur famille', () => {
    const piece = { currency: 'USD', exchangeRate: 3, kind: 'facture', date: '2026-12-20' }, usine = { id: 'f', name: 'Ningbo', country: 'Chine', currency: 'USD' };
    const deja = [['V-101', 'Vase'], ['V-104', 'Vase'], ['C-1', '']].map(([code, famille], i) => ({ id: `a${i}`, label: code === 'C-1' ? 'Coffre' : `Vase ${code}`, code, famille }));
    const commande = ['Item No.\tDescription\tQty\tPrice\tAmount', 'V-140\tVase\t10\t2\t20', 'P-1\tPlateau\t2\t9\t18'].join('\n');
    const entrent = (catalog: Obj[]) => { const p = L.plan(commande, vide(catalog), piece, CO); return L.construire(p, piece, CO, usine, 'stock').articles.map((a) => [a.label, a.code, a.famille ?? '']); };
    expect(entrent(deja)).toEqual([['Vase V-140', 'V-140', 'Vase'], ['Plateau', 'P-1', '']]);
    // Une famille renommée depuis reste la leur ; le code de l'entreprise et la référence de l'usine dans le nom : la famille dit le type.
    expect(entrent(deja.map((a) => ({ ...a, famille: a.famille && 'Décoration' })))[0]).toEqual(['Vase V-140', 'V-140', 'Décoration']);
    expect(entrent(deja.map((a, i) => ({ ...a, code: `00${i}` })))[0]).toEqual(['Vase V-140', 'V-140', 'Vase']);
    // Rien qui lui ressemble : son nom reste celui du fichier. « Vase Murano » n'est pas une référence.
    expect(entrent(deja.slice(2))[0]).toEqual(['Vase', 'V-140', '']);
    expect(entrent([{ id: 'm', label: 'Vase Murano', code: '001', famille: 'Vase' }])[0]).toEqual(['Vase', 'V-140', '']);
    // La même règle à l'import du catalogue, et la phrase compte juste.
    const p = C.planImport('catalogue', 'Désignation;Référence\nVase;V-140\nMiroir;M-1\nMiroir;M-2', vide(deja), CO);
    expect([noms(p), p.distingues?.n]).toEqual([[['Vase V-140', 'Vase'], ['Miroir M-1', ''], ['Miroir M-2', '']], 3]);
  });

  it('sur un catalogue déjà importé : ce qui change, article par article ; une référence déjà dans le nom ne s\'y redit pas', () => {
    const cat = [{ label: 'Lanterne', code: 'L-204' }, { label: 'Lanterne', code: 'L-205' }, { label: 'Lanterne', code: '' }, { label: 'Sac 12', code: '12' }, { label: 'Sac 12', code: '13' }, { label: 'Coffre', code: 'C-1' }];
    expect([...C.nomsDistincts(cat)].map(([a, x]) => [cat.indexOf(a as never), x])).toEqual([[0, { label: 'Lanterne L-204', famille: 'Lanterne' }], [1, { label: 'Lanterne L-205', famille: 'Lanterne' }], [4, { label: 'Sac 12 13' }]]);
  });

  it('les lignes d\'un achat : les articles créés et leurs lignes portent le même nom, avec la référence', () => {
    const piece = { currency: 'USD', exchangeRate: 3, kind: 'facture', date: '2026-12-20' }, usine = { id: 'f', name: 'Ningbo', country: 'Chine', currency: 'USD' };
    const p = L.plan(['Item No.\tDescription\tQty\tPrice\tAmount', 'L-204\tLanterne\t10\t2\t20', 'L-205\tLanterne\t5\t3\t15', 'L-206\tLanterne\t4\t4\t16', 'P-1\tPlateau\t2\t9\t18'].join('\n'), vide(), piece, CO);
    expect(p.distingues).toBe(3);
    const r = L.construire(p, piece, CO, usine, 'stock');
    expect(r.articles.map((a) => [a.label, a.code, a.famille ?? '', a.unitCost])).toEqual([['Lanterne L-204', 'L-204', 'Lanterne', 6], ['Lanterne L-205', 'L-205', 'Lanterne', 9], ['Lanterne L-206', 'L-206', 'Lanterne', 12], ['Plateau', 'P-1', '', 27]]);
    expect(r.lignes.map((l) => l.label)).toEqual(['Lanterne L-204', 'Lanterne L-205', 'Lanterne L-206', 'Plateau']);
    // Des lignes déjà sur la pièce, lues par l'IA : « Créer les articles » suit la même règle.
    const lues = ['L-204', 'L-205', 'L-206'].map((ref) => ({ ref, label: `${ref} Lanterne`, qty: 1, unitPrice: 2, vatRate: 0 }));
    expect(L.articlesDesLignes(lues, [0, 1, 2], piece, vide(), CO, usine).articles.map((a) => [a.label, a.famille])).toEqual([['Lanterne L-204', 'Lanterne'], ['Lanterne L-205', 'Lanterne'], ['Lanterne L-206', 'Lanterne']]);
  });
});
