// 1.390.119 — La revue indépendante du 30/11/2026 (PONT-9, PONT-10) : l'arrêt du mandat dit ce qui s'arrête, et prévient
// le cabinet par la conversation avant qu'elle ne se ferme pour lui.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pont = readFileSync(new URL('../../web/public/plateforme/pont.js', import.meta.url), 'utf8');

describe('1.390.119 — arrêter son cabinet', () => {
  it('la fenêtre d\'arrêt dit ce qui était confié et ce qui attendait (PONT-10)', () => {
    expect(pont).toMatch(/const confie = PERIMETRES\.filter\(\(\[k\]\) => \(m\.perimetre \|\| \[\]\)\.includes\(k\)\)/);
    expect(pont).toMatch(/Les pièces que tu lui as envoyées et qu'il n'a pas encore classées, il ne les verra plus/);
  });
  it('le cabinet reçoit un message AVANT l\'arrêt (PONT-9)', () => {
    const i = pont.indexOf("J\\'arrête de te confier mon dossier");
    expect(i).toBeGreaterThan(0);
    expect(pont.indexOf("await appel('DELETE', '/mandat')", i)).toBeGreaterThan(i);
  });
});
