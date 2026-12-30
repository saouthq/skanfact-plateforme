// Les factures d'avant SkanFact à relancer (1.390.316) : `relancesAvant` les rend sous la forme d'`overdueInvoices`, pour que
// le regroupement par client et le message des relances les prennent telles quelles. Ce que ce fichier tient :
//   - seules les factures d'avant échues et pas soldées sont en retard ; une facture sans échéance ne l'est pas (rien
//     n'invente une date), une payée non plus ;
//   - le ton suit le retard (15 et 45 jours), comme pour les autres ; relancée il y a moins d'une semaine, elle attend ;
//   - le message rappelle numéro, date, échéance, reste et total, sans lien.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Item = { doc: { id: string; number: string }; remaining: number; daysLate: number; level: number; attente: boolean; avant: { id: string } };
const C = ecranDeLaPlateforme('core.js') as {
  relancesAvant: (d: unknown, t: string) => Item[];
  aRelancer: (x: Item) => boolean;
  relancesParClient: (items: Item[], co: unknown) => { clientId: string; factures: Item[]; reste: number; level: number }[];
  relanceGroupee: (f: Item[], client: unknown, co: unknown, level: number) => { subject: string; body: string };
};
const AUJ = '2026-12-16';
const company = { currency: 'TND', name: 'Torréfaction Sonia' };
const dossier = () => ({
  clients: [{ id: 'port', name: 'Café du Port' }, { id: 'dune', name: 'Hôtel La Dune' }],
  ventesAvant: [
    { id: 'va120', number: 'F-2025-120', date: '2025-12-20', dueDate: '2026-01-20', clientId: 'port', ttc: 1191, reste: 1191 },
    { id: 'va122', number: 'F-2025-122', date: '2025-12-29', dueDate: '2026-11-21', clientId: 'port', ttc: 842.375, reste: 342.375 },
    { id: 'va121', number: 'F-2025-121', date: '2025-12-28', dueDate: '', clientId: 'port', ttc: 500, reste: 500 },
    { id: 'va118', number: 'F-2025-118', date: '2025-12-02', dueDate: '2026-01-02', clientId: 'port', ttc: 96, reste: 0, paye: true },
    { id: 'va131', number: 'F-2025-131', date: '2025-12-01', dueDate: '2026-12-10', clientId: 'dune', ttc: 75.5, reste: 75.5 },
    { id: 'va130', number: 'F-2025-130', date: '2025-11-30', dueDate: '2025-12-30', clientId: 'dune', ttc: 2400, reste: 2400, reminders: [{ date: '2026-12-14', level: 3, channel: 'email' }] },
  ],
});

describe('relancer les factures d\'avant SkanFact', () => {
  it('seules les échues et pas soldées ; jamais relancée, elle commence par un rappel ; relancée cette semaine, elle attend', () => {
    const l = C.relancesAvant(dossier(), AUJ);
    // (Skander, 23/12/2026) Le ton monte d'un cran à chaque message : 330 jours de retard, jamais relancée, c'est un rappel.
    // Les plus en retard d'abord ; F-2025-121 (sans échéance) et F-2025-118 (payée) n'y sont pas.
    expect(l.map((x) => [x.doc.number, x.daysLate, x.level, x.attente, x.remaining])).toEqual([
      ['F-2025-130', 351, 3, true, 2400],
      ['F-2025-120', 330, 1, false, 1191],
      ['F-2025-122', 25, 1, false, 342.375],
      ['F-2025-131', 6, 1, false, 75.5],
    ]);
    expect(l.filter(C.aRelancer).map((x) => x.doc.number)).toEqual(['F-2025-120', 'F-2025-122', 'F-2025-131']);
    expect(l.find((x) => x.doc.number === 'F-2025-120')?.avant.id).toBe('va120');
  });

  it('un message par client : numéros, dates, échéances, reste et total, sans lien', () => {
    const d = dossier();
    const g = C.relancesParClient(C.relancesAvant(d, AUJ).filter(C.aRelancer), company).find((x) => x.clientId === 'port');
    expect(g?.factures.map((x) => x.doc.number)).toEqual(['F-2025-120', 'F-2025-122']);
    expect(Math.round((g?.reste ?? 0) * 1000)).toBe(1_533_375);
    if (!g) throw new Error('le Café du Port manque');
    const m = C.relanceGroupee(g.factures, d.clients[0], company, g.level);
    const corps = m.body.replace(/[\u00a0\u202f]/g, ' ');
    expect(corps).toContain('- F-2025-120 du 20/12/2025, échue le 20/01/2026 : 1 191,000');
    // (1.390.497) Payée en partie : le reste ET ce qu'elle vaut, comme une facture d'ici.
    expect(corps).toMatch(/- F-2025-122 du 29\/12\/2025, échue le 21\/11\/2026 : il reste 342,375 \S+ sur 842,375/);
    expect(corps).toContain('Total dû : 1 533,375');
    expect(corps).not.toMatch(/https?:|F-2025-121|F-2025-118/);
  });
});
