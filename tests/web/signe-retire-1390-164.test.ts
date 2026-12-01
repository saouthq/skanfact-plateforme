// (1.390.164, issue 8 DIR-18) Hors d'une fenêtre, un signe moins tapé dans une case de montant ne s'écrit pas : « -12 »
// devenait 12 et seul un message passager le disait. La case reste maintenant marquée en rouge, l'explication au survol,
// jusqu'à ce qu'on y revienne.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
describe('un signe moins retiré se voit sur la case (1.390.164, DIR-18)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-signe-1390-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
    fs.writeFileSync(path.join(PHOTOS, 'signe-1390-164.txt'), '');
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  const personne = async (qui: string) => {
    const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const contexte = async (jeton: string, largeur = 1440, hauteur = 900): Promise<BrowserContext> => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    return cx;
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  it('« -12 » dans une case de comptage : la case reste marquée jusqu\'à ce qu\'on y revienne', async () => {
    const amel = await personne('amel');
    const ent = String((await api('POST', '/entreprises-essai', amel)).corps.id);
    const cx = await contexte(amel);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    // La règle vit au niveau du document, pour toute case de montant d'une page : on lui donne la forme d'une case de
    // comptage (celle de l'inventaire, où le constat a été fait), posée dans la page, hors de toute fenêtre.
    await p.evaluate(() => {
      const td = document.createElement('div');
      td.innerHTML = '<input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" id="essai-compte" aria-label="Compté : essai">';
      document.querySelector('#view')?.appendChild(td);
    });
    const prix = p.locator('#essai-compte');
    await prix.waitFor({ timeout: 10_000 });
    await prix.click();
    await prix.press('Control+a');
    await p.keyboard.type('-12');
    expect(await prix.inputValue()).toBe('12');
    const marquee = () => prix.evaluate((el) => el.classList.contains('champ-faute'));
    // Le message passager parti, la case le dit encore, et son survol dit pourquoi.
    expect(await marquee()).toBe(true);
    expect(await prix.getAttribute('aria-invalid')).toBe('true');
    expect(await prix.getAttribute('title')).toContain('Le signe moins a été retiré');
    await p.keyboard.type('5');
    expect(await marquee()).toBe(true);
    // On y revient (un autre champ, puis la case) et on corrige : la marque s'en va.
    await p.locator('#view h1').first().click();
    expect(await marquee()).toBe(true);
    await prix.click();
    await prix.press('Control+a');
    await p.keyboard.type('120');
    expect(await marquee()).toBe(false);
    expect(await prix.getAttribute('title')).toBeNull();
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« -12 » dans le prix d\'une ligne de devis : la ligne dit « prix négatif » pendant la frappe, sans refuser', async () => {
    const sami = await personne('sami');
    const ent = String((await api('POST', '/entreprises-essai', sami)).corps.id);
    const cx = await contexte(sami);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/devis`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    // Une pièce neuve commence sans ligne : Entrée dans la barre d'ajout en pose une (comme au clavier).
    await p.locator('#ed-ajout, #view input[data-k=label]').first().waitFor({ timeout: 10_000 });
    if (!(await p.locator('#view input[data-k=label]').count())) await p.locator('#ed-ajout').press('Enter');
    const designation = p.locator('#view input[data-k=label]').first();
    await designation.waitFor({ timeout: 10_000 });
    await designation.fill('Pose de carrelage');
    const prix = p.locator('#view input[data-k=unitPrice]').first();
    await prix.click();
    await prix.press('Control+a');
    await p.keyboard.type('-12');
    // L'éditeur garde le signe (une case de nombre l'accepte) ; la ligne le dit, et rien n'est refusé.
    expect(await prix.inputValue()).toMatch(/^-12/);
    const alerte = p.locator('#view .alerte').filter({ hasText: 'prix négatif' });
    await expect.poll(() => alerte.count(), { timeout: 5_000 }).toBe(1);
    expect((await alerte.innerText()).replace(/\s+/g, ' ').trim()).toBe('prix négatif : une remise se met dans la colonne Remise, un remboursement se fait par un avoir');
    // Corrigé, la phrase s'en va.
    await prix.click();
    await prix.press('Control+a');
    await p.keyboard.type('12');
    await expect.poll(() => alerte.count(), { timeout: 5_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
