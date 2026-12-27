// Un importateur de Chine et de France (1.390.401 ; docs/achats.md) : ce qu'une importation jouée de bout en bout a montré. Le
// dernier prix payé se repropose dans SA devise, tel qu'il est écrit sur la facture ; un article créé depuis une ligne en dollars
// a un coût en dinars et une TVA de vente ; et les colonnes de son ancien logiciel ne se prennent plus pour autre chose.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const societe = { currency: 'DT', taxRegime: 'reel', stampFee: 1 };
const lampe = (plus: Obj = {}): Obj => ({ id: 'l', label: 'Lampe', unit: 'pièce', unitPrice: 60, unitCost: 0, vatRate: 19, tracked: true, ...plus });
const ligne = (unitPrice: number, plus: Obj = {}): Obj => ({ label: 'Lampe', itemId: 'l', qty: 100, unitPrice, vatRate: 0, destination: 'stock', ...plus });
const achat = (id: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: `F-${id}`, date, supplierId: 'cn', currency: 'USD', exchangeRate: 3.1, createdAt: Date.parse(date), payments: [], lines, ...plus });
const dossier = (plus: Obj = {}): Obj => ({ company: societe, catalog: [lampe()], suppliers: [{ id: 'cn', name: 'Shenzhen Light', currency: 'USD' }], documents: [], purchases: [], receptions: [], ...plus });
const transit = (montant: number, plus: Obj = {}): Obj => achat('t1', '2026-10-20', [{ label: 'Transit', qty: 1, unitPrice: montant, vatRate: 19, destination: 'charge' }], { supplierId: 'tr', currency: 'DT', exchangeRate: 1, approchePour: 'p1', ...plus });

describe('1.390.401 : le dernier prix d\'achat', () => {
  const propose = (d: Obj, doc: Obj) => C.prixAchatPropose?.(d, d.catalog[0], doc, societe);

  it('10 dollars payés se reproposent à 10 dollars, sans les frais d\'approche et quel que soit le cours', () => {
    const d = dossier({ purchases: [achat('p1', '2026-10-01', [ligne(10)]), transit(600)] });
    // Le coût moyen, lui, porte les frais : 31 + 6.
    expect(C.stockOf?.(d, 'l').cmp).toBe(37);
    expect(C.fournisseurDeLArticle?.(d, 'l')).toMatchObject({ supplierId: 'cn', prix: 10, devise: 'USD', unitCost: 31, date: '2026-10-01', docId: 'p1', source: 'achat' });
    expect(propose(d, { currency: 'USD', exchangeRate: 3.4 })).toBe(10);
    // Même sans cours encore tapé : le prix est déjà dans cette devise.
    expect(propose(d, { currency: 'USD', exchangeRate: '' })).toBe(10);
    // Dans une autre devise, il se convertit ; sans son cours, il attend.
    expect(propose(d, { currency: 'DT' })).toBe(31);
    expect(propose(d, { currency: 'EUR', exchangeRate: 3.4 })).toBe(9.12);
    expect(propose(d, { currency: 'EUR', exchangeRate: '' })).toBeNull();
  });

  it('la dernière ligne d\'achat fait foi : la facture d\'une réception, pas le prix de la commande ; ni un avoir, ni un échantillon offert', () => {
    const reception = { id: 'r1', number: 'BR-1', status: 'validée', date: '2026-10-15', supplierId: 'cn', orderId: 'o1', currency: 'USD', exchangeRate: 3.1, validatedTs: 1, lines: [ligne(10)] };
    // Reçue, pas encore facturée : le prix de la commande est tout ce qu'on sait.
    expect(C.fournisseurDeLArticle?.(dossier({ receptions: [reception] }), 'l')).toMatchObject({ prix: 10, devise: 'USD', source: 'reception', docId: 'r1' });
    // La facture, datée AVANT l'arrivée du bateau, dit 10,40 : c'est elle.
    const facture = achat('p1', '2026-09-20', [ligne(10.4, { recue: true })], { receptions: [{ id: 'r1' }] });
    expect(C.fournisseurDeLArticle?.(dossier({ receptions: [reception], purchases: [facture] }), 'l')).toMatchObject({ prix: 10.4, source: 'achat', docId: 'p1' });
    const d = dossier({ purchases: [achat('p1', '2026-10-01', [ligne(10), ligne(11), ligne(0, { qty: 2 })]), achat('a1', '2026-10-09', [ligne(8)], { kind: 'avoir', achatLie: 'p1' })] });
    expect(C.fournisseurDeLArticle?.(d, 'l')).toMatchObject({ prix: 11, docId: 'p1' });
    // Un achat sans cours ne devient pas « 10 dinars » ; dans sa devise, il vaut toujours 10.
    const sansCours = dossier({ purchases: [achat('p1', '2026-10-01', [ligne(10)], { exchangeRate: '' })] });
    expect([propose(sansCours, { currency: 'USD', exchangeRate: 3.2 }), propose(sansCours, { currency: 'DT' })]).toEqual([10, '']);
  });

  it('jamais acheté : le coût de la fiche, en dinars, converti ; sans coût, rien', () => {
    expect(propose(dossier({ catalog: [lampe({ unitCost: 34 })] }), { currency: 'USD', exchangeRate: 3.4 })).toBe(10);
    expect(propose(dossier(), { currency: 'USD', exchangeRate: 3.4 })).toBe('');
    // Le même résultat dans un lot (la liste du catalogue lit tous les prix d'un coup).
    const d = dossier({ purchases: [achat('p1', '2026-10-01', [ligne(10)]), transit(600)] });
    expect(C.enLot?.(() => propose(d, { currency: 'USD', exchangeRate: 3.4 }))).toBe(10);
  });
});

describe('1.390.401 : l\'article créé depuis une ligne d\'achat', () => {
  it('son coût est en dinars, et le 0 % d\'une importation n\'est pas sa TVA de vente', () => {
    const cree = (l: Obj, p: Obj, sup: Obj | null = { currency: 'USD' }, co: Obj = societe) => C.articleDUneLigneAchat?.(l, p, co, sup);
    expect(cree(ligne(10), { currency: 'USD', exchangeRate: 3.1 })).toEqual({ tracked: true, unitCost: 31, vatRate: 19 });
    // Le cours n'est pas encore tapé : le coût reste à donner, plutôt que 10 dollars écrits « 10 DT ».
    expect(cree(ligne(10), { currency: 'USD', exchangeRate: '' })).toEqual({ tracked: true, unitCost: 0, vatRate: 19 });
    // Une facture tapée en dollars chez un fournisseur dont la fiche ne dit rien.
    expect(cree(ligne(10), { currency: 'USD', exchangeRate: 3.1 }, null)).toMatchObject({ vatRate: 19 });
    // En dinars, le taux de la facture est le bon : 7 % reste 7 %, et un article exonéré le reste.
    expect(cree(ligne(10, { vatRate: 7, destination: 'charge' }), { currency: 'DT' }, { currency: 'DT' })).toEqual({ tracked: false, unitCost: 10, vatRate: 7 });
    expect(cree(ligne(10), { currency: 'DT' }, null)).toMatchObject({ unitCost: 10, vatRate: 0 });
    // (1.390.448) Une société d'ici qui facture en euros : son 0 % est un vrai 0 %, l'article le garde.
    expect(cree(ligne(10), { currency: 'EUR', exchangeRate: 3.4 }, { currency: 'DT', matricule: '1234567L/A/M/000' })).toEqual({ tracked: true, unitCost: 34, vatRate: 0 });
    // Qui ne facture pas la TVA vend à 0 %.
    expect(cree(ligne(10), { currency: 'USD', exchangeRate: 3.1 }, null, { ...societe, taxRegime: 'forfait' })).toMatchObject({ vatRate: C.defaultVat?.({ ...societe, taxRegime: 'forfait' }) });
  });
});

describe('1.390.401 : les colonnes d\'un autre logiciel', () => {
  const lire = (o: Obj) => C.planImport?.('catalogue', `${Object.keys(o).join('\t')}\n${Object.values(o).join('\t')}`, dossier({ catalog: [] }), societe) as Obj;
  const objet = (o: Obj) => { const p = lire({ 'Code article': 'A1', 'Désignation': 'Lampe', ...o }); return { ...p.lignes[0].objet, ignorees: p.ignorees, statut: p.lignes[0].statut }; };

  it('« Stock max » est le stock à atteindre, « Unité stock » une unité : la quantité reste la quantité', () => {
    expect(objet({ 'P.U.HT': '50', 'Stock max': '40', 'Quantité': '12', 'Stock min': '5', 'Unité stock': 'carton' }))
      .toMatchObject({ statut: 'nouveau', unitPrice: 50, initialQty: 12, minStock: 5, stockCible: 40, unit: 'carton', ignorees: [] });
    // Un maximum seul ne met rien en stock.
    const seul = objet({ 'P.U.HT': '50', 'Stock maximum dépôt': '40' });
    expect([seul.initialQty, seul.stockCible, seul.tracked]).toEqual([undefined, 40, undefined]);
    // Deux unités : celle de l'article, pas « pièce carton ».
    expect(objet({ 'P.U.HT': '50', 'Unité stock': 'carton', 'Unité': 'pièce' })).toMatchObject({ unit: 'pièce', ignorees: ['Unité stock'] });
  });

  it('ce que la fiche n\'a pas reste de côté, et se dit : ni coût, ni prix, ni nom', () => {
    expect(objet({ 'TVA achat': '0', 'Min achat': '500', 'Remise achat': '5', 'P.U.HT achat': '20', 'Prix après remise': '45', 'P.U.HT vente': '50', 'TVA vente': '7', 'Article parent': 'Lampes', 'Montant devise': '6,5' }))
      .toMatchObject({ label: 'Lampe', unitCost: 20, unitPrice: 50, vatRate: 7, ignorees: ['TVA achat', 'Min achat', 'Remise achat', 'Prix après remise', 'Article parent', 'Montant devise'] });
    expect(objet({ 'P.U.HT': '50', 'Prix achat devise': '10', 'Prix min': '40', 'Valeur stock': '900', 'Stock réservé': '3', 'Quantité par carton': '12', 'Dernier achat': '01/10/2026' }))
      .toMatchObject({ unitPrice: 50, unitCost: 0, ignorees: ['Prix achat devise', 'Prix min', 'Valeur stock', 'Stock réservé', 'Quantité par carton', 'Dernier achat'] });
  });

  it('ce qui se lisait juste se lit encore', () => {
    const champ = (titre: string) => lire({ 'Désignation': 'Lampe', [titre]: '7' }).colonnes[1];
    const attendus: [string, string][] = [['P.A HT', 'unitCost'], ['Prix d\'achat', 'unitCost'], ['Coût d\'achat', 'unitCost'], ['Prix achat TND', 'unitCost'], ['Achat HT', 'unitCost'], ['Dernier prix d\'achat', 'unitCost'], ['PMP', 'unitCost'],
      ['P.V HT', 'unitPrice'], ['Prix de vente TTC', 'unitPriceTTC'], ['Tarif revendeur', 'unitPrice'], ['Stock Sfax', 'initialQty'], ['Qté en stock', 'initialQty'], ['Stock réel', 'initialQty'],
      ['Seuil de réappro', 'minStock'], ['Stock minimum dépôt', 'minStock'], ['Stock alerte', 'minStock'], ['Qté max', 'stockCible'], ['Type unité', 'unit'], ['Unité de vente', 'unit'], ['TVA vente', 'vatRate'], ['Famille article', 'famille']];
    expect(attendus.map(([t]) => [t, champ(t)])).toEqual(attendus);
  });
});

describe('1.390.401 : le stock à atteindre', () => {
  it('un stock à atteindre sans seuil : l\'article se recommande quand il n\'en reste plus, pas avant', () => {
    const d = (initialQty: number, plus: Obj = {}) => dossier({ catalog: [lampe({ initialQty, stockCible: 40, ...plus })] });
    expect(C.stockAlerts?.(d(0)).map((x: Obj) => [x.kind, x.aCommander])).toEqual([['rupture', 40]]);
    expect(C.stockAlerts?.(d(1))).toEqual([]);
    expect(C.stockTotals?.(d(0)).low).toBe(1);
    // Ni seuil ni stock à atteindre : rien ne se propose, comme avant. Un seuil garde sa règle.
    expect(C.stockAlerts?.(d(0, { stockCible: 0 }))).toEqual([]);
    expect(C.stockAlerts?.(d(5, { minStock: 5 })).map((x: Obj) => [x.kind, x.aCommander])).toEqual([['bas', 35]]);
  });
});
