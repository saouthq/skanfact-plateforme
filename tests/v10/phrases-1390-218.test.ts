// (1.390.218) Ce que l'écran dit encore de l'ancienne application : le « paquet du mois » (en ligne, le comptable lit les
// livres de son client au fil des pièces, sans rien recevoir), des boutons qui n'existent plus (« montrer le fichier dans
// son dossier »), une note « qui ne quitte jamais ton ordinateur », un relevé de banque « qui reste sur ton ordinateur ».
// Une phrase que rien ne tient est un défaut : elles disent maintenant ce que fait l'application en ligne.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const code = (f: string) => sansCommentaires(lire(f));

describe('(1.390.218) les phrases de l\'ancienne application', () => {
  it('l\'entreprise ne parle plus du paquet du mois', () => {
    for (const f of ['modules/socle/visites/visites.js', 'modules/socle/ecrans/entreprise/app-2.js']) {
      expect(code(f)).not.toMatch(/paquet du mois|paquet que tu envoies|écritures du paquet|paquetsAvant/);
    }
  });
  it('les visites n\'éclairent plus un bouton qui n\'existe plus, ni le programme de l\'ordinateur', () => {
    const v = code('modules/socle/visites/visites.js');
    expect(v).not.toMatch(/\[data-reveal\]|programme de ton ordinateur|dans son dossier sur ton ordinateur/);
  });
  it('le Cabinet ne promet plus une note ni un relevé qui restent sur l\'ordinateur', () => {
    expect(code('modules/socle/aide/cabguide.js')).not.toMatch(/ne quitte jamais ton ordinateur/);
    expect(code('modules/socle/visites/cabvisites.js')).not.toMatch(/Il reste sur ton ordinateur/);
  });
  it('le Cabinet ne lit plus de paquets, n\'en range plus, n\'en importe plus', () => {
    const e = code('modules/socle/ecrans/cabinet/app-1.js') + code('modules/socle/ecrans/cabinet/app-2.js');
    expect(e).not.toMatch(/Lecture des paquets|à partir des paquets reçus|r\.moved/);
    const k = code('web/public/v10/cabinet/cabcore.js');
    expect(k).not.toMatch(/ETAPES_PRODUCTION|importer un paquet|packCount|Le paquet du mois|opts\.licence\.locked/);
    expect(sansCommentaires(lireEcran('plateforme/pont-cabinet.js'))).not.toMatch(/moved: 0|etapes: K\./);
  });
});
