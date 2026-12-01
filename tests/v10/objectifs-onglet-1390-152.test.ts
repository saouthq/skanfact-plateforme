// 1.390.152 — La revue indépendante (ENTSOCLE-16) : « Objectifs et statistiques » se rangeait parmi les réglages des
// documents, alors qu'il ne s'imprime nulle part. Il vit dans « Mon entreprise », et la table des panneaux le dit.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.152 — les objectifs vivent avec l\'entreprise', () => {
  it('la table des panneaux range « Objectifs et statistiques » sous « Mon entreprise »', () => {
    expect(app).toMatch(/'p-objectifs': \{ onglet: 'societe', titre: 'Objectifs et statistiques'/);
  });

  it('le panneau est posé dans la section de « Mon entreprise », pas dans celle des documents', () => {
    const societe = app.indexOf('<section data-pane="societe">');
    const documents = app.indexOf('<section data-pane="documents" hidden>', societe);
    const ici = app.indexOf("${panneau('p-objectifs')}");
    expect(societe).toBeGreaterThan(-1);
    expect(ici).toBeGreaterThan(societe);
    expect(ici).toBeLessThan(documents);
    expect(app.indexOf("${panneau('p-objectifs')}", ici + 1)).toBe(-1);
  });
});
