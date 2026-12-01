// (1.390.201) Les restes des contre-vérifications des issues 10, 13 et 16 : la vue des écarts de la paie qui disait « rien
// ne change » d'un salarié dont le net baissait de 100 (CABPAIE-4), « de octobre » et « RIB à demander » dans la paie de
// l'entreprise (GEST-22), et « Ce qu'il peut faire » dans les rôles d'une personne (COLLAB-29).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.201) les mots de la paie et de l\'équipe', () => {
  it('un salarié dont seul le net change est nommé à part, jamais « rien ne change »', () => {
    const c = sansCommentaires(lire('modules/personnel/ecrans/cabinet/paie.js'));
    expect(c).toContain('const lignes = [], calmes = [], netSeul = [];');
    expect(c).toMatch(/else if \(Math\.abs\(dNet\) >= 0\.0005\) netSeul\.push\(\{ nom: nomDe\(id\), d: dNet \}\);\n\s*else calmes\.push\(nomDe\(id\)\);/);
    expect(c).toContain('même brut, net ${esc(sg(x.d))}');
  });
  it('les mois s\'élident dans la paie et l\'exemple, et le RIB se renseigne', () => {
    const p = sansCommentaires(lire('modules/personnel/ecrans/entreprise/paie.js'));
    expect(p).not.toMatch(/salaires de \$\{(MONTHS_LONG|mo0)/);
    expect(p).toContain("titre: `Ordre de virement · salaires ${deNomP(MONTHS_LONG[m - 1])} ${y}`");
    // Le RIB d'un salarié se renseigne, dans la colonne de l'équipe et sur sa fiche ; le n° CNSS se demande toujours.
    expect(p).toContain(": aRenseigner}</td>");
    const fiche = p.slice(p.indexOf("${dl('RIB', e.iban ?"), p.indexOf("${dl('RIB', e.iban ?") + 300);
    expect(fiche).toContain("manque('à renseigner')");
    const demo = lireEcran('v10/demo.js');
    expect(demo).not.toMatch(/ de \$\{C\.MONTHS_FR\[/);
    const m = demo.match(/const deMoisFr = ([^\n]*);/);
    expect(m).not.toBeNull();
    const deMoisFr = new Function(`return ${m ? m[1] : ''}`)() as (x: string) => string;
    expect(['octobre', 'août', 'avril', 'mars'].map(deMoisFr)).toEqual(['d\'octobre', 'd\'août', 'd\'avril', 'de mars']);
  });
  it('les rôles d\'une personne ne supposent pas un homme', () => {
    const e = sansCommentaires(lireEcran('plateforme/equipe.js'));
    expect(e).not.toContain('Ce qu\\\'il peut faire');
    expect(e).toContain("casesRoles(donnables, m.roles, 'Ce qu\\'elle peut faire')");
    expect(e).toContain('Ce que cette personne voit et fait dans l\'entreprise.');
  });
});
