// « Reprendre mes impayés » (1.390.497, manque n° 11 des vidéos) : la liste d'un ancien logiciel, lue sur le poste, sans l'IA. Ce que ce fichier tient :
//   - les titres que ces logiciels écrivent, et la bonne colonne quand deux se ressemblent ;
//   - ce qui reste dû : la colonne du reste, sinon le total moins ce qui est payé, sinon un « oui / non », sinon tout ;
//   - rien d'inventé : une case illisible, une date à venir, un client ou un numéro qui manque se refusent en le disant ; un avoir reste de côté ;
//   - jamais deux fois la même facture : dans le fichier, contre SkanFact, et quand on recommence ; deux échéances d'une facture en font deux lignes.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const A = ecranDeLaPlateforme('avant.js') as Obj, C = ecranDeLaPlateforme('core.js') as Obj;
const T = '2026-12-30';
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', paymentTermsDays: 30 };
const dossier = (): Obj => ({ clients: [{ id: 'dar', name: 'Hôtel Dar El Marsa', matricule: '1234567A/A/M/000', paymentTermsDays: 60 }, { id: 'lac', name: 'Pâtisserie du Lac' }], documents: [{ id: 'd1', type: 'facture', number: 'FAC-2026-001', clientId: 'lac' }],
  ventesAvant: [{ id: 'v0', number: 'F-090', clientId: 'lac', ttc: 300, reste: 120, date: '2026-05-02', payments: [] }] });
const tab = (rows: (string | number)[][]) => rows.map((r) => r.join('\t')).join('\n');
const net = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');
const plan = (rows: (string | number)[][], choix: Obj = {}, d = dossier()): Obj => A.plan(tab(rows), d, co, choix, T);
const dit = (p: Obj) => p.lignes.map((l: Obj) => [l.n, l.statut, net(l.motif)]);

const EXPORT = [
  ['Situation des clients', '', '', '', '', '', ''],
  ['N° facture', 'Date', 'Client', 'Montant HT', 'Montant TTC', 'Reste à payer', 'Échéance'],
  ['F-118', '16/10/2026', 'Hôtel Dar El Marsa', '1 008,824', '1 200,500', '700,500', '15/11/2026'],
  ['F-119', '20/10/2026', 'Restaurant La Goulette', '700,000', '833,000', '833,000', ''],
  ['F-120', '02/12/2026', 'pâtisserie du  lac', '100,000', '119,000', '119,000', '10/01/2027'],
  ['F-121', '03/12/2026', 'Pâtisserie du Lac', '50,000', '59,500', '0,000', '03/12/2026'],
  ['TOTAL', '', '', '1 858,824', '2 212,000', '1 652,500', ''],
];

describe('reprendre mes impayés : lire la liste (1.390.497)', () => {
  it('l\'export d\'un ancien logiciel : ce qui entre, ce qui est payé, le total qui le vérifie', () => {
    const p = plan(EXPORT);
    expect(p.champs).toEqual(['number', 'date', 'client', 'ht', 'ttc', 'reste', 'dueDate']);
    expect([p.ligneTitres, p.avant.length, p.soldes, p.sansDate]).toEqual([2, 1, false, false]);
    expect(dit(p)).toEqual([[3, 'nouveau', ''], [4, 'nouveau', ''], [5, 'nouveau', ''], [6, 'payee', ''], [7, 'total', '']]);
    // 700,500 + 833,000 + 119,000 ; en retard : F-118 (15/11) et F-119 (20/10 + 30 jours = 19/11).
    expect([p.total, p.echu, p.clients, p.neufs.map((x: Obj) => x.name)]).toEqual([1652.5, 1533.5, 3, ['Restaurant La Goulette']]);
    expect(p.annonce).toEqual({ montant: 1652.5, lu: 1652.5 });
    expect(p.entre[0].vente).toMatchObject({ number: 'F-118', date: '2026-10-16', dueDate: '2026-11-15', clientId: 'dar', ttc: 1200.5, ht: 1008.824, reste: 700.5, paye: false, source: 'tableur' });
    // Le nom s'écrit rarement deux fois pareil : accents, majuscules et espaces ne font pas un nouveau client.
    expect(p.entre[2].vente.clientId).toBe('lac');
  });

  it('l\'échéance qui manque se calcule au délai du client, sinon à celui des réglages, et se compte', () => {
    const p = plan([['N°', 'Client', 'Date', 'Total TTC'], ['A1', 'Hôtel Dar El Marsa', '01/12/2026', '100'], ['A2', 'Pâtisserie du Lac', '01/12/2026', '100'], ['A3', 'Inconnu', '01/12/2026', '100']]);
    expect([p.entre.map((l: Obj) => l.vente.dueDate), p.sansEcheance, p.ditPaye]).toEqual([['2027-01-30', '2026-12-31', '2026-12-31'], 3, false]);
  });

  it('ce qui reste : le total moins ce qui est payé ; un « oui / non » ; une date de paiement ; à l\'envers, « impayé »', () => {
    const reste = (rows: string[][]) => { const p = plan(rows); return p.lignes.map((l: Obj) => [l.statut, l.reste ?? null]); };
    expect(reste([['Facture', 'Client', 'Date', 'Montant', 'Réglé'], ['1', 'A', '01/12/2026', '500,000', '125,250'], ['2', 'A', '01/12/2026', '500,000', ''], ['3', 'A', '01/12/2026', '500,000', '500']]))
      .toEqual([['nouveau', 374.75], ['nouveau', 500], ['payee', 0]]);
    expect(reste([['Facture', 'Client', 'Date', 'Montant TTC', 'Payée'], ['1', 'A', '01/12/2026', '80', 'Oui'], ['2', 'A', '01/12/2026', '70', 'non'], ['3', 'A', '01/12/2026', '60', '']]))
      .toEqual([['payee', 0], ['nouveau', 70], ['nouveau', 60]]);
    expect(reste([['Facture', 'Client', 'Date', 'Montant TTC', 'Impayé'], ['1', 'A', '01/12/2026', '80', 'oui'], ['2', 'A', '01/12/2026', '70', 'non']])).toEqual([['nouveau', 80], ['payee', 0]]);
    const p = plan([['Facture', 'Client', 'Date', 'Montant TTC', 'Statut'], ['1', 'A', '01/12/2026', '80', '12/12/2026'], ['2', 'A', '01/12/2026', '70', 'En retard'], ['3', 'A', '01/12/2026', '60', 'Partiellement réglée']]);
    expect(p.payees[0].vente.payeLe).toBe('2026-12-12');
    expect(dit(p).slice(1)).toEqual([[3, 'nouveau', ''], [4, 'refus', 'payée en partie, sans dire combien il reste : ajoute une colonne « Reste à payer »']]);
  });

  it('une ligne par client, sans numéro : ce sont des soldes, à la date qu\'on dit ou que le titre dit', () => {
    const rows = [['Client', 'Téléphone', 'Solde'], ['Hôtel Dar El Marsa', '71 000 000', '1 250,000'], ['Total Énergies', '71 111 111', '90,500'], ['Total', '', '1 340,500']];
    const p = plan(rows, { le: '2026-12-15' });
    expect([p.soldes, p.sansDate, p.le]).toEqual([true, true, '2026-12-15']);
    expect(p.entre.map((l: Obj) => [l.client, l.vente.number, l.vente.date, l.vente.dueDate, l.vente.ttc, l.vente.reste])).toEqual([['Hôtel Dar El Marsa', 'Solde au 15/12/2026', '2026-12-15', '2027-02-13', 1250, 1250], ['Total Énergies', 'Solde au 15/12/2026', '2026-12-15', '2027-01-14', 90.5, 90.5]]);
    expect(p.annonce).toEqual({ montant: 1340.5, lu: 1340.5 });
    expect(p.neufs).toEqual([{ name: 'Total Énergies', matricule: '', phone: '71 111 111', email: '' }]);
    expect(plan([['Client', 'Solde au 30/11/2026'], ['Hôtel Dar El Marsa', '10,000']]).le).toBe('2026-11-30');
    // Une date à venir dans le titre ne sert à rien ; sans rien, c'est aujourd'hui.
    expect([plan([['Client', 'Solde au 31/01/2027'], ['X', '10,000']]).le, plan([['Client', 'Solde'], ['X', '10,000']], { le: '2027-02-01' }).le]).toEqual([T, T]);
  });

  it('un relevé rangé par client : son nom seul au-dessus de ses factures, son sous-total dessous', () => {
    const p = plan([['Date', 'N° pièce', 'Libellé', 'Reste dû'], ['411001 - Hôtel Dar El Marsa', '', '', ''], ['16/10/2026', 'F-118', 'Livraison', '700,500'], ['20/10/2026', 'F-119', 'Livraison', '300,000'], ['Total Hôtel Dar El Marsa', '', '', '1 000,500'],
      ['Client : Pâtisserie du Lac', '', '', ''], ['02/12/2026', 'F-120', '', '119,000'], ['Total général', '', '', '1 119,500']]);
    expect(p.entre.map((l: Obj) => [l.vente.clientId, l.vente.number, l.vente.reste])).toEqual([['dar', 'F-118', 700.5], ['dar', 'F-119', 300], ['lac', 'F-120', 119]]);
    expect([p.total, p.annonce]).toEqual([1119.5, { montant: 1119.5, lu: 1119.5 }]);
  });

  it('un avoir, un trop-perçu : de côté, avec leur somme, jamais une créance', () => {
    const p = plan([['N° facture', 'Client', 'Date', 'Montant TTC', 'Reste'], ['F-1', 'A', '01/12/2026', '100', '100'], ['AV-1', 'A', '02/12/2026', '-40,500', '-40,500'], ['F-2', 'B', '02/12/2026', '80', '(12,000)'], ['F-3', 'B', '02/12/2026', '80', '7,250-'],
      ['Total', '', '', '', '40,250']]);
    expect(p.lignes.map((l: Obj) => l.statut)).toEqual(['nouveau', 'faveur', 'faveur', 'faveur', 'total']);
    expect(p.faveur.map((l: Obj) => [l.client, l.montant])).toEqual([['A', 40.5], ['B', 12], ['B', 7.25]]);
    // 100 − 40,500 − 12 − 7,250 = 40,250 : le total du fichier compte les avoirs, la vérification aussi.
    expect([p.total, p.annonce]).toEqual([100, { montant: 40.25, lu: 40.25 }]);
  });

  it('chaque refus dit la ligne du fichier et pourquoi', () => {
    const p = plan([['N° facture', 'Client', 'Date', 'Montant TTC', 'Reste à payer'], ['', '', '', '', ''], ['F-1', '', '01/12/2026', '10', ''], ['', 'A', '01/12/2026', '10', ''], ['F-3', 'A', '', '10', ''], ['F-4', 'A', '31/02/2026', '10', ''], ['F-5', 'A', '05/01/2027', '10', ''],
      ['F-6', 'A', '01/12/2026', 'dix', ''], ['F-7', 'A', '01/12/2026', '', ''], ['F-8', 'A', '01/12/2026', '10', '11,000'], ['F-9', 'A', '01/12/2026', '10 €', ''], ['F-10', 'A', '01/12/2026', '0', '']]);
    expect(dit(p)).toEqual([[3, 'refus', 'le client manque'], [4, 'refus', 'son numéro manque'], [5, 'refus', 'sa date manque'], [6, 'refus', '« 31/02/2026 » n\'est pas une date : écris-la jour/mois/année, comme 16/10/2026'], [7, 'refus', 'sa date (05/01/2027) est à venir'],
      [8, 'refus', '« dix » n\'est pas un montant'], [9, 'refus', 'il manque son montant'], [10, 'refus', 'il en resterait 11,000 sur 10,000 : l\'un des deux montants est faux'],
      [11, 'refus', 'elle est en euros : une facture d\'avant se reprend en dinars, écris-y son montant converti'], [12, 'refus', 'son montant est à zéro']]);
    // Un rôle qui ne crée pas de client reprend ceux qui ont une fiche.
    expect(dit(plan([['N°', 'Client', 'Date', 'Total'], ['1', 'Pâtisserie du Lac', '01/12/2026', '10'], ['2', 'Autre', '01/12/2026', '10']], { creer: false }))).toEqual([[2, 'nouveau', ''], [3, 'refus', '« Autre » n\'a pas de fiche, et ton rôle n\'en crée pas']]);
  });

  it('la même facture deux fois n\'entre qu\'une fois ; ses deux échéances font deux lignes', () => {
    const p = plan([['N° facture', 'Client', 'Date', 'Échéance', 'Montant TTC'], ['F-1', 'A', '01/10/2026', '01/11/2026', '100'], ['f-1', 'A', '01/10/2026', '01/11/2026', '100'], ['F-1', 'A', '01/10/2026', '01/12/2026', '150'], ['F-1', 'B', '01/10/2026', '01/11/2026', '70']]);
    expect(p.lignes.map((l: Obj) => [l.statut, l.vente ? l.vente.number : l.motif])).toEqual([['nouveau', 'F-1'], ['doublon', 'la même facture qu\'à la ligne 2'], ['nouveau', 'F-1 (2e échéance)'], ['nouveau', 'F-1']]);
    expect(p.total).toBe(320);
  });

  it('déjà dans SkanFact : reconnue, avec l\'écart s\'il y en a un ; le numéro d\'une facture d\'ici aussi', () => {
    const p = plan([['N° facture', 'Client', 'Date', 'Montant TTC', 'Reste'], ['F-090', 'Pâtisserie du Lac', '02/05/2026', '300', '120'], ['f-090', 'Hôtel Dar El Marsa', '02/05/2026', '300', '120'], ['FAC-2026-001', 'Pâtisserie du Lac', '02/05/2026', '300', '120']]);
    expect(dit(p)).toEqual([[2, 'deja', ''], [3, 'nouveau', ''], [4, 'deja', 'c\'est le numéro d\'une facture émise dans SkanFact']]);
    expect(net(plan([['N° facture', 'Client', 'Date', 'Montant TTC', 'Reste'], ['F-090', 'Pâtisserie du Lac', '02/05/2026', '300', '80,500']]).deja[0].motif)).toBe('ici il en reste 120,000, ton fichier dit 80,500 : corrige-la sur la fiche de Pâtisserie du Lac si besoin');
  });

  it('une échéance fausse ne bloque pas la facture : SkanFact la recalcule, et le dit', () => {
    const p = plan([['N°', 'Client', 'Date', 'Échéance', 'Total'], ['1', 'A', '10/12/2026', '01/12/2026', '10'], ['2', 'A', '10/12/2026', 'à réception', '10']]);
    expect(p.entre.map((l: Obj) => [l.vente.dueDate, net(l.motif)])).toEqual([['2027-01-09', 'son échéance (01/12/2026) est avant sa date : SkanFact met le 09/01/2027'], ['2027-01-09', '« à réception » n\'est pas une date : SkanFact met le 09/01/2027']]);
  });

  it('les écritures d\'ailleurs : dates en toutes lettres, montants à l\'anglaise, au débit ou au crédit, titres anglais', () => {
    const p = plan([['Invoice No.', 'Customer', 'Invoice date', 'Due date', 'Amount', 'Balance due'], ['INV-1', 'A', '16 octobre 2026', '2026-11-15 00:00:00', '1,250.000', '1,000.500'], ['INV-2', 'B', '2026/10/16', '45975', '900 D', '900 D'], ['INV-3', 'C', '1-déc-26', '', '50', '50 C']]);
    expect(p.champs).toEqual(['number', 'client', 'date', 'dueDate', 'ttc', 'reste']);
    expect(p.entre.map((l: Obj) => [l.vente.date, l.vente.dueDate, l.vente.ttc, l.vente.reste])).toEqual([['2026-10-16', '2026-11-15', 1250, 1000.5], ['2026-10-16', '2026-11-15', 900, 900]].map((x, i) => (i ? [x[0], '2026-11-15', 900, 900] : x)));
    expect(p.lignes[2].statut).toBe('faveur');
  });

  it('sans la ligne des titres, les colonnes se devinent, et se corrigent', () => {
    const rows = [['F-118', 'Hôtel Dar El Marsa', '16/10/2026', '15/11/2026', '1 200,500', '700,500'], ['F-119', 'Autre client', '20/10/2026', '19/11/2026', '833,000', '833,000']];
    const p = plan(rows);
    expect([p.ligneTitres, p.champs, p.total]).toEqual([0, ['number', 'client', 'date', 'dueDate', 'ttc', 'reste'], 1533.5]);
    // Une colonne remise à « Ignorer » : le reste devient tout le montant.
    expect(plan(rows, { champs: ['number', 'client', 'date', 'dueDate', 'ttc', ''] }).total).toBe(2033.5);
  });
});

describe('reprendre mes impayés : écrire, et défaire (1.390.497)', () => {
  it('les factures et les clients neufs entrent une fois ; recommencer ne double rien ; « Annuler » défait tout', () => {
    const d = dossier(), avant = JSON.stringify(d), crees = A.reprendre(d, plan(EXPORT, {}, d), false, T);
    expect([crees.ventes.length, crees.clients.length, d.clients.length]).toEqual([3, 1, 3]);
    const neuve = d.ventesAvant.find((v: Obj) => v.number === 'F-119');
    expect([d.clients.find((c: Obj) => c.id === neuve.clientId).name, neuve.importeLe, neuve.reste]).toEqual(['Restaurant La Goulette', T, 833]);
    expect(C.ventesAvantOuvertes(d, T).total).toBe(C.round3(1652.5 + 120));
    const encore = plan(EXPORT, {}, d);
    expect([encore.entre.length, encore.deja.length, encore.payees.length]).toEqual([0, 3, 1]);
    A.defaire(d, crees);
    expect(JSON.stringify(d)).toBe(avant);
  });
  it('les factures déjà payées n\'entrent que si on les veut, sans rien devoir', () => {
    const d = dossier(), crees = A.reprendre(d, plan(EXPORT, {}, d), true, T);
    expect(crees.ventes.length).toBe(4);
    expect(d.ventesAvant.find((v: Obj) => v.number === 'F-121')).toMatchObject({ paye: true, reste: 0, clientId: 'lac' });
  });
  it('défaire garde une facture encaissée entre-temps, et la fiche dont elle a besoin', () => {
    const d = dossier(), crees = A.reprendre(d, plan(EXPORT, {}, d), false, T), v = d.ventesAvant.find((x: Obj) => x.number === 'F-119');
    C.encaisserVenteAvant(d, v.id, { date: T, amount: 33, method: 'especes' }, T);
    A.defaire(d, crees);
    expect(d.ventesAvant.map((x: Obj) => x.number)).toEqual(['F-090', 'F-119']);
    expect(d.clients.map((c: Obj) => c.name)).toContain('Restaurant La Goulette');
  });
});

describe('reprendre mes impayés : les titres (1.390.497)', () => {
  it.each([
    ['N° facture', 'number'], ['Numéro', 'number'], ['Réf. pièce', 'number'], ['Invoice No.', 'number'], ['Code client', ''], ['N° client', ''], ['Client', 'client'], ['Nom du client', 'client'], ['Raison sociale', 'client'], ['Tiers', 'client'],
    ['Date', 'date'], ['Date facture', 'date'], ['Date d\'échéance', 'dueDate'], ['Échéance', 'dueDate'], ['Due date', 'dueDate'], ['Date de règlement', ''], ['Mode de paiement', ''], ['Jours de retard', ''], ['Montant', 'ttc'], ['Total', 'ttc'], ['Montant TTC', 'ttc'],
    ['Net à payer', 'ttc'], ['Montant HT', 'ht'], ['TVA', ''], ['Timbre', ''], ['Reste à payer', 'reste'], ['Reste dû', 'reste'], ['Solde', 'reste'], ['Solde au 31/12/2026', 'reste'], ['Montant dû', 'reste'], ['Montant impayé', 'reste'], ['Non réglé', 'reste'],
    ['Amount due', 'reste'], ['Déjà payé', 'paye'], ['Montant réglé', 'paye'], ['Acompte', 'paye'], ['Payée', 'paye'], ['Statut', 'statut'], ['Soldée', 'statut'], ['Objet', 'subject'], ['Matricule fiscal', 'matricule'], ['Téléphone', 'phone'], ['E-mail', 'email'],
    ['Devise', 'devise'], ['Fournisseur', ''], ['contact@darelmarsa.tn', ''], ['71 234 567', ''],
  ])('%s', (titre, attendu) => { expect((A.lireTitre(titre) || [''])[0]).toBe(attendu); });
});
