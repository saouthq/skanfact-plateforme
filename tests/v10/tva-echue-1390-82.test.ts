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
  todoList: (data: unknown, company: unknown, t: string, opts?: unknown) => { id: string; level?: string; detail?: string; amount?: number; count?: number }[];
  upcomingFiscal: (data: unknown, t: string, within: number) => { id: string; date: string }[];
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
    // (Revue du 23/12/2026, UE6) Un retard de déclaration coûte : il se range avec ce qui coûte, plus parmi les gestes.
    expect(l?.level).toBe('danger');
    expect(C.todoList(base(), societe, T, { tvaEchue: false }).find((x) => x.id === 'tva-retard')).toBeUndefined();
  });

  it('un devis accepté pas encore facturé passe avant les mois à clôturer, à urgence égale', () => {
    // Quatre mois terminés et pas clôturés (« warn » dès trois), un devis accepté de 10 000 DT HT : l'argent d'abord.
    const d = { ...base(), documents: [...base().documents, facture(4, '2026-07-10', 300), facture(5, '2026-08-10', 300),
      { ...facture(9, '2026-11-20', 10000), id: 'd9', type: 'devis', status: 'accepté', number: 'DEV-2026-009' }] };
    const ids = C.todoList(d, societe, T).filter((x) => x.level === 'warn').map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['devis-acceptes', 'cloture']));
    expect(ids.indexOf('devis-acceptes')).toBeLessThan(ids.indexOf('cloture'));
  });

  it('l\'acompte provisionnel ne se réclame pas à une entreprise dont rien ne date d\'avant l\'année ; il reste au calendrier', () => {
    const jour = '2026-12-20', dit = (d: unknown) => /Acompte sur l'impôt 2026/.test(C.todoList(d, societe, jour).find((x) => x.id === 'fiscal')?.detail ?? '');
    const neuve = { ...base(), accounts: [{ id: 'a1', name: 'Banque', opening: 500, openingDate: '2026-09-01' }] };
    expect(dit(neuve)).toBe(false);
    expect(C.upcomingFiscal(neuve, jour, 14).map((x) => x.id)).toContain('acompte');
    // Une trace de l'année d'avant, où qu'elle soit, et l'échéance se réclame ; un achat, un compte, un bilan repris.
    for (const passe of [
      { documents: [facture(7, '2025-12-31', 100)] }, { purchases: [{ id: 'p1', date: '2025-11-02', lines: [] }] }, { ventesAvant: [{ id: 'v1', number: 'F-1', date: '2025-06-01', ttc: 100 }] },
      { accounts: [{ id: 'a1', name: 'Banque', opening: 500, openingDate: '2025-12-31' }] }, { payslips: [{ id: 'b1', year: 2025, month: 12, employeeId: 'e1', paidDate: '2025-12-31', computed: {} }] },
      { ecrituresOD: [{ id: 'o1', date: '2026-07-01', lignes: [{ compte: '121', debit: 0, credit: 900 }, { compte: '532', debit: 900, credit: 0 }] }] },
      { fiscalDeadlines: [{ id: 'acompte', months: [6, 9, 12], day: 28, enabled: true }] },
    ]) expect([Object.keys(passe)[0], dit({ ...neuve, ...passe })]).toEqual([Object.keys(passe)[0], true]);
  });
});
