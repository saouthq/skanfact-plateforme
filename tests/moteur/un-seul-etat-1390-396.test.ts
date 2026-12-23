// 1.390.396 (N58, essai du Cabinet) — Un mois a UN état, le même au tableau de bord et aux Échéances.
//
// Studio Kairos, avril tout validé : les Échéances disaient « avril validé : la déclaration peut se préparer », le tableau de bord
// le comptait dans « À réviser 3 · Prête 0 ». Le tirage donne à des dossiers, tenus au cabinet ou reliés, des mois au hasard, et
// compare les deux lectures une à une.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const bac: Obj = {};
bac.self = bac;
vm.createContext(bac);
vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
const K = bac.CabCore as Obj;
const AUJ = '2026-11-15', MOIS = ['2026-08', '2026-09', '2026-10'];

describe('1.390.396 — l\'état d\'un mois', () => {
  it('le tableau de bord et les Échéances disent le même, dossier tenu ou relié', () => {
    let g = 58;
    const h = () => { g = (g * 48271) % 2147483647; return g / 2147483647; };
    const vus = new Set<string>();
    for (let k = 0; k < 300; k += 1) {
      const manual = h() < 0.5, production: Obj = {}, declares: string[] = [];
      for (const m of MOIS) {
        const ecritures = h() < 0.25 ? 0 : 1 + Math.floor(h() * 9), brouillards = ecritures && h() < 0.4 ? 1 + Math.floor(h() * ecritures) : 0, declare = ecritures > 0 && h() < 0.2;
        if (ecritures) production[m] = { ecritures, brouillards, validees: ecritures - brouillards, revise: h() < 0.3, declare };
        if (declare) declares.push(m);
      }
      const d = K.migrateDossier({ id: 'd', name: 'Studio Kairos', manual, from: '2026-08', regime: 'reel', tvaPeriod: 'mensuelle',
        ...(manual ? {} : { packs: Object.entries(production).map(([month, p]) => ({ month, definitive: (p as Obj).brouillards === 0 })) }) });
      const index = { exercices: [{ du: '2026-01-01', au: '2026-12-31', production }] };
      const tableau = Object.fromEntries(K.productionDuDossier(d, index, AUJ, 0).map((m: Obj) => [m.mois, m.etape]));
      const echeances = Object.fromEntries(K.echeances({ dossiers: [d], settings: {} }, AUJ, { tenus: manual ? { d: index } : {}, declares: { d: declares }, avant: 2 })
        .filter((e: Obj) => e.id === 'tva-m').map((e: Obj) => [e.mois[0], e.deposes.length ? 'fini' : e.manquants.length ? 'recu' : e.aSaisir.length ? 'saisi' : e.provisoires.length ? 'revise' : 'declare']));
      expect([k, manual, tableau]).toEqual([k, manual, echeances]);
      for (const m of MOIS) vus.add(`${manual} ${tableau[m]}`);
    }
    // Chaque état s'est présenté des deux côtés.
    expect([...vus].sort()).toEqual(['false declare', 'false fini', 'false recu', 'false revise', 'true declare', 'true fini', 'true revise', 'true saisi']);
  });

  it('tant que les livres ne sont pas lus, « À faire » n\'annonce aucune date', () => {
    const d = K.migrateDossier({ id: 'd', name: 'Studio Kairos', manual: true, from: '2026-08', regime: 'reel', tvaPeriod: 'mensuelle' }), S = { dossiers: [d], settings: {} };
    const dates = (o: Obj) => K.cabinetTodo(S, '2026-11-20', o).filter((x: Obj) => x.id === 'echeance').length;
    expect([dates({ tenus: {}, declares: {} }), dates({ tenus: {}, declares: {}, sansEcheances: true })]).toEqual([1, 0]);
  });
});
