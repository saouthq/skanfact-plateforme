// Retrouver un ticket d'un autre jour, et le Z ou le relevé imprimés avec les gestes du tiroir (1.390.369 ; docs/caisse.md).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  chercherTickets(d: unknown, co: unknown, q: string): { id: string }[]; zHtml(z: unknown, co: unknown): string;
};

const ticket = (id: string, date: string, number: string, label: string, prix: number, plus: Record<string, unknown> = {}) => ({
  id, type: 'facture', ticket: true, number, date, status: 'envoyée', applyStamp: false, currency: 'DT', clientId: '', payments: [],
  issuedTs: Date.parse(`${date}T10:00:00Z`), lines: [{ label, qty: 1, unitPrice: prix, vatRate: 0 }], ...plus });
const data = {
  clients: [{ id: 'c1', name: 'Hôtel Élyssa' }],
  documents: [
    ticket('t1', '2026-12-01', 'TIC-2026-00127', 'Théière', 45),
    ticket('t2', '2026-12-05', 'TIC-2026-00128', 'Café moulu', 12.5, { clientId: 'c1' }),
    ticket('t3', '2026-12-20', 'TIC-2026-00245', 'Café moulu', 25),
    ticket('t4', '2026-12-21', '', 'Café moulu', 12.5, { status: 'brouillon' }),
    { ...ticket('f1', '2026-12-10', 'FAC-2026-00128', 'Café moulu', 12.5), ticket: false },
  ],
};
const trouve = (q: string) => C.chercherTickets(data, { currency: 'DT' }, q).map((d) => d.id);

describe('les tickets passés', () => {
  it('se retrouvent par le numéro, l\'article, le client ou le montant, le plus récent d\'abord', () => {
    expect(trouve('128')).toEqual(['t2']);
    expect(trouve('cafe')).toEqual(['t3', 't2']);
    expect(trouve('elyssa')).toEqual(['t2']);
    expect(trouve('12,500')).toEqual(['t2']);
    expect(trouve('café 25')).toEqual(['t3']);
    expect(trouve('café théière')).toEqual([]);
    expect(trouve('  ')).toEqual([]);
  });
});

describe('la bande du Z et du relevé', () => {
  const chiffres = { nombre: 0, total: '0.000', tva: '0.000', parMode: {}, fond: '50.000', autresSorties: '4.500', ouverteLe: '2026-12-22T07:00:00Z', ouvertePar: 'Sami', appareil: 'Comptoir',
    tiroir: [{ nature: 'depense', montant: '4.500', motif: 'Café <b>', qui: 'Sami', approuvePar: 'Nadia', le: '2026-12-22T09:05:00Z' },
      { nature: 'ouverture', motif: 'Changer un billet', qui: 'Sami', le: '2026-12-22T10:00:00Z' }] };
  const texte = (z: Record<string, unknown>) => C.zHtml(z, { currency: 'DT' }).replace(/<style>[\s\S]*?<\/style>/, '');
  it('nomme chaque geste ; le relevé n\'annonce ni comptage, ni écart, ni attendu caché', () => {
    const z = texte({ ...chiffres, attendu: '45.500', compte: '45.500', ecart: '0.000', fermeeLe: '2026-12-22T18:00:00Z', fermePar: 'Sami' });
    expect(z).toContain('Dépense : Café &lt;b&gt; (10:05, Sami, accord de Nadia)');
    expect(z).toContain('Tiroir ouvert sans vente : 1 fois');
    expect(z).toContain('Écart');
    const x = texte({ ...chiffres, enCours: true, releveLe: '2026-12-22T14:00:00Z' });
    expect(x).toContain('Relevé en cours de journée (X)');
    for (const mot of ['Écart', 'Espèces comptées', 'contenir', 'figé', 'NaN']) expect(x).not.toContain(mot);
    expect(texte({ ...chiffres, enCours: true, attendu: '45.500', releveLe: '2026-12-22T14:00:00Z' })).toContain('Le tiroir doit contenir');
  });
});
