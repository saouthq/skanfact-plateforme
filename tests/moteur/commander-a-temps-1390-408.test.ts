// Commander à temps (1.390.408 ; docs/livraisons.md, D-408). Pour combien de jours il reste d'un article au rythme où il part, en
// combien de jours son fournisseur livre vraiment, et ce qui manque dans un dépôt quand un autre en a. Rien ne s'invente : sans
// assez d'histoire, SkanFact ne dit rien.

import { describe, expect, it } from 'vitest';
import { filtrer } from '../../serveur/v10/droits.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Temps = { jours: number; parJour: number; delai: { jours: number; sur: number } | null; maintenant: boolean; pourLaLivraison: boolean; aCommander: number };
type Depot = { depotId: string; qty: number; min: number; manque: number; surplus: number };
type Alerte = { itemId: string; kind: string; aCommander: number; temps: Temps | null; depotsBas: Depot[]; depotsQuiDonnent: Depot[]; low: boolean };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  rythmeDeSortie: (d: Obj, article: string, jour?: string) => { parJour: number; jours: number; sorties: number } | null;
  delaiFournisseur: (d: Obj, fournisseur: string) => { jours: number; sur: number } | null;
  commandeATemps: (d: Obj, article: string, jour?: string) => Temps | null;
  vontManquer: (d: Obj, jour?: string) => Alerte[];
  stockAlerts: (d: Obj) => Alerte[];
  stockOf: (d: Obj, article: string) => Alerte;
  stockTotals: (d: Obj) => { low: number; depotsBas: number };
  todoList: (d: Obj, co: Obj, jour: string) => { id: string; count: number; label: string; detail: string }[];
  migrateData: (d: Obj) => Obj;
  today: () => string;
};

// Les alertes se lisent aujourd'hui : les dates de l'essai se comptent depuis le jour du moteur.
const JOUR = C.today();
const jour = (n: number) => new Date(Date.parse(`${JOUR}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const co: Obj = { name: 'Essai', currency: 'DT', regime: 'reel', paymentTermsDays: 30 };
const ligne = (qty: number, plus: Obj = {}) => ({ itemId: 'sac', label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice: 21, vatRate: 19, ...plus });
const piece = (id: string, type: string, qty: number, date: string, plus: Obj = {}): Obj => ({ id, type, status: type === 'livraison' ? 'émis' : 'envoyée', number: id.toUpperCase(), date, clientId: 'cap', createdAt: 1, lines: [ligne(qty)], discountRate: 0, withholdingRate: 0, payments: [], ...plus });
const entree = (qty: number, date: string, plus: Obj = {}): Obj => ({ id: `e-${qty}-${date}-${String(plus.depotId ?? '')}-${String(plus.itemId ?? '')}`, itemId: 'sac', qty, date, unitCost: 15, createdAt: 1, source: 'ajustement', note: '', ...plus });
const article = (id: string, plus: Obj = {}): Obj => ({ id, label: id, unit: 'pièce', unitPrice: 10, vatRate: 19, tracked: true, ...plus });
const dossier = (documents: Obj[], stock: Obj[], plus: Obj = {}, fiche: Obj = {}): Obj => C.migrateData({ company: co, clients: [{ id: 'cap', name: 'Matériaux du Cap' }], suppliers: [{ id: 'usine', name: 'Cimenterie' }, { id: 'port', name: 'Dépôt du port' }], documents, stockAdjustments: stock,
  catalog: [article('sac', { label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, ...fiche })], ...plus });

// Trois ventes de soixante sacs en quatre-vingt-dix jours : deux sacs par jour.
const ventes = [piece('f1', 'facture', 60, jour(-80)), piece('f2', 'facture', 60, jour(-40)), piece('f3', 'facture', 60, jour(-10))];
const long = entree(216, jour(-200)); // 216 − 180 = 36 en stock
// Une commande au fournisseur, et sa réception `delai` jours après.
const commande = (n: number, date: number, delai: number | null, plus: Obj = {}) => ({
  o: { id: `cf${n}`, number: `BCF-${n}`, supplierId: 'usine', status: 'envoyée', date: jour(date), dueDate: '', createdAt: n, lines: [ligne(10)], ...plus },
  r: delai === null ? null : { id: `r${n}`, number: `BR-${n}`, supplierId: 'usine', orderId: `cf${n}`, status: 'validée', date: jour(date + delai), createdAt: n, validatedTs: n, lines: [ligne(10, { ligneCommande: 0 })] },
});
const achats = (...cs: ReturnType<typeof commande>[]): Obj => ({ supplierOrders: cs.map((c) => c.o), receptions: cs.map((c) => c.r).filter(Boolean) });
const trois = [commande(1, -400, 40), commande(2, -350, 45), commande(3, -300, 90)]; // 45 jours au milieu
const stockDe = (n: number) => [entree(n + 180 - 30, jour(-200))]; // les trente reçus des trois commandes comptent aussi

describe('le rythme auquel un article part', () => {
  it('ce qui est sorti sur quatre-vingt-dix jours, par jour', () => {
    expect(C.rythmeDeSortie(dossier(ventes, [long]), 'sac', JOUR)).toEqual({ parJour: 2, jours: 90, sorties: 3 });
    // Avant les quatre-vingt-dix jours : une autre époque.
    expect(C.rythmeDeSortie(dossier([...ventes, piece('vieille', 'facture', 900, jour(-90))], [entree(2000, jour(-200))]), 'sac', JOUR)?.parJour).toBe(2);
    // Le premier jour de la fenêtre compte.
    expect(C.rythmeDeSortie(dossier([...ventes, piece('v', 'facture', 90, jour(-89))], [entree(2000, jour(-200))]), 'sac', JOUR)?.parJour).toBe(3);
  });

  it('ni un inventaire, ni la casse, ni un transfert ; la matière utilisée, si ; un retour se retire', () => {
    const autres = ['inventaire', 'casse', 'transfert', 'ajustement'].map((source, i) => entree(-9 - i, jour(-5), { source }));
    expect(C.rythmeDeSortie(dossier(ventes, [long, ...autres]), 'sac', JOUR)?.parJour).toBe(2);
    expect(C.rythmeDeSortie(dossier(ventes, [long, entree(-90, jour(-5), { source: 'consommation' })]), 'sac', JOUR)?.parJour).toBe(3);
    expect(C.rythmeDeSortie(dossier([...ventes, piece('av', 'avoir', 45, jour(-5), { status: 'émis', creditOf: 'f3' })], [long]), 'sac', JOUR)?.parJour).toBe(1.5);
  });

  it('moins de trois sorties, ou moins de trente jours d\'histoire : rien', () => {
    expect(C.rythmeDeSortie(dossier(ventes.slice(0, 2), [long]), 'sac', JOUR)).toBeNull();
    // Trois lignes d'une même facture ne font qu'une sortie.
    expect(C.rythmeDeSortie(dossier([piece('f', 'facture', 1, jour(-9), { lines: [ligne(1), ligne(2), ligne(3)] })], [long]), 'sac', JOUR)).toBeNull();
    const debut = (n: number) => dossier([-3, -2, -1].map((j) => piece(`g${j}`, 'facture', 10, jour(j))), [entree(100, jour(n))]);
    expect(C.rythmeDeSortie(debut(-28), 'sac', JOUR)).toBeNull();
    // Trente jours : le rythme se lit sur ces trente jours-là, pas sur quatre-vingt-dix.
    expect(C.rythmeDeSortie(debut(-29), 'sac', JOUR)).toEqual({ parJour: 1, jours: 30, sorties: 3 });
    // Un stock de départ sans date n'est pas une histoire.
    expect(C.rythmeDeSortie(dossier([-3, -2, -1].map((j) => piece(`g${j}`, 'facture', 10, jour(j))), [], {}, { initialQty: 100 }), 'sac', JOUR)).toBeNull();
  });
});

describe('le délai vrai d\'un fournisseur', () => {
  const delai = (...cs: ReturnType<typeof commande>[]) => C.delaiFournisseur(dossier([], [], achats(...cs)), 'usine');
  it('deux commandes : rien ; trois : celle du milieu, qu\'un gros retard ne change pas', () => {
    expect(delai(...trois.slice(0, 2))).toBeNull();
    expect(delai(...trois)).toEqual({ jours: 45, sur: 3 });
    expect(C.delaiFournisseur(dossier([], [], achats(...trois)), 'port')).toBeNull();
  });

  it('les cinq dernières commandes seulement, et le milieu de quatre se compte au plus long', () => {
    const recentes = [-250, -200, -150, -100, -60].map((d, i) => commande(10 + i, d, 10 + i));
    expect(delai(...trois, ...recentes)).toEqual({ jours: 12, sur: 5 });
    expect(delai(...recentes.slice(0, 4))).toEqual({ jours: 12, sur: 4 }); // 10, 11, 12, 13 : onze et demi
  });

  it('une réception en brouillon n\'a rien reçu, et la première livraison fait le délai', () => {
    const deux = trois.slice(0, 2), c = commande(4, -100, 5);
    expect(delai(...deux, { ...c, r: { ...c.r, status: 'brouillon' } as never })).toBeNull();
    const d = achats(...trois);
    (d.receptions as Obj[]).push({ ...(trois[1]?.r as Obj), id: 'suite', date: jour(-200) });
    expect(C.delaiFournisseur(dossier([], [], d), 'usine')?.jours).toBe(45);
  });
});

describe('commander maintenant', () => {
  const cas = (stock: number, plus: Obj = {}, fiche: Obj = {}) => dossier(ventes, stockDe(stock), { ...achats(...trois), ...plus }, fiche);
  const T = (d: Obj) => { const x = C.commandeATemps(d, 'sac', JOUR); return x && [x.jours, x.delai?.jours, x.maintenant, x.aCommander]; };
  it('trente-six sacs à deux par jour : dix-huit jours, et quarante-cinq pour être livré', () => {
    expect(T(cas(36))).toEqual([18, 45, true, 90]);
    // Cinquante jours de stock : rien ne presse.
    expect(T(cas(100))).toEqual([50, 45, false, 0]);
    // Le jour même où il faut commander : quarante-cinq jours pile.
    expect(T(cas(90))).toEqual([45, 45, true, 90]);
    expect(T(cas(92))).toEqual([46, 45, false, 0]);
  });

  it('ce qui est promis est déjà parti ; ce qui est en commande arrive', () => {
    const promis = piece('cde', 'commande', 30, jour(-1), { status: 'reçue' });
    expect(T(dossier([...ventes, promis], stockDe(36), achats(...trois)))).toEqual([3, 45, true, 90]);
    const enCours = (qty: number, status = 'envoyée') => achats(...trois, commande(9, -2, null, { status, lines: [ligne(qty)] }));
    expect(T(cas(36, enCours(90)))).toEqual([18, 45, false, 0]);
    // Un brouillon se compte aussi : le bouton « Commander » le remplirait deux fois.
    expect(T(cas(36, enCours(90, 'brouillon')))).toEqual([18, 45, false, 0]);
    expect(T(cas(36, enCours(20)))).toEqual([18, 45, true, 70]);
  });

  it('le stock à atteindre, quand il demande davantage ; jamais moins qu\'une livraison', () => {
    expect(T(cas(36, {}, { stockCible: 200 }))).toEqual([18, 45, true, 164]);
    expect(T(cas(36, {}, { stockCible: 40 }))).toEqual([18, 45, true, 90]);
    expect(C.commandeATemps(cas(36, {}, { stockCible: 200 }), 'sac', JOUR)?.pourLaLivraison).toBe(false);
    expect(C.commandeATemps(cas(36, {}, { stockCible: 40 }), 'sac', JOUR)?.pourLaLivraison).toBe(true);
  });

  it('sans fournisseur connu ou sans délai mesuré : les jours, et rien d\'autre', () => {
    expect(T(dossier(ventes, [long]))).toEqual([18, undefined, false, 0]);
    expect(C.vontManquer(dossier(ventes, [long]), JOUR)).toEqual([]);
  });

  it('l\'article sans seuil qui va manquer se montre, une seule fois', () => {
    expect(C.vontManquer(cas(36), JOUR).map((r) => [r.itemId, r.kind, r.aCommander, r.temps?.jours])).toEqual([['sac', 'bientot', 90, 18]]);
    expect(C.stockAlerts(cas(36))).toEqual([]);
    expect(C.vontManquer(cas(100), JOUR)).toEqual([]);
    // Sous son seuil, il est déjà dans les alertes : elles disent la même chose, et proposent la même quantité.
    const bas = cas(36, {}, { minStock: 40 });
    expect(C.stockAlerts(bas).map((r) => [r.kind, r.aCommander, r.temps?.maintenant])).toEqual([['bas', 90, true]]);
    expect(C.vontManquer(bas, JOUR)).toEqual([]);
    // Rien de mesuré : la quantité d'avant, jusqu'au seuil.
    expect(C.stockAlerts(dossier(ventes, [long], {}, { minStock: 40 })).map((r) => [r.kind, r.aCommander])).toEqual([['bas', 4]]);
  });

  it('un article archivé ne se recommande plus', () => {
    expect(C.stockAlerts(cas(36, {}, { minStock: 40, archived: '2026-01-01' }))).toEqual([]);
    expect(C.vontManquer(cas(36, {}, { archived: '2026-01-01' }), JOUR)).toEqual([]);
  });

  it('« À faire » les annonce, avec le même compte', () => {
    const x = C.todoList(cas(36), co, JOUR).find((t) => t.id === 'stock-bientot');
    expect([x?.count, x?.label]).toEqual([1, '1 article à commander maintenant']);
    expect(x?.detail).toBe('Ciment gris 50 kg : il en reste pour 18 jours, et une livraison prend 45 jours environ.');
    expect(C.todoList(cas(100), co, JOUR).find((t) => t.id === 'stock-bientot')).toBeUndefined();
    const detail = (stock: number) => C.todoList(cas(stock), co, JOUR).find((t) => t.id === 'stock-bientot')?.detail;
    expect(detail(1)).toContain('il en reste pour moins d\'un jour,');
    expect(detail(0)).toContain('il n\'en reste plus,');
  });
});

describe('un minimum par dépôt', () => {
  const sfax = { id: 'sfax', nom: 'Dépôt de Sfax' }, camion = { id: 'camion', nom: 'Camion' };
  const deux = (tunis: number, aSfax: number, seuilsDepots: Obj, fiche: Obj = {}, plus: Obj = {}) => dossier([], [entree(tunis, jour(-50)), entree(aSfax, jour(-50), { depotId: 'sfax' })], { depots: [sfax, camion], ...plus }, { seuilsDepots, ...fiche });
  it('Sfax en a trois pour dix : le dépôt principal lui en donne sept', () => {
    const d = deux(80, 3, { sfax: 10 }), [r] = C.stockAlerts(d);
    expect([r?.kind, r?.aCommander, r?.depotsBas.map((x) => [x.depotId, x.qty, x.min, x.manque])]).toEqual(['depotBas', 0, [['sfax', 3, 10, 7]]]);
    expect(r?.depotsQuiDonnent.map((x) => [x.depotId, x.surplus])).toEqual([['principal', 80]]);
    expect([C.stockTotals(d).low, C.stockTotals(d).depotsBas]).toEqual([1, 1]);
    // Dix pour dix : il a son compte.
    expect(C.stockAlerts(deux(80, 10, { sfax: 10 }))).toEqual([]);
    // Sans minimum réglé, rien ne change.
    expect(C.stockAlerts(deux(80, 0, {}))).toEqual([]);
  });

  it('un dépôt ne se vide pas pour en remplir un autre ; ce qui manque encore se commande', () => {
    // Le principal en garde soixante-dix-huit : il n'en donne que deux.
    const d = deux(80, 3, { sfax: 10, principal: 78 }), [r] = C.stockAlerts(d);
    expect([r?.depotsQuiDonnent.map((x) => x.surplus), r?.aCommander]).toEqual([[2], 5]);
    const enCours = achats(commande(9, -2, null, { lines: [ligne(4)] }));
    expect(C.stockAlerts(deux(80, 3, { sfax: 10, principal: 78 }, {}, enCours))[0]?.aCommander).toBe(1);
  });

  it('le plus loin de son compte d\'abord, un dépôt vide compris', () => {
    expect(C.stockAlerts(deux(80, 6, { sfax: 10, camion: 5 }))[0]?.depotsBas.map((x) => x.depotId)).toEqual(['camion', 'sfax']);
    // Un dépôt supprimé depuis ne réclame plus rien.
    expect(C.stockAlerts(deux(80, 20, { sfax: 10, disparu: 5 }))).toEqual([]);
  });

  it('l\'article entier sous son seuil reste une seule alerte ; un dépôt en négatif garde la sienne', () => {
    const bas = C.stockAlerts(deux(4, 3, { sfax: 10 }, { minStock: 20 }));
    expect(bas.map((r) => [r.kind, r.depotsBas.length])).toEqual([['bas', 1]]);
    expect(C.stockTotals(deux(4, 3, { sfax: 10 }, { minStock: 20 })).low).toBe(1);
    expect(C.stockAlerts(deux(80, -3, { sfax: 10 })).map((r) => r.kind)).toEqual(['negatifDepot']);
  });

  it('le dépôt à remplir ne cache pas l\'article qui va manquer partout', () => {
    const d = dossier(ventes, [...stockDe(33), entree(3, jour(-50), { depotId: 'sfax' })], { ...achats(...trois), depots: [sfax] }, { seuilsDepots: { sfax: 10 } });
    expect(C.stockAlerts(d).map((r) => [r.kind, r.aCommander])).toEqual([['depotBas', 0]]);
    expect(C.vontManquer(d, JOUR).map((r) => [r.itemId, r.aCommander])).toEqual([['sac', 90]]);
  });

  it('« À faire » nomme le dépôt', () => {
    const x = C.todoList(deux(80, 3, { sfax: 10 }), co, JOUR).find((t) => t.id === 'stock-depot');
    expect([x?.count, x?.label, x?.detail]).toEqual([1, '1 article sous le minimum d\'un dépôt', 'Ciment gris 50 kg (Dépôt de Sfax : 3 pour un minimum de 10). Un transfert ou une commande le remplit.']);
    // L'article n'est pas annoncé deux fois.
    expect(C.todoList(deux(80, 3, { sfax: 10 }), co, JOUR).find((t) => t.id === 'stock-bas')).toBeUndefined();
  });
});

describe('ce que chaque rôle lit', () => {
  const d = dossier(ventes, stockDe(36), achats(...trois), { minStock: 40 });
  const recu = (role: string): Obj => {
    const listes = ['documents', 'stockAdjustments', 'catalog', 'supplierOrders', 'receptions', 'purchases', 'clients', 'suppliers', 'depots'];
    const { objets } = filtrer([role], listes.flatMap((collection) => ((d[collection] ?? []) as Obj[]).map((contenu) => ({ collection, cle: String(contenu.id), contenu }))));
    return C.migrateData({ company: co, ...Object.fromEntries(listes.map((c) => [c, objets.filter((o) => o.collection === c).map((o) => o.contenu)])) });
  };
  it('le magasinier et le commercial lisent les mêmes jours que la gérante ; le délai, pour qui lit les achats', () => {
    const de = (role: string) => { const x = C.commandeATemps(recu(role), 'sac', JOUR); return [x?.jours, x?.delai?.jours]; };
    expect(de('proprietaire')).toEqual([18, 45]);
    expect(de('magasinier')).toEqual([18, undefined]);
    expect(de('commercial')).toEqual([18, undefined]);
  });
});
