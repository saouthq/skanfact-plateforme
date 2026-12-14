// (1.390.260, essai en production « Cabinet », 14/12/2026) Ce que Sonia a dû retoucher dans ses tableurs pour qu'ils
// entrent : une balance à une seule colonne « Solde » signée, une colonne « Date embauche » sans apostrophe, et les colonnes
// Ville, Activité, Forme, Régime et TVA d'une liste de clients, laissées de côté alors que la fiche les a.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; libelle: string; debit: number; credit: number };
const KC = ecranDeLaPlateforme('compta.js') as {
  comptesQuiCorrespondent: (plan: { compte: string; libelle: string }[], q: string, max?: number) => { compte: string }[];
  repriseDepuisBalance: (rows: string[][], fichier: string) => { motif: string; lignes: Ligne[]; balance: { colonnes: string; ecart: number } };
};
function cabcore() {
  const bac: Record<string, unknown> = {};
  bac.self = bac;
  vm.createContext(bac);
  vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
  return bac.CabCore as {
    parseSalariesLines: (t: string, o: unknown) => { salaries: { nom: string; embauche: string; embaucheSupposee: boolean }[]; colonnesIgnorees: string[] };
    parseDossierLines: (t: string, d: unknown[]) => { dossiers: Record<string, string>[]; colonnesIgnorees: string[] };
  };
}
const K = cabcore();

describe('1.390.260 — les tableurs d\'une comptable qui arrive', () => {
  it('une balance à une seule colonne « Solde » : positive au débit, négative au crédit', () => {
    const r = KC.repriseDepuisBalance([['Compte', 'Intitulé', 'Solde'], ['101', 'Capital', '-10 000,000'], ['532', 'Banque', '12 500,500'],
      ['453', 'CNSS', '-2 500,500'], ['401', 'Fournisseurs', '0']], 'pharmacie.csv');
    expect(r.motif).toBe('');
    expect(r.balance.colonnes).toBe('solde');
    expect(r.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([['101', 0, 10000], ['532', 12500.5, 0], ['453', 0, 2500.5]]);
    expect(r.balance.ecart).toBe(0);
  });

  it('(1.390.264) « Clients, effets à recevoir » sous un numéro de tiers reste un compte : la colonne « Tiers » ne reprend pas son intitulé', () => {
    const r = KC.repriseDepuisBalance([['Compte', 'Intitulé', 'Débit', 'Crédit'], ['41110000', 'Clients, effets à recevoir', '2 400,500', ''],
      ['41100012', 'Société Ennour', '1 250,250', ''], ['40100007', 'Fournisseurs - retenues de garantie', '', '650,750'], ['101', 'Capital', '', '3 000,000']], 'balance.csv');
    expect(r.motif).toBe('');
    const tiersDe = (c: string) => (r.lignes.find((l) => l.compte === c) as unknown as { tiers?: string } | undefined)?.tiers ?? '';
    expect(tiersDe('41110000')).toBe('');
    expect(tiersDe('40100007')).toBe('');
    expect(tiersDe('41100012')).toBe('Société Ennour');
  });
  it('« Date embauche », « Date d\'embauche », « Embauche » : la date se lit', () => {
    for (const t of ['Date embauche', 'Date d\'embauche', 'Embauche', 'Date  embauche :', 'Date de recrutement']) {
      const r = K.parseSalariesLines(`Nom;Salaire brut;${t}\nAli Ben Salah;1 250,500;01/03/2022`, { annee: 2026 });
      expect([t, r.salaries[0]?.embauche, r.salaries[0]?.embaucheSupposee, r.colonnesIgnorees]).toEqual([t, '2022-03-01', false, []]);
    }
  });

  it('une liste de clients garde Ville, Activité, Forme, Interlocuteur, Régime et TVA', () => {
    const r = K.parseDossierLines('Nom;Ville;Activité;Forme;Interlocuteur;Régime;TVA;Couleur préférée\nAuto-école El Amen;Sousse;auto-école;SUARL;Hédi;Forfaitaire;Non assujetti;bleu', []);
    const d = r.dossiers[0] ?? {};
    expect([d.name, d.ville, d.activite, d.forme, d.contact, d.regime, d.tvaPeriod]).toEqual(['Auto-école El Amen', 'Sousse', 'auto-école', 'SUARL', 'Hédi', 'forfaitaire', 'non-assujetti']);
    expect(r.colonnesIgnorees).toEqual(['Couleur préférée']);
  });
  it('« agios » se propose au 651 (intérêts), plus au 627 (services bancaires)', () => {
    const plan = [{ compte: '627', libelle: 'Services bancaires et assimilés' }, { compte: '651', libelle: 'Charges d\'intérêts' }];
    expect(KC.comptesQuiCorrespondent(plan, 'agios', 5).map((c) => c.compte)[0]).toBe('651');
  });
});
