// Les photos des articles sur les tuiles de la caisse (1.390.370 ; docs/caisse.md, « Les photos »). Nadia choisit la photo du
// pain dans sa fiche ; réduite sur son poste, elle remplace les initiales de la tuile, chez elle et chez Sami, le caissier. Une
// fiche qui désignerait un autre fichier du dossier ne le montre pas à la caisse.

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

describe('les photos des articles, à la caisse', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-photos-'));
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
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    // L'état de la caisse, lu au serveur, se dit dans la barre du haut.
    await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    return { cx, p, erreurs };
  };

  it('la photo choisie dans la fiche remplace les initiales de la tuile, chez la patronne et chez le caissier', async () => {
    const email = `nadia-photos-${Date.now()}@exemple.tn`;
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
      { collection: 'catalog', cle: 'livre', rang: 1, revision: null, contenu: { id: 'livre', label: 'Livraison à domicile', unit: '', unitPrice: { '~n': '4' }, vatRate: 7, icone: 'camion' } },
    ] })).statut).toBe(200);
    const emailSami = `sami-photos-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const sami = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami, { jeton: inv })).statut).toBe(200);

    const { cx, p, erreurs } = await ouvrir(nadia, ent);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await plusTard(p);
    await p.locator('tr', { hasText: 'Pain de mie' }).first().click();
    await p.locator('#modal-root #cat-photo').waitFor({ timeout: 10_000 });
    // Une photo de téléphone (1 600 × 900) : rouge au centre, bleue sur les bords, que le carré doit couper.
    const image = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const x = c.getContext('2d') as CanvasRenderingContext2D;
      x.fillStyle = '#00f'; x.fillRect(0, 0, 1600, 900); x.fillStyle = '#d22'; x.fillRect(350, 0, 900, 900); return (c.toDataURL('image/png').split(',')[1] ?? ''); }), 'base64');
    const choisir = async (name: string, buffer: Buffer) => { const [f] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#modal-root #cat-photo').click()]); await f.setFiles({ name, mimeType: 'image/png', buffer }); };
    await choisir('abime.png', Buffer.from('pas une image'));
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 5_000 }).toContain('ne se lit pas comme une photo');
    await choisir('pain.png', image);
    await expect.poll(() => p.locator('#modal-root #cat-photo-vue img').count(), { timeout: 10_000 }).toBe(1);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'photo-1-fiche.png') });
    await p.locator('#modal-root').getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const article = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, nadia)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[]).find((o) => o.collection === 'catalog' && o.cle === 'pain');
    await expect.poll(async () => typeof (await article())?.contenu.photo, { timeout: 10_000 }).toBe('string');
    await cx.close();
    expect(erreurs).toEqual([]);

    // Chez Sami, caissier : la tuile porte la photo, réduite à 240 points et recadrée au centre.
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, sami, { fond: '20' })).statut).toBe(200);
    const s = await ouvrir(sami, ent);
    const tuile = s.p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' });
    await expect.poll(() => tuile.locator('.ct-pastille img').count(), { timeout: 10_000 }).toBe(1);
    expect(await tuile.locator('img').evaluate(async (el) => { const i = el as HTMLImageElement; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const x = c.getContext('2d') as CanvasRenderingContext2D; x.drawImage(i, 0, 0); const d = x.getImageData(4, 120, 1, 1).data; return [i.naturalWidth, i.naturalHeight, (d[0] ?? 0) > 150 && (d[2] ?? 0) < 100]; })).toEqual([240, 240, true]);
    // (1.390.482) Un service n'a pas de photo : son icône.
    await expect.poll(() => s.p.locator('#cs-articles .cs-art', { hasText: 'Livraison à domicile' }).locator('.ct-pastille svg').count(), { timeout: 10_000 }).toBe(1);
    await s.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'photo-2-tuile.png') });
    await s.cx.close();
    expect(s.erreurs).toEqual([]);

    // La fiche désignant un autre fichier du dossier (un justificatif) : la caisse ne le montre pas.
    const autre = String((await api('POST', `/entreprises/${ent}/pieces-jointes`, nadia, { nom: 'bulletin.png', contenu: image.toString('base64') })).corps.file);
    const a = await article();
    const photos = async () => ((await api('GET', `/entreprises/${ent}/catalogue/photos?articles=pain`, sami)).corps.photos as unknown[]).length;
    expect(await photos()).toBe(1);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [{ collection: 'catalog', cle: 'pain', rang: 0, revision: a?.revision, contenu: { ...a?.contenu, photo: autre } }] })).statut).toBe(200);
    expect(await photos()).toBe(0);
  }, 180_000);
});
