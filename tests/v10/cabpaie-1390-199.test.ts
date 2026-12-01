// (1.390.199) Les restes de la paie et des biens au Cabinet (issue 10) : la fenêtre d'un bien dégressif qui disait deux fois
// « À VÉRIFIER » dans le même paragraphe, et la subvention qui le disait dans son libellé ET dans sa note (CABPAIE-24) ; le
// refus « Le bien n'a pas de libellé » sous une case nommée « Désignation », « Coût du salarié » d'un côté et « Coût
// employeur » de l'autre, « CNSS part salarié » contre « CNSS, part du salarié », « + Un salarié… » qui ouvre « Déclarer un
// salarié », et « Régler les heures supplémentaires… » qui ouvre « Taux de la paie » (CABPAIE-27).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const m = { exports: {} as unknown };
vm.runInNewContext(lireEcran('v10/compta.js'), { module: m, exports: m.exports, require: () => { throw new Error('rien'); }, console });
const KC = m.exports as { IMMO_A_VERIFIER: Record<string, string>; immoValide: (f: unknown) => { motifs: string[] } };
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.199) les mots de la paie et des biens au Cabinet', () => {
  it('la fenêtre d\'un bien dit « À VÉRIFIER » une fois par sujet', () => {
    const v = KC.IMMO_A_VERIFIER;
    // Le taux et la bascule vivent dans le même paragraphe : une seule mention pour les deux.
    expect(`${v.tauxDegressif} ${v.bascule}`.match(/À VÉRIFIER/g)?.length).toBe(1);
    const app = sansCommentaires(lire('modules/socle/ecrans/cabinet/app-1.js'));
    expect(app).toContain('id="im-degr-n">${esc(KC.IMMO_A_VERIFIER.tauxDegressif)} ${esc(KC.IMMO_A_VERIFIER.bascule)}</p>');
    // La subvention : la note le dit, le libellé non.
    expect(app).toContain("${lbl('Subvention reçue (DT)', 'im.subvention')}");
    expect(String(v.subvention).match(/À VÉRIFIER/g)?.length).toBe(1);
  });
  it('le refus nomme la case « Désignation »', () => {
    const r = KC.immoValide({ libelle: '  ', valeur: 1000, duree: 5, methode: 'lineaire', dateMiseEnService: '2026-01-01', dateAcquisition: '2026-01-01' });
    expect(r.motifs.join(' ')).toContain('La désignation du bien manque');
    expect(r.motifs.join(' ')).not.toContain('libellé');
    // Le serveur le dit de même : la base refuse, sa phrase française est traduite ici.
    expect(lire('textes/base.ts')).toContain("cle: 'base.compta.immo_libelle', fr: 'la désignation du bien manque : une ligne sans nom ne se retrouve jamais' }");
  });
  it('la paie parle d\'une seule voix : coût employeur, CNSS part du salarié, déclarer un salarié, taux de la paie', () => {
    const c = sansCommentaires(lire('modules/personnel/ecrans/cabinet/paie.js'));
    expect(c).not.toContain('Coût du salarié');
    expect(c).toContain("ligne('Coût employeur', '', money(c.employerCost), 'dc-total')");
    expect(c).not.toMatch(/'CNSS part (salarié|employeur)'/);
    expect(c).toContain("${ligne('CNSS, part du salarié', -c.cnssEmployee,");
    expect(c).toContain("${ligne('CNSS, part de l\\'employeur', c.cnssEmployer,");
    expect(c).toContain('id="pa-salarie">+ Déclarer un salarié…</button>');
    expect(c).not.toContain('+ Un salarié…');
    expect(c).toContain('id="pt-taux">Ouvrir les taux de la paie…</button>');
  });
});
