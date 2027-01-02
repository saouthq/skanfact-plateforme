// (constat 173, 02/01/2027) « Comptabilité », cliqué dans un dossier du Cabinet : la page s'ouvre sous le titre de l'écran demandé dès le premier dessin. Elle écrivait celui d'avant
// (« Livre-journal ») tout le temps de la lecture du livre, et on croyait s'être trompé de page.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monterTelephone, net } from './outils-telephone.ts';

describe('le titre d\'une page du Cabinet pendant qu\'elle se lit', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('titre-demande'); }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  it('« Comptabilité » dit « Saisie » tout de suite ; un autre dossier, l\'écran qu\'on lui demande, jamais celui du précédent', async () => {
    const a = await t.artisan([['clients', { id: 'c1', name: 'École Ibn Khaldoun' }]]), cab = await t.comptable(a, true);
    const autre = String((await t.api('POST', `/cabinets/${cab.cabinet}/dossiers`, cab.jeton, { raisonSociale: 'Atelier Deux' })).entreprise);
    const cx = await t.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p: Page = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${a.ent}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);

    // Le livre se lit quand on ouvre la vanne : ce que la page dit avant se regarde à loisir.
    let lire = () => {}, vanne = new Promise<void>((r) => { lire = r; });
    await p.route(/\/v1\/entreprises\/[^/]+\/compta\//, async (r) => { await vanne; await r.continue().catch(() => undefined); });
    const dit = async () => [net(await p.locator('#cp-titre').innerText()), net(await p.locator('#cp-fil').innerText()), await p.locator('#c-livres .empty').innerText().catch(() => '')];
    await p.locator('.barre-menu a, nav a, a').filter({ hasText: /^Comptabilité$/ }).first().click();
    await p.locator('#cp-titre').waitFor({ timeout: 15_000 });
    expect(await dit()).toEqual(['Saisie', 'Comptabilité › Saisir', 'Lecture de la comptabilité…']);
    lire();
    await expect.poll(() => p.locator('#c-livres .empty').filter({ hasText: 'Lecture' }).count(), { timeout: 15_000 }).toBe(0);
    expect((await dit()).slice(0, 2)).toEqual(['Saisie', 'Comptabilité › Saisir']);

    vanne = new Promise<void>((r) => { lire = r; });
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${autre}/comptabilite/balance`);
    await expect.poll(async () => (await dit().catch(() => ['']))[0], { timeout: 15_000 }).toBe('Balance');
    expect(await dit()).toEqual(['Balance', 'Comptabilité › Consulter', 'Lecture de la comptabilité…']);
    lire();
    await expect.poll(() => p.locator('#c-livres .empty').filter({ hasText: 'Lecture' }).count(), { timeout: 15_000 }).toBe(0);

    // « Ouvrir sa comptabilité » ne nomme pas d'écran : le premier dossier rouvre sur le sien, pas sur celui du second.
    vanne = new Promise<void>((r) => { lire = r; });
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${a.ent}/comptabilite`);
    await expect.poll(async () => (await dit().catch(() => ['', '', '']))[2], { timeout: 15_000 }).toBe('Lecture de la comptabilité…');
    expect(await dit()).toEqual(['Saisie', 'Comptabilité › Saisir', 'Lecture de la comptabilité…']);
    lire();
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
