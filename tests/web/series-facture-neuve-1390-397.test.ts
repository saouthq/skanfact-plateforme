// Les numéros de série choisis sur une facture jamais rouverte (1.390.397 ; signalé par Skander le 23/12/2026), à la souris :
//   - « Attribuer » laisse sur la facture en cours, à son adresse, avec son numéro choisi ; avant, une facture neuve et vide ;
//   - sans client, on le dit avant de choisir, et aucun numéro n'est pris ;
//   - tant qu'elle est en brouillon, l'accueil ne parle pas d'écart avec le stock ; supprimée, elle rend son numéro.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les numéros de série d\'une facture neuve, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-series-'));
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const titre = (p: Page) => p.locator('#view h1').first().innerText().then(net);
  it('Inès choisit le numéro d\'un portable sur une facture neuve, et reste dessus', async () => {
    const email = `ines-series-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Samia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Informatique Ben Yedder' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const numero = (n: string) => ({ collection: 'serials', cle: n, rang: 0, revision: null, contenu: { id: n, itemId: 'pc', serial: n, inDate: '2026-12-01', status: 'stock', outDocId: '', outDate: '', clientId: '', warrantyMonths: 0 } });
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Lycée Ibn Rachiq', address: 'Avenue Habib Bourguiba, Ezzahra' } },
      { collection: 'clients', cle: 'c2', rang: 0, revision: null, contenu: { id: 'c2', name: 'Clinique El Yosr' } }, // le seul client d'un dossier est déjà pris
      { collection: 'catalog', cle: 'pc', rang: 0, revision: null, contenu: { id: 'pc', label: 'Ordinateur portable', unit: 'unité', unitPrice: 2150, vatRate: 19, tracked: true, serialized: true, warrantyMonths: 12,
        initialQty: 2, initialCost: 1700, initialDate: '2026-12-01' } },
      numero('PC-7F31'), numero('PC-7F32'),
    ] });
    expect(ecrit.statut, JSON.stringify(ecrit.corps)).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const series = async () => net(await p.locator('#lines .ed-series').first().innerText().catch(() => ''));
    const adresse = () => p.evaluate(() => location.hash);
    const vue = async () => net(await p.locator('#view').innerText());
    const auServeur = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps);
    const etatDesNumeros = async () => JSON.stringify(await auServeur()).split('PC-7F3').length; // le numéro est bien lu
    const ecart = async () => { await p.evaluate(() => { location.hash = '#/dashboard'; }); await expect.poll(() => p.locator('#view h1').count(), { timeout: 10_000 }).toBeGreaterThan(0); await p.waitForTimeout(500); return /ne collent pas au stock/.test(await vue()); };

    // Une facture neuve, l'article d'abord : sans client, choisir le numéro dit ce qui manque et ne prend rien.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/facture`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Nouvelle facture/);
    await plusTard(p);
    await p.locator('#ed-ajout').fill('Ordinateur');
    await p.locator('[data-aj]').filter({ hasText: 'Ordinateur portable' }).first().click();
    await expect.poll(series, { timeout: 10_000 }).toMatch(/0 choisi sur 1 Choisir celui qui manque/);
    await p.getByRole('button', { name: 'Choisir celui qui manque…', exact: true }).click();
    await expect.poll(() => p.locator('body').innerText(), { timeout: 5_000 }).toContain('Choisis un client');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);

    // Le client choisi, puis le numéro tout de suite : la page reste sur CETTE facture.
    await p.locator('#ed-pq-q').fill('Lycée');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    await p.getByRole('button', { name: 'Choisir celui qui manque…', exact: true }).click();
    await p.locator('#modal-root [data-pick="PC-7F31"]').check();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-1-choix.png') });
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(adresse, { timeout: 10_000 }).toMatch(/^#\/doc\/(?!new)[\w-]+$/);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/1 choisi sur 1 PC-7F31 Changer…/);
    expect(await vue()).toContain('Lycée Ibn Rachiq');
    expect(await vue()).not.toContain('t\'attend en brouillon');
    await p.waitForTimeout(800);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-2-facture.png') });
    const facture = await adresse();

    // Elle est au serveur avec son numéro : la page rechargée la montre telle quelle.
    await p.waitForTimeout(1_500);
    await p.reload();
    await expect.poll(series, { timeout: 20_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    expect(await adresse()).toBe(facture);
    expect(await etatDesNumeros()).toBeGreaterThan(2);
    await plusTard(p);

    // Une quantité changée puis « Choisir » dans la foulée : la page garde le changement.
    // La garde automatique (1,5 s après la dernière frappe) n'a pas encore eu lieu : on la retient le temps du geste.
    await p.evaluate(() => { const st = window.setTimeout; window.setTimeout = ((f: () => void, d?: number) => st(f, d === 1500 ? 600_000 : d)) as unknown as typeof window.setTimeout; });
    await p.locator('#lines [data-k=qty]').first().fill('2');
    await p.getByRole('button', { name: /^Choisir/ }).first().click();
    await expect.poll(async () => net(await p.locator('#sa-body').innerText()), { timeout: 5_000 }).toContain('2 unités sur ce document');
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(series, { timeout: 10_000 }).toMatch(/2 choisis sur 2/);
    expect(await adresse()).toBe(facture);

    // En brouillon, rien n'est sorti : l'accueil et la page Stock ne parlent pas d'écart.
    expect(await ecart()).toBe(false);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-3-accueil.png') });

    // Supprimé, le brouillon rend ses numéros : toujours aucun écart, et ils se proposent de nouveau.
    await p.evaluate((h) => { location.hash = h; }, facture);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/2 choisis sur 2/);
    await plusTard(p);
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /^Supprimer le brouillon/ }).click();
    await p.locator('#modal-root').getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect.poll(adresse, { timeout: 10_000 }).not.toBe(facture);
    expect(await ecart()).toBe(false);
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.locator('#st-tabs button[data-tab="series"]').click({ timeout: 15_000 });
    await expect.poll(async () => (net(await p.locator('#st-body').innerText()).match(/En stock/g) ?? []).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    expect(net(await p.locator('#st-body table').innerText())).not.toContain('Chez le client');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
