// Le transport écrit sur la facture de l'usine elle-même (1.390.499, manque n° 5 des vidéos ; docs/achats.md) : une ligne de charge comptée, si on le veut, dans le coût des articles de
// la même facture. Ce que ce fichier tient :
//   - la facture ne bouge pas : ni son total, ni ce qu'on doit, ni son écriture ; seul le coût des articles porte le transport, au prorata de leur valeur ;
//   - deux chemins, un chiffre : écrit sur la facture, ou facturé à part et rattaché, le même transport donne le même stock, le même résultat et la même affaire ;
//   - rien ne compte deux fois, rien ne compte avant sa date, et un avoir le rend.
// Chiffres et noms inventés.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, A = ecranDeLaPlateforme('arrivage.js') as Obj, L = ecranDeLaPlateforme('lignes-achat.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', activity: 'commerce' };
const DEC = { from: '2026-12-01', to: '2026-12-31' };
const article = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}) => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const frais = (label: string, prix: number, plus: Obj = {}) => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const piece = (id: string, lines: Obj[], plus: Obj = {}) => ({ id, kind: 'facture', number: id.toUpperCase(), date: '2026-12-10', supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.15, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [], createdAt: 1, lines, ...plus });
const MARCHANDISE = [article('lan', 'Lanterne', 100, 10.4), article('pla', 'Plateau cuivre', 50, 8.32)];
// 1 040 $ et 416 $ : cinq septièmes et deux septièmes. 200 $ de fret font 630,000 DT, soit 450,000 et 180,000 ; 36 $ d'assurance, 113,400 DT.
const dossier = (purchases: Obj[], plus: Obj = {}): Obj => ({ company: co, clients: [{ id: 'c1', name: 'Hôtel du Lac' }], receptions: [], stockAdjustments: [], movements: [], accounts: [], employees: [], payslips: [], projects: [{ id: 'a1', name: 'Riad' }],
  suppliers: [{ id: 'yiwu', name: 'Yiwu Trade', country: 'Chine', currency: 'USD' }], catalog: [{ id: 'lan', label: 'Lanterne', tracked: true, vatRate: 19 }, { id: 'pla', label: 'Plateau cuivre', tracked: true, vatRate: 19 }, { id: 'mir', label: 'Miroir', vatRate: 19 }],
  documents: [{ id: 'v1', type: 'facture', number: 'F-1', status: 'envoyée', date: '2026-12-20', issuedTs: 5, clientId: 'c1', currency: 'DT', exchangeRate: 1, discountRate: 0, applyStamp: false, withholdingRate: 0, regimeTva: 'reel', payments: [], lines: [{ itemId: 'lan', label: 'Lanterne', qty: 30, unitPrice: 60, vatRate: 19 }] }],
  purchases: structuredClone(purchases), ...plus });
const surLaFacture = (approche: boolean) => piece('p1', [...MARCHANDISE, frais('Ocean freight', 200, approche ? { approche: true } : {}), frais('Insurance', 36)]);
const cmp = (d: Obj) => ['lan', 'pla'].map((id) => C.stockOf(d, id).cmp);

describe('le transport écrit sur la facture de l\'usine, dans le coût des articles (1.390.499)', () => {
  it('compté, il se répartit au prorata de leur valeur ; la facture, ce qu\'on doit et ses écritures ne bougent pas', () => {
    const sans = dossier([surLaFacture(false)]), avec = dossier([surLaFacture(true)]);
    expect([cmp(sans), cmp(avec)]).toEqual([[32.76, 26.208], [37.26, 29.808]]);
    expect(C.fraisDApproche(avec, 'p1')).toEqual({ total: 630, pieces: [{ id: 'p1', number: 'P1', supplierId: 'yiwu', date: '2026-12-10', enLigne: true, montant: 630 }] });
    expect(C.coutsDeRevient(avec, avec.purchases[0]).map((x: Obj) => [x.label, x.avant, x.part, x.apres])).toEqual([['Lanterne', 32.76, 450, 37.26], ['Plateau cuivre', 26.208, 180, 29.808]]);
    const facture = (d: Obj) => [C.purchaseTotals(d.purchases[0], co).netToPay, C.payablesList(d, co, '2026-12-30').map((x: Obj) => x.remaining), C.journalEntries(d, co, {}, { sections: ['achats'] }).map((e: Obj) => [e.account, e.debit, e.credit])];
    expect(facture(avec)).toEqual(facture(sans));
    // L'assurance, qu'on n'a pas comptée, reste une charge du mois ; le fret n'en est plus une.
    expect([C.simpleResult(sans, co, DEC).fraisAuStock, C.simpleResult(avec, co, DEC).fraisAuStock]).toEqual([0, 630]);
  });

  it('écrit sur la facture ou facturé à part et rattaché : le même stock, le même résultat, la même affaire', () => {
    const lignes = (miroir: boolean) => [...MARCHANDISE, ...(miroir ? [article('mir', 'Miroir', 10, 14.56)] : [])];
    for (const miroir of [false, true]) {   // (avec un article non suivi : sa part du fret reste une charge)
      const ecrit = dossier([piece('p1', [...lignes(miroir), frais('Ocean freight', 200, { approche: true })], { projectId: 'a1' })]);
      const aPart = dossier([piece('p1', lignes(miroir), { projectId: 'a1' }), piece('f1', [frais('Ocean freight', 200)], { approchePour: 'p1', projectId: 'a1' })]);
      const dit = (d: Obj) => { const r = C.simpleResult(d, co, DEC), affaire = d.purchases.map((p: Obj) => C.coutAchatPourAffaire(p, co, d, 'a1')), somme = (k: string) => C.round3(affaire.reduce((s: number, x: Obj) => s + x[k], 0));
        return [cmp(d), C.stockTotals(d).value, r.charges, r.fraisAuStock, r.cogs, r.horsSuivi, r.resultat, C.breakEven(d, co, DEC, '2026-12-30').variable, somme('cout'), somme('enStock')]; };
      expect(dit(ecrit)).toEqual(dit(aPart));
      expect(C.coutsDeRevient(ecrit, ecrit.purchases[0])).toEqual(C.coutsDeRevient(aPart, aPart.purchases[0]));
    }
    const ecrit = dossier([piece('p1', [...lignes(true), frais('Ocean freight', 200, { approche: true })])]);
    // 145,60 $ de miroirs sur 1 601,60 : 57,273 DT de fret restent en charge.
    expect(C.simpleResult(ecrit, co, DEC).fraisAuStock).toBeCloseTo(630 - 57.273, 1);
  });

  it('jamais deux fois, jamais avant sa date ; un avoir le rend, à la date de l\'avoir', () => {
    // Une facture de transit rattachée part déjà tout entière dans le coût : sa ligne marquée n'ajoute rien.
    const d = dossier([surLaFacture(true), piece('t1', [frais('Transport', 600, { approche: true })], { approchePour: 'p1', currency: 'DT', exchangeRate: 1, date: '2026-12-15' })]);
    expect(C.fraisDApproche(d, 'p1').total).toBe(1230);
    expect([C.fraisDApproche(d, 'p1', '2026-12-09').total, C.fraisDApproche(d, 'p1', '2026-12-12').total]).toEqual([0, 630]);
    expect(C.stockMovements(d, 'lan', '2026-12-12').find((m: Obj) => m.source === 'achat').unitCost).toBe(37.26);
    const rendu = dossier([surLaFacture(true), piece('av', [frais('Ocean freight', 100, { approche: true })], { kind: 'avoir', achatLie: 'p1', date: '2026-12-22' })]);
    expect([C.fraisDApproche(rendu, 'p1', '2026-12-21').total, C.fraisDApproche(rendu, 'p1').total, cmp(rendu)]).toEqual([630, 315, [35.01, 28.008]]);
    expect(C.stockMovements(rendu, 'lan', '2026-12-21').find((m: Obj) => m.source === 'achat').unitCost).toBe(37.26);
    // Un avoir que rien ne rattache ne retire rien à personne.
    expect(C.fraisDApproche(dossier([surLaFacture(true), piece('av', [frais('Ocean freight', 100, { approche: true })], { kind: 'avoir', achatLie: '' })]), 'p1').total).toBe(630);
  });

  it('ce qu\'on propose de compter : un frais reconnu, sur une facture dont un article suivi entre en stock', () => {
    const p = piece('p1', [...MARCHANDISE, frais('Ocean freight', 200), frais('Insurance', 36), frais('Échantillon offert', 5), frais('Packing', 0), frais('Freight', 40, { approche: true }), frais('TR-9 Transport pliant', 12, { ref: 'TR-9' })]);
    const d = dossier([p]);
    expect(C.fraisACompter(d, p)).toEqual([2, 3]);
    expect(C.fraisACompter(d, { ...p, kind: 'avoir' })).toEqual([]);
    expect(C.fraisACompter(d, { ...p, approchePour: 'p9' })).toEqual([]);
    expect(C.fraisACompter(d, { ...p, lines: [article('mir', 'Miroir', 10, 5), frais('Ocean freight', 200)] })).toEqual([]);
    // Un frais compté n'attend plus d'être « suivi en stock », même s'il est au catalogue.
    d.catalog.push({ id: 'port', label: 'Port usine', vatRate: 0 });
    const q = { ...p, lines: [...MARCHANDISE, frais('Port usine', 20, { itemId: 'port', approche: true })] };
    expect(C.articlesHorsStock(d, q).liens).toEqual([]);
  });

  it('où va une ligne : « Dans le coût » s\'offre quand la facture porte du stock ; la reposer en charge l\'enlève', () => {
    const mots = (p: Obj) => C.destinationsDe(p).map((x: string[]) => x[1]);
    const p = piece('p1', [...MARCHANDISE, frais('Ocean freight', 200)]), l = p.lines[2] as Obj;
    expect(mots(p)).toEqual(['Charge', 'Stock', 'Immobilisation', 'Dans le coût']);
    expect(mots({ ...p, lines: [frais('Loyer', 200)] })).toEqual(['Charge', 'Stock', 'Immobilisation']);
    expect([mots({ ...p, approchePour: 'p9' }).length, mots({ ...p, kind: 'acompte' }).length]).toEqual([3, 3]);
    C.poserDestination(l, 'approche');
    expect([l.destination, l.approche, C.destinationDe(l, p), C.destinationDe(l, { ...p, approchePour: 'p9' })]).toEqual(['charge', true, 'approche', 'charge']);
    C.poserDestination(l, 'stock');
    expect([l.destination, 'approche' in l, C.destinationDe(l, p)]).toEqual(['stock', false, 'stock']);
    expect(C.destinationDe({ destination: 'ailleurs' }, p)).toBe('charge');
  });
});

describe('le même transport sur la page « Coût de revient » et dans un fichier importé (1.390.499)', () => {
  const naitre = (qui: string, date: string) => ({ id: 'n1', kind: 'facture', supplierId: qui, number: '', date, dueDate: date, fees: 0, withholdingRate: 0, tvaRecuperable: true, currency: 'DT', exchangeRate: 1, payments: [], attachments: [], lines: [] });
  const calcul = (d: Obj, cours: number | '' = 3.2) => { const e = A.lire(d, d.purchases[0], '2026-12-14'); e.cours = cours; return A.calculer(d, d.purchases[0], e, naitre); };
  it('au cours de la déclaration : le coût total, ce qu\'un dollar revient à coûter, ce qui reste hors du coût', () => {
    const d = dossier([{ ...surLaFacture(true), fees: 4 }]), r = calcul(d);
    // 1 456 $ à 3,200 : 4 659,200 ; 200 $ de fret : 640,000. 5 299,200 ÷ 1 456 = 3,640. Il reste 36 $ d'assurance et 4 $ de frais.
    expect([r.montant, r.marchandise, r.frais, r.total, r.coef, r.ailleursFacture]).toEqual([1456, 4659.2, 640, 5299.2, 3.64, 40]);
    expect([r.enLigne, r.horsCout, r.rendus]).toEqual([[{ rang: 2, label: 'Ocean freight', montant: 200, base: 640 }], [{ rang: 3, label: 'Insurance', montant: 36 }], []]);
    // Ce que la page annonce est ce que le stock comptera, une fois ce cours enregistré.
    d.purchases[0].exchangeRate = 3.2;
    expect(cmp(d)).toEqual(r.lignes.map((x: Obj) => x.cout));
  });

  it('sans cours, ces dollars ne passent pas pour des dinars ; un avoir qui en rend une part se lit avec eux', () => {
    const r = calcul(dossier([{ ...surLaFacture(true), exchangeRate: '' }]), '');
    expect([r.frais, r.total, r.coef, r.enLigne[0].base]).toEqual([0, null, null, null]);
    const d = dossier([surLaFacture(true), piece('av', [frais('Ocean freight', 100, { approche: true })], { kind: 'avoir', achatLie: 'p1', date: '2026-12-22' })]), a = calcul(d, 3.15);
    expect([a.frais, a.rendus]).toEqual([315, [{ piece: 'av', montant: -315 }]]);
  });

  it('dans un fichier de l\'usine : coché, le fret se répartit ; décoché, ou sans article en stock, il reste une charge', () => {
    const texte = [['Item', 'Description', 'Qty', 'Unit price', 'Amount'], ['LN-1', 'Lantern', '100', '10.40', '1040.00'], ['PL-2', 'Copper tray', '50', '8.32', '416.00'], ['', 'Ocean freight', '1', '200.00', '200.00'], ['', 'TOTAL', '', '', '1656.00']].map((r) => r.join('\t')).join('\n');
    const d = dossier([]), vide = piece('p9', []), p = L.plan(texte, d, vide, co, {}), rend = (creer: string, fret: boolean) => L.construire(p, vide, co, null, creer, true, fret).lignes.map((l: Obj) => [l.label, l.destination, !!l.approche]);
    expect(rend('stock', true)).toEqual([['Lantern', 'stock', false], ['Copper tray', 'stock', false], ['Ocean freight', 'charge', true]]);
    expect(rend('stock', false)[2]).toEqual(['Ocean freight', 'charge', false]);
    expect(rend('sans', true).map((x: unknown[]) => x[2])).toEqual([false, false, false]);
  });
});
