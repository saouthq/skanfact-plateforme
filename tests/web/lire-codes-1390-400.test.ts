// 1.390.400 — lire un code-barres avec l'appareil photo (docs/lire-codes.md), le lecteur seul, sans écran :
//   - les vues fabriquées de banc/codes-barres : ce qui se lit, et jamais un code faux. Un tirage court ici ; les 412, à la demande :
//     SKANFACT_CODES=tout npx vitest run tests/web/lire-codes-1390-400.test.ts (quatre minutes ; le relevé : dist/photos/lire-codes.txt) ;
//   - rien n'arrive avant le premier scan, et rien ne se demande hors de chez nous ;
//   - WebAssembly n'est permis qu'aux deux travailleurs qui en ont besoin ;
//   - l'application fermée puis rouverte sans réseau lit encore ;
//   - un code compte quand deux images le disent, et ne recompte qu'après avoir quitté l'image.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { HAUTEUR, imageDe, LARGEUR, VUES, type Vue } from '../../banc/codes-barres/vues.ts';
import { monterTelephone, PHOTOS, RACINE, type Artisan } from './outils-telephone.ts';

type Lu = { code: string; sorte: string } | null;
type Outils = { SkanEcrans: { charger: (a: string) => Promise<boolean> }; SkanCodes: { preparer: () => Promise<void>; lireImage: (s: unknown, l: number, h: number) => Promise<Lu>; fermer: () => void;
  viser: (v: HTMLVideoElement, o: { lu: (code: string, sorte: string) => void; rate?: (e: Error) => void }) => { arreter: () => void } }; lus: string[]; rates: string[]; montrer: (b64: string) => void };
const TOUT = process.env.SKANFACT_CODES === 'tout';

describe('le lecteur de codes-barres de l\'appareil photo', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('lire-codes');
    const { jeton } = await t.artisan();
    a = { jeton, ent: String((await t.api('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie Ferchichi' })).id) };
    await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, jeton);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  const charger = (p: Page) => p.evaluate(() => (window as unknown as Outils).SkanEcrans.charger('../plateforme/lire-codes.js'));
  const enTexte = (n: number) => Buffer.from(imageDe(n)).toString('base64');
  const lireVue = (p: Page, n: number) => p.evaluate(async ([b64, l, h]) => {
    const o = atob(b64), toile = Object.assign(document.createElement('canvas'), { width: l, height: h }), im = new ImageData(l, h);
    for (let i = 0; i < o.length; i++) im.data.set([o.charCodeAt(i), o.charCodeAt(i), o.charCodeAt(i), 255], i * 4);
    toile.getContext('2d')?.putImageData(im, 0, 0);
    return (window as unknown as Outils).SkanCodes.lireImage(toile, l, h);
  }, [enTexte(n), LARGEUR, HAUTEUR] as const);
  const bilan = async (p: Page, vues: Vue[]) => {
    const lues: Vue[] = [], fausses: string[] = [];
    for (const v of vues) { const r = await lireVue(p, v.n); if (r && r.code === v.texte) lues.push(v); else if (r) fausses.push(`${v.condition} : ${v.texte || 'rien'} lu ${r.code} (${r.sorte})`); }
    return { lues, fausses };
  };

  it('les vues du banc se lisent, et aucun code faux ne sort', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    expect(await charger(p)).toBe(true);
    // Une vue de chaque condition, une sorte de code après l'autre, et huit où rien ne doit se lire.
    const conditions = [...new Set(VUES.filter((v) => v.texte).map((v) => v.condition))];
    const court = [...conditions.map((_, i) => VUES[i * 16 + ((i * 5) % 16)]), ...[352, 360, 370, 381, 382, 390, 400, 411].map((n) => VUES[n])].filter((v): v is Vue => !!v);
    const { lues, fausses } = await bilan(p, TOUT ? VUES : court);
    expect(fausses).toEqual([]);
    if (TOUT) {
      const releve = [`${lues.length} vues lues sur 352`, ...conditions.map((c) => `${c} : ${lues.filter((v) => v.condition === c).length} sur 16`)];
      fs.writeFileSync(path.join(PHOTOS, 'lire-codes.txt'), `${releve.join('\n')}\n`);
      expect(lues.length).toBeGreaterThanOrEqual(268); // mesuré le 23/12/2026 (docs/lire-codes.md)
    } else {
      // Mesuré le 23/12/2026 : ce tirage-là. Une version neuve de la bibliothèque peut en lire plus, jamais moins.
      expect(lues.map((v) => v.condition)).toEqual(expect.arrayContaining(['net', 'loin (2 points par barre)', 'très loin (1,5)', 'flou léger', 'flou moyen', 'bougé léger', 'penché 10°', 'penché 30°', 'penché 45°', 'debout 90°',
        'à l\'envers 180°', 'sur une bouteille', 'sombre', 'ombre en travers', 'reflet', 'en vrai']));
    }
    expect(erreurs).toEqual([]);
    await cx.close();
  }, TOUT ? 1_200_000 : 180_000);

  it('rien n\'arrive avant le premier scan ; ensuite tout vient de chez nous, une seule fois', async () => {
    const cx = await t.navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, a.jeton);
    const demandes: string[] = [];
    cx.on('request', (r) => { if (/^https?:/.test(r.url())) demandes.push(r.url().replace(t.serveur.adresse, '')); });
    const p = await cx.newPage();
    await p.goto(`${t.serveur.adresse}/v10/?e=${a.ent}#/dashboard`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    const lecteur = () => demandes.filter((u) => /lire-codes|zxing/.test(u));
    expect(lecteur()).toEqual([]);
    // Une page où l'on scanne fait venir le lecteur d'avance, sans son programme : il attend le premier scan.
    await p.evaluate(() => { location.hash = '#/commandef/new'; });
    await expect.poll(lecteur, { timeout: 15_000 }).toEqual(['/plateforme/lire-codes.js']);
    await p.waitForTimeout(600);
    expect(lecteur()).toEqual(['/plateforme/lire-codes.js']);
    expect(await charger(p)).toBe(true);
    await p.evaluate(() => (window as unknown as Outils).SkanCodes.preparer());
    expect((await lireVue(p, 0))?.code).toBe('6191002004517');
    expect(new Set(lecteur())).toEqual(new Set(['/plateforme/lire-codes.js', '/plateforme/lire-codes-travailleur.js', '/tiers/zxing-wasm/zxing-wasm.js', '/tiers/zxing-wasm/zxing_reader.wasm']));
    expect(lecteur().filter((u) => u.endsWith('.wasm'))).toHaveLength(1);
    expect(demandes.filter((u) => !u.startsWith('/'))).toEqual([]);
    await cx.close();
  }, 120_000);

  it('WebAssembly n\'est permis qu\'aux deux travailleurs ; le programme part typé et compressé', async () => {
    const entete = async (chemin: string, quoi: string) => (await fetch(`${t.serveur.adresse}${chemin}`)).headers.get(quoi) ?? '';
    const dossier = path.join(RACINE, 'web/public'), scripts = ['plateforme', 'tiers/zxing-wasm', 'tiers/libheif'].flatMap((d) => fs.readdirSync(path.join(dossier, d)).filter((n) => /\.(js|wasm)$/.test(n)).map((n) => `/${d}/${n}`));
    const permis: string[] = [];
    for (const s of ['/', '/v10/', '/v10/cabinet/', ...scripts]) if ((await entete(s, 'content-security-policy')).includes('wasm-unsafe-eval')) permis.push(s);
    expect(permis.sort()).toEqual(['/plateforme/heic-travailleur.js', '/plateforme/lire-codes-travailleur.js']);
    expect(await entete('/plateforme/lire-codes-travailleur.js', 'content-security-policy')).toMatch(/script-src 'self' 'wasm-unsafe-eval';.*connect-src 'self';/);
    const programme = '/tiers/zxing-wasm/zxing_reader.wasm';
    expect([await entete(programme, 'content-type'), await entete(programme, 'content-encoding')]).toEqual(['application/wasm', expect.stringMatching(/^(br|gzip)$/)]);
  }, 60_000);

  // La visée, sur une vraie vidéo : une toile filmée, où l'on montre et retire des vues.
  it('un code tenu devant l\'appareil compte une fois ; retiré puis remis, il recompte', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    await charger(p);
    await p.evaluate(async ([l, h]) => {
      const w = window as unknown as Outils, toile = Object.assign(document.createElement('canvas'), { width: l, height: h }), ctx = toile.getContext('2d') as CanvasRenderingContext2D;
      w.lus = []; w.rates = [];
      let image = new ImageData(l, h);
      w.montrer = (b64) => { const o = atob(b64); image = new ImageData(l, h); for (let i = 0; i < l * h; i++) { const v = o ? o.charCodeAt(i) : 200; image.data.set([v, v, v, 255], i * 4); } };
      w.montrer('');
      setInterval(() => ctx.putImageData(image, 0, 0), 40);
      const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: toile.captureStream(25) });
      document.body.append(v); await v.play();
      await w.SkanCodes.preparer();
      w.SkanCodes.viser(v, { lu: (c) => w.lus.push(c), rate: (e) => w.rates.push(e.message) });
    }, [LARGEUR, HAUTEUR] as const);
    const montrer = (b64: string) => p.evaluate((x) => (window as unknown as Outils).montrer(x), b64), lus = () => p.evaluate(() => (window as unknown as Outils).lus);
    const robinet = enTexte(0), vis = enTexte(1);
    await montrer(robinet);
    await expect.poll(lus, { timeout: 15_000 }).toEqual(['6191002004517']);
    await p.waitForTimeout(2_500);
    expect(await lus()).toEqual(['6191002004517']);
    await montrer(''); await p.waitForTimeout(1_800);
    await montrer(robinet);
    await expect.poll(lus, { timeout: 15_000 }).toEqual(['6191002004517', '6191002004517']);
    // Un autre code, sans temps mort.
    await montrer(vis);
    await expect.poll(lus, { timeout: 15_000 }).toEqual(['6191002004517', '6191002004517', '6194123700887']);
    expect(await p.evaluate(() => (window as unknown as Outils).rates)).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // Le lecteur joué par l'essai : il rend ce qu'on lui dicte, une réponse par image.
  it('un code vu sur une seule image ne compte pas ; un lecteur qui tombe le dit, et repart au geste suivant', async () => {
    const { cx, p } = await t.ouvrir(a, '#/dashboard');
    await p.evaluate(() => {
      const w = window as unknown as Outils & { dictee: string[]; Worker: unknown; ouverts: number };
      w.dictee = []; w.lus = []; w.rates = []; w.ouverts = 0;
      w.Worker = class { onmessage: ((e: unknown) => void) | null = null; onerror: (() => void) | null = null;
        constructor() { w.ouverts++; }
        postMessage(m: { id: number; pixels?: ArrayBuffer }) { const code = m.pixels ? w.dictee.shift() ?? '' : ''; setTimeout(() => (code === 'PANNE' ? this.onerror?.() : this.onmessage?.({ data: code === 'COUPÉ' ? { id: m.id, erreur: 'coupé' } : { id: m.id, code, sorte: 'EAN13', pret: true } })), 1); }
        terminate() { /* rien à fermer */ } };
    });
    await charger(p);
    const viser = (dictee: string[]) => p.evaluate(async (d) => {
      const w = window as unknown as Outils & { dictee: string[] };
      w.dictee = d; w.lus = []; w.rates = [];
      const toile = Object.assign(document.createElement('canvas'), { width: 64, height: 48 }); toile.getContext('2d')?.fillRect(0, 0, 64, 48);
      const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: toile.captureStream(10) });
      document.body.append(v); await v.play();
      const visee = w.SkanCodes.viser(v, { lu: (c) => w.lus.push(c), rate: (e) => w.rates.push(e.message) });
      while (w.dictee.length && !w.rates.length) await new Promise((r) => setTimeout(r, 40));
      await new Promise((r) => setTimeout(r, 200));
      visee.arreter();
      return { lus: w.lus, rates: w.rates };
    }, dictee);
    // 111 une seule fois ; 222 deux fois de suite ; 333 deux fois, une image vide au milieu ; 444 deux fois, mais trop loin.
    expect(await viser(['111', '222', '222', '', '333', '', '333', '444', '', '', '', '', '', '', '', '', '444'])).toEqual({ lus: ['222', '333'], rates: [] });
    expect(await viser(['555', 'PANNE'])).toEqual({ lus: [], rates: ['le lecteur de codes n\'a pas pu se charger'] });
    expect(await viser(['666', '666'])).toEqual({ lus: ['666'], rates: [] });
    // Le programme venu à moitié : le travailleur répond, et refuse. Gardé, il refuserait à chaque geste.
    expect(await viser(['777', 'COUPÉ'])).toEqual({ lus: [], rates: ['coupé'] });
    expect(await viser(['777', '777'])).toEqual({ lus: ['777'], rates: [] });
    expect(await p.evaluate(() => (window as unknown as { ouverts: number }).ouverts)).toBe(3);
    await cx.close();
  }, 90_000);

  // Le lecteur répond quand l'essai le dit : un téléphone lent met plus d'une seconde entre deux images.
  it('sur un téléphone lent, une seule image différente ne fait pas recompter la boîte restée devant', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    await p.evaluate(() => {
      const w = window as unknown as { Worker: unknown; demande: (() => void) | null; code: string };
      w.demande = null; w.code = '';
      w.Worker = class { onmessage: ((e: unknown) => void) | null = null;
        postMessage(m: { id: number; pixels?: ArrayBuffer }) { const rendre = () => { w.demande = null; this.onmessage?.({ data: { id: m.id, code: w.code, sorte: 'EAN13', pret: true } }); }; if (m.pixels) w.demande = rendre; else setTimeout(rendre, 1); }
        terminate() { /* rien à fermer */ } };
    });
    await charger(p);
    const lus = await p.evaluate(async () => {
      const w = window as unknown as Outils & { demande: (() => void) | null; code: string }, dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
      w.lus = [];
      const toile = Object.assign(document.createElement('canvas'), { width: 240, height: 120 }), d = toile.getContext('2d') as CanvasRenderingContext2D;
      const montrer = (gauche: string, droite: string) => { d.fillStyle = gauche; d.fillRect(0, 0, 120, 120); d.fillStyle = droite; d.fillRect(120, 0, 120, 120); };
      montrer('#fff', '#555');
      const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: toile.captureStream(20) });
      document.body.append(v); await v.play();
      const visee = w.SkanCodes.viser(v, { lu: (c) => w.lus.push(c) });
      const repondre = async (code: string) => { while (!w.demande) await dormir(10); w.code = code; w.demande(); await dormir(5); };
      const bilan: string[][] = [];
      await repondre('888'); await repondre('888'); bilan.push([...w.lus]);
      // La main passe : UNE image montre autre chose, et le lecteur met plus d'une seconde à y répondre.
      while (!w.demande) await dormir(10);
      montrer('#555', '#fff'); await dormir(200); await repondre('');
      while (!w.demande) await dormir(10);
      montrer('#fff', '#555'); await dormir(1_300); await repondre('');
      await repondre('888'); await repondre('888'); bilan.push([...w.lus]);
      // Partie pour de bon : deux images, plus d'une seconde entre elles ; puis elle revient, et compte.
      montrer('#555', '#fff'); await dormir(200); await repondre(''); await repondre(''); await dormir(1_300); await repondre('');
      montrer('#fff', '#555'); await dormir(200); await repondre(''); await repondre('888'); await repondre('888'); bilan.push([...w.lus]);
      visee.arreter();
      return bilan;
    });
    expect(lus).toEqual([['888'], ['888'], ['888', '888']]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  // En dernier : le serveur s'arrête pour de bon.
  it('l\'application fermée, puis rouverte sans réseau, lit encore', async () => {
    const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'profil-codes-'));
    const ouvrir = async (): Promise<{ cx: BrowserContext; p: Page }> => {
      const cx = await chromium.launchPersistentContext(profil, { viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.jeton', j); }, a.jeton);
      const p = cx.pages()[0] ?? await cx.newPage();
      await p.goto(`${t.serveur.adresse}/v10/?e=${a.ent}#/dashboard`);
      await p.waitForFunction(() => !!(window as unknown as Partial<Outils>).SkanEcrans, undefined, { timeout: 30_000 });
      return { cx, p };
    };
    try {
      const un = await ouvrir();
      await expect.poll(() => un.p.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
      expect(await charger(un.p)).toBe(true);
      expect((await lireVue(un.p, 0))?.code).toBe('6191002004517');
      const garde = () => un.p.evaluate(async () => (await (await caches.open('skanfact-ecrans-2')).keys()).map((r) => new URL(r.url).pathname).filter((x) => /lire-codes|zxing/.test(x)).sort());
      await expect.poll(garde, { timeout: 15_000 }).toEqual(['/plateforme/lire-codes-travailleur.js', '/plateforme/lire-codes.js', '/tiers/zxing-wasm/zxing-wasm.js', '/tiers/zxing-wasm/zxing_reader.wasm']);
      await un.cx.close();
      await t.serveur.arreter();
      t.serveur.arreter = async () => undefined; // il ne s'arrête pas deux fois
      await expect(fetch(t.serveur.adresse)).rejects.toThrow();
      const deux = await ouvrir();
      expect(await charger(deux.p)).toBe(true);
      expect((await lireVue(deux.p, 1))?.code).toBe('6194123700887');
      await deux.cx.close();
    } finally { fs.rmSync(profil, { recursive: true, force: true }); }
  }, 180_000);
});
