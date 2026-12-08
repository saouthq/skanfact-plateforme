// (1.390.215) Le rouge de la CI sur e3ff6abd (Tests, Node 24, moitié 1/2) : le parcours de la révision changeait la période
// d'avril à l'exercice, puis cliquait « Arrêter la révision… ». Le choix de la période relit la révision au serveur avant de
// redessiner : pendant cette lecture, la page d'avril reste à l'écran, et le clic ouvrait la question d'avril — sans la
// phrase « L'exercice n'est pas terminé » que le test attend. Le parcours attend désormais que le bouton d'avril soit remplacé.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

describe('(1.390.215) un clic attend la page qu\'il vise', () => {
  it('le parcours de la révision attend que la page de l\'exercice remplace celle d\'avril avant d\'arrêter', () => {
    const t = sansCommentaires(lire('tests/web/revision-1348.test.ts'));
    const debut = t.indexOf("if (await p.locator('#rv-periode').inputValue() !== an) {");
    expect(debut).toBeGreaterThan(0);
    const bloc = t.slice(debut, t.indexOf('\n    }', debut));
    // Le bouton d'avril est pris AVANT le choix, et le parcours attend qu'il quitte la page APRÈS.
    const pris = bloc.indexOf("p.locator('#rv-arreter').elementHandle()");
    const choix = bloc.indexOf('selectOption(an)');
    const attente = bloc.indexOf('isConnected');
    expect(pris).toBeGreaterThan(-1);
    expect(choix).toBeGreaterThan(pris);
    expect(attente).toBeGreaterThan(choix);
    expect(bloc).toContain('!b.isConnected');
    // Et le clic sur « Arrêter la révision… » vient après ce bloc.
    expect(t.indexOf("p.locator('#rv-arreter').click(", debut)).toBeGreaterThan(debut + bloc.length);
  });
});
