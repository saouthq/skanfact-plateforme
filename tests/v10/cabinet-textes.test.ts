// Le Cabinet sans paquets, dans tous ses textes (brique 38 bis ; docs/cabinet.md, C4 et C14). Le
// parcours à la souris (tests/web/cabinet-mots.test.ts) lit ce que chaque écran affiche ; celui-ci lit
// ce que le Cabinet peut montrer SANS qu'on l'ait ouvert : chaque bulle « i », chaque article de l'Aide,
// chaque visite que « Me guider » propose en ligne (ses étapes, sa fin), et ce qu'une visite dit d'un
// écran, d'un bouton ou d'un champ. Aucune phrase ne parle encore de paquet, sans exception : depuis la
// 1.390.78, plus aucun élément n'est seulement caché en ligne, il est retiré.
//
// Les textes sont lus tels que le navigateur les reçoit : les fichiers repris (adaptations comprises) et
// le point de contact, exécutés dans un bac à sable.

import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

// Les mots des paquets (les mêmes que le parcours à la souris, plus le fichier d'appairage).
const INTERDIT = /paquet|skanpack|skanpair|appairage|clé de secours|mois reçus?\b|reçu le|n'a envoyé|a envoyé ses|t'envoie ses|t'envoient|envoie (?:encore )?ses|ne t'a rien envoyé|pas envoyé|rien envoyé|mois clôturés?|provisoire/i;

function charger() {
  const document = { createElement: () => ({}), head: { appendChild: () => undefined }, addEventListener: () => undefined };
  const bac: Record<string, unknown> = {
    sessionStorage: { getItem: () => 'jeton' }, localStorage: { getItem: () => null, setItem: () => undefined },
    location: { search: '?c=00000000-0000-4000-8000-000000000000', replace: () => undefined, hash: '' },
    URLSearchParams, document, console, fetch: () => Promise.reject(new Error('hors ligne')),
    // (1.105.0) pont-cabinet.js relance l'envoi de ce qui attend toutes les trente secondes : le bac ne relance rien.
    navigator: { onLine: true }, setInterval: () => 0, clearInterval: () => undefined,
  };
  bac.window = bac;
  bac.self = bac;
  vm.createContext(bac);
  for (const f of ['v10/visite.js', 'v10/cabinet/cabguide.js', 'v10/cabinet/cabvisites.js']) {
    vm.runInContext(lireEcran(f), bac, { filename: f });
  }
  return bac as unknown as {
    CabGuide: { INFO: Record<string, unknown>; ARTICLES: { id: string }[] };
    CabVisites: {
      parcours: (ctx: unknown) => { id: string }[]; THEMES: unknown; PAGES: Record<string, unknown>; ZONES: { sel: string }[];
      ONGLETS: Record<string, unknown>; BOUTONS: { id?: string; sel?: string }[]; CHAMPS: unknown; MENUS: Record<string, unknown>;
    };
    Visite: unknown;
  };
}

// Chaque texte d'un objet, avec son chemin. Une chaîne sans espace est un identifiant (une visite, un
// sélecteur, une couleur), pas une phrase.
function phrases(o: unknown, chemin: string, out: string[], vus = new Set<unknown>()) {
  if (typeof o === 'string') {
    if (/\s/.test(o) && INTERDIT.test(o)) out.push(`${chemin} : ${o.replace(/<[^>]+>/g, '').slice(0, 160)}`);
    return;
  }
  if (!o || typeof o !== 'object' || vus.has(o)) return;
  vus.add(o);
  for (const k of Object.keys(o)) {
    let v: unknown;
    try { v = (o as Record<string, unknown>)[k]; } catch { continue; }
    phrases(v, `${chemin}.${k}`, out, vus);
  }
}

describe('le Cabinet sans paquets, dans tous ses textes', () => {
  const { CabGuide: G, CabVisites: CV, Visite } = charger();
  const visites = CV.parcours({
    state: () => ({ cabinet: { name: 'Cabinet Ennour' }, dossiers: [], settings: {} }), dossier: () => null, exercices: () => [],
    estExemple: () => false, cleSecours: () => null, copieExterne: () => false, ecritures: () => 0, brouillards: () => 0,
    releves: () => null, avecLivre: () => new Set(), livres: () => 0, Visite,
  });

  it('chaque visite proposée en ligne, chaque écran, bouton et champ qu\'une visite explique, se lit sans un mot de paquet', () => {
    const trouve: string[] = [];
    const proposees = visites;
    for (const v of proposees) phrases(v, `visite ${v.id}`, trouve);
    phrases(CV.THEMES, 'famille', trouve);
    phrases(CV.PAGES, 'écran', trouve);
    phrases(CV.ONGLETS, 'onglet', trouve);
    phrases(CV.MENUS, 'menu', trouve);
    phrases(CV.ZONES, 'bloc', trouve);
    phrases(CV.BOUTONS, 'bouton', trouve);
    phrases(CV.CHAMPS, 'champ', trouve);
    expect(trouve).toEqual([]);
    // Le test lit vraiment quelque chose : des dizaines de visites, et celles du bureau sont parties.
    expect(proposees.length).toBeGreaterThan(40);
    expect(proposees.map((v) => v.id).filter((id) => ['recevoir-paquet', 'cle-secours', 'sauvegardes', 'mises-a-jour'].includes(id))).toEqual([]);
  });

  it('chaque bulle « i » et chaque article de l\'Aide se lit sans un mot de paquet', () => {
    const trouve: string[] = [];
    phrases(G.INFO, 'bulle', trouve);
    phrases(G.ARTICLES, 'article', trouve);
    expect(trouve).toEqual([]);
    // Les articles du bureau sont partis ; tous les autres sont proposés.
    expect(G.ARTICLES.map((a) => a.id)).not.toContain('filets');
    expect(G.ARTICLES.length).toBeGreaterThan(10);
    expect(Object.keys(G.INFO).length).toBeGreaterThan(100);
  });
});
