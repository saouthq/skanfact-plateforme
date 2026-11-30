// 1.390.94 — Le lettrage et l'inventaire d'un dossier tenu au Cabinet (revue indépendante du 30/11/2026, CALCC-2,
// CALCC-3, CALCC-10).
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const KC = ecranDeLaPlateforme('compta.js') as Obj;
const ligne = (piece: string, date: string, debit: number, credit: number, tiers = '', lettre = '') =>
  ({ account: '411', piece, date, debit, credit, tiers, tiersId: tiers ? 't-' + tiers : '', lettre });

describe('1.390.94 — le lettrage et l\'inventaire du Cabinet', () => {
  it('une lettre qui relie une facture sans client à son règlement se juge en entier : elle se solde (CALCC-3)', () => {
    const l = KC.lettrageDepuisLignes([ligne('FV-001', '2026-01-10', 1840.01, 0, '', 'B'), ligne('BQ-0216', '2026-02-05', 0, 1840.01, 'Alpha', 'B')], '411', '2026-11-30');
    expect(l.lettragesFaux).toEqual([]);
    // Une lettre qui ne se solde vraiment pas reste nommée, avec ses tiers.
    const f = KC.lettrageDepuisLignes([ligne('FV-002', '2026-01-10', 100, 0, 'Alpha', 'C'), ligne('BQ-0300', '2026-02-05', 0, 60, '', 'C')], '411', '2026-11-30');
    expect(f.lettragesFaux.map((x: Obj) => [x.lettre, x.tiers, x.ecart])).toEqual([['C', 'Alpha', 40]]);
  });

  it('sur « Un mois », le lettrage lit le livre depuis le début de l\'exercice jusqu\'à la fin du mois (CALCC-2)', () => {
    const app = lireEcran('v10/cabinet/app.js');
    const debut = app.indexOf('function vueLettrage(lignes) {');
    const corps = app.slice(debut, app.indexOf('const l = KC.lettrageDepuisLignes(lignes, prefixe, K.today());', debut));
    expect(corps.length).toBeGreaterThan(100);
    expect(corps.length).toBeLessThan(2500);
    expect(corps).toContain("const auJour = P.source === 'livre' && (P.avant || []).length ? P.au : '';");
    expect(corps).toContain('if (auJour) lignes = [...P.avant, ...lignes];');
  });

  it('un coût d\'inventaire au-delà du millime est refusé, pas arrondi en silence (CALCC-10)', () => {
    const r = KC.lignesInventaireDepuisTexte('C1;Article C;10;245,0321\nC2;Article D;5;12,5');
    expect(r.refus.map((x: Obj) => x.motif)).toEqual(['Ligne 1 (Article C) : « 245,0321 » a plus de trois décimales ; un coût se dit au millime.']);
    expect(KC.lignesInventaireDepuisTexte('C1;Article C;10;245,032').refus).toEqual([]);
  });
});
