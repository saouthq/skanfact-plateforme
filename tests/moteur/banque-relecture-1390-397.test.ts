// 1.390.397 — la relecture de la Banque du Cabinet, au moteur : ce qui s'écrivait faux, ou se proposait sûr sans l'être.
//   - une facture moins son avoir, payée au net de la retenue à la source, se reconnaît (la régression) ;
//   - un acompte se retranche de SA facture, même sans nom de tiers, même quand le numéro porte une espace ;
//   - plusieurs comptes 425 : chacun de ce qu'il doit ; un paiement éteint la dette quelle que soit sa contrepartie, jamais une
//     dette née après lui ; une dette n'est sûre que née, due au millime, et si le libellé ne nomme pas une autre période.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string; libelle?: string };
type Ecriture = { id: string; date: string; journal: string; piece: string; libelle: string; statut: string; lignes: Ligne[] };
type Dette = { sorte: string; periode: string; nom: string; sur?: boolean; doute?: string; bulletins?: string[]; autreNet?: number; reste?: number; lignes: { compte: string; montant: number }[] };
type LigneReleve = { id: string; date: string; libelle: string; reference: string; montant: number };
type Livre = { plan: unknown[]; ecritures: Ecriture[]; bulletins?: unknown[]; bulletinsDecembreAvant?: unknown[]; releves: { id: string; compte: string; lignes: LigneReleve[] }[] };
type Piece = { piece: string; reste: number; entiere: boolean };
const KC = ecranDeLaPlateforme('compta.js') as {
  dettesDuLivre: (l: Livre) => Dette[];
  dettesDeLigne: (l: Livre, ligne: LigneReleve, o?: { prises?: Set<string> }) => Dette[];
  ecritureDeDette: (ligne: LigneReleve, d: Dette, o: { compte: string }) => { journal: string; date: string; piece: string; libelle: string; lignes: Ligne[] };
  piecesOuvertes: (livre: Livre, sens: number) => Piece[];
  reponsesDeLigne: (livre: Livre, releve: string, ligne: string, o?: { taux: number[] }) => { proposees: Piece[]; pourquoi: string; retenue: { taux: number; montant: number } | null };
  reglementPartiel: (pieces: Piece[], montant: number) => { pieces: Piece[]; du: number } | null;
  ecritureDeReglement: (ligne: LigneReleve, pieces: Piece[], opts: { compte: string }) => { journal: string; date: string; piece: string; libelle: string; lignes: Ligne[] };
};
let n = 0;
const ecr = (date: string, journal: string, piece: string, lignes: [string, number, number, string?][]): Ecriture => ({ id: `e${++n}`, date, journal, piece, libelle: piece, statut: 'validee',
  lignes: lignes.map(([compte, debit, credit, tiers = '']) => ({ compte, debit, credit, tiers, libelle: piece })) });
const ligne = (date: string, libelle: string, montant: number): LigneReleve => ({ id: 'l1', date, libelle, reference: '', montant });
const livre = (ecritures: Ecriture[], l = ligne('2029-03-20', '', -1), plus: Partial<Livre> = {}): Livre => ({ plan: [], ecritures, releves: [{ id: 'r', compte: '532', lignes: [l] }], ...plus });
const dites = (r: Dette[]) => r.map((d) => `${d.nom}${d.sur ? '' : ` (${d.doute ?? ''})`} : ${d.lignes.map((x) => `${x.compte} ${x.montant.toFixed(3)}`).join(' + ')}`);
const deLigne = (E: Ecriture[], date: string, libelle: string, montant: number, plus: Partial<Livre> = {}) => dites(KC.dettesDeLigne(livre(E, undefined, plus), ligne(date, libelle, montant)));
const restent = (E: Ecriture[], sorte: string) => KC.dettesDuLivre(livre(E)).filter((d) => d.sorte === sorte && d.lignes.length).map((d) => `${d.periode} ${d.lignes.map((x) => `${x.compte} ${x.montant.toFixed(3)}`).join(' + ')}`);
// Un mois d'un dossier tenu à la main : la paie et la déclaration, aux dates où elles s'écrivent.
const mois = (m: string, tva: number, jour = '28'): Ecriture[] => [
  ecr(`${m}-${jour}`, 'OD', `PAIE-${m}`, [['640000', 9390.043, 0], ['432100', 0, 868.123], ['437100', 0, 237.104], ['453100', 0, 2160.555], ['425000', 0, 6124.261]]),
  ecr(`${m}-${jour}`, 'OD', `DECL-${m}`, [['436700', tva + 100.1, 0], ['436600', 0, 100.1], ['436510', 0, tva]])];
const jan = mois('2029-01', 927.626), fev = mois('2029-02', 511.402), mar = mois('2029-03', 100.007);
const achat = (date: string, piece: string, tiers: string, ttc: number, compte = '401'): Ecriture => ecr(date, 'AC', piece, ttc > 0 ? [['601', ttc, 0], [compte, 0, ttc, tiers]] : [[compte, -ttc, 0, tiers], ['609', 0, -ttc]]);

describe('la facture, son avoir, son acompte', () => {
  it('une facture moins son avoir se reconnaît au net de sa retenue ; et sans taux réglé, rien', () => {
    const E = [achat('2029-02-10', 'ME-340', 'Medequip', 2000), achat('2029-03-05', 'AV-12', 'Medequip', -500)];
    const r = (m: number, taux: number[]) => { const x = KC.reponsesDeLigne(livre(E, ligne('2029-03-20', 'VIR EMIS MEDEQUIP ME-340', m)), 'r', 'l1', { taux }); return [x.proposees.map((p) => p.piece).join(' '), x.pourquoi, x.retenue?.montant ?? 0]; };
    expect(r(-1477.5, [1, 1.5, 3])).toEqual(['ME-340 AV-12', 'moins l\'avoir, net de sa retenue 22,500 · certificat à remettre', 22.5]);
    expect(r(-1500, [1, 1.5, 3])).toEqual(['ME-340 AV-12', 'moins l\'avoir, au millime', 0]);
    expect(r(-1477.5, [])).toEqual(['', '', 0]);
    expect(r(-1400, [1, 1.5, 3])).toEqual(['', '', 0]);
  });

  it('un acompte se retranche de sa facture, sans nom de tiers et avec une espace dans le numéro', () => {
    for (const [compte, tiers, vieille, sienne] of [['401007', '', 'ME-311', 'ME-340'], ['401', 'Medequip', 'FA 12', 'FA 13']] as const) {
      const E = [achat('2029-02-10', vieille, tiers, 8093, compte), achat('2029-03-01', sienne, tiers, 1200.125, compte)], l = ligne('2029-03-20', 'VIR', -500);
      const p = KC.reglementPartiel(KC.piecesOuvertes(livre(E), -1).filter((x) => x.piece === sienne), -500);
      const apres = [...E, { ...KC.ecritureDeReglement(l, p?.pieces ?? [], { compte: '532' }), id: 'b', statut: 'brouillard' }];
      expect(KC.piecesOuvertes(livre(apres), -1).map((x) => [x.piece, x.reste, x.entiere]), sienne).toEqual([[sienne, -700.125, false], [vieille, -8093, true]]);
      expect(KC.reponsesDeLigne(livre(apres, ligne('2029-03-25', `VIR SOLDE ${sienne}`, -700.125)), 'r', 'l1').proposees.map((x) => x.piece)).toEqual([sienne]);
    }
  });
});

describe('ce que le livre doit', () => {
  it('plusieurs comptes de personnel : l\'écriture débite chacun de ce qu\'il doit, et le mois est soldé', () => {
    const E = [ecr('2029-01-28', 'OD', 'OD-01', [['640000', 6124.261, 0], ['425200', 0, 3124.261], ['425300', 0, 3000]])], l = ligne('2029-01-31', 'VIR SALAIRES', -6124.261);
    const d = KC.dettesDeLigne(livre(E), l);
    expect(dites(d)).toEqual(['les salaires de janvier 2029 : 425200 3124.261 + 425300 3000.000']);
    const e = KC.ecritureDeDette(l, d[0] as Dette, { compte: '532000' });
    expect(e.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['532000', 0, 6124.261], ['425200', 3124.261, 0], ['425300', 3000, 0]]);
    const apres = [...E, { ...e, id: 'b', statut: 'brouillard' }];
    expect(restent(apres, 'salaires')).toEqual([]);
    expect(deLigne(apres, '2029-02-28', 'VIR SALAIRES', -6124.261)).toEqual([]);
  });

  it('un paiement éteint la dette quelle que soit sa contrepartie : le 471 imputé, l\'associé, une ligne partagée avec un fournisseur', () => {
    const attente = ecr('2029-04-15', 'BQ', 'BQ-0415', [['471000', 6481.665, 0], ['532000', 0, 6481.665]]), impute = ecr('2029-04-15', 'OD', 'IMP-1', [['453100', 6481.665, 0], ['471000', 0, 6481.665]]);
    const six = [...jan, ...fev, ...mar, ...mois('2029-04', 1), ...mois('2029-05', 2), ...mois('2029-06', 3), attente, impute];
    expect(deLigne(six, '2029-07-15', 'PRLV CNSS T2 2029', -6481.665)).toEqual(['la CNSS du 2e trimestre 2029 : 453100 6481.665']);
    const reclasse = ecr('2029-02-28', 'OD', 'OD-12', [['436510', 927.626, 0], ['432100', 868.123, 0], ['437100', 237.104, 0], ['471000', 0, 2032.853]]);
    const partagee = ecr('2029-02-28', 'BQ', 'BQ-0228', [['436510', 927.626, 0], ['432100', 868.123, 0], ['437100', 237.104, 0], ['401000', 500, 0], ['532000', 0, 2532.853]]);
    for (const p of [reclasse, partagee]) {
      expect(deLigne([...jan, ...fev, p], '2029-03-28', 'TELEPAIEMENT', -2032.853)).toEqual([]);
      expect(deLigne([...jan, ...fev, p], '2029-03-28', 'TELEPAIEMENT', -1616.629)).toEqual(['la déclaration de février 2029 : 432100 868.123 + 436510 511.402 + 437100 237.104']);
    }
    const associe = ecr('2029-02-02', 'OD', 'OD-3', [['425000', 6124.261, 0], ['442100', 0, 6124.261]]);
    expect(restent([...jan, ...fev, associe], 'salaires')).toEqual(['2029-02 425000 6124.261']);
    // Une correction n'est pas un paiement : la charge de février revue diminue février, pas janvier encore dû.
    const revue = ecr('2029-02-28', 'OD', 'OD-9', [['432100', 50, 0], ['640000', 0, 50]]);
    expect(restent([...jan, ...fev, revue], 'declaration')).toEqual(['2029-01 432100 868.123 + 436510 927.626 + 437100 237.104', '2029-02 432100 818.123 + 436510 511.402 + 437100 237.104']);
  });

  it('un paiement ne solde pas ce qui est né après lui : décembre payé en janvier, sans à-nouveaux, laisse janvier entier', () => {
    const decembre = [ecr('2029-01-03', 'BQ', 'BQ-0103', [['425000', 6124.261, 0], ['532000', 0, 6124.261]]), ecr('2029-01-15', 'BQ', 'BQ-0115', [['453100', 6100.123, 0], ['532000', 0, 6100.123]]),
      ecr('2029-01-26', 'BQ', 'BQ-0126', [['436510', 700.007, 0], ['432100', 868.123, 0], ['437100', 237.104, 0], ['532000', 0, 1805.234]])];
    const E = [...decembre, ...jan, ...fev, ...mar];
    expect(deLigne(E, '2029-02-28', 'TELEPAIEMENT DECLARATION 01/2029', -2032.853)).toEqual(['la déclaration de janvier 2029 : 432100 868.123 + 436510 927.626 + 437100 237.104']);
    expect(deLigne(E, '2029-04-15', 'PRLV CNSS T1', -6481.665)).toEqual(['la CNSS du 1er trimestre 2029 : 453100 6481.665']);
    // Le virement du 3 janvier fait exactement le net de janvier : il est peut-être le sien. La ligne se retrouve, sans être sûre.
    expect(deLigne(E, '2029-01-31', 'VIR SALAIRES JANVIER', -6124.261)).toEqual(['les salaires de janvier 2029 (paye) : 425000 6124.261']);
    // Le 28 pour une paie datée du 31 : c'est bien elle.
    expect(restent([ecr('2029-01-28', 'BQ', 'BQ-0128', [['425000', 6124.261, 0], ['532000', 0, 6124.261]]), ...mois('2029-01', 1, '31')], 'salaires')).toEqual([]);
  });

  it('un paiement va à la période qu\'il nomme : la sienne d\'abord, et décembre à l\'ouverture', () => {
    const paye = (piece: string, date: string) => ecr(date, 'BQ', piece, [['425000', 6124.261, 0], ['532000', 0, 6124.261]]);
    expect(restent([...jan, ...fev, paye('PAIE-2029-02', '2029-03-01')], 'salaires')).toEqual(['2029-01 425000 6124.261']);
    expect(restent([...mois('2029-01', 1, '31'), paye('PAIE-2028-12', '2029-01-28')], 'salaires')).toEqual(['2029-01 425000 6124.261']);
    // Février choisi à la Banque quand janvier doit la même chose : l'écriture porte son nom.
    const L = livre([...jan, ...fev]), l = ligne('2029-03-01', 'VIR MASSE', -6124.261), fevrier = KC.dettesDeLigne(L, l)[1] as Dette;
    expect(restent([...jan, ...fev, { ...KC.ecritureDeDette(l, fevrier, { compte: '532' }), id: 'b', statut: 'brouillard' }], 'salaires')).toEqual(['2029-01 425000 6124.261']);
    // Le 2e trimestre payé avant le 1er ne solde pas le 1er.
    const c = (m: string, v: number) => ecr(`${m}-28`, 'OD', `PAIE-${m}`, [['645000', v, 0], ['453100', 0, v]]);
    const T = [c('2029-01', 100.1), c('2029-02', 110.2), c('2029-03', 120.3), c('2029-04', 130.4), c('2029-05', 140.5), c('2029-06', 150.6), ecr('2029-07-15', 'BQ', 'b', [['453100', 421.5, 0], ['532', 0, 421.5]])];
    expect(deLigne(T, '2029-07-20', 'CNSS T1', -330.6)).toEqual(['la CNSS du 1er trimestre 2029 : 453100 330.600']);
  });

  it('un mois presque payé ne se repropose pas pour son montant entier ; une avance d\'avant le mois, oui, sans être sûre', () => {
    const arrondi = ecr('2029-01-31', 'BQ', 'BQ-0131', [['425000', 6124, 0], ['532000', 0, 6124]]);
    expect(restent([...jan, arrondi], 'salaires')).toEqual(['2029-01 425000 0.261']);
    expect(deLigne([...jan, arrondi], '2029-02-28', 'VIR MASSE', -6124.261)).toEqual([]);
    expect(deLigne([...jan, arrondi, ...fev], '2029-02-28', 'VIR MASSE', -6124.261)).toEqual(['les salaires de février 2029 : 425000 6124.261']);
    const avance = ecr('2029-01-12', 'CA', 'AVANCE', [['425000', 150, 0], ['541000', 0, 150]]);
    expect(deLigne([avance, ...jan], '2029-01-31', 'VIR MASSE', -6124.261)).toEqual(['les salaires de janvier 2029 (avance) : 425000 6124.261']);
  });

  it('une date d\'opération, « LA MARSA » ne nomment pas un mois ; un libellé qui nomme une autre période n\'est pas sûr', () => {
    const paies = [jan[0], fev[0], mar[0]] as Ecriture[], deux = [jan[0], fev[0]] as Ecriture[];
    for (const t of ['VIR SALAIRES DU 03/02/2029', 'VIR SALAIRES 2029-02-03', 'VIR MASSE AG LA MARSA', 'VIR MASSE MAISON']) expect(deLigne(paies, '2029-03-03', t, -6124.261), t).toHaveLength(3);
    expect(deLigne(deux, '2029-02-28', 'TELEPAIEMENT DECL 28/02/2029', -1105.227)).toHaveLength(2);
    for (const t of ['VIR SALAIRES FEVRIER 2029', 'SAL FEV', 'SALAIRES 02/2029', 'SAL 02-29', 'PAIE 2029-02']) {
      expect(deLigne(deux, '2029-03-01', t, -6124.261), t).toEqual(['les salaires de février 2029 : 425000 6124.261']);
      expect(deLigne([jan[0] as Ecriture], '2029-03-01', t, -6124.261), t).toEqual(['les salaires de janvier 2029 (mois) : 425000 6124.261']);
    }
    expect(deLigne([...jan, ...fev, ...mar], '2029-04-15', 'PRLV CNSS 2E TRIM 2029', -6481.665)).toEqual(['la CNSS du 1er trimestre 2029 (mois) : 453100 6481.665']);
    // Le mois de mars nomme son trimestre sans le contredire ; « DECEMBRE » lu en janvier est celui d'avant, à l'ouverture.
    expect(deLigne([...jan, ...fev, ...mar], '2029-04-15', 'PRLV CNSS 03/2029', -6481.665)).toEqual(['la CNSS du 1er trimestre 2029 : 453100 6481.665']);
    const an = ecr('2029-01-01', 'AN', 'AN-2029', [['432100', 0, 300.3], ['436510', 0, 700.007], ['532000', 1000.307, 0]]);
    expect(deLigne([an], '2029-01-28', 'TELEPAIEMENT DECEMBRE', -1000.307)).toEqual(['la déclaration reprise à l\'ouverture : 432100 300.300 + 436510 700.007']);
    expect(deLigne([an], '2029-02-28', 'TELEPAIEMENT 01/2029', -1000.307)).toEqual(['la déclaration reprise à l\'ouverture (mois) : 432100 300.300 + 436510 700.007']);
  });

  it('une dette pas encore née à la date de la ligne n\'est pas sûre ; une partie de ses comptes non plus, et dit ce qui reste', () => {
    expect(deLigne(mois('2029-01', 1, '31'), '2029-01-28', 'VIR SALAIRES', -6124.261)).toEqual(['les salaires de janvier 2029 (date) : 425000 6124.261']);
    const d = KC.dettesDeLigne(livre(jan), ligne('2029-02-28', 'TELEPAIEMENT', -1795.749));
    expect(dites(d)).toEqual(['la déclaration de janvier 2029 (partie) : 432100 868.123 + 436510 927.626']);
    expect(d[0]?.reste).toBe(237.104);
  });

  it('un seul mois de CNSS dû se dit une fois ; un trimestre pris par une ligne ne laisse pas ses mois à une autre', () => {
    const mensuel = ecr('2029-02-15', 'BQ', 'BQ-0215', [['453100', 2160.555, 0], ['532000', 0, 2160.555]]);
    expect(deLigne([...jan, ...fev, mensuel], '2029-03-15', 'PRLV CNSS', -2160.555)).toEqual(['la CNSS de février 2029 : 453100 2160.555']);
    const L = livre([...jan, ...fev]);
    expect(KC.dettesDeLigne(L, ligne('2029-03-15', 'PRLV', -2160.555), { prises: new Set(['cnss|2029-T1']) })).toEqual([]);
    expect(KC.dettesDeLigne(L, ligne('2029-03-15', 'PRLV', -4321.11), { prises: new Set(['cnss|2029-01']) })).toEqual([]);
  });

  it('tous les bulletins payés, ce qui reste au 425 n\'est pas un salaire ; ceux de décembre se lisent dans l\'ouverture', () => {
    const b = (id: string, net: number, payeLe = '', m = 1, annee = 2029) => ({ id, annee, mois: m, calcul: { net }, payeLe, valideLe: '2029-01-28' });
    const saisie = [ecr('2029-01-28', 'PAIE', 'PAIE-2029-01', [['640000', 6324.261, 0], ['425000', 0, 6324.261]]), ecr('2029-01-31', 'BQ', 'PAIE-2029-01', [['425000', 6124.261, 0], ['532000', 0, 6124.261]])];
    expect(restent(saisie, 'salaires')).toEqual(['2029-01 425000 200.000']);
    expect(deLigne(saisie, '2029-02-05', 'VIR TRIBUNAL OPPOSITION SALAIRE', -200, { bulletins: [b('b1', 6124.261, '2029-01-31')] })).toEqual([]);
    const an = [ecr('2029-01-01', 'AN', 'AN-2029', [['425000', 0, 6124.261], ['532000', 6124.261, 0]])], l = ligne('2029-01-03', 'VIR SALAIRES 12/2028', -6124.261);
    const decembre = (...B: unknown[]) => KC.dettesDeLigne(livre(an, undefined, { bulletinsDecembreAvant: B }), l);
    expect(decembre(b('d1', 3000.111, '', 12, 2028), b('d2', 3124.15, '', 12, 2028))).toMatchObject([{ periode: 'ouverture', bulletins: ['d1', 'd2'], sur: true }]);
    // Un autre net que la ligne : la personne le lit, rien ne se propose sûr. Tous payés : ce n'est pas un salaire.
    expect(decembre(b('d1', 3000.111, '', 12, 2028))).toMatchObject([{ bulletins: ['d1'], autreNet: 3000.111, sur: false, doute: 'bulletins' }]);
    expect(decembre(b('d1', 6124.261, '2028-12-31', 12, 2028))).toEqual([]);
  });
});
