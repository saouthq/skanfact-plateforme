// (1.390.445) Le fournisseur d'un importateur facture en dollars, puis en euros : sa fiche, la liste et l'achat le savent, sans rien régler.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.445 : un fournisseur qui facture en deux monnaies', () => {
  const a = atelier('fournisseur-devises-1390-445');
  const achat = (id: string, number: string, supplierId: string, currency: string, exchangeRate: number, prix: number): [string, Obj] => ['purchases', { id, kind: 'facture', number, date: jourDe(-10), dueDate: jourDe(40), supplierId, currency, exchangeRate, category: '', fees: 0, withholdingRate: 0, tvaRecuperable: true, createdAt: Date.now(), payments: [], attachments: [], notes: '',
    lines: [{ label: 'Pompe', qty: 10, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true }] }];

  it('sa première facture en dollars l\'apprend à sa fiche ; la suivante, en euros, s\'ajoute à côté, et la liste ne lui demande plus un matricule d\'ici', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, lire } = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets: [['suppliers', { id: 'cn', name: 'Ningbo Huaxin Pump Co.', email: 'sales@huaxin.example' }], ['suppliers', { id: 'tn', name: 'Transit du Golfe', email: 'contact@transit.example' }],
      achat('p2', 'NB-2', 'cn', 'EUR', 3.4, 1500), achat('t1', 'TG-1', 'tn', 'DT', 1, 40), achat('t2', 'TG-2', 'tn', 'EUR', 3.4, 20)] });
    const { p, aller, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/new/cn');
    await p.locator('#ac-puce-dev select[name=currency]').selectOption('USD');
    await p.locator('#view [name=exchangeRate]').fill('3,1');
    await p.locator('#view [name=number]').fill('NB-1');
    await p.locator('#b-lines tr[data-i="0"] input[data-k=label]').fill('Pompe 2 CV');
    await p.locator('#b-lines tr[data-i="0"] input[data-k=qty]').fill('10');
    await p.locator('#b-lines tr[data-i="0"] input[data-k=unitPrice]').fill('5273,45');
    const tva = p.locator('.ac-avant [data-avant=tva0], [data-avant=tva0]').first();
    if (await tva.isVisible()) await tva.click();
    await p.locator('#save').click();
    await p.locator('#ac-modifier').waitFor();
    expect(net(await p.locator('#toast').innerText())).toContain('Enregistré. La fiche de Ningbo Huaxin Pump Co. retient sa devise : USD — dollar américain');
    const devise = () => lire().then((o) => o.filter((x) => x.collection === 'suppliers').map((x) => [x.contenu.id, x.contenu.currency]).sort());
    // Les frais du transitaire tunisien restent chez lui, même s'il a une facture en euros.
    await expect.poll(devise, { timeout: 20_000 }).toEqual([['cn', 'USD'], ['tn', undefined]]);

    await aller('#/fournisseur/cn');
    const tete = p.locator('.ff-tete');
    await expect.poll(async () => net(await tete.innerText())).toContain('tu lui dois 52 734,50 USD et 15 000,00 EUR, soit 214 476,950 DT');
    expect(net(await p.locator('#ff-devise').innerText())).toBe('USD — dollar américain proposée sur chaque achat, qui peut en changer');
    expect(await p.locator('#ff-mf, #ff-rib').count()).toBe(0);
    await photo('fiche');
    // Son compte n'a pas la forme d'un RIB : rien à redire. En dinars, il la reprend.
    await p.locator('[data-modifier]').first().click();
    const compte = p.locator('#sf input[name=rib]'), note = p.locator('#sf .field:has(input[name=rib]) .rib-note');
    await compte.fill('4001 2345 6789 01234');
    expect(await note.textContent()).toBe('');
    await photo('modifier');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => net(await p.locator('#ff-rib-v').innerText())).toBe('4001 2345 6789 01234');
    await aller('#/fournisseur/tn');
    await expect.poll(async () => net(await tete.innerText())).toContain('tu lui dois 1 080,000 DT, dont 200,00 EUR');
    await p.locator('[data-modifier]').first().click();
    await p.locator('#sf input[name=rib]').fill('4001 2345 6789 01234');
    expect(await note.textContent()).toBe('17 chiffres sur 20');
    await p.locator('#modal-root [data-close]').first().click();
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Abandonner la saisie' }).click();

    await aller('#/fournisseurs');
    const rangee = p.locator('tr[data-sid=cn]');
    await rangee.waitFor();
    expect(net(await rangee.locator('td.mf').innerText())).toBe('à l\'étranger sans matricule tunisien');
    expect(net(await rangee.locator('td').nth(4).innerText())).toBe('214 476,950 52 734,50 USD 15 000,00 EUR');
    // Il ne manque rien à sa fiche ; au transitaire, son matricule et son RIB.
    expect(net(await p.locator('.segment [data-f=completer]').innerText())).toBe('À compléter 1');
    await photo('liste');
    // Un nouvel achat chez lui part dans sa devise.
    await aller('#/achat/new/cn');
    await expect.poll(() => p.locator('#ac-puce-dev select[name=currency]').inputValue()).toBe('USD');
    expect(erreurs).toEqual([]);

    // Au téléphone, la carte et la tête disent les mêmes sommes, sans rien pousser hors de l'écran.
    const tel = await a.ouvrir(jeton, ent, '#/fournisseurs', { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const large = () => tel.p.evaluate(() => document.documentElement.scrollWidth);
    await expect.poll(async () => net(await tel.p.locator('.lc-carte[data-sid=cn]').innerText())).toBe('NH Ningbo Huaxin Pump Co. 52 734,50 USD 15 000,00 EUR tu lui dois 214 476,950 DT');
    expect(await large()).toBe(390);
    await tel.photo('liste-tel');
    await tel.aller('#/fournisseur/cn');
    await expect.poll(async () => net(await tel.p.locator('#view').innerText())).toContain('52 734,50 USD et 15 000,00 EUR, soit 214 476,950 DT');
    expect(await large()).toBe(390);
    await tel.photo('fiche-tel');
    expect(tel.erreurs).toEqual([]);
  }, 180_000);
});
