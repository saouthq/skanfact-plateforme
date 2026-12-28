// (1.390.68) La découverte, jouée au téléphone jusqu'au bout : dix étapes n'éclairaient RIEN. Elles visaient ce
// que le téléphone ne montre pas — les tableaux des clients, fournisseurs, achats, bulletins (au téléphone, des
// cartes), le panneau des statistiques, et le pied du menu (« Me guider », « L'Aide », la version), qui au
// téléphone vit dans « Plus », en bas de l'écran. La bulle restait au milieu de l'écran, sans anneau.
// Chaque étape garde sa cible d'ordinateur EN TÊTE (le moteur prend la première visible) et gagne celle du
// téléphone ; la phrase dit où chercher.

import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Etape = { cible?: unknown; titre?: string; texte?: string };
type Visite = { id: string; etapes?: Etape[] };

function charger() {
  const etat = { telephone: false };
  const element = () => ({
    style: {}, classList: { add: () => undefined, remove: () => undefined, toggle: () => undefined, contains: () => false },
    setAttribute: () => undefined, appendChild: () => undefined, addEventListener: () => undefined, querySelector: () => null, querySelectorAll: () => [],
  });
  const document = {
    createElement: element, head: element(), body: element(), documentElement: element(),
    addEventListener: () => undefined, removeEventListener: () => undefined, querySelectorAll: () => [], querySelector: () => null,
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
  return { etat, visites };
}

const PLUS = '.sb-onglets [data-tel="plus"]';

describe('(1.390.68) au téléphone, chaque étape de la découverte éclaire quelque chose', () => {
  const { etat, visites } = charger();
  const toutes = visites.flatMap((v) => (v.etapes ?? []).map((e) => ({ v: v.id, e })));
  const cibles = (e: Etape) => (Array.isArray(e.cible) ? e.cible : [e.cible]).map(String);
  const decouvrir = visites.find((v) => v.id === 'decouvrir')?.etapes ?? [];
  const parTitre = (t: string) => decouvrir.find((e) => e.titre === t);

  it('les listes visent aussi leurs cartes du téléphone, après le tableau', () => {
    const attendus: Array<[string, string]> = [
      ['Les clients', '#list-wrap .lc-cartes'], ['Les fournisseurs', '#list-wrap .lc-cartes'], ['Achats et dépenses', '#list-wrap .la-cartes'],
      ['Les bulletins', '#p-body'], ['Les déclarations de la paie', '#p-body'], ['Les statistiques', '#view .lf.mg'],
    ];
    for (const [titre, tel] of attendus) {
      const e = parTitre(titre);
      expect(e, titre).toBeTruthy();
      const c = cibles(e as Etape);
      expect(c, titre).toContain(tel);
      expect(c.indexOf(tel), `${titre} : la cible d'ordinateur reste en tête`).toBeGreaterThan(0);
    }
  });

  it('ce que porte le pied du menu se cherche aussi dans « Plus »', () => {
    const pied = toutes.filter(({ e }) => cibles(e).some((c) => c.includes('.sidebar-foot') || c === '#app-version'));
    expect(pied.length).toBeGreaterThanOrEqual(4);
    for (const { v, e } of pied) {
      const c = cibles(e);
      expect(c, `${v} · ${e.titre}`).toContain(PLUS);
      expect(c[0], `${v} · ${e.titre}`).not.toBe(PLUS);
      etat.telephone = true;
      expect(e.texte, `${v} · ${e.titre} au téléphone`).toContain('« Plus »');
      expect(e.texte, `${v} · ${e.titre} au téléphone`).not.toContain('au pied du menu');
      etat.telephone = false;
      expect(e.texte, `${v} · ${e.titre} à l'ordinateur`).not.toContain('« Plus »');
    }
  });

  it('les cibles du téléphone existent dans le code des écrans', () => {
    expect(lireEcran('plateforme/barre.js')).toMatch(/data-tel="plus"/);
  });
});
