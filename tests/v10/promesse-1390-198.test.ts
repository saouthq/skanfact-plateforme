// (1.390.198) La promesse de la porte et l'accueil disent la même chose que le parcours (issue 4, ENTREE-8) : « une
// minute » pour plusieurs écrans, « tu le mets plus tard » puis « À faire maintenant : il manque ton matricule », et
// « Commence par l'un de ces chemins » au-dessus d'un panneau « Dans l'ordre où ils servent ».
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
// Le code, sans ses commentaires : le commentaire qui cite la phrase retirée ne doit pas faire tomber le test.
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.198) la porte et l\'accueil tiennent leur promesse', () => {
  it('la porte ne promet ni une minute ni un matricule « pour plus tard » que l\'accueil réclame aussitôt', () => {
    const textes = lire('web/src/textes.ts');
    expect(textes).toContain("'ecran.porte.demarrer_meta': 'quelques questions',");
    expect(textes).toContain("'ecran.porte.demarrer_puce2': 'pas encore de matricule ? Commence sans : tes premiers pas te le redemanderont',");
    expect(textes).not.toContain('Tu le mets plus tard');
  });
  it('l\'accueil désigne le panneau des premiers pas au lieu de parler de chemins', () => {
    const app = sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js'));
    expect(app).not.toContain("Commence par l'un de ces chemins");
    // (1.390.386, S10) … et dit où il mène : une boutique qui a la caisse, à sa première vente.
    expect(app).toContain('est prête. Tes premiers pas, juste en dessous, te mènent à ${premierBut}.`');
    // (Revue du 23/12/2026, UE12) … et les autres à ce que la liste contient : un devis, qui devient la facture.
    expect(app).toContain("premierePasEstUneVente() ? 'ta première vente' : 'ton premier devis, qui devient ta première facture'");
  });
});
