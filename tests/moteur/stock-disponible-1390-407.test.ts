// Le stock vraiment disponible (1.390.407 ; docs/livraisons.md, C-407). Quarante sacs au rayon, trente-cinq promis à deux
// clients : il en reste cinq à vendre. Une pièce ne se voit pas opposer sa propre commande, ni celles servies après elle.

import { describe, expect, it } from 'vitest';
import { filtrer } from '../../serveur/v10/droits.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Dispo = { stock: number; total: number; promis: number; perimes: number; disponible: number; manque: number; attendu: number;
  promesses: { piece: { id: string }; qty: number }[]; arrive: { id: string; reste: number; date: string }[] };
type Etat = { itemId: string; qty: number; promis: number; low: boolean; kind?: string; aCommander?: number };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  disponibilite: (d: Obj, article: string, piece?: Obj, jour?: string) => Dispo;
  stockOf: (d: Obj, article: string, jour?: string) => Etat;
  stockAlerts: (d: Obj) => Etat[];
  stockTotals: (d: Obj) => { low: number };
  todoList: (d: Obj, co: Obj, jour: string) => { id: string; count: number; detail: string }[];
  stockDeLaPiece: (p: Obj, d: Obj) => Map<string, { have: number; need: number; promis: number; dispo: number; manqueAuxAutres: number }>;
  stockImpact: (p: Obj, d: Obj) => { itemId: string }[];
  promessesEntamees: (p: Obj, d: Obj) => { itemId: string; manqueAuxAutres: number }[];
  repartirStock: (d: Obj, jour: string) => { piece: { id: string }; lignes: { donne: number }[] }[];
  commandesOuvertes: (d: Obj) => { piece: { id: string } }[];
  migrateData: (d: Obj) => Obj;
};

const JOUR = '2026-12-24';
const co: Obj = { name: 'Essai', currency: 'DT', regime: 'reel', paymentTermsDays: 30 };
const sac = (qty: number, plus: Obj = {}) => ({ itemId: 'sac', label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice: 21, vatRate: 19, ...plus });
const piece = (id: string, type: string, status: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type, status, number: status === 'brouillon' ? '' : id.toUpperCase(), date: '2026-12-10', clientId: 'cap', createdAt: 1, lines, discountRate: 0, withholdingRate: 0, payments: [], ...plus });
const cde = (id: string, qty: number, dueDate: string, plus: Obj = {}) => piece(id, 'commande', 'reçue', [sac(qty)], { dueDate, ...plus });
const entree = (itemId: string, qty: number, plus: Obj = {}) => ({ id: `e-${itemId}-${qty}-${String(plus.depotId ?? '')}${String(plus.lot ?? '')}`, itemId, qty, date: '2026-12-01', unitCost: 15, createdAt: 1, source: 'manuel', note: '', ...plus });
const article = (id: string, plus: Obj = {}) => ({ id, label: id, unit: 'pièce', unitPrice: 10, vatRate: 19, tracked: true, ...plus });
const dossier = (documents: Obj[], stock: Obj[] = [entree('sac', 40)], plus: Obj = {}, fiche: Obj = {}): Obj => C.migrateData({ company: co, clients: [{ id: 'cap', name: 'Matériaux du Cap' }], documents, stockAdjustments: stock,
  catalog: [article('sac', { label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, ...fiche }), article('fer', { label: 'Fer de 12', unit: 'barre' })], ...plus });
const A = cde('a', 20, '2026-12-28'), B = cde('b', 15, '2026-12-30');
const deux = [A, B];
const dispo = (d: Obj, p?: Obj) => { const x = C.disponibilite(d, 'sac', p, JOUR); return [x.stock, x.promis, x.disponible]; };

describe('ce qui reste à vendre', () => {
  it('quarante au rayon, trente-cinq promis : cinq', () => {
    expect(dispo(dossier(deux))).toEqual([40, 35, 5]);
    expect(dispo(dossier([]))).toEqual([40, 0, 40]);
    // Promis plus qu'il n'y en a : rien à vendre, et ce qui manque se dit.
    const d = C.disponibilite(dossier([...deux, cde('c', 10, '')]), 'sac', undefined, JOUR);
    expect([d.disponible, d.manque]).toEqual([0, 5]);
  });

  it('une commande en brouillon, livrée ou annulée ne promet rien ; un devis accepté, si', () => {
    const autres = [piece('x', 'commande', 'brouillon', [sac(9)]), piece('y', 'commande', 'livrée', [sac(9)]), piece('z', 'commande', 'annulée', [sac(9)]), piece('w', 'devis', 'envoyé', [sac(9)])];
    expect(dispo(dossier([...deux, ...autres]))).toEqual([40, 35, 5]);
    expect(dispo(dossier([...deux, piece('v', 'devis', 'accepté', [sac(3)])]))).toEqual([40, 38, 2]);
  });

  it('livrer ce qui était promis ne change pas ce qui reste à vendre', () => {
    const bon = piece('bl', 'livraison', 'émis', [sac(12, { ligneCommande: 0 })], { fromDocId: 'a', fromDocType: 'commande' });
    expect(dispo(dossier([...deux, bon]))).toEqual([28, 23, 5]);
    // Facturée sans bon : la marchandise part avec la facture.
    const facture = piece('f', 'facture', 'envoyée', [sac(20)], { fromDocId: 'a', fromDocType: 'commande' });
    expect(dispo(dossier([...deux, facture]))).toEqual([20, 15, 5]);
  });

  it('la marchandise rendue par un avoir se promet de nouveau, avec ou sans les prix', () => {
    const facture = piece('f', 'facture', 'envoyée', [sac(20)], { fromDocId: 'a', fromDocType: 'commande' });
    const avoir = (qty: number, plus: Obj = {}) => piece('av', 'avoir', 'émis', [sac(qty, plus)], { creditOf: 'f' });
    expect(dispo(dossier([...deux, facture, avoir(20)]))).toEqual([40, 35, 5]);
    // Reprise en partie : le client ne réclame pas ce qu'il a rendu.
    expect(dispo(dossier([...deux, facture, avoir(4)]))).toEqual([24, 15, 9]);
    // Un avoir sans retour de marchandise : elle est toujours chez lui.
    expect(dispo(dossier([...deux, facture, avoir(20, { sansRetour: true })]))).toEqual([20, 15, 5]);
    // Le magasinier ne reçoit ni prix ni client : le même chiffre que la gérante.
    const sansPrix = (d: Obj): Obj => ({ ...d, clientId: undefined, number: undefined, lines: (d.lines as Obj[]).map((l) => ({ ...l, unitPrice: undefined, vatRate: undefined })) });
    expect(dispo(dossier([...deux, facture, avoir(20)].map(sansPrix)))).toEqual([40, 35, 5]);
  });

  it('un kit promet ses composants', () => {
    const plus = { catalog: [article('sac'), article('fer'), article('kit', { tracked: false, composants: [{ itemId: 'sac', qty: 3 }, { itemId: 'fer', qty: 2 }] })] };
    const d = dossier([piece('k', 'commande', 'reçue', [{ itemId: 'kit', label: 'kit', qty: 5, unitPrice: 90, vatRate: 19 }])], [entree('sac', 40), entree('fer', 40)], plus);
    expect(dispo(d)).toEqual([40, 15, 25]);
    expect(C.disponibilite(d, 'fer', undefined, JOUR).disponible).toBe(30);
  });

  it('un lot périmé ne se vend pas', () => {
    const d = dossier(deux, [entree('sac', 36, { lot: 'L1', peremption: '2027-06-30' }), entree('sac', 4, { lot: 'L0', peremption: '2026-12-20' })], {}, { parLot: true });
    const x = C.disponibilite(d, 'sac', undefined, JOUR);
    expect([x.stock, x.perimes, x.promis, x.disponible]).toEqual([40, 4, 35, 1]);
  });

  it('avec deux dépôts, le stock du dépôt de la pièce, sans entamer ce qui est promis en tout', () => {
    const d = dossier(deux, [entree('sac', 30), entree('sac', 30, { depotId: 'sfax' })], { depots: [{ id: 'sfax', nom: 'Sfax' }] });
    const vente = (depotId: string) => piece('v', 'facture', 'brouillon', [sac(1)], { depotId });
    expect(dispo(d, vente('sfax'))).toEqual([30, 35, 25]);
    // Trois cents promis à Tunis n'empêchent pas Sfax de vendre tant que l'ensemble y suffit.
    expect(dispo(dossier(deux, [entree('sac', 90), entree('sac', 10, { depotId: 'sfax' })], { depots: [{ id: 'sfax', nom: 'Sfax' }] }), vente('sfax'))).toEqual([10, 35, 10]);
  });
});

describe('la pièce ouverte', () => {
  const tiree = (de: string, type = 'livraison', plus: Obj = {}) => piece('', type, 'brouillon', [sac(1)], { fromDocId: de, fromDocType: 'commande', ...plus });
  it('ne se voit pas opposer sa propre commande, ni celles qui passent après elle', () => {
    const d = dossier(deux);
    expect(dispo(d, A)).toEqual([40, 0, 40]);
    expect(dispo(d, tiree('a'))).toEqual([40, 0, 40]);
    // La seconde : les vingt de la première sont pris.
    expect(dispo(d, B)).toEqual([40, 20, 20]);
    expect(dispo(d, tiree('b'))).toEqual([40, 20, 20]);
    // Une vente au comptoir passe après tout le monde.
    expect(dispo(d, piece('', 'facture', 'brouillon', [sac(1)]))).toEqual([40, 35, 5]);
  });

  it('dit la même chose que « À livrer »', () => {
    const bon = piece('bl', 'livraison', 'brouillon', [sac(10, { ligneCommande: 0 })], { fromDocId: 'b', fromDocType: 'commande' });
    const d = dossier([...deux, bon, cde('c', 30, '')]);
    // Dix sacs sont dans le bon en brouillon de B : A, servie la première, n'en a plus que trente devant elle.
    expect(dispo(d, A)).toEqual([40, 10, 30]);
    const donne = C.repartirStock(d, JOUR).find((x) => x.piece.id === 'c')?.lignes[0]?.donne;
    expect(dispo(d, tiree('c'))[2]).toBe(donne);
    expect(donne).toBe(5);
  });

  it('une facture tirée du devis accepté n\'a pas en face d\'elle la commande de ce devis', () => {
    const devis = piece('d', 'devis', 'accepté', [sac(20)]);
    const d = dossier([devis, { ...A, fromDocId: 'd', fromDocType: 'devis' }, B]);
    expect(dispo(d, piece('', 'facture', 'brouillon', [sac(20)], { fromDocId: 'd', fromDocType: 'devis' }))).toEqual([40, 0, 40]);
    expect(dispo(dossier([devis, B]), piece('', 'facture', 'brouillon', [sac(20)], { fromDocId: 'd', fromDocType: 'devis' }))).toEqual([40, 15, 25]);
  });

  it('prévient quand elle prend à un autre client, sans jamais le dire deux fois', () => {
    const d = dossier(deux), vente = (qty: number) => piece('', 'facture', 'brouillon', [sac(qty)]);
    expect(C.promessesEntamees(vente(5), d)).toEqual([]);
    expect(C.promessesEntamees(vente(20), d).map((x) => x.manqueAuxAutres)).toEqual([15]);
    // Quarante-cinq : il n'y en a pas assez au rayon, c'est l'avertissement d'avant qui parle.
    expect(C.promessesEntamees(vente(45), d)).toEqual([]);
    expect(C.stockImpact(vente(45), d).map((x) => x.itemId)).toEqual(['sac']);
    expect(C.stockImpact(vente(20), d)).toEqual([]);
    // Deux lignes du même article se lisent ensemble.
    expect(C.stockDeLaPiece(piece('', 'facture', 'brouillon', [sac(4), sac(4)]), d).get('sac')).toMatchObject({ have: 40, need: 8, promis: 35, dispo: 5, manqueAuxAutres: 3 });
  });
});

describe('à recommander', () => {
  const seuil = (docs: Obj[], plus: Obj = {}) => dossier(docs, undefined, plus, { minStock: 10, stockCible: 30 });
  it('ce qui est promis ne compte plus : l\'alerte, son compteur et « À faire » disent pareil', () => {
    expect([C.stockOf(seuil([]), 'sac').low, C.stockOf(seuil(deux), 'sac').low]).toEqual([false, true]);
    const d = seuil(deux);
    expect(C.stockAlerts(d).map((r) => [r.itemId, r.kind, r.promis])).toEqual([['sac', 'bas', 35]]);
    expect(C.stockTotals(d).low).toBe(1);
    expect(C.todoList(d, co, JOUR).find((x) => x.id === 'stock-bas')).toMatchObject({ count: 1, detail: 'Ciment gris 50 kg (40 sacs, dont 35 promis) — sous le seuil d\'alerte.' });
    // Un jour passé n'a pas de promesse : l'état du stock d'hier ne change pas avec les commandes d'aujourd'hui.
    expect(C.stockOf(d, 'sac', '2026-12-15')).toMatchObject({ promis: 0, low: false });
  });

  it('on commande de quoi livrer et revenir au niveau voulu', () => {
    expect(C.stockAlerts(seuil(deux))[0]?.aCommander).toBe(25);
    const cf = (id: string, status: string, qty: number, dueDate = '') => ({ id, number: id, status, supplierId: 's', date: '2026-12-01', dueDate, lines: [{ itemId: 'sac', label: 'Ciment', qty, unitPrice: 15, vatRate: 19 }] });
    expect(C.stockAlerts(seuil(deux, { supplierOrders: [cf('1', 'envoyée', 10)] }))[0]?.aCommander).toBe(15);
    // Ce qui arrive : les commandes parties, la plus proche d'abord ; un brouillon n'est pas parti.
    const x = C.disponibilite(seuil(deux, { supplierOrders: [cf('1', 'envoyée', 10), cf('2', 'envoyée', 60, '2027-01-10'), cf('3', 'brouillon', 7, '2026-12-26'), cf('4', 'demande', 5)] }), 'sac', undefined, JOUR);
    expect([x.attendu, x.arrive.map((a) => [a.id, a.reste, a.date])]).toEqual([70, [['2', 60, '2027-01-10'], ['1', 10, '']]]);
  });

  it('sans seuil ni stock à atteindre, rien ne se recommande, promis ou non', () => {
    expect(C.stockAlerts(dossier([...deux, cde('c', 30, '')]))).toEqual([]);
  });
});

// Un dossier tel qu'un rôle le reçoit du serveur, puis tel que son écran le relit.
type Partie = { collection: string; cle: string; contenu: unknown };
const recu = (d: Obj, role: string): { dossier: Obj; texte: string } => {
  const listes = ['documents', 'stockAdjustments', 'catalog', 'supplierOrders', 'receptions', 'purchases', 'clients', 'suppliers', 'stockTransfers', 'depots'];
  const parties: Partie[] = listes.flatMap((collection) => ((d[collection] ?? []) as Obj[]).map((contenu) => ({ collection, cle: String(contenu.id), contenu })));
  const { objets } = filtrer([role], parties);
  const l = Object.fromEntries(listes.map((c) => [c, (objets as Partie[]).filter((o) => o.collection === c).map((o) => o.contenu)]));
  return { dossier: C.migrateData({ company: co, ...l }), texte: JSON.stringify(l) };
};

describe('chaque rôle lit le même chiffre que la gérante', () => {
  const prix = { unitPrice: 777.5, vatRate: 19 };
  const cf = { id: 'cf', number: 'BCF-777', status: 'envoyée', supplierId: 'biz', date: '2026-12-01', dueDate: '2027-01-10', notes: 'fournisseur-secret', lines: [{ itemId: 'sac', label: 'Ciment', qty: 60, ...prix }] };
  const reception = { id: 'rc', number: 'REC-777', status: 'validée', orderId: 'cf', supplierId: 'biz', date: '2026-12-15', validatedTs: '2026-12-15T09:00:00Z', currency: 'DT', createdAt: 5, lines: [{ itemId: 'sac', label: 'Ciment', qty: 25, ligneCommande: 0, ...prix }] };
  const devis = piece('d', 'devis', 'accepté', [sac(7)]), devisCommande = piece('e', 'devis', 'accepté', [sac(20)]);
  const docs: Record<string, Obj[]> = {
    'une commande livrée en partie': [...deux, piece('bl', 'livraison', 'émis', [sac(12, { ligneCommande: 0 })], { fromDocId: 'a', fromDocType: 'commande' })],
    'une facture rendue par un avoir': [...deux, piece('f', 'facture', 'envoyée', [sac(20)], { fromDocId: 'a', fromDocType: 'commande' }), piece('av', 'avoir', 'émis', [sac(20)], { creditOf: 'f' })],
    'un avoir sans retour de marchandise': [...deux, piece('f', 'facture', 'envoyée', [sac(20)], { fromDocId: 'a', fromDocType: 'commande' }), piece('av', 'avoir', 'émis', [sac(20, { sansRetour: true })], { creditOf: 'f' })],
    'un devis accepté, avec sa facture d\'acompte': [B, devis, piece('ac', 'facture', 'envoyée', [{ label: 'Acompte', qty: 1, kind: 'acompte', ...prix }], { fromQuoteId: 'd', deposit: { quoteId: 'd', percent: 30, amount: 777.5 } })],
    'un devis devenu commande': [devisCommande, { ...A, fromDocId: 'e', fromDocType: 'devis' }, B],
    'des bons réunis sur une facture': [...deux, piece('bl', 'livraison', 'émis', [sac(20, { ligneCommande: 0 })], { fromDocId: 'a', fromDocType: 'commande' }),
      piece('f', 'facture', 'envoyée', [sac(20, { fromBon: true })], { bonsLivraison: [{ id: 'bl', number: 'BL-777', date: '2026-12-11' }] })],
  };
  for (const [quoi, documents] of Object.entries(docs)) it(quoi, () => {
    const d = dossier(documents, undefined, { supplierOrders: [cf], receptions: [reception], suppliers: [{ id: 'biz', name: 'Ciments de Bizerte' }] });
    const lu = (x: Obj) => { const r = C.disponibilite(x, 'sac', undefined, JOUR); return [r.stock, r.promis, r.disponible, r.attendu, r.arrive.map((y) => [y.reste, y.date])]; };
    const gerante = lu(d);
    expect(gerante.slice(3)).toEqual([35, [[35, '2027-01-10']]]);
    for (const role of ['magasinier', 'caissier', 'commercial']) expect([role, lu(recu(d, role).dossier)]).toEqual([role, gerante]);
    // Ni client, ni fournisseur, ni numéro, ni montant.
    const { texte } = recu(d, 'magasinier');
    expect(texte).not.toMatch(/777|secret|Bizerte|"cap"|"biz"|clientId|supplierId|percent|"amount"/);
  });
});
