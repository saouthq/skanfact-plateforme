// « À VÉRIFIER » reste dans nos textes ; l'écran de l'entreprise la retire et dit UNE phrase par page (Skander, 23/12/2026).
// La règle pure (core-2.js, `sansMention`), sur les formes que nos écrans emploient, et sur tous leurs textes.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { MENTION_VERIFIER: string; sansMention: (t: string) => { texte: string; suite: string }; apresMention: (t: string, suite: string) => string };
const M = C.MENTION_VERIFIER;
const RACINE = path.join(import.meta.dirname, '../..');
const lu = (t: string) => { const r = C.sansMention(t.replaceAll('@', M)); return [r.texte, r.suite]; };

describe('la mention « À VÉRIFIER » quitte l\'écran de l\'entreprise', () => {
  it('la phrase, la parenthèse ou le membre qui la porte s\'en va, le reste ne bouge pas', () => {
    expect(lu('Le 28 du mois suivant. @ avec ton comptable.')).toEqual(['Le 28 du mois suivant.', '']);
    expect(lu('À laisser à déduire de sa prochaine (@ avec ton comptable).')).toEqual(['À laisser à déduire de sa prochaine.', '']);
    expect(lu('Acquis chaque mois (@ : ta convention) · le droit se règle ici')).toEqual(['Acquis chaque mois · le droit se règle ici', '']);
    expect(lu('Sous le seuil (12,852 DT ; réglées ensemble : @ avec lui). Total 5.')).toEqual(['Sous le seuil (12,852 DT). Total 5.', '']);
    expect(lu('Trois pour cent selon plusieurs guides, @.')).toEqual(['Trois pour cent selon plusieurs guides.', '']);
    expect(lu('La retenue se déclare. Le taux et l\'assiette : @ avec ton comptable.')).toEqual(['La retenue se déclare.', '']);
    expect(lu('Payés dans la grille ; la liste des fériés : @ chaque année')).toEqual(['Payés dans la grille', '']);
    expect(lu('Avant (le motif : @ (art. 53)). Après.')[0]).not.toContain('VÉRIFIER');
    expect(lu('Qui est soumis : @ avec ton comptable (loi 2026, art. 53). La suite.')).toEqual([' La suite.', '']);
  });
  it('seule dans son mot, elle dit ce que devient le texte qui suit', () => {
    expect(lu('@ avec ton comptable :')).toEqual(['', 'majuscule']);
    expect(C.apresMention(' les dates limites dépendent de ton régime.', 'majuscule')).toBe(' Les dates limites dépendent de ton régime.');
    expect(lu('@ avec ton comptable')).toEqual(['', 'phrase']);
    expect(C.apresMention(' : les taux viennent des réglages.', 'phrase')).toBe(' Les taux viennent des réglages.');
    expect(C.apresMention(' pour le choix des comptes. Garde le papier.', 'phrase')).toBe(' Garde le papier.');
  });
  it('la même phrase écrite par une personne n\'est jamais touchée', () => {
    for (const t of ['À VÉRIFIER avec Ahmed avant de payer.', 'Facture 12 : À VÉRIFIER', 'Le loyer (À VÉRIFIER)']) expect(C.sansMention(t)).toEqual({ texte: t, suite: '' });
  });
  it('chaque mention affichée côté entreprise porte sa marque, et la règle la retire de chaque texte', () => {
    const oubliees: string[] = [];
    let vues = 0;
    for (const f of ['modules/socle/ecrans/entreprise/app-1.js', 'modules/socle/ecrans/entreprise/app-2.js', 'modules/socle/ecrans/entreprise/reglages.js', 'modules/socle/ecrans/entreprise/lecture.js',
      'modules/personnel/ecrans/entreprise/paie.js', 'modules/caisse/ecrans/entreprise/caisse.js', 'modules/tresorerie/ecrans/entreprise/remise.js', 'modules/tresorerie/ecrans/entreprise/virement.js', 'modules/socle/aide/guide.js', 'modules/socle/visites/visites.js', 'plateforme/pont.js', 'web/public/plateforme/assistant.js', 'web/public/v10/teif.js']) {
      (f.startsWith('plateforme/') ? lireEcran(f) : fs.readFileSync(path.join(RACINE, f), 'utf8')).split('\n').forEach((l, n) => {
        // Un commentaire, une page qu'on imprime (le détail de la retenue, remis au fournisseur) : la mention y reste.
        if (/^\s*(\/\/|\*|\/\*)/.test(l) || l.includes('</html>')) return;
        const code = l.replace(/\/\*.*?\*\//g, '').replace(/ \/\/ .*$/, '');
        vues += code.split('À VÉRIFIER').length - 1;
        if (/À(?: |\u00a0|\\u00a0|&nbsp;)VÉRIFIER(?!\\u2060| avec la TTN)/.test(code)) oubliees.push(`${f}:${n + 1}`);
        const reste = C.sansMention(code.replaceAll('\\u2060', '\u2060')).texte;
        if (reste.includes(M)) oubliees.push(`${f}:${n + 1} (reste)`);
      });
    }
    expect(vues).toBeGreaterThan(300);
    expect(oubliees, 'Une mention affichée côté entreprise s\'écrit « À VÉRIFIER\\u2060 » : l\'écran la retire et dit sa phrase au bas de la page (montrer-comptable.js).').toEqual([]);
  });
  // (1.390.481, constat 135) Le comptable lisait « À VÉRIFIER » en capitales à chaque page de son Cabinet. La mention y reste, elle est pour
  // lui : son écran l'écrit « à vérifier » (ecrans/cabinet/app-1.js, `direLesMentions`), à condition qu'elle porte la même marque.
  it('chaque mention des écrans, de l\'aide et du moteur du Cabinet porte la marque que son écran attend', () => {
    const oubliees: string[] = [];
    let vues = 0;
    for (const f of ['modules/socle/ecrans/cabinet/app-1.js', 'modules/socle/ecrans/cabinet/app-2.js', 'modules/socle/ecrans/cabinet/lecture.js', 'modules/socle/ecrans/cabinet/demande-mois.js', 'modules/personnel/ecrans/cabinet/paie.js',
      'modules/socle/aide/cabguide.js', 'modules/socle/visites/cabvisites.js', 'modules/socle/moteur/compta-1.js', 'modules/socle/moteur/compta-2.js', 'modules/personnel/moteur/compta-paie.js', 'web/public/v10/cabinet/cabcore.js']) {
      fs.readFileSync(path.join(RACINE, f), 'utf8').split('\n').forEach((l, n) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
        const code = l.replace(/\/\*.*?\*\//g, '').replace(/ \/\/ .*$/, '');
        vues += code.split('À VÉRIFIER').length - 1;
        if (/À(?: |\u00a0|\\u00a0|&nbsp;)VÉRIFIER(?!\\u2060)/.test(code)) oubliees.push(`${f}:${n + 1}`);
      });
    }
    expect(vues).toBeGreaterThan(100);
    expect(oubliees, 'Une mention du Cabinet s\'écrit « À VÉRIFIER\\u2060 » : son écran l\'écrit alors « à vérifier ».').toEqual([]);
  });
});
