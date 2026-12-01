// 1.390.173 — La revue indépendante (ENT2-3) : une invitation ouverte par quelqu'un déjà connecté, qui a son entreprise ou
// son cabinet, se perdait sans un mot. L'effet qui accepte l'invitation l'efface ; l'effet qui ouvre la dernière
// entreprise passait juste après, dans le même rendu, et ne la voyait plus : la personne partait chez elle avant la
// réponse. Un drapeau tient l'ouverture le temps d'un rendu. Le parcours réel est dans `tests/web/equipe-entreprise.test.ts`.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = fs.readFileSync('web/src/App.tsx', 'utf8');

describe('1.390.173 — un lien ouvert par quelqu\'un déjà connecté ne se perd plus', () => {
  it('les trois effets de lien posent le drapeau avant d\'effacer le lien', () => {
    for (const lien of ['invitation', 'comptable', 'dossierTenu']) {
      expect(app).toContain(`    lienEnCours.current = true;\n    ${lien}.oublier();\n    setRefusInvitation('');`);
    }
  });

  it('l\'ouverture de la dernière entreprise attend un rendu quand un lien vient d\'être lu', () => {
    const i = app.indexOf('// Une entreprise ou un cabinet existe et le code est en place');
    expect(i).toBeGreaterThan(-1);
    const t = app.slice(i, i + 900);
    expect(t).toContain('if (lienEnCours.current) { lienEnCours.current = false; return; }');
    expect(t.indexOf('lienEnCours.current')).toBeLessThan(t.indexOf('location.assign'));
  });
});
