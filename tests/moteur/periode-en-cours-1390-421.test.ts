// 1.390.421 — La période en cours se compare aux mêmes jours de l'an dernier. Le 15 janvier, les Statistiques comparaient quinze
// jours de vente aux douze mois de l'an dernier et l'appelaient « la même période » : chaque entreprise lisait « ▼ 99 % ». Et
// l'alerte des mois à clôturer disait « De octobre 2026 à décembre 2026 ».
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const bornes = (kind: string, an: number, n: number, jour?: string) => { const p = C.periodBounds(kind, an, n, jour); return `${p.from} ${p.to} | ${p.prev.from} ${p.prev.to}`; };

describe('la période en cours, 1.390.421', () => {
  it('l\'année, le trimestre et le mois en cours s\'arrêtent, l\'an dernier, au même jour', () => {
    expect(bornes('annee', 2027, 0, '2027-01-15')).toBe('2027-01-01 2027-12-31 | 2026-01-01 2026-01-15');
    expect(bornes('trimestre', 2027, 2, '2027-05-03')).toBe('2027-04-01 2027-06-30 | 2026-04-01 2026-05-03');
    expect(bornes('mois', 2027, 1, '2027-01-15')).toBe('2027-01-01 2027-01-31 | 2026-01-01 2026-01-15');
    expect(C.periodBounds('annee', 2027, 0, '2027-01-15').enCours).toBe(true);
  });

  it('une période finie, à venir, ou sans date du jour se compare entière', () => {
    expect(bornes('annee', 2026, 0, '2027-01-15')).toBe('2026-01-01 2026-12-31 | 2025-01-01 2025-12-31');
    expect(bornes('mois', 2027, 2, '2027-01-15')).toBe('2027-02-01 2027-02-28 | 2026-02-01 2026-02-28');
    expect(bornes('trimestre', 2026, 4)).toBe('2026-10-01 2026-12-31 | 2025-10-01 2025-12-31');
    expect(C.periodBounds('annee', 2026, 0, '2027-01-15').enCours).toBe(false);
  });

  it('le dernier jour d\'un mois répond au dernier jour du même mois, les années bissextiles comprises', () => {
    expect(bornes('annee', 2028, 0, '2028-02-29')).toContain('| 2027-01-01 2027-02-28');
    expect(bornes('annee', 2029, 0, '2029-02-28')).toContain('| 2028-01-01 2028-02-29');
    expect(bornes('annee', 2028, 0, '2028-02-28')).toContain('| 2027-01-01 2027-02-28');
    expect(bornes('annee', 2026, 0, '2026-12-31')).toContain('| 2025-01-01 2025-12-31');
  });

  it('une vente de juillet dernier ne compte pas le 15 janvier : la quincaillerie vend plus, elle ne perd pas 99 %', () => {
    const facture = (id: string, date: string, prix: number) => ({ id, type: 'facture', date, number: id, status: 'envoyée', clientId: 'c', payments: [], applyStamp: false, lines: [{ label: 'Fer', qty: 1, unitPrice: prix, vatRate: 19 }] });
    const co = { ...C.DEFAULT_COMPANY, currency: 'DT' };
    const d = { company: co, clients: [{ id: 'c', name: 'Sotub' }], documents: [facture('a', '2026-01-10', 327.5), facture('b', '2026-01-16', 40.25), facture('j', '2026-07-08', 80000), facture('n', '2027-01-12', 655)] };
    const p = C.periodBounds('annee', 2027, 0, '2027-01-15');
    expect(C.salesTotals(d, co, p.prev.from, p.prev.to).ht).toBe(327.5);
    expect(C.salesTotals(d, co, p.from, p.to).ht).toBe(655);
  });

  it('les mois à clôturer se disent en français : « D\'octobre 2026 à décembre 2026 », « De janvier 2027 à mars 2027 »', () => {
    const co = { ...C.DEFAULT_COMPANY, name: 'Quincaillerie Ben Youssef' };
    const dit = (premier: string, jour: string) => (C.todoList({ company: co, clients: [], suppliers: [], catalog: [], purchases: [], payslips: [], employees: [],
      documents: [{ id: 'f', type: 'facture', number: 'F', date: premier, status: 'envoyée', clientId: '', payments: [], lines: [] }] }, co, jour) as Obj[]).find((x) => x.id === 'cloture')?.detail.split('.')[0];
    expect(dit('2026-10-05', '2027-01-15')).toBe('D\'octobre 2026 à décembre 2026');
    expect(dit('2027-01-05', '2027-04-15')).toBe('De janvier 2027 à mars 2027');
  });
});
