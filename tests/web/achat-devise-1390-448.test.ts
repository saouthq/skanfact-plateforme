// Une facture d'achat en dollars tapée à la main (1.390.448) : tant que la fiche du fournisseur ne disait pas sa devise, chaque ligne
// naissait à 19 %, et l'écran demandait la TVA « pour la récupérer » sur une pièce de l'étranger qui n'en porte pas.

import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, net, type Obj } from './atelier-ventes.ts';

describe('1.390.448 : un achat en dollars, tapé à la main', () => {
  const a = atelier('achat-devise-1390-448');
  const OBJETS: [string, Obj][] = [
    ['suppliers', { id: 's-ning', name: 'Ningbo Trading' }],
    ['suppliers', { id: 's-sfax', name: 'Quincaillerie de Sfax', matricule: '1234567L/A/M/000' }],
    ['catalog', { id: 'poulie', label: 'Poulie 80', unit: 'u', unitPrice: 40, vatRate: 7, tracked: true }],
  ];
  const taux = (p: Page, lignes: string) => p.locator(`${lignes} select[data-k=vatRate]`).evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value));
  const choisir = async (p: Page, ou: string, quoi: string) => {
    await p.locator(`${ou} .combo-btn`).first().click();
    await p.locator(`${ou} .combo-q`).fill(quoi);
    await p.locator(`${ou} .combo-list [role=option]`).first().click();
  };

  it('la facture : 0 % proposé en dollars, 19 % en dinars, et un taux tapé reste', async () => {
    const { jeton } = await a.personne('walid');
    const { ent } = await a.entreprise(jeton, { objets: OBJETS });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/new');
    await p.locator('#ac-main').click({ timeout: 30_000 });
    const lignes = () => taux(p, '#b-lines'), devise = p.locator('#ac-puce-dev select[name=currency]'), aide = async () => net(await p.locator('#b-lignes-hint').innerText());
    await expect.poll(lignes, { timeout: 20_000 }).toEqual(['19']);
    expect(await aide()).toContain('son taux de TVA');
    await devise.selectOption('USD');
    await expect.poll(lignes).toEqual(['0']);
    expect(await aide()).toBe('Saisis au moins le total hors taxes. Une pièce de l\'étranger ne porte pas de TVA tunisienne : laisse 0 %.');
    // Le fournisseur, choisi après : sa fiche ne dit pas sa devise, la pièce si.
    await choisir(p, '[data-combo=supplierId]', 'Ningbo');
    await p.locator('#add-line').click();
    await choisir(p, '#b-cat', 'Poulie');
    await expect.poll(lignes).toEqual(['0', '0', '0']);
    await photo('facture-en-dollars');
    // Revenue en dinars, chaque ligne reprend son taux : l'ordinaire, et celui de l'article.
    await devise.selectOption('DT');
    await expect.poll(async () => (await lignes()).sort()).toEqual(['19', '19', '7']);
    expect(await aide()).toContain('son taux de TVA');
    // Un taux tapé sur une ligne remplie reste, et « Avant d'enregistrer » le signale.
    const premiere = p.locator('#b-lines tr[data-i]').first();
    await premiere.locator('input[data-k=label]').fill('Transitaire au port');
    await premiere.locator('input[data-k=unitPrice]').fill('100');
    await devise.selectOption('USD');
    await expect.poll(async () => net(await p.locator('#ac-avant').innerText())).toContain('TVA sur 1 ligne : un fournisseur à l\'étranger n\'en facture pas');
    expect((await lignes()).filter((x) => x !== '0')).toHaveLength(1);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une société d\'ici qui facture en euros garde sa TVA, et rien ne la dit de trop', async () => {
    const { jeton } = await a.personne('walid');
    const { ent } = await a.entreprise(jeton, { objets: OBJETS });
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/achat/new');
    await p.locator('#ac-main').click({ timeout: 30_000 });
    await choisir(p, '[data-combo=supplierId]', 'Quincaillerie');
    await p.locator('#ac-puce-dev select[name=currency]').selectOption('EUR');
    await p.locator('#add-line').click();
    await expect.poll(() => taux(p, '#b-lines'), { timeout: 20_000 }).toEqual(['19', '19']);
    const premiere = p.locator('#b-lines tr[data-i]').first();
    await premiere.locator('input[data-k=label]').fill('Visserie inox');
    await premiere.locator('input[data-k=unitPrice]').fill('100');
    const avant = async () => net(await p.locator('#ac-avant').innerText());
    await expect.poll(avant).toContain('Chaque ligne a sa TVA');
    expect(await avant()).not.toContain('à l\'étranger');
    expect(net(await p.locator('#b-lignes-hint').innerText())).toContain('son taux de TVA');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la commande : 0 % en dollars, avant et après le choix du fournisseur', async () => {
    const { jeton } = await a.personne('walid');
    const { ent } = await a.entreprise(jeton, { objets: OBJETS });
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/commandef/new');
    const lignes = () => taux(p, '#cf-lines'), devise = p.locator('#cf-head [name=currency]');
    await expect.poll(lignes, { timeout: 30_000 }).toEqual(['19']);
    await devise.selectOption('USD');
    await expect.poll(lignes).toEqual(['0']);
    await choisir(p, '[data-combo=supplierId]', 'Ningbo');
    expect(await devise.inputValue()).toBe('USD');
    await p.locator('#cf-add').click();
    await choisir(p, '#cf-cat', 'Poulie');
    await expect.poll(async () => (await lignes()).every((x) => x === '0')).toBe(true);
    expect((await lignes()).length).toBeGreaterThan(1);
    await devise.selectOption('DT');
    await expect.poll(async () => [...new Set(await lignes())].sort()).toEqual(['19', '7']);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
