// 1.390.399 (V46) — la Banque du Cabinet et les écritures contre-passées : ni l'original ni son miroir ne sont des pièces à payer.
// Un règlement contre-passé revenait en « facture » à son propre numéro (BQ-1), pendant que la vraie facture restait soldée ; et
// de deux factures du même montant, c'est l'annulée que la Banque proposait de payer.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string; libelle?: string };
type Ecriture = { id: string; date: string; journal: string; piece: string; libelle: string; statut: string; contrepasseDe?: string; lignes: Ligne[] };
type LigneReleve = { id: string; date: string; libelle: string; reference: string; montant: number };
type Livre = { ecritures: Ecriture[]; releves: { id: string; compte: string; lignes: LigneReleve[] }[] };
type Piece = { piece: string; reste: number; entiere: boolean };
const KC = ecranDeLaPlateforme('compta.js') as {
  piecesOuvertes: (livre: Livre, sens: number) => Piece[];
  reponsesDeLigne: (livre: Livre, releve: string, ligne: string) => { proposees: Piece[] };
  ecritureDeReglement: (ligne: LigneReleve, pieces: Piece[], opts: { compte: string }) => { journal: string; date: string; piece: string; libelle: string; lignes: Ligne[] };
};
const ecr = (id: string, date: string, journal: string, piece: string, lignes: [string, number, number, string?][]): Ecriture => ({ id, date, journal, piece, libelle: piece, statut: 'validee',
  lignes: lignes.map(([compte, debit, credit, tiers = '']) => ({ compte, debit, credit, tiers, libelle: piece })) });
const achat = (id: string, date: string, piece: string, ttc: number) => ecr(id, date, 'AC', piece, ttc > 0 ? [['601', ttc, 0], ['401', 0, ttc, 'Medequip']] : [['401', -ttc, 0, 'Medequip'], ['609', 0, -ttc]]);
const vente = (id: string, date: string, piece: string, ttc: number) => ecr(id, date, 'VT', piece, [['411', ttc, 0, 'Hôtel Ulysse'], ['706', 0, ttc]]);
// Ce que fait le geste « Contre-passer » : l'original change d'état, son miroir porte la même pièce, débit et crédit échangés.
const contrepassee = (e: Ecriture, date: string): Ecriture[] => [{ ...e, statut: 'contrepassee' },
  { ...e, id: `cp-${e.id}`, date, libelle: `Contre-passation — ${e.libelle}`, statut: 'validee', contrepasseDe: e.id, lignes: e.lignes.map((l) => ({ ...l, debit: l.credit, credit: l.debit })) }];
const livre = (ecritures: Ecriture[], montant = -1, libelle = 'VIR EMIS'): Livre => ({ ecritures, releves: [{ id: 'r', compte: '532', lignes: [{ id: 'l1', date: '2029-03-20', libelle, reference: '', montant }] }] });
const ouvertes = (E: Ecriture[], sens = -1) => KC.piecesOuvertes(livre(E), sens).map((p) => [p.piece, p.reste, p.entiere]).sort();
const payer = (E: Ecriture[], montant: number, id: string): Ecriture => {
  const l = livre(E, montant).releves[0]?.lignes[0] as LigneReleve;
  return { ...KC.ecritureDeReglement(l, KC.piecesOuvertes(livre(E), Math.sign(montant)), { compte: '532' }), id, piece: 'BQ-1', statut: 'validee' };
};

describe('une écriture contre-passée ne se paie pas', () => {
  it('le règlement contre-passé rouvre SA facture, et n\'en devient pas une', () => {
    const E = [achat('a1', '2029-02-10', 'ME-340', 1200.125)], b = payer(E, -1200.125, 'b1');
    expect(ouvertes([...E, b])).toEqual([]);
    expect(ouvertes([...E, ...contrepassee(b, '2029-03-22')])).toEqual([['ME-340', -1200.125, true]]);
    // Payé au net de son avoir : la facture et l'avoir reviennent, et la ligne de la banque les retrouve ensemble.
    const F = [...E, achat('av', '2029-03-05', 'AV-12', -487.5)], n = payer(F, -712.625, 'b2'), apres = [...F, ...contrepassee(n, '2029-03-22')];
    expect(ouvertes([...F, n])).toEqual([]);
    expect(ouvertes(apres)).toEqual([['AV-12', 487.5, true], ['ME-340', -1200.125, true]]);
    expect(KC.reponsesDeLigne(livre(apres, -712.625, 'VIR MEDEQUIP'), 'r', 'l1').proposees.map((p) => p.piece).sort()).toEqual(['AV-12', 'ME-340']);
    // Du côté des clients, pareil.
    const V = [vente('v1', '2029-02-10', 'FAC-044', 903.118)], c = payer(V, 903.118, 'b3');
    expect(ouvertes([...V, c], 1)).toEqual([]);
    expect(ouvertes([...V, ...contrepassee(c, '2029-03-22')], 1)).toEqual([['FAC-044', 903.118, true]]);
  });

  it('de deux factures du même montant, l\'annulée ne se propose plus à la place de l\'autre', () => {
    const E = [achat('a1', '2029-02-10', 'ME-311', 1000.5), ...contrepassee(achat('a2', '2029-03-01', 'ME-340', 1000.5), '2029-03-02')];
    expect(ouvertes(E)).toEqual([['ME-311', -1000.5, true]]);
    expect(KC.reponsesDeLigne(livre(E, -1000.5, 'VIR MEDEQUIP'), 'r', 'l1').proposees.map((p) => p.piece)).toEqual(['ME-311']);
  });

  it('un miroir dont l\'original est dans l\'exercice d\'avant compte toujours : il solde ce que l\'ouverture a rouvert', () => {
    const an = ecr('an', '2029-01-01', 'AN', 'AN-2029', [['401', 0, 1000.5, 'Medequip'], ['401', 0, 300.25, 'Medequip'], ['890', 1300.75, 0]]);
    an.lignes = an.lignes.map((l, i) => ({ ...l, libelle: ['Medequip — ME-298 du 10/12/2028', 'Medequip — ME-305 du 20/12/2028', ''][i] ?? '' }));
    const miroir = contrepassee(achat('avant', '2028-12-10', 'ME-298', 1000.5), '2029-01-15').slice(1);
    expect(ouvertes([an, ...miroir])).toEqual([['ME-305', -300.25, true]]);
  });
});
