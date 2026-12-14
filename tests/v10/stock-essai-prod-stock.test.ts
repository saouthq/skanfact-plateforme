// Ce que l'essai « stock » de la production (Hatem, un négociant de Sfax, 14/12/2026) a trouvé dans le moteur du stock, et
// ce que les règles tiennent depuis :
//   - un DÉPÔT en négatif se voit, même quand le total tient (−27 à l'entrepôt de Sfax, 120 à Sakiet Ezzit) : le compteur
//     « Stocks négatifs », les alertes et « À faire » le comptent avec la même règle ;
//   - « 50 panneaus » : un mot en -eau, -au, -eu prend un x, un mot en -al fait -aux, sauf les exceptions d'usage ;
//   - l'import d'un catalogue : un stock ÉCRIT à 0 garde l'article suivi ; la famille, le seuil d'alerte et l'emplacement se
//     reprennent ; « Réf. » et « Code barres » ne se collent plus en un seul code (le code-barres gagne).
// Les données discriminent : des quantités et des coûts qui ne sont pas ronds (17,350 et 18,925 ; 93 = 120 − 27).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Depot = { depotId: string; nom: string; qty: number };
type Etat = { itemId: string; qty: number; negative: boolean; negatifDepots: Depot[]; depotsPourvus: Depot[] };
type Ligne = { statut: string; avert: string[]; complete: string[]; objet: Record<string, unknown> };
type Plan = { colonnes: string[]; lignes: Ligne[] };
type Donnees = Record<string, unknown> & { catalog: Record<string, unknown>[] };
const C = ecranDeLaPlateforme('core.js') as {
  stockOf: (data: unknown, itemId: string) => Etat;
  stockTotals: (data: unknown) => { negative: number };
  stockAlerts: (data: unknown) => (Etat & { kind: string })[];
  todoList: (data: unknown, company: unknown, jour?: string) => { id: string; label: string; detail: string; count: number }[];
  uniteAccordee: (n: number, unite: string) => string;
  planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: unknown) => Plan;
  appliquerImport: (data: Donnees, plan: Plan, company: unknown) => { crees: string[] };
};
const societe = { name: 'Ben Salah Négoce', currency: 'DT', regimeTva: 'reel' };

const ligne = (qty: number, unitPrice: number) => ({ label: 'Disjoncteur 16 A', qty, unitPrice, vatRate: 19, itemId: 'dj16', destination: 'stock' });
const negoce = () => ({
  company: societe,
  catalog: [
    { id: 'dj16', label: 'Disjoncteur 16 A', unit: 'pièce', tracked: true, unitPrice: 24.65 },
    { id: 'cable', label: 'Câble 2,5 mm²', unit: 'ml', tracked: true, unitPrice: 1.375, initialQty: 340, initialCost: 0.912, initialDate: '2026-12-01' },
  ],
  depots: [{ id: 'sakiet', nom: 'Dépôt Sakiet Ezzit' }],
  depotPrincipalNom: 'Entrepôt Sfax Centre',
  // 120 reçus à Sakiet Ezzit ; 27 vendus depuis l'entrepôt de Sfax, qui n'en avait aucun.
  purchases: [{ id: 'p1', kind: 'facture', number: 'FA-1', date: '2026-12-02', depotId: 'sakiet', lines: [ligne(120, 17.35)], createdAt: 1 }],
  documents: [{ id: 'f1', type: 'facture', number: 'FAC-2026-014', status: 'envoyée', date: '2026-12-10', clientId: 'c1', lines: [ligne(27, 24.65)], issuedAt: 2 }],
  stockAdjustments: [],
});

describe('essai « stock » : le négatif d\'un dépôt', () => {
  it('le total tient (93), l\'entrepôt est à −27 : l\'article le dit, avec le dépôt d\'où transférer', () => {
    const st = C.stockOf(negoce(), 'dj16');
    expect(st.qty).toBe(93);
    expect(st.negative).toBe(false);
    expect(st.negatifDepots).toEqual([{ depotId: 'principal', nom: 'Entrepôt Sfax Centre', qty: -27 }]);
    expect(st.depotsPourvus).toEqual([{ depotId: 'sakiet', nom: 'Dépôt Sakiet Ezzit', qty: 120 }]);
    expect(C.stockOf(negoce(), 'cable').negatifDepots).toEqual([]);
  });
  it('« Stocks négatifs », les alertes et « À faire » le comptent, avec la même règle', () => {
    const d = negoce();
    expect(C.stockTotals(d).negative).toBe(1);
    const al = C.stockAlerts(d);
    expect(al.map((x) => [x.itemId, x.kind])).toEqual([['dj16', 'negatifDepot']]);
    const neg = C.todoList(d, societe, '2026-12-14').find((x) => x.id === 'stock-negatif');
    expect(neg?.count).toBe(1);
    expect(neg?.detail).toContain('Disjoncteur 16 A (Entrepôt Sfax Centre)');
    expect(neg?.detail).toContain('un dépôt a sorti plus qu\'il n\'avait');
  });
  it('un transfert de 27 le comble : plus rien à signaler', () => {
    const d = negoce();
    d.stockAdjustments = [
      { id: 't-sortie', itemId: 'dj16', qty: -27, depotId: 'sakiet', date: '2026-12-11', source: 'transfert', transfertId: 't' },
      { id: 't-entree', itemId: 'dj16', qty: 27, depotId: 'principal', date: '2026-12-11', source: 'transfert', transfertId: 't' },
    ] as never[];
    expect(C.stockOf(d, 'dj16').negatifDepots).toEqual([]);
    expect(C.stockTotals(d).negative).toBe(0);
    expect(C.stockAlerts(d)).toEqual([]);
  });
});

describe('essai « stock » : les unités au pluriel', () => {
  it('panneaux, tuyaux, jeux, bocaux ; pneus et festivals gardent leur s', () => {
    expect(C.uniteAccordee(50, 'panneau')).toBe('panneaux');
    expect(C.uniteAccordee(12, 'tuyau')).toBe('tuyaux');
    expect(C.uniteAccordee(3, 'jeu')).toBe('jeux');
    expect(C.uniteAccordee(6, 'bocal')).toBe('bocaux');
    expect(C.uniteAccordee(4, 'pneu')).toBe('pneus');
    expect(C.uniteAccordee(2, 'festival')).toBe('festivals');
    expect(C.uniteAccordee(1, 'panneau')).toBe('panneau');
    expect(C.uniteAccordee(8, 'paquet')).toBe('paquets');
  });
});

describe('essai « stock » : l\'import du catalogue', () => {
  const texte = [
    'Réf.;Désignation;Famille;Prix HT;Coût;Stock;Seuil d\'alerte;Emplacement;Code barres',
    'DJ16;Disjoncteur 16 A;Protection;24,650;17,350;0;15;Allée B3;6191234567893',
    'CB25;Câble 2,5 mm² (ml);Câblage;1,375;0,912;340,5;100;Allée A1;6191234567800',
    'POSE;Pose d\'un tableau;Services;85,000;;;;;',
  ].join('\n');
  it('le code-barres seul fait le code ; la famille, le seuil et l\'emplacement sont lus', () => {
    const p = C.planImport('catalogue', texte, { catalog: [], company: societe }, societe);
    expect(p.colonnes).toEqual(['', 'label', 'famille', 'unitPrice', 'unitCost', 'initialQty', 'minStock', 'location', 'code']);
    const [dj, cb, pose] = p.lignes as [Ligne, Ligne, Ligne];
    expect(dj.objet).toMatchObject({ code: '6191234567893', famille: 'Protection', minStock: 15, location: 'Allée B3' });
    expect(cb.objet).toMatchObject({ code: '6191234567800', initialQty: 340.5, minStock: 100, tracked: true });
    expect(pose.objet.tracked).toBeUndefined();
  });
  it('un stock écrit à 0 garde l\'article suivi ; une case vide (une prestation) ne le suit pas', () => {
    const data: Donnees = { catalog: [], company: societe };
    const p = C.planImport('catalogue', texte, data, societe);
    C.appliquerImport(data, p, societe);
    const parNom = (n: string) => data.catalog.find((c) => c.label === n) as Record<string, unknown>;
    expect(parNom('Disjoncteur 16 A')).toMatchObject({ tracked: true, initialQty: 0, minStock: 15, famille: 'Protection', location: 'Allée B3' });
    expect(parNom('Pose d\'un tableau').tracked).toBe(false);
    expect(data.catalog.filter((c) => c.tracked).length).toBe(2);
  });
  it('sans colonne de code-barres, la première colonne de code reste (ancien comportement), sans se coller à une autre', () => {
    const p = C.planImport('catalogue', 'Code;Désignation;Référence\nA1;Vis 4x40;V-440', { catalog: [], company: societe }, societe);
    expect(p.colonnes).toEqual(['code', 'label', '']);
    expect(p.lignes[0]?.objet.code).toBe('A1');
  });
});
