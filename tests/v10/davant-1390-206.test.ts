// (1.390.206) CABPAIE-34 : une surjeteuse de 2019, ajoutée à un dossier dont le premier livre s'ouvre au 01/04/2026, portait
// « repris de 2025 » — aucun livre 2025 ne l'a portée. Le pont marque « reporté » tout bien mis en service avant l'exercice :
// la pastille dit ce qui est vrai dans les deux cas, « d'avant 2026 ».
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.206) un bien d\'avant l\'exercice', () => {
  it('se dit « d\'avant » l\'exercice regardé, jamais « repris » d\'un livre qui n\'existe peut-être pas', () => {
    const c = sansCommentaires(lire('modules/socle/ecrans/cabinet/app-1.js'));
    const badge = c.slice(c.indexOf('r.reporteDe && !r.couverte ?'), c.indexOf('r.reporteDe && !r.couverte ?') + 400);
    expect(badge).toContain('>d\'avant ${esc(s.annee)}</span>');
    expect(badge).toContain('data-repris="${esc(r.reporteDe)}"');
    expect(badge).not.toMatch(/>repris de \$\{/);
  });
});
