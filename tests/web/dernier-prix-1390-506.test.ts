// Le dernier prix payé pour un article, dit au moment où l'on tape le nouveau (1.390.506, manque n° 6 des vidéos ; docs/achats.md), joué à la souris et au pouce.
// Le calcul se prouve à part (tests/moteur/dernier-prix-1390-506.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('dernier-prix-1390-506');
const ligne = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: itemId === 'vas' ? 'charge' : 'stock', deductible: true, ...plus });
const piece = (id: string, number: string, jours: number, lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id, kind: 'facture', number, date: jourDe(-jours), dueDate: jourDe(30 - jours), supplierId: 'lumi', currency: 'USD', exchangeRate: 3.1,
  deductionRate: 100, withholdingRate: 0, stamp: 0, payments: [], createdAt: 1000 - jours, lines, ...plus }];
const ARTICLES = [['lan', 'Lanterne'], ['pla', 'Plateau cuivre'], ['mir', 'Miroir soleil'], ['vas', 'Vase émaillé'], ['tap', 'Tapis tressé'], ['pot', 'Pot en terre']] as const;
const OBJETS: [string, Obj][] = [['suppliers', { id: 'lumi', name: 'Lumi Export Co.', country: 'Chine', currency: 'USD' }], ['suppliers', { id: 'nap', name: 'Napoli Arredo', country: 'Italie', currency: 'EUR' }],
  ...ARTICLES.map(([id, label], i): [string, Obj] => ['catalog', { id, code: `RF-${i}`, label, tracked: id !== 'vas', unit: 'pièce', unitPrice: 90, unitCost: 0, vatRate: 19 }]),
  piece('p1', 'LX-0114', 210, [ligne('lan', 'Lanterne', 40, 8.93), ligne('pla', 'Plateau cuivre', 30, 14.2), ligne('mir', 'Miroir soleil', 20, 22.75)], { exchangeRate: 3.05 }),
  // Son transport est écrit dessus : la lanterne n'est pas revenue à 9,50 × 3,12.
  piece('p2', 'LX-0188', 96, [ligne('lan', 'Lanterne', 40, 9.5), { label: 'Transport', qty: 1, unit: '', unitPrice: 38, vatRate: 0, destination: 'charge', deductible: true, approche: true }], { exchangeRate: 3.12 }),
  piece('p3', 'NA-77', 40, [ligne('vas', 'Vase émaillé', 60, 6.4)], { supplierId: 'nap', currency: 'EUR', exchangeRate: 3.36 }),
  piece('av', 'LX-AV', 12, [ligne('lan', 'Lanterne', 1, 5)], { kind: 'avoir', achatLie: 'p2' }),
  piece('p9', 'LX-0231', 0, [ligne('lan', 'Lanterne', 60, 10.2), ligne('pla', 'Plateau cuivre', 61, 14.2), ligne('mir', 'Miroir soleil', 62, 24.1), ligne('vas', 'Vase émaillé', 63, 8.1), ligne('tap', 'Tapis tressé', 64, 31.4)])];
const chez = async (qui: string, hash: string, opts: Obj = {}, objets = OBJETS) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets, societe: { activity: 'gros' } });
  return a.ouvrir(jeton, e.ent, hash, { viewport: { width: 1440, height: 1000 }, ...opts });
};
// La même facture que LX-0231, neuve, ses lignes collées depuis un tableur.
const SANS_ELLE = OBJETS.filter(([, o]) => o.id !== 'p9');
const coller = async (p: Page) => {
  await p.locator('#b-importer-lignes').waitFor({ timeout: 20_000 });
  await p.locator('#b-importer-lignes').evaluate((b) => { (b as HTMLElement).click(); });
  await p.locator('#la-texte').fill(['Désignation\tQuantité\tPrix unitaire', 'Lanterne\t60\t10,20', 'Plateau cuivre\t61\t14,20', 'Miroir soleil\t62\t24,10', 'Vase émaillé\t63\t8,10', 'Tapis tressé\t64\t31,40'].join('\n'));
  await expect.poll(() => p.locator('#la-ok').isEnabled(), { timeout: 10_000 }).toBe(true);
  if (await p.locator('#la-devise').isVisible()) await p.locator('#la-devise').selectOption('USD');
  if (await p.locator('#la-taux').isVisible()) await p.locator('#la-taux').fill('3,1');
  await p.locator('#la-ok').click();
  await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 10_000 }).toBe(5);
};
// Ce qu'on lit sous chaque prix ; « (caché) » : la place est gardée, rien ne se voit.
const avant = (p: Page) => p.locator('#b-lines [data-avprix]').evaluateAll((xs) => xs.map((x) => `${getComputedStyle(x).visibility === 'hidden' ? '(caché) ' : ''}${x.textContent ?? ''}`)).then((l) => l.map(net));
const prix = (p: Page, i: number) => p.locator('#b-lines input[data-k=unitPrice]').nth(i);
const liste = (p: Page) => p.locator('#ac-avant').innerText({ timeout: 500 }).then(net).catch(() => '');
const hauteur = (p: Page, i: number) => p.locator('#b-lines tr[data-i]').nth(i).evaluate((x) => Math.round(x.getBoundingClientRect().height));
const surQuoi = (p: Page) => p.evaluate(() => { const x = document.activeElement as HTMLElement | null, tr = x?.closest('tr[data-i]') as HTMLElement | null; return x?.dataset.k ? `${x.dataset.k} ${tr?.dataset.i}` : ''; });
const LE = '\\d\\d/\\d\\d(?:/\\d{4})?';

describe('le dernier prix payé, sous le prix qu\'on tape (1.390.506)', () => {
  it('à l\'ordinateur : sous le prix, court ; le même prix se tait sans bouger la ligne ; une autre monnaie se dit sans pour cent ; la phrase entière au survol', async () => {
    const { p, erreurs } = await chez('hedi', '#/achat/p9/modifier');
    await expect.poll(() => avant(p), { timeout: 20_000 }).toEqual(['avant 9,50 (+7 %)', '(caché) avant 14,20', 'avant 22,75 (+6 %)', 'avant 6,40 EUR', '']);
    const survol = await p.locator('#b-lines [data-avprix]').evaluateAll((xs) => xs.map((x) => (x as HTMLElement).title));
    expect(net(survol[0] ?? '')).toMatch(new RegExp(`^dernier prix : 9,50 USD le ${LE} \\(\\+7 %\\)$`));
    expect(net(survol[3] ?? '')).toMatch(new RegExp(`^dernier prix : 6,40 EUR le ${LE}, chez Napoli Arredo$`));
    // Une hausse se voit d'un coup d'œil : pas de la couleur d'un simple rappel.
    const couleur = await p.locator('#b-lines [data-avprix]').evaluateAll((xs) => xs.map((x) => getComputedStyle(x).color));
    expect([couleur[0] === couleur[2], couleur[0] === couleur[3]]).toEqual([true, false]);
    const h = await hauteur(p, 1);
    await prix(p, 1).fill('15,62');
    await expect.poll(async () => (await avant(p))[1]).toBe('avant 14,20 (+10 %)');
    expect(await hauteur(p, 1)).toBe(h);
    await prix(p, 1).fill('14,2');
    await expect.poll(async () => (await avant(p))[1]).toBe('(caché) avant 14,20');
    expect(await hauteur(p, 1)).toBe(h);
    // Presque le même n'est pas le même.
    await prix(p, 1).fill('14,23');
    await expect.poll(async () => (await avant(p))[1]).toBe('avant 14,20 (+0,2 %)');
    // Un prix effacé : le dernier se lit encore, c'est là qu'on en a besoin.
    await prix(p, 1).fill('');
    await expect.poll(async () => (await avant(p))[1]).toBe('avant 14,20');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('« Avant d\'enregistrer » compte ce qui a bougé, la fenêtre le montre du plus fort au plus faible, et un nom mène à son prix', async () => {
    const { p, erreurs } = await chez('meriem', '#/achat/new/lumi', {}, SANS_ELLE);
    await coller(p);
    await expect.poll(() => liste(p), { timeout: 20_000 }).toContain('2 articles plus chers (jusqu\'à +7 %) que la dernière fois');
    await prix(p, 1).fill('10,65');
    await prix(p, 2).fill('227,5');
    await expect.poll(() => liste(p)).toContain('2 articles plus chers (jusqu\'à +900 %), 1 moins cher (−25 %) que la dernière fois');
    await p.locator('[data-avant=bouges]').click();
    const lignes = () => p.locator('#px-liste tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].map((td) => (td as HTMLElement).innerText))).then((l) => l.map((c) => c.map(net)));
    await expect.poll(async () => (await lignes()).map((c) => [c[0], c[2], c[3]])).toEqual([['Miroir soleil', '227,50 USD', '+900 %'], ['Plateau cuivre', '10,65 USD', '−25 %'], ['Lanterne', '10,20 USD', '+7 %']]);
    expect((await lignes())[2]?.[1]).toMatch(new RegExp(`^9,50 USD le ${LE}$`));
    await p.locator('#px-liste [data-aller]', { hasText: 'Plateau cuivre' }).click();
    await expect.poll(() => surQuoi(p)).toBe('unitPrice 1');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);

    // Un seul : la liste dit lequel, et son bouton y mène sans fenêtre. Plus aucun, ou moins de 1 % : elle n'en parle plus.
    await prix(p, 1).fill('14,23');
    await prix(p, 2).fill('22,75');
    await expect.poll(() => liste(p)).toMatch(new RegExp(`« Lanterne » : \\+7 % depuis la dernière fois \\(9,50 USD le ${LE}\\)`));
    await p.locator('[data-avant=bouges]').click();
    await expect.poll(() => surQuoi(p)).toBe('unitPrice 0');
    await prix(p, 0).fill('9,5');
    await expect.poll(() => liste(p)).not.toContain('la dernière fois');
    expect(await p.locator('[data-avant=bouges]').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('une pièce se compare à la fois d\'avant elle, jamais à une plus récente ; la première n\'a rien avant elle, un avoir non plus', async () => {
    const { p, erreurs, aller } = await chez('salma', '#/achat/p2');
    await expect.poll(() => avant(p), { timeout: 20_000 }).toEqual(['avant 8,93 (+6 %)', '']);
    await aller('#/achat/p1');
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 20_000 }).toBe(3);
    expect(await avant(p)).toEqual(['', '', '']);
    await aller('#/achat/av');
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 20_000 }).toBe(1);
    expect(await avant(p)).toEqual(['']);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('au téléphone : la ligne dit la phrase entière, sauf quand le prix n\'a pas bougé ; un nom ouvre sa feuille, sur son prix', async () => {
    const { p, erreurs } = await chez('nour', '#/achat/new/lumi', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, SANS_ELLE);
    await coller(p);
    const lues = () => p.locator('#ac-tel-l [data-ac-l]').allInnerTexts().then((l) => l.map(net));
    await expect.poll(async () => (await lues()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(5);
    const l = await lues();
    expect(l[0]).toMatch(new RegExp(`dernier prix : 9,50 USD le ${LE} \\(\\+7 %\\)`));
    expect(l.map((x) => x.includes('dernier prix'))).toEqual([true, false, true, true, false]);
    // Une hausse a la couleur d'un avertissement ; une autre monnaie, celle d'un rappel.
    const ton = (i: number) => p.locator(`#ac-tel-l [data-ac-l="${i}"] small`, { hasText: 'dernier prix' }).getAttribute('class');
    expect([await ton(0), await ton(3)]).toEqual(['warn-text', null]);
    await p.locator('[data-avant=bouges]').scrollIntoViewIfNeeded();
    await p.locator('[data-avant=bouges]').tap();
    await p.locator('#px-liste [data-aller]', { hasText: 'Miroir soleil' }).tap();
    await p.locator('.t-feuille').waitFor({ timeout: 10_000 });
    expect(await p.locator('.t-feuille [data-tf-nom]').inputValue()).toBe('Miroir soleil');
    await expect.poll(() => p.evaluate(() => !!document.activeElement?.matches('[data-tf="unitPrice"]'))).toBe(true);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('la page de l\'article garde chaque achat : son prix, son écart, et ce qu\'il est revenu, transport compris', async () => {
    const { p, erreurs, aller } = await chez('yassine', '#/article/lan');
    const lignes = () => p.locator('#art-payes tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].slice(1).map((td) => (td as HTMLElement).innerText))).then((l) => l.map((c) => c.map(net)));
    await expect.poll(lignes, { timeout: 20_000 }).toEqual([
      ['Lumi Export Co.', 'LX-0231', '10,20 USD', '+7 %', '31,620 DT'],
      // 9,50 $ et 38 $ de transport pour 40 lanternes : 10,45 $ à 3,12.
      ['Lumi Export Co.', 'LX-0188', '9,50 USD', '+6 %', '32,604 DT'],
      ['Lumi Export Co.', 'LX-0114', '8,93 USD', '—', '27,237 DT'],
    ]);
    // Payé en euros puis en dollars, jamais suivi en stock : ni écart, ni coût inventés.
    await aller('#/article/vas');
    await expect.poll(lignes, { timeout: 20_000 }).toEqual([['Lumi Export Co.', 'LX-0231', '8,10 USD', '—', '—'], ['Napoli Arredo', 'NA-77', '6,40 EUR', '—', '—']]);
    // Un seul achat : « Dernier achat » le dit déjà.
    await aller('#/article/tap');
    await expect.poll(() => p.locator('#art-dernier-achat').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toContain('31,40 USD');
    expect(await p.locator('#art-payes').count()).toBe(0);
    await aller('#/article/lan');
    await p.locator('#art-payes a', { hasText: 'LX-0188' }).click({ timeout: 20_000 });
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/p2');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('la fiche de l\'article dit le dernier prix payé sous son coût de revient, et rien quand il n\'a jamais été acheté', async () => {
    const { p, erreurs, aller } = await chez('amine', '#/article/vas');
    const paye = () => p.locator('#kf #cat-paye').innerText({ timeout: 500 }).then(net).catch(() => '');
    await p.locator('#edit-item').click({ timeout: 20_000 });
    await expect.poll(paye).toMatch(/^Dernier prix payé : 8,10 USD le \d\d\/\d\d\/\d{4}, chez Lumi Export Co\.$/);
    expect(await p.locator('#kf label', { has: p.locator('#cat-paye') }).locator('input[name=unitCost]').count()).toBe(1);
    await p.keyboard.press('Escape');
    await aller('#/article/pot');
    await p.locator('#edit-item').click({ timeout: 20_000 });
    await p.locator('#kf input[name=unitCost]').waitFor({ timeout: 10_000 });
    expect(await paye()).toBe('');
    expect(erreurs).toEqual([]);
  }, 60_000);
});
