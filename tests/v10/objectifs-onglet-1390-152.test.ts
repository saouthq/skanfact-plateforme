// 1.390.152 — La revue indépendante (ENTSOCLE-16) : « Objectifs et statistiques » se rangeait parmi les réglages des
// documents, alors qu'il ne s'imprime nulle part. Depuis la maquette des Réglages (14/12/2026), il vit avec la page
// qu'il sert : la fenêtre « Objectifs et statistiques » de la page Statistiques règle l'objectif ET le délai d'un
// client « endormi », et la recherche des Réglages mène à cette page. La règle protégée : rien ne se perd.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.152 — les objectifs vivent avec les Statistiques', () => {
  it('la fenêtre des objectifs règle l\'objectif annuel ET le client endormi', () => {
    const debut = app.indexOf('function askGoal(');
    expect(debut).toBeGreaterThan(-1);
    const fenetre = app.slice(debut, app.indexOf('function ', debut + 20));
    // Les deux CASES (pas seulement leur lecture à l'enregistrement).
    expect(fenetre).toMatch(/<input[^>]*name="target"/);
    expect(fenetre).toMatch(/<input[^>]*name="dormantDays"/);
  });

  it('les Réglages ne posent plus de panneau des objectifs, et leur recherche mène aux Statistiques', () => {
    expect(app).not.toContain("'p-objectifs': {");
    expect(app).toMatch(/\['Objectifs de chiffre d\\'affaires', '#stats'/);
  });
});
