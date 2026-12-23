// Le service des écrans (web/public/sw.js ; docs/hors-ligne.md) joué dans Node, avec un cache et un réseau de papier.
// 1.390.392 (relecture avant mise en ligne) : un onglet resté ouvert demande de temps en temps « une version neuve ? » en lisant
// la page (`cache: 'no-store'`, plateforme/barre.js). Le service gardait cette page neuve SANS ses fichiers, à la place de
// l'ancienne : la connexion coupée, l'application rouverte était vide.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Demande = { url: string; method: string; mode: string; cache: string };
type Fetcher = { request: Demande; respondWith: (r: Promise<Response>) => void; waitUntil: (p: Promise<unknown>) => void };

function poste() {
  const site = new Map<string, string>(), garde = new Map<string, Response>();
  let reseau = true;
  const chemin = (x: string | { url: string }) => { const u = new URL(typeof x === 'string' ? x : x.url, 'https://essai.tn'); return u.pathname + u.search; };
  const cache = {
    match: async (x: string) => garde.get(chemin(x))?.clone(),
    put: async (x: string, r: Response) => { garde.set(chemin(x), r); },
    keys: async () => [...garde.keys()].map((k) => ({ url: `https://essai.tn${k}` })),
    delete: async (x: { url: string }) => garde.delete(chemin(x)),
  };
  const ecoutes: Record<string, (e: Fetcher) => void> = {};
  const aller = async (x: string | { url: string }) => {
    if (!reseau) throw new TypeError('Failed to fetch');
    const corps = site.get(chemin(x));
    return corps === undefined ? new Response('', { status: 404 }) : new Response(corps);
  };
  vm.runInNewContext(readFileSync('web/public/sw.js', 'utf8'), {
    self: { location: { origin: 'https://essai.tn' }, addEventListener: (n: string, f: (e: Fetcher) => void) => { ecoutes[n] = f; }, skipWaiting: async () => undefined, clients: { claim: async () => undefined, matchAll: async () => [] } },
    caches: { open: async () => cache, match: async (x: string) => cache.match(x), keys: async () => ['skanfact-ecrans-2'], delete: async () => true }, fetch: aller, URL, Map, Set, Promise, console,
  });
  const demander = async (url: string, plus: Partial<Demande> = {}) => {
    let rendu: Promise<Response> | undefined;
    const suites: Promise<unknown>[] = [];
    ecoutes.fetch?.({ request: { url: `https://essai.tn${url}`, method: 'GET', mode: 'cors', cache: 'default', ...plus }, respondWith: (r) => { rendu = r; }, waitUntil: (p) => { suites.push(p); } });
    const r = await rendu as Response, texte = await r.text();
    await Promise.all(suites);
    return texte;
  };
  const publier = (version: string) => {
    for (const k of site.keys()) if (k.includes('?v=')) site.delete(k);
    site.set('/v10/', `<script src="app.js?v=${version}"></script>`);
    site.set(`/v10/app.js?v=${version}`, `application ${version}`);
  };
  return { publier, demander, couper: () => { reseau = false; }, retablir: () => { reseau = true; } };
}

describe('le service des écrans, d\'une version à l\'autre', () => {
  const ouvrir = async (p: ReturnType<typeof poste>) => {
    const page = await p.demander('/v10/', { mode: 'navigate' });
    return p.demander(`/v10/${/src="([^"]+)"/.exec(page)?.[1]}`);
  };

  it('« une version neuve ? » ne remplace pas la page gardée : sans réseau, celle qui marche se rouvre', async () => {
    const p = poste();
    p.publier('ancienne');
    expect(await ouvrir(p)).toBe('application ancienne');
    p.publier('neuve');
    // L'onglet resté ouvert regarde : il lit la page neuve.
    expect(await p.demander('/v10/', { cache: 'no-store' })).toContain('neuve');
    p.couper();
    expect(await ouvrir(p)).toBe('application ancienne');
    // Rechargée en ligne, la neuve se garde avec ses fichiers, et se rouvre sans réseau.
    p.retablir();
    expect(await ouvrir(p)).toBe('application neuve');
    p.couper();
    expect(await ouvrir(p)).toBe('application neuve');
  });
});
