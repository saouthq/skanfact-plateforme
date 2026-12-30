// Chaque icône demandée existe (1.390.490 ; constat 33 des vidéos). Un bouton ou une ligne de menu demande son dessin par un nom ; un nom que la table ne connaît pas ne
// se voyait nulle part : « Un devis », « Un achat », « Accepter et facturer » s'écrivaient à côté d'un blanc. Ici, on lit les noms demandés et les tables, dans les sources.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sous = (dossier: string, bon: RegExp) => fs.readdirSync(path.join(RACINE, dossier), { recursive: true }).map(String).filter((f) => bon.test(f)).map((f) => path.join(dossier, f)).sort();
// Le premier objet écrit après `de` : de son accolade à celle qui la ferme (les textes sont sautés).
function objet(texte: string, de: number): string {
  const debut = texte.indexOf('{', de);
  let prof = 0, dans = '';
  for (let i = debut; i < texte.length; i++) {
    const c = texte[i] ?? '';
    if (dans) { if (c === '\\') i++; else if (c === dans) dans = ''; continue; }
    if (c === '/' && texte[i + 1] === '/') { i = texte.indexOf('\n', i); continue; }
    if (c === '\'' || c === '"' || c === '`') dans = c;
    else if (c === '{') prof++;
    else if (c === '}' && --prof === 0) return texte.slice(debut, i + 1);
  }
  throw new Error('objet sans fin');
}
// Les noms qu'une demande peut porter : 'x', ou l'un ou l'autre d'un choix (`cas ? 'x' : 'y'`).
const noms = (arg: string) => { const seul = /^\s*'([\w-]+)'\s*$/.exec(arg); return seul?.[1] ? [seul[1]] : [...arg.matchAll(/[?:]\s*'([\w-]+)'/g)].map((m) => m[1] ?? ''); };

describe('1.390.490 : chaque icône demandée existe', () => {
  const ecrans = sous('modules', /ecrans\/entreprise\/.*\.js$/), cabinet = sous('modules', /ecrans\/cabinet\/.*\.js$/);

  it('celles des pages de l\'entreprise', () => {
    const table: Record<string, string> = {};
    for (const f of ecrans) {
      const t = lire(f);
      const premiere = t.indexOf('const LF_IC = {');
      if (premiere >= 0) Object.assign(table, vm.runInNewContext(`(${objet(t, premiere)})`) as Record<string, string>);
      for (const m of t.matchAll(/Object\.assign\(LF_IC, /g)) Object.assign(table, vm.runInNewContext(`(${objet(t, m.index)})`, { LF_IC: table }) as Record<string, string>);
    }
    expect(Object.keys(table).length).toBeGreaterThan(50);
    expect(Object.entries(table).filter(([, d]) => !/^</.test(d ?? '')).map(([n]) => n)).toEqual([]);
    let demandes = 0;
    const inconnues = ecrans.flatMap((f) => [...lire(f).matchAll(/\blfIc\(((?:[^(),']|'[^']*')+)/g)].flatMap((m) => noms(m[1] ?? '')).filter((n) => { demandes++; return !(n in table); }).map((n) => `${path.basename(f)} : ${n}`));
    expect(demandes).toBeGreaterThan(400);
    expect([...new Set(inconnues)]).toEqual([]);
  });

  it('celles des menus, dans les deux applications', () => {
    const t = lire('web/public/v10/rowmenu.js');
    const table = vm.runInNewContext(`(${objet(t, t.indexOf('const ICO = {'))})`) as Record<string, string>;
    for (const m of t.matchAll(/ICO\.(\w+) = ICO\.(\w+)/g)) table[m[1] ?? ''] = table[m[2] ?? ''] ?? '';
    let demandes = 0;
    const inconnues = [...ecrans, ...cabinet].flatMap((f) => [...lire(f).matchAll(/\bicon: ((?:[^,}']|'[^']*')+)/g)].flatMap((m) => noms(m[1] ?? '')).filter((n) => { demandes++; return !table[n]; }).map((n) => `${path.basename(f)} : ${n}`));
    expect(demandes).toBeGreaterThan(200);
    expect([...new Set(inconnues)]).toEqual([]);
  });
});
