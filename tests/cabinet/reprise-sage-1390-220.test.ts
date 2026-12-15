// 1.390.220 — Ce que l'essai du comptable qui garde Sage (docs/essai-semaine.md, essai B, 12/12/2026) a trouvé dans la
// reprise d'un dossier, et ce que les règles tiennent :
//   - la balance des tiers (la « balance auxiliaire » de Sage) détaille la balance d'ouverture client par client, sur
//     le même compte collectif, le total ne change jamais ; un écart reste sur une ligne sans tiers, et se dit ;
//   - le même fichier repris deux fois ne double rien ;
//   - 41100000 « Clients » est un compte collectif, pas un client nommé « Clients » ;
//   - un compte que le plan du dossier détaille (41100000) ne se propose plus aussi dans le plan de référence (411).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type L = { compte: string; libelle: string; tiers?: string; debit: number; credit: number };
type Detail = { motif: string; lignes: L[]; ignorees: { ligne: number; motif: string }[]; rapport: { tiers: number; comptes: { compte: string; tiers: number; total: number; detail: number; ecart: number }[] } };
const KC = ecranDeLaPlateforme('compta.js') as {
  rangeesDeTexte: (t: string) => string[][];
  detailParTiers: (rows: string[][], lignes: L[], fichier: string) => Detail & { codes: Record<string, string> };
  fecAuxDeTiers: (codes?: Record<string, string>) => (l: { account: string; tiers: string }) => { num: string; lib: string } | null;
  repriseDepuisBalance: (rows: string[][], fichier: string) => { lignes: L[] };
  comptesProposables: (plan: { compte: string; libelle: string }[]) => { compte: string; horsPlan?: boolean }[];
};

// La balance générale de Dar Jerba au 31/12/2025, telle que Sage la sort (plan à huit chiffres).
const generale: L[] = [
  { compte: '10100000', libelle: 'Capital social', debit: 0, credit: 10000 },
  { compte: '41100000', libelle: 'Clients', debit: 12450.75, credit: 0 },
  { compte: '40100000', libelle: 'Fournisseurs', debit: 0, credit: 7320.5 },
  { compte: '53200000', libelle: 'Banque', debit: 4869.75, credit: 0 },
];
const total = (ls: L[]) => ls.reduce<[number, number]>((a, l) => [Math.round((a[0] + l.debit) * 1000) / 1000, Math.round((a[1] + l.credit) * 1000) / 1000], [0, 0]);

// Sa balance auxiliaire : une ligne de titre, des tiers, leur compte collectif, et la ligne de total que Sage écrit.
const auxiliaire = [
  'Balance auxiliaire au 31/12/2025;;;;',
  'N° compte tiers;Intitulé;Compte collectif;Solde débiteur;Solde créditeur',
  'CHOTELULY;Hôtel Ulysse;41100000;8 200,250;',
  'CRESTOMEN;Restaurant El Menzel;41100000;4 250,500;',
  'FSEMOULE;Semoulerie du Sud;40100000;;5 000,000',
  'FBOISSON;Boissons de Djerba;40100000;;2 000,000',
  'FINCONNU;Sans collectif;;;100,000',
  'Total général;;;12 450,750;7 100,000',
].join('\n');

describe('1.390.220 — reprendre un dossier de Sage', () => {
  it('la balance des tiers détaille les comptes collectifs ; le total ne change pas ; un écart se dit', () => {
    const r = KC.detailParTiers(KC.rangeesDeTexte(auxiliaire), generale, 'BAL_AUX_DARJER.csv');
    expect(r.motif).toBe('');
    expect(r.lignes.filter((l) => l.compte === '41100000')).toEqual([
      { compte: '41100000', libelle: 'Hôtel Ulysse', tiers: 'Hôtel Ulysse', debit: 8200.25, credit: 0 },
      { compte: '41100000', libelle: 'Restaurant El Menzel', tiers: 'Restaurant El Menzel', debit: 4250.5, credit: 0 },
    ]);
    // Les fournisseurs ne font que 7 000 sur 7 320,500 : l'écart reste sur une ligne sans tiers.
    expect(r.lignes.filter((l) => l.compte === '40100000')).toEqual([
      { compte: '40100000', libelle: 'Semoulerie du Sud', tiers: 'Semoulerie du Sud', debit: 0, credit: 5000 },
      { compte: '40100000', libelle: 'Boissons de Djerba', tiers: 'Boissons de Djerba', debit: 0, credit: 2000 },
      { compte: '40100000', libelle: 'Fournisseurs', debit: 0, credit: 320.5 },
    ]);
    expect(r.rapport.comptes.map((c) => [c.compte, c.tiers, c.ecart])).toEqual([['41100000', 2, 0], ['40100000', 2, -320.5]]);
    expect(total(r.lignes)).toEqual(total(generale));
    expect(r.ignorees.map((x) => x.motif).join(' ')).toMatch(/Sans collectif/);
    // Le même fichier repris sur la balance déjà détaillée ne double rien.
    const deux = KC.detailParTiers(KC.rangeesDeTexte(auxiliaire), r.lignes, 'BAL_AUX_DARJER.csv');
    expect(deux.lignes).toEqual(r.lignes);
  });

  it('sans colonne « collectif », le début du numéro du tiers le dit ; 411 désigne 41100000', () => {
    const texte = 'Compte;Intitulé;Débit;Crédit\n41100012;Hôtel Ulysse;12450,750;0';
    const r = KC.detailParTiers(KC.rangeesDeTexte(texte), generale, 'x.csv');
    expect(r.lignes.filter((l) => l.compte === '41100000')).toEqual([{ compte: '41100000', libelle: 'Hôtel Ulysse', tiers: 'Hôtel Ulysse', debit: 12450.75, credit: 0 }]);
  });

  it('41100000 « Clients » est un compte collectif ; 41100012 est un client', () => {
    // (1.390.264) Un collectif dont l'intitulé ne commence pas par « Fournisseurs » reste un collectif : c'est son numéro qui le dit.
    const texte = 'Compte;Libellé;Débit;Crédit\n41100000;Clients;100;0\n41100012;Hôtel Ulysse;70;0\n40100000;Compte collectif des fournisseurs;0;20\n10100000;Capital;0;150';
    const r = KC.repriseDepuisBalance(KC.rangeesDeTexte(texte), 'b.csv');
    expect(r.lignes.find((l) => l.compte === '41100000')?.tiers).toBeUndefined();
    expect(r.lignes.find((l) => l.compte === '40100000')?.tiers).toBeUndefined();
    expect(r.lignes.find((l) => l.compte === '41100012')?.tiers).toBe('Hôtel Ulysse');
  });

  it('un compte que le plan du dossier détaille ne se propose plus dans le plan de référence', () => {
    const proposes = KC.comptesProposables([{ compte: '41100000', libelle: 'Clients' }]).map((c) => c.compte);
    expect(proposes).toContain('41100000');
    expect(proposes).not.toContain('411');
    expect(proposes).toContain('401');
  });

  it('(1.390.275) le code de chaque tiers dans Sage se garde, et le FEC le porte en compte auxiliaire', () => {
    const r = KC.detailParTiers(KC.rangeesDeTexte(auxiliaire), generale, 'BAL_AUX_DARJER.csv');
    expect(r.codes).toEqual({ 'Hôtel Ulysse': 'CHOTELULY', 'Restaurant El Menzel': 'CRESTOMEN', 'Semoulerie du Sud': 'FSEMOULE', 'Boissons de Djerba': 'FBOISSON' });
    const aux = KC.fecAuxDeTiers(r.codes);
    // Sur le collectif à huit chiffres, le code de Sage, jamais 41100000 ni un code tiré du nom.
    expect(aux({ account: '41100000', tiers: 'Hôtel Ulysse' })).toEqual({ num: 'CHOTELULY', lib: 'Hôtel Ulysse' });
    expect(aux({ account: '401', tiers: 'Semoulerie du Sud' })).toEqual({ num: 'FSEMOULE', lib: 'Semoulerie du Sud' });
    // Un tiers sans code garde la règle d'avant (1.378.3).
    expect(KC.fecAuxDeTiers()({ account: '411', tiers: 'Café Jasmin' })).toEqual({ num: '411CAFEJASMIN', lib: 'Café Jasmin' });
    expect(aux({ account: '411', tiers: 'Café Jasmin' })).toEqual({ num: '411CAFEJASMIN', lib: 'Café Jasmin' });
  });
});
