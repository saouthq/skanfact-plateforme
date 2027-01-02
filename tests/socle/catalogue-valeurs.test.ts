// Les valeurs d'un texte du catalogue (textes/textes.ts, `rendre`) : « {nom} », « {de:nom} » ou « {que:nom} », un nom en lettres. Un nom
// qui porte un chiffre (« {p95} ») ne se remplit JAMAIS : il s'affiche tel quel, entre accolades, sur l'écran de la console
// (vu le 13/10/2026 : « 95 % des lectures en moins de {p95} »). Chaque catalogue du dépôt est lu ici, ceux des écrans
// compris : ils ne passent par aucun autre test qui charge le serveur.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { clesDuCatalogue, texteFrancais } from '../../textes/index.ts';

const RACINE = path.join(import.meta.dirname, '../..');
// Chaque fichier qui déclare des textes, trouvé dans le dépôt : un catalogue ajouté demain est lu sans qu'on y pense.
const catalogues = ['serveur', 'web', 'textes'].flatMap((d) => fs.readdirSync(path.join(RACINE, d), { withFileTypes: true, recursive: true })
  .filter((f) => f.isFile() && f.name.endsWith('.ts') && !f.parentPath.includes('node_modules'))
  .map((f) => path.join(f.parentPath, f.name))
  .filter((f) => /\bdeclarerTextes\(\{/.test(fs.readFileSync(f, 'utf8'))));
for (const f of catalogues) await import(f);

describe('les valeurs des textes du catalogue', () => {
  it('chaque fichier qui déclare des textes est lu, ceux des écrans compris', () => {
    const rel = catalogues.map((f) => path.relative(RACINE, f));
    expect(rel).toContain('web/console/src/textes.ts');
    expect(rel).toContain('web/src/textes.ts');
    expect(rel).toContain('serveur/console/textes.ts');
  });

  it('une valeur se nomme en lettres : un nom qui porte un chiffre ne se remplit jamais', () => {
    const fautes: string[] = [];
    for (const cle of clesDuCatalogue()) {
      for (const m of (texteFrancais(cle) ?? '').matchAll(/\{[^{}]*\}/g)) {
        if (!/^\{((de|que):)?[a-zA-Z_]+\}$/.test(m[0])) fautes.push(`${cle} : ${m[0]}`);
      }
    }
    expect(fautes).toEqual([]);
  });

  // (02/01/2027) « Tenir les livres de Imprimerie Zarrouk », « le nom de associe », « celle que Entreprise a déclarée » : devant ce qui nomme
  // quelqu'un, une entreprise, un rôle ou une période, la phrase écrit « {de:ou} », « {que:partenaire} », et le mot s'élide tout seul.
  it('une phrase qui nomme quelqu\'un élide : « de {nom} » s\'écrit « {de:nom} », « que {nom} » s\'écrit « {que:nom} »', () => {
    const NOMME = /\b(?:[Dd]e|[Qq]ue|[Ll]orsque|[Pp]uisque|[Jj]usque) \{(?:cabinet|client|cliente|comptable|editeur|email|entreprise|fournisseur|groupe|membre|nom|noms|ou|partenaire|periode|personne|qui|role|roles|salarie|societe|titulaire)\}/g;
    const fautes: string[] = []; let elides = 0;
    for (const cle of clesDuCatalogue()) {
      const texte = texteFrancais(cle) ?? '';
      elides += texte.match(/\{(?:de|que):/g)?.length ?? 0;
      for (const m of texte.matchAll(NOMME)) fautes.push(`${cle} : …${texte.slice(Math.max(0, m.index - 30), m.index + m[0].length)}`);
    }
    expect(elides).toBeGreaterThan(60);
    expect(fautes).toEqual([]);
  });
});
