// 1.390.82 — La déclaration de TVA échue et pas déposée reste visible (revue indépendante du 30/11/2026, CALCV-2). Sans
// cabinet, la TVA d'octobre (échue le 28/11) disparaissait du calendrier, de la Trésorerie et de « À faire » dès le 29 :
// `upcomingFiscal` ne regarde que devant. Les montants sont refaits à la main.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Echeance = { id: string; date: string; days: number; retard?: boolean; amount?: number; filingId: string; mois?: string };
const C = ecranDeLaPlateforme('core.js') as {
  tvaEchue: (data: unknown, company: unknown, t: string) => Echeance[];
  calendrierFiscal: (data: unknown, t: string, within: number, opts?: unknown) => Echeance[];
  cashForecast: (data: unknown, company: unknown, days: number, t: string, opts?: unknown) => { events: { kind: string; late?: boolean; amount: number; id: string }[] };
  todoList: (data: unknown, company: unknown, t: string, opts?: unknown) => { id: string; amount?: number; count?: number }[];
};
const societe = { currency: 'DT', stampFee: 1, regimeTva: 'reel' };
const facture = (n: number, date: string, ht: number) => ({ id: `f${n}`, type: 'facture', status: 'envoyée', number: `FAC-2026-00${n}`, date, dueDate: date, clientId: 'c1',
  lines: [{ label: 'Prestation', qty: 1, unitPrice: ht, vatRate: 19 }] });
const T = '2026-11-30';
// Septembre : 500 HT → 95 de TVA + 1 timbre = 96. Octobre : 1 000 HT → 190 + 1 = 191. Novembre : pas encore échue.
const base = () => ({ clients: [{ id: 'c1', name: 'Client' }], documents: [facture(1, '2026-09-10', 500), facture(2, '2026-10-10', 1000), facture(3, '2026-11-05', 200)] });

describe('1.390.82 — la TVA échue et pas déposée ne disparaît plus', () => {
  it('septembre (28/10) et octobre (28/11) sont en retard, avec leur montant ; novembre n\'est pas encore échue', () => {
    const r = C.tvaEchue(base(), societe, T);
    expect(r.map((x) => x.mois)).toEqual(['2026-09', '2026-10']);
    expect(r.map((x) => x.date)).toEqual(['2026-10-28', '2026-11-28']);
    expect(r[0]?.amount).toBeCloseTo(96, 3);
    expect(r[1]?.amount).toBeCloseTo(191, 3);
    expect(r[1]?.days).toBe(-2);
  });

  it('marquée déposée, elle sort ; un mois sans rien à payer n\'est pas crié', () => {
    const d = { ...base(), fiscalFilings: [{ id: 'tva@2026-11-28', at: 1 }] };
    expect(C.tvaEchue(d, societe, T).map((x) => x.mois)).toEqual(['2026-09']);
    const vide = { clients: [], documents: [] };
    expect(C.tvaEchue(vide, societe, T)).toEqual([]);
  });

  it('le calendrier la montre en tête, « en retard » — pas quand le cabinet tient les déclarations', () => {
    const cal = C.calendrierFiscal(base(), T, 120, { company: societe });
    const tva = cal.filter((x) => x.id === 'tva' && x.retard);
    expect(tva.map((x) => x.date)).toEqual(['2026-10-28', '2026-11-28']);
    expect(C.calendrierFiscal(base(), T, 120, { company: societe, tvaEchue: false }).filter((x) => x.id === 'tva' && x.retard)).toEqual([]);
  });

  it('la Trésorerie la compte à payer aujourd\'hui, et une seule fois', () => {
    const ev = C.cashForecast(base(), societe, 30, T).events.filter((e) => e.kind === 'fiscal' && e.late);
    expect(ev.map((e) => e.id).sort()).toEqual(['tva@2026-10-28', 'tva@2026-11-28']);
    expect(ev.reduce((s, e) => s + e.amount, 0)).toBeCloseTo(-287, 3);
    expect(C.cashForecast(base(), societe, 30, T, { tvaEchue: false }).events.filter((e) => e.kind === 'fiscal' && e.late)).toEqual([]);
  });

  it('« À faire » la nomme avec son montant', () => {
    const l = C.todoList(base(), societe, T).find((x) => x.id === 'tva-retard');
    expect(l?.count).toBe(2);
    expect(l?.amount).toBeCloseTo(287, 3);
    expect(C.todoList(base(), societe, T, { tvaEchue: false }).find((x) => x.id === 'tva-retard')).toBeUndefined();
  });
});
