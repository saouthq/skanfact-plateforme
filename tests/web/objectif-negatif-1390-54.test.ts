// (1.390.54, issue 16 GEST-18) « -5 » tapé au clavier dans l'objectif de chiffre d'affaires : un message passager,
// puis un objectif de 5 DT enregistré. Le signe moins tapé se refuse, sur la case, et rien n'est enregistré.
// 1.323.0 — Les Statistiques jusqu'au comptable, jouées par la Boulangerie El Amen (Monastir) : Amel livre l'hôtel et le
// restaurant, vend au comptoir, revend son vieux four depuis sa fiche et achète un four neuf. « Vendu HT » est le chiffre
// d'affaires que le Cabinet lit dans les livres (les comptes 70) ; la revente est dite à part, sa TVA reste collectée ; le four
// neuf est un achat, mais au bilan. Le comptable, dans le dossier, lit le même chiffre.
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
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
describe('un objectif négatif se refuse (1.390.54, GEST-18)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-objectif-1390-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
    fs.writeFileSync(path.join(PHOTOS, 'objectif-1390-54.txt'), '');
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
  it('« -5 » tapé dans l\'objectif est refusé sur la case, et l\'objectif ne change pas', async () => {
    const amel = await personne('amel');
    const ent = String((await api('POST', '/entreprises-essai', amel)).corps.id);
    const cx = await contexte(amel);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stats`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    const avant = await p.evaluate(() => (window as unknown as { __data?: { company: { revenueTarget?: number } } }).__data?.company.revenueTarget ?? null);
    await p.locator('#s-goal').click();
    const champ = p.locator('#gf [name="target"]');
    await champ.click();
    await champ.press('Control+a');
    await p.keyboard.type('-5');
    // Le signe reste écrit dans la case : la fenêtre le refuse, sur la case, et ne ferme pas.
    expect(await champ.inputValue()).toBe('-5');
    await p.locator('.modal #ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 5_000 }).toContain('Ce nombre ne peut pas être négatif');
    expect(await p.locator('.modal #gf').count()).toBe(1);
    const lu = () => p.evaluate(() => (window as unknown as { __data?: { company: { revenueTarget?: number } } }).__data?.company.revenueTarget ?? null);
    expect(await lu()).toBe(avant);
    // Retapée (tout sélectionné, sans vider d'abord), la case s'enregistre.
    await champ.press('Control+a');
    await p.keyboard.type('120000');
    await p.locator('.modal #ok').click();
    await expect.poll(lu, { timeout: 5_000 }).toBe(120000);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
