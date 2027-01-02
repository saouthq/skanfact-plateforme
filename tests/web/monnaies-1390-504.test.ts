// (1.390.504) Les monnaies, jouées à la souris. L'écran en proposait sept, le serveur en refusait quatre, et le yuan ne se choisissait nulle part :
//   - la bulle « Devise » d'une facture garde ses sept boutons et range les autres dans une liste ; elle tient au téléphone ;
//   - un achat en dirhams s'enregistre, et la case du cours dit que la Banque centrale en cote dix ;
//   - un fichier en yuans passe la facture en yuans, et son prix entre au catalogue converti.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const OBJETS: [string, Obj][] = [['suppliers', { id: 'fes', name: 'Atelier de Fès', country: 'Maroc' }], ['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine' }],
  ['clients', { id: 'dub', name: 'Maison Rivage', country: 'Émirats arabes unis' }], ['clients', { id: 'bos', name: 'Harbor Lighting', country: 'États-Unis', currency: 'USD' }],
  ['documents', { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'dub', createdAt: 2, currency: 'LYD', exchangeRate: 0.4733, applyStamp: false, subject: 'Lampes', lines: [{ label: 'Lampe', qty: 7, unit: 'pièce', unitPrice: 12.345, vatRate: 19 }], discountRate: 0, withholdingRate: 0, payments: [] }],
  ['documents', { id: 'd1', type: 'devis', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'dub', createdAt: 1, currency: 'DT', subject: 'Luminaires', lines: [{ label: 'Lanterne en laiton', qty: 7, unit: 'pièce', unitPrice: 90, vatRate: 19 }], discountRate: 0, withholdingRate: 0, payments: [] }],
  ['purchases', { id: 'a1', kind: 'facture', supplierId: 'fes', number: 'FS-31', date: jourDe(-3), dueDate: jourDe(27), currency: 'DT', exchangeRate: 1, subject: 'Lanternes', payments: [], fees: 0,
    lines: [{ label: 'Lanterne en laiton', qty: 7, unit: 'pièce', unitPrice: 62.35, vatRate: 0, destination: 'charge', deductible: true }] }]];

describe('(1.390.504) les monnaies à l\'écran', () => {
  const a = atelier('monnaies-504');
  const monter = async (qui: string, hash: string, opts = {}) => {
    const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { societe: { activity: 'gros' }, objets: OBJETS });
    return { ...e, ...await a.ouvrir(jeton, e.ent, hash, opts) };
  };
  const nombre = (v: unknown) => Number((v as { '~n'?: string } | null)?.['~n'] ?? v);
  const coller = (p: Page, sel: string, texte: string) => p.locator(sel).fill(texte);

  it('la bulle d\'un devis : sept boutons, les autres dans une liste ; le cours choisi se dit, et se garde', async () => {
    const { p, erreurs, photo, objet } = await monter('hedi', '#/doc/d1');
    await p.locator('[data-etq=devise]').click();
    const bulle = p.locator('.ed-pop');
    expect((await bulle.locator('[data-cur]').allInnerTexts()).map(net)).toEqual(['Dinar', 'Euro', 'Dollar américain', 'Livre sterling', 'Franc suisse', 'Dirham marocain', 'Dinar algérien']);
    const offertes = (await bulle.locator('#pop-cur option').allInnerTexts()).map(net);
    expect([offertes.length, offertes.slice(0, 5)]).toEqual([17, ['Choisir…', 'CNY — yuan chinois (RMB)', 'TRY — livre turque', 'LYD — dinar libyen', 'AED — dirham des Émirats']]);
    await bulle.locator('#pop-cur').selectOption('AED');
    // La bulle revient sur le cours à donner : la Banque centrale en cote dix.
    await expect.poll(async () => net(await p.locator('.ed-pop .pop-taux').innerText().catch(() => ''))).toMatch(/^Taux · 1 AED en DT Le cours du \d\d\/\d\d : tape-le, SkanFact ne va pas le chercher\. La Banque centrale donne le cours de 10 dirhams des Émirats : divise-le par 10\.$/);
    expect(await p.locator('#pop-cur').inputValue()).toBe('AED');
    await p.locator('#pop-taux').fill('0,84206');
    await photo('1-bulle');
    await p.keyboard.press('Escape');
    await expect.poll(async () => net(await p.locator('[data-etq=devise]').innerText())).toBe('Devise Dirham des Émirats · 1 AED = 0,84206 DT');
    await p.locator('#save').first().click();
    await expect.poll(async () => { const d = (await objet('documents', 'd1'))?.contenu as Obj; return [d.currency, nombre(d.exchangeRate)]; }, { timeout: 15_000 }).toEqual(['AED', 0.84206]);
    // Le yuan, lui, se cote à l'unité : rien à diviser.
    await p.locator('[data-etq=devise]').click();
    await p.locator('#pop-cur').selectOption('CNY');
    await expect.poll(async () => net(await p.locator('.ed-pop .pop-taux').innerText().catch(() => ''))).toMatch(/^Taux · 1 CNY en DT Le cours du \d\d\/\d\d : tape-le, SkanFact ne va pas le chercher\.$/);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un achat en dirhams s\'enregistre : la note du cours se lit tant qu\'il manque, le total se dit en dinars', async () => {
    const { p, erreurs, photo, objet, ent, cx } = await monter('omar', '#/achat/a1/modifier');
    const note = p.locator('#b-cours-note');
    await p.locator('select[name=currency]').waitFor({ timeout: 20_000 });
    expect(await note.isVisible()).toBe(false);
    await p.locator('select[name=currency]').selectOption('MAD');
    await expect.poll(async () => net(await note.innerText())).toBe('La Banque centrale donne le cours de 10 dirhams marocains : divise-le par 10.');
    expect(net(await p.locator('#b-rate-field').innerText())).toMatch(/^· 1 MAD =/);
    await p.locator('select[name=currency]').selectOption('GBP');
    await expect.poll(() => note.isVisible()).toBe(false);
    await p.locator('select[name=currency]').selectOption('MAD');
    await p.locator('[name=exchangeRate]').first().fill('0,30133'); await p.locator('[name=exchangeRate]').first().press('Tab');
    // 7 × 62,35 = 436,45 dirhams, soit 131,515 dinars.
    await expect.poll(async () => net(await p.locator('#view').innerText())).toMatch(/soit 131,515 DT en comptabilité/);
    await photo('2-achat');
    await p.locator('#save').click();
    await expect.poll(async () => { const d = (await objet('purchases', 'a1'))?.contenu as Obj; return [d.currency, nombre(d.exchangeRate)]; }, { timeout: 15_000 }).toEqual(['MAD', 0.30133]);
    expect((await a.admin.query('select devise, net_a_payer::text net from achats.piece where entreprise = $1', [ent])).rows).toEqual([{ devise: 'MAD', net: '43645' }]);
    // Rouverte avec son cours, la page ne le rappelle plus.
    const autre = await cx.newPage();
    await autre.goto(p.url().replace(/#.*$/, '#/achat/a1/modifier'));
    await autre.locator('select[name=currency]').waitFor({ timeout: 20_000 });
    expect([await autre.locator('select[name=currency]').inputValue(), await autre.locator('#b-cours-note').isVisible()]).toEqual(['MAD', false]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un fichier en yuans : l\'achat passe en yuans avec son cours, et un tarif en yuans entre au catalogue converti', async () => {
    const { p, erreurs, photo, lire, aller } = await monter('salma', '#/achat/new/yiwu');
    await p.locator('#b-importer-lignes').waitFor({ timeout: 20_000 });
    // Un fichier en dirhams d'abord : le cours à taper est celui d'UN, la Banque centrale en cote dix.
    await p.locator('#b-importer-lignes').click();
    await coller(p, '#la-texte', ['Référence\tDésignation\tQté\tPrix unitaire MAD\tMontant MAD', 'FS-1\tLanterne\t7\t62,35\t436,45', 'FS-2\tPlateau\t3\t18,10\t54,30'].join('\n'));
    await p.locator('#la-passer').click();
    await expect.poll(async () => net(await p.locator('#la-taux-z').innerText().catch(() => ''))).toMatch(/1 MAD = combien de DT \?.* La Banque centrale donne le cours de 10 dirhams marocains : divise-le par 10\.$/);
    await p.keyboard.press('Escape');
    await p.getByRole('button', { name: 'Abandonner la saisie' }).click();
    await expect.poll(() => p.locator('#la-texte').count()).toBe(0);
    await p.locator('#b-importer-lignes').click();
    await coller(p, '#la-texte', ['Item No.\tDescription\tQty\tPrice (RMB)\tAmount (RMB)', 'LN-1\tLanterne\t40\t62.35\t2494', 'PT-4\tPlateau\t25\t18.10\t452.50'].join('\n'));
    await expect.poll(async () => net(await p.locator('#la-devise').innerText().catch(() => ''))).toBe('Ce fichier est en yuans chinois (CNY), ta facture en dinars (DT). Passer la facture en yuans chinois (CNY)');
    await p.locator('#la-passer').click();
    await p.locator('#la-taux').fill('0,4634');
    await photo('3-fichier');
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('select[name=currency]').inputValue()).toBe('CNY');
    await p.locator('[name=number]').first().fill('YT-88');
    await p.locator('#save').click();
    await expect.poll(async () => (await lire()).filter((x) => x.collection === 'purchases').length, { timeout: 20_000 }).toBe(2);
    const tout = await lire(), achat = tout.map((x) => x.contenu as Obj).find((x) => x.number === 'YT-88') as Obj, lanterne = tout.filter((x) => x.collection === 'catalog').map((x) => x.contenu as Obj).find((x) => x.code === 'LN-1') as Obj;
    expect([achat.currency, nombre(achat.exchangeRate), (achat.lines as Obj[]).map((l) => nombre(l.unitPrice))]).toEqual(['CNY', 0.4634, [62.35, 18.1]]);
    // 62,35 yuans à 0,4634 : 28,893 dinars.
    expect(nombre(lanterne.unitCost)).toBe(28.893);
    await aller('#/catalogue');
    await p.locator('#imp-catalogue').first().click();
    await coller(p, '#imp-texte', ['Désignation\tPrix MAD', 'Miroir\t257.75', 'Tapis\t1300', 'Vase\t480.20'].join('\n'));
    await expect.poll(async () => net(await p.locator('#imp-converti').innerText().catch(() => ''))).toBe('Donne le cours pour les garder comme coût d\'achat, converti. La Banque centrale donne le cours de 10 dirhams marocains : divise-le par 10.');
    await coller(p, '#imp-texte', ['Désignation\tPrix CNY', 'Miroir\t25.75', 'Tapis\t130', 'Vase\t48.20'].join('\n'));
    await expect.poll(async () => net(await p.locator('#imp-monnaie').innerText().catch(() => ''))).toMatch(/^Les prix de ce fichier sont en yuans chinois, ton catalogue est en dinars : les articles entrent sans prix\. 1 yuan chinois = DT Donne le cours pour les garder comme coût d'achat, converti\. Ils sont déjà en dinars/);
    await p.locator('#imp-cours').fill('0,4634');
    await expect.poll(async () => net(await p.locator('#imp-converti').innerText())).toBe('25,75 devient 11,933 DT de coût, sans le transport ni la douane.');
    // Un tarif à deux prix : le sien entre, l'écran ne dit pas « sans prix ».
    await coller(p, '#imp-texte', ['Désignation\tPrix CNY\tPrix HT', 'Miroir\t25.75\t30', 'Tapis\t130\t149.5', 'Vase\t48.20\t55'].join('\n'));
    await expect.poll(async () => net(await p.locator('#imp-monnaie').innerText().catch(() => ''))).toMatch(/^« Prix CNY » est en yuans chinois, ton catalogue est en dinars : cette colonne reste de côté, tes prix de vente entrent\./);
    await p.locator('#imp-cours').fill('0,4634');
    await p.locator('#imp-cours').press('Tab');
    await expect.poll(async () => net(await p.locator('#imp-monnaie').innerText())).toContain(': cette colonne entre convertie, à côté de tes prix de vente.');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une facture en dinars libyens s\'émet : son montant part au millième ; et un client en dollars se dit au pluriel', async () => {
    const { p, erreurs, ent, aller } = await monter('leila', '#/doc/f1');
    await p.locator('[data-etq=devise]').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('[data-etq=devise]').innerText())).toBe('Devise Dinar libyen · 1 LYD = 0,4733 DT');
    // Le geste du bouton « Émettre » : la page envoie le net qu'elle affiche, le serveur le recompte et refuse un autre chiffre.
    const numero = await p.evaluate(async () => {
      const w = window as unknown as { __data: { documents: { id: string }[]; clients: { id: string }[]; company: object }; SkanCore: { computeTotals(d: object, c: object): { netToPay: number } }; skanfact: { emettre(d: object, c: object | null, n: number): Promise<object> } };
      const doc = w.__data.documents.find((d) => d.id === 'f1') ?? {}, client = w.__data.clients.find((c) => c.id === 'dub') ?? null;
      return JSON.stringify(await w.skanfact.emettre(doc, client, w.SkanCore.computeTotals(doc, w.__data.company).netToPay));
    });
    expect(numero).toMatch(/\d{4}-\d+/);
    expect((await a.admin.query('select devise, net_a_payer::text net from ventes.piece where entreprise = $1 and numero_texte is not null', [ent])).rows).toEqual([{ devise: 'LYD', net: '102834' }]);
    await aller('#/doc/new/devis');
    await p.locator('#ed-pq-q').fill('Harbor');
    await expect.poll(async () => net(await p.locator('#ed-pq-liste').innerText().catch(() => ''))).toContain('en dollars américains');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone, de 390 à 320 points, la bulle et l\'achat tiennent dans l\'écran', async () => {
    for (const width of [390, 320]) {
      const { p, erreurs, photo, cx } = await monter(`tel${width}`, '#/doc/d1', { viewport: { width, height: 700 }, isMobile: true, hasTouch: true });
      await p.locator('[data-etq=devise]').tap();
      await p.locator('#pop-cur').waitFor();
      await p.locator('#pop-cur').selectOption('SAR');
      await expect.poll(async () => net(await p.locator('.ed-pop').innerText().catch(() => ''))).toContain('1 SAR en DT');
      const depasse = () => p.evaluate(() => { const b = document.querySelector('.ed-pop')?.getBoundingClientRect(); return [document.documentElement.scrollWidth - document.documentElement.clientWidth, b ? Math.max(0, -Math.floor(b.left), Math.ceil(b.right) - document.documentElement.clientWidth) : 0]; });
      expect([width, await depasse()]).toEqual([width, [0, 0]]);
      if (width === 390) await photo('4-tel');
      await p.keyboard.press('Escape');
      await expect.poll(() => p.locator('.ed-pop').count()).toBe(0);
      const autre = await cx.newPage();
      await autre.goto(p.url().replace(/#.*$/, '#/achat/a1/modifier'));
      await autre.locator('#ac-puce-dev').waitFor({ timeout: 20_000 });
      await autre.evaluate(() => { const s = document.querySelector('select[name=currency]') as HTMLSelectElement; s.value = 'MRU'; for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true })); });
      await expect.poll(async () => net(await autre.locator('#b-cours-note').innerText())).toMatch(/^La Banque centrale donne le cours de 10 ouguiyas de Mauritanie/);
      expect([width, await autre.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([width, 0]);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 180_000);
});
