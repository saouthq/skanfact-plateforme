// Les durées d'amortissement proposées, et le taux le plus haut que l'impôt accepte (1.390.516 ; docs/immobilisations.md, décret n° 2008-492 du 25/02/2008, article premier). Ce que ce fichier tient :
//   - aucune durée que SkanFact propose ne va plus vite que le décret : une machine partait sur cinq ans, soit 20 % par an, quand il s'arrête à 15 % ;
//   - une durée plus courte prévient, avec le taux, la durée la plus courte, et les biens que le décret traite mieux ; une durée plus longue ne dit rien ;
//   - six ans et huit mois font bien 15 % par an, au millime, dans le plan de l'entreprise comme dans celui du Cabinet.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, KC = ecranDeLaPlateforme('compta.js') as Obj;
const net = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');
// Le décret, famille par famille : le taux maximum d'un bien ordinaire. Un agencement n'y est pas nommé.
const DECRET: Record<string, number> = { informatique: 33.33, logiciel: 33.33, bureau: 20, mobilier: 20, outillage: 15, transport: 20, construction: 5, autre: 15 };

describe('les durées proposées et le décret n° 2008-492 (1.390.516)', () => {
  it('aucune durée proposée ne va plus vite que le décret', () => {
    const familles = C.DEFAULT_ASSET_CLASSES as [string, string, number][];
    expect(familles.map(([k]) => k).filter((k) => !(k in DECRET))).toEqual(['agencement']);
    expect(familles.map(([k, , ans]) => [k, ans, C.tauxParAn(ans)])).toEqual([['informatique', 3, 33.33], ['logiciel', 3, 33.33], ['bureau', 5, 20], ['mobilier', 10, 10], ['outillage', 6.67, 15],
      ['transport', 5, 20], ['agencement', 10, 10], ['construction', 20, 5], ['autre', 6.67, 15]]);
    for (const [k, , ans] of familles) { expect(C.tauxParAn(ans), k).toBeLessThanOrEqual(DECRET[k] ?? 100); expect(C.motTropVite(k, ans), k).toBe(''); }
    // Une famille inconnue prend la durée des « autres », jamais une plus courte.
    expect([C.assetClassYears('outillage'), C.assetClassYears('jamais vue'), KC.assetClassYears('outillage')]).toEqual([6.67, 6.67, 6.67]);
  });

  it('une durée plus courte prévient, avec le taux, la durée la plus courte et ce que le décret traite mieux', () => {
    expect(net(C.motTropVite('outillage', 5))).toBe('20 % par an : pour cette famille, l\'impôt en accepte 15 % au plus, soit 6,67 ans, sauf pour un engin de chantier, un tracteur ou une cuisine de restaurant (20 %).');
    expect(net(C.motTropVite('informatique', 2))).toBe('50 % par an : pour cette famille, l\'impôt en accepte 33,33 % au plus, soit 3 ans.');
    expect(net(C.motTropVite('construction', 10))).toBe('10 % par an : pour cette famille, l\'impôt en accepte 5 % au plus, soit 20 ans, sauf pour une construction légère (10 %).');
    expect(net(C.motTropVite('transport', 4))).toBe('25 % par an : pour cette famille, l\'impôt en accepte 20 % au plus, soit 5 ans.');
    expect(net(C.motTropVite('autre', 4))).toContain('sauf pour un brevet ou une marque (20 %)');
    expect(KC.motTropVite('outillage', 5)).toBe(C.motTropVite('outillage', 5));
  });

  it('au taux du décret, plus lentement, sans durée ou sans famille : rien à dire', () => {
    expect([['outillage', 6.67], ['outillage', 7], ['outillage', 10], ['informatique', 3], ['bureau', 5], ['transport', 5], ['construction', 20], ['agencement', 2], ['outillage', 0], ['outillage', ''], ['', 1]].map(([k, n]) => C.motTropVite(k, n))).toEqual(new Array(11).fill(''));
  });

  it('6,67 ans font 15 % par an, au millime : le plan de l\'entreprise et celui du Cabinet tombent d\'accord', () => {
    const plan = C.assetSchedule({ amount: 45000, residual: 0, years: C.assetClassYears('outillage'), date: '2026-01-01' }) as Obj[];
    expect(plan.map((r) => [r.year, r.annuity])).toEqual([[2026, 6750], [2027, 6750], [2028, 6750], [2029, 6750], [2030, 6750], [2031, 6750], [2032, 4500]]);
    const cabinet = KC.planDuBien({ libelle: 'Four', dateMiseEnService: '2026-01-01', valeur: 45000, residuelle: 0, duree: KC.assetClassYears('outillage'), methode: 'lineaire' }) as Obj[];
    expect(cabinet.map((r) => [r.annee, r.dotation])).toEqual(plan.map((r) => [r.year, r.annuity]));
  });
});
