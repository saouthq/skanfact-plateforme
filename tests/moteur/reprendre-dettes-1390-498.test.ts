// « Reprendre ce que je dois » (1.390.498, manque n° 12 des vidéos) : la liste des factures dues à ses fournisseurs, lue sur le poste comme celle des clients. Ce que ce fichier tient :
//   - les titres d'un ancien logiciel, côté achats : « Fournisseur », « N° facture fournisseur », le débit et le crédit d'un compte 401 ;
//   - son délai à lui, trente jours sinon (jamais celui des clients) ; sa retenue, au-dessus du seuil ;
//   - une facture en dollars attend son taux, puis se compte en dinars ; une monnaie que SkanFact ne tient pas se refuse, jamais lue en dinars ;
//   - jamais deux fois la même : parmi ce qu'on devait, et parmi les achats déjà saisis ; « Annuler » défait tout, sauf ce qui a servi.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const A = ecranDeLaPlateforme('avant.js') as Obj, C = ecranDeLaPlateforme('core.js') as Obj;
const T = '2026-12-30';
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', paymentTermsDays: 10 };
const dossier = (): Obj => ({ clients: [{ id: 'dar', name: 'Bois du Sahel' }], documents: [{ id: 'd1', type: 'facture', number: 'A-2231' }],
  suppliers: [{ id: 'bois', name: 'Bois du Sahel', matricule: '1234567A/A/M/000', paymentTermsDays: 60, withholdingRate: 1 }, { id: 'ningbo', name: 'Ningbo Lamp Co', currency: 'USD' }],
  purchases: [{ id: 'p1', kind: 'facture', supplierId: 'bois', number: 'F-9', date: '2026-12-01', lines: [], payments: [] }], achatsAvant: [], ventesAvant: [] });
const tab = (rows: (string | number)[][]) => rows.map((r) => r.join('\t')).join('\n');
const net = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');
const plan = (rows: (string | number)[][], choix: Obj = {}, d = dossier()): Obj => A.plan(tab(rows), d, co, { sens: 'dois', seuil: 1000, ...choix }, T);
const dit = (p: Obj) => p.lignes.map((l: Obj) => [l.n, l.statut, net(l.motif)]);
const TETE = ['N° facture', 'Fournisseur', 'Date', 'Échéance', 'Montant TTC', 'Reste à payer'];
const LISTE = [TETE,
  ['A-2231', 'Bois du Sahel', '16/10/2026', '15/12/2026', '1 190,000', '1 190,000'],
  ['A-2240', 'BOIS DU SAHEL', '02/12/2026', '', '476,000', '476,000'],
  ['Q-77', 'Quincaillerie Zribi', '01/12/2026', '', '250,500', '100,500'],
  ['Q-60', 'Quincaillerie Zribi', '01/09/2026', '', '90,000', '0,000'],
  ['TOTAL', '', '', '', '2 006,500', '1 766,500']];

describe('reprendre ce que je dois à mes fournisseurs : lire la liste (1.390.498)', () => {
  it('ce qui entre, à quelle échéance et avec quelle retenue ; le total écrit vérifie la lecture', () => {
    const p = plan(LISTE);
    expect([p.sens, p.champs]).toEqual(['dois', ['number', 'client', 'date', 'dueDate', 'ttc', 'reste']]);
    expect(dit(p)).toEqual([[2, 'nouveau', ''], [3, 'nouveau', ''], [4, 'nouveau', ''], [5, 'payee', ''], [6, 'total', '']]);
    // 60 jours chez le marchand de bois, trente chez un inconnu : le délai que MES clients ont pour me payer (10 jours) n'y est pour rien.
    expect(p.entre.map((l: Obj) => l.achat.dueDate)).toEqual(['2026-12-15', '2027-01-31', '2026-12-31']);
    // 1 % au-dessus de mille dinars, jamais en dessous, et rien chez un fournisseur dont la fiche ne dit rien. 1 190,000 gardent 11,900.
    expect(p.entre.map((l: Obj) => [l.achat.withholdingRate, l.achat.vatRate])).toEqual([[1, 19], [0, 0], [0, 0]]);
    expect([p.total, p.echu, p.garde, p.clients, p.neufs.map((x: Obj) => x.name), p.annonce]).toEqual([1766.5, 1190, 11.9, 2, ['Quincaillerie Zribi'], { montant: 1766.5, lu: 1766.5 }]);
  });

  it('elles entrent une fois ; recommencer ne double rien, et « Annuler » défait tout, sauf ce qu\'on a déjà réglé', () => {
    const d = dossier(), crees = A.reprendre(d, plan(LISTE, {}, d), false, T, co);
    expect([crees.achats.length, crees.fournisseurs.length, crees.refus]).toEqual([3, 1, []]);
    expect(d.achatsAvant.map((a: Obj) => [a.number, a.source, a.ttc, C.etatAchatAvant(a, co).reste, C.supplierSummary(d, co, a.supplierId, T).late])).toEqual([['A-2231', 'tableur', 1190, 1190, 1178.1], ['A-2240', 'tableur', 476, 476, 1178.1], ['Q-77', 'tableur', 250.5, 100.5, 0]]);
    expect(C.detteFournisseurs(d, co, T).total).toBe(1754.6);
    const encore = plan(LISTE, {}, d);
    expect([encore.entre.length, encore.deja.length, encore.annonce]).toEqual([0, 3, { montant: 1766.5, lu: 1766.5 }]);
    // Un reste qui a bougé depuis se dit, sans écraser ce qui est ici.
    const change = plan([TETE, ['A-2231', 'Bois du Sahel', '16/10/2026', '', '1190', '600']], {}, d);
    expect(dit(change)).toEqual([[2, 'deja', 'ici il en reste 1 190,000, ton fichier dit 600,000 : corrige-la sur la fiche de Bois du Sahel si besoin']]);
    d.achatsAvant[2].payments = [{ id: 'r1', date: '2026-12-29', amount: 50, method: 'especes' }];
    A.defaire(d, crees);
    expect([d.achatsAvant.map((a: Obj) => a.number), d.suppliers.map((s: Obj) => s.name)]).toEqual([['Q-77'], ['Bois du Sahel', 'Ningbo Lamp Co', 'Quincaillerie Zribi']]);
  });

  it('une facture déjà saisie dans les achats ne revient pas ; le même numéro chez un autre, ou sur une facture de vente, n\'y change rien', () => {
    const p = plan([TETE, ['f-9', 'Bois du Sahel', '01/12/2026', '', '595', '595'], ['F-9', 'Ningbo Lamp Co', '01/12/2026', '', '40', '40'], ['A-2231', 'Bois du Sahel', '16/10/2026', '', '100', '100']]);
    expect(dit(p).map((l: unknown[]) => l.slice(1))).toEqual([['deja', 'cette facture est déjà dans tes achats'], ['nouveau', 'Ningbo Lamp Co facture en dollars américains, ton tableau ne dit aucune monnaie : le montant est lu en dinars'], ['nouveau', '']]);
  });

  it('en dollars : elle attend le taux, puis se compte en dinars ; une monnaie inconnue se refuse au lieu d\'être lue en dinars', () => {
    const rows = [[...TETE, 'Devise'], ['NB-7', 'Ningbo Lamp Co', '05/11/2026', '', '4 500,00', '1 500,00', 'USD'], ['NB-8', 'Yiwu Trade', '05/11/2026', '', '$900', '$900', ''], ['L-1', 'Bois du Sahel', '05/11/2026', '', '100', '100', 'TND'],
      ['Y-1', 'Yiwu Trade', '05/11/2026', '', '900', '900', 'CNY'], ['X-1', 'Yiwu Trade', '05/11/2026', '', '900', '900', 'XOF']];
    const sans = plan(rows);
    // (1.390.504) Le yuan attend son cours, comme le dollar : chacun le sien.
    expect(sans.lignes.map((l: Obj) => l.statut)).toEqual(['taux', 'taux', 'nouveau', 'taux', 'refus']);
    expect([sans.total, sans.attendent, sans.devises]).toEqual([100, 3, [{ devise: 'USD', n: 2, reste: 2400, taux: 0 }, { devise: 'CNY', n: 1, reste: 900, taux: 0 }]]);
    expect(sans.refus.map((l: Obj) => l.motif)).toEqual(['« XOF » : SkanFact ne connaît pas cette monnaie']);
    const un = plan(rows, { taux: { USD: 3.1 } });
    expect([un.total, un.attendent]).toEqual([7540, 1]);
    const d = dossier(), avec = plan(rows, { taux: { USD: 3.1, CNY: 0.4634 } }, d);
    expect([avec.total, avec.attendent, avec.entre.map((l: Obj) => [l.reste, l.achat.currency, l.achat.exchangeRate])]).toEqual([7957.06, 0, [[4650, 'USD', 3.1], [2790, 'USD', 3.1], [100, 'DT', 1], [417.06, 'CNY', 0.4634]]]);
    A.reprendre(d, avec, false, T, co);
    // Le fournisseur créé pour elle facture dans cette monnaie-là : sa fiche le sait.
    expect(d.suppliers.find((s: Obj) => s.name === 'Yiwu Trade')).toMatchObject({ currency: 'USD' });
    expect(C.resteParDevise(d, co, 'ningbo')).toEqual([{ devise: 'USD', reste: 1500, base: 4650 }]);
  });

  it('un compte 401 : le crédit est ce qu\'il a facturé, le débit ce qu\'on lui a payé ; une ligne par fournisseur quand il n\'y a que les soldes', () => {
    const p = plan([['Fournisseur', 'Débit', 'Crédit', 'Solde'], ['Bois du Sahel', '500,000', '1 690,000', '1 190,000'], ['Total fournisseurs', '500,000', '1 690,000', '1 190,000']], { le: '2026-12-29' });
    expect([p.champs, p.soldes, p.total, p.annonce]).toEqual([['client', 'paye', 'ttc', 'reste'], true, 1190, { montant: 1190, lu: 1190 }]);
    expect(p.entre[0].achat).toMatchObject({ number: 'Solde au 29/12/2026', ttc: 1690, reste: 1190, dueDate: '2027-02-27' });
    const g = plan([['Pièce', 'Date', 'Montant TTC'], ['Fournisseur : Bois du Sahel', '', ''], ['A-1', '01/12/2026', '100'], ['401007 Quincaillerie Zribi', '', ''], ['Q-1', '01/12/2026', '200']]);
    expect(g.entre.map((l: Obj) => l.client)).toEqual(['Bois du Sahel', 'Quincaillerie Zribi']);
  });

  it.each([
    ['Fournisseur', 'client'], ['Nom du fournisseur', 'client'], ['Raison sociale', 'client'], ['N° facture fournisseur', 'number'], ['Réf. fournisseur', 'number'], ['Code fournisseur', ''], ['N° fournisseur', ''],
    ['Solde fournisseur', 'reste'], ['Date facture fournisseur', 'date'], ['Client', ''], ['Débit', 'paye'], ['Crédit', 'ttc'], ['Reste à payer', 'reste'], ['Matricule fournisseur', 'matricule'],
  ])('dans ce qu\'on doit, « %s » se range', (titre, attendu) => { expect((A.lireTitre(titre, 'dois') || [''])[0]).toBe(attendu); });

  it('dans une liste de clients, une colonne « Fournisseur » reste de côté ; une monnaie inconnue s\'y refuse aussi', () => {
    expect([A.lireTitre('Fournisseur'), A.lireTitre('N° facture fournisseur'), (A.lireTitre('Client') || [])[0]]).toEqual([null, null, 'client']);
    const p = A.plan(tab([['Facture', 'Client', 'Date', 'Montant TTC', 'Devise'], ['1', 'A', '01/12/2026', '80', 'XOF'], ['2', 'A', '01/12/2026', '80', 'RMB'], ['3', 'A', '01/12/2026', '80', 'dinars']]), dossier(), co, {}, T);
    expect(dit(p)).toEqual([[2, 'refus', '« XOF » : SkanFact ne connaît pas cette monnaie'], [3, 'refus', 'elle est en yuans chinois : une facture d\'avant se reprend en dinars, écris-y son montant converti'], [4, 'nouveau', '']]);
  });

  it('un rôle qui n\'ouvre pas de fiche ne reprend que chez un fournisseur connu ; un avoir reste de côté', () => {
    const p = plan([TETE, ['A-1', 'Bois du Sahel', '01/12/2026', '', '10', '10'], ['A-2', 'Inconnu', '01/12/2026', '', '10', '10'], ['AV-1', 'Bois du Sahel', '01/12/2026', '', '-59,500', '-59,500'], ['A-3', '', '01/12/2026', '', '10', '10']], { creer: false });
    expect(dit(p)).toEqual([[2, 'nouveau', ''], [3, 'refus', '« Inconnu » n\'a pas de fiche, et ton rôle n\'en crée pas'], [4, 'faveur', ''], [5, 'refus', 'le fournisseur manque']]);
    expect(p.faveur[0].montant).toBe(59.5);
  });
});
