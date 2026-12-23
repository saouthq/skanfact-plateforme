// « Fais-moi 600 tout rond » (1.390.397, M58 ; docs/facture-details.md) : Mongi tape le total convenu, SkanFact trouve la remise. La
// fenêtre dit le total que la pièce fera vraiment ; quand la TVA saute un millime, le plus proche, et ce que devient l'écart à
// l'encaissement. La pièce émise, imprimée et payée dit la même chose ; au téléphone, un devis dit ce que la facture y ajoute.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.397 : le total voulu', () => {
  const a = atelier('total-voulu-1390-397');
  const lotfi: Obj = { id: 'c-lot', name: 'Lotfi', currency: 'DT', matricule: '1472583B/A/M/000' };
  const caisse: Obj = { id: 'caisse', kind: 'caisse', name: 'Caisse', opening: 0, currency: 'DT' };
  const piece = (id: string, type: string, prix: number[], plus: Obj = {}): Obj => ({ id, type, number: '', status: 'brouillon', date: jourDe(-2), dueDate: jourDe(28), clientId: 'c-lot', subject: 'Embrayage', reference: '',
    lines: prix.map((unitPrice, i) => ({ label: ['Embrayage', 'Main-d\'œuvre'][i], description: '', qty: 1, unit: '', unitPrice, vatRate: 19 })), discountRate: 0, applyStamp: type === 'facture', withholdingRate: 0, currency: 'DT', exchangeRate: '',
    regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], createdAt: Date.now(), ...plus });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const nombre = (x: unknown) => (x && typeof x === 'object' ? Number((x as Obj)['~n']) : x);
  const lu = async (p: Page, s: string) => net(await p.locator(s).innerText());
  const demander = async (p: Page, total: string) => { await p.locator('#ed-voulu').click(); await fenetre(p).locator('[name=total]').fill(total); };

  it('à l\'ordinateur : 600 tout rond, enregistré, émis, imprimé ; un pour cent tapé le remplace, « Annuler » le rend', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent, objet } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi', matricule: '1234567A/A/M/000' }, objets: [['accounts', caisse], ['clients', lotfi], ['documents', piece('f1', 'facture', [300, 230])]] });
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1');
    await p.locator('#ed-voulu').waitFor({ timeout: 15_000 });
    expect(await lu(p, '#totals .ed-net')).toContain('631,700');

    // Rien de tapé, trop, trop peu : la fenêtre le dit, et le bouton ne pose rien.
    await p.locator('#ed-voulu').click();
    expect(await lu(p, '#tv-dit')).toBe('Aujourd\'hui, la facture fait 631,700 DT.');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => net(await fenetre(p).innerText())).toContain('Écris le total convenu avec ton client.');
    await fenetre(p).locator('[name=total]').fill('700');
    expect(await lu(p, '#tv-dit')).toBe('Sans remise, la facture fait 631,700 DT Une remise ne fait que baisser le total : pour monter, change le prix d\'une ligne.');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => net(await fenetre(p).innerText())).toContain('Le total voulu dépasse celui de la pièce sans remise (631,700 DT).');
    await fenetre(p).locator('[name=total]').fill('0,5');
    expect(await lu(p, '#tv-dit')).toBe('C\'est trop bas Remisée en entier, la pièce fait encore 1,000 DT.');

    await fenetre(p).locator('[name=total]').fill('600');
    expect(await lu(p, '#tv-dit')).toBe('Une remise de 26,639 DT, soit 5,0262 % La facture fera 600,000 DT, timbre compris.');
    expect(net(await fenetre(p).locator('#ok').innerText())).toBe('Prendre 600,000 DT');
    await photo('fenetre');
    await fenetre(p).locator('[name=total]').press('Enter');
    await expect.poll(() => lu(p, '#totals .ed-net')).toContain('600,000');
    expect(await lu(p, '#totals .ed-tot')).toMatch(/Remise, soit 5,0262 % − 26,639/);
    expect(await p.locator('#ed-remise').inputValue()).toBe('5,0262');
    await photo('editeur');

    // Un pour cent tapé remplace le montant ; « Annuler » rend le total convenu (deux gestes que moins de 700 ms séparent n'en
    // font qu'un pour lui).
    await p.waitForTimeout(1_200);
    await p.locator('#ed-remise').fill('10');
    await expect.poll(() => lu(p, '#totals .ed-tot')).toMatch(/Remise 10 % − 53,000/);
    await p.waitForTimeout(1_200);
    await p.locator('#ed-annuler').click();
    await expect.poll(() => lu(p, '#totals .ed-net')).toContain('600,000');
    expect(await p.locator('#ed-remise').inputValue()).toBe('5,0262');

    // Émise au total convenu ; la pièce imprimée dit la remise en montant, sans pour cent à rallonge.
    await p.locator('#ed-geste #issue').click();
    await p.locator('#modal-root #em-titre').waitFor();
    for (const c of await p.locator('#modal-root [data-apres]').all()) if (await c.isChecked()) await c.uncheck();
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await objet('documents', 'f1'))?.contenu.number, { timeout: 20_000 }).toMatch(/^FAC-/);
    const f = (await objet('documents', 'f1'))?.contenu as Obj;
    expect([nombre(f.discountRate), nombre(f.discountAmount), nombre(f.discountOn)]).toEqual([0, 26.639, 530]);
    const papier = async () => net(await p.frameLocator('#preview').locator('body').innerText());
    await expect.poll(papier, { timeout: 15_000 }).toMatch(/REMISE − 26,639/i);
    expect(await papier()).not.toContain('5,0262');
    expect(await p.locator('#ed-voulu').count()).toBe(0);
    await photo('emise');
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('651 ne tombe pas juste : la fenêtre donne 650,999 et dit ce que devient le millime ; l\'encaissement le solde', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent, objet, emettre } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi], ['documents', piece('f2', 'facture', [600])]] });
    const { p, photo, aller, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f2');
    await p.locator('#ed-voulu').waitFor({ timeout: 15_000 });
    await demander(p, '651');
    expect(await lu(p, '#tv-dit')).toBe('651,000 DT ne tombe pas juste avec la TVA Le plus proche est 650,999 DT, avec une remise de 53,782 DT. Le millime d\'écart se solde à l\'encaissement.');
    expect(net(await fenetre(p).locator('#ok').innerText())).toBe('Prendre 650,999 DT');
    await photo('ne-tombe-pas-juste');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => lu(p, '#totals .ed-net')).toContain('650,999');
    await p.locator('#ed-geste #save, #ed-geste [data-enregistrer], #save').first().click();
    await expect.poll(async () => nombre((await objet('documents', 'f2'))?.contenu.discountAmount), { timeout: 15_000 }).toBe(53.782);
    // La phrase tient : le client donne 651, la facture est payée.
    await emettre('f2', '650.999');
    await aller('#/clients'); await p.reload(); await aller('#/doc/f2');
    await p.locator('#pay').click({ timeout: 15_000 });
    await fenetre(p).locator('[name=amount]').fill('651');
    expect(net(await fenetre(p).locator('#pf-ecart').innerText())).toMatch(/^Garder les 0,001 DT donnés en trop/);
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => net(await p.locator('#ed-geste').innerText()), { timeout: 15_000 }).toContain('Réglée : plus rien n\'est dû.');
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('au téléphone, un devis : ce que la facture y ajoute se dit avant, et la facture tirée du devis garde la remise', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent, lire } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi], ['documents', piece('d1', 'devis', [530], { number: 'DEV-2026-001' })],
      ['documents', piece('d2', 'devis', [530], { number: 'DEV-2026-002', status: 'accepté' })], ['documents', piece('f3', 'facture', [530], { fromQuoteId: 'd2', fromQuoteNumber: 'DEV-2026-002' })]] });
    const { p, photo, aller, erreurs } = await a.ouvrir(jeton, ent, '#/doc/d1', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const bouton = p.locator('#ed-voulu');
    await bouton.waitFor({ timeout: 15_000 });
    await bouton.scrollIntoViewIfNeeded();
    expect((await bouton.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await photo('telephone-devis');
    await demander(p, '600');
    expect(await lu(p, '#tv-dit')).toBe('Une remise de 25,798 DT, soit 4,8675 % Le devis fera 600,000 DT. Sur la facture, ton client paiera 601,000 DT, avec le timbre (1,000 DT).');
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await photo('telephone-fenetre');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => lu(p, '#totals .ed-net')).toContain('600,000');
    await p.locator('#save').first().click();
    await expect.poll(async () => nombre((await lire()).find((o) => o.cle === 'd1')?.contenu.discountAmount), { timeout: 15_000 }).toBe(25.798);
    // Un devis déjà facturé ne se renégocie plus : sa facture ne bougerait pas.
    await aller('#/doc/d2');
    await expect.poll(() => lu(p, '#totals .ed-net')).toContain('630,700');
    expect(await bouton.count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
