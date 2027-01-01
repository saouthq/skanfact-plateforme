// Le service des écrans (web/public/sw.js ; docs/hors-ligne.md) joué dans Node, avec un cache et un réseau de papier.
// 1.390.392 (relecture avant mise en ligne) : un onglet resté ouvert demande de temps en temps « une version neuve ? » en lisant
// la page (`cache: 'no-store'`, plateforme/barre.js). Le service gardait cette page neuve SANS ses fichiers, à la place de
// l'ancienne : la connexion coupée, l'application rouverte était vide.
// (01/01/2027 ; docs/hors-ligne.md, H20) Un réseau qui est là et ne donne plus rien : le service attendait l'abandon du navigateur, devant un écran vide. Au bout
// de cinq secondes, il rend ce que l'appareil garde ; ce qui arrive ensuite sert la fois suivante.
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
  // Le réseau qui se tait : ce qu'on lui demande attend, jusqu'à ce qu'il reparte.
  let muet: Promise<void> | null = null, repartir = () => {};
  const coupes = new Set<string>();   // ce qui se perd en route, quand tout le reste passe
  // Le temps du service : ses minuteurs sonnent quand on le fait passer.
  let heure = 0;
  const minuteurs = new Map<number, { a: number; f: () => void }>();
  const passer = async (ms: number) => {
    heure += ms;
    for (const [n, m] of [...minuteurs]) if (m.a <= heure) { minuteurs.delete(n); m.f(); }
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const aller = async (x: string | { url: string }) => {
    if (!reseau) throw new TypeError('Failed to fetch');
    if (muet) await muet;
    const corps = site.get(chemin(x));
    if (coupes.has(chemin(x))) throw new TypeError('Failed to fetch');
    return corps === undefined ? new Response('', { status: 404 }) : new Response(corps);
  };
  vm.runInNewContext(readFileSync('web/public/sw.js', 'utf8'), {
    self: { location: { origin: 'https://essai.tn' }, addEventListener: (n: string, f: (e: Fetcher) => void) => { ecoutes[n] = f; }, skipWaiting: async () => undefined, clients: { claim: async () => undefined, matchAll: async () => [] } },
    caches: { open: async () => cache, match: async (x: string) => cache.match(x), keys: async () => ['skanfact-ecrans-2'], delete: async () => true }, fetch: aller, URL, Map, Set, Promise, console,
    setTimeout: (f: () => void, ms: number) => { const n = minuteurs.size + heure + Math.random(); minuteurs.set(n, { a: heure + ms, f }); return n; }, clearTimeout: (n: number) => { minuteurs.delete(n); },
  });
  // Une demande de la page : sa réponse (`null` tant qu'elle attend), et ce que le service finit derrière elle.
  const lancer = (url: string, plus: Partial<Demande> = {}) => {
    const d = { texte: null as string | null, suites: [] as Promise<unknown>[], fin: Promise.resolve('') };
    ecoutes.fetch?.({ request: { url: `https://essai.tn${url}`, method: 'GET', mode: 'cors', cache: 'default', ...plus }, respondWith: (r) => { d.fin = r.then((x) => x.text()); }, waitUntil: (p) => { d.suites.push(p); } });
    void d.fin.then((t) => { d.texte = t; }, () => undefined);
    return d;
  };
  const demander = async (url: string, plus: Partial<Demande> = {}) => {
    const d = lancer(url, plus), texte = await d.fin;
    await Promise.all(d.suites);
    return texte;
  };
  const publier = (version: string) => {
    for (const k of site.keys()) if (k.includes('?v=')) site.delete(k);
    site.set('/v10/', `<script src="app.js?v=${version}"></script>`);
    site.set(`/v10/app.js?v=${version}`, `application ${version}`);
  };
  return {
    publier, demander, lancer, passer, couper: () => { reseau = false; }, retablir: () => { reseau = true; },
    seTaire: () => { muet = new Promise((ok) => { repartir = ok; }); }, repartir: () => { muet = null; repartir(); }, perdre: (x: string) => { site.delete(x); }, interrompre: (x: string) => { coupes.add(x); },
  };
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

  it('un réseau qui se tait : au bout de cinq secondes, l\'application s\'ouvre sur ce que l\'appareil garde, et la suite ne l\'attend plus', async () => {
    const p = poste();
    p.publier('ancienne');
    await ouvrir(p);
    p.seTaire();
    const page = p.lancer('/v10/', { mode: 'navigate' });
    await p.passer(4_900);
    expect(page.texte).toBe(null);
    await p.passer(100);
    expect(await page.fin).toContain('app.js?v=ancienne');
    // Ses fichiers, et la page suivante (de l'entrée à l'entreprise), viennent aussitôt.
    const fichier = p.lancer('/v10/app.js?v=ancienne'), suivante = p.lancer('/v10/', { mode: 'navigate' });
    await p.passer(0);
    expect([await fichier.fin, (await suivante.fin).includes('ancienne')]).toEqual(['application ancienne', true]);
    // Le réseau a repris, une page en est venue : on l'attend de nouveau.
    p.repartir();
    expect(await ouvrir(p)).toBe('application ancienne');
    p.seTaire();
    const apres = p.lancer('/v10/', { mode: 'navigate' });
    await p.passer(4_900);
    expect(apres.texte).toBe(null);
    await p.passer(100);
    expect(await apres.fin).toContain('ancienne');
  });

  it('une page arrivée trop tard sert la fois suivante, avec ses fichiers, sans rien ôter à celle qui est à l\'écran', async () => {
    const p = poste();
    p.publier('ancienne');
    await ouvrir(p);
    p.publier('neuve');
    p.seTaire();
    const page = p.lancer('/v10/', { mode: 'navigate' });
    await p.passer(5_000);
    expect(await page.fin).toContain('ancienne');
    p.repartir();
    await Promise.all(page.suites);
    p.couper();
    expect(await p.demander('/v10/app.js?v=ancienne')).toBe('application ancienne');   // l'écran ouvert peut encore la demander
    expect(await ouvrir(p)).toBe('application neuve');
  });

  it.each(['perdre', 'interrompre'] as const)('une page arrivée trop tard et incomplète ne remplace pas celle qui marche (%s)', async (manque) => {
    const p = poste();
    p.publier('ancienne');
    await ouvrir(p);
    p.publier('neuve');
    p[manque]('/v10/app.js?v=neuve');
    p.seTaire();
    const page = p.lancer('/v10/', { mode: 'navigate' });
    await p.passer(5_000);
    p.repartir();
    await Promise.all([page.fin, ...page.suites]);
    p.couper();
    expect(await ouvrir(p)).toBe('application ancienne');
  });

  it('ce que l\'appareil ne garde pas, et « une version neuve ? », attendent le réseau', async () => {
    const p = poste();
    p.publier('ancienne');
    p.seTaire();
    const jamais = p.lancer('/v10/', { mode: 'navigate' });
    await p.passer(60_000);
    expect(jamais.texte).toBe(null);
    p.repartir();
    expect(await jamais.fin).toContain('ancienne');
    await Promise.all(jamais.suites);
    p.publier('neuve');
    p.seTaire();
    const regard = p.lancer('/v10/', { cache: 'no-store' });
    await p.passer(60_000);
    expect(regard.texte).toBe(null);
    p.repartir();
    expect(await regard.fin).toContain('neuve');
  });
});
