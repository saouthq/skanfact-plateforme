// 1.390.142 — La revue indépendante du 30/11/2026 (CP-30) : « Tous les dossiers » — le filtre « Suivi par » sans
// « personne », les pastilles qui montaient de 138 px sur « Archivés », et l'export qui partait sans dire où.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const debut = cab.indexOf('const VUES = [[\'tous\', \'Tous\']');
const page = cab.slice(debut, cab.indexOf('function ', debut + 100));

describe('1.390.142 — Tous les dossiers', () => {
  // (revue du 23/12, UC23) « Suivi par personne » se lisait « confié à quelqu'un du nom de personne », et la liste vide ne disait rien.
  it('« Pas encore confiés » garde les dossiers que personne ne suit ; vide, la liste dit qu\'ils sont tous confiés', () => {
    expect(page).toMatch(/<option value="-"\$\{st\.suivi === '-' \? ' selected' : ''\}>Pas encore confiés<\/option>/);
    expect(cab).not.toContain('Suivi par personne');
    expect(cab).toContain('st.vue === \'tous\' && st.suivi === \'-\' ? \'Tous tes dossiers sont confiés\'');
    expect(page).toMatch(/\.filter\(x => !st\.suivi \|\| \(st\.suivi === '-' \? !\(x\.eq && x\.eq\.suit\) : !!\(x\.d\.droits && x\.d\.droits\[st\.suivi\]\)\)\)/);
  });

  it('les tuiles ne dépendent ni de la vue ni de la recherche : rien ne monte sous le curseur', () => {
    expect(page).toMatch(/let tuiles = '';\s*\/\/[^\n]*\n[^\n]*\n\s*if \(dir && !tel\) \{/);
    expect(page).not.toMatch(/if \(dir && !tel && !q/);
  });

  it('l\'export dit où est le fichier, et son entrée de menu n\'annonce pas de fenêtre', () => {
    expect(cab).toMatch(/const TABLEAU_PARTI = 'Tableau enregistré dans tes téléchargements/);
    expect(cab).not.toMatch(/toast\('Tableau enregistré\.'\)/);
    expect((cab.match(/if \(r\) toast\(TABLEAU_PARTI\)/g) || []).length).toBe(2);
    expect(cab).toMatch(/<span class="rm-l">Exporter en tableur<\/span>/);
  });
});
