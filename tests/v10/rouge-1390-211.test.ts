// (1.390.211) Le rouge de la vérification du 01/12/2026 : la fiche d'un contrat retirait la date au lieu du type (les
// colonnes se retirent par leur clé, jamais par leur rang), et le classeur ouvert sur « Ce qui manque » passe aux pièces à
// traiter arrivées dans le même mois.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');

describe('(1.390.211) le rouge du 01/12', () => {
  it('la fiche d\'un contrat retire l\'objet et le type par leur clé', () => {
    const c = lire('modules/socle/ecrans/entreprise/app-1.js');
    const f = c.slice(c.indexOf('function docColumns('), c.indexOf('function docColumns(') + 6000);
    expect(f).toContain("cols.splice(cols.findIndex(c => c.key === 'subject'), 1, { key: 'periode', label: 'Période'");
    expect(f).toContain("cols.splice(cols.findIndex(c => c.key === 'type'), 1);");
    expect(f).not.toContain('cols.splice(1, 2,');
  });
  it('le classeur rechoisit une rubrique posée par la page quand des pièces à traiter arrivent ailleurs dans son mois', () => {
    const c = lire('modules/socle/ecrans/cabinet/app-1.js');
    expect(c).toContain("const aTraiter = r => pm.lp.some(x => x.rub === r && x.etat[2] === 'traiter');");
    expect(c).toContain('|| (clState.rubAuto && !aTraiter(clState.rub) && rubsPleines.some(([r]) => aTraiter(r)))) {');
    // (1.390.212) Et une rubrique VIDE posée par la page passe à une rubrique pleine même quand rien n'y est à traiter
    // (des pièces déjà rangées) : la règle à côté ne le couvre pas, et le parcours n'arrive plus que par elle.
    expect(c).toContain('|| (clState.rubAuto && nb(clState.rub) === 0 && rubsPleines.length)');
  });
});
