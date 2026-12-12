// 1.390.224 — le suivi des effets (essai C, Si Mokhtar : « il garde son carnet pour les chèques et les traites »).
// Le portefeuille dit si un effet est encore en main ou remis à la banque (le jour et le compte), et les effets échus depuis
// moins de trente jours, pas revenus impayés, forment la liste où un impayé se dit. Un rejet n'apparaît nulle part.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-11-03';
const co = (extra: Obj = {}) => ({ ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1, ...extra });
const ligne = (label: string, qty: number, unitPrice: number) => ({ label, qty, unitPrice, vatRate: 19 });
const base = (): Obj => ({
  company: co(), clients: [{ id: 'c1', name: 'Hôtel Amilcar' }, { id: 'c2', name: 'Café Ennour' }], suppliers: [{ id: 's1', name: 'Bois du Nord' }],
  accounts: [{ id: 'b1', name: 'BIAT', kind: 'banque', opening: 4321.765, openingDate: '2026-01-01', isDefault: true }],
  documents: [], purchases: [], movements: [], employees: [], payslips: [], recurring: [], fiscalFilings: [], socialFilings: [],
  fiscalDeadlines: C.DEFAULT_FISCAL_DEADLINES.map((r: Obj) => ({ ...r, active: false })),
});
const facture = (id: string, client: string, date: string, dueDate: string, prix: number, payments: Obj[] = []) =>
  ({ id, type: 'facture', status: 'envoyée', number: id.toUpperCase(), date, dueDate, clientId: client, currency: 'DT', issuedTs: 1, lines: [ligne('Prestation', 1, prix)], payments });

describe('le suivi des effets 1.390.224', () => {
  it('en main, remis, échu ou revenu impayé : chaque effet dans sa liste, avec son compte', () => {
    const d = base();
    d.accounts.push({ id: 'b2', name: 'Attijari', kind: 'banque', opening: 0, openingDate: '2026-01-01' });
    d.documents.push(
      facture('f1', 'c1', '2026-10-01', '2026-10-31', 500, [{ id: 'ch1', date: '2026-11-06', amount: 595, method: 'cheque', reference: '0042137', accountId: 'b2', effet: { recuLe: '2026-10-30', remisLe: '2026-11-02' } }]),
      facture('f2', 'c2', '2026-10-02', '2026-10-31', 321.123, [{ id: 'tr1', date: '2027-01-15', amount: 383.136, method: 'traite', reference: 'TR 1/3', effet: { recuLe: '2026-10-30' } }]),
      // Échue le 20/10 : comptée sur la banque à son échéance, elle peut revenir impayée.
      facture('f3', 'c1', '2026-09-01', '2026-09-30', 1000.001, [{ id: 'ch2', date: '2026-10-20', amount: 1190.001, method: 'cheque', accountId: 'b1', effet: { recuLe: '2026-09-28' } }]),
      // Échue puis revenue impayée : ni dans le portefeuille, ni dans les échus.
      facture('f4', 'c2', '2026-09-01', '2026-09-30', 200, [{ id: 'ch3', date: '2026-10-25', amount: 238, method: 'cheque', effet: { recuLe: '2026-10-01' } },
        { id: 'rj3', date: '2026-10-28', amount: -238, method: 'cheque', reference: 'Rejet', rejetDe: 'ch3' }]),
      // Échue il y a plus de trente jours : sortie de la liste.
      facture('f5', 'c2', '2026-08-01', '2026-08-31', 100, [{ id: 'ch4', date: '2026-10-03', amount: 119, method: 'cheque', effet: { recuLe: '2026-09-01' } }]),
    );
    const pf = C.portefeuilleEffets(d, d.company, JOUR);
    expect(pf.effets.map((x: Obj) => [x.id, x.remisLe, x.compte])).toEqual([['ch1', '2026-11-02', 'b2'], ['tr1', '', '']]);
    expect(pf.aRecevoir).toBe(978.136);
    expect(pf.echus.map((x: Obj) => [x.id, x.echeance, x.compte, x.montant])).toEqual([['ch2', '2026-10-20', 'b1', 1190.001]]);
    // La remise ne change pas le jour où l'argent arrive : le chèque remis arrive sur Attijari à son échéance, pas avant.
    expect(C.accountBalance(d, d.company, 'b2', '2026-11-06').balance).toBe(595);
    expect(C.accountBalance(d, d.company, 'b2', '2026-11-05').balance).toBe(0);
  });
});
