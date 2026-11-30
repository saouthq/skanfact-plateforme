// 1.390.90 — Les taux qu'accepte le serveur sont ceux que l'écran propose (revue indépendante du 30/11/2026, BACK-1).
import { describe, expect, it } from 'vitest';
import { TAUX_RETENUE_MAX, TAUX_TVA_ADMIS } from '../../moteur/piece.ts';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { VAT_RATES: number[]; WITHHOLDING_RATES: number[] };

describe('1.390.90 — les taux admis à l\'émission', () => {
  it('la TVA admise est la liste de l\'écran, la retenue plafonnée à son plus haut taux', () => {
    expect(TAUX_TVA_ADMIS.map((x) => Number(x) / 10_000)).toEqual(C.VAT_RATES);
    expect(Number(TAUX_RETENUE_MAX) / 10_000).toBe(Math.max(...C.WITHHOLDING_RATES));
  });
});
