// La marchandise n'entre pas au stock dans un mois clôturé (1.390.422 ; docs/commandes-fournisseurs.md C3). Une réception
// validée date l'entrée au stock : datée d'une période déjà remise au comptable, elle changeait la valeur du stock de ce
// mois sans que rien ne le dise.
//   - valider dit pourquoi non, et rend le curseur à la date ; changée, la réception se valide ;
//   - une réception validée avant la clôture ne s'annule plus : l'écran dit le geste qui corrige sans toucher au passé.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

describe('une réception et la période clôturée', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const ligne = { itemId: 'jus', label: 'Jus d\'orange 1 L', qty: 24, unit: 'bouteille', unitPrice: 5, vatRate: 19 };
  const recue = (id: string, plus: Record<string, unknown>): [string, Record<string, unknown>] => ['receptions', { id, number: '', status: 'brouillon', supplierId: 'f1', date: jour(-40), currency: 'DT', notes: '', createdAt: 5, lines: [ligne], ...plus }];
  beforeAll(async () => {
    t = await monterTelephone('reception-cloturee');
    a = await t.artisan([['suppliers', { id: 'f1', name: 'Grossiste de Sousse' }],
      ['catalog', { id: 'jus', label: 'Jus d\'orange 1 L', unit: 'bouteille', unitPrice: 10, vatRate: 19, tracked: true, code: '' }],
      recue('ouverte', {}), recue('faite', { status: 'validée', number: `BR-${jour(-40).slice(0, 4)}-001`, createdAt: 4 })]);
  }, 120_000);
  afterAll(async () => { await t?.fermer(); });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').innerText().then(net, () => '');
  const clore = (p: Page) => p.evaluate((jusque) => { (window as unknown as { __data: { closedUntil: string } }).__data.closedUntil = jusque; }, jour(-20));
  const etat = (p: Page, id: string) => p.evaluate((x) => (window as unknown as { __data: { receptions: { id: string; status: string }[] } }).__data.receptions.find((r) => r.id === x)?.status, id);

  it('valider dit pourquoi non et rend le curseur à la date ; datée d\'un jour ouvert, elle entre au stock', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/reception/ouverte', ORDINATEUR);
    await p.locator('#rec-valider').waitFor();
    await clore(p);
    await p.locator('#rec-valider').click();
    await expect.poll(() => fenetre(p)).toContain('Cette réception porte la date du');
    expect(await fenetre(p)).toContain('date-le d\'un jour encore ouvert');
    expect(await etat(p, 'ouverte')).toBe('brouillon');
    await photo(p, 'reception-cloturee-1');
    await p.locator('#chg-date').click();
    // Le curseur est dans la date, tout sélectionné : il n'y a qu'à taper la bonne.
    expect(await p.evaluate(() => !!document.activeElement?.closest('#rec-head .datefield'))).toBe(true);
    await p.keyboard.type(jour(0).split('-').reverse().join('/'));
    await p.keyboard.press('Tab');
    await p.locator('#rec-valider').click();
    await expect.poll(() => etat(p, 'ouverte')).toBe('validée');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('validée avant la clôture, elle ne s\'annule plus : l\'écran dit le mouvement de stock qui corrige', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/reception/faite', ORDINATEUR);
    await p.locator('#more-btn').click();
    await clore(p);
    await p.locator('#rec-annuler').click();
    await expect.poll(() => fenetre(p)).toContain('Cette réception porte la date du');
    expect(await fenetre(p)).toContain('sors la marchandise par un mouvement de stock daté d\'aujourd\'hui');
    expect(await etat(p, 'faite')).toBe('validée');
    await photo(p, 'reception-cloturee-2');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);
});
