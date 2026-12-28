// Ce que la recherche du haut montre (1.390.474), pur : les pages du menu qui répondent à un mot, et où ce mot se lit dans un texte.
import { dire, titre } from './langue.ts';
import { menuDe, type Lieu } from './adresses.ts';
import type { Role } from './types.ts';

export const plier = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const motsDe = (q: string) => plier(q).split(/\s+/).filter(Boolean);

// Une page se trouve par son nom, par celui de sa rubrique, et par les mots qu'on emploie pour ce qu'elle contient (« virement » : Paiements).
export type Page = { cle: string; href: string; nom: string; rubrique: string };
export function pagesTrouvees(q: string, role: Role, nomDuLieu: (l: Lieu) => string): Page[] {
  const mots = motsDe(q);
  if (!mots.length || q.trim().length < 2) return [];
  return menuDe(role).flatMap((r) => r.lieux.map((l) => ({ l, nom: nomDuLieu(l), rubrique: titre(`console.ecran.nav.r.${r.cle}`) })))
    .map((x) => ({ ...x, champ: ` ${plier(`${x.nom} ${x.rubrique} ${dire(`console.ecran.trouver.mots.${x.l.cle}`)}`)}` }))
    .filter((x) => mots.every((m) => x.champ.includes(` ${m}`)))
    .sort((a, b) => Number(!` ${plier(a.nom)}`.includes(` ${mots[0]}`)) - Number(!` ${plier(b.nom)}`.includes(` ${mots[0]}`)))
    .map((x) => ({ cle: x.l.cle, href: x.l.href, nom: x.nom, rubrique: x.rubrique }));
}

// Un texte en morceaux, ceux qui répondent à la recherche marqués : sans accents ni majuscules, comme la recherche elle-même.
export function morceaux(texte: string, q: string): { t: string; dit: boolean }[] {
  const lettres = [...texte], plis = lettres.map(plier), marque = lettres.map(() => false);
  for (const m of motsDe(q)) {
    for (let i = 0; i < lettres.length; i++) {
      let j = i, lu = '';
      while (j < lettres.length && lu.length < m.length) { lu += plis[j] ?? ''; j++; }
      if (lu.startsWith(m)) for (let k = i; k < j; k++) marque[k] = true;
    }
  }
  const out: { t: string; dit: boolean }[] = [];
  lettres.forEach((l, i) => {
    const avant = out[out.length - 1], dit = marque[i] ?? false;
    if (avant && avant.dit === dit) avant.t += l; else out.push({ t: l, dit });
  });
  return out;
}

// Vus récemment : les cinq derniers clients ouverts dans cet onglet du navigateur. Comme la session de la console, ils s'effacent avec lui.
export type Vu = { id: string; nom: string; cabinet: boolean };
const CLE = 'skanfact.console.vus';
export function vusRecemment(): Vu[] {
  try {
    const l = JSON.parse(sessionStorage.getItem(CLE) ?? '[]') as unknown;
    return Array.isArray(l) ? l.filter((x): x is Vu => !!x && typeof x === 'object' && typeof (x as Vu).id === 'string' && typeof (x as Vu).nom === 'string').slice(0, 5) : [];
  } catch { return []; }
}
export function noterVu(v: Vu): void {
  try { sessionStorage.setItem(CLE, JSON.stringify([v, ...vusRecemment().filter((x) => x.id !== v.id)].slice(0, 5))); } catch { /* sans mémoire, la recherche marche pareil */ }
}
