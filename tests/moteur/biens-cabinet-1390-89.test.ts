// 1.390.89 — Les biens d'un dossier tenu au Cabinet (revue indépendante du 30/11/2026, CALCC-4, CALCC-6, CALCC-7,
// CALCC-9). Les montants sont refaits à la main, en base 360.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const KC = ecranDeLaPlateforme('compta.js') as Obj;
// 45 000,002 DT sur 5 ans depuis le 01/07/2024 : 9 000,0004 par an.
// Le plan arrondit chaque annuité : 2024 = 4 500,000 ; 2025 = 9 000,000 → 13 500,000 au 31/12/2025.
// D'un seul tenant : 45 000,002 × 540 / 1 800 = 13 500,0006 → 13 500,001 — un millime que les dotations n'écrivent pas.
const bien = { id: 'b1', libelle: 'Pont élévateur', valeur: 45000.002, duree: 5, dateMiseEnService: '2024-07-01', compte: '224' };

describe('1.390.89 — les biens d\'un dossier tenu au Cabinet', () => {
  it('le cumul à une fin d\'exercice est celui du plan (les dotations écrites), pas un calcul d\'un seul tenant (CALCC-6)', () => {
    expect(KC.cumulDuBien(bien, '2025-12-31')).toBe(13500);
    // En cours d'année : le plan au 31/12/2025 + ce que l'année a couru (18 000,001 − 13 500,001 = 4 500,000).
    expect(KC.cumulDuBien(bien, '2026-06-30')).toBe(18000);
    expect(KC.cumulDuBien(bien, '2024-12-31')).toBe(4500);
  });

  it('une ligne au compte d\'immobilisation sans fiche fait tomber le contrôle de clôture (CALCC-9)', () => {
    const achat = { id: 'e1', journal: 'AC', date: '2026-03-10', piece: 'ACH-7', statut: 'validee', lignes: [
      { compte: '224', libelle: 'Compresseur', debit: 6000, credit: 0 }, { compte: '401', libelle: 'Fournisseur', debit: 0, credit: 6000 }] };
    const L = { ...KC.livreVide('d', 2026), ecritures: [achat], immobilisations: [] };
    L.plan.push({ compte: '22', role: 'immobilisations' });
    expect(KC.immobilisationsACreer(L, 2026).length).toBe(1);
    const c = KC.controlesCloture(L, {}).find((x: Obj) => x.id === 'dotations');
    expect(c.ok).toBe(false);
    expect(c.detail).toMatch(/1 ligne au compte d'immobilisation sans fiche : ce bien ne s'amortit nulle part.*Onglet Immobilisations\./);
  });

  it('la reprise compare le bien à SON compte 28 (2824 pour un 224), pas à tous les 28 (CALCC-7)', () => {
    const app = lireEcran('v10/cabinet/app.js');
    // (1.390.385) Une seule fonction pour la fiche et pour le tableau collé.
    expect(app).toContain('const amortDe = compte => compteAmortDe(s.livre, compte);');
    const debut = app.indexOf('function compteAmortDe(livre, compte) {');
    expect(debut).toBeGreaterThan(0);
    expect(app.slice(debut, debut + 400)).toContain("const cible = '28' + String(compte || '').slice(1);");
    expect(app).toContain('<input name="compteAmort" value="${esc(amortInitial)}" list="im-c1">');
    expect(app).toContain('const comptAm = String(p.compteAmort || \'28\'), repris = f.reprise ? deja28De(comptAm) : 0;');
    expect(app).not.toContain('le compte 28 en reprend');
  });

  it('« + Une écriture » sur un mois tout saisi ouvre la grille (CALCC-4)', () => {
    const app = lireEcran('v10/cabinet/app.js');
    expect(app).toContain("if (!$('#sa-date') || $('#sa-date').closest('[hidden]')) { montrerLaGrille(); drawLivres(view, dossier); }");
  });
});
