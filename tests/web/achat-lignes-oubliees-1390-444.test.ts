// (1.390.444) Une facture d'achat déjà enregistrée, qu'on modifie, reçoit ses lignes oubliées : la barre d'ajout (le catalogue, la ligne libre,
// l'import) n'existait que sur une facture neuve. Sur cent vingt lignes, on en oublie une ; il fallait tout ressaisir.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const nombre = (v: unknown) => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);

describe('1.390.444 : les lignes oubliées d\'un achat enregistré', () => {
  const a = atelier('achat-lignes-oubliees-1390-444');
  const article = (id: string, label: string, code: string): [string, Obj] => ['catalog', { id, label, code, unit: 'pièce', unitPrice: 30, unitCost: 4.5, vatRate: 19, tracked: true }];
  const objets: [string, Obj][] = [['suppliers', { id: 'tn', name: 'Câbles de Sfax' }], article('a1', 'Gaine ICTA', 'G-1'), article('a2', 'Boîte étanche', 'B-2'),
    ['purchases', { id: 'p1', kind: 'facture', number: 'F-77', date: jourDe(0), dueDate: '', supplierId: 'tn', currency: 'DT', exchangeRate: 1, category: '', fees: 0, withholdingRate: 0, tvaRecuperable: true, createdAt: Date.now(), payments: [], attachments: [], notes: '',
      lines: [{ label: 'Gaine ICTA', itemId: 'a1', qty: 10, unit: 'pièce', unitPrice: 5, vatRate: 19, destination: 'stock', deductible: true }] }]];
  const barre = (p: Page) => p.locator('.ed-lignes .catalog-pick').filter({ visible: true });
  const rangees = (p: Page) => p.locator('#b-lines tr[data-i]');

  it('à l\'ordinateur : le catalogue, une ligne libre et un tableau collé s\'ajoutent, et le stock suit à l\'enregistrement', async () => {
    const { jeton } = await a.personne('salma');
    const { ent, lire } = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/p1');
    await p.locator('#ac-modifier').waitFor();
    // La facture rangée se lit : rien ne s'y ajoute par mégarde.
    expect(await barre(p).count()).toBe(0);
    await p.locator('#ac-modifier').click();
    await barre(p).waitFor();
    await photo('modifier');
    await p.keyboard.press('Control+l');
    await p.locator('#b-cat .combo-q').fill('Boîte');
    await p.locator('#b-cat .combo-list [role=option]', { hasText: 'Boîte étanche' }).first().click();
    await expect.poll(() => rangees(p).count()).toBe(2);
    await p.locator('#add-line').click();
    await expect.poll(() => rangees(p).count()).toBe(3);
    await p.keyboard.type('Livraison');
    await p.locator('#b-lines tr[data-i="2"] input[data-k=unitPrice]').fill('12');
    await p.locator('#b-importer-lignes').click();
    await p.locator('#la-texte').fill([['Réf', 'Désignation', 'Qté', 'P.U. HT', 'TVA %'], ['G-1', 'Gaine ICTA', '4', '5,000', '19'], ['V-9', 'Vis 4×40', '200', '0,050', '19']].map((r) => r.join('\t')).join('\n'));
    await expect.poll(async () => net(await p.locator('#la-bilan').innerText())).toMatch(/^2 lignes/);
    await p.locator('#la-ok').click();
    await expect.poll(() => rangees(p).count()).toBe(5);
    await p.locator('#save').click();
    await p.locator('#ac-modifier').waitFor();
    const l = () => lire().then((o) => (o.find((x) => x.collection === 'purchases')?.contenu as Obj).lines as Obj[]);
    await expect.poll(async () => (await l()).length, { timeout: 20_000 }).toBe(5);
    expect((await l()).map((x) => [x.label, nombre(x.qty), nombre(x.unitPrice), x.destination])).toEqual([['Gaine ICTA', 10, 5, 'stock'], ['Boîte étanche', 1, 4.5, 'stock'], ['Livraison', 1, 12, 'charge'], ['Gaine ICTA', 4, 5, 'stock'], ['Vis 4×40', 200, 0.05, 'stock']]);
    const stock = () => p.evaluate(() => { const w = window as unknown as { __data: { catalog: Obj[] }; SkanCore: { stockOf: (d: unknown, i: unknown) => { qty: number } } }; return w.__data.catalog.map((c) => [c.label, w.SkanCore.stockOf(w.__data, c.id).qty]).sort(); });
    expect(await stock()).toEqual([['Boîte étanche', 1], ['Gaine ICTA', 14], ['Vis 4×40', 200]]);
    expect(await barre(p).count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : la même barre, et « + Ligne libre » ouvre sa feuille', async () => {
    const { jeton } = await a.personne('nabil');
    const { ent } = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/p1/modifier', { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    await barre(p).waitFor();
    // Un seul endroit pour ajouter : la barre, comme sur une facture neuve.
    expect(await p.locator('.ed-lignes').getByRole('button', { name: /ligne/i }).filter({ visible: true }).evaluateAll((l) => l.filter((b) => !b.hasAttribute('data-ac-l') && !b.classList.contains('i')).map((b) => b.textContent))).toEqual(['+ Ligne libre', 'Importer des lignes…']);
    await p.locator('#add-line').scrollIntoViewIfNeeded();
    await photo('telephone');
    await p.locator('#add-line').tap();
    await p.locator('.t-feuille').waitFor();
    expect(await rangees(p).count()).toBe(2);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
