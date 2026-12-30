// Un arrivage de plusieurs factures (1.390.503, manque n° 3 des vidéos ; docs/achats.md) : un conteneur, une facture en dollars, une en euros, une seule
// déclaration. Ce que ce fichier tient :
//   - une facture seule ne change pas ; deux factures de la même monnaie font exactement ce que ferait une seule qui aurait toutes leurs lignes ;
//   - deux monnaies ne s'additionnent pas : la valeur se compare en dinars ;
//   - un frais rattaché à n'importe laquelle est commun à toutes ; un transport écrit SUR une facture reste à ses articles ;
//   - à une date, on ne lit que ce qui est daté jusqu'à elle : un mois déjà clôturé ne bouge pas ;
//   - deux appareils, une première facture supprimée, une chaîne : elles restent ensemble, et chaque appareil lit la même chose.
// Chiffres et noms inventés.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, A = ecranDeLaPlateforme('arrivage.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', activity: 'commerce' };
const DEC = { from: '2026-12-01', to: '2026-12-31' };
const article = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}) => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const frais = (label: string, prix: number, plus: Obj = {}) => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const piece = (id: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: id.toUpperCase(), date: '2026-12-10', supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [], lines, ...plus });
const NOMS = [['lan', 'Lanterne'], ['pot', 'Pot en terre'], ['mir', 'Miroir'], ['tap', 'Tapis']];
const dossier = (purchases: Obj[], plus: Obj = {}, nonSuivi = ''): Obj => ({ company: co, clients: [], receptions: [], stockAdjustments: [], movements: [], accounts: [], employees: [], payslips: [], projects: [{ id: 'a1', name: 'Riad' }],
  suppliers: [{ id: 'yiwu', name: 'Yiwu Trade' }, { id: 'lyon', name: 'Maison du Rhône' }, { id: 'tra', name: 'Maritime du Lac' }], catalog: NOMS.map(([id, label]) => ({ id, label, tracked: id !== nonSuivi, vatRate: 19 })), documents: [], purchases: structuredClone(purchases), ...plus });

// 1 000 $ à 3 : 3 000 DT de lanternes, 1 500 DT de pots ; 400 € à 3,5 : 700 DT de miroirs, 700 DT de tapis. L'unité pèse 0,4, 2, 4 et 30 kilos.
const DOLLARS = [article('lan', 'Lanterne', 100, 10, { poids: 0.4, volume: 0.005, tauxDouane: 10 }), article('pot', 'Pot en terre', 200, 2.5, { poids: 2, volume: 0.0075, tauxDouane: 30 })];
const EUROS = [article('mir', 'Miroir', 10, 20, { poids: 4, volume: 0.05, tauxDouane: 20 }), article('tap', 'Tapis', 4, 50, { poids: 30, volume: 0.25, tauxDouane: 0 })];
const yt = (plus: Obj = {}, lignes: Obj[] = DOLLARS) => piece('yt-88', lignes, { currency: 'USD', exchangeRate: 3, ...plus });
const fr = (plus: Obj = {}, lignes: Obj[] = EUROS) => piece('fr-12', lignes, { currency: 'EUR', exchangeRate: 3.5, supplierId: 'lyon', date: '2026-12-11', arrivageDe: 'yt-88', ...plus });
const aPart = (lignes: Obj[], plus: Obj = {}) => piece('t-1', lignes, { approchePour: 'yt-88', supplierId: 'tra', date: '2026-12-20', ...plus });
const parts = (d: Obj) => d.purchases.filter((p: Obj) => p.lines.some((l: Obj) => l.destination === 'stock')).flatMap((p: Obj) => C.coutsDeRevient(d, p).map((x: Obj) => x.part));
const cmp = (d: Obj) => NOMS.map(([id]) => C.stockOf(d, id).cmp);
const total = (xs: number[]) => C.round3(xs.reduce((s, x) => s + x, 0));

describe('un conteneur, plusieurs factures (1.390.503)', () => {
  it('un transport commun se partage entre les articles de toutes, leur valeur en dinars', () => {
    const d = dossier([yt(), fr(), aPart([frais('Transport', 590)])]);
    expect(parts(d)).toEqual([300, 150, 70, 70]);
    // Le stock compte la même chose : 30 DT la lanterne et 3 de transport, 175 DT le tapis et 17,5.
    expect(cmp(d)).toEqual([33, 8.25, 77, 192.5]);
    expect(C.stockTotals(d).value).toBe(6490);
    // Seule, la facture en dollars portait tout ; et rien ne se partage avec une facture qui n'est pas de l'arrivage.
    expect(parts(dossier([yt(), fr({ arrivageDe: '' }), aPart([frais('Transport', 590)])]))).toEqual([393.333, 196.667, 0, 0]);
  });

  it('selon le poids, le volume, la quantité ou le taux de douane, la même règle vaut pour toutes les lignes', () => {
    const avec = (repartir: string, montant: number) => parts(dossier([yt(), fr(), aPart([frais('Frais', montant, { repartir })])]));
    expect(avec('poids', 600)).toEqual([40, 400, 40, 120]);          // 40, 400, 40 et 120 kg
    expect(avec('volume', 350)).toEqual([50, 150, 50, 100]);         // 0,5, 1,5, 0,5 et 1 m³
    expect(avec('quantite', 314)).toEqual([100, 200, 10, 4]);
    expect(avec('taux', 890)).toEqual([300, 450, 140, 0]);           // 10 % de 3 000, 30 % de 1 500, 20 % de 700, 0 % : en dinars
    // Le poids du tapis manque : tout le transport attend, partagé selon la valeur, sur les deux factures.
    const sans = [EUROS[0], { ...EUROS[1], poids: null }] as Obj[];
    expect(parts(dossier([yt(), fr({}, sans), aPart([frais('Transport', 590, { repartir: 'poids' })])]))).toEqual([300, 150, 70, 70]);
  });

  it('rattaché à l\'une ou à l\'autre, un frais est commun ; écrit sur une facture, il reste à ses articles', () => {
    expect(parts(dossier([yt(), fr(), aPart([frais('Transport', 590)], { approchePour: 'fr-12' })]))).toEqual([300, 150, 70, 70]);
    // 90 $ de fret écrits sur la facture en dollars (270 DT) : 180 pour les lanternes, 90 pour les pots, rien pour les miroirs.
    const d = dossier([yt({}, [...DOLLARS, frais('Sea freight', 90, { approche: true })]), fr({}, [...EUROS, frais('Emballage', 20, { approche: true, repartir: 'poids' })]), aPart([frais('Transport', 590)])]);
    expect(parts(d)).toEqual([480, 240, 87.5, 122.5]);
    // Ce que la page en lit : le transport de tous, et chaque ligne écrite sur une facture, avec la facture qui la porte.
    const fa = C.fraisDApproche(d, 'fr-12');
    expect(fa).toEqual(C.fraisDApproche(d, 'yt-88'));
    expect([fa.total, fa.pieces.map((x: Obj) => [x.id, x.montant, x.achat || ''])]).toEqual([930, [['t-1', 590, ''], ['yt-88', 270, 'yt-88'], ['fr-12', 70, 'fr-12']]]);
    expect(total(parts(d))).toBe(fa.total);
    // Les clés dont CETTE facture se sert : l'emballage au poids est à l'autre.
    expect([C.partageDesFrais(d, d.purchases[0]), C.partageDesFrais(d, d.purchases[1])]).toEqual([['valeur'], ['valeur', 'poids']]);
    // Un autre arrivage, partagé autrement, ne s'y mêle pas.
    const z = dossier([yt(), fr(), aPart([frais('Transport', 590, { repartir: 'volume' })]), piece('z', [article('tap', 'Tapis', 1, 10)]), aPart([frais('Livraison', 9)], { id: 't-9', approchePour: 'z' })]);
    expect(C.partageDesFrais(z, z.purchases[0])).toEqual(['volume']);
  });

  it('deux factures de la même monnaie : exactement une facture qui aurait toutes leurs lignes', () => {
    const toutes = [...DOLLARS, ...EUROS];
    for (const repartir of ['valeur', 'quantite', 'poids', 'volume', 'taux']) for (const pour of ['yt-88', 'fr-12']) for (const nonSuivi of ['', 'tap']) {
      const f = [frais('Transport', 777.777, { repartir }), frais('Transit', 100.001)], a = { projectId: 'a1' };
      const deux = dossier([yt({ currency: 'EUR', exchangeRate: 3.337, ...a }), fr({ exchangeRate: 3.337, ...a }), aPart(f, { approchePour: pour, ...a })], {}, nonSuivi);
      const une = dossier([yt({ currency: 'EUR', exchangeRate: 3.337, ...a }, toutes), aPart(f, a)], {}, nonSuivi);
      const dit = (d: Obj) => { const r = C.simpleResult(d, co, DEC), affaire = d.purchases.map((p: Obj) => C.coutAchatPourAffaire(p, co, d, 'a1'));
        return [parts(d), cmp(d), C.stockTotals(d).value, r.fraisAuStock, r.resultat, total(affaire.map((x: Obj) => x.cout)), total(affaire.map((x: Obj) => x.enStock))]; };
      expect(dit(deux), `${repartir}, rattaché à ${pour}, ${nonSuivi || 'tout suivi'}`).toEqual(dit(une));
    }
  });

  it('un article non suivi de l\'autre facture laisse sa part en charge', () => {
    const d = dossier([yt(), fr(), aPart([frais('Transport', 590)])], {}, 'tap');
    expect(C.partDesFraisAuStock(d, d.purchases[2])).toBeCloseTo(520 / 590, 9);
    expect(C.simpleResult(d, co, DEC).fraisAuStock).toBe(520);
    expect(C.coutsDeRevient(d, d.purchases[1]).map((x: Obj) => [x.label, x.suivi, x.part, x.apres])).toEqual([['Miroir', true, 70, 77], ['Tapis', false, 70, null]]);
  });

  it('à une date, on ne lit que ce qui est daté jusqu\'à elle', () => {
    const d = dossier([yt(), fr({ date: '2027-01-05' }), aPart([frais('Transport', 590)])]);
    // Au 31 décembre, la facture de janvier n'existe pas encore : les dollars portent tout, et ce mois-là ne bougera plus.
    const cout = (id: string, jour?: string) => C.stockMovements(d, id, jour).map((m: Obj) => m.unitCost);
    expect([cout('lan', '2026-12-31'), cout('mir', '2026-12-31')]).toEqual([[33.933], []]);
    expect([cout('lan'), cout('mir')]).toEqual([[33], [77]]);
    expect(C.stockTotals(d, '2026-12-31').value).toBe(C.stockTotals(dossier([yt(), aPart([frais('Transport', 590)])]), '2026-12-31').value);
    // La première datée après l'autre : jusque-là, l'autre porte les frais déjà payés pour elles deux.
    const e = dossier([yt({ date: '2027-01-05' }), fr(), aPart([frais('Transport', 590)])]);
    expect([C.stockOf(e, 'mir', '2026-12-31').cmp, C.stockOf(e, 'mir').cmp]).toEqual([99.5, 77]);
  });

  it('la marchandise reçue d\'abord par une réception prend la même part', () => {
    const recue = EUROS.map((l, i) => ({ ...l, recue: true, origine: { commande: 'c1', ligne: i } }));
    const d = dossier([yt(), fr({ receptions: [{ id: 'r1' }] }, recue), aPart([frais('Transport', 590)])],
      { receptions: [{ id: 'r1', orderId: 'c1', number: 'BR-1', status: 'validée', date: '2026-12-11', supplierId: 'lyon', currency: 'EUR', exchangeRate: 3.4, lines: recue.map((l, i) => ({ ...l, ligneCommande: i })) }] });
    expect(cmp(d)).toEqual([33, 8.25, 77, 192.5]);
    expect(C.coutsDeRevient(d, d.purchases[1]).map((x: Obj) => x.apres)).toEqual([77, 192.5]);
  });

  it('un montant commun qu\'on demande à part se partage pareil (l\'avance d\'impôt dans les prix)', () => {
    const d = dossier([yt(), fr()]), de = (i: number, n: unknown) => [...C.repartitionApproche(d, d.purchases[i], n)];
    expect([de(0, 590), de(1, 590)]).toEqual([[[0, 300], [1, 150]], [[0, 70], [1, 70]]]);
    expect(de(1, { poids: 600 })).toEqual([[0, 40], [1, 120]]);
    expect(de(1, 0)).toEqual([]);
  });

  it('un achat corrigé sur sa page se lit tel qu\'on le tape, les autres tels qu\'ils sont', () => {
    const d = dossier([yt(), fr(), aPart([frais('Transport', 660)])]), brouillon = { ...d.purchases[1], lines: [EUROS[0], { ...EUROS[1], qty: 8 }] };
    // Huit tapis : 1 400 DT au lieu de 700, la marchandise vaut 6 600 DT.
    expect(C.coutsDeRevient(d, brouillon).map((x: Obj) => x.part)).toEqual([70, 140]);
    expect(C.coutsDeRevient(d, d.purchases[0]).map((x: Obj) => x.part)).toEqual([335.593, 167.797]);
  });
});

describe('qui est dans l\'arrivage (1.390.503)', () => {
  const ids = (d: Obj, id: string) => C.facturesDeLArrivage(d, d.purchases.find((p: Obj) => p.id === id)).map((p: Obj) => p.id);
  const nue = (id: string, plus: Obj = {}) => piece(id, DOLLARS, plus);

  it('la première en tête, les autres par date ; un achat seul est seul', () => {
    const d = dossier([nue('c', { arrivageDe: 'a', date: '2026-12-09' }), nue('b', { arrivageDe: 'a', date: '2026-12-15' }), nue('a', { date: '2026-12-20' }), nue('z')]);
    expect(['a', 'b', 'c', 'z'].map((x) => ids(d, x))).toEqual([['a', 'c', 'b'], ['a', 'c', 'b'], ['a', 'c', 'b'], ['z']]);
  });

  it('ni un avoir, ni un acompte, ni une facture de frais n\'en font partie', () => {
    const d = dossier([nue('a'), nue('b', { arrivageDe: 'a' }), nue('v', { arrivageDe: 'a', kind: 'avoir' }), nue('k', { arrivageDe: 'a', kind: 'acompte' }), nue('d', { arrivageDe: 'a', kind: 'depense' }), nue('f', { arrivageDe: 'a', approchePour: 'z' })]);
    expect(ids(d, 'a')).toEqual(['a', 'b']);
    expect(['v', 'k', 'd', 'f'].map((x) => ids(d, x))).toEqual([['v'], ['k'], ['d'], ['f']]);
  });

  it('la première supprimée, une chaîne, une boucle entre deux appareils : elles restent ensemble, dans le même ordre partout', () => {
    const sans = [nue('b', { arrivageDe: 'a', date: '2026-12-15' }), nue('c', { arrivageDe: 'a', date: '2026-12-09' })];
    expect(ids(dossier(sans), 'b')).toEqual(['c', 'b']);
    const chaine = [nue('c', { arrivageDe: 'b' }), nue('b', { arrivageDe: 'a' }), nue('a')];
    expect(ids(dossier(chaine), 'c')).toEqual(['a', 'b', 'c']);
    // Chacune nomme l'autre : la plus ancienne passe en tête ; le même jour, l'ordre des clés décide, jamais celui de la liste.
    const boucle = [nue('b', { arrivageDe: 'a' }), nue('a', { arrivageDe: 'b' }), nue('q', { arrivageDe: 'b', date: '2026-12-01' })];
    for (const xs of [boucle, [...boucle].reverse()]) expect(ids(dossier(xs), 'a')).toEqual(['q', 'a', 'b']);
    expect(ids(dossier([nue('a', { arrivageDe: 'a' })]), 'a')).toEqual(['a']);
  });

  it('ranger une facture dans l\'arrivage d\'une autre nomme la première ; en sortir une n\'emmène personne', () => {
    const d = dossier([nue('a'), nue('b'), nue('c'), nue('d')]), de = (id: string) => d.purchases.find((p: Obj) => p.id === id);
    C.rangerDansLArrivage(d, de('b'), de('a'));
    C.rangerDansLArrivage(d, de('c'), de('b'));   // choisie depuis la seconde : c'est la première qu'elle nomme
    expect([de('b').arrivageDe, de('c').arrivageDe, ids(d, 'c')]).toEqual(['a', 'a', ['a', 'b', 'c']]);
    de('d').arrivageDe = 'c';                     // un autre appareil l'a rangée derrière la troisième
    C.sortirDeLArrivage(d, de('c'));
    expect([ids(d, 'a'), ids(d, 'c'), 'arrivageDe' in de('c')]).toEqual([['a', 'b', 'd'], ['c'], false]);
  });
});

describe('la page d\'un arrivage de plusieurs factures, sans écran (1.390.503)', () => {
  const AUJ = '2026-12-30';
  const neuve = (qui: string, date: string) => piece(`n-${qui}`, [], { supplierId: qui, date, dueDate: date, number: '' });
  const ouvrir = (d: Obj) => A.lire(d, C.facturesDeLArrivage(d, d.purchases[0])[0], AUJ) as Obj;
  const voir = (d: Obj, e: Obj) => A.calculer(d, C.facturesDeLArrivage(d, d.purchases[0])[0], e, neuve) as Obj;
  const ligne = (e: Obj, k: string) => e.lignes.find((l: Obj) => l.k === k) as Obj;
  const transport = (n: number, plus: Obj = {}) => aPart([frais('Transport', n, { frais: 'transport' })], plus);
  const lesFrais = (e: Obj) => e.lignes.filter((l: Obj) => l.ht > 0).map((l: Obj) => [l.k, l.ht, l.piece]);

  it('un chiffre par monnaie : ce que te revient un dollar, ce que te revient un euro', () => {
    const d = dossier([yt(), fr(), transport(590)]), r = voir(d, ouvrir(d));
    expect(r.coefs).toEqual([{ devise: 'USD', montant: 1500, total: 4950, coef: 3.3, coefLivres: 3.3 }, { devise: 'EUR', montant: 400, total: 1540, coef: 3.85, coefLivres: 3.85 }]);
    expect([r.marchandise, r.frais, r.total, r.partage]).toEqual([5900, 590, 6490, ['valeur']]);
    expect(r.factures.map((f: Obj) => [f.id, f.montant, f.marchandise])).toEqual([['yt-88', 1500, 4500], ['fr-12', 400, 1400]]);
    expect(r.lignes.map((l: Obj) => [l.label, l.prix, l.devise, l.revient])).toEqual([['Lanterne', 10, 'USD', 33], ['Pot en terre', 2.5, 'USD', 8.25], ['Miroir', 20, 'EUR', 77], ['Tapis', 50, 'EUR', 192.5]]);
    expect(r.lignes.map((l: Obj) => l.revient)).toEqual(cmp(d));
    // L'avance d'impôt, dans les prix seulement : partagée comme le reste, entre toutes.
    const dou = piece('dou', [frais('Droits de douane', 0, { frais: 'droits', douane: 'droits' })], { approchePour: 'yt-88', supplierId: 'dou', avanceImpot: 590, date: '2026-12-20' });
    const a = dossier([yt(), fr(), transport(590), dou]), e = ouvrir(a); e.avanceDansPrix = true;
    expect(voir(a, e).coefs.map((c: Obj) => [c.coef, c.coefLivres])).toEqual([[3.6, 3.3], [4.2, 3.85]]);
    // Deux factures en dollars : un seul chiffre. Une première sans marchandise n'en a pas.
    const m = dossier([yt(), fr({ currency: 'USD', exchangeRate: 3 }), transport(570)]);
    expect(voir(m, ouvrir(m)).coefs).toEqual([{ devise: 'USD', montant: 1900, total: 6270, coef: 3.3, coefLivres: 3.3 }]);
    const v = dossier([yt({}, [frais('Échantillons', 10)]), fr()]);
    expect(voir(v, ouvrir(v)).coefs.map((c: Obj) => [c.devise, c.coef])).toEqual([['EUR', 3.5]]);
  });

  it('le même article sur les deux : une rangée, son prix moyen en dinars, et son poids sur chacune de ses lignes', () => {
    const d = dossier([yt(), fr({}, [article('lan', 'Lanterne', 20, 8), article('tap', 'Tapis', 4, 50)]), transport(626, { lines: [frais('Transport', 626, { frais: 'transport', repartir: 'poids' })] })]), e = ouvrir(d);
    let r = voir(d, e);
    expect(r.lignes.map((l: Obj) => [l.label, l.qty, l.prix, l.devise, l.rangs])).toEqual([['Lanterne', 120, 29.667, 'DT', [0, 'fr-12/0']], ['Pot en terre', 200, 2.5, 'USD', [1]], ['Tapis', 4, 50, 'EUR', ['fr-12/1']]]);
    // Ce que pesait la lanterne se sait déjà par l'autre facture ; le tapis, personne ne l'a dit.
    expect([r.mesures[0].dites, r.mesures[0].manque]).toEqual([[48, 400, null], ['Tapis']]);
    A.mesurer(e, r.lignes[0], 'poids', 60); A.mesurer(e, r.lignes[2], 'poids', 140);
    r = voir(d, e);
    expect([r.mesures[0].dites, r.mesures[0].total, r.plan.partage.relues.map((x: Obj) => [x.id, x.lines.map((l: Obj) => l.poids)])]).toEqual([[60, 400, 140], 600, [['yt-88', [0.5, 2]], ['fr-12', [0.5, 35]]]]);
  });

  it('un cours qui manque sur une seule : aucun coût, et ses euros ne valent pas des dinars', () => {
    const d = dossier([yt({}, [...DOLLARS, frais('Sea freight', 90, { approche: true })]), fr({ exchangeRate: '' }, [...EUROS, frais('Emballage', 20, { approche: true })]), transport(590)]), e = ouvrir(d), r = voir(d, e);
    expect([r.sansCours, r.total, r.marchandise, r.frais, r.coefs.map((c: Obj) => c.coef), r.lignes.map((l: Obj) => l.revient)]).toEqual([true, null, null, 860, [null, null], [null, null, null, null]]);
    expect(r.enLigne.map((x: Obj) => [x.rang, x.montant, x.base])).toEqual([[2, 90, 270], ['fr-12/2', 20, null]]);
    expect(r.factures.map((f: Obj) => f.sansCours)).toEqual([false, true]);
  });

  it('un cours tapé vaut pour celles de la même monnaie qui avaient le même, ou aucun', () => {
    const autre = (id: string, plus: Obj) => fr({ id, number: id, currency: 'USD', exchangeRate: 3, ...plus });
    const d = dossier([yt(), autre('b', {}), autre('c', { exchangeRate: 3.2 }), autre('d', { exchangeRate: '' }), autre('e', { currency: 'EUR' }), autre('f', { date: '2026-11-20' })]); d.closedUntil = '2026-11-30';
    const e = ouvrir(d), p = d.purchases[0], taper = (id: string, ...frappe: number[]) => { const memes = A.memeCours(d, p, e, id); frappe.forEach((v) => { A.poserCours(p, e, memes, v); }); };
    taper('yt-88', 3.15);
    expect([e.cours, e.coursDe]).toEqual([3.15, { f: 3, b: 3.15, c: 3.2, d: 3.15, e: 3 }]);
    taper('c', 3.1);
    expect([e.cours, e.coursDe.b, e.coursDe.c]).toEqual([3.15, 3.15, 3.1]);
    // Frappé chiffre à chiffre, « 3,1 » ressemble un instant au cours de la troisième : elle garde le sien.
    taper('b', 3, 3.1, 3.16);
    expect([e.cours, e.coursDe.b, e.coursDe.d, e.coursDe.c]).toEqual([3.16, 3.16, 3.16, 3.1]);
  });

  it('ce que l\'écran écrit : les frais neufs vont à la première, ceux d\'une autre lui restent, un mois clôturé ne bouge pas', () => {
    const d = dossier([yt(), fr({ date: '2026-11-20' }), transport(590, { approchePour: 'fr-12' })]); d.closedUntil = '2026-11-30';
    const e = ouvrir(d); Object.assign(ligne(e, 'assurance'), { ht: 59, qui: 'mar' }); ligne(e, 'transport').selon = 'poids'; e.date = '2026-12-22'; e.dateAvant = '2026-12-20';
    A.calculer(d, d.purchases[0], e, neuve).lignes.forEach((l: Obj) => A.mesurer(e, l, 'poids', 10));
    const plan = A.pieces(d, d.purchases[0], e, neuve);
    expect(plan.ecrire.map((x: Obj) => [x.piece.id, x.piece.approchePour, x.piece.date, x.change])).toEqual([['t-1', 'fr-12', '2026-12-22', true], ['n-mar', 'yt-88', '2026-12-22', true]]);
    expect([plan.retirer, plan.partage.relues.map((x: Obj) => x.id)]).toEqual([[], ['yt-88']]);
  });

  it('une facture entre avec ses frais et sort avec eux : rien ne s\'efface, rien ne se recopie, ce qu\'on tapait reste', () => {
    const d = dossier([yt(), fr({ arrivageDe: '' }), transport(590, { approchePour: 'fr-12' })]), e = ouvrir(d), p = d.purchases[0], m = d.purchases[1];
    ligne(e, 'assurance').ht = 59;
    expect(A.accorder(d, p, e)).toBe(false);
    C.rangerDansLArrivage(d, m, p);
    expect([A.accorder(d, p, e), A.accorder(d, p, e)]).toEqual([true, false]);
    expect([lesFrais(e), e.lignes.length, e.lignes.map((l: Obj) => l.k)]).toEqual([[['transport', 590, 't-1'], ['assurance', 59, '']], 7, ['droits', 'transport', 'transitaire', 'assurance', 'analyses', 'magasinage', 'livraison']]);
    expect([A.pieces(d, p, e, neuve).retirer, voir(d, e).frais]).toEqual([[], 649]);
    C.sortirDeLArrivage(d, m);
    expect(A.accorder(d, p, e)).toBe(true);
    expect([lesFrais(e), e.lignes.length, voir(d, e).frais]).toEqual([[['assurance', 59, '']], 7, 59]);
  });

  it('un frais saisi entre-temps sur un autre appareil se montre, au lieu de s\'effacer à l\'enregistrement', () => {
    const d = dossier([yt(), fr(), transport(590)]), e = ouvrir(d), p = d.purchases[0];
    ligne(e, 'transport').ht = 600; e.tvaDouane = 100;
    d.purchases.push(piece('t-2', [frais('Prestations', 80), frais('Débours', 20)], { approchePour: 'fr-12', supplierId: 'tra' }), piece('dou', [frais('Droits de douane', 50, { frais: 'droits', douane: 'droits' })], { approchePour: 'yt-88', supplierId: 'dou', avanceImpot: 5 }));
    expect(A.accorder(d, p, e)).toBe(true);
    // La déclaration qu'on tapait n'est pas remplacée par l'autre : elle se lit à part, sur sa page.
    expect([lesFrais(e), e.ailleurs.map((x: Obj) => [x.piece, x.montant]), e.tvaDouane, e.douane]).toEqual([[['transport', 600, 't-1']], [['t-2', 100], ['dou', 50]], 100, '']);
    // Supprimé là-bas, il sort d'ici ; la pièce de la douane partie, ses montants aussi.
    const f = ouvrir(d); expect([f.douane, f.avance]).toEqual(['dou', 5]);
    d.purchases = d.purchases.filter((x: Obj) => !['dou', 't-2'].includes(x.id));
    expect([A.accorder(d, p, f), f.douane, f.avance, f.ailleurs, ligne(f, 'droits').piece]).toEqual([true, '', 0, [], '']);
  });

  it('celles qu\'on propose : des marchandises, seules, au mois ouvert ; la plus proche d\'abord', () => {
    const seule = (id: string, plus: Obj = {}, lignes: Obj[] = EUROS) => fr({ id, number: id, arrivageDe: '', ...plus }, lignes);
    const d = dossier([yt(), fr(), seule('loin', { date: '2026-12-29' }), seule('pres', { date: '2026-12-08' }), seule('avoir', { kind: 'avoir' }), seule('loyer', {}, [frais('Loyer', 900)]), seule('clos', { date: '2026-11-20' }),
      seule('a'), seule('b', { arrivageDe: 'a' }), aPart([frais('Transport', 5)]), seule('compose', {}, [article('neuf', 'Vase', 5, 10, { destination: 'charge' })])]); d.closedUntil = '2026-11-30';
    d.catalog.push({ id: 'neuf', label: 'Vase', tracked: false, vatRate: 19 });
    expect(A.aRanger(d, d.purchases[0]).map((x: Obj) => x.id)).toEqual(['compose', 'pres', 'loin']);
  });
});
