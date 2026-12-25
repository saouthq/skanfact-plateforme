// L'Accueil et ses factures contestées (constat 109 de Skander, 1.390.422) : la carte « On te doit » disait « dont 12 488,115 en
// retard » (7 factures) et la ligne juste dessous « 6 factures en retard », sans un mot de la septième, contestée. La ligne dit
// ce qu'il y a à relancer, et ce qui ne se relance pas : les deux chiffres se retrouvent.
// Données qui discriminent : quatre factures en retard, dont une contestée, une reportée et une relancée il y a deux jours.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Tache = { id: string; label: string; detail: string; count: number };
type Retard = { doc: { id: string }; litige: unknown; snoozed: unknown; attente: unknown };
const C = ecranDeLaPlateforme('core.js') as {
  todoList: (data: unknown, company: unknown, today: string) => Tache[];
  overdueInvoices: (data: unknown, company: unknown, today: string) => Retard[];
};
const JOUR = '2026-10-20', CO = { currency: 'DT' };
const facture = (id: string, prix: number, plus: Record<string, unknown> = {}) => ({ id, type: 'facture', number: `FAC-2026-00${id}`, status: 'envoyée', date: '2026-08-01', dueDate: '2026-09-01',
  clientId: 'c1', currency: 'DT', stampFee: 1, payments: [], lines: [{ label: 'Pose', qty: 1, unitPrice: prix, vatRate: 19 }], ...plus });
const litige = { depuis: '2026-09-15', note: 'Il conteste la quantité' };
const retards = (...documents: unknown[]) => {
  const data = { company: CO, clients: [{ id: 'c1', name: 'Hôtel Le Golfe' }], documents };
  return { t: C.todoList(data, CO, JOUR).find((x) => x.id === 'retards'), n: C.overdueInvoices(data, CO, JOUR).length };
};
const net = (s: string | undefined) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ');

describe('les factures contestées sur l\'Accueil (constat 109)', () => {
  it('deux à relancer et une contestée : la ligne le dit, et les trois se retrouvent', () => {
    const { t, n } = retards(facture('1', 100), facture('2', 200), facture('3', 400, { litige }));
    expect(n).toBe(3);
    expect(net(t?.label)).toBe('2 factures en retard à relancer');
    // 100 + 19 % + 1 = 120 ; 200 + 19 % + 1 = 239 : la contestée (477) n'est pas dans ce qui se relance.
    expect(net(t?.detail)).toMatch(/^359,000 DT à récupérer · plus ancienne : 49 jours de retard · 1 autre contestée par le client, à régler avec lui$/);
  });
  it('rien de contesté : la ligne ne change pas ; deux contestées : le mot s\'accorde', () => {
    expect(net(retards(facture('1', 100)).t?.label)).toBe('1 facture en retard');
    expect(net(retards(facture('1', 100)).t?.detail)).not.toContain('contestée');
    expect(net(retards(facture('1', 100), facture('2', 200, { litige }), facture('3', 400, { litige })).t?.detail)).toMatch(/ · 2 autres contestées par le client, à régler avec lui$/);
  });
  it('une contestée qu\'on avait aussi reportée ne se compte qu\'une fois', () => {
    const { t, n } = retards(facture('1', 100), facture('2', 200, { litige, remindAfter: '2026-11-20' }), facture('3', 400, { remindAfter: '2026-11-20' }));
    expect(n).toBe(3);
    expect(net(t?.detail)).toMatch(/ · 1 autre en retard, relance reportée · 1 autre contestée par le client, à régler avec lui$/);
  });
  it('tout est contesté : rien ne se relance, la ligne disparaît', () => {
    expect(retards(facture('1', 100, { litige }))).toEqual({ t: undefined, n: 1 });
  });
});
