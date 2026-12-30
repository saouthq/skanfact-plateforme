// Selon quoi chaque frais d'un arrivage se partage (1.390.502, manques n° 1 et 2 des vidéos ; docs/achats.md) : la valeur des articles, leur quantité, leur poids,
// leur volume, ou le taux de douane de chacun. Ce que ce fichier tient :
//   - sans choix, rien ne change : chaque frais se partage selon la valeur, au millime d'avant ;
//   - la clé est sur la ligne du FRAIS : une même facture de transitaire en porte plusieurs, et le total partagé reste le sien ;
//   - un poids qui manque ne se devine pas : ce frais-là attend, partagé selon la valeur ;
//   - deux chemins, un chiffre : facturé à part ou écrit sur la facture, saisi ou reçu par une réception, dans une affaire ou non.
// Chiffres et noms inventés.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, A = ecranDeLaPlateforme('arrivage.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', activity: 'commerce' };
const DEC = { from: '2026-12-01', to: '2026-12-31' };
// Une lanterne chère et légère, un pot lourd et bon marché, un tapis encombrant : 1 000, 500 et 500 DT de marchandise ; l'unité pèse 0,4, 2 et 16 kilos.
const LAN = { poids: 0.4, volume: 0.005, tauxDouane: 10 }, POT = { poids: 2, volume: 0.0075, tauxDouane: 30 }, TAP = { poids: 16, volume: 0.3, tauxDouane: 0 };
const article = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}) => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const frais = (label: string, prix: number, plus: Obj = {}) => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const piece = (id: string, lines: Obj[], plus: Obj = {}) => ({ id, kind: 'facture', number: id.toUpperCase(), date: '2026-12-10', supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [], lines, ...plus });
const marchandise = (mesures = true): Obj[] => [article('lan', 'Lanterne', 100, 10, mesures ? LAN : {}), article('pot', 'Pot en terre', 200, 2.5, mesures ? POT : {}), article('tap', 'Tapis', 10, 50, mesures ? TAP : {})];
const dossier = (purchases: Obj[], plus: Obj = {}): Obj => ({ company: co, clients: [], receptions: [], stockAdjustments: [], movements: [], accounts: [], employees: [], payslips: [], projects: [{ id: 'a1', name: 'Riad' }], suppliers: [{ id: 'yiwu', name: 'Yiwu Trade' }],
  catalog: [{ id: 'lan', label: 'Lanterne', tracked: true, vatRate: 19 }, { id: 'pot', label: 'Pot en terre', tracked: true, vatRate: 19 }, { id: 'tap', label: 'Tapis', tracked: true, vatRate: 19 }], documents: [], purchases: structuredClone(purchases), ...plus });
const aPart = (lignes: Obj[], plus: Obj = {}) => piece('f1', lignes, { approchePour: 'p1', date: '2026-12-12', ...plus });
const parts = (d: Obj) => C.coutsDeRevient(d, d.purchases[0]).map((x: Obj) => x.part);
const cmp = (d: Obj) => ['lan', 'pot', 'tap'].map((id) => C.stockOf(d, id).cmp);

describe('chaque frais se partage selon ce qu\'on a choisi (1.390.502)', () => {
  it('sans choix, selon la valeur ; choisi, selon la quantité, le poids, le volume ou le taux de douane', () => {
    const avec = (repartir?: string) => dossier([piece('p1', marchandise()), aPart([frais('Transport', 620, repartir ? { repartir } : {})])]);
    // 1 000, 500 et 500 DT ; 100, 200 et 10 pièces ; 40, 400 et 160 kg ; 0,5, 1,5 et 3 m³ ; 10 % de 1 000, 30 % de 500 et 0 % de 500.
    expect(parts(avec())).toEqual([310, 155, 155]);
    expect(parts(avec('valeur'))).toEqual([310, 155, 155]);
    expect(parts(avec('quantite'))).toEqual([200, 400, 20]);
    expect(parts(avec('poids'))).toEqual([41.333, 413.333, 165.334]);
    expect(parts(avec('volume'))).toEqual([62, 186, 372]);
    expect(parts(avec('taux'))).toEqual([248, 372, 0]);
    // Une clé qu'on ne connaît pas ne partage pas autrement.
    expect(parts(avec('couleur'))).toEqual([310, 155, 155]);
    // Le stock compte ce que la page annonce : 10,000 la lanterne et 0,620 de volume.
    expect(cmp(avec('volume'))).toEqual([10.62, 3.43, 87.2]);
    expect(C.stockTotals(avec('volume')).value).toBe(2620);
  });

  it('une facture de transitaire porte plusieurs clés : chacune partage sa ligne, et le total reste celui de la facture', () => {
    const f = aPart([frais('Transport', 620, { repartir: 'volume' }), frais('Droits', 250, { repartir: 'taux' }), frais('Transit', 100.001), frais('Manutention', 62, { repartir: 'poids' })]);
    const d = dossier([piece('p1', marchandise()), f]);
    // 62 + 100 + 50,001 + 4,133 ; 186 + 150 + 25 + 41,333 ; 372 + 0 + 25 + 16,534.
    expect(parts(d)).toEqual([216.134, 402.333, 413.534]);
    expect(C.round3(parts(d).reduce((s: number, x: number) => s + x, 0))).toBe(1032.001);
    expect(C.fraisDApproche(d, 'p1').total).toBe(1032.001);
    // Le timbre de pied d'une facture à une seule clé la suit ; d'une facture à plusieurs clés, il se partage selon la valeur.
    expect(parts(dossier([piece('p1', marchandise()), aPart([frais('Transport', 619, { repartir: 'volume' })], { fees: 1 })]))).toEqual([62, 186, 372]);
    expect(parts(dossier([piece('p1', marchandise()), aPart([frais('Transport', 620, { repartir: 'volume' }), frais('Droits', 250, { repartir: 'taux' })], { fees: 1 })]))).toEqual([162.5, 336.25, 372.25]);
    // Deux clés, aucune à la valeur, des arrondis partout : le total de la facture en euros ne perd rien.
    const eur = dossier([piece('p1', marchandise()), aPart([frais('Transport', 333.33, { repartir: 'poids', vatRate: 7, deductible: false }), frais('Droits', 77.77, { repartir: 'volume' })], { currency: 'EUR', exchangeRate: 3.337 })]);
    expect(C.round3(parts(eur).reduce((s: number, x: number) => s + x, 0))).toBe(C.fraisDApproche(eur, 'p1').total);
  });

  it('il manque le poids d\'un article : ce frais-là attend, partagé selon la valeur ; un poids à zéro est un poids', () => {
    const l = marchandise(); delete l[1]?.poids;
    const f = () => aPart([frais('Transport', 620, { repartir: 'poids' }), frais('Manutention', 62, { repartir: 'volume' })]);
    const d = dossier([piece('p1', l), f()]);
    expect(C.sansMesure(d, d.purchases[0], 'poids')).toEqual([1]);
    expect([C.sansMesure(d, d.purchases[0], 'volume'), C.sansMesure(d, d.purchases[0], 'valeur')]).toEqual([[], []]);
    expect(parts(d)).toEqual([316.2, 173.6, 192.2]);
    // Zéro kilo : l'article ne porte rien, les deux autres se partagent tout, et le millime qui reste ne va pas à lui.
    const z = marchandise(); if (z[2]) z[2].poids = 0; if (z[0]) z[0].poids = 0.1; if (z[1]) z[1].poids = 0.1;
    expect(parts(dossier([piece('p1', z), aPart([frais('Transport', 100, { repartir: 'poids' })])]))).toEqual([33.333, 66.667, 0]);
    const e = marchandise().map((l, i) => ({ ...l, poids: [0.2, 0.1, 0][i] }));   // vingt kilos chacun : le millime impair va au second, jamais au tapis
    expect(parts(dossier([piece('p1', e), aPart([frais('Transport', 100.001, { repartir: 'poids' })])]))).toEqual([50.001, 50, 0]);
    // Une quantité corrigée après coup : le poids de la ligne suit, il est gardé pour une unité.
    const c = marchandise(); if (c[1]) c[1].qty = 100;
    expect(parts(dossier([piece('p1', c), aPart([frais('Transport', 400, { repartir: 'poids' })])]))).toEqual([40, 200, 160]);
    // Rien que des zéros ne partage rien : la valeur reprend la main.
    expect(parts(dossier([piece('p1', marchandise().map((x) => ({ ...x, poids: 0 }))), aPart([frais('Transport', 620, { repartir: 'poids' })])]))).toEqual([310, 155, 155]);
  });

  it('écrit sur la facture de l\'usine ou facturé à part : la même clé, le même stock, le même résultat, la même affaire', () => {
    for (const repartir of ['valeur', 'quantite', 'poids', 'volume', 'taux']) for (const suivi of [true, false]) {
      const plus = { catalog: [{ id: 'lan', label: 'Lanterne', tracked: true, vatRate: 19 }, { id: 'pot', label: 'Pot en terre', tracked: suivi, vatRate: 19 }, { id: 'tap', label: 'Tapis', tracked: true, vatRate: 19 }] };
      const enLigne = dossier([piece('p1', [...marchandise(), frais('Freight', 620, { approche: true, repartir }), frais('Insurance', 31, { approche: true })], { projectId: 'a1' })], plus);
      const separe = dossier([piece('p1', marchandise(), { projectId: 'a1' }), piece('f1', [frais('Freight', 620, { repartir }), frais('Insurance', 31)], { approchePour: 'p1', projectId: 'a1' })], plus);
      const dit = (d: Obj) => { const r = C.simpleResult(d, co, DEC), affaire = d.purchases.map((p: Obj) => C.coutAchatPourAffaire(p, co, d, 'a1')), somme = (k: string) => C.round3(affaire.reduce((s: number, x: Obj) => s + x[k], 0));
        return [cmp(d), C.stockTotals(d).value, r.charges, r.fraisAuStock, r.resultat, somme('cout'), somme('enStock')]; };
      expect(dit(enLigne), `${repartir}, ${suivi ? 'tout suivi' : 'le pot non suivi'}`).toEqual(dit(separe));
      // Ce que le stock a pris des frais, et ce qui en reste en charge : la part de l'article non suivi, selon SA clé (au stock, le coût s'arrondit au millime l'unité).
      const parLeStock = C.simpleResult(separe, co, DEC).fraisAuStock, [, pot] = parts(separe);
      expect(Math.abs(parLeStock - (suivi ? 651 : 651 - pot)), `${repartir}, au stock`).toBeLessThan(0.2);
      expect(C.coutAchatPourAffaire(separe.purchases[1], co, separe, 'a1').cout, `${repartir}, à l'affaire`).toBeCloseTo(suivi ? 0 : pot, 2);
    }
  });

  it('reçue par une réception, la marchandise prend la même part', () => {
    const recue: Obj[] = marchandise().map((l, i) => ({ ...l, recue: true, origine: { commande: 'c1', ligne: i } })), f = aPart([frais('Transport', 620, { repartir: 'volume' })]);
    const d = dossier([piece('p1', recue, { receptions: [{ id: 'r1' }] }), f], { receptions: [{ id: 'r1', orderId: 'c1', number: 'BR-1', status: 'validée', date: '2026-12-11', supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, lines: recue.map((l, i) => ({ itemId: l.itemId, label: l.label, qty: l.qty, unitPrice: l.unitPrice, ligneCommande: i })) }] });
    expect(cmp(d)).toEqual([10.62, 3.43, 87.2]);
    expect(parts(d)).toEqual([62, 186, 372]);
  });

  it('un avoir du transporteur rend selon sa clé ; un frais daté plus tard ne compte pas avant sa date', () => {
    const d = dossier([piece('p1', marchandise()), aPart([frais('Transport', 620, { repartir: 'volume' })]), piece('v1', [frais('Transport', 62, { repartir: 'volume' })], { kind: 'avoir', achatLie: 'f1', approchePour: 'p1', date: '2026-12-20' })]);
    expect(parts(d)).toEqual([55.8, 167.4, 334.8]);
    expect(C.stockMovements(d, 'tap', '2026-12-15').map((m: Obj) => m.unitCost)).toEqual([87.2]);
    expect(C.stockMovements(d, 'tap', '2026-12-11').map((m: Obj) => m.unitCost)).toEqual([50]);
  });
});

describe('la page de l\'arrivage, sans écran (1.390.502)', () => {
  const AUJ = '2026-12-30';
  const neuve = (qui: string, date: string) => piece(`n-${qui}`, [], { supplierId: qui, date, dueDate: date, number: '' });
  // Un arrivage déjà chiffré : la douane (droits), un transport déjà payé, un transitaire saisi sur sa propre page, et le fret écrit sur la facture de l'usine.
  const nee = (id: string, qui: string, lignes: Obj[], plus: Obj = {}) => aPart(lignes, { id, number: id.toUpperCase(), supplierId: qui, ...plus });
  const plein = (plus: Obj[] = []) => dossier([piece('p1', [...marchandise(false), frais('Freight', 62, { approche: true })]),
    nee('dou', 'dou', [frais('Droits de douane', 400, { frais: 'droits', douane: 'droits' })]), nee('tra', 'tra', [frais('Transport', 620, { frais: 'transport' })], { payments: [{ id: 'r1', amount: 620, date: '2026-12-13' }] }),
    nee('tst', 'tst', [frais('Prestations', 100), frais('Débours', 24)]), ...plus], { suppliers: [{ id: 'yiwu', name: 'Yiwu Trade' }, { id: 'dou', name: 'Recette des douanes', douane: true }, { id: 'tra', name: 'Maritime du Lac' }, { id: 'tst', name: 'Transit El Medina' }] });
  const ecrire = (d: Obj, e: Obj) => {   // Ce que « Enregistrer » fait des pièces, sans écran.
    const plan = A.pieces(d, d.purchases[0], e, neuve), sorties = new Set(plan.retirer.map((f: Obj) => f.id)), par = new Map([...plan.partage.pieces, ...plan.ecrire.map((x: Obj) => x.piece)].map((f: Obj) => [f.id, f]));
    const connues = new Set(d.purchases.map((f: Obj) => f.id));
    d.purchases = d.purchases.filter((f: Obj) => !sorties.has(f.id)).map((f: Obj) => par.get(f.id) || f).concat(plan.ecrire.map((x: Obj) => x.piece).filter((f: Obj) => !connues.has(f.id)));
    d.purchases = d.purchases.map((f: Obj) => { const x = plan.partage.relues.find((y: Obj) => y.id === f.id); return x ? { ...f, lines: x.lines } : f; });
    return plan;
  };
  const ligne = (e: Obj, k: string) => e.lignes.find((l: Obj) => l.k === k);
  const peser = (d: Obj, e: Obj, k: string, xs: (number | null)[]) => { const r = A.calculer(d, d.purchases[0], e, neuve); xs.forEach((v, i) => A.mesurer(e, r.lignes[i], k, v)); };
  const sansCle = (f: Obj) => ({ ...f, lines: f.lines.map(({ repartir, ...l }: Obj) => (void repartir, l)) });

  it('sans rien choisir : aucune colonne, rien à écrire, et les chiffres d\'avant', () => {
    const d = plein(), e = A.lire(d, d.purchases[0], AUJ), r = A.calculer(d, d.purchases[0], e, neuve);
    expect([r.mesures, r.partage, r.plan.partage, r.plan.ecrire.filter((x: Obj) => x.change), r.plan.retirer]).toEqual([[], ['valeur'], { pieces: [], relues: [] }, [], []]);
    expect(r.lignes.map((l: Obj) => l.revient)).toEqual(cmp(d));
    expect(e.ailleurs.map((x: Obj) => [x.piece, x.selon])).toEqual([['tst', 'valeur']]);
  });

  it('un transport déjà payé, un transitaire saisi sur sa page, le fret de la facture : la clé change, aucun montant ne bouge', () => {
    const d = plein(), avant = structuredClone(d.purchases) as Obj[], e = A.lire(d, d.purchases[0], AUJ);
    ligne(e, 'transport').selon = 'volume'; e.ailleurs[0].selon = 'poids'; e.surFacture[3] = 'quantite'; ligne(e, 'droits').selon = 'taux';
    let r = A.calculer(d, d.purchases[0], e, neuve);
    // Il manque tout à tout le monde : la page le dit, clé par clé, et partage selon la valeur en attendant (sauf la quantité, que la facture donne).
    expect(r.mesures.map((m: Obj) => [m.k, m.total, m.manque])).toEqual([['poids', 0, ['Lanterne', 'Pot en terre', 'Tapis']], ['volume', 0, ['Lanterne', 'Pot en terre', 'Tapis']], ['taux', 0, ['Lanterne', 'Pot en terre', 'Tapis']]]);
    expect(r.partage).toEqual(['valeur', 'quantite']);
    peser(d, e, 'poids', [40, 400, 160]); peser(d, e, 'volume', [0.5, 1.5, 3]); peser(d, e, 'taux', [10, 30, 0]);
    r = A.calculer(d, d.purchases[0], e, neuve);
    expect(r.mesures.map((m: Obj) => [m.k, m.total, m.dites, m.manque.length])).toEqual([['poids', 600, [40, 400, 160], 0], ['volume', 5, [0.5, 1.5, 3], 0], ['taux', 40, [10, 30, 0], 0]]);
    expect(r.partage).toEqual(['quantite', 'poids', 'volume', 'taux']);
    const plan = ecrire(d, e);
    expect(plan.partage.pieces.map((f: Obj) => f.id).sort()).toEqual(['tra', 'tst']);
    // Ce que l'écran annonce est ce que le stock compte ; les pièces gardent leurs montants, leur règlement, et leur nombre.
    expect(r.lignes.map((l: Obj) => l.revient)).toEqual(cmp(d));
    expect(d.purchases.slice(1).map(sansCle)).toEqual(avant.slice(1));
    expect(d.purchases.slice(1).map((f: Obj) => f.lines.map((l: Obj) => l.repartir))).toEqual([['taux'], ['volume'], ['poids', 'poids']]);
    expect(d.purchases[0].lines.map((l: Obj) => [l.poids, l.volume, l.tauxDouane, l.repartir])).toEqual([[0.4, 0.005, 10, undefined], [2, 0.0075, 30, undefined], [16, 0.3, 0, undefined], [undefined, undefined, undefined, 'quantite']]);
    // Rouverte, la page dit la même chose, et n'a plus rien à écrire.
    const e2 = A.lire(d, d.purchases[0], AUJ), r2 = A.calculer(d, d.purchases[0], e2, neuve);
    expect([r2.lignes.map((l: Obj) => l.revient), r2.mesures.map((m: Obj) => m.dites), r2.plan.partage, r2.plan.ecrire.filter((x: Obj) => x.change)]).toEqual([cmp(d), [[40, 400, 160], [0.5, 1.5, 3], [10, 30, 0]], { pieces: [], relues: [] }, []]);
    // De retour à la valeur, la clé s'efface des lignes ; ce qu'on sait des articles reste.
    ligne(e2, 'transport').selon = 'valeur'; e2.ailleurs[0].selon = 'valeur'; e2.surFacture[3] = 'valeur'; ligne(e2, 'droits').selon = 'valeur';
    ecrire(d, e2);
    expect(d.purchases.flatMap((f: Obj) => f.lines.filter((l: Obj) => 'repartir' in l))).toEqual([]);
    expect([d.purchases[0].lines[1].poids, cmp(d)]).toEqual([2, cmp(plein())]);
  });

  it('un mois clôturé ne bouge pas : ni la clé d\'un frais, ni le poids d\'un article', () => {
    const d = plein(); d.closedUntil = '2026-12-12';
    const e = A.lire(d, d.purchases[0], AUJ);
    expect([ligne(e, 'transport').fige, e.ailleurs[0].clos]).toEqual(['réglée', true]);
    ligne(e, 'transport').selon = 'volume'; e.ailleurs[0].selon = 'volume'; e.surFacture[3] = 'volume'; peser(d, e, 'volume', [0.5, 1.5, 3]);
    expect(A.pieces(d, d.purchases[0], e, neuve).partage).toEqual({ pieces: [], relues: [] });
  });

  it('le prochain arrivage retrouve la clé de chaque frais, et ce que pesait chaque article ; il manque seulement le nouveau', () => {
    const d = plein(), e = A.lire(d, d.purchases[0], AUJ);
    ligne(e, 'transport').selon = 'volume'; ligne(e, 'droits').selon = 'taux'; peser(d, e, 'volume', [0.5, 1.5, 3]); peser(d, e, 'taux', [10, 30, 0]); ecrire(d, e);
    d.catalog.push({ id: 'mir', label: 'Miroir', tracked: true, vatRate: 19 });
    d.purchases.unshift(piece('p2', [article('pot', 'Pot en terre', 50, 2.5), article('mir', 'Miroir', 10, 20)], { date: '2026-12-28' }));
    const e2 = A.lire(d, d.purchases[0], AUJ), r = A.calculer(d, d.purchases[0], e2, neuve);
    expect([ligne(e2, 'transport').selon, ligne(e2, 'droits').selon, ligne(e2, 'assurance').selon]).toEqual(['volume', 'taux', 'valeur']);
    // 0,0075 m³ le pot : 0,375 pour cinquante ; 30 % comme la dernière fois. Rien n'est encore écrit pour autant.
    expect(r.mesures.map((m: Obj) => [m.k, m.dites, m.manque])).toEqual([['volume', [0.375, null], ['Miroir']], ['taux', [30, null], ['Miroir']]]);
    expect(d.purchases[0].lines[0].volume).toBe(undefined);
  });

  it('le même article sur deux lignes se pèse une fois ; une case vidée ne dit plus rien', () => {
    const d = dossier([piece('p1', [article('lan', 'Lanterne', 100, 10), article('pot', 'Pot en terre', 200, 2.5), article('lan', 'Lanterne', 20, 9)]), aPart([frais('Transport', 100, { frais: 'transport', repartir: 'poids' })])]);
    const e = A.lire(d, d.purchases[0], AUJ);
    peser(d, e, 'poids', [48, 52]);
    const r = A.calculer(d, d.purchases[0], e, neuve);
    expect([r.lignes.map((l: Obj) => [l.label, l.qty]), r.mesures[0].dites, r.mesures[0].total]).toEqual([[['Lanterne', 120], ['Pot en terre', 200]], [48, 52], 100]);
    ecrire(d, e);
    expect([d.purchases[0].lines.map((l: Obj) => l.poids), C.coutsDeRevient(d, d.purchases[0]).map((x: Obj) => x.part)]).toEqual([[0.4, 0.26, 0.4], [40, 52, 8]]);
    const e2 = A.lire(d, d.purchases[0], AUJ); peser(d, e2, 'poids', [null]);
    expect(A.calculer(d, d.purchases[0], e2, neuve).mesures[0].manque).toEqual(['Lanterne']);
    ecrire(d, e2);
    expect(d.purchases[0].lines.map((l: Obj) => 'poids' in l)).toEqual([false, true, false]);
  });
});
