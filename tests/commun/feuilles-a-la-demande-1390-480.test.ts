// Une feuille de style chargée à la demande ne touche que son écran (1.390.480). Vu le 29/12/2026, en ligne depuis la veille : « Comptabilité › Le mois » nommait sa page
// « cm », comme la case « Net à payer » de la liste des factures ; après un passage par la Comptabilité, les montants de la liste partaient à gauche, sur une bande blanche.
// Une feuille chargée reste jusqu'à ce qu'on recharge la page : ce qu'elle dit vaut alors partout. La règle : chaque sélecteur d'une telle feuille porte au moins un nom
// (classe ou identifiant) qu'aucun autre écran n'emploie. La liste des feuilles se lit dans le code : une nouvelle est tenue sans qu'on y pense.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
// Chaque morceau à son adresse, qu'il vienne d'un module ou de la partie commune, pas l'écran servi : il s'assemble de plusieurs.
const TOUS = ['modules', 'web/public'].flatMap((d) => (fs.readdirSync(path.join(RACINE, d), { recursive: true }) as string[]).map((f) => `${d}/${f}`)).sort();

const ECRANS = TOUS.filter((f) => /^(modules\/[^/]+\/ecrans\/entreprise|web\/public\/plateforme)\/[^/]+\.js$/.test(f) && !/^web.*cabinet/.test(f));
const FEUILLES = TOUS.filter((f) => /^(modules\/[^/]+\/styles|web\/public\/plateforme)\/[^/]+\.css$/.test(f));
const nom = (f: string) => path.basename(f).replace(/\.\w+$/, '');

// L'écran d'une feuille porte son nom ; sinon, il est dit ici.
const SES_ECRANS: Record<string, string[]> = { 'paie-maquette': ['paie', 'semaine', 'arrivee'], semaine: ['semaine', 'paie', 'arrivee'], 'images-articles': ['images-articles', 'catalogue'], 'messagerie-fil': ['messagerie'], 'support-page': ['support', 'support-page'] };
// Ses noms que le socle écrit aussi, à dessein : la fenêtre « Relancer », celles de la Paie, l'état de la page entière.
const A_ELLE: Record<string, string[]> = { relances: ['#rl', 'rg-une', 'rl-suite'], 'paie-maquette': ['pm', 'ad-doc', 'ad-docs', 'hf-pour', 'hf-pour-b', 'hf-pret'], caisse: ['mode-caisse'], 'scanner-photo': ['scanner-ouvert'], accords: ['#dac'], garanties: ['gt'] };

/** Les noms qu'un écran emploie : dans ses `class="…"`, ses `classList`, ses `id="…"`. */
const employes = (code: string) => new Set([
  ...[...code.matchAll(/\bclass(?:Name)?\s*=\s*\\?["'`]([^"]*?)["'`]/g), ...code.matchAll(/\bclassList\.\w+\(([^)]*)\)/g)].flatMap((m) => m[1]?.match(/[A-Za-z][\w-]*/g) ?? []),
  ...[...code.matchAll(/\bid\s*=\s*\\?["'`]([\w-]+)/g)].map((m) => `#${m[1] ?? ''}`),
]);
/** Les sélecteurs d'une feuille, un par un. */
const selecteurs = (css: string) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((m) => (m[1] ?? '').trim()).filter((s) => s && !s.startsWith('@') && !/^(from|to|[\d.]+%)/.test(s)).flatMap((s) => {
  const l: string[] = []; let p = 0, c = '';
  for (const x of s) { if (x === '(') p += 1; if (x === ')') p -= 1; if (x === ',' && !p) { l.push(c.trim()); c = ''; } else c += x; }
  return [...l, c.trim()];
});

describe('les feuilles de style chargées à la demande (1.390.480)', () => {
  const page = lire('web/public/v10/index.html');
  const aLaDemande = [...new Set(ECRANS.flatMap((f) => [...lire(f).matchAll(/plateforme\/([\w-]+)\.css/g)].map((m) => m[1] ?? '')))].filter((n) => n && !page.includes(`plateforme/${n}.css`));
  const noms = new Map(ECRANS.map((f) => [f, employes(lire(f))] as const));

  it('chaque règle porte un nom à elle : aucune ne touche un autre écran, quel que soit l\'ordre des visites', () => {
    expect(aLaDemande).toEqual(expect.arrayContaining(['compta-mois', 'paie-maquette', 'semaine', 'immos', 'accords', 'catalogue', 'relances', 'garanties', 'reglages', 'caisse']));
    const debordent: string[] = [];
    for (const n of aLaDemande) {
      const f = FEUILLES.find((x) => nom(x) === n);
      expect(f, `${n}.css`).toBeDefined();
      const siens = new Set(SES_ECRANS[n] ?? [n]), autres = [...noms].filter(([x]) => !siens.has(nom(x)));
      expect([...noms.keys()].some((x) => siens.has(nom(x))), `l'écran de ${n}.css`).toBe(true);
      for (const s of selecteurs(lire(f ?? ''))) {
        const nu = s.replace(/:not\([^)]*\)/g, ''), dits = [...[...nu.matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1] ?? ''), ...[...nu.matchAll(/#([A-Za-z][\w-]*)/g)].map((m) => `#${m[1] ?? ''}`)];
        if (dits.some((x) => (A_ELLE[n] ?? []).includes(x) || !autres.some(([, e]) => e.has(x)))) continue;
        debordent.push(`${n}.css : « ${s} » vaut aussi pour ${autres.filter(([, e]) => dits.every((x) => e.has(x))).map(([x]) => path.basename(x)).join(', ') || 'un autre écran'}`);
      }
    }
    expect(debordent).toEqual([]);
  });
});
