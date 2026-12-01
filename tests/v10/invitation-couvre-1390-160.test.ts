// 1.390.160 — La revue indépendante (C5) : au téléphone, l'invitation « Première fois sur cet écran ? », posée dans le coin
// bas, couvrait un geste de la page (« Voir mes dossiers » du Tableau de bord du Cabinet). Elle ne couvre plus jamais un
// geste : elle ne s'ouvre pas, « Guide-moi » s'allume, et la vue ne compte pas.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const i = cab.indexOf('el._fermer = fermer;');
const suite = cab.slice(i, cab.indexOf("$('#ga-go', el).onclick", i));

describe('1.390.160 — l\'invitation ne couvre pas un geste', () => {
  it('au téléphone, une invitation qui couvrirait un bouton de la page ne s\'ouvre pas, et « Guide-moi » s\'allume', () => {
    expect(i).toBeGreaterThan(-1);
    expect(suite).toMatch(/const couvre = window\.innerWidth <= 760 && \$\$\('#view button, #view a\[href\], #view input, #view select'\)\.some\(/);
    expect(suite).toMatch(/if \(couvre\) \{ fermer\(\); bouton\.classList\.add\('guide-moi-signale'\); visiteProposeeIci = false; return; \}/);
  });

  it('la vue ne se compte qu\'une fois l\'invitation vraiment posée', () => {
    expect(suite.indexOf('if (couvre)')).toBeLessThan(suite.indexOf('e.vues[cle] = (e.vues[cle] || 0) + 1'));
    const avant = cab.slice(cab.lastIndexOf('fermerAppelGuide();', i), i);
    expect(avant).not.toMatch(/e\.vues\[cle\] = \(e\.vues\[cle\] \|\| 0\) \+ 1/);
  });
});
