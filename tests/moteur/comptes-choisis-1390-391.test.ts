// 1.390.391 — Ce que la fenêtre « Les comptes de la déclaration » refuse, le crédit de TVA rangé au 4364, et ce qui attend
// vraiment au compte d'attente (relecture du chantier « cabinet »).
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';
import { planAvecLeCabinet } from '../../moteur/comptes.ts';

type Ligne = { compte: string; debit: number; credit: number; lettre?: string };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece: string; numero?: number; libelle?: string; contrepasseDe?: string; lignes: Ligne[] };
type Livre = { ecritures: Ecriture[]; plan: { compte: string; role?: string }[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  poserPlanCabinet: (l: Livre, plan: unknown, roles: Record<string, string>) => Livre;
  ROLES_DE_LA_DECLARATION: [string, string][];
  refusComptesDeclaration: (l: Livre, roles: Record<string, string>) => { role: string; motif: string; credit?: string } | null;
  rangementDuCredit: (l: Livre, compte: string, montant: number, date: string) => { journal: string; date: string; piece: string; lignes: Ligne[] } | null;
  lignesEnAttente: (l: Livre) => { ecriture: Ecriture; ligne: Ligne; montant: number }[];
};
let n = 0;
const e = (piece: string, date: string, lignes: [string, number, number][], plus: Partial<Ecriture> = {}): Ecriture =>
  ({ id: `e${++n}`, numero: n, date, journal: 'OD', statut: 'validee', piece, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })), ...plus });
const livre = (ecritures: Ecriture[]): Livre => {
  const l = KC.livreVide('d', 2029);
  l.ecritures = ecritures;
  l.plan = [...new Set(ecritures.flatMap((x) => x.lignes.map((y) => y.compte)))].map((compte) => ({ compte }));
  return l;
};
const enAttente = (l: Livre) => KC.lignesEnAttente(l).map((x) => [x.ecriture.piece, x.montant]);

describe('1.390.391 — les comptes de la déclaration', () => {
  const VENTE = e('FV', '2029-01-10', [['411000', 119, 0], ['707000', 0, 100], ['436700', 0, 19]]);
  const LOYER = e('LOYER-2', '2029-02-25', [['401000', 1200, 0], ['532000', 0, 1080], ['432100', 0, 120]]);
  const PAIE = e('PAIE-02', '2029-02-28', [['640000', 1000, 0], ['425000', 0, 912.27], ['432100', 0, 87.73]]);

  it('un crédit cherché dans la TVA collectée se refuse, et son rangement au 4364 se prépare', () => {
    const l = livre([e('AN', '2029-01-01', [['436700', 846.215, 0], ['101000', 0, 846.215]], { journal: 'AN' }), VENTE]);
    expect(KC.refusComptesDeclaration(l, { creditTva: '436700' })).toEqual({ role: 'creditTva', credit: '436700',
      motif: 'Le 436700 est un compte de la TVA collectée : un crédit repris là ne se reporte pas. Range-le au 436400, « crédit de TVA à reporter ».' });
    // Le même refus quand la collectée est, elle aussi, un compte choisi.
    expect(KC.refusComptesDeclaration(l, { creditTva: '445710', tvaCollectee: '4457' })?.role).toBe('creditTva');
    expect(KC.refusComptesDeclaration(l, { creditTva: '436400' })).toBeNull();
    expect(KC.rangementDuCredit(l, '436700', 846.215, '2029-01-01')).toMatchObject({ journal: 'OD', date: '2029-01-01',
      lignes: [{ compte: '436400', debit: 846.215, credit: 0 }, { compte: '436700', debit: 0, credit: 846.215 }] });
    // Un mauvais choix déjà enregistré n'y renvoie pas le crédit.
    expect(KC.rangementDuCredit(KC.poserPlanCabinet(l, null, { creditTva: '436700' }), '436700', 1.5, '2029-01-01')?.lignes[0]?.compte).toBe('436400');
    expect(KC.rangementDuCredit(l, '436700', 0, '2029-01-01')).toBeNull();
  });

  it('un compte ne nourrit qu\'une case : deux cases sur le même compte, la paie et les retenues ensemble, se refusent', () => {
    const l = livre([VENTE, LOYER]);
    expect(KC.refusComptesDeclaration(l, { timbre: '437500', rsOperee: '437500' })).toEqual({ role: 'timbre', motif: 'Le 437500 sert déjà à « Retenue à la source opérée (à reverser) » : un compte ne nourrit qu\'une case.' });
    // Le compte par défaut d'une autre case compte aussi.
    expect(KC.refusComptesDeclaration(l, { timbre: '4365' })?.motif).toBe('Le 4365 sert déjà à « TVA à payer » : un compte ne nourrit qu\'une case.');
    expect(KC.refusComptesDeclaration(l, { rsOperee: '432100', timbre: '437500' })).toBeNull();
    // La paie du dossier est au même 432100 : la part de chacun ne se devine pas.
    const mele = livre([VENTE, LOYER, PAIE]);
    expect(KC.refusComptesDeclaration(mele, { rsOperee: '432100' })).toEqual({ role: 'rsOperee', motif: 'Le 432100 porte aussi l\'IRPP des salaires (PAIE-02, le 28/02/2029) : la part de chacun ne se devine pas. Donne un compte à part à l\'un des deux.' });
    expect(KC.refusComptesDeclaration(mele, { irpp: '432100' })?.motif).toMatch(/^Le 432100 porte aussi la retenue d'un fournisseur \(LOYER-2, le 25\/02\/2029\)/);
    const apart = livre([VENTE, LOYER, e('PAIE-02', '2029-02-28', [['640000', 1000, 0], ['425000', 0, 912.27], ['432110', 0, 87.73]])]);
    expect(KC.refusComptesDeclaration(apart, { rsOperee: '432100', irpp: '432110' })).toBeNull();
  });

  it('l\'IRPP se choisit comme les autres cases, et la paie s\'écrit au compte choisi', () => {
    expect(KC.ROLES_DE_LA_DECLARATION.map((x) => x[0])).toContain('irpp');
    expect(KC.poserPlanCabinet(livre([PAIE]), null, { irpp: '432110' }).plan.find((c) => c.role === 'irpp')?.compte).toBe('432110');
    expect(planAvecLeCabinet({} as never, { irpp: '432110' })).toEqual({ irpp: '432110' });
  });
});

describe('1.390.391 — ce qui attend vraiment au compte d\'attente', () => {
  const banque = (piece: string, date: string, v: number) => e(piece, date, v > 0 ? [['471', v, 0], ['532', 0, v]] : [['532', -v, 0], ['471', 0, -v]]);
  const imputer = (piece: string, date: string, v: number, libelle = 'Imputation : loyer', statut = 'brouillard') =>
    e(piece, date, v > 0 ? [['613', v, 0], ['471', 0, v]] : [['471', -v, 0], ['411', 0, -v]], { libelle, statut });

  it('une écriture à deux lignes : la première imputée, la seconde attend encore ; un libellé retapé ne la repropose pas', () => {
    const od = e('OD-7', '2029-02-03', [['471', 60, 0], ['471', 40, 0], ['54', 0, 100]]);
    expect(enAttente(livre([od]))).toEqual([['OD-7', 60], ['OD-7', 40]]);
    expect(enAttente(livre([od, imputer('OD-7', '2029-02-28', 60)]))).toEqual([['OD-7', 40]]);
    expect(enAttente(livre([od, imputer('OD-7', '2029-02-28', 60, 'Loyer de février')]))).toEqual([['OD-7', 40]]);
    expect(enAttente(livre([od, imputer('OD-7', '2029-02-28', 60), imputer('OD-7', '2029-02-28', 40)]))).toEqual([]);
  });

  it('deux loyers égaux sans pièce : une imputation n\'en sort qu\'un, celui qu\'elle nomme', () => {
    const [jan, fev] = [banque('', '2029-01-25', 1080), banque('', '2029-02-25', 1080)];
    const reste = KC.lignesEnAttente(livre([jan, fev, imputer(`n° ${fev.numero}`, '2029-02-28', 1080)]));
    expect(reste.map((x) => x.ecriture.id)).toEqual([jan.id]);
    // Et deux virements égaux sous la même pièce du relevé.
    const [a, b] = [banque('BQ-0225', '2029-02-25', -500), banque('BQ-0225', '2029-02-25', -500)];
    expect(KC.lignesEnAttente(livre([a, b, imputer(`BQ-0225 · n° ${b.numero}`, '2029-02-28', -500)])).map((x) => x.ecriture.id)).toEqual([a.id]);
  });

  it('un compte soldé n\'attend rien, même quand l\'addition des nombres à virgule laisse un reste ; une écriture contre-passée non plus', () => {
    // 250,300 + 420,100 − 250,300 − 420,100 : 5,684e-14 sans arrondi.
    const l = livre([banque('V1', '2029-02-10', -250.3), banque('V2', '2029-02-12', -420.1), imputer('V1', '2029-02-28', -250.3), imputer('V2', '2029-02-28', -420.1)]);
    expect(enAttente(l)).toEqual([]);
    // Reçu puis rendu, sans imputation : le compte est soldé, rien n'attend (la clôture dit la même chose).
    expect(enAttente(livre([banque('R1', '2029-02-10', -75.4), banque('R2', '2029-02-11', 75.4)]))).toEqual([]);
    // Trois lignes, une imputée : deux restent, pas quatre.
    expect(enAttente(livre([banque('A', '2029-02-10', 17.85), banque('B', '2029-02-11', 1080), banque('C', '2029-02-12', 350.5), imputer('B', '2029-02-28', 1080)]))).toEqual([['A', 17.85], ['C', 350.5]]);
    const annulee = banque('D', '2029-02-13', 99.9);
    expect(enAttente(livre([{ ...annulee, statut: 'contrepassee' }, e('D', '2029-02-20', [['532', 99.9, 0], ['471', 0, 99.9]], { contrepasseDe: annulee.id }), banque('E', '2029-02-21', 12.5)]))).toEqual([['E', 12.5]]);
  });
});
