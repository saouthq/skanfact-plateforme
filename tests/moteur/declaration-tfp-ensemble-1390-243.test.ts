// (1.390.243, essai A) La TFP et le FOPROLOS que l'écriture de paie porte ENSEMBLE au 4335, sans bulletin au cabinet pour
// les séparer (la gérante fait sa paie, le mandat ne la comprend pas) : leur somme se sait et entre dans le total de la
// déclaration, sur une ligne qui dit qu'elle porte les deux. Avant, ils restaient « à vérifier » et hors du total
// (139,500 DT de moins chaque mois), et la déclaration se disait « payée » sans eux.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Case = { montant: number | null };
type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; lignes: Ligne[] };
type Livre = { ecritures?: Ecriture[] };
type LigneF = { libelle: string; montant: number | null };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: unknown, periode: string) => { cases: Record<string, Case> };
  formulaireMensuel: (livre: unknown, decl: unknown) => { rubriques: { id: string; lignes: LigneF[] }[]; recap: { cle: string; libelle: string; montant: number | null }[]; total: number; manquent: string[] };
};

// La paie de septembre 2028 de la quincaillerie : brut 4 650,000 ; retenue 508,709 ; TFP et FOPROLOS 139,517 ensemble.
const paie = (statut: string): Ecriture => ({ id: 'p9', date: '2028-09-30', journal: 'PAIE', statut, lignes: [
  { compte: '641', debit: 4650, credit: 0 },
  { compte: '6451', debit: 769.29, credit: 0 },
  { compte: '661', debit: 139.517, credit: 0 },
  { compte: '4321', debit: 0, credit: 508.709 },
  { compte: '431', debit: 0, credit: 1194.585 },
  { compte: '4335', debit: 0, credit: 139.517 },
  { compte: '421', debit: 0, credit: 3715.996 },
] });

describe('la TFP et le FOPROLOS portés ensemble au 4335', () => {
  it('une ligne pour les deux, comptée dans le total ; le FOPROLOS renvoie à elle', () => {
    const livre = KC.livreVide('d1', 2028);
    livre.ecritures = [paie('validee')];
    const decl = KC.declarationMensuelle(livre, '2028-09');
    // Les cases gardent ce qui ne se sait pas : chacune seule est inconnue.
    expect(decl.cases.tfp?.montant).toBeNull();
    expect(decl.cases.foprolos?.montant).toBeNull();
    const f = KC.formulaireMensuel(livre, decl);
    const tfp = f.rubriques.find((r) => r.id === 'tfp')?.lignes[0];
    expect(tfp?.montant).toBe(139.517);
    expect(tfp?.libelle).toBe('TFP et FOPROLOS ensemble (compte 4335)');
    expect(f.rubriques.find((r) => r.id === 'foprolos')?.lignes[0]?.libelle).toBe('Compris avec la TFP, ligne au-dessus');
    expect(f.recap.filter((r) => /TFP|FOPROLOS/.test(r.libelle)).map((r) => [r.libelle, r.montant])).toEqual([['TFP et FOPROLOS, ensemble', 139.517]]);
    expect(f.total).toBe(648.226);
    expect(f.manquent).not.toContain('FOPROLOS');
  });

  it('une paie au brouillard ne compte pas encore ; un mois sans paie n\'invente rien', () => {
    const livre = KC.livreVide('d1', 2028);
    livre.ecritures = [paie('brouillard')];
    const f = KC.formulaireMensuel(livre, KC.declarationMensuelle(livre, '2028-09'));
    expect(f.recap.find((r) => r.cle === 'tfp')?.montant ?? null).toBeNull();
    expect(f.total).toBe(0);
    const vide = KC.livreVide('d2', 2028);
    const g = KC.formulaireMensuel(vide, KC.declarationMensuelle(vide, '2028-09'));
    expect(g.recap.filter((r) => r.cle === 'tfp' || r.cle === 'foprolos').map((r) => [r.libelle, r.montant])).toEqual([['Taxe de formation professionnelle', null], ['FOPROLOS', null]]);
  });
});
