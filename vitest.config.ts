import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'moteur/**/*.test.ts'],
    // Les tests partagent UNE base : ils passent l'un après l'autre.
    fileParallelism: false,
    globalSetup: ['tests/preparer-base.ts'],
    testTimeout: 20_000,
    // Les tests jouent tout, la caisse et la facture électronique comprises (serveur/a-venir.ts).
    env: { SKANFACT_A_VENIR: '', SKANFACT_BETA: '' },
    // Une demande qui tient deux connexions à la base à la fois fait tomber son essai (docs/mise-en-ligne.md B13).
    setupFiles: ['tests/une-connexion.ts'],
    // Une attente à l'écran (expect.poll) couvre un aller-retour au serveur : une seconde (le défaut) ne le tient pas
    // sur une machine de GitHub chargée (1.110.1 : « retiré du cabinet » arrivé après la seconde, le test rouge).
    expect: { poll: { timeout: 10_000 } },
  },
});
