// La molette ne change jamais un nombre (1.390.480 ; constats 91 et 36 de la session des vidéos, 29/12/2026). Sur la case qui a le curseur, le navigateur ajoute ou retire
// un cran à chaque tour de molette : « 45 » jours de délai devenaient 39 en faisant défiler la fiche d'un client, sans un mot, et une quantité ou un prix de facture autant.
// La règle est posée une fois (web/public/plateforme/virgule.js) pour l'application et le Cabinet ; la console a la sienne (tests/web/console-reglages.test.ts).
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jour, monterTelephone, ORDINATEUR, type Artisan } from './outils-telephone.ts';

describe('la molette et les cases de nombre (1.390.480)', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>; let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('molette-480');
    a = await t.artisan([['clients', { id: 'c1', name: 'Atelier Ben Romdhane', phone: '98 123 456' }],
      ['documents', { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: jour(), clientId: 'c1', createdAt: 1, discountRate: 0, withholdingRate: 0, payments: [], lines: [{ label: 'Pose', description: '', qty: 1, unit: 'u', unitPrice: 10, vatRate: 19 }] }]]);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  // On tape, le curseur reste dans la case, et on fait défiler, la souris dessus : dans un sens puis dans l'autre, chaque tour en change la valeur si rien ne le retient.
  // Une case quittée remet son nombre en forme (« 450 » se relit « 450,000 ») : c'est le nombre qui se compare.
  const tourner = async (p: Page, c: Locator, valeur: number) => {
    await c.fill(String(valeur));
    await c.focus();
    await c.hover();
    for (const pas of [120, 120, 120, -120]) { await p.mouse.wheel(0, pas); await p.waitForTimeout(60); }
    return Number(await c.inputValue());
  };

  it('la fiche d\'un client, la quantité et le prix d\'une ligne : ce qui est écrit reste écrit', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1', ORDINATEUR);
    await p.locator('#lines tr[data-i="0"] input[data-k=qty]').waitFor({ timeout: 20_000 });
    expect(await tourner(p, p.locator('#lines tr[data-i="0"] input[data-k=qty]'), 12)).toBe(12);
    expect(await tourner(p, p.locator('#lines tr[data-i="0"] input[data-k=unitPrice]'), 450)).toBe(450);
    await p.locator('#save').click();
    await t.aller(p, '#/clients', /Clients/);
    await p.getByRole('button', { name: /Nouveau client/ }).first().click();
    const fen = p.locator('#modal-root .modal').last(), delai = fen.locator('input[name=paymentTermsDays]');
    await fen.locator('#cf-plus > summary').click();
    await delai.scrollIntoViewIfNeeded();
    expect(await tourner(p, delai, 45)).toBe(45);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('les jours des déclarations : six cases dans une seule fenêtre, où l\'on fait justement défiler', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/compta', ORDINATEUR);
    await p.locator('#c-tabs [data-tab="calendrier"]').click({ timeout: 20_000 });
    await p.locator('#ec-regles [data-ec-geste="regler"]').click({ timeout: 15_000 });
    const jours = p.locator('#modal-root .modal').last().locator('input[type=number]');
    await jours.first().waitFor({ timeout: 10_000 });
    expect(await jours.count()).toBeGreaterThan(3);
    for (let i = 0; i < 3; i++) expect(await tourner(p, jours.nth(i), 17)).toBe(17);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('au Cabinet aussi : le jour de la relance et ceux des déclarations', async () => {
    const cab = await t.comptable(a, false);
    const cx = await t.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    // Sans un seul écouteur de molette dans la page, certains navigateurs font défiler sans rien demander à la case : l'essai en pose un, comme la page de n'importe
    // quel jour (une fenêtre, un tableau), pour que ce soit bien la règle du Cabinet qui tienne le nombre.
    await cx.addInitScript(() => { addEventListener('wheel', () => undefined, { passive: false }); });
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/reglages/echeances`);
    await t.plusTard(p);
    const relance = p.locator('#c-day');
    if (!await relance.isVisible().catch(() => false)) await p.evaluate(() => { location.hash = '#/reglages'; });
    await relance.waitFor({ timeout: 20_000 });
    expect(await tourner(p, relance, 12)).toBe(12);
    expect(await tourner(p, p.locator('#c-tvaday'), 20)).toBe(20);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
