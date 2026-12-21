// (1.390.342, essai comptable T3) La reprise d'une créance ou d'une dette par une opération diverse se range sous SON tiers :
// une ligne 411 (ou 401) porte le client (ou le fournisseur) choisi, par son identifiant, comme une facture ou un règlement.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;

describe('une opération diverse sur le compte d\'un client ou d\'un fournisseur', () => {
  it('la ligne 411 garde le client choisi (nom et identifiant) ; la ligne 101, aucun tiers', () => {
    const data = { ...C.emptyData ? C.emptyData() : {}, company: { ...C.DEFAULT_COMPANY, currency: 'DT' }, clients: [{ id: 'c-oli', name: 'Clinique Les Oliviers' }], suppliers: [], documents: [], purchases: [],
      ecrituresOD: [{ id: 'od1', date: '2026-12-31', piece: 'OD-2026-001', label: 'Reprise du bilan', lignes: [
        { compte: '411', label: 'Créance 2026', debit: 2480.15, credit: 0, tiers: 'Clinique Les Oliviers', tiersId: 'c-oli' },
        { compte: '101', label: 'Capital', debit: 0, credit: 2480.15 }] }] };
    const lignes = C.journalEntries(data, data.company, { from: '2026-12-01', to: '2026-12-31' }).filter((l: Obj) => l.docId === 'od1');
    expect(lignes.map((l: Obj) => [l.account, l.debit, l.credit, l.tiers, l.tiersId || ''])).toEqual([
      ['411', 2480.15, 0, 'Clinique Les Oliviers', 'c-oli'], ['101', 0, 2480.15, '', '']]);
  });
});
