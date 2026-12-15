// (1.390.281, essai B n° 2) Le plan comptable du cabinet repris de son ancien logiciel : chaque compte et son nom, ce qui ne
// se lit pas écarté et nommé, et des noms que le livre ne réécrit plus.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Compte = { compte: string; libelle: string; source?: string };
const KC = ecranDeLaPlateforme('compta.js') as {
  rangeesDeTexte: (t: string) => unknown[];
  planDepuisRangees: (r: unknown[]) => { motif: string; comptes?: Compte[]; ignorees?: { ligne: number; motif: string }[] };
  poserPlanCabinet: (l: { plan: (Compte & { role?: string })[] }, p: Record<string, string>, r?: Record<string, string>) => { plan: (Compte & { role?: string })[] };
  rolesDepuisPlan: (c: { compte: string }[]) => Record<string, string>;
  nommerSousCompte: (l: { plan: Compte[] }, c: string, n: string) => unknown;
  livreVide: (d: string, a: number, o?: object) => { plan: Compte[] };
};

describe('le plan du cabinet', () => {
  it('chaque compte avec son nom ; ce qui ne se lit pas est écarté et nommé', () => {
    const r = KC.planDepuisRangees(KC.rangeesDeTexte(['Plan comptable — Dar Jerba', 'N° compte;Intitulé;Type', '41100000;Clients  ordinaires;Total', '40100000;Fournisseurs;Total',
      'TOTAL;Total;', '41100000;Clients bis;Total', '60610000;;Détail', ';;', '6061 0001;Électricité STEG;Détail'].join('\r\n')));
    expect(r.motif).toBe('');
    expect(r.comptes).toEqual([{ compte: '41100000', libelle: 'Clients ordinaires' }, { compte: '40100000', libelle: 'Fournisseurs' }, { compte: '60610001', libelle: 'Électricité STEG' }]);
    expect(r.ignorees).toEqual([{ ligne: 5, motif: '« TOTAL » n\'est pas un numéro de compte' }, { ligne: 6, motif: 'le compte 41100000 est déjà plus haut' }, { ligne: 7, motif: 'le compte 60610000 n\'a pas d\'intitulé' }]);
    expect(KC.planDepuisRangees(KC.rangeesDeTexte('Compte;Solde\n411;10')).motif).toMatch(/colonne « Intitulé »/);
  });
  it('posé sur un livre : ses comptes y entrent, leurs noms gagnent et ne se réécrivent plus', () => {
    const livre = KC.livreVide('D', 2026, {});
    livre.plan.push({ compte: '41100000', libelle: 'Clients', source: 'import' });
    KC.poserPlanCabinet(livre, { 41100000: 'Clients ordinaires', 60610000: 'Électricité STEG', 'X1': 'faux', 70600000: '' });
    const de = (c: string) => livre.plan.find((x) => x.compte === c);
    expect([de('41100000')?.libelle, de('41100000')?.source, de('60610000')?.libelle, de('X1'), de('70600000')]).toEqual(['Clients ordinaires', 'cabinet', 'Électricité STEG', undefined, undefined]);
    KC.nommerSousCompte(livre, '41100000', 'Hôtel Ulysse');
    expect(de('41100000')?.libelle).toBe('Clients ordinaires');
  });
  it('(1.390.282) les rôles : le premier compte du cabinet qui détaille 411, 401, 532… ; posés, un rôle est tenu par un seul compte', () => {
    expect(KC.rolesDepuisPlan([{ compte: '10100000' }, { compte: '40100000' }, { compte: '41100000' }, { compte: '41100001' }, { compte: '4366' }, { compte: '43670000' }, { compte: '53200001' }, { compte: '53200002' }]))
      .toEqual({ fournisseurs: '40100000', clients: '41100000', tvaCollectee: '43670000', banque: '53200001' });
    const livre = KC.livreVide('D', 2026, {}) as unknown as { plan: (Compte & { role?: string })[] };
    livre.plan.push({ compte: '53200001', libelle: 'BIAT', role: 'banque' });
    KC.poserPlanCabinet(livre, { 53200002: 'STB' }, { banque: '53200002', fournisseurs: '40100000', inconnu: '999', clients: 'pas un compte' });
    const roles = livre.plan.filter((c) => c.role).map((c) => `${c.role}=${c.compte}`).sort();
    expect(roles).toEqual(['banque=53200002', 'fournisseurs=40100000']);
  });
});

describe('(1.390.283) le cumul des mois d\'avant la mission', () => {
  type K2 = { cumulAvantMission: (l: unknown, b: { compte: string; libelle?: string; debit: number; credit: number }[], j: string) => { motif: string; lignes?: { compte: string; debit: number; credit: number }[]; total?: number } };
  const C = KC as unknown as K2;
  const livre = () => ({ ecritures: [{ date: '2026-01-01', lignes: [{ compte: '10100000', debit: 0, credit: 20000 }, { compte: '53200000', debit: 20000, credit: 0 }] },
    { date: '2026-10-05', lignes: [{ compte: '53200000', debit: 0, credit: 99 }, { compte: '627', debit: 99, credit: 0 }] }] });
  const bal = [{ compte: '10100000', debit: 0, credit: 20000 }, { compte: '41100000', debit: 5000, credit: 0 }, { compte: '53200000', debit: 23450.75, credit: 0 },
    { compte: '60610000', debit: 1250.25, credit: 0 }, { compte: '70600000', debit: 0, credit: 9701 }];
  it('l\'écart avec ce que le livre porte à ce jour, compte par compte ; ce qui suit le jour ne compte pas', () => {
    const r = C.cumulAvantMission(livre(), bal, '2026-09-30');
    expect(r.motif).toBe('');
    expect(r.lignes?.map((l) => `${l.compte} ${l.debit} ${l.credit}`)).toEqual(['41100000 5000 0', '53200000 3450.75 0', '60610000 1250.25 0', '70600000 0 9701']);
    expect(r.total).toBe(9701);
  });
  it('une balance qui ne tombe pas juste, ou déjà portée, ne s\'écrit pas', () => {
    expect(C.cumulAvantMission(livre(), [...bal, { compte: '471', debit: 0.001, credit: 0 }], '2026-09-30').motif).toMatch(/ne tombe pas juste : 29701\.001 au débit, 29701\.000 au crédit/);
    expect(C.cumulAvantMission(livre(), [{ compte: '10100000', debit: 0, credit: 20000 }, { compte: '53200000', debit: 20000, credit: 0 }], '2026-09-30').motif).toMatch(/rien à reprendre/);
  });
});
