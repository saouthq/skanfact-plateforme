// 1.390.385 — Les titres de colonnes des fichiers de Sage (essai « Nejla », N1 et N14). Une balance dont la colonne
// s'appelle « Intitulé des comptes » perdait ses noms en silence (« TFP et FOPROLOS à payer » devenait « État — obligations
// cautionnées »), et un journal « Montant débit / Montant crédit » était refusé. La reconnaissance plus souple ne prend
// jamais une colonne pour une autre : ni le rang d'une ligne pour le numéro d'une écriture, ni la date de valeur d'un relevé.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Reprise = { motif: string; lignes: { compte: string; libelle: string; debit: number; credit: number }[]; balance: { colonnes: string; colonnesIgnorees: string[]; sansNom: boolean } };
type Analyse = { motif: string; pieces: { piece: string; ecart: number; lignes: { compte: string; debit: number; credit: number }[] }[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number, o: Record<string, unknown>) => unknown;
  rangeesDeTexte: (t: string) => string[][];
  repriseDepuisBalance: (rows: string[][], fichier: string) => Reprise;
  planDepuisRangees: (rows: string[][]) => { motif: string; comptes?: { compte: string; libelle: string }[] };
  detailParTiers: (rows: string[][], lignes: unknown[], fichier: string) => { motif: string; lignes?: { compte: string; tiers?: string; debit: number }[] };
  analyserImportEcritures: (livre: unknown, texte: string) => Analyse;
  colonnesReleve: (tete: string[]) => { colonnes: Record<string, number>; manque: string[] };
  releveDepuisCsv: (rows: string[][]) => { motif: string; lignes: { date: string; montant: number }[] };
};
const rangees = (...l: string[]) => KC.rangeesDeTexte(l.join('\r\n'));

describe('1.390.385 — les titres d\'une balance de Sage (N1)', () => {
  const balance = (titreNom: string) => rangees(`Numéro de compte;${titreNom};Mouvements débit;Mouvements crédit;Solde débit;Solde crédit;Zone libre`,
    '437100;TFP et FOPROLOS à payer;900,000;1 350,250;;450,250;', '282230;Amort. matériel médical;;1 200,125;;1 200,125;x', '532000;BIAT;5 000,000;3 349,625;1 650,375;;');

  it('« Intitulé des comptes » donne son nom à chaque compte, et la colonne que personne n\'a lue se dit', () => {
    for (const titre of ['Intitulé des comptes', 'Libellé des comptes', 'Nom de compte', 'Désignation du compte', 'Intitulé du compte général', 'Intitulé']) {
      const r = KC.repriseDepuisBalance(balance(titre), 'b.xlsx');
      expect(r.motif, titre).toBe('');
      expect(r.lignes.map((l) => [l.compte, l.libelle, l.debit, l.credit]), titre).toEqual([['437100', 'TFP et FOPROLOS à payer', 0, 450.25], ['282230', 'Amort. matériel médical', 0, 1200.125], ['532000', 'BIAT', 1650.375, 0]]);
      expect([r.balance.colonnes, r.balance.sansNom, r.balance.colonnesIgnorees], titre).toEqual(['soldes', false, ['Zone libre']]);
    }
    // Un titre que rien ne reconnaît : les noms manquent, et l'écran le dira.
    const r = KC.repriseDepuisBalance(balance('Rubrique'), 'b.xlsx');
    expect([r.balance.sansNom, r.balance.colonnesIgnorees]).toEqual([true, ['Rubrique', 'Zone libre']]);
  });

  it('le plan et la balance des tiers se lisent de même, « Compte » et « Compte tiers » côte à côte sans se confondre', () => {
    expect(KC.planDepuisRangees(rangees('N° des comptes;Intitulé des comptes', '437100;TFP et FOPROLOS à payer')).comptes).toEqual([{ compte: '437100', libelle: 'TFP et FOPROLOS à payer' }]);
    const t = KC.detailParTiers(rangees('Compte;Compte tiers;Intitulé des tiers;Solde débit;Solde crédit', '411000;CAGRO;Agro Sahel;19 500,000;', '411000;CMEUB;Meubles Dridi;8 000,000;'),
      [{ compte: '411000', libelle: 'Clients', debit: 27500, credit: 0 }], 't.xlsx');
    expect(t.motif).toBe('');
    expect(t.lignes?.map((l) => [l.compte, l.tiers, l.debit])).toEqual([['411000', 'Agro Sahel', 19500], ['411000', 'Meubles Dridi', 8000]]);
  });
});

describe('1.390.385 — les titres d\'un journal de Sage (N14)', () => {
  it('« Montant débit » et « Montant crédit » se lisent, avec ou sans leurs accents', () => {
    for (const [d, c, piece] of [['Montant débit', 'Montant crédit', 'N° pièce'], ['Montant debit', 'Montant credit', 'N°pièce'], ['Débit TND', 'Crédit TND', 'Pièce']]) {
      const a = KC.analyserImportEcritures(KC.livreVide('D', 2029, {}), [`Date;Code journal;${piece};N° compte général;Compte tiers;Libellé écriture;${d};${c}`,
        '17/01/2029;AC;PE-552;615000;;Pneus;2 341,000;', '17/01/2029;AC;PE-552;436600;;Pneus;444,600;', '17/01/2029;AC;PE-552;401000;Pneus Express;Pneus;;2 785,600'].join('\r\n'));
      expect(a.motif, d).toBe('');
      expect(a.pieces.map((p) => [p.piece, p.ecart, p.lignes.map((l) => [l.compte, l.debit, l.credit])]), d)
        .toEqual([['PE-552', 0, [['615000', 2341, 0], ['436600', 444.6, 0], ['401000', 0, 2785.6]]]]);
    }
  });

  it('le rang de la ligne (« N. ») n\'est pas le numéro d\'une écriture : la pièce reste entière', () => {
    const a = KC.analyserImportEcritures(KC.livreVide('D', 2029, {}), ['N.;Date;Journal;Pièce;Compte;Débit;Crédit', '1;17/01/2029;AC;PE-552;615000;2 341,000;', '2;17/01/2029;AC;PE-552;436600;444,600;', '3;17/01/2029;AC;PE-552;401000;;2 785,600'].join('\r\n'));
    expect(a.pieces.map((p) => [p.piece, p.ecart])).toEqual([['PE-552', 0]]);
  });

  it('un relevé de banque lit « Montant débit » ; « Date de valeur » n\'y passe jamais pour la date', () => {
    const r = KC.releveDepuisCsv(rangees('Date;Libellé;Montant débit;Montant crédit', '05/01/2029;PRLV STEG;85,125;', '06/01/2029;VIR RECU;;120,000'));
    expect([r.motif, r.lignes.map((l) => l.montant)]).toEqual(['', [-85.125, 120]]);
    expect(KC.colonnesReleve(['Date de valeur', 'Date d\'opération', 'Libellé', 'Montant']).colonnes).toEqual({ libelle: 2, montant: 3 });
  });
});
