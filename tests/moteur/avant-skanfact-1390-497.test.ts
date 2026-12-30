// Ce qu'un client doit depuis avant SkanFact compte partout où l'on dit ce qu'il doit (1.390.497 ; constats 171 et 172 des vidéos). Une facture reprise du départ
// n'était lue que par la page Relances : la liste des clients la disait à zéro (« Te doivent 0 »), l'accueil écrivait « On te doit 0,000 », le relevé envoyé au client
// l'oubliait. Une entreprise de trois clients, comptée à la main au 30/12/2026.

import { describe, expect, it } from 'vitest';
import { demo as demoV10, ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const demo = demoV10 as unknown as Obj;
const T = '2026-12-30';
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1, paymentTermsDays: 30 };
const net = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');

// Fatma ne doit que d'avant (1 200,500 échus depuis 45 jours). Le Café du Port doit des deux côtés : 595,000 + 1 (échue le 20/12) et 342,375 restant sur 842,375
// (échue le 21/11). L'Hôtel La Dune : d'avant aussi, à échoir le 03/01.
const facture = (id: string, client: string, prix: number, date: string, dueDate: string, plus: Obj = {}) => ({ id, type: 'facture', number: `FAC-2026-${id}`, status: 'envoyée', date, dueDate, clientId: client,
  currency: 'DT', stampFee: 1, payments: [], lines: [{ label: 'Torréfaction', qty: 1, unitPrice: prix, vatRate: 19 }], ...plus });
const dossier = (plus: Obj = {}): Obj => ({
  company: co, catalog: [], purchases: [], movements: [], employees: [], payslips: [], accounts: [{ id: 'b', kind: 'banque', name: 'Banque', isDefault: true, opening: 1000, openingDate: '2026-01-01' }],
  clients: [{ id: 'fatma', name: 'Fatma Ben Salah' }, { id: 'port', name: 'Café du Port' }, { id: 'dune', name: 'Hôtel La Dune' }, { id: 'neuf', name: 'Épicerie Nour' }],
  documents: [facture('001', 'port', 500, '2026-11-20', '2026-12-20'), facture('002', 'dune', 100, '2026-12-01', '2027-02-15')],
  ventesAvant: [
    { id: 'va1', number: 'F-118', date: '2026-10-16', dueDate: '2026-11-15', clientId: 'fatma', ttc: 1200.5, ht: null, reste: 1200.5, payments: [] },
    { id: 'va2', number: 'F-122', date: '2026-10-22', dueDate: '2026-11-21', clientId: 'port', ttc: 842.375, ht: 707.038, reste: 342.375, payments: [{ id: 'r1', date: '2026-12-10', amount: 300, method: 'especes' }] },
    { id: 'va3', number: 'F-131', date: '2026-12-04', dueDate: '2027-01-03', clientId: 'dune', ttc: 75.5, reste: 75.5, payments: [] },
    { id: 'va4', number: 'F-090', date: '2026-02-01', dueDate: '2026-03-03', clientId: 'dune', ttc: 640, reste: 0, paye: true, payments: [] },
  ], ...plus });

describe('ce qu\'un client doit depuis avant SkanFact (1.390.497)', () => {
  it('le compte d\'un client l\'additionne à ses factures d\'ici, et le dit à part', () => {
    const d = dossier(), lire = (id: string) => { const s = C.clientSummary(d, co, id); return [s.due, s.net, s.avant, s.avantCount, s.count, s.first, s.last]; };
    expect(lire('fatma')).toEqual([1200.5, 1200.5, 1200.5, 1, 0, '2026-10-16', '']);
    expect(lire('port')).toEqual([938.375, 938.375, 342.375, 1, 1, '2026-10-22', '2026-11-20']);
    // F-090, déjà payée : elle a son passé, elle ne doit rien.
    expect(lire('dune')).toEqual([195.5, 195.5, 75.5, 2, 1, '2026-02-01', '2026-12-01']);
    expect(lire('neuf')).toEqual([0, 0, 0, 0, 0, '', '']);
  });

  it('« À faire », les retards et les relances comptent les mêmes factures', () => {
    const d = dossier(), l = C.retardsClients(d, co, T);
    expect(l.map((x: Obj) => [x.doc.number, x.daysLate, x.remaining, !!x.avant])).toEqual([['F-118', 45, 1200.5, true], ['F-122', 39, 342.375, true], ['FAC-2026-001', 10, 596, false]]);
    const ligne = C.todoList(d, co, T).find((x: Obj) => x.id === 'retards');
    expect([ligne.label, ligne.count, ligne.amount, ligne.route]).toEqual(['3 factures en retard', 3, 2138.875, '#/relances']);
    expect(net(ligne.detail)).toContain('plus ancienne : 45 jours de retard');
    // Reportée ou contestée, une facture d'avant suit la même règle que les autres.
    const r = dossier(); r.ventesAvant[0].remindAfter = '2027-01-10'; r.ventesAvant[1].litige = { note: 'Il dit l\'avoir payée', depuis: '2026-12-01' };
    const a = C.todoList(r, co, T).find((x: Obj) => x.id === 'retards');
    expect([a.label, a.count, a.amount]).toEqual(['1 facture en retard à relancer', 1, 596]);
    expect(net(a.detail)).toContain('1 autre en retard, relance reportée · 1 autre contestée par le client');
  });

  it('la balance âgée des Statistiques les range par retard, et son total est ce que doivent les clients', () => {
    const a = C.agedReceivables(dossier(), co, T);
    expect(a.buckets.map((b: Obj) => [b.count, b.amount])).toEqual([[2, 195.5], [1, 596], [2, 1542.875], [0, 0], [0, 0]]);
    expect(a.total).toBe(2334.375);
  });

  it('le relevé de compte porte tout ce qu\'il doit, et ce qui restait dû à une date passée', () => {
    const r = C.releveClient(dossier(), 'port', co, { date: T });
    expect(r.lignes.map((l: Obj) => [l.number, l.date, l.montant, l.regle, l.reste, l.retard])).toEqual([['F-122', '2026-10-22', 842.375, 500, 342.375, 39], ['FAC-2026-001', '2026-11-20', 596, 0, 596, 10]]);
    expect([r.montant, r.regle, r.total, r.echu, r.plusAncien]).toEqual([1438.375, 500, 938.375, 938.375, 39]);
    // Au 1er décembre, les 300 reçus le 10 n'y étaient pas ; la facture d'ici n'était pas échue. Avant la facture, rien.
    const debut = C.releveClient(dossier(), 'port', co, { date: '2026-12-01' });
    expect(debut.lignes.map((l: Obj) => [l.number, l.reste, l.retard])).toEqual([['F-122', 642.375, 10], ['FAC-2026-001', 596, 0]]);
    expect(C.releveClient(dossier(), 'port', co, { date: '2026-10-01' }).lignes).toEqual([]);
    const html = net(C.releveHtml(r, co));
    expect(html).toContain('F-122');
    expect(html).toContain('938,375');
  });

  it('un client en euros qui doit aussi en dinars reçoit son relevé en dinars', () => {
    const d = dossier();
    d.documents.push(facture('003', 'fatma', 100, '2026-12-02', '2027-01-02', { currency: 'EUR', exchangeRate: 3.4, applyStamp: false }));
    const r = C.releveClient(d, 'fatma', co, { date: T, natif: true });
    expect([r.currency, r.total]).toEqual(['DT', C.round3(1200.5 + 119 * 3.4)]);
    expect(net(r.lignes[1].origine)).toMatch(/^119,00/);
    const seule = { ...d, ventesAvant: [] };
    expect(C.releveClient(seule, 'fatma', co, { date: T, natif: true }).currency).toBe('EUR');
  });

  it('la prévision de trésorerie les attend à leur échéance, et la vue prudente retire les échues', () => {
    const entrees = (o?: Obj) => C.cashForecast(dossier(), co, 60, T, o).events.filter((e: Obj) => e.kind === 'client').map((e: Obj) => [e.label, e.date, e.amount, e.late, e.avant === true ? e.clientId : e.id]);
    expect(entrees().sort()).toEqual([['F-118 — Fatma Ben Salah', T, 1200.5, true, 'fatma'], ['F-122 — Café du Port', T, 342.375, true, 'port'], ['F-131 — Hôtel La Dune', '2027-01-03', 75.5, false, 'dune'],
      ['FAC-2026-001 — Café du Port', T, 596, true, '001'], ['FAC-2026-002 — Hôtel La Dune', '2027-02-15', 120, false, '002']]);
    expect(entrees({ prudent: true }).map((e: unknown[]) => e[0]).sort()).toEqual(['F-131 — Hôtel La Dune', 'FAC-2026-002 — Hôtel La Dune']);
    const f = C.cashForecast(dossier(), co, 30, T);
    expect(C.round3(f.late.clients.reduce((s: number, e: Obj) => s + e.amount, 0))).toBe(2138.875);
  });

  it('une facture d\'avant qui arrive à échéance s\'annonce, comme une d\'ici', () => {
    const d = dossier();
    expect(C.bientotEchues(d, co, T).map((x: Obj) => [x.number, x.dueDate, !!x.avant])).toEqual([['F-131', '2027-01-03', true]]);
    expect(C.facturesAVenir(d, co, T).map((x: Obj) => [x.doc.number, x.remaining, x.dueDate])).toEqual([['F-131', 75.5, '2027-01-03'], ['FAC-2026-002', 120, '2027-02-15']]);
    expect(C.todoList(d, co, T).find((x: Obj) => x.id === 'echeances').label).toBe('1 facture à échéance cette semaine');
  });

  it('l\'état des impayés du comptable les porte, avec un hors taxes seulement quand on le connaît', () => {
    const e = C.etatDesImpayes(dossier(), co, T);
    expect(e.lignes.map((l: Obj) => [l.numero, l.client, l.retard, l.resteTTC, l.resteHT, l.avant === true])).toEqual([
      ['F-118', 'Fatma Ben Salah', 45, 1200.5, null, true], ['F-122', 'Café du Port', 39, 342.375, 287.369, true], ['FAC-2026-001', 'Café du Port', 10, 596, 500, false]]);
    expect(e.total).toBe(2138.875);
    // Au tableur du comptable, un montant que personne ne connaît laisse sa case vide ; un vrai zéro s'écrit.
    expect(C.toCsv([{ ttc: 0, ht: null }], [{ key: 'ttc', label: 'TTC', type: 'money' }, { key: 'ht', label: 'HT', type: 'money' }]).split('\r\n')[1]).toBe('0,000;');
    // Le livre du cabinet ne parle que des factures d'ici : un numéro d'avant qui lui ressemble ne s'y confond pas.
    expect(C.etatDesImpayes(dossier(), co, T, { 'F-118': { montant: 1200.5 } }).lignes[0].numero).toBe('F-118');
  });

  it('payée en partie, la relance dit ce qui reste et ce que la facture vaut', () => {
    const d = dossier(), l = C.relancesAvant(d, T).filter((x: Obj) => x.doc.clientId === 'port');
    expect(net(C.relanceGroupee(l, d.clients[1], co, 1, d).body)).toContain('- F-122 du 22/10/2026, échue le 21/11/2026 : il reste 342,375 DT sur 842,375 DT (39 jours de retard)');
  });

  it('son règlement au compte 411 ne passe pas pour une somme due au client', () => {
    // 596 et 120 d'ici ; les 300 reçus sur F-122 sont au crédit du 411, sans que F-122 y soit au débit.
    expect(C.compteClients(dossier(), co)).toEqual({ ouvert: 716, retenue: 0, enLeurFaveur: 0, ecart: 0, solde: 716 });
    const d = dossier(); d.documents[0].withholdingRate = 1; d.documents[0].lines[0].unitPrice = 2000;
    const c = C.compteClients(d, co);
    expect([c.retenue, c.enLeurFaveur, c.ecart]).toEqual([23.8, 0, 23.8]);
  });

  it('sur l\'exemple de cinq ans, la liste des clients, les relevés, la balance âgée et l\'accueil disent la même somme', () => {
    const d = demo.buildDemoData({ ...C.DEFAULT_COMPANY }, '2026-09-28'), t = '2026-09-28', societe = d.company;
    d.ventesAvant = d.clients.slice(0, 9).flatMap((c: Obj, i: number) => [
      { id: `a${i}`, number: `ANC-${i}`, date: '2025-02-0' + (i + 1), dueDate: i % 3 ? '2025-03-1' + i : '', clientId: c.id, ttc: 1000 + i * 111.111, reste: C.round3(400 + i * 37.373), payments: [] },
      { id: `b${i}`, number: `ANC-9${i}`, date: '2026-08-15', dueDate: '2026-10-1' + i, clientId: c.id, ttc: 88.8, reste: i % 2 ? 88.8 : 0, payments: [] }]);
    const parClient = d.clients.map((c: Obj) => C.clientSummary(d, societe, c.id)), somme = (l: number[]) => C.round3(l.reduce((a, b) => a + b, 0));
    const dus = somme(parClient.map((s: Obj) => s.due)), nets = somme(parClient.map((s: Obj) => s.net));
    expect(C.ventesAvantOuvertes(d, t).total).toBeGreaterThan(4000);
    expect(C.agedReceivables(d, societe, t).total).toBe(dus);
    expect(somme(d.clients.map((c: Obj) => C.releveClient(d, c.id, societe, {}).total))).toBe(nets);
    expect(somme(parClient.map((s: Obj) => s.avant))).toBe(C.ventesAvantOuvertes(d, t).total);
  });
});

describe('corriger ou retirer une facture d\'avant (1.390.497)', () => {
  const f = (plus: Obj) => ({ number: 'F-118', date: '2026-10-16', dueDate: '2026-11-15', ttc: 1200.5, reste: 1200.5, subject: '', ...plus });
  it('une faute de frappe se corrige ; « Annuler » rend la facture telle qu\'elle était', () => {
    const d = dossier();
    const r = C.modifierVenteAvant(d, 'va1', f({ number: 'F-181', ttc: 1250, reste: 1000, dueDate: '2026-12-01', subject: 'Café en grains' }), T);
    expect([r.vente.number, r.vente.ttc, r.vente.reste, r.vente.paye, r.vente.dueDate, r.vente.subject]).toEqual(['F-181', 1250, 1000, false, '2026-12-01', 'Café en grains']);
    expect(d.ventesAvant[0]).toBe(r.vente);
    expect([r.avant.number, r.avant.reste, r.avant.dueDate]).toEqual(['F-118', 1200.5, '2026-11-15']);
    // Importée « payée » par erreur : ce qui reste la rend due.
    const p = C.modifierVenteAvant(d, 'va4', { number: 'F-090', date: '2026-02-01', dueDate: '', ttc: 640, reste: 640 }, T);
    expect([p.vente.paye, p.vente.payeLe, p.vente.reste]).toEqual([false, '', 640]);
    // Et rien ne reste : elle est payée.
    expect(C.modifierVenteAvant(d, 'va1', f({ number: 'F-181', ttc: 1250, reste: 0 }), T).vente.paye).toBe(true);
  });
  it('un montant corrigé emporte le hors taxes de l\'ancien fichier ; le même montant le garde', () => {
    const d = dossier(), meme = { number: 'F-122', date: '2026-10-22', dueDate: '2026-11-21', ttc: 842.375, reste: 342.375 };
    expect(C.modifierVenteAvant(d, 'va2', { ...meme, subject: 'Livraison' }, T).vente.ht).toBe(707.038);
    expect(C.modifierVenteAvant(d, 'va2', { ...meme, ttc: 900 }, T).vente.ht).toBe(null);
  });
  it('les mêmes refus qu\'à la saisie, et ceux que ses règlements imposent', () => {
    const d = dossier(), g = (plus: Obj) => { const r = C.modifierVenteAvant(d, 'va2', { number: 'F-122', date: '2026-10-22', dueDate: '2026-11-21', ttc: 842.375, reste: 342.375, ...plus }, T); return [r.champ, net(r.refus)]; };
    expect(g({ number: '' })[0]).toBe('number');
    expect(g({ number: 'FAC-2026-001' })).toEqual(['number', 'FAC-2026-001 est le numéro d\'une facture émise dans SkanFact : celle-là se suit déjà.']);
    // 300 déjà reçus ici : 842,375 − 300 = 542,375 au plus.
    expect(g({ reste: 542.376 })).toEqual(['reste', 'Tu as déjà reçu 300,000 sur cette facture : il ne peut pas en rester plus de 542,375.']);
    expect(g({ reste: 542.375 })[1]).toBe('undefined');
    expect(g({ date: '2026-12-11', dueDate: '' })).toEqual(['date', 'Un règlement de cette facture est noté le 10/12/2026 : sa date ne peut pas être après.']);
    expect(C.modifierVenteAvant(d, 'inconnue', {}, T).refus).toBe('Cette facture d\'avant n\'existe plus.');
    // Le numéro d'une AUTRE facture d'avant du même client se refuse ; le sien, non.
    d.ventesAvant.push({ id: 'va9', number: 'F-200', date: '2026-01-01', clientId: 'port', ttc: 10, reste: 10, payments: [] });
    expect(net(C.modifierVenteAvant(d, 'va9', { number: 'f-122', date: '2026-01-01', ttc: 10, reste: 10 }, T).refus)).toBe('La facture f-122 de Café du Port est déjà là, parmi ses factures d\'avant SkanFact.');
  });
  it('entrée par erreur, elle se retire ; avec de l\'argent noté dessus, non', () => {
    const d = dossier();
    expect(C.retirerVenteAvant(d, 'va2')).toEqual({ refus: 'Un règlement est noté sur F-122 : retire-le d\'abord.' });
    expect(C.retirerVenteAvant(d, 'va1').vente.number).toBe('F-118');
    expect(d.ventesAvant.map((v: Obj) => v.id)).toEqual(['va2', 'va3', 'va4']);
    C.annulerEncaissementVenteAvant(d, 'va2', 'r1');
    expect([d.ventesAvant[0].reste, C.retirerVenteAvant(d, 'va2').vente.number]).toEqual([642.375, 'F-122']);
  });
});
