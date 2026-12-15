// (1.390.190) Les gestes « pas encore dans la version en ligne » du pont, qu'aucun écran n'appelait plus (retirer ou
// remettre une entreprise dans la liste, nommer l'appareil, l'achat d'abonnement de l'ancienne application, l'export de
// la base de l'éditeur), sont retirés avec la fonction qui les fabriquait. La lecture des factures d'achat passe toujours
// par le serveur : l'ancien chemin (une clé saisie sur l'ordinateur, la lecture « en pause ») est retiré des écrans.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');

describe('(1.390.190) plus de geste « pas encore en ligne »', () => {
  it('le pont ne porte plus de gestes qui refusent tous', () => {
    const pont = lireEcran('plateforme/pont.js');
    for (const mort of ['pasEncore', 'forgetDossier', 'restoreDossier', 'renameDevice', 'ocrSetKey', 'lectureSurLeServeur', 'achatTarifs',
      'achatVerifier', 'achatCommander', 'achatReprendre', 'achatOublier', 'pontExporterBase', 'updateCanaux']) {
      expect(pont.includes(mort), mort).toBe(false);
    }
  });
  it('la lecture des factures d\'achat n\'a plus que le chemin du serveur', () => {
    const ecrans = ['modules/socle/ecrans/entreprise/app-1.js', 'modules/socle/ecrans/entreprise/app-2.js', 'modules/socle/ecrans/entreprise/reglages.js'].map(lire).join('\n');
    for (const mort of ['OCR_EN_PAUSE', 'lectureSurLeServeur', 'ocrKeyForm', 'ocrSetKey', 'ocr-key', 'ocr-off']) expect(ecrans.includes(mort), mort).toBe(false);
    const guide = lire('modules/socle/aide/guide.js');
    for (const cle of ['ocr.key', 'ocr.model']) expect(guide.includes(`'${cle}'`), cle).toBe(false);
  });
});
