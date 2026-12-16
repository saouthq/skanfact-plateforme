// La revue des captures du 16/12/2026 (1.390.309), à la souris :
//   - « Que fais-tu ? » sans métier : le refus se lit juste au-dessus de « Continuer », et rien ne bouge sous la souris (ni la
//     page, qui défilait toute seule, ni le bouton) ;
//   - la carte « Bienvenue dans SkanFact » ne revient pas dans un autre navigateur : la réponse se garde dans l'entreprise ;
//   - « Protège ton compte » ne propose pas le SMS quand SkanFact n'en envoie pas.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Courriel } from '../../serveur/courriel.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('la revue des captures du 16/12/2026', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  // Le même, sans relais d'e-mails : rien n'y protège un nouvel appareil hors du mot de passe (0081).
  let sansCourriel: Awaited<ReturnType<typeof demarrer>>;
  const partis: Courriel[] = [];
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-premiers-pas-'));
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 },
      { courriel: { envoyer: async (m) => { partis.push(m); } } });
    sansCourriel = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await sansCourriel?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const codeRecu = (email: string) => /(\d{6})$/.exec(partis.filter((m) => m.a === email).at(-1)?.objet ?? '')?.[1] ?? '';
  // Une personne inscrite ; ce serveur envoie des e-mails : son adresse se vérifie par le code reçu.
  async function personne(nom: string) {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const defi = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.defi);
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi, code: codeRecu(email) })).corps.jeton);
    return { email, jeton };
  }
  async function page(jeton: string, largeur = 1440, hauteur = 900) {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    return { p, erreurs };
  }
  const panneau = (p: Page) => p.locator('#view .premiers-pas');
  const ligne = (p: Page, titre: string) => panneau(p).locator('.pp-list li').filter({ has: p.locator('.pp-txt strong', { hasText: titre }) });

  it('le refus du métier ne fait rien bouger ; la carte de bienvenue ne revient pas ailleurs ; pas de SMS proposé', async () => {
    const { jeton } = await personne('ines');
    const { p, erreurs } = await page(jeton, 1366, 640);
    await p.goto(serveur.adresse);
    await p.getByRole('button', { name: 'Créer mon entreprise', exact: true }).first().click();
    await p.locator('label.field').filter({ hasText: 'Raison sociale' }).locator('input').fill('Quatre Points');
    await p.locator('form').getByRole('button', { name: /Créer mon entreprise/ }).click();
    await p.waitForURL(/\/v10\/\?e=[0-9a-f-]{36}/, { timeout: 15_000 });
    const as = p.locator('#setup.as');
    await as.locator('h1').filter({ hasText: 'Où te joindre' }).waitFor({ timeout: 15_000 });
    await as.locator('#as-tel').fill('55 123 456');
    await as.locator('#as-suite').click();
    await as.locator('h1').filter({ hasText: 'Que fais-tu' }).waitFor();
    // On descend au bas des métiers (un écran de 640 px de haut), puis « Continuer » sans en choisir.
    await p.mouse.wheel(0, 2000);
    await expect.poll(() => p.evaluate(() => document.querySelector('#setup')?.scrollTop ?? 0)).toBeGreaterThan(100);
    const defile = () => p.evaluate(() => document.querySelector('#setup')?.scrollTop ?? 0);
    const avant = await defile();
    const b = await as.locator('#as-suite').boundingBox();
    if (!b) throw new Error('« Continuer » n\'est pas à l\'écran');
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const refus = as.locator('#as-refus-metier');
    await refus.waitFor();
    expect(net(await refus.innerText())).toContain('Choisis ton métier');
    await p.waitForTimeout(600);
    expect(await defile()).toBe(avant);
    expect(await as.locator('#as-suite').boundingBox()).toEqual(b);
    // Le refus se lit à l'écran, juste au-dessus du bouton.
    const r = await refus.boundingBox();
    if (!r) throw new Error('le refus n\'est pas à l\'écran');
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height).toBeLessThanOrEqual(b.y);
    await as.locator('.as-tuile').filter({ hasText: 'Conseil, formation et services' }).click();
    expect(await refus.isVisible()).toBe(false);
    await as.locator('#as-suite').click();
    // Le premier « Continuer » amène le catalogue à l'écran s'il n'y est pas ; le second continue.
    if (!(await as.locator('h1').filter({ hasText: 'Factures-tu la TVA' }).waitFor({ timeout: 2500 }).then(() => true, () => false))) await as.locator('#as-suite').click();
    await as.locator('h1').filter({ hasText: 'Factures-tu la TVA' }).waitFor();
    await as.locator('#as-suite').click();
    await as.locator('h1').filter({ hasText: 'De quoi as-tu besoin' }).waitFor();
    await as.locator('#as-suite').click();
    await as.waitFor({ state: 'detached' });
    await panneau(p).waitFor({ timeout: 15_000 });
    // Ce serveur envoie des e-mails mais pas de SMS : l'étape ne propose que ce qui s'ouvre vraiment.
    const code = ligne(p, 'Protège ton compte');
    expect(net(await code.innerText())).toContain('Ton code de connexion, par e-mail ou dans une application, en plus du mot de passe');
    expect(net(await code.innerText())).not.toContain('SMS');
    expect(await p.locator('.pp-acc-intro').count()).toBe(0);
    const url = p.url();
    // Un autre navigateur (le téléphone, un autre ordinateur) : la porte a été vue, la carte ne revient pas.
    const { p: q, erreurs: eq } = await page(jeton);
    await q.goto(url);
    await panneau(q).waitFor({ timeout: 20_000 });
    await q.waitForTimeout(1500);
    expect(await q.locator('.pp-acc-intro').count()).toBe(0);
    expect([...erreurs, ...eq]).toEqual([]);
    await p.context().close();
    await q.context().close();
  }, 180_000);
});
