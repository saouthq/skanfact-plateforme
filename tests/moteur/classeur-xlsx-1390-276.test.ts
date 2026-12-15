// (1.390.276, l'essai du comptable qui garde Sage, n° 6) La balance, le grand livre et le livre-journal du Cabinet
// s'exportent en classeur Excel. Ce que la règle tient : les montants sont des NOMBRES au format du dinar (0,000), une
// case à zéro reste vide, la ligne de total est en gras, les lignes de tête disent le dossier, la période et le filtre,
// et un libellé qui porte « & » ou « < » ne casse pas le fichier.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Fichier = { chemin: string; octets: string };
const KC = ecranDeLaPlateforme('compta.js') as {
  classeurDeTableau: (o: { feuille: string; titres: string[]; cols: [string, string][]; rows: Record<string, unknown>[]; montants: string[]; total?: Record<string, unknown> | null }) => Fichier[];
};

describe('le classeur Excel d\'un livre du Cabinet (1.390.276)', () => {
  const cols: [string, string][] = [['account', 'Compte'], ['label', 'Intitulé'], ['debit', 'Mouvements débit'], ['credit', 'Mouvements crédit']];
  const rows = [{ account: '41100000', label: 'Clients & débiteurs <divers>', debit: 8200.25, credit: 0 }, { account: '70700000', label: 'Ventes', debit: 0, credit: 8200.25 }];
  const f = KC.classeurDeTableau({ feuille: 'Balance', titres: ['Balance — Hôtel Dar Jerba', 'Du 01/01/2026 au 31/12/2026 · 2 lignes'], cols, rows, montants: ['debit', 'credit'],
    total: { account: 'Total', label: '', debit: 8200.25, credit: 8200.25 } });
  const feuille = f.find((x) => x.chemin === 'xl/worksheets/sheet1.xml')?.octets ?? '';
  const ligne = (n: number) => (new RegExp(`<row r="${n}">(.*?)</row>`).exec(feuille) ?? [])[1] ?? '';

  it('les fichiers d\'un classeur, des nombres au format du dinar, la tête qui dit la période, le total en gras', () => {
    expect(f.map((x) => x.chemin)).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
    expect(f.find((x) => x.chemin === 'xl/styles.xml')?.octets).toContain('formatCode="#,##0.000"');
    // La tête : le dossier (en gras), puis la période et le filtre ; une ligne vide ; les titres des colonnes.
    expect(ligne(1)).toBe('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Balance — Hôtel Dar Jerba</t></is></c>');
    expect(ligne(2)).toContain('Du 01/01/2026 au 31/12/2026 · 2 lignes');
    expect(ligne(3)).toBe('');
    expect(ligne(4)).toContain('<t xml:space="preserve">Mouvements crédit</t>');
    // Un montant est un nombre (style 2, « 0,000 ») ; un zéro est une case vide ; « & » et « < » sont échappés.
    expect(ligne(5)).toBe('<c r="A5" t="inlineStr"><is><t xml:space="preserve">41100000</t></is></c><c r="B5" t="inlineStr"><is><t xml:space="preserve">Clients &amp; débiteurs &lt;divers&gt;</t></is></c><c r="C5" s="2"><v>8200.25</v></c>');
    // Le total : en gras, des nombres en gras (style 3).
    expect(ligne(7)).toBe('<c r="A7" t="inlineStr" s="1"><is><t xml:space="preserve">Total</t></is></c><c r="C7" s="3"><v>8200.25</v></c><c r="D7" s="3"><v>8200.25</v></c>');
    // Les quatre lignes de tête restent visibles quand on descend dans la feuille.
    expect(feuille).toContain('<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>');
    expect(f.find((x) => x.chemin === 'xl/workbook.xml')?.octets).toContain('<sheet name="Balance" sheetId="1" r:id="rId1"/>');
  });
});
