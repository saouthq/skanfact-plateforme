// 1.390.86 — La revue indépendante des achats (30/11/2026) : la marchandise entrée par une réception n'est pas une charge
// (CALCA-1), un achat daté d'un mois dont la TVA est échue le dit avant d'enregistrer (CALCA-3), et l'attestation de
// retenue d'un règlement partiel met à côté de la retenue le brut de CE règlement (CALCA-4). Montants refaits à la main.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const C = ecranDeLaPlateforme('core.js') as {
  simpleResult: (data: unknown, company: unknown, period: unknown) => { horsSuivi: number; resultat: number; cogs: number };
  breakEven: (data: unknown, company: unknown, period: unknown) => { breakEven: number | null; revenue: number; variable: number };
  tvaEchueDuMois: (data: unknown, date: string, t: string) => { moisLabel: string; echeance: string; deposee: boolean } | null;
};
const societe = { currency: 'DT', stampFee: 1, regimeTva: 'reel' };
const catalog = [{ id: 'p1', label: 'Pot de peinture', tracked: true, unitCost: 36 }];
const septembre = { from: '2026-09-01', to: '2026-09-30' };
// 43 pots reçus le 08/09 (25 + 18), facturés le 18/09 depuis les réceptions ; et 45 DT de transport sans article.
const base = () => ({
  company: societe, catalog, documents: [],
  receptions: [{ id: 'r1', status: 'validée', number: 'BR-2026-001', date: '2026-09-08', lines: [{ itemId: 'p1', label: 'Pot de peinture', qty: 43, unitPrice: 36 }] }],
  purchases: [{ id: 'a1', kind: 'facture', number: 'FP-77', date: '2026-09-18', supplierId: 's1', lines: [
    { itemId: 'p1', label: 'Pot de peinture', qty: 43, unitPrice: 36, vatRate: 19, destination: 'stock', recue: true },
    { label: 'Transport', qty: 1, unitPrice: 45, vatRate: 19, destination: 'stock' }] }],
});

describe('1.390.86 — la revue des achats', () => {
  it('la marchandise reçue par une réception n\'est pas « sans article suivi » : seul le transport l\'est', () => {
    const r = C.simpleResult(base(), societe, septembre);
    expect(r.horsSuivi).toBeCloseTo(45, 3);
    // Aucune vente : le résultat est − 45 de transport (le timbre n'est pas en jeu ici).
    expect(r.resultat).toBeCloseTo(-45, 3);
  });

  it('une marge sur coûts variables négative n\'est pas « aucune vente »', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain('Pas de seuil de rentabilité en');
    expect(app).toMatch(/b\.breakEven == null && b\.revenue > 0\s*\n\s*\? `<div class="mg-vide">/);
  });

  it('un achat daté d\'un mois dont la TVA est échue le sait ; le mois en cours et le mois dont l\'échéance vient, non', () => {
    const data = { company: societe, documents: [], purchases: [] };
    const sept = C.tvaEchueDuMois(data, '2026-09-15', '2026-11-30');
    expect(sept).toEqual({ mois: '2026-09', moisLabel: 'septembre 2026', echeance: '2026-10-28', deposee: false });
    expect(C.tvaEchueDuMois(data, '2026-10-05', '2026-11-30')?.echeance).toBe('2026-11-28');
    expect(C.tvaEchueDuMois(data, '2026-11-05', '2026-11-30')).toBeNull();
    expect(C.tvaEchueDuMois(data, '2026-10-05', '2026-11-20')).toBeNull();
    expect(C.tvaEchueDuMois({ ...data, fiscalFilings: [{ id: 'tva@2026-10-28', at: 1 }] }, '2026-09-15', '2026-11-30')?.deposee).toBe(true);
    // Un mois clôturé a sa propre porte : il refuse, on ne double pas l'avertissement.
    expect(C.tvaEchueDuMois({ ...data, closedUntil: '2026-09-30' }, '2026-09-15', '2026-11-30')).toBeNull();
    const app = lireEcran('v10/app.js');
    expect(app).toContain('const tvaEchueAchat = p.date && p.kind !== \'acompte\' ? C.tvaEchueDuMois(data, p.date, C.today()) : null;');
    expect(app).toMatch(/: tvaEchueAchat \? \[\[false, `La TVA \$\{h\(deNom\(tvaEchueAchat\.moisLabel\)\)\}/);
  });

  it('l\'attestation d\'un règlement partiel dit le brut réglé, sur lequel la retenue a porté', () => {
    const app = lireEcran('v10/app.js');
    const debut = app.indexOf('function attestationRetenue(');
    const corps = app.slice(debut, app.indexOf('\n  }\n', debut));
    expect(corps.length).toBeGreaterThan(1000);
    expect(corps).toContain('const partiel = rs.operee > 0.0005 && rs.operee < rs.due - 0.0005;');
    expect(corps).toContain('const brutRegle = C.round3(verse + rs.operee);');
    expect(corps).toMatch(/\.\.\.\(partiel \? \[\['Brut réglé'/);
    expect(corps).toMatch(/\$\{partiel \? `<tr><td>Brut réglé/);
  });
});
