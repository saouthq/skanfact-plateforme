// La caisse, après relecture (1.390.391 ; docs/caisse.md) : un montant reçu qui n'est pas un billet, l'aide des trois chiffres
// d'espèces, et une ouverture à préciser qui se dit avant de clôturer son mois.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Json = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  motifEncaissement(d: Json, co: Json, l: Json[], o: Json): string;
  bilanCaisse(d: Json, co: Json, jour: string): { parMode: Record<string, number> };
  accountBalance(d: Json, co: Json, compte: string, jour: string): { balance: number };
  closureChecks(d: Json, co: Json, du: string, au: string): { id: string; level: string; label: string; count: number }[];
};
const JOUR = '2026-12-23';
const co: Json = { name: 'Boutique', currency: 'DT', taxRegime: 'reel', stampFee: 1 };
const dossier = (plus: Json = {}): Json => ({ company: co, accounts: [{ id: 'k', name: 'Caisse', kind: 'caisse', opening: 0 }, { id: 'b', name: 'BIAT', kind: 'banque', opening: 0 }], documents: [], clients: [], catalog: [], movements: [], ...plus });
const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ');

describe('la caisse, relue', () => {
  it('mille de plus que la vente, en espèces : la caisse demande de relire ; un article repris, une carte et un gros billet gardent leur règle', () => {
    const panier = [{ label: 'Pantalon', qty: 1, unitPrice: 85, vatRate: 0 }], motif = (o: Json) => net(C.motifEncaissement(dossier(), co, panier, { mode: 'especes', ...o }));
    expect(motif({ recu: '20001238' })).toBe('Reçu 20 001 238,000 DT pour 85,000 DT : relis le montant, il ferait rendre 20 001 153,000 DT.');
    expect(motif({ recu: '6194100900032' })).toContain('relis le montant');
    expect(motif({ recu: '1085' })).toBe('');
    expect(motif({ recu: '1085,001' })).toContain('relis le montant');
    // Un manteau à 1 500 rendu contre ce pantalon : 1 415 à rendre, et c'est juste.
    expect(motif({ recu: '1500', echange: { avoir: 'AVO-2026-001', montant: 1500 } })).toBe('');
    expect(motif({ mode: 'carte', recu: '1500' })).toContain('une carte ou un chèque ne rend pas de monnaie');
  });

  it('une facture réglée au comptoir n\'est pas dans « Espèces du jour » : elle est dans le tiroir, et l\'aide le dit', () => {
    const paiement = (id: string, amount: number) => ({ id, date: JOUR, amount, method: 'especes', accountId: 'k' });
    const d = dossier({ documents: [
      { id: 'f', type: 'facture', number: 'FAC-2026-003', date: '2026-12-01', status: 'envoyée', lines: [{ label: 'Rideaux', qty: 1, unitPrice: 100, vatRate: 0 }], payments: [paiement('p1', 100)] },
      { id: 't', type: 'facture', ticket: true, number: 'TIC-2026-001', date: JOUR, status: 'envoyée', applyStamp: false, lines: [{ label: 'Foulard', qty: 1, unitPrice: 18, vatRate: 0 }], caisse: { mode: 'especes' }, payments: [paiement('p2', 18)] }] });
    expect([C.bilanCaisse(d, co, JOUR).parMode.especes, C.accountBalance(d, co, 'k', JOUR).balance]).toEqual([18, 118]);
    const { INFO } = ecranDeLaPlateforme('guide.js') as { INFO: Record<string, { d: string } | undefined> };
    expect(INFO['cs.especesDuJour']?.d).toContain('ce qu\'un client a réglé sur un ticket mis sur son compte');
    expect(INFO['cs.especesDuJour']?.d).toContain('Une facture réglée au comptoir se lit au Z, « Entré dans le tiroir hors ventes ».');
  });

  it('avant de clôturer, les ouvertures de caisse encore à préciser se disent ; celles d\'un autre mois, ou déjà dites, non', () => {
    const fond = (id: string, date: string, compte = '') => ({ id, date, kind: 'autre-entree', amount: 100, accountId: 'k', compte, ouverture: true, ouvertureDe: 'k' });
    const d = dossier({ movements: [fond('a', '2026-11-30'), fond('b', '2026-12-02'), fond('c', '2026-11-12', '658')] });
    const dit = (du: string, au: string) => C.closureChecks(d, co, du, au).filter((x) => x.id === 'fonds-caisse').map((x) => [x.level, x.label, x.count]);
    expect(dit('2026-11-01', '2026-11-30')).toEqual([['warn', '1 ouverture de caisse à préciser', 1]]);
    expect(dit('2026-11-01', '2026-12-31')).toEqual([['warn', '2 ouvertures de caisse à préciser', 2]]);
    expect(dit('2026-10-01', '2026-10-31')).toEqual([]);
  });
});
