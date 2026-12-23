// (1.390.207) À la fin des contre-vérifications des issues 3 à 16, ce qui attend une décision de Skander tient dans un
// seul document : chaque point y est, une fois, avec ce qu'il faut choisir. Les points de sécurité n'y sont pas — le dépôt
// est public.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const doc = fs.readFileSync(path.join(RACINE, 'docs/a-decider.md'), 'utf8');

const POINTS = ['ENTREE-14', 'ENTREE-16', 'ENTREE-25', 'DIR-8', 'CP-33', 'CABPAIE-10', 'CABPAIE-31', 'ENTACHATS-20', 'ENTACHATS-23',
  'ENTREE-20', 'CAB-24', 'CABSAISIE-25', 'CABSAISIE-29', 'ENTACHATS-24', 'CABPAIE-3', 'CABPAIE-30', 'Y22', 'Y26', 'Y2', 'Y10', 'Y1'];

describe('(1.390.207) ce qui attend une décision', () => {
  it('chaque point à décider a sa ligne, une seule, avec le choix à faire', () => {
    for (const p of POINTS) {
      const lignes = doc.split('\n').filter((l) => l.startsWith(`| ${p} |`));
      expect(lignes.length, p).toBe(1);
      expect(String(lignes[0]).split('|').filter((c) => c.trim()).length, p).toBe(3);
    }
  });
  it('les points de sécurité n\'y sont pas nommés', () => {
    expect(doc).not.toMatch(/ROLE-S\d|ENT2-C\d|CHIFFRE-C\d/);
  });
});
