// 1.390.97 — Le motif de la sortie d'un salarié au Cabinet (revue indépendante du 30/11/2026, CALCP-6). Le Cabinet ne
// demandait que le dernier jour : son volet de départ disait « fin de son CDI » et « Indemnité de fin de contrat — » pour un
// salarié licencié, quand l'entreprise proposait « Indemnité de licenciement (2 j × 3,67 ans) ». Le même départ donnait deux
// soldes. Les montants sont refaits à la main.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Salarie = { id: string; sortie: string; sortieMotif: string };
const KC = ecranDeLaPlateforme('compta.js') as {
  MOTIFS_SORTIE: [string, string][];
  normaliserSalarie: (s: unknown, id: string) => Salarie;
  indemniteLicenciement: (data: unknown, id: string, jour: string) => { jpa: number; annees: number; montant: number; label: string } | null;
};

describe('1.390.97 — le motif de la sortie au Cabinet', () => {
  it('le salarié du Cabinet garde le motif de sa sortie, et le perd quand la sortie est annulée', () => {
    expect(KC.MOTIFS_SORTIE.map((m) => m[0])).toEqual(['demission', 'fin-cdd', 'licenciement', 'commun', 'essai', 'retraite', 'autre']);
    expect(KC.normaliserSalarie({ nom: 'Hedi', sortie: '2026-10-31', sortieMotif: 'licenciement' }, 's1').sortieMotif).toBe('licenciement');
    expect(KC.normaliserSalarie({ nom: 'Hedi', sortie: '', sortieMotif: 'licenciement' }, 's1').sortieMotif).toBe('');
    expect(KC.normaliserSalarie({ nom: 'Hedi', sortie: '2026-10-31', sortieMotif: 'n-importe-quoi' }, 's1').sortieMotif).toBe('');
  });

  it('les motifs sont ceux de l\'entreprise, au mot près', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    const ent = app.slice(app.indexOf('const MOTIFS_SORTIE = ['), app.indexOf('const motifSortie ='));
    for (const [k, l] of KC.MOTIFS_SORTIE) expect(ent).toContain(`['${k}', '${l.replace(/'/g, "\\'")}']`);
  });

  it('un licenciement porte son indemnité au volet du départ, celle du solde de tout compte (CALCP-6)', () => {
    // Entré le 01/02/2023, licencié le 31/10/2026 : 3 ans et 8 mois. 1 000 DT de brut sur 26 jours ; 2 jours par année :
    // le salaire d'un jour est celui de l'indemnité de congés.
    const data = { employees: [{ id: 's1', name: 'Hedi', hireDate: '2023-02-01', endDate: '2026-10-31', grossSalary: 1000, sortieMotif: 'licenciement' }],
      payslips: [], leaves: [], payrollSettings: { indemniteJoursParAn: 2 } };
    const lic = KC.indemniteLicenciement(data, 's1', '2026-10-31');
    expect(lic?.jpa).toBe(2);
    expect(lic?.annees).toBe(3.67);
    expect(lic?.montant).toBeGreaterThan(0);
    expect(KC.indemniteLicenciement({ ...data, employees: [{ ...data.employees[0], sortieMotif: 'demission' }] }, 's1', '2026-10-31')).toBeNull();
    // L'écran du Cabinet : la fenêtre demande le motif, le volet calcule l'indemnité, la fenêtre des taux règle le barème.
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain('id="pa-sortie-motif"');
    expect(cab).toMatch(/if \(!m\.value\) return refus\(m, 'Choisis le motif de sa sortie/);
    expect(cab).toContain('lic = KC.indemniteLicenciement(data, x.id, x.sortie);');
    expect(cab).toMatch(/\['indemniteJoursParAn', 'Indemnité de licenciement \(jours par année\)', 'pa\.indemnite'\]/);
    expect(cab).toMatch(/sortieMotif: x\.sortieMotif \|\| autres\(x\.id\)\.sortieMotif \|\| ''/);
  });
});
