// (1.390.393 ; docs/leger.md, « Une page d'avant, un écran d'après ») Une page ouverte AVANT une mise en ligne ne joue pas un écran
// d'APRÈS : la caisse s'ouvrait vide, sans un mot. Une construction, servie en plusieurs « versions » : chaque mise en ligne
// réécrit app.js (la page dit sa version) et les deux écrans à la demande joués ici, la caisse et la paie, qui notent s'ils
// tournent dans une page d'une autre version (`croises`).
//   - sans saisie : la page se recharge d'elle-même, une fois, et s'ouvre là où l'on allait ; pour un geste, elle dit de le refaire ;
//   - avec une saisie : elle le dit, avec le bouton, sans rien perdre ;
//   - sans réseau : l'écran gardé sert ; jamais deux rechargements de suite.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
type Fenetre = { __version?: number; croises?: [number, number][] };

describe('une page d\'une version, un serveur de la suivante', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>> | null = null;
  let adresse = '';
  let version = 0;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-version-ecrans-'));
  const origine = new Map<string, string>();
  const configuration = () => ({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), web: dossier, livreurMs: 60_000 });
  // La mise en ligne : les fichiers du serveur deviennent ceux de la version suivante.
  const publier = () => {
    version += 1;
    fs.writeFileSync(path.join(dossier, 'v10/app.js'), `window.__version = ${version};\n${origine.get('app.js') ?? ''}`);
    for (const n of ['caisse.js', 'paie.js']) {
      fs.writeFileSync(path.join(dossier, 'v10', n), `if (window.__version !== ${version}) (window.croises = window.croises || []).push([window.__version, ${version}]);\n${origine.get(n) ?? ''}`);
    }
  };
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    for (const n of ['app.js', 'caisse.js', 'paie.js']) origine.set(n, fs.readFileSync(path.join(dossier, 'v10', n), 'utf8'));
    publier();
    serveur = await demarrer({ ...configuration(), port: 0 });
    adresse = serveur.adresse;
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const t = await r.text();
    return { statut: r.status, corps: (t ? JSON.parse(t) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  // L'épicerie de Nadia, sa caisse, un article, un client.
  const epicerie = async () => {
    const email = `nadia-ve-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Épicerie Ben Youssef' })).corps.id);
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    const r = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, setupDone: true, managerName: 'Nadia', address: 'Rue de Marseille\n1000 Tunis' } },
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: true, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', famille: 'Boulangerie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Café El Walima' } }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    return { jeton, ent };
  };
  // `garde` : « mon ordinateur » (la session et les brouillons restent sur l'appareil) ; `sw` : le service des écrans.
  const contexte = async (jeton: string, o: { garde?: boolean; sw?: boolean } = {}): Promise<BrowserContext> => {
    const c = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: o.sw ? 'allow' : 'block' });
    await c.addInitScript(([j, g]) => {
      if (!location.protocol.startsWith('http')) return;
      if (navigator.storage) Object.assign(navigator.storage, { persist: async () => true, persisted: async () => true });
      (g ? localStorage : sessionStorage).setItem('skanfact.jeton', j as string);
      localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false }));
    }, [jeton, !!o.garde] as const);
    return c;
  };
  const ouvrir = async (c: BrowserContext, ent: string, ou = '#/dashboard') => {
    const p = await c.newPage();
    const suivi = { erreurs: [] as string[], chargements: 0 };
    p.on('pageerror', (e) => suivi.erreurs.push(e.message));
    await p.goto(`${adresse}/v10/?e=${ent}${ou}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    p.on('load', () => { suivi.chargements += 1; });
    return { p, suivi };
  };
  const vers = (p: Page, hash: string) => p.evaluate((h) => { location.hash = h; }, hash);
  const dansLaPage = (p: Page) => p.evaluate(() => { const w = window as unknown as Fenetre; return { version: w.__version, croises: w.croises ?? [] }; });
  const message = (p: Page) => p.locator('#maj-ecran > span').innerText().then(net).catch(() => '');
  const caisseLa = (p: Page) => p.locator('#cs-zone, #cs-body .ct-zone, #cs-ouverte').first().waitFor({ timeout: 20_000 });
  const palette = async (p: Page, quoi: string) => {
    await p.keyboard.press('Control+k');
    await p.locator('#palette-root #pal-q').fill(quoi);
    await p.keyboard.press('Enter');
  };

  it('sans saisie, la page se recharge d\'elle-même une fois : la caisse s\'ouvre, et un geste de la paie se refait', async () => {
    const { jeton, ent } = await epicerie();
    const c = await contexte(jeton);
    const { p, suivi } = await ouvrir(c, ent);
    publier();
    await vers(p, '#/caisse');
    await caisseLa(p);
    expect(await dansLaPage(p)).toEqual({ version, croises: [] });
    expect(await p.evaluate(() => location.hash)).toBe('#/caisse');
    expect(await p.locator('#maj-ecran').count()).toBe(0);
    expect(suivi.chargements).toBe(1);
    // Un geste, pas une page : la page rechargée dit de le refaire, et il s'ouvre.
    await vers(p, '#/clients');
    await expect.poll(() => p.locator('#view').innerText(), { timeout: 10_000 }).toContain('Café El Walima');
    publier();
    await palette(p, 'Nouveau salarié');
    await expect.poll(() => message(p), { timeout: 20_000 }).toBe('SkanFact vient d\'être mis à jour. Refais ton geste pour ouvrir la paie.');
    expect(await p.evaluate(() => location.hash)).toBe('#/clients');
    await p.screenshot({ path: path.join(PHOTOS, 'version-ecrans-1-refais.png') });
    // Le message vient avant le dossier : une personne refait son geste une fois sa page revenue.
    await expect.poll(() => p.locator('#view').innerText(), { timeout: 20_000 }).toContain('Café El Walima');
    await palette(p, 'Nouveau salarié');
    await p.locator('#ef input[name=name]').waitFor({ timeout: 15_000 });
    expect(await dansLaPage(p)).toEqual({ version, croises: [] });
    expect(suivi).toEqual({ erreurs: [], chargements: 2 });
    await c.close();
  }, 180_000);

  it('avec une saisie en cours, elle le dit avec le bouton, et rien ne se perd', async () => {
    const { jeton, ent } = await epicerie();
    // Un poste partagé : rien ne se garde, le bouton pose la question de toute sortie ; « Rester » garde tout.
    const partage = await contexte(jeton);
    const a = await ouvrir(partage, ent, '#/achat/new/depense');
    const designation = (p: Page) => p.locator('#b-lines input[data-k=label], #lines input[data-k=label]').first();
    await designation(a.p).fill('Livraison du mardi');
    publier();
    await a.p.locator('#view h1').first().click();
    await palette(a.p, 'Nouveau salarié');
    await expect.poll(() => message(a.p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour ouvrir la paie.');
    // Le réseau n'y est pour rien : aucune phrase ne l'accuse, et rien ne redit la même chose en rouge.
    expect(await a.p.locator('body').innerText()).not.toMatch(/le réseau manque|vérifie la connexion/i);
    expect(await a.p.locator('#toast.show.error').count()).toBe(0);
    await a.p.screenshot({ path: path.join(PHOTOS, 'version-ecrans-2-saisie.png') });
    await a.p.locator('#maj-ecran [data-recharger]').click();
    const question = a.p.locator('#modal-root .modal').filter({ hasText: 'Quitter sans enregistrer ?' });
    await question.waitFor({ timeout: 10_000 });
    await a.p.keyboard.press('Escape');
    await expect.poll(() => question.count()).toBe(0);
    expect(await designation(a.p).inputValue()).toBe('Livraison du mardi');
    expect(a.suivi).toEqual({ erreurs: [], chargements: 0 });
    await partage.close();
    // Une facture commencée se garde seule (1.390.389) : son enregistrement est encore en route quand on clique ; la page attend
    // qu'il soit parti, se recharge, et la facture se reprend.
    const mien = await contexte(jeton, { garde: true });
    const b = await ouvrir(mien, ent, '#/doc/new/facture');
    if (!(await b.p.locator('[data-k=label]').count())) await b.p.locator('#ed-ajout').press('Enter');
    let envois = 0, partir = () => { /* rien n'attend encore */ };
    const route = new Promise<void>((ok) => { partir = ok; });
    await b.p.route('**/dossier-v10', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      envois++;
      await route;
      return r.continue().catch(() => { /* la page est partie sans l'attendre */ });
    });
    await designation(b.p).fill('Livraison du jeudi');
    await expect.poll(() => envois, { timeout: 15_000 }).toBeGreaterThan(0);
    publier();
    await palette(b.p, 'Nouveau salarié');
    await expect.poll(() => message(b.p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour ouvrir la paie.');
    expect(b.suivi.chargements).toBe(0);
    await b.p.locator('#maj-ecran [data-recharger]').click();
    await b.p.waitForTimeout(1200);
    expect(b.suivi.chargements).toBe(0);
    partir();
    await expect.poll(() => b.suivi.chargements, { timeout: 20_000 }).toBe(1);
    await b.p.locator('#ed-reprendre').waitFor({ timeout: 20_000 });
    const pieces = (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: { lines?: { label: string }[] } }[];
    expect(pieces.filter((o) => o.collection === 'documents').map((o) => o.contenu.lines?.[0]?.label)).toEqual(['Livraison du jeudi']);
    expect((await dansLaPage(b.p)).version).toBe(version);
    expect(b.suivi.erreurs).toEqual([]);
    // Un devis commencé n'est gardé que sur l'appareil : le navigateur ne retiendrait pas la page, elle attend quand même le clic.
    const v = await ouvrir(mien, ent, '#/doc/new/devis');
    if (!(await v.p.locator('[data-k=label]').count())) await v.p.locator('#ed-ajout').press('Enter');
    await designation(v.p).fill('Livraison du vendredi');
    // Une ligne de plus redessine les autres : plus aucune case ne porte la trace de ce qu'on y a écrit, seul le devis le sait.
    await v.p.locator('#ed-ajout').press('Enter');
    await expect.poll(() => v.p.locator('[data-k=label]').count()).toBe(2);
    await v.p.locator('#ed-garde:not([hidden])').waitFor({ timeout: 15_000 });
    publier();
    await palette(v.p, 'Nouveau salarié');
    await expect.poll(() => message(v.p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour ouvrir la paie.');
    expect(v.suivi.chargements).toBe(0);
    await v.p.locator('#maj-ecran [data-recharger]').click();
    await expect.poll(() => v.suivi.chargements, { timeout: 20_000 }).toBe(1);
    await v.p.locator('#ed-reprendre-ok').click({ timeout: 20_000 });
    await expect.poll(() => designation(v.p).inputValue().catch(() => '')).toBe('Livraison du vendredi');
    expect(v.suivi.erreurs).toEqual([]);
    await mien.close();
  }, 180_000);

  it('jamais deux rechargements de suite : une page d\'avant qui revient le dit, et n\'accuse pas le réseau', async () => {
    const { jeton, ent } = await epicerie();
    const c = await contexte(jeton);
    // Un intermédiaire rend toujours la page d'avant, avec ses fichiers ; les écrans, eux, sont ceux d'après.
    const pageAvant = await (await fetch(`${adresse}/v10/`)).text();
    const { p, suivi } = await ouvrir(c, ent);
    publier();
    await p.route('**/v10/?e=*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageAvant }));
    await vers(p, '#/caisse');
    await expect.poll(() => message(p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour ouvrir la caisse.');
    await p.waitForTimeout(3_000);
    expect(suivi.chargements).toBe(1);
    expect(net(await p.locator('[data-attente-page]').innerText())).toBe('SkanFact a été mis à jour : recharge la page, puis réessaie.');
    await p.screenshot({ path: path.join(PHOTOS, 'version-ecrans-3-de-suite.png') });
    // La vraie page revenue, le bouton l'ouvre.
    await p.unroute('**/v10/?e=*');
    await p.locator('#maj-ecran [data-recharger]').click();
    await caisseLa(p);
    expect(await dansLaPage(p)).toEqual({ version, croises: [] });
    expect(suivi).toEqual({ erreurs: [], chargements: 2 });
    await c.close();
  }, 180_000);

  it('sans réseau, l\'écran gardé sert ; celui d\'une autre version n\'a pas pris sa place', async () => {
    const { jeton, ent } = await epicerie();
    const c = await contexte(jeton, { garde: true, sw: true });
    const { p, suivi } = await ouvrir(c, ent);
    await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
    await vers(p, '#/caisse');
    await caisseLa(p);
    const gardee = () => p.evaluate(async () => (await (await caches.match('/v10/caisse.js'))?.text() ?? '').slice(0, 40));
    await expect.poll(gardee, { timeout: 10_000 }).toContain(`!== ${version})`);
    const avant = version;
    // La mise en ligne passe ; la page, rouverte sur l'accueil, est la neuve ; la caisse gardée est celle d'avant.
    publier();
    await vers(p, '#/clients');
    await p.reload();
    await expect.poll(async () => (await dansLaPage(p)).version, { timeout: 20_000 }).toBe(version);
    await p.waitForTimeout(1_000);
    await c.setOffline(true);
    await serveur?.arreter(); serveur = null;
    await vers(p, '#/caisse');
    await caisseLa(p);
    expect(await dansLaPage(p)).toEqual({ version, croises: [[version, avant]] });
    expect(await p.locator('#maj-ecran').count()).toBe(0);
    // Le réseau revenu, la caisse de cette page se garde. Une mise en ligne de plus : la page d'avant ouvre encore la SIENNE, celle
    // qui est gardée (elle dit l'écran qu'elle attend, et le service des écrans le lui rend), sans se recharger ; la neuve n'a pas
    // pris sa place, et sans réseau c'est elle qui s'ouvre.
    serveur = await demarrer({ ...configuration(), port: Number(new URL(adresse).port) });
    await c.setOffline(false);
    await vers(p, '#/clients');
    await p.reload();
    await vers(p, '#/caisse');
    await caisseLa(p);
    await expect.poll(gardee, { timeout: 10_000 }).toContain(`!== ${version})`);
    await vers(p, '#/clients');
    await p.reload();
    await expect.poll(() => p.locator('#view').innerText(), { timeout: 20_000 }).toContain('Café El Walima');
    const mienne = version;
    publier();
    const chargements = suivi.chargements;
    await vers(p, '#/caisse');
    await caisseLa(p);
    expect(await gardee()).toContain(`!== ${mienne})`);
    expect(await dansLaPage(p)).toEqual({ version: mienne, croises: [] });
    expect(await p.locator('#maj-ecran').count()).toBe(0);
    expect(suivi).toEqual({ erreurs: [], chargements });
    await c.close();
  }, 240_000);
});
