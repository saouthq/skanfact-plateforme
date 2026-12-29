// La date promise au client (1.390.405 ; docs/livraisons.md, B7). Une commande reçue porte le jour où le client attend sa
// marchandise ; passé ce jour, tant qu'il reste de quoi livrer, « À faire » le dit et nomme la plus ancienne. Le bon de commande
// l'imprime. L'exemple est celui du plan : 100 sacs promis le 21/12, le 24 au matin rien n'est parti.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Ligne = { id: string; level: string; label: string; detail: string; count: number; route: string };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  commandesClientsEnRetard: (d: Obj, jour: string) => { id: string }[];
  todoList: (d: Obj, co: Obj, jour: string) => Ligne[];
  documentHtml: (doc: Obj, client: Obj, co: Obj) => string;
  migrateData: (d: Obj) => Obj;
};

const JOUR = '2026-12-24';
const co: Obj = { name: 'Essai', currency: 'DT', regime: 'reel' };
const sac = (qty: number, plus: Obj = {}) => ({ label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice: 21, vatRate: 19, ...plus });
const piece = (id: string, type: string, status: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type, status, number: status === 'brouillon' ? '' : id.toUpperCase(), date: '2026-12-10', clientId: 'cap', createdAt: 1, lines, discountRate: 0, withholdingRate: 0, payments: [], ...plus });
const cde = (id: string, dueDate: string, plus: Obj = {}) => piece(id, 'commande', 'reçue', [sac(100)], { dueDate, ...plus });
const bon = (qty: number, commande: string, status = 'émis') => piece(`bl-${commande}`, 'livraison', status, [sac(qty, { ligneCommande: 0 })], { fromDocId: commande, fromDocType: 'commande' });
const dossier = (...documents: Obj[]): Obj => C.migrateData({ company: co, clients: [{ id: 'cap', name: 'Matériaux du Cap' }, { id: 'zar', name: 'Quincaillerie Zarrouk' }], documents });
const retards = (...documents: Obj[]) => C.commandesClientsEnRetard(dossier(...documents), JOUR).map((x) => x.id);
const aFaire = (...documents: Obj[]) => C.todoList(dossier(...documents), co, JOUR).find((x) => x.id === 'commandes-a-livrer');

describe('la date promise au client', () => {
  it('passée, une commande qui n\'est pas partie est en retard ; le jour même, pas encore', () => {
    expect(retards(cde('bc1', '2026-12-21'))).toEqual(['bc1']);
    expect(retards(cde('bc1', '2026-12-23'), cde('bc2', JOUR), cde('bc3', '2026-12-25'), cde('bc4', ''))).toEqual(['bc1']);
  });

  it('livrée en partie elle l\'est encore, livrée en entier plus du tout ; un bon en préparation ne livre rien', () => {
    expect(retards(cde('bc1', '2026-12-21'), bon(40, 'bc1'))).toEqual(['bc1']);
    expect(retards(cde('bc1', '2026-12-21'), bon(100, 'bc1'))).toEqual([]);
    expect(retards(cde('bc1', '2026-12-21'), bon(100, 'bc1', 'brouillon'))).toEqual(['bc1']);
  });

  it('en brouillon, livrée à la main ou annulée, elle n\'est pas suivie ; la date d\'un devis n\'est pas une promesse', () => {
    expect(retards(...['brouillon', 'livrée', 'annulée'].map((status, i) => cde(`bc${i}`, '2026-12-21', { status })),
      piece('d1', 'devis', 'accepté', [sac(100)], { dueDate: '2026-12-21' }))).toEqual([]);
  });

  it('« À faire » les compte, nomme la plus ancienne, et mène à la liste', () => {
    expect(aFaire(cde('bc1', '2026-12-25'))).toBeUndefined();
    expect(aFaire(cde('bc1', '2026-12-21'))).toMatchObject({ level: 'warn', count: 1, route: '#/autres/commande', label: '1 commande à livrer en retard',
      detail: 'BC1 (Matériaux du Cap), promise le 21/12/2026. Livre-la, ou change la date promise.' });
    expect(aFaire(cde('bc1', '2026-12-21'), cde('bc2', '2026-12-18', { clientId: 'zar' }), cde('bc3', '2026-12-19'))).toMatchObject({ count: 3, label: '3 commandes à livrer en retard',
      detail: 'La plus ancienne : BC2 (Quincaillerie Zarrouk), promise le 18/12/2026. Livre-la, ou change la date promise.' });
  });

  it('elle s\'imprime sur le bon de commande, dans sa langue ; sans promesse, rien ne s\'ajoute', () => {
    const imprime = (plus: Obj) => { const d = dossier(cde('bc1', '2026-12-30', plus)); return C.documentHtml((d.documents as Obj[])[0] ?? {}, { name: 'Matériaux du Cap' }, co); };
    expect(imprime({})).toMatch(/Livraison prévue le[\s\S]{0,80}30\/12\/2026/);
    expect(imprime({ lang: 'en' })).toMatch(/Expected delivery[\s\S]{0,80}30 December 2026/);
    expect(imprime({ dueDate: '' })).not.toContain('Livraison prévue le');
  });
});
