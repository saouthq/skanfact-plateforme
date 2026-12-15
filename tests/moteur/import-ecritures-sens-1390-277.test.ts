// (1.390.277, l'essai du comptable qui garde Sage, n° 5) Un export d'écritures de Sage ne porte pas « Débit » et « Crédit » :
// un « Montant » et son « Sens » (D ou C), des titres longs (« N° compte général », « Libellé écriture ») et des dates
// collées (100326 pour le 10/03/2026). Ce que la règle tient : le fichier se lit tel que Sage le sort, chaque pièce
// tombe juste au millime, et un sens qu'on ne sait pas lire n'est jamais deviné — la ligne est nommée.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; tiers: string; debit: number; credit: number };
type Analyse = { motif: string; compte: { nouvelles: number }; ignorees: { ligne: number; motif: string }[];
  pieces: { journal: string; piece: string; date: string; ecart: number; lignes: Ligne[] }[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number, o: Record<string, unknown>) => unknown;
  analyserImportEcritures: (livre: unknown, texte: string) => Analyse;
  dateDepuisCsv: (v: string) => string;
};

describe('un export d\'écritures de Sage, « Montant » et « Sens » (1.390.277)', () => {
  it('Montant et Sens rangent chaque ligne au débit ou au crédit, les titres de Sage et les dates JJMMAA se lisent', () => {
    const texte = ['Code journal;Date;N° pièce;N° compte général;N° compte tiers;Libellé écriture;Montant;Sens',
      'VT;100326;FA-12;41100000;Hôtel Ulysse;Facture Hôtel Ulysse;1 190,007;D',
      'VT;100326;FA-12;70600000;;Facture Hôtel Ulysse;1 000,006;C',
      'VT;100326;FA-12;43670000;;TVA collectée;190,001;C',
      'BQ;02042026;VIR-3;53200000;;Virement Hôtel Ulysse;1 190,007;Débit',
      'BQ;02042026;VIR-3;41100000;Hôtel Ulysse;Virement Hôtel Ulysse;1 190,007;Crédit',
      'OD;30042026;OD-9;62700000;;Frais bancaires;12,500;X'].join('\r\n');
    const a = KC.analyserImportEcritures(KC.livreVide('D', 2026, {}), texte);
    expect(a.motif).toBe('');
    expect(a.pieces.map((p) => [p.journal, p.piece, p.date, p.ecart])).toEqual([
      ['VT', 'FA-12', '2026-03-10', 0], ['BQ', 'VIR-3', '2026-04-02', 0]]);
    expect(a.pieces[0]?.lignes.map((l) => [l.compte, l.tiers, l.debit, l.credit])).toEqual([
      ['41100000', 'Hôtel Ulysse', 1190.007, 0], ['70600000', '', 0, 1000.006], ['43670000', '', 0, 190.001]]);
    expect(a.pieces[1]?.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([['53200000', 1190.007, 0], ['41100000', 0, 1190.007]]);
    // Le sens « X » ne se devine pas : sa ligne est nommée, avec son numéro dans le fichier.
    expect(a.ignorees).toEqual([{ ligne: 7, motif: 'le sens « X » n\'est ni D (débit) ni C (crédit)' }]);
  });

  it('sans colonne de sens, un montant négatif est au crédit ; les dates collées : AAAAMMJJ, JJMMAAAA, JJMMAA', () => {
    const texte = ['Journal;Date;Pièce;Compte;Libellé;Montant', 'OD;20260115;OD-1;627;Frais;12,500', 'OD;20260115;OD-1;532;Frais;-12,500'].join('\n');
    const a = KC.analyserImportEcritures(KC.livreVide('D', 2026, {}), texte);
    expect(a.pieces.map((p) => [p.date, p.ecart, p.lignes.map((l) => [l.compte, l.debit, l.credit])])).toEqual([
      ['2026-01-15', 0, [['627', 12.5, 0], ['532', 0, 12.5]]]]);
    expect(['20260115', '15012026', '150126', '310226', '19990101'].map(KC.dateDepuisCsv)).toEqual(['2026-01-15', '2026-01-15', '2026-01-15', '310226', '1999-01-01']);
  });
});
