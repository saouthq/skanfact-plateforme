// (1.390.70) « Faire un devis », « Faire une facture » et « Faire une proforma », jouées au téléphone jusqu'au bout.
// Elles visaient ce que le téléphone ne montre pas : « Nouveau devis » de l'en-tête (au doigt, on crée par le « + »
// du bas, puis la tuile « Devis »), puis la grille des lignes (au doigt, « Ajouter une ligne » ouvre un panneau, et la
// ligne s'ouvre dans sa fiche). La visite finissait sur « Ça s'est refermé — Revenir à « Le taux de change » » : une
// étape SAUTÉE (le taux d'un client en dinars) désignée comme le geste à refaire. Et la bulle de « Nouvelle proforma »
// se posait SUR le bouton qu'elle demandait de toucher, puis la page le faisait passer sous la barre fixe du haut.

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Etape = { cible?: unknown; titre?: string; texte?: string; si?: () => boolean; faire?: string; action?: string };
type Visite = { id: string; etapes?: Etape[] };

function charger() {
  const etat = { telephone: false, presents: new Set<string>() };
  const element = () => ({
    style: {}, classList: { add: () => undefined, remove: () => undefined, toggle: () => undefined, contains: () => false },
    setAttribute: () => undefined, appendChild: () => undefined, addEventListener: () => undefined, querySelector: () => null, querySelectorAll: () => [],
  });
  const document = {
    createElement: element, head: element(), body: element(), documentElement: element(),
    addEventListener: () => undefined, removeEventListener: () => undefined, querySelectorAll: () => [], querySelector: (s: string) => (etat.presents.has(s) ? element() : null),
  };
  const bac: Record<string, unknown> = {
    sessionStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    location: { search: '?e=00000000-0000-4000-8000-000000000000', pathname: '/v10/', hash: '', replace: () => undefined },
    URLSearchParams, document, console, navigator: { onLine: true },
    fetch: () => new Promise(() => undefined),
    setTimeout: () => 0, clearTimeout: () => undefined, setInterval: () => 0, clearInterval: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    matchMedia: (q: string) => ({ matches: etat.telephone && /max-width:\s*760px/.test(q), addEventListener: () => undefined }),
    MutationObserver: class { observe() { return undefined; } disconnect() { return undefined; } },
    SkanPoste: new Proxy({}, { get: () => () => undefined }),
  };
  bac.window = bac;
  bac.self = bac;
  vm.createContext(bac);
  for (const f of ['plateforme/pont.js', 'v10/visite.js', 'v10/visites.js']) vm.runInContext(lireEcran(f), bac, { filename: f });
  const visites = (bac.SkanVisites as { parcours: (ctx: unknown) => Visite[] }).parcours({
    data: () => ({}), premier: () => null, estDemo: () => true, editeur: () => false, Visite: bac.Visite, G: { INFO: {} }, chiffre: () => false,
  });
  return { etat, visites, V: bac.Visite as Record<string, (...a: never[]) => unknown> };
}


const PLUS_CREER = '.sb-onglets [data-tel="creer"]';
const cibles = (e: Etape) => (Array.isArray(e.cible) ? e.cible : [e.cible]).map(String);
const auDoigt = (e: Etape) => cibles(e).some((c) => c === '#ed-tel-ajout' || c.includes('.t-feuille'));
const grille = (e: Etape) => cibles(e).some((c) => c === '#ed-ajout' || c.startsWith('#lines tr') || c === '#cat-pick .combo-btn');
const vrai = (e: Etape) => typeof e.si !== 'function' || e.si();

describe('(1.390.70) au téléphone, les visites de pièce passent par le « + » et la fiche de la ligne', () => {
  const { etat, visites, V } = charger();
  const visite = (id: string) => visites.find((v) => v.id === id)?.etapes ?? [];
  const IDS = ['premier-devis', 'premiere-facture', 'proforma'];

  it('chaque visite de pièce porte les étapes de la grille ET celles du doigt, celles du doigt après', () => {
    for (const id of IDS) {
      const e = visite(id);
      const g = e.map((x, k) => (grille(x) ? k : -1)).filter((k) => k >= 0);
      const d = e.map((x, k) => (auDoigt(x) ? k : -1)).filter((k) => k >= 0);
      expect(g.length, id).toBeGreaterThan(0);
      expect(d.length, id).toBeGreaterThanOrEqual(4);
      expect(Math.min(...d), id).toBeGreaterThan(Math.max(...g));
      // L'ordre du doigt : ajouter, la désignation (dans le panneau), …, le prix, …, valider.
      const titres = d.map((k) => e[k]?.titre);
      expect(titres[0], id).toBe('Ajouter une ligne');
      expect(titres[1], id).toBe('La désignation');
      expect(titres[titres.length - 1], id).toBe('Valider la ligne');
      expect(cibles(e[d[titres.length - 1] ?? -1] ?? {}).join(), id).toContain('[data-tf-ok]');
    }
  });

  it('au bureau, seules les étapes de la grille s\'appliquent ; au doigt, seules celles du doigt', () => {
    etat.presents = new Set(['#ed-ajout', '#ed-tel-ajout']);
    for (const id of IDS) {
      const e = visite(id);
      etat.telephone = false;
      expect(e.filter(auDoigt).filter(vrai).map((x) => x.titre), id).toEqual([]);
      expect(e.filter(grille).filter(vrai).length, id).toBeGreaterThan(0);
      etat.telephone = true;
      expect(e.filter(grille).filter(vrai).map((x) => x.titre), id).toEqual([]);
      // Le total d'étapes ne change pas à l'ouverture du panneau ou de la fiche : elles comptent dès l'éditeur.
      expect(e.filter(auDoigt).filter(vrai).length, id).toBe(e.filter(auDoigt).length);
    }
    etat.telephone = false; etat.presents = new Set();
  });

  it('« Nouveau devis » et « Nouvelle facture » éclairent le « + » puis la tuile, et le disent au doigt', () => {
    for (const [id, tuile] of [['premier-devis', 'Devis'], ['premiere-facture', 'Facture']] as const) {
      const e0: Etape = visite(id)[0] ?? {};
      const c = cibles(e0);
      const k = (s: string) => c.indexOf(s);
      expect(k('.page-head #new'), id).toBeGreaterThanOrEqual(0);
      expect(k(`.sb-feuille button[data-titre="${tuile}"]`), id).toBeGreaterThan(k('.page-head #new'));
      expect(k(PLUS_CREER), id).toBeGreaterThan(k(`.sb-feuille button[data-titre="${tuile}"]`));
      etat.telephone = true;
      expect(e0.action, id).toContain('« + »');
      expect(e0.action, id).toContain(tuile);
      etat.telephone = false;
      expect(e0.action, id).not.toContain('« + »');
    }
  });

  it('« Revenir à » ne désigne jamais une étape sautée', () => {
    const etapes = [
      { faire: 'clic', cible: '#a', titre: 'A' },
      { faire: 'valeur', cible: '#taux', titre: 'Le taux de change', si: () => false, fait: () => false },
      { cible: '#c', titre: 'C' },
    ];
    expect((V.gesteQuiOuvre as (e: unknown[], i: number) => number)(etapes, 2)).toBe(0);
    // Une étape qui s'applique reste le geste à refaire.
    expect((V.gesteQuiOuvre as (e: unknown[], i: number) => number)([etapes[0], { ...etapes[1], si: () => true }, etapes[2]], 2)).toBe(1);
  });

  it('une bulle haute et un bouton au milieu de l\'écran : la page défile, sous la barre fixe du haut', () => {
    const hpb = V.hautPourBulle as (r: unknown, b: unknown, e: unknown, p?: string) => number | null;
    // Un téléphone : 390 × 664, une bulle de 380 × 400, « Nouvelle proforma » à 353 px, une barre fixe de 78 px.
    const r = { l: 8, r: 307, t: 353, b: 409 };
    const sans = hpb(r, { w: 380, h: 400 }, { w: 390, h: 664 }, 'dessous');
    const avec = hpb(r, { w: 380, h: 400 }, { w: 390, h: 664, haut: 78 }, 'dessous');
    expect(sans).not.toBeNull();
    expect(avec).not.toBeNull();
    expect(avec as number).toBeGreaterThanOrEqual(78);
    // La bulle tient dessous : haut + hauteur du bouton + écart + bulle dans l'écran.
    expect((avec as number) + 56 + 400).toBeLessThanOrEqual(664);
    // Au bureau, un bouton a un côté libre : rien ne bouge.
    expect(hpb(r, { w: 380, h: 400 }, { w: 1440, h: 900 }, 'dessous')).toBeNull();
    // Et le moteur la consulte pendant un GESTE aussi (la bulle de « Nouvelle proforma » se posait sur le bouton), en lui
    // donnant le bas de la barre fixe du haut.
    const moteur = lireEcran('v10/visite.js');
    expect(moteur).toMatch(/const haut0 = hautPourBulle\(r0, taille, \{ w: W, h: H, haut: hautLibre\(W\) \}, e\.cote\);/);
  });
});

describe('(1.390.70) au téléphone, « Nouveau… » d\'une liste ne se cache que si le « + » fait le même geste', () => {
  const css = lireEcran('plateforme/liste.css');
  it('la règle qui cache dépend de ce que le « + » propose', () => {
    expect(css).not.toMatch(/\.lf-tete #new,|\.lf-tete #new \{|\.lf-tete #new\s*\{/);
    for (const k of ['devis', 'facture', 'article']) expect(css).toContain(`html[data-creer~="${k}"] .lf-tete[data-nouveau="${k}"] #new`);
  });
  it('la page pose ce que le « + » propose, et chaque liste dit ce que son « Nouveau » crée', () => {
    const app = readFileSync('modules/socle/ecrans/entreprise/app-1.js', 'utf8');
    expect(app).toMatch(/document\.documentElement\.dataset\.creer = [^;]*pris\.join\(' '\)/);
    for (const k of ['devis', 'facture']) expect(app).toContain(`data-nouveau="${k}"`);
    // (1.390.468) Le catalogue a son fichier, chargé à la demande.
    expect(lireEcran('v10/catalogue.js')).toContain('data-nouveau="article"');
    // Les « Autres pièces » n'en portent pas : le « + » ne crée ni proforma ni bon, leur bouton reste.
    const debut = app.indexOf('routes.autres = '), autres = app.slice(debut, app.indexOf('\n  routes.', debut));
    expect(autres).toContain('class="page-head lf-tete"');
    expect(autres).not.toContain('data-nouveau');
  });
});
