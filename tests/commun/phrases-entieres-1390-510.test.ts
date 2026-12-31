// Une phrase de l'application se lit en entier (1.390.510). Vu le 31/12/2026, avant la mise en ligne : « Ce sont bien les lignes de cette ${papier} ? » s'affichait
// telle quelle, parce que la phrase était entre apostrophes et non entre accents graves. Ni la relecture ni l'outil des frontières ne le voient. Ici, chaque écran
// servi est lu comme le navigateur le lit : aucune de ses chaînes simples ne porte une insertion.
import fs from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { describe, expect, it } from 'vitest';
import { lireEcran, lireTable, RACINE_DU_DEPOT } from '../../commun/assemblage.ts';

type Noeud = { type?: string; value?: unknown; start?: number } & Record<string, unknown>;

/** Les chaînes simples d'un script qui portent « ${ » : [ligne, début de la chaîne]. */
function insertionsMortes(texte: string) {
  const vues: string[] = [];
  const lire = (n: unknown): void => {
    if (Array.isArray(n)) { n.forEach(lire); return; }
    if (!n || typeof n !== 'object') return;
    const x = n as Noeud;
    if (x.type === 'Literal' && typeof x.value === 'string' && x.value.includes('${')) vues.push(`ligne ${texte.slice(0, x.start ?? 0).split('\n').length} : ${x.value.slice(0, 80)}`);
    for (const c of Object.values(x)) if (c && typeof c === 'object') lire(c);
  };
  lire(acorn.parse(texte, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true }));
  return vues;
}

describe('les phrases des écrans', () => {
  it('aucune n\'affiche une insertion au lieu de son mot', () => {
    expect(insertionsMortes('const a = \'cette ${papier} ?\', b = `cette ${a} ?`;')).toEqual(['ligne 1 : cette ${papier} ?']);
    const table = lireTable(), morceaux = new Set(Object.values(table).flat());
    // Les écrans assemblés se lisent entiers : un morceau seul n'est pas un script. Les autres se lisent tels qu'ils sont servis ; les bibliothèques des autres, non.
    const seuls = (fs.readdirSync(path.join(RACINE_DU_DEPOT, 'web/public'), { recursive: true }) as string[]).map((f) => `web/public/${f}`)
      .filter((f) => /^web\/public\/(plateforme|v10)\/([^/]+|cabinet\/[^/]+)\.js$/.test(f) && !morceaux.has(f)).sort();
    const lus = [...Object.keys(table).filter((s) => s.endsWith('.js')).map((s) => [s, lireEcran(s)] as const), ...seuls.map((f) => [f, fs.readFileSync(path.join(RACINE_DU_DEPOT, f), 'utf8')] as const)];
    expect(lus.length).toBeGreaterThan(60);
    expect(lus.flatMap(([nom, texte]) => insertionsMortes(texte).map((x) => `${nom}, ${x}`))).toEqual([]);
  }, 60_000);
});
