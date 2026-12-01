// 1.390.123 — La revue indépendante du 30/11/2026 (PONT-4) : un cabinet qui refuse un dossier le confirme, avec un mot
// facultatif, et le client le lit dans « Mon comptable » au lieu d'une page redevenue vierge.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const cab = readFileSync('web/public/plateforme/pont-cabinet.js', 'utf8');
const cl = readFileSync('web/public/plateforme/pont.js', 'utf8');

describe('1.390.123 — le refus d\'un dossier se dit', () => {
  it('« Refuser » ouvre une confirmation avec un mot facultatif ; seul « Refuser le dossier » arrête la proposition', () => {
    const i = cab.indexOf("if (b.hasAttribute('data-mandat-refuser')) {");
    expect(i).toBeGreaterThan(-1);
    const bloc = cab.slice(i, cab.indexOf('\n    }\n', i));
    expect(bloc).toMatch(/data-refus-motif/);
    expect(bloc).toMatch(/data-mandat-refus-ok=/);
    expect(bloc).toMatch(/return;$/m);
    // Le geste qui part au serveur vient du bouton de confirmation, avec le mot s'il y en a un.
    expect(cab).toMatch(/const mandat = accepter \|\| b\.getAttribute\('data-mandat-refus-ok'\);/);
    expect(cab).toMatch(/accepter \? undefined : \(motif \? \{ motif \} : \{\}\)\);/);
  });

  it('« Mon comptable » dit le refus, son mot et la date, au-dessus de l\'invitation', () => {
    expect(cl).toMatch(/m = lu\.mandat; refusCab = lu\.refus \|\| null;/);
    expect(cl).toMatch(/n'a pas accepté ton dossier, le \$\{esc\(jourATunis\(refusCab\.le\)\)\}/);
    expect(cl).toMatch(/\$\{heroComptable\(\)\}\$\{refusTxt\}/);
  });
});
