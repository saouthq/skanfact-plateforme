// (1.390.67) La découverte, jouée au téléphone comme un premier visiteur : trois étapes décrivaient l'écran de
// l'ordinateur. « Le bouton « Actions » … au bout de chaque ligne » montrait un bouton « ••• » en haut d'une carte ;
// « Dans un devis : les lignes » visait le tableau des lignes, caché au téléphone (les lignes s'y lisent une par
// rangée, `#ed-tel-l`) : la bulle restait au milieu de l'écran sans rien éclairer ; « L'aperçu » commençait par
// « À droite » sur un écran où il est au-dessus, et citait « Agrandir », que le téléphone nomme « Aperçu ».
// Le contenu des visites est lu tel que le navigateur le reçoit, sous les deux largeurs.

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
  const etapes = visites.find((v) => v.id === 'decouvrir')?.etapes ?? [];
  return { etat, etapes };
}

describe('(1.390.67) la découverte au téléphone décrit l\'écran du téléphone', () => {
  const { etat, etapes } = charger();
  const parCible = (fragment: string) => etapes.find((e) => JSON.stringify(e.cible ?? '').includes(fragment));
  const actions = parCible('table.list [data-rowmenu]');
  const lignes = parCible('#lines');
  const apercu = parCible('#view .preview');

  it('les trois étapes existent', () => {
    expect(actions).toBeTruthy();
    expect(lignes).toBeTruthy();
    expect(apercu).toBeTruthy();
  });

  it('à l\'ordinateur : le bouton « Actions », au bout de chaque ligne, l\'aperçu à droite', () => {
    etat.telephone = false;
    expect(actions?.titre).toBe('Le bouton « Actions »');
    expect(actions?.texte).toMatch(/^Au bout de chaque ligne/);
    expect(lignes?.texte).toContain('ligne par ligne : la désignation, la quantité');
    expect(apercu?.texte).toMatch(/^À droite/);
    expect(apercu?.texte).toContain('« Agrandir »');
  });

  it('au téléphone : le bouton « ••• » en haut de chaque carte, les lignes une par rangée, l\'aperçu sans « à droite »', () => {
    etat.telephone = true;
    expect(actions?.titre).toBe('Le bouton « ••• »');
    expect(actions?.texte).toMatch(/^En haut de chaque carte/);
    expect(lignes?.texte).toContain('Touche une ligne');
    expect(lignes?.texte).toContain('« Ajouter une ligne »');
    expect(apercu?.texte).not.toMatch(/droite/i);
    expect(apercu?.texte).not.toContain('Agrandir');
    expect(apercu?.texte).toContain('« Aperçu »');
  });

  it('au téléphone, l\'étape des lignes éclaire d\'abord les lignes du téléphone (le tableau y est caché)', () => {
    expect(Array.isArray(lignes?.cible) ? (lignes?.cible as string[])[0] : '').toBe('#ed-tel-l');
  });
});
