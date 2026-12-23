// 1.390.389 — Le client de passage garde son nom partout (essai du plombier, M27) : « M. Slim Gargouri », facturé sans fiche,
// avait une case VIDE dans le journal des ventes et dans les encaissements, un tiret dans les relances, et devenait « Vente au
// comptoir » dans les statistiques. Une seule règle les nomme tous (`nomClientDe`).
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, name: 'Plomberie Trabelsi', currency: 'DT' };
const piece = (id: string, type: string, clientId: string, ht: number, extra: Obj = {}): Obj => ({
  id, type, date: '2026-04-02', dueDate: '2026-04-02', number: id.toUpperCase(), status: type === 'avoir' ? 'émis' : 'envoyée', clientId, applyStamp: false, discountRate: 0, withholdingRate: 0, payments: [],
  lines: [{ label: 'Dépannage', qty: 1, unitPrice: ht, vatRate: 19 }], ...extra });
const regle = (id: string, amount: number) => ({ payments: [{ id, date: '2026-04-03', amount, method: 'especes', accountId: 'caisse' }] });
const dossier = (): Obj => ({
  company: co, clients: [{ id: 'c1', name: 'Rafika Khelil' }], suppliers: [], catalog: [], purchases: [], accounts: [{ id: 'caisse', name: 'Caisse', type: 'caisse' }],
  documents: [
    piece('f1', 'facture', '', 100, { passage: { nom: 'M. Slim Gargouri', matricule: '' }, ...regle('p1', 60) }),
    piece('f2', 'facture', '', 50, { passage: { nom: ' m. slim gargouri', matricule: '' } }),
    piece('f3', 'facture', '', 30, { passage: { nom: 'Mme Leïla', matricule: '' } }),
    piece('f4', 'facture', '', 20, { passage: { nom: '', matricule: '' } }),
    piece('a1', 'avoir', '', 10, { creditOf: 'f1' }),
    piece('t1', 'facture', '', 15, { ticket: true, ...regle('p2', 17.85) }),
    piece('t2', 'avoir', '', 5, { creditOf: 't1' }),
    piece('c1f', 'facture', 'c1', 80),
  ],
});

describe('le client de passage, partout sous son nom', () => {
  it('le journal des ventes, les encaissements et la trésorerie le nomment, l\'avoir qui le corrige aussi', () => {
    const d = dossier();
    expect(Object.fromEntries((C.salesJournal(d, co, {}) as Obj[]).map((x) => [x.id, x.client]))).toEqual({
      f1: 'M. Slim Gargouri', f2: 'm. slim gargouri', f3: 'Mme Leïla', f4: 'Client de passage', a1: 'M. Slim Gargouri', t1: 'Vente au comptoir', t2: 'Vente au comptoir', c1f: 'Rafika Khelil' });
    expect((C.paymentsJournal(d, co, {}) as Obj[]).map((x) => x.client).sort()).toEqual(['M. Slim Gargouri', 'Vente au comptoir']);
    expect((C.cashMovements(d, co, {}) as Obj[]).filter((x) => x.source === 'vente').map((x) => x.party).sort()).toEqual(['M. Slim Gargouri', 'Vente au comptoir']);
  });

  it('les statistiques le classent sous son nom, ses factures ensemble, à part du comptoir', () => {
    expect((C.topClients(dossier(), co, '2026-01-01', '2026-12-31', 8) as Obj[]).map((x) => [x.name, x.clientId, x.ht])).toEqual([
      ['M. Slim Gargouri', '', 140], ['Rafika Khelil', 'c1', 80], ['Mme Leïla', '', 30], ['Client de passage', '', 20], ['Vente au comptoir', '', 10]]);
  });

  it('les relances par client ne mêlent pas deux clients de passage', () => {
    const d = dossier();
    const groupes = C.relancesParClient(C.overdueInvoices(d, co, '2026-06-01'), co) as Obj[];
    expect(groupes.map((g) => (g.factures as Obj[]).map((x) => (x.doc as Obj).id).sort().join('+')).sort()).toEqual(['c1f', 'f1+f2', 'f3', 'f4']);
  });
});
