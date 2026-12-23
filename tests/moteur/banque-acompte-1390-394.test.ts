// 1.390.394 (N45) — la Banque du Cabinet : une ligne qui paie une facture en partie, et une facture moins son avoir.
// « VIR EMIS MEDEQUIP TUNISIE ACOMPTE ME-311 −4 000,000 » pour une facture de 8 093,000 : rien ne le disait, et l'avoir se
// retranchait d'office de la facture la plus ancienne.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string; libelle?: string };
type Ecriture = { id: string; date: string; journal: string; piece: string; libelle: string; statut: string; lignes: Ligne[] };
type LigneReleve = { id: string; date: string; libelle: string; reference: string; montant: number };
type Livre = { ecritures: Ecriture[]; releves: { id: string; compte: string; lignes: LigneReleve[] }[] };
type Piece = { piece: string; reste: number; avoir: boolean; entiere: boolean };
type Partiel = { piece: Piece; du: number; pieces: Piece[] } | null;
const KC = ecranDeLaPlateforme('compta.js') as {
  piecesOuvertes: (livre: Livre, sens: number) => Piece[];
  reponsesDeLigne: (livre: Livre, releve: string, ligne: string, o?: { taux: number[] }) => { proposees: Piece[]; pourquoi: string };
  reglementPartiel: (pieces: Piece[], montant: number) => Partiel;
  retenueDeReglement: (pieces: Piece[], montant: number, taux: number[]) => { taux: number; montant: number } | null;
  ecritureDeReglement: (ligne: LigneReleve, pieces: Piece[], opts: { compte: string }) => { lignes: Ligne[] };
};
const achat = (id: string, date: string, piece: string, tiers: string, ttc: number): Ecriture => ({ id, date, journal: 'AC', piece, libelle: piece, statut: 'validee',
  lignes: ttc > 0 ? [{ compte: '601', debit: ttc, credit: 0 }, { compte: '401', tiers, debit: 0, credit: ttc }] : [{ compte: '401', tiers, debit: -ttc, credit: 0 }, { compte: '609', debit: 0, credit: -ttc }] });
const banque = (id: string, date: string, lignes: Ligne[]): Ecriture => ({ id, date, journal: 'BQ', piece: id, libelle: id, statut: 'brouillard', lignes });
const regle = (ecritures: Ecriture[], montant: number, libelle = 'VIR EMIS'): Livre => ({ ecritures, releves: [{ id: 'r', compte: '532', lignes: [{ id: 'l1', date: '2029-03-20', libelle, reference: '', montant }] }] });
const ouvertes = (L: Livre) => KC.piecesOuvertes(L, -1).map((p) => [p.piece, p.reste, p.entiere]).sort();
const cochees = (L: Livre, ...noms: string[]) => KC.piecesOuvertes(L, -1).filter((p) => noms.includes(p.piece));

describe('régler en partie', () => {
  const L = regle([achat('a1', '2029-02-10', 'ME-311', 'MEDEQUIP TUNISIE', 8093), achat('a2', '2029-03-01', 'ME-340', 'MEDEQUIP TUNISIE', 1200.125)], -4000);
  const ligne = L.releves[0]?.lignes[0] as LigneReleve;

  it('un acompte : l\'écriture porte ce que la ligne paie, il reste 4 093,000, et la ligne d\'après le retrouve', () => {
    const p = KC.reglementPartiel(cochees(L, 'ME-311'), -4000);
    expect([p?.piece.piece, p?.du]).toEqual(['ME-311', 4093]);
    const e = KC.ecritureDeReglement(ligne, p?.pieces ?? [], { compte: '532' });
    expect(e.lignes.map((x) => [x.compte, x.debit, x.credit, x.tiers ?? ''])).toEqual([['532', 0, 4000, ''], ['401', 4000, 0, 'MEDEQUIP TUNISIE']]);
    const apres = regle([...L.ecritures, banque('b1', '2029-03-20', e.lignes)], -4093, 'VIR EMIS SOLDE');
    expect(ouvertes(apres)).toEqual([['ME-311', -4093, false], ['ME-340', -1200.125, true]]);
    expect(KC.reponsesDeLigne(apres, 'r', 'l1').proposees.map((x) => x.piece)).toEqual(['ME-311']);
  });

  it('deux factures cochées : la plus ancienne est payée, la récente en partie ; une de trop, ou une ligne plus grande, rien', () => {
    const deux = cochees(L, 'ME-311', 'ME-340');
    expect(KC.reglementPartiel(deux, -9000)).toMatchObject({ piece: { piece: 'ME-340' }, du: 293.125 });
    expect(KC.reglementPartiel(deux, -9000)?.pieces.map((x) => [x.piece, x.reste]).sort()).toEqual([['ME-311', -8093], ['ME-340', -907]]);
    expect(KC.reglementPartiel(deux, -8093)).toBeNull();
    expect(KC.reglementPartiel(deux, -9293.125)).toBeNull();
    expect(KC.reglementPartiel(deux, -9500)).toBeNull();
    expect(KC.reglementPartiel(deux, 4000)).toBeNull();
  });
});

describe('une facture moins son avoir', () => {
  const pieces = [achat('a1', '2029-02-10', 'ME-311', 'Medequip', 8093), achat('a2', '2029-03-01', 'ME-340', 'Medequip', 1200.125), achat('av', '2029-03-05', 'AV-12', 'Medequip', -487.5), achat('a3', '2029-03-02', 'ST-1', 'STEG', 712.625)];

  it('l\'avoir se lit à part, ne diminue pas la plus ancienne facture, et la bonne se propose avec lui', () => {
    const L = regle(pieces, -712.625, 'VIR EMIS MEDEQUIP');
    expect(ouvertes(L)).toEqual([['AV-12', 487.5, true], ['ME-311', -8093, true], ['ME-340', -1200.125, true], ['ST-1', -712.625, true]]);
    // 1 200,125 − 487,500 = 712,625 ; mais une facture entière du même montant existe : elle passe avant, et le tiers départage.
    expect(KC.reponsesDeLigne(L, 'r', 'l1').proposees.map((x) => x.piece)).toEqual(['ST-1']);
    const sans = regle(pieces.slice(0, 3), -712.625);
    const r = KC.reponsesDeLigne(sans, 'r', 'l1');
    expect([r.proposees.map((x) => x.piece), r.pourquoi]).toEqual([['ME-340', 'AV-12'], 'moins l\'avoir, au millime']);
    const e = KC.ecritureDeReglement(sans.releves[0]?.lignes[0] as LigneReleve, r.proposees, { compte: '532' });
    expect(e.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['532', 0, 712.625], ['401', 1200.125, 0], ['401', 0, 487.5]]);
    // Une fois passée, ni la facture ni l'avoir ne reviennent, et l'avoir rendu n'est pas une facture de plus.
    expect(ouvertes(regle([...pieces.slice(0, 3), banque('b1', '2029-03-20', e.lignes)], -1))).toEqual([['ME-311', -8093, true]]);
  });

  it('l\'avoir d\'un autre fournisseur ne se mêle pas ; un avoir du même montant annule sa facture ; un règlement net sans nom solde les deux', () => {
    const autre = [achat('a1', '2029-02-10', 'ME-311', 'Medequip', 1200.125), achat('av', '2029-03-05', 'AV-12', 'Autre', -487.5)];
    expect(KC.reponsesDeLigne(regle(autre, -712.625), 'r', 'l1').proposees).toEqual([]);
    const annulee = [achat('a1', '2029-02-10', 'ME-311', 'Medequip', 1200.125), achat('av', '2029-03-05', 'AV-12', 'Medequip', -1200.125)];
    expect(ouvertes(regle(annulee, -1))).toEqual([]);
    const net = [achat('a1', '2029-02-10', 'ME-311', 'Medequip', 1200.125), achat('av', '2029-03-05', 'AV-12', 'Medequip', -487.5),
      banque('b1', '2029-03-10', [{ compte: '532', debit: 0, credit: 712.625 }, { compte: '401', tiers: 'Medequip', debit: 712.625, credit: 0 }])];
    expect(ouvertes(regle(net, -1))).toEqual([]);
  });

  it('la retenue à la source se compte sur le net de l\'avoir', () => {
    const L = regle(pieces.slice(1, 3), -1);   // 712,625 ; 1,5 % de chaque pièce : 18,002 − 7,313 = 10,689
    expect(KC.retenueDeReglement(cochees(L, 'ME-340', 'AV-12'), -701.936, [1.5])).toEqual({ taux: 1.5, montant: 10.689 });
  });
});
