// (1.390.56, issue 16, GEST-22) Les mots de la paie : « le bulletin de Ahmed », « si il n'en a pas », « RIB à demander »
// sur une page et « RIB à renseigner » sur l'autre, « l'onglet Barèmes » (l'onglet s'appelle « Réglages de la paie »),
// « Net à verser » ici et « Net à payer » sur le bulletin, et un mouvement de trésorerie nommé « la déclaration CNSS… ».
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ecranDeLaPlateforme } from './v10.ts';

type Mouvement = { id: string; label: string; source: string };
const core = ecranDeLaPlateforme('core.js') as { cashMovements: (d: unknown, c: unknown, p: object, a: string | null) => Mouvement[] };
const lire = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '../..', f), 'utf8');
const sansCommentaires = (s: string) => s.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
const PAIE = lire('modules/personnel/ecrans/entreprise/paie.js');

describe('les mots de la paie (1.390.56)', () => {
  it('un prénom qui commence par une voyelle s’élide', () => {
    const ligne = PAIE.split('\n').find(l => l.startsWith('  const deNomP = '));
    expect(ligne).toBeTruthy();
    const deNomP = vm.runInNewContext(String(ligne).replace('  const deNomP = ', '(').replace(/;\s*$/, '') + ')') as (n: string) => string;
    expect(['Ahmed', 'Emna', 'Imed', 'Ons', 'Youssef', 'Karim', 'Hichem'].map(deNomP)).toEqual(["d'Ahmed", "d'Emna", "d'Imed", "d'Ons", "d'Youssef", 'de Karim', 'de Hichem']);
    // Plus aucun « de ${nom} » qui ne passe pas par l'élision.
    expect(sansCommentaires(PAIE)).not.toMatch(/ de \$\{(h\()?[\w.]*(name|nom)\b/);
  });
  it('« s’il », un seul libellé pour le RIB, l’onglet par son nom, « Net à payer »', () => {
    const textes = sansCommentaires(PAIE + lire('modules/personnel/moteur/core-paie.js') + lire('modules/socle/aide/guide.js'));
    expect(textes).not.toMatch(/si il n/);
    expect(textes).not.toMatch(/RIB à demander/);
    expect(textes).not.toMatch(/onglet Barèmes|\(Barèmes\)|Barèmes →/);
    expect(sansCommentaires(PAIE)).not.toMatch(/Net à verser/);
  });
  it('le mouvement de la CNSS payée s’écrit sans article, avec sa majuscule', () => {
    const d = { accounts: [{ id: 'bq', kind: 'banque', isDefault: true, opening: 0, name: 'Compte courant' }], documents: [], purchases: [], movements: [], employees: [],
      socialFilings: [{ id: 'cnss-2026-T3', label: 'la déclaration CNSS T3 2026', paidDate: '2026-10-15', amount: 412.5, accountId: 'bq', method: 'virement' },
        { id: 'dm-2026-10', label: "l'impôt du mois", paidDate: '2026-11-15', amount: 80, accountId: 'bq', method: 'virement' },
        { id: 'x-1', paidDate: '2026-11-20', amount: 10, accountId: 'bq', method: 'virement' }] };
    const m = core.cashMovements(d, { currency: 'TND' }, { from: '2026-01-01', to: '2026-12-31' }, null).filter(x => x.source === 'social');
    expect(m.map(x => x.label)).toEqual(['Déclaration CNSS T3 2026', 'Impôt du mois', 'Déclaration sociale']);
  });
});
