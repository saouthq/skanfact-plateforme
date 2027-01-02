// Au téléphone, un débordement se mesure contre la largeur de la page (`document.documentElement.clientWidth`), jamais contre `innerWidth` : un téléphone
// dézoome une page trop large pour la faire tenir, et `innerWidth` grandit avec elle. Mesurée contre lui, une page qui déborde ne débordait jamais. La règle
// était écrite dans l'instrument de rendu depuis la brique 108 ; cent cinq mesures d'essais ne la suivaient pas (02/01/2027).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ESSAIS = path.join(import.meta.dirname, '..');
/** Les lignes de code (commentaires retirés) qui lisent `innerWidth` : [numéro, début de la ligne]. */
const lectures = (texte: string) => texte.split('\n').flatMap((l, i) => (/\binnerWidth\b/.test(l.replace(/(^|\s)\/\/.*$/, '')) ? [`${i + 1} : ${l.trim().slice(0, 90)}`] : []));

describe('les essais d\'écran', () => {
  it('mesurent un débordement contre la largeur de la page, pas contre innerWidth, qui la suit', () => {
    expect(lectures('// innerWidth suit la page\nconst a = window.innerWidth;\nconst b = 1; // innerWidth')).toEqual(['2 : const a = window.innerWidth;']);
    const fichiers = [...(fs.readdirSync(ESSAIS) as string[]), ...['web', 'bureau'].flatMap((d) => (fs.readdirSync(path.join(ESSAIS, d), { recursive: true }) as string[]).map((f) => path.join(d, f)))]
      .filter((f) => f.endsWith('.ts') && !/(^|\/)zz-|essai-refonte/.test(f));
    expect(fichiers.length).toBeGreaterThan(600);
    expect(fichiers.flatMap((f) => lectures(fs.readFileSync(path.join(ESSAIS, f), 'utf8')).map((x) => `${f}, ${x}`))).toEqual([]);
  });
});
