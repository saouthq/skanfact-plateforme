// Les règles de contrôle d'un schéma officiel (`xsd:assert`, XSD 1.1), que `xmllint` ne sait pas jouer : on les joue ici.
// Le peu d'XPath qu'elles emploient : sommes, produits, comparaisons, « if … then … else », et les attributs. Tout autre mot arrête l'essai.

type Valeur = (bigint | string | boolean)[];   // une suite, comme en XPath : vide quand la case n'existe pas
const MOTS = /\s*(lf:\w+(?:\/@\w+)?|'[^']*'|\d+|!=|<=|>=|[=<>(),*+-]|[a-z]+)/y;
const nombre = (v: Valeur): bigint => { const x = v[0]; if (typeof x !== 'bigint') throw new Error(`un nombre était attendu, pas ${String(x)}`); return x; };
const vrai = (v: Valeur): boolean => v[0] === true;
const COMPARER: Record<string, (a: bigint | string | boolean, b: bigint | string | boolean) => boolean> = {
  '=': (a, b) => a === b, eq: (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
};

export function jouer(regle: string, lire: (chemin: string) => string | undefined): boolean {
  const mots: string[] = [];
  for (MOTS.lastIndex = 0; regle.slice(MOTS.lastIndex).trim();) { const ici = MOTS.lastIndex, m = MOTS.exec(regle); if (!m?.[1]) throw new Error(`règle illisible : ${regle.slice(ici, ici + 40)}`); mots.push(m[1]); }
  let i = 0;
  const prendre = (attendu: string) => { if (mots[i++] !== attendu) throw new Error(`« ${attendu} » attendu, pas « ${mots[i - 1]} » : ${regle.slice(0, 80)}`); };
  const suite = (): Valeur => { const v = [...simple()]; while (mots[i] === ',') { i++; v.push(...simple()); } return v; };
  const simple = (): Valeur => {
    if (mots[i] !== 'if') return ou();
    i++; prendre('('); const si = vrai(suite()); prendre(')'); prendre('then'); const oui = simple(); prendre('else'); const non = simple();
    return si ? oui : non;
  };
  const ou = (): Valeur => { let v = comparaison(); while (mots[i] === 'or') { i++; const w = comparaison(); v = [vrai(v) || vrai(w)]; } return v; };
  const comparaison = (): Valeur => {
    const a = produit(), f = COMPARER[mots[i] ?? ''];
    if (!f) return a;
    i++; const b = produit();
    return [a.some((x) => b.some((y) => { if (typeof x !== typeof y) throw new Error(`${typeof x} comparé à ${typeof y} : ${regle.slice(0, 80)}`); return f(x, y); }))];
  };
  const produit = (): Valeur => { let v = unite(); while (mots[i] === '*') { i++; const w = unite(); v = [nombre(v) * nombre(w)]; } return v; };
  const unite = (): Valeur => {
    const m = mots[i++] ?? '';
    if (m === '-') return [-nombre(unite())];
    if (m === 'sum') { prendre('('); const v = suite(); prendre(')'); return [v.reduce<bigint>((s, x) => s + nombre([x]), 0n)]; }
    if (m === '(') { if (mots[i] === ')') { i++; return []; } const v = suite(); prendre(')'); return v; }
    if (/^\d+$/.test(m)) return [BigInt(m)];
    if (m.startsWith("'")) return [m.slice(1, -1)];
    if (!m.startsWith('lf:')) throw new Error(`mot inconnu « ${m} » : ${regle.slice(0, 80)}`);
    const lu = lire(m.slice(3));
    return lu === undefined ? [] : [/^-?\d+$/.test(lu) ? BigInt(lu) : lu];
  };
  const v = suite();
  if (i !== mots.length) throw new Error(`règle lue à moitié : ${regle.slice(0, 80)}`);
  return vrai(v);
}

// Les règles d'un schéma, sans celles que l'administration a mises en commentaire.
export const reglesDe = (schema: string): string[] => [...schema.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<xsd:assert\s+test="([^"]*)"/g)]
  .map((m) => (m[1] ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim());
export const sansRegles = (schema: string): string => schema.replace(/<!--[\s\S]*?-->/g, '').replace(/<xsd:assert\s+test="[^"]*"\s*\/>/g, '');

// Ce qu'un fichier enfreint : les règles qui tombent, telles que le schéma les écrit.
export function enfreintes(schema: string, xml: string): string[] {
  const cases = new Map<string, string>();
  for (const m of xml.matchAll(/<lf:(\w+)((?:\s+\w+="[^"]*")*)\s*(?:\/>|>([^<]*)(?=<))/g)) {
    if (m[3] !== undefined) cases.set(m[1] ?? '', m[3]);
    for (const a of (m[2] ?? '').matchAll(/(\w+)="([^"]*)"/g)) cases.set(`${m[1]}/@${a[1]}`, a[2] ?? '');
  }
  return reglesDe(schema).filter((r) => !jouer(r, (c) => cases.get(c)));
}
