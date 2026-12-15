// (1.390.289, essai B n° 32) Les à-nouveaux d'un client qui ne lettre pas : une seule ligne « non lettré » par client, et
// le rapprochement de janvier disait « Rien dans le livre au même montant » pour 22 virements sur 24. Quand les pièces
// les plus récentes d'un tiers font exactement son solde, elles rouvrent une par une ; sinon la ligne unique reste.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; libelle?: string; debit: number; credit: number; tiers?: string; lettre?: string };
type Ecr = { id: string; date: string; journal?: string; piece: string; statut: string; lignes: Ligne[] };
type Livre = { ecritures: Ecr[]; exercice: { du: string; au: string; annee: number } };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  anouveauxDe: (livre: Livre, o?: Record<string, unknown>) => { lignes: Ligne[]; equilibre: boolean };
  lettrageAuto: (livre: Livre, compte: string, o?: Record<string, unknown>) => { poses: { ecritures: string[] }[]; restent: number };
};
const ecr = (id: string, date: string, piece: string, lignes: Ligne[]): Ecr => ({ id, date, journal: 'VT', piece, statut: 'validee', lignes });
const vente = (id: string, date: string, piece: string, tiers: string, m: number) => ecr(id, date, piece, [{ compte: '411', debit: m, credit: 0, tiers }, { compte: '706', debit: 0, credit: m }]);

describe('les à-nouveaux des tiers, pièce par pièce', () => {
  it('les factures encore dues rouvrent une par une ; un règlement partiel garde la ligne unique ; le total ne change pas', () => {
    const livre = KC.livreVide('d1', 2028);
    livre.ecritures.push(
      vente('f1', '2028-10-05', 'FAC-2028-101', 'Hôtel Ulysse', 1214.376),
      vente('f2', '2028-11-07', 'FAC-2028-118', 'Hôtel Ulysse', 903.118),
      vente('f3', '2028-12-09', 'FAC-2028-131', 'Hôtel Ulysse', 2006.407),
      ecr('r1', '2028-11-20', 'VIR-1120', [{ compte: '532', debit: 1214.376, credit: 0 }, { compte: '411', debit: 0, credit: 1214.376, tiers: 'Hôtel Ulysse' }]),
      vente('g1', '2028-11-02', 'FAC-2028-110', 'Café Jasmin', 500.125),
      vente('g2', '2028-12-02', 'FAC-2028-125', 'Café Jasmin', 300.25),
      ecr('r2', '2028-12-15', 'CHQ-1215', [{ compte: '532', debit: 100, credit: 0 }, { compte: '411', debit: 0, credit: 100, tiers: 'Café Jasmin' }]),
      ecr('a1', '2028-12-11', 'FA-7781', [{ compte: '6061', debit: 250.5, credit: 0 }, { compte: '401', debit: 0, credit: 250.5, tiers: 'STEG' }]),
      ecr('a2', '2028-12-20', 'FA-7802', [{ compte: '6061', debit: 120.25, credit: 0 }, { compte: '401', debit: 0, credit: 120.25, tiers: 'STEG' }]),
    );
    const an = KC.anouveauxDe(livre);
    expect(an.equilibre).toBe(true);
    const tiers = an.lignes.filter((l) => l.compte === '411' || l.compte === '401').map((l) => [l.compte, l.libelle, l.debit, l.credit]);
    expect(tiers).toEqual([
      ['401', 'STEG — FA-7781 du 11/12/2028', 0, 250.5], ['401', 'STEG — FA-7802 du 20/12/2028', 0, 120.25],
      ['411', 'Café Jasmin — non lettré', 700.375, 0],
      ['411', 'Hôtel Ulysse — FAC-2028-118 du 07/11/2028', 903.118, 0], ['411', 'Hôtel Ulysse — FAC-2028-131 du 09/12/2028', 2006.407, 0],
    ]);
  });

  it('en janvier, le virement de la facture de décembre se lettre avec SA ligne d\'à-nouveau', () => {
    const livre = KC.livreVide('d2', 2029);
    const an = [{ compte: '411', libelle: 'Hôtel Ulysse — FAC-2028-118 du 07/11/2028', debit: 903.118, credit: 0, tiers: 'Hôtel Ulysse' },
      { compte: '411', libelle: 'Hôtel Ulysse — FAC-2028-131 du 09/12/2028', debit: 2006.407, credit: 0, tiers: 'Hôtel Ulysse' },
      { compte: '110', debit: 0, credit: 2909.525 }];
    livre.ecritures.push({ id: 'an', date: '2029-01-01', journal: 'AN', piece: 'AN-2029', statut: 'validee', lignes: an },
      ecr('v', '2029-01-03', 'VIR-0103', [{ compte: '532', debit: 2006.407, credit: 0 }, { compte: '411', debit: 0, credit: 2006.407, tiers: 'Hôtel Ulysse' }]));
    const r = KC.lettrageAuto(livre, '411', { jours: 365 });
    expect(r.poses.map((p) => p.ecritures)).toEqual([['an', 'v']]);
    expect(livre.ecritures[0]?.lignes.map((l) => !!l.lettre)).toEqual([false, true, false]);
  });
});
