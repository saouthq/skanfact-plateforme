// 1.390.399 — La colonne « Solde » d'un relevé importé (Skander, en filmant la trésorerie) : la banque écrit le solde à côté de
// chaque opération, et la personne devait recopier à la main celui du bas. Celui de la DERNIÈRE opération est proposé, dans
// l'ordre du fichier ou dans l'ordre inverse ; un solde qui ne suit pas ses mouvements ne propose rien.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Lu = { motif: string; lignes: { date: string; montant: number }[]; soldes: { debut: number | null; fin: number | null; finLe?: string } };
const KC = ecranDeLaPlateforme('compta.js') as { rangeesDeTexte: (t: string) => string[][]; releveDepuisCsv: (r: string[][], assoc?: Record<string, number>) => Lu };
const lire = (tete: string, l: string[], assoc?: Record<string, number>) => KC.releveDepuisCsv(KC.rangeesDeTexte([tete, ...l].join('\r\n')), assoc);
const TETE = 'Date;Libellé;Débit;Crédit;Solde';
const TROIS = ['03/11/2026;VIR SORAYA;;1 200,500;6 200,500', '09/11/2026;PRLV STEG;310,125;;5 890,375', '27/11/2026;FRAIS;12,250;;5 878,125'];

describe('1.390.399 — la colonne « Solde » d\'un relevé', () => {
  it('propose le solde de la dernière opération, sa date, et déduit le départ', () => {
    expect(lire(TETE, TROIS).soldes).toEqual({ debut: 5000, fin: 5878.125, finLe: '2026-11-27' });
  });

  it('se lit aussi du plus récent au plus ancien, comme beaucoup de banques l\'exportent', () => {
    expect(lire(TETE, [...TROIS].reverse()).soldes).toEqual({ debut: 5000, fin: 5878.125, finLe: '2026-11-27' });
  });

  it('d\'un seul jour, l\'enchaînement des soldes dit dans quel sens lire', () => {
    const jour = TROIS.map((l) => l.replace(/^\d\d/, '09'));
    expect(lire(TETE, jour).soldes).toEqual({ debut: 5000, fin: 5878.125, finLe: '2026-11-09' });
    expect(lire(TETE, [...jour].reverse()).soldes).toEqual({ debut: 5000, fin: 5878.125, finLe: '2026-11-09' });
  });

  it('un solde écrit seulement en fin de journée compte les opérations du jour', () => {
    const l = ['03/11/2026;VIR SORAYA;;1 200,500;6 200,500', '09/11/2026;PRLV STEG;310,125;;', '09/11/2026;CHQ 1452;100,000;;5 790,375'];
    expect(lire(TETE, l).soldes).toEqual({ debut: 5000, fin: 5790.375, finLe: '2026-11-09' });
    expect(lire(TETE, ['09/11/2026;PRLV STEG;310,125;;5 890,375', '09/11/2026;CHQ 1452;100,000;;']).soldes.fin).toBeNull();
  });

  it('un découvert reste un découvert', () => {
    expect(lire(TETE, ['03/11/2026;PRLV STEG;310,125;;-60,125']).soldes).toEqual({ debut: 250, fin: -60.125, finLe: '2026-11-03' });
  });

  it('ne propose rien quand la colonne ne suit pas les mouvements, ou qu\'une opération n\'a pas de jour lisible', () => {
    expect(lire(TETE, [...TROIS.slice(0, 2), '27/11/2026;FRAIS;12,250;;9 999,000']).soldes.fin).toBeNull();
    const perdue = lire(TETE, [...TROIS, '31/11/2026;AGIOS;40,000;;5 838,125']);
    expect([perdue.lignes.length, perdue.soldes.fin]).toEqual([3, null]);
  });

  it('une ligne « Solde final » de la banque passe avant sa colonne', () => {
    const r = lire(TETE, [...TROIS, ';Solde final au 30/11/2026;;5 870,000;']).soldes;
    expect([r.fin, r.finLe]).toEqual([5870, undefined]);
  });

  it('sert aussi quand la personne a choisi ses colonnes elle-même (le Cabinet), et ne change rien sans colonne « Solde »', () => {
    expect(lire(TETE, TROIS, { date: 0, libelle: 1, debit: 2, credit: 3 }).soldes.fin).toBe(5878.125);
    expect(lire('Date;Libellé;Débit;Crédit', TROIS.map((l) => l.split(';').slice(0, 4).join(';'))).soldes).toEqual({ debut: null, fin: null });
  });
});
