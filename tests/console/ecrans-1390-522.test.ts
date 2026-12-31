// Deux règles pour tous les écrans de la console (1.390.522), lues dans leur code :
//  - chaque texte lu existe au catalogue : en refaisant une page on ôte les textes que plus rien ne lit ; un de trop, et l'écran montrerait sa clé
//    (« console.ecran… ») à la place d'une phrase (ce que lit le serveur se tient dans tests/socle/textes.test.ts) ;
//  - le jour d'un instant est celui de Tunis (`jourDe`) : ses dix premiers caractères sont le jour en temps universel, la veille entre minuit et une heure.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { clesDuCatalogue } from '../../textes/textes.ts';

const SRC = path.join(import.meta.dirname, '../../web/console/src');
const fichiers = fs.readdirSync(SRC, { withFileTypes: true, recursive: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && f.name !== 'textes.ts').map((f) => path.join(f.parentPath, f.name));
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

type Lue = { cle: string; exacte: boolean };
// Les clés d'un fichier, ses débuts nommés (`const G = …`) remis à leur place. Une clé composée garde ce qui la précède : « console.ecran.x.${etat} ».
function clesLues(code: string): Lue[] {
  const noms = new Map<string, string>();
  const poser = (s: string) => s.replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (tout, n: string) => noms.get(n) ?? tout);
  for (let tour = 0; tour < 4; tour++) for (const m of code.matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]*) = (?:'([^']*)'|`([^`]*)`);/gm)) noms.set(m[1] ?? '', poser(m[2] ?? m[3] ?? ''));
  return [...code.matchAll(/'(console\.ecran\.[^'\n]+)'|`((?:console\.ecran\.|\$\{[A-Z][A-Z0-9_]*\}\.)[^`\n]*)`/g)].flatMap((m) => {
    const cle = poser(m[1] ?? m[2] ?? '');
    // « dire », « titre » et « phrase » lisent la clé telle quelle ; « selon » lui ajoute « _0 », « _1 » ou « _n ».
    return cle.startsWith('console.ecran.') ? [{ cle, exacte: /\b(?:dire|titre|phrase)\($/.test(code.slice(Math.max(0, m.index - 12), m.index)) }] : [];
  });
}

describe('les écrans de la console', () => {
  it('chaque clé lue par un écran existe au catalogue ; une clé composée y a au moins une suite', () => {
    const cles = clesDuCatalogue().filter((c) => c.startsWith('console.ecran.')), connues = new Set(cles);
    const manque: string[] = []; let vues = 0;
    for (const f of fichiers) for (const { cle, exacte } of clesLues(sansCommentaires(fs.readFileSync(f, 'utf8')))) {
      vues++;
      const compose = cle.indexOf('${'), debut = compose < 0 ? cle : cle.slice(0, compose);
      const existe = compose >= 0 ? cles.some((c) => c.startsWith(debut)) : connues.has(cle) || (!exacte && (['_0', '_1', '_n'].some((x) => connues.has(cle + x)) || cles.some((c) => c.startsWith(`${cle}.`))));
      if (!existe) manque.push(`${path.relative(SRC, f)} : ${cle}`);
    }
    expect(vues).toBeGreaterThan(2000);
    expect([...new Set(manque)]).toEqual([]);
  });

  it('le jour d\'un instant est celui de Tunis : aucun écran ne coupe un instant pour en faire un jour', () => {
    // Permis : le jour d'une date calculée à minuit en temps universel, et celui d'une minute que le serveur a déjà écrite à l'heure de Tunis.
    const coupes = fichiers.flatMap((f) => [...sansCommentaires(fs.readFileSync(f, 'utf8')).matchAll(/([\w.()?]+)\.slice\(0, 10\)/g)].map((m) => `${path.relative(SRC, f)} : ${m[1] ?? ''}`));
    expect(coupes.filter((x) => !/toISOString\(\)$/.test(x) && !/^sauvegardes\.ts : .*\bx\.minute$/.test(x))).toEqual([]);
    expect(coupes.length).toBeGreaterThan(1);
  });
});
