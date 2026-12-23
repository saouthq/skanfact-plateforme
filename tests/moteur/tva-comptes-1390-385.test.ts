// 1.390.385 — Les comptes de TVA d'un dossier repris d'un autre logiciel (essai « Nejla », N39 et N33).
// N39 : 846,215 DT de crédit de TVA repris au 4364 « Crédit de TVA à reporter » étaient ignorés ; trois mois annonçaient une
// TVA à payer (161,968, 107,377, 166,407) que le crédit couvrait.
// N33 : les achats du dossier portent leur TVA au 436600 ; l'écriture de déclaration créditait le 4366, et le bilan gonflait
// des deux côtés. Tous les montants sont refaits à la main, en millimes ronds nulle part.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; libelle?: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; lignes: Ligne[] };
type Livre = { ecritures: Ecriture[]; plan: { compte: string; libelle?: string; role?: string }[] };
type Decl = { cases: Record<string, { montant: number | null }>; complement: Ligne[]; ecritureExistante: string; ecritureAuBrouillard: string;
  ecrits: { collectee: string[]; deductible: string[]; aPayer: string[] }; controles: { id: string; ok: boolean; detail: string }[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  ecritureDeclaration: (livre: Livre, decl: Decl) => { date: string; piece: string; lignes: Ligne[] };
  ecritureComplementDeclaration: (livre: Livre, decl: Decl) => { date: string; piece: string; lignes: Ligne[] } | null;
};
const e = (id: string, date: string, journal: string, lignes: [string, number, number][], statut = 'validee'): Ecriture =>
  ({ id, date, journal, statut, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const livreAvec = (ecritures: Ecriture[], comptes: string[] = []): Livre => {
  const l = KC.livreVide('d', 2029);
  l.ecritures = ecritures;
  // Un livre importé : son plan est celui de ses écritures (six chiffres, comme Sage).
  l.plan = [...new Set([...ecritures.flatMap((x) => x.lignes.map((y) => y.compte)), ...comptes])].map((compte) => ({ compte }));
  return l;
};
const solde = (l: Livre, compte: string) => Math.round(l.ecritures.flatMap((x) => x.lignes).filter((x) => x.compte === compte).reduce((t, x) => t + x.debit - x.credit, 0) * 1000) / 1000;
const poser = (l: Livre, piece: { date: string; piece: string; lignes: Ligne[] }, statut = 'validee') => {
  l.ecritures.push({ id: piece.piece, date: piece.date, journal: 'OD', piece: piece.piece, statut, lignes: piece.lignes });
};
const montants = (d: Decl, ...cles: string[]) => cles.map((k) => d.cases[k]?.montant);

describe('1.390.385 — le crédit de TVA repris au 4364 (N39)', () => {
  // L'épicerie : crédit de 846,215 au 31/12/2028, repris au 436700 du plan d'avant, reclassé au 4364 le premier jour.
  const activite = (): Ecriture[] => [
    e('an', '2029-01-01', 'AN', [['436700', 846.215, 0], ['101000', 0, 846.215]]),
    e('recl', '2029-01-01', 'AN', [['4364', 846.215, 0], ['436700', 0, 846.215]]),
    e('v1', '2029-01-15', 'VT', [['411000', 3334.305, 0], ['707000', 0, 2801.937], ['436700', 0, 532.368]]),
    e('a1', '2029-01-20', 'AC', [['607000', 1949.474, 0], ['436600', 370.4, 0], ['401000', 0, 2319.874]]),
    e('v2', '2029-02-15', 'VT', [['411000', 3088.879, 0], ['707000', 0, 2595.697], ['436700', 0, 493.182]]),
    e('a2', '2029-02-20', 'AC', [['607000', 2030.553, 0], ['436600', 385.805, 0], ['401000', 0, 2416.358]]),
    e('v3', '2029-03-15', 'VT', [['411000', 3528.976, 0], ['707000', 0, 2965.526], ['436700', 0, 563.45]]),
    e('a3', '2029-03-20', 'AC', [['607000', 2089.7, 0], ['436600', 397.043, 0], ['401000', 0, 2486.743]]),
  ];

  it('le crédit repris au 4364 se reporte de mois en mois, avec ou sans les écritures de déclaration', () => {
    // Sans aucune écriture de déclaration : refait mois par mois.
    const nu = livreAvec(activite());
    expect(montants(KC.declarationMensuelle(nu, '2029-01'), 'creditReporte', 'netAPayer', 'creditAReporter')).toEqual([846.215, 0, 684.247]);
    expect(montants(KC.declarationMensuelle(nu, '2029-03'), 'creditReporte', 'netAPayer', 'creditAReporter')).toEqual([576.87, 0, 410.463]);
    // Avec elles : lu sur les comptes, au même millime. Le 436600 se solde, le 4364 garde le crédit à reporter.
    const l = livreAvec(activite());
    for (const [mois, credit] of [['2029-01', 684.247], ['2029-02', 576.87], ['2029-03', 410.463]] as const) {
      const d = KC.declarationMensuelle(l, mois);
      expect(montants(d, 'netAPayer', 'creditAReporter')).toEqual([0, credit]);
      poser(l, KC.ecritureDeclaration(l, d));
    }
    expect([solde(l, '436600'), solde(l, '4364'), solde(l, '436700'), solde(l, '4366')]).toEqual([0, 410.463, 0, 0]);
  });

  it('un mois sans achat s\'impute sur le 4364, et l\'écriture passée est reconnue', () => {
    const l = livreAvec(activite().slice(0, 3));
    const d = KC.declarationMensuelle(l, '2029-01');
    const piece = KC.ecritureDeclaration(l, d);
    expect(piece.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['436700', 532.368, 0], ['4364', 0, 532.368]]);
    poser(l, piece);
    const apres = KC.declarationMensuelle(l, '2029-01');
    expect(apres.ecritureExistante).toBe('DECL-2029-01');
    expect(montants(apres, 'tvaCollectee', 'creditReporte', 'creditAReporter')).toEqual([532.368, 846.215, 313.847]);
  });

  it('ranger le crédit du mois au 4364 ne le compte pas comme une TVA déductible en moins', () => {
    const l = livreAvec([
      e('v', '2029-01-15', 'VT', [['411000', 119, 0], ['707000', 0, 100], ['436700', 0, 19]]),
      e('a', '2029-01-20', 'AC', [['607000', 300, 0], ['436600', 57, 0], ['401000', 0, 357]]),
      e('range', '2029-01-31', 'OD', [['4364', 38, 0], ['436600', 0, 38]]),
    ]);
    const d = KC.declarationMensuelle(l, '2029-01');
    expect(montants(d, 'tvaDeductible', 'creditAReporter')).toEqual([57, 38]);
    poser(l, KC.ecritureDeclaration(l, d));
    expect([solde(l, '436600'), solde(l, '4364'), solde(l, '436700')]).toEqual([0, 38, 0]);
    expect(montants(KC.declarationMensuelle(l, '2029-02'), 'creditReporte')).toEqual([38]);
  });
});

describe('1.390.385 — l\'écriture de déclaration solde le compte qui porte la TVA (N33)', () => {
  // Le transporteur : TVA déductible au 436600, timbre au 436800, un plan à six chiffres.
  const janvier = (): Ecriture[] => [
    e('v1', '2029-01-10', 'VT', [['411000', 23801, 0], ['706000', 0, 20000], ['436700', 0, 3800], ['436800', 0, 1]]),
    e('a1', '2029-01-12', 'AC', [['606000', 8745.6, 0], ['436600', 1661.664, 0], ['401000', 0, 10407.264]]),
  ];

  it('la TVA déductible, le timbre et l\'à-payer s\'écrivent aux comptes du dossier, qui se soldent', () => {
    const l = livreAvec(janvier());
    const d = KC.declarationMensuelle(l, '2029-01');
    expect(d.ecrits).toEqual({ collectee: ['436700'], deductible: ['436600'], aPayer: ['436500'] });
    poser(l, KC.ecritureDeclaration(l, d));
    expect(['436600', '436700', '436800', '4366', '4367', '4368', '4365'].map((c) => solde(l, c))).toEqual([0, 0, 0, 0, 0, 0, 0]);
    // 3 800,000 − 1 661,664 + 1,000 de timbre.
    expect(solde(l, '436500')).toBe(-2139.336);
  });

  it('l\'avoir d\'un fournisseur et deux comptes de TVA déductible : chacun se solde', () => {
    const l = livreAvec([...janvier(),
      e('a2', '2029-01-14', 'AC', [['224000', 1000, 0], ['436620', 190, 0], ['404000', 0, 1190]]),
      e('av', '2029-01-16', 'AC', [['401000', 59.5, 0], ['606000', 0, 50], ['436610', 0, 9.5]])]);
    poser(l, KC.ecritureDeclaration(l, KC.declarationMensuelle(l, '2029-01')));
    expect(['436600', '436610', '436620'].map((c) => solde(l, c))).toEqual([0, 0, 0]);
    expect(solde(l, '436500')).toBe(-1958.836);
  });

  it('une écriture d\'avant qui a soldé le 4366 se dit, et son complément remet la TVA au bon compte sans changer un chiffre', () => {
    const l = livreAvec([...janvier(),
      e('DECL-2029-01', '2029-01-31', 'OD', [['436700', 3800, 0], ['4366', 0, 1661.664], ['436800', 1, 0], ['4365', 0, 2139.336]])]);
    const avant = KC.declarationMensuelle(l, '2029-01');
    expect(avant.controles.find((c) => c.id === 'decl-complete')).toMatchObject({ ok: false });
    expect(avant.controles.find((c) => c.id === 'decl-complete')?.detail).toMatch(/a soldé le 4366 pour 1.661,664.DT, et cette TVA est au 436600/);
    const piece = KC.ecritureComplementDeclaration(l, avant);
    expect(piece?.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['4366', 1661.664, 0], ['436600', 0, 1661.664]]);
    // Au brouillard, il ne se propose pas une seconde fois : c'est lui qui attend.
    poser(l, piece as never, 'brouillard');
    const pendant = KC.declarationMensuelle(l, '2029-01');
    expect([pendant.complement, pendant.ecritureAuBrouillard]).toEqual([[], 'DECL-2029-01-C1']);
    (l.ecritures[l.ecritures.length - 1] as Ecriture).statut = 'validee';
    const apres = KC.declarationMensuelle(l, '2029-01');
    expect([solde(l, '4366'), solde(l, '436600'), apres.complement]).toEqual([0, 0, []]);
    expect(montants(apres, 'tvaCollectee', 'tvaDeductible', 'timbre', 'aDecaisser')).toEqual(montants(avant, 'tvaCollectee', 'tvaDeductible', 'timbre', 'aDecaisser'));
    expect(apres.controles.filter((c) => !c.ok)).toEqual([]);
  });

  it('une facture arrivée après l\'écriture du mois se complète au compte qui la porte', () => {
    const l = livreAvec(janvier());
    poser(l, KC.ecritureDeclaration(l, KC.declarationMensuelle(l, '2029-01')));
    l.ecritures.push(e('tard', '2029-01-28', 'AC', [['606000', 100, 0], ['436600', 19, 0], ['401000', 0, 119]]));
    const d = KC.declarationMensuelle(l, '2029-01');
    expect(d.complement.map((x) => [x.compte, x.debit, x.credit])).toEqual([['436600', 0, 19], ['436500', 19, 0]]);
    expect(d.controles.find((c) => c.id === 'decl-complete')?.detail).toMatch(/une pièce a été saisie ou corrigée après elle/);
  });

  it('une écriture passée à la main, le crédit rangé dans un compte à lui, ne se refait pas', () => {
    // 100 de TVA collectée, 157 déductible : le comptable solde tout et pose 57 au 436670 « crédit à reporter ».
    const l = livreAvec([
      e('v', '2029-01-10', 'VT', [['411000', 626.316, 0], ['706000', 0, 526.316], ['436700', 0, 100]]),
      e('a', '2029-01-12', 'AC', [['606000', 826.316, 0], ['436600', 157, 0], ['401000', 0, 983.316]]),
      e('main', '2029-01-31', 'OD', [['436700', 100, 0], ['436670', 57, 0], ['436600', 0, 157]])]);
    const d = KC.declarationMensuelle(l, '2029-01');
    expect([d.ecritureExistante, d.complement]).toEqual(['main', []]);
    expect(montants(KC.declarationMensuelle(l, '2029-02'), 'creditReporte')).toEqual([57]);
  });
});
