// Trois règles pour tous les écrans de la console (1.390.522). Les deux premières se lisent dans leur code :
//  - chaque texte lu existe au catalogue : en refaisant une page on ôte les textes que plus rien ne lit ; un de trop, et l'écran montrerait sa clé
//    (« console.ecran… ») à la place d'une phrase (ce que lit le serveur se tient dans tests/socle/textes.test.ts) ;
//  - le jour d'un instant est celui de Tunis (`jourDe`) : ses dix premiers caractères sont le jour en temps universel, la veille entre minuit et une heure ;
//  - (1.390.530) un style que plus aucun écran ne pose s'en va avec la page qui le portait ;
//  - (1.390.526) à côté de son heure, un jour s'écrit d'une seule façon (temps.ts) ;
//  - (1.390.527) ce que quelqu'un a écrit se cite par `cite` (langue.ts) : posés à la main, avec des espaces ordinaires, les guillemets se retrouvaient seuls au bout d'une ligne.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { aQuelleHeure, dans, depuisQuand, jourCourt, jourMois, jusqua, joursEntre, quand } from '../../web/console/src/temps.ts';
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

  it('chaque style de la console habille quelque chose : aucune classe que plus un écran ne pose', () => {
    const code = fichiers.map((f) => fs.readFileSync(f, 'utf8')).join('\n'), css = fs.readFileSync(path.join(SRC, 'console.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // Posée telle quelle, ou par un début composé (« c-pn-etat-${ton} »).
    const posees = new Set(code.match(/c-[a-z0-9-]*[a-z0-9]/g)), debuts = [...code.matchAll(/(c-[a-z0-9-]*-)\$\{/g)].map((m) => m[1] ?? '');
    const classes = [...new Set([...css.matchAll(/\.(c-[a-z0-9-]+)/g)].map((m) => m[1] ?? ''))];
    expect(classes.length).toBeGreaterThan(800);
    expect(classes.filter((c) => !posees.has(c) && !debuts.some((d) => c.startsWith(d)))).toEqual([]);
  });

  it('le jour d\'un instant est celui de Tunis : aucun écran ne coupe un instant pour en faire un jour', () => {
    // Permis : le jour d'une date calculée à minuit en temps universel, et celui d'une minute que le serveur a déjà écrite à l'heure de Tunis.
    const coupes = fichiers.flatMap((f) => [...sansCommentaires(fs.readFileSync(f, 'utf8')).matchAll(/([\w.()?]+)\.slice\(0, 10\)/g)].map((m) => `${path.relative(SRC, f)} : ${m[1] ?? ''}`));
    expect(coupes.filter((x) => !/toISOString\(\)$/.test(x) && !/^sauvegardes\.ts : .*\bx\.minute$/.test(x))).toEqual([]);
    expect(coupes.length).toBeGreaterThan(1);
  });
});

describe('les dates de la console', () => {
  const net = (x: string) => x.replace(/[\u202f\u00a0]/g, ' ');
  const AUJ = '2026-12-31', a = (jour: string, heure = '14:02') => `${jour}T${heure}:00+01:00`;

  it('aucun écran ne pose ses guillemets à la main : ce que quelqu\'un a écrit se cite, et les guillemets ne le quittent pas', () => {
    const fautes = fichiers.filter((f) => path.basename(f) !== 'langue.ts').flatMap((f) => [...sansCommentaires(fs.readFileSync(f, 'utf8')).matchAll(/.{0,40}(?:« ?\$?\{|\} ?»).{0,40}/g)].map((m) => `${path.basename(f)} : ${m[0].trim()}`));
    expect(fautes).toEqual([]);
  });

  it('un instant dit son jour à l\'heure de Tunis, même là où l\'on attend un jour ; un jour reste ce qu\'il est', () => {
    const minuitVingt = '2026-12-30T23:20:00.000Z';
    expect([jourCourt(minuitVingt), jourMois(minuitVingt), joursEntre(minuitVingt, AUJ), dans(minuitVingt, AUJ)]).toEqual(['31/12/2026', '31/12', 0, 'aujourd\'hui']);
    expect([jourCourt('2026-12-30'), jourMois('2026-12-30'), jourCourt(null), jourCourt('')]).toEqual(['30/12/2026', '30/12', '—', '—']);
  });

  it('à côté de son heure, un jour s\'écrit « 29 déc. », et avec l\'année au-delà de six mois', () => {
    const jours = [AUJ, '2026-12-30', '2026-12-29', '2026-12-01', '2026-07-04', '2026-07-03'];
    expect(jours.map((j) => net(quand(a(j), AUJ)))).toEqual(['aujourd\'hui, 14:02', 'hier, 14:02', 'le 29 déc., 14:02', 'le 1er déc., 14:02', 'le 4 juil., 14:02', 'le 03/07/2026, 14:02']);
    expect(jours.map((j) => net(aQuelleHeure(a(j), AUJ)))).toEqual(['à 14:02', 'hier à 14:02', 'le 29 déc. à 14:02', 'le 1er déc. à 14:02', 'le 4 juil. à 14:02', 'le 03/07/2026 à 14:02']);
    expect(jours.map((j) => net(depuisQuand(a(j), AUJ)))).toEqual(['14:02', 'hier à 14:02', 'le 29 déc. à 14:02', 'le 1er déc. à 14:02', 'le 4 juil. à 14:02', 'le 03/07/2026 à 14:02']);
    expect([a(AUJ, '18:30'), a('2027-01-01', '00:20'), a('2027-07-15')].map((x) => net(jusqua(x, AUJ)))).toEqual(['jusqu\'à 18:30', 'jusqu\'au 1er janv. à 00:20', 'jusqu\'au 15/07/2027 à 14:02']);
  });
});
