// (1.390.450) Les cases d'un tableur telles qu'on les reçoit : un guillemet au milieu d'un libellé (« TUYAU 1/2" »), un texte sur
// plusieurs lignes, un caractère de contrôle écrit « _x000D_ » par un autre logiciel. Le découpage est le même pour l'entreprise et pour
// le Cabinet (`rangeesBrutes`) ; les fichiers sont inventés.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Rangee = string[] & { no: number };
const KC = ecranDeLaPlateforme('compta.js') as unknown as {
  rangeesDeTexte: (t: string) => Rangee[];
  repriseDepuisBalance: (rows: string[][], fichier: string) => { motif: string; lignes: { compte: string; libelle: string; debit: number; credit: number }[] };
  releveDepuisCsv: (rows: string[][]) => { motif: string; lignes: { date: string; libelle: string; montant: number }[]; ignorees: { ligne: number }[] };
  texteDeClasseur: (lire: (nom: string) => string | null) => { ok: boolean; texte: string };
};
const C = ecranDeLaPlateforme('core.js') as { decouperTableau: (t: string, sep: string | null) => string[][] };
const cases = (t: string) => KC.rangeesDeTexte(t).map((r) => [r.no, ...r]);

describe('les cases d\'un tableur, telles qu\'on les reçoit', () => {
  it('un guillemet au milieu d\'un libellé est un caractère : les lignes suivantes restent là', () => {
    const balance = ['Compte;Intitulé;Débit;Crédit', '223100;TUYAU 1/2" PVC;120,500;', '223200;"Raccord 3/4"" laiton";30,000;', '401000;Écran 24";;150,500'].join('\n');
    const r = KC.repriseDepuisBalance(KC.rangeesDeTexte(balance), 'balance.csv');
    expect(r.motif).toBe('');
    expect(r.lignes.map((l) => [l.compte, l.libelle, l.debit, l.credit])).toEqual([['223100', 'TUYAU 1/2" PVC', 120.5, 0], ['223200', 'Raccord 3/4" laiton', 30, 0], ['401000', 'Écran 24"', 0, 150.5]]);
    // Un guillemet en tête de case, jamais refermé, ou suivi d'autre chose : du texte ordinaire aussi.
    expect(cases('A;B\n"Premium" pack;1\n"ouvert;2\nfin;3')).toEqual([[1, 'A', 'B'], [2, '"Premium" pack', '1'], [3, '"ouvert', '2'], [4, 'fin', '3']]);
    // Une espace autour des guillemets : la case reste protégée, son séparateur aussi.
    expect(cases('"Nom", "Ville"\n"Ben Salah, Ali" , Sfax')).toEqual([[1, 'Nom', 'Ville'], [2, 'Ben Salah, Ali', ' Sfax']]);
  });

  it('un numéro écrit « ="00123" » garde ses zéros, sans le signe ni les guillemets', () => {
    expect(cases('Code;Nom\n="00123";Vis\n"=""0042""";Écrou\n="1;2";x\n=A1&"b";y')).toEqual([[1, 'Code', 'Nom'], [2, '00123', 'Vis'], [3, '0042', 'Écrou'], [4, '="1', '2"', 'x'], [5, '=A1&"b"', 'y']]);
    expect([...(C.decouperTableau('="6191234567890"\t3', '\t')[0] ?? [])]).toEqual(['6191234567890', '3']);
  });

  it('un libellé sur deux lignes tient en une, et le numéro reste celui du tableur', () => {
    const releve = ['Date;Libellé;Débit;Crédit', '02/12/2026;"VIREMENT RECU\r\nSOTUVER SA";;1 250,500', '', '03/12/2026;"CARTE\n\nSHELL";45,000;', 'x;AGIOS;1;'].join('\r\n');
    const rows = KC.rangeesDeTexte(releve);
    expect(rows.map((r) => r.no)).toEqual([1, 2, 4, 5]);
    const r = KC.releveDepuisCsv(rows);
    expect(r.lignes.map((l) => [l.date, l.libelle, l.montant])).toEqual([['2026-12-02', 'VIREMENT RECU SOTUVER SA', 1250.5], ['2026-12-03', 'CARTE SHELL', -45]]);
    expect(r.ignorees.map((x) => x.ligne)).toEqual([5]);
  });

  it('un caractère de contrôle écrit « _x000D_ » se lit comme lui, et « _x005F_ » rend le souligné', () => {
    const feuille = (c: string) => `<worksheet><sheetData><row r="1">${c}</row></sheetData></worksheet>`;
    const lire = (n: string) => ({ 'xl/workbook.xml': '<workbook><sheets/></workbook>',
      'xl/worksheets/sheet1.xml': feuille('<c r="A1" t="s"><v>0</v></c><c r="B1" t="str"><v>REF_x005F_x000D_9_x0007_</v></c><c r="C1" t="inlineStr"><is><t>PO_x1234_A</t></is></c>'),
      'xl/sharedStrings.xml': '<sst><si><t>Brake pad_x000D_\nfront</t></si></sst>' } as Record<string, string>)[n] ?? null;
    const lu = KC.texteDeClasseur(lire);
    expect(lu.ok).toBe(true);
    expect(cases(lu.texte)).toEqual([[1, 'Brake pad front', 'REF_x000D_9', 'PO_x1234_A']]);
    expect(C.decouperTableau(lu.texte, ';')[0]?.[0]).toBe('Brake pad\nfront');
  });
});
