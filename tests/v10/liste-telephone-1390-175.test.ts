// 1.390.175 — La revue indépendante (IFACE-2) : au téléphone, une liste dans une barre de filtres prenait la largeur de sa
// plus longue option, et le Grand livre du Cabinet débordait (443 points pour 390). Le parcours réel est dans
// `tests/web/cabinet-telephone.test.ts` ; ici, la règle.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const tel = fs.readFileSync('web/public/plateforme/telephone.css', 'utf8');

describe('1.390.175 — au téléphone, une liste d\'une barre de filtres rétrécit', () => {
  it('la règle laisse la liste descendre sous la largeur de sa plus longue option', () => {
    expect(tel).toMatch(/\.filters > select \{ min-width: 0; max-width: 100%; \}/);
  });

  it('le parcours au téléphone mesure le Grand livre et le Lettrage', () => {
    const t = fs.readFileSync('tests/web/cabinet-telephone.test.ts', 'utf8');
    expect(t).toContain("{ nom: 'grand-livre', hash: `#/dossier/${ent}/comptabilite/grand-livre/2026`, ordinateur: true }");
    expect(t).toContain("{ nom: 'lettrage', hash: `#/dossier/${ent}/comptabilite/lettrage/2026`, ordinateur: true }");
  });
});
