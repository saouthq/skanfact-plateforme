// 1.390.389 — Le délai CHOISI dans la case « Échéance » se retient (essai du plombier, M14 ; docs/facture-details.md) : la
// facture n'en gardait que la date. « À réception », puis une date corrigée : l'échéance restait 25 jours en arrière.
//   - « À réception » et « 30 jours fin de mois » suivent la date de la pièce ; une date précise ne bouge jamais ;
//   - un brouillon rouvert suit le délai que sa case affiche ; un client « fin de mois » donne une échéance qui suit ;
//   - un délai choisi, ou une date tapée, avant le client reste après lui, même si sa fiche en a un autre.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { choisirClient, IPHONE, monterTelephone, net, ORDINATEUR, taper } from './outils-telephone.ts';

describe('l\'échéance choisie suit la date de la facture', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('echeance'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const clients: Array<[string, Record<string, unknown>]> = [
    ['clients', { id: 'c-hotel', name: 'Hôtel Les Jasmins', address: 'Hammamet', paymentTermsDays: 60 }],
    ['clients', { id: 'c-mairie', name: 'Mairie de Mégrine', address: 'Mégrine', paymentTermsDays: 45, paymentTermsEom: true }],
    ['clients', { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous' }],
  ];
  const lignes = [{ label: 'Dépannage', description: '', qty: 1, unit: 'h', unitPrice: 25, vatRate: 19 }];
  const echeance = (p: Page) => p.locator('#ed-ech').innerText().then(net);
  const dater = async (p: Page, fr: string) => { const d = p.locator('#f-head .datefield:has(input[name=date]) .d-txt'); await d.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(fr); await p.keyboard.press('Tab'); };
  const changer = async (p: Page) => { const b = p.locator('#cl-changer'); await b.evaluate((e) => e.scrollIntoView({ block: 'center' })); await b.tap(); };
  const delai = async (p: Page, cle: string) => { await p.locator('#ed-ech').click(); await p.locator(`[data-dl="${cle}"]`).click(); };

  it('« À réception » et « fin de mois » suivent la date ; une date précise ne bouge pas', async () => {
    const a = await t.artisan(clients);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/facture', IPHONE);
    await choisirClient(p, 'Jasmins');
    await p.locator('#ed-ech').tap();
    await p.locator('[data-dl="reception"]').tap();
    await dater(p, '12/03/2026');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à réception · 12/03/2026');
    expect(net(await p.locator('#toast').innerText())).toContain('Échéance recalculée au 12/03/2026 : à réception, le jour même de la date');
    // Fin de mois : un 31 janvier plus 30 jours tombe en mars ; une addition dirait le 2 mars.
    await delai(p, '30fm');
    await dater(p, '31/01/2026');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toContain('31/03/2026');
    // Une date précise, convenue avec le client : la facture redatée ne la touche pas.
    await p.locator('#ed-ech').click();
    // (dates.js : une date s'écrit JJ/MM/AAAA, dans une bulle aussi)
    await p.locator('#pop-date').click(); await p.keyboard.press('Control+A'); await p.keyboard.type('20/04/2026'); await p.keyboard.press('Tab');
    await expect.poll(() => p.locator('.ed-pop').count(), { timeout: 5_000 }).toBe(0);
    await dater(p, '10/02/2026');
    await p.waitForTimeout(400);
    expect(await echeance(p)).toContain('20/04/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un brouillon rouvert suit le délai qu\'il affiche, et la fiche « fin de mois » donne une échéance qui suit', async () => {
    const piece = (id: string, clientId: string, date: string, dueDate: string): [string, Record<string, unknown>] => ['documents', { id, type: 'facture', number: '', status: 'brouillon', date, dueDate, clientId, createdAt: 1, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: lignes }];
    const a = await t.artisan([...clients, piece('b15', 'c-rafika', '2026-03-10', '2026-03-25'), piece('b17', 'c-rafika', '2026-03-10', '2026-03-27')]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/b15', ORDINATEUR);
    expect(await echeance(p)).toBe('à 15 jours · 25/03/2026');
    await dater(p, '01/04/2026');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 15 jours · 16/04/2026');
    // 17 jours : aucun délai de la liste, donc une date convenue. Elle ne suit pas.
    await t.aller(p, '#/doc/b17', /facture/i);
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toContain('27/03/2026');
    await dater(p, '05/03/2026');
    await p.waitForTimeout(400);
    expect(await echeance(p)).toContain('27/03/2026');
    // La mairie règle « 45 jours fin de mois ».
    await t.aller(p, '#/doc/new/facture', /^Nouvelle facture/);
    await p.locator('#ed-pq-q').fill('Mégrine');
    await p.locator('#ed-pq-liste [data-cl]').first().click();
    await dater(p, '10/01/2026');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 45 jours fin de mois · 28/02/2026');
    await dater(p, '20/01/2026');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 45 jours fin de mois · 31/03/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.391) Du 5 décembre, « 30 » et « 45 jours fin de mois » tombent tous deux le 31 janvier.
  it('« 45 jours fin de mois » reste 45 : dans la case tout de suite, et sur la facture rouverte', async () => {
    const a = await t.artisan([...clients, ['documents', { id: 'b45', type: 'facture', number: '', status: 'brouillon', date: '2026-12-05', dueDate: '2026-12-12', clientId: 'c-rafika', createdAt: 1, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: lignes }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/b45', IPHONE);
    await delai(p, '45fm');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 45 jours fin de mois · 31/01/2027');
    await p.locator('#save').evaluate((b) => { (b as HTMLButtonElement).click(); });
    await expect.poll(async () => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { cle: string; contenu: { dueDate?: string } }[]).find((o) => o.cle === 'b45')?.contenu.dueDate, { timeout: 15_000 }).toBe('2027-01-31');
    await t.aller(p, '#/clients', /Clients/);
    await t.aller(p, '#/doc/b45', /facture/i);
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 45 jours fin de mois · 31/01/2027');
    await dater(p, '20/01/2027');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 45 jours fin de mois · 31/03/2027');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un délai choisi reste quand on change de client, même si sa fiche en a un autre', async () => {
    const a = await t.artisan(clients);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/facture', IPHONE);
    await choisirClient(p, 'Rafika');
    await dater(p, '10/03/2026');
    await delai(p, '15');
    await changer(p);
    await choisirClient(p, 'Jasmins');
    await p.waitForTimeout(400);
    expect(await echeance(p)).toBe('à 15 jours · 25/03/2026');
    await dater(p, '01/04/2026');
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à 15 jours · 16/04/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le client de passage paie sur place : le délai choisi pour un autre lui cède', async () => {
    const a = await t.artisan(clients);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/facture', IPHONE);
    await choisirClient(p, 'Rafika');
    await dater(p, '10/03/2026');
    await delai(p, '60');
    await changer(p);
    await taper(p.locator('#ed-pq-q'), 'Slim');
    await p.locator('#ed-pq-passage').tap();
    await expect.poll(() => echeance(p), { timeout: 5_000 }).toBe('à réception · 10/03/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
