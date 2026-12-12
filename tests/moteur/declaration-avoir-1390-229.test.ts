// Un mois où les avoirs l'emportent sur les ventes (1.390.229, essai A, décembre 2026) : la TVA collectée du mois est
// NÉGATIVE (−4,180, la TVA d'un avoir). Le formulaire disait bien « crédit à reporter 4,180 », mais l'écriture de
// déclaration portait une ligne négative, refusée par le serveur (« Le champ « lignes.1.credit » ne va pas ») : elle ne
// s'écrivait pas, et janvier annonçait « Crédit du mois précédent : 0,000 », 4,180 DT payés de trop.
//
// Les données discriminent : la TVA rendue (4,180), la TVA déductible du mois (12,350) et un timbre (1,000) ne se
// confondent pas ; janvier collecte 120,000 et déduit 11,000, si bien que le net dit quel crédit a suivi (92,470 avec
// les deux, 96,650 si la TVA rendue se perd, 109,000 sans aucun).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Case = { montant: number | null };
type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; lignes: Ligne[] };
type Livre = { ecritures?: Ecriture[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: unknown, periode: string) => { cases: Record<string, Case> };
  ecritureDeclaration: (livre: unknown, decl: unknown) => { lignes: Ligne[] };
};

const e = (id: string, date: string, journal: string, lignes: [string, number, number][]): Ecriture =>
  ({ id, date, journal, statut: 'validee', lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const decembre = (): Ecriture[] => [
  // L'avoir d'une facture de novembre : 22 DT HT, 4,180 de TVA rendue ; aucune vente en décembre.
  e('av1', '2026-12-08', 'VT', [['706', 22, 0], ['4367', 4.18, 0], ['411', 0, 26.18]]),
  // Un achat : 65 DT HT, 12,350 de TVA déductible, et le timbre d'une facture.
  e('a1', '2026-12-15', 'AC', [['601', 65, 0], ['4366', 12.35, 0], ['401', 0, 77.35]]),
  e('t1', '2026-12-20', 'VT', [['411', 1, 0], ['4371', 0, 1]]),
];
const janvier = (): Ecriture[] => [
  e('v1', '2027-01-12', 'VT', [['411', 751.579, 0], ['706', 0, 631.579], ['4367', 0, 120]]),
  e('a2', '2027-01-20', 'AC', [['601', 57.895, 0], ['4366', 11, 0], ['401', 0, 68.895]]),
];
const livreAvec = (ecritures: Ecriture[]) => { const l = KC.livreVide('d', 2026); l.ecritures = ecritures; return l; };
const somme = (lignes: Ligne[], k: 'debit' | 'credit') => Math.round(lignes.reduce((t, l) => t + l[k], 0) * 1000) / 1000;

describe('(1.390.229) la TVA collectée négative d\'un mois d\'avoirs', () => {
  it('l\'écriture du mois solde la TVA rendue sans montant négatif et la garde au crédit à reporter', () => {
    const livre = livreAvec(decembre());
    const decl = KC.declarationMensuelle(livre, '2026-12');
    expect(decl.cases.tvaCollectee?.montant).toBe(-4.18);
    expect(decl.cases.creditAReporter?.montant).toBe(16.53);
    const ecriture = KC.ecritureDeclaration(livre, decl);
    // Aucune ligne négative : c'est elle que le serveur refusait.
    expect(ecriture.lignes.filter((l) => l.debit < 0 || l.credit < 0)).toEqual([]);
    expect(somme(ecriture.lignes, 'debit')).toBe(somme(ecriture.lignes, 'credit'));
    const sur = (compte: string) => ecriture.lignes.filter((l) => l.compte === compte).map((l) => [l.debit, l.credit]);
    // Le 4367 se solde (il portait 4,180 au débit) ; le 4366 reçoit ce que l'avoir a rendu, rien n'y est imputé.
    expect(sur('4367')).toEqual([[0, 4.18]]);
    expect(sur('4366')).toEqual([[4.18, 0]]);
  });

  it('passée, l\'écriture laisse le crédit de décembre à janvier, au millime', () => {
    const dec = livreAvec(decembre());
    const ecriture = KC.ecritureDeclaration(dec, KC.declarationMensuelle(dec, '2026-12'));
    const livre = livreAvec([...decembre(), e('d12', '2026-12-31', 'OD', ecriture.lignes.map((l) => [l.compte, l.debit, l.credit])), ...janvier()]);
    const decl = KC.declarationMensuelle(livre, '2027-01');
    // 4,180 rendus + 12,350 déductibles en décembre.
    expect(decl.cases.creditReporte?.montant).toBe(16.53);
    expect(decl.cases.netAPayer?.montant).toBe(92.47);
  });
});
