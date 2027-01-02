// Le vrai risque d'un client, à l'écran (1.390.404 ; docs/encours.md, E5) : l'exemple du plan, « Matériaux du Cap ». Il doit
// 4 200, il a pris 37 sacs pas encore facturés, il a donné une traite de février, il attend 100 sacs. Ce que l'essai vérifie :
//   - la carte du client, dans une pièce, dit ces parts et leur total face à ce qui est permis, au bureau comme au téléphone ;
//   - le bon qui livre sa commande le dit avant d'être enregistré, avec le même total ;
//   - sa fiche dit la même chose que la carte ; un client sans rien de tout cela garde la carte d'avant.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

describe('le vrai risque d\'un client, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const cap = { id: 'cap', name: 'Matériaux du Cap', address: 'Route de Kélibia, Nabeul', creditLimit: 10000 };
  const autre = { id: 'autre', name: 'Quincaillerie Zarrouk', address: 'Nabeul' };
  const sac = (qty: number, unitPrice: number, plus = {}) => ({ label: 'Ciment gris 50 kg', description: '', qty, unit: 'sac', unitPrice, vatRate: 19, ...plus });
  const piece = (id: string, type: string, status: string, number: string, lines: unknown[], plus = {}) => ({ id, type, status, number, date: jour(-3), clientId: 'cap', createdAt: 10, lines, discountRate: 0, withholdingRate: 0, currency: 'DT', payments: [], ...plus });
  const facture = (id: string, label: string, unitPrice: number, clientId = 'cap') => ({ id, type: 'facture', date: jour(-3), dueDate: jour(27), clientId, lines: [{ label, description: '', qty: 1, unit: '', unitPrice, vatRate: 0 }] });
  const an = jour().slice(0, 4), echeance = `${jour(50)}`, lisible = echeance.split('-').reverse().join('/');
  beforeAll(async () => {
    t = await monterTelephone('risque-client');
    a = await t.artisan([['clients', cap], ['clients', autre],
      ['documents', piece('bl1', 'livraison', 'émis', `BL-${an}-001`, [sac(37, 25)])],
      ['documents', piece('bc1', 'commande', 'reçue', `BC-${an}-001`, [sac(100, 21)])],
      ['documents', piece('bl2', 'livraison', 'brouillon', '', [sac(40, 21, { ligneCommande: 0 })], { fromDocId: 'bc1', fromDocType: 'commande', createdAt: 20 })],
      ['documents', piece('d9', 'facture', 'brouillon', '', [sac(4, 21)], { clientId: 'autre', createdAt: 21 })]]);
    await t.emettre(a, facture('f1', 'Livraisons de novembre', 4200), cap, '4200.000');
    await t.emettre(a, facture('f2', 'Livraisons d\'octobre', 3000), cap, '3000.000');
    await t.regler(a, 'f2', 3000, { date: echeance, method: 'traite', reference: '0045871', effet: { recuLe: jour(-1) } });
  }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const PARTS = `1 100,750 DT livrés pas encore facturés · 3 000,000 DT en chèques et traites à venir (le prochain le ${lisible}) · 2 499,000 DT commandés`;

  it('au bureau : la carte du bon, ce qui se lit avant d\'enregistrer, puis la fiche', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/bl2', ORDINATEUR);
    const risque = p.locator('#cl-risque');
    await risque.waitFor();
    expect(net(await risque.innerText())).toContain(PARTS);
    expect(net(await risque.innerText())).toContain('En tout 10 799,750 DT pour 10 000,000 DT permis : 799,750 DT au-delà');
    await photo(p, 'risque-bon-bureau');
    // Le bon ne demande rien (il reste modifiable) : « Avant d'enregistrer » le dit, à côté du bouton.
    expect(net(await p.locator('#view').innerText())).toContain('Encours : 799,750 DT au-delà de ce qui est permis pour ce client');
    await t.aller(p, '#/client/cap', /^Matériaux du Cap/);
    expect(net(await p.locator('#cl-encours').innerText())).toBe(`10 000,000 DT autorisés 10 799,750 DT pris : 799,750 DT au-delà 4 200,000 DT à payer ${PARTS.replaceAll(' · ', ' ')}`);
    await photo(p, 'risque-fiche-bureau');
    // Ni bon, ni traite, ni commande, ni plafond : la carte reste ce qu'elle était.
    await t.aller(p, '#/doc/d9', /^Nouvelle facture/);
    await p.locator('#ed-client #cl-page').waitFor();
    expect(await p.locator('#cl-risque').count()).toBe(0);
    await photo(p, 'risque-sans-bureau');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone : la même carte et la même fiche, sans rien qui dépasse', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/bl2', IPHONE);
    const risque = p.locator('#cl-risque');
    await risque.waitFor();
    await risque.evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    expect(net(await risque.innerText())).toContain('En tout 10 799,750 DT pour 10 000,000 DT permis : 799,750 DT au-delà');
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await photo(p, 'risque-bon-telephone');
    await t.aller(p, '#/client/cap', /^Matériaux du Cap/);
    await p.locator('#cl-encours').evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    expect(net(await p.locator('#cl-encours').innerText())).toContain('10 799,750 DT pris : 799,750 DT au-delà');
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await photo(p, 'risque-fiche-telephone');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
