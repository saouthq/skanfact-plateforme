// Vendre à l'étranger, à l'écran (1.390.388) : la ville et le pays d'un client s'impriment (Y1), une pièce en anglais dit
// ses unités, son slogan et son pied en anglais (Y8). Les règles se vérifient au moteur (adresse-imprimee-1390-388,
// piece-en-anglais-1390-388) ; ici, ce qu'on tape et ce qu'on voit.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.388 : vendre à l\'étranger', () => {
  const a = atelier('ventes-export-1390-388');
  const ligne = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, description: '', qty: 1, unit: '', unitPrice: prix, vatRate: 19, ...plus });
  const piece = (id: string, plus: Obj = {}): Obj => ({ id, type: 'devis', number: 'DEV-2026-001', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c-nw', subject: 'Brand site', lines: [ligne('Landing page', 2420, { unit: 'forfait' })],
    discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'EUR', exchangeRate: 3.4, regimeTva: 'reel', calcul: 2, lang: 'en', payments: [], ...plus });

  it('(Y1, Y8) la ville et le pays tapés sur la fiche s\'impriment, le slogan et le pied anglais aussi', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, objet } = await a.entreprise(jeton, { societe: { tagline: 'Sites et identités', footer: 'Merci de votre confiance' },
      objets: [['clients', { id: 'c-nw', name: 'Nordwind Studio GmbH', address: 'Oranienstraße 12', currency: 'EUR', lang: 'en' }], ['documents', piece('d1')]] });
    const { p, vue, aller, photo, erreurs } = await a.ouvrir(jeton, ent, '#/client/c-nw');
    await p.locator('[data-modifier]').first().click();
    await p.locator('#cf input[name=city]').fill('10969 Berlin');
    await p.locator('#cf input[name=country]').fill('Germany');
    // L'adresse à gauche, la ville puis le pays à droite : trois cases qui se lisent ensemble, à la même hauteur.
    const boites = await p.locator('#cf').evaluate((f) => ['address', 'city', 'country'].map((n) => { const r = (f.querySelector(`[name=${n}]`) as HTMLElement).getBoundingClientRect(); return { haut: Math.round(r.top), bas: Math.round(r.bottom), gauche: Math.round(r.left) }; }));
    expect(Math.abs((boites[0]?.haut ?? 0) - (boites[1]?.haut ?? 99))).toBeLessThanOrEqual(2);
    expect(Math.abs((boites[0]?.bas ?? 0) - (boites[2]?.bas ?? 99))).toBeLessThanOrEqual(2);
    expect(boites[1]?.gauche).toBe(boites[2]?.gauche);
    await photo('fiche');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => net(await p.locator('.cf-droite, .cf-dl').first().innerText())).toContain('Oranienstraße 12 10969 Berlin Germany');
    await expect.poll(async () => ((await objet('clients', 'c-nw'))?.contenu as Obj | undefined)?.country, { timeout: 15_000 }).toBe('Germany');

    // Ses pièces : l'adresse entière, l'unité et le code du dinar en anglais ; le slogan reste français tant qu'il n'a pas d'anglais.
    await aller('#/doc/d1');
    const feuille = async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => ''));
    await expect.poll(feuille, { timeout: 15_000 }).toContain('Oranienstraße 12 10969 Berlin Germany');
    expect(await feuille()).toContain('1 flat fee');
    expect(await feuille()).toContain('1 EUR = 3.400 TND');
    expect(await feuille()).toContain('Sites et identités');
    await photo('devis-anglais');

    // Les réglages : « J'ai des clients étrangers » montre le slogan et le pied à écrire en anglais, et l'aperçu les lit.
    await aller('#/parametres/modele');
    await p.locator('#rg-etrangers, [data-rg-etrangers]').first().waitFor({ timeout: 15_000 });
    const etrangers = p.locator('[data-rg-etrangers]').first();
    if (!await p.locator('#rg-textes-en').isVisible()) await etrangers.click();
    await p.locator('input[name=taglineEn]').fill('Websites and identities');
    await p.locator('textarea[name=footerEn]').fill('Thank you for your trust');
    await p.locator('#rg-textes-en').scrollIntoViewIfNeeded();
    await photo('textes-anglais');
    await p.locator('#save-bar .btn-primary').click();
    await expect.poll(async () => ((await objet('_racine', 'company'))?.contenu as Obj | undefined)?.footerEn, { timeout: 15_000 }).toBe('Thank you for your trust');
    await aller('#/doc/d1');
    await expect.poll(feuille, { timeout: 15_000 }).toContain('Websites and identities');
    expect(await feuille()).toContain('Thank you for your trust');
    expect(await feuille()).not.toMatch(/Sites et identités|Merci/);
    expect(await vue()).toContain('Nordwind Studio GmbH');
    expect(erreurs).toEqual([]);

    // Au téléphone, la fiche tient en une colonne et rien ne déborde.
    const tel = await a.ouvrir(jeton, ent, '#/client/c-nw', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await tel.p.locator('[data-modifier]').first().click();
    await tel.p.locator('#cf input[name=country]').scrollIntoViewIfNeeded();
    expect(await tel.p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await tel.photo('fiche-telephone');
    expect(tel.erreurs).toEqual([]);
  }, 180_000);
});
