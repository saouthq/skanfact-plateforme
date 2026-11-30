// 1.390.88 — La TVA d'un dossier tenu au Cabinet (revue indépendante du 30/11/2026, CALCC-1, CALCC-5, CALCC-8).
// CALCC-1 : une balance d'ouverture qui porte un crédit de TVA (4366) et la TVA de décembre à payer (4365) avait la FORME
// d'une écriture de déclaration : janvier cochait « ✓ Écriture du mois passée » et plus aucun bouton ne l'écrivait.
// CALCC-8 : les ventes créditent un sous-compte par taux (43671, 43672) ; l'écriture du mois débitait le 4367 seul, et le
// bilan rangeait le 4367 débiteur à l'actif et les 4367x créditeurs au passif — une créance qui n'existe pas.
// CALCC-5 : « ce dossier n'a qu'un compte de TVA collectée » sur un dossier qui en tient trois.
// Les montants sont refaits à la main.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; source?: string; lignes: Ligne[] };
type Livre = { ecritures?: Ecriture[]; plan?: { compte: string; libelle?: string }[] };
type Decl = { ecritureExistante: string; collecteeParCompte: { compte: string; montant: number }[]; parTaux: unknown; cases: Record<string, { montant: number | null }> };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: unknown, periode: string) => Decl;
  ecritureDeclaration: (livre: unknown, decl: unknown) => { lignes: Ligne[] };
  ecritureComplementDeclaration: (livre: unknown, decl: unknown) => { lignes: Ligne[] } | null;
  formulaireMensuel: (livre: unknown, decl: unknown) => { rubriques: { id: string; lignes: { cle: string; note: string }[] }[] };
};
const e = (id: string, date: string, journal: string, lignes: [string, number, number][], x: Partial<Ecriture> = {}): Ecriture =>
  ({ id, date, journal, statut: 'validee', lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })), ...x });
const livreAvec = (ecritures: Ecriture[], plan?: string[]) => {
  const l = KC.livreVide('d', 2026);
  l.ecritures = ecritures;
  if (plan) l.plan = [...(l.plan || []), ...plan.map((compte) => ({ compte, libelle: 'TVA collectée' }))];
  return l;
};
// La reprise : 850 de crédit de TVA, 640,250 de TVA de décembre à payer (les autres comptes n'importent pas ici).
const ouverture = e('an', '2026-01-01', 'AN', [['4366', 850, 0], ['4365', 0, 640.25], ['512', 0, 209.75]], { source: 'an' });
// Janvier : 1 000 HT à 19 % (190) et 200 HT à 7 % (14), deux sous-comptes par taux.
const ventes = [
  e('v1', '2026-01-10', 'VT', [['411', 1190, 0], ['706', 0, 1000], ['43671', 0, 190]]),
  e('v2', '2026-01-20', 'VT', [['411', 214, 0], ['706', 0, 200], ['43672', 0, 14]]),
];

describe('1.390.88 — la TVA d\'un dossier tenu au Cabinet', () => {
  it('une balance d\'ouverture n\'est pas l\'écriture de déclaration de janvier (CALCC-1)', () => {
    const decl = KC.declarationMensuelle(livreAvec([ouverture, ...ventes]), '2026-01');
    expect(decl.ecritureExistante).toBe('');
    expect(decl.cases.tvaCollectee?.montant).toBe(204);
  });

  it('l\'écriture du mois solde chaque sous-compte de TVA collectée, pas le 4367 (CALCC-8)', () => {
    const livre = livreAvec([ouverture, ...ventes], ['43671', '43672']);
    const decl = KC.declarationMensuelle(livre, '2026-01');
    expect(decl.collecteeParCompte).toEqual([{ compte: '43671', montant: 190 }, { compte: '43672', montant: 14 }]);
    const lignes = KC.ecritureDeclaration(livre, decl).lignes;
    expect(lignes.filter((l) => l.compte.startsWith('4367')).map((l) => [l.compte, l.debit, l.credit])).toEqual([['43671', 190, 0], ['43672', 14, 0]]);
    // 204 de TVA collectée, 850 de crédit reporté : rien à payer, le crédit utilisé est 204.
    expect(lignes.find((l) => l.compte === '4366')).toMatchObject({ debit: 0, credit: 204 });
    // Après l'écriture, chaque sous-compte est soldé.
    const apres = livreAvec([ouverture, ...ventes, e('d1', '2026-01-31', 'OD', lignes.map((l) => [l.compte, l.debit, l.credit]))]);
    const solde = (c: string) => (apres.ecritures || []).flatMap((x) => x.lignes).filter((l) => l.compte === c).reduce((s, l) => s + l.debit - l.credit, 0);
    expect([solde('43671'), solde('43672'), solde('4367')]).toEqual([0, 0, 0]);
  });

  it('une déclaration enregistrée avant la 1.390.88 (sans le détail) écrit encore au 4367', () => {
    const livre = livreAvec([...ventes]);
    const decl = KC.declarationMensuelle(livre, '2026-01');
    const lignes = KC.ecritureDeclaration(livre, { ...decl, collecteeParCompte: undefined }).lignes;
    expect(lignes.filter((l) => l.compte.startsWith('4367')).map((l) => [l.compte, l.debit])).toEqual([['4367', 204]]);
  });

  it('un mois d\'un seul taux dit quel compte a servi, sur un dossier qui en tient trois (CALCC-5)', () => {
    const livre = livreAvec([ventes[0] as Ecriture], ['43671', '43672', '43673']);
    const decl = KC.declarationMensuelle(livre, '2026-01');
    expect(decl.parTaux).toBeNull();
    const note = KC.formulaireMensuel(livre, decl).rubriques.find((r) => r.id === 'tva')?.lignes.find((l) => l.cle === 'tvaI')?.note;
    expect(note).toBe('Ce mois-ci, un seul compte de TVA collectée a servi : 43671.');
    const seul = livreAvec([e('v', '2026-01-10', 'VT', [['411', 1190, 0], ['706', 0, 1000], ['4367', 0, 190]])]);
    const note2 = KC.formulaireMensuel(seul, KC.declarationMensuelle(seul, '2026-01')).rubriques.find((r) => r.id === 'tva')?.lignes.find((l) => l.cle === 'tvaI')?.note;
    expect(note2).toMatch(/ce dossier n'a qu'un compte de TVA collectée/);
  });
  it('le complément d\'une vente saisie après l\'écriture du mois se pose sur son sous-compte (CALCC-8)', () => {
    // L'écriture du mois n'a soldé que la vente à 19 % ; la vente à 7 % (14) arrive ensuite.
    const posee = e('d1', '2026-01-31', 'OD', [['43671', 190, 0], ['4366', 0, 190]], { source: 'declaration' });
    const livre = livreAvec([ouverture, ...ventes, posee], ['43671', '43672']);
    const c = KC.ecritureComplementDeclaration(livre, KC.declarationMensuelle(livre, '2026-01'));
    expect(c?.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([['43672', 14, 0], ['4366', 0, 14]]);
  });
});
