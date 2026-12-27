// La Banque du Cabinet, ce qu'une ligne du relevé PAIE quand le livre n'a pas encore son écriture de banque (1.208.0,
// maquette B7, B12, B13) : une facture ouverte du même montant, une facture payée au net de sa retenue à la source (à un
// taux réglé par le cabinet, au millime), plusieurs factures dont la somme fait la remise. Seule une réponse UNIQUE se
// propose, et l'écriture de règlement solde chaque pièce (pour que le lettrage la referme).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string; libelle?: string; lettre?: string };
type Ecriture = { id: string; date: string; journal: string; piece: string; libelle: string; statut: string; lignes: Ligne[] };
type LigneReleve = { id: string; date: string; libelle: string; reference: string; montant: number };
type Livre = { ecritures: Ecriture[]; releves: { id: string; compte: string; lignes: LigneReleve[] }[] };
type Piece = { ecritureId: string; piece: string; tiers: string; compte: string; reste: number; entiere: boolean; seule: boolean; statut: string };
type Reponses = { ouvertes: Piece[]; proposees: Piece[]; pourquoi: string; retenue: { taux: number; montant: number } | null; remise: Piece[] | null };
const KC = ecranDeLaPlateforme('compta.js') as {
  piecesOuvertes: (livre: Livre, sens: number, opts?: unknown) => Piece[];
  reponsesDeLigne: (livre: Livre, releve: string, ligne: string, opts?: unknown) => Reponses;
  COMPTE_FRAIS_ACHAT: string;
  retenueDeReglement: (pieces: Piece[], montant: number, taux: number[]) => { taux: number; montant: number } | null;
  ecritureDeReglement: (ligne: LigneReleve, pieces: Piece[], opts: unknown) => { lignes: Ligne[]; piece: string };
};

const vente = (id: string, date: string, piece: string, tiers: string, ttc: number, statut = 'validee'): Ecriture => ({ id, date, journal: 'VT', piece, libelle: `Facture ${tiers}`, statut,
  lignes: [{ compte: '411', tiers, debit: ttc, credit: 0 }, { compte: '7071', debit: 0, credit: ttc }] });
const achat = (id: string, date: string, piece: string, tiers: string, ttc: number, statut = 'brouillard'): Ecriture => ({ id, date, journal: 'AC', piece, libelle: `Facture ${tiers}`, statut,
  lignes: [{ compte: '6022', debit: ttc, credit: 0 }, { compte: '401', tiers, debit: 0, credit: ttc }] });
// La première ligne du relevé d'un livre d'essai.
const ligne1 = (L: Livre): LigneReleve => { const r = L.releves[0]?.lignes[0]; if (!r) throw new Error('relevé vide'); return r; };
const livre = (ecritures: Ecriture[], lignes: Omit<LigneReleve, 'reference'>[]): Livre => ({ ecritures, releves: [{ id: 'r', compte: '532', lignes: lignes.map((l) => ({ reference: '', ...l })) }] });

describe('ce qu\'une ligne du relevé paie', () => {
  it('une facture ouverte du même montant se propose, avec le mot de la banque et « la seule non réglée »', () => {
    const L = livre([achat('a1', '2026-09-30', 'FA-0919', 'STEG', 186.419), achat('a2', '2026-09-12', 'FA-0913', 'Levures du Sahel', 407.197)],
      [{ id: 'l1', date: '2026-10-02', libelle: 'PRLV STEG 0298 4471', montant: -186.419 }]);
    const r = KC.reponsesDeLigne(L, 'r', 'l1');
    expect(r.proposees.map((p) => p.piece)).toEqual(['FA-0919']);
    expect(r.pourquoi).toBe('même montant · « STEG » · la seule non réglée');
    // Un virement reçu ne paie jamais une facture de fournisseur : le sens choisit le compte.
    expect(KC.piecesOuvertes(L, 1)).toEqual([]);
  });

  it('une facture déjà couverte par un règlement non lettré du même tiers ne se propose plus (on la paierait deux fois)', () => {
    const regle: Ecriture = { id: 'b1', date: '2026-09-20', journal: 'BQ', piece: '', libelle: 'VIR RECU CAFE JASMIN', statut: 'brouillard',
      lignes: [{ compte: '532', debit: 512, credit: 0 }, { compte: '411', tiers: 'Café Jasmin', debit: 0, credit: 512 }] };
    const L = livre([vente('v1', '2026-07-20', 'FV-0379', 'Café Jasmin', 512), vente('v2', '2026-08-20', 'FV-0386', 'Café Jasmin', 512), regle],
      [{ id: 'l1', date: '2026-09-25', libelle: 'VIR RECU CAFE JASMIN', montant: 512 }]);
    // La plus ancienne est payée : seule FV-0386 reste ouverte, et c'est elle qui se propose.
    expect(KC.piecesOuvertes(L, 1).map((p) => p.piece)).toEqual(['FV-0386']);
    expect(KC.reponsesDeLigne(L, 'r', 'l1').proposees.map((p) => p.piece)).toEqual(['FV-0386']);
  });

  it('deux factures du même montant : le tiers que la banque nomme départage, sinon rien ne se propose', () => {
    const L = livre([vente('v1', '2026-09-02', 'FV-01', 'Hôtel Dar Jerba', 610.5), vente('v2', '2026-09-03', 'FV-02', 'Épicerie Ennour', 610.5)],
      [{ id: 'l1', date: '2026-09-25', libelle: 'VIR RECU HOTEL DAR JERBA', montant: 610.5 }, { id: 'l2', date: '2026-09-25', libelle: 'VIR RECU 0042', montant: 610.5 }]);
    expect(KC.reponsesDeLigne(L, 'r', 'l1').proposees.map((p) => p.piece)).toEqual(['FV-01']);
    expect(KC.reponsesDeLigne(L, 'r', 'l2').proposees).toEqual([]);
  });

  it('(1.390.242) deux factures du même montant : la référence de l\'une au libellé la propose ; « 12 » seul ne prouve rien', () => {
    const L = livre([vente('v1', '2027-04-01', 'K-2704-023', 'Agence Zarzis', 639.407), vente('v2', '2027-04-02', 'K-2704-024', 'Agence Kerkennah', 639.407)],
      [{ id: 'l1', date: '2027-04-21', libelle: 'VIR RECU FACT K-2704-024', montant: 639.407 }, { id: 'l2', date: '2027-04-21', libelle: 'VIR RECU 2704/024', montant: 639.407 },
        { id: 'l3', date: '2027-04-21', libelle: 'VIR RECU 024 DU 23', montant: 639.407 }]);
    const r = KC.reponsesDeLigne(L, 'r', 'l1');
    expect(r.proposees.map((p) => p.piece)).toEqual(['K-2704-024']);
    expect(r.pourquoi).toBe('même montant · réf. K-2704-024 au libellé · la seule non réglée');
    expect(KC.reponsesDeLigne(L, 'r', 'l2').proposees.map((p) => p.piece)).toEqual(['K-2704-024']);
    expect(KC.reponsesDeLigne(L, 'r', 'l3').proposees).toEqual([]);
  });

  it('au net de sa retenue : reconnue au millime à un taux du cabinet, jamais sans taux réglé', () => {
    const L = livre([achat('a1', '2026-09-03', 'FA-0914', 'Minoterie du Cap Bon', 1846.2)],
      [{ id: 'l1', date: '2026-09-08', libelle: 'VIR Minoterie du Cap Bon', montant: -1818.507 }]);
    // Aucun taux : la ligne paie moins que la facture, c'est un écart, rien ne se propose (la règle inconnue ne fait rien).
    expect(KC.reponsesDeLigne(L, 'r', 'l1').proposees).toEqual([]);
    const r = KC.reponsesDeLigne(L, 'r', 'l1', { taux: [3, 1.5] });
    expect(r.proposees.map((p) => p.piece)).toEqual(['FA-0914']);
    expect(r.retenue).toEqual({ taux: 1.5, montant: 27.693 });
    expect(r.pourquoi).toBe('net de sa retenue 27,693 · certificat à remettre');
    // Un millime de trop et ce n'est plus une retenue : un paiement partiel ne se déguise pas en retenue.
    expect(KC.retenueDeReglement(r.proposees, -1818.506, [1.5])).toBeNull();
    // L'écriture : 401 au débit pour toute la facture, la banque pour le net, la retenue opérée (une dette) pour le reste.
    const ec = KC.ecritureDeReglement(ligne1(L), r.proposees, { compte: '532', retenue: r.retenue });
    expect(ec.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([['532', 0, 1818.507], ['401', 1846.2, 0], ['4352', 0, 27.693]]);
    expect(ec.lignes[1]?.tiers).toBe('Minoterie du Cap Bon');
  });

  it('une retenue subie par un client va au 4358 (une créance), au débit', () => {
    const L = livre([vente('v1', '2026-09-15', 'FV-0388', 'Hôtel Dar Jerba', 2446)],
      [{ id: 'l1', date: '2026-09-20', libelle: 'VIR RECU Hotel Dar Jerba', montant: 2409.31 }]);
    const r = KC.reponsesDeLigne(L, 'r', 'l1', { taux: [1.5] });
    expect(r.pourquoi).toBe('net de sa retenue 36,690 · certificat à demander');
    const ec = KC.ecritureDeReglement(ligne1(L), r.proposees, { compte: '532', retenue: r.retenue });
    expect(ec.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([['532', 2409.31, 0], ['411', 0, 2446], ['4358', 36.69, 0]]);
  });

  it('(1.390.441) la retenue se lit sans le timbre d\'une vente ni les frais d\'un achat, comme chez l\'entreprise ; avec, si la banque le dit', () => {
    const avecTimbre: Ecriture = { id: 'v1', date: '2026-09-15', journal: 'VT', piece: 'FV-0401', libelle: 'Facture Sotuver', statut: 'validee',
      lignes: [{ compte: '411', tiers: 'Sotuver', debit: 11901, credit: 0 }, { compte: '7071', debit: 0, credit: 10000 }, { compte: '4367', debit: 0, credit: 1900 }, { compte: '4368', debit: 0, credit: 1 }] };
    const lignes = [{ id: 'sans', date: '2026-09-20', libelle: 'VIR RECU SOTUVER', montant: 11782 }, { id: 'avec', date: '2026-09-20', libelle: 'VIR RECU SOTUVER', montant: 11781.99 },
      { id: 'autre', date: '2026-09-20', libelle: 'VIR RECU SOTUVER', montant: 11781.995 }];
    const L = livre([avecTimbre], lignes), lu = (id: string, M = L) => KC.reponsesDeLigne(M, 'r', id, { taux: [1.5, 1] }).retenue;
    expect(lu('sans')).toEqual({ taux: 1, montant: 119 });
    expect(lu('avec')).toEqual({ taux: 1, montant: 119.01 });
    expect(lu('autre')).toBeNull();
    // Le timbre au compte que ce dossier lui a donné (437500), et rien d'ôté quand la pièce est déjà payée en partie.
    const ailleurs = { ...avecTimbre, lignes: avecTimbre.lignes.map((l) => (l.compte === '4368' ? { ...l, compte: '437500' } : l)) };
    expect(lu('sans', livre([ailleurs], lignes))).toBeNull();
    expect(lu('sans', { ...livre([ailleurs], lignes), plan: [{ compte: '437500', role: 'timbre' }] } as Livre)).toEqual({ taux: 1, montant: 119 });
    const acompte: Ecriture = { id: 'b1', date: '2026-09-17', journal: 'BQ', piece: 'FV-0401', libelle: 'Acompte', statut: 'validee',
      lignes: [{ compte: '532', debit: 1901, credit: 0 }, { compte: '411', tiers: 'Sotuver', debit: 0, credit: 1901 }] };
    expect(lu('p', livre([avecTimbre, acompte], [{ id: 'p', date: '2026-09-20', libelle: 'VIR RECU SOTUVER', montant: 9900 }]))).toEqual({ taux: 1, montant: 100 });
    expect(lu('q', livre([avecTimbre, acompte], [{ id: 'q', date: '2026-09-20', libelle: 'VIR RECU SOTUVER', montant: 9900.01 }]))).toBeNull();
    // Un achat venu de l'entreprise : ses frais (timbre, port) sont à part, au compte de DEFAULT_ACCOUNTS.
    expect(KC.COMPTE_FRAIS_ACHAT).toBe((ecranDeLaPlateforme('core.js') as { DEFAULT_ACCOUNTS: { fraisAccessoires: string } }).DEFAULT_ACCOUNTS.fraisAccessoires);
    const recu: Ecriture = { id: 'a1', date: '2026-09-03', journal: 'AC', piece: 'FA-77', libelle: 'Achat Sahel Verre', statut: 'validee',
      lignes: [{ compte: '607', debit: 2000, credit: 0 }, { compte: '4366', debit: 380, credit: 0 }, { compte: '608', debit: 21, credit: 0 }, { compte: '401', tiers: 'Sahel Verre', debit: 0, credit: 2401 }] };
    expect(lu('l1', livre([recu], [{ id: 'l1', date: '2026-09-08', libelle: 'VIR SAHEL VERRE', montant: -2377.2 }]))).toEqual({ taux: 1, montant: 23.8 });
  });

  it('une remise de chèques : trois factures dont la somme fait la ligne, ventilées une par une', () => {
    const L = livre([vente('v1', '2026-07-20', 'FV-0379', 'Café Jasmin', 512), vente('v2', '2026-07-24', 'FV-0391', 'Hôtel Dar Jerba', 610.5),
      vente('v3', '2026-07-28', 'FV-0398', 'Épicerie Ennour', 220), vente('v4', '2026-07-29', 'FV-0399', 'Épicerie Ennour', 97.25)],
    [{ id: 'l1', date: '2026-09-25', libelle: 'REMISE CHQ 3 CHEQUES', montant: 1342.5 }]);
    const r = KC.reponsesDeLigne(L, 'r', 'l1');
    expect(r.proposees.map((p) => p.piece).sort()).toEqual(['FV-0379', 'FV-0391', 'FV-0398']);
    expect(r.pourquoi).toBe('3 pièces : leur somme fait la ligne');
    const ec = KC.ecritureDeReglement(ligne1(L), r.proposees, { compte: '532' });
    expect(ec.lignes.reduce((s, l) => s + l.debit - l.credit, 0)).toBeCloseTo(0, 6);
    expect(ec.lignes.filter((l) => l.compte === '411').map((l) => l.libelle).sort()).toEqual(['Café Jasmin · lettre FV-0379', 'Hôtel Dar Jerba · lettre FV-0391', 'Épicerie Ennour · lettre FV-0398']);
    // Deux combinaisons qui tombent juste : on ne choisit pas à la place du comptable.
    const L2 = livre([...L.ecritures, vente('v5', '2026-07-30', 'FV-0400', 'Café Jasmin', 732)], L.releves[0]?.lignes ?? []);
    expect(KC.reponsesDeLigne(L2, 'r', 'l1').proposees).toEqual([]);
  });

  // (1.390.254, essai A du 05/01/2029) FAC-048 réglée par la banque, sans lettrage ni tiers commun (la ligne 411 d'une
  // facture venue de l'entreprise ne porte pas de tiers) : la banque la reproposait à un second virement du même montant.
  it('un règlement qui nomme sa pièce (« · lettre FAC-048 ») la paie, sans tiers commun ni lettrage ; il ne couvre qu\'elle', () => {
    const sansTiers = (id: string, date: string, piece: string, ttc: number): Ecriture => { const v = vente(id, date, piece, '', ttc); v.lignes.forEach((l) => { if (l.compte === '411') delete l.tiers; }); return v; };
    const regle: Ecriture = { id: 'b1', date: '2028-11-12', journal: 'BQ', piece: 'FAC-048', libelle: 'VIR RECU GHALI', statut: 'validee',
      lignes: [{ compte: '532', debit: 99.532, credit: 0 }, { compte: '411', tiers: 'Quincaillerie Ghali', libelle: 'Quincaillerie Ghali · lettre FAC-048', debit: 0, credit: 99.532 }] };
    const L = livre([sansTiers('v1', '2028-10-09', 'FAC-048', 99.532), sansTiers('v2', '2028-11-20', 'FAC-050', 99.532), vente('v3', '2028-11-02', 'FAC-044', 'Quincaillerie Ghali', 60.125), regle], []);
    // 048 est payée ; 050 (même montant) et 044 (même tiers que le règlement) restent dues : le règlement nommé ne les couvre pas.
    expect(KC.piecesOuvertes(L, 1).map((p) => [p.piece, p.reste]).sort()).toEqual([['FAC-044', 60.125], ['FAC-050', 99.532]]);
    // Un règlement partiel qui nomme sa pièce : elle reste ouverte du reste, et n'est plus « entière ».
    const partiel = { ...regle, lignes: [{ compte: '532', debit: 40, credit: 0 }, { compte: '411', tiers: 'Quincaillerie Ghali', libelle: 'Quincaillerie Ghali · lettre FAC-048', debit: 0, credit: 40 }] };
    const o = KC.piecesOuvertes(livre([sansTiers('v1', '2028-10-09', 'FAC-048', 99.532), partiel], []), 1);
    expect(o.map((p) => [p.piece, p.reste, p.entiere])).toEqual([['FAC-048', 59.532, false]]);
  });

  // (1.390.385, N25, essai « Nejla ») La balance d'ouverture détaillée par tiers porte une seule pièce, « OUVERTURE » : les
  // règlements de la Cimenterie et de Meubles Dridi s'en déduisaient en bloc, et la créance d'Agro disparaissait.
  it('une ouverture que plusieurs clients portent se paie client par client', () => {
    const ouverture: Ecriture = { id: 'an', date: '2029-01-01', journal: 'AN', piece: 'OUVERTURE', libelle: 'Balance d\'ouverture', statut: 'validee', lignes: [
      { compte: '411000', tiers: 'Agro Sahel Export', debit: 19500, credit: 0 }, { compte: '411000', tiers: 'Cimenterie de Bizerte', debit: 31240.12, credit: 0 },
      { compte: '411000', tiers: 'Meubles Dridi', debit: 8000, credit: 0 }, { compte: '101000', debit: 0, credit: 58740.12 }] };
    const paye = (id: string, date: string, tiers: string, montant: number, libelle: string): Ecriture => ({ id, date, journal: 'BQ', piece: 'OUVERTURE', libelle: 'VIR RECU', statut: 'validee',
      lignes: [{ compte: '532000', debit: montant, credit: 0 }, { compte: '411000', tiers, libelle, debit: 0, credit: montant }] });
    const facture = (piece: string, date: string, ttc: number): Ecriture => { const v = vente(piece, date, piece, 'Agro Sahel Export', ttc); v.lignes.forEach((l) => { if (l.compte === '411') l.compte = '411000'; }); return v; };
    const janvier = [ouverture, paye('b1', '2029-01-12', 'Cimenterie de Bizerte', 31240.12, 'Cimenterie de Bizerte · lettre OUVERTURE'), paye('b2', '2029-01-20', 'Meubles Dridi', 8000, 'Meubles Dridi · lettre OUVERTURE')];
    const L = livre(janvier, [{ id: 'l1', date: '2029-02-06', libelle: 'VIR RECU AGRO SAHEL EXPORT REGL 2028', montant: 19305 }]);
    expect(KC.piecesOuvertes(L, 1, { compteClients: '411000' }).map((p) => [p.tiers, p.reste, p.entiere])).toEqual([['Agro Sahel Export', 19500, true]]);
    // La ligne de février, nette de 1 % de retenue, trouve sa pièce.
    expect(KC.reponsesDeLigne(L, 'r', 'l1', { compteClients: '411000', taux: [1] }).proposees.map((p) => [p.tiers, p.piece])).toEqual([['Agro Sahel Export', 'OUVERTURE']]);
    // Mars : l'ouverture d'Agro payée (à la main, sans nommer la pièce), ses deux factures de 2029 restent dues en entier.
    const mars = livre([...janvier, paye('b3', '2029-02-06', 'Agro Sahel Export', 19500, 'VIR RECU AGRO SAHEL'), facture('F29-006', '2029-01-25', 10699.1), facture('F29-009', '2029-02-22', 13335.991)], []);
    expect(KC.piecesOuvertes(mars, 1, { compteClients: '411000' }).map((p) => [p.piece, p.reste])).toEqual([['F29-009', 13335.991], ['F29-006', 10699.1]]);
    // Dridi paie 250,500 de trop en nommant l'ouverture : le trop-payé reste à lui, la créance d'Agro ne bouge pas.
    const trop = livre([ouverture, paye('b5', '2029-01-20', 'Meubles Dridi', 8250.5, 'Meubles Dridi · lettre OUVERTURE')], []);
    expect(KC.piecesOuvertes(trop, 1, { compteClients: '411000' }).map((p) => [p.tiers, p.reste]).sort()).toEqual([['Agro Sahel Export', 19500], ['Cimenterie de Bizerte', 31240.12]]);
    // Un règlement qui nomme une facture que ce livre n'a pas (2028, reprise en bloc) couvre son client, pas un autre.
    const ancienne = livre([ouverture, paye('b4', '2029-01-12', 'Meubles Dridi', 8000, 'Meubles Dridi · lettre F28-311')], []);
    expect(KC.piecesOuvertes(ancienne, 1, { compteClients: '411000' }).map((p) => p.tiers).sort()).toEqual(['Agro Sahel Export', 'Cimenterie de Bizerte']);
  });

  it('une pièce lettrée ou au brouillard le dit : lettrable seulement validée, entière et seule sur son compte', () => {
    const v = vente('v1', '2026-09-02', 'FV-01', 'Café Jasmin', 100);
    const b = vente('v2', '2026-09-03', 'FV-02', 'Café Jasmin', 50, 'brouillard');
    const lettree = vente('v3', '2026-09-04', 'FV-03', 'Café Jasmin', 70);
    const l0 = lettree.lignes[0];
    if (l0) l0.lettre = 'A';
    const p = KC.piecesOuvertes(livre([v, b, lettree], []), 1);
    expect(p.map((x) => [x.piece, x.statut, x.entiere, x.seule])).toEqual([['FV-02', 'brouillard', true, true], ['FV-01', 'validee', true, true]]);
  });
});
