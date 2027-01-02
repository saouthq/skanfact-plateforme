// Les chiffres du comptoir, à l'écran (1.390.373 ; docs/caisse.md, « Les chiffres du comptoir »). Sami vend deux tickets ; Nadia,
// la propriétaire, lit qui a vendu quoi et à quelle heure. Sami, lui, n'a pas cette page, et le serveur la lui refuse.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les chiffres du comptoir, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-chiffres-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
  const ouvrir = async (jeton: string, ent: string) => {
    // Le navigateur d'un commerçant est à l'heure de Tunis, comme le serveur : entre 23 h et minuit (UTC), un navigateur
    // à l'heure UTC daterait la caisse de la veille (CI rouge du 01/10/2026 sur 6bf2b1b).
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    // L'application de bureau, avec un tiroir branché : on compte ses ouvertures.
    await cx.addInitScript(() => { const w = window as unknown as { __tiroir: number; skanfactBureau: unknown }; w.__tiroir = 0;
      w.skanfactBureau = { imprimante: async () => ({ branchement: 'reseau', hote: '192.0.2.1', port: 9100 }), imprimerTicket: async () => ({ ok: true }), ouvrirTiroir: async () => { w.__tiroir += 1; return { ok: true }; } }; });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    // L'état de la caisse, lu au serveur, se dit dans la barre du haut.
    await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    return { cx, p, erreurs };
  };

  it('Nadia lit les ventes par heure, par caissier et par article ; Sami n\'a pas la page', async () => {
    const email = `nadia-chiffres-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
    ] })).statut).toBe(200);
    const emailSami = `sami-chiffres-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const sami = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami, { jeton: inv })).statut).toBe(200);

    expect((await api('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia, { code: '1357' })).statut).toBe(200);
    const s = await ouvrir(sami, ent);
    expect(await s.p.locator('#cs-tabs [data-tab=chiffres]').count()).toBe(0);
    expect(JSON.stringify((await api('GET', `/entreprises/${ent}/caisse/auteurs?du=2020-01-01&au=2099-01-01`, sami)).corps)).toContain('se lisent par le propriétaire');
    await s.p.locator('#cs-fond').fill('20');
    await s.p.locator('#cs-ouvrir').click();
    await expect.poll(async () => net(await s.p.locator('#cs-ouverte').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    for (const combien of [3, 1]) {
      for (let i = 0; i < combien; i++) await s.p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click();
      await s.p.locator('#cs-encaisser').click();
      await s.p.locator('#cs-valider').click();
      await s.p.locator('#cs-nouvelle').waitFor({ timeout: 10_000 });
      await plusTard(s.p);
      await s.p.locator('#cs-nouvelle').click();
    }
    await s.cx.close();
    expect(s.erreurs).toEqual([]);

    const { cx, p, erreurs } = await ouvrir(nadia, ent);
    await p.locator('#cs-tabs [data-tab=chiffres]').click();
    await expect.poll(async () => net(await p.locator('#cs-par-caissier tbody').innerText().catch(() => '')), { timeout: 10_000 }).toBe('Sami 2 5,136 DT 2,568 DT — —');
    const page = net(await p.locator('#cs-chiffres').innerText());
    expect(page).toContain('Ventes TTC');
    expect(page).toMatch(/Panier moyen 2,568 DT 2 articles par ticket/);
    expect(net(await p.locator('#cs-par-article tbody').innerText())).toBe('Pain de mie 4 5,136 DT');
    expect(await p.locator('.cs-heures > div i').evaluateAll((l) => l.filter((x) => (x as HTMLElement).offsetHeight > 2).length)).toBe(1);
    expect(page).not.toMatch(/NaN|undefined|Infinity/);
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(PHOTOS, 'chiffres-1.png') });
    await p.locator('[data-periode=hier]').click();
    await expect.poll(async () => net(await p.locator('#cs-chiffres').innerText()), { timeout: 5_000 }).toContain('Aucune vente au comptoir');
    await p.locator('[data-periode=jour]').click();
    await p.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { timeout: 5_000 }).toBeLessThanOrEqual(0);
    // Toutes les heures tiennent dans l'écran du téléphone : la plus forte n'est pas cachée à droite.
    expect(await p.locator('.cs-heures').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    // (1.390.383) Une vente à 0 h et une à 23 h : vingt-quatre barres, et la dernière reste dans l'écran.
    await p.evaluate(() => { type T = { issuedTs?: number; date: string }; const w = window as unknown as { __data: { documents: T[] } };
      w.__data.documents.filter((d) => d.issuedTs).slice(0, 2).forEach((d, i) => { d.issuedTs = new Date(Number(d.issuedTs)).setHours(i ? 23 : 0, 10, 0, 0); }); });
    await p.locator('[data-periode=hier]').click();
    await p.locator('[data-periode=jour]').click();
    await expect.poll(() => p.locator('.cs-heures > div').count(), { timeout: 5_000 }).toBe(24);
    expect(await p.locator('.cs-heures').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    // La page peut se redessiner pendant qu'on la mesure : on attend la mesure d'un graphique posé.
    await expect.poll(() => p.locator('.cs-heures').evaluate((e) => ({ dedans: e.getBoundingClientRect().right <= document.documentElement.clientWidth,
      ecrites: [...e.querySelectorAll('span')].filter((s) => s.getBoundingClientRect().width > 0).length })), { timeout: 5_000 }).toEqual({ dedans: true, ecrites: 12 });
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'chiffres-2-telephone.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
