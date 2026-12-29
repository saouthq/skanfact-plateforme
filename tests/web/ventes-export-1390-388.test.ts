// Vendre à l'étranger, à l'écran (1.390.388) : la ville et le pays d'un client s'impriment (Y1), une pièce en anglais dit
// ses unités, son slogan et son pied en anglais (Y8). Les règles se vérifient au moteur (adresse-imprimee-1390-388,
// piece-en-anglais-1390-388) ; ici, ce qu'on tape et ce qu'on voit.

import type { Page } from 'playwright-core';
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

  const nordwind: Obj = { id: 'c-nw', name: 'Nordwind Studio GmbH', city: 'Berlin', country: 'Allemagne', currency: 'EUR' };
  const carthage: Obj = { id: 'c-car', name: 'Carthage Textile', matricule: '1472583B/A/M/000', city: 'Tunis' };
  const total = (p: Page) => async () => net(await p.locator('#totals').innerText().catch(() => ''));
  const avant = (p: Page) => async () => net(await p.locator('#ed-avant').innerText().catch(() => ''));
  const deviseDe = async (p: Page) => { await p.locator('[data-etq=devise]').click(); return p.locator('.pop, .bulle, [role=dialog]').filter({ has: p.locator('[data-cur]') }).last(); };

  it('(Y10) un devis en euros passe en vente à l\'exportation, et sa facture comme son acompte le restent', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, lire } = await a.entreprise(jeton, { objets: [['clients', nordwind], ['documents', piece('d1', { lang: 'fr' })]] });
    const { p, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/doc/d1');
    // 2 420,00 × 1,19 = 2 879,80 : la question se pose sur le devis, avant que le client l'accepte.
    await expect.poll(avant(p), { timeout: 15_000 }).toContain('Devis en EUR avec de la TVA : une vente à l\'exportation n\'en porte pas (tu peux l\'envoyer quand même)');
    await p.locator('#ed-avant [data-avant=export]').click();
    await expect.poll(total(p)).toContain('Total du devis TTC 2 420,00 EUR');
    expect(await toast()).toBe('Vente à l\'exportation : sans TVA. La mention s\'imprime sur le devis, et la facture la reprendra.');
    // Un devis n'a pas de timbre : rien à en dire. Et la facture qui en viendra fera le même montant : plus d'encadré « + timbre ».
    expect(await total(p)()).not.toMatch(/timbre/i);
    expect(await avant(p)()).toContain('La facture fera 2 420,00 EUR à payer');
    await expect.poll(async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => ''))).toContain('Vente à l\'exportation : exonérée de TVA');
    await photo('y10-devis');
    await p.locator('#save').click();
    await expect.poll(async () => (await lire()).find((o) => o.cle === 'd1')?.contenu.export).toBe(true);
    // Un acompte de 40 % : 968,00 €, sans timbre ni TVA ; il resterait 1 452,00 €.
    await p.locator('#bill-btn').click();
    await p.locator('#deposit').click();
    const fen = p.locator('#modal-root .modal').last();
    await fen.locator('[data-acp="40"]').click();
    await expect.poll(async () => [net(await fen.locator('#dp-acompte').innerText()), net(await fen.locator('#dp-solde').innerText())]).toEqual(['968,00 EUR', '1 452,00 EUR']);
    await fen.getByRole('button', { name: 'Annuler', exact: true }).click();
    await p.getByRole('button', { name: 'Abandonner la saisie', exact: true }).click();
    // La facture entière : la même vente à l'exportation, au même prix.
    if (!await p.locator('#convert').isVisible()) await p.locator('#bill-btn').click();
    await p.locator('#convert').click();
    await expect.poll(total(p), { timeout: 15_000 }).toMatch(/Timbre fiscal · exonéré à l'export — .*Net à payer 2 420,00/);
    // La page la montre avant que le serveur l'ait : on attend qu'elle y soit.
    const ecrite = async () => (await lire()).filter((o) => o.collection === 'documents' && o.contenu.type === 'facture').map((o) => { const f = o.contenu as Obj; return [f.export, f.lines.map((l: Obj) => Number(l.vatRate))]; });
    await expect.poll(ecrite, { timeout: 15_000 }).toEqual([[true, [0]]]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(Y10) un acompte déjà facturé avec sa TVA garde le devis comme il est, et l\'écran dit pourquoi', async () => {
    const { jeton } = await a.personne('youssef');
    const e = await a.entreprise(jeton, { objets: [['clients', nordwind], ['documents', piece('d3', { lang: 'fr', number: 'DEV-2026-003', lines: [ligne('Refonte', 2000)] })],
      ['documents', piece('f3', { type: 'facture', number: '', lang: 'fr', applyStamp: true, deposit: { percent: 40, quoteId: 'd3', quoteNumber: 'DEV-2026-003' }, lines: [ligne('Acompte de 40 %', 800)] })]] });
    // 800 × 1,19 = 952,00 ; + 1 DT de timbre à 3,4 = 0,29 €.
    const numero = await e.emettre('f3', '952.29');
    const { p, photo, erreurs } = await a.ouvrir(jeton, e.ent, '#/doc/d3');
    await expect.poll(total(p), { timeout: 15_000 }).toContain('Total du devis TTC 2 380,00 EUR');
    // Le solde rend la TVA de l'acompte : 2 380,00 − 952,00 + 0,29.
    await expect.poll(total(p)).toContain('Le client paiera 1 428,29');
    expect(await avant(p)()).not.toContain('exportation');
    const bulle = await deviseDe(p);
    await expect.poll(async () => net(await bulle.locator('#pop-export-non').innerText().catch(() => ''))).toBe(`L'acompte ${numero} est facturé avec sa TVA : pour passer le reste en vente à l'exportation, annule-le d'abord par un avoir.`);
    expect(await p.locator('#pop-export').count()).toBe(0);
    await photo('y10-acompte');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(Y10) un client d\'ici, ou la case décochée, rend la TVA ; un avoir et un contrat gardent l\'exportation', async () => {
    const { jeton } = await a.personne('youssef');
    const e = await a.entreprise(jeton, { objets: [['clients', nordwind], ['clients', carthage], ['documents', piece('d4', { lang: 'fr', export: true, lines: [ligne('Refonte', 2000, { vatRate: 0 })] })],
      ['documents', piece('f5', { type: 'facture', number: '', lang: 'en', applyStamp: true, export: true, lines: [ligne('Brand site', 1000, { vatRate: 0 })] })]] });
    await e.emettre('f5', '1000.00');
    const { p, photo, erreurs, toast, aller } = await a.ouvrir(jeton, e.ent, '#/doc/d4');
    // Décocher : la TVA revient ; recocher : elle repart.
    await expect.poll(total(p), { timeout: 15_000 }).toContain('Total du devis TTC 2 000,00 EUR');
    await deviseDe(p);
    await p.locator('#pop-export').uncheck();
    await expect.poll(total(p)).toContain('Total du devis TTC 2 380,00 EUR');
    await p.keyboard.press('Escape');
    await p.locator('#ed-avant [data-avant=export]').click();
    await expect.poll(total(p)).toContain('Total du devis TTC 2 000,00 EUR');
    // Le devis passe à un client de Tunis : en dinars, avec sa TVA, sans mention, et l'écran le dit.
    await p.locator('#cl-changer').click();
    await p.locator('#ed-pq-q').fill('Carthage');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    await expect.poll(total(p)).toContain('Total du devis TTC 2 380,000 DT');
    expect(await toast()).toContain('Ce n\'est plus une vente à l\'exportation : ses lignes reprennent leur TVA.');
    await expect.poll(async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => ''))).toContain('2 380,000');
    expect(net(await p.frameLocator('#preview').locator('body').innerText())).not.toContain('exportation');
    await photo('y10-client-de-tunis');
    await p.locator('#save').click();
    await expect.poll(async () => (await e.lire()).find((o) => o.cle === 'd4')?.contenu.currency).toBe('DT');

    // L'avoir de la facture d'export porte la même mention, et le contrat qu'on en tire refait la même vente.
    await aller('#/doc/new/avoir/f5');
    await expect.poll(async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => '')), { timeout: 15_000 }).toContain('Export sale: exempt from VAT');
    expect(await total(p)()).toMatch(/Montant de l'avoir 1 000,00/);
    const q = await a.ouvrir(jeton, e.ent, '#/doc/f5');
    await q.p.locator('#more-btn').click();
    await q.p.getByRole('menuitem', { name: /^Rendre récurrente/ }).or(q.p.getByRole('button', { name: /^Rendre récurrente/ })).first().click();
    await expect.poll(() => q.p.locator('#rf-export input').isChecked().catch(() => false), { timeout: 15_000 }).toBe(true);
    expect([...erreurs, ...q.erreurs]).toEqual([]);
  }, 180_000);
});
