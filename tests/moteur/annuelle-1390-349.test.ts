// La déclaration annuelle d'employeur d'une année finie se prépare dès le 1er janvier (1.390.349 ; essai comptable T50).
// Le 31/01/2029, celle de 2028 (due le 30/04) n'était nulle part dans la Paie : `socialDue` ne l'annonçait qu'à soixante
// jours de sa date. L'exemple a des bulletins jusqu'en 2026 : le 15/01/2027, sa déclaration de 2026 est à faire (pas en
// retard) ; le 20/12/2026, l'année n'est pas finie, elle ne l'est pas encore.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Due = { id: string; late: boolean; dueDate: string };
const C = ecranDeLaPlateforme('core.js') as { DEFAULT_COMPANY: object; socialDue: (d: unknown, jour: string) => Due[] };
const D = ecranDeLaPlateforme('demo.js') as { buildDemoData: (c: object, jour: string) => unknown };

describe('la déclaration annuelle d\'une année finie (1.390.349)', () => {
  it('dès le 1er janvier, l\'année finie est à déclarer ; pas avant la fin de l\'année', () => {
    const d = D.buildDemoData({ ...C.DEFAULT_COMPANY }, '2026-09-28');
    const janvier = C.socialDue(d, '2027-01-15').find((x) => x.id === 'employeur-2026');
    expect(janvier).toMatchObject({ late: false });
    expect(janvier?.dueDate.startsWith('2027-')).toBe(true);
    expect(C.socialDue(d, '2026-12-20').map((x) => x.id)).not.toContain('employeur-2026');
  });
});
