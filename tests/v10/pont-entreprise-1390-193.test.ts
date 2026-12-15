// (1.390.193) Le pont est toujours là quand l'écran de l'entreprise démarre : l'ancien repli de l'application de bureau
// (les données dans le stockage du navigateur, « Licence non requise », une impression par fenêtre ouverte à la main) ne
// servait plus qu'à l'instant où la page part vers la connexion. Il est retiré ; seul le ticket de caisse garde son
// repli d'impression hors de l'application de caisse. Trois gestes que le pont porte toujours ne se testent plus.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const app1 = sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js'));
const ecrans = ['modules/socle/ecrans/entreprise/app-1.js', 'modules/socle/ecrans/entreprise/app-2.js', 'modules/socle/ecrans/entreprise/reglages.js', 'modules/personnel/ecrans/entreprise/paie.js']
  .map(lire).map(sansCommentaires).join('\n');

describe('(1.390.193) plus de repli de bureau sous le pont de l\'entreprise', () => {
  it('sans pont, l\'écran ne démarre pas ; avec lui, seul le ticket garde un repli', () => {
    const debut = app1.indexOf('if (!window.skanfact) return;');
    expect(debut).toBeGreaterThan(0);
    const repli = app1.slice(app1.indexOf('const bridge = Object.assign({'), app1.indexOf('}, window.skanfact);'));
    expect(repli.length).toBeGreaterThan(0);
    expect(app1.indexOf('const bridge = Object.assign({')).toBeGreaterThan(debut);
    expect(repli).toMatch(/imprimerTicket:/);
    for (const mort of ['loadData', 'saveData', 'localStorage', 'licenceStatus', 'updateVersion', 'exportPdf', 'composeMail', 'onMenuAction']) {
      expect(repli.includes(mort), mort).toBe(false);
    }
    expect(app1).not.toMatch(/window\.skanfact \|\| \{\}/);
    expect(app1).not.toMatch(/Licence non requise/);
  });
  it('le pont pose ces gestes sans condition, et les écrans ne les testent plus', () => {
    const pont = lireEcran('plateforme/pont.js');
    const objet = pont.slice(pont.indexOf('(window).skanfact = {'));
    for (const k of ['bandeauAbonnement', 'saisiPar', 'dessinerVolontaire']) {
      expect(new RegExp(`[\\n ,]${k}(:|,|\\()`).test(objet), k).toBe(true);
      expect(new RegExp(`(typeof bridge\\.${k}\\b|bridge\\.${k} *(\\?|&&|\\|\\|)|!!?bridge\\.${k}\\b(?!\\())`).test(ecrans), k).toBe(false);
    }
  });
  it('ni l\'éditeur de licences ni le paquet de bureau ne laissent de trace', () => {
    expect(ecrans).not.toMatch(/editeur: false|skanpack/);
    // Ouvrir un justificatif ouvre toujours un onglet : « aucun programme de cet ordinateur ne l'ouvre, montré dans le
    // Finder » ne peut plus arriver.
    expect(ecrans).not.toMatch(/ditOuverture|sansProgramme|EXPLORATEUR/);
  });
});
