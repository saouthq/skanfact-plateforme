// (1.390.191) En ligne, le pont porte toujours ses gestes : demander « le pont sait-il émettre, encaisser, demander un
// accord ? » avant de l'appeler laissait derrière chaque test une seconde branche qu'aucun utilisateur ne pouvait plus
// atteindre — le déverrouillage d'une pièce émise, le choix « Mail, l'application d'Apple », un encaissement local, une
// pastille de licence calculée sur l'ordinateur. Ces branches sont retirées ; seuls restent les tests sur ce qui manque
// vraiment en lecture seule (messagerie, support, lecture) ou hors de l'application de caisse.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const FICHIERS = ['modules/socle/ecrans/entreprise/app-1.js', 'modules/socle/ecrans/entreprise/app-2.js', 'modules/socle/ecrans/entreprise/reglages.js', 'modules/personnel/ecrans/entreprise/paie.js'];
// Le code, sans ses commentaires : un commentaire qui cite une règle ne doit pas satisfaire l'assertion.
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const ecrans = FICHIERS.map(lire).map(sansCommentaires).join('\n');

// Les gestes que le pont en ligne porte sans condition (ni lecture seule, ni caisse) : les écrans les appellent.
const TOUJOURS = ['droitsDossier', 'emettre', 'encaisser', 'accords', 'ajouterLien', 'caisse', 'listeZ', 'dessinerMandat',
  'dessinerAbonnement', 'aUneVraieEntreprise', 'pastilleAbonnement', 'ocrStatus'];

describe('(1.390.191) plus de branche pour un pont qui n\'existe plus', () => {
  it('ces gestes sont bien posés sans condition par le pont en ligne', () => {
    const pont = lireEcran('plateforme/pont.js');
    const objet = pont.slice(pont.indexOf('(window).skanfact = {'));
    for (const k of TOUJOURS) {
      expect(new RegExp(`\\n    ${k}(:|,|\\()`).test(objet), k).toBe(true);
      expect(new RegExp(`\\n    ${k}: (LECTURE|SUR_BUREAU|skanfactBureau)`).test(objet), k).toBe(false);
    }
  });
  it('les écrans ne testent plus leur présence', () => {
    for (const k of TOUJOURS) {
      const motif = new RegExp(`(typeof bridge\\.${k}\\b|bridge\\.${k} *(\\?|&&|\\|\\||\\))|!!?bridge\\.${k}\\b(?!\\())`);
      expect(motif.test(ecrans), k).toBe(false);
    }
    expect(ecrans).not.toMatch(/accordsEnLigne/);
    expect(ecrans).not.toMatch(/droitsDossier\(\) \|\| \{\}/);
  });
  it('le déverrouillage et l\'annulation à la main d\'une pièce émise sont partis', () => {
    for (const mort of ['unlockedIds', 'canUnlock', 'lock-unlock', 'lock-uncancel', 'id="unlock"', 'cancel-inv', 'id="uncancel"', 'Plus déverrouillable']) {
      expect(ecrans.includes(mort), mort).toBe(false);
    }
    const visites = lire('modules/socle/visites/visites.js');
    for (const id of ['#unlock', '#lock-unlock', '#cancel-inv', '#uncancel', '#msg-mail', '#msg-autre']) expect(visites.includes(`b('${id}'`), id).toBe(false);
  });
  it('un e-mail s\'ouvre par la messagerie de l\'appareil : plus de choix « Mail d\'Apple » ni de mode', () => {
    for (const mort of ['choisirMessagerie', 'messagerie()', 'modeEnvoi', 'dejaEnvoye', 'mailClient', 'msg-mail', 'docFileName']) {
      expect(ecrans.includes(mort), mort).toBe(false);
    }
  });
  it('la pastille de licence de l\'ordinateur est retirée du moteur, et le pont ne garde que ce qu\'on appelle', () => {
    const coeur = ['modules/socle/moteur/core-1.js', 'modules/socle/moteur/core-2.js'].map(lire).join('\n');
    expect(coeur).not.toMatch(/function pastilleLicence|pastilleLicence,|canalDe, estBeta/);
    expect(lireEcran('plateforme/pont.js')).not.toMatch(/etatsTtn: remplirEtats/);
  });
});
