// (1.390.449) Le bouton « Retour » d'un téléphone, sur la feuille d'une ligne, garde ce qui vient d'être tapé : il le jetait sans un mot,
// quand toucher à côté de la feuille le gardait. Et « Le taux de change manque » porte le geste qui y mène.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { choisirClient, IPHONE, ligneLibre, monterTelephone, net, ORDINATEUR, photo, taper, type Artisan } from './outils-telephone.ts';

// Un doigt n'appuie sur « Retour » qu'une fois la fenêtre dessinée : le cran de l'historique se pose à ce dessin-là, et une machine
// chargée le faisait attendre (l'essai quittait la page avant lui, 30/12/2026).
const dessine = (p: Page) => p.evaluate(() => new Promise<void>((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); }));
const retour = async (p: Page) => { await dessine(p); await p.goBack({ waitUntil: 'commit' }); await p.waitForTimeout(200); };
const ici = (p: Page) => p.evaluate(() => location.hash);

describe('la feuille d\'une ligne, et le taux de change qui manque', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('retour-ligne-449');
    a = await t.artisan([['clients', { id: 'c-1', name: 'Hôtel du Lac', address: 'Tunis' }], ['suppliers', { id: 's-1', name: 'Ningbo Trading', currency: 'USD' }]]);
    await t.societe(a, { setupDone: true });
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  it('une facture : « Retour » ferme la feuille et garde le prix tapé ; un nom vidé se dit, et la feuille reste', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE);
    await p.evaluate(() => { location.hash = '#/doc/new/facture'; });
    await p.locator('#ed-pq-q').waitFor();
    await t.plusTard(p);
    await choisirClient(p, 'Hôtel');
    await ligneLibre(p, 'Pose du chauffe-eau');
    const feuille = p.locator('.t-feuille'), ligne = p.locator('#ed-tel-l .t-l').first();
    await taper(feuille.locator('[data-tf="unitPrice"]'), '500');
    await retour(p);
    expect([await ici(p), await feuille.count()]).toEqual(['#/doc/new/facture', 0]);
    expect(net(await ligne.locator('.m').first().innerText())).toBe('500,000');
    // Sans désignation, la ligne ne se garde pas : le message le dit, et rien de ce qui est tapé ne se perd.
    await ligne.tap();
    await feuille.locator('[data-tf-nom]').fill('');
    await feuille.locator('[data-tf="unitPrice"]').fill('650');
    await retour(p);
    expect([await ici(p), await feuille.count(), await feuille.locator('[data-tf="unitPrice"]').inputValue()]).toEqual(['#/doc/new/facture', 1, '650,000']);
    expect(net(await p.locator('#toast').innerText())).toContain('Écris ce que tu factures');
    await feuille.locator('[data-tf-nom]').fill('Pose');
    await retour(p);
    await expect.poll(async () => net(await ligne.innerText())).toContain('650,000');
    expect([await ici(p), await feuille.count()]).toEqual(['#/doc/new/facture', 0]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un achat : « Retour » garde la ligne ; rien de tapé, elle se ferme sans un mot', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achats', IPHONE);
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    await p.locator('#ac-main').tap();
    await t.plusTard(p);
    const feuille = p.locator('.t-feuille'), ligne = p.locator('#ac-tel-l [data-ac-l="0"]');
    await ligne.tap();
    await feuille.waitFor();
    await retour(p);
    expect([await ici(p), await feuille.count(), net(await ligne.innerText()).includes('Ce que tu as acheté')]).toEqual(['#/achat/new', 0, true]);
    await ligne.tap();
    await taper(feuille.locator('[data-tf-nom]'), 'Transport au port');
    await feuille.locator('[data-tf="unitPrice"]').fill('80');
    await retour(p);
    expect([await ici(p), await feuille.count()]).toEqual(['#/achat/new', 0]);
    expect(net(await ligne.innerText())).toMatch(/Transport au port.*80,000/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« Le saisir » : la case du taux, curseur dedans, sur un achat, une commande et une facture', async () => {
    const actif = (p: Page) => p.evaluate(() => { const x = document.activeElement as HTMLInputElement; const b = x.getBoundingClientRect(); return `${x.name} ${b.top >= 0 && b.bottom <= innerHeight ? 'à l\'écran' : 'dehors'}`; });
    const manque = async (p: Page, ou: string) => {
      await expect.poll(async () => net(await p.locator(ou).innerText()), { timeout: 20_000 }).toContain('Le taux de change manque');
      await p.locator(`${ou} [data-avant=taux]`).click();
    };
    const achat = await t.ouvrir(a, '#/achat/new', ORDINATEUR);
    await achat.p.locator('#ac-main').click();
    await achat.p.locator('#ac-puce-dev select[name=currency]').selectOption('USD');
    await manque(achat.p, '#ac-avant');
    expect(await actif(achat.p)).toBe('exchangeRate à l\'écran');
    await photo(achat.p, '449-achat-taux');
    // Le taux tapé, le point se coche et son bouton s'en va.
    await achat.p.keyboard.type('3,1');
    await expect.poll(async () => net(await achat.p.locator('#ac-avant').innerText())).toContain('Le taux de change est saisi : 1 USD = 3,1 DT');
    expect(await achat.p.locator('#ac-avant [data-avant=taux]').count()).toBe(0);
    await achat.cx.close();

    const commande = await t.ouvrir(a, '#/commandef/new', ORDINATEUR);
    await commande.p.locator('#cf-head [name=currency]').selectOption('EUR');
    await manque(commande.p, '#cf-avant');
    expect(await actif(commande.p)).toBe('exchangeRate à l\'écran');
    await commande.cx.close();

    // Sur une facture, la case est dans la bulle « Devise » : le bouton l'ouvre.
    const facture = await t.ouvrir(a, '#/doc/new/facture', ORDINATEUR), p = facture.p;
    await p.locator('#ed-pq-q').fill('Hôtel');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    await p.locator('[data-etq=devise]').click();
    await p.locator('.ed-pop [data-cur=EUR]').click();
    await p.locator('.ed-pop [name=exchangeRate], .ed-pop input').first().waitFor();
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('.ed-pop').count()).toBe(0);
    await manque(p, '.ed-avant');
    await p.locator('.ed-pop').waitFor();
    expect(net(await p.locator('.ed-pop').innerText())).toContain('Devise de la facture');
    await photo(p, '449-facture-taux');
    expect([...achat.erreurs, ...commande.erreurs, ...facture.erreurs]).toEqual([]);
    await facture.cx.close();
  }, 120_000);
});
