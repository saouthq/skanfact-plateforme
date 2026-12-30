// Ce qu'on devait à ses fournisseurs avant SkanFact, et la retenue à la source sur une ancienne facture (1.390.498 ; docs/avant-skanfact.md). Une entreprise qui arrive doit aussi de
// l'argent : « Tu dois » disait 0,000. Une facture d'avant se paie comme un achat (retenue, devise, virement) sans jamais entrer dans la TVA, les charges ni le stock.
// Compté à la main au 30/12/2026.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const T = '2026-12-30', DEC = { from: '2026-12-01', to: '2026-12-31' };
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1, paymentTermsDays: 30 };
const net = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');

const achat = { id: 'f9', kind: 'facture', number: 'F-9', supplierId: 'bois', date: '2026-12-01', dueDate: '2027-01-30', currency: 'DT', exchangeRate: 1, withholdingRate: 1, fees: 0, tvaRecuperable: true, achatLie: '',
  lines: [{ label: 'Chêne', qty: 1, unitPrice: 500, vatRate: 19, destination: 'charge' }], payments: [] };
// 1 190,000 chez le menuisier (1 % de retenue, timbre de 1,000 compris) : 11,890 à garder sur 1 189,000, 1 178,110 à lui verser. 1 500 $ sur 4 500 à Ningbo, à 3,100.
const BOIS = { number: 'A-118', date: '2026-10-16', dueDate: '2026-12-15', ttc: 1190, reste: 1190, withholdingRate: 1, vatRate: 19, fees: 1, subject: 'Portes' };
const NINGBO = { number: 'NB-7', date: '2026-11-05', dueDate: '2027-01-04', ttc: 4500, reste: 1500, currency: 'USD', exchangeRate: 3.1 };
const dossier = (): Obj => ({ company: co, catalog: [], documents: [], movements: [], employees: [], payslips: [], clients: [{ id: 'fatma', name: 'Fatma Ben Salah' }],
  accounts: [{ id: 'b', kind: 'banque', name: 'Banque', isDefault: true, opening: 9000, openingDate: '2026-01-01' }], purchases: [structuredClone(achat)],
  suppliers: [{ id: 'bois', name: 'Menuiserie Ferchichi', withholdingRate: 1 }, { id: 'ningbo', name: 'Ningbo Lamp Co', currency: 'USD' }, { id: 'neuf', name: 'Quincaillerie Zribi' }],
  ventesAvant: [{ id: 'va1', number: 'F-118', date: '2026-10-16', dueDate: '2026-11-15', clientId: 'fatma', ttc: 1190, reste: 1190, payments: [] }] });
const avec = () => { const d = dossier(), a = C.ajouterAchatAvant(d, co, 'bois', BOIS, T).achat, n = C.ajouterAchatAvant(d, co, 'ningbo', NINGBO, T).achat; return { d, a, n }; };
const regler = (p: Obj, amount: number, date = '2026-12-20') => { p.payments = p.payments.concat([{ id: `r${p.payments.length + 1}`, date, amount, method: 'virement', accountId: 'b', reference: '' }]); };

describe('ce qu\'on devait à ses fournisseurs avant SkanFact (1.390.498)', () => {
  it('« Tu dois » l\'additionne à ses achats, retenue déduite et devise convertie, en disant ce qui est d\'avant', () => {
    const { d } = avec();
    expect(C.payablesList(d, co, T).map((x: Obj) => [x.number, x.remaining, x.late, !!x.avant])).toEqual([['A-118', 1178.11, 15, true], ['NB-7', 4650, 0, true], ['F-9', 589.05, 0, false]]);
    const dette = C.detteFournisseurs(d, co, T);
    expect([dette.total, dette.late, dette.pieces.length]).toEqual([6417.16, 1178.11, 3]);
    // Sa fiche : une pièce achetée ici, une d'avant ; ce qu'on lui a acheté ici ne compte pas l'ancienne.
    const s = C.supplierSummary(d, co, 'bois', T);
    expect([s.count, s.avantCount, s.ht, s.due, s.avant, s.late, s.rsAOperer, s.first]).toEqual([1, 1, 500, 1767.16, 1178.11, 1178.11, 17.84, '2026-10-16']);
    expect(C.resteParDevise(d, co, 'ningbo')).toEqual([{ devise: 'USD', reste: 1500, base: 4650 }]);
    expect(C.supplierSummary(d, co, 'neuf', T)).toMatchObject({ count: 0, avantCount: 0, due: 0, first: '' });
    const e = C.achatsAvantDuFournisseur(d, co, 'bois');
    // Le hors taxe et la TVA de ce qu'on règle, pour l'attestation de la retenue : 1 189,000 à 19 %, au millime. Rien ne s'en récupère. Sans retenue, ou en dollars, aucune TVA.
    const x = C.purchaseTotals(d.achatsAvant[0], co);
    expect([x.totalHT, x.totalVAT, x.totalTTC, x.deductibleVAT, x.withholding, x.netToPay]).toEqual([999.16, 189.84, 1190, 0, 11.89, 1178.11]);
    expect(C.purchaseTotals(C.ajouterAchatAvant(d, co, 'neuf', { ...BOIS, withholdingRate: 0, fees: 0 }, T).achat, co).totalVAT).toBe(0);
    expect(C.purchaseTotals(C.ajouterAchatAvant(d, co, 'ningbo', { ...NINGBO, number: 'NB-8', vatRate: 19, withholdingRate: 5 }, T).achat, co)).toMatchObject({ totalVAT: 0, withholding: 75 });
    expect([e.total, e.net, e.aRetenir, e.liste.map((x: Obj) => [x.p.number, x.reste, x.net])]).toEqual([1190, 1178.11, 11.89, [['A-118', 1190, 1178.11]]]);
  });

  it('« À faire » la réclame, la prévision la sort à son échéance, un ordre de virement la prend', () => {
    const { d } = avec();
    d.suppliers[0].rib = '08006012345678901234';
    const ligne = C.todoList(d, co, T).find((x: Obj) => x.id === 'fournisseurs-retard');
    expect([ligne.label, ligne.amount, net(ligne.detail)]).toEqual(['1 facture fournisseur en retard', 1178.11, expect.stringContaining('1 178,110 DT à régler · la plus ancienne : 15 jours de retard')]);
    const sorties = C.cashForecast(d, co, 60, T).events.filter((x: Obj) => x.kind === 'fournisseur').map((x: Obj) => [x.date, x.amount]);
    expect(sorties).toEqual([[T, -1178.11], ['2027-01-04', -4650], ['2027-01-30', -589.05]]);
    expect(C.piecesAVirer(d, co, T).pieces.filter((x: Obj) => x.supplierId === 'bois').map((x: Obj) => [x.piece, x.reste])).toEqual([['A-118', 1178.11], ['F-9', 589.05]]);
  });

  it('elle n\'entre ni dans la TVA, ni dans le journal des achats, ni dans les charges', () => {
    const { d } = avec();
    expect(C.purchaseJournal(d, co, {}).map((r: Obj) => r.number)).toEqual(['F-9']);
    expect(C.vatReturn(d, co, DEC).deductible).toBe(95);
    expect(C.vatReturn(d, co, { from: '2026-10-01', to: '2026-11-30' }).deductible).toBe(0);
    expect([...new Set(C.journalEntries(d, co, {}, { sections: ['achats'] }).map((e: Obj) => e.piece))]).toEqual(['F-9']);
    // Personne ne réclame sa photo avant de clôturer octobre : elle n'a rien à justifier ici.
    expect(C.closureChecks(d, co, '2026-10-01', '2026-11-30', {}).filter((x: Obj) => /justificatif/i.test(JSON.stringify(x)))).toEqual([]);
    expect(C.closureChecks(d, co, '2026-12-01', '2026-12-31', {}).filter((x: Obj) => /justificatif/i.test(JSON.stringify(x))).length).toBe(1);
  });

  it('la payer solde le fournisseur, garde la retenue et la déclare le mois du règlement', () => {
    const { d, a } = avec();
    regler(a, 1178.11);
    expect(C.etatAchatAvant(a, co)).toEqual({ verse: 1178.11, retenu: 11.89, reste: 0, net: 0, aRetenir: 0 });
    expect(C.supplierPayments(d, co, DEC).map((r: Obj) => [r.number, r.amount, r.rs, r.avant])).toEqual([['A-118', 1178.11, 11.89, true]]);
    expect(C.retenuesDeLaPeriode(d, co, DEC, 'achats').total).toBe(11.89);
    const rs = C.declarationARecopier(d, co, '2026-12', {}).rubriques.find((r: Obj) => r.cle === 'rs').lignes;
    expect(rs.map((l: Obj) => [l.base, l.taux, l.montant])).toEqual([[1189, 1, 11.89]]);
    const e = C.journalEntries(d, co, {}, { sections: ['reglements'] }).map((x: Obj) => [x.account.slice(0, 3), x.debit, x.credit]);
    expect(e).toEqual([['401', 1190, 0], ['532', 0, 1178.11], [C.chartAccounts(d).rsOperee.slice(0, 3), 0, 11.89]]);
    // La ligne du fournisseur porte la lettre de sa facture : c'est elle qui la solde dans son compte.
    expect(C.journalEntries(d, co, {}, { sections: ['reglements'] }).filter((x: Obj) => x.account.startsWith('401')).map((x: Obj) => [x.piece, x.lettre])).toEqual([['A-118', 'A-118']]);
    expect(C.cashMovements(d, co, {}, null).map((m: Obj) => [m.label, m.amount, m.party])).toEqual([['Règlement A-118', -1178.11, 'Menuiserie Ferchichi']]);
    expect(C.withholdingsToIssue(d, co).map((x: Obj) => [x.number, x.amount])).toEqual([['A-118', 11.89]]);
    expect(C.payablesList(d, co, T).map((x: Obj) => x.number)).toEqual(['NB-7', 'F-9']);
    expect(C.employerAnnual(d, 2026, co).held.map((x: Obj) => [x.number, x.base, x.amount])).toEqual([['A-118', 1189, 11.89]]);
  });

  it('payée en partie : ce qui reste se dit retenue comprise, et ne se corrige pas sous ce qui est réglé', () => {
    const { d, a } = avec();
    regler(a, 500);
    // 11,890 × 500 ÷ 1 178,110 = 5,046 gardés sur ce règlement.
    expect(C.etatAchatAvant(a, co)).toEqual({ verse: 500, retenu: 5.046, reste: 684.954, net: 678.11, aRetenir: 6.844 });
    const f = { ...BOIS, reste: 684.954 };
    expect(C.modifierAchatAvant(d, co, a.id, { ...f, reste: 800 }, T).refus.replace(/[\u00a0\u202f]/g, ' ')).toBe('Tu as déjà réglé 505,046 DT sur cette facture, retenue comprise : il ne peut pas en rester plus de 684,954 DT.');
    expect(C.modifierAchatAvant(d, co, a.id, { ...f, withholdingRate: 3 }, T)).toMatchObject({ champ: 'withholdingRate' });
    expect(C.modifierAchatAvant(d, co, a.id, { ...f, date: '2026-12-21', dueDate: '' }, T).refus).toBe('Un règlement de cette facture est noté le 20/12/2026 : sa date ne peut pas être après.');
    const r = C.modifierAchatAvant(d, co, a.id, { ...f, reste: 600, subject: 'Portes et fenêtres' }, T);
    expect([C.etatAchatAvant(r.achat, co).reste, r.achat.subject, r.avant.subject, r.achat.payments.length]).toEqual([600, 'Portes et fenêtres', 'Portes', 1]);
    expect(C.retirerAchatAvant(d, a.id).refus).toBe('Un règlement est noté sur A-118 : retire-le d\'abord.');
  });

  it('un avoir reçu depuis se déduit d\'elle, avec sa part de retenue ; un acompte, non ; tant que l\'avoir y est, elle ne se retire pas', () => {
    const { d, a } = avec(), piece = { supplierId: 'bois', date: '2026-12-22', currency: 'DT', exchangeRate: 1, withholdingRate: 1, fees: 0, tvaRecuperable: true, payments: [] };
    d.purchases.push({ ...piece, id: 'av', kind: 'avoir', achatLie: a.id, number: 'AV-3', lines: [{ label: 'Porte rendue', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge' }] });
    // 119,000 de moins, dont 1,190 qu'on ne gardera plus pour l'État : 1 060,300 à verser, 10,700 à garder.
    expect(C.etatAchatAvant(a, co, d)).toEqual({ verse: 0, retenu: 0, reste: 1071, net: 1060.3, aRetenir: 10.7 });
    expect(C.payablesList(d, co, T).find((x: Obj) => x.number === 'A-118').remaining).toBe(1060.3);
    expect(C.retirerAchatAvant(d, a.id).refus).toBe('L\'avoir AV-3 en est déduit : détache-le d\'abord.');
    // Corriger ce qu'il en reste ne défait pas la déduction.
    expect(C.modifierAchatAvant(d, co, a.id, { ...BOIS, reste: 1000 }, T).refus).toBeUndefined();
    expect(C.etatAchatAvant(a, co, d)).toMatchObject({ reste: 1000, net: 990.01, aRetenir: 9.99 });
    d.purchases.push({ ...piece, id: 'ac', kind: 'acompte', achatLie: '', number: 'AC-1', lines: [{ label: 'Avance', qty: 1, unitPrice: 50, vatRate: 0, destination: 'charge' }], payments: [{ id: 'x', date: '2026-12-22', amount: 50, method: 'virement' }] });
    expect([C.acomptesLibres(d, a, co), C.acomptesLibres(d, d.purchases[0], co).length]).toEqual([[], 1]);
    expect([C.sansJustificatif(a), C.sansJustificatif(d.purchases[0])]).toEqual([false, true]);
  });

  it('chaque refus nomme la case à corriger', () => {
    const { d } = avec(), dire = (f: Obj, qui = 'bois') => { const r = C.ajouterAchatAvant(d, co, qui, { ...BOIS, number: 'B-1', ...f }, T); return [net(r.refus), r.champ]; };
    expect(dire({ number: ' ' })).toEqual(['Écris le numéro qu\'elle porte : c\'est lui que ton fournisseur te redira.', 'number']);
    expect(dire({ number: 'a-118' })).toEqual(['La facture a-118 de Menuiserie Ferchichi est déjà là, parmi ce que tu lui devais avant SkanFact.', 'number']);
    expect(dire({ number: 'F-9' })).toEqual(['La facture F-9 de Menuiserie Ferchichi est déjà dans tes achats : c\'est là qu\'elle se paie.', 'number']);
    expect(dire({ date: '' })[1]).toBe('date');
    expect(dire({ date: '2027-01-02', dueDate: '' })[1]).toBe('date');
    expect(dire({ dueDate: '2026-10-01' })[1]).toBe('dueDate');
    expect(dire({ ttc: 0 })[1]).toBe('ttc');
    expect(dire({ reste: 1200 })).toEqual(['Ce qui reste à payer (1 200,000 DT) dépasse le montant de la facture (1 190,000 DT).', 'reste']);
    expect(dire({ currency: 'EUR', exchangeRate: '' })).toEqual(['Écris combien vaut 1 EUR : ce que tu dois se compte dans ta monnaie.', 'exchangeRate']);
    expect(dire({ withholdingRate: 100 })[1]).toBe('withholdingRate');
    expect(dire({ fees: 1191 })[1]).toBe('fees');
    expect(dire({ vatRate: -1 })[1]).toBe('vatRate');
    expect(dire({}, 'parti')).toEqual(['Ce fournisseur n\'existe plus.', '']);
    expect(d.achatsAvant.length).toBe(2);
    // Un autre fournisseur peut porter le même numéro ; saisir un achat que l'on a déjà repris se voit.
    expect(C.ajouterAchatAvant(d, co, 'neuf', { ...BOIS, withholdingRate: 0, fees: 0 }, T).achat.supplierId).toBe('neuf');
    expect(C.achatDoublon(d, { id: 'x', kind: 'facture', supplierId: 'bois', number: 'A-118' })).toMatchObject({ avant: true });
    expect(C.retirerAchatAvant(d, d.achatsAvant[0].id).achat.number).toBe('A-118');
    expect(d.achatsAvant.map((p: Obj) => p.number)).toEqual(['NB-7', 'A-118']);
  });

  it('deux postes : ce que chacun note chez un fournisseur reste, et un désaccord se dit en français', () => {
    const { d, a } = avec(), commun = structuredClone(d), autre = structuredClone(d);
    regler(a, 100); C.ajouterAchatAvant(autre, co, 'neuf', { ...BOIS, number: 'Z-1' }, T);
    d.syncWrittenAt = 1; autre.syncWrittenAt = 2;
    const m = C.mergeData(d, autre, commun);
    expect(m.data.achatsAvant.map((p: Obj) => [p.number, p.payments.length]).sort()).toEqual([['A-118', 1], ['NB-7', 0], ['Z-1', 0]]);
    expect(m.counts.conflicts).toBe(0);
    const x = structuredClone(commun), y = structuredClone(commun); x.achatsAvant[0].subject = 'Portes'; x.achatsAvant[0].dueDate = '2026-12-31'; y.achatsAvant[0].dueDate = '2027-01-15'; x.syncWrittenAt = 1; y.syncWrittenAt = 2;
    const c = C.mergeData(x, y, commun).conflicts;
    expect(c.map((k: Obj) => [k.label, C.LIST_LABELS[k.kind]])).toEqual([['Facture A-118, d\'avant SkanFact', 'facture d\'achat d\'avant SkanFact']]);
  });
});

describe('la retenue qu\'un client garde sur une facture d\'avant SkanFact (1.390.498)', () => {
  const encaisser = (d: Obj, r: Obj) => C.encaisserVenteAvant(d, 'va1', { date: '2026-12-10', method: 'virement', accountId: 'b', ...r }, T);
  it('1 178,100 reçus et 11,900 gardés soldent 1 190,000 : le client ne doit plus rien, l\'État te doit la retenue', () => {
    const d = dossier(), r = encaisser(d, { amount: 1178.1, rs: 11.9 });
    expect(r.reglement).toMatchObject({ amount: 1178.1, rs: 11.9 });
    expect([d.ventesAvant[0].reste, d.ventesAvant[0].paye]).toEqual([0, true]);
    expect(C.paymentsJournal(d, co, DEC).map((x: Obj) => [x.amount, x.rs])).toEqual([[1178.1, 11.9]]);
    expect(C.retenuesDeLaPeriode(d, co, DEC, 'ventes').total).toBe(11.9);
    const e = C.journalEntries(d, co, {}, { sections: ['encaissements'] }).map((x: Obj) => [x.account.slice(0, 3), x.debit, x.credit]);
    expect(e).toEqual([['532', 1178.1, 0], ['411', 0, 1190], [C.chartAccounts(d).rsSubie.slice(0, 3), 11.9, 0]]);
    // Le compte 411 se remet de ce que l'encaissement y a porté, retenue comprise : rien « en leur faveur ».
    expect(C.compteClients(d, co)).toMatchObject({ enLeurFaveur: 0, ecart: 0 });
    // Son attestation se réclame, une fois ; reçue, elle ne se réclame plus.
    expect(C.attestationsARecevoir(d, co).map((x: Obj) => [x.number, x.amount, x.avant, x.complete])).toEqual([['F-118', 11.9, true, true]]);
    expect(C.todoList(d, co, T).find((x: Obj) => x.id === 'attestations')).toMatchObject({ count: 1, amount: 11.9 });
    d.ventesAvant[0].withholdingCertificate = true;
    expect(C.attestationsARecevoir(d, co)).toEqual([]);
    C.annulerEncaissementVenteAvant(d, 'va1', r.reglement.id);
    expect([d.ventesAvant[0].reste, d.ventesAvant[0].paye, d.ventesAvant[0].payments]).toEqual([1190, false, []]);
  });

  it('les deux ensemble ne dépassent pas ce qui reste ; une correction les compte', () => {
    const d = dossier();
    expect(net(encaisser(d, { amount: 1190, rs: 11.9 }).refus)).toBe('Le montant reçu et la retenue font 1 201,900 : c\'est plus que ce qui reste à encaisser (1 190,000).');
    expect(encaisser(d, { amount: 100, rs: -1 })).toMatchObject({ champ: 'rs' });
    expect(d.ventesAvant[0].payments).toEqual([]);
    encaisser(d, { amount: 594, rs: 6 });
    expect(d.ventesAvant[0].reste).toBe(590);
    const f = { number: 'F-118', date: '2026-10-16', dueDate: '2026-11-15', ttc: 1190 };
    expect(net(C.modifierVenteAvant(d, 'va1', { ...f, reste: 600 }, T).refus)).toBe('Tu as déjà reçu 600,000 sur cette facture, retenue comprise : il ne peut pas en rester plus de 590,000.');
    // Le relevé d'une date passée remet ce qui a été reçu et gardé depuis.
    expect(C.releveClient(d, 'fatma', co, { date: '2026-12-01' }).total).toBe(1190);
    expect(C.releveClient(d, 'fatma', co, { date: T }).total).toBe(590);
  });
});
