// (1.390.271, essai « Cabinet » n° 8) Un dossier repris en cours d'année : les mois que le comptable d'avant a déjà déclarés
// (`declareAvant`, la fiche) se saisissent pour le bilan, mais ne se déclarent pas une seconde fois et ne sont jamais en retard.
// La Production (`productionDuDossier`) et les Échéances (`echeances`) disent la même chose.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function cabcore() {
  const bac: Obj = {};
  bac.self = bac;
  vm.createContext(bac);
  vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
  return bac.CabCore as Obj;
}
const K = cabcore();
const dossier = (declareAvant: string) => K.migrateDossier({ id: 'd1', name: 'Auto-école Najah', manual: true, from: '2026-01', declareAvant, regime: 'reel', tvaPeriod: 'mensuelle' });
// Mars porte 4 écritures validées ; les autres mois sont vides. Le 15 novembre 2026 : octobre se dépose le 28.
const index = { exercices: [{ du: '2026-01-01', au: '2026-12-31', production: { '2026-03': { ecritures: 4, validees: 4 } } }] };
const etapes = (d: Obj) => K.productionDuDossier(d, index, '2026-11-15', 0).map((m: Obj) => `${m.mois} ${m.etape}${m.avant ? ' avant' : ''}`);
const tva = (d: Obj) => K.echeances({ dossiers: [d], settings: {} }, '2026-11-15', { tenus: { d1: index }, avant: 2 })
  .filter((e: Obj) => e.id === 'tva-m').map((e: Obj) => `${e.mois[0]} ${(e.restants || []).length}`);

describe('ce que le comptable d\'avant a déjà déclaré', () => {
  it('la fiche garde le mois ; un mois mal écrit est vide', () => {
    expect(dossier('2026-09').declareAvant).toBe('2026-09');
    expect(dossier('sept.').declareAvant).toBe('');
  });
  it('sans lui, chaque mois attend sa déclaration ; avec lui, janvier à septembre se saisissent, et mars, saisi, est fini', () => {
    expect(etapes(dossier(''))).toEqual(['2026-01 saisi', '2026-02 saisi', '2026-03 declare', '2026-04 saisi', '2026-05 saisi', '2026-06 saisi',
      '2026-07 saisi', '2026-08 saisi', '2026-09 saisi', '2026-10 saisi']);
    expect(etapes(dossier('2026-09'))).toEqual(['2026-01 saisi avant', '2026-02 saisi avant', '2026-03 fini avant', '2026-04 saisi avant', '2026-05 saisi avant',
      '2026-06 saisi avant', '2026-07 saisi avant', '2026-08 saisi avant', '2026-09 saisi avant', '2026-10 saisi']);
  });
  it('les Échéances ne réclament que la TVA d\'octobre', () => {
    expect(tva(dossier(''))).toEqual(['2026-08 1', '2026-09 1', '2026-10 1']);
    expect(tva(dossier('2026-09'))).toEqual(['2026-10 1']);
  });
});
