// (1.390.240, essai B point 75) L'accusé CNSS rangé au classeur du cabinet dit le trimestre déposé : sans lui, les Échéances
// et le tableau de bord disaient « CNSS du 2ᵉ trimestre, en retard de 62 jours » chaque matin pour des dossiers dont la Paie
// disait « Déposée ». Un accusé d'un AUTRE trimestre ne compte pas.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Ech = { id: string; mois: string[]; restants?: string[]; manquants: string[]; aSaisir?: string[]; deposes?: string[]; provisoires: string[] };
function cabcore() {
  const bac: Record<string, unknown> = {};
  bac.self = bac;
  vm.createContext(bac);
  vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
  return bac.CabCore as { echeances: (state: unknown, aujourdhui?: string, opts?: unknown) => Ech[]; migrate: (s: unknown) => unknown };
}
const K = cabcore();
const vise = (e: Ech) => [...(e.manquants || []), ...(e.aSaisir || []), ...(e.restants || []), ...(e.provisoires || []), ...(e.deposes || [])];

describe('la CNSS d\'un trimestre dont l\'accusé est rangé n\'est plus à faire', () => {
  const dossier = (id: string, name: string) => ({ id, name, manual: true, from: '2026-01', createdAt: '2026-01-05T09:00:00Z', packs: [] });
  const cnssT2 = (st: unknown, opts?: unknown) => K.echeances(st, '2026-08-20', opts).find(e => e.id === 'cnss' && e.mois.includes('2026-06'));
  const employeurs = { a: { '2026-04': true }, b: { '2026-04': true } };

  it('l\'accusé de juin range Dar Jerba parmi les déposés ; celui de mars ne dit rien du 2ᵉ trimestre', () => {
    const st = K.migrate({ cabinet: { name: 'Cabinet' }, dossiers: [dossier('a', 'Hôtel Dar Jerba'), dossier('b', 'Restaurant Kallel')] });
    const sans = cnssT2(st, { employeurs });
    expect(sans?.deposes ?? []).toEqual([]);
    expect(sans && vise(sans)).toEqual(expect.arrayContaining(['Hôtel Dar Jerba', 'Restaurant Kallel']));
    const avec = cnssT2(st, { employeurs, cnssDeposes: { a: ['2026-06'], b: ['2026-03'] } });
    expect(avec?.deposes).toEqual(['Hôtel Dar Jerba']);
    expect(avec?.restants ?? []).not.toContain('Hôtel Dar Jerba');
    expect(avec?.manquants ?? []).not.toContain('Hôtel Dar Jerba');
    expect(vise(avec as Ech)).toContain('Restaurant Kallel');
    expect(avec?.deposes ?? []).not.toContain('Restaurant Kallel');
  });
});
