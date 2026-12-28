// La facture tirée d'un ticket (1.390.392 ; docs/caisse.md), au moteur de l'écran : deux dossiers JUMEAUX, l'un avec la facture, l'autre
// sans. Le chiffre d'affaires, la TVA, le stock, les clients, les relances et la caisse sont égaux au millime ; les seuls écarts permis
// sont écrits d'avance : le timbre, son encaissement, une ligne de journal, le prochain numéro. Et le défaut remis (la facture rangée
// parmi les pièces) compte bien la vente deux fois : les données discriminent.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Fonction = (...a: unknown[]) => unknown;
const C = ecranDeLaPlateforme('core.js') as Record<string, Fonction>;
const f = (nom: string): Fonction => { const g = C[nom]; if (typeof g !== 'function') throw new Error(`le moteur n'a pas ${nom}`); return g; };
const JOUR = '2026-12-23';
const co = { name: 'Maison Essai', currency: 'DT', stampFee: 1, activity: 'commerce' };

// Le ticket du 28/11 : quatre taux, des HT qui ne tombent pas juste, une remise de ligne, une remise globale. 72,103.
const LIGNES = [
  { itemId: 'i1', label: 'Biscuit', unit: 'u', qty: 3, unitPrice: 1.008403, vatRate: 19, nature: 'marchandises' },
  { itemId: 'i2', label: 'Jus', unit: 'u', qty: 2, unitPrice: 2.196262, vatRate: 7, discount: 5 },
  { itemId: 'i3', label: 'Ceinture', unit: 'u', qty: 1, unitPrice: 41.176471, vatRate: 19 },
  { itemId: 'i4', label: 'Pain', unit: 'u', qty: 4, unitPrice: 0.25, vatRate: 0 },
  { itemId: 'i5', label: 'Cahier', unit: 'u', qty: 7, unitPrice: 2.787611, vatRate: 13 },
];
const ticket = (id: string, date: string, plus: Obj = {}): Obj => ({ id, type: 'facture', ticket: true, prixTtc: true, number: `TIC-2026-${id}`, date, dueDate: date, clientId: '', lines: LIGNES, discountRate: 10, applyStamp: false, stampFee: 0,
  status: 'envoyée', withholdingRate: 0, currency: 'DT', caisse: { mode: 'especes' }, vendu: { caisse: 'k', par: 'Sami' }, payments: [
    { id: `${id}-1`, date, amount: 50, method: 'especes', accountId: 'k-caisse' }, { id: `${id}-2`, date, amount: 22.103, method: 'carte', accountId: 'k-banque' }], ...plus });
const factureDe = (id: string, number: string, t: Obj, plus: Obj = {}): Obj => ({ id, type: 'facture', number, date: JOUR, dueDate: '', status: 'envoyée', clientId: 'c1', client: { name: 'Hôtel Carthage', matricule: '1234567A/A/M/000', address: 'Tunis' },
  duTicket: { id: t.id, number: t.number, date: t.date, net: 72.103, reste: 0, paiements: [{ mode: 'especes', montant: 50, date: t.date }, { mode: 'carte', montant: 22.103, date: t.date }] },
  lines: t.lines, discountRate: t.discountRate, prixTtc: true, currency: 'DT', withholdingRate: 0, applyStamp: true, stampFee: 1, payments: [{ id: `timbre-${id}`, date: JOUR, amount: 1, method: 'especes', accountId: 'k-caisse' }], ...plus });

const t1 = ticket('001', '2026-11-28');
// Sur le compte de l'hôtel, un retour déjà fait, un ticket d'avant qui portait le tarif d'une facture.
const t2 = ticket('002', '2026-12-02', { clientId: 'c1', payments: [], caisse: { mode: 'compte', surCompte: 72.103, comptant: 0 }, dueDate: '2026-12-10' });
const t3 = ticket('003', '2026-12-03');
const t4 = ticket('004', '2026-12-04', { applyStamp: true, stampFee: 1, payments: [{ id: '004-1', date: '2026-12-04', amount: 73.103, method: 'especes', accountId: 'k-caisse' }] });
const avoir = { id: 'a3', type: 'avoir', number: 'AVO-2026-001', date: '2026-12-05', status: 'émis', clientId: '', creditOf: '003', creditOfNumber: 'TIC-2026-003', prixTtc: true, discountRate: 10, applyStamp: false, stampFee: 0, currency: 'DT', retourCaisse: { faitPar: 'Sami' },
  lines: [{ ...LIGNES[0], qty: 1, ligneTicket: 0 }, { ...LIGNES[1], qty: 1, ligneTicket: 1 }, { ...LIGNES[4], qty: 2, ligneTicket: 4 }], payments: [] };
const base = (): Obj => structuredClone({
  company: co, counters: {}, clients: [{ id: 'c1', name: 'Hôtel Carthage', matricule: '1234567A/A/M/000', address: 'Tunis', creditLimit: 500 }], suppliers: [],
  accounts: [{ id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: '2026-01-01' }, { id: 'k-banque', name: 'BIAT', kind: 'banque', opening: 0, openingDate: '2026-01-01', isDefault: true }],
  catalog: LIGNES.map((l) => ({ id: l.itemId, label: l.label, tracked: true, stockInitial: 100, unitPrice: l.unitPrice, vatRate: l.vatRate })),
  documents: [t1, t2, { ...t3, payments: [...(t3.payments as Obj[]), { id: '003-r', date: '2026-12-05', amount: -8.759, method: 'especes', accountId: 'k-caisse' }] }, t4, avoir,
    { id: 'f1', type: 'facture', number: 'FAC-2026-011', date: '2026-12-01', dueDate: '2026-12-31', status: 'envoyée', clientId: 'c1', lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }], discountRate: 0, applyStamp: true, stampFee: 1, withholdingRate: 0, currency: 'DT', payments: [] }],
  purchases: [], movements: [], payslips: [], employees: [], advances: [], stockAdjustments: [], recurring: [], projects: [], socialFilings: [] });
const avec = (): Obj => ({ ...base(), facturesDeTickets: [factureDe('x1', 'FAC-2026-012', t1), factureDe('x2', 'FAC-2026-013', t2, { duTicket: { id: '002', number: 'TIC-2026-002', date: '2026-12-02', net: 72.103, reste: 72.103, paiements: [] } }),
  factureDe('x3', 'FAC-2026-014', t3), factureDe('x4', 'FAC-2026-015', t4, { payments: [], duTicket: { id: '004', number: 'TIC-2026-004', date: '2026-12-04', net: 72.103, timbre: 1, timbreRepris: true, reste: 0, paiements: [] } })] });

const NOV = { from: '2026-11-01', to: '2026-11-30' }, DEC = { from: '2026-12-01', to: '2026-12-31' };
const r3 = (n: number) => Math.round(n * 1000) / 1000;
// Tout ce qui additionne des ventes, et ne doit rien voir de la facture.
const EGAUX: Record<string, (d: Obj) => unknown> = {
  'le chiffre d\'affaires de décembre': (d) => f('salesTotals')(d, co, DEC.from, DEC.to),
  'mois par mois': (d) => f('monthlySeries')(d, co, JOUR, 12), 'par mois': (d) => f('revenueByMonth')(d, co, '2026-01-01', '2026-12-31'),
  'les meilleurs clients': (d) => f('topClients')(d, co, '2026-01-01', '2026-12-31', 10), 'les meilleurs articles': (d) => f('topItems')(d, co, '2026-01-01', '2026-12-31', 10),
  'les ventes par canal': (d) => f('ventesParCanal')(d, co, '2026-01-01', '2026-12-31'), 'les clients qui bougent': (d) => f('clientMovement')(d, co, '2026-01-01', '2026-12-31', 90, JOUR),
  'la fiche du client': (d) => f('clientSummary')(d, co, 'c1'), 'son encours': (d) => f('encoursClient')(d, 'c1', co), 'la balance âgée': (d) => f('agedReceivables')(d, co, JOUR),
  'les impayés': (d) => f('overdueInvoices')(d, co, JOUR), 'qui paie bien': (d) => f('payerRanking')(d, co, 10),
  'le stock': (d) => LIGNES.map((l) => f('stockMovements')(d, l.itemId, '')), // (Hors ce que le tiroir contient : le timbre y est entré, c'est l'écart permis plus bas.)
  'le bilan de la caisse': (d) => ['2026-11-28', '2026-12-02', '2026-12-05', JOUR].map((j) => ({ ...(f('bilanCaisse')(d, co, j) as Obj), tiroir: null })),
  'les chiffres du comptoir': (d) => f('chiffresDuComptoir')(d, co, '2026-11-01', JOUR), 'la déclaration de novembre, champ pour champ': (d) => f('vatReturn')(d, co, NOV, 0),
};

describe('la facture d\'un ticket : deux dossiers jumeaux', () => {
  it.each(Object.keys(EGAUX))('%s : le même, au millime, avec et sans la facture', (nom) => {
    const lire = EGAUX[nom] as (d: Obj) => unknown;
    expect(lire(avec())).toEqual(lire(base()));
  });

  it('les seuls écarts permis : trois timbres neufs, leur encaissement, quatre lignes de journal, le prochain numéro', () => {
    const [a, b] = [avec(), base()];
    const tva = (d: Obj) => f('vatReturn')(d, co, DEC, 0) as { collected: number; stamps: number; toPay: number };
    expect([tva(a).collected, tva(a).toPay]).toEqual([tva(b).collected, tva(b).toPay]);
    // t1, t2, t3 : un timbre neuf chacun ; t4 le portait déjà.
    expect(r3(tva(a).stamps - tva(b).stamps)).toBe(3);
    const resultat = (d: Obj) => f('simpleResult')(d, co, DEC, JOUR) as Obj;
    expect(resultat(a).produits).toBe(resultat(b).produits);
    const solde = (d: Obj, k: string) => (f('accountBalance')(d, co, k, JOUR) as { balance: number }).balance;
    expect([r3(solde(a, 'k-caisse') - solde(b, 'k-caisse')), solde(a, 'k-banque') - solde(b, 'k-banque')]).toEqual([3, 0]);
    const journal = (d: Obj) => f('salesJournal')(d, co, DEC) as { number: string; ht: number; tva: number; timbre: number }[];
    const neuves = journal(a).filter((l) => !journal(b).some((m) => m.number === l.number));
    expect(neuves.map((l) => [l.number, l.ht, l.tva, l.timbre])).toEqual([['FAC-2026-012', 0, 0, 1], ['FAC-2026-013', 0, 0, 1], ['FAC-2026-014', 0, 0, 1], ['FAC-2026-015', 0, 0, 0]]);
    expect(journal(a).filter((l) => !neuves.includes(l) && !neuves.some((m) => m.number === l.number))).toEqual(journal(b));
    // Les écritures : le timbre et son encaissement ; le client est soldé, et porte la lettre de sa facture.
    const soldes = (d: Obj) => { const s: Record<string, number> = {}; for (const l of f('journalEntries')(d, co, DEC) as { account: string; debit: number; credit: number }[]) s[l.account] = r3((s[l.account] ?? 0) + l.debit - l.credit); return s; };
    // Le timbre dû attend au 4368 ; décembre fini, l'écriture de sa déclaration l'a passé au 4365 : le même argent.
    const du = (s: Record<string, number>) => { const { 4365: declare = 0, 4368: timbres = 0, ...reste } = s; return { ...reste, 4368: r3(declare + timbres) } as Record<string, number>; };
    const [sa, sb] = [du(soldes(a)), du(soldes(b))];
    expect(Object.fromEntries(Object.keys(sa).map((k) => [k, r3((sa[k] ?? 0) - (sb[k] ?? 0))]).filter(([, v]) => v !== 0))).toEqual({ 4368: -3, 54: 3 });
    const lettres = (f('journalEntries')(a, co, DEC) as { account: string; piece: string; lettre?: string }[]).filter((l) => l.account === '411' && l.piece === 'FAC-2026-012');
    expect(lettres.map((l) => l.lettre)).toEqual(['FAC-2026-012', 'FAC-2026-012']);
    expect((f('etatNumerotation')(b, 'facture', '2026') as Obj).prochaine).toBe('FAC-2026-012');
    expect((f('etatNumerotation')(a, 'facture', '2026') as Obj).prochaine).toBe('FAC-2026-016');
    expect(f('nextNumber')(a, 'facture', JOUR)).toBe('FAC-2026-016');
  });

  it('le défaut remis : rangée parmi les pièces, la vente compte une seconde fois', () => {
    const d = base(), t = (x: Obj) => f('salesTotals')(x, co, DEC.from, DEC.to) as { ht: number };
    const avant = t(d).ht;
    (d.documents as Obj[]).push(factureDe('x1', 'FAC-2026-012', t1));
    expect(r3(t(d).ht - avant)).toBe(61.999);
  });

  it('les sommes de la facture sont celles du ticket, taux par taux ; en prix TTC, ses colonnes tombent juste', () => {
    const ft = factureDe('x1', 'FAC-2026-012', t1);
    const t = f('computeTotals')(ft, co) as { netToPay: number; totalVAT: number; netHT: number; vatByRate: Record<string, { vat: number }>; lines: { ttc: number }[] };
    expect([t.netToPay, t.netHT, t.totalVAT]).toEqual([73.103, 61.999, 10.104]);
    expect([7, 13, 19].map((x) => t.vatByRate[x]?.vat)).toEqual([0.263, 2.283, 7.558]);
    expect(r3(t.lines.reduce((s, l) => s + l.ttc, 0))).toBe(80.115);
    expect((f('computeTotals')({ ...ft, prixTtc: undefined }, co) as { netToPay: number }).netToPay).not.toBe(73.103);
  });

  // Ce qui sort de l'imprimante : ce que le client et son comptable liront, sans l'écran.
  const imprime = (h: unknown) => String(h).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
  const papier = (d: Obj, societe: Obj = co) => imprime(f('documentHtml')(d, null, societe, {}));
  it('imprimée : les lignes s\'additionnent, le total moins ce qui est réglé fait zéro, et le client retrouve ce qu\'il a payé', () => {
    const p = papier(factureDe('x1', 'FAC-2026-012', t1, { duTicket: { id: '001', number: 'TIC-2026-001', date: '2026-11-28', net: 72.203, timbre: 0.1, reste: 0, paiements: [{ mode: 'especes', montant: 50, date: '2026-11-28' }, { mode: 'carte', montant: 22.203, date: '2026-11-28' }] } }), { ...co, bank: 'BIAT', rib: '08000000000000000000' });
    // 50,000 + 22,203 = 72,203 : la vente (72,103) et le timbre du ticket (0,100), dit en clair.
    expect(p).toContain('Vente du 28/11/2026 ticket TIC-2026-001 Facturé à Hôtel Carthage');
    expect(p).toContain('Biscuit 3 u 1,0084 — 19 % 1,200 3,600');
    expect(p).toContain('Règlement Espèces, le 28/11/2026 50,000 Carte, le 28/11/2026 22,203 Timbre du ticket (0,100) réglé au comptoir. Total des articles, TTC 80,115 Remise 10 % − 8,012 Total TTC 72,103 dont HT 61,999');
    expect(p).toContain('Timbre fiscal 1,000 Total de la facture 73,103 DT Déjà réglé le 28/11/2026 (espèces, carte) − 72,103 Timbre réglé le 23/12/2026 (espèces) − 1,000 Reste à payer 0,000');
    // Payée : aucun compte bancaire à qui verser.
    expect(p).not.toContain('08000000000000000000');
  });

  it('sur le compte du client : la facture dit ce qui reste dû et où le verser, jamais « réglé »', () => {
    const p = papier(factureDe('x2', 'FAC-2026-013', t2, { duTicket: { id: '002', number: 'TIC-2026-002', date: '2026-12-02', net: 72.103, reste: 72.103, paiements: [] } }), { ...co, bank: 'BIAT', rib: '08000000000000000000' });
    expect(p).toContain('Sur le compte du client 72,103 Banque BIAT');
    expect(p).toContain('Total de la facture 73,103 DT Timbre réglé le 23/12/2026 (espèces) − 1,000 Reste à payer 72,103');
    expect(p).not.toContain('Déjà réglé');
  });

  it('l\'avoir d\'un ticket facturé cite sa facture et porte son client ; sans facture, il cite la vente du ticket', () => {
    const p = papier({ ...avoir, factureDuTicket: { id: 'x3', number: 'FAC-2026-014', date: JOUR, client: { name: 'Hôtel Carthage', matricule: '1234567A/A/M/000' } } });
    expect(p).toContain('Facture FAC-2026-014 ticket TIC-2026-003');
    expect(p).toContain('Hôtel Carthage');
    expect(p).toContain('Cet avoir vient en déduction de la facture FAC-2026-014 (ticket TIC-2026-003)');
    const seul = papier(avoir);
    expect(seul).toContain('Cet avoir vient en déduction de la vente du ticket TIC-2026-003');
    expect(seul).not.toMatch(/facture TIC-/i);
  });

  it('un ticket ne s\'imprime jamais « Facture » ; sa bande nomme la facture qui en est tirée', () => {
    const p = papier(t1);
    expect(p).toMatch(/^ ?Ticket TIC-2026-001 /);
    expect(p).not.toMatch(/facture TIC-|présente facture/i);
    const bande = (plus: Obj) => imprime(f('ticketHtml')(t1, co, plus));
    expect(bande({ facture: factureDe('x1', 'FAC-2026-012', t1) })).toMatch(/Facturé : FAC-2026-012 ?, le 23\/12\/2026/);
    expect(bande({})).not.toContain('Facturé');
  });

  it('la relance d\'un ticket à crédit dit le numéro de sa facture, comme le relevé de compte (1.390.396)', () => {
    const d = avec(), un = (kind: string, data: Obj) => { const m = f('emailFor')(kind, t2, { name: 'Hôtel Carthage', email: 'a@b.tn' }, co, undefined, data) as { subject: string; body: string }; return `${m.subject}\n${m.body}`; };
    expect(un('relance1', d)).toContain('FAC-2026-013 (ticket TIC-2026-002)');
    expect(un('relance1', base())).toContain('TIC-2026-002');
    expect(un('relance1', base())).not.toContain('(ticket');
    const groupe = (data: Obj) => (f('relanceGroupee')([{ doc: t2, remaining: 72.103, daysLate: 13, reminders: [] }], { name: 'Hôtel Carthage' }, co, 1, data) as { body: string }).body;
    expect(groupe(d)).toContain('- FAC-2026-013 (ticket TIC-2026-002) du 02/12/2026');
    expect(groupe(base())).toContain('- TIC-2026-002 du 02/12/2026');
  });

  it('elle ne réclame rien : ce qui reste dû vit sur le ticket', () => {
    const lire = (d: Obj) => { const b = f('invoiceBalance')(d, avec(), co) as { paid: number; remaining: number }; return [b.paid, b.remaining]; };
    expect(lire(factureDe('x1', 'FAC-2026-012', t1))).toEqual([73.103, 0]);
    expect(lire(t2)).toEqual([0, 72.103]);
  });

  it('qui lit la liste à part : ces fonctions du moteur, et aucune autre (un lecteur neuf se décide)', () => {
    const src = ['core-1.js', 'core-2.js'].map((x) => fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/moteur', x), 'utf8')).join('\n');
    let dans = '';
    const lecteurs = new Set<string>();
    for (const l of src.split('\n')) {
      const m = /^ {2}(?:async )?function (\w+)|^ {2}const (\w+) = /.exec(l);
      if (m) dans = m[1] ?? m[2] ?? '';
      const code = l.replace(/(^|\s)\/\/.*$/, '');
      if (/facturesDeTickets\s*\(|\.facturesDeTickets\b|factureDuTicket\(|pieceParId\(/.test(code)) lecteurs.add(dans);
    }
    expect([...lecteurs].sort()).toEqual(LECTEURS);
  });
});
// `porteursDesMouvements` (1.390.396) : le pointage sur le relevé retrouve le règlement d'une telle facture (son timbre encaissé).
// `numerosManquants` (1.390.460) : le numéro pris par une telle facture n'est pas un trou dans la suite du mois.
const LECTEURS = ['cashMovements', 'etatNumerotation', 'factureDuTicket', 'facturesDeTickets', 'journalEntriesCalcul', 'nextNumber', 'numerosManquants', 'numeroPourLeClient', 'paymentsJournal', 'pieceParId', 'porteursDesMouvements', 'premiereNumerotation', 'salesJournal'].sort();
