// 1.390.151 — La revue indépendante (ENTSOCLE, défaut neuf de la v2) : « Écrire au support », ouvert depuis Paramètres ›
// Données et sécurité, joignait la page vue AVANT (« Catalogue »). Les Paramètres se nomment eux-mêmes ; depuis l'Aide,
// la page d'avant se dit pour ce qu'elle est : « la page d'où tu viens ».
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.151 — la page jointe à une demande au support', () => {
  it('les Paramètres ne sont pas une page qu\'on saute', () => {
    const m = /const PAGES_DU_SUPPORT = \[([^\]]*)\];/.exec(app);
    expect(m).not.toBeNull();
    const pages = String((m as RegExpExecArray)[1]).split(',').map((x) => x.trim().replace(/'/g, ''));
    expect(pages).toEqual(['aide', 'support', 'guide']);
    expect(pages).not.toContain('parametres');
  });

  it('la phrase dit si c\'est la page où l\'on est ou celle d\'où l\'on vient', () => {
    expect(app).toMatch(/const dAvant = page !== routeOf\(location\.hash\);/);
    expect(app).toMatch(/\$\{dAvant \? 'la page d\\'où tu viens' : 'la page où tu es'\} \(\$\{h\(nomPage\)\}\)/);
    expect(app).not.toMatch(/la page où tu étais \(/);
  });
});
