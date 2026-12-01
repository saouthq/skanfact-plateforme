// 1.390.163 — La revue indépendante (CONS2-3) : un abonnement résilié n'a plus de prochaine période. L'onglet
// « Abonnement » ne parle plus d'une remise sur sa prochaine facture, et la fenêtre « Résilier… » dit, avant le geste,
// qu'un changement d'offre prévu à l'échéance n'aura pas lieu.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const fiche = readFileSync('web/console/src/ecrans/Fiche.tsx', 'utf8');
const textes = readFileSync('web/console/src/textes.ts', 'utf8');

describe('1.390.163 — un abonnement résilié', () => {
  it('la carte du groupe et de la remise ne promet pas de prochaine facture à un résilié', () => {
    expect(fiche).toMatch(/const resilie = f\.ligne\?\.resilie_le \?\? null;/);
    expect(fiche).toMatch(/resilie \? phrase\('console\.ecran\.fiche\.gr\.sous_resilie'\)/);
    expect(fiche).toMatch(/resilie \? titre\('console\.ecran\.fiche\.gr\.resilie'\)/);
    expect(fiche).toMatch(/r\?\.aussi && !resilie/);
    expect(textes).toMatch(/'console\.ecran\.fiche\.gr\.resilie_pourquoi': 'résilié le \{jour\}/);
  });

  it('la fenêtre « Résilier » dit que le changement d\'offre prévu tombe', () => {
    expect(fiche).toMatch(/geste === 'resilier' && fiche\.offreSuivante \? <span className="c-apercu-details">\{phrase\('console\.ecran\.geste\.resilier_offre_tombe'/);
    expect(fiche).toMatch(/offre: offreEtPeriode\(fiche\.offreSuivante\.offre, fiche\.offreSuivante\.periodicite\), le: jourCourt\(fiche\.offreSuivante\.aPartirDu\)/);
    expect(textes).toMatch(/'console\.ecran\.geste\.resilier_offre_tombe': 'le passage à \{offre\} prévu le \{le\} n\\'aura pas lieu/);
  });
});
