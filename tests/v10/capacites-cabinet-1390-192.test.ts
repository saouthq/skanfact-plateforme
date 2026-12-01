// (1.390.192) Le pont du Cabinet porte toujours ses gestes : un geste qu'il n'a pas, son Proxy le rend quand même, et il
// refuse à l'appel. Les écrans demandaient pourtant « le pont sait-il ouvrir la messagerie, le classeur, les pièces ? » et
// gardaient derrière chaque question une seconde branche que personne ne pouvait atteindre : la fenêtre d'impression de la
// paie ouverte à la main, « la messagerie se tient en ligne, au serveur », un menu sans modèles. Elles sont retirées, avec
// cinq gestes du pont qu'aucun écran n'appelait plus. Seul le support garde son test : il n'est posé qu'en ligne.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const ecrans = ['modules/socle/ecrans/cabinet/app-1.js', 'modules/socle/ecrans/cabinet/app-2.js', 'modules/personnel/ecrans/cabinet/paie.js']
  .map(lire).map(sansCommentaires).join('\n');

const TOUJOURS = ['brouillonEcriture', 'ceMois', 'classeur', 'codeCabinet', 'creationDossier', 'dessinerRejoindre', 'ecrituresEnAttente', 'entrees',
  'exportPdf', 'horsLigne', 'imputerQuestion', 'justificatifsEcriture', 'lireJustificatif', 'livre', 'matriculeLisible', 'messagerie', 'modeles',
  'ouvertureAbonnement', 'paieDuDossierV10', 'paieRefusee', 'pieces', 'presence', 'question', 'questionsEnAttente', 'revue', 'state'];

describe('(1.390.192) le Cabinet ne demande plus au pont ce qu\'il porte toujours', () => {
  it('ces gestes sont posés par le pont du Cabinet', () => {
    const pont = lireEcran('plateforme/pont-cabinet.js');
    const objet = pont.slice(pont.indexOf('const pont = {'), pont.indexOf('window).cabinet = new Proxy'));
    for (const k of TOUJOURS) expect(new RegExp(`[\\n ,{]${k}(: |,|\\()`).test(objet), k).toBe(true);
  });
  it('les écrans du Cabinet ne testent plus leur présence', () => {
    for (const k of TOUJOURS) {
      const motif = new RegExp(`(typeof api\\.${k}\\b|api\\.${k}(\\.(deposerPdf|lire|meRappeler))? *(\\?|&&|\\|\\||\\))|!!?\\(?api\\.${k}\\b(?![.(]))`);
      expect(motif.test(ecrans), k).toBe(false);
    }
    expect(ecrans).not.toMatch(/La messagerie avec les clients se tient en ligne/);
    // La paie s'imprime par le pont ; une fenêtre ouverte à la main pour y écrire le document ne sert plus (les liens
    // WhatsApp, eux, s'ouvrent toujours dans un onglet).
    expect(ecrans).not.toMatch(/window\.open\(''|\.document\.write\(/);
  });
  it('le support garde son test : il n\'est posé qu\'en ligne', () => {
    expect(ecrans).toMatch(/typeof api\.supportEnLigne === 'object'/);
  });
  it('les gestes que plus rien n\'appelle quittent le pont et le moteur', () => {
    const pont = lireEcran('plateforme/pont-cabinet.js');
    for (const mort of ['    paie: async', '    cnss: async', 'retirerSalarie', 'sansCleDeSecours', '    status: async']) expect(pont.includes(mort), mort).toBe(false);
    expect(lire('modules/personnel/moteur/compta-paie.js')).not.toMatch(/function retirerSalarie/);
    expect(lire('modules/socle/moteur/compta-2.js')).not.toMatch(/retirerSalarie/);
  });
});
