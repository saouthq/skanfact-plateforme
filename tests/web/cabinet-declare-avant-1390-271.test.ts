// (1.390.271, essai « Cabinet » n° 8) Sonia reprend un dossier en cours d'année : « Depuis janvier » (le bilan demande
// l'année entière) mettait janvier à septembre « pas encore déclarés » en rouge, alors que le comptable d'avant les avait
// déposés. La question du début de mission demande jusqu'où il a déclaré ; ces mois se saisissent, sans retard.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('(1.390.271) un dossier repris : ce que le comptable d\'avant a déjà déclaré', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-avant-'));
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
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  it('« Depuis janvier » demande jusqu\'où le comptable d\'avant a déclaré : ces mois se saisissent, sans retard', async () => {
    const associe = await personne('Sonia');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Mejri' })).corps.id);
    const erreurs: string[] = [];
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2026-11-15T10:00:00+01:00'));
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const plusTard = async () => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click(); };
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossiers`);
    await p.locator('#new-d').waitFor({ timeout: 30_000 });
    await plusTard();
    await p.locator('#new-d').click();
    await p.locator('#f-name').fill('Auto-école Najah');
    await p.getByRole('button', { name: 'Créer le dossier', exact: true }).click();
    const q = p.locator('.modal').filter({ hasText: 'À partir de quand tiens-tu Auto-école Najah ?' });
    await q.waitFor({ timeout: 20_000 });
    expect(await q.locator('#dm-avant-l').isVisible()).toBe(false);
    await q.locator('[data-dm="2026-01"]').click();
    // Le dernier mois fini (octobre) se déclare ce mois-ci, par toi : la question s'arrête à septembre. (1.390.385) Elle
    // attend sa réponse : rien n'est coché d'office, et le bouton le dit.
    expect(await q.locator('#dm-avant-l').isVisible()).toBe(true);
    expect(await q.locator('#dm-avant').inputValue()).toBe('?');
    expect(net(await q.locator('#ok').innerText())).toBe('Dis ce qui est déjà déclaré');
    expect(await q.locator('#ok').isDisabled()).toBe(true);
    await q.locator('#dm-avant').selectOption('2026-09');
    expect((await q.locator('#dm-avant option').allInnerTexts()).map(net)).toEqual(['À choisir…', 'Rien : je dépose ces mois moi-même', 'septembre 2026', 'août 2026', 'juillet 2026', 'juin 2026', 'mai 2026', 'avril 2026', 'mars 2026', 'février 2026', 'janvier 2026']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declare-avant-1.png') });
    expect(net(await q.locator('#ok').innerText())).toBe('Commencer en janvier 2026');
    await q.locator('#ok').click();
    await q.waitFor({ state: 'detached', timeout: 20_000 });
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 })
      .toBe('Auto-école Najah : ta mission commence en janvier 2026. Rien n\'est compté avant. Déclaré par le comptable d\'avant jusqu\'à septembre 2026 : ces mois se saisissent, sans retard.');
    const fiches = (await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { contenu: Record<string, unknown> }[];
    expect(fiches.map((f) => [f.contenu.from, f.contenu.declareAvant])).toEqual([['2026-01', '2026-09']]);
    // La fiche du dossier : aucun mois « échu pas encore déclaré » (janvier à septembre l'étaient ; octobre se dépose le 28).
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 30_000 }).toMatch(/Auto-école Najah[\s\S]*(déposée|déclaration)|(déposée|déclaration)[\s\S]*Auto-école Najah/);
    const tb = net(await p.locator('#view').innerText());
    expect(tb).not.toMatch(/mois échus? pas encore déclarés?/);
    // La fiche du dossier : aucun mois « en retard », octobre se dépose d'ici le 28/11.
    expect(tb).toMatch(/mission depuis janvier 2026 Octobre à déposer d'ici le 28\/11/);
    expect(tb).not.toMatch(/en retard/);
    // (revue du 23/12) Ces neuf mois ne crient plus « à saisir » : déclarés avant toi, à saisir pour le bilan, en gris.
    expect((await p.locator('#page-fd .fd-m.av').allInnerTexts()).map((t) => net(t).toLowerCase())).toEqual(['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.'].map((m) => `${m} déclaré avant toi à saisir pour le bilan`));
    expect(await p.locator('#page-fd .fd-m.pc').count()).toBe(1);
    const fiche0 = await p.evaluate(() => location.hash);
    // Au tableau de bord : leurs cases sont grises, et le dossier doit UN mois au cabinet, pas six.
    await p.evaluate(() => { location.hash = '#/production'; });
    await p.locator('#tb-grille').waitFor({ timeout: 20_000 });
    expect(await p.locator('#tb-grille tbody .prod-avant').count()).toBe(5);
    expect(await p.locator('#tb-grille tbody .prod-saisi').count()).toBe(1);
    expect(net(await p.locator('#tb-grille tbody .tb-seg-n').innerText())).toBe('0/1');
    expect(net(await p.locator('#tb-grille tfoot').innerText())).toMatch(/0 % 0 sur 1 mois/);
    expect(net(await p.locator('.tb-leg').innerText())).toContain('déclaré avant toi, à saisir pour le bilan');
    await p.locator('#tb-grille [data-tb-case="2026-09"]').click();
    await expect.poll(() => p.locator('#tb-fiche .tb-cnt').innerText().catch(() => '')).toBe('déclaré avant toi, à saisir pour le bilan');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declare-avant-tableau.png') });
    await p.evaluate((h) => { location.hash = h; }, fiche0);
    await p.locator('#fd-hon').waitFor({ timeout: 20_000 });
    // La fiche du dossier garde la date, et se corrige : le comptable d'avant s'était arrêté en juin.
    await p.locator('#fd-hon').click();
    const fiche = p.locator('.modal').filter({ has: p.locator('#f-avant') });
    await fiche.waitFor({ timeout: 10_000 });
    expect(await fiche.locator('#f-avant').inputValue()).toBe('09/2026');
    await fiche.locator('#f-avant').fill('06/2026');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declare-avant-2.png') });
    await fiche.locator('#ok').click();
    await fiche.waitFor({ state: 'detached', timeout: 20_000 });
    await expect.poll(async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { contenu: Record<string, unknown> }[])
      .map((f) => f.contenu.declareAvant), { timeout: 10_000 }).toEqual(['2026-06']);
    // Juillet, août et septembre redeviennent dus : en retard le 15 novembre.
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toMatch(/Juillet, août et septembre en retard/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
});
