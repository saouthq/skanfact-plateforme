// (1.390.288, essai A n° 7) La CNSS d'un trimestre dont deux mois n'ont aucun bulletin se disait juste au millime : le total
// ne comptait qu'un mois sur trois, et rien ne le disait avant le portail. Le calcul nomme les mois sans bulletin.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Cnss = { bulletins: number; moisSansBulletin: number[] };
const KC = ecranDeLaPlateforme('compta.js') as { cnssDuTrimestre: (livre: unknown, annee: number, t: number) => Cnss };
const bulletin = (mois: number, s: string) => ({ id: `b${mois}${s}`, salarieId: s, annee: 2028, mois, calcul: { cnssBase: 1200.5, cnssEmployee: 110.326, cnssEmployer: 199.523, accident: 6.003 } });

describe('la CNSS d\'un trimestre et ses mois sans paie', () => {
  it('nomme les mois sans bulletin ; un trimestre complet, ou vide, n\'en nomme aucun', () => {
    const livre = { salaries: [{ id: 's1', nom: 'Amel' }, { id: 's2', nom: 'Karim' }], bulletins: [bulletin(9, 's1'), bulletin(9, 's2')] };
    expect(KC.cnssDuTrimestre(livre, 2028, 3).moisSansBulletin).toEqual([7, 8]);
    livre.bulletins.push(bulletin(7, 's1'), bulletin(8, 's1'));
    expect(KC.cnssDuTrimestre(livre, 2028, 3).moisSansBulletin).toEqual([]);
    expect(KC.cnssDuTrimestre(livre, 2028, 2)).toMatchObject({ bulletins: 0, moisSansBulletin: [] });
  });
});
