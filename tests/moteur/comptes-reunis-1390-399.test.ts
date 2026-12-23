// 1.390.399 (relecture du lot « un seul compte par rôle ») — Choisir un compte, et réunir les deux.
//
//   - Le compte retenu cessait de lire ses voisins : 436610 retenu, un achat au 436620 sortait de la déclaration (1 140 DT de trop
//     à payer), les biens et les retenues de même.
//   - Le même compte accepté pour deux rôles : 180 DT dans l'IRPP et 180 dans la TFP, au lieu de 120 et 60.
//   - L'écriture qui réunit les comptes, avec sa ligne de caisse, passait pour un paiement : 120 DT de TFP en trop ce mois-là, et un
//     trimestre de CNSS jamais payé qui s'affichait payé.
//   - Un autre brouillard au même compte la faisait écrire deux fois ; l'imputer rouvrait le 471 ; et un exercice clos et reporté
//     au « 13 » se disait changé.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; numero?: number; lignes: Ligne[] };
type Livre = { ecritures: Ecriture[]; plan: { compte: string; role?: string }[]; exercice: { annee: number; clos?: boolean }; bulletins?: unknown[]; immobilisations: unknown[] };
type Paire = { role: string; de: string; vers: string; solde: number; reste: number; pose: boolean };
type Decl = { cases: Record<string, { montant: number | null; ensemble?: { montant: number } }> };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  poserPlanCabinet: (livre: Livre, plan: Record<string, string>, roles?: Record<string, string>) => Livre;
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  formulaireMensuel: (livre: Livre, decl: Decl) => { total: number };
  immobilisationsACreer: (livre: Livre, annee?: number) => { compte: string; valeur?: number }[];
  lecteurDuRole: (livre: Livre, role: string) => { debut: string; lit: (compte: string) => boolean };
  refusCompteDejaTenu: (livre: Livre, roles: Record<string, string>, dits: Record<string, string>) => { role: string; motif: string } | null;
  comptesFaceAFace: (livre: Livre) => Paire[];
  ecritureDeReclassement: (livre: Livre, paires: Paire[], date: string) => { date: string; piece: string; lignes: Ligne[] } | null;
  controlesCloture: (livre: Livre, opts?: { aujourdhui: string }) => { id: string; ok: boolean; detail: string }[];
  lignesEnAttente: (livre: Livre) => { ecriture: Ecriture; montant: number; compte: string }[];
  cnssVersee: (livre: Livre, annee: number, t: number) => number;
  ecritureAnouveaux: (livre: Livre, annee: number, opts?: { compteResultat?: string }) => { date: string; journal: string; lignes: Ligne[] };
  etatExerciceSuivant: (livre: Livre, cible: Livre) => { etat: string; ecart?: { compte: string; ecart: number }[] };
};
let rang = 0;
const e = (date: string, journal: string, lignes: [string, number, number][], piece = '', statut = 'validee'): Ecriture =>
  ({ id: `e${rang += 1}`, numero: rang, date, journal, piece, statut, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const livre = (plan: string[], ecritures: Ecriture[] = [], roles: Record<string, string> = {}): Livre => {
  const l = KC.livreVide('d', 2029);
  l.plan = []; l.ecritures = ecritures;
  for (const y of ecritures.flatMap((x) => x.lignes)) if (!l.plan.some((c) => c.compte === y.compte)) l.plan.push({ compte: y.compte });
  return KC.poserPlanCabinet(l, Object.fromEntries(plan.map((c) => [c, `Compte ${c}`])), roles);
};
const cases = (l: Livre, m: string) => { const c = KC.declarationMensuelle(l, m).cases; return { ded: c.tvaDeductible?.montant, net: c.netAPayer?.montant, rs: c.retenuesOperees?.montant, irpp: c.irpp?.montant, tfp: c.tfp?.ensemble?.montant ?? c.tfp?.montant }; };
const solde = (l: Livre, compte: string) => Math.round(l.ecritures.flatMap((x) => x.lignes).filter((x) => x.compte === compte).reduce((t, x) => t + x.debit - x.credit, 0) * 1000) / 1000;
const SOCLE = ['101000', '401000', '411000', '532000', '607000', '706000', '436500', '436700'];

describe('1.390.399 — choisir un compte dit où écrire, pas de cesser de lire', () => {
  it('le 436610 retenu, un achat au 436620 reste dans la déclaration ; les biens et les retenues de même', () => {
    const E = () => [e('2029-01-08', 'VT', [['411000', 11900, 0], ['706000', 0, 10000], ['436700', 0, 1900]]), e('2029-01-09', 'AC', [['607000', 1000, 0], ['436610', 190, 0], ['401000', 0, 1190]]),
      e('2029-01-20', 'AC', [['228300', 6000, 0], ['436620', 1140, 0], ['401000', 0, 7140]]), e('2029-01-25', 'BQ', [['607000', 1000, 0], ['435210', 0, 100], ['532000', 0, 900]]), e('2029-01-26', 'BQ', [['607000', 300, 0], ['435220', 0, 30], ['532000', 0, 270]])];
    const sans = livre(SOCLE, E()), avec = livre(SOCLE, E(), { tvaDeductible: '436610', rsOperee: '435210', immobilisations: '224000', amortissements: '282400' });
    expect([cases(sans, '2029-01').ded, cases(sans, '2029-01').net, cases(sans, '2029-01').rs]).toEqual([1330, 570, 130]);
    expect(cases(avec, '2029-01')).toEqual(cases(sans, '2029-01'));
    expect(KC.immobilisationsACreer(avec).map((x) => x.compte)).toEqual(['228300']);
    // Un compte donné à un AUTRE rôle sort de la racine : le 436620 au crédit à reporter, le 432150 à la TFP.
    const partage = livre([...SOCLE, '432110', '432150'], [e('2029-01-28', 'OD', [['607000', 180, 0], ['432110', 0, 120], ['432150', 0, 60]])], { irpp: '432110', tfpFoprolos: '432150' });
    expect([cases(partage, '2029-01').irpp, cases(partage, '2029-01').tfp]).toEqual([120, 60]);
    const lit = KC.lecteurDuRole(partage, 'irpp').lit;
    expect([lit('432110'), lit('432199'), lit('432150'), lit('4321')]).toEqual([true, true, false, true]);
  });

  it('un compte ne tient qu\'un rôle : le second se refuse, sur la case qu\'on vient de remplir', () => {
    const plan = [...SOCLE, '432100', '435200'], l = livre(plan, [], { rsOperee: '432100' });
    // La fenêtre de la paie ne montre que l'IRPP : c'est là que le refus se dit.
    expect(KC.refusCompteDejaTenu(l, { rsOperee: '432100', irpp: '432100' }, { irpp: '432100' })).toEqual({ role: 'irpp', motif: expect.stringMatching(/^Le 432100 sert déjà à « Retenue à la source opérée » : un compte ne tient qu'un rôle/) });
    // Un compte que personne n'a retenu, mais que le plan donne déjà à un rôle.
    expect(KC.refusCompteDejaTenu(livre(plan), { tfpFoprolos: '432100' }, { tfpFoprolos: '432100' })?.role).toBe('tfpFoprolos');
    expect(KC.refusCompteDejaTenu(livre(plan), { fodec: '436700' }, { fodec: '436700' })?.motif).toMatch(/« TVA collectée »/);
    // Un compte à part passe ; le crédit de TVA peut rester sur celui de la déductible.
    expect(KC.refusCompteDejaTenu(l, { rsOperee: '432100', irpp: '432110' }, { irpp: '432110' })).toBeNull();
    expect(KC.refusCompteDejaTenu(livre([...plan, '436600']), { creditTva: '436600' }, { creditTva: '436600' })).toBeNull();
  });
});

describe('1.390.399 — réunir deux comptes n\'est ni une naissance, ni un paiement', () => {
  // Une paie sans IRPP, écrite aux comptes de SkanFact, une avance en espèces ; le dossier tient 425000, 453100, 437100, 541000.
  const PAIE = ['425000', '453100', '437100', '541000', '640000', '645000', '661000'], ROLES = { personnel: '425000', cnss: '453100', tfpFoprolos: '437100', caisse: '541000' };
  const paie = (m: number) => e(`2029-${String(m).padStart(2, '0')}-28`, 'OD', [['640000', 1000, 0], ['645000', 165.7, 0], ['661000', 30, 0], ['425', 0, 908.2], ['4531', 0, 257.5], ['4335', 0, 30]], `PAIE-${m}`);
  const avance = () => e('2029-02-12', 'CA', [['425', 200, 0], ['54', 0, 200]], 'AVANCE');
  const reunir = (l: Livre, date: string, statut = 'validee') => {
    const od = KC.ecritureDeReclassement(l, KC.comptesFaceAFace(l), date);
    if (od) l.ecritures.push({ id: `od${rang += 1}`, numero: rang, date, journal: 'OD', piece: od.piece, statut, lignes: od.lignes });
    return od;
  };

  it('la TFP et le FOPROLOS du mois ne bougent pas, la caisse réunie avec eux', () => {
    const l = livre([...SOCLE, ...PAIE], [1, 2, 3, 4].map(paie).concat(avance(), e('2029-04-10', 'VT', [['411000', 1190, 0], ['706000', 0, 1000], ['436700', 0, 190]])), ROLES);
    const total = () => KC.formulaireMensuel(l, KC.declarationMensuelle(l, '2029-04')).total, avant = [cases(l, '2029-04'), total()];
    expect([avant[1], cases(l, '2029-04').tfp]).toEqual([220, 30]);
    const od = reunir(l, '2029-04-30');
    expect(od?.lignes.map((x) => x.compte).sort()).toEqual(['425', '425000', '4335', '437100', '453100', '4531', '54', '541000'].sort());
    expect([cases(l, '2029-04'), total()]).toEqual(avant);
  });

  it('un trimestre de CNSS jamais payé ne devient pas « payé »', () => {
    const paye = (date: string, v: number) => e(date, 'BQ', [['453100', v, 0], ['532000', 0, v]]);
    const l = livre([...SOCLE, ...PAIE], [1, 2, 3, 4, 5, 6, 7, 8, 9].map(paie).concat(avance(), paye('2029-04-14', 772.5), paye('2029-07-14', 772.5)), ROLES);
    const verses = () => [1, 2, 3].map((t) => KC.cnssVersee(l, 2029, t));
    expect(verses()).toEqual([772.5, 772.5, 0]);
    reunir(l, '2029-10-31');
    expect(verses()).toEqual([772.5, 772.5, 0]);
  });

  it('une paie écrite et payée d\'un seul tenant ne défait pas le versement de la CNSS ; un chèque rejeté, si', () => {
    const dUnTenant = (sens: 1 | -1) => ([['640000', 1000, 0], ['453100', 0, 257.5], ['532000', 0, 742.5]] as [string, number, number][]).map(([c, d, k]) => (sens > 0 ? [c, d, k] : [c, k, d]) as [string, number, number]);
    const l = livre([...SOCLE, ...PAIE], [e('2029-04-14', 'BQ', [['453100', 772.5, 0], ['532000', 0, 772.5]]), e('2029-04-30', 'PAI', dUnTenant(1)), e('2029-05-31', 'PAI', dUnTenant(1)), e('2029-05-31', 'PAI', dUnTenant(-1))], ROLES);
    expect(KC.cnssVersee(l, 2029, 1)).toBe(772.5);
    l.ecritures.push(e('2029-04-20', 'BQ', [['532000', 772.5, 0], ['453100', 0, 772.5]]));
    expect(KC.cnssVersee(l, 2029, 1)).toBe(0);
  });

  it('une autre pièce au brouillard sur le même compte ne la fait pas écrire deux fois', () => {
    const l = livre([...SOCLE, '471000'], [e('2029-03-05', 'BQ', [['471', 300, 0], ['532000', 0, 300]], 'BQ-1'), e('2029-03-06', 'BQ', [['471', 80, 0], ['532000', 0, 80]], 'BQ-2', 'brouillard')], { attente: '471000' });
    expect(reunir(l, '2029-03-31', 'brouillard')?.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['471', 0, 300], ['471000', 300, 0]]);
    expect([KC.comptesFaceAFace(l).map((p) => [p.pose, p.reste]), reunir(l, '2029-03-31', 'brouillard')]).toEqual([[[true, 0]], null]);
    expect(KC.controlesCloture(l).find((c) => c.id === 'comptes')?.detail).toMatch(/L'écriture qui réunit les comptes en double attend au brouillard/);
    // La seconde pièce validée : seule la différence se propose.
    (l.ecritures[1] as Ecriture).statut = 'validee';
    expect(reunir(l, '2029-03-31', 'brouillard')?.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['471', 0, 80], ['471000', 80, 0]]);
    expect([solde(l, '471'), solde(l, '471000')]).toEqual([0, 380]);
  });

  it('réunie, l\'attente garde ses deux lignes, et leur imputation part du 471000', () => {
    const l = livre([...SOCLE, '471000'], [e('2029-03-05', 'BQ', [['471', 100, 0], ['532000', 0, 100]], 'BQ-1'), e('2029-03-06', 'BQ', [['471', 50, 0], ['532000', 0, 50]], 'BQ-2')], { attente: '471000' });
    const attend = () => KC.lignesEnAttente(l).map((x) => [x.ecriture.piece, x.montant, x.compte]);
    expect(attend()).toEqual([['BQ-1', 100, '471'], ['BQ-2', 50, '471']]);
    reunir(l, '2029-03-31');
    expect(attend()).toEqual([['BQ-1', 100, '471000'], ['BQ-2', 50, '471000']]);
    for (const x of KC.lignesEnAttente(l)) l.ecritures.push(e('2029-04-02', 'OD', [['607000', x.montant, 0], [x.compte, 0, x.montant]], x.ecriture.piece));
    expect([attend(), solde(l, '471'), solde(l, '471000'), KC.comptesFaceAFace(l)]).toEqual([[], 0, 0, []]);
  });

  it('un exercice clos et reporté au « 13 » n\'a rien à refaire quand le plan porte un 131000', () => {
    const l = livre([...SOCLE, '131000', '120000'], [e('2029-01-08', 'VT', [['532000', 4000, 0], ['706000', 0, 4000]])]);
    l.exercice.clos = true;
    const an = KC.ecritureAnouveaux(l, 2030, { compteResultat: '13' });
    const suivant = KC.poserPlanCabinet(Object.assign(KC.livreVide('d', 2030), { plan: [] }), { 131000: 'Résultat', 120000: 'Report', 532000: 'Banque' });
    suivant.ecritures = [{ id: 'an', numero: 1, date: an.date, journal: 'AN', statut: 'validee', piece: 'AN-2030', lignes: an.lignes, source: 'an' } as Ecriture, e('2030-06-30', 'OD', [['13', 4000, 0], ['120000', 0, 4000]], 'AFFECTATION')];
    expect(KC.etatExerciceSuivant(l, suivant)).toMatchObject({ etat: 'voir', ecart: [] });
    // Corrigé pour de vrai, l'écart se dit, sur le compte que les à-nouveaux portent déjà.
    l.ecritures.push(e('2029-12-30', 'BQ', [['532000', 500, 0], ['706000', 0, 500]]));
    expect(KC.etatExerciceSuivant(l, suivant).ecart?.map((x) => [x.compte, x.ecart])).toEqual([['13', -500], ['532000', 500]]);
  });
});
