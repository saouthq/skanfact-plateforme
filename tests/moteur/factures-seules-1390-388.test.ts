// La facture qu'un contrat émet SEULE attend d'être envoyée (1.390.388, Y26) : le serveur la numérote à sa date, il ne
// l'envoie pas, et rien ne le disait — le client n'avait rien reçu et l'échéance courait. « À faire » la porte tant qu'aucun
// envoi, aucun paiement ni aucun avoir n'est passé par là.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  facturesSeulesAEnvoyer: (d: Obj, s: Obj, t?: string) => Obj[]; todoList: (d: Obj, s: Obj, t?: string) => { id: string; label: string; detail: string; count: number; route: string }[];
};
const societe = { name: 'Studio Kairos', currency: 'DT', stampFee: 1, matricule: '1234567A/A/M/000', address: 'Tunis', rib: '08001000000001234538' };
const T = '2026-12-23';
const facture = (id: string, plus: Obj = {}): Obj => ({ id, type: 'facture', number: 'FAC-2026-024', status: 'envoyée', date: '2026-12-01', dueDate: '2026-12-31', clientId: 'c1', recurringId: 'k1', applyStamp: false, withholdingRate: 0, discountRate: 0, currency: 'DT',
  payments: [], lines: [{ label: 'Maintenance', description: '', qty: 1, unit: 'mois', unitPrice: 420, vatRate: 19 }], ...plus });
const data = (documents: Obj[]) => ({ company: societe, clients: [{ id: 'c1', name: 'Olive & Co' }], documents, purchases: [], recurring: [], catalog: [] });
const lues = (documents: Obj[], t = T) => C.facturesSeulesAEnvoyer(data(documents), societe, t).map((d) => d.id);

describe('1.390.388 : une facture émise toute seule, à envoyer', () => {
  it('le contrat l\'a émise, personne ne l\'a envoyée : « À faire » la nomme et y mène', () => {
    const d = data([facture('contrat-k1-2026-12-01')]);
    expect(C.todoList(d, societe, T).find((x) => x.id === 'emises-seules')).toMatchObject({ count: 1, label: '1 facture émise toute seule, à envoyer', route: '#/doc/contrat-k1-2026-12-01',
      detail: 'FAC-2026-024 pour Olive & Co, émise le 01/12/2026 par son contrat : il ne l\'a pas encore reçue.' });
    const deux = data([facture('contrat-k1-2026-12-01'), facture('contrat-k2-2026-12-10', { number: 'FAC-2026-025', date: '2026-12-10', recurringId: 'k2' })]);
    expect(C.todoList(deux, societe, T).find((x) => x.id === 'emises-seules')).toMatchObject({ count: 2, label: '2 factures émises toutes seules, à envoyer', route: '#/doc/contrat-k1-2026-12-01' });
  });

  it('un envoi, un paiement, un avoir, « déjà remise » ou deux mois la retirent ; un brouillon et une facture émise à la main n\'y sont pas', () => {
    const id = 'contrat-k1-2026-12-01';
    expect(lues([facture(id)])).toEqual([id]);
    expect(lues([facture(id, { emails: [{ date: '2026-12-02', to: 'a@exemple.tn', kind: 'facture' }] })])).toEqual([]);
    expect(lues([facture(id, { payments: [{ id: 'p1', date: '2026-12-05', amount: 100, method: 'virement' }] })])).toEqual([]);
    expect(lues([facture(id, { remiseLe: '2026-12-02' })])).toEqual([]);
    expect(lues([facture(id, { status: 'annulée' })])).toEqual([]);
    expect(lues([facture(id), facture('a1', { type: 'avoir', number: 'AVO-2026-001', creditOf: id, recurringId: undefined, status: 'émis' })])).toEqual([]);
    expect(lues([facture(id, { number: '', status: 'brouillon' })])).toEqual([]);
    expect(lues([facture('f-7')])).toEqual([]);
    expect(lues([facture(id)], '2027-01-30')).toEqual([id]);
    expect(lues([facture(id)], '2027-01-31')).toEqual([]);
  });
});
